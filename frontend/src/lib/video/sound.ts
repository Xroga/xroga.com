/** Working on sound samples: where it is quiet, where to cut it, and playing it faster or slower at the same pitch. */
import type { Span } from './edits';

const WINDOW = 0.02;
/** Loudness of each 20 ms of a recording. */
function levels(samples: Float32Array, rate: number): Float32Array {
  const size = Math.max(1, Math.round(rate * WINDOW)), out = new Float32Array(Math.ceil(samples.length / size));
  for (let i = 0; i < out.length; i += 1) {
    let energy = 0;
    const from = i * size, to = Math.min(samples.length, from + size);
    for (let at = from; at < to; at += 1) energy += samples[at]! * samples[at]!;
    out[i] = Math.sqrt(energy / Math.max(1, to - from));
  }
  return out;
}

/**
 * Pauses longer than `least` seconds. What counts as quiet follows the recording itself, between its background and
 * its speech, and a little is left at both sides so no word loses its first or last sound.
 */
export function quietSpans(samples: Float32Array, rate: number, least = 0.7, margin = 0.15): Span[] {
  const loud = levels(samples, rate), sorted = Float32Array.from(loud).sort();
  if (!sorted.length) return [];
  const floor = sorted[Math.floor(sorted.length * 0.1)]!, speech = sorted[Math.floor(sorted.length * 0.9)]!;
  // A recording of even loudness, such as music, has no pauses to find.
  if (speech < 0.002 || speech < floor * 3) return [];
  const limit = Math.max(floor * 2, speech * 0.08), spans: Span[] = [];
  let from = -1;
  for (let i = 0; i <= loud.length; i += 1) {
    if (i < loud.length && loud[i]! < limit) { if (from < 0) from = i; continue; }
    if (from >= 0 && (i - from) * WINDOW >= least) {
      const start = from === 0 ? 0 : from * WINDOW + margin, end = i === loud.length ? samples.length / rate : i * WINDOW - margin;
      if (end > start) spans.push({ start, end });
    }
    from = -1;
  }
  return spans;
}

/** Cuts a long recording into pieces of at most `most` seconds, each at the quietest moment near its end, so no word is split. */
export function speechPieces(samples: Float32Array, rate: number, most: number): Array<{ from: number; to: number }> {
  const size = Math.round(most * rate), look = Math.round(Math.min(15, most / 3) * rate), step = Math.max(1, Math.round(rate * WINDOW)), wide = step * 8;
  const pieces: Array<{ from: number; to: number }> = [];
  let from = 0;
  while (samples.length - from > size) {
    let best = from + size, lowest = Infinity;
    // Later is better between equally quiet places, so there are fewer pieces.
    for (let at = from + size - look; at + wide <= from + size; at += step) {
      let energy = 0;
      for (let i = at; i < at + wide; i += 4) energy += samples[i]! * samples[i]!;
      if (energy <= lowest) { lowest = energy; best = at + (wide >> 1); }
    }
    pieces.push({ from, to: best });
    from = best;
  }
  if (from < samples.length) pieces.push({ from, to: samples.length });
  return pieces;
}

/**
 * Plays sound faster or slower without changing its pitch, given in blocks. Short overlapping pieces are laid down at
 * the new pace, each moved by a few milliseconds to where it best continues the last one (waveform similarity).
 */
export class Tempo {
  private readonly hop: number;
  private readonly reach: number;
  private input: Float32Array[];
  private base = 0;
  private made = 0;
  private tail: Float32Array[] | undefined;
  constructor(private readonly speed: number, rate: number, private readonly channels = 2) {
    this.hop = Math.round(rate * 0.02);
    this.reach = Math.round(rate * 0.01);
    this.input = Array.from({ length: channels }, () => new Float32Array(0));
  }
  push(block: readonly Float32Array[], last = false): Float32Array[] {
    this.input = this.input.map((kept, c) => { const joined = new Float32Array(kept.length + block[c]!.length); joined.set(kept); joined.set(block[c]!, kept.length); return joined; });
    const { hop, reach } = this, out: Float32Array[][] = [];
    for (;;) {
      const wanted = Math.round(this.made * hop * this.speed) - this.base, have = this.input[0]!.length;
      if (wanted + reach + 2 * hop > have) { if (!last || wanted + hop > have) break; }
      let at = Math.max(0, wanted);
      if (this.tail) {
        let best = -Infinity;
        const start = Math.max(0, wanted - reach), stop = Math.min(have - 2 * hop, wanted + reach), tail = this.tail[0]!;
        const score = (from: number, stride: number) => {
          let cross = 0, power = 1e-9;
          for (let i = 0; i < hop; i += stride) { const value = this.input[0]![from + i]!; cross += value * tail[i]!; power += value * value; }
          return cross / Math.sqrt(power);
        };
        for (let from = start; from <= stop; from += 4) { const value = score(from, 4); if (value > best) { best = value; at = from; } }
        const near = at;
        best = -Infinity;
        for (let from = Math.max(start, near - 3); from <= Math.min(stop, near + 3); from += 1) { const value = score(from, 2); if (value > best) { best = value; at = from; } }
      }
      const piece = this.input.map((samples, c) => {
        const joined = new Float32Array(hop);
        for (let i = 0; i < hop; i += 1) {
          const next = samples[at + i] ?? 0, mix = 0.5 - 0.5 * Math.cos(Math.PI * i / hop);
          joined[i] = this.tail ? this.tail[c]![i]! * (1 - mix) + next * mix : next;
        }
        return joined;
      });
      this.tail = this.input.map(samples => { const rest = new Float32Array(hop); rest.set(samples.subarray(at + hop, at + 2 * hop)); return rest; });
      out.push(piece);
      this.made += 1;
    }
    // Only what a later piece can still reach is kept.
    const drop = Math.max(0, Math.min(this.input[0]!.length, Math.round(this.made * hop * this.speed) - this.base - reach - hop));
    if (drop) { this.input = this.input.map(samples => samples.slice(drop)); this.base += drop; }
    return Array.from({ length: this.channels }, (_unused, c) => {
      const joined = new Float32Array(out.length * hop);
      out.forEach((piece, i) => joined.set(piece[c]!, i * hop));
      return joined;
    });
  }
}

/** Loud moments of a mix are rounded off instead of cut flat, which would crackle. */
export function soften(samples: Float32Array): void {
  for (let i = 0; i < samples.length; i += 1) {
    const value = samples[i]!, size = Math.abs(value);
    if (size > 0.85) samples[i] = Math.sign(value) * (0.85 + 0.14 * Math.tanh((size - 0.85) / 0.14));
  }
}
