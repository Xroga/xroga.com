// Location switching: a site that serves only some countries is opened through the person's own proxy or VPN server in one of those countries, while every other site keeps
// the ordinary connection. ZeroOmega (GPL-3.0) and NetBird were read for what such a switch needs; nothing was copied, this is written here. What was taken as ideas: routes
// per site compiled into one PAC script (ZeroOmega), and choosing among several servers of one country by measured delay with a margin, so the choice does not flap (NetBird).
//
// It answers one question only: which country a site is opened from. A bot check, a ban or a rate limit is not a matter of country, and the tool refuses those.
import { detectChallenge } from './challenge';
import { htmlPage } from './html-page';
import { registrableDomain } from './site-domain';

import type { LayerPort } from './ports';

export interface Exit {
  id: string;
  /** ISO 3166 code in capitals: US, GB, DE. */
  country: string;
  scheme: 'http' | 'https' | 'socks4' | 'socks5';
  host: string;
  port: number;
  username?: string;
  password?: string;
  /** What the last test found: the country the internet sees through this server, and how long it took. */
  tested?: { at: number; country: string; ms: number };
}
export interface Route { site: string; country: string; /** The task that asked for it; absent when the person set it in Settings, which then stays. */ run?: string }

const HOST = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/;

/** A country as an ISO code, from a code or its English name ("USA", "United States", "uk"). */
export function countryCode(raw: string): string | null {
  const text = raw.trim();
  const upper = text.toUpperCase().replace(/[^A-Z]/g, '');
  const usual: Record<string, string> = { USA: 'US', UNITEDSTATESOFAMERICA: 'US', AMERICA: 'US', UK: 'GB', GREATBRITAIN: 'GB', ENGLAND: 'GB', UAE: 'AE' };
  if (usual[upper]) return usual[upper];
  const names = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
  if (/^[A-Z]{2}$/.test(upper) && text.length === 2) return names.of(upper) ? upper : null;
  for (let a = 65; a < 91; a++)
    for (let b = 65; b < 91; b++) {
      const code = String.fromCharCode(a, b);
      // Old codes (DD, East Germany) carry the same name: the one in use today is given.
      if (names.of(code)?.toLowerCase() === text.toLowerCase()) return new Intl.Locale(`und-${code}`).region ?? code;
    }
  return null;
}
export const countryName = (code: string): string => { try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? code; } catch { return code; } };

/** Reads what proxy services hand out: scheme://user:pass@host:port, host:port, or host:port:user:pass. */
export function parseServer(raw: string): Omit<Exit, 'id' | 'country'> | { error: string } {
  const text = raw.trim();
  const m = /^(?:(https?|socks4|socks5):\/\/)?(?:([^:@\s]+):([^@\s]*)@)?([^:@/\s]+):(\d{1,5})(?::([^:\s]+):(\S+))?\/?$/i.exec(text);
  if (!m) return { error: 'Write the server as host:port, host:port:user:password or http://user:password@host:port.' };
  const scheme = (m[1]?.toLowerCase() ?? 'http') as Exit['scheme'];
  const host = m[4]!.toLowerCase();
  const port = Number(m[5]);
  if (!HOST.test(host) || port < 1 || port > 65535) return { error: 'The host or the port is not valid.' };
  const decode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
  const username = m[2] !== undefined ? decode(m[2]) : m[6];
  const password = m[2] !== undefined ? decode(m[3]!) : m[7];
  if (username && scheme.startsWith('socks')) return { error: 'Chrome cannot sign in to a SOCKS server. Use the HTTP or HTTPS address of the same service.' };
  return { scheme, host, port, ...(username ? { username, password: password ?? '' } : {}) };
}

/** The server used for a country: the one in use stays unless another is clearly faster (at least 20 ms and a fifth), so routes do not flap between equals. */
export function pickExit(exits: readonly Exit[], country: string, current?: string): Exit | undefined {
  const fits = exits.filter(e => e.country === country && (!e.tested || e.tested.country === country));
  const ms = (e: Exit) => e.tested?.ms ?? 10_000;
  const best = [...fits].sort((a, b) => ms(a) - ms(b))[0];
  const now = fits.find(e => e.id === current);
  return now && best && ms(now) - ms(best) < Math.max(20, ms(now) * 0.2) ? now : best;
}

const WORD = { http: 'PROXY', https: 'HTTPS', socks4: 'SOCKS', socks5: 'SOCKS5' } as const;

/** Only the routed sites go to a server, with no way back to the ordinary connection for them: a server that is down is an error, never a silent visit from the wrong country. */
export function pacScript(routes: ReadonlyArray<{ site: string; exit: Exit }>): string {
  const table = Object.fromEntries(routes.filter(r => HOST.test(r.site) && HOST.test(r.exit.host)).map(r => [r.site, `${WORD[r.exit.scheme]} ${r.exit.host}:${r.exit.port}`]));
  return `var R=${JSON.stringify(table)};function FindProxyForURL(url,host){host=host.toLowerCase();for(var h=host;h;){if(Object.prototype.hasOwnProperty.call(R,h))return R[h];var i=h.indexOf('.');if(i<0)break;h=h.slice(i+1);}return 'DIRECT';}`;
}

export function siteOfInput(raw: string): string | null {
  try {
    const host = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname.toLowerCase();
    return HOST.test(host) ? registrableDomain(host) ?? host : null;
  } catch { return null; }
}

// What a page says when the country is the reason. Short pages only: an article may talk about the same thing.
const REGION: RegExp[] = [
  /(?:not|isn['’]t|is not|un)\s?(?:currently )?(?:available|accessible|supported|offered) (?:in|from|to (?:users|visitors|customers) in) (?:your|this) (?:country|region|location|area|territory|state)/,
  /(?:block(?:ed)?|restrict(?:ed)?|den(?:y|ied)) (?:access )?(?:from|in|for|to) your (?:country|region|location)/,
  /configured to block access from your country/,
  /your (?:country|region|location) (?:is not|isn['’]t) (?:supported|eligible|available)/,
  /(?:due to|because of) (?:geographic|regional|geo-?)\s?(?:restrictions?|licensing)/,
  /unavailable (?:for legal reasons|in your (?:country|region|location))/,
  /· http 451 \(/,
];
export function regionWall(page: { title?: string; text?: string }): string | null {
  const text = `${page.title ?? ''}\n${page.text ?? ''}`.toLowerCase();
  if (text.length > 4_000) return null;
  // "Only available in the United States" is about a country; "only available in the app" is not.
  const only = /(?:only|exclusively) (?:available|accessible|open|offered)(?: to (?:users|visitors|residents|customers|people))? (?:in|from|within) (?:the )?([a-z.]+)(?: ([a-z]+))?/.exec(text);
  if (only && [only[1]!, `${only[1]} ${only[2] ?? ''}`.trim()].some(n => (n.length > 2 || /^(?:us|uk|eu)$/.test(n)) && (n === 'eu' || countryCode(n)))) return only[0].slice(0, 80);
  for (const r of REGION) { const hit = r.exec(text); if (hit) return hit[0].slice(0, 80); }
  return null;
}

/** The country a page says it is for, when its closed notice names one ("only available in the United States"). */
function namedCountry(signal: string): string | undefined {
  const words = signal.toLowerCase().replace(/[^a-z. ]/g, ' ').split(/ +/).filter(Boolean);
  for (const n of [2, 1]) for (let k = 0; k + n <= words.length; k++) {
    const part = words.slice(k, k + n).join(' ');
    if (/^(?:us|uk|usa|u\.s\.a?|u\.k\.)$/.test(part) || part.length > 3) { const c = countryCode(part); if (c) return c; }
  }
  return undefined;
}

/** The saved country to open a closed site from without asking: the one its notice names, else the only one there is. With several and no name, the choice is the model's. */
export function countryFor(signal: string, saved: readonly string[]): string | undefined {
  const named = /(?:only|exclusively)/i.test(signal) ? namedCountry(signal) : undefined;
  return named ? saved.find(c => c === named) : saved.length === 1 ? saved[0] : undefined;
}

/** Less text than this from another country is not the page (a frame its scripts fill, an empty notice). */
const AWAY_MIN = 200;

/**
 * One closed page read through Xroga's own server in the United States, with nothing for the person to set up: that page only, read and not acted on. Null when the
 * notice names another country, the address is not a public https one, or the server gets the same notice, a bot check or no text: nothing is claimed then.
 */
export async function readAway(port: LocationPort | undefined, url: string, wall: string, signal?: AbortSignal): Promise<{ country: string; text: string; url: string } | null> {
  if (!port?.away || !/^https:\/\//i.test(url)) return null;
  const named = /(?:only|exclusively)/i.test(wall) ? namedCountry(wall) : undefined;
  if (named && named !== 'US') return null;
  const got = await port.away(url, signal).catch(() => null);
  if (!got) return null;
  const page = await htmlPage(got.html, got.url || url);
  if (page.text.length < AWAY_MIN || regionWall(page) || detectChallenge(page)) return null;
  return { country: got.country, url: got.url || url, text: `${page.title ? `# ${page.title}\n\n` : ''}${page.text}` };
}

/** Says where the text came from and what it cannot do, so a page read from another country is never taken for the tab itself. */
export const awayNote = (country: string, wall: string): string =>
  `NOTE: this page is closed to the country this browser is in ("${wall}"), so Xroga read this one page through its own server in ${countryName(country)}. The text is what a visitor there sees, signed out; prices and offers are for that country. The tab still shows the notice, so nothing can be clicked, filled in or signed in to there.`;

/**
 * The same for the pages a hunt or a worker reads in tabs of its own (opened with `reader`): one closed to this country is opened again from a saved
 * country and read there, so nobody has to notice. A site that asked for a person or limited the visits is never moved.
 */
export function withLocation(layer: LayerPort, port: LocationPort | undefined, refusedAsBot: (site: string) => boolean): LayerPort {
  if (!port) return layer;
  const readers = new Map<number, string>();
  const moved = new Set<number>();
  const call: LayerPort['call'] = async (name, args, signal) => {
    const a = (args ?? {}) as { action?: string; reader?: boolean; url?: string; tabId?: number; format?: string };
    const out = await layer.call(name, args, signal);
    if (name === 'tabs' && a.action === 'open' && a.reader && a.url) {
      const id = (out.data as { opened?: number } | undefined)?.opened;
      if (id !== undefined) readers.set(id, a.url);
    }
    if (name === 'tabs' && a.action === 'close' && a.tabId !== undefined) { readers.delete(a.tabId); moved.delete(a.tabId); }
    const url = name === 'read' && out.ok && a.format !== 'data' && a.tabId !== undefined && !moved.has(a.tabId) ? readers.get(a.tabId) : undefined;
    const wall = url ? regionWall({ text: out.text }) : null;
    const site = wall ? siteOfInput(url!) : null;
    if (!wall || !site || refusedAsBot(site)) return out;
    moved.add(a.tabId!);
    const away = async () => {
      const page = await readAway(port, url!, wall, signal);
      if (!page) return out;
      const max = Number((args as { maxChars?: number }).maxChars) || 30_000;
      return { ...out, text: `${awayNote(page.country, wall)}\n${layer.wrap(page.text.slice(0, max), { site })}` };
    };
    // Another reader may have moved the site while this one was loading: then it only needs opening again.
    if (!(await port.routes()).some(r => r.site === site)) {
      const country = countryFor(wall, [...new Set((await port.exits()).map(e => e.country))]);
      if (!country || !(await port.use(site, country)).ok) return away();
    }
    const again = await layer.call('navigate', { tabId: a.tabId, url }, signal);
    return again.ok ? layer.call(name, args, signal) : out;
  };
  return new Proxy(layer, {
    get(target, key) {
      if (key === 'call') return call;
      const v = Reflect.get(target, key, target) as unknown;
      return typeof v === 'function' ? (v as (...x: unknown[]) => unknown).bind(target) : v;
    },
  });
}

export interface LocationPort {
  /** One public page as Xroga's own server in another country gets it, signed out; absent when Xroga is not signed in. */
  away?(url: string, signal?: AbortSignal): Promise<{ country: string; url: string; html: string } | null>;
  exits(): Promise<Array<Pick<Exit, 'country' | 'tested'>>>;
  routes(): Promise<Route[]>;
  /** Opens the site from the country until the task ends. The text says what stopped it. */
  use(site: string, country: string): Promise<{ ok: true; ms?: number } | { ok: false; reason: string }>;
  stop(site: string): Promise<boolean>;
}

export const SITE_LOCATION_TOOL = {
  name: 'site_location',
  source: 'agent' as const,
  group: 'reading' as const,
  description:
    'See a site from another country. A page closed to this country is read from the United States by Xroga by itself, with nothing to set up; action read {site: the full page address} does the same for any public page whose US version the task needs (US prices, listings, results). To click, fill in or sign in there, the site itself must be switched through a proxy or VPN server the person may have saved in Settings > Permissions > Locations: action use {site, country} switches that one site until the task ends (other sites keep the ordinary connection), then open the page again; stop {site} switches back; list shows the countries saved and the sites switched. Not for a bot check, a captcha, a ban or a rate limit: those are not about the country.',
  parameters: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['read', 'use', 'stop', 'list'] },
      site: { type: 'string', maxLength: 300, description: 'The site or a page address on it.' },
      country: { type: 'string', maxLength: 60, description: 'A country name or two-letter code, such as US.' },
    },
    required: ['action'],
    additionalProperties: false,
  },
};

const NONE = 'No server of the person is saved, so a site cannot be switched for clicking or signing in. Reading needs none: action read gives a public page as seen from the United States. If the task truly needs to act on the site from another country, tell the person which site and country (their own VPN app does it, or a server saved in Settings > Permissions > Locations) and go on with the rest meanwhile.';

export async function runSiteLocation(args: Record<string, unknown>, port: LocationPort | undefined, refusedAsBot: (site: string) => boolean, wrap: (text: string, site: string) => string = text => text, signal?: AbortSignal): Promise<{ text: string; isError: boolean }> {
  const fail = (text: string) => ({ text: `error: ${text}`, isError: true });
  if (!port) return fail('switching the country is not available in this run');
  const exits = await port.exits();
  const saved = [...new Set(exits.map(e => e.country))];
  if (args.action === 'list') {
    const routes = await port.routes();
    return { isError: false, text: saved.length ? `Countries saved: ${saved.map(c => `${countryName(c)} (${c})`).join(', ')}.\n${routes.length ? `Switched now: ${routes.map(r => `${r.site} from ${r.country}`).join(', ')}.` : 'No site is switched now.'}` : NONE };
  }
  const site = siteOfInput(String(args.site ?? ''));
  if (!site) return fail('name the site, such as example.com');
  if (args.action === 'stop') return { isError: false, text: (await port.stop(site)) ? `${site} is opened from the ordinary connection again.` : `${site} was not switched by this task.` };
  if (args.action === 'read') {
    if (refusedAsBot(site)) return fail(`${site} asked for a person or limited the visits: that is not about the country, and reading it from another one is not a way around it.`);
    const raw = String(args.site ?? '').trim();
    const url = /^https?:\/\//i.test(raw) ? raw.replace(/^http:/i, 'https:') : `https://${raw}`;
    if (!port.away) return fail('reading from another country needs the person to be signed in to Xroga');
    const page = await readAway(port, url, '', signal);
    if (!page) return fail(`${url} gave no readable text from the United States either (it may need a browser, a sign-in, or be closed there too). Go on with another source.`);
    return { isError: false, text: `Read from ${countryName(page.country)} through Xroga's own server, as a signed-out visitor there sees it: ${page.url}\n${wrap(page.text.slice(0, 40_000), site)}` };
  }
  if (args.action !== 'use') return fail('action is read, use, stop or list');
  const country = countryCode(String(args.country ?? ''));
  if (!country) return fail('name the country, such as US or Germany');
  if (refusedAsBot(site)) return fail(`${site} asked for a person or limited the visits: that is not about the country, and changing it is not a way around it. The person can pass the check in the tab; go on with other sources.`);
  if (!saved.length) return fail(NONE);
  if (!saved.includes(country)) return fail(`no server in ${countryName(country)} is saved. Saved: ${saved.map(countryName).join(', ')}. Use one of these if it serves the task, or tell the person that ${site} needs ${countryName(country)}.`);
  const r = await port.use(site, country);
  return r.ok ? { isError: false, text: `${site} is now opened from ${countryName(country)}${r.ms ? ` (${r.ms} ms to the server)` : ''} until this task ends. Open the page again.` } : fail(r.reason);
}

/** What the agent is told with a page that is closed to this country. */
export const regionNote = (signal: string): string =>
  `NOTE: this page is closed to the country this browser is in ("${signal}"). Xroga's own US server could not read it either. If site_location has a saved server in a country the site serves, switch this site to it and open the page again; if not, go on with other sources and say so to the person.`;
