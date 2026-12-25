// From a post to its author's own published contact. A person who asks publicly for work is rarely anonymous: most platforms give every account a
// public profile, and many people put their e-mail or their website in its bio. This reads that profile through the platform's public, sign-in-free
// interface, takes the addresses the author wrote there (also the spelled-out "name [at] site [dot] com" form, which is still the author's own
// publication), and the websites the author links there, which find_contacts can then read for their published address. Each address keeps the page it
// came from. Nothing is guessed: no address is built from a name or a domain, and a profile is only read for the account that wrote the post.
// The idea of following author → profile → linked site with evidence at each step is the audit's chain (metascraper's author/publisher split, MIT;
// cytoscape-style evidence paths, MIT); the readers are written here.

import { registrableDomain } from './site-domain';

export interface AuthorPost {
  source: string;
  author?: string;
  url: string;
  /** The author's own page on the site, when it is known from where the post was read. */
  authorPage?: string;
}

export interface AuthorContact {
  /** The public profile that was read. */
  profile: string;
  /** Addresses the author published in the profile. */
  emails: string[];
  /** Websites the author links from the profile (not the platform's own pages). */
  sites: string[];
  /** The bio text, short. */
  bio?: string;
  /** Where the e-mail was published when it is not the profile itself: the author's profile on another platform that this profile links. */
  emailFrom?: string;
}

export type JsonGet = (url: string) => Promise<unknown>;

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const URL_RE = /https?:\/\/[^\s"'<>()\]]+/g;
const NOT_MAIL = /\.(?:png|jpe?g|gif|svg|webp|avif|css|js)$/i;

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');

/** HTML or entity-escaped profile text as plain text, with link targets kept beside their words. */
export function plain(html: string): string {
  return html
    .replace(/<a\b[^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gi, (_m, href: string, words: string) => `${words} ${href} `)
    .replace(/<br\s*\/?>|<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_m, h: string) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_m, d: string) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'");
}

/** The addresses written in a bio, including the spelled-out forms people use against spam bots ("jane [at] acme [dot] com", "jane(at)acme.com"). */
export function emailsIn(text: string): string[] {
  const spelled = text
    .replace(/\s*[[({<]\s*(?:at|@)\s*[\])}>]\s*/gi, '@')
    .replace(/\s*[[({<]\s*(?:dot|\.)\s*[\])}>]\s*/gi, '.')
    .replace(/(\w)\s+at\s+(\w[\w-]*)\s+dot\s+(\w{2,})\b/gi, '$1@$2.$3');
  const found = new Set<string>();
  for (const e of [...text.matchAll(EMAIL), ...spelled.matchAll(EMAIL)]) {
    const v = e[0].replace(/[.]+$/, '').toLowerCase();
    if (!NOT_MAIL.test(v)) found.add(v);
  }
  return [...found];
}

/** Websites a bio links, leaving out the platform's own pages. */
export function sitesIn(text: string, platformHosts: string[]): string[] {
  const out = new Set<string>();
  const add = (raw: string) => {
    try {
      const u = new URL(raw.replace(/[.,;:!?]+$/, ''));
      const host = u.hostname.replace(/^www\./, '');
      if (platformHosts.some(p => host === p || host.endsWith(`.${p}`))) return;
      out.add(u.origin + (u.pathname === '/' ? '' : u.pathname));
    } catch {
      /* not an address */
    }
  };
  for (const m of text.matchAll(URL_RE)) add(m[0]);
  // A bare domain written in a bio ("acme.co.uk", "site: janedoe.dev") is a link too.
  for (const m of text.matchAll(/(?:^|[\s(])((?:[a-z0-9-]+\.)+(?:com|net|org|io|co|dev|app|ai|uk|us|ca|au|de|fr|in|me|studio|agency|design|tech|biz|info)(?:\.[a-z]{2})?)(?=[\s/),.;]|$)/gi)) {
    if (!text.includes(`@${m[1]}`)) add(`https://${m[1]}`);
  }
  // An author's own site is usually linked at its root (janedoe.dev); a profile on another platform has a path (keybase.io/jane). Roots go first.
  return [...out].sort((x, y) => Number(new URL(x).pathname.length > 1) - Number(new URL(y).pathname.length > 1)).slice(0, 6);
}

const PLATFORM_HOMES = /^(github\.com|gitlab\.com|bsky\.app|reddit\.com|news\.ycombinator\.com|x\.com|twitter\.com|linkedin\.com|facebook\.com|instagram\.com|youtube\.com|medium\.com|mastodon\.social|threads\.net|tiktok\.com)$/i;

function result(profile: string, bioHtml: string, extraLinks: string[], platformHosts: string[]): AuthorContact {
  const text = plain(bioHtml);
  const emails = emailsIn(text);
  // A platform's own home page ("github.com" written bare, half of "github.com/jane") is nobody's website.
  const all = [...new Set([...extraLinks.filter(Boolean).flatMap(l => sitesIn(l, platformHosts)), ...sitesIn(text, platformHosts)])].filter(
    u => !(PLATFORM_HOMES.test(new URL(u).hostname.replace(/^www\./, '')) && new URL(u).pathname.length <= 1),
  );
  // Up to three of the person's own sites, plus every link to their profile on another platform (followed afterwards, see followLinked).
  const sites = [
    ...all.filter(u => !linkedProfile(u)).sort((x, y) => Number(new URL(x).pathname.length > 1) - Number(new URL(y).pathname.length > 1)).slice(0, 3),
    ...all.filter(u => linkedProfile(u)).slice(0, 4),
  ];
  return { profile, emails, sites, ...(text.trim() ? { bio: text.replace(/\s+/g, ' ').trim().slice(0, 300) } : {}) };
}

/**
 * Who wrote a page, from the page itself, in the order metascraper-author trusts them (MIT, its rule order written here): the page's structured data
 * (author name, url and sameAs), the author meta tags, itemprop="author", rel="author", then links in author or byline blocks. Gives the author's
 * profile link on the site and their accounts elsewhere (sameAs), which are read like any linked profile. Nothing is taken from comment authors.
 */
export function pageAuthor(html: string, pageUrl: string): { name?: string; profile?: string; sameAs: string[] } {
  const abs = (href: string) => { try { return new URL(href.replace(/&amp;/g, '&'), pageUrl).href; } catch { return ''; } };
  const sameAs: string[] = [];
  let name: string | undefined;
  let profile: string | undefined;
  for (const block of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data: unknown;
    try { data = JSON.parse(block[1]!); } catch { continue; }
    const nodes: unknown[] = [];
    const walk = (v: unknown) => { if (Array.isArray(v)) v.forEach(walk); else if (v && typeof v === 'object') { nodes.push(v); walk((v as Record<string, unknown>)['@graph']); } };
    walk(data);
    for (const n of nodes) {
      const raw = (n as Record<string, unknown>).author;
      for (const a of (Array.isArray(raw) ? raw : [raw]).slice(0, 1)) {
        const au = obj(a);
        name ??= str(au.name) || (typeof a === 'string' ? a : undefined);
        if (str(au.url)) profile ??= abs(str(au.url));
        for (const same of Array.isArray(au.sameAs) ? au.sameAs : [au.sameAs]) if (str(same)) sameAs.push(abs(str(same)));
      }
    }
  }
  const meta = (key: string) => new RegExp(`<meta[^>]+(?:name|property)=["']${key}["'][^>]*content=["']([^"']+)["']`, 'i').exec(html)?.[1];
  const metaAuthor = meta('author') ?? meta('article:author');
  if (metaAuthor) { if (/^https?:/.test(metaAuthor)) profile ??= metaAuthor; else name ??= metaAuthor; }
  const link = (re: RegExp) => { const m = re.exec(html); return m ? abs(m[1]!) : undefined; };
  profile ??=
    link(/<a[^>]+rel=["'][^"']*\bauthor\b[^"']*["'][^>]*href=["']([^"']+)["']/i) ??
    link(/<a[^>]+href=["']([^"']+)["'][^>]*rel=["'][^"']*\bauthor\b/i) ??
    link(/<link[^>]+rel=["']author["'][^>]*href=["']([^"']+)["']/i) ??
    link(/itemprop=["'][^"']*author[^"']*["'][\s\S]{0,300}?href=["']([^"']+)["']/i) ??
    link(/<a[^>]+href=["']([^"']*\/(?:author|authors|user|users|u|profile|people)\/[^"']+)["']/i) ??
    link(/class=["'][^"']*(?:author|byline)[^"']*["'][\s\S]{0,200}?href=["']([^"']+)["']/i);
  const tw = meta('twitter:creator');
  if (tw && /^@\w+$/.test(tw)) sameAs.push(`https://x.com/${tw.slice(1)}`);
  return { ...(name ? { name: plain(name).slice(0, 80) } : {}), ...(profile ? { profile } : {}), sameAs: [...new Set(sameAs.filter(Boolean))].slice(0, 6) };
}

/** Reads one post author's public profile. Undefined when the source has no public profile reader or the author is unknown. */
export async function authorContact(post: AuthorPost, get: JsonGet, getHtml?: HtmlGet, getText?: HtmlGet): Promise<AuthorContact | undefined> {
  const name = (post.author ?? '').trim().replace(/^@/, '');
  if (/^\[?deleted\]?$/i.test(name)) return undefined;
  if (!name) return getHtml ? fromPage(post, get, getHtml) : undefined;
  const source = post.source;
  const enc = encodeURIComponent;
  if (source === 'hackernews' || source.startsWith('hn_')) {
    const u = obj(await get(`https://hacker-news.firebaseio.com/v0/user/${enc(name)}.json`));
    return result(`https://news.ycombinator.com/user?id=${enc(name)}`, str(u.about), [], ['ycombinator.com']);
  }
  if (source === 'reddit') {
    const d = obj(obj(await get(`https://www.reddit.com/user/${enc(name)}/about.json`)).data);
    const sub = obj(d.subreddit);
    return result(`https://www.reddit.com/user/${enc(name)}`, `${str(sub.title)}\n${str(sub.public_description)}`, [], ['reddit.com', 'redd.it']);
  }
  if (source === 'github') {
    const u = obj(await get(`https://api.github.com/users/${enc(name)}`));
    const blog = str(u.blog);
    const c = result(str(u.html_url) || `https://github.com/${enc(name)}`, `${str(u.bio)}\n${str(u.company)}`, [blog && !/^https?:/.test(blog) ? `https://${blog}` : blog], ['github.com', 'github.io']);
    // The e-mail an account chose to show on its public profile.
    if (str(u.email)) c.emails = [...new Set([str(u.email).toLowerCase(), ...c.emails])];
    return c;
  }
  if (source === 'bluesky') {
    const p = obj(await get(`https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${enc(name)}`));
    // A handle that is a domain the person owns (verified by Bluesky through DNS or the site) is their website.
    const own = !/\.bsky\.social$/i.test(name) && name.includes('.') ? [`https://${name}`] : [];
    return result(`https://bsky.app/profile/${enc(name)}`, str(p.description), own, ['bsky.app', 'bsky.social']);
  }
  if (source === 'mastodon') {
    let host = 'mastodon.social';
    try { host = new URL(post.url).hostname; } catch { /* the default instance */ }
    const a = obj(await get(`https://${host}/api/v1/accounts/lookup?acct=${enc(name)}`));
    const fields = Array.isArray(a.fields) ? a.fields.map(f => `${str(obj(f).name)} ${str(obj(f).value)}`) : [];
    return result(str(a.url) || post.url, `${str(a.note)}\n${fields.join('\n')}`, fields.map(plain), [host, 'mastodon.social']);
  }
  if (source === 'lemmy') {
    let host = 'lemmy.world';
    try { host = new URL(post.url).hostname; } catch { /* the default instance */ }
    const v = obj(obj(await get(`https://${host}/api/v3/user?username=${enc(name)}&limit=1`)).person_view);
    const person = obj(v.person);
    return result(str(person.actor_id) || `https://${host}/u/${enc(name)}`, `${str(person.bio)}\n${str(person.display_name)}`, [], [host]);
  }
  // Networks whose profiles are only drawn for a visitor's browser: read as the person sees them, the head of the profile (name, bio, link), not its posts.
  if ((source === 'x.com' || source === 'linkedin.com') && getText) {
    const profile = source === 'x.com' ? `https://x.com/${enc(name)}` : `https://www.linkedin.com/in/${enc(name)}`;
    const text = await getText(profile);
    return text ? result(profile, text.slice(0, 1_500), [], ['x.com', 'twitter.com', 't.co', 'linkedin.com']) : undefined;
  }
  // Any Discourse forum: its public user card holds the bio and the website the member gave (/u/{name}.json, the forum's own API).
  if (source.startsWith('forum ')) {
    let origin = '';
    try { origin = new URL(post.url).origin; } catch { return undefined; }
    const u = obj(obj(await get(`${origin}/u/${enc(name)}.json`)).user);
    return result(`${origin}/u/${enc(name)}`, `${str(u.bio_raw) || str(u.bio_cooked)}\n${str(u.website)}\n${str(u.location)}`, [str(u.website)].filter(Boolean), [new URL(origin).hostname]);
  }
  // Any other site: the author's own page there, as the person sees it. Its head holds the name, the bio and the link; other people's posts come after.
  // Many sites keep a member's posts below the member's own address (/@name/post/…), so that page is known from the post's link alone.
  const own = post.authorPage ?? /^https?:\/\/[^/]+\/@[\w.-]+(?=\/)/.exec(post.url)?.[0];
  if (own && getText) {
    const text = await getText(own);
    const head = text?.slice(0, 2_500) ?? '';
    const host = new URL(own).hostname.replace(/^www\./, '');
    const c = head ? result(own, head.replace(/\]\([^)]*\)/g, ']'), bioLinks(head, host), [host]) : undefined;
    if (c && (c.emails.length || c.sites.length)) return c;
  }
  return getHtml ? fromPage(post, get, getHtml) : undefined;
}

/** The websites a profile links, read from its markdown: a network's own redirect is opened up, and a shortened link is taken from the address it shows. */
export function bioLinks(markdown: string, host: string): string[] {
  const out: string[] = [];
  const base = registrableDomain(host) ?? host;
  for (const m of markdown.matchAll(/\[([^\]]*)\]\((https?:\/\/[^)\s]+)/g)) {
    let u: URL;
    try { u = new URL(m[2]!); } catch { continue; }
    const inner = [...u.searchParams.values()].find(v => /^https?:\/\/[^/]+\.[a-z]{2,}/i.test(v));
    const shown = /^(?:https?:\/\/)?((?:[\w-]+\.)+[a-z]{2,}(?:\/[\w./-]*)?)$/i.exec(m[1]!.trim().replace(/…$/, ''))?.[1];
    const link = inner ?? (shown && !shown.startsWith('@') ? `https://${shown}` : undefined);
    if (link) out.push(link);
    else if (!u.hostname.endsWith(base)) out.push(u.href);
  }
  return [...new Set(out)].filter(l => { try { return !new URL(l).hostname.endsWith(base); } catch { return false; } });
}

/** A page's HTML, or null. */
export type HtmlGet = (url: string) => Promise<string | null>;

/** A post on a site with no profile reader: its page names the author's profile (pageAuthor); that profile is read by its platform's reader when it is
 * one, else its page is read for the e-mails and sites it publishes. */
async function fromPage(post: AuthorPost, get: JsonGet, getHtml: HtmlGet): Promise<AuthorContact | undefined> {
  const html = await getHtml(post.url);
  if (!html) return undefined;
  const who = pageAuthor(html, post.url);
  if (!who.profile && !who.sameAs.length) return undefined;
  const platform = [who.profile, ...who.sameAs].map(u => (u ? linkedProfile(u) : undefined)).find(Boolean);
  if (platform && platform.source !== post.source) {
    const c = await authorContact(platform, get).catch(() => undefined);
    if (c) return { ...c, sites: [...new Set([...c.sites, ...who.sameAs.filter(u => !linkedProfile(u))])].slice(0, 6) };
  }
  if (!who.profile) return result(post.url, '', who.sameAs, [new URL(post.url).hostname]);
  const page = await getHtml(who.profile);
  const host = new URL(post.url).hostname;
  return result(who.profile, page ? page.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').slice(0, 200_000) : '', who.sameAs, [host]);
}

/** Profiles of many authors at once, `width` at a time; one author is read once even when they posted several times. Failures are left out. */
export async function authorContacts(posts: AuthorPost[], get: JsonGet, width = 12, signal?: AbortSignal, cache?: Map<string, AuthorContact | null>, getHtml?: HtmlGet, getText?: HtmlGet): Promise<Map<string, AuthorContact>> {
  const byAuthor = new Map<string, AuthorPost>();
  // A post without an author name is read through its page when pages can be read (the page names its author).
  for (const p of posts) if (p.author || getHtml) byAuthor.set(authorKey(p), p);
  const found = new Map<string, AuthorContact>();
  // An author already read in this task is not read again (a second search, `more`, hunt_leads after find_opportunities).
  for (const [k] of [...byAuthor]) if (cache?.has(k)) { const c = cache.get(k); if (c) found.set(k, c); byAuthor.delete(k); }
  const queue = [...byAuthor.entries()];
  await Promise.all(
    Array.from({ length: Math.min(width, queue.length) }, async () => {
      for (let next = queue.shift(); next && !signal?.aborted; next = queue.shift()) {
        const c = await authorContact(next[1], get, getHtml, getText).catch(() => undefined);
        const useful = c && (c.emails.length || c.sites.length) ? c : null;
        if (useful) found.set(next[0], useful);
        cache?.set(next[0], useful);
      }
    }),
  );
  await followLinked(found, get, width, signal, cache);
  return found;
}

/**
 * The author's profile on another platform, when a link in their bio points at one: the same person, read by that platform's own reader. A bio's link to
 * github.com/jane is Jane's GitHub account, which may show the e-mail her Hacker News "about" leaves out. The post → profile → linked profile → address
 * path is Cytoscape's evidence-path idea (MIT, idea only): each hop is a link the person made themselves, never a guess from a name.
 */
export function linkedProfile(url: string): AuthorPost | undefined {
  let u: URL;
  try { u = new URL(url); } catch { return undefined; }
  const host = u.hostname.replace(/^www\./, '').toLowerCase();
  const parts = u.pathname.split('/').filter(Boolean);
  if (host === 'github.com' && parts.length === 1 && !/^(orgs|sponsors|features|about|pricing|topics|explore|marketplace|settings|login|join)$/i.test(parts[0]!))
    return { source: 'github', author: parts[0], url };
  if (host === 'bsky.app' && parts[0] === 'profile' && parts[1]) return { source: 'bluesky', author: decodeURIComponent(parts[1]), url };
  if (host === 'news.ycombinator.com' && parts[0] === 'user' && u.searchParams.get('id')) return { source: 'hackernews', author: u.searchParams.get('id')!, url };
  if (host === 'reddit.com' && (parts[0] === 'user' || parts[0] === 'u') && parts[1]) return { source: 'reddit', author: parts[1], url };
  if (parts.length === 1 && /^@[\w.]+$/.test(parts[0]!) && host.includes('.')) return { source: 'mastodon', author: parts[0]!.slice(1), url };
  return undefined;
}

/** Follows each read author's links to their profiles on other platforms, once, and adds what those publish: their e-mails (with that profile as the
 * evidence) and their own websites. A profile link is never kept as a "website". */
async function followLinked(found: Map<string, AuthorContact>, get: JsonGet, width: number, signal?: AbortSignal, cache?: Map<string, AuthorContact | null>): Promise<void> {
  const hops: Array<[key: string, post: AuthorPost]> = [];
  for (const [key, c] of found) {
    const linked = c.sites.map(linkedProfile).filter((p): p is AuthorPost => !!p && authorKey(p) !== key);
    if (!linked.length) continue;
    c.sites = c.sites.filter(s => !linkedProfile(s));
    if (!c.emails.length) for (const p of linked) hops.push([key, p]);
  }
  const queue = [...hops];
  await Promise.all(
    Array.from({ length: Math.min(width, queue.length) }, async () => {
      for (let next = queue.shift(); next && !signal?.aborted; next = queue.shift()) {
        const [key, post] = next;
        const k = authorKey(post);
        const other = cache?.has(k) ? cache.get(k) : await authorContact(post, get).catch(() => undefined);
        if (cache && !cache.has(k)) cache.set(k, other && (other.emails.length || other.sites.length) ? other : null);
        const c = found.get(key)!;
        if (!other) continue;
        if (other.emails.length && !c.emails.length) { c.emails = other.emails; c.emailFrom = other.profile; }
        c.sites = [...new Set([...c.sites, ...other.sites.filter(s => !linkedProfile(s))])].slice(0, 3);
      }
    }),
  );
}

export const authorKey = (p: AuthorPost): string => (p.author ? `${p.source}:${p.author.toLowerCase()}` : `${p.source}:page:${p.url}`);

/** How a buyer who published no address is reached on the platform where they asked, in the person's own signed-in tab. */
export function routeFor(post: AuthorPost, contactPage?: string): string {
  const who = post.author ? ` ${post.author}` : '';
  const s = post.source;
  const where =
    s === 'reddit' ? `reply under the post or send a chat message to u/${post.author ?? ''}`.trim()
    : s === 'hackernews' || s.startsWith('hn_') ? `reply to the comment on Hacker News${who ? ` (user${who})` : ''}`
    : s === 'github' ? 'comment on the issue'
    : s === 'bluesky' ? `reply to the post or send a direct message to @${post.author ?? ''}`
    : s === 'mastodon' ? `reply to the post or mention @${post.author ?? ''}`
    : s === 'lemmy' ? 'reply under the post or send a private message'
    : s === 'freelancer' ? 'bid or message through Freelancer.com (it never shows the client\'s e-mail)'
    : s.startsWith('feed') || s.startsWith('forum') ? 'reply on the post'
    : 'reply on the post or message the author where they posted';
  return contactPage ? `${where}; or the contact form ${contactPage}` : where;
}
