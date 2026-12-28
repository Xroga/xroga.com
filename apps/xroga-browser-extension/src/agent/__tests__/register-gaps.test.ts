// The points the repository register listed as missing: undoing a merge, near-identical names, ranked search of the lead book, one record per lead, feeds in other alphabets, feed lists,
// feeds with their own prefixes, and a rest that outlives a restart.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LeadTable } from '../../local/lead-table';
import { duplicateCandidates, manageLeads, whySame, type Lead, type LeadStore } from '../leads';
import { readFeed } from '../opportunities';
import { registrableDomain } from '../site-domain';
import { windowDays } from '../task-spec';

const lead = (id: string, more: Partial<Lead> = {}): Lead => ({ id, stage: 'new', notes: [], createdAt: '2026-12-25T00:00:00Z', updatedAt: '2026-12-25T00:00:00Z', ...more });
const store = (leads: Lead[]): LeadStore & { leads: Lead[] } => {
  const s = { leads, get: async () => structuredClone(s.leads), set: async (l: Lead[]) => void (s.leads = structuredClone(l)) };
  return s;
};
const signal = new AbortController().signal;

describe('lead book', () => {
  it('undoes a merge and keeps what was written since', async () => {
    const s = store([lead('A', { name: 'Ann', company: 'North' }), lead('B', { name: 'Bob', email: 'bob@north.example', notes: [{ at: 'x', text: 'met' }] })]);
    await manageLeads({ action: 'merge', ids: ['A', 'B'] }, s);
    expect(s.leads.map(l => [l.id, l.email])).toEqual([['A', 'bob@north.example']]);
    await manageLeads({ action: 'update', leads: [{ id: 'A', note: 'called' }] }, s);
    const r = await manageLeads({ action: 'unmerge', ids: ['A'] }, s);
    expect(r.isError).toBe(false);
    expect(s.leads.map(l => l.id)).toEqual(['A', 'B']);
    expect(s.leads[0]!.email).toBeUndefined();
    expect(s.leads[0]!.notes.map(n => n.text)).toEqual(['called']);
    expect(s.leads[1]).toMatchObject({ email: 'bob@north.example', notes: [{ text: 'met' }] });
    expect((await manageLeads({ action: 'unmerge', ids: ['A'] }, s)).isError).toBe(true);
  });

  it('notices names one letter or a space apart, as a candidate only', () => {
    expect(whySame(lead('1', { company: 'Brightpath Studio Ltd' }), lead('2', { company: 'Brightpth Studio' }))).toMatch(/one letter/);
    expect(whySame(lead('1', { company: 'Northwind' }), lead('2', { company: 'North wind' }))).toMatch(/one letter/);
    expect(whySame(lead('1', { company: 'Acme' }), lead('2', { company: 'Acne' }))).toBe('');
    expect(duplicateCandidates([lead('1', { company: 'Brightpath Studio' }), lead('2', { company: 'Other' }), lead('3', { company: 'Brightpth Studio' })])).toContain('1 + 3');
  });

  it('finds duplicates in a book of 10,000 leads in seconds', () => {
    const all = Array.from({ length: 10_000 }, (_, i) => lead(`L${i}`, { company: `Firm${i} Digital Agency`, website: `https://firm${i === 9_999 ? 0 : i}.example` }));
    const started = Date.now();
    expect(duplicateCandidates(all)).toContain('L0 + L9999: same website');
    expect(Date.now() - started).toBeLessThan(20_000);
  }, 30_000);

  it('puts the best match first and forgives a typo', async () => {
    const s = store([lead('A', { company: 'Oak', fit: 'wants a florist' }), lead('B', { company: 'Rose Florist' }), lead('C', { company: 'Steel' })]);
    const r = await manageLeads({ action: 'list', query: 'florst' }, s);
    expect(r.text).toContain('2 of 3');
    expect(r.text.indexOf('B [new]')).toBeLessThan(r.text.indexOf('A [new]'));
  });

  it('keeps each lead as its own record, in order, and moves an old book once', async () => {
    globalThis.indexedDB = new IDBFactory();
    let old: Lead[] | undefined = [lead('L2'), lead('L10'), lead('L1')];
    const place = { get: async () => old, remove: async () => void (old = undefined) };
    const t = new LeadTable<Lead>(place);
    expect((await t.get()).map(l => l.id)).toEqual(['L2', 'L10', 'L1']);
    expect(old).toBeUndefined();
    const all = await t.get();
    all[1]!.name = 'Ten';
    await t.set([...all.slice(1), lead('L0')]);
    const again = new LeadTable<Lead>(place);
    expect((await again.get()).map(l => [l.id, l.name])).toEqual([['L10', 'Ten'], ['L1', undefined], ['L0', undefined]]);
  });
});

describe('feeds', () => {
  const answer = (pages: Record<string, { body: string | Uint8Array<ArrayBuffer>; type?: string }>) => (async (u: string) => {
    const p = pages[String(u)];
    return p ? new Response(p.body, { headers: { 'content-type': p.type ?? 'text/xml' } }) : new Response('', { status: 404 });
  }) as unknown as typeof fetch;
  const rss = (title: string, link: string) => `<rss><channel><item><title>${title}</title><link>${link}</link></item></channel></rss>`;

  it('reads a feed in its own alphabet', async () => {
    const cyrillic = new Uint8Array([...`<?xml version="1.0" encoding="windows-1251"?><rss><channel><item><title>`].map(c => c.charCodeAt(0)).concat([0xcf, 0xf0, 0xe8, 0xe2, 0xe5, 0xf2], [...'</title><link>https://a.example/1</link></item></channel></rss>'].map(c => c.charCodeAt(0))));
    expect((await readFeed('https://a.example/f', answer({ 'https://a.example/f': { body: cyrillic } }), { signal }))[0]!.title).toBe('Привет');
  });

  it('reads the feeds of a list, and one that fails loses only itself', async () => {
    const posts = await readFeed('https://l.example/list.opml', answer({
      'https://l.example/list.opml': { body: '<opml version="2.0"><body><outline xmlUrl="https://a.example/f"/><outline xmlUrl="https://gone.example/f"/><outline xmlUrl="https://b.example/f"/></body></opml>' },
      'https://a.example/f': { body: rss('One', 'https://a.example/1') }, 'https://b.example/f': { body: rss('Two', 'https://b.example/2') },
    }), { signal });
    expect(posts.map(p => p.title).sort()).toEqual(['One', 'Two']);
  });

  it('reads a feed whose names carry a prefix of their own', async () => {
    const body = '<a:feed xmlns:a="http://www.w3.org/2005/Atom" xmlns:who="http://purl.org/dc/elements/1.1/"><a:entry><a:title>Need an editor</a:title><a:link href="https://a.example/9"/><who:creator>Ann</who:creator></a:entry></a:feed>';
    expect((await readFeed('https://a.example/f', answer({ 'https://a.example/f': { body } }), { signal }))[0]).toMatchObject({ title: 'Need an editor', url: 'https://a.example/9', author: 'Ann' });
  });
});

describe('source health', () => {
  beforeEach(() => vi.resetModules());
  it('keeps a rest a server asked for across a restart', async () => {
    const kept: Record<string, unknown> = {};
    vi.stubGlobal('chrome', { storage: { local: { get: async (k: string) => ({ [k]: kept[k] }), set: async (v: object) => void Object.assign(kept, v) } } });
    const busy = (async () => new Response('', { status: 429, headers: { 'retry-after': '1' } })) as unknown as typeof fetch;
    const first = await import('../source-health');
    await first.resilientFetch('https://busy.example/x', { signal }, { attempts: 1, fetcher: busy }).catch(() => undefined);
    vi.resetModules();
    const second = await import('../source-health');
    const rests = Object.values(kept)[0] as Record<string, { restUntil: number }>;
    rests['busy.example']!.restUntil = Date.now() + 60_000;
    const asked = vi.fn();
    await expect(second.resilientFetch('https://busy.example/x', { signal }, { attempts: 1, fetcher: asked as never })).rejects.toThrow(/resting/);
    expect(asked).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('exact domains and named days', () => {
  it('groups hosts by their owner', () => {
    expect(['shop.example.co.uk', 'a.b.example.com', 'www.city.kawasaki.jp', 'ann.github.io', 'x.com.pk'].map(registrableDomain)).toEqual(['example.co.uk', 'example.com', 'city.kawasaki.jp', 'ann.github.io', 'x.com.pk']);
    expect(registrableDomain('localhost')).toBeUndefined();
  });
  it('reads the day a request starts from', () => {
    const now = new Date(2026, 11, 25, 12); // a Friday
    expect(windowDays('buyers since Monday', now)).toBe(5);
    expect(windowDays('posted after 20 December', now)).toBe(6);
    expect(windowDays('from Dec 1st, 2026 please', now)).toBe(25);
    expect(windowDays('since 2026-12-24', now)).toBe(2);
    expect(windowDays('clients from Germany', now)).toBeUndefined();
    expect(windowDays('clients from the market', now)).toBeUndefined();
  });
});
