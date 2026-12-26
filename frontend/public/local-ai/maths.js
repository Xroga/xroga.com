/** The arithmetic around the models: sound to spectrum and back, who speaks when, tiles, noise and checksums. No model and no browser is needed here. */

/** The same seed gives the same noise, so a picture can be made again. */
export function noise(seed) {
  let a = seed >>> 0, spare;
  const next = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return () => {
    if (spare !== undefined) { const kept = spare; spare = undefined; return kept; }
    const r = Math.sqrt(-2 * Math.log(1 - next())), turn = 2 * Math.PI * next();
    spare = r * Math.sin(turn);
    return r * Math.cos(turn);
  };
}

const K = new Uint32Array(64);
for (let n = 2, i = 0; i < 64; n += 1) { let prime = true; for (let d = 2; d * d <= n; d += 1) if (n % d === 0) { prime = false; break; } if (prime) { const root = Math.cbrt(n); K[i++] = (root - Math.floor(root)) * 4294967296; } }
/** SHA-256 of something that arrives in pieces; the browser's own needs it all at once. */
export function checksum() {
  const h = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]), w = new Uint32Array(64), rest = new Uint8Array(64);
  let held = 0, length = 0;
  const block = (b, at) => {
    for (let i = 0; i < 16; i += 1, at += 4) w[i] = (b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3];
    for (let i = 16; i < 64; i += 1) { const x = w[i - 15], y = w[i - 2]; w[i] = (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) + w[i - 7] + (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10)) + w[i - 16]; }
    let a = h[0] | 0, c = h[1] | 0, d = h[2] | 0, e = h[3] | 0, f = h[4] | 0, g = h[5] | 0, j = h[6] | 0, k = h[7] | 0;
    for (let i = 0; i < 64; i += 1) {
      const one = (k + (((f >>> 6) | (f << 26)) ^ ((f >>> 11) | (f << 21)) ^ ((f >>> 25) | (f << 7))) + ((f & g) ^ (~f & j)) + K[i] + w[i]) | 0;
      const two = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & c) ^ (a & d) ^ (c & d))) | 0;
      k = j; j = g; g = f; f = (e + one) | 0; e = d; d = c; c = a; a = (one + two) | 0;
    }
    h[0] += a; h[1] += c; h[2] += d; h[3] += e; h[4] += f; h[5] += g; h[6] += j; h[7] += k;
  };
  return {
    add(bytes) {
      length += bytes.length;
      let at = 0;
      if (held) { at = Math.min(64 - held, bytes.length); rest.set(bytes.subarray(0, at), held); held += at; if (held < 64) return; block(rest, 0); held = 0; }
      for (; at + 64 <= bytes.length; at += 64) block(bytes, at);
      if (at < bytes.length) { rest.set(bytes.subarray(at)); held = bytes.length - at; }
    },
    end() {
      const last = new Uint8Array(held < 56 ? 64 : 128), view = new DataView(last.buffer);
      last.set(rest.subarray(0, held)); last[held] = 128;
      view.setUint32(last.length - 8, Math.floor(length / 536870912)); view.setUint32(last.length - 4, (length * 8) >>> 0);
      for (let at = 0; at < last.length; at += 64) block(last, at);
      return [...h].map(part => part.toString(16).padStart(8, '0')).join('');
    },
  };
}

export function halfToNumber(h) { const s = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023; return e === 0 ? s * f * 2 ** -24 : e === 31 ? (f ? NaN : s * Infinity) : s * (1 + f / 1024) * 2 ** (e - 15); }
const word = new DataView(new ArrayBuffer(4));
export function numberToHalf(value) {
  word.setFloat32(0, value); const bits = word.getUint32(0), sign = (bits >>> 16) & 0x8000, e = ((bits >>> 23) & 255) - 112, f = bits & 0x7fffff;
  if (e <= 0) return e < -10 ? sign : sign | (((f | 0x800000) + (1 << (13 - e))) >> (14 - e));
  return e >= 31 ? sign | 0x7c00 | (e === 143 && f ? 1 : 0) : sign | (((e << 10) | (f >> 13)) + ((f >> 12) & 1));
}

/** In place, for a length that is a power of two. */
function fft(re, im, back) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i += 1) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let size = 2; size <= n; size *= 2) {
    const half = size / 2, step = n / size, { cos, sin } = turns(n);
    for (let start = 0; start < n; start += size) for (let k = 0; k < half; k += 1) {
      const c = cos[k * step], s = back ? sin[k * step] : -sin[k * step], a = start + k, b = a + half, x = re[b] * c - im[b] * s, y = re[b] * s + im[b] * c;
      re[b] = re[a] - x; im[b] = im[a] - y; re[a] += x; im[a] += y;
    }
  }
}
const kept = new Map();
function turns(n) { let one = kept.get(n); if (!one) { one = { cos: new Float64Array(n / 2), sin: new Float64Array(n / 2) }; for (let i = 0; i < n / 2; i += 1) { one.cos[i] = Math.cos(2 * Math.PI * i / n); one.sin[i] = Math.sin(2 * Math.PI * i / n); } kept.set(n, one); } return one; }
const N = 4096, HOP = 1024, BINS = 2048;
const hann = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
/** Mirrors sound past its ends. */
const mirrored = (x, i) => { const n = x.length; if (n === 1) return x[0]; const p = 2 * (n - 1); i = ((i % p) + p) % p; return x[i < n ? i : p - i]; };
/** How strong each pitch is over time, 513 values for every 256 samples, as the voice model hears sound at 22,050 a second. */
export function loudnesses(x) {
  const size = 1024, hop = 256, bins = 513, pad = (size - hop) / 2, frames = Math.max(1, Math.floor((x.length + 2 * pad - size) / hop) + 1), out = new Float32Array(frames * bins), re = new Float64Array(size), im = new Float64Array(size);
  for (let f = 0; f < frames; f += 1) {
    for (let i = 0; i < size; i += 1) { const at = f * hop - pad + i; re[i] = (at >= 0 && at < x.length ? x[at] : mirrored(x, at)) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / size)); im[i] = 0; }
    fft(re, im, false);
    for (let b = 0; b < bins; b += 1) out[f * bins + b] = Math.sqrt(re[b] * re[b] + im[b] * im[b] + 1e-6);
  }
  return { values: out, frames, bins };
}
/** The spectrum in the shape the song-separating model was trained on. */
export function spectrum(x) {
  const frames = Math.ceil(x.length / HOP), pad = HOP / 2 * 3, real = new Float32Array(BINS * frames), imag = new Float32Array(BINS * frames), re = new Float64Array(N), im = new Float64Array(N), scale = 1 / Math.sqrt(N);
  for (let f = 0; f < frames; f += 1) {
    const from = (f + 2) * HOP - N / 2 - pad;
    for (let i = 0; i < N; i += 1) { const at = from + i; re[i] = (at >= 0 && at < x.length ? x[at] : mirrored(x, at)) * hann[i]; im[i] = 0; }
    fft(re, im, false);
    for (let b = 0; b < BINS; b += 1) { real[b * frames + f] = re[b] * scale; imag[b * frames + f] = im[b] * scale; }
  }
  return { real, imag, frames };
}
export function sound(real, imag, frames, length) {
  const pad = HOP / 2 * 3, out = new Float64Array(length), weight = new Float64Array(length), re = new Float64Array(N), im = new Float64Array(N), scale = Math.sqrt(N) / N;
  for (let f = 0; f < frames; f += 1) {
    re.fill(0); im.fill(0);
    for (let b = 0; b < BINS; b += 1) { re[b] = real[b * frames + f]; im[b] = b ? imag[b * frames + f] : 0; if (b) { re[N - b] = re[b]; im[N - b] = -im[b]; } }
    fft(re, im, true);
    const from = (f + 2) * HOP - N / 2 - pad;
    for (let i = Math.max(0, -from); i < N && from + i < length; i += 1) { out[from + i] += re[i] * scale * hann[i]; weight[from + i] += hann[i] * hann[i]; }
  }
  return Float32Array.from(out, (value, i) => weight[i] > 1e-8 ? value / weight[i] : 0);
}

/** Text in pieces a voice can say in one breath, never inside a number or word. */
export function breaths(text, most) {
  const out = [];
  for (const line of text.split(/\n+/)) {
    let rest = line.trim();
    while (rest.length > most) {
      const part = rest.slice(0, most + 1), cut = [/[.!?。！？।؟…]["”'’)]*\s/gu, /[,;:،、，]\s/gu, /\s/gu].map(end => [...part.matchAll(end)].pop()).find(found => found && found.index > most * 0.3);
      const at = cut ? cut.index + cut[0].length : most;
      out.push(rest.slice(0, at).trim()); rest = rest.slice(at).trim();
    }
    if (rest) out.push(rest);
  }
  return out;
}

/** Which of up to three voices a stretch holds, from the model's seven answers. */
export const WHO = [[], [0], [1], [2], [0, 1], [0, 2], [1, 2]];
const alike = (a, b) => { let dot = 0, x = 0, y = 0; for (let i = 0; i < a.length; i += 1) { dot += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } return dot / (Math.sqrt(x * y) || 1); };
/** Puts voice samples of the same person together. Two voices heard inside one stretch are never the same person. */
export function people(samples, near = 0.45, count) {
  let groups = samples.map((one, i) => ({ members: [i], apart: new Set(samples.flatMap((other, j) => j !== i && other.stretch === one.stretch ? [j] : [])) }));
  for (;;) {
    let best = -2, pair;
    for (let a = 0; a < groups.length; a += 1) for (let b = a + 1; b < groups.length; b += 1) {
      if (groups[a].members.some(i => groups[b].apart.has(i))) continue;
      let sum = 0, n = 0;
      for (const i of groups[a].members) for (const j of groups[b].members) { const w = Math.min(samples[i].seconds, samples[j].seconds); sum += alike(samples[i].print, samples[j].print) * w; n += w; }
      if (sum / n > best) { best = sum / n; pair = [a, b]; }
    }
    if (!pair || (count ? groups.length <= count : best < near)) break;
    const [a, b] = pair;
    groups[a] = { members: [...groups[a].members, ...groups[b].members], apart: new Set([...groups[a].apart, ...groups[b].apart]) };
    groups.splice(b, 1);
  }
  const of = new Array(samples.length);
  groups.forEach((group, i) => { for (const member of group.members) of[member] = i; });
  return of;
}
/** Speaking turns from votes for each short frame. Gaps and turns too short to be real are closed. */
export function turnsOf(votes, step, shortest = 0.25, gap = 0.5) {
  const turns = [];
  votes.forEach((row, who) => {
    let from = -1; const mine = [];
    for (let i = 0; i <= row.length; i += 1) { const on = i < row.length && row[i] > 0.5; if (on && from < 0) from = i; if (!on && from >= 0) { const last = mine[mine.length - 1]; if (last && from * step - last.end < gap) last.end = i * step; else mine.push({ start: from * step, end: i * step, who }); from = -1; } }
    turns.push(...mine.filter(turn => turn.end - turn.start >= shortest));
  });
  turns.sort((a, b) => a.start - b.start);
  const order = []; for (const turn of turns) if (!order.includes(turn.who)) order.push(turn.who);
  return turns.map(turn => ({ start: +turn.start.toFixed(2), end: +turn.end.toFixed(2), who: order.indexOf(turn.who) + 1 }));
}

/** Where to cut a large picture into overlapping squares. */
export function tiles(size, tile, over) { if (size <= tile) return [0]; const out = []; for (let at = 0; ; at += tile - over * 2) { if (at + tile >= size) { out.push(size - tile); return out; } out.push(at); } }

/** A part of a picture at another size, averaged when made smaller. Values stay 0 to 255. */
export function sized(image, [x, y, w, h], width, height, bands = 3) {
  const out = new Float32Array(width * height * bands), step = image.data.length / (image.width * image.height), sx = w / width, sy = h / height, nx = Math.max(1, Math.round(sx)), ny = Math.max(1, Math.round(sy));
  for (let v = 0; v < height; v += 1) for (let u = 0; u < width; u += 1) for (let j = 0; j < ny; j += 1) for (let i = 0; i < nx; i += 1) {
    const px = Math.max(0, Math.min(image.width - 1.001, x + (u + (i + 0.5) / nx) * sx - 0.5)), py = Math.max(0, Math.min(image.height - 1.001, y + (v + (j + 0.5) / ny) * sy - 0.5)), x0 = px | 0, y0 = py | 0, fx = px - x0, fy = py - y0, x1 = Math.min(image.width - 1, x0 + 1), y1 = Math.min(image.height - 1, y0 + 1);
    for (let c = 0; c < bands; c += 1) out[(v * width + u) * bands + c] += (image.data[(y0 * image.width + x0) * step + c] * (1 - fx) * (1 - fy) + image.data[(y0 * image.width + x1) * step + c] * fx * (1 - fy) + image.data[(y1 * image.width + x0) * step + c] * (1 - fx) * fy + image.data[(y1 * image.width + x1) * step + c] * fx * fy) / (nx * ny);
  }
  return out;
}
/** Bands one after another, as models read pictures. */
export function planes(pixels, width, height, mean = [0, 0, 0], spread = [1, 1, 1]) { const n = width * height, out = new Float32Array(n * 3); for (let i = 0; i < n; i += 1) for (let c = 0; c < 3; c += 1) out[c * n + i] = (pixels[i * 3 + c] / 255 - mean[c]) / spread[c]; return out; }
