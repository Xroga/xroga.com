/**
 * A sung line from a spoken voice: each word is said, then held on its note for its length. Xroga's own code; the
 * retuning is pitch-synchronous overlap-add, a long-published method.
 */
import { spoken } from './phonemes.js';

const SING_NOTE = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };

/** 'C4:2' is middle C held two beats; 'F#3' one beat; '-' a rest. */
function sungNotes(text) {
  return String(text).trim().split(/\s+/).map((one) => {
    const [name, long] = one.split(':'), beats = Number(long) > 0 ? Number(long) : 1;
    if (name === '-') return { hz: 0, beats };
    const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
    if (!m) throw new Error('Not a note: ' + name);
    return { hz: 440 * 2 ** ((SING_NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) - 4) * 12) / 12), beats };
  });
}

/** The voice's own period at a place, in samples; 0 where the sound has no pitch (s, f, silence). */
function periodAt(samples, rate, at) {
  const low = Math.floor(rate / 420), high = Math.ceil(rate / 70), size = high * 2;
  if (at + size + high >= samples.length) return 0;
  const match = (lag) => { let sum = 0, a = 0, b = 0; for (let i = 0; i < size; i += 2) { const x = samples[at + i], y = samples[at + i + lag]; sum += x * y; a += x * x; b += y * y; } return a > 1e-4 && b > 1e-4 ? sum / Math.sqrt(a * b) : 0; };
  let best = 0;
  const scores = [];
  for (let lag = low; lag <= high; lag += 1) { scores[lag] = match(lag); if (scores[lag] > best) best = scores[lag]; }
  if (best < 0.5) return 0;
  // The shortest lag that matches nearly as well as the best: a longer one is the same wave twice.
  for (let lag = low + 1; lag < high; lag += 1) if (scores[lag] > best * 0.9 && scores[lag] >= scores[lag - 1] && scores[lag] >= scores[lag + 1]) return lag;
  return 0;
}

/** The sound held at another pitch for a length of time: retune(samples, rate, 440, 0.8). */
function retune(samples, rate, hz, seconds, { vibrato = 0.012 } = {}) {
  const out = new Float32Array(Math.max(1, Math.round(seconds * rate)));
  // Without the silence before and after.
  let from = 0, to = samples.length;
  while (from < to && Math.abs(samples[from]) < 0.01) from += 1;
  while (to > from && Math.abs(samples[to - 1]) < 0.01) to -= 1;
  const voice = samples.subarray(from, to);
  if (voice.length < rate * 0.02) return out;
  // One mark at each beat of the voice.
  const marks = [];
  let at = 0, last = Math.round(rate / 160);
  while (at < voice.length) {
    const period = periodAt(voice, rate, at);
    if (period) last = period;
    marks.push({ at, period: period || Math.round(rate / 200), voiced: Boolean(period) });
    at += period || Math.round(rate / 200);
  }
  // The consonants keep their length; the vowels are stretched or cut to fill the note.
  const spans = marks.map((m) => (m.voiced ? 0 : m.period));
  const fixed = spans.reduce((a, b) => a + b, 0), held = marks.reduce((a, m) => a + (m.voiced ? m.period : 0), 0);
  const stretch = held ? Math.max(0.3, (out.length - Math.min(fixed, out.length * 0.5)) / held) : out.length / voice.length;
  let place = 0;
  const times = marks.map((m) => { const start = place; place += m.voiced ? m.period * stretch : m.period * Math.min(1, (out.length * 0.5) / (fixed || 1)); return start; });
  const weight = new Float32Array(out.length);
  let t = 0, m = 0;
  while (t < out.length) {
    while (m + 1 < marks.length && times[m + 1] <= t) m += 1;
    const mark = marks[m], swing = t > rate * 0.25 ? Math.sin((t / rate) * Math.PI * 11) * vibrato : 0;
    const step = mark.voiced ? rate / (hz * (1 + swing)) : mark.period;
    for (let i = -mark.period; i < mark.period; i += 1) {
      const source = mark.at + i, target = Math.round(t) + i;
      if (source < 0 || source >= voice.length || target < 0 || target >= out.length) continue;
      const w = 0.5 + 0.5 * Math.cos((Math.PI * i) / mark.period);
      out[target] += voice[source] * w; weight[target] += w;
    }
    t += Math.max(1, step);
  }
  const fade = Math.round(rate * 0.015);
  for (let i = 0; i < out.length; i += 1) out[i] = (out[i] / Math.max(1, weight[i])) * Math.min(1, i / fade, (out.length - i) / fade);
  return out;
}

/**
 * const song = await sing([{ words: 'rise up and fight', notes: 'C4 E4 G4 C5:2' }], { voice: 'af_heart', bpm: 100 });
 * One note for each word ('-' in notes is a rest); a long word can be cut with hyphens, a note for each part.
 * Returns { samples, rate, seconds, words: [{ at, text }] } to mix over the music. The same voices as recordedVoices.
 */
async function sing(lines, { voice = 'af_heart', bpm = 100, engine, onProgress } = {}) {
  const tts = engine || await import(/* @vite-ignore */ /* webpackIgnore: true */ 'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm').then(({ KokoroTTS }) => KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8' }));
  const beat = 60 / bpm, parts = [], words = [], said = new Map();
  let at = 0, rate = 24000;
  const list = [].concat(lines);
  for (const [n, line] of list.entries()) {
    const text = String(line.words).trim().split(/[\s-]+/), who = line.voice || voice;
    let next = 0;
    for (const note of sungNotes(line.notes)) {
      const long = note.beats * beat;
      if (note.hz && next < text.length) {
        const word = text[next++], key = who + ' ' + word;
        if (!said.has(key)) said.set(key, /^[hei]/.test(who) ? await tts.generate_from_ids(tts.tokenizer(spoken(word, who[0]), { truncation: true }).input_ids, { voice: who }) : await tts.generate(word, { voice: who }));
        const audio = said.get(key);
        rate = audio.sampling_rate;
        parts.push({ at, samples: retune(audio.audio, rate, note.hz, long) });
        words.push({ at, text: word });
      }
      at += long;
    }
    onProgress?.((n + 1) / list.length);
  }
  const samples = new Float32Array(Math.ceil(at * rate));
  for (const part of parts) samples.set(part.samples.subarray(0, samples.length - Math.round(part.at * rate)), Math.round(part.at * rate));
  return { samples, rate, seconds: at, words };
}

export { retune, sing };
