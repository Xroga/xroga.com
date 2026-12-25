import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test } from 'node:test';
import express from 'express';
import { SignJWT } from 'jose';
import { authMiddleware } from '../middleware/auth.js';
import { MemoryLeaseStore } from '../workers/leaseStore.js';
import { MemoryBrowserRunStore } from '../workers/browserRunStore.js';
import { autoApprovesCall, createLocalBrowserRouter } from './localBrowser.js';
import type { ToolPermission } from '../services/integrations/pluginPermissionPolicy.js';

// The person's own setting for one tool (the app's Permissions tab, 572d30d83) must hold in the extension's routes too, not only in chat.
const owner = '00000000-0000-4000-8000-000000000021';

test('a tool\'s own setting: ask always asks, block never runs, allow runs without a card except money', () => {
  // With no setting the app's setting decides, as before.
  assert.equal(autoApprovesCall('change', 'NOTION_CREATE_PAGE', {}, 'full_access'), true);
  assert.equal(autoApprovesCall('change', 'NOTION_CREATE_PAGE', {}, 'always_ask'), false);
  // "Ask" and "block" never run on their own, whatever the app allows.
  for (const permission of ['ask', 'block'] as const) {
    assert.equal(autoApprovesCall('read', 'NOTION_FETCH_PAGE', {}, 'full_access', { permission, toolkit: 'notion' }), false, permission);
    assert.equal(autoApprovesCall('change', 'NOTION_CREATE_PAGE', {}, 'full_access', { permission, toolkit: 'notion' }), false, permission);
  }
  // "Allow" is "Never ask" for that tool alone: it runs even when the app asks, and even for a send.
  assert.equal(autoApprovesCall('change', 'NOTION_CREATE_PAGE', {}, 'always_ask', { permission: 'allow', toolkit: 'notion' }), true);
  assert.equal(autoApprovesCall('change', 'GMAIL_SEND_EMAIL', {}, 'always_ask', { permission: 'allow', toolkit: 'gmail' }), true);
  assert.equal(autoApprovesCall('read', 'NOTION_FETCH_PAGE', {}, 'always_ask', { permission: 'allow', toolkit: 'notion' }), true);
  // Money still asks: a money word in the action, or a payments app.
  assert.equal(autoApprovesCall('change', 'SHOPIFY_CREATE_ORDER', {}, 'full_access', { permission: 'allow', toolkit: 'shopify' }), false);
  assert.equal(autoApprovesCall('change', 'QUICKBOOKS_SEND_INVOICE', {}, 'full_access', { permission: 'allow', toolkit: 'quickbooks' }), false);
  assert.equal(autoApprovesCall('read', 'STRIPE_LIST_CUSTOMERS', {}, 'full_access', { permission: 'allow', toolkit: 'stripe' }), false);
  // Xroga's own paid steps and custom APIs keep their own rules.
  assert.equal(autoApprovesCall('change', 'XROGA_CREATE_SITE', {}, 'full_access', { permission: 'allow', toolkit: 'xroga' }), false);
  assert.equal(autoApprovesCall('change', 'CUSTOMAPI_X_CREATE_ITEM', {}, 'full_access', { permission: 'allow', toolkit: 'customapi_x' }), false);
  // The operator's switch still turns every automatic approval off.
  assert.equal(autoApprovesCall('change', 'NOTION_CREATE_PAGE', { XROGA_LOCAL_BROWSER_AUTO_APPROVE: 'off' }, 'full_access', { permission: 'allow', toolkit: 'notion' }), false);
});

test('plugin-act and plugin-read follow the tool\'s own setting; a blocked tool is refused before any approval exists', async t => {
  const env = {
    SUPABASE_URL: 'http://127.0.0.1:1', SUPABASE_JWT_SECRET: 'test-only-tool-permission-signing-secret',
    SUPABASE_SERVICE_ROLE_KEY: '', REQUIRE_REMOTE_AUTH_CHECK: '0', XROGA_LOCAL_BROWSER_ALLOWED_USER_IDS: owner,
  };
  const before = Object.fromEntries(Object.keys(env).map(key => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(() => {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const token = await new SignJWT({ role: 'authenticated' }).setProtectedHeader({ alg: 'HS256' }).setSubject(owner)
    .setAudience('authenticated').setIssuer(`${env.SUPABASE_URL}/auth/v1`).setExpirationTime('2m')
    .sign(new TextEncoder().encode(env.SUPABASE_JWT_SECRET));

  let setting: ToolPermission | undefined;
  const asked: Array<[string, string, string]> = [];
  const approvals: string[] = [];
  const executed: string[] = [];
  const cancelled: string[] = [];
  const app = express();
  app.use(express.json());
  app.use(authMiddleware);
  app.use((req: import('./localBrowserDevice.js').BrowserDeviceRequest, _res, next) => { req.revalidateBrowserDevice = async () => true; next(); });
  type Adapter = NonNullable<Parameters<typeof createLocalBrowserRouter>[2]>;
  const approval = () => { const id = randomUUID(); approvals.push(id); return id; };
  const adapter = {
    configured: () => true,
    discover: async () => ({ sessionId: 'read-session', toolkits: [{ toolkit: 'notion', connected: true, noAuth: false }],
      tools: [{ slug: 'NOTION_FETCH_PAGE', toolkit: 'notion', risk: 'read', description: 'Fetch a page', inputSchema: { type: 'object', properties: { page_id: { type: 'string' } }, required: ['page_id'] } }] }),
    prepare: async () => ({ needsConfirmation: true, confirmation: { id: approval(), summary: 'Fetch a page (notion)', approval: { accountReference: 'fixture-notion' }, argumentsPreview: '{}' } }),
    confirm: async (_context: unknown, _id: string, expected: { toolkit: string; toolSlug: string }) => {
      executed.push(expected.toolSlug);
      return { confirmation: { receipt: { id: randomUUID() } }, execution: { toolSlug: expected.toolSlug, resultText: 'done' } };
    },
    cancel: async (_user: string, id: string) => { cancelled.push(id); },
    discoverActions: async () => ({ sessionId: 'action-session', toolkits: [{ toolkit: 'wordpress', connected: true, noAuth: false }],
      tools: [{ slug: 'WORDPRESS_CREATE_DRAFT_POST', toolkit: 'wordpress', risk: 'write', description: 'Create a draft post', inputSchema: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] } }] }),
    prepareAction: async (input: { fixedSelection: { toolSlug: string; arguments: unknown } }) =>
      ({ status: 'ready', plan: { toolSlug: input.fixedSelection.toolSlug, toolkit: 'wordpress', risk: 'write', arguments: input.fixedSelection.arguments } }),
    createActionConfirmation: async () => ({ id: approval(), summary: 'Create a draft post (wordpress)', approval: { accountReference: 'fixture-wordpress' }, argumentsPreview: '{}' }),
    toolPermission: async (user: string, toolkit: string, slug: string) => { asked.push([user, toolkit, slug]); return setting; },
  } as unknown as Adapter;
  const store = { runs: new MemoryBrowserRunStore(), leases: new MemoryLeaseStore() };
  app.use(createLocalBrowserRouter(() => store, async () => { throw new Error('no model here'); }, adapter));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const send = (path: string, data: unknown) => fetch(`http://127.0.0.1:${address.port}${path}`, {
    method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify(data),
  });
  // A fresh run for each case, so one case's pending approval cannot affect the next.
  const run = async () => {
    const started = await send('/runs', { goal: 'Use my apps', startUrl: 'https://example.com' });
    assert.equal(started.status, 201);
    return `/runs/${(await started.json() as { runId: string }).runId}`;
  };
  const act = async () => {
    const base = await run();
    assert.equal((await send(`${base}/plugin-action-search`, { query: 'create a draft blog post' })).status, 200);
    return send(`${base}/plugin-act`, { slug: 'WORDPRESS_CREATE_DRAFT_POST', arguments: { title: 'Hello' }, request: 'Create the draft post' });
  };
  const read = async () => {
    const base = await run();
    assert.equal((await send(`${base}/plugin-search`, { query: 'read my notion page' })).status, 200);
    return send(`${base}/plugin-read`, { slug: 'NOTION_FETCH_PAGE', arguments: { page_id: 'p1' } });
  };
  try {
    for (const [name, call, slug] of [['plugin-act', act, 'WORDPRESS_CREATE_DRAFT_POST'], ['plugin-read', read, 'NOTION_FETCH_PAGE']] as const) {
      // block: refused before any approval record is made, and nothing runs.
      setting = 'block';
      approvals.length = 0; executed.length = 0; asked.length = 0;
      const blocked = await call();
      assert.equal(blocked.status, 403, name);
      assert.deepEqual(await blocked.json(), { error: 'BROWSER_POLICY_DENIED', reason: ['tool_blocked'] }, name);
      assert.deepEqual(approvals, [], name);
      assert.deepEqual(executed, [], name);
      assert.deepEqual(asked, [[owner, slug.startsWith('NOTION') ? 'notion' : 'wordpress', slug]], name);

      // ask: always a card, never run on its own.
      setting = 'ask';
      const carded = await call();
      assert.equal(carded.status, 200, name);
      assert.ok((await carded.json() as { approval?: unknown }).approval, name);
      assert.deepEqual(executed, [], name);

      // allow: runs without a card (the app's own setting here asks), with the same approval record and a receipt.
      setting = 'allow';
      approvals.length = 0;
      const allowed = await call();
      assert.equal(allowed.status, 200, name);
      const body = await allowed.json() as { receiptId?: string; approval?: unknown };
      assert.ok(body.receiptId && !body.approval, name);
      assert.equal(approvals.length, 1, name);
      assert.deepEqual(executed, [slug], name);

      // No setting: the app's setting decides, which asks in this fixture.
      setting = undefined;
      executed.length = 0;
      const unset = await call();
      assert.ok((await unset.json() as { approval?: unknown }).approval, name);
      assert.deepEqual(executed, [], name);
    }
    assert.deepEqual(cancelled, []);
  } finally {
    server.close();
  }
});
