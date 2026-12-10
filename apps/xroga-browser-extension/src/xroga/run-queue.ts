// One request at a time per run. The server holds a lease while it handles a request of a run and answers BROWSER_RUN_BUSY to a second one that arrives meanwhile, which
// stopped a fresh task ("paused after a model request could not be verified") whenever a background read (a site's published skills, a vendor's repository) was still in flight
// when the first model request went out. Requests of one run now wait for each other here; other runs are not held up, and a waiting request leaves at once when it is aborted.
const tails = new Map<string, Promise<unknown>>();

export async function inRunQueue<T>(runId: string, signal: AbortSignal | undefined, work: () => Promise<T>): Promise<T> {
  const before = tails.get(runId) ?? Promise.resolve();
  let release!: () => void;
  const mine = new Promise<void>(resolve => { release = resolve; });
  const tail = before.then(() => mine, () => mine);
  tails.set(runId, tail);
  try {
    await new Promise<void>((resolve, reject) => {
      if (signal?.aborted) return reject(signal.reason ?? new Error('Stopped'));
      const onAbort = () => reject(signal!.reason ?? new Error('Stopped'));
      signal?.addEventListener('abort', onAbort, { once: true });
      before.then(() => resolve(), () => resolve()).finally(() => signal?.removeEventListener('abort', onAbort));
    });
    return await work();
  } finally {
    release();
    void tail.then(() => { if (tails.get(runId) === tail) tails.delete(runId); });
  }
}
