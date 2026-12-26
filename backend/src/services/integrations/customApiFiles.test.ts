import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { Readable } from 'node:stream';
import type { IncomingMessage } from 'node:http';
import { createTenantContext, type TenantContext } from '../../security/tenantContext.js';
import { executeAuthorizedAction } from '../../security/authority/enforce.js';
import { preparedActionDigest } from '../../security/authority/digest.js';
import { businessActionAuthorityScope } from './businessAction.js';
import { checkArguments } from './toolArguments.js';
import { heldFiles, receivedFile, schemaWithFiles, withFiles } from './appFiles.js';
import { configureCredentialVaultProvider } from './credentialVaultRuntime.js';
import { DevelopmentCryptoProvider } from './cryptoProvider.js';
import { buildCustomApiRequest, customOperationSchema, executeCustomApiPlan, readSpecSafely, parseCustomApiSpec, prepareCustomApiPlan, registerCustomApi, setCustomApiReceiptStoreForTests, setCustomApiStoreForTests, setCustomApiTransportForTests, type CustomApiRow, sendCustomApiRequest } from './customApi.js';

const base = 'https://api.example.com', owner = '11111111-1111-4111-8111-111111111111', KEY = 'synthetic-own-api-key-778899';
const photo = { name: 'front "door".png', mimeType: 'image/png', bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 255, 13, 10, 1]) }, note = { name: 'b.txt', mimeType: 'text/plain', bytes: Buffer.from('second') };
const spec = JSON.stringify({ openapi: '3.1.0', paths: {
  '/photos': { post: { operationId: 'uploadPhoto', requestBody: { required: true, content: { 'application/x-www-form-urlencoded': { schema: { type: 'object' } }, 'multipart/form-data': { schema: { type: 'object', required: ['image'], properties: { title: { type: 'string' }, image: { type: 'string', format: 'binary', description: 'The picture.' }, more: { type: 'array', items: { type: 'string', contentMediaType: 'application/octet-stream' } } } } } } } } },
  '/raw/{name}': { put: { operationId: 'storeFile', parameters: [{ name: 'name', in: 'path', required: true, schema: { type: 'string' } }], requestBody: { content: { 'application/pdf': {} } } } },
  '/any': { post: { operationId: 'storeAnything', requestBody: { content: { 'image/*': { schema: { type: 'string', format: 'binary' } } } } } },
  '/invoices/{id}/pdf': { get: { operationId: 'getInvoicePdf', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string' } }] } },
} });
const operations = parseCustomApiSpec(spec).operations, op = (key: string, list = operations) => list.find(one => one.key === key)!;
const built = (key: string, args: Record<string, unknown>, list = operations, files = [photo, note]) => {
  const placed = withFiles(owner, customOperationSchema(op(key, list)), args, files);
  assert.equal(placed.missing, false);
  return buildCustomApiRequest(base, op(key, list), placed.arguments, heldFiles(owner, placed.arguments));
};

test('a form that takes files is offered with the names of the attached ones, and carries their exact bytes', async () => {
  const seen = schemaWithFiles(customOperationSchema(op('UPLOAD_PHOTO')), [photo.name]);
  assert.equal(seen.takesFiles, true);
  assert.deepEqual((seen.schema as any).properties.requestBody.properties.image.enum, [photo.name]);
  const made = built('UPLOAD_PHOTO', { requestBody: { title: 'Door', image: photo.name, more: ['b.txt', photo.name] } });
  const form = await new Response(new Uint8Array(made.body!), { headers: { 'content-type': made.contentType! } }).formData();
  assert.equal(form.get('title'), 'Door');
  const sent = form.get('image') as File;
  assert.equal(sent.type, 'image/png'); assert.deepEqual(Buffer.from(await sent.arrayBuffer()), photo.bytes); assert.match(sent.name, /front .*door.*\.png/);
  assert.deepEqual((form.getAll('more') as File[]).map(one => one.size), [6, 9]);
});

test('a word is never sent in place of a file, wherever the name was written', () => {
  assert.throws(() => buildCustomApiRequest(base, op('UPLOAD_PHOTO'), { image: photo.name }), /takes a file/);
  assert.throws(() => buildCustomApiRequest(base, op('STORE_FILE'), { name: 'a', requestBody: 'a.pdf' }), /missing: requestBody/);
  assert.equal(withFiles(owner, customOperationSchema(op('UPLOAD_PHOTO')), { requestBody: { image: 'other.png' } }, [photo]).missing, true);
});

test('a file alone is the body, as the kind the API names or as its own kind', () => {
  const pdf = built('STORE_FILE', { name: 'x', requestBody: 'b.txt' });
  assert.equal(pdf.contentType, 'application/pdf'); assert.equal(pdf.body!.toString(), 'second');
  assert.equal(built('STORE_ANYTHING', { requestBody: photo.name }).contentType, 'image/png');
  const old = parseCustomApiSpec(JSON.stringify({ swagger: '2.0', consumes: ['application/json'], paths: { '/up': { post: { operationId: 'uploadFile', parameters: [{ name: 'doc', in: 'formData', type: 'file', required: true }] } },
    '/blob': { post: { operationId: 'storeBlob', consumes: ['application/zip'], parameters: [{ name: 'body', in: 'body', schema: { type: 'string', format: 'binary' } }] } } } })).operations;
  assert.match(built('UPLOAD_FILE', { requestBody: { doc: 'b.txt' } }, old).contentType!, /^multipart/);
  assert.equal(built('STORE_BLOB', { requestBody: 'b.txt' }, old).contentType, 'application/zip');
});

test('an API without a description takes a file too, in a form field or as the whole body', () => {
  const generic = parseCustomApiSpec(undefined).operations;
  const form = built('CREATE_REQUEST', { path: '/files', requestBody: { folder: 'a' }, file: 'b.txt', fileField: 'upload' }, generic);
  assert.match(form.body!.toString(), /name="folder"\r\n\r\na\r\n[\s\S]*name="upload"; filename="b\.txt"\r\nContent-Type: text\/plain\r\n\r\nsecond\r\n/);
  assert.equal(built('CREATE_REQUEST', { path: '/files', file: 'b.txt' }, generic).contentType, 'text/plain');
  assert.equal(built('CREATE_REQUEST', { path: '/files', requestBody: { a: 1 } }, generic).contentType, 'application/json');
});

test('an approved upload sends the held file once, a lost one sends nothing, and a file that comes back can be downloaded', async () => {
  process.env.NODE_ENV = 'test'; process.env.XROGA_CUSTOM_API = 'on';
  configureCredentialVaultProvider(new DevelopmentCryptoProvider('files-test', new Map([['files-test', Buffer.alloc(32, 5)]])));
  setCustomApiReceiptStoreForTests(async () => undefined);
  const rows: CustomApiRow[] = [], seen: Array<{ url: string; body?: Buffer }> = []; let calls = 0;
  let answer = { type: 'application/json', body: Buffer.from('{"id":7}'), more: {} as Record<string, string> };
  setCustomApiStoreForTests((context: TenantContext) => {
    const mine = () => rows.filter(row => row.userId === context.userId);
    return { list: async () => mine(), names: async () => mine().map(row => ({ name: row.name })), get: async id => mine().find(row => row.id === id), insert: async row => { rows.push(structuredClone(row)); }, revoke: async () => true, saveSignIn: async () => true, reserveCall: async () => (calls += 1, true) };
  });
  setCustomApiTransportForTests({ resolve: async () => [{ address: '93.184.216.34', family: 4 }], open: async (url, _lookup, _signal, _method, _headers, body) => {
    seen.push({ url: url.href, body });
    return Object.assign(Readable.from([answer.body]), { statusCode: 200, headers: { 'content-type': answer.type, ...answer.more } }) as unknown as IncomingMessage;
  } });
  try {
    const context = createTenantContext({ userId: owner, via: 'remote_getuser' });
    const api = await registerCustomApi(context, { name: 'My Files', baseUrl: base, authStyle: 'bearer', apiKey: KEY, specText: spec });
    const go = async (key: string, args: Record<string, unknown>) => {
      const plan = await prepareCustomApiPlan({ context, slug: `CUSTOMAPI_${api.id}_${key}`, arguments: args, useCase: 'files' }), scope = businessActionAuthorityScope(plan);
      assert.ok(!JSON.stringify(plan).includes(photo.bytes.toString('base64')));
      const claim = { id: 'synthetic-claim', userId: owner, scopeDigest: preparedActionDigest(scope), expiresAt: scope.expiresAt, claimedAt: new Date().toISOString() };
      return executeAuthorizedAction({ context, scope, claim, revalidateBeforeEffect: async () => claim }, permit => executeCustomApiPlan(owner, plan, permit));
    };
    seen.length = 0;
    const place = (file: typeof photo) => withFiles(owner, customOperationSchema(op('UPLOAD_PHOTO')), { requestBody: { image: file.name } }, [file]).arguments;
    assert.deepEqual((await go('UPLOAD_PHOTO', place(photo))).data, { id: 7 });
    assert.equal(seen.length, 1); assert.ok(seen[0]!.body!.includes(photo.bytes));
    const lost = JSON.parse(JSON.stringify(place(photo))); lost.requestBody.image.sha256 = createHash('sha256').update('gone').digest('hex');
    const used = calls;
    await assert.rejects(go('UPLOAD_PHOTO', lost), /no longer here, so nothing was sent/);
    await assert.rejects(go('UPLOAD_PHOTO', place({ name: 'env.txt', mimeType: 'text/plain', bytes: Buffer.from('OPENAI_API_KEY=sk-proj-abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGH') })), /password or key/);
    assert.equal(seen.length, 1); assert.equal(calls, used);
    answer = { type: 'text/csv; charset=utf-8', body: Buffer.from(`item,price\nlamp,40\n${KEY}`), more: { 'content-disposition': "attachment; filename*=UTF-8''Bill%20%C3%BC.csv" } };
    const got = await go('GET_INVOICE_PDF', { id: '9' });
    assert.equal((got.data as { file: string }).file, 'Bill ü.csv'); assert.match(got.files![0]!.text, /lamp,40/); assert.ok(!got.files![0]!.text.includes(KEY));
    assert.deepEqual(receivedFile(got.files![0]!.id)!.bytes, answer.body);
    answer = { type: 'image/png', body: photo.bytes, more: {} };
    assert.equal((await go('GET_INVOICE_PDF', { id: '9' })).files![0]!.name, 'pdf.png');
    answer = { type: 'application/problem+json', body: Buffer.from('{"a":1}'), more: {} };
    assert.deepEqual(await go('GET_INVOICE_PDF', { id: '9' }), { statusCode: 200, data: { a: 1 } });
  } finally { setCustomApiTransportForTests(); setCustomApiStoreForTests(); setCustomApiReceiptStoreForTests(); }
});

test('a form writes its objects and lists the way the API describes them, and as before where it says nothing', () => {
  const list = parseCustomApiSpec(JSON.stringify({ openapi: '3.0.0', paths: { '/v1/orders': { post: { operationId: 'createOrder', requestBody: { content: { 'application/x-www-form-urlencoded': {
    encoding: { metadata: { explode: true, style: 'deepObject' }, items: { explode: true, style: 'deepObject' }, tags: { style: 'form', explode: false }, address: { contentType: 'application/json' } },
    schema: { type: 'object', properties: { name: { type: 'string' }, metadata: { type: 'object' }, items: { type: 'array' }, tags: { type: 'array' }, address: { type: 'object' }, other: { type: 'object' } } } } } } } } } })).operations;
  const made = buildCustomApiRequest(base, op('CREATE_ORDER', list), { requestBody: { name: 'A', metadata: { plan: 'x', none: null }, items: [{ price: 'p1', rates: ['r1', 'r2'] }, { price: 'p2' }], tags: ['a', 'b'], address: { city: 'Lahore' }, other: { k: 1 } } });
  assert.deepEqual([...new URLSearchParams(made.body!.toString())], [['name', 'A'], ['metadata[plan]', 'x'], ['items[0][price]', 'p1'], ['items[0][rates][]', 'r1'], ['items[0][rates][]', 'r2'],
    ['items[1][price]', 'p2'], ['tags', 'a,b'], ['address', '{"city":"Lahore"}'], ['other', '{"k":1}']]);
});

test('a compressed answer and one in another alphabet are read; one that would unpack too large is not', async () => {
  const ask = (body: Buffer, headers: Record<string, string>) => sendCustomApiRequest(new URL(`${base}/x`), 'GET', {}, undefined, {
    resolve: async () => [{ address: '93.184.216.34', family: 4 }], open: async () => Object.assign(Readable.from([body]), { statusCode: 200, headers }) as unknown as IncomingMessage });
  assert.equal((await ask(gzipSync('{"a":1}'), { 'content-type': 'application/json', 'content-encoding': 'gzip' })).text, '{"a":1}');
  assert.equal((await ask(brotliCompressSync('{"b":2}'), { 'content-type': 'application/json', 'content-encoding': 'br' })).text, '{"b":2}');
  assert.equal((await ask(Buffer.from([0x63, 0x61, 0x66, 0xe9]), { 'content-type': 'text/csv; charset=windows-1252' })).text, 'café');
  assert.equal((await ask(Buffer.from('ok'), { 'content-type': 'text/plain; charset=made-up' })).text, 'ok');
  await assert.rejects(ask(gzipSync(Buffer.alloc(6 * 1024 * 1024)), { 'content-type': 'application/json', 'content-encoding': 'gzip' }), /more data/);
  await assert.rejects(ask(Buffer.from('not packed'), { 'content-type': 'application/json', 'content-encoding': 'gzip' }), /cannot read/);
});

test('a body described in parts is one set of fields: a file among them is uploaded and a near name fits', () => {
  const parts = { allOf: [{ $ref: '#/components/schemas/Base' }, { type: 'object', required: ['title'], properties: { title: { type: 'string' }, size: { type: 'integer', maximum: 9 } } }] };
  const list = parseCustomApiSpec(JSON.stringify({ openapi: '3.0.0', components: { schemas: { Base: { type: 'object', required: ['first_name'], properties: { first_name: { type: 'string' }, size: { type: 'integer', minimum: 1 }, doc: { type: 'string', format: 'binary' } } } } },
    paths: { '/f': { post: { operationId: 'makeForm', requestBody: { content: { 'application/x-www-form-urlencoded': { schema: parts }, 'multipart/form-data': { schema: parts } } } } },
      '/c': { post: { operationId: 'makeChoice', requestBody: { content: { 'application/json': { schema: { allOf: [{ $ref: '#/components/schemas/Base' }, { oneOf: [{ required: ['a'] }, { required: ['b'] }] }] } } } } } } } })).operations;
  const schema = op('MAKE_FORM', list).body!.schema as any;
  assert.deepEqual([Object.keys(schema.properties), schema.required, schema.allOf], [['first_name', 'size', 'doc', 'title'], ['first_name', 'title'], undefined]);
  assert.equal(schema.properties.size.allOf.length, 2);
  const made = built('MAKE_FORM', { requestBody: { doc: 'b.txt' }, firstName: 'Ali', title: 'x' }, list);
  assert.match(made.contentType!, /^multipart/); assert.match(made.body!.toString(), /name="first_name"\r\n\r\nAli/); assert.match(made.body!.toString(), /second/);
  const choice = op('MAKE_CHOICE', list).body!.schema as any;
  assert.equal(choice.allOf.length, 1); assert.ok(choice.properties.first_name);
});

test('the kinds of a thing are known also when the description does not list them', () => {
  const list = parseCustomApiSpec(JSON.stringify({ openapi: '3.0.0', components: { schemas: { Pet: { type: 'object', required: ['kind'], discriminator: { propertyName: 'kind' }, properties: { kind: { type: 'string' } } },
    Cat: { allOf: [{ $ref: '#/components/schemas/Pet' }, { type: 'object', properties: { lives: { type: 'integer' } } }] }, Stone: { type: 'object', properties: { weight: { type: 'number' } } } } },
    paths: { '/pets': { post: { operationId: 'addPet', requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/Pet' } } } } } } } })).operations;
  const said = JSON.stringify(op('ADD_PET', list).body!.schema);
  assert.match(said, /"lives"/); assert.doesNotMatch(said, /weight/);
});

test('a very large API keeps its last action', () => {
  const paths = Object.fromEntries(Array.from({ length: 1400 }, (_, index) => [`/thing${index}`, { get: { operationId: `readThing${index}` } }]));
  assert.equal(parseCustomApiSpec(JSON.stringify({ openapi: '3.0.0', paths })).operations.at(-1)!.path, '/thing1399');
});

test('no field, choice or action of a description is lost', () => {
  const currencies = Array.from({ length: 135 }, (_, at) => `c${at}`), fields = Object.fromEntries(Array.from({ length: 100 }, (_, at) => [`field${at}`, { type: 'string' }]));
  const id = { name: 'id', in: 'path', required: true, schema: { type: 'string' } };
  const { operations } = parseCustomApiSpec(JSON.stringify({ openapi: '3.1.0', info: { title: 'Shop', version: '1' }, components: { parameters: { 'The Id': id }, pathItems: { Stock: { get: { operationId: 'readStock', responses: {} } } } }, paths: {
    '/a/{id}': { get: { operationId: 'readA', parameters: [{ $ref: '#/components/parameters/The%20Id' }], responses: {} } },
    '/b/{id}': { get: { operationId: 'readB', parameters: [{ $ref: '#/paths/~1c~1%7Bid%7D/get/parameters/0' }], responses: {} } },
    '/c/{id}': { get: { operationId: 'readC', parameters: [id], responses: {} } },
    '/stock': { $ref: '#/components/pathItems/Stock' },
    '/pay': { post: { operationId: 'createNote', requestBody: { content: { 'application/json': { schema: { type: 'object', properties: { ...fields, currency: { type: 'string', enum: currencies } } } } } }, responses: {} } } } }));
  assert.deepEqual(operations.map(one => one.path).sort(), ['/a/{id}', '/b/{id}', '/c/{id}', '/pay', '/stock']);
  const schema = customOperationSchema(operations.find(one => one.path === '/pay')!);
  assert.deepEqual(checkArguments(schema, { requestBody: { field99: 'x', currency: 'c134' } }).problems, []);
  assert.match(checkArguments(schema, { requestBody: { currency: 'nothing' } }).problems.join(), /must be one of/);
});

test('a description in YAML is read, also with anchors, and a crafted one cannot grow without bound', async () => {
  const parse = async (text: string) => parseCustomApiSpec(text, undefined, { spec: await readSpecSafely(text) });
  const yaml = (shared: string, use: string) => `openapi: "3.0.0"\ninfo: {title: "Tom & Jerry", version: "1"}\n${shared}paths:\n  /items:\n    get:\n      operationId: listItems\n      parameters:\n        - ${use}\n`;
  const plain = (await parse(yaml('', '{name: since, in: query, schema: {type: string, example: 2026-12-25}}'))).operations;
  assert.deepEqual((await parse(yaml('x-one: &one {name: since, in: query, schema: {type: string}}\n', '*one'))).operations.map(one => one.parameters), plain.map(one => one.parameters));
  const bomb = Array.from({ length: 9 }, (_, at) => `x-${at + 1}: &a${at + 1} [${Array.from({ length: 12 }, () => (at ? `*a${at}` : 'x')).join(', ')}]\n`).join('');
  await assert.rejects(parse(yaml(bomb, '{name: q, in: query, schema: {enum: *a9}}')), /API description/);
});
