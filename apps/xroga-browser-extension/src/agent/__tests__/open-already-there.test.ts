import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { ScriptedModel, resolveProfile } from '@src/llm';
import { appendEntry, createConversation } from '@src/store/conversations';
import { closeDb } from '@src/store/db';
import { AgentLoop } from '../loop';
import { agentSystemPrompt } from '../prompt';
import { toolsForRun } from '../tools';
import { FakeHost, FakeLayer, ok } from '../testing/fake-layer';

afterEach(async () => {
  await closeDb();
  globalThis.indexedDB = new IDBFactory();
});

async function run(text: string, activeUrl: string, modelCalls: { n: number }, navigated: string[]) {
  const c = await createConversation({ mode: 'ask' });
  await appendEntry(c.id, { type: 'message', message: { role: 'user', parts: [{ type: 'text', text }] } });
  const layer = new FakeLayer({
    navigate: input => {
      navigated.push(String((input as { url?: string }).url));
      return ok('navigate · loaded', { page: { tabId: 1, rev: 2, url: String((input as { url?: string }).url), title: 'T' } as never });
    },
  });
  layer.tabsData = { tabs: [{ tabId: 1, url: activeUrl, title: 'T', active: true }], activeTabId: 1 } as never;
  const scripted = new ScriptedModel(() => {
    modelCalls.n++;
    return { toolCalls: [{ name: 'done', input: { outcome: 'success', summary: 'x' }, id: 'd' }], usage: { input: 10, output: 5 } };
  });
  const loop = new AgentLoop({
    conversationId: c.id,
    runId: 'r',
    model: { ref: { providerId: 'p', model: 'm' }, chat: scripted.chat(), profile: resolveProfile({ kind: 'ollama', modelName: 'x' }), reasoning: 'none' },
    system: agentSystemPrompt({ tools: ['navigate', 'done'] }),
    tools: toolsForRun({ disabled: [], vision: false }),
    layer,
    host: new FakeHost(),
    signal: new AbortController().signal,
    emit: () => undefined,
    turnCap: 10,
    mode: () => 'auto',
    timeZone: 'UTC',
  });
  return loop.run();
}

describe('opening a page the tab already shows', () => {
  it('answers from the tab address: no navigation and no model turn', async () => {
    const calls = { n: 0 };
    const navigated: string[] = [];
    const end = await run('open https://example.com/docs', 'https://www.example.com/docs/', calls, navigated);
    expect(end.status).toBe('done');
    expect(end.outcome).toBe('success');
    expect(calls.n).toBe(0);
    expect(navigated).toEqual([]);
  });

  it('navigates when the tab shows another page of the same site', async () => {
    const calls = { n: 0 };
    const navigated: string[] = [];
    await run('open https://example.com/docs', 'https://example.com/', calls, navigated);
    expect(navigated).toEqual(['https://example.com/docs']);
  });
});
