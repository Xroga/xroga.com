// From a post to its author's own published contact. A person who asks publicly for work is rarely anonymous: most platforms give every account a
// public profile, and many people put their e-mail or their website in its bio. This reads that profile through the platform's public, sign-in-free
// interface, takes the addresses the author wrote there (also the spelled-out "name [at] site [dot] com" form, which is still the author's own
// publication), and the websites the author links there, which find_contacts can then read for their published address. Each address keeps the page it
// came from. Nothing is guessed: no address is built from a name or a domain, and a profile is only read for the account that wrote the post.
// The idea of following author → profile → linked site with evidence at each step is the audit's chain (metascraper's author/publisher split, MIT;
// cytoscape-style evidence paths, MIT); the readers are written here.

export interface AuthorPost {
  source: string;
  author?: string;
  url: string;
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

function result(profile: string, bioHtml: string, extraLinks: string[], platformHosts: string[]): AuthorContact {
  const text = plain(bioHtml);
  const emails = emailsIn(text);
  const all = [...new Set([...extraLinks.filter(Boolean).flatMap(l => sitesIn(l, platformHosts)), ...sitesIn(text, platformHosts)])];
  const sites = all.sort((x, y) => Number(new URL(x).pathname.length > 1) - Number(new URL(y).pathname.length > 1)).slice(0, 3);
  return { profile, emails, sites, ...(text.trim() ? { bio: text.replace(/\s+/g, ' ').trim().slice(0, 300) } : {}) };
}

/** Reads one post author's public profile. Undefined when the source has no public profile reader or the author is unknown. */
export async function authorContact(post: AuthorPost, get: JsonGet): Promise<AuthorContact | undefined> {
  const name = (post.author ?? '').trim().replace(/^@/, '');
  if (!name || /^\[?deleted\]?$/i.test(name)) return undefined;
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
  // Any Discourse forum: its public user card holds the bio and the website the member gave (/u/{name}.json, the forum's own API).
  if (source.startsWith('forum ')) {
    let origin = '';
    try { origin = new URL(post.url).origin; } catch { return undefined; }
    const u = obj(obj(await get(`${origin}/u/${enc(name)}.json`)).user);
    return result(`${origin}/u/${enc(name)}`, `${str(u.bio_raw) || str(u.bio_cooked)}\n${str(u.website)}\n${str(u.location)}`, [str(u.website)].filter(Boolean), [new URL(origin).hostname]);
  }
  return undefined;
}

/** Profiles of many authors at once, `width` at a time; one author is read once even when they posted several times. Failures are left out. */
export async function authorContacts(posts: AuthorPost[], get: JsonGet, width = 12, signal?: AbortSignal, cache?: Map<string, AuthorContact | null>): Promise<Map<string, AuthorContact>> {
  const byAuthor = new Map<string, AuthorPost>();
  for (const p of posts) if (p.author) byAuthor.set(`${p.source}:${p.author.toLowerCase()}`, p);
  const found = new Map<string, AuthorContact>();
  // An author already read in this task is not read again (a second search, `more`, hunt_leads after find_opportunities).
  for (const [k] of [...byAuthor]) if (cache?.has(k)) { const c = cache.get(k); if (c) found.set(k, c); byAuthor.delete(k); }
  const queue = [...byAuthor.entries()];
  await Promise.all(
    Array.from({ length: Math.min(width, queue.length) }, async () => {
      for (let next = queue.shift(); next && !signal?.aborted; next = queue.shift()) {
        const c = await authorContact(next[1], get).catch(() => undefined);
        const useful = c && (c.emails.length || c.sites.length) ? c : null;
        if (useful) found.set(next[0], useful);
        cache?.set(next[0], useful);
      }
    }),
  );
  return found;
}

export const authorKey = (p: AuthorPost): string => `${p.source}:${(p.author ?? '').toLowerCase()}`;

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
