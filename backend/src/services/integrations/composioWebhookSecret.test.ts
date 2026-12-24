import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { composioWebhookSecret, forgetWebhookSecret, TRIGGER_EVENT, webhookAddress } from './composioWebhookSecret.js';

type Sent = { method: string; url: string; body?: Record<string, unknown> };
let items: Record<string, unknown>[] = [], sent: Sent[] = [], down = false;
globalThis.fetch = (async (url: string, init: RequestInit) => {
  const body = init.body ? JSON.parse(String(init.body)) as Record<string, unknown> : undefined;
  sent.push({ method: init.method!, url, body });
  if (down) return new Response('', { status: 500 });
  return Response.json(init.method === 'GET' ? { items } : { id: 'ws_1', ...body, secret: 'made' });
}) as typeof fetch;

const on = () => composioWebhookSecret({ register: true });

beforeEach(() => {
  forgetWebhookSecret(); items = []; sent = []; down = false;
  delete process.env.COMPOSIO_WEBHOOK_SECRET; delete process.env.XROGA_API_PUBLIC_URL;
  process.env.COMPOSIO_API_KEY = 'synthetic'; process.env.XROGA_DEPLOYMENT_ENVIRONMENT = 'production';
});

test('a key set by hand is used and nothing is asked', async () => {
  process.env.COMPOSIO_WEBHOOK_SECRET = 'by-hand';
  assert.equal(await composioWebhookSecret(), 'by-hand'); assert.equal(sent.length, 0);
});

test('the live server registers its address once and keeps the key', async () => {
  assert.deepEqual(await Promise.all([on(), on()]), ['made', 'made']);
  assert.equal(await composioWebhookSecret(), 'made');
  assert.deepEqual(sent.map((one) => one.method), ['GET', 'POST']);
  assert.deepEqual(sent[1]!.body, { webhook_url: webhookAddress(), enabled_events: [TRIGGER_EVENT], version: 'V3' });
});

test('an address of somebody else is never taken over, and a copy that is not live changes nothing', async () => {
  items = [{ id: 'ws_9', webhook_url: 'https://elsewhere.example/hook', version: 'V3', enabled_events: [TRIGGER_EVENT], secret: 'theirs' }];
  assert.equal(await on(), undefined);
  forgetWebhookSecret(); items = []; process.env.XROGA_DEPLOYMENT_ENVIRONMENT = 'staging';
  assert.equal(await on(), undefined);
  assert.ok(sent.every((one) => one.method === 'GET'));
});

test('our own address keeps its other events when this one is added', async () => {
  items = [{ id: 'ws_1', webhook_url: webhookAddress(), version: 'V3', enabled_events: ['other.event'], secret: 'old' }];
  assert.equal(await on(), 'made');
  assert.deepEqual(sent[1], { method: 'PATCH', url: 'https://backend.composio.dev/api/v3.1/webhook_subscriptions/ws_1', body: { enabled_events: ['other.event', TRIGGER_EVENT], version: 'V3' } });
});

test('false signatures and a provider that is down cannot make the server ask again and again', async () => {
  down = true;
  for (let n = 0; n < 5; n++) assert.equal(await composioWebhookSecret({ again: true }), undefined);
  assert.equal(sent.length, 1);
});

test('a post from outside registers nothing, and does not hold back the person who turns alerts on', async () => {
  assert.equal(await composioWebhookSecret(), undefined);
  assert.deepEqual(sent.map((one) => one.method), ['GET']);
  assert.equal(await on(), 'made');
  assert.equal(await composioWebhookSecret(), 'made');
  assert.deepEqual(sent.map((one) => one.method), ['GET', 'GET', 'POST']);
});

test('a key changed at the provider is read again after a minute', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  items = [{ id: 'ws_1', webhook_url: webhookAddress(), version: 'V3', enabled_events: [TRIGGER_EVENT], secret: 'first' }];
  assert.equal(await composioWebhookSecret(), 'first');
  items = [{ ...items[0], secret: 'second' }];
  assert.equal(await composioWebhookSecret({ again: true }), 'first');
  t.mock.timers.tick(61_000);
  assert.equal(await composioWebhookSecret({ again: true }), 'second');
  assert.equal(await composioWebhookSecret(), 'second');
});
