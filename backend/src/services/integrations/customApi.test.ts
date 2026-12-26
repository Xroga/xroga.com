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
  applyCustomApiAuth, buildCustomApiRequest, classifyCustomOperation, effectiveCustomOperation, customApiCandidates, customApiEnabled, executeCustomApiPlan, discoverSpec, specCandidates, setCustomApiSpecReaderForTests, fitSpecToBase, looksLikeSpec, readCustomApiSpec,
  customApiPlannerNote, parseCustomApiSpec, prepareCustomApiPlan, registerCustomApi, scrubSecret, sendCustomApiRequest, setCustomApiReceiptStoreForTests,
  setCustomApiStoreForTests, setCustomApiTransportForTests, wordsOf, type CustomApiOperation, type CustomApiRow, type CustomApiStore, type CustomApiTransport,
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

// No test reaches the internet to look for an API description.
setCustomApiSpecReaderForTests(async () => undefined);

test('the feature is on unless the operator set the flag to off (owner decision 2026-12-25)', () => {
  assert.equal(customApiEnabled({}), true);
  assert.equal(customApiEnabled({ XROGA_CUSTOM_API: 'on' }), true);
  assert.equal(customApiEnabled({ XROGA_CUSTOM_API: 'off' }), false);
});

test('Xroga finds the API description itself at its usual places, and only a usable one counts', async () => {
  const candidates = specCandidates(new URL('https://api.example.com/v1'));
  assert.ok(candidates.includes('https://api.example.com/v1/openapi.json'));
  assert.ok(candidates.includes('https://api.example.com/openapi.json'));
  assert.ok(candidates.every(url => url.startsWith('https://api.example.com/')), 'only the API\'s own host is asked');
  const ownSpec = JSON.stringify({ ...JSON.parse(spec), servers: undefined });
  const asked: Array<[string, number]> = [];
  const found = await discoverSpec(new URL('https://api.example.com/v1'), async (url, _timeout, maxBytes) => {
    asked.push([url, maxBytes]);
    if (url.endsWith('/v1/openapi.json')) return '<html>not found</html>';
    if (url === 'https://api.example.com/swagger.json') return ownSpec;
    return undefined;
  });
  assert.equal(found, ownSpec);
  assert.ok(asked.length <= 22);
  assert.ok(asked.every(([, maxBytes]) => maxBytes <= 1024 * 1024), 'a found file is limited to 1 MB');
  assert.equal(await discoverSpec(new URL('https://api.example.com'), async () => '{"not":"a spec"}'), undefined);
});

test('discovery skips web pages without parsing, and files that describe another host', async () => {
  assert.equal(looksLikeSpec('  <!doctype html><html>openapi: 3.0.0</html>'), false);
  assert.equal(looksLikeSpec('{"openapi":"3.0.0"}'), true);
  assert.equal(looksLikeSpec('openapi: 3.0.0\npaths: {}'), true);
  assert.equal(looksLikeSpec('hello: world'), false);
  const other = JSON.stringify({ ...JSON.parse(spec), servers: [{ url: 'https://evil.example.net/v1' }] });
  assert.equal(await discoverSpec(new URL('https://api.example.com'), async () => other), undefined);
  const same = JSON.stringify({ ...JSON.parse(spec), servers: [{ url: 'https://api.example.com/v1' }] });
  assert.equal(await discoverSpec(new URL('https://api.example.com'), async () => same), same);
});

test('the whole search has one deadline', async () => {
  const started = Date.now();
  const found = await discoverSpec(new URL('https://slow.example.com'), (_url, timeout) => new Promise(done => setTimeout(() => done(undefined), Math.min(timeout, 400))), 300);
  assert.equal(found, undefined);
  assert.ok(Date.now() - started < 2_000);
});

test('YAML is read in a worker with a time limit, so a heavy file cannot hold the server', async () => {
  const yaml = 'openapi: 3.0.0\ninfo: { title: t, version: "1" }\npaths:\n  /notes:\n    post:\n      operationId: createNote\n      summary: Create a note\n';
  const read = await readCustomApiSpec(yaml);
  assert.equal(read.operations[0]?.consent, 'everyday');
  const heavy = `openapi: 3.0.0\npaths: {}\nx-big:\n${Array.from({ length: 200_000 }, (_, i) => `  k${i}: [a, b, { c: d }]`).join('\n')}\n`;
  const started = Date.now();
  await assert.rejects(readCustomApiSpec(heavy, { timeoutMs: 50 }), /too long|OpenAPI|No usable/);
  assert.ok(Date.now() - started < 3_000, 'ended near its time limit');
});

test('the description\'s own server path is used without widening or repeating the typed address', () => {
  const ops = parseCustomApiSpec(spec).operations;
  const narrowed = fitSpecToBase(new URL('https://api.example.com'), { path: '/v1' }, ops);
  assert.equal(narrowed.baseUrl, 'https://api.example.com/v1');
  const prefixed = ops.map(op => ({ ...op, path: `/v1${op.path}` }));
  const deduped = fitSpecToBase(new URL('https://api.example.com/v1'), undefined, prefixed);
  assert.equal(deduped.baseUrl, 'https://api.example.com/v1');
  assert.deepEqual(deduped.operations.map(op => op.path), ops.map(op => op.path));
  const otherHost = fitSpecToBase(new URL('https://api.example.com'), { host: 'evil.example.net', path: '/v1' }, ops);
  assert.equal(otherHost.baseUrl, 'https://api.example.com', 'a server on another host is ignored');
  const typed = fitSpecToBase(new URL('https://api.example.com/api'), { path: '/v2' }, ops);
  assert.equal(typed.baseUrl, 'https://api.example.com/api', 'a typed path is kept');
});

test('a described change runs unasked only when every word is a known harmless action or thing', () => {
  const cls = (method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', id: string, path: string) => classifyCustomOperation(method, wordsOf(id, path)).consent;
  for (const [id, path] of [['createTrade', '/trades'], ['placeBet', '/bets'], ['placeBid', '/bids'], ['createBooking', '/bookings'],
    ['upgradePlan', '/plan'], ['setBudget', '/budget'], ['launchInstance', '/instances'], ['swapTokens', '/swap'], ['createTransaction', '/transactions'],
    ['broadcastTx', '/tx'], ['sendMoney', '/money']]) {
    assert.notEqual(cls('POST', id, path), 'everyday', `${id} must ask`);
    assert.notEqual(cls('POST', id, path), 'asks', `${id} must ask even for a person asked only about money`);
  }
  assert.equal(cls('POST', 'createNote', '/notes'), 'everyday');
  assert.equal(cls('PATCH', 'updateTask', '/tasks/{id}'), 'everyday');
  assert.equal(cls('POST', '', '/contacts'), 'everyday');
  assert.equal(cls('POST', 'sendEmail', '/emails'), 'asks');
  assert.equal(cls('DELETE', 'deleteNote', '/notes/{id}'), 'asks');
  assert.equal(cls('DELETE', 'terminateInstance', '/instances/{id}'), 'unsure');
});

test('second review: a JSON file of repeated $refs at every address cannot freeze the search', async () => {
  // Wide, not deep: 60 references at each level expand to thousands of nodes per operation, in a file of about 40 KB.
  const props = (make: (k: number) => unknown) => Object.fromEntries(Array.from({ length: 60 }, (_, k) => [`p${k}`, make(k)]));
  const schemas: Record<string, unknown> = { S0: { type: 'object', properties: props(() => ({ type: 'string' })) } };
  for (let i = 1; i <= 2; i += 1) schemas[`S${i}`] = { type: 'object', properties: props(() => ({ $ref: `#/components/schemas/S${i - 1}` })) };
  const paths = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`/r${i}`, { post: { operationId: `createNote${i}`, requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/S2' } } } } } }]));
  for (const servers of [undefined, [{ url: 'https://other.example.net' }], [{ url: '//other.example.net' }]]) {
    const hostile = JSON.stringify({ openapi: '3.0.0', ...(servers ? { servers } : {}), paths, components: { schemas } });
    assert.ok(hostile.length < 80_000);
    let last = performance.now(), longest = 0;
    const tick = setInterval(() => { const now = performance.now(); longest = Math.max(longest, now - last); last = now; }, 10);
    const started = performance.now();
    const found = await discoverSpec(new URL('https://api.example.com'), async () => hostile);
    clearInterval(tick);
    assert.equal(found, undefined);
    assert.ok(performance.now() - started < 3_000, `search ended quickly (${Math.round(performance.now() - started)} ms)`);
    assert.ok(longest < 1_000, `no long pause (${Math.round(longest)} ms)`);
  }
});

test('second review: text in another script, plain words in path values and command calls ask every time', () => {
  const body = { content: { 'application/json': { schema: { type: 'object' } } } };
  const pid = (name: string) => [{ name, in: 'path', required: true, schema: { type: 'string' } }];
  const ops = parseCustomApiSpec(JSON.stringify({ openapi: '3.0.0', paths: {
    '/notes': { post: { operationId: 'createNote', summary: 'भुगतान करें', requestBody: body } },
    '/tasks/भुगतान': { post: { operationId: 'createTask', requestBody: body } },
    '/tasks/{kind}': { post: { operationId: 'addTask', parameters: pid('kind'), requestBody: body } },
    '/notes/{noteId}': { patch: { operationId: 'updateNote', parameters: pid('noteId'), requestBody: body } },
    '/cards': { post: { operationId: 'createCard', requestBody: body } },
    '/tickets': { post: { operationId: 'createTicket', requestBody: body } },
    '/lists': { post: { operationId: 'createList', requestBody: body } },
  } })).operations;
  const op = (key: string) => ops.find(item => item.key === key)!;
  assert.equal(op('CREATE_NOTE').consent, 'unsure', 'a summary in another script');
  assert.equal(op('CREATE_TASK').consent, 'unsure', 'a path in another script');
  assert.equal(op('CREATE_CARD').consent, 'unsure', 'a card may be a payment card');
  assert.equal(op('CREATE_TICKET').consent, 'unsure', 'a ticket may be bought');
  assert.equal(op('CREATE_LIST').consent, 'everyday');
  const kind = op('ADD_TASK');
  assert.equal(effectiveCustomOperation(kind, { kind: 'trade', requestBody: {} }).consent, 'unsure');
  assert.equal(effectiveCustomOperation(kind, { kind: 'भुगतान', requestBody: {} }).consent, 'unsure');
  assert.equal(effectiveCustomOperation(kind, { kind: 'note', requestBody: {} }).consent, 'everyday');
  assert.equal(effectiveCustomOperation(kind, { kind: '42', requestBody: {} }).consent, 'everyday', 'an id-like value is fine');
  assert.equal(effectiveCustomOperation(op('UPDATE_NOTE'), { noteId: 'trade', requestBody: {} }).consent, 'everyday', 'an id parameter holds ids');
  // A saved operation with a summary in another script asks too.
  const saved: CustomApiOperation = { key: 'CREATE_NOTE', method: 'POST', path: '/notes', summary: 'भुगतान करें', parameters: [], body: { required: false }, consent: 'everyday', actionClass: 'CREATE' };
  assert.equal(effectiveCustomOperation(saved, { requestBody: {} }).consent, 'unsure');
  // Command calls: only an all-harmless action is an ordinary ask; anything else asks every time, also for no_ask.
  const rpc = parseCustomApiSpec(JSON.stringify({ openapi: '3.0.0', paths: {
    '/tasks/{action}': { post: { operationId: 'createTaskAction', parameters: pid('action'), requestBody: body } },
  } })).operations[0]!;
  for (const action of ['trade', 'bet', 'upgrade']) {
    const consent = effectiveCustomOperation(rpc, { action, requestBody: {} }).consent;
    assert.equal(consent, 'unsure', action);
    const plan = { toolkit: 'customapi_1234567890', toolSlug: 'CUSTOMAPI_1234567890_X', risk: 'write' as const, arguments: { action }, requiredScopes: [`customapi:${consent}`] };
    assert.equal(runsWithoutAsking(plan, 'no_ask'), false, action);
  }
  const note = ops.find(item => item.key === 'CREATE_LIST')!;
  assert.equal(effectiveCustomOperation(note, { requestBody: { action: 'trade' } }).consent, 'unsure', 'an action field in the body');
});

test('second review: addresses written without a scheme, and a server path under a typed path', () => {
  const ops = parseCustomApiSpec(spec).operations;
  assert.equal(fitSpecToBase(new URL('https://api.example.com/api'), { path: '/api/v1' }, ops).baseUrl, 'https://api.example.com/api/v1');
  assert.equal(fitSpecToBase(new URL('https://api.example.com/v1'), { path: '/v1' }, ops).baseUrl, 'https://api.example.com/v1');
  const other = parseCustomApiSpec(JSON.stringify({ ...JSON.parse(spec), servers: [{ url: '//other.example.net/v1' }] }));
  assert.ok(other.operations.length > 0);
});
test('third review: a GET named for spending asks, lists stay reads, and command words in the address count', async () => {
  const body = { content: { 'application/json': { schema: { type: 'object' } } } };
  const q = (name: string) => ({ name, in: 'query', schema: { type: 'string' } });
  const ops = parseCustomApiSpec(JSON.stringify({ openapi: '3.0.0', paths: {
    '/trade/buy': { get: { operationId: 'buyStock', parameters: [q('symbol')] } },
    '/bets/place': { get: { operationId: 'placeBet' } },
    '/tokens/swap': { get: { summary: 'Swap tokens' } },
    '/orders': { get: { operationId: 'listOrders' } },
    '/trades': { get: { operationId: 'listTrades' } },
    '/bets': { get: { operationId: 'listBets' } },
    '/places': { get: { operationId: 'listPlaces' } },
    '/search': { get: { operationId: 'searchProducts', parameters: [q('query')] } },
    '/tasks': { post: { operationId: 'createTask', parameters: [q('action'), q('do')], requestBody: body } },
  } })).operations;
  const op = (key: string) => ops.find(item => item.key === key)!;
  assert.equal(op('BUY_STOCK').consent, 'unsure');
  assert.equal(op('PLACE_BET').consent, 'unsure');
  assert.equal(ops.find(item => item.path === '/tokens/swap')!.consent, 'unsure');
  for (const key of ['LIST_ORDERS', 'LIST_TRADES', 'LIST_BETS', 'LIST_PLACES', 'SEARCH_PRODUCTS']) assert.equal(op(key).consent, 'read', key);
  // Argument values never make a read spend: searching for "buy shoes" is still a read.
  assert.equal(effectiveCustomOperation(op('SEARCH_PRODUCTS'), { query: 'buy shoes' }).consent, 'read');
  // A GET saved as a read before this rule is classed again before it runs.
  assert.equal(effectiveCustomOperation({ ...op('BUY_STOCK'), consent: 'read', actionClass: 'READ' }, { symbol: 'ABC' }).consent, 'unsure');
  // A write whose query names its action is a command: unless every word is harmless, it asks every time.
  const task = op('CREATE_TASK');
  assert.equal(effectiveCustomOperation(task, { action: 'trade', requestBody: {} }).consent, 'unsure');
  assert.equal(effectiveCustomOperation(task, { do: 'upgrade', requestBody: {} }).consent, 'unsure');
  assert.equal(effectiveCustomOperation(task, { requestBody: { title: 'x' } }).consent, 'everyday');
});
test('an API saved under the older rules is classed again before each call', () => {
  const saved: CustomApiOperation = { key: 'CREATE_TRADE', method: 'POST', path: '/trades', summary: 'Create a trade', parameters: [], body: { required: false }, consent: 'everyday', actionClass: 'CREATE' };
  assert.equal(effectiveCustomOperation(saved, { requestBody: { symbol: 'ABC' } }).consent, 'unsure');
  const note: CustomApiOperation = { ...saved, key: 'CREATE_NOTE', path: '/notes', summary: 'Create a note' };
  assert.equal(effectiveCustomOperation(note, { requestBody: { title: 'hi' } }).consent, 'everyday');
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
  assert.equal(classifyCustomOperation('DELETE', wordsOf('createThing')).consent, 'unsure');
  assert.equal(classifyCustomOperation('POST', wordsOf('createThing', '/posts')).consent, 'unsure');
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
  assert.throws(() => buildCustomApiRequest(base, op('LIST_ORDERS'), { limit: 5, url: 'https://evil.example.net' }), /does not have/);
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
  const actions = await customApiCandidates(ctx(owner), 'action', 'create a note called lamp in my shop', 10);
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
  const plan = await prepareCustomApiPlan({ context, slug, arguments: { requestBody: { title: 'Lamp' } }, useCase: 'create a note called lamp' });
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
    const again = await prepareCustomApiPlan({ context, slug, arguments: { requestBody: { title: 'Lamp' } }, useCase: 'create a note called lamp' });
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

test('YAML specs, header parameters and form bodies are read from the description', () => {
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
  const { operations } = parseCustomApiSpec(yamlSpec);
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
  const url = new URL('https://api.example.com/v1/items');
  const same = stubTransport([{ status: 307, body: '', headers: { location: '/v1/items/new' } }, { status: 201, body: '{"ok":true}' }]);
  const result = await sendCustomApiRequest(url, 'POST', { Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' }, Buffer.from('{}'), same.io);
  assert.equal(result.statusCode, 201);
  assert.deepEqual(same.seen.map(item => [item.url, item.method, item.body]), [['https://api.example.com/v1/items', 'POST', '{}'], ['https://api.example.com/v1/items/new', 'POST', '{}']]);
  const moved = stubTransport([{ status: 303, body: '', headers: { location: '/v1/items/1' } }, { status: 200, body: '{}' }]);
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
  await assert.rejects(prepareCustomApiPlan({ context, slug: slug('CREATE_REQUEST'), arguments: { path: '/v1/charges', requestBody: { amount: 5 } }, useCase: 'x' }), /not offered/);
  await assert.rejects(prepareCustomApiPlan({ context, slug: slug('CREATE_REQUEST'), arguments: { path: '/v1/refunds' }, useCase: 'x' }), /not offered/);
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
  // GraphQL and command operations always ask, even with nothing alarming in them (their own names are not harmless words).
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
  assert.equal(op('CAPTURE_SCREENSHOT').consent, 'unsure', 'an unknown thing asks, but is not refused as money');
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

test('a GET saved as a read before spending GETs were known is offered as an action that asks', async () => {
  process.env.XROGA_CUSTOM_API = 'on';
  const ops = parseCustomApiSpec(JSON.stringify({ openapi: '3.0.0', paths: {
    '/trade/buy': { get: { operationId: 'buyStock' } }, '/orders': { get: { operationId: 'listOrders' } } } })).operations
    .map(item => ({ ...item, consent: 'read' as const, actionClass: 'READ' as const }));
  const row: CustomApiRow = { id: '1234567890', userId: owner, name: 'Broker', baseUrl: 'https://api.example.com', authStyle: 'none', authName: null,
    tokenUrl: null, operations: ops, specDigest: 'a'.repeat(64), keyCiphertext: null, credentialRevision: 1, dailyCallLimit: null, callsDay: null,
    callsCount: 0, revokedAt: null };
  setCustomApiStoreForTests(() => ({ list: async () => [row], get: async () => row, insert: async () => {}, revoke: async () => true, reserveCall: async () => true }) as unknown as CustomApiStore);
  try {
    const reads = (await customApiCandidates(ctx(owner), 'read', 'broker orders buy stock', 10)).map(tool => tool.slug);
    const actions = (await customApiCandidates(ctx(owner), 'action', 'broker buy stock', 10)).map(tool => tool.slug);
    assert.ok(reads.some(slug => slug.endsWith('_LIST_ORDERS')));
    assert.ok(!reads.some(slug => slug.endsWith('_BUY_STOCK')), 'not offered as a read');
    assert.ok(actions.some(slug => slug.endsWith('_BUY_STOCK')), 'offered as an action that asks');
  } finally { setCustomApiStoreForTests(); }
});
