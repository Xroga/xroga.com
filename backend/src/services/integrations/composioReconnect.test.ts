import assert from 'node:assert/strict';
import test from 'node:test';
import { createTenantContext } from '../../security/tenantContext.js';
import { finishComposioReconnect, startComposioReconnect } from './composioClient.js';

const owner = '33333333-3333-4333-8333-333333333333';
const user = `xroga:${owner}`;
type Call = { method: string; path: string; body?: unknown };

function fakeProvider(t: test.TestContext, accounts: Array<Record<string, unknown>>) {
  const previousFetch = globalThis.fetch, previousKey = process.env.COMPOSIO_API_KEY, calls: Call[] = [];
  process.env.COMPOSIO_API_KEY = 'fixture-only';
  globalThis.fetch = (async (input, init) => {
    const url = new URL(String(input)), method = init?.method ?? 'GET', path = url.pathname.replace('/api/v3.1', '');
    calls.push({ method, path, ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}) });
    if (method === 'GET' && path === '/connected_accounts') {
      assert.equal(url.searchParams.get('user_ids'), user);
      assert.equal(url.searchParams.get('statuses'), 'ACTIVE');
      return Response.json({ items: accounts });
    }
    if (method === 'POST' && path === '/connected_accounts/link') return Response.json({ redirect_url: 'https://connect.example/link/lk_1', connected_account_id: 'ca_newOne' }, { status: 201 });
    if (method === 'PATCH' && /^\/connected_accounts\/ca_[\w-]+\/status$/.test(path)) return Response.json({ success: true });
    throw new Error(`Unexpected ${method} ${path}`);
  }) as typeof fetch;
  t.after(() => { globalThis.fetch = previousFetch; if (previousKey === undefined) delete process.env.COMPOSIO_API_KEY; else process.env.COMPOSIO_API_KEY = previousKey; });
  return calls;
}
const context = () => createTenantContext({ userId: owner, via: 'persisted_owner' });
const account = (id: string, extra: Record<string, unknown> = {}) => ({ id, user_id: user, toolkit: { slug: 'googledocs' }, status: 'ACTIVE', auth_config: { id: 'ac_docsSetup' }, ...extra });

test('reconnect starts a new sign-in with the same sign-in setup and changes nothing yet', async (t) => {
  const calls = fakeProvider(t, [account('ca_oldOne')]);
  const result = await startComposioReconnect(owner, { toolkit: 'googledocs', callbackUrl: 'https://xroga.com/dashboard/integrations/connect/callback' }, context());
  assert.deepEqual(result, { toolkit: 'googledocs', redirectUrl: 'https://connect.example/link/lk_1', connectedAccountId: 'ca_newOne' });
  const link = calls.find(call => call.path === '/connected_accounts/link');
  assert.deepEqual(link?.body, { auth_config_id: 'ac_docsSetup', user_id: user, callback_url: 'https://xroga.com/dashboard/integrations/connect/callback' });
  assert.equal(calls.some(call => call.method === 'PATCH'), false);
});

test('reconnect cannot start for an app that is not connected', async (t) => {
  fakeProvider(t, []);
  await assert.rejects(startComposioReconnect(owner, { toolkit: 'googledocs', callbackUrl: 'https://xroga.com/dashboard/integrations/connect/callback' }, context()), /not connected yet/);
});

test('finishing switches off every other active account of that app, never the new one', async (t) => {
  const calls = fakeProvider(t, [account('ca_newOne'), account('ca_oldOne'), account('ca_olderOne')]);
  const result = await finishComposioReconnect(owner, { toolkit: 'googledocs', connectedAccountId: 'ca_newOne' }, context());
  assert.equal(result.retired, 2);
  const patched = calls.filter(call => call.method === 'PATCH');
  assert.deepEqual(patched.map(call => call.path), ['/connected_accounts/ca_oldOne/status', '/connected_accounts/ca_olderOne/status']);
  assert.ok(patched.every(call => JSON.stringify(call.body) === JSON.stringify({ enabled: false })));
});

test('finishing waits while the new sign-in is not active and switches nothing off', async (t) => {
  const calls = fakeProvider(t, [account('ca_oldOne')]);
  await assert.rejects(finishComposioReconnect(owner, { toolkit: 'googledocs', connectedAccountId: 'ca_newOne' }, context()), /not finished yet/);
  assert.equal(calls.some(call => call.method === 'PATCH'), false);
});

test('finishing refuses when the provider lists an account of another user', async (t) => {
  const calls = fakeProvider(t, [account('ca_newOne'), account('ca_foreign', { user_id: 'xroga:44444444-4444-4444-8444-444444444444' })]);
  await assert.rejects(finishComposioReconnect(owner, { toolkit: 'googledocs', connectedAccountId: 'ca_newOne' }, context()));
  assert.equal(calls.some(call => call.method === 'PATCH'), false);
});

test('finishing rejects a malformed connection id before any provider call', async (t) => {
  const calls = fakeProvider(t, []);
  await assert.rejects(finishComposioReconnect(owner, { toolkit: 'googledocs', connectedAccountId: '../ca_x' }, context()), /Invalid connection/);
  assert.equal(calls.length, 0);
});
