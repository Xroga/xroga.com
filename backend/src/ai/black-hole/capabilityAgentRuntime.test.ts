import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runCapabilityAgent, type CapabilityTool } from './agentRuntime.js';

const budget = () => ({ maxSteps: 5, maxToolCalls: 3, deadlineAt: Date.now() + 10_000, maxEstimatedCostUsd: 1 });
const tool: CapabilityTool = {
  id: 'synthetic.echo', requiredAuthorities: ['synthetic:run'], estimateMicroUsd: () => 100,
  validateInput: (v) => typeof v === 'string', execute: async (v) => ({ value: v }),
  validateOutput: (v) => Boolean(v && typeof v === 'object'),
};

test('capability agent executes several model-directed rounds through the bounded runtime', async () => {
  const settlements: number[] = [];
  const result = await runCapabilityAgent({ budget: budget(), tools: [tool], authorities: new Set(['synthetic:run']),
    reserveCost: async () => ({ settle: async (v) => { settlements.push(v); }, release: async () => undefined }),
    turn: async ({ index, observations }) => index === 0
      ? { summary: 'inspect', toolCalls: [{ id: 'one', capabilityId: 'synthetic.echo', input: 'value' }] }
      : { summary: 'complete', final: { observations: observations.length } },
    validateFinal: (v) => Boolean(v && typeof v === 'object'),
  });
  assert.equal(result.status, 'completed');
  assert.equal(result.observations.length, 1);
  assert.deepEqual(settlements, [100]);
});

test('capability agent rejects guessed tools and missing independent authority', async () => {
  const common = { budget: budget(), tools: [tool], reserveCost: async () => ({ settle: async () => undefined, release: async () => undefined }), validateFinal: () => true };
  const guessed = await runCapabilityAgent({ ...common, authorities: new Set(['synthetic:run']), turn: async () => ({ summary: 'guess', toolCalls: [{ id: 'x', capabilityId: 'synthetic.guessed', input: 'x' }] }) });
  assert.equal(guessed.status, 'failed');
  assert.match(guessed.explanation, /not exposed/);
  const unauthorized = await runCapabilityAgent({ ...common, authorities: new Set(), turn: async () => ({ summary: 'try', toolCalls: [{ id: 'x', capabilityId: tool.id, input: 'x' }] }) });
  assert.equal(unauthorized.status, 'failed');
  assert.match(unauthorized.explanation, /requires authority/);
});

test('invalid final output is never reported as completed', async () => {
  const result = await runCapabilityAgent({ budget: budget(), tools: [], authorities: new Set(), reserveCost: async () => ({ settle: async () => undefined, release: async () => undefined }), turn: async () => ({ summary: 'done', final: 'unchecked' }), validateFinal: () => false });
  assert.equal(result.status, 'failed');
  assert.equal(result.final, null);
});

test('a model cannot batch past tool-call or cost limits', async () => {
  const reserveCost = async () => ({ settle: async () => undefined, release: async () => undefined });
  const tooMany = await runCapabilityAgent({ budget: { ...budget(), maxToolCalls: 1 }, tools: [tool], authorities: new Set(['synthetic:run']), reserveCost, turn: async () => ({ summary: 'batch', toolCalls: [{ id: '1', capabilityId: tool.id, input: 'a' }, { id: '2', capabilityId: tool.id, input: 'b' }] }), validateFinal: () => true });
  assert.equal(tooMany.status, 'failed');
  assert.match(tooMany.explanation, /Tool call budget/);
  const expensive = { ...tool, estimateMicroUsd: () => 2_000_000 };
  const tooCostly = await runCapabilityAgent({ budget: budget(), tools: [expensive], authorities: new Set(['synthetic:run']), reserveCost, turn: async () => ({ summary: 'cost', toolCalls: [{ id: '1', capabilityId: tool.id, input: 'a' }] }), validateFinal: () => true });
  assert.equal(tooCostly.status, 'failed');
  assert.match(tooCostly.explanation, /cost would exceed/);
});

const free = async () => ({ settle: async () => undefined, release: async () => undefined });
const gate = () => { let open!: () => void; const wait = new Promise<void>((r) => { open = r; }); return { wait, open }; };

test('independent calls of one reply run together and every result returns under its own id', async () => {
  const a = gate();
  const started: string[] = [];
  const slow: CapabilityTool = { ...tool, id: 'fake.slow', execute: async () => { started.push('slow'); await a.wait; return { v: 'slow' }; } };
  const fast: CapabilityTool = { ...tool, id: 'fake.fast', execute: async () => { started.push('fast'); a.open(); return { v: 'fast' }; } };
  const result = await runCapabilityAgent({ budget: { ...budget(), maxToolCalls: 10 }, tools: [slow, fast], authorities: new Set(['synthetic:run']), reserveCost: free,
    turn: async ({ index }) => index === 0
      ? { summary: 'both', toolCalls: [{ id: 'c1', capabilityId: 'fake.slow', input: 'x' }, { id: 'c2', capabilityId: 'fake.fast', input: 'x' }] }
      : { summary: 'done', final: {} },
    validateFinal: () => true });
  assert.equal(result.status, 'completed'); // would deadlock if the slow call blocked the fast one
  assert.deepEqual(started, ['slow', 'fast']);
  assert.deepEqual(result.observations.map((o) => o.callId), ['c1', 'c2']);
});

test('conflicting calls keep the model order', async () => {
  const log: string[] = [];
  const claims = () => [{ key: 'project/a.ts', mode: 'write' as const }];
  const first: CapabilityTool = { ...tool, id: 'fake.w1', claims, execute: async () => { log.push('w1:start'); await new Promise((r) => setTimeout(r, 20)); log.push('w1:end'); return {}; } };
  const second: CapabilityTool = { ...tool, id: 'fake.w2', claims, execute: async () => { log.push('w2:start'); log.push('w2:end'); return {}; } };
  await runCapabilityAgent({ budget: { ...budget(), maxToolCalls: 10 }, tools: [first, second], authorities: new Set(['synthetic:run']), reserveCost: free,
    turn: async ({ index }) => index === 0
      ? { summary: 'ordered', toolCalls: [{ id: 'c1', capabilityId: 'fake.w1', input: 'x' }, { id: 'c2', capabilityId: 'fake.w2', input: 'x' }] }
      : { summary: 'done', final: {} },
    validateFinal: () => true });
  assert.deepEqual(log, ['w1:start', 'w1:end', 'w2:start', 'w2:end']);
});

test('one failed call neither discards the others nor ends the run, and its reservation is released', async () => {
  const released: string[] = [];
  const settled: string[] = [];
  const boom: CapabilityTool = { ...tool, id: 'fake.boom', execute: async () => { throw new Error('upstream 500'); } };
  const bad: CapabilityTool = { ...tool, id: 'fake.badinput', validateInput: () => false };
  const seen: unknown[] = [];
  const result = await runCapabilityAgent({ budget: { ...budget(), maxToolCalls: 10 }, tools: [tool, boom, bad], authorities: new Set(['synthetic:run']),
    reserveCost: async ({ callId }) => ({ settle: async () => { settled.push(callId); }, release: async () => { released.push(callId); } }),
    turn: async ({ index, observations }) => {
      if (index === 0) return { summary: 'three', toolCalls: [{ id: 'ok', capabilityId: tool.id, input: 'v' }, { id: 'boom', capabilityId: 'fake.boom', input: 'v' }, { id: 'bad', capabilityId: 'fake.badinput', input: 'v' }] };
      seen.push(...observations);
      return { summary: 'done', final: {} };
    }, validateFinal: () => true });
  assert.equal(result.status, 'completed');
  assert.deepEqual(result.observations.map((o) => [o.callId, Boolean(o.error)]), [['ok', false], ['boom', true], ['bad', true]]);
  assert.match(result.observations[1]!.error!, /upstream 500/);
  assert.deepEqual(settled, ['ok']);
  assert.deepEqual(released, ['boom']);
  assert.equal(seen.length, 3);
  assert.equal(result.toolCallsUsed, 3);
});

test('degraded provider health serialises calls instead of a fixed number', async () => {
  let active = 0; let peak = 0;
  const t: CapabilityTool = { ...tool, id: 'fake.t', claims: () => [], execute: async () => { active += 1; peak = Math.max(peak, active); await new Promise((r) => setTimeout(r, 5)); active -= 1; return {}; } };
  const run = (health?: () => { status: string }) => runCapabilityAgent({ budget: { ...budget(), maxToolCalls: 5 }, tools: [t], authorities: new Set(['synthetic:run']), reserveCost: free, concurrencyHealth: health,
    turn: async ({ index }) => index === 0 ? { summary: 'many', toolCalls: [1, 2, 3].map((n) => ({ id: `c${n}`, capabilityId: 't'.length ? 'fake.t' : '', input: 'x' })) } : { summary: 'done', final: {} },
    validateFinal: () => true });
  await run(); assert.equal(peak, 3);
  peak = 0; await run(() => ({ status: 'unavailable' })); assert.equal(peak, 1);
});
