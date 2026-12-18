import { describe, expect, it } from 'vitest';
import { CHUNK_CHARS, offloadLargeText, sha256Hex, storeText, type ContentApi } from '../content-offload';

function fakeServer() {
  const store = new Map<string, Map<number, string>>(); const sealed = new Map<string, string>(); let n = 0; let begins = 0;
  const api: ContentApi = {
    begin: async () => { begins++; const id = `id${++n}`; store.set(id, new Map()); return id; },
    put: async (id, i, t) => { store.get(id)!.set(i, t); },
    seal: async (id, chunks, sha) => {
      const parts = store.get(id)!; if (parts.size !== chunks) throw new Error('missing');
      const text = Array.from({ length: chunks }, (_, i) => parts.get(i)).join('');
      if (await sha256Hex(text) !== sha) throw new Error('checksum'); sealed.set(id, text);
    },
  };
  return { api, sealed, begins: () => begins };
}

describe('content offload', () => {
  it('stores text of any length whole, in chunks, with a matching checksum, without splitting emoji', async () => {
    const s = fakeServer();
    const text = ('é😀x').repeat(900_000);
    const id = await storeText(s.api, text);
    expect(s.sealed.get(id)).toBe(text);
    expect(text.length).toBeGreaterThan(CHUNK_CHARS * 3);
  });
  it('replaces long text with a reference and keeps short text and system prompts inline', async () => {
    const s = fakeServer(); const big = 'a'.repeat(100_000);
    const out = await offloadLargeText([
      { role: 'system', content: big }, { role: 'user', content: 'short' },
      { role: 'user', content: big }, { role: 'tool', tool_call_id: 't', content: [{ type: 'text', text: big }, { type: 'text', text: 'ok' }] },
    ], 48_000, s.api) as Array<{ content: unknown }>;
    expect(out[0].content).toBe(big); expect(out[1].content).toBe('short');
    expect(out[2].content).toEqual([{ type: 'content_ref', contentId: expect.any(String) }]);
    expect((out[3].content as unknown[])[0]).toEqual({ type: 'content_ref', contentId: expect.any(String) });
    expect((out[3].content as unknown[])[1]).toEqual({ type: 'text', text: 'ok' });
  });
  it('sends the same text once even though history is resent every turn', async () => {
    const s = fakeServer(); const cache = new Map<string, string>(); const big = 'b'.repeat(60_000);
    for (let turn = 0; turn < 5; turn++) await offloadLargeText([{ role: 'user', content: big }], 48_000, s.api, cache);
    expect(s.begins()).toBe(1);
  });
  it('leaves the text unchanged when it cannot be stored, so normal fitting still applies', async () => {
    const big = 'c'.repeat(60_000);
    const broken: ContentApi = { begin: async () => { throw new Error('404'); }, put: async () => undefined, seal: async () => undefined };
    const out = await offloadLargeText([{ role: 'user', content: big }], 48_000, broken) as Array<{ content: string }>;
    expect(out[0].content).toBe(big);
  });
});
