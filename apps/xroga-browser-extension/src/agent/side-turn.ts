// A small question asked of the model beside the main turns (is the task done, how many were asked for, which playbooks). It holds the run up while it is out, and
// about one request in eight is far slower than usual or never answers (measured 2026-12-25), so the same question is sent again beside a slow one and the first
// good answer is used.
import { streamTurn, type TurnRequest, type TurnResult } from '@src/llm';

/** A model served on the person's own machine or network: a second request there only slows the first. */
export const ownMachine = (server = ''): boolean =>
  /^https?:\/\/(?:localhost|127\.|0\.0\.0\.0|\[::1\]|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|[^/]+\.local\b)/i.test(server);

/**
 * Xroga's own server: it takes one model request of a run at a time, sends the finished reply in one piece, and asks the model a second time itself when it is silent.
 * A second request from here would only wait behind the first and be charged, and "no first word yet" is just an answer still being written.
 */
export const XROGA_MODEL_URL = 'https://xroga.com/extension-model/v1';
export const servesInTurn = (server = ''): boolean => server.startsWith(XROGA_MODEL_URL);

const BESIDE_MS = 6_000;
const LIMIT_MS = 20_000;

export async function sideTurn(request: TurnRequest, waits: { besideMs?: number; limitMs?: number } = {}): Promise<TurnResult> {
  const outer = request.signal;
  const stop = new AbortController();
  const onStop = () => stop.abort();
  outer?.addEventListener('abort', onStop, { once: true });
  if (outer?.aborted) stop.abort();
  const inTurn = servesInTurn(request.chat.spec?.baseUrl);
  const own = inTurn || ownMachine(request.chat.spec?.baseUrl);
  const limitMs = waits.limitMs ?? LIMIT_MS;
  // Served in turn, the wait includes the requests before this one.
  const limit = setTimeout(onStop, inTurn ? Math.max(120_000, 5 * limitMs) : own ? 120_000 : limitMs);
  let beside: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<TurnResult>((resolve, reject) => {
      let running = 0;
      const ask = () => {
        running++;
        // A failed request does not decide while the other one may still answer.
        streamTurn({ ...request, signal: stop.signal }).then(
          reply => { running--; if ((!reply.error && reply.finish !== 'aborted') || !running) resolve(reply); },
          error => { running--; if (!running) reject(error); },
        );
      };
      ask();
      if (!own) beside = setTimeout(() => { if (!stop.signal.aborted) ask(); }, waits.besideMs ?? BESIDE_MS);
    });
  } finally {
    clearTimeout(limit);
    clearTimeout(beside);
    outer?.removeEventListener('abort', onStop);
    stop.abort();
  }
}

/** A question beside the work, given `ms` to answer: null when it did not, and the question is ended with it. */
export const withinReason = <T>(ms: number, run: AbortSignal | undefined, work: (signal: AbortSignal) => Promise<T>): Promise<T | null> => {
  // The question is really ended when its time is up, so it does not hold the model line (or the saving of the finished run) behind it.
  const late = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    work(run ? AbortSignal.any([run, late.signal]) : late.signal),
    new Promise<null>(done => { timer = setTimeout(() => { done(null); late.abort(); }, ms); }),
  ]).finally(() => clearTimeout(timer));
};
