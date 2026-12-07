import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerReviewEnabled, applyCalculatorReview, chooseReviewedAnswer, needsCalculatorReview } from './answerReview.js';

test('the second check runs only for listed accounts and is off by default', () => {
  assert.equal(answerReviewEnabled('owner', {}), false);
  assert.equal(answerReviewEnabled('owner', { XROGA_ANSWER_REVIEW_USERS: '' }), false);
  assert.equal(answerReviewEnabled('owner', { XROGA_ANSWER_REVIEW_USERS: 'tester, owner' }), true);
  assert.equal(answerReviewEnabled('other', { XROGA_ANSWER_REVIEW_USERS: 'tester,owner' }), false);
});

test('a safe correction is used and anything else keeps the first answer', () => {
  const draft = 'The result is 42. This line explains why it is so.\n\n## Tips\nUnasked advice.';
  const fixed = 'The result is 42. This line explains why it is so.';
  assert.equal(chooseReviewedAnswer(draft, fixed, 'stop'), fixed);
  for (const review of ['KEEP', ' keep. ', '', undefined, 'ok', fixed + '\n```chart\nunclosed', 'Here is the corrected answer: ' + fixed]) {
    assert.equal(chooseReviewedAnswer(draft, review, 'stop'), draft, String(review));
  }
  assert.equal(chooseReviewedAnswer(draft, fixed, 'length'), draft);
});

test('a calculator that works something out is checked, a plain conversion or ordinary answer is not', () => {
  const block = (...lines: string[]) => 'Text\n\n```calculator\n' + lines.join('\n') + '\n```\n';
  assert.equal(needsCalculatorReview(block('a | A | 1', '= b | B | a * 2', '= c | C | b + 1')), true);
  assert.equal(needsCalculatorReview(block('a | A | 1', '= b | B | a * 2')), false);
  assert.equal(needsCalculatorReview('= 4 is the answer\n= 5 too'), false);
});

test('only the calculator is replaced, and a doubtful correction is refused', () => {
  const draft = 'Intro\n\n```calculator\na | A | 1\n= b | B | a * 2\n= c | C | b + 1\n```\n\nClosing line.';
  const fixed = '```calculator\na | A | 1\n= b | B | a * 3\n= c | C | b + 1\n```';
  assert.equal(applyCalculatorReview(draft, fixed, 'stop'), draft.replace('a * 2', 'a * 3'));
  for (const review of ['KEEP', undefined, 'It looks fine.', '```calculator\na | A | 1\n```', fixed + '\n' + fixed]) {
    assert.equal(applyCalculatorReview(draft, review, 'stop'), draft, String(review));
  }
  assert.equal(applyCalculatorReview(draft, fixed, 'length'), draft);
});
