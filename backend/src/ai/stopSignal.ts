import { AsyncLocalStorage } from 'node:async_hooks';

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
