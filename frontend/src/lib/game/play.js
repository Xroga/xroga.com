import { sfx } from './sfx.js';
/**
 * The parts a game needs besides its bodies: Xroga's own code, plain JavaScript, no download. Every part works alone and none decides what the game is.
 * Loop, controls (keys, touch, controller), sound and music made from numbers, saving, levels from text or a seed, ways through a level, thinking enemies,
 * a camera, a person who walks, sparks, and playing together.
 */
import { PEOPLE_DRESSED, peoplePoser, peopleTake, peopleTint } from './humans.js';
const clampTo = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** The same numbers every time from the same seed: next(), between(a, b), whole(a, b), pick(list), mix(list). */
function dice(seed = 1) {
  let s = typeof seed === 'number' ? seed >>> 0 : [...String(seed)].reduce((n, c) => Math.imul(n ^ c.codePointAt(0), 16777619) >>> 0, 2166136261);
  const next = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const me = { next, between: (a, b) => a + (b - a) * next(), whole: (a, b) => a + Math.floor(next() * (b - a + 1)), pick: (list) => list[Math.floor(next() * list.length)], mix: (list) => { const out = list.slice(); for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(next() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; } return out; } };
  return me;
}

/**
 * One clock for the whole game. step(seconds) always gets the same small time, so the game plays alike on every device; draw(between, seconds) runs once a picture,
 * between (0 to 1) says how far to the next step. A slow device gets lighter pictures first: onDetail(1, 0.75, 0.5 or 0.35) tells how light, and never a slower game until steps
 * themselves are too much. The clock rests while the page is hidden.
 */
function gameLoop({ step, draw, hz = 60, onDetail, detail = 1, onPause, clock = globalThis }) {
  const h = 1 / hz, steps = [1, 0.75, 0.5, 0.35]; let last = 0, left = 0, id = 0, on = false, times = [], good = 0;
  const me = { speed: 1, detail, time: 0, paused: true, frame(now) { const real = Math.min(0.25, Math.max(0, (now - last) / 1000)); last = now; if (real > 0) judge(real); left += real * me.speed; let many = 0; while (left >= h - 1e-9 && many < 6) { step(h); me.time += h; left -= h; many++; } if (many === 6) left = 0; draw?.(clampTo(left / h, 0, 1), real); } };
  const judge = (real) => { times.push(real); if (times.length < 45) return; const mid = times.sort((a, b) => a - b)[22]; times = []; const i = steps.findIndex((v) => v <= me.detail + 1e-6); if (mid > 1 / 42 && i < steps.length - 1) { good = -4; me.detail = steps[i + 1]; onDetail?.(me.detail); } else if (mid < 1 / 55 && i > 0) { if (++good >= 6) { good = 0; me.detail = steps[i - 1]; onDetail?.(me.detail); } } else good = Math.min(good, 0); };
  const tick = (now) => { if (!on) return; id = clock.requestAnimationFrame(tick); me.frame(now); };
  me.start = () => { if (on) return me; on = true; me.paused = false; left = 0; times = []; last = clock.performance.now(); id = clock.requestAnimationFrame(tick); onPause?.(false); return me; };
  me.pause = () => { if (!on) return me; on = false; me.paused = true; clock.cancelAnimationFrame(id); onPause?.(true); return me; };
  const hide = () => { if (clock.document.hidden) me.pause(); }; clock.document?.addEventListener('visibilitychange', hide); me.dispose = () => { me.pause(); clock.document?.removeEventListener('visibilitychange', hide); }; return me;
}

/**
 * Keys, fingers and a controller read as one. controls(element, { actions: { jump: { keys: ['Space'], pad: 0, touch: '⤒' }, fire: { keys: ['KeyF', 'Mouse0'], pad: 7, touch: '●' } } }).
 * Call read() once at the start of every step: { x, y } is the move (-1 to 1, y up or ahead), look is what was dragged or turned since the last read, held(name), pressed(name) and released(name) are
 * the actions, by is 'keys', 'touch' or 'pad'. A stick and buttons show only once a finger touches. set(name, { keys }) changes a key, asked(name, done) waits for the next one, for a settings page.
 */
function controls(element, { actions = {}, stick = true, look = true, dead = 0.18 } = {}) {
  const page = element.ownerDocument, win = page.defaultView, down = new Set(), sets = Object.fromEntries(Object.entries(actions).map(([name, a]) => [name, { keys: [], ...a }])), fingers = new Map(), tapped = new Set(), quick = new Set(), off = []; let was = {}, now = {}, turn = [0, 0], by = 'keys', wait, pushed = [0, 0], pads = new Set();
  const hear = (on, what, run, how) => { on.addEventListener(what, run, how); off.push(() => on.removeEventListener(what, run, how)); }, typing = (t) => t?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t?.tagName || ''), known = (code) => /^Arrow|^Key[WASD]$/.test(code) || Object.values(sets).some((a) => a.keys.includes(code));
  const press = (code) => { if (wait) { const w = wait; wait = undefined; w(code); return; } by = 'keys'; down.add(code); quick.add(code); };
  hear(win, 'keydown', (e) => { if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return; const other = e.target?.closest?.('button,a,[role=button]'); if (other && (e.code === 'Space' || e.code === 'Enter')) return; if (wait || known(e.code)) e.preventDefault(); if (!e.repeat) press(e.code); });
  hear(win, 'keyup', (e) => down.delete(e.code)); hear(win, 'blur', () => { down.clear(); fingers.clear(); tapped.clear(); pushed = [0, 0]; });
  const pad = page.createElement('div'), knob = page.createElement('div'), row = page.createElement('div'), style = (el, o) => Object.assign(el.style, o); pad.dataset.game = 'touch'; style(pad, { position: 'absolute', inset: '0', display: 'none', pointerEvents: 'none', userSelect: 'none', touchAction: 'none' });
  style(knob, { position: 'absolute', width: '112px', height: '112px', borderRadius: '50%', border: '2px solid rgba(255,255,255,.55)', background: 'radial-gradient(circle,rgba(255,255,255,.6) 0 28%,rgba(0,0,0,.18) 30%)', display: 'none', transform: 'translate(-50%,-50%)' }); style(row, { position: 'absolute', right: 'max(16px, env(safe-area-inset-right))', bottom: 'max(20px, env(safe-area-inset-bottom))', display: 'flex', flexWrap: 'wrap-reverse', flexDirection: 'row-reverse', gap: '14px', maxWidth: '46%', pointerEvents: 'none' });
  for (const [name, a] of Object.entries(sets)) if (a.touch) { const b = page.createElement('button'); b.type = 'button'; b.textContent = a.touch; b.setAttribute('aria-label', a.label || name); style(b, { width: '64px', height: '64px', borderRadius: '50%', border: '2px solid rgba(255,255,255,.55)', background: 'rgba(0,0,0,.35)', color: '#fff', font: '600 20px system-ui', pointerEvents: 'auto', touchAction: 'none' }); hear(b, 'pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); b.setPointerCapture?.(e.pointerId); by = 'touch'; tapped.add(name); quick.add('touch:' + name); }); for (const end of ['pointerup', 'pointercancel']) hear(b, end, () => tapped.delete(name)); row.append(b); }
  pad.append(knob, row); if (win.getComputedStyle(element).position === 'static') element.style.position = 'relative'; element.append(pad); element.style.touchAction = 'none';
  hear(element, 'pointerdown', (e) => { if (e.target.closest?.('button,a,input,select,textarea,label,[data-ui]')) return; if (e.pointerType !== 'touch') { press('Mouse' + e.button); fingers.set(e.pointerId, { look: true, x: e.clientX, y: e.clientY }); return; } by = 'touch'; pad.style.display = 'block'; const box = element.getBoundingClientRect(), left = stick && e.clientX - box.left < box.width * 0.45 && ![...fingers.values()].some((f) => f.stick); fingers.set(e.pointerId, { stick: left, look: !left, x: e.clientX, y: e.clientY }); if (left) style(knob, { display: 'block', left: e.clientX - box.left + 'px', top: e.clientY - box.top + 'px' }); });
  hear(win, 'pointermove', (e) => { const f = fingers.get(e.pointerId); if (page.pointerLockElement === element) { turn[0] += e.movementX; turn[1] += e.movementY; return; } if (!f) return; if (f.stick) { const x = (e.clientX - f.x) / 48, y = (f.y - e.clientY) / 48, l = Math.max(1, Math.hypot(x, y)); pushed = [x / l, y / l]; } else if (look) { turn[0] += e.clientX - f.x; turn[1] += e.clientY - f.y; f.x = e.clientX; f.y = e.clientY; } });
  const end = (e) => { const f = fingers.get(e.pointerId); if (e.type === 'pointerup' && e.pointerType !== 'touch') down.delete('Mouse' + e.button); if (!f) return; if (f.stick) { pushed = [0, 0]; knob.style.display = 'none'; } if (e.pointerType === 'touch' || !e.buttons) fingers.delete(e.pointerId); }; hear(win, 'pointerup', end); hear(win, 'pointercancel', end); hear(element, 'contextmenu', (e) => e.preventDefault());
  const soft = (v) => (Math.abs(v) < dead ? 0 : (v - Math.sign(v) * dead) / (1 - dead));
  const me = { by: 'keys', element: pad, lock: () => element.requestPointerLock?.()?.catch?.(() => {}), rumble(strong = 0.5, ms = 120) { for (const g of win.navigator.getGamepads?.() || []) g?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: strong })?.catch?.(() => {}); if (by === 'touch') win.navigator.vibrate?.(ms * strong); }, set(name, how) { Object.assign(sets[name], how); }, get actions() { return sets; }, asked(done) { wait = done; }, dispose() { off.forEach((f) => f()); pad.remove(); } };
  me.read = () => {
    let x = (down.has('KeyD') || down.has('ArrowRight') ? 1 : 0) - (down.has('KeyA') || down.has('ArrowLeft') ? 1 : 0), y = (down.has('KeyW') || down.has('ArrowUp') ? 1 : 0) - (down.has('KeyS') || down.has('ArrowDown') ? 1 : 0); const padNow = new Set();
    for (const g of win.navigator.getGamepads?.() || []) { if (!g?.connected) continue; const a = [soft(g.axes[0] || 0), soft(g.axes[1] || 0), soft(g.axes[2] || 0), soft(g.axes[3] || 0)]; g.buttons.forEach((b, i) => { if (b.pressed || b.value > 0.4) padNow.add(i); }); if (a.some(Boolean) || padNow.size) by = 'pad'; x += a[0] + (padNow.has(15) ? 1 : 0) - (padNow.has(14) ? 1 : 0); y += -a[1] + (padNow.has(12) ? 1 : 0) - (padNow.has(13) ? 1 : 0); turn[0] += a[2] * 14; turn[1] += a[3] * 14; }
    x += pushed[0]; y += pushed[1]; const l = Math.max(1, Math.hypot(x, y)); was = now; now = {}; for (const [name, a] of Object.entries(sets)) now[name] = a.keys.some((k) => down.has(k) || quick.has(k)) || tapped.has(name) || quick.has('touch:' + name) || [].concat(a.pad ?? []).some((i) => padNow.has(i)); quick.clear(); pads = padNow; void pads;
    const out = { x: x / l, y: y / l, look: { x: turn[0], y: turn[1] }, by, held: (n) => Boolean(now[n]), pressed: (n) => Boolean(now[n] && !was[n]), released: (n) => Boolean(was[n] && !now[n]) }; turn = [0, 0]; me.by = by; return out;
  };
  return me;
}

const SOUNDS = { jump: { wave: 'square', from: 220, to: 520, long: 0.16 }, land: { noise: 1, low: 500, long: 0.09, loud: 0.5 }, step: { noise: 1, low: 900, long: 0.05, loud: 0.25 }, coin: { wave: 'square', notes: [988, 1319], long: 0.32, loud: 0.5 }, hit: { noise: 0.7, wave: 'sawtooth', from: 200, to: 60, low: 2200, long: 0.18 }, blast: { noise: 1, from: 120, to: 30, low: 1200, lowTo: 80, long: 0.9 }, shot: { noise: 0.5, wave: 'sawtooth', from: 900, to: 120, long: 0.14 }, laser: { wave: 'sawtooth', from: 1400, to: 180, long: 0.22 }, power: { wave: 'triangle', notes: [523, 659, 784, 1047], long: 0.5 }, lose: { wave: 'triangle', notes: [392, 330, 262, 196], long: 0.9 }, win: { wave: 'triangle', notes: [523, 659, 784, 1047, 784, 1047], long: 1 }, tap: { wave: 'sine', from: 700, to: 500, long: 0.05, loud: 0.5 }, door: { noise: 0.4, wave: 'sine', from: 110, to: 70, low: 400, long: 0.5 }, splash: { noise: 1, low: 3000, lowTo: 400, long: 0.5, loud: 0.7 } };
/**
 * Sounds and music from numbers, no files. sounds() starts silent and wakes at the first tap or key. play({ sfx: 'laser',
 * seed: 3 }) is a richly synthesised effect (coin, laser, explosion, powerup, hit, jump, blip, synth, click); play('coin') or play({ wave, from, to, notes, noise, low, long, loud }, { side: -1 to 1, far: metres, loud, pitch });
 * hum({ from, low, noise }) is a sound that goes on (motor, wind): set({ pitch, loud }) and stop(); music({ beat: 110, lines: [{ wave, loud, notes: 'C4 - E4 G4' }, { drums: 'k h s h' }] }) loops until stop();
 * notes are letters, - holds the last one, . is a rest; k, s, h, c are kick, snare, hat, clap. volume and quiet are settings to keep with the save.
 */
function sounds({ volume = 0.6, make = () => new (globalThis.AudioContext || globalThis.webkitAudioContext)() } = {}) {
  let ctx, out, white, quiet = false, level = volume, tune; const waking = ['pointerdown', 'keydown', 'touchend'];
  const wake = () => { if (!ctx) { try { ctx = make(); } catch { return false; } const squeeze = ctx.createDynamicsCompressor(); out = ctx.createGain(); out.gain.value = quiet ? 0 : level; out.connect(squeeze); squeeze.connect(ctx.destination); white = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = white.getChannelData(0), r = dice(7); for (let i = 0; i < d.length; i++) d[i] = r.next() * 2 - 1; } if (ctx.state === 'suspended') ctx.resume(); return true; };
  const first = () => { if (wake()) waking.forEach((w) => globalThis.removeEventListener?.(w, first)); }; waking.forEach((w) => globalThis.addEventListener?.(w, first, { passive: true }));
  const voice = (o, at, { side = 0, loud = 1, pitch = 1, far = 0, to = out } = {}) => {
    const long = Math.max(0.02, o.long || 0.2), gain = ctx.createGain(), low = ctx.createBiquadFilter(), top = (o.loud ?? 0.8) * loud * 0.5 / (1 + far * 0.12); low.type = 'lowpass'; low.frequency.setValueAtTime(clampTo((o.low || 12000) / (1 + far * 0.03), 40, 20000), at); if (o.lowTo) low.frequency.exponentialRampToValueAtTime(o.lowTo, at + long);
    gain.gain.setValueAtTime(0.0001, at); gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, top), at + Math.min(0.01, long / 4)); gain.gain.exponentialRampToValueAtTime(0.0001, at + long); low.connect(gain); if (side && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = clampTo(side, -1, 1); gain.connect(p); p.connect(to); } else gain.connect(to);
    const parts = []; if (o.wave || o.from || o.notes) { const osc = ctx.createOscillator(); osc.type = o.wave || 'sine'; if (o.notes) o.notes.forEach((f, i) => osc.frequency.setValueAtTime(f * pitch, at + (long * i) / o.notes.length)); else { osc.frequency.setValueAtTime(Math.max(1, o.from * pitch), at); osc.frequency.exponentialRampToValueAtTime(Math.max(1, (o.to || o.from) * pitch), at + long); } osc.connect(low); parts.push(osc); }
    if (o.noise) { const n = ctx.createBufferSource(), g = ctx.createGain(); n.buffer = white; n.loop = true; g.gain.value = o.noise; n.connect(g); g.connect(low); parts.push(n); } for (const p of parts) { p.start(at); p.stop(at + long + 0.02); }
  };
  const pitchOf = (name) => { const m = /^([A-G])([#b]?)(-?\d)$/.exec(name); if (!m) return 0; const n = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) - 4) * 12; return 440 * 2 ** ((n - 9) / 12); }, DRUMS = { k: { wave: 'sine', from: 150, to: 40, long: 0.22, loud: 1.2 }, s: { noise: 0.8, wave: 'triangle', from: 190, to: 120, low: 6000, long: 0.16 }, h: { noise: 0.6, low: 14000, long: 0.05, loud: 0.35 }, c: { noise: 1, low: 5000, long: 0.12, loud: 0.6 } };
  return {
    names: Object.keys(SOUNDS), pitchOf, wake, get ready() { return Boolean(ctx); }, get volume() { return level; }, set volume(v) { level = clampTo(v, 0, 1); if (out && !quiet) out.gain.value = level; }, get quiet() { return quiet; }, set quiet(v) { quiet = Boolean(v); if (out) out.gain.value = quiet ? 0 : level; },
    play(what, how = {}) {
      if (!ctx) return;
      // A synthesised effect: { sfx: 'laser', seed: 3 }.
      if (what?.sfx) {
        const made = sfx(what.sfx, what.seed, what.changes), source = ctx.createBufferSource(), gain = ctx.createGain();
        source.buffer = ctx.createBuffer(1, Math.max(1, made.samples.length), made.rate); source.buffer.getChannelData(0).set(made.samples);
        source.playbackRate.value = how.pitch ?? 1; gain.gain.value = ((what.loud ?? 0.8) * (how.loud ?? 1)) / (1 + (how.far || 0) * 0.12);
        source.connect(gain);
        if (how.side && ctx.createStereoPanner) { const pan = ctx.createStereoPanner(); pan.pan.value = clampTo(how.side, -1, 1); gain.connect(pan); pan.connect(out); } else gain.connect(out);
        source.start(); return;
      }
      const o = typeof what === 'string' ? SOUNDS[what] : what; if (o) voice(o, ctx.currentTime, how);
    },
    hum(o = {}) { if (!ctx) return { set() {}, stop() {} }; const osc = ctx.createOscillator(), n = ctx.createBufferSource(), ng = ctx.createGain(), low = ctx.createBiquadFilter(), g = ctx.createGain(); osc.type = o.wave || 'sawtooth'; osc.frequency.value = o.from || 60; n.buffer = white; n.loop = true; ng.gain.value = o.noise ?? 0.2; low.type = 'lowpass'; low.frequency.value = o.low || 500; g.gain.value = (o.loud ?? 0.2) * 0.5; osc.connect(low); n.connect(ng); ng.connect(low); low.connect(g); g.connect(out); osc.start(); n.start(); return { set({ pitch = 1, loud = 1 }) { osc.frequency.setTargetAtTime((o.from || 60) * pitch, ctx.currentTime, 0.05); low.frequency.setTargetAtTime((o.low || 500) * pitch, ctx.currentTime, 0.05); g.gain.setTargetAtTime((o.loud ?? 0.2) * 0.5 * loud, ctx.currentTime, 0.05); }, stop() { g.gain.setTargetAtTime(0, ctx.currentTime, 0.05); osc.stop(ctx.currentTime + 0.4); n.stop(ctx.currentTime + 0.4); } }; },
    music({ beat = 110, lines = [], loud = 0.5 }) {
      tune?.stop(); const read = lines.map((l) => ({ ...l, list: String(l.drums ?? l.notes).trim().split(/\s+/) })), each = 60 / beat / 2; let at = 0, i = 0, g, id;
      const more = () => { if (!ctx || ctx.state !== 'running') return; if (!g) { g = ctx.createGain(); g.gain.value = loud; g.connect(out); at = ctx.currentTime + 0.05; } if (at < ctx.currentTime - 1) at = ctx.currentTime + 0.05; while (at < ctx.currentTime + 0.35) { for (const l of read) { const n = l.list[i % l.list.length]; if (l.drums !== undefined) { if (DRUMS[n]) voice(DRUMS[n], at, { to: g, loud: l.loud ?? 1 }); } else { const f = pitchOf(n); if (f) { let hold = 1; while (hold < l.list.length && l.list[(i + hold) % l.list.length] === '-') hold++; voice({ wave: l.wave || 'triangle', from: f, long: each * hold * 1.05, low: l.low || 3500, loud: l.loud ?? 0.6 }, at, { to: g }); } } } i++; at += each; } };
      id = setInterval(more, 120); more(); tune = { stop() { clearInterval(id); g?.gain.setTargetAtTime(0, ctx.currentTime, 0.1); const old = g; if (old) setTimeout(() => old.disconnect(), 800); }, loud(v) { loud = v; if (g) g.gain.setTargetAtTime(v, ctx.currentTime, 0.2); } }; return tune;
    },
    dispose() { tune?.stop(); waking.forEach((w) => globalThis.removeEventListener?.(w, first)); ctx?.close(); ctx = undefined; },
  };
}

/** Progress that survives closing the page. saves('my-game', { version: 2, upgrade: (old, from) => new }): save(data, slot), load(slot), list(), remove(slot), text(slot) and take(text, slot) carry it to another device. A damaged save is never given out; newer(slot) tells that a later version of the game made it. */
function saves(name, { version = 1, upgrade, store } = {}) {
  const memory = new Map(); let box = store; try { box = box || globalThis.localStorage; box.setItem(name + ':try', '1'); box.removeItem(name + ':try'); } catch { box = { getItem: (k) => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v), removeItem: (k) => memory.delete(k), key: (i) => [...memory.keys()][i], get length() { return memory.size; } }; }
  const sum = (t) => { let h = 5381; for (let i = 0; i < t.length; i++) h = (Math.imul(h, 33) ^ t.charCodeAt(i)) >>> 0; return h.toString(36); }, key = (slot) => `${name}:save:${slot}`;
  const open = (raw) => { try { const o = JSON.parse(raw), t = JSON.stringify(o.data); if (o.sum !== sum(t)) return undefined; if (o.version > version) return undefined; return { at: o.at, data: o.version < version && upgrade ? upgrade(o.data, o.version) : o.data }; } catch { return undefined; } };
  /** Made by a later version of the game: never replaced by an older copy without a word. */
  const newer = (raw) => { try { return JSON.parse(raw).version > version; } catch { return false; } };
  return {
    newer: (slot = 'main') => newer(box.getItem(key(slot))), lasting: box !== undefined && !memory.size, save(data, slot = 'main') { const t = JSON.stringify(data), old = box.getItem(key(slot)); try { if (old && open(old)) box.setItem(key(slot) + '~', old); box.setItem(key(slot), JSON.stringify({ version, at: Date.now(), sum: sum(t), data: JSON.parse(t) })); return true; } catch { return false; } },
    load(slot = 'main') { if (newer(box.getItem(key(slot)))) return undefined; return (open(box.getItem(key(slot))) || open(box.getItem(key(slot) + '~')))?.data; }, list() { const out = []; for (let i = 0; i < box.length; i++) { const k = box.key(i); if (k?.startsWith(`${name}:save:`) && !k.endsWith('~')) { const o = open(box.getItem(k)); if (o) out.push({ slot: k.slice(name.length + 6), at: o.at }); } } return out.sort((a, b) => b.at - a.at); }, remove(slot = 'main') { box.removeItem(key(slot)); box.removeItem(key(slot) + '~'); }, text: (slot = 'main') => box.getItem(key(slot)) || '', take(text, slot = 'main') { if (!open(text)) return false; box.setItem(key(slot), text); return true; },
  };
}

/** A level drawn in text, one letter a square: levelOf(text, { size: 1, solid: '#=' }) gives wide, high, at(x, y), all(letter) as places, find(letter), and blocks: solid squares joined into as few boxes as can be, for the world. y counts up from the bottom row. */
function levelOf(text, { size = 1, solid = '#' } = {}) {
  const rows = String(text).replace(/\r/g, '').split('\n'); while (rows.length && !rows[0].trim()) rows.shift(); while (rows.length && !rows[rows.length - 1].trim()) rows.pop(); const high = rows.length, wide = Math.max(0, ...rows.map((r) => r.length)), at = (x, y) => rows[high - 1 - y]?.[x] ?? ' ', hard = (x, y) => solid.includes(at(x, y)) && at(x, y) !== ' ', place = (x, y) => ({ x: (x + 0.5) * size, y: (y + 0.5) * size, col: x, row: y }), blocks = [], done = new Set();
  for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) { if (!hard(x, y) || done.has(x + y * wide)) continue; const c = at(x, y); let w = 1, h = 1; while (at(x + w, y) === c && !done.has(x + w + y * wide)) w++; for (;;) { let all = y + h < high; for (let i = 0; i < w && all; i++) all = at(x + i, y + h) === c && !done.has(x + i + (y + h) * wide); if (!all) break; h++; } for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) done.add(x + i + (y + j) * wide); blocks.push({ letter: c, x: (x + w / 2) * size, y: (y + h / 2) * size, w: w * size, h: h * size }); }
  const all = (letter) => { const out = []; for (let y = 0; y < high; y++) for (let x = 0; x < wide; x++) if (at(x, y) === letter) out.push(place(x, y)); return out; }; return { wide, high, size, rows, at, solid: hard, all, find: (l) => all(l)[0], blocks };
}
/** Rooms and passages from a seed, every room reachable: { text, rooms }, # is wall, . floor, S the start, E the end (the room farthest from it). */
function dungeon({ seed = 1, wide = 48, high = 32, rooms: many = 9, least = 4, most = 9 } = {}) {
  const r = dice(seed), grid = Array.from({ length: high }, () => Array(wide).fill('#')), rooms = [], biggest = Math.max(least, Math.min(most, wide - 3, high - 3)); if (wide < least + 2 || high < least + 2) throw new Error('A dungeon needs room for one room');
  for (let i = 0; i < many * 30 && rooms.length < many; i++) { const w = r.whole(least, biggest), h = r.whole(least, biggest), x = r.whole(1, wide - w - 1), y = r.whole(1, high - h - 1); if (rooms.some((o) => x < o.x + o.w + 1 && o.x < x + w + 1 && y < o.y + o.h + 1 && o.y < y + h + 1)) continue; rooms.push({ x, y, w, h, cx: x + (w >> 1), cy: y + (h >> 1) }); }
  const dig = (x, y) => { if (y > 0 && x > 0 && y < high - 1 && x < wide - 1) grid[y][x] = '.'; }, way = (a, b) => { let x = a.cx, y = a.cy; const flat = r.next() < 0.5; const go = (h) => { if (h) while (x !== b.cx) { dig(x, y); x += Math.sign(b.cx - x); } else while (y !== b.cy) { dig(x, y); y += Math.sign(b.cy - y); } }; go(flat); go(!flat); dig(x, y); };
  for (const o of rooms) for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) dig(o.x + x, o.y + y); const far = (a, b) => Math.abs(a.cx - b.cx) + Math.abs(a.cy - b.cy), joined = [rooms[0]], left = rooms.slice(1);
  while (left.length) { let best; for (const a of joined) for (const b of left) if (!best || far(a, b) < far(...best)) best = [a, b]; way(...best); joined.push(best[1]); left.splice(left.indexOf(best[1]), 1); } if (rooms.length > 3) way(r.pick(rooms), r.pick(rooms));
  const steps = waysFrom({ wide, high, open: (x, y) => grid[y]?.[x] === '.' }, rooms[0].cx, rooms[0].cy), last = rooms.reduce((a, b) => (steps[b.cx + b.cy * wide] > steps[a.cx + a.cy * wide] ? b : a)); grid[rooms[0].cy][rooms[0].cx] = 'S'; if (last !== rooms[0]) grid[last.cy][last.cx] = 'E'; return { text: grid.map((row) => row.join('')).join('\n'), rooms, end: last, start: rooms[0] };
}
const waysFrom = (map, sx, sy) => { const out = new Float64Array(map.wide * map.high).fill(-1), list = [sx, sy]; out[sx + sy * map.wide] = 0; for (let i = 0; i < list.length; i += 2) { const x = list[i], y = list[i + 1], n = out[x + y * map.wide] + 1; for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = x + a, v = y + b; if (u < 0 || v < 0 || u >= map.wide || v >= map.high || out[u + v * map.wide] >= 0 || !map.open(u, v)) continue; out[u + v * map.wide] = n; list.push(u, v); } } return out; };
/** The shortest way through squares: route({ wide, high, open(x, y), cost(x, y), corners }, [x, y], [x, y]) gives the squares, first to last, or an empty list. */
function route(map, from, to) {
  const W = map.wide, H = map.high, inn = (x, y) => x >= 0 && y >= 0 && x < W && y < H, S = from[0] + from[1] * W, T = to[0] + to[1] * W; if (!inn(...from) || !inn(...to) || !map.open(...to)) return []; const cost = new Float64Array(W * H).fill(Infinity), came = new Int32Array(W * H).fill(-1), done = new Uint8Array(W * H), heap = [], corners = map.corners !== false, est = (i) => { const x = Math.abs((i % W) - to[0]), y = Math.abs(Math.floor(i / W) - to[1]); return corners ? Math.max(x, y) + 0.4142 * Math.min(x, y) : x + y; };
  const put = (i, f) => { let k = heap.length; heap.push([f, i]); while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } }, take = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { let c = 2 * k + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[k][0] <= heap[c][0]) break; [heap[c], heap[k]] = [heap[k], heap[c]]; k = c; } } return top[1]; };
  cost[S] = 0; put(S, est(S)); while (heap.length) { const i = take(); if (done[i]) continue; if (i === T) { const out = []; for (let k = T; k !== -1; k = came[k]) out.push([k % W, Math.floor(k / W)]); return out.reverse(); } done[i] = 1; const x = i % W, y = Math.floor(i / W); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { if ((!a && !b) || (a && b && (!corners || !map.open(x + a, y) || !map.open(x, y + b)))) continue; const u = x + a, v = y + b, j = u + v * W; if (!inn(u, v) || done[j] || !map.open(u, v)) continue; const c = cost[i] + (a && b ? 1.4142 : 1) * Math.max(1, map.cost?.(u, v) ?? 1); if (c < cost[j]) { cost[j] = c; came[j] = i; put(j, c + est(j)); } } } return [];
}
/** Hills from a seed: height(x, z), and mesh() with points and index for the world and for three.js. flat is a circle kept level, for a town or a start. */
function land({ seed = 1, size = 200, high = 14, rough = 5, scale = 60, flat = 0, squares = 96 } = {}) {
  const r = dice(seed), table = r.mix(Array.from({ length: 256 }, (_, i) => i)), g = (x, z) => { const h = table[(table[x & 255] + z) & 255]; return [Math.cos((h / 256) * 2 * Math.PI), Math.sin((h / 256) * 2 * Math.PI)]; }, soft = (t) => t * t * t * (t * (t * 6 - 15) + 10), noise = (x, z) => { const X = Math.floor(x), Z = Math.floor(z), u = x - X, v = z - Z, at = (i, j) => { const q = g(X + i, Z + j); return q[0] * (u - i) + q[1] * (v - j); }, a = at(0, 0) + (at(1, 0) - at(0, 0)) * soft(u), b = at(0, 1) + (at(1, 1) - at(0, 1)) * soft(u); return a + (b - a) * soft(v); };
  const height = (x, z) => { let sum = 0, part = 1; for (let i = 0, f = 1 / scale; i < rough; i++, f *= 2, part *= 0.45) sum += noise(x * f + 17.3 * i, z * f - 9.1 * i) * part; const l = Math.hypot(x, z); return sum * high * (flat ? soft(clampTo((l - flat) / Math.max(1, flat * 0.6), 0, 1)) : 1); };
  return { height, size, mesh(n = squares) { const points = new Float32Array((n + 1) ** 2 * 3), index = new Uint32Array(n * n * 6); let k = 0; for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) { const x = (i / n - 0.5) * size, z = (j / n - 0.5) * size; points[k++] = x; points[k++] = height(x, z); points[k++] = z; } k = 0; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j, b = a + n + 1; index[k++] = a; index[k++] = a + 1; index[k++] = b; index[k++] = b; index[k++] = a + 1; index[k++] = b + 1; } return { points, index }; } };
}

/** What a character is doing: mind({ patrol: { start(me), run(me, seconds) { if (seen) return 'chase'; } }, chase: {...} }, 'patrol', me). run gives the name of the next state or nothing; think(seconds) goes on; since is the time in the state. */
function mind(states, first, me = {}) { const m = { state: first, since: 0, go(name) { if (!states[name]) throw new Error('No state called ' + name); states[m.state]?.end?.(me); m.state = name; m.since = 0; states[name].start?.(me); }, think(dt) { m.since += dt; const next = states[m.state].run?.(me, dt, m); if (next && next !== m.state) m.go(next); return m.state; } }; states[first]?.start?.(me); return m; }
/** Whether one body sees another: near enough, inside its view (degrees) and nothing between. ahead is the direction it looks in. */
function sees(world, from, to, { far = 15, wide = 120, ahead } = {}) { const d = [0, 1, 2].map((k) => to.pos[k] - from.pos[k]), l = Math.hypot(...d); if (l > far) return false; if (l < 1e-6) return true; if (ahead) { const a = Math.hypot(...ahead) || 1; if ((d[0] * ahead[0] + d[1] * ahead[1] + d[2] * ahead[2]) / (l * a) < Math.cos((wide * Math.PI) / 360)) return false; } const hit = world.ray(from.pos, d, l, from); return !hit || hit.body === to; }

/** A camera that follows: view.follow(target place, look from controls, seconds). far 0 is through the eyes. It comes closer when a wall is behind it and shakes when asked. */
function camera(THREE, cam, { world, far = 6, high = 1.6, turn = 0, tilt = 0.3, speed = 0.005, least = -1.2, most = 1.4, skip } = {}) {
  let shake = 0, now = far, clock = 0; const at = [0, 0, 0]; let started = false;
  const me = { turn, tilt, far, speed, shake(v = 0.4) { shake = Math.max(shake, v); }, /** The move of the controls turned to where the camera looks. */ way: ({ x, y }) => [x * Math.cos(me.turn) - y * Math.sin(me.turn), -y * Math.cos(me.turn) - x * Math.sin(me.turn)], follow(target, look = { x: 0, y: 0 }, dt = 1 / 60) {
    const p = Array.isArray(target) ? target : [target.x, target.y, target.z]; me.turn -= look.x * me.speed; me.tilt = clampTo(me.tilt + look.y * me.speed, least, most); const soft = started ? 1 - Math.exp(-dt * 18) : 1; started = true; for (let k = 0; k < 3; k++) at[k] += (p[k] + (k === 1 ? high : 0) - at[k]) * (me.far ? soft : 1); const c = Math.cos(me.tilt), back = [Math.sin(me.turn) * c, Math.sin(me.tilt), Math.cos(me.turn) * c]; let room = me.far; if (world && room) { const hit = world.ray(at, back, room + 0.3, skip); if (hit) room = Math.max(0.3, hit.far - 0.3); } now = room < now ? room : now + (room - now) * (1 - Math.exp(-dt * 5));
    clock += dt; shake *= Math.exp(-dt * 5); const w = (f) => Math.sin(clock * f) * shake * 0.25; cam.position.set(at[0] + back[0] * now + w(71), at[1] + back[1] * now + w(83), at[2] + back[2] * now + w(97)); cam.lookAt(at[0] - back[0] * 0.01 + (now < 0.01 ? -back[0] : 0) + w(71), at[1] - back[1] * 0.01 + (now < 0.01 ? -back[1] : 0) + w(83), at[2] - back[2] * 0.01 + (now < 0.01 ? -back[2] : 0) + w(97)); } }; void THREE; return me;
}

/**
 * A person who walks, runs, jumps, lands, waves, hits, cheers and falls: figure(THREE, { skin, top, legs, hair, high,
 * wide, who }). A real hosted person takes over once it has arrived (a figure of simple parts stands in until then, or
 * if it cannot be had). top and legs recolour the clothes; a skin that is no human colour (a green or grey creature) or
 * real: false keeps the simple figure. move({ speed, grounded, up, turn }, seconds) each picture; act('wave', 'hit',
 * 'cheer' or 'fall'). Parts are in parts, so a hat or a sword can be hung on them.
 */
function figure(THREE, asked = {}) {
  const { skin = '#d9a27a', top = '#3b6fd4', legs = '#2c3345', hair = '#33241c', high = 1.8, wide = 1 } = asked;
  const root = new THREE.Group(), k = high / 1.8, parts = {}, paint = (colour) => new THREE.MeshStandardMaterial({ color: colour, roughness: 0.75 }), M = { skin: paint(skin), top: paint(top), legs: paint(legs), hair: paint(hair) }, limb = (name, on, at, r, long, m) => { const g = new THREE.Group(); g.position.set(at[0] * k * (at[0] ? wide : 1), at[1] * k, at[2] * k); const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(r * k * wide, Math.max(0.01, long - 2 * r) * k, 4, 10), m); mesh.position.y = (-long / 2) * k; mesh.castShadow = true; g.add(mesh); on.add(g); parts[name] = g; return g; };
  const hips = new THREE.Group(); hips.position.y = 0.9 * k; root.add(hips); parts.hips = hips; const chest = new THREE.Group(); chest.position.y = 0.06 * k; hips.add(chest); parts.chest = chest; const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.17 * k * wide, 0.28 * k, 6, 14), M.top); body.position.y = 0.24 * k; body.scale.z = 0.72; body.castShadow = true; chest.add(body);
  const head = new THREE.Group(); head.position.y = 0.58 * k; chest.add(head); parts.head = head; const ball = new THREE.Mesh(new THREE.SphereGeometry(0.13 * k, 20, 16), M.skin); ball.position.y = 0.12 * k; ball.scale.set(0.9, 1.08, 0.95); ball.castShadow = true; const cap = new THREE.Mesh(new THREE.SphereGeometry(0.138 * k, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.52), M.hair); cap.position.set(0, 0.14 * k, 0.012 * k); cap.rotation.x = 0.3; head.add(ball, cap); for (const x of [-1, 1]) { const eye = new THREE.Mesh(new THREE.SphereGeometry(0.016 * k, 8, 8), paint('#16181d')); eye.position.set(0.045 * k * x, 0.13 * k, -0.118 * k); head.add(eye); }
  for (const [s, x] of [['left', -1], ['right', 1]]) { const arm = limb(s + 'Arm', chest, [0.205 * x, 0.43, 0], 0.055, 0.31, M.top); limb(s + 'Hand', arm, [0, -0.27, 0], 0.042, 0.3, M.skin); const leg = limb(s + 'Leg', hips, [0.09 * x, 0, 0], 0.075, 0.46, M.legs); const shin = limb(s + 'Foot', leg, [0, -0.43, 0], 0.06, 0.45, M.legs); const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.1 * k, 0.07 * k, 0.22 * k), M.hair); shoe.position.set(0, -0.43 * k, -0.045 * k); shoe.castShadow = true; shin.add(shoe); }
  const spots = Object.entries(parts).map(([name, part]) => [name, part, [part.position.x, part.position.y, part.position.z]]);
  // Its own shapes, noted before a game hangs a hat or gear on the parts: only these make way for the real body.
  const own = []; root.traverse((o) => { if (o.isMesh) own.push(o); });
  let real = null;
  const pose = {}, go = (name, value, soft) => { pose[name] = (pose[name] ?? 0) + (value - (pose[name] ?? 0)) * soft; return pose[name]; }; let phase = 0, doing, since = 0, wasDown = true, squash = 0;
  const me = { root, parts, materials: M, get real() { return real?.person || null; }, act(name) { doing = name; since = 0; real?.person.act(name); }, move({ speed = 0, grounded = true, up = 0, turn }, dt = 1 / 60) {
    // The parts were last laid on the real body; they start each picture from their own places.
    if (real) for (const [, part, at] of spots) { part.position.set(...at); part.rotation.y = 0; part.rotation.z = 0; part.rotation.x = 0; }
    const s = clampTo(speed / 5, 0, 1.8), soft = 1 - Math.exp(-dt * 14); since += dt; phase += dt * (speed / (0.55 + 0.35 * Math.min(1.5, s)) / k) * 1.35; if (!wasDown && grounded) squash = 0.12; wasDown = grounded; squash *= Math.exp(-dt * 10); const w = Math.sin(phase), c = Math.cos(phase), a = grounded ? Math.min(1, s * 1.2) : 0, breath = Math.sin(since * 1.6) * 0.02;
    for (const [n, x] of [['left', 1], ['right', -1]]) { parts[n + 'Leg'].rotation.x = go(n + 'l', grounded ? w * x * 0.75 * a : up > 0 ? (x > 0 ? 0.9 : -0.2) : 0.35, soft); parts[n + 'Foot'].rotation.x = -go(n + 'f', grounded ? Math.max(0, -c * x) * 1.25 * a + 0.05 : up > 0 ? 1.1 : 0.5, soft); let arm = grounded ? -w * x * 0.7 * a : -0.5, out = grounded ? 0.08 + breath : 0.7, bend = 0.25 + 0.9 * Math.min(1, s * 0.8) * a; if (doing && x < 0) { const t = since; if (doing === 'wave') { arm = 0; out = 2.6 + Math.sin(t * 11) * 0.28; bend = 0.3; if (t > 1.8) doing = undefined; } else if (doing === 'hit') { arm = t < 0.12 ? -0.8 : 1.7 * Math.max(0, 1 - (t - 0.12) * 3); bend = t < 0.12 ? 1.6 : 0.2; if (t > 0.45) doing = undefined; } } if (doing === 'cheer') { arm = 0; out = 2.7; bend = 0.2; if (since > 1.6) doing = undefined; } const fast = doing ? 1 - Math.exp(-dt * 30) : soft; parts[n + 'Arm'].rotation.x = go(n + 'a', arm, fast); parts[n + 'Arm'].rotation.z = -x * go(n + 'o', out, fast); parts[n + 'Hand'].rotation.x = go(n + 'h', bend, fast); }
    hips.position.y = (0.9 - squash - Math.abs(w) * 0.035 * a) * k; chest.rotation.x = -go('lean', 0.05 + 0.16 * a * Math.min(1.4, s), soft); chest.rotation.y = -w * 0.12 * a; head.rotation.x = 0.1 * a; root.rotation.x = go('down', doing === 'fall' ? Math.PI / 2 : 0, 1 - Math.exp(-dt * 6)); if (turn !== undefined) { const d = Math.atan2(Math.sin(turn - root.rotation.y), Math.cos(turn - root.rotation.y)); root.rotation.y += d * (1 - Math.exp(-dt * 12)); }
    real?.move(speed, grounded, doing === 'hit', dt); } };
  if (asked.real !== false && humanSkin(THREE, skin) && globalThis.document && globalThis.createImageBitmap) {
    const who = asked.who || PEOPLE_DRESSED[figureCount++ % 5];
    peopleTake(THREE, who, { high, moves: ['idle', 'walk', 'run', 'wave', 'cheer'], size: 512 }).then((person) => {
      real = figureBody(THREE, { root, parts, materials: M, own }, person, { top: asked.top, legs: asked.legs, high, wide });
      real.move(0, true, false, 0.001);
    }).catch((why) => { globalThis.console?.warn?.('figure: the simple figure stays', why?.message || why); });
  }
  return me;
}

/* Whether a skin colour is a person's, not a creature's or a machine's. */
function humanSkin(THREE, skin) {
  const colour = new THREE.Color(skin);
  if (!colour.getHSL) return false;
  const hsl = colour.getHSL({}, THREE.SRGBColorSpace);
  return hsl.h > 0.005 && hsl.h < 0.12 && hsl.s > 0.12 && hsl.l > 0.12 && hsl.l < 0.92;
}
let figureCount = 0;

/* A figure() with a real body: recorded movements, its own poses for jumping and hitting, and the parts kept on the bones. */
function figureBody(THREE, { root, parts, materials, own }, person, { top, legs, high, wide }) {
  peopleTint(THREE, person, { top, legs });
  // A figure looks along -z, a person along +z.
  const holder = new THREE.Group(); holder.rotation.y = Math.PI; holder.scale.set(wide, 1, wide); holder.add(person.root);
  const fit = peoplePoser(THREE, person, { keep: true });
  root.add(holder);
  for (const mesh of own) mesh.visible = false;
  const lit = [];
  // Each figure lights up on its own; a plain clone would drop the recolouring.
  const own_ = () => { lit.length = 0; person.root.traverse((o) => { if (!o.isMesh) return; const was = o.material; o.material = was.clone(); o.material.onBeforeCompile = was.onBeforeCompile; o.material.customProgramCacheKey = was.customProgramCacheKey; lit.push(o.material); }); };
  const wear = (colour) => { peopleTint(THREE, person, { top: colour, legs }); own_(); };
  own_();
  const v = new THREE.Vector3(), w = new THREE.Vector3(), turn = new THREE.Quaternion(), above = new THREE.Quaternion(), basis = new THREE.Matrix4();
  const spot = (bone, out) => fit.bones.get(bone).getWorldPosition(out);
  /* Which bones each part lies on: from, to, and whether the part hangs down (a limb) or stands up. */
  const lies = [['hips', 'pelvis', 'spine', 1], ['chest', 'spine', 'neck', 1], ['head', 'neck', 'head', 1]];
  for (const [side, b] of [['left', 'l'], ['right', 'r']]) lies.push([`${side}Arm`, `${b}upperarm`, `${b}forearm`, -1], [`${side}Hand`, `${b}forearm`, `${b}hand`, -1], [`${side}Leg`, `${b}thigh`, `${b}calf`, -1], [`${side}Foot`, `${b}calf`, `${b}foot`, -1]);
  const follow = () => {
    root.updateMatrixWorld(true);
    const ahead = new THREE.Vector3(0, 0, -1).transformDirection(root.matrixWorld);
    for (const [name, from, to, up] of lies) {
      const part = parts[name], y = spot(to, w).sub(spot(from, v)).normalize().multiplyScalar(up), z = ahead.clone().negate().addScaledVector(y, ahead.dot(y)).normalize();
      turn.setFromRotationMatrix(basis.makeBasis(new THREE.Vector3().crossVectors(y, z), y, z));
      part.parent.getWorldQuaternion(above);
      part.quaternion.copy(above.invert().multiply(turn));
      part.position.copy(part.parent.worldToLocal(spot(from, v)));
      // dress() is cut for the simple figure: a real head and chest are slimmer, and real feet wear their own shoes.
      for (const gear of part.children) {
        if (!gear.userData.gear || gear.userData.fitted) continue;
        gear.userData.fitted = true;
        if (name === 'head') { gear.scale.multiplyScalar(0.82); gear.position.multiplyScalar(0.82); gear.position.y += 0.082; gear.position.z -= 0.012; }
        // No rigid vest sits well on a real chest: the clothes take its colour instead.
        else if (name === 'chest') { gear.visible = false; if (gear.userData.wear) wear(gear.userData.wear); }
        else if (/Foot$/.test(name)) gear.visible = false;
      }
      part.updateMatrixWorld(true);
    }
  };
  /* The figure's own pose as joints, for what there is no recording of. */
  const joints = () => {
    root.updateMatrixWorld(true);
    const at = (part, x = 0, y = 0, z = 0) => person.root.parent.worldToLocal(parts[part].localToWorld(new THREE.Vector3(x, y, z)));
    const k = high / 1.8, j = { pelvis: at('hips'), neck: at('chest', 0, 0.55 * k), head: at('head', 0, 0.12 * k), facing: [0, 0, 1], look: [0, 0, 1] };
    for (const [side, s] of [['left', 'L'], ['right', 'R']]) {
      Object.assign(j, { [`sh${s}`]: at(`${side}Arm`), [`elbow${s}`]: at(`${side}Hand`), [`wrist${s}`]: at(`${side}Hand`, 0, -0.28 * k), [`hip${s}`]: at(`${side}Leg`), [`knee${s}`]: at(`${side}Foot`), [`ankle${s}`]: at(`${side}Foot`, 0, -0.42 * k), [`toe${s}`]: [0, 0, 1] });
    }
    return j;
  };
  return {
    person,
    move(speed, grounded, hitting, dt) {
      if (!grounded || hitting) fit.pose(joints());
      else person.move({ speed: (speed * 1.75) / high }, dt);
      for (const m of lit) if (m.emissive) m.emissive.copy(materials.top.emissive).multiplyScalar(materials.top.emissiveIntensity);
      follow();
    },
  };
}
/** Sparks, dust, smoke or snow in 3D at the cost of one object: bits(THREE, scene, { most: 400 }).burst({ at, many, colour, speed, up, fall, size, long }) and move(seconds) each picture. */
function bits(THREE, scene, { most = 400, seed = 3 } = {}) {
  const r = dice(seed), pos = new Float32Array(most * 3), col = new Float32Array(most * 3), vel = new Float32Array(most * 3), life = new Float32Array(most), full = new Float32Array(most), fall = new Float32Array(most), tint = new Float32Array(most * 3), geo = new THREE.BufferGeometry(); pos.fill(-1e5); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3)); const mat = new THREE.PointsMaterial({ size: 0.14, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), points = new THREE.Points(geo, mat); points.frustumCulled = false; scene.add(points); let next = 0, alive = 0;
  return { points, get alive() { return alive; }, burst({ at = [0, 0, 0], many = 24, colour = '#ffc44d', speed = 4, up = 2, fall: f = 9, long = 0.7 } = {}) { const c = new THREE.Color(colour); for (let n = 0; n < Math.min(many, most); n++) { const i = next; next = (next + 1) % most; const a = r.next() * Math.PI * 2, z = r.next() * 2 - 1, q = Math.sqrt(1 - z * z), v = speed * (0.4 + 0.6 * r.next()); pos.set(at, i * 3); vel.set([Math.cos(a) * q * v, z * v + up, Math.sin(a) * q * v], i * 3); tint.set([c.r, c.g, c.b], i * 3); life[i] = full[i] = long * (0.6 + 0.4 * r.next()); fall[i] = f; } }, move(dt) { alive = 0; for (let i = 0; i < most; i++) { if (life[i] <= 0) continue; life[i] -= dt; const k = i * 3; if (life[i] <= 0) { pos[k + 1] = -1e5; continue; } alive++; vel[k + 1] -= fall[i] * dt; for (let j = 0; j < 3; j++) { pos[k + j] += vel[k + j] * dt; col[k + j] = tint[k + j] * Math.min(1, (life[i] / full[i]) * 1.5); } } geo.attributes.position.needsUpdate = geo.attributes.color.needsUpdate = true; }, dispose() { scene.remove(points); geo.dispose(); mat.dispose(); } };
}
/** A flat game's picture: sheet(canvas, { wide: 16, high: 9 }) keeps that many units in view on every screen, sharp, y up. begin({ x, y, zoom }) clears and gives the 2D context, end() closes; where(event) is the place under a finger. */
function sheet(canvas, { wide = 16, high = 9, back = '#10131a', detail = 1 } = {}) {
  const g = canvas.getContext('2d'); let look = { x: 0, y: 0, zoom: 1 }, scale = 1; const me = { detail, context: g, begin(v = {}) { look = { x: 0, y: 0, zoom: 1, ...v }; const box = canvas.getBoundingClientRect(), ratio = Math.min(3, globalThis.devicePixelRatio || 1) * me.detail, W = Math.max(1, Math.round(box.width * ratio)), H = Math.max(1, Math.round(box.height * ratio)); if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; } scale = Math.min(W / wide, H / high) * look.zoom; g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = back; g.fillRect(0, 0, W, H); g.setTransform(scale, 0, 0, -scale, W / 2 - look.x * scale, H / 2 + look.y * scale); return g; }, /** Words stand upright although y goes up. */ words(text, x, y, size = 1, colour = '#fff', align = 'center') { g.save(); g.translate(x, y); g.scale(1, -1); g.fillStyle = colour; g.textAlign = align; g.textBaseline = 'middle'; g.font = `700 ${size}px system-ui`; g.fillText(text, 0, 0); g.restore(); }, end() { g.setTransform(1, 0, 0, 1, 0, 0); }, where(e) { const b = canvas.getBoundingClientRect(), k = canvas.width / b.width; return { x: ((e.clientX - b.left) * k - canvas.width / 2) / scale + look.x, y: -((e.clientY - b.top) * k - canvas.height / 2) / scale + look.y }; } }; return me;
}

/** Ways for messages between players. Tabs of one browser: tabs('room'). A Supabase channel (made with config.broadcast.self false): viaSupabase(channel). A server that passes messages on: viaSocket(new WebSocket(url)). */
const tabs = (name) => { const c = new BroadcastChannel('game:' + name); let run; c.onmessage = (e) => run?.(e.data); return { send: (m) => c.postMessage(m), hear: (f) => { run = f; }, close: () => c.close() }; };
const viaSupabase = (channel) => { let run, open = false; const late = []; const send = (m) => { if (open) channel.send({ type: 'broadcast', event: 'game', payload: m }); else if (late.length < 50) late.push(m); }; channel.on('broadcast', { event: 'game' }, ({ payload }) => run?.(payload)).subscribe((s) => { open = s === 'SUBSCRIBED'; if (open) late.splice(0).forEach(send); }); return { send, hear: (f) => { run = f; }, close: () => channel.unsubscribe() }; };
const viaSocket = (socket) => { let run; const late = []; socket.addEventListener('message', (e) => { try { run?.(JSON.parse(e.data)); } catch { /* not ours */ } }); socket.addEventListener('open', () => late.splice(0).forEach((m) => socket.send(m))); return { send: (m) => { const t = JSON.stringify(m); if (socket.readyState === 1) socket.send(t); else if (socket.readyState === 0 && late.length < 50) late.push(t); }, hear: (f) => { run = f; }, close: () => socket.close() }; };
/**
 * Playing together: together(link, { name, rate: 15, late: 0.12 }). show({ x, y, z, turn, ... }) says where you are (numbers glide, the rest jumps); others() gives everybody else at this moment, smoothed;
 * tell(kind, data) and on(kind, (data, from) => ...) are events; host is true for one player only, who decides what all must agree on (enemies, score, time) with share(state), read by all as shared. on('join' | 'leave').
 * What another player's browser says can be false: check it, and keep prizes or money on a server.
 */
function together(link, { name = '', rate = 15, late = 0.12, id = globalThis.crypto?.randomUUID?.().slice(0, 8) || String(Math.random()).slice(2, 10), now = () => performance.now() / 1000, every = setInterval, never = clearInterval } = {}) {
  const people = new Map(), ears = new Map(); let mine, shared, turnNo = 0, closed = false, sent = -9, dirty = false; const say = (kind, ...a) => ears.get(kind)?.forEach((f) => f(...a)), safe = (v) => v && typeof v === 'object' && !Array.isArray(v), send = (m) => { if (!closed) link.send({ ...m, id }); };
  const me = { id, name, get host() { return ![...people.keys()].some((p) => p < id); }, get shared() { return shared; }, get count() { return people.size + 1; }, show(v) { mine = v; dirty = true; }, tell(kind, data) { send({ t: 'e', kind, data }); }, on(kind, f) { if (!ears.has(kind)) ears.set(kind, new Set()); ears.get(kind).add(f); return () => ears.get(kind).delete(f); }, share(state) { if (me.host) { shared = state; send({ t: 's', n: ++turnNo, state }); } },
    others() { const t = now() - late; return [...people].filter(([, p]) => p.past.length).map(([who, p]) => { const l = p.past; let i = l.length - 1; while (i > 0 && l[i].at > t) i--; const a = l[i], b = l[i + 1] || a, k = b === a ? 0 : clampTo((t - a.at) / (b.at - a.at), 0, 1), out = { id: who, name: p.name }; for (const [key, v] of Object.entries(b.v)) { const u = a.v[key]; out[key] = typeof v === 'number' && typeof u === 'number' ? (key === 'turn' ? u + Math.atan2(Math.sin(v - u), Math.cos(v - u)) * k : u + (v - u) * k) : v; } return out; }); },
    close() { if (closed) return; globalThis.removeEventListener?.('pagehide', me.close); send({ t: 'x' }); closed = true; never(timer); link.close?.(); } };
  link.hear((m) => { if (closed || !safe(m) || typeof m.id !== 'string' || m.id.length > 40 || m.id === id) return; if (m.t === 'x') { if (people.delete(m.id)) say('leave', m.id); return; } let p = people.get(m.id); if (!p) { if (people.size >= 64) return; p = { past: [], seen: 0, name: '', n: 0 }; people.set(m.id, p); say('join', m.id); send({ t: 'h', name: me.name }); if (me.host && shared !== undefined) send({ t: 's', n: turnNo, state: shared }); } p.seen = now(); if (typeof m.name === 'string') p.name = m.name.slice(0, 40);
    if (m.t === 'p' && safe(m.v)) { p.past.push({ at: now(), v: m.v }); if (p.past.length > 12) p.past.shift(); } else if (m.t === 'e' && typeof m.kind === 'string' && m.kind !== 'join' && m.kind !== 'leave') say(m.kind, m.data, m.id); else if (m.t === 's' && !me.host && ![...people.keys()].some((q) => q < m.id) && m.n >= p.n) { p.n = turnNo = m.n; shared = m.state; say('shared', shared); } });
  const beat = () => { const t = now(); if (mine && (dirty || t - sent > 1)) { send({ t: 'p', v: mine }); sent = t; dirty = false; } else if (t - sent > 1.5) { send({ t: 'h', name: me.name }); sent = t; } for (const [who, p] of people) if (t - p.seen > 6) { people.delete(who); say('leave', who); } }, timer = every(beat, 1000 / rate); me.beat = beat; globalThis.addEventListener?.('pagehide', me.close); send({ t: 'h', name }); return me;
}

export { bits, camera, controls, dice, dungeon, figure, gameLoop, land, levelOf, mind, route, saves, sees, sheet, sounds, tabs, together, viaSocket, viaSupabase };
