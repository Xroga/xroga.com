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
export function needsCalculatorReview(answer: string): boolean {
  const results = [...answer.matchAll(/^[ \t]{0,8}```calculator[^\n]*\n([\s\S]*?)^[ \t]{0,8}```/gm)]
    .flatMap(block => block[1]!.split('\n').filter(line => /^\s*=/.test(line)));
  return results.length > 1;
}

export const CALCULATOR_REVIEW_REQUEST = 'Check only the calculator in your answer above, as a strict expert in its subject who trusts nothing in it. For every result line: is this the real definition or formula for what its label says (put a break-even value back into the profit: it must give exactly zero), does the unit come out right, are the starting values and built in constants true for this thing (never confuse a rated output or capacity with what it consumes), and is the result at those values believable in real life. Fix what is wrong, change nothing that is right, and keep the block format. If every line is right, reply with the single word KEEP. Otherwise reply with the complete corrected answer only, with no comment about the changes.';

const fences = (text: string) => (text.match(/^[ \t]{0,8}(?:```|~~~)/gm) ?? []).length;

/** The corrected answer when it is safe to use, otherwise the first answer. */
export function chooseReviewedAnswer(draft: string, review: string | undefined, finishReason: string | null | undefined): string {
  const revised = review?.trim() ?? '';
  if (finishReason !== 'stop' || !revised || /^keep[.!]?$/i.test(revised)) return draft;
  // A reply that lost most of the answer, broke a block or talks about the check is not a correction.
  if (revised.length < draft.trim().length * 0.5 || fences(revised) % 2 !== 0 || /^(?:keep\b|here(?:'s| is) the (?:corrected|revised))/i.test(revised)) return draft;
  // A correction that dropped the calculator is not a correction.
  if (draft.includes('```calculator') && !revised.includes('```calculator')) return draft;
  return revised;
}
