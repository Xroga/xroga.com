import { beforeEach, describe, expect, it, vi } from 'vitest';
import { collectPosts, findOpportunities, placeMemory, readFeed, resetOpportunityCache, scriptOf, type SourceStats } from '../opportunities';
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

  it('follows a reply to the person who opened the thread, and never lists the one who answered', async () => {
    const fetch = vi.fn(async (url: string) =>
      url.startsWith('https://forum.example.org/search.json')
        ? new Response(JSON.stringify({ posts: [{ id: 5, username: 'agency_bob', blurb: 'I am a Shopify developer, I reviewed your store', created_at: '2026-12-15T00:00:00Z', post_number: 4, topic_id: 9 }], topics: [{ id: 9, title: 'No sales, need a Shopify developer' }] }), { status: 200 })
        : url === 'https://forum.example.org/t/9.json'
          ? new Response(JSON.stringify({ title: 'No sales, need a Shopify developer', post_stream: { posts: [{ post_number: 1, username: 'shop_ana', cooked: '<p>Our Shopify store gets visits and no sales, we need a developer</p>', created_at: '2026-12-14T00:00:00Z' }] } }), { status: 200 })
          : new Response('{}', { status: 200 }));
    const out = await findOpportunities({ queries: ['shopify developer'], sources: ['hackernews'], forums: ['forum.example.org'] }, base(fetch));
    expect(out.text).toContain('https://forum.example.org/t/9/1');
    expect(out.text).toContain('shop_ana');
    expect(out.text).not.toContain('agency_bob');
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

  const buyer = { intent: 90, kind: 'asks_for_service' as const, reason: 'asks' };
  const forumPost = (id: number, blurb: string, username = `u${id}`) => ({ id, username, blurb, created_at: '2026-12-15T00:00:00Z', post_number: 1, topic_id: id });

  it('reads the profiles only of authors whose posts passed the judge', async () => {
    const fetch = vi.fn(async (url: string) => new Response(JSON.stringify(url.includes('forum.example.org/search') ? { posts: [forumPost(1, 'need a site'), forumPost(2, 'I sell sites')], topics: [] } : {}), { status: 200 }));
    const read: string[] = [];
    await findOpportunities({ queries: ['site'], sources: ['hackernews'], forums: ['forum.example.org'], offer: 'websites' }, {
      ...base(fetch),
      judge: async (_o, posts) => posts.map(p => (/need/.test(p.text) ? buyer : { intent: 2, kind: 'seller' as const, reason: 'sells' })),
      authors: async posts => { read.push(...posts.map(p => p.author!)); return new Map(); },
    });
    expect(read).toEqual(['u1']);
  });

  it('counts one post found by several phrases once, and only the same words at another address as a copy', async () => {
    const fetch = vi.fn(async (url: string) => new Response(JSON.stringify(url.includes('forum.example.org/search') ? { posts: [forumPost(1, 'need a site built', 'sam'), forumPost(2, 'need a site built', 'sam')], topics: [] } : {}), { status: 200 }));
    const out = await findOpportunities({ queries: ['site', 'a site', 'site built'], sources: ['hackernews'], forums: ['forum.example.org'] }, base(fetch));
    expect(out.text).toContain('1 copies of the same post');
  });

  it("reads a community's feed when it answers no forum search", async () => {
    const fetch = vi.fn(async (url: string) =>
      url.includes('/search.json') ? new Response('no', { status: 404 })
      : url === 'https://blog.example.com' ? new Response('<link rel="alternate" type="application/rss+xml" href="/rss">', { status: 200 })
      : url === 'https://blog.example.com/rss' ? new Response('<rss><channel><item><title>Need a shopify developer</title><link>https://blog.example.com/p/1</link><pubDate>Mon, 15 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>', { status: 200 })
      : new Response('{}', { status: 200 }));
    const out = await findOpportunities({ queries: ['shopify developer'], sources: ['hackernews'], forums: ['https://blog.example.com'] }, base(fetch));
    expect(out.text).toContain('https://blog.example.com/p/1');
  });

  it('remembers which communities gave reachable buyers and offers those first', async () => {
    let kept: SourceStats = { 'forum a.test': { searches: 1, found: 9, buyers: 9, refused: 0, address: 'https://a.test' }, 'forum b.test': { searches: 1, found: 2, buyers: 2, refused: 0, address: 'https://b.test' } };
    const memory = placeMemory({ read: async () => kept, write: async n => void (kept = n) });
    await memory.add([{ place: 'forum a.test', asks: 40, mail: 1 }, { place: 'forum b.test', asks: 10, mail: 6 }, { place: 'reddit', asks: 5, mail: 5 }]);
    expect(await memory.best()).toEqual(['https://b.test', 'https://a.test']);
  });

  it('asks a source whose server failed once more, and gives it another call before leaving it out for the task', async () => {
    const hn = JSON.stringify({ hits: [{ objectID: '1', title: 'Need a web designer', story_text: '', author: 'a', created_at: '2026-12-15T00:00:00Z' }] });
    let n = 0;
    const flaky = vi.fn(async () => (++n === 1 ? new Response('', { status: 504 }) : new Response(hn, { status: 200 })));
    expect((await findOpportunities({ queries: ['web designer'], sources: ['hackernews'] }, base(flaky))).text).toContain('Need a web designer');
    const refused = new Map<string, string>();
    const down = vi.fn(async (url: string) => (url.includes('bsky') ? new Response('', { status: 504 }) : new Response(hn, { status: 200 })));
    const one = await findOpportunities({ queries: ['web designer'] }, { ...base(down), refused });
    expect(one.text).toContain('bluesky (its server failed twice (504))');
    expect(refused.has('bluesky')).toBe(false);
    await findOpportunities({ queries: ['web maker'] }, { ...base(down), refused });
    expect(refused.has('bluesky')).toBe(true);
  });

  const feedOf = async (body: string) => (await readFeed('https://f.test/feed', (async () => new Response(body, { status: 200 })) as never, { signal: new AbortController().signal }))[0]!;

  it("keeps the author's own address, the post's own link and its full text from an Atom entry and an RSS item", async () => {
    const atom = await feedOf('<feed><entry><title>Help wanted</title><link rel="replies" href="https://f.test/1/comments"/><link rel="alternate" href="https://f.test/1"/><author><name>Sam Lee</name><email>sam@shop.test</email></author><updated>2026-12-15T00:00:00Z</updated><summary>Short</summary><content>Longer text of the post</content></entry></feed>');
    expect(atom).toMatchObject({ url: 'https://f.test/1', author: 'Sam Lee' });
    expect(atom.text).toContain('Longer text of the post');
    expect(atom.text).toContain('sam@shop.test');
    const rss = await feedOf('<rss><channel><item><title>Need help</title><link>https://f.test/2</link><author>ana@bakery.test (Ana)</author><description>Cut</description><content:encoded><![CDATA[Cut and then the rest, write to me]]></content:encoded></item></channel></rss>');
    expect(rss).toMatchObject({ author: 'Ana' });
    expect(rss.text).toMatch(/the rest, write to me[\s\S]*ana@bakery\.test/);
  });

  it('reads a JSON Feed', async () => {
    expect(await feedOf('{"version":"https://jsonfeed.org/version/1.1","items":[{"id":"3","url":"https://f.test/3","title":"Need a designer","content_text":"for our shop","authors":[{"name":"Kim"}],"date_published":"2026-12-15T00:00:00Z"}]}')).toMatchObject({ url: 'https://f.test/3', author: 'Kim', text: 'for our shop' });
  });

  it('hands a hunt no post that nobody judged: an unread post is not a buyer', async () => {
    const fetch = async (url: string) =>
      url.startsWith('https://forum.example.org/search.json')
        ? new Response(JSON.stringify({ posts: [1, 2].map(n => ({ id: n, username: `u${n}`, blurb: `Need a Shopify developer ${n}`, created_at: '2026-12-15T00:00:00Z', post_number: 1, topic_id: n })), topics: [1, 2].map(n => ({ id: n, title: `Shop ${n}` })) }), { status: 200 })
        : new Response('{}', { status: 200 });
    const judge = async (_o: string, posts: Array<{ title: string }>) => posts.map(p => (p.title === 'Shop 1' ? { intent: 90, kind: 'asks_for_service' as const, reason: 'asks' } : null));
    const got = await collectPosts({ queries: ['shopify developer'], offer: 'Shopify work', sinceDays: 14, sources: ['hackernews'], communities: ['https://forum.example.org'] }, { ...base(fetch), judge } as never);
    expect(got.map(p => p.url)).toEqual(['https://forum.example.org/t/1/1']);
  });
});
