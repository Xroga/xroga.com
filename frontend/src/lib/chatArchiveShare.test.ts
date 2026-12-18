import assert from 'node:assert/strict';
import { test } from 'node:test';

test('the chat archive keeps the newest chats within its share of the browser storage', async () => {
  const data = new Map<string, string>();
  (globalThis as { window?: unknown }).window = {};
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
  };
  const { archiveChatTurn, loadChatArchive } = await import('./chatArchive');
  const big = 'x'.repeat(100_000);
  for (let at = 0; at < 40; at++) {
    archiveChatTurn({ prompt: 'chat ' + at, messages: [{ id: 'a' + at, role: 'assistant', content: big } as never], userMessageId: 'u' + at });
  }
  const kept = loadChatArchive();
  assert.ok(JSON.stringify(kept).length <= 1_600_000);
  assert.equal(kept[0]!.prompt, 'chat 39');
  assert.ok(kept.length >= 10);
});

test('with no local database the full list is still every chat in the quick list, newest first', async () => {
  const { loadFullChatArchive } = await import('./chatArchive');
  const all = await loadFullChatArchive();
  assert.ok(all.length >= 10);
  assert.ok(all.every((entry, at) => at === 0 || all[at - 1]!.createdAt >= entry.createdAt));
});
