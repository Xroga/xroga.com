import assert from 'node:assert/strict';
import test from 'node:test';
import { createRunner } from './runner';

test('a locked file is carried to the next request and can be unlocked', async () => {
  const kept = new Map<string, string>();
  const store = { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => { kept.set(key, value); }, removeItem: (key: string) => { kept.delete(key); } };
  const runner = createRunner(() => store, async () => ({
    plan: async () => ({ plan: ['x'] }), write: async () => ({ 'a.js': '1', 'b.js': '2' }), repair: async () => ({}),
    check: async () => ({ failures: [], checked: ['ran'], unchecked: [] }), syntax: async () => ({ failures: [], checked: [], unchecked: [] }),
  }) as never);
  runner.setOwner('u');
  await runner.start('one', 'make it');
  runner.lock('one', 'a.js');
  assert.deepEqual(runner.view('one').session!.locked, ['a.js']);
  const { runBuild: runBuilder, newBuildSession } = await import('./loop');
  const done = await runBuilder({ ...newBuildSession('two', 'change it', { 'a.js': '1' }), locked: ['a.js'] }, {
    plan: async () => ['x'], write: async () => ({ 'a.js': 'changed', 'b.js': 'new' }), repair: async () => ({}),
    check: async () => ({ failures: [], checked: ['ran'], unchecked: [] }), save: async () => undefined,
  });
  assert.deepEqual([done.files['a.js'], done.files['b.js']], ['1', 'new']);
  runner.lock('one', 'a.js');
  assert.deepEqual(runner.view('one').session!.locked, []);
});
