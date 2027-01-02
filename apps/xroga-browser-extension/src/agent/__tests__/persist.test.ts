import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { ScriptedModel, resolveProfile } from '@src/llm';
import type { ScriptedReply } from '@src/llm';
import { appendEntry, createConversation } from '@src/store/conversations';
import { closeDb } from '@src/store/db';
import { AgentLoop, PERSIST_ROUNDS } from '../loop';
import { toolsForRun } from '../tools';
import { FakeHost, FakeLayer } from '../testing/fake-layer';

afterEach(async () => {
  await closeDb();
  globalThis.indexedDB = new IDBFactory();
});

async function run(script: ScriptedReply[], persist = true) {
  const c = await createConversation({ mode: 'ask' });
  await appendEntry(c.id, { type: 'message', message: { role: 'user', parts: [{ type: 'text', text: 'Fill the form and send it.' }] } });
  const scripted = new ScriptedModel(script);
  const loop = new AgentLoop({
    persist,
    conversationId: c.id, runId: 'r1',
    model: { ref: { providerId: 'p', model: 'm' }, chat: scripted.chat(), profile: resolveProfile({ kind: 'openai-compatible', modelName: 'm' }), reasoning: 'none' },
    system: 'sys', tools: toolsForRun({ disabled: [], vision: false }),
    layer: new FakeLayer(), host: new FakeHost(), signal: new AbortController().signal, emit: () => undefined, turnCap: 20,
  });
  return { end: await loop.run(), scripted };
}

const look = (id: string) => ({ toolCalls: [{ name: 'snapshot', input: {}, id }] });
const giveUp = (id: string) => ({ toolCalls: [{ name: 'done', input: { outcome: 'partial', summary: 'Sending is not done.' }, id }] });

describe('a finish with parts left is sent back to try another way', () => {
  it('asks for another way, then takes the success that follows', async () => {
    const { end, scripted } = await run([
      look('s1'),
      giveUp('d1'),
      look('s2'),
      { toolCalls: [{ name: 'done', input: { outcome: 'success', summary: 'Sent.' }, id: 'd2' }] },
    ]);
    expect(JSON.stringify(scripted.calls[2]!.prompt)).toContain('do it a different way');
    expect(end.outcome).toBe('success');
  });

  it('a second give-up with no new work ends the run: no loop', async () => {
    const { end, scripted } = await run([look('s1'), giveUp('d1'), giveUp('d2')]);
    expect(end.outcome).toBe('partial');
    expect(scripted.calls.length).toBe(3);
  });

  it(`is sent back at most ${PERSIST_ROUNDS} times`, async () => {
    const script = Array.from({ length: PERSIST_ROUNDS + 1 }, (_, i) => [look(`s${i}`), giveUp(`d${i}`)]).flat();
    const { end, scripted } = await run(script);
    expect(end.outcome).toBe('partial');
    expect(scripted.calls.length).toBe(script.length);
  });

  it('is off unless asked for', async () => {
    const { scripted } = await run([look('s1'), giveUp('d1')], false);
    expect(scripted.calls.length).toBe(2);
  });
});

describe('what is made is held to a finished standard', () => {
  it('a build and a document each get their playbook; a plain question gets neither', async () => {
    const { skillsFor: playbooksFor } = await import('../skills');
    const ids = (t: string) => JSON.stringify(playbooksFor(t));
    expect(ids('Build me a website for my cafe')).toContain('build-with-xroga');
    expect(ids('Make a sales report spreadsheet from this page')).toContain('finished-work');
    expect(ids('What is the weather today?')).not.toContain('finished-work');
  });
});
