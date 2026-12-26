import assert from 'node:assert/strict';
import test from 'node:test';
import { runMediaTool, type MediaEngine } from './mediaWorker';

const gif = new File([new Uint8Array(7_000_000).fill(3)], 'a/b.mp4', { type: 'video/mp4' });
const card = { id: 'x', name: 'a/b.mp4', type: 'video/mp4', size: gif.size, seconds: 4, videoId: 'V2' };
const engine = (over: Partial<MediaEngine> = {}): MediaEngine => ({ add: async (files) => files.map((file) => ({ id: 'V1', name: file.name })), look: async () => ({ notes: ['V1 says hello'], files: [] }), make: async () => ({ files: [card], failed: [] }), fileOf: () => gif, ...over });
const edit = { tool: 'edit', name: 'b.mp4', parts: [{ video: 'V1', start: 0, end: 4 }] }, live = () => new AbortController().signal;

test('it opens a file, makes one, shows it and saves it whole in the folder named', async () => {
  const wrote: Array<{ path: string; base64: string; append?: true }> = [], shown: string[] = [];
  const answer = await runMediaTool({ files: ['C:\\v\\in.mp4'], requests: [edit], save_to: 'C:\\out\\' }, {
    read: async () => new File(['x'], 'in.mp4', { type: 'video/mp4' }), write: async (args) => { wrote.push(args); return { ok: true }; }, onMade: (cards) => shown.push(...cards.map((one) => one.name)),
  }, live(), engine());
  assert.ok(answer.ok);
  assert.deepEqual(answer.result.saved, ['C:\\out\\a-b.mp4']);
  assert.deepEqual(wrote.map((one) => one.append), [undefined, true, true]);
  assert.equal(wrote.reduce((sum, one) => sum + Buffer.from(one.base64, 'base64').length, 0), gif.size);
  assert.deepEqual(shown, ['a/b.mp4']);
  assert.deepEqual((answer.result.opened as unknown[])[0], { id: 'V1', name: 'in.mp4', path: 'C:\\v\\in.mp4' });
});

test('nothing is written without a folder, and what failed is said', async () => {
  let wrote = 0;
  const write = async () => { wrote += 1; return { ok: false, error: 'not allowed' }; };
  assert.ok((await runMediaTool({ requests: [edit] }, { write }, live(), engine())).ok);
  assert.equal(wrote, 0);
  const denied = await runMediaTool({ requests: [edit], save_to: '/home/me' }, { write }, live(), engine());
  assert.ok(denied.ok && /not saved to \/home\/me\/a-b\.mp4: not allowed/.test(String(denied.result.failed)) && !denied.result.saved);
  const none = await runMediaTool({ requests: [edit] }, {}, live(), engine({ make: async () => ({ files: [], failed: ['b.mp4: no sound'] }) }));
  assert.deepEqual(none, { ok: false, error: 'b.mp4: no sound' });
  assert.equal((await runMediaTool({ requests: [edit], save_to: 'C:\\x' }, {}, live(), engine())).ok, false);
  assert.equal((await runMediaTool({ files: ['a'] }, {}, live(), engine())).ok, false);
  assert.equal((await runMediaTool({}, {}, live(), engine())).ok, false);
});

test('stopping stops it', async () => {
  const stop = new AbortController(); stop.abort();
  await assert.rejects(runMediaTool({ requests: [edit] }, {}, stop.signal, engine()));
});
