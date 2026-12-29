import { RULES_NOTE, standingRules } from './standingRules.js';

export interface HistoryTurn { role: 'user' | 'assistant'; content: string }

// The model reads a million tokens at about three cents a million, so a long chat keeps its detail: roughly 30,000 tokens
// of the newest turns word for word (about a tenth of a cent a turn), and a fuller line for each older one. Folding much
// earlier made "as I said above" lose what was said (studied: mini-swe-agent keeps everything until the window is 90% full).
const RECENT_BUDGET = 120_000;
const START_TURNS = 2;
const START_CHARS = 20_000;
const DIGEST_LINE = 400;
// What the person asked is kept longer than what was answered: their words are what a later turn points back to.
const DIGEST_ASKED = 2_000;
const DIGEST_BUDGET = 30_000;

/**
 * A chat can run for as long as the person likes. The newest turns always go to the model word for word, up to a size
 * budget; what is older is folded into one short note that keeps how the chat began and one line per older turn, so
 * nothing from the start is forgotten and the request never grows without bound. No model call: this is deterministic.
 */
export function condenseHistory(history: readonly HistoryTurn[], recentBudget = RECENT_BUDGET): HistoryTurn[] {
  const turns = history.filter(turn => turn.content.trim());
  let used = 0;
  let from = turns.length;
  while (from > 0) {
    const size = turns[from - 1]!.content.length;
    if (used + size > recentBudget && turns.length - from >= 2) break;
    used += size;
    from -= 1;
  }
  // Never start the verbatim part on an answer without its question.
  if (from > 0 && from < turns.length && turns[from]!.role === 'assistant') from -= 1;
  if (from <= 0) return turns.map(turn => ({ ...turn }));

  const older = turns.slice(0, from);
  const start = older.slice(0, START_TURNS).map(turn => `${turn.role === 'user' ? 'Person' : 'You'}: ${turn.content.slice(0, START_CHARS)}`);
  const middle = older.slice(START_TURNS).map(turn => `- ${turn.role === 'user' ? 'Person' : 'You'}: ${turn.content.replace(/\s+/g, ' ').slice(0, turn.role === 'user' ? DIGEST_ASKED : DIGEST_LINE)}`);
  let digest = middle.join('\n');
  if (digest.length > DIGEST_BUDGET) digest = `${digest.slice(0, DIGEST_BUDGET / 2)}\n…\n${digest.slice(-DIGEST_BUDGET / 2)}`;
  const rules = standingRules(older.filter(turn => turn.role === 'user').map(turn => turn.content));
  const note = [
    'Earlier in this same chat, folded to keep the conversation short. It is this chat only, never another one.',
    start.length ? `How it began:\n${start.join('\n')}` : '',
    rules.length ? `${RULES_NOTE}\n${rules.map(rule => `- ${rule}`).join('\n')}` : '',
    digest ? `What followed, one line each:\n${digest}` : '',
    'The recent turns follow in full. If the person points back to something earlier, use this note.',
  ].filter(Boolean).join('\n\n');
  return [{ role: 'user', content: note }, { role: 'assistant', content: 'Understood. I have the whole chat in mind.' }, ...turns.slice(from).map(turn => ({ ...turn }))];
}
