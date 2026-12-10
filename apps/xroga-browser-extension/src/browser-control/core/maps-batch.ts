// Reads the place batches Google Maps downloads while its result list scrolls: a JSON answer to a `/search?tbm=map` request that carries every place whole (name, category,
// address, phone, website, rating, hours, coordinates, ids). Reading them is exact and cheap compared with opening each place or reading the screen, and it needs no extra request:
// the page already made them. Index paths were read from the format by hand; the code is written fresh (the donor kit is AGPL, so only the idea is taken).

export interface MapsPlace {
  title: string;
  category?: string;
  address?: string;
  phone?: string;
  website?: string;
  rating?: number;
  reviews?: number;
  priceRange?: string;
  openNow?: string;
  hours?: string;
  latitude?: number;
  longitude?: number;
  plusCode?: string;
  placeId?: string;
  dataId?: string;
  timezone?: string;
  link?: string;
}

type Node = unknown;
function dig(node: Node, path: readonly number[]): Node {
  let n: Node = node;
  for (const i of path) {
    if (!Array.isArray(n) || i >= n.length || n[i] == null) return undefined;
    n = n[i];
  }
  return n;
}
const str = (v: Node): string | undefined => (typeof v === 'string' && v.trim() ? v.replace(/ /g, ' ').trim() : undefined);
const num = (v: Node): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

const OLC = '23456789CFGHJMPQRVWX';
/** The Open Location Code (Plus Code) of a point, ten digits, a cell of about 14 by 14 metres: the short address that works where street names do not. */
export function plusCode(lat: number, lon: number): string {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return '';
  let y = Math.min(Math.floor(Math.round((Math.min(Math.max(lat, -90), 90) + 90) * 8000 * 1e6) / 1e6), 180 * 8000 - 1);
  let x = Math.floor(Math.round((((lon + 180) % 360 + 360) % 360) * 8000 * 1e6) / 1e6) % (360 * 8000);
  let code = '';
  for (let i = 0; i < 5; i++) {
    code = OLC[y % 20]! + OLC[x % 20]! + code;
    y = Math.floor(y / 20);
    x = Math.floor(x / 20);
  }
  return `${code.slice(0, 8)}+${code.slice(8)}`;
}

function weekHours(days: Node): string | undefined {
  if (!Array.isArray(days)) return undefined;
  const week = new Map<number, string>();
  for (const d of days) {
    if (!Array.isArray(d) || typeof d[0] !== 'string' || typeof d[1] !== 'number') continue;
    const spans = (Array.isArray(d[3]) ? d[3] : []).map(x => (Array.isArray(x) ? str(x[0]) : undefined)).filter((s): s is string => !!s);
    week.set(d[1], `${d[0]} ${spans.join(', ') || 'closed'}`);
  }
  // fewer than seven days is the "today only" view of a headless browser: do not present it as a week
  return week.size >= 7 ? [...week.entries()].sort((a, b) => a[0] - b[0]).map(e => e[1]).join('; ') : undefined;
}

export function parseEntity(entity: Node): MapsPlace | undefined {
  const title = str(dig(entity, [11]));
  if (!title) return undefined;
  const latitude = num(dig(entity, [9, 2]));
  const longitude = num(dig(entity, [9, 3]));
  const place: MapsPlace = { title };
  const set = <K extends keyof MapsPlace>(k: K, v: MapsPlace[K] | undefined) => { if (v !== undefined && v !== '') place[k] = v as MapsPlace[K]; };
  set('category', str(dig(entity, [13, 0])));
  set('address', str(dig(entity, [18])));
  set('phone', str(dig(entity, [178, 0, 0])));
  set('website', str(dig(entity, [7, 0])));
  set('rating', num(dig(entity, [4, 7])));
  set('reviews', num(dig(entity, [4, 8])));
  set('priceRange', str(dig(entity, [4, 2])));
  set('openNow', str(dig(entity, [203, 1, 4, 0])));
  set('hours', weekHours(dig(entity, [203, 0])));
  set('latitude', latitude);
  set('longitude', longitude);
  if (latitude !== undefined && longitude !== undefined) set('plusCode', plusCode(latitude, longitude));
  set('placeId', str(dig(entity, [78])));
  set('dataId', str(dig(entity, [10])));
  set('timezone', str(dig(entity, [30])));
  if (place.placeId) place.link = `https://www.google.com/maps/place/?q=place_id:${place.placeId}`;
  return place;
}

/** The places in one `/search?tbm=map` answer, with or without the `)]}'` first line. A single odd entry is skipped, not the batch. */
export function parseMapsBatch(body: string): MapsPlace[] {
  const text = body.startsWith(")]}'") ? body.slice(body.indexOf('\n') + 1) : body;
  let data: Node;
  try { data = JSON.parse(text); } catch { return []; }
  const entries = dig(data, [64]);
  if (!Array.isArray(entries)) return [];
  const out: MapsPlace[] = [];
  for (const e of entries) {
    try {
      const p = parseEntity(dig(e, [1]));
      if (p) out.push(p);
    } catch { /* one odd entry */ }
  }
  return out;
}

/** Several batches in the order they came, each place once (by data id, else place id, else name and address). */
export function mergePlaces(batches: string[]): MapsPlace[] {
  const seen = new Set<string>();
  const out: MapsPlace[] = [];
  for (const b of batches) {
    for (const p of parseMapsBatch(b)) {
      const key = p.dataId ?? p.placeId ?? `${p.title}|${p.address ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(p);
    }
  }
  return out;
}

export function formatPlaces(places: MapsPlace[]): string[] {
  return places.map((p, i) => [`${i + 1}. ${p.title}`, p.category, p.address, p.phone ? `tel ${p.phone}` : 'no phone', p.website ?? 'no website', p.rating !== undefined ? `${p.rating}★${p.reviews !== undefined ? ` (${p.reviews})` : ''}` : undefined, p.openNow, p.plusCode].filter(Boolean).join(' | '));
}
