import { answerData } from './customApiBrowserSignIn.js';
import { xmlToData } from './customApiXml.js';
import { MAILBOX_OPERATIONS } from './customMailbox.js';
import { nextPage } from './resultData.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { createHash } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { createTenantContext, type TenantContext } from '../../security/tenantContext.js';
import { executeAuthorizedAction } from '../../security/authority/enforce.js';
import { preparedActionDigest } from '../../security/authority/digest.js';
import { configureCredentialVaultProvider } from './credentialVaultRuntime.js';
import { DevelopmentCryptoProvider } from './cryptoProvider.js';
import { runsWithoutAsking } from './standingConsent.js';
import { businessActionAuthorityScope } from './businessAction.js';
import {
  applyCustomApiAuth, baseWithSpecPath, buildCustomApiRequest, countCall, fittingCustomTools, operationForCall, effectiveCustomOperation, classifyCustomOperation, customApiCandidates, customApiEnabled, executeCustomApiPlan,
  customApiPlannerNote, parseCustomApiSpec, prepareCustomApiPlan, registerCustomApi, scrubSecret, sendCustomApiRequest, setCustomApiReceiptStoreForTests,
  setCustomApiStoreForTests, setCustomApiTransportForTests, wordsOf, describeSafely, type CustomApiOperation, type CustomApiRow, type CustomApiStore, type CustomApiTransport,
} from './customApi.js';
import { removeCustomApi, customApiReturnUrl, customOperationSchema, finishCustomApiSignIn, forgetCustomApiTokensForTests, startCustomApiSignIn } from './customApi.js';
import { setPauseForTests, waitBeforeAskingAgain } from './askAgain.js';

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
    async names() { return mine().filter(row => !row.revokedAt).map(row => ({ name: row.name, mailbox: row.authStyle === 'mailbox' })); },
    async get(id) { return mine().find(row => row.id === id); },
    async insert(row) { assert.equal(row.userId, context.userId); table.push(structuredClone(row)); },
    async revoke(id) { const row = mine().find(item => item.id === id && !item.revokedAt); if (!row) return false; row.revokedAt = 'now'; row.keyCiphertext = null; return true; },
    async saveSignIn(row, change) {
      const current = mine().find(item => item.id === row.id && !item.revokedAt && (item.signInRevision ?? 0) === (row.signInRevision ?? 0));
      if (current) Object.assign(current, change, { signInRevision: (current.signInRevision ?? 0) + 1 });
      return !!current;
    },
    async reserveCall(row) {
      const current = mine().find(item => item.id === row.id)!;
      const today = new Date().toISOString().slice(0, 10);
      const used = current.callsDay === today ? current.callsCount : 0;
      if (current.dailyCallLimit !== null && used >= current.dailyCallLimit) return false;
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
    '/notes': { post: { operationId: 'createNote', summary: 'Create a note', requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/Item' } } } } } },
    '/notes/{id}': {
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      patch: { operationId: 'updateNote', summary: 'Rename a note', requestBody: { content: { 'application/json': { schema: { type: 'object' } } } } },
      delete: { operationId: 'deleteNote', summary: 'Remove a note' },
    },
    '/messages': { post: { operationId: 'sendMessage', summary: 'Send a message to a customer' } },
    '/charges': { post: { operationId: 'createCharge', summary: 'Charge a card' } },
    '/shares': { post: { operationId: 'shareFolder', summary: 'Share a folder' } },
  },
  components: { schemas: { Item: { type: 'object', properties: { title: { type: 'string' } }, required: ['title'] } } },
});

test('the feature is on unless the operator set the flag to off (owner decision 2026-12-25)', () => {
  assert.equal(customApiEnabled({}), true);
  assert.equal(customApiEnabled({ XROGA_CUSTOM_API: 'off' }), false);
  assert.equal(customApiEnabled({ XROGA_CUSTOM_API: 'on' }), true);
});

test('a spec becomes operations with a class from method and the operation\'s own words', () => {
  const { operations } = parseCustomApiSpec(spec);
  const by = Object.fromEntries(operations.map(op => [op.key, op]));
  assert.deepEqual(Object.keys(by).sort(), ['CREATE_CHARGE', 'CREATE_NOTE', 'DELETE_NOTE', 'LIST_ORDERS', 'SEND_MESSAGE', 'SHARE_FOLDER', 'UPDATE_NOTE']);
  assert.equal(by.LIST_ORDERS!.consent, 'read'); // reading orders is a read: the noun "orders" is not a payment
  assert.equal(by.CREATE_NOTE!.consent, 'everyday');
  assert.equal(by.CREATE_NOTE!.actionClass, 'CREATE');
  assert.equal(by.UPDATE_NOTE!.consent, 'everyday');
  assert.equal(by.UPDATE_NOTE!.actionClass, 'UPDATE');
  assert.equal(by.DELETE_NOTE!.consent, 'asks');
  assert.equal(by.DELETE_NOTE!.actionClass, 'DELETE');
  assert.equal(by.SEND_MESSAGE!.consent, 'asks');
  assert.equal(by.SEND_MESSAGE!.actionClass, 'SEND_COMMUNICATION');
  assert.equal(by.SHARE_FOLDER!.actionClass, 'CREDENTIAL_OR_PERMISSION_CHANGE');
  assert.equal(by.CREATE_CHARGE!.consent, 'money');
  // A local $ref is resolved for the model; the spec's own servers are ignored (the person's base URL is used).
  assert.deepEqual((by.CREATE_NOTE!.body!.schema as { required: string[] }).required, ['title']);
  assert.ok(!JSON.stringify(operations).includes('evil.example.net'));
});

test('a GET only changes class with an acting verb, and words can never make an operation ask less', () => {
  assert.equal(classifyCustomOperation('GET', wordsOf('searchQuery', '/payments')).consent, 'read');
  assert.equal(classifyCustomOperation('GET', wordsOf('sendReminder')).consent, 'asks');
  assert.equal(classifyCustomOperation('GET', wordsOf('payInvoice')).consent, 'money');
  assert.equal(classifyCustomOperation('DELETE', wordsOf('deleteNote')).consent, 'asks');
  assert.equal(classifyCustomOperation('POST', wordsOf('createNote', '/posts')).consent, 'asks');
  // A thing no rule knows is never an everyday edit: it asks every time.
  assert.equal(classifyCustomOperation('POST', wordsOf('createThing')).consent, 'unsure');
});

test('without a spec there are four generic operations under the base URL', () => {
  const { operations } = parseCustomApiSpec(undefined);
  assert.deepEqual(operations.map(op => [op.method, op.consent]), [['GET', 'read'], ['POST', 'unsure'], ['PATCH', 'unsure'], ['DELETE', 'unsure']]);
  assert.throws(() => parseCustomApiSpec('not json'), /JSON/);
  assert.throws(() => parseCustomApiSpec('{"openapi":"3.0.0","paths":{}}'), /No usable operations/);
});

test('a request uses declared parameters only and never leaves the base URL', () => {
  const { operations } = parseCustomApiSpec(spec);
  const op = (key: string) => operations.find(item => item.key === key)!;
  const base = 'https://api.example.com/v1';
  const get = buildCustomApiRequest(base, op('LIST_ORDERS'), { limit: 5 });
  assert.equal(get.url.href, 'https://api.example.com/v1/orders?limit=5');
  const patch = buildCustomApiRequest(base, op('UPDATE_NOTE'), { id: 'a/b?c', requestBody: { title: 'x' } });
  assert.equal(patch.url.pathname, '/v1/notes/a%2Fb%3Fc');
  assert.equal(patch.body!.toString(), '{"title":"x"}');
  assert.throws(() => buildCustomApiRequest(base, op('UPDATE_NOTE'), { id: '..' }), /missing/);
  assert.throws(() => buildCustomApiRequest(base, op('LIST_ORDERS'), { limit: 5, url: 'https://evil.example.net' }), /This action has no/);
  assert.throws(() => buildCustomApiRequest(base, op('CREATE_NOTE'), {}), /missing/);
  assert.equal(buildCustomApiRequest(base, op('CREATE_NOTE'), { requestBody: { title: 'x'.repeat(40_000) } }).body!.length > 40_000, true);
  assert.throws(() => buildCustomApiRequest(base, op('CREATE_NOTE'), { requestBody: { title: 'x'.repeat(1_100_000) } }), /too large/);
  const generic = parseCustomApiSpec(undefined).operations[0]!;
  assert.equal(buildCustomApiRequest(base, generic, { path: '/status', query: { full: true } }).url.href, 'https://api.example.com/v1/status?full=true');
  for (const path of ['/../admin', '//evil.example.net/x', 'status', '/a/./b', '/x?y=1']) {
    assert.throws(() => buildCustomApiRequest(base, generic, { path }), /path is not valid|leave/, path);
  }
});

test('the key is attached only by the adapter, the chosen way, and echoes of it are hidden', () => {
  const req = { url: new URL('https://api.example.com/v1/orders'), method: 'GET' as const, headers: {} };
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

type Reply = { status: number; body: string; headers?: Record<string, string> };
function stubTransport(first: Reply | Reply[], address = '93.184.216.34') {
  const replies = Array.isArray(first) ? [...first] : [first];
  const seen: Array<{ url: string; method: string; headers: Record<string, string>; body?: string }> = [];
  const io: CustomApiTransport = {
    resolve: async () => [{ address, family: 4 }],
    open: async (url, _lookup, _signal, method, headers, body) => {
      seen.push({ url: url.href, method, headers, ...(body ? { body: body.toString() } : {}) });
      const reply = replies.length > 1 ? replies.shift()! : replies[0]!;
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
  process.env.XROGA_CUSTOM_API = 'off';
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
  assert.equal(row.dailyCallLimit, null, 'no daily limit by default');
});

test('only the owner sees their API, and money operations are never offered', async () => {
  process.env.XROGA_CUSTOM_API = 'on';
  const reads = await customApiCandidates(ctx(owner), 'read', 'list my recent orders in my shop');
  assert.ok(reads.some(tool => /_LIST_ORDERS$/.test(tool.slug)));
  assert.ok(reads.every(tool => tool.risk === 'read'));
  const actions = await customApiCandidates(ctx(owner), 'action', 'create an item called lamp in my shop', 10);
  assert.ok(actions.some(tool => /_CREATE_NOTE$/.test(tool.slug)));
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
  const slug = `CUSTOMAPI_${row.id}_CREATE_NOTE`;
  const plan = await prepareCustomApiPlan({ context, slug, arguments: { requestBody: { title: 'Lamp' } }, useCase: 'create an item called lamp' });
  assert.equal(plan.summary, 'Change data in My Shop: Create a note');
  assert.deepEqual(plan.requiredScopes, ['customapi:everyday']);
  assert.equal(plan.risk, 'write');
  assert.ok(!JSON.stringify(plan).includes(KEY), 'the plan never holds the key');
  const { io, seen } = stubTransport({ status: 201, body: JSON.stringify({ id: 'it_1', echo: KEY }) });
  assert.equal(row.callsCount, 0);
  setCustomApiTransportForTests(io);
  try {
    const result = await claimAndRun(context, plan);
    assert.equal(seen.length, 1);
    assert.equal(seen[0]!.url, 'https://api.example.com/v1/notes');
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

    // There is no daily limit unless the person sets one; a limit they set is durable and stops calls.
    row.dailyCallLimit = 5;
    row.callsCount = 5;
    const limited = await prepareCustomApiPlan({ context, slug, arguments: { requestBody: { title: 'Lamp' } }, useCase: 'create' });
    await assert.rejects(claimAndRun(context, limited), /daily limit of 5 calls you set/);
    row.dailyCallLimit = null;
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

test('YAML specs, header parameters and form bodies are read from the description', async () => {
  const yamlSpec = [
    'openapi: 3.0.3',
    'paths:',
    '  /tickets:',
    '    post:',
    '      operationId: createTicket',
    '      summary: Open a ticket',
    '      parameters:',
    '        - name: X-Workspace',
    '          in: header',
    '          required: true',
    '          schema: { type: string }',
    '        - name: Authorization',
    '          in: header',
    '      requestBody:',
    '        content:',
    '          application/x-www-form-urlencoded:',
    '            schema: { type: object, properties: { title: { type: string } } }',
  ].join('\n');
  const { operations } = (await describeSafely({ text: yamlSpec }))!;
  const op = operations[0]!;
  assert.equal(op.key, 'CREATE_TICKET');
  assert.deepEqual(op.parameters.map(param => [param.name, param.in]), [['X-Workspace', 'header']], 'an Authorization parameter is never taken from a spec');
  const req = buildCustomApiRequest('https://api.example.com', op, { 'X-Workspace': 'team-1', requestBody: { title: 'Broken lamp', tags: ['a', 'b'] } });
  assert.equal(req.headers['X-Workspace'], 'team-1');
  assert.equal(req.contentType, 'application/x-www-form-urlencoded');
  assert.equal(req.body!.toString(), 'title=Broken+lamp&tags=a&tags=b');
  assert.throws(() => buildCustomApiRequest('https://api.example.com', op, { 'X-Workspace': 'a\r\nHost: evil' }), /not valid/);
  const signed = applyCustomApiAuth(req, 'bearer', null, KEY);
  assert.equal(signed.headers['Content-Type'], 'application/x-www-form-urlencoded');
  assert.equal(signed.headers.Authorization, `Bearer ${KEY}`);
  assert.throws(() => parseCustomApiSpec('a: [unclosed'), /JSON or YAML/);
});

test('redirects are followed on the same address only, so the key never reaches another site', async () => {
  const url = new URL('https://api.example.com/v1/notes');
  const same = stubTransport([{ status: 307, body: '', headers: { location: '/v1/notes/new' } }, { status: 201, body: '{"ok":true}' }]);
  const result = await sendCustomApiRequest(url, 'POST', { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }, Buffer.from('{}'), same.io);
  assert.equal(result.statusCode, 201);
  assert.deepEqual(same.seen.map(item => [item.url, item.method, item.body]), [['https://api.example.com/v1/notes', 'POST', '{}'], ['https://api.example.com/v1/notes/new', 'POST', '{}']]);
  const moved = stubTransport([{ status: 303, body: '', headers: { location: '/v1/notes/1' } }, { status: 200, body: '{}' }]);
  await sendCustomApiRequest(url, 'POST', { 'Content-Type': 'application/json' }, Buffer.from('{}'), moved.io);
  assert.equal(moved.seen[1]!.method, 'GET');
  assert.equal(moved.seen[1]!.body, undefined);
  assert.equal(moved.seen[1]!.headers['Content-Type'], undefined);
  const away = stubTransport({ status: 302, body: '', headers: { location: 'https://evil.example.net/steal' } });
  assert.equal((await sendCustomApiRequest(url, 'GET', { Authorization: `Bearer ${KEY}` }, undefined, away.io)).statusCode, 302);
  assert.equal(away.seen.length, 1);
});

test('OAuth 2 client credentials: the secret is sealed, a token is fetched per call and neither reaches the result', async () => {
  process.env.XROGA_CUSTOM_API = 'on';
  const context = ctx(stranger);
  const secret = 'oauth_client_secret_synthetic_987654';
  await assert.rejects(registerCustomApi(context, { name: 'Tickets', baseUrl: 'https://tickets.example.com', authStyle: 'oauth2', tokenUrl: 'http://auth.example.com/token', clientId: 'c1', apiKey: secret }), /token address/);
  const api = await registerCustomApi(context, { name: 'Tickets', baseUrl: 'https://tickets.example.com', authStyle: 'oauth2',
    tokenUrl: 'https://auth.example.com/oauth/token', clientId: 'client-1', scope: 'tickets.read', apiKey: secret });
  const row = table.find(item => item.id === api.id)!;
  assert.ok(!JSON.stringify(row).includes(secret));
  const plan = await prepareCustomApiPlan({ context, slug: `CUSTOMAPI_${row.id}_GET_REQUEST`, arguments: { path: '/tickets' }, useCase: 'list tickets' });
  const receipts: Array<{ destinationDigest: string; decision: string }> = [];
  setCustomApiReceiptStoreForTests(async (_context, receipt) => { receipts.push(receipt); });
  const token = 'access_token_synthetic_abcdef123456';
  const { io, seen } = stubTransport([
    { status: 200, body: JSON.stringify({ access_token: token, token_type: 'Bearer', expires_in: 3600 }) },
    { status: 200, body: JSON.stringify([{ id: 1, note: `token ${token} secret ${secret}` }]) },
  ]);
  setCustomApiTransportForTests(io);
  try {
    const result = await claimAndRun(context, plan);
    assert.equal(seen[0]!.url, 'https://auth.example.com/oauth/token');
    assert.equal(seen[0]!.body, 'grant_type=client_credentials&client_id=client-1&scope=tickets.read');
    assert.equal(seen[0]!.headers.Authorization, `Basic ${Buffer.from(`client-1:${secret}`).toString('base64')}`);
    assert.equal(seen[1]!.url, 'https://tickets.example.com/tickets');
    assert.equal(seen[1]!.headers.Authorization, `Bearer ${token}`);
    const text = JSON.stringify(result);
    assert.ok(!text.includes(token) && !text.includes(secret));
    // The token request to the other host has its own receipt, recorded before anything is sent.
    const sha = (value: string) => createHash('sha256').update(value).digest('hex');
    assert.deepEqual(receipts.map(item => [item.destinationDigest, item.decision]), [
      [sha('https://tickets.example.com/tickets'), 'ALLOW'], [sha('https://auth.example.com/oauth/token'), 'ALLOW']]);
  } finally { setCustomApiTransportForTests(); setCustomApiReceiptStoreForTests(async () => undefined); }
});

test('a token is kept for as long as it is good, is fetched again when it was withdrawn, and a service may want the secret in the form', async () => {
  process.env.XROGA_CUSTOM_API = 'on';
  forgetCustomApiTokensForTests();
  const context = ctx(stranger);
  const api = await registerCustomApi(context, { name: 'Ledger', baseUrl: 'https://ledger.example.com', authStyle: 'oauth2',
    tokenUrl: 'https://auth.example.com/oauth/token', clientId: 'client-2', apiKey: 'oauth_client_secret_synthetic_2222' });
  const plan = () => prepareCustomApiPlan({ context, slug: `CUSTOMAPI_${api.id}_GET_REQUEST`, arguments: { path: '/rows' }, useCase: 'read rows' });
  const { io, seen } = stubTransport([
    { status: 401, body: '{"error":"invalid_client"}' },
    { status: 200, body: JSON.stringify({ access_token: 'token_one_synthetic', expires_in: 3600 }) },
    { status: 200, body: '[]' }, { status: 200, body: '[]' },
    { status: 401, body: '{}' }, { status: 200, body: JSON.stringify({ access_token: 'token_two_synthetic', expires_in: 3600 }) }, { status: 200, body: '[1]' },
  ]);
  setCustomApiTransportForTests(io);
  try {
    await claimAndRun(context, await plan());
    assert.equal(seen[1]!.body, 'grant_type=client_credentials&client_id=client-2&client_secret=oauth_client_secret_synthetic_2222');
    assert.equal(seen[1]!.headers.Authorization, undefined);
    await claimAndRun(context, await plan());
    assert.equal(seen.length, 4, 'the second read signs in with the token it already has');
    assert.deepEqual((await claimAndRun(context, await plan())).data, [1]);
    assert.equal(seen.at(-1)!.headers.Authorization, 'Bearer token_two_synthetic');
  } finally { setCustomApiTransportForTests(); forgetCustomApiTokensForTests(); }
});

test('a busy API is waited for on a read only, its reason comes back, and a header tells where a list goes on', async () => {
  process.env.XROGA_CUSTOM_API = 'on';
  const context = ctx(owner), row = await registerCustomApi(context, { name: 'Busy Shop', baseUrl: 'https://api.example.com/v1', authStyle: 'bearer', apiKey: KEY, specText: spec });
  const waits: number[] = [];
  setPauseForTests(async (ms) => { waits.push(ms); });
  try {
    const busy = stubTransport([{ status: 429, body: '{}', headers: { 'retry-after': '3' } }, { status: 200, body: '[{"id":1}]', headers: { link: `<https://api.example.com/v1/orders?page=2&key=${KEY}>; rel="next", <https://api.example.com/v1/orders?page=9>; rel="last"` } }]);
    setCustomApiTransportForTests(busy.io);
    const read = await claimAndRun(context, await prepareCustomApiPlan({ context, slug: `CUSTOMAPI_${row.id}_LIST_ORDERS`, arguments: { limit: 1 }, useCase: 'list orders' }));
    assert.deepEqual(waits, [3000]);
    assert.deepEqual(read.data, { items: [{ id: 1 }], next: 'https://api.example.com/v1/orders?page=2&key=[hidden]' });

    const refused = stubTransport({ status: 429, body: `{"message":"Slow down\u200b","key":"${KEY}"}`, headers: { 'retry-after': '3' } });
    setCustomApiTransportForTests(refused.io);
    const change = await prepareCustomApiPlan({ context, slug: `CUSTOMAPI_${row.id}_CREATE_NOTE`, arguments: { requestBody: { title: 'x' } }, useCase: 'create' });
    await assert.rejects(claimAndRun(context, change), (error: Error & { providerMessage?: string }) => {
      assert.equal(error.providerMessage, 'Error 429. {"message":"Slow down","key":"[hidden]"}');
      return true;
    });
    assert.equal(refused.seen.length, 1, 'a change is sent once');

    // After a server error nobody knows whether the change happened, so nothing claims that it did not.
    setCustomApiTransportForTests(stubTransport({ status: 500, body: '{"message":"oops"}' }).io);
    const other = await prepareCustomApiPlan({ context, slug: `CUSTOMAPI_${row.id}_CREATE_NOTE`, arguments: { requestBody: { title: 'y' } }, useCase: 'create' });
    await assert.rejects(claimAndRun(context, other), (error: Error & { providerMessage?: string }) => error.providerMessage === undefined);
  } finally { setCustomApiTransportForTests(); setPauseForTests(); }
});

test('how long a busy service is left alone', () => {
  const now = Date.parse('2026-12-24T10:00:00Z');
  assert.equal(waitBeforeAskingAgain(200, {}, 1, now), undefined);
  assert.equal(waitBeforeAskingAgain(400, {}, 1, now), undefined);
  assert.equal(waitBeforeAskingAgain(503, {}, 1, now), 500);
  assert.equal(waitBeforeAskingAgain(503, {}, 2, now), 1000);
  assert.equal(waitBeforeAskingAgain(503, {}, 3, now), undefined);
  assert.equal(waitBeforeAskingAgain(429, new Headers({ 'Retry-After': 'Thu, 24 Dec 2026 10:00:07 GMT' }), 1, now), 7000);
  assert.equal(waitBeforeAskingAgain(429, { 'x-ratelimit-reset': String(now / 1000 + 9) }, 1, now), 9000);
  assert.equal(waitBeforeAskingAgain(429, { 'x-ratelimit-reset': String(now + 9000) }, 1, now), 9000);
  assert.equal(waitBeforeAskingAgain(429, { 'retry-after': '3600' }, 1, now), undefined, 'an hour is told, not sat out');
});

test('there is no limit on how many APIs a person connects, and the planner learns their names', async () => {
  process.env.XROGA_CUSTOM_API = 'on';
  const context = ctx(stranger);
  for (let index = 0; index < 22; index += 1) {
    await registerCustomApi(context, { name: `Service ${index}`, baseUrl: `https://s${index}.example.com`, authStyle: 'none' });
  }
  assert.ok((await memoryStore(context).list()).length >= 22);
  const note = await customApiPlannerNote(context);
  assert.match(note, /"Service 0"/);
  assert.match(note, /business\.read/);
  assert.equal(await customApiPlannerNote(ctx('33333333-3333-4333-8333-333333333333')), '');
  process.env.XROGA_CUSTOM_API = 'off';
  assert.equal(await customApiPlannerNote(context), '');
  process.env.XROGA_CUSTOM_API = 'on';
});

test('forms, lists and objects are written the way the API describes them', () => {
  const swagger = parseCustomApiSpec(JSON.stringify({ swagger: '2.0', paths: {
    '/notes': { post: { operationId: 'createNote', consumes: ['multipart/form-data'], parameters: [{ name: 'title', in: 'formData', type: 'string', required: true }, { name: 'photo', in: 'formData', type: 'file' }] } },
    '/tokens': { post: { operationId: 'createToken', parameters: [{ name: 'text', in: 'formData', type: 'string' }] } },
    '/upload': { post: { operationId: 'uploadFile', parameters: [{ name: 'file', in: 'formData', type: 'file', required: true }] } },
    '/find': { get: { operationId: 'findThings', parameters: [{ name: 'tags', in: 'query', type: 'array', items: { type: 'string' } }, { name: 'ids', in: 'query', type: 'array', collectionFormat: 'multi', items: { type: 'string' } }] } },
  } })).operations;
  const op = (key: string) => swagger.find(item => item.key === key)!;
  const base = 'https://api.example.com';
  assert.deepEqual(swagger.map(item => item.key).sort(), ['CREATE_NOTE', 'CREATE_TOKEN', 'FIND_THINGS', 'UPLOAD_FILE']);
  const note = buildCustomApiRequest(base, op('CREATE_NOTE'), { requestBody: { title: 'Hello' } });
  assert.match(note.contentType!, /^multipart\/form-data; boundary=(\w+)$/);
  assert.match(note.body!.toString(), /^--xroga\w+\r\nContent-Disposition: form-data; name="title"\r\n\r\nHello\r\n--xroga\w+--\r\n$/);
  const long = 'x'.repeat(3000);
  assert.equal(buildCustomApiRequest(base, op('CREATE_TOKEN'), { requestBody: { text: long } }).body!.toString(), `text=${long}`);
  assert.equal(buildCustomApiRequest(base, op('FIND_THINGS'), { tags: ['a', 'b'], ids: ['1', '2'] }).url.search, '?tags=a%2Cb&ids=1&ids=2');
  const three = parseCustomApiSpec(JSON.stringify({ openapi: '3.0.0', paths: { '/list': { get: { operationId: 'listThings', parameters: [
    { name: 'created', in: 'query', style: 'deepObject', schema: { type: 'object' } }, { name: 'fields', in: 'query', explode: false, schema: { type: 'array' } },
    { name: 'filter', in: 'query', content: { 'application/json': { schema: { type: 'object' } } } }, { name: 'plain', in: 'query', schema: { type: 'array' } }] } } } })).operations[0]!;
  assert.equal(decodeURIComponent(buildCustomApiRequest(base, three, { created: { gte: 5 }, fields: ['a', 'b'], filter: { x: 1 }, plain: ['c', 'd'] }).url.search), '?created[gte]=5&fields=a,b&filter={"x":1}&plain=c&plain=d');
});

test('the start of the address comes from the description only for the host the person gave', () => {
  const base = new URL('https://api.example.com/'), with3 = (url: string, more = {}) => JSON.stringify({ openapi: '3.0.0', servers: [{ url, ...more }], paths: {} });
  assert.equal(baseWithSpecPath(base, with3('https://api.example.com/v1')), 'https://api.example.com/v1');
  assert.equal(baseWithSpecPath(base, with3('/api/{version}', { variables: { version: { default: 'v2' } } })), 'https://api.example.com/api/v2');
  assert.equal(baseWithSpecPath(base, with3('https://evil.example.net/v1')), 'https://api.example.com');
  assert.equal(baseWithSpecPath(base, with3('//evil.example.net/v1')), 'https://api.example.com');
  assert.equal(baseWithSpecPath(new URL('https://api.example.com/mine'), with3('https://api.example.com/v1')), 'https://api.example.com/mine');
  assert.equal(baseWithSpecPath(base, JSON.stringify({ swagger: '2.0', host: 'api.example.com', basePath: '/v3', paths: {} })), 'https://api.example.com/v3');
  assert.equal(baseWithSpecPath(base, JSON.stringify({ swagger: '2.0', host: 'evil.example.net', basePath: '/v3', paths: {} })), 'https://api.example.com');
  assert.equal(baseWithSpecPath(base, undefined), 'https://api.example.com');
});

const ref = (kind: string, name: string | null, ofType?: unknown) => ({ kind, name, ofType: ofType ?? null });
const must = (inner: unknown) => ref('NON_NULL', null, inner), text = ref('SCALAR', 'String'), id = ref('SCALAR', 'ID');
const listed = (inner: unknown) => ref('LIST', null, inner);
const field = (name: string, type: unknown, args: unknown[] = [], description = '') => ({ name, type, args, description });
const value = (name: string, type: unknown) => ({ name, type, defaultValue: null });
const selfDescription = JSON.stringify({ data: { __schema: { queryType: { name: 'Q' }, mutationType: { name: 'M' }, types: [
  { kind: 'OBJECT', name: 'Q', fields: [field('lamps', ref('OBJECT', 'LampConnection'), [value('first', ref('SCALAR', 'Int')), value('after', text)], 'All lamps'), field('lampCount', ref('SCALAR', 'Int'))] },
  { kind: 'OBJECT', name: 'M', fields: [field('updateLamp', ref('OBJECT', 'LampPayload'), [value('input', must(ref('INPUT_OBJECT', 'LampInput')))]), field('deleteLamp', ref('SCALAR', 'Boolean'), [value('id', must(id))]), field('chargeCard', ref('SCALAR', 'Boolean'), [])] },
  { kind: 'OBJECT', name: 'LampConnection', fields: [field('nodes', listed(ref('OBJECT', 'Lamp'))), field('pageInfo', must(ref('OBJECT', 'PageInfo'))), field('totalCount', ref('SCALAR', 'Int'))] },
  { kind: 'OBJECT', name: 'PageInfo', fields: [field('hasNextPage', ref('SCALAR', 'Boolean')), field('endCursor', text)] },
  { kind: 'OBJECT', name: 'Lamp', fields: [field('id', must(id)), field('title', text), field('maker', ref('OBJECT', 'Maker')), field('parts', listed(ref('OBJECT', 'Lamp')))] },
  { kind: 'OBJECT', name: 'Maker', fields: [field('name', text), field('lamps', ref('OBJECT', 'LampConnection'))] },
  { kind: 'OBJECT', name: 'LampPayload', fields: [field('lamp', ref('OBJECT', 'Lamp')), field('userErrors', listed(ref('OBJECT', 'Wrong')))] },
  { kind: 'OBJECT', name: 'Wrong', fields: [field('message', text)] },
  { kind: 'INPUT_OBJECT', name: 'LampInput', inputFields: [value('id', must(id)), value('color', ref('ENUM', 'Color')), value('like', ref('INPUT_OBJECT', 'LampInput'))] },
  { kind: 'ENUM', name: 'Color', enumValues: [{ name: 'RED' }, { name: 'BLUE' }] },
] } } });

test('a GraphQL API is asked for its own actions; each is classed by its words, and a read cannot carry a change', async () => {
  process.env.XROGA_CUSTOM_API = 'on';
  const context = ctx(owner);
  const { io, seen } = stubTransport([{ status: 200, body: selfDescription },
    { status: 200, body: '{"data":{"lamps":{"nodes":[{"id":1234567890123456789,"title":"A"}],"pageInfo":{"hasNextPage":true,"endCursor":"c2"}}}}' },
    { status: 200, body: '{"errors":[{"message":"Unknown field colour"}]}' }, { status: 200, body: '{"data":{"updateLamp":null},"errors":[{"message":"Not yours"}]}' }]);
  setCustomApiTransportForTests(io);
  try {
    const api = await registerCustomApi(context, { name: 'Lamps', baseUrl: 'https://api.example.com/graphql/', authStyle: 'bearer', apiKey: KEY });
    assert.equal(seen[0]!.headers.Authorization, `Bearer ${KEY}`);
    assert.deepEqual(api.operations.map(op => op.kind), ['reads', 'reads', 'asks first', 'asks first', 'not offered']);
    const run = async (key: string, args: Record<string, unknown>) => claimAndRun(context, await prepareCustomApiPlan({ context, slug: `CUSTOMAPI_${api.id}_${key}`, arguments: args, useCase: 'lamps' }));
    const read = await run('LAMPS', { first: 2 });
    assert.equal(seen[1]!.url, 'https://api.example.com/graphql/');
    assert.deepEqual(JSON.parse(seen[1]!.body!), { query: 'query ($first: Int) { lamps(first: $first) { totalCount nodes{id title maker{name}} pageInfo{hasNextPage endCursor} } }', variables: { first: 2 } });
    assert.deepEqual(read.data, { nodes: [{ id: '1234567890123456789', title: 'A' }], pageInfo: { hasNextPage: true, endCursor: 'c2' } });
    const tool = (await customApiCandidates(context, 'read', 'all lamps in Lamps')).find(one => one.slug.endsWith('_LAMPS'))!;
    assert.deepEqual(nextPage(tool.inputSchema, { first: 2 }, read.data), { first: 2, after: 'c2' });
    const refused = await run('UPDATE_LAMP', { input: { id: '1', color: 'RED' }, returnFields: '{ lamp { id } }' }).catch((error: Error & { providerMessage?: string }) => error) as Error & { providerMessage?: string };
    assert.match(refused.providerMessage!, /Unknown field colour/);
    assert.equal(JSON.parse(seen[2]!.body!).query, 'mutation ($input: LampInput!) { updateLamp(input: $input) { lamp { id } } }');
    const unsure = await run('UPDATE_LAMP', { input: { id: '1' } }).catch((error: Error & { providerMessage?: string }) => error) as Error & { providerMessage?: string };
    assert.match(unsure.message, /may not have made the change/);
    assert.equal(unsure.providerMessage, undefined);
    const calls = seen.length;
    for (const sly of ['id } } mutation { deleteLamp(id: 1) { id', 'nodes { id } } #', '""" } } mutation { x } """', 'a(b: "x\\") { id', '} {']) {
      await assert.rejects(run('LAMPS', { returnFields: sly }), /not valid/, sly);
    }
    await assert.rejects(run('DELETE_LAMP', {}), /not valid/);
    await assert.rejects(run('CHARGE_CARD', {}), /not available/);
    assert.equal(seen.length, calls);
  } finally { setCustomApiTransportForTests(); }
});

test('a GraphQL API that keeps its description to itself can still be read, and its changes ask', async () => {
  process.env.XROGA_CUSTOM_API = 'on';
  const context = ctx(owner);
  const { io, seen } = stubTransport([{ status: 413, body: '{"errors":[{"message":"too deep"}]}' }, { status: 400, body: '{"errors":[{"message":"introspection is off"}]}' }, { status: 200, body: '{"data":{"lamps":[{"id":"1"}]}}' }]);
  setCustomApiTransportForTests(io);
  try {
    const api = await registerCustomApi(context, { name: 'Closed', baseUrl: 'https://graphql.example.com', authStyle: 'none' });
    assert.deepEqual(api.operations.map(op => op.kind), ['reads', 'asks first']);
    const plan = (key: string, returnFields: string) => prepareCustomApiPlan({ context, slug: `CUSTOMAPI_${api.id}_${key}`, arguments: { returnFields }, useCase: 'lamps' });
    const read = await claimAndRun(context, await plan('GRAPHQL_READ', 'lamps(q: "a } b") { id }'));
    assert.equal(JSON.parse(seen[2]!.body!).query, 'query { lamps(q: "a } b") { id } }');
    assert.deepEqual(read.data, { lamps: [{ id: '1' }] });
    await assert.rejects(plan('GRAPHQL_CHANGE', 'chargeCard(id: "1") { id }'), /does not make payments/);
    assert.equal((await plan('GRAPHQL_CHANGE', 'renameLamp(id: "1") { id }')).risk, 'write');
  } finally { setCustomApiTransportForTests(); }
});

test('changes that a GraphQL API groups are classed one by one, and none hides in what is given back', async () => {
  process.env.XROGA_CUSTOM_API = 'on';
  const context = ctx(owner);
  const grouped = JSON.stringify({ __schema: { queryType: { name: 'Q' }, mutationType: { name: 'M' }, types: [
    { kind: 'OBJECT', name: 'Q', fields: [field('ok', text)] },
    { kind: 'OBJECT', name: 'M', fields: [field('lamps', must(ref('OBJECT', 'LampActions'))), field('lamp', ref('OBJECT', 'LampOne'), [value('id', must(id))]), field('renameLamp', ref('OBJECT', 'Lamp'), [value('id', must(id))])] },
    { kind: 'OBJECT', name: 'LampActions', fields: [field('delete', ref('OBJECT', 'Lamp'), [value('id', must(id))]), field('rename', ref('OBJECT', 'Lamp'), [value('id', must(id))]), field('chargeAll', ref('SCALAR', 'Boolean'))] },
    { kind: 'OBJECT', name: 'LampOne', fields: [field('delete', ref('SCALAR', 'Boolean')), field('refund', ref('SCALAR', 'Boolean')), field('id', id)] },
    { kind: 'OBJECT', name: 'Lamp', fields: [field('id', id), field('near', ref('OBJECT', 'Lamp'), [value('km', text)])] },
  ] } });
  const { io, seen } = stubTransport({ status: 200, body: '{"data":{"lamps":{"rename":{"id":"1"}}}}' });
  setCustomApiTransportForTests(io);
  try {
    const api = await registerCustomApi(context, { name: 'Grouped', baseUrl: 'https://api.example.com/graphql', specText: grouped, authStyle: 'none' });
    const ops = table.find(one => one.id === api.id)!.operations;
    assert.deepEqual(ops.map(op => [op.key, op.consent, op.actionClass]), [['OK', 'read', 'READ'], ['LAMPS_DELETE', 'unsure', 'DELETE'], ['LAMPS_RENAME', 'unsure', 'ADMINISTRATIVE_HIGH_RISK'],
      ['LAMPS_CHARGE_ALL', 'money', 'PURCHASE_OR_SPEND'], ['LAMP', 'asks', 'ADMINISTRATIVE_HIGH_RISK'], ['RENAME_LAMP', 'unsure', 'ADMINISTRATIVE_HIGH_RISK']]);
    const plan = (key: string, args: Record<string, unknown>) => prepareCustomApiPlan({ context, slug: `CUSTOMAPI_${api.id}_${key}`, arguments: args, useCase: 'lamps' });
    const done = await claimAndRun(context, await plan('LAMPS_RENAME', { id: '1' }));
    assert.equal(JSON.parse(seen[0]!.body!).query, 'mutation ($id: ID!) { lamps { rename(id: $id) { id near{id near{id}} } } }');
    assert.deepEqual(done.data, { id: '1' });
    assert.equal(ops.find(op => op.key === 'LAMP')!.graphql!.select, '__typename', 'nothing inside runs unasked');
    await assert.rejects(plan('LAMP', { id: '1', returnFields: 'refund' }), /does not make payments/);
    await assert.rejects(plan('RENAME_LAMP', { id: '1', returnFields: 'id near(km: "2") { id }' }), /not valid/);
    await assert.rejects(plan('RENAME_LAMP', { id: '1', returnFields: 'id near { delete }' }), /not valid/);
    assert.equal((await plan('LAMP', { id: '1', returnFields: 'id' })).risk, 'write');
  } finally { setCustomApiTransportForTests(); }
});

test('an API of which only the address is given is known by its own description, else by the public one, never by one about another host', async () => {
  process.env.XROGA_CUSTOM_API = 'on';
  const context = ctx(owner);
  const spec = (url: string, paths: string[]) => JSON.stringify({ openapi: '3.0.0', info: { title: 'x', version: '1' }, servers: [{ url }],
    paths: Object.fromEntries(paths.map(path => [path, { get: { operationId: `read ${path.split('/').pop()}`, responses: {} } }])) });
  const asked: string[] = [];
  const directory = (text: string): typeof fetch => async (input: unknown) => {
    const url = String(input); asked.push(url);
    if (url.endsWith('/providers.json')) return new Response(JSON.stringify({ data: ['example.com', 'other.org'] }));
    if (url.endsWith('/example.com.json')) return new Response(JSON.stringify({ apis: { 'example.com': { swaggerUrl: 'https://api.apis.guru/v2/specs/example.com/1/openapi.json' } } }));
    return new Response(text);
  };
  const connect = async (answer: { status: number; body: string }, listed: string, baseUrl = 'https://api.example.com') => {
    const { io, seen } = stubTransport(answer);
    setCustomApiTransportForTests({ ...io, directory: directory(listed) });
    const api = await registerCustomApi(context, { name: 'Found', baseUrl, authStyle: 'bearer', apiKey: 'k-1' });
    const row = table.find(one => one.id === api.id)!;
    return { keys: row.operations.map(op => op.key), baseUrl: row.baseUrl, paths: row.operations.map(op => op.path), seen };
  };
  try {
    const own = await connect({ status: 200, body: spec('/v2', ['/lamps']) }, '');
    assert.deepEqual([own.keys, own.baseUrl], [['READ_LAMPS'], 'https://api.example.com/v2']);
    assert.ok(own.seen.every(call => call.url.startsWith('https://api.example.com/')), 'the key stays with its address');
    const listed = await connect({ status: 404, body: '' }, spec('https://api.example.com/', ['/v3/chairs', '/v1/old']), 'https://api.example.com/v3');
    assert.deepEqual([listed.keys, listed.paths, listed.baseUrl], [['READ_CHAIRS'], ['/chairs'], 'https://api.example.com/v3']);
    assert.ok(asked.every(url => url.startsWith('https://api.apis.guru/v2/') && !url.includes('k-1')));
    for (const other of [spec('https://elsewhere.example.com/', ['/lamps']), spec('/', ['/lamps']), '<html>', 'not json: [']) {
      assert.equal((await connect({ status: 404, body: '' }, other)).keys[0], 'GET_REQUEST', 'it keeps the general operations');
    }
    asked.length = 0;
    await connect({ status: 404, body: '' }, '', 'https://api.private-company.test-host.net');
    assert.deepEqual(asked, ['https://api.apis.guru/v2/providers.json'], 'an address the directory does not list is told to nobody');
  } finally { setCustomApiTransportForTests(); }
});

test('what an API wants beside the key goes with every call, is sealed with it, and a refused key is told at once', async () => {
  process.env.XROGA_CUSTOM_API = 'on';
  const context = ctx(owner);
  const spec = JSON.stringify({ openapi: '3.0.0', info: { title: 'x', version: '1' }, paths: { '/lamps': { get: { operationId: 'list lamps', responses: {} } } } });
  const { io, seen } = stubTransport({ status: 200, body: '{"echo":"second-secret-value","v":"2024-07"}' });
  setCustomApiTransportForTests(io);
  try {
    const input = { name: 'Two keys', baseUrl: 'https://api.example.com/v1', specText: spec, authStyle: 'header' as const, authName: 'X-Key', apiKey: 'first-secret' };
    const api = await registerCustomApi(context, { ...input, moreKeys: 'X-App-Key: second-secret-value\n\naccept: application/vnd.x+json\nversion=2024-07' });
    assert.equal(api.keyRefused, undefined);
    assert.ok(!JSON.stringify([api, table.find(one => one.id === api.id)]).includes('second-secret-value'), 'sealed and never shown');
    seen.length = 0;
    const got = await claimAndRun(context, await prepareCustomApiPlan({ context, slug: `CUSTOMAPI_${api.id}_LIST_LAMPS`, arguments: {}, useCase: 'lamps' }));
    assert.equal(seen[0]!.url, 'https://api.example.com/v1/lamps?version=2024-07');
    assert.deepEqual([seen[0]!.headers['X-Key'], seen[0]!.headers['X-App-Key'], seen[0]!.headers.Accept], ['first-secret', 'second-secret-value', 'application/vnd.x+json']);
    assert.deepEqual(got.data, { echo: '[hidden]', v: '2024-07' });
    for (const moreKeys of ['no sign', 'Host: elsewhere.example.com', 'X-Empty:', 'bad name: x']) await assert.rejects(registerCustomApi(context, { ...input, moreKeys }), /own line/);
    setCustomApiTransportForTests(stubTransport({ status: 401, body: '{}' }).io);
    assert.equal((await registerCustomApi(context, input)).keyRefused, true);
  } finally { setCustomApiTransportForTests(); }
});

test('in an API with hundreds of actions the one that was meant is among the few shown to the model', async () => {
  process.env.XROGA_CUSTOM_API = 'on';
  const context = ctx('77777777-7777-4777-8777-777777777777');
  const paths: Record<string, unknown> = {};
  const add = (path: string, summary: string) => { paths[path] = { get: { summary, responses: {} } }; };
  for (let n = 0; n < 150; n += 1) add(`/part${n}/{id}/of-last/month${n}`, 'Returns the last month of the list, in the order of the account');
  for (const deeper of ['sources', 'cards', 'discount', 'tax-ids', 'balance', 'devices', 'notes', 'emails', 'visits', 'tags', 'groups', 'files', 'calls']) add(`/customers/{customer}/customer-${deeper}`, `The ${deeper} of a customer of the account`);
  add('/invoices', 'Returns invoices'); add('/customers', 'Returns customers');
  setCustomApiTransportForTests(stubTransport({ status: 200, body: '{}' }).io);
  try {
    const api = await registerCustomApi(context, { name: 'Billing', baseUrl: 'https://api.example.com', specText: JSON.stringify({ openapi: '3.0.0', info: { title: 'x', version: '1' }, paths }), authStyle: 'none' });
    const top = async (text: string) => (await customApiCandidates(context, 'read', text)).map(tool => tool.slug.replace(`CUSTOMAPI_${api.id}_`, ''));
    assert.equal((await top('unpaid invoices of the last month'))[0], 'GET_INVOICES');
    assert.equal((await top('show my latest customers'))[0], 'GET_CUSTOMERS');
  } finally { setCustomApiTransportForTests(); }
});

test('a sign-in service that reads only JSON, wants an audience and names the token its own way is signed in to', async () => {
  process.env.XROGA_CUSTOM_API = 'on';
  forgetCustomApiTokensForTests();
  const context = ctx(owner);
  setCustomApiTransportForTests(stubTransport({ status: 404, body: '{}' }).io);
  const api = await registerCustomApi(context, { name: 'Fleet', baseUrl: 'https://fleet.example.com', authStyle: 'oauth2', tokenUrl: 'https://auth.example.com/login',
    clientId: 'client-3', apiKey: 'oauth_client_secret_synthetic_3333', moreKeys: 'audience=https://fleet.example.com/' });
  const { io, seen } = stubTransport([{ status: 415, body: '' }, { status: 200, body: '{"ok":true,"data":{"accessToken":"token_inside_synthetic","expiresIn":600}}' }, { status: 200, body: '[1]' }]);
  setCustomApiTransportForTests(io);
  try {
    const got = await claimAndRun(context, await prepareCustomApiPlan({ context, slug: `CUSTOMAPI_${api.id}_GET_REQUEST`, arguments: { path: '/cars' }, useCase: 'read cars' }));
    assert.deepEqual(got.data, [1]);
    assert.match(seen[0]!.body!, /audience=https%3A%2F%2Ffleet\.example\.com%2F/);
    assert.deepEqual(JSON.parse(seen[1]!.body!), { grant_type: 'client_credentials', client_id: 'client-3', audience: 'https://fleet.example.com/', client_secret: 'oauth_client_secret_synthetic_3333' });
    assert.equal(seen[2]!.headers.Authorization, 'Bearer token_inside_synthetic');
  } finally { setCustomApiTransportForTests(); forgetCustomApiTokensForTests(); }
});

/** A small made-up internet: each address answers with a function of what it was sent. Anything else is 404. */
function net(places: Record<string, (sent: { method: string; headers: Record<string, string>; body: string; url: URL }) => Reply>) {
  const seen: Array<{ at: string; method: string; headers: Record<string, string>; body: string; url: URL }> = [];
  setCustomApiTransportForTests({ resolve: async () => [{ address: '93.184.216.34', family: 4 }], open: async (url, _lookup, _signal, method, headers, body) => {
    const sent = { at: url.origin + url.pathname, method, headers, body: body?.toString() ?? '', url };
    const reply = places[sent.at]?.(sent) ?? { status: 404, body: '{}' };
    if (places[sent.at]) seen.push(sent);
    return Object.assign(Readable.from([Buffer.from(reply.body)]) as unknown as IncomingMessage, { statusCode: reply.status, headers: { 'content-type': 'application/json', ...reply.headers } });
  } });
  return seen;
}
const ask = async (context: TenantContext, id: string, path: string) => claimAndRun(context, await prepareCustomApiPlan({ context, slug: `CUSTOMAPI_${id}_GET_REQUEST`, arguments: { path }, useCase: 'read' }));

test('a user name and password are traded for a token, in the way the service understood when it was connected', async () => {
  process.env.XROGA_CUSTOM_API = 'on';
  forgetCustomApiTokensForTests();
  const context = ctx(owner), password = 'synthetic-pass-word-1';
  let good = 'session_token_synthetic_1';
  const seen = net({
    'https://erp.example.com/login': ({ headers, body }) => (headers['Content-Type'] === 'application/json' && JSON.parse(body).password === password ? { status: 200, body: JSON.stringify({ data: { sessionId: good, expiresIn: 900 } }) } : { status: 401, body: '{}' }),
    'https://erp.example.com/stock': ({ headers }) => (headers['X-Session'] === good ? { status: 200, body: JSON.stringify([{ note: `${good} ${password}` }]) } : { status: 401, body: '{}' }),
  });
  try {
    const input = { name: 'ERP', baseUrl: 'https://erp.example.com', authStyle: 'password' as const, tokenUrl: 'https://erp.example.com/login', apiKey: password, signIn: { username: 'amina', tokenHeader: 'X-Session' } };
    await assert.rejects(registerCustomApi(context, { ...input, apiKey: 'wrong-password' }), /did not give Xroga a token \(401\)/);
    seen.length = 0;
    const api = await registerCustomApi(context, input);
    assert.ok(!JSON.stringify(table.find(row => row.id === api.id)).includes(password));
    seen.length = 0;
    const got = await ask(context, api.id, '/stock');
    assert.deepEqual(got.data, [{ note: '[hidden] [hidden]' }]);
    assert.deepEqual(seen.map(one => one.at), ['https://erp.example.com/login', 'https://erp.example.com/stock']); // no second guess
    good = 'session_token_synthetic_2'; // withdrawn before its time
    await ask(context, api.id, '/stock');
    assert.equal(seen.length, 5);
  } finally { setCustomApiTransportForTests(); forgetCustomApiTokensForTests(); }
});

test('a key file of a service is enough to sign in with a signed statement', async () => {
  process.env.XROGA_CUSTOM_API = 'on';
  forgetCustomApiTokensForTests();
  const { generateKeyPairSync } = await import('node:crypto');
  const pem = generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }) as string;
  const seen = net({
    'https://oauth.example.com/token': () => ({ status: 200, body: '{"access_token":"exchanged_token_synthetic","expires_in":3600}' }),
    'https://files.example.com/list': ({ headers }) => ({ status: headers.Authorization === 'Bearer exchanged_token_synthetic' ? 200 : 401, body: '["a"]' }),
  });
  try {
    const api = await registerCustomApi(ctx(owner), { name: 'Files', baseUrl: 'https://files.example.com', authStyle: 'jwt', scope: 'files.read',
      apiKey: JSON.stringify({ type: 'service_account', client_email: 'robot@example.com', private_key: pem, private_key_id: 'kid-1', token_uri: 'https://oauth.example.com/token' }) });
    assert.deepEqual((await ask(ctx(owner), api.id, '/list')).data, ['a']);
    const claims = JSON.parse(Buffer.from(new URLSearchParams(seen[0]!.body).get('assertion')!.split('.')[1]!, 'base64url').toString()) as Record<string, unknown>;
    assert.equal(claims.iss, 'robot@example.com'); assert.equal(claims.scope, 'files.read'); assert.equal(claims.aud, 'https://oauth.example.com/token');
  } finally { setCustomApiTransportForTests(); forgetCustomApiTokensForTests(); }
});

test('signed requests are signed anew for each call, as Amazon, OAuth 1 or the manual of the API wants it', async () => {
  process.env.XROGA_CUSTOM_API = 'on';
  const context = ctx(owner), secret = 'signing_secret_synthetic_123456';
  const echo = ({ headers, url }: { headers: Record<string, string>; url: URL }): Reply => ({ status: 200, body: JSON.stringify({ headers, query: url.search, secret }) });
  net({ 'https://b.s3.eu-west-1.amazonaws.com/x': echo, 'https://ns.example.com/x': echo, 'https://pay.example.com/x': echo });
  const read = async (id: string) => (await ask(context, id, '/x')).data as { headers: Record<string, string>; query: string; secret: string };
  try {
    const aws = await registerCustomApi(context, { name: 'Bucket', baseUrl: 'https://b.s3.eu-west-1.amazonaws.com', authStyle: 'aws', clientId: 'AKIDSYNTHETIC', apiKey: secret });
    const signed = await read(aws.id);
    assert.match(signed.headers.Authorization!, /^AWS4-HMAC-SHA256 Credential=AKIDSYNTHETIC\/\d{8}\/eu-west-1\/s3\/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/);
    assert.equal(signed.secret, '[hidden]');
    const one = await registerCustomApi(context, { name: 'Books', baseUrl: 'https://ns.example.com', authStyle: 'oauth1', clientId: 'consumer', apiKey: secret, signIn: { token: 'tok', tokenSecret: 'token_secret_synthetic', realm: '12_SB', method: 'HMAC-SHA256' } });
    assert.match((await read(one.id)).headers.Authorization!, /^OAuth realm="12_SB", oauth_consumer_key="consumer".*oauth_signature_method="HMAC-SHA256".*oauth_token="tok"/);
    const recipe = { name: 'Own', baseUrl: 'https://pay.example.com', authStyle: 'signature' as const, clientId: 'id-1', apiKey: secret };
    await assert.rejects(registerCustomApi(context, { ...recipe, signIn: { text: '{path}', lines: 'X-Key: {key}' } }), /where the signature is sent/);
    const own = await registerCustomApi(context, { ...recipe, signIn: { text: '{timestamp}{method}{pathWithQuery}{body}', lines: 'X-Key: {key}\nX-Time: {timestamp}\nX-Sign: {signature}' } });
    const sent = (await read(own.id)).headers;
    const { createHmac } = await import('node:crypto');
    assert.equal(sent['X-Sign'], createHmac('sha256', secret).update(`${sent['X-Time']}GET/x`).digest('hex'));
    assert.equal(sent['X-Key'], 'id-1');
  } finally { setCustomApiTransportForTests(); }
});

test('signing in in the browser: found by itself, good once and only for its owner, renewed by itself, and asked for again only when refused', async () => {
  process.env.XROGA_CUSTOM_API = 'on';
  forgetCustomApiTokensForTests();
  const context = ctx(owner), day = 86_400;
  let token = 0, refresh = 'refresh_synthetic_0', refuse = false;
  const seen = net({
    'https://crm.example.com/.well-known/oauth-protected-resource': () => ({ status: 200, body: '{"authorization_servers":["https://id.example.com/t1"],"scopes_supported":["people.read"]}' }),
    'https://id.example.com/.well-known/oauth-authorization-server/t1': () => ({ status: 200, body: JSON.stringify({ issuer: 'https://id.example.com/t1', authorization_endpoint: 'https://id.example.com/authorize', token_endpoint: 'https://id.example.com/token', revocation_endpoint: 'https://id.example.com/revoke', registration_endpoint: 'https://id.example.com/register' }) }),
    'https://id.example.com/revoke': () => ({ status: 503, body: '' }),
    'https://id.example.com/register': ({ body }) => ({ status: 201, body: JSON.stringify({ client_id: 'made-client', redirect_uris: JSON.parse(body).redirect_uris }) }),
    'https://id.example.com/token': ({ body }) => {
      const said = new URLSearchParams(body);
      if (refuse || said.get('grant_type') === 'refresh_token' && said.get('refresh_token') !== refresh) return { status: 400, body: '{"error":"invalid_grant"}' };
      refresh = `refresh_synthetic_${token += 1}`;
      return { status: 200, body: JSON.stringify({ access_token: `access_synthetic_${token}`, refresh_token: refresh, expires_in: day }) };
    },
    'https://crm.example.com/people': ({ headers }) => (headers.Authorization === `Bearer access_synthetic_${token}` ? { status: 200, body: '["Amina"]' } : { status: 401, body: '{}' }),
  });
  try {
    const api = await registerCustomApi(context, { name: 'CRM', baseUrl: 'https://crm.example.com', authStyle: 'browser' });
    assert.equal(api.needsSignIn, true);
    const page = new URL(api.signInUrl!);
    assert.equal(page.origin + page.pathname, 'https://id.example.com/authorize');
    assert.equal(page.searchParams.get('client_id'), 'made-client'); assert.equal(page.searchParams.get('scope'), 'people.read');
    assert.equal(page.searchParams.get('redirect_uri'), customApiReturnUrl()); assert.equal(page.searchParams.get('code_challenge_method'), 'S256');
    await assert.rejects(ask(context, api.id, '/people'), /Sign in to CRM first/);
    const state = page.searchParams.get('state')!;
    await assert.rejects(finishCustomApiSignIn(ctx(stranger), { state, code: 'c' }), /no longer valid/);
    await assert.rejects(finishCustomApiSignIn(context, { state: `${state.slice(0, -1)}!`, code: 'c' }), /no longer valid/);
    await assert.rejects(finishCustomApiSignIn(context, { state, code: 'c', issuer: 'https://evil.example.net' }), /no longer valid/);
    assert.equal((await finishCustomApiSignIn(context, { state, code: 'c', issuer: 'https://id.example.com/t1' })).needsSignIn, undefined);
    const traded = new URLSearchParams(seen.at(-1)!.body);
    assert.equal(createHash('sha256').update(traded.get('code_verifier')!).digest('base64url'), page.searchParams.get('code_challenge'));
    await assert.rejects(finishCustomApiSignIn(context, { state, code: 'c' }), /no longer valid/); // once only
    assert.ok(!/access_synthetic|refresh_synthetic/.test(JSON.stringify(table.find(row => row.id === api.id))));
    assert.deepEqual((await ask(context, api.id, '/people')).data, ['Amina']);
    // The service withdraws the token: it is renewed and the new one is kept.
    token += 1; refresh = `refresh_synthetic_${token - 1}`;
    assert.deepEqual((await ask(context, api.id, '/people')).data, ['Amina']);
    forgetCustomApiTokensForTests();
    const before = seen.length;
    await ask(context, api.id, '/people');
    assert.equal(seen.length, before + 1); // the kept token is used, nothing is renewed
    // Only a refusal asks the person again, and the page for it can be opened anew.
    refuse = true; token += 1; forgetCustomApiTokensForTests();
    await assert.rejects(ask(context, api.id, '/people'), /Sign in to CRM first/);
    assert.equal(table.find(row => row.id === api.id)!.needsSignIn, true);
    refuse = false;
    await assert.rejects(startCustomApiSignIn(ctx(stranger), api.id), /not found/);
    const again = new URL((await startCustomApiSignIn(context, api.id)).signInUrl).searchParams.get('state')!;
    await finishCustomApiSignIn(context, { state: again, code: 'c2' });
    assert.deepEqual((await ask(context, api.id, '/people')).data, ['Amina']);
    // Removing the API ends the sign-in at the service too; a stranger ends nothing.
    assert.equal(await removeCustomApi(ctx(stranger), api.id), false);
    assert.ok(!seen.some(one => one.url.pathname === '/revoke'));
    assert.equal(await removeCustomApi(context, api.id), true);
    const ended = seen.filter(one => one.url.pathname === '/revoke');
    assert.equal(ended.length, 1);
    assert.deepEqual(Object.fromEntries(new URLSearchParams(ended[0]!.body)), { token: refresh, token_type_hint: 'refresh_token', client_id: 'made-client' });
  } finally { setCustomApiTransportForTests(); forgetCustomApiTokensForTests(); }
});

test('a service that needs its own app says where to create it, and an unknown sign-in is asked for', async () => {
  process.env.XROGA_CUSTOM_API = 'on';
  net({});
  try {
    await assert.rejects(registerCustomApi(ctx(owner), { name: 'A', baseUrl: 'https://a.example.com', authStyle: 'browser' }), /Paste its sign-in address/);
    const described = JSON.stringify({ openapi: '3.0.0', paths: { '/me': { get: { operationId: 'getMe' } } }, components: { securitySchemes: { o: { type: 'oauth2', flows: { authorizationCode: { authorizationUrl: 'https://id.example.com/go', tokenUrl: '/token', scopes: { me: '' } } } } } } });
    await assert.rejects(registerCustomApi(ctx(owner), { name: 'A', baseUrl: 'https://a.example.com', authStyle: 'browser', specText: described }), /return address https:\/\/xroga\.com\/dashboard\/integrations\/api\/callback/);
    const api = await registerCustomApi(ctx(owner), { name: 'A', baseUrl: 'https://a.example.com', authStyle: 'browser', specText: described, clientId: 'mine' });
    assert.match(api.signInUrl!, /^https:\/\/id\.example\.com\/go\?.*client_id=mine.*scope=me.*access_type=offline/);
  } finally { setCustomApiTransportForTests(); }
});

test('an API that speaks XML is sent XML and its answer is read as data', async () => {
  process.env.XROGA_CUSTOM_API = 'on';
  const xmlSpec = JSON.stringify({ openapi: '3.0.0', paths: { '/pets': { post: { operationId: 'createPet', requestBody: { content: { 'application/xml': { schema: { $ref: '#/components/schemas/Pet' } } } } } } },
    components: { schemas: { Pet: { type: 'object', properties: { id: { type: 'integer', xml: { attribute: true } }, name: { type: 'string' } } } } } });
  const { operations } = parseCustomApiSpec(xmlSpec);
  const request = buildCustomApiRequest('https://xml.example.com', operations[0]!, { requestBody: { id: 4, name: 'Rex' } });
  assert.equal(request.contentType, 'application/xml');
  assert.equal(request.body!.toString(), '<?xml version="1.0" encoding="UTF-8"?><Pet id="4"><name>Rex</name></Pet>');
  net({ 'https://xml.example.com/list': () => ({ status: 200, headers: { 'content-type': 'text/xml' }, body: '<list><item>1</item><item>2</item></list>' }) });
  try {
    const api = await registerCustomApi(ctx(owner), { name: 'Xml', baseUrl: 'https://xml.example.com', authStyle: 'none' });
    assert.deepEqual((await ask(ctx(owner), api.id, '/list')).data, { list: { item: ['1', '2'] } });
  } finally { setCustomApiTransportForTests(); }
});

const described = (path: string, method: string, op: object, more: object = {}) => parseCustomApiSpec(JSON.stringify({ openapi: '3.0.0', paths: { [path]: { [method]: op } }, ...more })).operations[0]!;
const at = (op: Parameters<typeof buildCustomApiRequest>[1], args: Record<string, unknown>) => buildCustomApiRequest('https://api.example.com/v1', op, args);

test('details with names a tool may not use reach the API under their own name', () => {
  const op = described('/people', 'get', { operationId: 'listPeople', parameters: ['$filter', 'page[size]', 'expand[]', 'X-Ids', 'lang'].map(name => ({ name, in: name === 'X-Ids' ? 'header' : name === 'lang' ? 'cookie' : 'query', schema: { type: 'string' } })) });
  assert.deepEqual(Object.keys((customOperationSchema(op) as { properties: object }).properties), ['filter', 'page_size', 'expand', 'X-Ids', 'lang']);
  const { url, headers } = at(op, { filter: 'age gt 3', page_size: 5, 'expand[]': ['a', 'b'], 'X-Ids': [1, 2], lang: 'de; x' });
  assert.deepEqual([...url.searchParams], [['$filter', 'age gt 3'], ['page[size]', '5'], ['expand[]', 'a'], ['expand[]', 'b']]);
  assert.deepEqual(headers, { 'X-Ids': '1,2', Cookie: 'lang=de%3B%20x' });
});

test('a detail under another spelling or one level off goes to its place, and a wrong one is named', () => {
  const op = described('/customers/{customer_id}/notes', 'post', { operationId: 'addNote', parameters: [{ name: 'customer_id', in: 'path', required: true, schema: { type: 'string' } }],
    requestBody: { required: true, content: { 'application/vnd.api+json': { schema: { type: 'object', required: ['id', 'text'], properties: { id: { type: 'string', readOnly: true }, text: { type: 'string' }, dueDate: { type: 'string' } } } } } } });
  const good = at(op, { customer_id: 'c1', requestBody: { text: 'hi', dueDate: 'May' } });
  assert.equal(good.contentType, 'application/vnd.api+json');
  for (const args of [{ customerId: 'c1', text: 'hi', due_date: 'May' }, { requestBody: { text: 'hi', dueDate: 'May', customerId: 'c1' } }]) {
    const got = at(op, args);
    assert.equal(got.url.href, good.url.href); assert.deepEqual(JSON.parse(got.body!.toString()), JSON.parse(good.body!.toString()));
  }
  assert.deepEqual((op.body!.schema as { required: string[]; properties: object }).required, ['text']);
  assert.throws(() => at(op, { customer_id: 'c1', colour: 'red', requestBody: { text: 'x' } }), /no "colour". It takes: customer_id, requestBody/);
  assert.throws(() => at(op, { requestBody: { text: 'x' } }), /missing: customer_id/);
});

test('fixed queries, lists and wide values in a path are written as described and never leave the API', () => {
  const list = described('/{ids}/show?type=short', 'get', { operationId: 'show', parameters: [{ name: 'ids', in: 'path', required: true, schema: { type: 'array' } }] });
  assert.equal(at(list, { ids: ['a/b', 'c'] }).url.href, 'https://api.example.com/v1/a%2Fb,c/show?type=short');
  const wide = described('/{+name}', 'get', { operationId: 'getOne', parameters: [{ name: 'name', in: 'path', required: true, schema: { type: 'string' } }] });
  assert.equal(at(wide, { name: 'projects/p 1/items' }).url.pathname, '/v1/projects/p%201/items');
  for (const name of ['a/../../x', '../x', 'a//b', './a']) assert.throws(() => at(wide, { name }), /missing/);
  const own = described('/x', 'get', { operationId: 'x', parameters: [{ name: 'n', in: 'query', required: true, schema: { type: 'integer' } }] });
  assert.equal(own.parameters[0]!.required, true);
});

test('the kinds of one thing bring their own fields', () => {
  const op = described('/pets', 'post', { operationId: 'addPet', requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/Pet' } } } } },
    { components: { schemas: { Pet: { type: 'object', properties: { kind: { type: 'string' } }, discriminator: { propertyName: 'kind', mapping: { cat: 'Cat', dog: '#/components/schemas/Dog' } } },
      Cat: { allOf: [{ $ref: '#/components/schemas/Pet' }, { type: 'object', properties: { lives: { type: 'integer' } } }] }, Dog: { type: 'object', properties: { tricks: { type: 'string' } } } } } });
  assert.match(JSON.stringify(op.body!.schema), /"lives"/); assert.match(JSON.stringify(op.body!.schema), /"tricks"/);
});

test('an API without a description asks before every change and never makes a payment, whatever the address hides', () => {
  const by = Object.fromEntries(parseCustomApiSpec(undefined).operations.map(op => [op.key, op]));
  const call = (key: string, args: Record<string, unknown>) => operationForCall(by[key]!, args);
  assert.deepEqual(Object.values(by).map(op => op.consent), ['read', 'unsure', 'unsure', 'unsure']);
  for (const path of ['/refunds', '/v1/charges', '/%72efunds', '/customers/9/createPayment']) assert.equal(call('CREATE_REQUEST', { path }).consent, 'money', path);
  assert.equal(call('CREATE_REQUEST', { path: '/rpc', requestBody: { method: 'refundCard' } }).consent, 'money');
  assert.equal(call('CREATE_REQUEST', { path: '/notes' }).consent, 'unsure');
  assert.equal(call('CREATE_REQUEST', { path: '/messages' }).actionClass, 'SEND_COMMUNICATION');
  assert.equal(call('GET_REQUEST', { path: '/tickets' }).consent, 'read');
  assert.equal(call('GET_REQUEST', { path: '/tickets/7/delete' }).consent, 'asks');
  assert.equal(call('GET_REQUEST', { path: '/do', query: { action: 'sendAll' } }).consent, 'asks');
  assert.match(call('CREATE_REQUEST', { path: '/notes' }).summary, /Create something at \/notes/);
});

test('without a description, Full access still shows the card and a payment is refused before anything is stored', async () => {
  process.env.XROGA_CUSTOM_API = 'on';
  try {
    const context = ctx(owner);
    const api = await registerCustomApi(context, { name: 'Bare', baseUrl: 'https://api.example.com/v1', authStyle: 'bearer', apiKey: KEY });
    const slug = `CUSTOMAPI_${api.id}_CREATE_REQUEST`;
    const plan = await prepareCustomApiPlan({ context, slug, arguments: { path: '/notes', requestBody: { text: 'hi' } }, useCase: 'add a note' });
    assert.equal(runsWithoutAsking(plan, 'full_access'), false);
    assert.match(plan.summary, /\/notes/);
    await assert.rejects(prepareCustomApiPlan({ context, slug, arguments: { path: '/refunds' }, useCase: 'refund it' }), /does not make payments/);
  } finally { process.env.XROGA_CUSTOM_API = 'off'; }
});

test('six calls counted at once all go through, and only a limit the person set stops one', async () => {
  const row = { id: '1', dailyCallLimit: null, callsDay: null, callsCount: 0, revokedAt: null } as unknown as CustomApiRow;
  const never = async () => { throw new Error('no database call without a limit'); };
  assert.equal(await countCall(row, never, never), true);
  let saved = { ...row, dailyCallLimit: 7 };
  const once = () => countCall({ ...saved }, async () => ({ ...saved }), async (current, today, used) => {
    await new Promise(resolve => setImmediate(resolve));
    if (current.callsCount !== saved.callsCount) return false;
    saved = { ...saved, callsDay: today, callsCount: used + 1 }; return true;
  });
  assert.deepEqual(await Promise.all(Array.from({ length: 6 }, once)), Array(6).fill(true));
  assert.equal(saved.callsCount, 6);
  assert.equal(await once(), true);
  assert.equal(await once(), false);
  saved = { ...saved, callsCount: 0, revokedAt: 'now' };
  await assert.rejects(once(), /no longer allowed/);
});

test('a request for another app is never answered by an unrelated API of the person', () => {
  const tool = (key: string, name: string) => ({ slug: `CUSTOMAPI_1234567890_${key}`, toolkit: 'customapi_1234567890', name, risk: 'read' as const, requiresConfirmation: true });
  const orders = tool('LIST_ORDERS', 'Lamp Shop: List recent orders'), any = tool('GET_REQUEST', 'Lamp Shop: Read data from a path of this API');
  const fits = (text: string, app?: string) => fittingCustomTools([orders, any], text, app).length;
  assert.equal(fits('list my recent emails in Gmail', 'gmail'), 0);
  assert.equal(fits('list my recent emails'), 0);
  assert.equal(fits('which orders came in today'), 1);
  assert.equal(fits('show the orders in Shopify', 'shopify'), 0);
  assert.equal(fits('check Lamp Shop and put it in Gmail', 'gmail'), 2);
});

test('without a description each call is classed by its own path and body: payments refused, deletes and sends ask', async () => {
  process.env.XROGA_CUSTOM_API = 'on';
  const [get, post, patch, del] = parseCustomApiSpec(undefined).operations as [CustomApiOperation, CustomApiOperation, CustomApiOperation, CustomApiOperation];
  const cls = (op: CustomApiOperation, args: Record<string, unknown>) => effectiveCustomOperation(op, args).consent;
  // The probes from the security review: none of these may run without asking any more.
  assert.equal(cls(post, { path: '/v1/charges' }), 'money');
  assert.equal(cls(post, { path: '/v1/refunds' }), 'money');
  assert.equal(cls(post, { path: '/v1/ch%61rges' }), 'money', 'percent-encoding does not hide a word');
  assert.equal(cls(post, { path: '/v1/actions', requestBody: { type: 'payment' } }), 'money', 'body words count too');
  assert.equal(cls(post, { path: '/v1/users/42/delete' }), 'unsure');
  assert.equal(cls(post, { path: '/v1/messages/send' }), 'unsure');
  assert.equal(cls(post, { path: '/v1/notes', requestBody: { title: 'x' } }), 'unsure', 'an unknown write asks every time');
  assert.equal(cls(patch, { path: '/v1/notes/1' }), 'unsure');
  assert.equal(cls(del, { path: '/v1/notes/1' }), 'unsure');
  assert.equal(cls(get, { path: '/v1/users/42/delete' }), 'asks');
  assert.equal(cls(get, { path: '/v1/charges/pay' }), 'money');
  assert.equal(cls(get, { path: '/v1/notes', query: { limit: 5 } }), 'read');

  const context = ctx(owner);
  const api = await registerCustomApi(context, { name: 'Bare', baseUrl: 'https://bare.example.com', authStyle: 'none' });
  const slug = (key: string) => `CUSTOMAPI_${api.id}_${key}`;
  await assert.rejects(prepareCustomApiPlan({ context, slug: slug('CREATE_REQUEST'), arguments: { path: '/v1/charges', requestBody: { amount: 5 } }, useCase: 'x' }), /does not make payments/);
  await assert.rejects(prepareCustomApiPlan({ context, slug: slug('CREATE_REQUEST'), arguments: { path: '/v1/refunds' }, useCase: 'x' }), /does not make payments/);
  const remove = await prepareCustomApiPlan({ context, slug: slug('CREATE_REQUEST'), arguments: { path: '/v1/users/42/delete' }, useCase: 'x' });
  const send = await prepareCustomApiPlan({ context, slug: slug('CREATE_REQUEST'), arguments: { path: '/v1/messages/send' }, useCase: 'x' });
  const getDelete = await prepareCustomApiPlan({ context, slug: slug('GET_REQUEST'), arguments: { path: '/v1/users/42/delete' }, useCase: 'x' });
  for (const plan of [remove, send]) {
    assert.deepEqual(plan.requiredScopes, ['customapi:unsure']);
    assert.equal(runsWithoutAsking(plan, 'full_access'), false);
    assert.equal(runsWithoutAsking(plan, 'no_ask'), false, 'an unrecognised change asks even when only money would');
  }
  assert.deepEqual(getDelete.requiredScopes, ['customapi:asks']);
  assert.equal(runsWithoutAsking(getDelete, 'full_access'), false);
  const read = await prepareCustomApiPlan({ context, slug: slug('GET_REQUEST'), arguments: { path: '/v1/notes' }, useCase: 'x' });
  assert.deepEqual(read.requiredScopes, ['customapi:read']);

  // A plan whose path is changed after approval no longer matches its bound class and is refused before any request.
  const { actionPlanDigest } = await import('./businessAction.js');
  const { planDigest: _old, ...unsigned } = { ...read, arguments: { path: '/v1/charges/pay' } };
  const { io, seen } = stubTransport({ status: 200, body: '{}' });
  setCustomApiTransportForTests(io);
  try { await assert.rejects(claimAndRun(context, { ...unsigned, planDigest: actionPlanDigest(unsigned) }), /no longer allowed/); }
  finally { setCustomApiTransportForTests(); }
  assert.equal(seen.length, 0);
});

test('a small description whose definitions repeat into each other cannot grow without bound', () => {
  // Each level refers to the one below 60 times, so expanding every use multiplies the size per level.
  const schemas: Record<string, unknown> = { L0: { type: 'string', description: 'x'.repeat(200) } };
  for (let level = 1; level <= 4; level += 1) {
    schemas[`L${level}`] = { type: 'object', properties: Object.fromEntries(Array.from({ length: 60 }, (_v, i) => [`p${i}`, { $ref: `#/components/schemas/L${level - 1}` }])) };
  }
  const bomb = JSON.stringify({ openapi: '3.0.0', components: { schemas }, paths: { '/x': { post: { operationId: 'makeX',
    requestBody: { content: { 'application/json': { schema: { $ref: "#/components/schemas/L4" } } } } } } } });
  assert.ok(bomb.length < 16000, "a few kilobytes in");
  const started = Date.now();
  assert.throws(() => parseCustomApiSpec(bomb), /too complex/);
  assert.ok(Date.now() - started < 2000, 'refused quickly');
  // An ordinary description with shared definitions still reads.
  const ok = JSON.stringify({ openapi: '3.0.0', components: { schemas: { Item: { type: 'object', properties: { title: { type: 'string' } } } } },
    paths: Object.fromEntries(Array.from({ length: 200 }, (_v, i) => [`/items${i}`, { post: { operationId: `createItem${i}`,
      requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/Item' } } } } } }])) });
  assert.equal(parseCustomApiSpec(ok).operations.length, 200);
});

test('second review: hidden money in a generic call is refused, and other generic writes ask even when only money would', () => {
  const [get, post] = parseCustomApiSpec(undefined).operations as [CustomApiOperation, CustomApiOperation];
  const cls = (op: CustomApiOperation, args: Record<string, unknown>) => effectiveCustomOperation(op, args).consent;
  // Each probe from the second review: refused, or asking every time, never run unasked.
  assert.equal(cls(post, { path: '/v1/notes', requestBody: { item: { kind: 'refund' } } }), 'money', 'nested');
  assert.equal(cls(post, { path: '/v1/notes', requestBody: { steps: ['create', 'refund'] } }), 'money', 'in a list');
  assert.equal(cls(post, { path: '/v1/notes', requestBody: { text: 'please refund order 7' } }), 'money', 'in text');
  const wide = Object.fromEntries(Array.from({ length: 70 }, (_v, i) => [`k${i}`, i === 61 ? 'refund' : 'x']));
  assert.equal(cls(post, { path: '/v1/notes', requestBody: wide }), 'money', 'the 61st key');
  assert.equal(cls(post, { path: '/v1/notes', requestBody: { text: `${'x '.repeat(150)}refund` } }), 'money', 'past 200 characters');
  assert.equal(cls(post, { path: '/graphql', requestBody: { query: 'mutation { refund(id: 1) { id } }' } }), 'money', 'GraphQL text');
  assert.equal(cls(post, { path: '/v1/createcharge' }), 'unsure', 'a money word inside another word asks every time');
  assert.equal(cls(post, { path: '/v1/withdrawals' }), 'money');
  assert.equal(cls(post, { path: '/v1/%2563harges' }), 'money', 'double percent-encoding');
  assert.equal(cls(get, { path: '/v1/createcharge' }), 'unsure');
  assert.equal(cls(get, { path: '/v1/charges' }), 'read', 'listing charges is a read');
  const huge = { path: '/v1/notes', requestBody: { text: 'x'.repeat(300_000) } };
  assert.equal(cls(post, huge), 'unsure', 'a call too large to read whole asks');
  for (const args of [{ path: '/v1/createcharge' }, { path: '/v1/notes', requestBody: { title: 'x' } }, huge]) {
    const consent = cls(post, args);
    const plan = { toolkit: 'customapi_1234567890', toolSlug: 'CUSTOMAPI_1234567890_CREATE_REQUEST', risk: 'write' as const, arguments: args, requiredScopes: [`customapi:${consent}`] };
    assert.equal(runsWithoutAsking(plan, 'no_ask'), false);
    assert.equal(runsWithoutAsking(plan, 'full_access'), false);
  }
});

test('second review: with a description, a call can only raise its class, and GraphQL or RPC calls always ask', () => {
  const described = parseCustomApiSpec(JSON.stringify({ openapi: '3.0.0', paths: {
    '/graphql': { post: { operationId: 'runQuery', requestBody: { content: { 'application/json': { schema: { type: 'object' } } } } } },
    '/actions/{name}': { post: { operationId: 'runAction', parameters: [{ name: 'name', in: 'path', required: true, schema: { type: 'string' } }],
      requestBody: { content: { 'application/json': { schema: { type: 'object' } } } } } },
    '/notes': { post: { operationId: 'createNote', requestBody: { content: { 'application/json': { schema: { type: 'object' } } } } },
      get: { operationId: 'listNotes', parameters: [{ name: 'filter', in: 'query', schema: { type: 'string' } }] } },
    '/notes/{id}': { patch: { operationId: 'updateNote', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }],
      requestBody: { content: { 'application/json': { schema: { type: 'object' } } } } } },
  } })).operations;
  const op = (key: string) => described.find(item => item.key === key)!;
  const cls = (key: string, args: Record<string, unknown>) => effectiveCustomOperation(op(key), args).consent;
  // The review's probes.
  assert.equal(cls('RUN_QUERY', { requestBody: { query: 'mutation { refund(id: 1) { id } }' } }), 'money');
  assert.equal(cls('RUN_ACTION', { name: 'refund', requestBody: {} }), 'money');
  assert.equal(cls('RUN_ACTION', { name: 'delete-user', requestBody: {} }), 'unsure');
  // GraphQL and command operations always ask, even with nothing alarming in them.
  assert.equal(cls('RUN_QUERY', { requestBody: { query: 'mutation { createNote(title: "x") { id } }' } }), 'unsure');
  assert.equal(cls('RUN_ACTION', { name: 'archive', requestBody: {} }), 'unsure');
  // Ordinary described calls keep their class; field names and everyday words do not raise them.
  assert.equal(op('CREATE_NOTE').consent, 'everyday');
  assert.equal(cls('CREATE_NOTE', { requestBody: { title: 'Lamp', order: 2, email: 'x' } }), 'everyday');
  assert.equal(cls('LIST_NOTES', { filter: 'recent' }), 'read');
  // Values can only raise: a delete or send word in a value asks, a refund value is refused, a money word inside asks always.
  assert.equal(cls('UPDATE_NOTE', { id: 'delete', requestBody: {} }), 'asks');
  assert.equal(cls('UPDATE_NOTE', { id: '1', requestBody: { status: 'refund' } }), 'unsure', 'free body text asks rather than being refused');
  assert.equal(cls('UPDATE_NOTE', { id: '1', requestBody: { status: 'refunded' } }), 'unsure');
  assert.equal(cls('LIST_NOTES', { filter: 'delete' }), 'asks');
  const plan = (key: string, args: Record<string, unknown>) => ({ toolkit: 'customapi_1234567890', toolSlug: `CUSTOMAPI_1234567890_${key}`, risk: 'write' as const,
    arguments: args, requiredScopes: [`customapi:${cls(key, args)}`] });
  assert.equal(runsWithoutAsking(plan('RUN_QUERY', { requestBody: { query: 'mutation { createNote { id } }' } }), 'full_access'), false);
  assert.equal(runsWithoutAsking(plan('RUN_ACTION', { name: 'delete-user', requestBody: {} }), 'full_access'), false);
  assert.equal(runsWithoutAsking(plan('CREATE_NOTE', { requestBody: { title: 'Lamp' } }), 'full_access'), true);
});

test('follow-ups: a GET that disables or approves asks, and one oversized operation is left out instead of refusing the file', () => {
  const get = parseCustomApiSpec(undefined).operations[0] as CustomApiOperation;
  assert.equal(effectiveCustomOperation(get, { path: '/v1/users/1/disable' }).consent, 'asks');
  assert.equal(effectiveCustomOperation(get, { path: '/v1/requests/7/approve' }).consent, 'asks');
  assert.equal(effectiveCustomOperation(get, { path: '/v1/users/active' }).consent, 'read');
  const schemas: Record<string, unknown> = { L0: { type: 'string', description: 'x'.repeat(200) } };
  for (let level = 1; level <= 4; level += 1) {
    schemas[`L${level}`] = { type: 'object', properties: Object.fromEntries(Array.from({ length: 60 }, (_v, i) => [`p${i}`, { $ref: `#/components/schemas/L${level - 1}` }])) };
  }
  const body = (ref: string) => ({ content: { 'application/json': { schema: { $ref: ref } } } });
  const mixed = JSON.stringify({ openapi: '3.0.0', components: { schemas }, paths: {
    '/huge': { post: { operationId: 'makeHuge', requestBody: body('#/components/schemas/L4') } },
    '/notes': { post: { operationId: 'createNote', requestBody: body('#/components/schemas/L1') } },
  } });
  assert.deepEqual(parseCustomApiSpec(mixed).operations.map(op => op.key), ['CREATE_NOTE']);
});

test('third review: described withdrawals, deposits and joined money words never run unasked, and money-named fields ask', () => {
  const body = { content: { 'application/json': { schema: { type: 'object' } } } };
  const name = [{ name: 'name', in: 'path', required: true, schema: { type: 'string' } }];
  const ops = parseCustomApiSpec(JSON.stringify({ openapi: '3.0.0', paths: {
    '/withdrawals': { post: { operationId: 'makeWithdrawal', requestBody: body } },
    '/deposits': { post: { operationId: 'makeDeposit', requestBody: body } },
    '/createcharge': { post: { operationId: 'createcharge', requestBody: body } },
    '/accounts/{name}/withdraw': { post: { operationId: 'accountOut', parameters: name, requestBody: body } },
    '/contacts/{name}': { patch: { operationId: 'updateContact', parameters: name, requestBody: body } },
  } })).operations;
  const op = (key: string) => ops.find(item => item.key === key)!;
  assert.equal(op('MAKE_WITHDRAWAL').consent, 'money');
  assert.equal(op('MAKE_DEPOSIT').consent, 'money');
  assert.equal(op('CREATECHARGE').consent, 'unsure');
  assert.equal(op('ACCOUNT_OUT').consent, 'money');
  // A row saved before these words were known is classed again when called.
  const saved = (key: string): CustomApiOperation => ({ ...op(key), consent: 'everyday', actionClass: 'CREATE' });
  assert.equal(effectiveCustomOperation(saved('MAKE_WITHDRAWAL'), { requestBody: {} }).consent, 'money');
  assert.equal(effectiveCustomOperation(saved('CREATECHARGE'), { requestBody: {} }).consent, 'unsure');
  assert.equal(effectiveCustomOperation(saved('ACCOUNT_OUT'), { name: 'a', requestBody: {} }).consent, 'money');
  const update = op('UPDATE_CONTACT');
  assert.equal(update.consent, 'everyday');
  for (const requestBody of [{ refund: true }, { refund_amount: 500 }, { charge_now: true }, { payNow: true }]) {
    const consent = effectiveCustomOperation(update, { name: 'a', requestBody }).consent;
    assert.equal(consent, 'unsure', JSON.stringify(requestBody));
    const plan = { toolkit: 'customapi_1234567890', toolSlug: 'CUSTOMAPI_1234567890_UPDATE_CONTACT', risk: 'write' as const, arguments: { name: 'a', requestBody }, requiredScopes: [`customapi:${consent}`] };
    assert.equal(runsWithoutAsking(plan, 'no_ask'), false);
    assert.equal(runsWithoutAsking(plan, 'full_access'), false);
  }
  assert.equal(effectiveCustomOperation(update, { name: 'a', requestBody: { order: 2, email: 'x', title: 'y' } }).consent, 'everyday');
  const get = parseCustomApiSpec(undefined).operations[0] as CustomApiOperation;
  assert.equal(effectiveCustomOperation(get, { path: '/u/1/disable' }).consent, 'asks');
});

test('fourth review: money under other names is refused, and a change carrying an amount or currency asks every time', () => {
  const body = { content: { 'application/json': { schema: { type: 'object' } } } };
  const ops = parseCustomApiSpec(JSON.stringify({ openapi: '3.0.0', paths: {
    '/wallet/top-up': { post: { operationId: 'walletTopUp', requestBody: body } },
    '/wallet/funding': { post: { operationId: 'addFunding', requestBody: body } },
    '/notes': { post: { operationId: 'createNote', requestBody: body } },
    '/screenshots': { post: { operationId: 'captureScreenshot', requestBody: body } },
    '/wallets': { get: { operationId: 'listWallets' } },
  } })).operations;
  const op = (key: string) => ops.find(item => item.key === key)!;
  assert.equal(op('WALLET_TOP_UP').consent, 'money');
  assert.equal(op('ADD_FUNDING').consent, 'money');
  assert.equal(op('CAPTURE_SCREENSHOT').consent, 'unsure', 'not money, but an unknown action: it asks');
  assert.equal(op('LIST_WALLETS').consent, 'read');
  const note = op('CREATE_NOTE');
  for (const requestBody of [{ amount: 500 }, { currency: 'USD', title: 'x' }, { item: { price: 3 } }]) {
    assert.equal(effectiveCustomOperation(note, { requestBody }).consent, 'unsure', JSON.stringify(requestBody));
  }
  assert.equal(effectiveCustomOperation(note, { requestBody: { title: 'Lamp', order: 1 } }).consent, 'everyday');
  assert.equal(effectiveCustomOperation(note, { requestBody: { text: 'please top up my wallet' } }).consent, 'unsure');
  assert.equal(effectiveCustomOperation(note, { requestBody: { title: 'Pay rent' } }).consent, 'unsure', 'a note about money asks, it is not refused');
  // The reviewer's probes: described POST /wallet/topup with an amount, and POST /fundings.
  const more = parseCustomApiSpec(JSON.stringify({ openapi: '3.0.0', paths: {
    '/wallet/topup': { post: { operationId: 'topup', requestBody: body } },
    '/fundings': { post: { operationId: 'createFunding', requestBody: body } },
    '/settle': { post: { operationId: 'settleUp', requestBody: body } },
    '/notes/{id}': { patch: { operationId: 'editNote', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } },
      { name: 'total', in: 'query', schema: { type: 'string' } }] } },
  } })).operations;
  assert.deepEqual(more.map(item => [item.key, item.consent]), [['TOPUP', 'money'], ['CREATE_FUNDING', 'money'], ['SETTLE_UP', 'money'], ['EDIT_NOTE', 'everyday']]);
  assert.equal(effectiveCustomOperation(more[3]!, { id: '1', total: '9' }).consent, 'unsure', 'a query field named total asks');
  assert.equal(effectiveCustomOperation(more[3]!, { id: '1' }).consent, 'everyday');
  const [, post] = parseCustomApiSpec(undefined).operations as [CustomApiOperation, CustomApiOperation];
  assert.equal(effectiveCustomOperation(post, { path: '/v1/wallet/topup' }).consent, 'money');
});

test('independent review: spending GETs and command words ask, ordinary lists stay reads', async () => {
  const body = { content: { 'application/json': { schema: { type: 'object' } } } };
  const q = (name: string) => ({ name, in: 'query', schema: { type: 'string' } });
  const ops = parseCustomApiSpec(JSON.stringify({ openapi: '3.0.0', paths: {
    '/trade/buy': { get: { operationId: 'buyStock', parameters: [q('symbol')] } },
    '/bets/place': { get: { operationId: 'placeBet' } },
    '/orders': { get: { operationId: 'listOrders' } }, '/trades': { get: { operationId: 'listTrades' } }, '/bets': { get: { operationId: 'listBets' } },
    '/search': { get: { operationId: 'searchProducts', parameters: [q('query')] } },
    '/tasks': { post: { operationId: 'createTask', parameters: [q('action'), q('do')], requestBody: body } },
    '/trades/new': { post: { operationId: 'createTrade', requestBody: body } },
    '/entries': { post: { operationId: 'createEntry', summary: 'ادائیگی', requestBody: body } },
  } })).operations;
  const op = (key: string) => ops.find(item => item.key === key)!;
  assert.equal(op('BUY_STOCK').consent, 'unsure');
  assert.equal(op('PLACE_BET').consent, 'unsure');
  assert.ok(['unsure', 'money'].includes(op('CREATE_TRADE').consent), 'a trade is never an everyday edit');
  assert.equal(op('CREATE_ENTRY').consent, 'unsure', 'another script cannot be shown harmless');
  for (const key of ['LIST_ORDERS', 'LIST_TRADES', 'LIST_BETS', 'SEARCH_PRODUCTS']) assert.equal(op(key).consent, 'read', key);
  assert.equal(effectiveCustomOperation(op('SEARCH_PRODUCTS'), { query: 'buy shoes' }).consent, 'read');
  assert.equal(effectiveCustomOperation({ ...op('BUY_STOCK'), consent: 'read', actionClass: 'READ' }, {}).consent, 'unsure');
  const task = op('CREATE_TASK');
  for (const args of [{ action: 'trade' }, { do: 'upgrade' }]) {
    const found = effectiveCustomOperation(task, { ...args, requestBody: {} });
    assert.equal(found.consent, 'unsure', JSON.stringify(args));
    const plan = { toolkit: 'customapi_1234567890', toolSlug: 'CUSTOMAPI_1234567890_CREATE_TASK', risk: 'write' as const, arguments: args, requiredScopes: ['customapi:unsure'] };
    assert.equal(runsWithoutAsking(plan, 'no_ask'), false);
  }
  assert.equal(effectiveCustomOperation(task, { requestBody: { title: 'x' } }).consent, 'everyday');
});

test('a slow YAML description is stopped instead of holding the server', async () => {
  const many = (count: number) => 'x: &a 1\nopenapi: 3.0.0\npaths:\n' + Array.from({ length: count }, (_v, i) => `  /p${i}:\n    get:\n      operationId: op${i}\n`).join('');
  // The server keeps answering while the worker reads.
  let ticks = 0;
  const clock = setInterval(() => { ticks += 1; }, 20);
  try { await assert.rejects(describeSafely({ text: many(55_000) }, 1_500), /took too long/); } finally { clearInterval(clock); }
  assert.ok(ticks > 20, `the main thread stayed free (${ticks} ticks)`);
  assert.equal((await describeSafely({ text: many(5) }))!.operations.length, 5);
});

test('review 2026-12-26: another spelling or level of an argument is classed as it will be sent', () => {
  const ops = parseCustomApiSpec(JSON.stringify({ openapi: '3.0.0', paths: {
    '/notes/{id}': { patch: { operationId: 'updateNote', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }, { name: 'action', in: 'query', schema: { type: 'string' } }],
      requestBody: { content: { 'application/json': { schema: { type: 'object', properties: { title: { type: 'string' }, amount: { type: 'number' } } } } } } } },
    '/lists/{list}': { post: { operationId: 'addToList', parameters: [{ name: 'list', in: 'path', required: true, schema: { type: 'string' } }] } },
  } })).operations;
  const note = ops.find(one => one.key === 'UPDATE_NOTE')!, list = ops.find(one => one.key === 'ADD_TO_LIST')!;
  for (const args of [{ id: '1', amount: 500 }, { id: '1', Action: 'trade' }]) assert.equal(effectiveCustomOperation(note, args).consent, 'unsure', JSON.stringify(args));
  assert.equal(effectiveCustomOperation(list, { List: 'buy' }).consent, 'money');
  assert.equal(effectiveCustomOperation(note, { id: '1', title: 'x' }).consent, 'everyday');
  const move = MAILBOX_OPERATIONS.find(one => one.key === 'MOVE_EMAILS')!;
  for (const args of [{ ids: [1], toFolder: 'Trash' }, { ids: [1], to_folder: 'Deleted Items' }, { ids: [1], to_folder: 'Junk' }]) assert.equal(effectiveCustomOperation(move, args).consent, 'asks', JSON.stringify(args));
  assert.equal(effectiveCustomOperation(move, { ids: [1], to_folder: 'Receipts' }).consent, 'everyday');
});

test('review 2026-12-26: hostile answers and descriptions do not hold the server', async () => {
  const quick = (label: string, run: () => void) => { const start = Date.now(); run(); assert.ok(Date.now() - start < 5_000, `${label}: ${Date.now() - start} ms`); };
  quick('form-shaped answer', () => { answerData({ contentType: 'text/plain', text: 'a=1' + '&b='.repeat(5_000) + ' <' }); });
  quick('XML answer', () => { xmlToData('<a ' + 'x'.repeat(200_000) + '>1</a>'); });
  const groups = JSON.stringify({ __schema: { mutationType: { name: 'M' }, types: [{ kind: 'OBJECT', name: 'M', fields: [
    { name: 'leaf', args: [{ name: 'a', type: { kind: 'SCALAR', name: 'String' } }], type: { kind: 'SCALAR', name: 'String' } },
    ...Array.from({ length: 30 }, (_v, i) => ({ name: 'g' + i, args: [], type: { kind: 'OBJECT', name: 'M' } }))] }] } });
  quick('GraphQL groups', () => { try { parseCustomApiSpec(groups); } catch { /* refused is fine */ } });
  // A large file that takes long to read is read in the worker, which is ended; the server keeps answering.
  const long = JSON.stringify({ openapi: '3.0.0', components: { x: { description: 'd '.repeat(1_000_000) } }, paths: Object.fromEntries(Array.from({ length: 2_000 }, (_v, i) => ['/p' + i, { $ref: '#/components/x' }])) });
  let last = Date.now(), stalled = 0;
  const clock = setInterval(() => { stalled = Math.max(stalled, Date.now() - last); last = Date.now(); }, 20);
  try { await assert.rejects(describeSafely({ text: long }, 1_500), /too long|No usable operations/); } finally { clearInterval(clock); }
  assert.ok(stalled < 3_000, `main thread stalled ${stalled} ms`);
});

test('review 2026-12-26: a few kilobytes of braces or a huge GraphQL answer cannot hold the server', async () => {
  const long = '{'.repeat(60_000);
  let at = performance.now();
  wordsOf(long);
  assert.ok(performance.now() - at < 1000);
  const text = JSON.stringify({ openapi: '3.0.0', paths: { '/a': { post: { operationId: 'addNote' + 'x'.repeat(5000) + 'DeleteAll' } } } });
  assert.equal((await describeSafely({ text }))!.operations[0]!.consent, 'unsure');
  const enums = { kind: 'ENUM', name: 'E', enumValues: Array.from({ length: 300_000 }, (_v, i) => ({ name: 'V' + i })) };
  const groups = Array.from({ length: 16 }, (_v, i) => ({ name: 'g' + i, args: [], type: { kind: 'OBJECT', name: 'M' } }));
  const leaf = { name: 'leaf', args: [{ name: 'a', type: { kind: 'ENUM', name: 'E' } }], type: { kind: 'SCALAR', name: 'String' } };
  const schema = JSON.stringify({ __schema: { mutationType: { name: 'M' }, types: [{ kind: 'OBJECT', name: 'M', fields: [leaf, ...groups] }, enums] } });
  await assert.rejects(describeSafely({ text: schema }), { code: 'CUSTOM_API_SPEC_TOO_COMPLEX' });
});
