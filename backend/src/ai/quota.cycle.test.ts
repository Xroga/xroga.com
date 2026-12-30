import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assertHasQuota } from './quota.js';
import './planUsageRule.js';

// The older monthly counter said "used up" on the free budget while the person's cycle, which the meter shows, had most
// of a larger plan open. The cycle decides.
test('a used-up monthly counter does not refuse a person whose billing cycle has capacity', async t => {
  const keys = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']; const previous = keys.map(key => process.env[key]);
  t.after(() => keys.forEach((key, index) => { if (previous[index] === undefined) delete process.env[key]; else process.env[key] = previous[index]; }));
  process.env.SUPABASE_URL = 'http://127.0.0.1:49195'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'synthetic-only';
  const owner = '22222222-2222-4222-8222-222222222222';
  const day = 86_400_000;
  let settled = 3_000_000;
  t.mock.method(globalThis, 'fetch', async (input: Parameters<typeof fetch>[0]) => {
    const url = new URL(String(input));
    if (url.pathname === '/rest/v1/user_token_usage') return Response.json({
      user_id: owner, plan_tier: 'free', plan_budget_usd: 1.65, quota_period_start: `${new Date().toISOString().slice(0, 7)}-01`,
      input_tokens: 10, output_tokens: 5, spent_usd: 3.2, rollover_usd: 1.4, model_usage: {},
    });
    if (url.pathname === '/rest/v1/xroga_billing_cycles') return Response.json({
      cycle_kind: 'promotion', status: 'active', pacing: 'full_access', starts_at: new Date(Date.now() - 8 * day).toISOString(),
      ends_at: new Date(Date.now() + 22 * day).toISOString(), entitlement_micro_usd: 20_000_000, settled_micro_usd: settled,
      reserved_micro_usd: 0, accounting_safety_hold_micro_usd: 0, accelerated_unlock_micro_usd: 17_500_000,
    });
    return Response.json(null);
  });
  assert.equal((await assertHasQuota(owner)).creditRemainingUsd, 0);
  settled = 20_000_000;
  await assert.rejects(assertHasQuota(owner), { code: 'OUT_OF_TOKENS' });
});
