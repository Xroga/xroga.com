/*
 * Sound made from what is happening, with no files: an engine that follows its revs and load, tyres on the road and
 * sliding, wind with speed, rain, crashes with breaking glass, and fire. Sound starts at the first key or touch, as
 * browsers require.
 *
 * const sound = soundscape({ engine: 'car' });       // car, bike, truck, electric, propeller, boat or null
 * each frame: sound.update({ rpm, throttle, speed, slide, rain, fire });
 * on a hit: sound.impact(metresPerSecond);           sound.mute(true); sound.dispose();
 */

const ENGINE_KINDS = {
  car: { fire: 2, waves: [['sawtooth', 1, 0.5], ['square', 0.5, 0.28], ['triangle', 2, 0.14]], idle: 850, open: 2600, rumble: 0.22 },
  truck: { fire: 3, waves: [['sawtooth', 0.5, 0.5], ['square', 0.25, 0.3], ['sawtooth', 1.01, 0.2]], idle: 600, open: 1500, rumble: 0.4 },
  bike: { fire: 1, waves: [['sawtooth', 1, 0.45], ['sawtooth', 2.01, 0.2], ['square', 0.5, 0.2]], idle: 1300, open: 4200, rumble: 0.16 },
  propeller: { fire: 3, waves: [['sawtooth', 0.5, 0.45], ['triangle', 1, 0.35], ['square', 0.251, 0.2]], idle: 900, open: 1800, rumble: 0.34 },
  boat: { fire: 2, waves: [['square', 0.5, 0.4], ['sawtooth', 0.251, 0.3]], idle: 700, open: 1100, rumble: 0.5 },
  electric: { fire: 8, waves: [['sine', 1, 0.3], ['sine', 2.5, 0.1], ['triangle', 4, 0.04]], idle: 0, open: 6000, rumble: 0 },
};

/** How the engine sounds at these revs and this much throttle: its note in hertz, how open and how loud. */
function engineNote(kind, rpm = 0, throttle = 0) {
  const look = ENGINE_KINDS[kind] || ENGINE_KINDS.car, turning = Math.max(look.idle, rpm || 0), load = Math.min(1, Math.abs(throttle));
  return { note: (turning / 60) * look.fire, open: 260 + look.open * (0.25 + 0.75 * load) * Math.min(1, turning / 6500 + 0.25), loud: 0.1 + 0.16 * load + 0.06 * Math.min(1, turning / 7000) };
}

function soundscape({ engine = 'car', volume = 0.7, make = () => new (globalThis.AudioContext || globalThis.webkitAudioContext)(), target = globalThis.window } = {}) {
  let ctx = null, parts = null, gone = false, muted = false;
  const wake = () => { if (gone) return; if (!ctx) build(); if (ctx?.state === 'suspended') ctx.resume(); };
  const events = ['keydown', 'pointerdown', 'touchstart'];
  events.forEach((name) => target?.addEventListener?.(name, wake, { passive: true }));

  function build() {
    try { ctx = make(); } catch { return; }
    const master = ctx.createGain(), meter = ctx.createAnalyser(), limit = ctx.createDynamicsCompressor();
    master.gain.value = muted ? 0 : volume; meter.fftSize = 512; master.connect(limit); limit.connect(meter); meter.connect(ctx.destination);
    // Two seconds of noise, looped, is the raw stuff of road, wind, rain and flames.
    const hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), data = hiss.getChannelData(0);
    let brown = 0, seed = 7;
    for (let i = 0; i < data.length; i += 1) { seed = (seed * 48271) % 2147483647; const white = seed / 1073741824 - 1; brown = (brown + white * 0.04) / 1.02; data[i] = white * 0.5 + brown * 2.2; }
    const gain = (value, to = master) => { const g = ctx.createGain(); g.gain.value = value; g.connect(to); return g; };
    const filter = (type, frequency, to, q = 0.8) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = frequency; f.Q.value = q; f.connect(to); return f; };
    const noise = (type, frequency, q) => {
      const source = ctx.createBufferSource(), level = gain(0), shape = filter(type, frequency, level, q);
      source.buffer = hiss; source.loop = true; source.connect(shape); source.start(0, Math.abs(frequency) % 2);
      return { source, shape, level };
    };
    const road = noise('lowpass', 420, 0.6), wind = noise('bandpass', 700, 0.5), rain = noise('highpass', 2600, 0.4), slide = noise('bandpass', 1900, 9), fire = noise('bandpass', 620, 0.7);
    let motor = null;
    if (engine) {
      const look = ENGINE_KINDS[engine] || ENGINE_KINDS.car, level = gain(0), muffle = filter('lowpass', 900, level, 1.1), bend = ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i += 1) curve[i] = Math.tanh((i / 128 - 1) * 2.2);
      bend.curve = curve; bend.connect(muffle);
      const tones = look.waves.map(([type, share, strength]) => { const o = ctx.createOscillator(), g = gain(strength, bend); o.type = type; o.frequency.value = 40 * share; o.connect(g); o.start(); return { o, share }; });
      const shake = noise('lowpass', 130, 1);
      // The unevenness of firing cylinders.
      const throb = ctx.createOscillator(), depth = ctx.createGain(); throb.frequency.value = 17; depth.gain.value = 0.02; throb.connect(depth); depth.connect(level.gain); throb.start();
      motor = { level, muffle, tones, shake, throb, rumble: look.rumble };
    }
    parts = { master, meter, gain, filter, noise, hiss, road, wind, rain, slide, fire, motor, crackle: 0 };
  }

  const glide = (param, value, time = 0.06) => param.setTargetAtTime(value, ctx.currentTime, time);
  const burst = (type, frequency, loud, long, when = 0) => {
    const at = ctx.currentTime + when, source = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    source.buffer = parts.hiss; f.type = type; f.frequency.value = frequency; g.gain.setValueAtTime(loud, at); g.gain.exponentialRampToValueAtTime(0.001, at + long);
    source.connect(f); f.connect(g); g.connect(parts.master); source.start(at, (frequency * 0.001) % 1.5, long + 0.05);
  };
  const tone = (frequency, falls, loud, long, when = 0, type = 'sine') => {
    const at = ctx.currentTime + when, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(frequency, at); o.frequency.exponentialRampToValueAtTime(Math.max(20, falls), at + long);
    g.gain.setValueAtTime(loud, at); g.gain.exponentialRampToValueAtTime(0.001, at + long); o.connect(g); g.connect(parts.master); o.start(at); o.stop(at + long + 0.05);
  };

  return {
    start: wake,
    get running() { return ctx?.state === 'running'; },
    /** What is coming out now, 0 to about 1: for tests and level meters. */
    level() {
      if (!parts) return 0;
      const wave = new Float32Array(parts.meter.fftSize); parts.meter.getFloatTimeDomainData(wave);
      return Math.sqrt(wave.reduce((sum, v) => sum + v * v, 0) / wave.length);
    },
    update({ rpm = 0, throttle = 0, speed = 0, slide = 0, rain = 0, fire = false, airborne = false } = {}) {
      if (!parts) return;
      const fast = Math.min(1, Math.abs(speed) / 55);
      glide(parts.road.level.gain, airborne ? 0 : fast ** 0.8 * 0.22); glide(parts.road.shape.frequency, 250 + fast * 1100);
      glide(parts.wind.level.gain, fast ** 2 * 0.28); glide(parts.wind.shape.frequency, 400 + fast * 1400);
      glide(parts.rain.level.gain, Math.min(1, Number(rain)) * 0.09);
      glide(parts.slide.level.gain, airborne ? 0 : Math.min(0.2, Math.max(0, Math.abs(slide) - 2.5) * 0.04), 0.03);
      parts.crackle -= 1;
      glide(parts.fire.level.gain, fire ? 0.16 : 0);
      if (fire && parts.crackle <= 0) { burst('highpass', 1500 + (rpm % 900), 0.14, 0.04); parts.crackle = 3 + ((Math.floor(ctx.currentTime * 97) % 7)); }
      const motor = parts.motor;
      if (!motor) return;
      const heard = engineNote(engine, rpm, throttle);
      for (const one of motor.tones) glide(one.o.frequency, Math.max(12, heard.note * one.share), 0.03);
      glide(motor.muffle.frequency, heard.open); glide(motor.level.gain, heard.loud);
      glide(motor.shake.level.gain, motor.rumble * (0.3 + Math.min(1, Math.abs(throttle)) * 0.5)); glide(motor.throb.frequency, Math.max(6, heard.note / 4));
    },
    /** A blow: a thud, crumpling, and above about 9 m/s breaking glass. */
    impact(strength = 6) {
      if (!parts || !(strength > 1)) return;
      const hard = Math.min(1, strength / 22);
      tone(150, 38, 0.25 + hard * 0.6, 0.22 + hard * 0.25);
      burst('lowpass', 900 + hard * 1800, 0.3 + hard * 0.7, 0.12 + hard * 0.3);
      burst('bandpass', 2300, hard * 0.35, 0.3 + hard * 0.4, 0.03);
      if (strength > 9) for (let i = 0; i < 9; i += 1) tone(3200 + ((i * 911) % 3600), 2400, 0.05 + hard * 0.05, 0.09 + (i % 3) * 0.05, 0.04 + i * 0.028, 'triangle');
    },
    /** A step on the ground, for walking characters. */
    step(surface = 'ground') {
      if (!parts) return;
      const of = { ground: [320, 0.22], grass: [1400, 0.1], gravel: [2600, 0.18], metal: [900, 0.2], wood: [500, 0.24], water: [1100, 0.2] }[surface] || [320, 0.22];
      burst('bandpass', of[0], of[1], 0.09);
      if (surface === 'metal') tone(620, 480, 0.05, 0.12, 0, 'triangle');
    },
    mute(value = true) { muted = value; if (parts) parts.master.gain.value = value ? 0 : volume; },
    dispose() { gone = true; events.forEach((name) => target?.removeEventListener?.(name, wake)); ctx?.close?.(); ctx = null; parts = null; },
  };
}

export { soundscape };
// For tests only: not part of what an app imports.
export { engineNote, ENGINE_KINDS };
