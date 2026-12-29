/*
 * A road network laid on real ground: towns, routes that go round the steep parts and join where they meet, smooth
 * splines, a limited grade, banked bends, bridges over water and cuttings and embankments dug into the land.
 *
 * Xroga's own code. The way of working (towns, spanning tree plus loops, cost by slope, reuse of roads already laid,
 * a grade limit as the middle of two envelopes) follows roadgen.js of m-w-marker/heightmap-level-generator (MIT,
 * Copyright (c) 2026 Michael Marker). Reference line with elevation and superelevation profiles is the ASAM OpenDRIVE
 * idea; no code of libOpenDRIVE (GPL) or scenariogeneration (MPL) is used.
 */
import { terraRandom } from './terraform.js';

const roadnetClamp = (v, a, b) => Math.max(a, Math.min(b, v));
const roadnetEase = (a, b, t) => { const k = roadnetClamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

/** A smooth line through [x, z] points (centripetal Catmull-Rom), given back as points spacing metres apart. */
function roadnetSpline(points, { spacing = 3, closed = false } = {}) {
  const n = points.length;
  if (n < 2) return points.map((p) => [...p]);
  const at = (i) => {
    if (closed) return points[((i % n) + n) % n];
    if (i < 0) return [2 * points[0][0] - points[1][0], 2 * points[0][1] - points[1][1]];
    if (i >= n) return [2 * points[n - 1][0] - points[n - 2][0], 2 * points[n - 1][1] - points[n - 2][1]];
    return points[i];
  };
  const dense = [];
  for (let i = 0; i < (closed ? n : n - 1); i += 1) {
    const p = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const t = [0];
    for (let k = 1; k < 4; k += 1) t.push(t[k - 1] + Math.max(1e-4, Math.sqrt(Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1]))));
    for (let s = 0; s < 16; s += 1) {
      const u = t[1] + ((t[2] - t[1]) * s) / 16;
      const mix = (a, b, ta, tb) => [a[0] + ((b[0] - a[0]) * (u - ta)) / (tb - ta), a[1] + ((b[1] - a[1]) * (u - ta)) / (tb - ta)];
      const a = mix(p[0], p[1], t[0], t[1]), b = mix(p[1], p[2], t[1], t[2]), c = mix(p[2], p[3], t[2], t[3]);
      dense.push(mix(mix(a, b, t[0], t[2]), mix(b, c, t[1], t[3]), t[1], t[2]));
    }
  }
  dense.push([...(closed ? points[0] : points[n - 1])]);
  const along = [0];
  for (let i = 1; i < dense.length; i += 1) along.push(along[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  const total = along[along.length - 1], steps = Math.max(1, Math.round(total / spacing)), out = [];
  for (let k = 0, i = 0; k <= steps; k += 1) {
    const s = (total * k) / steps;
    while (i < dense.length - 2 && along[i + 1] < s) i += 1;
    const t = (s - along[i]) / (along[i + 1] - along[i] || 1);
    out.push([dense[i][0] + (dense[i + 1][0] - dense[i][0]) * t, dense[i][1] + (dense[i + 1][1] - dense[i][1]) * t]);
  }
  if (closed) out.pop();
  return out;
}

/* Which pairs of places to join: the shortest tree that reaches all, plus a few extra ways round. */
function roadnetLinks(places, extra = 1) {
  const far = (a, b) => Math.hypot(places[a][0] - places[b][0], places[a][1] - places[b][1]);
  const links = [], inside = new Set([0]);
  while (inside.size < places.length) {
    let best = null;
    for (const a of inside) for (let b = 0; b < places.length; b += 1) if (!inside.has(b) && (!best || far(a, b) < far(...best))) best = [a, b];
    links.push(best); inside.add(best[1]);
  }
  const spare = [];
  for (let a = 0; a < places.length; a += 1) for (let b = a + 1; b < places.length; b += 1) if (!links.some(([x, y]) => (x === a && y === b) || (x === b && y === a))) spare.push([a, b]);
  spare.sort((p, q) => far(...p) - far(...q));
  return links.concat(spare.slice(0, extra));
}

/* Flat dry places, well apart. */
function roadnetTowns(land, count, random) {
  const { span } = land.grid, found = [];
  for (let t = 0; t < 600; t += 1) {
    const x = (random() - 0.5) * span * 0.74, z = (random() - 0.5) * span * 0.74;
    if (land.waterAt(x, z) !== null) continue;
    let low = Infinity, high = -Infinity;
    for (let i = -2; i <= 2; i += 1) for (let j = -2; j <= 2; j += 1) { const h = land.height(x + i * 9, z + j * 9); low = Math.min(low, h); high = Math.max(high, h); }
    found.push({ at: [x, z], rough: high - low + random() * 2, level: land.height(x, z) });
  }
  // Towns gather on the low ground: a road cannot climb a mountainside between two close places.
  const base = found.map((f) => f.level).sort((a, b) => a - b)[Math.floor(found.length * 0.3)] ?? 0;
  const near = found.filter((f) => f.level < base + 30);
  const pool = near.length > 20 ? near : found;
  pool.forEach((f) => { f.rough += Math.abs(f.level - base) * 0.6; });
  pool.sort((a, b) => a.rough - b.rough);
  const chosen = [];
  for (let apart = span * 0.34; chosen.length < count && apart > span * 0.08; apart *= 0.8) {
    for (const one of pool) if (chosen.length < count && chosen.every((c) => Math.hypot(c[0] - one.at[0], c[1] - one.at[1]) > apart)) chosen.push(one.at);
  }
  return chosen;
}

/* Cheapest way over a coarse grid from one cell to another (A*). Cells already used cost much less. */
function roadnetRoute(field, from, to) {
  const { m, step, high, wet, used, grade } = field, size = m * m;
  const cost = new Float64Array(size).fill(Infinity), back = new Int32Array(size).fill(-1), shut = new Uint8Array(size), heap = [];
  const push = (key, i) => {
    let at = heap.length;
    heap.push(null);
    while (at) { const up = (at - 1) >> 1; if (heap[up][0] <= key) break; heap[at] = heap[up]; at = up; }
    heap[at] = [key, i];
  };
  const pop = () => {
    const first = heap[0], last = heap.pop();
    let at = 0;
    while (heap.length) {
      let next = at * 2 + 1;
      if (next >= heap.length) break;
      if (next + 1 < heap.length && heap[next + 1][0] < heap[next][0]) next += 1;
      if (heap[next][0] >= last[0]) break;
      heap[at] = heap[next]; at = next;
    }
    if (heap.length) heap[at] = last;
    return first[1];
  };
  cost[from] = 0; push(0, from);
  while (heap.length) {
    const c = pop();
    if (c === to) break;
    if (shut[c]) continue;
    shut[c] = 1;
    const x = c % m, y = (c / m) | 0;
    for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) {
      const a = x + dx, b = y + dy, v = b * m + a;
      if ((!dx && !dy) || a < 1 || b < 1 || a >= m - 1 || b >= m - 1 || shut[v]) continue;
      const far = Math.hypot(dx, dy) * step, steep = Math.abs(high[v] - high[c]) / far / grade;
      const laid = used.has(c < v ? c * size + v : v * size + c);
      let price = far * (1 + steep * steep * 14 + (wet[v] ? 6 : 0));
      // Running just beside a road already laid is dear, so ways join it rather than shadow it.
      if (laid) price *= 0.35; else if (field.near[v]) price *= 2.2;
      if (cost[c] + price < cost[v]) { cost[v] = cost[c] + price; back[v] = c; push(cost[v] + Math.hypot((to % m) - a, ((to / m) | 0) - b) * step * 0.35, v); }
    }
  }
  if (!Number.isFinite(cost[to])) return [];
  const path = [to];
  while (path[0] !== from) path.unshift(back[path[0]]);
  return path;
}

/* Turns the union of all routes into roads that run from one meeting place to the next. */
function roadnetChains(paths) {
  const next = new Map();
  const join = (a, b) => { if (!next.has(a)) next.set(a, new Set()); next.get(a).add(b); };
  for (const path of paths) for (let i = 1; i < path.length; i += 1) { join(path[i - 1], path[i]); join(path[i], path[i - 1]); }
  const walked = new Set(), key = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`), chains = [];
  const walk = (start, second) => {
    const chain = [start];
    let from = start, at = second;
    walked.add(key(from, at));
    for (;;) {
      chain.push(at);
      if (next.get(at).size !== 2 || at === start) break;
      const on = [...next.get(at)].find((v) => v !== from);
      if (walked.has(key(at, on))) break;
      walked.add(key(at, on)); from = at; at = on;
    }
    chains.push(chain);
  };
  for (const [node, around] of next) if (around.size !== 2) for (const v of around) if (!walked.has(key(node, v))) walk(node, v);
  for (const [node, around] of next) for (const v of around) if (!walked.has(key(node, v))) walk(node, v);
  return chains;
}

/*
 * Heights of all road points at once: no piece steeper than grade, never under a floor (water clearance), and roads
 * that share a junction share its height.
 */
function roadnetGrade(want, floor, links, grade) {
  const low = Float64Array.from(want), high = Float64Array.from(want), least = Float64Array.from(floor);
  for (let changed = true, pass = 0; changed && pass < 4000; pass += 1) {
    changed = false;
    for (let k = 0; k < links.length; k += 1) {
      const [a0, b0, far] = links[pass % 2 ? links.length - 1 - k : k], rise = far * grade;
      for (const [a, b] of [[a0, b0], [b0, a0]]) {
        if (low[a] + rise < low[b] - 1e-6) { low[b] = low[a] + rise; changed = true; }
        if (high[a] - rise > high[b] + 1e-6) { high[b] = high[a] - rise; changed = true; }
        if (least[a] - rise > least[b] + 1e-6) { least[b] = least[a] - rise; changed = true; }
      }
    }
  }
  // Nearer the lower envelope: a road cuts into a hill more readily than it stands on stilts.
  return Array.from(low, (v, i) => Math.max(v * 0.75 + high[i] * 0.25, least[i]));
}

/**
 * Plans roads over a land from terraLand. places: [[x, z]] to join, or towns: how many to find. Gives
 * { width, towns, junctions: [{ x, y, z, radius, roads }], roads: [{ id, from, to, length, points }], nearest(x, z),
 *   height(x, z) (road surface, or null off the road) }. Each point is { x, y, z, s, tx, tz, bank, bridge }; the left
 * edge of a banked road is y + bank * across.
 */
function roadnetPlan(land, { seed = 1, places, towns = 5, extra = 2, width = 8, maxGrade = 0.09, maxBank = 0.11, speed = 22, spacing = 3 } = {}) {
  const random = terraRandom(seed + 77), { span } = land.grid;
  const spots = places ?? roadnetTowns(land, towns, random);
  const m = Math.min(129, Math.max(48, Math.round(span / 9))), step = span / (m - 1);
  const high = new Float32Array(m * m), wet = new Uint8Array(m * m);
  for (let j = 0; j < m; j += 1) for (let i = 0; i < m; i += 1) {
    const x = i * step - span / 2, z = j * step - span / 2;
    high[j * m + i] = land.height(x, z); wet[j * m + i] = land.waterAt(x, z) === null ? 0 : 1;
  }
  const field = { m, step, high, wet, used: new Set(), near: new Uint8Array(m * m), grade: maxGrade };
  const cellOf = ([x, z]) => roadnetClamp(Math.round((z + span / 2) / step), 1, m - 2) * m + roadnetClamp(Math.round((x + span / 2) / step), 1, m - 2);
  const paths = [];
  for (const [a, b] of spots.length > 1 ? roadnetLinks(spots, extra) : []) {
    const path = roadnetRoute(field, cellOf(spots[a]), cellOf(spots[b]));
    paths.push(path);
    for (let i = 1; i < path.length; i += 1) field.used.add(path[i - 1] < path[i] ? path[i - 1] * m * m + path[i] : path[i] * m * m + path[i - 1]);
    for (const c of path) for (let dx = -2; dx <= 2; dx += 1) for (let dy = -2; dy <= 2; dy += 1) field.near[c + dy * m + dx] = 1;
  }
  const chains = roadnetChains(paths), place = (c) => [(c % m) * step - span / 2, ((c / m) | 0) * step - span / 2];
  const want = [], floor = [], links = [], nodeAt = new Map(), roads = [];
  const sample = (x, z) => {
    const water = land.waterAt(x, z);
    let h = 0;
    for (const [dx, dz] of [[0, 0], [9, 0], [-9, 0], [0, 9], [0, -9]]) h += land.height(x + dx, z + dz) / 5;
    want.push(h + 0.3); floor.push(water === null ? -1e9 : water + 3);
    return want.length - 1;
  };
  const node = (cell) => { if (!nodeAt.has(cell)) nodeAt.set(cell, { cell, at: sample(...place(cell)), roads: [] }); return nodeAt.get(cell); };
  for (const chain of chains) {
    const rough = chain.map(place);
    // Every third cell, smoothed, so the grid does not show as zigzags; both ends stay exactly on their junctions.
    const soft = rough.map((p, i) => {
      const w = Math.min(3, i, rough.length - 1 - i);
      let x = 0, z = 0;
      for (let k = i - w; k <= i + w; k += 1) { x += rough[k][0]; z += rough[k][1]; }
      return [x / (2 * w + 1), z / (2 * w + 1)];
    });
    const line = roadnetSpline(soft.filter((_, i) => i % 3 === 0 || i === soft.length - 1), { spacing });
    const from = node(chain[0]), to = node(chain[chain.length - 1]);
    const ids = line.map(([x, z], i) => (i === 0 ? from.at : i === line.length - 1 ? to.at : sample(x, z)));
    for (let i = 1; i < ids.length; i += 1) links.push([ids[i - 1], ids[i], Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])]);
    from.roads.push(roads.length); to.roads.push(roads.length);
    roads.push({ id: roads.length, from: from.cell, to: to.cell, line, ids });
  }
  const level = roadnetGrade(want, floor, links, maxGrade);
  const junctions = [], junctionOf = new Map();
  for (const one of nodeAt.values()) {
    const [x, z] = place(one.cell);
    junctionOf.set(one.cell, junctions.length);
    junctions.push({ x, y: level[one.at], z, radius: one.roads.length > 2 ? width * 0.95 : width * 0.5, roads: one.roads });
  }
  for (const road of roads) {
    const { line, ids } = road, n = line.length;
    let s = 0;
    road.from = junctionOf.get(road.from); road.to = junctionOf.get(road.to);
    const points = line.map(([x, z], i) => {
      if (i) s += Math.hypot(x - line[i - 1][0], z - line[i - 1][1]);
      const a = line[Math.max(0, i - 1)], b = line[Math.min(n - 1, i + 1)], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, y = level[ids[i]];
      return { x, y, z, s, tx: (b[0] - a[0]) / len, tz: (b[1] - a[1]) / len, bank: 0, bridge: floor[ids[i]] > -1e8 || y - land.height(x, z) > 7 };
    });
    road.length = s;
    // Superelevation: the outer side of a bend is raised in proportion to how tight it is; level at both ends.
    const turn = points.map((_, i) => {
      const a = points[Math.max(0, i - 3)], b = points[Math.min(n - 1, i + 3)], far = b.s - a.s || 1;
      return Math.atan2(a.tx * b.tz - a.tz * b.tx, a.tx * b.tx + a.tz * b.tz) / far;
    });
    points.forEach((p, i) => {
      let sum = 0, count = 0;
      for (let k = Math.max(0, i - 4); k <= Math.min(n - 1, i + 4); k += 1) { sum += turn[k]; count += 1; }
      // Left is (tz, -tx). A bend towards the right (positive turn) raises the left edge.
      p.bank = roadnetClamp((speed * speed * (sum / count)) / 9.81, -maxBank, maxBank) * roadnetEase(width, width * 3, Math.min(p.s, s - p.s));
    });
    road.points = points;
    delete road.line; delete road.ids;
  }

  const cells = new Map(), box = 20;
  for (const road of roads) for (let i = 0; i + 1 < road.points.length; i += 1) {
    const p = road.points[i], key = `${Math.floor(p.x / box)}:${Math.floor(p.z / box)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push([road, i]);
  }
  /* The nearest place on any road: { road, index, distance, across (left positive), y (surface), s, bridge }, or null. */
  const nearest = (x, z) => {
    let best = null;
    const cx = Math.floor(x / box), cz = Math.floor(z / box);
    for (let i = cx - 2; i <= cx + 2; i += 1) for (let j = cz - 2; j <= cz + 2; j += 1) for (const [road, k] of cells.get(`${i}:${j}`) || []) {
      const a = road.points[k], b = road.points[k + 1], dx = b.x - a.x, dz = b.z - a.z;
      const t = roadnetClamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1), px = a.x + dx * t, pz = a.z + dz * t, d = Math.hypot(x - px, z - pz);
      if (best && d >= best.distance) continue;
      const across = (x - px) * a.tz - (z - pz) * a.tx, bank = a.bank + (b.bank - a.bank) * t;
      best = { road, index: k, distance: d, across, y: a.y + (b.y - a.y) * t + bank * roadnetClamp(across, -width, width), s: a.s + (b.s - a.s) * t, bridge: a.bridge || b.bridge };
    }
    return best;
  };
  return {
    width, towns: spots, junctions, roads, nearest,
    height: (x, z) => { const at = nearest(x, z); return at && at.distance <= width / 2 + 0.6 ? at.y : null; },
  };
}

/** Digs cuttings and raises embankments so the land meets the road. Changes the land; bridges are left open below. */
function roadnetEarthworks(land, network, { cut = 1.1, fill = 0.7, shoulder = 1.6 } = {}) {
  const { n, cell, span, data } = land.grid, flat = network.width / 2 + shoulder + cell;
  for (let j = 0; j < n; j += 1) for (let i = 0; i < n; i += 1) {
    const c = j * n + i, at = network.nearest(i * cell - span / 2, j * cell - span / 2);
    if (!at) continue;
    const beyond = Math.max(0, at.distance - flat), bed = at.y - 0.12 - Math.abs(at.across) * 0.004;
    const top = bed + beyond * cut;
    if (data[c] > top) data[c] = top;
    else if (!at.bridge && Number.isNaN(land.wetLevel[c]) && data[c] < bed - beyond * fill) data[c] = bed - beyond * fill;
  }
  return land;
}

/* Twelve metres of two-lane road: grain, wheel tracks, edge lines and a broken middle line. */
function roadnetPicture(THREE, marked) {
  const canvas = Object.assign(globalThis.document.createElement('canvas'), { width: 256, height: 512 }), g = canvas.getContext('2d'), random = terraRandom(marked ? 5 : 9);
  g.fillStyle = '#4a4b4f'; g.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 9000; i += 1) { const v = 40 + random() * 70; g.fillStyle = `rgba(${v},${v},${v + 4},.5)`; g.fillRect(random() * 256, random() * 512, 2, 2); }
  if (marked) {
    g.fillStyle = 'rgba(20,20,22,.18)';
    for (const x of [44, 92, 148, 196]) g.fillRect(x, 0, 18, 512);
    g.fillStyle = '#d9d8d0'; g.fillRect(10, 0, 6, 512); g.fillRect(240, 0, 6, 512);
    g.fillStyle = '#e0b33c'; g.fillRect(125, 40, 6, 200);
  }
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 8; map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

/** The drawn road: tarmac with markings, gravel shoulders, junction patches, bridge decks, piers and rails. */
function roadnetMeshes(THREE, network, land) {
  const group = new THREE.Group(), half = network.width / 2;
  const tar = new THREE.MeshStandardMaterial({ map: roadnetPicture(THREE, true), roughness: 0.86 });
  const plain = new THREE.MeshStandardMaterial({ map: roadnetPicture(THREE, false), roughness: 0.86, polygonOffset: true, polygonOffsetFactor: -2 });
  const gravel = new THREE.MeshStandardMaterial({ color: '#7c7264', roughness: 1, side: THREE.DoubleSide });
  const concrete = new THREE.MeshStandardMaterial({ color: '#b4b1a8', roughness: 0.9 });
  const add = (geometry, material, cast = false) => { const mesh = new THREE.Mesh(geometry, material); mesh.receiveShadow = true; mesh.castShadow = cast; group.add(mesh); return mesh; };
  /* A strip along a road between two sides given as [across, down]. */
  const strip = (points, a, b) => {
    const position = [], uv = [], index = [];
    points.forEach((p, i) => {
      for (const [out, down] of [a, b]) position.push(p.x + p.tz * out, p.y + p.bank * out - down, p.z - p.tx * out);
      uv.push(0, p.s / 12, 1, p.s / 12);
      if (i) { const v = i * 2 - 2; index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals();
    return g;
  };
  const piers = [], posts = [];
  for (const road of network.roads) {
    add(strip(road.points, [half, -0.03], [-half, -0.03]), tar);
    add(strip(road.points, [half + 1.2, 0.3], [half, -0.02]), gravel);
    add(strip(road.points, [-half, -0.02], [-half - 1.2, 0.3]), gravel);
    let run = [];
    const flush = () => {
      if (run.length > 1) {
        for (const side of [1, -1]) {
          add(strip(run, [side * (half + 0.5), -1], [side * (half + 0.5), 0.9]), gravel).material = concrete;
          add(strip(run, [side * (half + 0.5), -1.02], [side * (half + 0.75), -1.02]), concrete, true);
        }
        add(strip(run, [half + 0.6, 0.9], [-half - 0.6, 0.9]), concrete, true);
      }
      run = [];
    };
    road.points.forEach((p, i) => {
      if (!p.bridge) { flush(); return; }
      run.push(p);
      if (land && i % 7 === 3) piers.push([p, land.height(p.x, p.z)]);
      for (const side of [1, -1]) posts.push([p, side * (half + 0.6)]);
    });
    flush();
  }
  concrete.side = THREE.DoubleSide;
  for (const junction of network.junctions) {
    if (junction.roads.length < 3) continue;
    // The patch is the outline through both kerbs of every road a little way out from the meeting point.
    const rim = [];
    for (const id of junction.roads) {
      const road = network.roads[id], out = network.junctions[road.from] === junction ? road.points : [...road.points].reverse();
      const p = out[Math.min(out.length - 1, Math.max(1, Math.round(junction.radius / (out.length > 1 ? Math.abs(out[1].s - out[0].s) || 3 : 3))))];
      for (const side of [1, -1]) rim.push([p.x + p.tz * half * side, p.y, p.z - p.tx * half * side]);
    }
    rim.sort((a, b) => Math.atan2(a[2] - junction.z, a[0] - junction.x) - Math.atan2(b[2] - junction.z, b[0] - junction.x));
    const position = [junction.x, junction.y + 0.07, junction.z], uv = [junction.x / 8, junction.z / 12], index = [];
    rim.forEach(([x, y, z], i) => { position.push(x, y + 0.07, z); uv.push(x / 8, z / 12); index.push(0, ((i + 1) % rim.length) + 1, i + 1); });
    const patch = new THREE.BufferGeometry();
    patch.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); patch.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); patch.setIndex(index); patch.computeVertexNormals();
    add(patch, plain);
  }
  const thing = new THREE.Object3D();
  const many = (list, geometry, place) => {
    if (!list.length) return;
    const mesh = new THREE.InstancedMesh(geometry, concrete, list.length);
    list.forEach((item, i) => { place(item); thing.updateMatrix(); mesh.setMatrixAt(i, thing.matrix); });
    mesh.castShadow = true; group.add(mesh);
  };
  many(piers, new THREE.BoxGeometry(1.4, 1, 1.4), ([p, ground]) => { const top = p.y - 0.9, tall = Math.max(0.5, top - ground + 3); thing.position.set(p.x, top - tall / 2, p.z); thing.rotation.set(0, Math.atan2(p.tx, p.tz), 0); thing.scale.set(2.4, tall, 1); });
  many(posts, new THREE.BoxGeometry(0.16, 1, 0.16), ([p, out]) => { thing.position.set(p.x + p.tz * out, p.y + p.bank * out + 0.55, p.z - p.tx * out); thing.rotation.set(0, 0, 0); thing.scale.set(1, 1.1, 1); });
  return group;
}

export { roadnetPlan };
export { roadnetSpline, roadnetEarthworks, roadnetMeshes, roadnetLinks, roadnetGrade, roadnetChains };
