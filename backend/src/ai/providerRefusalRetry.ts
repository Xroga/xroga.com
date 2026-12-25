/**
 * A rate limit refuses the request before anything is generated. The same request is asked again
 * after a short wait, through the same admission and ledger, so one busy moment does not end a long build. Anything that
 * may have produced or charged an answer is never repeated here.
 */
import { isTerminalModelFailure } from './providerRuntime.js';

const REFUSED = new Set([429]);
export const REFUSAL_DELAYS_MS: readonly number[] = [4_000, 15_000, 40_000];

const pause = (ms: number, signal?: AbortSignal) => new Promise<void>((resolve, reject) => {
  const stop = () => { clearTimeout(timer); reject(Object.assign(new Error('Build cancelled'), { name: 'AbortError', code: 'BUILD_CANCELLED' })); };
  const timer = setTimeout(() => { signal?.removeEventListener('abort', stop); resolve(); }, ms);
  if (signal?.aborted) stop(); else signal?.addEventListener('abort', stop, { once: true });
});

export async function retryProviderRefusal<T>(
  run: () => Promise<T>,
  options: { signal?: AbortSignal; delaysMs?: readonly number[]; onWait?: (attempt: number) => void } = {},
): Promise<T> {
  const delays = options.delaysMs ?? REFUSAL_DELAYS_MS;
  for (let attempt = 0; ; attempt += 1) {
    try { return await run(); }
    catch (error) {
      const status = (error as { status?: unknown })?.status;
      if (attempt >= delays.length || typeof status !== 'number' || !REFUSED.has(status) || isTerminalModelFailure(error)) throw error;
      options.onWait?.(attempt + 1);
      await pause(delays[attempt]!, options.signal);
    }
  }
}
