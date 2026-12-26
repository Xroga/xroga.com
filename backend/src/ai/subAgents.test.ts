import assert from 'node:assert/strict';
import test from 'node:test';
import { MemoryCheckpointStore } from './taskGraphRunner.js';
import { SubAgentRun, addChildren, type SubAgentSpec } from './subAgents.js';
import { buildTaskGraph } from './taskGraph.js';

const ok = (detail: string) => ({ state: 'succeeded' as const, evidence: [{ kind: 'result', detail }] });
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

test('a parent spawns children that all start together, and a join receives every result', async () => {
  const store = new MemoryCheckpointStore();
  let active = 0, peak = 0;
  const run = SubAgentRun.create('r1', { id: 'root', title: 'root', prompt: 'plan' }, {
    store,
    execute: async ctx => {
      if (ctx.task.id === 'root') {
        const kids: SubAgentSpec[] = Array.from({ length: 40 }, (_, i) => ({ id: `c${i}`, title: `child ${i}`, prompt: `part ${i}` }));
        await ctx.spawn(kids, { id: 'join', title: 'join', prompt: 'combine' });
        return ok('spawned');
      }
      if (ctx.task.id === 'join') return ok(Object.keys(ctx.inputs).sort().join(','));
      active += 1; peak = Math.max(peak, active); await wait(20); active -= 1;
      return ok(`done ${ctx.task.id}`);
    },
  });
  const { snapshot, progress } = await run.run();
  assert.equal(snapshot.tasks.length, 42);
  assert.equal(peak, 40, 'no cap: every ready child runs at once');
  assert.equal(progress.succeeded, 42);
  const join = snapshot.tasks.find(t => t.id === 'join')!;
  assert.ok(join.evidence[0]!.detail.includes('c0') && join.evidence[0]!.detail.includes('c39') && join.evidence[0]!.detail.includes('root'));
});

test('children wait for their dependencies and are blocked when one fails', async () => {
  const order: string[] = [];
  const run = SubAgentRun.create('r2', { id: 'root', title: 'root', prompt: 'p' }, {
    store: new MemoryCheckpointStore(),
    execute: async ctx => {
      order.push(ctx.task.id);
      if (ctx.task.id === 'root') {
        await ctx.spawn([
          { id: 'a', title: 'a', prompt: 'a', maxAttempts: 1 },
          { id: 'b', title: 'b', prompt: 'b', dependsOn: ['a'] },
        ]);
        return ok('spawned');
      }
      if (ctx.task.id === 'a') return { state: 'failed' as const, detail: 'boom' };
      return ok('x');
    },
  });
  const { snapshot } = await run.run();
  assert.equal(snapshot.tasks.find(t => t.id === 'b')!.state, 'blocked');
  assert.ok(!order.includes('b'));
});

test('when one part fails for good, the combined answer still uses the parts that finished and names the missing one', async () => {
  let joinInputs: Record<string, string> = {};
  const run = SubAgentRun.create('r2b', { id: 'root', title: 'root', prompt: 'p' }, {
    store: new MemoryCheckpointStore(),
    execute: async ctx => {
      if (ctx.task.id === 'root') {
        await ctx.spawn([
          { id: 'api', title: 'API work', prompt: 'api', maxAttempts: 1 },
          { id: 'ui', title: 'UI work', prompt: 'ui' },
        ], { id: 'join', title: 'join', prompt: 'combine' });
        return ok('spawned');
      }
      if (ctx.task.id === 'api') return { state: 'failed' as const, detail: 'provider down' };
      if (ctx.task.id === 'join') { joinInputs = ctx.inputs; return ok('combined'); }
      return ok('ui done');
    },
  });
  const { snapshot } = await run.run();
  assert.equal(snapshot.tasks.find(t => t.id === 'join')!.state, 'succeeded');
  assert.equal(snapshot.tasks.find(t => t.id === 'ui')!.attempts, 1, 'the finished part is not run again');
  assert.equal(joinInputs.ui, 'ui done');
  assert.match(joinInputs.api!, /API work.*could not be finished.*provider down/);
});

test('a combining step does not run when every part failed', async () => {
  const run = SubAgentRun.create('r2c', { id: 'root', title: 'root', prompt: 'p' }, {
    store: new MemoryCheckpointStore(),
    execute: async ctx => {
      if (ctx.task.id === 'root') { await ctx.spawn([{ id: 'a', title: 'a', prompt: 'a', maxAttempts: 1 }], { id: 'join', title: 'join', prompt: 'c' }); return ok('spawned'); }
      if (ctx.task.id === 'join') return ok('should not run');
      return { state: 'failed' as const, detail: 'boom' };
    },
  });
  const { snapshot } = await run.run();
  assert.equal(snapshot.tasks.find(t => t.id === 'join')!.state, 'blocked');
});

test('cycles, unknown dependencies, duplicate ids and a child repeating its ancestor are rejected', () => {
  const g = buildTaskGraph('r3', [{ id: 'root', title: 'root' }]);
  g.tasks[0]!.prompt = 'same';
  assert.throws(() => addChildren(g, 'root', [{ id: 'x', title: 'x', prompt: 'same' }]), /repeats the request/);
  assert.throws(() => addChildren(g, 'root', [{ id: 'x', title: 'x', prompt: 'p', dependsOn: ['nope'] }]), /not in the graph/);
  assert.throws(() => addChildren(g, 'root', [{ id: 'root', title: 'x', prompt: 'p' }]), /share the id/);
  assert.throws(() => addChildren(g, 'root', [
    { id: 'p', title: 'p', prompt: '1', dependsOn: ['q'] }, { id: 'q', title: 'q', prompt: '2', dependsOn: ['p'] },
  ]), /cycle/);
  assert.equal(g.tasks.length, 1, 'a rejected spawn adds nothing');
});

test('nesting is allowed to a generous depth and then refused', () => {
  const g = buildTaskGraph('r4', [{ id: 't0', title: 't0' }]);
  g.tasks[0]!.prompt = 'p0';
  let failedAt = -1;
  for (let i = 1; i < 60; i += 1) {
    try { addChildren(g, `t${i - 1}`, [{ id: `t${i}`, title: `t${i}`, prompt: `p${i}` }]); } catch { failedAt = i; break; }
  }
  assert.equal(failedAt, 33, 'a child 32 levels down is allowed; 33 is refused');
});

test('cancelling a task stops its running descendants and skips the pending ones', async () => {
  const store = new MemoryCheckpointStore();
  let aborted = 0;
  const run = SubAgentRun.create('r5', { id: 'root', title: 'root', prompt: 'p' }, {
    store,
    execute: async ctx => {
      if (ctx.task.id === 'root') {
        await ctx.spawn([
          { id: 'slow', title: 'slow', prompt: 's' },
          { id: 'later', title: 'later', prompt: 'l', dependsOn: ['slow'] },
        ]);
        return ok('spawned');
      }
      await new Promise<void>(resolve => ctx.signal.addEventListener('abort', () => { aborted += 1; resolve(); }, { once: true }));
      return { state: 'failed' as const, detail: 'aborted' };
    },
  });
  const done = run.run();
  await wait(60);
  const affected = await run.cancel('slow', 'user cancelled');
  await done;
  assert.deepEqual(affected.sort(), ['later', 'slow']);
  assert.equal(aborted, 1);
  assert.equal(run.snapshot.tasks.find(t => t.id === 'later')!.state, 'skipped');
  assert.equal(run.snapshot.tasks.find(t => t.id === 'slow')!.state, 'skipped');
});

test('a run that dies mid-way resumes: finished children are kept, the interrupted one runs again', async () => {
  const store = new MemoryCheckpointStore();
  const first = SubAgentRun.create('r6', { id: 'root', title: 'root', prompt: 'p' }, {
    store,
    execute: async ctx => {
      if (ctx.task.id === 'root') { await ctx.spawn([{ id: 'one', title: 'one', prompt: '1' }, { id: 'two', title: 'two', prompt: '2', dependsOn: ['one'] }]); return ok('spawned'); }
      if (ctx.task.id === 'one') return ok('one done');
      throw new Error('process died');
    },
  });
  await first.run();
  // Simulate the crash: the saved copy has "two" running.
  const saved = (await store.load('r6'))!;
  const two = saved.tasks.find(t => t.id === 'two')!;
  two.state = 'running'; two.attempts = 1; two.detail = undefined;
  await store.save(saved);
  const ran: string[] = [];
  const { run, interrupted } = await SubAgentRun.resume('r6', { store, execute: async ctx => { ran.push(ctx.task.id); return ok(`${ctx.task.id} ok`); } });
  assert.deepEqual(interrupted, ['two']);
  await run.run();
  assert.deepEqual(ran, ['two'], 'only the interrupted task runs again');
  assert.equal(run.snapshot.tasks.find(t => t.id === 'two')!.state, 'succeeded');
  assert.equal(run.snapshot.tasks.find(t => t.id === 'two')!.attempts, 2);
});

test('every state change is checkpointed before the next step', async () => {
  const store = new MemoryCheckpointStore();
  const run = SubAgentRun.create('r7', { id: 'root', title: 'root', prompt: 'p' }, { store, execute: async () => ok('x') });
  await run.run();
  assert.ok(store.writes.some(w => w.tasks[0]!.state === 'running'), 'a running checkpoint exists');
  assert.equal(store.writes.at(-1)!.tasks[0]!.state, 'succeeded');
});
