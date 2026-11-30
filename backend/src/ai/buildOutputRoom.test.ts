import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

// DeepSeek bills private reasoning and the written code against one wire limit. Live builds on
// 2026-11-18, 11-21 and 11-22 spent the whole limit reasoning and returned no code.
test('no build step caps the model below the room its reasoning needs', () => {
  const pipeline = read('./pipeline.ts');
  const fixed = [...pipeline.matchAll(/maxTokens:[^,\n]*?\b(\d{3,6})\b/g)].map(found => Number(found[1]));
  assert.deepEqual(fixed.filter(limit => limit < 16_384), []);
  for (const file of ['./architect.ts', './converter.ts']) {
    assert.doesNotMatch(read(file), /(?:maxTokens|maximumOutputTokens):\s*\d/, file);
  }
});

test('the code-writing call has the whole answer limit and the normal time to use it', () => {
  const pipeline = read('./pipeline.ts');
  const build = pipeline.slice(pipeline.indexOf('result = await callBuilderStream('), pipeline.indexOf('requireBuildArtifacts(completion.text, isUpdate)'));
  assert.match(build, /maxTokens: WORKSPACE_ANSWER_MAX_OUTPUT_TOKENS,/);
  assert.doesNotMatch(build, /generationMs/);
});

test('a skipped push names the real reason, never a compile failure that did not happen', () => {
  const pipeline = read('./pipeline.ts');
  assert.doesNotMatch(pipeline, /compile failed\. Fix TypeScript/);
  assert.match(pipeline, /message: `Push skipped\. \$\{compileBlockerMessage\}`/);
});
