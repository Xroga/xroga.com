import assert from 'node:assert/strict';
import test from 'node:test';
import { SubAgentRun, type RunControl, type SubAgentSpec } from './subAgents.js';
import type { CheckpointStore } from './taskGraphRunner.js';
import type { TaskGraphSnapshot } from './taskGraph.js';

/** One row shared by every instance, with the same rules as the SQL functions: claim, stale takeover, epoch, ack. */
class SharedRow {
  snapshot: TaskGraphSnapshot | null = null;
  worker: string | null = null; heartbeat = 0; generation = 0; ack = 0; now = 1_000;
  staleMs = 20_000;
  blockedSaves = 0;
  store(worker: string): CheckpointStore {
    return {
      save: async snapshot => {
        if (this.worker !== null && this.worker !== worker) { this.blockedSaves += 1; throw Object.assign(new Error('fenced'), { code: 'RUN_FENCED' }); }
        this.snapshot = JSON.parse(JSON.stringify(snapshot));
      },
      load: async () => this.snapshot ? JSON.parse(JSON.stringify(this.snapshot)) : null,
    };
  }
  control(worker: string, intervalMs = 5): RunControl {
    return {
      intervalMs,
      beat: async () => {
        const free = this.worker === null || this.worker === worker || this.now - this.heartbeat > this.staleMs;
        if (free) { this.worker = worker; this.heartbeat = this.now; }
        return { held: free, generation: this.generation };
      },
      ack: async g => { if (this.worker === worker) this.ack = Math.max(this.ack, g); },
      release: async () => { if (this.worker === worker) this.worker = null; },
    };
  }
  requestCancel() { this.generation += 1; return this.generation; }
}
const ok = (detail: string) => ({ state: 'succeeded' as const, evidence: [{ kind: 'result', detail }] });
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const kids = (n: number): SubAgentSpec[] => Array.from({ length: n }, (_, i) => ({ id: `k${i}`, title: `k${i}`, prompt: `p${i}` }));

test('a cancel raised through instance A stops work already running on instance B, through the database alone', async () => {
  const row = new SharedRow();
  let sawAbort = false, dispatchedAfter = 0;
  let released: (() => void) | undefined;
  const hold = new Promise<void>(resolve => { released = resolve; });
  const b = SubAgentRun.create('r', { id: 'root', title: 'root', prompt: 'p' }, {
    store: row.store('B'), control: row.control('B'),
    execute: async ctx => {
      if (ctx.task.id === 'root') { await ctx.spawn([{ id: 'done', title: 'done', prompt: 'd' }, { id: 'slow', title: 'slow', prompt: 's' }, { id: 'later', title: 'later', prompt: 'l', dependsOn: ['slow'] }], { id: 'join', title: 'join', prompt: 'j' }); return ok('planned'); }
      if (ctx.task.id === 'done') return ok('finished before the cancel');
      if (ctx.task.id === 'slow') { ctx.signal.addEventListener('abort', () => { sawAbort = true; released?.(); }); await hold; return { state: 'failed', detail: 'aborted' }; }
      dispatchedAfter += 1; return ok('should not run');
    },
  });
  const running = b.run();
  await wait(60);
  // Instance A knows nothing about B's memory. It only writes the epoch.
  const generation = row.requestCancel();
  await running;
  assert.equal(sawAbort, true, "B's AbortSignal fired");
  assert.equal(dispatchedAfter, 0, 'nothing new was dispatched after the cancel');
  assert.equal(row.ack, generation, 'B acknowledged the epoch in the database');
  const tasks = Object.fromEntries(row.snapshot!.tasks.map(t => [t.id, t.state]));
  assert.equal(tasks.done, 'succeeded', 'a sibling that had finished keeps its result');
  assert.equal(tasks.slow, 'skipped'); assert.equal(tasks.later, 'skipped'); assert.equal(tasks.join, 'skipped');
  assert.equal(row.worker, null, 'the claim was released');
});

test('a cancel is seen even though no notification ever arrives: the beat alone is enough', async () => {
  const row = new SharedRow();
  const run = SubAgentRun.create('r2', { id: 'root', title: 'root', prompt: 'p' }, {
    store: row.store('B'), control: row.control('B', 3),
    execute: async ctx => { await new Promise<void>(resolve => ctx.signal.addEventListener('abort', () => resolve(), { once: true })); return { state: 'failed', detail: 'aborted' }; },
  });
  const running = run.run();
  await wait(30); row.requestCancel();
  await running;
  assert.equal(row.ack, 1);
});

test('a worker that lost its claim stops, saves nothing more, and the new owner continues', async () => {
  const row = new SharedRow();
  let aAborted = false; let release!: () => void; const gate = new Promise<void>(r => { release = r; });
  const a = SubAgentRun.create('r3', { id: 'root', title: 'root', prompt: 'p' }, {
    store: row.store('A'), control: row.control('A', 4),
    execute: async ctx => {
      if (ctx.task.id === 'root') { await ctx.spawn(kids(2)); return ok('planned'); }
      ctx.signal.addEventListener('abort', () => { aAborted = true; });
      await gate; return ok('late result from the stale worker');
    },
  });
  const runningA = a.run();
  await wait(40);
  // A stops beating (it hangs); time passes past the stale window; B takes over the same run.
  row.now += 60_000;
  const bControl = row.control('B');
  assert.equal((await bControl.beat(null)).held, true, 'B claims the stale run');
  await wait(30);
  assert.equal(a.fenced, true, 'A learned it is no longer the owner');
  assert.equal(aAborted, true, "A's running work was aborted");
  const before = JSON.stringify(row.snapshot);
  release(); await runningA;
  assert.equal(JSON.stringify(row.snapshot), before, "A's late result did not reach the database");
  assert.equal(row.worker, 'B', 'B still owns the run');
});

test('a cancel that races a child finishing leaves the finished child succeeded', async () => {
  const row = new SharedRow();
  const run = SubAgentRun.create('r4', { id: 'root', title: 'root', prompt: 'p' }, {
    store: row.store('B'), control: row.control('B', 3),
    execute: async ctx => {
      if (ctx.task.id === 'root') { await ctx.spawn(kids(3)); return ok('planned'); }
      await wait(ctx.task.id === 'k0' ? 5 : 400);
      return ctx.signal.aborted ? { state: 'failed', detail: 'aborted' } : ok(`${ctx.task.id} done`);
    },
  });
  const running = run.run();
  await wait(60); row.requestCancel();
  await running;
  const s = Object.fromEntries(row.snapshot!.tasks.map(t => [t.id, t.state]));
  assert.equal(s.k0, 'succeeded');
  assert.equal(s.k1, 'skipped'); assert.equal(s.k2, 'skipped');
});
