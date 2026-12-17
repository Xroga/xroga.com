// `page_changes`: what changed on a page since the last time it was checked on this computer, as lines added and removed. The idea is Firecrawl's change tracking
// (new / same / changed with a diff against the previous scrape; AGPL, so none of its code is used): the last text of each page is kept here, in the browser's own
// storage, and the next check compares against it. Prices, stock, openings, terms: "is it different from last time" without reading the whole page again. Nothing leaves
// the device; the page text is untrusted and is shown to the model inside the usual boundary.
import { visibleText } from './visible-text';

export const PAGE_CHANGES_KEY = 'xroga_page_changes_v1';
const MAX_PAGES = 40;
const MAX_CHARS = 80_000;
const SHOW = 30;

export interface PageSnapshot { at: number; text: string }
type Store = Record<string, PageSnapshot>;

/** One line per row of text, without the element references a snapshot adds (they differ visit to visit and are not content). */
export function normalise(text: string): string[] {
  return visibleText(text)
    .replace(/\[(?:e|ref=)?\d+\]/g, '')
    .split('\n')
    .map(l => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

/** Lines new in `now` and lines gone from `before`, counting repeats (a line shown twice that is now shown once is one removal). */
export function diffLines(before: string[], now: string[]): { added: string[]; removed: string[] } {
  const count = (lines: string[]) => lines.reduce((m, l) => m.set(l, (m.get(l) ?? 0) + 1), new Map<string, number>());
  const a = count(before), b = count(now);
  const added: string[] = [], removed: string[] = [];
  for (const l of now) { const left = a.get(l) ?? 0; if (left > 0) a.set(l, left - 1); else added.push(l); }
  for (const l of before) { const left = b.get(l) ?? 0; if (left > 0) b.set(l, left - 1); else removed.push(l); }
  return { added, removed };
}

export const pageKey = (url: string): string => url.split('#')[0]!;

async function load(): Promise<Store> {
  try { return ((await chrome.storage.local.get(PAGE_CHANGES_KEY))[PAGE_CHANGES_KEY] as Store | undefined) ?? {}; } catch { return {}; }
}
async function save(store: Store): Promise<void> {
  const keys = Object.keys(store);
  if (keys.length > MAX_PAGES) for (const k of keys.sort((x, y) => store[x]!.at - store[y]!.at).slice(0, keys.length - MAX_PAGES)) delete store[k];
  await chrome.storage.local.set({ [PAGE_CHANGES_KEY]: store });
}

export async function checkPage(url: string, text: string, keep = true, now = Date.now()): Promise<{ status: 'new' | 'same' | 'changed'; added: string[]; removed: string[]; since?: number; lines: number }> {
  const lines = normalise(text);
  const joined = lines.join('\n').slice(0, MAX_CHARS);
  const store = await load();
  const key = pageKey(url);
  const prev = store[key];
  const kept = joined.split('\n');
  const result = !prev
    ? { status: 'new' as const, added: [] as string[], removed: [] as string[], lines: kept.length }
    : (() => {
        const d = diffLines(prev.text.split('\n'), kept);
        return { status: d.added.length || d.removed.length ? ('changed' as const) : ('same' as const), ...d, since: prev.at, lines: kept.length };
      })();
  if (keep) { store[key] = { at: now, text: joined }; await save(store); }
  return result;
}

export async function forgetPage(url?: string): Promise<number> {
  const store = await load();
  const keys = url ? [pageKey(url)].filter(k => k in store) : Object.keys(store);
  for (const k of keys) delete store[k];
  await chrome.storage.local.set({ [PAGE_CHANGES_KEY]: store });
  return keys.length;
}

export function renderChange(url: string, r: Awaited<ReturnType<typeof checkPage>>, keep: boolean): string {
  const when = r.since ? ` (last kept ${new Date(r.since).toISOString().slice(0, 16).replace('T', ' ')} UTC)` : '';
  if (r.status === 'new') return `${pageKey(url)}: first time this page is checked, ${r.lines} lines ${keep ? 'kept' : 'read'}. Check it again later to see what changed.`;
  if (r.status === 'same') return `${pageKey(url)}: unchanged since the last check${when}.`;
  const cut = (xs: string[]) => xs.slice(0, SHOW).map(l => `  ${l.slice(0, 200)}`).join('\n') + (xs.length > SHOW ? `\n  … and ${xs.length - SHOW} more` : '');
  return [`${pageKey(url)}: changed since the last check${when}: ${r.added.length} lines added, ${r.removed.length} removed.`, r.added.length ? `Added:\n${cut(r.added)}` : '', r.removed.length ? `Removed:\n${cut(r.removed)}` : ''].filter(Boolean).join('\n');
}

export const PAGE_CHANGES_TOOL = {
  name: 'page_changes',
  source: 'agent' as const,
  group: 'working' as const,
  description:
    'What changed on the page open in the task tab since the last time it was checked on this computer: lines added and removed (prices, stock, openings, terms). The first check keeps the page and reports nothing to compare; each later check compares and keeps the new text. keep false compares without replacing what is kept; action forget removes what is kept for this page. Dynamic parts (counters, ads, timestamps) show as changes: judge them.',
  parameters: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['check', 'forget'] },
      keep: { type: 'boolean', description: 'Replace the kept copy with this one (default true)' },
    },
    additionalProperties: false,
  },
};
