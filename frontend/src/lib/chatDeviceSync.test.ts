import assert from 'node:assert/strict';
import test from 'node:test';
import { syncChatsToDevice } from './chatDeviceSync';
import type { ChatArchiveEntry } from './chatArchive';

const row = (id: string, at: string) => ({ id, updated_at: at, messages: [{ id: `${id}-1`, role: 'user', content: id }] as ChatArchiveEntry['messages'] });

test('the first run brings everything, later runs only what changed, and a failed copy is asked for again', async () => {
  const marks = new Map<string, string>();
  const storage = { getItem: (key: string) => marks.get(key) ?? null, setItem: (key: string, value: string) => void marks.set(key, value) };
  const device = new Map<string, ChatArchiveEntry>();
  let keeps = true;
  const archive = { all: async () => [...device.values()], put: async (entries: ChatArchiveEntry[]) => { if (keeps) for (const entry of entries) device.set(entry.id, entry); return keeps; } };
  const rows = [row('a', '2026-01-01T00:00:00Z'), row('b', '2026-01-02T00:00:00Z')];
  const asked: Array<string | undefined> = [];
  const page = async (from: number, size: number, since?: string) => { asked.push(since); return rows.filter(item => !since || item.updated_at >= since).slice(from, from + size); };
  await syncChatsToDevice('u', page, archive, storage);
  assert.equal(device.size, 2);
  rows.push(row('c', '2026-01-03T00:00:00Z'));
  keeps = false;
  await syncChatsToDevice('u', page, archive, storage);
  keeps = true;
  await syncChatsToDevice('u', page, archive, storage);
  assert.deepEqual(asked, [undefined, '2026-01-02T00:00:00Z', '2026-01-02T00:00:00Z']);
  assert.equal(device.size, 3);
});
