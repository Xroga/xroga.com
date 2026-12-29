import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { ScriptedModel, resolveProfile } from '@src/llm';
import { activeBranch, appendEntry, createConversation } from '@src/store/conversations';
import { closeDb } from '@src/store/db';
import { AgentLoop } from '../loop';
import { toolsForRun } from '../tools';
import { FakeHost, FakeLayer } from '../testing/fake-layer';

afterEach(async () => {
  await closeDb();
  globalThis.indexedDB = new IDBFactory();
});

async function results(action: 'click' | 'drag') {
  const c = await createConversation({ mode: 'auto' });
  await appendEntry(c.id, { type: 'message', message: { role: 'user', parts: [{ type: 'text', text: 'Work on the canvas' }] } });
  const step = (i: number) => ({ toolCalls: [{ name: 'canvas', id: `c${i}`, input: { action, px: [10 + i * 40, 24], ...(action === 'drag' ? { toPx: [30 + i * 40, 60] } : {}), intent: `step ${i}` } }] });
  const loop = new AgentLoop({
    conversationId: c.id, runId: 'r1',
    model: { ref: { providerId: 'p', model: 'm' }, chat: new ScriptedModel([step(1), step(2), step(3), step(4), { toolCalls: [{ name: 'done', id: 'd', input: { outcome: 'success', summary: 'Done.' } }] }]).chat(), profile: resolveProfile({ kind: 'openai-compatible', modelName: 'm' }), reasoning: 'none' },
    system: 'sys', tools: toolsForRun({ disabled: [], vision: false, pointAt: true }), layer: new FakeLayer(), host: new FakeHost(),
    signal: new AbortController().signal, emit: () => undefined, turnCap: 100,
  });
  await loop.run();
  const texts: string[] = [];
  for (const e of await activeBranch(c.id)) if (e.type === 'message' && e.message.role === 'tool') for (const p of e.message.parts) if (p.type === 'tool-result') texts.push(p.text);
  const all = texts.join('\n');
  expect(all).not.toContain('canvas is not available');
  return all;
}

describe('single pointer steps on a canvas', () => {
  it('does not send back the fourth click of someone working through menus', async () => {
    expect(await results('click')).not.toContain('single pointer steps in a row');
  });
  it('still sends a drawing back to do its drags in one batch', async () => {
    expect(await results('drag')).toContain('single pointer steps in a row');
  });
});
