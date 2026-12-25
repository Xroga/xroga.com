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

test('a repeated result is pointed out to the model, clock times aside, and no counter ends the task', async () => {
  let n = 0;
  let last = '';
  const h = harness(() => n < 30 ? { tool: 'list', args: { path: '~' } } : { done: 'finished', status: 'complete' },
    () => ({ ok: true, result: { at: `12:00:${String(n++ % 60).padStart(2, '0')}`, files: [] } }));
  h.deps.step = async turns => { last = turns.at(-1)?.result ?? ''; return n < 30 ? { tool: 'list', args: { path: '~' } } : { done: 'finished', status: 'complete' }; };
  assert.match((await runTask(h.deps, new AbortController().signal))!, /finished/);
  assert.match(last, /completely different method/);
});

test('Stop ends the command this task left running', async () => {
  const stop = new AbortController();
  const h = harness(
    n => n === 0 ? { tool: 'run', args: { command: 'x' } } : { tool: 'output', args: { id: 3 } },
    name => { if (name === 'output') stop.abort(new Error('stopped')); return running; });
  await assert.rejects(runTask(h.deps, stop.signal));
  assert.ok(h.calls.tools.includes('kill'));
});

test('the connection is never asked to hold a request open', async () => {
  const sent: Array<Record<string, unknown>> = [];
  const h = harness(n => n === 0 ? { tool: 'run', args: { command: 'x', waitMs: 25000 } } : { done: 'ok', status: 'complete' }, () => running);
  let calls = 0;
  h.deps.tool = async (name, args) => { sent.push(args); return ++calls < 4 ? running : { ok: true, result: { id: 3, running: false, exitCode: 0, output: 'done' } }; };
  await runTask(h.deps, new AbortController().signal);
  assert.ok(sent.every(args => Number(args.waitMs ?? 0) <= 500));
  assert.equal(h.calls.model, 2);
});

test('a task cut off by a closed page carries on from its saved steps', async () => {
  let seen: string[] = [];
  const h = harness(() => ({ done: 'ok', status: 'complete' }), () => running);
  h.deps.resume = [{ tool: 'list', args: { path: 'a' }, result: '[]' }];
  h.deps.step = async turns => { seen = turns.map(turn => turn.tool); return { done: 'ok', status: 'complete' }; };
  await runTask(h.deps, new AbortController().signal);
  assert.deepEqual(seen, ['list', 'info']);
});

test('a step is written down before it runs, so a page closed in the middle knows it may have happened', async () => {
  const kept: string[] = [];
  let during = '';
  const h = harness(n => n === 0 ? { tool: 'write', args: { path: 'a.txt' } } : { done: 'ok', status: 'complete' }, () => running);
  h.deps.keep = turns => { kept.push(turns.at(-1)!.result); };
  h.deps.tool = async () => { during = kept.at(-1) ?? ''; return { ok: true, result: {} }; };
  await runTask(h.deps, new AbortController().signal);
  assert.match(during, /never confirmed.*a\.txt/);
});
