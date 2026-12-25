// The hunt's own use of Chrome: each round it also searches the open web in the person's browser, reads the promising results and hands their posts to the
// same buyer judge as every other source. The public interfaces a hunt reads (opportunities.ts) hold only part of where people ask: LinkedIn and Facebook
// posts, X, group threads, niche boards, company blogs and local sites are found the way a person finds them, with a search engine. The phrases, and the
// sites worth naming in them, are the model's for this business (hunt-widen.ts); nothing here names a platform to search.
// A result is judged on its title and snippet first, so only pages that may hold a buyer are opened: read in the background when the site allows it, else in a
// tab with the person's own session. Reading only: nothing is clicked, sent or signed into, and a page that asks for a human check is left alone.
import { learnKind, needsTab } from './page-kind';
import { pageAuthor, plain } from './author-contacts';
import { detectChallenge } from './challenge';
import type { IntentKind, Judged, PostForJudge } from './intent-judge';
import type { Opportunity } from './opportunities';
import type { LayerPort } from './ports';
import { qualifies } from './task-spec';

export interface WebHit { title: string; url: string; snippet?: string }

/** What the open web gave a hunt, so an empty round can say why. */
export interface WebStats { searches: number; results: number; opened: number; buyers: number; blocked?: string; /** What each search gave and how each result was judged, for the live check. */ log?: string[] }

export interface WebDeps {
  signal: AbortSignal;
  /** Several searches at once in the person's browser, results per query. */
  search: (queries: string[], days: number, stats?: WebStats) => Promise<WebHit[]>;
  /** The page as the browser fetched it without a tab; null when the site does not serve it that way. */
  html: (url: string, signal: AbortSignal) => Promise<{ url: string; html: string } | null>;
  /** The page's drawn text, read in a tab of the person's browser with their session; null when it could not be read. */
  tab: (url: string) => Promise<string | null>;
  /** The same with its links, for a page that lists topics; `tab` when left out. */
  list?: (url: string) => Promise<string | null>;
  judge: (offer: string, posts: PostForJudge[]) => Promise<Array<Judged | null>>;
  allowed: (url: string) => boolean;
  progress?: (line: string) => void;
}

const DAY = 86_400_000;
const PAGES_AT_ONCE = 8;
const TABS_AT_ONCE = 3;
/** A tab that has not shown its page by then is left, so one stuck site never holds the hunt. */
const TAB_MS = 20_000;
/** What the buyer judge reads of a post (intent-judge.ts): the part whose author it has judged. */
const AUTHOR_CHARS = 700;
const day = (ms: number): string | undefined => (Number.isFinite(ms) && ms > Date.UTC(2005, 0) && ms < Date.now() + DAY ? new Date(ms).toISOString().slice(0, 10) : undefined);

/** The day a post was made, when its address itself carries it: LinkedIn activity numbers and X status numbers begin with their time. */
export function dateInUrl(url: string): string | undefined {
  const linkedin = /linkedin\.com\/.*?(?:activity|share|ugcPost)[-:](\d{18,20})/i.exec(url)?.[1];
  if (linkedin) return day(Number(BigInt(linkedin) >> 22n));
  const x = /(?:twitter|x)\.com\/[^/]+\/status\/(\d{15,20})/i.exec(url)?.[1];
  if (x) return day(Number(BigInt(x) >> 22n) + 1_288_834_974_657);
  // Other networks build the time into the post's own id as well, so a post is dated even where the page shows none.
  const sane = (ms: number) => (ms > Date.UTC(2006, 0) && ms < Date.now() + DAY ? day(ms) : undefined);
  const digits = (code: string, alphabet: string) => [...code].reduce((n, c) => n * BigInt(alphabet.length) + BigInt(alphabet.indexOf(c)), 0n);
  const meta = /(?:threads\.(?:net|com)|instagram\.com)\/(?:[^?#]*\/)?(?:post|p|reel|reels|tv)\/([\w-]{11})(?![\w-])/i.exec(url)?.[1];
  if (meta) return sane(Number(digits(meta, 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_') >> 23n) + 1_314_220_021_721);
  const bluesky = /bsky\.app\/profile\/[^/]+\/post\/([2-7a-z]{13})(?![\w-])/.exec(url)?.[1];
  if (bluesky) return sane(Number(digits(bluesky, '234567abcdefghijklmnopqrstuvwxyz') >> 10n) / 1000);
  const tiktok = /tiktok\.com\/.*?\/(?:video|photo)\/(\d{19})/i.exec(url)?.[1];
  if (tiktok) return sane(Number(BigInt(tiktok) >> 32n) * 1000);
  const discord = /discord\.com\/channels\/[^/]+\/\d+\/(\d{17,20})/i.exec(url)?.[1];
  if (discord) return sane(Number(BigInt(discord) >> 22n) + 1_420_070_400_000);
  const path = /\/(20\d\d)\/(0?[1-9]|1[0-2])\/(0?[1-9]|[12]\d|3[01])(?=\/|$)/.exec(url.split(/[?#]/)[0]!);
  return path ? sane(Date.UTC(Number(path[1]), Number(path[2]) - 1, Number(path[3]))) : undefined;
}

/** "3 days ago", "Dec 22, 2026" or "22 Dec 2026" at the start of a search snippet or by a post's heading. */
export function dateInWords(text: string, now = Date.now()): string | undefined {
  const ago = /\b(\d{1,3})\s*(minutes?|mins?|hours?|hrs?|days?|weeks?|months?)\s+ago\b/i.exec(text);
  if (ago) {
    const unit = ago[2]!.toLowerCase();
    return day(now - Number(ago[1]) * (unit.startsWith('mi') ? 60_000 : unit.startsWith('h') ? 3_600_000 : unit.startsWith('d') ? DAY : unit.startsWith('w') ? 7 * DAY : 30 * DAY));
  }
  if (/\byesterday\b/i.test(text)) return day(now - DAY);
  const months = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec';
  const m = new RegExp(`\\b(${months})[a-z]*\\.?\\s+(\\d{1,2}),?\\s+(20\\d\\d)\\b`, 'i').exec(text);
  const d = m ? null : new RegExp(`\\b(\\d{1,2})\\s+(${months})[a-z]*\\.?,?\\s+(20\\d\\d)\\b`, 'i').exec(text);
  const [month, date, year] = m ? [m[1]!, m[2]!, m[3]!] : d ? [d[2]!, d[1]!, d[3]!] : ['', '', ''];
  return month ? day(Date.UTC(Number(year), months.split('|').indexOf(month.slice(0, 3).toLowerCase()), Number(date))) : undefined;
}

/** The day the page says its post was published: structured data, then its meta tags, then the first dated element. */
export function dateInHtml(html: string): string | undefined {
  const at =
    /"(?:datePublished|dateCreated|uploadDate)"\s*:\s*"([^"]+)"/i.exec(html)?.[1] ??
    /<meta[^>]+(?:article:published_time|datePublished|og:published_time)["'][^>]*content=["']([^"']+)["']/i.exec(html)?.[1] ??
    /<time[^>]+datetime=["']([^"']+)["']/i.exec(html)?.[1];
  return at ? day(Date.parse(at)) : undefined;
}

/** The day a post was published when the page it was found on showed none: from its own address, else from its own page. */
export async function postedOn(url: string, html: (url: string) => Promise<string | null>): Promise<string | undefined> {
  if (url.includes('#:~:text=')) return undefined;
  const page = dateInUrl(url) ? null : await html(url).catch(() => null);
  return dateInUrl(url) ?? (page ? dateInHtml(page) : undefined);
}

/** The words of a page without its menus and scripts; the post's own block when the page marks one. */
export function textOfHtml(html: string): string {
  const body = html.replace(/<(script|style|noscript|svg|nav|header|footer|aside|form)\b[\s\S]*?<\/\1>/gi, ' ');
  const main = /<(article|main)\b[^>]*>([\s\S]*?)<\/\1>/i.exec(body)?.[2];
  return plain(main && plain(main).length > 200 ? main : body);
}

/**
 * The post author's own words on a page: the body its structured data gives for the post, else the start of its text. Replies follow the post, and an
 * address in a reply is a seller's, so nothing beyond the author's part is ever read for a contact.
 */
export function authorPart(html: string, text: string): string {
  const raw = /"(?:articleBody|reviewBody)"\s*:\s*"((?:[^"\\]|\\.)*)"/i.exec(html)?.[1] ?? /"@type"\s*:\s*"(?:DiscussionForumPosting|SocialMediaPosting|Question)"[\s\S]{0,3000}?"text"\s*:\s*"((?:[^"\\]|\\.)*)"/i.exec(html)?.[1];
  if (raw) { try { const said = plain(JSON.parse(`"${raw}"`) as string); if (said.length > 40) return said.slice(0, 6_000); } catch { /* the text below */ } }
  return text.slice(0, AUTHOR_CHARS);
}

const siteOf = (url: string): string => { try { return new URL(url).hostname.replace(/^(www|m|old|mobile)\./, '').toLowerCase(); } catch { return 'web'; } };

/** The source name of a found page, and the author its address names, in the words the profile readers know (author-contacts.ts). */
export function placeOf(url: string, text = ''): { source: string; author?: string } {
  const host = siteOf(url);
  if (host === 'reddit.com') return { source: 'reddit', author: /\bu\/([\w-]{3,20})/.exec(text)?.[1] };
  const x = /(?:twitter|x)\.com\/([^/?#]+)\/status\//i.exec(url)?.[1];
  if (x) return { source: 'x.com', author: x };
  const linkedin = /linkedin\.com\/posts\/([^/_?#]+)_/i.exec(url)?.[1];
  if (linkedin) return { source: 'linkedin.com', author: linkedin };
  return { source: host };
}

const within = <T,>(work: Promise<T>, ms: number): Promise<T | null> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([work, new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), ms); })]).finally(() => clearTimeout(timer));
};
/** The words that lead to a board's newest topics, in its links' addresses. */
const NEWEST = /(?:find-new|whats-new|new-?posts|new-?topics|getnew|getdaily|active-?topics|recent-?(?:posts|topics|discussions|activity)|discussions\/latest|\/latest)\b/i;

/** The topic links of a page: same site, a heading's worth of words, not a menu entry. */
export function topicLinks(html: string, base: string): WebHit[] {
  const home = siteOf(base);
  const out = new Map<string, WebHit>();
  for (const m of html.matchAll(/<a\b[^>]*?href=["']([^"'#]+)[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const title = plain(m[2]!).trim();
    let url: URL;
    try { url = new URL(m[1]!.replace(/&amp;/g, '&'), base); } catch { continue; }
    if (siteOf(url.href) !== home || url.pathname.length < 6 || title.length < 15 || title.length > 220 || title.split(/\s+/).length < 3) continue;
    if (!out.has(url.href)) out.set(url.href, { title, url: url.href });
  }
  return [...out.values()];
}

/**
 * The newest topics of communities that have neither an open search nor a feed (those two are read in opportunities.ts), from the list the community itself
 * shows its visitors. Live, 2026-12-24: six of ten communities the model chose were given up as "no feed" while their newest discussions were a public page.
 */
export async function boardTopics(places: string[], deps: Pick<WebDeps, 'html' | 'tab' | 'list' | 'signal' | 'allowed'>): Promise<WebHit[]> {
  const all: WebHit[] = [];
  await pool(places.filter(p => deps.allowed(p)), PAGES_AT_ONCE, async place => {
    const page = await deps.html(place, deps.signal);
    if (page && (/<link\b[^>]*application\/(?:rss|atom)\+xml/i.test(page.html) || /content=["']Discourse/i.test(page.html))) return;
    if (page) {
      // A section the planner named is read itself; a front page leads to its list of newest topics.
      const section = new URL(place).pathname.length > 1;
      const newest = section ? undefined : [...page.html.matchAll(/href=["']([^"'#]+)["']/gi)].map(m => m[1]!.replace(/&amp;/g, '&')).find(h => NEWEST.test(h) && !/blog/i.test(h));
      const list = newest ? await deps.html(new URL(newest, page.url).href, deps.signal) : null;
      const topics = list ? topicLinks(list.html, list.url) : [];
      all.push(...(topics.length ? topics : topicLinks(page.html, page.url)));
      return;
    }
    // Refused in the background: the person's own tab may show it. Its text comes as markdown, links included.
    const text = await within((deps.list ?? deps.tab)(place), TAB_MS);
    if (!text || detectChallenge({ title: '', text })) return;
    all.push(...topicLinks(text.replace(/\[([^\]]{15,220})\]\(([^)\s]+)[^)]*\)/g, '<a href="$2">$1</a>'), place));
  }, deps.signal);
  return [...new Map(all.map(h => [h.url, h])).values()];
}

async function pool<T>(items: T[], width: number, work: (item: T) => Promise<void>, signal: AbortSignal): Promise<void> {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(width, queue.length) }, async () => {
    for (let item = queue.shift(); item !== undefined && !signal.aborted; item = queue.shift()) await work(item).catch(() => undefined);
  }));
}

/** One round on the open web: search, judge the results, open the promising ones, judge what they really say. `seen` holds the addresses already read in this hunt. */
export async function webPosts(
  ask: { queries: string[]; offer: string; sinceDays: number; accept: readonly IntentKind[]; /** Communities whose newest topics are read instead of searching. */ boards?: string[] },
  deps: WebDeps,
  seen: Set<string>,
  stats: WebStats = { searches: 0, results: 0, opened: 0, buyers: 0 },
): Promise<Array<Opportunity & { judged?: Judged | null }>> {
  stats.searches += ask.queries.length;
  const got = await Promise.all([ask.queries.length ? deps.search(ask.queries, ask.sinceDays, stats) : [], ask.boards?.length ? boardTopics(ask.boards, deps) : []]);
  const hits = got.flat().filter(h => /^https?:\/\//.test(h.url) && deps.allowed(h.url) && !seen.has(h.url) && !!seen.add(h.url));
  stats.results += hits.length;
  if (!hits.length || deps.signal.aborted) return [];
  const firstDay = new Date(Date.now() - ask.sinceDays * DAY).toISOString().slice(0, 10);
  const dated = hits.map(h => ({ ...h, posted: dateInUrl(h.url) ?? dateInWords((h.snippet ?? '').slice(0, 60)) })).filter(h => !h.posted || h.posted >= firstDay);
  const first = await deps.judge(ask.offer, dated.map(h => ({ source: siteOf(h.url), title: h.title, text: h.snippet ?? '', ...(h.posted ? { posted: h.posted } : {}) })));
  // A snippet shows a line of the page, so only a clear "no" is taken from it: a seller, a filled or suspicious post. The page decides the rest.
  const open = dated.filter((_, i) => !first[i] || qualifies(first[i], ask.accept) || (first[i]!.intent > 15 && !['seller', 'closed', 'suspicious'].includes(first[i]!.kind)));
  stats.opened += open.length;
  dated.forEach((h, i) => stats.log?.push(`${first[i]?.kind ?? 'unjudged'} ${first[i]?.intent ?? ''} · ${h.posted ?? 'no date'} · ${h.title.slice(0, 80)} · ${h.url.slice(0, 100)}`));
  deps.progress?.(`${hits.length} ${ask.queries.length ? 'web results' : 'topics on boards'}, opening ${open.length} that may hold a buyer`);
  const posts: Opportunity[] = [];
  const needTab: typeof open = [];
  const take = (h: (typeof open)[number], text: string, more: { author?: string; posted?: string }) => {
    const place = placeOf(h.url, text);
    const author = place.author ?? more.author;
    const posted = h.posted ?? more.posted;
    if (posted && posted < firstDay) return;
    posts.push({ source: place.source, title: h.title, text, url: h.url, ...(author ? { author } : {}), ...(posted ? { posted } : {}) });
  };
  await pool(open, PAGES_AT_ONCE, async h => {
    const page = (await needsTab(h.url)) ? null : await deps.html(h.url, deps.signal);
    const text = page ? textOfHtml(page.html) : '';
    // A page drawn by script, or a wall in front of the post, holds little: the tab shows what the person would see.
    if (!page || text.length < 200 || detectChallenge({ title: h.title, text })) { needTab.push(h); return; }
    void learnKind(h.url, 'plain');
    // A board puts its menus before the topic: the author's part starts at the topic's own title.
    const from = text.indexOf(h.title);
    take(h, authorPart(page.html, from > 0 && from < text.length - 200 ? text.slice(from) : text), { author: pageAuthor(page.html, page.url).name, posted: dateInHtml(page.html) });
  }, deps.signal);
  await pool(needTab, TABS_AT_ONCE, async h => {
    const text = await within(deps.tab(h.url), TAB_MS);
    if (text && !detectChallenge({ title: h.title, text })) void learnKind(h.url, 'tab');
    if (text && !detectChallenge({ title: h.title, text })) take(h, text.slice(0, AUTHOR_CHARS), { author: placeOf(h.url, text).author, posted: dateInWords(text.slice(0, 1_500)) });
    // The snippet is still the buyer's own words, with the link to them.
    else if (h.snippet && h.snippet.length > 60) take(h, h.snippet, {});
  }, deps.signal);
  if (!posts.length || deps.signal.aborted) return [];
  const judged = await deps.judge(ask.offer, posts.map(p => ({ source: p.source, title: p.title, text: p.text, ...(p.posted ? { posted: p.posted } : {}) })));
  // Unlike a post from a source of requests, a web page nobody could judge is not taken for a buyer.
  const buyers = posts.map((p, i) => ({ ...p, judged: judged[i] ?? null })).filter(p => p.judged && qualifies(p.judged, ask.accept));
  stats.buyers += buyers.length;
  posts.forEach((p, i) => stats.log?.push(`PAGE ${judged[i]?.kind ?? 'unjudged'} ${judged[i]?.intent ?? ''} · ${p.posted ?? 'no date'} · ${p.author ?? '-'} · ${p.url.slice(0, 100)} · ${p.text.slice(0, 120).replace(/\s+/g, ' ')}`));
  return buyers;
}

/** Searches through the browser's own web_search tool, results by query: its engines, spacing, date filter and human-check rules apply as they do for the model. */
export function hitsByQuery(layer: LayerPort, signal: AbortSignal): (queries: string[], days?: number, stats?: WebStats) => Promise<Map<string, WebHit[]>> {
  return async (queries, days, stats) => {
    const [query, ...more] = queries.map(q => q.slice(0, 300));
    if (!query) return new Map();
    const began = Date.now();
    const r = await layer.call('web_search', { query, ...(more.length ? { more } : {}), limit: 20, ...(days ? { days } : {}) }, signal);
    const data = r.data as { query?: string; hits?: WebHit[]; blocked?: string; searches?: Array<{ query?: string; hits?: WebHit[]; blocked?: string }> } | undefined;
    stats?.log?.push(`SEARCHED ${queries.length} in ${Math.round((Date.now() - began) / 1000)}s`);
    if (stats?.log) stats.log.push(...r.text.split('\n').filter(l => /was used\)|resting|failed:|human check|nothing/.test(l)).map(l => `ENGINE ${l.slice(0, 260)}`));
    const answers = data?.searches ?? (data ? [data] : []);
    answers.forEach(a => stats?.log?.push(`SEARCH ${a.query} → ${a.hits?.length ?? 0}${a.blocked ? ` blocked: ${a.blocked}` : ''}`));
    const stopped = answers.find(a => a.blocked)?.blocked;
    if (stats && (stopped || !r.ok)) stats.blocked = r.ok ? `A search engine asked for a human check (${stopped}): the person can pass it in their tab and the next hunt goes further.` : `The search failed: ${r.text.split('\n')[0]!.slice(0, 160)}.`;
    return new Map(answers.map((a, i) => [queries.find(q => q.slice(0, 300).trim() === a.query) ?? a.query ?? String(i), a.hits ?? []] as const));
  };
}

/** The same, as one list without repeats. */
export function webHits(layer: LayerPort, signal: AbortSignal): WebDeps['search'] {
  const search = hitsByQuery(layer, signal);
  return async (queries, days, stats) => [...new Map([...(await search(queries, days, stats)).values()].flat().map(h => [h.url, h])).values()];
}
