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
});
