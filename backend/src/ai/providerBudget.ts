import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { getSupabaseAdmin } from '../config/supabase.js';
import { requireResourceOwner, requireTenantContext, type TenantContext } from '../security/tenantContext.js';
import { MODELS, assertActiveModelId, isZurelayInclusiveUsageModel, requirePricing, resolveModelSpec, type ModelId } from './models.js';

/** The database admits provider requests under the routes it knows. The Browser Operator model books under the 1017 route (same price, same pool) until a migration names 1214. */
export function reservationRoute(modelId: ModelId): ModelId { return modelId === 'deepseek_v4_1_flash_1214' ? 'deepseek_v4_1_flash_1017' : modelId; }
import { normalizeProviderError } from './providerRuntime.js';
import { capacityUnavailableError } from './capacityUnavailable.js';
import { PostCompletionAccountingError, recordCompletedProviderUsage } from './postCompletionAccounting.js';
import { registerModelSdkAdmission, modelAdmissionDenied, MODEL_REDIRECT_AFTER_DISPATCH } from './modelSdkAdmission.js';
import type { BoundModelDispatch, ModelPayload } from './tenantModelDispatch.js';
import { assertProviderEnabled, assertModelSelection, type ModelEscalation } from './providerPolicy.js';

export const SHARED_PROVIDER_ENTITLEMENT_MICRO_USD = 20_000_000;
export const FREE_PROVIDER_ENTITLEMENT_MICRO_USD = 1_650_000;
export const PROVIDER_PRICE_VERSION = 'zurelay-2026-11-03-v2';
export type BudgetPurpose = 'daily_work' | 'complexity' | 'completion';

export interface ProviderUsageResult {
  providerCostMicroUsd?: number;
  providerRequestId?: string;
  inputTokens: number;
  cachedInputTokens?: number;
  outputTokens: number;
  reasoningTokens?: number;
  toolCalls?: number;
  searchCalls?: number;
}

export interface ProviderReservation {
  id: string;
  reservedMicroUsd: number;
  priceVersion: string;
}

type AdmittedOperationsAction = Record<string, unknown>;

export interface EntitlementStatus {
  state: 'free_active' | 'promotional_active' | 'promotional_expired' | 'paid_active' | 'past_due' | 'paused' | 'cancelled' | 'billing_unavailable';
  pacing: 'balanced_month' | 'full_access' | null;
  startsAt: string | null;
  endsAt: string | null;
  nextUnlockAt: string | null;
  capacityRemainingPercent: number | null;
  availableNowPercent: number | null;
  promotionActivationDeadline: string;
  requiresCard: boolean;
  autoChargesAtPromotionEnd: boolean;
}

type MemoryCycle = {
  kind: 'free' | 'promotion' | 'paid';
  startsAt: Date;
  endsAt: Date;
  pacing: 'balanced_month' | 'full_access';
  acceleratedUnlockMicroUsd: number;
  settled: number;
  reserved: number;
  entitlement: number;
};

const memoryCycles = new Map<string, MemoryCycle>();
const memoryReservations = new Map<string, { userId: string; idempotencyKey: string; amount: number; status: string;
  modelId: ModelId; purpose: BudgetPurpose; estimatedInputTokens: number; maximumOutputTokens: number }>();

function exactAccountingCount(value: unknown, expected: number): boolean {
  return (typeof value === 'number' || (typeof value === 'string' && /^\d+$/.test(value))) &&
    Number.isSafeInteger(Number(value)) && Number(value) === expected;
}

function asSafeInteger(value: number): number {
  if (!Number.isFinite(value) || value < 0 || value > Number.MAX_SAFE_INTEGER) throw new Error('Invalid provider accounting amount');
  return Math.max(0, Math.min(Number.MAX_SAFE_INTEGER, Math.round(value)));
}

function requireUsageCounts(...values: number[]): void {
  if (values.some(value => !Number.isSafeInteger(value) || value < 0)) throw new Error('Invalid provider usage count');
}

export function estimateProviderReservationMicroUsd(input: {
  modelId: ModelId;
  estimatedInputTokens: number;
  maximumOutputTokens: number;
  billingTolerance?: number;
}): number {
  requireUsageCounts(input.estimatedInputTokens, input.maximumOutputTokens);
  if (input.billingTolerance !== undefined && (!Number.isFinite(input.billingTolerance) || input.billingTolerance < 1)) throw new Error('Invalid provider billing tolerance');
  const price = requirePricing(input.modelId);
  // A Claude cache write can cost up to twice ordinary input. Reserve that
  // upper bound, not an assumed cache discount, before permitting Sonnet.
  const inputCost = (Math.max(0, input.estimatedInputTokens) * price.inputUsdPer1M
    * (input.modelId === 'claude_sonnet_5_5' ? 2 : 1));
  const outputCost = (Math.max(0, input.maximumOutputTokens) * price.outputUsdPer1M);
  const tolerance = Math.max(1, input.billingTolerance ?? 1.2);
  // Rates are USD per one million tokens; multiplying by one converts USD to micro-USD.
  return Math.max(1_000, asSafeInteger((inputCost + outputCost) * tolerance));
}

export function actualProviderCostMicroUsd(input: {
  modelId: ModelId;
  inputTokens: number;
  cachedInputTokens?: number;
  outputTokens: number;
  reasoningTokens?: number;
  providerCostMicroUsd?: number;
}): number {
  requireUsageCounts(input.inputTokens, input.outputTokens, input.cachedInputTokens ?? 0, input.reasoningTokens ?? 0);
  if (input.providerCostMicroUsd !== undefined) {
    requireUsageCounts(input.providerCostMicroUsd);
    return input.providerCostMicroUsd;
  }
  const price = requirePricing(input.modelId);
  const isZurelay=isZurelayInclusiveUsageModel(input.modelId);
  if(isZurelay&&(input.cachedInputTokens??0)>input.inputTokens)throw new Error('Invalid provider usage');
  const cachedInput = Math.min(Math.max(0, input.cachedInputTokens ?? 0), Math.max(0, input.inputTokens));
  const billableInput = Math.max(0, input.inputTokens - cachedInput);
  // Zurelay's completion_tokens already includes hidden reasoning. Historical
  // adapters used disjoint counters, and retain their original pricing meaning.
  const inclusiveOutput = isZurelayInclusiveUsageModel(input.modelId);
  if (inclusiveOutput && (input.reasoningTokens ?? 0) > input.outputTokens) throw new Error('Invalid provider usage');
  const billableOutput = Math.max(0, input.outputTokens + (inclusiveOutput ? 0 : input.reasoningTokens ?? 0));
  // Published 2026-11-03 model-page cache-read rates. Cache writes remain
  // refused at the wire boundary until their separate usage receipt is verified.
  const cacheRate=input.modelId==='deepseek_v4_1_flash_1017'||input.modelId==='deepseek_v4_1_flash_1214'?.00074:input.modelId==='claude_sonnet_5_5'?.079:price.inputUsdPer1M;
  const priced=billableInput*price.inputUsdPer1M+cachedInput*cacheRate+billableOutput*price.outputUsdPer1M;
  // New low-cost requests must not disappear into repeated sub-micro rounding.
  return asSafeInteger(inclusiveOutput ? Math.ceil(priced) : priced);
}

export function unlockedEntitlementMicroUsd(input: {
  startsAt: Date;
  now: Date;
  pacing: 'balanced_month' | 'full_access';
  purpose: BudgetPurpose;
  acceleratedUnlockMicroUsd?: number;
  /** The active cycle's real ceiling. Defaults to the paid/shared ceiling for callers that do not supply one. */
  entitlementMicroUsd?: number;
}): number {
  const elapsed = input.now.getTime() - input.startsAt.getTime();
  if (elapsed < 0) return 0;
  const day = Math.min(30, Math.max(1, Math.floor(elapsed / 86_400_000) + 1));
  const daily = input.pacing === 'full_access' ? 12_000_000 : Math.min(12_000_000, day * 400_000);
  const complexity = input.pacing === 'full_access'
    ? 5_500_000
    : day >= 22 ? 5_500_000 : day >= 15 ? 4_125_000 : day >= 8 ? 2_750_000 : 1_375_000;
  const completion = input.purpose === 'completion' ? 2_500_000 : 0;
  const entitlement = asSafeInteger(
    input.entitlementMicroUsd ?? SHARED_PROVIDER_ENTITLEMENT_MICRO_USD,
  );
  return Math.min(
    entitlement,
    Math.max(daily + complexity, input.acceleratedUnlockMicroUsd ?? 0) + completion,
  );
}

function boundedPercent(numerator: number, denominator: number): number | null {
  if (!Number.isFinite(denominator) || denominator <= 0) return null;
  const percent = (Math.max(0, numerator) / denominator) * 100;
  return Math.min(100, Math.max(0, Math.round(percent * 10) / 10));
}

function hasDurableStore(): boolean {
  const configured = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (!configured && process.env.NODE_ENV === 'production') throw new Error('Durable provider accounting is unavailable');
  return configured;
}

export async function activatePaidCycle(context: TenantContext, input: {
  userId: string;
  providerReference: string;
  startsAt: Date;
  endsAt: Date;
}): Promise<EntitlementStatus> {
  const { userId } = requireTenantContext(context);
  requireResourceOwner(context, input.userId);
  // Keep the verified subject and payment-period intent fixed across RPC waits.
  input = structuredClone(input);
  if (!input.providerReference.trim()) throw new Error('Paid cycle evidence reference is required');
  const duration = input.endsAt.getTime() - input.startsAt.getTime();
  if (!Number.isFinite(duration) || duration <= 0 || duration > 31 * 86_400_000) throw new Error('Invalid paid cycle period');
  if (hasDurableStore()) {
    const { data, error } = await getSupabaseAdmin().rpc('activate_xroga_paid_cycle', {
      p_user_id: userId,
      p_provider_reference: input.providerReference,
      p_starts_at: input.startsAt.toISOString(),
      p_ends_at: input.endsAt.toISOString(),
    });
    if (error || !data || Array.isArray(data) || typeof data !== 'object'
      || typeof data.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(data.id)
      || data.user_id !== userId || data.cycle_kind !== 'paid'
      || data.provider_reference !== input.providerReference.trim()
      || Date.parse(data.starts_at) !== input.startsAt.getTime()
      || Date.parse(data.ends_at) !== input.endsAt.getTime()) throw new Error('Paid entitlement could not be activated');
  } else {
    memoryCycles.set(userId, {
      kind: 'paid',
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      pacing: 'balanced_month',
      acceleratedUnlockMicroUsd: 0,
      settled: 0,
      reserved: 0,
      entitlement: SHARED_PROVIDER_ENTITLEMENT_MICRO_USD,
    });
  }
  return getProviderEntitlementStatus(userId);
}

function nextCycleUnlock(startsAt: Date, now: Date, endsAt: Date): string | null {
  const elapsedDays = Math.max(0, Math.floor((now.getTime() - startsAt.getTime()) / 86_400_000));
  const next = new Date(startsAt.getTime() + (elapsedDays + 1) * 86_400_000);
  return next < endsAt ? next.toISOString() : null;
}

export async function getProviderEntitlementStatus(userId: string): Promise<EntitlementStatus> {
  const deadline = '2026-08-31T00:00:00.000Z';
  const now = new Date();
  if (hasDurableStore()) {
    const { error: ensureError } = await getSupabaseAdmin().rpc('ensure_xroga_free_cycle', { p_user_id: userId });
    if (ensureError) throw new Error('Billing entitlement is unavailable');
    const { data, error } = await getSupabaseAdmin()
      .from('xroga_billing_cycles')
      .select('cycle_kind,status,starts_at,ends_at,entitlement_micro_usd,pacing,settled_micro_usd,reserved_micro_usd,accounting_safety_hold_micro_usd,accelerated_unlock_micro_usd')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw new Error('Billing entitlement is unavailable');
    if (!data) throw new Error('Billing entitlement is unavailable');
    const row = data as unknown as {
      cycle_kind: 'free' | 'promotion' | 'paid'; status: 'active' | 'expired' | 'past_due' | 'paused' | 'cancelled';
      starts_at: string; ends_at: string; entitlement_micro_usd: number; pacing: 'balanced_month' | 'full_access';
      settled_micro_usd: number; reserved_micro_usd: number; accounting_safety_hold_micro_usd: number;
      accelerated_unlock_micro_usd: number;
    };
    const entitlement = Number(row.entitlement_micro_usd);
    const committed = Number(row.settled_micro_usd) + Number(row.reserved_micro_usd) + Number(row.accounting_safety_hold_micro_usd);
    const expired = now >= new Date(row.ends_at) || row.status === 'expired';
    // A cycle is stamped by the database, whose clock can be a moment ahead of this server's: one opened by the call above
    // must not read as not yet started, with nothing available.
    const startsAt = new Date(row.starts_at), ahead = startsAt.getTime() - now.getTime();
    const unlocked = unlockedEntitlementMicroUsd({
      startsAt, now: ahead > 0 && ahead < 60_000 ? startsAt : now, pacing: row.pacing, purpose: 'daily_work',
      acceleratedUnlockMicroUsd: Number(row.accelerated_unlock_micro_usd),
      entitlementMicroUsd: entitlement,
    });
    const state: EntitlementStatus['state'] = expired && row.cycle_kind === 'promotion'
      ? 'promotional_expired'
      : row.status === 'active'
        ? row.cycle_kind === 'free' ? 'free_active' : row.cycle_kind === 'promotion' ? 'promotional_active' : 'paid_active'
        : row.status === 'expired' ? 'cancelled' : row.status;
    return {
      state,
      pacing: row.pacing,
      startsAt: row.starts_at,
      endsAt: row.ends_at,
      nextUnlockAt:
        row.pacing === 'balanced_month' &&
        !expired &&
        unlocked < entitlement &&
        committed < entitlement
          ? nextCycleUnlock(new Date(row.starts_at), now, new Date(row.ends_at))
          : null,
      capacityRemainingPercent: boundedPercent(entitlement - committed, entitlement),
      availableNowPercent: boundedPercent(Math.min(unlocked, entitlement) - committed, entitlement),
      promotionActivationDeadline: deadline,
      requiresCard: row.cycle_kind === 'paid',
      autoChargesAtPromotionEnd: false,
    };
  }

  const cycle = memoryCycles.get(userId);
  if (!cycle) {
    const startsAt = new Date();
    memoryCycles.set(userId, { kind: 'free', startsAt, endsAt: new Date(startsAt.getTime() + 30 * 86_400_000), pacing: 'balanced_month', acceleratedUnlockMicroUsd: 0, settled: 0, reserved: 0, entitlement: FREE_PROVIDER_ENTITLEMENT_MICRO_USD });
    return getProviderEntitlementStatus(userId);
  }
  const committed = cycle.settled + cycle.reserved;
  const unlocked = unlockedEntitlementMicroUsd({
    startsAt: cycle.startsAt,
    now,
    pacing: cycle.pacing,
    purpose: 'daily_work',
    acceleratedUnlockMicroUsd: cycle.acceleratedUnlockMicroUsd,
    entitlementMicroUsd: cycle.entitlement,
  });
  return {
    state: now >= cycle.endsAt
      ? cycle.kind === 'promotion' ? 'promotional_expired' : 'cancelled'
      : cycle.kind === 'free' ? 'free_active' : cycle.kind === 'promotion' ? 'promotional_active' : 'paid_active',
    pacing: cycle.pacing,
    startsAt: cycle.startsAt.toISOString(), endsAt: cycle.endsAt.toISOString(),
    nextUnlockAt:
      cycle.pacing === 'balanced_month' &&
      now < cycle.endsAt &&
      unlocked < cycle.entitlement &&
      committed < cycle.entitlement
        ? nextCycleUnlock(cycle.startsAt, now, cycle.endsAt)
        : null,
    capacityRemainingPercent: boundedPercent(cycle.entitlement - committed, cycle.entitlement),
    availableNowPercent: boundedPercent(Math.min(unlocked, cycle.entitlement) - committed, cycle.entitlement),
    promotionActivationDeadline: deadline,
    requiresCard: cycle.kind === 'paid',
    autoChargesAtPromotionEnd: false,
  };
}

export async function setUsagePacing(
  userId: string,
  pacing: 'balanced_month' | 'full_access',
  confirmed: boolean,
): Promise<EntitlementStatus> {
  if (pacing === 'full_access' && !confirmed) throw new Error('Full Access confirmation is required');
  const current = await getProviderEntitlementStatus(userId);
  if (current.state === 'free_active' && pacing === 'full_access') throw new Error('Xroga Pro is required for Full Access pacing');
  if (hasDurableStore()) {
    const { error } = await getSupabaseAdmin().rpc('set_xroga_usage_pacing', {
      p_user_id: userId, p_pacing: pacing, p_confirm_full_access: confirmed,
    });
    if (error) throw new Error('Usage pacing could not be updated');
  } else {
    const cycle = memoryCycles.get(userId);
    if (!cycle) throw new Error('Active billing cycle required');
    cycle.pacing = pacing;
    if (pacing === 'full_access') {
      cycle.acceleratedUnlockMicroUsd = 17_500_000;
    }
  }
  return getProviderEntitlementStatus(userId);
}

export async function reserveProviderBudget(input: {
  escalation?: ModelEscalation;
  userId: string;
  modelId: ModelId;
  estimatedInputTokens: number;
  maximumOutputTokens: number;
  purpose?: BudgetPurpose;
  idempotencyKey?: string;
}): Promise<ProviderReservation> {
  assertActiveModelId(input.modelId);
  assertProviderEnabled(MODELS[input.modelId].provider);
  const purpose = input.purpose ?? 'daily_work';
  const idempotencyKey = input.idempotencyKey ?? randomUUID();
  const amount = estimateProviderReservationMicroUsd(input);
  assertModelSelection(input.modelId, amount, input.escalation);

  if (hasDurableStore()) {
    const rpc = () => getSupabaseAdmin().rpc('reserve_xroga_provider_budget', {
      p_user_id: input.userId,
      p_idempotency_key: idempotencyKey,
      p_purpose: purpose,
      p_internal_route: reservationRoute(input.modelId),
      p_price_version: PROVIDER_PRICE_VERSION,
      p_estimated_input_tokens: Math.max(0, Math.round(input.estimatedInputTokens)),
      p_maximum_output_tokens: Math.max(0, Math.round(input.maximumOutputTokens)),
      p_reservation_micro_usd: amount,
    });
    let result = await rpc();
    if (result.error && /active_billing_cycle_required/i.test(result.error.message)) {
      await getSupabaseAdmin().rpc('ensure_xroga_free_cycle', { p_user_id: input.userId });
      result = await rpc();
    }
    if (result.error) {
      // The RPC does its own bookkeeping in the database, so this failure can be the
      // pacing cap or an unrelated database error — re-check the account's own
      // entitlement to tell them apart rather than blaming the schedule for both.
      const status = await getProviderEntitlementStatus(input.userId).catch(() => null);
      // The database says when it was the limit. A small balance can be left and still be too small for this call.
      const atCapacity = /entitlement_exceeded/i.test(result.error.message ?? '') || (status?.availableNowPercent != null && status.availableNowPercent <= 0);
      throw capacityUnavailableError(atCapacity, status?.nextUnlockAt ?? null);
    }
    const row = result.data as Record<string, unknown> | null;
    if (!row || Array.isArray(row) || typeof row.id !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(row.id) ||
      row.user_id !== input.userId || row.idempotency_key !== idempotencyKey ||
      row.internal_route !== reservationRoute(input.modelId) || row.purpose !== purpose || row.status !== 'reserved' ||
      !exactAccountingCount(row.estimated_input_tokens, input.estimatedInputTokens) ||
      !exactAccountingCount(row.maximum_output_tokens, input.maximumOutputTokens) ||
      !exactAccountingCount(row.reserved_micro_usd, amount) ||
      row.price_version !== PROVIDER_PRICE_VERSION) throw new Error('Provider reservation evidence is invalid');
    return { id: row.id, reservedMicroUsd: Number(row.reserved_micro_usd), priceVersion: row.price_version };
  }

  const existingReservation = [...memoryReservations.entries()].find(([, row]) =>
    row.userId === input.userId && row.idempotencyKey === idempotencyKey,
  );
  if (existingReservation) {
    const row = existingReservation[1];
    if (row.status !== 'reserved' || row.modelId !== input.modelId || row.purpose !== purpose ||
      row.estimatedInputTokens !== input.estimatedInputTokens || row.maximumOutputTokens !== input.maximumOutputTokens ||
      row.amount !== amount) throw new Error('Provider reservation evidence is invalid');
    return {
      id: existingReservation[0],
      reservedMicroUsd: existingReservation[1].amount,
      priceVersion: PROVIDER_PRICE_VERSION,
    };
  }

  const cycle = memoryCycles.get(input.userId) ?? {
    kind: 'free' as const,
    startsAt: new Date(),
    endsAt: new Date(Date.now() + 30 * 86_400_000),
    pacing: 'balanced_month' as const,
    acceleratedUnlockMicroUsd: 0,
    settled: 0,
    reserved: 0,
    entitlement: FREE_PROVIDER_ENTITLEMENT_MICRO_USD,
  };
  memoryCycles.set(input.userId, cycle);
  const unlocked = unlockedEntitlementMicroUsd({
    startsAt: cycle.startsAt,
    now: new Date(),
    pacing: cycle.pacing,
    purpose,
    acceleratedUnlockMicroUsd: cycle.acceleratedUnlockMicroUsd,
    entitlementMicroUsd: cycle.entitlement,
  });
  if (cycle.settled + cycle.reserved + amount > unlocked) {
    // This is the exact check that refused the reservation, so it is the source of
    // truth for whether the pacing cap caused it — no need to re-derive it.
    throw capacityUnavailableError(true, nextCycleUnlock(cycle.startsAt, new Date(), cycle.endsAt));
  }
  cycle.reserved += amount;
  const id = randomUUID();
  memoryReservations.set(id, { userId: input.userId, idempotencyKey, amount, status: 'reserved',
    modelId: input.modelId, purpose, estimatedInputTokens: input.estimatedInputTokens, maximumOutputTokens: input.maximumOutputTokens });
  return { id, reservedMicroUsd: amount, priceVersion: PROVIDER_PRICE_VERSION };
}

/**
 * Reserves an individual provider call against both the owner's normal entitlement and the
 * immutable ceiling of an already-admitted Operations action. The database rechecks the
 * current actor, project membership, approval, lease and action snapshot under one lock.
 */
export async function reserveOperationsProviderBudget(input: {
  ownerId: string;
  actorId: string;
  admittedAction: AdmittedOperationsAction;
  modelId: ModelId;
  estimatedInputTokens: number;
  maximumOutputTokens: number;
  idempotencyKey: string;
}): Promise<ProviderReservation> {
  assertActiveModelId(input.modelId);
  // Operations needs a reviewed adapter carrying its durable model-specific
  // authorization before it can spend on Sonnet. DeepSeek remains available.
  assertModelSelection(input.modelId, estimateProviderReservationMicroUsd(input));
  assertProviderEnabled(MODELS[input.modelId].provider);
  const amount = estimateProviderReservationMicroUsd(input);
  if (!hasDurableStore()) throw new Error('Durable Operations provider accounting is unavailable');
  const request = () => getSupabaseAdmin().rpc('reserve_operations_provider_budget', {
    p_actor: input.actorId,
    p_expected: input.admittedAction,
    p_idempotency_key: input.idempotencyKey,
    p_internal_route: reservationRoute(input.modelId),
    p_price_version: PROVIDER_PRICE_VERSION,
    p_estimated_input_tokens: Math.max(0, Math.round(input.estimatedInputTokens)),
    p_maximum_output_tokens: Math.max(0, Math.round(input.maximumOutputTokens)),
    p_reservation_micro_usd: amount,
  });
  let result = await request();
  if (result.error && /active_billing_cycle_required/i.test(result.error.message)) {
    await getSupabaseAdmin().rpc('ensure_xroga_free_cycle', { p_user_id: input.ownerId });
    result = await request();
  }
  if (result.error) throw capacityUnavailableError(true, null);
  const row = result.data as Record<string, unknown> | null;
  if (!row || Array.isArray(row) || typeof row.id !== 'string'
    || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(row.id)
    || row.user_id !== input.ownerId || row.idempotency_key !== input.idempotencyKey
    || row.internal_route !== reservationRoute(input.modelId) || row.purpose !== 'completion' || row.status !== 'reserved'
    || row.authority_action_id !== input.admittedAction.id
    || !exactAccountingCount(row.estimated_input_tokens, input.estimatedInputTokens)
    || !exactAccountingCount(row.maximum_output_tokens, input.maximumOutputTokens)
    || !exactAccountingCount(row.reserved_micro_usd, amount)
    || row.price_version !== PROVIDER_PRICE_VERSION) {
    throw new Error('Operations provider reservation evidence is invalid');
  }
  return { id: row.id, reservedMicroUsd: Number(row.reserved_micro_usd), priceVersion: row.price_version as string };
}

export async function withOperationsProviderReservation<T extends ProviderUsageResult>(input: {
  ownerId: string;
  actorId: string;
  admittedAction: AdmittedOperationsAction;
  modelId: ModelId;
  estimatedInputTokens: number;
  maximumOutputTokens: number;
  idempotencyKey: string;
  payload?: ModelPayload;
  execute: (dispatch?: BoundModelDispatch) => Promise<T>;
}): Promise<T> {
  // Snapshot the admitted action before any asynchronous lookup. The canonical
  // RPC verifies its owner, actor, approval and current lease, never a raw ID.
  const bound={...input,admittedAction:structuredClone(input.admittedAction)};
  const payload=input.payload?structuredClone(input.payload):undefined;
  let reservation:ProviderReservation;
  try{reservation=await reserveOperationsProviderBudget(bound);}
  catch(error){throw Object.assign(Error('The admitted Operations reservation could not be verified.',{cause:error}),{code:'PROVIDER_RESERVATION_DENIED',retryable:false});}
  let active=true;
  let sdk:ReturnType<typeof registerModelSdkAdmission>|undefined;
  let providerCompleted = false;
  try {
    let dispatch:BoundModelDispatch|undefined;
    if(payload){
      const apiModel=resolveModelSpec(bound.modelId)?.apiModel;
      if(!apiModel)modelAdmissionDenied();
      const expected=JSON.parse(JSON.stringify({messages:payload.messages,tools:payload.tools??[]}));
      const beforeDispatch=async(wireBody:string)=>{
        if(!active)modelAdmissionDenied();
        const wire=JSON.parse(wireBody);
        if(wire.model!==apiModel||wire.max_tokens!==bound.maximumOutputTokens
          ||!isDeepStrictEqual({messages:wire.messages,tools:wire.tools??[]},expected))modelAdmissionDenied();
        // Same idempotency key, same reservation. The database rechecks current
        // membership, cancellation, approval and lease on every SDK retry.
        const current=await reserveOperationsProviderBudget(bound);
        if(!active||!isDeepStrictEqual(current,reservation))modelAdmissionDenied();
      };
      sdk=registerModelSdkAdmission(beforeDispatch,bound.modelId,undefined,{userId:bound.ownerId,reservationId:reservation.id});
      dispatch={payload,credentialOverride:undefined,beforeDispatch};
    }
    const result = await bound.execute(dispatch);
    providerCompleted = true;
    await settleProviderBudget({ userId: bound.ownerId, modelId: bound.modelId, reservation, result });
    const completion=sdk?.completion();
    if(completion){
      if(result.inputTokens!==completion.result.inputTokens||result.outputTokens!==completion.result.outputTokens)throw new PostCompletionAccountingError();
      // ownerId is now corroborated by the durable admitted-action reservation.
      await recordCompletedProviderUsage(bound.ownerId,bound.modelId,completion.result.inputTokens,completion.result.outputTokens,actualProviderCostMicroUsd(completion.result)/1_000_000);
      completion.checkCancellation();completion.publish();
    }
    return result;
  } catch (error) {
    await finishFailedProviderReservation({
      userId: bound.ownerId,
      reservation,
      error: providerCompleted ? new Error('Provider accounting outcome requires reconciliation') : error,
    }).catch(() => undefined);
    if (providerCompleted) throw new PostCompletionAccountingError();
    throw error;
  }finally{active=false;sdk?.revoke();}
}

export async function settleProviderBudget(input: {
  userId: string;
  modelId: ModelId;
  reservation: ProviderReservation;
  result: ProviderUsageResult;
}): Promise<void> {
  requireUsageCounts(input.result.toolCalls ?? 0, input.result.searchCalls ?? 0);
  if (!Number.isSafeInteger(input.reservation.reservedMicroUsd) || input.reservation.reservedMicroUsd < 0) throw new Error('Provider reservation evidence is invalid');
  const actual = actualProviderCostMicroUsd({ modelId: input.modelId, ...input.result });
  if (actual > input.reservation.reservedMicroUsd) {
    throw new Error('Provider cost exceeded the conservative reservation');
  }
  if (hasDurableStore()) {
    const settle = () => getSupabaseAdmin().rpc('settle_xroga_provider_budget', {
      p_user_id: input.userId,
      p_reservation_id: input.reservation.id,
      p_actual_micro_usd: actual,
      p_provider_request_id: input.result.providerRequestId ?? '',
      p_actual_input_tokens: input.result.inputTokens,
      p_cached_input_tokens: input.result.cachedInputTokens ?? 0,
      p_output_tokens: input.result.outputTokens,
      p_reasoning_tokens: input.result.reasoningTokens ?? 0,
      p_tool_calls: input.result.toolCalls ?? 0,
      p_search_calls: input.result.searchCalls ?? 0,
    });
    // The usage is known and the write is safe to repeat (a settled row is returned as it is), so a dropped connection or a busy
    // database is asked once more instead of holding the longest possible answer for good. A refusal is final.
    let written = await settle();
    if (written.error && (!written.status || written.status >= 500)) written = await settle();
    const { data, error } = written;
    if (error) throw new Error('Provider reservation settlement failed');
    const row = data as Record<string, unknown> | null;
    const exactCount = exactAccountingCount;
    if (!row || Array.isArray(row) ||
      row.id !== input.reservation.id || row.user_id !== input.userId || row.status !== 'settled' ||
      row.internal_route !== reservationRoute(input.modelId) || row.price_version !== input.reservation.priceVersion ||
      !exactCount(row.reserved_micro_usd, input.reservation.reservedMicroUsd) ||
      !exactCount(row.settled_micro_usd, actual) ||
      row.provider_request_id !== (input.result.providerRequestId?.trim() || null) ||
      !exactCount(row.actual_input_tokens, input.result.inputTokens) ||
      !exactCount(row.cached_input_tokens, input.result.cachedInputTokens ?? 0) ||
      !exactCount(row.output_tokens, input.result.outputTokens) ||
      !exactCount(row.reasoning_tokens, input.result.reasoningTokens ?? 0) ||
      !exactCount(row.tool_calls, input.result.toolCalls ?? 0) ||
      !exactCount(row.search_calls, input.result.searchCalls ?? 0)) {
      throw new Error('Provider settlement evidence is inconsistent or unavailable');
    }
    return;
  }
  const row = memoryReservations.get(input.reservation.id);
  const cycle = memoryCycles.get(input.userId);
  if (!row || row.userId !== input.userId || !cycle || row.status !== 'reserved') return;
  cycle.reserved -= row.amount;
  cycle.settled += actual;
  row.status = 'settled';
}

/** What an interrupted stream showed of itself. Set only where the provider had begun to answer. */
export interface CutReply { modelId?: ModelId; inputTokens: number; outputTokens: number; requestId?: string | null }

/** Settles a cut reply from the estimate. False leaves the reservation to be held as before. */
async function chargedEstimate(input: { userId: string; reservation: ProviderReservation; error: unknown }): Promise<boolean> {
  const cut = (input.error as { xrogaStreamed?: CutReply } | null)?.xrogaStreamed;
  if (!cut) return false;
  try {
    const actual = Math.min(input.reservation.reservedMicroUsd, actualProviderCostMicroUsd({
      modelId: cut.modelId ?? 'deepseek_v4_1_flash_1017', inputTokens: cut.inputTokens, outputTokens: cut.outputTokens }));
    if (hasDurableStore()) {
      const { error } = await getSupabaseAdmin().rpc('settle_xroga_provider_budget', {
        p_user_id: input.userId, p_reservation_id: input.reservation.id, p_actual_micro_usd: actual,
        // Marked, so an estimate is never read as the provider's own figure.
        p_provider_request_id: `estimate:${cut.requestId ?? input.reservation.id}`,
        p_actual_input_tokens: cut.inputTokens, p_cached_input_tokens: 0, p_output_tokens: cut.outputTokens,
        p_reasoning_tokens: 0, p_tool_calls: 0, p_search_calls: 0,
      });
      return !error;
    }
    const row = memoryReservations.get(input.reservation.id);
    const cycle = memoryCycles.get(input.userId);
    if (!row || row.userId !== input.userId || !cycle || row.status !== 'reserved') return false;
    cycle.reserved -= row.amount;
    cycle.settled += actual;
    row.status = 'settled';
    return true;
  } catch {
    return false;
  }
}

/** Kept as the row's category, so what Xroga itself carries can still be counted. */
export type GiveBack = 'not_sent' | 'superseded';

export async function finishFailedProviderReservation(input: {
  userId: string;
  reservation: ProviderReservation;
  error: unknown;
  /** A caller that owns the decision (the browser operator, owner decision 2026-12-20) gives an uncertain outcome back instead of holding it. */
  releaseUncertain?: boolean;
  /** The person owes nothing for this call: it never left, or it was Xroga's own extra copy. */
  giveBack?: GiveBack;
}): Promise<void> {
  const normalized = normalizeProviderError(input.error);
  // The SDK reports our own abort (a stall race's slower call, a Stop) as a plain Error, "Request was aborted.". That is a
  // cancelled call, not an unknown one: without this a caller that gives cancelled calls back kept them held for good.
  const sdkAbort = normalized.kind === 'unknown' && /^request was aborted\.?$/i.test((input.error as { message?: string })?.message ?? '');
  const failure = sdkAbort ? { ...normalized, kind: 'cancelled' as const } : normalized;
  const uncertain = ['timeout', 'cancelled', 'transient', 'unknown'].includes(failure.kind)
    || (input.error as {type?:unknown})?.type===MODEL_REDIRECT_AFTER_DISPATCH;
  // Only a call that was stopped or timed out is given back: nothing proves it was answered. An unknown or transient failure, or a reply
  // the guards refused, may already have cost money, so those stay held for reconciliation.
  const returnable = failure.kind === 'timeout' || failure.kind === 'cancelled';
  const giveBack = input.giveBack ?? ((input.error as { xrogaUnsent?: unknown } | null)?.xrogaUnsent === true ? 'not_sent' as const : undefined);
  const pending = !giveBack && uncertain && !(input.releaseUncertain && returnable);
  // A reply cut off part way has no receipt. Holding the whole reservation for it charged the plan many times what was
  // used, and nothing ever gave it back, so what was sent and what arrived are charged instead (owner decision 2026-12-15).
  if (!giveBack && uncertain && await chargedEstimate(input)) return;
  if (hasDurableStore()) {
    const { error } = await getSupabaseAdmin().rpc('release_xroga_provider_budget', {
      p_user_id: input.userId,
      p_reservation_id: input.reservation.id,
      // A refusal of our own keeps its kind; only a row that would have been held or charged says why it was given back.
      p_error_category: uncertain && giveBack ? giveBack : failure.kind,
      p_pending_reconciliation: pending,
    });
    if (error) console.error('[provider-budget] failed to record reservation outcome', { category: 'accounting_write_failure' });
    return;
  }
  const row = memoryReservations.get(input.reservation.id);
  const cycle = memoryCycles.get(input.userId);
  if (!row || row.userId !== input.userId || !cycle || row.status !== 'reserved') return;
  if (pending) {
    row.status = 'pending_reconciliation';
  } else {
    cycle.reserved -= row.amount;
    row.status = 'released';
  }
}

export async function withProviderReservation<T extends ProviderUsageResult>(input: {
  escalation?: ModelEscalation;
  userId: string;
  modelId: ModelId;
  estimatedInputTokens: number;
  maximumOutputTokens: number;
  purpose?: BudgetPurpose;
  idempotencyKey?: string;
  /** Cancelled and timed-out calls are released, not held for reconciliation. A reply that was cut part way is still charged from what arrived. */
  releaseUncertain?: boolean;
  /** Asked when the call failed; see finishFailedProviderReservation. A call that completed is always settled. */
  giveBack?: () => GiveBack | undefined;
  execute: (reservation:ProviderReservation) => Promise<T>;
}): Promise<T> {
  let reservation: ProviderReservation;
  try { reservation = await reserveProviderBudget(input); }
  catch (error) {
    if (normalizeProviderError(error).kind === 'capacity') throw error;
    // Failure to prove a reservation is a request admission refusal. Another
    // model/account cannot turn malformed or unavailable budget evidence valid.
    throw Object.assign(new Error(error instanceof Error ? error.message : 'Provider budget admission is unavailable.', { cause: error }),
      { code: 'PROVIDER_RESERVATION_DENIED', retryable: false });
  }
  let providerCompleted = false;
  try {
    const result = await input.execute(reservation);
    providerCompleted = true;
    await settleProviderBudget({ userId: input.userId, modelId: input.modelId, reservation, result });
    return result;
  } catch (error) {
    // A completed provider request may already have incurred cost. Accounting
    // validation/storage failure must retain the hold, regardless of error text.
    if (providerCompleted) {
      try {
        await finishFailedProviderReservation({ userId: input.userId, reservation,
          error: new Error('Provider accounting outcome requires reconciliation') });
      } catch {
        // The original reservation remains held if reconciliation cannot be written.
        // A second accounting failure must not turn completed work into a retry.
      }
      throw new PostCompletionAccountingError();
    }
    const giveBack = input.giveBack?.();
    try { await finishFailedProviderReservation({ userId: input.userId, reservation, error, ...(input.releaseUncertain ? { releaseUncertain: true } : {}), ...(giveBack ? { giveBack } : {}) }); }
    catch {
      // An unverified release must not become permission to spend again.
      throw Object.assign(new Error('Provider budget release could not be verified.'),
        { code: 'PROVIDER_RESERVATION_DENIED', retryable: false });
    }
    throw error;
  }
}

export function resetProviderBudgetMemoryForTests(): void {
  memoryCycles.clear();
  memoryReservations.clear();
}
