import assert from 'node:assert/strict';
import test from 'node:test';
import { readerInstruction, readerNow } from './readerContext.js';

test('the date and time are the ones where the person is', () => {
  const now = new Date('2027-01-01T20:30:00Z');
  assert.match(readerNow({ timeZone: 'Asia/Karachi' }, now), /Saturday,? 2 January 2027.*01:30.*Asia\/Karachi/);
  assert.match(readerNow({ timeZone: 'America/New_York' }, now), /Friday,? 1 January 2027.*15:30/);
  assert.match(readerInstruction({ timeZone: 'Asia/Karachi' }, now), /2 January 2027/);
  assert.equal(readerNow({ timeZone: 'Nowhere/Town' }, now), '');
  assert.equal(readerNow(undefined, now), '');
});
