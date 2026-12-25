import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const store = readFileSync(new URL('./store.ts', import.meta.url), 'utf8');

test('the computer connection calls only the helper on this device and one signed-in Xroga path', () => {
  assert.match(store, /export const HELPER = 'http:\/\/127\.0\.0\.1:47820';/);
  assert.equal(store.match(/\bfetch\(/g)?.length, 1);
  assert.match(store, /fetch\(`\$\{HELPER\}\$\{path\}`, \{\s*method: 'POST', signal, cache: 'no-store', credentials: 'omit',/);
  assert.match(store, /path: '\/tool' \| '\/mode' \| '\/disconnect'/);
  assert.match(store, /apiFetch<Reply>\('\/api\/computer\/step'/);
  assert.doesNotMatch(store, /XMLHttpRequest|sendBeacon|WebSocket|https:\/\//);
});
