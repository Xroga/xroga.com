(() => {
// Written by Xroga. It is part of this app and needs nothing from Xroga to run.
/**
 * Pronunciation for spoken lines in languages whose spelling follows their sound: spoken('नमस्ते', 'h') gives the
 * sounds (IPA) a voice reads. 'h' Hindi in Devanagari (spoken Urdu is written the same way here), 'e' Spanish,
 * 'i' Italian. Xroga's own rules.
 */
const HINDI_CONSONANTS = { क: 'k', ख: 'kʰ', ग: 'ɡ', घ: 'ɡʰ', ङ: 'ŋ', च: 'ʧ', छ: 'ʧʰ', ज: 'ʤ', झ: 'ʤʰ', ञ: 'ɲ', ट: 'ʈ', ठ: 'ʈʰ', ड: 'ɖ', ढ: 'ɖʰ', ण: 'ɳ', त: 't', थ: 'tʰ', द: 'd', ध: 'dʰ', न: 'n', प: 'p', फ: 'pʰ', ब: 'b', भ: 'bʰ', म: 'm', य: 'j', र: 'ɾ', ल: 'l', व: 'ʋ', श: 'ʃ', ष: 'ʂ', स: 's', ह: 'h', ळ: 'ɭ' };
/* The dot under a letter: the sounds Hindi took from Persian, Arabic and English. */
const HINDI_DOTTED = { क: 'q', ख: 'x', ग: 'ɣ', ज: 'z', ड: 'ɽ', ढ: 'ɽʰ', फ: 'f' };
const HINDI_VOWELS = { अ: 'ə', आ: 'aː', इ: 'ɪ', ई: 'iː', उ: 'ʊ', ऊ: 'uː', ऋ: 'ɾɪ', ए: 'eː', ऐ: 'ɛː', ओ: 'oː', औ: 'ɔː', ऑ: 'ɔ', ऍ: 'æ' };
const HINDI_SIGNS = { 'ा': 'aː', 'ि': 'ɪ', 'ी': 'iː', 'ु': 'ʊ', 'ू': 'uː', 'ृ': 'ɾɪ', 'े': 'eː', 'ै': 'ɛː', 'ो': 'oː', 'ौ': 'ɔː', 'ॉ': 'ɔ', 'ॅ': 'æ' };

function hindiWord(word) {
  // One entry per syllable: its consonant, its vowel, whether the vowel is nasal and whether it is only understood.
  const parts = [], letters = [...word.normalize('NFD')];
  for (let i = 0; i < letters.length; i += 1) {
    const letter = letters[i], last = parts[parts.length - 1];
    if (HINDI_CONSONANTS[letter]) {
      const dotted = letters[i + 1] === '़' && HINDI_DOTTED[letter];
      if (letters[i + 1] === '़') i += 1;
      parts.push({ c: dotted || HINDI_CONSONANTS[letter], v: 'ə', hidden: true });
    } else if (HINDI_SIGNS[letter] && last) { last.v = HINDI_SIGNS[letter]; last.hidden = false; }
    else if (letter === '्' && last) { last.v = ''; last.hidden = false; }
    else if (HINDI_VOWELS[letter]) parts.push({ c: '', v: HINDI_VOWELS[letter] });
    else if ((letter === 'ं' || letter === 'ँ') && last) { last.nasal = letter === 'ँ' ? 'vowel' : 'either'; }
    else if (letter === 'ः') parts.push({ c: 'h', v: '' });
  }
  // The unwritten vowel is not said at the end of a word, nor between two sounded syllables.
  const end = parts[parts.length - 1];
  if (parts.length > 1 && end.hidden && !end.nasal) end.v = '';
  for (let i = parts.length - 2; i > 0; i -= 1) {
    const here = parts[i];
    if (here.hidden && !here.nasal && here.v && parts[i - 1].v && !parts[i - 1].nasal && parts[i + 1].c && parts[i + 1].v) here.v = '';
  }
  return parts.map((part, i) => {
    let nasal = '';
    if (part.nasal) {
      const next = parts[i + 1]?.c?.[0] || '';
      const before = 'kɡqxɣ'.includes(next) && next ? 'ŋ' : 'pbm'.includes(next) && next ? 'm' : 'ʈɖ'.includes(next) && next ? 'ɳ' : 'ʧʤ'.includes(next) && next ? 'ɲ' : 'td'.includes(next) && next ? 'n' : '';
      return part.c + part.v + (part.nasal === 'vowel' || !before ? '̃' : before);
    }
    return part.c + part.v + nasal;
  }).join('');
}

function spanishWord(word) {
  let out = '';
  const w = word.toLowerCase();
  const soft = (c) => c !== undefined && 'eiéí'.includes(c);
  for (let i = 0; i < w.length; i += 1) {
    const c = w[i], next = w[i + 1];
    if (c === 'c' && next === 'h') { out += 'ʧ'; i += 1; }
    else if (c === 'l' && next === 'l') { out += 'ʝ'; i += 1; }
    else if (c === 'r' && next === 'r') { out += 'r'; i += 1; }
    else if (c === 'q' && next === 'u') { out += 'k'; i += 1; }
    else if (c === 'g' && next === 'u' && soft(w[i + 2])) { out += 'ɡ'; i += 1; }
    else if (c === 'c') out += soft(next) ? 's' : 'k';
    else if (c === 'g') out += soft(next) ? 'x' : 'ɡ';
    else if (c === 'j') out += 'x';
    else if (c === 'h') continue;
    else if (c === 'ñ') out += 'ɲ';
    else if (c === 'z') out += 's';
    else if (c === 'v') out += 'b';
    else if (c === 'y') out += next && 'aeiouáéíóú'.includes(next) ? 'ʝ' : 'i';
    else if (c === 'x') out += 'ks';
    else if (c === 'r') out += i === 0 ? 'r' : 'ɾ';
    else if ('áéíóú'.includes(c)) out += 'ˈ' + 'aeiou'['áéíóú'.indexOf(c)];
    else out += c === 'ü' ? 'w' : c;
  }
  return out;
}

function italianWord(word) {
  let out = '';
  const w = word.toLowerCase();
  const soft = (c) => c !== undefined && 'eièéì'.includes(c);
  const vowel = (c) => c !== undefined && 'aeiouàèéìòù'.includes(c);
  for (let i = 0; i < w.length; i += 1) {
    const c = w[i], next = w[i + 1];
    if (c === 'g' && next === 'l' && w[i + 2] === 'i') { out += 'ʎ'; i += vowel(w[i + 3]) ? 2 : 1; }
    else if (c === 'g' && next === 'n') { out += 'ɲ'; i += 1; }
    else if (c === 's' && next === 'c' && soft(w[i + 2])) { out += 'ʃ'; i += w[i + 2] === 'i' && vowel(w[i + 3]) ? 2 : 1; }
    else if ((c === 'c' || c === 'g') && next === 'h') { out += c === 'c' ? 'k' : 'ɡ'; i += 1; }
    else if ((c === 'c' || c === 'g') && soft(next)) { out += c === 'c' ? 'ʧ' : 'ʤ'; if (next === 'i' && vowel(w[i + 2])) i += 1; }
    else if (c === 'c' || c === 'q') out += 'k';
    else if (c === 'g') out += 'ɡ';
    else if (c === 'z') out += 'ts';
    else if (c === 'r') out += 'ɾ';
    else if (c === 'h') continue;
    else if ('àèéìòù'.includes(c)) out += 'ˈ' + 'aɛeiɔu'['àèéìòù'.indexOf(c)];
    else out += c;
  }
  return out;
}

const SPOKEN = { h: hindiWord, e: spanishWord, i: italianWord };

function spoken(words, language) {
  const say = SPOKEN[language];
  if (!say) throw new Error('No pronunciation rules for ' + language);
  return String(words).replace(/[।॥]/g, '.').replace(/[¿¡]/g, '')
    .replace(language === 'h' ? /[\u0900-\u097f]+/g : /\p{Letter}+/gu, (word) => say(word));
}



const RATE = 44100;
function chance(seed) { let a = (seed || 9) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function wave(shape, phase) { const p = phase - Math.floor(phase); return shape === 'square' ? (p < 0.5 ? 0.7 : -0.7) : shape === 'saw' ? p * 1.4 - 0.7 : shape === 'triangle' ? 1 - 4 * Math.abs(p - 0.5) : Math.sin(p * Math.PI * 2); }
/* One layer of a sound: a tone or noise whose pitch, loudness and brightness change over its length. */
function layer(out, rand, l) {
  const from = Math.floor((l.at || 0) * RATE), length = Math.floor(l.for * RATE); let phase = 0, held = 0;
  for (let i = 0; i < length && from + i < out.length; i++) {
    const t = i / length, hz = l.hz ? l.hz * Math.pow((l.to || l.hz) / l.hz, t) * (l.wobble ? 1 + l.wobble * Math.sin(i / RATE * (l.speed || 30) * 6.283) : 1) : 0;
    phase += hz / RATE;
    let v = l.noise ? rand() * 2 - 1 : wave(l.shape, phase);
    if (l.cut) { const k = Math.min(1, (l.cut * Math.pow((l.cutTo || l.cut) / l.cut, t)) * 6.283 / RATE); held += (v - held) * k; v = held; }
    const env = Math.min(1, i / ((l.attack || 0.004) * RATE)) * Math.pow(1 - t, l.fall || 2);
    out[from + i] += v * env * (l.gain || 0.5);
  }
}
const EFFECTS = {
  click: [{ for: 0.05, hz: 1400, to: 900, gain: 0.4 }],
  coin: [{ for: 0.08, hz: 988, shape: 'square', gain: 0.3, fall: 0.5 }, { at: 0.07, for: 0.35, hz: 1319, shape: 'square', gain: 0.3 }],
  jump: [{ for: 0.25, hz: 220, to: 720, shape: 'square', gain: 0.3, fall: 1 }],
  land: [{ for: 0.18, noise: true, cut: 500, cutTo: 80, gain: 1.4 }, { for: 0.14, hz: 110, to: 50, gain: 0.6 }],
  step: [{ for: 0.09, noise: true, cut: 900, cutTo: 200, gain: 0.8, fall: 3 }],
  laser: [{ for: 0.22, hz: 1500, to: 180, shape: 'saw', gain: 0.35 }],
  shot: [{ for: 0.3, noise: true, cut: 6000, cutTo: 300, gain: 1.1, fall: 4 }, { for: 0.12, hz: 160, to: 45, gain: 0.8 }],
  hit: [{ for: 0.14, noise: true, cut: 2500, cutTo: 400, gain: 0.9, fall: 3 }, { for: 0.16, hz: 200, to: 70, shape: 'triangle', gain: 0.6 }],
  explosion: [{ for: 1.6, noise: true, cut: 3000, cutTo: 60, gain: 2.2, fall: 2.5 }, { for: 0.9, hz: 90, to: 28, gain: 0.8 }],
  powerup: [0, 1, 2, 3].map((i) => ({ at: i * 0.07, for: 0.16, hz: 440 * Math.pow(2, [0, 4, 7, 12][i] / 12), shape: 'square', gain: 0.25 })),
  win: [0, 1, 2, 3, 4].map((i) => ({ at: i * 0.13, for: i === 4 ? 0.8 : 0.18, hz: 523 * Math.pow(2, [0, 4, 7, 4, 12][i] / 12), shape: 'triangle', gain: 0.45, fall: 1.2 })),
  lose: [0, 1, 2].map((i) => ({ at: i * 0.22, for: 0.4, hz: 392 * Math.pow(2, [0, -3, -8][i] / 12), shape: 'saw', gain: 0.25 })),
  whoosh: [{ for: 0.7, noise: true, cut: 200, cutTo: 3500, attack: 0.3, gain: 1.2, fall: 1.5 }],
  splash: [{ for: 0.8, noise: true, cut: 5000, cutTo: 500, attack: 0.02, gain: 0.9, fall: 2 }, { for: 0.2, hz: 320, to: 90, gain: 0.3 }],
  magic: [0, 1, 2, 3, 4, 5].map((i) => ({ at: i * 0.06, for: 0.6, hz: 700 * Math.pow(2, [0, 7, 12, 16, 19, 24][i] / 12), wobble: 0.01, gain: 0.16 })),
  alarm: [0, 1, 2, 3].map((i) => ({ at: i * 0.25, for: 0.22, hz: i % 2 ? 660 : 880, shape: 'square', gain: 0.25, fall: 0.3 })),
  roar: [{ for: 1.5, hz: 140, to: 70, shape: 'saw', wobble: 0.08, speed: 27, attack: 0.12, gain: 0.6, fall: 1.2 }, { for: 1.5, noise: true, cut: 900, cutTo: 300, attack: 0.15, gain: 0.9, fall: 1.2 }],
  thunder: [{ for: 3, noise: true, cut: 1200, cutTo: 40, attack: 0.03, gain: 2.4, fall: 2 }],
  engine: [{ for: 1, hz: 68, to: 68, shape: 'saw', wobble: 0.04, speed: 34, gain: 0.35, fall: 0.01 }, { for: 1, noise: true, cut: 300, gain: 0.5, fall: 0.01 }],
  rain: [{ for: 4, noise: true, cut: 4500, gain: 0.35, attack: 0.3, fall: 0.3 }],
  wind: [{ for: 4, noise: true, cut: 250, cutTo: 700, gain: 1.1, attack: 1.2, fall: 0.8 }],
  bird: [0, 1, 2].map((i) => ({ at: i * 0.17, for: 0.12, hz: 2600 + i * 250, to: 3900, wobble: 0.05, speed: 40, gain: 0.18, fall: 1 })),
};
/** A sound effect as samples (mono, 44100 a second). options: { seed, pitch, long } or your own list of layers as kind. */
function effect(kind, options) {
  const o = options || {}, layers = Array.isArray(kind) ? kind : EFFECTS[kind] || EFFECTS.click, pitch = o.pitch || 1, long = o.long || 1;
  const shaped = layers.map((l) => Object.assign({}, l, { at: (l.at || 0) * long, for: l.for * long, hz: l.hz && l.hz * pitch, to: l.to && l.to * pitch }));
  const out = new Float32Array(Math.ceil(Math.max.apply(null, shaped.map((l) => l.at + l.for)) * RATE)), rand = chance(o.seed || 9);
  shaped.forEach((l) => layer(out, rand, l));
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i]);
  return out;
}
const MOODS = {
  calm: { bpm: 72, scale: [0, 2, 4, 7, 9], chords: [0, -3, -7, -5], minor: false, drums: 0, lead: 0.3, shape: 'triangle' },
  happy: { bpm: 116, scale: [0, 2, 4, 7, 9], chords: [0, 5, -3, -5], minor: false, drums: 0.7, lead: 0.8, shape: 'square' },
  epic: { bpm: 96, scale: [0, 2, 3, 7, 8], chords: [0, -4, -9, -2], minor: true, drums: 1, lead: 0.5, shape: 'saw' },
  tense: { bpm: 128, scale: [0, 1, 3, 7, 8], chords: [0, 1, 0, -2], minor: true, drums: 0.6, lead: 0.4, shape: 'saw' },
  sad: { bpm: 66, scale: [0, 2, 3, 7, 8], chords: [0, -4, -7, -2], minor: true, drums: 0, lead: 0.5, shape: 'sine' },
  mystery: { bpm: 80, scale: [0, 2, 3, 6, 10], chords: [0, -6, -4, 1], minor: true, drums: 0.15, lead: 0.4, shape: 'sine' },
  action: { bpm: 140, scale: [0, 3, 5, 7, 10], chords: [0, 3, -4, -2], minor: true, drums: 1, lead: 0.9, shape: 'square' },
};
/* Note names to semitones above the A at 220: "C#5" is a note, "F#m" a chord. */
const LETTERS = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 };
function chordOf(name) {
  if (Array.isArray(name)) return name;
  const found = /^([A-G])([#b]?)(maj7|m7|maj|min|dim|aug|sus2|sus4|m|7|5)?/.exec(String(name));
  if (!found) return [0, 4, 7];
  const root = LETTERS[found[1]] + (found[2] === '#' ? 1 : found[2] === 'b' ? -1 : 0);
  const shape = { m: [0, 3, 7], min: [0, 3, 7], m7: [0, 3, 7, 10], 7: [0, 4, 7, 10], maj7: [0, 4, 7, 11], dim: [0, 3, 6], aug: [0, 4, 8], sus2: [0, 2, 7], sus4: [0, 5, 7], 5: [0, 7, 12] }[found[3]] || [0, 4, 7];
  return shape.map((step) => root + step);
}
/* A written tune, "E5 D5:0.5 -:2 A4": each note with its length in beats, "-" for a rest. */
function tuneOf(text) {
  return String(text || '').trim().split(/\s+/).filter(Boolean).map((word) => {
    const [name, beats] = word.split(':'), found = /^([A-G])([#b]?)(\d)?$/.exec(name);
    const step = found ? LETTERS[found[1]] + (found[2] === '#' ? 1 : found[2] === 'b' ? -1 : 0) + ((found[3] === undefined ? 4 : Number(found[3])) - (found[1] === 'A' || found[1] === 'B' ? 3 : 4)) * 12 : null;
    return { step, beats: Math.max(0.125, Number(beats) || 1) };
  });
}
/**
 * Original music written for a length: chords, bass, a tune and drums. options: { mood, seconds, bpm, key, seed, gain },
 * and to write the song itself, sections: [{ bars: 8, chords: ['Am', 'F', 'C', 'G'], melody: 'E5 D5:0.5 C5:0.5 A4:2',
 * drums: 0 to 1, lead: 'square', pad: 'saw', bass: 'triangle' }] played in order and then again. Gives [left, right].
 */
function music(options) {
  const o = options || {}, m = MOODS[o.mood] || MOODS.calm, bpm = o.bpm || m.bpm, beat = 60 / bpm, seconds = o.seconds || 16, rand = chance(o.seed || 4), key = 220 * Math.pow(2, (o.key === undefined ? Math.floor(chance(o.seed || 4)() * 7) - 3 : o.key) / 12);
  const left = new Float32Array(Math.ceil(seconds * RATE)), right = new Float32Array(left.length), bar = beat * 4;
  const tone = (at, length, hz, shape, gain, pan, attack, cut) => {
    const from = Math.floor(at * RATE), n = Math.floor(length * RATE); let phase = 0, held = 0; const k = cut ? Math.min(1, cut * 6.283 / RATE) : 1;
    for (let i = 0; i < n && from + i < left.length; i++) {
      phase += hz / RATE; held += (wave(shape, phase) - held) * k;
      const v = held * gain * Math.min(1, i / (attack * RATE)) * Math.min(1, (n - i) / (0.08 * RATE)) * (1 - 0.5 * i / n);
      left[from + i] += v * (1 - pan); right[from + i] += v * (1 + pan);
    }
  };
  const hit = (at, list, gain, pan) => { const s = effect(list, { seed: 3 }), from = Math.floor(at * RATE); for (let i = 0; i < s.length && from + i < left.length; i++) { left[from + i] += s[i] * gain * (1 - pan); right[from + i] += s[i] * gain * (1 + pan); } };
  const kick = [{ for: 0.22, hz: 130, to: 42, gain: 1.2 }], snare = [{ for: 0.16, noise: true, cut: 5000, cutTo: 1500, gain: 0.7, fall: 3 }, { for: 0.09, hz: 190, to: 120, gain: 0.3 }], hat = [{ for: 0.04, noise: true, gain: 0.25, fall: 3 }];
  const note = (step) => key * Math.pow(2, step / 12);
  let tune = 2;
  const bars = [];
  for (const part of o.sections || []) { const melody = tuneOf(part.melody); for (let i = 0; i < (part.bars || 4); i++) bars.push({ part, i, melody }); }
  const written = (step) => 220 * Math.pow(2, (step + (o.key || 0)) / 12);
  for (let n = 0, at = 0; at < seconds; n++, at = n * bar) {
    if (bars.length) {
      const { part, i, melody } = bars[n % bars.length], list = part.chords && part.chords.length ? part.chords : ['Am', 'F', 'C', 'G'], chord = chordOf(list[i % list.length]), drums = part.drums === undefined ? m.drums : part.drums;
      chord.forEach((s, c) => tone(at, bar * 1.05, written(s), part.pad || 'saw', 0.035, (c - 1.5) * 0.35, 0.35, 900));
      for (let b = 0; b < 4; b++) {
        tone(at + b * beat, beat * 0.9, written(chord[0] - 12 + (b === 2 ? 7 : 0)), part.bass || 'triangle', 0.16, 0, 0.01);
        if (drums) { if (b % 2 === 0) hit(at + b * beat, kick, 0.5 * drums, 0); else hit(at + b * beat, snare, 0.32 * drums, 0.1); hit(at + b * beat + beat / 2, hat, 0.6 * drums, -0.35); }
      }
      // The tune runs through the section from where this bar begins, and round again when it is shorter.
      const long = melody.reduce((sum, one) => sum + one.beats, 0), shape = part.lead || m.shape;
      for (let start = 0; long && start < (i + 1) * 4; ) for (const one of melody) {
        if (one.step !== null && start >= i * 4 && start < (i + 1) * 4) tone(at + (start - i * 4) * beat, one.beats * beat, written(one.step), shape, shape === 'sine' || shape === 'triangle' ? 0.14 : 0.07, 0, 0.02, 3500);
        start += one.beats;
      }
      continue;
    }
    const root = m.chords[n % m.chords.length], third = m.minor ? 3 : 4;
    [0, third, 7, 12].forEach((s, i) => tone(at, bar * 1.05, note(root + s), 'saw', 0.035, (i - 1.5) * 0.35, 0.35, 900));
    for (let b = 0; b < 4; b++) {
      tone(at + b * beat, beat * 0.9, note(root - 12 + (b === 2 ? 7 : 0)), 'triangle', 0.16, 0, 0.01);
      if (m.drums && n > 0) { if (b % 2 === 0) hit(at + b * beat, kick, 0.5 * m.drums, 0); else hit(at + b * beat, snare, 0.32 * m.drums, 0.1); hit(at + b * beat + beat / 2, hat, 0.6 * m.drums, -0.35); }
    }
    for (let e = 0; e < 8; e++) {
      if (rand() > m.lead) continue;
      tune = Math.max(0, Math.min(m.scale.length * 2 - 1, tune + Math.floor(rand() * 5) - 2));
      tone(at + e * beat / 2, beat * (rand() > 0.7 ? 1 : 0.5), note(12 + m.scale[tune % m.scale.length] + (tune >= m.scale.length ? 12 : 0)), m.shape, m.shape === 'sine' || m.shape === 'triangle' ? 0.1 : 0.05, (rand() - 0.5) * 0.6, 0.02, 3500);
    }
  }
  const level = o.gain === undefined ? 1 : o.gain, end = Math.min(left.length, RATE * 1.5);
  for (const side of [left, right]) for (let i = 0; i < side.length; i++) side[i] = Math.tanh(side[i] * 1.3) * level * Math.min(1, (side.length - i) / end);
  return [left, right];
}
let speaking;
/** A spoken line as { samples, rate }. options: { voice: 'af_heart', 'am_michael', 'bf_emma', 'bm_george' and others, speed }. */
async function narrate(text, options) {
  const o = options || {};
  if (!speaking) speaking = (async () => {
    // A preview page has no storage of its own, so the model library is given an empty cache to look in.
    try { await window.caches.keys(); } catch (error) { Object.defineProperty(window, 'caches', { configurable: true, value: { open: async () => ({ match: async () => undefined, put: async () => {} }), keys: async () => [] } }); }
    const { KokoroTTS } = await import('https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm');
    return KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8', device: 'wasm', progress_callback: o.onProgress });
  })().catch((error) => { speaking = undefined; throw error; });
  const voice = await speaking, who = o.voice || 'af_heart', speed = o.speed || 1;
  // Kokoro reads English itself; for Hindi, Spanish and Italian it is given the sounds.
  const said = /^[hei]/.test(who) ? await voice.generate_from_ids(voice.tokenizer(spoken(text, who[0]), { truncation: true }).input_ids, { voice: who, speed }) : await voice.generate(text, { voice: who, speed });
  return { samples: said.audio, rate: said.sampling_rate };
}
/**
 * The whole sound of a film or a scene. options: { seconds, music: { mood, seed, gain }, effects: [{ at, kind, gain, pitch }],
 * voice: [{ at, text, voice, speed }] }. Music dips while someone speaks. Gives { left, right, rate, seconds, spoken, silent }:
 * spoken lists where each line starts and ends, for captions.
 */
async function soundtrack(options) {
  const o = options || {}, seconds = o.seconds || 10, length = Math.ceil(seconds * RATE);
  const bed = o.music ? music(Object.assign({ seconds, gain: 0.6 }, o.music)) : [new Float32Array(length), new Float32Array(length)];
  const left = new Float32Array(length), right = new Float32Array(length), spoken = [], silent = [], voice = new Float32Array(length), under = new Float32Array(length).fill(1);
  for (const line of o.voice || []) {
    try {
      const said = await narrate(line.text, line), from = Math.floor((line.at || 0) * RATE), n = Math.floor(said.samples.length * RATE / said.rate);
      for (let i = 0; i < n && from + i < length; i++) { const p = i * said.rate / RATE, a = Math.floor(p); voice[from + i] += said.samples[a] + ((said.samples[a + 1] || 0) - said.samples[a]) * (p - a); }
      for (let i = Math.max(0, from - RATE / 5); i < Math.min(length, from + n + RATE / 3); i++) under[i] = Math.min(under[i], i < from ? 1 - 0.65 * (i - from + RATE / 5) / (RATE / 5) : i > from + n ? 0.35 + 0.65 * (i - from - n) / (RATE / 3) : 0.35);
      spoken.push({ from: line.at || 0, to: (line.at || 0) + n / RATE, text: line.text });
    } catch (error) { silent.push({ text: line.text, why: String((error && error.message) || error) }); }
  }
  for (let i = 0; i < length; i++) { left[i] = (bed[0][i] || 0) * under[i] + voice[i]; right[i] = (bed[1][i] || 0) * under[i] + voice[i]; }
  for (const e of o.effects || []) {
    const s = effect(e.kind, e), from = Math.floor((e.at || 0) * RATE), g = e.gain === undefined ? 0.7 : e.gain;
    for (let i = 0; i < s.length && from + i < length; i++) { left[from + i] += s[i] * g; right[from + i] += s[i] * g; }
  }
  for (const side of [left, right]) for (let i = 0; i < length; i++) if (side[i] > 0.9 || side[i] < -0.9) side[i] = Math.sign(side[i]) * (0.9 + 0.1 * Math.tanh((Math.abs(side[i]) - 0.9) * 10));
  return { left, right, rate: RATE, seconds, spoken, silent };
}
function buffer(context, track) { const b = context.createBuffer(2, track.left.length, track.rate || RATE); b.getChannelData(0).set(track.left); b.getChannelData(1).set(track.right || track.left); return b; }
/** A player for live pages. Call it freely; sound starts after the first press, as browsers require. */
function speaker(options) {
  const o = options || {}; let context, out, bed, muted = false; const made = new Map();
  const open = () => {
    if (!context) { context = new (window.AudioContext || window.webkitAudioContext)(); out = context.createGain(); out.gain.value = muted ? 0 : (o.volume === undefined ? 0.8 : o.volume); out.connect(context.destination); }
    if (context.state === 'suspended') context.resume();
    return context;
  };
  for (const type of ['pointerdown', 'keydown']) window.addEventListener(type, open, { once: true });
  const start = (b, gain, loop, offset) => { const source = context.createBufferSource(), level = context.createGain(); source.buffer = b; source.loop = Boolean(loop); level.gain.value = gain; source.connect(level).connect(out); source.start(0, offset || 0); return source; };
  return {
    play(kind, more) { open(); const m = more || {}, name = Array.isArray(kind) ? JSON.stringify(kind) : kind, id = name + (m.pitch || 1) + (m.long || 1); if (!made.has(id)) { const s = effect(kind, m); made.set(id, buffer(context, { left: s })); } return start(made.get(id), m.gain === undefined ? 0.7 : m.gain, m.loop); },
    music(more) { open(); if (bed) bed.stop(); const [left, right] = music(Object.assign({ seconds: 32 }, more)); bed = start(buffer(context, { left, right }), (more && more.gain) || 0.5, true); return bed; },
    /** Plays a soundtrack from a moment, in seconds, for a film preview. */
    track(t, from) { open(); return start(buffer(context, t), 1, false, from); },
    stopMusic() { if (bed) bed.stop(); bed = undefined; },
    mute(value) { muted = value; if (out) out.gain.value = value ? 0 : (o.volume === undefined ? 0.8 : o.volume); },
    get context() { return open(); },
    audioBuffer(t) { return buffer(open(), t); },
  };
}
/** The soundtrack as a .wav file to save. */
function toWav(track) {
  const n = track.left.length, view = new DataView(new ArrayBuffer(44 + n * 4)), word = (at, s) => { for (let i = 0; i < s.length; i++) view.setUint8(at + i, s.charCodeAt(i)); };
  word(0, 'RIFF'); view.setUint32(4, 36 + n * 4, true); word(8, 'WAVE'); word(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 2, true); view.setUint32(24, track.rate || RATE, true); view.setUint32(28, (track.rate || RATE) * 4, true); view.setUint16(32, 4, true); view.setUint16(34, 16, true); word(36, 'data'); view.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) { view.setInt16(44 + i * 4, Math.max(-1, Math.min(1, track.left[i])) * 32767, true); view.setInt16(46 + i * 4, Math.max(-1, Math.min(1, (track.right || track.left)[i])) * 32767, true); }
  return new Blob([view.buffer], { type: 'audio/wav' });
}
window.xrogaSound = { effect, music, narrate, soundtrack, speaker, toWav };
})();
