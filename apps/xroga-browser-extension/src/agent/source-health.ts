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
}

function worked(url: string): void {
  hosts.delete(hostOf(url));
}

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
  let last: SourceError | undefined;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const rest = (hosts.get(hostOf(url))?.restUntil ?? 0) - Date.now();
    if (rest > 0) {
      if (!options.wait) throw new SourceError(`${hostOf(url)} is resting after repeated failures`, undefined, true);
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
      await pause(wait ?? 800 * 2 ** attempt + Math.random() * 600, init.signal);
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
      await pause(800 * 2 ** attempt + Math.random() * 600, init.signal);
    }
  }
  throw last ?? new SourceError('no answer', undefined, true);
}

/** For tests. */
export function resetSourceHealth(): void {
  hosts.clear();
}
