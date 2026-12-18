/**
 * Typed access to the durable operation tables (`supabase/migrations/20261218180000_run_operations.sql`).
 * Names and signatures are exactly the applied ones: run_operations, run_operation_events, xroga_op_create, xroga_op_claim, xroga_op_transition.
 * Routes, workers and executors go through this class only; nobody writes operation SQL elsewhere.
 */
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

export type OperationStatus = 'queued' | 'running' | 'waiting_for_provider' | 'waiting_for_external_service' | 'waiting_for_browser'
  | 'waiting_for_dependency' | 'retry_scheduled' | 'succeeded' | 'failed' | 'cancel_requested' | 'cancelled';
export type EffectClass = 'pure_read' | 'authenticated_read' | 'navigation' | 'tab_read' | 'tab_mutation' | 'resource_write'
  | 'external_side_effect' | 'file_read' | 'file_write' | 'account_mutation' | 'global_input' | 'unknown';
export type SettleStatus = 'succeeded' | 'failed' | 'retry_scheduled' | 'waiting_for_provider' | 'waiting_for_external_service'
  | 'waiting_for_browser' | 'waiting_for_dependency' | 'cancelled';

export interface OperationRecord {
  id: string; ownerId: string; runId: string; parentId: string | null; toolCallId: string | null; kind: string; effect: EffectClass;
  resourceKey: string | null; idempotencyKey: string; status: OperationStatus; version: number; fence: number; workerId: string | null;
  attempt: number; nextEligibleAt: Date; input: unknown; output: unknown; failureClass: string | null; traceId: string | null;
}
export interface CreateOperation {
  ownerId: string; runId: string; idempotencyKey: string; kind: string; effect: EffectClass; resourceKey?: string | null;
  toolCallId?: string | null; parentId?: string | null; input?: unknown; traceId?: string | null;
}
export interface Claim { operation: OperationRecord; fence: number; workerId: string }

export class OperationError extends Error {
  constructor(readonly code: 'OPERATION_INVALID' | 'OPERATION_STALE' | 'OPERATION_NOT_FOUND', message: string) { super(message); }
}

export interface OperationStore {
  /** Same (owner, run, idempotencyKey) always returns the same operation; `created` says whether this call made it. */
  create(input: CreateOperation): Promise<{ operation: OperationRecord; created: boolean }>;
  /** null when not due, not queued, parent not succeeded, or another tenant's operation. */
  claim(ownerId: string, operationId: string, workerId: string): Promise<Claim | null>;
  /** false when the fence is stale (another worker took over): the caller must stop committing. */
  settle(ownerId: string, claim: Claim, to: SettleStatus, detail?: { output?: unknown; failureClass?: string; retryAt?: Date }): Promise<boolean>;
  get(ownerId: string, operationId: string): Promise<OperationRecord | null>;
  listRun(ownerId: string, runId: string): Promise<OperationRecord[]>;
  eventsAfter(ownerId: string, runId: string, seq: number): Promise<Array<{ seq: number; operationId: string; from: string | null; to: string; version: number }>>;
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function check(...ids: string[]): void { for (const id of ids) if (!uuid.test(id)) throw new OperationError('OPERATION_INVALID', 'an operation needs well-formed identifiers'); }

type Row = Record<string, any>;
const fromRow = (r: Row): OperationRecord => ({
  id: r.id, ownerId: r.owner_id, runId: r.run_id, parentId: r.parent_id, toolCallId: r.tool_call_id, kind: r.kind, effect: r.effect,
  resourceKey: r.resource_key, idempotencyKey: r.idempotency_key, status: r.status, version: Number(r.version), fence: Number(r.fence),
  workerId: r.worker_id, attempt: Number(r.attempt), nextEligibleAt: new Date(r.next_eligible_at), input: r.input, output: r.output,
  failureClass: r.failure_class, traceId: r.trace_id,
});

export class PostgresOperationStore implements OperationStore {
  constructor(private readonly pool: Pick<Pool, 'query'>) {}

  async create(i: CreateOperation) {
    check(i.ownerId, i.runId, ...(i.parentId ? [i.parentId] : []));
    if (!i.idempotencyKey || i.idempotencyKey.length > 200) throw new OperationError('OPERATION_INVALID', 'idempotency key required');
    const r = await this.pool.query<Row>('select * from public.xroga_op_create($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
      [i.ownerId, i.runId, i.idempotencyKey, i.kind, i.effect, i.resourceKey ?? null, i.toolCallId ?? null, i.parentId ?? null,
        JSON.stringify(i.input ?? null), i.traceId ?? null]);
    const row = r.rows[0];
    if (!row?.id) throw new OperationError('OPERATION_NOT_FOUND', 'operation could not be created');
    // A new row has version 0 and was never claimed; a repeated key returns the earlier row, whatever its state.
    return { operation: fromRow(row), created: Number(row.version) === 0 && row.status === 'queued' && Number(row.attempt) === 0 };
  }
  async claim(ownerId: string, operationId: string, workerId: string) {
    check(ownerId, operationId);
    const r = await this.pool.query<Row>('select * from public.xroga_op_claim($1,$2,$3)', [ownerId, operationId, workerId]);
    const row = r.rows[0];
    if (!row?.id) return null;
    return { operation: fromRow(row), fence: Number(row.fence), workerId };
  }
  async settle(ownerId: string, claim: Claim, to: SettleStatus, d: { output?: unknown; failureClass?: string; retryAt?: Date } = {}) {
    check(ownerId, claim.operation.id);
    const r = await this.pool.query<Row>('select * from public.xroga_op_transition($1,$2,$3,$4,$5,$6,$7)',
      [ownerId, claim.operation.id, claim.fence, to, d.output === undefined ? null : JSON.stringify(d.output), d.failureClass ?? null, d.retryAt ?? null]);
    return !!r.rows[0]?.id;
  }
  async get(ownerId: string, operationId: string) {
    check(ownerId, operationId);
    const r = await this.pool.query<Row>('select * from public.run_operations where id=$1 and owner_id=$2', [operationId, ownerId]);
    return r.rows[0] ? fromRow(r.rows[0]) : null;
  }
  async listRun(ownerId: string, runId: string) {
    check(ownerId, runId);
    const r = await this.pool.query<Row>('select * from public.run_operations where owner_id=$1 and run_id=$2 order by created_at', [ownerId, runId]);
    return r.rows.map(fromRow);
  }
  async eventsAfter(ownerId: string, runId: string, seq: number) {
    check(ownerId, runId);
    const r = await this.pool.query<Row>('select seq, operation_id, from_status, to_status, version from public.run_operation_events where owner_id=$1 and run_id=$2 and seq>$3 order by seq', [ownerId, runId, seq]);
    return r.rows.map(x => ({ seq: Number(x.seq), operationId: x.operation_id, from: x.from_status, to: x.to_status, version: Number(x.version) }));
  }
}

/** The same semantics in memory, for tests of everything built on top (scheduler, executor, routes). */
export class MemoryOperationStore implements OperationStore {
  private ops = new Map<string, OperationRecord>();
  private events: Array<{ seq: number; ownerId: string; runId: string; operationId: string; from: string | null; to: string; version: number }> = [];
  constructor(private readonly now: () => number = Date.now) {}
  private log(o: OperationRecord, from: string | null) { this.events.push({ seq: this.events.length + 1, ownerId: o.ownerId, runId: o.runId, operationId: o.id, from, to: o.status, version: o.version }); }
  async create(i: CreateOperation) {
    for (const o of this.ops.values()) if (o.ownerId === i.ownerId && o.runId === i.runId && o.idempotencyKey === i.idempotencyKey) return { operation: { ...o }, created: false };
    const o: OperationRecord = { id: randomUUID(), ownerId: i.ownerId, runId: i.runId, parentId: i.parentId ?? null, toolCallId: i.toolCallId ?? null, kind: i.kind,
      effect: i.effect, resourceKey: i.resourceKey ?? null, idempotencyKey: i.idempotencyKey, status: 'queued', version: 0, fence: 0, workerId: null, attempt: 0,
      nextEligibleAt: new Date(this.now()), input: i.input ?? null, output: null, failureClass: null, traceId: i.traceId ?? null };
    this.ops.set(o.id, o); this.log(o, null);
    return { operation: { ...o }, created: true };
  }
  async claim(ownerId: string, id: string, workerId: string) {
    const o = this.ops.get(id);
    if (!o || o.ownerId !== ownerId || !['queued', 'retry_scheduled'].includes(o.status) || o.nextEligibleAt.getTime() > this.now()) return null;
    if (o.parentId && this.ops.get(o.parentId)?.status !== 'succeeded') return null;
    const from = o.status; o.status = 'running'; o.workerId = workerId; o.fence++; o.version++; o.attempt++; this.log(o, from);
    return { operation: { ...o }, fence: o.fence, workerId };
  }
  async settle(ownerId: string, claim: Claim, to: SettleStatus, d: { output?: unknown; failureClass?: string; retryAt?: Date } = {}) {
    const o = this.ops.get(claim.operation.id);
    if (!o || o.ownerId !== ownerId || o.fence !== claim.fence || !['running', 'waiting_for_provider', 'waiting_for_external_service', 'waiting_for_browser', 'waiting_for_dependency', 'cancel_requested'].includes(o.status)) return false;
    const from = o.status; o.status = to; if (d.output !== undefined) o.output = d.output; o.failureClass = d.failureClass ?? null;
    if (to === 'retry_scheduled') o.nextEligibleAt = d.retryAt ?? new Date(this.now());
    o.version++; if (['succeeded', 'failed', 'cancelled', 'retry_scheduled'].includes(to)) o.workerId = null;
    this.log(o, from); return true;
  }
  async get(ownerId: string, id: string) { const o = this.ops.get(id); return o && o.ownerId === ownerId ? { ...o } : null; }
  async listRun(ownerId: string, runId: string) { return [...this.ops.values()].filter(o => o.ownerId === ownerId && o.runId === runId).map(o => ({ ...o })); }
  async eventsAfter(ownerId: string, runId: string, seq: number) {
    return this.events.filter(e => e.ownerId === ownerId && e.runId === runId && e.seq > seq).map(e => ({ seq: e.seq, operationId: e.operationId, from: e.from, to: e.to, version: e.version }));
  }
}
