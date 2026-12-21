/**
 * Gives each shown item a real link and, when the writer asked for one, an action button. The server chooses every
 * address from pages a search returned, or a plain web search for the item's name. Addresses written in the answer are
 * removed, so neither the model nor text on a page decides where the reader is sent. Nothing is bought, booked or sent:
 * a button only opens a page.
 */
import { containsCredentialSecretText } from '../security/egress/dataClassification.js';
import { namesSubject, nameTokens } from './pictureMatch.js';

export interface LinkPage { url: string; title: string }
export type LinkKind = 'official' | 'page' | 'search';

const CARDS = /(^|\n)([ \t]{0,8})```cards[^\n]*\n([\s\S]*?)\n[ \t]{0,8}```/g;
/** Encyclopedias, libraries and social or video sites are never an item's own website. */
const NEVER_OFFICIAL = /(?:^|\.)(?:wikipedia|wikimedia|youtube|facebook|instagram|reddit|x|twitter|tiktok|pinterest|quora|medium|blogspot|wordpress)\./i;
const REFERENCE = /(?:^|\.)(?:wikipedia|wikimedia)\.org$/i;

function secure(url: string): URL | undefined {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password && !/[|()\s<>"]/.test(url) && url.length <= 600 ? parsed : undefined;
  } catch { return undefined; }
}

/** A bound on search spend per answer, high enough that a long list of repositories or shops is linked whole. */
export const OWN_PAGE_SEARCHES = 24;

/** A page comparing or listing several things is not any one item's page. */
const severalThings = (url: URL, title = '') => /\/compare\b|[?&](?:product|compare|ids?)\d?=|price[-_]?list|[-_/](?:best|top)[-_]|[-_]under[-_]\d/i.test(url.pathname + url.search)
  || /\b(?:best|top \d+|price list|under (?:rs\.? ?)?\d|compare[ds]?|vs\.?)\b/i.test(title);

/** The name a site is registered under: "samsung" for www.samsung.com or samsung.com.pk. */
function siteName(host: string): string {
  const parts = host.toLowerCase().replace(/^www\./, '').split('.');
  const suffix = parts.length > 2 && parts[parts.length - 2]!.length <= 3 ? 3 : 2;
  return (parts[parts.length - suffix] ?? parts[0]!).replace(/-/g, '');
}

/** Only a site registered under the item's own name counts as official; look-alike shops do not. */
export function isOwnSite(name: string, host: string): boolean {
  if (NEVER_OFFICIAL.test(host)) return false;
  const tokens = nameTokens(name), site = siteName(host);
  const first = tokens[0] ?? '';
  const forms = [first, first + (tokens[1] ?? ''), tokens.join('')].filter(form => form.length >= 3);
  return forms.some(form => site === form || ['mobile', 'mobility', 'global', 'official'].some(end => site === form + end));
}

const slugWords = (url: URL) => { try { return decodeURIComponent(url.pathname).replace(/[/_.+-]+/g, ' '); } catch { return ''; } };

/** Pages for exactly this item: those whose own address names it come before those whose title does. */
function itemPages(name: string, pages: readonly LinkPage[]): URL[] {
  const known = pages.flatMap(page => {
    const url = secure(page.url);
    return url && !REFERENCE.test(url.hostname) && !NEVER_OFFICIAL.test(url.hostname) && !severalThings(url, page.title) ? [{ url, title: page.title }] : [];
  });
  const byAddress = known.filter(page => namesSubject(name, slugWords(page.url)));
  const byTitle = known.filter(page => !byAddress.includes(page) && namesSubject(name, page.title));
  return [...byAddress, ...byTitle].map(page => page.url);
}

/** Found pages of exactly this item, the item's own site first. */
export function ownPageAddresses(name: string, pages: readonly LinkPage[]): string[] {
  const found = itemPages(name, pages);
  return [...found.filter(url => isOwnSite(name, url.hostname)), ...found.filter(url => !isOwnSite(name, url.hostname))].map(url => url.href);
}

/** Two-letter endings that are used worldwide, so they say nothing about a country. */
const WORLDWIDE = new Set(['ai', 'co', 'io', 'me', 'tv', 'cc', 'gg', 'fm', 'to', 'ly', 'so', 'sh']);
const country = (host: string) => { const end = host.split('.').pop()!.toLowerCase(); return end.length === 2 && !WORLDWIDE.has(end) ? end : ''; };

/** The country the search found most of its pages in, when several agree: where this reader is buying. */
export function searchedCountry(pages: readonly LinkPage[]): string {
  const hosts = new Map<string, Set<string>>();
  for (const page of pages) {
    const url = secure(page.url), end = url && country(url.hostname);
    if (end) hosts.set(end, (hosts.get(end) ?? new Set()).add(url!.hostname));
  }
  const [first, second] = [...hosts].sort((a, b) => b[1].size - a[1].size);
  return first && first[1].size >= 3 && first[1].size > (second?.[1].size ?? 0) ? first[0] : '';
}

/** The card's own button words, so a card that says "View repo" is searched for as a repo and one that says "Buy" as a purchase. */
const searchWords = (label: string) => label.replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 30);

/** "View repo @ github.com/owner/name": the words of the button, the one site it opens and, when the writer knows it, the
 * page's path there. These only choose among found pages and word the search; they are never opened as an address. */
const SITE_SUFFIX = /\s*@\s*((?:[a-z0-9-]+\.)+[a-z]{2,})((?:\/[\w.-]+){0,4})\/?\s*$/i;
/** A card's own address line, when the button names no site, says which page the writer means: the same kind of hint. */
function hinted(action: string, address: string | undefined): string {
  const url = address && !buttonSite(action) ? secure(address) : undefined;
  return url && url.pathname.split('/').filter(Boolean).length >= 2 && !url.search ? `${action} @ ${url.hostname}${url.pathname.replace(/\/$/, '')}` : action;
}
function buttonSite(label: string): { host: string; path: string } | undefined {
  const found = SITE_SUFFIX.exec(label);
  return found ? { host: found[1]!.toLowerCase().replace(/^www\./, ''), path: found[2] ?? '' } : undefined;
}
/** Words that search for that page: its own path and site, or the item's name and site. */
const siteSearch = (name: string, { host, path }: { host: string; path: string }) => `${path ? path.slice(1) : name} ${host}`;
const buttonWords = (label: string) => label.replace(SITE_SUFFIX, '').trim();

/** The item's own page on that site: the site itself (not its API or file hosts), with the item named where an item's page
 * sits (the first two parts of the address, or the end of a short one), the shortest address first. A file deep inside
 * another project that only mentions the item is not its page. */
function pageOnSite(name: string, { host, path }: { host: string; path: string }, pages: readonly LinkPage[]): URL | undefined {
  const parts = (url: URL) => url.pathname.split('/').filter(Boolean);
  const named = (words: string[]) => namesSubject(name, words.join(' ').replace(/[_.+-]+/g, ' '));
  const here = (url: URL) => url.hostname.replace(/^www\./, '') === host;
  // A known path is matched exactly (a fork or look-alike has another), and nothing else will do.
  const wanted = path.toLowerCase();
  const candidates = wanted
    ? pages.flatMap(page => { const url = secure(page.url); return url && here(url) && (url.pathname.toLowerCase() + '/').startsWith(wanted + '/') ? [url] : []; })
    : itemPages(name, pages).filter(url => here(url) && (named(parts(url).slice(0, 2)) || parts(url).length <= 3 && named(parts(url).slice(-1))));
  // A project that moved to an account named after itself (name/name) is its own page too, never someone's fork.
  const moved = wanted && !candidates.length
    ? itemPages(name, pages).filter(url => here(url) && parts(url).length >= 2 && named(parts(url).slice(0, 1)) && named(parts(url).slice(1, 2))) : [];
  const best = [...candidates, ...moved].sort((a, b) => parts(a).length - parts(b).length)[0];
  // A release list or a file under the named path proves the page exists: its front is opened, spelled as found.
  return best && wanted ? new URL('/' + best.pathname.split('/').filter(Boolean).slice(0, wanted.split('/').length - 1).join('/'), best) : best;
}

/** What to search so that an item's button has a page to open: its name with the button's own site or words. */
export const itemSearchQuery = (name: string, label = '') => {
  const site = buttonSite(label);
  return site ? siteSearch(name, site) : name + ' ' + (searchWords(label) || 'buy');
};

export function chooseLink(name: string, pages: readonly LinkPage[], wantsAction: boolean, actionLabel = ''): { url: string; kind: LinkKind } | undefined {
  const site = buttonSite(actionLabel);
  if (site) {
    const there = pageOnSite(name, site, pages);
    if (there) return { url: there.href, kind: isOwnSite(name, there.hostname) ? 'official' : 'page' };
    if (!wantsAction) return;
    return { url: searchAddress(site.path ? siteSearch(name, site) : `${name} site:${site.host}`), kind: 'search' };
  }
  const local = searchedCountry(pages);
  // A shop of another country is never offered when the search shows where the reader is buying.
  const found = itemPages(name, pages).filter(url => !local || !country(url.hostname) || country(url.hostname) === local);
  const own = found.filter(url => isOwnSite(name, url.hostname));
  // A worldwide address comes before a country copy of the same name.
  const official = own.find(url => !country(url.hostname)) ?? own[0];
  if (official) return { url: official.href, kind: 'official' };
  if (found[0]) return { url: found[0].href, kind: 'page' };
  if (!wantsAction) return;
  return { url: searchAddress(name + ' ' + (searchWords(actionLabel) || 'buy')), kind: 'search' };
}

const searchAddress = (query: string) => 'https://www.google.com/search?q=' + encodeURIComponent(query).replace(/[()]/g, c => '%' + c.charCodeAt(0).toString(16));

const plain = (words: string) => words.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
/** The last part of the address is the item's own name, however it is punctuated. */
function endsInName(name: string, url: URL): boolean {
  const last = plain(url.pathname.split('/').filter(Boolean).pop() ?? ''), wanted = plain(name);
  return last.length >= 3 && (wanted.includes(last) || last.includes(wanted));
}

/** Named pages the search did not return, asked for directly to see that they exist. Only on a site the search itself
 * returned pages from, at a short address ending in the item's own name, so an answer cannot send a read anywhere it likes. */
export async function confirmNamedPages(answer: string, pages: readonly LinkPage[],
  read: (url: string) => Promise<{ finalUrl: string }>): Promise<LinkPage[]> {
  const host = (url: string) => secure(url)?.hostname.replace(/^www\./, '');
  const known = new Set(pages.map(page => host(page.url)));
  const wanted = new Map<string, string>();
  for (const [name, action] of cardButtons(answer)) {
    const site = buttonSite(action);
    if (!safeName(name) || !site?.path || site.path.length > 100 || !known.has(site.host) || pageOnSite(name, site, pages)) continue;
    const url = secure(`https://${site.host}${site.path}`);
    if (url && url.pathname === site.path && !containsCredentialSecretText(site.path) && endsInName(name, url)) wanted.set(url.href, name);
  }
  const found = await Promise.all([...wanted].slice(0, OWN_PAGE_SEARCHES).map(async ([url, name]) => {
    try {
      const end = secure((await read(url)).finalUrl);
      return end && host(end.href) === host(url) && endsInName(name, end) ? [{ url, title: name }] : [];
    } catch { return []; }
  }));
  return found.flat();
}

/** A search worded for one site: a visitor's city does not belong in it. */
export const isSiteQuery = (query: string) => /(?:^| )(?:[a-z0-9-]+\.)+[a-z]{2,}$/i.test(query);

/** Items with an action button for which no page of that exact item has been found yet. */
export function namesNeedingOwnSite(answer: string, pages: readonly LinkPage[]): string[] {
  const names: string[] = [];
  for (const match of answer.matchAll(CARDS)) {
    let name = '';
    for (const line of match[3]!.split('\n')) {
      const text = line.trim();
      if (text.startsWith('#')) name = cleanName(text);
      else if (text.startsWith('>') && name && safeName(name) && !names.includes(name)) {
        const site = buttonSite(actionWords(text));
        if (site ? !pageOnSite(name, site, pages) : !itemPages(name, pages).length) names.push(name);
      }
    }
  }
  return names.slice(0, OWN_PAGE_SEARCHES);
}

/** Each card's button words by item name, with the site its own address line points to when the button names none. */
function cardButtons(answer: string): Map<string, string> {
  const buttons = new Map<string, string>(), addresses = new Map<string, string>();
  for (const match of answer.matchAll(CARDS)) {
    let name = '';
    for (const line of match[3]!.split('\n')) {
      const text = line.trim();
      if (text.startsWith('#')) name = cleanName(text);
      else if (name && text.startsWith('>') && !buttons.has(name)) buttons.set(name, actionWords(text));
      else if (name && /^https:\/\/\S+$/i.test(text) && !addresses.has(name)) addresses.set(name, text);
    }
  }
  return new Map([...buttons].map(([name, action]) => [name, hinted(action, addresses.get(name))]));
}

/** The search for each of those names, worded by its own button. */
export function itemSearchQueries(answer: string, names: readonly string[]): string[] {
  const labels = cardButtons(answer);
  return names.map(name => itemSearchQuery(name, labels.get(name)));
}

/** Companies, tools and services whose website the writer does not know and asks the server to find: a card line "@ site". */
export function namesAskingSite(answer: string, pages: readonly LinkPage[]): string[] {
  const names: string[] = [];
  for (const match of answer.matchAll(CARDS)) {
    let name = '';
    for (const line of match[3]!.split('\n')) {
      const text = line.trim();
      if (text.startsWith('#')) name = cleanName(text);
      else if (/^@\s*site\b/i.test(text) && name && safeName(name) && !names.includes(name) && !itemPages(name, pages).some(url => isOwnSite(name, url.hostname))) names.push(name);
    }
  }
  return names.slice(0, OWN_PAGE_SEARCHES);
}

const cleanName = (line: string) => line.replace(/^#+\s*/, '').split('|')[0]!.replace(/\{[^}]*\}|\*\*|\[\d{1,3}\]/g, '').trim().slice(0, 80);
/** Account, phone and card numbers, addresses and keys are never searched for or put into a link. */
const safeName = (name: string) => name.length >= 3 && !containsCredentialSecretText(name) && !/@|https?:|\d[\d\s().-]{6,}\d/i.test(name);
const actionWords = (line: string) => line.replace(/^>\s*/, '').replace(/https?:\/\/\S+/gi, '').split('|')[0]!.replace(/\*\*|[<>]/g, '').trim().slice(0, 120);

/** At most this many sellers are listed under one item. */
const SELLERS = 20;
const sellerWords = (text: string) => text.replace(/https?:\/\/\S+|\*\*|[<>|`]|\{[^}]*\}|\[\d{1,3}\]/gi, '').replace(/\s+/g, ' ').trim().slice(0, 60);

/** The found page of exactly this item on this seller's own site, if the search returned one. */
export function sellerPage(item: string, seller: string, pages: readonly LinkPage[]): string | undefined {
  const named = nameTokens(seller).join(''), first = nameTokens(seller)[0] ?? '';
  if (named.length < 3) return;
  const local = searchedCountry(pages);
  return itemPages(item, pages).find(url => {
    const site = siteName(url.hostname);
    const same = site === named || site.length >= 4 && named.includes(site) || first.length >= 4 && site.includes(first);
    return same && (!local || !country(url.hostname) || country(url.hostname) === local);
  })?.href;
}

export function addItemLinks(answer: string, pages: readonly LinkPage[]): { answer: string; urls: string[] } {
  const urls: string[] = [];
  const rewritten = answer.replace(CARDS, (_whole, lead: string, indent: string, body: string) => {
    const cards: string[][] = [[]];
    for (const line of body.split('\n')) {
      if (line.trim().startsWith('#')) cards.push([line]); else cards[cards.length - 1]!.push(line);
    }
    const out = cards.flatMap(lines => {
      const head = lines[0];
      if (!head?.trim().startsWith('#')) return lines;
      let action: string | undefined;
      // The website the writer gave for a company or service, kept when the card sells nothing and the server finds no page of its own.
      let ownSite: string | undefined, askedSite = false;
      const sellers: Array<{ store: string; price: string }> = [];
      // The writer's addresses and action lines are replaced by the server's own.
      const kept = lines.slice(1).filter(line => {
        const text = line.trim();
        if (text.startsWith('>')) { action ??= actionWords(text); return false; }
        if (text.startsWith('~')) {
          const [store = '', price = ''] = text.slice(1).split('|').map(sellerWords);
          if (store && sellers.length < SELLERS) sellers.push({ store, price });
          return false;
        }
        if (/^@\s*site\b/i.test(text)) { askedSite = true; return false; }
        if (/^https:\/\/\S+$/i.test(text)) { ownSite ??= text; return false; }
        return !/^https?:\/\/\S+$/i.test(text);
      });
      const name = cleanName(head.trim());
      // Each seller is linked only to a page the search returned for this item on that seller's site.
      const listed = sellers.map(({ store, price }) => {
        const url = !safeName(name) ? undefined : sellerPage(name, store, pages)
          ?? (safeName(store) ? 'https://www.google.com/search?q=' + encodeURIComponent(`${name} ${store}`).replace(/[()]/g, c => '%' + c.charCodeAt(0).toString(16)) : undefined);
        if (url) urls.push(url);
        return `${indent}~ ${store} | ${price} | ${url ?? ''}`;
      });
      kept.push(...listed);
      // A company, tool or service (a card that sells nothing and has a website, or asked for one) is shown with its own site and logo: the
      // server's official page when the search found one, otherwise the writer's own address.
      const company = action === undefined && (ownSite !== undefined || askedSite);
      const withSite = (extra: string[], site = ownSite) => company && site ? [...extra, site] : extra;
      if (!safeName(name)) return [head, ...withSite(kept)];
      // A card that names its sellers sends Buy to the first of them, never to some other store.
      const first = listed.map(line => line.split('|')[2]?.trim()).find(Boolean);
      const link = action && first ? { url: first, kind: first.startsWith('https://www.google.com/search?') ? 'search' as const : 'page' as const }
        : chooseLink(name, pages, Boolean(action), action === undefined ? '' : hinted(action, ownSite));
      if (company) {
        // The writer's own address stands when it is registered under the company's name: a search can return a
        // same-named mirror in another country. Otherwise the official page the search found.
        const given = ownSite ? secure(ownSite) : undefined;
        const site = given && isOwnSite(name, given.hostname) ? ownSite : link?.kind === 'official' ? link.url : ownSite;
        if (site) urls.push(site);
        return [head, ...withSite(kept, site)];
      }
      if (!link) return [head, ...kept];
      urls.push(link.url);
      return [head, `${indent}> ${link.url} | ${buttonWords(action ?? '').slice(0, 40)} | ${link.kind}`, ...kept];
    });
    return `${lead}${indent}\`\`\`cards\n${out.join('\n')}\n${indent}\`\`\``;
  });
  return { answer: rewritten, urls };
}

const WRITTEN_LINK = /\[([^\]\n]{2,90})\]\((https:\/\/[^)\s]{4,600})\)/g;

/** A bold name that opens a list line or a table row: what that line is about. */
const LEADING_NAME = /^(\s{0,6}(?:(?:[-*+]|\d{1,2}[.)])\s+|\|\s*))\*\*([^*[\]|`]{4,90}?)(:?)\*\*/;

/** A product, course or service is written as a name: a model number, or several capitalised words. */
const writtenAsName = (name: string) => {
  const words = name.trim().split(/\s+/).filter(word => word.length > 3 || /\d/.test(word));
  return /\d/.test(name) || words.length > 1 && words.every(word => !/^\p{Ll}+$/u.test(word));
};

/** Such a name opens the page the search found for it, so a course, product or tool named in a list is one tap away.
 * Only found pages are used; a name with none, or already linked, or inside a code block, stays as written. */
export function linkNamedItems(answer: string, pages: readonly LinkPage[]): { answer: string; urls: string[] } {
  const urls: string[] = [];
  let code = false;
  const lines = answer.split('\n').map(line => {
    if (/^\s*```/.test(line)) code = !code;
    const found = code ? null : LEADING_NAME.exec(line);
    if (!found) return line;
    const [whole, lead, name, colon] = found;
    const link = safeName(name!) ? chooseLink(name!.trim(), pages, false) : undefined;
    // An ordinary term in an explanation ("Piston", "Connecting rod") is only linked to a site of that very name.
    if (!link || link.kind !== 'official' && !writtenAsName(name!)) return line;
    urls.push(link.url);
    return `${lead}**[${name}](${link.url})${colon}**${line.slice(whole!.length)}`;
  });
  // A link the writer wrote can be tapped only when a search found that page, or it is the plain front page of the
  // very thing it names. Anything else stays as words.
  code = false;
  for (const line of lines) {
    if (/^\s*```/.test(line)) code = !code;
    if (code) continue;
    for (const [, label, address] of line.matchAll(WRITTEN_LINK)) {
      const url = secure(address!);
      if (!url || urls.includes(address!)) continue;
      const front = url.pathname === '/' && !url.search && !url.hash && isOwnSite(cleanName(label!), url.hostname);
      if (front || pages.some(page => page.url === address)) urls.push(address!);
    }
  }
  return { answer: lines.join('\n'), urls };
}
