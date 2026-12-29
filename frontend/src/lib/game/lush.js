/**
 * Dense living land, grown from numbers: branched trees with thousands of single leaves, bushes, ferns, rocks and a
 * meadow that follows the camera, all instanced, simplified with distance and moving in the wind. Xroga's own code.
 * The methods are the usual ones (recursive branching with a setting per level, leaf sprays lit as one soft crown,
 * distant trees as pictures of the near ones, noise for where things grow and for the shape of rock).
 */
import { dice } from './play.js';

// high: metres. girth: trunk radius. tiers: what each level of branching does. crown: where the leaves' light centre is.
const VEG_KINDS = {
  oak: { high: 9, girth: 0.34, bark: [88, 72, 56], leaf: [[58, 98, 34], [86, 126, 44], [112, 142, 52]], shape: 'broad', trunk: 0.46, tiers: [{ many: 6, from: 0.5, long: 0.55, lean: 1.05, lift: 0.28 }, { many: 4, from: 0.3, long: 0.55, lean: 0.9, lift: 0.14 }], sprays: 9, spray: 1.15 },
  birch: { high: 10, girth: 0.19, bark: [212, 208, 196], leaf: [[104, 138, 46], [134, 160, 54], [166, 172, 62]], shape: 'broad', trunk: 0.82, tiers: [{ many: 9, from: 0.34, long: 0.3, lean: 0.72, lift: 0.24 }, { many: 3, from: 0.3, long: 0.6, lean: 0.8, lift: -0.1 }], sprays: 8, spray: 0.86 },
  maple: { high: 8, girth: 0.27, bark: [92, 76, 66], leaf: [[150, 52, 26], [196, 98, 30], [214, 150, 42]], shape: 'broad', trunk: 0.5, tiers: [{ many: 6, from: 0.46, long: 0.5, lean: 0.95, lift: 0.3 }, { many: 4, from: 0.3, long: 0.55, lean: 0.85, lift: 0.1 }], sprays: 9, spray: 1.05 },
  pine: { high: 12, girth: 0.3, bark: [84, 62, 46], leaf: [[34, 68, 42], [48, 86, 50], [64, 100, 56]], shape: 'conifer', trunk: 1, tiers: [{ many: 34, from: 0.2, long: 0.3, lean: 1.45, lift: -0.06 }], sprays: 11, spray: 1.25 },
};

const vegAdd = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const vegUnit = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const vegCross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vegLerp = (a, b, t) => a + (b - a) * t;
const vegSmooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Smooth noise between 0 and 1 over the ground or in space, the same for the same seed. */
function vegNoise(x, y, z = 0, seed = 1) {
  const at = (i, j, k) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1440662683) ^ Math.imul(seed, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = x - i, g = y - j, h = z - k, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g), w = h * h * (3 - 2 * h);
  const face = (d) => vegLerp(vegLerp(at(i, j, k + d), at(i + 1, j, k + d), u), vegLerp(at(i, j + 1, k + d), at(i + 1, j + 1, k + d), u), v);
  return vegLerp(face(0), face(1), w);
}

/** The bones of one tree in plain numbers: { limbs: [{ points, radii, flex, tier }], sprays: [{ at, way, size, flex }], high, crown }. */
function vegSkeleton(kind = 'oak', seed = 1) {
  const tree = VEG_KINDS[kind] || VEG_KINDS.oak, r = dice(seed * 977 + 13), H = tree.high * r.between(0.9, 1.1), limbs = [], sprays = [];
  const grow = (from, way, long, girth, tier, flex) => {
    const rings = tier === 0 ? 8 : tier === 1 ? 5 : 3, points = [from], radii = [girth], flexes = [flex];
    let at = from, to = vegUnit(way);
    const lift = tier === 0 ? 0.02 : tree.tiers[tier - 1].lift;
    for (let i = 1; i <= rings; i += 1) {
      const t = i / rings, wander = tier === 0 ? 0.06 : 0.2;
      to = vegUnit([to[0] + r.between(-wander, wander), to[1] + lift * 0.7 + r.between(-wander, wander) * 0.6, to[2] + r.between(-wander, wander)]);
      at = vegAdd(at, to, long / rings);
      points.push(at); radii.push(girth * (1 - t * (tier === 0 && tree.shape === 'broad' ? 0.55 : 0.86))); flexes.push(Math.min(1, flex + (t * t * long) / (H * 1.4)));
    }
    limbs.push({ points, radii, flex: flexes, tier });
    const along = (t) => { const k = Math.min(rings - 1, Math.floor(t * rings)), f = t * rings - k; return { at: vegAdd(points[k], vegAdd(points[k + 1], points[k], -1), f), way: vegUnit(vegAdd(points[k + 1], points[k], -1)), girth: vegLerp(radii[k], radii[k + 1], f), flex: flexes[k] }; };
    const next = tree.tiers[tier];
    if (next) {
      const turn = r.between(0, 6.28);
      for (let n = 0; n < next.many; n += 1) {
        const t = vegLerp(next.from, 0.98, (n + r.between(0.1, 0.9)) / next.many), here = along(t), round = turn + n * 2.39996;
        const side = vegUnit(vegCross(here.way, Math.abs(here.way[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0])), other = vegCross(here.way, side);
        const out = vegAdd(vegAdd([0, 0, 0], side, Math.cos(round)), other, Math.sin(round)), lean = next.lean * r.between(0.85, 1.15);
        const dir = vegAdd(vegAdd([0, 0, 0], here.way, Math.cos(lean)), out, Math.sin(lean));
        // A conifer narrows to its tip; a broad tree is fullest in the middle of its trunk's upper part.
        const fit = tree.shape === 'conifer' ? 1.08 - t : 0.65 + 0.35 * Math.sin(Math.PI * Math.min(1, t));
        grow(here.at, dir, H * next.long * fit * r.between(0.8, 1.15) * (tier === 0 ? 1 : long / (H * tree.tiers[0].long)), here.girth * 0.62, tier + 1, here.flex);
      }
    }
    if (tier === tree.tiers.length || (tier === 0 && tree.shape === 'conifer')) {
      const many = tier === 0 ? 7 : tree.sprays;
      for (let n = 0; n < many; n += 1) {
        const t = tier === 0 ? r.between(0.84, 1) : vegLerp(0.16, 1, (n + 0.6) / many), here = along(Math.min(1, t));
        const way = vegUnit(vegAdd(here.way, [r.between(-0.8, 0.8), r.between(-0.35, 0.5) - (tree.shape === 'conifer' ? 0.25 : 0), r.between(-0.8, 0.8)]));
        sprays.push({ at: here.at, way, size: tree.spray * r.between(0.75, 1.25) * (tier === 0 ? 0.8 : 1), flex: flexes[flexes.length - 1] });
      }
    }
  };
  grow([0, 0, 0], [r.between(-0.03, 0.03), 1, r.between(-0.03, 0.03)], H * tree.trunk, tree.girth * (H / tree.high), 0, 0);
  let top = 0; for (const s of sprays) top = Math.max(top, s.at[1] + s.size * 0.5);
  return { limbs, sprays, high: Math.max(top, H * tree.trunk), crown: [0, H * (tree.shape === 'conifer' ? 0.45 : 0.66), 0], kind };
}

/** Where things grow: places kept apart, thick in some parts and bare in others, never inside what is to stay clear. */
function vegScatter(many, size, seed = 1, { apart = 3, clear = [], keep, patch = 0.35, scale = 0.035 } = {}) {
  const r = dice(seed), places = [], cell = Math.max(apart, 0.01), grid = new Map(), half = size / 2;
  for (let tries = 0; places.length < many && tries < many * 14; tries += 1) {
    const x = r.between(-half, half), z = r.between(-half, half);
    if (vegNoise(x * scale, z * scale, 0, seed) < patch * r.between(0.6, 1.4)) continue;
    if (clear.some((c) => Math.hypot(x - c.x, z - c.z) < c.r) || (keep && !keep(x, z))) continue;
    const i = Math.floor(x / cell), j = Math.floor(z / cell);
    let close = false;
    for (let a = -1; a <= 1 && !close; a += 1) for (let b = -1; b <= 1 && !close; b += 1) close = (grid.get(`${i + a},${j + b}`) || []).some((p) => Math.hypot(p.x - x, p.z - z) < apart);
    if (close) continue;
    const place = { x, z, turn: r.between(0, 6.2832), size: r.between(0.75, 1.3), tint: r.next(), pick: r.whole(0, 999) };
    places.push(place);
    if (!grid.has(`${i},${j}`)) grid.set(`${i},${j}`, []);
    grid.get(`${i},${j}`).push(place);
  }
  return places;
}

/** Which level of detail a distance calls for: 0 near, 1 middle, 2 far picture. */
function vegDetail(distance, near = 24, far = 55) { return distance < near ? 0 : distance < far ? 1 : 2; }

/* Smaller copies of a cut-out picture that keep as much of it showing as the full one, so far leaves do not thin away. */
function vegMips(data, size) {
  const cover = (d, gain) => { let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] * gain > 110) n += 1; return n / (d.length / 4); };
  const want = cover(data, 1), mips = [{ data, width: size, height: size }];
  let from = data;
  for (let s = size / 2; s >= 1; s /= 2) {
    const to = new Uint8Array(s * s * 4);
    for (let y = 0; y < s; y += 1) for (let x = 0; x < s; x += 1) for (let c = 0; c < 4; c += 1) {
      const a = (y * 2 * s * 2 + x * 2) * 4 + c, b = a + s * 8;
      to[(y * s + x) * 4 + c] = (from[a] + from[a + 4] + from[b] + from[b + 4]) >> 2;
    }
    from = to;
    let low = 0.5, high = 4;
    for (let k = 0; k < 8; k += 1) { const mid = (low + high) / 2; if (cover(to, mid) > want) high = mid; else low = mid; }
    const out = to.slice(); for (let i = 3; i < out.length; i += 4) out[i] = Math.min(255, out[i] * low);
    mips.push({ data: out, width: s, height: s });
  }
  return mips;
}

/* A picture painted once with canvas; what is left clear takes the average colour, so edges do not turn dark. */
function vegPaint(THREE, size, paint, cut = true) {
  const canvas = Object.assign(globalThis.document.createElement('canvas'), { width: size, height: size }), g = canvas.getContext('2d', { willReadFrequently: true });
  paint(g, size);
  const data = new Uint8Array(g.getImageData(0, 0, size, size).data);
  if (cut) {
    const sum = [0, 0, 0]; let n = 0;
    for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 200) { sum[0] += data[i]; sum[1] += data[i + 1]; sum[2] += data[i + 2]; n += 1; }
    for (let i = 0; i < data.length; i += 4) if (data[i + 3] < 200) for (let c = 0; c < 3; c += 1) data[i + c] = sum[c] / (n || 1);
  }
  const map = new THREE.DataTexture(data, size, size);
  if (cut) { map.mipmaps = vegMips(data, size); map.generateMipmaps = false; } else { map.generateMipmaps = true; map.wrapS = map.wrapT = THREE.RepeatWrapping; }
  map.colorSpace = THREE.SRGBColorSpace; map.minFilter = THREE.LinearMipmapLinearFilter; map.magFilter = THREE.LinearFilter; map.anisotropy = 8; map.needsUpdate = true;
  return map;
}

function vegLeafPicture(THREE, kind, seed) {
  const tree = VEG_KINDS[kind], r = dice(seed + 31), tone = (base, more) => `rgb(${base.map((v) => Math.round(Math.min(255, v * more))).join(',')})`;
  return vegPaint(THREE, 512, (g) => {
    // The twig starts at the middle of the first row and runs to the far end.
    g.strokeStyle = tone(tree.bark, 0.8); g.lineCap = 'round';
    const stem = (x, y, to, v, wide) => { g.lineWidth = wide; g.beginPath(); g.moveTo(x, y); g.lineTo(to, v); g.stroke(); };
    stem(256, 4, 256, 430, 9);
    if (tree.shape === 'conifer') {
      for (let k = 0; k < 9; k += 1) {
        const y = 40 + k * 46, side = k % 2 ? 1 : -1, x = 256 + side * (190 - k * 13), v = y + 70;
        stem(256, y, x, v, 5);
        for (let n = 0; n < 90; n += 1) {
          const t = r.next(), px = vegLerp(256, x, t), py = vegLerp(y, v, t);
          g.strokeStyle = tone(tree.leaf[r.whole(0, 2)], r.between(0.75, 1.3)); g.lineWidth = r.between(2.5, 4.5); g.beginPath(); g.moveTo(px, py); g.lineTo(px + side * r.between(-8, 28), py + (r.next() < 0.5 ? -1 : 1) * r.between(14, 38)); g.stroke();
        }
        g.strokeStyle = tone(tree.bark, 0.8);
      }
      return;
    }
    for (let k = 0; k < 92; k += 1) {
      const t = r.next(), y = 30 + t * 430, side = k % 2 ? 1 : -1, x = 256 + side * r.between(6, 205) * (0.45 + 0.55 * Math.sin(Math.PI * Math.min(1, t * 0.9 + 0.08)));
      g.strokeStyle = tone(tree.bark, 0.9); stem(256, y - 24, x, y, 1.6);
      const long = r.between(26, 40), wide = long * (kind === 'maple' ? 0.78 : 0.55), angle = Math.atan2(26, x - 256) + r.between(-0.7, 0.7), base = tree.leaf[r.whole(0, 2)], light = r.between(0.7, 1.28);
      g.save(); g.translate(x, y); g.rotate(angle);
      const shade = g.createLinearGradient(0, -wide, 0, wide); shade.addColorStop(0, tone(base, light * 1.18)); shade.addColorStop(0.5, tone(base, light)); shade.addColorStop(1, tone(base, light * 0.72));
      g.fillStyle = shade; g.beginPath(); g.moveTo(-long, 0);
      if (kind === 'maple') { for (let p = 0; p <= 12; p += 1) { const a = Math.PI - (p / 12) * Math.PI * 2, out = p % 2 ? 0.55 : 1; g.lineTo(Math.cos(a) * long * out, Math.sin(a) * wide * out); } } else { g.quadraticCurveTo(-long * 0.3, -wide, long, 0); g.quadraticCurveTo(-long * 0.3, wide, -long, 0); }
      g.fill();
      g.strokeStyle = tone(base, light * 1.45); g.lineWidth = 1.4; g.beginPath(); g.moveTo(-long * 0.9, 0); g.lineTo(long * 0.8, 0); g.stroke();
      for (let v = -0.5; v < 0.6; v += 0.3) { g.lineWidth = 0.7; g.beginPath(); g.moveTo(long * v, 0); g.lineTo(long * (v + 0.25), -wide * 0.42); g.moveTo(long * v, 0); g.lineTo(long * (v + 0.25), wide * 0.42); g.stroke(); }
      g.restore();
    }
  });
}

function vegBarkPicture(THREE, kind, seed) {
  const tree = VEG_KINDS[kind], pale = kind === 'birch';
  return vegPaint(THREE, 256, (g) => {
    const image = g.createImageData(256, 256);
    for (let y = 0; y < 256; y += 1) for (let x = 0; x < 256; x += 1) {
      const wrap = (x / 256) * Math.PI * 2, furrow = vegNoise(Math.cos(wrap) * 7 + 9, Math.sin(wrap) * 7 + 9, y / 34, seed), fine = vegNoise(x / 4, y / 4, 0, seed + 3);
      let light = pale ? 0.92 + fine * 0.16 : 0.72 + vegSmooth(0.3, 0.68, furrow) * 0.42 + fine * 0.22;
      if (pale && vegNoise(x / 22, y / 5, 0, seed + 7) > 0.72) light *= 0.28;
      const moss = pale ? 0 : vegSmooth(0.55, 0.95, vegNoise(x / 26, y / 40, 0, seed + 9) * 0.7 + vegNoise(x / 5, y / 5, 0, seed + 11) * 0.3) * 0.5;
      image.data.set([vegLerp(tree.bark[0] * light, 70, moss), vegLerp(tree.bark[1] * light, 92, moss), vegLerp(tree.bark[2] * light, 36, moss), 255], (y * 256 + x) * 4);
    }
    g.putImageData(image, 0, 0);
  }, false);
}

function vegMesh(THREE, data) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(data.position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(data.normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(data.uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(data.color, 3));
  g.setAttribute('bend', new THREE.Float32BufferAttribute(data.bend, 2));
  g.setIndex(data.index); g.computeBoundingSphere();
  return g;
}
const vegEmpty = () => ({ position: [], normal: [], uv: [], color: [], bend: [], index: [] });
const vegPoint = (d, p, n, u, v, shade, flex, flutter) => { d.position.push(p[0], p[1], p[2]); d.normal.push(n[0], n[1], n[2]); d.uv.push(u, v); d.color.push(shade, shade, shade); d.bend.push(flex, flutter); };

/* Trunk and limbs as tapered tubes, each ring carried on from the one before so it never twists into itself. */
function vegWood(THREE, bones, sidesOf) {
  const d = vegEmpty();
  for (const limb of bones.limbs) {
    const sides = sidesOf(limb.tier); if (!sides) continue;
    const start = d.position.length / 3;
    let side = null, long = 0;
    limb.points.forEach((p, i) => {
      const next = limb.points[Math.min(limb.points.length - 1, i + 1)], last = limb.points[Math.max(0, i - 1)], way = vegUnit(vegAdd(next, last, -1));
      side = vegUnit(side ? vegAdd(side, way, -(side[0] * way[0] + side[1] * way[1] + side[2] * way[2])) : vegCross(way, Math.abs(way[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
      const other = vegCross(way, side);
      if (i) long += Math.hypot(p[0] - last[0], p[1] - last[1], p[2] - last[2]);
      for (let k = 0; k <= sides; k += 1) {
        const a = (k / sides) * Math.PI * 2, out = vegAdd(vegAdd([0, 0, 0], side, Math.cos(a)), other, Math.sin(a));
        // The foot of a trunk flares into roots.
        const flare = limb.tier === 0 && i === 0 ? 1.5 + 0.35 * Math.sin(a * 5) : 1;
        vegPoint(d, vegAdd(p, out, limb.radii[i] * flare), out, k / sides, long * 0.45, limb.tier === 0 ? vegSmooth(-0.4, 1.4, p[1]) * 0.45 + 0.55 : 0.8, limb.flex[i], 0);
      }
    });
    for (let i = 0; i < limb.points.length - 1; i += 1) for (let k = 0; k < sides; k += 1) {
      const a = start + i * (sides + 1) + k, b = a + sides + 1;
      d.index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  return vegMesh(THREE, d);
}

/* Sprays of leaves. Their normals point out from the crown's middle, so the whole crown is lit as one soft volume. */
function vegCards(THREE, sprays, crown, reach, every = 1, grow = 1, seed = 1) {
  const d = vegEmpty(), r = dice(seed + 5);
  sprays.forEach((s, n) => {
    if (n % every) return;
    const size = s.size * grow, side = vegUnit(vegCross(s.way, Math.abs(s.way[1]) < 0.9 ? [r.between(-0.4, 0.4), 1, r.between(-0.4, 0.4)] : [1, 0, 0]));
    const flat = vegCross(side, s.way), away = vegAdd(s.at, crown, -1), out = vegUnit([away[0], away[1] + reach * 0.25, away[2]]);
    const depth = Math.min(1, Math.hypot(away[0], away[1] * 0.85, away[2]) / reach), shade = 0.42 + 0.58 * vegSmooth(0.25, 0.95, depth) * (0.8 + 0.2 * vegSmooth(-0.6, 0.6, out[1]));
    const start = d.position.length / 3, phase = r.next();
    // Folded once down the middle, so it has some body from every side.
    for (let j = 0; j < 2; j += 1) for (let i = 0; i < 3; i += 1) {
      const u = i / 2, v = j, p = vegAdd(vegAdd(vegAdd(s.at, s.way, v * size - size * 0.08), side, (u - 0.5) * size), flat, (i === 1 ? 0.16 : 0) * size);
      vegPoint(d, p, vegUnit(vegAdd(out, flat, (u - 0.5) * 0.5)), u, v, shade, s.flex, (v * 0.8 + 0.2) * (0.5 + phase * 0.5));
    }
    for (let i = 0; i < 2; i += 1) { const a = start + i; d.index.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
  });
  return vegMesh(THREE, d);
}

const VEG_SWAY = `
  vec3 vegWorld = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float vegPhase = vegWorld.x * 0.17 + vegWorld.z * 0.13;
  float vegGust = 0.55 + 0.45 * sin(vegTime * 0.37 - vegWorld.x * 0.05 - vegWorld.z * 0.03);
  float vegPush = (sin(vegTime * 1.25 + vegPhase) * 0.6 + sin(vegTime * 2.7 + vegPhase * 1.9) * 0.22 + 0.55) * vegGust * vegWind.z;
  vec3 vegShove = vec3(vegWind.x, -0.12, vegWind.y) * vegPush * bend.x * 0.42;
  vegShove += normal * sin(vegTime * 7.0 + vegPhase * 9.0 + position.x * 3.1 + position.z * 2.7) * bend.y * 0.035 * vegWind.z;
  transformed += transpose(mat3(instanceMatrix)) * vegShove / max(dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz), 0.001);
`;

/* Wind for anything instanced, and for leaves the sun coming through them from behind. */
function vegAlive(material, air, leaf) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, air);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 bend;\nuniform float vegTime;\nuniform vec3 vegWind;').replace('#include <begin_vertex>', `#include <begin_vertex>\n${VEG_SWAY}`);
    if (!leaf) return;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 vegSunWay;\nuniform vec3 vegSunColour;')
      // Both faces of a spray are lit by the crown's own normal.
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nnormal *= faceDirection;\nnonPerturbedNormal = normal;\n#endif')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat vegThrough = pow(max(dot(normalize(-vViewPosition), normalize((viewMatrix * vec4(vegSunWay, 0.0)).xyz)), 0.0), 3.0);\ntotalEmissiveRadiance += diffuseColor.rgb * vegSunColour * (0.07 + vegThrough * 0.75) * vec3(1.0, 1.15, 0.55);');
  };
  material.customProgramCacheKey = () => (leaf ? 'veg-leaf' : 'veg-wood');
  return material;
}

/* A picture of a finished tree from the side, for the trees too far off to need their shape. */
function vegPortrait(THREE, renderer, wood, leaves, barkMap, leafMap, high) {
  const half = Math.max(...[wood, leaves].map((g) => { g.computeBoundingBox(); const b = g.boundingBox; return Math.max(-b.min.x, b.max.x, -b.min.z, b.max.z); }));
  const target = new THREE.WebGLRenderTarget(256, 384, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: THREE.SRGBColorSpace, samples: 4 });
  const stage = new THREE.Scene(), eye = new THREE.OrthographicCamera(-half, half, high, 0, 0.1, half * 4 + 1);
  eye.position.set(0, 0, half * 2);
  const skins = [new THREE.MeshBasicMaterial({ map: barkMap, vertexColors: true }), new THREE.MeshBasicMaterial({ map: leafMap, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide })];
  stage.add(new THREE.Mesh(wood, skins[0]), new THREE.Mesh(leaves, skins[1]));
  const was = renderer.getRenderTarget(), colour = renderer.getClearColor(new THREE.Color()), alpha = renderer.getClearAlpha();
  renderer.setRenderTarget(target); renderer.setClearColor(new THREE.Color(leafMap.image.data[0] / 255, leafMap.image.data[1] / 255, leafMap.image.data[2] / 255).convertSRGBToLinear(), 0); renderer.clear(); renderer.render(stage, eye);
  renderer.setRenderTarget(was); renderer.setClearColor(colour, alpha);
  for (const s of skins) s.dispose();
  return { target, half };
}

function vegCrossed(THREE, half, high) {
  const d = vegEmpty();
  [0, Math.PI / 2].forEach((a) => {
    const start = d.position.length / 3, x = Math.cos(a) * half, z = Math.sin(a) * half;
    for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) vegPoint(d, [(u * 2 - 1) * x, v * high, (u * 2 - 1) * z], vegUnit([(u - 0.5) * x * 0.6, 1, (u - 0.5) * z * 0.6]), u, v, 1, v * v * 0.7, 0);
    d.index.push(start, start + 1, start + 2, start + 1, start + 3, start + 2);
  });
  return vegMesh(THREE, d);
}

/* A boulder: a ball pushed about by noise, flattened beneath, mossy where it faces the sky. */
function vegBoulder(THREE, seed) {
  const g = new THREE.IcosahedronGeometry(1, 4), p = g.attributes.position, colour = [];
  for (let i = 0; i < p.count; i += 1) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const lump = 0.62 + vegNoise(x * 1.4 + 5, y * 1.4 + 5, z * 1.4 + 5, seed) * 0.7 + Math.abs(vegNoise(x * 3.6, y * 3.6, z * 3.6, seed + 1) - 0.5) * 0.34 + vegNoise(x * 11, y * 11, z * 11, seed + 2) * 0.07;
    p.setXYZ(i, x * lump, Math.max(-0.25, y * lump * 0.68), z * lump);
  }
  g.computeVertexNormals();
  const n = g.attributes.normal;
  for (let i = 0; i < p.count; i += 1) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), grain = 0.7 + vegNoise(x * 9, y * 9, z * 9, seed + 4) * 0.6;
    const moss = vegSmooth(0.45, 0.85, n.getY(i) + (vegNoise(x * 4, y * 4, z * 4, seed + 6) - 0.5) * 0.9), dark = 0.45 + 0.55 * vegSmooth(-0.25, 0.25, y);
    colour.push(vegLerp(0.2 * grain, 0.06, moss) * dark, vegLerp(0.19 * grain, 0.11, moss) * dark, vegLerp(0.17 * grain, 0.025, moss) * dark);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  return g;
}

/* One tuft of grass: thin curved blades with pointed tips. */
function vegTuft(THREE, seed, blades, high) {
  const r = dice(seed + 8), position = [], normal = [], colour = [], index = [];
  for (let b = 0; b < blades; b += 1) {
    const a = r.between(0, 6.28), d = Math.sqrt(r.next()) * 0.26, x = Math.cos(a) * d, z = Math.sin(a) * d, face = r.between(0, 6.28), sx = Math.cos(face), sz = Math.sin(face);
    const long = high * r.between(0.55, 1.35), lean = r.between(0.15, 0.6), wide = r.between(0.009, 0.017), start = position.length / 3;
    for (let i = 0; i <= 3; i += 1) {
      const t = i / 3, w = wide * (1 - t * t), bx = x + Math.cos(a) * lean * t * t * long, bz = z + Math.sin(a) * lean * t * t * long, by = long * t * (1 - lean * t * 0.35), shade = 0.35 + 0.65 * t;
      for (const s of i === 3 ? [0] : [-1, 1]) { position.push(bx + sx * w * s, by, bz + sz * w * s); normal.push(-sz * 0.35, 1, sx * 0.35); colour.push(shade, shade, shade); }
    }
    for (let i = 0; i < 2; i += 1) { const k = start + i * 2; index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    index.push(start + 4, start + 5, start + 6);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3)); g.setIndex(index);
  return g;
}

/* The meadow: a square of tufts that wraps round the camera, standing on a picture of the ground's height. */
function vegMeadow(THREE, air, { height, size, reach, spacing, high, seed, open, colour }) {
  const N = 256, data = new Uint16Array(N * N * 4), half = size / 2;
  for (let j = 0; j < N; j += 1) for (let i = 0; i < N; i += 1) {
    const x = (i / (N - 1)) * size - half, z = (j / (N - 1)) * size - half, k = (j * N + i) * 4;
    data[k] = THREE.DataUtils.toHalfFloat(height(x, z));
    data[k + 1] = THREE.DataUtils.toHalfFloat(open(x, z));
    data[k + 3] = THREE.DataUtils.toHalfFloat(1);
  }
  const land = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.HalfFloatType);
  land.minFilter = land.magFilter = THREE.LinearFilter; land.needsUpdate = true;
  const r = dice(seed + 2), across = Math.floor((reach * 2) / spacing), spots = new Float32Array(across * across * 4);
  for (let j = 0; j < across; j += 1) for (let i = 0; i < across; i += 1) spots.set([(i + r.next()) * spacing, (j + r.next()) * spacing, r.between(0, 6.28), r.between(0.65, 1.35)], (j * across + i) * 4);
  const geometry = vegTuft(THREE, seed, 9, high);
  geometry.setAttribute('spot', new THREE.InstancedBufferAttribute(spots, 4)); geometry.instanceCount = across * across;
  const material = new THREE.MeshStandardMaterial({ color: colour, vertexColors: true, roughness: 0.82, side: THREE.DoubleSide });
  const own = { vegLand: { value: land }, vegSize: { value: size }, vegReach: { value: (across * spacing) / 2 }, vegEye: { value: new THREE.Vector3() } };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, air, own);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec4 spot;
uniform float vegTime, vegSize, vegReach;
uniform vec3 vegWind, vegEye;
uniform sampler2D vegLand;
varying float vegHue;
float vegRandom(vec2 p) { return fract(sin(dot(floor(p), vec2(12.99, 78.23))) * 43758.55); }
float vegSoft(vec2 p) { vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(vegRandom(p), vegRandom(p + vec2(1, 0)), f.x), mix(vegRandom(p + vec2(0, 1)), vegRandom(p + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <beginnormal_vertex>', `float vegC = cos(spot.z), vegS = sin(spot.z);
vec2 vegAt = mod(spot.xy - vegEye.xz + vegReach, vegReach * 2.0) - vegReach + vegEye.xz;
vec4 vegGround = texture2D(vegLand, vegAt / vegSize * (255.0 / 256.0) + 0.5);
vec3 objectNormal = normalize(vec3(vegC * normal.x - vegS * normal.z, 1.3, vegS * normal.x + vegC * normal.z));`)
      .replace('#include <begin_vertex>', `float vegFar = length(vegAt - vegEye.xz) / vegReach;
float vegInside = step(max(abs(vegAt.x), abs(vegAt.y)), vegSize * 0.5);
float vegTall = spot.w * (0.45 + 0.9 * vegSoft(vegAt * 0.22)) * smoothstep(0.02, 0.5, vegGround.g) * (1.0 - smoothstep(0.6, 1.0, vegFar)) * vegInside;
vec3 transformed = vec3(vegC * position.x - vegS * position.z, position.y, vegS * position.x + vegC * position.z) * vec3(min(vegTall * 2.0, 1.0), vegTall, min(vegTall * 2.0, 1.0));
float vegWave = sin(vegTime * 1.7 - vegAt.x * 0.35 - vegAt.y * 0.22) * 0.5 + 0.5;
float vegLay = (0.12 + vegWave * vegSoft(vegAt * 0.09 + vegTime * 0.35) * 0.55 + sin(vegTime * 4.0 + spot.z * 7.0) * 0.05) * vegWind.z;
transformed.xz += vegWind.xy * vegLay * position.y * position.y * 2.2;
transformed += vec3(vegAt.x, vegGround.r - 0.03, vegAt.y);
vegHue = vegSoft(vegAt * 0.13) * 0.65 + vegRandom(spot.xy * 7.0) * 0.35;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vegHue;\nuniform vec3 vegSunWay;\nuniform vec3 vegSunColour;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(vec3(0.72, 0.85, 0.7), vec3(1.45, 1.22, 0.62), smoothstep(0.25, 0.85, vegHue));')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal *= faceDirection;\nnonPerturbedNormal = normal;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat vegThrough = pow(max(dot(normalize(-vViewPosition), normalize((viewMatrix * vec4(vegSunWay, 0.0)).xyz)), 0.0), 4.0);\ntotalEmissiveRadiance += diffuseColor.rgb * vegSunColour * vegThrough * 0.55 * vColor.g;');
  };
  material.customProgramCacheKey = () => 'veg-meadow';
  const mesh = new THREE.Mesh(geometry, material); mesh.frustumCulled = false; mesh.receiveShadow = true;
  return { mesh, eye: own.vegEye.value, dispose() { geometry.dispose(); material.dispose(); land.dispose(); } };
}

/* Bare earth, moss and short grass underfoot, with a normal map from the same grain and no visible repeat. */
function vegSoil(THREE, size, height, seed, open) {
  const S = 256, level = new Float32Array(S * S), r = dice(seed + 61);
  const wrapped = (x, y, f, s) => { const u = (x / S) * f, v = (y / S) * f, a = vegSmooth(0, 1, x / S), b = vegSmooth(0, 1, y / S); return vegLerp(vegLerp(vegNoise(u + f, v + f, 0, s), vegNoise(u, v + f, 0, s), a), vegLerp(vegNoise(u + f, v, 0, s), vegNoise(u, v, 0, s), a), b); };
  for (let y = 0; y < S; y += 1) for (let x = 0; x < S; x += 1) level[y * S + x] = wrapped(x, y, 6, seed) * 0.5 + wrapped(x, y, 26, seed + 1) * 0.3 + wrapped(x, y, 90, seed + 2) * 0.2;
  const map = vegPaint(THREE, S, (g) => {
    const image = g.createImageData(S, S);
    for (let i = 0; i < S * S; i += 1) { const v = 0.35 + level[i] * 1.3; image.data.set([118 * v, 100 * v, 70 * v, 255], i * 4); }
    g.putImageData(image, 0, 0);
    for (let k = 0; k < 1500; k += 1) {
      g.save(); g.translate(r.between(0, S), r.between(0, S)); g.rotate(r.between(0, 6.28));
      g.fillStyle = r.pick(['#6b5a34', '#8a7440', '#54602c', '#3f4f22', '#9a8656', '#4a3a24']); g.beginPath(); g.ellipse(0, 0, r.between(1.5, 4.5), r.between(0.6, 1.6), 0, 0, 7); g.fill(); g.restore();
    }
  }, false);
  const bumps = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y += 1) for (let x = 0; x < S; x += 1) {
    const h = (i, j) => level[((j + S) % S) * S + ((i + S) % S)], n = vegUnit([(h(x - 1, y) - h(x + 1, y)) * 5, (h(x, y - 1) - h(x, y + 1)) * 5, 1]);
    bumps.set([n[0] * 127 + 128, n[1] * 127 + 128, n[2] * 127 + 128, 255], (y * S + x) * 4);
  }
  const normalMap = new THREE.DataTexture(bumps, S, S);
  Object.assign(normalMap, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 8, needsUpdate: true });
  map.repeat.set((size * 3) / 5, (size * 3) / 5); normalMap.repeat.copy(map.repeat);
  const geometry = new THREE.PlaneGeometry(size * 3, size * 3, 260, 260).rotateX(-Math.PI / 2), p = geometry.attributes.position, colour = [];
  for (let i = 0; i < p.count; i += 1) {
    const x = p.getX(i), z = p.getZ(i), green = open(x, z) * vegSmooth(0.3, 0.6, vegNoise(x * 0.11, z * 0.11, 0, seed + 3) * 0.7 + vegNoise(x * 0.5, z * 0.5, 0, seed + 4) * 0.3), light = 0.75 + vegNoise(x * 0.04, z * 0.04, 0, seed + 5) * 0.55;
    p.setY(i, height(x, z));
    colour.push(vegLerp(1, 0.55, green) * light, vegLerp(0.96, 1.15, green) * light, vegLerp(0.92, 0.42, green) * light);
  }
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3)); geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map, normalMap, vertexColors: true, roughness: 0.95 }));
  mesh.receiveShadow = true;
  return mesh;
}

/* Where the far trees stand: a jittered grid from the edge of the walked square out to the edge of the ground. */
function vegFarTrees(size, seed, { apart = 6, keep } = {}) {
  const r = dice(seed + 17), spots = [], inner = size / 2, outer = size * 1.45;
  for (let z = -outer; z < outer; z += apart) for (let x = -outer; x < outer; x += apart) {
    const at = { x: x + r.between(0, apart), z: z + r.between(0, apart), turn: r.between(0, 6.28), size: r.between(0.8, 1.35), tint: r.next(), pick: Math.floor(r.next() * 1e6) };
    if (Math.max(Math.abs(at.x), Math.abs(at.z)) < inner + 1 || vegNoise(at.x * 0.035, at.z * 0.035, 0, seed) < 0.34 || (keep && !keep(at.x, at.z))) continue;
    spots.push(at);
  }
  return spots;
}

/**
 * const land = lushLand(THREE, { scene, renderer, height: (x, z) => 0, size: 120, seed: 1 }); each frame
 * land.update(dt, camera). clear is a list of { x, z, r } circles to leave empty; keep(x, z) returning false keeps
 * paths and water free. land.obstacles lists trunks and boulders for collision.
 */
function lushLand(THREE, { scene, renderer, height = () => 0, size = 120, seed = 1, kinds = ['oak', 'birch', 'pine'], trees = 210, bushes = 380, ferns = 700, rocks = 60, grass = 1, ground = true, clear = [], keep, wind = 1, quality = 1 } = {}) {
  const group = new THREE.Group(), made = [], obstacles = [], r = dice(seed + 100);
  const air = { vegTime: { value: 0 }, vegWind: { value: new THREE.Vector3(0.9, 0.44, wind) }, vegSunWay: { value: new THREE.Vector3(0.4, 0.7, 0.3).normalize() }, vegSunColour: { value: new THREE.Color(1, 0.95, 0.85) } };
  const own = (...things) => { made.push(...things); return things[0]; };
  const leafSkin = (map, shadowed = true) => {
    const skin = own(vegAlive(new THREE.MeshStandardMaterial({ map, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.72, envMapIntensity: 0.7 }), air, true));
    skin.alphaToCoverage = true;
    const depth = shadowed ? own(vegAlive(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.42 }), air, false)) : null;
    return { skin, depth };
  };
  const instanced = (geometry, material, many, { depth, shadow = true } = {}) => {
    const mesh = new THREE.InstancedMesh(own(geometry), material, Math.max(1, many));
    mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.frustumCulled = false; if (depth) mesh.customDepthMaterial = depth;
    mesh.count = 0; group.add(mesh); own(mesh);
    return mesh;
  };
  const up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), turn = new THREE.Quaternion(), big = new THREE.Vector3(), matrix = new THREE.Matrix4(), tint = new THREE.Color();
  const put = (mesh, place, scale = 1, sink = 0, squash = 1) => {
    matrix.compose(at.set(place.x, height(place.x, place.z) - sink, place.z), turn.setFromAxisAngle(up, place.turn), big.set(place.size * scale, place.size * scale * squash, place.size * scale));
    const i = mesh.count; mesh.count += 1; mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, tint.setRGB(0.85 + place.tint * 0.3, 0.9 + ((place.tint * 7) % 1) * 0.2, 0.85 + ((place.tint * 13) % 1) * 0.2));
  };
  const open = (x, z) => (clear.some((c) => Math.hypot(x - c.x, z - c.z) < c.r) || (keep && !keep(x, z)) ? 0 : 1);

  // Trees: three shapes of each kind, at three levels of detail.
  const woodSkins = {}, leaves = {}, models = [];
  kinds.forEach((kind, k) => {
    const name = VEG_KINDS[kind] ? kind : 'oak', leafMap = own(vegLeafPicture(THREE, name, seed + k)), barkMap = own(vegBarkPicture(THREE, name, seed + k));
    woodSkins[name] ||= own(vegAlive(new THREE.MeshStandardMaterial({ map: barkMap, vertexColors: true, roughness: 0.96 }), air, false));
    leaves[name] = leafSkin(leafMap);
    for (let v = 0; v < 3; v += 1) {
      const bones = vegSkeleton(name, seed * 31 + k * 7 + v), reach = Math.max(2, (bones.high - bones.crown[1]) * 1.15);
      const nearWood = vegWood(THREE, bones, (tier) => [10, 6, 4][tier]), nearLeaf = vegCards(THREE, bones.sprays, bones.crown, reach, quality < 1 ? 2 : 1, quality < 1 ? 1.65 : 1.28, v);
      const midWood = vegWood(THREE, bones, (tier) => [6, 3, 0][tier]), midLeaf = vegCards(THREE, bones.sprays, bones.crown, reach, 4, 2.5, v);
      const model = { bones, lods: [[nearWood, nearLeaf], [midWood, midLeaf]], name, places: [] };
      if (renderer) model.portrait = vegPortrait(THREE, renderer, nearWood, nearLeaf, barkMap, leafMap, bones.high);
      models.push(model);
    }
  });
  const spots = vegScatter(trees, size, seed + 1, { apart: 3.6, clear, keep, patch: 0.3 });
  for (const s of spots) models[s.pick % models.length].places.push(s);
  for (const model of models) {
    const many = model.places.length, { skin, depth } = leaves[model.name];
    model.meshes = model.lods.map(([wood, leaf], lod) => [instanced(wood, woodSkins[model.name], many), instanced(leaf, skin, many, { depth, shadow: lod === 0 })]);
    if (model.portrait) {
      own(model.portrait.target);
      const picture = own(vegAlive(new THREE.MeshStandardMaterial({ map: model.portrait.target.texture, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9 }), air, true));
      picture.alphaToCoverage = true;
      const flat = vegCrossed(THREE, model.portrait.half, model.bones.high);
      model.meshes.push([instanced(flat, picture, many, { shadow: false })]);
      model.far = { flat, picture };
    }
    for (const s of model.places) obstacles.push({ x: s.x, z: s.z, r: model.bones.limbs[0].radii[1] * s.size + 0.12 });
  }

  // Beyond the walked land the forest goes on to the horizon, as pictures of the near trees: a few triangles each.
  if (ground && trees) {
    const far = vegFarTrees(size, seed + 9, { apart: quality < 1 ? 9 : 6, keep });
    models.forEach((model, m) => {
      const here = far.filter((spot) => spot.pick % models.length === m);
      if (!model.far || !here.length) return;
      const mesh = instanced(model.far.flat, model.far.picture, here.length, { shadow: false });
      for (const spot of here) put(mesh, spot);
    });
  }

  // Under the trees: bushes, ferns and boulders.
  const first = kinds.find((k) => VEG_KINDS[k] && k !== 'pine') || 'oak', bushMap = leaves[first] || leafSkin(own(vegLeafPicture(THREE, first, seed)));
  if (bushes) {
    const sprays = [];
    for (let i = 0; i < 46; i += 1) { const a = r.between(0, 6.28), lift = r.between(0.05, 1), d = r.between(0.2, 0.75); sprays.push({ at: [Math.cos(a) * d, 0.1 + lift * 0.7 * (1.1 - d * 0.6), Math.sin(a) * d], way: vegUnit([Math.cos(a), r.between(0.1, 1.1), Math.sin(a)]), size: r.between(0.35, 0.6), flex: lift * 0.25 }); }
    const mesh = instanced(vegCards(THREE, sprays, [0, 0.25, 0], 1, 1, 1, seed), bushMap.skin, bushes, { depth: bushMap.depth });
    for (const s of vegScatter(bushes, size, seed + 2, { apart: 1.4, clear, keep, patch: 0.45, scale: 0.08 })) put(mesh, s, 1.1, 0.05);
  }
  if (ferns) {
    const map = own(vegPaint(THREE, 256, (g) => {
      g.strokeStyle = '#4f6a26'; g.lineWidth = 4; g.beginPath(); g.moveTo(128, 0); g.lineTo(128, 246); g.stroke();
      for (let i = 0; i < 24; i += 1) for (const side of [-1, 1]) {
        const y = 14 + i * 9.6, long = 108 * Math.sin(Math.PI * (i / 27 + 0.1));
        g.save(); g.translate(128, y); g.scale(side, 1); g.rotate(0.42);
        g.fillStyle = i % 2 ? '#4f7a2a' : '#628c32';
        g.beginPath(); g.moveTo(0, -4);
        for (let k = 1; k <= 7; k += 1) { g.lineTo((long * (k - 0.5)) / 7, -7 * (1 - k / 9) - 3); g.lineTo((long * k) / 7, -5 * (1 - k / 8)); }
        g.lineTo(0, 6); g.fill(); g.restore();
      }
    }));
    const d = vegEmpty();
    for (let f = 0; f < 9; f += 1) {
      const a = f * 2.39996, long = r.between(0.55, 0.95), rise = r.between(0.55, 1), start = d.position.length / 3, ax = Math.cos(a), az = Math.sin(a);
      for (let i = 0; i <= 5; i += 1) {
        const t = i / 5, out = t * long, y = long * rise * (t * 1.35 - t * t * 1.05) + 0.04, w = 0.19 * long;
        for (const s of [-1, 1]) vegPoint(d, [ax * out - az * w * s, y, az * out + ax * w * s], vegUnit([ax * t * 0.6, 1, az * t * 0.6]), (s + 1) / 2, t, 0.45 + 0.55 * t, t * 0.16, t * 0.35);
      }
      for (let i = 0; i < 5; i += 1) { const k = start + i * 2; d.index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const look = leafSkin(map, false), mesh = instanced(vegMesh(THREE, d), look.skin, ferns, { shadow: false });
    for (const s of vegScatter(ferns, size, seed + 3, { apart: 0.8, clear, keep, patch: 0.52, scale: 0.09 })) put(mesh, s, 0.95, 0.03);
  }
  if (rocks) {
    const stone = own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88, flatShading: false }));
    const meshes = [0, 1, 2].map((v) => instanced(vegBoulder(THREE, seed + v), stone, rocks));
    vegScatter(rocks, size, seed + 4, { apart: 2.2, clear, keep, patch: 0.38, scale: 0.06 }).forEach((s, i) => {
      const scale = 0.18 + ((s.pick % 100) / 100) ** 3 * 1.1;
      put(meshes[i % 3], s, scale, 0.04 * scale);
      if (scale * s.size > 0.55) obstacles.push({ x: s.x, z: s.z, r: scale * s.size * 0.85 });
    });
  }
  const meadow = grass > 0 ? vegMeadow(THREE, air, { height, size, reach: quality < 1 ? 15 : 21, spacing: (quality < 1 ? 0.55 : 0.43) / Math.sqrt(grass), high: 0.36, seed, open, colour: '#6f9a3a' }) : null;
  if (meadow) group.add(meadow.mesh);
  const floor = ground ? vegSoil(THREE, size, height, seed, open) : null;
  if (floor) group.add(floor);
  scene?.add(group);

  const eye = new THREE.Vector3(1e9, 0, 0), ahead = new THREE.Vector3(), was = new THREE.Vector3(), now = new THREE.Vector3();
  let sun = null, looked = false;
  const sort = (camera) => {
    for (const model of models) {
      for (const lod of model.meshes) for (const mesh of lod) mesh.count = 0;
      for (const s of model.places) {
        const dx = s.x - now.x, dz = s.z - now.z, d = Math.hypot(dx, dz);
        // What is well behind the camera is not drawn; what is close still is, for its shadow.
        if (camera && d > 22 && dx * ahead.x + dz * ahead.z < -0.2 * d) continue;
        const lod = model.meshes[Math.min(model.meshes.length - 1, vegDetail(d, quality < 1 ? 15 : 20, quality < 1 ? 36 : 45))];
        for (const mesh of lod) put(mesh, s);
      }
      for (const lod of model.meshes) for (const mesh of lod) { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
    }
  };
  sort(null);
  return {
    group, obstacles, places: spots, ground: floor, height,
    /** Call once a frame. */
    update(dt = 1 / 60, camera) {
      air.vegTime.value += dt;
      if (!looked && scene) { looked = true; scene.traverse((o) => { if (o.isDirectionalLight && !sun) sun = o; }); looked = Boolean(sun); }
      if (sun) { air.vegSunWay.value.copy(sun.position).sub(sun.target.position).normalize(); air.vegSunColour.value.copy(sun.color).multiplyScalar(Math.min(1.6, sun.intensity / 2.5)); }
      if (!camera) return;
      camera.getWorldPosition(now); camera.getWorldDirection(ahead); ahead.y = 0; ahead.normalize();
      meadow?.eye.copy(now).addScaledVector(ahead, (quality < 1 ? 15 : 21) * 0.6);
      if (eye.distanceToSquared(now) > 4 || was.dot(ahead) < 0.96) { eye.copy(now); was.copy(ahead); sort(camera); }
    },
    setWind(strength, x = 0.9, z = 0.44) { const l = Math.hypot(x, z) || 1; air.vegWind.value.set(x / l, z / l, strength); },
    dispose() {
      scene?.remove(group); meadow?.dispose();
      if (floor) { floor.geometry.dispose(); floor.material.map.dispose(); floor.material.normalMap.dispose(); floor.material.dispose(); }
      for (const thing of made) thing.dispose?.();
    },
  };
}

export { VEG_KINDS, lushLand };
// For tests only: not part of what an app imports.
export { vegSkeleton, vegScatter, vegDetail, vegNoise, vegMips, vegFarTrees };
