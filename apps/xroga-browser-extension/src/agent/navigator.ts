// The navigator: a look ahead that costs no model call and belongs to no topic and no kind of user. A run's model turns are numbered in order by the server, so a second model call
// beside the run would collide with it; what can be known from the run's own trace is worked out here instead. It looks only at where the run has been, never at what the task says:
// when a run has done several lookups and they all came from one or two sources, it says so, because any task that depends on many sources (research, shopping, jobs, people, prices,
// listings) is poorer for it. It advises; it never stops or changes anything.
import { hostOf } from './leads';

/** What the model is told in its first reply, for every run: independent calls go together. */
export const BATCH_RULE = 'Make calls that do not depend on each other together in one reply (searches, page opens, reads), never one per turn, and open pages in separate tabs side by side. Every tab you open is used at once: give each call its tabId, so reads and actions in different tabs run at the same time in one reply; never open a tab you will not use in that turn, and close tabs that are finished.';

/**
 * What every run that can start workers is told, whatever the request says: the person never has to ask for workers or parallel calls. The model decides from the shape of
 * the work, so no keyword or kind of user decides it.
 */
export const WORKER_RULE = [
  'You decide how to get this done fastest; the person should never have to ask for workers or parallel work.',
  'Steps that do not depend on each other go together in one reply.',
  'Work that splits into streams that are independent and each need many steps of their own (several services, accounts, sites, sections, markets, or many items to research or collect) goes to workers: call start_parallel_tasks in your FIRST reply, before any search, page read or plan update, one worker per stream, each with a complete self-contained instruction (goal, where to look, what to return) and a start page, and do your own share meanwhile. Workers must not repeat each other: when streams look in the same kinds of places, also give each worker a different slice of the places to look, so no two workers search the same site or source.',
  'A large count (dozens or hundreds of items) is always that kind of work: one worker per category, area or source, each given a different slice so no two repeat each other, and you merge and check what they return.',
  'A short task, or one that is a single thread of steps each needing the one before, you do yourself. Never ask the person whether to use workers.',
  'This chat can change subject at any time (one kind of work, then a quite different one). The newest message is the task: take from earlier messages only what it refers to, and never carry one task\'s goal, lists or assumptions into another. Pick the tools, workers and tabs that task needs.',
  'Write replies in plain professional words: say what was done, what is saved and what is left, with no labels such as "Partial:" and no apology for the size of the task.',
].join(' ');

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
