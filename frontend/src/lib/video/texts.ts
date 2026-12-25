/**
 * Attached text files that media work uses whole: colour tables (.cube) and subtitles (.srt, .vtt, .ass). They stay in this
 * tab under their own names, so an edit names the file instead of repeating thousands of lines. Xroga's own readers.
 */
import type { Cue } from './cues';

/** A table that says which colour each colour becomes: `size` steps for red, green and blue, red running fastest. */
export interface ColourTable { size: number; values: Float32Array; low: [number, number, number]; high: [number, number, number]; flat: boolean }

/** Subtitles of the kind that carries its own looks. */
export const isAss = (text: string) => /^\s*\[(?:Events|V4\+? Styles)\]/im.test(text);
export const isMediaText = (file: Pick<File, 'name'>): boolean => /\.(cube|srt|vtt|ass|ssa)$/i.test(file.name);

const kept = new Map<string, { text: string; print: string }>();
const keyOf = (name: string) => name.trim().normalize('NFKC').toLowerCase();
export function keepText(name: string, text: string): void {
  let print = 5381;
  for (let i = 0; i < text.length; i += 1) print = (Math.imul(print, 33) + text.charCodeAt(i)) | 0;
  kept.delete(keyOf(name)); kept.set(keyOf(name), { text, print: (print >>> 0).toString(36) });
  if (kept.size > 40) kept.delete(kept.keys().next().value!);
}
export const keptText = (name: string) => kept.get(keyOf(name));

export function parseCube(text: string): ColourTable {
  const low: ColourTable['low'] = [0, 0, 0], high: ColourTable['high'] = [1, 1, 1], values: number[] = [];
  let size = 0, flat = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const words = line.split(/\s+/);
    if (/^LUT_[13]D_SIZE$/i.test(words[0]!)) { size = Number(words[1]); flat = /^LUT_1/i.test(words[0]!); continue; }
    if (/^DOMAIN_(MIN|MAX)$/i.test(words[0]!)) { const side = /MIN/i.test(words[0]!) ? low : high; for (let c = 0; c < 3; c += 1) side[c] = Number(words[c + 1]); continue; }
    if (/^LUT_[13]D_INPUT_RANGE$/i.test(words[0]!)) { low.fill(Number(words[1])); high.fill(Number(words[2])); continue; }
    if (/^[A-Z_]/i.test(words[0]!)) continue;
    for (let c = 0; c < 3; c += 1) values.push(Number(words[c]));
  }
  const wanted = (flat ? size : size ** 3) * 3;
  if (!Number.isInteger(size) || size < 2 || size > (flat ? 65_536 : 129)) throw new Error('it names no usable table size');
  if (values.length !== wanted) throw new Error(`it should hold ${wanted / 3} colours and holds ${Math.floor(values.length / 3)}`);
  if (!values.every(Number.isFinite) || [0, 1, 2].some(c => !(high[c]! > low[c]!))) throw new Error('some of its numbers cannot be read');
  return { size, values: Float32Array.from(values), low, high, flat };
}

/** Colours as the table says, mixed with the old ones by `amount`; between two steps the eight nearest are weighed. */
export function tabled(data: Uint8ClampedArray, table: ColourTable, amount = 1): void {
  const { size, values, low, high, flat } = table, top = size - 1, at = [0, 1, 2].map(c => Float32Array.from({ length: 256 }, (_unused, v) => Math.max(0, Math.min(top, (v / 255 - low[c]!) / (high[c]! - low[c]!) * top))));
  if (flat) {
    const line = [0, 1, 2].map(c => Uint8ClampedArray.from({ length: 256 }, (_unused, v) => { const place = at[c]![v]!, i = Math.min(top - 1, Math.floor(place)), f = place - i, now = values[i * 3 + c]! * (1 - f) + values[i * 3 + 3 + c]! * f; return v + (now * 255 - v) * amount; }));
    for (let i = 0; i < data.length; i += 4) for (let c = 0; c < 3; c += 1) data[i + c] = line[c]![data[i + c]!]!;
    return;
  }
  const up = size * 3, deep = size * size * 3;
  let last = -1, r1 = 0, g1 = 0, b1 = 0;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i]!, g = data[i + 1]!, b = data[i + 2]!, now = r << 16 | g << 8 | b;
    // Neighbouring points are often the same colour.
    if (now !== last) {
      last = now;
      const x = at[0]![r]!, y = at[1]![g]!, z = at[2]![b]!, xi = Math.min(top - 1, x | 0), yi = Math.min(top - 1, y | 0), zi = Math.min(top - 1, z | 0), fx = x - xi, fy = y - yi, fz = z - zi, o = zi * deep + yi * up + xi * 3;
      const mix = (c: number) => { const k = o + c, low_ = (values[k]! * (1 - fx) + values[k + 3]! * fx) * (1 - fy) + (values[k + up]! * (1 - fx) + values[k + up + 3]! * fx) * fy, high_ = (values[k + deep]! * (1 - fx) + values[k + deep + 3]! * fx) * (1 - fy) + (values[k + deep + up]! * (1 - fx) + values[k + deep + up + 3]! * fx) * fy; return (low_ * (1 - fz) + high_ * fz) * 255; };
      r1 = r + (mix(0) - r) * amount; g1 = g + (mix(1) - g) * amount; b1 = b + (mix(2) - b) * amount;
    }
    data[i] = r1; data[i + 1] = g1; data[i + 2] = b1;
  }
}

const seconds = (text: string) => { const parts = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})[.,](\d{1,3})$/.exec(text.trim()); return parts ? Number(parts[1] ?? 0) * 3600 + Number(parts[2]) * 60 + Number(parts[3]) + Number(`0.${parts[4]}`) : NaN; };
/** Subtitles of any of the three kinds as timed lines; marks for slant, colour and place are left out. */
export function parseCues(text: string): Cue[] {
  const out: Cue[] = [], plain = (words: string) => words.replace(/\{[^}]*\\p[1-9][^}]*\}[^{]*/g, '').replace(/\{[^}]*\}/g, '').replace(/<[^>]*>/g, '').replace(/\\[Nn]/g, ' ').replace(/\\h/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  const add = (start: number, end: number, words: string) => { const said = plain(words); if (said && Number.isFinite(start) && end > start) out.push({ start, end, text: said }); };
  if (/^\s*\[Events\]/im.test(text)) {
    let names = ['layer', 'start', 'end', 'style', 'name', 'marginl', 'marginr', 'marginv', 'effect', 'text'], inside = false;
    for (const line of text.split(/\r?\n/)) {
      if (/^\s*\[/.test(line)) { inside = /\[Events\]/i.test(line); continue; }
      if (!inside) continue;
      const format = /^\s*Format:\s*(.*)$/i.exec(line);
      if (format) { names = format[1]!.split(',').map(name => name.trim().toLowerCase()); continue; }
      const said = /^\s*Dialogue:\s*(.*)$/i.exec(line);
      if (!said) continue;
      // Only the last field may hold commas of its own.
      const cells = said[1]!.split(','), row = [...cells.slice(0, names.length - 1), cells.slice(names.length - 1).join(',')], cell = (name: string) => row[names.indexOf(name)] ?? '';
      add(seconds(cell('start')), seconds(cell('end')), cell('text'));
    }
  } else for (const block of text.replace(/^\uFEFF/, '').split(/\r?\n[ \t]*\r?\n/)) {
    const lines = block.split(/\r?\n/), at = lines.findIndex(line => line.includes('-->'));
    if (at < 0) continue;
    const [from, to] = lines[at]!.split('-->');
    add(seconds(from!), seconds(to!.trim().split(/\s+/)[0]!), lines.slice(at + 1).join(' '));
  }
  return out.sort((a, b) => a.start - b.start);
}

/** What the assistant reads instead of the whole file. The file itself stays here. */
export function noteOn(name: string, text: string): string {
  if (/\.cube$/i.test(name)) {
    try { const { size, flat } = parseCube(text); return `Colour table "${name}" (${flat ? `${size} steps` : `${size} x ${size} x ${size} colours`}), kept on the person's device. Put it on a picture or video with look {"lut":"${name}"}; "lutAmount" 0 to 1 weakens it.`; }
    catch (error) { return `Colour table "${name}" cannot be used: ${error instanceof Error ? error.message : 'it could not be read'}.`; }
  }
  const cues = parseCues(text), all = cues.map(cue => `${cue.start.toFixed(2)}-${cue.end.toFixed(2)} ${cue.text}`).join('\n');
  if (!cues.length) return `Subtitles "${name}" hold no readable lines with times.`;
  return `Subtitles "${name}": ${cues.length} lines up to ${cues.at(-1)!.end.toFixed(1)} seconds, kept on the person's device. To put them on a video or turn them into another subtitle format, give an edit "lines":"${name}" instead of repeating them${/\.(ass|ssa)$/i.test(name) ? '; its own typefaces, colours, places, movement and karaoke are drawn too, unless captions "words", captionPlace or captionWords ask for a plain look' : ''}; lines written out are only for changed or translated words.\nstart-end in seconds, words:\n${all.length > 40_000 ? `${all.slice(0, 40_000)}\n(shortened here; the whole file is kept)` : all}`;
}
/** Attached files of these kinds, kept, as the short text that travels with the message. */
export async function takenIn(file: File): Promise<File> {
  if (file.size > 30_000_000) throw new Error(`${file.name} is too large for a ${/\.cube$/i.test(file.name) ? 'colour table' : 'subtitle file'}.`);
  const bytes = new Uint8Array(await file.arrayBuffer()), coded = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8', text = new TextDecoder(coded).decode(bytes);
  keepText(file.name, text);
  return new File([noteOn(file.name, text)], `${file.name}.txt`, { type: 'text/plain' });
}
