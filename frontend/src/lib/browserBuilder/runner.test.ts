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
import { saveSession } from './sessionStore';
import { newBuildSession } from './loop';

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

test('a change can be taken back and put back, and the next request starts from what is shown', async () => {
  const data = new Map<string, string>();
  const runner = createRunner(() => ({ getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); }, removeItem: (key: string) => { data.delete(key); } }),
    async () => { throw new Error('no model in this test'); });
  runner.setOwner('a');
  const id = '11111111-1111-4111-8111-111111111111';
  saveSession({ getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); }, removeItem: (key: string) => { data.delete(key); } } as Storage, 'a',
    { ...newBuildSession(id, 'make it blue', { 'index.html': 'old' }), status: 'done', files: { 'index.html': 'new' } });
  runner.undo(id);
  assert.deepEqual([runner.view(id).session!.files, runner.view(id).session!.undone], [{ 'index.html': 'old' }, true]);
  runner.undo(id);
  assert.deepEqual([runner.view(id).session!.files, runner.view(id).session!.undone], [{ 'index.html': 'new' }, false]);
});

test('an error the finished preview raises is repaired once without being asked, and never goes round', async () => {
  const given: string[][] = [];
  const store = memory();
  const runner = createRunner(() => store, async () => ({ ...(await deps()), repair: async (_r: string, _f: Record<string, string>, failures: readonly string[]) => { given.push([...failures]); return { 'index.html': '<h1>Fixed</h1>' }; } }));
  runner.setOwner('one');
  await runner.start('a', 'a page');
  assert.equal(runner.heal('a', 'x is not defined'), true);
  while (runner.view('a').running) await new Promise((next) => setTimeout(next, 5));
  assert.match(given[0]![0]!, /x is not defined/);
  assert.equal(runner.view('a').session?.status, 'done');
  assert.equal(runner.view('a').session?.files['index.html'], '<h1>Fixed</h1>');
  assert.equal(runner.heal('a', 'x is not defined'), false);
});

test('a build whose page died carries on when the account is back, and a finished or stopped one does not', async () => {
  const store = memory();
  // What a page that died while writing leaves behind: the saved build and its running mark.
  saveSession(store, 'one', { ...newBuildSession('a', 'a page'), status: 'writing', plan: [{ id: 'step-0', title: 'Write it', status: 'active' }] });
  store.setItem('xroga_build_live:one:a', '1');
  const back = createRunner(() => store, deps);
  back.setOwner('one');
  await new Promise((done) => setTimeout(done, 50));
  assert.equal(back.view('a').session?.status, 'done');
  let runs = 0;
  const later = createRunner(() => store, async () => { runs += 1; return deps(); });
  later.setOwner('one');
  await new Promise((done) => setTimeout(done, 20));
  assert.equal(runs, 0);
});

test('every build named in a chat is listed oldest first, once', async () => {
  const { buildIdsIn } = await import('./runner');
  const a = '11111111-1111-1111-1111-111111111111', b = '22222222-2222-2222-2222-222222222222';
  const block = (id: string) => ({ role: 'assistant', content: '```xroga-build\n' + id + '\n```' });
  assert.deepEqual(buildIdsIn([block(a), { role: 'user', content: 'x' }, block(b), block(a)]), [a, b]);
  assert.deepEqual(buildIdsIn([{ role: 'user', content: 'hi' }]), []);
});
