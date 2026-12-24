import assert from 'node:assert/strict';
import { test } from 'node:test';
import { HELPERS } from './helpers';

/* eslint-disable @typescript-eslint/no-explicit-any */
const media = new Function(HELPERS['xroga-media']!.body + 'return { makeAll, memoryCache, createJobs, mediaDigest };')() as any;
const shelf = () => { const held = new Map<string, string>(); return { held, getItem: (key: string) => held.get(key) ?? null, setItem: (key: string, value: string) => void held.set(key, value), removeItem: (key: string) => void held.delete(key) }; };

test('a change remakes only what is made from it', async () => {
  const cache = media.memoryCache();
  const film = (speaker: string, caption: string) => ({
    words: { with: { text: 'tea' }, make: () => new Blob(['words']) }, voice: { from: ['words'], with: { speaker }, make: async ({ from }: any) => (await from.words.text()) + speaker },
    scene: { from: ['words'], make: () => 'scene' }, cut: { from: ['voice', 'scene'], with: { caption }, make: ({ from }: any) => from.voice + from.scene + caption }, mp4: { from: ['cut'], make: ({ from }: any) => 'mp4:' + from.cut } });
  assert.deepEqual((await media.makeAll(film('Ada', 'x'), { cache })).made.sort(), ['cut', 'mp4', 'scene', 'voice', 'words']);
  assert.deepEqual((await media.makeAll(film('Ada', 'x'), { cache })).made, []);
  assert.deepEqual((await media.makeAll(film('Ada', 'y'), { cache })).made, ['cut', 'mp4']);
  const spoken = await media.makeAll(film('Bo', 'y'), { cache });
  assert.deepEqual([spoken.made, spoken.out.mp4], [['voice', 'cut', 'mp4'], 'mp4:wordsBosceney']);
  await assert.rejects(media.makeAll({ a: { from: ['b'], make: () => 1 }, b: { from: ['a'], make: () => 1 } }), /circle/);
});

test('a lost export is made again from the cut that is still there, and a full cache costs no result', async () => {
  const held = new Map<string, any>(), paid: string[] = [];
  const cache = { get: async (key: string) => held.get(key), set: async (key: string, value: unknown) => { held.set(key, { value }); } };
  const steps = { cut: { make: () => { paid.push('cut'); return 'cut'; } }, mp4: { from: ['cut'], make: () => 'mp4' } };
  await media.makeAll(steps, { cache });
  for (const [key, one] of held) if (one.value === 'mp4') held.delete(key);
  assert.deepEqual((await media.makeAll(steps, { cache })).made, ['mp4']);
  assert.deepEqual(paid, ['cut']);
  const full = await media.makeAll(steps, { cache: { get: async () => { throw new Error('gone'); }, set: async () => { throw new Error('full'); } } });
  assert.equal(full.out.mp4, 'mp4');
});

test('what goes in is told apart by its content, not by the order of its keys', async () => {
  const digest = media.mediaDigest;
  assert.equal(await digest({ a: 1, b: [2] }), await digest({ b: [2], a: 1 }));
  assert.notEqual(await digest({ a: '1' }), await digest({ a: 1 }));
  assert.notEqual(await digest(new Blob(['a'])), await digest(new Blob(['b'])));
  assert.equal(await digest(new Uint8Array([1, 2])), await digest(new Uint8Array([1, 2])));
});

test('a paid job is ordered once across reloads, and its first ending stands', async () => {
  const storage = shelf(), orders: string[] = [], stops: unknown[] = [];
  let status = 'working';
  const service = { start: async ({ key }: any) => { orders.push(key); return 'job-9'; }, look: async () => ({ status, output: 'film.mp4', progress: 0.5 }), stop: async ({ job }: any) => { stops.push(job); } };
  const page = () => media.createJobs(service, { storage, everyMs: 2 });
  const one = page(), first = one.run('film', { a: 1 });
  assert.equal(one.run('film', { a: 1 }), first);
  await new Promise((done) => setTimeout(done, 10));
  const reloaded = page().run('film', { a: 1 });
  status = 'done';
  assert.deepEqual([(await reloaded).output, (await first).status, orders.length], ['film.mp4', 'done', 1]);
  await assert.rejects(page().run('film', { a: 2 }), /already ordered with other input/);
  status = 'working';
  const jobs = page(), going = jobs.run('two', {});
  await new Promise((done) => setTimeout(done, 10));
  await jobs.stop('two');
  status = 'done';
  assert.deepEqual([(await going).status, stops], ['stopped', ['job-9']]);
});

test('an order whose answer was lost is unknown and not ordered again', async () => {
  const storage = shelf();
  let orders = 0, fault: unknown = new TypeError('fetch failed');
  const jobs = () => media.createJobs({ start: async () => { orders++; throw fault; }, look: async () => ({ status: 'done' }) }, { storage });
  assert.equal((await jobs().run('a', {})).status, 'unknown');
  assert.equal((await jobs().run('a', {})).status, 'unknown');
  assert.equal(orders, 1);
  fault = Object.assign(new Error('no credit'), { status: 402 });
  assert.deepEqual([(await jobs().run('b', {})).status, orders], ['failed', 2]);
  storage.held.set('job:media:c', JSON.stringify({ id: 'c', asked: await media.mediaDigest({}), status: 'ordering' }));
  assert.deepEqual([(await jobs().run('c', {})).status, orders], ['unknown', 2], 'closed while ordering');
});
