/**
 * How long an address that is too busy wants to be left alone. Services say it in different ways: seconds, a date, or the moment
 * their own counter starts again. (Nango keeps such a table per provider; the idea is used here, none of its code.)
 */
type Headers = { get(name: string): string | null } | Record<string, string | string[] | undefined>;
const read = (headers: Headers, name: string): string => {
  const value = typeof (headers as { get?: unknown }).get === 'function' ? (headers as { get(name: string): string | null }).get(name) : (headers as Record<string, string | string[] | undefined>)[name];
  return String(Array.isArray(value) ? value[0] : value ?? '').trim();
};

/** A wait longer than this is told to the person instead of being sat out. */
const LONGEST_WAIT_MS = 30_000;
const TRIES = 3;
const BUSY = new Set([429, 502, 503, 504]);

/** The wait before asking the same thing again, or nothing when asking again is of no use. Only for what may safely happen twice. */
export function waitBeforeAskingAgain(status: number, headers: Headers, tried: number, now = Date.now()): number | undefined {
  if (!BUSY.has(status) || tried >= TRIES) return undefined;
  const after = read(headers, 'retry-after');
  let wait: number | undefined;
  if (/^\d+(\.\d+)?$/.test(after)) wait = Number(after) * 1000;
  else if (after && Number.isFinite(Date.parse(after))) wait = Date.parse(after) - now;
  else if (status === 429) {
    for (const name of ['x-ratelimit-reset-after', 'ratelimit-reset', 'x-ratelimit-reset', 'x-rate-limit-reset']) {
      const value = read(headers, name);
      if (!/^\d+(\.\d+)?$/.test(value)) continue;
      const number = Number(value);
      // A small number is a wait in seconds; a large one is a moment in time, in seconds or in milliseconds.
      wait = number < 1e6 ? number * 1000 : (number < 1e11 ? number * 1000 : number) - now;
      break;
    }
  }
  wait = Math.max(wait ?? 0, 500 * 2 ** (tried - 1));
  return wait > LONGEST_WAIT_MS ? undefined : wait;
}

let pause = (ms: number, signal?: AbortSignal): Promise<void> => new Promise((resolve, reject) => {
  if (signal?.aborted) { reject(signal.reason); return; }
  const stop = () => { clearTimeout(timer); reject(signal!.reason); };
  const timer = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve(); }, ms);
  signal?.addEventListener('abort', stop, { once: true });
});
const realPause = pause;
export const pauseFor = (ms: number, signal?: AbortSignal): Promise<void> => pause(ms, signal);
/** Test-only: no real waiting. */
export function setPauseForTests(value?: typeof pause): void { pause = value ?? realPause; }
