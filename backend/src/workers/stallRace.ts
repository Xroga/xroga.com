/** The model relay now and then holds one request for 20-60 seconds while an identical one answers in 2-5. When the
 * first attempt has not answered after `afterMs`, a second identical one is sent and the first answer wins. Each attempt
 * is its own admitted and reserved call; the loser is cancelled and marked (`wasSuperseded`). A failure is never
 * retried: only silence starts the second attempt. */
// Past an ordinary answer (5-10 s in direct probes, 2026-12-16, with one that took 157 s) without waiting long on a held request.
// Below 10 s a second request was paid on about half of all production steps.
export const STALL_AFTER_MS = 15_000;

/** For a call that only chooses or plans, in a few hundred words at most. Measured 2026-12-24 over 275 live plans of about 110
 * tokens each: a quarter back within 5 s, half within 8, one in ten after 24, whatever the size of the request. */
export const SHORT_CALL_STALL_MS = 6_000;

const superseded = new WeakSet<object>();
/** Why a losing copy was stopped. An AbortError, so every client treats it as an ordinary cancellation. */
export const lost = () => { const reason = new DOMException('Another request answered first.', 'AbortError'); superseded.add(reason); return reason; };
/** True for a copy Xroga sent for its own speed and did not use. The person asked once and pays once, so its reservation is given back. */
export const wasSuperseded = (signal: AbortSignal | undefined): boolean =>
  Boolean(signal?.aborted && signal.reason && typeof signal.reason === 'object' && superseded.has(signal.reason as object));

/** The signal of one copy. When the whole race is stopped before either copy won, the second is still the extra one. */
function laneSignal(index: number, parent: AbortSignal | undefined, own: AbortController, won: () => boolean): AbortSignal {
  if (!parent) return own.signal;
  if (index === 0) return AbortSignal.any([parent, own.signal]);
  const stop = () => own.abort(won() ? parent.reason : lost());
  if (parent.aborted) stop(); else parent.addEventListener('abort', stop, { once: true, signal: own.signal });
  return own.signal;
}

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
      attempts.forEach((other, index) => { if (index !== winner) other.abort(lost()); });
    };
    const start = (index: 0 | 1) => {
      const own = new AbortController();
      attempts[index] = own;
      running++;
      attempt(index, laneSignal(index, signal, own, () => false)).then(value => {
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

/**
 * How long to wait before a backup request, learned from the provider's own recent answers: the middle one of the last `keep`. A fixed
 * wait is wrong in both directions. Over 998 live calls on 2026-12-28/29 (half began within 6.9 s, one in ten took 16 s or more) a
 * fixed 4 s would have paid for a second request on nine calls in ten and left the ordinary wait as it was.
 */
export function ownPace({ start = 6_000, least = 3_000, most = 10_000, keep = 40, enough = 8 } = {}) {
  const seen: number[] = [];
  return {
    note(ms: number): void { if (Number.isFinite(ms) && ms >= 0) { seen.push(ms); if (seen.length > keep) seen.shift(); } },
    after(): number {
      if (seen.length < enough) return start;
      return Math.min(most, Math.max(least, [...seen].sort((a, b) => a - b)[Math.floor(seen.length / 2)]!));
    },
  };
}

/** firstWordRace at the pace the provider has now. Only the first request teaches it; one that was overtaken counts for as long as it was silent. */
export function pacedRace<T>(attempt: (index: number, signal: AbortSignal, claim: () => boolean) => Promise<T>, signal: AbortSignal | undefined,
  pace: ReturnType<typeof ownPace>, final?: (error: unknown) => boolean): Promise<T> {
  return firstWordRace((index, raced, claim) => {
    if (index) return attempt(index, raced, claim);
    const began = Date.now();
    let noted = false;
    const note = () => { if (!noted) { noted = true; pace.note(Date.now() - began); } };
    raced.addEventListener('abort', () => { if (wasSuperseded(raced)) note(); }, { once: true });
    return attempt(index, raced, () => { note(); return claim(); });
  }, signal, pace.after(), final);
}

/** The same held-request cure for a streamed answer, where the first words arrive long before the end. The first attempt
 * to write anything is the one the reader sees; the other is cancelled at once. `claim` is called by an attempt on each
 * piece it produces and says whether that attempt is the one being shown. When the first attempt has written nothing after
 * `afterMs`, an identical second one is sent. A failure is never retried: only silence starts the second attempt.
 * `copies`: how many may be under way together, each sent `afterMs` after the one before. On 2026-12-24 a request and its second
 * copy were both held, and a step of 71 tokens took 107 s with nothing left to try. */
export function firstWordRace<T>(attempt: (index: number, signal: AbortSignal, claim: () => boolean) => Promise<T>,
  signal: AbortSignal | undefined, afterMs: number, final: (error: unknown) => boolean = () => false, copies = 2): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const attempts: AbortController[] = [];
    let running = 0, settled = false, winner: number | undefined, firstError: unknown, timer: NodeJS.Timeout | undefined;
    const cancelOthers = (keep: number) => attempts.forEach((other, index) => { if (index !== keep) other.abort(lost()); });
    const start = (index: number) => {
      const own = new AbortController();
      attempts[index] = own;
      running++;
      if (index + 1 < copies) timer = setTimeout(() => { if (!settled && winner === undefined && !signal?.aborted) start(index + 1); }, afterMs);
      const claim = () => {
        if (winner === undefined && !settled) { winner = index; clearTimeout(timer); cancelOthers(index); }
        return winner === index;
      };
      attempt(index, laneSignal(index, signal, own, () => winner === index), claim).then(value => {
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
    start(0);
  });
}
