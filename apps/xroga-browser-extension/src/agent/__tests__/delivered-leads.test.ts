import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { ScriptedModel, resolveProfile } from '@src/llm';
import type { ScriptedReply } from '@src/llm';
import { activeBranch, appendEntry, createConversation } from '@src/store/conversations';
import { closeDb } from '@src/store/db';
import { AgentLoop } from '../loop';
import { meetsRequest, pickDelivered } from '../lead-file';
import { earlierChats, readPastChat } from '../past-chats';
import { askedFrom } from '../task-judge';
import { createWorkView, pageOf } from '../site-read';
import { toolsForRun } from '../tools';
import { FakeHost, FakeLayer } from '../testing/fake-layer';

afterEach(async () => {
  await closeDb();
  globalThis.indexedDB = new IDBFactory();
});

const lead = (id: number, intent: string, more: Record<string, unknown> = {}) => ({ id: `L${id}`, intent, email: `a${id}@shop${id}.example`, updatedAt: '2026-12-26T10:00:00.000Z', createdAt: '2026-12-26T10:00:00.000Z', ...more });
const many = (n: number, intent: string, from = 0) => Array.from({ length: n }, (_, i) => lead(from + i, intent));

describe('the request read once', () => {
  it('reads the number, whether more is welcome, and whether the people must want it', () => {
    expect(askedFrom('100 = clients\nCOUNT: 100\nLIMIT: exact\nWANT: yes')).toEqual({ count: 100, atLeast: false, wanting: true });
    expect(askedFrom('20 = leads\nCOUNT: 20\nLIMIT: at least\nWANT: no')).toEqual({ count: 20, atLeast: true, wanting: false });
    expect(askedFrom('50')).toEqual({ count: 50, atLeast: false, wanting: false });
    expect(askedFrom('cannot say')).toBeNull();
  });
});

describe('the leads handed over', () => {
  it('keeps out businesses that only fit when the request is for people who want it, and gives the number asked for', () => {
    const book = [...many(116, 'weak_inferred'), ...many(3, 'explicit', 200), lead(300, 'explicit', { tags: ['pending'] })];
    expect(book.filter(meetsRequest)).toHaveLength(3);
    expect(pickDelivered(book, { count: 100, atLeast: false, wanting: true })).toHaveLength(3);
    const any = pickDelivered(book, { count: 100, atLeast: false, wanting: false });
    expect(any).toHaveLength(100);
    expect(any.slice(0, 3).map(l => l.intent)).toEqual(['explicit', 'explicit', 'explicit']);
    expect(pickDelivered(book, { count: 100, atLeast: true, wanting: false })).toHaveLength(119);
  });
});

describe('a finish', () => {
  const finish = (delivered: number, id: string) => ({ toolCalls: [{ name: 'done', id, input: { outcome: 'success', summary: `${delivered} clients found.`, asked: 100, delivered } }] });
  async function run(script: ScriptedReply[], book: Array<Record<string, unknown>>) {
    const c = await createConversation({ mode: 'auto' });
    await appendEntry(c.id, { type: 'message', message: { role: 'user', parts: [{ type: 'text', text: 'I want 100 clients who are looking for a website' }] } });
    const files: string[][] = [];
    const loop = new AgentLoop({
      conversationId: c.id, runId: 'r1',
      model: { ref: { providerId: 'p', model: 'm' }, chat: new ScriptedModel(script).chat(), profile: resolveProfile({ kind: 'openai-compatible', modelName: 'm' }), reasoning: 'none' },
      system: 'sys', tools: toolsForRun({ disabled: [], vision: false }), layer: new FakeLayer(), host: new FakeHost(),
      signal: new AbortController().signal, emit: () => undefined, turnCap: 100, startedAt: '2026-12-26T09:00:00.000Z',
      leadBook: async () => book, leadFile: async ids => { files.push(ids); },
    });
    const end = await loop.run();
    const texts: Record<string, string> = {};
    for (const e of await activeBranch(c.id)) if (e.type === 'message' && e.message.role === 'tool') for (const p of e.message.parts) if (p.type === 'tool-result') texts[p.toolCallId] = p.text;
    return { end, texts, files };
  }

  it('does not accept map businesses as clients who are looking (the 116-lead run of 2026-12-25)', async () => {
    const { texts, end, files } = await run([finish(116, 'd1'), { text: 'COUNT: 100\nLIMIT: exact\nWANT: yes' }, finish(116, 'd2'), finish(116, 'd3'), finish(116, 'd4')], many(116, 'weak_inferred'));
    expect(texts.d1).toContain('Not finished: 0 of the 100');
    expect(texts.d1).toContain('merely fit');
    expect(end.outcome).toBe('partial');
    expect(files).toEqual([]);
  });

  it('sends back more than the number asked for, then hands over exactly that many with a file', async () => {
    const { texts, end, files } = await run([finish(116, 'd1'), { text: 'COUNT: 100\nLIMIT: exact\nWANT: yes' }, finish(100, 'd2')], many(116, 'explicit'));
    expect(texts.d1).toContain('Give exactly 100');
    expect(end.outcome).toBe('success');
    expect(files[0]).toHaveLength(100);
  });
});

describe('what the person sees while data is read directly', () => {
  it('names the page behind a data address', () => {
    expect(pageOf('https://api.github.com/search/issues?q=need%20website')).toContain('https://github.com/search?type=issues');
    expect(pageOf('https://nominatim.openstreetmap.org/search?format=jsonv2&q=dentist%20in%20Leeds')).toBe('https://www.openstreetmap.org/search?query=dentist%20in%20Leeds');
    expect(pageOf('https://www.reddit.com/r/forhire/new.json?limit=50')).toBe('https://www.reddit.com/r/forhire/new');
    expect(pageOf('https://shop.example/contact')).toBe('https://shop.example/contact');
    expect(pageOf('https://overpass-api.de/api/interpreter')).toBeNull();
  });

  it('opens pages one after another, the newest first in line, and closes the last when the tool ends', async () => {
    const calls: string[] = [];
    let id = 0;
    const layer = { call: async (_: string, a: { action: string; url?: string; tabId?: number }) => { calls.push(`${a.action} ${a.url ?? a.tabId}`); return { ok: true, text: '', data: a.action === 'open' ? { opened: ++id } : {} }; } };
    const view = createWorkView(layer as never, new AbortController().signal, url => !url.includes('blocked'));
    view.show('https://a.example/');
    view.show('https://b.example/');
    view.show('https://c.example/');
    view.show('https://blocked.example/');
    await new Promise(done => setTimeout(done, 2_200));
    await view.clear();
    expect(calls).toEqual(['open https://a.example/', 'close 1', 'open https://c.example/', 'close 2']);
  });
});

describe('a plain answer that gives up on a count', () => {
  it('sends the hunt back to work, and ends only after three rounds add nothing', async () => {
    const c = await createConversation({ mode: 'auto' });
    await appendEntry(c.id, { type: 'message', message: { role: 'user', parts: [{ type: 'text', text: 'Bring me 1000 clients' }] } });
    const scripted = new ScriptedModel([{ toolCalls: [{ name: 'leads', id: 'l', input: { action: 'list' } }] }, { text: 'I cannot give you 1000.' }, { text: 'COUNT: 1000\nLIMIT: exact\nWANT: no' }, { text: 'Still no.' }, { text: 'Still no.' }, { text: 'Only 3 could be found.' }]);
    const loop = new AgentLoop({
      conversationId: c.id, runId: 'r1',
      model: { ref: { providerId: 'p', model: 'm' }, chat: scripted.chat(), profile: resolveProfile({ kind: 'openai-compatible', modelName: 'm' }), reasoning: 'none' },
      system: 'sys', tools: toolsForRun({ disabled: [], vision: false }), layer: new FakeLayer(), host: new FakeHost(),
      signal: new AbortController().signal, emit: () => undefined, turnCap: 100, startedAt: '2026-12-26T09:00:00.000Z',
      leadBook: async () => many(3, 'explicit'),
    });
    const end = await loop.run();
    const notes = (await activeBranch(c.id)).filter(e => e.type === 'message' && e.appOwned);
    expect(JSON.stringify(notes)).toContain('3 of the 1000 asked for are saved');
    expect(notes.filter(n => JSON.stringify(n).includes('asked for are saved'))).toHaveLength(3);
    expect(end.status).toBe('done');
  });
});

describe('earlier chats', () => {
  it('are named in a new chat and can be read', async () => {
    const old = await createConversation({ mode: 'auto' });
    await appendEntry(old.id, { type: 'message', message: { role: 'user', parts: [{ type: 'text', text: 'Find 300 clients in Sharjah with emails' }] } });
    await appendEntry(old.id, { type: 'message', message: { role: 'assistant', parts: [{ type: 'text', text: 'Saved 23 buyers.' }] } } as never);
    const fresh = await createConversation({ mode: 'auto' });
    await appendEntry(fresh.id, { type: 'message', message: { role: 'user', parts: [{ type: 'text', text: 'do the previous task again' }] } });
    const section = await earlierChats(fresh.id);
    expect(section).toContain('300 clients in Sharjah');
    expect(section).toContain('Saved 23 buyers');
    expect(await readPastChat(old.id)).toContain('Person: Find 300 clients');
  });
});
