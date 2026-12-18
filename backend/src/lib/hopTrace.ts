// Per-request hop trace for the Browser Operator routes: how many database and outbound calls a request made and how long each took,
// so a slow request can be explained from one log line instead of guessed at. Logged as `[hops]`. It records durations only:
// never a URL path with ids, a query, a header, a body or a credential. Calls made in parallel overlap, so the sum can exceed the total.
import { AsyncLocalStorage } from 'node:async_hooks';
import type { NextFunction, Request, Response } from 'express';
import pg from 'pg';

interface Span { kind: string; ms: number }
const als = new AsyncLocalStorage<{ spans: Span[] }>();
let installed = false;

const hostOf = (input: unknown): string => {
  try { return new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : (input as Request).url).hostname; }
  catch { return 'unknown'; }
};

function install(): void {
  if (installed) return;
  installed = true;
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
    const store = als.getStore();
    if (!store) return realFetch(input, init);
    const started = performance.now();
    try { return await realFetch(input, init); }
    finally { store.spans.push({ kind: `fetch ${hostOf(input)}`, ms: Math.round(performance.now() - started) }); }
  }) as typeof fetch;
  const proto = pg.Client.prototype as unknown as { query: (...args: unknown[]) => unknown };
  const realQuery = proto.query;
  proto.query = function patched(this: unknown, ...args: unknown[]) {
    const store = als.getStore();
    const result = realQuery.apply(this, args);
    if (!store || typeof args[args.length - 1] === 'function') return result;
    const started = performance.now();
    const done = () => { store.spans.push({ kind: 'pg', ms: Math.round(performance.now() - started) }); };
    if (result && typeof (result as Promise<unknown>).then === 'function') (result as Promise<unknown>).then(done, done);
    return result;
  };
}

export function hopTrace() {
  install();
  return (req: Request, res: Response, next: NextFunction) => {
    const store = { spans: [] as Span[] };
    const started = performance.now();
    res.once('close', () => {
      const by: Record<string, { n: number; ms: number; max: number }> = {};
      for (const s of store.spans) {
        const e = (by[s.kind] ??= { n: 0, ms: 0, max: 0 });
        e.n++; e.ms += s.ms; e.max = Math.max(e.max, s.ms);
      }
      console.log('[hops]', JSON.stringify({
        route: `${req.method} ${req.originalUrl.split('?')[0].replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ':id')}`,
        status: res.statusCode, totalMs: Math.round(performance.now() - started), calls: by,
      }));
    });
    als.run(store, next);
  };
}
