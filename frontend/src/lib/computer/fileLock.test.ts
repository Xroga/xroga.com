import assert from 'node:assert/strict';
import test from 'node:test';
import { changedPaths, whileHolding, type Locks } from './fileLock';

function fakeLocks(): Locks {
  const held = new Map<string, Promise<unknown>>();
  return {
    async request(name, options, run) {
      if (options.ifAvailable && held.has(name)) return run(null);
      while (held.has(name)) await held.get(name);
      const work = run({ name });
      held.set(name, work.catch(() => undefined));
      try { return await work; } finally { held.delete(name); }
    },
  };
}

test('only changes lock a file, and the same file is the same however it is written', () => {
  assert.deepEqual(changedPaths('read', { path: 'C:/a' }), []);
  assert.deepEqual(changedPaths('edit', { path: 'C:\\Work\\A.txt' }), ['c:/work/a.txt']);
  assert.deepEqual(changedPaths('move', { path: 'b', to: 'a' }), ['a', 'b']);
});

test('a second conversation waits for the first to finish with a file', async () => {
  const locks = fakeLocks(), order: string[] = [], signal = new AbortController().signal;
  let release!: () => void;
  const first = whileHolding(['a'], signal, () => order.push('wrong'), () => new Promise<void>(done => { release = () => { order.push('first done'); done(); }; }), locks);
  await new Promise(done => setImmediate(done));
  const second = whileHolding(['a'], signal, () => order.push('waiting'), async () => { order.push('second ran'); }, locks);
  await new Promise(done => setImmediate(done));
  release();
  await Promise.all([first, second]);
  assert.deepEqual(order, ['waiting', 'first done', 'second ran']);
});

test('pushing and deploying from one folder are one at a time, reading is not', () => {
  assert.deepEqual(changedPaths('run', { command: 'git push origin main', cwd: 'C:\\Shop' }), ['release:c:/shop']);
  assert.deepEqual(changedPaths('run', { command: 'vercel deploy --prod' }), ['release:']);
  assert.deepEqual(changedPaths('run', { command: 'git status' }), []);
});
