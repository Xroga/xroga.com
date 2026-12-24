import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { createTenantContext } from '../../security/tenantContext.js';
import { cachedComposioValue, listConnectedComposioToolkits, searchComposioTools } from './composioClient.js';

/** A Composio that answers after a while and counts how many calls had to wait for one another. */
test('the checks of an app search run beside what they guard, and still stop it', async (t) => {
  const owner = randomUUID(), context = createTenantContext({ userId: owner, via: 'remote_getuser' }), LATE = 15;
  const env = { COMPOSIO_API_KEY: 'synthetic-speed-key', SUPABASE_URL: 'https://speed-fixture.invalid', SUPABASE_SERVICE_ROLE_KEY: 'synthetic-store' };
  const prior = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(() => { for (const [key, value] of Object.entries(prior)) if (value === undefined) delete process.env[key]; else process.env[key] = value; });
  let foreign = false, calls = 0, inRow = 0;
  t.mock.method(globalThis, 'fetch', async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.origin === env.SUPABASE_URL) return Response.json(url.pathname.endsWith('/user_integrations') ? null : JSON.parse(String(init?.body ?? '{}')));
    calls++;
    // A call that starts after another has answered waited for it.
    const place = inRow + 1;
    await new Promise((done) => setTimeout(done, LATE));
    inRow = Math.max(inRow, place);
    if (url.pathname.endsWith('/toolkits')) return Response.json({ items: [{ slug: 'gmail', name: 'Gmail', connected_account: { id: 'ca_1', status: 'ACTIVE' } }] });
    if (url.pathname.endsWith('/search')) return Response.json({ tool_schemas: { a: { toolkit: 'gmail', tool_slug: 'GMAIL_FETCH_EMAILS' } } });
    return Response.json({ session_id: 'trs_owned', config: { user_id: `xroga:${foreign ? randomUUID() : owner}`, tags: ['readOnlyHint'] } });
  });
  const found = await searchComposioTools(owner, { query: 'Get my newest Gmail emails' }, context);
  t.diagnostic(`${calls} calls, waited for ${inRow} in a row`);
  assert.equal(found.tools[0]?.slug, 'GMAIL_FETCH_EMAILS');
  assert.equal(found.connected?.[0]?.connectedAccountId, 'ca_1');
  // Session made, session checked, apps, search. It was six in a row.
  assert.equal(inRow, 4);

  foreign = true;
  await assert.rejects(listConnectedComposioToolkits(owner, { sessionId: 'trs_owned' }, context));
  await assert.rejects(searchComposioTools(owner, { query: 'Get my newest Gmail emails', sessionId: 'trs_owned' }, context));
});

test('the app catalogue answers from its kept copy while a new one is read, and people asking together share one read', async (t) => {
  const key = process.env.COMPOSIO_API_KEY;
  process.env.COMPOSIO_API_KEY = 'synthetic-speed-key';
  t.after(() => { if (key === undefined) delete process.env.COMPOSIO_API_KEY; else process.env.COMPOSIO_API_KEY = key; });
  t.mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
  let loads = 0;
  const load = async () => { loads++; await Promise.resolve(); return `copy ${loads}`; };
  assert.deepEqual(await Promise.all([cachedComposioValue('speed', load), cachedComposioValue('speed', load)]), ['copy 1', 'copy 1']);
  assert.equal(loads, 1);
  t.mock.timers.setTime(1_000_000 + 6 * 60_000);
  assert.equal(await cachedComposioValue('speed', load), 'copy 1');
  await new Promise((done) => setImmediate(done));
  assert.equal(await cachedComposioValue('speed', load), 'copy 2');
  t.mock.timers.setTime(1_000_000 + 13 * 60_000);
  assert.equal(await cachedComposioValue('speed', async () => { throw new Error('down'); }), 'copy 2');
  t.mock.timers.setTime(1_000_000 + 3 * 60 * 60_000);
  assert.equal(await cachedComposioValue('speed', load), 'copy 3');
});
