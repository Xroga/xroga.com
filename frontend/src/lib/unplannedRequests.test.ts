/** The same fifty requests against the rules of the page: nothing may drop the conversation or take an ordinary request for something else. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { isWebsiteUpdateRequest } from './chatMemory';
import { opensConversation } from './promptClassifier';
import { canWriteWhilePlanning } from './writeWhilePlanning';

const { requests } = JSON.parse(readFileSync('scripts/xroga/unplanned-requests.json', 'utf8')) as { requests: Array<{ say: string; want: string; has?: string[] }> };

test('an answer to a question keeps the conversation it belongs to', () => {
  for (const { say } of requests) assert.equal(opensConversation(say), false, say);
  for (const say of ['hi', 'Hello!', 'good morning', 'thanks']) assert.equal(opensConversation(say), true, say);
});
test('an ordinary request is not taken for a change to a website', () => {
  assert.deepEqual(requests.filter((one) => one.want !== 'b' && isWebsiteUpdateRequest(one.say)).map((one) => one.say), []);
});
test('the answer starts at once wherever nothing has to be known first', () => {
  const slow = requests.filter((one) => ['a', 'f'].includes(one.want) && !one.has?.some((has) => has !== 'question') && !canWriteWhilePlanning({ prompt: one.say, hasAttachments: false, hasProject: false, isBuildWork: false })).map((one) => one.say);
  assert.deepEqual(slow, []);
});
