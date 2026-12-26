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

  it('an answer given in plain text after work is checked like done', async () => {
    const { end, scripted } = await run([
      { toolCalls: [{ name: 'snapshot', input: {}, id: 's1' }] },
      { text: 'The shop opens 9 to 5.' },
      { text: 'INCOMPLETE\n- the phone number: the trace shows none' },
      { toolCalls: [{ name: 'snapshot', input: {}, id: 's2' }] },
      { text: 'The shop opens 9 to 5. I could not find a phone number.' },
      { text: 'INCOMPLETE\n- the phone number: the trace shows none' },
      { text: 'Same answer.' },
    ]);
    expect(JSON.stringify(scripted.calls[3]!.prompt)).toContain('the phone number: the trace shows none');
    expect(end.outcome).toBe('partial');
    expect(end.summary).toContain('the phone number');
  });

  it('a plain answer with no tool used is not checked', async () => {
    const { end, scripted } = await run([{ text: 'Hello.' }]);
    // One model turn; the only other call is the tool-less read of whether the request needed work (loop.ts, nothing done yet), which a plain answer passes.
    const { WORK_SYSTEM } = await import('../task-judge');
    expect(scripted.calls.filter(c => !JSON.stringify(c.prompt).includes(WORK_SYSTEM.slice(0, 60))).length).toBe(1);
    expect(end.outcome).toBe('success');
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
