// Live check for RFC-005 (connect a custom API) against real public test APIs. Not part of the unit tests.
// Run from backend/:  NODE_ENV=test XROGA_CUSTOM_API=on npx tsx scripts/custom-api-live-check.ts
//
// Real: spec download, YAML/JSON parsing, request building, key placement, pinned DNS, HTTPS calls, redirects, scrubbing, the
// approval permit and its one-use consumption. Stand-ins (no database or model keys locally): the table is in memory, the
// audit receipt is kept in memory, and the operation is chosen here instead of by the selector model.
import { createTenantContext, type TenantContext } from '../src/security/tenantContext.js';
import { executeAuthorizedAction } from '../src/security/authority/enforce.js';
import { preparedActionDigest } from '../src/security/authority/digest.js';
import { businessActionAuthorityScope } from '../src/services/integrations/businessAction.js';
import { runsWithoutAsking } from '../src/services/integrations/standingConsent.js';
import {
  customApiCandidates, executeCustomApiPlan, prepareCustomApiPlan, registerCustomApi, setCustomApiReceiptStoreForTests,
  setCustomApiStoreForTests, type CustomApiRow, type CustomApiStore,
} from '../src/services/integrations/customApi.js';

const table: CustomApiRow[] = [];
const receipts: string[] = [];
setCustomApiStoreForTests((context: TenantContext): CustomApiStore => ({
  async names() { return table.filter(row => row.userId === context.userId && !row.revokedAt).map(row => row.name); },
  async list() { return table.filter(row => row.userId === context.userId && !row.revokedAt); },
  async get(id) { return table.find(row => row.userId === context.userId && row.id === id); },
  async insert(row) { table.push(structuredClone(row)); },
  async revoke(id) { const row = table.find(item => item.id === id); if (row) row.revokedAt = 'now'; return !!row; },
  async reserveCall(row) { const current = table.find(item => item.id === row.id)!; current.callsCount += 1; return true; },
}));
setCustomApiReceiptStoreForTests(async (_context, receipt) => { receipts.push(`${receipt.decision}:${receipt.reason}`); });

const owner = '11111111-1111-4111-8111-111111111111';
const context = createTenantContext({ userId: owner, via: 'remote_getuser' });
const KEY = `live-check-key-${Date.now()}`;
let failures = 0;
const check = (name: string, ok: boolean, detail = '') => { if (!ok) failures += 1; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`); };

async function run(slug: string, args: Record<string, unknown>, useCase: string) {
  const plan = await prepareCustomApiPlan({ context, slug, arguments: args, useCase });
  const scope = businessActionAuthorityScope(plan);
  const claim = { id: `live-${Date.now()}-${Math.random()}`, userId: owner, scopeDigest: preparedActionDigest(scope), expiresAt: scope.expiresAt, claimedAt: new Date().toISOString() };
  const result = await executeAuthorizedAction({ context, scope, claim, revalidateBeforeEffect: async () => claim }, permit => executeCustomApiPlan(owner, plan, permit));
  return { plan, result };
}

async function main() {
  // 1. Swagger Petstore: the spec is downloaded from its real link (YAML), the key goes in its api_key header.
  const petstore = await registerCustomApi(context, { name: 'Pet Store', baseUrl: 'https://petstore3.swagger.io/api/v3',
    specUrl: 'https://petstore3.swagger.io/api/v3/openapi.yaml', authStyle: 'header', authName: 'api_key', apiKey: KEY });
  check('Petstore YAML spec downloaded and read', petstore.operations.length >= 15, `${petstore.operations.length} operations`);
  const kinds = petstore.operations.reduce<Record<string, number>>((all, op) => ({ ...all, [op.kind]: (all[op.kind] ?? 0) + 1 }), {});
  console.log('      classes:', JSON.stringify(kinds));
  check('Stored row holds no plain key', !JSON.stringify(table).includes(KEY));

  const reads = await customApiCandidates(context, 'read', 'find pets by status in the pet store');
  const findByStatus = reads.find(tool => /FIND_PETS_BY_STATUS$/.test(tool.slug));
  check('Read candidates offer findPetsByStatus', !!findByStatus, reads.map(tool => tool.slug.replace(/^CUSTOMAPI_\d+_/, '')).join(', '));
  if (findByStatus) {
    const { plan, result } = await run(findByStatus.slug, { status: 'available' }, 'find available pets in the pet store');
    check('Card text is plain words', plan.summary.startsWith('Read from Pet Store:'), plan.summary);
    check('Live read returned pets', result.statusCode === 200 && Array.isArray(result.data), `status ${result.statusCode}, ${Array.isArray(result.data) ? result.data.length : 0} pets`);
  }

  const actions = await customApiCandidates(context, 'action', 'add a new pet to the pet store', 10);
  const addPet = actions.find(tool => /_ADD_PET$/.test(tool.slug));
  check('Action candidates offer addPet', !!addPet);
  if (addPet) {
    const id = 900_000_000 + Math.floor(Math.random() * 99_999);
    const { plan, result } = await run(addPet.slug, { requestBody: { id, name: 'xroga-live-check', photoUrls: [], status: 'available' } }, 'add a pet called xroga-live-check');
    check('addPet runs without asking under Full access', runsWithoutAsking(plan, 'full_access'), plan.requiredScopes.join(','));
    check('addPet asks under "Always ask"', !runsWithoutAsking(plan, 'always_ask'));
    check('Live create succeeded', result.statusCode === 200 && (result.data as { name?: string })?.name === 'xroga-live-check', `status ${result.statusCode}`);
    const deletePet = (await customApiCandidates(context, 'action', 'delete the pet from the pet store', 20)).find(tool => /_DELETE_PET$/.test(tool.slug));
    if (deletePet) {
      const removal = await prepareCustomApiPlan({ context, slug: deletePet.slug, arguments: { petId: id }, useCase: 'delete the pet' });
      check('deletePet always asks under Full access', !runsWithoutAsking(removal, 'full_access'), removal.summary);
      const { result: removed } = await run(deletePet.slug, { petId: id }, 'delete the pet');
      check('Live delete (after the approval) succeeded', removed.statusCode === 200, `status ${removed.statusCode}`);
    }
  }

  // 2. httpbin: proves exactly what reaches the API, that echoes of the key are hidden, and how redirects are handled.
  const httpbin = await registerCustomApi(context, { name: 'Echo', baseUrl: 'https://httpbin.org', authStyle: 'bearer', apiKey: KEY });
  const echo = (await customApiCandidates(context, 'read', 'read anything from echo', 10)).find(tool => /_GET_REQUEST$/.test(tool.slug) && tool.toolkit === httpbin.toolkit)!;
  const { result: echoed } = await run(echo.slug, { path: '/anything/orders', query: { limit: 3 } }, 'read anything');
  const echoedText = JSON.stringify(echoed.data);
  check('The API received the key (it echoes it back)', /\[hidden\]/.test(echoedText));
  check('The echoed key is hidden from the result', !echoedText.includes(KEY));
  check('Query arguments arrived', /"limit":\s*"3"/.test(echoedText));
  const bearer = await run(echo.slug, { path: '/bearer' }, 'check bearer');
  check('httpbin accepted the Bearer key', bearer.result.statusCode === 200);
  const sameSite = await run(echo.slug, { path: '/redirect-to', query: { url: '/anything/after-redirect' } }, 'follow');
  check('Same-site redirect followed', /after-redirect/.test(JSON.stringify(sameSite.result.data)));
  let offSite = '';
  try { await run(echo.slug, { path: '/redirect-to', query: { url: 'https://example.com/' } }, 'redirect away'); } catch (error) { offSite = (error as Error).message; }
  check('Redirect to another site refused, key not sent there', /does not follow/.test(offSite), offSite);
  let leaving = '';
  try { await prepareCustomApiPlan({ context, slug: echo.slug, arguments: { path: '/../../etc' }, useCase: 'x' }); } catch (error) { leaving = (error as Error).message; }
  check('A path that leaves the API is refused before anything is sent', /not valid|leave/.test(leaving));
  let failure = '';
  try { await run(echo.slug, { path: '/status/404' }, 'missing'); } catch (error) { failure = (error as Error).message; }
  check('An API error says only the status code', failure === 'Your API answered with error 404.', failure);

  check('Every call wrote an ALLOW egress receipt first', receipts.length > 0 && receipts.every(item => item === 'ALLOW:EXACT_BOUNDARY_ALLOWED'), `${receipts.length} receipts`);
  console.log(failures ? `\n${failures} check(s) failed` : '\nAll live checks passed');
  process.exitCode = failures ? 1 : 0;
}

main().catch(error => { console.error('LIVE CHECK ERROR:', (error as Error).message); process.exitCode = 1; });
