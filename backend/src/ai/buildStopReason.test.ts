import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildStopReason } from './buildStopReason.js';

test('the reader is told why a build stopped, without any raw provider words', () => {
  assert.match(buildStopReason(Object.assign(new Error('secret detail'), { code: 'OUT_OF_TOKENS' })).message, /token allowance ran out/);
  assert.match(buildStopReason(Object.assign(new Error('secret detail'), { status: 429 })).message, /rate limited/);
  for (const error of [new Error('secret detail'), undefined]) {
    const said = buildStopReason(error);
    assert.equal(said.code, 'BUILD_INTERRUPTED');
    assert.doesNotMatch(said.message, /secret detail/);
  }
});

test('the build worker records that reason', () => {
  assert.match(readFileSync(new URL('../scripts/runCanonicalWorker.ts', import.meta.url), 'utf8'), /buildStopReason\(error\)/);
});
