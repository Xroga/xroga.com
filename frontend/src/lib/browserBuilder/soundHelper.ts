/**
 * xroga-soundlab, written into a build that imports it: editing and making sound from plain samples. From what ComfyUI's
 * audio steps do (trim, join, mix, level, tone). The code is Xroga's. A sound is { rate, channels: [Float32Array, ...] }.
 */
export const SOUND = String.raw`
/**
 * const song = await readSound(file);  const out = loudness(fade(cutSound(song, 5, 35), { in: 1, out: 2 }), -1);
 * const blob = wavBlob(out);
 * music({ tempo: 100, tracks: [{ wave: 'triangle', notes: 'C4 E4 G4 - C5:2', volume: 0.5 }] }) writes a tune: a note is a
 * letter, an optional # or b and an octave, "-" is a rest, ":2" holds it two beats, "C4+E4+G4" plays a chord.
 */
function makeSound(rate, seconds, channels) {
  var n = Math.max(0, Math.round(rate * seconds)), list = [];
  for (var i = 0; i < (channels || 1); i++) list.push(new Float32Array(n));
  return { rate: rate, channels: list };
}
function soundSeconds(s) { return s.channels[0].length / s.rate; }
async function readSound(source) {
  var bytes = source instanceof ArrayBuffer ? source.slice(0) : await source.arrayBuffer();
  var context = new AudioContext();
  try {
    var buffer = await context.decodeAudioData(bytes), list = [];
    for (var i = 0; i < buffer.numberOfChannels; i++) list.push(buffer.getChannelData(i).slice());
    return { rate: buffer.sampleRate, channels: list };
  } finally { context.close(); }
}
function soundMap(s, run) { return { rate: s.rate, channels: s.channels.map(run) }; }
function cutSound(s, from, to) {
  var a = Math.max(0, Math.round((from || 0) * s.rate)), b = to === undefined ? s.channels[0].length : Math.round(to * s.rate);
  return soundMap(s, function (c) { return c.slice(a, Math.max(a, b)); });
}
/** The same rate and channel count as asked, so that sounds from different files can be put together. */
function fitSound(s, rate, channels) {
  var n = Math.round(s.channels[0].length * rate / s.rate), list = [];
  for (var c = 0; c < channels; c++) {
    var from = s.channels[Math.min(c, s.channels.length - 1)], to = new Float32Array(n);
    for (var i = 0; i < n; i++) { var x = i * s.rate / rate, j = Math.floor(x), f = x - j; to[i] = from[j] * (1 - f) + (from[Math.min(from.length - 1, j + 1)] || 0) * f; }
    list.push(to);
  }
  return { rate: rate, channels: list };
}
/** One after another, overlapping by so many seconds with an equal-power crossfade. */
function joinSounds(list, overlap) {
  if (!list.length) return makeSound(44100, 0);
  var rate = list[0].rate, channels = Math.max.apply(null, list.map(function (s) { return s.channels.length; }));
  var all = list.map(function (s) { return fitSound(s, rate, channels); });
  var over = Math.round((overlap || 0) * rate), cuts = all.map(function (s, i) { return i ? Math.min(over, s.channels[0].length, all[i - 1].channels[0].length) : 0; });
  var total = all.reduce(function (t, s, i) { return t + s.channels[0].length - cuts[i]; }, 0), out = makeSound(rate, total / rate, channels), at = 0;
  all.forEach(function (s, i) {
    at -= cuts[i];
    for (var c = 0; c < channels; c++) for (var k = 0; k < s.channels[c].length; k++) {
      if (k < cuts[i]) { var t = (k + 0.5) / cuts[i] * Math.PI / 2; out.channels[c][at + k] = out.channels[c][at + k] * Math.cos(t) + s.channels[c][k] * Math.sin(t); }
      else out.channels[c][at + k] = s.channels[c][k];
    }
    at += s.channels[0].length;
  });
  return out;
}
/** Plays sounds together: [{ sound, at: seconds, volume }]. Peaks are rounded off instead of clipping. */
function mixSounds(parts) {
  var rate = parts[0].sound.rate, channels = Math.max.apply(null, parts.map(function (p) { return p.sound.channels.length; }));
  var all = parts.map(function (p) { return { sound: fitSound(p.sound, rate, channels), at: Math.round((p.at || 0) * rate), volume: p.volume === undefined ? 1 : p.volume }; });
  var n = Math.max.apply(null, all.map(function (p) { return p.at + p.sound.channels[0].length; })), out = makeSound(rate, n / rate, channels);
  all.forEach(function (p) { for (var c = 0; c < channels; c++) for (var i = 0; i < p.sound.channels[c].length; i++) out.channels[c][p.at + i] += p.sound.channels[c][i] * p.volume; });
  return soundMap(out, function (c) { return c.map(function (v) { var a = Math.abs(v); return a <= 0.9 ? v : Math.sign(v) * (0.9 + 0.1 * Math.tanh((a - 0.9) / 0.1)); }); });
}
function fade(s, o) {
  var i = Math.round((o.in || 0) * s.rate), u = Math.round((o.out || 0) * s.rate);
  return soundMap(s, function (c) { var n = c.length; return c.map(function (v, k) { return v * Math.min(1, i ? k / i : 1) * Math.min(1, u ? (n - 1 - k) / u : 1); }); });
}
/** Sets the loudest sample to so many decibels below full. */
function loudness(s, decibels) {
  var peak = 0;
  s.channels.forEach(function (c) { for (var i = 0; i < c.length; i++) peak = Math.max(peak, Math.abs(c[i])); });
  var gain = peak ? Math.pow(10, (decibels === undefined ? -1 : decibels) / 20) / peak : 1;
  return soundMap(s, function (c) { return c.map(function (v) { return v * gain; }); });
}
/** Takes the quiet off both ends, keeping a short breath. */
function trimSilence(s, level, keep) {
  var floor = level === undefined ? 0.01 : level, n = s.channels[0].length, a = 0, b = n - 1;
  var loud = function (i) { return s.channels.some(function (c) { return Math.abs(c[i]) > floor; }); };
  while (a < n && !loud(a)) a++;
  while (b > a && !loud(b)) b--;
  var pad = Math.round((keep === undefined ? 0.05 : keep) * s.rate), from = Math.max(0, a - pad), to = a >= n ? from : Math.min(n, b + 1 + pad);
  return soundMap(s, function (c) { return c.slice(from, to); });
}
/** Faster or slower with the pitch kept: factor 2 is twice as fast. */
function changeSpeed(s, factor) {
  var size = Math.round(s.rate * 0.05), hop = size >> 1, search = Math.round(s.rate * 0.012), n = s.channels[0].length, m = Math.round(n / factor);
  var out = makeSound(s.rate, m / s.rate, s.channels.length), weight = new Float32Array(m), lead = s.channels[0], last = -hop;
  for (var at = 0; at < m; at += hop) {
    var want = Math.round(at * factor), best = want, score = -Infinity, expect = last + hop;
    for (var k = Math.max(0, want - search); at && k <= Math.min(n - size, want + search); k += 4) {
      var sum = 0;
      for (var i = 0; i < hop; i += 4) sum += (lead[k + i] || 0) * (lead[expect + i] || 0);
      if (sum > score) { score = sum; best = k; }
    }
    last = best;
    for (var j = 0; j < size && at + j < m; j++) {
      var w = Math.pow(Math.sin(Math.PI * (j + 0.5) / size), 2);
      weight[at + j] += w;
      for (var c = 0; c < s.channels.length; c++) out.channels[c][at + j] += (s.channels[c][best + j] || 0) * w;
    }
  }
  out.channels.forEach(function (c) { for (var i = 0; i < m; i++) if (weight[i] > 1e-6) c[i] /= weight[i]; });
  return out;
}
/** kind: low (keeps the deep part), high, or band; frequency in hertz. */
function toneFilter(s, kind, frequency, q) {
  var w = 2 * Math.PI * frequency / s.rate, alpha = Math.sin(w) / (2 * (q || 0.707)), cos = Math.cos(w);
  var b = kind === 'low' ? [(1 - cos) / 2, 1 - cos, (1 - cos) / 2] : kind === 'high' ? [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2] : kind === 'band' ? [alpha, 0, -alpha] : null;
  if (!b) throw new Error('kind is low, high or band');
  var a0 = 1 + alpha, a1 = -2 * cos / a0, a2 = (1 - alpha) / a0;
  return soundMap(s, function (c) {
    var out = new Float32Array(c.length), x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (var i = 0; i < c.length; i++) { var y = (b[0] * c[i] + b[1] * x1 + b[2] * x2) / a0 - a1 * y1 - a2 * y2; x2 = x1; x1 = c[i]; y2 = y1; y1 = y; out[i] = y; }
    return out;
  });
}
/** Heights of the waveform for drawing: so many values from 0 to 1. */
function waveShape(s, bars) {
  var c = s.channels[0], out = [];
  for (var i = 0; i < bars; i++) {
    var peak = 0;
    for (var k = Math.floor(i * c.length / bars); k < Math.floor((i + 1) * c.length / bars); k++) peak = Math.max(peak, Math.abs(c[k]));
    out.push(peak);
  }
  return out;
}
function noteHertz(name) {
  var m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(name);
  if (!m) throw new Error('Not a note: ' + name);
  var step = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[m[1].toLowerCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return 440 * Math.pow(2, (step + (Number(m[3]) - 4) * 12 - 9) / 12);
}
function music(o) {
  var rate = o.rate || 44100, beat = 60 / (o.tempo || 110);
  var parts = (o.tracks || []).map(function (track) {
    var at = 0, events = String(track.notes).trim().split(/\s+/).map(function (word) {
      var bits = word.split(':'), beats = bits[1] ? Number(bits[1]) : 1, one = { at: at, long: beats * beat, notes: bits[0] === '-' ? [] : bits[0].split('+').map(noteHertz) };
      at += one.long;
      return one;
    });
    var sound = makeSound(rate, at + 0.3);
    events.forEach(function (e) {
      e.notes.forEach(function (hz) {
        var from = Math.round(e.at * rate), n = Math.min(sound.channels[0].length - from, Math.round((e.long + 0.2) * rate));
        for (var i = 0; i < n; i++) {
          var t = i / rate, x = (t * hz) % 1, wave = track.wave === 'square' ? (x < 0.5 ? 0.6 : -0.6) : track.wave === 'saw' ? 1.2 * x - 0.6 : track.wave === 'triangle' ? 1 - 4 * Math.abs(x - 0.5) : Math.sin(2 * Math.PI * x);
          var env = Math.min(1, t / 0.008) * Math.exp(-t * (track.decay === undefined ? 1.8 : track.decay)) * (t > e.long ? Math.max(0, 1 - (t - e.long) / 0.2) : 1);
          sound.channels[0][from + i] += wave * env / Math.max(1, e.notes.length);
        }
      });
    });
    return { sound: sound, volume: track.volume === undefined ? 0.6 : track.volume };
  });
  return parts.length ? mixSounds(parts) : makeSound(rate, 0);
}
function wavBytes(s) {
  var channels = s.channels.length, n = s.channels[0].length, view = new DataView(new ArrayBuffer(44 + n * channels * 2));
  var text = function (at, value) { for (var i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i)); };
  text(0, 'RIFF'); view.setUint32(4, 36 + n * channels * 2, true); text(8, 'WAVE'); text(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, channels, true);
  view.setUint32(24, s.rate, true); view.setUint32(28, s.rate * channels * 2, true); view.setUint16(32, channels * 2, true); view.setUint16(34, 16, true); text(36, 'data'); view.setUint32(40, n * channels * 2, true);
  for (var i = 0; i < n; i++) for (var c = 0; c < channels; c++) view.setInt16(44 + (i * channels + c) * 2, Math.round(Math.max(-1, Math.min(1, s.channels[c][i])) * 32767), true);
  return new Uint8Array(view.buffer);
}
function wavBlob(s) { return new Blob([wavBytes(s)], { type: 'audio/wav' }); }
`;
export const SOUND_NAMES = ['makeSound', 'soundSeconds', 'readSound', 'cutSound', 'fitSound', 'joinSounds', 'mixSounds', 'fade', 'loudness', 'trimSilence', 'changeSpeed', 'toneFilter', 'waveShape', 'noteHertz', 'music', 'wavBytes', 'wavBlob'] as const;
