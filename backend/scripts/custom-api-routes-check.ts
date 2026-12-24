// HTTP check for RFC-004: the real /api/integrations router on a real local port, called over HTTP.
// Run from backend/:  NODE_ENV=test npx tsx scripts/custom-api-routes-check.ts
// Stand-ins: sign-in is replaced by a header naming a test user (no Supabase locally) and the table is in memory.
// Everything else is real: body parsing and size limits, validation, spec download, sealing, listing, removal, error text.
import express from 'express';
import type { AddressInfo } from 'node:net';
import { configureCredentialVaultProvider } from '../src/services/integrations/credentialVaultRuntime.js';
import { DevelopmentCryptoProvider } from '../src/services/integrations/cryptoProvider.js';
import { createTenantContext, type TenantContext } from '../src/security/tenantContext.js';
import { setCustomApiStoreForTests, type CustomApiRow, type CustomApiStore } from '../src/services/integrations/customApi.js';
import integrationsRouter from '../src/routes/integrations.js';

configureCredentialVaultProvider(new DevelopmentCryptoProvider('route-check', new Map([['route-check', Buffer.alloc(32, 7)]])));
const table: CustomApiRow[] = [];
setCustomApiStoreForTests((context: TenantContext): CustomApiStore => ({
  async names() { return table.filter(row => row.userId === context.userId && !row.revokedAt).map(row => row.name); },
  async list() { return table.filter(row => row.userId === context.userId && !row.revokedAt); },
  async get(id) { return table.find(row => row.userId === context.userId && row.id === id); },
  async insert(row) { table.push(structuredClone(row)); },
  async revoke(id) { const row = table.find(item => item.userId === context.userId && item.id === id && !item.revokedAt); if (row) { row.revokedAt = 'now'; row.keyCiphertext = null; } return !!row; },
  async reserveCall() { return true; },
}));

const app = express();
app.use('/api/integrations/custom-api', express.json({ limit: '12mb' }));
app.use(express.json({ limit: '10mb' }));
app.use('/api/integrations', (req, res, next) => {
  const userId = req.header('x-test-user');
  if (!userId) return res.status(401).json({ error: 'sign in' });
  Object.assign(req, { userId, tenantContext: createTenantContext({ userId, via: 'remote_getuser' }) });
  next();
}, integrationsRouter);

const server = app.listen(0);
const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/integrations/custom-api`;
const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222';
const KEY = `route-check-key-${Date.now()}`;
const call = async (user: string | null, method: string, path = '', body?: unknown) => {
  const response = await fetch(base + path, { method, headers: { 'content-type': 'application/json', ...(user ? { 'x-test-user': user } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const text = await response.text();
  return { status: response.status, text, json: (() => { try { return JSON.parse(text); } catch { return undefined; } })() };
};
let failures = 0;
const check = (name: string, ok: boolean, detail = '') => { if (!ok) failures += 1; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };

try {
  delete process.env.XROGA_CUSTOM_API;
  const off = await call(A, 'GET');
  check('Flag off: the page is told it is not switched on', off.status === 200 && off.json?.enabled === false);
  const offPost = await call(A, 'POST', '', { name: 'X', baseUrl: 'https://httpbin.org', authStyle: 'none' });
  check('Flag off: connecting is refused', offPost.status >= 400, `${offPost.status} ${offPost.json?.error ?? ''}`);

  process.env.XROGA_CUSTOM_API = 'on';
  check('Not signed in: refused', (await call(null, 'GET')).status === 401);

  const created = await call(A, 'POST', '', { name: 'Pet Store', baseUrl: 'https://petstore3.swagger.io/api/v3',
    specUrl: 'https://petstore3.swagger.io/api/v3/openapi.yaml', authStyle: 'header', authName: 'api_key', apiKey: KEY });
  check('Connect with a YAML description link', created.status === 200 || created.status === 201, `${created.status}, ${created.json?.api?.operations?.length ?? '?'} operations`);
  check('The answer never contains the key', !created.text.includes(KEY));
  check('The stored row holds only the sealed key', !JSON.stringify(table).includes(KEY) && !!table[0]?.keyCiphertext);

  const yamlPaste = ['openapi: 3.0.0', 'paths:', '  /notes:', '    get:', '      operationId: listNotes', '      summary: List notes'].join('\n');
  const pasted = await call(A, 'POST', '', { name: 'Notes', baseUrl: 'https://notes.example.com', specText: yamlPaste, authStyle: 'oauth2',
    tokenUrl: 'https://auth.example.com/token', clientId: 'client-1', apiKey: 'client-secret-xyz', dailyCallLimit: 100 });
  check('Connect with pasted YAML and OAuth 2', pasted.status < 300, `${pasted.status} ${pasted.json?.error ?? ''}`);
  check('OAuth 2 secret never returned', !pasted.text.includes('client-secret-xyz'));

  const big = 'openapi: 3.0.0\npaths:\n  /x:\n    get:\n      operationId: x\n      description: ' + 'a'.repeat(9 * 1024 * 1024) + '\n';
  const large = await call(A, 'POST', '', { name: 'Big', baseUrl: 'https://big.example.com', specText: big, authStyle: 'none' });
  check('A 9 MB pasted description is accepted (no artificial limit)', large.status < 300, `${large.status} ${large.json?.error ?? large.text.slice(0, 60)}`);

  const listed = await call(A, 'GET');
  check('List shows the person\'s APIs', listed.json?.items?.length === 3, `${listed.json?.items?.length}`);
  check('List never contains a key or secret', !listed.text.includes(KEY) && !listed.text.includes('client-secret') && !listed.text.includes('keyCiphertext') && !listed.text.includes('key_ciphertext'));
  check('Another person sees none of them', (await call(B, 'GET')).json?.items?.length === 0);

  const badUrl = await call(A, 'POST', '', { name: 'Local', baseUrl: 'http://127.0.0.1:8080', authStyle: 'none' });
  check('A local or non-https address is refused in plain words', badUrl.status === 400 && typeof badUrl.json?.error === 'string', badUrl.json?.error);
  const badSpec = await call(A, 'POST', '', { name: 'Bad', baseUrl: 'https://bad.example.com', specText: 'not: [valid', authStyle: 'none' });
  check('A broken description is refused in plain words', badSpec.status === 400, badSpec.json?.error);
  const extra = await call(A, 'POST', '', { name: 'X', baseUrl: 'https://x.example.com', authStyle: 'none', userId: B });
  check('A body that tries to name another owner is refused', extra.status === 400);
  const echoKey = await call(A, 'POST', '', { name: 'X', baseUrl: 'https://x.example.com', authStyle: 'header', authName: 'bad name', apiKey: KEY });
  check('An error never repeats the key', echoKey.status === 400 && !echoKey.text.includes(KEY), echoKey.json?.error);

  const id = listed.json.items.find((item: { name: string }) => item.name === 'Pet Store').id;
  check('Another person cannot remove it', (await call(B, 'DELETE', `/${id}`)).status === 404);
  const removed = await call(A, 'DELETE', `/${id}`);
  check('The owner removes it', removed.status === 200, `${removed.status}`);
  check('Removal clears the sealed key', table.find(row => row.id === id)?.keyCiphertext === null);
  check('It is gone from the list', (await call(A, 'GET')).json?.items?.length === 2);
  check('A malformed id is refused', (await call(A, 'DELETE', '/abc')).status >= 400);
} catch (error) {
  failures += 1;
  console.error('ROUTE CHECK ERROR:', (error as Error).message);
} finally {
  server.close();
}
console.log(failures ? `\n${failures} check(s) failed` : '\nAll route checks passed');
process.exit(failures ? 1 : 0);
