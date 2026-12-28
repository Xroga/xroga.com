import { describe, expect, it, vi } from 'vitest';
import type { Judged } from '../intent-judge';
import { DIRECT_KINDS } from '../task-spec';
import { authorPart, boardTopics, dateInHtml, dateInUrl, dateInWords, placeOf, webHits, webPosts, type WebDeps } from '../hunt-web';

const NOW = Date.UTC(2026, 11, 24, 12);
const today = new Date().toISOString().slice(0, 10);
const snowflake = (ms: number, epoch = 0) => String(BigInt(ms - epoch) << 22n);
const buyer: Judged = { intent: 90, kind: 'asks_for_service', reason: 'asks' };
const seller: Judged = { intent: 5, kind: 'seller', reason: 'sells' };

const deps = (over: Partial<WebDeps> = {}): WebDeps => ({
  signal: new AbortController().signal,
  search: async () => [],
  html: async () => null,
  tab: async () => null,
  judge: async (_o, posts) => posts.map(p => (/need|help/i.test(p.text || p.title) ? buyer : seller)),
  allowed: () => true,
  ...over,
});
const ask = { queries: ['ads help'], offer: 'Google Ads management', sinceDays: 7, accept: DIRECT_KINDS };
const page = (body: string, head = '') => ({ url: 'https://board.test/1', html: `<html><head>${head}</head><body><article>${body.padEnd(400, ' x')}</article></body></html>` });

describe('when a found page was posted', () => {
  it('reads the time inside LinkedIn and X addresses, search snippets and page data', () => {
    expect(dateInUrl(`https://www.linkedin.com/posts/ana_need-help-activity-${snowflake(NOW)}-ab1`)).toBe('2026-12-24');
    expect(dateInUrl(`https://x.com/ana/status/${snowflake(NOW, 1_288_834_974_657)}`)).toBe('2026-12-24');
    expect(dateInUrl('https://shop.test/post/123')).toBeUndefined();
    expect(dateInWords('3 days ago · our ads stopped', NOW)).toBe('2026-12-21');
    expect(dateInWords('Dec 20, 2026 — we need', NOW)).toBe('2026-12-20');
    expect(dateInWords('our 24 stores')).toBeUndefined();
    expect(dateInHtml('<script type="application/ld+json">{"datePublished":"2026-12-19T08:00:00Z"}</script>')).toBe('2026-12-19');
    expect(dateInHtml('<time datetime="2026-12-18">')).toBe('2026-12-18');
  });

  it('names the author the address gives', () => {
    expect(placeOf('https://www.linkedin.com/posts/ana-lee_need-help-activity-1')).toEqual({ source: 'linkedin.com', author: 'ana-lee' });
    expect(placeOf('https://old.reddit.com/r/ppc/comments/1/x', 'posted by u/shop_owner 2 days ago')).toEqual({ source: 'reddit', author: 'shop_owner' });
  });
});

describe('a round on the open web', () => {
  it('opens only results that may hold a buyer, and keeps the ones whose page really does', async () => {
    const html = vi.fn(async (url: string) => (url.endsWith('/1') ? page('We need help, our Google Ads were disapproved. ads@shop.test') : page('We are an agency selling packages')));
    const out = await webPosts(ask, deps({
      html,
      search: async () => [{ title: 'Need help with ads', url: 'https://board.test/1' }, { title: 'Best agency packages', url: 'https://board.test/2' }, { title: 'Need help', url: 'https://board.test/3' }],
    }), new Set());
    expect(html.mock.calls.map(c => c[0])).toEqual(['https://board.test/1', 'https://board.test/3']);
    expect(out.map(p => p.url)).toEqual(['https://board.test/1']);
    expect(out[0]!.text).toContain('ads@shop.test');
  });

  it("reads a page the site does not serve in the background in the person's own tab, and leaves a human check alone", async () => {
    const tab = vi.fn(async (url: string) => (url.includes('walled') ? 'We need help with Meta Ads, posted 2 days ago' : 'Verify you are human by completing the action below'));
    const out = await webPosts(ask, deps({ tab, search: async () => [{ title: 'Need ads help', url: 'https://walled.test/1' }, { title: 'Need ads help', url: 'https://checked.test/2' }] }), new Set());
    expect(tab).toHaveBeenCalledTimes(2);
    expect(out.map(p => p.url)).toEqual(['https://walled.test/1']);
  });

  it('leaves marketplace projects out of a request for direct clients, and keeps them when the request accepts them', async () => {
    const judge: WebDeps['judge'] = async (_o, posts) => posts.map(() => ({ intent: 80, kind: 'marketplace_project', reason: 'a listed project' }));
    const d = deps({ judge, html: async () => page('We need help with ads, bids close Friday'), search: async () => [{ title: 'Ads project', url: 'https://bids.test/1' }] });
    expect(await webPosts(ask, d, new Set())).toEqual([]);
    expect(await webPosts({ ...ask, accept: ['marketplace_project'] }, d, new Set())).toHaveLength(1);
  });

  it('drops posts older than the window and never reads one address twice in a hunt', async () => {
    const html = vi.fn(async () => page('We need help with ads', '<meta property="article:published_time" content="2020-01-01">'));
    const seen = new Set<string>();
    const d = deps({ html, search: async () => [{ title: 'Need help', url: 'https://board.test/1' }] });
    expect(await webPosts(ask, d, seen)).toEqual([]);
    await webPosts(ask, d, seen);
    expect(html).toHaveBeenCalledTimes(1);
  });

  it("never takes an address from someone's reply for the buyer's", () => {
    const text = `We need help with our ads. ${'More about the shop. '.repeat(40)} REPLY: hire me, seller@agency.test`;
    expect(authorPart('<html></html>', text)).not.toContain('seller@agency.test');
    expect(authorPart('<script>{"@type":"DiscussionForumPosting","text":"We need help with our ads for the shop, write to owner@shop.test"}</script>', text)).toContain('owner@shop.test');
  });

  it("searches through the browser's own tool, all phrases in one call, inside the window", async () => {
    const call = vi.fn(async () => ({ ok: true, text: '', data: { searches: [{ hits: [{ title: today, url: 'https://a.test' }] }, { hits: [{ title: today, url: 'https://a.test' }] }] } }));
    expect(await webHits({ call } as never, new AbortController().signal)(['one', 'two'], 14)).toHaveLength(1);
    expect(call).toHaveBeenCalledWith('web_search', { query: 'one', more: ['two'], limit: 20, days: 14 }, expect.anything());
  });
});

describe('a community without an open search or feed', () => {
  const list = '<a href="/">Home</a><a href="/discussions/latest">Latest</a>';
  const topics = '<a href="/threads/need-help-with-my-meta-ads.1/">Need help with my Meta Ads</a><a href="/threads/our-agency-offers.2/">Our agency offers packages</a><a href="https://other.test/x/y">Another site entirely here</a>';

  it('is read from its own list of newest topics, and the topics that may hold a buyer are opened', async () => {
    const html = vi.fn(async (url: string) => url === 'https://board.test' ? { url: `${url}/`, html: list } : url.endsWith('/latest') ? { url, html: topics } : page('We need help, budget is ready'));
    const search = vi.fn(async () => []);
    const out = await webPosts({ ...ask, queries: [], boards: ['https://board.test'] }, deps({ html, search }), new Set());
    expect(search).not.toHaveBeenCalled();
    expect(out.map(p => p.url)).toEqual(['https://board.test/threads/need-help-with-my-meta-ads.1/']);
  });

  it('leaves those with a feed or a Discourse search to their own readers, and uses the tab where the page refuses', async () => {
    const d = deps({ html: async url => url.includes('feed') ? { url, html: `<link rel="alternate" type="application/rss+xml" href="/rss">${topics}` } : null, tab: async () => '[Need help with my Meta Ads](https://walled.test/threads/9)' });
    expect((await boardTopics(['https://feed.test', 'https://walled.test'], d)).map(h => h.url)).toEqual(['https://walled.test/threads/9']);
  });
});
