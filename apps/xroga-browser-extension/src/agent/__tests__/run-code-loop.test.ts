import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { ScriptedModel, resolveProfile } from '@src/llm';
import { activeBranch, appendEntry, createConversation } from '@src/store/conversations';
import { closeDb } from '@src/store/db';
import { AgentLoop } from '../loop';
import { toolsForRun, type AgentTool } from '../tools';
import { FakeHost, FakeLayer } from '../testing/fake-layer';
import { RUN_CODE_TOOL, directRunner } from '../ptc';

afterEach(async () => {
  await closeDb();
  globalThis.indexedDB = new IDBFactory();
});

const searchTool: AgentTool = { name: 'find_things', source: 'agent', group: 'working', description: 'find',
  parameters: { type: 'object', properties: { q: { type: 'string' } }, required: ['q'] } };

describe('run_code in the loop', () => {
  it('runs many tool calls in one model turn through the ordinary call path, and only the printed output reaches the model', async () => {
    const c = await createConversation({ mode: 'ask' });
    await appendEntry(c.id, { type: 'message', message: { role: 'user', parts: [{ type: 'text', text: 'Search these 12 towns' }] } });
    const dispatched: string[] = [];
    const scripted = new ScriptedModel([
      { toolCalls: [{ name: 'run_code', id: 'p', input: { code: `
        const towns = Array.from({ length: 12 }, (_, i) => 'town' + i);
        const found = await Promise.all(towns.map(t => tools.find_things({ q: t }).then(r => r.text, e => 'failed ' + t)));
        inspect(found.filter(f => !f.startsWith('failed')).length + ' ok; ' + found.filter(f => f.startsWith('failed')).join(','));
      ` } }] },
      { toolCalls: [{ name: 'done', input: { outcome: 'success', summary: 'Searched.' }, id: 'd' }] },
    ]);
    const loop = new AgentLoop({
      conversationId: c.id, runId: 'r1',
      model: { ref: { providerId: 'p', model: 'm' }, chat: scripted.chat(), profile: resolveProfile({ kind: 'openai-compatible', modelName: 'm' }), reasoning: 'none' },
      system: 'sys', tools: [...toolsForRun({ disabled: ['hover'], vision: false }), searchTool, RUN_CODE_TOOL],
      layer: new FakeLayer(), host: new FakeHost(), signal: new AbortController().signal, emit: () => undefined, turnCap: 10,
      programRunner: directRunner,
      agentTool: async call => {
        const q = (call.input as { q: string }).q;
        dispatched.push(q);
        return q === 'town3' ? { text: 'source answered 504', isError: true } : { text: `results for ${q}`, isError: false };
      },
    });
    const end = await loop.run();
    expect(end.status).toBe('done');
    expect(dispatched.sort()).toEqual(Array.from({ length: 12 }, (_, i) => 'town' + i).sort());
    // two model turns: the program and done
    expect(scripted.calls.filter(x => x.tools.some(t => t.name === 'run_code')).length).toBeLessThanOrEqual(3);
    const branch = await activeBranch(c.id);
    const toolText = branch.flatMap(e => (e.type === 'message' && e.message.role === 'tool' ? e.message.parts : [])).map(p => ('text' in p ? p.text : '')).join('\n');
    expect(toolText).toContain('run_code · 12 tool calls, 1 failed');
    expect(toolText).toContain('11 ok; failed town3');
    expect(toolText).not.toContain('results for town5');
  });

  it('cannot call done from a program', async () => {
    const c = await createConversation({ mode: 'ask' });
    await appendEntry(c.id, { type: 'message', message: { role: 'user', parts: [{ type: 'text', text: 'x' }] } });
    const scripted = new ScriptedModel([
      { toolCalls: [{ name: 'run_code', id: 'p', input: { code: `await tools.done({ outcome: 'success', summary: 'fake' });` } }] },
      { toolCalls: [{ name: 'done', input: { outcome: 'failed', summary: 'No.' }, id: 'd' }] },
    ]);
    const loop = new AgentLoop({
      conversationId: c.id, runId: 'r1',
      model: { ref: { providerId: 'p', model: 'm' }, chat: scripted.chat(), profile: resolveProfile({ kind: 'openai-compatible', modelName: 'm' }), reasoning: 'none' },
      system: 'sys', tools: [...toolsForRun({ disabled: ['hover'], vision: false }), RUN_CODE_TOOL],
      layer: new FakeLayer(), host: new FakeHost(), signal: new AbortController().signal, emit: () => undefined, turnCap: 10,
      programRunner: directRunner,
    });
    await loop.run();
    const branch = await activeBranch(c.id);
    const toolText = branch.flatMap(e => (e.type === 'message' && e.message.role === 'tool' ? e.message.parts : [])).map(p => ('text' in p ? p.text : '')).join('\n');
    expect(toolText).toContain('no tool is called done');
  });
});
