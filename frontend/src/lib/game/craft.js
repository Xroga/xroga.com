/*
 * Original hard-surface models from a description: bodies lofted through cross-sections, turned and swept forms,
 * bevelled blocks and plates, rocks; each with a finish; mirrored or repeated; joined into few meshes with soft
 * contact shading baked into the corners, and named pivots for the parts that move.
 *
 * const robot = craft(THREE, { parts: [
 *   { shape: 'loft', finish: 'paint', colour: '#c8552b', sections: [{ z: -1, w: 1, h: 0.6 }, { z: 1, w: 0.7, h: 0.4 }] },
 *   { shape: 'turn', finish: 'rubber', pivot: 'wheel', mirror: 'x', at: [0.6, 0.3, 0.8], turn: [0, 0, 1.5708],
 *     profile: [[0.16, -0.12], [0.3, -0.1], [0.3, 0.1], [0.16, 0.12]] },
 * ] });
 * robot.userData.pivots.wheel[0].rotation.x += 0.1;  robot.userData.report.problems  // [] when all is well
 */

import { matter } from './look.js';

/** A cross-section ring: w by h around height y; square 0 is an ellipse, 1 nearly a rectangle. */
function ringOutline({ w = 1, h = 1, y = 0, x = 0, square = 0.5 } = {}, points = 28) {
  const power = 2 / (2 + Math.max(0, Math.min(1, square)) * 8), out = [];
  for (let i = 0; i < points; i += 1) {
    const a = (i / points) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    out.push([x + Math.sign(c) * Math.abs(c) ** power * (w / 2), y + Math.sign(s) * Math.abs(s) ** power * (h / 2)]);
  }
  return out;
}

/** Every copy a part asks for, as { at, turn, flip }: mirrored across x or z, repeated in a row or round a ring. */
function placements({ at = [0, 0, 0], turn = [0, 0, 0], mirror, repeat } = {}) {
  let list = [{ at: [...at], turn: [...turn], flip: [1, 1, 1] }];
  const count = Math.max(1, Math.min(400, Math.floor(repeat?.count || 1)));
  if (count > 1) {
    list = list.flatMap((one) => Array.from({ length: count }, (_, i) => {
      if (repeat.ring) {
        const a = (i / count) * Math.PI * 2, r = repeat.ring, p = one.at, t = one.turn;
        if (repeat.axis === 'z') return { at: [p[0] + Math.cos(a) * r, p[1] + Math.sin(a) * r, p[2]], turn: [t[0], t[1], t[2] + a], flip: one.flip };
        if (repeat.axis === 'x') return { at: [p[0], p[1] + Math.cos(a) * r, p[2] + Math.sin(a) * r], turn: [t[0] + a, t[1], t[2]], flip: one.flip };
        return { at: [p[0] + Math.sin(a) * r, p[1], p[2] + Math.cos(a) * r], turn: [t[0], t[1] + a, t[2]], flip: one.flip };
      }
      const step = repeat.step || [0, 0, 0];
      return { at: one.at.map((v, k) => v + step[k] * i), turn: one.turn, flip: one.flip };
    }));
  }
  for (const axis of String(mirror || '')) {
    const k = 'xyz'.indexOf(axis);
    if (k < 0) continue;
    list = list.concat(list.map((one) => ({ at: one.at.map((v, i) => (i === k ? -v : v)), turn: one.turn.map((v, i) => (i === k ? v : -v)), flip: one.flip.map((v, i) => (i === k ? -v : v)) })));
  }
  return list;
}

/* Triangles from raw positions and an index. */
function meshOf(THREE, position, index) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setIndex(index);
  return g;
}

/* Rings of points joined into a skin, with the two ends closed. */
function skinned(THREE, rings, { capped = true, closed = false } = {}) {
  const n = rings[0].length, position = rings.flat(2), index = [];
  const spans = closed ? rings.length : rings.length - 1;
  for (let i = 0; i < spans; i += 1) for (let k = 0; k < n; k += 1) {
    const a = i * n + k, b = i * n + ((k + 1) % n), c = ((i + 1) % rings.length) * n + k, d = ((i + 1) % rings.length) * n + ((k + 1) % n);
    index.push(a, b, c, b, d, c);
  }
  if (capped && !closed) for (const [at, forward] of [[0, false], [rings.length - 1, true]]) {
    const middle = rings[at].reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n, s[2] + p[2] / n], [0, 0, 0]), m = position.length / 3;
    position.push(...middle);
    for (let k = 0; k < n; k += 1) { const a = at * n + k, b = at * n + ((k + 1) % n); index.push(...(forward ? [m, a, b] : [m, b, a])); }
  }
  return meshOf(THREE, position, index);
}

function swept(THREE, part) {
  const curve = new THREE.CatmullRomCurve3(part.path.map((p) => new THREE.Vector3(...p)), !!part.closed, 'catmullrom', part.tension ?? 0.4);
  const steps = Math.max(2, Math.min(600, Math.floor(part.steps || part.path.length * 10)));
  const outline = part.outline || ringOutline({ w: (part.radius || 0.05) * 2, h: (part.radius || 0.05) * 2, square: 0 }, part.sides || 12);
  const frames = curve.computeFrenetFrames(steps, !!part.closed), rings = [];
  for (let i = 0; i <= (part.closed ? steps - 1 : steps); i += 1) {
    const t = i / steps, p = curve.getPointAt(t), grow = part.taper === undefined ? 1 : 1 + (part.taper - 1) * t;
    // A frame that keeps upright, so flat rails and roads do not twist.
    let side = frames.normals[i], up = frames.binormals[i];
    if (part.upright) { const ahead = curve.getTangentAt(t); side = new THREE.Vector3(0, 1, 0).cross(ahead).normalize(); up = ahead.clone().cross(side).normalize(); }
    rings.push(outline.map(([x, y]) => [p.x + (side.x * x + up.x * y) * grow, p.y + (side.y * x + up.y * y) * grow, p.z + (side.z * x + up.z * y) * grow]));
  }
  return skinned(THREE, rings, { closed: !!part.closed });
}

function block(THREE, [w, h, d], bevel) {
  const g = new THREE.BoxGeometry(w, h, d, 4, 4, 4), p = g.attributes.position, half = [w / 2, h / 2, d / 2];
  const r = Math.max(0, Math.min(bevel, ...half) - 1e-4);
  for (let i = 0; i < p.count; i += 1) {
    const at = [p.getX(i), p.getY(i), p.getZ(i)].map((v, k) => (Math.abs(v) < 1e-6 ? 0 : Math.abs(Math.abs(v) - half[k]) < 1e-6 ? v : Math.sign(v) * (half[k] - r)));
    const inner = at.map((v, k) => Math.max(-(half[k] - r), Math.min(half[k] - r, v))), away = at.map((v, k) => v - inner[k]), long = Math.hypot(...away) || 1;
    p.setXYZ(i, ...inner.map((v, k) => v + (away[k] / long) * r));
  }
  return g;
}

function boulder(THREE, { radius = 0.5, rough = 0.35, seed = 1, squash = 0.75 }) {
  const g = new THREE.IcosahedronGeometry(radius, 4), p = g.attributes.position, v = new THREE.Vector3();
  const bump = (x, y, z, f) => Math.sin(x * f + seed) * Math.sin(y * f * 1.3 + seed * 2.1) * Math.sin(z * f * 0.9 + seed * 3.7);
  for (let i = 0; i < p.count; i += 1) {
    v.fromBufferAttribute(p, i);
    const n = v.clone().divideScalar(radius), k = 1 + rough * (bump(n.x, n.y, n.z, 2.3) + bump(n.x, n.y, n.z, 5.1) * 0.5 + bump(n.x, n.y, n.z, 11.7) * 0.22);
    p.setXYZ(i, v.x * k, v.y * k * squash, v.z * k);
  }
  return g;
}

/**
 * Soft volumes blendSkin into one skin: of is a list of balls { at, radius } and limbs { from, to, radius, end (radius
 * at the far end) }; smooth is how far apart two still flow into each other. For bodies, creatures, clouds of foliage.
 */
function blendSkin(THREE, { of, smooth = 0.15, detail = 56 }) {
  if (!of?.length) throw new Error('blend needs a list of balls and limbs in of');
  const bits = of.map((b) => { const a = b.from || b.at || [0, 0, 0], z = b.to || a, r = b.radius ?? 0.25; return { a, d: [z[0] - a[0], z[1] - a[1], z[2] - a[2]], r, r2: b.end ?? r }; });
  const k = Math.max(1e-4, smooth);
  const far = (x, y, z) => {
    let best = Infinity;
    for (const { a, d, r, r2 } of bits) {
      const px = x - a[0], py = y - a[1], pz = z - a[2], l = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
      const t = l ? Math.max(0, Math.min(1, (px * d[0] + py * d[1] + pz * d[2]) / l)) : 0;
      const here = Math.hypot(px - d[0] * t, py - d[1] * t, pz - d[2] * t) - (r + (r2 - r) * t);
      const h = Math.max(0, k - Math.abs(best - here)) / k;
      best = Math.min(best, here) - h * h * k * 0.25;
    }
    return best;
  };
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const { a, d, r, r2 } of bits) for (let i = 0; i < 3; i += 1) { const reach = Math.max(r, r2) + k; lo[i] = Math.min(lo[i], a[i] - reach, a[i] + d[i] - reach); hi[i] = Math.max(hi[i], a[i] + reach, a[i] + d[i] + reach); }
  const cell = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / Math.max(12, Math.min(128, detail));
  const n = lo.map((v, i) => Math.ceil((hi[i] - v) / cell) + 1);
  const at = (x, y, z) => (z * n[1] + y) * n[0] + x;
  const value = new Float32Array(n[0] * n[1] * n[2]);
  for (let z = 0; z < n[2]; z += 1) for (let y = 0; y < n[1]; y += 1) for (let x = 0; x < n[0]; x += 1) value[at(x, y, z)] = far(lo[0] + x * cell, lo[1] + y * cell, lo[2] + z * cell);
  // One point in each cell the surface passes through, at the middle of where it crosses the cell's edges.
  const made = new Int32Array(value.length).fill(-1), points = [], index = [];
  const edges = [];
  for (let a = 0; a < 8; a += 1) for (const bit of [1, 2, 4]) if (!(a & bit)) edges.push([a, a | bit]);
  for (let z = 0; z < n[2] - 1; z += 1) for (let y = 0; y < n[1] - 1; y += 1) for (let x = 0; x < n[0] - 1; x += 1) {
    const c = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => value[at(x + (i & 1), y + ((i >> 1) & 1), z + ((i >> 2) & 1))]);
    let sx = 0, sy = 0, sz = 0, hits = 0;
    for (const [a, b] of edges) {
      if ((c[a] < 0) === (c[b] < 0)) continue;
      const t = c[a] / (c[a] - c[b]), m = (i) => ((a >> i) & 1) + (((b >> i) & 1) - ((a >> i) & 1)) * t;
      sx += m(0); sy += m(1); sz += m(2); hits += 1;
    }
    if (!hits) continue;
    made[at(x, y, z)] = points.length / 3;
    points.push(lo[0] + (x + sx / hits) * cell, lo[1] + (y + sy / hits) * cell, lo[2] + (z + sz / hits) * cell);
  }
  // A square across every grid edge that the surface crosses, facing outward.
  for (let z = 0; z < n[2] - 1; z += 1) for (let y = 0; y < n[1] - 1; y += 1) for (let x = 0; x < n[0] - 1; x += 1) {
    const here = [x, y, z], v = value[at(x, y, z)];
    for (let axis = 0; axis < 3; axis += 1) {
      const u = (axis + 1) % 3, w = (axis + 2) % 3;
      if (!here[u] || !here[w]) continue;
      const next = here.slice(); next[axis] += 1;
      if ((v < 0) === (value[at(...next)] < 0)) continue;
      const corner = (du, dw) => { const q = here.slice(); q[u] -= du; q[w] -= dw; return made[at(...q)]; };
      const [a, b, c, d] = [corner(1, 1), corner(0, 1), corner(0, 0), corner(1, 0)];
      if (v < 0) index.push(a, b, c, a, c, d); else index.push(a, c, b, a, d, c);
    }
  }
  return meshOf(THREE, points, index);
}

function formed(THREE, part) {
  if (part.shape === 'blend') return blendSkin(THREE, part);
  if (part.shape === 'loft') {
    const sections = [...(part.sections || [])].sort((a, b) => a.z - b.z);
    if (sections.length < 2) throw new Error('loft needs two sections or more');
    const points = part.points || 28;
    return skinned(THREE, sections.map((s) => (s.outline || ringOutline({ square: part.square, ...s }, points)).map(([x, y]) => [x, y, s.z])));
  }
  if (part.shape === 'turn') {
    if (!(part.profile?.length > 1)) throw new Error('turn needs a profile of two points or more');
    return new THREE.LatheGeometry(part.profile.map(([r, y]) => new THREE.Vector2(r, y)), part.sides || 32);
  }
  if (part.shape === 'sweep') { if (!(part.path?.length > 1)) throw new Error('sweep needs a path of two points or more'); return swept(THREE, part); }
  if (part.shape === 'box') return block(THREE, part.size || [1, 1, 1], part.bevel ?? 0.04);
  if (part.shape === 'slab') {
    if (!(part.outline?.length > 2)) throw new Error('slab needs an outline of three points or more');
    const shape = new THREE.Shape(part.outline.map(([x, y]) => new THREE.Vector2(x, y)));
    for (const hole of part.holes || []) shape.holes.push(new THREE.Path(hole.map(([x, y]) => new THREE.Vector2(x, y))));
    const depth = part.depth || 0.2, bevel = Math.min(part.bevel ?? 0.03, depth / 2.2);
    return new THREE.ExtrudeGeometry(shape, { depth: depth - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 2 }).translate(0, 0, -(depth - bevel * 2) / 2);
  }
  if (part.shape === 'ball') return new THREE.SphereGeometry(part.radius || 0.5, 28, 20).scale(1, part.squash || 1, 1);
  if (part.shape === 'rock') return boulder(THREE, part);
  throw new Error(`no shape called ${part.shape}`);
}

/** Smooth where faces meet gently and sharp where they meet hard, as a modeller would shade it. */
function creased(THREE, geometry, degrees = 42) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry, p = g.attributes.position, limit = Math.cos((degrees * Math.PI) / 180);
  const faces = [], at = new Map(), key = (i) => `${Math.round(p.getX(i) * 2000)},${Math.round(p.getY(i) * 2000)},${Math.round(p.getZ(i) * 2000)}`;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let f = 0; f * 3 + 2 < p.count; f += 1) {
    a.fromBufferAttribute(p, f * 3); b.fromBufferAttribute(p, f * 3 + 1); c.fromBufferAttribute(p, f * 3 + 2);
    const face = b.clone().sub(a).cross(c.clone().sub(a));
    faces.push({ area: face.clone(), way: face.clone().normalize() });
    for (let k = 0; k < 3; k += 1) { const spot = key(f * 3 + k); if (!at.has(spot)) at.set(spot, []); at.get(spot).push(f); }
  }
  const normal = new Float32Array(p.count * 3), sum = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 1) {
    const own = faces[Math.floor(i / 3)];
    if (!own) continue;
    sum.set(0, 0, 0);
    for (const f of at.get(key(i))) if (faces[f].way.dot(own.way) >= limit) sum.add(faces[f].area);
    sum.normalize().toArray(normal, i * 3);
  }
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  return g;
}

/* Soft shading in the corners and under overhangs, worked out once and kept in the vertex colours. */
function occlude(THREE, meshes, { strength = 0.55, grid = 56 } = {}) {
  const box = new THREE.Box3();
  for (const mesh of meshes) { mesh.geometry.computeBoundingBox(); box.union(mesh.geometry.boundingBox); }
  if (box.isEmpty()) return;
  const size = box.getSize(new THREE.Vector3()), cell = Math.max(size.x, size.y, size.z) / grid || 1, filled = new Set();
  const spot = (x, y, z) => `${Math.floor((x - box.min.x) / cell)},${Math.floor((y - box.min.y) / cell)},${Math.floor((z - box.min.z) / cell)}`;
  for (const mesh of meshes) {
    if (mesh.material.transparent) continue;
    const p = mesh.geometry.attributes.position;
    for (let f = 0; f + 2 < p.count; f += 3) {
      const a = [p.getX(f), p.getY(f), p.getZ(f)], b = [p.getX(f + 1), p.getY(f + 1), p.getZ(f + 1)], c = [p.getX(f + 2), p.getY(f + 2), p.getZ(f + 2)];
      const long = Math.max(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]));
      const n = Math.min(24, Math.max(1, Math.ceil(long / cell)));
      for (let i = 0; i <= n; i += 1) for (let j = 0; j <= n - i; j += 1) filled.add(spot(...a.map((v, k) => v + ((b[k] - v) * i) / n + ((c[k] - v) * j) / n)));
    }
  }
  const rays = [];
  for (let i = 0; i < 16; i += 1) { const y = 1 - (i + 0.5) / 8, r = Math.sqrt(1 - y * y), a = i * 2.39996; rays.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
  const seen = new Map();
  for (const mesh of meshes) {
    const p = mesh.geometry.attributes.position, normal = mesh.geometry.attributes.normal, colour = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i += 1) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), nx = normal.getX(i), ny = normal.getY(i), nz = normal.getZ(i);
      const id = `${Math.round((x / cell) * 4)},${Math.round((y / cell) * 4)},${Math.round((z / cell) * 4)},${Math.round(nx * 2)},${Math.round(ny * 2)},${Math.round(nz * 2)}`;
      let lit = seen.get(id);
      if (lit === undefined) {
        let blocked = 0, sent = 0;
        for (const [rx, ry, rz] of rays) {
          if (rx * nx + ry * ny + rz * nz < 0.25) continue;
          sent += 1;
          for (let step = 2; step <= 8; step += 1) {
            if (filled.has(spot(x + nx * cell * 1.2 + rx * cell * step, y + ny * cell * 1.2 + ry * cell * step, z + nz * cell * 1.2 + rz * cell * step))) { blocked += 1 - (step - 2) / 8; break; }
          }
        }
        lit = 1 - strength * (sent ? blocked / sent : 0);
        seen.set(id, lit);
      }
      colour.fill(lit, i * 3, i * 3 + 3);
    }
    mesh.geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3));
    mesh.material.vertexColors = true;
  }
}

const CRAFT_FINISHES = {
  paint: { roughness: 0.28, metalness: 0.5, coat: 1, colour: '#b0362a' },
  metal: { roughness: 0.38, metalness: 0.95, colour: '#8d939b' },
  chrome: { roughness: 0.08, metalness: 1, colour: '#d7dbe0' },
  plastic: { roughness: 0.5, metalness: 0, colour: '#2b2e33' },
  rubber: { roughness: 0.92, metalness: 0, colour: '#141517' },
  glass: { roughness: 0.04, metalness: 0.6, colour: '#1c2b33', clear: 0.42 },
  glow: { roughness: 0.3, metalness: 0, colour: '#ffd27a', glow: 2.4 },
  skin: { roughness: 0.6, metalness: 0, colour: '#c08a68' },
  wood: { matter: 'wood', colour: '#ffffff' }, stone: { matter: 'concrete', colour: '#ffffff' }, brick: { matter: 'brick', colour: '#ffffff' },
  rust: { matter: 'rust', colour: '#ffffff' }, fabric: { matter: 'fabric', colour: '#ffffff' }, ground: { matter: 'ground', colour: '#ffffff' },
};

function finishOf(THREE, name, colour, seed) {
  const look = CRAFT_FINISHES[name] || CRAFT_FINISHES.plastic;
  if (look.matter && typeof document !== 'undefined') {
    const made = matter(THREE, look.matter, { tint: colour || look.colour, seed, size: 256 });
    return made.isMaterial ? made : new THREE.MeshStandardMaterial(made);
  }
  const basics = { color: colour || look.colour, roughness: look.roughness ?? 0.7, metalness: look.metalness ?? 0 };
  if (look.coat) return new THREE.MeshPhysicalMaterial({ ...basics, clearcoat: 1, clearcoatRoughness: 0.07 });
  if (look.clear) return new THREE.MeshPhysicalMaterial({ ...basics, transparent: true, opacity: look.clear, depthWrite: false });
  if (look.glow) return new THREE.MeshStandardMaterial({ ...basics, emissive: colour || look.colour, emissiveIntensity: look.glow });
  return new THREE.MeshStandardMaterial(basics);
}

function joinedGeometry(THREE, list) {
  const out = {}, names = ['position', 'normal', 'uv'];
  for (const name of names) {
    const size = name === 'uv' ? 2 : 3, total = list.reduce((s, g) => s + g.attributes.position.count, 0), all = new Float32Array(total * size);
    let at = 0;
    for (const g of list) { const from = g.attributes[name]; if (from) all.set(from.array.subarray(0, g.attributes.position.count * size), at); at += g.attributes.position.count * size; }
    out[name] = new THREE.BufferAttribute(all, size);
  }
  const g = new THREE.BufferGeometry();
  for (const name of names) g.setAttribute(name, out[name]);
  return g;
}

/* Texture coordinates laid on by the direction each face looks, a metre to a picture. */
function faceUV(THREE, g) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i += 1) {
    const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
    uv[i * 2] = ax >= ay && ax >= az ? p.getZ(i) : p.getX(i); uv[i * 2 + 1] = ay >= ax && ay >= az ? p.getZ(i) : p.getY(i);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

function craft(THREE, spec = {}, { seed = 1, shade = 0.55 } = {}) {
  const group = new THREE.Group(), problems = [], finishes = new Map(), buckets = new Map(), pivots = {};
  const euler = new THREE.Euler(), turned = new THREE.Quaternion(), where = new THREE.Vector3(), size = new THREE.Vector3(), matrix = new THREE.Matrix4();
  (spec.parts || []).forEach((part, index) => {
    const label = part.name || `part ${index + 1} (${part.shape})`;
    let base;
    try {
      base = formed(THREE, part);
      const p = base.attributes.position.array;
      if (!p.length || p.some((v) => !Number.isFinite(v))) throw new Error('its numbers are not all finite');
    } catch (error) { problems.push(`${label}: ${error.message}`); return; }
    if (part.finish && !CRAFT_FINISHES[part.finish]) problems.push(`${label}: no finish called ${part.finish}, drawn as plastic`);
    const key = `${part.finish || 'plastic'}|${part.colour || ''}`;
    if (!finishes.has(key)) finishes.set(key, finishOf(THREE, part.finish || 'plastic', part.colour, seed));
    for (const copy of placements(part)) {
      const scale = part.scale === undefined ? [1, 1, 1] : [].concat(part.scale).length === 3 ? part.scale : [part.scale, part.scale, part.scale];
      size.set(scale[0] * copy.flip[0], scale[1] * copy.flip[1], scale[2] * copy.flip[2]);
      turned.setFromEuler(euler.set(...copy.turn)); where.set(...copy.at);
      const g = base.index ? base.toNonIndexed() : base.clone();
      // A part that moves is built round its own middle and set in place by its pivot.
      let owner = null;
      if (part.pivot) {
        owner = new THREE.Group(); owner.position.copy(where); owner.name = part.pivot;
        (pivots[part.pivot] ||= []).push(owner); group.add(owner); where.set(0, 0, 0);
      }
      g.applyMatrix4(matrix.compose(where, turned, size));
      if (size.x * size.y * size.z < 0) {
        for (const attribute of Object.values(g.attributes)) {
          const a = attribute.array, w = attribute.itemSize;
          for (let t = 0; t + 3 * w <= a.length; t += 3 * w) for (let k = 0; k < w; k += 1) { const held = a[t + w + k]; a[t + w + k] = a[t + 2 * w + k]; a[t + 2 * w + k] = held; }
        }
      }
      const shaded = creased(THREE, g, part.crease);
      if (finishes.get(key).map || !shaded.attributes.uv) faceUV(THREE, shaded);
      const slot = owner ? `${key}|${owner.uuid}` : key;
      if (!buckets.has(slot)) buckets.set(slot, { key, owner, list: [] });
      buckets.get(slot).list.push(shaded);
    }
  });
  const meshes = [], still = [];
  for (const { key, owner, list } of buckets.values()) {
    const material = finishes.get(key).clone(), mesh = new THREE.Mesh(joinedGeometry(THREE, list), material);
    mesh.castShadow = !material.transparent; mesh.receiveShadow = true;
    (owner || group).add(mesh); meshes.push(mesh); if (!owner) still.push(mesh);
  }
  if (shade > 0) occlude(THREE, still, { strength: shade });
  if (!meshes.length) problems.push('nothing was built: give parts, each with a shape');
  const triangles = meshes.reduce((s, m) => s + m.geometry.attributes.position.count / 3, 0);
  group.userData = { pivots, report: { triangles, meshes: meshes.length, problems } };
  if (problems.length) console.warn(`craft: ${problems.join('; ')}`);
  return group;
}

export { craft };
// For tests only: not part of what an app imports.
export { creased, ringOutline, placements, blendSkin, CRAFT_FINISHES };
