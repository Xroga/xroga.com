import assert from 'node:assert/strict';
import { test } from 'node:test';
import { digestOpenApi, isApiLine, readApiSpecs } from './apiSpecs.js';

const shop = {
  openapi: '3.0.0',
  info: { title: 'Shop API', version: '2' },
  servers: [{ url: 'https://{region}.shop.example/v2', variables: { region: { default: 'eu' } } }],
  components: {
    securitySchemes: { key: { type: 'apiKey', in: 'header', name: 'X-Key' }, token: { type: 'http', scheme: 'bearer' } },
    schemas: {
      Refund: { type: 'object', required: ['id'], properties: { id: { type: 'string' }, amount: { type: 'integer' }, status: { type: 'string', enum: ['pending', 'done'] }, parent: { $ref: '#/components/schemas/Refund' } } },
      Base: { type: 'object', required: ['name'], properties: { name: { type: 'string' } } },
      Item: { allOf: [{ $ref: '#/components/schemas/Base' }, { type: 'object', properties: { price: { type: 'number' } } }] },
    },
  },
  paths: {
    '/refunds': {
      parameters: [{ name: 'trace', in: 'header', schema: { type: 'string' } }],
      post: { summary: 'Create a refund', operationId: 'createRefund', tags: ['refunds'], requestBody: { content: { 'application/json': { schema: { type: 'object', required: ['charge'], properties: { charge: { type: 'string' }, amount: { type: 'integer' } } } } } }, responses: { 201: { content: { 'application/json': { schema: { $ref: '#/components/schemas/Refund' } } } } } },
      get: { summary: 'List refunds', parameters: [{ name: 'limit', in: 'query', required: true, schema: { type: 'integer', format: 'int32' } }], responses: { 200: { content: { 'application/json': { schema: { type: 'array', items: { $ref: '#/components/schemas/Refund' } } } } } } },
    },
    '/items': { get: { summary: 'List items', responses: { 200: { content: { 'application/json': { schema: { $ref: '#/components/schemas/Item' } } } } } } },
    '/weather': { get: { summary: 'Current weather' } },
  },
};

test('the operations about the topic come with their exact fields, the rest by name', () => {
  const text = digestOpenApi(shop, 'refunds');
  assert.match(text, /Shop API 2, 4 operations/);
  assert.match(text, /Base address: https:\/\/eu\.shop\.example\/v2/);
  assert.match(text, /key: apiKey in header named X-Key; token: http bearer/);
  assert.match(text, /POST \/refunds — Create a refund \[createRefund\][\s\S]*body \(json\): \{ charge\*: string, amount: integer \}/);
  assert.match(text, /returns 201: \{ id\*: string, amount: integer, status: string \(pending\|done\), parent: \{ id\*: string, amount: integer, status: string \(pending\|done\), parent: object \} \}/);
  assert.match(text, /params: trace \(header, string\)/);
  assert.match(text, /limit\* \(query, integer\(int32\)\)/);
  assert.match(text, /Other operations[\s\S]*GET \/weather — Current weather/);
  assert.doesNotMatch(text, /GET \/weather[\s\S]*returns/);
});

test('a merged schema shows the fields of every part, and no topic gives names only', () => {
  assert.match(digestOpenApi(shop, 'items'), /returns 200: \{ name\*: string, price: number \}/);
  const names = digestOpenApi(shop, '');
  assert.match(names, /GET \/items — List items/);
  assert.doesNotMatch(names, /returns/);
});

test('a topic nothing mentions says so and still lists what exists', () => {
  const text = digestOpenApi(shop, 'invoices');
  assert.match(text, /No operation mentions “invoices”/);
  assert.match(text, /POST \/refunds/);
});

test('a Swagger 2 description gives its address and body', () => {
  const text = digestOpenApi({
    swagger: '2.0', info: { title: 'Old', version: '1' }, host: 'old.example', basePath: '/api', schemes: ['https'],
    securityDefinitions: { k: { type: 'apiKey', in: 'query', name: 'key' } },
    paths: { '/pets': { post: { summary: 'Add a pet', parameters: [{ name: 'pet', in: 'body', schema: { type: 'object', required: ['name'], properties: { name: { type: 'string' } } } }], responses: { 200: { schema: { type: 'object', properties: { id: { type: 'integer' } } } } } } } },
  }, 'pet');
  assert.match(text, /Base address: https:\/\/old\.example\/api/);
  assert.match(text, /k: apiKey in query named key/);
  assert.match(text, /body: \{ name\*: string \}[\s\S]*returns 200: \{ id: integer \}/);
});

test('a description whose references loop ends, and the digest stays inside its size', () => {
  const loop = { openapi: '3.0.0', info: { title: 'L', version: '1' }, components: { schemas: { A: { $ref: '#/components/schemas/B' }, B: { $ref: '#/components/schemas/A' } } }, paths: { '/xray': { get: { summary: 'xray', responses: { 200: { content: { 'application/json': { schema: { $ref: '#/components/schemas/A' } } } } } } } } };
  assert.match(digestOpenApi(loop, 'xray'), /returns 200: any/);
  const wide = { openapi: '3.0.0', info: { title: 'W', version: '1' }, paths: Object.fromEntries(Array.from({ length: 800 }, (_, at) => [`/thing${at}`, { get: { summary: 'a long enough summary to take room '.repeat(2), description: 'thing' } }])) };
  const text = digestOpenApi(wide, 'thing', 3_000);
  assert.ok(text.length < 3_200, String(text.length));
  assert.match(text, /…and \d+ more/);
});

test('not a description gives nothing', () => {
  assert.equal(digestOpenApi({ hello: 1 }, 'x'), '');
  assert.equal(digestOpenApi('text', 'x'), '');
});

test('only api lines are read as API descriptions', () => {
  assert.equal(isApiLine('api stripe refunds'), true);
  assert.equal(isApiLine('api: stripe'), true);
  assert.equal(isApiLine('react-router hooks'), false);
  assert.equal(isApiLine('apiary'), false);
  assert.equal(isApiLine('api'), false);
});

const GURU = 'https://api.apis.guru/v2/';
function directory(asked: string[], specs: Record<string, string> = {}, overrides: Record<string, () => Response> = {}): typeof fetch {
  return (async (url: string) => {
    asked.push(url);
    if (overrides[url]) return overrides[url]!();
    if (url === `${GURU}providers.json`) return new Response(JSON.stringify({ data: ['shop.example', 'shopify.com', 'multi.example', 'evil.example', 'hub.example'] }));
    if (url === `${GURU}shop.example.json`) return new Response(JSON.stringify({ apis: { 'shop.example': { swaggerUrl: `${GURU}specs/shop.example/2/openapi.json`, info: { version: '2' } } } }));
    if (url === `${GURU}evil.example.json`) return new Response(JSON.stringify({ apis: { 'evil.example': { swaggerUrl: 'https://evil.example/openapi.json', info: { version: '1' } } } }));
    if (url === `${GURU}multi.example.json`) return new Response(JSON.stringify({ apis: { 'multi.example:drive': { swaggerUrl: `${GURU}specs/multi.example/drive/1/openapi.json`, info: { version: '1' } }, 'multi.example:mail': { swaggerUrl: `${GURU}specs/multi.example/mail/1/openapi.json`, info: { version: '1' } } } }));
    if (url === `${GURU}hub.example.json`) return new Response(JSON.stringify({ apis: { 'hub.example': { swaggerUrl: `${GURU}specs/hub.example/bare/openapi.json`, updated: '2024-01-01T00:00:00Z', info: { version: 'bare' } }, 'hub.example:api.hub.example': { swaggerUrl: `${GURU}specs/hub.example/api/openapi.json`, updated: '2020-01-01T00:00:00Z', info: { version: 'main' } }, 'hub.example:ghes-3': { swaggerUrl: `${GURU}specs/hub.example/ghes/openapi.json`, info: { version: 'ghes' } } } }));
    if (specs[url]) return new Response(specs[url]);
    return new Response('', { status: 404 });
  }) as unknown as typeof fetch;
}

test('a named API is found by provider, and only the directory is asked', async () => {
  const asked: string[] = [];
  const text = await readApiSpecs(['api shop refunds'], directory(asked, { [`${GURU}specs/shop.example/2/openapi.json`]: JSON.stringify(shop) }));
  assert.deepEqual(asked, [`${GURU}providers.json`, `${GURU}shop.example.json`, `${GURU}specs/shop.example/2/openapi.json`]);
  assert.match(text, /shop\.example, description version 2/);
  assert.match(text, /POST \/refunds/);
  assert.match(text, /Other providers with a similar name: shopify\.com/);
});

test('a description address outside the directory is never fetched', async () => {
  const asked: string[] = [];
  const text = await readApiSpecs(['api evil.example'], directory(asked));
  assert.ok(asked.every((url) => url.startsWith(GURU)), asked.join(','));
  assert.match(text, /No published OpenAPI description/);
});

test('a provider with several services asks which one, and a service in the name picks it', async () => {
  const asked: string[] = [];
  const specs = { [`${GURU}specs/multi.example/drive/1/openapi.json`]: JSON.stringify({ ...shop, info: { title: 'Drive', version: '1' } }) };
  const ask = await readApiSpecs(['api multi.example files'], directory(asked, specs));
  assert.match(ask, /has 2 descriptions[\s\S]*drive, mail/);
  const picked = await readApiSpecs(['api multi.example:drive refunds'], directory([], specs));
  assert.match(picked, /multi\.example:drive[\s\S]*Drive 1/);
});

test('an oversized description is not read, and an unknown API says so', async () => {
  const big = () => new Response('{}', { headers: { 'content-length': '99000000' } });
  const text = await readApiSpecs(['api shop refunds'], directory([], {}, { [`${GURU}specs/shop.example/2/openapi.json`]: big }));
  assert.match(text, /too large to read here/);
  assert.match(await readApiSpecs(['api nothingwiththisname'], directory([])), /No published OpenAPI description/);
});

test('a stream that passes the limit without saying its size is cut off', async () => {
  const chunk = new Uint8Array(4_000_000);
  const stream = () => new Response(new ReadableStream({ pull(controller) { controller.enqueue(chunk); } }));
  const text = await readApiSpecs(['api shop refunds'], directory([], {}, { [`${GURU}specs/shop.example/2/openapi.json`]: stream }));
  assert.match(text, /too large to read here/);
});

test('with many descriptions, the provider\'s own api entry is read, never the bare name that may hold something else', async () => {
  const specs = {
    [`${GURU}specs/hub.example/api/openapi.json`]: JSON.stringify({ ...shop, info: { title: 'Main hub', version: '1' } }),
    [`${GURU}specs/hub.example/bare/openapi.json`]: JSON.stringify({ ...shop, info: { title: 'Unrelated', version: '1' } }),
  };
  const text = await readApiSpecs(['api hub.example refunds'], directory([], specs));
  assert.match(text, /hub\.example:api\.hub\.example, description version main[\s\S]*Main hub/);
  assert.doesNotMatch(text, /Unrelated/);
});
