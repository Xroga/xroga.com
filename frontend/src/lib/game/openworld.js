/**
 * A third-person open-city game in one call: walk, run and jump through cityWorld's streets, take a car, drive among
 * traffic that keeps to lights, past people who get out of the way, and do missions (collect, deliver, chase) for money,
 * with a minimap, keyboard, mouse, touch and pad controls and sound. Xroga's own code and art; three.js and its loaders
 * are handed in.
 */
import { cityWorld } from './city.js';
import { carFleet } from './garage.js';
import { makeVehicle } from './cars.js';
import { dice, controls, sounds } from './play.js';
import { soundscape } from './sonic.js';
import { crashDamage } from './damage.js';
import { contactShadow } from './terrain.js';
import { sceneReflections } from './fidelity.js';
import { figureCrowd } from './figures.js';
import { realCrowd } from './crowd3d.js';
import { peopleTake } from './humans.js';

/* The same street measures as city.js. */
const URBAN_ROAD = 16, URBAN_LOT = 46, URBAN_CELL = URBAN_ROAD + URBAN_LOT, URBAN_LANE = 2.4, URBAN_PARK = 6.1;
const URBAN_CARS = ['muscle68', 'evsedan24', 'coupe72', 'suv90', 'hatch79', 'saloon68', 'sedan76', 'compact84', 'wagon79', 'roadster66'];
const URBAN_PAINTS = ['#b3121f', '#1d4e89', '#e9e9e4', '#14161b', '#e8a81c', '#1f8a7c', '#8d99ae', '#5a3f8a', '#7a1f2b', '#2f5d3a'];
const URBAN_NEON = ['#ff3d81', '#2ee6ff', '#ffb52e', '#7cff5b', '#b86bff', '#ff5b3d'];

const urbanClamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const urbanAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const urbanEase = (rate, dt) => 1 - Math.exp(-rate * dt);

/* ---------- Pure rules: no three.js below this line until openCity. ---------- */

/** Where the streets are: half the city's width and the middle of street i. */
function urbanGrid(blocks = 5) {
  const half = (blocks * URBAN_CELL + URBAN_ROAD) / 2;
  return { blocks, half, lane: (i) => -half + URBAN_ROAD / 2 + i * URBAN_CELL };
}

/** The lamp posts exactly where cityWorld stands them: [x, z, towardRoadX, towardRoadZ]. */
function urbanLampSpots(blocks = 5) {
  const { half, lane } = urbanGrid(blocks), posts = [];
  for (let i = 0; i <= blocks; i += 1) for (let j = 0; j < blocks; j += 1) for (let s = 8; s < URBAN_LOT; s += 17) for (const d of [-1, 1]) {
    const at = lane(i) + d * (URBAN_ROAD / 2 + 0.8), along = lane(j) + URBAN_ROAD / 2 + s;
    if (Math.abs(at) > half) continue;
    posts.push([at, along, -d, 0], [along, at, 0, -d]);
  }
  return posts;
}

/** Solid things on the pavements and at the kerbs: lamp posts, trees, and the street furniture cityWorld sets out. */
function urbanStreetSolids(blocks = 5) {
  const posts = urbanLampSpots(blocks), out = [], box = (x, z, rx, rz = rx) => out.push({ x0: x - rx, z0: z - rz, x1: x + rx, z1: z + rz });
  for (const [x, z] of posts) box(x, z, 0.16);
  const { half, lane } = urbanGrid(blocks);
  for (let i = 0; i <= blocks; i += 1) for (let j = 0; j < blocks; j += 1) for (let s = 8; s < URBAN_LOT; s += 17) for (const d of [-1, 1]) {
    const at = lane(i) + d * (URBAN_ROAD / 2 + 2.4), along = lane(j) + URBAN_ROAD / 2 + s + 8;
    if (Math.abs(at) <= half) { box(at, along, 0.28); box(along, at, 0.28); }
  }
  ['fire_hydrant', 'painted_wooden_bench', 'metal_trash_can', 'covered_car'].forEach((name, kind) => {
    for (const [x, z, dx, dz] of posts.filter((_, i) => (i * 7 + kind * 11) % 37 === 0).slice(0, name === 'covered_car' ? 8 : 26)) {
      if (name === 'covered_car') box(x + dx * 1.9 + dz * 5, z + dz * 1.9 + dx * 5, dx ? 1.1 : 2.4, dx ? 2.4 : 1.1);
      else { const back = name === 'painted_wooden_bench' ? 1.9 : 0.2; box(x - dx * back + dz * (2 + kind), z - dz * back + dx * (2 + kind), name === 'painted_wooden_bench' ? 0.6 : 0.3); }
    }
  });
  return out;
}

/** A circle pushed out of boxes and kept inside the city: { x, z, hit, nx, nz } with the way it was pushed. */
function urbanPush(x, z, r, boxes, half = Infinity) {
  let hit = false, nx = 0, nz = 0;
  for (let pass = 0; pass < 2; pass += 1) for (const b of boxes) {
    if (x <= b.x0 - r || x >= b.x1 + r || z <= b.z0 - r || z >= b.z1 + r) continue;
    const cx = urbanClamp(x, b.x0, b.x1), cz = urbanClamp(z, b.z0, b.z1), dx = x - cx, dz = z - cz, d = Math.hypot(dx, dz);
    if (d >= r) continue;
    let ux, uz, deep;
    if (d > 1e-6) { ux = dx / d; uz = dz / d; deep = r - d; } else {
      // The middle is inside the box: leave by the nearest face.
      const ways = [[x - b.x0, -1, 0], [b.x1 - x, 1, 0], [z - b.z0, 0, -1], [b.z1 - z, 0, 1]].sort((a, c) => a[0] - c[0])[0];
      ux = ways[1]; uz = ways[2]; deep = ways[0] + r;
    }
    x += ux * deep; z += uz * deep; nx = ux; nz = uz; hit = true;
  }
  const edge = half - r;
  if (x > edge) { x = edge; hit = true; nx = -1; nz = 0; }
  if (x < -edge) { x = -edge; hit = true; nx = 1; nz = 0; }
  if (z > edge) { z = edge; hit = true; nz = -1; nx = 0; }
  if (z < -edge) { z = -edge; hit = true; nz = 1; nx = 0; }
  return { x, z, hit, nx, nz };
}

/** How far along from -> to (0..1) a camera can sit before a building is in the way. */
function urbanReach(from, to, boxes, keep = 0.35) {
  const dx = to.x - from.x, dz = to.z - from.z;
  let best = 1;
  for (const b of boxes) {
    let near = 0, far = 1, out = false;
    for (const [p, d, lo, hi] of [[from.x, dx, b.x0 - keep, b.x1 + keep], [from.z, dz, b.z0 - keep, b.z1 + keep]]) {
      if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) out = true; continue; }
      const a = (lo - p) / d, c = (hi - p) / d;
      near = Math.max(near, Math.min(a, c)); far = Math.min(far, Math.max(a, c));
    }
    if (!out && near <= far && near < best) best = Math.max(0, near);
  }
  return best;
}

/**
 * One step of a walking body. body { x, y, z, vx, vy, vz, turn, grounded }, input { x, y, run, jump }, yaw the way the
 * camera looks (0 is +z). Returns the body.
 */
function urbanWalk(body, input, yaw, dt, boxes = [], half = Infinity) {
  const mx = Math.sin(yaw) * input.y - Math.cos(yaw) * input.x, mz = Math.cos(yaw) * input.y + Math.sin(yaw) * input.x;
  const push = Math.min(1, Math.hypot(mx, mz)), top = input.run ? 5.6 : 2.1, k = urbanEase(body.grounded ? 10 : 2, dt), l = Math.hypot(mx, mz) || 1;
  body.vx += ((mx / l) * push * top - body.vx) * k; body.vz += ((mz / l) * push * top - body.vz) * k;
  if (input.jump && body.grounded) { body.vy = 4.6; body.grounded = false; }
  const at = urbanPush(body.x + body.vx * dt, body.z + body.vz * dt, 0.34, boxes, half);
  body.x = at.x; body.z = at.z;
  if (at.hit) { const into = body.vx * at.nx + body.vz * at.nz; if (into < 0) { body.vx -= at.nx * into; body.vz -= at.nz * into; } }
  body.vy -= 13 * dt; body.y += body.vy * dt;
  const floor = urbanFloor(body.x, body.z, half);
  if (body.y <= floor) { body.y = floor; body.vy = 0; body.grounded = true; } else if (body.y > floor + 0.3) body.grounded = false;
  if (push > 0.05) body.turn += urbanAngle(Math.atan2(mx, mz) - body.turn) * urbanEase(12, dt);
  return body;
}

/** Height of the ground: 0.22 on the pavements and lots, 0 on the roads. */
function urbanFloor(x, z, half) {
  if (!Number.isFinite(half)) return 0;
  const off = (v) => (((v + half - URBAN_ROAD) % URBAN_CELL) + URBAN_CELL) % URBAN_CELL;
  return Math.abs(x) < half - URBAN_ROAD && Math.abs(z) < half - URBAN_ROAD && off(x) < URBAN_LOT && off(z) < URBAN_LOT ? 0.22 : 0;
}

/**
 * One step of a driven car. car { x, z, heading, speed, steer, slide }, input { throttle, steer, brake }. Steering and
 * grip soften with speed; braking while turning lets the tail slide. Collisions are the caller's.
 */
function urbanDrive(car, input, dt, top = 38) {
  const { throttle = 0, steer = 0, brake = false } = input;
  car.speed += (throttle > 0 ? throttle * (car.speed < 0 ? 24 : 13 * (1 - car.speed / (top * 1.08))) : throttle * (car.speed > 0.5 ? 24 : 7)) * dt;
  car.speed -= car.speed * (brake ? 2.4 : throttle ? 0.06 : 0.5) * dt;
  car.speed = urbanClamp(car.speed, -10, top);
  if (!throttle && Math.abs(car.speed) < 0.15) car.speed = 0;
  car.steer += (-steer * 0.56 / (1 + Math.abs(car.speed) / 16) - car.steer) * urbanEase(8, dt);
  const turn = urbanClamp((car.speed / 2.8) * Math.tan(car.steer) * (brake ? 1.5 : 1), -2.2, 2.2);
  car.heading += turn * dt;
  car.slide += (-turn * (brake ? 0.3 : 0.04) - car.slide) * urbanEase(4, dt);
  car.x += Math.sin(car.heading + car.slide) * car.speed * dt; car.z += Math.cos(car.heading + car.slide) * car.speed * dt;
  return car;
}

/** Which way has green at crossing (i, j): { axis: 'x' | 'z', colour: 'green' | 'yellow' }. */
function urbanSignal(seconds, i = 0, j = 0) {
  const at = (((seconds + i * 7 + j * 11) % 20) + 20) % 20;
  return { axis: at < 10 ? 'x' : 'z', colour: at % 10 < 8 ? 'green' : 'yellow' };
}

/* One leg of a route: from just past crossing a, along the street to crossing b, and round into the next street. */
function urbanLeg(grid, from, to, next) {
  const { lane } = grid, dir = [to[0] - from[0], to[1] - from[1]], out = [next[0] - to[0], next[1] - to[1]];
  const at = (node, d, along) => [lane(node[0]) + d[0] * along - d[1] * URBAN_LANE, lane(node[1]) + d[1] * along + d[0] * URBAN_LANE];
  const a = at(from, dir, 8), b = at(to, dir, -8), c = at(to, out, 8), back = dir[0] === -out[0] && dir[1] === -out[1];
  const bend = back ? [lane(to[0]) + dir[0] * 4, lane(to[1]) + dir[1] * 4] : dir[0] === out[0] && dir[1] === out[1] ? [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2]
    : [lane(to[0]) - (dir[1] + out[1]) * URBAN_LANE, lane(to[1]) + (dir[0] + out[0]) * URBAN_LANE];
  const points = [a, b];
  for (let k = 1; k <= 8; k += 1) { const t = k / 8, u = 1 - t; points.push([u * u * b[0] + 2 * u * t * bend[0] + t * t * c[0], u * u * b[1] + 2 * u * t * bend[1] + t * t * c[1]]); }
  const lengths = [0];
  for (let k = 1; k < points.length; k += 1) lengths.push(lengths[k - 1] + Math.hypot(points[k][0] - points[k - 1][0], points[k][1] - points[k - 1][1]));
  return { points, lengths, long: lengths[lengths.length - 1], stop: lengths[1] };
}

/* The crossing after `to`: straight or a turn, never off the map; `away` picks the one farthest from a place. */
function urbanNext(grid, from, to, random, away) {
  const n = grid.blocks, dir = [to[0] - from[0], to[1] - from[1]];
  let ways = [dir, [dir[1], -dir[0]], [-dir[1], dir[0]]].map((d) => [to[0] + d[0], to[1] + d[1]]).filter(([i, j]) => i >= 0 && j >= 0 && i <= n && j <= n);
  if (!ways.length) ways = [from];
  if (away) return ways.sort((a, b) => Math.hypot(grid.lane(b[0]) - away.x, grid.lane(b[1]) - away.z) - Math.hypot(grid.lane(a[0]) - away.x, grid.lane(a[1]) - away.z))[0];
  if (ways.length === 3 && random() < 0.5) return ways[0];
  return ways[Math.floor(random() * ways.length)];
}

/** A car in traffic, somewhere along a street. */
function urbanRoute(grid, random, { from, to, along = random() * 40, speed = 7 + random() * 5 } = {}) {
  const n = grid.blocks;
  if (!from) {
    from = [Math.floor(random() * (n + 1)), Math.floor(random() * (n + 1))];
    const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([x, z]) => [from[0] + x, from[1] + z]).filter(([i, j]) => i >= 0 && j >= 0 && i <= n && j <= n);
    to = near[Math.floor(random() * near.length)];
  }
  const next = urbanNext(grid, from, to, random);
  const car = { from, to, next, leg: urbanLeg(grid, from, to, next), d: along, speed, going: speed * 0.6, x: 0, z: 0, heading: 0, waited: 0, ghost: 0 };
  urbanPlace(car);
  return car;
}

function urbanPlace(car) {
  const { points, lengths } = car.leg;
  let k = 1;
  while (k < lengths.length - 1 && lengths[k] < car.d) k += 1;
  const t = urbanClamp((car.d - lengths[k - 1]) / (lengths[k] - lengths[k - 1] || 1), 0, 1), a = points[k - 1], b = points[k];
  car.x = a[0] + (b[0] - a[0]) * t; car.z = a[1] + (b[1] - a[1]) * t;
  car.heading = Math.atan2(b[0] - a[0], b[1] - a[1]);
}

/**
 * Moves one traffic car: it waits at red, keeps off what is ahead ([{ x, z, car? }]) and turns at crossings.
 * flee: a place to run from, ignoring lights. Returns what stopped it, if anything.
 */
function urbanTraffic(grid, car, dt, seconds, ahead = [], random = Math.random, flee = null) {
  const fx = Math.sin(car.heading), fz = Math.cos(car.heading), reach = 6 + car.going * 0.8;
  let want = car.speed, blocker = null;
  car.ghost = Math.max(0, car.ghost - dt);
  for (const o of ahead) {
    if (o.car === car || (o.car && car.ghost)) continue;
    const dx = o.x - car.x, dz = o.z - car.z, f = dx * fx + dz * fz;
    if (f > 0.5 && f < reach && Math.abs(dx * fz - dz * fx) < 2.1) { if (flee) want *= 0.75; else { want = f < 6 ? 0 : Math.min(want, (f - 6) * 1.5); blocker = o; } }
  }
  if (!flee) {
    const light = urbanSignal(seconds, car.to[0], car.to[1]), axis = car.to[0] !== car.from[0] ? 'x' : 'z', left = car.leg.stop - 1.5 - car.d;
    if (left > -0.6 && left < 14 && (light.axis !== axis || (light.colour === 'yellow' && left > 5))) want = Math.min(want, Math.max(0, left * 1.3));
  }
  car.going += (want - car.going) * urbanEase(want < car.going ? 6 : 1.4, dt);
  car.waited = blocker && car.going < 0.6 ? car.waited + dt : 0;
  // Two cars stuck nose to side in a crossing would wait for ever.
  if (car.waited > 7 && blocker?.car) { car.ghost = 3; car.waited = 0; }
  car.d += car.going * dt;
  if (car.d >= car.leg.long) {
    car.d -= car.leg.long;
    const from = car.to, to = car.next, next = urbanNext(grid, from, to, random, flee);
    car.from = from; car.to = to; car.next = next; car.leg = urbanLeg(grid, from, to, next);
  }
  urbanPlace(car);
  return blocker;
}

/** A person on the pavement: a loop round a block, or running clear of a danger and then walking back. */
function urbanStroller(grid, random, bx = Math.floor(random() * grid.blocks), bz = Math.floor(random() * grid.blocks)) {
  const inset = random() < 0.6 ? 1.45 : 3.25, edge = URBAN_LOT - inset * 2;
  const w = { x0: grid.lane(bx) + URBAN_ROAD / 2 + inset, z0: grid.lane(bz) + URBAN_ROAD / 2 + inset, inset, edge, at: random() * edge * 4, pace: (0.9 + random() * 0.8) * (random() < 0.5 ? -1 : 1), x: 0, y: 0.22, z: 0, turn: 0, speed: 0, scared: 0, vx: 0, vz: 0, tall: 0.92 + random() * 0.16, phase: random() * 6 };
  Object.assign(w, urbanLoop(w));
  return w;
}

function urbanLoop(w) {
  const e = w.edge, at = ((w.at % (e * 4)) + e * 4) % (e * 4), side = Math.floor(at / e) % 4, s = at - side * e;
  return { x: w.x0 + [s, e, e - s, 0][side], z: w.z0 + [0, s, e, e - s][side], turn: [Math.PI / 2, 0, -Math.PI / 2, Math.PI][side] + (w.pace < 0 ? Math.PI : 0) };
}

/** threats: [{ x, z, vx, vz, loud? }] for cars and horns. */
function urbanStroll(w, dt, threats = [], boxes = [], half = Infinity) {
  for (const t of threats) {
    const dx = w.x - t.x, dz = w.z - t.z, far = Math.hypot(dx, dz), v = Math.hypot(t.vx, t.vz);
    const coming = v > 3.5 && far < 4 + v * 0.75 && dx * t.vx + dz * t.vz > 0 && Math.abs(dx * t.vz - dz * t.vx) / v < 2.8;
    if (!coming && !(t.loud && far < 16) && far > 1.6) continue;
    let ux, uz;
    if (coming) { const side = dx * t.vz - dz * t.vx >= 0 ? 1 : -1; ux = (t.vz / v) * side; uz = (-t.vx / v) * side; } else { ux = dx / (far || 1); uz = dz / (far || 1); }
    const run = coming ? 5.2 : far > 1.6 ? 4 : 1.6;
    w.vx = ux * run; w.vz = uz * run; w.scared = Math.max(w.scared, coming || t.loud ? 1.4 : 0.4);
  }
  if (w.scared > 0) {
    w.scared -= dt;
    w.x += w.vx * dt; w.z += w.vz * dt; w.turn = Math.atan2(w.vx, w.vz); w.speed = Math.hypot(w.vx, w.vz);
  } else {
    const home = urbanLoop(w), dx = home.x - w.x, dz = home.z - w.z, far = Math.hypot(dx, dz);
    if (far > 0.25) { const step = Math.min(far, 2 * dt); w.x += (dx / far) * step; w.z += (dz / far) * step; w.turn = Math.atan2(dx, dz); w.speed = 1.8; }
    else { w.at += w.pace * dt; const to = urbanLoop(w); w.x = to.x; w.z = to.z; w.turn = to.turn; w.speed = Math.abs(w.pace); }
  }
  if (w.speed > 1.9) { const at = urbanPush(w.x, w.z, 0.3, boxes, half); w.x = at.x; w.z = at.z; }
  w.y = urbanFloor(w.x, w.z, half);
  return w;
}

/** A place on a pavement (or road: true) some way from here. */
function urbanSpot(grid, random, from, near = 30, far = 110, road = false) {
  let best = null, off = Infinity;
  for (let i = 0; i < 60; i += 1) {
    const street = grid.lane(Math.floor(random() * (grid.blocks + 1))), along = grid.lane(Math.floor(random() * grid.blocks)) + 14 + random() * 34;
    const side = (random() < 0.5 ? -1 : 1) * (road ? URBAN_LANE : 9.5), at = urbanClamp(street + side, -grid.half + 3, grid.half - 3);
    const p = random() < 0.5 ? { x: at, z: along } : { x: along, z: at };
    const d = Math.hypot(p.x - from.x, p.z - from.z), miss = d < near ? near - d : d > far ? d - far : 0;
    if (miss < off) { best = p; off = miss; }
    if (!miss) break;
  }
  return best;
}

/** A job: { kind, title, goals, reward, time }. kind is collect, deliver or chase. */
function urbanMission(ask, grid, random, from, round = 0) {
  const spec = typeof ask === 'string' ? { type: ask } : ask || {}, kind = ['collect', 'deliver', 'chase'].includes(spec.type) ? spec.type : 'collect';
  const m = { kind, stage: 0, left: 0, done: false, failed: false, meter: 0, lost: 0, goals: [], reward: spec.reward ?? { collect: 500, deliver: 800, chase: 1200 }[kind] * (1 + round * 0.25), title: spec.title || { collect: 'Loose ends', deliver: 'Hot delivery', chase: 'Road runner' }[kind], time: spec.time ?? { collect: 150, deliver: 100, chase: 120 }[kind] };
  if (kind === 'collect') { let last = from; for (let i = 0; i < (spec.count ?? 5); i += 1) { last = urbanSpot(grid, random, last, 16, 50); m.goals.push({ ...last, taken: false }); } }
  if (kind === 'deliver') { const a = urbanSpot(grid, random, from, 25, 60); m.goals.push(a, urbanSpot(grid, random, a, 110, 220, true)); }
  m.left = m.time;
  return m;
}

/**
 * Moves a job on. now: { x, z, driving, target?: { x, z }, rammed: 0..1 }. Returns 'part', 'done', 'failed' or null.
 */
function urbanMissionStep(m, dt, now) {
  if (m.done || m.failed) return null;
  if (!(m.kind === 'deliver' && m.stage === 0)) m.left -= dt;
  if (m.left <= 0) { m.failed = true; return 'failed'; }
  const near = (p, r) => Math.hypot(p.x - now.x, p.z - now.z) < r;
  if (m.kind === 'collect') {
    let got = null;
    for (const g of m.goals) if (!g.taken && near(g, now.driving ? 3.6 : 1.5)) { g.taken = true; got = 'part'; }
    if (got && m.goals.every((g) => g.taken)) { m.done = true; return 'done'; }
    return got;
  }
  if (m.kind === 'deliver') {
    if (!near(m.goals[m.stage], m.stage ? 5 : 2.2)) return null;
    if (m.stage === 0) { m.stage = 1; return 'part'; }
    m.done = true; return 'done';
  }
  if (!now.target) return null;
  const far = Math.hypot(now.target.x - now.x, now.target.z - now.z);
  m.meter = urbanClamp(m.meter + (now.rammed || 0) + (far < 11 ? dt / 6 : far < 18 ? 0 : -dt / 30), 0, 1);
  m.lost = far > 170 ? m.lost + dt : 0;
  if (m.meter >= 1) { m.done = true; return 'done'; }
  if (m.lost > 12) { m.failed = true; return 'failed'; }
  return null;
}

/* ---------- Pictures and props ---------- */

function urbanCanvas(wide, high, paint) {
  const c = globalThis.document.createElement('canvas'); c.width = wide; c.height = high;
  paint(c.getContext('2d'), wide, high);
  return c;
}
function urbanPicture(THREE, wide, high, paint) {
  const t = new THREE.CanvasTexture(urbanCanvas(wide, high, paint));
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
function urbanGlow(THREE, inner = 0.18) {
  return urbanPicture(THREE, 64, 64, (g) => {
    const fade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    fade.addColorStop(0, 'rgba(255,255,255,1)'); fade.addColorStop(inner, 'rgba(255,255,255,.55)'); fade.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = fade; g.fillRect(0, 0, 64, 64);
  });
}

/* Original posters for invented firms. */
const URBAN_ADS = [
  ['ZEPHYR', 'cold brew soda', '#ff5a3c', '#3b0a45', 'bottle'], ['SKYLINE', 'fly further', '#1fb6ff', '#06173d', 'sun'], ['NOVA-9', 'phones that see', '#b86bff', '#120a2e', 'rings'],
  ['KOI HOUSE', 'ramen till late', '#ffb52e', '#4a1206', 'bowl'], ['VELOCE', 'the city is yours', '#e8ecf2', '#10141c', 'stripes'], ['GREENLINE', 'ride the loop', '#7cff9b', '#04261c', 'rings'],
];
function urbanPoster(THREE, i) {
  const [name, line, ink, back, art] = URBAN_ADS[i % URBAN_ADS.length];
  return urbanPicture(THREE, 512, 288, (g, w, h) => {
    const fade = g.createLinearGradient(0, 0, w, h); fade.addColorStop(0, back); fade.addColorStop(1, '#05060a'); g.fillStyle = fade; g.fillRect(0, 0, w, h);
    g.fillStyle = ink; g.strokeStyle = ink;
    if (art === 'sun') { g.beginPath(); g.arc(390, 190, 92, Math.PI, 0); g.fill(); for (let k = 0; k < 5; k += 1) g.fillRect(270 + k * 8, 200 + k * 14, 240 - k * 16, 5); }
    if (art === 'bottle') { g.beginPath(); g.roundRect(360, 90, 70, 170, 22); g.fill(); g.fillRect(380, 40, 30, 60); g.fillStyle = 'rgba(255,255,255,.75)'; g.fillRect(360, 140, 70, 50); g.fillStyle = ink; }
    if (art === 'rings') { g.lineWidth = 12; for (let k = 1; k < 5; k += 1) { g.globalAlpha = 1 - k * 0.18; g.beginPath(); g.arc(395, 144, k * 28, 0, Math.PI * 2); g.stroke(); } g.globalAlpha = 1; }
    if (art === 'bowl') { g.beginPath(); g.arc(390, 165, 90, 0, Math.PI); g.fill(); g.lineWidth = 8; for (const x of [355, 390, 425]) { g.beginPath(); g.moveTo(x, 140); g.bezierCurveTo(x - 25, 110, x + 25, 90, x, 55); g.stroke(); } }
    if (art === 'stripes') for (let k = 0; k < 6; k += 1) { g.globalAlpha = 1 - k * 0.14; g.save(); g.translate(300 + k * 36, 0); g.transform(1, 0, -0.45, 1, 0, 0); g.fillRect(60, 0, 18, h); g.restore(); g.globalAlpha = 1; }
    g.fillStyle = ink; g.font = `italic 900 ${name.length > 7 ? 54 : 68}px system-ui, sans-serif`; g.textBaseline = 'alphabetic'; g.fillText(name, 28, 150);
    g.fillStyle = '#fff'; g.font = '500 28px system-ui, sans-serif'; g.fillText(line, 30, 196); g.fillStyle = ink; g.fillRect(30, 214, 90, 6);
  });
}

/** Street life cityWorld does not draw: signals, shelters, kiosks, machines, bollards, billboards, blade signs, lamp halos, steam. */
function urbanProps(THREE, grid, { random, lit, solid, low }) {
  const group = new THREE.Group(), blocked = [], { blocks, half, lane } = grid, thing = new THREE.Object3D(), tint = new THREE.Color();
  const skin = (color, more = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.4, ...more });
  const bright = (map, power) => new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: power, roughness: 0.35 });
  const many = (geometry, material, list, place, shadow = false) => {
    const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, list.length));
    mesh.count = list.length;
    list.forEach((item, i) => { thing.position.set(0, 0, 0); thing.rotation.set(0, 0, 0); thing.scale.set(1, 1, 1); place(thing, item, i, mesh); thing.updateMatrix(); mesh.setMatrixAt(i, thing.matrix); });
    mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.frustumCulled = false; group.add(mesh);
    return mesh;
  };
  const steel = skin('#2a2e35', { metalness: 0.75, roughness: 0.4 });

  /* Traffic lights on two corners of every crossing for each way. */
  const heads = [];
  for (let i = 0; i <= blocks; i += 1) for (let j = 0; j <= blocks; j += 1) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const pi = i - dx, pj = j - dz;
    if (pi < 0 || pj < 0 || pi > blocks || pj > blocks) continue;
    // Stands before the crossing on the driver's right.
    const x = lane(i) - dx * 8.7 - dz * 8.7, z = lane(j) - dz * 8.7 + dx * 8.7;
    if (Math.abs(x) > half - 0.2 || Math.abs(z) > half - 0.2) continue;
    heads.push({ i, j, x, z, dx, dz, axis: dx ? 'x' : 'z' });
    blocked.push({ x0: x - 0.14, z0: z - 0.14, x1: x + 0.14, z1: z + 0.14 });
  }
  const turnOf = (h) => Math.atan2(-h.dx, -h.dz);
  many(new THREE.CylinderGeometry(0.08, 0.11, 5.2, 8), steel, heads, (t, h) => t.position.set(h.x, 2.6, h.z), true);
  many(new THREE.BoxGeometry(3.4, 0.1, 0.1), steel, heads, (t, h) => { t.position.set(h.x + h.dz * 1.7, 5.15, h.z - h.dx * 1.7); t.rotation.y = turnOf(h); });
  const over = (h) => [h.x + h.dz * 3.3, h.z - h.dx * 3.3];
  many(new THREE.BoxGeometry(0.42, 1.15, 0.3), skin('#14161a'), heads, (t, h) => { const [x, z] = over(h); t.position.set(x, 4.75, z); t.rotation.y = turnOf(h); }, true);
  const lamps = [0, 1, 2].map((k) => many(new THREE.CircleGeometry(0.13, 12), new THREE.MeshBasicMaterial({ toneMapped: false }), heads, (t, h) => { const [x, z] = over(h); t.position.set(x - h.dx * 0.16, 5.1 - k * 0.35, z - h.dz * 0.16); t.rotation.y = turnOf(h); }));
  const shades = [['#ff2a22', '#2a0807'], ['#ffc21c', '#2a2007'], ['#22ff7a', '#062a16']];
  let shown = '';
  const signals = (seconds) => {
    const key = String(Math.floor(seconds * 2));
    if (key === shown) return;
    shown = key;
    heads.forEach((h, n) => {
      const s = urbanSignal(seconds, h.i, h.j), on = s.axis !== h.axis ? 0 : s.colour === 'yellow' ? 1 : 2;
      for (let k = 0; k < 3; k += 1) lamps[k].setColorAt(n, tint.set(shades[k][on === k ? 0 : 1]));
    });
    for (const l of lamps) if (l.instanceColor) l.instanceColor.needsUpdate = true;
  };
  signals(0);

  /* Along the kerbs: bus shelters, newsstands, vending machines, post boxes, planters and bollards. */
  const shelters = [], kiosks = [], venders = [], mail = [], planters = [], bollards = [], holes = [];
  for (let bx = 0; bx < blocks; bx += 1) for (let bz = 0; bz < blocks; bz += 1) {
    const x0 = lane(bx) + 8, z0 = lane(bz) + 8;
    // Four kerbs of the block: a point `s` along, `inset` in from the kerb, facing the road.
    const kerb = [(s, i) => ({ x: x0 + s, z: z0 + i, turn: Math.PI, wide: true }), (s, i) => ({ x: x0 + 46 - i, z: z0 + s, turn: Math.PI / 2 }), (s, i) => ({ x: x0 + s, z: z0 + 46 - i, turn: 0, wide: true }), (s, i) => ({ x: x0 + i, z: z0 + s, turn: -Math.PI / 2 })];
    kerb.forEach((side) => {
      const roll = random(), s = random() < 0.5 ? 12.5 : 29.5;
      const put = (list, inset, w, d, at = s) => { const p = side(at, inset); list.push(p);
        // Sellers face the people on the pavement; a shelter faces the road.
        if (list === kiosks || list === venders) p.turn += Math.PI; blocked.push({ x0: p.x - (p.wide ? w : d) / 2, z0: p.z - (p.wide ? d : w) / 2, x1: p.x + (p.wide ? w : d) / 2, z1: p.z + (p.wide ? d : w) / 2 }); };
      if (roll < 0.22) put(shelters, 0.75, 3.4, 0.35);
      else if (roll < 0.34) put(kiosks, 0.95, 1.8, 1.2);
      else if (roll < 0.55) put(venders, 0.75, 1.05, 0.7);
      else if (roll < 0.68) put(mail, 0.7, 0.6, 0.5);
      for (const at of [20.5, 37]) if (random() < 0.45) put(planters, 0.8, 1.3, 0.55, at);
      for (const at of [1.2, 2.7, 43.3, 44.8]) { const p = side(at, 0.35); bollards.push(p); blocked.push({ x0: p.x - 0.1, z0: p.z - 0.1, x1: p.x + 0.1, z1: p.z + 0.1 }); }
    });
    if (random() < 0.5) holes.push([lane(bx) + (random() - 0.5) * 6, z0 + random() * 40]);
  }
  /* A part of a prop, given in the prop's own space (front is +z). */
  const part = (list, geometry, material, x, y, z, shadow = true) => many(geometry, material, list, (t, p) => { t.position.set(p.x + Math.cos(p.turn) * x + Math.sin(p.turn) * z, 0.22 + y, p.z - Math.sin(p.turn) * x + Math.cos(p.turn) * z); t.rotation.y = p.turn; }, shadow);
  const glass = new THREE.MeshStandardMaterial({ color: '#8fb6c8', transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.6, depthWrite: false });
  part(shelters, new THREE.BoxGeometry(3.6, 0.12, 1.5), steel, 0, 2.55, 0.35);
  for (const x of [-1.7, 1.7]) part(shelters, new THREE.BoxGeometry(0.09, 2.5, 0.09), steel, x, 1.25, -0.25);
  part(shelters, new THREE.BoxGeometry(2.1, 1.9, 0.04), glass, -0.65, 1.35, -0.28, false);
  part(shelters, new THREE.BoxGeometry(2.4, 0.08, 0.4), skin('#6a4a30', { metalness: 0 }), -0.4, 0.5, -0.05);
  const half1 = shelters.filter((_, i) => i % 2 === 0), half2 = shelters.filter((_, i) => i % 2 === 1);
  [half1, half2].forEach((list, k) => part(list, new THREE.BoxGeometry(1.05, 1.75, 0.12), bright(urbanPoster(THREE, k * 3), 0.25 + lit * 0.8), 1.1, 1.35, -0.24, false));
  const stripes = urbanPicture(THREE, 128, 32, (g, w, h) => { for (let i = 0; i < 8; i += 1) { g.fillStyle = i % 2 ? '#f1ead9' : '#b3262c'; g.fillRect(i * 16, 0, 16, h); } });
  part(kiosks, new THREE.BoxGeometry(1.8, 2.2, 1.1), skin('#1f4a46', { metalness: 0.2 }), 0, 1.1, 0);
  part(kiosks, new THREE.BoxGeometry(2.2, 0.16, 1.7), new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.8 }), 0, 2.32, 0.2);
  const rack = urbanPicture(THREE, 256, 160, (g, w, h) => { g.fillStyle = '#1a140f'; g.fillRect(0, 0, w, h); for (let y = 8; y < h - 30; y += 50) for (let x = 6; x < w - 30; x += 36) { g.fillStyle = `hsl(${(x * 7 + y * 3) % 360} 55% 55%)`; g.fillRect(x, y, 30, 40); g.fillStyle = 'rgba(255,255,255,.8)'; g.fillRect(x + 3, y + 4, 24, 6); } });
  part(kiosks, new THREE.BoxGeometry(1.45, 0.95, 0.06), bright(rack, 0.15 + lit * 0.7), 0, 1.35, 0.57, false);
  const front = urbanPicture(THREE, 128, 256, (g, w, h) => { g.fillStyle = '#c8202c'; g.fillRect(0, 0, w, h); g.fillStyle = '#e9f6ff'; g.fillRect(10, 14, 80, 180); for (let r = 0; r < 5; r += 1) for (let c = 0; c < 4; c += 1) { g.fillStyle = `hsl(${r * 70 + c * 25} 70% 48%)`; g.fillRect(15 + c * 19, 22 + r * 34, 12, 24); g.fillStyle = '#555'; g.fillRect(12, 48 + r * 34, 76, 3); } g.fillStyle = '#111'; g.fillRect(98, 40, 22, 70); g.fillRect(20, 206, 66, 30); g.fillStyle = '#fff'; g.font = 'bold 18px system-ui'; g.fillText('FIZZ', 12, 254); });
  part(venders, new THREE.BoxGeometry(1.0, 1.95, 0.66), skin('#a81c28', { metalness: 0.3 }), 0, 0.98, 0);
  part(venders, new THREE.PlaneGeometry(0.94, 1.88), bright(front, 0.3 + lit * 0.75), 0, 0.98, 0.335, false);
  part(mail, new THREE.CylinderGeometry(0.28, 0.28, 0.95, 14), skin('#1d4fa8'), 0, 0.55, 0);
  part(mail, new THREE.SphereGeometry(0.285, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), skin('#1d4fa8'), 0, 1.02, 0);
  part(planters, new THREE.BoxGeometry(1.3, 0.5, 0.55), skin('#7d776d', { metalness: 0, roughness: 0.9 }), 0, 0.25, 0);
  const bush = new THREE.IcosahedronGeometry(0.28, 2), at = bush.attributes.position;
  for (let i = 0; i < at.count; i += 1) { const k = 1 + Math.sin(at.getX(i) * 41 + at.getY(i) * 23) * Math.cos(at.getZ(i) * 37) * 0.3; at.setXYZ(i, at.getX(i) * k, at.getY(i) * k, at.getZ(i) * k); }
  bush.computeVertexNormals();
  for (const x of [-0.38, 0, 0.38]) part(planters, bush, new THREE.MeshStandardMaterial({ color: x ? '#35622f' : '#447539', roughness: 0.95, flatShading: true }), x, 0.66, 0);
  part(bollards, new THREE.CylinderGeometry(0.07, 0.09, 0.85, 8), steel, 0, 0.42, 0, false);
  part(bollards, new THREE.CylinderGeometry(0.076, 0.076, 0.08, 8), new THREE.MeshStandardMaterial({ color: '#f4d35e', emissive: '#f4a81e', emissiveIntensity: lit * 0.8 }), 0, 0.74, 0, false);
  many(new THREE.CircleGeometry(0.42, 18).rotateX(-Math.PI / 2), skin('#1b1c1f', { metalness: 0.85, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -5 }), holes, (t, [x, z]) => t.position.set(x, 0.035, z));

  /* Billboards on the building walls that look onto a street, and tall signs standing out from corners. */
  const boards = [[], [], [], [], [], []], blades = [[], [], [], []];
  for (const b of solid) {
    const faces = [{ x: (b.x0 + b.x1) / 2, z: b.z0 - 0.45, turn: Math.PI, long: b.x1 - b.x0, ex: b.x0 }, { x: (b.x0 + b.x1) / 2, z: b.z1 + 0.45, turn: 0, long: b.x1 - b.x0, ex: b.x1 }, { x: b.x0 - 0.45, z: (b.z0 + b.z1) / 2, turn: -Math.PI / 2, long: b.z1 - b.z0, ez: b.z1 }, { x: b.x1 + 0.45, z: (b.z0 + b.z1) / 2, turn: Math.PI / 2, long: b.z1 - b.z0, ez: b.z0 }];
    // Only the faces on a street: those 4 metres in from a kerb.
    const street = faces.filter((f) => { const v = Math.abs(f.turn) === Math.PI / 2 ? f.x : f.z, off = (((v + half - 16) % 62) + 62) % 62; return off < 5 || off > 41; });
    for (const f of street) {
      if (f.long > 8 && random() < 0.28) boards[Math.floor(random() * 6)].push({ ...f, y: 7.6, w: Math.min(7.5, f.long - 2) });
      if (random() < 0.3) blades[Math.floor(random() * 4)].push({ x: f.ex ?? f.x, z: f.ez ?? f.z, turn: f.turn, y: 8.6 });
    }
  }
  boards.forEach((list, k) => {
    many(new THREE.PlaneGeometry(1, 0.5625), bright(urbanPoster(THREE, k), 0.12 + lit * 0.85), list, (t, b) => { t.position.set(b.x + Math.sin(b.turn) * 0.1, b.y, b.z + Math.cos(b.turn) * 0.1); t.rotation.y = b.turn; t.scale.set(b.w, b.w, 1); });
    many(new THREE.BoxGeometry(1.04, 0.6, 0.08), steel, list, (t, b) => { t.position.set(b.x, b.y, b.z); t.rotation.y = b.turn; t.scale.set(b.w, b.w, 1); });
  });
  blades.forEach((list, k) => {
    const word = ['HOTEL', 'DINER', 'KARAOKE', 'PLAZA'][k], colour = URBAN_NEON[k];
    const map = urbanPicture(THREE, 96, 480, (g, w, h) => { g.fillStyle = '#0c0b12'; g.fillRect(0, 0, w, h); g.strokeStyle = colour; g.lineWidth = 6; g.strokeRect(6, 6, w - 12, h - 12); g.fillStyle = '#fff'; g.shadowColor = colour; g.shadowBlur = 16; g.font = '800 52px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; [...word].forEach((c, i) => { const y = h / 2 + (i - (word.length - 1) / 2) * Math.min(62, 440 / word.length); g.fillText(c, w / 2, y); g.fillText(c, w / 2, y); }); });
    const face = bright(map, 0.3 + lit * 1.6), edge = steel;
    many(new THREE.BoxGeometry(0.14, 4.6, 0.92), [face, face, edge, edge, edge, edge], list, (t, b) => { t.position.set(b.x + Math.sin(b.turn) * 0.65, b.y, b.z + Math.cos(b.turn) * 0.65); t.rotation.y = b.turn; });
  });

  /* At night each lamp has a halo and a faint shaft of light under it. */
  const posts = urbanLampSpots(blocks), heads2 = posts.map(([x, z, dx, dz]) => [x + dx * 1.6, 6.18, z + dz * 1.6]);
  let halos = null, shafts = null;
  if (lit) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(heads2.flat(), 3));
    halos = new THREE.Points(g, new THREE.PointsMaterial({ map: urbanGlow(THREE), color: '#ffc983', size: 2.6, transparent: true, opacity: 0.55 * lit, blending: THREE.AdditiveBlending, depthWrite: false }));
    halos.frustumCulled = false; group.add(halos);
    const fade = urbanPicture(THREE, 8, 128, (c, w, h) => { const f = c.createLinearGradient(0, 0, 0, h); f.addColorStop(0, '#fff'); f.addColorStop(1, '#000'); c.fillStyle = f; c.fillRect(0, 0, w, h); });
    if (!low) shafts = many(new THREE.CylinderGeometry(0.25, 2.6, 6, 16, 1, true), new THREE.MeshBasicMaterial({ map: fade, color: '#ffb866', transparent: true, opacity: 0.055 * lit, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }), heads2, (t, [x, y, z]) => t.position.set(x, y - 3, z));
  }
  /* A block with no buildings is a park: by night it would be a black hole, so it has garden lamps. */
  const gardens = [];
  for (let bx = 0; bx < blocks; bx += 1) for (let bz = 0; bz < blocks; bz += 1) {
    const x0 = lane(bx) + 8, z0 = lane(bz) + 8;
    if (solid.some((b) => b.x0 >= x0 && b.x1 <= x0 + 46 && b.z0 >= z0 && b.z1 <= z0 + 46)) continue;
    for (const gx of [8, 23, 38]) for (const gz of [8, 23, 38]) { gardens.push({ x: x0 + gx, z: z0 + gz }); blocked.push({ x0: x0 + gx - 0.1, z0: z0 + gz - 0.1, x1: x0 + gx + 0.1, z1: z0 + gz + 0.1 }); }
  }
  if (gardens.length) {
    many(new THREE.CylinderGeometry(0.06, 0.09, 2.4, 8), steel, gardens, (t, p) => t.position.set(p.x, 1.4, p.z));
    many(new THREE.SphereGeometry(0.2, 12, 8), new THREE.MeshStandardMaterial({ color: '#fff2d2', emissive: '#ffd590', emissiveIntensity: 0.2 + lit * 2.4 }), gardens, (t, p) => t.position.set(p.x, 2.7, p.z));
    if (lit) many(new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: urbanGlow(THREE, 0.3), color: '#e8b46a', transparent: true, opacity: 0.3 * lit, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }), gardens, (t, p) => t.position.set(p.x, 0.28, p.z));
  }
  const puffs = [], steamAt = holes.filter((_, i) => i % 2 === 0);
  for (const [x, z] of steamAt) for (let k = 0; k < 7; k += 1) puffs.push({ x, z, age: k / 7 });
  const steamShape = new THREE.BufferGeometry(); steamShape.setAttribute('position', new THREE.BufferAttribute(new Float32Array(puffs.length * 3), 3));
  const steam = new THREE.Points(steamShape, new THREE.PointsMaterial({ map: urbanGlow(THREE, 0.45), color: lit ? '#8f8aa8' : '#d8dce2', size: 1.7, transparent: true, opacity: 0.13, depthWrite: false }));
  steam.frustumCulled = false; group.add(steam);
  return {
    group, blocked, lampHeads: heads2, shafts,
    update(dt, seconds) {
      signals(seconds);
      const p = steamShape.attributes.position;
      puffs.forEach((s, i) => { s.age = (s.age + dt * 0.35) % 1; p.setXYZ(i, s.x + Math.sin(s.age * 9 + i) * s.age * 0.5, 0.1 + s.age * 2.6, s.z + Math.cos(s.age * 7 + i) * s.age * 0.5); });
      p.needsUpdate = true;
    },
  };
}

/* ---------- Screen ---------- */

function urbanHud(parent, grid, solid) {
  const doc = parent.ownerDocument, root = doc.createElement('div');
  root.dataset.ui = 'city';
  root.style.cssText = 'position:absolute;inset:0;pointer-events:none;overflow:hidden;font:600 14px/1.35 system-ui,sans-serif;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.8);user-select:none;z-index:2';
  const card = 'position:absolute;background:linear-gradient(135deg,rgba(14,17,28,.82),rgba(14,17,28,.55));border:1px solid rgba(255,255,255,.14);border-radius:12px;backdrop-filter:blur(6px)';
  root.innerHTML = `<div data-k="job" style="${card};left:14px;top:14px;width:min(290px,48vw);padding:10px 14px;border-left:3px solid #ffc857"><div data-k="title" style="font-size:11px;letter-spacing:2px;color:#ffc857"></div><div data-k="goal" style="margin-top:2px"></div><div data-k="bar" style="height:5px;margin-top:7px;border-radius:3px;background:rgba(255,255,255,.18);display:none"><i style="display:block;height:100%;width:0;border-radius:3px;background:#ff5a6e"></i></div><div data-k="time" style="margin-top:5px;font-variant-numeric:tabular-nums;color:#cfd6ea;font-size:13px"></div></div>
<div data-k="money" style="position:absolute;right:18px;top:12px;font-weight:800;font-size:clamp(20px,3.4vw,30px);color:#7df0a0;font-variant-numeric:tabular-nums"></div>
<canvas data-k="map" width="300" height="300" style="position:absolute;right:14px;top:54px;width:clamp(104px,17vw,168px);aspect-ratio:1;border-radius:50%;border:2px solid rgba(255,255,255,.5);box-shadow:0 6px 24px rgba(0,0,0,.45)"></canvas>
<div data-k="toast" style="position:absolute;left:0;right:0;top:20%;text-align:center;font-weight:900;font-size:clamp(22px,4.6vw,44px);letter-spacing:2px;opacity:0;transition:opacity .35s"></div>
<div data-k="prompt" style="${card};left:50%;bottom:17%;transform:translateX(-50%);padding:7px 14px;white-space:nowrap;display:none"></div>
<div data-k="speed" style="${card};left:50%;bottom:16px;transform:translateX(-50%);padding:6px 18px;text-align:center;display:none"><b style="font-size:30px;font-variant-numeric:tabular-nums">0</b> <span style="font-size:11px;color:#aab4d0">km/h</span><div style="height:4px;width:120px;margin:3px auto 0;background:rgba(255,255,255,.18);border-radius:2px"><i style="display:block;height:100%;width:0;background:linear-gradient(90deg,#6fe3ff,#ff5a6e);border-radius:2px"></i></div></div>
<div data-k="help" style="position:absolute;left:14px;bottom:14px;max-width:44%;font-size:12px;color:#dfe5f5;opacity:.95;transition:opacity 1s">WASD move &middot; Shift run &middot; Space jump / handbrake &middot; F car &middot; H horn &middot; drag to look</div>
<div data-k="load" style="position:absolute;right:14px;bottom:4px;font-size:10px;font-weight:500;color:#aab4d0"></div>`;
  if (doc.defaultView.getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
  parent.append(root);
  const find = (k) => root.querySelector(`[data-k="${k}"]`), map = find('map'), g = map.getContext('2d'), scale = 1.9;
  const side = Math.ceil(grid.half * 2 * scale), base = urbanCanvas(side, side, (b) => {
    const to = (v) => (v + grid.half) * scale;
    b.fillStyle = '#3a4054'; b.fillRect(0, 0, side, side);
    for (let i = 0; i < grid.blocks; i += 1) for (let j = 0; j < grid.blocks; j += 1) { b.fillStyle = '#7b8194'; b.fillRect(to(grid.lane(i) + 8), to(grid.lane(j) + 8), 46 * scale, 46 * scale); b.fillStyle = '#20283c'; b.fillRect(to(grid.lane(i) + 11), to(grid.lane(j) + 11), 40 * scale, 40 * scale); }
    b.fillStyle = '#4a5372'; for (const s of solid) b.fillRect(to(s.x0), to(s.z0), (s.x1 - s.x0) * scale, (s.z1 - s.z0) * scale);
  });
  let toastLeft = 0, prompt = '';
  const set = (k, text) => { const el = find(k); if (el.textContent !== text) el.textContent = text; };
  return {
    root, set,
    toast(text, colour = '#fff', long = 2.6) { const el = find('toast'); el.textContent = text; el.style.color = colour; el.style.opacity = '1'; toastLeft = long; },
    prompt(text) { if (text === prompt) return; prompt = text; const el = find('prompt'); el.textContent = text; el.style.display = text ? 'block' : 'none'; },
    meter(value) { const el = find('bar'); el.style.display = value === null ? 'none' : 'block'; el.firstChild.style.width = `${(value || 0) * 100}%`; },
    speed(v, top) { const el = find('speed'); el.style.display = v === null ? 'none' : 'block'; if (v === null) return; el.querySelector('b').textContent = String(Math.round(Math.abs(v) * 3.6)); el.querySelector('i').style.width = `${Math.min(100, (Math.abs(v) / top) * 100)}%`; },
    tick(dt, seconds, touch) { if (touch) find('help').style.display = 'none'; if (toastLeft > 0 && (toastLeft -= dt) <= 0) find('toast').style.opacity = '0'; if (seconds > 14) find('help').style.opacity = '0'; },
    /* The map turns with the camera: ahead is up. */
    map(me, yaw, heading, blips) {
      const c = 150, zoom = 1.25;
      g.clearRect(0, 0, 300, 300); g.save(); g.beginPath(); g.arc(c, c, 150, 0, Math.PI * 2); g.clip(); g.fillStyle = '#1b2233'; g.fillRect(0, 0, 300, 300);
      g.translate(c, c); g.rotate(yaw + Math.PI); g.scale(zoom, zoom);
      g.drawImage(base, -(me.x + grid.half) * scale, -(me.z + grid.half) * scale);
      for (const b of blips) {
        let x = (b.x - me.x) * scale, y = (b.z - me.z) * scale;
        const far = Math.hypot(x, y), edge = 132 / zoom;
        if (b.keep && far > edge) { x *= edge / far; y *= edge / far; }
        g.fillStyle = b.colour; g.beginPath(); g.arc(x, y, b.r || 7, 0, Math.PI * 2); g.fill();
        if (b.keep) { g.lineWidth = 2.5; g.strokeStyle = '#fff'; g.stroke(); }
      }
      g.restore(); g.save(); g.translate(c, c); g.rotate(yaw - heading); g.fillStyle = '#fff'; g.strokeStyle = '#10131c'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(0, -15); g.lineTo(10, 11); g.lineTo(0, 5); g.lineTo(-10, 11); g.closePath(); g.stroke(); g.fill(); g.restore();
    },
    dispose() { root.remove(); },
  };
}

/*
 * A garage car has some 80 to 95 meshes, each a draw. Here all that never moves on its own is joined by material, and each
 * wheel the same way, so one car is about 20 draws. Doors stay apart when they have to open. cache shares the shapes.
 */
function urbanBake(THREE, car, cache, key, doors) {
  car.updateMatrixWorld(true);
  const rolling = new Set(car.userData.wheels || []), swinging = new Set();
  if (doors) for (const d of car.userData.spec?.doors || []) { const node = d.node && car.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(d.node)); if (node) swinging.add(node); }
  const groups = new Map();
  car.traverse((o) => {
    if (!o.isMesh || Array.isArray(o.material)) return;
    let home = car;
    for (let p = o; p && p !== car; p = p.parent) { if (swinging.has(p)) return; if (rolling.has(p)) { home = p; break; } }
    let shown = true;
    for (let p = o; p && p !== car; p = p.parent) if (!p.visible) shown = false;
    if (!shown) return;
    // On the light cars every plain part wears one shared skin with its colour on the points.
    const m = o.material, plain = !doors && !m.map && !m.transparent && !/paint|light|glass|lens/.test(m.name) && !o.geometry.attributes.color;
    let skin = m;
    if (plain) { if (!cache.has('trim')) cache.set('trim', new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.55 })); skin = cache.get('trim'); }
    if (!groups.has(home)) groups.set(home, new Map());
    const by = groups.get(home);
    if (!by.has(skin)) by.set(skin, []);
    by.get(skin).push(o);
  });
  let n = 0;
  const v = new THREE.Vector3(), turn = new THREE.Matrix3();
  for (const [home, by] of groups) {
    const back = home.matrixWorld.clone().invert();
    for (const [material, meshes] of by) {
      const name = `${key}:${n += 1}`;
      let shape = cache.get(name);
      if (!shape) {
        const position = [], normal = [], uv = [], colour = [];
        const trim = material === cache.get('trim'), tinted = trim || meshes.every((m) => m.geometry.attributes.color);
        for (const mesh of meshes) {
          const g = mesh.geometry, at = g.attributes.position, way = g.attributes.normal, map = g.attributes.uv, paint = g.attributes.color, index = g.index;
          const into = back.clone().multiply(mesh.matrixWorld);
          turn.getNormalMatrix(into);
          const many = index ? index.count : at.count;
          for (let k = 0; k < many; k += 1) {
            const i = index ? index.getX(k) : k;
            v.fromBufferAttribute(at, i).applyMatrix4(into); position.push(v.x, v.y, v.z);
            if (way) v.fromBufferAttribute(way, i).applyMatrix3(turn).normalize(); else v.set(0, 1, 0);
            normal.push(v.x, v.y, v.z);
            uv.push(map ? map.getX(i) : 0, map ? map.getY(i) : 0);
            if (trim) colour.push(mesh.material.color.r, mesh.material.color.g, mesh.material.color.b); else if (tinted) colour.push(paint.getX(i), paint.getY(i), paint.getZ(i));
          }
        }
        shape = new THREE.BufferGeometry();
        shape.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); shape.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)); shape.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        if (tinted) shape.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
        cache.set(name, shape);
      }
      const joined = new THREE.Mesh(shape, material);
      joined.castShadow = doors && !material.transparent;
      home.add(joined);
      for (const mesh of meshes) mesh.visible = false;
    }
  }
  const gone = [];
  car.traverse((o) => { if (o.isMesh && !o.visible) gone.push(o); });
  // Meshes that carry others (a door handle on a door) stay as empty places.
  for (const mesh of gone) if (!mesh.children.length) mesh.removeFromParent();
  return car;
}

/* Turns a bone about an axis given in the world, keeping the rest of its pose. */
function urbanBend(THREE, bone, axis, angle) {
  if (!bone) return;
  bone.parent.updateWorldMatrix(true, false);
  const parent = bone.parent.getWorldQuaternion(new THREE.Quaternion()), turn = new THREE.Quaternion().setFromAxisAngle(axis, angle);
  bone.quaternion.premultiply(parent.clone().invert().multiply(turn).multiply(parent));
}

/**
 * const game = openCity(THREE, { renderer, scene, camera, GLTFLoader, FBXLoader, TGALoader, clone, seed: 3, hour: 21,
 * rain: true, missions: ['collect', 'deliver', 'chase'] }); game.start();
 * The hero and the people on the pavement are real (GLTFLoader serves them). hero and who pick Rocketbox names; cars picks
 * garage ids; blocks sizes the city; quality 0 is for weak machines; onEvent(name, data) reports what happens.
 * Without start(), call game.update(seconds) and game.render() each picture. Also: game.state, game.money, game.dispose().
 */
function openCity(THREE, { renderer, scene, camera, GLTFLoader, FBXLoader, TGALoader, clone, seed = 1, hour = 21, rain = false, missions = ['collect', 'deliver', 'chase'], blocks = 5, quality = 1, cars = URBAN_CARS.slice(0, 6), hero = 'Male_Adult_08', who = ['Female_Adult_01', 'Business_Male_01', 'Female_Adult_05', 'Male_Adult_01', 'Female_Adult_02', 'Male_Adult_03'], money = 0, sound = true, onEvent } = {}) {
  const low = quality < 1, random = dice(seed * 101 + 7).next, grid = urbanGrid(blocks), { half, lane } = grid;
  // The hosted people need no loader handed in; FBXLoader and TGALoader only serve names that are not hosted.
  const loaders = globalThis.document && globalThis.createImageBitmap ? { FBXLoader, TGALoader, GLTFLoader, clone } : null;
  const city = cityWorld(THREE, { renderer, scene, camera, seed, blocks, hour, rain, traffic: 0, people: 0, models: GLTFLoader, sound: false, quality: low ? 2 : 'auto' });
  const owned = new THREE.Group(); scene.add(owned);
  // Darker than the street alone would be, so lamps, windows and headlights carry the night.
  if (city.night) { city.lens.set({ exposure: 1.08, contrast: 1.12, glow: 0.45 }); scene.environmentIntensity = 0.75; }
  const night = city.night, lit = night ? 1 : hour < 8 || hour >= 17 ? 0.55 : 0;
  const props = urbanProps(THREE, grid, { random: dice(seed * 13 + 2).next, lit, solid: city.solid, low });
  owned.add(props.group);
  const solid = [...city.solid, ...urbanStreetSolids(blocks), ...props.blocked];
  const nearSolids = (x, z, r = 12) => solid.filter((b) => x > b.x0 - r && x < b.x1 + r && z > b.z0 - r && z < b.z1 + r);
  const parent = renderer.domElement.parentElement || globalThis.document.body;
  const hud = urbanHud(parent, grid, city.solid);
  const input = controls(parent, { actions: { jump: { keys: ['Space'], pad: 0, touch: 'JUMP' }, use: { keys: ['KeyF', 'KeyE'], pad: 3, touch: 'CAR' }, run: { keys: ['ShiftLeft', 'ShiftRight'], pad: [10, 5], touch: 'RUN' }, horn: { keys: ['KeyH'], pad: 2, touch: 'HORN' } } });
  const sfx = sound ? sounds({ volume: 0.55 }) : null;
  const air = sound ? soundscape({ engine: null, volume: 0.6 }) : null, motor = sound ? soundscape({ engine: 'car', volume: 0.55 }) : null;
  motor?.mute(true);
  const honk = (loud = 1, pitch = 1) => { for (const f of [392, 494]) sfx?.play({ wave: 'square', from: f * pitch, to: f * pitch, long: 0.4, loud: 0.35 * loud, low: 2600 }); };
  const emit = (name, data) => onEvent?.(name, data);
  const missing = [];

  /* Night lighting that cityWorld leaves out: real light from the nearest lamps, and headlights. */
  const lamps = lit && !low ? Array.from({ length: 4 }, () => { const l = new THREE.PointLight('#ffc27a', 0, 17, 1.8); owned.add(l); return l; }) : [];
  const beam = lit ? new THREE.SpotLight('#fff0d0', 0, 48, 0.52, 0.6, 1.2) : null;
  if (beam) owned.add(beam, beam.target);
  const fill = new THREE.PointLight('#bcd0ff', night ? 5 : 0, 7, 2); owned.add(fill);
  let lampAt = null;
  const lamping = (x, z) => {
    // A machine that had to give up the wet mirror gives up these too: every light is paid for at every point drawn.
    if (city.quality >= 2 && lamps.length) lamps.splice(0).forEach((l) => l.removeFromParent());
    if (!lamps.length || (lampAt && Math.hypot(x - lampAt[0], z - lampAt[1]) < 5)) return;
    lampAt = [x, z];
    const close = [...props.lampHeads].sort((a, b) => (a[0] - x) ** 2 + (a[2] - z) ** 2 - ((b[0] - x) ** 2 + (b[2] - z) ** 2));
    lamps.forEach((l, i) => { l.position.set(close[i][0], 5.6, close[i][2]); l.intensity = 30 * lit; });
  };

  /* Cars: plain ones at once, the finished ones when they arrive. */
  let fleet = null, farFleet = null, gone = false, shine = null, shineAt = null;
  const all = [];
  const baked = new Map();
  /* near: the full car with doors that open, for the player's and the one close by; the rest wear the light one. */
  const dressCar = (c, near = false) => {
    const from = near ? fleet : farFleet;
    if (!from || c.real === from || (c.damaged && c.real)) return;
    c.looks = c.looks || new Map();
    let body = c.looks.get(from);
    if (!body) {
      body = urbanBake(THREE, from.make(c.colour, c.id), baked, `${c.id}:${near}`, near);
      body.userData.headlights?.(lit > 0);
      body.traverse((o) => { if (o.material) { o.material.envMapIntensity = night ? 2 : 1.1; if (shine) o.material.envMap = shine.texture; } });
      c.looks.set(from, body);
    }
    c.group.remove(c.body); c.group.add(body); c.body = body; c.real = from;
  };
  let detailWait = 0, furniture = null;
  /* The scanned street pieces are tens of thousands of triangles each and city.js draws them all: only near ones show. */
  const findFurniture = () => {
    const found = new Set();
    scene.traverse((o) => {
      if (!o.isMesh || !/^(fire_hydrant|painted_wooden_bench|metal_trash_can|covered_car)/.test(o.material?.name || '')) return;
      let top = o;
      while (top.parent?.parent && top.parent.parent !== scene) top = top.parent;
      found.add(top);
    });
    furniture = [...found];
  };
  const detail = (dt) => {
    detailWait -= dt;
    if (detailWait > 0) return;
    detailWait = 0.25;
    const me = here(), gap = (c) => Math.hypot(c.x - me.x, c.z - me.z);
    for (const f of furniture || []) f.visible = Math.hypot(f.position.x - me.x, f.position.z - me.z) < 45;
    const close = car || [...parked].sort((a, b) => gap(a) - gap(b)).find((c) => gap(c) < 14);
    for (const c of all) {
      if (c === close) dressCar(c, true); else if (c.real !== farFleet) dressCar(c);
      c.group.visible = c === car || gap(c) < 170;
    }
  };
  const makeACar = (i, traffic) => {
    const colour = URBAN_PAINTS[(i * 3 + (traffic ? 1 : 0)) % URBAN_PAINTS.length], id = cars[i % cars.length];
    const group = new THREE.Group(), body = makeVehicle(THREE, { colour, kind: ['sedan', 'hatch', 'suv', 'sport'][i % 4] });
    group.add(body, contactShadow(THREE)); owned.add(group);
    const c = { group, body, colour, id, traffic, real: null, looks: null, damaged: false, x: 0, z: 0, heading: 0, speed: 0, steer: 0, slide: 0, door: 0, doorWant: 0, hurt: null };
    all.push(c);
    return c;
  };
  const setCar = (c) => { c.group.position.set(c.x, 0, c.z); c.group.rotation.y = c.heading; };
  const carRoll = (c, metres, steer) => c.body.userData.roll?.(metres, steer, 0);

  const start = { x: lane(Math.floor(blocks / 2)) + 9.9, z: lane(Math.floor(blocks / 2)) + 31 };
  /* Parked cars along the kerbs, the first one right beside the start. */
  const parked = [];
  const clearOfCars = (x, z, gap = 8) => all.every((c) => Math.hypot(c.x - x, c.z - z) > gap) && urbanPush(x, z, 1.4, solid).hit === false;
  for (let tries = 0; tries < 400 && parked.length < (low ? 4 : 8); tries += 1) {
    let x, z, heading;
    if (!parked.length) { x = start.x - 9.9 + URBAN_PARK; z = start.z + 4; heading = 0; } else {
      const street = lane(tries % (blocks + 1)), along = lane(Math.floor(random() * blocks)) + 14 + random() * 34, d = random() < 0.5 ? -1 : 1, at = street + d * URBAN_PARK;
      if (Math.abs(at) > half - 2) continue;
      if (random() < 0.5) { x = at; z = along; heading = d < 0 ? 0 : Math.PI; } else { x = along; z = at; heading = d > 0 ? Math.PI / 2 : -Math.PI / 2; }
    }
    if (parked.length && !clearOfCars(x, z)) continue;
    const c = makeACar(parked.length, false);
    Object.assign(c, { x, z, heading }); setCar(c); parked.push(c);
  }
  const traffic = [];
  for (let i = 0; i < (low ? 7 : 13); i += 1) {
    let route = urbanRoute(grid, random);
    for (let k = 0; k < 20 && (!clearOfCars(route.x, route.z, 12) || Math.hypot(route.x - start.x, route.z - start.z) < 18); k += 1) route = urbanRoute(grid, random);
    const c = makeACar(i + 2, true);
    c.route = route; Object.assign(c, { x: route.x, z: route.z, heading: route.heading }); setCar(c); traffic.push(c);
  }

  /* People. */
  const walkers = Array.from({ length: low ? 30 : 70 }, (_, i) => urbanStroller(grid, random, ...(i < 34 ? [urbanClamp(Math.floor(blocks / 2) + (i % 2), 0, blocks - 1), urbanClamp(Math.floor(blocks / 2) + ((i >> 1) % 2) - 1, 0, blocks - 1)] : [])));
  const figure = figureCrowd(THREE, walkers.length, { seed: seed + 3 }), mine = figureCrowd(THREE, 1, { seed: seed + 11 });
  owned.add(figure.group, mine.group);
  let company = null, actorOfMine = null, bones = null;

  /* The player. */
  const body = { x: start.x, y: 0.22, z: start.z, vx: 0, vy: 0, vz: 0, turn: 0, grounded: true };
  const dot = contactShadow(THREE, 0.9, 1.2, 0.6); owned.add(dot);
  let mode = 'foot', car = null, change = 0, yaw = 0, pitch = 0.16, looked = 9, reach = 4.2, seconds = 0, air0 = 0, stepLeft = 0, honked = 0, cash = money, heat = 0;
  const eye = new THREE.Vector3(), aim = new THREE.Vector3(), smooth = new THREE.Vector3(start.x, 1.6, start.z), side = new THREE.Vector3();

  /* Missions: a beam and a ring mark each goal. */
  const beaconSkin = (colour, opacity) => new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  const fade = urbanPicture(THREE, 8, 128, (g, w, h) => { const f = g.createLinearGradient(0, 0, 0, h); f.addColorStop(0, '#000'); f.addColorStop(1, '#fff'); g.fillStyle = f; g.fillRect(0, 0, w, h); });
  const beacon = (colour, r, kind) => {
    const g = new THREE.Group(), beamSkin = beaconSkin(colour, 0.5); beamSkin.map = fade;
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, 14, 24, 1, true), beamSkin); tube.position.y = 7;
    const ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.78, r, 40).rotateX(-Math.PI / 2), beaconSkin(colour, 0.9)); ring.position.y = 0.3;
    let prize = null;
    if (kind === 'case') {
      prize = new THREE.Group();
      const gold = new THREE.MeshStandardMaterial({ color: '#ffcf5a', metalness: 0.95, roughness: 0.22, emissive: '#7a5200', emissiveIntensity: 0.8 }), dark = new THREE.MeshStandardMaterial({ color: '#2b2015', roughness: 0.5 });
      const add = (geometry, material, x = 0, y = 0) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, 0); m.castShadow = true; prize.add(m); };
      add(new THREE.BoxGeometry(0.66, 0.44, 0.2), gold); add(new THREE.BoxGeometry(0.68, 0.07, 0.22), dark, 0, 0.03); add(new THREE.TorusGeometry(0.11, 0.028, 8, 16, Math.PI), dark, 0, 0.22); add(new THREE.BoxGeometry(0.09, 0.11, 0.24), gold, 0, 0.03);
    } else if (kind === 'crate') {
      prize = new THREE.Group();
      const wrap = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.48, 0.5), new THREE.MeshStandardMaterial({ color: '#a8763f', roughness: 0.85 })), tape = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.5, 0.12), new THREE.MeshStandardMaterial({ color: '#d8323c', roughness: 0.5, emissive: '#601015' }));
      prize.add(wrap, tape);
    }
    if (prize) { prize.position.y = 1.1; g.add(prize); }
    g.add(tube, ring); g.userData = { prize, ring };
    return g;
  };
  let job = null, marks = [], runner = null, queue = 0, wait = 2.5, round = 0, rammed = 0;
  const list = [].concat(missions || []);
  const clearJob = () => {
    for (const m of marks) { owned.remove(m); m.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); }
    marks = [];
    if (runner) { const i = all.indexOf(runner), t = traffic.indexOf(runner); if (runner !== car) { owned.remove(runner.group); if (i >= 0) all.splice(i, 1); for (const one of runner.looks?.values() || []) one.traverse((o) => { for (const m of [o.material].flat()) if (m && m !== baked.get('trim')) m.dispose(); }); } if (t >= 0) traffic.splice(t, 1); runner = null; }
  };
  const here = () => (mode === 'car' ? car : body);
  const beginJob = () => {
    clearJob();
    job = urbanMission(list[queue % list.length], grid, random, here(), round);
    if (job.kind === 'collect') marks = job.goals.map(() => beacon('#ffc857', 1, 'case'));
    if (job.kind === 'deliver') marks = [beacon('#6fe3ff', 1.6, 'crate'), beacon('#7df0a0', 3.4)];
    if (job.kind === 'chase') {
      // Starts a street or so ahead of the player.
      const me = here();
      let route = null, best = Infinity;
      for (let k = 0; k < 60; k += 1) { const r = urbanRoute(grid, random, { speed: 14.5 }), miss = Math.abs(Math.hypot(r.x - me.x, r.z - me.z) - 45); if (miss < best) { best = miss; route = r; } }
      runner = makeACar(1, true); runner.colour = '#8b0f9e'; runner.looks = null; runner.route = route; Object.assign(runner, { x: route.x, z: route.z, heading: route.heading }); setCar(runner); dressCar(runner); traffic.push(runner);
      marks = [beacon('#ff4b5c', 2.4)];
    }
    marks.forEach((m, i) => { const g = job.goals[i]; if (g) m.position.set(g.x, 0, g.z); owned.add(m); });
    hud.toast(job.title.toUpperCase(), '#ffc857');
    sfx?.play('power', { loud: 0.6 });
    emit('mission', { kind: job.kind, title: job.title, reward: job.reward });
  };

  const goalText = () => {
    if (!job) return ['', 'Explore the city'];
    if (job.kind === 'collect') return [job.title, `Collect the gold cases: ${job.goals.filter((g) => g.taken).length} of ${job.goals.length}`];
    if (job.kind === 'deliver') return [job.title, job.stage ? 'Drive the parcel to the green marker' : 'Pick up the parcel at the blue marker'];
    return [job.title, 'Ram or shadow the purple car to stop it'];
  };
  const stepJob = (dt) => {
    if (!job) { wait -= dt; if (wait <= 0 && list.length) beginJob(); return; }
    const me = here(), got = urbanMissionStep(job, dt, { x: me.x, z: me.z, driving: mode === 'car', target: runner, rammed });
    rammed = 0;
    marks.forEach((m, i) => {
      if (job.kind === 'collect') m.visible = !job.goals[i].taken;
      if (job.kind === 'deliver') m.visible = i === job.stage;
      if (runner && job.kind === 'chase') m.position.set(runner.x, 0, runner.z);
      const { prize, ring } = m.userData;
      if (prize) { prize.rotation.y = seconds * 1.8; prize.position.y = 1.15 + Math.sin(seconds * 2.6) * 0.14; }
      ring.scale.setScalar(1 + Math.sin(seconds * 3.5) * 0.08);
    });
    if (got === 'part') { sfx?.play('coin'); if (job.kind === 'deliver') hud.toast('PARCEL ABOARD', '#6fe3ff', 1.8); else { cash += 50; hud.toast('+$50', '#ffc857', 1); } }
    if (got === 'done' || got === 'failed') {
      if (got === 'done') { const bonus = Math.round(job.reward + Math.max(0, job.left) * 4); cash += bonus; hud.toast(`MISSION PASSED  +$${bonus}`, '#7df0a0', 3.2); sfx?.play('win'); queue += 1; if (queue % list.length === 0) round += 1; }
      else { hud.toast('MISSION FAILED', '#ff5a6e', 3); sfx?.play('lose'); }
      emit(got === 'done' ? 'complete' : 'failed', { kind: job.kind, money: cash });
      job = null; wait = 4.5; clearJob();
    }
  };

  /* Getting in and out. */
  const seatSide = (c, d = 1.75) => ({ x: c.x + Math.cos(c.heading) * d, z: c.z - Math.sin(c.heading) * d });
  const nearCar = () => all.filter((c) => c !== runner && Math.hypot(c.x - body.x, c.z - body.z) < 3.6 && Math.abs(c.traffic ? c.route.going : c.speed) < 1.5).sort((a, b) => Math.hypot(a.x - body.x, a.z - body.z) - Math.hypot(b.x - body.x, b.z - body.z))[0];
  const enter = (c) => {
    if (c.traffic) { traffic.splice(traffic.indexOf(c), 1); c.traffic = false; c.route = null; parked.push(c); }
    dressCar(c, true);
    if (!c.hurt) { try {
      c.hurt = crashDamage(THREE, { scene: owned, object: c.group, seed: seed + all.indexOf(c) }); c.group.userData.colour = c.colour;
      // Its fire light would make every surface's shader be built again, a long stall in the middle of play.
      const extra = []; owned.children.at(-1)?.traverse((o) => { if (o.isPointLight) extra.push(o); }); extra.forEach((l) => l.removeFromParent());
    } catch { c.hurt = null; } }
    car = c; mode = 'entering'; change = 0.85; c.doorWant = 1;
    sfx?.play('door');
  };
  const leave = () => {
    const places = [seatSide(car), seatSide(car, -1.75), { x: car.x - Math.sin(car.heading) * 3.4, z: car.z - Math.cos(car.heading) * 3.4 }];
    const to = places.find((p) => !urbanPush(p.x, p.z, 0.34, solid, half).hit) || places[0];
    Object.assign(body, { x: to.x, z: to.z, y: urbanFloor(to.x, to.z, half), vx: 0, vy: 0, vz: 0, turn: car.heading, grounded: true });
    mode = 'leaving'; change = 0.7; car.doorWant = 1; car.speed = 0;
    motor?.mute(true); hud.speed(null); sfx?.play('door'); emit('exit', { id: car.id });
  };

  /* Car against walls, posts and other cars: two circles, nose and tail. */
  const collide = (c) => {
    let force = 0, blow = [0, 0];
    const fx = Math.sin(c.heading), fz = Math.cos(c.heading), boxes = nearSolids(c.x, c.z, 6);
    for (const d of [1.25, -1.25]) {
      let px = c.x + fx * d, pz = c.z + fz * d;
      const wall = urbanPush(px, pz, 1.05, boxes, half);
      let nx = wall.hit ? wall.nx : 0, nz = wall.hit ? wall.nz : 0, hit = wall.hit, other = null;
      if (hit) { c.x += wall.x - px; c.z += wall.z - pz; }
      for (const o of all) {
        if (o === c || Math.hypot(o.x - c.x, o.z - c.z) > 6) continue;
        for (const e of [1.25, -1.25]) {
          const dx = c.x + fx * d - (o.x + Math.sin(o.heading) * e), dz = c.z + fz * d - (o.z + Math.cos(o.heading) * e), far = Math.hypot(dx, dz);
          if (far >= 2 || far < 1e-4) continue;
          nx = dx / far; nz = dz / far; hit = true; other = o;
          c.x += nx * (2 - far) * 0.7; c.z += nz * (2 - far) * 0.7;
          if (!o.traffic) { o.x -= nx * (2 - far) * 0.3; o.z -= nz * (2 - far) * 0.3; setCar(o); }
        }
      }
      if (!hit) continue;
      const into = (fx * nx + fz * nz) * c.speed;
      if (into >= -0.4) continue;
      force = Math.max(force, -into); blow = [nx * -into, nz * -into];
      if (other?.route) { other.route.going *= 0.3; if (other === runner) rammed = Math.max(rammed, urbanClamp((-into - 2) / 28, 0, 0.34)); else if (seconds - honked > 1.2) { honked = seconds; honk(0.8, 0.9); } }
      c.speed *= 1 - urbanClamp(-into / (Math.abs(c.speed) + 0.01), 0, 1) * 1.15;
    }
    if (force > 3 && seconds - heat > 0.35) { heat = seconds; air?.impact(force); if (c.hurt) { c.damaged = true; c.hurt.hit(force * 0.6, blow); } }
  };

  const update = (dt = 1 / 60) => {
    dt = urbanClamp(dt, 0, 0.05);
    seconds += dt;
    const keys = input.read();
    looked += dt;
    if (keys.look.x || keys.look.y) { looked = 0; yaw -= keys.look.x * 0.0055; pitch = urbanClamp(pitch + keys.look.y * 0.004, -0.25, 1.1); }

    /* Traffic keeps off the player, on foot or in a car. */
    const me = here(), ahead = [...all.map((c) => ({ x: c.x, z: c.z, car: c.traffic ? c.route : c })), ...(mode === 'car' ? [] : [{ x: body.x, z: body.z }]), ...walkers.filter((w) => w.scared > 0).map((w) => ({ x: w.x, z: w.z }))];
    for (const c of traffic) {
      const r = c.route;
      urbanTraffic(grid, r, dt, seconds, ahead, random, c === runner ? me : null);
      // The car eases onto its lane, so a shove is recovered rather than jumped.
      const k = urbanEase(12, dt);
      c.x += (r.x - c.x) * k; c.z += (r.z - c.z) * k; c.heading += urbanAngle(r.heading - c.heading) * urbanEase(14, dt);
      c.speed = r.going; setCar(c); carRoll(c, r.going * dt, urbanClamp(urbanAngle(r.heading - c.heading) * 3, -0.5, 0.5));
      if (r.waited > 1.6 && seconds - honked > 3 && Math.hypot(c.x - me.x, c.z - me.z) < 14) { honked = seconds; honk(0.6, 1.1); }
    }

    let speed = 0;
    if (mode === 'foot') {
      urbanWalk(body, { x: keys.x, y: keys.y, run: keys.held('run') || (keys.by === 'touch' && Math.hypot(keys.x, keys.y) > 0.97), jump: keys.pressed('jump') }, yaw, dt, nearSolids(body.x, body.z, 4), half);
      for (const c of all) {
        if (Math.hypot(c.x - body.x, c.z - body.z) > 4) continue;
        for (const d of [1.25, 0, -1.25]) { const cx = c.x + Math.sin(c.heading) * d, cz = c.z + Math.cos(c.heading) * d, far = Math.hypot(body.x - cx, body.z - cz); if (far < 1.3 && far > 1e-4 && body.y < 1.4) { body.x = cx + ((body.x - cx) / far) * 1.3; body.z = cz + ((body.z - cz) / far) * 1.3; } }
      }
      speed = Math.hypot(body.vx, body.vz);
      if (body.grounded && speed > 0.6) { stepLeft -= speed * dt; if (stepLeft <= 0) { air?.step('ground'); stepLeft = speed > 3 ? 1.5 : 0.8; } }
      const c = nearCar();
      hud.prompt(c ? `${keys.by === 'touch' ? 'CAR' : 'F'}  Take the car` : '');
      if (c && keys.pressed('use')) enter(c);
    } else if (mode === 'entering') {
      const to = seatSide(car, 1.35), k = urbanEase(8, dt);
      body.x += (to.x - body.x) * k; body.z += (to.z - body.z) * k; body.turn += urbanAngle(car.heading - Math.PI / 2 - body.turn) * k; speed = change > 0.45 ? 1.4 : 0;
      change -= dt; hud.prompt('');
      if (change <= 0.3) car.doorWant = 0;
      if (change <= 0) { mode = 'car'; car.doorWant = 0; motor?.mute(false); emit('enter', { id: car.id }); hud.toast('', '#fff', 0.1); }
    } else if (mode === 'leaving') {
      change -= dt; if (change <= 0) { mode = 'foot'; car.doorWant = 0; car = null; }
    } else {
      let drive = { throttle: keys.y > 0.15 ? Math.min(1, keys.y * 1.3) : keys.y < -0.15 ? Math.max(-1, keys.y * 1.3) : 0, steer: keys.x, brake: keys.held('jump') };
      if (car.hurt?.drive) drive = car.hurt.drive(drive, car.speed) || drive;
      urbanDrive(car, drive, dt);
      collide(car);
      setCar(car); carRoll(car, car.speed * dt, car.steer);
      car.body.userData.brake?.(lit > 0 || drive.brake || (drive.throttle < 0 && car.speed > 0));
      speed = Math.abs(car.speed);
      motor?.update({ rpm: 900 + ((speed % 13) / 13) * 3600 + speed * 70, throttle: drive.throttle, speed, slide: drive.brake && speed > 6 ? 6 : Math.abs(car.slide) * 20, rain: rain ? 1 : 0, fire: !!car.hurt?.state.burning });
      hud.speed(car.speed, 38);
      hud.prompt(speed < 2 ? `${keys.by === 'touch' ? 'CAR' : 'F'}  Get out` : '');
      if (keys.pressed('use') && speed < 4) leave();
      // A wreck is towed away: get out and it is as new.
      if (car?.hurt?.state.burning && mode === 'leaving') car.hurt.repair();
    }
    if (keys.pressed('horn')) honk(1, mode === 'car' ? 1 : 1.3);
    air?.update({ speed: 0, rain: rain ? 1 : 0 });
    for (const c of all) {
      c.door += urbanClamp(c.doorWant - c.door, -dt * 3.5, dt * 3.5);
      c.body.userData.doors?.(c.door * 0.85);
      c.hurt?.update(dt);
    }

    /* People get out of the way, and those left far behind come round again near the player. */
    const threats = [];
    for (const c of all) { const v = c.traffic ? c.route.going : c.speed; if (Math.abs(v) > 3.5 && Math.hypot(c.x - me.x, c.z - me.z) < 70) threats.push({ x: c.x, z: c.z, vx: Math.sin(c.heading) * v, vz: Math.cos(c.heading) * v }); }
    if (keys.pressed('horn')) threats.push({ x: me.x, z: me.z, vx: 0, vz: 0, loud: true });
    if (mode === 'foot' && speed > 0.2) threats.push({ x: body.x, z: body.z, vx: 0, vz: 0 });
    walkers.forEach((w, i) => {
      const far = Math.hypot(w.x - me.x, w.z - me.z);
      if (far > (i < 40 ? 95 : 190) && !w.worn) {
        const near = (v) => urbanClamp(Math.floor((v + half) / URBAN_CELL + (random() - 0.5) * 2.2), 0, blocks - 1);
        const again = urbanStroller(grid, random, near(me.x), near(me.z));
        if (Math.hypot(again.x - me.x, again.z - me.z) > 30) Object.assign(w, again);
      }
      urbanStroll(w, dt, far < 80 ? threats : [], far < 40 && w.scared > 0 ? nearSolids(w.x, w.z, 2) : [], half);
      figure.pose(i, { x: w.x, y: w.y, z: w.z, turn: w.turn, speed: w.speed, size: w.worn ? 0 : w.tall, phase: w.phase }, seconds);
    });
    figure.done();
    company?.show(walkers, camera, dt);

    /* The player's body. */
    const seen = mode === 'foot' || mode === 'leaving' || (mode === 'entering' && change > 0.2);
    if (mode === 'leaving') body.y = urbanFloor(body.x, body.z, half);
    const flying = seen && !body.grounded;
    air0 += ((flying ? 1 : 0) - air0) * urbanEase(12, dt);
    if (actorOfMine) {
      actorOfMine.root.visible = seen;
      actorOfMine.root.position.set(body.x, body.y, body.z);
      actorOfMine.move({ speed: flying ? 0 : speed, turn: body.turn }, dt);
      actorOfMine.root.rotation.y = body.turn;
      if (air0 > 0.02 && bones) {
        side.set(Math.cos(body.turn), 0, -Math.sin(body.turn));
        bones.forEach(([bone, amount]) => urbanBend(THREE, bone, side, amount * air0));
      }
    }
    mine.pose(0, { x: body.x, y: body.y, z: body.z, turn: body.turn, speed: flying ? 0 : speed, size: !actorOfMine && seen ? 1 : 0, phase: 0 }, seconds);
    mine.done();
    dot.visible = seen; dot.position.set(body.x, urbanFloor(body.x, body.z, half) + 0.03, body.z); dot.rotation.y = body.turn;

    stepJob(dt);
    detail(dt);

    /* The camera. */
    const driving = mode === 'car' || mode === 'entering';
    if (driving) {
      if (looked > 1.6) { yaw += urbanAngle(car.heading + (car.speed < -2 ? Math.PI : 0) - yaw) * urbanEase(Math.abs(car.speed) > 1 ? 3.2 : 1.2, dt); pitch += (0.2 - pitch) * urbanEase(2, dt); }
    } else if (looked > 3 && speed > 1 && Math.abs(keys.x) < 0.9 && keys.y > -0.1) yaw += urbanAngle(body.turn - yaw) * urbanEase(0.7, dt);
    const focus = driving ? car : body, fx = Math.sin(yaw), fz = Math.cos(yaw);
    const ground = urbanFloor(body.x, body.z, half);
    // A jump moves the body in the picture, not the whole picture with it.
    aim.set(focus.x - (driving ? 0 : fz * 0.45), driving ? 1.45 : ground + 1.55 + (body.y - ground) * 0.25, focus.z + (driving ? 0 : fx * 0.45));
    smooth.lerp(aim, urbanEase(driving ? 14 : 18, dt));
    if (smooth.distanceTo(aim) > 6) smooth.copy(aim);
    const want = driving ? 6.8 + Math.abs(car.speed) * 0.04 : 3.7;
    eye.set(smooth.x - fx * Math.cos(pitch) * want, smooth.y + Math.sin(pitch) * want, smooth.z - fz * Math.cos(pitch) * want);
    const free = urbanReach(smooth, eye, nearSolids(smooth.x, smooth.z, want + 2).filter((b) => b.x1 - b.x0 > 3), 0.35) * want;
    reach += (free - reach) * urbanEase(free < reach ? 30 : 3, dt);
    eye.set(smooth.x - fx * Math.cos(pitch) * reach, Math.max(0.45, smooth.y + Math.sin(pitch) * reach), smooth.z - fz * Math.cos(pitch) * reach);
    // Slides round a post or a tree rather than sitting inside it.
    if (!driving) { const clear = urbanPush(eye.x, eye.z, 0.75, nearSolids(eye.x, eye.z, 2).filter((b) => b.x1 - b.x0 < 1)); eye.x = clear.x; eye.z = clear.z; }
    camera.position.copy(eye);
    camera.lookAt(smooth.x + fx * 2.5, smooth.y - Math.sin(pitch) * 1.4 + 0.05, smooth.z + fz * 2.5);
    const fov = driving ? 60 + Math.min(16, Math.abs(car.speed) * 0.45) : speed > 3 ? 62 : 55;
    const wide = renderer.domElement.clientWidth, high = renderer.domElement.clientHeight, aspect = wide && high ? wide / high : camera.aspect;
    if (Math.abs(camera.fov - fov) > 0.05 || Math.abs(camera.aspect - aspect) > 0.001) { camera.fov += (fov - camera.fov) * urbanEase(3, dt); camera.aspect = aspect; camera.updateProjectionMatrix(); }

    lamping(me.x, me.z);
    fill.position.set(camera.position.x + fx, camera.position.y + 0.6, camera.position.z + fz);
    if (beam) {
      const on = mode === 'car';
      beam.intensity = on ? 160 * lit : 0;
      if (on) { beam.position.set(car.x + Math.sin(car.heading) * 2.2, 0.95, car.z + Math.cos(car.heading) * 2.2); beam.target.position.set(car.x + Math.sin(car.heading) * 16, 0, car.z + Math.cos(car.heading) * 16); }
    }
    props.update(dt, seconds);
    city.move(dt);

    /* The screen. */
    const [title, goal] = goalText();
    hud.set('title', title.toUpperCase() || 'FREE ROAM'); hud.set('goal', goal);
    hud.set('time', job && !(job.kind === 'deliver' && !job.stage) ? `${Math.floor(job.left / 60)}:${String(Math.floor(job.left % 60)).padStart(2, '0')} left` : '');
    hud.meter(job?.kind === 'chase' ? job.meter : null);
    hud.set('money', `$${Math.round(cash).toLocaleString('en-US')}`);
    const blips = [...parked.filter((c) => c !== car).map((c) => ({ x: c.x, z: c.z, colour: '#9fc4ff', r: 4 })), ...traffic.filter((c) => c !== runner).map((c) => ({ x: c.x, z: c.z, colour: '#8a90a6', r: 3.5 }))];
    if (job?.kind === 'collect') for (const g of job.goals) if (!g.taken) blips.push({ x: g.x, z: g.z, colour: '#ffc857', keep: true });
    if (job?.kind === 'deliver') blips.push({ ...job.goals[job.stage], colour: job.stage ? '#4ee07e' : '#4fd8ff', keep: true, r: 9 });
    if (runner) blips.push({ x: runner.x, z: runner.z, colour: '#ff4b5c', keep: true, r: 9 });
    hud.map(here(), yaw, driving ? car.heading : body.turn, blips);
    hud.tick(dt, seconds, keys.by === 'touch');
  };

  /* Cars mirror the street they are in: photographed again when the player has gone a block or so. */
  const reflect = () => {
    // Six pictures of the street: done again only on a machine that has time to spare.
    if (low || !farFleet || (shineAt && city.quality > 0)) return;
    const me = here();
    if (shineAt && Math.hypot(me.x - shineAt[0], me.z - shineAt[1]) < 55) return;
    shineAt = [me.x, me.z];
    const made = sceneReflections(THREE, renderer, scene, { at: [me.x, 1.4, me.z], size: 128, far: 250, hide: all.map((c) => c.group), use: false });
    const skins = (c) => [c.body, ...(c.looks?.values() || [])];
    const old = shine; shine = made;
    for (const c of all) if (c.real) for (const one of skins(c)) one.traverse((o) => { if (o.material) { if (!o.material.envMap) o.material.needsUpdate = true; o.material.envMap = made.texture; } });
    old?.dispose();
  };

  const render = () => { reflect(); city.render(); };

  const load = (label, job2) => job2.catch((error) => { missing.push(`${label}: ${error?.message || error}`); });
  const jobs = [city.ready.then(() => { if (!gone) findFurniture(); })];
  if (GLTFLoader) {
    jobs.push(load('cars', carFleet(THREE, GLTFLoader, { cars }).then((found) => { if (gone) return; fleet = found; detailWait = 0; })));
    jobs.push(load('traffic', carFleet(THREE, GLTFLoader, { cars, far: true }).then((found) => { if (gone) return; farFleet = found; all.forEach((c) => dressCar(c)); detailWait = 0; })));
  }
  if (loaders) {
    jobs.push(load('hero', peopleTake(THREE, hero, { moves: ['idle', 'walk', 'run'], size: low ? 512 : 1024, high: 1.8, loaders }).then((person) => {
      if (gone) return;
      actorOfMine = person; owned.add(person.root);
      const named = new Map(); person.root.traverse((n) => named.set((n.name || '').replace(/^Bip01[_ ]?/, '').replace(/ /g, '_'), n));
      bones = [['L_Thigh', -1], ['L_Calf', 1.35], ['R_Thigh', -0.35], ['R_Calf', 0.8], ['L_UpperArm', -0.5], ['R_UpperArm', -0.3]].map(([name, amount]) => [named.get(name), amount]).filter(([b]) => b);
    })));
    jobs.push(load('people', realCrowd(THREE, loaders, { who: low ? who.slice(0, 2) : who, count: low ? 5 : 12, reach: 50 }).then((found) => { if (gone) return; company = found; owned.add(found.group); })));
  }
  let waiting = jobs.length;
  hud.set('load', 'Loading cars and people...');
  const ready = Promise.all(jobs.map((j) => Promise.resolve(j).finally(() => { waiting -= 1; if (!gone && !waiting) hud.set('load', [...new Set([city.credits, fleet?.credit, actorOfMine || company ? 'People: Microsoft Rocketbox (MIT)' : ''].filter(Boolean).join(' · ').split(' · '))].join(' · ')); }))).then(() => missing);

  update(0.001);
  let last = 0;
  return {
    update, render, ready, missing,
    /** Runs the game: its own loop, fitted to the window. */
    start() {
      renderer.setAnimationLoop((now) => { const dt = last ? (now - last) / 1000 : 1 / 60; last = now; update(dt); render(); });
      return this;
    },
    stop() { renderer.setAnimationLoop(null); last = 0; },
    get money() { return cash; }, set money(v) { cash = v; },
    get mission() { return job; },
    get state() { const me = here(); return { mode, x: me.x, y: mode === 'car' ? 0 : body.y, z: me.z, speed: mode === 'car' ? car.speed : Math.hypot(body.vx, body.vz), heading: mode === 'car' ? car.heading : body.turn, yaw, money: cash, mission: job?.kind || null }; },
    player: body, cars: all, walkers, city,
    /** Moves the player to a place (on foot). */
    warp(x, z, turn = 0) { if (mode !== 'foot') return; Object.assign(body, { x, z, y: urbanFloor(x, z, half), turn, vx: 0, vy: 0, vz: 0 }); yaw = turn; smooth.set(x, 1.6, z); },
    /** Skips to a mission by kind. */
    play(kind) { if (kind) list.splice(queue % (list.length || 1), 0, kind); wait = 0; job = null; beginJob(); },
    dispose() {
      gone = true; renderer.setAnimationLoop(null);
      clearJob(); hud.dispose(); input.dispose(); sfx?.dispose(); air?.dispose(); motor?.dispose(); shine?.dispose();
      for (const c of all) c.hurt?.dispose();
      for (const c of all) for (const one of c.looks?.values() || []) if (one !== c.body) one.traverse((o) => { for (const m of [o.material].flat()) m?.dispose(); });
      for (const shape of baked.values()) shape.dispose();
      actorOfMine?.dispose();
      scene.remove(owned);
      owned.traverse((o) => { o.geometry?.dispose(); for (const m of [o.material].flat()) if (m) { for (const v of Object.values(m)) if (v?.isTexture) v.dispose(); m.dispose(); } });
      fade.dispose(); city.dispose();
    },
  };
}

export { openCity };
// For tests only: not part of what an app imports.
export { urbanGrid, urbanLampSpots, urbanStreetSolids, urbanPush, urbanReach, urbanWalk, urbanFloor, urbanDrive, urbanSignal, urbanRoute, urbanTraffic, urbanStroller, urbanStroll, urbanSpot, urbanMission, urbanMissionStep };
