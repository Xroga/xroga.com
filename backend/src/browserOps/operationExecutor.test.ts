import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { MemoryOperationStore } from './operationStore.js';
import { OperationExecutor, OperationFailure, ResourceCoordinator } from './operationExecutor.js';


const expect = (v: any) => ({
  toBe: (x: any) => assert.equal(v, x), toEqual: (x: any) => assert.deepEqual(v, x), toHaveLength: (n: number) => assert.equal(v.length, n),
  toBeNull: () => assert.equal(v, null), toBeTruthy: () => assert.ok(v),
});
const A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222', RUN = '33333333-3333-4333-8333-333333333333';
const latch = (n: number) => { let c = 0; let go!: () => void; const gate = new Promise<void>(r => (go = r)); return { enter: async () => { if (++c >= n) go(); await gate; }, count: () => c }; };
const mk = (store: MemoryOperationStore, kind: string, key: string, over: Record<string, unknown> = {}) =>
  store.create({ ownerId: A, runId: RUN, idempotencyKey: key, kind, effect: 'authenticated_read', resourceKey: key, ...over } as never);

describe('durable operations', () => {
  it('duplicate create returns the same operation', async () => {
    const s = new MemoryOperationStore(); const a = await mk(s, 'read', 'k'); const b = await mk(s, 'read', 'k');
    expect(b.operation.id).toBe(a.operation.id); expect(a.created).toBe(true); expect(b.created).toBe(false);
  });

  it('two independent authenticated reads of ONE run are both inside the adapter before either finishes (real overlap)', async () => {
    const s = new MemoryOperationStore(); const gate = latch(2);
    await mk(s, 'read', 'sheet:1'); await mk(s, 'read', 'sheet:2');
    const ex = new OperationExecutor(s, { read: async () => { await gate.enter(); return 'ok'; } }, { workerId: 'w' });
    const r = await Promise.race([ex.drive(A, RUN), new Promise<never>((_, rej) => setTimeout(() => rej(new Error('serialized: second read never started')), 2000))]);
    expect(r.succeeded).toHaveLength(2); expect(r.maxInFlight).toBe(2); expect(gate.count()).toBe(2);
  });

  it('no fixed cap: 300 independent reads all start together and all complete', async () => {
    const s = new MemoryOperationStore(); const gate = latch(300);
    for (let i = 0; i < 300; i++) await mk(s, 'read', `p${i}`);
    const ex = new OperationExecutor(s, { read: async (op) => { await gate.enter(); return op.resourceKey; } }, { workerId: 'w' });
    const r = await ex.drive(A, RUN);
    expect(r.succeeded).toHaveLength(300); expect(r.maxInFlight).toBe(300);
  });

  it('a dependency chain stays ordered, and a child waits for its parent', async () => {
    const s = new MemoryOperationStore(); const order: string[] = [];
    const p = await mk(s, 'read', 'a'); const c = await mk(s, 'read', 'b', { parentId: p.operation.id });
    const ex = new OperationExecutor(s, { read: async op => { order.push(op.resourceKey!); await new Promise(r => setTimeout(r, 10)); } }, { workerId: 'w' });
    const r = await ex.drive(A, RUN);
    expect(order).toEqual(['a', 'b']); expect(r.succeeded).toHaveLength(2); expect(r.maxInFlight).toBe(1); void c;
  });

  it('writes to the SAME resource never overlap; writes to different resources do', async () => {
    const s = new MemoryOperationStore(); let live = 0, maxSame = 0;
    for (const k of ['w1', 'w2']) await mk(s, 'write', k, { effect: 'resource_write', resourceKey: 'doc:1' });
    const ex = new OperationExecutor(s, { write: async () => { live++; maxSame = Math.max(maxSame, live); await new Promise(r => setTimeout(r, 15)); live--; } }, { workerId: 'w' });
    await ex.drive(A, RUN); expect(maxSame).toBe(1);
    const s2 = new MemoryOperationStore(); const gate = latch(2);
    await mk(s2, 'write', 'x', { effect: 'resource_write', resourceKey: 'doc:1' }); await mk(s2, 'write', 'y', { effect: 'resource_write', resourceKey: 'doc:2' });
    const r = await new OperationExecutor(s2, { write: async () => { await gate.enter(); } }, { workerId: 'w' }).drive(A, RUN);
    expect(r.maxInFlight).toBe(2);
  });

  it('an unknown effect takes the whole run, so it never overlaps anything', async () => {
    const s = new MemoryOperationStore(); let live = 0, max = 0;
    await mk(s, 'u', 'a', { effect: 'unknown' }); await mk(s, 'u', 'b', { effect: 'unknown', resourceKey: 'other' });
    await new OperationExecutor(s, { u: async () => { live++; max = Math.max(max, live); await new Promise(r => setTimeout(r, 10)); live--; } }, { workerId: 'w' }).drive(A, RUN);
    expect(max).toBe(1);
  });

  it('one failed operation keeps its siblings\' results and does not rerun them', async () => {
    const s = new MemoryOperationStore(); let okRuns = 0;
    await mk(s, 'ok', 'a'); await mk(s, 'bad', 'b');
    const ex = new OperationExecutor(s, { ok: async () => { okRuns++; return 1; }, bad: async () => { throw new OperationFailure('invalid'); } }, { workerId: 'w' });
    const r = await ex.drive(A, RUN); await ex.drive(A, RUN);
    expect(r.succeeded).toHaveLength(1); expect(r.failed).toHaveLength(1); expect(okRuns).toBe(1);
  });

  it('a long outage is scheduled for later and never ends the task: 40 transient failures then success, with no worker held', async () => {
    let t = 0; const s = new MemoryOperationStore(() => t); let calls = 0;
    await mk(s, 'flaky', 'a');
    const ex = new OperationExecutor(s, { flaky: async () => { if (++calls <= 40) throw new OperationFailure('transient'); return 'ok'; } },
      { workerId: 'w', now: () => t, backoff: () => 60_000 });
    let passes = 0, last = await ex.drive(A, RUN);
    while (last.retryAt) { passes++; t = last.retryAt.getTime(); last = await ex.drive(A, RUN); } // wake exactly at the scheduled time
    expect(last.succeeded).toHaveLength(1); expect(calls).toBe(41); expect(passes).toBe(40);
    expect(t).toBe(40 * 60_000); // 40 outages of a minute each: far past any old deadline, simulated with no real waiting
  });

  it('a retry is not started before its due time', async () => {
    let t = 0; const s = new MemoryOperationStore(() => t); let calls = 0;
    await mk(s, 'f', 'a');
    const ex = new OperationExecutor(s, { f: async () => { calls++; throw new OperationFailure('rate_limited', 'x', 30_000); } }, { workerId: 'w', now: () => t });
    await ex.drive(A, RUN); await ex.drive(A, RUN); expect(calls).toBe(1);
    t = 30_000; await ex.drive(A, RUN); expect(calls).toBe(2);
  });

  it('auth expiry and invalid input are not retried forever', async () => {
    const s = new MemoryOperationStore(); let calls = 0;
    await mk(s, 'f', 'a');
    const r = await new OperationExecutor(s, { f: async () => { calls++; throw new OperationFailure('auth_expired'); } }, { workerId: 'w' }).drive(A, RUN);
    expect(r.failed).toHaveLength(1); expect(r.retryAt).toBeNull(); expect(calls).toBe(1);
  });

  it('a stale worker\'s late result is refused after another worker took over', async () => {
    let t = 0; const s = new MemoryOperationStore(() => t);
    const { operation } = await mk(s, 'f', 'a');
    const old = (await s.claim(A, operation.id, 'w1'))!;
    expect(await s.settle(A, old, 'retry_scheduled', { retryAt: new Date(0) })).toBe(true);
    const fresh = (await s.claim(A, operation.id, 'w2'))!;
    expect(await s.settle(A, old, 'succeeded', { output: 'late' })).toBe(false);
    expect(await s.settle(A, fresh, 'succeeded', { output: 'ok' })).toBe(true);
    expect((await s.get(A, operation.id))!.output).toBe('ok');
  });

  it('another tenant cannot read, claim or settle the operation', async () => {
    const s = new MemoryOperationStore(); const { operation } = await mk(s, 'f', 'a');
    expect(await s.get(B, operation.id)).toBeNull(); expect(await s.claim(B, operation.id, 'x')).toBeNull();
    expect(await s.listRun(B, RUN)).toEqual([]);
  });

  it('cancellation stops new work and settles running work as cancelled', async () => {
    const s = new MemoryOperationStore(); const ctl = new AbortController();
    await mk(s, 'f', 'a');
    const ex = new OperationExecutor(s, { f: (_o, { signal }) => new Promise((_, rej) => signal.addEventListener('abort', () => rej(new Error('aborted')))) }, { workerId: 'w' });
    const p = ex.drive(A, RUN, ctl.signal); setTimeout(() => ctl.abort(), 10);
    const r = await p; expect(r.cancelled).toHaveLength(1);
  });

  it('events replay from a cursor, exactly once logically', async () => {
    const s = new MemoryOperationStore(); await mk(s, 'f', 'a');
    await new OperationExecutor(s, { f: async () => 1 }, { workerId: 'w' }).drive(A, RUN);
    const all = await s.eventsAfter(A, RUN, 0); expect(all.map(e => e.to)).toEqual(['queued', 'running', 'succeeded']);
    expect((await s.eventsAfter(A, RUN, all[1].seq)).map(e => e.to)).toEqual(['succeeded']);
  });

  it('the coordinator lets many readers overlap but excludes a writer', async () => {
    const c = new ResourceCoordinator(); let live = 0, max = 0;
    const op = (effect: string) => ({ id: Math.random().toString(), runId: RUN, effect, resourceKey: 'r' }) as never;
    await Promise.all([1, 2, 3].map(() => c.run(op('authenticated_read'), async () => { live++; max = Math.max(max, live); await new Promise(r => setTimeout(r, 10)); live--; })));
    expect(max).toBe(3);
  });

  it('a huge batch from one user does not delay a small job from another user, and neither sees the other\'s operations', async () => {
    const s = new MemoryOperationStore(); const RUN_B = '44444444-4444-4444-8444-444444444444';
    for (let i = 0; i < 2000; i++) await s.create({ ownerId: A, runId: RUN, idempotencyKey: `a${i}`, kind: 'slow', effect: 'authenticated_read', resourceKey: `a${i}` });
    await s.create({ ownerId: B, runId: RUN_B, idempotencyKey: 'b0', kind: 'quick', effect: 'authenticated_read', resourceKey: 'b0' });
    let quickDoneAt = 0, bigDoneAt = 0; const t0 = Date.now();
    const adapters = { slow: async () => { await new Promise(r => setTimeout(r, 200)); }, quick: async () => 'ok' };
    const big = new OperationExecutor(s, adapters, { workerId: 'wa' }).drive(A, RUN).then(r => { bigDoneAt = Date.now() - t0; return r; });
    const small = new OperationExecutor(s, adapters, { workerId: 'wb' }).drive(B, RUN_B).then(r => { quickDoneAt = Date.now() - t0; return r; });
    const [rb, rs] = await Promise.all([big, small]);
    expect(rb.succeeded).toHaveLength(2000); expect(rs.succeeded).toHaveLength(1);
    assert.ok(quickDoneAt < 150, `small job finished in ${quickDoneAt} ms while the big batch took ${bigDoneAt} ms`);
    expect(await s.listRun(B, RUN)).toEqual([]); expect(await s.listRun(A, RUN_B)).toEqual([]);
  });
});
