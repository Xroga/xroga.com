import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { ScriptedModel, resolveProfile } from '@src/llm';
import { appendEntry, createConversation } from '@src/store/conversations';
import { closeDb } from '@src/store/db';
import { AgentLoop } from '../loop';
import { toolsForRun } from '../tools';
import { FakeHost, FakeLayer } from '../testing/fake-layer';

afterEach(async () => {
  await closeDb();
  globalThis.indexedDB = new IDBFactory();
});

async function run(calls: Array<{ name: string; input: Record<string, unknown>; id: string }>) {
  const c = await createConversation({ mode: 'ask' });
  await appendEntry(c.id, { type: 'message', message: { role: 'user', parts: [{ type: 'text', text: 'Draw a red circle.' }] } });
  const layer = new FakeLayer({
    screenshot: () => ({ ok: true, text: 'screenshot · tab 1', data: { base64: 'iVBORw==', mimeType: 'image/png' } }),
    snapshot: () => ({ ok: true, text: 'heading "Pricing"' }),
  });
  const scripted = new ScriptedModel([...calls.map(x => ({ toolCalls: [x] })), { text: 'done.' }]);
  const loop = new AgentLoop({
    conversationId: c.id, runId: 'r',
    model: { ref: { providerId: 'p', model: 'm' }, chat: scripted.chat(), profile: resolveProfile({ kind: 'openai-compatible', modelName: 'm', overrides: { vision: true } }), reasoning: 'none' },
    system: 'sys', tools: toolsForRun({ disabled: [], vision: true }), layer, host: new FakeHost(), signal: new AbortController().signal, emit: () => undefined, turnCap: 6,
    canvasRules: 'RULE-ONE: aim with the cursor.',
  });
  await loop.run();
  return scripted.calls.map(call => JSON.stringify(call.prompt));
}

describe('canvas rules delivery', () => {
  it('arrive once, with the first marked screenshot, and not in the request before it', async () => {
    const prompts = await run([{ name: 'screenshot', input: { marks: true }, id: 'a' }, { name: 'screenshot', input: { marks: true }, id: 'b' }]);
    expect(prompts[0]).not.toContain('RULE-ONE');
    expect(prompts[1]).toContain('RULE-ONE');
    expect((prompts[2]!.match(/RULE-ONE/g) ?? []).length).toBe(1);
  });
  it('are not sent to a run that never meets a painted page', async () => {
    const prompts = await run([{ name: 'snapshot', input: {}, id: 'a' }]);
    expect(prompts.join('')).not.toContain('RULE-ONE');
  });
});
