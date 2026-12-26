// `find_contacts`: the e-mail addresses, phone numbers, social profiles and technology of many business sites in one call.
// Each site opens in its own background tab of the person's browser, so pages built by scripts are read and no server is
// asked; the home page is read first, then its contact and about pages. It only reads: nothing is clicked or sent.
// Which pages hold contacts, and reading technology beside them, follow Houseofmvps/opentechalyzer (MIT); written here.
import { registrableDomain } from './site-domain';
import { tabsAtOnce } from '../extension/capacity';
import { extractPeople, titleRank } from './people';
import type { LayerPort } from './ports';
import type { AgentTool } from './tools';
import { createHurry, createGate, readTextInTab } from './subagents';
import { emailsIn } from './author-contacts';
import { challengeNote, detectChallenge } from './challenge';
import { isPublicHost, readHtml } from './contact-fast';
import type { PageFacts } from './contact-fast';

const SITE_CONCURRENCY = tabsAtOnce();
/** Pages fetched without a tab cost almost nothing, so many sites are read at once. */
const FAST_CONCURRENCY = 30;
/** A page whose HTML holds fewer characters of text than this draws its contents by script. */
const SCRIPT_BUILT_CHARS = 300;
const PAGE_TIMEOUT_MS = 12_000;
const MORE_PAGES = 2;
/** A home page silent this long is also asked for under its other spelling. */
const BESIDE_MS = 3_000;
/** A site is left out of a batch only after this long, and only when most of the others are long ready. */
const LEFT_OUT_MS = 15_000;
const RENDER_WAIT_MS = 2_500;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const NOT_MAIL = /\.(?:png|jpe?g|gif|svg|webp|avif|css|js)$/i;

export const CONTACTS_TOOL: AgentTool = {
  name: 'find_contacts',
  source: 'agent',
  group: 'working',
  description:
    'Get the contact details of many businesses in one call: for each site it reads the home, contact and about pages (read directly; a site drawn by script is opened in a tab) and returns e-mail addresses (with whether the domain can receive mail), phone numbers, social profiles and what the site is built with. ' +
    'Use it for lead lists, outreach and "find their email" instead of opening the sites one by one. Send all the sites in one call. ' +
    'What it returns is all those pages publish; never invent or guess an address that is not listed.',
  parameters: {
    type: 'object',
    properties: {
      render: { type: 'boolean', description: 'tabs only' },
      gaps: { type: 'boolean', description: 'Also list what the home page shows it has or lacks (booking, chat, shop, form, platform, mobile tag, year): to find businesses missing what you sell' },
      sites: { type: 'array', minItems: 1, items: { type: 'string', minLength: 3, maxLength: 500 }, description: 'Domains or addresses, for example example.com' },
    },
    required: ['sites'],
    additionalProperties: false,
  },
};

export function siteAddress(raw: string): URL | null {
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : `https://${raw.trim()}`);
    return /^https?:$/.test(url.protocol) && url.hostname.includes('.') ? url : null;
  } catch {
    return null;
  }
}

const bare = (host: string) => host.replace(/^www\./, '');

/** Pages a site keeps its contacts on, best first. These are how sites are laid out, not anything about the person's task. */
const CONTACT_PAGES = [/contact|kontakt|contacto|get-in-touch/i, /impressum|imprint/i, /about|company|who-we-are|team/i];

/** Where a site must or may name its address when its contact page shows only a form: its legal, privacy, support and press pages. */
const OTHER_PAGES = [/privacy|datenschutz|privacidad|confidentialit/i, /terms|legal|mentions|notice|aviso/i, /support|help|customer|press|careers|jobs|find-us|locations?/i];

export function contactLinks(markdown: string, home: URL, kinds: RegExp[] = CONTACT_PAGES, max = MORE_PAGES): string[] {
  const links = [...markdown.matchAll(/\[([^\]\n]{0,120})\]\((https?:\/\/[^)\s]+)\)/g)].flatMap(m => {
    try {
      const url = new URL(m[2]);
      const rank = kinds.findIndex(p => p.test(url.pathname) || p.test(m[1]));
      return rank >= 0 && bare(url.hostname) === bare(home.hostname) && url.pathname !== home.pathname ? [{ url: `${url.origin}${url.pathname}`, rank }] : [];
    } catch {
      return [];
    }
  });
  return [...new Set(links.sort((a, b) => a.rank - b.rank).map(l => l.url))].slice(0, max);
}

/** Contact and about pages a site lists in its sitemap, best first, for a home page that links to none (menus built by script).
 * The idea is from Firecrawl's map and Crawl4AI's URL seeder: a site names its own pages. Only same-site pages robots.txt allows. */
export function contactPagesFrom(entries: Array<{ loc: string }>, home: URL, allowed: (path: string) => boolean = () => true): string[] {
  const ranked = entries.flatMap(({ loc }) => {
    try {
      const url = new URL(loc);
      const rank = CONTACT_PAGES.findIndex(p => p.test(url.pathname));
      return rank >= 0 && bare(url.hostname) === bare(home.hostname) && url.pathname !== home.pathname && url.pathname.split('/').length <= 4 && allowed(url.pathname) ? [{ url: `${url.origin}${url.pathname}`, rank }] : [];
    } catch {
      return [];
    }
  });
  return [...new Set(ranked.sort((a, b) => a.rank - b.rank || a.url.length - b.url.length).map(r => r.url))].slice(0, MORE_PAGES);
}

export interface Found {
  emails: Set<string>;
  phones: Set<string>;
  social: Set<string>;
  tech: Set<string>;
  /** People with a role read from the pages themselves ("Name, Founder"), each with the line that paired them. */
  people?: Map<string, string>;
  /** The page each address was first read on. */
  pages?: Map<string, string>;
}

/** Takes the contact lines of a `read` in data format. */
export function take(data: string, into: Found): void {
  const line = (label: string) => new RegExp(`^${label}: (.*)$`, 'm').exec(data)?.[1]?.split(', ') ?? [];
  for (const e of line('Email addresses')) into.emails.add(e.toLowerCase());
  for (const p of line('Phone numbers')) into.phones.add(p);
  for (const t of line('Built with')) into.tech.add(t);
  const profiles = /^Social profiles:\n((?: {2}\S.*\n?)+)/m.exec(data)?.[1] ?? '';
  for (const m of profiles.matchAll(/https?:\/\/[^\s,]+/g)) into.social.add(m[0]);
}

/** Addresses written in a page's visible text. */
export function takeText(text: string, into: Found): void {
  for (const e of text.match(EMAIL) ?? []) if (!NOT_MAIL.test(e)) into.emails.add(e.toLowerCase());
}

export interface ContactDeps {
  layer: LayerPort;
  signal: AbortSignal;
  /** Whether an e-mail domain can receive mail; undefined when it could not be asked. */
  receivesMail?: (domain: string) => Promise<boolean | undefined>;
  renderWaitMs?: number;
  /** The contact and about pages a site's sitemap lists; undefined when it has none or could not be read. */
  sitemapPages?: (home: URL) => Promise<string[]>;
  /** One page's HTML fetched straight from the person's browser (no cookies, no tab), or null. Without it every site is read in a tab. */
  fetchHtml?: (address: string, signal: AbortSignal) => Promise<{ url: string; html: string } | null>;
  /** Whether this address may be asked for at all (the person's blocked sites); a site that may not goes to the tab reader, which enforces its own limits. */
  allowed?: (address: string) => boolean;
}

/** Asks Google's public DNS for the domain's mail servers. Only the domain name is sent. */
export async function receivesMail(domain: string, signal: AbortSignal, get: typeof fetch = fetch): Promise<boolean | undefined> {
  try {
    const answer = await get(`https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=MX`, { credentials: 'omit', signal: AbortSignal.any([signal, AbortSignal.timeout(8_000)]) });
    if (!answer.ok) return undefined;
    const body = (await answer.json()) as { Status?: number; Answer?: Array<{ type?: number; data?: string }> };
    if (body.Status === 3) return false;
    // A null MX ("0 .") says the domain takes no mail.
    return body.Status === 0 ? !!body.Answer?.some(a => a.type === 15 && !/^\d+ \.$/.test(a.data ?? '')) : undefined;
  } catch {
    return undefined;
  }
}

interface SiteResult {
  site: string;
  title?: string;
  found: Found;
  read: string[];
  problem?: string;
  /** Read without a tab: addresses a page draws by script were not seen. */
  direct?: boolean;
  /** What the home page shows it has or lacks, when read directly. */
  gaps?: string[];
}

/** What an address says about itself: a mailbox shared by the business (info@) or a named person, and whether it is on the site's own domain. */
const ROLE_MAILBOX = /^(info|contact|hello|hi|enquiries|enquiry|inquiries|inquiry|office|admin|sales|support|reception|mail|team|bookings?|appointments?|service|customerservice|accounts?|general|hola|contacto|kontakt|post)$/i;
export function emailKind(email: string, site: string): string {
  const [local = '', domain = ''] = email.toLowerCase().split('@');
  const own = !!domain && (domain === site || domain.endsWith(`.${site}`) || site.endsWith(`.${domain}`));
  return [ROLE_MAILBOX.test(local) ? 'business mailbox' : 'named mailbox', own ? 'on its own domain' : 'other domain'].join(', ');
}

/** Adds what a page's HTML gave to a site's findings. */
function takePeople(into: Found, html: string): void {
  for (const p of extractPeople(html, 8)) (into.people ??= new Map()).set(`${p.name}, ${p.title}`, p.evidence);
}

function addFacts(into: Found, facts: PageFacts, page: string): void {
  for (const e of facts.emails) { const v = e.toLowerCase(); into.emails.add(v); if (!into.pages?.has(v)) (into.pages ??= new Map()).set(v, page); }
  for (const p of facts.phones) into.phones.add(p);
  for (const u of facts.social) into.social.add(u);
  for (const t of facts.tech) into.tech.add(t);
}

/** A site asked under both spellings of its name (with and without www): the second at once when the first gives nothing, or beside it when it stays silent. */
async function eitherSpelling<T>(first: string, second: string, ask: (address: string) => Promise<T | null>): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const silent = new Promise<'silent'>(resolve => { timer = setTimeout(() => resolve('silent'), BESIDE_MS); });
  const one = ask(first).catch(() => null);
  const early = await Promise.race([one, silent]);
  clearTimeout(timer);
  if (early && early !== 'silent') return early;
  const two = ask(second).catch(() => null);
  const either = await Promise.race([one.then(r => r ?? two), two.then(r => r ?? one)]);
  return either;
}

/**
 * The site read without a tab: its home page and its contact and about pages fetched together, a second or two in all. Null when that cannot settle it (nothing came back,
 * a bot check, or a page drawn by script with no text in its HTML), and the caller reads the site in a tab as before.
 */
async function readSiteFast(deps: ContactDeps, home: URL): Promise<SiteResult | null> {
  const fetchPage = deps.fetchHtml;
  if (!fetchPage || deps.signal.aborted || !isPublicHost(home.hostname) || (deps.allowed && !deps.allowed(home.href))) return null;
  const other = home.hostname.startsWith('www.') ? bare(home.hostname) : `www.${home.hostname}`;
  const got = await eitherSpelling(home.href, `${home.protocol}//${other}${home.pathname}`, address => fetchPage(address, deps.signal));
  if (!got) return null;
  let landed: URL;
  try {
    landed = new URL(got.url);
  } catch {
    return null;
  }
  if (!isPublicHost(landed.hostname) || (deps.allowed && !deps.allowed(landed.href))) return null;
  const facts = readHtml(got.html, landed);
  if (facts.challenge || (facts.textChars < SCRIPT_BUILT_CHARS && !facts.emails.length)) return null;
  const result: SiteResult = { site: bare(home.hostname), ...(facts.title ? { title: facts.title.slice(0, 120) } : {}), found: { emails: new Set(), phones: new Set(), social: new Set(), tech: new Set() }, read: [got.url], direct: true, gaps: facts.gaps };
  addFacts(result.found, facts, got.url);
  takePeople(result.found, got.html);
  let more = contactLinks(facts.links, landed);
  if (!more.length && deps.sitemapPages && !deps.signal.aborted) more = await deps.sitemapPages(landed).catch(() => []);
  // A menu drawn by script and no sitemap: the address nearly every site uses for its contact page is asked for once.
  if (!more.length && !result.found.emails.size) more = [`${landed.origin}/contact`, `${landed.origin}/contact-us`];
  let undrawn = false;
  const readPages = async (links: string[]) => {
    const pages = await Promise.all(links.map(link => (deps.allowed && !deps.allowed(link) ? null : fetchPage(link, deps.signal))));
    for (const page of pages) {
      if (!page) continue;
      let at: URL;
      try {
        at = new URL(page.url);
      } catch {
        continue;
      }
      if (!isPublicHost(at.hostname) || result.read.includes(page.url)) continue;
      const seen = readHtml(page.html, at);
      if (seen.textChars < SCRIPT_BUILT_CHARS && !seen.emails.length) undrawn = true;
      addFacts(result.found, seen, page.url);
      takePeople(result.found, page.html);
      result.read.push(page.url);
    }
  };
  await readPages(more);
  if (!result.found.emails.size && !deps.signal.aborted) await readPages(contactLinks(facts.links, landed, OTHER_PAGES, 3).filter(l => !result.read.includes(l)));
  // A contact page that arrived without its text is drawn by script: the tab reader sees what a visitor sees.
  if (!result.found.emails.size && undrawn) return null;
  return result;
}

async function readSiteInTabs(deps: ContactDeps, home: URL): Promise<SiteResult> {
  const result: SiteResult = { site: bare(home.hostname), found: { emails: new Set(), phones: new Set(), social: new Set(), tech: new Set() }, read: [] };
  const other = home.hostname.startsWith('www.') ? bare(home.hostname) : `www.${home.hostname}`;

  /** Reads one page in a tab of its own. Returns its links to follow (home page only) and why it failed, if it did. */
  const readPage = async (address: string, first: boolean): Promise<{ links: string[]; failed?: string }> => {
    const stop = AbortSignal.any([deps.signal, AbortSignal.timeout(PAGE_TIMEOUT_MS)]);
    let tabId: number | undefined;
    try {
      const opened = await deps.layer.call('tabs', { action: 'open', url: address }, stop);
      tabId = (opened.data as { opened?: number } | undefined)?.opened;
      if (!opened.ok || tabId === undefined) return { links: [], failed: /TIMED_OUT|timed out/i.test(opened.text) ? 'out of time' : 'did not load' };
      const read = async (format: 'markdown' | 'data') => deps.layer.call('read', { tabId, format, maxChars: format === 'data' ? 6_000 : 30_000 }, stop);
      // The two reads of one page do not depend on each other.
      const [firstRead, data] = await Promise.all([read('markdown'), read('data')]);
      let page = firstRead;
      if (!page.ok || /site=chromewebdata>>>/.test(page.text)) return { links: [], failed: /TIMED_OUT|timed out|too long to respond/i.test(page.text) ? 'out of time' : 'did not load' };
      let pageData = data;
      // A page built by scripts may not have drawn its address yet.
      if (!page.text.match(EMAIL)) {
        await new Promise(resolve => setTimeout(resolve, deps.renderWaitMs ?? RENDER_WAIT_MS));
        const [again, againData] = await Promise.all([read('markdown'), read('data')]);
        if (again.ok && again.text.length >= page.text.length) {
          page = again;
          if (againData.ok) pageData = againData;
        }
      }
      if (pageData.ok) take(pageData.text, result.found);
      takeText(page.text, result.found);
      result.read.push(address);
      if (!first) return { links: [] };
      result.title = /«([^»]{0,120})»/.exec(page.text)?.[1];
      const challenge = detectChallenge({ title: result.title, text: page.text.slice(0, 3_000) });
      if (challenge) {
        result.problem = challengeNote(challenge);
        return { links: [] };
      }
      return { links: contactLinks(page.text, home) };
    } catch (error) {
      return { links: [], failed: stop.aborted ? 'out of time' : error instanceof Error ? error.message : 'failed' };
    } finally {
      if (tabId !== undefined) await deps.layer.call('tabs', { action: 'close', tabId }).catch(() => undefined);
    }
  };

  let landed = await readPage(home.href, true);
  // The other spelling of the address helps a site that refused this one; a site that never answered does not answer under it either.
  if (landed.failed && landed.failed !== 'out of time' && !deps.signal.aborted) landed = await readPage(`${home.protocol}//${other}${home.pathname}`, true);
  if (landed.failed) result.problem = `could not be reached from this browser (${landed.failed}); trying again will not help`;
  // The contact and about pages are read together, not one after the other.
  let more = landed.links;
  if (!landed.failed && !more.length && deps.sitemapPages && !deps.signal.aborted) more = await deps.sitemapPages(home).catch(() => []);
  await Promise.all(more.map(link => readPage(link, false)));
  return result;
}

const siteKey = (host: string): string => registrableDomain(host) ?? bare(host);

/**
 * The organization's own website named by a post or listing page (a job ad, a tender, a project, a profile), from the page's structured data the way Extruct
 * reads it (JSON-LD hiringOrganization, organization, publisher, author: url or sameAs), when that site is not the page's own. A buyer found on a board is
 * read for contacts on its real site, not on the board, which never shows them (live hunt, 2026-12-23: every job-board buyer was dropped for lack of an email).
 */
export function organizationSite(html: string, pageUrl: string): URL | null {
  const own = (() => { try { return siteKey(new URL(pageUrl).hostname); } catch { return ''; } })();
  const found: string[] = [];
  const walk = (v: unknown, inOrg: boolean): void => {
    if (Array.isArray(v)) return v.forEach(x => walk(x, inOrg));
    if (!v || typeof v !== 'object') return;
    const o = v as Record<string, unknown>;
    const type = String(o['@type'] ?? '');
    const org = inOrg || /Organization|Corporation|LocalBusiness|Company/i.test(type);
    if (org) for (const k of ['url', 'sameAs', 'website']) for (const u of [o[k]].flat()) if (typeof u === 'string') found.push(u);
    for (const [k, x] of Object.entries(o)) walk(x, /^(hiringOrganization|organization|publisher|author|brand|seller|provider|sourceOrganization|worksFor)$/.test(k) || (org && k !== 'address'));
  };
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try { walk(JSON.parse(m[1]!.trim()), false); } catch { /* a broken block is skipped */ }
  }
  for (const u of found) {
    const url = siteAddress(u);
    if (url && /^https?:$/.test(url.protocol) && siteKey(url.hostname) !== own && !/(linkedin|facebook|twitter|x|instagram|youtube|github|crunchbase|glassdoor|indeed)\.com$/.test(bare(url.hostname))) return new URL(url.origin);
  }
  return null;
}

/** A page deeper than a home page is looked at for the organization it names; the organization's site is read instead when it is another site. */
async function throughListing(url: URL, deps: ContactDeps): Promise<{ url: URL; via?: string }> {
  if (url.pathname.replace(/\/+$/, '') === '' || !deps.fetchHtml || (deps.allowed && !deps.allowed(url.href))) return { url };
  const page = await deps.fetchHtml(url.href, deps.signal).catch(() => null);
  const site = page ? organizationSite(page.html, page.url || url.href) : null;
  return site ? { url: site, via: url.href } : { url };
}

export async function findContacts(input: unknown, deps: ContactDeps): Promise<{ text: string; isError: boolean }> {
  const raw = (input as { sites?: unknown } | null)?.sites;
  const sites = new Map<string, URL>();
  const via = new Map<string, string>();
  const bad: string[] = [];
  const entries = await Promise.all((Array.isArray(raw) ? raw.map(String) : []).map(async entry => {
    const url = siteAddress(entry);
    if (!url) return { entry, url: null as URL | null };
    const resolved = await throughListing(url, deps).catch(() => ({ url, via: undefined }));
    if (resolved.via) via.set(bare(resolved.url.hostname), resolved.via);
    return { entry, url: resolved.url };
  }));
  for (const { entry, url } of entries) {
    const key = url && `${bare(url.hostname)}${url.pathname}`;
    if (!url || !key) bad.push(entry);
    else if (!sites.has(key)) sites.set(key, url);
  }
  if (!sites.size) return { text: 'error INVALID_ARGUMENT: give at least one site, for example example.com', isError: true };
  const render = (input as { render?: unknown } | null)?.render === true;
  const wantGaps = (input as { gaps?: unknown } | null)?.gaps === true;
  const tabGate = createGate(SITE_CONCURRENCY);
  const fastGate = createGate(FAST_CONCURRENCY);
  const hurry = createHurry(sites.size, 400, LEFT_OUT_MS);
  const before = await deps.layer.tabs().catch(() => null);
  const results = await Promise.all(
    [...sites.values()].map(url => {
      const site = Symbol(url.href);
      const begun = <T>(work: () => Promise<T>) => () => { hurry.begin(site); return work(); };
      return hurry.within<SiteResult>(site, async late => {
        const own = { ...deps, signal: AbortSignal.any([deps.signal, late]) };
        const fast = render ? null : await fastGate(begun(() => readSiteFast(own, url)));
        if (fast) return fast;
        hurry.waits(site);
        return tabGate(begun(() => readSiteInTabs(own, url)));
      }, seconds => ({ site: bare(url.hostname), found: { emails: new Set(), phones: new Set(), social: new Set(), tech: new Set() }, read: [], problem: `had not answered after ${seconds} s, long after the other sites were read; report it as not reachable now` }));
    }),
  );
  const back = before?.activeTabId;
  if (back !== null && back !== undefined) await deps.layer.call('tabs', { action: 'select', tabId: back }).catch(() => undefined);

  const mail = new Map<string, Promise<boolean | undefined>>();
  const check = deps.receivesMail ?? (domain => receivesMail(domain, deps.signal));
  for (const r of results) for (const e of r.found.emails) {
    const domain = e.split('@')[1] ?? '';
    if (!mail.has(domain)) mail.set(domain, check(domain));
  }
  const lines: string[] = [];
  let withEmail = 0;
  for (const r of results) {
    const emails: string[] = [];
    for (const e of r.found.emails) {
      const ok = await mail.get(e.split('@')[1] ?? '');
      const kind = emailKind(e, r.site);
      emails.push(ok === false ? `${e} (domain takes no mail)` : ok === undefined ? `${e} (domain not checked${kind ? `, ${kind}` : ''})` : kind ? `${e} (${kind})` : e);
    }
    if (emails.length) withEmail++;
    lines.push(
      [
        `## ${r.site}${r.title ? ` · ${r.title}` : ''}`,
        ...(via.get(bare(r.site.replace(/^https?:\/\//, '').split('/')[0] ?? '')) ? [`the organization's own site, named by: ${via.get(bare(r.site.replace(/^https?:\/\//, '').split('/')[0] ?? ''))}`] : []),
        ...(r.problem ? [`problem: ${r.problem}`] : []),
        `emails: ${emails.join(', ') || 'none published on the pages read'}`,
        ...(r.found.people?.size ? [`people (named with a role on the company's own pages; their e-mail is not known unless shown above): ${[...r.found.people.keys()].slice(0, 6).join('; ')}`] : []),
        ...(r.found.phones.size ? [`phones: ${[...r.found.phones].slice(0, 6).join(', ')}`] : []),
        ...(r.found.social.size ? [`social: ${[...r.found.social].slice(0, 8).join(' ')}`] : []),
        ...(r.found.tech.size ? [`built with: ${[...r.found.tech].join(', ')}`] : []),
        ...(wantGaps ? [r.gaps ? `home page shows (a vendor not detected is not proof the business lacks it): ${r.gaps.join('; ')}` : 'home page facts: not read (the site needed a tab; read it and look)'] : []),
        `pages read: ${r.read.join(' ') || 'none'}${r.direct ? ' (direct)' : ''}`,
      ].join('\n'),
    );
  }
  const head = `find_contacts · ${results.length} sites, ${withEmail} with an e-mail address. A site with none publishes none on the pages read: report it that way. "domain takes mail" is not proof that the mailbox exists.${results.some(r => r.problem) ? ' A site with a problem line is finished: its answer is that line; do not look for it through other tools.' : ''}${results.some(r => r.direct) ? ' Sites marked direct were read without a tab, so an address a page draws only by script was not seen: for a site that shows one in the browser, call again with render true.' : ''}${bad.length ? ` Not addresses: ${bad.join(', ')}.` : ''}`;
  return { text: `${head}\n${deps.layer.wrap(lines.join('\n\n'), { site: 'business websites' })}`, isError: results.every(r => !r.read.length) };
}

export interface SiteContacts {
  entry: string;
  /** The site the contacts were read on (the organization's own). */
  site?: string;
  /** The listing page that named the site, when the entry was a post or job ad. */
  via?: string;
  /** Addresses published on the site, those on its own domain first; none whose domain takes no mail. */
  emails: string[];
  phones: string[];
  /** The pages read, so each address has a source. */
  read: string[];
  /** The page each address was read on, where known. */
  emailPages?: Record<string, string>;
  /** People the site itself names with a role, the one who most surely decides first. */
  people?: Array<{ name: string; title: string }>;
  problem?: string;
}

const whoDecides = (people: Map<string, string>) =>
  [...people.keys()].map(k => ({ name: k.slice(0, k.indexOf(', ')), title: k.slice(k.indexOf(', ') + 2) })).filter(p => titleRank(p.title) >= 40).sort((a, b) => titleRank(b.title) - titleRank(a.title));

/**
 * Contacts for many entries at once, as data (for the lead book's enrich): a home address is read as it is; a deeper page (a post, a job ad) is read through
 * the organization its structured data names, and never on the board's own site, whose addresses are the board's and not the buyer's.
 */
export async function contactsFor(rawEntries: string[], deps: ContactDeps): Promise<SiteContacts[]> {
  const tabGate = createGate(SITE_CONCURRENCY);
  const fastGate = createGate(FAST_CONCURRENCY);
  const sites = new Map<string, Promise<SiteResult>>();
  const mail = new Map<string, Promise<boolean | undefined>>();
  const check = deps.receivesMail ?? (domain => receivesMail(domain, deps.signal));
  return Promise.all(
    rawEntries.map(async (entry): Promise<SiteContacts> => {
      const none = (problem: string, extra: Partial<SiteContacts> = {}): SiteContacts => ({ entry, emails: [], phones: [], read: [], problem, ...extra });
      const url = siteAddress(entry);
      if (!url) return none('not a web address');
      const deep = url.pathname.replace(/\/+$/, '') !== '';
      const { url: home, via } = deep ? await throughListing(url, deps).catch(() => ({ url, via: undefined })) : { url, via: undefined };
      if (deep && !via) return none('the page names no website of its own (a post or listing on a platform): reach them through the page');
      const origin = new URL(home.origin);
      let reading = sites.get(origin.href);
      if (!reading) {
        reading = (async () => (await fastGate(() => readSiteFast(deps, origin))) ?? (await tabGate(() => readSiteInTabs(deps, origin))))();
        sites.set(origin.href, reading);
      }
      const r = await reading.catch(() => null);
      if (!r) return none('the site could not be read', { site: origin.href, ...(via ? { via } : {}) });
      const own = bare(origin.hostname);
      // A business whose site shows no address often gives it on the Facebook page its own site links: read once, in the person's browser.
      const facebook = r.found.emails.size || deps.signal.aborted ? undefined : [...r.found.social].find(u => /(^|\.)facebook\.com$/i.test(new URL(u).hostname));
      if (facebook && (!deps.allowed || deps.allowed(facebook))) {
        const text = await tabGate(() => readTextInTab(deps.layer, facebook, AbortSignal.any([deps.signal, AbortSignal.timeout(PAGE_TIMEOUT_MS)])));
        // The page's own details come before its posts, where other people's addresses may stand.
        for (const e of emailsIn((text ?? '').slice(0, 3_000))) { r.found.emails.add(e); (r.found.pages ??= new Map()).set(e, facebook); }
      }
      const emails: string[] = [];
      for (const e of r.found.emails) {
        const domain = e.split('@')[1] ?? '';
        if (!mail.has(domain)) mail.set(domain, check(domain));
        if ((await mail.get(domain)) !== false) emails.push(e);
      }
      emails.sort((a, b) => Number(!(b.split('@')[1] ?? '').endsWith(own)) - Number(!(a.split('@')[1] ?? '').endsWith(own)));
      return { entry, site: origin.href, ...(via ? { via } : {}), emails, phones: [...r.found.phones], read: r.read, ...(r.found.people?.size ? { people: whoDecides(r.found.people) } : {}), ...(r.found.pages ? { emailPages: Object.fromEntries(r.found.pages) } : {}), ...(r.problem ? { problem: r.problem } : {}) };
    }),
  );
}
