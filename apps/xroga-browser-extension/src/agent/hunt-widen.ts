// Where a hunt looks next. A search that only repeats the words and places it started with runs dry long before the buyers do, so between rounds one small
// model call reads what was searched and what each place gave, and answers with new ways a buyer would say it (the problem, a recommendation, an unhappy
// change of supplier, in the buyers' own languages) and with communities where those buyers talk. Nothing here is a list of sites or words: the model
// names them for this business, and a public directory of forums (Discourse's own, free, no key) supplies ones it does not know. An address is only ever
// a place to read; every post still goes through the buyer judge.
import { sideTurn } from './side-turn';
import type { ModelMessage } from '@src/llm';
import { learnFrom, sideCallLimit, turnEffort } from './run';
import type { ResolvedModel } from './run';

export interface WidenState {
  request: string;
  offer: string;
  /** Search phrases already used. */
  queries: string[];
  /** Community addresses already read. */
  communities: string[];
  /** What each place gave so far: posts judged as buyers, and how many of those had a published e-mail. */
  yields: Array<{ place: string; asks: number; mail: number }>;
  needEmail: boolean;
  /** Sites' own pages already opened. */
  pages?: string[];
  /** What the sites opened directly gave, as "site fit/pages". */
  gave?: string[];
  /** Sites that would not show their posts to this person (no account signed in, or a human check). */
  closed?: string[];
  /** The people or companies wanted, when the request is to reach them although they asked for nothing. */
  people?: string;
  /** Sites that gave this device buyers in earlier hunts, and how many could be reached. */
  past?: string[];
}

export interface Wider {
  queries: string[];
  communities: string[];
  /** Full search-engine queries for the open web, read in the person's own browser (hunt-web.ts). */
  web?: string[];
  /** Sites' own search-result and newest-post pages, opened in the person's Chrome (hunt-pages.ts). */
  pages?: string[];
}

export function widenPrompt(s: WidenState): string {
  return [
    `Today: ${new Date().toISOString().slice(0, 10)}. Searches are already limited to the days wanted, so never write a year or a date in them.`,
    `The person's request: ${s.request.slice(0, 1500)}`,
    `What they sell: ${s.offer.slice(0, 800) || '(see the request)'}`,
    `Search phrases already used: ${s.queries.slice(-60).join(' | ') || 'none'}`,
    `Communities already read: ${s.communities.slice(-60).join(', ') || 'none'}`,
    ...(s.pages?.length ? [`Pages already opened: ${s.pages.slice(-60).join(' ')}`] : []),
    ...(s.gave?.length ? [`Sites opened directly (that fit/pages read): ${s.gave.join(', ')}. Leave those with 0 and name other sites instead.`] : []),
    `What each place gave (buyers found${s.needEmail ? ', of them with a published e-mail' : ''}): ${s.yields.map(y => `${y.place} ${y.asks}${s.needEmail ? `/${y.mail}` : ''}`).join(', ') || 'nothing yet'}`,
    ...(s.needEmail ? ['Only buyers with a published e-mail count. It may stand in the post, in the author\'s profile or on their own site, and each is read, so keep to every place that gives buyers; favour as well places where buyers say who they are or write their address: company pages, requests for proposals and partner calls, posts by named owners, words like "email me" or "contact us at" in some web searches. Boards where nobody has a profile rarely help.'] : []),
    ...(s.people ? [`Wanted now are these people or companies themselves, though they asked for nothing: ${s.people.slice(0, 600)}. Name pages that list them (people and company searches, member and exhibitor lists, directories, team pages).`] : []),
    ...(s.closed?.length ? [`Sites closed to this person, never name them again: ${s.closed.join(', ')}`] : []),
    ...(s.past?.length ? [`Sites that gave buyers in earlier hunts (found/reached): ${s.past.join(', ')}`] : []),
  ].join('\n');
}

const SYSTEM = `You plan where a client hunt looks next. The person wants people or businesses who need what they sell.
Answer with one JSON object and nothing else:
{"queries":["..."],"communities":["https://..."],"topics":["..."],"web":["..."],"pages":["https://..."]}
queries: up to 8 NEW short search phrases (2 to 5 words each, because most sites need every word to match), in the words a buyer writes, not a seller. Vary the need: the problem they have, asking who to use, unhappy with a supplier, needing extra hands, something broken, a new start. Cover each service sold, and the languages of the regions wanted. Do not repeat used phrases; lean towards what the productive places suggest.
communities: up to 10 public web addresses you are confident exist where these BUYERS talk (forums of the tools and platforms they use, trade forums, owner communities, blogs with a feed). When you know the section of a board where such requests are posted (hiring, wanted, help), give that section's address. Not places where sellers gather, not marketplaces, not job boards, unless the request asks for those.
web: up to 8 NEW search-engine queries that find posts and pages of people or firms with this need now, each a different angle. Decide yourself where this business's buyers show their need: social and professional networks, groups, question sites, trade and tool communities, launch and local pages, company news. Use site: with a buyer's phrase in quotes when a platform fits, and leave it out in some to discover places you do not know. Keep each one loose enough to match: 3 to 7 words, at most one short quoted phrase, no stacked quotes and no minus words; a query that demands several exact phrases finds nothing. When the sale depends on advertising, commerce or software, use the words of its problems (a disapproved ad, a suspended account, costs rising, sales falling, tracking broken). Do more of what gave reachable buyers and drop what gave none. If the request names the platforms to use, use only those; if it rules some out, never those.
pages: up to 16 full addresses of sites' own search-result or newest-post pages, newest first where the address allows it, with a buyer's phrase filled in. They open in the person's own Chrome with the accounts they are signed in to, many at once, so name about ten or more DIFFERENT sites: professional and social networks, group and member communities, question and article sites, the communities of the tools these buyers use, niche boards. Write only address forms you know that site really uses. Pages already opened are never repeated; go deeper into sites that gave buyers and leave those that gave none.
topics: up to 6 one-word subjects the buyers' communities are about (their trade, their tools), to look up in a directory of forums.`;

const PICK = `From this directory of forums, pick those whose members could plausibly need what the person sells (owners, operators and users of business tools; not hobby, gaming or unrelated ones). Answer with the numbers only, separated by commas, or 0 for none.`;

const list = (v: unknown, n: number): string[] => (Array.isArray(v) ? v.map(x => String(x).trim()).filter(Boolean).slice(0, n) : []);

/** Reads the reply's JSON object, also inside a code fence or with words around it. */
export function parseWider(reply: string): Wider & { topics: string[]; web: string[]; pages: string[] } {
  const from = reply.indexOf('{');
  const to = reply.lastIndexOf('}');
  let o: Record<string, unknown> = {};
  if (from >= 0 && to > from) {
    try { o = JSON.parse(reply.slice(from, to + 1)) as Record<string, unknown>; } catch { /* nothing usable */ }
  }
  return { queries: list(o.queries, 8), communities: list(o.communities, 10).filter(u => /^https?:\/\/[^\s/]+\.[a-z]{2,}/i.test(u)), topics: list(o.topics, 6), web: list(o.web, 8), pages: list(o.pages, 16).filter(u => /^https?:\/\/[^\s/]+\.[a-z]{2,}\S*$/i.test(u)) };
}

/** Forums the public directory lists for these subjects: their names, subjects and addresses. */
export async function forumsAbout(topics: string[], get: (url: string) => Promise<unknown>): Promise<Array<{ name: string; tags: string; url: string }>> {
  const found = new Map<string, { name: string; tags: string; url: string }>();
  await Promise.all(topics.map(async topic => {
    const r = (await get(`https://discover.discourse.com/search.json?q=${encodeURIComponent(topic)}`).catch(() => null)) as { topics?: Array<Record<string, unknown>> } | null;
    for (const t of r?.topics ?? []) {
      const url = String(t.featured_link ?? '');
      if (!/^https?:\/\//.test(url) || found.has(url)) continue;
      const tags = (Array.isArray(t.tags) ? t.tags : []).map(x => (typeof x === 'string' ? x : String((x as { name?: unknown }).name ?? ''))).filter(Boolean).join(' ');
      found.set(url, { name: String(t.title ?? '').slice(0, 80), tags, url });
    }
  }));
  return [...found.values()];
}

const originOf = (u: string) => { try { return new URL(u).origin.toLowerCase(); } catch { return u.toLowerCase(); } };

/** A front page and a section of the same site are two places to read; the same section twice is one. */
const placeKey = (u: string) => { try { const x = new URL(u); return (x.origin + x.pathname.replace(/\/+$/, '')).toLowerCase(); } catch { return u.toLowerCase(); } };

/** New phrases and communities for the next round; empty when the model had nothing new (the hunt then ends and says so). */
export async function widen(state: WidenState, say: (system: string, prompt: string, tokens: number) => Promise<string>, get: (url: string) => Promise<unknown>): Promise<Wider> {
  const plan = parseWider(await say(SYSTEM, widenPrompt(state), 2600));
  const read = new Set(state.communities.flatMap(c => [placeKey(c), originOf(c)]));
  const used = new Set(state.queries.map(q => q.toLowerCase()));
  const listed = plan.topics.length ? (await forumsAbout(plan.topics, get)).filter(f => !read.has(originOf(f.url))) : [];
  let picked: string[] = [];
  if (listed.length) {
    const reply = await say(PICK, `What the person sells: ${state.offer.slice(0, 800) || state.request.slice(0, 800)}\n${listed.map((f, i) => `${i + 1}. ${f.name} (${f.tags})`).join('\n')}`, 200).catch(() => '');
    picked = [...reply.matchAll(/\d+/g)].map(m => listed[Number(m[0]) - 1]?.url).filter((u): u is string => !!u);
  }
  const communities = [...new Map([...plan.communities, ...picked].map(u => [placeKey(u), u] as const)).entries()].filter(([o]) => !read.has(o)).map(([, u]) => u);
  return { queries: plan.queries.filter(q => !used.has(q.toLowerCase())), communities, web: plan.web.filter(q => !used.has(q.toLowerCase())), pages: plan.pages };
}

/** The model side of `widen`, one short call without tools. */
export function sayWith(model: ResolvedModel, signal: AbortSignal) {
  return async (system: string, prompt: string, tokens: number): Promise<string> => {
    const reply = await sideTurn({
      chat: model.chat,
      system,
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] } as ModelMessage],
      maxOutputTokens: sideCallLimit(model, tokens),
      ...turnEffort(model, 'none'),
      signal,
    }, { besideMs: 12_000, limitMs: 60_000 });
    if (!signal.aborted) learnFrom(model, reply);
    return reply.error ? '' : reply.text;
  };
}
