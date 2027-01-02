// Fixtures only. No network beyond this process and no real account.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { test, mock } from 'node:test';
import express from 'express';
import { createTenantContext } from '../security/tenantContext.js';
import { adminAllowlist, decideConsoleAccess, verifiedTokenAssurance } from '../admin/access.js';
import { configuredTargets, langfuseRequest, posthogRequest, runExport, type ExportRow, type ExportStore } from '../admin/export.js';
import { buildInsights } from '../admin/insights.js';

const ADMIN = '00000000-0000-4000-8000-000000000001';
const account = { email: 'hello@xroga.com', email_confirmed_at: '2026-01-01T00:00:00Z' };
const state = { user: account as Record<string, unknown>, role: 'owner', auditFails: false, audit: [] as Array<Record<string, unknown>>, calls: [] as string[] };

const table = (name: string) => ({
  select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role: state.role }, error: null }) }) }),
  insert: async (row: Record<string, unknown>) => {
    if (name === 'admin_audit_logs') { if (state.auditFails) return { error: { code: 'x' } }; state.audit.push(row); }
    return { error: null };
  },
});
mock.module('../security/serviceRoleGuard.js', { namedExports: { getGlobalSupabaseAdmin: () => ({
  auth: { admin: { getUserById: async () => ({ data: { user: state.user }, error: null }) } },
  from: table,
  rpc: async (name: string) => { state.calls.push(name); return { data: { name, rows: [] }, error: null }; },
}) } });
const { default: router, dateRange, hideSecrets, parseMessage } = await import('./adminInsights.js');

const token = (claims: Record<string, unknown>) => `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.y`;

async function serve(options: { signedIn?: boolean; aal?: string; userId?: string } = {}) {
  const app = express();
  app.use(express.json());
  app.use((req: any, _res, next) => {
    const userId = options.userId ?? ADMIN;
    if (options.signedIn !== false) {
      req.userId = userId; req.tenantContext = createTenantContext({ userId, via: 'local_jwt' });
      req.accessToken = token({ sub: userId, aal: options.aal ?? 'aal2' });
    }
    next();
  });
  app.use(router);
  const server = createServer(app);
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  return { get: (path: string, init?: RequestInit) => fetch(base + path, init), close: () => new Promise((done) => server.close(done)) };
}

test('the allowlist always holds the founder and only adds what the server is configured with', () => {
  assert.deepEqual(adminAllowlist({}), ['hello@xroga.com']);
  assert.deepEqual(adminAllowlist({ XROGA_ADMIN_EMAILS: ' Second@Xroga.com , ' }), ['hello@xroga.com', 'second@xroga.com']);
});

test('every founder condition is required', () => {
  const ok = { email: 'Hello@xroga.com', emailConfirmedAt: '2026-01-01', role: 'owner', aal: 'aal2' };
  const decide = (patch: Record<string, unknown>) => decideConsoleAccess({ ...ok, ...patch }, adminAllowlist({}));
  assert.deepEqual(decide({}), { allowed: true });
  for (const [patch, reason] of [[{ email: 'hello@xroga.com.evil.test' }, 'identity'], [{ emailConfirmedAt: null }, 'identity'],
    [{ bannedUntil: '2999-01-01' }, 'identity'], [{ role: 'member' }, 'role'], [{ aal: 'aal1' }, 'assurance']] as const) {
    assert.deepEqual(decide(patch), { allowed: false, reason });
  }
});

test('assurance is read only from this person’s own token', () => {
  assert.equal(verifiedTokenAssurance(token({ sub: ADMIN, aal: 'aal2' }), ADMIN), 'aal2');
  assert.equal(verifiedTokenAssurance(token({ sub: 'someone-else', aal: 'aal2' }), ADMIN), null);
  assert.equal(verifiedTokenAssurance('garbage', ADMIN), null);
  assert.equal(verifiedTokenAssurance(undefined, ADMIN), null);
});

test('no route answers without a signed-in, verified founder', async () => {
  const paths = ['/me', '/overview', '/users', `/users/${ADMIN}`, '/activity', '/ai', '/features', '/retention', '/plugins', '/automations', '/prompts', '/health', '/insights', '/audit', '/settings'];
  const cases: Array<[Parameters<typeof serve>[0], () => void, number]> = [
    [{ signedIn: false }, () => {}, 401],
    [{ aal: 'aal1' }, () => {}, 403],
    [{}, () => { state.role = 'member'; }, 403],
    [{}, () => { state.user = { ...account, email: 'normal@example.test' }; }, 403],
  ];
  state.audit = []; state.calls = [];
  for (const [options, arrange, expected] of cases) {
    state.role = 'owner'; state.user = account; arrange();
    const server = await serve(options);
    for (const path of paths) assert.equal((await server.get(path)).status, expected, `${path} ${JSON.stringify(options)}`);
    for (const path of ['/costs', '/export']) assert.equal((await server.get(path, { method: 'POST' })).status, expected);
    await server.close();
  }
  assert.deepEqual(state.calls, [], 'no data was read for a refused request');
  assert.deepEqual(state.audit, []);
  state.role = 'owner'; state.user = account;
});

test('an email or id in the request body cannot grant access', async () => {
  state.user = { ...account, email: 'normal@example.test' };
  const server = await serve();
  const response = await server.get('/costs?email=hello@xroga.com', { method: 'POST', headers: { 'content-type': 'application/json', 'x-user-email': 'hello@xroga.com' }, body: JSON.stringify({ email: 'hello@xroga.com', role: 'owner' }) });
  assert.equal(response.status, 403);
  await server.close(); state.user = account;
});

test('founder reads data, each read is audited, and answers are never cached by the browser', async () => {
  state.audit = [];
  const server = await serve();
  const response = await server.get('/overview?from=2026-12-01&to=2026-12-31');
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.match(response.headers.get('x-robots-tag')!, /noindex/);
  assert.equal((await server.get(`/users/${ADMIN}`)).status, 200);
  assert.deepEqual(state.audit.map((row) => [row.action, row.actor_id, row.target_user_id]), [['overview', ADMIN, null], ['user_detail', ADMIN, ADMIN]]);
  await server.close();
});

test('if the audit record cannot be written, no data is returned', async () => {
  const server = await serve();
  state.auditFails = true; state.calls = [];
  assert.equal((await server.get('/users')).status, 503);
  assert.deepEqual(state.calls, []);
  state.auditFails = false;
  await server.close();
});

test('bad input is refused before any query', async () => {
  const server = await serve();
  state.calls = [];
  for (const path of ['/overview?from=2026-13-01', '/overview?from=2020-01-01&to=2026-01-01', '/users?filter=evil', '/users?limit=-1', '/users/not-a-uuid', '/activity?before=nonsense']) {
    assert.equal((await server.get(path)).status, 400, path);
  }
  const invoice = { provider: 'azure', periodStart: '2026-12-01', periodEnd: '2026-12-31', amountUsd: 10, reference: 'INV-1' };
  for (const patch of [{ provider: 'nope' }, { amountUsd: -1 }, { amountUsd: '10' }, { periodEnd: '2026-11-01' }, { reference: ' ' }]) {
    const response = await server.get('/costs', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...invoice, ...patch }) });
    assert.equal(response.status, 400, JSON.stringify(patch));
  }
  assert.deepEqual(state.calls, []);
  await server.close();
});

test('requests are rate limited per person', async () => {
  const server = await serve({ userId: '00000000-0000-4000-8000-000000000099' });
  const statuses: number[] = [];
  for (let i = 0; i < 125; i += 1) statuses.push((await server.get('/me')).status);
  assert.equal(statuses.filter((status) => status === 429).length, 5);
  await server.close();
});

test('date ranges include both days and never reach into the future', () => {
  const now = new Date('2027-01-01T10:00:30Z');
  assert.deepEqual(dateRange({}, now), { p_from: '2026-12-03T00:00:00.000Z', p_to: '2027-01-01T10:01:00.000Z' });
  assert.deepEqual(dateRange({ from: '2026-12-01', to: '2026-12-01' }, now), { p_from: '2026-12-01T00:00:00.000Z', p_to: '2026-12-02T00:00:00.000Z' });
});

const row: ExportRow = { id: '11111111-2222-4333-8444-555555555555', userId: ADMIN, at: '2026-12-31T00:00:00Z', route: 'deepseek_v4_1_flash_1017',
  feature: 'ai', status: 'success', errorCategory: null, inputTokens: 100, outputTokens: 20, costUsd: 0.0001, durationMs: 1500 };
const env = { ADMIN_POSTHOG_PROJECT_KEY: 'phc_test', ADMIN_LANGFUSE_PUBLIC_KEY: 'pk_test', ADMIN_LANGFUSE_SECRET_KEY: 'sk_test' } as NodeJS.ProcessEnv;

test('export is off without keys and sends ids and counts only', () => {
  assert.deepEqual(configuredTargets({}), []);
  const posthog = posthogRequest([row], env), langfuse = langfuseRequest([row], env);
  assert.equal(posthog.url, 'https://us.i.posthog.com/batch/');
  assert.equal(posthog.body.batch[0]!.distinct_id, ADMIN);
  assert.equal(langfuse.url, 'https://cloud.langfuse.com/api/public/otel/v1/traces');
  assert.doesNotMatch(JSON.stringify([posthog.body, langfuse.body]), /@|prompt|answer/i);
  assert.throws(() => posthogRequest([row], { ...env, ADMIN_POSTHOG_HOST: 'http://evil.example.test' }), /https/);
});

test('the export cursor moves only after the receiver accepts', async () => {
  const moved: string[] = [];
  let served = false;
  const store: ExportStore = { cursor: async () => ({ at: '1970-01-01', id: '0' }), batch: async () => (served ? [] : [row]),
    advance: async (_target, to) => { moved.push(to.id); served = true; } };
  const refused = await runExport('posthog', store, env, (async () => new Response('', { status: 500 })) as typeof fetch);
  assert.deepEqual([refused.sent, refused.more, moved.length], [0, true, 0]);
  const accepted = await runExport('posthog', store, env, (async () => new Response('{}', { status: 200 })) as typeof fetch);
  assert.deepEqual([accepted.sent, accepted.more, moved], [1, false, [row.id]]);
});

test('insights come only from counts above a minimum, with confidence from sample size', () => {
  const feature = { feature: 'agent_runs', users: 37, operations: 290, succeeded: 23, failed: 230, cancelled: 37, needsInput: 0,
    everUsers: 37, repeatUsers: 10, maturedUsers: 30, usedOnceUsers: 5, returningUsers: 9, adoptionPercent: 30 };
  const found = buildInsights([feature], [{ step: 'Signed up', users: 100 }, { step: 'Made an AI request', users: 60 }], []);
  assert.deepEqual(found.map((i) => i.finding), ['agent runs fails often', 'Drop between "Signed up" and "Made an AI request"']);
  assert.match(found[0]!.metrics, /230 of 253/);
  assert.equal(found[0]!.confidence, 'high');
  assert.deepEqual(buildInsights([{ ...feature, failed: 0, cancelled: 0 }], [], []), []);
});

test('a message needs an explicit audience: an empty or missing list never means everyone', () => {
  const base = { id: '11111111-1111-4111-8111-111111111111', title: ' Hi ', message: ' Body ' };
  const user = '22222222-2222-4222-8222-222222222222';
  assert.deepEqual(parseMessage({ ...base, to: 'all' }), { p_id: base.id, p_users: null, p_title: 'Hi', p_body: 'Body', p_link: null });
  assert.deepEqual(parseMessage({ ...base, to: [user, user], link: '/workspace' }).p_users, [user]);
  for (const to of [undefined, null, [], 'everyone', ['x'], [user, 7]]) assert.throws(() => parseMessage({ ...base, to }), /Choose who/);
  for (const link of ['https://evil.example', '//evil.example', '/\\evil', 'workspace', '/a b']) assert.throws(() => parseMessage({ ...base, to: 'all', link }), /link/);
  assert.throws(() => parseMessage({ ...base, to: 'all', title: ' ' }), /title/);
  assert.throws(() => parseMessage({ ...base, to: 'all', message: 'x'.repeat(2001) }), /message/);
});

test('credential shapes and card numbers are hidden from prompt text', () => {
  const shown = hideSecrets('my password: hunter2secret card 4111 1111 1111 1111 token ghp_abcdefghijklmnopqrstuvwxyz123456 and hello');
  for (const secret of ['hunter2secret', '4111 1111', 'ghp_abcdefghij']) assert.ok(!shown.includes(secret), secret);
  assert.ok(shown.includes('and hello'));
});
