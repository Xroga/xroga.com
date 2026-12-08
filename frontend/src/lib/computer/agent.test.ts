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

