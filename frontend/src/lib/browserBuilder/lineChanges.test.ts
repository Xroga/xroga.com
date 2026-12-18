import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lineChanges } from './lineChanges';
import { modelSteps } from './modelSteps';

test('only changed lines and their neighbours are listed', () => {
  const before = Array.from({ length: 20 }, (_, i) => 'line ' + i).join('\n');
  const change = lineChanges(before, before.replace('line 10', 'ten'));
  assert.deepEqual([change.added, change.removed], [1, 1]);
  assert.deepEqual(change.lines.map((line) => line.mark + line.text), [' line 8', ' line 9', '-line 10', '+ten', ' line 11', ' line 12']);
});

test('a busy server is tried again and a refusal is not', async () => {
  let calls = 0;
  const busy = modelSteps(async () => { if (++calls < 3) throw Object.assign(new Error('busy'), { status: 503 }); return { plan: ['a'] }; }, () => 'id', false, async () => {});
  assert.deepEqual(await busy.plan('x', 'none'), ['a']);
  assert.equal(calls, 3);
  calls = 0;
  const refused = modelSteps(async () => { calls++; throw Object.assign(new Error('no balance'), { status: 402 }); }, () => 'id', false, async () => {});
  await assert.rejects(refused.plan('x', 'none'), /no balance/);
  assert.equal(calls, 1);
});

test('a step that never answers is given up on and tried again, then reported', async () => {
  let calls = 0;
  const hung = modelSteps((_body, signal) => { calls++; return new Promise((_, reject) => signal?.addEventListener('abort', () => reject(new Error('aborted')))); }, () => 'id', false, async () => {}, {}, 10);
  await assert.rejects(hung.plan('x', 'none'), /took too long/);
  assert.equal(calls, 3);
  const controller = new AbortController();
  const stopped = modelSteps((_body, signal) => new Promise((_, reject) => signal?.addEventListener('abort', () => reject(new Error('stopped')))), () => 'id', false, async () => {}, {}, 5_000);
  const waiting = stopped.plan('x', 'none', controller.signal);
  controller.abort();
  await assert.rejects(waiting, /stopped/);
});
