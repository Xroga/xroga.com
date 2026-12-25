import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { loadProviderToken } from './oauthPkceStore.js';

// Seen live 2026-12-23: saved permission preferences (stored as plain text on purpose) were read through the legacy
// credential path, which production refuses, so every app behaved as "Always ask" whatever the user chose.
test('a saved plugin permission is read in production; a malformed one or a plain credential is not', async () => {
  const owner = '55555555-5555-4555-8555-555555555555';
  let row: Record<string, unknown> = {};
  const server = createServer((_req, res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify([row])); });
  const keys = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'NODE_ENV', 'XROGA_LEGACY_CREDENTIAL_MIGRATION'];
  const previous = new Map(keys.map(key => [key, process.env[key]]));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  try {
    process.env.SUPABASE_URL = `http://127.0.0.1:${address.port}`;
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'synthetic-loopback-only';
    process.env.NODE_ENV = 'production';
    delete process.env.XROGA_LEGACY_CREDENTIAL_MIGRATION;
    const provider = 'xroga_plugin_permission_policy__gmail';
    row = { user_id: owner, provider, access_token: 'full_access', refresh_token: null, credential_revision: null,
      metadata: { type: 'plugin_permission_policy', mode: 'full_access', scope: 'toolkit', toolkit: 'gmail', updated_at: '2026-12-23T10:04:12.863Z' } };
    assert.equal((await loadProviderToken(owner, provider, { authoritativeOnly: true }))?.metadata?.mode, 'full_access');

    row = { ...row, metadata: { ...(row.metadata as object), mode: 'always_ask' } }; // mode and stored value disagree
    await assert.rejects(loadProviderToken(owner, provider, { authoritativeOnly: true }));

    row = { user_id: owner, provider: 'xroga_plugin_permission_policy', access_token: 'no_ask', refresh_token: null, credential_revision: null,
      metadata: { type: 'plugin_permission_policy', mode: 'no_ask', scope: 'global' } };
    assert.equal((await loadProviderToken(owner, 'xroga_plugin_permission_policy', { authoritativeOnly: true }))?.access_token, 'no_ask');

    row = { user_id: owner, provider: 'supabase_oauth', access_token: 'plain-legacy-token', refresh_token: null, metadata: {} };
    await assert.rejects(loadProviderToken(owner, 'supabase_oauth'), /Legacy credential reads are disabled/);
  } finally {
    for (const [key, value] of previous) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
