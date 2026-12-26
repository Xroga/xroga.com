/**
 * A recorded line made to sound different: lower or higher at the same pace, a machine, a telephone, a hall. These are
 * changed voices, not anyone else's voice. Xroga's own code.
 */
/** The same pace at another pitch: short overlapping pieces, each read faster or slower than it was written. */
function shiftPitch(samples, rate, ratio) {
  const piece = Math.max(64, Math.round(rate * 0.045)), hop = piece >> 1, out = new Float32Array(samples.length);
  for (let start = -hop; start < samples.length; start += hop) {
    for (let i = 0; i < piece; i++) {
      const to = start + i, from = start + hop + (i - hop) * ratio, k = Math.floor(from);
      if (to < 0 || to >= out.length || k < 0 || k + 1 >= samples.length) continue;
      out[to] += (samples[k] + (samples[k + 1] - samples[k]) * (from - k)) * Math.sin((Math.PI * (i + 0.5)) / piece) ** 2;
    }
  }
  return out;
}

/** Keeps only what lies between two pitches, as a small loudspeaker does. */
function between(samples, rate, low, high) {
  const up = Math.exp((-2 * Math.PI * low) / rate), down = 1 - Math.exp((-2 * Math.PI * high) / rate), out = new Float32Array(samples.length);
  let was = 0, kept = 0, soft = 0, softer = 0;
  for (let i = 0; i < samples.length; i++) {
    kept = up * (kept + samples[i] - was); was = samples[i];
    soft += down * (kept - soft); softer += down * (soft - softer);
    out[i] = softer;
  }
  return out;
}

function repeats(samples, rate, each, fade, times) {
  const gap = Math.round(rate * each), out = new Float32Array(samples.length + gap * times);
  out.set(samples);
  for (let n = 1; n <= times; n++) for (let i = 0; i < samples.length; i++) out[i + gap * n] += samples[i] * fade ** n;
  return out;
}

const VOICES = {
  deep: (s, rate) => shiftPitch(s, rate, 0.76),
  high: (s, rate) => shiftPitch(s, rate, 1.32),
  child: (s, rate) => shiftPitch(s, rate, 1.55),
  giant: (s, rate) => repeats(shiftPitch(s, rate, 0.6), rate, 0.09, 0.35, 2),
  robot: (s, rate) => s.map((v, i) => v * (0.25 + 0.75 * Math.sin((2 * Math.PI * 55 * i) / rate)) * 1.4),
  telephone: (s, rate) => between(s, rate, 450, 2800).map((v) => Math.max(-0.7, Math.min(0.7, v * 2.2))),
  radio: (s, rate) => between(s, rate, 300, 3800).map((v, i) => Math.tanh(v * 3) * 0.6 + Math.sin(i * 12.9898) * Math.sin(i * 4.1414) * 0.012),
  echo: (s, rate) => repeats(s, rate, 0.28, 0.45, 3),
  hall: (s, rate) => repeats(repeats(s, rate, 0.043, 0.55, 4), rate, 0.071, 0.4, 4),
};

/** A line as it should sound; an unknown or missing name leaves it as recorded. */
function changeVoice(sample, name) {
  const change = VOICES[name];
  return sample && change ? { samples: change(sample.samples, sample.rate), rate: sample.rate } : sample;
}
export { changeVoice, shiftPitch, VOICES };
