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
import index from '../data/aas-index.json';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { FetchLike } from '../well-known-skills';
import { FakeHost, FakeLayer, ok } from '../testing/fake-layer';

afterEach(async () => {
  await closeDb();
  globalThis.indexedDB = new IDBFactory();
});


async function firstPrompt(request: string): Promise<string> {
  const c = await createConversation({ mode: 'ask' });
  await appendEntry(c.id, { type: 'message', message: { role: 'user', parts: [{ type: 'text', text: request }] } });
  const layer = new FakeLayer({ snapshot: () => ({ ok: true, text: 'button "Go"', page: { tabId: 1, url: '', title: 't', rev: 3 } as never }) });
  layer.tabsData = { tabs: [{ tabId: 1, url: 'https://example.test/', title: 't', active: true }], activeTabId: 1 } as never;
  const scripted = new ScriptedModel([{ toolCalls: [{ name: 'done', input: { outcome: 'success', summary: 'ok' }, id: 'd' }] }]);
  const loop = new AgentLoop({
    conversationId: c.id, runId: 'r',
    model: { ref: { providerId: 'p', model: 'm' }, chat: scripted.chat(), profile: resolveProfile({ kind: 'openai-compatible', modelName: 'm', overrides: { contextWindow: 128_000 } }), reasoning: 'none' },
    system: 's', tools: [...toolsForRun({ vision: true, pointAt: true }), FIND_SKILL_TOOL, READ_SKILL_TOOL], layer, host: new FakeHost(),
    signal: new AbortController().signal, emit: () => undefined, turnCap: 3,
  });
  const end = await loop.run();
  if (!scripted.calls.length) throw new Error(`no model call: ${JSON.stringify(end).slice(0, 300)}`);
  return JSON.stringify(scripted.calls[0]?.prompt ?? "NO MODEL CALL");
}

const bin = readFileSync(resolve(__dirname, '../../../public/pool/skills.bin'));

// What the model is shown in its FIRST request for a real task: the skills that fit, listed by id or opened. Run through the real loop with a scripted model.
describe('the first request carries fitting skills', () => {
  setPoolBinLoader(async () => new Uint8Array(bin));
  for (const [request, expected] of [
    ['Audit my Meta Ads account and tell me what to fix', /meta-ads|facebook-ads|ads-library/],
    ['Audit my Google Ads account and find wasted spend', /google-ads|wasted-spend|ppc-|gam-|gae-|pmk-/],
    ['Analyze my Postgres database and find slow queries', /postgres|inspect-and-improve-a-database/],
  ] as Array<[string, RegExp]>) {
    it(request, async () => {
      setPoolBinLoader(async () => new Uint8Array(bin));
      const prompt = await firstPrompt(request);
      expect(prompt).toMatch(expected);
      console.log('MATCH', request.slice(0, 20), [...new Set(prompt.match(/(?:online:(?:aas|xpool):)[a-z0-9._-]+/g) ?? [])].slice(0, 6).join(' '));
    });
  }
});
