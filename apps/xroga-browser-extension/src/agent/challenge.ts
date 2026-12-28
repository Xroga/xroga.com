// Bot challenges and refusals, recognised from what a tool already returned (page title and text), so the agent is told once, at the
// moment it happens, what to do instead of retrying a page that will never open for it.
//
// The three kinds follow the classification in anomalyco/browse (MIT, github.com/anomalyco/browse, cli/src/execute/challenge-detection.ts):
//   wait   - an interstitial the browser clears by itself ("Just a moment..."): wait a little and read again, once.
//   person - a challenge only a person should answer (a captcha, "press and hold"): never touched by the agent; the person is asked.
//   block  - the site refused the visit outright: retrying does not help; use another source.
// This is a text-based reimplementation for this extension's tools (which return text, not a DOM probe); no code was copied.

export type ChallengeKind = 'wait' | 'person' | 'block';

export interface Challenge {
  vendor: string;
  kind: ChallengeKind;
  /** What matched, for the note and the logs. */
  signal: string;
}

/** Long pages are articles that may merely talk about captchas; challenge pages are short. */
const SHORT_PAGE = 4_000;

interface Rule {
  vendor: string;
  kind: ChallengeKind;
  title?: RegExp;
  text?: RegExp;
  /** The text rules only count on a short page. */
  short?: boolean;
}

const RULES: Rule[] = [
  { vendor: 'Cloudflare', kind: 'block', text: /sorry, you have been blocked/, short: true },
  { vendor: 'Cloudflare', kind: 'person', text: /verify you are human by completing|click to verify|confirm you are human/, short: true },
  { vendor: 'Cloudflare', kind: 'wait', title: /^just a moment\b|^attention required! \| cloudflare|^checking your browser|^un instant|^einen moment/ },
  { vendor: 'Cloudflare', kind: 'wait', text: /checking if the site connection is secure|performing security verification/, short: true },
  { vendor: 'Google', kind: 'person', text: /our systems have detected unusual traffic from your computer network|this page checks to see if it'?s really you sending the requests/, short: true },
  { vendor: 'reCAPTCHA', kind: 'person', text: /i'?m not a robot|select all (?:images|squares) with/, short: true },
  { vendor: 'hCaptcha', kind: 'person', text: /hcaptcha|please complete the security check to access/, short: true },
  { vendor: 'DuckDuckGo', kind: 'person', text: /bots use duckduckgo too|select all squares containing a duck/, short: true },
  { vendor: 'PerimeterX', kind: 'person', text: /press (?:&|and) hold|px-captcha|before we continue\.\.\./, short: true },
  { vendor: 'DataDome', kind: 'person', text: /datadome|please enable js and disable any ad blocker/, short: true },
  { vendor: 'Imperva', kind: 'block', text: /incapsula incident id|request unsuccessful\. incapsula/, short: true },
  { vendor: 'Akamai', kind: 'block', text: /access denied[\s\S]{0,200}(?:reference #|errors\.edgesuite\.net)|you don'?t have permission to access[\s\S]{0,120}on this server/, short: true },
  { vendor: 'AWS WAF', kind: 'person', text: /verify that you'?re not a robot|aws waf/, short: true },
  // The main document's own status, from the navigate line (browser-control navigate.ts): the codes crawlers treat as a block (Crawlee's blockedStatusCodes: 401, 403, 429).
  { vendor: 'the site (HTTP status)', kind: 'block', text: /· http (?:401|403|429) \(/ },
  { vendor: 'Imperva', kind: 'block', text: /request unsuccessful\. incapsula incident id/, short: true },
  { vendor: 'the site', kind: 'block', text: /you(?:'|’)?(?:ve| have) been blocked by|your (?:ip(?: address)?|request|access|network) has been blocked/, short: true },
  { vendor: 'a bot check', kind: 'person', text: /verify you are (?:a )?human|are you a robot|complete the captcha|prove you'?re not a robot/, short: true },
];

export function detectChallenge(page: { title?: string; text?: string }): Challenge | null {
  const title = (page.title ?? '').trim().toLowerCase();
  const text = (page.text ?? '').toLowerCase();
  const short = text.length <= SHORT_PAGE;
  // The navigate line names a bot check recognised by the page's code (browser-control navigate.ts CHALLENGE_PROBE): "· bot check by page code (Cloudflare, person)".
  const byCode = /· bot check by page code \(([^,)]+), (person|block|wait)\)/.exec(text);
  if (byCode) return { vendor: byCode[1]!.replace(/^./, c => c.toUpperCase()), kind: byCode[2] as ChallengeKind, signal: 'page code' };
  for (const rule of RULES) {
    if (rule.title && rule.title.test(title)) return { vendor: rule.vendor, kind: rule.kind, signal: `title: ${title.slice(0, 40)}` };
    if (rule.text && (!rule.short || short)) {
      const hit = rule.text.exec(text);
      if (hit) return { vendor: rule.vendor, kind: rule.kind, signal: `text: ${hit[0].slice(0, 40)}` };
    }
  }
  return null;
}

/**
 * Sites that asked for a person or refused the visit during a run, one entry per site. They are told to the person at the end, so one blocked site does not stop the
 * others: the agent carries on with the work that does not need it, and the person unlocks (or skips) the listed sites afterwards. Nothing here solves or bypasses a check.
 */
export class BlockedQueue {
  readonly #sites = new Map<string, { vendor: string; kind: ChallengeKind; url: string }>();
  /** Sites that asked for a person or limited the visits: never a matter of country (site_location refuses them). */
  readonly #checks = new Set<string>();

  /** True the first time a site is added (the agent is told the queue grew), false for one already listed or a clearing interstitial. */
  add(url: string | undefined, challenge: Challenge): boolean {
    if (challenge.kind === 'wait' || !url) return false;
    let host = '';
    try {
      host = new URL(url).hostname.replace(/^www\./, '');
    } catch {
      return false;
    }
    if (host && (challenge.kind === 'person' || /http 429/.test(challenge.signal))) this.#checks.add(host);
    if (!host || this.#sites.has(host)) return false;
    this.#sites.set(host, { vendor: challenge.vendor, kind: challenge.kind, url: `${new URL(url).origin}${new URL(url).pathname}` });
    return true;
  }

  /** Whether the site, or a part of it, asked for a person or limited the visits in this run. */
  isCheck(site: string): boolean {
    return [...this.#checks].some(h => h === site || h.endsWith(`.${site}`));
  }

  get size(): number {
    return this.#sites.size;
  }

  /** The lines for the end of the run's summary. */
  lines(): string[] {
    return [...this.#sites].map(([host, s]) => `- ${host}: ${s.kind === 'person' ? `${s.vendor} wants a person to pass its check; open ${s.url} yourself, pass it, then ask me to continue with this site` : `${s.vendor} refused the visit; another source was needed`}`);
  }
}

/** The sentence the agent is given with the result that showed the challenge. */
export function challengeNote(challenge: Challenge): string {
  const what = `${challenge.vendor} ${challenge.kind === 'block' ? 'refused this visit' : 'is checking whether a person is here'} (${challenge.signal})`;
  if (challenge.kind === 'wait') {
    return `NOTE: this page is an interstitial: ${what}. It normally clears by itself. Wait a few seconds and read the page once more; if it is still there, treat it as a block.`;
  }
  if (challenge.kind === 'person') {
    return `NOTE: this page needs a person: ${what}. Do not try to solve, bypass or repeat it. The person has been told in a notification and can pass the check in this tab whenever they are free; leave the tab open and as it is. Carry on at once with other sources and other work. When the rest is done, read this tab once more: if the check is gone the person passed it, so continue on the site; if it is still there, pick up the next source, and only when nothing else is left use ask_user (kind takeover) for this site. Prefer sources with no bot check (business directories, official sites, registers) when a site keeps asking.`;
  }
  return `NOTE: this site blocked the visit: ${what}. Retrying will not help. Use a different source and tell the user which site refused.`;
}
