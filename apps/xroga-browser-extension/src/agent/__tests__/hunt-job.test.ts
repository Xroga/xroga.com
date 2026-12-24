import { describe, expect, it } from 'vitest';
import { huntLeads, type HuntDeps } from '../hunt-job';

const deps = (over: Partial<HuntDeps> = {}): HuntDeps & { saved: Array<Record<string, unknown>>; lines: string[] } => {
  const saved: Array<Record<string, unknown>> = [];
  const lines: string[] = [];
  return {
    saved,
    lines,
    signal: new AbortController().signal,
    progress: l => lines.push(l),
    towns: async r => (r === 'UK' ? ['London, UK', 'Leeds, UK', 'York, UK'] : []),
    businesses: async (place, kinds) =>
      place === 'UK' ? { error: 'MAP_UNAVAILABLE too large' } : { area: place, list: Array.from({ length: 10 }, (_, i) => ({ name: `${place} ${kinds[0]} ${i}`, website: `https://${place.split(',')[0]!.toLowerCase()}-${i}.test` })) },
    contacts: async sites => sites.map(s => ({ entry: s, site: s, emails: Number(s.match(/-(\d+)/)?.[1]) % 2 ? [] : [`hello@${new URL(s).host}`], phones: [], read: [`${s}/contact`] })),
    save: async leads => (saved.push(...leads), leads.length),
    known: async () => new Set(['london-0.test']),
    ...over,
  };
};

describe('hunt_leads', () => {
  it('opens a country into its towns, reads each site and stops at the count', async () => {
    const d = deps();
    const out = await huntLeads({ target: 7, places: ['UK'], kinds: ['shop=bakery'] }, d);
    expect(out.isError).toBe(false);
    expect(d.saved.length).toBe(7);
    expect(new Set(d.saved.map(l => l.email)).size).toBe(7);
    expect(d.saved.every(l => String(l.email).startsWith('hello@'))).toBe(true);
    expect(d.saved.some(l => l.website === 'https://london-0.test')).toBe(false);
    expect(out.text).toMatch(/Done: 7 new leads/);
    expect(d.lines.some(l => /of 7 leads saved/.test(l))).toBe(true);
  });

  it('says how far it got when the places run out, and keeps what it saved', async () => {
    const d = deps();
    const out = await huntLeads({ target: 500, places: ['Leeds, UK'], kinds: ['shop=bakery'] }, d);
    expect(d.saved.length).toBe(5);
    expect(out.text).toMatch(/5 of 500 new leads saved/);
  });

  it('saves buyers from demand posts first, with their words and date', async () => {
    const d = deps({ posts: async () => [{ source: 'reddit', title: 'Need a website for my cafe', text: 'Email me at owner@cafe.test', url: 'https://reddit.com/r/x/1', author: 'cafeowner', posted: '2026-12-22' }] });
    await huntLeads({ target: 1, queries: ['need a website'] }, d);
    expect(d.saved[0]).toMatchObject({ email: 'owner@cafe.test', intent: 'explicit', publishedAt: '2026-12-22' });
  });

  it('reaches an ask with no address through its author\'s profile: the bio e-mail, else the site the bio links', async () => {
    const posts = [
      { source: 'hackernews', title: 'Looking for a web developer', text: 'We need a new site', url: 'https://news.ycombinator.com/item?id=1', author: 'jane', posted: '2026-12-20' },
      { source: 'bluesky', title: '', text: 'need google ads help', url: 'https://bsky.app/profile/bob/post/2', author: 'bob', posted: '2026-12-21' },
      { source: 'reddit', title: 'anyone build shopify stores?', text: 'dm me', url: 'https://reddit.com/r/x/3', author: 'quiet', posted: '2026-12-22' },
    ];
    const d = deps({
      posts: async () => posts,
      authors: async () => new Map([
        ['hackernews:jane', { profile: 'https://news.ycombinator.com/user?id=jane', emails: ['jane@acme.test'], sites: [] }],
        ['bluesky:bob', { profile: 'https://bsky.app/profile/bob', emails: [], sites: ['https://bobshop-2.test'] }],
      ]),
      contacts: async sites => sites.map(s => ({ entry: s, site: s, emails: s.includes('bobshop') ? ['hello@bobshop-2.test'] : [], phones: [], read: [`${s}/contact`] })),
    });
    const out = await huntLeads({ target: 3, queries: ['need a website'], onlyAsking: true }, d);
    const by = (n: string) => d.saved.find(l => l.name === n);
    expect(by('jane')).toMatchObject({ email: 'jane@acme.test', emailSource: 'https://news.ycombinator.com/user?id=jane', intent: 'explicit' });
    expect(by('bob')).toMatchObject({ email: 'hello@bobshop-2.test', website: 'https://bobshop-2.test', emailSource: 'https://bobshop-2.test/contact' });
    expect(by('quiet')).toMatchObject({ route: expect.stringMatching(/reply under the post or send a chat message to u\/quiet/) });
    expect(out.text).toMatch(/of 3 authors whose posts held no address, 1 had one in their profile bio and 1 on a website their profile links/);
  });

  it('takes the named countries in turn, so a count met early still spans each of them', async () => {
    const d = deps({ towns: async r => (r === 'UK' ? ['London, UK', 'Leeds, UK', 'York, UK'] : r === 'USA' ? ['Austin, USA', 'Boston, USA', 'Denver, USA'] : []) });
    await huntLeads({ target: 6, places: ['USA', 'UK'], kinds: ['shop=bakery'] }, d);
    const places = new Set(d.saved.map(l => String(l.fit).split(' in ')[1]));
    expect([...places].some(p => p.endsWith('USA'))).toBe(true);
    expect([...places].some(p => p.endsWith('UK'))).toBe(true);
  });
});
