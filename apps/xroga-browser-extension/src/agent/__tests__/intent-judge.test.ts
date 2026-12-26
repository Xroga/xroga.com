import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parseJudged, intentPrompt } from '../intent-judge';
import { findOpportunities, resetOpportunityCache } from '../opportunities';

describe('buyer intent', () => {
  it('reads one line per post and leaves unreadable ones unjudged', () => {
    const out = parseJudged('1|92|asks_for_service|wants a new shop site\nnoise\n3|5|seller|agency advertising\n2|50|bogus_kind|x', 3);
    expect(out[0]).toEqual({ intent: 92, kind: 'asks_for_service', reason: 'wants a new shop site' });
    expect(out[1]).toBeNull();
    expect(out[2]?.kind).toBe('seller');
    const loose = parseJudged('1|wants to buy a website for their bakery|asks_for_service|Requests a bakery site\n2. seller | 7 | advertising', 2);
    expect(loose[0]).toEqual({ intent: 85, kind: 'asks_for_service', reason: 'wants to buy a website for their bakery' });
    expect(loose[1]).toEqual({ intent: 7, kind: 'seller', reason: 'advertising' });
    expect(intentPrompt([{ source: 'reddit', title: 'T', text: 'x'.repeat(2000) }]).length).toBeLessThan(900);
  });

  const now = () => Date.parse('2026-12-17T00:00:00Z');
  const fake = vi.fn(async () => new Response(JSON.stringify({ hits: [
    { objectID: '1', title: 'Need a web designer for my bakery site', story_text: 'budget 2k', author: 'a', created_at: '2026-12-15T00:00:00Z' },
    { objectID: '2', title: 'I build web designer portfolios, hire me', story_text: 'web designer for hire', author: 'b', created_at: '2026-12-15T00:00:00Z' },
  ] }), { status: 200 }));
  beforeEach(() => resetOpportunityCache());

  it('puts buyers first and counts the posts set aside by kind', async () => {
    const judge = vi.fn(async (_offer: string, posts: Array<{ title: string }>) =>
      posts.map(p => (p.title.startsWith('Need') ? { intent: 90, kind: 'asks_for_service' as const, reason: 'asks for a site' } : { intent: 5, kind: 'seller' as const, reason: 'offers the service' })));
    const out = await findOpportunities({ queries: ['web designer'], sources: ['hackernews'], offer: 'website design' }, { signal: new AbortController().signal, fetch: fake as never, wrap: t => t, now, judge });
    expect(judge).toHaveBeenCalledTimes(1);
    expect(out.text).toContain('intent 90 · asks for service: asks for a site');
    expect(out.text).toContain('set aside: 1 seller');
    expect(out.text).not.toContain('hire me');
  });
});

describe('source memory', () => {
  const now = () => Date.parse('2026-12-17T00:00:00Z');
  beforeEach(() => resetOpportunityCache());

  it('does not ask a refused source again in the same task, and remembers what each source gave', async () => {
    const fetch = vi.fn(async (url: string) =>
      url.includes('bsky') ? new Response('{}', { status: 403 })
        : new Response(JSON.stringify({ hits: [{ objectID: '1', title: 'Need a web designer', story_text: '', author: 'a', created_at: '2026-12-15T00:00:00Z' }] }), { status: 200 }));
    let saved: Record<string, { searches: number; found: number; buyers: number; refused: number }> = { hackernews: { searches: 3, found: 9, buyers: 2, refused: 0 } };
    const stats = { read: async () => saved, write: async (n: typeof saved) => { saved = n; } };
    const refused = new Map<string, string>();
    const deps = { signal: new AbortController().signal, fetch: fetch as never, wrap: (t: string) => t, now, refused, stats };
    const first = await findOpportunities({ queries: ['web designer'] }, deps);
    expect(first.text).toContain('bluesky (refused the request (403))');
    expect(first.text).toContain('past hunts on this device: hackernews 2 buyers/9 posts in 3 searches');
    expect(saved.bluesky?.refused).toBe(1);
    expect(saved.hackernews?.searches).toBe(4);
    fetch.mockClear();
    const second = await findOpportunities({ queries: ['web developer'] }, deps);
    expect(fetch.mock.calls.some(([u]) => String(u).includes('bsky'))).toBe(false);
    expect(second.text).toContain('not asked again');
  });
});

describe('judging without an offer', () => {
  const now = () => Date.parse('2026-12-17T00:00:00Z');
  beforeEach(() => resetOpportunityCache());
  it("uses the person's request when the call names no offer", async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ hits: [{ objectID: '1', title: 'Need a web designer', story_text: '', author: 'a', created_at: '2026-12-15T00:00:00Z' }] }), { status: 200 }));
    const judge = vi.fn(async (_o: string, posts: unknown[]) => posts.map(() => ({ intent: 88, kind: 'asks_for_service' as const, reason: 'asks' })));
    const out = await findOpportunities({ queries: ['web designer'], sources: ['hackernews'] }, { signal: new AbortController().signal, fetch: fetch as never, wrap: t => t, now, judge, request: 'find me 50 clients who need a website' });
    expect(judge.mock.calls[0]?.[0]).toBe('find me 50 clients who need a website');
    expect(out.text).toContain('intent 88');
  });
});

describe('reading the numbers the model gives', () => {
  it('takes a reply counted from 0, or counted on from an earlier batch, as this batch in order', () => {
    const fromZero = parseJudged('0|90|asks_for_service|wants a site\n1|5|seller|offers sites\n2|5|unrelated|other', 3);
    expect(fromZero.map(j => j?.kind)).toEqual(['asks_for_service', 'seller', 'unrelated']);
    const goesOn = parseJudged('51|90|asks_for_service|wants a site\n52|5|seller|offers sites\n53|5|unrelated|other', 3);
    expect(goesOn.map(j => j?.kind)).toEqual(['asks_for_service', 'seller', 'unrelated']);
    const normal = parseJudged('2|5|seller|offers sites\n1|90|asks_for_service|wants a site', 3);
    expect(normal.map(j => j?.kind)).toEqual(['asks_for_service', 'seller', undefined]);
  });

  it('takes the site an author names as their own apart from the reason', () => {
    expect(parseJudged('1|90|asks_for_service|wants a shop rebuilt|site=acme-shop.com', 1)[0]).toEqual({ intent: 90, kind: 'asks_for_service', reason: 'wants a shop rebuilt', site: 'acme-shop.com' });
  });
});
