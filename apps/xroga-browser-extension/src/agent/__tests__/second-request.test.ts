import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { ScriptedModel, resolveProfile } from '@src/llm';
import { appendEntry, createConversation } from '@src/store/conversations';
import { closeDb } from '@src/store/db';
import { AgentLoop, besideAfter } from '../loop';
import { sideTurn, XROGA_MODEL_URL } from '../side-turn';
import { countFrom } from '../task-judge';
import { toolsForRun } from '../tools';
import { FakeHost, FakeLayer } from '../testing/fake-layer';

afterEach(async () => {
  vi.restoreAllMocks();
  await closeDb();
  globalThis.indexedDB = new IDBFactory();
});

async function run(script: (index: number) => unknown) {
  const real = globalThis.setTimeout;
  vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms = 0, ...rest: unknown[]) => real(fn, ms === 15_000 ? 30 : ms, ...(rest as []))) as typeof setTimeout);
  const c = await createConversation({ mode: 'ask' });
  await appendEntry(c.id, { type: 'message', message: { role: 'user', parts: [{ type: 'text', text: 'Say hello.' }] } });
  const modelName = `m${Math.random()}`;
  const scripted = new ScriptedModel((_call, index) => script(index) as never);
  const said: string[] = [];
  const loop = new AgentLoop({
    conversationId: c.id, runId: 'r',
    model: { ref: { providerId: 'p', model: modelName }, chat: scripted.chat({ modelName }), profile: resolveProfile({ kind: 'openai-compatible', modelName: 'deepseek-v4.1-flash' }), reasoning: 'none' } as never,
    system: 'sys', tools: toolsForRun({ disabled: [], vision: false }), layer: new FakeLayer({}), host: new FakeHost(), signal: new AbortController().signal,
    emit: (e: { type: string; text?: string }) => { if (e.type === 'message_update') said.push(e.text ?? ''); }, turnCap: 5,
  } as never);
  const began = Date.now();
  const end = await loop.run();
  return { end, said, ms: Date.now() - began, calls: scripted.calls.filter(x => JSON.stringify(x.prompt) === JSON.stringify(scripted.calls[0]!.prompt)).length };
}

describe('a silent model call', () => {
  it('has the same request sent beside it, and the first answer is used at once', async () => {
    const r = await run(i => (i === 0 ? new Promise(done => setTimeout(() => done({ text: 'Late.' }), 8_000)) : { text: 'Hello.' }));
    expect(r.end.status).toBe('done');
    expect(r.calls).toBe(2);
    expect(r.said.at(-1)).toBe('Hello.');
    expect(r.said.join()).not.toContain('Late');
    expect(r.ms).toBeLessThan(5_000);
  });

  it('is not asked twice when it answers in its usual time', async () => {
    const r = await run(() => ({ text: 'Hello.' }));
    expect(r.calls).toBe(1);
  });

  it('is asked again after twice the usual wait, never beside a model on this machine', () => {
    expect(besideAfter([])).toBe(15_000);
    expect(besideAfter([5_000, 5_000, 6_000])).toBe(10_000);
    expect(besideAfter([1_000, 1_000, 1_000])).toBe(8_000);
    expect(besideAfter([20_000, 20_000, 20_000])).toBe(40_000);
    expect(besideAfter([5_000, 5_000, 6_000], 'http://localhost:11434/v1')).toBeUndefined();
    expect(besideAfter([], 'http://192.168.1.4:1234')).toBeUndefined();
    // Signed in, the server asks the model again itself and takes one request at a time.
    expect(besideAfter([5_000, 5_000, 6_000], XROGA_MODEL_URL)).toBeUndefined();
  });
});

it('a side question that is not answered is asked again beside the first', async () => {
  let asked = 0;
  const scripted = new ScriptedModel((() => (++asked === 1 ? new Promise(() => undefined) : { text: 'COMPLETE' })) as never);
  const began = Date.now();
  const reply = await sideTurn({ chat: scripted.chat({ modelName: 'm' }), system: 's', messages: [{ role: 'user', content: 'done?' }], maxOutputTokens: 100 } as never, { besideMs: 40 });
  expect(reply.text).toBe('COMPLETE');
  expect(asked).toBe(2);
  expect(Date.now() - began).toBeLessThan(3_000);
});

it('the count of items is read from its own line, not from a number of days', () => {
  expect(countFrom('7 = days\nCOUNT: 0')).toBe(0);
  expect(countFrom('1,000 = clients\n6 = days\n\nCOUNT: 1,000')).toBe(1000);
  expect(countFrom('**COUNT:** 25')).toBe(25);
  expect(countFrom('I cannot tell')).toBeNull();
});
