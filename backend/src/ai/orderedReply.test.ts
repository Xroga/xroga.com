import assert from 'node:assert/strict';
import test from 'node:test';
import { orderedReply } from './openaiCompat.js';

const later = () => new Promise((resolve) => setImmediate(() => setImmediate(resolve)));

test('a burst whose end came first is put in order, and only shown in order', async () => {
  const shown: string[] = [];
  const reply = orderedReply((piece) => shown.push(piece));
  reply.add(' Galaxy S26'); reply.add(' review]]'); reply.stop(); reply.add('[[more:search, iPhone 17 |');
  assert.deepEqual(shown, []);
  await later();
  assert.deepEqual(shown, ['[[more:search, iPhone 17 | Galaxy S26 review]]']);
  reply.end();
  assert.equal(reply.text(), shown.join(''));
  assert.equal(shown.length, 1);
});

test('an ordinary reply is shown piece by piece as it is written', async () => {
  const shown: string[] = [];
  const reply = orderedReply((piece) => shown.push(piece));
  reply.add('Hello'); await later(); reply.add(' there'); reply.add('.'); reply.stop(); reply.end();
  assert.deepEqual(shown, ['Hello', ' there', '.']);
  assert.equal(reply.text(), 'Hello there.');
});

test('a reply that is over before its first words were shown still shows them, whatever came first', async () => {
  const shown: string[] = [];
  const reply = orderedReply((piece) => shown.push(piece));
  reply.stop(); reply.add('Hi.'); reply.end(); await later();
  assert.deepEqual(shown, ['Hi.']);
});
