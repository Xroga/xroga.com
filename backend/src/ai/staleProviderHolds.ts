import type { SupabaseClient } from '@supabase/supabase-js';
import { getGlobalSupabaseAdmin } from '../security/serviceRoleGuard.js';
import { actualProviderCostMicroUsd } from './providerBudget.js';
import { MODELS, type ModelId } from './models.js';

/**
 * Plan budget a server reserved for a model call and then never settled, because it died or could not tell what the
 * call cost. Without this, such a hold stays locked until the billing cycle ends. XROGA_STALE_HOLD_POLICY:
 * - `estimate`, the default (owner decision 2026-12-22): charge the price of what was sent, the one part known to have
 *   left, and give the rest back, as a reply cut off part way already is (owner decision 2026-12-15).
 * - `release`: give all of it back.
 * - `hold`: leave it locked.
 * Only model calls have a price here; a web or voice hold is left as it is.
 *
 * Each hold ends through the same database functions a live call uses, which recheck its owner and state under a lock.
 */
export type StaleHoldPolicy = 'hold' | 'estimate' | 'release';

export function staleHoldPolicy(env: NodeJS.ProcessEnv = process.env): StaleHoldPolicy {
  const value = env.XROGA_STALE_HOLD_POLICY?.trim() || 'estimate';
  if (value !== 'hold' && value !== 'estimate' && value !== 'release') throw new Error('XROGA_STALE_HOLD_POLICY must be hold, estimate or release.');
  return value;
}

/** Twice the longest any model call may run (LONGEST_MODEL_CALL_MS), so a live call's hold is never touched. */
export const STALE_HOLD_MS = 2 * 60 * 60_000;
/**
 * Some calls reserve for their input in bytes, a deliberate ceiling (Builder, the computer agent, web research), others
 * in tokens, and the row does not say which. About four characters make a token, so a quarter of the figure is never
 * more than what was sent; a hold recorded in tokens is charged less than it might have cost, never more.
 */
const BYTES_PER_TOKEN = 4;
const PAGE = 100;
/** The most one step ends, and the most it steps over because the database refused them. */
const MOST_ENDED = 1_000;
const MOST_REFUSED = 5_000;
/** The longest one step works. What is left waits for the next one, a minute or so later. */
export const HOLD_STEP_MS = 20_000;
/** Routes with a price. Other holds are not read for an estimate, so any number of them cannot crowd these out. */
const PRICED = (Object.keys(MODELS) as ModelId[]).filter((modelId) => {
  try { return actualProviderCostMicroUsd({ modelId, inputTokens: 1, outputTokens: 0 }) >= 0; } catch { return false; }
});

interface Hold { id: string; user_id: string; internal_route: string; estimated_input_tokens: number | string; reserved_micro_usd: number | string }

/** One maintenance step. Returns how many holds were ended and how much was given back. */
export async function recoverStaleProviderHolds(policy = staleHoldPolicy(), client?: SupabaseClient, now = Date.now()): Promise<{ ended: number; returnedMicroUsd: number }> {
  const result = { ended: 0, returnedMicroUsd: 0 };
  if (policy === 'hold') return result;
  const db = client ?? getGlobalSupabaseAdmin('stale_provider_hold_recovery');
  const started = performance.now();
  const inTime = () => performance.now() - started < HOLD_STEP_MS;
  // Holds left as they are stay at the front of the list, so each page starts after them.
  let kept = 0;
  while (result.ended < MOST_ENDED && kept < MOST_REFUSED && inTime()) {
    const open = db.from('xroga_provider_reservations')
      .select('id,user_id,internal_route,estimated_input_tokens,reserved_micro_usd')
      .in('status', ['reserved', 'pending_reconciliation']);
    const { data, error } = await (policy === 'estimate' ? open.in('internal_route', PRICED) : open)
      .lt('updated_at', new Date(now - STALE_HOLD_MS).toISOString())
      .order('updated_at', { ascending: true }).order('id', { ascending: true }).range(kept, kept + PAGE - 1);
    if (error) throw new Error('Stale provider holds could not be read.');
    const holds = (data ?? []) as Hold[];
    for (const hold of holds) {
      if (!inTime()) break;
      if (!await end(hold)) kept += 1;
    }
    if (holds.length < PAGE) break;
  }
  if (result.ended) console.info('[provider-budget] stale holds ended', { policy, ...result });
  return result;

  async function end(hold: Hold): Promise<boolean> {
    const reserved = Number(hold.reserved_micro_usd);
    const input = Math.ceil(Number(hold.estimated_input_tokens) / BYTES_PER_TOKEN);
    let charge = 0;
    if (policy === 'estimate') {
      // A model no longer in the price list has no price to estimate with, so its hold is left as it is.
      try { charge = Math.min(reserved, actualProviderCostMicroUsd({ modelId: hold.internal_route as ModelId, inputTokens: input, outputTokens: 0 })); }
      catch { return false; }
    }
    const ended = policy === 'estimate'
      ? await db.rpc('settle_xroga_provider_budget', {
        p_user_id: hold.user_id, p_reservation_id: hold.id, p_actual_micro_usd: charge,
        // Marked, so an estimate is never read as the provider's own figure.
        p_provider_request_id: `estimate:stale-hold:${hold.id}`,
        p_actual_input_tokens: input, p_cached_input_tokens: 0, p_output_tokens: 0,
        p_reasoning_tokens: 0, p_tool_calls: 0, p_search_calls: 0 })
      : await db.rpc('release_xroga_provider_budget', {
        p_user_id: hold.user_id, p_reservation_id: hold.id, p_error_category: 'stale_hold', p_pending_reconciliation: false });
    if (ended.error) return false;
    result.ended += 1;
    result.returnedMicroUsd += reserved - charge;
    return true;
  }
}
