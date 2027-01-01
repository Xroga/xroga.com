import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildStamp, messageStamp } from './workStamp';

const at = Date.UTC(2027, 0, 1, 12, 0);

test('a command shows when it was sent, and work whether and when it was completed', () => {
  assert.match(messageStamp({ role: 'user', createdAt: at })!, /^Sent .*2027/);
  assert.match(messageStamp({ role: 'assistant', createdAt: at, finishedAt: at })!, /^Completed .*2027/);
  assert.match(messageStamp({ role: 'assistant', createdAt: at, stopped: true })!, /^Not completed/);
  assert.match(messageStamp({ role: 'assistant', createdAt: at }, true)!, /still working/);
  assert.equal(messageStamp({ role: 'assistant', createdAt: at }), undefined);
  assert.match(buildStamp({ status: 'done', finishedAt: at })!, /^Completed/);
  assert.match(buildStamp({ status: 'done', finishedAt: at, check: { failures: ['x'] } })!, /problems left/);
  assert.match(buildStamp({ status: 'cancelled', finishedAt: at })!, /^Not completed/);
  assert.equal(buildStamp({ status: 'writing' }), undefined);
});
