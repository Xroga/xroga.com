// The browser's side of location switching (agent/site-location.ts): the person's servers and the routes, Chrome's proxy setting, the server's sign-in, and a test that shows
// which country the internet sees. Chrome's proxy setting is only touched while at least one site is switched, and given back as soon as none is.
import { countryName, pacScript, pickExit, type Exit, type LocationPort, type Route } from '@src/agent/site-location';

export const EXITS_KEY = 'xroga_locations_v1';
export const ROUTES_KEY = 'xroga_location_routes_v1';
export const TEST_MESSAGE = 'xroga:location-test';
const TEST_MS = 12_000;
const FRESH_MS = 10 * 60_000;

/** Cloudflare's own echo page: it answers with the country of the visit. Nothing about the person is sent to it. */
let echo = 'https://www.cloudflare.com/cdn-cgi/trace';
/** The checks use their own echo page. */
export const setEcho = (url: string) => { echo = url; };

const list = async <T>(key: string): Promise<T[]> => {
  const v = (await chrome.storage.local.get(key))[key];
  return Array.isArray(v) ? (v as T[]) : [];
};
export const loadExits = () => list<Exit>(EXITS_KEY);
export const loadRoutes = () => list<Route>(ROUTES_KEY);

let tail: Promise<unknown> = Promise.resolve();
/** One change at a time: two tasks switching together must not write over each other. */
function alone<T>(work: () => Promise<T>): Promise<T> {
  const next = tail.then(work, work);
  tail = next.catch(() => undefined);
  return next;
}

/** The server each country uses now, so an equal one does not take over. */
const inUse = new Map<string, string>();

async function set(extra?: { site: string; exit: Exit }): Promise<string | null> {
  if (!chrome.proxy) return 'this build of the extension cannot switch the connection';
  const [exits, routes] = await Promise.all([loadExits(), loadRoutes()]);
  const table = routes.flatMap(r => {
    const exit = pickExit(exits, r.country, inUse.get(r.country));
    if (exit) inUse.set(r.country, exit.id);
    return exit ? [{ site: r.site, exit }] : [];
  });
  if (extra) table.push(extra);
  const now = await chrome.proxy.settings.get({ incognito: false });
  if (now.levelOfControl === 'controlled_by_other_extensions') return table.length ? 'another extension already controls Chrome\'s proxy (a VPN extension, for example). Turn that one off, or choose the country in it.' : null;
  if (now.levelOfControl === 'not_controllable') return table.length ? 'this computer\'s administrator controls Chrome\'s proxy' : null;
  if (!table.length) { await chrome.proxy.settings.clear({ scope: 'regular' }); return null; }
  await chrome.proxy.settings.set({ scope: 'regular', value: { mode: 'pac_script', pacScript: { data: pacScript(table), mandatory: true } } });
  return null;
}

async function test(exit: Exit): Promise<{ ok: true; country: string; ms: number } | { ok: false; reason: string }> {
  const stopped = await set({ site: new URL(echo).hostname, exit });
  if (stopped) return { ok: false, reason: stopped };
  const began = Date.now();
  try {
    const res = await fetch(`${echo}?${began}`, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(TEST_MS) });
    const country = /^loc=([A-Z]{2})$/m.exec(await res.text())?.[1];
    if (!res.ok || !country) return { ok: false, reason: `the server answered, but the country could not be read (HTTP ${res.status})` };
    return { ok: true, country, ms: Date.now() - began };
  } catch {
    return { ok: false, reason: 'the server did not answer: check its address, port, user name and password' };
  } finally {
    await set();
  }
}

async function keepTest(id: string, tested: Exit['tested'] | undefined): Promise<void> {
  await chrome.storage.local.set({ [EXITS_KEY]: (await loadExits()).map(e => { if (e.id !== id) return e; const { tested: _old, ...rest } = e; return tested ? { ...rest, tested } : rest; }) });
}

/** Settings > Locations > Test: the country the internet sees through one saved server. */
export const testExit = (id: string) => alone(async () => {
  const exit = (await loadExits()).find(e => e.id === id);
  if (!exit) return { ok: false as const, reason: 'that server is not saved any more' };
  const r = await test(exit);
  await keepTest(id, r.ok ? { at: Date.now(), country: r.country, ms: r.ms } : undefined);
  return r;
});

export const locationPort = (run: string): LocationPort => ({
  exits: loadExits,
  routes: loadRoutes,
  use: (site, country) => alone(async () => {
    const routes = await loadRoutes();
    const other = routes.find(r => r.site === site && r.run !== run && r.country !== country);
    if (other) return { ok: false, reason: `${site} is opened from ${countryName(other.country)} ${other.run ? 'by another task that is running' : 'because the person set it so in Settings'}; it cannot be opened from two countries at once` };
    // The server is seen to work, and to be in that country, before the site is sent to it. A server that fails gives way to the next one of the same country.
    let reason = '';
    for (const exit of (await loadExits()).filter(e => e.country === country).sort((a, b) => (a.tested?.ms ?? 1e5) - (b.tested?.ms ?? 1e5))) {
      let ms = exit.tested && exit.tested.country === country && Date.now() - exit.tested.at < FRESH_MS ? exit.tested.ms : undefined;
      if (ms === undefined) {
        const r = await test(exit);
        await keepTest(exit.id, r.ok ? { at: Date.now(), country: r.country, ms: r.ms } : undefined);
        if (!r.ok) { reason = r.reason; continue; }
        if (r.country !== country) { reason = `the server saved for ${countryName(country)} is really in ${countryName(r.country)}`; continue; }
        ms = r.ms;
      }
      inUse.set(country, exit.id);
      await chrome.storage.local.set({ [ROUTES_KEY]: [...routes.filter(r => !(r.site === site && r.run === run)), { site, country, run }] });
      const stopped = await set();
      return stopped ? { ok: false, reason: stopped } : { ok: true, ms };
    }
    return { ok: false, reason: `the switch to ${countryName(country)} did not work: ${reason}. The site still uses the ordinary connection; tell the person to look at Settings > Permissions > Locations.` };
  }),
  stop: site => alone(async () => {
    const routes = await loadRoutes();
    const left = routes.filter(r => !(r.site === site && r.run === run));
    if (left.length === routes.length) return false;
    await chrome.storage.local.set({ [ROUTES_KEY]: left });
    await set();
    return true;
  }),
});

/** A task ended (or the browser started again): what it switched goes back. */
export const releaseLocations = (ended: (run: string) => boolean) => alone(async () => {
  const routes = await loadRoutes();
  const left = routes.filter(r => !r.run || !ended(r.run));
  if (left.length === routes.length) return;
  await chrome.storage.local.set({ [ROUTES_KEY]: left });
  await set();
});

/** Called once, synchronously, as the worker starts. */
export function listenForLocations(): void {
  const answered = new Map<string, number>();
  chrome.webRequest?.onAuthRequired.addListener(
    (details, done) => {
      if (!details.isProxy) { done?.({}); return undefined; }
      void loadExits().then(exits => {
        const exit = exits.find(e => e.username && e.host === details.challenger.host.toLowerCase() && e.port === details.challenger.port);
        if (!exit) return done?.({});
        // Asked again for the same request means the name or password is wrong: end the request instead of asking for ever.
        if (answered.has(details.requestId)) return done?.({ cancel: true });
        if (answered.size > 500) answered.clear();
        answered.set(details.requestId, 1);
        done?.({ authCredentials: { username: exit.username!, password: exit.password ?? '' } });
      }, () => done?.({}));
      return undefined;
    },
    { urls: ['<all_urls>'] },
    ['asyncBlocking'],
  );
  chrome.storage.onChanged.addListener((changes, area) => {
    // Settings changed a server or a site the person fixed; the module's own writes apply themselves.
    const own = (v: unknown) => JSON.stringify((Array.isArray(v) ? (v as Route[]) : []).filter(r => !r.run));
    const servers = (v: unknown) => JSON.stringify((Array.isArray(v) ? (v as Exit[]) : []).map(({ tested: _t, ...e }) => e));
    const e = changes[EXITS_KEY]; const r = changes[ROUTES_KEY];
    if (area === 'local' && ((e && servers(e.oldValue) !== servers(e.newValue)) || (r && own(r.oldValue) !== own(r.newValue)))) void alone(() => set()).catch(() => undefined);
  });
  chrome.runtime.onMessage.addListener((message: unknown, sender, reply) => {
    const m = message as { type?: string; id?: string };
    if (m?.type !== TEST_MESSAGE || sender.id !== chrome.runtime.id || typeof m.id !== 'string') return;
    testExit(m.id).then(reply, error => reply({ ok: false, reason: String(error).slice(0, 200) }));
    return true;
  });
}
