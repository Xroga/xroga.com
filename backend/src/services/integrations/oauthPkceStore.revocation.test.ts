import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { clearPkceSession, clearProviderToken, loadProviderToken, storePkceSession, storeProviderToken } from './oauthPkceStore.js';
import { chosenPluginPermissionMode, getUserPluginPermissionMode, PolicyUnknown, setUserPluginPermissionMode } from './pluginPermissionPolicy.js';
import { getSupabaseOAuthAccessToken } from './supabaseAuth.js';
import { createTenantContext } from '../../security/tenantContext.js';
const context=createTenantContext({userId:'11111111-1111-4111-8111-111111111111',via:'remote_getuser'});

test('shared OAuth requires authority, persists revocation and rejects path traversal before I/O', async () => {
  const calls: Array<{ path: string; method: string; body: Record<string, unknown> }> = [];
  const rows = new Map<string, Record<string, unknown>>();
  let outage = false, cleanupFailure = false, toolkitOutage = false;
  let receipt: ((row: Record<string, unknown>) => unknown) | undefined;
  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', chunk => { raw += chunk; });
    req.on('end', () => {
      const url = new URL(req.url ?? '', 'http://127.0.0.1');
      const body = raw ? JSON.parse(raw) : {};
      calls.push({ path: url.pathname, method: req.method ?? '', body });
      const storage = url.pathname.startsWith('/storage/');
      const fail = outage || (toolkitOutage && url.searchParams.get('provider') === 'eq.xroga_plugin_permission_policy__github') || (storage && cleanupFailure && req.method === 'DELETE');
      res.writeHead(fail ? 400 : 200, { 'Content-Type': 'application/json' });
      if (fail) return res.end(JSON.stringify({ message: 'SYNTHETIC_PRIVATE_FAILURE', code: '42P01' }));
      if (url.pathname === '/storage/v1/bucket') return res.end(JSON.stringify([{ id: 'xroga-github-tokens', public: false }]));
      if (storage) return res.end(JSON.stringify({ access_token: 'stale', verifier: 'stale', state: 'state' }));
      if (url.pathname === '/rest/v1/rpc/begin_oauth_session') {
        rows.set(`${body.p_owner_id}/${body.p_provider}`, { user_id:body.p_owner_id, provider:body.p_provider,
          access_token:body.p_session.verifier, metadata:body.p_session });
        return res.end('true');
      }
      if (url.pathname === '/rest/v1/rpc/save_oauth_connection') {
        const key=`${body.p_owner_id}/${body.p_provider}`,current=rows.get(key);
        if (!current || current.credential_revision!==body.p_revision
          || (body.p_expected_refresh_token!=null && current.refresh_token!==body.p_expected_refresh_token)) return res.end('false');
        rows.set(key,{...current,access_token:body.p_access_token,refresh_token:body.p_refresh_token,
          metadata:body.p_metadata,credential_revision:randomUUID()});return res.end('true');
      }
      if (req.method === 'POST') {
        rows.set(`${body.user_id}/${body.provider}`, body);
        return res.end(JSON.stringify(url.searchParams.has('select') ? (receipt ? receipt(body) : body) : null));
      }
      const key = `${url.searchParams.get('user_id')?.slice(3)}/${url.searchParams.get('provider')?.slice(3)}`;
      if (req.method === 'PATCH') {
        const current = rows.get(key);
        if (current?.refresh_token !== url.searchParams.get('refresh_token')?.slice(3)) return res.end('[]');
        rows.set(key, { ...current, ...body });
      }
      return res.end(JSON.stringify(rows.has(key) ? [rows.get(key)] : []));
    });
  });
  const keys = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'DATABASE_URL', 'SUPABASE_DB_URL', 'SUPABASE_DB_PASSWORD'];
  const previous = new Map(keys.map(key => [key, process.env[key]]));
  const originalFetch = globalThis.fetch;
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  const session = { verifier: 'verifier', state: 'state', redirect_uri: 'http://127.0.0.1/callback', created_at: new Date().toISOString() };
  try {
    for (const key of keys) delete process.env[key];
    process.env.SUPABASE_URL = `http://127.0.0.1:${address.port}`;
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'synthetic-loopback-only';
    await assert.rejects(storeProviderToken('owner', '../foreign', { access_token: 'token' }), /Invalid OAuth storage identity/);
    await assert.rejects(clearPkceSession(context, '../provider'), /Invalid OAuth storage identity/);
    for (const provider of ['synthetic_oauth','provider','apikey_openai','github','xroga_plugin_permission_policy__','xroga_plugin_permission_policy__../other']) {
      await assert.rejects(storeProviderToken('owner',provider,{access_token:'token'}));
      await assert.rejects(loadProviderToken('owner',provider));
      await assert.rejects(clearProviderToken('owner',provider));
    }
    for (const forged of [context.userId,{...context},JSON.parse(JSON.stringify(context)),null]) {
      await assert.rejects(setUserPluginPermissionMode(forged as Parameters<typeof setUserPluginPermissionMode>[0],'full_access'));
    }
    await assert.rejects(setUserPluginPermissionMode(context,'invalid' as never));
    await assert.rejects(storeProviderToken('owner','xroga_plugin_permission_policy',{access_token:'full_access'},'old-refresh'),/do not support token refresh/);
    assert.equal(calls.length, 0);
    outage = true;
    assert.equal(await getUserPluginPermissionMode('owner', 'github'), 'always_ask');
    // To act it stays closed; to show it, an unread choice is unknown and never "ask".
    await assert.rejects(chosenPluginPermissionMode('owner'), PolicyUnknown);
    await assert.rejects(setUserPluginPermissionMode(context, 'full_access'), /could not be saved/);
    await assert.rejects(storePkceSession(context, 'supabase_oauth_pkce', session), /could not be saved/);
    await assert.rejects(clearProviderToken('owner', 'supabase_oauth'), /could not be recorded/);
    await assert.rejects(clearPkceSession(context, 'supabase_oauth_pkce'), /could not be recorded/);
    assert.ok(calls.every(call => call.path === '/rest/v1/user_integrations' || call.path === '/rest/v1/rpc/begin_oauth_session'));
    outage = false;
    for (const substitute of [
      () => null,
      (row: Record<string, unknown>) => ({...row,user_id:'foreign'}),
      (row: Record<string, unknown>) => ({...row,provider:'xroga_plugin_permission_policy__other'}),
      (row: Record<string, unknown>) => ({...row,access_token:'always_ask'}),
      (row: Record<string, unknown>) => ({...row,refresh_token:'PRIVATE_RECEIPT_CANARY'}),
      (row: Record<string, unknown>) => ({...row,metadata:{...(row.metadata as object),mode:'always_ask'}}),
      (row: Record<string, unknown>) => ({...row,metadata:{...(row.metadata as object),type:'other'}}),
      (row: Record<string, unknown>) => ({...row,metadata:{...(row.metadata as object),scope:'global'}}),
      (row: Record<string, unknown>) => ({...row,metadata:{...(row.metadata as object),toolkit:'other'}}),
    ]) {
      receipt = substitute;
      await assert.rejects(setUserPluginPermissionMode(context,'full_access','receipt'), error => {
        assert.equal((error as Error).message,'OAuth connection could not be saved. Retry shortly.');return true;
      });
    }
    receipt = undefined;
    const mutablePolicy = { access_token:'read_only', metadata:{type:'plugin_permission_policy',mode:'read_only',scope:'toolkit',toolkit:'snapshot'} };
    receipt = row => {
      mutablePolicy.access_token = 'full_access';
      mutablePolicy.metadata.mode = 'full_access';
      mutablePolicy.metadata.toolkit = 'foreign';
      return row;
    };
    await storeProviderToken(context.userId,'xroga_plugin_permission_policy__snapshot',mutablePolicy);
    assert.equal(rows.get(`${context.userId}/xroga_plugin_permission_policy__snapshot`)?.access_token,'read_only');
    receipt = undefined;
    assert.equal(await getUserPluginPermissionMode(context.userId, 'github'), 'full_access');
    await setUserPluginPermissionMode(context, 'full_access');
    assert.equal(await getUserPluginPermissionMode(context.userId, 'github'), 'full_access');
    // Account-wide Full access is the owner's explicit switch for every app: it is decided before any app policy is read, so an
    // outage of one app's policy cannot lower it (sending, publishing, deleting and payments still ask in every mode).
    toolkitOutage = true;
    calls.length = 0;
    assert.equal(await getUserPluginPermissionMode(context.userId, 'github'), 'full_access');
    assert.equal(calls.length, 1, 'only the account-wide policy is read when it is full access');
    toolkitOutage = false;
    // With the account below Full access, an unavailable app policy fails closed and never falls back to a mirror or the global mode.
    await setUserPluginPermissionMode(context, 'low_risk');
    toolkitOutage = true;
    calls.length = 0;
    assert.equal(await getUserPluginPermissionMode(context.userId, 'github'), 'always_ask');
    assert.equal(calls.length, 4, 'the account-wide policy once and the unavailable app policy three times are the only reads');
    toolkitOutage = false;
    await setUserPluginPermissionMode(context, 'read_only', 'github');
    assert.equal(await getUserPluginPermissionMode(context.userId, 'github'), 'read_only');
    // Nothing answers: the choice read a moment ago stands. A damaged row below is an answer, and asks.
    outage = true;
    assert.equal(await getUserPluginPermissionMode(context.userId, 'github'), 'read_only');
    outage = false;
    rows.set(`${context.userId}/xroga_plugin_permission_policy__github`, { access_token: 'malformed' });
    assert.equal(await getUserPluginPermissionMode(context.userId, 'github'), 'always_ask');
    rows.set(`${context.userId}/xroga_plugin_permission_policy__github`, { access_token: '', metadata: { revoked: true } });
    assert.equal(await getUserPluginPermissionMode(context.userId, 'github'), 'always_ask');
    rows.set('owner/supabase_oauth', { access_token: 'token' });
    rows.set('other/supabase_oauth', { access_token: 'other-token' });
    await storePkceSession(context, 'supabase_oauth_pkce', session);
    cleanupFailure = true;
    await assert.rejects(clearProviderToken('owner', 'supabase_oauth'), /legacy cleanup is pending/);
    await assert.rejects(clearPkceSession(context, 'supabase_oauth_pkce'), /legacy cleanup is pending/);
    calls.length = 0;
    assert.equal(await loadProviderToken('owner', 'supabase_oauth'), null);
    assert.equal((await loadProviderToken('other', 'supabase_oauth'))?.access_token, 'other-token');
    assert.ok(calls.every(call => call.path === '/rest/v1/user_integrations'));
    cleanupFailure = false;
    await clearProviderToken('owner', 'supabase_oauth');
    await clearPkceSession(context, 'supabase_oauth_pkce');
    const expired = { access_token: 'EXPIRED', refresh_token: 'ORIGINAL_REFRESH', metadata: { expires_at: '2000-01-01T00:00:00Z' } };
    const oauthOwner=context.userId;
    const seedSupabase=(token:Record<string,unknown>)=>rows.set(`${oauthOwner}/supabase_oauth`,{
      user_id:oauthOwner,provider:'supabase_oauth',...token,credential_revision:randomUUID()});
    seedSupabase(expired);
    let tokenRequests = 0;
    let revokeDuringRefresh = false;
    let providerFailure = false;
    globalThis.fetch = async (input, init) => {
      const target = String(input instanceof Request ? input.url : input);
      if (target === 'https://api.supabase.com/v1/oauth/token') {
        tokenRequests++;
        if (revokeDuringRefresh) await clearProviderToken(oauthOwner, 'supabase_oauth');
        return Response.json(providerFailure ? { error_description: 'SYNTHETIC_PRIVATE_ERROR' } : { access_token: 'REFRESHED', refresh_token: 'ROTATED_REFRESH', expires_in: 3600 }, { status: providerFailure ? 400 : 200 });
      }
      assert.ok(target.startsWith(process.env.SUPABASE_URL!), 'test network must remain loopback-only');
      return originalFetch(input, init);
    };
    assert.equal(await getSupabaseOAuthAccessToken(oauthOwner), 'REFRESHED');
    assert.equal((await loadProviderToken(oauthOwner, 'supabase_oauth'))?.refresh_token, 'ROTATED_REFRESH');
    seedSupabase(expired);
    revokeDuringRefresh = true;
    assert.equal(await getSupabaseOAuthAccessToken(oauthOwner), null);
    assert.equal(await loadProviderToken(oauthOwner, 'supabase_oauth'), null);
    assert.equal((await loadProviderToken('other', 'supabase_oauth'))?.access_token, 'other-token');
    revokeDuringRefresh = false;
    providerFailure = true;
    seedSupabase(expired);
    assert.equal(await getSupabaseOAuthAccessToken(oauthOwner), null, 'a failed refresh cannot return the expired credential');
    seedSupabase({ ...expired, refresh_token: null });
    assert.equal(await getSupabaseOAuthAccessToken(oauthOwner), null);
    seedSupabase({ ...expired, refresh_token: null, metadata: { expires_at: '1970-01-01T00:00:00Z' } });
    assert.equal(await getSupabaseOAuthAccessToken(oauthOwner), null);
    seedSupabase({ ...expired, metadata: { expires_at: 'malformed' } });
    assert.equal(await getSupabaseOAuthAccessToken(oauthOwner), null);
    assert.equal(tokenRequests, 3);
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, value] of previous) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
