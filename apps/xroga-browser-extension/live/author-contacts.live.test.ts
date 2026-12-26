import { describe, expect, it } from 'vitest';
import { fetchHtml, readHtml } from '../src/agent/contact-fast';
import { authorContacts, authorKey, type AuthorPost } from '@src/agent/author-contacts';

const get = async (url: string) => {
  const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36' }, signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
};
const since = Math.floor(Date.now() / 1000) - 6 * 86400;

describe.skipIf(!process.env.NB_LIVE)('author profiles of real recent asks (live)', () => {
  it('reads published e-mails and sites from the profiles of people who asked in the last 6 days', async () => {
    const posts: AuthorPost[] = [];
    for (const q of ['need a website', 'looking for a developer', 'hire freelance', 'need help with google ads', 'looking for web designer']) {
      const hn = (await get(`https://hn.algolia.com/api/v1/search_by_date?query=${encodeURIComponent(q)}&tags=(story,comment)&numericFilters=created_at_i>${since}&hitsPerPage=40`)) as { hits: Array<{ author: string; objectID: string }> };
      for (const h of hn.hits) posts.push({ source: 'hackernews', author: h.author, url: `https://news.ycombinator.com/item?id=${h.objectID}` });
      const gh = (await get(`https://api.github.com/search/issues?q=${encodeURIComponent(`${q} is:open created:>${new Date(since * 1000).toISOString().slice(0, 10)}`)}&per_page=30`).catch(() => ({ items: [] }))) as { items: Array<{ user: { login: string }; html_url: string }> };
      for (const i of gh.items) posts.push({ source: 'github', author: i.user.login, url: i.html_url });
      const bs = (await get(`https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=${encodeURIComponent(q)}&sort=latest&limit=40`).catch(() => ({ posts: [] }))) as { posts: Array<{ author: { handle: string }; uri: string }> };
      for (const p of bs.posts) posts.push({ source: 'bluesky', author: p.author.handle, url: `https://bsky.app/profile/${p.author.handle}/post/${p.uri.split('/').pop()}` });
    }
    const authors = new Set(posts.map(authorKey));
    const started = Date.now();
    const found = await authorContacts(posts, get, 12);
    const bySource: Record<string, { authors: number; email: number; site: number }> = {};
    for (const k of authors) {
      const s = k.split(':')[0]!;
      bySource[s] ??= { authors: 0, email: 0, site: 0 };
      bySource[s].authors++;
      const c = found.get(k);
      if (c?.emails.length) bySource[s].email++;
      else if (c?.sites.length) bySource[s].site++;
    }
    const viaLinked = [...found.values()].filter(c => c.emailFrom).length;
    // The websites those profiles link: home, contact and about pages read straight from this machine, the way the extension's fast reader does.
    const siteOnly = [...found.values()].filter(c => !c.emails.length && c.sites.length);
    const t2 = Date.now();
    const signal = new AbortController().signal;
    let siteMail = 0;
    const queue = [...siteOnly];
    await Promise.all(Array.from({ length: 12 }, async () => {
      for (let c = queue.shift(); c; c = queue.shift()) {
        const home = new URL(c.sites[0]!);
        const pages = [home.href, new URL('/contact', home).href, new URL('/about', home).href];
        const read = await Promise.all(pages.map(u => fetchHtml(u, signal).then(r => (r ? readHtml(r.html, new URL(r.url)).emails : [])).catch(() => [])));
        if (read.flat().length) siteMail++;
      }
    }));
    console.log(JSON.stringify({ posts: posts.length, authors: authors.size, ms: Date.now() - started, bySource, viaLinkedProfile: viaLinked, linkedSites: siteOnly.length, sitesWithEmail: siteMail, siteMs: Date.now() - t2 }, null, 1));
    console.log([...found.values()].slice(0, 8).map(c => `${c.profile} → ${c.emails.map(e => e.replace(/^(.).*@/, '$1…@')).join(',')} ${c.sites.join(',')}`).join('\n'));
    expect(authors.size).toBeGreaterThan(20);
  }, 300_000);
});
