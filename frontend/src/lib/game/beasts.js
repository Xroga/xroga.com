/*
 * Original creatures made wholly in code as smooth skinned meshes. The body is sculpted as a field of muscles and
 * bones blended into one continuous surface, wrapped onto a real skeleton, with scale or fur detail, horns, teeth,
 * claws, eyes and wing membranes; feet are planted on your ground, wings beat, and dragons breathe fire.
 *
 * const dragon = beast(THREE, { kind: 'dragon', seed: 3, scale: 1, colours: { body: '#5a1512', belly: '#c99a5b' } });
 * scene.add(dragon.object);  dragon.move(dt, { speed: 2, ground: (x, z) => 0 });  dragon.play('roar'); dragon.breathe(true);
 *
 * const game = dragonFlight(THREE, { renderer, scene, camera });  each frame: game.update(dt); game.render();
 */

import { outdoorLight } from './atmosphere.js';
import { lens } from './world.js';
import { soundscape } from './sonic.js';

/* ---------------------------------------------------------------- small maths */

const beastClamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const beastMix = (a, b, k) => a + (b - a) * k;
const beastSmooth = (a, b, v) => { const k = beastClamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
const beastDice = (seed) => { let s = (Math.abs(Math.floor(seed * 7919)) + 13) % 2147483647 || 1; return () => (s = (s * 48271) % 2147483647) / 2147483647; };
const beastHash = (x, y, z) => { let h = (x * 374761393 + y * 668265263 + z * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
function beastNoise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = beastSmooth(0, 1, x - i), v = beastSmooth(0, 1, y - j), w = beastSmooth(0, 1, z - k);
  const at = (a, b, c) => beastHash(i + a, j + b, k + c);
  return beastMix(beastMix(beastMix(at(0, 0, 0), at(1, 0, 0), u), beastMix(at(0, 1, 0), at(1, 1, 0), u), v), beastMix(beastMix(at(0, 0, 1), at(1, 0, 1), u), beastMix(at(0, 1, 1), at(1, 1, 1), u), v), w);
}
const beastAdd = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const beastSub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const beastMul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const beastLerp = (a, b, k) => [beastMix(a[0], b[0], k), beastMix(a[1], b[1], k), beastMix(a[2], b[2], k)];
const beastLen = (a) => Math.hypot(a[0], a[1], a[2]);
const beastUnit = (a) => beastMul(a, 1 / (beastLen(a) || 1));
const beastCross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const beastDot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * Where the middle joint of a two-part limb goes so the end reaches the target: it bends towards pole.
 * Gives { knee, end }; end is the target pulled within reach.
 */
function beastReach(hip, target, upper, lower, pole) {
  const to = beastSub(target, hip), far = beastLen(to) || 1e-6;
  const d = beastClamp(far, Math.abs(upper - lower) + 1e-4, upper + lower - 1e-4), dir = beastMul(to, 1 / far);
  let side = beastSub(pole, beastMul(dir, beastDot(pole, dir)));
  if (beastLen(side) < 1e-6) side = beastCross(dir, [1, 0, 0]);
  side = beastUnit(side);
  const along = (upper * upper - lower * lower + d * d) / (2 * d), out = Math.sqrt(Math.max(0, upper * upper - along * along));
  return { knee: beastAdd(hip, beastAdd(beastMul(dir, along), beastMul(side, out))), end: beastAdd(hip, beastMul(dir, d)) };
}

/**
 * One foot through a stride. phase 0..1: for the first `duty` of it the foot is planted and slides back under the
 * body at exactly the walking speed; then it swings forward with a lift. Gives { z: -0.5..0.5 strides, lift: 0..1 }.
 */
function beastStride(phase, duty) {
  const p = ((phase % 1) + 1) % 1;
  if (p < duty) return { z: 0.5 - p / duty, lift: 0, planted: true };
  const k = (p - duty) / (1 - duty);
  return { z: -0.5 + beastSmooth(0, 1, k), lift: Math.sin(k * Math.PI), planted: false };
}

/* ---------------------------------------------------------------- sculpting: a field of soft shapes made into skin */

/* A tapered limb from a to b. wide squashes it sideways. bone moves it; group keeps limbs from sticking together. */
function beastLimb(a, b, ra, rb, bone, { group = 0, k, wide = 1, sub = false } = {}) {
  const r = Math.max(ra, rb), sx = Math.max(1, wide);
  return { type: 0, a, b, ra, rb, bone, group, wide, sub, k: k ?? Math.min(ra, rb) * 0.7 + 0.02, min: [Math.min(a[0], b[0]) - r * sx, Math.min(a[1], b[1]) - r, Math.min(a[2], b[2]) - r], max: [Math.max(a[0], b[0]) + r * sx, Math.max(a[1], b[1]) + r, Math.max(a[2], b[2]) + r] };
}
/* A soft mass (muscle, skull, cheek): an ellipsoid, tipped about x by `tip`. */
function beastMass(c, radii, bone, { group = 0, k, tip = 0, sub = false } = {}) {
  const r = Math.max(...radii);
  return { type: 1, c, radii, bone, group, sub, cos: Math.cos(tip), sin: Math.sin(tip), k: k ?? Math.min(...radii) * 0.45, min: [c[0] - r, c[1] - r, c[2] - r], max: [c[0] + r, c[1] + r, c[2] + r] };
}
/* A box with rounded corners, used to cut the mouth open. */
function beastBlock(c, half, round, bone, { group = 0, k = 0.02, sub = true } = {}) {
  return { type: 2, c, half, round, bone, group, sub, k, min: [c[0] - half[0], c[1] - half[1], c[2] - half[2]], max: [c[0] + half[0], c[1] + half[1], c[2] + half[2]] };
}

function beastDistance(s, x, y, z) {
  if (s.type === 0) {
    const a = s.a, b = s.b, bx = (b[0] - a[0]) / s.wide, by = b[1] - a[1], bz = b[2] - a[2], px = (x - a[0]) / s.wide, py = y - a[1], pz = z - a[2];
    const t = beastClamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz || 1));
    const dx = px - bx * t, dy = py - by * t, dz = pz - bz * t;
    return (Math.sqrt(dx * dx + dy * dy + dz * dz) - (s.ra + (s.rb - s.ra) * t)) * Math.min(1, s.wide);
  }
  if (s.type === 1) {
    const px = x - s.c[0], qy = y - s.c[1], qz = z - s.c[2], py = qy * s.cos + qz * s.sin, pz = qz * s.cos - qy * s.sin, r = s.radii;
    // Square roots, not Math.hypot: this runs millions of times while a creature is being made.
    const ax = px / r[0], ay = py / r[1], az = pz / r[2], bx = ax / r[0], by = ay / r[1], bz = az / r[2], k0 = Math.sqrt(ax * ax + ay * ay + az * az), k1 = Math.sqrt(bx * bx + by * by + bz * bz);
    return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(r[0], r[1], r[2]);
  }
  const qx = Math.abs(x - s.c[0]) - s.half[0] + s.round, qy = Math.abs(y - s.c[1]) - s.half[1] + s.round, qz = Math.abs(z - s.c[2]) - s.half[2] + s.round;
  const ox = qx > 0 ? qx : 0, oy = qy > 0 ? qy : 0, oz = qz > 0 ? qz : 0;
  return Math.sqrt(ox * ox + oy * oy + oz * oz) + Math.min(Math.max(qx, qy, qz), 0) - s.round;
}

const beastSoft = (a, b, k) => { if (k <= 0) return Math.min(a, b); const h = Math.max(0, k - Math.abs(a - b)) / k; return Math.min(a, b) - h * h * k * 0.25; };

const beastGroups = new Float64Array(64), beastUsed = new Uint8Array(64);

/* The whole field at a point: each group blended within itself, groups joined to the body, then the cuts. */
function beastField(shapes, x, y, z) {
  let top = 0, cuts = false;
  for (let i = 0; i < shapes.length; i += 1) {
    const s = shapes[i];
    if (s.sub) { cuts = true; continue; }
    const d = beastDistance(s, x, y, z), g = s.group;
    if (beastUsed[g]) beastGroups[g] = beastSoft(beastGroups[g], d, s.k);
    else { beastUsed[g] = 1; beastGroups[g] = d; if (g > top) top = g; }
  }
  let out = 1e3;
  for (let g = 0; g <= top; g += 1) {
    if (!beastUsed[g]) continue;
    beastUsed[g] = 0;
    out = out > 1e2 ? beastGroups[g] : beastSoft(out, beastGroups[g], 0.07);
  }
  if (cuts) for (let i = 0; i < shapes.length; i += 1) {
    const s = shapes[i];
    if (!s.sub) continue;
    const d = -beastDistance(s, x, y, z);
    if (d > out - s.k) { const h = Math.max(0, s.k - Math.abs(out - d)) / s.k; out = Math.max(out, d) + h * h * s.k * 0.25; }
  }
  return out;
}

/* Skin weights at a point: the bones of the nearest shapes, sharing smoothly where they are about as near. */
function beastWeigh(shapes, x, y, z, soft) {
  let near = 1e9, home = 0;
  const found = [];
  for (const s of shapes) { if (s.sub) continue; const d = beastDistance(s, x, y, z); found.push([s, d]); if (d < near) { near = d; home = s.group; } }
  const bones = new Map();
  for (const [s, d] of found) {
    if (home && s.group && s.group !== home) continue;
    const w = Math.exp(-(d - near) / soft);
    if (w > 0.002 && w > (bones.get(s.bone) || 0)) bones.set(s.bone, w);
  }
  const top = [...bones].sort((a, b) => b[1] - a[1]).slice(0, 4), sum = top.reduce((t, e) => t + e[1], 0) || 1;
  while (top.length < 4) top.push([0, 0]);
  return { bones: top.map((e) => e[0]), weights: top.map((e) => e[1] / sum), group: home };
}

/**
 * Turns shapes into one closed smooth surface (surface nets). Gives { position, normal, index, near(i), field } where
 * near(i) is the shapes that matter at vertex i.
 */
function beastSculpt(shapes, cell, reach = 0.16) {
  const min = [1e9, 1e9, 1e9], max = [-1e9, -1e9, -1e9];
  for (const s of shapes) { if (s.sub) continue; for (let a = 0; a < 3; a += 1) { min[a] = Math.min(min[a], s.min[a]); max[a] = Math.max(max[a], s.max[a]); } }
  for (let a = 0; a < 3; a += 1) min[a] -= cell * 2.3;
  const size = [0, 1, 2].map((a) => Math.ceil((max[a] - min[a]) / cell) + 4), [nx, ny, nz] = size;
  const block = 6, bn = size.map((n) => Math.ceil(n / block)), lists = new Array(bn[0] * bn[1] * bn[2]);
  for (const s of shapes) {
    const from = [0, 1, 2].map((a) => Math.max(0, Math.floor((s.min[a] - reach - min[a]) / cell / block))), to = [0, 1, 2].map((a) => Math.min(bn[a] - 1, Math.floor((s.max[a] + reach - min[a]) / cell / block)));
    for (let k = from[2]; k <= to[2]; k += 1) for (let j = from[1]; j <= to[1]; j += 1) for (let i = from[0]; i <= to[0]; i += 1) (lists[(k * bn[1] + j) * bn[0] + i] ||= []).push(s);
  }
  // In each block keep only the shapes near enough to change anything there, and note blocks the skin never crosses.
  const half = block * cell * 0.87, lean = new Array(lists.length), solid = new Int8Array(lists.length);
  for (let bk = 0; bk < bn[2]; bk += 1) for (let bj = 0; bj < bn[1]; bj += 1) for (let bi = 0; bi < bn[0]; bi += 1) {
    const at = (bk * bn[1] + bj) * bn[0] + bi, list = lists[at];
    if (!list) continue;
    const cx = min[0] + (bi + 0.5) * block * cell, cy = min[1] + (bj + 0.5) * block * cell, cz = min[2] + (bk + 0.5) * block * cell;
    const far = list.map((s) => beastDistance(s, cx, cy, cz));
    let nearest = 1e9;
    list.forEach((s, i) => { if (!s.sub && far[i] < nearest) nearest = far[i]; });
    lean[at] = list.filter((s, i) => (s.sub ? far[i] < half + s.k + 0.02 : far[i] < nearest + half * 2 + s.k + 0.08));
    const middle = beastField(lean[at], cx, cy, cz);
    if (Math.abs(middle) > half * 1.25 + 0.03) solid[at] = middle > 0 ? 1 : -1;
  }
  const listAt = (x, y, z) => lists[(beastClamp(Math.floor((z - min[2]) / cell / block), 0, bn[2] - 1) * bn[1] + beastClamp(Math.floor((y - min[1]) / cell / block), 0, bn[1] - 1)) * bn[0] + beastClamp(Math.floor((x - min[0]) / cell / block), 0, bn[0] - 1)];
  const leanAt = (x, y, z) => lean[(beastClamp(Math.floor((z - min[2]) / cell / block), 0, bn[2] - 1) * bn[1] + beastClamp(Math.floor((y - min[1]) / cell / block), 0, bn[1] - 1)) * bn[0] + beastClamp(Math.floor((x - min[0]) / cell / block), 0, bn[0] - 1)];
  const field = (x, y, z) => { const list = leanAt(x, y, z); return list ? beastField(list, x, y, z) : reach; };

  const values = new Float32Array(nx * ny * nz).fill(reach);
  for (let bk = 0; bk < bn[2]; bk += 1) for (let bj = 0; bj < bn[1]; bj += 1) for (let bi = 0; bi < bn[0]; bi += 1) {
    const at = (bk * bn[1] + bj) * bn[0] + bi, list = lean[at];
    if (!list) continue;
    for (let k = bk * block; k < Math.min(nz, (bk + 1) * block); k += 1) for (let j = bj * block; j < Math.min(ny, (bj + 1) * block); j += 1) for (let i = bi * block; i < Math.min(nx, (bi + 1) * block); i += 1) {
      values[(k * ny + j) * nx + i] = solid[at] ? solid[at] * reach : beastField(list, min[0] + i * cell, min[1] + j * cell, min[2] + k * cell);
    }
  }

  const made = new Int32Array(nx * ny * nz).fill(-1), position = [], normal = [], index = [];
  const step = [1, nx, nx * ny], corner = new Float64Array(8);
  for (let k = 0; k < nz - 1; k += 1) for (let j = 0; j < ny - 1; j += 1) for (let i = 0; i < nx - 1; i += 1) {
    const at = (k * ny + j) * nx + i;
    let inside = 0;
    for (let c = 0; c < 8; c += 1) { corner[c] = values[at + (c & 1) + (c & 2 ? nx : 0) + (c & 4 ? nx * ny : 0)]; if (corner[c] < 0) inside += 1; }
    if (inside === 0 || inside === 8) continue;
    let x = 0, y = 0, z = 0, n = 0;
    for (let c = 0; c < 8; c += 1) for (const bit of [1, 2, 4]) {
      if (c & bit || (corner[c] < 0) === (corner[c | bit] < 0)) continue;
      const t = corner[c] / (corner[c] - corner[c | bit]);
      x += (c & 1) + (bit === 1 ? t : 0); y += ((c >> 1) & 1) + (bit === 2 ? t : 0); z += ((c >> 2) & 1) + (bit === 4 ? t : 0); n += 1;
    }
    let px = min[0] + (i + x / n) * cell, py = min[1] + (j + y / n) * cell, pz = min[2] + (k + z / n) * cell;
    // Slide onto the true surface and take its true facing, so the skin shades smoothly.
    const e = cell * 0.35, d = field(px, py, pz);
    const gx = field(px + e, py, pz) - field(px - e, py, pz), gy = field(px, py + e, pz) - field(px, py - e, pz), gz = field(px, py, pz + e) - field(px, py, pz - e), g = Math.hypot(gx, gy, gz) || 1;
    const move = beastClamp(d, -cell * 0.5, cell * 0.5);
    px -= (gx / g) * move; py -= (gy / g) * move; pz -= (gz / g) * move;
    made[at] = position.length / 3;
    position.push(px, py, pz); normal.push(gx / g, gy / g, gz / g);
  }
  const quad = (a, b, c, d) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    const P = (i) => [position[i * 3], position[i * 3 + 1], position[i * 3 + 2]];
    const face = beastCross(beastSub(P(c), P(a)), beastSub(P(d), P(b))), out = [normal[a * 3] + normal[c * 3], normal[a * 3 + 1] + normal[c * 3 + 1], normal[a * 3 + 2] + normal[c * 3 + 2]];
    if (beastDot(face, out) < 0) index.push(a, c, b, a, d, c); else index.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k += 1) for (let j = 1; j < ny - 1; j += 1) for (let i = 1; i < nx - 1; i += 1) {
    const at = (k * ny + j) * nx + i, s = values[at] < 0;
    for (let a = 0; a < 3; a += 1) {
      if ((values[at + step[a]] < 0) === s) continue;
      const u = step[(a + 1) % 3], v = step[(a + 2) % 3];
      quad(made[at - u - v], made[at - v], made[at], made[at - u]);
    }
  }
  return { position, normal, index, field, near: (x, y, z) => listAt(x, y, z) || shapes };
}

/* The highest (or furthest) skin along a ray: where spikes and teeth are rooted. */
function beastTouch(field, from, dir, far = 2, fine = 0.012) {
  let t = 0;
  while (t < far) { const p = beastAdd(from, beastMul(dir, t)), d = field(p[0], p[1], p[2]); if (d < 0) return p; t += Math.max(fine, d * 0.6); }
  return null;
}

/* ---------------------------------------------------------------- hard parts: horns, claws, teeth, spikes */

/* A growing bag of triangles with colours and skin weights. */
function beastBag() { return { position: [], normal: [], color: [], uv: [], skinIndex: [], skinWeight: [], skin: [], index: [] }; }
function beastPoint(bag, p, n, color, skin, uv = [0, 0], extra = [0, 0]) {
  bag.position.push(...p); bag.normal.push(...n); bag.color.push(...color); bag.uv.push(...uv); bag.skin.push(...extra);
  if (typeof skin === 'number') { bag.skinIndex.push(skin, 0, 0, 0); bag.skinWeight.push(1, 0, 0, 0); } else { bag.skinIndex.push(...skin.bones); bag.skinWeight.push(...skin.weights); }
  return bag.position.length / 3 - 1;
}
/**
 * A tapering curved tube (horn, claw, tooth, finger, quill): along the points, from radius r0 to r1.
 * flat squashes it into a blade; ridged rings it like a horn. colours run from root to tip.
 */
function beastTube(bag, path, r0, r1, skin, colours, { sides = 7, steps = 8, flat = 1, ridged = 0, up = [1, 0, 0], belly = 0 } = {}) {
  const at = (t) => {
    const n = path.length - 1, i = Math.min(n - 1, Math.floor(t * n)), u = t * n - i;
    const p0 = path[Math.max(0, i - 1)], p1 = path[i], p2 = path[i + 1], p3 = path[Math.min(n, i + 2)];
    return [0, 1, 2].map((a) => 0.5 * (2 * p1[a] + (-p0[a] + p2[a]) * u + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * u * u + (-p0[a] + 3 * p1[a] - 3 * p2[a] + p3[a]) * u * u * u));
  };
  const start = bag.position.length / 3;
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps, p = at(t), tangent = beastUnit(beastSub(at(Math.min(1, t + 0.02)), at(Math.max(0, t - 0.02))));
    let side = beastCross(tangent, up); if (beastLen(side) < 1e-4) side = beastCross(tangent, [0, 1, 0]); side = beastUnit(side);
    const other = beastCross(side, tangent), r = beastMix(r0, r1, t) * (1 + ridged * (i % 2 ? -0.09 : 0.09) * (1 - t));
    const tone = beastLerp(colours[0], colours[1], beastSmooth(0.15, 0.95, t));
    const weights = typeof skin === 'function' ? skin(t) : skin;
    for (let s = 0; s < sides; s += 1) {
      const a = (s / sides) * Math.PI * 2, c = Math.cos(a), sn = Math.sin(a);
      const n = beastUnit(beastAdd(beastMul(side, c * flat), beastMul(other, sn)));
      beastPoint(bag, beastAdd(p, beastAdd(beastMul(side, c * r), beastMul(other, sn * r * flat))), n, tone, weights, [s / sides, t * 4], [belly, 1]);
    }
  }
  for (let i = 0; i < steps; i += 1) for (let s = 0; s < sides; s += 1) {
    const a = start + i * sides + s, b = start + i * sides + ((s + 1) % sides), c = a + sides, d = b + sides;
    bag.index.push(a, b, c, b, d, c);
  }
  // Close the tip.
  const tip = beastPoint(bag, at(1), beastUnit(beastSub(at(1), at(0.95))), colours[1], typeof skin === 'function' ? skin(1) : skin, [0, 4], [belly, 1]);
  for (let s = 0; s < sides; s += 1) bag.index.push(start + steps * sides + s, start + steps * sides + ((s + 1) % sides), tip);
}
function beastBall(bag, centre, radius, skin, color, { rows = 10, cols = 14, squash = [1, 1, 1], paint } = {}) {
  const start = bag.position.length / 3;
  for (let i = 0; i <= rows; i += 1) for (let j = 0; j <= cols; j += 1) {
    const v = (i / rows) * Math.PI, u = (j / cols) * Math.PI * 2, n = [Math.sin(v) * Math.sin(u), Math.cos(v), Math.sin(v) * Math.cos(u)];
    beastPoint(bag, beastAdd(centre, [n[0] * radius * squash[0], n[1] * radius * squash[1], n[2] * radius * squash[2]]), n, paint ? paint(n) : color, skin, [j / cols, i / rows]);
  }
  for (let i = 0; i < rows; i += 1) for (let j = 0; j < cols; j += 1) { const a = start + i * (cols + 1) + j, b = a + cols + 1; bag.index.push(a, b, a + 1, a + 1, b, b + 1); }
}

/* ---------------------------------------------------------------- the kinds */

/*
 * Lengths are metres at scale 1, facing +z, feet at y 0. spine: [z, y, radius] from the tail tip to the skull base;
 * `hips` and `chest` say which entries the legs hang from. legs: joints for one side (hip, knee, ankle, toes).
 */
const BEAST_KINDS = {
  dragon: {
    colours: { body: '#5e1a14', back: '#1c0808', belly: '#b8894e', membrane: '#7a2416', horn: '#b59a6c', eye: '#ffb21e' },
    spine: [[-6.1, 0.62, 0.025], [-5.4, 0.6, 0.07], [-4.6, 0.62, 0.12], [-3.8, 0.78, 0.17], [-3.0, 1.02, 0.24], [-2.2, 1.3, 0.33], [-1.45, 1.54, 0.44], [-0.7, 1.66, 0.54], [0.05, 1.68, 0.55], [0.72, 1.82, 0.62], [1.3, 2.2, 0.42], [1.68, 2.66, 0.34], [2.0, 3.08, 0.3], [2.38, 3.32, 0.29]],
    hips: 7, chest: 9, wide: 0.9, cell: 0.036,
    masses: [{ at: 9, o: [0, -0.14, -0.1], r: [0.56, 0.68, 0.7] }, { at: 8, o: [0, -0.1, 0], r: [0.52, 0.56, 0.75] }, { at: 7, o: [0, 0, 0], r: [0.5, 0.54, 0.6] }, { at: 10, o: [0, -0.16, -0.05], r: [0.34, 0.42, 0.42] }],
    legs: [
      { from: 'hips', joints: [[0.42, 1.55, -0.72], [0.74, 1.0, -0.2], [0.72, 0.5, -0.92], [0.74, 0.14, -0.55]], r: [0.43, 0.23, 0.13, 0.13], toes: 4, toe: 0.44, phase: 0 },
      { from: 'chest', joints: [[0.46, 1.6, 0.8], [0.76, 1.0, 0.48], [0.72, 0.42, 0.82], [0.74, 0.12, 1.02]], r: [0.38, 0.21, 0.13, 0.12], toes: 4, toe: 0.38, phase: 0.25 },
    ],
    wings: { shoulder: [0.36, 2.26, 0.62], elbow: [1.75, 2.72, 0.12], wrist: [3.05, 2.9, 0.82], tips: [[6.3, 2.7, 0.1], [5.7, 2.45, -1.55], [4.2, 2.25, -2.7], [2.4, 2.05, -2.75]], flank: [0.46, 1.98, -0.75], r: 0.19 },
    head: { L: 1.42, W: 0.37, H: 0.66, teeth: 11, horns: 'dragon', cell: 0.018, fang: 1.3 },
    spikes: { size: 0.34, from: 2, to: 13 }, walk: 1.8, run: 6.5,
  },
  wyvern: {
    colours: { body: '#2a4c40', back: '#0e1e1a', belly: '#a8a272', membrane: '#3a5c4e', horn: '#b0a888', eye: '#d8ff3a' },
    spine: [[-5.4, 1.05, 0.025], [-4.7, 0.98, 0.06], [-3.9, 0.98, 0.1], [-3.1, 1.1, 0.14], [-2.4, 1.3, 0.2], [-1.7, 1.52, 0.27], [-1.0, 1.72, 0.36], [-0.35, 1.86, 0.45], [0.2, 2.05, 0.45], [0.7, 2.32, 0.5], [1.12, 2.7, 0.3], [1.36, 3.12, 0.22], [1.62, 3.45, 0.19], [1.98, 3.6, 0.18]],
    hips: 7, chest: 9, wide: 0.88, cell: 0.032,
    masses: [{ at: 9, o: [0, -0.08, -0.05], r: [0.44, 0.55, 0.55] }, { at: 7, o: [0, -0.02, 0], r: [0.42, 0.48, 0.55] }],
    legs: [{ from: 'hips', joints: [[0.36, 1.78, -0.35], [0.6, 1.16, 0.15], [0.56, 0.56, -0.45], [0.58, 0.13, -0.08]], r: [0.4, 0.21, 0.12, 0.12], toes: 3, toe: 0.46, phase: 0 }],
    wings: { shoulder: [0.3, 2.62, 0.62], elbow: [1.65, 3.05, 0.15], wrist: [2.95, 3.2, 0.8], tips: [[6.4, 2.95, 0.15], [5.8, 2.7, -1.5], [4.2, 2.45, -2.6], [2.3, 2.2, -2.5]], flank: [0.36, 2.05, -0.5], r: 0.18 },
    head: { L: 1.16, W: 0.28, H: 0.5, teeth: 10, horns: 'wyvern', cell: 0.015, fang: 1.2 },
    spikes: { size: 0.26, from: 3, to: 13 }, walk: 1.6, run: 6,
  },
  drake: {
    colours: { body: '#4c5530', back: '#1c1f10', belly: '#ab9862', membrane: '#6d5a28', horn: '#ad9a6e', eye: '#ff7a1a' },
    spine: [[-4.6, 0.3, 0.04], [-3.9, 0.34, 0.11], [-3.2, 0.45, 0.19], [-2.5, 0.66, 0.29], [-1.8, 0.95, 0.4], [-1.1, 1.2, 0.54], [-0.45, 1.34, 0.64], [0.3, 1.38, 0.68], [1.0, 1.46, 0.66], [1.55, 1.62, 0.46], [1.95, 1.8, 0.37], [2.3, 1.92, 0.34]],
    hips: 5, chest: 8, wide: 1.02, cell: 0.032,
    masses: [{ at: 8, o: [0, 0.05, -0.05], r: [0.68, 0.72, 0.62] }, { at: 6, o: [0, -0.1, 0], r: [0.66, 0.64, 0.8] }, { at: 5, o: [0, 0, 0], r: [0.56, 0.56, 0.6] }],
    legs: [
      { from: 'hips', joints: [[0.5, 1.15, -1.12], [0.88, 0.72, -0.65], [0.86, 0.36, -1.22], [0.9, 0.13, -0.95]], r: [0.4, 0.22, 0.14, 0.14], toes: 4, toe: 0.34, phase: 0 },
      { from: 'chest', joints: [[0.56, 1.3, 1.05], [0.98, 0.76, 0.76], [0.9, 0.34, 1.06], [0.94, 0.12, 1.25]], r: [0.38, 0.22, 0.14, 0.13], toes: 4, toe: 0.32, phase: 0.25 },
    ],
    head: { L: 1.2, W: 0.42, H: 0.62, teeth: 10, horns: 'drake', cell: 0.017 },
    spikes: { size: 0.42, from: 2, to: 11 }, walk: 1.5, run: 5.5,
  },
  dinosaur: {
    colours: { body: '#6b5236', back: '#2c2016', belly: '#c4ab80', membrane: '#6b5236', horn: '#cdbd98', eye: '#e8a712', stripe: '#2a1c12' },
    spine: [[-5.6, 1.9, 0.025], [-4.8, 1.92, 0.09], [-3.9, 1.98, 0.16], [-3.0, 2.06, 0.25], [-2.1, 2.16, 0.36], [-1.2, 2.24, 0.5], [-0.4, 2.28, 0.64], [0.3, 2.3, 0.66], [0.95, 2.42, 0.58], [1.4, 2.74, 0.42], [1.7, 3.1, 0.38], [1.98, 3.3, 0.36]],
    hips: 6, chest: 8, wide: 0.82, cell: 0.036,
    masses: [{ at: 8, o: [0, -0.16, 0], r: [0.52, 0.66, 0.6] }, { at: 7, o: [0, -0.14, 0], r: [0.54, 0.7, 0.75] }, { at: 6, o: [0, 0, 0], r: [0.55, 0.64, 0.7] }],
    legs: [{ from: 'hips', joints: [[0.46, 2.2, -0.35], [0.66, 1.42, 0.3], [0.6, 0.66, -0.5], [0.62, 0.17, -0.1]], r: [0.52, 0.25, 0.13, 0.13], toes: 3, toe: 0.55, phase: 0 }],
    arms: { joints: [[0.4, 2.12, 1.1], [0.55, 1.74, 1.12], [0.48, 1.62, 1.46], [0.48, 1.56, 1.58]], r: [0.15, 0.085, 0.055, 0.05], claws: 2, claw: 0.16 },
    head: { L: 1.45, W: 0.38, H: 0.78, teeth: 13, horns: 'brow', cell: 0.02, fang: 1.35 },
    spikes: { size: 0.1, from: 3, to: 11 }, stripes: 1.5, walk: 2.2, run: 8,
  },
  raptor: {
    colours: { body: '#8a5a2a', back: '#2a1a10', belly: '#e0cda4', membrane: '#8a5a2a', horn: '#b5a682', eye: '#ffd21c', stripe: '#1f140c', quill: '#7c3420' },
    spine: [[-2.9, 1.16, 0.012], [-2.45, 1.14, 0.045], [-1.95, 1.13, 0.07], [-1.45, 1.13, 0.1], [-0.95, 1.14, 0.14], [-0.5, 1.15, 0.2], [-0.12, 1.17, 0.27], [0.24, 1.2, 0.26], [0.55, 1.3, 0.25], [0.75, 1.52, 0.15], [0.86, 1.76, 0.125], [1.02, 1.93, 0.115]],
    hips: 6, chest: 8, wide: 0.8, cell: 0.017,
    masses: [{ at: 8, o: [0, -0.04, -0.04], r: [0.2, 0.28, 0.3] }, { at: 7, o: [0, -0.05, 0], r: [0.22, 0.3, 0.36] }],
    legs: [{ from: 'hips', joints: [[0.2, 1.12, -0.1], [0.3, 0.74, 0.22], [0.28, 0.36, -0.2], [0.29, 0.07, 0.02]], r: [0.2, 0.085, 0.05, 0.05], toes: 3, toe: 0.24, phase: 0, sickle: true }],
    arms: { joints: [[0.2, 1.18, 0.55], [0.36, 0.93, 0.43], [0.33, 0.9, 0.76], [0.33, 0.85, 0.88]], r: [0.085, 0.05, 0.032, 0.03], claws: 3, claw: 0.14, quills: true },
    head: { L: 0.66, W: 0.13, H: 0.26, teeth: 12, horns: 'crest', cell: 0.0085 },
    spikes: { size: 0.14, from: 8, to: 11, quill: true }, stripes: 3.2, walk: 1.6, run: 8,
  },
  wolf: {
    colours: { body: '#5b5750', back: '#1f1d1d', belly: '#cfc8b6', membrane: '#4a3a34', horn: '#e6ded0', eye: '#ffc21a' },
    spine: [[-1.55, 0.6, 0.04], [-1.3, 0.7, 0.11], [-1.04, 0.83, 0.12], [-0.8, 0.93, 0.09], [-0.56, 0.96, 0.18], [-0.22, 0.95, 0.2], [0.14, 0.95, 0.24], [0.42, 0.99, 0.29], [0.66, 1.15, 0.2], [0.84, 1.34, 0.15], [0.97, 1.43, 0.14]],
    hips: 4, chest: 7, wide: 0.8, cell: 0.016, fur: 0.11,
    masses: [{ at: 7, o: [0, -0.07, -0.04], r: [0.24, 0.34, 0.34] }, { at: 4, o: [0, -0.02, 0.02], r: [0.22, 0.25, 0.28] }, { at: 8, o: [0, -0.03, -0.04], r: [0.19, 0.22, 0.2] }],
    legs: [
      { from: 'hips', joints: [[0.17, 0.9, -0.58], [0.25, 0.56, -0.36], [0.23, 0.29, -0.66], [0.23, 0.07, -0.54]], r: [0.19, 0.075, 0.048, 0.05], toes: 4, toe: 0.13, phase: 0 },
      { from: 'chest', joints: [[0.18, 0.92, 0.46], [0.24, 0.55, 0.34], [0.23, 0.24, 0.46], [0.23, 0.07, 0.53]], r: [0.16, 0.07, 0.048, 0.05], toes: 4, toe: 0.13, phase: 0.25 },
    ],
    head: { L: 0.54, W: 0.155, H: 0.27, teeth: 9, horns: 'ears', cell: 0.0075, fang: 1.6, nose: true },
    walk: 1.4, run: 8,
  },
  giant: {
    colours: { body: '#6f7560', back: '#3d4234', belly: '#9a957c', membrane: '#6f7560', horn: '#cfc3a0', eye: '#7fe8ff' },
    spine: [[0, 2.02, 0.42], [0.02, 2.5, 0.42], [0.04, 3.02, 0.56], [0.1, 3.5, 0.5], [0.2, 3.82, 0.26], [0.28, 4.02, 0.24]],
    hips: 0, chest: 3, wide: 1.25, cell: 0.036,
    masses: [{ at: 2, o: [0.3, 0.2, 0.16], r: [0.4, 0.36, 0.3], both: true }, { at: 3, o: [0.5, 0, -0.04], r: [0.4, 0.34, 0.36], both: true }, { at: 2, o: [0, -0.02, -0.14], r: [0.66, 0.6, 0.42] }, { at: 1, o: [0, -0.02, 0.1], r: [0.5, 0.5, 0.42] }, { at: 0, o: [0, 0.04, -0.02], r: [0.52, 0.34, 0.4] }],
    legs: [{ from: 'hips', joints: [[0.36, 2.0, 0], [0.46, 1.12, 0.14], [0.48, 0.3, -0.06], [0.5, 0.14, 0.24]], r: [0.36, 0.23, 0.18, 0.17], toes: 4, toe: 0.3, phase: 0 }],
    arms: { joints: [[0.78, 3.46, 0.04], [1.15, 2.6, -0.04], [1.28, 1.82, 0.16], [1.3, 1.52, 0.24]], r: [0.32, 0.22, 0.17, 0.19], claws: 4, claw: 0.2, fists: true },
    head: { L: 0.66, W: 0.37, H: 0.68, teeth: 6, horns: 'giant', cell: 0.017, short: true },
    spikes: { size: 0.3, from: 1, to: 3, rock: true }, walk: 1.6, run: 4.5,
  },
  spider: {
    colours: { body: '#231a1c', back: '#0c090b', belly: '#4a2a24', membrane: '#8e1020', horn: '#140c0e', eye: '#ff2a18', stripe: '#a8200f' },
    spine: [[-1.5, 1.0, 0.1], [-1.0, 1.05, 0.48], [-0.5, 0.9, 0.14], [0.05, 0.86, 0.32], [0.45, 0.88, 0.26]],
    hips: 2, chest: 3, wide: 1.1, cell: 0.022, fur: 0.085, spider: true,
    masses: [{ at: 1, o: [0, 0.02, -0.04], r: [0.62, 0.55, 0.72] }, { at: 3, o: [0, 0, 0.04], r: [0.38, 0.27, 0.46] }],
    legs: [0, 1, 2, 3].map((i) => ({
      from: 'chest',
      joints: [[0.26, 0.84, 0.36 - i * 0.2], [[0.95, 1.12, 1.12, 0.98][i], [1.62, 1.55, 1.5, 1.6][i], [1.0, 0.45, -0.2, -0.85][i]], [[1.45, 1.8, 1.82, 1.45][i], 0.72, [1.62, 0.68, -0.34, -1.4][i]], [[1.62, 2.08, 2.1, 1.66][i], 0.03, [2.0, 0.8, -0.45, -1.82][i]]],
      r: [0.14, 0.085, 0.06, 0.018], toes: 0, phase: [0, 0.5, 0, 0.5][i],
    })),
    head: { L: 0.4, W: 0.24, H: 0.3, horns: 'spider', cell: 0.012 },
    walk: 1.4, run: 5,
  },
};

/* Which names mean which kind. */
function beastKind(kind) {
  const k = String(kind || '').toLowerCase();
  if (BEAST_KINDS[k]) return k;
  const also = { trex: 'dinosaur', 't-rex': 'dinosaur', tyrannosaurus: 'dinosaur', dino: 'dinosaur', velociraptor: 'raptor', warg: 'wolf', direwolf: 'wolf', dog: 'wolf', troll: 'giant', golem: 'giant', ogre: 'giant', tarantula: 'spider', lizard: 'drake', serpent: 'wyvern' };
  return also[k] || 'dragon';
}

/*
 * The skeleton and the shapes of one kind, with no three.js: { kind, spec, joints: [{ name, at, parent }], shapes,
 * spine: [joint ids], tail, neck, head, legs: [{ ids, side, phase, joints, ground }], arms, wings }.
 */
function beastPlan(kind = 'dragon', seed = 1) {
  const name = beastKind(kind), spec = BEAST_KINDS[name], random = beastDice(seed + 3);
  const vary = () => 0.94 + random() * 0.12;
  const joints = [], shapes = [];
  const joint = (label, at, parent) => { joints.push({ name: label, at, parent }); return joints.length - 1; };
  const points = spec.spine.map(([z, y, r]) => ({ at: [0, y, z], r: r * vary() }));
  const hips = spec.hips, chest = spec.chest, last = points.length - 1;
  // The hips are the root: the spine runs forwards from them to the head and backwards to the tail tip.
  const ids = new Array(points.length);
  ids[hips] = joint('hips', points[hips].at, -1);
  for (let i = hips + 1; i <= last; i += 1) ids[i] = joint(i <= chest ? `spine${i - hips}` : i === last ? 'head' : `neck${i - chest}`, points[i].at, ids[i - 1]);
  for (let i = hips - 1; i >= 0; i -= 1) ids[i] = joint(`tail${hips - i}`, points[i].at, ids[i + 1]);
  const giant = name === 'giant';
  for (let i = 0; i < last; i += 1) {
    // A forward segment turns with its rear joint; a tail segment with its front joint.
    const bone = i >= hips ? ids[i] : ids[i + 1];
    shapes.push(beastLimb(points[i].at, points[i + 1].at, points[i].r, points[i + 1].r, bone, { wide: spec.spider ? 1 : spec.wide * (i < hips - 2 ? 0.85 : 1), k: Math.min(points[i].r, points[i + 1].r) * 0.5 + 0.02 }));
  }
  for (const m of spec.masses || []) for (const s of m.both ? [-1, 1] : [1]) shapes.push(beastMass(beastAdd(points[m.at].at, [m.o[0] * s, m.o[1], m.o[2]]), m.r, ids[m.at], {}));

  let group = 1;
  const side = (p, s) => [p[0] * s, p[1], p[2]];
  const legs = [], arms = [];
  spec.legs.forEach((leg, pair) => {
    for (const s of [1, -1]) {
      const at = leg.joints.map((p) => side(p, s)), parent = ids[leg.from === 'hips' ? hips : chest], g = group++;
      const chain = [];
      at.forEach((p, i) => chain.push(joint(`leg${pair}${s > 0 ? 'L' : 'R'}${i}`, p, i ? chain[i - 1] : parent)));
      const [r0, r1, r2, r3] = leg.r, [hip, knee, ankle, foot] = at, k = 0.05;
      if (spec.spider) {
        shapes.push(beastLimb(hip, knee, r0 * 0.8, r1, chain[0], { group: g, k }), beastMass(beastLerp(hip, knee, 0.55), [r1 * 1.15, r1 * 1.15, r1 * 1.15], chain[0], { group: g }), beastMass(knee, [r0 * 0.75, r0 * 0.75, r0 * 0.75], chain[1], { group: g }),
          beastLimb(knee, ankle, r1 * 0.92, r2, chain[1], { group: g, k }), beastMass(ankle, [r2 * 1.35, r2 * 1.35, r2 * 1.35], chain[2], { group: g }), beastLimb(ankle, foot, r2 * 0.95, r3 * 1.4, chain[2], { group: g, k }));
      } else {
        const thigh = beastLerp(hip, knee, 0.34);
        shapes.push(
          // The big muscle high on the leg reaches into the body; the lower leg is lean with a clear joint.
          beastMass(beastAdd(thigh, [-s * r0 * 0.12, r0 * 0.12, 0]), [r0 * 0.66, r0 * 1.3, r0 * 0.95], chain[0], { group: g, k: r0 * 0.5 }),
          beastLimb(hip, knee, r0 * 0.78, r1 * 0.95, chain[0], { group: g, k: r1 * 0.6 }),
          beastMass(knee, [r1, r1 * 1.05, r1 * 1.05], chain[1], { group: g, k: 0.03 }),
          beastLimb(knee, ankle, r1 * 0.92, r2 * 0.92, chain[1], { group: g, k: r2 * 0.5 }),
          beastMass(beastLerp(knee, ankle, 0.26), [r1 * 0.82, r1 * 1.35, r1 * 0.95], chain[1], { group: g }),
          beastMass(ankle, [r2 * 1.12, r2 * 1.12, r2 * 1.12], chain[2], { group: g, k: 0.03 }),
          beastLimb(ankle, foot, r2 * 0.95, r3, chain[2], { group: g, k: r3 * 0.5 }),
          beastMass(foot, [r3 * 1.25, r3 * 0.95, r3 * 1.3], chain[3], { group: g }),
        );
        for (let t = 0; t < leg.toes; t += 1) {
          const f = leg.toes > 1 ? t / (leg.toes - 1) - 0.5 : 0, yaw = f * 1.25 + s * 0.06, long = leg.toe * (1 - Math.abs(f) * 0.35);
          const mid = [foot[0] + Math.sin(yaw) * long * 0.55, foot[1] * 0.85, foot[2] + Math.cos(yaw) * long * 0.55], end = [foot[0] + Math.sin(yaw) * long, r3 * 0.45, foot[2] + Math.cos(yaw) * long];
          shapes.push(beastLimb(foot, mid, r3 * 0.6, r3 * 0.5, chain[3], { group: g, k: 0.02 }), beastLimb(mid, end, r3 * 0.54, r3 * 0.3, chain[3], { group: g, k: 0.015 }), beastMass(mid, [r3 * 0.55, r3 * 0.6, r3 * 0.6], chain[3], { group: g }));
        }
      }
      // Ground legs: the spider's eight and every foot listed under legs.
      const lr = leg.phase + (s < 0 ? 0.5 : 0);
      legs.push({ ids: chain, side: s, pair, phase: lr % 1, joints: at, leg });
    }
  });
  if (spec.arms) for (const s of [1, -1]) {
    const at = spec.arms.joints.map((p) => side(p, s)), g = group++, chain = [];
    at.forEach((p, i) => chain.push(joint(`arm${s > 0 ? 'L' : 'R'}${i}`, p, i ? chain[i - 1] : ids[chest])));
    const [r0, r1, r2, r3] = spec.arms.r, [a, b, c, d] = at;
    shapes.push(beastMass(beastLerp(a, b, 0.25), [r0 * 0.9, r0 * 1.25, r0 * 1.0], chain[0], { group: g }), beastLimb(a, b, r0, r1, chain[0], { group: g }), beastMass(b, [r1, r1, r1], chain[1], { group: g }),
      beastLimb(b, c, r1, r2, chain[1], { group: g }), beastMass(beastLerp(b, c, giant ? 0.55 : 0.3), [r1 * 1.05, r1 * 1.3, r1 * 1.05], chain[1], { group: g }), beastLimb(c, d, r2, r3, chain[2], { group: g }), beastMass(d, [r3, r3 * 1.1, r3], chain[3], { group: g }));
    for (let t = 0; t < spec.arms.claws; t += 1) {
      const f = t / Math.max(1, spec.arms.claws - 1) - 0.5, tip = beastAdd(d, [f * r3 * 1.8, -r3 * 1.0, r3 * 1.1]);
      shapes.push(beastLimb(d, tip, r3 * 0.42, r3 * 0.24, chain[3], { group: g, k: 0.01 }));
    }
    arms.push({ ids: chain, side: s, joints: at });
  }

  const wings = [];
  if (spec.wings) for (const s of [1, -1]) {
    const w = spec.wings, shoulder = side(w.shoulder, s), elbow = side(w.elbow, s), wrist = side(w.wrist, s);
    const a = joint(`wing${s}a`, shoulder, ids[chest]), b = joint(`wing${s}b`, elbow, a), c = joint(`wing${s}c`, wrist, b);
    const fingers = w.tips.map((t, i) => {
      const tip = side(t, s), mid = beastAdd(beastLerp(wrist, tip, 0.52), [0, 0.2 - i * 0.02, 0.12]);
      const one = joint(`wing${s}f${i}`, wrist, c), two = joint(`wing${s}f${i}m`, mid, one);
      return { ids: [one, two], mid, tip };
    });
    // The shoulder muscle that drives the wing is part of the body.
    shapes.push(beastLimb(beastLerp(shoulder, points[chest].at, 0.55), beastLerp(shoulder, elbow, 0.22), w.r * 1.35, w.r * 0.9, a, { group: group++, k: 0.1 }));
    wings.push({ side: s, ids: [a, b, c], shoulder, elbow, wrist, fingers, flank: side(w.flank, s), r: w.r });
  }
  return { kind: name, spec, joints, shapes, ids, points, legs, arms, wings, hips, chest, head: ids[last] };
}

/* ---------------------------------------------------------------- the head: skull, jaws, eyes, horns */

/* Shapes of the skull and lower jaw, placed at the head joint. */
function beastSkull(plan) {
  const { spec, head } = plan, h = spec.head, { L, W, H } = h, o = plan.points[plan.points.length - 1].at, at = (x, y, z) => [o[0] + x, o[1] + y, o[2] + z];
  const jawAt = at(0, -H * 0.12, L * 0.16), jaw = plan.joints.push({ name: 'jaw', at: jawAt, parent: head }) - 1;
  const up = [], low = [], short = h.short, lip = -H * 0.16;
  const k = H * 0.09, both = (f) => { f(1); f(-1); };
  up.push(
    beastMass(at(0, H * 0.06, L * 0.2), [W * 0.95, H * 0.42, L * 0.3], head, { k }),
    beastLimb(at(0, -H * 0.04, -L * 0.14), at(0, 0, L * 0.18), H * 0.4, H * 0.37, head, { k: H * 0.2, wide: 0.9 }),
    beastLimb(at(0, H * 0.03, L * 0.3), at(0, short ? -H * 0.02 : -H * 0.04, L * (short ? 0.62 : 0.88)), H * 0.27, H * (short ? 0.22 : 0.17), head, { k, wide: W / H * 1.35 }),
    // The bridge of the nose and the swelling at its tip.
    beastLimb(at(0, H * 0.2, L * 0.34), at(0, H * 0.08, L * (short ? 0.68 : 0.84)), H * 0.1, H * 0.085, head, { k }),
    beastMass(at(0, H * 0.015, L * (short ? 0.62 : 0.89)), [W * 0.42, H * 0.19, L * 0.11], head, { k }),
  );
  both((s) => {
    up.push(
      beastLimb(at(s * W * 0.34, H * 0.33, L * 0.52), at(s * W * 0.78, H * 0.37, L * 0.29), H * 0.07, H * 0.115, head, { k: H * 0.05 }),
      beastLimb(at(s * W * 0.78, H * 0.37, L * 0.29), at(s * W * 0.82, H * 0.24, L * 0.06), H * 0.11, H * 0.055, head, { k: H * 0.05 }),
      beastMass(at(s * W * 0.68, -H * 0.02, L * 0.19), [W * 0.34, H * 0.22, L * 0.18], head, { k }),
      beastLimb(at(s * W * 0.6, -H * 0.04, L * 0.3), at(s * W * 0.22, -H * 0.06, L * (short ? 0.58 : 0.88)), H * 0.085, H * 0.06, head, { k: H * 0.05 }),
      beastMass(at(s * W * 0.84, H * 0.17, L * 0.37), [H * 0.135, H * 0.115, H * 0.17], head, { sub: true, k: H * 0.05 }),
      beastMass(at(s * W * 0.22, H * 0.11, L * (short ? 0.7 : 0.95)), [H * 0.05, H * 0.045, H * 0.085], head, { sub: true, k: 0.012 }),
    );
    low.push(
      beastLimb(at(s * W * 0.66, -H * 0.2, L * 0.17), at(s * W * 0.2, -H * 0.3, L * (short ? 0.6 : 0.82)), H * 0.14, H * 0.085, jaw, { k }),
      beastMass(at(s * W * 0.56, -H * 0.19, L * 0.17), [W * 0.28, H * 0.21, L * 0.13], jaw, { k }),
    );
  });
  low.push(
    beastLimb(at(0, -H * 0.27, L * 0.24), at(0, -H * 0.27, L * (short ? 0.58 : 0.83)), H * 0.12, H * 0.09, jaw, { k, wide: W / H * 1.7 }),
    // The floor of the mouth is flat, so the two halves close along one line.
    beastBlock(at(0, lip + H * 0.5 - H * 0.025, L * 0.62), [W * 1.4, H * 0.5, L * 0.5], H * 0.03, jaw),
  );
  // The mouth: everything under the lip line, in front of the hinge, is the lower jaw's.
  up.push(beastBlock(at(0, lip - H * 0.5, L * 0.78), [W * 1.5, H * 0.5, L * 0.56], H * 0.08, head));
  return { up, low, jaw, jawAt, lip: o[1] + lip, o };
}

/* ---------------------------------------------------------------- skin detail */

/*
 * A tile of skin relief: red is height, green is a tone for each scale. kind: scales, hide (cracked), fur or chitin.
 */
function beastSkinMap(kind, seed = 1, size = 256) {
  const data = new Uint8Array(size * size * 4), cells = kind === 'hide' ? 9 : kind === 'chitin' ? 22 : 12;
  const random = beastDice(seed), spot = [];
  for (let i = 0; i < cells * cells; i += 1) spot.push([random(), random(), random()]);
  const cellAt = (i, j) => spot[((j % cells) + cells) % cells * cells + (((i % cells) + cells) % cells)];
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const u = (x / size) * cells, v = (y / size) * cells;
    let height = 0, tone = 0.5;
    if (kind === 'fur') {
      const streak = beastHash(Math.floor(x / 2 + Math.sin(y * 0.11) * 1.5), Math.floor(y / 14 + beastHash(x >> 1, 3, seed) * 4), seed);
      height = 0.3 + streak * 0.7; tone = beastHash(x >> 1, y >> 4, seed + 2);
    } else if (kind === 'scales') {
      // Overlapping shields, pointing along u; the nearer row lies over the next.
      let best = -1;
      for (let dj = -1; dj <= 1; dj += 1) for (let di = -2; di <= 1; di += 1) {
        const i = Math.floor(u) + di, j = Math.floor(v) + dj, c = cellAt(i, j);
        const cx = i + 0.5 + (((j % 2) + 2) % 2) * 0.5 + (c[0] - 0.5) * 0.24, cy = j + 0.5 + (c[1] - 0.5) * 0.24;
        const dx = (u - cx) / 1.02, dy = (v - cy) / 0.68, d = dx * dx + Math.abs(dy) ** 2.2 + Math.max(0, dx) * Math.abs(dy);
        if (d >= 1) continue;
        const rank = i * 2 + (((j % 2) + 2) % 2);
        if (rank > best) {
          best = rank;
          const rim = Math.sqrt(1 - d), keel = Math.max(0, 1 - Math.abs(dy) * 5) * 0.14 * beastSmooth(-0.2, 0.5, dx);
          height = beastClamp(0.22 + rim * 0.45 + beastSmooth(-1, 0.6, -dx) * 0.22 + keel);
          tone = c[2];
        }
      }
      if (best < 0) height = 0.05;
    } else {
      let first = 9, second = 9, t = 0.5;
      for (let dj = -1; dj <= 1; dj += 1) for (let di = -1; di <= 1; di += 1) {
        const i = Math.floor(u) + di, j = Math.floor(v) + dj, c = cellAt(i, j), d = Math.hypot(u - i - 0.15 - c[0] * 0.7, v - j - 0.15 - c[1] * 0.7);
        if (d < first) { second = first; first = d; t = c[2]; } else if (d < second) second = d;
      }
      height = beastClamp(beastSmooth(0, kind === 'hide' ? 0.16 : 0.3, second - first) * (0.75 + (1 - first) * 0.3) + (beastHash(x, y, seed) - 0.5) * 0.1);
      tone = t;
    }
    const i = (y * size + x) * 4;
    data[i] = height * 255; data[i + 1] = tone * 255; data[i + 2] = 0; data[i + 3] = 255;
  }
  return data;
}

function beastTexture(THREE, data, size) {
  const t = new THREE.DataTexture(data, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/*
 * The hide: standard lit material, plus scales wrapped on from three sides (so no seams), bands across the belly,
 * relief from the same height, a soft rim of sky light and a flash when hit.
 */
function beastHide(THREE, map, { repeat = 3, depth = 0.014, roughness = 0.55, metalness = 0.12, plates = 6, rim = '#88a0c0' } = {}) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness });
  const uniforms = { beastMap: { value: map }, beastRepeat: { value: repeat }, beastDepth: { value: depth }, beastPlates: { value: plates }, beastRim: { value: new THREE.Color(rim) }, beastFlash: { value: 0 } };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 beastSkin; varying vec3 vRest; varying vec3 vRestN; varying vec2 vSkin;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position; vRestN = normal; vSkin = beastSkin;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vRest; varying vec3 vRestN; varying vec2 vSkin;
uniform sampler2D beastMap; uniform float beastRepeat, beastDepth, beastPlates, beastFlash; uniform vec3 beastRim;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
vec3 bw = pow(abs(normalize(vRestN)), vec3(4.0)); bw /= bw.x + bw.y + bw.z;
vec3 q = vRest * beastRepeat;
vec2 skinS = texture2D(beastMap, vec2(-q.z, q.y)).rg * bw.x + texture2D(beastMap, vec2(-q.z, q.x + 0.37)).rg * bw.y + texture2D(beastMap, vec2(-q.y, q.x + 0.61)).rg * bw.z;
float wide = texture2D(beastMap, (vec2(-q.z, q.y) * bw.x + vec2(-q.z, q.x) * (bw.y + bw.z)) * 0.21).g;
float band = fract((vRest.z + vRest.y * 0.82) * beastPlates);
float plate = smoothstep(0.0, 0.16, band) * (1.0 - 0.45 * band) * (0.9 + 0.1 * skinS.r);
float belly = clamp(vSkin.x, 0.0, 1.0);
float relief = mix(skinS.r, plate, belly);
relief = mix(relief, 0.6, clamp(vSkin.y, 0.0, 1.0));
diffuseColor.rgb *= mix(0.42, 1.22, relief) * (0.82 + 0.36 * mix(skinS.g, 0.5, belly)) * (0.86 + 0.28 * wide);`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * (1.35 - 0.6 * relief), 0.12, 1.0);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
  float det = dot(sx, r1) * faceDirection, high = relief * beastDepth * (1.0 - clamp(vSkin.y, 0.0, 1.0) * 0.8);
  normal = normalize(abs(det) * normal - sign(det) * (dFdx(high) * r1 + dFdy(high) * r2)); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ float edge = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 3.0);
  totalEmissiveRadiance += beastRim * edge * 0.14 + vec3(1.0, 0.25, 0.1) * beastFlash; }`);
  };
  material.customProgramCacheKey = () => 'beast-hide';
  material.userData.uniforms = uniforms;
  return material;
}

/* A thin wing skin: veins and wrinkles, and light coming through when the sun is behind it. */
function beastMembrane(THREE, map, sun) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.05, side: THREE.DoubleSide, map });
  const uniforms = { beastSun: { value: new THREE.Vector3(...sun).normalize() }, beastFlash: { value: 0 } };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 beastSun; uniform float beastFlash;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
{ vec3 through = normalize((viewMatrix * vec4(beastSun, 0.0)).xyz);
  float glow = pow(clamp(dot(-normalize(vViewPosition), through) * 0.5 + 0.5, 0.0, 1.0), 2.0);
  float thin = smoothstep(0.35, 1.0, diffuseColor.g / max(0.001, vColor.g));
  totalEmissiveRadiance += diffuseColor.rgb * vec3(1.6, 0.8, 0.5) * (0.06 + 0.85 * glow) * thin + vec3(1.0, 0.25, 0.1) * beastFlash; }`);
  };
  material.customProgramCacheKey = () => 'beast-membrane';
  material.userData.uniforms = uniforms;
  return material;
}

/* Veins branching from the arm out to the trailing edge, on white, so vertex colour gives the hue. */
function beastVeins(THREE, seed) {
  const size = 512, c = Object.assign(globalThis.document.createElement('canvas'), { width: size, height: size }), g = c.getContext('2d'), random = beastDice(seed + 11);
  g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, size, size);
  for (let i = 0; i < 1400; i += 1) { const x = random() * size, y = random() * size, r = 3 + random() * 14; g.fillStyle = `rgba(${random() < 0.5 ? '255,255,255' : '80,60,60'},${0.04 + random() * 0.1})`; g.beginPath(); g.ellipse(x, y, r, r * (0.4 + random() * 0.6), random() * 3, 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(70,30,30,0.55)'; g.lineCap = 'round';
  const vein = (x, y, a, long, wide) => {
    if (wide < 0.6 || long < 12) return;
    const nx = x + Math.cos(a) * long, ny = y + Math.sin(a) * long;
    g.lineWidth = wide; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a - 0.3) * long * 0.6, y + Math.sin(a - 0.3) * long * 0.6, nx, ny); g.stroke();
    vein(nx, ny, a - 0.35 - random() * 0.3, long * 0.74, wide * 0.66); vein(nx, ny, a + 0.25 + random() * 0.35, long * 0.7, wide * 0.6);
  };
  for (let i = 0; i < 9; i += 1) vein(random() * size, 0, Math.PI / 2 + (random() - 0.5), 120 + random() * 60, 5);
  // Fine creases across the skin.
  g.strokeStyle = 'rgba(60,30,30,0.16)'; g.lineWidth = 1;
  for (let i = 0; i < 240; i += 1) { const x = random() * size, y = random() * size; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 18, y + (random() - 0.5) * 10, x + 30 + random() * 26, y + (random() - 0.5) * 16); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

function beastGeometry(THREE, bag) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(bag.position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(bag.normal, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(bag.color, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(bag.uv, 2));
  g.setAttribute('beastSkin', new THREE.Float32BufferAttribute(bag.skin, 2));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(bag.skinIndex, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(bag.skinWeight, 4));
  g.setIndex(bag.index);
  return g;
}

/* ---------------------------------------------------------------- painting the sculpted skin */

/* Adds a sculpted surface to a bag, with skin weights and colour: darker back, banded belly, mottling, soft shade. */
function beastPaint(bag, surface, plan, tones, { mouth, upper, soft = 0.07, bone, ground = true } = {}) {
  const { position, normal, field } = surface, start = bag.position.length / 3, spec = plan.spec;
  const tall = plan.points[plan.chest].at[1];
  for (let i = 0; i < position.length; i += 3) {
    const x = position[i], y = position[i + 1], z = position[i + 2], nx = normal[i], ny = normal[i + 1], nz = normal[i + 2];
    const skin = beastWeigh(surface.near(x, y, z), x, y, z, soft);
    if (bone !== undefined) { skin.bones = [bone, 0, 0, 0]; skin.weights = [1, 0, 0, 0]; }
    // How hidden this spot is: skin in creases and between limbs gets less sky.
    let open = 0, weight = 0;
    for (const [far, w] of [[soft * 0.8, 0.5], [soft * 2, 0.32], [soft * 4, 0.18]]) { open += beastClamp(field(x + nx * far, y + ny * far, z + nz * far) / far) * w; weight += w; }
    const shade = 0.45 + 0.55 * beastClamp(open / weight);
    const mottle = beastNoise(x * 3.1, y * 3.1, z * 3.1) * 0.6 + beastNoise(x * 9, y * 9, z * 9) * 0.4;
    // Under the body, the throat and the tail; never on the outside of the legs.
    const onTrunk = skin.group === 0;
    const forward = beastSmooth(tall - 0.1, tall + 0.5, y) * 0.85;
    let belly = onTrunk ? beastSmooth(0.28, 0.72, -ny * (1 - forward * 0.45) + nz * forward - Math.abs(nx) * 0.34) : beastSmooth(0.55, 0.95, -nx * Math.sign(x || 1)) * 0.3;
    if (spec.fur) belly = onTrunk ? beastSmooth(0.0, 0.8, -ny + nz * 0.2) : belly;
    let colour = beastLerp(tones.body, tones.back, beastClamp(beastSmooth(0.35, 0.95, ny) * 0.85 + beastSmooth(0.45, 0.75, beastNoise(x * 1.3, y * 1.3, z * 1.3)) * 0.45));
    if (spec.stripes && tones.stripe && ny > -0.35) {
      const line = Math.sin(z * spec.stripes * 4 + beastNoise(x * 2, y * 2, z * 2) * 3.4);
      colour = beastLerp(colour, tones.stripe, beastSmooth(0.35, 0.75, line) * beastSmooth(-0.3, 0.5, ny) * 0.85);
    }
    if (plan.kind === 'spider' && tones.stripe && z < -0.55 && ny > 0.4) {
      const mark = beastSmooth(0.16, 0.05, Math.abs(Math.abs(x) - 0.1 - 0.16 * Math.abs(Math.sin(z * 7))));
      colour = beastLerp(colour, tones.stripe, mark * 0.9);
    }
    colour = beastLerp(colour, tones.belly, belly * (spec.fur ? 0.9 : 1));
    // Rust bands at the spider's leg joints.
    if (plan.kind === 'spider' && tones.stripe && skin.group) {
      let band = 0;
      for (const leg of plan.legs) for (const j of [1, 2]) band = Math.max(band, beastSmooth(0.15, 0.08, Math.hypot(x - leg.joints[j][0], y - leg.joints[j][1], z - leg.joints[j][2])));
      colour = beastLerp(colour, tones.stripe, band * 0.35);
    }
    // Moss on the giant's shoulders and crown.
    if (plan.kind === 'giant') colour = beastLerp(colour, [0.045, 0.085, 0.012], beastSmooth(0.2, 0.75, ny) * beastSmooth(0.42, 0.62, beastNoise(x * 3.4, y * 3.4, z * 3.4)));
    // Hands and feet darken towards the ground.
    if (ground) colour = beastLerp(colour, tones.back, beastSmooth(tall * 0.3, 0.02, y) * 0.55);
    let wet = 0;
    if (mouth !== undefined) {
      const L = spec.head.L, o = mouth.o, inside = z - o[2] > L * 0.2 && Math.abs(x) < spec.head.W * 0.95;
      if (inside && (upper ? ny < -0.55 && y < mouth.lip + spec.head.H * 0.14 : ny > 0.55 && y > mouth.lip - spec.head.H * 0.14)) {
        colour = beastLerp(tones.mouth, tones.gum, beastSmooth(0.45, 0.85, Math.abs(x) / spec.head.W)); wet = 1; belly = 0;
      }
    }
    const t = shade * (0.78 + mottle * 0.44);
    beastPoint(bag, [x, y, z], [nx, ny, nz], [colour[0] * t, colour[1] * t, colour[2] * t], skin, [z, y], [spec.fur || wet ? 0 : belly, wet]);
  }
  for (const i of surface.index) bag.index.push(start + i);
}

/* Tufts of hair lying back along the skin, each a thin curved blade that moves with what is under it. */
function beastFur(bag, from, count, long, seed, { spread = 1, colour2 } = {}) {
  const random = beastDice(seed + 29), source = from.position.length / 3;
  // Area weighted: triangles are all about one size, so a random triangle is a random spot.
  const faces = from.index.length / 3;
  for (let n = 0; n < count && faces; n += 1) {
    const f = Math.floor(random() * faces) * 3, a = from.index[f], b = from.index[f + 1], c = from.index[f + 2], u = random() * 0.5, v = random() * 0.5;
    if (a >= source) continue;
    const mix = (list, k) => list[a * k.n + k.o] * (1 - u - v) + list[b * k.n + k.o] * u + list[c * k.n + k.o] * v;
    const p = [0, 1, 2].map((o) => mix(from.position, { n: 3, o })), nor = beastUnit([0, 1, 2].map((o) => mix(from.normal, { n: 3, o }))), col = [0, 1, 2].map((o) => mix(from.color, { n: 3, o }));
    const skin = { bones: from.skinIndex.slice(a * 4, a * 4 + 4), weights: from.skinWeight.slice(a * 4, a * 4 + 4) };
    // Hair flows from nose to tail and down the legs.
    let flow = beastSub([0, -0.45, -1], beastMul(nor, beastDot([0, -0.45, -1], nor)));
    flow = beastUnit(flow);
    const across = beastUnit(beastCross(flow, nor)), length = long * (0.55 + random() * 0.9) * (p[2] > -0.6 && p[1] > 0.95 && p[2] < 0.9 ? 1.35 : p[2] < -0.85 ? 1.9 : 1) * (p[1] < 0.5 ? 0.45 : 1);
    const lift = (0.16 + random() * 0.34) * spread, wide = long * 0.075;
    const mid = beastAdd(p, beastAdd(beastMul(flow, length * 0.52), beastMul(nor, length * lift * 0.75))), tip = beastAdd(p, beastAdd(beastMul(flow, length), beastMul(nor, length * lift)));
    const bright = 0.85 + random() * 0.4, tone = beastMul(colour2 && random() < 0.25 ? colour2 : col, bright), root = beastMul(col, 0.8), up = beastUnit(beastAdd(nor, beastMul(flow, -0.2)));
    const i0 = beastPoint(bag, beastAdd(p, beastMul(across, wide)), up, root, skin, [0, 0], [0, 1]), i1 = beastPoint(bag, beastAdd(p, beastMul(across, -wide)), up, root, skin, [0, 0], [0, 1]);
    const i2 = beastPoint(bag, beastAdd(mid, beastMul(across, wide * 0.7)), up, tone, skin, [0, 0], [0, 1]), i3 = beastPoint(bag, beastAdd(mid, beastMul(across, -wide * 0.7)), up, tone, skin, [0, 0], [0, 1]);
    const i4 = beastPoint(bag, tip, up, beastMul(tone, 1.15), skin, [0, 0], [0, 1]);
    bag.index.push(i0, i1, i2, i1, i3, i2, i2, i3, i4);
  }
}

/* ---------------------------------------------------------------- building one creature's meshes */

/* The wing arm and finger bones as tubes, and the skin stretched between them. */
function beastWing(plan, wing, hard, thin, tones) {
  const s = wing.side, [a, b, c] = wing.ids, r = wing.r;
  const blend = (one, two, k) => (k <= 0 ? one : k >= 1 ? two : { bones: [one, two, 0, 0], weights: [1 - k, k, 0, 0] });
  const hideTone = [beastMul(tones.body, 0.8), beastMul(tones.body, 0.55)];
  // Upper arm and forearm with their muscles.
  beastTube(hard, [wing.shoulder, beastLerp(wing.shoulder, wing.elbow, 0.5), wing.elbow], r, r * 0.55, (t) => (t > 0.85 ? blend(a, b, (t - 0.85) * 3.3) : a), [beastMul(tones.body, 0.85), beastMul(tones.body, 0.7)], { sides: 12, steps: 12 });
  beastTube(hard, [wing.elbow, beastLerp(wing.elbow, wing.wrist, 0.45), wing.wrist], r * 0.62, r * 0.36, (t) => (t < 0.15 ? blend(a, b, 0.5 + t * 3.3) : t > 0.88 ? blend(b, c, (t - 0.88) * 4) : b), hideTone, { sides: 10, steps: 10 });
  beastBall(hard, wing.elbow, r * 0.52, blend(a, b, 0.5), beastMul(tones.body, 0.55));
  beastBall(hard, wing.wrist, r * 0.36, c, beastMul(tones.body, 0.5));
  // A thumb claw at the wrist.
  const thumb = beastAdd(wing.wrist, [s * 0.08, 0.02, 0.34]);
  beastTube(hard, [wing.wrist, thumb, beastAdd(thumb, [s * 0.02, -0.14, 0.14])], r * 0.2, 0.006, c, [tones.horn, beastMul(tones.horn, 0.45)], { sides: 7 });
  for (const f of wing.fingers) {
    const [one, two] = f.ids, knuckle = beastLerp(wing.wrist, f.mid, 0.5);
    beastTube(hard, [wing.wrist, knuckle, f.mid], r * 0.3, r * 0.17, (t) => (t > 0.85 ? blend(one, two, (t - 0.85) * 3.3) : one), hideTone, { sides: 7, steps: 8 });
    beastBall(hard, f.mid, r * 0.16, blend(one, two, 0.5), beastMul(tones.body, 0.45), { rows: 6, cols: 8 });
    beastTube(hard, [f.mid, beastLerp(f.mid, f.tip, 0.5), f.tip], r * 0.18, 0.008, (t) => (t < 0.12 ? blend(one, two, 0.5 + t * 4) : two), [hideTone[1], beastMul(tones.body, 0.4)], { sides: 6, steps: 8 });
  }
  // Skin between neighbouring struts. A strut is a path from the wrist (or shoulder) out to an edge point.
  const finger = (f) => (u) => {
    const [one, two] = f.ids;
    if (u < 0.5) return { p: beastLerp(wing.wrist, f.mid, u * 2), skin: u > 0.4 ? blend(one, two, (u - 0.4) * 5) : one };
    return { p: beastLerp(f.mid, f.tip, u * 2 - 1), skin: u < 0.6 ? blend(one, two, 0.5 + (u - 0.5) * 5) : two };
  };
  const arm = (u) => (u < 0.5 ? { p: beastLerp(wing.shoulder, wing.elbow, u * 2), skin: u > 0.4 ? blend(a, b, (u - 0.4) * 5) : a } : { p: beastLerp(wing.elbow, wing.wrist, u * 2 - 1), skin: u < 0.6 ? blend(a, b, 0.5 + (u - 0.5) * 5) : u > 0.9 ? blend(b, c, (u - 0.9) * 10) : b });
  const flankEnd = wing.flank, flank = (u) => ({ p: beastLerp(wing.shoulder, flankEnd, u), skin: u < 0.4 ? a : blend(a, plan.ids[plan.chest], beastClamp((u - 0.4) * 1.8)) });
  const patch = (one, two, scallop, sag, offset) => {
    const nu = 16, nv = 10, start = thin.position.length / 3, grid = [];
    for (let i = 0; i <= nu; i += 1) for (let j = 0; j <= nv; j += 1) {
      const u = i / nu, v = j / nv, A = one(u), B = two(u), bow = Math.sin(v * Math.PI);
      let p = beastLerp(A.p, B.p, v);
      // The free edge is drawn in between the finger tips, and the skin hangs a little.
      const pull = bow * scallop * u ** 3;
      p = beastLerp(p, one(0).p, pull);
      p[1] -= bow * sag * u;
      const skin = beastJoin(A.skin, B.skin, v);
      const edge = beastSmooth(0.82, 1, u), bone = 1 - beastSmooth(0, 0.16, Math.min(v, 1 - v));
      const colour = beastLerp(beastLerp(tones.membrane, beastMul(tones.membrane, 1.35), bow * 0.6), tones.back, beastClamp(bone * 0.7 + edge * 0.45 + (1 - u) * 0.25));
      grid.push(p);
      beastPoint(thin, p, [0, 1, 0], colour, skin, [offset + v * 0.55 + u * 0.1, u * 1.25], [0, 0]);
    }
    for (let i = 0; i < nu; i += 1) for (let j = 0; j < nv; j += 1) {
      const p = start + i * (nv + 1) + j, q = p + nv + 1;
      if (s > 0) thin.index.push(p, p + 1, q, p + 1, q + 1, q); else thin.index.push(p, q, p + 1, p + 1, q, q + 1);
    }
  };
  const F = wing.fingers;
  // Leading finger to the back one, then back to the arm and down to the flank.
  for (let i = 0; i + 1 < F.length; i += 1) patch(finger(F[i]), finger(F[i + 1]), 0.3, 0.3, i * 0.27);
  const lastF = finger(F[F.length - 1]);
  const inner = (u) => (u < 0.001 ? { p: wing.wrist, skin: c } : arm(1 - u));
  patch(lastF, (u) => {
    // From wrist back along the arm to the shoulder, then down the flank.
    return u < 0.55 ? inner(u / 0.55) : flank((u - 0.55) / 0.45);
  }, 0.16, 0.34, 1.1);
  // The narrow skin in front of the arm.
  patch((u) => arm(u), (u) => ({ p: beastAdd(beastLerp(wing.shoulder, wing.wrist, u), [0, 0, 0.12 * Math.sin(u * Math.PI)]), skin: arm(u).skin }), 0, 0.02, 1.7);
}

/* Two sets of skin weights mixed: k of the second. */
function beastJoin(one, two, k) {
  const sum = new Map();
  for (const [skin, share] of [[one, 1 - k], [two, k]]) {
    if (typeof skin === 'number') sum.set(skin, (sum.get(skin) || 0) + share);
    else skin.bones.forEach((bone, i) => { if (skin.weights[i] > 0) sum.set(bone, (sum.get(bone) || 0) + skin.weights[i] * share); });
  }
  const top = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4), total = top.reduce((t, e) => t + e[1], 0) || 1;
  while (top.length < 4) top.push([0, 0]);
  return { bones: top.map((e) => e[0]), weights: top.map((e) => e[1] / total) };
}

/* Everything on the head that is not skin: eyes, teeth, tongue, horns, ears, frills. */
function beastFace(plan, skull, upSurface, lowSurface, hard, eyes, tones, seed) {
  const { spec, head } = plan, h = spec.head, { L, W, H } = h, o = skull.o, jaw = skull.jaw, random = beastDice(seed + 5);
  const at = (x, y, z) => [o[0] + x, o[1] + y, o[2] + z];
  const horn = [beastMul(tones.horn, 0.16), tones.horn], tooth = [beastMul(tones.tooth, 0.62), tones.tooth];
  const lip = skull.lip;
  const hornPath = (s, from, dirs, r, ridged = 1) => {
    const path = [at(s * from[0], from[1], from[2])];
    for (const d of dirs) path.push(beastAdd(path[path.length - 1], [s * d[0], d[1], d[2]]));
    beastTube(hard, path, r, r * 0.04, head, horn, { sides: 10, steps: 18, ridged });
  };
  for (const s of [1, -1]) {
    // Eyes sit in their sockets: a bright iris with a slit, and a lid over the top.
    const er = H * 0.092, centre = at(s * W * 0.74, H * 0.165, L * 0.37), look = beastUnit([s, 0.08, 0.42]);
    const surface = beastTouch(upSurface.field, beastAdd(centre, beastMul(look, H * 0.5)), beastMul(look, -1), H, 0.004);
    const eye = surface ? beastAdd(surface, beastMul(look, -er * 0.28)) : centre;
    const slit = plan.kind === 'wolf' || plan.kind === 'giant' ? 1 : 0.28;
    beastBall(eyes, eye, er, head, tones.eye, {
      rows: 18, cols: 24,
      paint: (n) => {
        const front = beastDot(n, look), right = beastUnit(beastCross([0, 1, 0], look)), u = beastDot(n, right), v = n[1] - look[1] * front;
        if (plan.kind === 'spider') return tones.eye;
        if (front < 0.45) return beastMul(tones.eye, 0.12);
        const pupil = Math.hypot(u / slit, v) < (slit < 1 ? 0.5 : 0.3);
        return pupil ? [0.004, 0.003, 0.002] : beastMul(tones.eye, 0.55 + 0.75 * beastSmooth(0.55, 0.1, Math.hypot(u, v)) + (beastHash(Math.round(u * 30), Math.round(v * 30), 4) - 0.5) * 0.3);
      },
    });
    // A glint.
    beastBall(eyes, beastAdd(eye, beastAdd(beastMul(look, er * 0.97), [0, er * 0.34, er * 0.14])), er * 0.11, head, [3, 3, 3], { rows: 4, cols: 6 });
    const back = beastUnit(beastCross(look, [0, 1, 0])), along = back[2] > 0 ? beastMul(back, -1) : back;
    const lid = (rise, bulge) => [-1.1, -0.5, 0.05, 0.6, 1.15].map((t) => beastAdd(eye, beastAdd(beastMul(look, er * (0.55 + bulge * (1 - t * t * 0.6))), beastAdd(beastMul(along, -t * er * 1.05), [0, er * rise * (1 - t * t * 0.55), 0]))));
    beastTube(hard, lid(0.95, 0.42), er * 0.34, er * 0.24, head, [beastMul(tones.body, 0.55), beastMul(tones.body, 0.55)], { sides: 8, steps: 12 });
    beastTube(hard, lid(-0.85, 0.3), er * 0.2, er * 0.16, head, [beastMul(tones.body, 0.6), beastMul(tones.body, 0.6)], { sides: 6, steps: 10 });
  }
  // Teeth: rooted in the gums, found on the skin along each side of the lips.
  const fang = h.fang || 1, rows = h.short ? [0.36, 0.62] : [0.34, 0.95];
  for (let i = 0; i < (h.teeth || 0); i += 1) {
    const k = i / (h.teeth - 1), z = o[2] + L * beastMix(rows[0], rows[1], k);
    for (const s of [1, -1]) for (const upper of [true, false]) {
      if (!upper && i === h.teeth - 1) continue;
      const surface = upper ? upSurface : lowSurface, y = upper ? lip + H * 0.035 : lip - H * 0.075;
      const zz = upper ? z : z - L * 0.02;
      const edge = beastTouch(surface.field, [s * W * 1.5, y, zz], [-s, 0, 0], W * 1.5, 0.003);
      if (!edge) continue;
      const big = (k > 0.66 && k < 0.86 ? 1.9 * fang : 0.75 + random() * 0.5) * (h.short && i === 0 && !upper ? 2.6 : 1);
      const long = H * 0.13 * big, root = [edge[0] - s * H * 0.028, upper ? lip + H * 0.03 : lip - H * 0.06, zz];
      const dir = upper ? -1 : 1, out = h.short && !upper && i === 0 ? s * H * 0.09 : s * H * 0.012;
      beastTube(hard, [root, [root[0] + out, root[1] + dir * long * 0.62, root[2] + long * 0.05], [root[0] + out * 1.3, root[1] + dir * long, root[2] - long * 0.16]], H * 0.028 * (0.7 + big * 0.3), 0.0015, upper ? head : jaw, tooth, { sides: 6, steps: 7 });
    }
  }
  // Front teeth round the tip of the snout.
  if (h.teeth && !h.short) for (let i = 0; i < 6; i += 1) {
    const x = (i - 2.5) * W * 0.11, edge = beastTouch(upSurface.field, [x, lip + H * 0.035, o[2] + L * 1.4], [0, 0, -1], L, 0.003);
    if (edge) beastTube(hard, [[x, lip + H * 0.04, edge[2] - H * 0.03], [x, lip - H * 0.05, edge[2] - H * 0.022], [x, lip - H * 0.09, edge[2] - H * 0.04]], H * 0.022, 0.0015, head, tooth, { sides: 6, steps: 5 });
  }
  // Tongue, resting on the floor of the mouth.
  if (h.teeth) {
    const red = beastLerp(tones.mouth, [0.5, 0.08, 0.07], 0.6), y = lip - H * 0.06;
    const fork = h.short ? 0.55 : 0.8;
    beastTube(hard, [at(0, y - o[1], L * 0.22), at(0, y - o[1] + H * 0.05, L * 0.42), at(0, y - o[1] + H * 0.015, L * 0.62), at(0, y - o[1] + H * 0.02, L * fork)], W * 0.34, W * 0.06, jaw, [beastMul(red, 0.5), red], { sides: 10, steps: 14, flat: 0.32, up: [1, 0, 0] });
  }
  const style = h.horns;
  for (const s of [1, -1]) {
    if (style === 'dragon') {
      hornPath(s, [W * 0.62, H * 0.35, L * 0.12], [[0.1, H * 0.34, -L * 0.22], [0.07, H * 0.2, -L * 0.26], [0, H * 0.02, -L * 0.24], [-0.02, -H * 0.04, -L * 0.14]], H * 0.13);
      hornPath(s, [W * 0.84, H * 0.14, L * 0.08], [[0.11, H * 0.1, -L * 0.17], [0.08, H * 0.06, -L * 0.19]], H * 0.085);
      hornPath(s, [W * 0.8, -H * 0.08, L * 0.1], [[0.1, -H * 0.04, -L * 0.15], [0.05, H * 0.02, -L * 0.12]], H * 0.06);
      for (let i = 0; i < 3; i += 1) hornPath(s, [W * (0.45 - i * 0.04), H * (0.3 - i * 0.01), L * (0.54 + i * 0.1)], [[0.012, H * (0.13 - i * 0.02), -L * 0.04], [0.004, H * 0.03, -L * 0.04]], H * (0.045 - i * 0.007), 0);
      for (let i = 0; i < 3; i += 1) hornPath(s, [W * (0.56 - i * 0.1), -H * 0.32, L * (0.2 + i * 0.14)], [[0.03, -H * 0.11, -L * 0.07], [0.02, -H * 0.02, -L * 0.07]], H * 0.045, 0);
    } else if (style === 'wyvern') {
      hornPath(s, [W * 0.55, H * 0.36, L * 0.14], [[0.05, H * 0.3, -L * 0.3], [0.03, H * 0.24, -L * 0.34], [0, H * 0.16, -L * 0.26]], H * 0.11);
      for (let i = 0; i < 4; i += 1) hornPath(s, [W * 0.8, H * (0.14 - i * 0.12), L * (0.1 + i * 0.015)], [[0.09, H * 0.02, -L * 0.2], [0.04, H * 0.03, -L * 0.1]], H * (0.05 - i * 0.006), 0);
    } else if (style === 'drake') {
      hornPath(s, [W * 0.78, H * 0.22, L * 0.16], [[0.26, H * 0.06, -L * 0.04], [0.16, H * 0.18, L * 0.1], [-0.02, H * 0.2, L * 0.14]], H * 0.14);
      for (let i = 0; i < 4; i += 1) hornPath(s, [W * (0.84 - i * 0.05), -H * (0.02 + i * 0.07), L * (0.06 + i * 0.09)], [[0.1, -H * 0.03, -L * 0.09], [0.05, 0, -L * 0.06]], H * 0.07, 0);
      hornPath(s, [W * 0.3, H * 0.4, L * 0.12], [[0.04, H * 0.18, -L * 0.18], [0.02, H * 0.06, -L * 0.14]], H * 0.1);
    } else if (style === 'brow') {
      for (let i = 0; i < 4; i += 1) hornPath(s, [W * (0.7 - i * 0.07), H * (0.42 - i * 0.02), L * (0.3 + i * 0.09)], [[0.015, H * 0.09 * (1 - i * 0.18), -L * 0.04]], H * 0.06, 0);
      for (let i = 0; i < 6; i += 1) hornPath(s, [W * 0.24, H * (0.26 - i * 0.012), L * (0.52 + i * 0.07)], [[0.008, H * 0.045, -L * 0.012]], H * 0.032, 0);
    } else if (style === 'crest') {
      for (let i = 0; i < 9; i += 1) hornPath(s, [W * 0.4, H * 0.34, L * (0.3 - i * 0.045)], [[0.02, H * (0.34 + i * 0.03), -L * 0.14], [0.012, H * 0.14, -L * 0.2]], H * 0.028, 0);
    } else if (style === 'giant') {
      hornPath(s, [W * 0.72, H * 0.32, L * 0.2], [[0.2, H * 0.14, -0.02], [0.12, H * 0.24, 0.08], [-0.03, H * 0.18, 0.1]], H * 0.14);
      // Ears, a heavy nose and a mossy beard.
      beastTube(hard, [at(s * W * 0.9, 0, L * 0.1), at(s * W * 1.35, H * 0.1, -L * 0.02), at(s * W * 1.62, H * 0.3, -L * 0.14)], H * 0.14, 0.01, head, [tones.body, tones.body], { sides: 9, steps: 10, flat: 0.35, up: [0, 0, 1] });
    } else if (style === 'ears') {
      const base = at(s * W * 0.62, H * 0.3, L * 0.1), mid = beastAdd(base, [s * W * 0.22, H * 0.34, -L * 0.04]), tip = beastAdd(base, [s * W * 0.34, H * 0.66, -L * 0.1]);
      beastTube(hard, [base, mid, tip], W * 0.4, 0.004, head, [beastMul(tones.body, 0.8), beastMul(tones.back, 0.9)], { sides: 12, steps: 10, flat: 0.34, up: [1, 0, 0.3] });
      beastTube(hard, [beastAdd(base, [0, H * 0.08, W * 0.12]), beastAdd(mid, [0, 0, W * 0.11]), beastAdd(tip, [0, -H * 0.1, W * 0.04])], W * 0.21, 0.002, head, [beastMul(tones.gum, 0.8), tones.gum], { sides: 9, steps: 8, flat: 0.2, up: [1, 0, 0.3] });
    }
  }
  if (style === 'dragon') hornPath(1, [0, H * 0.22, L * 0.82], [[0, H * 0.2, -L * 0.04], [0, H * 0.1, -L * 0.1]], H * 0.07);
  if (h.nose) beastBall(hard, at(0, H * 0.05, L * 0.99), H * 0.11, head, [0.012, 0.01, 0.01], { squash: [1.15, 0.85, 0.8] });
}

/*
 * Makes the meshes of one kind: { plan, parts: { hide, thin, hard, eyes, fur }, jaw, mouthAt }. No three.js, so it is
 * the same everywhere. quality 0 is coarser.
 */
function beastMeshes(kind, seed, tones, quality = 1) {
  const plan = beastPlan(kind, seed), spec = plan.spec, coarse = quality > 0 ? 1 : 1.45;
  const hide = beastBag(), thin = beastBag(), hard = beastBag(), eyes = beastBag(), fur = beastBag();
  const skull = spec.spider ? null : beastSkull(plan);
  const body = beastSculpt(plan.shapes, spec.cell * coarse);
  beastPaint(hide, body, plan, tones, { soft: spec.cell * 2 });
  const headStart = hide.position.length / 3;
  let jawBone = null, mouthAt;
  if (skull) {
    const h = spec.head, up = beastSculpt(skull.up, h.cell * coarse, 0.1), low = beastSculpt(skull.low, h.cell * coarse, 0.1);
    beastPaint(hide, up, plan, tones, { soft: h.cell * 2.6, mouth: skull, upper: true, bone: plan.head, ground: false });
    beastPaint(hide, low, plan, tones, { soft: h.cell * 2.6, mouth: skull, upper: false, bone: skull.jaw, ground: false });
    jawBone = skull.jaw;
    beastFace(plan, skull, up, low, hard, eyes, tones, seed);
    mouthAt = [0, skull.lip, skull.o[2] + h.L * 0.85];
  } else {
    // A spider: eight eyes, two hooked fangs and a pair of feelers.
    const o = plan.points[plan.points.length - 1].at, head = plan.head;
    jawBone = plan.joints.push({ name: 'jaw', at: [0, o[1] - 0.06, o[2] + 0.14], parent: head }) - 1;
    for (const s of [1, -1]) {
      for (const [x, y, z, r] of [[0.07, 0.17, 0.25, 0.062], [0.19, 0.14, 0.19, 0.042], [0.11, 0.25, 0.13, 0.036], [0.24, 0.2, 0.05, 0.03]]) {
        const p = beastTouch(body.field, [o[0] + s * x, o[1] + y, o[2] + z + 0.6], [0, 0, -1], 1.2, 0.006) || [s * x, o[1] + y, o[2] + z];
        beastBall(eyes, p, r, head, tones.eye);
        beastBall(eyes, beastAdd(p, [s * r * 0.2, r * 0.45, r * 0.8]), r * 0.17, head, [3, 3, 3], { rows: 4, cols: 6 });
      }
      const root = [s * 0.11, o[1] - 0.03, o[2] + 0.18];
      beastTube(hard, [root, [s * 0.15, o[1] - 0.18, o[2] + 0.34], [s * 0.13, o[1] - 0.36, o[2] + 0.36]], 0.11, 0.065, jawBone, [beastMul(tones.body, 0.6), beastMul(tones.body, 0.4)], { sides: 10 });
      beastTube(hard, [[s * 0.13, o[1] - 0.34, o[2] + 0.36], [s * 0.12, o[1] - 0.52, o[2] + 0.34], [s * 0.03, o[1] - 0.63, o[2] + 0.28]], 0.055, 0.004, jawBone, [[0.09, 0.012, 0.008], [0.02, 0.008, 0.008]], { sides: 8 });
      beastTube(hard, [[s * 0.22, o[1] - 0.02, o[2] + 0.1], [s * 0.46, o[1] + 0.16, o[2] + 0.42], [s * 0.42, o[1] - 0.18, o[2] + 0.62], [s * 0.36, o[1] - 0.44, o[2] + 0.66]], 0.07, 0.025, head, [beastMul(tones.body, 0.5), tones.back], { sides: 8, steps: 12 });
    }
    mouthAt = [0, o[1] - 0.3, o[2] + 0.45];
  }

  // Claws on every toe.
  const claw = [beastMul(tones.horn, 0.55), beastMul(tones.horn, 0.16)];
  for (const leg of plan.legs) {
    const foot = leg.joints[3], l = leg.leg, r3 = l.r[3];
    if (spec.spider) { beastTube(hard, [beastLerp(leg.joints[2], foot, 0.9), foot, beastAdd(foot, [leg.side * 0.05, -0.02, 0.04])], 0.03, 0.003, leg.ids[2], claw, { sides: 6 }); continue; }
    for (let t = 0; t < l.toes; t += 1) {
      const f = l.toes > 1 ? t / (l.toes - 1) - 0.5 : 0, yaw = f * 1.25 + leg.side * 0.06, long = l.toe * (1 - Math.abs(f) * 0.35), d = [Math.sin(yaw), 0, Math.cos(yaw)];
      const sickle = l.sickle && t === (leg.side > 0 ? 0 : l.toes - 1);
      const root = beastAdd([foot[0], r3 * 0.6, foot[2]], beastMul(d, long * (sickle ? 0.6 : 0.95)));
      const size = l.toe * (sickle ? 0.75 : 0.36);
      beastTube(hard, [root, beastAdd(root, beastAdd(beastMul(d, size * 0.6), [0, size * (sickle ? 0.8 : 0.16), 0])), beastAdd(root, beastAdd(beastMul(d, size), [0, sickle ? size * 0.45 : -root[1] * 0.9, 0]))], r3 * (sickle ? 0.36 : 0.3), 0.003, leg.ids[3], claw, { sides: 7, flat: 0.75 });
    }
  }
  for (const arm of plan.arms) {
    const d = arm.joints[3], a = spec.arms, r3 = a.r[3];
    for (let t = 0; t < a.claws; t += 1) {
      const f = t / Math.max(1, a.claws - 1) - 0.5, root = beastAdd(d, [f * r3 * 1.8, -r3 * 1.0, r3 * 1.1]);
      beastTube(hard, [root, beastAdd(root, [f * a.claw * 0.2, -a.claw * 0.45, a.claw * 0.5]), beastAdd(root, [f * a.claw * 0.3, -a.claw, a.claw * 0.35])], r3 * 0.24, 0.003, arm.ids[3], claw, { sides: 6 });
    }
    if (a.quills) for (let i = 0; i < 14; i += 1) {
      const k = i / 13, p = beastLerp(arm.joints[1], arm.joints[2], k), tone = beastLerp(tones.quill || tones.body, tones.body, i % 3 ? 0.65 : 0);
      beastTube(hard, [p, beastAdd(p, [arm.side * 0.03, -0.05, -0.08]), beastAdd(p, [arm.side * 0.05, -0.06 - k * 0.05, -0.22 - k * 0.07])], 0.018, 0.002, arm.ids[1], [beastMul(tones.back, 1.2), tone], { sides: 6, flat: 0.16, up: [1, 0, 0] });
    }
  }

  // Spines down the back, rooted on the skin and moving with it.
  if (spec.spikes) {
    const sp = spec.spikes, random = beastDice(seed + 17), pts = plan.points;
    const line = [];
    for (let i = sp.from; i < Math.min(sp.to, pts.length - 1); i += 1) {
      const seg = beastLen(beastSub(pts[i + 1].at, pts[i].at)), count = Math.max(1, Math.round(seg / (sp.size * (sp.quill ? 0.28 : 0.62))));
      for (let k = 0; k < count; k += 1) line.push({ p: beastLerp(pts[i].at, pts[i + 1].at, k / count), r: beastMix(pts[i].r, pts[i + 1].r, k / count), dir: beastUnit(beastSub(pts[i + 1].at, pts[i].at)) });
    }
    line.forEach((spot, n) => {
      const across = beastUnit(beastCross(spot.dir, [1, 0, 0])), up = across[1] < 0 ? beastMul(across, -1) : across;
      const size = sp.size * (0.35 + Math.min(1, spot.r / 0.42) * 0.65) * (n % 2 ? 0.72 : 1) * (0.85 + random() * 0.3);
      for (const off of sp.rock ? [-0.42, 0, 0.42] : [0]) {
        const from = beastAdd(spot.p, beastAdd(beastMul(up, spot.r + 1.2), [off, 0, 0]));
        const p = beastTouch(body.field, from, beastMul(up, -1), 2.4, 0.008);
        if (!p) continue;
        const skin = beastWeigh(body.near(...p), ...p, spec.cell * 2), root = beastAdd(p, beastMul(up, -size * 0.14));
        const back = beastMul(spot.dir, -1), tip = beastAdd(root, beastAdd(beastMul(up, size * (sp.quill ? 0.9 : 1)), beastMul(back, size * (sp.rock ? 0.15 : sp.quill ? 1.5 : 0.72))));
        const mid = beastAdd(root, beastAdd(beastMul(up, size * 0.66), beastMul(back, size * 0.16)));
        const tones2 = sp.quill ? [tones.back, tones.quill || tones.horn] : sp.rock ? [beastMul(tones.back, 1.1), beastMul(tones.horn, 0.6)] : [beastMul(tones.back, 1.1), beastMul(tones.horn, 0.34)];
        beastTube(hard, [root, mid, tip], size * (sp.quill ? 0.08 : sp.rock ? 0.34 : 0.3), size * 0.012, skin, tones2, { sides: sp.rock ? 5 : 8, steps: sp.rock ? 3 : 7, flat: sp.quill ? 0.2 : sp.rock ? 0.8 : 0.34, up: [1, 0, 0] });
      }
    });
    // A blade at the end of a long tail.
    if (!sp.rock && !sp.quill && plan.hips > 3 && plan.kind !== 'dinosaur') {
      const end = pts[0].at, bone = plan.ids[0];
      for (const s of [1, -1]) beastTube(hard, [beastAdd(end, [0, 0, 0.3]), beastAdd(end, [s * 0.24, 0.02, -0.04]), beastAdd(end, [s * 0.03, 0, -0.55])], 0.11, 0.004, bone, [beastMul(tones.back, 1.4), tones.horn], { sides: 8, flat: 0.16, up: [0, 0, 1] });
    }
  }
  for (const wing of plan.wings) beastWing(plan, wing, hard, thin, tones);
  if (spec.fur) {
    const count = Math.round((plan.kind === 'spider' ? 3200 : 17000) * (quality > 0 ? 1 : 0.5));
    // Hair grows on the body only, not the jaws.
    const source = { position: hide.position, normal: hide.normal, color: hide.color, skinIndex: hide.skinIndex, skinWeight: hide.skinWeight, index: hide.index.filter((v) => v < headStart) };
    beastFur(fur, source, count, spec.fur * (plan.kind === 'spider' ? 0.72 : 1), seed, { spread: plan.kind === 'spider' ? 2.4 : 0.85, colour2: beastMul(tones.belly, 0.7) });
    if (skull) {
      const face = { ...source, index: hide.index.filter((v) => v >= headStart) };
      face.index = face.index.filter((v, i) => { const t = face.index[i - (i % 3)]; return hide.position[t * 3 + 2] < skull.o[2] + spec.head.L * 0.42 && hide.skin[t * 2 + 1] === 0; });
      beastFur(fur, face, Math.round(count * 0.14), spec.fur * 0.55, seed + 1, { spread: 0.8, colour2: beastMul(tones.belly, 0.6) });
    }
  }
  return { plan, parts: { hide, thin, hard, eyes, fur }, jawBone, mouthAt };
}

/* ---------------------------------------------------------------- fire */

/* A jet of flame: round soft puffs with churning edges, white at the mouth, orange, then dark smoke. */
function beastFire(THREE, { count = 420, size = 1 } = {}) {
  const make = (additive) => {
    const n = additive ? count : Math.round(count * 0.35);
    const g = new THREE.BufferGeometry(), position = new Float32Array(n * 3), life = new Float32Array(n).fill(2), spin = new Float32Array(n);
    for (let i = 0; i < n; i += 1) spin[i] = Math.random() * 10;
    g.setAttribute('position', new THREE.BufferAttribute(position, 3)); g.setAttribute('life', new THREE.BufferAttribute(life, 1)); g.setAttribute('spin', new THREE.BufferAttribute(spin, 1));
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { size: { value: size }, tall: { value: 800 } },
      vertexShader: `attribute float life; attribute float spin; uniform float size, tall; varying float t; varying float s;
void main(){ t = life; s = spin; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv;
  float grow = ${additive ? '0.14 + smoothstep(0.0, 0.8, life) * 1.05' : '0.5 + life * 1.5'};
  gl_PointSize = life >= 1.0 ? 0.0 : min(520.0, size * grow * tall * projectionMatrix[1][1] * 0.5 / max(0.1, -mv.z)); }`,
      fragmentShader: `varying float t; varying float s;
float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  float a = fract(sin(dot(i, vec2(127.1,311.7)))*43758.5), b = fract(sin(dot(i+vec2(1,0), vec2(127.1,311.7)))*43758.5),
  c = fract(sin(dot(i+vec2(0,1), vec2(127.1,311.7)))*43758.5), d = fract(sin(dot(i+vec2(1,1), vec2(127.1,311.7)))*43758.5);
  return mix(mix(a,b,f.x), mix(c,d,f.x), f.y); }
void main(){ vec2 p = gl_PointCoord - 0.5; float c = cos(s + t * 2.0), k = sin(s + t * 2.0); p = mat2(c, -k, k, c) * p;
  float churn = n(p * 5.0 + s * 7.0 - t * 3.0) * 0.65 + n(p * 11.0 - s) * 0.35;
  float body = smoothstep(0.5, 0.08, length(p) + (churn - 0.5) * 0.55);
  if (body <= 0.01) discard;
  ${additive
    ? `vec3 hot = mix(vec3(1.0, 0.82, 0.42), vec3(1.0, 0.33, 0.02), smoothstep(0.02, 0.28, t)); hot = mix(hot, vec3(0.55, 0.07, 0.01), smoothstep(0.38, 0.85, t));
  gl_FragColor = vec4(hot * (1.5 - t) * (0.3 + churn * churn * 1.5), body * smoothstep(1.0, 0.45, t) * 0.46);`
    : `gl_FragColor = vec4(vec3(0.05, 0.038, 0.032) * (0.6 + churn), body * smoothstep(0.2, 0.45, t) * smoothstep(1.0, 0.55, t) * 0.5);`}
  #include <colorspace_fragment> }`,
    });
    const points = new THREE.Points(g, material);
    points.frustumCulled = false; points.renderOrder = additive ? 3 : 2;
    return { points, position, life, spin, velocity: new Float32Array(n * 3), next: 0, owed: 0, n };
  };
  const flame = make(true), smoke = make(false), group = new THREE.Group();
  group.add(smoke.points, flame.points);
  const light = new THREE.PointLight('#ff7a20', 0, 22 * size, 1.6);
  group.add(light);
  let power = 0, height = 800, reach = 1;
  return {
    group, light,
    set screen(v) { height = v; },
    /* How far and how big the jet is, 1 as made. */
    set reach(v) { reach = v; for (const s of [flame, smoke]) s.points.material.uniforms.size.value = size * Math.sqrt(v) * 0.85; light.distance = 22 * size * v; },
    get reach() { return reach; },
    step(dt, origin, direction, on, carry) {
      power += ((on ? 1 : 0) - power) * Math.min(1, dt * 9);
      for (const sys of [flame, smoke]) {
        sys.points.material.uniforms.tall.value = height;
        const slow = sys === smoke;
        if (on) sys.owed += dt * sys.n * (slow ? 0.8 : 1.6);
        while (sys.owed >= 1) {
          sys.owed -= 1;
          const i = sys.next; sys.next = (sys.next + 1) % sys.n;
          const spread = (slow ? 0.3 : 0.2), speed = (slow ? 8 : 14 + Math.random() * 6) * size * reach, lead = Math.random() * dt;
          sys.life[i] = 0;
          const v = [direction.x + (Math.random() - 0.5) * spread, direction.y + (Math.random() - 0.5) * spread, direction.z + (Math.random() - 0.5) * spread];
          for (let a = 0; a < 3; a += 1) { sys.velocity[i * 3 + a] = v[a] * speed; sys.position[i * 3 + a] = origin.getComponent(a) + sys.velocity[i * 3 + a] * lead; }
        }
        for (let i = 0; i < sys.n; i += 1) {
          if (sys.life[i] >= 1) continue;
          sys.life[i] += dt * (slow ? 0.85 : 1.35) * (1 + (i % 5) * 0.08);
          const drag = 1 - dt * 1.3;
          sys.velocity[i * 3] *= drag; sys.velocity[i * 3 + 1] = sys.velocity[i * 3 + 1] * drag + dt * (slow ? 3.2 : 2.6) * size; sys.velocity[i * 3 + 2] *= drag;
          for (let a = 0; a < 3; a += 1) sys.position[i * 3 + a] += (sys.velocity[i * 3 + a] + (carry ? carry.getComponent(a) * (slow ? 0.8 : 1) : 0)) * dt;
        }
        sys.points.geometry.attributes.position.needsUpdate = true; sys.points.geometry.attributes.life.needsUpdate = true;
      }
      light.intensity = power * (34 + Math.random() * 16) * size;
      light.position.copy(origin).addScaledVector(direction, 2.2 * size);
    },
    dispose() { for (const s of [flame, smoke]) { s.points.geometry.dispose(); s.points.material.dispose(); } light.dispose(); group.removeFromParent(); },
  };
}

/* ---------------------------------------------------------------- the living creature */

const BEAST_ACTIONS = { attack: 1.1, roar: 2.2, hit: 0.55, die: 2.6 };

function beastTones(THREE, spec, colours = {}) {
  const c = { ...spec.colours, ...(colours.body && !colours.back ? { back: null } : {}), ...colours };
  const lin = (hex) => { const v = new THREE.Color(hex); return [v.r, v.g, v.b]; };
  const out = { body: lin(c.body), belly: lin(c.belly), membrane: lin(c.membrane), horn: lin(c.horn), eye: lin(c.eye), tooth: lin(c.tooth || '#efe6cf'), mouth: lin(c.mouth || '#4a0d10'), gum: lin(c.gum || '#8a2e34') };
  out.back = c.back ? lin(c.back) : beastMul(out.body, 0.35);
  if (c.stripe) out.stripe = lin(c.stripe);
  if (c.quill) out.quill = lin(c.quill);
  return out;
}

/**
 * An animated creature. kind: dragon, wyvern, drake, dinosaur, raptor, wolf, spider or giant (trex, troll and such
 * work too). seed varies its build and markings; colours: { body, back, belly, membrane, horn, eye }; scale in size.
 *
 * object: add to your scene and set position and rotation.y. move(dt, { speed, ground(x, z), flying, climb, turn,
 * dive, flap }) each frame animates it (and sets height on the ground). play('attack' | 'roar' | 'hit' | 'die');
 * breathe(true) pours fire; mouth(v) is the mouth in the world; burns(point) is whether the fire reaches it.
 */
function beast(THREE, { kind = 'dragon', seed = 1, colours, colors, scale = 1, quality = 1, ground, sun = [0.5, 0.35, -0.6] } = {}) {
  const name = beastKind(kind), spec = BEAST_KINDS[name];
  const tones = beastTones(THREE, spec, colours || colors);
  const made = beastMeshes(name, seed, tones, quality), { plan, parts } = made;
  const object = new THREE.Group(), tilt = new THREE.Group();
  object.name = `beast-${name}`; object.add(tilt); object.scale.setScalar(scale);

  const bones = plan.joints.map((j) => { const b = new THREE.Bone(); b.name = j.name; return b; });
  plan.joints.forEach((j, i) => {
    const up = j.parent < 0 ? [0, 0, 0] : plan.joints[j.parent].at;
    bones[i].position.set(j.at[0] - up[0], j.at[1] - up[1], j.at[2] - up[2]);
    if (j.parent >= 0) bones[j.parent].add(bones[i]);
  });
  const rootBone = bones[plan.joints.findIndex((j) => j.parent < 0)];
  tilt.add(rootBone); object.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);

  const size = quality > 0 ? 512 : 256;
  const skinKind = spec.fur ? (name === 'spider' ? 'chitin' : 'fur') : name === 'giant' ? 'hide' : name === 'dinosaur' ? 'hide' : 'scales';
  const map = beastTexture(THREE, beastSkinMap(skinKind, seed, size), size);
  const repeat = { dragon: 1.05, wyvern: 1.25, drake: 0.95, dinosaur: 1.25, raptor: 2.6, wolf: 2.2, giant: 2.1, spider: 3.2 }[name];
  const materials = {
    hide: beastHide(THREE, map, { repeat, depth: (name === 'spider' ? 0.004 : spec.fur ? 0.008 : name === 'giant' ? 0.026 : name === 'dinosaur' ? 0.018 : name === 'raptor' ? 0.012 : 0.028) * scale, roughness: spec.fur ? 0.85 : name === 'spider' ? 0.45 : name === 'giant' ? 0.85 : 0.56, metalness: spec.fur ? 0 : name === 'giant' ? 0 : 0.18, plates: { raptor: 14, giant: 0.001, wolf: 0.001, spider: 9, dragon: 4.4 }[name] ?? 5 }),
    hard: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: name === 'spider' ? 0.82 : name === 'giant' ? 0.8 : 0.48, metalness: 0.05, envMapIntensity: name === 'spider' ? 0.2 : 0.6 }),
    eyes: new THREE.MeshBasicMaterial({ vertexColors: true }),
    fur: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }),
  };
  let veins = null;
  if (parts.thin.position.length) { veins = beastVeins(THREE, seed); materials.thin = beastMembrane(THREE, veins, sun); }
  // Eyes glow a little past white so the film picture blooms them.
  materials.eyes.color.setScalar(1.7);

  const meshes = [];
  for (const [key, bag] of Object.entries(parts)) {
    if (!bag.position.length) continue;
    const geometry = beastGeometry(THREE, bag);
    if (key === 'thin') geometry.computeVertexNormals();
    const mesh = new THREE.SkinnedMesh(geometry, materials[key]);
    mesh.castShadow = key !== 'eyes' && key !== 'fur'; mesh.receiveShadow = key !== 'eyes' && key !== 'thin'; mesh.frustumCulled = false; mesh.name = key;
    tilt.add(mesh); mesh.bind(skeleton, mesh.matrixWorld);
    meshes.push(mesh);
  }

  // Posing: every bone rests unturned, so a turn is found from where its limb rests to where it should point,
  // all measured in the creature's own space.
  const count = bones.length, rest = plan.joints.map((j) => new THREE.Vector3(...j.at));
  const turns = plan.joints.map(() => new THREE.Quaternion()), places = plan.joints.map((_, i) => rest[i].clone()), locals = plan.joints.map(() => new THREE.Quaternion());
  const order = [], seen = new Set();
  const visit = (i) => { if (seen.has(i) || i < 0) return; visit(plan.joints[i].parent); seen.add(i); order.push(i); };
  for (let i = 0; i < count; i += 1) visit(i);
  const spot = (i) => {
    const p = plan.joints[i].parent;
    if (p < 0) return places[i];
    return places[i].copy(rest[i]).sub(rest[p]).applyQuaternion(turns[p]).add(places[p]);
  };
  const inverse = new THREE.Quaternion(), vecA = new THREE.Vector3(), vecB = new THREE.Vector3(), euler = new THREE.Euler();
  const put = (i, world) => {
    const p = plan.joints[i].parent;
    turns[i].copy(world);
    if (p < 0) bones[i].quaternion.copy(world); else bones[i].quaternion.copy(inverse.copy(turns[p]).invert()).multiply(world);
  };
  const follow = (i, x = 0, y = 0, z = 0) => {
    const p = plan.joints[i].parent, q = locals[i].setFromEuler(euler.set(x, y, z, 'YXZ'));
    spot(i);
    if (p < 0) put(i, q); else put(i, turns[i].copy(turns[p]).multiply(q));
  };
  // Point the limb that rests from bone i towards `to` along a direction given in the creature's space.
  const turnFrom = new THREE.Quaternion();
  const aim = (i, restTo, direction) => {
    vecA.copy(restTo).sub(rest[i]).normalize(); vecB.set(direction[0], direction[1], direction[2]).normalize();
    put(i, turnFrom.setFromUnitVectors(vecA, vecB));
  };

  const gait = plan.legs.length === 2 ? 'biped' : plan.legs.length === 8 ? 'spider' : 'quad';
  const legInfo = plan.legs.map((leg) => {
    const [h, k, a, f] = leg.joints;
    const bend = beastSub(k, h), line = beastUnit(beastSub(a, h));
    return { ...leg, upper: beastLen(beastSub(k, h)), lower: beastLen(beastSub(a, k)), pole: beastUnit(beastSub(bend, beastMul(line, beastDot(bend, line)))), home: f, drop: beastSub(a, f), height: 0 };
  });

  const fire = beastFire(THREE, { size: Math.max(0.35, plan.points[plan.chest].at[1] / 1.9) * scale * (name === 'wolf' || name === 'raptor' ? 0.6 : 1) });
  const mouthRest = new THREE.Vector3(...made.mouthAt).sub(rest[plan.head]);
  const mouth = new THREE.Vector3(), aimAt = new THREE.Vector3(), headQ = new THREE.Quaternion(), before = new THREE.Vector3(), carry = new THREE.Vector3();

  const stateOf = { seconds: beastDice(seed)() * 20, phase: 0, speed: 0, air: 0, act: null, breathing: false, fire: 0, flapPhase: 0, pitch: 0, roll: 0, flapping: 1, fold: 1, base: 0, dive: 0 };
  let started = false;

  const me = {
    object, kind: name, bones, meshes, skeleton, plan,
    height: (plan.points[plan.points.length - 1].at[1] + spec.head.H) * scale,
    length: (plan.points[plan.points.length - 1].at[2] - plan.points[0].at[2] + spec.head.L) * scale,
    walk: spec.walk * scale, run: spec.run * scale,
    seat: null, fire,
    get busy() { return stateOf.act ? stateOf.act.name : null; },
    get dead() { return stateOf.act?.name === 'die'; },
    get breathing() { return stateOf.breathing; },
    play(act) {
      if (act === 'revive') { stateOf.act = null; return me; }
      if (BEAST_ACTIONS[act] && stateOf.act?.name !== 'die') stateOf.act = { name: act, t: 0 };
      return me;
    },
    breathe(on = true) { stateOf.breathing = !!on; return me; },
    mouth(target = new THREE.Vector3()) {
      object.updateMatrixWorld(true);
      return bones[plan.head].localToWorld(target.copy(mouthRest));
    },
    burns(point, far = 14) {
      if (!stateOf.breathing) return false;
      const reach = vecA.set(point.x, point.y, point.z).sub(mouth), d = reach.length();
      return d < far * fire.reach * scale && reach.dot(aimAt) / (d || 1) > 0.9;
    },
    move(dt = 0.016, input = {}) {
      dt = beastClamp(dt, 0, 0.1);
      const s = stateOf, { speed = 0, flying = false, climb = 0, turn = 0, dive = 0, flap, run } = input, land = input.ground || ground;
      const ease = started ? Math.min(1, dt * 6) : 1;
      s.seconds += dt; s.speed += (speed - s.speed) * ease;
      s.air += ((flying ? 1 : 0) - s.air) * (started ? Math.min(1, dt * 3) : 1);
      s.dive += (beastClamp(dive) - s.dive) * Math.min(1, dt * 4);
      const act = s.act;
      if (act) { act.t += dt / BEAST_ACTIONS[act.name]; if (act.t >= 1) { if (act.name === 'die') act.t = 1; else s.act = null; } }
      const t = s.seconds, air = s.air, dead = act?.name === 'die' ? beastSmooth(0, 0.75, act.t) : 0, alive = 1 - dead;
      const bell = (name_, from, to) => (act?.name === name_ ? beastSmooth(0, from, act.t) * (1 - beastSmooth(to, 1, act.t)) : 0);
      const roar = bell('roar', 0.22, 0.75), hit = bell('hit', 0.18, 0.3), wind = bell('attack', 0.28, 0.34), strike = act?.name === 'attack' ? beastSmooth(0.28, 0.45, act.t) * (1 - beastSmooth(0.6, 1, act.t)) : 0;
      const breath = Math.sin(t * 1.7) * alive;

      // Stride: pick a walk or a run by speed; feet stay where they land because the phase follows the distance.
      const pace = Math.abs(s.speed) / scale, quick = run ?? beastSmooth(spec.walk * 1.1, spec.walk * 2.2, pace);
      const duty = beastMix(gait === 'biped' ? 0.64 : 0.7, gait === 'biped' ? 0.42 : gait === 'spider' ? 0.55 : 0.46, quick);
      const tall = gait === 'spider' ? 1.2 : plan.legs[0].joints[0][1];
      const long = beastMix(tall * 0.62, tall * 1.15, quick) * (gait === 'spider' ? 0.55 : 1);
      const going = beastClamp(pace / 0.35) * (1 - air) * alive;
      s.phase += (pace * duty) / long * dt * (s.speed < 0 ? -1 : 1) + Math.abs(turn) * dt * 0.5 * (1 - air);

      // The ground under it, front and back, in its own space.
      let base = 0, lean = 0;
      const yaw = object.rotation.y, cos = Math.cos(yaw), sin = Math.sin(yaw);
      const heightAt = (x, z) => (land ? (land(object.position.x + (x * cos + z * sin) * scale, object.position.z + (z * cos - x * sin) * scale) - object.position.y) / scale : 0);
      if (land && air < 0.5) {
        const h = land(object.position.x, object.position.z);
        object.position.y = started ? object.position.y + (h - object.position.y) * Math.min(1, dt * 12) : h;
        const front = Math.max(...legInfo.map((l) => l.home[2])) + (gait === 'biped' ? 1 : 0), back = Math.min(...legInfo.map((l) => l.home[2])) - (gait === 'biped' ? 1 : 0);
        const hf = heightAt(0, front), hb = heightAt(0, back);
        base = (hf + hb) / 2; lean = beastClamp(Math.atan2(hf - hb, front - back), -0.5, 0.5);
      }
      s.base += (base - s.base) * ease;
      s.pitch += (beastMix(lean, climb, air) - s.pitch) * (started ? Math.min(1, dt * 5) : 1);
      s.roll += (beastClamp(-turn * 0.5, -0.8, 0.8) * air - s.roll) * ease;

      // Wings: beating, gliding, diving or folded away.
      const beat = flap ?? (flying ? beastClamp(0.55 + climb * 2 - s.dive) : 0);
      s.flapping += (beat - s.flapping) * Math.min(1, dt * 2.5);
      s.fire += ((s.breathing ? 1 : 0) - s.fire) * Math.min(1, dt * 6);
      s.flapPhase += dt * beastMix(2.2, 5.4, beastClamp(s.flapping)) * alive;
      const spread = Math.max(air * (1 - s.dive * 0.72), roar * 0.85, strike * 0.45, input.spread || 0) * alive;
      s.fold += (1 - spread - s.fold) * (started ? Math.min(1, dt * 4.5) : 1);
      const swing = Math.sin(s.flapPhase) * beastClamp(s.flapping) * air;

      // The body: hips rise and fall with the stride and the wing beat.
      const step = s.phase * Math.PI * 2;
      const bob = Math.cos(step * 2) * 0.035 * going * tall / 1.6 + breath * 0.008 - swing * 0.22 * air;
      const crouch = going * quick * 0.07 * tall + (wind * 0.16 + hit * 0.1) * tall;
      const lieDown = dead * (tall - plan.points[plan.hips].r * 1.15);
      const pitch = -s.pitch - wind * 0.08 + hit * 0.1 - roar * 0.1 * (gait === 'quad' ? 1 : 0.5) + (act?.name === 'attack' ? strike * 0.08 : 0);
      tilt.rotation.z = s.roll + dead * 1.35 * (gait === 'spider' ? 2.2 : 1);
      tilt.position.y = gait === 'spider' ? dead * 1.6 : dead * plan.points[plan.hips].r * 0.6;
      const root = plan.joints.findIndex((j) => j.parent < 0);
      locals[root].setFromEuler(euler.set(pitch, Math.sin(step) * 0.04 * going, Math.sin(step) * 0.035 * going, 'YXZ'));
      turns[root].copy(locals[root]); bones[root].quaternion.copy(turns[root]);
      places[root].set(rest[root].x, rest[root].y + (s.base + bob - crouch) * (1 - air) + bob * air - lieDown, rest[root].z + (strike * 0.45 - wind * 0.25 - hit * 0.22) * tall / 1.6);
      bones[root].position.copy(places[root]);

      // Spine, neck and head: they breathe, sway, look, lunge, rear back to roar and sag in death.
      const upper = plan.ids.slice(plan.hips + 1);
      const neckFrom = plan.chest - plan.hips, necks = upper.length - neckFrom;
      upper.forEach((i, n) => {
        if (i === root) return;
        const isNeck = n >= neckFrom - 0, k = isNeck ? (n - neckFrom + 1) / Math.max(1, necks) : 0, isHead = i === plan.head;
        let rx = isNeck ? Math.sin(t * 1.3 - n * 0.6) * 0.02 * alive : breath * 0.008;
        let ry = Math.sin(t * 0.55 - n * 0.35) * (isNeck ? 0.075 : 0.015) * alive - Math.sin(step) * 0.03 * going + turn * (isNeck ? 0.14 : 0.04);
        let rz = 0;
        if (isNeck) {
          const share = 1 / Math.max(1, necks);
          rx += (-roar * 0.55 - wind * 0.9 + strike * 1.15 + hit * 0.55 + dead * 0.9) * share;
          // In flight the neck reaches out straight; running, it lowers.
          rx += (air * 0.95 + going * quick * 0.35) * share * (isHead ? -0.9 : 0.9) * (name === 'giant' ? 0.1 : 1);
          if (roar) { ry += Math.sin(t * 22) * 0.012 * roar; rz += Math.sin(t * 17 + k * 3) * 0.02 * roar; }
          rx -= s.fire * air * 0.12 * share;
          if (isHead) { rx += roar * -0.12 - wind * 0.1 + strike * -0.35; rz += dead * 0.3; }
        }
        follow(i, rx, ry, rz);
      });
      if (made.jawBone !== null) {
        const open = ((name === 'wolf' ? 0 : 0.04) + Math.max(0, breath) * 0.04 + roar * 0.72 + wind * 0.55 + (act?.name === 'attack' ? beastSmooth(0.25, 0.36, act.t) * (1 - beastSmooth(0.4, 0.5, act.t)) * 0.3 : 0) + (s.breathing ? 0.55 : 0) + hit * 0.3 + dead * 0.3 + going * quick * 0.12 * (name === 'wolf' ? 2 : 1)) * (name === 'spider' ? 0.5 : 1);
        follow(made.jawBone, open);
      }

      // Tail: a travelling wave; stiffer and level in the air; drops in death.
      for (let n = plan.hips - 1, k = 0; n >= 0; n -= 1, k += 1) {
        const far = (k + 1) / plan.hips;
        if (name === 'spider') { follow(plan.ids[n], breath * 0.03 + wind * 0.3); continue; }
        const wave = Math.sin(t * (1.5 + going * 2) - k * 0.55) * (0.07 + going * 0.04) * alive * (0.4 + far);
        const lift = Math.sin(t * 1.1 - k * 0.7) * 0.025 * alive - air * (swing * 0.07 * far + 0.035) + (s.pitch * -0.05) - dead * 0.055 + roar * 0.05 * far;
        follow(plan.ids[n], lift, wave + turn * 0.12 * far, 0);
      }

      // Arms (giant, dinosaur, raptor).
      plan.arms.forEach((arm) => {
        const w = step + (arm.side > 0 ? Math.PI : 0);
        const big = name === 'giant';
        const smash = arm.side > 0 || !big ? wind : wind * 0.8;
        const ax = Math.sin(w) * (big ? 0.55 : 0.12) * going + breath * 0.02 - smash * (big ? 2.7 : 0.7) - strike * (big ? 0.9 : 0.4) - roar * (big ? 0.55 : 0.3) - air * 0.4;
        follow(arm.ids[0], ax, 0, arm.side * (roar * 0.7 + smash * 0.25 + Math.sin(t * 1.2) * 0.02));
        follow(arm.ids[1], -(big ? 0.25 : 0.1) * going - smash * (big ? 0.5 : -0.3) - roar * 0.5 + strike * 0.3 + dead * -0.6);
        follow(arm.ids[2], -roar * 0.2);
        follow(arm.ids[3], 0);
      });

      // Legs: plant each foot on the ground and solve the knee.
      legInfo.forEach((leg) => {
        const [hipId, kneeId, ankleId, footId] = leg.ids;
        let offset = leg.phase;
        if (gait === 'quad') offset = leg.pair === 0 ? (leg.side > 0 ? 0 : 0.5) : beastMix(leg.side > 0 ? 0.25 : 0.75, leg.side > 0 ? 0.5 : 0, quick);
        const st = beastStride(s.phase + offset, duty);
        const home = leg.home;
        const fx = home[0], fz = home[2] + st.z * long * going;
        let fy = home[1] + (land && air < 0.5 ? heightAt(fx, fz) : 0) + st.lift * going * beastMix(0.16, 0.3, quick) * tall * (gait === 'spider' ? 0.6 : 1);
        let foot = [fx, fy, fz];
        if (gait === 'spider') {
          const front = leg.pair === 0 ? 1 : 0;
          if (front && (wind || strike || roar)) foot = beastAdd(foot, [0, (wind + roar) * 1.5 + strike * 0.3, strike * 0.3]);
          if (dead) foot = beastLerp(foot, beastAdd(leg.joints[0], [leg.side * 0.35, 0.55, (1.5 - leg.pair) * 0.2]), dead);
        } else {
          if (leg.pair === 1 && wind + strike > 0 && leg.side > 0 && name !== 'giant') foot = beastAdd(foot, [leg.side * 0.1, (wind * 0.5 + strike * 0.15) * tall, strike * 0.45 * tall]);
          if (dead) foot = beastLerp(foot, beastAdd(leg.joints[0], beastMul(beastSub(home, leg.joints[0]), 0.72)), dead);
        }
        const up = plan.joints[hipId].parent;
        spot(hipId);
        const hip = [places[hipId].x, places[hipId].y, places[hipId].z];
        // Flying: tuck the legs up under the body.
        const tuckQ = turns[up];
        const tucked = vecA.set(home[0] - leg.joints[0][0], (home[1] - leg.joints[0][1]) * 0.62, home[2] - leg.joints[0][2] - (leg.pair === 0 ? tall * 0.55 : 0.05 * tall)).applyQuaternion(tuckQ);
        const target = beastLerp(foot, beastAdd(hip, [tucked.x, tucked.y, tucked.z]), gait === 'spider' ? 0 : air);
        const metaSwing = (st.planted ? 0 : st.lift * 0.6) * going + air * (leg.pair === 0 ? 0.9 : 0.2);
        const meta = vecB.set(leg.drop[0], leg.drop[1], leg.drop[2]).applyEuler(euler.set(metaSwing, 0, 0)).toArray();
        const ankle = beastAdd(target, meta);
        const { knee, end } = beastReach(hip, ankle, leg.upper, leg.lower, leg.pole);
        aim(hipId, rest[kneeId], beastSub(knee, hip));
        spot(kneeId);
        aim(kneeId, rest[ankleId], beastSub(end, knee));
        spot(ankleId);
        aim(ankleId, rest[footId], beastMul(meta, -1));
        if (footId !== undefined) {
          spot(footId);
          put(footId, turnFrom.setFromEuler(euler.set((st.planted ? 0 : st.lift * 0.5) * going + air * 0.9 + lean * (1 - air) * -1 + dead * 0.6, 0, 0)));
        }
      });

      // Wings.
      plan.wings.forEach((w) => {
        const [a, b, c] = w.ids, side = w.side, fold = beastClamp(s.fold), chest = turns[plan.ids[plan.chest]];
        const flap1 = Math.sin(s.flapPhase) * beastClamp(s.flapping) * air, flap2 = Math.sin(s.flapPhase - 0.9) * beastClamp(s.flapping) * air;
        const upstroke = Math.max(0, Math.cos(s.flapPhase)) * beastClamp(s.flapping) * air;
        const open = (from, to, lift, sweep) => {
          const x = (to[0] - from[0]) * side, y = to[1] - from[1], z = to[2] - from[2];
          const r = Math.hypot(x, y), angle = Math.atan2(y, x) + lift;
          return [side * Math.cos(angle) * r, Math.sin(angle) * r, z - sweep * Math.abs(x)];
        };
        const shut = (dir) => [dir[0] * side, dir[1], dir[2]];
        const pose = (i, to, spreadDir, foldDir, k) => {
          const u = beastUnit(spreadDir), v = beastUnit(shut(foldDir));
          const d = beastUnit(beastLerp(u, v, k));
          vecB.set(d[0], d[1], d[2]).applyQuaternion(chest);
          spot(i);
          aim(i, to, [vecB.x, vecB.y, vecB.z]);
        };
        const glide = air * (1 - beastClamp(s.flapping)) * 0.16;
        const k = beastSmooth(0, 1, fold);
        const banner = Math.sin(t * 1.6 + side) * 0.02;
        pose(a, rest[b], open(w.shoulder, w.elbow, flap1 * 0.75 - 0.1 + glide + roar * 0.28 + banner, s.dive * 0.9), [0.2, 0.62, -0.75], k);
        pose(b, rest[c], open(w.elbow, w.wrist, flap2 * 0.7 + glide * 0.4 + roar * 0.1 - upstroke * 0.15, upstroke * 0.5 + s.dive * 0.7), [0.12, -0.1, 0.99], beastClamp(k + upstroke * 0.18));
        w.fingers.forEach((f, n) => {
          const [one, two] = f.ids, late = Math.sin(s.flapPhase - 1.7 - n * 0.2) * beastClamp(s.flapping) * air;
          const lift = late * 0.42 + roar * 0.05 - dead * 0.5, sweep = upstroke * 0.45 + s.dive * 1.1;
          const tail = [[0.14, -0.26, -0.96], [0.1, -0.4, -0.92], [0.07, -0.55, -0.83], [0.05, -0.66, -0.74]][n] || [0.05, -0.6, -0.8];
          pose(one, rest[two], open(w.wrist, f.mid, lift, sweep), tail, k);
          const tipRest = vecA.set(...f.tip).clone();
          const bent = open(f.mid, f.tip, lift * 1.2 + late * 0.15, sweep * 1.2);
          pose(two, tipRest, bent, [tail[0] * 0.3, tail[1] - 0.12, tail[2]], k);
        });
      });

      // Bones keep their rest places; only the root moves.
      object.updateMatrixWorld(true);
      const flash = hit * 0.35;
      materials.hide.userData.uniforms.beastFlash.value = flash;
      materials.eyes.color.setScalar(1.7 * (1 - dead * 0.9));

      // Fire from the mouth.
      if (object.parent && fire.group.parent !== object.parent) object.parent.add(fire.group);
      bones[plan.head].getWorldQuaternion(headQ);
      bones[plan.head].localToWorld(mouth.copy(mouthRest));
      aimAt.set(0, -0.14 - s.air * 0.06, 1).applyQuaternion(headQ).normalize();
      carry.copy(object.position).sub(before).multiplyScalar(started && dt > 0 ? 1 / dt : 0);
      if (carry.lengthSq() > 10000) carry.set(0, 0, 0);
      before.copy(object.position);
      fire.step(dt, mouth, aimAt, s.breathing && !dead, carry);
      started = true;
      return me;
    },
    dispose() {
      fire.dispose(); object.removeFromParent();
      for (const m of meshes) m.geometry.dispose();
      for (const m of Object.values(materials)) m.dispose();
      map.dispose(); veins?.dispose(); skeleton.dispose();
    },
  };

  // A saddle on the back for a rider.
  const seat = new THREE.Group(), chestBone = bones[plan.ids[Math.max(plan.hips, plan.chest - 1)]];
  const sp = plan.points[Math.max(plan.hips, plan.chest - 1)];
  const massTop = Math.max(sp.r, ...(spec.masses || []).filter((m) => m.at === Math.max(plan.hips, plan.chest - 1)).map((m) => m.o[1] + m.r[1]));
  seat.position.set(0, massTop * 0.96, 0.22); chestBone.add(seat);
  me.seat = seat;
  me.move(0);
  return me;
}

/* ---------------------------------------------------------------- flying it: the game */

/* The land for flying: a ring of mountains round a lake, with gentle wooded shores. */
function dragonFlightLand(seed = 1) {
  const off = (seed % 97) * 13.7, water = 0;
  const noise = (x, z) => beastNoise(x + off, 0.5, z - off);
  const fbm = (x, z) => noise(x, z) * 0.55 + noise(x * 2.1, z * 2.1) * 0.27 + noise(x * 4.3, z * 4.3) * 0.12 + noise(x * 8.9, z * 8.9) * 0.06;
  const ridge = (x, z) => { let sum = 0, a = 1, f = 1, hold = 1; for (let i = 0; i < 5; i += 1) { const r = (1 - Math.abs(noise(x * f, z * f) * 2 - 1)) ** 2; sum += r * a * hold; hold = beastClamp(r * 1.8); a *= 0.5; f *= 2.05; } return sum / 1.6; };
  const height = (x, z) => {
    const d = Math.hypot(x, z) + (noise(x * 0.006, z * 0.006) - 0.5) * 190;
    const shore = beastSmooth(120, 300, d), mount = beastSmooth(230, 640, d);
    const hills = (fbm(x * 0.012, z * 0.012) - 0.35) * 46;
    const peaks = ridge(x * 0.0042, z * 0.0042) * 250 * mount;
    let h = beastMix(-26, hills + 7, shore) + peaks + (fbm(x * 0.05, z * 0.05) - 0.5) * 6 * shore;
    // A few islands in the lake.
    h += Math.max(0, noise(x * 0.016 + 9, z * 0.016 + 4) - 0.68) * 150 * (1 - shore);
    return h;
  };
  return { height, water, floor: (x, z) => Math.max(water, height(x, z)) };
}

/**
 * The flying itself, without pictures. state: { x, y, z, yaw, pitch, speed, stamina, health }; input: { pitch: -1..1
 * (up), turn: -1..1 (left), flap, dive }. floor(x, z) is the ground or water. Returns the same state, moved.
 */
function dragonFlightStep(state, input, dt, floor = () => 0, edge = 760) {
  const s = state, boost = input.flap && s.stamina > 0.02;
  s.turn = (s.turn || 0) + (beastClamp(input.turn || 0, -1, 1) - (s.turn || 0)) * Math.min(1, dt * 4);
  s.yaw += s.turn * dt * beastMix(1.5, 0.95, beastClamp((s.speed - 18) / 40));
  let want = beastClamp(input.pitch || 0, -1, 1) * 0.75 - (input.dive ? 0.75 : 0);
  // Too slow to hold the nose up.
  if (s.speed < 15) want = Math.min(want, (s.speed - 15) * 0.06);
  if (s.y > 330) want = Math.min(want, (330 - s.y) * 0.02);
  s.pitch += (beastClamp(want, -1.1, 0.75) - s.pitch) * Math.min(1, dt * 2.6);
  // Climbing spends speed, diving gains it, flapping adds it, the air takes it back.
  s.speed += (-Math.sin(s.pitch) * 22 + (boost ? 17 : 0) + (24 - s.speed) * 0.22 - Math.max(0, s.speed - 45) * 0.3) * dt;
  s.speed = beastClamp(s.speed, 10, 75);
  s.stamina = beastClamp(s.stamina + (boost ? -0.16 : input.dive ? 0.14 : 0.09) * dt);
  const flat = Math.cos(s.pitch) * s.speed * dt;
  s.x += Math.sin(s.yaw) * flat; s.z += Math.cos(s.yaw) * flat; s.y += Math.sin(s.pitch) * s.speed * dt;
  // Beyond the mountains the wind turns you home.
  if (Math.hypot(s.x, s.z) > edge) {
    const home = Math.atan2(-s.x, -s.z), by = Math.atan2(Math.sin(home - s.yaw), Math.cos(home - s.yaw));
    s.yaw += beastClamp(by, -1, 1) * dt * 1.6;
  }
  const low = floor(s.x, s.z) + 3.2;
  s.bumped = false;
  if (s.y < low) {
    const hard = s.pitch < -0.3 && s.speed > 30;
    if (hard && !(s.stunned > 0)) { s.health = beastClamp(s.health - 0.12); s.speed *= 0.55; s.bumped = true; s.stunned = 1; }
    s.y = low; s.pitch = Math.max(s.pitch, 0.12);
  }
  s.stunned = Math.max(0, (s.stunned || 0) - dt);
  return s;
}

/* Whether the flight from a to b went through a ring: { x, y, z, yaw, r }. */
function dragonFlightThrough(a, b, gate) {
  const nx = Math.sin(gate.yaw), nz = Math.cos(gate.yaw);
  const before = (a.x - gate.x) * nx + (a.z - gate.z) * nz, after = (b.x - gate.x) * nx + (b.z - gate.z) * nz;
  if ((before <= 0) === (after <= 0)) return false;
  const k = before / (before - after), x = beastMix(a.x, b.x, k) - gate.x, y = beastMix(a.y, b.y, k) - gate.y, z = beastMix(a.z, b.z, k) - gate.z;
  return Math.hypot(x, y, z) < gate.r;
}

/* Rings on a loop round the lake, each clear of the ground. */
function dragonFlightCourse(seed, count, floor) {
  const random = beastDice(seed + 41), gates = [];
  for (let i = 0; i < count; i += 1) {
    const a = (i / count) * Math.PI * 2, r = 230 + Math.sin(a * 3 + seed) * 55 + (random() - 0.5) * 40;
    const x = Math.sin(a) * r, z = Math.cos(a) * r;
    let top = 0;
    for (let dx = -30; dx <= 30; dx += 15) for (let dz = -30; dz <= 30; dz += 15) top = Math.max(top, floor(x + dx, z + dz));
    gates.push({ x, z, y: top + 16 + random() * 26, yaw: a + Math.PI / 2, r: 11 });
  }
  return gates;
}

/* Soft clumps at several sizes that tile: the grain of soil, tuft and stone. */
function beastGrain(seed, size) {
  const data = new Uint8Array(size * size * 4);
  const tile = (x, y, cells) => {
    const u = (x / size) * cells, v = (y / size) * cells, i = Math.floor(u), j = Math.floor(v), a = beastSmooth(0, 1, u - i), b = beastSmooth(0, 1, v - j);
    const at = (p, q) => beastHash((i + p) % cells, (j + q) % cells, seed + cells);
    return beastMix(beastMix(at(0, 0), at(1, 0), a), beastMix(at(0, 1), at(1, 1), a), b);
  };
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const h = tile(x, y, 8) * 0.4 + tile(x, y, 19) * 0.3 + tile(x, y, 47) * 0.2 + tile(x, y, 111) * 0.1, i = (y * size + x) * 4;
    data[i] = beastClamp((h - 0.5) * 1.7 + 0.5) * 255; data[i + 1] = data[i]; data[i + 3] = 255;
  }
  return data;
}

/* The world's meshes: land coloured by height and steepness, forests, rocks and water. */
function dragonFlightScenery(THREE, land, seed, quality) {
  const group = new THREE.Group(), owned = [];
  const add = (geometry, material, cast = false) => { owned.push(geometry, material); const m = new THREE.Mesh(geometry, material); m.castShadow = cast; m.receiveShadow = true; group.add(m); return m; };
  const span = 1900, cuts = quality > 0 ? 300 : 200;
  const ground = new THREE.PlaneGeometry(span, span, cuts, cuts).rotateX(-Math.PI / 2);
  const p = ground.attributes.position;
  for (let i = 0; i < p.count; i += 1) p.setY(i, land.height(p.getX(i), p.getZ(i)));
  ground.computeVertexNormals();
  const n = ground.attributes.normal, colours = new Float32Array(p.count * 3), c = new THREE.Color(), rock = new THREE.Color('#6d655a'), dark = new THREE.Color('#453f3a'), grass = new THREE.Color('#46561f'), dry = new THREE.Color('#7d6f34'), sand = new THREE.Color('#9b8660'), snow = new THREE.Color('#e9eef4');
  for (let i = 0; i < p.count; i += 1) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), flat = n.getY(i);
    c.copy(grass).lerp(dry, beastSmooth(0.45, 0.7, beastNoise(x * 0.02, 1, z * 0.02)));
    c.lerp(sand, beastSmooth(4, 0.5, y));
    c.lerp(rock, Math.max(beastSmooth(0.86, 0.66, flat), beastSmooth(70, 125, y + beastNoise(x * 0.04, 2, z * 0.04) * 40)));
    c.lerp(dark, beastSmooth(0.5, 0.7, beastNoise(x * 0.015, y * 0.12, z * 0.015)) * beastSmooth(0.9, 0.6, flat));
    c.lerp(snow, beastSmooth(128, 150, y + (beastNoise(x * 0.05, 3, z * 0.05) - 0.5) * 50) * beastSmooth(0.42, 0.72, flat));
    c.multiplyScalar(0.82 + beastNoise(x * 0.22, y * 0.22, z * 0.22) * 0.36);
    colours.set([c.r, c.g, c.b], i * 3);
  }
  ground.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  // A grain of stone and tuft over everything, wrapped from above and the sides.
  const grain = beastTexture(THREE, beastGrain(seed + 3, 256), 256);
  owned.push(grain);
  const soil = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93 });
  soil.onBeforeCompile = (shader) => {
    shader.uniforms.grain = { value: grain };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSoil; varying vec3 vSoilN;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSoil = position; vSoilN = normal;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSoil; varying vec3 vSoilN; uniform sampler2D grain;')
      .replace('#include <color_fragment>', `#include <color_fragment>
vec3 gw = pow(abs(normalize(vSoilN)), vec3(3.0)); gw /= gw.x + gw.y + gw.z;
float g1 = texture2D(grain, vSoil.zy * vec2(0.02, 0.06)).r * gw.x + texture2D(grain, vSoil.xz * 0.028).r * gw.y + texture2D(grain, vSoil.xy * vec2(0.02, 0.06)).r * gw.z;
float g2 = texture2D(grain, vSoil.xz * 0.19 + vSoil.y * 0.11).r;
diffuseColor.rgb *= (0.6 + 0.7 * g1) * (0.78 + 0.42 * g2);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
  float det = dot(sx, r1) * faceDirection, high = (g1 * 3.0 + g2 * 0.5) * (1.15 - gw.y);
  normal = normalize(abs(det) * normal - sign(det) * (dFdx(high) * r1 + dFdy(high) * r2)); }`);
  };
  soil.customProgramCacheKey = () => 'dragon-soil';
  add(ground, soil);

  // Pines: ragged tiers of drooping boughs round a trunk, instanced in groves.
  const bag = { position: [], color: [], index: [] }, random = beastDice(seed + 71);
  const green = new THREE.Color();
  const tier = (y, r, h, sides, shade) => {
    const top = bag.position.length / 3;
    bag.position.push(0, y + h, 0); green.set('#2f4a26').multiplyScalar(shade * 1.25); bag.color.push(green.r, green.g, green.b);
    for (let i = 0; i < sides; i += 1) {
      const a = (i / sides) * Math.PI * 2 + y, long = i % 2 ? r * 0.55 : r * (0.9 + random() * 0.25);
      bag.position.push(Math.cos(a) * long, y - (i % 2 ? 0 : r * 0.22), Math.sin(a) * long);
      green.set('#1d3019').multiplyScalar(shade * (i % 2 ? 0.7 : 1.1)); bag.color.push(green.r, green.g, green.b);
    }
    for (let i = 0; i < sides; i += 1) bag.index.push(top, top + 1 + ((i + 1) % sides), top + 1 + i);
  };
  for (let i = 0; i < 5; i += 1) tier(1.3 + i * 1.22, 2.3 - i * 0.39, 1.9, 10, 0.8 + i * 0.11);
  const trunkAt = bag.position.length / 3, wood = new THREE.Color('#3a2a1c');
  for (const y of [0, 3.5]) for (let i = 0; i < 6; i += 1) { bag.position.push(Math.cos(i) * 0.28 * (1 - y / 8), y - 0.5, Math.sin(i) * 0.28 * (1 - y / 8)); bag.color.push(wood.r, wood.g, wood.b); }
  for (let i = 0; i < 6; i += 1) { const a = trunkAt + i, b = trunkAt + ((i + 1) % 6); bag.index.push(a, a + 6, b, b, a + 6, b + 6); }
  const pine = new THREE.BufferGeometry();
  pine.setAttribute('position', new THREE.Float32BufferAttribute(bag.position, 3)); pine.setAttribute('color', new THREE.Float32BufferAttribute(bag.color, 3)); pine.setIndex(bag.index);
  pine.computeVertexNormals();
  const needles = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, flatShading: true });
  const want = quality > 0 ? 7200 : 3000, sectors = 8, matrix = new THREE.Matrix4(), q = new THREE.Quaternion(), at = new THREE.Vector3(), sc = new THREE.Vector3(), upAxis = new THREE.Vector3(0, 1, 0);
  const groves = Array.from({ length: sectors }, () => new THREE.InstancedMesh(pine, needles, Math.ceil(want / 4)));
  let planted = 0;
  for (const g of groves) g.count = 0;
  for (let tries = 0; planted < want && tries < want * 12; tries += 1) {
    const a = random() * Math.PI * 2, r = 80 + Math.sqrt(random()) * 640, x = Math.sin(a) * r, z = Math.cos(a) * r;
    if (beastNoise(x * 0.018, 5, z * 0.018) < 0.47) continue;
    const y = land.height(x, z), slope = Math.abs(land.height(x + 3, z) - y) + Math.abs(land.height(x, z + 3) - y);
    if (y < 1.2 || y > 100 || slope > 4.4) continue;
    const k = 0.6 + random() * 0.9;
    matrix.compose(at.set(x, y, z), q.setFromAxisAngle(upAxis, random() * 7), sc.set(k, k * (0.85 + random() * 0.5), k));
    const trees = groves[Math.min(sectors - 1, Math.floor((a / (Math.PI * 2)) * sectors))];
    if (trees.count >= Math.ceil(want / 4)) continue;
    trees.setMatrixAt(trees.count, matrix);
    trees.setColorAt(trees.count, green.setRGB(0.75 + random() * 0.6, 0.8 + random() * 0.45, 0.7 + random() * 0.4));
    trees.count += 1; planted += 1;
  }
  for (const trees of groves) { trees.computeBoundingSphere?.(); group.add(trees); owned.push(trees); }
  owned.push(pine, needles);

  // Boulders along the shores and slopes.
  const stone = new THREE.IcosahedronGeometry(1, 2), sp = stone.attributes.position;
  for (let i = 0; i < sp.count; i += 1) { const k = 0.55 + beastNoise(sp.getX(i) * 1.9, sp.getY(i) * 1.9, sp.getZ(i) * 1.9) * 0.75 + beastNoise(sp.getX(i) * 5, sp.getY(i) * 5, sp.getZ(i) * 5) * 0.2; sp.setXYZ(i, sp.getX(i) * k, sp.getY(i) * k * 0.75, sp.getZ(i) * k); }
  stone.computeVertexNormals();
  const granite = new THREE.MeshStandardMaterial({ color: '#5b554c', roughness: 0.95, flatShading: true });
  const rocks = new THREE.InstancedMesh(stone, granite, 700);
  let laid = 0;
  for (let tries = 0; laid < 700 && tries < 6000; tries += 1) {
    const a = random() * Math.PI * 2, r = 60 + random() * 560, x = Math.sin(a) * r, z = Math.cos(a) * r, y = land.height(x, z);
    if (y < -3 || y > 120) continue;
    const k = 0.7 + random() ** 3 * 5;
    matrix.compose(at.set(x, y, z), q.setFromAxisAngle(upAxis, random() * 7), sc.set(k, k, k));
    rocks.setMatrixAt(laid, matrix); laid += 1;
  }
  rocks.count = laid; rocks.receiveShadow = true; group.add(rocks); owned.push(stone, granite, rocks);

  // The lake.
  const waves = beastWaves(THREE, seed);
  owned.push(waves);
  const lake = add(new THREE.PlaneGeometry(span, span).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#1b4550', roughness: 0.17, metalness: 0.7, normalMap: waves, normalScale: new THREE.Vector2(0.16, 0.16) }));
  lake.position.y = land.water;
  return {
    group,
    move(t) { waves.offset.set(t * 0.006, t * 0.01); },
    dispose() { for (const o of owned) o.dispose?.(); group.removeFromParent(); },
  };
}

/* A tile of ripples that repeats without a seam. */
function beastWaves(THREE, seed) {
  const size = 256, data = new Uint8Array(size * size * 4);
  const trains = [[3, 1], [-2, 5], [7, 4], [-9, 2], [5, -11], [13, 8], [-6, -14], [17, -3]].map(([a, b], k) => [a, b, k * 2.4 + seed, 1 / Math.hypot(a, b)]);
  const wave = (u, v) => trains.reduce((sum, [a, b, shift, high]) => sum + Math.sin(((u * a + v * b) * Math.PI) / 128 + shift) * high, 0) * 4;
  for (let v = 0; v < size; v += 1) for (let u = 0; u < size; u += 1) {
    const i = (v * size + u) * 4;
    data[i] = beastClamp(128 + (wave(u - 1, v) - wave(u + 1, v)) * 110, 0, 255); data[i + 1] = beastClamp(128 + (wave(u, v - 1) - wave(u, v + 1)) * 110, 0, 255); data[i + 2] = 255; data[i + 3] = 255;
  }
  const t = beastTexture(THREE, data, size);
  t.repeat.set(37, 37);
  return t;
}

/* A hooded rider, sculpted like the creatures, seated. */
function dragonFlightRider(THREE) {
  const group = new THREE.Group(), bag = beastBag();
  const shapes = [
    beastMass([0, 0.14, 0], [0.2, 0.17, 0.2], 0), beastLimb([0, 0.16, 0], [0, 0.62, 0.14], 0.17, 0.2, 0), beastMass([0, 0.62, 0.13], [0.25, 0.17, 0.16], 0),
    beastMass([0, 0.93, 0.2], [0.14, 0.17, 0.15], 0, { k: 0.04 }), beastMass([0, 0.9, 0.32], [0.09, 0.11, 0.08], 0, { sub: true }),
    // Cloak falling behind.
    beastLimb([0, 0.68, 0.04], [0, 0.34, -0.34], 0.16, 0.2, 0, { wide: 1.5 }), beastLimb([0, 0.34, -0.34], [0, 0.18, -0.66], 0.18, 0.08, 0, { wide: 1.8 }),
  ];
  for (const s of [1, -1]) shapes.push(
    beastLimb([s * 0.22, 0.66, 0.14], [s * 0.32, 0.42, 0.26], 0.085, 0.065, 0), beastLimb([s * 0.32, 0.42, 0.26], [s * 0.12, 0.34, 0.52], 0.065, 0.045, 0), beastMass([s * 0.11, 0.34, 0.55], [0.05, 0.05, 0.06], 0),
    beastLimb([s * 0.12, 0.13, 0.02], [s * 0.46, 0.02, 0.28], 0.11, 0.075, 0, { group: s > 0 ? 1 : 2 }), beastLimb([s * 0.46, 0.02, 0.28], [s * 0.56, -0.38, 0.16], 0.075, 0.055, 0, { group: s > 0 ? 1 : 2 }), beastLimb([s * 0.56, -0.4, 0.14], [s * 0.57, -0.44, 0.3], 0.065, 0.05, 0, { group: s > 0 ? 1 : 2 }),
  );
  const surface = beastSculpt(shapes, 0.022, 0.08);
  const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
  const cloth = lin('#141f30'), leather = lin('#4a2d18'), face = lin('#0a0807'), trim = lin('#b08a3c');
  for (let i = 0; i < surface.position.length; i += 3) {
    const x = surface.position[i], y = surface.position[i + 1], z = surface.position[i + 2];
    let c = y < 0.2 && Math.abs(x) > 0.14 ? leather : cloth;
    if (y > 0.8 && y < 1.0 && z > 0.25 && Math.abs(x) < 0.09) c = face;
    if (Math.abs(y - 0.36) < 0.025 && z > -0.1 && Math.abs(x) < 0.22) c = trim;
    const shade = 0.75 + beastNoise(x * 24, y * 24, z * 24) * 0.5;
    beastPoint(bag, [x, y, z], surface.normal.slice(i, i + 3), [c[0] * shade, c[1] * shade, c[2] * shade], 0);
  }
  bag.index.push(...surface.index);
  const geometry = beastGeometry(THREE, bag), material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true; group.add(mesh);
  return { group, dispose() { geometry.dispose(); material.dispose(); group.removeFromParent(); } };
}

/**
 * A whole dragon flying game over mountains and a lake: rings to fly through against the clock, watchtower beacons
 * to set alight with fire breath, a chase camera and a HUD. Keys: W/S nose down/up (arrows too), A/D turn, Space
 * flap and boost, Shift dive, F or J fire, R roar, Enter restart.
 *
 * const game = dragonFlight(THREE, { renderer, scene, camera }); each frame: game.update(dt); game.render().
 * options: seed, kind ('dragon' or 'wyvern'), colours, mood, gates, quality 0|1, rider, hud (false for none),
 * onFinish(state). game.state, game.dragon, game.dispose().
 */
function dragonFlight(THREE, { renderer, scene, camera, seed = 3, kind = 'dragon', colours, colors, mood = 'evening', gates = 12, quality = 1, rider = true, hud = true, sound = true, onFinish, film = {} } = {}) {
  const land = dragonFlightLand(seed);
  const light = outdoorLight(THREE, { renderer, scene, mood, density: mood === 'night' ? 0.002 : 0.00135, reach: 30 });
  const picture = lens(THREE, renderer, { glow: 0.42, over: 1.1, exposure: 1.08, colour: 1.1, contrast: 1.08, warm: 0.035, edge: 0.3, grain: 0.012, samples: quality > 0 ? 4 : 0, ...film });
  if (camera.far < 4000) { camera.far = 4000; }
  camera.near = 0.5; camera.fov = 62; camera.updateProjectionMatrix();
  const fill = new THREE.DirectionalLight('#bcd0ff', mood === 'night' ? 0.5 : 1.1);
  scene.add(fill, fill.target);
  const world = dragonFlightScenery(THREE, land, seed, quality);
  scene.add(world.group);
  const dragon = beast(THREE, { kind: kind === 'wyvern' ? 'wyvern' : 'dragon', seed, colours: colours || colors, quality, sun: light.direction });
  dragon.object.rotation.order = 'YXZ';
  scene.add(dragon.object);
  const rides = rider ? dragonFlightRider(THREE) : null;
  if (rides) { rides.group.scale.setScalar(1.35); dragon.seat.add(rides.group); }
  dragon.fire.reach = 2.6;

  const sounds = sound ? soundscape({ engine: false, volume: 0.6 }) : null;

  const course = dragonFlightCourse(seed, gates, land.floor);
  const owned = [];
  const keep = (x) => { owned.push(x); return x; };
  // Rings: a carved stone band with glowing runes and a faint veil.
  const hoop = keep(new THREE.TorusGeometry(11, 0.55, 10, 72)), inner = keep(new THREE.TorusGeometry(10.3, 0.13, 6, 96)), rune = keep(new THREE.OctahedronGeometry(0.75)), veil = keep(new THREE.CircleGeometry(10.2, 48));
  const stoneMat = keep(new THREE.MeshStandardMaterial({ color: '#4b443a', roughness: 0.7, metalness: 0.4 }));
  const rings = course.map((gate) => {
    const group = new THREE.Group(), glow = keep(new THREE.MeshBasicMaterial({ color: '#3fc8ff' })), mist = keep(new THREE.MeshBasicMaterial({ color: '#3fc8ff', transparent: true, opacity: 0.07, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    group.add(new THREE.Mesh(hoop, stoneMat), new THREE.Mesh(inner, glow), new THREE.Mesh(veil, mist));
    for (let i = 0; i < 10; i += 1) { const m = new THREE.Mesh(rune, glow), a = (i / 10) * Math.PI * 2; m.position.set(Math.cos(a) * 11.6, Math.sin(a) * 11.6, 0); m.rotation.z = a; group.add(m); }
    group.position.set(gate.x, gate.y, gate.z); group.rotation.y = gate.yaw;
    scene.add(group);
    return { group, glow, mist };
  });
  // Watchtowers to set alight.
  const towers = [];
  const shaft = keep(new THREE.CylinderGeometry(3, 4.2, 22, 10, 6)), deck = keep(new THREE.CylinderGeometry(4.6, 3.4, 2, 10)), merlon = keep(new THREE.BoxGeometry(1.4, 1.6, 1)), roofPost = keep(new THREE.CylinderGeometry(0.25, 0.25, 4, 6)), coals = keep(new THREE.ConeGeometry(1.8, 2.2, 9));
  const wall = keep(beastTexture(THREE, beastSkinMap('hide', seed + 9, 256), 256));
  wall.repeat.set(3, 3);
  const masonry = keep(new THREE.MeshStandardMaterial({ color: '#8a8072', roughness: 0.92, bumpMap: wall, bumpScale: 3 }));
  const timber = keep(new THREE.MeshStandardMaterial({ color: '#3b2616', roughness: 0.9 }));
  for (let i = 0; i < course.length; i += 3) {
    const g = course[i], out = i % 2 ? 46 : -42, x = g.x + Math.sin(g.yaw + Math.PI / 2) * out, z = g.z + Math.cos(g.yaw + Math.PI / 2) * out, base = Math.max(land.height(x, z), 0);
    const tower = new THREE.Group(), coal = keep(new THREE.MeshStandardMaterial({ color: '#1c130e', roughness: 1, emissive: '#000000' }));
    const put_ = (geometry, material, px, py, pz) => { const m = new THREE.Mesh(geometry, material); m.position.set(px, py, pz); m.castShadow = true; m.receiveShadow = true; tower.add(m); return m; };
    put_(shaft, masonry, 0, 7, 0); put_(deck, masonry, 0, 19, 0);
    for (let k = 0; k < 10; k += 1) { const a = (k / 10) * Math.PI * 2; put_(merlon, masonry, Math.sin(a) * 4.1, 20.6, Math.cos(a) * 4.1).rotation.y = a; }
    for (let k = 0; k < 4; k += 1) { const a = (k / 4) * Math.PI * 2 + 0.8; put_(roofPost, timber, Math.sin(a) * 2.6, 21.8, Math.cos(a) * 2.6); }
    put_(coals, coal, 0, 21, 0);
    tower.position.set(x, base, z); scene.add(tower);
    towers.push({ group: tower, coal, top: new THREE.Vector3(x, base + 22, z), lit: false, fire: null });
  }

  const start = course[course.length - 1];
  const state = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, speed: 26, stamina: 1, health: 1, next: 0, time: 0, lit: 0, towers: towers.length, gates: course.length, done: false, best: 0 };
  const reset = () => {
    Object.assign(state, { x: start.x - Math.sin(start.yaw) * 10, z: start.z - Math.cos(start.yaw) * 10, y: start.y + 4, yaw: start.yaw, pitch: 0, speed: 26, stamina: 1, health: 1, next: 0, time: 0, lit: 0, done: false, turn: 0 });
    for (const t of towers) { t.lit = false; t.coal.emissive.set('#000000'); t.fire?.dispose(); t.fire = null; }
  };
  reset();

  // Keys.
  const held = new Set(), target = globalThis.window;
  const down = (e) => {
    if (/^(Arrow|Space)/.test(e.code)) e.preventDefault();
    held.add(e.code);
    if (e.code === 'KeyR' && !e.repeat) dragon.play('roar');
    if (e.code === 'Enter' && state.done) reset();
  };
  const upKey = (e) => held.delete(e.code), blur = () => held.clear();
  target?.addEventListener('keydown', down); target?.addEventListener('keyup', upKey); target?.addEventListener('blur', blur);
  const touch = { pitch: 0, turn: 0, flap: false, dive: false, fire: false };

  // The HUD.
  let panel = null, parts = {};
  if (hud && globalThis.document?.body) {
    panel = globalThis.document.createElement('div');
    panel.style.cssText = 'position:fixed;inset:0;pointer-events:none;font:600 13px/1.4 system-ui,sans-serif;color:#f4ead8;text-shadow:0 1px 4px #000a;letter-spacing:.04em;z-index:5';
    const box = 'position:absolute;padding:12px 16px;background:linear-gradient(#141018bb,#14101877);border:1px solid #c9a35a66;border-radius:10px;backdrop-filter:blur(6px)';
    const bar = (id, colour) => `<div style="width:190px;height:7px;background:#0007;border-radius:4px;margin:3px 0 7px;overflow:hidden"><i data-b="${id}" style="display:block;height:100%;width:100%;background:${colour}"></i></div>`;
    panel.innerHTML = `<div style="${box};left:18px;bottom:18px">HEALTH${bar('health', 'linear-gradient(90deg,#8e1f1f,#e2574c)')}WINGS${bar('stamina', 'linear-gradient(90deg,#1f6f8e,#5fd0ee)')}</div>
<div style="${box};right:18px;bottom:18px;text-align:right"><span data-t="speed" style="font-size:34px;font-weight:800">0</span> KM/H<br>ALT <span data-t="alt">0</span> M</div>
<div style="${box};left:18px;top:18px">SKY RINGS <span data-t="ring" style="font-size:22px;color:#7fdcff"></span><br>BEACONS <span data-t="lit" style="font-size:18px;color:#ffb04a"></span><br>TIME <span data-t="time"></span></div>
<div style="position:absolute;top:20px;left:50%;transform:translateX(-50%);text-align:center"><div data-t="arrow" style="font-size:30px;color:#7fdcff">&#9650;</div><span data-t="far"></span></div>
<div style="position:absolute;bottom:14px;left:50%;transform:translateX(-50%);opacity:.75;white-space:nowrap">W/S dive and climb &middot; A/D turn &middot; SPACE flap &middot; SHIFT stoop &middot; F fire &middot; R roar</div>
<div data-t="end" style="${box};left:50%;top:40%;transform:translate(-50%,-50%);display:none;text-align:center;font-size:18px"></div>`;
    globalThis.document.body.appendChild(panel);
    panel.querySelectorAll('[data-t],[data-b]').forEach((el) => { parts[el.dataset.t || el.dataset.b] = el; });
  }

  const eye = new THREE.Vector3(), lookAt = new THREE.Vector3(), want = new THREE.Vector3(), buffer = new THREE.Vector2();
  let seconds = 0, first = true, shake = 0, bank = 0, over = 0, last = 0, spent = 0, drawn = 0;
  const ratio = renderer.getPixelRatio();
  const me = {
    dragon, state, gates: course, land, towers, touch, restart: reset,
    update(dt = 0.016) {
      dt = beastClamp(dt, 0, 0.05); seconds += dt;
      const on = (...codes) => codes.some((c) => held.has(c));
      const input = {
        pitch: (on('KeyS', 'ArrowDown') ? 1 : 0) - (on('KeyW', 'ArrowUp') ? 1 : 0) + touch.pitch,
        turn: (on('KeyA', 'ArrowLeft') ? 1 : 0) - (on('KeyD', 'ArrowRight') ? 1 : 0) + touch.turn,
        flap: on('Space') || touch.flap, dive: on('ShiftLeft', 'ShiftRight') || touch.dive,
      };
      const firing = on('KeyF', 'KeyJ') || touch.fire;
      const before = { x: state.x, y: state.y, z: state.z };
      dragonFlightStep(state, input, dt, land.floor);
      if (!state.done) state.time += dt;
      if (state.bumped) { dragon.play('hit'); shake = 1; sounds?.impact?.(9); }
      dragon.object.position.set(state.x, state.y - 2, state.z);
      dragon.object.rotation.set(0, state.yaw, 0);
      dragon.breathe(firing);
      const resting = !input.flap && state.pitch < 0.15 && Math.sin(seconds * 0.6) < -0.15;
      dragon.move(dt, { flying: true, climb: state.pitch, turn: state.turn, dive: input.dive || state.pitch < -0.55 ? 1 : 0, flap: input.flap ? 1 : input.dive ? 0 : resting ? 0.05 : 0.6, speed: state.speed });

      // Rings.
      const gate = course[state.next];
      if (gate && dragonFlightThrough(before, state, gate)) {
        state.next += 1; state.stamina = beastClamp(state.stamina + 0.3);
        if (state.next >= course.length && !state.done) {
          state.done = true; state.best = state.best ? Math.min(state.best, state.time) : state.time;
          onFinish?.(state);
        }
      }
      rings.forEach((ring, i) => {
        const now = i === state.next, past = i < state.next;
        ring.glow.color.set(past ? '#3b6a4a' : now ? '#ffc247' : '#3fc8ff').multiplyScalar(now ? 2.2 + Math.sin(seconds * 6) * 0.6 : past ? 0.6 : 1.3);
        ring.mist.color.copy(ring.glow.color); ring.mist.opacity = now ? 0.09 + Math.sin(seconds * 6) * 0.03 : 0.035;
        ring.group.scale.setScalar(now ? 1 + Math.sin(seconds * 4) * 0.02 : 1);
      });
      for (const t of towers) {
        if (!t.lit && dragon.burns(t.top, 22)) {
          t.lit = true; state.lit += 1; state.stamina = 1;
          t.coal.emissive.set('#ff5a10'); t.coal.emissiveIntensity = 2;
          t.fire = beastFire(THREE, { count: 120, size: 5 }); scene.add(t.fire.group);
          t.fire.light.distance = 90;
        }
        if (t.fire) { renderer.getDrawingBufferSize(buffer); t.fire.screen = buffer.y; t.fire.step(dt, want.copy(t.top).setY(t.top.y - 1), lookAt.set(0, 0.35, 0), true); }
      }
      renderer.getDrawingBufferSize(buffer); dragon.fire.screen = buffer.y * 1.5;
      sounds?.update?.({ speed: state.speed, fire: firing, airborne: true });

      // Chase camera: behind and above, lagging a little, wider when fast, rolling with the turn.
      const back = 11.8 + beastClamp((state.speed - 25) / 40) * 2.5, fx = Math.sin(state.yaw), fz = Math.cos(state.yaw), flat = Math.cos(state.pitch * 0.75);
      want.set(state.x - fx * back * flat + fz * state.turn * -1.6, state.y + 6.4 - Math.sin(state.pitch * 0.75) * back, state.z - fz * back * flat - fx * state.turn * -1.6);
      // Breathing fire, the eye moves over one shoulder so the jet is in view.
      over += ((firing ? 1 : 0) - over) * Math.min(1, dt * 3);
      want.x += fz * -11 * over + fx * 2 * over; want.z -= fx * -11 * over - fz * 2 * over; want.y += over * 2.5;
      want.y = Math.max(want.y, land.floor(want.x, want.z) + 2.5);
      if (first) eye.copy(want); else eye.lerp(want, 1 - Math.exp(-dt * 7));
      // Never further behind than the leash, however fast.
      if (eye.distanceTo(want) > 4) eye.sub(want).setLength(4).add(want);
      shake = Math.max(0, shake - dt * 2);
      const roar = dragon.busy === 'roar' ? 0.12 : 0;
      camera.position.copy(eye).add(lookAt.set((Math.random() - 0.5) * (shake + roar), (Math.random() - 0.5) * (shake + roar), 0));
      lookAt.set(state.x + fx * 9 - fz * over, state.y + 0.4 + Math.sin(state.pitch) * 9, state.z + fz * 9 + fx * over);
      camera.lookAt(lookAt);
      bank += (state.turn * -0.14 - bank) * Math.min(1, dt * 3);
      camera.rotateZ(bank);
      const fov = 60 + beastClamp((state.speed - 24) / 40) * 16;
      camera.fov += (fov - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix();
      first = false;
      light.follow(dragon.object.position);
      light.sun.target.position.copy(dragon.object.position);
      light.sun.position.copy(dragon.object.position).add(want.set(...light.direction).multiplyScalar(75));
      fill.position.copy(camera.position).add(want.set(0, 12, 0)); fill.target.position.copy(dragon.object.position);
      world.move(seconds);

      if (panel) {
        parts.health.style.width = `${state.health * 100}%`; parts.stamina.style.width = `${state.stamina * 100}%`;
        parts.speed.textContent = Math.round(state.speed * 3.6); parts.alt.textContent = Math.max(0, Math.round(state.y));
        parts.ring.textContent = `${state.next} / ${course.length}`; parts.lit.textContent = `${state.lit} / ${towers.length}`;
        parts.time.textContent = `${Math.floor(state.time / 60)}:${(state.time % 60).toFixed(1).padStart(4, '0')}`;
        const next = course[state.next];
        if (next) {
          const bearing = Math.atan2(next.x - state.x, next.z - state.z) - state.yaw;
          parts.arrow.style.transform = `rotate(${-bearing}rad)`;
          parts.far.textContent = `${Math.round(Math.hypot(next.x - state.x, next.z - state.z))} m ${next.y > state.y + 8 ? '- climb' : next.y < state.y - 8 ? '- descend' : ''}`;
        }
        parts.end.style.display = state.done ? 'block' : 'none';
        if (state.done) parts.end.innerHTML = `<b style="font-size:30px;color:#ffc247">THE SKY IS YOURS</b><br>${course.length} rings in ${state.time.toFixed(1)} s &middot; ${state.lit} beacons lit<br><small>ENTER to fly again</small>`;
      }
      return state;
    },
    render() {
      // A slower machine gets a slightly smaller picture rather than a slower game.
      const now = globalThis.performance.now();
      if (last) { spent += Math.min(200, now - last); drawn += 1; }
      last = now;
      if (drawn === 90) {
        if (spent / drawn > 30 && renderer.getPixelRatio() > ratio * 0.78) { renderer.setPixelRatio(renderer.getPixelRatio() * 0.8); picture.set({ samples: 0 }); }
        spent = 0; drawn = 0;
      }
      picture.render(scene, camera, seconds);
    },
    dispose() {
      target?.removeEventListener('keydown', down); target?.removeEventListener('keyup', upKey); target?.removeEventListener('blur', blur);
      panel?.remove(); sounds?.dispose?.(); renderer.setPixelRatio(ratio);
      for (const t of towers) { t.fire?.dispose(); scene.remove(t.group); }
      for (const r of rings) scene.remove(r.group);
      scene.remove(fill, fill.target);
      for (const o of owned) o.dispose();
      rides?.dispose(); dragon.dispose(); world.dispose(); picture.dispose(); light.dispose();
    },
  };
  return me;
}

export { beast, dragonFlight };
// For tests only: not part of what an app imports.
export { BEAST_ACTIONS, BEAST_KINDS, beastKind, beastPlan, beastMeshes, beastReach, beastStride, beastSculpt, beastSkinMap, beastMass, dragonFlightLand, dragonFlightStep, dragonFlightThrough, dragonFlightCourse };
