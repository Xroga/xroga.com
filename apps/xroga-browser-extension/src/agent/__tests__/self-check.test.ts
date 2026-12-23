import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { ScriptedModel, resolveProfile } from '@src/llm';
import type { ScriptedReply } from '@src/llm';
import { appendEntry, createConversation } from '@src/store/conversations';
import { closeDb } from '@src/store/db';
import { AgentLoop } from '../loop';
import { toolsForRun } from '../tools';
import { FakeHost, FakeLayer } from '../testing/fake-layer';

afterEach(async () => {
  await closeDb();
  globalThis.indexedDB = new IDBFactory();
});

async function run(script: ScriptedReply[]) {
  const c = await createConversation({ mode: 'ask' });
  await appendEntry(c.id, { type: 'message', message: { role: 'user', parts: [{ type: 'text', text: 'Find the opening hours of the shop and its phone number.' }] } });
  const scripted = new ScriptedModel(script);
  const loop = new AgentLoop({
    selfCheck: true,
    conversationId: c.id, runId: 'r1',
    model: { ref: { providerId: 'p', model: 'm' }, chat: scripted.chat(), profile: resolveProfile({ kind: 'openai-compatible', modelName: 'm' }), reasoning: 'none' },
    system: 'sys', tools: toolsForRun({ disabled: [], vision: false }),
    layer: new FakeLayer(), host: new FakeHost(), signal: new AbortController().signal, emit: () => undefined, turnCap: 20,
  });
  return { end: await loop.run(), scripted };
}

const done = (id: string) => ({ toolCalls: [{ name: 'done', input: { outcome: 'success', summary: 'Open 9 to 5.' }, id }] });

describe('the run checks itself before it says done', () => {
  it('names what the trace does not show, so the agent does it', async () => {
    const { scripted } = await run([
      done('d1'),
      { text: 'INCOMPLETE\n- the phone number: the trace shows none' },
      { toolCalls: [{ name: 'snapshot', input: {}, id: 's' }] },
      done('d2'),
      { text: 'COMPLETE' },
    ]);
    const sent = JSON.stringify(scripted.calls[2]!.prompt);
    expect(sent).toContain('the phone number: the trace shows none');
  });

  it('a second done with no new work ends as partial, the missing part named', async () => {
    const { end } = await run([
      done('d1'),
      { text: 'INCOMPLETE\n- the phone number: the trace shows none' },
      done('d2'),
    ]);
    expect(end.outcome).toBe('partial');
    expect(end.summary).toContain('the phone number');
  });
});
