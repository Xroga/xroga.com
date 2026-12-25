/**
 * Sound made by calculation: effects on a recording, sounds of nature and the screen, and music from written notes.
 * Xroga's own code. Effects work on blocks in place and remember where the last block ended; makers give any stretch of a
 * sound that always comes out the same, so a long file needs no more memory than a short one.
 */
import { filter } from './effects';

export type Block = readonly Float32Array[];
export type Change = (block: Block) => void;
export type Maker = (from: number, count: number) => Float32Array[];

/* ---------- Effects ---------- */

export const ROOMS = ['room', 'hall', 'cathedral'] as const;
export interface SoundLook {
  /** Wanted loudness in LUFS. */ loudness?: number;
  compress: boolean; gate: boolean; ess: boolean; clicks: boolean; mono: boolean; around: boolean;
  room?: typeof ROOMS[number]; side?: 'left' | 'right';
  /** -1 left to 1 right. */ pan: number; /** 0 as it is, 1 much wider. */ wide: number;
  chorus: boolean; flanger: boolean; tremolo: boolean; vibrato: boolean; lowest?: number; highest?: number;
}

/** Evens out loud and quiet parts. */
export function compressor(rate: number, threshold = 0.09, ratio = 3.5, makeup = 1.6): Change {
  const rise = 1 - Math.exp(-1 / (rate * 0.005)), fall = 1 - Math.exp(-1 / (rate * 0.16));
  let level = 0;
  return ([left, right]) => { for (let i = 0; i < left!.length; i += 1) {
    const loud = Math.max(Math.abs(left![i]!), Math.abs(right![i]!));
    level += (loud - level) * (loud > level ? rise : fall);
    const gain = makeup * (level > threshold ? (level / threshold) ** (1 / ratio - 1) : 1);
    left![i]! *= gain; right![i]! *= gain;
  } };
}
/** Silences what lies between the words. */
export function gate(rate: number, threshold = 0.012): Change {
  const fall = 1 - Math.exp(-1 / (rate * 0.12)), open = 1 - Math.exp(-1 / (rate * 0.003)), shut = 1 - Math.exp(-1 / (rate * 0.09));
  let level = 0, gain = 0;
  return ([left, right]) => { for (let i = 0; i < left!.length; i += 1) {
    const loud = Math.max(Math.abs(left![i]!), Math.abs(right![i]!));
    level = loud > level ? loud : level + (loud - level) * fall;
    gain += level > threshold ? (1 - gain) * open : -gain * shut;
    left![i]! *= gain; right![i]! *= gain;
  } };
}
/** Softens sharp s sounds: the high part is turned down only while it stands out. */
export function deEsser(rate: number): Change {
  const cut = filter('high', 5200, rate), rise = 1 - Math.exp(-1 / (rate * 0.001)), fall = 1 - Math.exp(-1 / (rate * 0.05));
  let high = 0, whole = 0;
  return block => {
    const sharp = block.map(channel => Float32Array.from(channel));
    cut(sharp);
    for (let i = 0; i < block[0]!.length; i += 1) {
      const h = Math.abs(sharp[0]![i]!) + Math.abs(sharp[1]![i]!), w = Math.abs(block[0]![i]!) + Math.abs(block[1]![i]!);
      high += (h - high) * (h > high ? rise : fall); whole += (w - whole) * (w > whole ? rise : fall);
      const less = high > 0.02 && high > whole * 0.45 ? Math.min(0.75, (high / (whole + 1e-6) - 0.45) * 2.2) : 0;
      for (let c = 0; c < 2; c += 1) block[c]![i]! -= sharp[c]![i]! * less;
    }
  };
}
/** Single broken samples, as from an old record, are replaced by a line between their neighbours. */
export function deClicker(): Change {
  const usual = [0.002, 0.002];
  return block => block.forEach((samples, c) => {
    let level = usual[c]!;
    for (let i = 2; i < samples.length - 6; i += 1) {
      const jump = Math.abs(samples[i]! - 2 * samples[i - 1]! + samples[i - 2]!);
      if (jump > 0.08 && jump > level * 14) {
        const from = samples[i - 1]!;
        let end = i + 1;
        while (end < i + 5 && Math.abs(samples[end]! - from) > level * 6 + 0.02) end += 1;
        const to = samples[end]!;
        for (let k = i; k < end; k += 1) samples[k] = from + (to - from) * (k - i + 1) / (end - i + 1);
        i = end;
      } else level += (jump - level) * 0.002;
    }
    usual[c] = level;
  });
}
/** Echoes of a room: many short delays, then a few that blur them. */
export function reverb(kind: typeof ROOMS[number], rate: number): Change {
  const [back, wet, wide] = { room: [0.7, 0.2, 0.8], hall: [0.84, 0.3, 1.25], cathedral: [0.92, 0.42, 1.9] }[kind] as [number, number, number];
  const lines = [0, 1].map(c => [0.0297, 0.0371, 0.0411, 0.0437, 0.0322, 0.0353].map(time => ({ kept: new Float32Array(Math.round((time * wide + c * 0.0007) * rate)), at: 0, soft: 0 })));
  const blurs = [0, 1].map(c => [0.005, 0.0017, 0.0126].map(time => ({ kept: new Float32Array(Math.round((time + c * 0.0004) * rate)), at: 0 })));
  return block => block.forEach((samples, c) => { for (let i = 0; i < samples.length; i += 1) {
    const dry = samples[i]!;
    let sum = 0;
    for (const line of lines[c]!) { const old = line.kept[line.at]!; line.soft = old * 0.72 + line.soft * 0.28; line.kept[line.at] = dry * 0.3 + line.soft * back; line.at = (line.at + 1) % line.kept.length; sum += old; }
    for (const one of blurs[c]!) { const old = one.kept[one.at]!, value = sum + old * 0.5; one.kept[one.at] = value; one.at = (one.at + 1) % one.kept.length; sum = old - value * 0.5; }
    samples[i] = dry * (1 - wet * 0.4) + sum * wet;
  } });
}
/** A copy a few thousandths of a second late, by a changing amount. */
function swaying(rate: number, base: number, depth: number, hertz: number, mix: number, back = 0): Change {
  const size = Math.ceil((base + depth) * rate) + 4, kept = [0, 1].map(() => new Float32Array(size));
  let at = 0, time = 0;
  return block => {
    const count = block[0]!.length;
    for (let i = 0; i < count; i += 1, time += 1) {
      for (let c = 0; c < 2; c += 1) {
        const late = (base + depth * (0.5 + 0.5 * Math.sin(2 * Math.PI * hertz * time / rate + c * 1.2))) * rate, whole = Math.floor(late), part = late - whole, line = kept[c]!;
        const old = line[(at - whole + size) % size]! * (1 - part) + line[(at - whole - 1 + size) % size]! * part, dry = block[c]![i]!;
        line[at] = dry + old * back;
        block[c]![i] = dry * (1 - mix) + old * mix;
      }
      at = (at + 1) % size;
    }
  };
}
/** Every effect a request names, in a sensible order. */
export function soundChanges(look: SoundLook, rate: number): Change[] {
  const each = (change: (left: number, right: number, time: number) => [number, number]): Change => { let time = 0; return ([left, right]) => { for (let i = 0; i < left!.length; i += 1, time += 1) { const [l, r] = change(left![i]!, right![i]!, time / rate); left![i] = l; right![i] = r; } }; };
  const { side, pan, wide } = look;
  return [
    ...(side ? [each((l, r) => side === 'left' ? [l, l] : [r, r])] : []), ...(look.clicks ? [deClicker()] : []), ...(look.gate ? [gate(rate)] : []), ...(look.ess ? [deEsser(rate)] : []),
    ...(look.lowest ? [filter('high', look.lowest, rate)] : []), ...(look.highest ? [filter('low', look.highest, rate)] : []), ...(look.compress ? [compressor(rate)] : []),
    ...(look.vibrato ? [swaying(rate, 0.002, 0.0022, 5.5, 1)] : []), ...(look.chorus ? [swaying(rate, 0.018, 0.006, 0.8, 0.45)] : []), ...(look.flanger ? [swaying(rate, 0.0008, 0.005, 0.3, 0.5, 0.55)] : []),
    ...(look.tremolo ? [each((l, r, t) => { const v = 0.65 + 0.35 * Math.sin(2 * Math.PI * 5 * t); return [l * v, r * v]; })] : []), ...(look.room ? [reverb(look.room, rate)] : []),
    ...(wide ? [each((l, r) => { const mid = (l + r) / 2, apart = (l - r) / 2 * (1 + wide * 1.5); return [mid + apart, mid - apart]; })] : []),
    // The sound circles the listener once in eight seconds; it needs headphones.
    ...(look.around ? [each((l, r, t) => { const where = Math.sin(2 * Math.PI * t / 8), mid = (l + r) / 2; return [(l * 0.3 + mid * 0.7) * Math.sqrt((1 - where * 0.9) / 2) * 1.35, (r * 0.3 + mid * 0.7) * Math.sqrt((1 + where * 0.9) / 2) * 1.35]; }), swaying(rate, 0.0002, 0.0006, 1 / 8, 0.35)] : []),
    ...(pan ? [each((l, r) => [l * Math.min(1, 1 - pan) + (pan < 0 ? r * -pan * 0.5 : 0), r * Math.min(1, 1 + pan) + (pan > 0 ? l * pan * 0.5 : 0)])] : []), ...(look.mono ? [each((l, r) => [(l + r) / 2, (l + r) / 2])] : []),
  ];
}

/** Loudness as broadcasters measure it (ITU-R BS.1770): what the ear weighs, without the silent parts, in LUFS. For 48 kHz. */
export function loudnessMeter() {
  const coefficients = [[1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241, 0.73248077421585], [1, -2, 1, -1.99004745483398, 0.99007225036621]] as const;
  const past = [0, 1].map(() => [[0, 0, 0, 0], [0, 0, 0, 0]]), hop = 4800, steps: number[] = [];
  let sum = 0, count = 0, peak = 0;
  return {
    push(block: Block) {
      const [left, right] = block;
      for (let i = 0; i < left!.length; i += 1) {
        for (let c = 0; c < 2; c += 1) {
          let value = (c ? right : left)![i]!;
          if (Math.abs(value) > peak) peak = Math.abs(value);
          for (let stage = 0; stage < 2; stage += 1) {
            const [b0, b1, b2, a1, a2] = coefficients[stage]!, p = past[c]![stage]!, y = b0 * value + b1 * p[0]! + b2 * p[1]! - a1 * p[2]! - a2 * p[3]!;
            p[1] = p[0]!; p[0] = value; p[3] = p[2]!; p[2] = y; value = y;
          }
          sum += value * value;
        }
        if (++count === hop) { steps.push(sum / hop); sum = 0; count = 0; }
      }
    },
    end(): { lufs: number; peak: number } {
      const blocks: number[] = [], loud = (power: number) => -0.691 + 10 * Math.log10(Math.max(1e-12, power)), mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);
      for (let i = 0; i + 4 <= steps.length; i += 1) blocks.push((steps[i]! + steps[i + 1]! + steps[i + 2]! + steps[i + 3]!) / 4);
      if (!blocks.length && steps.length) blocks.push(mean(steps));
      const heard = blocks.filter(power => loud(power) > -70), limit = loud(mean(heard)) - 10, kept = heard.filter(power => loud(power) > limit);
      return { lufs: kept.length ? loud(mean(kept)) : -Infinity, peak };
    },
  };
}

/* ---------- Sounds ---------- */

export const SOUNDS = ['white', 'pink', 'brown', 'rain', 'storm', 'wind', 'waves', 'stream', 'fire', 'night', 'birds', 'engine', 'heartbeat', 'clock', 'typing', 'crowd', 'applause',
  'whoosh', 'click', 'pop', 'ding', 'beep', 'alarm', 'coin', 'laser', 'boom', 'thunder', 'riser', 'success', 'error', 'drumroll', 'knock', 'camera'] as const;
export type SoundKind = typeof SOUNDS[number];
/** Sounds that happen once, with their length; the others go on as long as wanted. */
export const ONCE: Partial<Record<SoundKind, number>> = { whoosh: 0.8, click: 0.08, pop: 0.18, ding: 1.8, beep: 0.3, coin: 0.7, laser: 0.4, boom: 2.4, thunder: 5, riser: 2.5, success: 1.1, error: 0.6, drumroll: 2.2, knock: 0.7, camera: 0.35 };

/** The same made-up numbers from the same seed. */
function dice(seed: number) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 2 ** 32; }; }
const noise = (random: () => number) => random() * 2 - 1;
/** Keeps what lies around one pitch (a state variable filter, whose pitch may move). */
function band(rate: number, sharp = 1) { let low = 0, middle = 0; return (value: number, hertz: number, want: 'low' | 'band' | 'high' = 'band') => { const f = 2 * Math.sin(Math.PI * Math.min(hertz, rate / 6.5) / rate), q = 1 / sharp; low += f * middle; const high = value - low - q * middle; middle += f * high; return want === 'low' ? low : want === 'high' ? high : middle; }; }
function pinker(random: () => number) { let a = 0, b = 0, c = 0; return () => { const white = noise(random); a = 0.99765 * a + white * 0.099046; b = 0.963 * b + white * 0.2965164; c = 0.57 * c + white * 1.0526913; return (a + b + c + white * 0.1848) * 0.14; }; }

type Voice = (t: number, i: number) => number | [number, number];
/** Short events at random moments, each with its own life: drops, crackles, chirps. */
function events<T>(rate: number, random: () => number, perSecond: number, born: () => T, live: (one: T, age: number) => number, lasts: number) {
  const alive: Array<{ one: T; since: number; side: number }> = [];
  return (i: number): [number, number] => {
    if (random() < perSecond / rate) alive.push({ one: born(), since: i, side: random() });
    let left = 0, right = 0;
    for (let k = alive.length - 1; k >= 0; k -= 1) {
      const { one, since, side } = alive[k]!, age = (i - since) / rate;
      if (age > lasts) { alive.splice(k, 1); continue; }
      const value = live(one, age); left += value * (1.2 - side); right += value * (0.2 + side);
    }
    return [left, right];
  };
}
function voiceOf(kind: SoundKind, rate: number, seconds: number): Voice {
  const random = dice(SOUNDS.indexOf(kind) * 7919 + 17), pinkLeft = pinker(random), pinkRight = pinker(random), one = band(rate, 0.8), two = band(rate, 0.8), three = band(rate, 6), tau = 2 * Math.PI;
  const slow = (t: number, hertz: number, turn = 0) => 0.5 + 0.5 * Math.sin(tau * hertz * t + turn), sine = (hertz: number, t: number) => Math.sin(tau * hertz * t);
  let brownLeft = 0, brownRight = 0;
  const brown = (): [number, number] => { brownLeft = (brownLeft + 0.02 * noise(random)) / 1.02; brownRight = (brownRight + 0.02 * noise(random)) / 1.02; return [brownLeft * 3.2, brownRight * 3.2]; };
  const bell = (t: number, hertz: number, fade: number) => [1, 2.76, 5.4, 8.93].reduce((sum, ratio, k) => sum + sine(hertz * ratio, t) * Math.exp(-t * fade * (1 + k * 0.9)) / (1 + k * 1.6), 0) * 0.4;
  if (kind === 'white') return () => [noise(random) * 0.22, noise(random) * 0.22];
  if (kind === 'pink') return () => [pinkLeft(), pinkRight()];
  if (kind === 'brown') return brown;
  if (kind === 'rain' || kind === 'storm') {
    const drops = events(rate, random, 90, () => 900 + random() * 5200, (hertz, age) => sine(hertz * (1 + age * 3), age) * Math.exp(-age * 190) * 0.16, 0.03), rolls = events(rate, random, kind === 'storm' ? 1 / 11 : 0, () => random(), (size, age) => Math.exp(-age * 0.75) * Math.min(1, age * 7) * (0.5 + size) * (0.6 + 0.4 * Math.sin(age * 9 + size * 40)), 7), deep = band(rate, 0.7);
    return (_t, i) => { const [l, r] = drops(i), [a, b] = brown(), [roll] = rolls(i), thunder = roll ? deep(a, 160, 'low') * roll * 3 : 0; return [one(noise(random), 1500, 'high') * 0.07 + a * 0.16 + l + thunder, two(noise(random), 1500, 'high') * 0.07 + b * 0.16 + r + thunder]; };
  }
  if (kind === 'wind') return t => { const force = 0.35 + 0.65 * slow(t, 0.11) * slow(t, 0.047, 1), hertz = 220 + 620 * force; return [one(noise(random), hertz) * force * 0.42 + three(noise(random), hertz * 1.7) * force * 0.03, two(noise(random), hertz * 1.06) * force * 0.42]; };
  if (kind === 'waves') return t => { const wave = slow(t, 0.1, -1.5) ** 2.4, late = slow(t, 0.1, -1.9) ** 2.4, [a, b] = brown(); return [one(noise(random), 500 + 2600 * wave, 'low') * wave * 0.4 + a * 0.22, two(noise(random), 500 + 2600 * late, 'low') * late * 0.4 + b * 0.22]; };
  if (kind === 'stream') { const drips = events(rate, random, 26, () => 420 + random() * 1100, (hertz, age) => sine(hertz * (1 + age * 9), age) * Math.exp(-age * 45) * 0.11, 0.1); return (t, i) => { const [l, r] = drips(i); return [one(noise(random), 900 + 300 * slow(t, 0.7)) * 0.16 + l, two(noise(random), 1100 + 300 * slow(t, 0.6)) * 0.16 + r]; }; }
  if (kind === 'fire') { const cracks = events(rate, random, 9, () => [0.2 + random() ** 3, 900 + random() * 3000], ([size, hertz], age) => (sine(hertz!, age) * 0.5 + noise(random) * 0.6) * Math.exp(-age * 210) * size! * 0.7, 0.04); return (t, i) => { const [l, r] = cracks(i), [a, b] = brown(); return [a * (0.3 + 0.12 * slow(t, 2.3)) + l, b * (0.3 + 0.12 * slow(t, 1.9)) + r]; }; }
  if (kind === 'night') return t => { const chirp = (shift: number, hertz: number, pace: number) => { const at = (t * pace + shift) % 1; return at < 0.36 ? sine(hertz, t) * Math.max(0, sine(pace * 26, t)) * Math.sin(Math.PI * at / 0.36) * 0.1 : 0; }, [a, b] = brown(); return [chirp(0, 4300, 0.9) + chirp(0.55, 3900, 0.7) * 0.4 + a * 0.08, chirp(0.3, 4700, 0.8) + chirp(0.7, 4100, 1.1) * 0.5 + b * 0.08]; };
  if (kind === 'birds') { const songs = events(rate, random, 1.3, () => ({ base: 2300 + random() * 2400, way: random() * 2 - 1, notes: 2 + Math.floor(random() * 5), long: 0.07 + random() * 0.09 }), (bird, age) => { const n = Math.floor(age / bird.long), at = age / bird.long - n; return n < bird.notes ? sine(bird.base * (1 + 0.12 * Math.sin(n * 2.1 + bird.way * 3)) + bird.way * 260 * at, age) * Math.sin(Math.PI * at) ** 2 * 0.15 : 0; }, 0.9); return (_t, i) => { const [l, r] = songs(i); return [l + pinkLeft() * 0.05, r + pinkRight() * 0.05]; }; }
  if (kind === 'engine') return t => { const f = 46 + 3 * slow(t, 0.2); let sum = 0; for (let k = 1; k < 9; k += 1) sum += Math.sin(tau * f * k * t + k) / k; return sum * 0.2 * (0.8 + 0.2 * sine(f / 2, t)) + one(noise(random), 300, 'low') * 0.12; };
  if (kind === 'heartbeat') return t => { const at = t % 0.92, thump = (since: number, size: number) => since < 0 ? 0 : sine(52 + 28 * Math.exp(-since * 30), since) * Math.exp(-since * 17) * size; return thump(at, 0.85) + thump(at - 0.27, 0.6); };
  if (kind === 'clock') return t => { const at = t % 1; return (sine(Math.floor(t) % 2 ? 2100 : 2600, at) + noise(random) * 0.6) * Math.exp(-at * 170) * 0.4; };
  if (kind === 'typing') { const keys = events(rate, random, 6.5, () => [0.5 + random() * 0.5, 1700 + random() * 1500], ([size, hertz], age) => (noise(random) * 0.7 + sine(hertz!, age) * 0.4) * (Math.exp(-age * 230) + 0.5 * Math.exp(-Math.abs(age - 0.065) * 260)) * size! * 0.35, 0.12); return (_t, i) => keys(i); }
  if (kind === 'crowd') return t => { let l = 0, r = 0; for (let k = 0; k < 7; k += 1) { const talk = Math.max(0, Math.sin(t * (2.3 + k * 0.37) + k * 2) * Math.sin(t * (0.6 + k * 0.11) + k)), hum = Math.sin(tau * (105 + k * 21) * t + 3 * Math.sin(t * (1 + k * 0.3))) * talk; l += hum * (k % 2 ? 1 : 0.5); r += hum * (k % 2 ? 0.5 : 1); } return [l * 0.05 + one(noise(random), 520) * 0.22, r * 0.05 + two(noise(random), 640) * 0.22]; };
  if (kind === 'applause') { const claps = events(rate, random, 190, () => 900 + random() * 1500, (hertz, age) => (noise(random) + sine(hertz, age) * 0.5) * Math.exp(-age * 130) * 0.13, 0.04), end = seconds; return (t, i) => { const swell = Math.min(1, t / 0.7, Math.max(0, end - t) / 1.2), [l, r] = claps(i); return [l * swell, r * swell]; }; }
  if (kind === 'alarm') return t => { const on = (t % 1) < 0.62 && (t % 0.155) < 0.09; return on ? Math.tanh(sine(1046, t) * 2) * 0.3 : 0; };
  if (kind === 'whoosh') return t => { const way = t / 0.8, force = Math.sin(Math.PI * Math.min(1, way)) ** 2, v = one(noise(random), 300 + 3400 * way * way + 200, 'band') * force * 0.7; return [v * (1.2 - way), v * (0.2 + way)]; };
  if (kind === 'click') return t => (noise(random) * 0.5 + sine(2400, t)) * Math.exp(-t * 220) * 0.5;
  if (kind === 'pop') return t => sine(380 + 900 * Math.min(1, t * 11), t) * Math.exp(-t * 38) * 0.7;
  if (kind === 'ding') return t => bell(t, 1318, 2.4);
  if (kind === 'beep') return t => sine(1000, t) * Math.min(1, t * 200, (0.3 - t) * 200) * 0.35;
  if (kind === 'coin') return t => (t < 0.08 ? Math.tanh(sine(988, t) * 3) : Math.tanh(sine(1319, t) * 3) * Math.exp(-(t - 0.08) * 6)) * 0.25;
  if (kind === 'laser') return t => Math.tanh(Math.sin(tau * (420 * t + 260 * (1 - Math.exp(-t * 9)))) * 3) * Math.exp(-t * 8) * 0.35;
  if (kind === 'boom') return t => sine(38 + 60 * Math.exp(-t * 14), t) * Math.exp(-t * 2.4) * 0.9 + one(noise(random), 900 * Math.exp(-t * 3) + 60, 'low') * Math.exp(-t * 3.4) * 0.7;
  if (kind === 'thunder') return t => Math.tanh(one(brown()[0], 900 * Math.exp(-t * 1.6) + 70, 'low') * Math.exp(-t * 0.75) * Math.min(1, t * 25) * (0.7 + 0.3 * Math.sin(t * 13)) * 3) * 0.95;
  if (kind === 'riser') return t => { const way = t / 2.5; return (one(noise(random), 300 + 5200 * way ** 2) * 0.5 + sine(220 * 2 ** (way * 1.5) * 0.7, t) * 0.16) * way ** 1.6; };
  if (kind === 'success') return t => [[0, 1047], [0.12, 1319], [0.24, 1568]].reduce((sum, [at, hertz]) => sum + (t > at! ? bell(t - at!, hertz!, 5) : 0), 0) * 0.7;
  if (kind === 'error') return t => (t % 0.3) < 0.22 ? Math.tanh(sine(165, t) * 2.5) * 0.3 * Math.min(1, (t % 0.3) * 100, (0.22 - t % 0.3) * 100) : 0;
  if (kind === 'drumroll') return t => { const at = t % 0.045, end = t > 2 ? Math.exp(-(t - 2) * 14) : 0.35 + 0.65 * t / 2; return (one(noise(random), 1800) * 1.1 + sine(185, at) * 0.5) * Math.exp(-at * 40) * end * 0.8; };
  if (kind === 'knock') return t => { const at = t % 0.22; return t < 0.66 ? (sine(170, at) + sine(320, at) * 0.4) * Math.exp(-at * 45) * 0.7 : 0; };
  return t => { const snap = (at: number) => at < 0 ? 0 : (noise(random) * 0.8 + sine(3100, at) * 0.3) * Math.exp(-at * 120); return (snap(t) + snap(t - 0.11) * 0.8) * 0.5; }; // camera
}
/** A sound of the list. Those that go on are the same from any moment on, as long as they are read forwards. */
export function madeSound(kind: SoundKind, rate: number, seconds = Infinity): Maker {
  let voice = voiceOf(kind, rate, seconds), at = 0;
  const step = () => { const value = voice(at / rate, at); at += 1; return typeof value === 'number' ? [value, value] as const : value; };
  return (from, count) => {
    const first = Math.round(from * rate), left = new Float32Array(count), right = new Float32Array(count), end = Math.min(ONCE[kind] ?? Infinity, seconds) * rate;
    if (first < at) { voice = voiceOf(kind, rate, seconds); at = 0; }
    // What lies far ahead of a steady sound need not be worked out one by one.
    if (first - at > rate * 30 && !ONCE[kind]) at = first - rate; 
    while (at < first) step();
    for (let i = 0; i < count && at < end; i += 1) { const [l, r] = step(); left[i] = l; right[i] = r; }
    return [left, right];
  };
}

/* ---------- Music from notes ---------- */

export const PLAYERS = ['piano', 'epiano', 'guitar', 'bass', 'strings', 'pad', 'organ', 'flute', 'brass', 'lead', 'bell', 'marimba', 'harp', 'sitar', 'choir'] as const;
export type Player = typeof PLAYERS[number];
interface Tone { harmonics: readonly number[]; attack: number; /** How fast it dies away by itself; 0 holds. */ fade: number; release: number; sway?: number; spread?: number; level: number }
const TONES: Record<Player, Tone> = {
  piano: { harmonics: [1, 0.55, 0.32, 0.2, 0.12, 0.08, 0.05], attack: 0.004, fade: 1.5, release: 0.18, level: 0.3 }, epiano: { harmonics: [1, 0.1, 0.02, 0.22, 0, 0, 0.05], attack: 0.004, fade: 1.1, release: 0.2, level: 0.34 },
  guitar: { harmonics: [1, 0.7, 0.45, 0.35, 0.22, 0.16, 0.1, 0.07], attack: 0.002, fade: 2.6, release: 0.12, level: 0.26 }, bass: { harmonics: [1, 0.5, 0.25, 0.1], attack: 0.006, fade: 0.9, release: 0.08, level: 0.42 },
  strings: { harmonics: [1, 0.5, 0.42, 0.3, 0.2, 0.14, 0.1, 0.07], attack: 0.14, fade: 0, release: 0.3, sway: 0.004, spread: 0.0035, level: 0.15 }, pad: { harmonics: [1, 0.35, 0.18, 0.08], attack: 0.5, fade: 0, release: 0.9, sway: 0.002, spread: 0.005, level: 0.2 },
  organ: { harmonics: [1, 0.8, 0.5, 0.5, 0, 0.3, 0, 0.25], attack: 0.01, fade: 0, release: 0.06, level: 0.15 }, flute: { harmonics: [1, 0.22, 0.09, 0.03], attack: 0.06, fade: 0, release: 0.1, sway: 0.004, level: 0.3 },
  brass: { harmonics: [1, 0.85, 0.7, 0.5, 0.36, 0.25, 0.16, 0.1], attack: 0.05, fade: 0, release: 0.12, sway: 0.002, level: 0.14 }, lead: { harmonics: [1, 0, 0.33, 0, 0.2, 0, 0.14, 0, 0.1], attack: 0.006, fade: 0, release: 0.07, sway: 0.003, level: 0.2 },
  bell: { harmonics: [1, 0, 0.5, 0, 0.3, 0.2], attack: 0.002, fade: 1.6, release: 1.4, level: 0.25 }, marimba: { harmonics: [1, 0, 0, 0.32, 0, 0, 0, 0, 0, 0.08], attack: 0.002, fade: 6, release: 0.2, level: 0.42 },
  harp: { harmonics: [1, 0.4, 0.2, 0.1, 0.05], attack: 0.003, fade: 1.8, release: 0.7, level: 0.3 }, sitar: { harmonics: [1, 0.8, 0.75, 0.6, 0.55, 0.45, 0.35, 0.3, 0.2], attack: 0.003, fade: 1.7, release: 0.3, sway: 0.006, level: 0.14 },
  choir: { harmonics: [1, 0.6, 0.5, 0.12, 0.08], attack: 0.2, fade: 0, release: 0.4, sway: 0.006, spread: 0.004, level: 0.17 },
};
export const DRUMS = ['kick', 'snare', 'hat', 'open', 'clap', 'tom', 'shaker', 'crash', 'rim', 'cowbell'] as const;
export type Drum = typeof DRUMS[number];
const HITS: Record<Drum, number> = { kick: 0.4, snare: 0.25, hat: 0.06, open: 0.35, clap: 0.22, tom: 0.4, shaker: 0.09, crash: 1.8, rim: 0.05, cowbell: 0.3 };

export interface Note { at: number; long: number; hertz: number; loud: number }
export interface Score { seconds: number; tracks: Array<{ play: Player; notes: Note[]; pan: number }>; hits: Array<{ drum: Drum; at: number; loud: number }>; room: boolean }
const STEPS: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
export function hertzOf(name: string): number | undefined {
  const match = /^([a-g])([#b♯♭]?)(-?\d)$/i.exec(name);
  return match ? 440 * 2 ** ((STEPS[match[1]!.toLowerCase()]! + (/[#♯]/.test(match[2]!) ? 1 : match[2] ? -1 : 0) + (Number(match[3]) + 1) * 12 - 69) / 12) : undefined;
}
/** Notes such as "C4 E4:2 [C4 E4 G4]:4 r | A3:0.5!": length in beats after a colon, ! louder, r a rest. */
export function readNotes(text: string, beat: number): { notes: Note[]; beats: number } | string {
  const notes: Note[] = [];
  let at = 0;
  for (const word of text.replace(/\|/g, ' ').match(/\[[^\]]*\]\S*|\S+/g) ?? []) {
    const match = /^(\[[^\]]*\]|[^:!*\s]+)(?::(\d*\.?\d+(?:\/\d+)?))?(!?)(?:\*(\d{1,2}))?$/.exec(word);
    if (!match) return `the note "${word.slice(0, 20)}" cannot be read; write C4, F#3:0.5, [C4 E4 G4]:2 or r`;
    const [over, under] = (match[2] ?? '1').split('/'), long = Number(over) / Number(under ?? 1), names = match[1]!.startsWith('[') ? match[1]!.slice(1, -1).trim().split(/[\s,]+/) : [match[1]!];
    if (!(long > 0) || long > 64) return `the length of "${word.slice(0, 20)}" must be between 0 and 64 beats`;
    for (let time = 0; time < Number(match[4] ?? 1); time += 1) {
      if (!/^(?:r|rest|-)$/i.test(match[1]!)) for (const name of names) {
        const hertz = hertzOf(name);
        if (!hertz) return `"${name.slice(0, 12)}" is not a note; write C4, F#3 or Bb5`;
        notes.push({ at: at * beat, long: long * beat, hertz, loud: match[3] ? 1.25 : 0.85 });
      }
      at += long;
    }
  }
  return { notes, beats: at };
}
/** A written piece of music, or why it cannot be read. */
export function readScore(raw: unknown): Score | string {
  if (!raw || typeof raw !== 'object') return 'a tune needs tempo and tracks';
  const tune = raw as Record<string, unknown>, tempo = Number(tune.tempo ?? 100), swing = Math.max(0, Math.min(0.6, Number(tune.swing) || 0)), times = Math.round(Math.max(1, Math.min(64, Number(tune.repeat) || 1)));
  if (!(tempo >= 30 && tempo <= 260)) return 'the tempo of a tune is 30 to 260 beats a minute';
  const beat = 60 / tempo, tracks: Score['tracks'] = [], hits: Score['hits'] = [];
  let beats = 0;
  const listed = Array.isArray(tune.tracks) ? tune.tracks as Array<Record<string, unknown> | null> : [], sizes: number[] = [];
  for (const one of listed.slice(0, 16)) {
    const play = PLAYERS.find(player => player === one?.play);
    if (!play || typeof one?.notes !== 'string') return `every track needs notes and play: ${PLAYERS.join(', ')}`;
    const read = readNotes(one.notes, beat);
    if (typeof read === 'string') return read;
    const volume = typeof one.volume === 'number' ? Math.max(0, Math.min(2, one.volume)) : 1;
    tracks.push({ play, pan: typeof one.pan === 'number' ? Math.max(-1, Math.min(1, one.pan)) : 0, notes: read.notes.map(note => ({ ...note, loud: note.loud * volume })) });
    sizes.push(read.beats); beats = Math.max(beats, read.beats);
  }
  const drums = tune.drums && typeof tune.drums === 'object' ? tune.drums as Record<string, unknown> : {}, patterns = DRUMS.flatMap(drum => typeof drums[drum] === 'string' ? [{ drum, steps: (drums[drum] as string).replace(/[^xX.\-_o]/g, '') }] : []).filter(one => one.steps);
  if (!beats) beats = patterns.length ? 4 * Math.max(1, Math.min(200, Number(tune.bars) || 4)) : 0;
  if (!beats) return 'the tune has no notes';
  beats = Math.ceil(beats - 1e-6);
  // A shorter track, such as a bass line, starts again until the longest one ends.
  tracks.forEach((track, i) => { const size = sizes[i]!, own = track.notes; if (size > 0) for (let from = size; from < beats - 1e-6; from += size) track.notes = [...track.notes, ...own.filter(note => note.at / beat + from < beats - 1e-6).map(note => ({ ...note, at: note.at + from * beat }))]; });
  // Four signs are one beat; a pattern starts again until the tune ends.
  for (const { drum, steps } of patterns) for (let i = 0; i < beats * 4; i += 1) { const sign = steps[i % steps.length]!; if (/[xXo]/.test(sign)) hits.push({ drum, at: (i / 4 + (i % 2 ? swing / 4 : 0)) * beat, loud: sign === 'X' ? 1.2 : sign === 'x' ? 0.85 : 0.45 }); }
  const once = beats * beat, seconds = once * times + 1.5;
  if (seconds > 1800) return 'a tune can be up to 30 minutes long';
  const again = <T extends { at: number }>(list: T[]) => times === 1 ? list : Array.from({ length: times }, (_unused, i) => list.map(one => ({ ...one, at: one.at + i * once }))).flat();
  for (const track of tracks) track.notes = again(track.notes).sort((a, b) => a.at - b.at);
  return { seconds, tracks, hits: again(hits).sort((a, b) => a.at - b.at), room: tune.room !== false };
}

/** Plays a score. Any stretch can be asked for; the room's echo is right when read from the start on. */
export function played(score: Score, rate: number): Maker {
  let echoing = score.room ? reverb('room', rate) : undefined, next = 0;
  const loudest = 0.6 / Math.max(1, Math.sqrt(score.tracks.length + (score.hits.length ? 1 : 0)) * 0.8), longest = score.tracks.map(track => track.notes.reduce((most, note) => Math.max(most, note.long), 0) + TONES[track.play].release);
  return (from, count) => {
    const out = [new Float32Array(count), new Float32Array(count)] as const, first = Math.round(from * rate), end = from + count / rate;
    if (first !== next && echoing) echoing = reverb('room', rate);
    next = first + count;
    score.tracks.forEach(({ play, notes, pan }, index) => {
      const tone = TONES[play];
      let low = 0, high = notes.length;
      while (low < high) { const middle = (low + high) >> 1; if (notes[middle]!.at < from - longest[index]!) low = middle + 1; else high = middle; }
      for (let n = low; n < notes.length && notes[n]!.at < end; n += 1) {
        const note = notes[n]!, begins = Math.round(note.at * rate), stops = Math.round((note.at + note.long + tone.release) * rate), start = Math.max(0, begins - first), stop = Math.min(count, stops - first);
        if (stop <= start) continue;
        const voices = tone.spread ? [1 - tone.spread, 1 + tone.spread] : [1];
        voices.forEach((detune, v) => {
          const side = Math.max(-1, Math.min(1, pan + (voices.length > 1 ? v * 1.2 - 0.6 : 0))), l = Math.sqrt((1 - side) / 2) * 1.414, r = Math.sqrt((1 + side) / 2) * 1.414;
          tone.harmonics.forEach((size, h) => {
            const hertz = note.hertz * detune * (h + 1) * (play === 'piano' ? 1 + 0.0003 * h * h : 1);
            if (!size || hertz > rate * 0.42) return;
            // Turned step by step instead of worked out anew for every sample.
            const turn = 2 * Math.PI * hertz / rate, dies = tone.fade ? tone.fade * (1 + h * 0.55) * Math.sqrt(note.hertz / 260) : 0, level = tone.level * size * note.loud * loudest / voices.length * (voices.length > 1 ? 1.4 : 1);
            for (let i = start; i < stop; i += 64) {
              const age = (first + i - begins) / rate, sway = tone.sway ? tone.sway * hertz / 5.2 * (1 - Math.cos(2 * Math.PI * 5.2 * Math.max(0, age - 0.25))) * (age > 0.25 ? 1 : 0) : 0;
              const speed = tone.sway && age > 0.25 ? turn * (1 + tone.sway * Math.sin(2 * Math.PI * 5.2 * (age - 0.25))) : turn;
              let re = Math.cos(turn * (first + i - begins) + sway), im = Math.sin(turn * (first + i - begins) + sway);
              const c = Math.cos(speed), s = Math.sin(speed), near = Math.min(stop, i + 64);
              const envelope = (t: number) => Math.min(1, t / tone.attack) * (dies ? Math.exp(-t * dies) : 1) * (t > note.long ? Math.max(0, 1 - (t - note.long) / tone.release) ** 2 : 1), a = envelope(age), b = envelope((first + near - begins) / rate), slope = (b - a) / (near - i);
              for (let k = i; k < near; k += 1) { const value = im * level * (a + slope * (k - i)); out[0][k]! += value * l; out[1][k]! += value * r; const x = re * c - im * s; im = re * s + im * c; re = x; }
            }
          });
        });
      }
    });
    for (const hit of score.hits) {
      if (hit.at + HITS[hit.drum] < from || hit.at >= end) { if (hit.at >= end) break; continue; }
      const begins = Math.round(hit.at * rate), start = Math.max(0, begins - first), stop = Math.min(count, begins + Math.round(HITS[hit.drum] * rate) - first), random = dice(begins + 1);
      for (let i = begins - first; i < start; i += 1) random();
      let before = 0, slow = 0;
      for (let i = start; i < stop; i += 1) {
        const t = (first + i - begins) / rate, white = noise(random), high = white - before; before = white; slow += (white - slow) * 0.25;
        const tick = (hertz: number, fade: number) => Math.sin(2 * Math.PI * hertz * t) * Math.exp(-t * fade);
        const value = hit.drum === 'kick' ? Math.sin(2 * Math.PI * (48 * t + 5.5 * (1 - Math.exp(-t * 32)))) * Math.exp(-t * 9) * 1.1 + high * Math.exp(-t * 400) * 0.1
          : hit.drum === 'snare' ? tick(190, 24) * 0.5 + high * Math.exp(-t * 20) * 0.32 : hit.drum === 'hat' ? high * Math.exp(-t * 90) * 0.24 : hit.drum === 'open' ? high * Math.exp(-t * 11) * 0.2
            : hit.drum === 'clap' ? slow * (Math.exp(-(t % 0.011) * 260) * (t < 0.033 ? 1 : 0) + Math.exp(-t * 22) * 0.6) * 1.1 : hit.drum === 'tom' ? Math.sin(2 * Math.PI * (95 * t + 2.6 * (1 - Math.exp(-t * 18)))) * Math.exp(-t * 8) * 0.8
              : hit.drum === 'shaker' ? high * Math.sin(Math.PI * Math.min(1, t / 0.09)) * 0.12 : hit.drum === 'crash' ? high * Math.exp(-t * 2.6) * 0.24 : hit.drum === 'rim' ? tick(1700, 130) * 0.5 : (tick(562, 12) + tick(845, 14)) * 0.25;
        out[0][i]! += value * hit.loud * loudest; out[1][i]! += value * hit.loud * loudest;
      }
    }
    echoing?.(out);
    return [...out];
  };
}
