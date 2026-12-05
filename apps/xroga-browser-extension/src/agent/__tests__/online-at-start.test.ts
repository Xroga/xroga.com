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
import { clearVendorCache } from '../vendor-skills';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { FetchLike } from '../well-known-skills';
import { FakeHost, FakeLayer } from '../testing/fake-layer';

afterEach(async () => {
  clearVendorCache();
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

describe("the makers' own skill at the start of a run", () => {
  const REQUEST = 'Set up my Supabase database: create the tables, turn on auth and download the SSL certificate';
  const SKILL = '---\nname: supabase\ndescription: Use for any task that touches Supabase.\n---\nOpen the project settings first. VENDOR_SKILL_BODY';
  const github = () => {
    const calls: string[] = [];
    const f: FetchLike = async url => {
      calls.push(url);
      if (url.endsWith('/repos/supabase/agent-skills/commits/HEAD')) return { ok: true, status: 200, headers: { get: () => null }, arrayBuffer: async () => enc(JSON.stringify({ sha: 'b'.repeat(40) })) };
      if (url.includes('/repos/supabase/agent-skills/git/trees/')) return { ok: true, status: 200, headers: { get: () => null }, arrayBuffer: async () => enc(JSON.stringify({ tree: [{ path: 'skills/supabase/SKILL.md', type: 'blob' }, { path: 'skills/supabase-postgres-best-practices/SKILL.md', type: 'blob' }] })) };
      if (url === `https://raw.githubusercontent.com/supabase/agent-skills/${'b'.repeat(40)}/skills/supabase/SKILL.md`) return { ok: true, status: 200, headers: { get: () => null }, arrayBuffer: async () => enc(SKILL) };
      return { ok: false, status: 404, headers: { get: () => null }, arrayBuffer: async () => enc('') };
    };
    return { f, calls };
  };

  it("finds the vendor's repository from the skills that fit, opens its skill for the model and lists it first", async () => {
    const h = github();
    const text = await start(REQUEST, h.f, true);
    expect(h.calls.some(u => u.includes('/repos/supabase/agent-skills/'))).toBe(true);
    expect(text).toContain('online:vendor:supabase/agent-skills/skills/supabase');
    expect(text).toContain("the maker's own skill, unverified");
    expect(text).toContain('supabase/agent-skills');
    expect(text).toContain('loaded below');
    expect(text).toContain('VENDOR_SKILL_BODY');
    // the public catalogs are not asked when the makers have a skill
    expect(h.calls.some(u => new URL(u).pathname.endsWith('/resolve'))).toBe(false);
  });

  it('shows a modest bundled match as a possible fit instead of hiding it', async () => {
    const h = github();
    const text = await start('Find 100 potential clients for my dental clinic in Dubai and put them in a sheet for follow up', h.f, true);
    expect(text).toMatch(/possible fit|loaded below/);
  });

  it("asks neither GitHub nor a catalog when the option is off (the open site's own files are separate)", async () => {
    const h = github();
    await start(REQUEST, h.f, false);
    expect(h.calls.filter(u => /github/.test(new URL(u).hostname) || new URL(u).pathname.endsWith('/resolve'))).toEqual([]);
  });
});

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

  it('is also used when a bundled skill fits: discovery is never a last resort (owner decision 2026-12-05)', async () => {
    const h = catalog();
    await start('Update my Google Sheet with the latest sales numbers and add a chart for the team', h.f, true);
    expect(h.calls.some(u => new URL(u).pathname.endsWith('/resolve'))).toBe(true);
  });
});
