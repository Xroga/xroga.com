import { describe, expect, it } from 'vitest';
import { authorContacts } from '../author-contacts';
import { bySite, deeper, numbered, pageStats, parsePointed, postsOn, readFeedInTab, sitePagePosts, type PageDeps } from '../hunt-pages';
import type { Judged } from '../intent-judge';
import { DIRECT_KINDS } from '../task-spec';

const NOW = Date.UTC(2026, 11, 25, 12);
const buyer: Judged = { intent: 90, kind: 'asks_for_service', reason: 'asks' };
const FEED = `[Ana Lee](https://net.test/in/ana) [2d](https://net.test/posts/1)
Looking for someone to edit our **podcast videos** every week. Budget ready.
4 comments
[Bob](https://net.test/in/bob) [5d](https://net.test/posts/2)
We need a new ads agency, ours stopped answering.`;
const REPLY = `STATE|ok
POST|2|Ana Lee|2|4|Looking for someone to edit our podcast videos
POST|{4}|Bob|5|?|"We need a new ads agency, ours stopped"
POST|?|Eve|1|0|These words were never on the page at all`;
const deps = (over: Partial<PageDeps> = {}): PageDeps => ({
  signal: new AbortController().signal, page: async () => FEED, say: async () => REPLY, judge: async (_o, p) => p.map(() => buyer), allowed: () => true, ...over,
});
const ask = { pages: ['https://net.test/search?q=x'], offer: 'video editing', sinceDays: 7, accept: DIRECT_KINDS };

describe("a buyer's own page on the site", () => {
  it('gives the address and website the buyer put there, and never one further down in the posts', async () => {
    const page = `Zoe Hart\nWeekly show about bread. Bookings: zoe [at] breadshow [dot] com\n[breadshow.com](https://l.net.test/?u=https%3A%2F%2Fbreadshow.com%2F&e=1) [Follow](https://net.test/follow)\n${'post '.repeat(700)} other@else.test`;
    const got = await authorContacts([{ source: 'net.test', author: 'zoe', url: 'https://net.test/@zoe/post/1', authorPage: 'https://net.test/@zoe' }], async () => null, 2, undefined, undefined, undefined, async () => page);
    expect([...got.values()]).toMatchObject([{ profile: 'https://net.test/@zoe', emails: ['zoe@breadshow.com'], sites: ['https://breadshow.com'] }]);
  });
});

describe("posts on a site's own page", () => {
  it('takes the words from the page and drops a post the page does not hold', () => {
    const { text, links } = numbered(FEED);
    expect(links).toEqual(['https://net.test/in/ana', 'https://net.test/posts/1', 'https://net.test/in/bob', 'https://net.test/posts/2']);
    const posts = postsOn('https://net.test/search', text, links, parsePointed(REPLY).posts, NOW);
    expect(posts.map(p => [p.url, p.author, p.posted, p.replies])).toEqual([['https://net.test/posts/1', 'Ana Lee', '2026-12-23', 4], ['https://net.test/posts/2', 'Bob', '2026-12-20', undefined]]);
    expect(posts[0]!.text).toContain('podcast videos every week. Budget ready.');
    expect(posts[0]!.text).not.toContain('new ads agency');
  });

  it('reaches a post without its own link at its words on the page', () => {
    const [p] = postsOn('https://net.test/group', FEED, [], [{ start: 'We need a new ads agency' }], NOW);
    expect(p!.url).toBe(`https://net.test/group#:~:text=${encodeURIComponent('We need a new ads agency, ours stopped answering.')}`);
  });

  it("never takes the next person's words or address for the author's", () => {
    const page = 'Need an editor for five reels a week, DM me. zoe [1d](https://net.test/@zoe/post/9) I edit for a living, write to zoe@edits.test';
    const { text, links } = numbered(page);
    const at = (reply: string) => postsOn('https://net.test/s', text, links, parsePointed(reply).posts, NOW)[0]!.text;
    expect(at('POST|?|Sam|1|0|Need an editor for five reels >>> a week, DM me.')).toBe('Need an editor for five reels a week, DM me.');
    expect(at(`POST|?|Sam|1|0|Need an editor for five reels a week`)).not.toContain('zoe@');
  });

  it("takes the post's own link when the author's profile was named", () => {
    const { text, links } = numbered('[Zoe](https://net.test/@zoe) [1d](https://net.test/@zoe/post/D9x) Need an editor for five reels a week');
    expect(postsOn('https://net.test/s', text, links, [{ link: 1, start: 'Need an editor for five reels' }], NOW)[0]).toMatchObject({ url: 'https://net.test/@zoe/post/D9x', authorPage: 'https://net.test/@zoe' });
    expect(postsOn('https://net.test/s', text, links, [{ link: 2, author: 'Zoe', start: 'Need an editor for five reels' }], NOW)[0]!.authorPage).toBe('https://net.test/@zoe');
  });

  it('opens different sites side by side, and one that hangs or is closed never holds the others', async () => {
    const stats = pageStats();
    const pages = [...Array.from({ length: 12 }, (_, i) => `https://s${i}.test/new`), 'https://s0.test/more'];
    let open = 0, most = 0;
    const out = await sitePagePosts({ ...ask, pages }, deps({
      page: async url => { most = Math.max(most, ++open); await new Promise(r => setTimeout(r, 20)); open--; if (url.includes('s3.')) throw new Error('dead'); return url.includes('s4.') ? 'Join to see posts' : FEED.replaceAll('net.test', new URL(url).hostname); },
      say: async (_s, p) => (p.includes('Join to see') ? 'STATE|signin' : REPLY),
    }), new Set(), stats);
    expect(most).toBe(12);
    expect(stats.atOnce).toBe(12);
    expect([...stats.signIn]).toEqual(['s4.test']);
    expect(stats.empty).toEqual(['s3.test']);
    // Not remembered as read: after the person signs in, the next hunt opens it.
    expect(stats.handled.some(u => u.includes('s4.test'))).toBe(false);
    expect(stats.handled.some(u => u.includes('s5.test'))).toBe(true);
    expect(new Set(out.map(p => new URL(p.url).hostname)).size).toBe(10);
  });

  it('asks a closed site only once and leaves a human check to the person', async () => {
    const stats = pageStats();
    const opened: string[] = [];
    const d = deps({ page: async url => { opened.push(url); return 'Verify you are human by completing the action below'; } });
    await sitePagePosts(ask, d, new Set(), stats);
    await sitePagePosts({ ...ask, pages: ['https://net.test/other'] }, d, new Set(), stats);
    expect(opened).toHaveLength(1);
    expect([...stats.check]).toEqual(['net.test']);
  });

  it('keeps only posts of the days asked for, and people who asked for nothing are marked so', async () => {
    const old = { ...ask, sinceDays: 3 };
    expect((await sitePagePosts(old, deps(), new Set(), pageStats())).map(p => p.author)).toEqual(['Ana Lee']);
    const people = await sitePagePosts({ ...ask, people: 'marketing directors' }, deps({ judge: async () => { throw new Error('not judged'); } }), new Set(), pageStats());
    expect(people.map(p => p.cold)).toEqual([true, true]);
  });

  it('takes pages of different sites in turn', () => {
    expect(bySite(['https://a.test/1', 'https://a.test/2', 'https://b.test/1'])).toEqual(['https://a.test/1', 'https://b.test/1', 'https://a.test/2']);
  });

  it('reads the feed with its links after scrolling, and always closes the tab', async () => {
    const calls: string[] = [];
    const layer = { call: async (name: string, args: Record<string, unknown>) => { calls.push(`${name} ${args.action ?? args.format ?? args.to}`); return name === 'read' ? { ok: true, text: 'a post '.repeat(200) } : { ok: true, text: '', data: { opened: 7 } }; } };
    expect(await readFeedInTab(layer as never, 'https://net.test/', new AbortController().signal)).toContain('a post');
    expect(calls).toEqual(['tabs open', 'read markdown', 'scroll bottom', 'read markdown', 'tabs close']);
  });
});

describe('going deeper into sites that gave people', () => {
  it('asks each of them the other phrases, one phrase to every site first, and never the same page twice', () => {
    const good = ['https://a.test/search?q=need%20an%20editor&sort=new', 'https://b.test/find/need%20an%20editor/latest', 'https://c.test/newest'];
    expect(deeper(good, ['need an editor', '"clips edited"', 'site:x.com editor', 'podcast help'], [good[0]!, good[1]!])).toEqual([
      'https://b.test/find/clips%20edited/latest', 'https://a.test/search?q=clips+edited&sort=new',
      'https://b.test/find/podcast%20help/latest', 'https://a.test/search?q=podcast+help&sort=new',
    ]);
  });
});

describe('a site that puts up a wall', () => {
  it('is asked a few pages at a time and left after refusing in a row, while the others go on', async () => {
    let open = 0, most = 0;
    const asked: string[] = [];
    const stats = pageStats();
    await sitePagePosts({ pages: [...Array.from({ length: 10 }, (_, i) => `https://wall.test/${i}`), 'https://b.test/1', 'https://c.test/1'], offer: 'ads', sinceDays: 7, accept: ['explicit_request'] }, {
      signal: new AbortController().signal, allowed: () => true,
      page: async url => { asked.push(url); if (url.includes('wall')) { most = Math.max(most, ++open); await new Promise(r => setTimeout(r, 5)); open--; } return 'Sign in to go on'; },
      say: async (_s, p) => (p.includes('wall.test') ? 'STATE|signin' : 'STATE|empty'), judge: async () => [],
    }, new Set(), stats);
    expect(most).toBe(3);
    expect(asked.filter(u => u.includes('wall'))).toHaveLength(3);
    expect(asked).toEqual(expect.arrayContaining(['https://b.test/1', 'https://c.test/1']));
  });
});
