/**
 * A reply that has begun to repeat itself without end. Live on 2026-12-25 one step of a computer task wrote 1,156,549 characters of the same
 * words over 24 minutes, until its output limit ended it, while the person watched "thinking" and the task stood still. Nothing in it could
 * be used. It is not a limit on length: a long file or scene never says the same thing for this long.
 */
const SAME = 12_000;
/** The longest piece that is looked for as the one repeated. */
const PIECE = 2_000;
/** How much more is written between two looks. */
const EVERY = 4_000;

/** True when the end of the text is one short piece said over and over. */
export function repeatsItself(text: string): boolean {
  if (text.length < SAME) return false;
  const tail = text.slice(-SAME);
  // The last words found once more just before are how long the repeated piece is.
  const last = tail.slice(-40), before = tail.lastIndexOf(last, SAME - 41);
  const piece = before < 0 ? 0 : SAME - 40 - before;
  return piece > 0 && piece <= PIECE && tail.slice(piece) === tail.slice(0, SAME - piece);
}

export const RUNAWAY = 'MODEL_REPEATS_ITSELF';
export const isRunaway = (error: unknown): boolean => (error as { code?: unknown } | null)?.code === RUNAWAY;

/** Watches one stream. Call it with the text so far; it throws as soon as the reply only repeats itself. */
export function runawayGuard(): (text: string) => void {
  let looked = 0;
  return text => {
    if (text.length - looked < EVERY) return;
    looked = text.length;
    if (repeatsItself(text)) throw Object.assign(new Error('The model began to repeat itself without end.'), { code: RUNAWAY, status: 502 });
  };
}
