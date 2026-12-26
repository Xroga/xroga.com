import assert from 'node:assert/strict';
import test from 'node:test';
import { runTask, type AgentDeps, type Reply, type ToolAnswer, type Turn } from './agent';
import type { Clock } from './finish';

const signal = () => new AbortController().signal;
type Made = Record<string, { size: number; changed: number }>;
/** A computer that keeps files: `make` says what an action leaves behind. */
function computer(replies: Reply[] | ((turns: Turn[]) => Reply), disk: Made, make: (name: string, args: Record<string, unknown>, at: number) => void = () => undefined) {
  let at = 1_000_000;
  const did: string[] = [], shown: string[] = [];
  let asked = 0, clock: Clock | undefined;
  const deps: AgentDeps = {
    step: async turns => { asked += 1; at += 10_000; shown.push(turns.map(turn => turn.result).join('\n')); return typeof replies === 'function' ? replies(turns) : replies.shift()!; },
    tool: async (name, args): Promise<ToolAnswer> => {
      if (name === 'wait' && args.now) { const file = disk[String(args.path)]; return { ok: true, result: file ? { done: true, ...file } : { done: false } }; }
      did.push(name); at += 1_000; make(name, args, at);
      return { ok: true, result: name === 'see' ? { image: 'data:image/jpeg;base64,AA', n: at } : { output: `ok ${did.length}`, n: at } };
    },
    approve: async () => true, onStep: () => undefined, pause: async ms => { at += ms; }, now: () => at, timed: value => { clock = value; },
  };
  return { deps, did, shown, asked: () => asked, clock: () => clock };
}
const needs = [{ what: 'the poster', path: 'C:\\out\\poster.png' }];
const makes = (disk: Made) => (name: string, _args: unknown, at: number) => { if (name === 'run') disk['C:\\out\\poster.png'] = { size: 5_000, changed: at }; };

test('a result that is there and right may still be made better: what the model sends is carried out, and it is told it may finish', async () => {
  const disk: Made = {};
  const c = computer([
    { tool: 'run', args: { command: 'python make.py' }, needs, next: [{ tool: 'see', args: { path: 'C:\\out\\poster.png' } }] },
    { tool: 'run', args: { command: 'python polish.py' }, check: { right: true } },
    { done: 'Your poster is ready.', status: 'complete' },
  ], disk, makes(disk));
  assert.match((await runTask(c.deps, signal()))!, /Completed[\s\S]*ready/);
  assert.deepEqual(c.did, ['run', 'see', 'run']);
  assert.match(c.shown[1]!, /Everything the person receives is on the computer: C:\\out\\poster\.png/);
  assert.match(c.shown[2]!, /You said the result is right[\s\S]*otherwise give the answer/);
});

test('named faults are corrected, shown again with the next picture, and a fault that stays is pointed out', async () => {
  const disk: Made = {};
  const look = { tool: 'see', args: { path: 'C:\\out\\poster.png' } };
  const c = computer([
    { tool: 'run', args: { command: '1' }, needs, next: [look] },
    { tool: 'run', args: { command: '2' }, check: { right: false, wrong: ['the headline is cut off'] }, next: [look] },
    { tool: 'run', args: { command: '3' }, check: { right: false, wrong: ['the headline is still cut off'] }, next: [look] },
    { done: 'Ready.', status: 'complete', check: { right: true } },
  ], disk, makes(disk));
  await runTask(c.deps, signal());
  assert.deepEqual(c.did, ['run', 'see', 'run', 'see', 'run', 'see']);
  assert.match(c.shown[2]!, /Last time you named as wrong: "the headline is cut off"/);
  assert.match(c.shown[3]!, /Still wrong after a correction: the headline is still cut off/);
  assert.doesNotMatch(c.shown[3]!, /only something the person asked for/);
});

test('a file that was promised and is not on the computer is made, not reported as done', async () => {
  const disk: Made = {};
  const c = computer([
    { tool: 'open', args: { target: 'gimp' }, needs },
    { done: 'Your poster is saved.', status: 'complete' },
    { tool: 'run', args: { command: 'python make.py' } },
    { done: 'Your poster is saved.', status: 'complete' },
  ], disk, makes(disk));
  assert.match((await runTask(c.deps, signal()))!, /Completed/);
  assert.match(c.shown[2]!, /it is not on the computer\. Make it now, yourself/);
  const never = computer([{ tool: 'open', args: { target: 'gimp' }, needs }, { done: 'Saved.', status: 'complete' }, { done: 'Saved.', status: 'complete' }], {});
  assert.match((await runTask(never.deps, signal()))!, /Partly done/);
  // An answer that does not say how it ended is checked the same way, and carries no label of its own.
  const silent = computer([{ tool: 'open', args: { target: 'gimp' }, needs }, { done: 'Saved.' }, { done: 'Saved.' }], {});
  assert.match((await runTask(silent.deps, signal()))!, /Partly done/);
  const plain = computer([{ tool: 'open', args: { target: 'gimp' } }, { done: 'The window is open.' }], {});
  assert.doesNotMatch((await runTask(plain.deps, signal()))!, /Partly done|Completed/);
});

test('a file from before the task proves nothing about it, and finding an old file is still a finished task', async () => {
  const c = computer([{ tool: 'open', args: { target: 'x' }, needs }, { done: 'Here it is.', status: 'complete' }], { 'C:\\out\\poster.png': { size: 9, changed: 5 } });
  assert.match((await runTask(c.deps, signal()))!, /Completed/);
  assert.doesNotMatch(c.shown.join(), /Everything the person receives/);
});

test('without needs or check nothing changes, and the same needs sent again do not reopen a finished result', async () => {
  const plain = computer([{ tool: 'run', args: { command: 'a' } }, { tool: 'run', args: { command: 'b' } }, { done: 'ok', status: 'complete' }], {});
  await runTask(plain.deps, signal());
  assert.deepEqual(plain.did, ['run', 'run']);
  const disk: Made = {};
  let n = 0;
  const c = computer(() => ++n === 1 ? { tool: 'run', args: { command: '1' }, needs } : n < 4 ? { tool: 'run', args: { command: String(n) }, needs, check: { right: true } } : { done: 'ok', status: 'complete' }, disk, makes(disk));
  await runTask(c.deps, signal());
  // Nothing the model sends is held back.
  assert.deepEqual(c.did, ['run', 'run', 'run']);
});

test('a task taken up again still knows what the person will receive', async () => {
  const disk: Made = { 'C:\\out\\poster.png': { size: 5, changed: 900 } };
  const c = computer([{ tool: 'see', args: { path: 'C:\\out\\poster.png' } }, { done: 'ok', status: 'complete' }], disk);
  c.deps.resume = [{ tool: 'info', args: {}, result: `What the person will receive: ${JSON.stringify(needs)}` }, { tool: 'run', args: { command: 'x' }, result: 'ok' }];
  await runTask(c.deps, signal());
  assert.match(c.shown[1]!, /Everything the person receives is on the computer/);
});

test('two ways taken in turns are noticed, though no call repeats the one before it', async () => {
  let n = 0;
  let last = '';
  const deps: AgentDeps = {
    step: async turns => { last = turns.at(-1)?.result ?? last; return n < 12 ? { tool: 'run', args: { command: n % 2 ? 'way b' : 'way a' } } : { done: 'ok', status: 'partial' }; },
    tool: async () => { n += 1; return { ok: true, result: { exitCode: 1, output: `error from way ${n % 2 ? 'a' : 'b'}` } }; },
    approve: async () => true, onStep: () => undefined, pause: async () => undefined,
  };
  await runTask(deps, signal());
  assert.match(last, /nothing new|completely different method/);
});

test('the time of a task is split into the model, the computer and the person, and Stop still reports it', async () => {
  const disk: Made = {};
  const c = computer([{ tool: 'run', args: { command: '1' }, needs }, { done: 'ok', status: 'complete' }], disk, makes(disk));
  await runTask(c.deps, signal());
  const clock = c.clock()!;
  assert.equal(clock.model, 20_000);
  assert.equal(clock.asks, 2);
  assert.equal(clock.steps, 1);
  assert.ok(clock.tools >= 1_000 && clock.total >= clock.model + clock.tools && clock.ready! < clock.total);
  const stop = new AbortController();
  const stopped = computer(() => { stop.abort(new Error('stopped')); return { done: 'x' }; }, {});
  await assert.rejects(runTask(stopped.deps, stop.signal));
  assert.ok(stopped.clock());
});

test('a measurement that still names faults comes back once before the answer, and a later good one ends it', async () => {
  const answers = ['CHECK LOOSE: Back\nCHECK RESULT chair.blend: 7 open (0.3 s)', 'CHECK RESULT chair.blend: nothing open (0.3 s)'];
  const seen: string[][] = [];
  const replies: Reply[] = [
    { tool: 'run', args: { command: 'blender -b' } },
    { done: 'The chair is finished.', status: 'complete' },
    { tool: 'run', args: { command: 'blender -b --fixed' } },
    { done: 'The chair is finished.', status: 'complete' },
  ];
  const deps: AgentDeps = {
    step: async turns => { seen.push(turns.map(turn => turn.result)); return replies.shift()!; },
    tool: async () => ({ ok: true, result: { exitCode: 0, output: answers.shift() } }),
    approve: async () => true, onStep: () => undefined,
  };
  assert.match((await runTask(deps, signal()))!, /Completed/);
  assert.match(seen[2]!.at(-1)!, /still names places to put right in chair\.blend \(7\)/);
  assert.equal(replies.length, 0);
});

test('what is meant to hang free does not hold the answer for ever', async () => {
  let asked = 0;
  const deps: AgentDeps = {
    step: async () => (asked += 1) === 1 ? { tool: 'run', args: { command: 'x' } } : { done: 'Done. The lamp hangs free, as you asked.', status: 'complete' },
    tool: async () => ({ ok: true, result: { output: 'CHECK RESULT room.blend: 1 open' } }),
    approve: async () => true, onStep: () => undefined,
  };
  assert.match((await runTask(deps, signal()))!, /Completed[\s\S]*as you asked/);
  assert.equal(asked, 3);
});

/** Runs replies against a computer whose tools answer with `results`. Tells what was answered and how often the model was asked. */
async function ahead(reply: Reply, results: Record<string, unknown>, disk: Made = {}, fails = '') {
  let asked = 0;
  const deps: AgentDeps = {
    step: async () => (asked += 1) === 1 ? reply : { done: 'The model looked and answered.', status: 'complete' },
    tool: async (name, args): Promise<ToolAnswer> => {
      if (name === 'wait') { const file = disk[String(args.path)]; return { ok: true, result: file ? { done: true, ...file } : { done: false } }; }
      return name === fails ? { ok: false, error: 'no' } : { ok: true, result: results[name] ?? { ok: true } };
    },
    approve: async () => true, onStep: () => undefined, now: () => 1_000_000,
  };
  const answer = (await runTask(deps, signal()))!;
  return { answer, asked };
}

test('an answer given with the steps is shown at once when they prove it, with the values they returned', async () => {
  const folder = await ahead({ tool: 'mkdir', args: { path: 'C:\\out\\Bills' }, then: 'The folder C:\\out\\Bills is there.' }, {});
  assert.equal(folder.asked, 1);
  assert.match(folder.answer, /Completed[\s\S]*Bills is there/);
  const file = 'C:\\out\\poster.png';
  const made = await ahead({ tool: 'run', args: { command: 'python make.py' }, as: 'r', needs, then: 'Your poster is ready: {{r.size}}.' }, { run: { exitCode: 0, output: '{"size":"A4"}' } }, { [file]: { size: 9, changed: 1_000_000 } });
  assert.equal(made.asked, 1);
  assert.match(made.answer, /ready: A4\./);
});

test('an answer given ahead is dropped, and the model asked, whenever the record does not prove it', async () => {
  const run = { tool: 'run', args: { command: 'python make.py' }, then: 'Your poster is ready.' };
  const there: Made = { 'C:\\out\\poster.png': { size: 9, changed: 1_000_000 } };
  const cases: Array<[string, Reply, Record<string, unknown>, Made, string?]> = [
    ['a command without a file to prove it', run, { run: { exitCode: 0, output: 'ok' } }, {}],
    ['the file is not there', { ...run, needs }, { run: { exitCode: 0, output: 'ok' } }, {}],
    ['the command failed', { ...run, needs }, { run: { exitCode: 1, output: '' } }, there],
    ['an error was printed', { ...run, needs }, { run: { exitCode: 0, output: '+ FullyQualifiedErrorId : PathNotFound' } }, there],
    ['a measurement names faults', { ...run, needs }, { run: { exitCode: 0, output: 'CHECK RESULT a.blend: 2 open' } }, there],
    ['a step after it failed', { ...run, needs, next: [{ tool: 'copy', args: { from: 'a', to: 'b' } }] }, { run: { exitCode: 0, output: 'ok' } }, there, 'copy'],
    ['a click has to be looked at', { tool: 'click', args: { name: 'Save' }, then: 'Saved.' }, {}, {}],
    ['only looking', { tool: 'list', args: { path: 'C:\\out' }, then: 'It is empty.' }, { list: { entries: [] } }, {}],
    ['a place the steps never reached', { tool: 'mkdir', args: { path: 'C:\\out' }, then: 'It is in C:\\elsewhere\\file.txt.' }, {}, {}],
    ['a value that is not there', { tool: 'mkdir', args: { path: 'C:\\out' }, as: 'm', then: 'Made {{m.nothing}} and {{other}}.' }, {}, {}],
  ];
  for (const [why, reply, results, disk, fails] of cases) {
    const outcome = await ahead(reply, results, disk, fails);
    assert.ok(outcome.asked >= 2, why);
    assert.match(outcome.answer, /The model looked/, why);
  }
});

test('while a long reply is being written the person is told so, and not after it came', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const heard: boolean[] = [];
  let reply!: (value: Reply) => void;
  const run = runTask({
    step: () => new Promise<Reply>(resolve => { reply = resolve; }), tool: async () => ({ ok: true }), approve: async () => true, onStep: () => undefined,
    onProgress: event => { if (event.phase === 'thinking') heard.push(Boolean(event.writing)); },
  }, signal());
  await Promise.resolve();
  t.mock.timers.tick(14_000);
  assert.deepEqual(heard, [false]);
  t.mock.timers.tick(1_000);
  assert.deepEqual(heard, [false, true]);
  reply({ done: 'Here it is.', status: 'question' });
  await run;
  t.mock.timers.tick(60_000);
  assert.deepEqual(heard, [false, true]);
});
