/*
 * A whole space combat game in one call: original greebled fighters and a dreadnought with lit windows, a cloudy
 * planet with an atmosphere rim, a ringed giant, a painted nebula, an asteroid field, lasers, homing missiles,
 * shields, explosions, waves of enemy pilots, lock-on, radar, HUD, synth sound, keyboard, mouse and touch, chase and
 * cockpit views, win and lose. The rules run without three.js; the pictures only read them.
 *
 * const game = spaceBattle(THREE, { renderer, scene, camera, seed: 7, waves: 3 });
 * renderer.setAnimationLoop(() => { game.update(clock.getDelta()); game.render(); });
 *
 * Hull plating, greeble and window ideas after a1studmuffin/SpaceshipGenerator (MIT); the code here is Xroga's own.
 */

import { craft } from './craft.js';
import { cinematicFrame } from './effects.js';

/* ---------- plain sums ---------- */

function spaceRandom(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const spaceAdd = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const spaceSub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const spaceScale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const spaceDot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const spaceCross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const spaceLong = (a) => Math.hypot(a[0], a[1], a[2]);
const spaceUnit = (a) => { const l = spaceLong(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const spaceClamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/* Turns held as [x, y, z, w]. */
function spaceSpin(axis, angle) { const s = Math.sin(angle / 2); return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)]; }
function spaceTimes(a, b) {
  const q = [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
  const l = Math.hypot(...q) || 1;
  return q.map((v) => v / l);
}
function spaceTurn(q, v) {
  const t = spaceScale(spaceCross(q, v), 2);
  return spaceAdd(spaceAdd(v, t, q[3]), spaceCross(q, t));
}
/** The same vector seen from inside the turn. */
const spaceUnturn = (q, v) => spaceTurn([-q[0], -q[1], -q[2], q[3]], v);

/** Turns a heading towards a wanted one by no more than step radians. */
function spaceSteer(from, to, step) {
  const c = spaceClamp(spaceDot(from, to), -1, 1), angle = Math.acos(c);
  if (angle <= step || angle < 1e-4) return [...to];
  let side = spaceSub(to, spaceScale(from, c));
  if (spaceLong(side) < 1e-5) side = spaceCross(from, Math.abs(from[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]);
  side = spaceUnit(side);
  return spaceUnit(spaceAdd(spaceScale(from, Math.cos(step)), side, Math.sin(step)));
}

/** Where to aim so that a shot of this speed meets a target that keeps flying as it is. */
function spaceLead(from, to, velocity, speed) {
  const d = spaceSub(to, from), a = spaceDot(velocity, velocity) - speed * speed, b = 2 * spaceDot(d, velocity), c = spaceDot(d, d);
  let t = 0;
  if (Math.abs(a) < 1e-6) t = b < 0 ? -c / b : 0;
  else {
    const root = Math.sqrt(Math.max(0, b * b - 4 * a * c)), one = (-b - root) / (2 * a), two = (-b + root) / (2 * a);
    t = Math.min(one > 0 ? one : Infinity, two > 0 ? two : Infinity);
  }
  return Number.isFinite(t) && t > 0 ? spaceAdd(to, velocity, Math.min(t, 6)) : [...to];
}

/** Does the line from a to b pass within radius of the middle? */
function spaceCrosses(a, b, middle, radius) {
  const d = spaceSub(b, a), m = spaceSub(middle, a), long = spaceDot(d, d), t = long ? spaceClamp(spaceDot(m, d) / long, 0, 1) : 0;
  return spaceLong(spaceSub(m, spaceScale(d, t))) <= radius;
}

/** The shield takes a blow first; what is left goes to the hull. */
function spaceHurt(who, amount) {
  const soaked = Math.min(who.shield || 0, amount);
  who.shield = (who.shield || 0) - soaked;
  who.hull -= amount - soaked;
  who.calm = 0;
  return who.hull <= 0;
}

/* ---------- the dreadnought, the field and the waves ---------- */

/* Hull pieces from bow (-z) to stern: z from and to, width and height at each end, height of the middle. */
const SPACE_HULL = [
  [-360, -250, 26, 14, 62, 30, -4], [-250, -120, 62, 30, 120, 48, -2], [-120, -100, 96, 36, 96, 36, -2], [-100, 70, 140, 56, 168, 62, 0],
  [70, 92, 120, 40, 120, 40, 0], [92, 250, 190, 70, 216, 78, 0], [250, 318, 216, 78, 150, 62, 0], [318, 340, 120, 50, 120, 50, 0],
];
const SPACE_TOWER = [
  [-200, -90, 24, 12, 34, 20, 24], [-60, 60, 54, 18, 70, 24, 36], [100, 240, 110, 26, 120, 30, 50], [140, 228, 62, 30, 70, 34, 76],
  [168, 214, 30, 22, 34, 24, 102], [172, 204, 92, 14, 92, 14, 118], [-40, 180, 44, 22, 60, 26, -38],
];
const SPACE_CAPITAL = { at: [330, -60, -1050], yaw: 1.08 };
const SPACE_TURRETS = [[-24, 27, -210], [24, 27, -210], [-58, 29, -40], [58, 29, -40], [-78, 37, 120], [78, 37, 120], [-70, 38, 230], [70, 38, 230], [-40, -31, -60], [40, -36, 140]];
const SPACE_CORES = [[0, 58, 0], [-112, 0, 160], [112, 0, 160]];

const SPACE_HEEL = spaceSpin([0, 1, 0], SPACE_CAPITAL.yaw);
const SPACE_SOLIDS = SPACE_HULL.concat(SPACE_TOWER);
const spaceFromShip = (p) => spaceAdd(SPACE_CAPITAL.at, spaceTurn(SPACE_HEEL, p));
const spaceIntoShip = (p) => spaceUnturn(SPACE_HEEL, spaceSub(p, SPACE_CAPITAL.at));

/** Whether a point (in the world) is inside the hull, grown by margin; gives the nearest way out, or null. */
function spaceInHull(point, margin = 0) {
  // Far from the ship is the common case, answered without turning anything.
  if (Math.abs(point[0] - SPACE_CAPITAL.at[0]) > 460 + margin || Math.abs(point[2] - SPACE_CAPITAL.at[2]) > 460 + margin || Math.abs(point[1] - SPACE_CAPITAL.at[1]) > 140 + margin) return null;
  const p = spaceIntoShip(point);
  if (Math.abs(p[0]) > 130 + margin || Math.abs(p[1]) > 140 + margin || Math.abs(p[2]) > 370 + margin) return null;
  for (const [z0, z1, w0, h0, w1, h1, y] of SPACE_SOLIDS) {
    if (p[2] < z0 - margin || p[2] > z1 + margin) continue;
    const k = spaceClamp((p[2] - z0) / (z1 - z0), 0, 1), half = (w0 + (w1 - w0) * k) / 2 + margin, high = (h0 + (h1 - h0) * k) / 2 + margin;
    const x = p[0], up = p[1] - y;
    if (Math.abs(x) >= half || Math.abs(up) >= high) continue;
    const out = half - Math.abs(x) < high - Math.abs(up) ? [(Math.sign(x) || 1) * (half - Math.abs(x)), 0, 0] : [0, (Math.sign(up) || 1) * (high - Math.abs(up)), 0];
    return spaceTurn(SPACE_HEEL, out);
  }
  return null;
}

/** Rocks in two drifts and a loose scatter, none where the pilot starts or in the dreadnought. */
function spaceField(seed = 7, count = 420) {
  const next = spaceRandom(seed + 41), rocks = [], drifts = [[-520, -70, -620, 380], [420, 130, 420, 430], [-200, -240, -1500, 520]];
  let tries = 0;
  while (rocks.length < count && tries < count * 4) {
    tries += 1;
    const [x, y, z, r] = drifts[rocks.length % 3], a = next() * Math.PI * 2, out = next() ** 0.7 * r;
    const at = [x + Math.cos(a) * out * 1.4, y + (next() - 0.5) * r * 0.45, z + Math.sin(a) * out];
    const size = 1.5 + next() ** 4 * 30 + (next() < 0.02 ? 25 : 0);
    if (spaceLong(at) < 120 + size || spaceInHull(at, size + 60)) continue;
    rocks.push({ at, size, turn: [next() * 6.3, next() * 6.3, next() * 6.3], spin: (next() - 0.5) * 0.4, kind: rocks.length % 4 });
  }
  return rocks;
}

/** Wave number n (from 1): where its fighters jump in and how sharp they are. */
function spaceWave(n, seed = 7) {
  const next = spaceRandom(seed * 131 + n * 17), count = Math.min(10, 2 + n * 2), skill = Math.min(1, 0.35 + n * 0.15);
  return Array.from({ length: count }, (_, i) => ({
    at: [(next() - 0.5) * 420 + (i % 2 ? 60 : -60), (next() - 0.5) * 180, -520 - next() * 320],
    skill: spaceClamp(skill + (next() - 0.5) * 0.2, 0.2, 1), delay: i * 0.25, ace: n > 1 && i === 0,
  }));
}

/** Missiles lock after holding the mark for a second; the hold drains twice as fast. */
function spaceLock(held, onTarget, dt) { return spaceClamp(held + (onTarget ? dt : -dt * 2), 0, 1.1); }

function spaceNew({ seed = 7, waves = 3 } = {}) {
  const next = spaceRandom(seed + 3);
  return {
    seed, waves: spaceClamp(Math.floor(waves), 1, 12), wave: 0, rest: 2.2, time: 0, score: 0, kills: 0, result: null, over: 0, next, serial: 1,
    player: { pos: [0, 0, 0], q: [0, 0, 0, 1], speed: 45, throttle: 0.5, boost: 1, boosting: false, hull: 100, shield: 100, calm: 9, missiles: 8, reload: 0, cool: 0, gun: 0, rocket: 0, turn: [0, 0, 0] },
    enemies: [], bolts: [], missiles: [], rocks: spaceField(seed), target: null, lock: 0,
    turrets: SPACE_TURRETS.map((p, i) => ({ id: `turret${i}`, kind: 'turret', pos: spaceFromShip(p), hull: 60, cool: 2 + next() * 4, radius: 9 })),
    cores: SPACE_CORES.map((p, i) => ({ id: `core${i}`, kind: 'core', pos: spaceFromShip(p), hull: 220, radius: 15 })),
    exposed: false,
  };
}

/**
 * What one enemy pilot does now: approach, attack, break away, come round again.
 * Returns the heading it wants, the speed and whether it shoots.
 */
function spaceBrain(enemy, player, dt, next = Math.random) {
  const to = spaceSub(player.pos, enemy.pos), far = spaceLong(to), ahead = spaceDot(enemy.dir, spaceUnit(to));
  enemy.mind -= dt;
  if (enemy.mode === 'approach' && far < 320) { enemy.mode = 'attack'; enemy.mind = 5 + next() * 4; }
  else if (enemy.mode === 'attack' && (far < 55 || enemy.mind <= 0 || enemy.struck > 1)) {
    enemy.mode = 'break'; enemy.mind = 1.6 + next() * 1.6; enemy.struck = 0;
    const side = spaceUnit(spaceCross(spaceUnit(to), spaceUnit([next() - 0.5, next() - 0.5, next() - 0.5])));
    enemy.away = spaceUnit(spaceAdd(side, spaceUnit(to), -0.4));
  } else if (enemy.mode === 'break' && enemy.mind <= 0) { enemy.mode = 'approach'; enemy.mind = 8; }
  if (enemy.mode === 'approach' && far > 900) enemy.mode = 'approach';
  let want, speed;
  if (enemy.mode === 'break') { want = enemy.away; speed = 74; }
  else {
    const forward = spaceTurn(player.q, [0, 0, -1]);
    const aim = spaceLead(enemy.pos, player.pos, spaceScale(forward, player.speed * enemy.skill), 260);
    want = spaceUnit(spaceSub(aim, enemy.pos));
    speed = enemy.mode === 'approach' ? 78 : spaceClamp(far * 0.3, 34, 62);
  }
  const shoot = enemy.mode === 'attack' && far < 340 && ahead > 0.965;
  return { want, speed, shoot };
}

function spaceSpawn(state) {
  state.wave += 1;
  for (const one of spaceWave(state.wave, state.seed)) {
    const forward = spaceTurn(state.player.q, [0, 0, -1]);
    const at = spaceAdd(state.player.pos, spaceTurn(state.player.q, one.at));
    const push = spaceInHull(at, 40);
    state.enemies.push({ id: `foe${state.serial++}`, kind: 'fighter', pos: push ? spaceAdd(at, [0, 180, 0]) : at, dir: spaceScale(forward, -1), speed: 60, hull: one.ace ? 80 : 34, shield: one.ace ? 40 : 0, mode: 'approach', mind: 8, struck: 0, away: [1, 0, 0], skill: one.skill, ace: one.ace, cool: 1 + one.delay, bank: 0, radius: one.ace ? 8 : 6.5, age: -one.delay });
  }
}

/** Everything that can be locked on to. */
function spaceTargets(state) {
  return state.enemies.filter((e) => e.age >= 0 && e.hull > 0).concat(state.turrets.filter((t) => t.hull > 0), state.exposed ? state.cores.filter((c) => c.hull > 0) : []);
}

const spaceVelocity = (thing) => (thing.dir ? spaceScale(thing.dir, thing.speed) : [0, 0, 0]);

function spaceStrike(state, thing, damage, at, events) {
  if (thing.hull <= 0) return;
  thing.struck = (thing.struck || 0) + damage / 20;
  if (thing.kind === 'fighter') spaceHurt(thing, damage); else thing.hull -= damage;
  events.push({ type: 'spark', at, shield: thing.kind === 'fighter' && thing.shield > 0, thing });
  if (thing.hull <= 0) {
    state.score += thing.kind === 'core' ? 2000 : thing.kind === 'turret' ? 250 : thing.ace ? 500 : 150;
    if (thing.kind === 'fighter') state.kills += 1;
    events.push({ type: 'kill', at: [...thing.pos], thing, size: thing.kind === 'core' ? 45 : thing.kind === 'turret' ? 13 : 9 });
  }
}

function spaceWound(state, damage, at, events) {
  const p = state.player;
  if (state.result) return;
  const shielded = p.shield > 0;
  const dead = spaceHurt(p, damage);
  events.push({ type: 'hurt', at, shield: shielded, damage });
  if (dead) { p.hull = 0; state.result = 'lost'; events.push({ type: 'lost', at: [...p.pos] }); }
}

/** One step of the rules. input: pitch, yaw, roll (-1 to 1), throttle (-1 to 1), boost, fire, missile, cycle. */
function spaceStep(state, input = {}, dt = 1 / 60) {
  const events = [], p = state.player, next = state.next;
  state.time += dt;
  if (state.result) state.over += dt;
  const alive = state.result !== 'lost';

  /* the pilot */
  const stick = [spaceClamp(input.pitch || 0, -1, 1), spaceClamp(input.yaw || 0, -1, 1), spaceClamp(input.roll || 0, -1, 1)];
  p.turn = p.turn.map((v, i) => v + ((alive ? stick[i] : 0) - v) * (1 - Math.exp(-dt * 8)));
  p.q = spaceTimes(p.q, spaceSpin([1, 0, 0], p.turn[0] * 1.35 * dt));
  p.q = spaceTimes(p.q, spaceSpin([0, 1, 0], -p.turn[1] * 1.15 * dt));
  p.q = spaceTimes(p.q, spaceSpin([0, 0, 1], -p.turn[2] * 2.4 * dt));
  if (!stick[2]) {
    // The wings settle level with the field when the pilot lets them.
    const right = spaceTurn(p.q, [1, 0, 0]), up = spaceTurn(p.q, [0, 1, 0]);
    if (up[1] > -0.2) p.q = spaceTimes(p.q, spaceSpin([0, 0, 1], -Math.atan2(right[1], Math.max(0.2, up[1])) * 0.5 * dt));
  }
  p.throttle = spaceClamp(p.throttle + (input.throttle || 0) * dt * 0.8, 0.12, 1);
  p.boosting = Boolean(input.boost) && p.boost > 0.02;
  p.boost = spaceClamp(p.boost + (p.boosting ? -dt * 0.35 : dt * 0.16), 0, 1);
  p.speed += ((alive ? (p.boosting ? 170 : 20 + p.throttle * 80) : 0) - p.speed) * (1 - Math.exp(-dt * 2.4));
  const forward = spaceTurn(p.q, [0, 0, -1]);
  p.pos = spaceAdd(p.pos, forward, p.speed * dt);
  if (spaceLong(p.pos) > 3200) p.pos = spaceAdd(p.pos, spaceUnit(p.pos), -p.speed * dt * 2);
  p.calm += dt;
  if (p.calm > 3.5 && alive) p.shield = Math.min(100, p.shield + 14 * dt);
  if (p.missiles < 8) { p.reload += dt; if (p.reload > 5) { p.reload = 0; p.missiles += 1; } }

  const push = alive && spaceInHull(p.pos, 5);
  if (push) { p.pos = spaceAdd(p.pos, push); if (p.calm > 0.4) spaceWound(state, 6 + p.speed / 8, [...p.pos], events); p.speed *= 0.4; }
  if (alive) for (const rock of state.rocks) {
    const d = spaceSub(p.pos, rock.at), reach = rock.size * 0.95 + 4;
    if (Math.abs(d[0]) > reach || Math.abs(d[1]) > reach || Math.abs(d[2]) > reach || spaceLong(d) >= reach) continue;
    p.pos = spaceAdd(rock.at, spaceUnit(d), reach);
    if (p.calm > 0.4) spaceWound(state, 6 + Math.min(24, rock.size), [...p.pos], events);
    p.speed *= 0.5;
  }

  /* what the nose points at */
  const targets = spaceTargets(state);
  const seen = (t) => spaceDot(forward, spaceUnit(spaceSub(t.pos, p.pos)));
  let target = targets.find((t) => t.id === state.target) || null;
  if (input.cycle && targets.length) { const i = targets.indexOf(target); target = targets[(i + 1) % targets.length]; state.lock = 0; state.held = 2.5; }
  state.held = Math.max(0, (state.held || 0) - dt);
  if (!target || (!state.held && seen(target) < 0.9)) {
    let best = null, most = -Infinity;
    for (const t of targets) { const score = seen(t) * 3 - spaceLong(spaceSub(t.pos, p.pos)) / 900 + (t.kind === 'turret' ? -1.4 : 0); if (score > most) { most = score; best = t; } }
    if (best !== target) state.lock = 0;
    target = best;
  }
  state.target = target?.id || null;
  const range = target ? spaceLong(spaceSub(target.pos, p.pos)) : Infinity;
  const before = state.lock;
  state.lock = spaceLock(state.lock, alive && target && range < 850 && seen(target) > 0.93, dt);
  if (before < 1 && state.lock >= 1) events.push({ type: 'locked' });

  /* guns */
  p.cool -= dt; p.rocket -= dt;
  if (alive && input.fire && p.cool <= 0) {
    p.cool = 0.11; p.gun ^= 1;
    const side = p.gun ? 1 : -1;
    for (const at of [[side * 6.4, -0.35, -2], [side * 1.4, -0.7, -7]]) {
      const from = spaceAdd(p.pos, spaceTurn(p.q, at));
      let aim = spaceAdd(p.pos, forward, 340);
      if (target) {
        const lead = spaceLead(from, target.pos, spaceVelocity(target), 620);
        if (spaceDot(forward, spaceUnit(spaceSub(lead, p.pos))) > 0.975) aim = lead;
      }
      state.bolts.push({ pos: from, vel: spaceScale(spaceUnit(spaceSub(aim, from)), 620), life: 1.5, mine: true, damage: 5 });
    }
    events.push({ type: 'fire' });
  }
  if (alive && input.missile && p.rocket <= 0 && p.missiles > 0) {
    p.rocket = 0.45; p.missiles -= 1;
    const side = p.missiles % 2 ? 1 : -1;
    state.missiles.push({ pos: spaceAdd(p.pos, spaceTurn(p.q, [side * 4, -1.2, 0])), dir: spaceUnit(spaceAdd(forward, spaceTurn(p.q, [side * 0.18, -0.08, 0]))), speed: p.speed + 40, life: 7, chase: state.lock >= 1 ? target?.id : null, id: state.serial++ });
    events.push({ type: 'missile' });
  }

  /* enemy pilots */
  for (const e of state.enemies) {
    e.age += dt;
    if (e.age < 0 || e.hull <= 0) continue;
    if (e.age - dt < 0) events.push({ type: 'jump', at: [...e.pos] });
    const mind = spaceBrain(e, p, dt, next);
    let want = mind.want;
    const near = spaceInHull(spaceAdd(e.pos, e.dir, 70), 25);
    if (near) want = spaceUnit(spaceAdd(spaceUnit(near), e.dir, 0.3));
    const old = e.dir;
    e.dir = spaceSteer(e.dir, want, (near ? 2.6 : 0.75 + e.skill * 0.7) * dt);
    e.bank += (spaceClamp(spaceCross(old, e.dir)[1] / Math.max(dt, 1e-3), -1.2, 1.2) - e.bank) * Math.min(1, dt * 4);
    e.speed += (mind.speed - e.speed) * Math.min(1, dt * 1.6);
    e.pos = spaceAdd(e.pos, e.dir, e.speed * dt);
    const inside = spaceInHull(e.pos, 6);
    if (inside) e.pos = spaceAdd(e.pos, inside);
    e.cool -= dt;
    if (mind.shoot && alive && e.cool <= 0) {
      e.burst = (e.burst || 0) + 1;
      e.cool = e.burst % 4 ? 0.16 : 1.7 - e.skill * 0.7;
      const aim = spaceLead(e.pos, p.pos, spaceScale(forward, p.speed), 330), off = (1.1 - e.skill) * 0.05;
      const dir = spaceUnit(spaceAdd(spaceUnit(spaceSub(aim, e.pos)), [next() - 0.5, next() - 0.5, next() - 0.5], off));
      state.bolts.push({ pos: spaceAdd(e.pos, e.dir, 7), vel: spaceScale(dir, 330), life: 2.2, mine: false, damage: e.ace ? 8 : 5 });
      events.push({ type: 'enemyfire', at: [...e.pos] });
    }
  }

  /* turrets */
  for (const t of state.turrets) {
    if (t.hull <= 0) continue;
    t.cool -= dt;
    const d = spaceSub(p.pos, t.pos);
    if (t.cool > 0 || !alive || state.result || spaceLong(d) > 520) continue;
    t.burst = (t.burst || 0) + 1;
    t.cool = t.burst % 3 ? 0.22 : 2.6 + next() * 2;
    const out = spaceUnit(spaceAdd(spaceUnit(spaceSub(spaceLead(t.pos, p.pos, spaceScale(forward, p.speed), 280), t.pos)), [next() - 0.5, next() - 0.5, next() - 0.5], 0.07));
    const from = spaceAdd(t.pos, out, 14);
    if (spaceInHull(spaceAdd(from, out, 25))) continue;
    state.bolts.push({ pos: from, vel: spaceScale(out, 280), life: 2.4, mine: false, damage: 6, big: true });
    events.push({ type: 'enemyfire', at: from });
  }

  /* shots in flight */
  for (const b of state.bolts) {
    const to = spaceAdd(b.pos, b.vel, dt);
    b.life -= dt;
    if (b.mine) {
      const hit = targets.find((t) => t.hull > 0 && spaceCrosses(b.pos, to, t.pos, t.radius));
      if (hit) { b.life = 0; spaceStrike(state, hit, b.damage, to, events); }
    } else if (alive && spaceCrosses(b.pos, to, p.pos, 4.5)) { b.life = 0; spaceWound(state, b.damage, to, events); }
    if (b.life > 0 && spaceInHull(to)) { b.life = 0; events.push({ type: 'spark', at: to, hull: true, shield: !state.exposed }); }
    if (b.life > 0) for (const rock of state.rocks) if (Math.abs(rock.at[2] - to[2]) < rock.size + 12 && spaceCrosses(b.pos, to, rock.at, rock.size * 0.85)) { b.life = 0; events.push({ type: 'spark', at: to, rock: true }); break; }
    b.pos = to;
  }
  state.bolts = state.bolts.filter((b) => b.life > 0);

  for (const m of state.missiles) {
    m.life -= dt;
    const mark = targets.find((t) => t.id === m.chase && t.hull > 0);
    if (mark) m.dir = spaceSteer(m.dir, spaceUnit(spaceSub(spaceLead(m.pos, mark.pos, spaceVelocity(mark), m.speed), m.pos)), 3.2 * dt);
    m.speed = Math.min(230, m.speed + 190 * dt);
    const to = spaceAdd(m.pos, m.dir, m.speed * dt);
    const hit = targets.find((t) => t.hull > 0 && spaceCrosses(m.pos, to, t.pos, t.radius + 2));
    if (hit) { m.life = 0; events.push({ type: 'blast', at: to, size: 7 }); spaceStrike(state, hit, 55, to, events); }
    else if (spaceInHull(to) || state.rocks.some((r) => spaceCrosses(m.pos, to, r.at, r.size * 0.85))) { m.life = 0; events.push({ type: 'blast', at: to, size: 6 }); }
    m.pos = to;
  }
  state.missiles = state.missiles.filter((m) => m.life > 0);
  state.enemies = state.enemies.filter((e) => e.hull > 0);

  /* waves, the dreadnought and the end */
  if (!state.result) {
    if (!state.enemies.length && !state.exposed) {
      state.rest -= dt;
      if (state.rest <= 0) {
        if (state.wave < state.waves) { spaceSpawn(state); state.rest = 3.5; events.push({ type: 'wave', wave: state.wave }); p.missiles = Math.min(8, p.missiles + 3); }
        else { state.exposed = true; p.missiles = 8; events.push({ type: 'exposed' }); }
      }
    }
    if (state.exposed && state.cores.every((c) => c.hull <= 0)) { state.result = 'won'; state.score += Math.round(p.hull) * 20; events.push({ type: 'won' }); }
  }
  return events;
}

/** A simple pilot that flies at the mark and shoots: for tests, demos and attract screens. */
function spaceAutopilot(state) {
  const p = state.player, away = (t) => spaceLong(spaceSub(t.pos, p.pos));
  const all = spaceTargets(state);
  const raiders = all.filter((t) => t.kind === 'fighter').sort((a, b) => away(a) - away(b));
  const target = raiders.find((t) => t.id === state.target) || raiders[0] || all.find((t) => t.kind === 'core');
  if (!target) return { throttle: -0.3 };
  state.target = target.id; state.held = 1;
  let mark = spaceLead(p.pos, target.pos, spaceVelocity(target), 620), run = true;
  if (target.kind === 'core') {
    // Come at a vent from straight outside it.
    const at = SPACE_CORES[Number(target.id.slice(4))], out = spaceTurn(SPACE_HEEL, at[0] ? [Math.sign(at[0]), 0, 0] : [0, 1, 0]);
    const off = spaceSub(p.pos, target.pos), height = spaceDot(off, out), aside = spaceLong(spaceSub(off, spaceScale(out, height)));
    state.diving = state.diving ? height > 70 : height > 190 && aside < height * 0.6;
    run = state.diving;
    if (!run) mark = spaceAdd(target.pos, out, 330);
  }
  const forward = spaceTurn(p.q, [0, 0, -1]);
  const wall = spaceInHull(spaceAdd(p.pos, forward, 90), 15);
  if (wall && !(state.diving && target.kind === 'core')) mark = spaceAdd(p.pos, spaceUnit(spaceAdd(spaceUnit(wall), forward, 0.4)), 100);
  const local = spaceUnturn(p.q, spaceSub(mark, p.pos)), far = spaceLong(local), way = spaceUnit(local);
  const turnAway = !wall && target.kind === 'fighter' && far < 70;
  return {
    pitch: spaceClamp(turnAway ? 0.9 : way[1] * 4 + (way[2] > 0 ? 1 : 0), -1, 1), yaw: spaceClamp(turnAway ? 0.3 : way[0] * 4, -1, 1),
    throttle: far > 250 ? 1 : -0.6, fire: run && way[2] < -0.985 && far < 600, missile: run && state.lock >= 1 && far > 100,
  };
}

/* ---------- pictures made in code ---------- */

const SPACE_END = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

/* Value noise read from a small block of random numbers: far quicker to build and to draw than working it out. */
const SPACE_NOISE = `
uniform highp sampler3D grain;
float hash3(vec3 p) { return textureLod(grain, (mod(floor(p), 64.0) + 0.5) / 64.0, 0.0).r; }
float noise3(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return textureLod(grain, (i + f + 0.5) / 64.0, 0.0).r; }
float fbm(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 6; i++) { s += a * noise3(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }`;

function spaceGrain(THREE, seed) {
  const next = spaceRandom(seed + 27), side = 64, data = Uint8Array.from({ length: side * side * side }, () => Math.floor(next() * 256));
  const t = new THREE.Data3DTexture(data, side, side, side);
  t.format = THREE.RedFormat; t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}

const SPACE_SKY = `uniform float seed; uniform vec3 sunWay; varying vec3 vWay; ${SPACE_NOISE}
void main() {
  vec3 d = normalize(vWay), q = d * 2.1 + seed;
  vec3 warp = vec3(fbm(q), fbm(q + 5.2), fbm(q + 9.4)) - 0.5;
  float big = fbm(d * 1.6 + warp * 2.6 + seed), fine = fbm(d * 5.0 + warp * 4.0);
  float band = exp(-pow(dot(d, normalize(vec3(0.25, 0.9, 0.35))) * 2.3, 2.0));
  float cloud = smoothstep(0.42, 0.82, big + band * 0.14);
  vec3 hue = mix(vec3(0.012, 0.07, 0.13), vec3(0.17, 0.03, 0.12), smoothstep(0.35, 0.65, fbm(d * 1.3 + 11.0 + seed)));
  hue = mix(hue, vec3(0.26, 0.11, 0.025), smoothstep(0.55, 0.75, fbm(d * 1.9 + 23.0 + seed)));
  vec3 c = vec3(0.0016, 0.0024, 0.006) + hue * cloud * (0.45 + fine * 1.5);
  c += vec3(0.5, 0.4, 0.55) * pow(max(0.0, cloud * fine * 1.6 - 0.45), 2.0) * 0.7;
  float lanes = smoothstep(0.46, 0.66, fbm(d * 3.4 + warp * 3.0 + 31.0));
  c *= 1.0 - lanes * 0.82 * smoothstep(0.1, 0.6, cloud + band);
  vec3 cell = floor(d * 330.0); float star = hash3(cell + seed);
  c += step(0.9965 - band * 0.004, star) * mix(vec3(0.5, 0.65, 1.0), vec3(1.0, 0.8, 0.55), hash3(cell + 3.0)) * pow(hash3(cell + 7.0), 4.0) * 1.4 * (1.0 - lanes * band);
  float sun = max(0.0, dot(d, sunWay));
  c += vec3(1.0, 0.82, 0.6) * (pow(sun, 8000.0) * 40.0 + pow(sun, 600.0) * 1.2 + pow(sun, 30.0) * 0.12);
  gl_FragColor = vec4(c, 1.0);
}`;

/* Planet surfaces are painted once into a picture laid round the ball. */
const SPACE_PLANET_PAINT = `uniform float seed, kind; varying vec2 vUv; ${SPACE_NOISE}
void main() {
  float lon = vUv.x * 6.2831853, lat = (vUv.y - 0.5) * 3.14159265;
  vec3 d = vec3(cos(lat) * cos(lon), sin(lat), cos(lat) * sin(lon));
  if (kind < 0.5) {
    vec3 w = vec3(fbm(d * 3.0 + seed), fbm(d * 3.0 + seed + 4.0), fbm(d * 3.0 + seed + 8.0)) - 0.5;
    float h = fbm(d * 2.2 + w * 1.6 + seed * 2.0), m = fbm(d * 6.0 + 17.0), fine = fbm(d * 22.0);
    float land = smoothstep(0.505, 0.512, h + (fine - 0.5) * 0.05);
    vec3 sea = mix(vec3(0.006, 0.03, 0.085), vec3(0.015, 0.13, 0.19), smoothstep(0.43, 0.51, h));
    vec3 soil = mix(vec3(0.035, 0.1, 0.028), vec3(0.3, 0.2, 0.09), smoothstep(0.42, 0.62, m));
    soil = mix(soil, vec3(0.14, 0.11, 0.085), smoothstep(0.57, 0.68, h + (fine - 0.5) * 0.2));
    soil *= 0.65 + fine * 0.8;
    float ice = smoothstep(1.02, 1.18, abs(lat) + (fine - 0.5) * 0.5 + max(0.0, h - 0.6) * 1.5);
    vec3 c = mix(mix(sea, soil, land), vec3(0.75, 0.8, 0.85), ice);
    gl_FragColor = vec4(c, (1.0 - land) * (1.0 - ice));
  } else if (kind < 1.5) {
    vec3 w = vec3(fbm(d * 2.6 + seed), fbm(d * 2.6 + seed + 3.0), fbm(d * 2.6 + seed + 6.0)) - 0.5;
    vec3 q = d * vec3(3.4, 6.0, 3.4) + w * 3.2;
    float a = fbm(q), b = fbm(d * 14.0 + w * 6.0);
    float cover = smoothstep(0.47, 0.75, a * 0.75 + b * 0.35 + 0.08 * sin(lat * 6.0));
    gl_FragColor = vec4(vec3(cover), 1.0);
  } else {
    vec3 w = vec3(fbm(d * 4.0 + seed), fbm(d * 4.0 + 9.0), fbm(d * 4.0 + 15.0)) - 0.5;
    float y = d.y + w.y * 0.09 + (fbm(d * 11.0 + w * 5.0) - 0.5) * 0.04;
    float a = fbm(vec3(y * 11.0, 0.3, seed)), b = fbm(vec3(y * 34.0, 1.7, seed));
    vec3 c = mix(vec3(0.34, 0.2, 0.11), vec3(0.72, 0.56, 0.36), smoothstep(0.35, 0.62, a));
    c = mix(c, vec3(0.2, 0.09, 0.07), smoothstep(0.52, 0.66, b) * 0.7);
    c = mix(c, vec3(0.8, 0.75, 0.66), smoothstep(0.55, 0.7, fbm(vec3(y * 19.0, 5.0, seed))) * 0.6);
    float storm = smoothstep(0.16, 0.05, length((d - normalize(vec3(0.6, -0.3, 0.7))) * vec3(1.0, 2.2, 1.0)));
    c = mix(c, vec3(0.55, 0.16, 0.08) * (0.7 + fbm(d * 30.0 + w * 9.0)), storm);
    gl_FragColor = vec4(c * (0.8 + fbm(d * 26.0 + w * 8.0) * 0.4), 1.0);
  }
}`;

const SPACE_PLANET_VERTEX = `varying vec2 vUv; varying vec3 vFace, vWay, vPlace;
void main() {
  vUv = uv; vPlace = position;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vFace = normalize(mat3(modelMatrix) * normal); vWay = cameraPosition - world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

const SPACE_PLANET = `uniform sampler2D ground, cloud; uniform vec3 sunWay, air; uniform float time, gas, ringIn, ringOut; uniform vec3 ringUp, ringSun;
varying vec2 vUv; varying vec3 vFace, vWay, vPlace;
void main() {
  vec3 n = normalize(vFace), e = normalize(vWay);
  float lit = dot(n, sunWay), day = smoothstep(-0.12, 0.3, lit), rim = pow(1.0 - clamp(dot(n, e), 0.0, 1.0), 2.4);
  vec4 g = texture2D(ground, vUv);
  vec3 c;
  if (gas > 0.5) {
    c = g.rgb * (max(lit, 0.0) * 1.25 + 0.006);
    // The rings throw their shadow on the clouds.
    vec3 p = normalize(vPlace); float side = dot(ringSun, ringUp), t = -dot(p, ringUp) / side;
    if (t > 0.0) { float r = length(p + ringSun * t); c *= 1.0 - 0.7 * step(ringIn, r) * step(r, ringOut) * (0.6 + 0.4 * sin(r * 61.0)); }
  } else {
    float cover = texture2D(cloud, vUv + vec2(time * 0.0009, 0.0)).r;
    float shade = texture2D(cloud, vUv + vec2(time * 0.0009 + 0.004, -0.003)).r;
    c = g.rgb * (1.0 - shade * 0.55);
    c = mix(c, vec3(0.82, 0.84, 0.86), cover);
    c *= max(lit, 0.0) * 1.35 + 0.004;
    vec3 h = normalize(sunWay + e);
    c += vec3(1.0, 0.85, 0.6) * pow(max(dot(n, h), 0.0), 90.0) * g.a * (1.0 - cover) * day * 1.6;
    float town = step(0.86, fract(sin(dot(floor(vUv * vec2(1800.0, 900.0)), vec2(12.9, 78.2))) * 43758.5)) * (1.0 - g.a) * smoothstep(0.55, 0.85, texture2D(cloud, vUv * 4.0 + 0.3).r) * step(abs(vUv.y - 0.5), 0.33);
    c += vec3(0.75, 0.42, 0.16) * town * (1.0 - smoothstep(-0.2, 0.02, lit)) * (1.0 - cover);
  }
  vec3 glow = mix(vec3(0.9, 0.34, 0.12), air, smoothstep(-0.05, 0.4, lit));
  c = mix(c, glow * 1.1, rim * 0.85 * day) + glow * pow(rim, 3.0) * day * 0.6;
  gl_FragColor = vec4(c, 1.0);
  ${SPACE_END}
}`;

const SPACE_AIR = `uniform vec3 sunWay, air; uniform float edge; varying vec3 vFace, vWay;
void main() {
  vec3 n = normalize(vFace), e = normalize(vWay);
  float d = -dot(n, e);
  float a = pow(clamp(d / edge, 0.0, 1.0), 3.0);
  float lit = smoothstep(-0.25, 0.45, dot(n, sunWay));
  gl_FragColor = vec4(mix(vec3(1.0, 0.3, 0.1), air, smoothstep(0.1, 0.55, dot(n, sunWay))) * a * lit * 1.5, 0.0);
  ${SPACE_END}
}`;

const SPACE_RING = `uniform vec3 sunWay, middle; uniform float body; varying vec3 vPlace; varying vec3 vWorld; ${SPACE_NOISE}
void main() {
  float r = length(vPlace.xy), k = clamp((r - 1.35) / 1.05, 0.0, 1.0);
  float a = smoothstep(0.0, 0.05, k) * smoothstep(1.0, 0.88, k);
  float grain = noise3(vec3(r * 34.0, 0.5, 2.0)) * 0.6 + noise3(vec3(r * 120.0, 2.0, 5.0)) * 0.4;
  a *= smoothstep(0.18, 0.75, grain) * (1.0 - smoothstep(0.02, 0.0, abs(k - 0.62)));
  vec3 c = mix(vec3(0.34, 0.24, 0.16), vec3(0.72, 0.65, 0.52), noise3(vec3(r * 17.0, 4.0, 1.0)));
  vec3 rel = (vWorld - middle) / body; float along = dot(rel, sunWay);
  float shade = along < 0.0 && length(rel - sunWay * along) < 1.0 ? 0.08 : 1.0;
  gl_FragColor = vec4(c * shade * 0.95, a * 0.85);
  ${SPACE_END}
}`;

/* Glows, fire, smoke and rings: every puff is one instance of one quad. */
const SPACE_PUFF_VERTEX = `attribute vec3 iAt; attribute vec4 iData; attribute vec3 iColour; varying vec2 vAt; varying vec3 vColour; varying vec4 vData;
void main() {
  vAt = position.xy * 2.0; vColour = iColour; vData = iData;
  vec4 view = modelViewMatrix * vec4(iAt, 1.0);
  float c = cos(iData.y), s = sin(iData.y);
  view.xy += mat2(c, s, -s, c) * position.xy * iData.x;
  // A burst close to the eye thins out instead of filling the whole picture.
  vColour *= iData.z < 2.5 ? clamp((-view.z - 8.0) / (iData.x * 2.0 + 1.0), 0.15, 1.0) : 1.0;
  gl_Position = projectionMatrix * view;
}`;

const SPACE_PUFF = `uniform sampler2D noise; varying vec2 vAt; varying vec3 vColour; varying vec4 vData;
void main() {
  float r = length(vAt); if (r > 1.0) discard;
  float kind = vData.z, t = vData.w;
  if (kind < 0.5) {
    float a = exp(-r * r * 6.0) * (1.0 - r);
    gl_FragColor = vec4(vColour * a * (1.0 - t), 0.0);
  } else if (kind < 1.5) {
    float n = texture2D(noise, vAt * 0.28 + vec2(vData.y * 0.37, t * 0.18)).r, m = texture2D(noise, vAt * 0.7 - vec2(t * 0.25, vData.y)).r;
    float body = smoothstep(1.0, 0.25, r + (n - 0.5) * 1.5 + (m - 0.5) * 0.7);
    float heat = clamp(1.25 - t * 1.5 + (m - 0.5) * 1.4 - r * 0.55, 0.0, 1.0);
    vec3 fire = mix(vec3(0.35, 0.025, 0.003), vec3(1.6, 0.4, 0.035), smoothstep(0.15, 0.55, heat));
    fire = mix(fire, vec3(3.0, 1.9, 0.75), smoothstep(0.6, 1.0, heat)) * smoothstep(0.02, 0.3, heat);
    float a = body * (1.0 - smoothstep(0.5, 1.0, t)) * min(1.0, vColour.r);
    gl_FragColor = vec4((fire * vColour + vec3(0.03, 0.026, 0.024) * (1.0 - heat)) * a, a * clamp(0.35 + t, 0.0, 0.85));
  } else if (kind < 2.5) {
    float n = texture2D(noise, vAt * 0.33 + vec2(vData.y)).r;
    float a = smoothstep(1.0, 0.1, r + (n - 0.5) * 1.3) * (1.0 - t) * smoothstep(0.0, 0.1, t) * 0.55;
    gl_FragColor = vec4(vColour * (0.6 + n) * a, a);
  } else {
    float a = exp(-pow((r - 0.86) * 22.0, 2.0)) + exp(-pow((r - 0.8) * 6.0, 2.0)) * 0.2;
    gl_FragColor = vec4(vColour * a * (1.0 - t) * (1.0 - t), 0.0);
  }
  ${SPACE_END}
}`;

/* Lasers, sparks, trails: a strip from one point to another that always shows its face. */
const SPACE_STREAK_VERTEX = `attribute vec3 iFrom, iTo, iColour; attribute float iWide; varying vec2 vAt; varying vec3 vColour;
void main() {
  vColour = iColour; vAt = vec2(position.x + 0.5, position.y * 2.0);
  vec4 a = viewMatrix * vec4(iFrom, 1.0), b = viewMatrix * vec4(iTo, 1.0);
  vec4 p = mix(a, b, position.x + 0.5);
  vec2 along = b.xy / max(-b.z, 0.1) - a.xy / max(-a.z, 0.1);
  along = length(along) > 1e-5 ? normalize(along) : vec2(0.0, 1.0);
  p.xy += vec2(-along.y, along.x) * position.y * iWide;
  p.xy += along * position.x * iWide * 0.8;
  gl_Position = projectionMatrix * p;
}`;

const SPACE_STREAK = `varying vec2 vAt; varying vec3 vColour;
void main() {
  float side = abs(vAt.y), end = smoothstep(0.0, 0.25, vAt.x) * smoothstep(1.0, 0.85, vAt.x);
  float glow = exp(-side * side * 5.0) * (1.0 - side), core = smoothstep(0.34, 0.08, side);
  gl_FragColor = vec4((vColour * glow + (vColour * 0.3 + 1.2) * core * min(1.0, length(vColour))) * end, 0.0);
  ${SPACE_END}
}`;

const SPACE_SHIELD = `uniform vec3 colour; uniform float time, base; uniform vec4 hits[4]; varying vec3 vPlace, vFace, vWay;
float hexEdge(vec2 p) { const vec2 s = vec2(1.0, 1.7320508); vec2 a = mod(p, s) - s * 0.5, b = mod(p - s * 0.5, s) - s * 0.5; vec2 g = dot(a, a) < dot(b, b) ? a : b; g = abs(g); return smoothstep(0.40, 0.49, max(dot(g, normalize(s)), g.x)); }
void main() {
  vec3 n = normalize(vPlace), w = pow(abs(n), vec3(6.0)); w /= (w.x + w.y + w.z);
  float hex = hexEdge(n.zy * 9.0) * w.x + hexEdge(n.xz * 9.0) * w.y + hexEdge(n.xy * 9.0) * w.z;
  float fresnel = pow(1.0 - abs(dot(normalize(vFace), normalize(vWay))), 3.0), struck = 0.0;
  for (int i = 0; i < 4; i++) {
    float age = time - hits[i].w; if (age < 0.0 || age > 0.8) continue;
    float d = acos(clamp(dot(n, hits[i].xyz), -1.0, 1.0));
    struck += (exp(-pow((d - age * 2.0) * 8.0, 2.0)) * 0.6 + exp(-d * d * 18.0)) * (1.0 - age / 0.8);
  }
  float a = fresnel * base + hex * (fresnel * base * 0.6 + struck * 1.6) + struck * 0.4;
  gl_FragColor = vec4(colour * a, 0.0);
  ${SPACE_END}
}`;

function spaceCanvas(wide, high, paint) {
  const canvas = Object.assign(globalThis.document.createElement('canvas'), { width: wide, height: high });
  paint(canvas.getContext('2d'));
  return canvas;
}

/* Tileable soft noise for fire, smoke and rock. */
function spaceNoiseTexture(THREE, seed, size = 256) {
  const next = spaceRandom(seed), data = new Uint8Array(size * size * 4), sum = new Float32Array(size * size);
  for (let c = 8, w = 0.5; c <= 64; c *= 2, w *= 0.55) {
    const grid = Float32Array.from({ length: c * c }, next);
    for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
      const fx = (x / size) * c, fy = (y / size) * c, ix = Math.floor(fx), iy = Math.floor(fy), u = (fx - ix) ** 2 * (3 - 2 * (fx - ix)), v = (fy - iy) ** 2 * (3 - 2 * (fy - iy));
      const g = (i, j) => grid[((j % c) * c) + (i % c)];
      sum[y * size + x] += w * ((g(ix, iy) * (1 - u) + g(ix + 1, iy) * u) * (1 - v) + (g(ix, iy + 1) * (1 - u) + g(ix + 1, iy + 1) * u) * v);
    }
  }
  let low = Infinity, high = -Infinity;
  for (const v of sum) { low = Math.min(low, v); high = Math.max(high, v); }
  for (let i = 0; i < sum.length; i += 1) { const v = Math.round(((sum[i] - low) / (high - low)) * 255); data.set([v, v, v, 255], i * 4); }
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

/* Armour plating: panels of slightly different shade with dark seams, hatches and vents. */
function spacePlating(THREE, seed, { repeat = 1, size = 512 } = {}) {
  const next = spaceRandom(seed + 5);
  const canvas = spaceCanvas(size, size, (g) => {
    g.fillStyle = '#c4c6ca'; g.fillRect(0, 0, size, size);
    const split = (x, y, w, h, depth) => {
      if (depth > 0 && (w > 90 || h > 90 || next() < 0.55) && w > 30 && h > 30) {
        const k = 0.3 + next() * 0.4;
        if (w > h) { split(x, y, w * k, h, depth - 1); split(x + w * k, y, w * (1 - k), h, depth - 1); }
        else { split(x, y, w, h * k, depth - 1); split(x, y + h * k, w, h * (1 - k), depth - 1); }
        return;
      }
      const v = 165 + Math.floor(next() * 70);
      g.fillStyle = `rgb(${v},${v},${v + 4})`; g.fillRect(x, y, w, h);
      g.strokeStyle = '#55585e'; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, w - 2, h - 2);
      g.strokeStyle = '#eef0f4'; g.lineWidth = 1; g.strokeRect(x + 3, y + 3, w - 6, h - 6);
      if (next() < 0.18 && w > 24 && h > 24) { g.fillStyle = '#6a6e76'; for (let i = 6; i < h - 8; i += 6) g.fillRect(x + 7, y + i, w * 0.45, 3); }
      else if (next() < 0.25) { g.fillStyle = '#70747c'; for (const [dx, dy] of [[6, 6], [w - 9, 6], [6, h - 9], [w - 9, h - 9]]) g.fillRect(x + dx, y + dy, 3, 3); }
      if (next() < 0.06) { g.fillStyle = 'rgba(40,30,20,0.35)'; g.fillRect(x + w * 0.2, y + h * 0.3, w * 0.5, h * 0.4); }
    };
    split(0, 0, size, size, 7);
  });
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.repeat.set(repeat, repeat);
  return t;
}

function spaceBake(THREE, renderer, fragmentShader, uniforms, wide, high) {
  const target = new THREE.WebGLRenderTarget(wide, high, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, type: THREE.HalfFloatType, depthBuffer: false });
  const material = new THREE.ShaderMaterial({ uniforms, fragmentShader, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', depthTest: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material), scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad.frustumCulled = false; scene.add(quad);
  const was = renderer.getRenderTarget();
  renderer.setRenderTarget(target); renderer.render(scene, camera); renderer.setRenderTarget(was);
  quad.geometry.dispose(); material.dispose();
  return target;
}

/* The sky: nebula baked into a cube, the planet and the ringed giant, and crisp stars. It travels with the viewer. */
function spaceSky(THREE, renderer, seed, sunWay, quality) {
  const next = spaceRandom(seed + 8), group = new THREE.Group(), made = [];
  const keep = (x) => { made.push(x); return x; };
  const grain = keep(spaceGrain(THREE, seed));
  const skyScene = new THREE.Scene();
  const skyMaterial = keep(new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { grain: { value: grain }, seed: { value: (seed % 17) * 1.7 }, sunWay: { value: sunWay } }, vertexShader: 'varying vec3 vWay; void main() { vWay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: SPACE_SKY }));
  skyScene.add(new THREE.Mesh(keep(new THREE.SphereGeometry(10, 32, 24)), skyMaterial));
  const cube = keep(new THREE.WebGLCubeRenderTarget(quality ? 1024 : 512, { type: THREE.HalfFloatType }));
  new THREE.CubeCamera(0.1, 100, cube).update(renderer, skyScene);
  // Ships mirror the nebula, lifted so their dark sides still read.
  const pmrem = new THREE.PMREMGenerator(renderer), env = keep(pmrem.fromCubemap(cube.texture));
  pmrem.dispose();

  const paint = (kind, wide, extra = 0) => keep(spaceBake(THREE, renderer, SPACE_PLANET_PAINT, { grain: { value: grain }, seed: { value: (seed % 13) * 0.9 + extra }, kind: { value: kind } }, wide, wide / 2)).texture;
  const wide = quality ? 2048 : 1024;
  const ball = keep(new THREE.SphereGeometry(1, 128, 96));
  const body = (at, radius, ground, cloud, air, gas) => {
    const uniforms = { ground: { value: ground }, cloud: { value: cloud || ground }, sunWay: { value: sunWay }, air: { value: new THREE.Color(...air) }, time: { value: 0 }, gas: { value: gas }, ringIn: { value: 1.4 }, ringOut: { value: 2.35 }, ringUp: { value: new THREE.Vector3(0, 1, 0) }, ringSun: { value: new THREE.Vector3(0, 1, 0) } };
    const mesh = new THREE.Mesh(ball, keep(new THREE.ShaderMaterial({ uniforms, vertexShader: SPACE_PLANET_VERTEX, fragmentShader: SPACE_PLANET })));
    mesh.position.set(...at); mesh.scale.setScalar(radius); group.add(mesh);
    const swell = gas ? 1.018 : 1.045;
    const halo = new THREE.Mesh(ball, keep(new THREE.ShaderMaterial({ side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { sunWay: { value: sunWay }, air: { value: new THREE.Color(...air) }, edge: { value: Math.sqrt(1 - 1 / (swell * swell)) } }, vertexShader: SPACE_PLANET_VERTEX, fragmentShader: SPACE_AIR })));
    halo.position.copy(mesh.position); halo.scale.setScalar(radius * swell); group.add(halo);
    return mesh;
  };
  const planet = body([-16000, -9000, -21000], 9800, paint(0, wide), paint(1, wide), [0.16, 0.45, 1.25], 0);
  planet.rotation.set(0.45, 1.9, 0.12);
  const giant = body([15000, 6500, -26000], 3300, paint(2, wide / 2), null, [0.85, 0.55, 0.32], 1);
  giant.rotation.set(0.34, 0.4, -0.28);
  const ringMaterial = keep(new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { grain: { value: grain }, sunWay: { value: sunWay }, middle: { value: new THREE.Vector3() }, body: { value: 3300 } }, vertexShader: 'varying vec3 vPlace; varying vec3 vWorld; void main() { vPlace = position; vWorld = (modelMatrix * vec4(position, 1.0)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0); }', fragmentShader: SPACE_RING }));
  const ring = new THREE.Mesh(keep(new THREE.RingGeometry(1.35, 2.4, 160, 1)), ringMaterial);
  ring.position.copy(giant.position); ring.scale.setScalar(3300); ring.rotation.set(-Math.PI / 2 + 0.34, -0.28, 0.4, 'XYZ'); group.add(ring);
  ring.updateMatrixWorld(); giant.updateMatrixWorld();
  const up = new THREE.Vector3(0, 0, 1).applyQuaternion(ring.quaternion), inverse = giant.quaternion.clone().invert();
  giant.material.uniforms.ringUp.value.copy(up).applyQuaternion(inverse);
  giant.material.uniforms.ringSun.value.copy(sunWay).applyQuaternion(inverse);

  const count = quality ? 2600 : 1400, at = new Float32Array(count * 3), tint = new Float32Array(count * 3);
  for (let i = 0; i < count; i += 1) {
    const y = next() * 2 - 1, a = next() * Math.PI * 2, r = Math.sqrt(1 - y * y), k = 0.25 + next() ** 6 * 2.2, warm = next();
    at.set([Math.cos(a) * r * 40000, y * 40000, Math.sin(a) * r * 40000], i * 3);
    tint.set([k * (0.75 + warm * 0.3), k * 0.85, k * (1.05 - warm * 0.3)], i * 3);
  }
  const starGeometry = keep(new THREE.BufferGeometry()); starGeometry.setAttribute('position', new THREE.BufferAttribute(at, 3)); starGeometry.setAttribute('color', new THREE.BufferAttribute(tint, 3));
  const stars = new THREE.Points(starGeometry, keep(new THREE.PointsMaterial({ size: 1.7, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, fog: false })));
  group.add(stars);
  return {
    group, background: cube.texture, environment: env.texture,
    update(time, camera) {
      group.position.copy(camera.position);
      planet.material.uniforms.time.value = time;
      ringMaterial.uniforms.middle.value.copy(giant.position).add(group.position);
    },
    dispose() { for (const m of made) m.dispose(); },
  };
}

/* ---------- ships ---------- */

function spaceHullSkin(THREE, ship, plating, scale = 0.22) {
  const done = new Set();
  ship.traverse((o) => {
    const m = o.material;
    if (!m || done.has(m) || m.transparent || (m.emissive && m.emissive.getHex())) return;
    done.add(m);
    const map = plating.clone(); map.repeat.set(scale, scale);
    m.map = map; m.bumpMap = map; m.bumpScale = 0.6; m.envMapIntensity = 1.3; m.needsUpdate = true;
  });
}

/* The pilot's ship: a long needle nose, gull wings with gun pods, two big drives and canted fins. */
function spaceKestrel(THREE, plating, seed) {
  const white = '#c9cdd4', blue = '#1d5fa8', dark = '#2c3139', orange = '#e0782a', parts = [];
  const flat = [Math.PI / 2, 0, 0];
  parts.push({ shape: 'loft', finish: 'paint', colour: white, sections: [{ z: -9.2, w: 0.18, h: 0.16, y: -0.15 }, { z: -6.4, w: 1.15, h: 0.75, square: 0.6 }, { z: -3, w: 2, h: 1.35, y: 0.05, square: 0.65 }, { z: 0.6, w: 2.7, h: 1.6, square: 0.75 }, { z: 3.6, w: 2.4, h: 1.3, square: 0.8 }, { z: 5, w: 1.5, h: 0.85, square: 0.8 }] });
  parts.push({ shape: 'loft', finish: 'metal', colour: dark, sections: [{ z: -5.6, w: 0.5, h: 0.3, y: -0.45 }, { z: -1, w: 1.5, h: 0.6, y: -0.6, square: 0.9 }, { z: 4.6, w: 1.6, h: 0.6, y: -0.55, square: 0.9 }] });
  parts.push({ shape: 'loft', finish: 'glass', colour: '#2b6d8c', sections: [{ z: -5.2, w: 0.2, h: 0.1, y: 0.35 }, { z: -3.8, w: 1.02, h: 0.85, y: 0.62 }, { z: -2.2, w: 1.14, h: 1, y: 0.7 }, { z: -0.4, w: 0.7, h: 0.5, y: 0.78 }] });
  for (const z of [-3.8, -2.2]) parts.push({ shape: 'sweep', finish: 'metal', colour: dark, path: [[-0.56, 0.55, z], [-0.33, 0.99 + (z + 2.2) * -0.05, z], [0, 1.1 + (z + 2.2) * 0.05, z], [0.33, 0.99 + (z + 2.2) * -0.05, z], [0.56, 0.55, z]], radius: 0.05, sides: 6 });
  parts.push({ shape: 'loft', finish: 'paint', colour: blue, sections: [{ z: -0.2, w: 0.5, h: 0.2, y: 0.9 }, { z: 1.5, w: 0.9, h: 0.55, y: 0.95, square: 0.8 }, { z: 4.6, w: 0.5, h: 0.3, y: 0.75, square: 0.8 }] });
  // Wings, their stripes and the gun pods at the tips.
  parts.push({ shape: 'slab', finish: 'paint', colour: white, mirror: 'x', turn: flat, at: [0, -0.25, 0], depth: 0.26, bevel: 0.09, outline: [[1, -1.4], [6.3, 2.2], [6.5, 4.1], [5.1, 4.2], [3.4, 3.2], [1.1, 4.3]] });
  parts.push({ shape: 'slab', finish: 'paint', colour: blue, mirror: 'x', turn: flat, at: [0, -0.1, 0], depth: 0.08, bevel: 0.02, outline: [[1.6, -0.6], [5.4, 2.1], [5.5, 2.8], [1.6, 0.4]] });
  parts.push({ shape: 'slab', finish: 'paint', colour: orange, mirror: 'x', turn: flat, at: [0, -0.1, 0], depth: 0.07, bevel: 0.02, outline: [[4.6, 3], [6.2, 3.3], [6.25, 3.8], [4.8, 3.6]] });
  parts.push({ shape: 'turn', finish: 'metal', mirror: 'x', turn: flat, at: [6.4, -0.3, 2.4], sides: 14, profile: [[0.01, -2.6], [0.12, -2.55], [0.14, -1.6], [0.32, -1.4], [0.38, 1.3], [0.24, 1.9], [0.01, 1.95]] });
  parts.push({ shape: 'turn', finish: 'chrome', mirror: 'x', turn: flat, at: [6.4, -0.3, -1.4], sides: 8, profile: [[0.06, -1.2], [0.08, 1.2]] });
  // Drives.
  parts.push({ shape: 'turn', finish: 'paint', colour: white, mirror: 'x', turn: flat, at: [1.95, -0.05, 2.4], sides: 20, profile: [[0.45, -3.2], [0.78, -2.7], [0.95, -0.6], [0.95, 2.2], [0.8, 3.2], [0.66, 3.3]] });
  parts.push({ shape: 'turn', finish: 'metal', colour: dark, mirror: 'x', turn: flat, at: [1.95, -0.05, -0.8], sides: 20, profile: [[0.01, -0.35], [0.42, -0.05], [0.5, 0.1], [0.45, 0.1]] });
  parts.push({ shape: 'turn', finish: 'metal', colour: dark, mirror: 'x', turn: flat, at: [1.95, -0.05, 5.7], sides: 20, profile: [[0.64, -0.2], [0.82, 0.05], [0.68, 0.75], [0.55, 0.7], [0.5, 0]] });
  parts.push({ shape: 'turn', finish: 'metal', colour: orange, mirror: 'x', turn: flat, at: [1.95, -0.05, 0.4], sides: 20, profile: [[0.97, -0.12], [0.99, 0], [0.97, 0.12]] });
  parts.push({ shape: 'ball', finish: 'glow', colour: '#4ab8ff', mirror: 'x', radius: 0.52, scale: [1, 1, 0.35], at: [1.95, -0.05, 6.05] });
  // Fins and small fittings.
  parts.push({ shape: 'slab', finish: 'paint', colour: blue, mirror: 'x', turn: [0, -Math.PI / 2, -0.45], at: [2.45, 1.35, 3.8], depth: 0.14, bevel: 0.05, outline: [[-1.6, -0.8], [0.5, 1], [1.3, 1], [1.1, -0.8]] });
  parts.push({ shape: 'box', finish: 'metal', colour: dark, mirror: 'x', at: [1.25, 0.35, 0.4], size: [0.3, 0.3, 2.2], repeat: { count: 2, step: [0, 0, 1.6] } });
  parts.push({ shape: 'box', finish: 'metal', mirror: 'x', at: [0.55, 0.78, 1.2], size: [0.16, 0.14, 0.5], repeat: { count: 5, step: [0, -0.02, 0.65] }, bevel: 0.03 });
  parts.push({ shape: 'box', finish: 'glow', colour: '#ffb040', mirror: 'x', at: [1.24, 0.2, -0.9], size: [0.12, 0.08, 0.7], bevel: 0.02 });
  parts.push({ shape: 'box', finish: 'glow', colour: '#ff4030', at: [6.45, -0.3, 4.4], size: [0.18, 0.12, 0.18], bevel: 0.02 });
  parts.push({ shape: 'box', finish: 'glow', colour: '#40ff70', at: [-6.45, -0.3, 4.4], size: [0.18, 0.12, 0.18], bevel: 0.02 });
  const ship = craft(THREE, { parts }, { seed, shade: 0.6 });
  spaceHullSkin(THREE, ship, plating, 0.28);
  return ship;
}

/* The raiders: a dark split hull with forward claws and one red eye. */
function spaceRaider(THREE, plating, seed) {
  const skin = '#a3343a', dark = '#46434e', parts = [], flat = [Math.PI / 2, 0, 0];
  parts.push({ shape: 'loft', finish: 'metal', colour: dark, sections: [{ z: -2.8, w: 1.2, h: 0.8, square: 0.6 }, { z: -0.5, w: 2.4, h: 1.7, square: 0.5 }, { z: 2.4, w: 2, h: 1.4, square: 0.8 }, { z: 3.8, w: 1.1, h: 0.8, square: 0.8 }] });
  parts.push({ shape: 'loft', finish: 'paint', colour: skin, sections: [{ z: -2, w: 0.5, h: 0.2, y: 0.55 }, { z: 0, w: 1.4, h: 0.6, y: 0.82, square: 0.7 }, { z: 3.6, w: 0.5, h: 0.3, y: 0.62 }] });
  parts.push({ shape: 'ball', finish: 'glow', colour: '#ff2a1a', radius: 0.42, at: [0, 0.05, -2.75], squash: 0.6 });
  parts.push({ shape: 'turn', finish: 'metal', colour: skin, turn: flat, at: [0, 0.05, -2.8], profile: [[0.45, -0.25], [0.66, 0], [0.62, 0.3]] });
  parts.push({ shape: 'slab', finish: 'paint', colour: skin, mirror: 'x', turn: [Math.PI / 2, 0, 0.16], at: [0, 0, 0], depth: 0.3, bevel: 0.1, outline: [[0.9, -0.6], [3.2, -1.4], [4.6, -5.8], [5.3, -2], [4.6, 2.4], [2.6, 3.2], [0.9, 2.4]] });
  parts.push({ shape: 'slab', finish: 'metal', colour: dark, mirror: 'x', turn: [Math.PI / 2, 0, 0.16], at: [0, 0.2, 0], depth: 0.16, bevel: 0.04, outline: [[1.4, -0.2], [3.8, -1], [4.4, -3], [4.7, 1.2], [2.6, 2.2], [1.4, 1.6]] });
  parts.push({ shape: 'turn', finish: 'chrome', mirror: 'x', turn: flat, at: [4.4, -0.75, -4], sides: 8, profile: [[0.07, -2], [0.12, 1.8]] });
  parts.push({ shape: 'turn', finish: 'metal', colour: dark, mirror: 'x', turn: flat, at: [2.3, -0.3, 2], sides: 14, profile: [[0.01, -1.8], [0.45, -1.2], [0.62, 0.8], [0.5, 1.7], [0.36, 1.7]] });
  parts.push({ shape: 'ball', finish: 'glow', colour: '#ff6a20', mirror: 'x', radius: 0.38, scale: [1, 1, 0.35], at: [2.3, -0.3, 3.65] });
  parts.push({ shape: 'slab', finish: 'paint', colour: skin, turn: [0, -Math.PI / 2, 0], at: [0, 1.4, 2], depth: 0.16, bevel: 0.05, outline: [[-1.6, -0.6], [0.9, 1.1], [1.7, 1.1], [1.2, -0.6]] });
  parts.push({ shape: 'box', finish: 'metal', mirror: 'x', at: [1.05, 0.4, -0.4], size: [0.25, 0.25, 0.7], repeat: { count: 3, step: [0, 0, 0.95] } });
  parts.push({ shape: 'box', finish: 'glow', colour: '#ff3a20', mirror: 'x', at: [1.18, 0.1, 0.6], size: [0.08, 0.1, 1.2], bevel: 0.02 });
  const ship = craft(THREE, { parts }, { seed, shade: 0.45 });
  spaceHullSkin(THREE, ship, plating, 0.3);
  return ship;
}

/* A faceted hull piece with chamfered corners; texture laid on by metres. */
function spaceSegment(THREE, [z0, z1, w0, h0, w1, h1, y], out) {
  const ring = (w, h) => { const x = w / 2, v = h / 2, cx = Math.min(x, v) * 0.34, cy = v * 0.34; return [[x - cx, v], [x, v - cy], [x, -v + cy], [x - cx, -v], [-x + cx, -v], [-x, -v + cy], [-x, v - cy], [-x + cx, v]]; };
  const a = ring(w0, h0).map(([x, v]) => [x, v + y, z0]), b = ring(w1, h1).map(([x, v]) => [x, v + y, z1]);
  const tri = (p, q, r) => {
    const n = spaceUnit(spaceCross(spaceSub(q, p), spaceSub(r, p)));
    for (const v of [p, q, r]) {
      out.position.push(...v); out.normal.push(...n);
      const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
      out.uv.push((ax >= ay && ax >= az ? v[2] : v[0]) / 46, (ay >= ax && ay >= az ? v[2] : v[1]) / 46);
    }
  };
  for (let i = 0; i < 8; i += 1) { const j = (i + 1) % 8; tri(a[i], b[j], a[j]); tri(a[i], b[i], b[j]); }
  for (let i = 1; i < 7; i += 1) { tri(a[0], a[i], a[i + 1]); tri(b[0], b[i + 1], b[i]); }
}

function spaceDreadnought(THREE, plating, seed) {
  const next = spaceRandom(seed + 63), group = new THREE.Group(), made = [];
  const keep = (x) => { made.push(x); return x; };
  const material = (colour, extra = {}) => keep(new THREE.MeshStandardMaterial({ color: colour, metalness: 0.72, roughness: 0.46, envMapIntensity: 1.2, ...extra }));
  const plate = material('#aab0ba', { map: plating, bumpMap: plating, bumpScale: 1.4 }), trim = material('#545862', { map: plating }), red = material('#8c3a2c', { map: plating, roughness: 0.55 });
  const solid = (list, mat) => {
    const out = { position: [], normal: [], uv: [] };
    for (const piece of list) spaceSegment(THREE, piece, out);
    const g = keep(new THREE.BufferGeometry());
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) g.setAttribute(name, new THREE.Float32BufferAttribute(out[name], size));
    const mesh = new THREE.Mesh(g, mat); mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
  };
  solid(SPACE_HULL, plate); solid(SPACE_TOWER, plate);
  // Bow prongs, side sponsons and the armour belts.
  const extras = [], belts = [];
  for (const side of [-1, 1]) {
    for (const [z0, z1, w0, h0, w1, h1, y] of [[-430, -250, 3, 3, 16, 14, -6], [100, 270, 16, 20, 26, 30, -10]]) {
      const x = side * (z0 < 0 ? 26 : 112), local = { position: [], normal: [], uv: [] };
      spaceSegment(THREE, [z0, z1, w0, h0, w1, h1, y], local);
      const g = keep(new THREE.BufferGeometry());
      for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) g.setAttribute(name, new THREE.Float32BufferAttribute(local[name], size));
      const mesh = new THREE.Mesh(g, z0 < 0 ? trim : plate); mesh.position.x = x; mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
    }
  }
  for (const [z0, z1, w0, , w1, , y] of SPACE_HULL) if (z1 - z0 > 60) {
    belts.push([z0 + 4, z1 - 4, w0 + 4, 5, w1 + 4, 5, y + 1]);
    extras.push([z0 + (z1 - z0) * 0.3, z0 + (z1 - z0) * 0.55, w0 * 0.3, 8, w1 * 0.3, 8, y + 16 + (z0 < -130 ? -4 : 8)]);
  }
  solid(belts, trim); solid(extras, red);

  /* greebles: thousands of boxes, pipes and domes on the hull's faces */
  const boxes = [], pipes = [], domes = [], windows = [], lamps = [];
  for (const [z0, z1, w0, h0, w1, h1, y] of SPACE_HULL.concat(SPACE_TOWER)) {
    const long = z1 - z0, size = (w0 + w1) / 2;
    const many = Math.round((long * size) / 190);
    for (let i = 0; i < many; i += 1) {
      const k = next(), z = z0 + k * long, half = (w0 + (w1 - w0) * k) / 2, high = (h0 + (h1 - h0) * k) / 2;
      const flatHalf = half - Math.min(half, high) * 0.34, top = next() < 0.72 ? 1 : -1;
      const x = (next() - 0.5) * 2 * flatHalf * 0.92, s = 1.5 + next() ** 3 * 11, tall = 0.6 + next() ** 3 * 5;
      const kind = next();
      if (kind < 0.7) boxes.push([x, y + top * (high + tall / 2 - 0.2), z, s * (0.4 + next()), tall, s * (0.4 + next() * 1.6), next() < 0.14 ? 1 : next() < 0.5 ? 2 : 0]);
      else if (kind < 0.9) pipes.push([x, y + top * (high + 0.9), z, 0.5 + next() * 1.3, 6 + next() * 24, next() < 0.75 ? 0 : 1]);
      else domes.push([x, y + top * high, z, 1.5 + next() * 4]);
    }
    // Side walls: rows of windows and machinery in the trench.
    for (const side of [-1, 1]) {
      const rows = Math.max(1, Math.floor((Math.min(h0, h1) * 0.55) / 4.5));
      for (let row = 0; row < rows; row += 1) {
        if (next() < 0.35) continue;
        for (let z = z0 + 3; z < z1 - 3; z += 2.6) {
          if (next() < 0.42) { if (next() < 0.25) z += 7; continue; }
          const k = (z - z0) / long, half = (w0 + (w1 - w0) * k) / 2, high = (h0 + (h1 - h0) * k) / 2;
          const v = -high * 0.55 + row * ((high * 1.1) / rows) + 1.5;
          windows.push([side * (half + 0.45), y + v, z, Math.atan(((w1 - w0) / 2 / long) * side), next()]);
        }
      }
      for (let i = 0; i < long / 9; i += 1) {
        const k = next(), half = (w0 + (w1 - w0) * k) / 2, high = (h0 + (h1 - h0) * k) / 2;
        boxes.push([side * (half + 0.6), y + (next() - 0.5) * high, z0 + k * long, 1 + next() * 3, 1 + next() * 4, 2 + next() * 8, next() < 0.5 ? 2 : 0]);
      }
    }
  }
  // Windows round the bridge, masts and running lights.
  for (let x = -44; x <= 44; x += 3) windows.push([x, 120, 171.5, Math.PI / 2, 0.2], [x, 116, 171.5, Math.PI / 2, 0.9]);
  for (let i = 0; i < 26; i += 1) { const tall = 10 + next() * 34, x = (next() - 0.5) * 60, z = 110 + next() * 120; pipes.push([x, 90 + tall / 2, z, 0.35, tall, 2]); if (i % 3 === 0) lamps.push([x, 91 + tall, z, 0]); }
  for (let z = -240; z <= 300; z += 45) for (const side of [-1, 1]) { const piece = SPACE_HULL.find(([a, b]) => z >= a && z <= b); if (piece) { const k = (z - piece[0]) / (piece[1] - piece[0]); lamps.push([side * ((piece[2] + (piece[4] - piece[2]) * k) / 2 + 1), 0, z, side > 0 ? 1 : 2]); } }

  const dummy = new THREE.Object3D(), colour = new THREE.Color();
  const scatter = (geometry, mat, list, place, tint) => {
    const mesh = new THREE.InstancedMesh(keep(geometry), mat, list.length);
    list.forEach((item, i) => { dummy.position.set(item[0], item[1], item[2]); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); place(item); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); if (tint) mesh.setColorAt(i, tint(item, i)); });
    mesh.receiveShadow = true; group.add(mesh);
    return mesh;
  };
  const grey = material('#ffffff', { map: plating });
  scatter(new THREE.BoxGeometry(1, 1, 1), grey, boxes, (b) => dummy.scale.set(b[3], b[4], b[5]), (b) => colour.set(b[6] === 1 ? '#8c4434' : b[6] === 2 ? '#4a4e58' : '#868b95')).castShadow = true;
  scatter(new THREE.CylinderGeometry(1, 1, 1, 8), material('#6a6e78'), pipes, (p) => { dummy.scale.set(p[3], p[4], p[3]); if (p[5] === 0) dummy.rotation.x = Math.PI / 2; else if (p[5] === 1) dummy.rotation.z = Math.PI / 2; });
  scatter(new THREE.SphereGeometry(1, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), material('#8a8f9a'), domes, (d) => dummy.scale.set(d[3], d[1] < 0 ? -d[3] * 0.6 : d[3] * 0.6, d[3]));
  const lit = keep(new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: true }));
  scatter(new THREE.BoxGeometry(0.3, 1.1, 1.5), lit, windows, (w) => { dummy.rotation.y = w[3]; }, (w) => colour.set(w[4] < 0.7 ? '#ffc978' : w[4] < 0.92 ? '#bfe4ff' : '#ff7a50').multiplyScalar(1.5 + w[4]));
  const beacons = scatter(new THREE.SphereGeometry(1.1, 8, 6), keep(new THREE.MeshBasicMaterial({ color: '#ffffff' })), lamps, () => {}, (l) => colour.set(l[3] === 0 ? '#ff2a20' : l[3] === 1 ? '#40ff80' : '#ff4040').multiplyScalar(4));

  /* drives */
  const nozzles = [], bell = keep(new THREE.LatheGeometry([[15, 0], [20, 14], [21, 26], [18.5, 26], [15, 14], [10, 4]].map(([r, v]) => new THREE.Vector2(r, v)), 28));
  const inner = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 3.4, 6) }));
  for (const [x, y, s] of [[-42, 0, 1], [42, 0, 1], [0, 2, 1.15], [-78, -6, 0.55], [78, -6, 0.55], [-20, -22, 0.45], [20, -22, 0.45]]) {
    const mesh = new THREE.Mesh(bell, trim); mesh.rotation.x = Math.PI / 2; mesh.scale.setScalar(s); mesh.position.set(x, y, 336); group.add(mesh);
    const core = new THREE.Mesh(keep(new THREE.CircleGeometry(15 * s, 28)), inner); core.position.set(x, y, 340 + 6 * s); group.add(core);
    nozzles.push([x, y, 340 + 26 * s, 15 * s]);
  }

  /* turrets that turn after the pilot */
  const baseGeometry = keep(new THREE.CylinderGeometry(6, 7.5, 3.5, 10)), headGeometry = keep(new THREE.BoxGeometry(8, 4.4, 8.4)), barrel = keep(new THREE.CylinderGeometry(0.75, 0.9, 13, 8).rotateX(Math.PI / 2).translate(0, 0, 8));
  const turrets = SPACE_TURRETS.map(([x, y, z]) => {
    const base = new THREE.Mesh(baseGeometry, trim); base.position.set(x, y - 2.6, z); base.castShadow = true; group.add(base);
    const head = new THREE.Group(); head.position.set(x, y, z);
    const top = new THREE.Mesh(headGeometry, plate); head.add(top);
    for (const side of [-1, 1]) { const tube = new THREE.Mesh(barrel, trim); tube.position.set(side * 2, 0.3, 0); head.add(tube); }
    const eye = new THREE.Mesh(keep(new THREE.BoxGeometry(2.4, 0.7, 0.3)), keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.6, 0.3) }))); eye.position.set(0, 0.8, 4.3); head.add(eye);
    group.add(head);
    return head;
  });

  /* the reactor vents: what must be broken */
  const collar = keep(new THREE.TorusGeometry(15, 3.4, 10, 36)), heart = keep(new THREE.IcosahedronGeometry(7, 3)), spoke = keep(new THREE.BoxGeometry(31, 0.9, 1.6)), hoop = keep(new THREE.TorusGeometry(9, 0.8, 8, 32));
  const cores = SPACE_CORES.map(([x, y, z]) => {
    const vent = new THREE.Group(); vent.position.set(x, y, z);
    vent.lookAt(x + (x ? Math.sign(x) : 0), y + (x ? 0 : 1), z);
    vent.add(new THREE.Mesh(collar, red));
    const glow = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.4, 0.5, 0.12) }));
    const orb = new THREE.Mesh(heart, glow); vent.add(orb);
    for (let i = 0; i < 6; i += 1) { const bar = new THREE.Mesh(spoke, trim); bar.rotation.z = (i * Math.PI) / 6; bar.position.z = 8.4; vent.add(bar); }
    for (const [wide, deep, mat] of [[1, 8.4, trim], [1.45, 6, plate]]) { const ring = new THREE.Mesh(hoop, mat); ring.scale.setScalar(wide); ring.position.z = deep; vent.add(ring); }
    const drum = new THREE.Mesh(keep(new THREE.CylinderGeometry(17, 20, 12, 24, 1, true).rotateX(Math.PI / 2).translate(0, 0, -5)), trim); vent.add(drum);
    group.add(vent);
    return { vent, orb, glow };
  });

  group.position.set(...SPACE_CAPITAL.at); group.rotation.y = SPACE_CAPITAL.yaw;
  const windowsCount = windows.length, greebles = boxes.length + pipes.length + domes.length;
  return { group, turrets, cores, nozzles, beacons, report: { windows: windowsCount, greebles }, dispose() { for (const m of made) m.dispose(); group.traverse((o) => o.isInstancedMesh && o.dispose()); } };
}

/* One normal for every corner that several faces share. */
function spaceSmooth(g) {
  g.computeVertexNormals();
  const p = g.attributes.position.array, n = g.attributes.normal.array, at = new Map();
  const key = (i) => `${Math.round(p[i] * 1e4)},${Math.round(p[i + 1] * 1e4)},${Math.round(p[i + 2] * 1e4)}`;
  for (let i = 0; i < p.length; i += 3) { const k = key(i), s = at.get(k) || [0, 0, 0]; at.set(k, [s[0] + n[i], s[1] + n[i + 1], s[2] + n[i + 2]]); }
  for (let i = 0; i < p.length; i += 3) n.set(spaceUnit(at.get(key(i))), i);
}

function spaceAsteroids(THREE, rocks, noise, seed) {
  const next = spaceRandom(seed + 77), group = new THREE.Group(), made = [];
  const material = new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.92, metalness: 0.08, bumpMap: noise, bumpScale: 3, envMapIntensity: 0.7 });
  made.push(material);
  const dummy = new THREE.Object3D(), v = new THREE.Vector3(), tint = new THREE.Color();
  // Big rocks get the fine shape, pebbles a light one.
  const sets = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => {
    const kind = n % 4, big = n > 3;
    const g = new THREE.IcosahedronGeometry(1, big ? 9 : 3), p = g.attributes.position, colour = new Float32Array(p.count * 3);
    const craters = Array.from({ length: 16 }, () => ({ at: new THREE.Vector3(next() - 0.5, next() - 0.5, next() - 0.5).normalize(), r: 0.12 + next() ** 2 * 0.5 }));
    const o = kind * 3.7 + seed;
    const lump = (x, y, z, f) => Math.sin(x * f + o) * Math.sin(y * f * 1.21 + o * 2) * Math.sin(z * f * 0.93 + o * 3);
    for (let i = 0; i < p.count; i += 1) {
      v.fromBufferAttribute(p, i).normalize();
      let r = 1 + 0.42 * lump(v.x + v.y * 0.4, v.y + v.z * 0.4, v.z, 2.2) + 0.2 * lump(v.z, v.x, v.y, 4.6) + 0.09 * lump(v.y, v.z, v.x, 10.5) + 0.045 * lump(v.x, v.z, v.y, 23);
      let pit = 0;
      for (const c of craters) { const d = v.distanceTo(c.at) / c.r; if (d < 1.3) { const bowl = d < 1 ? (d * d - 1) * 0.6 : 0, rim = Math.max(0, 1 - Math.abs(d - 1) / 0.3) * 0.3; r += (bowl + rim) * c.r * 0.42; pit += (bowl - rim) * 0.5; } }
      p.setXYZ(i, v.x * r * (kind === 1 ? 1.45 : 1), v.y * r * (kind === 2 ? 0.62 : 0.85), v.z * r);
      const shade = 0.26 + pit * 0.22 + 0.1 * lump(v.x, v.y, v.z, 7) + 0.07 * lump(v.z, v.y, v.x, 31);
      colour.set([shade * 1.08, shade * 0.95, shade * 0.83], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colour, 3)); spaceSmooth(g); made.push(g);
    const mine = rocks.filter((r) => r.kind === kind && r.size > 12 === big), mesh = new THREE.InstancedMesh(g, material, mine.length);
    mine.forEach((rock, i) => mesh.setColorAt(i, tint.setRGB(0.8 + next() * 0.4, 0.8 + next() * 0.3, 0.8 + next() * 0.25)));
    group.add(mesh);
    return { mesh, mine };
  });
  return {
    group,
    update(time) {
      for (const { mesh, mine } of sets) {
        mine.forEach((rock, i) => { dummy.position.set(...rock.at); dummy.rotation.set(rock.turn[0] + time * rock.spin, rock.turn[1] + time * rock.spin * 0.6, rock.turn[2]); dummy.scale.setScalar(rock.size); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); });
        mesh.instanceMatrix.needsUpdate = true;
        if (!mesh.boundingSphere) mesh.computeBoundingSphere();
      }
    },
    dispose() { for (const m of made) m.dispose(); for (const s of sets) s.mesh.dispose(); },
  };
}

/* All the flashes, flames, smoke and lines of one battle, in two draws. */
function spaceSparks(THREE, noise, seed, quality) {
  const next = spaceRandom(seed + 2), group = new THREE.Group();
  const instanced = (most, layout, vertexShader, fragmentShader, uniforms, order) => {
    const geometry = new THREE.InstancedBufferGeometry(), plane = new THREE.PlaneGeometry(1, 1);
    geometry.setIndex(plane.index); geometry.setAttribute('position', plane.attributes.position);
    for (const [name, size] of Object.entries(layout)) { const a = new THREE.InstancedBufferAttribute(new Float32Array(most * size), size); a.setUsage(THREE.DynamicDrawUsage); geometry.setAttribute(name, a); }
    geometry.instanceCount = 0;
    const material = new THREE.ShaderMaterial({ uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    const mesh = new THREE.Mesh(geometry, material); mesh.frustumCulled = false; mesh.renderOrder = order; group.add(mesh);
    return { geometry, material, most };
  };
  const puffs = instanced(quality ? 1100 : 600, { iAt: 3, iData: 4, iColour: 3 }, SPACE_PUFF_VERTEX, SPACE_PUFF, { noise: { value: noise } }, 5);
  const lines = instanced(quality ? 1500 : 800, { iFrom: 3, iTo: 3, iColour: 3, iWide: 1 }, SPACE_STREAK_VERTEX, SPACE_STREAK, {}, 6);
  let live = [], flying = [], lineCount = 0, puffCount = 0;
  const putPuff = (at, size, turn, kind, t, colour) => {
    if (puffCount >= puffs.most) return;
    const i = puffCount++, a = puffs.geometry.attributes;
    a.iAt.array.set(at, i * 3); a.iData.array.set([size, turn, kind, t], i * 4); a.iColour.array.set(colour, i * 3);
  };
  const line = (from, to, wide, colour) => {
    if (lineCount >= lines.most) return;
    const i = lineCount++, a = lines.geometry.attributes;
    a.iFrom.array.set(from, i * 3); a.iTo.array.set(to, i * 3); a.iColour.array.set(colour, i * 3); a.iWide.array[i] = wide;
  };
  const puff = (at, { kind = 0, size = 2, grow = 0, life = 0.4, colour = [1, 1, 1], speed = [0, 0, 0], delay = 0 } = {}) => {
    if (live.length > puffs.most) live.shift();
    live.push({ at: [...at], kind, size, grow, life, colour, speed, age: -delay, turn: next() * 6.3 });
  };
  const shards = (at, many, speed, colour, life, wide = 0.35) => {
    for (let i = 0; i < many; i += 1) {
      const way = spaceUnit([next() - 0.5, next() - 0.5, next() - 0.5]), fast = speed * (0.25 + next());
      flying.push({ at: [...at], v: spaceScale(way, fast), age: 0, life: life * (0.4 + next()), colour, wide });
    }
    if (flying.length > 700) flying.splice(0, flying.length - 700);
  };
  const explode = (at, size) => {
    const jitter = (k) => [at[0] + (next() - 0.5) * size * k, at[1] + (next() - 0.5) * size * k, at[2] + (next() - 0.5) * size * k];
    puff(at, { size: size * 4.5, grow: 2, life: 0.25, colour: [1.6, 1, 0.55] });
    for (let i = 0; i < (quality ? 9 : 5); i += 1) puff(jitter(0.9), { kind: 1, size: size * (0.6 + next() * 0.6), grow: size * 1.1, life: 0.8 + next() * 0.9, speed: spaceScale([next() - 0.5, next() - 0.5, next() - 0.5], size * 1.6), delay: i * 0.035 });
    for (let i = 0; i < (quality ? 6 : 3); i += 1) puff(jitter(1.4), { kind: 2, size: size * 1.5, grow: size * 1.2, life: 2.2 + next(), colour: [0.07, 0.06, 0.06], speed: spaceScale([next() - 0.5, next() - 0.5, next() - 0.5], size), delay: 0.25 });
    puff(at, { kind: 3, size: size * 2, grow: size * 8, life: 0.4, colour: [0.4, 0.24, 0.14] });
    shards(at, quality ? 46 : 24, size * 7, [3.2, 1.5, 0.45], 1.1, size * 0.045);
    shards(at, 14, size * 3, [1.4, 0.35, 0.08], 2.4, size * 0.1);
  };
  return {
    group, puff, shards, explode, line, putPuff,
    begin() { lineCount = 0; puffCount = 0; },
    end(dt) {
      live = live.filter((p) => {
        p.age += dt;
        if (p.age >= p.life) return false;
        if (p.age < 0) return true;
        p.at = spaceAdd(p.at, p.speed, dt);
        const t = p.age / p.life;
        putPuff(p.at, p.size + p.grow * (1 - (1 - t) ** 2), p.turn, p.kind, t, p.colour);
        return true;
      });
      flying = flying.filter((s) => {
        s.age += dt;
        if (s.age >= s.life) return false;
        s.v = spaceScale(s.v, Math.exp(-dt * 1.3));
        s.at = spaceAdd(s.at, s.v, dt);
        line(s.at, spaceAdd(s.at, s.v, -0.05), s.wide, spaceScale(s.colour, 1 - s.age / s.life));
        return true;
      });
      for (const [set, count] of [[puffs, puffCount], [lines, lineCount]]) {
        set.geometry.instanceCount = count;
        for (const [name, a] of Object.entries(set.geometry.attributes)) if (name !== 'position') a.needsUpdate = true;
      }
    },
    clear() { live = []; flying = []; },
    dispose() { for (const s of [puffs, lines]) { s.geometry.dispose(); s.material.dispose(); } },
  };
}

/* What is seen from the seat: canopy frame, coaming, two screens and the grips. */
function spaceCockpit(THREE, plating, seed) {
  const dark = '#242830', parts = [];
  const rail = (path, radius) => parts.push({ shape: 'sweep', finish: 'metal', colour: '#3a4048', mirror: 'x', path, radius, sides: 8 });
  rail([[1.55, -0.75, -1.1], [1.28, 0.05, -1.35], [0.82, 0.66, -1.55], [0.3, 0.86, -1.65], [0, 0.89, -1.66]], 0.045);
  rail([[1.5, -0.7, -1.1], [0.95, -0.5, -1.9], [0.45, -0.42, -2.3]], 0.035);
  rail([[1.62, -0.72, -0.9], [1.7, 0.1, -0.7], [1.3, 0.85, -0.6]], 0.06);
  parts.push({ shape: 'box', finish: 'plastic', colour: dark, at: [0, -0.86, -1.35], size: [1.5, 0.3, 0.34], turn: [-0.35, 0, 0], bevel: 0.09 });
  parts.push({ shape: 'box', finish: 'plastic', colour: '#15171c', at: [0, -0.67, -1.45], size: [0.62, 0.07, 0.34], bevel: 0.03 });
  parts.push({ shape: 'box', finish: 'metal', colour: '#343a44', mirror: 'x', at: [1.12, -0.82, -1.22], turn: [-0.2, -0.5, -0.12], size: [0.85, 0.34, 0.42], bevel: 0.08 });
  parts.push({ shape: 'box', finish: 'plastic', colour: dark, mirror: 'x', at: [1.6, -0.78, -0.7], size: [0.4, 0.3, 1.1], bevel: 0.08 });
  parts.push({ shape: 'box', finish: 'glow', colour: '#2ad0ff', mirror: 'x', at: [0.42, -0.72, -1.21], size: [0.035, 0.018, 0.02], repeat: { count: 5, step: [0.055, 0, 0] } });
  parts.push({ shape: 'box', finish: 'glow', colour: '#ffa030', at: [-0.2, -0.72, -1.2], size: [0.04, 0.018, 0.02], repeat: { count: 6, step: [0.08, 0, 0] } });
  parts.push({ shape: 'turn', finish: 'rubber', at: [0, -0.86, -0.95], profile: [[0.02, -0.14], [0.035, 0], [0.05, 0.12], [0.02, 0.16]] });
  const group = craft(THREE, { parts }, { seed, shade: 0 });
  spaceHullSkin(THREE, group, plating, 2.2);
  const screens = [-1, 1].map((side) => {
    const canvas = spaceCanvas(256, 160, () => {}), texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.25), new THREE.MeshBasicMaterial({ map: texture }));
    mesh.position.set(side * 0.56, -0.73, -1.12); mesh.rotation.set(-0.35, -side * 0.25, 0); group.add(mesh);
    return { canvas, texture, mesh };
  });
  const light = new THREE.PointLight('#57c8ff', 0.5, 3, 2); light.position.set(0, -0.4, -1); group.add(light);
  group.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = false; o.renderOrder = 10; } });
  return { group, screens };
}

/* Dust motes that streak past and give the feel of speed. */
function spaceDust(seed, count = 140) {
  const next = spaceRandom(seed + 19);
  return Array.from({ length: count }, () => [next() * 240, next() * 240, next() * 240]);
}

/* ---------- sound ---------- */

function spaceSound() {
  const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
  let ctx = null, master = null, noise = null, hum = null, muted = false;
  const wake = () => {
    if (!Audio) return;
    if (!ctx) {
      ctx = new Audio(); master = ctx.createGain(); master.gain.value = muted ? 0 : 0.45; master.connect(ctx.destination);
      noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = noise.getChannelData(0); const next = spaceRandom(4);
      for (let i = 0; i < data.length; i += 1) data[i] = next() * 2 - 1;
      const gain = ctx.createGain(), filter = ctx.createBiquadFilter(), source = ctx.createBufferSource(), o = ctx.createOscillator(), og = ctx.createGain();
      source.buffer = noise; source.loop = true; filter.type = 'lowpass'; filter.frequency.value = 220; gain.gain.value = 0.12;
      source.connect(filter); filter.connect(gain); gain.connect(master); source.start();
      o.type = 'sawtooth'; o.frequency.value = 48; og.gain.value = 0.03; const soft = ctx.createBiquadFilter(); soft.type = 'lowpass'; soft.frequency.value = 180; o.connect(soft); soft.connect(og); og.connect(master); o.start();
      hum = { gain, filter, o };
    }
    ctx.resume?.();
  };
  const tone = (type, from, to, loud, long, when = 0) => {
    if (!ctx) return;
    const at = ctx.currentTime + when, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + long);
    g.gain.setValueAtTime(loud, at); g.gain.exponentialRampToValueAtTime(0.001, at + long); o.connect(g); g.connect(master); o.start(at); o.stop(at + long + 0.03);
  };
  const rush = (from, to, loud, long, type = 'lowpass') => {
    if (!ctx) return;
    const at = ctx.currentTime, s = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    s.buffer = noise; f.type = type; f.frequency.setValueAtTime(from, at); f.frequency.exponentialRampToValueAtTime(to, at + long);
    g.gain.setValueAtTime(loud, at); g.gain.exponentialRampToValueAtTime(0.001, at + long); s.connect(f); f.connect(g); g.connect(master); s.start(at, (at * 0.37) % 1); s.stop(at + long + 0.03);
  };
  return {
    wake,
    mute(value = true) { muted = value; if (master) master.gain.value = value ? 0 : 0.45; },
    engine(speed, boosting) { if (!hum) return; const t = ctx.currentTime; hum.filter.frequency.setTargetAtTime(160 + speed * 5 + (boosting ? 500 : 0), t, 0.1); hum.gain.gain.setTargetAtTime(0.06 + speed / 900 + (boosting ? 0.1 : 0), t, 0.1); hum.o.frequency.setTargetAtTime(38 + speed * 0.5, t, 0.1); },
    event(e, near = 1) {
      if (e.type === 'fire') { tone('sawtooth', 950, 160, 0.09, 0.12); tone('square', 1900, 420, 0.03, 0.07); }
      else if (e.type === 'enemyfire') tone('square', 420, 90, 0.07 * near, 0.18);
      else if (e.type === 'missile') { rush(400, 3200, 0.25, 0.7, 'bandpass'); tone('sine', 180, 60, 0.15, 0.3); }
      else if (e.type === 'kill' || e.type === 'blast') { rush(1800, 60, 0.7 * near, 1.1); tone('sine', 90, 28, 0.6 * near, 0.7); }
      else if (e.type === 'hurt') { if (e.shield) { tone('sine', 640, 220, 0.25, 0.25); tone('triangle', 1300, 500, 0.1, 0.2); } else { rush(900, 80, 0.6, 0.35); tone('square', 110, 40, 0.2, 0.25); } }
      else if (e.type === 'spark' && near > 0.3) rush(3000, 800, 0.1 * near, 0.08, 'highpass');
      else if (e.type === 'jump') tone('sine', 120, 1400, 0.1 * near, 0.45);
      else if (e.type === 'locked') { tone('square', 1500, 1500, 0.08, 0.07); tone('square', 1900, 1900, 0.08, 0.12, 0.09); }
      else if (e.type === 'wave' || e.type === 'exposed') for (let i = 0; i < 3; i += 1) tone('triangle', 440 * 1.26 ** i, 440 * 1.26 ** i, 0.16, 0.22, i * 0.16);
      else if (e.type === 'won') [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.22, 0.7, i * 0.18));
      else if (e.type === 'lost') [330, 262, 196, 131].forEach((f, i) => tone('sawtooth', f, f * 0.96, 0.12, 0.8, i * 0.28));
      else if (e.type === 'alarm') tone('square', 880, 660, 0.06, 0.16);
    },
    dispose() { ctx?.close?.(); ctx = null; hum = null; },
  };
}

/* ---------- the screen ---------- */

function spaceScreen(parent, onTouch) {
  const doc = globalThis.document, home = parent || doc.body;
  const root = doc.createElement('div'); root.dataset.spaceHud = '';
  root.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:20;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;user-select:none;-webkit-user-select:none;';
  if (parent) root.style.position = 'absolute';
  const canvas = doc.createElement('canvas'); canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;';
  root.appendChild(canvas);
  const coarse = Boolean(globalThis.matchMedia?.('(pointer: coarse)')?.matches);
  if (coarse) {
    const make = (label, css, name) => {
      const el = doc.createElement('div'); el.textContent = label;
      el.style.cssText = `position:absolute;pointer-events:auto;touch-action:none;display:flex;align-items:center;justify-content:center;border:2px solid rgba(120,220,255,.55);background:rgba(10,30,50,.35);color:#cfefff;border-radius:50%;font-size:12px;${css}`;
      const off = (e) => { e.preventDefault(); onTouch(name, false); };
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); onTouch(name, true); });
      el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('pointerleave', off);
      root.appendChild(el);
      return el;
    };
    make('FIRE', 'right:18px;bottom:96px;width:84px;height:84px;', 'fire');
    make('MISSILE', 'right:112px;bottom:66px;width:66px;height:66px;', 'missile');
    make('BOOST', 'right:30px;bottom:196px;width:62px;height:62px;', 'boost');
    make('VIEW', 'right:14px;top:64px;width:48px;height:48px;', 'view');
    const pad = doc.createElement('div');
    pad.style.cssText = 'position:absolute;left:18px;bottom:66px;width:132px;height:132px;border-radius:50%;border:2px solid rgba(120,220,255,.45);background:rgba(10,30,50,.25);pointer-events:auto;touch-action:none;';
    const nub = doc.createElement('div'); nub.style.cssText = 'position:absolute;left:42px;top:42px;width:48px;height:48px;border-radius:50%;background:rgba(150,225,255,.5);pointer-events:none;';
    pad.appendChild(nub); root.appendChild(pad);
    let finger = null;
    const move = (e) => {
      if (e.pointerId !== finger) return;
      const r = pad.getBoundingClientRect(), x = spaceClamp((e.clientX - r.left - r.width / 2) / 50, -1, 1), y = spaceClamp((e.clientY - r.top - r.height / 2) / 50, -1, 1);
      nub.style.transform = `translate(${x * 40}px, ${y * 40}px)`; onTouch('stick', [x, y]);
    };
    const end = (e) => { if (e.pointerId !== finger) return; finger = null; nub.style.transform = ''; onTouch('stick', [0, 0]); };
    pad.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); finger = e.pointerId; pad.setPointerCapture?.(finger); move(e); });
    pad.addEventListener('pointermove', move); pad.addEventListener('pointerup', end); pad.addEventListener('pointercancel', end);
  }
  home.appendChild(root);
  return { root, canvas, g: canvas.getContext('2d'), touch: coarse, dispose() { root.remove(); } };
}

/* The radar as a disc: ahead is up, a stalk shows above or below. */
function spaceRadar(g, x, y, r, state) {
  const p = state.player;
  g.save(); g.translate(x, y);
  g.fillStyle = 'rgba(4,20,34,0.66)'; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill();
  g.strokeStyle = 'rgba(110,215,255,0.55)'; g.lineWidth = 1.5; g.stroke();
  g.strokeStyle = 'rgba(110,215,255,0.2)'; g.beginPath(); g.arc(0, 0, r * 0.5, 0, 7); g.moveTo(-r, 0); g.lineTo(r, 0); g.moveTo(0, -r); g.lineTo(0, r); g.moveTo(0, 0); g.lineTo(-r * 0.6, -r * 0.8); g.moveTo(0, 0); g.lineTo(r * 0.6, -r * 0.8); g.stroke();
  const dot = (pos, colour, size) => {
    const local = spaceUnturn(p.q, spaceSub(pos, p.pos)), far = spaceLong(local), flat = Math.hypot(local[0], local[2]) || 1;
    const reach = Math.min(1, Math.sqrt(far / 1400)) * r * 0.92;
    const sx = (local[0] / flat) * reach, sy = (local[2] / flat) * reach, up = spaceClamp(local[1] / 300, -1, 1) * r * 0.28;
    g.strokeStyle = colour; g.fillStyle = colour; g.beginPath(); g.moveTo(sx, sy); g.lineTo(sx, sy - up); g.stroke();
    g.fillRect(sx - size / 2, sy - up - size / 2, size, size);
  };
  dot(SPACE_CAPITAL.at, '#ffae42', 9);
  for (const t of state.turrets) if (t.hull > 0) dot(t.pos, '#c8702c', 3);
  if (state.exposed) for (const c of state.cores) if (c.hull > 0) dot(c.pos, '#ffee55', 7);
  for (const e of state.enemies) if (e.age >= 0) dot(e.pos, e.id === state.target ? '#ffffff' : '#ff4a4a', e.ace ? 7 : 5);
  for (const m of state.missiles) dot(m.pos, '#8ff0ff', 2);
  g.fillStyle = '#bff0ff'; g.beginPath(); g.moveTo(0, -6); g.lineTo(5, 5); g.lineTo(-5, 5); g.fill();
  g.restore();
}

const SPACE_KEYS = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'faster', KeyS: 'slower', KeyA: 'left', KeyD: 'right', KeyI: 'up', KeyK: 'down',
  KeyQ: 'rollLeft', KeyE: 'rollRight', ShiftLeft: 'boost', ShiftRight: 'boost', Space: 'fire', KeyF: 'missile', Enter: 'missile',
};

/* ---------- the game ---------- */

/**
 * The whole battle. options: renderer, scene, camera, seed, waves (fighter waves before the dreadnought opens),
 * quality 0 or 1, view 'chase' or 'cockpit', hud, sound, parent (element for the HUD), and for bloom the pass classes
 * EffectComposer, RenderPass, UnrealBloomPass, ShaderPass.
 */
function spaceBattle(THREE, { renderer, scene, camera, seed = 7, waves = 3, quality = 1, view = 'chase', hud = true, sound = true, parent, EffectComposer, RenderPass, UnrealBloomPass, ShaderPass } = {}) {
  const before = { tone: renderer.toneMapping, exposure: renderer.toneMappingExposure, shadows: renderer.shadowMap.enabled, shadowType: renderer.shadowMap.type, background: scene.background, environment: scene.environment, fog: scene.fog, ratio: renderer.getPixelRatio(), fov: camera.fov, near: camera.near, far: camera.far };
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setPixelRatio(Math.min(before.ratio, 1));
  camera.near = 1; camera.far = 90000; camera.updateProjectionMatrix();

  const sunWay = new THREE.Vector3(-0.72, 0.42, 0.42).normalize();
  const sky = spaceSky(THREE, renderer, seed, sunWay, quality);
  scene.background = sky.background; scene.environment = sky.environment; scene.fog = null;
  const world = new THREE.Group(); world.name = 'space-battle'; scene.add(world); world.add(sky.group);

  const sun = new THREE.DirectionalLight('#ffe7c8', 4.4), fill = new THREE.HemisphereLight('#5a78c0', '#3a2030', 0.9), back = new THREE.DirectionalLight('#4f8cff', 1.1);
  const middle = new THREE.Vector3(...SPACE_CAPITAL.at);
  sun.position.copy(middle).addScaledVector(sunWay, 900); sun.target.position.copy(middle);
  sun.castShadow = true; sun.shadow.mapSize.setScalar(quality ? 2048 : 1024);
  Object.assign(sun.shadow.camera, { left: -450, right: 450, top: 450, bottom: -450, near: 100, far: 1900 });
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 1.2; sun.shadow.autoUpdate = false; sun.shadow.needsUpdate = true;
  back.position.set(0.6, -0.5, -0.6);
  world.add(sun, sun.target, fill, back);

  const noise = spaceNoiseTexture(THREE, seed + 1), plating = spacePlating(THREE, seed), shipPlating = spacePlating(THREE, seed + 9);
  const capital = spaceDreadnought(THREE, plating, seed); world.add(capital.group);
  let state = spaceNew({ seed, waves });
  const asteroids = spaceAsteroids(THREE, state.rocks, noise, seed); world.add(asteroids.group); asteroids.update(0);
  const sparks = spaceSparks(THREE, noise, seed, quality); world.add(sparks.group);

  const player = new THREE.Group(), kestrel = spaceKestrel(THREE, shipPlating, seed); player.add(kestrel); world.add(player);
  kestrel.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = false; });
  const raider = spaceRaider(THREE, shipPlating, seed), aceShip = raider.clone(), gilt = new Map();
  // The ace flies the same ship in gold.
  aceShip.traverse((o) => {
    if (!o.isMesh || !o.material.clearcoat) return;
    if (!gilt.has(o.material)) { const m = o.material.clone(); m.color.set('#c8a44a'); gilt.set(o.material, m); }
    o.material = gilt.get(o.material);
  });
  for (const s of [raider, aceShip]) s.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = false; });
  const cockpit = spaceCockpit(THREE, shipPlating, seed); cockpit.group.visible = false; world.add(cockpit.group);

  const missileGeometry = new THREE.CylinderGeometry(0.16, 0.22, 2.4, 10).rotateX(Math.PI / 2), missileMaterial = new THREE.MeshStandardMaterial({ color: '#d8dce2', metalness: 0.8, roughness: 0.3 });
  const shieldGeometry = new THREE.SphereGeometry(1, 40, 28);
  const shields = [];
  const shieldFor = (colour, base, scale) => {
    const hits = [0, 1, 2, 3].map(() => new THREE.Vector4(0, 1, 0, -10));
    const mesh = new THREE.Mesh(shieldGeometry, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { colour: { value: new THREE.Color(...colour) }, time: { value: 0 }, base: { value: base }, hits: { value: hits } }, vertexShader: SPACE_PLANET_VERTEX, fragmentShader: SPACE_SHIELD }));
    mesh.scale.set(...scale); mesh.visible = false;
    let slot = 0, until = 0;
    const one = {
      mesh,
      hit(at, time) { mesh.updateMatrixWorld(); const d = mesh.worldToLocal(new THREE.Vector3(...at)).normalize(); hits[slot].set(d.x, d.y, d.z, time); slot = (slot + 1) % 4; until = time + 0.85; },
      tick(time) { mesh.material.uniforms.time.value = time; mesh.visible = time < until; },
    };
    shields.push(one);
    return one;
  };
  const mine = shieldFor([0.25, 0.9, 2.2], 0.25, [9, 5, 12]); world.add(mine.mesh);
  const theirs = shieldFor([1.6, 0.35, 0.25], 0.12, [150, 120, 430]); capital.group.add(theirs.mesh);
  const veil = shieldFor([0.3, 0.8, 1.6], 0, [11, 8, 11]); world.add(veil.mesh);

  const dust = spaceDust(seed, quality ? 150 : 80);
  const foes = new Map(), darts = new Map(), wakes = new Map();
  const audio = sound ? spaceSound() : null;
  const held = {}, stick = [0, 0], drag = { on: false, x: 0, y: 0, dx: 0, dy: 0, button: 0 };
  let mode = view === 'cockpit' ? 'cockpit' : 'chase', cycle = false, gone = false, shake = 0, clock = 0, message = null, hurt = 0, hitMark = 0, alarm = 0, screenClock = 0, intro = 0, kick = 0;
  const say = (text, sub = '', colour = '#9fe8ff', seconds = 3) => { message = { text, sub, colour, until: clock + seconds }; };

  const screen = hud ? spaceScreen(parent, (name, value) => {
    audio?.wake();
    if (name === 'stick') { stick[0] = value[0]; stick[1] = value[1]; return; }
    if (name === 'view') { if (value) api.setView(mode === 'chase' ? 'cockpit' : 'chase'); return; }
    if (value && state.result) { api.restart(); return; }
    held[`touch-${name}`] = value;
  }) : null;

  const down = (e) => {
    audio?.wake();
    if (e.code === 'KeyR') { api.restart(); return; }
    if (e.code === 'KeyC' || e.code === 'KeyV') { if (!e.repeat) api.setView(mode === 'chase' ? 'cockpit' : 'chase'); return; }
    if (e.code === 'KeyT' || e.code === 'Tab') { if (!e.repeat) cycle = true; e.preventDefault?.(); return; }
    if (e.code === 'KeyM') { api.muted = !api.muted; audio?.mute(api.muted); return; }
    if (SPACE_KEYS[e.code]) { held[e.code] = true; if (e.cancelable) e.preventDefault(); }
  };
  const up = (e) => { held[e.code] = false; };
  const blur = () => { for (const k of Object.keys(held)) held[k] = false; drag.on = false; };
  const element = renderer.domElement;
  const press = (e) => { audio?.wake(); if (e.pointerType === 'touch') return; drag.on = true; drag.button = e.button; drag.x = e.clientX; drag.y = e.clientY; drag.dx = drag.dy = 0; };
  const move = (e) => { if (drag.on) { drag.dx = spaceClamp((e.clientX - drag.x) / 130, -1, 1); drag.dy = spaceClamp((e.clientY - drag.y) / 130, -1, 1); } };
  const release = () => { drag.on = false; drag.dx = drag.dy = 0; };
  const menu = (e) => e.preventDefault();
  globalThis.addEventListener?.('keydown', down); globalThis.addEventListener?.('keyup', up); globalThis.addEventListener?.('blur', blur);
  globalThis.addEventListener?.('pointermove', move); globalThis.addEventListener?.('pointerup', release);
  element.addEventListener?.('pointerdown', press); element.addEventListener?.('contextmenu', menu);

  const size = new THREE.Vector2(); renderer.getSize(size);
  const frame = EffectComposer ? cinematicFrame(THREE, { renderer, scene, camera, EffectComposer, RenderPass, UnrealBloomPass, ShaderPass, quality, bloom: 0.42, radius: 0.5, threshold: 1.1, exposure: 1.05, blur: 0, vignette: 0.45 }) : null;
  const sized = size.clone();
  // Two samples smooth the plating well enough and cost far less than four.
  if (frame?.composer) for (const t of [frame.composer.renderTarget1, frame.composer.renderTarget2]) t.samples = quality ? 2 : 0;

  const playerQ = new THREE.Quaternion(), camQ = new THREE.Quaternion(), offset = new THREE.Vector3(), v = new THREE.Vector3(), w = new THREE.Vector3(), upWay = new THREE.Vector3();
  let settled = false;

  function input(extra) {
    const any = (name) => Object.entries(SPACE_KEYS).some(([code, n]) => n === name && held[code]);
    const axis = (a, b) => (any(a) ? 1 : 0) - (any(b) ? 1 : 0);
    return {
      pitch: spaceClamp(axis('up', 'down') - stick[1] - drag.dy, -1, 1),
      yaw: spaceClamp(axis('right', 'left') + stick[0] + drag.dx, -1, 1),
      roll: axis('rollRight', 'rollLeft'), throttle: axis('faster', 'slower'),
      boost: any('boost') || held['touch-boost'], fire: any('fire') || held['touch-fire'] || (drag.on && drag.button === 0),
      missile: any('missile') || held['touch-missile'] || (drag.on && drag.button === 2), cycle,
      ...extra,
    };
  }

  function placeCamera(dt) {
    const p = state.player;
    playerQ.set(...p.q);
    if (!settled) { camQ.copy(playerQ); settled = true; }
    camQ.slerp(playerQ, 1 - Math.exp(-dt * (mode === 'cockpit' ? 30 : 7)));
    intro = Math.min(1, intro + dt / 3);
    shake *= Math.exp(-dt * 6); kick += ((p.boosting ? 1 : 0) - kick) * (1 - Math.exp(-dt * 5));
    const jolt = () => Math.sin(clock * 67 + shake) * shake + Math.sin(clock * 41) * kick * 0.05;
    const inside = mode === 'cockpit' && state.result !== 'lost';
    if (inside) {
      camera.position.copy(player.position).add(offset.set(0, 1.15, -2.6).applyQuaternion(playerQ));
      camera.quaternion.copy(playerQ);
      camera.rotateZ(jolt() * 0.012); camera.rotateX(Math.cos(clock * 53) * shake * 0.01);
    } else {
      const ease = 1 - (1 - intro) ** 3;
      offset.set(0, 4.2 + (1 - ease) * 4, 24 + (p.speed - 60) * 0.035 + kick * 3).applyAxisAngle(upWay.set(0, 1, 0), (1 - ease) * -2.3);
      if (state.result === 'lost') offset.set(Math.sin(state.over * 0.4) * 55, 16, Math.cos(state.over * 0.4) * 55);
      offset.applyQuaternion(camQ);
      camera.position.copy(player.position).add(offset);
      camera.position.x += jolt() * 0.5; camera.position.y += Math.cos(clock * 53) * shake * 0.5;
      camera.up.set(0, 1, 0).applyQuaternion(camQ);
      v.set(0, 0, -1).applyQuaternion(playerQ).multiplyScalar(state.result === 'lost' ? 0 : 70 * ease).add(player.position);
      camera.lookAt(v);
    }
    const fov = (inside ? 72 : 62) + kick * 14;
    camera.fov += (fov - camera.fov) * Math.min(1, dt * 6);
    camera.near = inside ? 0.25 : 1; camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    cockpit.group.visible = inside; kestrel.visible = !inside && state.result !== 'lost';
    cockpit.group.position.copy(camera.position); cockpit.group.quaternion.copy(camera.quaternion); cockpit.group.translateY(0.14);
  }

  const near = (at) => spaceClamp(160 / (spaceLong(spaceSub(at, state.player.pos)) + 40), 0, 1);

  function react(e) {
    const at = e.at;
    audio?.event(e, at ? near(at) : 1);
    if (e.type === 'spark') {
      if (e.hull && e.shield) theirs.hit(at, clock);
      else { sparks.puff(at, { size: 7, life: 0.18, colour: [3, 1.7, 0.7] }); sparks.shards(at, 7, 34, [2.4, 1.3, 0.5], 0.45, 0.25); }
      if (e.rock) sparks.puff(at, { kind: 2, size: 4, grow: 8, life: 0.8, colour: [0.16, 0.12, 0.09] });
      if (e.thing?.kind === 'fighter') { hitMark = 0.18; if (e.shield) { veil.mesh.position.set(...e.thing.pos); veil.hit(at, clock); } } else if (e.thing) hitMark = 0.18;
    } else if (e.type === 'blast') sparks.explode(at, e.size);
    else if (e.type === 'kill') {
      sparks.explode(at, e.size); shake = Math.max(shake, near(at) * 0.6);
      if (e.thing.kind === 'fighter') say(e.thing.ace ? 'ACE DOWN' : 'SPLASH ONE', `+${e.thing.ace ? 500 : 150}`, '#ffd76a', 1.1);
      if (e.thing.kind === 'core') { say('VENT BREACHED', `${state.cores.filter((c) => c.hull > 0).length} left`, '#ffd76a', 2.4); for (let i = 0; i < 5; i += 1) sparks.puff(spaceAdd(at, [(i - 2) * 9, i * 4, (i % 2) * 12]), { kind: 1, size: 14, grow: 30, life: 1.4, delay: 0.2 + i * 0.18 }); }
    } else if (e.type === 'hurt') {
      shake = Math.min(1.2, shake + e.damage * 0.06); hurt = e.shield ? 0.45 : 1;
      if (e.shield) mine.hit(at, clock);
      else { sparks.shards(at, 18, 40, [2.6, 1.2, 0.4], 0.6, 0.2); sparks.puff(at, { kind: 1, size: 3, grow: 5, life: 0.5 }); }
      frame?.flash(e.shield ? [0.01, 0.05, 0.12] : [0.22, 0.02, 0.01]);
    } else if (e.type === 'fire') { for (const side of [-6.4, 6.4]) sparks.puff(spaceAdd(state.player.pos, spaceTurn(state.player.q, [side, -0.35, -5.5])), { size: 3.4, life: 0.06, colour: [0.6, 1.8, 2.6], speed: spaceScale(spaceTurn(state.player.q, [0, 0, -1]), state.player.speed) }); }
    else if (e.type === 'jump') { sparks.puff(at, { size: 70, life: 0.5, colour: [1.1, 1.6, 3.2] }); sparks.puff(at, { kind: 3, size: 4, grow: 60, life: 0.55, colour: [1, 1.6, 3] }); }
    else if (e.type === 'wave') say(`WAVE ${e.wave} OF ${state.waves}`, 'raiders jumping in', '#ff8a70');
    else if (e.type === 'exposed') say('DREADNOUGHT SHIELDS DOWN', 'destroy the 3 glowing reactor vents', '#ffd76a', 5);
    else if (e.type === 'lost') { sparks.explode(at, 14); shake = 1.4; }
  }

  function drawShips(dt) {
    const p = state.player;
    player.position.set(...p.pos);
    player.quaternion.set(...p.q);
    kestrel.rotation.set(p.turn[0] * 0.08, -p.turn[1] * 0.07, -p.turn[1] * 0.4);
    mine.mesh.position.copy(player.position); mine.mesh.quaternion.copy(player.quaternion);
    // Drive flames and their wakes.
    const flame = (at, colour, sizeOf, length, back3) => {
      sparks.putPuff(at, sizeOf * 2.6, clock, 0, 0, spaceScale(colour, 0.24));
      sparks.putPuff(at, sizeOf * 0.85, 0, 0, 0, [colour[0] + 0.4, colour[1] + 0.4, colour[2] + 0.4]);
      sparks.line(at, spaceAdd(at, back3, length), sizeOf * 0.6, spaceScale(colour, 0.6));
    };
    const back3 = spaceTurn(p.q, [0, 0, 1]), power = (p.boosting ? 1.9 : 0.55 + p.throttle * 0.7) * (0.94 + 0.06 * Math.sin(clock * 70));
    if (kestrel.visible) for (const side of [-1.95, 1.95]) {
      v.set(side, -0.05, 6.5).applyQuaternion(kestrel.quaternion).applyQuaternion(player.quaternion).add(player.position);
      flame(v.toArray(), [0.22, 0.75, 1.9], 1.15 * Math.min(1.3, power), 5.5 * power, back3);
    }

    const alive = new Set();
    for (const e of state.enemies) {
      if (e.age < 0) continue;
      alive.add(e.id);
      let ship = foes.get(e.id);
      if (!ship) { ship = new THREE.Group(); ship.add((e.ace ? aceShip : raider).clone()); if (e.ace) ship.scale.setScalar(1.3); world.add(ship); foes.set(e.id, ship); wakes.set(e.id, []); }
      ship.position.set(...e.pos);
      v.set(...e.pos).sub(w.set(...e.dir));
      ship.up.set(0, 1, 0); ship.lookAt(v); ship.rotateZ(e.bank * 0.9);
      const trail = wakes.get(e.id);
      const stern = spaceAdd(e.pos, e.dir, -4.6);
      trail.push(stern); if (trail.length > 16) trail.shift();
      for (let i = 1; i < trail.length; i += 1) sparks.line(trail[i - 1], trail[i], 0.5 + i * 0.07, spaceScale([1.3, 0.3, 0.08], (i / trail.length) ** 2));
      sparks.putPuff(stern, e.ace ? 12 : 9, 0, 0, 0, [1.3, 0.4, 0.1]);
      // A beacon keeps far raiders findable against the sky.
      const far = spaceLong(spaceSub(e.pos, p.pos));
      if (far > 160) sparks.putPuff(e.pos, far * 0.022, 0, 0, 0, e.ace ? [1.2, 0.9, 0.2] : [1, 0.12, 0.08]);
    }
    for (const [id, ship] of foes) if (!alive.has(id)) { world.remove(ship); foes.delete(id); wakes.delete(id); }

    const flying = new Set();
    for (const m of state.missiles) {
      flying.add(m.id);
      let dart = darts.get(m.id);
      if (!dart) { dart = { mesh: new THREE.Mesh(missileGeometry, missileMaterial), last: [...m.pos] }; world.add(dart.mesh); darts.set(m.id, dart); }
      dart.mesh.position.set(...m.pos); dart.mesh.lookAt(v.set(...m.pos).add(w.set(...m.dir)));
      flame(spaceAdd(m.pos, m.dir, -1.4), [1.9, 0.9, 0.25], 1, 5, spaceScale(m.dir, -1));
      const gap = spaceSub(m.pos, dart.last), steps = Math.floor(spaceLong(gap) / 2.6);
      for (let i = 1; i <= steps; i += 1) sparks.puff(spaceAdd(dart.last, gap, i / steps), { kind: 2, size: 1.3, grow: 4.5, life: 1.5, colour: [0.42, 0.45, 0.52] });
      if (steps) dart.last = [...m.pos];
    }
    for (const [id, dart] of darts) if (!flying.has(id)) { world.remove(dart.mesh); darts.delete(id); }

    for (const b of state.bolts) {
      const way = spaceUnit(b.vel), long = b.mine ? 14 : b.big ? 16 : 10;
      sparks.line(spaceAdd(b.pos, way, -long), b.pos, b.mine ? 0.9 : b.big ? 1.7 : 1.5, b.mine ? [0.25, 1.5, 2.8] : b.big ? [2.2, 0.55, 0.1] : [2.6, 0.24, 0.14]);
      // Not right in front of the eye, where a glow would fill the picture.
      if (!b.mine && Math.hypot(b.pos[0] - camera.position.x, b.pos[1] - camera.position.y, b.pos[2] - camera.position.z) > 45) sparks.putPuff(b.pos, b.big ? 5 : 4, 0, 0, 0, [1, 0.16, 0.08]);
    }

    // The dreadnought: turrets follow, vents throb, drives burn.
    capital.group.updateMatrixWorld();
    capital.turrets.forEach((head, i) => {
      const t = state.turrets[i];
      if (t.hull > 0) { head.visible = true; head.lookAt(player.position); }
      else { head.visible = false; if (Math.random() < dt * 5) sparks.puff(t.pos, { kind: 2, size: 5, grow: 16, life: 2.5, colour: [0.09, 0.07, 0.06], speed: [0, 5, 0] }); }
    });
    capital.cores.forEach((core, i) => {
      const c = state.cores[i], whole = c.hull > 0, beat = 0.5 + 0.5 * Math.sin(clock * (state.exposed ? 7 : 2) + i);
      core.orb.visible = whole; core.glow.color.setRGB((state.exposed ? 3.4 : 1.2) + beat * (state.exposed ? 2.5 : 0.4), state.exposed ? 1.5 + beat : 0.45, 0.14);
      core.orb.rotation.y += dt; core.orb.scale.setScalar(1 + beat * 0.07);
      if (whole && state.exposed) sparks.putPuff(c.pos, 70 + beat * 25, 0, 0, 0, [0.9, 0.42, 0.08]);
      if (!whole && Math.random() < dt * 8) sparks.puff(c.pos, { kind: Math.random() < 0.5 ? 1 : 2, size: 9, grow: 24, life: 1.8, colour: [0.5, 0.4, 0.35] });
    });
    for (const [x, y, z, r] of capital.nozzles) {
      const at = capital.group.localToWorld(v.set(x, y, z)).toArray(), aft = spaceTurn(spaceSpin([0, 1, 0], SPACE_CAPITAL.yaw), [0, 0, 1]);
      if (state.result !== 'won' || state.over < 4) { sparks.putPuff(at, r * 5, 0, 0, 0, [0.2, 0.55, 1.4]); sparks.line(at, spaceAdd(at, aft, r * 7), r * 1.6, [0.12, 0.45, 1.2]); }
    }

    if (state.result === 'won' && state.over < 7) {
      if (Math.random() < dt * 9) {
        const at = spaceFromShip([(Math.random() - 0.5) * 150, (Math.random() - 0.3) * 80, (Math.random() - 0.5) * 660]);
        sparks.explode(at, 14 + Math.random() * 20); audio?.event({ type: 'blast' }, near(at) + 0.3); shake = Math.max(shake, 0.3);
      }
      if (state.over - dt < 4 && state.over >= 4) { sparks.puff(SPACE_CAPITAL.at, { size: 2200, life: 1.4, colour: [3, 2.2, 1.4] }); sparks.puff(SPACE_CAPITAL.at, { kind: 3, size: 100, grow: 3000, life: 2.4, colour: [0.8, 0.55, 0.36] }); sparks.explode(SPACE_CAPITAL.at, 150); frame?.flash([0.7, 0.45, 0.25]); }
    }
    const broken = state.result === 'won' ? Math.max(0, state.over - 4) : 0;
    capital.group.position.set(SPACE_CAPITAL.at[0], SPACE_CAPITAL.at[1] - broken * broken * 3, SPACE_CAPITAL.at[2]);
    capital.group.rotation.set(broken * 0.035, SPACE_CAPITAL.yaw, broken * 0.06);

    // Dust drifts past and streaks with speed.
    const drift = spaceTurn(p.q, [0, 0, -1]), stretch = 0.012 + (p.boosting ? 0.05 : 0);
    const wrap = (x, c) => c + ((((x - c + 120) % 240) + 240) % 240) - 120;
    for (const mote of dust) {
      const at = [wrap(mote[0], camera.position.x), wrap(mote[1], camera.position.y), wrap(mote[2], camera.position.z)];
      const far = Math.hypot(at[0] - camera.position.x, at[1] - camera.position.y, at[2] - camera.position.z), dim = spaceClamp((120 - far) / 80, 0, 1) * spaceClamp((far - 12) / 20, 0, 1) * 0.35;
      if (dim > 0.02) sparks.line(at, spaceAdd(at, drift, -(0.15 + p.speed * stretch)), 0.11, [dim * 0.7, dim * 0.85, dim]);
    }
  }

  function drawScreen() {
    if (!screen) return;
    const { canvas, g } = screen, ratio = Math.min(1.5, globalThis.devicePixelRatio || 1);
    const wide = canvas.clientWidth || size.x, high = canvas.clientHeight || size.y;
    if (canvas.width !== Math.round(wide * ratio) || canvas.height !== Math.round(high * ratio)) { canvas.width = Math.round(wide * ratio); canvas.height = Math.round(high * ratio); }
    g.setTransform(ratio, 0, 0, ratio, 0, 0); g.clearRect(0, 0, wide, high);
    const p = state.player, small = Math.min(wide, high) < 560, k = small ? 0.72 : 1;
    const text = (s, x, y, px = 13, colour = '#bfeaff', align = 'left', bold = false) => { g.font = `${bold ? 700 : 500} ${px * k}px ui-monospace, Consolas, monospace`; g.textAlign = align; g.fillStyle = 'rgba(0,8,16,0.8)'; g.fillText(s, x + 1.5, y + 1.5); g.fillStyle = colour; g.fillText(s, x, y); };
    const spot = (pos) => {
      v.set(...pos).applyMatrix4(camera.matrixWorldInverse);
      const behind = v.z > 0;
      w.copy(v).applyMatrix4(camera.projectionMatrix);
      let x = w.x, y = w.y;
      if (behind) { x = -x; y = -y; }
      const off = behind || Math.abs(x) > 0.94 || Math.abs(y) > 0.9;
      if (off) { const a = Math.atan2(behind ? v.y : y, behind ? v.x : x); x = Math.cos(a) * 0.8; y = Math.sin(a) * 0.76; return { x: ((x + 1) / 2) * wide, y: ((1 - y) / 2) * high, off, a }; }
      return { x: ((x + 1) / 2) * wide, y: ((1 - y) / 2) * high, off };
    };
    if (hurt > 0.01) { const fade = g.createRadialGradient(wide / 2, high / 2, Math.min(wide, high) * 0.35, wide / 2, high / 2, Math.max(wide, high) * 0.7); fade.addColorStop(0, 'rgba(255,40,20,0)'); fade.addColorStop(1, p.shield > 0 ? `rgba(40,140,255,${hurt * 0.4})` : `rgba(255,30,10,${hurt * 0.55})`); g.fillStyle = fade; g.fillRect(0, 0, wide, high); }

    if (state.result !== 'lost') {
      // Reticle where the guns meet.
      const nose = spot(spaceAdd(p.pos, spaceTurn(p.q, [0, 0, -1]), 340));
      g.strokeStyle = hitMark > 0 ? '#ffffff' : 'rgba(140,230,255,0.9)'; g.lineWidth = 1.6;
      g.beginPath(); g.arc(nose.x, nose.y, 13 * k, 0.25, 1.32); g.stroke(); g.beginPath(); g.arc(nose.x, nose.y, 13 * k, 1.82, 2.9); g.stroke(); g.beginPath(); g.arc(nose.x, nose.y, 13 * k, 3.39, 6.03); g.stroke();
      g.fillStyle = g.strokeStyle; g.fillRect(nose.x - 1.5, nose.y - 1.5, 3, 3);
      if (hitMark > 0) { g.beginPath(); for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { g.moveTo(nose.x + dx * 7, nose.y + dy * 7); g.lineTo(nose.x + dx * 14, nose.y + dy * 14); } g.stroke(); }

      for (const t of spaceTargets(state)) {
        const marked = t.id === state.target;
        if (t.kind === 'turret' && !marked) continue;
        const s = spot(t.pos), far = spaceLong(spaceSub(t.pos, p.pos));
        const colour = marked ? (state.lock >= 1 ? '#ff5a3a' : '#ffd76a') : t.kind === 'core' ? '#ffd76a' : 'rgba(255,90,80,0.9)';
        g.strokeStyle = colour; g.fillStyle = colour; g.lineWidth = marked ? 2 : 1.3;
        if (s.off) {
          g.save(); g.translate(s.x, s.y); g.rotate(-s.a); g.beginPath(); g.moveTo(12, 0); g.lineTo(-6, 7); g.lineTo(-2, 0); g.lineTo(-6, -7); g.closePath(); g.fill(); g.restore();
          continue;
        }
        const r = spaceClamp((t.radius * high) / (far + 1), 10, 60);
        g.beginPath();
        for (const [dx, dy] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { g.moveTo(s.x + dx * r, s.y + dy * (r - 7)); g.lineTo(s.x + dx * r, s.y + dy * r); g.lineTo(s.x + dx * (r - 7), s.y + dy * r); }
        g.stroke();
        if (marked) {
          text(`${Math.round(far)} m`, s.x + r + 6, s.y - r + 10, 11, colour);
          text(t.kind === 'core' ? 'REACTOR VENT' : t.kind === 'turret' ? 'TURRET' : t.ace ? 'ACE' : 'RAIDER', s.x + r + 6, s.y - r + 24, 11, colour);
          const full = t.kind === 'core' ? 220 : t.kind === 'turret' ? 60 : t.ace ? 80 : 34;
          g.fillRect(s.x - r, s.y + r + 6, r * 2 * spaceClamp(t.hull / full, 0, 1), 3);
          if (state.lock > 0.02) {
            const q = Math.min(1, state.lock);
            g.beginPath(); g.arc(s.x, s.y, r + 9 + (1 - q) * 30, -Math.PI / 2 + clock * 2, -Math.PI / 2 + clock * 2 + q * Math.PI * 2); g.stroke();
            if (q >= 1) text('LOCK', s.x, s.y - r - 16, 13, colour, 'center', true);
          }
          const lead = spot(spaceLead(p.pos, t.pos, spaceVelocity(t), 620));
          if (!lead.off && t.kind === 'fighter' && far < 700) { g.beginPath(); g.arc(lead.x, lead.y, 5, 0, 7); g.stroke(); }
        }
      }
    }

    // Instruments.
    const bar = (x, y, long, share, colour, label, value) => {
      g.fillStyle = 'rgba(4,20,34,0.7)'; g.fillRect(x, y, long, 9 * k);
      const n = 24;
      for (let i = 0; i < n; i += 1) { g.fillStyle = i / n < share ? colour : 'rgba(120,180,210,0.14)'; g.fillRect(x + (i * long) / n + 1, y + 1, long / n - 2, 9 * k - 2); }
      text(label, x, y - 5, 11); text(value, x + long, y - 5, 11, colour, 'right', true);
    };
    const touch = screen.touch, long = Math.min(230, wide * 0.3) * (small ? 1.1 : 1), left = 22, base = touch ? 112 * k : cockpit.group.visible ? 84 : high - 118 * k;
    bar(left, base, long, p.shield / 100, '#4fc8ff', 'SHIELD', `${Math.round(p.shield)}`);
    bar(left, base + 32 * k, long, p.hull / 100, p.hull > 35 ? '#7dffa8' : '#ff5540', 'HULL', `${Math.ceil(p.hull)}`);
    bar(left, base + 64 * k, long, p.boost, '#ffb040', 'BOOST', p.boosting ? 'ON' : '');
    text(`${Math.round(p.speed * 4)} KPH`, left, base + 100 * k, 18, '#e6f8ff', 'left', true);
    text(`MISSILES ${'I'.repeat(p.missiles)}${'.'.repeat(8 - p.missiles)}`, left + 110 * k, base + 100 * k, 12, p.missiles ? '#ffd76a' : '#ff6a50');
    text(state.exposed ? 'DESTROY THE REACTOR VENTS' : `WAVE ${Math.max(1, state.wave)} / ${state.waves}`, left, 30, 15, '#e6f8ff', 'left', true);
    text(state.exposed ? `VENTS LEFT ${state.cores.filter((c) => c.hull > 0).length}` : `HOSTILES ${state.enemies.length}`, left, 50, 12, '#ff9a80');
    text(`${state.score.toLocaleString('en-US')}`, wide - 22, 34, 24, '#ffd76a', 'right', true);
    text('SCORE', wide - 22, 50, 10, '#bfeaff', 'right');
    const r = small ? 48 : 82;
    if (!cockpit.group.visible) spaceRadar(g, touch ? wide / 2 : wide - r - 22, high - r - (touch ? 10 : 22), r, state);
    if (!touch && wide >= 1000 && mode === 'chase' && !state.result && state.time < 16) text('ARROWS steer  W/S speed  A/D turn  Q/E roll  SHIFT boost  SPACE guns  F missile  T target  C view', wide / 2, high - 12, 11, `rgba(200,235,255,${spaceClamp(16 - state.time, 0, 1)})`, 'center');
    if (message && clock < message.until && !state.result) { text(message.text, wide / 2, high * 0.2, wide < 600 ? 20 : 30, message.colour, 'center', true); text(message.sub, wide / 2, high * 0.2 + 26, 13, '#e6f8ff', 'center'); }
    if (p.hull < 30 && !state.result && Math.sin(clock * 9) > 0) text('HULL CRITICAL', wide / 2, high * 0.3, 16, '#ff5540', 'center', true);
    if (state.result && state.over > (state.result === 'won' ? 5.5 : 1.6)) {
      g.fillStyle = 'rgba(2,8,18,0.55)'; g.fillRect(0, high / 2 - 92, wide, 184);
      const won = state.result === 'won';
      text(won ? 'VICTORY' : 'SHIP LOST', wide / 2, high / 2 - 20, wide < 600 ? 40 : 64, won ? '#ffd76a' : '#ff5540', 'center', true);
      text(`score ${state.score.toLocaleString('en-US')}   raiders downed ${state.kills}   time ${Math.round(state.time - state.over)} s`, wide / 2, high / 2 + 26, 14, '#e6f8ff', 'center');
      text(touch ? 'Tap FIRE to fly again' : 'Press R to fly again', wide / 2, high / 2 + 58, 14, '#9fe8ff', 'center');
    }
  }

  function drawDash(dt) {
    screenClock += dt;
    if (!cockpit.group.visible || screenClock < 0.1) return;
    screenClock = 0;
    const [left, right] = cockpit.screens, p = state.player;
    let g = left.canvas.getContext('2d');
    g.fillStyle = '#04121e'; g.fillRect(0, 0, 256, 160);
    spaceRadar(g, 128, 80, 74, state); left.texture.needsUpdate = true;
    g = right.canvas.getContext('2d');
    g.fillStyle = '#04121e'; g.fillRect(0, 0, 256, 160);
    g.font = '700 20px ui-monospace, monospace';
    [['SHD', p.shield / 100, '#4fc8ff'], ['HULL', p.hull / 100, '#7dffa8'], ['BST', p.boost, '#ffb040'], ['MSL', p.missiles / 8, '#ff7a50']].forEach(([name, share, colour], i) => { g.fillStyle = colour; g.fillText(name, 12, 32 + i * 36); g.fillRect(80, 16 + i * 36, 164 * spaceClamp(share, 0, 1), 18); });
    right.texture.needsUpdate = true;
  }

  const api = {
    get state() { return state; },
    get view() { return mode; },
    muted: false,
    world, player, capital,
    setView(name) { mode = name === 'cockpit' ? 'cockpit' : 'chase'; settled = false; intro = 1; },
    restart() {
      state = spaceNew({ seed, waves });
      sparks.clear(); settled = false; message = null; hurt = 0; shake = 0;
      say('DEFEND THE SECTOR', `${state.waves} raider waves, then break the dreadnought`);
    },
    /** One frame. input may give pitch, yaw, roll, throttle, boost, fire, missile to drive it from code. */
    update(dt = 1 / 60, extra = {}) {
      if (gone) return [];
      dt = spaceClamp(dt, 0, 0.05); clock += dt;
      const asked = input(extra);
      const events = [], parts = Math.max(1, Math.ceil(dt / (1 / 60)));
      for (let i = 0; i < parts; i += 1) events.push(...spaceStep(state, i ? { ...asked, cycle: false } : asked, dt / parts));
      cycle = false;
      hurt *= Math.exp(-dt * 4); hitMark = Math.max(0, hitMark - dt);
      sparks.begin();
      for (const e of events) react(e);
      const p = state.player;
      if (p.hull < 30 && !state.result) { alarm -= dt; if (alarm <= 0) { alarm = 0.8; audio?.event({ type: 'alarm' }); } }
      player.position.set(...p.pos); player.quaternion.set(...p.q);
      placeCamera(dt);
      drawShips(dt);
      asteroids.update(state.time);
      sky.update(clock, camera);
      for (const s of shields) s.tick(clock);
      sparks.end(dt);
      drawDash(dt);
      drawScreen();
      audio?.engine(p.speed, p.boosting);
      return events;
    },
    render() {
      renderer.getSize(size);
      if (!size.equals(sized)) {
        sized.copy(size); frame?.setSize(size.x, size.y);
        camera.aspect = size.x / Math.max(1, size.y); camera.updateProjectionMatrix();
      }
      if (frame) frame.render(1 / 60); else renderer.render(scene, camera);
    },
    dispose() {
      gone = true;
      globalThis.removeEventListener?.('keydown', down); globalThis.removeEventListener?.('keyup', up); globalThis.removeEventListener?.('blur', blur);
      globalThis.removeEventListener?.('pointermove', move); globalThis.removeEventListener?.('pointerup', release);
      element.removeEventListener?.('pointerdown', press); element.removeEventListener?.('contextmenu', menu);
      screen?.dispose(); audio?.dispose(); frame?.dispose();
      scene.remove(world);
      for (const root of [kestrel, raider, aceShip, cockpit.group]) root.traverse((o) => { o.geometry?.dispose(); o.material?.map?.dispose?.(); o.material?.dispose?.(); });
      for (const s of shields) s.mesh.material.dispose();
      for (const thing of [sky, capital, asteroids, sparks, noise, plating, shipPlating, shieldGeometry, missileGeometry, missileMaterial]) thing.dispose();
      sun.shadow.map?.dispose();
      scene.background = before.background; scene.environment = before.environment; scene.fog = before.fog;
      renderer.toneMapping = before.tone; renderer.toneMappingExposure = before.exposure; renderer.shadowMap.enabled = before.shadows; renderer.shadowMap.type = before.shadowType; renderer.setPixelRatio(before.ratio);
      Object.assign(camera, { fov: before.fov, near: before.near, far: before.far }); camera.updateProjectionMatrix();
    },
  };
  say('DEFEND THE SECTOR', `${state.waves} raider waves, then break the dreadnought`);
  api.update(0);
  return api;
}

export { spaceBattle };
// For tests only: not part of what an app imports.
export { spaceNew, spaceStep, spaceBrain, spaceWave, spaceLead, spaceCrosses, spaceHurt, spaceLock, spaceTurn, spaceSpin, spaceSteer, spaceField, spaceInHull, spaceFromShip, spaceTargets, spaceAutopilot, SPACE_CAPITAL, SPACE_TURRETS, SPACE_CORES };
