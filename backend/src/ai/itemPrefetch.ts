/**
 * While an answer is being written, its items are already looked up: each finished card name warms its photo lookup, and
 * each finished card block starts the search for those items' own pages. The reader then waits for little or nothing
 * after the last word, and slow websites get longer without making anyone wait.
 */
import { fetchPage, warmSubject, type PageFetch } from './answerPictures.js';
import { OWN_PAGE_SEARCHES, itemSearchQueries, namesNeedingOwnSite, type LinkPage } from './itemLinks.js';

/** The same bound as the finished answer: at most this many item names are searched early. */
const EARLY_SEARCHED = OWN_PAGE_SEARCHES, WARMED = 24, EARLY_SEARCH_MS = 8_000;
const FINISHED_BLOCK = /(?:^|\n)[ \t]{0,8}```cards[^\n]*\n[\s\S]*?\n[ \t]{0,8}```/g;

export interface Prefetch {
  /** Reads each address once, however often it is asked for. */
  read: PageFetch;
  follow: (text: string) => void;
  /** Names already searched for their own page, and the pages those searches found. */
  searched: Set<string>;
  pages: () => Promise<string[]>;
}

export function itemPrefetch(options: { read?: PageFetch; known: () => readonly LinkPage[];
  search?: (names: string[], signal: AbortSignal) => Promise<string[]> }): Prefetch {
  const fetched = new Map<string, ReturnType<PageFetch>>();
  const read: PageFetch = (url, signal) => {
    let reading = fetched.get(url);
    if (!reading) {
      reading = (options.read ?? fetchPage)(url, signal);
      fetched.set(url, reading);
      reading.catch(() => fetched.delete(url));
    }
    return reading;
  };
  const warmed = new Set<string>(), searched = new Set<string>();
  const searches: Array<Promise<string[]>> = [];
  return {
    read, searched,
    pages: async () => (await Promise.all(searches)).flat(),
    follow(text) {
      // Only a name whose line is complete is looked up.
      for (const match of text.matchAll(/(?:^|\n)[ \t]{0,8}#\s+([^\n|]{3,80})(?:\|[^\n]*)?\n/g)) {
        const name = match[1]!.replace(/\{[^}]*\}|\*\*/g, '').trim();
        if (!/```cards/.test(text) || warmed.has(name) || warmed.size >= WARMED) continue;
        warmed.add(name);
        warmSubject(name, read, AbortSignal.timeout(EARLY_SEARCH_MS));
      }
      if (!options.search) return;
      const blocks = text.match(FINISHED_BLOCK)?.join('\n') ?? '';
      const names = namesNeedingOwnSite(blocks, options.known()).filter(name => !searched.has(name)).slice(0, EARLY_SEARCHED - searched.size);
      if (!names.length) return;
      for (const name of names) searched.add(name);
      searches.push(options.search(itemSearchQueries(blocks, names), AbortSignal.timeout(EARLY_SEARCH_MS)).catch(() => []));
    },
  };
}
