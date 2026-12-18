/**
 * Runs durable operations: releases dependents when a parent succeeds, coordinates by resource (not by run), classifies failures and
 * schedules retries in the database instead of holding a worker. There is no fixed concurrency number, attempt ceiling or total-work cap:
 * everything eligible starts at once, and the only backpressure is what a provider or service itself signals (rate limits, outages).
 */
import type { Claim, EffectClass, OperationRecord, OperationStore } from './operationStore.js';

export type FailureClass = 'transient' | 'rate_limited' | 'auth_expired' | 'invalid' | 'denied' | 'conflict' | 'external' | 'internal';
export class OperationFailure extends Error {
  constructor(readonly failureClass: FailureClass, message: string = failureClass, readonly retryAfterMs?: number) { super(message); }
}
const RETRYABLE: ReadonlySet<FailureClass> = new Set(['transient', 'rate_limited', 'conflict', 'external']);
const WAITING: Partial<Record<FailureClass, 'waiting_for_provider' | 'waiting_for_external_service' | 'waiting_for_browser'>> = {
  transient: 'waiting_for_provider', rate_limited: 'waiting_for_provider', external: 'waiting_for_external_service',
};

export interface AdapterContext { signal: AbortSignal; claim: Claim }
export type Adapter = (op: OperationRecord, ctx: AdapterContext) => Promise<unknown>;

const READS: ReadonlySet<EffectClass> = new Set(['pure_read', 'authenticated_read', 'tab_read', 'file_read']);

/** Many readers of one resource overlap; a writer of it runs alone; different resources never wait on each other. Unknown effects take the whole run. */
export class ResourceCoordinator {
  private tails = new Map<string, { readers: number; writer: boolean; queue: Array<() => void> }>();
  keyFor(op: OperationRecord): { key: string; write: boolean } {
    if (op.effect === 'unknown' || (!READS.has(op.effect) && !op.resourceKey)) return { key: `run:${op.runId}`, write: true };
    return { key: `${op.runId}:${op.resourceKey ?? op.id}`, write: !READS.has(op.effect) };
  }
  async run<T>(op: OperationRecord, fn: () => Promise<T>): Promise<T> {
    const { key, write } = this.keyFor(op);
    const s = this.tails.get(key) ?? { readers: 0, writer: false, queue: [] };
    this.tails.set(key, s);
    const free = () => (write ? !s.writer && s.readers === 0 : !s.writer);
    while (!free() || s.queue.length) {
      await new Promise<void>(resolve => s.queue.push(resolve));
      if (free()) break;
    }
    if (write) s.writer = true; else s.readers++;
    try { return await fn(); } finally {
      if (write) s.writer = false; else s.readers--;
      const next = s.queue.splice(0); for (const wake of next) wake();
      if (!s.writer && !s.readers && !s.queue.length) this.tails.delete(key);
    }
  }
}

export interface DriveResult {
  succeeded: string[]; failed: string[]; cancelled: string[];
  /** Waiting on a scheduled retry: a real wake-up time, not a loop. */
  retryAt: Date | null; blocked: string[];
  /** Measured, not assumed: the most operations that were executing at the same instant. */
  maxInFlight: number; intervals: Array<{ id: string; start: number; end: number }>;
}

export interface ExecutorOptions {
  workerId: string; now?: () => number; coordinator?: ResourceCoordinator;
  /** Backoff for a failure that names no retry time: grows with the attempt, jittered, never ends the operation. */
  backoff?: (attempt: number, failure: OperationFailure) => number;
}
const defaultBackoff = (attempt: number, f: OperationFailure) =>
  f.retryAfterMs ?? Math.round(Math.min(5 * 60_000, 500 * 2 ** Math.min(attempt, 20)) * (0.5 + Math.random() * 0.5));

export class OperationExecutor {
  private coordinator: ResourceCoordinator;
  private now: () => number;
  constructor(private readonly store: OperationStore, private readonly adapters: Record<string, Adapter>, private readonly o: ExecutorOptions) {
    this.coordinator = o.coordinator ?? new ResourceCoordinator(); this.now = o.now ?? Date.now;
  }

  /** One pass over a run: start everything eligible at once, wait for what was started, release dependents as parents succeed. */
  async drive(ownerId: string, runId: string, signal: AbortSignal = new AbortController().signal): Promise<DriveResult> {
    const res: DriveResult = { succeeded: [], failed: [], cancelled: [], retryAt: null, blocked: [], maxInFlight: 0, intervals: [] };
    const started = new Set<string>(); let inFlight = 0;
    const running = new Set<Promise<void>>();
    const launch = async (): Promise<void> => {
      if (signal.aborted) return;
      for (const op of await this.store.listRun(ownerId, runId)) {
        if (started.has(op.id) || !['queued', 'retry_scheduled'].includes(op.status)) continue;
        const claim = await this.store.claim(ownerId, op.id, this.o.workerId);
        if (!claim) continue;
        started.add(op.id);
        const p = this.execute(ownerId, claim, signal, res, () => { inFlight++; res.maxInFlight = Math.max(res.maxInFlight, inFlight); }, () => { inFlight--; })
          .then(launch).finally(() => running.delete(p));
        running.add(p);
      }
    };
    await launch();
    while (running.size) await Promise.race(running);
    const rest = await this.store.listRun(ownerId, runId);
    for (const op of rest) {
      if (op.status === 'retry_scheduled' && (!res.retryAt || op.nextEligibleAt < res.retryAt)) res.retryAt = op.nextEligibleAt;
      if (op.status === 'queued') res.blocked.push(op.id);
    }
    return res;
  }

  private async execute(ownerId: string, claim: Claim, signal: AbortSignal, res: DriveResult, enter: () => void, leave: () => void): Promise<void> {
    const op = claim.operation; const adapter = this.adapters[op.kind];
    if (signal.aborted) { await this.store.settle(ownerId, claim, 'cancelled'); res.cancelled.push(op.id); return; }
    if (!adapter) { await this.store.settle(ownerId, claim, 'failed', { failureClass: 'invalid' }); res.failed.push(op.id); return; }
    const start = this.now();
    try {
      const output = await this.coordinator.run(op, async () => { enter(); try { return await adapter(op, { signal, claim }); } finally { leave(); } });
      res.intervals.push({ id: op.id, start, end: this.now() });
      // A stale worker's late result is refused by the fence: it must not be reported as ours.
      if (await this.store.settle(ownerId, claim, 'succeeded', { output })) res.succeeded.push(op.id);
    } catch (e) {
      res.intervals.push({ id: op.id, start, end: this.now() });
      if (signal.aborted) { if (await this.store.settle(ownerId, claim, 'cancelled')) res.cancelled.push(op.id); return; }
      const f = e instanceof OperationFailure ? e : new OperationFailure('internal', e instanceof Error ? e.message : 'internal');
      if (RETRYABLE.has(f.failureClass)) {
        await this.store.settle(ownerId, claim, 'retry_scheduled', { failureClass: f.failureClass, retryAt: new Date(this.now() + (this.o.backoff ?? defaultBackoff)(op.attempt, f)) });
      } else if (await this.store.settle(ownerId, claim, 'failed', { failureClass: f.failureClass })) res.failed.push(op.id);
    }
  }
}
export { WAITING };
