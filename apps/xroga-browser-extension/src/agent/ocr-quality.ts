// How good a text recognition read is, so a read that came back as junk is tried again instead of being trusted. A worn-out or half-started recognition worker can return several lines
// whose confidence is all very low (the join in parse_screen then drops every one of them and labels no region). Pure.
import type { OcrResult } from './ocr-format';

/** The confidence below which a recognised line or word is not used as a label (the same bar parse_screen applies). */
export const OCR_MIN_CONFIDENCE = 30;

/** How much trustworthy text a read holds: the letters in its lines that reach the confidence bar. */
export function readScore(read: OcrResult): number {
  let score = 0;
  for (const l of read.lines) {
    if (l.confidence < OCR_MIN_CONFIDENCE) continue;
    score += l.text.replace(/\s+/g, '').length;
  }
  return score;
}

/** True when at least one line is readable with the confidence needed to use it. */
export function readIsUsable(read: OcrResult): boolean {
  return readScore(read) > 0;
}

/** The read with the most trustworthy text; on a tie the earliest one. */
export function bestRead(reads: OcrResult[]): OcrResult {
  let best = reads[0]!;
  let bestScore = readScore(best);
  for (const r of reads.slice(1)) {
    const s = readScore(r);
    if (s > bestScore) {
      best = r;
      bestScore = s;
    }
  }
  return best;
}
