import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('answers start without private reasoning and are never read back by a second pass', () => {
  const pipeline = read('../pipeline.ts');
  assert.doesNotMatch(pipeline, /reasoningMode: 'default'|answerReview/);
  // The one retry in chat follows a reply that could not be read at all.
  // It takes its effort from the one shared policy, as every other call does.
  assert.match(pipeline, /maxTokens: nativeAnswerBudget, reasoningMode: buildEffort\(/);
  assert.equal(pipeline.match(/maxTokens: nativeAnswerBudget, reasoningMode: 'none'/g)?.length ?? 0, 0);
});
