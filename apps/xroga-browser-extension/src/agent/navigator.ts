// The navigator: a look ahead that costs no model call and belongs to no topic and no kind of user. A run's model turns are numbered in order by the server, so a second model call
// beside the run would collide with it; what can be known from the run's own trace is worked out here instead. It looks only at where the run has been, never at what the task says:
// when a run has done several lookups and they all came from one or two sources, it says so, because any task that depends on many sources (research, shopping, jobs, people, prices,
// listings) is poorer for it. It advises; it never stops or changes anything.
import { hostOf } from './leads';

/** What the model is told in its first reply, for every run: independent calls go together. */
export const BATCH_RULE = 'Make calls that do not depend on each other together in one reply (searches, page opens, reads), never one per turn, and open pages in separate tabs side by side.';

const visited = (calls: Array<{ toolName: string; input: unknown }>): Map<string, number> => {
  const seen = new Map<string, number>();
  for (const c of calls) {
    const input = (c.input ?? {}) as Record<string, unknown>;
    const hosts: string[] = [];
    if (typeof input.url === 'string') hosts.push(hostOf(input.url));
    if (c.toolName === 'web_search' && typeof input.query === 'string') for (const m of input.query.matchAll(/site:([a-z0-9.-]+)/gi)) hosts.push(m[1]!);
    for (const h of hosts) { const k = h.replace(/^www\./, '').toLowerCase(); if (k) seen.set(k, (seen.get(k) ?? 0) + 1); }
  }
  return seen;
};

/** The advice, or '' when the run's sources are already varied or it has done too little to tell. */
export function lookAhead(calls: Array<{ toolName: string; input: unknown }>): string {
  const seen = visited(calls);
  const total = [...seen.values()].reduce((a, b) => a + b, 0);
  if (total < 5 || seen.size > 2) return '';
  const names = [...seen.keys()].join(', ');
  return `Every page opened so far came from ${names}. If this task depends on many sources, other kinds of source may hold what these do not (communities and forums, social posts, directories, news, official sites, other marketplaces), so try some beside these, side by side.`;
}
