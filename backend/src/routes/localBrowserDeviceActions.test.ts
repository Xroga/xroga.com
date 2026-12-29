import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createLocalBrowserAuth } from './localBrowserDevice.js';

const owner = '00000000-0000-4000-8000-000000000001';
const extensionId = 'abcdefghijklmnopabcdefghijklmnop';
const token = 'xroga_browser_' + 'A'.repeat(43);
const run = '00000000-0000-4000-8000-0000000000aa';

async function call(method: string, path: string, withToken = true) {
  const before = process.env.XROGA_LOCAL_BROWSER_ALLOWED_USER_IDS;
  process.env.XROGA_LOCAL_BROWSER_ALLOWED_USER_IDS = owner;
  try {
    const db = () => ({ query: async () => ({ rows: [{ owner_id: owner, id: 'device-1' }], rowCount: 1 }) });
    const middleware = createLocalBrowserAuth(db as never, () => extensionId);
    let status = 0;
    let nextCalled = false;
    const res = { set() { return this; }, status(code: number) { status = code; return this; }, json() { return this; } };
    const req = { method, path, headers: { authorization: withToken ? 'Bearer ' + token : undefined, origin: 'chrome-extension://' + extensionId } };
    await middleware(req as never, res as never, (() => { nextCalled = true; }) as never);
    return { status, nextCalled };
  } finally {
    if (before === undefined) delete process.env.XROGA_LOCAL_BROWSER_ALLOWED_USER_IDS;
    else process.env.XROGA_LOCAL_BROWSER_ALLOWED_USER_IDS = before;
  }
}

test('the signed-in extension device can reach the approved-change routes, and only those new paths', async () => {
  for (const op of ['plugin-action-search', 'plugin-act', 'plugin-act-review', 'plugin-search', 'plugin-read', 'plugin-review', 'public-get', 'web-search']) {
    const result = await call('POST', `/runs/${run}/${op}`);
    assert.deepEqual(result, { status: 0, nextCalled: true }, op);
  }
  // Wrong verb, an invented operation, a non-run path, and a missing token stay refused.
  assert.equal((await call('GET', `/runs/${run}/plugin-act`)).status, 401);
  assert.equal((await call('POST', `/runs/${run}/plugin-act-anything`)).status, 401);
  assert.equal((await call('POST', `/runs/${run}/plugin-act/extra`)).status, 401);
  assert.equal((await call('GET', `/runs/${run}/web-search`)).status, 401);
  assert.equal((await call('POST', `/runs/${run}/web-search/extra`)).status, 401);
  assert.equal((await call('POST', `/admin/plugin-act`)).status, 401);
  assert.equal((await call('POST', `/runs/${run}/plugin-act`, false)).nextCalled, false);
});

// The extension's sign-in only works on routes this list names. A route left off answered "sign-in expired" however often the person signed
// in again (seen live 2026-12-29: every background app read), so every route the browser router offers a task is checked here.
test('every task route of the browser router accepts the signed-in extension device', async () => {
  const source = readFileSync(new URL('./localBrowser.ts', import.meta.url), 'utf8');
  const routes = [...source.matchAll(/router\.(get|post|put|delete)\('(\/runs[^']*)'/g)];
  assert.ok(routes.length > 15);
  for (const [, verb, template] of routes) {
    const path = template!.replace(':runId', run).replace(':contentId', run).replace(':operationId', run).replace(':index', '0');
    assert.deepEqual(await call(verb!.toUpperCase(), path), { status: 0, nextCalled: true }, verb + ' ' + template);
  }
  assert.equal((await call('GET', `/runs/${run}/plugin-read-async`)).status, 401);
  assert.equal((await call('POST', `/runs/${run}/operations/${run}`)).status, 401);
});
