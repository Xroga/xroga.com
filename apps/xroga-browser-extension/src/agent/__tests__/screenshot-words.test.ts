import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { ScriptedModel, resolveProfile } from '@src/llm';
import { appendEntry, createConversation, activeBranch } from '@src/store/conversations';
import { closeDb } from '@src/store/db';
import { AgentLoop } from '../loop';
import { toolsForRun } from '../tools';
import { FakeHost, FakeLayer, ok } from '../testing/fake-layer';
import type { OcrResult } from '../ocr-format';

afterEach(async () => {
  await closeDb();
  globalThis.indexedDB = new IDBFactory();
});

const done = { toolCalls: [{ name: 'done', input: { outcome: 'success', summary: 'ok' }, id: 'd' }] };
const shot = () => ok('screenshot', { data: { base64: 'AAAA', mimeType: 'image/png', width: 1000, height: 500 } as never, page: { tabId: 1, url: 'https://x.test/', title: 't', rev: 3 } as never });
const words: OcrResult = {
  text: 'Total 4,200',
  lines: [{ text: 'Total 4,200', confidence: 90, bbox: { x0: 100, y0: 50, x1: 300, y1: 90 }, words: [] }],
};

async function run(vision: boolean, recognize?: AgentLoop['options']['recognize']) {
  const c = await createConversation({ mode: 'ask' });
  await appendEntry(c.id, { type: 'message', message: { role: 'user', parts: [{ type: 'text', text: 'Read the total' }] } });
  const layer = new FakeLayer({ snapshot: () => ok('button "Go"', { page: { tabId: 1, url: '', title: 't', rev: 3 } as never }), screenshot: shot });
  layer.tabsData = { tabs: [{ tabId: 1, url: 'https://x.test/', title: 't', active: true }], activeTabId: 1 } as never;
  const scripted = new ScriptedModel([{ toolCalls: [{ name: 'screenshot', input: {}, id: 's1' }] }, done]);
  const loop = new AgentLoop({
    conversationId: c.id, runId: 'r',
    model: { ref: { providerId: 'p', model: 'm' }, chat: scripted.chat(), profile: resolveProfile({ kind: 'openai-compatible', modelName: 'm', overrides: { vision } }), reasoning: 'none' },
    system: 's', tools: toolsForRun({ vision, localScreenshots: true, pointAt: true }), layer, host: new FakeHost(),
    signal: new AbortController().signal, emit: () => undefined, turnCap: 4, localScreenshots: true, recognize,
  });
  await loop.run();
  return (await activeBranch(c.id)).flatMap(e => (e.type === 'message' && e.message.role === 'tool' ? e.message.parts : [])).filter(p => p.type === 'tool-result').map(p => (p as { text: string }).text).join('\n');
}

describe('a screenshot for a model that cannot see pictures', () => {
  it('returns the words on the picture, with positions, read on the device', async () => {
    const text = await run(false, async () => words);
    expect(text).toContain('Total 4,200');
    expect(text).toContain('cannot see pictures');
  });

  it('does not read the picture when the model can see it', async () => {
    let asked = 0;
    const text = await run(true, async () => { asked++; return words; });
    expect(asked).toBe(0);
    expect(text).not.toContain('cannot see pictures');
  });

  it('carries on without words when the engine fails or finds none', async () => {
    const failing = await run(false, async () => { throw new Error('no engine'); });
    expect(failing).not.toContain('cannot see pictures');
    const empty = await run(false, async () => ({ text: '', lines: [] }));
    expect(empty).not.toContain('cannot see pictures');
  });
});
