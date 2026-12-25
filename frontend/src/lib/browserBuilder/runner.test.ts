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

test('a second request while the first is being built waits, and starts from everything the first one made', async () => {
  const store = memory();
  let release!: () => void;
  const gate = new Promise<void>((done) => { release = done; });
  const bases: unknown[] = [];
  const make = () => createRunner(() => store, async () => ({
    ...(await deps()),
    write: async (request: string, _p: readonly string[], _e: 'none' | 'high', signal?: AbortSignal, base?: Record<string, string>): Promise<Record<string, string>> => {
      if (request === 'a page') { await Promise.race([gate, new Promise((_, no) => signal?.addEventListener('abort', () => no(new Error('stopped'))))]); return { 'index.html': '<h1>Hello</h1>' }; }
      bases.push(base);
      return { [request + '.css']: 'x' };
    },
  }));
  const runner = make();
  runner.setOwner('one');
  const first = runner.start('a', 'a page');
  const second = runner.start('b', 'blue', ['a']);
  const third = runner.start('c', 'big', ['a', 'b']);
  await new Promise((done) => setTimeout(done, 20));
  assert.deepEqual([runner.view('b').running, runner.view('b').session?.after, runner.view('c').session?.after, bases.length], [true, 'a', 'b', 0]);
  // Something separate does not wait for it.
  await runner.start('d', 'other', []);
  release();
  await Promise.all([first, second, third]);
  assert.deepEqual(Object.keys(bases[1] as object), ['index.html']);
  assert.deepEqual(Object.keys(runner.view('c').session!.files).sort(), ['big.css', 'blue.css', 'index.html']);
  assert.deepEqual(runner.view('c').session!.history, ['a page', 'blue']);
  assert.equal(runner.view('c').session!.after, undefined);
});

test('a waiting request survives a reload, and stopping it leaves the first build alone', async () => {
  const store = memory();
  const wait = { ...newBuildSession('a', 'a page'), project: 'a' };
  saveSession(store as Storage, 'one', wait);
  saveSession(store as Storage, 'one', { ...newBuildSession('b', 'blue'), project: 'a', after: 'a' });
  store.setItem('xroga_build_live:one:a', '1');
  store.setItem('xroga_build_live:one:b', '1');
  const runner = createRunner(() => store, async () => ({ ...(await deps()), write: async (request: string) => ({ [request === 'blue' ? 'b.css' : 'index.html']: '<h1>x</h1>' }) }));
  runner.setOwner('one');
  await new Promise((done) => setTimeout(done, 60));
  assert.deepEqual(Object.keys(runner.view('b').session!.files).sort(), ['b.css', 'index.html']);

  let release!: () => void;
  const gate = new Promise<void>((done) => { release = done; });
  const kept = memory();
  const other = createRunner(() => kept, async () => ({ ...(await deps()), write: async () => { await gate; return { 'index.html': 'x' }; } }));
  other.setOwner('one');
  const one = other.start('a', 'a page'), two = other.start('b', 'blue', ['a']);
  await new Promise((done) => setTimeout(done, 5));
  other.stop('b');
  await two;
  assert.equal(other.view('b').session?.status, 'cancelled');
  assert.equal(other.view('a').running, true);
  release();
  await one;
  assert.equal(other.view('a').session?.status, 'done');
});

test('a build whose connection broke goes on by itself, with nobody pressing or writing anything', async () => {
  const store = memory();
  let writes = 0;
  const runner = createRunner(() => store, async () => ({ ...(await deps()), write: async () => { writes += 1; if (writes === 1) throw new TypeError('Failed to fetch'); return { 'index.html': '<h1>Hello</h1>' }; } }));
  runner.setOwner('one');
  const done = new Promise<void>((ready) => { runner.subscribe(() => { if (runner.view('a').session?.status === 'done') ready(); }); });
  await runner.start('a', 'a page');
  assert.equal(runner.view('a').running, false);
  assert.match(runner.view('a').problem ?? '', /goes on by itself/);
  assert.equal(runner.anyRunning(), true, 'Stop stays within reach while it waits');
  // Kept alive here, because the wait itself never holds a process open.
  const alive = setInterval(() => undefined, 1_000);
  await done;
  clearInterval(alive);
  assert.equal(writes, 2);
});

test('Stop ends the wait for a lost connection, and a fault in the page is not tried for ever', async () => {
  const failing = (message: string) => createRunner(() => store, async () => ({ ...(await deps()), write: async () => { throw new TypeError(message); } }));
  const store = memory();
  const offline = failing('Failed to fetch');
  offline.setOwner('one');
  await offline.start('a', 'a page');
  offline.stop('a');
  assert.equal(offline.anyRunning(), false);
  assert.equal(offline.view('a').problem, undefined);
  const broken = failing('x is undefined');
  broken.setOwner('two');
  await broken.start('b', 'a page');
  assert.equal(broken.anyRunning(), false);
});
