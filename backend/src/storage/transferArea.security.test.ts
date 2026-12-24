import assert from 'node:assert/strict';
import test from 'node:test';
import { transfer } from '../ai/computerTransfer.js';
import { confineStore, type AreaStore } from './runtime.js';

const me = '11111111-1111-4111-8111-111111111111';
const recording = () => {
  const calls: string[] = [];
  const signed = (method: 'PUT' | 'GET', key: string) => ({ url: `https://store/${key}`, method, headers: {}, expiresAt: new Date() });
  const store: AreaStore = {
    presignPut: async i => { calls.push(`put ${i.key}`); return signed('PUT', i.key); },
    presignGet: async i => { calls.push(`get ${i.key}`); return signed('GET', i.key); },
    list: async (_b, prefix) => { calls.push(`list ${prefix}`); return { keys: [] }; },
    delete: async (_b, key) => { calls.push(`delete ${key}`); },
  };
  return { calls, store };
};

test('the transfer area refuses every other bucket and prefix before the store is asked', async () => {
  const { calls, store } = recording(), area = confineStore(store, 'private', 'transfers/');
  const put = { contentType: 'application/octet-stream', size: 1, ttlSeconds: 60 };
  const get = { contentType: 'application/octet-stream', contentDisposition: 'attachment', ttlSeconds: 60 };
  for (const [bucket, key] of [['private', 'drive/someone/file'], ['private', 'transfers'], ['private', ''], ['other', 'transfers/a']] as const) {
    await assert.rejects(area.presignPut({ bucket, key, ...put }), /outside its own area/);
    await assert.rejects(area.presignGet({ bucket, key, ...get }), /outside its own area/);
    await assert.rejects(area.list(bucket, key), /outside its own area/);
    await assert.rejects(area.delete(bucket, key), /outside its own area/);
  }
  assert.deepEqual(calls, []);
  assert.deepEqual(Object.keys(area).sort(), ['delete', 'list', 'presignGet', 'presignPut']);
});

test('sending a file between computers works inside the area', async () => {
  const { calls, store } = recording();
  const sent = await transfer(me, { action: 'send', name: 'notes.txt', size: 5 }, confineStore(store, 'private', 'transfers/'), 'private') as { url: string };
  assert.match(sent.url, new RegExp(`/transfers/${me}/\\d+-[a-f0-9]{8}-notes\\.txt$`));
  assert.ok(calls.includes('list transfers/') && calls.some(call => call.startsWith(`put transfers/${me}/`)));
});
