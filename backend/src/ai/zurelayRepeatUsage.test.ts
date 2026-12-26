import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verifyZurelayResponse } from './zurelayWire.js';

const model = 'deepseek-v4.1-flash-1214';
const chunk = (body: object) => `data: ${JSON.stringify({ model, ...body })}\n\n`;
const usage = (prompt: number, completion: number) => ({ prompt_tokens: prompt, completion_tokens: completion, total_tokens: prompt + completion });
const read = async (...parts: string[]) => receive(true, parts);
const receive = async (putsInOrder: boolean, parts: string[]) => (await verifyZurelayResponse(new Response(parts.join(''), {
  headers: { 'x-request-id': 'req_1', 'x-zurelay-model': model },
}), model, true, putsInOrder)).text();

const text = chunk({ choices: [{ index: 0, delta: { content: 'Hello' } }] });
const finish = chunk({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }], usage: usage(10, 5) });
const done = 'data: [DONE]\n\n';

test('a repeated token count does not cut the answer', async () => {
  assert.match(await read(text, finish, chunk({ choices: [], usage: usage(10, 5) }), done), /Hello/);
});

test('a count that goes down or is for other input is still refused', async () => {
  for (const second of [usage(10, 2), usage(99, 5)]) {
    await assert.rejects(read(text, finish, chunk({ choices: [], usage: second }), done), /could not be verified/);
  }
});

test('a second "finished", or last words after the first one, does not throw the answer away', async () => {
  const again = chunk({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] });
  const bare = chunk({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] });
  const words = chunk({ choices: [{ index: 0, delta: { content: ' world' } }] });
  const count = chunk({ choices: [], usage: usage(10, 6) });
  assert.match(await read(text, finish, again, done), /Hello/);
  assert.match(await read(text, bare, words, count, done), / world/);
  const called = chunk({ choices: [{ index: 0, delta: {}, finish_reason: 'tool_calls' }] });
  assert.match(await read(text, called, finish, done), /Hello/);
  assert.match(await read(text, finish, called, done), /Hello/);
  assert.match(await read(text, finish, words, count, done), / world/);
});

test('words that no count covers, and a finish that changes, are still refused', async () => {
  const words = chunk({ choices: [{ index: 0, delta: { content: ' world' } }] });
  await assert.rejects(read(text, finish, words, done), /could not be verified/);
  await assert.rejects(read(text, finish, chunk({ choices: [{ index: 0, delta: {}, finish_reason: 'length' }] }), done), /could not be verified/);
});

test('late words are refused for a reader that does not put them in order, and a late tool call for every reader', async () => {
  const words = chunk({ choices: [{ index: 0, delta: { content: ' world' } }] });
  const call = chunk({ choices: [{ index: 0, delta: { tool_calls: [{ index: 0, function: { arguments: '{}' } }] } }] });
  const count = chunk({ choices: [], usage: usage(10, 6) });
  await assert.rejects(receive(false, [text, finish, words, count, done]), /could not be verified/);
  await assert.rejects(receive(true, [text, finish, call, count, done]), /could not be verified/);
});

test('a count in the middle of a reply does not throw it away, and is never taken for its receipt', async () => {
  const early = chunk({ choices: [], usage: usage(10, 1) });
  assert.match(await read(text, early, text, finish, done), /Hello/);
  await assert.rejects(read(text, early, done), /could not be verified/);
  await assert.rejects(read(text, early, chunk({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] }), done), /could not be verified/);
  await assert.rejects(read(text, chunk({ choices: [], usage: usage(10, 9) }), finish, done), /could not be verified/);
});
