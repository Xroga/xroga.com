/*
 * A tropical sea to sail and fly over: waves, a baked sky with clouds, islands with cliffs, palms and jungle, sea
 * arches, a boat that floats, a great seabird to ride, rings to collect, sound and a HUD. All made here in code.
 *
 * const world = oceanWorld(THREE, { renderer, scene, camera, seed: 3, mood: 'golden' });
 * each frame: world.update(dt); world.render();     // W S or arrows drive, A D turn, F boat or bird, R again
 *
 * Gerstner sum after GPU Gems 1 ch. 1; mirrored camera after three.js Reflector (MIT); shore foam and ridged
 * caustic ideas seen in baditaflorin/threejs-water-free (MIT). three.js is handed in.
 */

import { craft } from './craft.js';
import { soundscape } from './sonic.js';
import { lens } from './world.js';

const oceanClamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const oceanStep = (a, b, v) => { const t = oceanClamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const oceanMix = (a, b, t) => a + (b - a) * t;

function oceanRandom(seed) {
  let s = (Math.floor(Math.abs(seed)) * 2654435761 + 12345) >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const oceanHash = (x, y, z = 0) => { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(z | 0, 1442695041)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** Smooth noise from -1 to 1 in two or three directions. */
function oceanNoise(x, y, z = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), a = x - xi, b = y - yi, c = z - zi, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
  const l = oceanHash(xi, yi, zi), m = oceanHash(xi + 1, yi, zi), n = oceanHash(xi, yi + 1, zi), o = oceanHash(xi + 1, yi + 1, zi);
  let near = l + (m - l) * u + (n + (o - n) * u - l - (m - l) * u) * v;
  if (c > 0) {
    const d = oceanHash(xi, yi, zi + 1), e = oceanHash(xi + 1, yi, zi + 1), f = oceanHash(xi, yi + 1, zi + 1), g = oceanHash(xi + 1, yi + 1, zi + 1);
    near += (d + (e - d) * u + (f + (g - f) * u - d - (e - d) * u) * v - near) * c * c * (3 - 2 * c);
  }
  return near * 2 - 1;
}

const oceanFbm = (x, y, octaves = 4) => { let sum = 0, a = 0.5; for (let i = 0; i < octaves; i += 1) { sum += oceanNoise(x, y, i * 7) * a; x *= 2.03; y *= 2.03; a *= 0.5; } return sum; };

/* ------------------------------------------------------------------ waves */

/** The long waves of the sea: each a direction, wave number, height, sharpness and speed. */
function oceanWaves(seed = 1, swell = 1) {
  const random = oceanRandom(seed + 41), wind = random() * Math.PI * 2;
  return [[86, 0.42], [53, 0.3], [34, 0.22], [23, 0.15], [15, 0.1], [9.5, 0.062], [6.2, 0.038], [4.1, 0.024]].map(([length, high], i) => {
    const way = wind + (random() - 0.5) * (0.5 + i * 0.22), k = (Math.PI * 2) / length, a = high * swell;
    return { dx: Math.cos(way), dz: Math.sin(way), k, a, q: Math.min(1, 0.62 / (k * Math.max(a, 1e-4) * 8)), w: Math.sqrt(9.81 * k), phase: random() * 6.283 };
  });
}

/** How much the waves are let be over water this deep: calm at the beach, full in the open. */
const oceanDamp = (depth) => oceanMix(0.12, 1, oceanStep(0, 7, depth));

/** The surface above the flat place (x, z): its height and slope. A Gerstner point moves sideways, so look back for it. */
function oceanSurface(waves, x, z, t, damp = 1) {
  let px = x, pz = z;
  for (let round = 0; round < 3; round += 1) {
    let ox = 0, oz = 0;
    for (const v of waves) { const c = Math.cos(v.k * (v.dx * px + v.dz * pz) - v.w * t + v.phase) * v.q * v.a * damp; ox += v.dx * c; oz += v.dz * c; }
    px = x - ox; pz = z - oz;
  }
  let y = 0, sx = 0, sz = 0;
  for (const v of waves) { const p = v.k * (v.dx * px + v.dz * pz) - v.w * t + v.phase; y += Math.sin(p) * v.a * damp; const s = Math.cos(p) * v.a * v.k * damp; sx += v.dx * s; sz += v.dz * s; }
  return { y, sx, sz };
}

/* ------------------------------------------------------------------ land */

/** The islands of this sea: the first is the great one ahead of the start. */
function oceanIslands(seed = 1, count = 7) {
  const random = oceanRandom(seed + 3), list = [{ x: -95, z: 235, r: 105, peak: 62, cliff: 15, seed: seed * 13 + 1 }];
  const places = [[190, 165, 62, 30], [-235, 20, 70, 34], [125, 420, 88, 55], [-300, 350, 80, 44], [330, -60, 74, 40], [-110, -270, 66, 28], [190, -330, 52, 22]];
  for (let i = 0; i < Math.min(places.length, count - 1); i += 1) {
    const [x, z, r, peak] = places[i];
    list.push({ x: x + (random() - 0.5) * 40, z: z + (random() - 0.5) * 40, r: r * (0.85 + random() * 0.3), peak: peak * (0.8 + random() * 0.45), cliff: 6 + random() * 11, seed: seed * 13 + i * 17 + 5 });
  }
  return list;
}

/* One island's ground at a place, the sea being at 0: a sandy shelf, a beach or a cliff, then a ridged peak. */
function oceanIslandHeight(one, x, z) {
  const dx = x - one.x, dz = z - one.z, far = Math.hypot(dx, dz) / one.r;
  if (far > 2.1) return -16;
  const o = one.seed * 0.137, around = Math.atan2(dz, dx), cx = Math.cos(around), cz = Math.sin(around);
  const edge = 1 + 0.34 * oceanFbm(cx * 1.7 + o, cz * 1.7 - o, 4) + 0.09 * oceanFbm(dx * 0.055 + o, dz * 0.055, 3);
  const s = 1 - far / edge;
  if (s <= 0) return Math.max(-16, s * one.r * 0.085 - oceanStep(0.22, 0.6, -s) * 12 + oceanFbm(x * 0.06, z * 0.06, 2) * 0.7);
  // Sheer on some sides, a long beach on others.
  const sheer = oceanStep(-0.05, 0.22, oceanNoise(cx * 1.9 - o * 2, cz * 1.9 + o));
  const rock = sheer * one.cliff * (oceanStep(0.015, 0.075, s) * 0.68 + oceanStep(0.14, 0.2, s) * 0.32);
  const beach = Math.min(s * one.r * 0.085, 2.6) + oceanStep(0.1, 0.45, s) * 4;
  const rise = oceanStep(0.12, 0.95, s), ridge = 1 - Math.abs(oceanFbm(x * 0.026 + o, z * 0.026 - o, 4)) * 2.1;
  const peak = Math.pow(rise, 1.25) * one.peak * (0.55 + 0.55 * oceanClamp(ridge, 0, 1));
  const craggy = oceanFbm(x * 0.085, z * 0.085, 3) * 3.2 * oceanStep(0.02, 0.2, s);
  return beach + rock + peak + craggy;
}

/** The ground or sea bed anywhere. */
function oceanHeight(islands, x, z) {
  let h = -16;
  for (const one of islands) h = Math.max(h, oceanIslandHeight(one, x, z));
  return h;
}

/* ------------------------------------------------------------------ what the player does */

/** One step of the boat: { x, z, heading, speed, lean }. ground(x, z) is the bed; it will not climb a beach. */
function oceanBoatStep(boat, { forward = 0, turn = 0, boost = false } = {}, dt = 0.016, ground = () => -16) {
  const top = boost ? 34 : 23;
  boat.speed += (forward > 0 ? forward * (boost ? 19 : 12) * Math.max(0, 1 - boat.speed / top) : forward * 9 * Math.max(0, 1 + boat.speed / 7)) * dt;
  boat.speed -= boat.speed * (forward ? 0.12 : 0.55) * dt;
  const bite = oceanClamp(Math.abs(boat.speed) / 5, 0.25, 1);
  boat.heading -= turn * bite * 1.15 * dt * (boat.speed < -0.5 ? -1 : 1);
  boat.lean += (turn * oceanClamp(boat.speed / 20, 0, 1) * 0.3 - boat.lean) * Math.min(1, dt * 4);
  const x = boat.x + Math.sin(boat.heading) * boat.speed * dt, z = boat.z + Math.cos(boat.heading) * boat.speed * dt;
  const ahead = ground(x + Math.sin(boat.heading) * 3 * Math.sign(boat.speed), z + Math.cos(boat.heading) * 3 * Math.sign(boat.speed));
  if (ahead > -0.7) { boat.speed *= -0.3; boat.hit = true; } else { boat.x = x; boat.z = z; boat.hit = false; }
  return boat;
}

/** One step of flight: { x, y, z, heading, speed, climb, bank }. floor(x, z) is as low as it may go. */
function oceanFlyStep(bird, { forward = 0, turn = 0, up = 0, boost = false } = {}, dt = 0.016, floor = () => 2) {
  const want = boost ? 44 : forward > 0 ? 33 : forward < 0 ? 13 : 23;
  bird.speed += (want - bird.speed) * Math.min(1, dt * 0.9);
  bird.climb += (up * 15 - bird.climb) * Math.min(1, dt * 2.6);
  bird.bank += (turn * 0.62 - bird.bank) * Math.min(1, dt * 3.2);
  bird.heading -= bird.bank * 1.75 * dt;
  bird.x += Math.sin(bird.heading) * bird.speed * dt; bird.z += Math.cos(bird.heading) * bird.speed * dt;
  bird.y += bird.climb * dt;
  const low = floor(bird.x, bird.z);
  if (bird.y < low) { bird.y += (low - bird.y) * Math.min(1, dt * 7); if (bird.climb < 0) bird.climb = 0; }
  if (bird.y > 190) { bird.y = 190; bird.climb = 0; }
  return bird;
}

/** The rings: first a run over the water and through the arches, then up and round the great island. */
function oceanCourse(islands, arches, count = 24) {
  const out = [{ x: 0, y: 2.6, z: 38 }, { x: -1.5, y: 2.6, z: 74 }, { x: 3, y: 2.6, z: 110 }];
  for (const a of arches) out.push({ x: a.x, y: 4.2, z: a.z, heading: a.heading });
  const main = islands[0];
  for (let i = 0; out.length < Math.max(count, out.length) && i < 40; i += 1) {
    if (out.length >= count) break;
    const a = -1.3 + i * 0.52, r = main.r * (1.28 - (i % 3) * 0.12);
    const x = main.x + Math.cos(a) * r, z = main.z + Math.sin(a) * r;
    out.push({ x, y: Math.max(oceanHeight(islands, x, z) + 13, 16 + Math.sin(i * 0.9) * 9 + i * 1.6), z, heading: -a, sky: true });
  }
  return out.slice(0, count).map((r, i, all) => {
    const next = all[i + 1] || all[i - 1] || r;
    return { ...r, heading: r.heading ?? Math.atan2(next.x - r.x, next.z - r.z), taken: false };
  });
}

/** Takes every ring the traveller has gone through; returns how many were new. */
function oceanCollect(rings, at, reach = 4.6) {
  let got = 0;
  for (const r of rings) if (!r.taken && Math.hypot(r.x - at.x, r.z - at.z) < reach && Math.abs(r.y - at.y) < reach + 0.6) { r.taken = true; got += 1; }
  return got;
}

/* ------------------------------------------------------------------ geometry */

/* Builds a coloured, unindexed geometry one triangle at a time. */
function oceanPile(THREE) {
  const p = [], n = [], c = [], u = [], s = [];
  return {
    tri(a, b, cc, colour, normals, uvs, sway) {
      let ns = normals;
      if (!ns) {
        const x = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], y = [cc[0] - a[0], cc[1] - a[1], cc[2] - a[2]];
        const f = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], m = Math.hypot(...f) || 1;
        const one = f.map((v) => v / m); ns = [one, one, one];
      }
      [a, b, cc].forEach((v, i) => { p.push(...v); n.push(...ns[i]); c.push(...(Array.isArray(colour[0]) ? colour[i] : colour)); u.push(...(uvs ? uvs[i] : [0, 0])); s.push(sway ? sway[i] : 0); });
    },
    quad(a, b, cc, d, colour, normals, uvs, sway) {
      const pick = (list, i) => list && (Array.isArray(list[0]) || list.length === 4 ? i.map((k) => list[k]) : list);
      const col = (i) => (Array.isArray(colour[0]) ? i.map((k) => colour[k]) : colour);
      this.tri(a, b, cc, col([0, 1, 2]), pick(normals, [0, 1, 2]), pick(uvs, [0, 1, 2]), pick(sway, [0, 1, 2]));
      this.tri(a, cc, d, col([0, 2, 3]), pick(normals, [0, 2, 3]), pick(uvs, [0, 2, 3]), pick(sway, [0, 2, 3]));
    },
    made() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2));
      g.setAttribute('sway', new THREE.Float32BufferAttribute(s, 1));
      return g;
    },
  };
}

/* A curved, leaning trunk with rings, a crown of feathered fronds and coconuts: about eleven metres. */
function oceanPalm(THREE, seed) {
  const random = oceanRandom(seed), pile = oceanPile(THREE), high = 8.5 + random() * 3, lean = 1.6 + random() * 2.2, sides = 8, rings = 16;
  const spine = (t) => [lean * t * t, high * t, Math.sin(t * 2.4) * 0.35];
  const ring = (i) => { const t = i / rings, c = spine(t), r = (0.34 - t * 0.17) * (1 + (i % 2) * 0.16) + (i === 0 ? 0.14 : 0); return Array.from({ length: sides }, (_, k) => { const a = (k / sides) * 6.283; return { at: [c[0] + Math.cos(a) * r, c[1], c[2] + Math.sin(a) * r], n: [Math.cos(a), 0, Math.sin(a)], s: t * t * 0.5 }; }); };
  for (let i = 0; i < rings; i += 1) {
    const A = ring(i), B = ring(i + 1), tone = i % 2 ? [0.2, 0.15, 0.1] : [0.24, 0.185, 0.125];
    for (let k = 0; k < sides; k += 1) { const q = [A[k], B[k], B[(k + 1) % sides], A[(k + 1) % sides]]; pile.quad(...q.map((v) => v.at), tone, q.map((v) => v.n), null, q.map((v) => v.s)); }
  }
  const top = spine(1), fronds = 13;
  for (let f = 0; f < fronds; f += 1) {
    const way = (f / fronds) * 6.283 + random() * 0.4, lift = f % 3 === 0 ? 1.15 : f % 3 === 1 ? 0.62 : 0.18, long = 4.3 + random() * 1.5;
    const along = (t) => [top[0] + Math.cos(way) * long * t * Math.cos(lift * 0.6), top[1] + Math.sin(lift) * long * t * 0.9 - t * t * long * 0.62, top[2] + Math.sin(way) * long * t * Math.cos(lift * 0.6)];
    const side = [-Math.sin(way), 0, Math.cos(way)], dry = random() < 0.1, parts = 15;
    for (let i = 0; i < parts; i += 1) {
      const t = i / parts, a = along(t), b = along(t + 1 / parts), wide = Math.sin(Math.min(1, t * 0.86 + 0.1) * 3.14) * 1.25 + 0.12;
      const green = dry ? [0.3, 0.2, 0.06] : [0.05 + t * 0.09, 0.17 + t * 0.13 + random() * 0.04, 0.025];
      const dark = green.map((v) => v * 0.6);
      pile.quad([a[0], a[1] + 0.04, a[2]], [b[0], b[1] + 0.04, b[2]], [b[0], b[1] - 0.04, b[2]], [a[0], a[1] - 0.04, a[2]], [0.22, 0.2, 0.05], null, null, [0.5 + t, 0.5 + t, 0.5 + t, 0.5 + t]);
      for (const hand of [1, -1]) {
        const tip = [b[0] + side[0] * wide * hand + (b[0] - a[0]) * 1.5, b[1] - wide * 0.45, b[2] + side[2] * wide * hand + (b[2] - a[2]) * 1.5];
        const up = [hand * side[0] * 0.3, 1, hand * side[2] * 0.3];
        pile.tri(a, tip, [oceanMix(a[0], b[0], 0.8), oceanMix(a[1], b[1], 0.8), oceanMix(a[2], b[2], 0.8)], [dark, green.map((v) => v * 1.35), green], [up, up, up], null, [0.5 + t, 1.5 + t, 0.5 + t]);
      }
    }
  }
  for (let i = 0; i < 6; i += 1) {
    const a = random() * 6.283, o = [top[0] + Math.cos(a) * 0.3, top[1] - 0.3 - random() * 0.25, top[2] + Math.sin(a) * 0.3], r = 0.24;
    const v = [[r, 0, 0], [0, r, 0], [0, 0, r], [-r, 0, 0], [0, -r, 0], [0, 0, -r]].map((q) => q.map((x, k) => x + o[k]));
    for (const [i0, i1, i2] of [[0, 1, 2], [2, 1, 3], [3, 1, 5], [5, 1, 0], [0, 2, 4], [2, 3, 4], [3, 5, 4], [5, 0, 4]]) pile.tri(v[i0], v[i1], v[i2], [0.16, 0.13, 0.03], [i0, i1, i2].map((k) => v[k].map((x, j) => (x - o[j]) / r)));
  }
  return pile.made();
}

/* A spray of pointed leaves on a transparent card. */
function oceanLeafCard(THREE, seed) {
  const c = Object.assign(globalThis.document.createElement('canvas'), { width: 256, height: 256 }), g = c.getContext('2d'), random = oceanRandom(seed + 9);
  for (let i = 0; i < 150; i += 1) {
    const a = random() * 6.283, d = Math.sqrt(random()) * 100, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, turn = a + (random() - 0.5) * 1.6, long = 20 + random() * 22, light = 120 + random() * 120 + (128 - y) * 0.2;
    g.save(); g.translate(x, y); g.rotate(turn); g.fillStyle = `rgb(${light * 0.86},${light},${light * 0.62})`;
    g.beginPath(); g.moveTo(-long / 2, 0); g.quadraticCurveTo(0, -long * 0.38, long / 2, 0); g.quadraticCurveTo(0, long * 0.38, -long / 2, 0); g.fill();
    g.strokeStyle = 'rgba(40,60,20,.55)'; g.lineWidth = 1; g.beginPath(); g.moveTo(-long / 2, 0); g.lineTo(long / 2, 0); g.stroke(); g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/* A rounded clump of leaf cards, lit as one soft mass: a jungle crown, or a bush when small. */
function oceanCrown(THREE, seed, cards, size, high) {
  const random = oceanRandom(seed), pile = oceanPile(THREE);
  for (let i = 0; i < cards; i += 1) {
    const y = random(), a = random() * 6.283, spread = Math.sqrt(1 - y * y * 0.85) * (0.55 + random() * 0.5);
    const o = [Math.cos(a) * spread, high + y * 0.85, Math.sin(a) * spread];
    const out = [o[0], (o[1] - high) * 1.2 + 0.25, o[2]], m = Math.hypot(...out) || 1, n = out.map((v) => v / m);
    const turn = random() * 6.283, tilt = random() * 1.4 - 0.7;
    const ax = [Math.cos(turn) * size, Math.sin(tilt) * size * 0.5, Math.sin(turn) * size], ay = [-Math.sin(turn) * size * Math.cos(tilt), Math.sin(tilt + 0.9) * size * 0.8, Math.cos(turn) * size * Math.cos(tilt)];
    const at = (s, t) => o.map((v, k) => v + ax[k] * s + ay[k] * t), shade = 0.45 + y * 0.65 + random() * 0.15;
    pile.quad(at(-0.5, -0.5), at(0.5, -0.5), at(0.5, 0.5), at(-0.5, 0.5), [shade, shade, shade], [n, n, n, n], [[0, 0], [1, 0], [1, 1], [0, 1]], [y * 0.4, y * 0.4, y * 0.4, y * 0.4]);
  }
  return pile.made();
}

/* A lumpy rock of radius one with ledges. */
function oceanRock(THREE, seed, detail = 3) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, v = new THREE.Vector3(), o = seed * 3.17;
  for (let i = 0; i < p.count; i += 1) {
    v.fromBufferAttribute(p, i).normalize();
    const k = 1 + oceanNoise(v.x * 1.6 + o, v.y * 1.6, v.z * 1.6) * 0.42 + oceanNoise(v.x * 3.9, v.y * 3.9 + o, v.z * 3.9) * 0.2 + oceanNoise(v.x * 9, v.y * 9, v.z * 9 + o) * 0.08;
    const y = v.y * k, ledge = Math.round(y * 4) / 4;
    p.setXYZ(i, v.x * k, oceanMix(y, ledge, 0.45), v.z * k);
  }
  g.computeVertexNormals();
  // Corners shared between faces are shaded as one, half way to smooth, so the stone is not all flat facets.
  const nor = g.attributes.normal, sums = new Map(), key = (i) => `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)}`;
  for (let i = 0; i < p.count; i += 1) { const at = key(i), sum = sums.get(at) || [0, 0, 0]; sum[0] += nor.getX(i); sum[1] += nor.getY(i); sum[2] += nor.getZ(i); sums.set(at, sum); }
  for (let i = 0; i < p.count; i += 1) {
    const sum = sums.get(key(i)), long = Math.hypot(...sum) || 1;
    v.set(nor.getX(i) * 0.35 + (sum[0] / long) * 0.65, nor.getY(i) * 0.35 + (sum[1] / long) * 0.65, nor.getZ(i) * 0.35 + (sum[2] / long) * 0.65).normalize();
    nor.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

/* A sea arch: a thick, broken half ring of stone standing on two feet. */
function oceanArch(THREE, seed, span = 15, tall = 13) {
  const along = 60, sides = 28, position = [], index = [];
  for (let i = 0; i <= along; i += 1) {
    const t = i / along, a = Math.PI * t, c = Math.cos(a), s = Math.sin(a);
    const x = -c * span, y = Math.pow(s, 0.75) * tall - 3 * (1 - s), foot = 1 + Math.pow(1 - s, 3) * 1.1;
    let nx = -c * tall, ny = s * span; const m = Math.hypot(nx, ny) || 1; nx /= m; ny /= m;
    for (let k = 0; k < sides; k += 1) {
      const b = (k / sides) * 6.283, o = seed * 2.3;
      const rough = 1 + oceanNoise(x * 0.22 + o + Math.cos(b) * 1.3, y * 0.22, Math.sin(b) * 1.3) * 0.5 + oceanNoise(x * 0.7, y * 0.7 + Math.cos(b) * 2.5, Math.sin(b) * 2.5 + o) * 0.24;
      const r = 3.9 * foot * rough * (1 - s * 0.18), w = r * Math.cos(b), d = r * 1.15 * Math.sin(b);
      position.push(x + nx * w, y + ny * w, d);
    }
  }
  for (let i = 0; i < along; i += 1) for (let k = 0; k < sides; k += 1) {
    const a = i * sides + k, b = i * sides + ((k + 1) % sides), c = a + sides, d = b + sides;
    index.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setIndex(index); g.computeVertexNormals();
  return g;
}

/* ------------------------------------------------------------------ shaders */

const OCEAN_NOISE = `
uniform sampler2D oGrain;
float oNoise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  vec2 two = textureLod(oGrain, (i.xy + vec2(37., 239.) * i.z + f.xy + .5) / 256., 0.).rg;
  return mix(two.r, two.g, f.z); }
`;

/* Random values, with the next slice of them in the second colour, so one read gives noise in three directions. */
function oceanGrain(THREE, seed) {
  const random = oceanRandom(seed + 191), first = new Uint8Array(65536), data = new Uint8Array(65536 * 4);
  for (let i = 0; i < 65536; i += 1) first[i] = random() * 255;
  for (let y = 0; y < 256; y += 1) for (let x = 0; x < 256; x += 1) data.set([first[y * 256 + x], first[((y + 239) % 256) * 256 + ((x + 37) % 256)], 0, 255], (y * 256 + x) * 4);
  const t = new THREE.DataTexture(data, 256, 256, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

const OCEAN_HAZE = `
uniform sampler2D oSky; uniform float oHazeK;
vec2 oEquirect(vec3 d){ return vec2(atan(d.z, d.x) * .15915494 + .5, asin(clamp(d.y, -1., 1.)) * .31830989 + .5); }
vec3 oHazed(vec3 colour, vec3 world){
  vec3 to = world - cameraPosition; float d = length(to); vec3 dir = to / d;
  float f = 1. - exp(-max(d - 90., 0.) * oHazeK);
  f *= mix(1., exp(-max(world.y, 0.) / 130.), .45);
  return mix(colour, textureLod(oSky, oEquirect(normalize(vec3(dir.x, .035, dir.z))), 4.).rgb, clamp(f, 0., .97));
}
`;

/* The sky once: deep blue to a pale horizon, the sun glow, heaped clouds lit from the sun side, and thin high ones. */
const OCEAN_SKY = `
uniform vec3 zenith, middle, horizon, glow, lit, shade, sun; uniform float cover, seed; varying vec2 at;
${OCEAN_NOISE}
float fbm(vec3 p){ float s = 0., a = .5; for (int i = 0; i < 6; i++){ s += oNoise(p) * a; p = p * 2.13 + vec3(1.7, 9.2, 3.1); a *= .52; } return s; }
float heap(vec3 d){
  float y = d.y + .02;
  vec3 p = vec3(d.x, y * 3.2, d.z) * 2.3 / (.55 + y) + seed;
  float c = fbm(p + fbm(p * 2.2) * .55);
  float band = smoothstep(.0, .05, d.y) * (1. - smoothstep(.16, .62, d.y) * .75);
  return smoothstep(1. - cover, 1. - cover + .2, c) * band;
}
void main(){
  float phi = (at.x - .5) * 6.2831853, th = (at.y - .5) * 3.14159265;
  vec3 d = vec3(cos(th) * cos(phi), sin(th), cos(th) * sin(phi));
  float up = max(d.y, 0.);
  vec3 c = mix(horizon, middle, smoothstep(0., .2, up));
  c = mix(c, zenith, smoothstep(.14, .8, up));
  float s = max(dot(d, sun), 0.);
  c += glow * (pow(s, 6.) * .3 + pow(s, 60.) * .55) + glow * pow(1. - up, 8.) * pow(s, 2.) * .55;
  if (d.y > 0.) {
    vec2 high = d.xz / (d.y + .12);
    float wisp = smoothstep(.48, .86, fbm(vec3(high.x * .7 + seed, high.y * 3.1, fbm(vec3(high * 1.3, 1.)) * 2.))) * smoothstep(.06, .4, d.y);
    c = mix(c, mix(c, lit, .75), wisp * .5);
    float k = heap(d);
    if (k > 0.) {
      float toward = heap(normalize(d + sun * .075)), above = heap(normalize(d + vec3(0., .055, 0.)));
      float light = clamp(1. - toward * .65 - above * .55, 0., 1.);
      vec3 cloud = mix(shade, lit, light * light * .9 + light * .1);
      cloud += glow * pow(s, 8.) * (1. - k) * 1.6;
      cloud = mix(cloud, horizon, (1. - smoothstep(0., .2, d.y)) * .55);
      c = mix(c, cloud, k);
    }
  } else c = mix(horizon, horizon * vec3(.35, .5, .62), smoothstep(0., -.25, d.y));
  gl_FragColor = vec4(c, 1.);
}
`;

const OCEAN_DOME_VERTEX = 'varying vec3 way; void main(){ way = position; vec4 p = projectionMatrix * vec4((viewMatrix * vec4(position, 0.)).xyz, 1.); gl_Position = p.xyww; }';
const OCEAN_DOME = `uniform vec3 sun, sunColour; varying vec3 way; ${OCEAN_HAZE}
void main(){ vec3 d = normalize(way); vec3 c = textureLod(oSky, oEquirect(d), 0.).rgb;
  float s = dot(d, sun); c += sunColour * (smoothstep(.99965, .99985, s) * 9. + pow(max(s, 0.), 900.) * .8);
  gl_FragColor = vec4(c, 1.); }`;

const OCEAN_WAVES = `
uniform vec4 oWave[8]; uniform vec3 oWaveMore[8]; uniform float oTime;
uniform sampler2D oBed; uniform float oBedSpan;
float oGround(vec2 p){ vec2 uv = p / oBedSpan + .5; if (abs(uv.x - .5) > .5 || abs(uv.y - .5) > .5) return -16.; return texture2D(oBed, uv).r; }
`;

const OCEAN_VERTEX = `
uniform vec2 oCentre; uniform mat4 oMirrorMatrix;
varying vec3 vWorld; varying vec2 vBase; varying vec4 vMirror; varying float vDamp;
${OCEAN_WAVES}
void main(){
  vec2 p = position.xz + oCentre;
  float damp = mix(.12, 1., smoothstep(0., 7., -oGround(p)));
  float cell = 1. + length(position.xz) * .09;
  vec3 at = vec3(p.x, 0., p.y);
  for (int i = 0; i < 8; i++){
    vec4 w = oWave[i]; vec3 m = oWaveMore[i];
    float seen = damp * (1. - smoothstep(.16, .45, cell * w.z / 6.2831853));
    float a = w.z * dot(w.xy, p) - m.y * oTime + m.z;
    at.xz += w.xy * cos(a) * m.x * w.w * seen;
    at.y += sin(a) * w.w * seen;
  }
  vBase = p; vWorld = at; vDamp = damp; vMirror = oMirrorMatrix * vec4(at.x, 0., at.z, 1.);
  gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.);
}
`;

const OCEAN_FRAGMENT = `
uniform sampler2D oRipple, oMirror; uniform vec3 sun, sunColour, deep, shallow, scatter; uniform float oMirrorOn;
varying vec3 vWorld; varying vec2 vBase; varying vec4 vMirror; varying float vDamp;
${OCEAN_WAVES}
${OCEAN_HAZE}
void main(){
  vec3 to = cameraPosition - vWorld; float dist = length(to); vec3 V = to / dist;
  vec2 slope = vec2(0.);
  float crest = 0., high = 0.;
  for (int i = 0; i < 8; i++){
    vec4 w = oWave[i]; vec3 m = oWaveMore[i];
    float seen = vDamp * (1. - smoothstep(60. / w.z, 420. / w.z, dist));
    float a = w.z * dot(w.xy, vBase) - m.y * oTime + m.z;
    slope += w.xy * cos(a) * w.w * w.z * seen;
    high += sin(a) * w.w * seen; crest += sin(a) * w.w * w.z * m.x * seen;
  }
  vec2 wind = oWave[0].xy, across = vec2(-wind.y, wind.x);
  vec4 r1 = texture2D(oRipple, (vWorld.xz + wind * oTime * 1.9) / 27.);
  vec4 r2 = texture2D(oRipple, (vWorld.xz * mat2(.8, .6, -.6, .8) + wind * oTime * 1.1) / 9.5);
  vec4 r3 = texture2D(oRipple, (vWorld.xz + across * oTime * .55) / 3.4);
  float calm = .45 + .55 * vDamp;
  slope += ((r1.xy - .5) * .34 + (r2.xy - .5) * .27 + (r3.xy - .5) * .2 * (1. - smoothstep(20., 90., dist))) * calm * (1. - .55 * smoothstep(200., 1400., dist));
  vec3 N = normalize(vec3(-slope.x, 1., -slope.y));
  float facing = max(dot(N, V), 0.);
  float fresnel = .02 + .98 * pow(1. - facing, 5.);
  vec3 R = reflect(-V, N); R.y = abs(R.y) + .004;
  vec3 sky = textureLod(oSky, oEquirect(normalize(R)), 1. + 2.2 * smoothstep(40., 900., dist)).rgb;
  if (oMirrorOn > .5) {
    vec2 uv = vMirror.xy / vMirror.w + N.xz * vec2(.05, .09);
    vec4 land = texture2D(oMirror, clamp(uv, .001, .999));
    sky = mix(sky, land.rgb, land.a * .92);
  }

  float bed = oGround(vWorld.xz), depth = max(vWorld.y - bed, 0.);
  float sunUp = clamp(sun.y * 1.6, .25, 1.);
  vec3 body = mix(shallow, scatter, smoothstep(.4, 3.5, depth));
  body = mix(body, deep, smoothstep(3., 13., depth));
  body *= .55 + .55 * sunUp;
  // Light through the backs of the waves when looking toward the sun.
  float through = pow(max(dot(V, -normalize(vec3(sun.x, -.25, sun.z))), 0.), 3.) * clamp(high * .9 + .25, 0., 1.) * (1. - facing);
  body += scatter * through * 1.5 + scatter * clamp(high, 0., 1.) * .14;
  body *= .86 + .14 * max(dot(N, sun), 0.) + .22 * (r1.z - .5);
  vec3 colour = mix(body, sky, clamp(fresnel, 0., .92));

  vec3 H = normalize(sun + V); float spark = max(dot(N, H), 0.);
  colour += sunColour * (pow(spark, 900.) * 14. + pow(spark, 220.) * .9 + pow(spark, 40.) * .09) * (.35 + .65 * smoothstep(.0, .3, fresnel + .12));

  // Foam: rolling in at the shore, a lace line where water meets land, and on the breaking crests.
  float lace = texture2D(oRipple, vWorld.xz / 6.5 + vec2(oTime * .018, 0.)).a * .65 + texture2D(oRipple, vWorld.xz / 2.3 - vec2(0., oTime * .03)).a * .35;
  float land = vWorld.y - bed;
  float shore = 1. - smoothstep(0., 1.9, land);
  float roll = smoothstep(.55, .95, sin(land * 3.4 + oTime * 1.7 + r1.z * 5.));
  float foam = smoothstep(.62 - shore * .42, .95 - shore * .3, lace) * shore * (.35 + roll) + (1. - smoothstep(.02, .32, land + (lace - .5) * .4));
  foam += smoothstep(.17, .34, crest + (r1.z - .5) * .16) * smoothstep(.45, .8, lace) * .85;
  foam = clamp(foam, 0., 1.) * (1. - smoothstep(500., 1100., dist) * .7);
  vec3 white = vec3(.86, .92, .94) * (sunColour * .2 * max(dot(N, sun), 0.) + textureLod(oSky, vec2(.5, .95), 5.).rgb * .55 + .32);
  colour = mix(colour, white, foam);

  float alpha = 1. - exp(-land * .42);
  alpha = clamp(max(max(alpha, fresnel * 1.2), foam), 0., 1.) * smoothstep(-.02, .12, land);
  gl_FragColor = vec4(oHazed(colour, vWorld), alpha);
}
`;

/* Rock, sand and turf by height and steepness, strata, a wet line, caustics below the sea, and the haze. */
function oceanLandMaterial(THREE, shared, { turf = 1 } = {}) {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.95, metalness: 0, vertexColors: true });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, { oTurf: { value: turf } });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; varying vec3 vUp;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
vec4 oAt = vec4(transformed, 1.); vec3 oUp = objectNormal;
#ifdef USE_INSTANCING
oAt = instanceMatrix * oAt; oUp = mat3(instanceMatrix) * oUp;
#endif
vAt = (modelMatrix * oAt).xyz; vUp = normalize(mat3(modelMatrix) * oUp);`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vAt; varying vec3 vUp; uniform float oTime, oClip, oTurf; uniform vec3 sun, sunColour; uniform sampler2D oRipple;
${OCEAN_NOISE}
${OCEAN_HAZE}
float oRough;`)
      .replace('#include <color_fragment>', `
if (vAt.y < oClip) discard;
float n1 = oNoise(vAt * .11), n2 = oNoise(vAt * .47), n3 = oNoise(vAt * 2.1), n4 = mix(.5, oNoise(vAt * 7.3), 1. - smoothstep(40., 160., length(vViewPosition)));
float flat_ = clamp(vUp.y, 0., 1.);
float bands = oNoise(vec3(vAt.x * .035, vAt.y * .75 + n1 * 3.5, vAt.z * .035));
float crack = 1. - smoothstep(.0, .09, abs(oNoise(vec3(vAt.x * .55, vAt.y * .16, vAt.z * .55)) - .5));
vec3 rock = mix(vec3(.13, .105, .085), vec3(.42, .33, .23), smoothstep(.25, .8, bands));
rock = mix(rock, vec3(.36, .2, .11), smoothstep(.56, .8, n1) * .55);
rock *= .7 + n2 * .48 + n4 * .26; rock *= 1. - crack * .24 * n3;
float near_ = 1. - smoothstep(25., 110., length(vViewPosition));
vec3 sand = mix(vec3(.72, .55, .33), vec3(.92, .77, .52), n2 * .6 + n1 * .4) * (1. + (n4 - .5) * .22 * near_);
vec3 green = mix(vec3(.028, .09, .012), vec3(.17, .27, .032), smoothstep(.3, .75, n2 * .6 + n1 * .5)) * (.65 + n3 * .7);
float turf = smoothstep(.54, .78, flat_ + (n2 - .5) * .42) * smoothstep(2.4, 4.4, vAt.y + (n1 - .5) * 3.) * oTurf;
float beach = (1. - smoothstep(2.2, 3.6, vAt.y + (n2 - .5) * 1.6)) * smoothstep(.55, .8, flat_);
vec3 c = mix(rock, green, turf);
c = mix(c, green * .8, smoothstep(.62, .75, n1 * .5 + n2 * .5) * smoothstep(3., 7., vAt.y) * .7 * oTurf * (1. - turf));
c = mix(c, sand, max(beach, 1. - smoothstep(-.6, .4, vAt.y)));
float wet = 1. - smoothstep(.1, 1.15, vAt.y + (n3 - .5) * .5);
c *= mix(1., .62, wet * step(0., vAt.y));
if (vAt.y < .4) {
  float a = texture2D(oRipple, vAt.xz / 9. + oTime * vec2(.021, .013)).z, b = texture2D(oRipple, vAt.xz / 7.2 - oTime * vec2(.017, .024)).z;
  float web = pow(1. - abs(a - b), 9.);
  c *= 1. + web * 1.5 * smoothstep(-6., -.2, vAt.y) * (1. - smoothstep(0., .4, vAt.y));
  c *= mix(vec3(1.), vec3(.55, .85, .9), smoothstep(0., -6., vAt.y));
}
oRough = mix(.95, .35, wet * step(-.2, vAt.y));
diffuseColor.rgb = c * vColor;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = oRough;')
      .replace('#include <normal_fragment_maps>', `{
  float bump = (oNoise(vAt * .9) * .55 + oNoise(vAt * 2.7) * .25 + oNoise(vec3(vAt.x * .4, vAt.y * 2.2, vAt.z * .4)) * .35);
  bump *= .55 * (1. - smoothstep(90., 380., length(vViewPosition)) * .6) * mix(.18, 1., smoothstep(1.8, 4., vAt.y));
  vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition); vec3 r1 = cross(dy, normal), r2 = cross(normal, dx); float det = dot(dx, r1);
  normal = normalize(abs(det) * normal - sign(det) * (dFdx(bump) * r1 + dFdy(bump) * r2));
}`)
      .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb = oHazed(gl_FragColor.rgb, vAt);');
  };
  material.customProgramCacheKey = () => 'ocean-land';
  return material;
}

/* Leaves: wind in the crown, light coming through, and the haze. */
function oceanLeafMaterial(THREE, shared, map) {
  const material = new THREE.MeshStandardMaterial({ roughness: 0.75, vertexColors: true, side: THREE.DoubleSide, map: map || null, alphaTest: map ? 0.45 : 0 });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float sway; uniform float oTime; varying vec3 vAt;')
      .replace('#include <project_vertex>', `vec4 oAt = vec4(transformed, 1.);
#ifdef USE_INSTANCING
oAt = instanceMatrix * oAt;
#endif
oAt = modelMatrix * oAt;
float oBlow = sin(oTime * 1.6 + oAt.x * .21 + oAt.z * .17) * .6 + sin(oTime * 3.7 + oAt.x * .9 + oAt.y * .7) * .25;
oAt.x += oBlow * sway * .22; oAt.z += oBlow * sway * .13;
vAt = oAt.xyz;
vec4 mvPosition = viewMatrix * oAt;
gl_Position = projectionMatrix * mvPosition;`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vAt; uniform float oClip; uniform vec3 sun, sunColour;\n${OCEAN_HAZE}`)
      .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vAt.y < oClip) discard;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif (!gl_FrontFacing) normal = -normal;')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
float oBack = pow(max(dot(normalize(vAt - cameraPosition), sun), 0.), 2.);
gl_FragColor.rgb += diffuseColor.rgb * sunColour * (.1 + oBack * .42);
gl_FragColor.rgb = oHazed(gl_FragColor.rgb, vAt);`);
  };
  material.customProgramCacheKey = () => `ocean-leaf-${map ? 1 : 0}`;
  return material;
}

/* A tiling square of ripple slopes (red, green), ripple height (blue of z) and lace for foam. */
function oceanRipples(THREE, seed, size = 256) {
  const random = oceanRandom(seed + 77), h = new Float32Array(size * size), lace = new Float32Array(size * size);
  const list = Array.from({ length: 34 }, () => {
    let fx = 0, fz = 0;
    while (!fx && !fz) { fx = Math.round((random() - 0.5) * 18); fz = Math.round((random() - 0.5) * 18); }
    return { fx, fz, a: (0.4 + random()) / Math.pow(Math.hypot(fx, fz), 1.15), p: random() * 6.283 };
  });
  const cells = 14, points = Array.from({ length: cells * cells }, (_, i) => [(i % cells) + random(), Math.floor(i / cells) + random()]);
  let low = 1e9, top = -1e9;
  for (let z = 0; z < size; z += 1) for (let x = 0; x < size; x += 1) {
    const u = x / size, v = z / size;
    let s = 0;
    for (const w of list) { const t = Math.sin((w.fx * u + w.fz * v) * 6.283185 + w.p); s += (1 - Math.abs(t)) ** 1.6 * w.a; }
    h[z * size + x] = s; low = Math.min(low, s); top = Math.max(top, s);
    const cx = u * cells, cz = v * cells;
    let a = 9, b = 9;
    for (let j = -1; j <= 1; j += 1) for (let i = -1; i <= 1; i += 1) {
      const gx = Math.floor(cx) + i, gz = Math.floor(cz) + j, q = points[((gz + cells) % cells) * cells + ((gx + cells) % cells)];
      const d = Math.hypot(cx - (q[0] + gx - ((gx + cells) % cells)), cz - (q[1] + gz - ((gz + cells) % cells)));
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    lace[z * size + x] = oceanClamp(1 - (b - a) * 1.9);
  }
  const data = new Uint8Array(size * size * 4);
  for (let z = 0; z < size; z += 1) for (let x = 0; x < size; x += 1) {
    const i = z * size + x, at = (a, b) => h[((b + size) % size) * size + ((a + size) % size)];
    const sx = (at(x + 1, z) - at(x - 1, z)) / (top - low), sz = (at(x, z + 1) - at(x, z - 1)) / (top - low);
    data.set([oceanClamp(0.5 + sx * 4.2) * 255, oceanClamp(0.5 + sz * 4.2) * 255, ((h[i] - low) / (top - low)) * 255, lace[i] * 255], i * 4);
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/* ------------------------------------------------------------------ boat, bird, rings */

function oceanBoat(THREE) {
  const beam = [[-3.1, 2.05, 0.95, 0.42], [-1.8, 2.4, 1.05, 0.4], [0.2, 2.45, 1.1, 0.4], [1.8, 1.95, 1.0, 0.45], [3.0, 1.05, 0.78, 0.6], [3.7, 0.12, 0.42, 0.82]];
  const skin = (w, h, y) => [[-w / 2, y + h / 2], [-w * 0.47, y], [-w * 0.24, y - h * 0.42], [0, y - h * 0.62], [w * 0.24, y - h * 0.42], [w * 0.47, y], [w / 2, y + h / 2]];
  const hull = { shape: 'loft', finish: 'paint', colour: '#f1efe6', sections: beam.map(([z, w, h, y]) => ({ z, outline: skin(w, h, y) })) };
  const rail = (s) => ({ shape: 'sweep', finish: 'wood', colour: '#c98a4a', radius: 0.085, sides: 8, path: beam.map(([z, w, h, y]) => [(s * w) / 2, y + h / 2 + 0.03, z]) });
  const stripe = (s, drop, colour) => ({ shape: 'sweep', finish: 'paint', colour, radius: 0.06, sides: 6, path: beam.map(([z, w, h, y]) => [s * w * 0.492, y + h * drop, z]) });
  const parts = [hull, rail(1), rail(-1), stripe(1, 0.12, '#0f8f96'), stripe(-1, 0.12, '#0f8f96'), stripe(1, -0.04, '#e2572b'), stripe(-1, -0.04, '#e2572b'),
    // Planked deck laid on the hull, with dark seams.
    { shape: 'loft', finish: 'plastic', colour: '#b9783c', square: 0.95, sections: beam.slice(0, 5).map(([z, w, h, y]) => ({ z, w: w * 0.84, h: 0.05, y: y + h / 2 + 0.015 })) },
    ...[-0.54, -0.27, 0, 0.27, 0.54].map((x) => ({ shape: 'sweep', finish: 'plastic', colour: '#5a3517', radius: 0.012, sides: 5, path: beam.slice(0, 5).map(([z, w, h, y]) => [x * (w / 2.45), y + h / 2 + 0.043, z]) })),
    { shape: 'box', finish: 'paint', colour: '#f1efe6', size: [1.45, 0.5, 0.75], at: [0, 1.06, 0.75], bevel: 0.16 },
    { shape: 'slab', finish: 'glass', outline: [[-0.72, 0], [0.72, 0], [0.55, 0.5], [-0.55, 0.5]], depth: 0.05, at: [0, 1.3, 1.12], turn: [-0.45, 0, 0] },
    { shape: 'sweep', finish: 'chrome', radius: 0.03, path: [[-0.73, 1.3, 1.12], [-0.56, 1.75, 0.9], [0.56, 1.75, 0.9], [0.73, 1.3, 1.12]], tension: 0.1 },
    { shape: 'turn', finish: 'wood', colour: '#7a4a22', at: [0, 1.36, 0.34], turn: [1.2, 0, 0], profile: [[0.15, -0.02], [0.21, -0.02], [0.21, 0.02], [0.15, 0.02], [0.15, -0.02]] },
    { shape: 'box', finish: 'plastic', colour: '#e8e2d0', size: [0.6, 0.18, 0.55], at: [0, 1.02, -0.45], bevel: 0.08 },
    { shape: 'box', finish: 'plastic', colour: '#e8e2d0', size: [1.7, 0.22, 0.5], at: [0, 1.0, -2.05], bevel: 0.1 },
    { shape: 'box', finish: 'plastic', colour: '#1b2730', size: [0.6, 0.62, 0.55], at: [0, 0.98, -3.35], bevel: 0.2 },
    { shape: 'box', finish: 'paint', colour: '#e2572b', size: [0.62, 0.12, 0.57], at: [0, 1.1, -3.35], bevel: 0.05 },
    { shape: 'box', finish: 'metal', size: [0.16, 0.9, 0.22], at: [0, 0.35, -3.35], bevel: 0.05 },
    // The helmsman: legs, a shirt, arms to the wheel, a head and a straw hat.
    { shape: 'sweep', finish: 'plastic', colour: '#2b3a55', radius: 0.12, mirror: 'x', path: [[0.16, 1.18, -0.4], [0.2, 1.2, 0.0], [0.2, 0.86, 0.12]] },
    { shape: 'loft', finish: 'plastic', colour: '#d8452f', sections: [{ z: -0.34, w: 0.34, h: 0.22 }, { z: 0, w: 0.46, h: 0.28 }, { z: 0.3, w: 0.54, h: 0.26 }, { z: 0.42, w: 0.2, h: 0.16 }], at: [0, 1.5, -0.45], turn: [-1.45, 0, 0] },
    { shape: 'sweep', finish: 'skin', radius: 0.065, mirror: 'x', path: [[0.27, 1.8, -0.4], [0.32, 1.45, -0.1], [0.16, 1.4, 0.3]] },
    { shape: 'ball', finish: 'skin', radius: 0.17, at: [0, 2.08, -0.38], squash: 1.12 },
    { shape: 'turn', finish: 'plastic', colour: '#d9b56a', at: [0, 2.2, -0.39], profile: [[0.001, 0.14], [0.14, 0.12], [0.17, 0.02], [0.34, -0.01], [0.33, -0.035], [0.001, -0.02]] },
    { shape: 'sweep', finish: 'chrome', radius: 0.022, mirror: 'x', path: [[0.18, 1.0, 3.35], [0.55, 1.62, 2.7], [1.0, 1.45, 1.5], [1.18, 1.35, 0.4], [1.18, 0.95, 0.3]], tension: 0.15 },
    { shape: 'sweep', finish: 'chrome', radius: 0.02, path: [[0, 1.0, -2.7], [0, 3.3, -2.9]] },
    { shape: 'slab', finish: 'plastic', colour: '#14a0a8', outline: [[0, 0], [0.95, 0.24], [0, 0.55]], depth: 0.02, bevel: 0, at: [0, 2.7, -2.86], turn: [0, 1.5708, 0] },
  ];
  return craft(THREE, { parts }, { seed: 4 });
}

/* A great white sea bird with a saddle and rider; wings of layered feathers that beat at the shoulder and wrist. */
function oceanBird(THREE) {
  const group = new THREE.Group(), material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide, emissive: '#3a4a52', emissiveIntensity: 0.35 });
  const feather = (pile, from, way, long, wide, colour, tip, lift) => {
    const d = Math.hypot(way[0], way[2]) || 1, dx = way[0] / d, dz = way[2] / d, px = -dz, pz = dx;
    const at = (t, s) => [from[0] + dx * long * t + px * wide * s, from[1] + lift - t * t * long * 0.04, from[2] + dz * long * t + pz * wide * s];
    const shape = [[0, 0.3], [0.3, 0.52], [0.72, 0.46], [0.93, 0.26]];
    for (let i = 0; i < shape.length - 1; i += 1) {
      const [t0, w0] = shape[i], [t1, w1] = shape[i + 1], c0 = colour.map((v, k) => oceanMix(v, tip[k], oceanStep(0.45, 0.9, t0))), c1 = colour.map((v, k) => oceanMix(v, tip[k], oceanStep(0.45, 0.9, t1)));
      for (const hand of [1, -1]) pile.quad(at(t0, 0), at(t1, 0), at(t1, w1 * hand), at(t0, w0 * hand), [c0, c1, c1.map((v) => v * 0.82), c0.map((v) => v * 0.82)]);
    }
    pile.tri(at(0.93, 0.26), at(1, 0), at(0.93, -0.26), tip);
  };
  const white = [0.78, 0.8, 0.8], cream = [0.86, 0.82, 0.72], teal = [0.02, 0.27, 0.32], ink = [0.012, 0.03, 0.06], coral = [0.75, 0.16, 0.05];
  const wings = [];
  for (const hand of [1, -1]) {
    const inner = oceanPile(THREE), outer = oceanPile(THREE);
    for (let i = 0; i < 13; i += 1) { const t = i / 12; feather(inner, [hand * (0.15 + t * 2.5), 0, 0.15], [hand * 0.12 * t, 0, -1], 1.75 - t * 0.2, 0.34, white, teal, i * 0.004); }
    for (let i = 0; i < 12; i += 1) { const t = i / 11; feather(inner, [hand * (0.1 + t * 2.55), 0.07, 0.35], [hand * 0.12, 0, -1], 1.1, 0.32, cream, white, i * 0.004); }
    for (let i = 0; i < 12; i += 1) { const t = i / 11; feather(inner, [hand * (0.1 + t * 2.55), 0.13, 0.5], [hand * 0.2, 0, -1], 0.6, 0.3, white, cream, i * 0.004); }
    for (let i = 0; i < 12; i += 1) { const t = i / 11; feather(outer, [hand * t * 1.15, 0, 0.1], [hand * (0.12 + Math.pow(t, 1.5) * 1.5), 0, -1 + t * 0.62], 1.7 + Math.sin(t * 2.6) * 1.2, 0.3 - t * 0.06, teal, ink, i * 0.006); }
    for (let i = 0; i < 9; i += 1) { const t = i / 8; feather(outer, [hand * t * 1.3, 0.08, 0.3 - t * 0.1], [hand * (0.15 + t * 1.2), 0, -1 + t * 0.4], 1.0 - t * 0.2, 0.28, white, teal, i * 0.005); }
    for (let i = 0; i < 9; i += 1) { const t = i / 8; feather(outer, [hand * t * 1.35, 0.13, 0.45 - t * 0.18], [hand * (0.6 + t), 0, -0.6], 0.55, 0.26, cream, white, i * 0.005); }
    for (const [pile, from, to, thick] of [[inner, [0, 0.05, 0.3], [hand * 2.66, 0.02, 0.22], 0.24], [outer, [0, 0.02, 0.22], [hand * 1.45, 0, -0.02], 0.15]]) {
      const around = 8, ring = (t) => Array.from({ length: around }, (_, i) => { const a = (i / around) * 6.283, r = thick * (1 - t * 0.55); return [oceanMix(from[0], to[0], t), oceanMix(from[1], to[1], t) + Math.sin(a) * r * 0.55, oceanMix(from[2], to[2], t) + Math.cos(a) * r]; });
      for (let j = 0; j < 4; j += 1) { const A = ring(j / 4), B = ring((j + 1) / 4); for (let i = 0; i < around; i += 1) pile.quad(A[i], B[i], B[(i + 1) % around], A[(i + 1) % around], white); }
    }
    const shoulder = new THREE.Group(), wrist = new THREE.Group();
    shoulder.position.set(hand * 0.42, 0.22, 0.2); wrist.position.set(hand * 2.62, 0, 0);
    const a = new THREE.Mesh(inner.made(), material), b = new THREE.Mesh(outer.made(), material);
    a.castShadow = b.castShadow = true; shoulder.add(a, wrist); wrist.add(b); group.add(shoulder);
    wings.push({ shoulder, wrist, hand });
  }
  const tail = oceanPile(THREE);
  for (let i = 0; i < 11; i += 1) { const a = (i - 5) * 0.11; feather(tail, [(i - 5) * 0.05, 0.02, -1.6], [Math.sin(a), 0, -Math.cos(a)], 2.1 - Math.abs(i - 5) * 0.08, 0.34, white, i % 2 ? teal : coral, -Math.abs(i - 5) * 0.008); }
  const fan = new THREE.Mesh(tail.made(), material); fan.castShadow = true; group.add(fan);
  const body = craft(THREE, { parts: [
    { shape: 'loft', finish: 'plastic', colour: '#eeeae0', points: 36, square: 0.1, sections: [{ z: -2.0, w: 0.2, h: 0.16, y: 0.05 }, { z: -1.2, w: 0.72, h: 0.55 }, { z: 0, w: 1.15, h: 0.95, y: -0.05 }, { z: 0.9, w: 0.98, h: 0.9, y: 0.03 }, { z: 1.55, w: 0.5, h: 0.52, y: 0.3 }, { z: 2.0, w: 0.4, h: 0.42, y: 0.58 }] },
    { shape: 'ball', finish: 'plastic', colour: '#f2efe6', radius: 0.34, at: [0, 0.68, 2.12] },
    { shape: 'loft', finish: 'paint', colour: '#e8931c', square: 0.2, sections: [{ z: 2.3, w: 0.3, h: 0.28, y: 0.66 }, { z: 2.75, w: 0.18, h: 0.18, y: 0.63 }, { z: 3.15, w: 0.06, h: 0.09, y: 0.53 }, { z: 3.28, w: 0.01, h: 0.01, y: 0.43 }] },
    { shape: 'ball', finish: 'glass', colour: '#05070a', radius: 0.07, at: [0.27, 0.76, 2.3], mirror: 'x' },
    { shape: 'sweep', finish: 'paint', colour: '#10525c', radius: 0.05, taper: 0.1, path: [[0, 1.0, 2.15], [0, 1.22, 1.75], [0, 1.18, 1.25]] },
    { shape: 'sweep', finish: 'paint', colour: '#c9761a', radius: 0.07, mirror: 'x', path: [[0.28, -0.4, -0.5], [0.3, -0.55, -1.15], [0.3, -0.45, -1.6]] },
    { shape: 'loft', finish: 'plastic', colour: '#8a2a1c', sections: [{ z: -0.55, w: 0.8, h: 0.14, y: 0.44 }, { z: 0.2, w: 0.95, h: 0.16, y: 0.46 }, { z: 0.6, w: 0.66, h: 0.2, y: 0.52 }] },
    { shape: 'sweep', finish: 'wood', colour: '#5a3418', radius: 0.035, path: [[-0.52, 0.0, 0.35], [-0.4, 0.45, 0.35], [0, 0.57, 0.35], [0.4, 0.45, 0.35], [0.52, 0.0, 0.35]] },
    { shape: 'sweep', finish: 'plastic', colour: '#27354e', radius: 0.12, mirror: 'x', path: [[0.14, 0.66, -0.2], [0.45, 0.6, 0.2], [0.58, 0.12, 0.25]] },
    { shape: 'loft', finish: 'plastic', colour: '#2f6f7a', sections: [{ z: -0.3, w: 0.32, h: 0.22 }, { z: 0.05, w: 0.44, h: 0.28 }, { z: 0.32, w: 0.52, h: 0.25 }, { z: 0.45, w: 0.18, h: 0.16 }], at: [0, 0.95, -0.12], turn: [-1.2, 0, 0] },
    { shape: 'sweep', finish: 'skin', radius: 0.06, mirror: 'x', path: [[0.25, 1.22, 0.0], [0.32, 0.95, 0.28], [0.14, 0.86, 0.6]] },
    { shape: 'ball', finish: 'skin', radius: 0.16, at: [0, 1.52, 0.08], squash: 1.1 },
    { shape: 'ball', finish: 'plastic', colour: '#3a2414', radius: 0.175, at: [0, 1.57, 0.05] },
    { shape: 'sweep', finish: 'plastic', colour: '#e2572b', radius: 0.07, taper: 0.3, path: [[0, 1.36, 0.02], [0.05, 1.42, -0.4], [-0.04, 1.33, -0.85], [0.06, 1.4, -1.25]] },
  ] }, { seed: 9 });
  group.add(body);
  group.userData.beat = (phase, strength) => {
    for (const w of wings) {
      w.shoulder.rotation.z = w.hand * (0.08 + Math.sin(phase) * 0.42 * strength);
      w.wrist.rotation.z = w.hand * (-0.05 + Math.sin(phase - 0.9) * 0.45 * strength);
    }
    fan.rotation.x = Math.sin(phase * 0.5) * 0.03;
  };
  return group;
}

/* ------------------------------------------------------------------ the world */

const OCEAN_MOODS = {
  golden: { high: 21, round: 0.95, sun: '#ffd9a0', power: 3.4, zenith: '#1457a8', middle: '#5aa6d8', horizon: '#f3cf9f', glow: '#ffb45e', lit: '#fff0d4', shade: '#6d7ea3', deep: '#04294a', shallow: '#2fd0b4', scatter: '#06908f', cover: 0.5, haze: 0.00085, exposure: 1 },
  noon: { high: 52, round: 0.75, sun: '#fff4e0', power: 3.3, zenith: '#0a4fb4', middle: '#3f97e0', horizon: '#c4e4f4', glow: '#fff1cf', lit: '#ffffff', shade: '#8aa3c2', deep: '#033563', shallow: '#38e0cc', scatter: '#029aa8', cover: 0.46, haze: 0.00065, exposure: 1 },
  sunset: { high: 8, round: 0.6, sun: '#ff9a55', power: 3.1, zenith: '#1d2a6b', middle: '#7d5ea0', horizon: '#ff9d62', glow: '#ff6a2c', lit: '#ffc08a', shade: '#514074', deep: '#0b1f3f', shallow: '#1fa7a0', scatter: '#0a6a7d', cover: 0.55, haze: 0.0011, exposure: 1.05 },
  storm: { high: 30, round: 1.1, sun: '#cfd8e0', power: 1.4, zenith: '#2c3945', middle: '#56656f', horizon: '#93a0a4', glow: '#aab4b8', lit: '#b9c3c8', shade: '#323c48', deep: '#0b222c', shallow: '#3b8f86', scatter: '#14555c', cover: 0.74, haze: 0.0018, exposure: 1.05, swell: 1.9 },
};

function oceanChime() {
  let ctx = null;
  return {
    ring(n) {
      try {
        ctx ||= new (globalThis.AudioContext || globalThis.webkitAudioContext)();
        [0, 0.09].forEach((when, i) => {
          const o = ctx.createOscillator(), g = ctx.createGain(), at = ctx.currentTime + when;
          o.type = 'triangle'; o.frequency.value = [660, 990][i] * 2 ** (((n % 8) * 1) / 12);
          g.gain.setValueAtTime(0.001, at); g.gain.exponentialRampToValueAtTime(0.16, at + 0.02); g.gain.exponentialRampToValueAtTime(0.001, at + 0.5);
          o.connect(g); g.connect(ctx.destination); o.start(at); o.stop(at + 0.55);
        });
      } catch { /* no sound on this device */ }
    },
    dispose() { ctx?.close?.(); ctx = null; },
  };
}

function oceanHud(host, title) {
  const page = host.ownerDocument, root = page.createElement('div');
  if (page.defaultView?.getComputedStyle(host).position === 'static' && host !== page.body) host.style.position = 'relative';
  root.style.cssText = 'position:absolute;inset:0;pointer-events:none;font-family:ui-sans-serif,system-ui,"Segoe UI",sans-serif;color:#f4fbff;user-select:none;z-index:5';
  const glass = 'background:linear-gradient(160deg,rgba(6,34,52,.62),rgba(6,34,52,.34));border:1px solid rgba(190,235,255,.22);border-radius:14px;backdrop-filter:blur(8px);box-shadow:0 8px 30px rgba(0,20,40,.25)';
  root.innerHTML = `<div style="position:absolute;left:18px;top:16px;padding:12px 18px;min-width:190px;${glass}">
<div data-k="title" style="font-size:11px;letter-spacing:.24em;text-transform:uppercase;color:#8fe6e0"></div>
<div style="display:flex;align-items:baseline;gap:6px;margin-top:4px"><span data-k="got" style="font-size:34px;font-weight:700;color:#ffd978">0</span><span data-k="all" style="opacity:.7;font-size:15px"></span></div>
<div style="height:4px;border-radius:3px;background:rgba(255,255,255,.16);margin-top:6px;overflow:hidden"><div data-k="bar" style="height:100%;width:0;background:linear-gradient(90deg,#46e0d0,#ffd978);transition:width .3s"></div></div></div>
<div style="position:absolute;right:18px;top:16px;padding:10px 16px;text-align:right;${glass}"><div data-k="time" style="font-size:24px;font-weight:600;font-variant-numeric:tabular-nums">0:00</div><div data-k="mode" style="font-size:11px;letter-spacing:.2em;color:#8fe6e0"></div></div>
<div style="position:absolute;left:50%;top:18px;transform:translateX(-50%);text-align:center;text-shadow:0 2px 8px #023"><div data-k="arrow" style="font-size:30px;line-height:1;color:#ffd978">&#9650;</div><div data-k="far" style="font-size:12px;letter-spacing:.08em"></div></div>
<div data-k="say" style="position:absolute;left:0;right:0;top:15%;text-align:center;font-size:clamp(20px,4vw,40px);font-weight:700;letter-spacing:.06em;text-shadow:0 3px 18px rgba(0,30,50,.8);opacity:0;transition:opacity .4s"></div>
<div style="position:absolute;right:18px;bottom:16px;padding:8px 16px;text-align:right;${glass}"><span data-k="speed" style="font-size:28px;font-weight:700;font-variant-numeric:tabular-nums">0</span> <span style="font-size:12px;opacity:.7">knots</span><div data-k="alt" style="font-size:12px;opacity:.8"></div></div>
<div data-k="keys" style="position:absolute;left:18px;bottom:16px;padding:9px 14px;font-size:12px;line-height:1.7;${glass}"></div>`;
  host.append(root);
  const part = (k) => root.querySelector(`[data-k="${k}"]`), last = {};
  part('title').textContent = title;
  return {
    root,
    set(k, text) { if (last[k] !== text) { last[k] = text; part(k)[k === 'keys' || k === 'arrow' ? 'innerHTML' : 'textContent'] = text; } },
    part,
  };
}

/**
 * const world = oceanWorld(THREE, { renderer, scene, camera, seed: 3, mood: 'golden' });
 * mood: 'golden', 'noon', 'sunset' or 'storm'; mode: 'boat' or 'bird'; rings: how many; quality: 1, or 0 for slow
 * machines; hud, sound, controls: false to do without. Each frame: world.update(dt); world.render().
 * world.state is { mode, x, y, z, heading, speed, got, total, time, done }; world.input = { forward, turn, up, boost }
 * may be set in place of keys (turn 1 is right). world.height(x, z), world.waveHeight(x, z), world.setMode(m),
 * world.restart(), world.dispose(). onRing(got, total) and onFinish(seconds) are told. world.ready resolves when built.
 */
function oceanWorld(THREE, { renderer, scene, camera, seed = 1, mood = 'golden', mode = 'boat', rings = 24, quality = 1, hud = true, sound = true, controls = true, title = 'Ring voyage', islands: howMany = 7, swell, onRing, onFinish } = {}) {
  const look = OCEAN_MOODS[mood] || OCEAN_MOODS.golden, fine = quality > 0, random = oceanRandom(seed + 500);
  const owned = new THREE.Group(), trash = [];
  const keep = (x) => { trash.push(x); return x; };
  scene.add(owned);
  const was = { fog: scene.fog, background: scene.background, environment: scene.environment, strength: scene.environmentIntensity, tone: renderer.toneMapping, shadows: renderer.shadowMap.enabled, ratio: renderer.getPixelRatio(), auto: renderer.shadowMap.autoUpdate };
  scene.fog = null; scene.background = null; renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = fine; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setPixelRatio(Math.min(was.ratio, fine ? 1.25 : 0.85));
  camera.near = 0.5; camera.far = 9000; camera.updateProjectionMatrix();

  const color = (hex) => new THREE.Color(hex);
  const islands = oceanIslands(seed, howMany);
  const rise = (look.high * Math.PI) / 180, round = look.round;
  const sunWay = new THREE.Vector3(Math.sin(round) * Math.cos(rise), Math.sin(rise), Math.cos(round) * Math.cos(rise)).normalize();
  const sunColour = color(look.sun);

  const ripple = keep(oceanRipples(THREE, seed)), grain = keep(oceanGrain(THREE, seed));

  // Sky, baked once, then used by the dome, the sea, the haze and as the light from all round.
  const skyMap = keep(new THREE.WebGLRenderTarget(fine ? 2048 : 1024, fine ? 1024 : 512, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }));
  skyMap.texture.wrapS = THREE.RepeatWrapping;
  {
    const bake = new THREE.ShaderMaterial({ vertexShader: 'varying vec2 at; void main(){ at = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: OCEAN_SKY, depthTest: false, depthWrite: false,
      uniforms: { oGrain: { value: grain }, zenith: { value: color(look.zenith) }, middle: { value: color(look.middle) }, horizon: { value: color(look.horizon) }, glow: { value: color(look.glow) }, lit: { value: color(look.lit).multiplyScalar(1.12) }, shade: { value: color(look.shade) }, sun: { value: sunWay }, cover: { value: look.cover }, seed: { value: (seed % 17) * 1.37 } } });
    const stage = new THREE.Scene(), eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bake);
    stage.add(sheet); renderer.setRenderTarget(skyMap); renderer.render(stage, eye); renderer.setRenderTarget(null);
    bake.dispose(); sheet.geometry.dispose();
  }
  skyMap.texture.mapping = THREE.EquirectangularReflectionMapping;
  const pmrem = new THREE.PMREMGenerator(renderer), surround = keep(pmrem.fromEquirectangular(skyMap.texture)); pmrem.dispose();
  scene.environment = surround.texture; scene.environmentIntensity = 0.75;

  // The bed of the sea and the land, once on a grid: the water, the shadows and the shores all read it.
  const bedSize = 1024, bedSpan = 1500, bed = new Float32Array(bedSize * bedSize).fill(-16);
  for (const one of islands) {
    const to = (v) => Math.round((v / bedSpan + 0.5) * bedSize - 0.5), reach = one.r * 2.1;
    for (let j = Math.max(0, to(one.z - reach)); j <= Math.min(bedSize - 1, to(one.z + reach)); j += 1) for (let i = Math.max(0, to(one.x - reach)); i <= Math.min(bedSize - 1, to(one.x + reach)); i += 1) {
      const h = oceanIslandHeight(one, ((i + 0.5) / bedSize - 0.5) * bedSpan, ((j + 0.5) / bedSize - 0.5) * bedSpan);
      if (h > bed[j * bedSize + i]) bed[j * bedSize + i] = h;
    }
  }
  const ground = (x, z) => {
    const fx = (x / bedSpan + 0.5) * bedSize - 0.5, fz = (z / bedSpan + 0.5) * bedSize - 0.5, i = Math.floor(fx), j = Math.floor(fz);
    if (i < 0 || j < 0 || i >= bedSize - 1 || j >= bedSize - 1) return -16;
    const u = fx - i, v = fz - j, a = bed[j * bedSize + i], b = bed[j * bedSize + i + 1], c = bed[(j + 1) * bedSize + i], d = bed[(j + 1) * bedSize + i + 1];
    return oceanMix(oceanMix(a, b, u), oceanMix(c, d, u), v);
  };
  const half = new Uint16Array(bed.length);
  for (let i = 0; i < bed.length; i += 1) half[i] = THREE.DataUtils.toHalfFloat(bed[i]);
  const bedMap = keep(new THREE.DataTexture(half, bedSize, bedSize, THREE.RedFormat, THREE.HalfFloatType));
  bedMap.magFilter = bedMap.minFilter = THREE.LinearFilter; bedMap.needsUpdate = true;

  /* How much of the sun a place sees past the hills, and how shut in it is. */
  const sunlit = (x, y, z) => {
    let seen = 1;
    for (let d = 3; d < 150 && seen > 0; d += 3 + d * 0.16) seen = Math.min(seen, oceanClamp(1 - (ground(x + sunWay.x * d, z + sunWay.z * d) - (y + sunWay.y * d)) / (1 + d * 0.06)));
    return seen;
  };

  const shared = { oSky: { value: skyMap.texture }, oHazeK: { value: look.haze }, oTime: { value: 0 }, oClip: { value: -1000 }, sun: { value: sunWay }, sunColour: { value: sunColour }, oRipple: { value: ripple }, oGrain: { value: grain } };

  /* ---- sky dome ---- */
  const dome = new THREE.Mesh(keep(new THREE.SphereGeometry(1, 48, 24)), keep(new THREE.ShaderMaterial({ vertexShader: OCEAN_DOME_VERTEX, fragmentShader: OCEAN_DOME, side: THREE.BackSide, depthWrite: false, uniforms: { oSky: shared.oSky, oHazeK: shared.oHazeK, sun: shared.sun, sunColour: shared.sunColour } })));
  dome.frustumCulled = false; dome.renderOrder = 1; owned.add(dome);

  /* ---- light ---- */
  const light = new THREE.DirectionalLight(sunColour, look.power);
  light.castShadow = fine; light.shadow.mapSize.set(2048, 2048); light.shadow.bias = -0.0006; light.shadow.normalBias = 0.6;
  Object.assign(light.shadow.camera, { left: -75, right: 75, top: 75, bottom: -75, near: 10, far: 500 });
  light.shadow.camera.updateProjectionMatrix();
  owned.add(light, light.target, new THREE.HemisphereLight(color(look.lit), color(look.shallow).multiplyScalar(0.5), 0.55));

  /* ---- islands ---- */
  const landStuff = keep(oceanLandMaterial(THREE, shared)), bare = keep(oceanLandMaterial(THREE, shared, { turf: 0.55 }));
  for (const one of islands) {
    const around = fine ? 240 : 170, out = fine ? 116 : 84, reach = one.r * 1.9;
    const position = new Float32Array((out * around + 1) * 3), index = [];
    for (let j = 0; j < out; j += 1) for (let i = 0; i < around; i += 1) {
      const a = (i / around) * Math.PI * 2, t = (j + 1) / out, r = reach * (t < 0.72 ? t * 0.95 : 0.684 + (t - 0.72) * 4.34);
      const x = one.x + Math.cos(a) * r, z = one.z + Math.sin(a) * r;
      position.set([x, oceanIslandHeight(one, x, z), z], (j * around + i) * 3);
    }
    const mid = out * around; position.set([one.x, oceanIslandHeight(one, one.x, one.z), one.z], mid * 3);
    for (let i = 0; i < around; i += 1) index.push(mid, (i + 1) % around, i);
    for (let j = 0; j < out - 1; j += 1) for (let i = 0; i < around; i += 1) {
      const a = j * around + i, b = j * around + ((i + 1) % around), c = a + around, d = b + around;
      index.push(a, b, c, b, d, c);
    }
    const g = keep(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(position, 3)); g.setIndex(index); g.computeVertexNormals();
    // Crags: push the steep places in and out, then bake the shade the hills cast.
    const nor = g.attributes.normal, tint = new Float32Array(position.length);
    for (let i = 0; i <= mid; i += 1) {
      const x = position[i * 3], y = position[i * 3 + 1], z = position[i * 3 + 2], steep = 1 - nor.getY(i);
      if (steep > 0.18 && y > -2) {
        const push = (oceanNoise(x * 0.13, y * 0.3, z * 0.13) * 2.6 + oceanNoise(x * 0.42, y * 0.8, z * 0.42) * 1.0) * oceanStep(0.18, 0.55, steep);
        const flat = Math.hypot(nor.getX(i), nor.getZ(i)) || 1;
        position[i * 3] += (nor.getX(i) / flat) * push; position[i * 3 + 2] += (nor.getZ(i) / flat) * push;
      }
      const seen = sunlit(x, y + 1.5, z), open = oceanClamp(1 - ((ground(x + 5, z) + ground(x - 5, z) + ground(x, z + 5) + ground(x, z - 5)) / 4 - y) * 0.09, 0.45, 1);
      const v = (0.42 + 0.58 * seen) * open;
      tint.set([v, v, v * (1 + (1 - seen) * 0.14)], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(tint, 3)); g.computeVertexNormals(); g.computeBoundingSphere();
    const mesh = new THREE.Mesh(g, landStuff); mesh.castShadow = mesh.receiveShadow = true; owned.add(mesh);
  }

  /* ---- arches and sea stacks ---- */
  const arches = [];
  const stone = (g, material) => {
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
    const mesh = new THREE.Mesh(keep(g), material); mesh.castShadow = mesh.receiveShadow = true; owned.add(mesh);
    return mesh;
  };
  for (const [x, z, heading, span, tall] of [[8, 150, 0.12, 14, 15], [92, 265, 0.75, 17, 19]]) {
    const mesh = stone(oceanArch(THREE, seed + arches.length * 5, span, tall), bare);
    mesh.position.set(x, 0, z); mesh.rotation.y = heading;
    arches.push({ x, z, heading, span, tall });
  }

  /* ---- plants and boulders ---- */
  const leafMap = keep(oceanLeafCard(THREE, seed));
  const fronds = keep(oceanLeafMaterial(THREE, shared, null)), foliage = keep(oceanLeafMaterial(THREE, shared, leafMap));
  const palms = [keep(oceanPalm(THREE, seed + 1)), keep(oceanPalm(THREE, seed + 2)), keep(oceanPalm(THREE, seed + 3))];
  const crown = keep(oceanCrown(THREE, seed + 4, fine ? 64 : 34, fine ? 0.62 : 0.8, 0.5)), shrub = keep(oceanCrown(THREE, seed + 5, 22, 0.85, 0.1));
  const rockShapes = [0, 1, 2].map((i) => {
    const g = keep(oceanRock(THREE, seed + i * 7, i === 0 ? 5 : 4));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(0.9), 3));
    return g;
  });
  const small = [];
  const dummy = new THREE.Object3D(), tint = new THREE.Color();
  const sow = (geometry, material, list, { shadows = true, mirrored = true } = {}) => {
    if (!list.length) return;
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((o, i) => {
      dummy.position.set(o.x, o.y, o.z); dummy.rotation.set(o.tx || 0, o.turn || 0, o.tz || 0); dummy.scale.set(o.sx ?? o.s, o.sy ?? o.s, o.sz ?? o.s); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
      if (o.colour) mesh.setColorAt(i, tint.setRGB(...o.colour));
    });
    mesh.castShadow = shadows && fine; mesh.receiveShadow = true; mesh.computeBoundingSphere?.(); owned.add(mesh); keep(mesh);
    if (!mirrored) small.push(mesh);
  };
  const slopeAt = (x, z) => Math.hypot(ground(x + 2, z) - ground(x - 2, z), ground(x, z + 2) - ground(x, z - 2)) / 4;
  const green = (seen) => { const v = 0.35 + 0.65 * seen, warm = random(); return [v * (0.34 + warm * 0.36), v * (0.62 + random() * 0.25), v * (0.1 + random() * 0.12)]; };
  islands.forEach((one) => {
    const trees = [[], [], []], crowns = [], shrubs = [], rocks = [[], [], []], many = (one.r * one.r) / 10000 * (fine ? 1 : 0.5);
    const spot = (from, to) => { const a = random() * 6.283, r = one.r * (from + random() * (to - from)); return [one.x + Math.cos(a) * r, one.z + Math.sin(a) * r]; };
    for (let i = 0, n = 0; i < 4000 && n < 46 * many; i += 1) {
      const [x, z] = spot(0.4, 1.25), y = ground(x, z);
      if (y < 0.9 || y > 6.5 || slopeAt(x, z) > 0.55) continue;
      n += 1;
      const clump = 1 + Math.floor(random() * 3);
      for (let k = 0; k < clump; k += 1) {
        const px = x + (random() - 0.5) * 6 * k, pz = z + (random() - 0.5) * 6 * k, py = ground(px, pz);
        if (py > 0.8) trees[Math.floor(random() * 3)].push({ x: px, y: py - 0.25, z: pz, turn: random() * 6.283, tx: (random() - 0.5) * 0.14, tz: (random() - 0.5) * 0.14, s: 0.75 + random() * 0.55, colour: [1, 1, 1].map(() => 0.65 + 0.35 * sunlit(px, py + 8, pz) + random() * 0.15) });
      }
    }
    // Palms along the cliff tops too, where the skyline is read.
    for (let i = 0, n = 0; i < 2000 && n < 24 * many; i += 1) {
      const [x, z] = spot(0.25, 0.85), y = ground(x, z);
      if (y < 7 || slopeAt(x, z) > 0.8) continue;
      n += 1; trees[Math.floor(random() * 3)].push({ x, y: y - 0.3, z, turn: random() * 6.283, s: 0.65 + random() * 0.45, colour: [0.9, 0.9, 0.9] });
    }
    for (let i = 0, n = 0; i < 24000 && n < 620 * many; i += 1) {
      const [x, z] = spot(0, 1.05), y = ground(x, z), lean = slopeAt(x, z);
      if (y < 3.8 || lean > 1.35 || oceanNoise(x * 0.045, z * 0.045, 3) < -0.45) continue;
      n += 1;
      const s = (1.5 + random() * random() * 2.6) * (lean > 0.9 ? 0.65 : 1);
      crowns.push({ x, y: y - s * 0.3, z, turn: random() * 6.283, s, sy: s * (0.8 + random() * 0.6), colour: green(sunlit(x, y + s, z)) });
    }
    for (let i = 0, n = 0; i < 12000 && n < 560 * many; i += 1) {
      const [x, z] = spot(0.1, 1.2), y = ground(x, z);
      if (y < 1.5 || slopeAt(x, z) > 2.4) continue;
      n += 1;
      const s = 0.55 + random() * 1.1;
      shrubs.push({ x, y: y - 0.1, z, turn: random() * 6.283, s, sy: s * 0.85, colour: green(sunlit(x, y + 1, z)).map((v) => v * 1.12) });
    }
    for (let i = 0, n = 0; i < 6000 && n < 90 * many; i += 1) {
      const [x, z] = spot(0.75, 1.4), y = ground(x, z);
      if (y < -3 || y > 2.2) continue;
      n += 1;
      const s = 0.5 + random() * random() * 4.2;
      rocks[Math.floor(random() * 3)].push({ x, y: y + s * 0.1, z, turn: random() * 6.283, tx: random() * 0.3, s, sy: s * (0.6 + random() * 0.7) });
    }
    // A few tall stacks standing off the shore.
    for (let i = 0; i < 3; i += 1) {
      const [x, z] = spot(1.3, 1.55);
      if (ground(x, z) > -1 || (Math.abs(x) < 45 && z > -20 && z < 170)) continue;
      const s = 3.5 + random() * 4, tall = s * (1.9 + random() * 1.4);
      rocks[0].push({ x, y: tall * 0.35, z, turn: random() * 6.283, s, sy: tall * 0.75 });
      rocks[1].push({ x: x + s * 0.6, y: 0.4, z: z - s * 0.3, turn: random() * 6.283, s: s * 0.8 });
      shrubs.push({ x, y: tall * 0.35 + tall * 0.66, z, s: s * 0.45, colour: green(1) });
      crowns.push({ x: x + 0.6, y: tall * 0.35 + tall * 0.62, z, s: s * 0.42, colour: green(1) });
    }
    trees.forEach((list, i) => sow(palms[i], fronds, list));
    sow(crown, foliage, crowns, { shadows: false }); sow(shrub, foliage, shrubs, { shadows: false, mirrored: false });
    rocks.forEach((list, i) => sow(rockShapes[i], bare, list));
  });
  for (const a of arches) {
    const top = [], c = Math.cos(a.heading), s = Math.sin(a.heading);
    for (let i = 0; i < 70; i += 1) {
      const t = 0.18 + random() * 0.64, u = -Math.cos(Math.PI * t) * a.span, y = Math.pow(Math.sin(Math.PI * t), 0.75) * a.tall - 3 * (1 - Math.sin(Math.PI * t)) + 2.6, d = (random() - 0.5) * 4.5, size = 0.6 + random() * 1.1;
      top.push({ x: a.x + u * c + d * s, y, z: a.z - u * s + d * c, turn: random() * 6.283, s: size, sy: size * 0.8, colour: green(0.9) });
    }
    sow(shrub, foliage, top);
    for (const end of [-1, 1]) sow(rockShapes[1], bare, Array.from({ length: 7 }, () => ({ x: a.x + end * a.span * c + (random() - 0.5) * 10, y: -0.2, z: a.z - end * a.span * s + (random() - 0.5) * 10, turn: random() * 6.283, s: 0.8 + random() * 2.4 })));
  }

  /* ---- the sea ---- */
  const waves = oceanWaves(seed, swell ?? look.swell ?? 1);
  const mirror = fine ? keep(new THREE.WebGLRenderTarget(512, 288, { type: THREE.HalfFloatType })) : null;
  const sea = keep(new THREE.ShaderMaterial({
    vertexShader: OCEAN_VERTEX, fragmentShader: OCEAN_FRAGMENT, transparent: true,
    uniforms: {
      ...shared, oBed: { value: bedMap }, oBedSpan: { value: bedSpan }, oCentre: { value: new THREE.Vector2() },
      oWave: { value: waves.map((v) => new THREE.Vector4(v.dx, v.dz, v.k, v.a)) }, oWaveMore: { value: waves.map((v) => new THREE.Vector3(v.q, v.w, v.phase)) },
      deep: { value: color(look.deep) }, shallow: { value: color(look.shallow) }, scatter: { value: color(look.scatter) },
      oMirror: { value: mirror?.texture ?? null }, oMirrorMatrix: { value: new THREE.Matrix4() }, oMirrorOn: { value: fine ? 1 : 0 },
    },
  }));
  let water;
  {
    const around = fine ? 320 : 200, position = [0, 0, 0], index = [], radii = [];
    for (let r = 0.7; r < 7500; r += Math.max(0.7, r * (fine ? 0.027 : 0.045))) radii.push(r);
    for (const r of radii) for (let i = 0; i < around; i += 1) { const a = (i / around) * Math.PI * 2; position.push(Math.cos(a) * r, 0, Math.sin(a) * r); }
    for (let i = 0; i < around; i += 1) index.push(0, 1 + ((i + 1) % around), 1 + i);
    for (let j = 0; j < radii.length - 1; j += 1) for (let i = 0; i < around; i += 1) {
      const a = 1 + j * around + i, b = 1 + j * around + ((i + 1) % around), c = a + around, d = b + around;
      index.push(a, b, c, b, d, c);
    }
    const g = keep(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setIndex(index);
    water = new THREE.Mesh(g, sea); water.frustumCulled = false; water.renderOrder = 2; owned.add(water);
  }

  /* ---- the boat, its wake and spray; the bird ---- */
  const boat = oceanBoat(THREE); boat.rotation.order = 'YXZ'; owned.add(boat);
  const bird = oceanBird(THREE); bird.rotation.order = 'YXZ'; bird.scale.setScalar(0.95); owned.add(bird);
  boat.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  bird.traverse((o) => { if (o.isMesh) o.castShadow = true; });

  const wakeLength = 90, wakeAt = new Float32Array(wakeLength * 3 * 3), wakeUv = new Float32Array(wakeLength * 3 * 2), wakeAlpha = new Float32Array(wakeLength * 3), wakeIndex = [];
  for (let i = 0; i < wakeLength - 1; i += 1) for (let k = 0; k < 2; k += 1) { const a = i * 3 + k; wakeIndex.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); }
  const wakeShape = keep(new THREE.BufferGeometry());
  wakeShape.setAttribute('position', new THREE.BufferAttribute(wakeAt, 3)); wakeShape.setAttribute('uv', new THREE.BufferAttribute(wakeUv, 2)); wakeShape.setAttribute('fade', new THREE.BufferAttribute(wakeAlpha, 1)); wakeShape.setIndex(wakeIndex);
  const wake = new THREE.Mesh(wakeShape, keep(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { oRipple: shared.oRipple, oTime: shared.oTime },
    vertexShader: 'attribute float fade; varying vec2 vUv; varying float vFade; varying vec2 vW; void main(){ vUv = uv; vFade = fade; vW = position.xz; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform sampler2D oRipple; uniform float oTime; varying vec2 vUv; varying float vFade; varying vec2 vW;
void main(){ vec4 big = texture2D(oRipple, vW / 11. + oTime * .012);
  float lace = texture2D(oRipple, (vW + (big.xy - .5) * 2.4) / 4.1).a * .55 + texture2D(oRipple, vW / 1.55 - oTime * .04).a * .3 + big.z * .45;
  float edge = abs(vUv.x - .5) * 2. + (big.z - .5) * .35;
  float arms = smoothstep(.45, .8, edge) * (1. - smoothstep(.8, 1.02, edge)), churn = (1. - smoothstep(0., .5, edge)) * smoothstep(.55, 1., vFade);
  float a = (arms * .8 + churn) * smoothstep(.95 - vFade * .5, 1.25 - vFade * .3, lace + vFade * .15) * vFade;
  gl_FragColor = vec4(vec3(.82, .9, .93), clamp(a, 0., .78)); }`,
  })));
  wake.frustumCulled = false; wake.renderOrder = 3; owned.add(wake);
  const trail = [];

  const dots = (() => { const c = Object.assign(globalThis.document.createElement('canvas'), { width: 32, height: 32 }), g = c.getContext('2d'), grad = g.createRadialGradient(16, 16, 0, 16, 16, 16); grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.5, 'rgba(255,255,255,.5)'); grad.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = grad; g.fillRect(0, 0, 32, 32); return keep(new THREE.CanvasTexture(c)); })();
  const cloudOfDots = (count, size, colour, blending) => {
    const at = new Float32Array(count * 3).fill(-999), move = Array.from({ length: count }, () => ({ v: [0, 0, 0], life: 0 })), g = keep(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(at, 3));
    const mesh = new THREE.Points(g, keep(new THREE.PointsMaterial({ map: dots, size, color: colour, transparent: true, depthWrite: false, blending, opacity: 0.85 })));
    mesh.frustumCulled = false; mesh.renderOrder = 4; owned.add(mesh);
    let next = 0;
    return {
      mesh,
      add(x, y, z, vx, vy, vz, life) { at.set([x, y, z], next * 3); move[next] = { v: [vx, vy, vz], life }; next = (next + 1) % count; },
      step(dt, fall) { move.forEach((m, i) => { if (m.life <= 0) return; m.life -= dt; m.v[1] -= fall * dt; for (let k = 0; k < 3; k += 1) at[i * 3 + k] += m.v[k] * dt; if (m.life <= 0) at[i * 3 + 1] = -999; }); g.attributes.position.needsUpdate = true; },
    };
  };
  const spray = cloudOfDots(500, 0.24, '#e8f8ff', THREE.NormalBlending), sparks = cloudOfDots(300, 1.1, '#ffd36b', THREE.AdditiveBlending);

  /* ---- rings ---- */
  let course = oceanCourse(islands, arches, rings);
  const gold = keep(new THREE.MeshStandardMaterial({ color: '#ffc343', metalness: 0.85, roughness: 0.22, emissive: '#ff9a12', emissiveIntensity: 0.85 }));
  const nextGold = keep(new THREE.MeshStandardMaterial({ color: '#dffcff', metalness: 0.6, roughness: 0.2, emissive: '#35e6ff', emissiveIntensity: 1.6 }));
  const torus = keep(new THREE.TorusGeometry(3.1, 0.24, 12, 48)), thin = keep(new THREE.TorusGeometry(3.6, 0.05, 6, 64)), gem = keep(new THREE.OctahedronGeometry(0.3));
  const hoops = course.map((r) => {
    const hoop = new THREE.Group(), main = new THREE.Mesh(torus, gold), halo = new THREE.Mesh(thin, gold), turn = new THREE.Group();
    for (let i = 0; i < 6; i += 1) { const m = new THREE.Mesh(gem, gold), a = (i / 6) * 6.283; m.position.set(Math.cos(a) * 3.6, Math.sin(a) * 3.6, 0); turn.add(m); }
    turn.add(halo); hoop.add(main, turn); hoop.position.set(r.x, r.y, r.z); hoop.rotation.y = r.heading; owned.add(hoop);
    return { hoop, main, turn, ring: r, gone: 0 };
  });

  /* ---- state, keys, HUD, sound ---- */
  const state = { mode: mode === 'bird' ? 'bird' : 'boat', x: 0, y: 0, z: 0, heading: 0, speed: 0, got: 0, total: course.length, time: 0, done: false };
  const hull = { x: 0, z: 0, heading: 0, speed: 0, lean: 0 }, wing = { x: 0, y: 14, z: -10, heading: 0, speed: 23, climb: 0, bank: 0 };
  const held = new Set(), page = globalThis.window;
  const codes = { ArrowUp: 'f', KeyW: 'f', ArrowDown: 'b', KeyS: 'b', ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r', Space: 'u', KeyE: 'u', KeyQ: 'd', KeyC: 'd', ShiftLeft: 'x', ShiftRight: 'x' };
  const api = {};
  const down = (e) => {
    if (codes[e.code]) { held.add(codes[e.code]); e.preventDefault?.(); }
    if (e.repeat) return;
    if (e.code === 'KeyF') api.setMode(state.mode === 'boat' ? 'bird' : 'boat');
    if (e.code === 'KeyR') api.restart();
  };
  const up = (e) => { held.delete(codes[e.code]); };
  const blur = () => held.clear();
  if (controls && page) { page.addEventListener('keydown', down); page.addEventListener('keyup', up); page.addEventListener('blur', blur); }
  const shown = hud && renderer.domElement?.parentElement ? oceanHud(renderer.domElement.parentElement, title) : null;
  const sonic = sound && page ? soundscape({ engine: 'boat', volume: 0.55 }) : null;
  const chime = sound && page ? oceanChime() : null;
  let sayUntil = 0;
  const say = (words, long = 2.5) => { if (!shown) return; shown.set('say', words); shown.part('say').style.opacity = '1'; sayUntil = state.time + long; };
  const keysFor = () => (state.mode === 'boat' ? '<b>W S</b> throttle &nbsp; <b>A D</b> steer &nbsp; <b>Shift</b> boost<br><b>F</b> take to the sky &nbsp; <b>R</b> start again' : '<b>A D</b> turn &nbsp; <b>Space</b> climb &nbsp; <b>Q</b> dive<br><b>W S</b> speed &nbsp; <b>F</b> back to the boat &nbsp; <b>R</b> again');

  const floorAt = (x, z) => { const h = ground(x, z); return Math.max(2.2, h > 0.5 ? h + (h > 3 ? 7.5 : 4) : 2.2); };
  const waterAt = (x, z) => oceanSurface(waves, x, z, shared.oTime.value, oceanDamp(-ground(x, z)));

  api.setMode = (to) => {
    to = to === 'bird' ? 'bird' : 'boat';
    if (to === state.mode) return;
    state.mode = to;
    if (to === 'bird') Object.assign(wing, { x: hull.x, z: hull.z, y: 7, heading: hull.heading, speed: Math.max(18, hull.speed), climb: 9, bank: 0 });
    else {
      let x = wing.x, z = wing.z;
      // Set down on water: step off the land toward open sea.
      for (let i = 0; i < 80 && ground(x, z) > -2; i += 1) { x -= (ground(x + 6, z) - ground(x - 6, z)) * 0.8 + (ground(x, z) > 2 ? 4 : 0); z -= (ground(x, z + 6) - ground(x, z - 6)) * 0.8; }
      Object.assign(hull, { x, z, heading: wing.heading, speed: Math.min(14, wing.speed), lean: 0 }); trail.length = 0;
    }
    bird.visible = to === 'bird'; eyeSet = false;
    say(to === 'bird' ? 'Take to the sky' : 'Back on the water', 1.6);
  };
  api.restart = () => {
    course.forEach((r) => { r.taken = false; }); hoops.forEach((h) => { h.gone = 0; h.hoop.visible = true; h.hoop.scale.setScalar(1); });
    Object.assign(state, { got: 0, time: 0, done: false }); sayUntil = 0;
    Object.assign(hull, { x: 0, z: 0, heading: 0, speed: 0, lean: 0 }); Object.assign(wing, { x: 0, y: 14, z: -10, heading: 0, speed: 23, climb: 0, bank: 0 });
    trail.length = 0; eyeSet = false; bird.visible = state.mode === 'bird';
    say('Sail through the rings', 3);
  };

  const eye = new THREE.Vector3(), aim = new THREE.Vector3(), goal = new THREE.Vector3(), mirrorEye = new THREE.PerspectiveCamera(), size = new THREE.Vector2();
  let level = 0, spent = 0, counted = 0, stamp = 0, drawn = 0;
  /* A slow machine gives up the reflections first, then sharpness. */
  const pace = () => {
    const now = performance.now(), took = now - stamp; stamp = now;
    if (!fine || level >= 3 || took > 120 || took <= 0) return;
    spent += took; counted += 1;
    if (spent < 3000) return;
    if (spent / counted > 36) {
      level += 1;
      if (level === 1) sea.uniforms.oMirrorOn.value = 0;
      else { renderer.setPixelRatio(Math.min(was.ratio, 1) * (level === 2 ? 0.85 : 0.7)); if (level === 3) view.set({ samples: 0 }); }
    }
    spent = 0; counted = 0;
  };
  let eyeSet = false, lag = 0, phase = 0, gone = false, pitch = 0, roll = 0, rideY = 0;
  const view = lens(THREE, renderer, { glow: 0.28, over: 1.15, exposure: look.exposure, colour: 1.12, contrast: 1.07, warm: 0.02, edge: 0.3, grain: 0.012, samples: fine ? 2 : 0 });
  bird.visible = state.mode === 'bird';
  say('Sail through the rings', 3.5);

  function update(dt = 0.016) {
    if (gone) return state;
    dt = Math.max(0, Math.min(0.05, dt));
    shared.oTime.value += dt; state.time += state.done ? 0 : dt;
    const t = shared.oTime.value, k = (c) => (held.has(c) ? 1 : 0), wanted = api.input || {};
    const input = { forward: wanted.forward ?? k('f') - k('b'), turn: wanted.turn ?? k('r') - k('l'), up: wanted.up ?? k('u') - k('d'), boost: wanted.boost ?? !!k('x') };
    const flying = state.mode === 'bird';
    if (!flying) oceanBoatStep(hull, input, dt, ground); else oceanFlyStep(wing, input, dt, floorAt);

    // The boat rides the waves: its bow, stern and sides each feel the water.
    const c = Math.cos(hull.heading), s = Math.sin(hull.heading);
    const bow = waterAt(hull.x + s * 2.8, hull.z + c * 2.8).y, stern = waterAt(hull.x - s * 2.8, hull.z - c * 2.8).y;
    const left = waterAt(hull.x + c * 1.1, hull.z - s * 1.1).y, right = waterAt(hull.x - c * 1.1, hull.z + s * 1.1).y;
    const fast = oceanClamp(hull.speed / 26), ease = 1 - Math.exp(-dt * 7);
    rideY += ((bow + stern + left + right) / 4 - rideY) * (1 - Math.exp(-dt * 10));
    pitch += (-Math.atan2(bow - stern, 5.6) - fast * 0.09 - pitch) * ease;
    roll += (Math.atan2(left - right, 2.2) - roll) * ease;
    boat.position.set(hull.x, rideY - 0.12 + fast * 0.22, hull.z);
    boat.rotation.set(pitch, hull.heading, roll * 0.7 + hull.lean);
    if (!flying && (trail.length === 0 || Math.hypot(trail[0].x - hull.x, trail[0].z - hull.z) > 0.9)) trail.unshift({ x: hull.x - s * 2.6, z: hull.z - c * 2.6, age: 0, side: [c, -s], power: oceanClamp(Math.abs(hull.speed) / 15) });
    if (trail.length > wakeLength) trail.pop();
    for (const p of trail) p.age += dt;
    for (let i = 0; i < wakeLength; i += 1) {
      const p = trail[Math.min(i, trail.length - 1)];
      for (let j = 0; j < 3; j += 1) {
        const n = i * 3 + j;
        if (!p) { wakeAlpha[n] = 0; continue; }
        const wide = (1.05 + p.age * 1.7) * (j - 1), x = p.x + p.side[0] * wide, z = p.z + p.side[1] * wide;
        wakeAt.set([x, waterAt(x, z).y + 0.07 + (j === 1 ? 0.05 : 0), z], n * 3); wakeUv.set([j / 2, i / 8], n * 2);
        wakeAlpha[n] = i < trail.length - 1 ? p.power * oceanClamp(1 - p.age / 4.5) ** 1.3 * oceanStep(0, 0.12, p.age + 0.05) : 0;
      }
    }
    wakeShape.attributes.position.needsUpdate = wakeShape.attributes.uv.needsUpdate = wakeShape.attributes.fade.needsUpdate = true;
    if (!flying && hull.speed > 5) for (let i = 0; i < Math.ceil(fast * 6); i += 1) {
      const side = random() < 0.5 ? -1 : 1, along = 0.4 + random() * 1.8;
      spray.add(hull.x + s * along + c * side * 1.2, rideY + 0.25, hull.z + c * along - s * side * 1.2, c * side * (2 + random() * 3) + s * hull.speed * 0.45, 1.2 + random() * 3.2 * fast, -s * side * (2 + random() * 3) + c * hull.speed * 0.45, 0.45 + random() * 0.4);
      spray.add(hull.x - s * 3.6 + (random() - 0.5), rideY + 0.2, hull.z - c * 3.6 + (random() - 0.5), (random() - 0.5) * 2 - s * 3, 2 + random() * 4 * fast, (random() - 0.5) * 2 - c * 3, 0.5 + random() * 0.4);
    }
    spray.step(dt, 11); sparks.step(dt, 5);

    // Wing beats: strong when climbing, a long glide when diving.
    const work = oceanClamp(0.45 + wing.climb * 0.07 + (input.boost ? 0.4 : 0), 0.1, 1);
    phase += dt * (3.2 + work * 3.2);
    bird.userData.beat(phase, work);
    bird.position.set(wing.x, wing.y - Math.sin(phase) * 0.22 * work, wing.z);
    bird.rotation.set(-Math.atan2(wing.climb, wing.speed) * 0.8, wing.heading, wing.bank);

    // Where the traveller is, and what they pass through.
    const who = flying ? wing : hull;
    Object.assign(state, { x: who.x, y: flying ? wing.y : rideY + 1.4, z: who.z, heading: who.heading, speed: who.speed });
    const got = oceanCollect(course, state, 4.6);
    if (got) {
      state.got += got;
      for (let i = 0; i < 60; i += 1) { const a = random() * 6.283, b = random() * 2 - 1; sparks.add(state.x, state.y, state.z, Math.cos(a) * 8 + Math.sin(state.heading) * state.speed * 0.7, b * 8 + 3, Math.sin(a) * 8 + Math.cos(state.heading) * state.speed * 0.7, 0.5 + random() * 0.6); }
      chime?.ring(state.got); onRing?.(state.got, state.total);
      if (state.got >= state.total && !state.done) { state.done = true; say(`Voyage complete in ${state.time.toFixed(1)} s`, 600); onFinish?.(state.time); }
    }
    let nearest = null;
    for (const h of hoops) {
      const r = h.ring;
      if (r.taken) { if (h.hoop.visible) { h.gone += dt * 3; h.hoop.scale.setScalar(1 + h.gone); if (h.gone > 0.55) h.hoop.visible = false; } continue; }
      if (!nearest) nearest = r;
      h.turn.rotation.z += dt * 0.7;
      h.main.material = r === nearest ? nextGold : gold;
      h.hoop.position.y = r.y + (r.y < 6 ? waterAt(r.x, r.z).y * 0.5 : Math.sin(t * 1.4 + r.x) * 0.3);
    }

    // The camera sits behind and follows softly, looking where the traveller goes.
    lag += Math.atan2(Math.sin(who.heading - lag), Math.cos(who.heading - lag)) * (eyeSet ? 1 - Math.exp(-dt * 3.4) : 1);
    const hx = Math.sin(lag), hz = Math.cos(lag);
    if (flying) { goal.set(who.x - hx * 11.5, wing.y + 4.4 - wing.climb * 0.14, who.z - hz * 11.5); aim.set(who.x + hx * 12, wing.y + 0.6 + wing.climb * 0.3, who.z + hz * 12); }
    else { const back = 11.5 + fast * 3; goal.set(who.x - hx * back, rideY + 4.7, who.z - hz * back); aim.set(who.x + hx * 9, rideY + 2.1, who.z + hz * 9); }
    goal.y = Math.max(goal.y, ground(goal.x, goal.z) + 3, 1.6);
    if (!eyeSet) { camera.position.copy(goal); eye.copy(aim); eyeSet = true; } else { camera.position.lerp(goal, 1 - Math.exp(-dt * (flying ? 6 : 5))); eye.lerp(aim, 1 - Math.exp(-dt * 9)); }
    camera.lookAt(eye);
    camera.rotateZ(flying ? wing.bank * 0.22 : hull.lean * -0.12);
    const fov = 58 + oceanClamp((who.speed - 14) / 30) * 16;
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * (1 - Math.exp(-dt * 3)); camera.updateProjectionMatrix(); }

    if (hull.hit && !flying) sonic?.impact(4);
    sonic?.update({ rpm: flying ? 700 : 800 + Math.abs(hull.speed) * 140, throttle: flying ? 0 : Math.abs(input.forward), speed: who.speed * (flying ? 1.3 : 0.8), slide: flying ? 0 : Math.abs(hull.lean) * 1.5, rain: 0.06, fire: false });

    if (shown) {
      shown.set('got', String(state.got)); shown.set('all', `of ${state.total} rings`);
      shown.part('bar').style.width = `${(state.got / state.total) * 100}%`;
      shown.set('time', `${Math.floor(state.time / 60)}:${String(Math.floor(state.time % 60)).padStart(2, '0')}`);
      shown.set('mode', flying ? 'SKYWARD' : 'UNDER WAY');
      shown.set('speed', String(Math.round(Math.abs(who.speed) * 1.944)));
      shown.set('alt', flying ? `${Math.round(wing.y)} m above the sea` : '');
      shown.set('keys', keysFor());
      if (nearest) {
        const turn = Math.atan2(Math.sin(Math.atan2(nearest.x - who.x, nearest.z - who.z) - who.heading), Math.cos(Math.atan2(nearest.x - who.x, nearest.z - who.z) - who.heading));
        shown.part('arrow').style.transform = `rotate(${-turn}rad)`;
        const height = nearest.y - state.y;
        shown.set('far', `${Math.round(Math.hypot(nearest.x - who.x, nearest.z - who.z))} m${height > 7 ? ' \u00b7 above' : ''}`);
      } else shown.set('far', '');
      if (sayUntil && state.time > sayUntil && !state.done) { shown.part('say').style.opacity = '0'; sayUntil = 0; }
    }
    return state;
  }

  const clear = new THREE.Color();
  function reflect() {
    const forward = camera.getWorldDirection(goal);
    mirrorEye.position.set(camera.position.x, -camera.position.y, camera.position.z);
    mirrorEye.up.set(0, 1, 0).applyQuaternion(camera.quaternion); mirrorEye.up.y *= -1;
    mirrorEye.lookAt(mirrorEye.position.x + forward.x, mirrorEye.position.y - forward.y, mirrorEye.position.z + forward.z);
    mirrorEye.updateMatrixWorld(); mirrorEye.projectionMatrix.copy(camera.projectionMatrix); mirrorEye.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    sea.uniforms.oMirrorMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(mirrorEye.projectionMatrix).multiply(mirrorEye.matrixWorldInverse);
    const w = Math.max(64, Math.round(size.x * 0.36)), h = Math.max(36, Math.round(size.y * 0.36));
    if (mirror.width !== w || mirror.height !== h) mirror.setSize(w, h);
    const hide = [water, dome, wake, spray.mesh, sparks.mesh, ...small], seen = hide.map((o) => o.visible);
    hide.forEach((o) => { o.visible = false; });
    renderer.getClearColor(clear); const alpha = renderer.getClearAlpha();
    renderer.setClearColor(0x000000, 0);
    shared.oClip.value = -0.3;
    // The mirrored view keeps the shadow map it is given.
    renderer.setRenderTarget(mirror); renderer.clear(); renderer.render(scene, mirrorEye);
    shared.oClip.value = -1000;
    renderer.setRenderTarget(null); renderer.setClearColor(clear, alpha);
    hide.forEach((o, i) => { o.visible = seen[i]; });
  }

  function render() {
    if (gone) return;
    renderer.getDrawingBufferSize(size);
    if (size.y && Math.abs(camera.aspect - size.x / size.y) > 0.01) { camera.aspect = size.x / size.y; camera.updateProjectionMatrix(); }
    sea.uniforms.oCentre.value.set(Math.round(camera.position.x), Math.round(camera.position.z));
    const who = state.mode === 'bird' ? bird.position : boat.position;
    const fx = who.x + Math.sin(state.heading) * 35, fz = who.z + Math.cos(state.heading) * 35;
    light.target.position.set(fx, 0, fz); light.position.set(fx + sunWay.x * 230, sunWay.y * 230, fz + sunWay.z * 230);
    camera.updateMatrixWorld();
    pace();
    drawn += 1;
    // Shadows and the reflection take turns, each every other picture. The first picture makes the shadow map.
    renderer.shadowMap.autoUpdate = false;
    if (drawn % 2 === 1) renderer.shadowMap.needsUpdate = true;
    if (mirror && level === 0 && light.shadow.map && drawn % 2 === 0) reflect();
    view.render(scene, camera, shared.oTime.value);
  }

  update(0.016);
  Object.assign(api, {
    state, group: owned, islands, rings: course, boat, bird, sun: light, input: null,
    ready: Promise.resolve([]),
    height: ground,
    waveHeight: (x, z) => waterAt(x, z).y,
    update, render,
    dispose() {
      gone = true; page?.removeEventListener('keydown', down); page?.removeEventListener('keyup', up); page?.removeEventListener('blur', blur);
      shown?.root.remove(); sonic?.dispose(); chime?.dispose(); view.dispose();
      for (const craftwork of [boat, bird]) craftwork.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); [].concat(o.material).forEach((m) => { m.map?.dispose(); m.dispose(); }); } });
      for (const thing of trash) thing.dispose();
      light.shadow.map?.dispose(); scene.remove(owned);
      Object.assign(scene, { fog: was.fog, background: was.background, environment: was.environment, environmentIntensity: was.strength });
      renderer.toneMapping = was.tone; renderer.shadowMap.enabled = was.shadows; renderer.shadowMap.autoUpdate = was.auto; renderer.setPixelRatio(was.ratio);
    },
  });
  return api;
}

export { oceanWorld };
// For tests only: not part of what an app imports.
export { oceanWaves, oceanSurface, oceanIslands, oceanHeight, oceanBoatStep, oceanFlyStep, oceanCourse, oceanCollect };
