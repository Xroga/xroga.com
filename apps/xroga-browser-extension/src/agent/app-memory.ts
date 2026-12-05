// What the mouse has already learned about an application, kept per app: which painted control sits where, and whether pressing it was seen to change the picture.
// A control is "discovered" the first time a press at that spot changed the page, and "verified" once the same spot has worked twice. It is "needs revalidation" when a
// later press at a verified spot changed nothing, or when the window size is not the one it was learned at. Nothing here is a permission: it is a map of where to aim,
// offered once per run and checked against what the page reports each time. It never replaces looking when the page looks different.
export interface AppControl {
  name: string;
  fx: number;
  fy: number;
  hits: number;
  misses: number;
  vw: number;
  vh: number;
  at: number;
  /** A keyboard shortcut instead of a place: the keys that did the named thing (fx and fy are then 0 and meaningless). */
  keys?: string;
}

export type ControlState = 'discovered' | 'verified' | 'needs revalidation';

export interface MemoryStore {
  get(): Promise<Record<string, AppControl[]>>;
  set(all: Record<string, AppControl[]>): Promise<void>;
}

const KEY = 'xroga.appControls';
const MAX_PER_APP = 120;
const MAX_APPS = 80;
const NEAR = 0.012;

export const chromeStore: MemoryStore = {
  async get() {
    try {
      const v = (await chrome.storage.local.get(KEY))[KEY];
      return v && typeof v === 'object' ? (v as Record<string, AppControl[]>) : {};
    } catch {
      return {};
    }
  },
  async set(all) {
    await chrome.storage.local.set({ [KEY]: all }).catch(() => undefined);
  },
};

const norm = (name: string) => name.toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 80);

export function stateOf(c: AppControl, viewport?: { w: number; h: number }): ControlState {
  if (viewport && c.vw > 0 && c.vh > 0 && (Math.abs(viewport.w - c.vw) / c.vw > 0.03 || Math.abs(viewport.h - c.vh) / c.vh > 0.03)) return 'needs revalidation';
  if (c.misses > 0 && c.misses >= c.hits) return 'needs revalidation';
  return c.hits >= 2 ? 'verified' : 'discovered';
}

/** Records one pointer press: where it was aimed (fractions of the page), what it was for, and whether the picture changed. */
export async function recordControl(
  store: MemoryStore,
  origin: string,
  press: { name: string; fx: number; fy: number; changed: boolean; vw: number; vh: number },
  now = Date.now(),
): Promise<void> {
  const name = norm(press.name);
  if (!origin || !name || !(press.fx >= 0 && press.fx <= 1 && press.fy >= 0 && press.fy <= 1)) return;
  const all = await store.get();
  const list = (all[origin] ??= []);
  const found = list.find(c => c.name === name && Math.hypot(c.fx - press.fx, c.fy - press.fy) <= NEAR);
  if (found) {
    if (press.changed) { found.hits++; found.vw = press.vw; found.vh = press.vh; } else found.misses++;
    found.at = now;
  } else if (press.changed) {
    // The same name at a new place replaces the old record: the layout moved.
    const old = list.findIndex(c => c.name === name);
    const fresh: AppControl = { name, fx: press.fx, fy: press.fy, hits: 1, misses: 0, vw: press.vw, vh: press.vh, at: now };
    if (old >= 0) list[old] = fresh; else list.push(fresh);
  }
  list.sort((a, b) => b.at - a.at);
  all[origin] = list.slice(0, MAX_PER_APP);
  const origins = Object.keys(all);
  if (origins.length > MAX_APPS) {
    const newest = (o: string) => all[o]?.[0]?.at ?? 0;
    for (const o of origins.sort((x, y) => newest(x) - newest(y)).slice(0, origins.length - MAX_APPS)) delete all[o];
  }
  await store.set(all);
}

export async function controlsFor(store: MemoryStore, origin: string): Promise<AppControl[]> {
  return ((await store.get())[origin] ?? []).filter(c => c.hits > 0);
}

/** Records one key press and whether it changed the painted picture: a shortcut that worked is offered next run as "press X for Y". */
export async function recordKey(
  store: MemoryStore,
  origin: string,
  press: { name: string; keys: string; changed: boolean; vw: number; vh: number },
  now = Date.now(),
): Promise<void> {
  const name = norm(press.name);
  const keys = press.keys.trim().slice(0, 40);
  if (!origin || !name || !keys) return;
  const all = await store.get();
  const list = (all[origin] ??= []);
  const found = list.find(c => c.keys === keys && c.name === name);
  if (found) {
    if (press.changed) found.hits++; else found.misses++;
    found.at = now;
  } else if (press.changed) {
    list.push({ name, fx: 0, fy: 0, hits: 1, misses: 0, vw: press.vw, vh: press.vh, at: now, keys });
  }
  list.sort((a, b) => b.at - a.at);
  all[origin] = list.slice(0, MAX_PER_APP);
  await store.set(all);
}

/** The note: each remembered control with its place and state, to aim at directly and check against the page. Empty when nothing is known. */
export function renderControls(controls: readonly AppControl[], viewport?: { w: number; h: number }, limit = 60): string {
  const usable = controls.slice(0, limit);
  if (!usable.length) return '';
  const rows = usable.map(c => (c.keys ? `${c.name}: press ${c.keys} (${stateOf(c, undefined)})` : `${c.name}: at [${c.fx.toFixed(3)}, ${c.fy.toFixed(3)}] (${stateOf(c, viewport)})`));
  return `Controls the mouse found working earlier in this application (fractions of the page, for canvas at; "discovered" worked once, "verified" worked twice, "needs revalidation" failed lately or the window size changed). Aim at them directly instead of searching the interface again, and check the result as always; if the page looks different, look first.\n${rows.join('\n')}`;
}
