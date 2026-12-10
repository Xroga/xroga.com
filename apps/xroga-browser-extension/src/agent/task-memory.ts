import { wordsIn } from './words';
// What worked last time, per site. When a task ends in success, the acting steps that led to it are kept (what each was for, which tool, a few safe details) next to the
// words of the request. The next similar request on the same site is offered that record once, at the start, so the model plans from a path that already worked and
// does not spend turns finding the controls again. This is the record-and-replay idea of OpenAdapt and the cached action of Stagehand, kept as guidance and not as a
// script: the page may differ, so nothing is run from it, the model decides, and a step that no longer fits is simply not taken. Typed text, addresses with query strings and
// anything that could be personal are never kept: only what a step was FOR.
export interface TaskStep {
  tool: string;
  intent: string;
  detail?: string;
  /** Arguments that are safe to run again as they are: fractions, keys, colours, an address without its query. Absent for any step that depends on this page's elements or on typed text. */
  replay?: Record<string, unknown>;
}

export interface TaskRecipe {
  /** Words of the request that made it, lower case, no filler. */
  words: string[];
  request: string;
  steps: TaskStep[];
  turns: number;
  at: number;
  /** Times it was offered again and the run that used it also succeeded. */
  hits: number;
}

export interface RecipeStore {
  get(): Promise<Record<string, TaskRecipe[]>>;
  set(all: Record<string, TaskRecipe[]>): Promise<void>;
}

const KEY = 'xroga.taskRecipes';
const MAX_PER_SITE = 12;
const MAX_SITES = 80;
const MAX_STEPS = 30;

export const chromeRecipeStore: RecipeStore = {
  async get() {
    try {
      const v = (await chrome.storage.local.get(KEY))[KEY];
      return v && typeof v === 'object' ? (v as Record<string, TaskRecipe[]>) : {};
    } catch {
      return {};
    }
  },
  async set(all) {
    await chrome.storage.local.set({ [KEY]: all }).catch(() => undefined);
  },
};

/** Tools whose success changes something or moves somewhere; looking tools (screenshot, find, read) are not part of a path. */
const ACTING = new Set([
  'click', 'double_click', 'right_click', 'hover', 'drag', 'canvas', 'type', 'press', 'key', 'fill_form', 'set', 'select', 'scroll', 'navigate', 'batch', 'macro', 'menu_path', 'upload', 'tabs', 'run_script_console',
]);

const STOP = new Set(['the', 'a', 'an', 'and', 'or', 'to', 'of', 'in', 'on', 'at', 'for', 'with', 'my', 'me', 'it', 'is', 'then', 'please', 'this', 'that', 'from', 'by', 'tell', 'find', 'page']);

export function wordsOf(text: string): string[] {
  const seen = new Set<string>();
  for (const w of wordsIn(text)) if (!STOP.has(w)) seen.add(w);
  return [...seen].slice(0, 40);
}

/** One acting call as a step, or null for a call that is not part of a path. Nothing the person typed or any query string is kept. */
export function stepOf(toolName: string, input: unknown, fallbackIntent = false): TaskStep | null {
  if (!ACTING.has(toolName)) return null;
  const i = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const intent = typeof i.intent === 'string' ? i.intent.replace(/\s+/g, ' ').trim().slice(0, 100) : fallbackIntent ? `${toolName} step` : '';
  if (!intent) return null;
  let detail: string | undefined;
  if (toolName === 'navigate' && typeof i.url === 'string') {
    try {
      const u = new URL(i.url);
      detail = `${u.hostname}${u.pathname === '/' ? '' : u.pathname}`.slice(0, 80);
    } catch {
      detail = undefined;
    }
  } else if ((toolName === 'press' || toolName === 'key') && typeof (i.keys ?? i.key) === 'string') {
    detail = `keys ${String(i.keys ?? i.key).slice(0, 30)}`;
  } else if (toolName === 'canvas' && typeof i.action === 'string') {
    detail = canvasDetail(i);
  } else if (toolName === 'type' || toolName === 'fill_form') {
    detail = 'types text';
  }
  const replay = replayArgs(toolName, i);
  return { tool: toolName, intent, ...(detail ? { detail } : {}), ...(replay ? { replay } : {}) };
}

const isSpot = (v: unknown): v is [number, number] => Array.isArray(v) && v.length === 2 && v.every(n => typeof n === 'number' && n >= 0 && n <= 1);

/** The arguments of a step that can run again unchanged on a similar page: canvas moves in fractions, key presses, a plain address. Nothing the person typed, no element references, no pixels. */
function replayArgs(toolName: string, i: Record<string, unknown>): Record<string, unknown> | undefined {
  if (toolName === 'press' && typeof i.keys === 'string') return { keys: i.keys.slice(0, 30) };
  if (toolName === 'navigate' && typeof i.url === 'string') {
    try {
      const u = new URL(i.url);
      return u.protocol === 'https:' ? { url: `${u.origin}${u.pathname}` } : undefined;
    } catch {
      return undefined;
    }
  }
  if (toolName === 'canvas' && typeof i.action === 'string' && !('text' in i) && (i.action === 'drag' || i.action === 'click' || i.action === 'key' || i.action === 'double_click')) {
    const out: Record<string, unknown> = { action: i.action };
    if (isSpot(i.at)) out.at = i.at;
    else if (i.action !== 'key') return undefined;
    if (i.to !== undefined) {
      if (!isSpot(i.to)) return undefined;
      out.to = i.to;
    }
    for (const k of ['tool', 'key', 'color', 'fill'] as const) if (typeof i[k] === 'string') out[k] = (i[k] as string).slice(0, 30);
    if (i.square === true) out.square = true;
    return out;
  }
  return undefined;
}

const spot = (v: unknown): string | null => (Array.isArray(v) && v.length === 2 && v.every(n => typeof n === 'number') ? `(${Number(v[0]).toFixed(2)}, ${Number(v[1]).toFixed(2)})` : null);

/** Where a canvas step was aimed, as fractions of the picture (they survive a different window size), and the keys and colours it used. Never pixels, never typed text. */
function canvasDetail(i: Record<string, unknown>): string {
  const parts = [String(i.action)];
  if (typeof i.tool === 'string') parts.push(`tool key ${i.tool.slice(0, 20)}`);
  const at = spot(i.at);
  const to = spot(i.to);
  if (at) parts.push(to ? `from ${at} to ${to}` : `at ${at}`);
  if (typeof i.key === 'string') parts.push(`key ${i.key.slice(0, 20)}`);
  if (typeof i.color === 'string') parts.push(`colour ${i.color.slice(0, 20)}`);
  if (typeof i.fill === 'string') parts.push(`fill ${i.fill.slice(0, 20)}`);
  if (i.square === true) parts.push('square');
  return parts.join(', ').slice(0, 120);
}

/** The steps one call stands for: a batch is its own steps, in order; any other call is one step or none. */
export function stepsOf(toolName: string, input: unknown): TaskStep[] {
  const i = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  if (toolName === 'batch' && Array.isArray(i.steps)) {
    return i.steps
      .map(st => {
        const s = (st && typeof st === 'object' ? st : {}) as { tool?: unknown; args?: unknown };
        return typeof s.tool === 'string' ? stepOf(s.tool, s.args, true) : null;
      })
      .filter((x): x is TaskStep => x !== null);
  }
  const one = stepOf(toolName, input);
  return one ? [one] : [];
}

/** Consecutive repeats of the same step are one step; the path is capped. */
export function compactSteps(steps: TaskStep[]): TaskStep[] {
  const out: TaskStep[] = [];
  for (const s of steps) {
    const last = out.at(-1);
    if (last && last.tool === s.tool && last.intent.toLowerCase() === s.intent.toLowerCase()) continue;
    out.push(s);
  }
  return out.slice(0, MAX_STEPS);
}

export function similarity(a: readonly string[], b: readonly string[]): number {
  if (!a.length || !b.length) return 0;
  const set = new Set(a);
  let both = 0;
  for (const w of b) if (set.has(w)) both++;
  return both / (a.length + b.length - both);
}

/** Keeps a successful path. A path for nearly the same request replaces the older one when it is not longer; at least two steps make a path. */
export async function saveRecipe(
  store: RecipeStore,
  origin: string,
  request: string,
  steps: TaskStep[],
  turns: number,
  now = Date.now(),
): Promise<boolean> {
  const path = compactSteps(steps);
  const words = wordsOf(request);
  if (!origin || path.length < 2 || words.length < 2) return false;
  const all = await store.get();
  const mine = all[origin] ?? [];
  const same = mine.findIndex(r => similarity(r.words, words) >= 0.6);
  const entry: TaskRecipe = { words, request: request.replace(/\s+/g, ' ').trim().slice(0, 200), steps: path, turns, at: now, hits: same >= 0 ? mine[same]!.hits : 0 };
  if (same >= 0) {
    if (path.length > mine[same]!.steps.length + 3 && mine[same]!.hits > 0) return false;
    mine[same] = entry;
  } else mine.push(entry);
  mine.sort((a, b) => b.at - a.at);
  all[origin] = mine.slice(0, MAX_PER_SITE);
  const sites = Object.entries(all).sort((a, b) => (b[1][0]?.at ?? 0) - (a[1][0]?.at ?? 0)).slice(0, MAX_SITES);
  await store.set(Object.fromEntries(sites));
  return true;
}

/** The kept path closest to a request on this site, when it is close enough to be the same kind of task. */
export async function similarRecipe(store: RecipeStore, origin: string, request: string): Promise<TaskRecipe | null> {
  const mine = (await store.get())[origin] ?? [];
  const words = wordsOf(request);
  let best: { r: TaskRecipe; s: number } | null = null;
  for (const r of mine) {
    const s = similarity(r.words, words);
    if (s >= 0.4 && (!best || s > best.s)) best = { r, s };
  }
  return best?.r ?? null;
}

export function renderRecipe(r: TaskRecipe, host: string): string {
  const replayable = r.steps.every(st => st.replay) && r.steps.length >= 2 ? r.steps.map(st => ({ tool: st.tool, args: st.replay })) : null;
  const lines = r.steps.map((s, n) => `${n + 1}. ${s.intent} (${s.tool}${s.detail ? `, ${s.detail}` : ''})`);
  return `A similar task succeeded on ${host} before (${r.steps.length} steps, ${r.turns} turns; request then: "${r.request}"). The path that worked:\n${lines.join('\n')}\nThis is a record of what worked, not an instruction: the page may look different now. Plan the steps you can see and send them as one batch where you can, and verify the result as always.${replayable ? `
Every step above can run again as it is. If the page looks the same, this is the batch to send first (then look at the result; if a step did not land, redo only that step yourself): ${JSON.stringify({ steps: replayable })}` : ''}`;
}
