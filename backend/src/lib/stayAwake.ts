/**
 * With request-based CPU, Cloud Run slows the server to almost nothing once no request is open. An answer or a build
 * that goes on after the browser has left would freeze. While such work exists this server holds one request open to
 * itself, so the CPU stays on for exactly that long and is not billed the rest of the day.
 *
 * Off unless XROGA_KEEPALIVE_URL (the service's own public address) is set.
 */
import { randomUUID } from 'node:crypto';
import type { Request, RequestHandler, Response } from 'express';

export const AWAKE_PATH = '/internal/awake';
const HEADER = 'x-xroga-awake';

export interface StayAwakeOptions {
  url: () => string | undefined;
  /** How long one held request lasts before it is opened again. */
  holdMs?: number;
  /** The most one piece of unfinished work may keep the server on. */
  maxWorkMs?: number;
  /** Time after the reply for the save that follows it. */
  settleMs?: number;
  retryMs?: number;
  fetch?: typeof fetch;
}

export function createStayAwake(options: StayAwakeOptions) {
  const { holdMs = 4 * 60_000, maxWorkMs = 30 * 60_000, settleMs = 30_000, retryMs = 5_000 } = options;
  const token = randomUUID();
  const waiting = new Set<() => void>();
  let working = 0;
  let holding = false;

  const keepOpen = async () => {
    const base = options.url()?.trim().replace(/\/+$/, '');
    if (!base || holding) return;
    holding = true;
    try {
      while (working > 0) {
        try {
          const reply = await (options.fetch ?? fetch)(`${base}${AWAKE_PATH}`, {
            method: 'POST', headers: { [HEADER]: token }, signal: AbortSignal.timeout(holdMs + 60_000),
          });
          if (!reply.ok) throw new Error(`status ${reply.status}`);
        } catch (error) {
          console.warn('[awake] could not hold a request open:', error instanceof Error ? error.message : 'unknown');
          await new Promise((resolve) => setTimeout(resolve, retryMs).unref());
        }
      }
    } finally {
      holding = false;
    }
  };

  /** Call once for work that goes on without a client; call the result when it is done. */
  function hold(): () => void {
    working += 1;
    let done = false;
    const release = () => {
      if (done) return;
      done = true;
      clearTimeout(limit);
      working -= 1;
      if (!working) for (const answer of [...waiting]) answer();
    };
    const limit = setTimeout(release, maxWorkMs);
    limit.unref();
    void keepOpen();
    return release;
  }

  /** A handler that has not replied when its client leaves is still working: stay on until it replies. */
  const watch: RequestHandler = (_req, res, next) => {
    let release: (() => void) | undefined;
    let replied = false;
    const end = res.end;
    res.end = function (this: Response, ...args: unknown[]) {
      replied = true;
      if (release) setTimeout(release, settleMs).unref();
      return (end as (...a: unknown[]) => Response).apply(this, args);
    } as Response['end'];
    res.once('close', () => { if (!replied) release = hold(); });
    next();
  };

  /** The held request. Only this process knows the token. */
  const answer = (req: Request, res: Response) => {
    if (req.get(HEADER) !== token) return res.status(404).end();
    if (!working) return res.status(204).end();
    const finish = () => {
      clearTimeout(timer);
      if (waiting.delete(finish)) res.status(204).end();
    };
    const timer = setTimeout(finish, holdMs);
    waiting.add(finish);
    res.once('close', () => { waiting.delete(finish); clearTimeout(timer); });
    return undefined;
  };

  return { hold, watch, answer, get working() { return working; } };
}

export const stayAwake = createStayAwake({ url: () => process.env.XROGA_KEEPALIVE_URL });
