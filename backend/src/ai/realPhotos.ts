/**
 * Real photographs for a new site, found and checked while it is built.
 *
 * A page that searched for its own pictures showed empty boxes whenever the photo library refused the search (seen live
 * 2027-01-01: a watch site with four of them, reported as built with real photographs). The search is made here, once,
 * and the writer is given addresses that are written into the page.
 */

export interface Photo { url: string; credit: string }

const SEARCH = 'https://api.wikimedia.org/core/v1/commons/search/page?limit=30&q=';
// Photographs the library's own reviewers passed as sharp and well taken; any other only when these are too few.
const JUDGED = ' incategory:"Quality images"';
const ENOUGH = 3;
// The library asks automated callers to name themselves.
const CLIENT = { 'User-Agent': 'XrogaBuilder/1.0 (https://xroga.com)' };
const SUBJECTS = 4;
const EACH = 8;
const KEPT = 300;
const kept = new Map<string, Photo[]>();

/** A change to a site that is about its pictures, in the languages people ask in. */
export const ABOUT_PICTURES = /\b(?:photos?|photographs?|pictures?|images?|blur(?:ry|red)?|pixelated)\b|तस्वीर|फोटो|इमेज|पिक्चर|ब्लर|تصویر|فوٹو|امیج|پکچر/i;

/** Words that say what is being built, or how fine it is, and never what a photograph shows. */
const NOT_A_SUBJECT = new Set(('a an the my our your new one single page website web site app landing brand shop store company business agency studio service '
  + 'online official luxury premium modern cinematic beautiful best high end quality dark light animated interactive portfolio').split(' '));

const plain = (value: string) => value.replace(/[^\p{L}\p{N} '-]/gu, ' ').replace(/\s+/g, ' ').trim();

/** What the photographs should show: the plan's own "Photos:" line, or else the thing the request is for. */
export function photoSubjects(request: string, plan: readonly string[]): string[] {
  const named = plan.map((item) => /^\s*photos?\s*:\s*(.+)$/i.exec(item)?.[1]).find(Boolean);
  if (named) return [...new Set(named.split(/[;,]/).map(plain).filter((item) => item.length > 1 && item.length <= 40))].slice(0, SUBJECTS);
  const about = /\b(?:for|of|about)\s+([^.,;:\n]+?)(?=\s+(?:with|that|which|and|in|featuring|called|named)\b|[.,;:\n]|$)/i.exec(request)?.[1] ?? '';
  const words = plain(about).toLowerCase().split(' ').filter((word) => word.length > 2 && !NOT_A_SUBJECT.has(word));
  return words.length ? [words.at(-1)!] : [];
}

type Page = { title?: string; thumbnail?: { url?: string; width?: number; height?: number } };

export async function findPhotos(subject: string, signal: AbortSignal, fetcher: typeof fetch = fetch): Promise<Photo[]> {
  const key = subject.toLowerCase();
  const before = kept.get(key);
  if (before) return before;
  const search = async (more: string): Promise<Page[]> => {
    const answer = await fetcher(SEARCH + encodeURIComponent(`${subject}${more} filetype:bitmap filew:>2000`), { headers: CLIENT, signal }).catch(() => null);
    if (!answer?.ok) return [];
    return ((await answer.json().catch(() => null)) as { pages?: Page[] } | null)?.pages ?? [];
  };
  // Wide pictures only: a tall one cannot lead a screen.
  const wide = (list: Page[]) => list.filter((page) => page.title && page.thumbnail?.url && (page.thumbnail.width ?? 0) > (page.thumbnail.height ?? 0));
  const thing = key.split(' ').at(-1)!.replace(/s$/, '');
  // A word of its own: "e-Sneaker" is a car.
  const word = new RegExp(`(?<![\\p{L}\\p{N}-])${thing.replace(/[^\p{L}\p{N} ]/gu, '')}`, 'iu');
  const names = (page: Page) => word.test(page.title?.slice(5) ?? '');
  // The search also reads descriptions ("burger" once brought castles), so a picture counts when its own name says the thing.
  const pages = wide(await search(JUDGED)).filter(names);
  if (pages.length < ENOUGH) {
    const have = new Set(pages.map((page) => page.title));
    const rest = wide(await search('')).filter((page) => !have.has(page.title));
    pages.push(...rest.filter(names));
    if (pages.length < ENOUGH) pages.push(...rest.filter((page) => !names(page)));
  }
  const found = pages
    .slice(0, EACH)
    .map((page) => ({
      url: page.thumbnail!.url!.replace(/^\/\//, 'https://').split('?')[0]!.replace(/\d+px-(?=[^/]*$)/, '1920px-'),
      credit: `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title!.replace(/ /g, '_'))}`,
    }));
  if (found.length) {
    if (kept.size >= KEPT) kept.delete(kept.keys().next().value!);
    kept.set(key, found);
  }
  return found;
}

/** What the writer is told, or nothing when no photograph was found. */
export async function realPhotos(subjects: readonly string[], signal: AbortSignal, fetcher: typeof fetch = fetch): Promise<string> {
  const limit = AbortSignal.any([signal, AbortSignal.timeout(12_000)]);
  const lists: string[] = [];
  // One at a time: the library refuses a burst.
  for (const subject of subjects.slice(0, SUBJECTS)) {
    const found = await findPhotos(subject, limit, fetcher);
    if (found.length) lists.push(`${subject}:\n${found.map((photo) => `- ${photo.url} (credit: ${photo.credit})`).join('\n')}`);
  }
  if (!lists.length) return '';
  return 'REAL PHOTOGRAPHS FOR THIS SITE, found and checked for this build. Write these exact addresses into the page, and never another: do not write code that searches for pictures, '
    + 'and draw nothing to stand in for one. Each file name says what its picture shows: use those that really show this site\'s subject and leave the rest. Where the brand is the person\'s own (no real maker sells it), none of another maker\'s products is shown as theirs and nothing from another era: lead with a 3D model instead and use these only for settings and materials. The opening screen leads with a large one of them, brought to life with a slow camera push, layers parting in parallax or a light sweep; '
    + 'every product, card and section that shows a real thing has its own. Each is wide, so crop with object-fit:cover, and link each picture\'s credit page.\n'
    + lists.join('\n');
}
