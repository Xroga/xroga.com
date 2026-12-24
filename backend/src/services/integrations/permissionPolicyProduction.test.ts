import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { chosenPluginPermissionMode, getUserPluginPermissionMode } from './pluginPermissionPolicy.js';
import { loadProviderToken } from './oauthPkceStore.js';

test('in production a saved permission choice is read back, while old unsealed credentials stay closed', async () => {
  const row = (provider: string, access_token: string, metadata: object) => ({ user_id: 'owner', provider, access_token, refresh_token: null, metadata, credential_revision: null, provider_user_id: null });
  let policy: object = { type: 'plugin_permission_policy', mode: 'no_ask', scope: 'global' };
  const server = createServer((req, res) => {
    const provider = new URL(req.url ?? '', 'http://127.0.0.1').searchParams.get('provider')?.slice(3) ?? '';
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify([provider === 'xroga_plugin_permission_policy' ? row(provider, 'no_ask', policy) : row(provider, 'plain-old-token', {})]));
  });
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  const keys = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'NODE_ENV', 'XROGA_LEGACY_CREDENTIAL_MIGRATION'];
  const before = new Map(keys.map(key => [key, process.env[key]]));
  try {
    Object.assign(process.env, { SUPABASE_URL: `http://127.0.0.1:${address.port}`, SUPABASE_SERVICE_ROLE_KEY: 'synthetic-loopback-only', NODE_ENV: 'production' });
    delete process.env.XROGA_LEGACY_CREDENTIAL_MIGRATION;
    assert.equal(await chosenPluginPermissionMode('owner'), 'no_ask');
    assert.equal(await getUserPluginPermissionMode('owner'), 'no_ask');
    await assert.rejects(loadProviderToken('owner', 'vercel'), /migration window/);
    policy = { type: 'something_else', mode: 'no_ask' };
    await assert.rejects(loadProviderToken('owner', 'xroga_plugin_permission_policy', { authoritativeOnly: true }), /OAuth authority rejected the stored value/);
  } finally {
    for (const [key, value] of before) if (value === undefined) delete process.env[key]; else process.env[key] = value;
    await new Promise(resolve => server.close(resolve));
  }
});
