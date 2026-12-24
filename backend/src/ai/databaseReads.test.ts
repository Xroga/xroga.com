import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createTenantContext } from '../security/tenantContext.js';
import { withSupabaseSourceFixture } from '../services/integrations/__tests__/supabaseSourceFixture.js';
import { supabaseProjectReads } from '../services/integrations/supabaseProvision.js';
import { describeDatabase, describeErrors, describeFunctions, functionsNamed } from './databaseLook.js';

const context = createTenantContext({ userId: '11111111-1111-4111-8111-111111111111', via: 'remote_getuser' });

test('the project is read through the real transport, in the shapes Supabase answers with', async (t) => {
  const asked: string[] = [];
  t.mock.method(globalThis, 'fetch', withSupabaseSourceFixture(t, context, async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = new URL(String(input)), path = url.pathname.replace('/v1/projects/abcdefgh/', '');
    asked.push(path);
    if (url.pathname === '/v2/projects/abcdefgh/advisors/run') {
      assert.equal(init?.method, 'POST');
      return Response.json({ data: { type: 'project_advisors', attributes: { lints: [{ name: 'log_auth_error_rate_high', level: 'ERROR', title: 'Sign-in fails often', description: 'why' }] } } });
    }
    assert.equal(init?.method ?? 'GET', 'GET');
    if (path === 'types/typescript') return Response.json({ types: 'export type Database = { public: { Tables: { orders: { Row: { id: string } } } } }' });
    if (path.startsWith('advisors/')) return Response.json({ lints: [{ name: 'rls', level: 'ERROR', title: 'RLS disabled', description: 'Open table', metadata: { schema: 'public', name: 'orders' } }] });
    if (path === 'storage/buckets') return Response.json([{ id: 'invoices', name: 'invoices', public: false }]);
    if (path === 'database/migrations') return Response.json([{ version: '20260101', name: 'orders' }]);
    if (path === 'functions') return Response.json([{ slug: 'send-invoice', status: 'ACTIVE', verify_jwt: true }]);
    if (path === 'analytics/endpoints/logs') return Response.json({ result: [{ timestamp: 1, event_message: 'relation "carts" does not exist' }] });
    if (path === 'functions/send-invoice/body') {
      assert.match(new Headers(init?.headers).get('accept') ?? '', /multipart\/form-data/);
      const form = new FormData();
      form.append('metadata', '{}');
      form.append('file', new Blob(['Deno.serve(() => new Response("sent"))']), 'source/index.ts');
      form.append('file', new Blob([`const key = "${'sk_li' + 've_'}${'a1B2c3D4'.repeat(4)}"`]), 'source/keys.ts');
      return new Response(form);
    }
    return Response.json({ message: 'no' }, { status: 404 });
  }) as typeof fetch);
  const reads = supabaseProjectReads('SYNTHETIC_TOKEN', 'https://abcdefgh.supabase.co', context);
  const told = await describeDatabase(reads);
  assert.match(told, /orders: \{ Row/);
  assert.match(told, /RLS disabled \(public\.orders\)/);
  assert.match(told, /send-invoice \(needs a signed-in caller\)/);
  assert.match(told, /invoices \(private:[\s\S]*20260101 orders/);
  assert.doesNotMatch(told, /could not be read/);
  const errors = await describeErrors(reads);
  assert.match(errors, /relation "carts" does not exist/);
  assert.match(errors, /ERROR: Sign-in fails often/);
  assert.doesNotMatch(errors, /could not be read/);

  const source = await describeFunctions(reads, ['send-invoice', 'missing-one']);
  assert.match(source, /new Response\("sent"\)/);
  assert.match(source, /keys\.ts/);
  assert.doesNotMatch(source, /a1B2c3D4/);
  assert.match(source, /missing-one.*could not be read/);
  await assert.rejects(reads.source('../../../secrets'));
  assert.ok(!asked.some((path) => path.includes('secrets')));
});

test('a line names the functions whose code is wanted', () => {
  assert.deepEqual(functionsNamed(['database function send-invoice', 'database: functions a_b, c', 'database', 'database logs']), ['send-invoice', 'a_b', 'c']);
});
