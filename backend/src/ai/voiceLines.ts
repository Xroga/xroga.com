/** Timed lines out of a speech receipt, for captions. Checked and bounded: a receipt that does not fit its recording gives none. */
export interface VoiceLine { start: number; end: number; text: string }

const LONGEST = 84, SECONDS = 6;
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Splits a long passage at its own word times, at a sentence end where one is near. */
function split(words: unknown, whole: VoiceLine): VoiceLine[] {
  if (whole.text.length <= LONGEST && whole.end - whole.start <= SECONDS) return [whole];
  const timed = (Array.isArray(words) ? words : []).flatMap((item: { word?: unknown; start?: unknown; end?: unknown } | null) =>
    item && typeof item.word === 'string' && finite(item.start) && finite(item.end) && item.end >= item.start ? [{ start: item.start, end: item.end, text: item.word }] : []);
  // Words that do not add up to the passage would lose or invent speech.
  const letters = (text: string) => text.replace(/\s+/g, '');
  if (!timed.length || letters(timed.map(word => word.text).join('')) !== letters(whole.text)) return [whole];
  const spaced = timed.some(word => /^\s/.test(word.text)), lines: VoiceLine[] = [];
  for (const word of timed) {
    const last = lines.at(-1), text = last ? last.text + (spaced || !/\s/.test(whole.text) ? '' : ' ') + word.text : '';
    const full = last && (text.trim().length > LONGEST || word.end - last.start > SECONDS || word.start - last.end > 1.5 || (/[.!?。？！।۔؟]["'”’)]?$/u.test(last.text) && last.text.length > LONGEST / 3));
    if (!last || full) lines.push({ ...word }); else { last.text = text; last.end = word.end; }
  }
  return lines.map(line => ({ ...line, text: line.text.trim() }));
}

export function voiceLines(segments: unknown, seconds: number): VoiceLine[] {
  if (!Array.isArray(segments) || segments.length > 400) return [];
  const lines: VoiceLine[] = [];
  let before = 0;
  for (const raw of segments) {
    const item = (raw ?? {}) as Record<string, unknown>;
    if (!finite(item.start) || !finite(item.end) || typeof item.text !== 'string' || item.start < before - 0.5 || item.end < item.start || item.end > seconds + 1) return [];
    before = item.start;
    const text = item.text.trim();
    // Repetition loops and words written over silence, by the thresholds the speech model's authors use.
    const looping = finite(item.compression_ratio) && item.compression_ratio > 2.4;
    const nothing = finite(item.no_speech_prob) && item.no_speech_prob > 0.6 && finite(item.avg_logprob) && item.avg_logprob < -1;
    if (!text || looping || nothing || item.end - item.start < 0.02) continue;
    lines.push(...split(item.words, { start: Math.max(0, item.start), end: Math.min(seconds, item.end), text }));
  }
  return lines.filter(line => line.text && line.end > line.start).map(line => ({ start: Math.round(line.start * 1000) / 1000, end: Math.round(line.end * 1000) / 1000, text: line.text }));
}
