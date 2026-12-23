import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { createTenantContext } from '../../security/tenantContext.js';
import { sealRuntimeCredential } from './credentialVaultRuntime.js';
import { readRepositorySnapshot } from './githubDeploy.js';

test('a repository is read once, named files always, and what is left out is named', async (t) => {
  const keys = ['NODE_ENV', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'], old = keys.map((key) => process.env[key]);
  Object.assign(process.env, { NODE_ENV: 'test', SUPABASE_URL: 'http://127.0.0.1:55439', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-only' });
  t.after(() => keys.forEach((key, i) => { if (old[i] === undefined) delete process.env[key]; else process.env[key] = old[i]; }));
  const repo = 'owned/repository', owners = [randomUUID(), randomUUID()], revision = randomUUID();
  const envelopes = new Map<string, string>(await Promise.all(owners.map(async (owner) => [owner, await sealRuntimeCredential(owner, { provider: 'github', account: 'github', credentialType: 'oauth-token', recordId: 'github', revision, scope: 'github-connection' }, 'synthetic-read-only-token')] as const)));
  const sha = (n: number) => String(n).padStart(40, '0');
  const tree = [['a.ts', 1, 10], ['src/b.ts', 2, 10], ['deep/er/c.ts', 3, 10], ['logo.png', 4, 10], ['node_modules/x/i.js', 5, 10], ['big.ts', 6, 9_000_000], ['bad.ts', 7, 10], ['empty.ts', 8, 0]] as Array<[string, number, number]>;
  let blobs: string[] = [], busy = 0, most = 0, revoked = false;
  t.mock.method(globalThis, 'fetch', async (input: Parameters<typeof fetch>[0]) => {
    const url = new URL(String(input));
    if (url.origin === 'https://api.github.com') {
      if (url.pathname.endsWith('/branches/main')) return Response.json({ commit: { commit: { tree: { sha: sha(99) } } } });
      if (url.pathname.includes('/git/trees/')) return Response.json({ truncated: false, tree: tree.map(([path, n, size]) => ({ path, type: 'blob', sha: sha(n), size })) });
      const id = Number(url.pathname.split('/').at(-1));
      blobs.push(String(id));
      busy++; most = Math.max(most, busy);
      await new Promise((done) => setTimeout(done, 5));
      busy--;
      return id === 7 ? new Response('{}', { status: 500 }) : Response.json({ encoding: 'base64', content: id === 8 ? '' : Buffer.from('file ' + id).toString('base64') });
    }
    const owner = url.searchParams.get('user_id')!.slice(3);
    if (url.pathname === '/rest/v1/github_integrations') return Response.json({ user_id: owner, access_token: envelopes.get(owner), repo_strategy: 'auto', default_repo: repo });
    return Response.json({ user_id: owner, provider: 'github', access_token: envelopes.get(owner), credential_revision: revision, metadata: { vault_format: 'github-oauth-v1', vault_revision: revision, revoked } });
  });
  const read = (owner: string, wanted: Parameters<typeof readRepositorySnapshot>[4]) => readRepositorySnapshot(owner, repo, 'main', createTenantContext({ userId: owner, via: 'local_jwt' }), wanted);
  const names = (found: { files: Array<{ path: string }> }) => found.files.map((file) => file.path).sort();

  const first = await read(owners[0]!, { files: 50, bytes: 1_000 });
  assert.deepEqual(names(first), ['a.ts', 'deep/er/c.ts', 'empty.ts', 'src/b.ts']);
  assert.deepEqual(first.unread.sort(), ['bad.ts', 'big.ts'], 'a file that failed and one that is too large are both named');
  assert.ok(most > 1, 'files are read side by side');

  blobs = [];
  await read(owners[0]!, { files: 50, bytes: 1_000 });
  assert.deepEqual(blobs, ['7'], 'only what failed before is asked for again');

  blobs = [];
  await read(owners[1]!, { files: 50, bytes: 1_000 });
  assert.ok(blobs.length >= 4, 'nothing held for one account is given to another');

  const named = await read(owners[0]!, { files: 1, bytes: 1_000, first: ['deep/er/c.ts'] });
  assert.deepEqual(names(named), ['deep/er/c.ts']);
  assert.ok(named.unread.includes('a.ts'));

  revoked = true;
  await assert.rejects(read(owners[0]!, { files: 50, bytes: 1_000 }), 'held files do not outlive the connection');
});
