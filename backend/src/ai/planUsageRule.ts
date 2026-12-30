import { getProviderEntitlementStatus, type EntitlementStatus } from './providerBudget.js';
import { useBillingCycle } from './quota.js';

useBillingCycle(getProviderEntitlementStatus);

const share = (value: number | null) => (typeof value === 'number' && Number.isFinite(value) ? `${Math.max(0, Math.round(value))}%` : null);

/** What the model is told about the person's plan, so a question about usage is answered from the meter's own figures. */
export function describePlanUsage(cycle: EntitlementStatus): string {
  const whole = share(cycle.capacityRemainingPercent), open = share(cycle.availableNowPercent);
  if (!whole || !open) return '';
  const kind = cycle.state === 'paid_active' ? 'a paid plan' : cycle.state === 'promotional_active' ? 'a promotional plan' : cycle.state === 'free_active' ? 'the free plan' : 'a plan that is not active';
  const date = (value: string | null) => (value && !Number.isNaN(Date.parse(value)) ? new Date(value).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '');
  const next = date(cycle.nextUnlockAt), end = date(cycle.endsAt);
  return `This person's Xroga usage right now, the same figures as the meter beside the message box: ${kind}; ${open} can be used now and ${whole} of the whole plan is left${next ? `; more opens ${next}` : ''}${end ? `; the cycle ends ${end}` : ''}. When they ask about usage, credits or limits, answer from these figures and nothing else; otherwise do not mention them.`;
}

/** Empty when the figures cannot be read: an answer never fails or guesses because of them. */
export async function planUsageRule(userId: string): Promise<string> {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NODE_ENV === 'test') return '';
  try { return describePlanUsage(await getProviderEntitlementStatus(userId)); }
  catch { return ''; }
}
