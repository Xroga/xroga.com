import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:http';
import { createTenantContext } from '../../security/tenantContext.js';
import {
  getUserPluginPermissionMode,
  getUserToolPermission,
  getUserToolPermissions,
  setUserPluginPermissionMode,
  setUserToolPermission,
} from './pluginPermissionPolicy.js';

// One app's own tool settings (the Permissions tab), stored on the app's permission record through a loopback database.
test('tool settings are saved, kept when the app setting changes, and never freeze the app to the account setting', async () => {
  const owner = '66666666-6666-4666-8666-666666666666';
  const rows = new Map<string, Record<string, unknown>>();
  let failReads = false;
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const provider = (url.searchParams.get('provider') ?? '').replace(/^eq\./, '');
    const object = String(req.headers.accept ?? '').includes('vnd.pgrst.object');
    const send = (body: unknown, status = 200) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    if (req.method === 'GET') {
      if (failReads) return send({ message: 'unavailable' }, 500);
      const row = rows.get(provider);
      return send(object ? (row ?? null) : (row ? [row] : []));
    }
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      const parsed = JSON.parse(body) as Record<string, unknown> | Array<Record<string, unknown>>;
      const row: Record<string, unknown> = { credential_revision: null, provider_user_id: null, ...(Array.isArray(parsed) ? parsed[0]! : parsed) };
      rows.set(String(row.provider), row);
      send(object ? row : [row], 201);
    });
  });
  const keys = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'NODE_ENV'];
  const previous = new Map(keys.map(key => [key, process.env[key]]));
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  try {
    process.env.SUPABASE_URL = `http://127.0.0.1:${address.port}`;
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'synthetic-loopback-only';
    process.env.NODE_ENV = 'production';
    const context = createTenantContext({ userId: owner, via: 'remote_getuser' });

    await setUserPluginPermissionMode(context, 'low_risk');
    assert.deepEqual(await setUserToolPermission(context, 'supabase', ['supabase_delete_branch', 'SUPABASE_LIST_TABLES'], 'block'),
      { SUPABASE_DELETE_BRANCH: 'block', SUPABASE_LIST_TABLES: 'block' });
    assert.deepEqual(await setUserToolPermission(context, 'supabase', ['SUPABASE_LIST_TABLES'], 'allow'),
      { SUPABASE_DELETE_BRANCH: 'block', SUPABASE_LIST_TABLES: 'allow' });
    assert.equal(await getUserToolPermission(owner, 'supabase', 'SUPABASE_DELETE_BRANCH'), 'block');
    assert.equal(await getUserToolPermission(owner, 'supabase', 'SUPABASE_GET_PROJECT'), undefined);

    // The app had no setting of its own, so it still follows the account's setting, also after that changes.
    assert.equal(await getUserPluginPermissionMode(owner, 'supabase'), 'low_risk');
    await setUserPluginPermissionMode(context, 'always_ask');
    assert.equal(await getUserPluginPermissionMode(owner, 'supabase'), 'always_ask');

    // Choosing a setting for the app keeps its tool settings.
    await setUserPluginPermissionMode(context, 'read_only', 'supabase');
    assert.equal(await getUserPluginPermissionMode(owner, 'supabase'), 'read_only');
    assert.deepEqual(await getUserToolPermissions(owner, 'supabase'), { SUPABASE_DELETE_BRANCH: 'block', SUPABASE_LIST_TABLES: 'allow' });

    // Clearing a tool sends it back to the app's setting.
    assert.deepEqual(await setUserToolPermission(context, 'supabase', ['SUPABASE_LIST_TABLES'], null), { SUPABASE_DELETE_BRANCH: 'block' });

    // Bad names and settings are refused; another person's settings are not read.
    await assert.rejects(setUserToolPermission(context, 'supabase', ['../x'], 'allow'), /Unsupported tool/);
    await assert.rejects(setUserToolPermission(context, 'supabase', ['SUPABASE_X'], 'yes' as never), /Unsupported tool permission/);
    await assert.rejects(setUserToolPermission({ userId: owner } as never, 'supabase', ['SUPABASE_X'], 'allow'));

    // When the record cannot be read, a tool is treated as "ask", never "allow", and nothing is saved.
    failReads = true;
    assert.equal(await getUserToolPermission(owner, 'supabase', 'SUPABASE_LIST_TABLES'), 'ask');
    await assert.rejects(setUserToolPermission(context, 'supabase', ['SUPABASE_LIST_TABLES'], 'allow'), /unavailable/);
  } finally {
    for (const [key, value] of previous) { if (value === undefined) delete process.env[key]; else process.env[key] = value; }
    await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  }
});
