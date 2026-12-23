import { AsyncLocalStorage } from 'node:async_hooks';
import type { Response } from 'express';

/**
 * The person's Stop for the request being handled. A chat turn sets it for the whole handler; the one model
 * transport (`createModelProviderClient`) reads it, so a stopped turn ends the call in flight and starts no
 * further one, wherever in the answer lane that call is made. Work with no stop set is unchanged.
 *
 * This only ever ends work early. It grants nothing and settles nothing: a cut reply is accounted exactly as
 * any other interrupted reply.
 */
const channel = new AsyncLocalStorage<AbortSignal>();

export function withStopSignal<T>(signal: AbortSignal, run: () => T): T {
  return channel.run(signal, run);
}

export function currentStopSignal(): AbortSignal | undefined {
  return channel.getStore();
}

/**
 * When work done for this reply should end. A turn that can be rejoined ends only on Stop: a lost connection comes
 * back for the answer, and ending it would run (and charge) the same request twice. A request nobody can rejoin ends
 * when its connection closes. Call `done` once the work is over.
 */
export function endOfInterest(res: Pick<Response, 'destroyed' | 'once' | 'off'>): { signal: AbortSignal; done(): void } {
  const stop = currentStopSignal();
  if (stop) return { signal: stop, done() {} };
  const closed = new AbortController();
  const onClose = () => closed.abort();
  if (res.destroyed) onClose();
  else res.once('close', onClose);
  return { signal: closed.signal, done() { res.off('close', onClose); } };
}
