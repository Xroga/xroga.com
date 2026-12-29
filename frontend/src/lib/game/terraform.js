/*
 * Land shaped by water: a height field, raindrop and slumping erosion, mountains cut by their rivers, then rivers and
 * lakes that follow the finished ground. Numbers only (no three.js, no page), so what is drawn and what is felt agree.
 *
 * terraDroplets is a JavaScript port of Erosion.compute from SebLague/Hydraulic-Erosion (MIT):
 *   Copyright (c) 2019 Sebastian Lague
 * terraChaikin and the flood-then-trace way of finding rivers follow hydro.js and roadgen.js from
 * m-w-marker/heightmap-level-generator (MIT): Copyright (c) 2026 Michael Marker
 * Both under the MIT License: permission is granted, free of charge, to any person obtaining a copy of this software, to
 * deal in it without restriction, including the rights to use, copy, modify, merge, publish, distribute, sublicense and
 * sell copies, provided that the above copyright notice and this permission notice are included in all copies or
 * substantial portions of the software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND.
 *
 * The rest is Xroga's own: priority flood (Barnes 2014), the implicit stream power step (Braun and Willett 2013; the
 * law as used in H-Schott/StreamPowerErosion, MIT) and talus slumping are published methods written here.
 */

const terraClamp = (v, a, b) => Math.max(a, Math.min(b, v));
const terraEase = (a, b, t) => { const k = terraClamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const TERRA_AROUND = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];

/** The same numbers every time for one seed. */
function terraRandom(seed = 1) {
  let a = Math.floor(seed) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Smooth noise from -1 to 1. */
function terraNoise(x, y, seed = 1) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const lean = (i, j, dx, dy) => {
    let h = Math.imul((i + seed * 1013) | 0, 374761393) ^ Math.imul((j - seed * 571) | 0, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    const a = (((h ^ (h >>> 16)) >>> 0) / 4294967296) * Math.PI * 2;
    return Math.cos(a) * dx + Math.sin(a) * dy;
  };
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const top = lean(ix, iy, fx, fy) * (1 - u) + lean(ix + 1, iy, fx - 1, fy) * u;
  const low = lean(ix, iy + 1, fx, fy - 1) * (1 - u) + lean(ix + 1, iy + 1, fx - 1, fy - 1) * u;
  return (top * (1 - v) + low * v) * 1.41;
}

/* Layers of noise; ridged makes sharp crests. */
function terraLayers(x, y, seed, octaves = 6, ridged = false) {
  let sum = 0, high = 0.5, fine = 1, total = 0, gate = 1;
  for (let o = 0; o < octaves; o += 1) {
    let n = terraNoise(x * fine, y * fine, seed + o * 17);
    if (ridged) { n = 1 - Math.abs(n); n *= n * gate; gate = terraClamp(n * 1.8, 0, 1); }
    sum += n * high; total += high; high *= 0.5; fine *= 2.03;
  }
  return sum / total;
}

/** A square height field centred on the origin: n by n heights over span metres. */
function terraGrid(n = 257, span = 800) {
  return { n, span, cell: span / (n - 1), data: new Float32Array(n * n) };
}

/* Height at a place, on the same two triangles per square that the drawn mesh has. */
function terraHeightAt(grid, x, z) {
  const { n, cell, span, data } = grid;
  const fx = terraClamp((x + span / 2) / cell, 0, n - 1.000001), fz = terraClamp((z + span / 2) / cell, 0, n - 1.000001);
  const ix = Math.floor(fx), iz = Math.floor(fz), u = fx - ix, v = fz - iz, i = iz * n + ix;
  if (u + v <= 1) return data[i] + (data[i + 1] - data[i]) * u + (data[i + n] - data[i]) * v;
  return data[i + n + 1] + (data[i + n] - data[i + n + 1]) * (1 - u) + (data[i + 1] - data[i + n + 1]) * (1 - v);
}

/** How steep the ground is at a place: metres up for each metre along. */
function terraSlopeAt(grid, x, z) {
  const e = grid.cell;
  return Math.hypot(terraHeightAt(grid, x + e, z) - terraHeightAt(grid, x - e, z), terraHeightAt(grid, x, z + e) - terraHeightAt(grid, x, z - e)) / (2 * e);
}

/** Raw land before water has worked on it. kind: 'mountains', 'hills', 'valley', 'canyon', 'islands' or 'dunes'. */
function terraShape(grid, { kind = 'hills', seed = 1, height } = {}) {
  const { n, data } = grid;
  const high = height ?? { mountains: 190, hills: 60, valley: 120, canyon: 90, islands: 80, dunes: 24 }[kind] ?? 60;
  for (let j = 0; j < n; j += 1) for (let i = 0; i < n; i += 1) {
    const u = i / (n - 1), v = j / (n - 1);
    const x = u * 3.2 + terraLayers(u * 4, v * 4, seed + 101, 4) * 0.5, y = v * 3.2 + terraLayers(u * 4, v * 4, seed + 202, 4) * 0.5;
    let h;
    if (kind === 'mountains') h = terraLayers(x, y, seed, 7, true) ** 1.25 * terraClamp(0.75 + terraLayers(x * 0.6, y * 0.6, seed + 9, 3), 0.15, 1.3);
    else if (kind === 'valley') { const off = Math.abs(u - 0.5 - terraLayers(v * 2.4, 0.3, seed + 5, 3) * 0.3); h = terraEase(0.04, 0.42, off) * (0.55 + terraLayers(x, y, seed, 6, true) * 0.6) + terraLayers(x, y, seed + 3, 5) * 0.08 + 0.12 - v * 0.08; }
    else if (kind === 'canyon') { const t = terraLayers(x * 0.9, y * 0.9, seed, 6) * 1.3 + 0.55, step = Math.floor(t * 4) / 4; h = step + terraEase(0.6, 0.95, t * 4 - Math.floor(t * 4)) / 4 + terraLayers(x * 6, y * 6, seed + 4, 3) * 0.02; }
    else if (kind === 'islands') h = terraLayers(x, y, seed, 6) * 0.9 + 0.3 - Math.hypot(u - 0.5, v - 0.5) * 1.1;
    else if (kind === 'dunes') { const w = (u * 9 + terraLayers(x, y, seed, 3) * 2.2) % 1; h = (w < 0.7 ? w / 0.7 : (1 - w) / 0.3) * (0.6 + terraLayers(x * 2, y * 2, seed + 7, 3)) + 0.2; }
    else h = terraLayers(x, y, seed, 6) * 0.95 + 0.45;
    data[j * n + i] = h * high;
  }
  return grid;
}

/* Droplets of rain: each runs downhill, digs where it is fast and drops what it carries where it slows. */
function terraDroplets(grid, { drops, seed = 1, radius = 3, lifetime = 30, inertia = 0.05, capacity = 4, least = 0.01, erode = 0.3, deposit = 0.3, evaporate = 0.012, gravity = 4 } = {}) {
  const { n, data } = grid, random = terraRandom(seed + 31), count = drops ?? Math.round(n * n * 0.6);
  let low = Infinity, top = -Infinity;
  for (const v of data) { low = Math.min(low, v); top = Math.max(top, v); }
  const relief = top - low || 1, map = Float64Array.from(data, (v) => (v - low) / relief);
  const offsets = [], weights = [], steps = [];
  let total = 0;
  for (let y = -radius; y <= radius; y += 1) for (let x = -radius; x <= radius; x += 1) {
    const w = 1 - Math.hypot(x, y) / radius;
    if (w > 0) { offsets.push(x); steps.push(y); weights.push(w); total += w; }
  }
  let h = 0, gx = 0, gy = 0;
  const look = (px, py) => {
    const ix = px | 0, iy = py | 0, x = px - ix, y = py - iy, i = iy * n + ix, a = map[i], b = map[i + 1], c = map[i + n], d = map[i + n + 1];
    gx = (b - a) * (1 - y) + (d - c) * y; gy = (c - a) * (1 - x) + (d - b) * x;
    h = a * (1 - x) * (1 - y) + b * x * (1 - y) + c * (1 - x) * y + d * x * y;
  };
  for (let k = 0; k < count; k += 1) {
    let x = random() * (n - 2), y = random() * (n - 2), dx = 0, dy = 0, speed = 1, water = 1, carried = 0;
    for (let step = 0; step < lifetime; step += 1) {
      const ix = x | 0, iy = y | 0, i = iy * n + ix, u = x - ix, v = y - iy;
      look(x, y);
      const before = h;
      dx = dx * inertia - gx * (1 - inertia); dy = dy * inertia - gy * (1 - inertia);
      const len = Math.hypot(dx, dy);
      if (len < 1e-12) break;
      dx /= len; dy /= len; x += dx; y += dy;
      if (x < 0 || y < 0 || x >= n - 1 || y >= n - 1) break;
      look(x, y);
      const fall = h - before, room = Math.max(-fall * speed * water * capacity, least);
      if (carried > room || fall > 0) {
        const amount = fall > 0 ? Math.min(fall, carried) : (carried - room) * deposit;
        carried -= amount;
        map[i] += amount * (1 - u) * (1 - v); map[i + 1] += amount * u * (1 - v); map[i + n] += amount * (1 - u) * v; map[i + n + 1] += amount * u * v;
      } else {
        const amount = Math.min((room - carried) * erode, -fall);
        for (let b = 0; b < offsets.length; b += 1) {
          const bx = ix + offsets[b], by = iy + steps[b];
          if (bx < 0 || by < 0 || bx >= n || by >= n) continue;
          const take = Math.min(map[by * n + bx], (amount * weights[b]) / total);
          map[by * n + bx] -= take; carried += take;
        }
      }
      speed = Math.sqrt(Math.max(0, speed * speed - fall * gravity));
      water *= 1 - evaporate;
    }
  }
  for (let i = 0; i < map.length; i += 1) data[i] = map[i] * relief + low;
  return grid;
}

/** Slumping: where the ground is steeper than talus degrees, soil slides to the lower neighbours. */
function terraThermal(grid, { talus = 40, passes = 20, rate = 0.5 } = {}) {
  const { n, data, cell } = grid, limit = Math.tan((talus * Math.PI) / 180) * cell, moved = new Float32Array(n * n);
  const step = TERRA_AROUND.map(([x, y]) => y * n + x), allow = TERRA_AROUND.map(([x, y]) => limit * (x && y ? Math.SQRT2 : 1)), over = new Float64Array(8);
  for (let p = 0; p < passes; p += 1) {
    moved.fill(0);
    for (let j = 1; j < n - 1; j += 1) for (let i = 1; i < n - 1; i += 1) {
      const c = j * n + i, high = data[c];
      let sum = 0, most = 0;
      for (let k = 0; k < 8; k += 1) {
        const extra = high - data[c + step[k]] - allow[k];
        if (extra > 0) { over[k] = extra; sum += extra; if (extra > most) most = extra; } else over[k] = 0;
      }
      if (!sum) continue;
      const give = most * rate * 0.5;
      moved[c] -= give;
      for (let k = 0; k < 8; k += 1) if (over[k]) moved[c + step[k]] += (give * over[k]) / sum;
    }
    for (let i = 0; i < data.length; i += 1) data[i] += moved[i];
  }
  return grid;
}

/**
 * Where water goes: every hollow filled to its spill point, each cell pointed to the next one down (parent), the order
 * from the outlets upwards, and the ground in square metres draining through each cell (area). The edge and anything
 * under sea are outlets.
 */
function terraDrainage(grid, { sea = -Infinity } = {}) {
  const { n, data, cell } = grid, size = n * n;
  const filled = Float32Array.from(data), parent = new Int32Array(size).fill(-1), order = new Int32Array(size), seen = new Uint8Array(size);
  const heap = [];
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
  for (let i = 0; i < size; i += 1) {
    const x = i % n, y = (i / n) | 0;
    if (x === 0 || y === 0 || x === n - 1 || y === n - 1 || data[i] < sea) { seen[i] = 1; push(data[i], i); }
  }
  let count = 0;
  while (heap.length) {
    const c = pop(), x = c % n, y = (c / n) | 0;
    order[count++] = c;
    for (const [dx, dy] of TERRA_AROUND) {
      const a = x + dx, b = y + dy, v = b * n + a;
      if (a < 0 || b < 0 || a >= n || b >= n || seen[v]) continue;
      seen[v] = 1; filled[v] = Math.max(data[v], filled[c]); parent[v] = c; push(filled[v], v);
    }
  }
  const area = new Float64Array(size).fill(cell * cell);
  for (let k = count - 1; k >= 0; k -= 1) if (parent[order[k]] >= 0) area[parent[order[k]]] += area[order[k]];
  return { filled, parent, order, area };
}

/** Mountains cut by their own rivers: valleys that branch, ridges between them. strength is how fast rivers cut. */
function terraStreamPower(grid, { steps = 6, strength = 0.012, uplift = 0.6, smooth = 0.08, sea = -Infinity } = {}) {
  const { n, data, cell } = grid;
  for (let s = 0; s < steps; s += 1) {
    const { parent, order, area } = terraDrainage(grid, { sea });
    for (const c of order) {
      const down = parent[c];
      if (down < 0) continue;
      const far = Math.hypot((c % n) - (down % n), ((c / n) | 0) - ((down / n) | 0)) * cell;
      const cut = (strength * Math.sqrt(area[c]) * 10) / far;
      // Never below the place it drains to; a filled hollow keeps its floor.
      if (data[c] + uplift > data[down]) data[c] = (data[c] + uplift + cut * data[down]) / (1 + cut);
    }
    const before = Float32Array.from(data);
    for (let j = 1; j < n - 1; j += 1) for (let i = 1; i < n - 1; i += 1) {
      const c = j * n + i;
      data[c] += (before[c - 1] + before[c + 1] + before[c - n] + before[c + n] - 4 * before[c]) * smooth;
    }
  }
  return grid;
}

/** Cuts corners off a line of [x, y, z...] points, keeping both ends. */
function terraChaikin(points, times = 2) {
  let p = points;
  for (let k = 0; k < times; k += 1) {
    const out = [p[0]];
    for (let i = 0; i < p.length - 1; i += 1) {
      if (i > 0) out.push(p[i].map((v, d) => v * 0.75 + p[i + 1][d] * 0.25));
      if (i < p.length - 2) out.push(p[i].map((v, d) => v * 0.25 + p[i + 1][d] * 0.75));
    }
    out.push(p[p.length - 1]);
    p = out;
  }
  return p;
}

/**
 * Rivers and lakes on finished ground. catchment: square metres that must drain into a place before it is a river.
 * Gives rivers as lines of [x, waterLevel, z, width] from source to mouth, and lakes as the water level of each cell
 * (NaN where dry). A river surface never rises on its way down.
 */
function terraRivers(grid, { catchment, width = 9, sea = -Infinity, most = 8, lakeArea = 900, lakeShare = 0.035 } = {}) {
  const { n, data, cell, span } = grid, size = n * n;
  const need = catchment ?? span * span * 0.025;
  const { filled, parent, area } = terraDrainage(grid, { sea });
  const lakes = new Float32Array(size).fill(NaN);
  const done = new Uint8Array(size);
  const sunk = (i) => filled[i] - data[i] > 0.05 && filled[i] > sea;
  for (let s = 0; s < size; s += 1) {
    if (done[s] || !sunk(s)) continue;
    const stack = [s], cells = [];
    let deep = 0;
    done[s] = 1;
    while (stack.length) {
      const c = stack.pop(), x = c % n, y = (c / n) | 0;
      cells.push(c); deep = Math.max(deep, filled[c] - data[c]);
      for (const [dx, dy] of TERRA_AROUND) {
        const a = x + dx, b = y + dy, v = b * n + a;
        if (a >= 0 && b >= 0 && a < n && b < n && !done[v] && sunk(v)) { done[v] = 1; stack.push(v); }
      }
    }
    let level = filled[s];
    // A basin too wide for the map holds only as much water as lakeShare allows; its river then cuts a way out.
    const most2 = Math.floor(size * lakeShare);
    if (cells.length > most2) {
      level = Math.min(level, cells.map((c) => data[c]).sort((a, b) => a - b)[most2]);
      for (const c of cells) filled[c] = Math.max(data[c], level);
    }
    if (cells.length * cell * cell >= lakeArea && deep > 1) for (const c of cells) if (data[c] < level) lakes[c] = level;
  }
  const wet = (i) => i >= 0 && area[i] >= need && data[i] >= sea;
  const main = new Int32Array(size).fill(-1);
  let largest = need;
  for (let i = 0; i < size; i += 1) {
    if (!wet(i)) continue;
    largest = Math.max(largest, area[i]);
    const down = parent[i];
    if (wet(down) && (main[down] < 0 || area[i] > area[main[down]])) main[down] = i;
  }
  const starts = [];
  for (let i = 0; i < size; i += 1) if (wet(i) && (!wet(parent[i]) || main[parent[i]] !== i)) starts.push(i);
  starts.sort((a, b) => area[b] - area[a] || a - b);
  const rivers = [];
  for (const start of starts) {
    if (rivers.length >= most) break;
    const chain = [];
    for (let c = start; c >= 0; c = main[c]) chain.push(c);
    if (chain.length < 14) continue;
    chain.reverse();
    if (parent[start] >= 0) chain.push(parent[start]);
    const rough = chain.map((c, k) => {
      const own = area[chain[Math.min(k, chain.length - 2)]];
      return [(c % n) * cell - span / 2, filled[c], ((c / n) | 0) * cell - span / 2, 2.5 + (width - 2.5) * Math.sqrt(terraClamp((own - need) / (largest - need || 1), 0, 1))];
    });
    let level = Infinity;
    rivers.push(terraChaikin(rough.filter((_, k) => k % 5 === 0 || k === rough.length - 1), 3).map((p) => { level = Math.min(level, p[1]); return [p[0], level, p[2], p[3]]; }));
  }
  return { rivers, lakes, filled, area };
}

/** Digs each river its bed and banks into the ground, and marks every wet cell with its water level. */
function terraCarveRivers(grid, water, { depth = 1.6, bank = 9 } = {}) {
  const { n, data, cell, span } = grid, level = new Float32Array(n * n).fill(NaN), target = new Float32Array(n * n).fill(Infinity);
  for (const river of water.rivers) for (let k = 0; k + 1 < river.length; k += 1) {
    const [ax, ay, az, aw] = river[k], [bx, by, bz, bw] = river[k + 1], dx = bx - ax, dz = bz - az, reach = Math.max(aw, bw) / 2 + bank;
    const from = (v) => terraClamp(Math.floor((v - reach + span / 2) / cell), 0, n - 1), to = (v) => terraClamp(Math.ceil((v + reach + span / 2) / cell), 0, n - 1);
    for (let j = from(Math.min(az, bz)); j <= to(Math.max(az, bz)); j += 1) for (let i = from(Math.min(ax, bx)); i <= to(Math.max(ax, bx)); i += 1) {
      const x = i * cell - span / 2, z = j * cell - span / 2, t = terraClamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const far = Math.hypot(x - ax - dx * t, z - az - dz * t), half = (aw + (bw - aw) * t) / 2, top = ay + (by - ay) * t, c = j * n + i;
      if (far > half + bank) continue;
      // Bed inside the channel, then a bank that climbs back to the ground.
      const floor = far <= half ? top - depth * (1 - (far / (half + 0.001)) ** 2 * 0.7) : top - depth * 0.3 + terraEase(half, half + bank, far) * (depth * 0.3 + Math.max(0, data[c] - top));
      target[c] = Math.min(target[c], floor);
      if (far <= half + cell) level[c] = Number.isNaN(level[c]) ? top : Math.min(level[c], top);
    }
  }
  for (let i = 0; i < data.length; i += 1) if (target[i] < data[i]) data[i] = target[i];
  for (let i = 0; i < data.length; i += 1) if (!Number.isNaN(water.lakes[i])) level[i] = water.lakes[i];
  return level;
}

/**
 * The whole of it: shape, river cutting, rain, slumping, then rivers and lakes. Gives { grid, sea, rivers, lakes,
 * wetLevel, height(x, z), slope(x, z), waterAt(x, z) (water level there, or null) }.
 */
function terraLand({ seed = 1, kind = 'hills', size = 800, detail = 257, height, sea, erosion = 1, rivers = true } = {}) {
  const grid = terraShape(terraGrid(detail, size), { kind, seed, height });
  const level = sea ?? (kind === 'islands' ? 6 : -Infinity);
  if (erosion > 0) {
    if (kind === 'mountains' || kind === 'valley') terraStreamPower(grid, { steps: Math.round(5 * erosion), strength: 0.006, uplift: 0.4, sea: level });
    if (kind !== 'dunes') terraDroplets(grid, { seed, drops: Math.round(detail * detail * erosion * 0.6) });
    terraThermal(grid, { talus: kind === 'canyon' ? 62 : kind === 'dunes' ? 32 : 42, passes: kind === 'canyon' ? 6 : 18 });
  }
  const water = rivers && kind !== 'dunes' ? terraRivers(grid, { sea: level, width: Math.max(6, size / 70) }) : { rivers: [], lakes: new Float32Array(grid.n * grid.n).fill(NaN) };
  const wetLevel = terraCarveRivers(grid, water);
  if (level > -Infinity) for (let i = 0; i < grid.data.length; i += 1) if (grid.data[i] < level) wetLevel[i] = Number.isNaN(wetLevel[i]) ? level : Math.max(level, wetLevel[i]);
  const at = (x, z) => terraClamp(Math.round((z + size / 2) / grid.cell), 0, grid.n - 1) * grid.n + terraClamp(Math.round((x + size / 2) / grid.cell), 0, grid.n - 1);
  return {
    grid, sea: level, rivers: water.rivers, lakes: water.lakes, wetLevel,
    height: (x, z) => terraHeightAt(grid, x, z),
    slope: (x, z) => terraSlopeAt(grid, x, z),
    waterAt: (x, z) => { const i = at(x, z), w = wetLevel[i]; return !Number.isNaN(w) && terraHeightAt(grid, x, z) < w ? w : null; },
  };
}

export { terraLand };
export { terraRandom, terraNoise, terraGrid, terraHeightAt, terraSlopeAt, terraShape, terraDroplets, terraThermal, terraDrainage, terraStreamPower, terraRivers, terraCarveRivers, terraChaikin, terraLayers };
