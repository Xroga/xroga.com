import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeCall as shown, runTask, trimHistory, type Reply } from './agent';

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
  const turns = Array.from({ length: 20 }, () => ({ tool: 'read', args: { path: 'a' }, result: 'x'.repeat(20_000) }));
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

test('no balance is not retried', async () => {
  let asked = 0;
  await assert.rejects(runTask({ ...still, step: async () => { asked += 1; throw Object.assign(new Error('no balance'), { status: 402 }); }, tool: async () => ({ ok: true }) }, new AbortController().signal), /no balance/);
  assert.equal(asked, 1);
});

test('a lost answer is reported to the model and the action is not repeated by itself', async () => {
  let ran = 0;
  const answer = await runTask({ ...still,
    step: async turns => turns.length ? { done: turns[0]!.result, status: 'partial' } : { tool: 'move', args: { path: 'a', to: 'b' } },
    tool: async () => { ran += 1; throw new Error('connection reset'); },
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

test('going round in circles ends honestly, but waiting for a long command does not', async () => {
  let ran = 0;
  const circle = await runTask({ ...still, step: async () => ({ tool: 'list', args: { path: 'a' } }), tool: async () => { ran += 1; return { ok: true, result: {} }; } }, new AbortController().signal);
  assert.equal(ran, 6);
  assert.match(circle!, /^\{=Partly done orange\}/);
  let polls = 0;
  const waited = await runTask({ ...still, step: async () => polls < 20 ? { tool: 'output', args: { id: 1 } } : { done: 'ready' }, tool: async () => { polls += 1; return { ok: true, result: { running: true } }; } }, new AbortController().signal);
  assert.equal(polls, 20);
  assert.match(waited!, /ready/);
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

test('a step the model keeps answering unusably is given up after three asks, not five with long waits', async () => {
  let asked = 0, waited = 0;
  await assert.rejects(runTask({ ...still,
    step: async () => { asked += 1; throw Object.assign(new Error('The step returned nothing usable. Try it again.'), { status: 502 }); },
    pause: async (ms: number) => { waited += ms; },
    tool: async () => ({ ok: true }),
  }, new AbortController().signal));
  assert.equal(asked, 3);
  assert.ok(waited <= 4_000);
});
