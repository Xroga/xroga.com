import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import type { CustomApiRow, CustomApiStore } from './customApi.js';

const user = '11111111-1111-4111-8111-111111111111';
type Args = Record<string, unknown>;
const tool = (slug: string, toolkit: string, risk: string, field: string) => ({ slug, toolkit, risk, name: slug, description: slug, requiresConfirmation: false,
  inputSchema: { type: 'object', required: [field], properties: { [field]: { type: 'string' } }, additionalProperties: false } });
const catalogue = { read: [tool('GMAIL_FETCH_EMAILS', 'gmail', 'read', 'query')], action: [tool('GMAIL_CREATE_LABEL', 'gmail', 'write', 'name')] };
const own = { read: tool('CUSTOM_ME_SHOP_STOCK', 'custom_me_shop', 'read', 'item'), write: tool('CUSTOM_ME_SHOP_SET_PRICE', 'custom_me_shop', 'write', 'item') };
let replies: Array<object | string> = [], asked: string[] = [], ran: Array<[string, Args]> = [], searched: Args[] = [], mode = 'full_access', searchFails = false;

mock.module('../../ai/tenantModelDispatch.js', { namedExports: {
  withTenantModelReservation: async (input: { payload: unknown; execute: (dispatch: unknown) => Promise<unknown> }) => input.execute({ payload: input.payload, beforeDispatch: async () => {} }) } });
mock.module('./pluginPermissionPolicy.js', { namedExports: { getUserPluginPermissionMode: async () => mode } });

const ID = '1234567890';
const operation = (key: string, method: string, summary: string, consent: string, actionClass: string) => ({ key, method, path: `/${key.toLowerCase()}`, summary, consent, actionClass, parameters: [], bodySchema: undefined });

async function start() {
  process.env.XROGA_CUSTOM_MCP_EXECUTION = 'on'; process.env.XROGA_CUSTOM_API = 'on';
  const { createTenantContext } = await import('../../security/tenantContext.js');
  const plans = new Map<string, { toolkit: string; toolSlug: string; arguments: Args; summary: string; risk: string }>();
  mock.module('./businessActionConfirmations.js', { namedExports: {
    createBusinessActionConfirmation: async (_user: string, plan: { toolkit: string; toolSlug: string; arguments: Args; summary: string; risk: string }) => { const id = `c${plans.size + 1}`; plans.set(id, plan); return { id, ...plan }; },
    confirmBusinessAction: async (_context: unknown, id: string) => { const plan = plans.get(id)!; ran.push([plan.toolSlug, plan.arguments]);
      return { execution: { status: 'success', toolkit: plan.toolkit, toolSlug: plan.toolSlug, resultText: '{"orders":[{"id":"o7"}]}', resultDigest: 'a'.repeat(64) } }; } } });
  mock.module('./composioControl.js', { namedExports: { prepareComposioControl: async () => { throw new Error('not used'); }, requireComposioControl: () => { throw new Error('not used'); }, executeComposioControl: async () => { throw new Error('not used'); } } });
  const real = await import('./composioClient.js');
  const connected = ['gmail', 'custom_me_shop'].map((toolkit) => ({ toolkit, name: toolkit, connected: true, connectedAccountId: `ca_${toolkit}` }));
  const search = async (_user: string, input: { mode?: string } & Args) => {
    searched.push(input);
    if (searchFails) throw new real.ComposioClientError('down', { status: 503, code: 'DOWN' });
    const kind = input.mode === 'action' ? 'action' as const : 'read' as const;
    return { sessionId: `trs_${kind}`, mode: kind, connected: connected.slice(0, 1), toolkits: [], guidance: '', tools: [...catalogue[kind]] };
  };
  mock.module('./composioClient.js', { namedExports: { ...real, searchComposioTools: search, searchComposioActionTools: (id: string, input: Args) => search(id, { ...input, mode: 'action' }),
    listPinnedCustomReadTools: async () => [own.read], listPinnedCustomWriteTools: async () => [own.write],
    pinnedCustomSlugClass: async (_user: string, slug: string) => { const one = Object.values(own).find((item) => item.slug === slug); return one && { toolkit: one.toolkit, kind: one.risk }; },
    listComposioToolkits: async (_user: string, input: { toolkits: string[] }) => connected.filter((one) => input.toolkits.includes(one.toolkit)),
    getComposioToolDetails: async (slug: string) => ({ ...[...catalogue.action, ...Object.values(own)].find((one) => one.slug === slug)!, scopes: [], deprecated: false }),
    executeComposioReadTool: async (_user: string, input: { toolSlug: string; arguments: Args }) => { ran.push([input.toolSlug, input.arguments]); return { data: { stock: 4 } }; } } });
  const openai = await import('../../ai/openaiCompat.js');
  const say = async (_model: string, messages: Array<{ content: string }>) => { asked.push(messages.at(-1)!.content); const next = replies.shift(); return { text: typeof next === 'string' ? next : JSON.stringify(next), inputTokens: 1, outputTokens: 1 }; };
  mock.module('../../ai/openaiCompat.js', { namedExports: { ...openai, chatCompletion: say, chatCompletionStream: say } });
  const api = await import('./customApi.js');
  const row = { id: ID, userId: user, name: 'My Shop', baseUrl: 'https://shop.example.com', authStyle: 'none', authName: null, tokenUrl: null, specDigest: 'd', keyCiphertext: null, credentialRevision: 1,
    dailyCallLimit: null, callsDay: null, callsCount: 0, revokedAt: null, operations: [operation('LIST_ORDERS', 'GET', 'List recent orders', 'read', 'READ_ONLY'),
      operation('CREATE_ORDER_NOTE', 'POST', 'Add a note to an order', 'everyday', 'CREATE'), operation('CHARGE_ORDER', 'POST', 'Charge an order', 'money', 'PURCHASE_OR_SPEND')] } as unknown as CustomApiRow;
  api.setCustomApiStoreForTests(() => ({ list: async () => [row], get: async (id: string) => (id === ID ? row : undefined) }) as unknown as CustomApiStore);
  const reset = (script: typeof replies, as = 'full_access') => { replies = script; asked = []; ran = []; searched = []; mode = as; searchFails = false; };
  return { reset, context: createTenantContext({ userId: user, via: 'persisted_owner' }), slug: (key: string) => api.customApiSlug(ID, key),
    ...(await import('./businessRead.js')), ...(await import('./businessAction.js')), ...(await import('./appWork.js')), ...(await import('./standingConsent.js')) };
}

test('tools and web APIs of the person', async (t) => {
  const x = await start();
  await t.test('a read is offered both beside the connected apps and runs the one that fits', async () => {
    x.reset([{ toolSlug: own.read.slug, arguments: { item: 'mug' } }]);
    const got = await x.readBusinessData({ userId: user, tenantContext: x.context, useCase: 'Is the mug in stock in my shop?' });
    assert.equal(got.status, 'success');
    assert.deepEqual(ran, [[own.read.slug, { item: 'mug' }]]);
    for (const name of ['GMAIL_FETCH_EMAILS', own.read.slug, x.slug('LIST_ORDERS')]) assert.ok(asked[0]!.includes(name), name);
    assert.ok(!asked[0]!.includes('CHARGE_ORDER') && !asked[0]!.includes(own.write.slug));
  });
  await t.test('a change on a server of the person is offered in every mode and always asks', async () => {
    x.reset([{ toolSlug: own.write.slug, arguments: { item: 'mug' }, summary: 'Set the price' }]);
    const got = await x.prepareBusinessAction({ userId: user, tenantContext: x.context, useCase: 'Set the mug price in my shop' });
    assert.equal(got.status, 'ready');
    if (got.status !== 'ready') return;
    assert.equal(got.plan.toolSlug, own.write.slug);
    assert.ok(asked[0]!.includes(x.slug('CREATE_ORDER_NOTE')) && !asked[0]!.includes('CHARGE_ORDER'));
    for (const as of ['no_ask', 'full_access', 'always_ask'] as const) assert.equal(x.runsWithoutAsking(got.plan, as), false, as);
  });
  await t.test('with Full access the model works through a web API itself, reading and changing, and money is not offered', async () => {
    x.reset([{ say: 'Reading the orders', calls: [{ tool: x.slug('LIST_ORDERS'), arguments: {}, what: 'the orders' }] },
      { say: 'Adding the note', calls: [{ tool: x.slug('CREATE_ORDER_NOTE'), arguments: {}, what: 'Add a note to order o7' }] }, 'The note is on order o7.'], 'no_ask');
    const got = await x.workInApps({ context: x.context, request: 'Add a note to my latest order in My Shop', intent: 'add a note to an order in My Shop' });
    assert.equal(got.answer, 'The note is on order o7.');
    assert.deepEqual(ran.map(([slug]) => slug), [x.slug('LIST_ORDERS'), x.slug('CREATE_ORDER_NOTE')]);
    assert.deepEqual([got.done.length, got.waiting.length], [1, 0]);
    assert.match(asked[1]!, /o7/);
    assert.ok(!asked[0]!.includes('CHARGE_ORDER') && asked[0]!.includes('My Shop'));
    assert.ok(searched.every((one) => one.intent === 'add a note to an order in My Shop'));
  });
  await t.test('a web API still works while the app service is down', async () => {
    x.reset([{ calls: [{ tool: x.slug('LIST_ORDERS'), arguments: {} }] }, 'One order: o7.'], 'no_ask');
    searchFails = true;
    assert.equal((await x.workInApps({ context: x.context, request: 'List recent orders in My Shop' })).answer, 'One order: o7.');
  });
  await t.test('a key inside the arguments of a web API asks in every mode', () => {
    const plan = { toolkit: `customapi_${ID}`, toolSlug: x.slug('CREATE_ORDER_NOTE'), risk: 'write', requiredScopes: ['customapi:everyday'] };
    assert.equal(x.runsWithoutAsking({ ...plan, arguments: { note: 'hello' } }, 'no_ask'), true);
    assert.equal(x.runsWithoutAsking({ ...plan, arguments: { requestBody: { api_key: 'abc' } } }, 'no_ask'), false);
    assert.equal(x.runsWithoutAsking({ ...plan, toolSlug: x.slug('CREATE_API_KEY'), arguments: {} }, 'no_ask'), false);
  });
});
