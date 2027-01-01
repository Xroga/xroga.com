import assert from 'node:assert/strict';
import test from 'node:test';
import { copyChatsToDevice, type ServerChat } from './chatDeviceCopy';
import type { ChatArchiveEntry } from './chatArchive';

const message = (id: string, content: string, role: 'user' | 'assistant' = 'user') => ({ id, role, content }) as ChatArchiveEntry['messages'][number];
const row = (id: string, messages: ChatArchiveEntry['messages']): ServerChat =>
  ({ id, title: id, prompt: messages[0]?.content ?? '', preview: '', messages, created_at: '2026-01-01T00:00:00Z' });

function world(rows: ServerChat[], kept: ChatArchiveEntry[] = [], keeps = true) {
  const device = new Map(kept.map(entry => [entry.id, structuredClone(entry)]));
  const pages: number[] = [];
  return {
    device, pages,
    run: () => copyChatsToDevice(
      async (from, size) => { pages.push(from); return rows.slice(from, from + size); },
      { all: async () => [...device.values()], put: async entries => { if (keeps) for (const entry of entries) device.set(entry.id, structuredClone(entry)); return keeps; } },
      2,
    ),
  };
}

test('every chat on the server is copied, read back and matched by count and SHA-256, page by page', async () => {
  const rows = [row('a', [message('1', 'hi'), message('2', 'hello', 'assistant')]), row('b', [message('3', 'two')]), row('c', [message('4', 'three')])];
  const it = world(rows);
  const report = await it.run();
  assert.deepEqual([report.chats, report.messages, report.verified, report.complete], [3, 4, 4, true]);
  assert.match(report.serverSha256, /^[0-9a-f]{64}$/);
  assert.equal(report.deviceSha256, report.serverSha256);
  assert.equal(it.device.size, 3);
  assert.deepEqual(it.pages, [0, 2]);
});

test('what only this device has is kept, and what it lacks is added', async () => {
  const it = world([row('a', [message('1', 'hi'), message('2', 'server reply', 'assistant')])],
    [{ id: 'a', title: 'mine', prompt: 'hi', preview: '', messages: [message('1', 'hi'), message('9', 'not saved yet')], userMessageId: '1', createdAt: 'x' }]);
  const report = await it.run();
  assert.equal(report.complete, true);
  assert.deepEqual(it.device.get('a')!.messages.map(m => m.id), ['1', '2', '9']);
  assert.equal(it.device.get('a')!.title, 'mine');
});

test('a message that reads differently here is reported and never written over', async () => {
  const it = world([row('a', [message('1', 'as the server has it')])],
    [{ id: 'a', title: 'a', prompt: '', preview: '', messages: [message('1', 'as this device has it')], userMessageId: '1', createdAt: 'x' }]);
  const report = await it.run();
  assert.equal(report.complete, false);
  assert.deepEqual(report.unmatched, [{ chat: 'a', messages: 1 }]);
  assert.notEqual(report.deviceSha256, report.serverSha256);
  assert.equal(it.device.get('a')!.messages[0]!.content, 'as this device has it');
});

test('a device that cannot keep the copy is never called complete', async () => {
  const report = await world([row('a', [message('1', 'hi')])], [], false).run();
  assert.deepEqual([report.verified, report.complete], [0, false]);
});

test('an empty placeholder on the device is finished from the server', async () => {
  const it = world([row('a', [message('1', 'hi'), message('2', 'the answer', 'assistant')])],
    [{ id: 'a', title: 'a', prompt: '', preview: '', messages: [message('1', 'hi'), message('2', '', 'assistant')], userMessageId: '1', createdAt: 'x' }]);
  assert.equal((await it.run()).complete, true);
  assert.equal(it.device.get('a')!.messages[1]!.content, 'the answer');
});
