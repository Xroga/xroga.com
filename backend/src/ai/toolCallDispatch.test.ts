import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ToolResourceLock, adaptiveToolConcurrency, projectClaimKey, softwareToolClaims } from './toolCallDispatch.js';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Launches every call at once, like the SDK does for one reply, and settles each by its own id. */
async function launch(
  lock: ToolResourceLock,
  calls: { id: string; tool: string; input: unknown; work: () => Promise<unknown> }[],
  signal?: AbortSignal,
) {
  const settled = await Promise.allSettled(calls.map((c) => lock.run(softwareToolClaims(c.tool, c.input), c.work, signal)));
  return calls.map((c, i) => ({ id: c.id, result: settled[i]! }));
}

test('independent read-only calls run concurrently', async () => {
  const lock = new ToolResourceLock();
  let active = 0, peak = 0;
  const work = (value: string) => async () => { active += 1; peak = Math.max(peak, active); await sleep(40); active -= 1; return value; };
  const started = Date.now();
  const out = await launch(lock, [
    { id: 'c1', tool: 'project_read_files', input: { paths: ['a.ts'] }, work: work('a') },
    { id: 'c2', tool: 'project_read_files', input: { paths: ['b.ts'] }, work: work('b') },
    { id: 'c3', tool: 'project_search', input: { query: 'x' }, work: work('s') },
    { id: 'c4', tool: 'git_diff', input: {}, work: work('d') },
  ]);
  assert.equal(peak, 4);
  assert.ok(Date.now() - started < 120, 'four 40ms reads finish in roughly one slot, not four');
  assert.deepEqual(out.map((o) => (o.result.status === 'fulfilled' ? o.result.value : null)), ['a', 'b', 's', 'd']);
});

test('writes to different files run together; same file stays in the model order', async () => {
  const lock = new ToolResourceLock();
  const log: string[] = [];
  let active = 0, peak = 0;
  const step = (name: string) => async () => { log.push(`start ${name}`); active += 1; peak = Math.max(peak, active); await sleep(20); active -= 1; log.push(`end ${name}`); return name; };
  await launch(lock, [
    { id: 'w1', tool: 'project_write_file', input: { path: 'src/a.ts', content: '1' }, work: step('w1') },
    { id: 'w2', tool: 'project_write_file', input: { path: 'src/b.ts', content: '2' }, work: step('w2') },
    { id: 'w3', tool: 'project_write_file', input: { path: './SRC\\a.ts', content: '3' }, work: step('w3') },
    { id: 'r1', tool: 'project_read_files', input: { paths: ['src/a.ts'] }, work: step('r1') },
  ]);
  assert.ok(log.indexOf('start w1') < log.indexOf('start w2') && log.indexOf('start w2') < log.indexOf('end w1'), 'w1 and w2 overlap');
  assert.ok(log.indexOf('end w1') < log.indexOf('start w3'), 'w3 (same file, other spelling) waits for w1');
  assert.ok(log.indexOf('end w3') < log.indexOf('start r1'), 'a read after a write of the same file waits for it');
  assert.equal(peak, 2);
});

test('a whole-tree read waits for an earlier write; commands and unknown tools are exclusive', async () => {
  const lock = new ToolResourceLock();
  const log: string[] = [];
  const step = (name: string) => async () => { log.push(`start ${name}`); await sleep(15); log.push(`end ${name}`); return name; };
  await launch(lock, [
    { id: '1', tool: 'project_write_file', input: { path: 'a.ts', content: '' }, work: step('write') },
    { id: '2', tool: 'project_list_files', input: {}, work: step('list') },
    { id: '3', tool: 'run_command', input: { command: 'npm test' }, work: step('cmd') },
    { id: '4', tool: 'some_new_tool', input: {}, work: step('new') },
    { id: '5', tool: 'project_read_files', input: { paths: ['a.ts'] }, work: step('read') },
  ]);
  assert.deepEqual(log, ['start write', 'end write', 'start list', 'end list', 'start cmd', 'end cmd', 'start new', 'end new', 'start read', 'end read']);
});

test('rename claims both paths and a path escaping the root claims the whole project', () => {
  assert.deepEqual(softwareToolClaims('project_rename_file', { fromPath: 'a.ts', toPath: 'b/c.ts' }).map((c) => c.key), ['project/a.ts', 'project/b/c.ts']);
  assert.equal(projectClaimKey('../../etc/passwd'), 'project');
  assert.equal(projectClaimKey('src/../x.ts'), 'project/x.ts');
});

test('every call keeps its own id and result; one failure keeps the others', async () => {
  const lock = new ToolResourceLock();
  const out = await launch(lock, [
    { id: 'call_a', tool: 'project_read_files', input: { paths: ['a'] }, work: async () => { await sleep(10); return 'A'; } },
    { id: 'call_b', tool: 'project_read_files', input: { paths: ['b'] }, work: async () => { await sleep(5); throw new Error('boom'); } },
    { id: 'call_c', tool: 'project_write_file', input: { path: 'b', content: '' }, work: async () => 'C' },
    { id: 'call_d', tool: 'project_search', input: { query: 'q' }, work: async () => 'D' },
  ]);
  assert.deepEqual(out.map((o) => o.id), ['call_a', 'call_b', 'call_c', 'call_d']);
  assert.equal(out[0]!.result.status, 'fulfilled');
  assert.equal(out[1]!.result.status, 'rejected');
  assert.equal((out[2]!.result as PromiseFulfilledResult<string>).value, 'C'); // still ran after the failed read of the same file
  assert.equal((out[3]!.result as PromiseFulfilledResult<string>).value, 'D');
});

test('a synchronous throw releases the lock and does not block later calls', async () => {
  const lock = new ToolResourceLock();
  const out = await launch(lock, [
    { id: '1', tool: 'project_write_file', input: { path: 'a', content: '' }, work: () => { throw new Error('sync'); } },
    { id: '2', tool: 'project_write_file', input: { path: 'a', content: '' }, work: async () => 'ok' },
  ]);
  assert.equal(out[0]!.result.status, 'rejected');
  assert.equal((out[1]!.result as PromiseFulfilledResult<string>).value, 'ok');
});

test('abort rejects calls still waiting, leaves running work to its own signal, and later calls proceed', async () => {
  const lock = new ToolResourceLock();
  const controller = new AbortController();
  let secondStarted = false;
  const first = lock.run(softwareToolClaims('project_write_file', { path: 'a', content: '' }), async () => { await sleep(30); return 'first'; }, controller.signal);
  const second = lock.run(softwareToolClaims('project_write_file', { path: 'a', content: '' }), async () => { secondStarted = true; return 'second'; }, controller.signal);
  controller.abort(new Error('cancelled by caller'));
  await assert.rejects(second, /cancelled by caller/);
  assert.equal(await first, 'first');
  assert.equal(secondStarted, false);
  await assert.rejects(lock.run([], async () => 'late', controller.signal), /cancelled by caller/);
  assert.equal(await lock.run(softwareToolClaims('project_write_file', { path: 'a', content: '' }), async () => 'next'), 'next');
});

test('concurrency follows live signals, not a constant', async () => {
  assert.equal(adaptiveToolConcurrency(undefined, { active: 3, waiting: 20 }), Number.POSITIVE_INFINITY);
  assert.equal(adaptiveToolConcurrency({ status: 'healthy', recentFailureRate: 0 }, { active: 3, waiting: 20 }), Number.POSITIVE_INFINITY);
  assert.equal(adaptiveToolConcurrency({ status: 'circuit_open' }, { active: 1, waiting: 9 }), 1);
  assert.equal(adaptiveToolConcurrency({ status: 'degraded' }, { active: 4, waiting: 12 }), 8);

  let health = { status: 'healthy' } as { status: string };
  const lock = new ToolResourceLock((load) => adaptiveToolConcurrency(health, load));
  let active = 0, peak = 0;
  const read = (n: number) => lock.run(softwareToolClaims('project_read_files', { paths: [`f${n}`] }), async () => { active += 1; peak = Math.max(peak, active); await sleep(10); active -= 1; return n; });
  await Promise.all([1, 2, 3, 4, 5, 6].map(read));
  assert.equal(peak, 6, 'healthy provider: no cap at all');
  health = { status: 'circuit_open' }; peak = 0;
  await Promise.all([1, 2, 3, 4, 5, 6].map(read));
  assert.equal(peak, 1, 'open circuit: one at a time');
});
