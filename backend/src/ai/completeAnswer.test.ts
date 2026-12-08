import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { completeAnswerRule } from './nativeOpenUiPrompt.js';
import { researchSynthesisPrompt } from './prompts.js';

test('real-world questions are searched by default, whatever the subject', () => {
  const planner = readFileSync(new URL('./universal/semanticRequestPlanner.ts', import.meta.url), 'utf8');
  assert.match(planner, /Search by default\.[^]*on any subject, in any country and any language[^]*never answer them from memory[^]*When unsure, search\./);
  // The rule names only what needs no search, so no topic or keyword has to be listed for a search to happen.
  assert.doesNotMatch(planner, /prices, news, releases, schedules/);
});

test('searched and written answers both require a complete, plain, actionable answer', () => {
  assert.match(completeAnswerRule, /every required document[^]*each fee[^]*how long it takes[^]*checklist/);
  assert.ok(researchSynthesisPrompt('how to get a domicile', '[1] evidence').includes(completeAnswerRule));
  assert.ok(!researchSynthesisPrompt('price now', '[1] evidence', true).includes(completeAnswerRule));
});

test('photo and item page lookups run together and are bounded', () => {
  const pipeline = readFileSync(new URL('./pipeline.ts', import.meta.url), 'utf8');
  assert.match(pipeline, /Promise\.all\(\[withSubjectPictures\(text, itemPages\), itemPages\]\)/);
  assert.match(pipeline, /observePartial\([^]*prefetch\.follow\(text\)/);
  const pictures = readFileSync(new URL('./answerPictures.ts', import.meta.url), 'utf8');
  assert.match(pictures, /PAGE_WAIT_MS = 900;[^]*SUBJECT_TIME_MS = 7_000;[^]*SEARCH_TIME_MS = 6_500;/);
});
