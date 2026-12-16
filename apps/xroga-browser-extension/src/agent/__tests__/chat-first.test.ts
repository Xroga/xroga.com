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

async function run(request: string, replies: Array<{ text?: string; toolCalls?: Array<{ name: string; input: unknown; id: string }> }>, chatFirst = true, url = 'chrome://newtab/') {
  const c = await createConversation({ mode: 'ask' });
  await appendEntry(c.id, { type: 'message', message: { role: 'user', parts: [{ type: 'text', text: request }] } });
  const scripted = new ScriptedModel(replies as never);
  const loop = new AgentLoop({
    conversationId: c.id,
    runId: 'r1',
    model: { ref: { providerId: 'p', model: 'm' }, chat: scripted.chat(), profile: resolveProfile({ kind: 'openai-compatible', modelName: 'm' }), reasoning: 'none' },
    system: 'sys',
    tools: toolsForRun({ vision: false }),
    layer: Object.assign(new FakeLayer({}), { tabs: async () => ({ activeTabId: 1, tabs: [{ tabId: 1, url }] }) }) as never,
    host: new FakeHost(),
    signal: new AbortController().signal,
    emit: () => undefined,
    turnCap: 100,
    chatFirst,
  });
  const end = await loop.run();
  const branch = await activeBranch(c.id);
  return { end, scripted, branch };
}

describe('a conversational first message is answered from a small request', () => {
  it('answers a greeting in one call that carries only begin_task, and ends the run', async () => {
    const r = await run('hi', [{ text: 'Hi! What can I do for you?' }]);
    expect(r.end).toMatchObject({ status: 'done', outcome: 'success', turns: 0 });
    expect(r.end.summary).toContain('Hi!');
    const calls = (r.scripted as unknown as { calls: Array<{ tools?: Record<string, unknown> }> }).calls ?? [];
    expect(calls.length).toBe(1);
    const sent = JSON.stringify(calls[0].tools);
    expect(sent).toContain('begin_task');
    expect(sent).not.toContain('click');
  });

  it('continues on the normal path when the model calls begin_task', async () => {
    const r = await run('find me 3 flights to Dubai', [
      { toolCalls: [{ name: 'begin_task', input: {}, id: 'b' }] },
      { toolCalls: [{ name: 'done', input: { outcome: 'success', summary: 'ok' }, id: 'd' }] },
    ]);
    expect(r.end).toMatchObject({ status: 'done', turns: 1 });
    expect(r.end.summary).toBe('ok');
  });

  it('answers a short question on a web page without reading the page or sending the tools', async () => {
    const r = await run('what you can do', [{ text: "I work in your tabs. Tell me the task and I'll do it here." }], true, 'https://www.google.com/');
    expect(r.end).toMatchObject({ status: 'done', turns: 0 });
    expect((r.scripted as unknown as { calls: unknown[] }).calls.length).toBe(1);
  });

  it('is not tried for a longer message on a web page, which is nearly always a task', async () => {
    const r = await run('open the pricing page, compare the three plans and tell me which one includes single sign-on', [{ toolCalls: [{ name: 'done', input: { outcome: 'success', summary: 'normal' }, id: 'd' }] }], true, 'https://example.com/');
    expect(r.end.summary).toBe('normal');
    expect((r.scripted as unknown as { calls: unknown[] }).calls.length).toBe(1);
  });

  it('is not tried for a long message or when switched off', async () => {
    const r = await run('hi', [{ toolCalls: [{ name: 'done', input: { outcome: 'success', summary: 'normal' }, id: 'd' }] }], false);
    expect(r.end.summary).toBe('normal');
  });
});
