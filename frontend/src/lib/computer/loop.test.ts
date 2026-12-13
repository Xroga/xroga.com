import assert from 'node:assert/strict';
import test from 'node:test';
import { runTask, type AgentDeps, type Reply, type ToolAnswer } from './agent';

const harness = (step: (n: number) => Reply, tool: (name: string, clock: { at: number }) => ToolAnswer) => {
  const clock = { at: 0 };
  const calls = { model: 0, tools: [] as string[] };
  const deps: AgentDeps = {
    step: async () => step(calls.model++),
    tool: async name => { calls.tools.push(name); return tool(name, clock); },
    approve: async () => true,
    onStep: () => undefined,
    pause: async ms => { clock.at += ms; },
    now: () => clock.at,
  };
  return { deps, calls, clock };
};
const running: ToolAnswer = { ok: true, result: { id: 3, running: true, output: '=== Temp cleanup ===' } };

test('the recorded case: a command running for 50 minutes costs a few model calls, not one every 30 seconds', async () => {
  let done = false;
  const h = harness(
    n => done ? { done: 'finished', status: 'complete' } : n === 0 ? { tool: 'run', args: { command: 'scan' } } : { tool: 'output', args: { id: 3 } },
    (name, clock) => {
      if (name === 'run') return running;
      clock.at += 25_000;
      if (clock.at < 50 * 60_000) return running;
      done = true;
      return { ok: true, result: { id: 3, running: false, exitCode: 0, output: 'done' } };
    });
  await runTask(h.deps, new AbortController().signal);
  assert.ok(h.calls.model <= 12, `model asked ${h.calls.model} times`);
  assert.ok(h.calls.tools.filter(t => t === 'output').length > 50);
});

test('a command that stops on a question is shown to the model at once', async () => {
  const h = harness(
    n => n === 0 ? { tool: 'run', args: { command: 'x' } } : n === 1 ? { tool: 'output', args: { id: 3 } } : { done: 'asked', status: 'question' },
    () => ({ ok: true, result: { id: 3, running: true, output: 'Do you want to continue? [y/N]' } }));
  await runTask(h.deps, new AbortController().signal);
  assert.deepEqual(h.calls.tools, ['run', 'output']);
});

test('a call that keeps giving the same result ends the task instead of going round for ever', async () => {
  const h = harness(() => ({ tool: 'list', args: { path: '~' } }), () => ({ ok: true, result: { files: [] } }));
  const answer = await runTask(h.deps, new AbortController().signal);
  assert.equal(h.calls.model, 10);
  assert.match(answer!, /kept giving the same result/);
});

test('A-B-A-B is caught the same way', async () => {
  const h = harness(n => ({ tool: n % 2 ? 'list' : 'info', args: {} }), name => ({ ok: true, result: name }));
  const answer = await runTask(h.deps, new AbortController().signal);
  assert.ok(h.calls.model <= 20);
  assert.match(answer!, /kept giving the same result/);
});

test('Stop ends the command this task left running', async () => {
  const stop = new AbortController();
  const h = harness(
    n => n === 0 ? { tool: 'run', args: { command: 'x' } } : { tool: 'output', args: { id: 3 } },
    name => { if (name === 'output') stop.abort(new Error('stopped')); return running; });
  await assert.rejects(runTask(h.deps, stop.signal));
  assert.ok(h.calls.tools.includes('kill'));
});

test('a result that differs only by its clock time is still the same result', async () => {
  let n = 0;
  const h = harness(() => ({ tool: 'list', args: { path: '~' } }), () => ({ ok: true, result: { at: `12:00:${String(n++ % 60).padStart(2, '0')}`, files: [] } }));
  await runTask(h.deps, new AbortController().signal);
  assert.equal(h.calls.model, 10);
});
