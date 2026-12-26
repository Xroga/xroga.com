import assert from 'node:assert/strict';
import { test } from 'node:test';

function storage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
    clear: () => data.clear(),
    key: (i: number) => [...data.keys()][i] ?? null,
    get length() { return data.size; },
  } as Storage;
}

const shared = storage(), tabA = storage(), tabB = storage();
Object.assign(globalThis, { window: globalThis, localStorage: shared, sessionStorage: tabA });

test('a refresh keeps each tab on its own chat', async () => {
  const { saveWorkspaceSession, loadWorkspaceSessionHydrated } = await import('./workspacePersistence');
  const say = (id: string) => ({ prompt: '', sessionId: id, messages: [{ id: `${id}-1`, role: 'user' as const, content: `chat ${id}` }] });
  saveWorkspaceSession(say('a') as never);
  Object.assign(globalThis, { sessionStorage: tabB });
  saveWorkspaceSession(say('b') as never);
  Object.assign(globalThis, { sessionStorage: tabA });
  assert.equal((await loadWorkspaceSessionHydrated())?.sessionId, 'a');
  Object.assign(globalThis, { sessionStorage: tabB });
  assert.equal((await loadWorkspaceSessionHydrated())?.sessionId, 'b');
});

test('a tab does not show another account the chat it held', async () => {
  const { loadWorkspaceSession } = await import('./workspacePersistence');
  Object.assign(globalThis, { sessionStorage: tabA });
  shared.setItem('xroga-cache-owner', 'v2:someone-else');
  assert.notEqual(loadWorkspaceSession()?.sessionId, 'a');
});
