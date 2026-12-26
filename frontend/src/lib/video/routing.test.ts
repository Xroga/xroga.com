import assert from 'node:assert/strict';
import test from 'node:test';
import { plannedAsPlainAnswer, provisionalGoal, writtenAnswerPlan } from '../writeWhilePlanning';

test('a plan that wants media is never shown as the plain draft, and stands in when no plan came', () => {
  const plan = (media?: string) => ({ dispatch: 'chat', directResponse: '', blockers: [], goalContract: { ...provisionalGoal('x'), ...(media ? { media } : {}) } }) as unknown as Parameters<typeof plannedAsPlainAnswer>[0];
  assert.equal(plannedAsPlainAnswer(plan()), true);
  assert.equal(plannedAsPlainAnswer(plan('make')), false);
  assert.equal(writtenAnswerPlan('make a poster', 'make').goalContract.media, 'make');
  assert.equal(writtenAnswerPlan('hello').goalContract.media, undefined);
});
