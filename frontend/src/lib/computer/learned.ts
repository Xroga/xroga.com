/**
 * What this person's own finished work taught (idea: Microsoft cua_skill retrieves reusable action sequences): the steps that
 * worked, what failed first and what put it right, and how long it took. Kept on this browser only, wiped when the signed-in
 * user changes. It is advice for the model, never an order and never a limit.
 */
import type { Turn } from './agent';

export const LEARNED_KEY = 'xroga-computer-learned';
const MAX = 60;
type Store = Pick<Storage, 'getItem' | 'setItem'>;
interface Entry { request: string; steps: string[]; fixes?: string[]; ms?: number; asks?: number }

/** Words in any script, so a request in Hindi or Arabic is recognised as well. */
const words = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{M}\p{N}]{2,}/gu) ?? []);
const read = (store: Pick<Storage, 'getItem'>): Entry[] => {
  try { const value = JSON.parse(store.getItem(LEARNED_KEY) ?? '[]'); return Array.isArray(value) ? value : []; } catch { return []; }
};
const failed = (turn: Turn) => /^Failed:|"exit(?:Code)?":\s*-?[1-9]/.test(turn.result);
/** Finding out is done afresh each time; only what was done is worth keeping. */
const LOOKING = ['info', 'list', 'read', 'search', 'largest', 'duplicates', 'processes', 'windows', 'screen', 'see', 'look', 'ocr', 'displays', 'selfcheck', 'output', 'wait', 'kill'];
const text = (value: unknown, room: number) => String(value).replace(/\s+/g, ' ').slice(0, room);
const shape = (turn: Turn) => {
  const { path, command, window, name, target, task, to } = turn.args;
  const parts = [path, command, task, target, window, name, to].filter(item => typeof item === 'string' && item).map(item => text(item, 220));
  return `${turn.tool} ${parts.length ? parts.join(' | ') : text(JSON.stringify(turn.args), 160)}`;
};
const place = (turn: Turn) => String(turn.args.command ?? turn.args.path ?? turn.args.window ?? '');
/** The part of a failure that says why: the last line of a command's output, or the message itself. */
const why = (turn: Turn) => {
  let said = turn.result.replace(/^Failed:\s*/, '');
  try { said = String((JSON.parse(turn.result) as { output?: unknown }).output ?? said); } catch { /* a plain message */ }
  const lines = said.split('\n').map(line => line.trim()).filter(Boolean);
  return text(lines.findLast(line => /error|exception|failed|cannot|not found/i.test(line)) ?? lines.at(-1) ?? said, 200);
};

/** Remembers a finished task: how it was done and what had to be put right on the way. */
export function rememberRun(request: string, turns: Turn[], took: { ms?: number; asks?: number } = {}, store: Store = localStorage): boolean {
  const did = turns.filter(turn => !failed(turn) && !LOOKING.includes(turn.tool));
  const steps = [...new Set((did.length ? did : turns.filter(turn => !failed(turn) && turn.tool !== 'info')).map(shape))].slice(-12);
  if (turns.length < 2 || !steps.length) return false;
  const fixes = turns.flatMap((turn, index) => {
    if (!failed(turn) || turn.tool === 'info') return [];
    // What was done between the failure and the first time the same thing worked is what put it right.
    const worked = turns.findIndex((later, at) => at > index && !failed(later) && later.tool === turn.tool && place(later) === place(turn));
    const next = turns.slice(index + 1, worked < 0 ? undefined : worked).find(later => !failed(later) && !LOOKING.includes(later.tool)) ?? turns.slice(index + 1).find(later => !failed(later) && !LOOKING.includes(later.tool));
    if (!next) return [];
    const change = typeof next.args.new === 'string' ? `${shape(next)} with ${text(next.args.new, 200)}` : shape(next);
    return [`"${why(turn)}" (${shape(turn).slice(0, 120)}) was put right by: ${change}`];
  });
  const key = request.slice(0, 300);
  const entries = read(store);
  const before = entries.find(entry => entry.request === key);
  // The same request done quicker before stays the better example.
  if (before?.ms && took.ms && before.ms < took.ms) return true;
  const kept = entries.filter(entry => entry !== before);
  kept.unshift({ request: key, steps, ...(fixes.length ? { fixes: [...new Set(fixes)].slice(-5) } : {}), ...took });
  try { store.setItem(LEARNED_KEY, JSON.stringify(kept.slice(0, MAX))); return true; } catch { return false; }
}

/** Up to two earlier runs that resemble this request, written as notes for the model. Words that most requests share say little, rare ones much. */
export function learnedHints(request: string, store: Pick<Storage, 'getItem'> = localStorage): string[] {
  const own = words(request);
  const entries = read(store).map(entry => ({ entry, theirs: words(entry.request) }));
  if (own.size < 2 || !entries.length) return [];
  const weight = (word: string) => Math.log(1 + (entries.length + 1) / (1 + entries.filter(({ theirs }) => theirs.has(word)).length));
  const sum = (list: Iterable<string>) => [...list].reduce((total, word) => total + weight(word), 0);
  return entries
    .map(({ entry, theirs }) => { const shared = [...own].filter(word => theirs.has(word)); return { entry, shared: shared.length, score: sum(shared) / Math.min(sum(own), sum(theirs)) }; })
    .filter(item => item.shared >= 2 && item.score >= 0.4)
    .sort((a, b) => b.score - a.score || (a.entry.ms ?? Infinity) - (b.entry.ms ?? Infinity)).slice(0, 2)
    .map(({ entry }) => [
      `"${text(entry.request, 160)}" was finished${entry.ms ? ` in ${Math.max(1, Math.round(entry.ms / 1000))} s` : ''}${entry.asks ? ` with ${entry.asks} replies` : ''}.`,
      `What worked: ${entry.steps.join(' -> ')}`,
      ...(entry.fixes?.length ? [`What failed first: ${entry.fixes.join('; ')}`] : []),
    ].join('\n').slice(0, 2_900));
}
