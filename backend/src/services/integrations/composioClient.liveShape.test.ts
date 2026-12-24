import assert from 'node:assert/strict';
import test from 'node:test';
import { getComposioCatalogToolkit, listComposioCatalogCategories } from './composioClient.js';

// Shapes seen from the live provider on 2026-12-22: a single toolkit's detail lists its sign-in methods in
// auth_config_details (no auth_schemes), and the category list repeats ids tens of thousands of times.
test('a toolkit detail without auth_schemes takes its sign-in methods from auth_config_details', async (t) => {
  const previousFetch = globalThis.fetch, previousKey = process.env.COMPOSIO_API_KEY;
  process.env.COMPOSIO_API_KEY = 'fixture-only';
  globalThis.fetch = (async (input) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith('/toolkits/livegmail')) return Response.json({ slug: 'livegmail', name: 'Gmail',
      composio_managed_auth_schemes: ['OAUTH2'], auth_config_details: [{ name: 'oauth', mode: 'OAUTH2' }, { name: 's2s', mode: 'S2S_OAUTH2' }, { name: 'again', mode: 'OAUTH2' }] });
    if (url.pathname.endsWith('/toolkits/categories')) return Response.json({ items: [
      ...Array.from({ length: 5_000 }, (_, index) => ({ id: index % 2 ? 'crm' : 'productivity', name: index % 2 ? 'CRM' : 'productivity' })),
      { id: 'popular', name: 'popular' },
    ] });
    throw new Error(`Unexpected URL: ${url.pathname}`);
  }) as typeof fetch;
  t.after(() => { globalThis.fetch = previousFetch; if (previousKey === undefined) delete process.env.COMPOSIO_API_KEY; else process.env.COMPOSIO_API_KEY = previousKey; });

  const toolkit = await getComposioCatalogToolkit('livegmail');
  assert.deepEqual(toolkit.authSchemes, ['OAUTH2', 'S2S_OAUTH2']);
  assert.deepEqual(toolkit.managedAuthSchemes, ['OAUTH2']);
  const categories = await listComposioCatalogCategories();
  assert.deepEqual(categories.map(category => category.id), ['crm', 'popular', 'productivity']);
});

test('an expired connection says to reconnect the app instead of a generic failure', async (t) => {
  const previousFetch = globalThis.fetch, previousKey = process.env.COMPOSIO_API_KEY;
  process.env.COMPOSIO_API_KEY = 'fixture-only';
  // The provider's live answer for an account it still listed as ACTIVE (2026-12-22, Canva MCP).
  globalThis.fetch = (async () => Response.json({ error: { message: "Connected account ca_x for toolkit 'canva_mcp' is in EXPIRED state",
    code: 1820, slug: 'ActionExecute_ConnectedAccountExpired', status: 410 } }, { status: 410 })) as typeof fetch;
  t.after(() => { globalThis.fetch = previousFetch; if (previousKey === undefined) delete process.env.COMPOSIO_API_KEY; else process.env.COMPOSIO_API_KEY = previousKey; });
  await assert.rejects(getComposioCatalogToolkit('expiredapp'), (error: Error & { providerMessage?: string }) => {
    assert.match(error.message, /connection has expired\. Reconnect the app in Plugins/);
    assert.match(String(error.providerMessage), /EXPIRED state/);
    assert.doesNotMatch(String(error.providerMessage), /composio/i);
    return true;
  });
});
