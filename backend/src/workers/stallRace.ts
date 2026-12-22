/** The model relay now and then holds one request for 20-60 seconds while an identical one answers in 2-5. When the
 * first attempt has not answered after `afterMs`, a second identical one is sent and the first answer wins. Each attempt
 * is its own admitted and reserved call; the loser is cancelled and its hold stays for reconciliation. A failure is never
 * retried: only silence starts the second attempt. */
// Past an ordinary answer (5-10 s in direct probes, 2026-12-16, with one that took 157 s) without waiting long on a held request.
// Below 10 s a second request was paid on about half of all production steps.
export const STALL_AFTER_MS = 15_000;

/** `final`: a failure that ends the race at once, such as an outcome whose cost or authority is uncertain. The other attempt
 * is cancelled and that failure is the answer: another request's success must never stand in for it. */
export function stallRace<T>(attempt: (index: 0 | 1, signal: AbortSignal) => Promise<T>, signal: AbortSignal, afterMs = STALL_AFTER_MS,
  final: (error: unknown) => boolean = () => false): Promise<T> {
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
        if (final(error)) { end(); reject(error); return; }
        // The first attempt's own failure is the answer unless a second one is still on its way.
        if (index === 0 || firstError === undefined) firstError = error;
        if (running === 0) { end(); reject(firstError); }
      });
    };
    const timer = setTimeout(() => { if (!settled && !signal.aborted) start(1); }, afterMs);
    start(0);
  });
}

/** The same held-request cure for a streamed answer, where the first words arrive long before the end. The first attempt
 * to write anything is the one the reader sees; the other is cancelled at once. `claim` is called by an attempt on each
 * piece it produces and says whether that attempt is the one being shown. When the first attempt has written nothing after
 * `afterMs`, an identical second one is sent. A failure is never retried: only silence starts the second attempt. */
export function firstWordRace<T>(attempt: (index: 0 | 1, signal: AbortSignal, claim: () => boolean) => Promise<T>,
  signal: AbortSignal | undefined, afterMs: number, final: (error: unknown) => boolean = () => false): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const attempts: AbortController[] = [];
    let running = 0, settled = false, winner: number | undefined, firstError: unknown;
    const cancelOthers = (keep: number) => attempts.forEach((other, index) => { if (index !== keep) other.abort(); });
    const start = (index: 0 | 1) => {
      const own = new AbortController();
      attempts[index] = own;
      running++;
      const claim = () => {
        if (winner === undefined && !settled) { winner = index; clearTimeout(timer); cancelOthers(index); }
        return winner === index;
      };
      attempt(index, signal ? AbortSignal.any([signal, own.signal]) : own.signal, claim).then(value => {
        running--;
        if (settled || (winner !== undefined && winner !== index)) return;
        settled = true; winner = index; clearTimeout(timer); cancelOthers(index);
        resolve(value);
      }, error => {
        running--;
        if (settled) return;
        if (winner === index || (winner === undefined && final(error))) { settled = true; clearTimeout(timer); cancelOthers(index); reject(error); return; }
        if (winner === undefined && (index === 0 || firstError === undefined)) firstError = error;
        if (running === 0 && winner === undefined) { settled = true; clearTimeout(timer); reject(firstError); }
      });
    };
    const timer = setTimeout(() => { if (!settled && winner === undefined && !signal?.aborted) start(1); }, afterMs);
    start(0);
  });
}
