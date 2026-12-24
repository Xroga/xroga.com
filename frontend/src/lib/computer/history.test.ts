import assert from 'node:assert/strict';
import test from 'node:test';
import { journal, plainStep, type Operation } from './history';
import { runTask, type Reply } from './agent';

test('a step is named without the command, the typed text or the address in it', () => {
  assert.equal(plainStep('run', { command: 'curl -H "Authorization: Bearer hunter2" https://x' }), 'Ran a command');
  assert.doesNotMatch(plainStep('type', { text: 'hunter2', window: 'Bank' }), /hunter2|Bank/);
  assert.doesNotMatch(plainStep('open', { target: 'https://x.test/?token=hunter2' }), /hunter2/);
  assert.doesNotMatch(plainStep('endprocess', { name: 'hunter2' }), /hunter2/);
  assert.match(plainStep('write', { path: 'C:\\a\\report.xlsx', text: 'hunter2' }), /report\.xlsx$/);
});

test('steps are sent together, in order, once, and one that did not arrive goes with the next', async () => {
  const got: number[][] = []; let broken = true;
  const log = journal('r', async body => { if (broken) throw new Error('offline'); got.push(body.operations.map(item => item.seq)); }, () => 1_000);
  log.add('tool.write', 'a', 'done', 900); await log.flush();
  broken = false;
  log.add('tool.run', 'b', 'failed', 950); await log.flush(); await log.flush();
  assert.deepEqual(got, [[0, 1]]);
});

test('a task leaves its whole trace: asked, decided, done, answered', async () => {
  const kept: Operation[] = []; let at = 1_000;
  const log = journal('r', async body => { kept.push(...body.operations); }, () => at);
  const replies: Reply[] = [{ tool: 'write', args: { path: '/a.txt', text: 'x' } }, { tool: 'run', args: { command: 'secret' } }, { done: 'ok', status: 'partial' }];
  await runTask({
    step: async () => { at += 7; return replies.shift()!; }, tool: async name => { at += 3; return name === 'run' ? { ok: false, error: 'no' } : { ok: true }; },
    approve: async () => true, onStep: () => undefined, pause: async () => undefined, now: () => at,
    trace: (name, what, state, from) => log.add(name, what, state, from),
  }, new AbortController().signal);
  await log.flush();
  assert.deepEqual(kept.map(item => [item.name, item.state]), [['agent.first_decision', 'done'], ['tool.write', 'done'], ['agent.decision', 'done'], ['tool.run', 'failed'], ['agent.decision', 'done']]);
  assert.equal(kept[0]!.ms, 7); assert.ok(kept[1]!.ms >= 3);
  assert.doesNotMatch(JSON.stringify(kept), /secret/);
});
