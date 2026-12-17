/**
 * Playbooks learned from this person's own successful runs (idea: Microsoft cua_skill retrieves reusable action
 * sequences). Only what worked, only on this browser, wiped when the signed-in user changes. A hint is advice for the
 * model, never an instruction to repeat steps blindly.
 */
import type { Turn } from './agent';

export const LEARNED_KEY = 'xroga-computer-learned';
const MAX = 30;
interface Entry { request: string; steps: string[] }

const words = (text: string) => new Set((text.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []));
const read = (store: Pick<Storage, 'getItem'>): Entry[] => {
  try { const value = JSON.parse(store.getItem(LEARNED_KEY) ?? '[]'); return Array.isArray(value) ? value : []; } catch { return []; }
};
const shape = (turn: Turn) => `${turn.tool} ${JSON.stringify(turn.args).slice(0, 140)}`;

/** Remembers a finished task that went straight: several actions, none of them failed. */
export function rememberRun(request: string, turns: Turn[], store: Pick<Storage, 'getItem' | 'setItem'> = localStorage): boolean {
  const worked = turns.filter(turn => !/^Failed:|"exit(?:Code)?":\s*-?[1-9]/.test(turn.result));
  if (turns.length < 2 || worked.length !== turns.length) return false;
  const entries = read(store).filter(entry => entry.request !== request.slice(0, 300));
  entries.unshift({ request: request.slice(0, 300), steps: turns.slice(0, 12).map(shape) });
  try { store.setItem(LEARNED_KEY, JSON.stringify(entries.slice(0, MAX))); return true; } catch { return false; }
}

/** Up to two earlier runs that resemble this request, written as notes for the model. */
export function learnedHints(request: string, store: Pick<Storage, 'getItem'> = localStorage): string[] {
  const own = words(request);
  if (own.size < 2) return [];
  return read(store)
    .map(entry => { const theirs = words(entry.request); let shared = 0; for (const word of own) if (theirs.has(word)) shared += 1; return { entry, score: shared / Math.max(own.size, theirs.size) }; })
    .filter(item => item.score >= 0.5)
    .sort((a, b) => b.score - a.score).slice(0, 2)
    .map(({ entry }) => `A similar earlier task ("${entry.request.slice(0, 120)}") went straight with: ${entry.steps.join(' -> ')}. Use it as a hint, check it still fits, and do not repeat steps that are not needed.`);
}
