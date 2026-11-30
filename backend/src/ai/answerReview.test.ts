import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answerReviewEnabled, chooseReviewedAnswer } from './answerReview.js';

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
