import assert from 'node:assert/strict';
import test from 'node:test';
import { finishReconnectWithRetry, rememberReconnect, takeReconnect } from './pluginReconnect';

function memory() { const map = new Map<string, string>(); return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v), removeItem: (k: string) => void map.delete(k) }; }

test('a pending reconnect is read once and dropped when stale or malformed', () => {
  const store = memory();
  rememberReconnect('googledocs', 'ca_newOne', store, 1_000);
  assert.deepEqual(takeReconnect(store, 2_000), { toolkit: 'googledocs', connectedAccountId: 'ca_newOne', startedAt: 1_000 });
  assert.equal(takeReconnect(store, 2_000), null);
  rememberReconnect('googledocs', 'ca_newOne', store, 1_000);
  assert.equal(takeReconnect(store, 1_000 + 16 * 60_000), null);
  rememberReconnect('../x', 'ca_newOne', store, 1_000);
  assert.equal(takeReconnect(store, 2_000), null);
});

test('finishing retries only while the sign-in is still activating', async () => {
  let calls = 0;
  const result = await finishReconnectWithRetry({ toolkit: 'googledocs', connectedAccountId: 'ca_newOne', startedAt: 0 },
    async () => { calls++; if (calls < 3) throw new Error('The new sign-in has not finished yet. Try again in a moment.'); return { retired: 1 }; }, async () => undefined);
  assert.deepEqual(result, { retired: 1 });
  assert.equal(calls, 3);
  let other = 0;
  await assert.rejects(finishReconnectWithRetry({ toolkit: 'googledocs', connectedAccountId: 'ca_newOne', startedAt: 0 },
    async () => { other++; throw new Error('Plugin not found.'); }, async () => undefined), /Plugin not found/);
  assert.equal(other, 1);
});
