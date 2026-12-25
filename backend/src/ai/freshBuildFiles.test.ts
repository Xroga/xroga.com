import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

test('a new request with no selected project never starts from an earlier site', () => {
  const pipeline = readFileSync(new URL('./pipeline.ts', import.meta.url), 'utf8');
  assert.match(pipeline, /if \(mem\?\.files\?\.length && \(scope\.projectId \|\| meta\?\.buildUpdate \|\| meta\?\.resumeRun\)\) \{/);
});
