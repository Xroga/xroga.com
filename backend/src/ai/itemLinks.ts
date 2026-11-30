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

/** The maker's own page that names exactly this item. */
function ownPage(name: string, pages: readonly LinkPage[]): boolean {
  return pages.some(page => {
    const url = secure(page.url);
    return Boolean(url) && !severalThings(url!) && isOwnSite(name, url!.hostname) && (namesSubject(name, page.title) || namesSubject(name, slugWords(url!)));
  });
}

export function chooseLink(name: string, pages: readonly LinkPage[], wantsAction: boolean): { url: string; kind: LinkKind } | undefined {
  const known = pages.flatMap(page => { const url = secure(page.url); return url && !REFERENCE.test(url.hostname) ? [{ url, title: page.title }] : []; });
  const names = (page: { url: URL; title: string }) => !severalThings(page.url) && (namesSubject(name, page.title) || namesSubject(name, slugWords(page.url)));
  const own = known.filter(page => isOwnSite(name, page.url.hostname));
  const official = own.find(names);
  if (official) return { url: official.url.href, kind: 'official' };
  const named = known.find(names);
  if (named) return { url: named.url.href, kind: 'page' };
  // No page names this item: the maker's own front page, keeping a country part such as /pk/, never another item's page.
  if (own[0] && nameTokens(name).length >= 2) {
    const country = /^\/([a-z]{2}(?:[-_][a-z]{2})?)(?:\/|$)/i.exec(own[0].url.pathname)?.[1];
    return { url: own[0].url.origin + '/' + (country ? country + '/' : ''), kind: 'official' };
  }
  if (!wantsAction) return;
  return { url: 'https://www.google.com/search?q=' + encodeURIComponent(name).replace(/[()]/g, c => '%' + c.charCodeAt(0).toString(16)), kind: 'search' };
}

const cleanName = (line: string) => line.replace(/^#+\s*/, '').split('|')[0]!.replace(/\{[^}]*\}|\*\*|\[\d{1,3}\]/g, '').trim().slice(0, 80);
/** Account, phone and card numbers, addresses and keys are never searched for or put into a link. */
const safeName = (name: string) => name.length >= 3 && !containsCredentialSecretText(name) && !/@|https?:|\d[\d\s().-]{6,}\d/i.test(name);
const actionWords = (line: string) => line.replace(/^>\s*/, '').replace(/https?:\/\/\S+/gi, '').split('|')[0]!.replace(/\*\*|[<>]/g, '').trim().slice(0, 40);

/** At most this many items are searched for their own page in one answer. */
const OWN_SITE_SEARCHES = 6;

/** A page comparing or listing several things is not any one item's page. */
const severalThings = (url: URL) => /\/compare\b|[?&](?:product|compare|ids?)\d?=/i.test(url.pathname + url.search);

/** Items with an action button whose own site is not among the searched pages. */
export function namesNeedingOwnSite(answer: string, pages: readonly LinkPage[]): string[] {
  const names: string[] = [];
  for (const match of answer.matchAll(CARDS)) {
    let name = '';
    for (const line of match[3]!.split('\n')) {
      const text = line.trim();
      if (text.startsWith('#')) name = cleanName(text);
      else if (text.startsWith('>') && name && safeName(name) && !names.includes(name) && !ownPage(name, pages)) names.push(name);
    }
  }
  return names.slice(0, OWN_SITE_SEARCHES);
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
      // The writer's addresses and action lines are replaced by the server's own.
      const kept = lines.slice(1).filter(line => {
        const text = line.trim();
        if (text.startsWith('>')) { action ??= actionWords(text); return false; }
        return !/^https?:\/\/\S+$/i.test(text);
      });
      const name = cleanName(head.trim());
      if (!safeName(name)) return [head, ...kept];
      const link = chooseLink(name, pages, Boolean(action));
      if (!link) return [head, ...kept];
      urls.push(link.url);
      return [head, `${indent}> ${link.url} | ${action ?? ''} | ${link.kind}`, ...kept];
    });
    return `${lead}${indent}\`\`\`cards\n${out.join('\n')}\n${indent}\`\`\``;
  });
  return { answer: rewritten, urls };
}
