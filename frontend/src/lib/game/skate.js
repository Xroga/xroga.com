/*
 * A downhill skateboarding trick run on a steep sunny city street with a winding brick stretch: Victorian and modern
 * houses, flower beds, parked cars, rails, ledges, ramps, cones, neighbours, a skyline, a bay and a bridge; a jointed
 * skater who pushes, crouches, ollies, flips, spins, grinds, grabs and falls; combos, special meter, sound and restart.
 * All original art made in code. three.js is handed in.
 *
 * const run = skateRun(THREE, { renderer, scene, camera, seed: 7, hour: 15 });
 * each frame: run.update(dt); run.render();   run.restart(); run.dispose();
 */
import { outdoorLight } from './atmosphere.js';
import { carFleet } from './garage.js';
import { PEOPLE_DRESSED, peoplePoser, peopleTake, peopleTint } from './humans.js';

const SKATE_LONG = 620, SKATE_PERIOD = 46, SKATE_FRONT = 15.5, SKATE_DECK = 0.11, SKATE_FALL = 11;
const skateClamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const skateMix = (a, b, k) => a + (b - a) * k;
const skateEase = (a, b, t) => { const k = skateClamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
function skateRandom(seed = 1) {
  let n = (Math.floor(Math.abs(seed) * 977) % 2147483646) + 1;
  return () => { n = (n * 48271) % 2147483647; return (n - 1) / 2147483646; };
}

/* ---------------------------------------------------------------- the course: numbers only */

/** How steep the street is at s metres from the top (rise over run). */
function skateGrade(s) { return 0.02 + 0.14 * skateEase(12, 40, s) * (1 - skateEase(SKATE_LONG - 50, SKATE_LONG + 6, s)) - 0.02 * skateEase(SKATE_LONG, SKATE_LONG + 20, s); }

/** Where the middle of the road is across the street, and how wide half of it is. */
function skateCentre(s) { const a = 5 * skateEase(105, 145, s) * (1 - skateEase(355, 395, s)); return a * Math.sin(((s - 105) / SKATE_PERIOD) * Math.PI * 2); }
function skateHalf(s) { return 6.4 - 2.2 * skateEase(85, 112, s) * (1 - skateEase(388, 415, s)); }

/** Height of the street: skateHeights()(s). */
function skateHeights() {
  const from = -120, table = [0];
  for (let i = 1; i <= SKATE_LONG + 420; i += 1) table.push(table[i - 1] - skateGrade(from + i - 0.5));
  const zero = table[-from];
  return (s) => { const at = skateClamp(s - from, 0, table.length - 1.001), i = Math.floor(at); return skateMix(table[i], table[i + 1], at - i) - zero; };
}

/** Everything on the street, the same for the same seed. u is metres right of the road middle. */
function skateCourse(seed = 1) {
  const next = skateRandom(seed), things = [];
  const add = (kind, s, u, long = 1, more) => things.push({ kind, s, u, long, ...more });
  add('ramp', 34, 0, 2.4); add('rail', 48, -0.2, 11); add('cone', 66, -1.4); add('cone', 68, -0.6);
  let s = 76, turn = 0;
  const order = ['ledge', 'ramp', 'rail', 'cone', 'rail', 'ledge', 'ramp'];
  while (s < SKATE_LONG - 42) {
    const winding = s > 100 && s < 398, what = order[(turn + Math.floor(next() * 2)) % order.length], side = next() < 0.5 ? -1 : 1, half = skateHalf(s);
    turn += 1;
    if (what === 'rail') add('rail', s, side * (0.3 + next() * 1.3), 8 + next() * 5);
    else if (what === 'ledge') add('ledge', s, side * (half - 1.4), 7 + next() * 4);
    else if (what === 'ramp') { add('ramp', s, side * next() * 1.6, 2.4); if (next() < 0.5) add('rail', s + 7, side * next() * 1.2, 9); }
    else for (let i = 0; i < 3; i += 1) add('cone', s + i * 1.7, side * (2.2 - i * 0.7));
    if (!winding && s < SKATE_LONG - 60) { add('car', s + next() * 9, -side * (half - 1.05), 4.4, { tone: Math.floor(next() * 7) }); if (next() < 0.6) add('car', s + 12 + next() * 5, side * (half - 1.05), 4.4, { tone: Math.floor(next() * 7) }); }
    s += winding ? 19 + next() * 6 : 24 + next() * 7;
  }
  add('car', 18, -5.35, 4.4, { tone: 1 }); add('car', 25, 5.35, 4.4, { tone: 3 }); add('car', 44, 5.35, 4.4, { tone: 5 });
  // A parked car never shares its patch with something to skate.
  const kept = things.filter((c) => c.kind !== 'car' || !things.some((o) => o !== c && o.kind !== 'car' && o.s < c.s + 4.6 && o.s + o.long > c.s - 4 && Math.abs(o.u - c.u) < 2.1));
  for (let i = 0; i < 22; i += 1) { const at = 16 + (i * (SKATE_LONG - 30)) / 22 + next() * 9, side = i % 2 ? 1 : -1; kept.push({ kind: 'person', s: at, u: side * (skateHalf(at) + 0.9 + next() * 0.5), long: 0.5, tone: i }); }
  kept.sort((a, b) => a.s - b.s);
  return { seed, long: SKATE_LONG, things: kept, height: skateHeights() };
}

/* ---------------------------------------------------------------- the rules: numbers only */

const SKATE_FLIPS = {
  kickflip: { label: 'Kickflip', long: 0.46, points: 300, roll: 1, spin: 0 },
  treflip: { label: '360 Flip', long: 0.6, points: 650, roll: 1, spin: 1 },
  heelflip: { label: 'Heelflip', long: 0.46, points: 320, roll: -1, spin: 0 },
  shove: { label: 'Pop Shove-it', long: 0.4, points: 250, roll: 0, spin: 0.5 },
  special: { label: 'Sunbreaker Backflip', long: 0.82, points: 3000, roll: 2, spin: 1 },
};
const SKATE_HEIGHTS = { rail: 0.46, ledge: 0.42, ramp: 0.62 };

/** A fresh run. */
function skateNew() {
  return { s: 2, u: 0, v: 3.5, h: 0, vy: 0, yaw: 0, air: false, airTime: 0, spin: 0, flip: null, grab: null, grabTime: 0, grind: null, crouch: 0, held: false, push: 0, pushing: false, brake: 0, bail: 0, safe: 0, switched: false, ramp: null,
    combo: [], comboTime: 0, score: 0, best: 0, special: 0, time: 0, finished: false, hit: {}, was: {} };
}

/** Points waiting in the combo, and the multiplier: { points, times }. */
function skateCombo(state) {
  const seen = {}; let points = 0;
  for (const trick of state.combo) { seen[trick.name] = (seen[trick.name] || 0) + 1; points += trick.points * 0.7 ** (seen[trick.name] - 1); }
  return { points: Math.round(points), times: Math.min(12, state.combo.length) };
}

function skateAward(state, name, points, events) {
  state.combo.push({ name, points: Math.round(points) }); state.comboTime = 1.4; state.special = Math.min(1, state.special + points / 4500);
  events.push({ type: 'trick', name, points: Math.round(points) });
}

function skateBank(state, events) {
  if (!state.combo.length) return;
  const { points, times } = skateCombo(state), total = points * times;
  state.score += total; state.best = Math.max(state.best, total); state.combo = []; state.comboTime = 0;
  events.push({ type: 'bank', total, times });
}

function skateFall(state, why, events) {
  if (state.bail > 0) return;
  state.bail = 2.3; state.air = false; state.grind = null; state.flip = null; state.grab = null; state.combo = []; state.comboTime = 0; state.special *= 0.5; state.spin = 0; state.ramp = null; state.crouch = 0;
  events.push({ type: 'bail', why });
}

function skateTake(state, up, events) {
  state.air = true; state.vy = up; state.airTime = 0; state.spin = 0; state.flip = null; state.grab = null; state.grabTime = 0; state.ramp = null;
  events.push({ type: 'pop' });
}

function skateLand(state, events) {
  const off = state.spin - Math.round(state.spin / Math.PI) * Math.PI, turns = Math.abs(Math.round(state.spin / Math.PI));
  if (state.flip && state.flip.t < SKATE_FLIPS[state.flip.kind].long * 0.82) return skateFall(state, 'Landed mid flip', events);
  if (Math.abs(off) > 0.75) return skateFall(state, 'Landed sideways', events);
  if (state.flip) skateAward(state, SKATE_FLIPS[state.flip.kind].label, SKATE_FLIPS[state.flip.kind].points, events);
  if (state.grab && state.grabTime > 0.12) skateAward(state, state.grab, 250 + state.grabTime * 500, events);
  if (turns) skateAward(state, `${state.spin > 0 ? 'Backside' : 'Frontside'} ${turns * 180}`, turns * turns * 180 + 120, events);
  if (!state.flip && !state.grab && !turns && state.airTime > 0.3) skateAward(state, 'Ollie', 60 + state.airTime * 80, events);
  if (turns % 2) state.switched = !state.switched;
  state.air = false; state.h = 0; state.vy = 0; state.spin = 0; state.flip = null; state.grab = null; state.comboTime = Math.min(state.comboTime, 1.1);
  events.push({ type: 'land', hard: state.airTime });
  return null;
}

/**
 * One moment of the run. input: { left, right, up, down, jump, flip, heel, grab, special }. Changes state and returns
 * what happened as [{ type: 'pop' | 'land' | 'trick' | 'bank' | 'bail' | 'grind' | 'cone' | 'finish', ... }].
 */
function skateStep(state, input = {}, dt = 1 / 60, course = skateCourse()) {
  const events = [], tapped = (name) => input[name] && !state.was[name], step = Math.max(0, Math.min(0.05, dt));
  const lean = (input.right ? 1 : 0) - (input.left ? 1 : 0), before = state.s;
  if (!state.finished) state.time += step;
  state.safe = Math.max(0, state.safe - step);
  if (state.bail > 0) {
    state.bail -= step; state.v *= Math.exp(-step * 2.4); state.h = Math.max(0, state.h - step * 4); state.s += state.v * step;
    if (state.bail <= 0) { state.bail = 0; state.h = 0; state.v = 4.5; state.yaw = 0; state.safe = 2; state.u = skateClamp(state.u * 0.4, -2, 2); }
  } else if (state.grind) {
    const rail = state.grind.thing, grind = state.grind;
    grind.t += step; grind.points += step * 260;
    grind.lean += (grind.lean * 2.1 + Math.sin(grind.t * 3.7 + rail.s) * 0.9 + lean * 3.4) * step;
    state.v = Math.max(5, state.v + (9.8 * skateGrade(state.s) - 1.1) * step);
    state.s += state.v * step; state.u = skateMix(state.u, rail.u, 1 - Math.exp(-step * 18)); state.yaw = 0; state.h = SKATE_HEIGHTS[rail.kind];
    const leave = (up) => { state.grind = null; skateAward(state, grind.name, grind.points, events); skateTake(state, up, events); };
    if (Math.abs(grind.lean) > 1) skateFall(state, 'Lost balance', events);
    else if (state.held && !input.jump) leave(3.8);
    else if (state.s > rail.s + rail.long) leave(1.6);
  } else {
    if (!state.finished) state.yaw = state.air ? state.yaw : skateClamp(state.yaw + lean * 2.3 * step, -0.62, 0.62);
    if (!lean && !state.air) state.yaw *= Math.exp(-step * 3.2);
    state.pushing = Boolean(input.up) && !state.air && state.v < 12.5 && !input.jump && !state.finished;
    state.push = state.pushing ? state.push + step : 0;
    state.brake = skateMix(state.brake, (input.down || state.finished) && !state.air ? 1 : 0, 1 - Math.exp(-step * 10));
    let gain = 9.8 * skateGrade(state.s) - 0.0042 * state.v * state.v - (state.air ? 0 : 0.22);
    if (state.pushing) gain += 3.2;
    if (!state.air) gain -= state.brake * 6.5 + Math.abs(state.yaw) * 1.3;
    state.v = skateClamp(state.v + gain * step, state.finished ? 0 : 1.2, 24);
    state.s += Math.cos(state.yaw) * state.v * step; state.u += Math.sin(state.yaw) * state.v * step;
    if (state.air) {
      state.airTime += step; state.vy -= SKATE_FALL * step; state.h += state.vy * step;
      state.spin += lean * 6.6 * step;
      // Letting go of the turn settles the board back under the feet when it is nearly there.
      if (!lean) { const near = Math.round(state.spin / Math.PI) * Math.PI; if (Math.abs(near - state.spin) < 1) state.spin = skateMix(state.spin, near, 1 - Math.exp(-step * 9)); }
      if (state.flip) state.flip.t += step;
      if (!state.flip || state.flip.t > SKATE_FLIPS[state.flip.kind].long) {
        if (state.flip && (tapped('flip') || tapped('heel') || tapped('special'))) { skateAward(state, SKATE_FLIPS[state.flip.kind].label, SKATE_FLIPS[state.flip.kind].points, events); state.flip = null; }
        if (!state.flip) {
          if (tapped('special') && state.special >= 1) { state.flip = { kind: 'special', t: 0 }; state.special = 0; state.vy = Math.max(state.vy, 4.4); }
          else if (tapped('flip')) state.flip = { kind: input.down ? 'treflip' : 'kickflip', t: 0 };
          else if (tapped('heel')) state.flip = { kind: input.down ? 'shove' : 'heelflip', t: 0 };
        }
      }
      if (input.grab && (!state.flip || state.flip.t >= SKATE_FLIPS[state.flip.kind].long)) { if (!state.grab) state.grab = input.up ? 'Nose Grab' : input.down ? 'Tail Grab' : 'Indy Grab'; state.grabTime += step; }
      else if (state.grab) { if (state.grabTime > 0.12) skateAward(state, state.grab, 250 + state.grabTime * 500, events); state.grab = null; state.grabTime = 0; }
    } else {
      state.crouch = skateClamp(state.crouch + (input.jump ? step * 4 : -step * 5), 0, 1);
      if (state.held && !input.jump && !state.finished) skateTake(state, 3.7 + state.crouch * 0.9, events);
    }
  }
  state.held = Boolean(input.jump);

  if (state.bail <= 0 && !state.grind) {
    const half = skateHalf(state.s) - 0.35;
    if (Math.abs(state.u) > half) { state.u = Math.sign(state.u) * half; if (state.yaw * state.u > 0) { state.yaw *= -0.35; state.v *= 0.985; } }
    let ramp = null;
    for (const thing of course.things) {
      if (thing.s > state.s + 6) break;
      if (thing.s + thing.long < before - 6) continue;
      const across = state.u - thing.u, inside = state.s >= thing.s && before <= thing.s + thing.long;
      if (thing.kind === 'cone') {
        if (!state.hit[thing.s] && inside && Math.abs(across) < 0.42 && state.h < 0.55) { state.hit[thing.s] = true; state.v *= 0.88; events.push({ type: 'cone', thing }); }
      } else if (thing.kind === 'car') {
        if (state.safe <= 0 && state.s > thing.s - 0.2 && state.s < thing.s + thing.long && Math.abs(across) < 1.1 && state.h < 1.25) skateFall(state, 'Hit a parked car', events);
      } else if (thing.kind === 'person') {
        if (state.safe <= 0 && inside && Math.abs(across) < 0.5 && state.h < 1.6) skateFall(state, 'Bumped a neighbour', events);
      } else if (thing.kind === 'ramp') {
        if (!state.air && Math.abs(across) < 1.15 && state.s >= thing.s && state.s <= thing.s + thing.long) ramp = thing;
      } else if (state.s >= thing.s && state.s <= thing.s + thing.long && Math.abs(across) < (state.air ? 0.85 : 0.34)) {
        const top = SKATE_HEIGHTS[thing.kind];
        if (state.air && state.vy <= 0.4 && state.h <= top + 0.2 && state.h >= top - 0.3 && (!state.flip || state.flip.t >= SKATE_FLIPS[state.flip.kind].long * 0.8)) {
          const sideways = Math.abs(state.spin - Math.round(state.spin / Math.PI) * Math.PI) > 0.8 || input.left || input.right;
          const name = sideways ? 'Boardslide' : input.up ? 'Nosegrind' : input.down ? '5-0 Grind' : '50-50 Grind';
          if (state.flip) skateAward(state, SKATE_FLIPS[state.flip.kind].label, SKATE_FLIPS[state.flip.kind].points, events);
          state.air = false; state.flip = null; state.grab = null; state.spin = 0; state.vy = 0; state.h = top;
          state.grind = { thing, name, t: 0, points: 120, lean: skateClamp(across * 0.25, -0.3, 0.3) };
          events.push({ type: 'grind', name });
          break;
        }
        if (!state.air) state.u = thing.u + (across < 0 ? -0.34 : 0.34);
      }
    }
    if (state.ramp && !ramp && !state.air && !state.grind && state.bail <= 0 && state.s > state.ramp.s + state.ramp.long - 0.1) { skateTake(state, 1.9 + state.v * 0.19, events); state.h = SKATE_HEIGHTS.ramp; }
    else if (!state.air && !state.grind) { state.ramp = ramp; state.h = ramp ? SKATE_HEIGHTS.ramp * skateClamp((state.s - ramp.s) / ramp.long, 0, 1) ** 1.5 : 0; }
    if (state.air && state.h <= 0 && state.vy < 0) skateLand(state, events);
  }
  if (!state.air && !state.grind && state.combo.length && state.bail <= 0) { state.comboTime -= step; if (state.comboTime <= 0) skateBank(state, events); }
  if (!state.finished && state.s >= course.long) { state.finished = true; if (state.grind) { skateAward(state, state.grind.name, state.grind.points, events); state.grind = null; state.air = true; state.vy = 1; } skateBank(state, events); events.push({ type: 'finish', score: state.score, time: state.time }); }
  if (state.s > course.long + 28) state.v = 0;
  for (const key of ['flip', 'heel', 'special', 'jump']) state.was[key] = Boolean(input[key]);
  return events;
}

/* ---------------------------------------------------------------- the body: numbers only */

const skateAdd = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const skateSub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const skateLen = (a) => Math.hypot(a[0], a[1], a[2]);
const skateUnit = (a) => { const n = skateLen(a) || 1; return [a[0] / n, a[1] / n, a[2] / n]; };
const skateDot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const skateLerp = (a, b, k) => [skateMix(a[0], b[0], k), skateMix(a[1], b[1], k), skateMix(a[2], b[2], k)];

/** A two-bone limb: where the middle joint and the end go. pole says which way the joint bends. */
function skateIk(root, target, upper, lower, pole) {
  const to = skateSub(target, root), far = skateClamp(skateLen(to), Math.abs(upper - lower) + 0.01, upper + lower - 0.004), way = skateUnit(to);
  const along = (upper * upper - lower * lower + far * far) / (2 * far), out = Math.sqrt(Math.max(0, upper * upper - along * along));
  const side = skateUnit(skateAdd(pole, way, -skateDot(pole, way)));
  return [skateAdd(skateAdd(root, way, along), side, out), skateAdd(root, way, far)];
}

/**
 * The skater's joints for a moment of the run, in metres round the middle of the board (forward is -z, the chest faces
 * +x). Also how the board is turned: { pelvis, chest, neck, head, hipL.., kneeL.., ankleL.., toeL.., facing, look, board }.
 */
function skatePose(state, clock = 0) {
  const fall = state.bail > 0 ? 2.3 - state.bail : -1, deck = SKATE_DECK;
  let drop = 0.1 + state.crouch * 0.4, bend = 0.12 + state.crouch * 0.55, twist = 0.45, sway = 0;
  let footL = [0, deck + 0.085, -0.27], footR = [0, deck + 0.085, 0.27], toeL = [1, 0, -0.35], toeR = [1, 0, -0.05];
  let handL = [0.16, 0.92 - drop * 0.5, -0.56], handR = [0.02, 0.9 - drop * 0.4, 0.52];
  const board = { roll: 0, yaw: 0, pitch: 0, lift: 0 };
  sway = Math.sin(clock * 2.3) * 0.015;
  if (state.pushing && !state.air && !state.grind) {
    const p = (state.push * 1.35) % 1, down = p < 0.6, along = down ? p / 0.6 : (p - 0.6) / 0.4;
    footR = down ? [0.24, 0.085, skateMix(-0.14, 0.62, along)] : [0.24, 0.085 + Math.sin(along * Math.PI) * 0.24, skateMix(0.62, -0.14, along)];
    footL = [0, deck + 0.085, -0.2]; toeL = [0.35, 0, -1]; toeR = [0.2, 0, -1]; twist = 1.15; bend = 0.3; drop = 0.17 + Math.sin(p * Math.PI) * 0.04;
    handL = [0.22, 0.95, -0.2 + Math.sin(p * 6.28) * 0.28]; handR = [-0.02, 0.92, 0.22 - Math.sin(p * 6.28) * 0.3];
  }
  if (state.brake > 0.2 && !state.air) { board.yaw = state.brake * 1.25; drop += state.brake * 0.14; bend -= state.brake * 0.25; handL = skateLerp(handL, [0.45, 1.02, -0.5], state.brake); handR = skateLerp(handR, [-0.3, 1.0, 0.6], state.brake); }
  if (state.air) {
    const t = state.airTime, pop = skateClamp(t / 0.16, 0, 1), tuck = Math.sin(skateClamp(t / 0.7, 0, 1) * Math.PI) * 0.6 + 0.4;
    drop = 0.08 + 0.2 * tuck; bend = 0.18 + 0.25 * tuck; board.pitch = Math.sin(pop * Math.PI) * 0.45;
    footL = [0, deck + 0.085 + 0.12 * tuck, -0.27]; footR = [0, deck + 0.085 + 0.12 * tuck, 0.27]; board.lift = 0.12 * tuck;
    handL = [0.2, 1.22, -0.58]; handR = [-0.05, 1.16, 0.58];
    if (state.flip) {
      const flip = SKATE_FLIPS[state.flip.kind], k = skateClamp(state.flip.t / flip.long, 0, 1), off = Math.sin(k * Math.PI);
      if (state.flip.kind !== 'special') { board.roll = k * flip.roll * Math.PI * 2; board.yaw = k * flip.spin * Math.PI * 2; board.lift = 0.12 * tuck - off * 0.08; footL = skateAdd(footL, [0.05, 0.2, -0.05], off); footR = skateAdd(footR, [-0.05, 0.22, 0.04], off); drop += off * 0.1; }
      else { drop = 0.34; bend = 0.6; footL = [0, 0.5, -0.24]; footR = [0, 0.5, 0.24]; board.lift = 0.33; handL = [0.14, board.lift + 0.14, -0.3]; handR = [0.14, board.lift + 0.14, 0.12]; }
    }
    if (state.grab) {
      drop = 0.47; bend = 0.95; footL = [0, deck + 0.435, -0.27]; footR = [0, deck + 0.435, 0.27]; board.lift = 0.35; board.pitch = 0;
      const at = state.grab === 'Nose Grab' ? -0.4 : state.grab === 'Tail Grab' ? 0.4 : 0.02;
      if (at < 0) { handL = [0.08, 0.5, at]; handR = [-0.1, 1.3, 0.62]; board.pitch = 0.18; }
      else { handR = [0.14, 0.49, at]; handL = [0.15, 1.36, -0.55]; board.pitch = at > 0.2 ? -0.18 : 0; board.roll = at < 0.2 ? -0.28 : 0; }
    }
  }
  if (state.grind) {
    const lean = state.grind.lean, name = state.grind.name;
    drop = 0.25; bend = 0.34; sway = lean * 0.16;
    handL = [0.14, 1.06 + lean * 0.3, -0.66]; handR = [0.0, 1.06 - lean * 0.3, 0.66];
    if (name === 'Nosegrind') board.pitch = -0.2; else if (name === '5-0 Grind') board.pitch = 0.22; else if (name === 'Boardslide') { board.yaw = Math.PI / 2; twist = 0.9; }
  }
  // A tipped board takes the feet on it up and down with it.
  if (!state.flip && !state.pushing && board.pitch) for (const foot of [footL, footR]) foot[1] -= foot[2] * Math.sin(board.pitch);
  const pelvis = [-0.06 + bend * -0.14 + sway, deck + 0.9 - drop + board.lift * 0.3, board.pitch * -0.05];
  const spine = skateUnit([bend * 0.85 + sway * 0.6, 1, -0.06 - (state.pushing ? 0.18 : 0)]);
  const chest = skateAdd(pelvis, spine, 0.3), neck = skateAdd(pelvis, spine, 0.53);
  // Facing: +x turned towards travel by twist radians.
  const hipsAcross = [-Math.sin(twist * 0.55), 0, -Math.cos(twist * 0.55)], across = [-Math.sin(twist), 0, -Math.cos(twist)];
  const facing = [Math.cos(twist), 0, -Math.sin(twist)];
  const head = skateAdd(skateAdd(neck, spine, 0.1), [0, 0.09, -0.03]);
  const look = skateUnit([0.45, -0.12 - (state.air ? 0.3 : 0), -0.9]);
  const shL = skateAdd(skateAdd(pelvis, spine, 0.47), across, 0.19), shR = skateAdd(skateAdd(pelvis, spine, 0.47), across, -0.19);
  const hipL = skateAdd(pelvis, hipsAcross, 0.1), hipR = skateAdd(pelvis, hipsAcross, -0.1);
  const [kneeL, ankleL] = skateIk(hipL, footL, 0.45, 0.43, [1, 0.1, -0.45]);
  const [kneeR, ankleR] = skateIk(hipR, footR, 0.45, 0.43, state.pushing ? [0.3, 0.1, -1] : [1, 0.1, 0.4]);
  const [elbowL, wristL] = skateIk(shL, handL, 0.3, 0.28, [-0.4, -0.5, -0.4]);
  const [elbowR, wristR] = skateIk(shR, handR, 0.3, 0.28, [-0.4, -0.5, 0.4]);
  const pose = { pelvis, chest, neck, head, shL, shR, hipL, hipR, kneeL, kneeR, ankleL, ankleR, elbowL, elbowR, wristL, wristR, toeL: skateUnit(toeL), toeR: skateUnit(toeR), across, hipsAcross, facing, look, board, tumble: 0, sink: 0 };
  if (fall >= 0) {
    // Down: pitch forward over the nose, lie with limbs out, then gather up again.
    const over = skateEase(0, 0.45, fall), up = skateEase(1.6, 2.3, fall), flat = over * (1 - up), flail = Math.sin(Math.min(1, fall / 0.8) * Math.PI);
    const hip = [0.1, skateMix(0.85, 0.2, flat), -0.45 * flat];
    const way = skateUnit([0.15 * flat, skateMix(1, 0.1, flat), -flat]);
    Object.assign(pose, { pelvis: hip, chest: skateAdd(hip, way, 0.3), neck: skateAdd(hip, way, 0.53) });
    pose.head = skateAdd(pose.neck, skateUnit([0, 0.6 + 0.3 * flat, -1 * flat]), 0.17);
    pose.across = pose.hipsAcross = [-1, 0, 0.2]; pose.facing = skateUnit([0.1, -flat, -(1 - flat)]); pose.look = skateUnit([0.2, -0.1, -1]);
    for (const [s, x] of [['L', -1], ['R', 1]]) {
      pose[`sh${s}`] = skateAdd(skateAdd(hip, way, 0.47), pose.across, -x * 0.19);
      pose[`hip${s}`] = skateAdd(hip, pose.across, -x * 0.11);
      [pose[`knee${s}`], pose[`ankle${s}`]] = skateIk(pose[`hip${s}`], [x * 0.25 * (1 - up) + 0.05, 0.1 + flail * (0.55 + x * 0.25), skateMix(0.27 * x, 0.35 + x * 0.1, flat)], 0.45, 0.43, [x * 0.2, 1, -0.6]);
      [pose[`elbow${s}`], pose[`wrist${s}`]] = skateIk(pose[`sh${s}`], skateAdd(pose[`sh${s}`], [-x * (0.25 + flail * 0.2), skateMix(-0.45, -0.1, flat) + flail * 0.4, -0.35 * flat], 1), 0.3, 0.28, [-x, 0.3, 0.3]);
      pose[`toe${s}`] = skateUnit([0.6, -0.2 * flat, -0.6]);
    }
    board.lift = flail * 0.5; board.roll = fall < 1.4 ? fall * 9 : 0; board.yaw = over * (1 - up) * 2.2;
    pose.slip = over * (1 - up) * 0.9;
  }
  return pose;
}

/* ---------------------------------------------------------------- pictures made from numbers */

function skateCanvas(THREE, wide, high, paint, { repeat = true, colour = true } = {}) {
  const canvas = Object.assign(globalThis.document.createElement('canvas'), { width: wide, height: high });
  paint(canvas.getContext('2d'), wide, high);
  const texture = new THREE.CanvasTexture(canvas);
  if (repeat) texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  if (colour) texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/* Relief from a picture's own light and dark, so mortar and boards catch the sun. */
function skateRelief(THREE, texture, strength = 2) {
  const from = texture.image, w = from.width, h = from.height, data = from.getContext('2d').getImageData(0, 0, w, h).data;
  const at = (x, y) => data[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  return skateCanvas(THREE, w, h, (g) => {
    const out = g.createImageData(w, h);
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength, n = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
      out.data.set([(dx / n) * 127 + 128, (dy / n) * 127 + 128, (1 / n) * 127 + 128, 255], i);
    }
    g.putImageData(out, 0, 0);
  }, { colour: false });
}

function skateMaterials(THREE) {
  const next = skateRandom(91), pick = (list) => list[Math.floor(next() * list.length)];
  const speckle = (g, w, h, count, light, dark, size = 2) => { for (let i = 0; i < count; i += 1) { g.fillStyle = next() < 0.5 ? light : dark; g.fillRect(next() * w, next() * h, size, size); } };
  const brick = skateCanvas(THREE, 512, 512, (g) => {
    g.fillStyle = '#6d4a3c'; g.fillRect(0, 0, 512, 512);
    // Basket weave of pavers: pairs lying, pairs standing.
    for (let y = 0; y < 8; y += 1) for (let x = 0; x < 8; x += 1) for (let i = 0; i < 2; i += 1) {
      const flat = (x + y) % 2 === 0, bx = x * 64 + (flat ? 0 : i * 32), by = y * 64 + (flat ? i * 32 : 0);
      g.fillStyle = pick(['#a4503a', '#984531', '#b05c42', '#8d3f30', '#a85a45', '#9c4a38']); g.fillRect(bx + 2, by + 2, (flat ? 64 : 32) - 3, (flat ? 32 : 64) - 3);
      g.fillStyle = 'rgba(255,220,190,0.12)'; g.fillRect(bx + 2, by + 2, (flat ? 64 : 32) - 3, 3);
    }
    speckle(g, 512, 512, 5000, 'rgba(255,230,200,0.16)', 'rgba(40,15,10,0.22)');
  });
  const walk = skateCanvas(THREE, 256, 256, (g) => { g.fillStyle = '#b9b4a9'; g.fillRect(0, 0, 256, 256); speckle(g, 256, 256, 3500, '#c9c5bb', '#a39e94'); g.fillStyle = '#85807a'; g.fillRect(0, 0, 256, 3); g.fillRect(0, 0, 3, 256); });
  const siding = skateCanvas(THREE, 128, 256, (g) => {
    for (let y = 0; y < 256; y += 32) { const fade = g.createLinearGradient(0, y, 0, y + 32); fade.addColorStop(0, '#d8d8d8'); fade.addColorStop(0.2, '#fafafa'); fade.addColorStop(0.9, '#ececec'); fade.addColorStop(1, '#a8a8a8'); g.fillStyle = fade; g.fillRect(0, y, 128, 32); }
    speckle(g, 128, 256, 500, 'rgba(255,255,255,0.3)', 'rgba(0,0,0,0.05)');
  });
  const shingle = skateCanvas(THREE, 256, 256, (g) => {
    g.fillStyle = '#777'; g.fillRect(0, 0, 256, 256);
    for (let row = 0; row < 10; row += 1) for (let i = -1; i < 9; i += 1) { const x = i * 32 + (row % 2) * 16, v = 180 + Math.floor(next() * 70); g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.moveTo(x, row * 25.6); g.lineTo(x + 30, row * 25.6); g.lineTo(x + 30, row * 25.6 + 16); g.arc(x + 15, row * 25.6 + 16, 15, 0, Math.PI); g.fill(); }
  });
  const stone = skateCanvas(THREE, 256, 256, (g) => {
    g.fillStyle = '#8b857b'; g.fillRect(0, 0, 256, 256);
    for (let row = 0; row < 6; row += 1) { let x = (row % 2) * -30; while (x < 256) { const w = 40 + next() * 50, v = 190 + Math.floor(next() * 55); g.fillStyle = `rgb(${v},${v - 4},${v - 12})`; g.fillRect(x + 2, row * 42.7 + 2, w - 3, 39); x += w; } }
    speckle(g, 256, 256, 2500, 'rgba(255,255,255,0.25)', 'rgba(0,0,0,0.14)');
  });
  const soil = skateCanvas(THREE, 256, 256, (g) => { g.fillStyle = '#46602c'; g.fillRect(0, 0, 256, 256); speckle(g, 256, 256, 6000, '#62823a', '#2f431f', 3); speckle(g, 256, 256, 500, '#7a9a48', '#5c4a32', 4); });
  const card = (paint) => skateCanvas(THREE, 128, 128, paint, { repeat: false });
  const leaf = card((g) => {
    for (let i = 0; i < 90; i += 1) {
      const a = next() * 6.28, r = Math.sqrt(next()) * 50, x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r, v = 140 + Math.floor(next() * 115);
      g.fillStyle = `rgb(${v},${v},${v})`; g.save(); g.translate(x, y); g.rotate(next() * 6.28); g.beginPath(); g.ellipse(0, 0, 13, 6, 0, 0, 6.29); g.fill(); g.strokeStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.moveTo(-12, 0); g.lineTo(12, 0); g.stroke(); g.restore();
    }
  });
  const bloom = card((g) => {
    for (let i = 0; i < 26; i += 1) {
      const a = next() * 6.28, r = Math.sqrt(next()) * 46, x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r, v = 190 + Math.floor(next() * 65);
      g.fillStyle = `rgb(${v},${v},${v})`;
      for (let k = 0; k < 5; k += 1) { g.beginPath(); g.ellipse(x + Math.cos(k * 1.2566) * 7, y + Math.sin(k * 1.2566) * 7, 6.5, 5, k * 1.2566, 0, 6.29); g.fill(); }
      g.fillStyle = '#d9c35a'; g.beginPath(); g.arc(x, y, 3.5, 0, 6.29); g.fill();
    }
  });
  const windows = skateCanvas(THREE, 128, 256, (g) => {
    g.fillStyle = '#e8e4dc'; g.fillRect(0, 0, 128, 256);
    for (let y = 8; y < 256; y += 20) for (let x = 6; x < 128; x += 20) { g.fillStyle = pick(['#4d6c8a', '#5d7f9c', '#3b546e', '#7d9db5', '#4d6c8a', '#c9b581']); g.fillRect(x, y, 13, 13); }
  });
  const std = (more) => new THREE.MeshStandardMaterial({ vertexColors: true, ...more });
  const cards = (map) => std({ map, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85 });
  const m = {
    brick: std({ map: brick, normalMap: skateRelief(THREE, brick, 2.4), roughness: 0.82 }),
    walk: std({ map: walk, normalMap: skateRelief(THREE, walk, 1.5), roughness: 0.92 }),
    paint: std({ map: siding, normalMap: skateRelief(THREE, siding, 1.6), roughness: 0.7 }),
    roof: std({ map: shingle, normalMap: skateRelief(THREE, shingle, 2), roughness: 0.85 }),
    stone: std({ map: stone, normalMap: skateRelief(THREE, stone, 2), roughness: 0.9 }),
    soil: std({ map: soil, roughness: 1 }),
    trim: std({ roughness: 0.55 }),
    matte: std({ roughness: 0.95 }),
    gloss: std({ roughness: 0.18, metalness: 0.45, envMapIntensity: 1.4 }),
    glass: std({ roughness: 0.06, metalness: 0.85, envMapIntensity: 1.7 }),
    metal: std({ roughness: 0.3, metalness: 0.9 }),
    tower: std({ map: windows, roughness: 0.35, metalness: 0.25 }),
    leaf: cards(leaf), bloom: cards(bloom),
  };
  m.tiles = { brick: 3.2, walk: 2, paint: 1.6, roof: 2.4, stone: 2.4, soil: 4, tower: 14 };
  return m;
}

/* ---------------------------------------------------------------- joining shapes into few meshes */

function skateBatch(THREE, materials) {
  const bins = new Map(), matrix = new THREE.Matrix4(), turn = new THREE.Euler(), quat = new THREE.Quaternion(), one = new THREE.Vector3(), place = new THREE.Vector3(), tint = new THREE.Color();
  const normalMatrix = new THREE.Matrix3(), p = new THREE.Vector3(), n = new THREE.Vector3(), cache = new Map();
  const shape = (key, make) => { let g = cache.get(key); if (!g) { g = make(); if (g.index) g = g.toNonIndexed(); cache.set(key, g); } return g; };
  let frame = null;
  const api = {
    /** Everything added until the next call is placed inside this frame. */
    within(matrix4) { frame = matrix4; },
    add(kind, geometry, colour, at = [0, 0, 0], rot = [0, 0, 0], size = [1, 1, 1], fine = false) {
      const g = geometry.index ? geometry.toNonIndexed() : geometry;
      matrix.compose(place.set(...at), quat.setFromEuler(turn.set(rot[0], rot[1], rot[2], 'YXZ')), one.set(...size));
      if (frame) matrix.premultiply(frame);
      normalMatrix.getNormalMatrix(matrix); tint.set(colour);
      // The town off the street is one piece; the street itself is cut into stretches, the slender things finer.
      const off = Math.abs(matrix.elements[12]) > 24, long = fine ? 60 : 150, chunk = off ? 0 : Math.floor(matrix.elements[14] / long), key = `${kind}|${chunk}|${fine}|${off}`;
      let bin = bins.get(key); if (!bin) { bin = { kind, fine, off, z: (chunk + 0.5) * long, position: [], normal: [], uv: [], color: [] }; bins.set(key, bin); }
      const gp = g.attributes.position, gn = g.attributes.normal, tile = materials.tiles[kind];
      for (let i = 0; i < gp.count; i += 1) {
        p.fromBufferAttribute(gp, i).applyMatrix4(matrix); n.fromBufferAttribute(gn, i).applyMatrix3(normalMatrix).normalize();
        bin.position.push(p.x, p.y, p.z); bin.normal.push(n.x, n.y, n.z); bin.color.push(tint.r, tint.g, tint.b);
        if (!tile) bin.uv.push(g.attributes.uv ? g.attributes.uv.getX(i) : 0, g.attributes.uv ? g.attributes.uv.getY(i) : 0);
        else { const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z); bin.uv.push((ay >= ax && ay >= az ? p.x : ax > az ? p.z : p.x) / tile, (ay >= ax && ay >= az ? p.z : p.y) / tile); }
      }
    },
    // Slender things (trim, bars, posts) are marked fine: they are only drawn near the rider.
    box(kind, w, h, d, colour, at, rot) { api.add(kind, shape('box', () => new THREE.BoxGeometry(1, 1, 1)), colour, at, rot, [w, h, d], [w, h, d].sort((a, b) => a - b)[1] < 0.3); },
    tube(kind, r, h, colour, at, rot, sides = 8, top = r) { api.add(kind, shape(`tube${sides}${top / r}`, () => new THREE.CylinderGeometry(top / r, 1, 1, sides)), colour, at, rot, [r, h, r], r < 0.15); },
    ball(kind, r, colour, at, size = [1, 1, 1]) { const big = r * Math.max(...size) > 2; api.add(kind, big ? shape('ball', () => new THREE.IcosahedronGeometry(1, 2)) : shape('clump', () => new THREE.OctahedronGeometry(1, 1)), colour, at, [0, 0, 0], [r * size[0], r * size[1], r * size[2]]); },
    shape,
    /** Makes the meshes. */
    flush(into) {
      const made = [];
      for (const bin of bins.values()) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(bin.position, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(bin.normal, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(bin.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(bin.color, 3));
        const mesh = new THREE.Mesh(g, materials[bin.kind]); mesh.receiveShadow = true; mesh.castShadow = !bin.fine && !bin.off && !/brick|soil|walk|tower/.test(bin.kind); mesh.matrixAutoUpdate = false; mesh.userData = { z: bin.z, fine: bin.fine }; into.add(mesh); made.push(mesh);
      }
      bins.clear(); cache.forEach((g) => g.dispose()); cache.clear();
      return made;
    },
  };
  return api;
}

/* Leaf and blossom cards, thousands of them, in one draw per stretch of street. */
function skateSprigs(THREE, materials, quality) {
  const bins = new Map(), next = skateRandom(5);
  return {
    add(kind, x, y, z, size, colour) {
      if (quality < 1 && next() < 0.45) return;
      const key = `${kind}|${Math.floor(z / 60)}`; let bin = bins.get(key); if (!bin) { bin = { kind, list: [] }; bins.set(key, bin); }
      bin.list.push([x, y, z, size * (quality < 1 ? 1.3 : 1), colour, next(), next(), next()]);
    },
    flush(into) {
      const plane = new THREE.PlaneGeometry(1, 1), white = new Float32Array(plane.attributes.position.count * 3).fill(1); plane.setAttribute('color', new THREE.BufferAttribute(white, 3));
      // Lit from above like a bush, not as a flat board.
      for (let i = 0; i < plane.attributes.normal.count; i += 1) plane.attributes.normal.setXYZ(i, 0, 0.8, 0.6);
      const dummy = new THREE.Object3D(), tint = new THREE.Color();
      for (const bin of bins.values()) {
        const mesh = new THREE.InstancedMesh(plane, materials[bin.kind], bin.list.length);
        bin.list.forEach(([x, y, z, size, colour, a, b, c], i) => { dummy.position.set(x, y, z); dummy.rotation.set((a - 0.5) * 1.3, b * 6.283, (c - 0.5) * 1.3); dummy.scale.setScalar(size); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); mesh.setColorAt(i, tint.set(colour)); });
        mesh.castShadow = bin.kind === 'leaf'; mesh.receiveShadow = false; mesh.computeBoundingSphere(); mesh.userData = { z: mesh.boundingSphere.center.z, sprig: true }; into.add(mesh);
      }
    },
  };
}

/* ---------------------------------------------------------------- the street */

const SKATE_PAINTS = ['#e8b8a0', '#a9c6d8', '#f0d890', '#b9d2b0', '#d8a8c0', '#f2ead8', '#8fb0b8', '#e39a7c', '#c5b4d8', '#efe3b8', '#7d9a86', '#d4d8dc'];
const SKATE_DOORS = ['#8a2f2a', '#1f4c5c', '#33503a', '#d98a2b', '#3a3150', '#22262c', '#a8442f'];
const SKATE_BLOOMS = ['#e8486a', '#f07ab8', '#7a8ff0', '#b76ae0', '#ffd23f', '#ff7a2f', '#f4f0ea', '#d8283c', '#8ec4ff'];
const SKATE_GREENS = ['#4f8a34', '#3f7a2c', '#67a040', '#35682c', '#7aa848'];

/* A window facing +z at (x, y, z), turned by ry: frame, pane, bars, sill and a little hood. */
function skateWindow(batch, x, y, z, ry, w, h, trim, hood = true) {
  const at = (dx, dy, dz) => [x + Math.cos(ry) * dx + Math.sin(ry) * dz, y + dy, z - Math.sin(ry) * dx + Math.cos(ry) * dz], rot = [0, ry, 0];
  batch.box('glass', w, h, 0.05, '#3d5670', at(0, 0, 0.01), rot);
  batch.box('matte', w * 0.42, h * 0.9, 0.02, '#e9ddc4', at(-w * 0.26, 0, -0.005), rot);
  for (const side of [-1, 1]) { batch.box('trim', 0.09, h + 0.16, 0.12, trim, at(side * (w / 2 + 0.045), 0, 0.03), rot); batch.box('trim', w + 0.18, 0.09, 0.12, trim, at(0, side * (h / 2 + 0.045), 0.03), rot); }
  batch.box('trim', 0.05, h, 0.05, trim, at(0, 0, 0.04), rot); batch.box('trim', w, 0.06, 0.05, trim, at(0, h * 0.08, 0.04), rot);
  batch.box('trim', w + 0.32, 0.09, 0.24, trim, at(0, -h / 2 - 0.13, 0.08), rot);
  if (hood) { batch.box('trim', w + 0.34, 0.11, 0.26, trim, at(0, h / 2 + 0.2, 0.09), rot); batch.box('trim', w + 0.14, 0.14, 0.14, trim, at(0, h / 2 + 0.11, 0.05), rot); }
}

/* Front steps, door and hood, rising to the first floor. The house front is z = 0. */
function skateEntry(batch, x, rise, door, trim, low) {
  const steps = Math.max(3, Math.round(rise / 0.22)), tread = 0.26;
  for (let i = 0; i < steps; i += 1) { const top = (rise * (i + 1)) / steps; batch.box('stone', 1.5, top - low, tread, '#d8d2c6', [x, (top + low) / 2, (steps - i - 0.5) * tread]); }
  const long = steps * tread, slope = Math.atan2(rise, long);
  for (const side of [-0.78, 0.78]) {
    batch.box('trim', 0.07, 0.07, Math.hypot(long, rise), trim, [x + side, rise / 2 + 0.95, long / 2], [slope, 0, 0]);
    for (let i = 0; i <= steps; i += 2) { const z = long - i * tread; batch.box('trim', 0.05, 0.95, 0.05, trim, [x + side, (rise * i) / steps + 0.47, z]); }
    batch.box('trim', 0.16, 1.15, 0.16, trim, [x + side, 0.55, long + 0.05]); batch.ball('trim', 0.11, trim, [x + side, 1.2, long + 0.05]);
  }
  batch.box('trim', 1.35, 2.7, 0.08, trim, [x, rise + 1.33, 0.02]);
  batch.box('gloss', 1.0, 2.15, 0.09, door, [x, rise + 1.08, 0.05]);
  for (const [dx, dy, h] of [[-0.22, 0.6, 0.65], [0.22, 0.6, 0.65], [-0.22, 1.5, 0.8], [0.22, 1.5, 0.8]]) batch.box('gloss', 0.3, h, 0.04, door, [x + dx, rise + dy, 0.11]);
  batch.box('glass', 1.0, 0.3, 0.06, '#54708a', [x, rise + 2.42, 0.06]);
  batch.ball('metal', 0.045, '#e5c26a', [x + 0.34, rise + 1.05, 0.16]);
  batch.box('roof', 1.9, 0.12, 0.85, '#8a5a50', [x, rise + 2.95, 0.38], [0.22, 0, 0]);
  batch.box('trim', 1.95, 0.1, 0.1, trim, [x, rise + 2.83, 0.8]);
  for (const side of [-0.82, 0.82]) batch.box('trim', 0.1, 0.55, 0.45, trim, [x + side, rise + 2.62, 0.22]);
  batch.box('metal', 0.12, 0.24, 0.12, '#2a2a2c', [x + 0.85, rise + 1.75, 0.1]); batch.box('matte', 0.09, 0.15, 0.09, '#ffe2a0', [x + 0.85, rise + 1.75, 0.13]);
}

function skateGarageDoor(batch, x, w, base, colour, trim) {
  batch.box('trim', w + 0.24, 2.25, 0.08, trim, [x, base + 1.08, 0.02]);
  for (let i = 0; i < 4; i += 1) batch.box('trim', w, 0.47, 0.07, colour, [x, base + 0.27 + i * 0.51, 0.06]);
  for (let i = 0; i < 4; i += 1) batch.box('glass', w / 5.5, 0.22, 0.04, '#47607a', [x + (i - 1.5) * (w / 4.3), base + 1.82, 0.11]);
}

/* A Victorian house: its front at z = 0 facing +z, floor of the garage at y = 0, low = how far the ground falls away. */
function skateVictorian(batch, next, w, low) {
  const pick = (list) => list[Math.floor(next() * list.length)], paint = pick(SKATE_PAINTS), trim = next() < 0.8 ? '#f6f1e6' : '#4a3a36', accent = pick(SKATE_DOORS), roof = pick(['#6d5a63', '#56646e', '#8a5446', '#4f5a4c']);
  const floors = 2 + (next() < 0.35 ? 1 : 0), rise = 1.9, top = rise + floors * 3.05, side = next() < 0.5 ? -1 : 1, bayX = side * (w / 2 - 1.75), doorX = -side * (w / 2 - 1.15);
  batch.box('stone', w, rise - low + 0.1, 6.2, '#c4bcb0', [0, (rise + low) / 2, -3.1]);
  batch.box('paint', w - 0.04, top - rise, 6, paint, [0, (top + rise) / 2, -3.05]);
  batch.box('trim', w + 0.02, 0.22, 0.2, trim, [0, rise, 0]);
  for (const s of [-1, 1]) batch.box('trim', 0.2, top - rise, 0.16, trim, [s * (w / 2 - 0.1), (top + rise) / 2, 0]);
  skateGarageDoor(batch, bayX, 2.3, low * 0.25, next() < 0.5 ? '#efe9dc' : accent, trim);
  skateEntry(batch, doorX, rise, accent, trim, low);
  // The bay: three sides standing out over two floors and more.
  const depth = 0.85, face = 1.5, sideLong = Math.hypot(0.65, depth), slant = Math.atan2(depth, 0.65), tall = top - rise - 0.25;
  batch.box('paint', face, tall, depth, paint, [bayX, rise + 0.1 + tall / 2, depth / 2]);
  for (const s of [-1, 1]) {
    batch.box('paint', sideLong, tall, 0.14, paint, [bayX + s * (face / 2 + 0.29), rise + 0.1 + tall / 2, depth / 2 - 0.05], [0, s * slant, 0]);
    batch.box('trim', 0.12, tall, 0.12, trim, [bayX + s * face / 2, rise + 0.1 + tall / 2, depth]);
  }
  for (let f = 0; f < floors; f += 1) {
    const y = rise + 1.6 + f * 3.05;
    skateWindow(batch, bayX, y, depth, 0, 0.95, 1.65, trim);
    for (const s of [-1, 1]) skateWindow(batch, bayX + s * (face / 2 + 0.325), y, depth / 2 + 0.03, s * slant, 0.55, 1.65, trim);
    if (f > 0) skateWindow(batch, doorX, y, 0.02, 0, 0.95, 1.65, trim);
    batch.box('trim', face + 0.2, 0.55, depth + 0.1, accent, [bayX, y + 1.45, depth / 2]);
    batch.box('trim', face + 0.3, 0.09, depth + 0.2, trim, [bayX, y + 1.75, depth / 2]);
    batch.box('trim', face - 0.4, 0.28, 0.05, trim, [bayX, y + 1.43, depth + 0.07]);
  }
  batch.box('trim', face + 1.4, 0.25, depth + 0.35, trim, [bayX, rise + 0.08, depth / 2]);
  for (const s of [-0.7, 0, 0.7]) batch.box('trim', 0.14, 0.5, 0.5, trim, [bayX + s, rise - 0.25, 0.25], [0.7, 0, 0]);
  // Cornice with brackets and teeth.
  batch.box('trim', w + 0.3, 0.26, 0.55, trim, [0, top + 0.12, 0.05]); batch.box('trim', w + 0.14, 0.45, 0.2, accent, [0, top - 0.2, 0.05]);
  for (let x = -w / 2 + 0.25; x <= w / 2 - 0.2; x += 0.34) batch.box('trim', 0.13, 0.14, 0.18, trim, [x, top - 0.06, 0.24]);
  for (let x = -w / 2 + 0.2; x <= w / 2; x += (w - 0.4) / 3) batch.box('trim', 0.14, 0.5, 0.32, trim, [x, top - 0.18, 0.18]);
  if (next() < 0.62) {
    const pitch = 0.72, half = w / 2 + 0.15, long = half / Math.cos(pitch), peak = half * Math.tan(pitch);
    for (const s of [-1, 1]) {
      batch.box('roof', long, 0.14, 6.3, roof, [s * half / 2, top + 0.25 + peak / 2, -2.95], [0, 0, -s * pitch]);
      batch.box('trim', long, 0.24, 0.2, trim, [s * half / 2, top + 0.27 + peak / 2, 0.22], [0, 0, -s * pitch]);
    }
    const gable = new skateThree.Shape([new skateThree.Vector2(-half + 0.2, 0), new skateThree.Vector2(half - 0.2, 0), new skateThree.Vector2(0, peak - 0.1)]);
    const g = new skateThree.ShapeGeometry(gable); batch.add('roof', g, paint, [0, top + 0.22, 0.02]); g.dispose();
    skateWindow(batch, 0, top + 0.2 + peak * 0.36, 0.08, 0, 0.7, 0.75, trim);
    batch.tube('trim', 0.05, 0.7, trim, [0, top + 0.5 + peak, 0.22]); batch.ball('trim', 0.1, trim, [0, top + 0.9 + peak, 0.22]);
  } else {
    batch.box('roof', w + 0.1, 0.9, 1.0, roof, [0, top + 0.6, -0.5], [-0.35, 0, 0]);
    batch.box('trim', w + 0.2, 0.14, 0.4, trim, [0, top + 1.05, -0.75]);
    for (const x of [-w / 4, w / 4]) { batch.box('paint', 1.0, 0.95, 0.6, paint, [x, top + 0.65, -0.3]); skateWindow(batch, x, top + 0.65, 0.01, 0, 0.55, 0.6, trim); batch.box('roof', 1.3, 0.12, 0.9, roof, [x, top + 1.2, -0.3], [0.2, 0, 0]); }
  }
  batch.box('stone', 0.55, 1.6, 0.55, '#c07058', [side * w * 0.3, top + 1.1, -3.4]); batch.box('trim', 0.66, 0.14, 0.66, '#55504a', [side * w * 0.3, top + 1.95, -3.4]);
  batch.tube('metal', 0.05, top - low, '#8c9096', [-side * (w / 2 - 0.02), (top + low) / 2, 0.08]);
}

function skateModern(batch, next, w, low) {
  const pick = (list) => list[Math.floor(next() * list.length)], shell = pick(['#f3f1ec', '#3b4046', '#c9c2b4', '#e6ddd0', '#5a6a72']), wood = pick(['#a9743f', '#8c5a32', '#b98c58']), dark = '#24272b';
  const side = next() < 0.5 ? -1 : 1, top = 7.6 + (next() < 0.4 ? 1.4 : 0), bigX = side * (w / 2 - 2.0), doorX = -side * (w / 2 - 1.05), rise = 1.1;
  batch.box('stone', w, rise - low + 0.1, 6.2, '#9a968e', [0, (rise + low) / 2, -3.1]);
  batch.box('trim', w - 0.05, top - rise, 6, shell, [0, (top + rise) / 2, -3.05]);
  skateGarageDoor(batch, bigX, 2.7, low * 0.25, wood, dark);
  skateEntry(batch, doorX, rise, wood, dark, low);
  for (let x = -0.85; x <= 0.85; x += 0.16) batch.box('trim', 0.08, top - 4.4, 0.08, wood, [doorX + x, (top + 4.4) / 2, 0.02]);
  for (let y = 3.9; y < top - 1.6; y += 2.9) {
    batch.box('trim', 3.5, 2.1, 0.5, dark, [bigX, y, 0.15]);
    batch.box('glass', 3.3, 1.9, 0.06, '#48688a', [bigX, y, 0.43]);
    for (const x of [-0.55, 0.55]) batch.box('trim', 0.06, 1.9, 0.05, dark, [bigX + x, y, 0.47]);
    batch.box('trim', 3.7, 0.14, 1.3, '#e8e6e0', [bigX, y - 1.12, 0.6]);
    batch.box('glass', 3.6, 0.7, 0.04, '#9cc0d0', [bigX, y - 0.68, 1.2]);
    batch.box('metal', 3.66, 0.06, 0.08, '#cfd2d6', [bigX, y - 0.3, 1.2]);
    for (let x = -1.75; x <= 1.8; x += 1.17) batch.box('metal', 0.05, 0.85, 0.06, '#cfd2d6', [bigX + x, y - 0.66, 1.22]);
    batch.box('trim', 0.55, 0.45, 0.45, '#d9d4c8', [bigX + side * 1.35, y - 0.82, 0.85]); batch.ball('matte', 0.34, pick(SKATE_GREENS), [bigX + side * 1.35, y - 0.42, 0.85]);
    skateWindow(batch, doorX, y + 0.35, 0.09, 0, 1.0, 1.3, dark, false);
  }
  batch.box('trim', w + 0.35, 0.22, 7.0, '#eceae4', [0, top + 0.1, -2.75]); batch.box('trim', w + 0.37, 0.08, 7.02, dark, [0, top - 0.04, -2.75]);
  for (const x of [-1, 0.4]) batch.box('glass', 1.0, 0.06, 1.4, '#20324e', [x, top + 0.3, -3], [0.18, 0, 0]);
}

/* three itself, for the few shapes a house makes on the spot. */
let skateThree = null;

/* A parked car from a side outline, front towards -z, wheels on y = 0. */
function skateParked(THREE, batch, colour, at, next) {
  const extrude = (points, wide, bevel) => {
    const shape = new THREE.Shape(); shape.moveTo(...points[0]); for (let i = 1; i < points.length; i += 1) { const p = points[i]; if (p.length === 4) shape.quadraticCurveTo(...p); else shape.lineTo(...p); }
    return new THREE.ExtrudeGeometry(shape, { depth: wide - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 10 }).translate(0, 0, -(wide - bevel * 2) / 2);
  };
  const hatch = next() < 0.4;
  const body = extrude([[-2.1, 0.36], [2.05, 0.36], [2.2, 0.4, 2.2, 0.62], [2.18, 0.82, 1.9, 0.86], [0.9, 0.98], [-1.5, 1.02], [-2.05, 1.0, -2.14, 0.82], [-2.22, 0.45, -2.1, 0.36]], 1.82, 0.13);
  const cabin = extrude(hatch ? [[-2.05, 0.98], [1.0, 0.96], [0.4, 1.45, 0.0, 1.5], [-1.5, 1.52], [-1.95, 1.48, -2.05, 0.98]] : [[-1.5, 0.98], [1.0, 0.96], [0.35, 1.42, -0.05, 1.45], [-0.75, 1.46], [-1.1, 1.4, -1.5, 0.98]], 1.6, 0.1);
  const roof = extrude(hatch ? [[-1.7, 1.47], [0.12, 1.46], [-0.1, 1.57, -0.3, 1.57], [-1.55, 1.57]] : [[-0.95, 1.41], [0.02, 1.4], [-0.2, 1.52, -0.45, 1.52], [-0.85, 1.5]], 1.55, 0.04);
  const face = [0, Math.PI / 2, 0];
  batch.add('gloss', body, colour, [0, 0, 0], face); batch.add('glass', cabin, '#33475c', [0, 0, 0], face); batch.add('gloss', roof, colour, [0, 0, 0], face);
  body.dispose(); cabin.dispose(); roof.dispose();
  for (const side of [-1, 1]) {
    batch.box('gloss', 0.04, 0.5, 0.07, colour, [side * 0.79, 1.2, hatch ? 0.35 : 0.25]);
    batch.box('gloss', 0.22, 0.13, 0.14, colour, [side * 0.99, 1.06, -0.75]); batch.box('metal', 0.02, 0.04, 0.18, '#d5d8dc', [side * 0.915, 0.86, 0.15]);
    batch.box('matte', 0.02, 0.45, 0.02, '#1c1d20', [side * 0.912, 0.72, 0.55]); batch.box('matte', 0.02, 0.45, 0.02, '#1c1d20', [side * 0.912, 0.72, -0.62]);
    batch.box('matte', 0.04, 0.14, 2.2, '#26282c', [side * 0.89, 0.42, 0]);
    for (const z of [-1.38, 1.35]) {
      batch.tube('matte', 0.4, 0.1, '#202125', [side * 0.86, 0.39, z], [0, 0, Math.PI / 2], 18);
      batch.tube('matte', 0.34, 0.24, '#141518', [side * 0.84, 0.34, z], [0, 0, Math.PI / 2], 18);
      batch.tube('metal', 0.23, 0.03, '#cfd3d8', [side * 0.965, 0.34, z], [0, 0, Math.PI / 2], 16);
      for (let k = 0; k < 5; k += 1) batch.box('metal', 0.03, 0.06, 0.42, '#8d929a', [side * 0.975, 0.34, z], [k * 0.628, 0, 0]);
      batch.tube('metal', 0.06, 0.05, '#e8eaec', [side * 0.98, 0.34, z], [0, 0, Math.PI / 2], 8);
    }
    batch.box('glass', 0.4, 0.15, 0.06, '#fff6d8', [side * 0.58, 0.7, -2.19]);
    batch.box('gloss', 0.42, 0.16, 0.06, '#c01818', [side * 0.6, 0.76, 2.18]);
  }
  batch.box('matte', 0.85, 0.18, 0.05, '#17181b', [0, 0.56, -2.2]); batch.box('trim', 0.5, 0.16, 0.03, '#f2f0e8', [0, 0.62, 2.21]);
  batch.box('matte', 1.7, 0.16, 0.12, '#222428', [0, 0.42, -2.15]); batch.box('matte', 1.7, 0.16, 0.12, '#222428', [0, 0.42, 2.14]);
  return at;
}

function skateTree(batch, sprigs, next, x, y, z, high) {
  const green = SKATE_GREENS[Math.floor(next() * SKATE_GREENS.length)];
  batch.tube('matte', 0.16, high, '#6a5040', [x, y + high / 2, z], [0, 0, 0], 8, 0.1);
  for (let i = 0; i < 4; i += 1) batch.tube('matte', 0.06, 1.1, '#6a5040', [x + Math.cos(i * 1.6) * 0.35, y + high + 0.2, z + Math.sin(i * 1.6) * 0.35], [Math.sin(i * 1.6) * 0.7, 0, -Math.cos(i * 1.6) * 0.7], 5);
  batch.ball('matte', 0.8, '#2f5424', [x, y + high + 0.9, z], [1, 0.85, 1]);
  for (let i = 0; i < 80; i += 1) { const a = next() * 6.283, b = Math.acos(next() * 2 - 1), r = 0.85 + next() * 0.5; sprigs.add('leaf', x + Math.sin(b) * Math.cos(a) * r, y + high + 0.9 + Math.cos(b) * r * 0.85, z + Math.sin(b) * Math.sin(a) * r, 0.62 + next() * 0.3, i % 4 ? green : '#8cb850'); }
}

/* A ribbon along the street between two offsets, lifted by height. */
function skateRibbon(THREE, height, from, to, leftAt, rightAt, lift, step = 1, across = 1) {
  const position = [], index = [], rows = Math.ceil((to - from) / step);
  for (let i = 0; i <= rows; i += 1) {
    const s = from + ((to - from) * i) / rows, a = leftAt(s), b = rightAt(s), y = height(s);
    for (let k = 0; k <= across; k += 1) position.push(skateMix(a, b, k / across), y + lift, -s);
  }
  for (let i = 0; i < rows; i += 1) for (let k = 0; k < across; k += 1) { const a = i * (across + 1) + k, b = a + across + 1; index.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setIndex(index); g.computeVertexNormals();
  return g;
}

function skateStreet(THREE, batch, sprigs, course, quality) {
  const next = skateRandom(course.seed * 3 + 11), pick = (list) => list[Math.floor(next() * list.length)], height = course.height;
  const left = (s) => skateCentre(s) - skateHalf(s), right = (s) => skateCentre(s) + skateHalf(s);
  skateThree = THREE;
  // Road, curbs, beds, pavements; in stretches so each can be skipped when behind the eyes.
  for (let from = -90; from < course.long + 60; from += 90) {
    const to = Math.min(course.long + 60, from + 90), lay = (kind, colour, a, b, lift, across) => { const g = skateRibbon(THREE, height, from, to, a, b, lift, 0.8, across); batch.add(kind, g, colour); g.dispose(); };
    lay('brick', '#e6dcd6', left, right, 0, 4);
    // Darker gutters and the two worn lines where wheels run.
    for (const s of [-1, 1]) {
      const edge = s < 0 ? left : right;
      lay('brick', '#9a8a86', (z) => edge(z) - (s < 0 ? 0 : 0.45), (z) => edge(z) + (s < 0 ? 0.45 : 0), 0.004);
      lay('brick', '#c9b9b2', (z) => skateCentre(z) + s * 1.3 - 0.28, (z) => skateCentre(z) + s * 1.3 + 0.28, 0.005);
    }
    for (const s of [-1, 1]) {
      const edge = s < 0 ? left : right;
      lay('walk', '#e9e4da', (z) => edge(z) - (s < 0 ? 0.28 : 0), (z) => edge(z) + (s < 0 ? 0 : 0.28), 0.14);
      lay('walk', '#b9b4aa', (z) => edge(z) - 0.005, (z) => edge(z) + 0.005, 0.07);
      const bed = (z) => s * Math.min(11.6, Math.abs(edge(z)) + (skateHalf(z) > 5.6 ? 0.29 : 30));
      lay('soil', '#ffffff', s < 0 ? bed : (z) => edge(z) + 0.28, s < 0 ? (z) => edge(z) - 0.28 : bed, 0.09);
      lay('walk', '#ffffff', s < 0 ? () => -SKATE_FRONT - 0.6 : bed, s < 0 ? bed : () => SKATE_FRONT + 0.6, 0.1);
    }
  }
  // Painted crossings on the straight parts.
  for (const at of [14, 84, 430, 505, course.long - 14]) for (let x = -5.4; x <= 5.4; x += 1.2) batch.box('matte', 0.6, 0.02, 2.6, '#eee8da', [x, height(at) + 0.02, -at], [-Math.atan(skateGrade(at)), 0, 0]);
  // Flower beds and hedges in the bends and along the walls.
  const gap = quality < 1 ? 1.5 : 1;
  for (let s = -10; s < course.long + 30; s += 1.1 * gap) for (const side of [-1, 1]) {
    const edge = side < 0 ? left(s) : right(s), room = 11.4 - side * edge, y = height(s);
    if (room < 1.2) continue;
    const winding = skateHalf(s) < 5.6, bloom = SKATE_BLOOMS[Math.floor(Math.abs(s / 7 + side * 3)) % SKATE_BLOOMS.length];
    if (!winding && Math.floor(s / 9) % 2) continue;
    for (let d = 0.75; d < room - 0.4; d += 1.25 * gap) {
      const x = edge + side * (d + (next() - 0.5) * 0.4), hedge = d > room - 1.6 || (winding && d > 2 && d < 3.2);
      const zz = -s + (next() - 0.5);
      if (hedge) { batch.ball('matte', 0.4, '#27481e', [x, y + 0.3, zz], [1, 0.9, 1]); for (let i = 0; i < 14; i += 1) sprigs.add('leaf', x + (next() - 0.5) * 0.9, y + 0.35 + next() * 0.5, zz + (next() - 0.5) * 0.9, 0.5, pick(SKATE_GREENS)); }
      else {
        batch.ball('matte', 0.3, '#2f5220', [x, y + 0.1, zz], [1.2, 0.6, 1.2]);
        for (let i = 0; i < 6; i += 1) sprigs.add('leaf', x + (next() - 0.5) * 0.9, y + 0.2 + next() * 0.22, zz + (next() - 0.5) * 0.9, 0.38, pick(SKATE_GREENS));
        for (let i = 0; i < 6; i += 1) sprigs.add('bloom', x + (next() - 0.5) * 0.9, y + 0.33 + next() * 0.26, zz + (next() - 0.5) * 0.9, 0.27 + next() * 0.12, next() < 0.82 ? bloom : '#f6f2ea');
      }
    }
  }
  // Street furniture.
  for (let s = 6; s < course.long + 40; s += 17) {
    const side = Math.floor(s / 17) % 2 ? 1 : -1, x = side * 11.95, y = height(s);
    batch.tube('metal', 0.09, 0.5, '#2c3136', [x, y + 0.25, -s]); batch.tube('metal', 0.055, 4.2, '#2c3136', [x, y + 2.1, -s], [0, 0, 0], 8, 0.04);
    batch.box('metal', 0.75, 0.05, 0.05, '#2c3136', [x - side * 0.35, y + 4.15, -s]); batch.tube('metal', 0.2, 0.18, '#2c3136', [x - side * 0.68, y + 4.05, -s], [0, 0, 0], 10, 0.07); batch.ball('matte', 0.11, '#fff0c0', [x - side * 0.68, y + 3.94, -s]);
    skateTree(batch, sprigs, next, -x, y, -(s + 6), 2.2 + next() * 0.8);
    if (next() < 0.5) { batch.tube('gloss', 0.16, 0.62, '#d8a41f', [x, y + 0.38, -(s + 3)]); batch.ball('gloss', 0.17, '#d8a41f', [x, y + 0.7, -(s + 3)]); batch.tube('gloss', 0.07, 0.48, '#d8a41f', [x, y + 0.48, -(s + 3)], [0, 0, Math.PI / 2]); }
  }
  // Houses, shoulder to shoulder, facing the street.
  const frame = new THREE.Matrix4();
  for (const side of [-1, 1]) {
    let s = -45;
    while (s < course.long + 55) {
      const w = 5.6 + next() * 2.4, mid = s + w / 2, floor = height(s + 0.6), low = height(s + w) - floor - 0.3;
      frame.makeRotationY(-side * Math.PI / 2).setPosition(side * SKATE_FRONT, floor + 0.1, -mid);
      batch.within(frame);
      if (next() < 0.74) skateVictorian(batch, next, w - 0.1, low); else skateModern(batch, next, w - 0.1, low);
      batch.within(null);
      // Planters by the steps.
      const py = height(mid);
      batch.box('trim', 0.5, 0.45, 1.2, '#b5654a', [side * (SKATE_FRONT - 0.4), py + 0.3, -(s + 0.8)]);
      for (let i = 0; i < 7; i += 1) sprigs.add(i < 3 ? 'leaf' : 'bloom', side * (SKATE_FRONT - 0.4), py + 0.65 + next() * 0.15, -(s + 0.3 + next()), 0.36, i < 3 ? pick(SKATE_GREENS) : pick(SKATE_BLOOMS));
      s += w;
    }
  }
}

/* Rails, ledges and ramps: the things to skate, painted so they read at speed. */
function skateProps(THREE, batch, course) {
  const height = course.height, place = (s, u, lift) => [skateCentre(s) + u, height(s) + lift, -s];
  const heading = (s) => Math.atan2(-(skateCentre(s + 0.4) - skateCentre(s - 0.4)), 0.8);
  for (const thing of course.things) {
    if (thing.kind !== 'rail' && thing.kind !== 'ledge' && thing.kind !== 'ramp') continue;
    const bits = Math.ceil(thing.long / 0.8), long = thing.long / bits;
    for (let i = 0; i < bits; i += 1) {
      const a = place(thing.s + i * long, thing.u, 0), b = place(thing.s + (i + 1) * long, thing.u, 0), dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], run = Math.hypot(dx, dz);
      const rot = [Math.atan2(dy, run), Math.atan2(-dx, -dz), 0], mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], reach = Math.hypot(run, dy) + 0.03, up = (lift) => [mid[0], mid[1] + lift, mid[2]];
      if (thing.kind === 'rail') {
        batch.box('gloss', 0.09, 0.09, reach, '#ff5a2a', up(0.42), rot);
        if (i % 3 === 0 || i === bits - 1) { batch.box('metal', 0.07, 0.42, 0.07, '#9aa0a8', up(0.21), [0, rot[1], 0]); batch.box('metal', 0.22, 0.04, 0.22, '#7c828a', up(0.02), rot); }
      } else if (thing.kind === 'ledge') {
        batch.box('stone', 0.56, 0.38, reach, '#e6e0d4', up(0.19), rot); batch.box('trim', 0.66, 0.06, reach, '#d8d2c4', up(0.4), rot);
        for (const side of [-0.33, 0.33]) batch.box('metal', 0.03, 0.04, reach, '#7fd8ff', [mid[0] + side * Math.cos(rot[1]), mid[1] + 0.42, mid[2] - side * Math.sin(rot[1])], rot);
      } else {
        const low = (SKATE_HEIGHTS.ramp * (i / bits) ** 1.5), high = SKATE_HEIGHTS.ramp * ((i + 1) / bits) ** 1.5, tilt = Math.atan2(high - low, reach);
        batch.box('trim', 2.1, 0.06, Math.hypot(reach, high - low), '#d8a866', up((low + high) / 2), [rot[0] + tilt, rot[1], 0]);
        for (const side of [-1.02, 1.02]) batch.box('gloss', 0.08, (low + high) / 2 + 0.02, reach, '#2f6fd8', [mid[0] + side, mid[1] + (low + high) / 4, mid[2]], rot);
        if (i === bits - 1) { batch.box('gloss', 2.14, high, 0.07, '#2a5cb4', [b[0], b[1] + high / 2, b[2]], [0, rot[1], 0]); batch.tube('metal', 0.035, 2.14, '#d8dce0', [b[0], b[1] + high, b[2]], [0, 0, Math.PI / 2], 8); batch.box('trim', 1.2, 0.02, 0.18, '#ffffff', [mid[0], mid[1] + (low + high) / 2 + 0.05, mid[2]], [rot[0] + tilt, rot[1], 0]); }
      }
    }
  }
  const cars = ['#b3232c', '#1f5fa8', '#e8e6df', '#23272e', '#d9952a', '#3d7a5a', '#8c96a4'];
  const next = skateRandom(course.seed + 40), frame = new THREE.Matrix4(), tilt = new THREE.Quaternion(), turn = new THREE.Euler();
  return course.things.filter((t) => t.kind === 'car').map((thing) => {
    const mid = thing.s + thing.long / 2, at = place(mid, thing.u, 0);
    turn.set(-Math.atan(skateGrade(mid)), heading(mid), 0, 'YXZ'); frame.compose(new THREE.Vector3(...at), tilt.setFromEuler(turn), new THREE.Vector3(1, 1, 1));
    const own = skateBatch(THREE, batch.materials); own.within(frame); skateParked(THREE, own, cars[thing.tone % cars.length], at, next);
    return { own, frame: frame.clone(), colour: cars[thing.tone % cars.length], s: mid };
  });
}

/* A loaded car welded into three meshes (paint, glass, the rest): parked cars never move their parts. */
function skateWeld(THREE, car) {
  const parts = { paint: [[], [], []], glass: [[], [], []], rest: [[], [], []] }, p = new THREE.Vector3(), turn = new THREE.Matrix3();
  car.updateMatrixWorld(true);
  car.traverse((o) => {
    if (!o.isMesh) return;
    const material = o.material, kind = /\.paint$/.test(material.name) ? 'paint' : material.transparent ? 'glass' : 'rest', [position, normal, colour] = parts[kind];
    const g = o.geometry, gp = g.attributes.position, gn = g.attributes.normal, many = g.index ? g.index.count : gp.count;
    turn.getNormalMatrix(o.matrixWorld);
    for (let i = 0; i < many; i += 1) {
      const at = g.index ? g.index.getX(i) : i;
      p.fromBufferAttribute(gp, at).applyMatrix4(o.matrixWorld); position.push(p.x, p.y, p.z);
      p.fromBufferAttribute(gn, at).applyMatrix3(turn).normalize(); normal.push(p.x, p.y, p.z);
      colour.push(material.color.r, material.color.g, material.color.b);
    }
  });
  return Object.entries(parts).filter(([, lists]) => lists[0].length).map(([kind, [position, normal, colour]]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
    return { kind, geometry: g };
  });
}

/* The town below and about, the bay, the bridge and the far hills. */
function skateBeyond(THREE, batch, course) {
  const next = skateRandom(course.seed * 7 + 3), pick = (list) => list[Math.floor(next() * list.length)], height = course.height;
  const shore = course.long + 300, sea = height(course.long + 60) - 3.2;
  const rise = (x, s) => height(s) + skateEase(35, 190, Math.abs(x)) * (16 + 14 * Math.sin(s * 0.011 + x * 0.02)) * (1 - skateEase(course.long - 60, shore, s)) - 0.6;
  // The land.
  const position = [], colour = [], index = [], across = 40, along = 80, tint = new THREE.Color();
  for (let j = 0; j <= along; j += 1) for (let i = 0; i <= across; i += 1) {
    const s = -160 + ((shore + 160) * j) / along, x = -420 + (840 * i) / across;
    position.push(x, rise(x, s) - (Math.abs(x) < 34 ? 5 : 0), -s);
    tint.set(pick(['#6f8a4a', '#8a8f74', '#7a805c', '#9a968a'])); colour.push(tint.r, tint.g, tint.b);
  }
  for (let j = 0; j < along; j += 1) for (let i = 0; i < across; i += 1) { const a = j * (across + 1) + i, b = a + across + 1; index.push(a, a + 1, b, b, a + 1, b + 1); }
  const land = new THREE.BufferGeometry(); land.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); land.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3)); land.setIndex(index); land.computeVertexNormals();
  batch.add('matte', land.toNonIndexed(), '#8c9478'); land.dispose();
  // Hundreds of little houses and trees up the slopes.
  const roofs = new THREE.ConeGeometry(0.72, 1, 4).rotateY(Math.PI / 4);
  for (let i = 0; i < 1500; i += 1) {
    const s = -150 + next() * (shore + 120), side = next() < 0.5 ? -1 : 1, x = side * (27 + next() ** 1.4 * 250), y = rise(x, s), w = 5 + next() * 4, h = 3.5 + next() * 5;
    if (s > course.long + 50 && Math.abs(x) < 16) continue;
    batch.box('tower', w, h + 3, w, pick(SKATE_PAINTS), [x, y + h / 2 - 1.5, -s]);
    batch.add('roof', roofs, pick(['#a8604c', '#70707c', '#8a5a50', '#5c6c74']), [x, y + h + 0.9, -s], [0, 0, 0], [w, 2, w]);
    if (i % 2) batch.ball('matte', 1.6 + next(), pick(SKATE_GREENS), [x + 5, y + 1.6, -s - 3]);
  }
  roofs.dispose();
  // Downtown by the water.
  for (let i = 0; i < 90; i += 1) {
    const s = course.long + 105 + next() * 185, x = (next() - 0.5) * 460, h = 10 + next() ** 2 * 58 * (x < 40 ? 1 : 0.45), w = 9 + next() * 10, y = height(course.long + 60) - 1;
    if (Math.abs(x) < 24) continue;
    const c = pick(['#ffffff', '#cfe0ee', '#f0e2cc', '#dcd6e4', '#c4d8d0']);
    batch.box('tower', w, h, w, c, [x, y + h / 2, -s]); batch.box('trim', w * 1.04, 1, w * 1.04, '#8a9098', [x, y + h, -s]);
    if (h > 34) { batch.box('tower', w * 0.6, 9, w * 0.6, c, [x, y + h + 4.5, -s]); batch.tube('metal', 0.3, 9, '#b8bcc4', [x, y + h + 13, -s]); }
  }
  // Quay, piers, boats.
  batch.box('stone', 900, 4, 6, '#b8b0a2', [0, sea + 0.4, -(shore + 2)]);
  for (let x = -220; x <= 220; x += 55) { batch.box('trim', 8, 0.8, 55, '#8a6a4c', [x, sea + 1, -(shore + 32)]); batch.box('paint', 7, 4, 22, pick(SKATE_PAINTS), [x, sea + 3.4, -(shore + 36)]); batch.box('roof', 8, 0.5, 23, '#8a5446', [x, sea + 5.6, -(shore + 36)]); }
  const sail = new THREE.ConeGeometry(1, 1, 3);
  for (let i = 0; i < 26; i += 1) { const x = (next() - 0.5) * 500, z = -(shore + 75 + next() * 300); batch.box('trim', 2.4, 1.2, 8, '#f4f2ec', [x, sea + 0.5, z]); batch.add('trim', sail, i % 4 ? '#fbfaf4' : '#e0684c', [x, sea + 7, z], [0, 1.2, 0], [3.4, 11, 0.3]); batch.tube('metal', 0.12, 12, '#c8ccd0', [x, sea + 6, z]); }
  sail.dispose();
  // A tall red suspension bridge across the water.
  const bz = -(shore + 410), deck = sea + 17, red = '#c2452f';
  batch.box('trim', 900, 2.2, 11, red, [0, deck, bz]);
  for (const x of [-120, 120]) {
    for (const side of [-4.5, 4.5]) batch.box('trim', 5, 92, 3.4, red, [x, sea + 46, bz + side]);
    for (const y of [38, 62, 89]) batch.box('trim', 4, 4, 10, red, [x, sea + y, bz]);
  }
  const cable = (x) => { const a = Math.abs(x); return a <= 120 ? deck + 4 + (a / 120) ** 2 * 71 : deck + 4 + Math.max(0, (270 - a) / 150) ** 2 * 71; };
  for (let x = -270; x < 270; x += 9) for (const side of [-5, 5]) {
    const a = cable(x), b = cable(x + 9);
    batch.box('trim', Math.hypot(9, b - a), 0.9, 0.9, red, [x + 4.5, (a + b) / 2, bz + side], [0, 0, Math.atan2(b - a, 9)]);
    batch.box('trim', 0.35, a - deck, 0.35, red, [x, (a + deck) / 2, bz + side]);
  }
  // Hills across the bay, in two ranks.
  for (const [far, size, tone, count] of [[shore + 620, 62, '#64795f', 16], [shore + 900, 120, '#7d8f9e', 12]]) for (let i = 0; i < count; i += 1) {
    const x = -900 + (1800 * i) / (count - 1) + next() * 60, r = 120 + next() * 90;
    batch.ball('matte', 1, tone, [x, sea - 8, -(far + next() * 60)], [r, size * (0.5 + next() * 0.7), r * 0.5]);
  }
  return { sea, shore };
}

/* ---------------------------------------------------------------- people */

/* A skin of rings pulled along a line of points; reshaped every time the body moves. */
function skateSleeve(THREE, rings, sides, material, colourAt) {
  const g = new THREE.BufferGeometry(), position = new Float32Array(rings * (sides + 1) * 3), colour = new Float32Array(rings * (sides + 1) * 3), index = [], tint = new THREE.Color();
  for (let i = 0; i < rings; i += 1) for (let k = 0; k <= sides; k += 1) { tint.set(colourAt(i / (rings - 1), k / sides)); colour.set([tint.r, tint.g, tint.b], (i * (sides + 1) + k) * 3); }
  for (let i = 0; i < rings - 1; i += 1) for (let k = 0; k < sides; k += 1) { const a = i * (sides + 1) + k, b = a + sides + 1; index.push(a, a + 1, b, b, a + 1, b + 1); }
  g.setAttribute('position', new THREE.BufferAttribute(position, 3)); g.setAttribute('color', new THREE.BufferAttribute(colour, 3)); g.setIndex(index);
  const mesh = new THREE.Mesh(g, material); mesh.castShadow = true; mesh.frustumCulled = false;
  return {
    mesh,
    /* points: rings of [x, y, z]; wide and deep: radius along the hint axis and across it; hint: axis per ring. */
    shape(points, wide, deep, hint) {
      for (let i = 0; i < rings; i += 1) {
        const p = points[i], way = skateUnit(skateSub(points[Math.min(rings - 1, i + 1)], points[Math.max(0, i - 1)])), h = hint(i);
        const a = skateUnit(skateAdd(h, way, -skateDot(h, way))), b = [way[1] * a[2] - way[2] * a[1], way[2] * a[0] - way[0] * a[2], way[0] * a[1] - way[1] * a[0]];
        for (let k = 0; k <= sides; k += 1) {
          // Shallow folds in the cloth.
          const t = (k / sides) * Math.PI * 2, fold = i > 2 && i < rings - 2 ? 1 + 0.045 * Math.sin(t * 3 + i * 2.4) : 1, c = Math.cos(t) * wide[i] * fold, s = Math.sin(t) * deep[i] * fold, at = (i * (sides + 1) + k) * 3;
          position[at] = p[0] + a[0] * c + b[0] * s; position[at + 1] = p[1] + a[1] * c + b[1] * s; position[at + 2] = p[2] + a[2] * c + b[2] * s;
        }
      }
      g.attributes.position.needsUpdate = true; g.computeVertexNormals();
    },
  };
}

/* Joins a group's meshes into one, each keeping its colour as vertex colour; the mesh named keep is left alone. */
function skateJoin(THREE, group, material, keep) {
  const position = [], normal = [], colour = [], p = new THREE.Vector3(), turn = new THREE.Matrix3();
  for (const child of [...group.children]) {
    if (child.name === keep) continue;
    child.updateMatrix(); turn.getNormalMatrix(child.matrix);
    const g = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone(), c = child.material.color;
    for (let i = 0; i < g.attributes.position.count; i += 1) {
      p.fromBufferAttribute(g.attributes.position, i).applyMatrix4(child.matrix); position.push(p.x, p.y, p.z);
      p.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(turn).normalize(); normal.push(p.x, p.y, p.z); colour.push(c.r, c.g, c.b);
    }
    g.dispose(); group.remove(child);
  }
  const joined = new THREE.BufferGeometry();
  joined.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); joined.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)); joined.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  const mesh = new THREE.Mesh(joined, material); mesh.castShadow = true; group.add(mesh);
}

/* Points down a two-bone limb with the corner rounded off at the joint. */
function skateLimbLine(a, joint, c) {
  const inA = skateLerp(a, joint, 0.72), outC = skateLerp(joint, c, 0.28), bend = (t) => skateLerp(skateLerp(inA, joint, t), skateLerp(joint, outC, t), t);
  return [a, skateLerp(a, joint, 0.06), skateLerp(a, joint, 0.3), skateLerp(a, joint, 0.52), inA, bend(0.25), bend(0.5), bend(0.75), outC, skateLerp(joint, c, 0.5), skateLerp(joint, c, 0.75), skateLerp(joint, c, 0.97), c];
}

/**
 * A skater or neighbour; pose(joints) moves them. With who (a hosted person) the real body takes over once it has arrived;
 * until then, and if it cannot be had, a figure made in code stands in. stand: true plays recorded standing and cheering.
 */
function skateFigure(THREE, look = {}) {
  const { skin = '#c98f68', top = '#e8502e', band = '#f4ead8', pants = '#35527a', shoe = '#1d2430', sole = '#f2efe6', helmet = '#1f9e8c', hair = '#3a2418', detail = true, who, stand = false, high = 1.82, tint } = look;
  const root = new THREE.Group(), owned = [];
  const mat = (color, roughness = 0.75, more) => { const m = new THREE.MeshStandardMaterial({ color, roughness, ...more }); owned.push(m); return m; };
  const cloth = mat('#ffffff', 0.86, { vertexColors: true }), flesh = mat(skin, 0.6), dark = mat('#191417', 0.6), sides = detail ? 14 : 9;
  const leg = () => skateSleeve(THREE, 13, sides, cloth, (t) => (t > 0.93 ? '#23344f' : pants));
  const arm = () => skateSleeve(THREE, 13, sides, cloth, (t) => (t > 0.9 ? skin : t > 0.82 ? band : top));
  const legs = [leg(), leg()], arms = [arm(), arm()];
  const torso = skateSleeve(THREE, 11, detail ? 20 : 12, cloth, (t) => (t < 0.08 ? pants : t < 0.15 ? '#23262c' : t > 0.52 && t < 0.68 ? band : t > 0.95 ? '#c8421f' : top));
  for (const part of [...legs, ...arms, torso]) root.add(part.mesh);
  const mesh = (into, geometry, material, at = [0, 0, 0], size = [1, 1, 1], rot = [0, 0, 0]) => { const m = new THREE.Mesh(geometry, material); m.position.set(...at); m.scale.set(...size); m.rotation.set(...rot); m.castShadow = true; into.add(m); return m; };
  const ball = new THREE.SphereGeometry(1, detail ? 20 : 12, detail ? 14 : 8), capsule = new THREE.CapsuleGeometry(1, 2, 3, 8), box = new THREE.BoxGeometry(1, 1, 1);
  // The head faces +z of its own group.
  const head = new THREE.Group(); root.add(head);
  mesh(head, ball, flesh, [0, 0.005, 0], [0.098, 0.115, 0.105]);
  mesh(head, ball, flesh, [0, -0.045, 0.028], [0.072, 0.064, 0.076]);
  mesh(head, ball, flesh, [0, -0.005, 0.104], [0.016, 0.024, 0.022]);
  for (const s of [-1, 1]) {
    mesh(head, ball, mat('#f2ede6', 0.3), [s * 0.033, 0.018, 0.09], [0.017, 0.012, 0.012]);
    mesh(head, ball, dark, [s * 0.033, 0.018, 0.101], [0.007, 0.008, 0.004]);
    mesh(head, box, mat(hair), [s * 0.036, 0.043, 0.099], [0.036, 0.008, 0.012], [0, s * 0.25, s * -0.08]);
    mesh(head, ball, flesh, [s * 0.099, -0.002, -0.004], [0.014, 0.028, 0.02]);
  }
  mesh(head, box, mat('#9c5148', 0.5), [0, -0.043, 0.1], [0.04, 0.009, 0.008]);
  mesh(head, ball, mat(hair, 0.9), [0, 0.01, -0.028], [0.104, 0.11, 0.096]);
  for (let i = 0; i < 9; i += 1) { const a = -1.6 + i * 0.4; mesh(head, ball, mat(hair, 0.9), [Math.sin(a) * 0.082, -0.045 + Math.cos(i * 2.1) * 0.012, -Math.cos(a) * 0.072], [0.028, 0.045, 0.028]); }
  if (helmet) {
    const shell = mat(helmet, 0.22, { metalness: 0.25 });
    mesh(head, new THREE.SphereGeometry(1, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.56), shell, [0, 0.03, -0.008], [0.123, 0.125, 0.136], [-0.16, 0, 0]).name = 'shell';
    mesh(head, new THREE.TorusGeometry(1, 0.075, 8, 36), mat('#1a1d22', 0.7), [0, 0.012, -0.006], [0.12, 0.133, 0.1], [Math.PI / 2 - 0.16, 0, 0]);
    for (const s of [-0.052, 0, 0.052]) mesh(head, capsule, dark, [s, 0.142 - Math.abs(s) * 0.35, -0.02], [0.011, 0.024, 0.008], [Math.PI / 2 - 0.16, 0, 0]);
    mesh(head, box, mat('#f4f1ea', 0.3), [0, 0.09, 0.114], [0.11, 0.014, 0.01], [-0.6, 0, 0]);
    for (const s of [-1, 1]) mesh(head, box, dark, [s * 0.09, -0.04, 0.02], [0.008, 0.13, 0.012], [0.35, 0, s * 0.22]);
  } else {
    mesh(head, ball, mat(hair, 0.9), [0, 0.05, -0.01], [0.112, 0.092, 0.118]);
    mesh(head, ball, mat(hair, 0.9), [0.02, 0.088, 0.055], [0.075, 0.035, 0.05], [0.2, 0, -0.2]);
  }
  const neck = mesh(root, new THREE.CylinderGeometry(0.047, 0.056, 0.13, 12), flesh);
  const hood = mesh(root, ball, mat(new THREE.Color(top).multiplyScalar(0.8), 0.9), [0, 0, 0], [0.115, 0.07, 0.04]);
  const pocket = mesh(root, box, mat(top, 0.9), [0, 0, 0], [0.2, 0.1, 0.025]);
  const pack = [mesh(root, new THREE.TorusGeometry(1, 0.13, 8, 28), mat('#23262c', 0.5), [0, 0, 0], [0.15, 0.112, 0.16])];
  pack[0].rotation.x = Math.PI / 2;
  const hand = (s) => {
    const g = new THREE.Group();
    mesh(g, ball, flesh, [0, -0.045, 0], [0.038, 0.052, 0.022]);
    for (let i = 0; i < 4; i += 1) mesh(g, capsule, flesh, [(i - 1.5) * 0.017, -0.1 + Math.abs(i - 1.5) * 0.006, 0.006], [0.0085, 0.017, 0.0085], [-0.3, 0, (i - 1.5) * 0.07]);
    mesh(g, capsule, flesh, [s * 0.038, -0.052, 0.012], [0.01, 0.016, 0.01], [-0.3, 0, s * 0.8]);
    root.add(g); return g;
  };
  const hands = [hand(1), hand(-1)];
  // Shoes point along +z of their own group; the ankle is its origin.
  const upper = mat(shoe, 0.7), white = mat(sole, 0.55);
  const foot = () => {
    const g = new THREE.Group();
    mesh(g, capsule, white, [0, -0.06, 0.045], [0.062, 0.062, 0.028], [Math.PI / 2, 0, 0]);
    mesh(g, ball, upper, [0, -0.028, 0.06], [0.058, 0.046, 0.115]);
    mesh(g, ball, upper, [0, -0.008, -0.01], [0.056, 0.06, 0.07]);
    mesh(g, ball, white, [0, -0.04, 0.142], [0.048, 0.028, 0.035]);
    for (let i = 0; i < 4; i += 1) mesh(g, box, white, [0, 0.014 - i * 0.012, 0.045 + i * 0.026], [0.062, 0.008, 0.011], [0.4, 0, 0]);
    for (const s of [-1, 1]) mesh(g, box, mat(band, 0.6), [s * 0.057, -0.024, 0.045], [0.006, 0.016, 0.12], [0.25, 0, 0]);
    mesh(g, new THREE.CylinderGeometry(0.05, 0.056, 0.05, 14), white, [0, 0.035, -0.008]);
    root.add(g); return g;
  };
  const feet = [foot(), foot()];
  // The stiff parts are joined, one mesh each, so a street full of people stays quick.
  const stiff = mat('#ffffff', 0.55, { vertexColors: true });
  for (const group of [head, ...hands, ...feet]) skateJoin(THREE, group, stiff, 'shell');
  [ball, capsule, box].forEach((g) => g.dispose());
  const basis = new THREE.Matrix4(), bx = new THREE.Vector3(), by = new THREE.Vector3(), bz = new THREE.Vector3();
  const aim = (object, up, forward) => { by.set(...up).normalize(); bz.set(...forward); bz.addScaledVector(by, -bz.dot(by)).normalize(); bx.crossVectors(by, bz); basis.makeBasis(bx, by, bz); object.quaternion.setFromRotationMatrix(basis); };
  const LEG_WIDE = [0.08, 0.1, 0.104, 0.092, 0.084, 0.08, 0.084, 0.078, 0.086, 0.079, 0.084, 0.072, 0.03];
  const ARM_WIDE = [0.04, 0.075, 0.067, 0.06, 0.053, 0.055, 0.05, 0.056, 0.052, 0.054, 0.046, 0.03, 0.024];
  if (!detail) root.traverse((o) => { if (o.isMesh) o.castShadow = o.material === cloth; });
  let real = null, last = null, gone = false;
  const api = {
    root,
    get real() { return real?.person || null; },
    pose(p) {
      last = p;
      if (real) {
        if (real.fit) real.fit.pose(p);
        else real.person.at(p.stand?.time || 0, p.stand?.cheer > 0.4 && real.person.has.includes('cheer') ? 'cheer' : 'idle');
        return;
      }
      ['L', 'R'].forEach((s, i) => {
        legs[i].shape(skateLimbLine(p[`hip${s}`], p[`knee${s}`], p[`ankle${s}`]), LEG_WIDE, LEG_WIDE, () => p.hipsAcross);
        const wrist = p[`wrist${s}`], elbow = p[`elbow${s}`];
        arms[i].shape(skateLimbLine(p[`sh${s}`], elbow, wrist), ARM_WIDE, ARM_WIDE, () => p.facing);
        hands[i].position.set(...wrist); aim(hands[i], skateUnit(skateSub(elbow, wrist)), skateUnit(skateSub(p.pelvis, wrist)));
        feet[i].position.set(...p[`ankle${s}`]); aim(feet[i], skateUnit(skateAdd([0, 1, 0], skateSub(p[`knee${s}`], p[`ankle${s}`]), 0.25)), p[`toe${s}`]);
      });
      const spine = skateUnit(skateSub(p.neck, p.pelvis)), at = (d, f = 0) => skateAdd(skateAdd(p.pelvis, spine, d), p.facing, f);
      const line = [at(-0.085), at(-0.05), at(0.04), at(0.13, 0.004), at(0.22, 0.012), at(0.31, 0.018), at(0.39, 0.018), at(0.46, 0.006), at(0.51), at(0.545), at(0.56)];
      torso.shape(line, [0.06, 0.15, 0.158, 0.148, 0.158, 0.175, 0.19, 0.2, 0.17, 0.085, 0.045], [0.05, 0.108, 0.115, 0.108, 0.113, 0.126, 0.132, 0.115, 0.092, 0.066, 0.042], (i) => skateLerp(p.hipsAcross, p.across, i / 10));
      neck.position.set(...at(0.57, 0.005)); aim(neck, spine, p.facing);
      head.position.set(...p.head); aim(head, skateUnit(skateAdd([0, 1, 0], spine, 0.35)), p.look);
      hood.position.set(...at(0.465, -0.09)); aim(hood, spine, p.facing);
      pocket.position.set(...at(0.14, 0.108)); aim(pocket, spine, p.facing);
      pack[0].position.set(...at(0.005)); aim(pack[0], spine, p.facing); pack[0].rotateX(Math.PI / 2);
    },
    dispose() { gone = true; root.parent?.remove(root); root.traverse((o) => o.geometry?.dispose()); owned.forEach((m) => m.dispose()); },
  };
  if (who && globalThis.document && globalThis.createImageBitmap) {
    peopleTake(THREE, who, { high, moves: stand ? ['idle', 'cheer'] : [], size: stand ? 512 : 1024 }).then((person) => {
      if (gone) return;
      if (tint) peopleTint(THREE, person, tint);
      const fit = stand ? null : peoplePoser(THREE, person, { sole: 0.085, curl: 0.35 });
      for (const child of root.children) child.visible = false;
      root.add(person.root);
      real = { person, fit };
      if (last) api.pose(last);
    }).catch((why) => { globalThis.console?.warn?.('skate: the figure made in code stays', why?.message || why); });
  }
  return api;
}

function skateBoard(THREE) {
  const board = new THREE.Group(), deck = new THREE.Group(); board.add(deck);
  const outline = new THREE.Shape();
  outline.moveTo(-0.105, -0.3); outline.lineTo(-0.105, 0.3); outline.bezierCurveTo(-0.105, 0.43, 0.105, 0.43, 0.105, 0.3); outline.lineTo(0.105, -0.3); outline.bezierCurveTo(0.105, -0.43, -0.105, -0.43, -0.105, -0.3);
  const owned = [], mat = (more) => { const m = new THREE.MeshStandardMaterial(more); owned.push(m); return m; };
  // Both ends kick up; the slab is cut finely along its length so it can bend.
  const slab = (thick, lift, shrink = 1) => {
    const g = new THREE.BufferGeometry(), position = [], uv = [], index = [], rows = 40;
    const wide = (z) => { const over = Math.max(0, Math.abs(z) - 0.3) / 0.1; return 0.105 * shrink * Math.sqrt(Math.max(0.04, 1 - over * over)); };
    for (const top of [1, 0]) for (let i = 0; i <= rows; i += 1) { const z = -0.4 + (i / rows) * 0.8, curl = Math.max(0, Math.abs(z) - 0.27) ** 1.4 * 0.9; for (let k = 0; k <= 4; k += 1) { const x = (k / 2 - 1) * wide(z); position.push(x, lift + curl + top * thick + (x / 0.105) ** 2 * 0.006, z); uv.push(k / 4, i / rows); } }
    const row = 5, half = (rows + 1) * row;
    for (let i = 0; i < rows; i += 1) for (let k = 0; k < 4; k += 1) { const a = i * row + k, b = a + row; index.push(a, b, a + 1, b, b + 1, a + 1, half + a, half + a + 1, half + b, half + b, half + a + 1, half + b + 1); }
    for (let i = 0; i < rows; i += 1) for (const k of [0, 4]) { const a = i * row + k, b = a + row; const face = [a, half + a, b, b, half + a, half + b]; index.push(...(k ? face.reverse() : face)); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals(); return g;
  };
  const art = skateCanvas(THREE, 128, 512, (g) => {
    g.fillStyle = '#f2c14e'; g.fillRect(0, 0, 128, 512); g.fillStyle = '#e4572e'; g.beginPath(); g.arc(64, 256, 52, 0, 6.29); g.fill();
    for (let i = 0; i < 6; i += 1) { g.fillStyle = i % 2 ? '#17334d' : '#2a9d8f'; g.beginPath(); g.moveTo(0, 310 + i * 22); g.quadraticCurveTo(64, 270 + i * 22, 128, 310 + i * 22); g.lineTo(128, 325 + i * 22); g.quadraticCurveTo(64, 285 + i * 22, 0, 325 + i * 22); g.fill(); }
    g.fillStyle = '#17334d'; g.fillRect(0, 40, 128, 26); g.fillRect(0, 446, 128, 26);
  }, { repeat: false });
  const add = (geometry, material, at = [0, 0, 0], rot = [0, 0, 0], into = deck) => { const m = new THREE.Mesh(geometry, material); m.position.set(...at); m.rotation.set(...rot); m.castShadow = true; into.add(m); return m; };
  add(slab(0.014, 0.086), mat({ map: art, roughness: 0.45, side: THREE.DoubleSide }));
  add(slab(0.003, 0.101, 0.96), mat({ color: '#1b1c1f', roughness: 1, side: THREE.DoubleSide }));
  const steel = mat({ color: '#c8ccd2', metalness: 0.9, roughness: 0.3 }), wheel = mat({ color: '#f4efe0', roughness: 0.35 }), core = mat({ color: '#e4572e', roughness: 0.4 });
  const wheels = [];
  for (const z of [-0.24, 0.24]) {
    add(new THREE.BoxGeometry(0.07, 0.014, 0.075), steel, [0, 0.08, z]); add(new THREE.BoxGeometry(0.045, 0.035, 0.035), steel, [0, 0.059, z]);
    add(new THREE.CylinderGeometry(0.011, 0.011, 0.19, 8), steel, [0, 0.038, z], [0, 0, Math.PI / 2]);
    for (const x of [-0.092, 0.092]) {
      const spin = new THREE.Group(); spin.position.set(x, 0.036, z); deck.add(spin); wheels.push(spin);
      add(new THREE.CylinderGeometry(0.036, 0.036, 0.04, 20), wheel, [0, 0, 0], [0, 0, Math.PI / 2], spin);
      add(new THREE.BoxGeometry(0.043, 0.036, 0.012), core, [0, 0, 0], [0, 0, 0], spin);
    }
  }
  return {
    root: board,
    set(pose, roll, spin) { board.position.set(0, pose.lift + 0.06, 0); deck.position.set(0, -0.06, 0); board.rotation.set(pose.pitch, pose.yaw, pose.roll, 'YXZ'); for (const w of wheels) w.rotation.x = spin; },
    dispose() { board.parent?.remove(board); board.traverse((o) => o.geometry?.dispose()); owned.forEach((m) => m.dispose()); art.dispose(); },
  };
}

/* A neighbour standing about; arms go up when something good happens nearby. */
function skateBystander(p, clock, cheer) {
  const sway = Math.sin(clock * 1.7 + p * 2.1) * 0.012, pelvis = [sway, 0.93, 0], chest = [sway * 1.6, 1.23, 0.01], neck = [sway * 2, 1.46, 0.015], across = [1, 0, 0];
  const pose = { pelvis, chest, neck, head: [sway * 2, 1.62, 0.025], across, hipsAcross: across, facing: [0, 0, 1], look: skateUnit([Math.sin(clock * 0.6 + p) * 0.35, -0.08, 1]) };
  for (const [s, x] of [['L', -1], ['R', 1]]) {
    pose[`hip${s}`] = [sway + x * 0.1, 0.93, 0]; pose[`sh${s}`] = [sway * 2 + x * 0.19, 1.39, 0.01];
    [pose[`knee${s}`], pose[`ankle${s}`]] = skateIk(pose[`hip${s}`], [x * 0.14, 0.085, 0], 0.45, 0.43, [0, 0, 1]);
    const rest = [x * 0.27, 0.84, 0.05], up = [x * (0.42 + Math.sin(clock * 9 + p) * 0.08), 1.82, 0.12], hip = [x * 0.16, 1.0, 0.1];
    const target = skateLerp(p % 3 === 1 && x > 0 ? hip : rest, up, p % 2 || x < 0 ? cheer : cheer * 0.4);
    [pose[`elbow${s}`], pose[`wrist${s}`]] = skateIk(pose[`sh${s}`], target, 0.3, 0.28, [x, -0.3, -0.6]);
    pose[`toe${s}`] = skateUnit([x * 0.25, 0, 1]);
  }
  pose.stand = { time: clock + p * 1.7, cheer };
  return pose;
}

/* ---------------------------------------------------------------- sound and screen */

function skateSound() {
  let ctx = null, roll = null, grind = null, wind = null, master = null, hiss = null, gone = false;
  const wake = () => {
    if (gone) return;
    if (!ctx) {
      const Make = globalThis.AudioContext || globalThis.webkitAudioContext; if (!Make) return;
      ctx = new Make(); master = ctx.createGain(); master.gain.value = 0.7; const limit = ctx.createDynamicsCompressor(); master.connect(limit); limit.connect(ctx.destination);
      hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const data = hiss.getChannelData(0); let seed = 7, low = 0;
      for (let i = 0; i < data.length; i += 1) { seed = (seed * 48271) % 2147483647; const white = seed / 1073741824 - 1; low = (low + white * 0.06) / 1.02; data[i] = white * 0.45 + low * 2; }
      const loop = (type, frequency, q) => { const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), level = ctx.createGain(); source.buffer = hiss; source.loop = true; filter.type = type; filter.frequency.value = frequency; filter.Q.value = q; level.gain.value = 0; source.connect(filter); filter.connect(level); level.connect(master); source.start(); return { filter, level }; };
      roll = loop('lowpass', 500, 1); grind = loop('bandpass', 3100, 7); wind = loop('bandpass', 700, 0.5);
    }
    if (ctx.state === 'suspended') ctx.resume();
  };
  const burst = (type, frequency, loud, long, when = 0) => {
    if (!ctx) return;
    const at = ctx.currentTime + when, source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), level = ctx.createGain();
    source.buffer = hiss; filter.type = type; filter.frequency.value = frequency; level.gain.setValueAtTime(loud, at); level.gain.exponentialRampToValueAtTime(0.001, at + long);
    source.connect(filter); filter.connect(level); level.connect(master); source.start(at, (frequency % 700) / 500, long + 0.05);
  };
  const tone = (from, to, loud, long, when = 0, type = 'sine') => {
    if (!ctx) return;
    const at = ctx.currentTime + when, o = ctx.createOscillator(), level = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(to, at + long);
    level.gain.setValueAtTime(loud, at); level.gain.exponentialRampToValueAtTime(0.001, at + long); o.connect(level); level.connect(master); o.start(at); o.stop(at + long + 0.05);
  };
  return {
    wake,
    ride(speed, rolling, grinding, clock) {
      if (!ctx) return;
      const fast = Math.min(1, speed / 20), set = (param, value) => param.setTargetAtTime(value, ctx.currentTime, 0.05);
      // Wheels clack over the joints between bricks.
      set(roll.level.gain, rolling ? fast ** 0.7 * (0.26 + 0.09 * Math.sin(clock * speed * 7)) : 0); set(roll.filter.frequency, 220 + fast * 900);
      set(grind.level.gain, grinding ? 0.22 : 0); set(grind.filter.frequency, 2300 + fast * 1500 + Math.sin(clock * 47) * 250);
      set(wind.level.gain, fast * fast * 0.16); set(wind.filter.frequency, 450 + fast * 1300);
    },
    event(e) {
      if (e.type === 'pop') { burst('highpass', 1800, 0.35, 0.05); tone(260, 120, 0.3, 0.08, 0, 'triangle'); }
      else if (e.type === 'land') { burst('lowpass', 900, 0.5, 0.13); tone(150, 50, 0.35, 0.14); burst('highpass', 2500, 0.2, 0.05, 0.03); }
      else if (e.type === 'grind') { burst('bandpass', 2600, 0.5, 0.1); tone(900, 700, 0.12, 0.12, 0, 'square'); }
      else if (e.type === 'trick') { tone(520, 780, 0.1, 0.09, 0, 'triangle'); tone(780, 1040, 0.08, 0.1, 0.06, 'triangle'); }
      else if (e.type === 'bank') [523, 659, 784, 1047].slice(0, 2 + Math.min(2, e.times)).forEach((f, i) => tone(f, f, 0.12, 0.22, i * 0.07, 'triangle'));
      else if (e.type === 'bail') { burst('lowpass', 1200, 0.8, 0.35); tone(120, 35, 0.6, 0.35); burst('bandpass', 900, 0.4, 0.25, 0.18); tone(320, 90, 0.12, 0.6, 0.1, 'sawtooth'); }
      else if (e.type === 'cone') { burst('bandpass', 700, 0.4, 0.12); tone(240, 160, 0.2, 0.1, 0, 'square'); }
      else if (e.type === 'finish') [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, 0.14, 0.4, i * 0.12, 'triangle'));
    },
    dispose() { gone = true; ctx?.close?.(); ctx = null; },
  };
}

function skateHud(parent) {
  if (typeof document === 'undefined') return null;
  const root = document.createElement('div');
  root.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:5;color:#fff;font-family:"Avenir Next","Segoe UI",system-ui,sans-serif;text-shadow:0 2px 10px rgba(10,20,40,.65)';
  const piece = (css, into = root) => { const el = document.createElement('div'); el.style.cssText = css; into.appendChild(el); return el; };
  const panel = 'position:absolute;background:linear-gradient(135deg,rgba(14,24,40,.72),rgba(14,24,40,.4));border:1px solid rgba(255,255,255,.16);border-radius:14px;padding:10px 16px;';
  const left = piece(`${panel}left:18px;top:16px;min-width:200px`);
  piece('font-size:11px;letter-spacing:.22em;opacity:.75', left).textContent = 'SCORE';
  const score = piece('font-size:34px;font-weight:900;font-style:italic;line-height:1.1;font-variant-numeric:tabular-nums', left);
  piece('font-size:10px;letter-spacing:.2em;opacity:.75;margin-top:6px', left).textContent = 'SPECIAL';
  const track = piece('height:9px;width:190px;border-radius:5px;background:rgba(255,255,255,.18);overflow:hidden;margin-top:3px', left), meter = piece('height:100%;width:0%', track);
  const ready = piece('font-size:12px;font-weight:800;color:#ffd23f;height:16px;margin-top:2px', left);
  const right = piece(`${panel}right:18px;top:16px;text-align:right;min-width:190px`);
  const speed = piece('font-size:44px;font-weight:900;font-style:italic;line-height:1;font-variant-numeric:tabular-nums', right);
  piece('font-size:11px;letter-spacing:.22em;opacity:.75', right).textContent = 'MPH';
  const left2 = piece('font-size:15px;font-weight:700;margin-top:8px', right);
  const way = piece('height:6px;border-radius:3px;background:rgba(255,255,255,.18);margin-top:5px;overflow:hidden', right), gone = piece('height:100%;width:0%;background:linear-gradient(90deg,#2ee6c5,#ffd23f)', way);
  const combo = piece('position:absolute;left:0;right:0;bottom:15%;text-align:center');
  const names = piece('font-size:21px;font-weight:800;font-style:italic;padding:0 8vw', combo), sum = piece('font-size:34px;font-weight:900;color:#ffd23f', combo);
  const balance = piece('position:absolute;left:50%;top:63%;width:220px;height:12px;margin-left:-110px;border-radius:7px;background:linear-gradient(90deg,#e8442f,#ffd23f 25%,#2ee68a 50%,#ffd23f 75%,#e8442f);display:none;border:2px solid rgba(255,255,255,.8)');
  const needle = piece('position:absolute;top:-6px;width:6px;height:24px;margin-left:-3px;border-radius:3px;background:#fff;box-shadow:0 0 8px #000', balance);
  const note = piece('position:absolute;left:0;right:0;top:21%;text-align:center;font-size:40px;font-weight:900;font-style:italic;white-space:pre-line');
  const hints = piece('position:absolute;left:0;right:0;bottom:12px;text-align:center;font-size:12.5px;font-weight:600;line-height:2');
  const key = (k, what) => `<span style="white-space:nowrap;margin:0 7px"><b style="background:rgba(255,255,255,.92);color:#15233a;border-radius:5px;padding:2px 7px;margin-right:5px;text-shadow:none">${k}</b>${what}</span>`;
  hints.innerHTML = `${key('W', 'push')}${key('S', 'brake')}${key('A D', 'carve / spin / balance')}${key('SPACE', 'hold and release: ollie')}${key('J', 'kickflip (+S 360)')}${key('K', 'heelflip (+S shove)')}${key('L', 'grab')}${key('F', 'special')}${key('R', 'restart')}<br>Ollie onto a rail or ledge to grind it`;
  (parent || document.body).appendChild(root);
  let shown = 0, flash = 0;
  return {
    root,
    say(text, colour = '#ffffff', long = 1.6) { note.textContent = text; note.style.color = colour; flash = long; },
    show(state, course, dt) {
      shown += (state.score - shown) * Math.min(1, dt * 8); if (Math.abs(state.score - shown) < 2) shown = state.score;
      score.textContent = Math.round(shown).toLocaleString('en-US');
      meter.style.width = `${state.special * 100}%`; meter.style.background = state.special >= 1 ? '#ffd23f' : 'linear-gradient(90deg,#2ee6c5,#4aa8ff)';
      ready.textContent = state.special >= 1 ? 'READY: press F in the air' : '';
      speed.textContent = String(Math.round(state.v * 2.23694));
      left2.textContent = `${Math.max(0, Math.round(course.long - state.s))} m to the bottom`;
      gone.style.width = `${skateClamp(state.s / course.long, 0, 1) * 100}%`;
      const c = skateCombo(state), live = state.grind ? [...state.combo, { name: state.grind.name, points: state.grind.points }] : state.combo;
      names.textContent = live.slice(-6).map((t) => t.name).join('  +  ');
      sum.textContent = live.length ? `${Math.round(c.points + (state.grind ? state.grind.points : 0)).toLocaleString('en-US')}  x ${Math.max(1, Math.min(12, live.length))}` : '';
      balance.style.display = state.grind ? 'block' : 'none';
      if (state.grind) needle.style.left = `${50 - state.grind.lean * 50}%`;
      if (flash > 0 && (flash -= dt) <= 0) note.textContent = '';
    },
    dispose() { root.remove(); },
  };
}

const SKATE_KEYS = { KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right', KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', Space: 'jump', KeyJ: 'flip', KeyK: 'heel', KeyL: 'grab', KeyF: 'special' };

/**
 * The whole game. const run = skateRun(THREE, { renderer, scene, camera, seed, hour }); each frame run.update(dt) then
 * run.render(). It reads the keyboard itself; update(dt, { left, right, up, down, jump, flip, heel, grab, special })
 * adds touch or pad input. hour 6 to 20 sets the sun. quality 0 is lighter. GLTFLoader swaps in finer parked cars.
 * Gives { state, course, update, render, restart, dispose }.
 */
function skateRun(THREE, { renderer, scene, camera, seed = 7, hour = 15, quality = 1, hud = true, sound = true, parent, GLTFLoader, carBase, who: rideAs = 'Male_Adult_01' } = {}) {
  const course = skateCourse(seed), height = course.height;
  const before = renderer && { tone: renderer.toneMapping, exposure: renderer.toneMappingExposure };
  if (renderer) { renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02; if (quality < 1) renderer.setPixelRatio(1); }
  // The sun: warm and low early and late, high and white at noon.
  const day = skateClamp((hour - 6) / 14, 0.04, 0.96), lift = Math.sin(day * Math.PI), warm = 1 - skateEase(0.35, 0.9, lift);
  const colour = (a, b) => `#${new THREE.Color(a).lerp(new THREE.Color(b), warm).getHexString()}`;
  const light = outdoorLight(THREE, {
    renderer, scene, reach: quality < 1 ? 20 : 28,
    mood: { sun: [Math.cos(day * Math.PI) * 0.6, 0.22 + lift * 0.75, 0.38], light: colour('#fff4df', '#ffb56a'), power: 3.3, top: colour('#2f6fc8', '#3f5a9a'), horizon: colour('#b4d6f0', '#ffcf9e'), ground: '#6a6458', fill: [colour('#bcd8ff', '#c8b4d8'), '#8a7258', 1.15], haze: colour('#b6d0e8', '#e2bca0'), glow: colour('#f2f0e0', '#ffc27a'), density: 0.0011 },
  });
  if (quality < 1) light.sun.shadow.mapSize.set(1024, 1024);
  const cameraWas = { fov: camera.fov, near: camera.near, far: camera.far };
  camera.near = 0.1; camera.far = 2600; camera.updateProjectionMatrix();

  const world = new THREE.Group(); scene.add(world);
  const materials = skateMaterials(THREE), batch = skateBatch(THREE, materials), sprigs = skateSprigs(THREE, materials, quality);
  batch.materials = materials;
  skateStreet(THREE, batch, sprigs, course, quality);
  const parked = skateProps(THREE, batch, course);
  const bay = skateBeyond(THREE, batch, course);
  const chunks = batch.flush(world);
  sprigs.flush(world);
  world.traverse((o) => { if (o.userData.sprig) chunks.push(o); });
  const carGroups = parked.map((car) => { const group = new THREE.Group(); car.own.flush(group); group.userData.s = car.s; world.add(group); return group; }), carMaterials = [];
  // The bay: rippled water that mirrors the sky.
  const ripple = skateCanvas(THREE, 256, 256, (g) => { g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256); const next = skateRandom(3); for (let i = 0; i < 500; i += 1) { const x = next() * 256, y = next() * 256, v = next() < 0.5 ? 210 : 50; g.fillStyle = `rgba(${v},${v},${v},0.45)`; for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) { g.beginPath(); g.ellipse(x + dx, y + dy, 4 + (i % 13), 2 + (i % 4), 0, 0, 6.29); g.fill(); } } }, { colour: false });
  const waves = skateRelief(THREE, ripple, 0.9); waves.repeat.set(90, 45); ripple.dispose();
  const water = new THREE.Mesh(new THREE.PlaneGeometry(3000, 1500), new THREE.MeshStandardMaterial({ color: '#2a6c86', roughness: 0.14, metalness: 0.55, normalMap: waves, envMapIntensity: 1.2 }));
  water.rotation.x = -Math.PI / 2; water.position.set(0, bay.sea, -(bay.shore + 750)); world.add(water);

  // Cones that can be sent flying.
  const coneParts = [[new THREE.ConeGeometry(0.14, 0.55, 14), '#ff6a1a', 0.3], [new THREE.CylinderGeometry(0.062, 0.092, 0.1, 14, 1, true), '#f6f4ee', 0.33], [new THREE.BoxGeometry(0.36, 0.05, 0.36), '#2b2c30', 0.025]].map(([g, c, y]) => [g, new THREE.MeshStandardMaterial({ color: c, roughness: 0.55 }), y]);
  const cones = course.things.filter((t) => t.kind === 'cone').map((thing) => {
    const group = new THREE.Group(); for (const [g, m, y] of coneParts) { const mesh = new THREE.Mesh(g, m); mesh.position.y = y; mesh.castShadow = true; group.add(mesh); }
    const home = [skateCentre(thing.s) + thing.u, height(thing.s), -thing.s]; group.position.set(...home); world.add(group);
    return { thing, group, home, fly: null };
  });
  const tops = ['#3d7edb', '#f2c14e', '#7b4fb0', '#2a9d8f', '#d8486a', '#efe9da', '#46505e'], skins = ['#c98f68', '#8d5a3c', '#e8b898', '#a8714c', '#5e3d2a'], hairs = ['#2a1a10', '#6a4020', '#c89850', '#16120f', '#8a8580'];
  const people = course.things.filter((t) => t.kind === 'person').map((thing) => {
    const i = thing.tone, figure = skateFigure(THREE, { top: tops[i % 7], band: tops[(i + 3) % 7], pants: ['#35527a', '#3a3a40', '#8a7a5c', '#26303c'][i % 4], skin: skins[i % 5], hair: hairs[(i * 3) % 5], helmet: null, shoe: ['#eceae2', '#3a2a20', '#a83232'][i % 3], detail: false, who: PEOPLE_DRESSED[i % 7], stand: true, high: 1.64 + (i % 4) * 0.05 });
    const x = skateCentre(thing.s) + thing.u; figure.root.position.set(x, height(thing.s) + (skateHalf(thing.s) < 5.6 || Math.abs(thing.u) > skateHalf(thing.s) ? 0.1 : 0), -thing.s);
    figure.root.rotation.y = thing.u > 0 ? -1.2 : 1.2; figure.pose(skateBystander(i, 0, 0)); world.add(figure.root);
    return { thing, figure, i };
  });

  const rider = new THREE.Group(), tilt = new THREE.Group(), body = skateFigure(THREE, { who: rideAs }), board = skateBoard(THREE);
  tilt.add(body.root, board.root); rider.add(tilt); scene.add(rider);
  // Sparks off the trucks while grinding, and dust on hard landings.
  const count = 90, spot = new Float32Array(count * 3), speeds = new Float32Array(count * 3), ages = new Float32Array(count).fill(9);
  const sparkGeometry = new THREE.BufferGeometry(); sparkGeometry.setAttribute('position', new THREE.BufferAttribute(spot, 3));
  const sparks = new THREE.Points(sparkGeometry, new THREE.PointsMaterial({ color: '#ffc24a', size: 0.055, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); sparks.frustumCulled = false; scene.add(sparks);
  const chance = skateRandom(seed + 99);
  let spark = 0;
  const emit = (x, y, z, amount, speed) => { for (let i = 0; i < amount; i += 1) { spark = (spark + 1) % count; spot.set([x, y, z], spark * 3); speeds.set([(chance() - 0.5) * 2.4, chance() * 2.2, speed * (0.2 + chance() * 0.5)], spark * 3); ages[spark] = 0; } };

  const screen = hud ? skateHud(parent) : null, audio = sound ? skateSound() : null;
  const held = {};
  let state = skateNew(), clock = 0, wheel = 0, cheer = 0, gone = false, shake = 0, yawSeen = 0, loadedCars = null;
  const eye = new THREE.Vector3(), target = new THREE.Vector3(), seen = new THREE.Vector3(), want = new THREE.Vector3();
  let settled = false;

  const restart = () => {
    state = skateNew(); settled = false; cheer = 0;
    for (const cone of cones) { cone.fly = null; cone.group.position.set(...cone.home); cone.group.rotation.set(0, 0, 0); }
    screen?.say('DROP IN', '#ffd23f', 1.4);
  };
  const down = (e) => { audio?.wake(); if (e.code === 'KeyR') { restart(); return; } const name = SKATE_KEYS[e.code]; if (name) { held[name] = true; if (e.cancelable) e.preventDefault(); } };
  const up = (e) => { const name = SKATE_KEYS[e.code]; if (name) held[name] = false; };
  const blur = () => { for (const k of Object.keys(held)) held[k] = false; };
  const touch = () => audio?.wake();
  globalThis.addEventListener?.('keydown', down); globalThis.addEventListener?.('keyup', up); globalThis.addEventListener?.('blur', blur); globalThis.addEventListener?.('pointerdown', touch);

  if (GLTFLoader) carFleet(THREE, GLTFLoader, { cars: ['coupe72', 'evsedan24', 'hatch79', 'wagon79'], far: true, ...(carBase ? { base: carBase } : {}) }).then((fleet) => {
    if (gone) return;
    loadedCars = fleet;
    const welded = new Map(), paints = new Map();
    const glass = new THREE.MeshStandardMaterial({ color: '#2a3c4c', roughness: 0.05, metalness: 0.8, envMapIntensity: 1.6 });
    const rest = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.4 });
    carMaterials.push(glass, rest);
    parked.forEach((car, i) => {
      const id = fleet.ids[i % fleet.ids.length];
      if (!welded.has(id)) welded.set(id, skateWeld(THREE, fleet.make(undefined, id)));
      if (!paints.has(car.colour)) { const paint = new THREE.MeshStandardMaterial({ color: car.colour, roughness: 0.16, metalness: 0.45, envMapIntensity: 1.4 }); paints.set(car.colour, paint); carMaterials.push(paint); }
      const holder = new THREE.Group();
      for (const part of welded.get(id)) { const mesh = new THREE.Mesh(part.geometry, part.kind === 'paint' ? paints.get(car.colour) : part.kind === 'glass' ? glass : rest); mesh.castShadow = part.kind !== 'glass'; mesh.rotation.y = Math.PI; holder.add(mesh); }
      car.frame.decompose(holder.position, holder.quaternion, holder.scale); holder.userData.s = car.s; world.add(holder); world.remove(carGroups[i]); carGroups[i].traverse((o) => o.geometry?.dispose()); carGroups[i] = holder;
    });
  }).catch(() => { /* the cars made in code stay */ });

  function place(dt) {
    const s = state.s, x = skateCentre(s) + state.u, ground = height(s), slope = Math.atan(skateGrade(s));
    const bend = Math.atan((skateCentre(s + 0.7) - skateCentre(s - 0.7)) / 1.4);
    // Forward is -z, so a turn to the right is a negative turn about y.
    const yaw = -(bend + state.yaw);
    yawSeen += Math.atan2(Math.sin(yaw - yawSeen), Math.cos(yaw - yawSeen)) * Math.min(1, dt * 14);
    if (!settled) yawSeen = yaw;
    rider.position.set(x, ground + state.h, -s);
    rider.rotation.set(0, yawSeen, 0);
    const pose = skatePose(state, clock);
    const carve = state.air || state.grind || state.bail > 0 ? 0 : -state.yaw * Math.min(1, state.v / 9) * 0.45;
    const flipping = state.flip?.kind === 'special' ? skateClamp(state.flip.t / SKATE_FLIPS.special.long, 0, 1) : 0;
    tilt.rotation.set(-slope * (state.air ? 0.3 : 1) + flipping * Math.PI * 2, 0, carve, 'YXZ');
    tilt.position.set(0, flipping ? Math.sin(flipping * Math.PI) * 0.35 : 0, 0);
    // Turning about the hips, not the feet, for the flip.
    if (flipping) { tilt.position.y += 0.8 * (1 - Math.cos(flipping * Math.PI * 2)); tilt.position.z -= 0.8 * Math.sin(flipping * Math.PI * 2); }
    body.root.rotation.y = state.air ? -state.spin : state.switched ? Math.PI : 0;
    board.root.rotation.set(0, 0, 0);
    body.pose(pose);
    board.set(pose.board, 0, wheel);
    board.root.rotation.y += state.air ? -state.spin : state.switched ? Math.PI : 0;
    board.root.position.z = -(pose.slip || 0);
  }

  function look(dt) {
    const s = state.s, back = state.bail > 0 ? 4.4 : 3.3 + state.v * 0.03;
    const behind = s - back;
    want.set(skateCentre(behind) * 0.75 + (skateCentre(s) + state.u) * 0.25 + state.u * 0.5 + 0.95, Math.max(height(behind) + 1.15, height(s) + 1.75 + state.h * 0.6), -behind);
    target.set(skateCentre(s + 4) * 0.6 + (skateCentre(s) + state.u) * 0.4, height(s + 4) + 1.05 + state.h * 0.75, -(s + 4));
    if (!settled) { eye.copy(want); seen.copy(target); settled = true; }
    const soft = 1 - Math.exp(-dt * 7);
    eye.x += (want.x - eye.x) * soft; eye.y += (want.y - eye.y) * soft; eye.z = want.z;
    seen.x += (target.x - seen.x) * soft; seen.y += (target.y - seen.y) * soft; seen.z = target.z;
    shake *= Math.exp(-dt * 7);
    camera.position.set(eye.x + Math.sin(clock * 61) * shake, eye.y + Math.sin(clock * 47) * shake, eye.z);
    camera.lookAt(seen);
    const fov = 60 + Math.min(1, state.v / 20) * 16;
    camera.fov += (fov - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix();
    light.follow({ x: rider.position.x, z: rider.position.z - 9 });
    const floor = height(s + 9);
    light.sun.position.y += floor; light.sun.target.position.y = floor; light.sun.target.updateMatrixWorld();
  }

  const api = {
    get state() { return state; }, course, camera, rider, world,
    get cars() { return loadedCars; },
    restart,
    update(dt = 1 / 60, input = {}) {
      if (gone) return [];
      dt = skateClamp(dt, 0, 0.1); clock += dt;
      const asked = { ...input }; for (const name of Object.values(SKATE_KEYS)) asked[name] = Boolean(held[name] || input[name]);
      // Small steps, so fast riding never skips past a rail.
      const events = [], parts = Math.max(1, Math.ceil(dt / (1 / 90)));
      for (let i = 0; i < parts; i += 1) events.push(...skateStep(state, asked, dt / parts, course));
      for (const e of events) {
        audio?.event(e);
        if (e.type === 'bail') { shake = 0.12; screen?.say(`BAIL\n${e.why}`, '#ff6a50', 2); cheer = 0; }
        if (e.type === 'land') { shake = Math.min(0.06, e.hard * 0.05); emit(rider.position.x, rider.position.y + 0.05, rider.position.z, 8, -state.v * 0.4); }
        if (e.type === 'bank') { cheer = 1.8; screen?.say(`+${e.total.toLocaleString('en-US')}`, '#ffd23f', 1.3); }
        if (e.type === 'trick') cheer = Math.max(cheer, 1);
        if (e.type === 'cone') { const cone = cones.find((c) => c.thing === e.thing); if (cone) cone.fly = { v: [(cone.home[0] - rider.position.x) * 5 + chance() - 0.5, 3.4, -state.v * 1.1], t: 0 }; }
        if (e.type === 'finish') screen?.say(`BOTTOM OF THE HILL\n${e.score.toLocaleString('en-US')} points in ${e.time.toFixed(1)} s\nPress R to ride again`, '#ffffff', 1e9);
      }
      wheel += (state.air ? 6 : state.v / 0.036) * dt;
      place(dt); look(dt);
      for (const cone of cones) if (cone.fly) {
        const f = cone.fly; f.t += dt; f.v[1] -= 11 * dt;
        const g = cone.group; g.position.x += f.v[0] * dt; g.position.y += f.v[1] * dt; g.position.z += f.v[2] * dt; g.rotation.x -= dt * 7; g.rotation.z += dt * 4;
        const floor = height(-g.position.z) + 0.14;
        if (g.position.y < floor) { g.position.y = floor; f.v = [f.v[0] * 0.5, -f.v[1] * 0.35, f.v[2] * 0.5]; if (f.t > 1) { g.rotation.set(Math.PI / 2, 0, g.rotation.z); cone.fly = null; } }
      }
      // Only what is near enough to be made out is drawn.
      for (const mesh of chunks) { const far = -mesh.userData.z - state.s; mesh.visible = mesh.userData.fine ? far > -55 && far < (quality < 1 ? 70 : 100) : mesh.userData.sprig ? far > -60 && far < (quality < 1 ? 110 : 170) : true; }
      for (const car of carGroups) { const far = car.userData.s - state.s; car.visible = far > -20 && far < 120; }
      for (const cone of cones) { const far = cone.thing.s - state.s; cone.group.visible = far > -12 && far < 70; }
      cheer = Math.max(0, cheer - dt);
      for (const person of people) {
        const far = person.thing.s - state.s;
        person.figure.root.visible = far > -12 && far < 55;
        if (far > -8 && far < 28 && person.figure.root.visible) person.figure.pose(skateBystander(person.i, clock, Math.min(1, cheer) * (far < 18 ? 1 : 0)));
      }
      if (state.grind) emit(rider.position.x, rider.position.y + 0.04, rider.position.z + 0.2, 3, state.v);
      for (let i = 0; i < count; i += 1) {
        ages[i] += dt;
        if (ages[i] > 0.4) { spot[i * 3 + 1] = -9999; continue; }
        speeds[i * 3 + 1] -= 9 * dt; spot[i * 3] += speeds[i * 3] * dt; spot[i * 3 + 1] += speeds[i * 3 + 1] * dt; spot[i * 3 + 2] += speeds[i * 3 + 2] * dt - state.v * dt * 0.7;
      }
      sparkGeometry.attributes.position.needsUpdate = true;
      waves.offset.x += dt * 0.012; waves.offset.y += dt * 0.02;
      audio?.ride(state.v, !state.air && !state.grind && state.bail <= 0, Boolean(state.grind), clock);
      screen?.show(state, course, dt);
      return events;
    },
    render() { renderer.render(scene, camera); },
    dispose() {
      gone = true;
      globalThis.removeEventListener?.('keydown', down); globalThis.removeEventListener?.('keyup', up); globalThis.removeEventListener?.('blur', blur); globalThis.removeEventListener?.('pointerdown', touch);
      screen?.dispose(); audio?.dispose(); body.dispose(); board.dispose(); people.forEach((p) => p.figure.dispose());
      scene.remove(world, rider, sparks); world.traverse((o) => o.geometry?.dispose()); sparkGeometry.dispose(); sparks.material.dispose();
      for (const m of [...Object.values(materials), ...carMaterials, water.material, ...coneParts.map((c) => c[1])]) if (m?.isMaterial) { m.map?.dispose(); m.normalMap?.dispose(); m.dispose(); }
      light.dispose();
      if (before) { renderer.toneMapping = before.tone; renderer.toneMappingExposure = before.exposure; }
      Object.assign(camera, cameraWas); camera.updateProjectionMatrix();
    },
  };
  screen?.say('DROP IN', '#ffd23f', 1.4);
  api.update(0);
  return api;
}

export { skateRun };
// For tests only: not part of what an app imports.
export { skateCourse, skateNew, skateStep, skateCombo, skatePose, skateIk, skateCentre, skateHalf, skateGrade };
