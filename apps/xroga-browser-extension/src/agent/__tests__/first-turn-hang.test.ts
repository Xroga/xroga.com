import 'fake-indexeddb/auto';
import { afterEach, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { ScriptedModel, resolveProfile } from '@src/llm';
import { appendEntry, createConversation } from '@src/store/conversations';
import { closeDb } from '@src/store/db';
import { noteFirstWait } from '../first-waits';
import { AgentLoop } from '../loop';
import { toolsForRun } from '../tools';
import { FakeHost, FakeLayer } from '../testing/fake-layer';

afterEach(async () => {
  vi.restoreAllMocks();
  await closeDb();
  globalThis.indexedDB = new IDBFactory();
});

/** The first request of a task never answers; the real waits are shortened a thousandfold and written down. */
async function run(modelName: string) {
  const real = globalThis.setTimeout;
  const waits: number[] = [];
  vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms = 0, ...rest: unknown[]) => {
    if (ms >= 20_000) waits.push(ms);
    return real(fn, ms >= 20_000 ? ms / 1_000 : ms, ...(rest as []));
  }) as typeof setTimeout);
  const c = await createConversation({ mode: 'ask' });
  await appendEntry(c.id, { type: 'message', message: { role: 'user', parts: [{ type: 'text', text: 'Say hello.' }] } });
  const scripted = new ScriptedModel((_call, index) => (index === 0 ? { delayMs: 10_000 } : { text: 'Hello.' }));
  const loop = new AgentLoop({
    conversationId: c.id, runId: 'r',
    model: { ref: { providerId: 'p', model: modelName }, chat: scripted.chat({ modelName }), profile: resolveProfile({ kind: 'openai-compatible', modelName: 'deepseek-v4.1-flash' }), reasoning: 'none' },
    system: 'sys', tools: toolsForRun({ disabled: [], vision: false }), layer: new FakeLayer({}), host: new FakeHost(), signal: new AbortController().signal, emit: () => undefined, turnCap: 4,
  });
  const end = await loop.run();
  return { end, waits, calls: scripted.calls.map(x => JSON.stringify(x.prompt)) };
}

it('a first turn that hangs is asked again after the wait that is usual for this model, learned from earlier tasks', async () => {
  for (const ms of [3_000, 4_000, 5_000]) noteFirstWait('openai-compatible known', ms);
  const known = await run('known');
  expect(known.waits[0]).toBe(25_000);
  expect(known.waits.slice(0, 2)).toEqual([25_000, 25_000]);
  expect(known.calls.filter(prompt => prompt === known.calls[0])).toHaveLength(2);
  expect(known.end.status).toBe('done');
});

it('a model nothing is known about is given its full time', async () => {
  const unknown = await run('unknown');
  expect(unknown.waits[0]).toBe(90_000);
  expect(unknown.end.status).toBe('done');
});
