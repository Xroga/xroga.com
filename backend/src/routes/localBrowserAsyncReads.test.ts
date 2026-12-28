import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import express from 'express';
import { SignJWT } from 'jose';
import { authMiddleware } from '../middleware/auth.js';
import { MemoryLeaseStore } from '../workers/leaseStore.js';
import { MemoryBrowserRunStore } from '../workers/browserRunStore.js';
import { MemoryOperationStore } from '../browserOps/operationStore.js';
import { createLocalBrowserRouter } from './localBrowser.js';

const owner = '00000000-0000-4000-8000-000000000001';
const other = '00000000-0000-4000-8000-000000000002';

test('connected-app reads are accepted at once, overlap inside one run, replay, and stay private', async t => {
  const env = { SUPABASE_URL: 'http://127.0.0.1:1', SUPABASE_JWT_SECRET: 'test-only-local-browser-signing-secret', SUPABASE_SERVICE_ROLE_KEY: '',
    REQUIRE_REMOTE_AUTH_CHECK: '0', XROGA_LOCAL_BROWSER_ALLOWED_USER_IDS: `${owner},${other}`, XROGA_LOCAL_BROWSER_VISION_PROBE: '', ZURELAY_DEEPSEEK_VISION_VERIFIED: '' };
  const before = Object.fromEntries(Object.keys(env).map(k => [k, process.env[k]]));
  Object.assign(process.env, env);
  t.after(() => { for (const [k, v] of Object.entries(before)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  const tokenFor = (u: string) => new SignJWT({ role: 'authenticated' }).setProtectedHeader({ alg: 'HS256' }).setSubject(u).setAudience('authenticated')
    .setIssuer(`${env.SUPABASE_URL}/auth/v1`).setExpirationTime('2m').sign(new TextEncoder().encode(env.SUPABASE_JWT_SECRET));
  const [ownerToken, otherToken] = await Promise.all([tokenFor(owner), tokenFor(other)]);
  const runs = new MemoryBrowserRunStore(); const leases = new MemoryLeaseStore(); const ops = new MemoryOperationStore();

  // Both reads must be inside confirm() at the same moment before either is released: serialization would deadlock this test.
  let inside = 0, maxInside = 0, release!: () => void; const gate = new Promise<void>(r => (release = r)); let confirms = 0;
  let prepared = 0;
  const app = express(); app.use(express.json()); app.use(authMiddleware);
  app.use((req: import('./localBrowserDevice.js').BrowserDeviceRequest, _res, next) => { req.revalidateBrowserDevice = async () => true; next(); });
  app.use(createLocalBrowserRouter(() => ({ runs, leases, ops, permissionMode: async () => 'low_risk' as const }), async () => { throw new Error('no model here'); }, {
    configured: () => true,
    toolPermission: async () => undefined,
    discover: async () => ({ sessionId: 'sess', toolkits: [{ toolkit: 'googlesheets', connected: true, noAuth: false }],
      tools: [{ slug: 'GOOGLESHEETS_LIST_ROWS', toolkit: 'googlesheets', risk: 'read', inputSchema: { type: 'object' } }] }) as never,
    prepare: async () => { prepared++; return { needsConfirmation: true, confirmation: { id: `00000000-0000-4000-8000-00000000010${prepared}`, summary: 's', approval: { accountReference: 'a' } } } as never; },
    confirm: async () => { confirms++; inside++; maxInside = Math.max(maxInside, inside); await gate; inside--;
      return { confirmation: { receipt: { id: '00000000-0000-4000-8000-000000000099' } }, execution: { toolSlug: 'GOOGLESHEETS_LIST_ROWS', resultText: 'x'.repeat(200_000) } } as never; },
    cancel: async () => undefined,
  } as never));
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  const send = (path: string, method = 'GET', data?: unknown, token = ownerToken) => fetch(`http://127.0.0.1:${address.port}${path}`, {
    method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: data === undefined ? undefined : JSON.stringify(data) });
  try {
    const { runId } = await (await send('/runs', 'POST', { goal: 'Read two sheets', startUrl: 'https://example.com' })).json() as { runId: string };
    const path = `/runs/${runId}`;
    assert.equal((await send(`${path}/plugin-search`, 'POST', { query: 'list rows' })).status, 200);

    const t0 = Date.now();
    const [a, b] = await Promise.all([1, 2].map(i => send(`${path}/plugin-read-async`, 'POST', { slug: 'GOOGLESHEETS_LIST_ROWS', arguments: { sheet: i }, requestId: `call_${i}` })));
    assert.equal(a.status, 202); assert.equal(b.status, 202);
    assert.ok(Date.now() - t0 < 2000, 'accepting must not wait for the read');
    const opA = await a.json() as { operationId: string }; const opB = await b.json() as { operationId: string };
    assert.notEqual(opA.operationId, opB.operationId);

    // the same logical request again is the same operation, not a second read
    const again = await send(`${path}/plugin-read-async`, 'POST', { slug: 'GOOGLESHEETS_LIST_ROWS', arguments: { sheet: 1 }, requestId: 'call_1' });
    assert.equal(((await again.json()) as { operationId: string }).operationId, opA.operationId);

    for (let i = 0; i < 100 && maxInside < 2; i++) await new Promise(r => setTimeout(r, 10));
    assert.equal(maxInside, 2, 'both reads of one run must be executing at the same time');
    let mid = await (await send(`${path}/operations/${opA.operationId}`)).json() as { status: string };
    assert.equal(mid.status, 'running');

    release();
    let done: { status: string; output?: { result: string } } = { status: '' };
    for (let i = 0; i < 100 && done.status !== 'succeeded'; i++) { await new Promise(r => setTimeout(r, 10)); done = await (await send(`${path}/operations/${opA.operationId}`)).json() as typeof done; }
    assert.equal(done.status, 'succeeded');
    assert.equal(done.output!.result.length, 200_000, 'a result larger than the old 96,000-byte limit is returned whole');
    assert.equal(confirms, 2, 'the duplicate request did not read again');

    const events = await (await send(`${path}/events?after=0`)).json() as { events: Array<{ seq: number; to: string }> };
    assert.ok(events.events.some(e => e.to === 'succeeded'));
    const later = await (await send(`${path}/events?after=${events.events.at(-1)!.seq}`)).json() as { events: unknown[] };
    assert.deepEqual(later.events, []);

    // another account sees nothing
    assert.equal((await send(`${path}/operations/${opA.operationId}`, 'GET', undefined, otherToken)).status, 404);
    assert.deepEqual(((await (await send(`${path}/events?after=0`, 'GET', undefined, otherToken)).json()) as { events: unknown[] }).events ?? [], []);
  } finally { server.close(); }
});

test('a forged or undiscovered read never reaches the connected app', async t => {
  const env = { SUPABASE_URL: 'http://127.0.0.1:1', SUPABASE_JWT_SECRET: 'test-only-local-browser-signing-secret', SUPABASE_SERVICE_ROLE_KEY: '',
    REQUIRE_REMOTE_AUTH_CHECK: '0', XROGA_LOCAL_BROWSER_ALLOWED_USER_IDS: owner, XROGA_LOCAL_BROWSER_VISION_PROBE: '', ZURELAY_DEEPSEEK_VISION_VERIFIED: '' };
  const before = Object.fromEntries(Object.keys(env).map(k => [k, process.env[k]]));
  Object.assign(process.env, env);
  t.after(() => { for (const [k, v] of Object.entries(before)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  const token = await new SignJWT({ role: 'authenticated' }).setProtectedHeader({ alg: 'HS256' }).setSubject(owner).setAudience('authenticated')
    .setIssuer(`${env.SUPABASE_URL}/auth/v1`).setExpirationTime('2m').sign(new TextEncoder().encode(env.SUPABASE_JWT_SECRET));
  const runs = new MemoryBrowserRunStore(); const leases = new MemoryLeaseStore(); const ops = new MemoryOperationStore();
  let prepares = 0, confirms = 0;
  const app = express(); app.use(express.json()); app.use(authMiddleware);
  app.use((req: import('./localBrowserDevice.js').BrowserDeviceRequest, _res, next) => { req.revalidateBrowserDevice = async () => true; next(); });
  app.use(createLocalBrowserRouter(() => ({ runs, leases, ops, permissionMode: async () => 'low_risk' as const }), async () => { throw new Error('no model here'); }, {
    configured: () => true,
    toolPermission: async () => undefined,
    discover: async () => ({ sessionId: 'sess', toolkits: [{ toolkit: 'googlesheets', connected: true, noAuth: false }],
      tools: [{ slug: 'GOOGLESHEETS_LIST_ROWS', toolkit: 'googlesheets', risk: 'read', inputSchema: { type: 'object' } }] }) as never,
    prepare: async () => { prepares++; return { needsConfirmation: true, confirmation: { id: '00000000-0000-4000-8000-000000000101', summary: 's', approval: { accountReference: 'a' } } } as never; },
    confirm: async () => { confirms++; return { confirmation: { receipt: { id: '00000000-0000-4000-8000-000000000099' } }, execution: { toolSlug: 'x', resultText: 'x' } } as never; },
    cancel: async () => undefined,
  } as never));
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  const send = (path: string, method = 'GET', data?: unknown) => fetch(`http://127.0.0.1:${address.port}${path}`, {
    method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: data === undefined ? undefined : JSON.stringify(data) });
  try {
    const { runId } = await (await send('/runs', 'POST', { goal: 'Read', startUrl: 'https://example.com' })).json() as { runId: string };
    const path = `/runs/${runId}`;
    // Not discovered yet: refused at the door.
    assert.equal((await send(`${path}/plugin-read-async`, 'POST', { slug: 'GOOGLESHEETS_DELETE_SHEET', arguments: {} })).status, 403);
    assert.equal((await send(`${path}/plugin-search`, 'POST', { query: 'list rows' })).status, 200);
    // A write tool name that was never discovered is refused even after a search.
    assert.equal((await send(`${path}/plugin-read-async`, 'POST', { slug: 'GOOGLESHEETS_DELETE_SHEET', arguments: {} })).status, 403);
    // A forged stored operation (as if the table were tampered with) is refused again at dispatch time.
    const forged = await ops.create({ ownerId: owner, runId, idempotencyKey: 'forged', kind: 'plugin-read', effect: 'authenticated_read', resourceKey: 'googlesheets:x',
      input: { sessionId: 'sess', query: 'list rows', slug: 'GOOGLESHEETS_DELETE_SHEET', toolkit: 'googlesheets', arguments: {} } });
    let status = ''; let failureClass = '';
    for (let i = 0; i < 100 && status !== 'failed'; i++) {
      const r = await (await send(`${path}/operations/${forged.operation.id}`)).json() as { status: string; failureClass?: string };
      status = r.status; failureClass = r.failureClass ?? ''; await new Promise(r2 => setTimeout(r2, 10));
    }
    assert.equal(status, 'failed'); assert.equal(failureClass, 'denied');
    assert.equal(prepares, 0, 'the forged operation never prepared a call'); assert.equal(confirms, 0, 'and never ran');
  } finally { server.close(); }
});

test('a background read honours the owner’s own setting for that tool, like the synchronous read', async t => {
  const env = { SUPABASE_URL: 'http://127.0.0.1:1', SUPABASE_JWT_SECRET: 'test-only-local-browser-signing-secret', SUPABASE_SERVICE_ROLE_KEY: '',
    REQUIRE_REMOTE_AUTH_CHECK: '0', XROGA_LOCAL_BROWSER_ALLOWED_USER_IDS: owner, XROGA_LOCAL_BROWSER_VISION_PROBE: '', ZURELAY_DEEPSEEK_VISION_VERIFIED: '' };
  const before = Object.fromEntries(Object.keys(env).map(k => [k, process.env[k]]));
  Object.assign(process.env, env);
  t.after(() => { for (const [k, v] of Object.entries(before)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  const token = await new SignJWT({ role: 'authenticated' }).setProtectedHeader({ alg: 'HS256' }).setSubject(owner).setAudience('authenticated')
    .setIssuer(`${env.SUPABASE_URL}/auth/v1`).setExpirationTime('2m').sign(new TextEncoder().encode(env.SUPABASE_JWT_SECRET));
  const runs = new MemoryBrowserRunStore(); const leases = new MemoryLeaseStore(); const ops = new MemoryOperationStore();
  let setting: 'ask' | 'block' | undefined; let confirms = 0, cancels = 0;
  const app = express(); app.use(express.json()); app.use(authMiddleware);
  app.use((req: import('./localBrowserDevice.js').BrowserDeviceRequest, _res, next) => { req.revalidateBrowserDevice = async () => true; next(); });
  app.use(createLocalBrowserRouter(() => ({ runs, leases, ops, permissionMode: async () => 'low_risk' as const }), async () => { throw new Error('no model here'); }, {
    configured: () => true,
    toolPermission: async () => setting,
    discover: async () => ({ sessionId: 'sess', toolkits: [{ toolkit: 'googlesheets', connected: true, noAuth: false }],
      tools: [{ slug: 'GOOGLESHEETS_LIST_ROWS', toolkit: 'googlesheets', risk: 'read', inputSchema: { type: 'object' } }] }) as never,
    prepare: async () => ({ needsConfirmation: true, confirmation: { id: '00000000-0000-4000-8000-000000000101', summary: 's', approval: { accountReference: 'a' } } }) as never,
    confirm: async () => { confirms++; return { confirmation: { receipt: { id: '00000000-0000-4000-8000-000000000099' } }, execution: { toolSlug: 'GOOGLESHEETS_LIST_ROWS', resultText: 'x' } } as never; },
    cancel: async () => { cancels++; },
  } as never));
  const server = app.listen(0, '127.0.0.1'); await once(server, 'listening');
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  const send = (path: string, method = 'GET', data?: unknown) => fetch(`http://127.0.0.1:${address.port}${path}`, {
    method, headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: data === undefined ? undefined : JSON.stringify(data) });
  try {
    const { runId } = await (await send('/runs', 'POST', { goal: 'Read', startUrl: 'https://example.com' })).json() as { runId: string };
    const path = `/runs/${runId}`;
    assert.equal((await send(`${path}/plugin-search`, 'POST', { query: 'list rows' })).status, 200);
    const read = (sheet: number) => send(`${path}/plugin-read-async`, 'POST', { slug: 'GOOGLESHEETS_LIST_ROWS', arguments: { sheet }, requestId: `call_${sheet}` });

    setting = 'block';
    assert.equal((await read(1)).status, 403, 'a tool the owner turned off is refused at the door');

    setting = 'ask';
    const { operationId } = await (await read(2)).json() as { operationId: string };
    let done = { status: '', failureClass: '' };
    for (let i = 0; i < 100 && done.status !== 'failed' && done.status !== 'succeeded'; i++) {
      await new Promise(r => setTimeout(r, 10));
      done = await (await send(`${path}/operations/${operationId}`)).json() as typeof done;
    }
    assert.equal(done.status, 'failed', 'a tool set to “Always ask” never runs without its card');
    assert.equal(done.failureClass, 'denied');
    assert.equal(confirms, 0, 'and the connected app was never called');
    assert.equal(cancels, 1, 'the unused approval was withdrawn');
  } finally { server.close(); }
});
