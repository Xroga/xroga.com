// `navigate` and the navigating actions of `tabs`. Layer 1 of the policy runs here, before any command is sent; layers
// 3 and 4 run in the tab's NavigationGuard.
import { hostPacer, siteOf } from '../host-pacer';
import { LayerError } from '../../protocol/errors';
import type { NavigateArgs, Observe, TabsArgs } from '../../protocol/schemas';
import type { TabsData } from '../../protocol/results';
import type { ToolContext, ToolOutcome } from '../controller';
import { toProtocolError } from '../controller';
import type { CdpPort, TabAttachment } from '../ports';
import type { PolicyEvent } from '../navigation-guard';
import { SAFE_URL } from '../navigation-guard';
import { allows } from '../url-policy';
import { snapshot } from './observe';
import { sessionTabs } from './tabs';
import { quote } from '../text';

/** DOMContentLoaded plus a network idle or almost idle, or a short while after `load`, capped at 5 s. */
const NAVIGATION_BUDGET_MS = 5_000;
/** A page whose `load` has fired has its document and images; one that keeps requesting after that (ads, live tickers) is usable. */
const AFTER_LOAD_MS = 1_500;
/** A page that has shown nothing by then is reported; the caller may ask for longer with timeoutMs. It was 60 s, which one stuck server could take whole. */
const NAVIGATION_TIMEOUT_MS = 25_000;
/** From here on a page that already shows its content is used as it is, while the rest of it still loads. */
const SHOWN_AFTER_MS = 5_000;
const SHOWN_CHARS = 400;
/** Failures before any request reached a server, worth one more try after a short pause. */
const TRANSIENT_LOOKUP = /net::ERR_(?:NAME_NOT_RESOLVED|NETWORK_CHANGED|INTERNET_DISCONNECTED)/;
const TRANSIENT_RETRY_MS = 800;
/** Main-document statuses worth one more try of a plain page open: rate limited, bad gateway, unavailable, gateway timeout. */
const RETRY_STATUS = new Set([429, 502, 503, 504]);

/**
 * What a main-document status means for the task. A page that finished loading is not a page that succeeded: a 404 page loads as well as any. Only the status of the page itself
 * counts here; an image or an API call that failed on a page that loaded is a different thing and is not judged by this.
 */
export function classifyDocumentStatus(status: number | undefined): string | undefined {
  if (status === undefined || status < 400) return undefined;
  if (status === 401 || status === 403) return 'access restriction: the site refused this visit. Do not repeat it; use another source or hand it to the person.';
  if (status === 404 || status === 410) return 'resource unavailable: the page does not exist at this address. Do not retry it or invent another address; find the real link from the site or a search.';
  if (status === 429) return 'capacity limit: the site is rate limiting. Wait, then try once more; if it stays, use another source.';
  if (status >= 500) return 'server failure: the site failed on its side. One retry later is reasonable; then use another source.';
  return 'the site answered with an error status.';
}

/**
 * Bot-check pages recognised by their page code, not their words: the signatures crawlers keep for this (Crawlee's blocked-page selectors for Cloudflare, AWS WAF and Incapsula, plus the
 * common challenge widgets). Run inside the page, read only. A challenge widget embedded in an ordinary form does not make the page a bot check, so the widget rules count only on a short page.
 */
export const CHALLENGE_PROBE = `(() => {
  // Only lookups by id and by tag: a selector over a big page costs tens of milliseconds, these cost nothing. Page length is read only after a widget matched (it forces a layout).
  const byId = id => !!document.getElementById(id);
  const frames = [...document.getElementsByTagName('iframe')].map(f => f.getAttribute('src') || '');
  const frame = part => frames.some(src => src.includes(part));
  const scripts = [...document.head.getElementsByTagName('script')].map(s => s.getAttribute('src') || '');
  const direct = id => { const e = document.getElementById(id); return !!e && e.parentElement === document.body; };
  let shortPage;
  const short = () => (shortPage ??= (document.body ? document.body.textContent.length : 0) < 4000);
  if (direct('challenge-container') && scripts.some(src => src.includes('.awswaf.com/') && src.endsWith('/challenge.js'))) return 'AWS WAF|person';
  if (direct('captcha-container') && scripts.some(src => src.includes('.awswaf.com/') && src.endsWith('/captcha.js'))) return 'AWS WAF|person';
  if (byId('cf-challenge-running') || document.getElementsByClassName('cf-browser-verification').length) return 'Cloudflare|wait';
  if (frame('_Incapsula_Resource')) return 'Incapsula|block';
  if (frame('challenges.cloudflare.com') && short()) return 'Cloudflare|person';
  if (frame('captcha-delivery.com') && short()) return 'DataDome|person';
  if (byId('px-captcha') && short()) return 'PerimeterX|person';
  if ((frame('recaptcha/api2/anchor') || frame('recaptcha/enterprise/anchor')) && short()) return 'reCAPTCHA|person';
  if (frame('hcaptcha.com/captcha') && short()) return 'hCaptcha|person';
  return null;
})()`;

/** The main document's status and any bot check, read in one round trip into the page (two separate calls would each cost a turn of the debugger). */
async function pageFacts(cdp: CdpPort): Promise<{ status?: number; botCheck?: string }> {
  try {
    const out = await cdp.send<{ result?: { value?: unknown } }>(undefined, 'Runtime.evaluate', {
      expression: `JSON.stringify({ s: (() => { const e = performance.getEntriesByType('navigation')[0]; return e && typeof e.responseStatus === 'number' && e.responseStatus > 0 ? e.responseStatus : null; })(), b: ${CHALLENGE_PROBE} })`,
      returnByValue: true,
    });
    const value = out.result?.value;
    if (typeof value !== 'string') return {};
    const facts = JSON.parse(value) as { s: number | null; b: string | null };
    const [vendor, kind] = (facts.b ?? '').split('|');
    return { ...(typeof facts.s === 'number' ? { status: facts.s } : {}), ...(vendor && kind ? { botCheck: `${vendor}, ${kind}` } : {}) };
  } catch {
    return {};
  }
}

/**
 * An absolute address. A site written the way people say it ("example.com", "www.example.com/pricing") is read as https, so the
 * agent never has to ask the user to open a site for it.
 */
export function parseUrl(url: string): string {
  const text = url.trim();
  const candidate =
    !/^[a-z][a-z0-9+.-]*:/i.test(text) && /^[^\s/?#]+\.[a-z]{2,}(?::\d+)?(?:[/?#]\S*)?$/i.test(text) ? `https://${text}` : text;
  try {
    const parsed = new URL(candidate);
    // A public site written with http:// (many small-business sites are still linked that way) is opened over https, as Chrome's own
    // HTTPS-first mode does: more secure, and the navigation policy only accepts https. Local and numeric addresses, and any address
    // with a port, are left exactly as written so they are judged by the policy as before.
    const host = parsed.hostname;
    if (parsed.protocol === 'http:' && !parsed.port && host.includes('.') && !/^[\d.]+$/.test(host) && !host.includes(':') &&
      !/\.(?:local|localhost|internal|home\.arpa|test|invalid)$/i.test(host)) {
      parsed.protocol = 'https:';
    }
    return parsed.href;
  } catch {
    throw new LayerError('INVALID_ARGUMENT', `Not an absolute URL: ${quote(url)}`);
  }
}

/**
 * Chrome's own network error for a navigation that never loaded ("net::ERR_NAME_NOT_RESOLVED"), named for what it means. Not a
 * delivered action, and not worth repeating unchanged: the same address fails the same way until something outside the page changes.
 */
export function networkFailure(message: string): { code: string; message: string; hint: string } | undefined {
  const code = /net::(ERR_[A-Z0-9_]+)/.exec(message)?.[1];
  if (!code) return undefined;
  const causes: Record<string, string> = {
    ERR_NAME_NOT_RESOLVED: 'Chrome could not resolve the website name (DNS lookup failed)',
    ERR_INTERNET_DISCONNECTED: 'Chrome reports that this computer is offline',
    ERR_CONNECTION_REFUSED: 'the website refused the connection',
    ERR_CONNECTION_RESET: 'the connection was reset',
    ERR_CONNECTION_CLOSED: 'the connection was closed',
    ERR_CONNECTION_TIMED_OUT: 'the connection timed out',
    ERR_TIMED_OUT: 'the website did not answer in time',
    ERR_ADDRESS_UNREACHABLE: 'the address cannot be reached from this network',
    ERR_SSL_PROTOCOL_ERROR: 'the secure connection could not be set up',
    ERR_BLOCKED_BY_CLIENT: 'a browser extension or setting blocked the request',
    ERR_BLOCKED_BY_RESPONSE: 'the website blocked the request',
    ERR_TOO_MANY_REDIRECTS: 'the website redirects in a loop',
    ERR_ABORTED: 'the load was cancelled before it finished',
  };
  const cause = causes[code] ?? (code.startsWith('ERR_CERT_') ? 'the website certificate is not valid' : 'Chrome could not load the page');
  return {
    code,
    message: `The page did not load: ${cause} (net::${code}). No page content was read and nothing on the page changed.`,
    hint:
      code === 'ERR_ABORTED'
        ? 'Take a snapshot to see where the tab is, then continue.'
        : 'The address was already tried twice. Do not retry it and do not guess another address (a www or other spelling usually fails the same way). Tell the user the exact Chrome error and that the site could not be reached from this browser; the cause is outside the page, for example the computer’s DNS, a VPN or a blocker.',
  };
}

const NOT_ALLOWED_HINT =
  ' Do not ask the user to open it. Tell the user this address is not available to Xroga and continue with what you can do, or finish.';

/** Waits for Chrome's network idle lifecycle event of the main frame's next document, or the budget. */
function trackReadiness(cdp: CdpPort, mainFrameId: () => string, start: number) {
  let idle = false;
  let wake: (() => void) | null = null;
  let loaded: ReturnType<typeof setTimeout> | undefined;
  const ready = () => {
    idle = true;
    wake?.();
  };
  const off = cdp.on(
    'Page.lifecycleEvent',
    params => {
      const p = params as { frameId: string; name: string };
      if (p.frameId !== mainFrameId()) return;
      if (p.name === 'init') {
        idle = false;
        clearTimeout(loaded);
      }
      if (p.name === 'load') loaded = setTimeout(ready, AFTER_LOAD_MS);
      // Almost idle (two requests or fewer for 500 ms) counts too: many sites poll or stream for ever, so full silence never comes.
      if (p.name === 'networkIdle' || p.name === 'networkAlmostIdle') ready();
    },
    { sessionId: undefined },
  );
  return {
    async wait(): Promise<'network idle' | 'budget'> {
      const left = NAVIGATION_BUDGET_MS - (performance.now() - start);
      if (!idle && left > 0) await new Promise<void>(resolve => ((wake = resolve), setTimeout(resolve, left)));
      return idle ? 'network idle' : 'budget';
    },
    /** Removes the listener; called on every exit, a failed navigation included. */
    dispose: () => {
      clearTimeout(loaded);
      off();
    },
  };
}

function policyError(events: PolicyEvent[], currentUrl: string): LayerError {
  const lines = events.map(e => e.detail);
  if (events.some(e => e.layer === 3))
    lines.push(`The page stayed on ${quote(currentUrl)}. Nothing was sent to the blocked address.`);
  return new LayerError('URL_NOT_ALLOWED', lines.join(' '), {
    delivered: false,
    details: events,
  });
}

/** Whether the tab shows Chrome's own error page instead of the address. */
async function unreachable(attachment: TabAttachment): Promise<boolean> {
  const tree = await attachment.cdp.send<{ frameTree?: { frame?: { unreachableUrl?: string } } }>(undefined, 'Page.getFrameTree').catch(() => undefined);
  return !!tree?.frameTree?.frame?.unreachableUrl;
}

type FrameNow = { frameTree?: { frame?: { loaderId?: string; unreachableUrl?: string } } };
const frameNow = (attachment: TabAttachment) => attachment.cdp.send<FrameNow>(undefined, 'Page.getFrameTree').then(t => t?.frameTree?.frame, () => undefined);

/**
 * Waits for a navigation, or for its page to show its content: a document that keeps one slow script or stream open is readable long before it is finished, and a
 * person reads it then too. True when the page was taken while it still loaded.
 */
async function goOrShown(attachment: TabAttachment, go: () => Promise<void>): Promise<boolean> {
  const before = frameNow(attachment);
  let over = false;
  const going = go().finally(() => { over = true; });
  const shown = (async () => {
    await new Promise(done => setTimeout(done, SHOWN_AFTER_MS));
    const old = (await before)?.loaderId;
    while (!over) {
      const now = await frameNow(attachment);
      if (now?.loaderId && old && now.loaderId !== old && !now.unreachableUrl) {
        const text = attachment.cdp.send<{ result?: { value?: number } }>(undefined, 'Runtime.evaluate', { expression: 'document.body ? document.body.innerText.trim().length : 0', returnByValue: true });
        const chars = await Promise.race([text.then(v => v?.result?.value ?? 0, () => 0), new Promise<number>(done => setTimeout(() => done(0), 1_000))]);
        if (chars >= SHOWN_CHARS && !over) return true;
      }
      await new Promise(done => setTimeout(done, 700));
    }
    return going.then(() => false);
  })();
  shown.catch(() => undefined);
  going.catch(() => undefined);
  return Promise.race([going.then(() => false), shown]);
}

/** Runs a navigation, waits for readiness, and turns policy events into URL_NOT_ALLOWED. */
async function runNavigation(
  ctx: ToolContext,
  attachment: TabAttachment,
  go: () => Promise<void>,
  /** The address, for one last try through Chrome's own tab navigation when the debugger's navigation cannot resolve it. */
  browserUrl?: string,
): Promise<{ url: string; title: string; readiness: string; status?: number; botCheck?: string }> {
  const tab = ctx.tab();
  tab.guard?.drain();
  const start = performance.now();
  const readiness = trackReadiness(attachment.cdp, () => attachment.topology.mainFrameId(), start);
  tab.actionSeq++;
  let failure: unknown;
  let viaBrowser = false;
  let early = false;
  let browserAlsoFailed = false;
  try {
    // A lookup that fails once and works a moment later is common (a network that is waking up, a resolver that missed): the
    // address is tried a second time after a short pause. Only failures where no request reached any server are repeated.
    for (let attempt = 0; ; attempt++) {
      failure = undefined;
      try {
        early = await goOrShown(attachment, go);
      } catch (error) {
        failure = error;
      }
      const text = failure instanceof Error ? failure.message : String(failure ?? '');
      if (failure && attempt === 0 && TRANSIENT_LOOKUP.test(text)) {
        await new Promise(resolve => setTimeout(resolve, TRANSIENT_RETRY_MS));
        continue;
      }
      if (failure && attempt === 1 && browserUrl && TRANSIENT_LOOKUP.test(text) && ctx.controller.host.tabs.load) {
        // The same step the user takes in the address bar: Chrome loads the address itself, with no debugger command.
        try {
          await ctx.controller.host.tabs.load(tab.tabId, browserUrl, BLANK_RETRY_MS);
          // Chrome also reports "complete" for its own error page, so the page is asked whether it really came.
          if (await unreachable(attachment)) browserAlsoFailed = true;
          else {
            failure = undefined;
            viaBrowser = true;
          }
        } catch {
          browserAlsoFailed = true;
        }
      }
      break;
    }
    const ready = failure ? 'failed' : viaBrowser ? 'load' : early ? 'shown, still loading' : await readiness.wait();
    const events = tab.guard?.drain() ?? [];
    const current = await ctx.controller.host.tabs.get(tab.tabId);
    if (events.length) throw policyError(events, current?.url ?? '');
    if (failure) {
      const message = failure instanceof Error ? failure.message : String(failure);
      if (/timeout/i.test(message)) throw new LayerError('TIMEOUT', `${quote(message, 300)} The site did not show its page in time. Go on with another source, or read the tab again later if this one is needed.`, { delivered: 'unknown' });
      // The debugger detached or the tab left the session while it loaded: those errors say more.
      if (failure instanceof LayerError) throw failure;
      const network = networkFailure(message);
      if (network) {
        // Chrome refused before any page request was handled: nothing was loaded or changed, so this is a plain read that failed.
        throw new LayerError(
          'NAVIGATION_FAILED',
          browserAlsoFailed ? `${network.message} Chrome's own tab navigation failed the same way, so this is not specific to Xroga.` : network.message,
          { delivered: false, hint: network.hint },
        );
      }
      throw new LayerError('NAVIGATION_FAILED', `The navigation failed: ${quote(message, 300)}`, {
        delivered: 'unknown',
      });
    }
    return { url: current?.url ?? '', title: current?.title ?? '', readiness: ready, ...(await pageFacts(attachment.cdp)) };
  } finally {
    readiness.dispose();
  }
}

/**
 * Returns page state after an action when the request (or the session default) asks for it. The action has already
 * happened: if the page cannot be observed, the result keeps the receipt and reports the failure as `pageError`,
 * never as the call's error, which would say nothing was dispatched.
 */
export async function withPageState(
  ctx: ToolContext,
  observe: Observe | undefined,
  outcome: ToolOutcome,
): Promise<ToolOutcome> {
  const mode = observe ?? ctx.session.config.observeDefault;
  if (mode === 'none') return outcome;
  let snap: ToolOutcome;
  try {
    // A dialog the action opened blocks the renderer: a capture would only time out.
    const dialog = ctx.tab().pending.find(m => m.kind === 'dialog');
    if (dialog) {
      throw new LayerError('MODAL_PENDING', `A dialog is open: ${dialog.detail}. Use handle_dialog, then observe.`);
    }
    snap = await snapshot(ctx, {}, mode === 'diff' ? 'diff' : 'full');
  } catch (error) {
    return { ...outcome, pageError: toProtocolError(error, true) };
  }
  const notices = [...(outcome.notices ?? []), ...(snap.notices ?? [])];
  return {
    ...outcome,
    page: snap.page,
    pageText: snap.pageText,
    notices,
    lines: [...(outcome.lines ?? []), ...(snap.lines ?? [])],
  };
}

export async function navigate(ctx: ToolContext, args: NavigateArgs): Promise<ToolOutcome> {
  if (!!args.url === !!args.action)
    throw new LayerError('INVALID_ARGUMENT', 'navigate needs exactly one of url or action');
  const tab = ctx.tab();
  const allowed = ctx.controller.allowedFor(tab.tabId);
  const timeout = args.timeoutMs ?? NAVIGATION_TIMEOUT_MS;
  let target: string;
  // Layer 1: the destination is checked before any command is sent.
  if (args.url) {
    target = parseUrl(args.url);
    if (!allowed(target)) throw new LayerError('URL_NOT_ALLOWED', `${quote(target)} is not allowed. Nothing was sent.${NOT_ALLOWED_HINT}`);
  }
  let attachment: TabAttachment;
  try {
    attachment = await ctx.attach();
  } catch (error) {
    if (!args.url || !(error instanceof LayerError) || error.code !== 'PAGE_NOT_SUPPORTED') throw error;
    return navigateFromRestricted(ctx, args, target!, allowed, timeout);
  }
  if (args.action === 'back' || args.action === 'forward') {
    const history = await attachment.cdp.send<{ currentIndex: number; entries: Array<{ url: string }> }>(
      undefined,
      'Page.getNavigationHistory',
    );
    const entry = history.entries[history.currentIndex + (args.action === 'back' ? -1 : 1)];
    if (!entry) throw new LayerError('INVALID_ARGUMENT', `There is no page to go ${args.action} to`);
    target = entry.url;
    if (!allowed(target)) throw new LayerError('URL_NOT_ALLOWED', `${quote(target)} is not allowed. Nothing was sent.${NOT_ALLOWED_HINT}`);
  } else if (args.action === 'reload') {
    target = (await ctx.controller.host.tabs.get(tab.tabId))?.url ?? '';
    if (!allowed(target)) throw new LayerError('URL_NOT_ALLOWED', `${quote(target)} is not allowed. Nothing was sent.${NOT_ALLOWED_HINT}`);
  }
  const page = attachment.page;
  const attempt = () =>
    runNavigation(ctx, attachment, () =>
      args.url
        ? page.goto(target, timeout)
        : args.action === 'back'
          ? page.goBack(timeout)
          : args.action === 'forward'
            ? page.goForward(timeout)
            : page.reload(timeout),
      args.url ? parseUrl(args.url) : undefined,
    );
  // Opens on one site start a little apart (more apart once it has pushed back); other sites are never delayed.
  let host = '';
  if (args.url) { try { host = siteOf(new URL(args.url).hostname); } catch { host = ''; } }
  if (host) { const wait = hostPacer.reserve(host); if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait)); }
  let result = await attempt();
  // Opening an address is a read, so it is safe to repeat (p-retry's rule: retry only what cannot change anything). One more try after a short, jittered pause when the site says it is
  // overloaded or rate limiting; a second failure is reported as it is, never looped. A write is never repeated here.
  if (args.url && result.status !== undefined && RETRY_STATUS.has(result.status)) {
    await new Promise(resolve => setTimeout(resolve, (result.status === 429 ? 2_500 : 1_200) + Math.random() * 800));
    result = await attempt();
  }
  if (host) {
    if ((result.status !== undefined && (result.status === 429 || RETRY_STATUS.has(result.status))) || result.botCheck) hostPacer.penalize(host);
    else if (result.status === undefined || result.status < 400) hostPacer.reward(host);
  }
  // A consent banner that offers a way to refuse is refused (never accepted: the private choice is the default), so it does not cover the page the agent reads next.
  let declined: string | null = null;
  if (args.url) {
    try {
      const probe = ctx.tab().probe;
      const main = (await attachment.topology.frames())[0];
      if (probe && main) declined = await Promise.race([probe.callGlobal<string | null>(main, 'rejectConsent'), new Promise<null>(r => setTimeout(() => r(null), 900))]);
    } catch {
      /* a banner step never fails a navigation */
    }
  }
  return withPageState(ctx, args.observe, {
    data: { url: result.url, title: result.title, readiness: result.readiness, ...(result.status !== undefined ? { httpStatus: result.status } : {}), ...(result.botCheck ? { botCheck: result.botCheck } : {}), ...(declined ? { consentDeclined: declined } : {}) },
    page: { tabId: tab.tabId, url: result.url, title: result.title, rev: tab.rev, changed: 'none' },
    lines: [`navigate · tab ${tab.tabId} · ${args.url ? 'url' : args.action} · ${result.readiness}${result.status !== undefined && result.status >= 400 ? ` · HTTP ${result.status} (${classifyDocumentStatus(result.status)})` : ''}${result.botCheck ? ` · bot check by page code (${result.botCheck})` : ''}${declined ? ` · cookie banner refused ("${declined}")` : ''}`],
    pageText: `${result.title || '(untitled)'} · ${result.url}`,
  });
}

/**
 * `navigate` with a URL from a page the debugger cannot attach to (chrome://, the Web Store): the URL is loaded
 * through chrome.tabs, and the tab is attached once it has loaded. Layer 1 has checked the URL; layer 3 cannot pause
 * the first request or its redirects, since no debugger is attached yet, so the address the tab ends on is checked
 * after the load, as layer 4 does (a known gap).
 */
async function navigateFromRestricted(
  ctx: ToolContext,
  args: NavigateArgs,
  target: string,
  allowed: (url: string) => boolean,
  timeout: number,
): Promise<ToolOutcome> {
  const tab = ctx.tab();
  const tabs = ctx.controller.host.tabs;
  if (!tabs.load) throw new LayerError('PAGE_NOT_SUPPORTED', `Tab ${tab.tabId} shows a page that cannot be controlled`);
  tab.actionSeq++;
  await tabs.load(tab.tabId, target, timeout);
  let attachment: TabAttachment;
  try {
    attachment = await ctx.attach();
  } catch (error) {
    if (!(error instanceof LayerError) || error.code !== 'PAGE_NOT_SUPPORTED') throw error;
    const now = await tabs.get(tab.tabId);
    throw new LayerError('NAVIGATION_FAILED', `The tab loaded ${quote(now?.url ?? '')}, which cannot be controlled`, {
      delivered: true,
    });
  }
  const current = await tabs.get(tab.tabId);
  const url = current?.url ?? '';
  if (!allowed(url)) {
    await attachment.cdp.send(undefined, 'Page.navigate', { url: SAFE_URL }).catch(() => undefined);
    throw new LayerError(
      'URL_NOT_ALLOWED',
      `${quote(url)} was loaded although it is not allowed; the tab was sent to ${SAFE_URL}. The tab was loaded from a page the debugger cannot attach to, so its requests were not checked before they were sent.`,
      { delivered: true },
    );
  }
  return withPageState(ctx, args.observe, {
    data: { url, title: current?.title ?? '', readiness: 'load' },
    page: { tabId: tab.tabId, url, title: current?.title ?? '', rev: tab.rev, changed: 'none' },
    lines: [`navigate · tab ${tab.tabId} · url · load (through chrome.tabs)`],
    pageText: `${current?.title || '(untitled)'} · ${url}`,
  });
}

/** How long Chrome's own load of a page gets after the first way left the tab blank. */
const BLANK_RETRY_MS = 15_000;

/** How long one page that is read stays the one in front before the next may take its place. */
const READER_TURN_MS = 2_500;
let lastReader = 0;
function readerTurn(): boolean {
  if (Date.now() - lastReader < READER_TURN_MS) return false;
  lastReader = Date.now();
  return true;
}

/** `tabs open`: the tab starts blank and is attached before its first request, so layer 3 covers it from the start. */
export async function openTab(ctx: ToolContext, args: TabsArgs): Promise<ToolOutcome<TabsData & { opened: number }>> {
  const url = args.url ? parseUrl(args.url) : SAFE_URL;
  // Layer 1: the new tab belongs to this session only, so its policy decides.
  if (!allows(ctx.session.urlPolicy, url)) {
    throw new LayerError('URL_NOT_ALLOWED', `${quote(url)} is not allowed. No tab was opened.${NOT_ALLOWED_HINT}`);
  }
  // In the background unless the host shows it, next to the tab the session works in.
  // Pages read many at a time take turns at the front, so the person sees the work go by in their own Chrome instead of hearing about it (founder, 2026-12-26);
  // the others open beside it, since all of them in front would flip the view many times a second. Only while the person is on this conversation's tabs
  // (shouldReveal): someone working in another tab, window or app is never pulled away.
  const tab = await ctx.controller.host.tabs.open(SAFE_URL, {
    active: args.reader && !readerTurn() ? false : await ctx.session.shouldReveal(null),
    openerTabId: ctx.session.activeTabId ?? undefined,
  });
  ctx.session.shareTab(tab.tabId, 'opened');
  if (args.reader) ctx.controller.tabState(tab.tabId).reader = true;
  const { tabs } = ctx.controller.host;
  const child: ToolContext = {
    ...ctx,
    tabId: tab.tabId,
    tab: () => ctx.controller.tabState(tab.tabId),
    attach: () => ctx.controller.attach(tab.tabId),
  };
  let attachment: TabAttachment | undefined;
  try {
    attachment = await child.attach();
    const { page } = attachment;
    if (url !== SAFE_URL) await runNavigation(child, attachment, () => page.goto(url, NAVIGATION_TIMEOUT_MS), url);
  } catch (error) {
    // The tab was opened blank for this page. When the page never came, Chrome opens the address itself, as when the person types it; a tab still
    // blank after that is closed, so a failed page never leaves an empty tab behind.
    const blank = async () => {
      const now = await tabs.get(tab.tabId).catch(() => undefined);
      return !now?.url || now.url === SAFE_URL || (!!attachment && (await unreachable(attachment)));
    };
    const refused = error instanceof LayerError && error.code === 'URL_NOT_ALLOWED';
    if (await blank()) {
      if (!refused && tabs.load && !(error instanceof LayerError && error.code === 'NAVIGATION_FAILED')) await tabs.load(tab.tabId, url, BLANK_RETRY_MS).catch(() => undefined);
      // The debugger may not have watched that load, so where it ended is judged here.
      const landed = (await tabs.get(tab.tabId).catch(() => undefined))?.url ?? '';
      if ((await blank()) || !allows(ctx.session.urlPolicy, landed)) {
        await tabs.close(tab.tabId).catch(() => undefined);
        await ctx.session.unshareTab(tab.tabId).catch(() => undefined);
        throw error;
      }
    } else throw error;
  }
  const data = { ...(await sessionTabs(ctx)), opened: tab.tabId };
  return { data, lines: [`tabs open · tab ${tab.tabId} · ${quote(url)}`] };
}

export async function closeTab(ctx: ToolContext, args: TabsArgs): Promise<ToolOutcome<TabsData>> {
  const tabId = args.tabId ?? ctx.session.activeTabId;
  if (tabId === null || tabId === undefined || !ctx.session.hasTab(tabId)) {
    throw new LayerError('TAB_NOT_IN_SESSION', `Tab ${tabId} is not in the session`);
  }
  await ctx.controller.host.tabs.close(tabId);
  // Released, not only forgotten: a tab that stays open (its page asked "Leave site?" and the user stayed) must not
  // keep the debugger when no session holds it.
  await ctx.session.unshareTab(tabId);
  const data = await sessionTabs(ctx);
  return { data, lines: [`tabs close · tab ${tabId}`] };
}
