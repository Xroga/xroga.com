// Tracking pixels a page fires (Google Analytics 4, Google Ads conversions, Meta, TikTok, LinkedIn, Pinterest): which pixel, which event, whether it was answered, and whether the
// event carries what its vendor needs. A conversion that "does not count" is usually a pixel that never fired, fired twice, fired on the wrong event, or fired without its value or
// currency; the page text shows none of that. The idea (a vendor catalogue, pixel and event extraction, duplicate and missing-parameter checks) comes from Crawlio Browser
// (Apache-2.0, tracking-parser and tracking-validator); the vendor table and checks here are written fresh and cover the request forms that carry the data in the address.
//
// Privacy: only the pixel id, the event name and the NAMES of the parameters are kept. Parameter values (which can hold an email hash, an order id or a click id) are dropped
// before anything is stored, the same rule the network log applies to every query string.

export type PixelVendor = 'ga4' | 'google_ads' | 'meta' | 'tiktok' | 'linkedin' | 'pinterest';

export interface PixelHit {
  vendor: PixelVendor;
  /** The public pixel, measurement or conversion id (G-XXXX, AW-123/label, a Meta pixel number). */
  id: string;
  event: string;
  /** Parameter names present (never values). */
  keys: string[];
  method: string;
  at: number;
  status?: number;
  failed?: string;
}

interface Vendor {
  vendor: PixelVendor;
  match: RegExp;
  id: (u: URL) => string | null;
  event: (u: URL) => string | null;
}

const VENDORS: Vendor[] = [
  {
    vendor: 'ga4',
    match: /^https?:\/\/(?:[\w-]+\.)?(?:google-analytics|analytics\.google)\.com\/g\/collect/i,
    id: u => u.searchParams.get('tid'),
    event: u => u.searchParams.get('en'),
  },
  {
    vendor: 'google_ads',
    match: /^https?:\/\/(?:googleads\.g\.doubleclick\.net|www\.google\.com)\/pagead\/(?:viewthrough)?conversion\/\d+/i,
    id: u => {
      const m = /\/conversion\/(\d+)\/?/i.exec(u.pathname);
      const label = u.searchParams.get('label');
      return m ? `AW-${m[1]}${label ? `/${label}` : ''}` : null;
    },
    event: u => (/viewthroughconversion/i.test(u.pathname) ? 'view_through' : 'conversion'),
  },
  {
    vendor: 'meta',
    match: /^https?:\/\/(?:www\.)?facebook\.com\/tr\b/i,
    id: u => u.searchParams.get('id'),
    event: u => u.searchParams.get('ev'),
  },
  {
    vendor: 'tiktok',
    match: /^https?:\/\/(?:analytics|an)\.tiktok\.com/i,
    id: u => u.searchParams.get('sdkid') ?? u.searchParams.get('pixel_code'),
    event: u => u.searchParams.get('event') ?? u.searchParams.get('ev'),
  },
  {
    vendor: 'linkedin',
    match: /^https?:\/\/px\.ads\.linkedin\.com/i,
    id: u => u.searchParams.get('pid'),
    event: u => (u.searchParams.get('conversionId') ? 'conversion' : 'pageview'),
  },
  {
    vendor: 'pinterest',
    match: /^https?:\/\/ct\.pinterest\.com\/v3/i,
    id: u => u.searchParams.get('tid'),
    event: u => u.searchParams.get('event'),
  },
];

/** A pixel request read from its address, or null when the address is not a known pixel. */
export function parsePixel(rawUrl: string, method = 'GET', at = Date.now()): PixelHit | null {
  const v = VENDORS.find(x => x.match.test(rawUrl));
  if (!v) return null;
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    return null;
  }
  const clean = (s: string | null | undefined, max: number) => (s ?? '').replace(/[^\w:/.\-]/g, '').slice(0, max);
  return {
    vendor: v.vendor,
    id: clean(v.id(u), 60) || 'unknown',
    event: clean(v.event(u), 60) || 'unknown',
    keys: [...new Set([...u.searchParams.keys()].map(k => k.replace(/[^\w.[\]-]/g, '').slice(0, 30)))].slice(0, 40),
    method,
    at,
  };
}

const NEEDS: Array<{ vendor: PixelVendor; event: RegExp; needs: Array<{ label: string; any: RegExp[] }> }> = [
  { vendor: 'meta', event: /^Purchase$/, needs: [{ label: 'value', any: [/^cd\[value\]$/] }, { label: 'currency', any: [/^cd\[currency\]$/] }] },
  { vendor: 'ga4', event: /^purchase$/, needs: [{ label: 'currency (cu)', any: [/^cu$/] }, { label: 'value', any: [/^epn\.value$/, /^_et$/] }, { label: 'transaction id', any: [/^ep\.transaction_id$/] }] },
  { vendor: 'ga4', event: /^(?:add_to_cart|begin_checkout)$/, needs: [{ label: 'currency (cu)', any: [/^cu$/] }] },
];

const PAGE_EVENT: Partial<Record<PixelVendor, RegExp>> = { ga4: /^page_view$/, meta: /^PageView$/, tiktok: /^(?:Pageview|PageView|ViewContent)$/ };

/** What the pixels of one page-load say, with what looks wrong about each. */
export function pixelReport(hits: readonly PixelHit[], now = Date.now()): string[] {
  if (!hits.length) return ['tracking · no analytics or advertising pixel request seen in this recording yet: reload the page (the recording starts with the first diagnostics call), then call diagnostics with kind tracking'];
  const ago = (t: number) => `${Math.max(0, Math.round((now - t) / 1000))}s ago`;
  const groups = new Map<string, PixelHit[]>();
  for (const h of hits) groups.set(`${h.vendor} ${h.id}`, [...(groups.get(`${h.vendor} ${h.id}`) ?? []), h]);
  const lines: string[] = [`tracking · ${groups.size} pixel${groups.size === 1 ? '' : 's'}, ${hits.length} request${hits.length === 1 ? '' : 's'}`];
  const warn: string[] = [];
  for (const [key, list] of groups) {
    const events = new Map<string, number>();
    for (const h of list) events.set(h.event, (events.get(h.event) ?? 0) + 1);
    lines.push(`  ${key}: ${[...events].map(([e, n]) => `${e}${n > 1 ? ` ×${n}` : ''}`).join(', ')} (last ${ago(Math.max(...list.map(h => h.at)))})`);
    const vendor = list[0]!.vendor;
    // answered with an error, or never delivered
    for (const h of list.filter(x => x.failed || (x.status !== undefined && x.status >= 400))) warn.push(`${key} ${h.event} was not delivered (${h.failed ?? h.status})`);
    // the same event twice within two seconds
    const sorted = [...list].sort((a, b) => a.at - b.at);
    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i]!.event === sorted[i - 1]!.event && sorted[i]!.at - sorted[i - 1]!.at < 2000 && sorted[i]!.event !== 'unknown') {
        warn.push(`${key} fired ${sorted[i]!.event} twice within 2 s (a double count unless it is two real events)`);
        break;
      }
    }
    const pageRe = PAGE_EVENT[vendor];
    if (pageRe && !list.some(h => pageRe.test(h.event))) warn.push(`${key} has no page view event, only ${[...events.keys()].join(', ')}`);
    for (const rule of NEEDS.filter(n => n.vendor === vendor)) {
      for (const h of list.filter(x => rule.event.test(x.event))) {
        const missing = rule.needs.filter(n => !n.any.some(re => h.keys.some(k => re.test(k)))).map(n => n.label);
        if (missing.length) warn.push(`${key} ${h.event} is missing ${missing.join(', ')}`);
      }
    }
  }
  if (warn.length) lines.push('Problems:', ...[...new Set(warn)].slice(0, 12).map(w => `  ! ${w}`));
  else lines.push('No problem found in what the addresses show. Requests sent as a POST body (some GA4 batches) carry their data in the body, which this does not read.');
  return lines;
}
