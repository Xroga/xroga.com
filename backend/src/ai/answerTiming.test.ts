import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createTurnTrace, finishedTrace, traceMark } from './turnTrace.js';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('the wait for the first words and for the plan is measured, as numbers only', () => {
  assert.match(read('./pipeline.ts'), /observePartial\(text => \{ timing\.firstText \?\?= Date\.now\(\) - startedAt;/);
  assert.match(read('../routes/phase1.ts'), /console\.info\('\[plan-timing\]', JSON\.stringify\(finishedTrace\(trace\)\)\);/);
  // What is written: times, the fixed names of the moments, and a short hash. No id, no text.
  const trace = createTurnTrace('plan-id-of-a-person');
  trace.run(() => traceMark('model_sent'));
  const line = finishedTrace(trace);
  assert.deepEqual(Object.keys(line).sort(), ['ms', 'spans', 'turn']);
  assert.equal(typeof line.ms, 'number');
  assert.match(String(line.turn), /^[0-9a-f]{12}$/);
  assert.ok(line.spans.every((span) => typeof span.at === 'number' && ['model_sent', 'result'].includes(span.name)));
});
