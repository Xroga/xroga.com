import assert from 'node:assert/strict';
import test from 'node:test';
import { resultSign } from '../components/native-openui/upstream/components/answer-blocks';

test('a gain is green, a loss is red, and an ordinary total is left alone', () => {
  assert.equal(resultSign('salary - rent - costs', 3400), 'positive');
  assert.equal(resultSign('salary - rent - costs', -120), 'negative');
  assert.equal(resultSign('rent * 12', 84000), undefined);
  assert.equal(resultSign('rent * 12', -5), 'negative');
  assert.equal(resultSign('a - b', 0), undefined);
});
