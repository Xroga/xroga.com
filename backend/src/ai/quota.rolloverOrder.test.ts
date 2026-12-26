import assert from 'node:assert/strict';
import { test } from 'node:test';
import { recordUsage } from './quota.js';

// increment_user_token_usage is the only write that resets a row for a new month; merge_user_model_usage also moves
// the row's month. If the merge landed first, the counter would treat last month's spend as this month's.
test('recordUsage writes the usage counter before the per-model merge and the ledger', async t => {
  const keys = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']; const previous = keys.map(key => process.env[key]);
  t.after(() => keys.forEach((key, index) => { if (previous[index] === undefined) delete process.env[key]; else process.env[key] = previous[index]; }));
  process.env.SUPABASE_URL = 'http://127.0.0.1:49195'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'synthetic-only';
  const owner = '22222222-2222-4222-8222-222222222222';
  // A row still in an earlier month: the case where the order matters.
  const row = { user_id: owner, plan_tier: 'spark', plan_budget_usd: 20, quota_period_start: '2020-01-01',
    input_tokens: 10, output_tokens: 5, spent_usd: 3, rollover_usd: 0, model_usage: {} };
  const started: string[] = [];
  let releaseCounter!: () => void;
  const counterHeld = new Promise<void>(resolve => { releaseCounter = resolve; });
  t.mock.method(globalThis, 'fetch', async (input: Parameters<typeof fetch>[0]) => {
    const url = new URL(String(input)); assert.equal(url.origin, 'http://127.0.0.1:49195');
    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      const name = url.pathname.slice('/rest/v1/rpc/'.length);
      started.push(name);
      if (name === 'increment_user_token_usage') await counterHeld;
      return Response.json(null);
    }
    return Response.json(row);
  });
  const recording = recordUsage(owner, 'kimi_k3', 4, 2);
  // Give every write that is not waiting on the counter the chance to start.
  for (let i = 0; i < 20 && !started.includes('increment_user_token_usage'); i++) await new Promise(resolve => setTimeout(resolve, 5));
  await new Promise(resolve => setTimeout(resolve, 50));
  assert.deepEqual(started, ['increment_user_token_usage'], 'nothing else is written while the counter write is unanswered');
  releaseCounter();
  await recording;
  assert.equal(started[0], 'increment_user_token_usage');
  assert.deepEqual(started.slice(1).sort(), ['insert_ai_usage_ledger', 'merge_user_model_usage']);
});
