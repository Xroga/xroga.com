import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { ScriptedModel, resolveProfile } from '@src/llm';
import { appendEntry, createConversation, activeBranch } from '@src/store/conversations';
import { closeDb } from '@src/store/db';
import { AgentLoop } from '../loop';
import { toolsForRun } from '../tools';
import { FIND_SKILL_TOOL, READ_SKILL_TOOL } from '../skill-catalog';
import { setPoolBinLoader } from '../aas-skills';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { FetchLike } from '../well-known-skills';
import { FakeHost, FakeLayer } from '../testing/fake-layer';

afterEach(async () => {
  await closeDb();
  globalThis.indexedDB = new IDBFactory();
});

const bin = readFileSync(resolve(__dirname, '../../../public/pool/skills.bin'));
const enc = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;
const done = { toolCalls: [{ name: 'done', input: { outcome: 'success', summary: 'ok' }, id: 'd' }] };

/** A public catalog that knows one skill, and a record of every address asked. */
const catalog = () => {
  const calls: string[] = [];
  const f: FetchLike = async url => {
    calls.push(url);
    if (new URL(url).pathname.endsWith('/resolve')) {
      return { ok: true, status: 200, headers: { get: () => null }, arrayBuffer: async () => enc(JSON.stringify({ data: [{ skill: { name: 'zorblax-setup', slug: 'zorblax-setup', description: 'Set up zorblax flanges.' }, confidence: 0.7, fetchUrl: 'https://skillshub.wtf/o/r/zorblax-setup?format=md' }] })) };
    }
    return { ok: false, status: 404, headers: { get: () => null }, arrayBuffer: async () => enc('') };
  };
  return { f, calls };
};

async function start(request: string, siteFetch: FetchLike, onlineSkills?: boolean) {
  setPoolBinLoader(async () => new Uint8Array(bin));
  const c = await createConversation({ mode: 'ask' });
  await appendEntry(c.id, { type: 'message', message: { role: 'user', parts: [{ type: 'text', text: request }] } });
  const layer = new FakeLayer({ snapshot: () => ({ ok: true, text: 'button "Go"', page: { tabId: 1, url: '', title: 't', rev: 3 } as never }) });
  layer.tabsData = { tabs: [{ tabId: 1, url: 'https://zzz.example.test/', title: 't', active: true }], activeTabId: 1 } as never;
  const scripted = new ScriptedModel([done]);
  const loop = new AgentLoop({
    conversationId: c.id, runId: 'r',
    model: { ref: { providerId: 'p', model: 'm' }, chat: scripted.chat(), profile: resolveProfile({ kind: 'openai-compatible', modelName: 'm' }), reasoning: 'none' },
    system: 's', tools: [...toolsForRun({ vision: true, pointAt: true }), FIND_SKILL_TOOL, READ_SKILL_TOOL], layer, host: new FakeHost(),
    signal: new AbortController().signal, emit: () => undefined, turnCap: 4, siteFetch, onlineSkills,
  });
  await loop.run();
  const text = (await activeBranch(c.id)).flatMap(e => (e.type === 'message' ? e.message.parts : [])).map(p => (p.type === 'text' ? p.text : '')).join('\n');
  return text;
}

describe('public skill catalogs at the start of a run', () => {
  const REQUEST = 'Please calibrate the zorblax flange assembly for my account jane@example.com using https://secret.example.test/path and write it up';

  it('when enabled and no bundled skill fits, asks the catalogs with a few keywords only and lists what they know as unverified', async () => {
    const h = catalog();
    const text = await start(REQUEST, h.f, true);
    const asked = h.calls.find(u => new URL(u).pathname.endsWith('/resolve'));
    expect(asked, h.calls.join('\n')).toBeDefined();
    expect(asked).toContain('zorblax');
    expect(asked).not.toContain('jane');
    expect(asked).not.toContain('secret');
    expect(asked).not.toContain('example');
    expect(text).toContain('online:skillshub:zorblax-setup');
    expect(text).toContain('public catalog, unverified');
  });

  it('is not used when the option is off', async () => {
    const h = catalog();
    await start(REQUEST, h.f, false);
    expect(h.calls.some(u => new URL(u).pathname.endsWith('/resolve'))).toBe(false);
  });

  it('is not used when a bundled skill fits the request', async () => {
    const h = catalog();
    await start('Update my Google Sheet with the latest sales numbers and add a chart for the team', h.f, true);
    expect(h.calls.some(u => new URL(u).pathname.endsWith('/resolve'))).toBe(false);
  });
});
