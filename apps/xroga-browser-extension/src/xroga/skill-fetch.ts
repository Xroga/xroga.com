// The fetch the skill lookups use in a real run. GitHub's two read-only hosts are reached directly from the user's own browser (the extension's security policy names exactly
// these two), so each person has GitHub's own allowance and nobody shares one. Every other address (a site's published skills, a public catalog) goes through the Xroga
// backend's public read, because the extension's own pages may not reach other sites.
import type { FetchLike } from '@src/agent/well-known-skills';
import { publicFetch } from './public-fetch';

const DIRECT_HOSTS = new Set(['api.github.com', 'raw.githubusercontent.com']);

export function skillFetch(runId: string, runSignal: AbortSignal, direct: typeof fetch = (input, init) => fetch(input, init)): FetchLike {
  const viaBackend = publicFetch(runId, runSignal);
  return async (url, init) => {
    let host = '';
    try { host = new URL(url).hostname; } catch { /* not an address */ }
    if (!DIRECT_HOSTS.has(host)) return viaBackend(url, init);
    const r = await direct(url, { signal: init?.signal, credentials: 'omit', redirect: 'follow', headers: init?.headers });
    return { ok: r.ok, status: r.status, headers: { get: (name: string) => r.headers.get(name) }, arrayBuffer: () => r.arrayBuffer() };
  };
}
