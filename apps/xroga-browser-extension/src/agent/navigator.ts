// The navigator: a look ahead that costs no model call. A run's model turns are numbered in order by the server, so a second model call beside the run would collide with it;
// what can be known from the trace itself is worked out here instead. For a task that collects people or items it says which kinds of places the run has already used and which
// it has not, so the search spreads out before the person has to ask. It advises; it never stops or changes anything.
import { hostOf } from './leads';

export type PlaceKind = 'communities' | 'professional network posts' | 'groups and chats' | 'freelance marketplaces' | 'social posts' | 'articles and blogs' | 'directories and reviews' | 'code hosts' | 'other sites';

const KINDS: Array<[PlaceKind, RegExp]> = [
  ['communities', /(^|\.)(reddit\.com|quora\.com|stackexchange\.com|stackoverflow\.com|news\.ycombinator\.com|indiehackers\.com|producthunt\.com)$/],
  ['professional network posts', /(^|\.)linkedin\.com$/],
  ['groups and chats', /(^|\.)(facebook\.com|discord\.com|discord\.gg|slack\.com|t\.me|telegram\.org|whatsapp\.com|meetup\.com)$/],
  ['freelance marketplaces', /(^|\.)(upwork\.com|fiverr\.com|freelancer\.com|peopleperhour\.com|toptal\.com|guru\.com|workana\.com)$/],
  ['social posts', /(^|\.)(x\.com|twitter\.com|instagram\.com|threads\.net|tiktok\.com|youtube\.com)$/],
  ['articles and blogs', /(^|\.)(medium\.com|substack\.com|dev\.to|wordpress\.com|blogspot\.com|hashnode\.dev)$/],
  ['directories and reviews', /(^|\.)(clutch\.co|g2\.com|capterra\.com|yelp\.com|trustpilot\.com|yellowpages\.com|crunchbase\.com)$/],
  ['code hosts', /(^|\.)(github\.com|gitlab\.com)$/],
];
const ALL: PlaceKind[] = ['communities', 'professional network posts', 'groups and chats', 'freelance marketplaces', 'social posts', 'articles and blogs', 'directories and reviews', 'other sites'];

export function kindOfHost(host: string): PlaceKind {
  const h = host.replace(/^www\./, '').toLowerCase();
  return KINDS.find(([, re]) => re.test(h))?.[0] ?? 'other sites';
}

/** The places a run has looked at, from its own tool calls: addresses it opened and site: searches. */
export function placesSeen(calls: Array<{ toolName: string; input: unknown }>): Map<PlaceKind, number> {
  const seen = new Map<PlaceKind, number>();
  const add = (host: string) => { if (host) seen.set(kindOfHost(host), (seen.get(kindOfHost(host)) ?? 0) + 1); };
  for (const c of calls) {
    const input = (c.input ?? {}) as Record<string, unknown>;
    if (typeof input.url === 'string') add(hostOf(input.url));
    if (c.toolName === 'web_search' && typeof input.query === 'string') for (const m of input.query.matchAll(/site:([a-z0-9.-]+)/gi)) add(m[1]!);
    if (Array.isArray(input.queries) && c.toolName === 'find_opportunities') add('marketplace-api.example');
  }
  return seen;
}

/** The run's opening plan for a task that collects people or items, known before the first model turn: the calls to make together in the first reply, so no turn is spent deciding them one by one. */
export const FIRST_REPLY_BATCH = 'Plan for the first reply: make all of these calls together in that one reply, not one per turn. Several web_search calls at once, each for a different kind of place where people ask for this in their own words (communities and forums, professional network posts, groups and chats, marketplaces, social posts), each result opening in the person\'s own tab; then open the best pages of each side by side and read them in the same turn. Afterwards write what you found to the lead book, and for the next round make all the follow-up calls together again.';

/** The advice, or '' when there is nothing to add. */
export function lookAhead(calls: Array<{ toolName: string; input: unknown }>): string {
  if (calls.length < 4) return '';
  const seen = placesSeen(calls);
  const missing = ALL.filter(k => !seen.has(k) && k !== 'other sites');
  if (!missing.length) return '';
  const used = [...seen].map(([k, n]) => `${k} ${n}`).join(', ') || 'none yet';
  return `Where this run has looked so far: ${used}. Kinds of places not tried yet: ${missing.join(', ')}. For a task that collects people or items, people ask in their own words in places like these, so try the ones that fit this task, in the person's own tabs, side by side where they do not depend on each other.`;
}
