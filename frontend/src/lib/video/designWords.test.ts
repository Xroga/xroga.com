import assert from 'node:assert/strict';
import test from 'node:test';
import { wantsCodeRead } from './pictures';

test('a question about what a code says is recognised', () => {
  assert.equal(wantsCodeRead('what does this QR say?'), true);
});
