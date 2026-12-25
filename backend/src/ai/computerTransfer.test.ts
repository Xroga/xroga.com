import assert from 'node:assert/strict';
import test from 'node:test';
import { transfer, transferName, TransferRefused, MAX_WAITING_BYTES } from './computerTransfer.js';

const me = '11111111-1111-4111-8111-111111111111', other = '22222222-2222-4222-8222-222222222222';
const fake = () => {
  const objects = new Map<string, number>();
  return {
    objects,
    store: {
      presignPut: async (i: { key: string; size: number }) => { objects.set(i.key, i.size); return { url: `https://put/${i.key}`, method: 'PUT' as const, headers: {}, expiresAt: new Date() }; },
      presignGet: async (i: { key: string }) => ({ url: `https://get/${i.key}`, method: 'GET' as const, headers: {}, expiresAt: new Date() }),
      list: async (_b: string, prefix: string) => ({ keys: [...objects].filter(([key]) => key.startsWith(prefix)).map(([key, size]) => ({ key, size })), next: undefined }),
      delete: async (_b: string, key: string) => { objects.delete(key); },
    },
  };
};

test('a sent file is listed and fetched by its owner only', async () => {
  const { store } = fake();
  const sent = await transfer(me, { action: 'send', name: 'C:\\Users\\a\\notes.txt', size: 5 }, store, 'b') as { name: string; url: string };
  assert.equal(sent.name, 'notes.txt');
  assert.match(sent.url, new RegExp(`transfers/${me}/`));
  assert.equal((await transfer(me, { action: 'list' }, store, 'b') as { files: unknown[] }).files.length, 1);
  assert.match((await transfer(me, { action: 'get', name: 'notes.txt' }, store, 'b') as { url: string }).url, /notes\.txt$/);
  assert.deepEqual((await transfer(other, { action: 'list' }, store, 'b') as { files: unknown[] }).files, []);
  await assert.rejects(transfer(other, { action: 'get', name: 'notes.txt' }, store, 'b'), TransferRefused);
});

test('a file is gone after a day and the waiting total is bounded', async () => {
  const { store, objects } = fake(), now = 1_000_000_000_000;
  await transfer(me, { action: 'send', name: 'a.bin', size: MAX_WAITING_BYTES }, store, 'b', now);
  await assert.rejects(transfer(me, { action: 'send', name: 'b.bin', size: 1 }, store, 'b', now), /5 GB/);
  await transfer(other, { action: 'send', name: 'c.bin', size: 1 }, store, 'b', now + 25 * 3600_000);
  assert.equal([...objects.keys()].filter(key => key.includes(me)).length, 0);
  await assert.rejects(transfer(me, { action: 'get', name: 'a.bin' }, store, 'b', now + 25 * 3600_000), TransferRefused);
});

test('a name never carries folders', () => {
  assert.equal(transferName('../../.ssh/id'), 'id');
  assert.equal(transferName('a:b?.txt'), 'a_b_.txt');
  assert.equal(transferName('...'), 'file');
});
