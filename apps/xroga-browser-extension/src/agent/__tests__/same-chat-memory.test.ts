// A long chat must still know what was asked, what was answered and where the plan stood (testers, 2026-12-26).
import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { activeBranch, appendEntry, createConversation } from '@src/store/conversations';
import type { Entry } from '@src/store/types';
import { applyCompaction } from '../compaction';
import { messageEntries } from '../context';
import { ScriptedModel, resolveProfile } from '@src/llm';
import { AgentLoop } from '../loop';
import { toolsForRun } from '../tools';
import { FakeHost, FakeLayer } from '../testing/fake-layer';

const user = (text: string) => ({ type: 'message', message: { role: 'user', parts: [{ type: 'text', text }] } }) as never;
const said = (text: string) => ({ type: 'message', message: { role: 'assistant', parts: [{ type: 'text', text }] } }) as never;

describe('a long chat after compaction', () => {
  it('keeps every message of the person and what the agent answered', async () => {
    const c = await createConversation({ mode: 'auto' });
    await appendEntry(c.id, user('Find 1000 clients in the UK'));
    await appendEntry(c.id, said('Saved 40 buyers; 960 to go. Reddit and LinkedIn are done.'));
    await appendEntry(c.id, user('now write to them'));
    await appendEntry(c.id, { type: 'message', message: { role: 'assistant', parts: [{ type: 'tool-call', toolCallId: 'd', toolName: 'done', input: { summary: 'Sent 12 messages.', outcome: 'partial' } }] } } as never);
    await appendEntry(c.id, { type: 'message', message: { role: 'tool', parts: [{ type: 'tool-result', toolCallId: 'd', toolName: 'done', text: 'ok' }] } } as never);
    await appendEntry(c.id, user('continue'));
    const last = (await appendEntry(c.id, said('Continuing.'))) as { id: string };
    const entries = messageEntries((await activeBranch(c.id)) as Entry[]);
    const sent = applyCompaction(entries, { type: 'compaction', id: 'k', conversationId: c.id, at: 'x', parentId: null, firstKeptId: last.id, ledger: [], summary: 'notes', tokensBefore: 0, tokensAfter: 0 } as never, new Set());
    const text = JSON.stringify(sent);
    for (const part of ['Find 1000 clients', 'Saved 40 buyers', 'now write to them', 'Sent 12 messages.', 'continue']) expect(text).toContain(part);
  });
});

describe('a follow-up in the same chat', () => {
  it('is told where the last plan stood, and the count is read with the earlier request', async () => {
    const c = await createConversation({ mode: 'auto' });
    await appendEntry(c.id, user('Find 1000 clients in the UK'));
    await appendEntry(c.id, { type: 'message', message: { role: 'assistant', parts: [{ type: 'tool-call', toolCallId: 'p', toolName: 'plan', input: {} }] } } as never);
    await appendEntry(c.id, { type: 'message', message: { role: 'tool', parts: [{ type: 'tool-result', toolCallId: 'p', toolName: 'plan', text: 'ok', isError: false }] }, result: { ok: true, data: { plan: { milestones: [{ id: 'm1', title: 'Search Reddit posts', status: 'done' }, { id: 'm2', title: 'Search LinkedIn posts', status: 'pending' }] } } } } as never);
    await appendEntry(c.id, user('continue'));
    const scripted = new ScriptedModel([{ toolCalls: [{ name: 'leads', id: 'l', input: { action: 'add' } }] }, { text: 'Three so far.' }, { text: 'COUNT: 1000\nLIMIT: exact\nWANT: no' }, { text: 'No more.' }, { text: 'No more.' }, { text: 'Stopping at 3.' }]);
    const loop = new AgentLoop({
      conversationId: c.id, runId: 'r2',
      model: { ref: { providerId: 'p', model: 'm' }, chat: scripted.chat(), profile: resolveProfile({ kind: 'openai-compatible', modelName: 'm' }), reasoning: 'none' },
      system: 'sys', tools: toolsForRun({ disabled: [], vision: false }), layer: new FakeLayer(), host: new FakeHost(),
      signal: new AbortController().signal, emit: () => undefined, turnCap: 100, startedAt: '2026-12-26T09:00:00.000Z',
      leadBook: async () => [],
    });
    await loop.run();
    const text = JSON.stringify(await activeBranch(c.id));
    expect(text).toContain('Where the last plan in this chat stood');
    expect(text).toContain('Search LinkedIn posts');
    // The short answer to "continue" was held against the 1000 of the first message.
    expect(text).toContain('0 of the 1000 asked for are saved');
  });
});
