import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

// The model client accepts only the very guard that billing admitted. A route that wraps it has every call refused,
// which is how the builder and computer access stopped working on 2026-12-10.
test('no route replaces the admitted model guard with its own function', () => {
  const folder = new URL('.', import.meta.url);
  const wrapped = readdirSync(folder).filter((name) => name.endsWith('.ts') && !name.endsWith('.test.ts'))
    .filter((name) => /beforeDispatch:\s*(?:async\s*)?(?:\(|\w+\s*=>)/.test(readFileSync(new URL(name, folder), 'utf8')));
  assert.deepEqual(wrapped, []);
});
