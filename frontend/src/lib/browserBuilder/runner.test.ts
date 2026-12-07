import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRunner, lastBuildId } from './runner';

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

test('a later request changes the earlier build and keeps its other files', async () => {
  const store = memory();
  let given: unknown;
  const runner = createRunner(() => store, async () => ({
    ...(await deps()),
    write: async (_r: string, _p: readonly string[], _e: 'none' | 'high', _s?: AbortSignal, base?: Record<string, string>): Promise<Record<string, string>> => {
      given = base;
      return base ? { 'styles.css': 'h1{color:blue}' } : { 'index.html': '<h1>Hello</h1>' };
    },
  }));
  runner.setOwner('one');
  await runner.start('a', 'a page');
  await runner.start('b', 'make the title blue', 'a');
  assert.deepEqual(given, { 'index.html': '<h1>Hello</h1>' });
  assert.deepEqual(Object.keys(runner.view('b').session!.files).sort(), ['index.html', 'styles.css']);
  const id = '123e4567-e89b-12d3-a456-426614174000';
  assert.equal(lastBuildId([{ role: 'assistant', content: '```xroga-build\n' + id + '\n```' }, { role: 'user', content: 'blue' }]), id);
});
