/**
 * Timed lines of text. Times stay exact numbers until they are written out, so captions still match after cuts and
 * speed changes, and a rounded second never becomes "0:60".
 */
export interface Cue { start: number; end: number; text: string }
/** One stretch of a source, and where it begins in the finished file. */
export interface Placed { video: string; start: number; end: number; speed: number; at: number }

/** Lines of one source moved to where their words are heard in the finished file. Words that were cut out are left out. */
export function projectCues(cues: readonly Cue[], parts: readonly Placed[], video: string): Cue[] {
  const moved: Cue[] = [];
  for (const part of parts) {
    if (part.video !== video) continue;
    for (const cue of cues) {
      const start = Math.max(cue.start, part.start), end = Math.min(cue.end, part.end);
      // Less than half of a line is a leftover of a cut, not something a reader can use.
      if (end - start < Math.min(0.2, (cue.end - cue.start) / 2) || !cue.text.trim()) continue;
      moved.push({ start: part.at + (start - part.start) / part.speed, end: part.at + (end - part.start) / part.speed, text: cue.text.trim() });
    }
  }
  moved.sort((a, b) => a.start - b.start);
  const joined: Cue[] = [];
  for (const cue of moved) {
    const last = joined.at(-1);
    // The same line on both sides of a cut is one line.
    if (last && last.text === cue.text && cue.start - last.end < 0.05) last.end = Math.max(last.end, cue.end);
    else {
      if (last && last.end > cue.start) last.end = cue.start;
      joined.push({ ...cue });
    }
  }
  return joined.filter(cue => cue.end > cue.start);
}

function stamp(seconds: number, mark: ',' | '.'): string {
  const total = Math.max(0, Math.round(seconds * 1000)), two = (value: number) => String(value).padStart(2, '0');
  return `${two(Math.floor(total / 3_600_000))}:${two(Math.floor(total / 60_000) % 60)}:${two(Math.floor(total / 1000) % 60)}${mark}${String(total % 1000).padStart(3, '0')}`;
}

/** An arrow inside spoken text would end the time line of a caption file early. */
const safe = (text: string) => text.replace(/-->/g, '->').replace(/\s*\n\s*/g, ' ').trim();
const shown = (cues: readonly Cue[]) => cues.filter(cue => safe(cue.text) && Math.round(cue.end * 1000) > Math.round(cue.start * 1000));

export const toSrt = (cues: readonly Cue[]) => shown(cues).map((cue, i) => `${i + 1}\r\n${stamp(cue.start, ',')} --> ${stamp(cue.end, ',')}\r\n${safe(cue.text)}\r\n`).join('\r\n');
export const toVtt = (cues: readonly Cue[]) => `WEBVTT\n\n${shown(cues).map(cue => `${stamp(cue.start, '.')} --> ${stamp(cue.end, '.')}\n${safe(cue.text).replace(/&/g, '&amp;').replace(/</g, '&lt;')}\n`).join('\n')}`;

/** Only the words, a new line where the speaker paused. */
export const toText = (cues: readonly Cue[]) => shown(cues).map((cue, i, all) => (i && cue.start - all[i - 1]!.end > 1.5 ? '\n' : '') + safe(cue.text)).join('\n') + '\n';
const cell = (text: string) => `"${(/^[=+\-@\t]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
export const toCsv = (cues: readonly Cue[]) => ['start (s),end (s),text', ...shown(cues).map(cue => `${cue.start.toFixed(2)},${cue.end.toFixed(2)},${cell(safe(cue.text))}`)].join('\r\n') + '\r\n';

/** Splits text into lines no wider than `room`, at word ends of any language. */
export function wrapped(text: string, room: number, width: (line: string) => number): string[] {
  const pieces = typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? Array.from(new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text), piece => piece.segment)
    : text.split(/(\s+)/);
  const lines: string[] = [];
  let line = '';
  for (const piece of pieces) {
    if (line.trim() && width((line + piece).trim()) > room && piece.trim()) {
      // Closing punctuation stays with the word before it.
      if (/^[\p{P}]+$/u.test(piece)) { line += piece; continue; }
      lines.push(line.trim());
      line = '';
    }
    line += piece;
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}

/** Lines cut into groups of at most `most` words, in any language; each group is up for its share of the line's time. */
export function fewWords(cues: readonly Cue[], most: number): Cue[] {
  return cues.flatMap(cue => {
    const groups: string[] = [];
    let words = 0;
    for (const piece of 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'word' }).segment(cue.text.trim()) : cue.text.trim().split(/(\s+)/).map(segment => ({ segment, isWordLike: Boolean(segment.trim()) }))) {
      if (piece.isWordLike && words % most === 0) groups.push(words ? '' : groups.pop() ?? '');
      if (piece.isWordLike) words += 1;
      if (groups.length) groups[groups.length - 1] += piece.segment; else groups.push(piece.segment);
    }
    const parts = groups.map(group => group.trim()).filter(Boolean), total = parts.reduce((sum, part) => sum + part.length, 0);
    let at = cue.start;
    return parts.map(text => { const start = at; at += (cue.end - cue.start) * text.length / total; return { start, end: Math.min(cue.end, at), text }; });
  });
}

/** Lines joined into passages of about `seconds`, so the assistant reads speech with times without a time for every breath. */
export function passages(cues: readonly Cue[], seconds = 15): Cue[] {
  const joined: Cue[] = [];
  for (const cue of cues) {
    const last = joined.at(-1);
    if (last && cue.end - last.start <= seconds && cue.start - last.end < 2) { last.end = cue.end; last.text += ` ${cue.text}`; }
    else joined.push({ ...cue });
  }
  return joined;
}

/** Long passages without times inside them, cut into readable lines whose times follow the amount of text. */
export function evenLines(cues: readonly Cue[], longest = 84, seconds = 8): { lines: Cue[]; estimated: boolean } {
  let estimated = false;
  const lines = cues.flatMap(cue => {
    if (cue.end - cue.start <= seconds * 1.5) return [{ ...cue }];
    estimated = true;
    const pieces = cue.text.split(/(?<=[.!?。？！।۔؟])\s*/u).filter(Boolean).flatMap(sentence => wrapped(sentence, longest, line => line.length));
    const total = pieces.reduce((sum, piece) => sum + piece.length, 0);
    let at = cue.start;
    return pieces.map(piece => { const start = at; at += (cue.end - cue.start) * piece.length / total; return { start, end: Math.min(cue.end, at), text: piece }; });
  });
  return { lines, estimated };
}
