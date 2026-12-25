import { beforeEach, describe, expect, it, vi } from 'vitest';
import { changeKnowledge, cosine, fuse, indexKnowledge, loadKnowledge, runKnowledge, searchByMeaning, type Hit, type KnowledgeMap } from '../knowledge-store';

beforeEach(() => {
  vi.stubGlobal('chrome', { storage: { local: { get: async () => ({}), set: async () => undefined, remove: async () => undefined } } });
});

const b64 = (v: number[]) => btoa(String.fromCharCode(...new Uint8Array(new Int8Array(v).buffer)));
/** A tiny stand-in for the model: words of one topic share a dimension, so a paraphrase with no shared word still lands close. */
const TOPICS = [['car', 'automobile', 'vehicle', 'drive', 'wheels', 'engine'], ['elephant', 'tusks', 'ivory', 'trunk', 'pachyderm', 'giant'], ['invoice', 'bill', 'payment', 'receipt']];
const fakeEmbed = async (texts: string[]) =>
  texts.map(t => {
    const ws = t.toLowerCase().match(/[a-z]+/g) ?? [];
    const v = TOPICS.map(topic => ws.filter(w => topic.includes(w)).length);
    const n = Math.hypot(...v) || 1;
    return b64(v.map(x => Math.round((x / n) * 127)));
  });

describe('meaning vectors', () => {
  it('cosine of unit vectors', () => {
    expect(cosine(new Int8Array([127, 0]), new Int8Array([127, 0]))).toBeCloseTo(1, 5);
    expect(cosine(new Int8Array([127, 0]), new Int8Array([0, 127]))).toBeCloseTo(0, 5);
    expect(cosine(new Int8Array([0, 0]), new Int8Array([1, 1]))).toBe(0);
  });

  it('a paraphrase with no shared word is found by meaning and fused with the words', async () => {
    const map: KnowledgeMap = {};
    const ctx = { map, embed: fakeEmbed };
    await runKnowledge({ action: 'add', repo: 'r', title: 'Cars', text: 'A car has an engine and four wheels.' }, ctx);
    await runKnowledge({ action: 'add', repo: 'r', title: 'Elephants', text: 'An elephant swings its trunk and shows its tusks of ivory.' }, ctx);
    await runKnowledge({ action: 'add', repo: 'r', title: 'Bills', text: 'Send the invoice and keep the receipt of payment.' }, ctx);
    expect(map.r!.every(d => d.vecs?.length === d.chunks.length)).toBe(true);
    // "automobile" and "vehicle" occur nowhere in the text: words alone find nothing
    const wordsOnly = await runKnowledge({ action: 'search', query: 'automobile vehicle' }, { map });
    expect(wordsOnly.text).toContain('Nothing in any repository matches');
    const found = await runKnowledge({ action: 'search', query: 'automobile vehicle' }, ctx);
    expect(found.hits?.[0]?.doc.title).toBe('Cars');
    expect(found.text).toContain('found by its meaning');
    // a passage both rankings find says so
    const both = await runKnowledge({ action: 'search', query: 'ivory tusks' }, ctx);
    expect(both.hits?.[0]?.doc.title).toBe('Elephants');
    expect(both.text).toContain('its words and its meaning');
  });

  it('falls back to words when the model fails, and says so when keeping', async () => {
    const map: KnowledgeMap = {};
    const broken = async () => { throw new Error('the model could not load'); };
    const added = await runKnowledge({ action: 'add', repo: 'r', title: 'Cars', text: 'A car has an engine and four wheels.' }, { map, embed: broken });
    expect(added.isError).toBe(false);
    expect(added.text).toContain('kept for word search only');
    expect(map.r![0]!.vecs).toBeUndefined();
    const ctx = { map, embed: fakeEmbed };
    await runKnowledge({ action: 'add', repo: 'r', title: 'Elephants', text: 'An elephant has tusks.' }, ctx);
    // one document has vectors and the other not: the search still works, by words for the first
    const s = await runKnowledge({ action: 'search', query: 'engine wheels' }, { map, embed: broken });
    expect(s.hits?.[0]?.doc.title).toBe('Cars');
  });

  it('searchByMeaning skips passages without vectors and weak matches; fuse ranks agreement first', () => {
    const doc = { id: '1', title: 't', url: '', addedAt: 1, chunks: ['a', 'b'], vecs: [b64([127, 0, 0]), b64([0, 127, 0])] };
    const map: KnowledgeMap = { r: [doc, { id: '2', title: 'u', url: '', addedAt: 1, chunks: ['c'] }] };
    const m = searchByMeaning(map, b64([127, 0, 0]));
    expect(m.map(h => h.text)).toEqual(['a']);
    const w: Hit[] = [{ repo: 'r', doc, chunk: 1, text: 'b', score: 5, via: 'words' }, { repo: 'r', doc, chunk: 0, text: 'a', score: 4, via: 'words' }];
    const f = fuse(w, m, 5);
    expect(f[0]!.text).toBe('a');
    expect(f[0]!.via).toBe('both');
    expect(f[1]!.via).toBe('words');
  });
});

describe('indexing after the answer', () => {
  it('keeps a document at once and gives it its vectors later, without undoing a change made meanwhile', async () => {
    const store: Record<string, unknown> = {};
    vi.stubGlobal('chrome', { storage: { local: { get: async (k: string) => structuredClone({ [k]: store[k] }), set: async (v: object) => void Object.assign(store, structuredClone(v)), remove: async (k: string) => void delete store[k] } } });
    const add = (text: string) => changeKnowledge(async map => { const value = await runKnowledge({ action: 'add', text }, { map }); return { value, changed: value.changed }; });
    expect((await add('The blue door opens at nine.')).isError).toBe(false);
    let ready!: () => void;
    const model = new Promise<void>(r => (ready = r));
    const indexed = indexKnowledge(async texts => { await model; return texts.map(() => 'v'); });
    await add('A second note.');
    ready();
    await indexed;
    const docs = (await loadKnowledge()).notes!;
    expect(docs).toHaveLength(2);
    expect(docs.every(d => d.vecs?.length === d.chunks.length)).toBe(true);
    vi.unstubAllGlobals();
  });
});
