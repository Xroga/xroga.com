/**
 * Sound worked on by its frequencies: a steady noise taken out, a singer in the middle kept or taken away, and a few
 * voices. Everything is given in blocks and comes back exactly as long as it went in. Xroga's own code; the noise gate
 * follows the published method of comparing each frequency with the recording's own quiet level.
 */
const SIZE = 2048, HOP = SIZE / 4, BINS = SIZE / 2 + 1;
const WINDOW = Float32Array.from({ length: SIZE }, (_unused, i) => Math.sqrt(0.5 - 0.5 * Math.cos(2 * Math.PI * i / SIZE)));
const COS = Float64Array.from({ length: SIZE / 2 }, (_unused, i) => Math.cos(2 * Math.PI * i / SIZE)), SIN = Float64Array.from({ length: SIZE / 2 }, (_unused, i) => Math.sin(2 * Math.PI * i / SIZE));

/** Fourier transform in place; `back` undoes it. */
export function fourier(re: Float32Array, im: Float32Array, back = false): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i += 1) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { const a = re[i]!, b = im[i]!; re[i] = re[j]!; im[i] = im[j]!; re[j] = a; im[j] = b; }
  }
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1, step = SIZE / size;
    for (let from = 0; from < n; from += size) for (let k = 0; k < half; k += 1) {
      const c = COS[k * step]!, s = back ? SIN[k * step]! : -SIN[k * step]!, a = from + k, b = a + half;
      const x = re[b]! * c - im[b]! * s, y = re[b]! * s + im[b]! * c;
      re[b] = re[a]! - x; im[b] = im[a]! - y; re[a]! += x; im[a]! += y;
    }
  }
  if (back) for (let i = 0; i < n; i += 1) { re[i]! /= n; im[i]! /= n; }
}

export interface Spectrum { re: Float32Array; im: Float32Array }
/** Changes both channels frequency by frequency, in overlapping pieces that add up to the original when nothing is changed. */
export class Spectral {
  private input: Float32Array[]; private sum: Float32Array[]; private skip = SIZE - HOP; private given = 0; private made = 0;
  constructor(private readonly change: (left: Spectrum, right: Spectrum) => void) {
    this.input = [0, 1].map(() => new Float32Array(SIZE - HOP));
    this.sum = [0, 1].map(() => new Float32Array(SIZE));
  }
  push(block: readonly Float32Array[], last = false): Float32Array[] {
    this.given += block[0]!.length;
    const tail = last ? SIZE : 0;
    this.input = this.input.map((kept, c) => { const joined = new Float32Array(kept.length + block[c]!.length + tail); joined.set(kept); joined.set(block[c]!, kept.length); return joined; });
    const count = Math.max(0, Math.floor((this.input[0]!.length - SIZE) / HOP) + 1), out = [0, 1].map(() => new Float32Array(count * HOP));
    for (let piece = 0; piece < count; piece += 1) {
      const both = this.input.map(samples => {
        const re = new Float32Array(SIZE), im = new Float32Array(SIZE);
        for (let i = 0; i < SIZE; i += 1) re[i] = samples[piece * HOP + i]! * WINDOW[i]!;
        fourier(re, im);
        return { re, im };
      });
      this.change(both[0]!, both[1]!);
      both.forEach(({ re, im }, c) => {
        for (let k = 1; k < SIZE / 2; k += 1) { re[SIZE - k] = re[k]!; im[SIZE - k] = -im[k]!; }
        im[0] = 0; im[SIZE / 2] = 0;
        fourier(re, im, true);
        const sum = this.sum[c]!;
        for (let i = 0; i < SIZE; i += 1) sum[i]! += re[i]! * WINDOW[i]! / 2;
        out[c]!.set(sum.subarray(0, HOP), piece * HOP);
        sum.copyWithin(0, HOP); sum.fill(0, SIZE - HOP);
      });
    }
    this.input = this.input.map(samples => samples.slice(count * HOP));
    const cut = Math.min(this.skip, count * HOP);
    this.skip -= cut;
    const length = Math.max(0, Math.min(count * HOP - cut, this.given - this.made));
    this.made += length;
    return out.map(samples => samples.slice(cut, cut + length));
  }
}
const size = ({ re, im }: Spectrum, k: number) => Math.hypot(re[k]!, im[k]!);
const times = ({ re, im }: Spectrum, k: number, by: number) => { re[k]! *= by; im[k]! *= by; };

/** How loud the steady background is at each frequency: what the recording never falls below for long. */
export async function noiseOf(blocks: AsyncIterable<readonly Float32Array[]> | Iterable<readonly Float32Array[]>): Promise<Float32Array> {
  const seen: Float32Array[] = [];
  let every = 1, count = 0;
  const listen = new Spectral((left, right) => {
    if (count++ % every) return;
    const one = new Float32Array(BINS);
    for (let k = 0; k < BINS; k += 1) one[k] = (size(left, k) + size(right, k)) / 2;
    seen.push(one);
    // A long recording is listened to more sparsely, so an hour needs no more memory than a minute.
    if (seen.length >= 1600) { for (let i = 0; i < 800; i += 1) seen[i] = seen[i * 2]!; seen.length = 800; every *= 2; }
  });
  for await (const block of blocks) listen.push(block);
  // Complete silence, as between two clips, says nothing about the noise.
  const heard = seen.filter(one => one.some(value => value > 1e-3)), out = new Float32Array(BINS), values = new Float32Array(heard.length);
  if (heard.length) for (let k = 0; k < BINS; k += 1) { heard.forEach((one, i) => { values[i] = one[k]!; }); values.sort(); out[k] = values[Math.floor(values.length * 0.15)]!; }
  return out;
}

/** Turns down each frequency while it is no louder than the background, gently enough that nothing warbles. */
export function cleaner(noise: Float32Array): Spectral {
  const held = new Float32Array(BINS), gain = new Float32Array(BINS);
  return new Spectral((left, right) => {
    for (let k = 0; k < BINS; k += 1) {
      const loud = (size(left, k) + size(right, k)) / 2;
      gain[k] = loud > 1e-9 ? Math.max(0.06, 1 - (4.6 * noise[k]! / loud) ** 2) : 0.06;
    }
    for (let k = 0; k < BINS; k += 1) {
      let around = 0, weight = 0;
      for (let near = Math.max(0, k - 3); near <= Math.min(BINS - 1, k + 3); near += 1) { const w = 4 - Math.abs(near - k); around += gain[near]! * w; weight += w; }
      // Opens at once and closes slowly, so the ends of words stay.
      held[k] = Math.max(around / weight, held[k]! * 0.72);
      times(left, k, held[k]!); times(right, k, held[k]!);
    }
  });
}

/** Keeps, or takes away, what is equally loud on both sides, which is where a singer or speaker is mixed. */
export function middleOnly(keep: 'voice' | 'music', rate: number): Spectral {
  const low = 110 * SIZE / rate, high = 11_000 * SIZE / rate;
  return new Spectral((left, right) => {
    for (let k = 0; k < BINS; k += 1) {
      const l = size(left, k), r = size(right, k), power = l * l + r * r;
      const cross = left.re[k]! * right.re[k]! + left.im[k]! * right.im[k]!;
      const alike = power > 1e-12 ? 2 * cross / power : 0, share = k < low || k > high ? 0 : Math.max(0, Math.min(1, (alike - 0.75) / 0.22));
      const re = (left.re[k]! + right.re[k]!) / 2 * share, im = (left.im[k]! + right.im[k]!) / 2 * share;
      if (keep === 'voice') { left.re[k] = re; right.re[k] = re; left.im[k] = im; right.im[k] = im; }
      else { left.re[k]! -= re; right.re[k]! -= re; left.im[k]! -= im; right.im[k]! -= im; }
    }
  });
}
/** Whether two channels differ enough for the middle to be told from the sides. */
export function isStereo([left, right]: readonly Float32Array[]): boolean {
  let apart = 0, whole = 1e-9;
  for (let i = 0; i < left!.length; i += 3) { apart += (left![i]! - right![i]!) ** 2; whole += left![i]! ** 2 + right![i]! ** 2; }
  return apart / whole > 0.004;
}
/** The same words with the melody of the voice removed. */
export const robot = () => new Spectral((left, right) => { for (const one of [left, right]) for (let k = 0; k < BINS; k += 1) { one.re[k] = size(one, k) * (k % 2 ? -1 : 1); one.im[k] = 0; } });

type Kind = 'low' | 'high' | 'bass' | 'treble';
/** One simple filter for both channels, which remembers where the last block ended. */
export function filter(kind: Kind, hertz: number, rate: number, decibels = 0) {
  const w = 2 * Math.PI * hertz / rate, cos = Math.cos(w), alpha = Math.sin(w) / Math.SQRT2, A = 10 ** (decibels / 40), root = 2 * Math.sqrt(A) * alpha;
  const [b0, b1, b2, a0, a1, a2] = kind === 'low' ? [(1 - cos) / 2, 1 - cos, (1 - cos) / 2, 1 + alpha, -2 * cos, 1 - alpha]
    : kind === 'high' ? [(1 + cos) / 2, -1 - cos, (1 + cos) / 2, 1 + alpha, -2 * cos, 1 - alpha]
      : kind === 'bass' ? [A * (A + 1 - (A - 1) * cos + root), 2 * A * (A - 1 - (A + 1) * cos), A * (A + 1 - (A - 1) * cos - root), A + 1 + (A - 1) * cos + root, -2 * (A - 1 + (A + 1) * cos), A + 1 + (A - 1) * cos - root]
        : [A * (A + 1 + (A - 1) * cos + root), -2 * A * (A - 1 + (A + 1) * cos), A * (A + 1 + (A - 1) * cos - root), A + 1 - (A - 1) * cos + root, 2 * (A - 1 - (A + 1) * cos), A + 1 - (A - 1) * cos - root];
  const past = [0, 1].map(() => [0, 0, 0, 0]);
  return (block: readonly Float32Array[]) => block.forEach((samples, c) => {
    let [x1, x2, y1, y2] = past[c] as [number, number, number, number];
    for (let i = 0; i < samples.length; i += 1) {
      const x = samples[i]!, y = (b0! * x + b1! * x1 + b2! * x2 - a1! * y1 - a2! * y2) / a0!;
      x2 = x1; x1 = x; y2 = y1; y1 = y; samples[i] = y;
    }
    past[c] = [x1, x2, y1, y2];
  });
}
export function echo(rate: number, delay = 0.28, left = 0.38) {
  const length = Math.round(rate * delay), kept = [0, 1].map(() => new Float32Array(length));
  let at = 0;
  return (block: readonly Float32Array[]) => { const from = at; block.forEach((samples, c) => { at = from; for (let i = 0; i < samples.length; i += 1) { const value = samples[i]! + kept[c]![at]! * left; samples[i] = value; kept[c]![at] = value; at = (at + 1) % length; } }); };
}
/** How loud music may be under what is being said: down quickly when someone speaks, back up slowly. */
export function ducker(rate: number, least = 0.28) {
  let level = 0, gain = 1;
  const rise = 1 - Math.exp(-1 / (rate * 0.01)), fall = 1 - Math.exp(-1 / (rate * 0.3)), down = 1 - Math.exp(-1 / (rate * 0.05)), up = 1 - Math.exp(-1 / (rate * 0.6));
  return (sample: number) => {
    const loud = Math.abs(sample);
    level += (loud - level) * (loud > level ? rise : fall);
    const wanted = level > 0.02 ? least : level < 0.008 ? 1 : gain;
    return gain += (wanted - gain) * (wanted < gain ? down : up);
  };
}

export type MusicStyle = 'calm' | 'bright' | 'tense' | 'beat';
/** Seconds from one beat of each composed style to the next. */
export const MUSIC_BEAT: Record<MusicStyle, number> = { calm: 0.92, bright: 0.5, tense: 0.7, beat: 0.46 };
/** A simple piece of background music, played by calculation: the same style and length always sound the same. Free to use. */
export function composed(style: MusicStyle, rate: number) {
  const [beat, chords, drums] = ({
    calm: [MUSIC_BEAT.calm, [[0, 4, 7, 11], [9, 12, 16, 19], [5, 9, 12, 16], [7, 11, 14, 17]], false], bright: [MUSIC_BEAT.bright, [[0, 4, 7, 12], [7, 11, 14, 19], [9, 12, 16, 21], [5, 9, 12, 17]], true],
    tense: [MUSIC_BEAT.tense, [[0, 3, 7, 10], [0, 3, 8, 12], [-2, 3, 5, 10], [-1, 2, 7, 11]], false], beat: [MUSIC_BEAT.beat, [[0, 3, 7, 10], [8, 12, 15, 19], [3, 7, 10, 15], [10, 14, 17, 20]], true],
  } as const)[style] as readonly [number, readonly (readonly number[])[], boolean];
  const pitch = (half: number) => 130.81 * 2 ** (half / 12);
  return (from: number, count: number): Float32Array[] => {
    const left = new Float32Array(count), right = new Float32Array(count), first = Math.round(from * rate);
    for (let i = 0; i < count; i += 1) {
      const t = (first + i) / rate, bar = Math.floor(t / (beat * 4)), chord = chords[bar % chords.length]!, within = t - bar * beat * 4;
      const soft = Math.min(1, within / 0.35, (beat * 4 - within) / 0.35);
      let pad = 0;
      for (const note of chord) { const f = pitch(note); pad += Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(4 * Math.PI * f * 1.002 * t); }
      const step = Math.floor(t / (beat / 2)), since = t - step * beat / 2, note = pitch(chord[(step * 3) % 4]! + 12);
      const pluck = Math.sin(2 * Math.PI * note * since) * Math.exp(-since * 5) * Math.min(1, since * 400);
      const bass = Math.sin(2 * Math.PI * pitch(chord[0]! - 12) * within) * soft;
      let hit = 0;
      if (drums) {
        const b = t % beat, off = (t + beat / 2) % beat;
        hit = Math.sin(2 * Math.PI * (50 * b + 9 * (1 - Math.exp(-b * 28)))) * Math.exp(-b * 9) * 0.9;
        // The same made-up noise for the same moment.
        const noise = Math.sin((Math.round(t * rate) % 65_521) * 12.9898) * 43758.5453;
        hit += (2 * (noise - Math.floor(noise)) - 1) * Math.exp(-off * 60) * 0.16;
      }
      const middle = pad * 0.045 * soft + bass * 0.16 + hit * 0.3, side = pluck * 0.13;
      left[i] = middle + side * (step % 2 ? 1 : 0.55); right[i] = middle + side * (step % 2 ? 0.55 : 1);
    }
    return [left, right];
  };
}
