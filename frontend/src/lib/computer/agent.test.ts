import assert from 'node:assert/strict';
import { test } from 'node:test';
import { askStep, describeCall as shown, pictureMade, receiptsFrom, runTask, trimHistory, type Reply, type Turn } from './agent';

const run = async (allowed: boolean) => {
  const replies: Reply[] = [{ tool: 'delete', args: { path: 'a' } }, { done: 'ok' }];
  const calls: boolean[] = [];
  let seen = '';
  await runTask({
    step: async turns => { seen = turns.at(-1)?.result ?? ''; return replies.shift()!; },
    tool: async (_name, _args, approved) => { calls.push(approved); return approved ? { ok: true, result: { recycled: true } } : { ok: false, needsApproval: true }; },
    approve: async () => allowed,
    onStep: () => undefined,
  }, new AbortController().signal);
  return { calls, seen };
};

test('a call is sent as approved only after the person allows it', async () => {
  assert.deepEqual((await run(true)).calls, [false, true]);
  const refused = await run(false);
  assert.deepEqual(refused.calls, [false]);
  assert.match(refused.seen, /refused/);
});

test('old results are shortened so a long task keeps fitting', () => {
  const turns = Array.from({ length: 20 }, (_, at) => ({ tool: 'read', args: { path: 'a' }, result: String(at).padEnd(20_000, 'x') }));
  const kept = trimHistory(turns);
  assert.ok(kept.reduce((sum, turn) => sum + turn.result.length, 0) <= 161_000);
  assert.equal(kept.at(-1)!.result.length, 20_000);
});

test('an approval shows everything that would run, and a stray path cannot stand in for it', () => {
  assert.equal(shown('open', { target: 'powershell', args: '-c Remove-Item x', path: 'photo.jpg' }), 'Open: powershell with arguments: -c Remove-Item x');
  assert.equal(shown('open', { target: 'notepad' }), 'Open: notepad');
});


const still = { approve: async () => true, onStep: () => {}, pause: async () => {} };

test('passing server problems do not end a task, and the result carries an honest mark', async () => {
  let asked = 0;
  const answer = await runTask({ ...still,
    step: async () => { asked += 1; if (asked < 4) throw Object.assign(new Error('busy'), { status: 502 }); return { done: 'Moved the files.', status: 'complete' }; },
    tool: async () => ({ ok: true }),
  }, new AbortController().signal);
  assert.equal(asked, 4);
  assert.equal(answer, '{=✓ Completed green}\n\nMoved the files.');
});

test('a balance held by the answer beside it is waited for, and an empty one ends the task soon', async () => {
  let asked = 0; const waits: number[] = [];
  const pause = async (ms: number) => { waits.push(ms); };
  const none = () => { asked += 1; throw Object.assign(new Error('no balance'), { status: 402 }); };
  await assert.rejects(runTask({ ...still, pause, step: async () => none(), tool: async () => ({ ok: true }) }, new AbortController().signal), /no balance/);
  assert.equal(asked, 3);
  assert.deepEqual(waits, [5_000, 10_000]);
  asked = 0;
  assert.match((await runTask({ ...still, step: async () => asked ? { done: 'Moved.', status: 'complete' } : none(), tool: async () => ({ ok: true }) }, new AbortController().signal))!, /Moved\./);
});

test('a lost answer is reported to the model and the action is not repeated by itself', async () => {
  let ran = 0;
  const answer = await runTask({ ...still,
    step: async turns => turns.length ? { done: turns[0]!.result, status: 'partial' } : { tool: 'move', args: { path: 'a', to: 'b' } },
    tool: async name => { if (name === 'info') return { ok: true, result: {} }; ran += 1; throw new Error('connection reset'); },
  }, new AbortController().signal);
  assert.equal(ran, 1);
  assert.match(answer!, /^\{=Partly done orange\}[\s\S]*may or may not have happened/);
});

test('actions sent together run in order, and a failure sends the rest back to be decided again', async () => {
  const ran: string[] = [];
  let asked = 0;
  await runTask({ ...still,
    step: async () => (asked += 1) === 1 ? { tool: 'mkdir', args: { path: 'a' }, next: [{ tool: 'mkdir', args: { path: 'b' } }, { tool: 'mkdir', args: { path: 'c' } }] } : { done: 'x', status: 'partial' },
    tool: async (_name, args) => { ran.push(String(args.path)); return { ok: args.path !== 'b' }; },
  }, new AbortController().signal);
  assert.deepEqual(ran, ['a', 'b']);
  assert.equal(asked, 2);
});

test('going round in circles is pointed out more firmly but never ended by a counter, and waiting for a long command is not circling', async () => {
  let ran = 0; const seenResults: string[] = [];
  const circle = await runTask({ ...still,
    step: async turns => { if (turns.length) seenResults.push(turns.at(-1)!.result); return ran >= 9 ? { done: 'It cannot be done: the folder is locked.', status: 'blocked' as const } : { tool: 'list', args: { path: 'a' } }; },
    tool: async () => { ran += 1; return { ok: true, result: {} }; } }, new AbortController().signal);
  assert.equal(ran, 9);
  assert.match(circle!, /Blocked/);
  assert.ok(seenResults.some(result => /Do something different/.test(result)));
  assert.ok(seenResults.some(result => /completely different method/.test(result)));
  let polls = 0;
  const waited = await runTask({ ...still, step: async () => polls < 20 ? { tool: 'output', args: { id: 1 } } : { done: 'ready' }, tool: async () => { polls += 1; return { ok: true, result: { running: true } }; } }, new AbortController().signal);
  assert.equal(polls, 20);
  assert.match(waited!, /ready/);
});

test('a computer that goes silent is waited for without asking the model, then the task goes on', async () => {
  let asked = 0, mainCalls = 0, probes = 0; const waits: string[] = [];
  const answer = await runTask({ ...still,
    step: async () => { asked += 1; return asked === 1 ? { tool: 'list', args: { path: 'a' } } : { done: 'ok', status: 'complete' as const }; },
    tool: async name => { if (name === 'info') { probes += 1; if (probes < 6) throw new Error('offline'); return { ok: true, result: {} }; } mainCalls += 1; throw new Error('offline'); },
    onProgress: event => { if (event.phase === 'waiting') waits.push(event.what); },
  }, new AbortController().signal);
  assert.match(answer!, /ok/);
  assert.equal(asked, 2);
  assert.equal(mainCalls, 1);
  assert.equal(probes, 6);
  assert.ok(waits.length === 6 && waits.every(what => what === 'computer'));
});

test('only Stop ends the wait for a silent computer, and a wrong key is not waited out', async () => {
  const stop = new AbortController();
  const waiting = runTask({ ...still, step: async () => ({ tool: 'list', args: { path: 'a' } }), tool: async () => { throw new Error('offline'); }, pause: async () => { stop.abort(new Error('stopped')); } }, stop.signal);
  await assert.rejects(waiting, /stopped/);
  await assert.rejects(runTask({ ...still, step: async () => ({ tool: 'list', args: { path: 'a' } }), tool: async () => { throw Object.assign(new Error('another key'), { final: true }); } }, new AbortController().signal), /another key/);
});

test('a finished task is not sent back for an extra check round trip', async () => {
  const ran: string[] = [];
  const answer = await runTask({ ...still,
    step: async turns => !turns.length ? { tool: 'write', args: { path: 'a' }, next: [{ tool: 'read', args: { path: 'a' } }] } : { done: 'x', status: 'complete' },
    tool: async name => { ran.push(name); return { ok: true, result: {} }; },
  }, new AbortController().signal);
  assert.deepEqual(ran, ['write', 'read']);
  assert.match(answer!, /Completed green/);
});

test('replies that cannot be read do not end half-done work: it is asked for a smaller step, and stops only when that never helps', async () => {
  const unusable = () => Object.assign(new Error('The step returned nothing usable. Try it again.'), { status: 502 });
  let asked = 0; const told: string[] = [];
  const answer = await runTask({ ...still,
    step: async turns => { asked += 1; told.push(turns.at(-1)?.result ?? ''); if (asked < 5) throw unusable(); return { done: 'ok' }; },
    tool: async () => ({ ok: true }),
  }, new AbortController().signal);
  assert.equal(answer, 'ok');
  assert.match(told[2]!, /could not be read/);
  assert.doesNotMatch(told[1]!, /could not be read/);
  asked = 0;
  await assert.rejects(runTask({ ...still, step: async () => { asked += 1; throw unusable(); }, tool: async () => ({ ok: true }) }, new AbortController().signal));
  assert.equal(asked, 8);
});

/** Lets everything that is due run, so a test can hold one part open while the rest goes on. */
const breath = () => new Promise<void>(resolve => { setTimeout(resolve, 1); });

test('independent parts run side by side as chains, and the model goes on while a slow one is still under way', async () => {
  let slowDone = false, asked = 0; const started: string[] = [], seen: string[][] = [];
  const replies: Reply[] = [
    { tool: 'write', args: { path: 'C:\\a\\scene.py', text: 'x' }, after: [{ tool: 'run', args: { command: 'render' } }, { tool: 'see', args: { path: 'C:\\a\\r.png' } }],
      also: [{ tool: 'write', args: { path: 'C:\\a\\table.py', text: 'y' }, after: [{ tool: 'run', args: { command: 'python table.py' } }] }] },
    { tool: 'mkdir', args: { path: 'C:\\a\\out' } },
    { tool: 'wait', args: { parts: true } },
    { done: 'All made.', status: 'complete' },
  ];
  let notes = '';
  const answer = await runTask({ ...still, pause: breath,
    step: async (turns, _signal, picture) => { asked += 1; seen.push(turns.map(turn => turn.tool)); if (asked === 2) { notes = turns.at(-1)!.result; } if (asked === 3) slowDone = true; if (asked === 4) assert.ok(picture, 'the picture of the part that ended goes along'); return replies.shift()!; },
    tool: async (name, args) => {
      const what = `${name} ${String(args.command ?? args.path ?? args.id ?? '')}`;
      if (!what.startsWith('output') && !what.startsWith('wait')) started.push(what);
      if (name === 'run' && args.command === 'render') return { ok: true, result: { id: 1, running: true, working: true, output: '' } };
      if (name === 'output') return { ok: true, result: slowDone ? { id: 1, running: false, exitCode: 0, output: 'Saved' } : { id: 1, running: true, working: true, output: '' } };
      if (name === 'run') return { ok: true, result: { id: 2, running: false, exitCode: 0, output: 'made' } };
      if (name === 'see') return { ok: true, result: { image: 'data:image/jpeg;base64,AAAA' } };
      return { ok: true, result: {} };
    },
  }, new AbortController().signal);
  assert.match(answer!, /All made/);
  assert.ok(started.indexOf('run python table.py') < started.indexOf('see C:\\a\\r.png'), 'the quick part did not wait for the slow one');
  assert.ok(started.indexOf('mkdir C:\\a\\out') < started.indexOf('see C:\\a\\r.png'), 'the model worked on meanwhile');
  assert.match(notes, /Under way side by side.*scene\.py/);
  assert.deepEqual(seen[1], ['write', 'run', 'info'], 'only what has ended is told');
  assert.deepEqual(seen[3], ['write', 'run', 'mkdir', 'write', 'run', 'see'], 'the slow part follows when it ends, and the note about it is gone');
});

test('an answer given while parts are under way waits for them, and a part that fails says what was left out', async () => {
  let asked = 0; let last: string[] = [];
  const answer = await runTask({ ...still, pause: breath,
    step: async turns => { asked += 1; last = turns.map(turn => turn.result); return asked === 1
      ? { tool: 'list', args: { path: 'C:\\a' }, also: [{ tool: 'run', args: { command: 'bad' }, after: [{ tool: 'see', args: { path: 'C:\\a\\x.png' } }] }] }
      : { done: 'ok' }; },
    tool: async name => name === 'run' ? { ok: true, result: { id: 3, running: false, exitCode: 1, output: 'boom' } } : { ok: true, result: {} },
  }, new AbortController().signal);
  assert.equal(answer, 'ok');
  assert.match(last.at(-1)!, /boom[\s\S]*rest of this part was not done: Look at the picture/);
});

import { learnedHints, rememberRun } from './learned';
const memory = () => { const data = new Map<string, string>(); return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } }; };

test('finished work teaches the next similar task: the steps, what failed first, and what put it right', () => {
  const store = memory();
  const good = [{ tool: 'list', args: { path: 'C:\\a\\Downloads' }, result: '{"items":[]}' }, { tool: 'read', args: { path: 'x.pdf' }, result: '{"ok":true}' }];
  assert.equal(rememberRun('find the latest pdf in my downloads folder', good, {}, store), true);
  assert.ok(learnedHints('what is the latest pdf in my downloads', store)[0]!.includes('read x.pdf'));
  assert.deepEqual(learnedHints('battery drains fast', store), []);
  const run = (result: string) => ({ tool: 'run', args: { command: 'blender -b -P chair.py' }, result });
  const chair = [
    { tool: 'write', args: { path: 'chair.py', text: 'x'.repeat(5_000) }, result: '{"path":"chair.py"}' },
    run('{"exitCode":1,"output":"start\\nAttributeError: fcurves\\nBlender quit"}'),
    { tool: 'edit', args: { path: 'chair.py', old: 'a', new: 'channelbag.fcurves' }, result: '{"path":"chair.py"}' },
    run('{"exitCode":0,"output":"saved"}'),
  ];
  assert.equal(rememberRun('Use my Blender to make a wooden chair', chair, { ms: 80_000, asks: 3 }, store), true);
  const [hint] = learnedHints('make a wooden table with my Blender', store);
  for (const part of ['80 s', '3 replies', 'blender -b -P chair.py', 'AttributeError: fcurves', 'channelbag.fcurves']) assert.ok(hint!.includes(part), part);
  assert.ok(hint!.length < 2_900 && !hint!.includes('xxxx'));
  // The same request done slower later does not replace the quicker example.
  rememberRun('Use my Blender to make a wooden chair', chair.slice(0, 1).concat(chair.slice(3)), { ms: 400_000 }, store);
  assert.ok(learnedHints('make a wooden table with my Blender', store)[0]!.includes('80 s'));
  // Any language.
  rememberRun('मेरे ब्लेंडर में लकड़ी की कुर्सी बनाओ', chair, { ms: 90_000 }, store);
  assert.ok(learnedHints('ब्लेंडर में लकड़ी की मेज बनाओ', store)[0]!.includes('90 s'));
});

test('a finished answer without a status teaches too, a partial one does not', async () => {
  for (const [status, times] of [[undefined, 1], ['complete', 1], ['partial', 0]] as const) {
    let taught = 0, asked = 0;
    await runTask({ ...still, step: async () => asked++ ? { done: 'It is there.', status } : { tool: 'write', args: { path: 'a.txt', text: 'a' } }, tool: async () => ({ ok: true, result: { path: 'a.txt' } }), learn: () => { taught += 1; } }, new AbortController().signal);
    assert.equal(taught, times, String(status));
  }
});

test('a long task is never stopped by a clock or a counter', async () => {
  let asked = 0;
  const answer = await runTask({ ...still,
    step: async () => { asked += 1; return asked > 40 ? { done: 'finished', status: 'complete' } : { tool: 'list', args: { path: String(asked) } }; },
    tool: async () => ({ ok: true, result: { n: asked } }),
  }, new AbortController().signal);
  assert.equal(asked, 41);
  assert.equal(answer, '{=✓ Completed green}\n\nfinished');
});

test('a completed task reports its steps for learning, and a partial one does not', async () => {
  let learned = 0;
  const run = (status: 'complete' | 'partial') => { let n = 0; return runTask({ ...still, learn: () => { learned += 1; },
    step: async () => (n++ < 2 ? { tool: 'list', args: { path: String(n) } } : { done: 'ok', status }), tool: async () => ({ ok: true, result: {} }) }, new AbortController().signal); };
  await run('complete'); await run('partial');
  assert.equal(learned, 1);
});

test('the thinking view is told working out, doing and did, in that order, for each step', async () => {
  const events: string[] = [];
  const replies = [{ tool: 'read', args: { path: 'C:/a/b.txt' }, say: 'Reading the note' }, { done: 'ok', status: 'complete' as const }];
  await runTask({
    step: async () => replies.shift()!,
    tool: async () => ({ ok: true, result: {} }),
    approve: async () => true,
    onStep: () => undefined,
    onProgress: event => { if (event.phase === 'thinking') events.push('thinking'); else if (event.phase === 'doing') events.push(`doing:${event.doing}`); else if (event.phase === 'did') events.push(`did:${event.did}`); },
    pause: async () => undefined,
  }, new AbortController().signal);
  assert.deepEqual(events, ['thinking', 'doing:Reading b.txt', 'did:Read b.txt', 'thinking']);
});

test('a plan, the step being worked on, and the end of the plan are reported for the thinking view', async () => {
  const events: string[] = [];
  const replies: Reply[] = [
    { tool: 'list', args: { path: 'C:/a' }, plan: ['Find it', 'Save it'], step: 1 },
    { tool: 'copy', args: { path: 'C:/a/x', to: 'C:/b' }, step: 2 },
    { done: 'ok', status: 'complete' },
  ];
  await runTask({
    step: async () => replies.shift()!,
    tool: async () => ({ ok: true, result: {} }),
    approve: async () => true,
    onStep: () => undefined,
    onProgress: event => { if (event.phase === 'plan') events.push(`plan:${event.items.join('|')}`); else if (event.phase === 'planStep') events.push(`step:${event.index}`); else if (event.phase === 'planEnd') events.push(`end:${event.complete}`); },
    pause: async () => undefined,
  }, new AbortController().signal);
  assert.deepEqual(events, ['plan:Find it|Save it', 'step:1', 'step:2', 'end:true']);
});

test('specialists that do not need each other work at the same time, and both results reach the lead', async () => {
  const order: string[] = [];
  let seen: string[] = [];
  const replies: Reply[] = [{ tool: 'build', args: { task: 'site' }, also: [{ tool: 'app', args: { task: 'mail' } }], next: [{ tool: 'save_build', args: { to: 'x' } }] }, { done: 'ok', status: 'complete' }];
  const ids: number[] = [];
  await runTask({ ...still,
    step: async turns => { seen = turns.map(turn => turn.tool); return replies.shift()!; },
    tool: async name => {
      order.push(`start ${name}`);
      await new Promise(resolve => setTimeout(resolve, name === 'build' ? 20 : 1));
      order.push(`end ${name}`);
      return { ok: true, result: {} };
    },
    onProgress: event => { if (event.phase === 'did') ids.push(event.id!); },
  }, new AbortController().signal);
  assert.deepEqual(order, ['start build', 'start app', 'end app', 'end build', 'start save_build', 'end save_build']);
  assert.deepEqual(seen, ['build', 'app', 'save_build']);
  assert.deepEqual(ids, [2, 1, 3], 'each step in the thinking view is closed under its own number');
});

test('a specialist that already did a job is not run again, so nothing is built or sent twice', async () => {
  let runs = 0;
  let last = '';
  const replies: Reply[] = [{ tool: 'app', args: { task: 'send it' } }, { tool: 'list', args: { path: 'a' } }, { tool: 'app', args: { task: 'send it' } }, { done: 'ok' }];
  await runTask({ ...still,
    step: async turns => { last = turns.at(-1)?.result ?? ''; return replies.shift()!; },
    tool: async name => { if (name === 'app') runs += 1; return { ok: true, result: 'sent' }; },
  }, new AbortController().signal);
  assert.equal(runs, 1);
  assert.match(last, /already done[\s\S]*sent/i);
});

test('a failed specialist job can be tried again, and steps failing one after another are called out', async () => {
  let runs = 0;
  const results: string[] = [];
  const replies: Reply[] = [{ tool: 'app', args: { task: 'a' } }, { tool: 'app', args: { task: 'a' } }, { tool: 'read', args: { path: 'b' } }, { done: 'ok' }];
  await runTask({ ...still,
    step: async turns => { if (turns.length) results.push(turns.at(-1)!.result); return replies.shift()!; },
    tool: async () => { runs += 1; return { ok: false, error: `nope ${runs}` }; },
  }, new AbortController().signal);
  assert.equal(runs, 3);
  assert.doesNotMatch(results[1]!, /in a row/);
  assert.match(results[2]!, /3 steps in a row have failed/);
});

test('an answer that cannot change by asking again ends the task with its reason, without retrying', async () => {
  for (const status of [400, 413, 422]) {
    let asked = 0;
    await assert.rejects(
      askStep({ step: async () => { asked += 1; if (asked > 1) return { done: 'retried', status: 'complete' }; throw Object.assign(new Error(`refused ${status}`), { status }); }, tool: async () => ({ ok: true }), approve: async () => false, onStep: () => {}, pause: async () => {} }, [], new AbortController().signal),
      new RegExp(`refused ${status}`),
    );
    assert.equal(asked, 1);
  }
});

test('a one-step press is described by what is written on the control, never by a number it does not have', () => {
  assert.equal(shown('click', { window: 'Notepad', menu: 'File > Save as' }), 'Choose the menu File > Save as in Notepad');
  assert.equal(shown('click', { window: 'Settings', name: 'Dark mode', state: 'on' }), 'Set "Dark mode" to on in Settings');
  assert.equal(shown('click', { id: 4, name: 'OK' }), 'Click "OK" (control 4)');
});

test('waiting for something slow is not paid for one short look at a time', async () => {
  let clock = 0;
  const timed = { ...still, now: () => clock, pause: async (ms: number) => { clock += ms; } };
  // A program that takes 20 minutes to finish.
  let asked = 0;
  await runTask({ ...timed,
    step: async () => { asked += 1; return clock >= 1_200_000 ? { done: 'ready', status: 'complete' as const } : { tool: 'wait', args: { process: 'setup', gone: true } }; },
    tool: async () => ({ ok: true, result: { done: clock >= 1_200_000 } }) }, new AbortController().signal);
  assert.ok(asked <= 7, `the model was asked ${asked} times`);
  // The same command started again while it still runs is waited on longer each time, like asking for its output.
  clock = 0; asked = 0;
  await runTask({ ...timed,
    step: async () => { asked += 1; return clock >= 1_200_000 ? { done: 'ready', status: 'complete' as const } : { tool: 'run', args: { command: 'long' } }; },
    tool: async () => ({ ok: true, result: { id: 7, running: clock < 1_200_000, output: 'working' } }) }, new AbortController().signal);
  assert.ok(asked <= 8, `the model was asked ${asked} times`);
});

test('reading further and further past the end of a file is noticed as going round', async () => {
  let line = 480; const results: string[] = [];
  await runTask({ ...still,
    step: async turns => { if (turns.length) results.push(turns.at(-1)!.result); return line >= 486 ? { done: 'stopped', status: 'blocked' as const } : { tool: 'run', args: { command: `Get-Content a.ps1 | Select-Object -Skip ${line++}` } }; },
    tool: async () => ({ ok: true, result: { output: '', exitCode: 0 } }) }, new AbortController().signal);
  assert.match(results[0]!, /returned nothing/);
  assert.ok(results.some(result => /The same call has given/.test(result)));
});

test('steps that teach nothing new are pointed out ever more firmly, and only the model, Stop or the balance end the task', async () => {
  let ran = 0; const results: string[] = [];
  const answer = await runTask({ ...still,
    step: async turns => { if (turns.length) results.push(turns.at(-1)!.result); return ran >= 30 ? { done: 'Blocked: the package does not exist.', status: 'blocked' as const } : { tool: 'run', args: { command: `winget install thing --try ${ran}` } }; },
    tool: async () => { ran += 1; return { ok: false, error: `not found (attempt ${ran})` }; } }, new AbortController().signal);
  assert.equal(ran, 30, 'no counter ended the task before the model did');
  assert.match(answer!, /Blocked/);
  assert.ok(results.some(result => /reach it a different way/.test(result)));
  assert.ok(!results.some(result => /finish (now )?with status "blocked"/.test(result)), 'it is told to change its way, never to give up');
  assert.ok(results.some(result => /Do not take another step of the same kind/.test(result)));
  // Work that keeps learning is never ended, however long.
  let n = 0;
  const long = await runTask({ ...still, step: async () => n < 40 ? { tool: 'run', args: { command: `mkdir d${n}` } } : { done: 'made' }, tool: async () => { n += 1; return { ok: true, result: { output: '', exitCode: 0 } }; } }, new AbortController().signal);
  assert.equal(n, 40);
  assert.match(long!, /made/);
});

test('a command is always run when it is sent: after a change to its script the same line and the same output are a new result', async () => {
  // Live, 2026-12-23: a render prints "Saved" every time. The third one was refused, and the corrected chair was never rendered.
  let ran = 0, version = 0; const shown: string[] = [];
  await runTask({ ...still,
    step: async turns => { if (turns.length) shown.push(turns.at(-1)!.result); if (version >= 6) return { done: 'ok' }; version += 1; return { tool: 'write', args: { path: 'C:\\a\\make.py', text: `v${version}` }, next: [{ tool: 'run', args: { command: 'blender -b -P make.py' } }] }; },
    tool: async name => { if (name === 'run') ran += 1; return { ok: true, result: name === 'run' ? { exitCode: 0, output: 'Saved chair.png' } : { path: 'C:\\a\\make.py' } }; } }, new AbortController().signal);
  assert.equal(ran, 6);
  assert.ok(shown.every(result => !/same result|NOT run/.test(result)), shown.join('\n'));
});

test('the same text written again is named as no change, and nothing is held back for it', async () => {
  let ran = 0, sent = 0; const asked: string[] = [];
  await runTask({ ...still,
    step: async turns => { asked.push(turns.map(turn => turn.result).join('\n')); if (sent >= 2) return { done: 'ok' }; sent += 1; return { tool: 'write', args: { path: 'C:\\a\\make.py', text: 'v1' }, next: [{ tool: 'run', args: { command: 'python make.py' } }] }; },
    tool: async name => { if (name === 'run') ran += 1; return { ok: true, result: { exitCode: 0, output: 'done' } }; } }, new AbortController().signal);
  assert.equal(ran, 2);
  assert.doesNotMatch(asked[1]!, /letter for letter/);
  assert.match(asked[2]!, /letter for letter/);
});

test('a resumed task is told what is done and how to find its running commands, and does not run a finished specialist job again', async () => {
  const job = { task: 'a landing page' };
  const finished = [{ tool: 'build', args: job, result: JSON.stringify({ files: ['index.html'], checked: true }) }, { tool: 'run', args: { command: 'ffmpeg -i a.mp4 b.mp4' }, result: '{"id":3,"running":true}' }];
  const ran: string[] = [];
  const asked: Array<Array<{ tool: string; result: string }>> = [];
  const replies: Reply[] = [{ tool: 'build', args: job }, { done: 'ok', status: 'complete' }];
  await runTask({ ...still, resume: finished,
    step: async turns => { asked.push(turns); return replies.shift()!; },
    tool: async name => { ran.push(name); return { ok: true, result: {} }; } }, new AbortController().signal);
  assert.deepEqual(ran, [], 'the build was answered from its receipt');
  assert.match(asked[0]!.at(-1)!.result, /output with no id to list them/);
  assert.match(asked[0]!.at(-1)!.result, /do not repeat them/);
  assert.match(asked[1]!.at(-1)!.result, /already done earlier in this task/);
});

test('receipts are rebuilt from finished specialist steps only, never from failed or shortened ones', () => {
  const found = receiptsFrom([
    { tool: 'build', args: { task: 'a' }, result: '{"files":1}' },
    { tool: 'app', args: { task: 'b' }, result: 'Failed: not connected' },
    { tool: 'browser', args: { note: 'arguments shortened', url: 'x' }, result: '{"ok":true}' },
    { tool: 'run', args: { command: 'x' }, result: '{"exit":0}' },
  ]);
  assert.deepEqual([...found.keys()], [JSON.stringify(['build', { task: 'a' }])]);
});

test('steps that fall out of a very long task stay in view as a ledger, and the ledger survives being trimmed again', () => {
  const turns = Array.from({ length: 340 }, (_, i) => ({ tool: 'run', args: { command: `step ${i}` }, result: i === 5 ? 'Failed: nope' : '{"exitCode":0}' }));
  const first = trimHistory(turns);
  assert.equal(first.length, 301, 'the newest 300 plus one ledger');
  assert.match(first[0]!.result, /^Earlier steps, done and left out/);
  assert.match(first[0]!.result, /step 5"?\}? failed/);
  assert.match(first[0]!.result, /step 39/);
  assert.equal(first[1]!.args.command, 'step 40');
  // Saved, resumed and grown again: the old ledger is carried, not dropped as the oldest turn.
  const grown = [...first, ...Array.from({ length: 20 }, (_, i) => ({ tool: 'run', args: { command: `later ${i}` }, result: '{}' }))];
  const second = trimHistory(grown);
  assert.equal(second.filter(turn => turn.result.startsWith('Earlier steps')).length, 1);
  assert.match(second[0]!.result, /step 5/);
  assert.match(second[0]!.result, /step 59/);
  // A short task has no ledger.
  assert.equal(trimHistory(turns.slice(0, 10)).length, 10);
});

test('a step that needs the screen asks the person once and is sent again until the screen is free', async () => {
  let sent = 0; const said: string[] = [];
  const answer = await runTask({ ...still, onProgress: event => { if (event.phase === 'say') said.push(event.text); },
    step: async turns => turns.length ? { done: 'Saved.', status: 'complete' as const } : { tool: 'keys', args: { window: 'Report (window 12)', keys: '^s' } },
    tool: async () => { sent += 1; return sent < 4 ? { ok: false, needsScreen: true, error: 'busy' } : { ok: true, result: { sent: '^s', changed: ['content'] } }; } }, new AbortController().signal);
  assert.equal(sent, 4);
  assert.equal(said.length, 1);
  assert.match(said[0]!, /to work in Report\. Please take your hands off/);
  assert.match(answer!, /Saved/);
});

test('what was opened only to work in is closed at the end; what was shown, or was already open, stays', async () => {
  const closed: unknown[] = []; let turn = 0;
  const opens = [{ target: 'calc.exe' }, { target: 'report.pdf', show: true }, { target: 'mail' }];
  await runTask({ ...still, step: async () => turn < 3 ? { tool: 'open', args: opens[turn++]! } : { done: '1,296', status: 'complete' as const },
    tool: async (name, args) => { if (name === 'window') { closed.push(args); return { ok: true, result: {} }; } return { ok: true, result: { window: 'x', number: 40 + turn, wasOpen: turn === 3 } }; } }, new AbortController().signal);
  assert.deepEqual(closed, [{ window: '(window 41)', action: 'close' }]);
});

const edits = async (allowed: boolean, second = 'a.py') => {
  const edit = (path: string, find: string) => ({ tool: 'edit', args: { path, find, text: 'x' } });
  const replies: Reply[] = [{ ...edit('a.py', '1'), next: [edit(second, '2'), edit('a.py', '3')] }, edit('a.py', '4'), { done: 'ok', status: 'partial' }];
  const asked: string[] = [];
  const done: unknown[] = [];
  await runTask({
    step: async () => replies.shift() ?? { done: 'ok', status: 'partial' },
    tool: async (_name, args, approved) => { if (approved) done.push(args); return approved ? { ok: true, result: { edited: true } } : { ok: false, needsApproval: true }; },
    approve: async (name, args) => { asked.push(shown(name, args)); return allowed; },
    onStep: () => undefined,
    pause: async () => undefined,
  }, new AbortController().signal);
  return { asked, done };
};

test('changes to one file in one reply are one question that says how many, and the next reply asks again', async () => {
  const { asked, done } = await edits(true);
  assert.deepEqual(asked, ['Edit a.py (3 changes)', 'Edit a.py']);
  assert.deepEqual(done.map(args => (args as { find: string }).find), ['1', '2', '3', '4']);
  assert.ok(done.every(args => !('changes' in (args as object))), 'the count is for the card only');
});

test('another file in the same reply is still asked about, and a refusal is never turned into a yes', async () => {
  assert.deepEqual((await edits(true, 'b.py')).asked.slice(0, 2), ['Edit a.py (2 changes)', 'Edit b.py']);
  assert.deepEqual((await edits(false)).done, []);
});

test('the picture a finished command made goes to the model with the result, without a reply spent on asking for it', async () => {
  const went = async (exitCode: number, seeable: boolean) => {
    const replies: Reply[] = [{ tool: 'run', args: { command: "blender -b --python 'C:\\x\\s.py' -- --out 'C:\\x\\a b.png'" } }, { done: 'ok', status: 'partial' }];
    const pictures: Array<string | undefined> = [];
    const tools: string[] = [];
    let last = '';
    await runTask({
      step: async (turns, _signal, picture) => { pictures.push(picture); last = turns.map(turn => `${turn.tool}:${turn.result}`).join('|'); return replies.shift() ?? { done: 'ok', status: 'partial' }; },
      tool: async (name, args) => { tools.push(name === 'see' ? `see ${String(args.path)}` : name); return name === 'see' ? seeable ? { ok: true, result: { path: args.path, image: 'data:image/png;base64,AA' } } : { ok: false, error: 'not found' } : { ok: true, result: { id: 1, running: false, exitCode, output: 'SAVED' } }; },
      approve: async () => true, onStep: () => undefined, pause: async () => undefined,
    }, new AbortController().signal);
    return { pictures, tools, last };
  };
  const good = await went(0, true);
  assert.deepEqual(good.tools, ['run', 'see C:\\x\\a b.png']);
  assert.equal(good.pictures[1], 'data:image/png;base64,AA');
  const gone = await went(0, false);
  assert.equal(gone.pictures[1], undefined);
  assert.doesNotMatch(gone.last, /see:/, 'a file that is not there is not reported as a failed step');
  assert.deepEqual((await went(1, true)).tools, ['run'], 'a command that failed made nothing to look at');
});

test('only one picture with a full path counts as the one a command made', () => {
  const made = (command: string) => pictureMade({ name: 'run', args: { command }, answer: { ok: true, result: { exitCode: 0, output: '' } } });
  assert.equal(made('magick a.svg /home/me/out.webp'), '/home/me/out.webp');
  assert.equal(made('ffmpeg -i C:\\v.mp4 -frames:v 1 C:\\v\\one.jpg; echo ok'), 'C:\\v\\one.jpg');
  assert.equal(made('magick C:\\a.png C:\\b.png'), undefined);
  assert.equal(made('python draw.py --out chart.png'), undefined);
  assert.equal(made('ffmpeg -i C:\\v.mp4 C:\\v\\f_%03d.mp4'), undefined);
  assert.equal(made('Remove-Item "$d\\x.png"'), undefined);
  assert.equal(made("cd 'C:\\my chair'; blender -b --python scene.py -- --out p8.png --quick"), 'C:\\my chair\\p8.png');
  assert.equal(made('cd /home/me && python draw.py ./out/chart.png'), '/home/me/out/chart.png');
});

test('nine moments of a finished film go to the model with its measurement', async () => {
  const replies: Reply[] = [{ tool: 'run', args: { command: 'python C:\\f\\film.py' } }, { done: 'ok', status: 'partial' }];
  const pictures: Array<string | undefined> = [], seen: unknown[] = [];
  await runTask({
    step: async (_turns, _signal, picture) => { pictures.push(picture); return replies.shift() ?? { done: 'ok', status: 'partial' }; },
    tool: async (name, args) => {
      if (name === 'see') { seen.push(args.path); return { ok: true, result: { path: args.path, image: 'data:image/jpeg;base64,AA' } }; }
      return { ok: true, result: args.id === 9 ? { id: 9, running: false, exitCode: 0, output: 'CHECK every frame can be read\r\nCHECK LOOK C:\\T\\xroga-look-a b.jpg\r\nCHECK RESULT a b.mp4: nothing open' } : { id: 1, running: false, exitCode: 0, output: '' } };
    },
    measure: async () => ({ ok: true, result: { id: 9, running: true } }),
    ...still,
  }, new AbortController().signal);
  assert.deepEqual(seen, ['C:\\T\\xroga-look-a b.jpg']);
  assert.equal(pictures[1], 'data:image/jpeg;base64,AA');
});

test('a new look brings the other latest pictures with it, says what changed since, and keeps what was said', async () => {
  const shot = (name: string) => `data:image/jpeg;base64,${name}`;
  const replies: Reply[] = [
    { tool: 'see', args: { path: '/g/menu.png' } }, { say: 'The menu is right.', tool: 'write', args: { path: '/g/index.html', text: 'a' } },
    { tool: 'see', args: { path: '/g/race.png' } }, { say: 'Trees are cut off.', tool: 'see', args: { path: '/g/menu.png' } }, { done: 'ok', status: 'partial' },
  ];
  const sent: Array<string[]> = []; let last: Turn[] = [];
  await runTask({
    step: async (turns, _signal, picture, _clock, others) => { last = turns; if (picture) sent.push([...others ?? [], picture]); return replies.shift()!; },
    tool: async (name, args) => name === 'see' ? { ok: true, result: { image: shot(String(args.path)) } } : { ok: true, result: {} },
    approve: async () => true, onStep: () => undefined, pause: async () => undefined,
  }, new AbortController().signal);
  assert.deepEqual(sent, [[shot('/g/menu.png')], [shot('/g/menu.png'), shot('/g/race.png')], [shot('/g/race.png'), shot('/g/menu.png')]]);
  const looks = last.filter(turn => turn.tool === 'see').map(turn => turn.result);
  assert.match(looks[0]!, /What you said on seeing it: The menu is right\./);
  assert.match(looks[1]!, /menu\.png \(looked at before you changed index\.html\)/);
  assert.match(looks[1]!, /Trees are cut off/);
});

test('a picture nothing was said about stays in front of the model until it says what it shows or looks at another', async () => {
  const shot = (name: string) => `data:image/jpeg;base64,${name}`;
  const read = { tool: 'read', args: { path: '/g/main.js' } };
  const replies: Reply[] = [
    { tool: 'see', args: { path: '/g/a.png' } }, read, read, { ...read, say: 'The ship is too dark.' }, read,
    { tool: 'see', args: { path: '/g/b.png' } }, read, { tool: 'see', args: { path: '/g/c.png' } }, { say: 'Right.', done: 'ok', status: 'partial' },
  ];
  const sent: Array<string | undefined> = [], asked: boolean[] = []; let last: Turn[] = [];
  await runTask({
    step: async (turns, _signal, picture) => { last = turns; sent.push(picture); asked.push(/need not be taken again/.test(turns.map(turn => turn.result).join())); return replies.shift()!; },
    tool: async (name, args) => name === 'see' ? { ok: true, result: { image: shot(String(args.path)) } } : { ok: true, result: { text: 'code' } },
    approve: async () => true, onStep: () => undefined, pause: async () => undefined,
  }, new AbortController().signal);
  const a = shot('/g/a.png'), b = shot('/g/b.png');
  assert.deepEqual(sent, [undefined, a, a, a, undefined, undefined, b, b, shot('/g/c.png')]);
  assert.deepEqual(asked, [false, false, true, true, false, false, false, true, false], 'said only while it is shown again');
  assert.match(last.find(turn => turn.tool === 'see')!.result, /What you said on seeing it: The ship is too dark\./);
});

test('a long result found again is sent once, and a long history keeps its beginning unchanged from step to step', () => {
  const found = `{"output":"${'line '.repeat(300)}"}`;
  const search = (): Turn => ({ tool: 'run', args: { command: 'search' }, result: found });
  const sent = trimHistory([search(), search(), search()]);
  assert.equal(sent[0]!.result, found);
  assert.match(sent[2]!.result, /same result as the last time/);
  // When the first one had to be shortened, the newest one has the text.
  const long = trimHistory([search(), ...Array.from({ length: 10 }, (_, at): Turn => ({ tool: 'run', args: { command: `other ${at}` }, result: `${at}${'y'.repeat(20_000)}` })), search()]);
  assert.match(long[0]!.result, /middle left out/);
  assert.equal(long.at(-1)!.result, found);
  const turns: Turn[] = Array.from({ length: 60 }, (_, at) => ({ tool: 'run', args: { command: `step ${at}` }, result: `${at}${'z'.repeat(5_000)}` }));
  let moved = 0;
  for (let at = 40; at < 60; at++) {
    const before = trimHistory(turns.slice(0, at)), after = trimHistory(turns.slice(0, at + 1));
    if (before.some((turn, one) => turn.result !== after[one]!.result)) moved++;
  }
  assert.ok(moved <= 3, `the beginning changed ${moved} times in 20 steps`);
});

test('a step that sends or pays is not repeated without the person, even with full access', async () => {
  const pay = { tool: 'click', args: { window: 'Shop', name: 'Pay', final: true } };
  for (const allowed of [false, true]) {
    const replies: Reply[] = [pay, { ...pay, say: 'Pressing Pay once more' } as Reply, { done: 'ok' }];
    const sent: boolean[] = [], cards: string[] = [];
    await runTask({
      step: async () => replies.shift()!,
      tool: async (_name, _args, approved) => { sent.push(approved); return { ok: true, result: {} }; },
      approve: async (name, args) => { cards.push(shown(name, args)); return allowed; },
      onStep: () => undefined,
    }, new AbortController().signal);
    assert.deepEqual(sent, allowed ? [false, true] : [false]);
    assert.equal(cards.length, 1);
    assert.match(cards[0]!, /already done once/);
  }
});

test('however many pictures are looked at, a step never carries more than the server takes', async () => {
  const names = 'abcdefghij'.split('');
  const see = (name: string) => ({ tool: 'see', args: { path: `/g/${name}.png` } });
  // Several looks in one reply, as when every part of a piece is looked at in turn.
  const replies: Reply[] = [see('a'), { ...see('b'), next: [see('c'), see('d')] }, { say: 'Seen.', ...see('e'), also: names.slice(5).map(see) }, { done: 'ok', status: 'partial' }] as Reply[];
  let most = 0;
  await runTask({
    step: async (_turns, _signal, _picture, _clock, others) => { most = Math.max(most, others?.length ?? 0); return replies.shift()!; },
    tool: async (name, args) => name === 'see' ? { ok: true, result: { image: `data:image/jpeg;base64,${String(args.path).length}` + Buffer.from(String(args.path)).toString('hex') } } : { ok: true, result: {} },
    approve: async () => true, onStep: () => undefined, pause: async () => undefined,
  }, new AbortController().signal);
  assert.ok(most <= 5, `${most} further pictures were sent`);
});
