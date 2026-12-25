import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCompletedChatHistory } from './chatHistory';

test('a message that got no reply stays in the conversation and is said to be unanswered', () => {
  const history = buildCompletedChatHistory([
    { role: 'user', content: 'answered question' },
    { role: 'assistant', content: 'answered response' },
    { role: 'user', content: 'interrupted question' },
    { role: 'assistant', content: '' },
    { role: 'user', content: 'current prompt sent separately' },
  ], 200, 'current prompt sent separately');
  assert.deepEqual(history.map((turn) => turn.role), ['user', 'assistant', 'user', 'assistant']);
  assert.equal(history[2]!.content, 'interrupted question');
  assert.match(history[3]!.content, /not answered yet/);
});

test('the last unanswered message is kept when a different prompt is sent now, and never sent twice', () => {
  const messages = [{ role: 'user', content: 'make a report on tea' }];
  assert.equal(buildCompletedChatHistory(messages, 200, 'and on coffee').length, 2);
  assert.equal(buildCompletedChatHistory(messages, 200, 'make a report on tea').length, 0);
  assert.equal(buildCompletedChatHistory(messages).length, 0);
});

test('a stopped reply says where it ended and what was done, so nothing is done twice', () => {
  const [, reply] = buildCompletedChatHistory([
    { role: 'user', content: 'mail Ali and Sara' },
    { role: 'assistant', content: 'You stopped this reply.', stopped: true, executionActivity: [
      { label: 'Sent the email to Ali', status: 'complete' },
      { label: 'Sending the email to Sara', status: 'interrupted' },
      { label: 'Understanding your request', status: 'complete', note: true },
    ] },
  ]);
  assert.match(reply!.content, /reply was stopped here/);
  assert.match(reply!.content, /- Sent the email to Ali/);
  assert.doesNotMatch(reply!.content, /- Sending the email to Sara|Understanding/);
  assert.match(reply!.content, /may or may not have happened/);
});

test('keeps bounded complete pairs in chronological order', () => {
  assert.deepEqual(
    buildCompletedChatHistory([
      { role: 'user', content: 'one' }, { role: 'assistant', content: 'first' },
      { role: 'user', content: 'two' }, { role: 'assistant', content: 'second' },
    ], 2),
    [{ role: 'user', content: 'two' }, { role: 'assistant', content: 'second' }],
  );
});

test('a build in the chat is told in words, so its mark cannot be copied as the next answer', () => {
  const id = '773f0a79-0000-4000-8000-000000000000';
  const [, reply] = buildCompletedChatHistory([
    { role: 'user', content: 'a film about a zoo' },
    { role: 'assistant', content: '```xroga-build\n' + id + '\n```' },
  ], 200, undefined, (asked) => (asked === id ? 'Xroga built a zoo film' : undefined));
  assert.equal(reply!.content, '[Xroga note: Xroga built a zoo film]');
});
