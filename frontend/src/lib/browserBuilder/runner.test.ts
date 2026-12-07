import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRunner } from './runner';

const memory = () => { const data = new Map<string, string>(); return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => { data.set(k, v); }, removeItem: (k: string) => { data.delete(k); } }; };
const deps = async () => ({
  plan: async () => ['Write the page'],
  write: async () => ({ 'index.html': '<h1>Hello</h1>' }),
  repair: async () => ({}),
  check: async () => ({ failures: [], checked: ['Opened the page'], unchecked: [] }),
});

test('a build runs to done and is read back by its id', async () => {
  const store = memory();
  const runner = createRunner(() => store, deps);
  runner.setOwner('one');
  await runner.start('a', 'a page');
  assert.equal(runner.view('a').session?.status, 'done');
  assert.equal(runner.view('a').running, false);
  const again = createRunner(() => store, deps);
  again.setOwner('one');
  assert.equal(again.view('a').session?.status, 'done');
});

test('another account never reads the build', async () => {
  const store = memory();
  const runner = createRunner(() => store, deps);
  runner.setOwner('one');
  await runner.start('a', 'a page');
  runner.setOwner('two');
  assert.equal(runner.view('a').session, undefined);
});
