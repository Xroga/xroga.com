import assert from 'node:assert/strict';
import test from 'node:test';
import { severalAtOnce } from './severalAtOnce.js';

test('every item is worked on, in order, never more than the given number at once', async () => {
  let now = 0, most = 0;
  const out = await severalAtOnce(Array.from({ length: 150 }, (_, at) => at), async (at) => { most = Math.max(most, ++now); await new Promise((go) => setTimeout(go, at % 3)); now--; return at * 2; }, 12);
  assert.deepEqual(out, Array.from({ length: 150 }, (_, at) => at * 2));
  assert.equal(most, 12);
  assert.deepEqual(await severalAtOnce([], async () => 1), []);
  await assert.rejects(severalAtOnce([1, 2], async () => { throw new Error('down'); }), /down/);
});
