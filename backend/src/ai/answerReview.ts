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

const fences = (text: string) => (text.match(/^[ \t]{0,8}(?:```|~~~)/gm) ?? []).length;

/** The corrected answer when it is safe to use, otherwise the first answer. */
export function chooseReviewedAnswer(draft: string, review: string | undefined, finishReason: string | null | undefined): string {
  const revised = review?.trim() ?? '';
  if (finishReason !== 'stop' || !revised || /^keep[.!]?$/i.test(revised)) return draft;
  // A reply that lost most of the answer, broke a block or talks about the check is not a correction.
  if (revised.length < draft.trim().length * 0.5 || fences(revised) % 2 !== 0 || /^(?:keep\b|here(?:'s| is) the (?:corrected|revised))/i.test(revised)) return draft;
  return revised;
}
