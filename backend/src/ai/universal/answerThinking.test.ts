import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerReasoningMode } from './semanticRequestPlanner.js';

test('text, table and calculator answers write at once; only hard work keeps private reasoning', () => {
  for (const contextComplexity of ['low', 'medium', 'unknown']) {
    assert.equal(answerReasoningMode(true, { contextComplexity }), 'none');
    for (const kind of ['prose', 'table', 'steps', 'chart', 'graph', 'metrics', 'cards', 'tabs']) assert.equal(answerReasoningMode(true, { contextComplexity, presentation: [{ kind }] }), 'none');
    // A calculator is written directly; it no longer holds back the first words.
    assert.equal(answerReasoningMode(true, { contextComplexity, presentation: [{ kind: 'prose' }, { kind: 'calculator' }] }), 'none');
  }
  assert.equal(answerReasoningMode(true, { contextComplexity: 'high' }), 'default');
  assert.equal(answerReasoningMode(true), 'none');
  assert.equal(answerReasoningMode(false, { contextComplexity: 'high', presentation: [{ kind: 'chart' }] }), 'none');
});
