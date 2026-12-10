// One path from a request to the capability that answers it. The agent has dozens of tools and `diagnostics` kinds; a model facing that menu reaches for what it knows (a page script, a
// screenshot, DevTools) and misses the tool that holds the evidence. This reads the person's request ON THE DEVICE, scores it against the descriptions of every tool and every
// `diagnostics` kind (inverse-document-frequency weighted word overlap: no keyword table per topic, the words come from the descriptions the model is shown), and returns the few
// capabilities that fit, as a short note for the run. A hint, never a rule: nothing is blocked or forced, and a request that fits nothing gets no note.
import { DIAGNOSTIC_KINDS } from '@src/browser-control/protocol/diagnostic-kinds';
import type { AgentTool } from './tools';
import { FIND_COLOR_TOOL } from './pixels';
import { OCR_TOOL } from './ocr-format';
import { FIND_IMAGE_TOOL } from './template-match';
import { PARSE_SCREEN_TOOL } from './screen-parse';

export interface CapabilityEntry {
  /** What the model calls: `diagnostics kind tracking`, `form_model`. */
  call: string;
  text: string;
}

export interface ToolLike {
  name: string;
  description: string;
}

/** Tools every run uses without being told. */
const CORE = new Set(['snapshot', 'find', 'read', 'screenshot', 'click', 'set', 'type', 'press', 'hover', 'drag', 'scroll', 'wait', 'navigate', 'tabs', 'done', 'ask_user', 'fill_form', 'upload', 'handle_dialog', 'canvas', 'plan', 'batch']);

const STOP = new Set(
  'the and for with that this from your you are was were has have had not but can could should would will its into out all any about over per via use using used then than them they their there here what when where which while who how why does did doing done get got make made need needs want wants please tell show give find check see look let page site web website tab browser chrome'.split(' '),
);

export function words(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.toLowerCase().split(/[^a-z0-9]+/)) {
    if (raw.length < 3 || STOP.has(raw)) continue;
    // a light stem: pixels/pixel, fired/fire, tracking/track
    const w = raw.replace(/(ing|ed|es|s)$/, '');
    out.push(w.length >= 3 ? w : raw);
  }
  return out;
}

/** Every tool outside the core, and every diagnostics kind, as one entry. */
export function capabilityEntries(tools: readonly ToolLike[]): CapabilityEntry[] {
  const entries: CapabilityEntry[] = [];
  for (const t of tools) {
    if (CORE.has(t.name)) continue;
    if (t.name === 'diagnostics') {
      for (const [kind, text] of Object.entries(DIAGNOSTIC_KINDS)) entries.push({ call: `diagnostics kind ${kind}`, text: `${kind} ${text}` });
      continue;
    }
    entries.push({ call: t.name, text: `${t.name.replace(/_/g, ' ')} ${t.description}` });
  }
  return entries;
}

/** The entries that fit the request best, strongest first. */
export function matchCapabilities(request: string, entries: readonly CapabilityEntry[], options: { limit?: number; minScore?: number } = {}): Array<CapabilityEntry & { score: number }> {
  const want = new Set(words(request));
  if (!want.size || !entries.length) return [];
  const docs = entries.map(e => new Set(words(e.text)));
  const df = new Map<string, number>();
  for (const d of docs) for (const w of d) df.set(w, (df.get(w) ?? 0) + 1);
  const idf = (w: string) => Math.log(1 + entries.length / (df.get(w) ?? 1));
  const scored = entries.map((e, i) => {
    let score = 0;
    const shared: string[] = [];
    for (const w of want) if (docs[i]!.has(w)) { score += idf(w); shared.push(w); }
    // One shared word is a coincidence unless it is the capability's own name (cookies, tracking, emulate, stack): two words, or the name, or nothing.
    const own = new Set(words(e.call));
    if (shared.length < 2 && !shared.some(w => own.has(w))) score = 0;
    // long descriptions match more words by chance: damp by length
    return { ...e, score: score / Math.sqrt(1 + docs[i]!.size / 12) };
  });
  const top = scored.filter(s => s.score >= (options.minScore ?? 1.6)).sort((a, b) => b.score - a.score);
  // only what is close to the best fit: a weak third match is noise the model would have to read past
  const best = top[0]?.score ?? 0;
  return top.filter(s => s.score >= best * 0.6).slice(0, options.limit ?? 5);
}

/** The note for the run: which capabilities fit this request and why they beat improvising. Empty when nothing fits. */
export function capabilityNote(request: string, tools: readonly ToolLike[]): string {
  const hits = matchCapabilities(request, capabilityEntries(tools));
  if (!hits.length) return '';
  const first = (s: string) => (s.split(/[.;(]/)[0] ?? s).trim().slice(0, 110);
  // Network evidence is recorded from the first diagnostics call on the tab: say so once, so that call is made BEFORE the reload instead of costing a turn to find out.
  const recorded = hits.some(h => /^diagnostics kind (tracking|trace|network|console|endpoints|request|weight|issues|places)\b/.test(h.call));
  return [
    'Every tool and capability is yours to use, in any order and any number of times; nothing here limits you. Shortcuts that often answer a request like this one fastest (they read what the browser already holds):',
    ...hits.map(h => `- ${h.call}: ${first(h.text.replace(/^\S+\s+/, ''))}`),
    ...(recorded ? ['diagnostics records a tab from its first call: call it once on the tab BEFORE the page loads or reloads (it answers "recording started"), then load or reload, then call it again with the kind you need.'] : []),
  ].join('\n');
}

/**
 * Tools that are not in every run's list (they add to the prompt, and a run that never meets a picture does not need them) but must never be out of reach: the picture tools. They were
 * offered only after a page observation happened to contain the word "canvas"; a request to read the text of an image, find an icon, or pick a colour never got them. Now a request that
 * fits one of them starts the run with it.
 */
export const ON_DEMAND_TOOLS: readonly AgentTool[] = [OCR_TOOL, FIND_IMAGE_TOOL, FIND_COLOR_TOOL, PARSE_SCREEN_TOOL];

/** The on-demand tools this request fits, not already in the list. */
export function onDemandFor(request: string, have: readonly ToolLike[]): AgentTool[] {
  const names = new Set(have.map(t => t.name));
  const pool = ON_DEMAND_TOOLS.filter(t => !names.has(t.name));
  const hits = matchCapabilities(request, pool.map(t => ({ call: t.name, text: `${t.name.replace(/_/g, ' ')} ${t.description}` })), { limit: 4, minScore: 1.2 });
  const want = new Set(hits.map(h => h.call));
  return pool.filter(t => want.has(t.name));
}

/**
 * What to try when a capability keeps failing: the other capabilities that fit the request, so the next move is chosen from what fits instead of improvised. Empty when nothing else fits.
 * `reason` is the stall's own sentence, which names the tool that failed.
 */
export function alternativesNote(request: string, tools: readonly ToolLike[], reason: string): string {
  const failed = new Set(tools.map(t => t.name).filter(name => new RegExp(`(^|[^a-z_])${name}([^a-z_]|$)`).test(reason)));
  const hits = matchCapabilities(request, capabilityEntries(tools.filter(t => !failed.has(t.name))), { limit: 3 });
  if (!hits.length) return '';
  const first = (s: string) => (s.split(/[.;(]/)[0] ?? s).trim().slice(0, 100);
  return ['Everything stays available to you. Some other routes that may work better here:', ...hits.map(h => `- ${h.call}: ${first(h.text.replace(/^\S+\s+/, ''))}`)].join('\n');
}
