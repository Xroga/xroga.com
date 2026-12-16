/** The model relay now and then holds one request for 20-60 seconds while an identical one answers in 2-5. When the
 * first attempt has not answered after `afterMs`, a second identical one is sent and the first answer wins. Each attempt
 * is its own admitted and reserved call; the loser is cancelled and its hold stays for reconciliation. A failure is never
 * retried: only silence starts the second attempt. */
// Long enough to be a stall, not an ordinary answer: the median browser step takes 10 s and one in ten takes over 30
// (528 production steps, 2026-12-16), so racing at 9 s paid for a second request on most steps and it rarely answered first.
export const STALL_AFTER_MS = 30_000;

export function stallRace<T>(attempt: (index: 0 | 1, signal: AbortSignal) => Promise<T>, signal: AbortSignal, afterMs = STALL_AFTER_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const attempts: AbortController[] = [];
    let running = 0, settled = false, firstError: unknown;
    const end = (winner?: number) => {
      settled = true;
      clearTimeout(timer);
      attempts.forEach((other, index) => { if (index !== winner) other.abort(); });
    };
    const start = (index: 0 | 1) => {
      const own = new AbortController();
      attempts[index] = own;
      running++;
      attempt(index, AbortSignal.any([signal, own.signal])).then(value => {
        if (settled) return;
        end(index);
        resolve(value);
      }, error => {
        running--;
        if (settled) return;
        // The first attempt's own failure is the answer unless a second one is still on its way.
        if (index === 0 || firstError === undefined) firstError = error;
        if (running === 0) { end(); reject(firstError); }
      });
    };
    const timer = setTimeout(() => { if (!settled && !signal.aborted) start(1); }, afterMs);
    start(0);
  });
}
