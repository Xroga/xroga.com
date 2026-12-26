/**
 * Cuts on the beat: the beats of a recording are found by their regular pulse, and each shot is shortened so the next
 * one starts on a beat. Xroga's own code.
 */
const HOP = 512;

/** The times of the beats in a mono recording, or nothing when no steady pulse is heard. */
export function beatsOf(samples: Float32Array, rate: number): number[] {
  const step = HOP / rate, count = Math.floor(samples.length / HOP);
  if (count * step < 3) return [];
  // How much louder each short stretch is than the one before: beats are where that jumps.
  const rise = new Float32Array(count);
  let before = 0, low = 0, lowBefore = 0;
  const smooth = Math.exp(-2 * Math.PI * 180 / rate);
  for (let i = 0; i < count; i += 1) {
    let all = 0, deep = 0;
    for (let k = i * HOP; k < (i + 1) * HOP; k += 1) { const v = samples[k]!; low = smooth * low + (1 - smooth) * v; all += v * v; deep += low * low; }
    const loud = Math.log(1 + 100 * Math.sqrt(all / HOP)), bass = Math.log(1 + 100 * Math.sqrt(deep / HOP));
    rise[i] = Math.max(0, loud - before) + 2 * Math.max(0, bass - lowBefore);
    before = loud; lowBefore = bass;
  }
  const mean = rise.reduce((sum, v) => sum + v, 0) / count;
  for (let i = 0; i < count; i += 1) rise[i] = Math.max(0, rise[i]! - mean);
  // Spread each rise a little: a beat rarely lasts a whole number of stretches.
  const raw = rise.slice();
  for (let i = 1; i < count - 1; i += 1) rise[i] = raw[i]! + 0.6 * (raw[i - 1]! + raw[i + 1]!);
  // The distance between beats is the one at which the rises repeat best, between 60 and 180 a minute.
  const least = Math.max(2, Math.floor(60 / 180 / step)), most = Math.ceil(1 / step), scores: number[] = [];
  let best = 0, gap = 0;
  for (let lag = least - 1; lag <= most + 1; lag += 1) {
    let sum = 0;
    for (let i = lag; i < count; i += 1) sum += rise[i]! * rise[i - lag]!;
    scores[lag] = sum / Math.max(1, count - lag) * (1 - Math.abs(Math.log2(lag * step / 0.5)) * 0.15);
    if (lag >= least && lag <= most && scores[lag]! > best) { best = scores[lag]!; gap = lag; }
  }
  const power = rise.reduce((sum, v) => sum + v * v, 0) / count;
  if (!gap || best < power * 0.12) return [];
  // A fraction of a stretch matters over minutes, so the peak is read between its neighbours.
  const a = scores[gap - 1]!, b = scores[gap]!, c = scores[gap + 1]!, exact = gap + Math.max(-0.5, Math.min(0.5, (a - c) / (2 * (a - 2 * b + c) || 1)));
  let phase = 0, strongest = -1;
  for (let start = 0; start < gap; start += 1) {
    let sum = 0;
    for (let at = start; Math.round(at) < count; at += exact) sum += rise[Math.round(at)]!;
    if (sum > strongest) { strongest = sum; phase = start; }
  }
  const out: number[] = [];
  for (let at = phase; at < count; at += exact) out.push(at * step);
  return out;
}

/** Beats at a steady pace, for music whose pace is known. */
export const steadyBeats = (every: number, seconds: number) => Array.from({ length: Math.ceil(seconds / every) + 1 }, (_unused, i) => i * every);

/** Shortens each stretch so that the next starts on the last beat it can reach; none is made longer. */
export function onBeats<T extends { start: number; end: number; speed: number }>(pieces: readonly T[], beats: readonly number[], least = 0.4): T[] {
  let at = 0;
  return pieces.map((piece) => {
    const long = (piece.end - piece.start) / piece.speed, reach = beats.filter(beat => beat >= at + least && beat <= at + long + 0.001);
    const takes = reach.length ? reach[reach.length - 1]! - at : long;
    at += takes;
    return reach.length ? { ...piece, end: piece.start + takes * piece.speed } : piece;
  });
}
