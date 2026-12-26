/** Waits and clock for checks that repeat until something is ready. Tests replace them so they never wait in real time. */
export const pollTiming = {
  sleep: (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms)),
  now: (): number => Date.now(),
};

/**
 * Repeats `check` until it returns a value. Checks start 250 ms apart and double up to 3 s, so something ready at once
 * is reported at once and a long wait stays cheap. The last wait ends at the deadline. Undefined means time ran out.
 */
export async function pollUntil<T>(check: () => Promise<T | undefined>, maxWaitMs: number, firstWaitMs = 250, maxGapMs = 3_000): Promise<T | undefined> {
  const deadline = pollTiming.now() + maxWaitMs;
  for (let wait = firstWaitMs; ; wait = Math.min(wait * 2, maxGapMs)) {
    const value = await check();
    if (value !== undefined) return value;
    const remaining = deadline - pollTiming.now();
    if (remaining <= 0) return undefined;
    await pollTiming.sleep(Math.min(wait, remaining));
  }
}
