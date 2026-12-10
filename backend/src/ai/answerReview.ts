// Not used: answers are no longer read back by a second model pass (owner rule, 2026-12-11). Kept because an earlier mission record names it.
/**
 * An optional second check of a finished written answer against the request: nothing unasked, nothing asked left out,
 * and everything worth seeing pictured. It is switched on per account while its added time and cost are measured, and
 * it can never lose an answer: whenever the check fails or returns something unsafe, the first answer is kept.
 */
export function answerReviewEnabled(userId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const allowed = (env.XROGA_ANSWER_REVIEW_USERS ?? '').split(',').map(item => item.trim()).filter(Boolean);
  return allowed.includes(userId);
}

export const ANSWER_REVIEW_REQUEST = 'Check your answer above against my request, as a strict editor. Remove every section, block or closing line I did not ask for and do not need. Add anything I asked for that is missing, and the photo blocks the picture rules call for. Keep correct content, figures, evidence numbers and block formats exactly as they are. If nothing needs to change, reply with the single word KEEP. Otherwise reply with the complete corrected answer only, with no comment about the changes.';

/**
 * A calculator that works something out is checked for every account: a wrong formula is shown to the reader as
 * a fact. A calculator that only converts one price has nothing to get wrong and is not checked.
 */
const CALCULATOR_BLOCK = /^[ \t]{0,8}```calculator[^\n]*\n[\s\S]*?^[ \t]{0,8}```/gm;
const resultLines = (block: string) => block.split('\n').filter(line => /^\s*=/.test(line)).length;

export function needsCalculatorReview(answer: string): boolean {
  return (answer.match(CALCULATOR_BLOCK) ?? []).reduce((total, block) => total + resultLines(block), 0) > 1;
}

/** The check is a short, separate task: it needs none of the writing instructions, which keeps it quick and cheap. */
export const CALCULATOR_REVIEW_SYSTEM = 'You check calculators. A calculator block holds input lines "name | Label | starting value | unit" and result lines "= name | Label | formula | unit". Live price inputs, starting values taken from the research in the request, and a word list in the unit place are valid and stay exactly as written.';

export const CALCULATOR_REVIEW_REQUEST = 'Check only the calculator in your answer above, as a strict expert in its subject who trusts nothing in it. For every result line: is this the real definition or formula for what its label says, following any method the research states (put a break-even value back into the profit: it must give exactly zero), does the unit come out right, are the starting values and built in constants true for this thing (never confuse a rated output or capacity with what it consumes), and is the result at those values believable in real life. Fix what is wrong and change nothing that is right. If every line is right, reply with the single word KEEP. Otherwise reply with only the corrected calculator blocks.';

/** The answer with its calculator blocks replaced by the corrected ones; anything doubtful keeps the first answer. */
export function applyCalculatorReview(draft: string, review: string | undefined, finishReason: string | null | undefined): string {
  const before = draft.match(CALCULATOR_BLOCK) ?? [];
  const after = review?.match(CALCULATOR_BLOCK) ?? [];
  if (finishReason !== 'stop' || after.length !== before.length) return draft;
  // A correction that lost most of a calculator's results is not a correction.
  if (after.some((block, i) => resultLines(block) < Math.ceil(resultLines(before[i]!) * 0.7))) return draft;
  let at = 0;
  return draft.replace(CALCULATOR_BLOCK, () => after[at++]!);
}

const fences = (text: string) => (text.match(/^[ \t]{0,8}(?:```|~~~)/gm) ?? []).length;

/** The corrected answer when it is safe to use, otherwise the first answer. */
export function chooseReviewedAnswer(draft: string, review: string | undefined, finishReason: string | null | undefined): string {
  const revised = review?.trim() ?? '';
  if (finishReason !== 'stop' || !revised || /^keep[.!]?$/i.test(revised)) return draft;
  // A reply that lost most of the answer, broke a block or talks about the check is not a correction.
  if (revised.length < draft.trim().length * 0.5 || fences(revised) % 2 !== 0 || /^(?:keep\b|here(?:'s| is) the (?:corrected|revised))/i.test(revised)) return draft;
  return revised;
}
