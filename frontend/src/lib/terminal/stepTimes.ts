import type { StreamEntry } from './processingStream';

/** When each step of one run was seen to start and finish. A step nobody watched has no times, so none are made up. */
export interface StepTimes { last: number; closed?: boolean; steps: Record<string, { start?: number; end?: number }> }

/** A file is "writing:x" while it is written and "file:x" once it is: one step, one clock. */
export const timeKey = (id: string) => id.replace(/^writing:/, 'file:');

export function observeSteps(before: StepTimes | undefined, entries: readonly StreamEntry[], now: number, running: boolean): StepTimes | undefined {
  // A run that is already over when first drawn was not watched.
  if (!before && !running) return undefined;
  if (before?.closed && !running) return before;
  const steps = { ...before?.steps };
  let last = before?.last ?? now;
  for (const step of entries) {
    if (step.type !== 'step') continue;
    const key = timeKey(step.id), seen = steps[key];
    if (step.state === 'live') {
      if (seen?.start === undefined || seen.end !== undefined) steps[key] = { start: now };
    } else if (!seen) {
      // Reported already finished: it took the time since the step before it ended. On the first look, nothing is known.
      steps[key] = before ? { start: last, end: now } : {};
      if (before) last = now;
    } else if (seen.start !== undefined && seen.end === undefined) {
      steps[key] = { start: seen.start, end: now };
      last = now;
    }
  }
  return { last, steps, closed: !running };
}

// Kept on this device so a reload still shows how long each step took. Only the newest runs are held.
const SAVED = 'xroga.stepTimes.v1';
export const KEPT_RUNS = 100;
type Shelf = Pick<Storage, 'getItem' | 'setItem'>;

function shelved(shelf: Shelf): [string, StepTimes][] {
  const rows: unknown = JSON.parse(shelf.getItem(SAVED) ?? '[]');
  return Array.isArray(rows)
    ? rows.filter((row): row is [string, StepTimes] => Array.isArray(row) && typeof row[0] === 'string' && Boolean(row[1]) && typeof row[1].steps === 'object' && row[1].steps !== null)
    : [];
}

/** A browser that refuses storage, or holds something unreadable, only means no times are shown. */
export function savedTimes(key: string, shelf?: Shelf): StepTimes | undefined {
  try { return shelved(shelf ?? localStorage).find(([name]) => name === key)?.[1]; } catch { return undefined; }
}

export function saveTimes(key: string, times: StepTimes, shelf?: Shelf): void {
  try {
    const store = shelf ?? localStorage;
    store.setItem(SAVED, JSON.stringify([...shelved(store).filter(([name]) => name !== key), [key, times]].slice(-KEPT_RUNS)));
  } catch { /* storage is full or turned off */ }
}

/** How long a step took, or has taken so far; undefined when it was not watched. */
export function stepMs(times: StepTimes | undefined, id: string, now: number): number | undefined {
  const step = times?.steps[timeKey(id)];
  return step?.start === undefined ? undefined : (step.end ?? now) - step.start;
}

/** How long several steps took together: time they shared, such as files written side by side, is counted once. */
export function spanMs(times: StepTimes | undefined, ids: readonly string[], now: number): number {
  const spans = ids.flatMap(id => { const step = times?.steps[timeKey(id)]; return step?.start === undefined ? [] : [[step.start, step.end ?? now] as const]; })
    .sort((a, b) => a[0] - b[0]);
  let total = 0, covered = -Infinity;
  for (const [start, end] of spans) {
    if (end > covered) total += end - Math.max(start, covered);
    covered = Math.max(covered, end);
  }
  return total;
}
