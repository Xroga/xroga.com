import { beforeEach, describe, expect, it, vi } from 'vitest';
import { chunkText, loadKnowledge, normalizeUrl, runKnowledge, saveKnowledge, search, words, type KnowledgeMap } from '../knowledge-store';

const store: Record<string, unknown> = {};
beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  vi.stubGlobal('chrome', {
    storage: { local: { get: async (k: string) => ({ [k]: store[k] }), set: async (o: Record<string, unknown>) => void Object.assign(store, o), remove: async (k: string) => void delete store[k] } },
  });
});

const para = (s: string) => `${s} `.repeat(40).trim();

describe('chunking', () => {
  it('keeps a short text whole and cuts a long one with overlap, preferring paragraph breaks', () => {
    expect(chunkText('short note')).toEqual(['short note']);
    expect(chunkText('')).toEqual([]);
    const text = [para('Alpha beta gamma delta.'), para('Epsilon zeta eta theta.'), para('Iota kappa lambda mu.')].join('\n\n');
    const chunks = chunkText(text);
    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks.every(c => c.length <= 1000)).toBe(true);
    // the text is covered: every distinct word is found in some passage
    for (const w of ['Alpha', 'Epsilon', 'Iota']) expect(chunks.some(c => c.includes(w))).toBe(true);
  });
  it('words drops common words and stems plurals', () => {
    expect(words('The invoices are in the folders')).toEqual(['invoice', 'folder']);
  });
  it('urls compare without query or fragment', () => {
    expect(normalizeUrl('https://Example.com/a/?x=1#top')).toBe('https://example.com/a');
    expect(normalizeUrl('nonsense')).toBe('');
  });
});

describe('ranking', () => {
  const map: KnowledgeMap = {
    zoo: [
      { id: '1', title: 'Elephants', url: 'https://x.test/elephant', addedAt: 1, chunks: ['Elephants have long tusks made of ivory and large ears.', 'They live in herds led by a matriarch.'] },
      { id: '2', title: 'Giraffes', url: 'https://x.test/giraffe', addedAt: 1, chunks: ['Giraffes have very long necks with seven vertebrae.'] },
    ],
    other: [{ id: '3', title: 'Cars', url: '', addedAt: 1, chunks: ['A car has four wheels and an engine.'] }],
  };
  it('finds the passage that speaks of the words, across repositories or in one', () => {
    expect(search(map, 'ivory tusks')[0]!.doc.title).toBe('Elephants');
    expect(search(map, 'neck vertebrae')[0]!.doc.title).toBe('Giraffes');
    expect(search(map, 'engine wheels', { repo: 'other' })[0]!.repo).toBe('other');
    expect(search(map, 'engine wheels', { repo: 'zoo' })).toEqual([]);
    expect(search(map, 'the and of')).toEqual([]);
  });
  it('a phrase that appears whole ranks higher', () => {
    const m: KnowledgeMap = { r: [{ id: '1', title: 't', url: '', addedAt: 1, chunks: ['blue whale facts here', 'whale of a blue time here'] }] };
    expect(search(m, 'blue whale')[0]!.text).toBe('blue whale facts here');
  });
});

describe('tool', () => {
  it('adds a note and a page, replaces the same address, searches, lists, removes, and persists', async () => {
    const map: KnowledgeMap = {};
    const page = async () => ({ title: 'Elephant', url: 'https://x.test/elephant?utm=1', text: 'Elephants have long tusks of ivory.' });
    expect((await runKnowledge({ action: 'add', repo: 'Zoo Notes', text: 'Giraffes have long necks.', title: 'Giraffe note' }, { map })).changed).toBe(true);
    expect((await runKnowledge({ action: 'add', repo: 'zoo notes', from: 'page' }, { map, page })).text).toContain('1 passages');
    const again = await runKnowledge({ action: 'add', repo: 'zoo notes', from: 'page' }, { map, page });
    expect(again.text).toContain('replaced the earlier copy');
    expect(map['zoo-notes']).toHaveLength(2);
    const found = await runKnowledge({ action: 'search', query: 'ivory', repo: 'zoo notes' }, { map });
    expect(found.text).toContain('Elephant (https://x.test/elephant)');
    expect(found.hits?.length).toBe(1);
    expect((await runKnowledge({ action: 'list' }, { map })).text).toContain('zoo-notes: 2 documents');
    await saveKnowledge(map);
    expect(Object.keys(await loadKnowledge())).toEqual(['zoo-notes']);
    expect((await runKnowledge({ action: 'remove', repo: 'zoo notes', doc: 'giraffe note' }, { map })).changed).toBe(true);
    expect(map['zoo-notes']).toHaveLength(1);
    expect((await runKnowledge({ action: 'remove', repo: 'zoo notes' }, { map })).changed).toBe(true);
    expect(map).toEqual({});
    await saveKnowledge(map);
    expect(await loadKnowledge()).toEqual({});
  });
  it('refuses plainly', async () => {
    const map: KnowledgeMap = {};
    expect((await runKnowledge({ action: 'add', repo: 'x', from: 'page' }, { map })).text).toContain('no text to keep');
    expect((await runKnowledge({ action: 'add', repo: '!!', text: 'a' }, { map })).isError).toBe(true);
    expect((await runKnowledge({ action: 'search', query: 'a', repo: 'none' }, { map })).text).toContain('no repository is named');
    expect((await runKnowledge({ action: 'search' }, { map })).text).toContain('needs a query');
    expect((await runKnowledge({ action: 'add', repo: 'x' }, { map })).text).toContain('add needs');
  });
});
