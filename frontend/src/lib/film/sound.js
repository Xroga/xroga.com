/**
 * The sound of a film, computed sample by sample on the person's device: composed music, effects, the surroundings, and
 * voices laid over them. Nothing is downloaded and the same film always sounds the same. Xroga's own code.
 */
import { seeded, seedOf } from './scene.js';

const RATE = 44100;
const hertz = (midi) => 440 * 2 ** ((midi - 69) / 12);

const MOODS = {
  calm: { tempo: 72, root: 60, scale: [0, 2, 4, 7, 9], chords: [0, 9, 5, 7], lead: 'flute', density: 0.45, drums: 0 },
  happy: { tempo: 112, root: 60, scale: [0, 2, 4, 5, 7, 9, 11], chords: [0, 5, 9, 7], lead: 'pluck', density: 0.75, drums: 1 },
  wonder: { tempo: 80, root: 62, scale: [0, 2, 4, 6, 7, 9, 11], chords: [0, 2, 9, 7], lead: 'bell', density: 0.5, drums: 0 },
  adventure: { tempo: 120, root: 57, scale: [0, 2, 3, 5, 7, 8, 10], chords: [0, 8, 3, 10], lead: 'brass', density: 0.7, drums: 2 },
  tense: { tempo: 96, root: 52, scale: [0, 1, 3, 5, 7, 8, 11], chords: [0, 1, 0, 8], lead: 'pluck', density: 0.35, drums: 1 },
  sad: { tempo: 66, root: 57, scale: [0, 2, 3, 5, 7, 8, 10], chords: [0, 5, 8, 7], lead: 'flute', density: 0.35, drums: 0 },
  energy: { tempo: 128, root: 57, scale: [0, 3, 5, 7, 10], chords: [0, 0, 8, 10], lead: 'synth', density: 0.8, drums: 3 },
  dreamy: { tempo: 70, root: 65, scale: [0, 2, 4, 7, 11], chords: [0, 9, 2, 7], lead: 'bell', density: 0.4, drums: 0 },
};

/** The notes of a piece: bass, chords, a tune that returns, and drums. `key`, `tempo`, `scale`, `chords` may be given. */
function composeScore(music, seconds) {
  const m = { ...(MOODS[music.mood] || MOODS.calm), ...music };
  const random = seeded(seedOf(music.seed ?? music.mood ?? 'calm')), beat = 60 / m.tempo, bar = beat * 4, notes = [];
  const tune = (i, octave) => m.root + m.scale[((i % m.scale.length) + m.scale.length) % m.scale.length] + 12 * (Math.floor(i / m.scale.length) + octave);
  // Two short phrases, answered and repeated, so it is heard as a melody and not as chance.
  const phrase = () => { let step = Math.floor(random() * 3); return Array.from({ length: 8 }, (_, i) => { step += Math.round((random() - 0.5) * 4); step = Math.max(-2, Math.min(9, step)); return random() < m.density || i === 0 ? step : null; }); };
  const phrases = [phrase(), phrase()];
  for (let b = 0; b * bar < seconds; b++) {
    const start = b * bar, chord = m.root + m.chords[b % m.chords.length], minor = m.scale.includes((m.chords[b % m.chords.length] + 3) % 12) && !m.scale.includes((m.chords[b % m.chords.length] + 4) % 12);
    for (const third of [0, minor ? 3 : 4, 7]) notes.push({ t: start, d: bar * 0.98, n: chord + third, inst: 'pad', v: 0.11 });
    for (let k = 0; k < (m.drums > 1 ? 8 : 4); k++) notes.push({ t: start + (k * bar) / (m.drums > 1 ? 8 : 4), d: (bar / (m.drums > 1 ? 8 : 4)) * 0.9, n: chord - 24 + (k % 4 === 2 ? 7 : 0), inst: 'bass', v: 0.2 });
    phrases[(b >> 1) % 2].forEach((step, i) => { if (step !== null) notes.push({ t: start + (i * bar) / 8, d: (bar / 8) * (m.lead === 'flute' || m.lead === 'brass' ? 1.6 : 2.4), n: tune(step + (b % 4 === 3 && i > 5 ? -step : 0), 1), inst: m.lead, v: 0.16 }); });
    if (m.drums) for (let k = 0; k < 8; k++) {
      const t = start + (k * bar) / 8;
      if (k % 4 === 0 || (m.drums === 3 && k % 2 === 0)) notes.push({ t, d: 0.25, n: 36, inst: 'kick', v: 0.5 });
      if (k % 4 === 2 && m.drums > 1) notes.push({ t, d: 0.2, n: 38, inst: 'snare', v: 0.24 });
      if (m.drums > 1 || k % 2) notes.push({ t, d: 0.05, n: 42, inst: 'hat', v: 0.08 });
    }
  }
  return notes.filter((note) => note.t < seconds);
}

const INSTRUMENTS = {
  pad: { wave: [1, 0.3, 0.12], attack: 0.35, release: 0.5, fall: 0 },
  bass: { wave: [1, 0.45, 0.15], attack: 0.01, release: 0.06, fall: 2.2 },
  flute: { wave: [1, 0.12, 0.05], attack: 0.08, release: 0.15, fall: 0.3, shake: 0.006 },
  pluck: { wave: [1, 0.5, 0.33, 0.2], attack: 0.004, release: 0.08, fall: 6 },
  bell: { wave: [1, 0, 0.6, 0, 0.25, 0.1], attack: 0.003, release: 0.4, fall: 2.6 },
  brass: { wave: [1, 0.75, 0.5, 0.3, 0.2], attack: 0.05, release: 0.12, fall: 0.6, shake: 0.004 },
  synth: { wave: [1, 0, 0.33, 0, 0.2, 0, 0.14], attack: 0.005, release: 0.05, fall: 2 },
};

function addTone(left, right, note, gain = 1) {
  const from = Math.floor(note.t * RATE);
  if (note.inst === 'kick' || note.inst === 'snare' || note.inst === 'hat') {
    const random = seeded(Math.floor(note.t * 1000) + note.n), long = Math.floor(note.d * RATE);
    let last = 0;
    for (let i = 0; i < long && from + i < left.length; i++) {
      const s = i / RATE, noise = random() * 2 - 1;
      let v = 0;
      if (note.inst === 'kick') v = Math.sin(2 * Math.PI * (48 * s + (90 / 28) * (1 - Math.exp(-28 * s)))) * Math.exp(-14 * s);
      else if (note.inst === 'snare') v = (noise * 0.7 + Math.sin(2 * Math.PI * 185 * s) * 0.4) * Math.exp(-22 * s);
      else v = (noise - last) * 0.6 * Math.exp(-70 * s);
      last = noise;
      left[from + i] += v * note.v * gain; right[from + i] += v * note.v * gain;
    }
    return;
  }
  const i0 = INSTRUMENTS[note.inst] || INSTRUMENTS.pluck, f = hertz(note.n), long = Math.floor((note.d + i0.release) * RATE);
  const side = note.inst === 'pad' ? ((note.n % 12) / 12 - 0.5) * 0.7 : note.inst === 'bass' ? 0 : Math.sin(note.n) * 0.3;
  const weight = i0.wave.reduce((a, b) => a + b, 0);
  for (let i = 0; i < long && from + i < left.length; i++) {
    const s = i / RATE, level = Math.min(1, s / i0.attack) * Math.exp(-i0.fall * s) * (s > note.d ? Math.max(0, 1 - (s - note.d) / i0.release) : 1);
    const phase = 2 * Math.PI * f * s + (i0.shake ? Math.sin(2 * Math.PI * 5.2 * s) * i0.shake * f * Math.min(1, s * 3) / 5.2 : 0);
    let v = 0;
    for (let h = 0; h < i0.wave.length; h++) if (i0.wave[h] && f * (h + 1) < RATE / 2) v += i0.wave[h] * Math.sin(phase * (h + 1));
    v = (v / weight) * level * note.v * gain;
    left[from + i] += v * (1 - side); right[from + i] += v * (1 + side);
  }
}

/** One effect: seconds long, and its value at a moment. Noise is filtered by `soft` (0 bright .. 1 dull). */
const EFFECTS = {
  whoosh: { d: 0.8, soft: 0.85, at: (s, n) => n * Math.sin(Math.PI * Math.min(1, s / 0.8)) ** 2 * 1.6 },
  pop: { d: 0.15, at: (s) => Math.sin(2 * Math.PI * (380 * s + 1800 * s * s)) * Math.exp(-30 * s) },
  click: { d: 0.05, at: (s, n) => n * Math.exp(-160 * s) },
  thud: { d: 0.4, soft: 0.95, at: (s, n) => (Math.sin(2 * Math.PI * 70 * s) + n * 2) * Math.exp(-12 * s) },
  step: { d: 0.12, soft: 0.9, at: (s, n) => n * Math.exp(-40 * s) * 1.6 },
  splash: { d: 1.1, soft: 0.6, at: (s, n) => n * Math.min(1, s * 30) * Math.exp(-4 * s) * 1.4 },
  bell: { d: 1.6, at: (s) => (Math.sin(2 * Math.PI * 880 * s) + 0.5 * Math.sin(2 * Math.PI * 2430 * s)) * Math.exp(-3 * s) * 0.6 },
  chirp: { d: 0.5, at: (s) => Math.sin(2 * Math.PI * (2600 * s + 90 * Math.sin(2 * Math.PI * 11 * s) / 11)) * Math.max(0, Math.sin(Math.PI * (s % 0.17) / 0.11)) * (s % 0.17 < 0.11 ? 0.5 : 0) },
  magic: { d: 1.4, at: (s) => Math.sin(2 * Math.PI * hertz(72 + [0, 4, 7, 11, 12, 16][Math.floor(s * 9) % 6]) * s) * Math.exp(-2.2 * s) * 0.7 },
  roar: { d: 1.4, soft: 0.93, at: (s, n) => (n * 3 + Math.sign(Math.sin(2 * Math.PI * (85 * s - 14 * s * s))) * 0.25) * Math.sin(Math.PI * s / 1.4) * (0.75 + 0.25 * Math.sin(2 * Math.PI * 28 * s)) },
  engine: { d: 2, soft: 0.8, at: (s, n) => (Math.sin(2 * Math.PI * 55 * s) + Math.sin(2 * Math.PI * 112 * s) * 0.6 + n) * 0.45 * Math.min(1, s * 4, (2 - s) * 4) },
  thunder: { d: 3, soft: 0.975, at: (s, n) => n * 6 * Math.min(1, s * 12) * Math.exp(-1.1 * s) },
  laugh: { d: 0.9, at: (s) => Math.sin(2 * Math.PI * (320 * s + 3 * Math.sin(2 * Math.PI * 6 * s))) * Math.max(0, Math.sin(2 * Math.PI * 5.5 * s)) * (1 - s / 0.9) * 0.6 },
  success: { d: 0.9, at: (s) => Math.sin(2 * Math.PI * hertz([72, 76, 79, 84][Math.min(3, Math.floor(s * 8))]) * s) * Math.exp(-2.5 * s) * 0.7 },
};

function addEffect(left, right, name, at, gain = 0.5) {
  const effect = EFFECTS[name] || EFFECTS.pop, random = seeded(seedOf(name + at)), from = Math.floor(at * RATE);
  let held = 0;
  for (let i = 0; i < effect.d * RATE && from + i < left.length; i++) {
    held += (random() * 2 - 1 - held) * (1 - (effect.soft ?? 0));
    const v = effect.at(i / RATE, held) * gain;
    if (from + i >= 0) { left[from + i] += v; right[from + i] += v; }
  }
}

/** The surroundings of a place, for a stretch of the film: wind, sea, rain, forest, night, city, fire, space, water. */
function addAmbience(left, right, kind, start, seconds, gain = 0.18) {
  const random = seeded(seedOf(kind + start)), from = Math.floor(start * RATE), long = Math.floor(seconds * RATE);
  const soft = { rain: 0.45, sea: 0.93, wind: 0.985, forest: 0.98, night: 0.99, city: 0.975, fire: 0.96, space: 0.995, water: 0.8 }[kind] ?? 0.98;
  let a = 0, b = 0;
  for (let i = 0; i < long && from + i < left.length; i++) {
    const s = i / RATE, edge = Math.min(1, s * 2, (seconds - s) * 2);
    a += (random() * 2 - 1 - a) * (1 - soft); b += (random() * 2 - 1 - b) * (1 - soft);
    const swell = kind === 'sea' ? 0.35 + 0.65 * Math.max(0, Math.sin((s * Math.PI * 2) / 7)) : kind === 'wind' ? 0.6 + 0.4 * Math.sin(s * 0.9) * Math.sin(s * 0.37) : 1;
    const lift = Math.min(9, 0.6 / Math.sqrt(1 - soft));
    let l = a * lift * swell, r = b * lift * swell;
    if (kind === 'night') { const c = Math.sin(2 * Math.PI * 4300 * s) * (Math.sin(2 * Math.PI * 14 * s) > 0.2 && s % 0.9 < 0.35 ? 0.25 : 0); l += c; r += c * 0.6; }
    if (kind === 'fire' && random() < 0.0005) { l += (random() - 0.5) * 5; r += (random() - 0.5) * 5; }
    if (kind === 'space') { const hum = Math.sin(2 * Math.PI * 58 * s) * 0.25 + Math.sin(2 * Math.PI * 87 * s) * 0.12; l += hum; r += hum; }
    left[from + i] += l * gain * edge; right[from + i] += r * gain * edge;
  }
  if (kind === 'forest') for (let t = start + 0.6; t < start + seconds - 0.6; t += 1.1 + random() * 2.4) addEffect(left, right, 'chirp', t, 0.06 + random() * 0.08);
}

/** A voice recording laid into the mix at a time; `samples` is one channel at `rate`. */
function addVoice(left, right, samples, rate, at, gain = 1) {
  const from = Math.floor(at * RATE), long = Math.floor((samples.length / rate) * RATE);
  for (let i = 0; i < long && from + i < left.length; i++) {
    const x = (i * rate) / RATE, k = Math.floor(x), v = (samples[k] + ((samples[k + 1] ?? samples[k]) - samples[k]) * (x - k)) * gain;
    left[from + i] += v; right[from + i] += v;
  }
}
/** How loud a recording is, thirty times a second, 0..1: what moves a mouth. */
function loudnessOf(samples, rate, each = 30) {
  const span = Math.max(1, Math.floor(rate / each)), out = [];
  for (let i = 0; i < samples.length; i += span) { let sum = 0, n = 0; for (let k = i; k < Math.min(samples.length, i + span); k++) { sum += samples[k] * samples[k]; n++; } out.push(Math.sqrt(sum / n)); }
  const top = Math.max(0.02, ...out);
  return out.map((v) => Math.min(1, v / top));
}

/**
 * The whole sound track. Music steps back under voices; the end fades; peaks are rounded and not cut.
 * { seconds, music, ambience: [{kind, at, seconds}], effects: [{name, at}], voices: [{samples, rate, at}] }
 */
function mixSound({ seconds, music, ambience = [], effects = [], voices = [] }) {
  const long = Math.max(1, Math.ceil(seconds * RATE)), left = new Float32Array(long), right = new Float32Array(long);
  if (music && music.mood !== 'none') {
    for (const note of composeScore(music, seconds)) addTone(left, right, note, (music.volume ?? 0.6));
    for (const voice of voices) {
      const from = Math.floor((voice.at - 0.25) * RATE), to = Math.floor((voice.at + voice.samples.length / voice.rate + 0.35) * RATE);
      for (let i = Math.max(0, from); i < Math.min(long, to); i++) { const edge = Math.min(1, (i - from) / (0.25 * RATE), (to - i) / (0.35 * RATE)), k = 1 - 0.68 * edge; left[i] *= k; right[i] *= k; }
    }
  }
  for (const a of ambience) addAmbience(left, right, a.kind, a.at, a.seconds, a.volume);
  for (const e of effects) addEffect(left, right, e.name, e.at, e.volume);
  for (const v of voices) addVoice(left, right, v.samples, v.rate, v.at, v.volume ?? 1);
  for (const side of [left, right]) for (let i = 0; i < long; i++) {
    const end = Math.min(1, i / (0.05 * RATE), (long - i) / (1.2 * RATE)), v = side[i] * end;
    side[i] = Math.abs(v) < 0.7 ? v : Math.sign(v) * (0.7 + 0.29 * Math.tanh((Math.abs(v) - 0.7) / 0.29));
  }
  return { left, right, rate: RATE };
}
export { composeScore, mixSound, loudnessOf, MOODS, EFFECTS };
