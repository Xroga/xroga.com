import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const pipeline = readFileSync(new URL('./pipeline.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

test('problems named by a passing review are fixed, and a worse result is thrown away', () => {
  assert.match(pipeline, /const polishing = qa\.ok && qa\.issues\.length > 0 && !qaOutage;/);
  assert.match(pipeline, /if \(polishing && !\(qa\.ok && \(compile\.ok \|\| compile\.skipped\)\)\) \(\{ files: nextFiles, qa, compile, inspected \} = beforeFix\);/);
});

test('the repair reads every file it may change', () => {
  assert.match(pipeline, /Current files:\\n\$\{currentFiles\}/);
});

test('simple builds are reviewed without long thinking and do not wait on per-step saves', () => {
  assert.equal(pipeline.match(/effort: reviewEffort,/g)?.length, 2);
  assert.match(pipeline, /reasoningMode: polishing \? 'none' : effortForRequest\(userFacingPrompt, repairLoops\),/);
  assert.match(pipeline, /const savedOnce: ExecutionStateStore = \{ load: id => executionStore\.load\(id\), save: async \(\) => \{\} \};/);
  assert.match(pipeline, /store: canonicalRecovery \? executionStore : savedOnce,/);
  assert.match(pipeline, /new ExecutionScheduler\(savedOnce\)\.run\([\s\S]{0,600}await executionStore\.save\(executionState\);/);
  assert.doesNotMatch(pipeline, /swarmActivity: `\$\{compile\.durationMs\}ms`/);
});
