// Reading a web address the way the person would: the site's own page opens first in a tab of their browser, and only then, from inside that page, the data
// behind it is read. A data address opened cold (a site's /search.json) looks like nothing a person does, is refused by many sites, and shows the person a page
// of code; a read made by Xroga's server is worse, because the site sees a data-centre machine instead of the person's own browser (three testers' runs, 2026-12-25).
// Nothing here gets past a check: a page that asks for a human is reported as it is and left to the person.
import type { LayerPort } from './ports';
import { createGate, pageBody, readPageNow } from './subagents';

const DATA_SUFFIX = /\.(?:json|rss|atom)$/i;
/** Files a tab would download or show as a picture, and plain-text files made for programs: nothing to see in a tab. */
const FILE = /\.(?:pdf|zip|gz|tgz|csv|tsv|xlsx?|docx?|pptx?|png|jpe?g|gif|webp|svg|mp[34]|mov|webm|exe|msi|dmg|apk|crx|txt|md|ya?ml|toml|xml|js|mjs|ts|css|wasm)$/i;
const SERVICE_HOST = /^(?:[a-z0-9-]*api[a-z0-9-]*|raw|data|cdn|static|registry|feeds?|dns|query|rdap|hn\.algolia)\./i;
const SERVICE_PATH = /\/(?:api|graphql|wp-json|rest|oembed|resolve)(?:\/|$)|\/v\d+\//i;

export type AddressPlan =
  /** An ordinary page: opened in the person's browser. */
  | { kind: 'page' }
  /** Data that belongs to a site people visit: the site's page first, then the data from inside it. */
  | { kind: 'site-data'; page: string }
  /** A published service or a file: no page a person would open. */
  | { kind: 'service' };

/** What sort of address this is, from its own shape; no list of sites. */
export function planAddress(address: string): AddressPlan {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return { kind: 'service' };
  }
  if (SERVICE_HOST.test(url.hostname) || FILE.test(url.pathname)) return { kind: 'service' };
  if (DATA_SUFFIX.test(url.pathname)) {
    const page = new URL(url);
    page.pathname = url.pathname.replace(DATA_SUFFIX, '').replace(/\/(?:index|feed)$/i, '/') || '/';
    page.searchParams.delete('raw_json');
    page.searchParams.delete('limit');
    return { kind: 'site-data', page: page.href };
  }
  if (SERVICE_PATH.test(url.pathname)) return { kind: 'service' };
  return { kind: 'page' };
}

const otherWww = (address: string) => {
  const url = new URL(address);
  url.hostname = url.hostname.startsWith('www.') ? url.hostname.slice(4) : `www.${url.hostname}`;
  return url.href;
};

/** The page a person would open for what a built-in source's data address holds. An address that is itself a page, or belongs to a site's page, needs no entry. */
const SOURCE_PAGES: Array<[RegExp, (url: URL) => string]> = [
  [/^hn\.algolia\.com$/, u => `https://hn.algolia.com/?dateRange=pastMonth&sort=byDate&query=${encodeURIComponent(u.searchParams.get('query') ?? 'who is hiring')}`],
  [/^api\.github\.com$/, u => `https://github.com/search?type=issues&s=created&o=desc&q=${encodeURIComponent(u.searchParams.get('q') ?? '')}`],
  [/^api\.bsky\.app$/, u => `https://bsky.app/search?q=${encodeURIComponent(u.searchParams.get('q') ?? '')}`],
  [/^api\.stackexchange\.com$/, u => `https://stackoverflow.com/search?tab=newest&q=${encodeURIComponent(u.searchParams.get('q') ?? '')}`],
  [/^(www\.)?freelancer\.com$/, u => `https://www.freelancer.com/jobs/?keyword=${encodeURIComponent(u.searchParams.get('query') ?? '')}`],
  [/^mastodon\.social$/, u => `https://mastodon.social/tags/${u.pathname.split('/').pop()}`],
  [/^lemmy\.world$/, u => `https://lemmy.world/search?type=Posts&sort=New&q=${encodeURIComponent(u.searchParams.get('q') ?? '')}`],
  [/^nominatim\.openstreetmap\.org$/, u => `https://www.openstreetmap.org/search?query=${encodeURIComponent(u.searchParams.get('q') ?? '')}`],
  [/^remotive\.com$/, u => `https://remotive.com/remote-jobs?query=${encodeURIComponent(u.searchParams.get('search') ?? '')}`],
  [/^remoteok\.com$/, () => 'https://remoteok.com/'],
  [/^jobicy\.com$/, () => 'https://jobicy.com/jobs'],
  [/^www\.arbeitnow\.com$/, () => 'https://www.arbeitnow.com/'],
];

/** What to show for an address that is being read; null for a machine address that stands for no page. */
export function pageOf(address: string): string | null {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return null;
  }
  const plan = planAddress(address);
  const known = SOURCE_PAGES.find(([host]) => host.test(url.hostname))?.[1](url);
  // A source's own ordinary page is shown as it is; its data address, or a machine host with no pages of its own, by the page that stands for it.
  if (known && (plan.kind !== 'page' || new URL(known).hostname !== url.hostname)) return known;
  return plan.kind === 'page' ? address : plan.kind === 'site-data' ? plan.page : null;
}

/** How long a shown page stays once it has loaded. */
const SHOWN_MS = 1_800;

export interface WorkView {
  /** What is being read now. The newest wins: a hunt that reads forty sites in ten seconds shows as many as an eye can follow. */
  show(address: string): void;
  /** The tool ended: nothing more is opened and the shown page is closed. */
  clear(): Promise<void>;
}

/**
 * Fast reads made from the person's browser without a tab (a source's published data, the plain text of many sites at once) are shown as they happen: the page
 * itself opens in their Chrome while its data is read, one after another. It never holds the work up, and a page that does not load is let go.
 */
export function createWorkView(layer: LayerPort, run: AbortSignal, allowed: (url: string) => boolean): WorkView {
  let next: string | null = null;
  let running: Promise<void> | null = null;
  let stop = new AbortController();
  const shown = new Set<string>();
  const turn = async () => {
    while (next && !stop.signal.aborted && !run.aborted) {
      const url = next;
      next = null;
      if (shown.has(url)) continue;
      shown.add(url);
      let tabId: number | undefined;
      try {
        const opened = await layer.call('tabs', { action: 'open', url, reader: true }, AbortSignal.any([run, stop.signal, AbortSignal.timeout(8_000)]));
        tabId = (opened.data as { opened?: number } | undefined)?.opened;
        if (tabId !== undefined && !stop.signal.aborted)
          await new Promise<void>(done => {
            const t = setTimeout(done, SHOWN_MS);
            stop.signal.addEventListener('abort', () => { clearTimeout(t); done(); }, { once: true });
          });
      } catch {
        // A page that would not open is only not shown; its data is read all the same.
      } finally {
        if (tabId !== undefined) await layer.call('tabs', { action: 'close', tabId }).catch(() => undefined);
      }
    }
  };
  return {
    show(address) {
      const page = pageOf(address);
      if (!page || !/^https?:/.test(page) || !allowed(page)) return;
      next = page;
      running ??= turn().finally(() => { running = null; });
    },
    async clear() {
      next = null;
      stop.abort();
      const last = running;
      stop = new AbortController();
      await last?.catch(() => undefined);
    },
  };
}

/** A few site visits at a time: enough to work in parallel, not so many that a site or a small computer is flooded. */
const visits = createGate(4);

/** One site visit, its page and its data together: past this the caller moves on to its next way of reading instead of waiting on a page that never answers. */
const VISIT_MS = 30_000;

/** The site's page is opened in a tab, then `address` is read from inside it with the person's own session. Null when the site gave no answer. */
export function readDataInSite(layer: LayerPort, address: string, run: AbortSignal): Promise<{ body: string; url: string } | null> {
  const plan = planAddress(address);
  const page = plan.kind === 'site-data' ? plan.page : new URL('/', address).href;
  return visits(async () => {
    const signal = AbortSignal.any([run, AbortSignal.timeout(VISIT_MS)]);
    let tabId: number | undefined;
    try {
      const opened = await layer.call('tabs', { action: 'open', url: page, reader: true }, signal);
      tabId = (opened.data as { opened?: number } | undefined)?.opened;
      if (!opened.ok || tabId === undefined) return null;
      // Some sites load their page twice (a first page that sets things up, then the real one): the data is refused until the second is there, so a refusal is
      // asked about once more after the page has had a moment.
      const tries = [address, otherWww(address), address];
      for (const [i, url] of tries.entries()) {
        if (i === 2) await new Promise(done => setTimeout(done, 1_500));
        if (signal.aborted) return null;
        const got = await layer.call('diagnostics', { tabId, kind: 'fetch', urlPattern: url, reader: true }, signal);
        const data = got.data as { fetched?: boolean; status?: number } | undefined;
        if (!got.ok) return null;
        if (!data?.fetched) continue;
        if ((data.status ?? 0) >= 400) continue;
        const text = pageBody(got.text);
        const mark = 'body (secrets hidden):\n';
        const from = text.indexOf(mark);
        return from < 0 ? null : { body: text.slice(from + mark.length).trim(), url };
      }
      return null;
    } catch {
      return null;
    } finally {
      if (tabId !== undefined) await layer.call('tabs', { action: 'close', tabId }).catch(() => undefined);
    }
  });
}

/** The same, as JSON; null when the answer was not whole JSON. */
export async function readJsonInSite(layer: LayerPort, address: string, signal: AbortSignal): Promise<unknown> {
  const got = await readDataInSite(layer, address, signal);
  if (!got) return null;
  try {
    return JSON.parse(got.body);
  } catch {
    return null;
  }
}

export interface AddressInput {
  url?: string;
  outline?: boolean;
  filter?: string;
  raw?: boolean;
  offset?: number;
  pages?: number;
}

export interface AddressDeps {
  layer: LayerPort;
  signal: AbortSignal;
  /** Xroga's server read: for published services and files, and when the browser could not read the address. */
  server: () => Promise<{ text: string; isError: boolean }>;
  /** Whether the person's settings and the public-address rule let a tab open it. */
  allowed: (url: string) => boolean;
  shape: (body: string, opts: { outline?: boolean; filter?: string }) => string;
}

const PAGE_CHARS = 60_000;

/** One address read for the agent: in the person's browser when it is something a person would open, else by the server. */
export async function readAddress(input: AddressInput, deps: AddressDeps): Promise<{ text: string; isError: boolean }> {
  const address = String(input.url ?? '');
  const plan = planAddress(address);
  if (plan.kind === 'service' || input.raw || Number(input.offset) > 0 || Number(input.pages) > 1 || !deps.allowed(address)) return deps.server();
  const shaping = input.outline || input.filter;
  const wrap = (text: string) => deps.layer.wrap(text, { site: new URL(address).host });
  if (plan.kind === 'site-data') {
    const got = await readDataInSite(deps.layer, address, deps.signal);
    if (got) return { text: `Read from inside ${plan.page} in the person's browser\n${wrap(shaping ? deps.shape(got.body, input) : got.body.slice(0, 120_000))}`, isError: false };
  }
  if (deps.signal.aborted) throw deps.signal.reason;
  const page = plan.kind === 'page' ? address : plan.page;
  const read = await visits(() => readPageNow({ layer: deps.layer, signal: deps.signal }, page, PAGE_CHARS));
  if (read?.ok) return { text: `Read in the person's browser: ${page}\n${shaping ? wrap(deps.shape(pageBody(read.text), input)) : read.text}`, isError: false };
  // A human check is the person's to pass: it is reported, not gone round by another route.
  if (read?.challenge) return { text: read.text, isError: true };
  if (deps.signal.aborted) throw deps.signal.reason;
  return deps.server();
}
