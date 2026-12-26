// `find_businesses` and `find_hiring`: two ways to find who to approach, from open data and the public job boards
// companies publish themselves. Both only read, from the person's own browser.
// Businesses come from OpenStreetMap (© OpenStreetMap contributors, ODbL). Job boards are the documented public
// endpoints of Greenhouse, Lever, Ashby, Workable and Recruitee.
import type { AgentTool } from './tools';

const OUTPUT_CHARS = 24_000;
const TIMEOUT_MS = 25_000;
const COMPANY_CONCURRENCY = 6;
import { resilientFetch } from './source-health';
const ROLES_SHOWN = 8;
const MAP_PAGES = 4;
/** How long the query servers get before the map's own search is used instead. */
const QUERY_WAIT_MS = 15_000;

/** Public map query servers, tried in turn: each is shared and is sometimes full. */
export const MAP_SERVERS = [
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

export const BUSINESSES_TOOL: AgentTool = {
  name: 'find_businesses',
  source: 'agent',
  group: 'working',
  description:
    'List local businesses of some kinds in a city or area in one call, from OpenStreetMap: name, website, e-mail, phone and address. ' +
    'Use it when the person asks for local businesses or places ("dentists in Leeds", "cafés without a website"); then find_contacts on the websites gets e-mails the map does not have. For people asking for a service use hunt_leads. ' +
    'Kinds are OpenStreetMap tags such as amenity=dentist, shop=bakery, office=estate_agent, craft=electrician, tourism=hotel; send every tag that fits, or a plain word to match business names. ' +
    'A business listed here has asked for nothing: it is a place to pitch to, never a client who is looking for the service, so do not use it when the person wants people who need or asked for something. The map is made by volunteers: it is rarely complete, and a missing website means only that the map has none.',
  parameters: {
    type: 'object',
    properties: {
      place: { type: 'string', minLength: 2, maxLength: 200, description: 'City, district or region, with the country if the name is common' },
      kinds: { type: 'array', minItems: 1, items: { type: 'string', minLength: 2, maxLength: 80 } },
      without_website: { type: 'boolean', description: 'Only businesses the map lists no website for' },
    },
    required: ['place', 'kinds'],
    additionalProperties: false,
  },
};

export const HIRING_TOOL: AgentTool = {
  name: 'find_hiring',
  source: 'agent',
  group: 'working',
  description:
    'Check what many companies are hiring for right now, from their own public job boards, in one call: number of open roles, and the titles, places and links. ' +
    'Use it to qualify leads (a company hiring for a skill needs it), for buying signals and for job hunting. Give company names, board names or a Workday site address. ' +
    'A company with no board found may still be hiring elsewhere. A board is found by name, so check it is the same company.',
  parameters: {
    type: 'object',
    properties: {
      companies: { type: 'array', minItems: 1, items: { type: 'string', minLength: 1, maxLength: 300 } },
      role: { type: 'string', maxLength: 200, description: 'Words a role title should have, for example designer or sales' },
    },
    required: ['companies'],
    additionalProperties: false,
  },
};

export interface ProspectDeps {
  /** Shows the page behind an address that is read directly. */
  show?: (url: string) => void;
  signal: AbortSignal;
  fetch?: typeof fetch;
  allowed?: (url: string) => boolean;
  wrap: (text: string) => string;
  /** Lists already fetched in this run. Nothing is kept between runs: every new request brings a fresh list. */
  kept?: Map<string, { at: number; text: string; partial: boolean }>;
}

type Result = { text: string; isError: boolean };
type Json = Record<string, unknown>;

const str = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

// The public place search answers one request a second per user and refuses more with 429 or 629; several cities asked at once all failed but the first
// (live run 2026-12-23). Its requests wait their turn here, a little over a second apart, and a refusal is asked again after a pause.
const SPACED_HOST = 'nominatim.openstreetmap.org';
const SPACING_MS = 1_100;
let spacedTail: Promise<void> = Promise.resolve();
let spacedLast = 0;
function spaced(signal: AbortSignal): Promise<void> {
  const turn = spacedTail.then(async () => {
    const wait = spacedLast + SPACING_MS - Date.now();
    if (wait > 0) await new Promise<void>((resolve, reject) => {
      const t = setTimeout(resolve, wait);
      signal.addEventListener('abort', () => { clearTimeout(t); reject(signal.reason); }, { once: true });
    });
    spacedLast = Date.now();
  });
  spacedTail = turn.catch(() => undefined);
  return turn;
}

async function getJson(url: string, deps: ProspectDeps, init: RequestInit = {}): Promise<unknown> {
  if (deps.allowed && !deps.allowed(url)) throw new Error('blocked in Settings');
  deps.show?.(url);
  const limited = url.includes(SPACED_HOST) && !deps.fetch;
  if (limited) await spaced(deps.signal);
  // Each server keeps its own health (source-health.ts): a 504 or a dropped connection is asked again after a pause, and a server that keeps failing
  // rests while the other servers answer, instead of failing the whole list.
  const response = await resilientFetch(url, { ...init, credentials: 'omit', signal: deps.signal }, { timeoutMs: TIMEOUT_MS, ...(deps.fetch ? { fetcher: deps.fetch } : {}), wait: limited });
  return response.json();
}

function fit(lines: string[]): string {
  let out = '';
  for (const [i, line] of lines.entries()) {
    if (out.length + line.length > OUTPUT_CHARS) return `${out}\n${lines.length - i} more not shown; ask for a smaller area or fewer kinds.`;
    out += `${out ? '\n' : ''}${line}`;
  }
  return out;
}

const quoted = (v: string) => v.replace(/[\\"]/g, '\\$&');
const escapedPattern = (v: string) => quoted(v.replace(/[.*+?^${}()|[\]]/g, '\\$&'));

export function mapQuery(kinds: string[], [south, north, west, east]: string[]): string {
  const box = `(${south},${west},${north},${east})`;
  const parts = kinds.map(kind => {
    const [key, value] = kind.split('=').map(s => s.trim());
    if (value === undefined) return `nwr["name"~"${escapedPattern(key)}",i]${box};`;
    return value && value !== '*' ? `nwr["${quoted(key)}"="${quoted(value)}"]["name"]${box};` : `nwr["${quoted(key)}"]["name"]${box};`;
  });
  return `[out:json][timeout:35];(${parts.join('')});out center tags 1500;`;
}

export interface Business {
  name: string;
  website?: string;
  email?: string;
  phone?: string;
  address?: string;
}

export function businesses(elements: { tags?: Record<string, string> }[]): Business[] {
  const seen = new Set<string>();
  return elements.flatMap(({ tags: t = {} }) => {
    const name = str(t.name);
    if (!name) return [];
    const business: Business = {
      name,
      website: str(t.website || t['contact:website'] || t.url) || undefined,
      email: str(t.email || t['contact:email']) || undefined,
      phone: str(t.phone || t['contact:phone'] || t['contact:mobile']) || undefined,
      address: str([[t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' '), t['addr:city'], t['addr:postcode']].filter(Boolean).join(', ')) || undefined,
    };
    const key = `${name.toLowerCase()}|${business.website ?? business.phone ?? business.address ?? ''}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [business];
  });
}

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** The map's search box, one kind at a time, a page of 40 after another while there are more; it asks for no more than one request a second. */
async function searchMap(kinds: string[], place: string, deps: ProspectDeps): Promise<{ tags: Record<string, string> }[]> {
  const out: { tags: Record<string, string> }[] = [];
  let asked = 0;
  for (const kind of kinds) {
    const [key, value] = kind.split('=').map(s => s.trim());
    const what = (value && value !== '*' ? value : key).replace(/_/g, ' ');
    const seen: number[] = [];
    for (let page = 0; page < MAP_PAGES && !deps.signal.aborted; page++) {
      await pause(asked++ ? 1100 : 0);
      const found = (await getJson(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=40&extratags=1&addressdetails=1&q=${encodeURIComponent(`${what} in ${place}`)}${seen.length ? `&exclude_place_ids=${seen.join(',')}` : ''}`,
        deps,
      ).catch(() => [])) as { place_id?: number; name?: string; extratags?: Record<string, string>; address?: Record<string, string> }[];
      const fresh = found.filter(f => !seen.includes(f.place_id ?? -1));
      for (const f of fresh) {
        const a = f.address ?? {};
        if (f.place_id) seen.push(f.place_id);
        out.push({
          tags: {
            ...f.extratags,
            name: str(f.name),
            'addr:street': str(a.road),
            'addr:housenumber': str(a.house_number),
            'addr:city': str(a.city ?? a.town ?? a.village),
            'addr:postcode': str(a.postcode),
          },
        });
      }
      // The search returns a little under its limit while more remain.
      if (fresh.length < 30) break;
    }
  }
  return out;
}

/**
 * Inside one run, asking the same question again (a retry for a fuller list, the same city in two replies) costs nothing: the run's own
 * `kept` holds it. A partial list is kept only a moment, since the servers may recover. Between runs nothing is kept, so every request is fresh.
 */
const PARTIAL_KEEP_MS = 60_000;
const asking = new Map<string, Promise<Result>>();

/** For tests: lists live in each run's own `kept`, so there is nothing shared to forget. */
export const forgetBusinessLists = () => asking.clear();

function listKey(input: unknown): string | null {
  const args = (input ?? {}) as Json;
  const place = str(args.place).toLowerCase().replace(/\s+/g, ' ').trim();
  const kinds = Array.isArray(args.kinds) ? args.kinds.map(k => str(k).toLowerCase().trim()).filter(Boolean).sort() : [];
  return place && kinds.length ? JSON.stringify([place, kinds, args.without_website === true]) : null;
}

export async function findBusinesses(input: unknown, deps: ProspectDeps): Promise<Result> {
  const key = listKey(input);
  if (!key) return findBusinessesFresh(input, deps);
  const kept = deps.kept?.get(key);
  if (kept && (!kept.partial || Date.now() - kept.at < PARTIAL_KEEP_MS)) {
    return { text: `Same list as asked a moment ago (not fetched again).\n${kept.text}`, isError: false };
  }
  // The same question asked at once (two parallel calls) shares one fetch.
  const running = asking.get(key);
  if (running) return running;
  const run = findBusinessesFresh(input, deps).then(result => {
    if (!result.isError && !deps.signal.aborted) deps.kept?.set(key, { at: Date.now(), text: result.text, partial: result.text.includes('a partial list') });
    return result;
  });
  asking.set(key, run);
  try {
    return await run;
  } finally {
    asking.delete(key);
  }
}

/** The map's businesses of these kinds in a place, as data (the lead hunt reads them in code; find_businesses words them for the model). */
export async function businessesIn(place: string, kinds: string[], deps: ProspectDeps): Promise<{ area: string; list: Business[]; partial: boolean } | { error: string }> {
  const r = await mapLookup(place, kinds, deps);
  return 'text' in r ? { error: r.text.replace(/^error /, '') } : { area: r.area.display_name, list: businesses(r.elements), partial: r.partial };
}

/** A country's (or region's) towns and cities, largest first, from the map: the places a hunt walks through when it was given a whole country. */
export async function townsIn(region: string, deps: ProspectDeps): Promise<string[]> {
  const area = ((await getJson(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(region)}`, deps).catch(() => [])) as Array<{ osm_type?: string; osm_id?: number; addresstype?: string; display_name?: string }>)[0];
  if (!area?.osm_id || area.osm_type !== 'relation' || !['country', 'state', 'region', 'province', 'county'].includes(area.addresstype ?? '')) return [];
  const query = `[out:json][timeout:25];area(${3_600_000_000 + area.osm_id})->.a;node(area.a)[place~"^(city|town)$"][name];out tags;`;
  const race = new AbortController();
  const stopAll = AbortSignal.any([deps.signal, race.signal, AbortSignal.timeout(QUERY_WAIT_MS * 2)]);
  try {
    const answer = await Promise.any(MAP_SERVERS.map(server => getJson(server, { ...deps, signal: stopAll }, { method: 'POST', body: new URLSearchParams({ data: query }) }) as Promise<{ elements?: { tags?: Record<string, string> }[] }>));
    const country = (area.display_name ?? region).split(',').pop()!.trim();
    const towns = (answer.elements ?? []).map(e => ({ name: e.tags?.name ?? '', people: Number(String(e.tags?.population ?? '0').replace(/[^\d]/g, '')) || 0, city: e.tags?.place === 'city' }));
    return [...new Map(towns.filter(t => t.name).sort((a, b) => Number(b.city) - Number(a.city) || b.people - a.people).map(t => [t.name, `${t.name}, ${country}`])).values()];
  } catch {
    return [];
  } finally {
    race.abort();
  }
}

async function mapLookup(place: string, kinds: string[], deps: ProspectDeps): Promise<{ text: string } | { area: { boundingbox: string[]; display_name: string }; elements: { tags?: Record<string, string> }[]; partial: boolean }> {
  let area: { boundingbox: string[]; display_name: string } | undefined;
  try {
    area = ((await getJson(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(place)}`, deps)) as (typeof area)[])[0];
  } catch (error) {
    return { text: `error PLACE_LOOKUP_FAILED\n${(error as Error).message}` };
  }
  if (!area) return { text: `error PLACE_NOT_FOUND\nThe map knows no place called "${place}"; add the country or use a nearby town.` };

  const query = mapQuery(kinds, area.boundingbox);
  let elements: { tags?: Record<string, string> }[] | undefined;
  let why = '';
  // All query servers are asked at once and the first real answer wins; the others are let go.
  const race = new AbortController();
  const stopAll = AbortSignal.any([deps.signal, race.signal, AbortSignal.timeout(QUERY_WAIT_MS)]);
  try {
    elements = await Promise.any(
      MAP_SERVERS.map(async server => {
        const answer = (await getJson(server, { ...deps, signal: stopAll }, { method: 'POST', body: new URLSearchParams({ data: query }) })) as { elements?: { tags?: Record<string, string> }[]; remark?: string };
        // A query the server gave up on answers 200 with a remark and nothing in it.
        if (!answer.elements?.length && answer.remark) throw new Error(answer.remark);
        return answer.elements ?? [];
      }),
    );
  } catch (error) {
    why = ((error as AggregateError).errors?.[0] as Error | undefined)?.message ?? (error as Error).message;
  }
  race.abort();
  // The query servers go down together now and then; the map's own search still answers, with shorter lists.
  let partial = false;
  if (!elements) {
    elements = await searchMap(kinds, place, deps);
    partial = businesses(elements).length > 0;
    if (!partial) return { text: `error MAP_UNAVAILABLE\nThe public map servers are busy or unreachable (${why.slice(0, 160)}). Try again shortly, or search the web for the list.` };
  }
  return { area, elements, partial };
}

async function findBusinessesFresh(input: unknown, deps: ProspectDeps): Promise<Result> {
  const args = (input ?? {}) as Json;
  const place = str(args.place);
  const kinds = Array.isArray(args.kinds) ? args.kinds.map(str).filter(Boolean) : [];
  if (!place || !kinds.length) return { text: 'error INVALID_ARGUMENT\nplace and kinds are needed.', isError: true };
  const looked = await mapLookup(place, kinds, deps);
  if ('text' in looked) return { text: looked.text, isError: true };
  const { area, elements, partial } = looked;
  const all = businesses(elements);
  const found = args.without_website ? all.filter(b => !b.website) : all;
  if (!found.length) {
    return { text: `find_businesses · nothing for ${kinds.join(', ')} in ${area.display_name}${args.without_website && all.length ? ` without a website (${all.length} have one)` : ''}. Try other tags or a larger area.`, isError: false };
  }
  // Those you can reach come first, so a shortened list loses the least.
  const reach = (b: Business) => (b.email ? 4 : 0) + (b.website ? 2 : 0) + (b.phone ? 1 : 0);
  const lines = [...found].sort((a, b) => reach(b) - reach(a)).map(b => `- ${[b.name, b.website, b.email, b.phone, b.address].filter(Boolean).join(' · ')}`);
  return {
    text: `find_businesses · ${found.length} in ${area.display_name} (${found.filter(b => b.website).length} with a website, ${found.filter(b => b.email).length} with an e-mail, ${found.filter(b => b.website || b.phone || b.email).length} with some way to reach them) · © OpenStreetMap contributors${partial ? ' · a partial list: the full query servers were busy' : ''}\n${deps.wrap(fit(lines))}`,
    isError: false,
  };
}

export interface Role {
  title: string;
  place: string;
  url: string;
}

const list = (v: unknown) => (Array.isArray(v) ? (v as Json[]) : []);

const BOARDS: { name: string; url: (slug: string) => string; read: (data: Json) => Role[]; init?: RequestInit }[] = [
  {
    name: 'Greenhouse',
    url: s => `https://boards-api.greenhouse.io/v1/boards/${s}/jobs`,
    read: d => list(d.jobs).map(j => ({ title: str(j.title), place: str((j.location as Json | undefined)?.name), url: str(j.absolute_url) })),
  },
  {
    name: 'Lever',
    url: s => `https://api.lever.co/v0/postings/${s}?mode=json`,
    read: d => list(d).map(j => ({ title: str(j.text), place: str((j.categories as Json | undefined)?.location), url: str(j.hostedUrl) })),
  },
  {
    name: 'Ashby',
    url: s => `https://api.ashbyhq.com/posting-api/job-board/${s}`,
    read: d => list(d.jobs).map(j => ({ title: str(j.title), place: str(j.location), url: str(j.jobUrl) })),
  },
  {
    // SmartRecruiters' public postings list (the endpoint the MIT-licensed ats-jobs-scraper reads), written here.
    name: 'SmartRecruiters',
    url: s => `https://api.smartrecruiters.com/v1/companies/${s}/postings?limit=100`,
    read: d =>
      list(d.content).map(j => {
        const loc = (j.location ?? {}) as Json;
        return { title: str(j.name), place: [loc.city, loc.region, loc.country].map(str).filter(Boolean).join(', '), url: `https://jobs.smartrecruiters.com/${encodeURIComponent(str((j.company as Json | undefined)?.identifier) || '')}/${str(j.id)}` };
      }),
  },
  {
    name: 'Workable',
    url: s => `https://apply.workable.com/api/v1/widget/accounts/${s}`,
    read: d => list(d.jobs).map(j => ({ title: str(j.title), place: str([j.city, j.country].filter(Boolean).join(', ')), url: str(j.url) })),
  },
  {
    name: 'Recruitee',
    url: s => `https://${s}.recruitee.com/api/offers/`,
    read: d => list(d.offers).map(j => ({ title: str(j.title), place: str(j.location), url: str(j.careers_url) })),
  },
];

/** A Workday career site: tenant, data centre and site name all vary per company, so the address is needed, not a name. */
const WORKDAY = /https?:\/\/([^.\/]+)\.(wd\d+)\.myworkdayjobs\.com\/(?:[a-z]{2}-[A-Z]{2}\/)?([^/?#]+)/;

/** The names a company's board may go by: "Acme Labs, Inc." is acmelabs or acme-labs. */
export function boardNames(company: string): string[] {
  const words = company
    .toLowerCase()
    .replace(/^https?:\/\/(www\.)?/, '')
    .replace(/\.(com|io|ai|co|org|net|dev|app)\b.*$/, '')
    .replace(/\b(inc|ltd|llc|gmbh|limited|corp)\b\.?/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  return [...new Set([words.join(''), words.join('-')])].filter(Boolean);
}

export async function findHiring(input: unknown, deps: ProspectDeps): Promise<Result> {
  const args = (input ?? {}) as Json;
  const companies = [...new Set(Array.isArray(args.companies) ? args.companies.map(str).filter(Boolean) : [])];
  if (!companies.length) return { text: 'error INVALID_ARGUMENT\ncompanies are needed.', isError: true };
  const words = str(args.role).toLowerCase().split(/\s+/).filter(Boolean);
  const lines: string[] = new Array(companies.length);
  let next = 0;

  const check = async (company: string): Promise<string> => {
    const wd = WORKDAY.exec(company);
    if (wd) {
      const [, tenant, dc, site] = wd;
      try {
        const data = (await getJson(`https://${tenant}.${dc}.myworkdayjobs.com/wday/cxs/${tenant}/${site}/jobs`, deps, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ appliedFacets: {}, limit: 20, offset: 0, searchText: words.join(' ') }) })) as Json;
        const roles = list(data.jobPostings).map(j => ({ title: str(j.title), place: str(j.locationsText), url: `https://${tenant}.${dc}.myworkdayjobs.com/en-US/${site}${str(j.externalPath)}` })).filter(r => r.title);
        return [`${company}: ${Number(data.total) || roles.length} open on Workday${words.length ? ` matching "${words.join(' ')}"` : ''}`, ...roles.slice(0, ROLES_SHOWN).map(r => `  - ${[r.title, r.place, r.url].filter(Boolean).join(' · ')}`)].join('\n');
      } catch {
        return `${company}: the Workday site did not answer`;
      }
    }
    for (const slug of boardNames(company)) {
      const answers = await Promise.all(
        BOARDS.map(async board => {
          try {
            return { board: board.name, roles: board.read((await getJson(board.url(slug), deps)) as Json).filter(r => r.title) };
          } catch {
            return { board: board.name, roles: [] as Role[] };
          }
        }),
      );
      const best = answers.sort((a, b) => b.roles.length - a.roles.length)[0];
      if (!best.roles.length) continue;
      // Any of the words: "designer developer" asks for either.
      const match = words.length ? best.roles.filter(r => words.some(w => r.title.toLowerCase().includes(w))) : best.roles;
      const shown = match.slice(0, ROLES_SHOWN).map(r => `  - ${[r.title, r.place, r.url].filter(Boolean).join(' · ')}`);
      return [
        `${company}: ${best.roles.length} open on ${best.board} (${slug})${words.length ? `, ${match.length} matching "${words.join(' ')}"` : ''}`,
        ...shown,
        ...(match.length > shown.length ? [`  - and ${match.length - shown.length} more`] : []),
      ].join('\n');
    }
    return `${company}: no public job board found under this name.`;
  };

  await Promise.all(
    Array.from({ length: Math.min(COMPANY_CONCURRENCY, companies.length) }, async () => {
      while (next < companies.length && !deps.signal.aborted) {
        const at = next++;
        lines[at] = await check(companies[at]);
      }
    }),
  );
  return { text: `find_hiring · ${companies.length} companies\n${deps.wrap(fit(lines.filter(Boolean)))}`, isError: false };
}
