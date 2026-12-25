// Each outside service (a map server, a feed, a site) keeps its own health, so one that fails never stops the work that does not need it: a failure
// it can recover from (504, 502, 503, 429, a dropped connection) is retried after a growing pause, a Retry-After is honoured, and a host that keeps
// failing rests for a while (a circuit breaker) while the callers go on with other hosts. The pattern is Cockatiel's (MIT) retry + breaker, written here
// small and dependency-free. A 600-lead hunt stopped at 30 because two in three map calls answered 504 (2026-12-24).

const RECOVERABLE = new Set([408, 425, 429, 500, 502, 503, 504, 520, 521, 522, 523, 524, 529, 629]);

interface Health {
  failures: number;
  restUntil: number;
}
const hosts = new Map<string, Health>();

// A rest a server asked for (Retry-After) holds after Chrome closes this worker or restarts: it is kept on this device, with nothing but the host's name and the time.
const REST_KEY = 'xroga_source_rests_v1';
let restored: Promise<void> | undefined;
const restore = () => (restored ??= (async () => {
  const kept = ((await chrome.storage.local.get(REST_KEY))[REST_KEY] ?? {}) as Record<string, Health>;
  for (const [host, h] of Object.entries(kept)) if (h.restUntil > Date.now() && !hosts.has(host)) hosts.set(host, h);
})().catch(() => undefined));
const keep = () => {
  const now = Date.now();
  void (async () => chrome.storage.local.set({ [REST_KEY]: Object.fromEntries([...hosts].filter(([, h]) => h.restUntil > now)) }))().catch(() => undefined);
};
const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

/** Whether a host is resting after repeated failures (callers with another host to ask use that one first). */
export function resting(url: string, now = Date.now()): boolean {
  return (hosts.get(hostOf(url))?.restUntil ?? 0) > now;
}

function failed(url: string, retryAfterMs?: number): void {
  const h = hosts.get(hostOf(url)) ?? { failures: 0, restUntil: 0 };
  h.failures++;
  // Three failures in a row: the host rests 15 s, doubling each further failure up to 4 minutes; a Retry-After sets it exactly.
  if (retryAfterMs !== undefined) h.restUntil = Date.now() + retryAfterMs;
  else if (h.failures >= 3) h.restUntil = Date.now() + Math.min(240_000, 15_000 * 2 ** (h.failures - 3));
  hosts.set(hostOf(url), h);
  if (h.restUntil > Date.now()) keep();
}

function worked(url: string): void {
  const rested = hosts.get(hostOf(url))?.restUntil;
  hosts.delete(hostOf(url));
  if (rested) keep();
}

/** A rest this short is waited out even by a caller that does not wait for resting hosts. */
const SHORT_REST_MS = 5_000;

export class SourceError extends Error {
  constructor(
    message: string,
    readonly status: number | undefined,
    readonly recoverable: boolean,
  ) {
    super(message);
  }
}

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => (clearTimeout(t), reject(signal.reason)), { once: true });
  });

function retryAfter(response: Response): number | undefined {
  const v = response.headers.get('retry-after');
  if (!v) return undefined;
  const s = Number(v);
  if (Number.isFinite(s)) return Math.min(300_000, s * 1000);
  const at = Date.parse(v);
  return Number.isFinite(at) ? Math.max(0, Math.min(300_000, at - Date.now())) : undefined;
}

/**
 * fetch with recovery: a recoverable answer or a dropped connection is asked again (up to `attempts`, with jittered, growing pauses and any Retry-After),
 * a resting host is waited out only when `wait` is set, and the host's health is kept for every later caller. Returns the ok Response; throws SourceError.
 */
export async function resilientFetch(
  url: string,
  init: RequestInit & { signal: AbortSignal },
  options: { attempts?: number; timeoutMs?: number; wait?: boolean; fetcher?: typeof fetch } = {},
): Promise<Response> {
  const attempts = options.attempts ?? 4;
  await restore();
  let last: SourceError | undefined;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const rest = (hosts.get(hostOf(url))?.restUntil ?? 0) - Date.now();
    if (rest > 0) {
      if (!options.wait && rest > SHORT_REST_MS) throw new SourceError(`${hostOf(url)} is resting after repeated failures`, undefined, true);
      await pause(rest, init.signal);
    }
    try {
      const response = await (options.fetcher ?? fetch)(url, { ...init, signal: AbortSignal.any([init.signal, AbortSignal.timeout(options.timeoutMs ?? 30_000)]) });
      if (response.ok) {
        worked(url);
        return response;
      }
      const wait = retryAfter(response);
      last = new SourceError(`HTTP ${response.status}`, response.status, RECOVERABLE.has(response.status));
      if (!last.recoverable) throw last;
      failed(url, wait);
      // Nothing is waited for after the last try; a rest the host named is waited out (or refused) at the top of the next one.
      if (attempt < attempts - 1 && wait === undefined) await pause(800 * 2 ** attempt + Math.random() * 600, init.signal);
    } catch (error) {
      if (init.signal.aborted) throw error;
      if (error instanceof SourceError) {
        if (!error.recoverable) throw error;
        last = error;
        continue;
      }
      // A dropped connection or a timeout: recoverable.
      last = new SourceError((error as Error).message || 'network error', undefined, true);
      failed(url);
      if (attempt < attempts - 1) await pause(800 * 2 ** attempt + Math.random() * 600, init.signal);
    }
  }
  throw last ?? new SourceError('no answer', undefined, true);
}

/** For tests. */
export function resetSourceHealth(): void {
  hosts.clear();
}
