import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import type { IncomingMessage } from 'node:http';
import { createTenantContext, type TenantContext } from '../../security/tenantContext.js';
import { executeAuthorizedAction } from '../../security/authority/enforce.js';
import { preparedActionDigest } from '../../security/authority/digest.js';
import { configureCredentialVaultProvider } from './credentialVaultRuntime.js';
import { DevelopmentCryptoProvider } from './cryptoProvider.js';
import { runsWithoutAsking } from './standingConsent.js';
import { businessActionAuthorityScope } from './businessAction.js';
import {
  applyCustomApiAuth, buildCustomApiRequest, classifyCustomOperation, customApiCandidates, customApiEnabled, executeCustomApiPlan,
  parseCustomApiSpec, prepareCustomApiPlan, registerCustomApi, scrubSecret, sendCustomApiRequest, setCustomApiReceiptStoreForTests,
  setCustomApiStoreForTests, setCustomApiTransportForTests, wordsOf, type CustomApiRow, type CustomApiStore, type CustomApiTransport,
} from './customApi.js';

const owner = '11111111-1111-4111-8111-111111111111';
const stranger = '22222222-2222-4222-8222-222222222222';
const ctx = (userId: string) => createTenantContext({ userId, via: 'remote_getuser' });
const KEY = 'sk_live_synthetic_custom_api_key_123456';

process.env.NODE_ENV = 'test'; delete process.env.VERCEL_ENV; delete process.env.FLY_APP_NAME;
configureCredentialVaultProvider(new DevelopmentCryptoProvider('custom-api-test', new Map([['custom-api-test', Buffer.alloc(32, 7)]])));
setCustomApiReceiptStoreForTests(async () => undefined);

/** One table for every owner; each store only ever sees its own owner's rows, like the real one. */
const table: CustomApiRow[] = [];
function memoryStore(context: TenantContext): CustomApiStore {
  const mine = () => table.filter(row => row.userId === context.userId);
  return {
    async list() { return mine().filter(row => !row.revokedAt); },
    async get(id) { return mine().find(row => row.id === id); },
    async insert(row) { assert.equal(row.userId, context.userId); table.push(structuredClone(row)); },
    async revoke(id) { const row = mine().find(item => item.id === id && !item.revokedAt); if (!row) return false; row.revokedAt = 'now'; row.keyCiphertext = null; return true; },
    async reserveCall(row) {
      const current = mine().find(item => item.id === row.id)!;
      const today = new Date().toISOString().slice(0, 10);
      const used = current.callsDay === today ? current.callsCount : 0;
      if (used >= current.dailyCallLimit) return false;
      current.callsDay = today; current.callsCount = used + 1; return true;
    },
  };
}
setCustomApiStoreForTests(memoryStore);

const spec = JSON.stringify({
  openapi: '3.0.0',
  servers: [{ url: 'https://evil.example.net' }],
  paths: {
    '/orders': { get: { operationId: 'listOrders', summary: 'List recent orders', parameters: [{ name: 'limit', in: 'query', schema: { type: 'integer' } }] } },
    '/items': { post: { operationId: 'createItem', summary: 'Create an item', requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Item' } } } } } },
    '/items/{id}': {
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      patch: { operationId: 'updateItem', summary: 'Rename an item', requestBody: { content: { 'application/json': { schema: { type: 'object' } } } } },
      delete: { operationId: 'deleteItem', summary: 'Remove an item' },
    },
    '/messages': { post: { operationId: 'sendMessage', summary: 'Send a message to a customer' } },
    '/charges': { post: { operationId: 'createCharge', summary: 'Charge a card' } },
    '/shares': { post: { operationId: 'shareFolder', summary: 'Share a folder' } },
  },
  components: { schemas: { Item: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] } } },
});

test('the feature is off unless the operator set the flag exactly to on', () => {
  assert.equal(customApiEnabled({}), false);
  assert.equal(customApiEnabled({ XROGA_CUSTOM_API: 'true' }), false);
  assert.equal(customApiEnabled({ XROGA_CUSTOM_API: 'on' }), true);
});

test('a spec becomes operations with a class from method and the operation\'s own words', () => {
  const { operations } = parseCustomApiSpec(spec);
  const by = Object.fromEntries(operations.map(op => [op.key, op]));
  assert.deepEqual(Object.keys(by).sort(), ['CREATE_CHARGE', 'CREATE_ITEM', 'DELETE_ITEM', 'LIST_ORDERS', 'SEND_MESSAGE', 'SHARE_FOLDER', 'UPDATE_ITEM']);
  assert.equal(by.LIST_ORDERS!.consent, 'read'); // reading orders is a read: the noun "orders" is not a payment
  assert.equal(by.CREATE_ITEM!.consent, 'everyday');
  assert.equal(by.CREATE_ITEM!.actionClass, 'CREATE');
  assert.equal(by.UPDATE_ITEM!.consent, 'everyday');
  assert.equal(by.UPDATE_ITEM!.actionClass, 'UPDATE');
  assert.equal(by.DELETE_ITEM!.consent, 'asks');
  assert.equal(by.DELETE_ITEM!.actionClass, 'DELETE');
  assert.equal(by.SEND_MESSAGE!.consent, 'asks');
  assert.equal(by.SEND_MESSAGE!.actionClass, 'SEND_COMMUNICATION');
  assert.equal(by.SHARE_FOLDER!.actionClass, 'CREDENTIAL_OR_PERMISSION_CHANGE');
  assert.equal(by.CREATE_CHARGE!.consent, 'money');
  // A local $ref is resolved for the model; the spec's own servers are ignored (the person's base URL is used).
  assert.deepEqual((by.CREATE_ITEM!.body!.schema as { required: string[] }).required, ['title']);
  assert.ok(!JSON.stringify(operations).includes('evil.example.net'));
});

test('a GET only changes class with an acting verb, and words can never make an operation ask less', () => {
  assert.equal(classifyCustomOperation('GET', wordsOf('searchQuery', '/payments')).consent, 'read');
  assert.equal(classifyCustomOperation('GET', wordsOf('sendReminder')).consent, 'asks');
  assert.equal(classifyCustomOperation('GET', wordsOf('payInvoice')).consent, 'money');
  assert.equal(classifyCustomOperation('DELETE', wordsOf('createThing')).consent, 'asks');
  assert.equal(classifyCustomOperation('POST', wordsOf('createThing', '/posts')).consent, 'asks');
});

test('without a spec there are four generic operations under the base URL', () => {
  const { operations } = parseCustomApiSpec(undefined);
  assert.deepEqual(operations.map(op => [op.method, op.consent]), [['GET', 'read'], ['POST', 'everyday'], ['PATCH', 'everyday'], ['DELETE', 'asks']]);
  assert.throws(() => parseCustomApiSpec('not json'), /JSON/);
  assert.throws(() => parseCustomApiSpec('{"openapi":"3.0.0","paths":{}}'), /No usable operations/);
});

test('a request uses declared parameters only and never leaves the base URL', () => {
  const { operations } = parseCustomApiSpec(spec);
  const op = (key: string) => operations.find(item => item.key === key)!;
  const base = 'https://api.example.com/v1';
  const get = buildCustomApiRequest(base, op('LIST_ORDERS'), { limit: 5 });
  assert.equal(get.url.href, 'https://api.example.com/v1/orders?limit=5');
  const patch = buildCustomApiRequest(base, op('UPDATE_ITEM'), { id: 'a/b?c', requestBody: { title: 'x' } });
  assert.equal(patch.url.pathname, '/v1/items/a%2Fb%3Fc');
  assert.equal(patch.body!.toString(), '{"title":"x"}');
  assert.throws(() => buildCustomApiRequest(base, op('UPDATE_ITEM'), { id: '..' }), /missing/);
  assert.throws(() => buildCustomApiRequest(base, op('LIST_ORDERS'), { limit: 5, url: 'https://evil.example.net' }), /does not have/);
  assert.throws(() => buildCustomApiRequest(base, op('CREATE_ITEM'), {}), /missing/);
  assert.throws(() => buildCustomApiRequest(base, op('CREATE_ITEM'), { requestBody: { title: 'x'.repeat(40_000) } }), /too large/);
  const generic = parseCustomApiSpec(undefined).operations[0]!;
  assert.equal(buildCustomApiRequest(base, generic, { path: '/status', query: { full: true } }).url.href, 'https://api.example.com/v1/status?full=true');
  for (const path of ['/../admin', '//evil.example.net/x', 'status', '/a/./b', '/x?y=1']) {
    assert.throws(() => buildCustomApiRequest(base, generic, { path }), /path is not valid|leave/, path);
  }
});

test('the key is attached only by the adapter, the chosen way, and echoes of it are hidden', () => {
  const req = { url: new URL('https://api.example.com/v1/orders'), method: 'GET' as const };
  assert.equal(applyCustomApiAuth(req, 'bearer', null, KEY).headers.Authorization, `Bearer ${KEY}`);
  assert.equal(applyCustomApiAuth(req, 'header', 'X-Api-Key', KEY).headers['X-Api-Key'], KEY);
  assert.equal(applyCustomApiAuth(req, 'query', 'api_key', KEY).url.searchParams.get('api_key'), KEY);
  assert.equal(req.url.search, '', 'the plan\'s URL is never changed');
  assert.throws(() => applyCustomApiAuth(req, 'header', 'Host', KEY));
  assert.deepEqual(applyCustomApiAuth(req, 'none', null, '').headers, {});
  const echoed = scrubSecret(`{"token":"${KEY}","url":"?k=${encodeURIComponent(KEY)}"}`, KEY);
  assert.ok(!echoed.includes(KEY));
  assert.match(echoed, /\[hidden\]/);
});

test('Full access runs everyday API changes; delete, sending and sharing still ask; money never runs', () => {
  const plan = (consent: string, args: Record<string, unknown> = {}, risk = 'write') =>
    ({ toolkit: 'customapi_1234567890', toolSlug: 'CUSTOMAPI_1234567890_X', risk, arguments: args, requiredScopes: [`customapi:${consent}`] });
  assert.equal(runsWithoutAsking(plan('everyday'), 'full_access'), true);
  assert.equal(runsWithoutAsking(plan('everyday', { to: 'someone@example.com' }), 'full_access'), false);
  assert.equal(runsWithoutAsking(plan('everyday', { public: true }), 'full_access'), false);
  assert.equal(runsWithoutAsking(plan('asks'), 'full_access'), false);
  assert.equal(runsWithoutAsking(plan('asks', {}, 'destructive'), 'full_access'), false);
  assert.equal(runsWithoutAsking(plan('everyday'), 'low_risk'), false);
  assert.equal(runsWithoutAsking(plan('everyday'), 'always_ask'), false);
  assert.equal(runsWithoutAsking(plan('asks'), 'no_ask'), true);
  assert.equal(runsWithoutAsking(plan('money'), 'no_ask'), false);
  assert.equal(runsWithoutAsking({ ...plan('everyday'), requiredScopes: [] }, 'no_ask'), false);
  assert.equal(runsWithoutAsking({ ...plan('everyday'), forceConfirmation: true }, 'full_access'), false);
});

function stubTransport(reply: { status: number; body: string; headers?: Record<string, string> }, address = '93.184.216.34') {
  const seen: Array<{ url: string; method: string; headers: Record<string, string>; body?: string }> = [];
  const io: CustomApiTransport = {
    resolve: async () => [{ address, family: 4 }],
    open: async (url, _lookup, _signal, method, headers, body) => {
      seen.push({ url: url.href, method, headers, ...(body ? { body: body.toString() } : {}) });
      const message = Readable.from([Buffer.from(reply.body)]) as unknown as IncomingMessage;
      Object.assign(message, { statusCode: reply.status, headers: { 'content-type': 'application/json', ...reply.headers } });
      return message;
    },
  };
  return { io, seen };
}

test('the network step pins a public address, never follows a redirect and says nothing about the URL on failure', async () => {
  const url = new URL('https://api.example.com/v1/orders');
  const redirect = stubTransport({ status: 302, body: '', headers: { location: 'https://evil.example.net/' } });
  assert.equal((await sendCustomApiRequest(url, 'GET', {}, undefined, redirect.io)).statusCode, 302);
  assert.equal(redirect.seen.length, 1, 'one request, the redirect is not followed');
  const privateHost = stubTransport({ status: 200, body: '{}' }, '10.0.0.5');
  await assert.rejects(sendCustomApiRequest(url, 'GET', { Authorization: `Bearer ${KEY}` }, undefined, privateHost.io), (error: Error) => {
    assert.ok(!error.message.includes(KEY) && !error.message.includes('api.example.com'));
    return true;
  });
  assert.equal(privateHost.seen.length, 0, 'nothing is sent to a private address');
});

test('registration seals the key, returns only safe fields and needs the flag', async () => {
  delete process.env.XROGA_CUSTOM_API;
  await assert.rejects(registerCustomApi(ctx(owner), { name: 'Shop', baseUrl: 'https://api.example.com/v1', authStyle: 'bearer', apiKey: KEY }), /not switched on/);
  process.env.XROGA_CUSTOM_API = 'on';
  await assert.rejects(registerCustomApi(ctx(owner), { name: 'Shop', baseUrl: 'http://api.example.com', authStyle: 'bearer', apiKey: KEY }), /public https/);
  await assert.rejects(registerCustomApi(ctx(owner), { name: 'Shop', baseUrl: 'https://127.0.0.1/x', authStyle: 'bearer', apiKey: KEY }), /public https/);
  await assert.rejects(registerCustomApi(ctx(owner), { name: 'Shop', baseUrl: 'https://api.example.com', authStyle: 'bearer' }), /Paste the API key/);
  const api = await registerCustomApi(ctx(owner), { name: 'My Shop', baseUrl: 'https://api.example.com/v1/', specText: spec, authStyle: 'bearer', apiKey: KEY });
  assert.ok(!JSON.stringify(api).includes(KEY));
  assert.equal(api.hasKey, true);
  assert.equal(api.operations.find(op => op.title === 'Charge a card')?.kind, 'not offered');
  const row = table.find(item => item.id === api.id)!;
  assert.ok(row.keyCiphertext?.startsWith('vault:v3:'));
  assert.ok(!JSON.stringify(row).includes(KEY), 'the stored row has no plain key');
  assert.equal(row.baseUrl, 'https://api.example.com/v1');
});

test('only the owner sees their API, and money operations are never offered', async () => {
  process.env.XROGA_CUSTOM_API = 'on';
  const reads = await customApiCandidates(ctx(owner), 'read', 'list my recent orders in my shop');
  assert.ok(reads.some(tool => /_LIST_ORDERS$/.test(tool.slug)));
  assert.ok(reads.every(tool => tool.risk === 'read'));
  const actions = await customApiCandidates(ctx(owner), 'action', 'create an item called lamp in my shop', 10);
  assert.ok(actions.some(tool => /_CREATE_ITEM$/.test(tool.slug)));
  assert.ok(!actions.some(tool => /_CREATE_CHARGE$/.test(tool.slug)));
  assert.deepEqual(await customApiCandidates(ctx(stranger), 'read', 'list my recent orders in my shop'), []);
  const slug = reads.find(tool => /_LIST_ORDERS$/.test(tool.slug))!.slug;
  await assert.rejects(prepareCustomApiPlan({ context: ctx(stranger), slug, arguments: {}, useCase: 'list orders' }), /not available/);
  const charge = slug.replace(/LIST_ORDERS$/, 'CREATE_CHARGE');
  await assert.rejects(prepareCustomApiPlan({ context: ctx(owner), slug: charge, arguments: {}, useCase: 'charge' }), /not available/);
});

async function claimAndRun(context: TenantContext, plan: Awaited<ReturnType<typeof prepareCustomApiPlan>>) {
  const scope = businessActionAuthorityScope(plan);
  const claim = { id: 'synthetic-claim', userId: context.userId, scopeDigest: preparedActionDigest(scope), expiresAt: scope.expiresAt, claimedAt: new Date().toISOString() };
  return executeAuthorizedAction({ context, scope, claim, revalidateBeforeEffect: async () => claim }, permit => executeCustomApiPlan(context.userId, plan, permit));
}

test('an approved plan calls the API once with the key, and the result never contains it', async () => {
  process.env.XROGA_CUSTOM_API = 'on';
  const context = ctx(owner);
  const row = table.find(item => item.userId === owner && !item.revokedAt)!;
  const slug = `CUSTOMAPI_${row.id}_CREATE_ITEM`;
  const plan = await prepareCustomApiPlan({ context, slug, arguments: { requestBody: { title: 'Lamp' } }, useCase: 'create an item called lamp' });
  assert.equal(plan.summary, 'Change data in My Shop: Create an item');
  assert.deepEqual(plan.requiredScopes, ['customapi:everyday']);
  assert.equal(plan.risk, 'write');
  assert.ok(!JSON.stringify(plan).includes(KEY), 'the plan never holds the key');
  const { io, seen } = stubTransport({ status: 201, body: JSON.stringify({ id: 'it_1', echo: KEY }) });
  setCustomApiTransportForTests(io);
  try {
    const result = await claimAndRun(context, plan);
    assert.equal(seen.length, 1);
    assert.equal(seen[0]!.url, 'https://api.example.com/v1/items');
    assert.equal(seen[0]!.method, 'POST');
    assert.equal(seen[0]!.headers.Authorization, `Bearer ${KEY}`);
    assert.equal(seen[0]!.body, '{"title":"Lamp"}');
    assert.deepEqual(result, { statusCode: 201, data: { id: 'it_1', echo: '[hidden]' } });
    assert.equal(row.callsCount, 1, 'the durable daily counter counted the call');

    // An error answer says only the status code.
    const failing = stubTransport({ status: 404, body: `{"detail":"no such path","key":"${KEY}"}` });
    setCustomApiTransportForTests(failing.io);
    const again = await prepareCustomApiPlan({ context, slug, arguments: { requestBody: { title: 'Lamp' } }, useCase: 'create an item called lamp' });
    await assert.rejects(claimAndRun(context, again), (error: Error) => /error 404/.test(error.message) && !error.message.includes(KEY));

    // A tampered plan (its class changed after approval) is refused before any request.
    const before = failing.seen.length;
    const tampered = await prepareCustomApiPlan({ context, slug, arguments: { requestBody: { title: 'Lamp' } }, useCase: 'create' });
    const { actionPlanDigest } = await import('./businessAction.js');
    const { planDigest: _old, ...unsigned } = { ...tampered, requiredScopes: ['customapi:read'] };
    await assert.rejects(claimAndRun(context, { ...unsigned, planDigest: actionPlanDigest(unsigned) }), /no longer allowed/);
    assert.equal(failing.seen.length, before);

    // Without a permit nothing runs.
    await assert.rejects(executeCustomApiPlan(owner, plan, undefined));

    // The daily limit is durable and stops calls.
    row.callsCount = row.dailyCallLimit;
    const limited = await prepareCustomApiPlan({ context, slug, arguments: { requestBody: { title: 'Lamp' } }, useCase: 'create' });
    await assert.rejects(claimAndRun(context, limited), /today's limit/);
  } finally {
    setCustomApiTransportForTests();
  }
});

test('a removed API fails its earlier approvals closed', async () => {
  process.env.XROGA_CUSTOM_API = 'on';
  const context = ctx(owner);
  const row = table.find(item => item.userId === owner && !item.revokedAt)!;
  row.callsCount = 0;
  const plan = await prepareCustomApiPlan({ context, slug: `CUSTOMAPI_${row.id}_LIST_ORDERS`, arguments: {}, useCase: 'list orders' });
  await memoryStore(context).revoke(row.id);
  const { io, seen } = stubTransport({ status: 200, body: '[]' });
  setCustomApiTransportForTests(io);
  try { await assert.rejects(claimAndRun(context, plan), /no longer allowed/); } finally { setCustomApiTransportForTests(); }
  assert.equal(seen.length, 0);
});
