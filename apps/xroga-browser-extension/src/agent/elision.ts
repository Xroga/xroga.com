// The check before every request, and step 1 of context management. Pure: the threshold of a model, and which stored
// texts step 1 replaces with stubs. The loop stores each replacement as a `context_edit` entry, so the model sees the
// same history before and after a restart.
import { requestOutputLimit } from '@src/llm';
import type { ModelProfile } from '@src/llm';
import type { Entry, EntryOf } from '@src/store/types';
import { messageEntries } from './context';

/** The share of the window a request may fill before the steps run, by window size (as in WebBrain). */
export function ratioFor(window: number): number {
  if (window <= 32_768) return 0.65;
  if (window <= 65_536) return 0.7;
  if (window <= 131_072) return 0.75;
  return 0.8;
}

/** Past this the request cannot be sent: the window less the output limit counted (at most a quarter). */
export function hardLimit(profile: ModelProfile, window = profile.contextWindow): number {
  return window - Math.min(requestOutputLimit(profile), Math.floor(window / 4));
}

/** `min(ratio × window, window − output limit)`, in tokens. */
export function contextThreshold(profile: ModelProfile, window = profile.contextWindow): number {
  return Math.min(Math.floor(ratioFor(window) * window), hardLimit(profile, window), window > BIG_WINDOW ? SPEED_CEILING_TOKENS : Infinity);
}

/**
 * A very large window is room, not a goal. Measured on this model's real runs (2026-12-20, 216 turns): a turn with 30 to 200 thousand tokens in the request took a median 15 to 17 seconds,
 * one with over 200 thousand took 32, and over a third of all turns were in that last group because compaction waited for 80 percent of a one-million window. Compaction starts at this size
 * instead, so a long task keeps its speed; what it replaces is summarised, and the newest part stays whole.
 */
export const SPEED_CEILING_TOKENS = 100_000;
// Lowered from 180,000 after 447 live product turns (2026-12-20 to 22), by actual input tokens: at none, under 60 thousand took a median 11.5 s, 60 to 120 thousand
// 12.6 s, 120 to 200 thousand 20.6 s and over 200 thousand 32.9 s (the server's own work and the upload grow with the request: 850 KB at the top). The estimate here
// (characters / 4) reads about 15% under the provider's count, so 100,000 estimated is about 115,000 real: the last size band that stays fast.
const BIG_WINDOW = 300_000;

/** Step 1 runs only when it saves at least this many tokens, unless the request is over the threshold. */
export function elisionChunk(window: number): number {
  return Math.max(1_000, Math.floor(window * 0.05));
}

/**
 * Speed: every model turn re-reads the whole request, so each token of stale history costs time on every later turn (measured: about 38,000 input tokens a turn and 8 to 11
 * seconds a turn on a canvas run, none of it cached). Old page payloads are therefore stubbed from this size on, not only from half the window. Receipts and the
 * user's own words stay, and the newest payload per tab is never touched.
 */
export const EAGER_ELISION_TOKENS = 16_000;

/** The request size from which step 1 may run: the eager size, or half the threshold when that is smaller. */
export function elisionStart(threshold: number): number {
  return Math.min(Math.floor(threshold / 2), EAGER_ELISION_TOKENS);
}

/** The saving that makes a step 1 pass worth its rebuild: at most 1,500 tokens, whatever the window. */
export function elisionWorth(window: number): number {
  return Math.min(elisionChunk(window), 1_500);
}

export interface Elision {
  targetId: string;
  replacement: string;
  /** Characters saved. */
  saved: number;
}

// The fixed line before a boundary, the boundary and its content.
const BOUNDARY =
  /(?:The text between the page-content markers[^\n]*\n)?<<<page-content (\w+)[^\n]*>>>[\s\S]*?<<<end-page-content \1>>>/g;

export function pageStub(tabId: number | string, rev: number | string): string {
  return `[tab ${tabId} rev ${rev}: page content elided]`;
}

/** A tool result's text with its page payload replaced by the stub; the receipt lines outside it stay word for word. */
export function elideText(text: string, stub: string): string {
  return text.replace(BOUNDARY, stub);
}

interface StoredPage {
  page?: { tabId?: number; rev?: number };
}

/**
 * What step 1 replaces: outlines, `read` content and diffs older than the newest one per tab, and content attached to a
 * user message older than the newest one. Receipts and the user's own words stay.
 */
export function planElision(branch: Entry[]): Elision[] {
  const entries = messageEntries(branch);
  const edited = new Set(
    branch.filter(e => e.type === 'context_edit').map(e => (e as EntryOf<'context_edit'>).targetId),
  );
  const out: Elision[] = [];
  const newestPerTab = new Set<string>();
  const users = entries.filter(e => e.message.role === 'user' && !e.appOwned);
  const newestUser = users.at(-1)?.id;
  for (let i = entries.length - 1; i >= 0; i--) {
    const e = entries[i];
    const m = e.message;
    if (m.role === 'tool') {
      const part = m.parts.find(p => p.type === 'tool-result');
      if (!part || part.type !== 'tool-result' || !part.text.includes('<<<page-content ')) continue;
      const page = (e.result as StoredPage | undefined)?.page;
      // Only a page can be stubbed: its tab can be read again. A result with no tab (a search list, an API read, fetched pages)
      // is data the run gathered and cannot get back by looking; it stays whole until compaction summarises the history.
      if (page?.tabId === undefined) continue;
      const tab = String(page.tabId);
      if (edited.has(e.id)) {
        newestPerTab.add(tab);
        continue;
      }
      if (!newestPerTab.has(tab)) {
        newestPerTab.add(tab);
        continue;
      }
      const replacement = elideText(part.text, pageStub(tab, page?.rev ?? '?'));
      if (replacement.length < part.text.length) {
        out.push({ targetId: e.id, replacement, saved: part.text.length - replacement.length });
      }
    } else if (m.role === 'user' && e.id !== newestUser && !edited.has(e.id)) {
      const attached = m.parts.filter(p => p.type === 'text' && p.attached);
      if (!attached.length) continue;
      const first = attached[0] as { attached: { kind: string; label: string } };
      const stub =
        first.attached.kind === 'outline'
          ? `[${first.attached.label}: page content elided]`
          : `[${first.attached.kind} ${first.attached.label}: content elided]`;
      const size = attached.reduce((n, p) => n + (p as { text: string }).text.length, 0);
      if (size > stub.length * attached.length) {
        out.push({ targetId: e.id, replacement: stub, saved: size - stub.length * attached.length });
      }
    }
  }
  return out.reverse();
}
