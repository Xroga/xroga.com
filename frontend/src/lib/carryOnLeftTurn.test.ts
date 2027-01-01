import assert from 'node:assert/strict';
import test from 'node:test';
import { carryOnLeftTurn } from './carryOnLeftTurn';
import { startEarlyAnswer, type Worker } from './writeWhilePlanning';
import { LEFT } from './chatRunControl';

const run = async (words: boolean, worker: Worker | false) => {
  const done: string[] = [];
  const how = await carryOnLeftTurn({
    call: { words: Promise.resolve(words), worker: Promise.resolve(worker) },
    answer: async () => { done.push('answer'); },
    build: () => { done.push('build'); },
  });
  return { how, done };
};

test('a build or a question asked for just before leaving is still done, once', async () => {
  assert.deepEqual(await run(false, { kind: 'build', skills: [] }), { how: 'build', done: ['build'] });
  assert.deepEqual(await run(false, { kind: 'search', search: ['x'] }), { how: 'answer', done: ['answer'] });
  assert.deepEqual(await run(false, false), { how: 'answer', done: ['answer'] });
  assert.deepEqual(await run(true, false), { how: 'words', done: [] });
  assert.deepEqual(await run(false, { kind: 'computer' }), { how: 'page', done: [] });
});

test('leaving the chat does not cut off the first call, Stop still does', async () => {
  const ask = async (reason: unknown) => {
    const chat = new AbortController();
    let heard: AbortSignal | undefined;
    const call = startEarlyAnswer({}, chat.signal, (_body, handlers) => {
      heard = handlers.signal;
      return new Promise(() => undefined);
    });
    await new Promise((resolve) => setTimeout(resolve, 5));
    chat.abort(reason);
    void call;
    return heard!.aborted;
  };
  assert.equal(await ask(LEFT), false);
  assert.equal(await ask(undefined), true);
});
