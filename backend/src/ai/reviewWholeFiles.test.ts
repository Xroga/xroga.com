import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildReviewBatches } from './qa.js';

test('an ordinary script is reviewed whole, so it is never reported as cut off', () => {
  const script = 'x'.repeat(40_000);
  const { batches } = buildReviewBatches([{ path: 'script.js', content: script }], []);
  assert.deepEqual(batches[0]!.truncated, []);
  assert.ok(batches[0]!.sample.includes(script));
  const source = readFileSync(new URL('./qa.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /opts\.js\.slice\(0, 4000\)/);
  assert.match(source, /never report the cut itself/);
});
