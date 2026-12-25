/**
 * One Builder step as a request that can be rejoined. A dropped connection or a reload used to end the model call, and
 * asking again paid for the same work twice. The step now carries on, and the same step asked again hears the rest of it
 * or its finished reply. The ideas are Temporal's (one request, one run) and OpenWOP's (resume a stream without a second
 * effect); the relay and the store are the ones chat already uses, so nothing new runs or schedules work here.
 *
 * A step belongs to the verified signed-in account and to the id its browser made for it. An id that comes back with
 * other work is refused: it is never answered with the reply to something else.
 */
import { createHash } from 'node:crypto';
import { createTurnRelay, KEEP_FINISHED_MS, type TurnEvent } from './turnRelay.js';
import { followTurn, shareTurn, turnStoreFor, type TurnStore } from './turnStore.js';

const steps = createTurnRelay();
/** Where a step is shared with the other servers. Tests replace it. */
export const stepStores = { storeFor: turnStoreFor };

const ASKED = '\u0000asked';
/** A reply that was handed to an open connection is only needed again if it was lost on the way. */
const KEEP_DELIVERED_MS = 2 * 60_000;
const shared = (id: string) => `builder-${id}`;

/** Which work this is. Attached files are left out: a page that was reloaded no longer has them, and the work is the same. */
export function askedFor(body: Record<string, unknown>): string {
  const { attempt: _attempt, attachments: _attachments, material: _material, ...work } = body;
  const sorted = (value: unknown): unknown => Array.isArray(value) ? value.map(sorted)
    : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).filter(([, item]) => item !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([name, item]) => [name, sorted(item)])) : value;
  return createHash('sha256').update(JSON.stringify(sorted(work))).digest('hex');
}

const workOf = (event: TurnEvent) => { const data = event.data as { activityId?: unknown; asked?: unknown } | null; return data?.activityId === ASKED ? String(data.asked) : undefined; };

export interface StepWatcher { writing(path: string): void; result(status: number, body: object): void; open(): boolean; closed(run: () => void): void }

const tell = (watcher: StepWatcher) => (event: TurnEvent) => {
  const data = event.data as { writing?: unknown; status?: unknown; body?: unknown } | null;
  if (event.event === 'result') watcher.result(Number(data?.status ?? 200), (data?.body ?? {}) as object);
  else if (typeof data?.writing === 'string') watcher.writing(data.writing);
};

/** Joins a step already under way or finished. `run` means there is none and it should be run here. */
export async function joinStep(owner: string, id: string, asked: string, watcher: StepWatcher, store?: TurnStore): Promise<'joined' | 'changed' | 'run'> {
  const show = tell(watcher);
  const here = steps.rejoin(owner, id);
  if (here) {
    if (here.snapshot.some((event) => { const work = workOf(event); return work !== undefined && work !== asked; })) return 'changed';
    here.snapshot.forEach(show);
    if (!here.finished) watcher.closed(here.listen(show));
    return 'joined';
  }
  // Only a reconnect passes the store, so a first request never waits for the database.
  if (!store) return 'run';
  let changed = false;
  const followed = await followTurn(store, shared(id), (event) => {
    const work = workOf(event);
    if (work !== undefined && work !== asked) changed = true;
    if (!changed) show(event);
  }, () => watcher.open() && !changed).catch(() => false);
  return changed ? 'changed' : followed ? 'joined' : 'run';
}

/** Stops pressed before their step arrived here, so that a step stopped while it was being sent never starts. */
const early = new Map<string, number>();

/** The person pressed Stop: the model call ends now, on whichever server it runs. */
export async function stopStep(owner: string, id: string, store?: TurnStore): Promise<boolean> {
  if (steps.stop(owner, id)) return true;
  const now = Date.now();
  for (const [name, at] of early) if (now - at > 60_000) early.delete(name);
  early.set(`${owner}\u0000${id}`, now);
  return await store?.stop(shared(id)).catch(() => false) ?? false;
}

/** Starts a step that others can join. The one who asked is its first watcher. Nothing is started when it began meanwhile. */
export function startStep(owner: string, id: string, asked: string, watcher: StepWatcher, store?: TurnStore) {
  if (steps.rejoin(owner, id)) return undefined;
  const turn = steps.start(owner, id, watcher.open);
  if (early.delete(`${owner}\u0000${id}`)) turn.stop();
  turn.send({ event: 'progress', data: { activityId: ASKED, asked } });
  const report = store ? shareTurn(store, shared(id), turn.state, turn.stop) : undefined;
  const joined = steps.rejoin(owner, id)!;
  watcher.closed(joined.listen(tell(watcher)));
  let last = Date.now();
  return {
    signal: turn.signal,
    writing: (path: string) => turn.send({ event: 'progress', data: { activityId: path, writing: path } }),
    /** The model is still answering, so the step is not taken for a dead one. */
    alive() { if (Date.now() - last > 10_000) { last = Date.now(); turn.send({ event: 'alive', data: null }); } },
    finish(status: number, body: object) {
      turn.finish({ event: 'result', data: { status, body } }, watcher.open() ? KEEP_DELIVERED_MS : KEEP_FINISHED_MS);
      report?.finish();
    },
  };
}
