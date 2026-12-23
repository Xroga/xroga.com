import { beforeEach, describe, expect, it, vi } from 'vitest';
import { findOpportunities, readFeed, resetOpportunityCache } from '../opportunities';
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

  it('reads the suspicious kind', () => {
    expect(parseJudged('1|4|suspicious|asks applicants to pay a fee', 1)[0]?.kind).toBe('suspicious');
  });
});
