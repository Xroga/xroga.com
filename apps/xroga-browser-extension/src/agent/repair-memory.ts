// Self-repair memory: what broke, what got past it, kept on this device and shared by every run and worker. Only hostnames, tool names, error codes and
// words written here are stored: never page text, typed values or addresses, so nothing a page says can plant advice in a later run.
import { diagnose, type Diagnosis } from './failure-diagnosis';
import { methodOf } from './progress-tracker';

export const REPAIR_KEY = 'xroga_repairs_v1';
export const MAX_REPAIRS = 200;
export const MAX_FIXES = 4;
/** Calls after a failure in which the same tool succeeding counts the steps between as what got past it. */
const SAME_TOOL_WINDOW = 6;
/** A different method that changes the page this soon after a failure counts as a way round it. */
const DETOUR_WINDOW = 2;

export interface Fix { steps: string; worked: number; failed: number; from: 'run' | 'docs'; last: number }
export interface Repair { site: string; tool: string; code: string; seen: number; last: number; fixes: Fix[]; docsAt?: number }
export type RepairMap = Record<string, Repair>;

export interface RepairStore {
  load(): Promise<RepairMap>;
  save(map: RepairMap): Promise<void>;
}

export const chromeRepairStore: RepairStore = {
  async load() {
    const v = (await chrome.storage.local.get(REPAIR_KEY))[REPAIR_KEY];
    return v && typeof v === 'object' ? (v as RepairMap) : {};
  },
  async save(map) {
    await chrome.storage.local.set({ [REPAIR_KEY]: map });
  },
};

// One change at a time, across every run in this worker: two agents learning at once must not undo each other.
let lastChange: Promise<unknown> = Promise.resolve();
export function changeRepairs<T>(store: RepairStore, change: (map: RepairMap) => T): Promise<T> {
  const run = lastChange.then(async () => {
    const map = await store.load();
    const value = change(map);
    const keys = Object.keys(map);
    if (keys.length > MAX_REPAIRS) for (const k of keys.sort((a, b) => map[a]!.last - map[b]!.last).slice(0, keys.length - MAX_REPAIRS)) delete map[k];
    await store.save(map);
    return value;
  });
  lastChange = run.catch(() => undefined);
  return run;
}

export function siteOf(url: string | undefined): string {
  if (!url) return '';
  try {
    const u = new URL(url);
    return /^https?:$/.test(u.protocol) ? u.hostname.toLowerCase() : '';
  } catch {
    return '';
  }
}

function shortHash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** The failure's own code, or one read from the start of an agent tool's answer. A message without a code is kept only as a hash. */
export function codeOf(errorCode: string | undefined, text: string): string {
  if (errorCode && /^[A-Z][A-Z0-9_]{1,40}$/.test(errorCode)) return errorCode;
  const named = /^\s*(?:error:?\s+)?([A-Z][A-Z0-9]*_[A-Z0-9_]+)\b/.exec(text);
  if (named) return named[1]!.slice(0, 40);
  const shape = text.slice(0, 200).replace(/https?:\/\/\S+/g, '').replace(/(["'“«]).*?(["'”»])/g, '').replace(/\([^)]*\)/g, '').replace(/\d+/g, '').trim().toLowerCase().split(/\s+/).slice(0, 6).join(' ');
  return `E${shortHash(shape)}`;
}

export const keyOf = (site: string, tool: string, code: string): string => `${site}|${tool}|${code}`;

const KEY_NAMES = /^(?:(?:Control|Ctrl|Alt|Shift|Meta)\+)*(?:Enter|Escape|Tab|Backspace|Delete|ArrowUp|ArrowDown|ArrowLeft|ArrowRight|PageUp|PageDown|Home|End|Space|F\d{1,2}|(?<=\+)[A-Za-z0-9])$/;

/** One step in words of our own: the method, never what was on the page. */
export function stepWords(tool: string, input: unknown): string {
  const args = (input ?? {}) as Record<string, unknown>;
  switch (tool) {
    case 'press': {
      const keys = typeof args.keys === 'string' ? args.keys.trim() : '';
      return KEY_NAMES.test(keys) ? `press ${keys}` : 'use the keyboard';
    }
    case 'click': case 'hover': case 'drag':
      return methodOf(tool, args) === 'visual' ? `${tool} at a point seen on a screenshot` : `${tool} the control by its ref`;
    case 'scroll': return typeof args.direction === 'string' && /^(up|down|left|right)$/.test(args.direction) ? `scroll ${args.direction}` : 'scroll the control into view';
    case 'snapshot': case 'find': return 'take a fresh snapshot and use its refs';
    case 'read': return 'read the page text';
    case 'screenshot': return 'look at a screenshot';
    case 'wait': return 'wait for the page to finish';
    case 'http_get': return 'read the address with http_get instead of the page';
    case 'navigate': return 'open the address again';
    case 'tabs': return 'switch to the right tab';
    case 'handle_dialog': return 'answer the open dialog first';
    default: return `use ${tool}`;
  }
}

/** The stored fix worth offering: the one that worked most, as long as it has not failed as often since. */
export function bestFix(repair: Repair | undefined): Fix | undefined {
  return repair?.fixes.filter(f => f.worked > f.failed).sort((a, b) => b.worked - b.failed - (a.worked - a.failed) || b.last - a.last)[0];
}

function creditFix(repair: Repair, steps: string, from: Fix['from'], now: number): void {
  const have = repair.fixes.find(f => f.steps === steps);
  if (have) { have.worked++; have.last = now; return; }
  repair.fixes.push({ steps, worked: 1, failed: 0, from, last: now });
  if (repair.fixes.length > MAX_FIXES) repair.fixes.sort((a, b) => b.worked - b.failed - (a.worked - a.failed) || b.last - a.last).length = MAX_FIXES;
}

/** What is already known to work on a site, said before anything there fails: the failures themselves are then skipped. */
export function lessonsFor(map: RepairMap, site: string, limit = 3): string {
  if (!site) return '';
  const known = Object.values(map)
    .filter(r => r.site === site)
    .map(r => ({ r, fix: bestFix(r) }))
    .filter((x): x is { r: Repair; fix: Fix } => !!x.fix && x.fix.steps !== 'the same call again after a moment')
    .sort((a, b) => b.r.seen - a.r.seen)
    .slice(0, limit);
  return known.length ? `Learned from earlier tasks on ${site}: ${known.map(({ r, fix }) => `when ${r.tool} fails here${/^[A-Z_]+$/.test(r.code) ? ` (${r.code})` : ''}, this got past it: ${fix.steps}`).join('; ')}. Use this from the start where it fits, rather than failing first.` : '';
}

export interface Observed {
  tool: string;
  input: unknown;
  failed: boolean;
  errorCode?: string;
  text: string;
  url?: string;
  /** What the layer saw the action do. */
  effect?: 'changed' | 'none' | 'unknown';
  readOnly: boolean;
}

export interface Trouble { key: string; site: string; tool: string; code: string; diagnosis: Diagnosis; times: number }

interface Open extends Trouble { at: number; steps: string[]; offered?: Fix }

const RESEARCHABLE: ReadonlySet<Diagnosis> = new Set(['stale_reference', 'element_not_found', 'ambiguous_target', 'occluded_or_blocked', 'value_not_applied', 'timeout_flaky', 'navigation_problem', 'unknown']);
/** Tools whose failures are about the request or the person, not about how the page is driven. */
const NOT_REPAIRED = new Set(['done', 'ask_user', 'plan', 'memory', 'load_tools', 'find_skill', 'read_skill']);

/** One run's view of the shared memory: what is open, what it was told, and whether the last failure needs a look at the documentation. */
export class RepairRun {
  #calls = 0;
  #open = new Map<string, Open>();
  #times = new Map<string, number>();
  #told = new Set<string>();
  /** Failures handled in this run: ones that were later got past. */
  repaired = 0;

  constructor(private readonly store: RepairStore, private readonly now: () => number = Date.now) {}

  /** One finished call. Returns a note for the agent when the memory has one, and the trouble when it has recurred with no known way past. */
  async observe(o: Observed): Promise<{ note?: string; trouble?: Trouble }> {
    if (NOT_REPAIRED.has(o.tool)) return {};
    this.#calls++;
    // A click that changed nothing is a failure for this purpose: the page did not do what was wanted.
    const nothing = !o.failed && !o.readOnly && o.effect === 'none' && (o.tool === 'click' || o.tool === 'press');
    if (!o.failed && !nothing) { await this.#succeeded(o); return {}; }
    const diagnosis: Diagnosis = nothing ? 'value_not_applied' : diagnose(o.errorCode ?? codeOf(undefined, o.text), o.text);
    if (diagnosis === 'needs_user' || diagnosis === 'policy_blocked') return {};
    const site = siteOf(o.url);
    const code = nothing ? 'NO_EFFECT' : codeOf(o.errorCode, o.text);
    const key = keyOf(site, o.tool, code);
    const times = (this.#times.get(key) ?? 0) + 1;
    this.#times.set(key, times);
    const before = this.#open.get(key);
    const stored = await changeRepairs(this.store, map => {
      const r = (map[key] ??= { site, tool: o.tool, code, seen: 0, last: 0, fixes: [] });
      r.seen++;
      r.last = this.now();
      // What was offered for this failure did not hold.
      if (before?.offered) { const f = r.fixes.find(x => x.steps === before.offered!.steps); if (f) f.failed++; }
      return { ...r, fixes: r.fixes.map(f => ({ ...f })) };
    });
    const open: Open = { key, site, tool: o.tool, code, diagnosis, times, at: this.#calls, steps: [] };
    this.#open.set(key, open);
    const fix = bestFix(stored);
    if (fix) {
      open.offered = fix;
      if (this.#told.has(key)) return {};
      this.#told.add(key);
      return { note: `Self-repair: ${o.tool} has failed like this before${site ? ` on ${site}` : ''}. What got past it (${fix.worked} time${fix.worked === 1 ? '' : 's'}): ${fix.steps}. Try that now, if it fits what the page shows.` };
    }
    return times >= 2 && RESEARCHABLE.has(diagnosis) ? { trouble: { key, site, tool: o.tool, code, diagnosis, times } } : {};
  }

  /** A way through was suggested from the documentation: it is remembered only if it then works. */
  suggest(key: string, steps: string): void {
    const open = this.#open.get(key);
    if (open) open.offered = { steps, worked: 0, failed: 0, from: 'docs', last: this.now() };
  }

  async #succeeded(o: Observed): Promise<void> {
    for (const open of [...this.#open.values()]) {
      const since = this.#calls - open.at;
      const same = o.tool === open.tool;
      const detour = !same && !o.readOnly && since <= DETOUR_WINDOW + open.steps.length && (o.effect === 'changed' || (open.tool === 'navigate' && o.tool === 'http_get'));
      if (same || detour) {
        this.#open.delete(open.key);
        if (detour) open.steps.push(stepWords(o.tool, o.input));
        const steps = open.offered?.from === 'docs' ? open.offered.steps : open.steps.length ? [...new Set(open.steps)].slice(0, 3).join(', then ') : 'the same call again after a moment';
        this.repaired++;
        await changeRepairs(this.store, map => {
          const r = map[open.key];
          if (r) creditFix(r, steps, open.offered?.from === 'docs' ? 'docs' : 'run', this.now());
        });
        continue;
      }
      if (since >= SAME_TOOL_WINDOW) { this.#open.delete(open.key); continue; }
      const words = stepWords(o.tool, o.input);
      if (open.steps.length < 3 && !open.steps.includes(words)) open.steps.push(words);
    }
  }
}
