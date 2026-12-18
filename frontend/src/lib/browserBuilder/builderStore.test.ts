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
