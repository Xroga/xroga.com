import { formatsAskedFor, requiredNativeFormats } from './answerCoverage.js';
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

test('no answer instruction asks for unrequested warnings, routine icons or a closing next step', () => {
  for (const file of ['./nativeOpenUiPrompt.ts', './prompts.ts']) {
    assert.doesNotMatch(read(file), /common mistakes and an example|end with the most useful first step|suggesting the most useful next step|give each section heading one fitting icon/, file);
  }
  assert.match(read('./nativeOpenUiPrompt.ts'), /never add a section nobody asked for/);
});

test('a gallery leads with the subject itself and an answer ends with what was asked', () => {
  const rules = read('./nativeOpenUiPrompt.ts');
  assert.match(rules, /The first line is that subject itself, under its own name, because it is shown largest/);
  assert.match(rules, /Each find name is exactly the thing its caption describes/);
  assert.match(rules, /The answer ends with the last thing that was asked for/);
});

test('a word in the request does not demand a drawing the planned answer does not have', () => {
  const prompt = 'Show me what the word calculator means and give a chart of its history.';
  assert.ok(requiredNativeFormats(prompt).length > 0);
  assert.deepEqual(formatsAskedFor(prompt, { confidence: 0.95, presentation: [{ kind: 'prose' }] }), []);
  assert.deepEqual(formatsAskedFor(prompt, { confidence: 0.95, presentation: [{ kind: 'chart' }] }), ['chart']);
  // Without a confident plan the written request still stands.
  assert.deepEqual(formatsAskedFor(prompt, { confidence: 0.4, presentation: [{ kind: 'prose' }] }), requiredNativeFormats(prompt));
  assert.deepEqual(formatsAskedFor(prompt, { confidence: 0.95 }), requiredNativeFormats(prompt));
  assert.deepEqual(formatsAskedFor(prompt), requiredNativeFormats(prompt));
});

test('rating questions search review sources, and every score names the site that published it', () => {
  assert.match(read('./universal/semanticRequestPlanner.ts'), /search public review sources for it, and use publicWebQueries to cover more than one of them/);
  assert.match(read('./nativeOpenUiPrompt.ts'), /give each score found with the name of the site that published it.*without averaging them/);
  assert.match(read('./nativeOpenUiPrompt.ts'), /never estimate or recall them/);
});

test('answers are asked to look designed, with scores drawn as figures rather than a plain table', () => {
  const rules = read('./nativeOpenUiPrompt.ts');
  assert.match(rules, /Make the answer look designed rather than like a plain document/);
  assert.match(rules, /Scores, ratings and headline figures are shown as a stats block/);
  assert.match(rules, /A short or single-thought answer needs no decoration/);
});

test('any real place asked about is shown with its map profile and published scores', () => {
  assert.match(read('./nativeOpenUiPrompt.ts'), /even a single one the person asks about, put it in a places block/);
});

test('a requested look is followed across the conversation, and bold is the accent colour', () => {
  const rules = read('./nativeOpenUiPrompt.ts');
  assert.match(rules, /follow that over these defaults.*keep to it until they ask otherwise/);
  assert.match(rules, /Colour at most a few lines, never every bold phrase/);
  const styles = read('../../../frontend/src/styles/answerExperience.css');
  assert.match(styles, /strong\[data-accent="blue"\] \* \{ color: #3d9bff !important/);
  assert.doesNotMatch(styles, /#8ab4ff|:is\(p, li, dd, td\) strong \{/);
});


test('pictures the reader asks for are required, searched or not', () => {
  assert.match(read('./nativeOpenUiPrompt.ts'), /the answer must have at least one pictures block/);
});

test('every build and change starts without reasoning; only what follows a failure runs on high effort', async () => {
  const { buildEffort } = await import('./buildEffort.js');
  assert.equal(buildEffort({ complexity: 'low' }), 'none');
  assert.equal(buildEffort({ complexity: 'medium' }), 'none');
  assert.equal(buildEffort({}), 'none');
  assert.equal(buildEffort({ complexity: 'high' }), 'none');
  assert.equal(buildEffort({ complexity: 'low', isUpdate: true }), 'none');
  assert.equal(buildEffort({ complexity: 'high', isUpdate: true }), 'none');
  const { providerReasoningControls } = await import('./openaiCompat.js');
  assert.deepEqual(providerReasoningControls('zurelay', 'high', 'deepseek_v4_1_flash_1017'), { reasoning_effort: 'high' });
  assert.deepEqual(providerReasoningControls('zurelay', 'high', 'claude_sonnet_5_5'), {});
  const pipeline = read('./pipeline.ts');
  // No call is fixed at high any more: the update retry and the first build start by the request's own wording, and the repair
  // climbs the shared two-failure ladder (reasoningPolicy.ts).
  assert.equal(pipeline.match(/maxTokens: WORKSPACE_ANSWER_MAX_OUTPUT_TOKENS,\s+reasoningMode: 'high',/g)?.length ?? 0, 0);
  assert.match(pipeline, /reasoningMode: buildEffort\(\{ prompt: userFacingPrompt, complexity: meta\?\.semanticGoalContract\?\.contextComplexity, isUpdate \}\),/);
  assert.match(pipeline, /reasoningMode: polishing \? 'none' : effortForRequest\(userFacingPrompt, repairLoops\),/);
  assert.match(pipeline, /maxTokens: maximumOutputTokens,\s+reasoningMode: 'none',/);
  assert.match(read('./qa.ts'), /const reasoningMode = opts\.effort \?\? 'high';/);
  assert.equal(read('./qa.ts').match(/maxTokens: REVIEW_MAX_TOKENS[^}]*json: true, reasoningMode \}/g)?.length, 2);
  assert.match(read('./softwareAgent/xrogaAgentModel.ts'), /providerReasoningControls\(\s+endpoint\.provider,\s+'high',/);
});
