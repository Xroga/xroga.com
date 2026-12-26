import assert from 'node:assert/strict';
import { test } from 'node:test';
import { stopOnServerWhenAborted } from './stopOnServer';

test('an aborted step request asks the server to stop that attempt, once', () => {
  const told: string[] = [];
  const own = new AbortController();
  stopOnServerWhenAborted('a1', own.signal, async (attempt) => { told.push(attempt); });
  assert.deepEqual(told, []);
  own.abort();
  own.abort();
  assert.deepEqual(told, ['a1']);
});

test('a step that finished is not cancelled afterwards, and a failed notice is silent', async () => {
  const told: string[] = [];
  const done = new AbortController();
  const dispose = stopOnServerWhenAborted('a2', done.signal, async (attempt) => { told.push(attempt); });
  dispose();
  done.abort();
  assert.deepEqual(told, []);
  const failing = new AbortController();
  stopOnServerWhenAborted('a3', failing.signal, async () => { throw new Error('offline'); });
  failing.abort();
  await new Promise((resolve) => setTimeout(resolve, 5));
});
