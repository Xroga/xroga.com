import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import { actualProviderCostMicroUsd } from './providerBudget.js';
import { HOLD_STEP_MS, STALE_HOLD_MS, recoverStaleProviderHolds, staleHoldPolicy } from './staleProviderHolds.js';

const NOW = Date.parse('2026-12-22T12:00:00Z');
const model = 'deepseek_v4_1_flash_1017' as const;
type Row = { id: string; user_id: string; status: string; updated_at: string; internal_route: string; estimated_input_tokens: number; reserved_micro_usd: number; settled?: number };
const row = (id: string, over: Partial<Row> = {}): Row => ({ id, user_id: `owner-${id}`, status: 'reserved', updated_at: new Date(NOW - STALE_HOLD_MS - 1_000).toISOString(),
  internal_route: model, estimated_input_tokens: 10_000, reserved_micro_usd: 900_000, ...over });

/** Just the query and the two existing database functions this uses. */
function client(rows: Row[], fail = new Set<string>()) {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const db = {
    from(table: string) {
      assert.equal(table, 'xroga_provider_reservations');
      let found = rows;
      const query = {
        select: () => query, order: () => query,
        in: (column: 'status' | 'internal_route', values: string[]) => { found = found.filter((one) => values.includes(one[column])); return query; },
        lt: (_: string, before: string) => { found = found.filter((one) => one.updated_at < before); return query; },
        range: async (from: number, to: number) => ({ data: found.slice(from, to + 1), error: null }),
      };
      return query;
    },
    async rpc(name: string, args: Record<string, unknown>) {
      calls.push({ name, args });
      const one = rows.find((item) => item.id === args.p_reservation_id && item.user_id === args.p_user_id)!;
      if (fail.has(one.id)) return { data: null, error: { message: 'provider_cycle_owner_mismatch' } };
      one.status = name.startsWith('settle') ? 'settled' : 'released';
      return { data: one, error: null };
    },
  };
  return { calls, db: db as unknown as SupabaseClient };
}

test('what was sent is charged unless told otherwise, and hold leaves everything as it is', async () => {
  assert.equal(staleHoldPolicy({}), 'estimate');
  assert.equal(staleHoldPolicy({ XROGA_STALE_HOLD_POLICY: 'hold' }), 'hold');
  assert.throws(() => staleHoldPolicy({ XROGA_STALE_HOLD_POLICY: 'everything' }));
  const { db, calls } = client([row('a')]);
  assert.deepEqual(await recoverStaleProviderHolds('hold', db, NOW), { ended: 0, returnedMicroUsd: 0 });
  assert.equal(calls.length, 0);
});

test('estimate charges the price of what was sent, marked as an estimate, and gives back the rest', async () => {
  const rows = [row('a'), row('b', { status: 'pending_reconciliation' })];
  const { db, calls } = client(rows);
  // The recorded figure may be bytes, so a quarter of it is priced: never more than what was sent.
  const price = actualProviderCostMicroUsd({ modelId: model, inputTokens: 2_500, outputTokens: 0 });
  assert.ok(price > 0 && price < 900_000);
  assert.deepEqual(await recoverStaleProviderHolds('estimate', db, NOW), { ended: 2, returnedMicroUsd: 2 * (900_000 - price) });
  assert.deepEqual(calls.map((call) => [call.name, call.args.p_user_id, call.args.p_actual_micro_usd]), [
    ['settle_xroga_provider_budget', 'owner-a', price], ['settle_xroga_provider_budget', 'owner-b', price]]);
  assert.match(String(calls[0]!.args.p_provider_request_id), /^estimate:/);
  assert.equal(calls[0]!.args.p_actual_input_tokens, 2_500);
});

test('a web or voice hold has no price to estimate with and is left as it is', async () => {
  const { db, calls } = client([row('web', { internal_route: 'web.deepseek_search', estimated_input_tokens: 0 }), row('voice', { internal_route: 'voice.scribe' })]);
  assert.equal((await recoverStaleProviderHolds('estimate', db, NOW)).ended, 0);
  assert.equal(calls.length, 0);
});

test('an estimate is never above the hold', async () => {
  const { db, calls } = client([row('a', { estimated_input_tokens: 90_000_000, reserved_micro_usd: 5 })]);
  await recoverStaleProviderHolds('estimate', db, NOW);
  assert.equal(calls[0]!.args.p_actual_micro_usd, 5);
});

test('release gives all of it back', async () => {
  const { db, calls } = client([row('a')]);
  assert.deepEqual(await recoverStaleProviderHolds('release', db, NOW), { ended: 1, returnedMicroUsd: 900_000 });
  assert.equal(calls[0]!.args.p_pending_reconciliation, false);
});

test('a call that may still be running, and one already accounted for, are never touched', async () => {
  const { db, calls } = client([row('live', { updated_at: new Date(NOW - 56 * 60_000).toISOString() }), row('done', { status: 'settled' }), row('back', { status: 'released' })]);
  assert.equal((await recoverStaleProviderHolds('estimate', db, NOW)).ended, 0);
  assert.equal(calls.length, 0);
});

test('holds that cannot be ended do not keep the ones behind them waiting', async () => {
  const stuck = Array.from({ length: 150 }, (_, index) => row(`old-${index}`, index % 2 ? { internal_route: 'retired_model' } : {}));
  const fine = Array.from({ length: 120 }, (_, index) => row(`ok-${index}`));
  const { db } = client([...stuck, ...fine], new Set(stuck.map((one) => one.id)));
  assert.equal((await recoverStaleProviderHolds('estimate', db, NOW)).ended, 120);
});

test('any number of web and voice holds in front never keeps a model hold waiting', async () => {
  const front = Array.from({ length: 1_500 }, (_, index) => row(`web-${index}`, { internal_route: index % 2 ? 'web.deepseek_search' : 'voice.whisper-1' }));
  const { db, calls } = client([...front, row('model')]);
  assert.equal((await recoverStaleProviderHolds('estimate', db, NOW)).ended, 1);
  assert.equal(calls.length, 1);
});

test('more than a thousand holds the database refuses still do not hide the ones behind them', async () => {
  const refused = Array.from({ length: 1_200 }, (_, index) => row(`bad-${index}`));
  const { db } = client([...refused, row('model')], new Set(refused.map((one) => one.id)));
  assert.equal((await recoverStaleProviderHolds('estimate', db, NOW)).ended, 1);
});

test('one step stops after its time and leaves the rest for the next', async (t) => {
  let clock = 0;
  t.mock.method(performance, 'now', () => clock);
  const rows = ['a', 'b', 'c'].map((id) => row(id));
  const { db } = client(rows);
  const rpc = db.rpc.bind(db);
  (db as unknown as { rpc: unknown }).rpc = async (name: string, args: Record<string, unknown>) => { clock += HOLD_STEP_MS; return rpc(name as never, args as never); };
  assert.equal((await recoverStaleProviderHolds('estimate', db, NOW)).ended, 1);
  assert.equal((await recoverStaleProviderHolds('estimate', db, NOW)).ended, 1);
  assert.deepEqual(rows.map((one) => one.status), ['settled', 'settled', 'reserved']);
});
