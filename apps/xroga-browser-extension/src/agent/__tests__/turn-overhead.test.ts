import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { ScriptedModel, resolveProfile } from '@src/llm';
import { appendEntry, createConversation } from '@src/store/conversations';
import { closeDb } from '@src/store/db';
import { AgentLoop } from '../loop';
import { toolsForRun } from '../tools';
import { FakeHost, FakeLayer, ok } from '../testing/fake-layer';

afterEach(async () => { await closeDb(); globalThis.indexedDB = new IDBFactory(); });

// With a model and a page that answer instantly, what is left is the extension's own time per turn. If this grows, the extension (not the model) has become slow.
describe('extension time per turn', () => {
  it('twenty read turns plus done cost the extension cost the extension little each (the bound is loose: the whole suite runs in parallel)', async () => {
    const c = await createConversation({ mode: 'ask' });
    await appendEntry(c.id, { type: 'message', message: { role: 'user', parts: [{ type: 'text', text: 'Read the page and tell me what it says' }] } });
    const layer = new FakeLayer({ snapshot: () => ({ ok: true, text: 'heading "Hello"', page: { tabId: 1, url: 'https://a.example.test/', title: 't', rev: 1 } as never }), wait: () => ok('wait · met') });
    layer.tabsData = { tabs: [{ tabId: 1, url: 'https://a.example.test/', title: 't', active: true }], activeTabId: 1 } as never;
    const steps = Array.from({ length: 20 }, (_, i) => ({ toolCalls: [{ name: 'wait', id: `w${i}`, input: { text: `Hello ${i}` } }] }));
    const scripted = new ScriptedModel([...steps, { toolCalls: [{ name: 'done', id: 'd', input: { outcome: 'success', summary: 'Hello' } }] }]);
    const loop = new AgentLoop({
      conversationId: c.id, runId: 'r',
      model: { ref: { providerId: 'p', model: 'm' }, chat: scripted.chat(), profile: resolveProfile({ kind: 'openai-compatible', modelName: 'm' }), reasoning: 'none' },
      system: 's', tools: toolsForRun({ vision: false, pointAt: false }), layer, host: new FakeHost(),
      signal: new AbortController().signal, emit: () => {}, turnCap: 40,
    });
    const t0 = performance.now();
    await loop.run();
    const perTurn = (performance.now() - t0) / 21;
    console.log(`extension overhead per turn: ${perTurn.toFixed(1)} ms`);
    expect(perTurn).toBeLessThan(400);
  });
});

describe('serial lookups are noticed', () => {
  it('three single reads in a row bring one note about doing them together', async () => {
    const c = await createConversation({ mode: 'ask' });
    await appendEntry(c.id, { type: 'message', message: { role: 'user', parts: [{ type: 'text', text: 'Read the page and tell me what it says' }] } });
    const layer = new FakeLayer({ snapshot: () => ({ ok: true, text: 'heading "Hello"', page: { tabId: 1, url: 'https://a.example.test/', title: 't', rev: 1 } as never }), wait: () => ok('wait · met') });
    layer.tabsData = { tabs: [{ tabId: 1, url: 'https://a.example.test/', title: 't', active: true }], activeTabId: 1 } as never;
    const steps = Array.from({ length: 5 }, (_, i) => ({ toolCalls: [{ name: 'snapshot', id: `s${i}`, input: {} }] }));
    const scripted = new ScriptedModel([...steps, { toolCalls: [{ name: 'done', id: 'd', input: { outcome: 'success', summary: 'Hello' } }] }]);
    const loop = new AgentLoop({
      conversationId: c.id, runId: 'r2',
      model: { ref: { providerId: 'p', model: 'm' }, chat: scripted.chat(), profile: resolveProfile({ kind: 'openai-compatible', modelName: 'm' }), reasoning: 'none' },
      system: 's', tools: toolsForRun({ vision: false, pointAt: false }), layer, host: new FakeHost(),
      signal: new AbortController().signal, emit: () => {}, turnCap: 20,
    });
    await loop.run();
    const seen = JSON.stringify(scripted.calls.map(call => call.prompt));
    expect(seen).toContain('Three turns in a row each made one lookup');
  });
});
