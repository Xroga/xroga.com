// `web_search`: a search in one call. A search engine's results page is opened in a background tab (the navigation policy applies as for any tab), the results are read by
// the page itself as title, address and snippet, and the tab is closed again; the session's own tab is never left. Searching through result pages by clicking costs many turns
// and meets anti-bot checks; here a check the engine raises is reported, never bypassed, and another engine can be asked. Nothing leaves the browser except the page request
// the person's own browser would make (browser-use's `search()` helper made the same point for a no-browser search API; Xroga's search stays in the person's browser).
import type { SearchHit } from '../../probe/source';
import type { WebSearchArgs } from '../../protocol/schemas';
import type { ToolContext, ToolOutcome } from '../controller';
import { closeTab, openTab } from './navigate';
import { SearchGate } from './search-gate';

const gate = new SearchGate<SearchHit>();
/** For tests. */
export const searchGate = gate;
const TRANSIENT = /context with specified id|Detached|detached|Target closed|ERR_ABORTED|Execution context was destroyed|No frame/;

/** A results page that never answers is skipped for the next engine. */
const inTime = <T,>(work: Promise<T>): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([work, new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('the results page did not answer in 15 s')), 15_000); })]).finally(() => clearTimeout(timer));
};
const epochDay = () => Math.floor(Date.now() / 86_400_000);
const isoDay = (ago: number) => new Date(Date.now() - ago * 86_400_000).toISOString().slice(0, 10);

export const ENGINES = {
  // `days` is each engine's own date filter: the same one a person picks under "past week" or a custom range.
  google: (q: string, days?: number) => `https://www.google.com/search?q=${encodeURIComponent(q)}&hl=en${days ? `&tbs=qdr:d${days}` : ''}`,
  duckduckgo: (q: string, days?: number) => `https://html.duckduckgo.com/html/?q=${encodeURIComponent(q)}${days ? `&df=${isoDay(days)}..${isoDay(0)}` : ''}`,
  bing: (q: string, days?: number) => `https://www.bing.com/search?q=${encodeURIComponent(q)}&setlang=en${days ? `&filters=${encodeURIComponent(`ex1:"ez5_${epochDay() - days}_${epochDay()}"`)}` : ''}`,
} as const;
export type Engine = keyof typeof ENGINES;
const busy = new Set<number>();
/** A page with nothing on it to lose: a blank or new tab, a search engine's front page, or the results page of an earlier search. */
export function isStartOrResults(url: string): boolean {
  if (!url) return true;
  if (/^(about:blank|chrome:\/\/newtab\/?|chrome:\/\/new-tab-page\/?|edge:\/\/newtab\/?)$/i.test(url)) return true;
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, '');
    if (/^(google\.[a-z.]+|bing\.com|duckduckgo\.com|html\.duckduckgo\.com)$/.test(host)) {
      return u.pathname === '/' || u.pathname === '' || /^\/(search|html|webhp)\/?$/.test(u.pathname);
    }
  } catch { /* not a url */ }
  return false;
}
/** A check may point an engine at a local page instead (the scenarios do); empty in the product. */
export const engineOverride: Partial<Record<Engine, (q: string) => string>> = {};

export function describeHits(engine: string, query: string, hits: SearchHit[], blocked?: string): string[] {
  if (blocked) return [`web_search · ${engine} · "${query}" · the engine asked for a human check (${blocked}). It is not bypassed: try another engine, or ask the person to pass the check in a tab.`];
  if (!hits.length) return [`web_search · ${engine} · "${query}" · no results read. Try other words or another engine.`];
  return [
    `web_search · ${engine} · "${query}" · ${hits.length} result${hits.length === 1 ? '' : 's'}`,
    ...hits.flatMap((h, i) => [`${i + 1}. ${h.title}`, `   ${h.url}`, ...(h.snippet ? [`   ${h.snippet}`] : [])]),
  ];
}

const OPERATOR = /^(?:site|inurl|intitle|filetype|or|and|not)$/i;
/** The words a result must touch to be about the question: three letters or more, search operators and their values left out. */
export function queryWords(query: string): string[] {
  const plain = query.replace(/\b(?:site|inurl|intitle|filetype):\S+/gi, ' ');
  return [...new Set((plain.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter(w => !OPERATOR.test(w)))];
}
/** The sites a query asks for with site:, as host and path beginnings. */
const sitesOf = (query: string): string[] => [...query.matchAll(/(?<![-\w])site:([^\s"')]+)/gi)].map(m => m[1]!.toLowerCase().replace(/^\*?\.?(?:www\.)?/, '').replace(/\/+$/, ''));
const onSite = (url: string, site: string): boolean => {
  try { const u = new URL(url); const [host, ...path] = site.split('/'); return (u.hostname === host || u.hostname.endsWith(`.${host}`)) && u.pathname.toLowerCase().startsWith(path.length ? `/${path.join('/')}` : '/'); } catch { return false; }
};
/** An engine that answers a site: search only with other sites is not searching: it gives filler to a visitor it doubts (Bing, live 2026-12-24: game and
 * login pages for "site:reddit.com ..."). It is left alone like one that asked for a check. */
export const givesFiller = (query: string, hits: SearchHit[]): boolean => {
  const sites = sitesOf(query);
  return hits.length > 2 && sites.length > 0 && !hits.some(h => sites.some(s => onSite(h.url, s)));
};
/** The hits about the question: on the site it names, and sharing one word of a short question or two of a longer one in title, snippet or address. A query with no such words keeps every hit. */
export function relatedHits(query: string, hits: SearchHit[]): SearchHit[] {
  const words = queryWords(query).map(w => (w.length > 5 ? w.slice(0, -2) : w));
  const sites = sitesOf(query);
  const needed = words.length > 2 ? 2 : 1;
  if (sites.length) hits = hits.filter(h => sites.some(s => onSite(h.url, s)));
  if (!words.length) return hits;
  return hits.filter(h => {
    const text = `${h.title} ${h.snippet ?? ''} ${h.url}`.toLowerCase();
    return words.filter(w => text.includes(w)).length >= needed;
  });
}

/** Several searches in one call: each runs at once, spread over the engines (an engine is never hit in a burst, so the rest wait their turn), and the answers come back together in one reply. */
export async function webSearch(ctx: ToolContext, args: WebSearchArgs): Promise<ToolOutcome> {
  const { more, ...first } = args;
  const extra = [...new Set((more ?? []).map(q => q.trim()).filter(q => q.length >= 2 && q.toLowerCase() !== args.query.trim().toLowerCase()))];
  if (!extra.length) return searchOnce(ctx, first as WebSearchArgs);
  const names = Object.keys(ENGINES) as Engine[];
  const start = Math.max(0, names.indexOf(args.engine ?? 'google'));
  const queries = [args.query, ...extra];
  const outcomes = await Promise.all(
    queries.map((query, i) => searchOnce(ctx, { ...first, query, engine: args.engine ?? names[(start + i) % names.length] } as WebSearchArgs).catch((error: unknown) => ({
      data: { query, hits: [] as SearchHit[] },
      lines: [`web_search · "${query}" · failed: ${error instanceof Error ? error.message : String(error)}`],
    } as ToolOutcome))),
  );
  return { data: { searches: outcomes.map(o => o.data) } as never, lines: [`${queries.length} searches in one call`, ...outcomes.flatMap(o => ['', ...(o.lines ?? [])])] };
}

async function searchOnce(ctx: ToolContext, args: WebSearchArgs): Promise<ToolOutcome> {
  const asked: Engine = args.engine ?? 'google';
  const query = args.query.trim();
  // The same question read lately is answered from that read; an engine that just asked for a human check is left alone and another is used.
  const asking = args.days ? `${query} (last ${args.days} days)` : query;
  const cachedHit = gate.cached(asked, asking);
  if (cachedHit) return { data: { engine: asked, query, hits: cachedHit.hits }, lines: [`(read earlier in this run; reused)`, ...describeHits(asked, query, cachedHit.hits)] };
  const chosen = gate.pick(asked, Object.keys(ENGINES));
  if (!chosen) {
    const note = `web_search · every engine asked for a human check a short while ago and is being left alone. Do not search again now: read the pages already found, open a firm's own site, or ask the person to pass a check in a tab.`;
    return { data: { engine: asked, query, hits: [], blocked: 'all engines resting' }, lines: [note] };
  }
  // An engine that answers with nothing, or with a human check, is not the end of the search: the next engine is asked in the same call, so no model turn is spent on it.
  const order: Engine[] = [chosen as Engine, ...(Object.keys(ENGINES) as Engine[]).filter(e => e !== chosen)];
  let engine = order[0]!;
  let hits: SearchHit[] = [];
  let blocked: string | undefined;
  const skipped: string[] = [];
  for (const candidate of order) {
    if (ctx.signal?.aborted) break;
    if (candidate !== order[0] && gate.pick(candidate, [candidate]) !== candidate) continue;
    engine = candidate;
    const pause = gate.wait(engine);
    if (pause > 0) await new Promise(r => setTimeout(r, pause));
    const previous = ctx.session.activeTabId;
    const target = (engineOverride[engine] ?? ENGINES[engine])(query, args.days);
    // The person's own tab is used when it is only a start page or an earlier results page: the search happens where they are looking, not in a hidden tab. Two searches at the same moment
    // cannot share one tab, so the second falls back to a tab of its own.
    const here = ctx.tabId;
    const hereUrl = typeof here === 'number' ? ((await ctx.controller.host.tabs.get(here).catch(() => undefined))?.url ?? '') : '';
    // Only a tab this session still holds: a tab let go during the run failed the whole search with TAB_NOT_IN_SESSION (live hunt, 2026-12-23).
    // Only while the view follows the task: otherwise the page the person is on stays as it is and the search has a tab of its own.
    const inPlace = typeof here === 'number' && ctx.session.hasTab(here) && !busy.has(here) && isStartOrResults(hereUrl) && (await ctx.session.shouldReveal(here));
    let tabId: number;
    if (inPlace) {
      tabId = here as number;
      busy.add(tabId);
    } else {
      tabId = (await openTab(ctx, { action: 'open', url: target })).data!.opened;
    }
    hits = [];
    blocked = undefined;
    let unreadable: string | undefined;
    try {
      const child: ToolContext = { ...ctx, tabId, tab: () => ctx.controller.tabState(tabId), attach: () => ctx.controller.attach(tabId) };
      const attachment = await child.attach();
      if (inPlace) await attachment.page.goto(target, 30_000);
      // A results page that redirects or reloads while it is read loses its script context ("Cannot find context with specified id", a detached frame): it is
      // read again once it has settled, and an engine that still cannot be read is skipped for the next one instead of failing the whole search (4 live hunts, 2026-12-22..24).
      const readHits = async () => inTime(child.tab().probe!.callGlobal<{ hits: SearchHit[]; blocked?: string }>((await attachment.topology.frames())[0], 'searchResults', engine, args.limit ?? 10));
      let found: { hits: SearchHit[]; blocked?: string } | undefined;
      for (let attempt = 0; attempt < 2 && !found; attempt++) {
        try {
          found = await readHits();
        } catch (error) {
          if (attempt === 1 || !TRANSIENT.test(error instanceof Error ? error.message : String(error))) {
            unreadable = (error instanceof Error ? error.message : String(error)).slice(0, 120);
            break;
          }
          await new Promise(r => setTimeout(r, 1_200));
        }
      }
      hits = found?.hits ?? [];
      blocked = found?.blocked;
    } catch (error) {
      unreadable = (error instanceof Error ? error.message : String(error)).slice(0, 120);
    } finally {
      if (inPlace) busy.delete(tabId);
      else {
        await closeTab(ctx, { action: 'close', tabId }).catch(() => undefined);
        if (previous !== null && previous !== undefined && ctx.session.hasTab(previous)) ctx.session.setActive(previous);
      }
    }
    // An engine that answered with pages unrelated to the question (a degraded page, a trending list) has not answered it: those are dropped, and when
    // nothing related is left the next engine is asked in the same call, so the model never reads junk and searches again.
    const found = hits.length;
    const all = hits;
    hits = relatedHits(query, hits);
    const filler = !blocked && givesFiller(query, all);
    gate.record(engine, asking, { hits, ...(blocked || filler ? { blocked: blocked ?? 'filler results' } : {}) });
    if (hits.length) break;
    skipped.push(`${engine} ${unreadable ? `could not be read (${unreadable})` : blocked ? 'asked for a check' : found ? 'returned only unrelated pages' : 'returned nothing'}`);
  }
  const why = [...(chosen !== asked ? [`${asked} is resting after a check`] : []), ...skipped];
  const moved = engine !== asked ? [`(${why.join('; ')}, so ${engine} was used)`] : [];
  return { data: { engine, query, hits, ...(blocked ? { blocked } : {}) }, lines: [...moved, ...describeHits(engine, query, hits, blocked)] };
}
