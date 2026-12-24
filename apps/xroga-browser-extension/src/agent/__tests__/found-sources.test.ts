import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findOpportunities, readFeed, resetOpportunityCache, scriptOf, type SourceStats } from '../opportunities';
import { parseJudged } from '../intent-judge';

const now = () => Date.parse('2026-12-17T00:00:00Z');
const base = (fetch: unknown) => ({ signal: new AbortController().signal, fetch: fetch as never, wrap: (t: string) => t, now });

describe('places found for the business', () => {
  beforeEach(() => resetOpportunityCache());

  it('searches any Discourse forum it is given', async () => {
    const fetch = vi.fn(async (url: string) =>
      url.startsWith('https://forum.example.org/search.json')
        ? new Response(JSON.stringify({ posts: [{ id: 1, username: 'sam', blurb: 'We need a Shopify developer for checkout changes', created_at: '2026-12-15T00:00:00Z', post_number: 1, topic_id: 7 }], topics: [{ id: 7, title: 'Looking for a Shopify developer' }] }), { status: 200 })
        : new Response('{}', { status: 200 }));
    const out = await findOpportunities({ queries: ['shopify developer'], sources: ['hackernews'], forums: ['forum.example.org'] }, base(fetch));
    expect(fetch.mock.calls.some(([u]) => String(u).includes('after%3A2026-'))).toBe(true);
    expect(out.text).toContain('https://forum.example.org/t/7/1');
    expect(out.text).toContain('forum forum.example.org');
  });

  it("reads a site's feed from the link its page names", async () => {
    const fetch = vi.fn(async (url: string) => {
      if (url === 'https://blog.example.com/') return new Response('<html><head><link rel="alternate" type="application/rss+xml" href="/rss"></head></html>', { status: 200 });
      if (url === 'https://blog.example.com/rss') return new Response('<rss><channel><item><title>Need a video editor &amp; motion designer</title><link>https://blog.example.com/p/1</link><pubDate>Mon, 15 Dec 2026 10:00:00 GMT</pubDate><description><![CDATA[Monthly contract for our channel]]></description></item></channel></rss>', { status: 200 });
      return new Response('', { status: 404 });
    });
    const posts = await readFeed('https://blog.example.com/', fetch as never, { signal: new AbortController().signal });
    expect(posts[0]).toMatchObject({ title: 'Need a video editor & motion designer', url: 'https://blog.example.com/p/1', posted: '2026-12-15' });
  });

  it('leaves out a UK tender whose bids have closed', async () => {
    const release = (id: string, end: string) => ({ id, date: '2026-12-15T00:00:00Z', tender: { title: `Website redesign ${id}`, description: 'website', tenderPeriod: { endDate: end } }, buyer: { id: 'b', name: 'Council' }, parties: [] });
    const fetch = vi.fn(async () => new Response(JSON.stringify({ releases: [release('open0000-0000-0000-0000-000000000000', '2099-01-01T00:00:00Z'), release('closed00-0000-0000-0000-000000000000', '2020-01-01T00:00:00Z')] }), { status: 200 }));
    const out = await findOpportunities({ queries: ['website'], sources: ['uktenders'] }, base(fetch));
    expect(out.text).toContain('Website redesign open');
    expect(out.text).not.toContain('Website redesign closed');
  });

  it('reads every Find a Tender page by its cursor, with the buyer contact, and skips closed ones', async () => {
    const rel = (id: string, end: string, title: string) => ({ id, date: '2026-12-15T00:00:00Z', tender: { title, description: `A new website for ${title}`, status: 'active', tenderPeriod: { endDate: end } },
      parties: [{ name: 'Dundee Council', roles: ['buyer'], contactPoint: { email: 'buy@dundee.gov.uk' } }] });
    const fetch = vi.fn(async (url: string) => url.includes('cursor=2')
      ? new Response(JSON.stringify({ releases: [rel('2-2026', '2099-01-01T00:00:00Z', 'Library booking portal')], links: {} }), { status: 200 })
      : new Response(JSON.stringify({ releases: [rel('1-2026', '2099-01-01T00:00:00Z', 'Council website rebuild'), rel('9-2026', '2020-01-01T00:00:00Z', 'Harbour signage refresh')], links: { next: 'https://www.find-tender.service.gov.uk/api/1.0/ocdsReleasePackages?cursor=2' } }), { status: 200 }));
    const out = await findOpportunities({ queries: ['website'], sources: ['findtender'] }, base(fetch));
    expect(out.text).toContain('Council website rebuild');
    expect(out.text).toContain('Library booking portal');
    expect(out.text).not.toContain('Harbour signage');
    expect(out.text).toContain('buy@dundee.gov.uk');
  });

  it('remembers a forum it found, with its address, e-mails and writing system, and offers it next time', async () => {
    let kept: SourceStats = {};
    const stats = { read: async () => kept, write: async (n: SourceStats) => { kept = n; } };
    const fetch = vi.fn(async (url: string) =>
      url.startsWith('https://forum.example.de/search.json')
        ? new Response(JSON.stringify({ posts: [{ id: 1, username: 'jan', blurb: 'Wir suchen eine Agentur für unseren Shop. Kontakt: jan@laden.de', created_at: '2026-12-15T00:00:00Z', post_number: 1, topic_id: 3 }], topics: [{ id: 3, title: 'Agentur gesucht' }] }), { status: 200 })
        : new Response('{}', { status: 200 }));
    await findOpportunities({ queries: ['agentur'], sources: ['hackernews'], forums: ['https://forum.example.de'] }, { ...base(fetch), stats });
    expect(kept['forum forum.example.de']).toMatchObject({ address: 'https://forum.example.de', found: 1, withEmail: 1, scripts: ['Latin'], newestPost: '2026-12-15', lastExploredAt: '2026-12-17' });
    resetOpportunityCache();
    const again = await findOpportunities({ queries: ['shop'], sources: ['hackernews'] }, { ...base(fetch), stats });
    expect(again.text).toContain('forum forum.example.de <https://forum.example.de>');
    expect(scriptOf('हमें एक वेबसाइट चाहिए')).toBe('Devanagari');
  });

  it('reads a source that refused the plain request in a real tab of the person\'s browser', async () => {
    const fetch = vi.fn(async () => new Response('', { status: 429 }));
    const opened: string[] = [];
    const inTab = async (url: string) => {
      opened.push(url);
      return { data: { children: [{ data: { title: 'Need a web developer for my bakery', selftext: 'Budget 2k, email me at sam@bakery.example', subreddit_name_prefixed: 'r/forhire', permalink: '/r/forhire/1', author: 'sam', created_utc: Date.parse('2026-12-16T00:00:00Z') / 1000 } }] } };
    };
    const out = await findOpportunities({ queries: ['web developer'], sources: ['reddit'] }, { ...base(fetch), inTab });
    expect(opened[0]).toContain('reddit.com/search.json');
    expect(out.text).toContain('sam@bakery.example');
    expect(out.text).not.toContain('not read: reddit');
  });

  it('says what the search has done as each source answers', async () => {
    const lines: string[] = [];
    const fetch = vi.fn(async () => new Response('', { status: 500 }));
    await findOpportunities({ queries: ['web developer'], sources: ['reddit', 'hackernews'] }, { ...base(fetch), progress: line => lines.push(line) });
    expect(lines).toHaveLength(2);
    expect(lines[1]).toMatch(/^2 of 2 searches answered · 0 posts · /);
  });

  it('keeps every post that did not fit and shows the rest with more, without searching again', async () => {
    const hits = Array.from({ length: 100 }, (_, i) => ({ objectID: String(i), title: `Need a shopify developer for store ${i}`, story_text: `We need a shopify developer to rebuild store number ${i}. ${'Details of the work. '.repeat(30)}`, author: `a${i}`, created_at: '2026-12-15T00:00:00Z' }));
    const fetch = vi.fn(async () => new Response(JSON.stringify({ hits }), { status: 200 }));
    const deps = { ...base(fetch), shown: new Set<string>(), waiting: new Map<string, unknown>() };
    const first = await findOpportunities({ queries: ['shopify developer'], sources: ['hackernews'], perSource: 100 }, deps);
    const shownFirst = deps.shown.size;
    expect(shownFirst).toBeGreaterThan(0);
    expect(shownFirst).toBeLessThan(100);
    expect(first.text).toContain(`${100 - shownFirst} more found are kept for this task`);
    const calls = fetch.mock.calls.length;
    const seen = new Set<string>();
    for (let page = 0; page < 20 && deps.shown.size < 100; page++) {
      const more = await findOpportunities({ more: true }, deps);
      for (const m of more.text.matchAll(/item\?id=(\d+)/g)) seen.add(m[1]!);
    }
    expect(fetch.mock.calls.length).toBe(calls);
    expect(deps.shown.size).toBe(100);
    expect(seen.size).toBe(100 - shownFirst);
    expect((await findOpportunities({ more: true }, deps)).text).toContain('every post found in this task has been shown');
  });

  it('reads the suspicious kind', () => {
    expect(parseJudged('1|4|suspicious|asks applicants to pay a fee', 1)[0]?.kind).toBe('suspicious');
  });

  it('hands the buyer judge every post a site search returned, however it is worded, and keeps only those judged buyers', async () => {
    const forum = (blurb: string, id: number) => ({ id, username: `u${id}`, blurb, created_at: '2026-12-15T00:00:00Z', post_number: 1, topic_id: id });
    const fetch = vi.fn(async (url: string) =>
      url.startsWith('https://forum.example.org/search.json')
        ? new Response(JSON.stringify({ posts: [forum('Anyone who can make a site for my bakery? Paying.', 1), forum('Selling my old bicycle, barely used', 2)], topics: [] }), { status: 200 })
        : new Response('{}', { status: 200 }));
    const judge = vi.fn(async (_offer: string, posts: Array<{ text: string }>) => posts.map(p => (/bakery/.test(p.text) ? { intent: 90, kind: 'asks_for_service' as const, reason: 'asks for a site' } : { intent: 2, kind: 'unrelated' as const, reason: 'sells a bicycle' })));
    const out = await findOpportunities(
      { queries: ['need a website built for my business'], sources: ['hackernews'], forums: ['forum.example.org'], offer: 'website design and build for small businesses' },
      { ...base(fetch), judge: judge as never },
    );
    expect(out.text).toContain('https://forum.example.org/t/1/1');
    expect(out.text).not.toContain('bicycle');
  });
});
