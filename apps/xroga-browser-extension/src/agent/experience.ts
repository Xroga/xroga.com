// How a request was finished, kept on this device, so that the next one like it starts where this one ended up instead of spending model turns finding the way.
// The fastest way known is kept: a later run that needs fewer turns replaces it, so the more a kind of task is done the quicker it goes. What is kept is the
// request's words, the tools that did the work and a few of their settings (kinds, places, counts, site names): never typed text, page text or query strings.
import { similarity, wordsOf } from './task-memory';

export const EXPERIENCE_KEY = 'xroga_experience_v1';
export const MAX_WAYS = 120;
const MAX_STEPS = 16;

export interface Way { words: string[]; steps: string[]; turns: number; seconds: number; at: number; runs: number }

export interface ExperienceStore {
  load(): Promise<Way[]>;
  save(list: Way[]): Promise<void>;
}

export const chromeExperienceStore: ExperienceStore = {
  async load() {
    const v = (await chrome.storage.local.get(EXPERIENCE_KEY))[EXPERIENCE_KEY];
    return Array.isArray(v) ? (v as Way[]) : [];
  },
  async save(list) {
    await chrome.storage.local.set({ [EXPERIENCE_KEY]: list });
  },
};

/** Looking, planning and talking are not the way a task got done. */
const NOT_STEPS = new Set(['done', 'plan', 'read', 'snapshot', 'find', 'screenshot', 'wait', 'ask_user', 'find_skill', 'read_skill', 'load_tools', 'page_changes', 'parallel_task_status', 'take_items', 'hand_items', 'memory']);

const words = (v: unknown, n = 6): string => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, n).map(x => x.replace(/\s+/g, ' ').trim().slice(0, 40)).join(', ') : '');

function address(v: unknown, path: boolean): string {
  if (typeof v !== 'string') return '';
  try {
    const u = new URL(v);
    return `${u.hostname}${path && u.pathname !== '/' ? u.pathname.slice(0, 60) : ''}`;
  } catch {
    return '';
  }
}

export function wayStep(tool: string, input: unknown): string | null {
  if (NOT_STEPS.has(tool)) return null;
  const i = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  if (tool === 'hunt_leads') {
    const set = [['kinds', words(i.kinds)], ['places', words(i.places)]].filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`);
    if (typeof i.count === 'number') set.push(`count: ${i.count}`);
    return set.length ? `hunt_leads (${set.join('; ')})` : 'hunt_leads';
  }
  if (tool === 'navigate') return address(i.url, true) ? `navigate ${address(i.url, true)}` : 'navigate';
  if (tool === 'http_get') return address(i.url, false) ? `http_get ${address(i.url, false)}` : 'http_get';
  if (tool === 'delegate' && Array.isArray(i.tasks)) return `delegate (${i.tasks.length} helpers)`;
  if (tool === 'start_parallel_tasks' && Array.isArray(i.tasks)) return `start_parallel_tasks (${i.tasks.length} workers)`;
  return tool;
}

/** Steps that repeat one after the other are one step with its count. */
export function compactWay(steps: string[]): string[] {
  const out: Array<{ step: string; n: number }> = [];
  for (const step of steps) {
    const last = out.at(-1);
    if (last?.step === step) last.n++;
    else out.push({ step, n: 1 });
  }
  return out.slice(0, MAX_STEPS).map(x => (x.n > 1 ? `${x.step} ×${x.n}` : x.step));
}

let lastChange: Promise<unknown> = Promise.resolve();

/** Keeps the way of a request that ended well. */
export function rememberWay(store: ExperienceStore, request: string, steps: string[], turns: number, seconds: number, now = Date.now()): Promise<void> {
  const run = lastChange.then(async () => {
    const mine = wordsOf(request);
    const path = compactWay(steps);
    if (mine.length < 2 || !path.length) return;
    const list = await store.load();
    const same = list.find(w => similarity(w.words, mine) >= 0.6);
    if (same) {
      same.runs++;
      same.at = now;
      if (turns <= same.turns) Object.assign(same, { words: mine, steps: path, turns, seconds });
    } else list.push({ words: mine, steps: path, turns, seconds, at: now, runs: 1 });
    await store.save(list.sort((a, b) => b.at - a.at).slice(0, MAX_WAYS));
  });
  lastChange = run.catch(() => undefined);
  return run;
}

export async function knownWay(store: ExperienceStore, request: string): Promise<Way | null> {
  const mine = wordsOf(request);
  if (mine.length < 2) return null;
  let best: { way: Way; score: number } | null = null;
  for (const way of await store.load()) {
    const score = similarity(way.words, mine);
    if (score >= 0.5 && (!best || score > best.score || (score === best.score && way.turns < best.way.turns))) best = { way, score };
  }
  return best?.way ?? null;
}

export function renderWay(w: Way): string {
  const minutes = w.seconds >= 90 ? `, about ${Math.round(w.seconds / 60)} min` : '';
  return `Learned from earlier tasks on this computer: a request like this was finished in ${w.turns} model turn${w.turns === 1 ? '' : 's'}${minutes}. What got it done, in order: ${w.steps.join('; ')}. Start there instead of exploring, with THIS request's own places, names and numbers; change course if something does not fit, and check the result as always.`;
}
