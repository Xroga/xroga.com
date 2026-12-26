import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test, type TestContext } from 'node:test';
import { EgressDenied } from '../security/egress/egressPolicy.js';
import { sealRuntimeCredential } from '../services/integrations/credentialVaultRuntime.js';
import { deployManagedVercelPreview, deployToAllPlatforms } from '../services/integrations/githubDeploy.js';
import { waitForProcess } from '../synthesis/livePreview/coordinator.js';
import { deployVerifyTiming } from './deployVerify.js';
import { deployToNetlify, pollNetlifyDeploy } from './netlify.js';
import { pollTiming } from './pollUntil.js';
import { publishingProviderRequest } from './publishingProviderRequest.js';
import { deployStaticSiteWithToken, pollDeploymentReady, VercelReleaseUnresolved } from './vercel.js';

/** Time passes only when the code waits, so the waits themselves can be read. */
function clock(t: TestContext): number[] {
  const waits: number[] = [];
  let now = 0;
  t.mock.method(pollTiming, 'now', () => now);
  t.mock.method(pollTiming, 'sleep', async (ms: number) => { waits.push(ms); now += ms; });
  return waits;
}
type Reply = (url: URL, init?: RequestInit) => Response | Promise<Response>;
function provider(t: TestContext, reply: Reply): string[] {
  const calls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push(`${init?.method ?? 'GET'} ${url.pathname}`);
    return reply(url, init);
  });
  return calls;
}
function env(t: TestContext, name: string, value: string) {
  const old = process.env[name];
  process.env[name] = value;
  t.after(() => { if (old === undefined) delete process.env[name]; else process.env[name] = old; });
}
const site = [{ file: 'index.html', data: '<html></html>' }];
const publish = () => deployStaticSiteWithToken('owned', site, 'synthetic-token', { teamId: 'team_test' });
const poll = (max?: number) => pollDeploymentReady('dpl_1', 'https://own.vercel.app', 'synthetic-token', max, 'team_test');
const lost = () => { throw new TypeError('socket closed'); };

test('a lost reply is matched to the release it created, and nothing is published twice', async (t) => {
  for (const reply of [lost, () => new Response(null, { status: 502 }), () => new Response('<html>', { status: 200 })]) {
    clock(t);
    let mark = '', lists = 0;
    const calls = provider(t, (url, init) => {
      if (init?.method === 'POST') { mark = JSON.parse(String(init.body)).meta.xrogaRelease; return reply(); }
      assert.equal(url.searchParams.get('meta-xrogaRelease'), mark);
      assert.equal(url.searchParams.get('teamId'), 'team_test');
      lists += 1;
      const other = { uid: 'dpl_other', url: 'other.vercel.app', meta: { xrogaRelease: 'another' } };
      return Response.json({ deployments: lists < 3 ? [other] : [other, { uid: 'dpl_mine', url: 'mine.vercel.app', meta: { xrogaRelease: mark } }] });
    });
    assert.deepEqual(await publish(), { deployUrl: 'https://mine.vercel.app', deploymentId: 'dpl_mine' });
    assert.equal(calls.filter((call) => call.startsWith('POST')).length, 1);
    t.mock.restoreAll();
  }
});

test('no release after a lost reply is a plain failure; not being able to tell is not', async (t) => {
  clock(t);
  provider(t, (_url, init) => (init?.method === 'POST' ? lost() : Response.json({ deployments: [] })));
  await assert.rejects(publish(), (error: Error) => !(error instanceof VercelReleaseUnresolved) && /no release was created/.test(error.message));
  t.mock.restoreAll();
  for (const unclear of [lost, () => new Response('<html>', { status: 200 }), () => new Response(null, { status: 503 })]) {
    clock(t);
    provider(t, (_url, init) => (init?.method === 'POST' ? lost() : unclear()));
    await assert.rejects(publish(), VercelReleaseUnresolved);
    t.mock.restoreAll();
  }
  // Accepted but unreadable, and not listed yet: still not a reason to publish again.
  clock(t);
  provider(t, (_url, init) => (init?.method === 'POST' ? new Response('<html>', { status: 200 }) : Response.json({ deployments: [] })));
  await assert.rejects(publish(), VercelReleaseUnresolved);
});

test('a refusal is never treated as a lost reply', async (t) => {
  clock(t);
  const calls = provider(t, () => new Response(null, { status: 307, headers: { location: 'https://elsewhere.test/' } }));
  await assert.rejects(publish(), EgressDenied);
  assert.equal(calls.length, 1);
});

test('the release lookup cannot be used to list anything else', async (t) => {
  const calls = provider(t, () => Response.json({}));
  const mark = 'meta-xrogaRelease=11111111-1111-4111-8111-111111111111';
  for (const [path, method] of [['/v6/deployments', 'GET'], ['/v6/deployments?teamId=team_test', 'GET'], ['/v6/deployments?meta-xrogaRelease=x', 'GET'],
    [`/v6/deployments?${mark}&limit=100`, 'GET'], [`/v6/deployments?${mark}&${mark}`, 'GET'], [`/v6/deployments?${mark}`, 'DELETE'], [`/v2/user?${mark}`, 'GET']] as const) {
    await assert.rejects(publishingProviderRequest(`https://api.vercel.com${path}`, { method }), EgressDenied, path);
  }
  assert.equal(calls.length, 0);
});

test('a failed or cancelled build stops at once with the provider\'s reason, not an address', async (t) => {
  const waits = clock(t);
  let state: Record<string, unknown> = { readyState: 'ERROR', errorMessage: 'Command "npm run build" exited with 1' };
  provider(t, () => Response.json({ id: 'dpl_1', url: 'own.vercel.app', ...state }));
  await assert.rejects(poll(), /build failed: Command "npm run build" exited with 1/);
  state = { readyState: 'CANCELED' };
  await assert.rejects(poll(), /cancelled/);
  state = { readyState: 'ERROR', errorMessage: 'key sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789' };
  await assert.rejects(poll(), (error: Error) => !error.message.includes('sk-ant'));
  assert.deepEqual(waits, []);
});

test('a missed status answer is asked again, and a quick build is noticed quickly', async (t) => {
  const waits = clock(t);
  let asked = 0;
  provider(t, () => {
    asked += 1;
    if (asked === 1) return lost();
    if (asked === 2) return new Response(null, { status: 503 });
    if (asked === 3) return new Response('<html>', { status: 200 });
    return Response.json({ id: 'dpl_1', url: 'own.vercel.app', readyState: 'READY', alias: ['app.vercel.app'], aliasAssigned: 1 });
  });
  assert.equal(await poll(), 'https://app.vercel.app');
  assert.deepEqual(waits, [250, 500, 1_000]);
});

test('the public address is given only once it serves this release', async (t) => {
  clock(t);
  let asked = 0, assigns = true;
  provider(t, () => Response.json({ id: 'dpl_1', url: 'own.vercel.app', readyState: 'READY', alias: ['app.vercel.app'], aliasAssigned: assigns && (asked += 1) > 3 ? 1 : null }));
  assert.equal(await poll(), 'https://app.vercel.app');
  assert.equal(asked, 4);
  assigns = false;
  assert.equal(await poll(), 'https://own.vercel.app', 'this release\'s own address when the public one never moves');
});

test('a build that is still running keeps its address and is not published a second time', async (t) => {
  clock(t);
  env(t, 'VERCEL_API_KEY', 'platform-test-token');
  const calls = provider(t, (url, init) => {
    if (init?.method === 'PATCH') return Response.json({ ssoProtection: null });
    return Response.json({ id: 'dpl_1', url: 'own.vercel.app', readyState: 'BUILDING' });
  });
  const result = await deployManagedVercelPreview('owned', [{ path: 'index.html', content: '<html></html>' }]);
  assert.equal(result.deployUrl, 'https://own.vercel.app');
  assert.equal(result.deployVerified, false);
  assert.match(result.error ?? '', /still building/);
  assert.equal(calls.filter((call) => call.startsWith('POST')).length, 1);
});

test('a release in the person\'s own account that may exist is never followed by a managed one', async (t) => {
  env(t, 'NODE_ENV', 'test');
  env(t, 'SUPABASE_URL', 'http://127.0.0.1:55441');
  env(t, 'SUPABASE_SERVICE_ROLE_KEY', 'synthetic-only');
  env(t, 'VERCEL_API_KEY', 'platform-test-token');
  const owner = randomUUID(), revision = randomUUID(), saved = randomUUID();
  const envelope = await sealRuntimeCredential(owner, { provider: 'vercel', account: 'vercel', credentialType: 'oauth-token', recordId: 'vercel', revision, scope: 'oauth-connection' },
    JSON.stringify({ access_token: 'synthetic-user-token', refresh_token: 'synthetic-refresh' }));
  const files = [{ path: 'index.html', content: '<html></html>' }];
  const run = async (own: Reply, opts = {}) => {
    clock(t);
    t.mock.method(deployVerifyTiming, 'get', async () => ({ statusCode: 200, bytes: Buffer.from('<html></html>') }));
    const published: string[] = [];
    provider(t, (url, init) => {
      if (url.hostname !== 'api.vercel.com') {
        if (url.searchParams.get('provider') !== 'eq.vercel') return Response.json([]);
        return Response.json([{ user_id: owner, provider: 'vercel', provider_user_id: 'account', access_token: envelope, refresh_token: null, credential_revision: saved,
          metadata: { vault_revision: revision, vault_format: 'oauth-v1', expires_at: new Date(Date.now() + 3_600_000).toISOString() } }]);
      }
      const mine = new Headers(init?.headers).get('authorization') === 'Bearer synthetic-user-token';
      if (init?.method === 'POST' && url.pathname === '/v13/deployments') published.push(mine ? 'own' : 'managed');
      if (mine) return own(url, init);
      return Response.json({ ssoProtection: null, id: 'dpl_managed', url: 'managed.vercel.app', readyState: 'READY' });
    });
    const result = await deployToAllPlatforms('owned', files, owner, opts);
    t.mock.restoreAll();
    return { result, published };
  };
  const building: Reply = () => Response.json({ id: 'dpl_own', url: 'own.vercel.app', readyState: 'BUILDING' });
  const failed: Reply = () => Response.json({ id: 'dpl_own', url: 'own.vercel.app', readyState: 'ERROR', errorMessage: 'npm run build exited with 1' });

  const unknown = await run(lost);
  assert.deepEqual(unknown.published, ['own']);
  assert.equal(unknown.result.deployUrl, '');
  assert.match(unknown.result.deployError ?? '', /did not confirm whether the release was created/);

  const slow = await run(building);
  assert.deepEqual(slow.published, ['own']);
  assert.equal(slow.result.deployUrl, 'https://own.vercel.app');
  assert.equal(slow.result.deployVerified, false);

  const ownOnly = await run(failed, { managedFallback: false });
  assert.deepEqual(ownOnly.published, ['own']);
  assert.match(ownOnly.result.vercel?.error ?? '', /npm run build exited with 1/);

  // Nothing of theirs is live, so the managed copy is still offered as before.
  const replaced = await run(failed);
  assert.deepEqual(replaced.published, ['own', 'managed']);
  assert.equal(replaced.result.vercel?.authority, 'managed');
  assert.equal(replaced.result.deployVerified, true);
});

test('Netlify files go up side by side, an empty file included, and a failed deploy says why', async (t) => {
  clock(t);
  env(t, 'NETLIFY_ACCESS_TOKEN', 'synthetic-token');
  let open = 0, most = 0, statusReads = 0;
  const files = Array.from({ length: 10 }, (_, index) => ({ path: `f${index}.txt`, content: index ? `file ${index}` : '' }));
  const calls = provider(t, async (url, init) => {
    if (init?.method === 'PUT') {
      open += 1; most = Math.max(most, open);
      await new Promise((done) => setImmediate(done));
      open -= 1;
      return Response.json({});
    }
    if (url.pathname.endsWith('/sites')) return Response.json({ id: 'site_1', url: 'https://owned.netlify.app' });
    if (init?.method === 'POST') return Response.json({ id: 'dep_1', required: Object.values(JSON.parse(String(init.body)).files) });
    // One answer that cannot be read does not end the wait.
    if ((statusReads += 1) === 1) return new Response('<html>', { status: 200 });
    return Response.json({ id: 'dep_1', state: 'error', error_message: 'Invalid _redirects file' });
  });
  await deployToNetlify('owned', files);
  assert.equal(calls.filter((call) => call.startsWith('PUT')).length, 10);
  assert.equal(most, 8);
  await assert.rejects(pollNetlifyDeploy('dep_1', 'https://owned.netlify.app'), /Invalid _redirects file/);
});

test('a Netlify step whose reply was lost is sent again to the same site with the same files', async (t) => {
  clock(t);
  env(t, 'NETLIFY_ACCESS_TOKEN', 'synthetic-token');
  const seen = new Map<string, number>(), bodies = new Set<string>();
  const calls = provider(t, (url, init) => {
    const step = `${init?.method ?? 'GET'} ${url.pathname}`, time = (seen.get(step) ?? 0) + 1;
    seen.set(step, time);
    // The site was made before the reply was lost, so the repeat finds the name taken and looks it up.
    if (step === 'POST /api/v1/sites') return time === 1 ? lost() : new Response(null, { status: 422 });
    if (step === 'GET /api/v1/sites') return Response.json([{ id: 'site_2', name: 'other' }, { id: 'site_1', name: 'owned', url: 'https://owned.netlify.app' }]);
    if (step.startsWith('POST')) bodies.add(String(init?.body));
    if (time === 1) return new Response(null, { status: 502 });
    return step.startsWith('POST') ? Response.json({ id: 'dep_1', required: Object.values(JSON.parse(String(init?.body)).files) }) : Response.json({});
  });
  assert.equal((await deployToNetlify('owned', [{ path: 'index.html', content: 'hello' }])).deployId, 'dep_1');
  assert.equal(bodies.size, 1);
  assert.ok(calls.every((call) => !call.includes('site_2')));
  t.mock.restoreAll();
  clock(t);
  provider(t, lost);
  await assert.rejects(deployToNetlify('owned', [{ path: 'index.html', content: 'hello' }]), /did not answer/);
  t.mock.restoreAll();
  clock(t);
  const denied = provider(t, () => new Response(null, { status: 403 }));
  await assert.rejects(deployToNetlify('owned', [{ path: 'index.html', content: 'hello' }]));
  assert.equal(denied.length, 1);
});

test('a preview is noticed soon after it starts, gets time when slow, and is given up when nothing listens', async (t) => {
  const plan = { process: { probeCommand: 'node', probeArgs: [] } } as unknown as Parameters<typeof waitForProcess>[0]['plan'];
  const wait = (probeProcess: () => Promise<boolean | null>) => waitForProcess({ sessionId: 's', processId: 'p', plan,
    runtime: { probeProcess, exec: async () => { throw new Error('not used'); } } as unknown as Parameters<typeof waitForProcess>[0]['runtime'] });
  let waits = clock(t);
  let asked = 0;
  assert.equal(await wait(async () => (asked += 1) > 2), true);
  assert.deepEqual(waits, [100, 200]);
  t.mock.restoreAll();
  waits = clock(t);
  assert.equal(await wait(async () => false), false);
  const total = waits.reduce((sum, ms) => sum + ms, 0);
  assert.ok(total >= 30_000 && total < 32_000, `${total}`);
  t.mock.restoreAll();
  waits = clock(t);
  asked = 0;
  // Accepts the connection but needs five seconds a time while it compiles.
  assert.equal(await wait(async () => { await pollTiming.sleep(5_000); return (asked += 1) > 15; }), true);
  await assert.rejects(wait(async () => { throw new Error('AUTHORITY_DENIED'); }), /AUTHORITY_DENIED/);
});
