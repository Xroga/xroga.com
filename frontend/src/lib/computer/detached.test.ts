import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runDetached, type DetachedJob } from './detached';
import type { Reply, Turn } from './agent';

const memory = (job: DetachedJob) => {
  let saved = structuredClone(job);
  return { load: () => structuredClone(saved), save: (next: DetachedJob) => { saved = structuredClone(next); } };
};
const job = (turns: Turn[] = []): DetachedJob => ({ runId: 'r1', request: 'move the files', turns, state: 'running' });
const replies = (...list: Reply[]) => async () => list.shift()!;
const here = (...names: string[]) => async (name: string) => { names.push(name); return { ok: true, result: { done: true } }; };

test('a task runs to its answer with no page, and the answer is on record', async () => {
  const store = memory(job()), ran: string[] = [];
  const end = await runDetached({ store, step: replies({ tool: 'list', args: { path: 'a' } }, { done: 'Listed.' }), tool: here(...ran) }, new AbortController().signal);
  assert.equal(end.state, 'done');
  assert.match(end.answer!, /Listed\./);
  assert.equal(store.load().state, 'done');
});

test('finished steps survive the process ending and are not carried out again', async () => {
  const store = memory(job()), ran: string[] = [];
  const tool = async (name: string, args: Record<string, unknown>) => { ran.push(`${name}:${args.path}`); return { ok: true, result: {} }; };
  let asked = 0;
  await runDetached({ store, tool, step: async () => {
    if (asked++ === 0) return { tool: 'list', args: { path: 'a' } };
    throw Object.assign(new Error('the process is going down'), { status: 400 });
  } }, new AbortController().signal);
  let told: Turn[] = [];
  const end = await runDetached({ store, tool, step: async turns => { told = turns; return { done: 'ok' }; } }, new AbortController().signal);
  assert.deepEqual(ran, ['list:a']);
  assert.ok(told.some(turn => turn.tool === 'list'));
  assert.equal(end.state, 'done');
});

test('a step that needs the person waits for them; it is never allowed by itself', async () => {
  const calls: boolean[] = [];
  const store = memory(job());
  const end = await runDetached({ store, step: replies({ tool: 'delete', args: { path: 'a' } }, { done: 'x' }),
    tool: async (_name, _args, approved) => { calls.push(approved); return { ok: false, needsApproval: true }; } }, new AbortController().signal);
  assert.equal(end.state, 'needs_approval');
  assert.deepEqual(calls, [false]);
});

test('work that only the Workspace page can do waits for the page', async () => {
  const ran: string[] = [];
  const end = await runDetached({ store: memory(job()), step: replies({ tool: 'browser', args: { task: 'x' } }, { done: 'x' }), tool: here(...ran) }, new AbortController().signal);
  assert.equal(end.state, 'needs_workspace');
  assert.deepEqual(ran, []);
});

test('an ended sign-in and a Stop are said as what they are', async () => {
  const signedOut = await runDetached({ store: memory(job()), step: async () => { throw Object.assign(new Error('no'), { status: 401 }); }, tool: here() }, new AbortController().signal);
  assert.equal(signedOut.state, 'signed_out');
  const stop = new AbortController();
  const stopped = await runDetached({ store: memory(job()), step: async () => { stop.abort(); return { tool: 'list', args: {} }; }, tool: here() }, stop.signal);
  assert.equal(stopped.state, 'stopped');
});
