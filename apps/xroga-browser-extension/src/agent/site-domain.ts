import { getDomain } from 'tldts';

/**
 * The part of a host one owner registered, from the public suffix list (tldts, MIT): dash.example.com gives example.com, shop.example.co.uk gives example.co.uk, and
 * ann.github.io stays ann.github.io, because each name on a shared host is somebody else's. Undefined for an address without one (localhost, an IP).
 */
export function registrableDomain(host: string): string | undefined {
  return getDomain(host, { allowPrivateDomains: true }) ?? undefined;
}
