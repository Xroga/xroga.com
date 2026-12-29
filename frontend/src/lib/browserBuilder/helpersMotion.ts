/**
 * xroga-motion: movement for the apps built here, in plain browser code and written by Xroga. What it can do was measured
 * against GSAP, Theatre.js and Lenis; none of their code is in it.
 */
const MOTION = String.raw`
const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** One clock for everything that moves on the page; it stops by itself when nothing does. Return false to leave it. */
const running = new Set();
let ticking = 0, before = 0;
function tick(now) {
  const step = before ? Math.min((now - before) / 1000, 0.1) : 0;
  before = now;
  running.forEach((run) => { if (run(step) === false) running.delete(run); });
  ticking = running.size ? requestAnimationFrame(tick) : 0;
  if (!ticking) before = 0;
}
function onTick(run) {
  running.add(run);
  if (!ticking) ticking = requestAnimationFrame(tick);
  return () => running.delete(run);
}

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
/** A value of one range as the value at the same place of another: mapRange(scrollY, 0, 500, 1, 0). */
const mapRange = (value, a, b, c, d) => (a === b ? c : c + ((clamp(value, Math.min(a, b), Math.max(a, b)) - a) / (b - a)) * (d - c));
/** Keeps a number inside a range by going round, for endless rows: wrap(-1, 0, 5) is 4. */
const wrap = (value, low, high) => low + ((((value - low) % (high - low)) + (high - low)) % (high - low));
/** The nearest of some points, or the nearest whole step. */
const snapTo = (value, points) => (typeof points === 'number' ? (points ? Math.round(value / points) * points : value) : points.reduce((best, one) => (Math.abs(one - value) < Math.abs(best - value) ? one : best), points[0]));
/** Chance that is the same on every visit and in every saved frame: const next = chance(7); next() gives 0 to 1. */
function chance(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** A calm shake that is the same at the same second: wiggle(seed, times a second, how far)(seconds). */
function wiggle(seed, often, far) { const next = chance(seed), dots = Array.from({ length: 256 }, () => next() * 2 - 1); return (time) => { const at = time * often, i = Math.floor(at), t = at - i, s = t * t * (3 - 2 * t); return (dots[i & 255] * (1 - s) + dots[(i + 1) & 255] * s) * far; }; }

/** A curve from four numbers, as in CSS cubic-bezier. */
function bezier(x1, y1, x2, y2) {
  const at = (a, b, t) => ((1 - 3 * b + 3 * a) * t + (3 * b - 6 * a)) * t * t + 3 * a * t;
  return (x) => { if (x <= 0 || x >= 1) return x <= 0 ? 0 : 1; let low = 0, high = 1, t = x; for (let i = 0; i < 24; i++) { const now = at(x1, x2, t); if (Math.abs(now - x) < 1e-6) break; if (now < x) low = t; else high = t; t = (low + high) / 2; } return at(y1, y2, t); };
}
const bounce = (t) => { const n = 7.5625, d = 2.75; if (t < 1 / d) return n * t * t; if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75; if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375; return n * (t -= 2.625 / d) * t + 0.984375; };
const EASE = {
  linear: (t) => t, in: (t) => t * t * t, out: (t) => 1 - Math.pow(1 - t, 3), inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  softIn: (t) => t * t, softOut: (t) => 1 - (1 - t) * (1 - t), soft: (t) => (1 - Math.cos(Math.PI * t)) / 2, strongIn: (t) => (t <= 0 ? 0 : Math.pow(2, 10 * t - 10)), strongOut: (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  back: (t) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2), backIn: (t) => 2.70158 * t * t * t - 1.70158 * t * t,
  spring: (t) => (t >= 1 ? 1 : 1 - Math.exp(-6 * t) * Math.cos(10 * t)), elastic: (t) => (t <= 0 ? 0 : t >= 1 ? 1 : Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1),
  bounce, bounceIn: (t) => 1 - bounce(1 - t), hold: (t) => (t >= 1 ? 1 : 0),
};
/** A name from the list, 'steps(5)', four numbers of a CSS curve, or a function. */
function easing(kind) {
  if (typeof kind === 'function') return kind;
  if (Array.isArray(kind)) return bezier(kind[0], kind[1], kind[2], kind[3]);
  const steps = /^steps\((\d+)\)$/.exec(kind || '');
  if (steps) return (t) => Math.min(1, Math.floor(t * steps[1] + 1e-9) / steps[1]);
  return EASE[kind || 'out'] || EASE.out;
}

const NUMBERS = /[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;
function colour(text) {
  const hex = /^#([0-9a-f]{3,8})$/i.exec(text), rgb = /^rgba?\(([^)]+)\)$/i.exec(text);
  if (hex) { const h = hex[1].length < 5 ? hex[1].replace(/./g, '$&$&') : hex[1]; if (h.length !== 6 && h.length !== 8) return null; return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).concat(h.length === 8 ? parseInt(h.slice(6), 16) / 255 : 1); }
  if (rgb) { const v = rgb[1].split(/[\s,\/]+/).filter(Boolean).map(parseFloat); return v.length > 2 && v.every((n) => !isNaN(n)) ? [v[0], v[1], v[2], v.length > 3 ? v[3] : 1] : null; }
  return text === 'transparent' ? [0, 0, 0, 0] : null;
}
/** The value part of the way from a to b: numbers, colours, and texts that hold numbers such as 'blur(4px)'. Anything else changes at the end. */
function mix(a, b, t) {
  if (t === 0) return a;
  if (t === 1) return b;
  if (typeof a === 'number' && typeof b === 'number') return a + (b - a) * t;
  const x = String(a), y = String(b), p = colour(x), q = colour(y);
  if (p && q) {
    // Mixed as light, so the way from red to green does not pass through mud. A see-through end takes the other's colour.
    const s = clamp(t, 0, 1), from = p[3] ? p : q, to = q[3] ? q : p;
    return 'rgba(' + [0, 1, 2].map((i) => Math.round(Math.sqrt(from[i] * from[i] * (1 - s) + to[i] * to[i] * s))).join(', ') + ', ' + Math.round((p[3] + (q[3] - p[3]) * s) * 1000) / 1000 + ')';
  }
  const from = x.match(NUMBERS) || [], to = y.match(NUMBERS) || [];
  if (!to.length || from.length !== to.length) return t >= 1 ? b : a;
  let i = 0;
  return y.replace(NUMBERS, () => { const v = Number(from[i]) + (Number(to[i]) - Number(from[i])) * t; i++; return String(Math.round(v * 10000) / 10000); });
}

/** How long each of n things waits: a number, or { each, from: 'start' | 'center' | 'edges' | 'end' | 'random' | place, grid: [columns, rows], ease, seed }. */
function waits(n, stagger) {
  const s = typeof stagger === 'number' ? { each: stagger } : stagger || {}, each = s.each || 0, columns = s.grid ? s.grid[0] : n, rows = s.grid ? s.grid[1] : 1;
  if (s.from === 'random') { const next = chance(s.seed || 1), order = Array.from({ length: n }, (_, i) => i); for (let i = n - 1; i > 0; i--) { const k = Math.floor(next() * (i + 1)), one = order[i]; order[i] = order[k]; order[k] = one; } return order.map((v) => v * each); }
  const point = typeof s.from === 'number' ? [s.from % columns, Math.floor(s.from / columns)] : s.from === 'end' ? [columns - 1, rows - 1] : s.from === 'center' || s.from === 'edges' ? [(columns - 1) / 2, (rows - 1) / 2] : [0, 0];
  const far = Array.from({ length: n }, (_, i) => Math.hypot((i % columns) - point[0], Math.floor(i / columns) - point[1])), most = Math.max(1e-9, ...far), curve = s.ease ? easing(s.ease) : null;
  return far.map((v) => { const d = s.from === 'edges' ? most - v : v; return (curve ? curve(d / most) * most : d) * each; });
}

const listOf = (target) => (typeof target === 'string' ? Array.from(document.querySelectorAll(target)) : target && target.length !== undefined && !target.nodeType ? Array.from(target) : target ? [target] : []);
const STILL = { x: 0, y: 0, z: 0, scale: 1, scaleX: 1, scaleY: 1, rotate: 0, rotateX: 0, rotateY: 0, skewX: 0, skewY: 0, perspective: 0, opacity: 1 };
const long = (v) => (typeof v === 'number' ? v + 'px' : v);
function transformOf(values) {
  const v = Object.assign({}, STILL, values);
  return (v.perspective ? 'perspective(' + long(v.perspective) + ') ' : '') + (v.z ? 'translate3d(' + long(v.x) + ', ' + long(v.y) + ', ' + long(v.z) + ')' : 'translate(' + long(v.x) + ', ' + long(v.y) + ')') + ' rotate(' + v.rotate + 'deg)'
    + (v.rotateX ? ' rotateX(' + v.rotateX + 'deg)' : '') + (v.rotateY ? ' rotateY(' + v.rotateY + 'deg)' : '') + (v.skewX || v.skewY ? ' skew(' + v.skewX + 'deg, ' + v.skewY + 'deg)' : '') + ' scale(' + v.scale * v.scaleX + ', ' + v.scale * v.scaleY + ')';
}

/**
 * A timeline whose picture at any second is always the same, so it can be scrubbed, tied to scrolling or saved frame by
 * frame. Moves are plain data:
 *   { target: element, list, selector or plain object, at, for, from, to, ease, stagger, repeat, yoyo, repeatDelay, label }
 *   { at, for, run: (t, seconds) => {} }  for anything else, such as drawn(path), along(path, item), morph(path, shape), typed(item)
 *   { at, line: timeline }  another timeline inside this one, and { at, call: (forward) => {} }  something to do on passing.
 * from and to hold { x, y, z, scale, rotate, rotateX, skewX, opacity, '--name', color, filter, 'position.x' }. A value may be a
 * list of stops: [10, 0] or [{ value, at: 0.3, ease }]. at is a second, a label, 'label+0.5', '+0.2' after the end so far,
 * '-0.2' before it, or '<' with the move before. ease is linear, in, out, inOut, soft, strongOut, back, spring, elastic,
 * bounce, hold, 'steps(5)', four numbers or a function. options: { duration, loop, onChange, labels, start }.
 * Gives { duration, labels, seek, play, reverse, pause, frames, scrub, follow, time }.
 */
function timeline(moves, options) {
  const o = options || {}, tracks = [], first = new Map(), labels = Object.assign({}, o.labels), calls = [];
  let end = 0, latest = 0;
  const when = (at) => {
    if (at === undefined) return 0;
    if (typeof at === 'number') return at;
    const found = /^\s*(<|>|[^+\-<>]*?)\s*([+-]\s*[\d.]+)?\s*$/.exec(at) || [], word = found[1], more = parseFloat((found[2] || '0').replace(/\s/g, ''));
    if (word && word !== '<' && word !== '>' && labels[word] === undefined) throw new Error('This timeline has no label ' + word + '.');
    return Math.max(0, (word === '<' ? latest : word && word !== '>' ? labels[word] : end) + more);
  };
  moves.forEach((move) => {
    const at = when(move.at);
    if (move.label) labels[move.label] = at;
    if (move.call) { calls.push({ at, call: move.call }); end = Math.max(end, at); return; }
    const length = move.line ? move.line.duration / (move.rate || 1) : move.for === undefined ? 0.6 : move.for, list = move.run || move.line ? [null] : listOf(move.target), wait = waits(list.length, move.stagger), repeat = move.repeat || 0, whole = length * (repeat + 1) + (move.repeatDelay || 0) * repeat;
    latest = at;
    list.forEach((target, i) => {
      const run = move.line ? (t) => move.line.seek(t * move.line.duration) : move.run;
      tracks.push({ target, run, start: at + wait[i], length, repeat, yoyo: move.yoyo, pause: move.repeatDelay || 0, from: move.from || {}, to: move.to || {}, ease: move.line ? EASE.linear : easing(move.ease) });
      end = Math.max(end, at + wait[i] + whole);
    });
  });
  const styled = (target) => target.style && target.setAttribute;
  const owner = (target, path) => path.split('.').slice(0, -1).reduce((at, key) => at[key], target);
  const read = (target, name, like) => {
    if (styled(target)) { if (name in STILL) return STILL[name]; const text = getComputedStyle(target).getPropertyValue(name.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase())).trim(); return typeof like === 'number' ? parseFloat(text) || 0 : text; }
    return owner(target, name)[name.split('.').pop()];
  };
  const stops = (value, ease) => { const n = value.length; return value.map((one, i) => (one && typeof one === 'object' ? { at: one.at === undefined ? (i + 1) / n : one.at, value: one.value, ease: one.ease ? easing(one.ease) : ease } : { at: (i + 1) / n, value: one, ease })); };
  tracks.forEach((track) => {
    if (track.run) return;
    track.names = Array.from(new Set(Object.keys(track.from).concat(Object.keys(track.to))));
    track.stops = {};
    if (!first.has(track.target)) first.set(track.target, {});
    const known = first.get(track.target);
    track.names.forEach((name) => { const to = track.to[name]; if (Array.isArray(to)) track.stops[name] = stops(to, track.ease); if (known[name] === undefined) known[name] = read(track.target, name, Array.isArray(to) ? track.stops[name][0].value : to === undefined ? track.from[name] : to); });
  });
  tracks.sort((a, b) => a.start - b.start);
  const duration = o.duration || end;
  let time = 0, stop = null;
  /** How far a move is, from 0 to 1, with its repeats. */
  const part = (track) => {
    const past = time - track.start;
    if (past <= 0 && track.length) return 0;
    if (!track.length) return past >= 0 ? 1 : 0;
    const round = Math.floor(past / (track.length + track.pause) + 1e-9), over = round > track.repeat, turn = track.yoyo && (over ? track.repeat : round) % 2;
    const t = over ? 1 : Math.min(1, (past - round * (track.length + track.pause)) / track.length);
    return turn ? 1 - t : t;
  };
  const seek = (seconds) => {
    time = clamp(seconds, 0, duration);
    const now = new Map();
    tracks.forEach((track) => {
      const t = part(track);
      if (track.run) { if (track.last !== t) { track.last = t; track.run(track.ease(t), time); } return; }
      if (!now.has(track.target)) now.set(track.target, {});
      const values = now.get(track.target), base = first.get(track.target);
      track.names.forEach((name) => {
        // Before a later move starts, what an earlier one left stands.
        if (time < track.start && values[name] !== undefined) return;
        const a = track.from[name] !== undefined ? track.from[name] : values[name] !== undefined ? values[name] : base[name], steps = track.stops[name];
        if (steps) {
          let from = { at: 0, value: a }, to = steps[0];
          for (let i = 0; i < steps.length && t >= steps[i].at; i++) { from = steps[i]; to = steps[i + 1] || steps[i]; }
          values[name] = to.at > from.at ? mix(from.value, to.value, to.ease((t - from.at) / (to.at - from.at))) : from.value;
          return;
        }
        const b = track.to[name] !== undefined ? track.to[name] : base[name];
        values[name] = t <= 0 ? a : t >= 1 ? b : mix(a, b, track.ease(t));
      });
    });
    now.forEach((values, target) => {
      if (!styled(target)) { Object.keys(values).forEach((name) => { owner(target, name)[name.split('.').pop()] = values[name]; }); return; }
      if (Object.keys(values).some((name) => name !== 'opacity' && name in STILL)) target.style.transform = transformOf(values);
      Object.keys(values).forEach((name) => { if (name === 'opacity') target.style.opacity = values[name]; else if (!(name in STILL)) target.style.setProperty(name.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()), values[name]); });
    });
    if (o.onChange) o.onChange(time);
  };
  /** Moves on, and does what lies on the way. */
  const go = (seconds, starting) => { const was = time; seek(seconds); calls.forEach((one) => { if ((was < one.at || (starting && was === one.at)) && one.at <= time) one.call(true); else if (time < one.at && one.at <= was) one.call(false); }); };
  const pause = () => { if (stop) stop(); stop = null; };
  const line = {
    duration, labels, seek: (at) => seek(when(at)), pause,
    get time() { return time; },
    /** play(), play(2), play('label') or play({ from, to, rate, repeat, yoyo }). Resolves when it has finished. A person who asked for less motion sees the end at once. */
    play(how) {
      pause();
      const p = how && typeof how === 'object' ? how : { from: how }, to = p.to === undefined ? (p.rate < 0 ? 0 : duration) : when(p.to), from = p.from === undefined ? (time === to ? (p.rate < 0 ? duration : 0) : time) : when(p.from);
      if (calm()) { seek(to); return Promise.resolve(); }
      let way = to >= from ? 1 : -1, left = p.repeat === undefined ? (o.loop ? Infinity : 0) : p.repeat, starting = true, a = from, b = to;
      const speed = Math.abs(p.rate || 1);
      seek(from);
      return new Promise((done) => { stop = onTick((step) => {
        go(way > 0 ? Math.min(b, time + step * speed) : Math.max(b, time - step * speed), starting);
        starting = false;
        if (time !== b) return true;
        if (left > 0) { left--; if (p.yoyo) { way = -way; const was = a; a = b; b = was; } else { seek(a); starting = true; } return true; }
        stop = null; done(); return false;
      }); });
    },
    reverse(rate) { return line.play({ to: 0, rate: -(rate || 1) }); },
    /** Every frame in order, drawn at its exact time however long that takes: for saving a video or pictures. */
    async frames(fps, save) { pause(); const total = Math.round(duration * fps); for (let i = 0; i <= total; i++) { seek(i / fps); await save(i, i / fps); } },
    /** Keeps to the clock of a sound or video, so picture and sound never drift apart. Gives back a function that ends it. */
    follow(media, offset) {
      const shift = offset || 0;
      let off = null;
      const on = () => { if (!off) off = onTick(() => { go(media.currentTime - shift); if (media.paused || media.ended) { off = null; return false; } return true; }); }, once = () => go(media.currentTime - shift);
      media.addEventListener('play', on); media.addEventListener('seeked', once);
      if (!media.paused) on(); else once();
      return () => { media.removeEventListener('play', on); media.removeEventListener('seeked', once); if (off) off(); };
    },
    /** Follows the scrolling past an element: 0 when it enters the window, the end when it leaves. ends: { start, end, soft, snap }. */
    scrub(element, ends) {
      const e = ends || {}, begin = e.start === undefined ? 1 : e.start, finish = e.end === undefined ? 0 : e.end, soft = e.soft === undefined ? 12 : e.soft;
      let stopped = false, live = false, settled = false;
      const where = () => { if (e.where) return e.where() * duration; const box = element.getBoundingClientRect(), tall = innerHeight, from = box.top - tall * begin, to = box.bottom - tall * finish; return clamp(from === to ? 0 : -from / (to - from), 0, 1) * duration; };
      const follow = () => {
        if (live || stopped) return;
        live = true;
        onTick((step) => {
          if (stopped) return (live = false);
          const want = where(), left = want - time;
          // The same softness on a 60 and a 144 Hz screen, and an end to it, so a still page costs nothing.
          if (!settled || calm() || !soft || Math.abs(left) < duration * 0.0005) { if (settled) go(want); else seek(want); settled = true; return (live = false); }
          go(time + left * (1 - Math.exp(-soft * (step || 0.016))));
          return true;
        });
      };
      addEventListener('scroll', follow, { passive: true }); addEventListener('resize', follow);
      follow();
      return () => { stopped = true; removeEventListener('scroll', follow); removeEventListener('resize', follow); };
    },
  };
  if (o.start !== false) seek(0);
  return line;
}

/** Splits an element's text for animating: whole letters in every script (emoji and accents too), read aloud as one text. */
function splitText(element, by) {
  const text = element.textContent, unit = by === 'letters' ? 'grapheme' : 'word', out = [];
  const pieces = typeof Intl !== 'undefined' && Intl.Segmenter ? Array.from(new Intl.Segmenter(document.documentElement.lang || undefined, { granularity: unit }).segment(text), (s) => s.segment) : unit === 'word' ? text.split(/(\s+)/) : Array.from(text);
  // Joined scripts change shape when letters stand apart, so there the words are the smallest piece.
  if (unit === 'grapheme' && /[\u0590-\u08FF\u0900-\u0DFF]/.test(text)) return splitText(element, 'words');
  const whole = document.createElement('span'), shown = document.createElement('span');
  whole.textContent = text;
  whole.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
  shown.setAttribute('aria-hidden', 'true');
  pieces.forEach((piece) => { if (/^\s+$/.test(piece)) { shown.append(piece); return; } const span = document.createElement('span'); span.textContent = piece; span.style.display = 'inline-block'; shown.append(span); out.push(span); });
  element.replaceChildren(whole, shown);
  if (by !== 'lines') return out;
  // Words that stand at one height are one line; asked again after the width changed, it splits anew.
  const lines = [];
  let top = null;
  out.forEach((word) => { const at = word.offsetTop; if (top === null || Math.abs(at - top) > 3) { lines.push([]); top = at; } lines[lines.length - 1].push(word); });
  return lines.map((words) => { const row = document.createElement('span'); row.style.cssText = 'display:block'; words[0].before(row); words.forEach((word, i) => { if (i) row.append(' '); row.append(word); }); return row; });
}

/** Things for run: each gives a function of 0 to 1. A line that draws itself. */
function drawn(path, from) { const all = path.getTotalLength(), start = from || 0; path.style.strokeDasharray = all; return (t) => { path.style.strokeDashoffset = all * (1 - start - (1 - start) * t); }; }
/** Moves an item along a drawn path; turn: true points it the way it goes. */
function along(path, item, options) {
  const o = options || {}, all = path.getTotalLength();
  return (t) => { const at = path.getPointAtLength(all * t), near = path.getPointAtLength(clamp(all * t + 0.5, 0, all)), back = path.getPointAtLength(clamp(all * t - 0.5, 0, all)); item.style.transform = 'translate(' + at.x + 'px, ' + at.y + 'px)' + (o.turn ? ' rotate(' + (Math.atan2(near.y - back.y, near.x - back.x) * 180) / Math.PI + 'deg)' : ''); };
}
/** Turns the shape of an SVG path into another one, given as the text of its d. */
function morph(path, shape, points) {
  const n = points || 120, goal = document.createElementNS('http://www.w3.org/2000/svg', 'path'), first = path.getAttribute('d');
  goal.setAttribute('d', shape);
  const take = (one) => { const all = one.getTotalLength(); return Array.from({ length: n }, (_, i) => { const p = one.getPointAtLength((all * i) / n); return [p.x, p.y]; }); }, turned = (list) => list.reduce((sum, p, i) => { const q = list[(i + 1) % n]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0);
  const a = take(path), closed = /z\s*$/i.test(first) && /z\s*$/i.test(shape);
  let b = take(goal);
  if (closed) {
    // Both run the same way round and start at matching points, or the shape would turn inside out on the way.
    if (turned(a) * turned(b) < 0) b.reverse();
    let best = Infinity, shift = 0;
    for (let s = 0; s < n; s++) { let sum = 0; for (let i = 0; i < n; i += 4) { const q = b[(i + s) % n]; sum += (a[i][0] - q[0]) ** 2 + (a[i][1] - q[1]) ** 2; } if (sum < best) { best = sum; shift = s; } }
    b = b.map((_, i) => b[(i + shift) % n]);
  }
  return (t) => path.setAttribute('d', t <= 0 ? first : t >= 1 ? shape : 'M' + a.map((p, i) => (p[0] + (b[i][0] - p[0]) * t).toFixed(2) + ' ' + (p[1] + (b[i][1] - p[1]) * t).toFixed(2)).join('L') + (closed ? 'Z' : ''));
}
const lettersOf = (text) => (typeof Intl !== 'undefined' && Intl.Segmenter ? Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), (s) => s.segment) : Array.from(text));
/** Text that is typed, or with scramble: true settles out of changing letters. Screen readers hear the whole text at once. */
function typed(element, options) {
  const o = options || {}, text = o.text || element.textContent, letters = lettersOf(text), signs = Array.from(o.signs || 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789'), show = document.createElement('span');
  const whole = document.createElement('span');
  whole.textContent = text; whole.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
  show.setAttribute('aria-hidden', 'true'); element.replaceChildren(whole, show);
  return (t) => { const n = Math.round(letters.length * t), next = chance(1 + Math.floor(t * 30)); show.textContent = letters.slice(0, n).join('') + (o.scramble ? letters.slice(n).map((c) => (/\s/.test(c) ? c : signs[Math.floor(next() * signs.length)])).join('') : ''); };
}

/** Changes a layout and lets everything glide to its new place: flip('.card', () => list.prepend(card)). What is new fades in. */
function flip(target, change, options) {
  const o = options || {}, was = new Map(listOf(target).map((item) => [item, item.getBoundingClientRect()]));
  const after = () => {
    const items = listOf(target), lines = [];
    if (calm()) return Promise.resolve();
    items.forEach((item) => {
      const now = item.getBoundingClientRect(), old = was.get(item);
      if (!old || !old.width) { lines.push({ target: item, from: { opacity: 0, scale: 0.9 }, to: { opacity: 1, scale: 1 } }); return; }
      const dx = old.left - now.left, dy = old.top - now.top, w = now.width ? old.width / now.width : 1, h = now.height ? old.height / now.height : 1;
      if (Math.abs(dx) + Math.abs(dy) + Math.abs(w - 1) + Math.abs(h - 1) < 0.5) return;
      item.style.transformOrigin = '0 0';
      lines.push({ target: item, from: { x: dx, y: dy, scaleX: w, scaleY: h }, to: { x: 0, y: 0, scaleX: 1, scaleY: 1 } });
    });
    return timeline(lines.map((line) => Object.assign(line, { for: o.for || 0.45, ease: o.ease || 'out' }))).play(0).then(() => items.forEach((item) => { item.style.transform = ''; item.style.transformOrigin = ''; item.style.opacity = ''; }));
  };
  const made = change();
  return made && made.then ? made.then(after) : after();
}

/** Calls enter(items) with everything that came into view together, and leave(items). options: { once, margin, share }. */
function onView(target, enter, options) {
  const o = options || {}, watch = new IntersectionObserver((list) => {
    const came = list.filter((one) => one.isIntersecting).map((one) => one.target), went = list.filter((one) => !one.isIntersecting).map((one) => one.target);
    if (came.length) { enter(came); if (o.once !== false) came.forEach((item) => watch.unobserve(item)); }
    if (went.length && o.leave) o.leave(went);
  }, { rootMargin: o.margin || '0px 0px -10% 0px', threshold: o.share || 0 });
  listOf(target).forEach((item) => watch.observe(item));
  return () => watch.disconnect();
}

/**
 * Holds a section in the window while the page scrolls on, and moves a timeline meanwhile. options: { line, screens: how
 * many windows of scrolling it lasts, track: a wide row that moves sideways, snap: points from 0 to 1, onProgress, soft }.
 * The browser itself holds the section, so nothing jumps and the scroll bar stays right. Gives a function that undoes it.
 */
function pin(section, options) {
  const o = options || {}, box = document.createElement('div'), style = section.getAttribute('style');
  section.before(box); box.append(section);
  section.style.position = 'sticky'; section.style.top = '0';
  const over = () => (o.track ? Math.max(0, o.track.scrollWidth - section.clientWidth) : 0), size = () => { box.style.height = calm() && !o.track ? '' : section.offsetHeight + (o.track && !o.screens ? over() : (o.screens || 1) * innerHeight) + 'px'; };
  const where = () => { const room = box.offsetHeight - section.offsetHeight; return room > 0 ? clamp(-box.getBoundingClientRect().top / room, 0, 1) : 0; };
  const line = o.line || timeline([{ for: 1, ease: 'linear', run() {} }]), wide = o.track && timeline([{ for: 1, ease: 'linear', run: (t) => { o.track.style.transform = 'translateX(' + -over() * t + 'px)'; } }]);
  let rest = 0;
  const settle = () => { const now = where(), room = box.offsetHeight - section.offsetHeight; if (now > 0 && now < 1) { const to = snapTo(now, o.snap); if (Math.abs(to - now) > 0.002) scrollTo({ top: scrollY + (to - now) * room, behavior: calm() ? 'auto' : 'smooth' }); } };
  const moved = () => { if (o.onProgress) o.onProgress(where()); if (o.snap) { clearTimeout(rest); rest = setTimeout(settle, 140); } };
  size();
  const seen = typeof ResizeObserver === 'function' ? new ResizeObserver(size) : null;
  if (seen) seen.observe(section);
  addEventListener('resize', size); addEventListener('scroll', moved, { passive: true });
  const stops = [line, wide].filter(Boolean).map((one) => one.scrub(box, { where, soft: o.soft }));
  return () => { stops.forEach((end) => end()); clearTimeout(rest); if (seen) seen.disconnect(); removeEventListener('resize', size); removeEventListener('scroll', moved); if (o.track) o.track.style.transform = ''; box.before(section); box.remove(); if (style === null) section.removeAttribute('style'); else section.setAttribute('style', style); };
}

/** Different motion for different screens: media({ '(min-width: 800px)': () => { ...; return undo; } }). Each is undone when it no longer fits. */
function media(cases) {
  const live = Object.keys(cases).map((query) => { const list = matchMedia(query); let undo = null; const look = () => { if (list.matches && !undo) undo = cases[query]() || (() => {}); else if (!list.matches && undo) { undo(); undo = null; } }; list.addEventListener('change', look); look(); return () => { list.removeEventListener('change', look); if (undo) undo(); }; });
  return () => live.forEach((end) => end());
}

/** Follows a changing value softly, for a pointer or a camera: const to = follower((v) => { ... }, 0); to(120). The same on every screen speed. */
function follower(show, start, soft) {
  let now = start || 0, goal = now, live = false;
  return (value, jump) => {
    goal = value;
    if (jump || calm()) { now = goal; show(now); return; }
    if (live) return;
    live = true;
    onTick((step) => { now += (goal - now) * (1 - Math.exp(-(soft || 10) * (step || 0.016))); if (Math.abs(goal - now) < 0.001 * Math.max(1, Math.abs(goal))) { now = goal; live = false; } show(now); return live; });
  };
}

/**
 * Makes an element draggable with mouse, finger, pen and arrow keys. options: { axis: 'x' | 'y', bounds: { left, right, top,
 * bottom } or an element, snap: step or points or (x, y) => [x, y], inertia: false, onMove, onEnd, step }.
 * A drag never counts as a click. Gives { x, y, moveTo, dispose }.
 */
function drag(element, options) {
  const o = options || {}, first = element.style.transform;
  let x = 0, y = 0, from = null, moved = 0, vx = 0, vy = 0, glide = null;
  const limits = () => { if (!o.bounds) return null; if (!o.bounds.getBoundingClientRect) return o.bounds; const a = o.bounds.getBoundingClientRect(), b = element.getBoundingClientRect(); return { left: x + a.left - b.left, right: x + a.right - b.right, top: y + a.top - b.top, bottom: y + a.bottom - b.bottom }; };
  const put = (a, b, box) => { const low = (v) => (v === undefined ? -Infinity : v), high = (v) => (v === undefined ? Infinity : v); if (o.axis !== 'y') x = box ? clamp(a, low(box.left), high(box.right)) : a; if (o.axis !== 'x') y = box ? clamp(b, low(box.top), high(box.bottom)) : b; element.style.transform = 'translate(' + x + 'px, ' + y + 'px) ' + first; if (o.onMove) o.onMove(x, y); };
  const rest = (a, b) => { if (typeof o.snap === 'function') return o.snap(a, b); return o.snap ? [snapTo(a, o.snap), snapTo(b, o.snap)] : [a, b]; };
  const stop = () => { if (glide) glide(); glide = null; };
  const to = (goalX, goalY, done) => { stop(); const box = limits(), a = box && box.left !== undefined ? clamp(goalX, box.left, box.right === undefined ? Infinity : box.right) : goalX, b = box && box.top !== undefined ? clamp(goalY, box.top, box.bottom === undefined ? Infinity : box.bottom) : goalY; if (calm()) { put(a, b, box); if (done) done(); return; } glide = onTick((step) => { const k = 1 - Math.exp(-9 * (step || 0.016)); put(x + (a - x) * k, y + (b - y) * k, box); if (Math.hypot(a - x, b - y) > 0.4 && (x !== goneX || y !== goneY)) { goneX = x; goneY = y; return true; } put(a, b, box); glide = null; if (done) done(); return false; }); };
  let goneX = NaN, goneY = NaN, box = null;
  const down = (event) => { if (event.button > 0 || (event.target.closest && event.target.closest('input, textarea, select, [contenteditable]'))) return; stop(); from = { x: event.clientX - x, y: event.clientY - y, at: event.timeStamp }; moved = vx = vy = 0; box = limits(); element.setPointerCapture(event.pointerId); };
  const move = (event) => { if (!from) return; const ms = Math.max(1, event.timeStamp - from.at), a = event.clientX - from.x, b = event.clientY - from.y; vx = 0.7 * ((a - x) / ms) + 0.3 * vx; vy = 0.7 * ((b - y) / ms) + 0.3 * vy; from.at = event.timeStamp; moved += Math.abs(a - x) + Math.abs(b - y); put(a, b, box); };
  const up = (event) => { if (!from) return; if (event.type === 'pointerup' && Math.hypot(event.clientX - from.x - x, event.clientY - from.y - y) > 1) move(event); const still = event.timeStamp - from.at > 80; from = null; const far = o.inertia === false || still ? 0 : 160, goal = rest(x + clamp(vx, -4, 4) * far, y + clamp(vy, -4, 4) * far); to(goal[0], goal[1], () => { if (o.onEnd) o.onEnd(x, y); }); };
  const click = (event) => { if (moved > 4) { event.preventDefault(); event.stopPropagation(); moved = 0; } };
  const key = (event) => { const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.key]; if (!way || event.target !== element) return; event.preventDefault(); stop(); const by = (typeof o.snap === 'number' && o.snap) || o.step || (event.shiftKey ? 50 : 10); put(x + way[0] * by, y + way[1] * by, limits()); if (o.onEnd) o.onEnd(x, y); };
  // Links and pictures would start the browser's own dragging instead.
  const own = (event) => event.preventDefault(), events = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up, keydown: key, dragstart: own };
  Object.keys(events).forEach((name) => element.addEventListener(name, events[name]));
  element.addEventListener('click', click, true);
  element.style.touchAction = o.axis === 'x' ? 'pan-y' : o.axis === 'y' ? 'pan-x' : 'none'; element.style.userSelect = 'none';
  if (element.tabIndex < 0) element.tabIndex = 0;
  return { get x() { return x; }, get y() { return y; }, moveTo: (a, b) => to(a, b), dispose() { stop(); Object.keys(events).forEach((name) => element.removeEventListener(name, events[name])); element.removeEventListener('click', click, true); element.style.transform = first; } };
}

/**
 * Sparks, confetti, snow or dust as a move of a timeline: timeline([burst(canvas, { x, y, many: 120, for: 2, speed: [200, 700], angle: -90, spread: 70, gravity: 900, colours, size: [4, 9], shape: 'round', 'paper' or 'square', seed: 1 })]).
 * The picture depends on the second alone, so it can be scrubbed, played backwards and saved. over: seconds in which the pieces start (0 is all at once, like a bang). x and y in pixels of the page's own size, or area: [x, y, width, height] to start anywhere inside.
 * clear: false draws over what is there, for a second burst on the same canvas. Draws nothing for people who asked for less motion.
 */
function burst(canvas, options) {
  const o = options || {}, next = chance(o.seed || 1), pick = (range, usual) => { const r = range === undefined ? usual : typeof range === 'number' ? [range, range] : range; return r[0] + (r[1] - r[0]) * next(); }, all = o.for || 2, over = o.over || 0, colours = o.colours || ['#ff5a5f', '#ffb400', '#00a699', '#7b61ff'], pull = o.gravity === undefined ? 900 : o.gravity, drag = o.drag === undefined ? 1.2 : o.drag;
  const pieces = Array.from({ length: Math.min(o.many || 120, 5000) }, () => { const way = ((o.angle === undefined ? -90 : o.angle) + (next() - 0.5) * 2 * (o.spread === undefined ? 180 : o.spread)) * (Math.PI / 180), speed = pick(o.speed, [200, 700]), born = next() * over, area = o.area; return { born, live: pick(o.life, [Math.max(0.1, all - over) * 0.6, Math.max(0.1, all - over)]), vx: Math.cos(way) * speed, vy: Math.sin(way) * speed, x: area ? area[0] + next() * area[2] : null, y: area ? area[1] + next() * area[3] : null, size: pick(o.size, [4, 9]), turn: next() * 6.28, spin: (next() - 0.5) * 14, tip: next() * 6.28, colour: colours[Math.floor(next() * colours.length)] }; });
  /** Where every piece is at one second: also useful for drawing in another way. */
  const at = (second) => pieces.flatMap((p) => { const t = second - p.born; if (t < 0 || t >= p.live) return []; const slow = drag ? (1 - Math.exp(-drag * t)) / drag : t, fall = drag ? (pull / drag) * (t - slow) : (pull * t * t) / 2, left = 1 - t / p.live; return [{ dx: p.vx * slow, dy: p.vy * slow + fall, x: p.x, y: p.y, size: p.size, turn: p.turn + p.spin * t, tip: Math.cos(p.tip + p.spin * t), colour: p.colour, opacity: Math.min(1, left * 3) }]; });
  return { at: o.at, for: all, ease: 'linear', pieces: at, run(t) {
    const c = canvas.getContext('2d'), ratio = Math.min(2, globalThis.devicePixelRatio || 1), w = canvas.clientWidth || canvas.width, h = canvas.clientHeight || canvas.height;
    if (canvas.clientWidth && (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio))) { canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio); }
    const k = canvas.width / w;
    c.setTransform(1, 0, 0, 1, 0, 0); if (o.clear !== false) c.clearRect(0, 0, canvas.width, canvas.height);
    if (t <= 0 || t >= 1 || calm()) return;
    at(t * all).forEach((p) => { const x = (p.x === null ? (o.x === undefined ? w / 2 : o.x) : p.x) + p.dx, y = (p.y === null ? (o.y === undefined ? h / 2 : o.y) : p.y) + p.dy; c.globalAlpha = p.opacity; c.fillStyle = p.colour; c.setTransform(k, 0, 0, k, x * k, y * k); if (o.shape === 'round') { c.beginPath(); c.arc(0, 0, p.size / 2, 0, 6.2832); c.fill(); return; } c.rotate(p.turn); if (o.shape !== 'square') c.scale(1, p.tip); c.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66); });
    c.globalAlpha = 1; c.setTransform(1, 0, 0, 1, 0, 0);
  } };
}

/**
 * Tells what fingers, a pen or the mouse do on an element: gestures(element, { onSwipe(way), onPinch({ scale, turn, x, y, done }), onHold(x, y), onDouble(x, y) }). way is left, right, up or down. Give every
 * gesture a button too, since not everybody can make it. Only what is asked for is taken from the page: scrolling goes on in the directions without a swipe. Gives a function that ends it.
 */
function gestures(element, options) {
  const o = options || {}, on = new Map(), axis = o.axis || 'x', before = element.style.touchAction;
  let start = null, two = null, held = 0, last = null, quiet = false;
  const ends = () => { clearTimeout(held); held = 0; }, spot = (event) => { const box = element.getBoundingClientRect(); return [event.clientX - box.left, event.clientY - box.top]; };
  const pair = () => { const [a, b] = Array.from(on.values()); return { far: Math.hypot(b.x - a.x, b.y - a.y) || 1, turn: Math.atan2(b.y - a.y, b.x - a.x), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  const pinch = (done) => { if (!two || !o.onPinch) return; let turn = two.now.turn - two.first.turn; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); const box = element.getBoundingClientRect(); o.onPinch({ scale: two.now.far / two.first.far, turn: (turn * 180) / Math.PI, x: two.now.x - box.left, y: two.now.y - box.top, done }); };
  const down = (event) => {
    if (event.button > 0) return;
    on.set(event.pointerId, { x: event.clientX, y: event.clientY }); quiet = false;
    if (on.size === 2) { ends(); start = null; const now = pair(); two = { first: now, now }; return; }
    if (on.size > 2) return;
    start = { x: event.clientX, y: event.clientY, at: event.timeStamp };
    if (o.onHold) { const [x, y] = spot(event); held = setTimeout(() => { held = 0; start = null; quiet = true; o.onHold(x, y); }, o.hold || 500); }
  };
  const move = (event) => { const was = on.get(event.pointerId); if (!was) return; was.x = event.clientX; was.y = event.clientY; if (two && on.size === 2) { two.now = pair(); pinch(false); } else if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 10) ends(); };
  const up = (event) => {
    if (!on.has(event.pointerId)) return;
    ends();
    if (two) { if (on.size === 2) { pinch(true); quiet = true; } on.delete(event.pointerId); if (!on.size) two = null; start = null; return; }
    on.delete(event.pointerId);
    if (!start || event.type !== 'pointerup') { start = null; return; }
    const dx = event.clientX - start.x, dy = event.clientY - start.y, ms = Math.max(1, event.timeStamp - start.at), side = Math.abs(dx) > Math.abs(dy), far = side ? Math.abs(dx) : Math.abs(dy); start = null;
    // A short quick flick counts as much as a long slow pull.
    if (far > 10) { last = null; if (o.onSwipe && far > Math.abs(side ? dy : dx) * 1.5 && (axis === 'both' || (axis === 'x') === side) && (far / ms > 0.35 || far > Math.min(160, element.clientWidth / 3))) { quiet = true; o.onSwipe(side ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'up' : 'down'); } return; }
    if (last && event.timeStamp - last.at < 320 && Math.hypot(event.clientX - last.x, event.clientY - last.y) < 24) { last = null; if (o.onDouble) o.onDouble(...spot(event)); } else last = { at: event.timeStamp, x: event.clientX, y: event.clientY };
  };
  // The click that follows a gesture is not meant for what lies below.
  const click = (event) => { if (quiet) { quiet = false; event.preventDefault(); event.stopPropagation(); } }, menu = (event) => { if (o.onHold && event.pointerType !== 'mouse') event.preventDefault(); };
  const events = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up, pointerleave: up, contextmenu: menu };
  Object.keys(events).forEach((name) => element.addEventListener(name, events[name])); element.addEventListener('click', click, true);
  element.style.touchAction = (o.onSwipe && axis === 'both') || o.onSwipe && axis === 'y' && o.onPinch ? 'none' : !o.onSwipe ? (o.onPinch ? 'pan-x pan-y' : before) : axis === 'x' ? 'pan-y' : 'pan-x';
  return () => { ends(); Object.keys(events).forEach((name) => element.removeEventListener(name, events[name])); element.removeEventListener('click', click, true); element.style.touchAction = before; };
}

/**
 * Softens the mouse wheel, only where someone asked for it. Touch, keys, the scroll bar, zooming, inner scroll areas and
 * form fields stay the browser's own; so does everything for a person who asked for less motion.
 * options: { soft: 10, snap: selector }. Gives { to(target, offset), stop, start, dispose }.
 */
function smoothScroll(options) {
  const o = options || {}, soft = o.soft || 10, page = document.scrollingElement || document.documentElement;
  let goal = scrollY, live = null, still = false, mine = -1, rest = 0;
  const most = () => page.scrollHeight - innerHeight, end = () => { if (live) live(); live = null; mine = -1; };
  const run = (then) => { if (live) return; let at = scrollY; live = onTick((step) => {
    // Someone took the scroll bar or pressed a key: theirs wins.
    if (mine >= 0 && Math.abs(scrollY - mine) > 2) { goal = scrollY; end(); return false; }
    at += (goal - at) * (1 - Math.exp(-soft * (step || 0.016)));
    if (Math.abs(goal - at) < 0.5) at = goal;
    scrollTo({ top: at, behavior: 'instant' }); mine = scrollY;
    if (at !== goal) return true;
    live = null; mine = -1; if (then) then(); return false;
  }); };
  const inner = (event) => { for (let el = event.target; el && el !== document.body && el.nodeType === 1; el = el.parentElement) { if (el.hasAttribute('data-own-scroll') || /^(?:TEXTAREA|SELECT)$/.test(el.tagName)) return true; if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) { const room = event.deltaY < 0 ? el.scrollTop : el.scrollHeight - el.clientHeight - el.scrollTop; if (room > 1) return true; } } return false; };
  const settle = () => { if (!o.snap || live) return; const marks = Array.from(document.querySelectorAll(o.snap), (el) => clamp(el.getBoundingClientRect().top + scrollY, 0, most())); if (!marks.length) return; const near = snapTo(scrollY, marks); if (Math.abs(near - scrollY) > 1 && Math.abs(near - scrollY) < innerHeight / 2) { goal = near; run(); } };
  const wheel = (event) => {
    if (still) { event.preventDefault(); return; }
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY) || calm() || inner(event)) return;
    event.preventDefault();
    if (!live) goal = scrollY;
    goal = clamp(goal + event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1), 0, most());
    run(); clearTimeout(rest); rest = setTimeout(settle, 260);
  };
  const to = (target, offset) => { const el = typeof target === 'string' ? document.querySelector(target) : target, top = typeof target === 'number' ? target : el ? el.getBoundingClientRect().top + scrollY : scrollY; goal = clamp(top + (offset || 0), 0, most()); if (calm()) { scrollTo({ top: goal, behavior: 'instant' }); return Promise.resolve(); } end(); return new Promise((done) => run(done)); };
  const link = (event) => { const a = event.target.closest && event.target.closest('a[href^="#"]'), id = a && decodeURIComponent(a.getAttribute('href').slice(1)), el = id && document.getElementById(id); if (!el || event.defaultPrevented || event.ctrlKey || event.metaKey) return; event.preventDefault(); history.pushState(null, '', '#' + id); to(el, -(parseFloat(getComputedStyle(el).scrollMarginTop) || 0)).then(() => { if (el.tabIndex < 0) el.tabIndex = -1; el.focus({ preventScroll: true }); }); };
  addEventListener('wheel', wheel, { passive: false }); document.addEventListener('click', link);
  return { to, stop() { still = true; end(); }, start() { still = false; goal = scrollY; }, dispose() { end(); clearTimeout(rest); removeEventListener('wheel', wheel); document.removeEventListener('click', link); } };
}

/**
 * A list that goes on: endless(list, async (page) => items, { pageSize }) adds the next items before the end is reached and stops when a page is empty or short. render: (item) => element.
 * Gives { dispose, load }. A failed load can be tried again by scrolling, and the reason is told to onError.
 */
function endless(element, load, options) {
  const o = options || {}, mark = document.createElement('div'); mark.setAttribute('aria-hidden', 'true'); mark.style.height = '1px'; element.appendChild(mark);
  let page = 0, busy = false, done = false, gone = false;
  const next = async () => {
    if (busy || done || gone) return;
    busy = true; element.setAttribute('aria-busy', 'true');
    try {
      const items = await load(page);
      if (gone) return;
      (items || []).forEach((item) => element.insertBefore(o.render ? o.render(item) : item, mark));
      page += 1; done = !items || !items.length || (o.pageSize !== undefined && items.length < o.pageSize);
    } catch (error) { if (o.onError) o.onError(error); busy = false; element.removeAttribute('aria-busy'); return; }
    busy = false; element.removeAttribute('aria-busy');
    if (done) { mark.remove(); watcher.disconnect(); } else { watcher.unobserve(mark); watcher.observe(mark); }
  };
  const watcher = new IntersectionObserver((seen) => { if (seen.some((one) => one.isIntersecting)) next(); }, { rootMargin: o.ahead || '600px' });
  watcher.observe(mark);
  return { load: next, dispose() { gone = true; watcher.disconnect(); mark.remove(); } };
}
/** A page or strip that goes round without an end: its content stands twice and the scroll jumps back by one length unseen. The copy is hidden from readers and keyboard. */
function loopScroll(element, options) {
  const across = options && options.across, size = () => (across ? element.scrollWidth : element.scrollHeight) / 2, copy = document.createElement('div');
  copy.style.display = 'contents'; copy.setAttribute('aria-hidden', 'true'); copy.inert = true;
  Array.from(element.children).forEach((child) => copy.appendChild(child.cloneNode(true)));
  copy.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
  element.appendChild(copy);
  const moved = () => { const at = across ? element.scrollLeft : element.scrollTop, long = size(); if (long > 0 && (at >= long || at < 0)) { if (across) element.scrollLeft = at - long; else element.scrollTop = at - long; } else if (at === 0) { if (across) element.scrollLeft = long; else element.scrollTop = long; } };
  element.addEventListener('scroll', moved, { passive: true });
  return { dispose() { element.removeEventListener('scroll', moved); copy.remove(); } };
}
`;

export const XROGA_MOTION = { body: MOTION, names: ['timeline', 'onTick', 'splitText', 'drawn', 'along', 'morph', 'typed', 'flip', 'onView', 'pin', 'media', 'follower', 'drag', 'gestures', 'burst', 'smoothScroll', 'endless', 'loopScroll', 'wiggle', 'chance', 'mapRange', 'clamp', 'wrap', 'snapTo', 'mix', 'easing'], global: 'xrogaMotion' } as const;
