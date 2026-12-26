// Sub-agents: read-only page readers the main agent starts in parallel with one `delegate` call, each in its own background
// tab. They are a tool of the one canonical loop, not a second orchestrator: they read, they never click, type, submit,
// approve or call a connected app, so no consequential authority is delegated.
//
// A reader makes NO model call. That is deliberate: every model request of a Xroga run is accounted by the server turn by turn,
// in order, against the run's turn budget, so helpers that called the model at the same time would collide with that accounting
// (this was tried first and broke the run). A reader is the page text, fetched in parallel, for the main agent to reason over.
//
// `follow` turns one web search into the whole research step: the search page is read, the links of its top results are taken
// (one per site), and those pages are read at the same time, all inside the one call, so a "compare / research / open N sites"
// task is one model turn of planning and one of answering.
import { mailtoAddresses } from './mail-links';
import { tabsAtOnce } from '../extension/capacity';
import type { LayerPort } from './ports';
import type { AgentTool } from './tools';
import type { Search } from './server-search';
import { challengeNote, detectChallenge } from './challenge';
import { htmlPage } from './html-page';

export const MAX_JOBS = 1_000;
export const MAX_FOLLOW = 100;
/** One page's whole read, a site's own "checking your browser" wait included. */
const PAGE_TIMEOUT_MS = 20_000;
/** How long a site's automatic check ("Just a moment...") is given to finish by itself before the page is reported as checked. */
const CHECK_CLEARS_MS = 15_000;
/** A page with less text than this was usually still being built by its scripts: it is read once more after a short wait. */
const THIN_PAGE = 200;
/**
 * Pages loading in background tabs at the same moment. Chrome loads and renders only so many background tabs at once; opening dozens
 * together left most of them on about:blank and the rest "empty". More pages than this wait their turn in a queue, so every tab that is
 * open is a tab that is loading, and nothing is dropped.
 */
const READ_CONCURRENCY = tabsAtOnce();
/** Plain pages fetched without a tab at the same moment: no rendering, so far more than tabs, without flooding the person's connection. */
const DIRECT_CONCURRENCY = 24;
const TOTAL_CHARS = 42_000;

export interface SubagentJob {
  url?: string;
  query?: string;
  /** Also read the top N pages the page links to (one per site): for a search page or a list. */
  follow?: number;
  /** Two-letter country the search should answer for (for example "us"): the browser's own location is not the task's. */
  region?: string;
}

export const DELEGATE_TOOL: AgentTool = {
  name: 'delegate',
  source: 'agent',
  group: 'working',
  description:
    'Read several web pages at the same time, in background tabs, and get all their text in one result. Instant and read-only: nothing is clicked or changed. ' +
    'Use it FIRST for research, comparisons, "open N sites", or whenever the answer is on pages you do not have open. ' +
    'Each job is a url to read, or a query to search the web. Add follow:N to a query to also read the top N result pages (different sites) in the same call: ' +
    'one call with {query, follow:5} replaces searching, choosing and opening five sites yourself. As many jobs as the task needs (up to 100), all read at once: for a list of many companies or items, send them all in one call. ' +
    'Email addresses found anywhere on a page are listed with it. ' +
    'Answer from the text you get back; open a page yourself only if a fact you need is missing.',
  parameters: {
    type: 'object',
    properties: {
      jobs: {
        type: 'array',
        minItems: 1,
        maxItems: MAX_JOBS,
        items: {
          type: 'object',
          properties: {
            url: { type: 'string', description: 'The https address to read' },
            query: { type: 'string', description: 'A web search to run when you have no address' },
            follow: { type: 'integer', minimum: 1, maximum: MAX_FOLLOW, description: 'Also read the top N pages this search or page links to' },
            region: { type: 'string', pattern: '^[a-zA-Z]{2}$', description: 'Country the search is about, as a two-letter code (us, gb, ae...). Set it whenever the task is about a country, so results are not tied to where the browser is' },
          },
          additionalProperties: false,
        },
      },
    },
    required: ['jobs'],
    additionalProperties: false,
  },
};

/** Reads the jobs from a model's arguments; only well-formed ones, at most MAX_JOBS. */
export function parseJobs(input: unknown): { jobs: SubagentJob[]; problems: string[] } {
  const raw = (input as { jobs?: unknown } | null)?.jobs;
  const problems: string[] = [];
  const jobs: SubagentJob[] = [];
  if (!Array.isArray(raw) || !raw.length) return { jobs, problems: ['jobs must be a list of reads'] };
  raw.slice(0, MAX_JOBS).forEach((item, i) => {
    const j = (item ?? {}) as Record<string, unknown>;
    const url = typeof j.url === 'string' ? j.url.trim() : '';
    const query = typeof j.query === 'string' ? j.query.trim().slice(0, 200) : '';
    const follow = Number.isInteger(j.follow) ? Math.max(1, Math.min(MAX_FOLLOW, Number(j.follow))) : undefined;
    if (!url && !query) return void problems.push(`job ${i + 1}: give a url or a query`);
    if (url && !/^https?:\/\//i.test(url)) return void problems.push(`job ${i + 1}: the url must start with http:// or https://`);
    const region = typeof j.region === 'string' && /^[a-zA-Z]{2}$/.test(j.region.trim()) ? j.region.trim().toLowerCase() : undefined;
    jobs.push(url ? { url, ...(follow ? { follow } : {}) } : { query, ...(follow ? { follow } : {}), ...(region ? { region } : {}) });
  });
  if (raw.length > MAX_JOBS) problems.push(`only the first ${MAX_JOBS} jobs were run`);
  return { jobs, problems };
}

export function addressOf(job: SubagentJob): string {
  if (job.url) return job.url;
  // gl and cr pin the results to the country, hl to English; pws=0 turns off personalised ordering.
  const where = job.region ? `&gl=${job.region}&cr=country${job.region.toUpperCase()}&hl=en&pws=0` : '';
  return `https://www.google.com/search?q=${encodeURIComponent(job.query ?? '')}${where}`;
}

const SEARCH_HOSTS = /(^|\.)(google|googleusercontent|gstatic|bing|duckduckgo|yahoo|baidu|youtube|facebook|instagram|twitter|x|tiktok|pinterest|linkedin|reddit|microsoft|msn|bingapis|microsofttranslator)\.[a-z.]+$|^(webcache|translate|accounts|support|maps|policies)\./i;

/** The other engines a search moves to when one asks for a human check or gives no links. A check is never worked around. */
export function otherAddresses(job: SubagentJob): string[] {
  if (job.url) return [];
  const q = encodeURIComponent(job.query ?? '');
  return [`https://www.bing.com/search?q=${q}&setlang=en${job.region ? `&cc=${job.region}` : ''}`, `https://html.duckduckgo.com/html/?q=${q}`];
}

/** The address behind an engine's own redirect link (DuckDuckGo `uddg`, Bing `u=a1<base64>`, Google `/url`). */
function behindRedirect(u: URL): URL | null {
  const host = u.hostname.replace(/^www\./, '');
  if (/^google\.[a-z.]+$/i.test(host) && u.pathname === '/url') {
    const real = u.searchParams.get('q') ?? u.searchParams.get('url');
    return real ? new URL(real) : null;
  }
  if (host === 'duckduckgo.com' && u.pathname.startsWith('/l/')) {
    const real = u.searchParams.get('uddg');
    return real ? new URL(real) : null;
  }
  if (host === 'bing.com' && u.pathname.startsWith('/ck/')) {
    const real = u.searchParams.get('u');
    return real?.startsWith('a1') ? new URL(atob(real.slice(2).replace(/-/g, '+').replace(/_/g, '/'))) : null;
  }
  return u;
}

/**
 * The top results: one per site, in order, with the search engine's own links, redirects, anchors, social sites and video
 * pages left out.
 */
export function pickSites(found: Iterable<{ url: string; title: string }>, n: number, homePages = false): Array<{ url: string; title: string }> {
  const seen = new Set<string>();
  const out: Array<{ url: string; title: string }> = [];
  for (const item of found) {
    if (out.length >= n) break;
    let target = item.url;
    try {
      let u = new URL(target);
      const real = behindRedirect(u);
      if (!real) continue;
      u = real;
      if (SEARCH_HOSTS.test(u.hostname.replace(/^www\./, '')) || !/^https?:$/.test(u.protocol)) continue;
      if (!homePages && u.pathname === '/' && !u.search && out.length) continue; // a bare home page tells little
      const site = u.hostname.replace(/^www\./, '');
      if (seen.has(site)) continue;
      seen.add(site);
      target = u.toString();
    } catch {
      continue;
    }
    out.push({ url: target, title: item.title.replace(/\s+/g, ' ').trim() });
  }
  return out;
}

/** The links of a search page read as Markdown, which is what `read` returns. */
export function resultLinks(markdown: string, n: number): Array<{ url: string; title: string }> {
  const links = [...markdown.matchAll(/\[([^\]\n]{3,200})\]\((https?:\/\/[^)\s]+)\)/g)];
  return pickSites(links.map(m => ({ title: m[1], url: m[2] })), n);
}

/**
 * Keeps one stuck page from holding a whole batch: once most pages are in, a page that has itself been loading for far longer than they took is left out, and the
 * result names it so it can be read again if its facts matter. Pages still waiting for their turn are never dropped.
 */
export function createHurry(total: number, checkMs = 400, atLeastMs = 5_000) {
  const began = new Map<symbol, number>();
  const took: number[] = [];
  return {
    begin(page: symbol): void { if (!began.has(page)) began.set(page, Date.now()); },
    /** It waits for a turn again: that time is not its own. */
    waits(page: symbol): void { began.delete(page); },
    async within<T>(page: symbol, work: (signal: AbortSignal) => Promise<T>, leftOut: (seconds: number) => T): Promise<T> {
      const ctl = new AbortController();
      let watch: ReturnType<typeof setInterval> | undefined;
      const late = new Promise<T>(resolve => {
        watch = setInterval(() => {
          const from = began.get(page);
          if (from === undefined || total < 3 || took.length < Math.ceil(total * 0.6)) return;
          const usual = [...took].sort((a, b) => a - b)[Math.floor(took.length / 2)]!;
          const mine = Date.now() - from;
          if (mine < Math.max(atLeastMs, 2.5 * usual)) return;
          resolve(leftOut(Math.round(mine / 1000)));
          ctl.abort();
        }, checkMs);
      });
      try {
        return await Promise.race([work(ctl.signal), late]);
      } finally {
        clearInterval(watch);
        took.push(Date.now() - (began.get(page) ?? Date.now()));
      }
    },
  };
}

export interface SubagentDeps {
  /** Leaves out a page that is far slower than the rest of its batch (set by runSubagents). */
  hurry?: ReturnType<typeof createHurry>;
  /** Marks the page being read as begun (set per page). */
  begun?: () => void;
  layer: LayerPort;
  signal: AbortSignal;
  /** A search service for query jobs; without it, or when it has no answer, the search is read from a results page. */
  search?: Search;
  /** Admits a search when a slot is free (set by runSubagents). */
  searchGate?: <T>(work: () => Promise<T>) => Promise<T>;
  /** Admits a read when a slot is free (set by runSubagents). */
  gate?: <T>(work: () => Promise<T>) => Promise<T>;
  /** Tab reads stopped because the network read won: the tabs close as they end, and the whole delegate call ends after them. */
  ending?: Array<Promise<unknown>>;
  /** Told what the reads have done so far, as each page comes back. */
  progress?: (line: string) => void;
  /** Fetches a page straight from the network, without a tab (set by the extension, after its address rules): null when no page came back. */
  direct?: (url: string, signal: AbortSignal) => Promise<{ url: string; html: string } | null>;
}

/** A queue that lets at most `limit` pieces of work run at once; the rest wait their turn, in order. */
export function createGate(limit: number): <T>(work: () => Promise<T>) => Promise<T> {
  let active = 0;
  const waiting: Array<() => void> = [];
  const next = () => {
    const run = waiting.shift();
    if (run) run();
  };
  return async <T>(work: () => Promise<T>) => {
    if (active >= limit) await new Promise<void>(resolve => waiting.push(resolve));
    active++;
    try {
      return await work();
    } finally {
      active--;
      next();
    }
  };
}

function clip(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}\n… (cut at ${max} characters)` : text;
}

/** The text between the untrusted-content markers, which is the page itself. */
export function pageBody(text: string): string {
  const open = text.indexOf('<<<page-content');
  if (open < 0) return text;
  const from = text.indexOf('\n', open) + 1;
  const end = text.indexOf('<<<end-page-content');
  return text.slice(from, end > from ? end : undefined).trim();
}

/** How much of a page is read before it is cut to its share: contact details usually sit at the foot. */
const READ_CHARS = 30_000;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;

/**
 * Cuts a page to its share of the result, inside its untrusted-content markers, after listing the email addresses of the whole page
 * first, so reading many pages at once does not lose the ones at the foot.
 */
export function shorten(text: string, max: number, found = ''): string {
  const body = pageBody(text);
  const emails = [...new Set(`${found}\n${body}`.match(EMAIL) ?? [])].filter(e => !/\.(?:png|jpe?g|gif|svg|webp)$/i.test(e)).slice(0, 20);
  if (body.length <= max && !emails.length) return text;
  const head = emails.length ? `Emails on this page: ${emails.join(', ')}\n` : '';
  return text.replace(body, () => head + clip(body, max));
}

/** Why a page did not open, with the browser's own reason: a site that cannot be reached at all is named as such, so its other addresses are not tried one by one. */
export function whyNotOpened(text: string, url: string): string {
  const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
  const why = lines.find(l => /net::ERR_/.test(l));
  const dead = /net::ERR_(?:CONNECTION_TIMED_OUT|TIMED_OUT|NAME_NOT_RESOLVED|CONNECTION_REFUSED|ADDRESS_UNREACHABLE)/.test(why ?? '');
  return `${(why ?? lines[0] ?? 'refused').slice(0, 300)}${dead ? ` ${host(url)} itself cannot be reached from this network now, so its other pages will not open either: use another source for it, or say it could not be reached.` : ''}`;
}

/** Opens one page in its own tab, reads it, and closes the tab. A failure is text, never a throw. */
async function readPage(deps: SubagentDeps, url: string, maxChars: number): Promise<{ ok: boolean; text: string }> {
  const page = Symbol(url);
  const got = deps.hurry
    ? await deps.hurry.within(
      page,
      stop => readPageOnce({ ...deps, begun: () => deps.hurry!.begin(page), signal: AbortSignal.any([deps.signal, stop]) }, url, maxChars),
      seconds => ({ ok: false, text: `left out: it was still loading after ${seconds} s, long after the other pages were ready. Read it again on its own if its facts are needed.` }),
    )
    : await readPageOnce(deps, url, maxChars);
  deps.progress?.(`${host(url)} ${got.ok ? 'read' : 'not read'}`);
  return got;
}

async function readPageOnce(deps: SubagentDeps, url: string, maxChars: number): Promise<{ ok: boolean; text: string }> {
  // Most pages are plain HTML: read straight from the network they take about a second, many at once, with no tab. Every page used to open in a background tab,
  // eight at a time with up to 35 s each, and Chrome left many background tabs blank: a tester saw 80 of 100 pages come back blank or blocked and a 1,000-client
  // hunt found 16 in three hours (2026-12-23). A page built by its scripts, or one behind a check, still opens in a real tab below.
  // Visible work: every page also opens in a real tab in the person's window (in the conversation's Xroga group, behind their own tab), so they see what is
  // read; testers saw nothing happen in their browser while pages were read by the network alone (2026-12-24). Both run at once and the first full page
  // wins; the tab is then closed. A page that only a browser can read (built by scripts, behind a check, needing the person's sign-in) comes from the tab.
  const inTab = (cancel?: AbortSignal) => (deps.gate ? deps.gate(() => { if (cancel?.aborted) return Promise.resolve(null); deps.begun?.(); return readPageNow(deps, url, maxChars, cancel); }) : readPageNow(deps, url, maxChars, cancel));
  if (!deps.direct || deps.signal.aborted) return (await inTab()) ?? { ok: false, text: 'stopped' };
  const cancel = new AbortController();
  const fast = readDirect(deps, url, maxChars).catch(() => null);
  const slow = inTab(cancel.signal);
  const won = await Promise.race([fast.then(r => r ?? slow), slow.then(r => (r?.ok ? r : fast.then(f => f ?? r)))]);
  cancel.abort();
  deps.ending?.push(slow);
  return won ?? { ok: false, text: 'stopped' };
}

/** Less visible text than this from the raw HTML usually means the page is built by its scripts: it is read in a tab instead. */
const DIRECT_MIN_TEXT = 600;

async function readDirect(deps: SubagentDeps, url: string, maxChars: number): Promise<{ ok: boolean; text: string } | null> {
  const got = await deps.direct!(url, deps.signal);
  if (!got) return null;
  const base = got.url || url;
  const { html, text, title } = await htmlPage(got.html, base);
  if (text.length < DIRECT_MIN_TEXT || detectChallenge({ title, text })) return null;
  const mailto = [...new Set([...html.matchAll(/mailto:([^"'\s>]+)/gi)].flatMap(m => mailtoAddresses(m[1]!)))];
  const wrapped = deps.layer.wrap(`${title ? `# ${title}\n\n` : ''}${text}`, { site: host(base) });
  return { ok: true, text: shorten(wrapped, maxChars, mailto.length ? `Email addresses: ${mailto.join(', ')}` : undefined) };
}

export async function readPageNow(deps: SubagentDeps, url: string, maxChars: number, cancel?: AbortSignal): Promise<{ ok: boolean; text: string; challenge?: boolean } | null> {
  const controller = new AbortController();
  const stop = () => controller.abort();
  deps.signal.addEventListener('abort', stop, { once: true });
  cancel?.addEventListener('abort', stop, { once: true });
  const timer = setTimeout(stop, PAGE_TIMEOUT_MS);
  let tabId: number | undefined;
  try {
    const opened = await deps.layer.call('tabs', { action: 'open', url, reader: true }, controller.signal);
    tabId = (opened.data as { opened?: number } | undefined)?.opened;
    if (!opened.ok || tabId === undefined) return { ok: false, text: `could not open the page: ${whyNotOpened(opened.text, url)}` };
    let page = await deps.layer.call('read', { tabId, format: 'markdown', maxChars: Math.max(maxChars, READ_CHARS) }, controller.signal);
    // A page that rendered nothing yet (a script-built page in a background tab) is read again as soon as it has drawn its content: checked every 300 ms
    // (not one fixed 2.5 s wait), for as long as a person would wait for a page to draw.
    for (let k = 0; k < 8 && page.ok && page.text.includes('<<<page-content') && pageBody(page.text).length < THIN_PAGE && !controller.signal.aborted; k++) {
      await new Promise(resolve => setTimeout(resolve, 300));
      const again = await deps.layer.call('read', { tabId, format: 'markdown', maxChars: Math.max(maxChars, READ_CHARS) }, controller.signal).catch(() => undefined);
      if (again?.ok && pageBody(again.text).length > pageBody(page.text).length) page = again;
    }
    if (!page.ok) return { ok: false, text: `could not read the page: ${page.text.split('\n')[0]}` };
    // The browser's own error page is not the site's content: say the site was not reached.
    if (/^<<<page-content \S+ site=chromewebdata>>>/m.test(page.text)) return { ok: false, text: `could not reach the site: ${url} did not load in the browser` };
    // A page that is a bot check or a refusal is reported as one, not as content.
    const checked = (p: typeof page) => detectChallenge({ title: /«([^»]{0,120})»/.exec(p.text)?.[1], text: pageBody(p.text) });
    let challenge = checked(page);
    // A site's automatic check ("Just a moment...", "Checking your browser") clears by itself in a real browser after a few seconds, as it does for a
    // person: the page is given that time and read again. A check that wants a person (a captcha) is never answered here.
    for (const until = Date.now() + CHECK_CLEARS_MS; challenge?.kind === 'wait' && Date.now() < until && !controller.signal.aborted; ) {
      await new Promise(resolve => setTimeout(resolve, 500));
      const again = await deps.layer.call('read', { tabId, format: 'markdown', maxChars: Math.max(maxChars, READ_CHARS) }, controller.signal).catch(() => undefined);
      if (!again?.ok) break;
      page = again;
      challenge = checked(page);
    }
    if (challenge) return { ok: false, challenge: true, text: `${challengeNote(challenge)} (${url})` };
    // The page's own contact data: mailto links and protected addresses that the visible text does not spell out.
    const data = await deps.layer.call('read', { tabId, format: 'data', maxChars: 4_000 }, controller.signal).catch(() => undefined);
    const contacts = data?.ok ? /Email addresses: .*/.exec(data.text)?.[0] : undefined;
    return { ok: true, text: shorten(page.text, maxChars, contacts) };
  } catch (error) {
    return { ok: false, text: `stopped: ${controller.signal.aborted ? 'out of time' : error instanceof Error ? error.message : 'failed'}` };
  } finally {
    clearTimeout(timer);
    deps.signal.removeEventListener('abort', stop);
    cancel?.removeEventListener('abort', stop);
    if (tabId !== undefined) await deps.layer.call('tabs', { action: 'close', tabId }).catch(() => undefined);
  }
}

/**
 * A data address (a site's JSON search) read in a real tab of the person's browser, with their session, when the site refused a request made without
 * one ("asked us to slow down", 403). The tab opens beside their work, is read and is closed. Null when the tab shows no data (a sign-in page, a check).
 */
export async function readJsonInTab(layer: LayerPort, url: string, signal: AbortSignal): Promise<unknown> {
  let tabId: number | undefined;
  try {
    const opened = await layer.call('tabs', { action: 'open', url, reader: true }, signal);
    tabId = (opened.data as { opened?: number } | undefined)?.opened;
    if (!opened.ok || tabId === undefined) return null;
    const page = await layer.call('read', { tabId, format: 'text', maxChars: 400_000 }, signal);
    if (!page.ok) return null;
    const body = pageBody(page.text);
    const from = body.search(/[[{]/);
    const to = Math.max(body.lastIndexOf('}'), body.lastIndexOf(']'));
    if (from < 0 || to <= from) return null;
    return JSON.parse(body.slice(from, to + 1));
  } catch {
    return null;
  } finally {
    if (tabId !== undefined) await layer.call('tabs', { action: 'close', tabId }).catch(() => undefined);
  }
}

/** Public JSON read without a tab (`fetchIt` throws with the status of a refusal), or, when the site turns a signed-out reader away (Reddit does, 2026-12-24), in a tab of the person's browser, a few at a time. */
export function jsonOrTab(layer: LayerPort, signal: AbortSignal, fetchIt: (url: string) => Promise<Response>, inSite: (url: string) => Promise<unknown> = url => readJsonInTab(layer, url, signal)): (url: string) => Promise<unknown> {
  const gate = createGate(3);
  const refused = new Set<string>();
  return async url => {
    const origin = new URL(url).origin;
    if (!refused.has(origin)) {
      try {
        return await (await fetchIt(url)).json();
      } catch (error) {
        const status = (error as { status?: number }).status;
        if (status !== 401 && status !== 403 && status !== 429) throw error;
        refused.add(origin);
      }
    }
    return gate(() => inSite(url));
  };
}

/** The drawn text of a page, read in a tab of the person's browser with their session and closed again; null when it could not be read. */
export async function readTextInTab(layer: LayerPort, url: string, signal: AbortSignal, format: 'text' | 'markdown' = 'text'): Promise<string | null> {
  let tabId: number | undefined;
  try {
    const opened = await layer.call('tabs', { action: 'open', url, reader: true }, signal);
    tabId = (opened.data as { opened?: number } | undefined)?.opened;
    if (!opened.ok || tabId === undefined) return null;
    const look = async () => { const r = await layer.call('read', { tabId, format, maxChars: 12_000 }, signal); return r.ok ? pageBody(r.text) : ''; };
    let text = await look();
    // Drawn by script a moment after it loaded: looked at again as soon as there is more, for up to two seconds.
    for (let i = 0; i < 5 && text.length < 300 && !signal.aborted; i++) { await new Promise(r => setTimeout(r, 400)); text = await look(); }
    return text || null;
  } catch {
    return null;
  } finally {
    if (tabId !== undefined) await layer.call('tabs', { action: 'close', tabId }).catch(() => undefined);
  }
}

const host = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return 'the web';
  }
};

interface Section {
  heading: string;
  text: string;
}

/** The query with the country it is about spelled out: the search service takes words, not a region setting. */
function placed(job: SubagentJob): string {
  const query = job.query ?? '';
  if (!job.region) return query;
  const country = new Intl.DisplayNames(['en'], { type: 'region' }).of(job.region.toUpperCase());
  return country && !query.toLowerCase().includes(country.toLowerCase()) ? `${query} ${country}` : query;
}

/** A query job answered by the search service: its results (and the pages behind them), or nothing when it had no answer. */
async function searched(deps: SubagentDeps, job: SubagentJob, budget: number): Promise<Section[] | undefined> {
  const { search, searchGate } = deps;
  if (job.url || !job.query || !search) return undefined;
  const run = () => search(placed(job), deps.signal);
  const hits = await (searchGate ? searchGate(run) : run());
  if (!hits?.length) return undefined;
  const listed = (items: typeof hits) =>
    deps.layer.wrap(items.map((h, i) => `${i + 1}. ${h.title}\n   ${h.url}${h.snippet ? `\n   ${h.snippet}` : ''}`).join('\n'), { site: 'web search' });
  // A firm's home page is a real result here; on a results page read as links it is mostly the engine's own furniture.
  const links = job.follow ? pickSites(hits, job.follow, true) : [];
  // Snippets often carry the address or number asked for, so the results themselves always come back.
  const results = { heading: `search: ${job.query}`, text: listed(hits.slice(0, job.follow ? Math.min(hits.length, job.follow) : 10)) };
  if (!links.length) return [results];
  const each = Math.max(2_500, Math.min(12_000, Math.floor(budget / links.length)));
  const pages = await Promise.all(links.map(link => readPage(deps, link.url, each)));
  return [results, ...links.map((link, i) => ({ heading: `${link.title} · ${link.url}`, text: pages[i].text }))];
}

async function runJob(deps: SubagentDeps, job: SubagentJob, budget: number): Promise<Section[]> {
  const answered = await searched(deps, job, budget);
  if (answered) return answered;
  const url = addressOf(job);
  const wanted = job.follow ?? 5;
  const read = (address: string) => readPage(deps, address, job.follow ? 8_000 : budget);
  let first = await read(url);
  let found = first.ok ? resultLinks(pageBody(first.text), wanted) : [];
  for (const other of otherAddresses(job)) {
    if (found.length || deps.signal.aborted) break;
    const next = await read(other);
    const links = next.ok ? resultLinks(pageBody(next.text), wanted) : [];
    if (links.length) [first, found] = [next, links];
  }
  if (!job.follow) return [{ heading: job.url ? url : `search: ${job.query}`, text: first.text }];
  const links = found;
  if (!links.length && job.url) return [{ heading: `${url} (no links to follow)`, text: first.text }];
  if (!links.length) {
    // Nothing to follow (a blocked or unusual results page): the search page itself goes back, and the agent decides.
    return [{ heading: `search: ${job.query} (no result links could be taken)`, text: first.text }];
  }
  const each = Math.max(2_500, Math.min(12_000, Math.floor(budget / links.length)));
  const pages = await Promise.all(links.map(link => readPage(deps, link.url, each)));
  return links.map((link, i) => ({ heading: `${link.title} · ${link.url}`, text: pages[i].text }));
}

/** Runs the jobs at the same time and returns one text for the main agent. The main agent's own tab is left as it was. */
export async function runSubagents(
  deps: SubagentDeps,
  jobs: SubagentJob[],
  problems: string[] = [],
): Promise<{ text: string; isError: boolean }> {
  const directGate = createGate(DIRECT_CONCURRENCY);
  const direct = deps.direct;
  const told = deps.progress;
  let pagesDone = 0;
  const ending: Array<Promise<unknown>> = [];
  deps = {
    ...deps,
    ending,
    hurry: createHurry(jobs.reduce((n, j) => n + (j.follow ?? 1), 0)),
    ...(told ? { progress: (line: string) => told(`${++pagesDone} pages read · ${line}`) } : {}),
    gate: deps.gate ?? createGate(READ_CONCURRENCY),
    searchGate: deps.searchGate ?? createGate(READ_CONCURRENCY),
    ...(direct ? { direct: (url: string, sig: AbortSignal) => directGate(() => direct(url, sig)) } : {}),
  };
  const before = await deps.layer.tabs().catch(() => null);
  const pagesWanted = jobs.reduce((n, j) => n + (j.follow ?? 1), 0);
  const budget = Math.max(2_500, Math.min(12_000, Math.floor(TOTAL_CHARS / Math.max(1, pagesWanted))));
  const groups = await Promise.all(jobs.map(job => runJob(deps, job, budget)));
  // The tabs of pages already read by the network close by themselves; one that hangs is closed below.
  await Promise.race([Promise.allSettled(ending), new Promise(done => setTimeout(done, 1_500))]);
  // A page that failed to load can leave its tab open without telling us its id: close every tab the helpers left behind.
  if (before) {
    const known = new Set(before.tabs.map(t => t.tabId));
    const left = await deps.layer.tabs().catch(() => null);
    for (const tab of left?.tabs ?? []) {
      if (!known.has(tab.tabId)) await deps.layer.call('tabs', { action: 'close', tabId: tab.tabId }).catch(() => undefined);
    }
  }
  const back = before?.activeTabId;
  if (back !== null && back !== undefined) {
    const now = await deps.layer.tabs().catch(() => null);
    if (now && now.activeTabId !== back && now.tabs.some(t => t.tabId === back)) {
      await deps.layer.call('tabs', { action: 'select', tabId: back }).catch(() => undefined);
    }
  }
  const sections = groups.flat().map((s, i) => `## Page ${i + 1} · ${s.heading}\n${clip(s.text, budget + 1_800)}`);
  const notes = problems.length ? `\nNote: ${problems.join('; ')}.` : '';
  const footer = '\nThese are the pages as they were just read. Answer from them. Open a page yourself only if a fact you need is missing.';
  return { text: `${sections.join('\n\n')}${notes}${footer}`, isError: false };
}
