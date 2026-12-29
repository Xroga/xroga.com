/*
 * The lie of the land round a closed road: the road climbing and dropping, hills beside it, a rock face along one
 * stretch, a lake with boats along another and a cable-stayed bridge across the water. The shape is worked out from
 * numbers alone, so what is drawn, what the wheels feel and where trees stand always agree.
 */
import { craft } from './craft.js';
import { matter } from './look.js';

const smoothly = (a, b, t) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };
const blend = (a, b, k) => a + (b - a) * k;
/** 1 inside the stretch [from, to] of the loop (fractions, may wrap past 1), easing to 0 over ramp at both ends. */
function within(at, from, to, ramp = 0.02) {
  const long = (to - from + 1) % 1, past = (at - from + 1) % 1;
  if (past <= long) return smoothly(0, ramp, past) * smoothly(0, ramp, long - past);
  return 0;
}

/**
 * points: the route as [x, z] about 3 m apart. climb: how far the road rises and falls, in metres. lake, bridge,
 * cliffs: true to have them. Gives lift (road height at each point), nearest(x, z), deck(x, z) for wheels and things
 * beside the road, ground(x, z) for the land, water (its level, or null), and the stretches.
 */
function landShape(points, { seed = 1, width = 7.6, climb = 0, lake = false, bridge = false, cliffs = false } = {}) {
  const n = points.length, edge = width / 2, rail = edge + 1.35, turn = (seed % 100) * 0.611;
  const high = Math.max(0, Math.min(climb, (n * 3) / 80));
  const raw = points.map((_, i) => { const a = (i / n) * Math.PI * 2; return 0.6 * Math.sin(a + turn) + 0.3 * Math.sin(a * 2 + turn * 2.3) + 0.1 * Math.sin(a * 3 + turn * 4.1); });
  const lift = raw.map((v) => v * high), lowest = Math.min(...lift), mean = lift.reduce((s, v) => s + v, 0) / n;
  const wet = lake || bridge, water = wet ? lowest - 5 : null;
  const stretches = { lake: lake ? [0.94, 0.56] : null, bridge: bridge ? [0.2, 0.3] : null, cliffs: cliffs ? [0.6, 0.9] : null };

  const cells = new Map(), cell = 24;
  points.forEach((p, i) => { const key = `${Math.floor(p[0] / cell)}:${Math.floor(p[1] / cell)}`; if (!cells.has(key)) cells.set(key, []); cells.get(key).push(i); });
  const nearest = (x, z) => {
    let best = Infinity, index = -1;
    const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
    for (let i = cx - 2; i <= cx + 2; i += 1) for (let j = cz - 2; j <= cz + 2; j += 1) for (const k of cells.get(`${i}:${j}`) || []) { const d = (points[k][0] - x) ** 2 + (points[k][1] - z) ** 2; if (d < best) { best = d; index = k; } }
    return { index, distance: Math.sqrt(best) };
  };
  /* The road's own height abreast of a place, measured along the two pieces of route beside its nearest point. */
  const along = (x, z, index) => {
    let best = Infinity, at = lift[index], where = index;
    for (const k of [(index + n - 1) % n, index]) {
      const [ax, az] = points[k], [bx, bz] = points[(k + 1) % n], dx = bx - ax, dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (d < best) { best = d; at = blend(lift[k], lift[(k + 1) % n], t); where = (k + t) / n; }
    }
    return { height: at, distance: best, fraction: where };
  };
  const rolling = (x, z) => Math.sin(x * 0.021 + seed) * Math.cos(z * 0.017) * 5 + Math.sin((x + z) * 0.052) * 2.2 + Math.sin(x * 0.11) * Math.sin(z * 0.13) * 0.8 + 7;

  const ground = (x, z) => {
    const found = nearest(x, z);
    if (found.index < 0) {
      // Far from the road the loop's own angle says which stretch a place lies beside, so the lake runs to the horizon.
      const fraction = (Math.atan2(z, x) / (Math.PI * 2) + 1) % 1, [px, pz] = points[Math.floor(fraction * n) % n];
      const far = mean + rolling(x, z);
      return stretches.lake && x * x + z * z > px * px + pz * pz ? blend(far, water - 4, within(fraction, ...stretches.lake, 0.04)) : far;
    }
    const here = along(x, z, found.index), d = here.distance, [px, pz] = points[found.index], outward = x * x + z * z > px * px + pz * pz;
    const roadY = blend(here.height, mean, smoothly(40, 90, d));
    let y = roadY + smoothly(edge + 5, 42, Math.min(60, d)) * rolling(x, z);
    if (stretches.cliffs && !outward) y += within(here.fraction, ...stretches.cliffs) * smoothly(rail + 3.5, rail + 10, d) * 9;
    if (stretches.lake && outward) y = blend(y, water - 4, within(here.fraction, ...stretches.lake, 0.04) * smoothly(rail + 1.5, rail + 20, d));
    if (stretches.bridge) y = blend(y, water - 4, within(here.fraction, ...stretches.bridge, 0.015) * (1 - smoothly(45, 70, d)));
    // A little under the road, so the land never shows through it.
    return y - (d < rail + 1.5 ? 0.1 : 0.04);
  };
  const deck = (x, z) => {
    const found = nearest(x, z);
    if (found.index >= 0 && found.distance < rail + 2) return along(x, z, found.index).height;
    return ground(x, z);
  };
  return { lift, nearest, ground, deck, water, stretches, flat: !high && !wet && !cliffs, edge, rail };
}

/* A face of broken rock standing along the inner side of the road. */
function rockFace(THREE, points, land, seed) {
  const n = points.length, rows = 9, position = [], uv = [], index = [], [from, to] = land.stretches.cliffs;
  const count = Math.round(((to - from + 1) % 1) * n), first = Math.round(from * n);
  const noise = (a, b) => Math.sin(a * 0.9 + seed) * Math.sin(b * 1.7 + a * 0.33) + Math.sin(a * 2.3 + b * 3.1 + seed * 2) * 0.5 + Math.sin(a * 5.7 - b * 4.3) * 0.25;
  for (let s = 0; s <= count; s += 1) {
    const i = (first + s) % n, [x, z] = points[i], [fx, fz] = points[(i + 1) % n], m = Math.hypot(fx - x, fz - z) || 1;
    let lx = (fz - z) / m, lz = -(fx - x) / m;
    if (lx * x + lz * z > 0) { lx = -lx; lz = -lz; }
    const tall = 11 * smoothly(0, 12, s) * smoothly(0, 12, count - s) * (1 + noise(s * 0.11, 2) * 0.22);
    for (let r = 0; r <= rows; r += 1) {
      const k = r / rows, out = land.rail + 2.6 + k ** 1.3 * 7 + noise(s * 0.45, r) * 0.75 * smoothly(0, 0.2, k);
      position.push(x + lx * out, land.lift[i] - 0.4 + k * (tall + 0.6) + noise(s * 0.3 + 4, r * 1.3) * 0.3 * k, z + lz * out);
      uv.push((s * 3) / 6, (k * tall) / 6);
    }
    if (s < count) for (let r = 0; r < rows; r += 1) { const a = s * (rows + 1) + r, b = a + rows + 1; index.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index);
  const flat = g.toNonIndexed(); g.dispose(); flat.computeVertexNormals();
  const stone = matter(THREE, 'concrete', { tint: '#8d857a', seed, size: 256 });
  stone.side = THREE.DoubleSide; stone.flatShading = true;
  return { geometry: flat, material: stone };
}

const BOAT = (colour) => ({ parts: [
  { shape: 'loft', finish: 'paint', colour, square: 0.35, sections: [{ z: -3, w: 1.9, h: 0.9, y: 0.35 }, { z: -0.5, w: 2.4, h: 1, y: 0.35 }, { z: 2, w: 1.7, h: 0.9, y: 0.42 }, { z: 3.4, w: 0.1, h: 0.5, y: 0.6 }] },
  { shape: 'box', finish: 'plastic', colour: '#e8e6e0', size: [1.5, 0.7, 2], bevel: 0.18, at: [0, 1.15, -0.5] },
  { shape: 'box', finish: 'glass', size: [1.52, 0.34, 1.6], bevel: 0.1, at: [0, 1.28, -0.4] },
  { shape: 'sweep', finish: 'chrome', radius: 0.03, path: [[0.95, 0.85, -2.6], [1.15, 1.15, 0], [0.7, 1.2, 2], [0, 1.2, 3.1]], mirror: 'x' },
] });

/**
 * The water, boats and bridge for a landShape: { group, move(seconds), dispose() }.
 */
function shoreScenery(THREE, points, land, { seed = 1, span = 900 } = {}) {
  const group = new THREE.Group(), made = [], boats = [], n = points.length;
  let ripples = null, roll = (Math.abs(Math.floor(seed)) * 911 + 7) % 2147483647 || 1;
  const random = () => (roll = (roll * 48271) % 2147483647) / 2147483647;
  const add = (mesh, shadows = false) => { mesh.castShadow = shadows; mesh.receiveShadow = true; group.add(mesh); made.push(mesh); return mesh; };
  const frame = (i) => { const k = ((i % n) + n) % n, [x, z] = points[k], [fx, fz] = points[(k + 1) % n], m = Math.hypot(fx - x, fz - z) || 1; return { k, x, z, y: land.lift[k], tx: (fx - x) / m, tz: (fz - z) / m, lx: (fz - z) / m, lz: -(fx - x) / m }; };

  if (land.stretches.cliffs) { const face = rockFace(THREE, points, land, seed); add(new THREE.Mesh(face.geometry, face.material), true); }

  if (land.water !== null) {
    const size = 256, c = Object.assign(globalThis.document.createElement('canvas'), { width: size, height: size }), g = c.getContext('2d'), image = g.createImageData(size, size);
    // Whole numbers of waves each way, so the picture repeats without a seam; many directions, so no grid shows.
    const trains = [[3, 1], [-2, 5], [7, 4], [-9, 2], [5, -11], [13, 8], [-6, -14], [17, -3]].map(([a, b], k) => [a, b, k * 2.4 + seed, 1 / Math.hypot(a, b)]);
    const wave = (u, v) => trains.reduce((sum, [a, b, shift, high]) => sum + Math.sin((u * a + v * b) * Math.PI / 128 + shift) * high, 0) * 4;
    for (let v = 0; v < size; v += 1) for (let u = 0; u < size; u += 1) { const i = (v * size + u) * 4; image.data[i] = 128 + (wave(u - 1, v) - wave(u + 1, v)) * 110; image.data[i + 1] = 128 + (wave(u, v - 1) - wave(u, v + 1)) * 110; image.data[i + 2] = 255; image.data[i + 3] = 255; }
    g.putImageData(image, 0, 0);
    ripples = new THREE.CanvasTexture(c); ripples.wrapS = ripples.wrapT = THREE.RepeatWrapping; ripples.repeat.set(span / 37, span / 37);
    const water = add(new THREE.Mesh(new THREE.PlaneGeometry(span * 1.4, span * 1.4).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#23505a', roughness: 0.05, metalness: 0.8, normalMap: ripples, normalScale: new THREE.Vector2(0.15, 0.15) })));
    water.position.y = land.water;

    const colours = ['#b23a2c', '#2b5c8a', '#e0e0da', '#c9902b'];
    const [from, to] = land.stretches.lake || land.stretches.bridge;
    for (let tries = 0; boats.length < 12 && tries < 500; tries += 1) {
      const f = frame(Math.floor((from + random() * ((to - from + 1) % 1)) * n)), out = 20 + random() * 60, hand = f.lx * f.x + f.lz * f.z > 0 ? 1 : -1;
      const x = f.x + f.lx * hand * out, z = f.z + f.lz * hand * out;
      if (land.ground(x, z) > land.water - 1) continue;
      const boat = craft(THREE, BOAT(colours[boats.length % colours.length]), { seed, shade: boats.length ? 0 : 0.4 });
      boat.position.set(x, land.water, z); boat.rotation.y = random() * Math.PI * 2; group.add(boat); boats.push(boat);
    }
  }

  if (land.stretches.bridge) {
    const [from, to] = land.stretches.bridge, first = Math.round(from * n), count = Math.round(((to - from + 1) % 1) * n), half = land.rail + 0.55;
    const concrete = { finish: 'plastic', colour: '#b9b6ae' }, parts = [];
    const at = (s, out, up) => { const f = frame(first + s); return [f.x + f.lx * out, f.y + up, f.z + f.lz * out]; };
    const line = (out, up, step = 2) => Array.from({ length: Math.floor(count / step) + 1 }, (_, i) => at(i * step, out, up));
    // Girders along both sides and the underside of the deck.
    parts.push({ shape: 'sweep', ...concrete, path: line(0, -0.55), outline: [[-half, -0.35], [half, -0.35], [half, 0.35], [-half, 0.35]], upright: true, steps: count * 2 });
    for (const hand of [1, -1]) for (const where of [0.33, 0.67]) {
      const s = Math.round(count * where), foot = at(s, hand * (half + 0.5), 0), down = land.water - 3 - foot[1], f = frame(first + s), yaw = Math.atan2(f.tx, f.tz);
      parts.push({ shape: 'box', ...concrete, size: [1, 24 - down, 1.5], bevel: 0.25, at: [foot[0], foot[1] + (24 + down) / 2, foot[2]], turn: [0, yaw, 0] });
      for (let c = 1; c <= 6; c += 1) for (const way of [1, -1]) {
        const reach = Math.max(1, Math.min(count - 1, s + way * c * Math.round(count / 18)));
        parts.push({ shape: 'sweep', finish: 'metal', colour: '#d9dde2', radius: 0.07, sides: 6, steps: 2, path: [at(s, hand * (half + 0.3), 23 - c * 1.4), at(reach, hand * (half - 0.1), -0.1)] });
      }
    }
    for (const where of [0.33, 0.67]) { const s = Math.round(count * where), f = frame(first + s); parts.push({ shape: 'box', ...concrete, size: [half * 2 + 2, 1, 1], bevel: 0.25, at: at(s, 0, 21), turn: [0, Math.atan2(f.tx, f.tz), 0] }); }
    const bridge = craft(THREE, { parts }, { seed, shade: 0 });
    group.add(bridge);
  }

  return {
    group,
    move(seconds) {
      if (ripples) ripples.offset.set(seconds * 0.012, seconds * 0.007);
      boats.forEach((boat, i) => { boat.position.y = land.water + Math.sin(seconds * 1.1 + i * 2) * 0.07; boat.rotation.z = Math.sin(seconds * 0.8 + i) * 0.025; });
    },
    dispose() {
      group.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.map?.dispose(); o.material.dispose(); } });
      ripples?.dispose(); group.removeFromParent();
    },
  };
}

/** The soft darkness where a car or a crate meets the ground, without which it seems to hover: add it to the thing. */
function contactShadow(THREE, wide = 2.5, long = 5, strength = 0.75) {
  const c = Object.assign(globalThis.document.createElement('canvas'), { width: 64, height: 128 }), g = c.getContext('2d');
  g.shadowColor = `rgba(0,0,0,${strength})`; g.shadowBlur = 14; g.shadowOffsetX = 200; g.fillStyle = '#000';
  g.beginPath(); g.roundRect(-200 + 12, 14, 40, 100, 14); g.fill();
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, long).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  mesh.position.y = 0.04;
  // Stays when a car's body is swapped, and is not dented with it.
  mesh.userData.keep = true; mesh.userData.damageEffect = true;
  return mesh;
}

export { contactShadow, landShape, shoreScenery };
// For tests only: not part of what an app imports.
export { within };
