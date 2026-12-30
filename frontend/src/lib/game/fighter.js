/*
 * A one-on-one fighting game: two detailed people (Microsoft Rocketbox avatars, MIT, fetched by humans.js) dressed in
 * original fighting outfits, moved by Xroga's own poses and leg and arm solving, on two code-built stages. When the
 * avatars cannot be downloaded, smooth code-built bodies stand in. three.js is handed in.
 *
 * const game = duel(THREE, { renderer, scene, camera, stage: 'shrine', difficulty: 'normal', players: 1 });
 * renderer.setAnimationLoop(() => game.update());
 */

import { effects, cinematicFrame } from './effects.js';
import { human } from './humans.js';

/* ---------- the rules (pure: no three.js, no page) ---------- */

const FIGHT_ROSTER = {
  kestrel: { name: 'KESTREL', who: 'Sports_Male_01', power: 1, pace: 1, kind: 'fire', tone: '#ff6a2a', tall: 1.8,
    outfit: { top: '#8e1420', trim: '#e6b34a', legs: '#26232a', belt: '#0d0d10', sash: '#e6b34a', boots: null, wraps: '#e9dfc8', band: '#c21f2c', open: true, sleeves: 0 } },
  mireya: { name: 'MIREYA', who: 'Sports_Female_02', power: 0.92, pace: 1.1, kind: 'frost', tone: '#4fd8ff', tall: 1.72,
    outfit: { top: '#0f6b60', trim: '#e9c46a', legs: '#15171f', belt: '#c9952f', sash: '#c9952f', boots: '#101318', wraps: '#1c2b33', band: '#2ee6c4', open: false, sleeves: 0 } },
  tobin: { name: 'TOBIN', who: 'Sports_Male_02', power: 1.12, pace: 0.9, kind: 'poison', tone: '#8dff5a', tall: 1.86,
    outfit: { top: '#1d2a5c', trim: '#c7ced8', legs: '#4a3b2a', belt: '#7a1f16', sash: '#d8d2c4', boots: '#221a14', wraps: '#2a2a30', band: '#1d2a5c', open: false, sleeves: 1 } },
  sable: { name: 'SABLE', who: 'Female_Adult_05', power: 0.96, pace: 1.06, kind: 'arcane', tone: '#c46bff', tall: 1.74,
    outfit: { top: '#3b1a57', trim: '#ff5fa8', legs: '#1b1220', belt: '#ff5fa8', sash: '#2a1038', boots: '#140c18', wraps: '#3b1a57', band: '#ff5fa8', open: false, sleeves: 1 } },
};

/* wind, live and rest are seconds; reach is metres between the two; a blow chains into next when it lands or is blocked. */
const FIGHT_MOVES = {
  jab: { wind: 0.08, live: 0.07, rest: 0.15, hurt: 5, reach: 1.05, at: 'high', stun: 0.24, push: 0.12, next: { punch: 'cross', kick: 'roundhouse' } },
  cross: { wind: 0.1, live: 0.08, rest: 0.2, hurt: 7, reach: 1.15, at: 'mid', stun: 0.3, push: 0.18, next: { punch: 'hook', kick: 'roundhouse' } },
  hook: { wind: 0.14, live: 0.09, rest: 0.28, hurt: 10, reach: 1.02, at: 'high', stun: 0.42, push: 0.34, next: { kick: 'spinkick' } },
  uppercut: { wind: 0.17, live: 0.1, rest: 0.34, hurt: 13, reach: 0.98, at: 'mid', stun: 0.6, push: 0.3, launch: 4.6 },
  kick: { wind: 0.15, live: 0.09, rest: 0.25, hurt: 8, reach: 1.32, at: 'mid', stun: 0.32, push: 0.28, next: { punch: 'cross', kick: 'roundhouse' } },
  roundhouse: { wind: 0.2, live: 0.1, rest: 0.3, hurt: 12, reach: 1.38, at: 'high', stun: 0.46, push: 0.45, next: { kick: 'spinkick' } },
  spinkick: { wind: 0.3, live: 0.11, rest: 0.36, hurt: 16, reach: 1.45, at: 'high', stun: 0.7, push: 0.9, knock: true },
  sweep: { wind: 0.19, live: 0.1, rest: 0.34, hurt: 9, reach: 1.4, at: 'low', stun: 0.6, push: 0.2, knock: true },
  airpunch: { wind: 0.09, live: 0.2, rest: 0.12, hurt: 9, reach: 1.05, at: 'over', stun: 0.36, push: 0.25, air: true },
  airkick: { wind: 0.11, live: 0.24, rest: 0.12, hurt: 11, reach: 1.3, at: 'over', stun: 0.42, push: 0.4, air: true },
  cast: { wind: 0.36, live: 0.08, rest: 0.34, hurt: 14, reach: 0, at: 'mid', stun: 0.5, push: 0.6, shot: true, cost: 50 },
  surge: { wind: 0.2, live: 0.2, rest: 0.5, hurt: 22, reach: 1.5, at: 'mid', stun: 0.8, push: 1.1, knock: true, cost: 50, launch: 5.2 },
};

const FIGHT_EDGE = 4.2, FIGHT_APART = 0.62, FIGHT_STEP = 1 / 120, FIGHT_GRAVITY = 15;
const FIGHT_KEYS = ['left', 'right', 'up', 'down', 'punch', 'kick', 'block', 'special'];

function fightPerson(at, face, spec) {
  return { x: at, y: 0, vx: 0, vy: 0, face, spec, hp: 100, energy: 0, act: 'idle', t: 0, stun: 0, landed: false, fired: false, queued: null, held: {}, buffer: null, bufferT: 0, combo: 0, comboT: 0, walk: 0 };
}

/** A new match: fightMatch(['kestrel', 'mireya']). events fills with what happened, for sound and effects. */
function fightMatch(names = ['kestrel', 'mireya'], { rounds = 2, seconds = 60 } = {}) {
  const specs = [0, 1].map((i) => FIGHT_ROSTER[String(names[i] || '').toLowerCase()] || Object.values(FIGHT_ROSTER)[i]);
  const match = { need: rounds, seconds, round: 0, wins: [0, 0], specs, fighters: [], shots: [], events: [], phase: 'intro', phaseT: 0, timer: seconds, stop: 0, winner: -1, time: 0 };
  fightRound(match);
  return match;
}

function fightRound(match) {
  match.round += 1; match.phase = 'intro'; match.phaseT = 0; match.timer = match.seconds; match.stop = 0; match.shots.length = 0; match.winner = -1;
  const energy = match.fighters.map((f) => f.energy);
  match.fighters = [fightPerson(-1.35, 1, match.specs[0]), fightPerson(1.35, -1, match.specs[1])];
  match.fighters.forEach((f, i) => { f.energy = energy[i] ?? 0; });
  match.events.push({ type: 'round', round: match.round });
}

const fightLength = (move) => move.wind + move.live + move.rest;
const fightFree = (f) => ['idle', 'walk', 'back', 'crouch', 'block'].includes(f.act);
const fightSet = (f, act) => { if (f.act !== act) { f.act = act; f.t = 0; } };

function fightStart(match, i, name) {
  const f = match.fighters[i], move = FIGHT_MOVES[name];
  if (move.cost) { if (f.energy < move.cost) return false; f.energy -= move.cost; match.events.push({ type: 'charge', who: i, move: name }); }
  f.act = name; f.t = 0; f.landed = false; f.fired = false; f.queued = null; f.buffer = null;
  if (!move.air) f.vx = 0;
  match.events.push({ type: 'swing', who: i, move: name });
  return true;
}

/* Which blow a press asks for, from how the fighter stands. */
function fightChoose(f, button, keys) {
  if (f.y > 0.05) return button === 'kick' ? 'airkick' : button === 'punch' ? 'airpunch' : null;
  if (button === 'special') return keys.down ? 'surge' : 'cast';
  if (keys.down) return button === 'punch' ? 'uppercut' : 'sweep';
  return button === 'punch' ? 'jab' : 'kick';
}

/** A blow arrives. Returns 'miss', 'block' or 'hit' and changes both fighters. */
function fightStrike(match, i, move, name, fromShot = false) {
  const a = match.fighters[i], d = match.fighters[1 - i];
  if (d.act === 'down' || d.act === 'getup' || d.act === 'lose' || d.hp <= 0) return 'miss';
  const crouched = d.act === 'crouch' || (d.act === 'block' && d.held.down);
  if (move.at === 'high' && crouched) return 'miss';
  if (move.at === 'low' && d.y > 0.25) return 'miss';
  const facing = (a.x - d.x) * d.face >= 0;
  const guard = d.act === 'block' && d.y === 0 && facing && (move.at === 'low' ? crouched : move.at === 'over' ? !crouched : true);
  const power = move.hurt * a.spec.power, away = Math.sign(d.x - a.x) || a.face;
  const where = { x: d.x - away * 0.24, y: d.y + (move.at === 'high' ? 1.55 : move.at === 'low' ? 0.22 : move.at === 'over' ? 1.45 : 1.15) * d.spec.tall / 1.8 };
  if (guard) {
    d.hp = Math.max(1, d.hp - power * 0.12); d.vx = away * move.push * 3.5; d.stun = move.stun * 0.55; d.t = 0;
    a.energy = Math.min(100, a.energy + power * 0.5); d.energy = Math.min(100, d.energy + power * 0.6);
    match.stop = Math.max(match.stop, 0.05);
    match.events.push({ type: 'block', who: 1 - i, x: where.x, y: where.y, heavy: power >= 10 });
    return 'block';
  }
  a.comboT = 1.2; a.combo = d.act === 'hurt' || d.act === 'fall' ? a.combo + 1 : 1;
  const scaled = power * Math.max(0.45, 1 - (a.combo - 1) * 0.1);
  d.hp = Math.max(0, d.hp - scaled); d.vx = away * move.push * 4; d.stun = move.stun;
  a.energy = Math.min(100, a.energy + scaled * 1.1); d.energy = Math.min(100, d.energy + scaled * 0.8);
  if (d.hp <= 0 || move.knock || move.launch || d.y > 0.05) { d.act = 'fall'; d.t = 0; d.vy = d.hp <= 0 ? 4.2 : move.launch || 3.2; d.y = Math.max(d.y, 0.02); d.vx = away * Math.max(1.6, move.push * 3.5); }
  else { d.act = 'hurt'; d.t = 0; d.low = move.at === 'mid' || move.at === 'low'; }
  match.stop = Math.max(match.stop, scaled >= 10 ? 0.11 : 0.06);
  match.events.push({ type: 'hit', who: 1 - i, by: i, move: name, x: where.x, y: where.y, heavy: scaled >= 10, combo: a.combo, shot: fromShot, hurt: scaled });
  return 'hit';
}

function fightMovePerson(match, i, keys, dt) {
  const f = match.fighters[i], other = match.fighters[1 - i], move = FIGHT_MOVES[f.act];
  const pressed = Object.fromEntries(['punch', 'kick', 'special', 'up'].map((k) => [k, Boolean(keys[k]) && !f.held[k]]));
  f.held = { ...keys };
  f.t += dt; f.comboT -= dt; if (f.comboT <= 0) f.combo = 0;
  for (const button of ['special', 'kick', 'punch']) if (pressed[button]) { f.buffer = button; f.bufferT = 0.25; }
  f.bufferT -= dt; if (f.bufferT <= 0) f.buffer = null;
  if (fightFree(f) || f.act === 'jump') {
    if (f.y === 0 && f.act !== 'jump') f.face = other.x >= f.x ? 1 : -1;
    const name = f.buffer && fightChoose(f, f.buffer, keys);
    if (name && fightStart(match, i, name)) return;
    if (f.act !== 'jump') {
      const along = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      if (pressed.up) { f.vy = 5.4; f.y = 0.001; f.vx = along * 2.4 * f.spec.pace; fightSet(f, 'jump'); match.events.push({ type: 'jump', who: i }); }
      else if (keys.block) { fightSet(f, 'block'); f.vx = 0; }
      else if (keys.down) { fightSet(f, 'crouch'); f.vx = 0; }
      else if (along) { const forward = along === f.face; fightSet(f, forward ? 'walk' : 'back'); f.vx = along * (forward ? 2.1 : 1.65) * f.spec.pace; }
      else { fightSet(f, 'idle'); f.vx = 0; }
    }
  } else if (move) {
    if (f.buffer && move.next) { const follow = move.next[f.buffer]; if (follow) { f.queued = follow; f.buffer = null; } }
    const live = f.t >= move.wind && f.t < move.wind + move.live;
    if (!move.air) f.vx = !move.shot && f.t < move.wind && Math.abs(other.x - f.x) > 0.8 ? f.face * 0.9 : 0;
    if (move.shot) {
      if (live && !f.fired) { f.fired = true; match.shots.push({ by: i, x: f.x + f.face * 0.65, y: f.y + 1.2 * f.spec.tall / 1.8, vx: f.face * 7.5, life: 2 }); match.events.push({ type: 'shot', who: i }); }
    } else if (live && !f.landed) {
      if (f.act === 'surge' && !f.fired) { f.fired = true; match.events.push({ type: 'surge', who: i }); }
      const gap = (other.x - f.x) * f.face;
      if (gap > -0.2 && gap <= move.reach && Math.abs(other.y - f.y) < (move.air ? 1.5 : 1.1)) f.landed = fightStrike(match, i, move, f.act) !== 'miss';
    }
    if (f.queued && f.landed && f.t >= move.wind + move.live + move.rest * 0.2) { fightStart(match, i, f.queued); return; }
    if (f.t >= fightLength(move)) { if (f.y > 0) { f.act = 'jump'; f.t = 0.4; f.landed = true; } else { fightSet(f, 'idle'); } }
  } else if (f.act === 'hurt') {
    if (f.t >= f.stun) fightSet(f, 'idle');
  } else if (f.act === 'down') {
    if (f.hp > 0 && f.t > 0.7) { fightSet(f, 'getup'); }
  } else if (f.act === 'getup') {
    if (f.t > 0.5) fightSet(f, 'idle');
  }
  if (f.act === 'block' && f.stun > 0) f.stun -= dt;
}

function fightBodies(match, dt) {
  for (const f of match.fighters) {
    f.x += f.vx * dt;
    if (f.y > 0 || f.vy > 0) {
      f.vy -= FIGHT_GRAVITY * dt; f.y += f.vy * dt;
      if (f.y <= 0) {
        f.y = 0; f.vy = 0; f.vx = 0;
        if (f.act === 'fall') { fightSet(f, 'down'); match.events.push({ type: 'thud', x: f.x }); }
        else if (f.act !== 'hurt') { fightSet(f, 'idle'); }
      }
    } else if (f.act === 'hurt' || f.act === 'block' || f.act === 'down') f.vx *= Math.exp(-dt * 9);
    if (f.act === 'walk' || f.act === 'back') f.walk += Math.abs(f.vx) * dt * (f.act === 'back' ? -1 : 1);
    f.x = Math.max(-FIGHT_EDGE, Math.min(FIGHT_EDGE, f.x));
  }
  const [a, b] = match.fighters, gap = b.x - a.x;
  const solid = (f) => f.act !== 'down' && f.y < 0.9;
  if (solid(a) && solid(b) && Math.abs(gap) < FIGHT_APART) {
    const side = Math.sign(gap) || 1, shove = (FIGHT_APART - Math.abs(gap)) / 2;
    a.x -= side * shove; b.x += side * shove;
    // Against a wall the other one gives way.
    for (const [f, o] of [[a, b], [b, a]]) if (Math.abs(f.x) > FIGHT_EDGE) { f.x = Math.sign(f.x) * FIGHT_EDGE; o.x = f.x - Math.sign(f.x) * FIGHT_APART; }
  }
}

/** One step of the match: inputs is a pair of { left, right, up, down, punch, kick, block, special }. */
function fightStep(match, inputs = [], dt = FIGHT_STEP) {
  match.time += dt;
  if (match.stop > 0) { match.stop -= dt; return match; }
  match.phaseT += dt;
  if (match.phase === 'intro') {
    for (const f of match.fighters) f.t += dt;
    if (match.phaseT >= 2.4) { match.phase = 'fight'; match.phaseT = 0; match.events.push({ type: 'go' }); }
    return match;
  }
  const playing = match.phase === 'fight';
  for (let i = 0; i < 2; i += 1) fightMovePerson(match, i, playing ? inputs[i] || {} : {}, dt);
  fightBodies(match, dt);
  for (const shot of match.shots) {
    shot.x += shot.vx * dt; shot.life -= dt;
    const d = match.fighters[1 - shot.by], rival = match.shots.find((s) => s !== shot && s.by !== shot.by && s.life > 0 && Math.abs(s.x - shot.x) < 0.3);
    if (rival) { shot.life = 0; rival.life = 0; match.events.push({ type: 'clash', x: shot.x, y: shot.y }); continue; }
    const low = d.act === 'crouch' || (d.act === 'block' && d.held.down);
    if (shot.life > 0 && Math.abs(d.x - shot.x) < 0.32 && shot.y - d.y < (low ? 1.15 : 1.85) && shot.y - d.y > 0.1) {
      if (fightStrike(match, shot.by, FIGHT_MOVES.cast, 'cast', true) !== 'miss') { shot.life = 0; match.events.push({ type: 'burst', x: shot.x, y: shot.y, who: shot.by }); }
    }
    if (Math.abs(shot.x) > FIGHT_EDGE + 2) shot.life = 0;
  }
  match.shots = match.shots.filter((s) => s.life > 0);
  if (playing) {
    match.timer = Math.max(0, match.timer - dt);
    const [a, b] = match.fighters;
    if (a.hp <= 0 || b.hp <= 0 || match.timer <= 0) {
      match.winner = a.hp === b.hp ? -1 : a.hp > b.hp ? 0 : 1;
      if (match.winner >= 0) match.wins[match.winner] += 1;
      match.phase = 'ko'; match.phaseT = 0;
      match.events.push({ type: 'ko', winner: match.winner, time: a.hp > 0 && b.hp > 0 });
    }
  } else if (match.phase === 'ko') {
    const w = match.fighters[match.winner];
    if (w && match.phaseT > 1.1 && fightFree(w)) { fightSet(w, 'win'); w.vx = 0; }
    if (match.phaseT > 4.2) {
      if (match.wins[0] >= match.need || match.wins[1] >= match.need) { match.phase = 'over'; match.phaseT = 0; match.events.push({ type: 'over', winner: match.wins[0] > match.wins[1] ? 0 : 1 }); }
      else fightRound(match);
    }
  }
  return match;
}

const FIGHT_LEVELS = { easy: { wait: 0.42, guard: 0.18, press: 0.4, combo: 0.25 }, normal: { wait: 0.24, guard: 0.45, press: 0.65, combo: 0.6 }, hard: { wait: 0.12, guard: 0.75, press: 0.85, combo: 0.9 } };

/** The computer opponent: mind = {} is kept between calls; gives the keys held for fighter i this step. */
function fightThink(match, i, mind, difficulty = 'normal', luck = Math.random, dt = FIGHT_STEP) {
  const level = FIGHT_LEVELS[typeof difficulty === 'number' ? ['easy', 'normal', 'hard'][difficulty] : difficulty] || FIGHT_LEVELS.normal;
  const me = match.fighters[i], them = match.fighters[1 - i], gap = Math.abs(them.x - me.x), toward = them.x > me.x ? 'right' : 'left', away = toward === 'right' ? 'left' : 'right';
  mind.wait = (mind.wait || 0) - dt; mind.hold = (mind.hold || 0) - dt; mind.tap = (mind.tap || 0) - dt;
  const move = FIGHT_MOVES[me.act];
  // Follows a blow that landed with the next of the chain.
  if (move?.next && me.landed && mind.chained !== me.act) {
    mind.chained = me.act;
    if (luck() < level.combo) { const button = move.next.punch && (luck() < 0.6 || !move.next.kick) ? 'punch' : 'kick'; mind.keys = { [button]: true }; mind.hold = 0.05; mind.wait = 0.08; return mind.keys; }
  }
  if (!move) mind.chained = null;
  if (mind.wait <= 0) {
    mind.wait = level.wait * (0.6 + luck() * 0.8);
    const threat = FIGHT_MOVES[them.act], shot = match.shots.find((s) => s.by !== i && Math.abs(s.x - me.x) < 2.6);
    let keys = {};
    if (shot) keys = luck() < level.guard ? { block: true } : luck() < 0.5 ? { up: true, [toward]: true } : {};
    else if (threat && them.t < threat.wind + threat.live && gap < (threat.reach || 3) + 0.3 && luck() < level.guard) keys = { block: true, down: threat.at === 'low' };
    else if (them.act === 'down') keys = gap < 1.5 ? { [away]: true } : {};
    else if (them.y > 0.6 && gap < 1.4 && luck() < level.press) keys = { down: true, punch: true };
    else if (me.energy >= 50 && gap > 2 && luck() < level.press * 0.5) keys = { special: true };
    else if (me.energy >= 50 && gap < 1.3 && luck() < level.press * 0.25) keys = { down: true, special: true };
    else if (gap > 1.3) keys = luck() < level.press ? (luck() < 0.1 ? { up: true, [toward]: true } : { [toward]: true }) : {};
    else if (luck() < level.press) {
      const roll = luck();
      keys = roll < 0.4 ? { punch: true } : roll < 0.62 ? { kick: true } : roll < 0.73 ? { down: true, kick: true } : roll < 0.83 ? { down: true, punch: true } : roll < 0.9 ? { up: true } : { [away]: true };
    } else keys = luck() < 0.5 ? { [away]: true } : {};
    mind.keys = keys; mind.hold = keys.punch || keys.kick || keys.special || keys.up ? 0.05 : mind.wait + 0.05;
  }
  if (mind.hold <= 0) mind.keys = {};
  return mind.keys || {};
}

/* ---------- poses (pure): metres for a 1.8 m fighter; [forward, up, to the right]; angles in radians ---------- */

const FIGHT_STANCE = {
  hip: [0, 0.88, 0], pel: [-0.5, 0.05, 0], spn: [-0.12, 0.12, 0], head: [0.55, 0.08], hl: [0.4, 1.42, -0.09], hr: [0.2, 1.4, 0.1],
  el: [-0.15, -1, -0.45], er: [-0.25, -1, 0.5], fl: [0.27, 0.09, -0.15], fr: [-0.27, 0.09, 0.19], fp: [0, 0], fy: [-0.15, -0.95],
  kl: [1, 0, -0.15], kr: [0.55, 0, 0.8], palm: [0.15, 0.15], fist: [1, 1], spin: 0,
};
const fightPatch = (more, base = FIGHT_STANCE) => ({ ...base, ...more });

/* What each blow looks like when drawn back and when it lands. */
const FIGHT_BLOWS = {
  jab: [{ hl: [0.3, 1.45, -0.14], spn: [0.02, 0.12, 0] }, { hip: [0.12, 0.87, 0], pel: [-0.62, 0.1, 0], spn: [-0.42, 0.16, 0], head: [0.9, 0.08], hl: [0.95, 1.5, 0.02], el: [0, -0.6, -1], palm: [1, 0.15], fl: [0.36, 0.09, -0.15] }],
  cross: [{ hr: [0.08, 1.4, 0.2], pel: [-0.68, 0.05, 0], spn: [-0.3, 0.1, 0] }, { hip: [0.17, 0.85, 0], pel: [0.18, 0.14, 0], spn: [0.42, 0.2, 0], head: [-0.45, 0.1], hr: [0.98, 1.47, -0.02], er: [0, -0.5, 1], hl: [0.18, 1.45, -0.14], palm: [0.15, 1], fp: [0, 0.65], fr: [-0.24, 0.13, 0.17], fy: [-0.1, -0.35] }],
  hook: [{ hl: [0.2, 1.38, -0.55], el: [-0.4, 0.1, -1], spn: [0.35, 0.12, 0], pel: [-0.25, 0.05, 0] }, { hip: [0.14, 0.86, 0], pel: [-0.8, 0.08, 0], spn: [-0.6, 0.12, 0], head: [1.2, 0.05], hl: [0.62, 1.52, 0.16], el: [0, 0.15, -1], hr: [0.14, 1.42, 0.16], palm: [1, 0.15], fy: [-0.6, -1.2] }],
  uppercut: [{ hip: [0.02, 0.64, 0], pel: [-0.6, 0.3, 0], spn: [-0.35, 0.35, 0], hr: [0.22, 0.82, 0.3], er: [-0.8, -0.3, 0.5] }, { hip: [0.2, 0.95, 0], pel: [0.2, -0.05, 0], spn: [0.4, -0.12, 0], head: [-0.4, -0.2], hr: [0.62, 1.78, 0.0], er: [0.1, -1, 0.3], palm: [0.15, 0], fp: [0, 0.7], fr: [-0.2, 0.14, 0.16] }],
  kick: [{ hip: [0.05, 0.9, -0.02], pel: [-0.25, -0.12, 0], fr: [0.14, 0.62, 0.12], fp: [0, 0.4], kr: [1, 0.3, 0.1], fy: [-0.5, -0.1] }, { hip: [0.14, 0.9, -0.04], pel: [0.1, -0.34, 0], spn: [0.1, -0.06, 0], head: [-0.15, 0.3], fr: [1.08, 1.06, 0.02], fp: [0, -0.35], kr: [0.2, 1, 0], fy: [-0.55, 0], hr: [0.05, 1.3, 0.34], hl: [0.36, 1.4, -0.14] }],
  roundhouse: [{ hip: [0.05, 0.9, -0.05], pel: [0.35, -0.1, -0.2], fr: [-0.02, 0.8, 0.55], kr: [0.5, 0.6, 0.8], fy: [0.5, -0.4] }, { hip: [0.14, 0.92, -0.06], pel: [1.05, -0.2, -0.62], spn: [-0.2, -0.05, -0.35], head: [-0.85, 0.1], fr: [1.0, 1.55, -0.1], fp: [0, 0.8], kr: [0.1, 0.6, 1], fy: [1.25, 0.6], hr: [-0.25, 1.2, 0.45], hl: [0.25, 1.45, -0.1] }],
  spinkick: [{ hip: [0.06, 0.82, 0], spn: [-0.5, 0.2, 0], spin: -1.6, fr: [-0.1, 0.4, 0.3], kr: [1, 0, 0.5] }, { hip: [0.18, 0.96, 0], pel: [1.15, -0.3, -0.7], spn: [-0.1, -0.1, -0.35], head: [-0.9, 0.15], spin: -6.283, fr: [1.06, 1.6, -0.06], fp: [0, 0.8], kr: [0, 0.7, 1], fl: [0.15, 0.11, -0.12], fy: [1.35, 0.7], hr: [-0.35, 1.25, 0.45], hl: [0.2, 1.4, -0.3] }],
  sweep: [{ hip: [-0.05, 0.55, 0], pel: [-0.5, 0.45, 0], fr: [-0.35, 0.12, 0.45], hl: [0.45, 0.75, -0.25] }, { hip: [0.0, 0.4, -0.05], pel: [0.7, 0.4, 0], spn: [0.2, 0.3, 0], head: [-0.6, -0.3], fl: [0.12, 0.09, -0.25], fr: [1.12, 0.1, 0.02], fp: [0, 0], kr: [0, 1, 0.3], kl: [1, 0, -0.4], fy: [0.3, 0.2], hl: [0.3, 0.14, -0.45], hr: [0.35, 0.95, 0.4], fist: [0.2, 1] }],
  airpunch: [{ hip: [0, 0.92, 0], hr: [0.0, 1.6, 0.3], fl: [0.25, 0.45, -0.14], fr: [-0.2, 0.55, 0.16] }, { hip: [0.05, 0.92, 0], pel: [0.2, 0.3, 0], spn: [0.35, 0.3, 0], head: [-0.45, -0.1], hr: [0.82, 1.05, 0.02], er: [0, 0.3, 1], palm: [0.15, 1], fl: [0.25, 0.42, -0.14], fr: [-0.3, 0.5, 0.16] }],
  airkick: [{ hip: [0, 0.92, 0], fr: [0.15, 0.7, 0.12], fl: [0.1, 0.5, -0.14], kr: [1, 0.2, 0] }, { hip: [0.05, 0.93, 0], pel: [0.2, -0.45, -0.2], spn: [0, -0.1, 0], head: [-0.15, 0.4], fr: [1.0, 0.55, 0.06], fl: [0.02, 0.62, -0.2], fp: [0.5, -0.3], kr: [0.3, 1, 0.2], kl: [1, 0.3, -0.3], hr: [-0.2, 1.3, 0.45], hl: [0.3, 1.5, -0.35] }],
  cast: [{ hip: [-0.08, 0.76, 0], pel: [-0.8, 0.1, 0], spn: [-0.4, 0.14, 0], head: [1.1, 0.05], hl: [-0.02, 1.02, 0.24], hr: [-0.14, 1.0, 0.3], el: [0.3, -0.5, -1], fist: [0.1, 0.1] }, { hip: [0.18, 0.78, 0], pel: [-0.2, 0.18, 0], spn: [0.05, 0.2, 0], head: [0.2, 0.05], hl: [0.82, 1.24, -0.05], hr: [0.82, 1.14, 0.05], el: [0, -1, -0.7], er: [0, -1, 0.7], fist: [0, 0], palm: [0.6, 0.6], fl: [0.42, 0.09, -0.18], fr: [-0.34, 0.09, 0.2] }],
  surge: [{ hip: [0, 0.58, 0], pel: [-0.3, 0.4, 0], spn: [-0.2, 0.35, 0], hl: [0.25, 0.8, -0.3], hr: [0.2, 0.75, 0.3] }, { hip: [0.15, 1.0, 0], pel: [0.2, -0.2, 0], spn: [0.3, -0.25, 0], head: [-0.3, -0.35], hr: [0.45, 2.12, 0.02], er: [0.2, -1, 0.6], hl: [-0.15, 1.05, -0.45], palm: [0.15, 0], fl: [0.2, 0.3, -0.16], fr: [-0.2, 0.1, 0.18], fp: [0.3, 0.6] }],
};

const fightEase = (t) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
/** Halfway and every way between two poses. */
function fightMix(a, b, t) {
  const out = {};
  for (const key of Object.keys(FIGHT_STANCE)) out[key] = typeof a[key] === 'number' ? a[key] + (b[key] - a[key]) * t : a[key].map((v, i) => v + (b[key][i] - v) * t);
  return out;
}

const FIGHT_HELD = {
  crouch: fightPatch({ hip: [-0.02, 0.56, 0], pel: [-0.5, 0.22, 0], spn: [-0.1, 0.32, 0], head: [0.55, -0.2], hl: [0.44, 1.02, -0.1], hr: [0.26, 0.98, 0.12], fl: [0.32, 0.09, -0.22], fr: [-0.3, 0.09, 0.26] }),
  block: fightPatch({ hip: [-0.06, 0.84, 0], spn: [-0.1, 0.2, 0], head: [0.5, 0.25], hl: [0.3, 1.6, -0.03], hr: [0.27, 1.54, 0.05], el: [0.6, -1, -0.15], er: [0.6, -1, 0.2], palm: [0, 0] }),
  guardLow: fightPatch({ hip: [-0.06, 0.54, 0], pel: [-0.45, 0.2, 0], spn: [-0.1, 0.34, 0], head: [0.5, -0.1], hl: [0.36, 1.12, -0.04], hr: [0.33, 1.02, 0.06], el: [0.5, -1, -0.2], er: [0.5, -1, 0.2], fl: [0.32, 0.09, -0.22], fr: [-0.3, 0.09, 0.26] }),
  jump: fightPatch({ hip: [0, 0.94, 0], spn: [-0.1, 0.22, 0], fl: [0.2, 0.46, -0.15], fr: [-0.2, 0.36, 0.18], fp: [0.4, 0.6], hl: [0.4, 1.4, -0.2], hr: [0.15, 1.34, 0.24] }),
  hurt: fightPatch({ hip: [-0.14, 0.86, 0], pel: [-0.3, -0.18, 0], spn: [0.2, -0.3, 0.1], head: [0.1, -0.5], hl: [0.14, 1.18, -0.42], hr: [-0.16, 1.1, 0.42], fist: [0.4, 0.4] }),
  gut: fightPatch({ hip: [-0.14, 0.8, 0], spn: [-0.1, 0.55, 0], head: [0.4, 0.3], hl: [0.3, 1.05, -0.12], hr: [0.2, 1.0, 0.14], fist: [0.4, 0.4] }),
  fall: fightPatch({ hip: [-0.1, 0.8, 0], pel: [-0.3, -0.85, 0], spn: [0, -0.2, 0], head: [0.1, -0.3], hl: [-0.1, 1.55, -0.55], hr: [-0.35, 1.45, 0.55], fl: [0.55, 0.6, -0.2], fr: [0.3, 0.3, 0.22], fp: [0.4, 0.4], kl: [0.4, 1, -0.2], kr: [0.4, 1, 0.2], fist: [0.2, 0.2] }),
  down: fightPatch({ hip: [-0.12, 0.14, 0], pel: [-0.1, -1.54, 0], spn: [0, -0.02, 0], head: [0, 0.22], hl: [-0.42, 0.07, -0.55], hr: [-0.3, 0.07, 0.58], el: [-0.4, 0.2, -1], er: [-0.4, 0.2, 1], fl: [0.72, 0.1, -0.2], fr: [0.5, 0.1, 0.24], fp: [-0.6, -0.4], kl: [0, 1, -0.3], kr: [0, 1, 0.4], fy: [-0.3, -0.5], fist: [0.2, 0.2] }),
  win: fightPatch({ hip: [0, 0.94, 0], pel: [-0.55, -0.02, 0], spn: [-0.15, -0.08, 0], head: [0.6, -0.12], hr: [0.16, 2.1, 0.24], er: [0.1, -0.2, 1], hl: [0.06, 0.96, -0.27], el: [-1, 0, -0.8], fl: [0.12, 0.09, -0.19], fr: [-0.1, 0.09, 0.2], fy: [-0.3, -0.7] }),
};

/** The pose of a fighter this instant, from what it is doing: fightPose(match.fighters[0], match.time). */
function fightPose(f, time = 0) {
  const breath = Math.sin(time * 3.4 + (f.face > 0 ? 0 : 1.7));
  const stance = fightPatch({ hip: [0, 0.875 + breath * 0.014, 0], hl: [0.4 + breath * 0.012, 1.42 + breath * 0.018, -0.09], hr: [0.2 - breath * 0.008, 1.4 + breath * 0.012, 0.1], spn: [-0.12, 0.12 + breath * 0.02, 0] });
  const move = FIGHT_MOVES[f.act];
  if (move) {
    const [ready, strike] = FIGHT_BLOWS[f.act], from = move.air ? FIGHT_HELD.jump : f.act === 'sweep' ? FIGHT_HELD.crouch : stance;
    const drawn = fightPatch(ready, from), hit = fightPatch(strike, from), cock = move.wind * 0.55;
    // A spin has come full circle when it lands, so it eases back to nothing without unwinding.
    const rest = f.act === 'spinkick' ? { ...stance, spin: -6.283 } : move.air ? FIGHT_HELD.jump : stance;
    if (f.t < cock) return fightMix(from, drawn, fightEase(f.t / cock));
    if (f.t < move.wind) { const k = (f.t - cock) / (move.wind - cock); return fightMix(drawn, hit, k * k); }
    const held = move.wind + move.live;
    if (f.t < held) return fightMix(hit, { ...hit, hip: [hit.hip[0] + 0.02, hit.hip[1], hit.hip[2]] }, (f.t - move.wind) / move.live);
    return fightMix(hit, rest, fightEase((f.t - held) / move.rest));
  }
  if (f.act === 'walk' || f.act === 'back') {
    const phase = (f.walk / 0.82) * Math.PI * 2, s = Math.sin(phase), c = Math.cos(phase);
    return { ...stance, hip: [0, 0.87 + Math.abs(c) * 0.025, s * 0.012], fl: [0.27 + s * 0.17, 0.09 + Math.max(0, c) * 0.09, -0.15], fr: [-0.27 - s * 0.17, 0.09 + Math.max(0, -c) * 0.09, 0.19], fp: [Math.max(0, c) * 0.25, Math.max(0, -c) * 0.25] };
  }
  if (f.act === 'block') return f.held?.down ? FIGHT_HELD.guardLow : FIGHT_HELD.block;
  if (f.act === 'crouch') return FIGHT_HELD.crouch;
  if (f.act === 'jump') return FIGHT_HELD.jump;
  if (f.act === 'hurt') return fightMix(f.low ? FIGHT_HELD.gut : FIGHT_HELD.hurt, stance, fightEase((f.t / Math.max(0.01, f.stun) - 0.5) * 2));
  if (f.act === 'fall') return fightMix(FIGHT_HELD.hurt, FIGHT_HELD.fall, fightEase(f.t / 0.18));
  if (f.act === 'down') return fightMix(FIGHT_HELD.fall, FIGHT_HELD.down, fightEase(f.t / 0.14));
  if (f.act === 'getup') return f.t < 0.28 ? fightMix(FIGHT_HELD.down, FIGHT_HELD.crouch, fightEase(f.t / 0.28)) : fightMix(FIGHT_HELD.crouch, stance, fightEase((f.t - 0.28) / 0.22));
  if (f.act === 'win') return fightMix(stance, { ...FIGHT_HELD.win, hr: [0.16, 2.1 + breath * 0.02, 0.24] }, fightEase(f.t / 0.6));
  return stance;
}

/** The same pose as a left-handed fighter would hold it, so both fighters can face the viewer. */
function fightFlip(p) {
  const s = (v) => [v[0], v[1], -v[2]], turn = (v) => [-v[0], v[1], -v[2]];
  return { hip: s(p.hip), pel: turn(p.pel), spn: turn(p.spn), head: [-p.head[0], p.head[1]], hl: s(p.hr), hr: s(p.hl), el: s(p.er), er: s(p.el), fl: s(p.fr), fr: s(p.fl), fp: [p.fp[1], p.fp[0]], fy: [-p.fy[1], -p.fy[0]], kl: s(p.kr), kr: s(p.kl), palm: [p.palm[1], p.palm[0]], fist: [p.fist[1], p.fist[0]], spin: -p.spin };
}

/** Where the middle joint of a limb of lengths a and b goes, bent towards pole; the end is pulled in when out of reach. */
function fightSolve(root, target, pole, a, b) {
  let dir = target.map((v, i) => v - root[i]);
  const far = Math.hypot(...dir) || 1e-6, long = Math.max(Math.abs(a - b) + 1e-4, Math.min(a + b - 1e-4, far));
  dir = dir.map((v) => v / far);
  const dot = pole[0] * dir[0] + pole[1] * dir[1] + pole[2] * dir[2];
  let side = pole.map((v, i) => v - dir[i] * dot);
  if (Math.hypot(...side) < 1e-4) side = Math.abs(dir[1]) < 0.9 ? [-dir[1] * dir[0], 1 - dir[1] * dir[1], -dir[1] * dir[2]] : [1 - dir[0] * dir[0], -dir[0] * dir[1], -dir[0] * dir[2]];
  const len = Math.hypot(...side);
  side = side.map((v) => v / len);
  const along = (a * a - b * b + long * long) / (2 * long), out = Math.sqrt(Math.max(0, a * a - along * along));
  return { mid: root.map((v, i) => v + dir[i] * along + side[i] * out), end: root.map((v, i) => v + dir[i] * long), side };
}

/* ---------- a skeleton made to take a pose ---------- */

const FIGHT_BONES = { pelvis: /Pelvis$/i, spine: /Spine$/i, spine1: /Spine1$/i, spine2: /Spine2$/i, neck: /Neck$/i, head: /[^a-z]Head$|^Head$/i };
for (const [side, letter] of [['l', 'L'], ['r', 'R']]) for (const [part, like] of [['clav', 'Clavicle'], ['arm', 'UpperArm'], ['fore', 'Forearm'], ['hand', 'Hand'], ['thigh', 'Thigh'], ['calf', 'Calf'], ['foot', 'Foot'], ['toe', 'Toe0']]) FIGHT_BONES[side + part] = new RegExp(`[ _]${letter}[ _]?${like}$`, 'i');

/**
 * Takes a loaded skeleton in its resting stance (facing +z) into a holder whose +x is forward and +z right, and gives
 * apply(pose) which sets every bone. Works in the holder's own space, so the holder may be anywhere in the world.
 */
function fightRig(THREE, model, tall) {
  const inner = new THREE.Group(), holder = new THREE.Group(); inner.add(model); holder.add(inner);
  holder.updateMatrixWorld(true);
  const bone = {};
  model.traverse((node) => { for (const [name, like] of Object.entries(FIGHT_BONES)) if (!bone[name] && like.test(node.name)) bone[name] = node; });
  for (const name of Object.keys(FIGHT_BONES)) if (!bone[name] && !/clav|toe|neck|spine/.test(name)) throw new Error(`no ${name} bone`);
  const at = (node) => new THREE.Vector3().setFromMatrixPosition(node.matrixWorld);
  const top = at(bone.head).y - Math.min(at(bone.lfoot).y, at(bone.rfoot).y);
  inner.scale.setScalar((tall * 0.83) / top);
  inner.rotation.y = Math.PI / 2;
  holder.updateMatrixWorld(true);
  const ground = at(bone.lfoot).y - 0.09 * (tall / 1.8), middle = at(bone.pelvis);
  inner.position.set(-middle.x, -ground, -middle.z);
  holder.updateMatrixWorld(true);
  const size = tall / 1.8, rest = new Map(), all = [];
  holder.traverse((node) => { all.push(node); rest.set(node, { q: node.quaternion.clone(), p: node.position.clone(), wq: node.getWorldQuaternion(new THREE.Quaternion()), wp: at(node) }); });
  const F = new THREE.Vector3(1, 0, 0), U = new THREE.Vector3(0, 1, 0), R = new THREE.Vector3(0, 0, 1);
  const scratch = new THREE.Matrix4(), s1 = new THREE.Vector3(), s2 = new THREE.Vector3();
  // The turn that takes the frame of (aim, hinge) at rest to the frame wanted now.
  const frame = (aim, hinge) => { const x = aim.clone().normalize(), z = hinge.clone().addScaledVector(x, -hinge.dot(x)).normalize(), y = z.clone().cross(x); return new THREE.Quaternion().setFromRotationMatrix(scratch.makeBasis(x, y, z)); };
  const worldOf = (node) => { node.updateWorldMatrix(true, false); const q = new THREE.Quaternion(), p = new THREE.Vector3(); scratch.copy(node.matrixWorld).premultiply(holderInverse); scratch.decompose(p, q, s1); return { p, q }; };
  const holderInverse = new THREE.Matrix4();
  const orient = (node, wanted) => { const parent = worldOf(node.parent).q; node.quaternion.copy(parent.invert().multiply(wanted)); };
  const limbs = {};
  for (const side of ['l', 'r']) for (const [name, upper, lower, end, pole] of [['arm', 'arm', 'fore', 'hand', -1], ['leg', 'thigh', 'calf', 'foot', 1]]) {
    const a = rest.get(bone[side + upper]).wp, b = rest.get(bone[side + lower]).wp, c = rest.get(bone[side + end]).wp;
    const upperDir = b.clone().sub(a), lowerDir = c.clone().sub(b), hinge = upperDir.clone().cross(F.clone().multiplyScalar(pole)).normalize();
    limbs[side + name] = { upper: bone[side + upper], lower: bone[side + lower], end: bone[side + end], a: upperDir.length(), b: lowerDir.length(), upperRest: frame(upperDir, hinge), lowerRest: frame(lowerDir, lowerDir.clone().cross(F.clone().multiplyScalar(pole))) };
  }
  // Fingers: which way each hand points and faces at rest, and the joints that curl.
  const hands = {};
  for (const side of ['l', 'r']) {
    const hand = bone[side + 'hand'], joints = [];
    hand.traverse((n) => { if (n !== hand && n.isBone !== false && /Finger/i.test(n.name)) joints.push(n); });
    const knuckle = joints.find((n) => /Finger2$/i.test(n.name));
    const dir = (knuckle ? rest.get(knuckle).wp.clone().sub(rest.get(hand).wp) : rest.get(hand).wp.clone().sub(rest.get(bone[side + 'fore']).wp)).normalize();
    const palm = U.clone().negate().addScaledVector(dir, dir.y).normalize();
    const root = joints.find((n) => /Finger0$/i.test(n.name)), next = joints.find((n) => /Finger01$/i.test(n.name));
    const tuck = root && next ? { joint: root, from: rest.get(next).wp.clone().sub(rest.get(root).wp).normalize(), to: dir.clone().addScaledVector(palm, 0.55).normalize() } : null;
    hands[side] = { hand, joints, dir, palm, tuck, rest: frame(dir, palm) };
  }
  const axis = (v, a) => new THREE.Quaternion().setFromAxisAngle(v, a);
  // yaw to the left, lean forward, roll to the right.
  const turned = ([yaw, lean, roll]) => axis(U, yaw).multiply(axis(R, -lean)).multiply(axis(F, roll));
  const hipRest = rest.get(bone.pelvis).wp, legRoot = rest.get(bone.lthigh).wp.y;
  const sink = (0.95 * size) - legRoot;
  const out = { holder, inner, bone, size, hands: [bone.lhand, bone.rhand], feet: [bone.lfoot, bone.rfoot], head: bone.head };
  out.apply = (pose) => {
    for (const node of all) { const r = rest.get(node); if (node.isBone || /Bip01/.test(node.name)) { node.quaternion.copy(r.q); node.position.copy(r.p); } }
    holder.updateMatrixWorld(true); holderInverse.copy(holder.matrixWorld).invert();
    const spin = axis(U, pose.spin);
    const place = ([f, u, s]) => new THREE.Vector3(f * size, u * size, s * size).applyQuaternion(spin);
    const way = ([f, u, s]) => new THREE.Vector3(f, u, s).applyQuaternion(spin);
    const pelvisTurn = spin.clone().multiply(turned(pose.pel));
    // The pelvis goes where the hips are wanted; 0.95 m is the hip joint of a standing 1.8 m fighter.
    const hip = place(pose.hip); hip.y -= sink; hip.x += 0;
    const parent = worldOf(bone.pelvis.parent);
    bone.pelvis.parent.matrixWorld.decompose(s2, new THREE.Quaternion(), s1);
    const worldScale = s1.x / holder.getWorldScale(new THREE.Vector3()).x;
    bone.pelvis.position.copy(hip).sub(parent.p).applyQuaternion(parent.q.clone().invert()).divideScalar(worldScale);
    orient(bone.pelvis, pelvisTurn.clone().multiply(rest.get(bone.pelvis).wq));
    const spineParts = [bone.spine, bone.spine1, bone.spine2].filter(Boolean);
    const [sy, sl, sr] = pose.spn;
    spineParts.forEach((node, i) => { const k = (i + 1) / spineParts.length; orient(node, spin.clone().multiply(turned([pose.pel[0] + sy * k, pose.pel[1] + sl * k, pose.pel[2] + sr * k])).multiply(rest.get(node).wq)); });
    const chest = spin.clone().multiply(turned([pose.pel[0] + sy, pose.pel[1] + sl, pose.pel[2] + sr]));
    // The head looks where it is told, whatever the chest does, but lies back when the body does.
    const lying = Math.max(0, Math.min(1, (Math.abs(pose.pel[1]) - 0.5) / 0.7));
    const look = spin.clone().multiply(turned([pose.pel[0] + sy + pose.head[0], pose.head[1] + (pose.pel[1] + sl) * lying, 0]));
    if (bone.neck) orient(bone.neck, chest.clone().slerp(look, 0.45).multiply(rest.get(bone.neck).wq));
    orient(bone.head, look.clone().multiply(rest.get(bone.head).wq));
    const bend = (limb, targetPoint, pole) => {
      const root = worldOf(limb.upper).p;
      const solved = fightSolve(root.toArray(), targetPoint.toArray(), pole.toArray(), limb.a, limb.b);
      const mid = new THREE.Vector3(...solved.mid), end = new THREE.Vector3(...solved.end), side = new THREE.Vector3(...solved.side);
      const d1 = mid.clone().sub(root), d2 = end.clone().sub(mid), hinge = d1.clone().cross(side).normalize();
      const sign = limb.sign;
      orient(limb.upper, frame(d1, hinge).multiply(limb.upperRest.clone().invert()).multiply(rest.get(limb.upper).wq));
      orient(limb.lower, frame(d2, sign ? hinge : hinge).multiply(limb.lowerRest.clone().invert()).multiply(rest.get(limb.lower).wq));
      return d2.normalize();
    };
    const sides = [['l', 'hl', 'el', 'fl', 'kl', 0, -1], ['r', 'hr', 'er', 'fr', 'kr', 1, 1]];
    for (const [side, handKey, elbowKey, footKey, kneeKey, i, lr] of sides) {
      const fore = bend(limbs[side + 'arm'], place(pose[handKey]).add(new THREE.Vector3(0, -sink, 0)), way(pose[elbowKey]));
      const h = hands[side];
      // Palm turns from facing the other hand to facing the ground.
      const inward = R.clone().multiplyScalar(-lr).applyQuaternion(chest), palm = inward.lerp(U.clone().negate(), pose.palm[i]).normalize();
      orient(h.hand, frame(fore, palm).multiply(h.rest.clone().invert()).multiply(rest.get(h.hand).wq));
      const curlAxis = h.dir.clone().cross(h.palm).normalize();
      for (const joint of h.joints) {
        const thumb = /Finger0/i.test(joint.name);
        if (thumb && h.tuck && joint === h.tuck.joint) {
          // The thumb lies down across the closed fingers.
          const inParent = rest.get(joint.parent).wq.clone().invert(), lay = new THREE.Quaternion().setFromUnitVectors(h.tuck.from.clone().applyQuaternion(inParent), h.tuck.to.clone().applyQuaternion(inParent));
          joint.quaternion.premultiply(new THREE.Quaternion().slerp(lay, pose.fist[i] * 0.9));
          continue;
        }
        const local = curlAxis.clone().applyQuaternion(rest.get(joint.parent).wq.clone().invert());
        joint.quaternion.premultiply(axis(local, pose.fist[i] * (thumb ? 0.55 : 1.5) + 0.1));
      }
      const foot = place(pose[footKey]); foot.y -= sink * Math.max(0, Math.min(1, (pose[footKey][1] - 0.09) / 0.8));
      bend(limbs[side + 'leg'], foot, way(pose[kneeKey]));
      const node = bone[side + 'foot'];
      orient(node, spin.clone().multiply(axis(U, pose.fy[i])).multiply(axis(R, -pose.fp[i])).multiply(rest.get(node).wq));
    }
    holder.updateMatrixWorld(true);
  };
  out.restOf = (node) => rest.get(node);
  out.hipRest = hipRest;
  return out;
}

/* ---------- outfits: cloth that lies on the body and moves with it ---------- */

/* A smooth 0 to 1, for shaping cloth. */
const fightRamp = (a, b, v) => fightEase((v - a) / (b - a));

/* Each garment: how far a point is inside it (metres, at or below 0 is outside), and how far it stands off the body. */
function fightGarments(outfit, brow = 1.72) {
  const torso = (p, w) => Math.min(p.y - 1.0, (w.arm > 0.5 ? (outfit.sleeves ? 1.0 : 0) - p.out : 0.5), 1.515 - p.y - Math.max(0, 0.09 - Math.abs(p.s)) * 0.3, 0.8 * (1 - w.head * 2));
  const list = [
    { colour: outfit.legs, rough: 0.82, trim: null, off: (p) => 0.009 + 0.026 * fightRamp(0.75, 0.3, p.y) * (p.y > 0.22 ? 1 : 0.2) + Math.sin(p.y * 75 + p.s * 30) * 0.0025, cover: (p, w) => (w.arm > 0.3 ? -1 : Math.min(1.08 - p.y, p.y - 0.17)) },
    { colour: outfit.top, rough: 0.7, trim: outfit.trim, off: (p) => 0.015 + 0.006 * fightRamp(1.2, 1.02, p.y) + Math.sin(p.y * 55 + p.s * 23) * 0.002,
      cover: (p, w) => { const hem = torso(p, w); return outfit.open && p.f > 0 ? Math.min(hem, Math.abs(p.s) - (p.y - 1.02) * 0.2 - 0.008) : hem; } },
    // Boots with a thick sole; a barefoot fighter wears ankle wraps instead.
    outfit.boots ? { colour: outfit.boots, rough: 0.45, trim: outfit.trim, off: (p) => 0.013 + 0.012 * fightRamp(0.06, 0.01, p.y), cover: (p, w) => (w.arm > 0.3 ? -1 : 0.34 - p.y) }
      : { colour: outfit.wraps, rough: 0.9, trim: outfit.trim, off: (p) => 0.008 + Math.sin(p.y * 210) * 0.0022, cover: (p, w) => (w.arm > 0.3 ? -1 : Math.min(0.25 - p.y, p.y - 0.07)) },
    { colour: outfit.wraps, rough: 0.9, trim: outfit.trim, off: (p) => 0.007 + Math.sin(p.out * 190) * 0.0022, cover: (p, w) => (w.arm > 0.5 ? Math.min(p.fore - 0.18, 1.12 - p.fore) : -1) },
    { colour: outfit.belt, rough: 0.55, trim: outfit.trim, off: () => 0.036, cover: (p, w) => (w.arm > 0.4 ? -1 : 0.045 - Math.abs(p.y - 1.045)) },
    { colour: outfit.band, rough: 0.6, trim: null, off: () => 0.008, head: true, cover: (p, w) => (w.head > 0.5 ? 0.013 - Math.abs(p.y - brow + (p.f - 0.09) * 0.16) : -1) },
  ];
  return list;
}

/** Dresses every skinned mesh of a rigged person: pieces of its own surface, pushed out and given cloth of their own. */
function fightDress(THREE, rig, outfit, made) {
  const size = rig.size, arms = /UpperArm|Forearm|Hand|Finger/i, meshes = [];
  rig.holder.updateMatrixWorld(true);
  rig.inner.traverse((o) => { if (o.isSkinnedMesh) meshes.push(o); });
  const joint = (name) => rig.restOf(rig.bone[name]).wp;
  const armLine = { l: [joint('larm'), joint('lfore'), joint('lhand')], r: [joint('rarm'), joint('rfore'), joint('rhand')] };
  // The headband sits above the eyes, wherever this face has them.
  let eyes = null; rig.inner.traverse((o) => { if (!eyes && /LEye$/i.test(o.name)) eyes = o; });
  const brow = eyes ? eyes.getWorldPosition(new THREE.Vector3()).applyMatrix4(rig.holder.matrixWorld.clone().invert()).y / size + 0.052 : 1.72;
  for (const mesh of meshes) {
    const geometry = mesh.geometry, position = geometry.attributes.position, normal = geometry.attributes.normal, joints = geometry.attributes.skinIndex, weights = geometry.attributes.skinWeight;
    const names = mesh.skeleton.bones.map((b) => b.name), count = position.count, points = [], info = [], v = new THREE.Vector3();
    const toRig = new THREE.Matrix4().copy(rig.holder.matrixWorld).invert().multiply(mesh.matrixWorld), grow = 1 / (new THREE.Vector3().setFromMatrixScale(toRig).x || 1);
    for (let i = 0; i < count; i += 1) {
      v.fromBufferAttribute(position, i).applyMatrix4(toRig);
      const w = { arm: 0, head: 0 };
      for (let k = 0; k < 4; k += 1) {
        const weight = weights.getComponent(i, k), name = names[joints.getComponent(i, k)] || '';
        if (arms.test(name)) w.arm += weight;
        if (/Head|Eye|Lip|Jaw|Cheek|Brow|Nose|Mouth|Masseter|Caninus|Tongue/i.test(name)) w.head += weight;
      }
      const p = { f: v.x / size, y: v.y / size, s: v.z / size, out: 0, fore: 0 };
      if (w.arm > 0.2) {
        const [a, b, c] = armLine[v.z < 0 ? 'l' : 'r'], down = b.clone().sub(a), along = c.clone().sub(b);
        const u = v.clone().sub(a).dot(down) / down.lengthSq(), l = v.clone().sub(b).dot(along) / along.lengthSq();
        p.out = u < 1 ? u * down.length() : down.length() + Math.max(0, l) * along.length();
        p.fore = l;
      }
      points.push(p); info.push(w);
    }
    const groups = geometry.groups.length ? geometry.groups : [{ start: 0, count: geometry.index?.count || count, materialIndex: 0 }];
    const materials = [].concat(mesh.material);
    for (const piece of fightGarments(outfit, brow)) {
      const cover = points.map((p, i) => piece.cover(p, info[i]));
      const index = [];
      for (const group of groups) {
        const name = materials[group.materialIndex]?.name || '';
        if (/opacity/i.test(name) || (!piece.head && /head/i.test(name))) continue;
        for (let k = group.start; k < group.start + group.count; k += 3) {
          const t = [0, 1, 2].map((n) => (geometry.index ? geometry.index.getX(k + n) : k + n));
          if (t.some((i) => cover[i] > 0)) index.push(...t);
        }
      }
      if (!index.length) continue;
      // Only the points that are used, moved out along their normals.
      const map = new Map(), P = [], N = [], J = [], W = [], C = [], UV = [], faces = [];
      for (const i of index) {
        if (!map.has(i)) {
          map.set(i, map.size);
          const off = piece.off(points[i]) * size * grow;
          v.fromBufferAttribute(normal, i).normalize();
          P.push(position.getX(i) + v.x * off, position.getY(i) + v.y * off, position.getZ(i) + v.z * off); N.push(v.x, v.y, v.z);
          for (let k = 0; k < 4; k += 1) { J.push(joints.getComponent(i, k)); W.push(weights.getComponent(i, k)); }
          C.push(cover[i]); UV.push(points[i].s * 9 + points[i].f * 9, points[i].y * 9);
        }
        faces.push(map.get(i));
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2)); g.setAttribute('aCover', new THREE.Float32BufferAttribute(C, 1));
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(J, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(W, 4));
      g.setIndex(faces);
      const material = fightCloth(THREE, piece, made);
      const garment = new THREE.SkinnedMesh(g, material);
      garment.position.copy(mesh.position); garment.quaternion.copy(mesh.quaternion); garment.scale.copy(mesh.scale);
      mesh.parent.add(garment); garment.bind(mesh.skeleton, mesh.bindMatrix);
      garment.castShadow = true; garment.receiveShadow = false; garment.frustumCulled = false;
      made.push(g);
    }
  }
}

function fightCloth(THREE, piece, made) {
  if (!made.weave) {
    made.weave = fightPaint(THREE, 128, 128, (g) => {
      g.fillStyle = '#8080ff'; g.fillRect(0, 0, 128, 128);
      for (let y = 0; y < 128; y += 4) for (let x = 0; x < 128; x += 4) { const up = ((x + y) / 4) % 2; g.fillStyle = up ? '#9a80f4' : '#6680f4'; g.fillRect(x, y, 4, 2); g.fillStyle = up ? '#8098f4' : '#8068f4'; g.fillRect(x, y + 2, 4, 2); }
    }, { repeat: [3, 3], linear: true });
    made.push(made.weave);
  }
  const material = new THREE.MeshPhysicalMaterial({ color: piece.colour, roughness: piece.rough, metalness: 0.04, normalMap: made.weave, normalScale: new THREE.Vector2(0.5, 0.5), sheen: 0.5, sheenRoughness: 0.55, sheenColor: new THREE.Color(piece.colour).lerp(new THREE.Color('#ffffff'), 0.35), side: THREE.DoubleSide });
  const trim = new THREE.Color(piece.trim || piece.colour);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTrim = { value: trim };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float aCover; varying float vCover;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCover = aCover;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uTrim; varying float vCover;').replace('#include <color_fragment>', `#include <color_fragment>
      if (vCover < 0.0) discard;
      ${piece.trim ? 'if (vCover < 0.011) diffuseColor.rgb = uTrim; else if (vCover < 0.0135) diffuseColor.rgb *= 0.45;' : ''}`);
  };
  material.customProgramCacheKey = () => `xroga-cloth-${piece.trim ? 1 : 0}`;
  made.push(material);
  return material;
}

/* A texture painted on a canvas. */
function fightPaint(THREE, w, h, draw, { repeat, linear = false } = {}) {
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const texture = new THREE.CanvasTexture(canvas);
  if (!linear) texture.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.repeat.set(...repeat); }
  texture.anisotropy = 8;
  return texture;
}

/* The loose ends of the belt and headband: chains of points that swing behind the body. */
function fightTails(THREE, rig, colour, tip, made) {
  const material = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.65, side: THREE.DoubleSide }), gold = new THREE.MeshStandardMaterial({ color: tip, roughness: 0.4, metalness: 0.6, side: THREE.DoubleSide });
  made.push(material, gold);
  const root = new THREE.Group(), size = rig.size;
  const chain = (bone, offset, length, width, joints) => {
    const geometry = new THREE.BufferGeometry(), position = new Float32Array(joints * 6), index = [];
    for (let i = 0; i < joints - 1; i += 1) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3)); geometry.setIndex(index);
    geometry.addGroup(0, (joints - 2) * 6, 0); geometry.addGroup((joints - 2) * 6, 6, 1);
    const mesh = new THREE.Mesh(geometry, [material, gold]); mesh.frustumCulled = false; mesh.castShadow = true; root.add(mesh); made.push(geometry);
    // The hanging point is kept in the bone's own space, from where it is at rest.
    const rest = rig.restOf(rig.bone[bone]), local = new THREE.Vector3(...offset).multiplyScalar(size).applyQuaternion(rest.wq.clone().invert());
    return { bone: rig.bone[bone], local, joints, step: (length * size) / (joints - 1), width: width * size, geometry, points: null, was: null };
  };
  // The offsets are given in rig space, from the bone: forward, up, right.
  const chains = [chain('pelvis', [0.17, 0.08, -0.03], 0.32, 0.034, 9), chain('pelvis', [0.17, 0.08, 0.02], 0.25, 0.034, 8), chain('head', [-0.11, 0.09, -0.015], 0.34, 0.028, 9), chain('head', [-0.11, 0.09, 0.015], 0.27, 0.028, 8)];
  const scale = new THREE.Vector3(), spot = new THREE.Vector3(), q = new THREE.Quaternion(), side = new THREE.Vector3(), along = new THREE.Vector3(), view = new THREE.Vector3(0, 0, 1);
  return {
    root,
    update(dt, time) {
      for (const c of chains) {
        c.bone.matrixWorld.decompose(spot, q, scale);
        spot.add(c.local.clone().applyQuaternion(q));
        if (!c.points || c.points[0].distanceTo(spot) > 1.5) { c.points = Array.from({ length: c.joints }, (_, i) => spot.clone().add(new THREE.Vector3(0, -c.step * i, 0))); c.was = c.points.map((p) => p.clone()); }
        c.points[0].copy(spot);
        const step = Math.min(dt, 1 / 40);
        for (let i = 1; i < c.joints; i += 1) {
          const p = c.points[i], keep = p.clone();
          p.addScaledVector(p.clone().sub(c.was[i]), 0.9); p.y -= 7 * step * step; p.x += Math.sin(time * 2.3 + i) * step * step * 1.2; p.z += Math.cos(time * 1.7 + i * 0.6) * step * step * 0.8;
          c.was[i].copy(keep);
          along.copy(p).sub(c.points[i - 1]).setLength(c.step); p.copy(c.points[i - 1]).add(along);
          if (p.y < 0.02) p.y = 0.02;
        }
        const array = c.geometry.attributes.position.array;
        for (let i = 0; i < c.joints; i += 1) {
          along.copy(c.points[Math.min(c.joints - 1, i + 1)]).sub(c.points[Math.max(0, i - 1)]);
          side.copy(along).cross(view).normalize().multiplyScalar(c.width / 2);
          c.points[i].clone().add(side).toArray(array, i * 6); c.points[i].clone().sub(side).toArray(array, i * 6 + 3);
        }
        c.geometry.attributes.position.needsUpdate = true; c.geometry.computeVertexNormals();
      }
    },
  };
}

/* ---------- bodies built in code, for when the avatars cannot be had ---------- */

/** A smooth skinned person with the same bone names: it takes the same poses and wears the same outfits. */
function fightBuilt(THREE, female, made) {
  const root = new THREE.Group(), bones = [], by = {};
  const add = (name, parent, x, y, z) => { const b = new THREE.Bone(); b.name = `Bip01_${name}`; const at = new THREE.Vector3(x, y, z); b.userData.at = at; b.position.copy(parent ? at.clone().sub(parent.userData.at) : at); (parent || root).add(b); by[name] = bones.length; bones.push(b); return b; };
  const pelvis = add('Pelvis', null, 0, 0.98, 0), spine = add('Spine', pelvis, 0, 1.08, -0.01), spine1 = add('Spine1', spine, 0, 1.2, -0.02), spine2 = add('Spine2', spine1, 0, 1.33, -0.02), neck = add('Neck', spine2, 0, 1.5, -0.02);
  add('Head', neck, 0, 1.6, 0);
  for (const [L, x] of [['L', 1], ['R', -1]]) {
    const clav = add(`${L}_Clavicle`, spine2, x * 0.03, 1.44, -0.02), arm = add(`${L}_UpperArm`, clav, x * 0.18, 1.45, -0.02), fore = add(`${L}_Forearm`, arm, x * 0.39, 1.24, -0.02), hand = add(`${L}_Hand`, fore, x * 0.56, 1.06, 0.02);
    add(`${L}_Finger2`, hand, x * 0.62, 0.99, 0.02);
    const thigh = add(`${L}_Thigh`, pelvis, x * 0.095, 0.95, 0), calf = add(`${L}_Calf`, thigh, x * 0.11, 0.52, 0.01), foot = add(`${L}_Foot`, calf, x * 0.12, 0.095, -0.02);
    add(`${L}_Toe0`, foot, x * 0.125, 0.02, 0.12);
  }
  const P = [], J = [], W = [], I = [], skinColour = female ? '#c99372' : '#b88060';
  const groups = [];
  // A tube through rings [x, y, z, half width, half depth, bone, other bone, share of the other].
  const tube = (rings, sides = 20) => {
    const start = P.length / 3, ringList = rings.map((r) => ({ c: new THREE.Vector3(r[0], r[1], r[2]), r }));
    ringList.forEach(({ c, r }, i) => {
      const ahead = ringList[Math.min(ringList.length - 1, i + 1)].c.clone().sub(ringList[Math.max(0, i - 1)].c).normalize();
      const a = new THREE.Vector3(1, 0, 0).addScaledVector(ahead, -ahead.x).normalize(), b = ahead.clone().cross(a);
      if (b.z < 0) b.negate();
      for (let k = 0; k < sides; k += 1) {
        const t = (k / sides) * Math.PI * 2;
        P.push(c.x + a.x * Math.cos(t) * r[3] + b.x * Math.sin(t) * r[4], c.y + a.y * Math.cos(t) * r[3] + b.y * Math.sin(t) * r[4], c.z + a.z * Math.cos(t) * r[3] + b.z * Math.sin(t) * r[4]);
        J.push(by[r[5]], by[r[6] || r[5]], 0, 0); W.push(1 - (r[7] || 0), r[7] || 0, 0, 0);
      }
    });
    const flip = rings[rings.length - 1][1] < rings[0][1];
    for (let i = 0; i < rings.length - 1; i += 1) for (let k = 0; k < sides; k += 1) {
      const a = start + i * sides + k, b = start + i * sides + ((k + 1) % sides), c = a + sides, d = b + sides;
      if (flip) I.push(a, b, c, b, d, c); else I.push(a, c, b, b, c, d);
    }
  };
  const chest = female ? 0.15 : 0.18, waist = female ? 0.115 : 0.145, hips = female ? 0.175 : 0.16;
  tube([[0, 0.86, 0, 0.08, 0.06, 'Pelvis'], [0, 0.92, -0.01, hips, 0.115, 'Pelvis'], [0, 1.0, -0.01, hips * 0.93, 0.11, 'Pelvis', 'Spine', 0.3], [0, 1.09, -0.01, waist, 0.095, 'Spine', 'Spine1', 0.3], [0, 1.19, -0.01, waist * 1.06, 0.1, 'Spine1', 'Spine2', 0.3], [0, 1.3, female ? 0.01 : -0.01, chest * 0.97, female ? 0.13 : 0.12, 'Spine2'], [0, 1.39, -0.02, chest * 1.05, 0.11, 'Spine2'], [0, 1.47, -0.025, chest * 0.9, 0.08, 'Spine2'], [0, 1.515, -0.025, 0.065, 0.06, 'Spine2', 'Neck', 0.5], [0, 1.585, -0.01, female ? 0.046 : 0.056, 0.052, 'Neck', 'Head', 0.4], [0, 1.63, -0.005, 0.045, 0.048, 'Head']]);
  for (const L of ['L', 'R']) {
    const big = female ? 0.95 : 1.16;
    const along = (a, b, t) => bones[by[`${L}_${a}`]].userData.at.clone().lerp(bones[by[`${L}_${b}`]].userData.at, t).toArray();
    const limb = (a, b, t, rx, rz, bone, other, share) => [...along(a, b, t), rx * big, rz * big, `${L}_${bone}`, other ? `${L}_${other}` : undefined, share];
    tube([limb('UpperArm', 'Forearm', -0.18, 0.03, 0.035, 'Clavicle', 'UpperArm', 0.3), limb('UpperArm', 'Forearm', 0.02, 0.064, 0.066, 'UpperArm', 'Clavicle', 0.3), limb('UpperArm', 'Forearm', 0.3, 0.055, 0.06, 'UpperArm'), limb('UpperArm', 'Forearm', 0.55, 0.052, 0.056, 'UpperArm'), limb('UpperArm', 'Forearm', 0.88, 0.04, 0.042, 'UpperArm', 'Forearm', 0.25), limb('Forearm', 'Hand', 0, 0.042, 0.042, 'UpperArm', 'Forearm', 0.5), limb('Forearm', 'Hand', 0.22, 0.048, 0.05, 'Forearm'), limb('Forearm', 'Hand', 0.6, 0.038, 0.038, 'Forearm'), limb('Forearm', 'Hand', 0.96, 0.028, 0.024, 'Forearm', 'Hand', 0.5), limb('Hand', 'Finger2', 0.4, 0.043, 0.034, 'Hand'), limb('Hand', 'Finger2', 1.05, 0.047, 0.04, 'Finger2'), limb('Hand', 'Finger2', 1.45, 0.028, 0.026, 'Finger2')], 16);
    tube([limb('Thigh', 'Calf', -0.1, 0.06, 0.07, 'Pelvis', 'Thigh', 0.5), limb('Thigh', 'Calf', 0.12, 0.092, 0.1, 'Thigh', 'Pelvis', 0.15), limb('Thigh', 'Calf', 0.45, 0.074, 0.08, 'Thigh'), limb('Thigh', 'Calf', 0.85, 0.054, 0.06, 'Thigh', 'Calf', 0.2), limb('Calf', 'Foot', 0, 0.056, 0.064, 'Thigh', 'Calf', 0.5), limb('Calf', 'Foot', 0.25, 0.062, 0.07, 'Calf'), limb('Calf', 'Foot', 0.6, 0.046, 0.05, 'Calf'), limb('Calf', 'Foot', 0.93, 0.035, 0.04, 'Calf', 'Foot', 0.4), limb('Foot', 'Toe0', 0, 0.04, 0.045, 'Foot'), limb('Foot', 'Toe0', 0.5, 0.048, 0.035, 'Foot'), limb('Foot', 'Toe0', 1, 0.046, 0.022, 'Toe0'), limb('Foot', 'Toe0', 1.3, 0.025, 0.012, 'Toe0')], 16);
  }
  groups.push({ start: 0, count: I.length, materialIndex: 0 });
  // The head: a ball pulled into a skull, jaw, nose, brow and lips.
  const ball = new THREE.SphereGeometry(1, 48, 40), points = ball.attributes.position, base = P.length / 3, colours = [];
  const skin = new THREE.Color(skinColour), lip = new THREE.Color(female ? '#a04a48' : '#94584a'), dark = new THREE.Color('#1c120e'), white = new THREE.Color('#e8e2da');
  for (let i = 0; i < P.length / 3; i += 1) colours.push(skin.r, skin.g, skin.b);
  const near = (x, y, cx, cy, rx, ry) => Math.max(0, 1 - ((x - cx) / rx) ** 2 - ((y - cy) / ry) ** 2);
  for (let i = 0; i < points.count; i += 1) {
    const x = points.getX(i), y = points.getY(i), z = points.getZ(i);
    const front = Math.max(0, z), jaw = y < 0 ? 1 - Math.min(1, -y) * (female ? 0.42 : 0.3) * (0.4 + front * 0.6) : 1;
    let px = x * 0.081 * jaw, py = 1.672 + y * 0.112, pz = -0.004 + z * 0.095 * (y < -0.4 ? 0.92 : 1);
    const colour = skin.clone();
    if (z > 0.3) {
      pz += near(x, y, 0, -0.18, 0.2, 0.3) * 0.026 + near(x, y, 0, -0.66, 0.34, 0.16) * 0.008 + near(x, y, 0, 0.18, 0.75, 0.14) * 0.006;
      pz -= (near(x, y, -0.38, 0.02, 0.24, 0.15) + near(x, y, 0.38, 0.02, 0.24, 0.15)) * 0.012;
      pz += near(x, y, 0, -0.46, 0.34, 0.1) * 0.006;
      if (near(x, y, 0, -0.455, 0.3, 0.075) > 0) colour.lerp(lip, 0.8);
      for (const s of [-1, 1]) {
        if (near(x, y, s * 0.37, 0.02, 0.17, 0.065) > 0) colour.copy(white);
        if (near(x, y, s * 0.36, 0.02, 0.07, 0.07) > 0) colour.copy(dark);
        if (near(x, y - (x * s - 0.4) * 0.12, s * 0.4, 0.19, 0.25, 0.05) > 0) colour.lerp(dark, 0.85);
      }
    }
    // Hair: a cap over the top and back, longer for her.
    const hair = y > 0.55 - Math.max(0, -z) * (female ? 1.5 : 0.85) + Math.max(0, z) * 0.12 + Math.sin(x * 23) * 0.02 || (z < -0.2 && y > (female ? -0.9 : -0.35));
    if (hair) { const k = 1.07 + Math.sin(x * 31 + y * 17) * 0.012; px *= k * 1.02; py = 1.672 + (py - 1.672) * k; pz = -0.008 + (pz + 0.004) * k; colour.set(female ? '#3a1d12' : '#20150f'); }
    P.push(px, py, pz); J.push(by.Head, 0, 0, 0); W.push(1, 0, 0, 0); colours.push(colour.r, colour.g, colour.b);
  }
  const headStart = I.length;
  for (let i = 0; i < ball.index.count; i += 1) I.push(ball.index.getX(i) + base);
  groups.push({ start: headStart, count: ball.index.count, materialIndex: 1 });
  ball.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(J, 4)); geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(W, 4));
  geometry.setIndex(I); geometry.computeVertexNormals();
  for (const group of groups) geometry.addGroup(group.start, group.count, group.materialIndex);
  const flesh = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }), face = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
  flesh.name = 'built_body'; face.name = 'built_head';
  const mesh = new THREE.SkinnedMesh(geometry, [flesh, face]);
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  root.add(mesh); root.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(bones));
  made.push(geometry, flesh, face);
  return root;
}

/* ---------- stages ---------- */

function fightNoise(seed = 3) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

function fightStone(THREE, base, line, tiles, made, wet = false) {
  const rnd = fightNoise(9);
  const colour = fightPaint(THREE, 1024, 1024, (g, w) => {
    const n = 4, step = w / n;
    g.fillStyle = base; g.fillRect(0, 0, w, w);
    for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) { g.fillStyle = `rgba(${rnd() > 0.5 ? '255,240,220' : '0,0,0'},${rnd() * 0.11})`; g.fillRect(x * step, y * step, step, step); }
    for (let i = 0; i < 14000; i += 1) { const r = rnd() * rnd() * 7 + 0.6; g.fillStyle = rnd() > 0.5 ? `rgba(255,235,210,${rnd() * 0.08})` : `rgba(0,0,0,${rnd() * 0.16})`; g.beginPath(); g.arc(rnd() * w, rnd() * w, r, 0, 7); g.fill(); }
    g.strokeStyle = line; g.lineWidth = 7; for (let i = 0; i <= n; i += 1) { g.beginPath(); g.moveTo(i * step, 0); g.lineTo(i * step, w); g.moveTo(0, i * step); g.lineTo(w, i * step); g.stroke(); }
    g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 1.6;
    for (let i = 0; i < 26; i += 1) { let x = rnd() * w, y = rnd() * w; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 8; k += 1) { x += (rnd() - 0.5) * 44; y += rnd() * 26; g.lineTo(x, y); } g.stroke(); }
  }, { repeat: tiles });
  const bump = fightPaint(THREE, 512, 512, (g, w) => {
    g.fillStyle = '#999'; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 6000; i += 1) { const v = 100 + Math.floor(rnd() * 100); g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.arc(rnd() * w, rnd() * w, rnd() * 3 + 0.5, 0, 7); g.fill(); }
    g.strokeStyle = '#222'; g.lineWidth = 6; for (let i = 0; i <= 4; i += 1) { g.beginPath(); g.moveTo((i * w) / 4, 0); g.lineTo((i * w) / 4, w); g.moveTo(0, (i * w) / 4); g.lineTo(w, (i * w) / 4); g.stroke(); }
  }, { repeat: tiles, linear: true });
  const puddles = wet && fightPaint(THREE, 512, 512, (g, w) => {
    g.fillStyle = '#8c8c8c'; g.fillRect(0, 0, w, w);
    for (let i = 0; i < 70; i += 1) { const x = rnd() * w, y = rnd() * w, r = rnd() * 50 + 12, soft = g.createRadialGradient(x, y, 0, x, y, r); soft.addColorStop(0, 'rgba(8,8,8,0.95)'); soft.addColorStop(0.65, 'rgba(14,14,14,0.85)'); soft.addColorStop(1, 'rgba(20,20,20,0)'); g.fillStyle = soft; g.beginPath(); g.ellipse(x, y, r, r * 0.6, rnd() * 3, 0, 7); g.fill(); }
  }, { repeat: [tiles[0] / 2, tiles[1] / 2], linear: true });
  const material = new THREE.MeshStandardMaterial({ map: colour, bumpMap: bump, bumpScale: 1.6, roughness: wet ? 0.7 : 0.86, metalness: wet ? 0.35 : 0, roughnessMap: puddles || null, envMapIntensity: wet ? 1.6 : 0.6 });
  made.push(colour, bump, material); if (puddles) made.push(puddles);
  return material;
}

/* Everything that stands still and shares a material becomes one shape, so a picture costs few draws. */
function fightWeld(THREE, root, leave) {
  root.updateMatrixWorld(true);
  const groups = new Map();
  const visit = (node) => {
    if (node.userData.live || node === leave) return;
    if (node.isMesh && !node.isInstancedMesh) {
      const id = `${node.material.uuid}|${node.castShadow}|${node.receiveShadow}`;
      if (!groups.has(id)) groups.set(id, []);
      groups.get(id).push(node);
    }
    for (const child of node.children) visit(child);
  };
  visit(root);
  const made = [];
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const parts = list.map((m) => (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrixWorld));
    const whole = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
      const array = new Float32Array(parts.reduce((n, g) => n + g.attributes.position.count * size, 0));
      let at = 0;
      for (const g of parts) { if (g.attributes[name]) array.set(g.attributes[name].array, at); at += g.attributes.position.count * size; }
      whole.setAttribute(name, new THREE.BufferAttribute(array, size));
    }
    for (const g of parts) g.dispose();
    const mesh = new THREE.Mesh(whole, list[0].material);
    mesh.castShadow = list[0].castShadow; mesh.receiveShadow = list[0].receiveShadow;
    for (const m of list) m.removeFromParent();
    root.add(mesh); made.push(whole);
  }
  return made;
}

/**
 * Builds the place: 'shrine' (a mountain temple court at dusk) or 'rooftop' (a wet neon city roof at night).
 * Returns { root, update(dt, time), sky, fog, env, fires }.
 */
function fightStage(THREE, kind, quality) {
  const root = new THREE.Group(), made = [], rnd = fightNoise(kind === 'rooftop' ? 21 : 4), moving = [];
  const own = (...things) => { made.push(...things); return things[0]; };
  const mat = (color, more = {}) => own(new THREE.MeshStandardMaterial({ color, roughness: 0.75, ...more }));
  const glowMat = (color, strength = 1, more = {}) => own(new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(strength), toneMapped: true, ...more }));
  const put = (geometry, material, x, y, z, { ry = 0, rx = 0, rz = 0, cast = true, receive = true, into = root } = {}) => { own(geometry); const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); m.castShadow = cast; m.receiveShadow = receive; into.add(m); return m; };
  const many = (geometry, material, list, cast = true) => {
    own(geometry);
    const mesh = new THREE.InstancedMesh(geometry, material, list.length), o = new THREE.Object3D();
    list.forEach((it, i) => { o.position.set(...it.at); o.rotation.set(...(it.turn || [0, 0, 0])); o.scale.set(...(it.size || [1, 1, 1])); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); if (it.colour) mesh.setColorAt(i, new THREE.Color(it.colour)); });
    mesh.castShadow = cast; mesh.receiveShadow = true; root.add(mesh); return mesh;
  };
  const night = kind === 'rooftop';
  const skyColours = night ? ['#05060f', '#141a3c', '#5b2a63'] : ['#141a40', '#7a3a63', '#ff9a52'];
  const skyMaterial = own(new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(skyColours[0]) }, mid: { value: new THREE.Color(skyColours[1]) }, low: { value: new THREE.Color(skyColours[2]) }, sun: { value: new THREE.Vector3(...(night ? [-0.35, 0.34, -1] : [0.2, 0.13, -1])).normalize() }, night: { value: night ? 1 : 0 } },
    vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 top, mid, low, sun; uniform float night; varying vec3 vDir;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
      float soft(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
      void main() { vec3 d = normalize(vDir); float h = d.y;
        vec3 c = mix(low, mid, smoothstep(-0.02, 0.2, h)); c = mix(c, top, smoothstep(0.16, 0.6, h));
        vec2 q = d.xz / (abs(h) + 0.12); float cloud = soft(q * 1.3) * 0.6 + soft(q * 3.1) * 0.28 + soft(q * 7.3) * 0.12;
        c = mix(c, night > 0.5 ? low * 1.2 : vec3(1.0, 0.55, 0.42), smoothstep(0.52, 0.82, cloud) * smoothstep(0.0, 0.14, h) * 0.6);
        float s = dot(d, sun);
        if (night > 0.5) { c += vec3(0.8, 0.85, 1.0) * (smoothstep(0.9993, 0.9996, s) + pow(max(s, 0.0), 200.0) * 0.25); c += step(0.9975, hash(floor(d.xy * 260.0))) * smoothstep(0.2, 0.5, h) * 0.5; }
        else c += vec3(1.0, 0.72, 0.4) * (smoothstep(0.9988, 0.9993, s) * 1.6 + pow(max(s, 0.0), 24.0) * 0.45);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const sky = put(new THREE.SphereGeometry(180, 32, 20), skyMaterial, 0, 0, 0, { cast: false, receive: false });
  sky.renderOrder = -10;
  const fires = [];
  const hemi = new THREE.HemisphereLight(night ? '#7d8cff' : '#ffd1b0', night ? '#2a1430' : '#3a2a30', night ? 0.75 : 0.9); root.add(hemi);
  const key = new THREE.DirectionalLight(night ? '#cfd8ff' : '#ffc28a', night ? 1.7 : 2.6); key.position.set(night ? -3 : 3.5, 6, 4.5); key.castShadow = true;
  key.shadow.mapSize.set(quality ? 2048 : 1024, quality ? 2048 : 1024); Object.assign(key.shadow.camera, { left: -7, right: 7, top: 6, bottom: -3, near: 1, far: 22 }); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02; key.shadow.radius = 3;
  root.add(key, key.target); own(key);
  // Two lamps from behind draw a bright edge round the fighters.
  for (const [x, colour, strength] of night ? [[-5, '#ff3fae', 2.2], [5, '#2fd8ff', 2.2]] : [[-5, '#ff7a3c', 1.6], [5, '#7fa8ff', 1.3]]) { const rim = new THREE.DirectionalLight(colour, strength); rim.position.set(x, 3, -4); root.add(rim); }

  if (!night) {
    const floor = fightStone(THREE, '#80706a', 'rgba(20,12,10,0.8)', [6, 4], made);
    put(new THREE.BoxGeometry(17, 0.5, 9), floor, 0, -0.25, -0.5, { cast: false });
    const trim = mat('#4a3a36'), wood = mat('#6d1d18', { roughness: 0.55 }), dark = mat('#2a1a18'), gold = mat('#c99a3a', { metalness: 0.85, roughness: 0.3 }), roof = mat('#1f2a33', { roughness: 0.5, metalness: 0.2 }), stone = mat('#6f645e', { roughness: 0.95 });
    put(new THREE.BoxGeometry(17.4, 0.22, 0.3), trim, 0, -0.06, -5.1); put(new THREE.BoxGeometry(17.4, 0.22, 0.3), trim, 0, -0.06, 4.1);
    // A low stone balustrade along the back of the court.
    many(new THREE.BoxGeometry(0.16, 0.62, 0.16), stone, Array.from({ length: 29 }, (_, i) => ({ at: [-8.4 + i * 0.6, 0.31, -4.85] })));
    many(new THREE.SphereGeometry(0.11, 12, 8), stone, Array.from({ length: 29 }, (_, i) => ({ at: [-8.4 + i * 0.6, 0.72, -4.85] })));
    put(new THREE.BoxGeometry(17, 0.09, 0.2), stone, 0, 0.54, -4.85);
    // Pillars and a tiled, curved roof over a gate at the back.
    const roofShape = (width, deep, high) => { const g = new THREE.BoxGeometry(width, high, deep, 40, 1, 6), p = g.attributes.position; for (let i = 0; i < p.count; i += 1) { const x = p.getX(i) / (width / 2), z = p.getZ(i) / (deep / 2); p.setY(i, p.getY(i) + Math.pow(Math.abs(x), 3) * 0.5 - Math.abs(z) * 0.34); } g.computeVertexNormals(); return g; };
    const gate = (x, z, s) => {
      const group = new THREE.Group(); group.position.set(x, 0, z); group.scale.setScalar(s); root.add(group);
      for (const sx of [-2.1, 2.1]) {
        put(new THREE.CylinderGeometry(0.2, 0.23, 3.6, 18), wood, sx, 1.8, 0, { into: group });
        put(new THREE.CylinderGeometry(0.3, 0.34, 0.28, 18), stone, sx, 0.14, 0, { into: group });
        put(new THREE.CylinderGeometry(0.235, 0.235, 0.1, 18), gold, sx, 0.5, 0, { into: group }); put(new THREE.CylinderGeometry(0.215, 0.215, 0.1, 18), gold, sx, 2.9, 0, { into: group });
      }
      put(new THREE.BoxGeometry(5.2, 0.26, 0.24), wood, 0, 3.05, 0, { into: group }); put(new THREE.BoxGeometry(5.8, 0.3, 0.3), wood, 0, 3.55, 0, { into: group });
      put(new THREE.BoxGeometry(1.1, 0.55, 0.12), dark, 0, 3.3, 0.14, { into: group }); put(new THREE.TorusGeometry(0.17, 0.035, 10, 32), gold, 0, 3.3, 0.22, { into: group });
      put(roofShape(6.4, 1.5, 0.18), roof, 0, 4.02, 0, { into: group }); put(roofShape(6.5, 0.2, 0.14), gold, 0, 4.14, 0, { into: group });
      const ribs = []; for (let i = -15; i <= 15; i += 1) for (const side of [-1, 1]) ribs.push({ x: i * 0.205, side });
      for (const r of ribs) { const k = r.x / 3.2; put(new THREE.CylinderGeometry(0.045, 0.045, 0.8, 6), roof, r.x, 3.96 + Math.pow(Math.abs(k), 3) * 0.5, r.side * 0.36, { rx: Math.PI / 2 + r.side * 0.42, into: group, cast: false }); }
    };
    gate(0, -6.2, 1); gate(-8.2, -8.5, 0.85); gate(8.2, -8.5, 0.85);
    // Stone lanterns and braziers.
    const paper = glowMat('#ffb45a', 2.2);
    for (const x of [-3.9, 3.9, -7, 7]) {
      put(new THREE.CylinderGeometry(0.2, 0.3, 0.16, 8), stone, x, 0.08, -4.2); put(new THREE.CylinderGeometry(0.09, 0.12, 0.75, 8), stone, x, 0.5, -4.2);
      put(new THREE.BoxGeometry(0.46, 0.09, 0.46), stone, x, 0.92, -4.2); put(new THREE.BoxGeometry(0.28, 0.3, 0.28), paper, x, 1.12, -4.2, { cast: false });
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) put(new THREE.BoxGeometry(0.05, 0.32, 0.05), stone, x + dx * 0.15, 1.12, -4.2 + dz * 0.15);
      put(new THREE.ConeGeometry(0.42, 0.26, 4), stone, x, 1.41, -4.2, { ry: Math.PI / 4 }); put(new THREE.SphereGeometry(0.07, 8, 6), stone, x, 1.57, -4.2);
    }
    for (const x of [-5.5, 5.5]) {
      put(new THREE.CylinderGeometry(0.34, 0.2, 0.3, 16, 1, true), mat('#2b2422', { metalness: 0.7, roughness: 0.4, side: THREE.DoubleSide }), x, 0.95, -3.2);
      for (let i = 0; i < 3; i += 1) put(new THREE.CylinderGeometry(0.03, 0.04, 0.9, 6), dark, x + Math.cos(i * 2.09) * 0.2, 0.42, -3.2 + Math.sin(i * 2.09) * 0.2, { rz: Math.cos(i * 2.09) * 0.18, rx: -Math.sin(i * 2.09) * 0.18 });
      put(new THREE.CircleGeometry(0.3, 20), glowMat('#ff7a22', 2.4), x, 1.06, -3.2, { rx: -Math.PI / 2, cast: false });
      const lamp = new THREE.PointLight('#ff8a35', 9, 9, 1.8); lamp.position.set(x, 1.5, -3.0); root.add(lamp);
      fires.push([x, 1.08, -3.2]);
      moving.push((dt, t) => { lamp.intensity = 9 + Math.sin(t * 11 + x) * 1.8 + Math.sin(t * 27) * 0.9; });
    }
    // Banners that stir.
    for (const [x, colour] of [[-2.95, '#8a1a22'], [2.95, '#1d3566']]) {
      const map = own(fightPaint(THREE, 128, 512, (g, w, h) => { g.fillStyle = colour; g.fillRect(0, 0, w, h); g.strokeStyle = '#d8a843'; g.lineWidth = 8; g.strokeRect(10, 10, w - 20, h - 20); g.lineWidth = 6; for (let i = 0; i < 3; i += 1) { g.beginPath(); g.arc(w / 2, 120 + i * 130, 32, 0, 7); g.stroke(); g.beginPath(); g.moveTo(w / 2 - 30, 120 + i * 130); g.quadraticCurveTo(w / 2, 80 + i * 130, w / 2 + 30, 150 + i * 130); g.stroke(); } }));
      const cloth = put(new THREE.PlaneGeometry(0.62, 2.3, 8, 24), mat('#ffffff', { map, side: THREE.DoubleSide }), x, 1.75, -4.6);
      put(new THREE.CylinderGeometry(0.035, 0.035, 3.1, 8), dark, x - 0.36, 1.55, -4.62);
      cloth.userData.live = true;
      const base = cloth.geometry.attributes.position.array.slice();
      moving.push((dt, t) => { const p = cloth.geometry.attributes.position; for (let i = 0; i < p.count; i += 1) { const u = base[i * 3] + 0.31, v = 1.15 - base[i * 3 + 1]; p.setZ(i, Math.sin(t * 2.4 + u * 5 + v * 2.2) * 0.09 * Math.min(1, v * 0.7) * (0.3 + u)); } p.needsUpdate = true; cloth.geometry.computeVertexNormals(); });
    }
    // Blossom trees.
    const bark = mat('#3b2620', { roughness: 0.95 }), petals = [], puffGeometry = new THREE.IcosahedronGeometry(1, 0);
    const trunk = (from, to, r0, r1) => { const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), d = b.clone().sub(a), m = put(new THREE.CylinderGeometry(r1, r0, d.length(), 9), bark, 0, 0, 0); m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); };
    for (const [x, z, s] of [[-6.6, -5.6, 1.1], [6.8, -5.9, 1.2], [-11, -9, 1.5], [11.5, -10, 1.4]]) {
      trunk([x, -0.3, z], [x + 0.2, 1.6 * s, z], 0.26 * s, 0.16 * s);
      for (let b = 0; b < 6; b += 1) {
        const end = [x + (rnd() - 0.5) * 3 * s, (2.2 + rnd() * 1.4) * s, z + (rnd() - 0.5) * 1.6 * s];
        trunk([x + 0.2, (1.2 + rnd() * 0.5) * s, z], end, 0.11 * s, 0.03 * s);
        for (let i = 0; i < (quality ? 190 : 80); i += 1) { const a = rnd() * 6.28, r = Math.sqrt(rnd()) * 0.75 * s; petals.push({ at: [end[0] + Math.cos(a) * r, end[1] + (rnd() - 0.5) * 0.65 * s, end[2] + Math.sin(a) * r * 0.7], turn: [rnd() * 3, rnd() * 3, 0], size: [0.075, 0.05, 0.075], colour: ['#ffb3c7', '#ff8fae', '#ffd3dd', '#e8688c'][Math.floor(rnd() * 4)] }); }
      }
    }
    many(puffGeometry, mat('#ffffff', { roughness: 0.8, emissive: '#3a1018' }), petals, false);
    // Mountains fading into the haze, and a pagoda on one of them.
    for (const [z, high, colour, wide] of [[-34, 8, '#3a2a48', 90], [-55, 16, '#5d3b5c', 140], [-85, 28, '#8a5268', 220]]) {
      const g = new THREE.PlaneGeometry(wide, high, 120, 1), p = g.attributes.position, shift = rnd() * 10;
      for (let i = 0; i < p.count; i += 1) if (p.getY(i) > 0) { const x = p.getX(i) / wide * 14 + shift; p.setY(i, high * (0.02 + Math.abs(Math.sin(x * 1.1)) * 0.32 + Math.abs(Math.sin(x * 2.7 + 1)) * 0.14 + Math.sin(x * 7.3) * 0.035)); }
      put(g, own(new THREE.MeshBasicMaterial({ color: colour, fog: false })), 0, high / 2 - 7, z, { cast: false, receive: false });
    }
    const pagoda = mat('#2b1b30', { roughness: 1 });
    for (let i = 0; i < 4; i += 1) { put(new THREE.BoxGeometry(2 - i * 0.3, 1.1, 2 - i * 0.3), pagoda, -13, -2 + i * 1.5, -30, { cast: false }); put(new THREE.ConeGeometry(2 - i * 0.25, 0.55, 4), pagoda, -13, -1.2 + i * 1.5, -30, { ry: Math.PI / 4, cast: false }); put(new THREE.BoxGeometry(0.5, 0.45, 0.05), glowMat('#ffb45a', 1.4), -13, -2 + i * 1.5, -28.9 + i * 0.15, { cast: false }); }
    // Falling petals.
    const count = quality ? 260 : 110, flakes = many(own(new THREE.CircleGeometry(0.028, 5)), own(new THREE.MeshBasicMaterial({ color: '#ffb9cc', side: THREE.DoubleSide })), Array.from({ length: count }, () => ({ at: [0, -5, 0] })), false);
    const seeds = Array.from({ length: count }, () => [rnd() * 16 - 8, rnd() * 4.5, rnd() * 9 - 5, rnd() * 6.28]), o = new THREE.Object3D();
    flakes.frustumCulled = false;
    moving.push((dt, t) => { seeds.forEach(([x, y, z, ph], i) => { o.position.set(((x + t * 0.45 + Math.sin(t + ph) * 0.3 + 8) % 16) - 8, ((y - t * 0.35 + 450) % 4.5), z + Math.sin(t * 0.7 + ph) * 0.3); o.rotation.set(t * 2 + ph, t * 1.3 + ph, ph); o.updateMatrix(); flakes.setMatrixAt(i, o.matrix); }); flakes.instanceMatrix.needsUpdate = true; });
  } else {
    const floor = fightStone(THREE, '#3d3f4c', 'rgba(0,0,0,0.8)', [7, 4], made, true);
    put(new THREE.BoxGeometry(16, 0.6, 9), floor, 0, -0.3, -0.5, { cast: false });
    const concrete = mat('#3a3b47'), metal = mat('#555a68', { metalness: 0.75, roughness: 0.35 }), dark = mat('#15161e', { roughness: 0.6 });
    put(new THREE.BoxGeometry(16.4, 0.6, 0.4), concrete, 0, 0.3, -5.1); put(new THREE.BoxGeometry(16.6, 0.1, 0.55), metal, 0, 0.64, -5.1);
    put(new THREE.BoxGeometry(16.3, 0.05, 0.05), glowMat('#2fd8ff', 1.3), 0, 0.02, -4.86, { cast: false });
    put(new THREE.BoxGeometry(16.3, 0.05, 0.05), glowMat('#ff3fae', 1.4), 0, 0.02, 3.95, { cast: false });
    // Air units with turning fans, pipes, vents and a water tank.
    for (const [x, z, w] of [[-5.6, -3.9, 1.5], [-3.7, -4.3, 1], [4.6, -4.1, 1.6], [6.7, -3.4, 1.1]]) {
      put(new THREE.BoxGeometry(w, 0.8, 0.8), metal, x, 0.45, z); put(new THREE.BoxGeometry(w + 0.08, 0.07, 0.88), dark, x, 0.88, z);
      for (let i = 0; i < 6; i += 1) put(new THREE.BoxGeometry(w * 0.45, 0.035, 0.02), dark, x + w * 0.22, 0.2 + i * 0.1, z + 0.41);
      const fan = new THREE.Group(); fan.position.set(x - w * 0.22, 0.46, z + 0.42); root.add(fan);
      put(new THREE.TorusGeometry(0.24, 0.03, 8, 24), dark, x - w * 0.22, 0.46, z + 0.42);
      for (let i = 0; i < 4; i += 1) put(new THREE.BoxGeometry(0.09, 0.4, 0.012), dark, 0, 0, 0, { rz: (i * Math.PI) / 4, into: fan });
      fan.userData.live = true;
      moving.push((dt) => { fan.rotation.z += dt * 7; });
    }
    for (const [y, z] of [[0.14, -4.7], [0.32, -4.75]]) put(new THREE.CylinderGeometry(0.07, 0.07, 15.5, 10), metal, 0, y, z, { rz: Math.PI / 2 });
    put(new THREE.CylinderGeometry(1, 1, 1.7, 20), mat('#4a3b34', { roughness: 0.9 }), -7.6, 2.3, -5.2); put(new THREE.ConeGeometry(1.1, 0.6, 20), metal, -7.6, 3.45, -5.2);
    for (const [dx, dz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) put(new THREE.CylinderGeometry(0.06, 0.06, 1.5, 8), dark, -7.6 + dx, 0.75, -5.2 + dz);
    // Neon signs, painted and glowing.
    const sign = (x, y, z, w, h, colour, words, down = false) => {
      const map = own(fightPaint(THREE, down ? 128 : 512, down ? 512 : 160, (g, cw, ch) => {
        g.fillStyle = '#0a0812'; g.fillRect(0, 0, cw, ch);
        g.shadowColor = colour; g.shadowBlur = 22; g.strokeStyle = colour; g.lineWidth = 7; g.strokeRect(14, 14, cw - 28, ch - 28);
        g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `bold ${down ? 78 : 92}px sans-serif`;
        const draw = (text, px, py) => { g.shadowBlur = 26; g.fillStyle = colour; g.fillText(text, px, py); g.shadowBlur = 6; g.fillStyle = 'rgba(255,255,255,0.75)'; g.fillText(text, px, py); };
        if (down) [...words].forEach((ch2, i) => draw(ch2, cw / 2, 66 + i * ((ch - 130) / Math.max(1, words.length - 1)))); else draw(words, cw / 2, ch / 2 + 4);
      }));
      put(new THREE.BoxGeometry(w + 0.12, h + 0.12, 0.08), dark, x, y, z - 0.06);
      const panel = put(new THREE.PlaneGeometry(w, h), own(new THREE.MeshBasicMaterial({ map, color: new THREE.Color(1.6, 1.6, 1.6) })), x, y, z, { cast: false });
      panel.userData.live = true;
      const lamp = z > -6 ? new THREE.PointLight(colour, 6, 7, 1.8) : null; if (lamp) { lamp.position.set(x, y, z + 0.6); root.add(lamp); }
      const off = rnd() * 9;
      moving.push((dt, t) => { const flick = Math.sin(t * 1.3 + off) > 0.985 ? 0.35 : 1; panel.material.color.setScalar(1.6 * flick); if (lamp) lamp.intensity = 6 * flick; });
    };
    sign(-4.6, 2.55, -5.3, 2.4, 0.75, '#ff3fae', 'NIGHT OWL'); sign(5.4, 2.2, -5.3, 0.6, 2.2, '#2fd8ff', 'DOJO', true); sign(1.6, 3.55, -8.6, 2.6, 0.8, '#ffc23f', 'RAMEN 24');
    for (const x of [-4.6, 5.4]) put(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 8), metal, x, 1.3, -5.45);
    // The city: blocks with lit windows in three depths.
    const windows = [0, 1, 2].map((n) => own(fightPaint(THREE, 128, 256, (g, w, h) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
      for (let y = 6; y < h - 6; y += 12) for (let x = 6; x < w - 6; x += 12) if (rnd() > 0.62) { g.fillStyle = [['#ffd9a0', '#ffb45a'], ['#a8d8ff', '#e8f4ff'], ['#ff9ad0', '#ffd9a0']][n][rnd() > 0.5 ? 0 : 1]; g.globalAlpha = 0.3 + rnd() * 0.7; g.fillRect(x, y, 7, 8); g.globalAlpha = 1; }
    }, { repeat: [1, 1] })));
    const walls = windows.map((map) => own(new THREE.MeshStandardMaterial({ color: '#181a2c', emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 1.1, roughness: 0.5, metalness: 0.3 })));
    const towers = [[], [], []];
    for (let i = 0; i < 70; i += 1) {
      const depth = -13 - rnd() * 40, w = 2 + rnd() * 3.5, high = 8 + rnd() * 16 + (i % 9 === 0 ? 9 : 0);
      towers[i % 3].push({ at: [(rnd() - 0.5) * 80, high / 2 - 15 + (depth < -30 ? 4 : 0), depth], size: [w, high, 2 + rnd() * 2] });
    }
    towers.forEach((list, i) => many(new THREE.BoxGeometry(1, 1, 1), walls[i], list, false));
    many(new THREE.BoxGeometry(0.12, 0.12, 0.12), glowMat('#ff4a3c', 4), towers.flat().filter((_, i) => i % 4 === 0).map((b) => ({ at: [b.at[0], b.at[1] + b.size[1] / 2 + 0.1, b.at[2]] })), false);
    // Rain.
    const drops = quality ? 900 : 350, position = new Float32Array(drops * 6), rain = own(new THREE.BufferGeometry());
    rain.setAttribute('position', new THREE.BufferAttribute(position, 3));
    const lines = new THREE.LineSegments(rain, own(new THREE.LineBasicMaterial({ color: '#9fb4ff', transparent: true, opacity: 0.28, depthWrite: false }))); lines.frustumCulled = false; root.add(lines);
    const seeds = Array.from({ length: drops }, () => [rnd() * 18 - 9, rnd() * 6, rnd() * 11 - 6, 9 + rnd() * 4]);
    moving.push((dt, t) => { seeds.forEach(([x, y, z, v], i) => { const py = (((y - t * v) % 6) + 6) % 6; position.set([x, py, z, x + 0.035, py + 0.22, z], i * 6); }); rain.attributes.position.needsUpdate = true; });
    // Rings where the drops land.
    const rings = many(own(new THREE.RingGeometry(0.8, 1, 16).rotateX(-Math.PI / 2)), own(new THREE.MeshBasicMaterial({ color: '#8fa6e8', transparent: true, opacity: 0.22, depthWrite: false })), Array.from({ length: quality ? 90 : 40 }, () => ({ at: [0, -5, 0] })), false);
    const spots = Array.from({ length: rings.count }, () => [rnd() * 15 - 7.5, rnd() * 8 - 4.5, rnd()]), o = new THREE.Object3D();
    moving.push((dt, t) => { spots.forEach(([x, z, ph], i) => { const k = (t * 1.7 + ph) % 1; o.position.set(x, 0.006, z); o.scale.setScalar(0.01 + k * 0.1 * (1 - k * 0.3)); o.updateMatrix(); rings.setMatrixAt(i, o.matrix); }); rings.instanceMatrix.needsUpdate = true; });
  }
  made.push(...fightWeld(THREE, root, sky));
  return {
    root, fires, key,
    fog: night ? ['#1a1538', 14, 80] : ['#8a4a5e', 12, 75],
    exposure: night ? 1.15 : 1.02,
    update(dt, time) { for (const step of moving) step(dt, time); },
    /* A small picture of the surroundings for reflections: soft panels in the stage colours. */
    environment(renderer) {
      const room = new THREE.Scene(), pmrem = new THREE.PMREMGenerator(renderer), geometry = new THREE.SphereGeometry(20, 24, 12);
      room.add(new THREE.Mesh(geometry, skyMaterial));
      const panel = new THREE.PlaneGeometry(8, 8), materials = [];
      for (const [x, y, z, colour, k] of night ? [[-10, 3, -4, '#ff3fae', 4], [10, 3, -4, '#2fd8ff', 4], [0, 10, 6, '#aab4ff', 1.5]] : [[8, 6, 8, '#ffcf9a', 3], [-10, 3, -5, '#ff7a3c', 2], [0, 12, 0, '#8fa0ff', 1]]) {
        const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(k), side: THREE.DoubleSide }), m = new THREE.Mesh(panel, material);
        materials.push(material); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m);
      }
      const target = pmrem.fromScene(room, 0.03);
      pmrem.dispose(); geometry.dispose(); panel.dispose(); for (const m of materials) m.dispose();
      made.push(target);
      return target.texture;
    },
    dispose() { for (const thing of made) thing.dispose?.(); root.parent?.remove(root); },
  };
}

/* ---------- the screen: bars, calls, keys and sound ---------- */

const FIGHT_STYLE = `.xfight{position:absolute;inset:0;pointer-events:none;font-family:'Trebuchet MS','Segoe UI',sans-serif;color:#fff;overflow:hidden;user-select:none;z-index:5}
.xfight .top{position:absolute;top:2.5%;left:3%;right:3%;display:flex;gap:2%;align-items:flex-start}
.xfight .side{flex:1;min-width:0}.xfight .name{font-weight:800;letter-spacing:.22em;font-size:clamp(11px,1.7vw,22px);text-shadow:0 2px 6px #000;display:flex;gap:10px;align-items:center}
.xfight .r .name,.xfight .r .pips{flex-direction:row-reverse}
.xfight .bar{position:relative;height:clamp(10px,1.9vw,24px);margin:5px 0;background:linear-gradient(#14101a,#2a2233);border:2px solid rgba(255,235,200,.85);transform:skewX(-18deg);overflow:hidden;box-shadow:0 3px 14px rgba(0,0,0,.55)}
.xfight .r .bar{transform:skewX(18deg)}.xfight .bar i{position:absolute;top:0;bottom:0;right:0;width:100%}.xfight .r .bar i{right:auto;left:0}
.xfight .lag{background:#fff2c8;transition:width .5s ease .25s}.xfight .life{background:linear-gradient(#ffe27a,#ff9a1f 55%,#e0451a)}.xfight .life.low{background:linear-gradient(#ff8a7a,#e01a2a)}
.xfight .power{height:clamp(5px,.8vw,10px);width:62%;margin-top:0}.xfight .r .power{margin-left:auto}.xfight .power i{background:linear-gradient(#8fe8ff,#2a7bff)}.xfight .power.full i{background:linear-gradient(#fff,#ffd23f);animation:xfp .5s infinite alternate}
@keyframes xfp{to{filter:brightness(1.8)}}
.xfight .clock{width:clamp(46px,6vw,82px);text-align:center;font-weight:900;font-size:clamp(20px,3.2vw,44px);line-height:1.15;background:radial-gradient(#2c2238,#0d0a12);border:2px solid #ffe2a8;border-radius:12px;box-shadow:0 4px 18px rgba(0,0,0,.6)}
.xfight .pips{display:flex;gap:6px}.xfight .pip{width:12px;height:12px;transform:rotate(45deg);border:2px solid #ffe2a8;background:#0008}.xfight .pip.on{background:#ffc23f;box-shadow:0 0 10px #ffc23f}
.xfight .call{position:absolute;left:0;right:0;top:32%;text-align:center;font-weight:900;font-style:italic;font-size:clamp(34px,8vw,112px);letter-spacing:.08em;background:linear-gradient(#fff 30%,#ffc23f 60%,#e0451a);-webkit-background-clip:text;background-clip:text;color:transparent;filter:drop-shadow(0 5px 0 rgba(30,5,10,.85)) drop-shadow(0 0 22px rgba(255,120,30,.45));opacity:0;transform:scale(1.5);transition:opacity .18s,transform .22s cubic-bezier(.2,1.6,.4,1)}
.xfight .call.on{opacity:1;transform:scale(1)}
.xfight .combo{position:absolute;top:24%;font-weight:900;font-style:italic;font-size:clamp(16px,2.8vw,38px);color:#ffe27a;text-shadow:0 3px 0 #30050a,0 0 14px #ff7a1f;opacity:0;transition:opacity .2s}
.xfight .help{position:absolute;bottom:2.5%;left:0;right:0;text-align:center;font-size:clamp(9px,1.1vw,14px);letter-spacing:.06em;opacity:.88;text-shadow:0 1px 4px #000}
.xfight .help b{background:#fff2;border:1px solid #fff6;border-radius:4px;padding:0 5px;margin:0 2px}
.xfight .load{position:absolute;left:30%;right:30%;bottom:12%;text-align:center;font-size:14px;letter-spacing:.2em;text-shadow:0 1px 6px #000}.xfight .load div{height:5px;background:#0009;margin-top:8px;border-radius:3px;overflow:hidden}.xfight .load i{display:block;height:100%;width:5%;background:linear-gradient(90deg,#ff7a1f,#ffe27a);transition:width .4s}
.xfight .pad{position:absolute;bottom:8%;display:flex;gap:8px;pointer-events:auto}.xfight .pad button{width:54px;height:54px;border-radius:50%;border:2px solid #fff8;background:#0006;color:#fff;font:bold 12px sans-serif;touch-action:none}`;

function fightScreen(match, holder, players) {
  if (typeof document === 'undefined' || !holder) return null;
  const root = document.createElement('div'); root.className = 'xfight';
  const style = document.createElement('style'); style.textContent = FIGHT_STYLE; root.append(style);
  const el = (cls, parent = root, html = '') => { const d = document.createElement('div'); d.className = cls; d.innerHTML = html; parent.append(d); return d; };
  const top = el('top'), sides = [];
  const side = (i, cls) => {
    const box = el(`side ${cls}`, top), name = el('name', box), label = document.createElement('span'); label.textContent = match.specs[i].name + (i === 1 && players < 2 ? '  CPU' : ''); name.append(label);
    const pips = el('pips', name); for (let k = 0; k < match.need; k += 1) el('pip', pips);
    const bar = el('bar', box), lag = document.createElement('i'), life = document.createElement('i'); lag.className = 'lag'; life.className = 'life'; bar.append(lag, life);
    const power = el('bar power', box, '<i></i>');
    sides[i] = { life, lag, power, bar: power.firstChild, pips: [...pips.children] };
  };
  side(0, 'l'); const clock = el('clock', top); side(1, 'r');
  const call = el('call'), combos = [el('combo'), el('combo')]; combos[0].style.left = '5%'; combos[1].style.right = '5%';
  const keys = players === 0 ? 'Watch the match. Press <b>R</b> to restart' : `<b>A</b><b>D</b> move <b>W</b> jump <b>S</b> crouch <b>F</b> punch <b>G</b> kick <b>H</b> block <b>T</b> special${players > 1 ? ' &nbsp;|&nbsp; P2 <b>Arrows</b> <b>K</b> punch <b>L</b> kick <b>;</b> block <b>O</b> special' : ''} &nbsp;|&nbsp; <b>R</b> restart`;
  el('help', root, keys);
  const load = el('load', root, 'FIGHTERS ARRIVING<div><i></i></div>');
  const touch = {};
  if (players > 0 && typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches) {
    for (const [where, list] of [['left:3%', [['left', '<'], ['right', '>'], ['up', 'UP'], ['down', 'DUCK']]], ['right:3%', [['punch', 'PUNCH'], ['kick', 'KICK'], ['block', 'BLOCK'], ['special', 'POWER']]]]) {
      const pad = el('pad'); pad.style.cssText = where;
      for (const [key, label] of list) { const b = document.createElement('button'); b.textContent = label; pad.append(b); b.onpointerdown = (e) => { e.preventDefault(); touch[key] = true; }; b.onpointerup = b.onpointercancel = b.onpointerleave = () => { touch[key] = false; }; }
    }
  }
  if (getComputedStyle(holder).position === 'static') holder.style.position = 'relative';
  holder.append(root);
  let said = '', hide = 0;
  return {
    touch,
    say(words, seconds = 1.1) { if (said === words && hide > 0) return; said = words; call.textContent = words; call.classList.remove('on'); void call.offsetWidth; call.classList.add('on'); hide = seconds; },
    combo(i, n) { combos[i].textContent = `${n} HIT COMBO`; combos[i].style.opacity = 1; combos[i].dataset.for = '1.2'; },
    loading(done) { if (done >= 1) load.style.display = 'none'; else load.querySelector('i').style.width = `${Math.max(5, done * 100)}%`; },
    update(dt) {
      hide -= dt; if (hide <= 0) call.classList.remove('on');
      for (const c of combos) { if (c.dataset.for > 0) { c.dataset.for -= dt; } else c.style.opacity = 0; }
      match.fighters.forEach((f, i) => {
        const s = sides[i];
        s.life.style.width = s.lag.style.width = `${f.hp}%`; s.life.classList.toggle('low', f.hp < 28);
        s.bar.style.width = `${f.energy}%`; s.power.classList.toggle('full', f.energy >= 50);
        s.pips.forEach((p, k) => p.classList.toggle('on', k < match.wins[i]));
      });
      clock.textContent = String(Math.ceil(match.timer));
    },
    dispose() { root.remove(); },
  };
}

const FIGHT_BINDS = [
  { KeyA: 'left', KeyD: 'right', KeyW: 'up', KeyS: 'down', KeyF: 'punch', KeyG: 'kick', KeyH: 'block', KeyT: 'special' },
  { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', KeyK: 'punch', KeyL: 'kick', Semicolon: 'block', KeyO: 'special', Numpad1: 'punch', Numpad2: 'kick', Numpad3: 'block', Numpad0: 'special' },
];

/** Every sound is made on the spot; nothing is downloaded. */
function fightSound() {
  let context = null, noise = null, out = null;
  const ready = () => {
    if (context) { if (context.state === 'suspended') context.resume(); return context; }
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext; if (!Audio) return null;
    context = new Audio(); out = context.createGain(); out.gain.value = 0.5; out.connect(context.destination);
    noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const data = noise.getChannelData(0); for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
    return context;
  };
  const shape = (node, peak, long, at) => { const g = context.createGain(); g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(peak, at + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, at + long); node.connect(g); g.connect(out); };
  const rush = (from, to, long, peak, type = 'lowpass') => { const t = context.currentTime, s = context.createBufferSource(), f = context.createBiquadFilter(); s.buffer = noise; f.type = type; f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + long); s.connect(f); shape(f, peak, long, t); s.start(t, Math.random() * 0.5, long + 0.05); };
  const tone = (from, to, long, peak, type = 'sine', delay = 0) => { const t = context.currentTime + delay, o = context.createOscillator(); o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + long); shape(o, peak, long, t); o.start(t); o.stop(t + long + 0.05); };
  return {
    wake: ready,
    play(kind) {
      if (!context) return;
      if (kind === 'swing') rush(500, 2200, 0.16, 0.12, 'bandpass');
      else if (kind === 'hit') { rush(2400, 200, 0.12, 0.6); tone(170, 55, 0.16, 0.7); }
      else if (kind === 'heavy') { rush(3400, 120, 0.28, 0.8); tone(120, 36, 0.34, 0.9); tone(900, 200, 0.08, 0.2, 'square'); }
      else if (kind === 'block') { rush(5000, 1500, 0.08, 0.3, 'highpass'); tone(320, 220, 0.09, 0.35, 'triangle'); }
      else if (kind === 'charge') { tone(120, 700, 0.36, 0.22, 'sawtooth'); rush(300, 3000, 0.36, 0.14, 'bandpass'); }
      else if (kind === 'shot') { rush(4000, 300, 0.5, 0.35); tone(600, 90, 0.4, 0.3, 'sawtooth'); }
      else if (kind === 'thud') { tone(90, 34, 0.3, 0.7); rush(700, 90, 0.25, 0.3); }
      else if (kind === 'bell') { for (const [f, d] of [[660, 0], [990, 0.02], [1320, 0.03]]) tone(f, f * 0.98, 0.9, 0.16, 'sine', d); }
      else if (kind === 'ko') { tone(200, 40, 1.1, 0.8, 'sawtooth'); rush(1800, 60, 1, 0.5); }
    },
    dispose() { context?.close?.(); context = null; },
  };
}

/* ---------- the game ---------- */

/** One fighter as seen: a body (built in code at once, replaced by the downloaded person), its outfit and its tails. */
function fightActor(THREE, spec, model, female) {
  const made = [];
  const body = model || fightBuilt(THREE, female, made);
  const rig = fightRig(THREE, body, spec.tall);
  fightDress(THREE, rig, spec.outfit, made);
  const tails = fightTails(THREE, rig, spec.outfit.band, spec.outfit.trim, made);
  const outer = new THREE.Group(); outer.add(rig.holder);
  const materials = [];
  outer.traverse((o) => { if (o.isMesh) for (const m of [].concat(o.material)) if (!materials.includes(m) && m.emissive) materials.push(m); });
  return { outer, rig, tails, materials, pose: null, turn: null, dispose() { outer.removeFromParent(); tails.root.removeFromParent(); for (const thing of made) thing.dispose?.(); for (const m of materials) { m.map?.dispose?.(); m.normalMap?.dispose?.(); m.dispose(); } } };
}

/* The downloaded person, with materials that take the stage light. */
async function fightFetch(THREE, loaders, spec, quality, onProgress) {
  const person = await human(THREE, loaders, spec.who, { look: 'classic', moves: [], detail: quality > 0, size: quality > 0 ? 1024 : 512, onProgress, make: (T, gltf) => ({ parts: {}, model: gltf.scene }) });
  const swapped = new Map();
  person.model.traverse((node) => {
    if (!node.isMesh) return;
    node.castShadow = true; node.receiveShadow = false; node.frustumCulled = false;
    const next = [].concat(node.material).map((old) => {
      if (!swapped.has(old)) {
        const hair = /opacity/i.test(old.name), head = /head/i.test(old.name);
        const m = new THREE.MeshPhysicalMaterial({ map: old.map, normalMap: old.normalMap, roughness: head ? 0.52 : 0.62, metalness: 0, sheen: head ? 0.25 : 0.1, sheenColor: new THREE.Color('#ff9a7a'), sheenRoughness: 0.6 });
        m.name = old.name; if (old.map) old.map.anisotropy = 8;
        if (hair) { m.transparent = false; m.alphaTest = 0.4; m.side = THREE.DoubleSide; m.alphaToCoverage = true; }
        swapped.set(old, m); old.dispose();
      }
      return swapped.get(old);
    });
    node.material = Array.isArray(node.material) ? next : next[0];
  });
  return person.model;
}

/**
 * A whole fighting game. const game = duel(THREE, { renderer, scene, camera, stage: 'shrine' or 'rooftop',
 * difficulty: 'easy', 'normal' or 'hard', players: 1 (against the computer), 2 (one keyboard) or 0 (watch),
 * fighters: ['kestrel', 'mireya'] (also 'tobin', 'sable'), rounds: 2 (wins needed), seconds: 60, quality: 0 or 1,
 * onEnd: (winnerName) => {} }). Each picture game.update() (it draws too). game.state holds the match;
 * game.ready resolves when the people are on stage; game.restart(); game.setSize(w, h); game.dispose().
 * GLTFLoader may be passed but is not needed. realistic: false keeps the code-built bodies (no download).
 */
function duel(THREE, { renderer, scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(34, 16 / 9, 0.1, 400), stage = 'shrine', difficulty = 'normal', players = 1, fighters = ['kestrel', 'mireya'], rounds = 2, seconds = 60, quality = 1,
  realistic = true, FBXLoader, TGALoader, EffectComposer, RenderPass, UnrealBloomPass, ShaderPass, hud = true, keys = true, holder, onEnd, onEvent } = {}) {
  if (!renderer) throw new Error('duel needs { renderer }');
  const match = fightMatch(fighters, { rounds, seconds });
  const place = fightStage(THREE, stage === 'rooftop' || stage === 1 || stage === 'city' ? 'rooftop' : 'shrine', quality);
  const before = { fog: scene.fog, environment: scene.environment, background: scene.background, shadows: renderer.shadowMap.enabled, tone: renderer.toneMapping };
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = place.exposure;
  scene.add(place.root); scene.fog = new THREE.Fog(...place.fog); scene.environment = place.environment(renderer); scene.environmentIntensity = 0.55;
  camera.fov = 34; camera.near = 0.1; camera.far = 400;
  const fx = effects(THREE, scene, { camera, quality, lights: 2 });
  for (const at of place.fires) fx.fire({ at, size: 0.55, high: 0.85 });
  const element = holder || renderer.domElement?.parentElement;
  const screen = hud ? fightScreen(match, element, players) : null;
  const sound = fightSound();

  const actors = [];
  const stand = (i, model) => {
    const spec = match.specs[i], next = fightActor(THREE, spec, model, /Female/.test(spec.who));
    actors[i]?.dispose(); actors[i] = next; scene.add(next.outer, next.tails.root);
  };
  stand(0, null); stand(1, null);

  // The finished-film pass, when its parts can be had; plain drawing until then and otherwise.
  let film = null, gone = false;
  const size = new THREE.Vector2();
  const grade = (parts) => { if (!gone && parts.EffectComposer && parts.RenderPass && parts.ShaderPass) film = cinematicFrame(THREE, { renderer, scene, camera, ...parts, effects: fx, quality, bloom: stage === 'rooftop' ? 0.55 : 0.34, threshold: 1.05, exposure: place.exposure, blur: 0.25 }); };
  // Each address is written out, so what can be loaded is known by reading the code.
  const addon = {
    composer: () => import(/* @vite-ignore */ /* webpackIgnore: true */ 'three/addons/postprocessing/EffectComposer.js'),
    renderPass: () => import(/* @vite-ignore */ /* webpackIgnore: true */ 'three/addons/postprocessing/RenderPass.js'),
    bloomPass: () => import(/* @vite-ignore */ /* webpackIgnore: true */ 'three/addons/postprocessing/UnrealBloomPass.js'),
    shaderPass: () => import(/* @vite-ignore */ /* webpackIgnore: true */ 'three/addons/postprocessing/ShaderPass.js'),
    fbx: () => import(/* @vite-ignore */ /* webpackIgnore: true */ 'three/addons/loaders/FBXLoader.js'),
    tga: () => import(/* @vite-ignore */ /* webpackIgnore: true */ 'three/addons/loaders/TGALoader.js'),
  };
  if (EffectComposer) grade({ EffectComposer, RenderPass, UnrealBloomPass, ShaderPass });
  else if (quality > 0) Promise.all([addon.composer(), addon.renderPass(), addon.bloomPass(), addon.shaderPass()]).then(([a, b, c, d]) => grade({ EffectComposer: a.EffectComposer, RenderPass: b.RenderPass, UnrealBloomPass: c.UnrealBloomPass, ShaderPass: d.ShaderPass })).catch(() => {});

  // The people arrive; the built bodies hold their places until then, and stay if the download fails.
  const got = [0, 0];
  let people = 'built';
  const ready = (async () => {
    if (!realistic) return 'built';
    try {
      const loaders = { FBXLoader: FBXLoader || (await addon.fbx()).FBXLoader, TGALoader: TGALoader || (await addon.tga()).TGALoader };
      const late = new Promise((_, fail) => { const t = setTimeout(() => fail(new Error('too slow')), 120000); t.unref?.(); });
      const models = await Promise.race([late, Promise.all([0, 1].map((i) => fightFetch(THREE, loaders, match.specs[i], quality, (k) => { got[i] = k; screen?.loading((got[0] + got[1]) / 2 * 0.95); })))]);
      if (gone) return 'gone';
      models.forEach((model, i) => stand(i, model));
      people = 'real';
    } catch (error) { console.warn('Fighter downloads failed; the built fighters stay.', error?.message || error); }
    return people;
  })().then((how) => { screen?.loading(1); return how; });
  let waiting = realistic;
  ready.then(() => { waiting = false; });

  // tapped keeps a press that began and ended between two pictures until the match has seen it.
  const held = [{}, {}], tapped = [{}, {}], minds = [{}, {}];
  const onKey = (event, down) => {
    if (down) sound.wake();
    if (down && event.code === 'KeyR' && !event.repeat) { restart(); return; }
    FIGHT_BINDS.forEach((bind, i) => {
      // A single player may use either set of keys.
      const who = players === 1 ? 0 : i;
      if (bind[event.code] && who < players) { held[who][bind[event.code]] = down; if (down && !event.repeat) tapped[who][bind[event.code]] = true; event.preventDefault?.(); }
    });
  };
  const keyDown = (e) => onKey(e, true), keyUp = (e) => onKey(e, false), blur = () => { for (const h of held) for (const k of FIGHT_KEYS) h[k] = false; };
  const listening = keys && typeof addEventListener === 'function';
  if (listening) { addEventListener('keydown', keyDown); addEventListener('keyup', keyUp); addEventListener('blur', blur); addEventListener('pointerdown', sound.wake); }

  let saved = 0, shake = 0, clock = 0, last = 0, slow = 0, reported = false, pace = 1 / 60, seen = 0;
  const eye = new THREE.Vector3(0, 1.5, 7), aim = new THREE.Vector3(0, 1, 0), shots = new Map();
  camera.position.copy(eye);

  function restart() {
    const fresh = fightMatch(fighters, { rounds, seconds });
    Object.assign(match, fresh); reported = false; minds[0] = {}; minds[1] = {}; fx.clear(); shots.clear();
    for (const at of place.fires) fx.fire({ at, size: 0.55, high: 0.85 });
  }

  function react(event) {
    onEvent?.(event);
    const tone = event.who !== undefined ? match.specs[event.who].kind : 'fire';
    if (event.type === 'swing') sound.play('swing');
    else if (event.type === 'round') screen?.say(match.wins[0] === match.need - 1 && match.wins[1] === match.need - 1 ? 'FINAL ROUND' : `ROUND ${event.round}`, 1.5);
    else if (event.type === 'go') { screen?.say('FIGHT!', 0.8); sound.play('bell'); }
    else if (event.type === 'hit') {
      sound.play(event.heavy ? 'heavy' : 'hit');
      const at = [event.x, event.y, 0.16], colour = event.heavy ? [4.5, 2, 0.6] : [3.4, 2.3, 1.1];
      fx.burst('spark', { at, many: event.heavy ? 38 : 18, colour, speed: event.heavy ? 5 : 3, life: 0.32, size: 0.014 });
      fx.burst('mote', { at, many: event.heavy ? 8 : 4, colour: [2.2, 1.6, 1], speed: 1.4, life: 0.18, size: 0.045 });
      if (event.heavy) { fx.shockwave({ at, radius: 0.55, colour: [1.1, 0.65, 0.3], seconds: 0.22, shell: true }); film?.flash([0.05, 0.03, 0.015]); }
      shake = Math.max(shake, event.heavy ? 0.09 : 0.035);
      const by = actors[event.who]; if (by) by.flash = 1;
      if (event.combo > 1) screen?.combo(event.by, event.combo);
    } else if (event.type === 'block') { sound.play('block'); fx.burst('spark', { at: [event.x, event.y, 0.14], many: 20, colour: [1.4, 3, 6], speed: 3, life: 0.3, size: 0.018 }); shake = Math.max(shake, event.heavy ? 0.04 : 0.015); }
    else if (event.type === 'charge') { sound.play('charge'); const f = match.fighters[event.who]; fx.burst('mote', { at: [f.x, 1.0, 0.1], many: 60, colour: fx.kinds[tone]?.body || [4, 2, 1], speed: 2.4, life: 0.7, size: 0.05 }); fx.shockwave({ at: [f.x, 0.05, 0], radius: 1.1, colour: fx.kinds[tone]?.body || [3, 2, 1], seconds: 0.5, shell: false }); }
    else if (event.type === 'shot') sound.play('shot');
    else if (event.type === 'surge') { const f = match.fighters[event.who], x = f.x + f.face * 0.75; sound.play('shot'); const look = fx.kinds[tone]; fx.shockwave({ at: [x, 0.04, 0], radius: 1.5, colour: look.body.map((v) => v * 0.4), seconds: 0.4, shell: false });
      // A column of the fighter's own element bursts up from the floor.
      fx.burst('mote', { at: [x, 0.2, 0], many: 70, colour: look.body.map((v) => v * 0.55), speed: 3.4, aim: [0, 1, 0], spread: 0.3, life: 0.6, size: 0.07 }); fx.burst('spark', { at: [x, 0.1, 0], many: 60, colour: look.heart.map((v) => v * 0.45), speed: 7, aim: [0, 1, 0], spread: 0.35, life: 0.6, size: 0.018 });
      fx.lightning({ from: [x, 3.2, -0.3], to: [x, 0.05, -0.1], kind: tone, seconds: 0.25, width: 0.09, forks: 2 }); shake = Math.max(shake, 0.09); }
    else if (event.type === 'burst') {
      const look = fx.kinds[tone]; fx.shockwave({ at: [event.x, event.y, 0], radius: 0.8, colour: look.body.map((v) => v * 0.35), seconds: 0.3, shell: true });
      fx.burst('mote', { at: [event.x, event.y, 0], many: 45, colour: look.body.map((v) => v * 0.6), speed: 4, life: 0.5, size: 0.06 });
    } else if (event.type === 'clash') fx.impact({ at: [event.x, event.y, 0], kind: 'arcane', size: 0.6, ground: 0.03 });
    else if (event.type === 'thud') { sound.play('thud'); fx.burst('puff', { at: [event.x, 0.08, 0], many: 16, colour: [0.22, 0.18, 0.16], speed: 1.6, life: 0.9, size: 0.2, aim: [0, 0.2, 0], spread: 1 }); shake = Math.max(shake, 0.06); }
    else if (event.type === 'ko') { sound.play('ko'); slow = 1.4; screen?.say(event.time ? 'TIME' : 'K.O.', 2); film?.flash([0.3, 0.2, 0.12]); }
    else if (event.type === 'over') { screen?.say(`${match.specs[event.winner].name} WINS`, 1e9); if (!reported) { reported = true; onEnd?.(match.specs[event.winner].name); } }
  }

  function draw(dt) {
    const real = match.stop > 0 ? 0 : dt;
    match.fighters.forEach((f, i) => {
      const actor = actors[i]; if (!actor) return;
      let target = fightPose(f, clock);
      if (i === 1) target = fightFlip(target);
      // The body chases the pose: at once for blows, more softly between stances.
      const quick = FIGHT_MOVES[f.act] ? 38 : f.act === 'hurt' || f.act === 'fall' ? 30 : 16;
      if (!actor.pose) actor.pose = target;
      else {
        const full = Math.round((actor.pose.spin - target.spin) / 6.2832) * 6.2832;
        if (full) actor.pose = { ...actor.pose, spin: actor.pose.spin - full };
        actor.pose = fightMix(actor.pose, target, 1 - Math.exp(-(match.stop > 0 ? 0 : dt) * quick));
      }
      const want = f.face > 0 ? 0 : Math.PI;
      if (actor.turn === null) actor.turn = want;
      const d = Math.atan2(Math.sin(want - actor.turn), Math.cos(want - actor.turn)); actor.turn += d * (1 - Math.exp(-real * 16));
      actor.outer.rotation.y = actor.turn;
      // Hit stop trembles the one struck.
      const tremble = match.stop > 0 && (f.act === 'hurt' || f.act === 'fall') ? Math.sin(clock * 190) * 0.018 : 0;
      actor.outer.position.set(f.x + tremble, f.y, 0);
      actor.rig.apply(actor.pose);
      actor.flash = Math.max(0, (actor.flash || 0) - dt * 7);
      for (const m of actor.materials) { m.emissive.setRGB(actor.flash * 0.11, actor.flash * 0.045, actor.flash * 0.015); }
      actor.tails.update(Math.max(1e-3, real), clock);
      // Bright trails from a fist or foot that is striking.
      const move = FIGHT_MOVES[f.act];
      if (move && !move.shot && f.t > move.wind * 0.5 && f.t < move.wind + move.live) {
        const kicks = /kick|sweep/.test(f.act), pair = kicks ? actor.rig.feet : actor.rig.hands;
        const limb = f.act === 'jab' || f.act === 'hook' ? (i === 0 ? 0 : 1) : (i === 0 ? 1 : 0);
        const p = pair[limb].getWorldPosition(new THREE.Vector3());
        fx.burst('mote', { at: p, many: 3, colour: (fx.kinds[f.spec.kind]?.body || [3, 2, 1]).map((v) => v * 0.45), speed: 0.15, life: 0.18, size: move.cost ? 0.09 : 0.045 });
      }
      if (move?.shot && f.t < move.wind) {
        const p = actor.rig.hands[0].getWorldPosition(new THREE.Vector3()).add(actor.rig.hands[1].getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
        fx.burst('mote', { at: p, many: 5, colour: fx.kinds[f.spec.kind]?.body || [4, 2, 1], speed: 0.7, life: 0.25, size: 0.06 });
      }
    });
    for (const shot of match.shots) {
      const look = fx.kinds[match.specs[shot.by].kind] || fx.kinds.fire;
      let ball = shots.get(shot);
      if (!ball) {
        ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 2), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(...look.heart) }));
        const lamp = new THREE.PointLight(new THREE.Color().setRGB(...look.body).multiplyScalar(0.25), 7, 5, 1.8); ball.add(lamp); scene.add(ball); shots.set(shot, ball);
      }
      ball.position.set(shot.x, shot.y, 0); ball.scale.setScalar(1 + Math.sin(clock * 40) * 0.18);
      fx.burst('mote', { at: ball.position, many: 10, colour: look.body, speed: 0.8, life: 0.3, size: 0.09 });
      fx.burst('spark', { at: ball.position, many: 3, colour: look.heart.map((v) => v * 0.5), speed: 2, life: 0.3, size: 0.018 });
    }
    for (const [shot, ball] of shots) if (!match.shots.includes(shot)) { scene.remove(ball); ball.geometry.dispose(); ball.material.dispose(); shots.delete(shot); }
  }

  function view(dt) {
    const [a, b] = match.fighters, middle = (a.x + b.x) / 2, apart = Math.abs(a.x - b.x), high = Math.max(a.y, b.y);
    const wide = camera.aspect < 1.3 ? 1.3 / Math.max(0.45, camera.aspect) : 1;
    let distance = (Math.max(3.9, 2.65 + apart * 1.1) + high * 0.55) * wide;
    const want = new THREE.Vector3(middle * 0.86, 1.3 + high * 0.35, distance), at = new THREE.Vector3(middle, 1.03 + high * 0.45, 0);
    if (match.phase === 'intro') {
      // A sweep in from the side before the bell.
      const k = fightEase(match.phaseT / 2.2), turn = (1 - k) * 0.9 * (match.round % 2 ? 1 : -1);
      distance *= 0.72 + k * 0.28;
      want.set(Math.sin(turn) * distance, 0.8 + k * 0.5, Math.cos(turn) * distance);
    } else if (match.phase === 'ko' || match.phase === 'over') {
      const w = match.fighters[match.winner] || a, k = fightEase((match.phaseT - (match.phase === 'over' ? 0 : 1)) / 1.6), orbit = Math.sin(clock * 0.35) * 0.35;
      const x = match.phase === 'over' ? w.x : middle + (w.x - middle) * k;
      distance = distance * (1 - k) + 4.1 * wide * k;
      want.set(x + Math.sin(orbit) * distance, 1.05 + 0.25 * k, Math.cos(orbit) * distance); at.set(x, 1.0 + 0.2 * k, 0);
    }
    const soft = 1 - Math.exp(-dt * (match.phase === 'fight' ? 5 : 3.5));
    eye.lerp(want, soft); aim.lerp(at, soft);
    camera.position.copy(eye);
    camera.position.x += Math.sin(clock * 71) * shake; camera.position.y += Math.sin(clock * 93 + 1) * shake * 0.7;
    camera.lookAt(aim);
    shake *= Math.exp(-dt * 9);
  }

  const game = {
    state: match, scene, camera, ready, effects: fx,
    get people() { return people; },
    get actors() { return actors; },
    /** One picture: the match moves on by dt seconds (measured when not given), and is drawn. */
    update(dt) {
      if (gone) return;
      const now = (typeof performance === 'object' ? performance.now() : Date.now()) / 1000;
      if (dt === undefined) {
        dt = last ? now - last : 1 / 60;
        // A machine that cannot keep up loses the film pass and some sharpness, once.
        if (film && !waiting && dt < 0.2) { pace += (dt - pace) * 0.03; seen += 1; if (seen > 150 && pace > 0.029) { film.dispose(); film = null; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = place.exposure; renderer.setPixelRatio(Math.min(1, renderer.getPixelRatio())); } }
      }
      last = now; dt = Math.max(0, Math.min(0.1, dt));
      clock += dt;
      // The bell waits a moment for the people, but never long.
      if (waiting && match.round === 1 && match.phase === 'intro' && match.phaseT > 0.2 && clock < 45) { /* hold */ } else {
        slow -= dt;
        saved += dt * (slow > 0 ? 0.32 : 1);
        while (saved >= FIGHT_STEP) {
          const inputs = [0, 1].map((i) => (i < players ? { ...held[i], ...tapped[i], ...(i === 0 ? Object.fromEntries(Object.entries(screen?.touch || {}).filter(([, v]) => v)) : {}) } : fightThink(match, i, minds[i], difficulty)));
          // A frozen instant reads no keys, so a press made then waits.
          if (match.stop <= 0) { tapped[0] = {}; tapped[1] = {}; }
          fightStep(match, inputs, FIGHT_STEP);
          saved -= FIGHT_STEP;
          for (const event of match.events.splice(0)) react(event);
        }
      }
      const paced = dt * (slow > 0 ? 0.32 : 1);
      draw(paced); view(dt); place.update(paced, clock); fx.update(paced); screen?.update(dt);
      renderer.getSize(size);
      if (size.x && size.y && Math.abs(camera.aspect - size.x / size.y) > 0.001) { camera.aspect = size.x / size.y; film?.setSize(size.x, size.y); }
      camera.updateProjectionMatrix();
      if (film) film.render(dt); else renderer.render(scene, camera);
    },
    press(i, key, down = true) { held[i][key] = down; if (down) tapped[i][key] = true; },
    restart,
    setSize(w, h) { renderer.setSize(w, h); film?.setSize(w, h); camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix(); },
    dispose() {
      gone = true;
      if (listening) { removeEventListener('keydown', keyDown); removeEventListener('keyup', keyUp); removeEventListener('blur', blur); removeEventListener('pointerdown', sound.wake); }
      for (const actor of actors) actor.dispose();
      for (const ball of shots.values()) { scene.remove(ball); ball.geometry.dispose(); ball.material.dispose(); }
      fx.dispose(); film?.dispose(); place.dispose(); screen?.dispose(); sound.dispose();
      scene.fog = before.fog; scene.environment = before.environment; scene.background = before.background;
      renderer.shadowMap.enabled = before.shadows; renderer.toneMapping = before.tone;
    },
  };
  return game;
}

export { duel };
export { FIGHT_ROSTER, FIGHT_MOVES, fightMatch, fightStep, fightThink, fightPose, fightFlip, fightMix, fightSolve };
