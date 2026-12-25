import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createBuilderStore, type Disk } from './builderStore';

const fakeLocal = (start: Record<string, string> = {}) => {
  const data = new Map(Object.entries(start));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
    key: (at: number) => [...data.keys()][at] ?? null,
    get length() { return data.size; },
  };
};
const fakeDisk = (start: Record<string, string> = {}) => {
  const data = new Map(Object.entries(start));
  const disk: Disk = { all: async () => Object.fromEntries(data), put: async (key, value) => { data.set(key, value); }, del: async (key) => { data.delete(key); } };
  return { data, disk };
};

test('saved builds go to the disk store and never into localStorage; small marks stay in localStorage', async () => {
  const local = fakeLocal(), { data, disk } = fakeDisk();
  const { store, ready } = createBuilderStore(disk, local);
  await ready;
  store.setItem('xroga-builder-sessions:me', '[{"id":"a"}]');
  store.setItem('xroga_build_live:me:a', '1');
  await new Promise((resolve) => setTimeout(resolve, 5));
  assert.equal(store.getItem('xroga-builder-sessions:me'), '[{"id":"a"}]');
  assert.equal(data.get('xroga-builder-sessions:me'), '[{"id":"a"}]');
  assert.equal(local.data.has('xroga-builder-sessions:me'), false);
  assert.equal(local.data.get('xroga_build_live:me:a'), '1');
});

test('builds an older version left in localStorage move to the disk store and free that space', async () => {
  const local = fakeLocal({ 'xroga-builder-sessions:me': '[{"id":"old"}]', other: 'kept' }), { data, disk } = fakeDisk();
  const { store, ready } = createBuilderStore(disk, local);
  await ready;
  assert.equal(store.getItem('xroga-builder-sessions:me'), '[{"id":"old"}]');
  assert.equal(data.get('xroga-builder-sessions:me'), '[{"id":"old"}]');
  assert.equal(local.data.has('xroga-builder-sessions:me'), false);
  assert.equal(local.data.get('other'), 'kept');
});

test('an unavailable disk store still carries the tab, and a move that failed keeps the old copy', async () => {
  const broken: Disk = { all: async () => { throw new Error('none'); }, put: async () => { throw new Error('full'); }, del: async () => undefined };
  const local = fakeLocal({ 'xroga-builder-sessions:me': '[{"id":"old"}]' });
  const { store, ready } = createBuilderStore(broken, local);
  await ready;
  assert.equal(store.getItem('xroga-builder-sessions:me'), '[{"id":"old"}]');
  assert.equal(local.data.has('xroga-builder-sessions:me'), true);
  store.setItem('xroga-builder-sessions:me', '[{"id":"new"}]');
  assert.equal(store.getItem('xroga-builder-sessions:me'), '[{"id":"new"}]');
});

const KEY = 'xroga-builder-sessions:me';
const settle = (ms = 20) => new Promise((resolve) => setTimeout(resolve, ms));
const sharedDisk = () => {
  const data = new Map<string, string>();
  const disk: Disk = { all: async () => Object.fromEntries(data), put: async (key, value) => { data.set(key, value); }, del: async (key) => { data.delete(key); }, get: async (key) => data.get(key), update: async (key, change) => { await settle(1); data.set(key, change(data.get(key))); } };
  return { data, disk };
};
const ids = (text: string | null | undefined) => (JSON.parse(text ?? '[]') as Array<{ id: string }>).map((item) => item.id).sort();

test('two open tabs keep each other’s builds, and one dropped here stays dropped', async () => {
  const { data, disk } = sharedDisk();
  data.set(KEY, '[{"id":"first"},{"id":"old"}]');
  const heard: Array<(key: string) => void> = [];
  const told = (me: number) => ({ tell: (key: string) => heard.forEach((run, at) => { if (at !== me) run(key); }), heard: (run: (key: string) => void) => { heard[me] = run; } });
  let shown = 0;
  const one = createBuilderStore(disk, fakeLocal(), told(0)), two = createBuilderStore(disk, fakeLocal(), told(1), () => { shown += 1; });
  await Promise.all([one.ready, two.ready]);
  one.store.setItem(KEY, '[{"id":"zoo"},{"id":"first"}]');
  two.store.setItem(KEY, '[{"id":"jet"},{"id":"first"},{"id":"old"}]');
  await settle();
  assert.deepEqual(ids(data.get(KEY)), ['first', 'jet', 'zoo']);
  await settle(900);
  assert.deepEqual(ids(two.store.getItem(KEY)), ['first', 'jet', 'zoo']);
  assert.deepEqual(ids(one.store.getItem(KEY)), ['first', 'jet', 'zoo']);
  assert.ok(shown > 0);
});

test('a build saved before the earlier ones were loaded does not erase them', async () => {
  const { data, disk } = sharedDisk();
  data.set(KEY, '[{"id":"earlier"}]');
  const { store, ready } = createBuilderStore(disk, fakeLocal());
  store.setItem(KEY, '[{"id":"now"}]');
  await ready;
  await settle();
  assert.deepEqual(ids(data.get(KEY)), ['earlier', 'now']);
  assert.deepEqual(ids(store.getItem(KEY)), ['earlier', 'now']);
});

test('many quick saves end with the last one saved', async () => {
  const { data, disk } = sharedDisk();
  const { store } = createBuilderStore(disk, fakeLocal());
  for (let at = 0; at < 50; at++) { store.setItem(KEY, JSON.stringify([{ id: 'a', at }])); if (at % 10 === 0) await settle(1); }
  await settle(60);
  assert.equal(data.get(KEY), '[{"id":"a","at":49}]');
});
