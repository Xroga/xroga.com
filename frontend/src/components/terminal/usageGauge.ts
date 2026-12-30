/** How much is used, 0 to 100, from what is left; undefined when the plan does not say. */
export const usedPercent = (remaining: number | null | undefined) =>
  typeof remaining === 'number' && Number.isFinite(remaining) ? Math.max(0, Math.min(100, Math.round(100 - remaining))) : undefined;

/** Green with plenty left, then yellow, orange, and red for the last of it. */
export const usageTone = (used: number | undefined): 'green' | 'yellow' | 'orange' | 'red' | 'none' =>
  used === undefined ? 'none' : used >= 85 ? 'red' : used >= 65 ? 'orange' : used >= 40 ? 'yellow' : 'green';

/**
 * The number on the meter, 100 to 0. It follows what is left of the whole plan, and reads 0 while nothing can be used
 * now, even if more of the plan opens later.
 */
export const creditsLeft = (usage: { capacityRemainingPercent: number | null; availableNowPercent: number | null } | null) => {
  if (!usage) return undefined;
  const whole = usage.capacityRemainingPercent ?? usage.availableNowPercent;
  if (whole === null) return undefined;
  if (usage.availableNowPercent !== null && usage.availableNowPercent <= 0) return 0;
  return Math.max(0, Math.min(100, Math.ceil(whole)));
};

const PLAN_NAMES: Record<string, string> = { free_active: 'Free plan', promotional_active: 'Promotional plan', paid_active: 'Pro plan' };

/** Which plan the figures belong to and when its cycle ends, so a person can tell what they are looking at. */
export const planLine = (usage: { state?: string; endsAt?: string | null } | null) => {
  const name = PLAN_NAMES[usage?.state ?? ''];
  if (!name) return '';
  const end = Date.parse(usage?.endsAt ?? '');
  return Number.isNaN(end) ? name : `${name} · renews or ends ${new Date(end).toLocaleDateString([], { day: 'numeric', month: 'short' })}`;
};

/** Whether work can be started now, in words. Empty while the figures are unknown; an ended plan is never called ready. */
export const usageStatus = (usage: { availableNowPercent: number | null; state?: string } | null) => {
  if (usage?.availableNowPercent == null) return '';
  if (usage.state && !PLAN_NAMES[usage.state]) return 'Plan not active';
  return usage.availableNowPercent > 0 ? 'Ready to use' : 'Paused until more opens';
};

export const OUT_OF_CREDITS = 'Your credits are used up.';
