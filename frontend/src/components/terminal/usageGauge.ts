/** How much is used, 0 to 100, from what is left; undefined when the plan does not say. */
export const usedPercent = (remaining: number | null | undefined) =>
  typeof remaining === 'number' && Number.isFinite(remaining) ? Math.max(0, Math.min(100, Math.round(100 - remaining))) : undefined;

/** Blue while there is plenty, yellow from three quarters used, red when it has run out. */
export const usageTone = (used: number | undefined): 'blue' | 'yellow' | 'red' | 'none' =>
  used === undefined ? 'none' : used >= 100 ? 'red' : used >= 75 ? 'yellow' : 'blue';
