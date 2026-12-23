// Buyer intent for many found posts at once. One separate model call per batch, with no tools, reads each post against what the person sells and says
// whether its author wants to buy that (and how strongly), is selling it, is hiring staff, or is something else. The finding tool then shows buyers first and
// says how many of each kind were set aside, so a hunt that reads 800 posts sees why each was kept or dropped.
// The idea of scoring posts in batches with a 0-100 intent and a reason is Mochiscout's (zernonia/mochiscout, AGPL-3.0, ideas only); the kinds, prompt and
// code are Xroga's own.
import { streamTurn } from '@src/llm';
import type { ModelMessage } from '@src/llm';
import { learnFrom, turnEffort } from './run';
import type { ResolvedModel } from './run';

export const INTENT_KINDS = [
  'asks_for_service', // "I need someone to build my website"
  'asks_recommendation', // "Can anyone recommend a Google Ads agency?"
  'asks_quote', // "How much would it cost to build this?"
  'replacing_vendor', // "Our agency isn't delivering"
  'urgent_problem', // "Our checkout is broken, need help now"
  'outsourcing', // a team that needs extra capacity, a tender, a contract
  'hiring_staff', // a company hiring an employee for the skill
  'business_change', // opening, launching, expanding, funding
  'seller', // offers the same service or promotes their own product
  'closed', // already found someone, filled, expired
  'unrelated',
] as const;
export type IntentKind = (typeof INTENT_KINDS)[number];

export interface Judged {
  intent: number;
  kind: IntentKind;
  reason: string;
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

For each post decide what its author wants, from the author's own words, in any language:
- asks_for_service: wants someone to do this kind of work for them now.
- asks_recommendation: asks who or which provider to use for it.
- asks_quote: asks what it would cost or for proposals.
- replacing_vendor: unhappy with their current provider of it.
- urgent_problem: has a broken or failing thing this work fixes and needs help.
- outsourcing: a business needing outside capacity, a contract, a tender or RFP for it.
- hiring_staff: a company hiring an employee with this skill (a sign of need, not a request for a provider).
- business_change: opening, launching, expanding or funded, so it may need this soon.
- seller: offers this service or promotes their own product, a freelancer looking for work, an agency advertising.
- closed: already hired someone, filled, expired or removed.
- unrelated: anything else.
intent is 0-100: how strongly the author wants to buy what the person sells right now (asks_for_service with a clear fit 80-100; asks_recommendation, asks_quote, replacing_vendor, urgent_problem, outsourcing 60-95 by fit; hiring_staff 30-60; business_change 20-50; seller, closed, unrelated 0-15).
Reply with one line per post and nothing else: number|intent|kind|reason (reason under 15 words).`;
}

export function intentPrompt(posts: PostForJudge[]): string {
  return posts
    .map((p, i) => `<post n="${i + 1}" source="${p.source}"${p.posted ? ` posted="${p.posted}"` : ''}>\n${p.title}\n${p.text.slice(0, POST_CHARS)}\n</post>`)
    .join('\n');
}

/** Reads the reply's lines; a post without a readable line is left unjudged (null), never guessed. */
export function parseJudged(reply: string, count: number): Array<Judged | null> {
  const out: Array<Judged | null> = new Array(count).fill(null);
  for (const line of reply.split(/\r?\n/)) {
    const m = /^\s*(\d+)\s*\|\s*(\d{1,3})\s*\|\s*([a-z_]+)\s*\|\s*(.*)$/.exec(line);
    if (!m) continue;
    const n = Number(m[1]) - 1;
    const kind = m[3] as IntentKind;
    if (n < 0 || n >= count || out[n] || !INTENT_KINDS.includes(kind)) continue;
    out[n] = { intent: Math.max(0, Math.min(100, Number(m[2]))), kind, reason: m[4]!.trim().slice(0, 160) };
  }
  return out;
}

/** All batches at once; a batch whose call fails leaves its posts unjudged, and the tool shows them as before. */
export async function judgeIntent(model: ResolvedModel, offer: string, posts: PostForJudge[], signal?: AbortSignal): Promise<Array<Judged | null>> {
  const batches: PostForJudge[][] = [];
  for (let i = 0; i < posts.length; i += BATCH) batches.push(posts.slice(i, i + BATCH));
  // Eight batches at a time: all of them run, without flooding the provider with fifty calls at once.
  let next = 0;
  const results: Array<Array<Judged | null>> = new Array(batches.length);
  const one = async (batch: PostForJudge[]): Promise<Array<Judged | null>> => {
    {
      try {
        const reply = await streamTurn({
          chat: model.chat,
          system: intentSystem(offer),
          messages: [{ role: 'user', content: [{ type: 'text', text: intentPrompt(batch) }] } as ModelMessage],
          maxOutputTokens: 40 * batch.length + 200,
          ...turnEffort(model, 'none'),
          signal,
        });
        learnFrom(model, reply);
        return reply.error ? new Array<Judged | null>(batch.length).fill(null) : parseJudged(reply.text, batch.length);
      } catch {
        return new Array<Judged | null>(batch.length).fill(null);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(8, batches.length) }, async () => {
    while (next < batches.length) { const i = next++; results[i] = await one(batches[i]!); }
  }));
  return results.flat();
}
