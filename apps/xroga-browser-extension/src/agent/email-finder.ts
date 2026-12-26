// From a buyer to the address they publish, when neither their post, their profile nor a site they link shows one. A person who asks for help as "the
// owner of a bakery in Leeds" has a website, a business page or a directory entry somewhere: this works out from their own words who they are, searches for
// them in the person's browser, and reads the pages that are theirs. It is what a careful researcher does by hand, for many buyers at once.
//   1. identify: the model reads each buyer's words and says what to search for, or that the post does not say who they are;
//   2. search: all searches together, through the browser's own web_search with its spacing and human-check rules;
//   3. match: the model picks the results that are certainly the same person or business, and none when it is not certain;
//   4. read: their site's home, contact, about and legal pages (contacts.ts), or the one business page that lists them.
// An address is only ever one that was read on a page, and it keeps that page's address. None is built from a name and a domain.
import { emailsIn } from './author-contacts';
import type { SiteContacts } from './contacts';
import { junkEmail } from './contact-fast';
import { hitsByQuery, textOfHtml, type WebHit } from './hunt-web';
import type { LayerPort } from './ports';
import { createGate, readTextInTab } from './subagents';

export interface Seeker {
  key: string;
  /** The author's name or handle where they posted. */
  name?: string;
  company?: string;
  title: string;
  text: string;
  url: string;
}

export interface FoundAddress {
  email?: string;
  /** The page the address was read on. */
  from?: string;
  /** The buyer's own site, when one was matched. */
  site?: string;
  /** Their contact page, for a buyer whose site shows a form and no address. */
  form?: string;
}

export interface FinderDeps {
  signal: AbortSignal;
  /** One short model call without tools. */
  say: (system: string, prompt: string, tokens: number) => Promise<string>;
  /** Results by query, searched together in the person's browser. */
  search: (queries: string[]) => Promise<Map<string, WebHit[]>>;
  contacts: (sites: string[]) => Promise<SiteContacts[]>;
  /** A single page's text, read without a tab or in one; null when it could not be read. */
  page: (url: string) => Promise<string | null>;
  allowed: (url: string) => boolean;
  progress?: (line: string) => void;
}

const BATCH = 12;
const HITS = 8;

const IDENTIFY = `Each post below is from someone who needs a service. Work out who they are, so their public business contact can be looked up.
Use only what the post, its title, its address and the author's name say: a business name, a personal name with a trade or town, a product, a site, a handle that is clearly a brand.
Reply with one line per post: number|search query|second query. A query is what you would type in a search engine to find that business's own website or public business page (its name in quotes, plus its town, trade or the word contact). The second query is optional.
Write number|none when the post does not tell who they are (an anonymous handle with no business, name or place). Never invent a name.`;

const MATCH = `For each buyer below there are search results. Pick only results that are certainly the SAME person or business as the buyer: the name matches and at least one more detail does too (the trade, the town, the product, the handle, the site). A different firm with the same name, a news article, a directory's front page, or a seller of the service is not a match.
Reply with one line per buyer: number|site=result number|page=result number
site is the buyer's own website. page is a public business page or listing about that buyer alone on another site. Give either, both or number|none. When you are not certain, write none: a wrong person's address is worse than no address.`;

const clean = (s: string, n: number) => s.replace(/\s+/g, ' ').trim().slice(0, n);

/** "3|"Acme Bakery" Leeds|Acme Bakery contact" by post number; a post without a usable query is left out. */
export function parseQueries(reply: string, count: number): Map<number, string[]> {
  const out = new Map<number, string[]>();
  for (const line of reply.split(/\r?\n/)) {
    const m = /^\W*(\d{1,3})\s*\|(.*)$/.exec(line);
    const i = m ? Number(m[1]) - 1 : -1;
    if (!m || i < 0 || i >= count || out.has(i)) continue;
    const queries = m[2]!.split('|').map(q => clean(q.replace(/\*\*/g, ''), 200)).filter(q => q.length > 3 && !/^none\b/i.test(q)).slice(0, 2);
    if (queries.length) out.set(i, queries);
  }
  return out;
}

/** "3|site=2|page=5" by buyer number, as positions in that buyer's results. */
export function parseMatches(reply: string, count: number): Map<number, { site?: number; page?: number }> {
  const out = new Map<number, { site?: number; page?: number }>();
  for (const line of reply.split(/\r?\n/)) {
    const m = /^\W*(\d{1,3})\s*\|(.*)$/.exec(line);
    const i = m ? Number(m[1]) - 1 : -1;
    if (!m || i < 0 || i >= count || out.has(i)) continue;
    const pick = (k: string) => { const v = new RegExp(`\\b${k}\\s*=\\s*(\\d{1,2})\\b`, 'i').exec(m[2]!)?.[1]; return v && Number(v) > 0 ? Number(v) - 1 : undefined; };
    const site = pick('site');
    const page = pick('page');
    if (site !== undefined || page !== undefined) out.set(i, { ...(site !== undefined ? { site } : {}), ...(page !== undefined ? { page } : {}) });
  }
  return out;
}

const hostOf = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; } };

/** The one address a page about a single buyer shows: the listing site's own addresses are left out, and a page with several is not settled. */
export function onlyAddress(text: string, pageUrl: string): string | undefined {
  const host = hostOf(pageUrl);
  const all = emailsIn(text).filter(e => !junkEmail(e) && !(host && (host === e.split('@')[1] || host.endsWith(`.${e.split('@')[1]}`))));
  return all.length === 1 ? all[0] : undefined;
}

async function batch(list: Seeker[], deps: FinderDeps, out: Map<string, FoundAddress>): Promise<'ok' | 'no-search'> {
  const asked = await deps.say(IDENTIFY, list.map((s, i) => `${i + 1}. author: ${s.name ?? 'not shown'}${s.company ? ` · company: ${s.company}` : ''} · ${s.url}\n${clean(s.title, 160)}\n${clean(s.text, 600)}`).join('\n\n'), 60 * list.length + 100);
  const queries = parseQueries(asked, list.length);
  if (!queries.size || deps.signal.aborted) return 'ok';
  const results = await deps.search([...new Set([...queries.values()].flat())]);
  const hits = new Map([...queries].map(([i, qs]) => [i, [...new Map(qs.flatMap(q => results.get(q) ?? []).filter(h => deps.allowed(h.url) && hostOf(h.url) !== hostOf(list[i]!.url)).map(h => [h.url, h])).values()].slice(0, HITS)] as const).filter(([, h]) => h.length));
  if (!hits.size) return [...results.values()].some(h => h.length) ? 'ok' : 'no-search';
  const order = [...hits.keys()];
  const said = await deps.say(MATCH, order.map((i, n) => `${n + 1}. BUYER author: ${list[i]!.name ?? 'not shown'}${list[i]!.company ? ` · company: ${list[i]!.company}` : ''} · ${clean(list[i]!.title, 160)} · ${clean(list[i]!.text, 500)}\n${hits.get(i)!.map((h, k) => `   result ${k + 1}: ${clean(h.title, 100)} · ${h.url.slice(0, 160)} · ${clean(h.snippet ?? '', 160)}`).join('\n')}`).join('\n\n'), 25 * order.length + 100);
  const picked = [...parseMatches(said, order.length)].map(([n, m]) => ({ seeker: list[order[n]!]!, site: m.site !== undefined ? hits.get(order[n]!)![m.site]?.url : undefined, page: m.page !== undefined ? hits.get(order[n]!)![m.page]?.url : undefined }));
  const origins = new Map(picked.flatMap(p => (p.site ? [[p.seeker.key, new URL(p.site).origin] as const] : [])));
  const [read] = await Promise.all([
    origins.size ? deps.contacts([...new Set(origins.values())]) : Promise.resolve([] as SiteContacts[]),
    Promise.all(picked.map(async p => {
      if (!p.page) return;
      const text = await deps.page(p.page).catch(() => null);
      const email = text ? onlyAddress(text, p.page) : undefined;
      if (email) out.set(p.seeker.key, { email, from: p.page });
    })),
  ]);
  const byEntry = new Map(read.map(r => [r.entry, r]));
  for (const [key, origin] of origins) {
    const r = byEntry.get(origin);
    if (!r) continue;
    const form = r.read.find(u => /contact/i.test(u));
    // The buyer's own site is the better evidence of the two.
    if (r.emails[0]) out.set(key, { email: r.emails[0], from: r.emailPages?.[r.emails[0]] ?? r.read[0] ?? origin, site: origin });
    else out.set(key, { ...out.get(key), site: origin, ...(form ? { form } : {}) });
  }
  return 'ok';
}

/** Looks the buyers up, several batches at once, those first in the list first; stops early when `enough` says the count is met or no engine answers. */
export async function findAddresses(seekers: Seeker[], deps: FinderDeps, enough: () => boolean = () => false): Promise<Map<string, FoundAddress>> {
  const out = new Map<string, FoundAddress>();
  const queue = Array.from({ length: Math.ceil(seekers.length / BATCH) }, (_, i) => seekers.slice(i * BATCH, (i + 1) * BATCH));
  let searching = true;
  await Promise.all(Array.from({ length: Math.min(3, queue.length) }, async () => {
    for (let next = queue.shift(); next && searching && !deps.signal.aborted && !enough(); next = queue.shift()) {
      deps.progress?.(`looking up who ${next.length} buyers are`);
      if ((await batch(next, deps, out).catch(() => 'ok' as const)) === 'no-search') searching = false;
    }
  }));
  return out;
}

/** The finder on the person's own browser: the same parts for the product and its live test. */
export function browserFinder(b: {
  layer: LayerPort;
  signal: AbortSignal;
  say: () => Promise<FinderDeps['say']>;
  contacts: FinderDeps['contacts'];
  html: (url: string, signal: AbortSignal) => Promise<{ url: string; html: string } | null>;
  allowed: (url: string) => boolean;
  progress?: (line: string) => void;
}): (seekers: Seeker[], enough?: () => boolean) => Promise<Map<string, FoundAddress>> {
  const tabs = createGate(3);
  return (seekers, enough) => findAddresses(seekers, {
    signal: b.signal,
    say: async (system, prompt, tokens) => (await b.say())(system, prompt, tokens),
    search: hitsByQuery(b.layer, b.signal),
    contacts: b.contacts,
    page: async url => {
      const got = await b.html(url, b.signal);
      const text = got ? textOfHtml(got.html) : '';
      return text.length >= 200 && emailsIn(text).length ? text : ((await tabs(() => readTextInTab(b.layer, url, b.signal))) ?? (text || null));
    },
    allowed: b.allowed,
    ...(b.progress ? { progress: b.progress } : {}),
  }, enough);
}
