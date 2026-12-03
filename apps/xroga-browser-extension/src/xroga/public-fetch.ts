// A fetch for public addresses that goes through the Xroga backend's public read (the same route http_get and site_scan use), as a drop-in for the fetch the skill
// lookups expect. The extension's own pages may only reach the Xroga API and raw.githubusercontent.com, so reading a site's published skills, a vendor's repository or a public
// catalog from here directly would be refused; the backend reads public https addresses only, with its own limits, and the run's queue and cache apply.
import type { FetchLike } from '@src/agent/well-known-skills';
import { fetchPublicRaw } from './plugins';

export function publicFetch(runId: string, runSignal: AbortSignal): FetchLike {
  return async (url, init) => {
    const signals = [runSignal, init?.signal].filter((s): s is AbortSignal => !!s);
    const signal = signals.length > 1 && typeof AbortSignal.any === 'function' ? AbortSignal.any(signals) : signals[0] ?? runSignal;
    const got = await fetchPublicRaw(runId, url, signal);
    const status = typeof got.status === 'number' ? got.status : 0;
    const type = got.contentType ?? '';
    const body = got.error ? '' : String(got.body ?? '');
    return {
      ok: !got.error && status >= 200 && status < 400,
      status,
      headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? type || null : null) },
      arrayBuffer: async () => new TextEncoder().encode(body).buffer as ArrayBuffer,
    };
  };
}
