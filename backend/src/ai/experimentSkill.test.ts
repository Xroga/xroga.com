import assert from 'node:assert/strict';
import test from 'node:test';
import { experimentGuidance } from './experimentSkill.js';

test('only a question that brings the counts of a test gets the rule', () => {
  assert.match(experimentGuidance('A/B test: page A 1200 visitors 48 sales, page B 1180 visitors 71 sales. Who won?'), /abtest/);
  for (const ask of ['What is an A/B test?', 'Hello', 'Compare iPhone 15 and 16 and 17 and 18 prices', 'Write 4 poems of 10 lines']) assert.equal(experimentGuidance(ask), '', ask);
});
