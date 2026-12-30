// Buyer intent for many found posts at once. One separate model call per batch, with no tools, reads each post against what the person sells and says
// whether its author wants to buy that (and how strongly), is selling it, is hiring staff, or is something else. The finding tool then shows buyers first and
// says how many of each kind were set aside, so a hunt that reads 800 posts sees why each was kept or dropped.
// The idea of scoring posts in batches with a 0-100 intent and a reason is Mochiscout's (zernonia/mochiscout, AGPL-3.0, ideas only); the kinds, prompt and
// code are Xroga's own.
import { streamTurn } from '@src/llm';
import type { ModelMessage } from '@src/llm';
import { learnFrom, sideCallLimit, turnEffort } from './run';
import type { ResolvedModel } from './run';

export const INTENT_KINDS = [
  'asks_for_service', // "I need someone to build my website"
  'asks_recommendation', // "Can anyone recommend a Google Ads agency?"
  'asks_quote', // "How much would it cost to build this?"
  'replacing_vendor', // "Our agency isn't delivering"
  'urgent_problem', // "Our checkout is broken, need help now"
  'outsourcing', // a business that needs extra capacity, a contract, its own request for proposals
  'public_tender', // a public body's formal tender, with its own bidding procedure
  'marketplace_project', // a project on a freelance marketplace, where the buyer is reached only through the site; built-in sources that hold only these set it themselves
  'hiring_staff', // a company hiring an employee for the skill
  'business_change', // opening, launching, expanding, funding
  'seller', // offers the same service or promotes their own product
  'closed', // already found someone, filled, expired
  'suspicious', // upfront fees, credentials, mass e-mail collection, impersonation: held for review, never offered as a client
  'other_place', // a real buyer, but outside the places the person wants
  'unrelated',
] as const;
export type IntentKind = (typeof INTENT_KINDS)[number];

export interface Judged {
  intent: number;
  kind: IntentKind;
  reason: string;
  /** The author's own website, when their post names it as theirs. */
  site?: string;
}

export interface PostForJudge {
  source: string;
  title: string;
  text: string;
  posted?: string;
}

export const BATCH = 25;
const POST_CHARS = 700;

export function intentSystem(offer: string): string {
  return `You sort public posts for a person who sells: ${offer.slice(0, 800)}

For each post decide what its author wants, from the author's own words, in any language. Judge the need, not the wording: a post describing a problem this work solves counts even when it never names the service. In a thread, judge the post's own author, not the people who replied.
- asks_for_service: wants someone to do this kind of work for them now.
- asks_recommendation: asks who or which provider to use for it.
- asks_quote: asks what it would cost or for proposals.
- replacing_vendor: unhappy with their current provider of it.
- urgent_problem: has a broken or failing thing this work fixes, in their own business or project, and would plausibly have someone fix it. A learner's or developer's how-to question about their own code, and a report written by a bot, is unrelated.
- outsourcing: a business needing outside capacity, a contract, or its own request for proposals for it.
- public_tender: a council, government or other public body's formal tender for it.
- marketplace_project: a project or gig listed on a freelance marketplace or bidding site, where providers answer through that site (judge by its source and form, whatever it asks for).
- hiring_staff: a company hiring an employee with this skill (a sign of need, not a request for a provider).
- business_change: opening, launching, expanding or funded, so it may need this soon.
- seller: offers this service or promotes their own product, a freelancer looking for work, an agency advertising.
- closed: already hired someone, filled, expired or removed.
- suspicious: asks providers to pay a fee to apply, asks for passwords or account access, collects many providers' e-mails in public, poses as a known company, or copies another brief with different contacts. A solo person or a new account without a website is not suspicious by that alone.
- other_place: a buyer, but the person names where buyers must be and the author's words show they are somewhere else. When the post does not say where they are, judge it as if it fits.
- unrelated: anything else, a feed or bot that passes on other people's requests without naming the client, and any post about a different kind of work than the person sells, whatever its form (a tender, a hire, a request).
intent is 0-100: how strongly the author wants to buy what the person sells right now (asks_for_service with a clear fit 80-100; asks_recommendation, asks_quote, replacing_vendor, urgent_problem, outsourcing, marketplace_project 60-95 by fit; hiring_staff 30-60; business_change 20-50; seller, closed, suspicious, other_place, unrelated 0-15).
Reply with one line per post and nothing else: number|intent|kind|reason (reason under 15 words). When the author names a website as their own, add |site=its address, copied exactly from the post; never a site they only mention, admire or complain about.`;
}

export function intentPrompt(posts: PostForJudge[]): string {
  return posts
    .map((p, i) => `<post n="${i + 1}" source="${p.source}"${p.posted ? ` posted="${p.posted}"` : ''}>\n${p.title}\n${p.text.slice(0, POST_CHARS)}\n</post>`)
    .join('\n');
}

/** A score for a kind when the reply leaves the number out. */
const KIND_INTENT: Record<IntentKind, number> = {
  asks_for_service: 85, asks_recommendation: 75, asks_quote: 75, replacing_vendor: 70, urgent_problem: 75, outsourcing: 70, public_tender: 65, marketplace_project: 60,
  hiring_staff: 45, business_change: 35, seller: 5, closed: 5, suspicious: 5, other_place: 5, unrelated: 5,
};

/**
 * Reads the reply's lines in whatever order the fields come ("3|seller|5|…", "3|92|asks_for_service|…", "3. asks_quote | …"): the post number first,
 * a known kind anywhere, a 0-100 number if given (else the kind's usual score), and the longest other field as the reason. A post without a readable line
 * is left unjudged (null), never guessed.
 */
export function parseJudged(reply: string, count: number): Array<Judged | null> {
  const out: Array<Judged | null> = new Array(count).fill(null);
  const lines: Array<{ n: number; judged: Judged }> = [];
  for (const raw of reply.split(/\r?\n/)) {
    const line = raw.replace(/^[\s*#>-]+/, '');
    const m = /^(\d{1,4})\s*[|.):]\s*(.*)$/.exec(line);
    if (!m) continue;
    const all = m[2]!.split('|').map(f => f.trim()).filter(Boolean);
    const site = all.map(f => /^site\s*=\s*(\S+\.\S+)$/i.exec(f)?.[1]).find(Boolean);
    const fields = all.filter(f => !/^site\s*=/i.test(f));
    const kind = fields.map(f => f.toLowerCase().replace(/[\s-]+/g, '_')).find((f): f is IntentKind => (INTENT_KINDS as readonly string[]).includes(f));
    if (!kind) continue;
    const num = fields.find(f => /^\d{1,3}$/.test(f));
    const reason = fields.filter(f => f !== num && f.toLowerCase().replace(/[\s-]+/g, '_') !== kind).sort((a, b) => b.length - a.length)[0] ?? '';
    lines.push({ n: Number(m[1]), judged: { intent: num === undefined ? KIND_INTENT[kind] : Math.max(0, Math.min(100, Number(num))), kind, reason: reason.slice(0, 160), ...(site ? { site } : {}) } });
  }
  if (!lines.length) return out;
  // The model does not always count from 1: a reply may start at 0, or go on from an earlier batch (50, 51, ...). Measured live, 2026-12-24: a quarter of the
  // posts came back unjudged that way. The numbers are shifted so the lowest is 1 when they cannot be this batch's own (a 0, or past the end).
  const low = Math.min(...lines.map(l => l.n));
  const high = Math.max(...lines.map(l => l.n));
  const shift = low === 0 || high > count ? low - 1 : 0;
  for (const { n, judged } of lines) {
    const i = n - shift - 1;
    if (i >= 0 && i < count && !out[i]) out[i] = judged;
  }
  return out;
}

/**
 * Judging calls in flight across the whole extension. Each source's posts are judged as soon as it answers, and several searches can run together, so
 * without a shared number one search could start a hundred calls at once. Calls past it wait for a free place; nothing is dropped.
 */
const IN_FLIGHT = 24;
let flying = 0;
const waiting: Array<() => void> = [];
async function place(): Promise<() => void> {
  if (flying >= IN_FLIGHT) await new Promise<void>(resolve => waiting.push(resolve));
  flying++;
  return () => {
    flying--;
    waiting.shift()?.();
  };
}

/** Every batch, through the shared places; a batch that fails or leaves posts unread is asked once more for just those posts. */
/** Recent judging times, for when a request counts as slow. */
const recent: number[] = [];
/**
 * When a batch is asked again: twice the usual time of the last ones, and never before 10 s. One search waits for its slowest batch, and a few batches take
 * many times the usual (live, 2026-12-24: 94 batches, half answered within 8 s, one of 2 posts took 49 s and one of 25 took 54 s, same model and size).
 */
function hedgeAfter(): number {
  if (recent.length < 4) return 12_000;
  const sorted = [...recent].sort((a, b) => a - b);
  return Math.max(10_000, 2 * sorted[Math.floor(sorted.length / 2)]!);
}

/** Posts per call for a model that answers one request at a time: each call costs seconds however few posts it holds, so it carries more. */
export const SERIAL_BATCH = 50;
/** A backstop for a call in that line that never answers. It counts the wait behind other requests too, so it is long: the request itself is limited once it
 * is sent (xroga/model), and a new message from the person ends the search at once. */
const SERIAL_LIMIT_MS = 8 * 60_000;

async function askOnce(model: ResolvedModel, offer: string, batch: PostForJudge[], stop: AbortSignal): Promise<Array<Judged | null> | null> {
  if (stop.aborted) return null;
  const reply = await streamTurn({
    chat: model.chat,
    system: intentSystem(offer),
    messages: [{ role: 'user', content: [{ type: 'text', text: intentPrompt(batch) }] } as ModelMessage],
    maxOutputTokens: sideCallLimit(model, 40 * batch.length + 200),
    ...turnEffort(model, 'none'),
    signal: stop,
  });
  if (stop.aborted) return null;
  learnFrom(model, reply);
  return reply.error ? null : parseJudged(reply.text, batch.length);
}

interface Queued {
  post: PostForJudge;
  signal?: AbortSignal;
  tries: number;
  done: (verdict: Judged | null) => void;
}
interface Line {
  items: Queued[];
  busy: boolean;
}
const lines = new WeakMap<object, Map<string, Line>>();

/** One call at a time; whatever arrived while it was out goes together in the next. Posts of a stopped search are dropped, never sent. */
async function drain(model: ResolvedModel, offer: string, line: Line, size: number): Promise<void> {
  if (line.busy) return;
  line.busy = true;
  try {
    // Posts handed over in the same moment go in one call.
    await Promise.resolve();
    while (line.items.length) {
      const batch: Queued[] = [];
      while (line.items.length && batch.length < size) {
        const next = line.items.shift()!;
        if (!next.signal?.aborted) batch.push(next);
      }
      if (!batch.length) continue;
      const stop = new AbortController();
      const signals = [...new Set(batch.map(b => b.signal))];
      // The call is dropped only when every search waiting on it was stopped.
      const check = (): void => { if (signals.every(s => s?.aborted)) stop.abort(); };
      for (const s of signals) s?.addEventListener('abort', check);
      const limit = setTimeout(() => stop.abort(), SERIAL_LIMIT_MS);
      const gaveUp = new Promise<null>(resolve => stop.signal.addEventListener('abort', () => resolve(null), { once: true }));
      const got = await Promise.race([askOnce(model, offer, batch.map(b => b.post), stop.signal).catch(() => null), gaveUp]);
      clearTimeout(limit);
      for (const s of signals) s?.removeEventListener('abort', check);
      const again: Queued[] = [];
      batch.forEach((b, i) => {
        const verdict = got?.[i] ?? null;
        if (!verdict && ++b.tries < 2 && !b.signal?.aborted) again.push(b);
        else b.done(verdict);
      });
      line.items.unshift(...again);
    }
  } finally {
    line.busy = false;
  }
}

function judgeInLine(model: ResolvedModel, offer: string, posts: PostForJudge[], signal: AbortSignal | undefined, size: number): Promise<Array<Judged | null>> {
  if (signal?.aborted) return Promise.resolve(posts.map(() => null));
  let byOffer = lines.get(model.chat as object);
  if (!byOffer) lines.set(model.chat as object, (byOffer = new Map()));
  let line = byOffer.get(offer);
  if (!line) byOffer.set(offer, (line = { items: [], busy: false }));
  const answers = posts.map(post => new Promise<Judged | null>(done => {
    // A stopped search is answered at once, even while another call is out.
    const stopped = (): void => done(null);
    signal?.addEventListener('abort', stopped, { once: true });
    line!.items.push({ post, signal, tries: 0, done: verdict => { signal?.removeEventListener('abort', stopped); done(verdict); } });
  }));
  void drain(model, offer, line, size);
  return Promise.all(answers);
}

export async function judgeIntent(model: ResolvedModel, offer: string, posts: PostForJudge[], signal?: AbortSignal, shape: { batch?: number } = {}): Promise<Array<Judged | null>> {
  if (model.oneAtATime) return judgeInLine(model, offer, posts, signal, shape.batch ?? SERIAL_BATCH);
  const size = shape.batch ?? BATCH;
  const ask = (batch: PostForJudge[], stop: AbortSignal) => askOnce(model, offer, batch, stop);
  const one = async (batch: PostForJudge[]): Promise<Array<Judged | null>> => {
    const free = await place();
    // Stopped while it waited for a place: an abort that already happened reaches no listener, so nothing is sent.
    if (signal?.aborted) {
      free();
      return new Array<Judged | null>(batch.length).fill(null);
    }
    const began = Date.now();
    const first = new AbortController();
    const second = new AbortController();
    const outer = () => { first.abort(); second.abort(); };
    signal?.addEventListener('abort', outer, { once: true });
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      // The same request again when the first is slow; the first answer is used and the other is stopped. The second takes no place of its own.
      const late = new Promise<Array<Judged | null> | null>(resolve => {
        timer = setTimeout(() => void ask(batch, second.signal).then(resolve, () => resolve(null)), hedgeAfter());
      });
      const early = ask(batch, first.signal).catch(() => null);
      const got = await Promise.race([early.then(v => v ?? late), late.then(v => v ?? early)]);
      const took = Date.now() - began;
      recent.push(took);
      if (recent.length > 40) recent.shift();
      return got ?? new Array<Judged | null>(batch.length).fill(null);
    } finally {
      clearTimeout(timer);
      first.abort();
      second.abort();
      signal?.removeEventListener('abort', outer);
      free();
    }
  };
  const batches: PostForJudge[][] = [];
  for (let i = 0; i < posts.length; i += size) batches.push(posts.slice(i, i + size));
  const results = (await Promise.all(batches.map(one))).flat();
  const missed = results.flatMap((r, i) => (r ? [] : [i]));
  if (missed.length && !signal?.aborted) {
    const again = await Promise.all(Array.from({ length: Math.ceil(missed.length / size) }, (_, k) => one(missed.slice(k * size, (k + 1) * size).map(i => posts[i]!))));
    again.flat().forEach((r, k) => { if (r) results[missed[k]!] = r; });
  }
  return results;
}
