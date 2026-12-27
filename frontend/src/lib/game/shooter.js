/**
 * A whole first-person science-fiction game in one call, against invented creatures and machines: a detailed rifle in
 * gloved hands, walking and jumping, firing, reloading, two kinds of enemy that see, hear, hunt and strike, waves,
 * health, a designed screen, sound, keys, mouse and touch, winning, losing and starting again.
 * How the enemies remember where they last saw you follows the idea in Yuka (MIT); the code is Xroga's own.
 *
 * const jungle = jungleWorld(THREE, { renderer, scene, camera, GLTFLoader });
 * const game = firstPerson(THREE, { renderer, scene, camera, world: jungle });
 */
import { craft } from './craft.js';
import { controls, sounds, dice } from './play.js';
import { peopleHand } from './humans.js';

/* ---------- rules, with no drawing ---------- */

/** Where a walker of this radius ends up: pushed out of trunks and rocks, kept inside the round edge. */
function shooterSlide(obstacles, x, z, r = 0.4, limit = Infinity, lift = 0) {
  for (let pass = 0; pass < 2; pass += 1) for (const o of obstacles) {
    if (lift > (o.high ?? 30)) continue;
    const dx = x - o.x, dz = z - o.z, least = o.r + r, d2 = dx * dx + dz * dz;
    if (d2 >= least * least) continue;
    const d = Math.sqrt(d2) || 1e-4;
    x = o.x + (d2 ? dx / d : 1) * least; z = o.z + (dz / d) * least;
  }
  const out = Math.hypot(x, z);
  if (out > limit) { x *= limit / out; z *= limit / out; }
  return [x, z];
}

/** Whether nothing tall stands between two points on the ground. */
function shooterSight(obstacles, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, long2 = dx * dx + dz * dz || 1;
  return !obstacles.some((o) => {
    if ((o.high ?? 30) < 1.4 || o.r < 0.25) return false;
    const t = Math.max(0, Math.min(1, ((o.x - ax) * dx + (o.z - az) * dz) / long2));
    return t > 0.02 && t < 0.98 && (ax + dx * t - o.x) ** 2 + (az + dz * t - o.z) ** 2 < (o.r * 0.8) ** 2;
  });
}

/** How far along a ray (unit direction) a ball is first met, or Infinity. */
function shooterRayBall(from, way, centre, radius) {
  const x = centre[0] - from[0], y = centre[1] - from[1], z = centre[2] - from[2], along = x * way[0] + y * way[1] + z * way[2];
  const off = x * x + y * y + z * z - along * along;
  if (off > radius * radius) return Infinity;
  const half = Math.sqrt(radius * radius - off);
  return along - half >= 0 ? along - half : along + half >= 0 ? 0 : Infinity;
}

/** How far along a ray an upright trunk or rock is met; ground(x, z) is the height it stands on. */
function shooterRayTrunk(from, way, o, ground = () => 0) {
  const a = way[0] * way[0] + way[2] * way[2], fx = from[0] - o.x, fz = from[2] - o.z, b = fx * way[0] + fz * way[2], c = fx * fx + fz * fz - o.r * o.r;
  if (a < 1e-9) return Infinity;
  const disc = b * b - a * c;
  if (disc < 0) return Infinity;
  const t = (-b - Math.sqrt(disc)) / a;
  if (t < 0) return Infinity;
  return from[1] + way[1] * t < ground(o.x, o.z) + (o.high ?? 30) ? t : Infinity;
}

/** What wave number n brings. */
function shooterWave(n) {
  const step = Math.max(1, Math.floor(n));
  return { stalkers: 2 + step, drones: Math.max(0, step - 1), health: 1 + (step - 1) * 0.12, speed: 1 + Math.min(0.4, (step - 1) * 0.07) };
}

function shooterArm({ size = 30, spare = 210, rate = 9, long = 1.7 } = {}) {
  return { size, rounds: size, spare, all: spare, rate, long, wait: 0, loading: 0 };
}

function shooterReload(arm) {
  if (arm.loading > 0 || arm.rounds >= arm.size || arm.spare <= 0) return false;
  arm.loading = arm.long;
  return true;
}

/** One step of the weapon: true when a round leaves the barrel. Reloads by itself when empty. */
function shooterPull(arm, dt, held) {
  arm.wait = Math.max(0, arm.wait - dt);
  if (arm.loading > 0) {
    arm.loading -= dt;
    if (arm.loading <= 0) { const take = Math.min(arm.size - arm.rounds, arm.spare); arm.rounds += take; arm.spare -= take; arm.loading = 0; }
    return false;
  }
  if (!held || arm.wait > 0) return false;
  if (arm.rounds <= 0) { shooterReload(arm); return false; }
  arm.rounds -= 1; arm.wait += 1 / arm.rate;
  return true;
}

/** An enemy's head, from what it can see and hear. me: { kind, state, since, cool, memory }. Returns what it does. */
function shooterThink(me, senses, dt) {
  me.since += dt; me.cool = Math.max(0, (me.cool || 0) - dt);
  if (me.state === 'dead') return 'dead';
  const go = (state) => { if (me.state !== state) { me.state = state; me.since = 0; } };
  if (senses.seen || senses.heard || senses.hurt) me.memory = { x: senses.x, z: senses.z, age: 0 };
  else if (me.memory) { me.memory.age += dt; if (me.memory.age > 9) me.memory = null; }
  if (senses.hurt && me.state !== 'strike') go('hurt');
  if (me.state === 'hurt') { if (me.since < 0.16) return 'hurt'; go('hunt'); }
  if (me.state === 'strike') { if (me.since < (me.kind === 'drone' ? 0.35 : 0.85)) return 'strike'; go('hunt'); }
  const near = me.kind === 'drone' ? 22 : 2.4;
  if (senses.seen && senses.far <= near && me.cool <= 0) { go('strike'); me.cool = me.kind === 'drone' ? 2.1 : 1.5; return 'strike'; }
  go(me.memory ? 'hunt' : 'roam');
  return me.state;
}

/** A step towards a point, keeping clear of the others and sliding round what stands in the way. */
function shooterSteer(me, goal, others, obstacles, speed, dt, limit = Infinity) {
  let dx = goal[0] - me.x, dz = goal[1] - me.z;
  const far = Math.hypot(dx, dz) || 1; dx /= far; dz /= far;
  // Lean away from what is ahead, to the side it is already on.
  for (const o of obstacles) {
    const ox = o.x - me.x, oz = o.z - me.z, ahead = ox * dx + oz * dz;
    if (ahead <= 0 || ahead > o.r + 3 || (o.high ?? 30) < 0.8) continue;
    const off = ox * -dz + oz * dx, room = o.r + 0.8;
    if (Math.abs(off) >= room) continue;
    const push = (room - Math.abs(off)) / room * (off > 0 ? -1.4 : 1.4);
    dx += -dz * push; dz += dx * push;
  }
  for (const other of others) {
    if (other === me || other.state === 'dead') continue;
    const x = me.x - other.x, z = me.z - other.z, d = Math.hypot(x, z);
    if (d > 0.01 && d < 2.2) { dx += (x / d) * (2.2 - d); dz += (z / d) * (2.2 - d); }
  }
  const n = Math.hypot(dx, dz) || 1, step = Math.min(speed * dt, far);
  [me.x, me.z] = shooterSlide(obstacles, me.x + (dx / n) * step, me.z + (dz / n) * step, 0.55, limit);
  return Math.atan2(dx, dz);
}

/* ---------- models ---------- */

function shooterRifle(THREE) {
  const gun = '#454b54', dark = '#22262c', sand = '#8b8062', cyan = '#39dcff';
  const side = (name, outline, at, depth, finish, colour) => ({ name, shape: 'slab', finish, colour, outline, depth, bevel: 0.003, mirror: 'x', at, turn: [0, Math.PI / 2, 0] });
  const parts = [
    { shape: 'loft', finish: 'metal', colour: gun, square: 0.85, sections: [{ z: -0.2, w: 0.062, h: 0.082 }, { z: -0.12, w: 0.074, h: 0.1 }, { z: 0.09, w: 0.072, h: 0.096 }, { z: 0.15, w: 0.056, h: 0.07 }] },
    { shape: 'loft', finish: 'plastic', colour: dark, square: 0.75, sections: [{ z: -0.46, w: 0.048, h: 0.052, y: 0.006 }, { z: -0.43, w: 0.064, h: 0.072 }, { z: -0.23, w: 0.07, h: 0.082 }, { z: -0.19, w: 0.056, h: 0.07 }] },
    side('armour', [[-0.15, -0.012], [-0.06, 0.036], [0.1, 0.036], [0.13, 0.01], [0.04, -0.03], [-0.12, -0.03]], [0.039, 0.002, 0], 0.01, 'paint', sand),
    side('shroud plate', [[0.21, 0.026], [0.42, 0.026], [0.45, 0.0], [0.4, -0.02], [0.23, -0.02]], [0.036, 0.004, 0], 0.008, 'paint', sand),
    { shape: 'box', finish: 'glow', colour: cyan, size: [0.004, 0.008, 0.075], bevel: 0.001, at: [0.046, 0.008, -0.01], mirror: 'x' },
    { shape: 'box', finish: 'glow', colour: cyan, size: [0.004, 0.006, 0.022], bevel: 0.001, at: [0.043, -0.012, -0.28], mirror: 'x', repeat: { count: 4, step: [0, 0, -0.038] } },
    { shape: 'box', finish: 'rubber', size: [0.075, 0.012, 0.012], bevel: 0.002, at: [0, 0.008, -0.265], repeat: { count: 4, step: [0, 0, -0.045] } },
    { shape: 'box', finish: 'metal', colour: dark, size: [0.03, 0.012, 0.56], bevel: 0.002, at: [0, 0.052, -0.17] },
    { shape: 'box', finish: 'metal', colour: gun, size: [0.036, 0.008, 0.011], bevel: 0.0015, at: [0, 0.061, 0.09], repeat: { count: 26, step: [0, 0, -0.02] } },
    { shape: 'turn', finish: 'metal', colour: '#6b727c', turn: [-Math.PI / 2, 0, 0], at: [0, 0.008, 0], profile: [[0, 0.44], [0.017, 0.44], [0.017, 0.6], [0.013, 0.61], [0.013, 0.64]], sides: 20 },
    { shape: 'turn', finish: 'metal', colour: dark, turn: [-Math.PI / 2, 0, 0], at: [0, 0.008, 0], profile: [[0.012, 0.63], [0.026, 0.635], [0.028, 0.71], [0.022, 0.72], [0.011, 0.72], [0.01, 0.66]], sides: 8, crease: 30 },
    { shape: 'turn', finish: 'glow', colour: cyan, turn: [-Math.PI / 2, 0, 0], at: [0, 0.008, 0], profile: [[0.02, 0.662], [0.0295, 0.664], [0.0295, 0.67], [0.02, 0.672]], sides: 16 },
    { shape: 'turn', finish: 'chrome', turn: [-Math.PI / 2, 0, 0], at: [0, 0.008, -0.47], profile: [[0.016, 0], [0.023, 0.003], [0.023, 0.01], [0.016, 0.013]], sides: 20, repeat: { count: 5, step: [0, 0, -0.022] } },
    { shape: 'sweep', finish: 'metal', colour: dark, radius: 0.008, path: [[0, -0.028, -0.4], [0, -0.03, -0.55], [0, -0.008, -0.62]] },
    { shape: 'sweep', finish: 'rubber', radius: 0.005, mirror: 'x', path: [[0.03, -0.035, -0.07], [0.052, -0.03, -0.16], [0.046, -0.018, -0.24], [0.03, -0.012, -0.3]] },
    // Holographic sight: a hooded window with a lit mark in it.
    { shape: 'box', finish: 'metal', colour: dark, size: [0.046, 0.022, 0.085], bevel: 0.005, at: [0, 0.072, -0.03] },
    { shape: 'sweep', finish: 'metal', colour: gun, radius: 0.0055, closed: true, tension: 0.2, path: [[-0.026, 0.083, -0.055], [0.026, 0.083, -0.055], [0.029, 0.12, -0.055], [0.018, 0.133, -0.055], [-0.018, 0.133, -0.055], [-0.029, 0.12, -0.055]] },
    { shape: 'box', finish: 'glass', colour: '#3aa6c0', size: [0.05, 0.044, 0.002], bevel: 0, at: [0, 0.107, -0.056] },
    { shape: 'ball', finish: 'glow', colour: '#ff5a36', radius: 0.0018, at: [0, 0.108, -0.053] },
    { shape: 'sweep', finish: 'glow', colour: '#ff5a36', radius: 0.0006, closed: true, steps: 40, path: [[0.01, 0.108, -0.053], [0, 0.118, -0.053], [-0.01, 0.108, -0.053], [0, 0.098, -0.053]] },
    { shape: 'turn', finish: 'chrome', turn: [0, 0, Math.PI / 2], at: [0.028, 0.072, -0.01], profile: [[0, 0], [0.008, 0], [0.008, 0.008], [0, 0.008]], sides: 12, mirror: 'x', repeat: { count: 2, step: [0, 0, -0.04] } },
    // Magazine, grip, guard, stock.
    { shape: 'box', finish: 'paint', colour: sand, size: [0.042, 0.13, 0.062], bevel: 0.008, pivot: 'mag', at: [0, -0.1, -0.085], turn: [0.16, 0, 0] },
    { shape: 'box', finish: 'glow', colour: cyan, size: [0.045, 0.07, 0.01], bevel: 0.001, pivot: 'mag', at: [0, -0.108, -0.086], turn: [0.16, 0, 0] },
    { shape: 'box', finish: 'metal', colour: dark, size: [0.048, 0.018, 0.072], bevel: 0.004, pivot: 'mag', at: [0, -0.17, -0.096], turn: [0.16, 0, 0] },
    { shape: 'box', finish: 'rubber', size: [0.038, 0.11, 0.05], bevel: 0.014, at: [0, -0.092, 0.072], turn: [-0.3, 0, 0] },
    { shape: 'sweep', finish: 'metal', colour: dark, radius: 0.0045, path: [[0, -0.048, -0.045], [0, -0.085, -0.02], [0, -0.084, 0.025], [0, -0.062, 0.05]] },
    { shape: 'sweep', finish: 'chrome', radius: 0.004, taper: 0.5, path: [[0, -0.048, 0.006], [0, -0.064, 0.0], [0, -0.075, 0.006]] },
    { shape: 'loft', finish: 'paint', colour: sand, square: 0.8, sections: [{ z: 0.14, w: 0.05, h: 0.066, y: 0.002 }, { z: 0.22, w: 0.044, h: 0.07, y: -0.008 }, { z: 0.33, w: 0.048, h: 0.12, y: -0.028 }] },
    { shape: 'box', finish: 'rubber', size: [0.054, 0.13, 0.024], bevel: 0.006, at: [0, -0.028, 0.34] },
    { shape: 'ball', finish: 'chrome', radius: 0.006, mirror: 'x', at: [0.046, -0.014, 0.09] },
    { shape: 'ball', finish: 'chrome', radius: 0.005, mirror: 'x', at: [0.046, 0.03, -0.09], repeat: { count: 2, step: [0, 0, 0.16] } },
    { shape: 'box', finish: 'chrome', size: [0.03, 0.012, 0.016], bevel: 0.002, at: [0.048, 0.022, 0.04] },
  ];
  return craft(THREE, { parts }, { seed: 4, shade: 0.45 });
}

/* One gloved hand with its forearm. side 1 is the right hand on the grip; -1 the left, cradling the fore-end. */
function shooterHand(THREE, side) {
  const glove = '#2f3234', pad = '#5d6350', cloth = '#48503a';
  const parts = [];
  const finger = (path, wide = 0.0115) => {
    parts.push({ shape: 'sweep', finish: 'rubber', colour: glove, radius: wide, taper: 0.78, path, steps: 14, sides: 10 });
    parts.push({ shape: 'ball', finish: 'rubber', colour: glove, radius: wide * 0.79, at: path[path.length - 1] });
    parts.push({ shape: 'ball', finish: 'paint', colour: pad, radius: wide * 0.95, at: path[1], scale: [1.08, 0.72, 0.9] });
  };
  if (side > 0) {
    parts.push({ shape: 'loft', finish: 'fabric', colour: '#55584f', square: 0.45, sections: [{ z: 0.055, w: 0.05, h: 0.085, x: 0.022, y: -0.085 }, { z: 0.09, w: 0.062, h: 0.1, x: 0.022, y: -0.092 }, { z: 0.14, w: 0.058, h: 0.072, x: 0.034, y: -0.112 }] });
    for (let i = 0; i < 3; i += 1) { const y = -0.072 - i * 0.025; finger([[0.035, y + 0.004, 0.09], [0.033, y, 0.046], [0.006, y - 0.004, 0.03], [-0.026, y - 0.006, 0.044]]); }
    // The first finger lies along the trigger.
    finger([[0.034, -0.052, 0.085], [0.032, -0.05, 0.04], [0.016, -0.059, 0.012], [0.002, -0.064, 0.008]], 0.011);
    finger([[0.01, -0.048, 0.11], [-0.026, -0.044, 0.085], [-0.03, -0.05, 0.05]], 0.0135);
    parts.push({ shape: 'box', finish: 'paint', colour: pad, size: [0.012, 0.072, 0.045], bevel: 0.005, at: [0.053, -0.09, 0.098], turn: [-0.3, 0.2, 0] });
  } else {
    parts.push({ shape: 'loft', finish: 'fabric', colour: '#55584f', square: 0.5, sections: [{ z: -0.37, w: 0.07, h: 0.032, y: -0.058, x: -0.006 }, { z: -0.3, w: 0.088, h: 0.042, y: -0.062, x: -0.012 }, { z: -0.25, w: 0.062, h: 0.052, y: -0.072, x: -0.03 }] });
    for (let i = 0; i < 4; i += 1) { const z = -0.355 + i * 0.027; finger([[-0.01, -0.063, z], [0.032, -0.054, z - 0.002], [0.049, -0.02, z - 0.004], [0.043, 0.014, z - 0.006]]); }
    finger([[-0.038, -0.054, -0.27], [-0.05, -0.018, -0.3], [-0.042, 0.016, -0.335]], 0.0135);
    parts.push({ shape: 'box', finish: 'paint', colour: pad, size: [0.052, 0.012, 0.07], bevel: 0.005, at: [-0.02, -0.087, -0.305], turn: [0, 0, -0.18] });
  }
  const wrist = side > 0 ? [0.034, -0.112, 0.14] : [-0.034, -0.076, -0.248], elbow = side > 0 ? [0.14, -0.235, 0.47] : [-0.46, -0.27, 0.06];
  const mid = wrist.map((v, i) => (v + elbow[i]) / 2);
  const along = (t) => wrist.map((v, i) => v + (elbow[i] - v) * t);
  parts.push(
    { shape: 'sweep', finish: 'rubber', colour: glove, radius: 0.033, taper: 1.15, path: [wrist, along(0.1), along(0.18)] },
    { shape: 'sweep', finish: 'metal', colour: '#30343a', radius: 0.041, taper: 1.06, path: [along(0.16), along(0.2), along(0.24)] },
    { shape: 'sweep', finish: 'glow', colour: '#39dcff', radius: 0.0416, path: [along(0.205), along(0.212), along(0.219)] },
    { shape: 'sweep', finish: 'fabric', colour: cloth, radius: 0.043, taper: 1.55, path: [along(0.22), mid, elbow] },
    ...[0.3, 0.37, 0.5, 0.63, 0.72, 0.86].map((t, i) => ({ shape: 'sweep', finish: i % 3 ? 'fabric' : 'rubber', colour: i % 3 ? cloth : '#2a2e22', radius: 0.046 + t * 0.02, path: [along(t), along(t + 0.012 + (i % 2) * 0.012), along(t + 0.024 + (i % 2) * 0.022)] })),
    { shape: 'sweep', finish: 'paint', colour: pad, radius: 0.018, taper: 1.2, path: [[along(0.28)[0], along(0.28)[1] + 0.032, along(0.28)[2]], [along(0.55)[0], along(0.55)[1] + 0.046, along(0.55)[2]], [along(0.82)[0], along(0.82)[1] + 0.054, along(0.82)[2]]] },
  );
  return craft(THREE, { parts }, { seed: 8 + side, shade: 0.5 });
}

/* Mottled, pitted hide, so armour is not smooth plastic. */
function shooterHide(THREE) {
  const c = Object.assign(globalThis.document.createElement('canvas'), { width: 256, height: 256 }), g = c.getContext('2d'), r = dice(31);
  g.fillStyle = '#b4b4b4'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i += 1) { const v = r.next() < 0.55 ? 40 + r.next() * 90 : 190 + r.next() * 65; g.fillStyle = `rgba(${v},${v},${v},${r.between(0.15, 0.6)})`; g.beginPath(); g.ellipse(r.next() * 256, r.next() * 256, 1 + r.next() ** 3 * 14, 1 + r.next() ** 3 * 9, r.next() * 3.14, 0, 6.3); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(2.5, 2.5); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* The stalker: a six-limbed armoured hunter of the undergrowth. Faces +z, feet at 0. */
function shooterStalker(THREE) {
  const shell = '#4a1f24', plate = '#1d1a20', flesh = '#6b3b30', bone = '#c9b48c', fire = '#ff6a1f';
  const body = craft(THREE, { parts: [
    { shape: 'loft', finish: 'skin', colour: flesh, square: 0.25, sections: [{ z: -0.62, w: 0.12, h: 0.12, y: 0.86 }, { z: -0.35, w: 0.46, h: 0.38, y: 0.82 }, { z: -0.05, w: 0.34, h: 0.3, y: 0.8 }, { z: 0.25, w: 0.56, h: 0.46, y: 0.86 }, { z: 0.5, w: 0.3, h: 0.3, y: 0.92 }] },
    { shape: 'loft', finish: 'paint', colour: shell, square: 0.3, sections: [{ z: 0.02, w: 0.34, h: 0.14, y: 1.0 }, { z: 0.22, w: 0.66, h: 0.32, y: 1.04 }, { z: 0.44, w: 0.46, h: 0.22, y: 1.07 }, { z: 0.55, w: 0.1, h: 0.08, y: 1.02 }] },
    { shape: 'loft', finish: 'paint', colour: shell, square: 0.3, sections: [{ z: -0.66, w: 0.14, h: 0.1, y: 0.93 }, { z: -0.42, w: 0.54, h: 0.26, y: 0.96 }, { z: -0.2, w: 0.42, h: 0.18, y: 0.95 }, { z: -0.1, w: 0.16, h: 0.08, y: 0.92 }] },
    { shape: 'ball', finish: 'glow', colour: fire, radius: 0.075, at: [0.205, 0.87, 0.2], scale: [0.6, 1, 1.5], mirror: 'x' },
    { shape: 'sweep', finish: 'glow', colour: fire, radius: 0.012, mirror: 'x', path: [[0.2, 0.86, 0.1], [0.19, 0.8, -0.1], [0.22, 0.84, -0.32]] },
    { shape: 'turn', finish: 'stone', colour: bone, profile: [[0.035, 0], [0.018, 0.1], [0.001, 0.24]], sides: 7, at: [0, 1.14, 0.34], turn: [-0.6, 0, 0], repeat: { count: 3, step: [0, -0.012, -0.14] } },
    { shape: 'turn', finish: 'stone', colour: bone, profile: [[0.028, 0], [0.012, 0.08], [0.001, 0.19]], sides: 6, at: [0.19, 1.1, 0.26], turn: [-0.5, 0, -0.6], mirror: 'x', repeat: { count: 3, step: [-0.01, -0.02, -0.3] } },
    { shape: 'ball', finish: 'paint', colour: plate, radius: 0.1, mirror: 'x', at: [0.24, 0.84, 0.28], scale: [1, 1.1, 1.4] },
    { shape: 'sweep', finish: 'paint', colour: plate, radius: 0.07, taper: 0.06, path: [[0, 0.86, -0.6], [0, 0.98, -0.92], [0, 1.28, -1.04], [0, 1.45, -0.86]] },
    { shape: 'turn', finish: 'glow', colour: fire, profile: [[0.001, 0], [0.028, 0.03], [0.001, 0.1]], at: [0, 1.44, -0.87], turn: [1.9, 0, 0] },
  ] }, { seed: 12 });
  const head = craft(THREE, { parts: [
    { shape: 'loft', finish: 'paint', colour: shell, square: 0.25, sections: [{ z: -0.06, w: 0.18, h: 0.18 }, { z: 0.1, w: 0.34, h: 0.24, y: 0.02 }, { z: 0.28, w: 0.22, h: 0.14 }, { z: 0.38, w: 0.06, h: 0.05, y: -0.02 }] },
    { shape: 'loft', finish: 'paint', colour: plate, square: 0.3, sections: [{ z: 0.0, w: 0.2, h: 0.06, y: 0.11 }, { z: 0.14, w: 0.26, h: 0.09, y: 0.13 }, { z: 0.34, w: 0.04, h: 0.03, y: 0.05 }] },
    { shape: 'ball', finish: 'glow', colour: '#ffd23a', radius: 0.035, mirror: 'x', at: [0.118, 0.05, 0.2] },
    { shape: 'ball', finish: 'glow', colour: '#ffd23a', radius: 0.022, mirror: 'x', at: [0.14, 0.015, 0.13] },
    { shape: 'sweep', finish: 'stone', colour: bone, radius: 0.028, taper: 0.05, mirror: 'x', path: [[0.09, -0.06, 0.2], [0.19, -0.1, 0.36], [0.12, -0.11, 0.5], [0.03, -0.09, 0.54]] },
    { shape: 'sweep', finish: 'paint', colour: plate, radius: 0.018, taper: 0.1, mirror: 'x', path: [[0.11, 0.12, 0.05], [0.24, 0.3, -0.05], [0.28, 0.38, -0.3]] },
    { shape: 'turn', finish: 'stone', colour: bone, profile: [[0.012, 0], [0.001, 0.07]], sides: 5, at: [0.045, -0.085, 0.24], turn: [Math.PI, 0, 0], mirror: 'x', repeat: { count: 3, step: [0.004, 0, -0.045] } },
  ] }, { seed: 13 });
  head.position.set(0, 0.92, 0.56);
  const thigh = craft(THREE, { parts: [
    { shape: 'sweep', finish: 'paint', colour: plate, radius: 0.06, taper: 0.7, path: [[0, 0, 0], [0.18, 0.16, 0], [0.36, 0.3, 0]] },
    { shape: 'sweep', finish: 'paint', colour: shell, radius: 0.064, taper: 0.5, path: [[0.05, 0.075, 0], [0.18, 0.2, 0], [0.3, 0.29, 0]] },
    { shape: 'ball', finish: 'skin', colour: flesh, radius: 0.07, at: [0, 0, 0] },
    { shape: 'ball', finish: 'paint', colour: shell, radius: 0.058, at: [0.36, 0.3, 0] },
  ] }, { seed: 14 });
  const shin = craft(THREE, { parts: [
    { shape: 'sweep', finish: 'paint', colour: plate, radius: 0.045, taper: 0.55, path: [[0, 0, 0], [0.12, -0.3, 0], [0.16, -0.7, 0]] },
    { shape: 'sweep', finish: 'stone', colour: bone, radius: 0.03, taper: 0.03, path: [[0.158, -0.66, 0], [0.19, -0.92, 0.02], [0.15, -1.1, 0.09]] },
    { shape: 'turn', finish: 'stone', colour: bone, profile: [[0.02, 0], [0.001, 0.14]], sides: 6, at: [0.08, -0.12, 0], turn: [0, 0, -1.9] },
  ] }, { seed: 15 });
  const group = new THREE.Group(), legs = [];
  group.add(body, head);
  for (const side of [-1, 1]) for (const [i, z] of [0.3, 0.02, -0.36].entries()) {
    const hip = new THREE.Group(), upper = thigh.clone(), lower = shin.clone();
    hip.position.set(side * 0.2, 0.8, z); lower.position.set(0.36, 0.3, 0);
    upper.add(lower); hip.add(upper); hip.rotation.y = (side > 0 ? 0 : Math.PI) + side * [-0.75, 0.05, 0.8][i];
    hip.name = 'leg'; hip.userData = { side, row: i, turn: hip.rotation.y };
    group.add(hip); legs.push(hip);
  }
  group.userData = { head, legs };
  return group;
}

/* The sentinel: a hovering guard machine with a single eye. Faces +z, centred on itself. */
function shooterDrone(THREE) {
  const hull = '#2b3440', armour = '#9aa3ad', eye = '#ff2e6e';
  const core = craft(THREE, { parts: [
    { shape: 'ball', finish: 'metal', colour: hull, radius: 0.3 },
    { shape: 'loft', finish: 'paint', colour: armour, square: 0.35, sections: [{ z: -0.34, w: 0.22, h: 0.06, y: 0.24 }, { z: 0, w: 0.52, h: 0.14, y: 0.27 }, { z: 0.3, w: 0.28, h: 0.07, y: 0.22 }] },
    { shape: 'loft', finish: 'paint', colour: armour, square: 0.35, sections: [{ z: -0.3, w: 0.18, h: 0.05, y: -0.25 }, { z: 0, w: 0.42, h: 0.12, y: -0.27 }, { z: 0.24, w: 0.2, h: 0.06, y: -0.22 }] },
    { shape: 'turn', finish: 'metal', colour: '#565e69', turn: [Math.PI / 2, 0, 0], profile: [[0.19, 0.2], [0.185, 0.31], [0.15, 0.345], [0.115, 0.33], [0.1, 0.27]] },
    { shape: 'ball', finish: 'glow', colour: eye, radius: 0.095, at: [0, 0, 0.27], scale: [1, 1, 0.6] },
    { shape: 'ball', finish: 'chrome', radius: 0.032, at: [0, 0, 0.33] },
    { shape: 'box', finish: 'metal', colour: hull, size: [0.04, 0.012, 0.08], bevel: 0.002, at: [0, 0, 0.3], repeat: { count: 8, ring: 0.165, axis: 'z' } },
    { shape: 'slab', finish: 'paint', colour: '#7c3550', depth: 0.025, mirror: 'x', at: [0.3, 0, -0.06], turn: [0, 0.25, 0], outline: [[0, -0.09], [0.34, -0.03], [0.46, 0.2], [0.24, 0.08], [0, 0.09]] },
    { shape: 'box', finish: 'glow', colour: eye, size: [0.2, 0.012, 0.012], mirror: 'x', at: [0.46, 0.005, -0.075], turn: [0, 0.25, 0] },
    { shape: 'turn', finish: 'metal', colour: hull, turn: [-Math.PI / 2, 0, 0], at: [0, 0, -0.24], profile: [[0.17, 0], [0.13, 0.14], [0.09, 0.14], [0.09, 0.04]] },
    { shape: 'ball', finish: 'glow', colour: '#63d8ff', radius: 0.085, at: [0, 0, -0.34], scale: [1, 1, 0.45] },
    { shape: 'sweep', finish: 'chrome', radius: 0.008, taper: 0.2, mirror: 'x', path: [[0.14, 0.28, -0.1], [0.22, 0.46, -0.2], [0.24, 0.52, -0.38]] },
    { shape: 'sweep', finish: 'metal', colour: '#565e69', radius: 0.03, taper: 0.5, mirror: 'x', path: [[0.17, -0.22, 0.08], [0.24, -0.36, 0.18], [0.2, -0.4, 0.36]] },
  ] }, { seed: 21 });
  const ring = craft(THREE, { parts: [
    { shape: 'sweep', finish: 'metal', colour: '#6d7682', radius: 0.022, closed: true, path: Array.from({ length: 10 }, (_, i) => [Math.cos((i / 10) * 6.283) * 0.44, 0, Math.sin((i / 10) * 6.283) * 0.44]) },
    { shape: 'box', finish: 'glow', colour: eye, size: [0.06, 0.05, 0.06], bevel: 0.008, repeat: { count: 3, ring: 0.44 } },
  ] }, { seed: 22, shade: 0 });
  const group = new THREE.Group(); group.add(core, ring); group.userData = { ring };
  return group;
}

/* ---------- the game ---------- */

function shooterGlow(THREE, kind) {
  const size = 128, c = Object.assign(globalThis.document.createElement('canvas'), { width: size, height: size }), g = c.getContext('2d'), r = dice(kind === 'star' ? 5 : 6);
  const spot = g.createRadialGradient(64, 64, 0, 64, 64, 62);
  spot.addColorStop(0, 'rgba(255,255,255,1)'); spot.addColorStop(0.25, 'rgba(255,255,255,.75)'); spot.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = spot;
  if (kind === 'star') {
    g.translate(64, 64);
    for (let i = 0; i < 9; i += 1) { const a = (i / 9) * 6.283 + r.between(-0.2, 0.2), long = r.between(30, 62); g.beginPath(); g.moveTo(Math.cos(a - 0.22) * 9, Math.sin(a - 0.22) * 9); g.lineTo(Math.cos(a) * long, Math.sin(a) * long); g.lineTo(Math.cos(a + 0.22) * 9, Math.sin(a + 0.22) * 9); g.fill(); }
    g.beginPath(); g.arc(0, 0, 18, 0, 6.3); g.fill();
  } else g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* Keeps a model in front of the whole world, so the weapon never pokes into a trunk. */
function shooterInFront(object) {
  object.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = false; o.frustumCulled = false;
    o.onBeforeRender = (renderer) => renderer.getContext().depthRange(0, 0.06);
    o.onAfterRender = (renderer) => renderer.getContext().depthRange(0, 1);
  });
}

const SHOOTER_CSS = `.xfp{position:absolute;inset:0;pointer-events:none;font-family:ui-monospace,SFMono-Regular,Consolas,monospace;color:#e8fbff;user-select:none;z-index:5}
.xfp *{box-sizing:border-box}
.xfp-cross{position:absolute;left:50%;top:50%}
.xfp-cross i{position:absolute;background:#eafcff;box-shadow:0 0 3px #000,0 0 6px #39dcff}
.xfp-hit{position:absolute;left:50%;top:50%;width:30px;height:30px;margin:-15px;opacity:0;transform:rotate(45deg);background:linear-gradient(#fff,#fff) left center/9px 2px no-repeat,linear-gradient(#fff,#fff) right center/9px 2px no-repeat,linear-gradient(#fff,#fff) center top/2px 9px no-repeat,linear-gradient(#fff,#fff) center bottom/2px 9px no-repeat}
.xfp-card{position:absolute;bottom:22px;padding:12px 18px;background:linear-gradient(135deg,rgba(8,20,24,.78),rgba(8,20,24,.35));border:1px solid rgba(120,230,255,.3);backdrop-filter:blur(6px)}
.xfp-hp{left:22px;width:260px;clip-path:polygon(0 0,92% 0,100% 30%,100% 100%,0 100%)}
.xfp-ammo{right:22px;min-width:190px;text-align:right;clip-path:polygon(8% 0,100% 0,100% 100%,0 100%,0 30%)}
.xfp-label{font-size:10px;letter-spacing:.34em;color:#7fd9ee;text-transform:uppercase}
.xfp-big{font-size:38px;font-weight:700;line-height:1.05}
.xfp-bar{height:8px;margin-top:8px;background:rgba(255,255,255,.12);display:flex}
.xfp-bar b{display:block;height:100%;background:linear-gradient(90deg,#39dcff,#b8f7ff);transition:width .15s}
.xfp-top{position:absolute;left:50%;top:16px;transform:translateX(-50%);display:flex;gap:26px;padding:8px 22px;background:rgba(8,20,24,.62);border:1px solid rgba(120,230,255,.25);text-align:center;white-space:nowrap}
.xfp-top div b{display:block;font-size:20px}
.xfp-hurt{position:absolute;inset:0;opacity:0;background:radial-gradient(ellipse at center,transparent 45%,rgba(200,20,30,.75) 100%)}
.xfp-note{position:absolute;left:50%;top:30%;transform:translateX(-50%);font-size:26px;letter-spacing:.3em;text-shadow:0 2px 12px #000;opacity:0;transition:opacity .4s;white-space:nowrap}
.xfp-screen{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;text-align:center;padding:20px;background:radial-gradient(ellipse at center,rgba(4,14,14,.45),rgba(2,8,8,.86));pointer-events:auto}
.xfp-screen h1{margin:0;font-size:clamp(28px,6vw,56px);letter-spacing:.18em;text-shadow:0 0 24px rgba(57,220,255,.55)}
.xfp-screen p{margin:0;max-width:520px;color:#b5dfe8;font-size:13px;line-height:1.7}
.xfp-screen button{font:700 15px ui-monospace,monospace;letter-spacing:.3em;padding:14px 38px;color:#04161c;background:linear-gradient(90deg,#39dcff,#b8f7ff);border:0;cursor:pointer;clip-path:polygon(8% 0,100% 0,92% 100%,0 100%)}
@media(max-width:640px){.xfp-hp{width:150px;bottom:auto;top:70px;left:10px;padding:8px}.xfp-ammo{bottom:auto;top:70px;right:10px;min-width:0;padding:8px}.xfp-big{font-size:24px}.xfp-top{gap:14px;padding:6px 10px}}`;

function shooterScreen(container, { title, help }) {
  const page = container.ownerDocument, root = page.createElement('div'), style = page.createElement('style');
  style.textContent = SHOOTER_CSS; root.className = 'xfp';
  root.innerHTML = `<div class="xfp-hurt"></div><div class="xfp-cross"></div><div class="xfp-hit"></div>
<div class="xfp-top"><div><span class="xfp-label">Wave</span><b data-v="wave">1</b></div><div><span class="xfp-label">Hostiles</span><b data-v="left">0</b></div><div><span class="xfp-label">Score</span><b data-v="score">0</b></div></div>
<div class="xfp-note" data-v="note"></div>
<div class="xfp-card xfp-hp"><div class="xfp-label">Suit integrity</div><div class="xfp-big" data-v="hp">100</div><div class="xfp-bar"><b data-v="hpbar" style="width:100%"></b></div></div>
<div class="xfp-card xfp-ammo"><div class="xfp-label" data-v="state">Pulse rifle</div><div><span class="xfp-big" data-v="rounds">30</span> <span data-v="spare">/ 210</span></div><div class="xfp-bar"><b data-v="ammobar" style="width:100%"></b></div></div>
<div class="xfp-screen" data-ui><h1></h1><p></p><button type="button" data-ui>DEPLOY</button></div>`;
  if (container.ownerDocument.defaultView.getComputedStyle(container).position === 'static') container.style.position = 'relative';
  container.append(style, root);
  const find = (v) => root.querySelector(`[data-v="${v}"]`), ticks = [], cross = root.querySelector('.xfp-cross');
  for (let i = 0; i < 4; i += 1) { const t = page.createElement('i'); cross.append(t); ticks.push(t); }
  const screen = root.querySelector('.xfp-screen'), held = {};
  const set = (name, value) => { if (held[name] === value) return; held[name] = value; if (name.endsWith('bar')) find(name).style.width = `${value}%`; else find(name).textContent = value; };
  const show = (heading, text, button) => { screen.style.display = 'flex'; screen.querySelector('h1').textContent = heading; screen.querySelector('p').textContent = text; screen.querySelector('button').textContent = button; };
  show(title, help, 'DEPLOY');
  return {
    root, screen, button: screen.querySelector('button'), set, show,
    hide() { screen.style.display = 'none'; },
    cross(spread) { const g = 5 + spread; ticks.forEach((t, i) => { const flat = i < 2, way = i % 2 ? 1 : -1; t.style.width = flat ? '9px' : '2px'; t.style.height = flat ? '2px' : '9px'; t.style.left = `${flat ? way * (g + 4.5) - 4.5 : -1}px`; t.style.top = `${flat ? -1 : way * (g + 4.5) - 4.5}px`; }); },
    flash(hurt, hit) { root.querySelector('.xfp-hurt').style.opacity = hurt.toFixed(2); root.querySelector('.xfp-hit').style.opacity = hit.toFixed(2); },
    note(text) { const n = find('note'); n.textContent = text; n.style.opacity = text ? 1 : 0; },
    dispose() { root.remove(); style.remove(); },
  };
}

/**
 * firstPerson(THREE, { renderer, scene, camera, world, waves: 4, title: 'CANOPY HUNT', onWin, onLose }) starts the
 * game on its own clock. world is jungleWorld(...) or anything with height(x, z), obstacles [{ x, z, r, high }],
 * limit, move(seconds) and render(); without one the ground is flat and you light the scene. enemies: 'mixed',
 * 'stalkers' or 'drones'. loop: false to call game.update(seconds) and game.render() yourself.
 */
function firstPerson(THREE, {
  renderer, scene, camera, world = null, container, waves = 4, enemies = 'mixed', title = 'CANOPY HUNT',
  help = 'WASD move, mouse aim, click fire, right button sight, R reload, Shift run, Space jump. On touch, use the left side to move and drag to look.',
  quality = 1, sound = true, loop = true, seed = 5, onWin, onLose, onKill, who = 'Male_Adult_03',
} = {}) {
  const host = container || renderer.domElement.parentElement || globalThis.document.body, random = dice(seed), owned = [];
  const keep = (thing) => { owned.push(thing); return thing; };
  const height = world?.height || (() => 0), obstacles = world?.obstacles || [], limit = world?.limit ?? 60;
  const screen = shooterScreen(host, { title, help });
  const input = controls(host, { actions: {
    fire: { keys: ['Mouse0', 'KeyF'], pad: 7, touch: 'FIRE' }, reload: { keys: ['KeyR'], pad: 2, touch: 'R' }, jump: { keys: ['Space'], pad: 0, touch: '\u2912' },
    aim: { keys: ['Mouse2', 'KeyQ'], pad: 6 }, run: { keys: ['ShiftLeft', 'ShiftRight'], pad: 10 },
  } });
  input.element.style.zIndex = 6;
  const sfx = sound ? sounds({ volume: 0.55 }) : null;
  const noise = (what, how) => sfx?.play(what, how);
  if (!camera.parent) scene.add(camera);
  camera.near = 0.05; camera.updateProjectionMatrix(); camera.rotation.order = 'YXZ';
  const wide = camera.fov;

  // The weapon and hands, in front of the eye.
  const view = new THREE.Group(), rifle = shooterRifle(THREE), right = shooterHand(THREE, 1), left = shooterHand(THREE, -1);
  view.add(rifle, right, left); camera.add(view);
  view.traverse((o) => { if (o.isMesh) { o.material.envMapIntensity = o.material.metalness > 0.3 ? 1.4 : 0.55; if (o.material.metalness < 0.3) o.material.roughness = Math.max(o.material.roughness, 0.82); if (o.material.emissive && o.material.emissiveIntensity > 1) o.material.emissiveIntensity = 1.6; } });
  const mags = rifle.userData.pivots.mag || [], magHome = mags.map((m) => m.position.clone());
  const tip = new THREE.Group(); tip.position.set(0, 0.008, -0.74); view.add(tip);
  const star = keep(shooterGlow(THREE, 'star')), soft = keep(shooterGlow(THREE, 'soft'));
  const additive = (map, color, extra = {}) => keep(new THREE.MeshBasicMaterial({ map, color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, ...extra }));
  const flash = new THREE.Group(), flashSheet = keep(new THREE.PlaneGeometry(0.2, 0.2)), flashSkin = additive(star, '#9fe8ff');
  flash.add(new THREE.Mesh(flashSheet, flashSkin));
  for (const turn of [0, Math.PI / 2]) { const m = new THREE.Mesh(flashSheet, flashSkin); m.rotation.set(-Math.PI / 2, turn, 0, 'YXZ'); m.scale.set(0.55, 1.2, 1); m.position.z = -0.07; flash.add(m); }
  flash.visible = false; tip.add(flash);
  shooterInFront(view);
  // Real arms take the place of the made ones once they are here.
  let gone = false;
  if (who && globalThis.document && globalThis.createImageBitmap) {
    const worn = { who, top: '#4b533c', gloves: '#26292c' };
    const grips = [[right, 1, { ...worn, curl: 1.15, trigger: 0.45, wrist: [0.047, -0.108, 0.135], from: [0.17, -0.27, 0.45], dir: [-0.12, 0.3, -0.95], palm: [-1, -0.1, -0.1] }], [left, -1, { ...worn, curl: 0.75, wrist: [-0.058, -0.09, -0.235], from: [-0.3, -0.27, 0.06], dir: [0.72, 0.12, -0.68], palm: [0.25, 1, 0.1] }]];
    for (const [holder, side, grip] of grips) peopleHand(THREE, holder, side, grip).then((arm) => { if (!gone) shooterInFront(arm); }).catch((why) => { globalThis.console?.warn?.('shooter: the made hands stay', why?.message || why); });
  }
  const muzzleLight = new THREE.PointLight('#7fdcff', 0, 14, 1.8); muzzleLight.position.set(0.15, -0.1, -0.9); camera.add(muzzleLight);
  const handLight = new THREE.PointLight('#ffe7c4', 0.5, 1.6, 1.5); handLight.position.set(-0.25, 0.3, -0.15); camera.add(handLight);

  // Pools: tracers, sparks, spent cells, enemy bolts.
  const effects = new THREE.Group(); scene.add(effects);
  const tracerShape = keep(new THREE.CylinderGeometry(0.014, 0.014, 1, 6, 1, true).rotateX(Math.PI / 2));
  const tracerSkin = additive(null, '#8fe6ff');
  const tracers = Array.from({ length: 10 }, () => { const m = new THREE.Mesh(tracerShape, tracerSkin); m.visible = false; effects.add(m); return { mesh: m, from: new THREE.Vector3(), way: new THREE.Vector3(), long: 0, at: 0 }; });
  const sparks = Array.from({ length: 18 }, () => {
    const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(26 * 3), 3));
    const m = new THREE.Points(g, keep(new THREE.PointsMaterial({ map: soft, size: 0.1, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })));
    m.visible = false; m.frustumCulled = false; effects.add(m);
    return { mesh: m, speed: new Float32Array(26 * 3), life: 0, long: 1, drop: 9 };
  });
  let nextSpark = 0, nextTracer = 0;
  const burst = (at, colour, power = 3, long = 0.45, size = 0.09, drop = 9) => {
    const s = sparks[nextSpark]; nextSpark = (nextSpark + 1) % sparks.length;
    const p = s.mesh.geometry.attributes.position;
    for (let i = 0; i < p.count; i += 1) {
      p.setXYZ(i, at.x, at.y, at.z);
      const a = random.next() * 6.283, b = random.next() * 2 - 1, f = power * random.between(0.25, 1), side = Math.sqrt(1 - b * b);
      s.speed.set([Math.cos(a) * side * f, b * f + power * 0.3, Math.sin(a) * side * f], i * 3);
    }
    p.needsUpdate = true; s.life = s.long = long; s.drop = drop; s.mesh.visible = true; s.mesh.material.color.set(colour); s.mesh.material.size = size;
  };
  const shellShape = keep(new THREE.CylinderGeometry(0.006, 0.006, 0.022, 8)), shellSkin = keep(new THREE.MeshStandardMaterial({ color: '#d0a13c', metalness: 1, roughness: 0.25 }));
  const shells = Array.from({ length: 8 }, () => { const m = new THREE.Mesh(shellShape, shellSkin); m.visible = false; m.frustumCulled = false; camera.add(m); shooterInFront(m); return { mesh: m, speed: new THREE.Vector3(), life: 0 }; });
  const boltShape = keep(new THREE.SphereGeometry(0.11, 12, 8)), boltSkin = keep(new THREE.MeshBasicMaterial({ color: '#ffd0e0' })), haloSkin = keep(new THREE.SpriteMaterial({ map: soft, color: '#ff2e6e', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  const bolts = [];

  // One of each enemy is built; the rest are copies with their own materials, to flash when hit.
  const patterns = { stalker: shooterStalker(THREE), drone: shooterDrone(THREE) };
  const enemyList = [];
  const hide = keep(shooterHide(THREE));
  patterns.stalker.traverse((o) => {
    const m = o.isMesh && o.material;
    if (!m || m.userData.hide || m.emissiveIntensity > 1) return;
    Object.assign(m, { map: hide, bumpMap: hide, bumpScale: 2.2, roughness: Math.max(0.42, m.roughness) });
    if (m.clearcoat) Object.assign(m, { clearcoat: 0.45, clearcoatRoughness: 0.28, metalness: 0.3 });
    m.userData.hide = true; m.color.multiplyScalar(1.5); m.needsUpdate = true;
  });
  const spawn = (kind, x, z, stats) => {
    const body = patterns[kind].clone(true), own = new Map();
    body.traverse((o) => { if (!o.isMesh) return; if (!own.has(o.material)) own.set(o.material, o.material.clone()); o.material = own.get(o.material); });
    const skins = [...own.values()].map((m) => ({ m, colour: m.emissive?.clone(), power: m.emissiveIntensity }));
    const legs = [];
    body.traverse((o) => { if (o.name === 'leg') legs.push(o); });
    const size = 1;
    body.scale.setScalar(size);
    const enemy = {
      kind, body, skins, legs, size, x, z, y: height(x, z) + (kind === 'drone' ? 2.6 : 0), turn: Math.atan2(player.x - x, player.z - z), state: 'hunt', since: 0, cool: 1 + random.next(),
      memory: { x: player.x, z: player.z, age: 0 }, health: (kind === 'stalker' ? 60 : 45) * stats.health, pace: (kind === 'stalker' ? 3.1 : 2.6) * stats.speed, hurt: 0, flash: 0, walk: random.next() * 6, gone: 0, struck: false, roam: [x, z],
    };
    body.position.set(x, enemy.y, z); scene.add(body); enemyList.push(enemy);
    burst({ x, y: enemy.y + 0.8, z }, kind === 'stalker' ? '#ff7a2a' : '#ff4d8a', 3, 0.8, 0.16, 1);
    return enemy;
  };
  const remove = (enemy) => { scene.remove(enemy.body); enemy.skins.forEach((s) => s.m.dispose()); };

  const gun = shooterArm({});
  const player = { x: world?.spawn?.x ?? 0, z: world?.spawn?.z ?? 0, lift: 0, fall: 0, yaw: 0, pitch: 0, health: 100, speed: 0, since: 0 };
  const state = { mode: 'ready', wave: 0, score: 0, kills: 0, total: waves };
  let rest = 1.5, kick = 0, lit = 0, climb = 0, sway = [0, 0], bob = 0, aim = 0, hurtShown = 0, hitShown = 0, noteFor = 0, heard = 0, chirp = 3, wasLocked = false, seconds = 0;
  const note = (text, long = 2) => { screen.note(text); noteFor = long; };

  const restart = () => {
    enemyList.forEach(remove); enemyList.length = 0; bolts.forEach((b) => effects.remove(b.mesh, b.halo)); bolts.length = 0;
    Object.assign(gun, shooterArm({}));
    Object.assign(player, { x: world?.spawn?.x ?? 0, z: world?.spawn?.z ?? 0, lift: 0, fall: 0, yaw: 0, pitch: 0, health: 100, since: 0 });
    Object.assign(state, { mode: 'ready', wave: 0, score: 0, kills: 0 });
    rest = 1.2; screen.hide();
  };
  const play = () => {
    if (state.mode === 'won' || state.mode === 'lost') restart();
    state.mode = 'playing'; screen.hide(); sfx?.wake();
    if (input.by !== 'touch') input.lock();
    else wasLocked = false;
  };
  screen.button.addEventListener('click', play);
  const page = host.ownerDocument;
  const pause = () => { if (state.mode !== 'playing') return; state.mode = 'paused'; screen.show('PAUSED', help, 'RESUME'); };
  const locked = () => { if (page.pointerLockElement === host) wasLocked = true; else if (wasLocked) { wasLocked = false; pause(); } };
  const relock = () => { if (state.mode === 'playing' && input.by === 'keys' && !page.pointerLockElement) input.lock(); };
  page.addEventListener('pointerlockchange', locked); host.addEventListener('pointerdown', relock);

  const newWave = () => {
    state.wave += 1;
    const plan = shooterWave(state.wave);
    const kinds = [...Array(enemies === 'drones' ? 0 : plan.stalkers).fill('stalker'), ...Array(enemies === 'stalkers' ? 0 : enemies === 'drones' ? plan.stalkers : plan.drones).fill('drone')];
    kinds.forEach((kind, i) => {
      // Ahead first, then all round, a short run away.
      const a = player.yaw + Math.PI + (i === 0 ? 0.1 : random.between(-1, 1) * (i < 3 ? 0.7 : 3.14)), r = random.between(11, 19);
      const [x, z] = shooterSlide(obstacles, player.x + Math.sin(a) * r, player.z + Math.cos(a) * r, 0.9, limit);
      spawn(kind, x, z, plan);
    });
    note(`WAVE ${state.wave}`);
    noise({ wave: 'sawtooth', from: 110, to: 320, long: 0.9, low: 1400, noise: 0.15 });
  };

  const hurt = (damage) => {
    if (state.mode !== 'playing') return;
    player.health = Math.max(0, player.health - damage); player.since = 0; hurtShown = 1;
    noise({ noise: 0.7, wave: 'square', from: 150, to: 50, long: 0.25, low: 900 });
    if (player.health <= 0) {
      state.mode = 'lost'; noise('lose'); page.exitPointerLock?.(); wasLocked = false;
      screen.show('SIGNAL LOST', `You reached wave ${state.wave} with ${state.score} points.`, 'TRY AGAIN'); onLose?.(state);
    }
  };

  const wound = (enemy, damage, at, weak) => {
    enemy.health -= damage; enemy.flash = 1; enemy.hurt = 1; hitShown = 1;
    burst(at, weak ? '#fff2a0' : enemy.kind === 'stalker' ? '#ff8a2a' : '#9fe8ff', weak ? 4.5 : 3, 0.35, weak ? 0.11 : 0.08);
    noise({ noise: 0.8, wave: 'triangle', from: weak ? 1300 : 420, to: 90, long: 0.09, low: 3000 }, { loud: 0.7 });
    if (enemy.health <= 0 && enemy.state !== 'dead') {
      enemy.state = 'dead'; enemy.since = 0; state.kills += 1; state.score += (enemy.kind === 'stalker' ? 100 : 150) + (weak ? 50 : 0);
      burst({ x: enemy.x, y: enemy.y + (enemy.kind === 'stalker' ? 0.9 : 0), z: enemy.z }, enemy.kind === 'stalker' ? '#ff6a1f' : '#ff4d8a', 6, 0.9, 0.17, 6);
      noise(enemy.kind === 'drone' ? 'blast' : { wave: 'sawtooth', from: 520, to: 45, long: 0.6, noise: 0.5, low: 1600 }, { loud: 0.9 });
      onKill?.(enemy.kind, state);
    }
  };

  const from = new THREE.Vector3(), towards = new THREE.Vector3(), end = new THREE.Vector3(), muzzle = new THREE.Vector3();
  const shoot = () => {
    kick = Math.min(1.4, kick + 0.6); lit = 0.055; climb = Math.min(0.07, climb + 0.012); heard = 0.6;
    flash.rotation.z = random.next() * 6.28; flash.scale.setScalar(random.between(0.8, 1.25));
    noise({ noise: 1, wave: 'sawtooth', from: 620, to: 55, long: 0.14, low: 6500, lowTo: 500, loud: 0.95 }, { pitch: random.between(0.92, 1.08) });
    noise({ wave: 'sine', from: 1900, to: 240, long: 0.09, loud: 0.35 });
    camera.getWorldPosition(from); camera.getWorldDirection(towards);
    const spread = 0.004 + (1 - aim) * 0.012 + Math.min(1, player.speed / 5) * 0.012;
    towards.x += random.between(-spread, spread); towards.y += random.between(-spread, spread); towards.z += random.between(-spread, spread); towards.normalize();
    const o = [from.x, from.y, from.z], d = [towards.x, towards.y, towards.z];
    let reach = 70, struck = null, weak = false, wall = false;
    for (const thing of obstacles) { const t = shooterRayTrunk(o, d, thing, height); if (t < reach) { reach = t; wall = true; } }
    for (let t = 1; t < reach; t += 0.8) if (o[1] + d[1] * t < height(o[0] + d[0] * t, o[2] + d[2] * t)) { reach = t; wall = true; break; }
    for (const enemy of enemyList) {
      if (enemy.state === 'dead') continue;
      const s = enemy.size, fx = Math.sin(enemy.turn), fz = Math.cos(enemy.turn);
      const balls = enemy.kind === 'drone'
        ? [[[enemy.x + fx * 0.28, enemy.y, enemy.z + fz * 0.28], 0.13, true], [[enemy.x, enemy.y, enemy.z], 0.42, false]]
        : [[[enemy.x + fx * 0.78 * s, enemy.y + 0.95 * s, enemy.z + fz * 0.78 * s], 0.24 * s, true], [[enemy.x + fx * 0.22 * s, enemy.y + 0.9 * s, enemy.z + fz * 0.22 * s], 0.48 * s, false], [[enemy.x - fx * 0.36 * s, enemy.y + 0.82 * s, enemy.z - fz * 0.36 * s], 0.44 * s, false]];
      for (const [centre, radius, soft2] of balls) { const t = shooterRayBall(o, d, centre, radius); if (t < reach) { reach = t; struck = enemy; weak = soft2; wall = false; } }
    }
    end.copy(from).addScaledVector(towards, reach);
    tip.getWorldPosition(muzzle);
    const tr = tracers[nextTracer]; nextTracer = (nextTracer + 1) % tracers.length;
    tr.from.copy(muzzle); tr.way.copy(end).sub(muzzle); tr.long = tr.way.length(); tr.way.normalize(); tr.at = 0; tr.mesh.visible = true;
    const shell = shells.find((s) => !s.mesh.visible) || shells[0];
    shell.mesh.position.copy(view.position).add({ x: 0.05, y: 0.02, z: 0 }); shell.speed.set(random.between(0.5, 0.9), random.between(0.5, 0.9), random.between(-0.1, 0.2)); shell.life = 0.5; shell.mesh.visible = true;
    if (struck) wound(struck, weak ? 26 : 13, end, weak);
    else if (wall) { burst(end.addScaledVector(towards, -0.06), '#ffcf8a', 2.2, 0.3, 0.055); }
  };

  const ember = new THREE.Color(1, 0.35, 0.12);
  const think = (enemy, dt) => {
    if (enemy.state === 'dead') {
      enemy.since += dt;
      const floor = height(enemy.x, enemy.z);
      if (enemy.kind === 'drone') {
        if (enemy.y > floor + 0.25) { enemy.y -= dt * (1 + enemy.since * 7); enemy.body.rotation.x += dt * 5; enemy.body.rotation.z += dt * 7; if (enemy.y <= floor + 0.25) burst({ x: enemy.x, y: floor + 0.3, z: enemy.z }, '#ffb24a', 6, 0.7, 0.2); }
        else if (enemy.since > 2) enemy.y -= dt * 0.4;
      } else {
        const fall = Math.min(1, enemy.since * 2.6);
        enemy.body.rotation.z = fall * fall * 2.6; enemy.y = floor + Math.sin(fall * Math.PI) * 0.45 + fall * 0.85 - Math.max(0, enemy.since - 2.2) * 0.7;
        enemy.legs.forEach((leg, i) => { leg.children[0].rotation.z = fall * 0.7; leg.children[0].children.at(-1).rotation.z = -fall * (1.3 + Math.sin(i + enemy.since * 20) * Math.max(0, 0.3 - enemy.since * 0.2)); });
      }
      enemy.gone = enemy.since > 3.6 ? 1 : 0;
      enemy.body.position.set(enemy.x, enemy.y, enemy.z);
      return;
    }
    const dx = player.x - enemy.x, dz = player.z - enemy.z, far = Math.hypot(dx, dz);
    const ahead = (dx * Math.sin(enemy.turn) + dz * Math.cos(enemy.turn)) / (far || 1);
    const seen = far < 32 && (ahead > -0.2 || far < 7) && shooterSight(obstacles, enemy.x, enemy.z, player.x, player.z);
    const doing = shooterThink(enemy, { seen, heard: heard > 0 && far < 42, hurt: enemy.hurt > 0, far, x: player.x, z: player.z }, dt);
    enemy.hurt = 0;
    let face = enemy.turn, moving = 0;
    if (doing === 'hunt') {
      let goal = [enemy.memory.x, enemy.memory.z];
      if (enemy.kind === 'drone' && seen && far < 16) {
        // Keep its distance and circle.
        const way = enemy.cool > 1 ? 1 : -1, keepAt = far < 9 ? -1 : far > 13 ? 1 : 0;
        goal = [enemy.x - (dz / far) * way * 4 + (dx / far) * keepAt * 4, enemy.z + (dx / far) * way * 4 + (dz / far) * keepAt * 4];
      } else if (enemy.kind === 'stalker' && far > 4) {
        const flank = Math.sin(enemy.walk * 0.13 + enemy.size + enemyList.indexOf(enemy)) * Math.min(4, far * 0.3);
        goal = [enemy.memory.x - (dz / far) * flank, enemy.memory.z + (dx / far) * flank];
      }
      if (Math.hypot(goal[0] - enemy.x, goal[1] - enemy.z) > (enemy.kind === 'stalker' ? 1.6 : 0.5)) { face = shooterSteer(enemy, goal, enemyList, obstacles, enemy.pace, dt, limit); moving = 1; }
      else if (!seen) enemy.memory = { x: enemy.x + random.between(-8, 8), z: enemy.z + random.between(-8, 8), age: 4 };
      if (seen && far < 17) face = Math.atan2(dx, dz);
    } else if (doing === 'roam') {
      if (Math.hypot(enemy.roam[0] - enemy.x, enemy.roam[1] - enemy.z) < 1) enemy.roam = [enemy.x + random.between(-9, 9), enemy.z + random.between(-9, 9)];
      face = shooterSteer(enemy, enemy.roam, enemyList, obstacles, enemy.pace * 0.4, dt, limit); moving = 0.4;
    } else if (doing === 'strike') {
      face = Math.atan2(dx, dz);
      if (enemy.since < dt * 1.5) { enemy.struck = false; noise(enemy.kind === 'stalker' ? { wave: 'sawtooth', from: 190, to: 620, long: 0.35, noise: 0.35, low: 2200 } : { wave: 'sine', from: 300, to: 1600, long: 0.32 }, { far: far * 0.4 }); }
      if (enemy.kind === 'drone' && !enemy.struck && enemy.since > 0.3) {
        enemy.struck = true;
        const mesh = new THREE.Mesh(boltShape, boltSkin), halo = new THREE.Sprite(haloSkin); halo.scale.setScalar(1);
        mesh.position.set(enemy.x + Math.sin(enemy.turn) * 0.5, enemy.y, enemy.z + Math.cos(enemy.turn) * 0.5); halo.position.copy(mesh.position);
        const speed = new THREE.Vector3(player.x, height(player.x, player.z) + 1.35 + player.lift, player.z).sub(mesh.position).normalize().multiplyScalar(13);
        effects.add(mesh, halo); bolts.push({ mesh, halo, speed, life: 4 });
      }
      if (enemy.kind === 'stalker' && enemy.since > 0.35 && enemy.since < 0.6) {
        if (far > 1.3) { [enemy.x, enemy.z] = shooterSlide(obstacles, enemy.x + (dx / far) * dt * 6, enemy.z + (dz / far) * dt * 6, 0.5, limit); }
        if (!enemy.struck && far < 2.6 && player.lift < 1) { enemy.struck = true; hurt(14); }
      }
    }
    const room = enemy.kind === 'stalker' ? 1.75 : 1.2, apart = Math.hypot(enemy.x - player.x, enemy.z - player.z);
    if (apart < room && apart > 0.01) { enemy.x = player.x + ((enemy.x - player.x) / apart) * room; enemy.z = player.z + ((enemy.z - player.z) / apart) * room; }
    const turn = Math.atan2(Math.sin(face - enemy.turn), Math.cos(face - enemy.turn));
    enemy.turn += turn * Math.min(1, dt * 8);
    enemy.walk += dt * (moving * enemy.pace * 3.4 + 0.6);
    enemy.flash *= Math.exp(-dt * 14);
    for (const s of enemy.skins) if (s.colour) { s.m.emissive.copy(s.colour).lerp(ember, enemy.flash * 0.22); s.m.emissiveIntensity = s.power + enemy.flash * 0.25; }
    const floor = height(enemy.x, enemy.z);
    if (enemy.kind === 'drone') {
      enemy.y += (floor + 2.3 + Math.sin(seconds * 2 + enemy.walk * 0.2) * 0.35 - enemy.y) * Math.min(1, dt * 3);
      enemy.body.userData.ring = enemy.body.children[1];
      enemy.body.children[1].rotation.y += dt * (doing === 'strike' ? 12 : 3); enemy.body.children[1].rotation.z = Math.sin(seconds * 1.7 + enemy.walk) * 0.25;
      enemy.body.rotation.set(moving * 0.18, enemy.turn, -turn * 0.25, 'YXZ');
    } else {
      const wind = doing === 'strike' ? (enemy.since < 0.35 ? enemy.since / 0.35 : Math.max(0, 1 - (enemy.since - 0.35) * 3)) : 0;
      enemy.y = floor + Math.abs(Math.sin(enemy.walk)) * 0.05 * moving + Math.sin(seconds * 2.4 + enemy.size) * 0.015;
      enemy.body.rotation.set(-wind * 0.35, enemy.turn, 0, 'YXZ');
      enemy.legs.forEach((leg) => {
        const { side, row, turn: rest2 } = leg.userData, phase = enemy.walk + (row % 2 === (side > 0 ? 0 : 1) ? 0 : Math.PI), up = Math.max(0, Math.sin(phase)) * moving;
        leg.rotation.y = rest2 + Math.cos(phase) * 0.32 * moving * side;
        leg.children[0].rotation.z = up * 0.35 + (row === 0 ? wind * 0.9 : 0);
      });
    }
    enemy.body.position.set(enemy.x, enemy.y, enemy.z);
  };

  const forwards = new THREE.Vector3(0, 0, 1);
  const effectsStep = (dt) => {
    for (const t of tracers) {
      if (!t.mesh.visible) continue;
      t.at += dt * 120;
      const head = Math.min(t.long, t.at), tail = Math.max(0, t.at - 5);
      if (tail >= t.long) { t.mesh.visible = false; continue; }
      t.mesh.scale.set(1, 1, Math.max(0.05, head - tail)); t.mesh.position.copy(t.from).addScaledVector(t.way, (head + tail) / 2);
      t.mesh.quaternion.setFromUnitVectors(forwards, t.way);
    }
    for (const s of sparks) {
      if (!s.mesh.visible) continue;
      s.life -= dt;
      if (s.life <= 0) { s.mesh.visible = false; continue; }
      const p = s.mesh.geometry.attributes.position;
      for (let i = 0; i < p.count; i += 1) { s.speed[i * 3 + 1] -= s.drop * dt; p.setXYZ(i, p.getX(i) + s.speed[i * 3] * dt, p.getY(i) + s.speed[i * 3 + 1] * dt, p.getZ(i) + s.speed[i * 3 + 2] * dt); }
      p.needsUpdate = true; s.mesh.material.opacity = s.life / s.long;
    }
    for (const s of shells) {
      if (!s.mesh.visible) continue;
      s.life -= dt; s.speed.y -= 4 * dt; s.mesh.position.addScaledVector(s.speed, dt); s.mesh.rotation.x += dt * 14; s.mesh.rotation.z += dt * 9;
      if (s.life <= 0) s.mesh.visible = false;
    }
    for (let i = bolts.length - 1; i >= 0; i -= 1) {
      const b = bolts[i];
      b.life -= dt; b.mesh.position.addScaledVector(b.speed, dt); b.halo.position.copy(b.mesh.position);
      const p = b.mesh.position, hit = Math.hypot(p.x - player.x, p.z - player.z) < 0.55 && Math.abs(p.y - (height(player.x, player.z) + 1.1 + player.lift)) < 0.85;
      const wall = obstacles.some((o) => (p.x - o.x) ** 2 + (p.z - o.z) ** 2 < o.r * o.r && p.y < height(o.x, o.z) + (o.high ?? 30)) || p.y < height(p.x, p.z);
      if (hit) hurt(10);
      if (hit || wall || b.life <= 0) { burst(p, '#ff4d8a', 2.5, 0.4, 0.1); effects.remove(b.mesh, b.halo); bolts.splice(i, 1); }
    }
  };

  const update = (dt = 1 / 60) => {
    dt = Math.max(0, Math.min(0.05, dt));
    const read = input.read(), playing = state.mode === 'playing';
    if (playing) seconds += dt;
    if (playing) {
      const sense = 0.0022 * (1 - aim * 0.45) * (read.by === 'touch' ? 2.2 : 1);
      player.yaw -= read.look.x * sense; player.pitch = Math.max(-1.35, Math.min(1.35, player.pitch - read.look.y * sense));
      const aiming = read.held('aim') && gun.loading <= 0, running = read.held('run') && read.y > 0.3 && !aiming;
      const pace = aiming ? 2.4 : running ? 6.4 : 4.1, sin = Math.sin(player.yaw), cos = Math.cos(player.yaw);
      const vx = (read.x * cos - read.y * sin) * pace, vz = (-read.x * sin - read.y * cos) * pace;
      const [x, z] = shooterSlide(obstacles, player.x + vx * dt, player.z + vz * dt, 0.45, limit, player.lift);
      player.speed = Math.hypot(x - player.x, z - player.z) / (dt || 1); player.x = x; player.z = z;
      if (read.pressed('jump') && player.lift <= 0) { player.fall = 4.6; noise('jump', { loud: 0.3 }); }
      player.fall -= 13 * dt; player.lift = Math.max(0, player.lift + player.fall * dt);
      if (player.lift <= 0) { if (player.fall < -3) noise('land'); player.fall = 0; }
      aim += ((aiming ? 1 : 0) - aim) * Math.min(1, dt * 12);
      const before = Math.floor(bob / Math.PI);
      bob += dt * player.speed * (running ? 1.5 : 1.85);
      if (Math.floor(bob / Math.PI) !== before && player.lift <= 0) noise({ noise: 1, long: 0.08, low: 900, loud: 0.22 }, { pitch: random.between(0.8, 1.2) });
      if (read.pressed('reload') && shooterReload(gun)) noise({ noise: 0.5, wave: 'square', from: 700, to: 300, long: 0.08 });
      const loadingBefore = gun.loading;
      if (shooterPull(gun, dt, read.held('fire'))) shoot();
      if (gun.loading > 0 && loadingBefore === 0) noise({ noise: 0.5, wave: 'square', from: 700, to: 300, long: 0.08 });
      if (loadingBefore > 0 && gun.loading === 0) noise({ noise: 0.6, wave: 'square', from: 300, to: 900, long: 0.1 });
      player.since += dt;
      if (player.since > 4.5 && player.health > 0) player.health = Math.min(100, player.health + dt * 9);
      heard -= dt;
      chirp -= dt;
      if (chirp <= 0) { chirp = random.between(1.2, 5); const f = random.between(1900, 3600); noise({ wave: 'sine', from: f, to: f * random.between(0.7, 1.4), long: random.between(0.08, 0.3), loud: 0.1 }, { side: random.between(-1, 1) }); }

      enemyList.forEach((e) => think(e, dt));
      for (let i = enemyList.length - 1; i >= 0; i -= 1) if (enemyList[i].gone) { remove(enemyList[i]); enemyList.splice(i, 1); }
      if (!enemyList.some((e) => e.state !== 'dead')) {
        if (state.wave >= waves) {
          state.mode = 'won'; noise('win'); page.exitPointerLock?.(); wasLocked = false;
          screen.show('AREA SECURED', `All ${waves} waves cleared with ${state.score} points.`, 'PLAY AGAIN'); onWin?.(state);
        } else {
          rest -= dt;
          if (rest <= 0) { rest = 4; gun.spare = Math.min(gun.all, gun.spare + 90); newWave(); }
        }
      }
      effectsStep(dt);
    } else if (state.mode === 'ready') {
      player.yaw = Math.sin((bob += dt * 0.15)) * 0.12;
    }

    // The eye and what it holds.
    kick *= Math.exp(-dt * 13); climb *= Math.exp(-dt * 7); lit -= dt; hurtShown *= Math.exp(-dt * 3); hitShown *= Math.exp(-dt * 9);
    if (noteFor > 0) { noteFor -= dt; if (noteFor <= 0) screen.note(''); }
    const walk = Math.min(1, player.speed / 4) * (player.lift > 0 ? 0 : 1);
    camera.position.set(player.x, height(player.x, player.z) + 1.68 + player.lift + Math.abs(Math.sin(bob)) * 0.045 * walk, player.z);
    camera.rotation.set(player.pitch + climb, player.yaw, Math.sin(bob) * 0.004 * walk);
    const fov = wide - aim * 22;
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); }
    sway = sway.map((v, i) => v + (Math.max(-1, Math.min(1, (i ? read.look.y : -read.look.x) / 40)) - v) * Math.min(1, dt * 10));
    const load = gun.loading > 0 ? 1 - gun.loading / gun.long : 0, dip = Math.sin(Math.min(1, load * 1.15) * Math.PI) ** 0.6 || 0;
    const narrow = Math.min(1, camera.aspect / 1.3);
    view.position.set((0.15 * narrow) * (1 - aim) + Math.cos(bob) * 0.012 * walk * (1 - aim) + sway[0] * 0.012, -0.128 * (1 - aim) - 0.102 * aim - Math.abs(Math.sin(bob)) * 0.01 * walk + dip * 0.035 + sway[1] * 0.012 + Math.sin(seconds * 1.6) * 0.002, -0.43 + aim * 0.11 + kick * 0.05);
    view.rotation.set(kick * 0.07 + sway[1] * 0.04 + dip * 0.22, 0.05 * (1 - aim) + sway[0] * 0.06 + dip * 0.12, dip * 0.28);
    // The empty cell drops out, a full one is brought up by the left hand.
    const out = load > 0 ? Math.sin(Math.max(0, Math.min(1, (load - 0.12) / 0.66)) * Math.PI) : 0;
    mags.forEach((m, i) => m.position.set(magHome[i].x, magHome[i].y - out * 0.26, magHome[i].z + out * 0.03));
    left.position.set(out * 0.015, -out * 0.085, out * 0.19);
    // A tall screen gets a smaller weapon, so the view stays open.
    view.scale.setScalar(1 - (1 - narrow) * 0.4 * (1 - aim));
    flash.visible = lit > 0; muzzleLight.intensity = lit > 0 ? 14 : 0;

    screen.cross((1 - aim) * 4 + kick * 9 + walk * 5);
    screen.flash(Math.max(hurtShown, player.health < 30 ? 0.35 : 0), hitShown);
    screen.set('wave', `${Math.max(1, state.wave)}/${waves}`); screen.set('left', enemyList.filter((e) => e.state !== 'dead').length); screen.set('score', state.score);
    screen.set('hp', Math.ceil(player.health)); screen.set('hpbar', Math.round(player.health));
    screen.set('rounds', gun.rounds); screen.set('spare', `/ ${gun.spare}`); screen.set('ammobar', Math.round(gun.loading > 0 ? load * 100 : (gun.rounds / gun.size) * 100));
    screen.set('state', gun.loading > 0 ? 'Reloading' : gun.rounds === 0 && gun.spare === 0 ? 'Out of charge' : 'Pulse rifle');
    world?.move?.(playing || state.mode === 'ready' ? dt : 0, camera);
  };

  const render = () => { if (world?.render) world.render(camera, scene); else renderer.render(scene, camera); };

  const size = new THREE.Vector2();
  const fit = () => {
    const w = host.clientWidth || globalThis.innerWidth, h = host.clientHeight || globalThis.innerHeight;
    renderer.getSize(size);
    if (Math.abs(size.x - w) > 1 || Math.abs(size.y - h) > 1) { renderer.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }
  };
  let ratio = Math.min(globalThis.devicePixelRatio || 1, quality > 0 ? 1 : 0.75);
  renderer.setPixelRatio(ratio); renderer.setSize(host.clientWidth || globalThis.innerWidth, host.clientHeight || globalThis.innerHeight);
  camera.aspect = (host.clientWidth || globalThis.innerWidth) / (host.clientHeight || globalThis.innerHeight); camera.updateProjectionMatrix();

  let frame = 0, last = 0, spent = 0, many = 0;
  const tick = (now) => {
    frame = globalThis.requestAnimationFrame(tick);
    const dt = last ? (now - last) / 1000 : 1 / 60; last = now;
    fit(); update(dt); render();
    // A weak machine gets a smaller picture, never a slower game.
    spent += Math.min(0.25, dt); many += 1;
    if (many >= 60) { if (spent / many > 1 / 33 && ratio > 0.62) { ratio = Math.max(0.6, ratio * 0.82); renderer.setPixelRatio(ratio); } spent = 0; many = 0; }
  };
  if (loop) frame = globalThis.requestAnimationFrame(tick);
  update(0);

  return {
    update, render, restart: () => { restart(); play(); }, start: play, pause,
    fire: shoot, reload: () => shooterReload(gun),
    state, player, gun, enemies: enemyList, view, spawn: (kind = 'stalker', x = 0, z = -10) => spawn(kind, x, z, shooterWave(1)),
    dispose() {
      gone = true; globalThis.cancelAnimationFrame?.(frame); page.removeEventListener('pointerlockchange', locked); host.removeEventListener('pointerdown', relock);
      enemyList.forEach(remove); enemyList.length = 0; scene.remove(effects); camera.remove(view, muzzleLight, handLight, ...shells.map((s) => s.mesh));
      for (const made of [view, patterns.stalker, patterns.drone]) made.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
      owned.forEach((o) => o.dispose()); input.dispose(); screen.dispose(); sfx?.dispose();
    },
  };
}

export { firstPerson };
// For tests only: not part of what an app imports.
export { shooterSlide, shooterSight, shooterRayBall, shooterRayTrunk, shooterWave, shooterArm, shooterReload, shooterPull, shooterThink, shooterSteer };
