// Web search through Xroga's own search service: no robot checks and no results pages to load. Anything that goes wrong
// answers `undefined`, and the caller searches in the browser as before.
import type { SearchHit } from '@src/browser-control/probe/source';
import { workspaceRequest } from './bridge';

const TIMEOUT_MS = 30_000;
/** A server without the route (or an account it is off for) is left alone for a while, not asked before every search. */
const OFF_MS = 5 * 60_000;
const CACHE_MAX = 200;
const cache = new Map<string, SearchHit[]>();
let offUntil = 0;

export function resetServerSearch(): void {
  cache.clear();
  offUntil = 0;
}

export async function serverSearch(runId: string, query: string, signal?: AbortSignal): Promise<SearchHit[] | undefined> {
  const key = `${runId} ${query}`;
  const known = cache.get(key);
  if (known) { cache.delete(key); cache.set(key, known); return known; }
  if (Date.now() < offUntil) return undefined;
  try {
    const limit = AbortSignal.any([AbortSignal.timeout(TIMEOUT_MS), ...(signal ? [signal] : [])]);
    const value = (await workspaceRequest('web-search', { runId, body: { query: query.slice(0, 1_000) } }, limit)) as {
      results?: Array<{ title?: unknown; url?: unknown; snippet?: unknown }>;
    };
    const hits = (value.results ?? []).flatMap(r =>
      typeof r.url === 'string' && /^https?:\/\//i.test(r.url)
        ? [{ title: String(r.title || r.url).replace(/\s+/g, ' ').trim(), url: r.url, snippet: String(r.snippet ?? '').replace(/\s+/g, ' ').trim() }]
        : [],
    );
    if (!hits.length) return undefined;
    if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value as string);
    cache.set(key, hits);
    return hits;
  } catch (error) {
    const status = (error as { status?: unknown } | null)?.status;
    if (status === 404 || status === 403 || status === 401) offUntil = Date.now() + OFF_MS;
    return undefined;
  }
}
