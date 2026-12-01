import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('the wait for the first words and for the plan is measured, as numbers only', () => {
  assert.match(read('./pipeline.ts'), /observePartial\(text => \{ timing\.firstText \?\?= Date\.now\(\) - startedAt;/);
  assert.match(read('../routes/phase1.ts'), /console\.info\('\[plan-timing\]', JSON\.stringify\(\{ ms: Date\.now\(\) - planStarted \}\)\);/);
});
