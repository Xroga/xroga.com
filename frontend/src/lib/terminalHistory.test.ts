import assert from 'node:assert/strict';
import test from 'node:test';

const disk = new Map<string, string>();
let writes = 0;
const localStorage = {
  getItem: (key: string) => disk.get(key) ?? null,
  setItem: (key: string, value: string) => { writes += 1; disk.set(key, value); },
  removeItem: (key: string) => { disk.delete(key); },
};
// Just enough of a database for one store of whole chats.
const chats = new Map<string, { id: string; messages: unknown[] }>();
let databaseWorks = true;
const later = (run: () => void) => { setTimeout(run, 0); };
const indexedDB = {
  open() {
    const request: Record<string, unknown> = {};
    later(() => {
      if (!databaseWorks) { request.error = new Error('closed'); (request.onerror as () => void)(); return; }
      request.result = {
        close: () => undefined,
        transaction: () => {
          const tx: Record<string, unknown> = { objectStore: () => ({ get: (id: string) => { const read: Record<string, unknown> = {}; later(() => { read.result = chats.get(id); (read.onsuccess as () => void)(); }); return read; }, put: (value: { id: string; messages: unknown[] }) => { chats.set(value.id, structuredClone(value)); later(() => (tx.oncomplete as () => void)()); } }) };
          return tx;
        },
      };
      (request.onsuccess as () => void)();
    });
    return request;
  },
};
const page = { localStorage, addEventListener: () => undefined, removeEventListener: () => undefined, dispatchEvent: () => true };
Object.assign(globalThis, { window: page, localStorage, sessionStorage: localStorage, indexedDB });

type Entry = import('./terminalHistory').TerminalHistoryEntry;
// Loaded after the browser parts above exist.
const history = import('./terminalHistory');
const chat = (id: string, size = 10): Entry => ({ id, title: id, preview: '', prompt: id, kind: 'chat', status: 'active', messageCount: 1, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z',
  messages: [{ id: `${id}-u`, role: 'user', content: 'x'.repeat(size), createdAt: 1 }] });
const settle = () => new Promise(resolve => setTimeout(resolve, 120));

test('saving a chat that did not change writes nothing, so another open tab is not woken', async () => {
  const { loadTerminalHistory, saveTerminalHistorySession } = await history;
  const messages = chat('one').messages;
  saveTerminalHistorySession({ sessionId: 'one', prompt: 'hello', messages });
  const first = loadTerminalHistory()[0]!.updatedAt, before = writes;
  for (let i = 0; i < 20; i += 1) saveTerminalHistorySession({ sessionId: 'one', prompt: 'hello', messages: structuredClone(messages) });
  assert.equal(writes, before);
  assert.equal(loadTerminalHistory()[0]!.updatedAt, first, 'and the chat does not move up in the list');
  saveTerminalHistorySession({ sessionId: 'one', prompt: 'hello', messages: [...messages, { id: 'a', role: 'assistant', content: 'hi', createdAt: 2 }] });
  assert.ok(writes > before, 'a real change is saved');
});

test('the list keeps to its share of the storage and every chat stays whole in the database', async () => {
  const { HISTORY_SHARE, TERMINAL_HISTORY_KEY, loadTerminalHistory, saveTerminalHistory } = await history;
  const many = Array.from({ length: 60 }, (_, i) => chat(`big-${i}`, 60_000));
  saveTerminalHistory(many);
  assert.ok(loadTerminalHistory().every(entry => entry.messages.length), 'nothing leaves the list before the database has it');
  for (let i = 0; i < 60 && loadTerminalHistory().every(entry => entry.messages.length); i += 1) await settle();
  const list = loadTerminalHistory();
  assert.equal(list.length, 60, 'every chat keeps its line');
  assert.ok(disk.get(TERMINAL_HISTORY_KEY)!.length < HISTORY_SHARE + 60_000);
  assert.equal(list[0]!.messages.length, 1, 'the newest keep their messages at hand');
  const moved = list.filter(entry => !entry.messages.length);
  assert.ok(moved.length > 30);
  for (const entry of moved) { assert.equal(entry.messageCount, 1); assert.equal(chats.get(entry.id)!.messages.length, 1); }
});

test('with no database nothing is taken out of the list', async () => {
  const { loadTerminalHistory, saveTerminalHistory } = await history;
  databaseWorks = false;
  saveTerminalHistory(Array.from({ length: 40 }, (_, i) => chat(`kept-${i}`, 60_000)));
  await settle();
  assert.ok(loadTerminalHistory().every(entry => entry.messages.length === 1));
  databaseWorks = true;
});
