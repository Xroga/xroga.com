import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { test, type TestContext } from 'node:test';
import express from 'express';
import type { AuthRequest } from '../middleware/auth.js';
import { createTenantContext } from '../security/tenantContext.js';
import { nativeReleaseFixture } from '../services/publish/__tests__/nativeReleaseFixture.js';
import router from './phase1.js';

const owner = '11111111-1111-4111-8111-111111111111', database = 'http://127.0.0.1:55439';
const sheet = (text: string, name = 'sales.csv', type = 'text/csv') => ({ name, mimeType: type, url: `data:${type};base64,${Buffer.from(text).toString('base64')}` });
const SALES = sheet('region,revenue\nNorth,1200\nSouth,950\n');

/** The real chat route, the real app selection, approval and workflow code; only the outside services are played. */
async function chat(t: TestContext) {
  const env = { NODE_ENV: 'test', SUPABASE_URL: database, SUPABASE_SERVICE_ROLE_KEY: 'synthetic-db-only', ZURELAY_API_KEY: 'synthetic-platform-model-key', COMPOSIO_API_KEY: 'synthetic-composio-key' };
  const prior = Object.fromEntries(Object.keys(env).map((key) => [key, process.env[key]]));
  Object.assign(process.env, env);
  t.after(() => { for (const key of Object.keys(env)) prior[key] === undefined ? delete process.env[key] : process.env[key] = prior[key]; });
  const consent = nativeReleaseFixture(owner), asked: Array<Record<string, unknown>> = [], ceilings: number[] = [], executed: string[] = [];
  let config: Record<string, unknown> = {}, run: Record<string, unknown> | null = null;
  const held = new Map<string, Record<string, unknown>>();
  const usage = { user_id: owner, plan_tier: 'spark', plan_budget_usd: 20, quota_period_start: `${new Date().toISOString().slice(0, 7)}-01`, input_tokens: 0, output_tokens: 0, spent_usd: 0, rollover_usd: 0, model_usage: {} };
  const originalFetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    const url = new URL(String(input instanceof Request ? input.url : input)), body = init?.body ? JSON.parse(String(init.body)) : {};
    if (url.origin === 'https://api.zurelay.com') {
      const given = JSON.parse(body.messages.at(-1).content) as Record<string, unknown>;
      asked.push({ ...given, system: body.messages[0].content });
      return Response.json({ id: 'synthetic', model: body.model, choices: [{ message: { content: JSON.stringify({ toolSlug: 'GMAIL_SEND_EMAIL', arguments: { recipient_email: 'maria@example.com', body: 'North 1200, South 950' }, summary: 'Email the sales figures to Maria' }) }, finish_reason: 'stop' }], usage: { prompt_tokens: 2, completion_tokens: 2, total_tokens: 4 } }, { headers: { 'x-request-id': 'synthetic', 'x-zurelay-model': body.model } });
    }
    if (url.origin === 'https://backend.composio.dev') {
      if (url.pathname.endsWith('/session')) { config = body; return Response.json({ session_id: 'trs_fixture', config }); }
      if (url.pathname.endsWith('/trs_fixture')) return Response.json({ session_id: 'trs_fixture', config });
      if (url.pathname.endsWith('/search')) return Response.json({ tool_schemas: { fixture: { tool_slug: 'GMAIL_SEND_EMAIL', toolkit: 'gmail', description: 'Send an email', input_schema: { type: 'object', properties: { recipient_email: { type: 'string' }, body: { type: 'string' } } } } } });
      if (url.pathname.endsWith('/toolkits')) return Response.json({ items: [{ slug: 'gmail', name: 'Gmail', connected_account: { id: 'ca_owner', status: 'ACTIVE' } }] });
      if (url.pathname.includes('/tools/')) return Response.json({ slug: 'GMAIL_SEND_EMAIL', toolkit: { slug: 'gmail' }, tags: ['destructiveHint'], input_parameters: { type: 'object' }, scopes: ['fixture.send'] });
      if (url.pathname.endsWith('/execute')) executed.push(url.pathname);
      assert.fail(`Unexpected app call: ${url.pathname}`);
    }
    assert.equal(url.origin, database, `No real service may be called: ${url.origin}`);
    if (/\/(?:production_audit_log|business_action_confirmations)$/.test(url.pathname)) return (await consent.database(url, init))!;
    if (url.pathname.endsWith('/business_workflow_runs')) {
      run = { ...run, ...body, ...(init?.method === 'POST' ? { id: randomUUID(), step_index: 0, current_confirmation_id: null, failure_code: null } : {}) };
      return Response.json(run);
    }
    if (url.pathname === '/rest/v1/user_token_usage') return Response.json(usage);
    if (url.pathname.endsWith('/reserve_xroga_provider_budget')) {
      ceilings.push(body.p_maximum_output_tokens);
      const row = { id: randomUUID(), user_id: owner, status: 'reserved', idempotency_key: body.p_idempotency_key, internal_route: body.p_internal_route, purpose: body.p_purpose, price_version: body.p_price_version, estimated_input_tokens: body.p_estimated_input_tokens, maximum_output_tokens: body.p_maximum_output_tokens, reserved_micro_usd: body.p_reservation_micro_usd };
      held.set(row.id, row);
      return Response.json(row);
    }
    if (url.pathname.endsWith('/settle_xroga_provider_budget')) return Response.json({ ...held.get(body.p_reservation_id), status: 'settled', settled_micro_usd: body.p_actual_micro_usd, provider_request_id: body.p_provider_request_id, actual_input_tokens: body.p_actual_input_tokens, cached_input_tokens: body.p_cached_input_tokens, output_tokens: body.p_output_tokens, reasoning_tokens: body.p_reasoning_tokens, tool_calls: body.p_tool_calls, search_calls: body.p_search_calls });
    if (url.pathname.endsWith('/record_ai_usage_atomic')) return Response.json({ userId: owner, receiptId: body.p_receipt_id, modelId: body.p_model_id, poolRole: body.p_pool_role, inputTokens: body.p_input, outputTokens: body.p_output, costUsd: body.p_cost_usd, ledgerId: '1', period: usage.quota_period_start, replayed: false, usage });
    return Response.json(null);
  });
  const app = express();
  app.use(express.json());
  app.use((req: AuthRequest, _res, next) => { req.userId = owner; req.tenantContext = createTenantContext({ userId: owner, via: 'remote_getuser' }); next(); });
  app.use(router);
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { server.close(); await once(server, 'close'); });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  return {
    asked, ceilings, executed, row: () => consent.row, run: () => run,
    send: async (message: string, attachments: unknown, capabilities = ['business.action', 'attachment.analyze']) => {
      const response = await originalFetch(`http://127.0.0.1:${address.port}/chat`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ message, attachments, goalContract: { version: '1.0', goal: message, desiredOutcome: message, semanticIntent: 'EXTERNAL_ACTION', requiredCapabilities: capabilities, requiredAuthorities: [], confidence: 1 } }) });
      return { status: response.status, body: await response.json() as Record<string, unknown> };
    },
  };
}

test('"email the figures in this sheet" reads the sheet, prepares the email and waits for the person', async (t) => {
  const f = await chat(t), answer = await f.send('Email the figures in this sheet to maria@example.com', [SALES]);
  assert.equal(answer.status, 200, JSON.stringify(answer.body));
  assert.equal(answer.body.intent, 'business_action_confirmation_required');
  assert.match(String(answer.body.response), /only its words and figures are used, the file itself is not sent along[\s\S]*Nothing has been changed yet/);
  const [evidence] = f.asked[0]!.referenceEvidence as Array<{ toolkit: string; data: string }>;
  assert.equal(evidence!.toolkit, 'attached_file');
  assert.match(evidence!.data, /North,1200/);
  assert.match(String(f.asked[0]!.system), /never say a file is attached/);
  const plan = f.row()!.plan;
  assert.equal(plan.forceConfirmation, true);
  assert.equal(plan.arguments.recipient_email, 'maria@example.com');
  assert.deepEqual(f.executed, []);
});

test('without a file the same request carries no evidence and keeps its small limit; a long file gets room to be written out', async (t) => {
  const f = await chat(t);
  assert.equal((await f.send('Email maria@example.com that I am late', undefined, ['business.action'])).status, 200);
  assert.deepEqual(f.asked[0]!.referenceEvidence, []);
  assert.doesNotMatch(String(f.asked[0]!.system), /attached_file/);
  assert.equal((await f.send('Email this list to maria@example.com', [sheet(`name,amount\n${Array.from({ length: 3_000 }, (_, at) => `Person ${at},${at}`).join('\n')}\n`)])).status, 200);
  assert.equal(f.ceilings[0], 1_500);
  assert.equal(f.ceilings.at(-1), 8_000);
});

test('a request with several app steps gives every step the sheet', async (t) => {
  const f = await chat(t), answer = await f.send('Send an email with these figures to maria@example.com and then send an email with these figures to omar@example.com', [SALES]);
  assert.equal(answer.status, 200, JSON.stringify(answer.body));
  assert.equal(answer.body.intent, 'business_workflow_awaiting_confirmation');
  assert.match(String(answer.body.response), /the file itself is not sent along/);
  assert.match((f.asked[0]!.referenceEvidence as Array<{ data: string }>)[0]!.data, /South,950/);
  assert.equal((f.run()!.outcomes as Array<{ toolkit: string }>)[0]!.toolkit, 'attached_file');
  assert.deepEqual(f.executed, []);
});

test('a file that cannot be read ends the request in plain words before any app or model is asked', async (t) => {
  const f = await chat(t), answer = await f.send('Email this to maria@example.com', [sheet('no pdf', 'scan.pdf', 'application/pdf')]);
  assert.equal(answer.status, 422);
  assert.match(JSON.stringify(answer.body), /could not read \\"scan\.pdf\\", so nothing was done in your apps/);
  assert.equal(f.asked.length, 0);
});
