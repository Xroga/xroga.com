/**
 * A whole land worked out from a seed: moving plates that push up mountain ranges, weather that rains on the windward
 * side and leaves the far side dry, rivers that always find the sea, climates, and places to settle. Xroga's own
 * code, after the ideas of WorldEngine (MIT) and the kinds of noise in FastNoise2 (MIT).
 *
 * const world = planWorld({ seed: 7, span: 2000, height: 220 });
 * scene.add(world.mesh(THREE)); world.heightAt(x, z); world.biomeAt(x, z); world.sites; world.picture();
 */
const BIOMES = [
  ['sea', '#1f4f7a'], ['shallows', '#3f86a8'], ['beach', '#d9c795'], ['desert', '#d3ad6a'], ['savanna', '#a9a35a'], ['grassland', '#6e9a47'],
  ['forest', '#3d7038'], ['rainforest', '#245c2d'], ['taiga', '#40604c'], ['tundra', '#8d9280'], ['rock', '#77706a'], ['snow', '#eef2f5'], ['river', '#3b7fa8'],
];

/** Kinds of noise over a plane: smooth(x, y), layered, sharp ridges, cells (distance to the nearest point) and warped. */
function fieldNoise(seed = 1) {
  const hash = (x, y, k = 0) => { let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed + k, 1442695041); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
  const smooth = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j;
    const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10), dot = (a, b, du, dv) => { const g = hash(a, b) * Math.PI * 2; return Math.cos(g) * du + Math.sin(g) * dv; };
    const p = dot(i, j, u, v), q = dot(i + 1, j, u - 1, v), r = dot(i, j + 1, u, v - 1), s = dot(i + 1, j + 1, u - 1, v - 1), a = ease(u), b = ease(v);
    return (p + (q - p) * a) * (1 - b) * 1.41 + (r + (s - r) * a) * b * 1.41;
  };
  const layered = (x, y, octaves = 5, gain = 0.5) => { let sum = 0, size = 1, all = 0, f = 1; for (let o = 0; o < octaves; o += 1) { sum += smooth(x * f + o * 17.3, y * f - o * 9.1) * size; all += size; size *= gain; f *= 2.03; } return sum / all; };
  const ridged = (x, y, octaves = 5) => { let sum = 0, size = 0.5, f = 1, last = 1; for (let o = 0; o < octaves; o += 1) { let n = 1 - Math.abs(smooth(x * f + o * 5.7, y * f + o * 3.3)); n *= n; sum += n * size * last; last = n; size *= 0.5; f *= 2.1; } return sum; };
  const cells = (x, y) => {
    let first = 9, second = 9, id = 0, px = 0, py = 0;
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      const a = Math.floor(x) + dx, b = Math.floor(y) + dy, qx = a + hash(a, b, 1), qy = b + hash(a, b, 2), d = Math.hypot(qx - x, qy - y);
      if (d < first) { second = first; first = d; id = hash(a, b, 3); px = qx; py = qy; } else if (d < second) second = d;
    }
    return { near: first, edge: second - first, id, x: px, y: py };
  };
  const warped = (x, y, by = 1.2) => layered(x + layered(x + 5.2, y + 1.3, 3) * by, y + layered(x - 3.1, y + 7.9, 3) * by);
  return { smooth, layered, ridged, cells, warped, hash };
}

/* The cells in order of height from the edge inwards, each drained towards the neighbour it was reached from. */
function drainLand(heights, n) {
  const filled = Float32Array.from(heights), to = new Int32Array(n * n).fill(-1), seen = new Uint8Array(n * n), order = [];
  const heap = [];
  const push = (i) => { heap.push(i); let c = heap.length - 1; while (c) { const p = (c - 1) >> 1; if (filled[heap[p]] <= filled[heap[c]]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let c = 0; for (;;) { let m = c; for (const k of [c * 2 + 1, c * 2 + 2]) if (k < heap.length && filled[heap[k]] < filled[heap[m]]) m = k; if (m === c) break; [heap[m], heap[c]] = [heap[c], heap[m]]; c = m; } } return top; };
  for (let i = 0; i < n * n; i += 1) { const x = i % n, y = (i / n) | 0; if (!x || !y || x === n - 1 || y === n - 1) { seen[i] = 1; push(i); } }
  while (heap.length) {
    const i = pop(), x = i % n, y = (i / n) | 0;
    order.push(i);
    for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      const a = x + dx, b = y + dy, j = b * n + a;
      if (a < 0 || b < 0 || a >= n || b >= n || seen[j]) continue;
      seen[j] = 1; to[j] = i;
      // A hollow is filled just enough to run out again.
      if (filled[j] <= filled[i]) filled[j] = filled[i] + 1e-5;
      push(j);
    }
  }
  return { filled, to, order };
}

function planWorld({ seed = 1, size = 257, span = 2000, height = 200, sea = 0.42, plates = 9, mountains = 1, warmth = 0.5, wet = 0.5, wind = 1, island = 0.85, rivers = 1, settlements = 6 } = {}) {
  const n = size, noise = fieldNoise(seed), heights = new Float32Array(n * n);
  for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) {
    const u = x / (n - 1), v = y / (n - 1);
    const wu = u * plates ** 0.5 + noise.layered(u * 4, v * 4, 3) * 0.55, wv = v * plates ** 0.5 + noise.layered(u * 4 + 9, v * 4 - 4, 3) * 0.55;
    const plate = noise.cells(wu, wv);
    // Where two plates close on each other the land is thrown up in a range.
    const push = noise.hash(Math.floor(plate.id * 997), 3, 5) - 0.45;
    const range = Math.max(0, 1 - plate.edge * 3.2) * Math.max(0, push + 0.25) * mountains;
    let h = 0.46 + noise.warped(u * 3.1, v * 3.1, 1.1) * 0.55 + (plate.id - 0.5) * 0.14 + range * (0.25 + noise.ridged(u * 8, v * 8, 4) * 0.6);
    const edge = Math.hypot(u - 0.5, v - 0.5) * 2;
    h -= island * Math.max(0, edge - 0.55) ** 2 * 2.6;
    heights[y * n + x] = h;
  }
  let top = -Infinity, low = Infinity;
  for (const h of heights) { top = Math.max(top, h); low = Math.min(low, h); }
  // The sea covers the share of the land asked for.
  const sorted = Float32Array.from(heights).sort(), level = sorted[Math.floor(sea * (sorted.length - 1))];
  for (let i = 0; i < heights.length; i += 1) {
    const h = heights[i];
    // Lowlands are broad and peaks steep, as worn land is.
    heights[i] = h > level ? ((h - level) / (top - level || 1)) ** 1.6 : -((level - h) / (level - low || 1)) * 0.35;
  }
  // Loose rock slides off the steepest points, as it does on real slopes.
  const steepest = (height > 0 ? (span / (n - 1)) * 1.1 : 1) / height;
  for (let round = 0; round < 24; round += 1) for (let y = 1; y < n - 1; y += 1) for (let x = 1; x < n - 1; x += 1) {
    const i = y * n + x;
    for (const j of [i - 1, i + 1, i - n, i + n]) { const extra = heights[i] - heights[j] - steepest; if (extra > 0) { heights[i] -= extra * 0.2; heights[j] += extra * 0.2; } }
  }
  const { to, order } = drainLand(heights, n);

  // Weather: air picks up water over the sea and lets it go as it is pushed uphill.
  const moisture = new Float32Array(n * n), temperature = new Float32Array(n * n);
  for (let y = 0; y < n; y += 1) {
    let carried = 0.7 * wet * 2;
    for (let s = 0; s < n; s += 1) {
      const x = wind >= 0 ? s : n - 1 - s, i = y * n + x, h = heights[i];
      if (h <= 0) carried = Math.min(1.2, carried + 0.02);
      const before = s ? heights[i - Math.sign(wind || 1)] : h, climb = Math.max(0, h - before);
      const rain = carried * Math.min(0.5, 0.004 + climb * 2.4);
      carried -= rain;
      moisture[i] = Math.min(1, wet * 0.5 + carried * 0.45 + rain * 6 + noise.layered(x / 40, y / 40, 4) * 0.3);
      temperature[i] = Math.max(0, Math.min(1, warmth + 0.42 - Math.abs(y / (n - 1) - 0.72) * 0.85 - Math.max(0, h) * 0.75 + noise.layered(x / 55 + 30, y / 55, 3) * 0.12));
    }
  }

  // Rivers: water gathered from everything that drains through a cell.
  const flow = new Float32Array(n * n);
  for (let k = order.length - 1; k >= 0; k -= 1) { const i = order[k]; flow[i] += 0.3 + moisture[i]; if (to[i] >= 0) flow[to[i]] += flow[i]; }
  const needed = (n * n) / (260 * Math.max(0.05, rivers));
  const river = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i += 1) if (heights[i] > 0 && flow[i] > needed) river[i] = 1;
  // A river bed lies below its banks and only ever falls towards the sea.
  for (const i of order) if (river[i]) heights[i] = Math.max(0.0008, Math.min(heights[i] - 0.006, to[i] >= 0 && heights[to[i]] > 0 ? Math.max(heights[to[i]] + 0.0001, heights[i] - 0.012) : heights[i] - 0.006));

  const biome = new Uint8Array(n * n);
  const id = Object.fromEntries(BIOMES.map(([name], i) => [name, i]));
  const slopeAt = (x, y) => Math.hypot(heights[y * n + Math.min(n - 1, x + 1)] - heights[y * n + Math.max(0, x - 1)], heights[Math.min(n - 1, y + 1) * n + x] - heights[Math.max(0, y - 1) * n + x]) * height / (2 * span / (n - 1));
  for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) {
    const i = y * n + x, h = heights[i], t = temperature[i], m = moisture[i];
    let b;
    if (h <= 0) b = h > -0.03 ? id.shallows : id.sea;
    else if (river[i]) b = id.river;
    else if (h * height < span * 0.0018 && slopeAt(x, y) < 0.35) b = id.beach;
    else if (t < 0.18 || h > 0.72) b = id.snow;
    else if (slopeAt(x, y) > 0.85 || h > 0.55) b = id.rock;
    else if (t < 0.3) b = id.tundra;
    else if (t < 0.45) b = m > 0.4 ? id.taiga : id.grassland;
    else if (t > 0.66) b = m < 0.3 ? id.desert : m < 0.5 ? id.savanna : m > 0.72 ? id.rainforest : id.forest;
    else b = m < 0.24 ? id.savanna : m < 0.55 ? id.grassland : id.forest;
    biome[i] = b;
  }

  const cell = span / (n - 1);
  const spot = (i) => ({ x: (i % n) * cell - span / 2, z: ((i / n) | 0) * cell - span / 2, y: Math.max(0, heights[i]) * height });
  // Towns: level, dry, temperate, near water, and well apart.
  const scored = [];
  for (let y = 4; y < n - 4; y += 3) for (let x = 4; x < n - 4; x += 3) {
    const i = y * n + x;
    if (heights[i] <= 0 || river[i] || slopeAt(x, y) > 0.25) continue;
    let water = 0;
    for (let d = 2; d <= 6; d += 2) for (const j of [i - d, i + d, i - d * n, i + d * n]) if (river[j]) water += 2; else if (heights[j] <= 0) water += 1;
    scored.push([Math.min(6, water) * 0.5 + 1 - Math.abs(temperature[i] - 0.55) * 2 - heights[i] * 1.5 + noise.hash(x, y, 9) * 0.5, i]);
  }
  scored.sort((a, b) => b[0] - a[0]);
  const sites = [];
  for (const [, i] of scored) { if (sites.length >= settlements) break; const s = spot(i); if (sites.every((o) => Math.hypot(o.x - s.x, o.z - s.z) > span / (settlements ** 0.5 + 2))) sites.push({ ...s, biome: BIOMES[biome[i]][0] }); }

  const sample = (grid, x, z) => {
    const u = Math.max(0, Math.min(n - 1.001, (x + span / 2) / cell)), v = Math.max(0, Math.min(n - 1.001, (z + span / 2) / cell)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * n + i;
    // The same two triangles as the mesh, so that feet meet the ground drawn.
    return a + b <= 1 ? grid[k] + (grid[k + 1] - grid[k]) * a + (grid[k + n] - grid[k]) * b : grid[k + n + 1] + (grid[k + n] - grid[k + n + 1]) * (1 - a) + (grid[k + 1] - grid[k + n + 1]) * (1 - b);
  };
  const colourOf = (i, x, y) => {
    const hex = BIOMES[biome[i]][1], shade = 0.9 + noise.layered(x / 3.1, y / 3.1, 3) * 0.28 + noise.hash(x, y, 4) * 0.06;
    return [1, 3, 5].map((k) => Math.min(255, parseInt(hex.slice(k, k + 2), 16) * shade));
  };

  return {
    size: n, span, height, heights, temperature, moisture, river, biome, sites, noise,
    heightAt: (x, z) => sample(heights, x, z) * height,
    biomeAt(x, z) { const i = Math.round(Math.max(0, Math.min(n - 1, (z + span / 2) / cell))) * n + Math.round(Math.max(0, Math.min(n - 1, (x + span / 2) / cell))); return BIOMES[biome[i]][0]; },
    /** Places of one climate, for planting and for animals: scatter('forest', 4000) gives [{ x, y, z }]. */
    scatter(name, count, from = 1) {
      const want = id[name], cellsOf = [];
      for (let i = 0; i < n * n; i += 1) if (biome[i] === want) cellsOf.push(i);
      let s = from * 7919 + 17; const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
      return cellsOf.length ? Array.from({ length: count }, () => { const i = cellsOf[Math.floor(random() * cellsOf.length)], p = spot(i), x = p.x + (random() - 0.5) * cell, z = p.z + (random() - 0.5) * cell; return { x, z, y: sample(heights, x, z) * height }; }) : [];
    },
    /** A canvas of the land from above, for a map screen or the small map. */
    picture() {
      const canvas = document.createElement('canvas'); canvas.width = canvas.height = n;
      const g = canvas.getContext('2d'), img = g.createImageData(n, n);
      for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) {
        const i = y * n + x, light = heights[i] > 0 ? 1 + Math.max(-0.4, Math.min(0.4, (heights[i] - heights[Math.max(0, i - n - 1)]) * height / cell)) : 1;
        const c = colourOf(i, x, y);
        for (let k = 0; k < 3; k += 1) img.data[i * 4 + k] = Math.min(255, c[k] * light);
        img.data[i * 4 + 3] = 255;
      }
      g.putImageData(img, 0, 0);
      return canvas;
    },
    /** The ground as one mesh, coloured by climate, with a water surface at sea level. */
    mesh(THREE, { water = true, roughness = 0.95 } = {}) {
      const position = new Float32Array(n * n * 3), colour = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), index = [], c = new THREE.Color();
      for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) {
        const i = y * n + x, rgb = colourOf(i, x, y);
        position.set([x * cell - span / 2, heights[i] * height, y * cell - span / 2], i * 3);
        c.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
        colour.set([c.r, c.g, c.b], i * 3);
        uv.set([x / (n - 1), y / (n - 1)], i * 2);
        if (x < n - 1 && y < n - 1) index.push(i, i + n, i + 1, i + 1, i + n, i + n + 1);
      }
      const shape = new THREE.BufferGeometry();
      shape.setAttribute('position', new THREE.BufferAttribute(position, 3));
      shape.setAttribute('color', new THREE.BufferAttribute(colour, 3));
      shape.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      shape.setIndex(index);
      shape.computeVertexNormals();
      const group = new THREE.Group(), ground = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ vertexColors: true, roughness }));
      ground.receiveShadow = true; ground.name = 'ground'; group.add(ground);
      if (water) {
        const surface = new THREE.Mesh(new THREE.PlaneGeometry(span * 3, span * 3), new THREE.MeshStandardMaterial({ color: '#2a6a93', roughness: 0.12, metalness: 0.25, transparent: true, opacity: 0.82 }));
        surface.rotation.x = -Math.PI / 2; surface.name = 'water'; group.add(surface);
      }
      return group;
    },
  };
}

/* The map tile a place falls in, and where within it. */
function tileOf(lat, lon, zoom) {
  const n = 2 ** zoom, rad = (lat * Math.PI) / 180;
  return { x: ((lon + 180) / 360) * n, y: ((1 - Math.asinh(Math.tan(rad)) / Math.PI) / 2) * n };
}

/**
 * The ground of a real place, from open elevation tiles (AWS Terrain Tiles; credit "Terrain: Mapzen, AWS Open Data"
 * on screen): const land = await realLand(THREE, { lat: 45.976, lon: 7.658, span: 8000 }); scene.add(land.mesh);
 * land.heightAt(x, z). North is -z, one unit is one metre, and the middle of the land is at the place asked for.
 */
async function realLand(THREE, { lat, lon, span = 6000, size = 257, exaggerate = 1, colour, tiles = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/' } = {}) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85) throw new Error('realLand needs lat between -85 and 85, and lon');
  const metresAcross = 40075016 * Math.cos((lat * Math.PI) / 180);
  const zoom = Math.max(1, Math.min(14, Math.round(Math.log2((metresAcross * (size - 1)) / (span * 256)))));
  const middle = tileOf(lat, lon, zoom), half = (span / metresAcross) * 2 ** zoom / 2;
  const x0 = Math.floor(middle.x - half), x1 = Math.floor(middle.x + half), y0 = Math.floor(middle.y - half), y1 = Math.floor(middle.y + half);
  const sheet = document.createElement('canvas'); sheet.width = (x1 - x0 + 1) * 256; sheet.height = (y1 - y0 + 1) * 256;
  const g = sheet.getContext('2d', { willReadFrequently: true }), wait = [];
  for (let x = x0; x <= x1; x += 1) for (let y = y0; y <= y1; y += 1) wait.push(new Promise((done, fail) => {
    const image = new Image(); image.crossOrigin = 'anonymous';
    image.onload = () => { g.drawImage(image, (x - x0) * 256, (y - y0) * 256); done(); };
    image.onerror = () => fail(new Error('elevation tile ' + zoom + '/' + x + '/' + y + ' could not be had'));
    image.src = tiles + zoom + '/' + x + '/' + y + '.png';
  }));
  await Promise.all(wait);
  const data = g.getImageData(0, 0, sheet.width, sheet.height).data;
  const raw = (px, py) => { const i = (Math.max(0, Math.min(sheet.height - 1, py)) * sheet.width + Math.max(0, Math.min(sheet.width - 1, px))) * 4; return data[i] * 256 + data[i + 1] + data[i + 2] / 256 - 32768; };
  const heights = new Float32Array(size * size);
  for (let j = 0; j < size; j += 1) for (let i = 0; i < size; i += 1) {
    const px = (middle.x - half + (i / (size - 1)) * half * 2 - x0) * 256, py = (middle.y - half + (j / (size - 1)) * half * 2 - y0) * 256;
    const a = Math.floor(px), b = Math.floor(py), u = px - a, v = py - b;
    heights[j * size + i] = (raw(a, b) * (1 - u) + raw(a + 1, b) * u) * (1 - v) + (raw(a, b + 1) * (1 - u) + raw(a + 1, b + 1) * u) * v;
  }
  const low = heights.reduce((m, h) => Math.min(m, h), Infinity), high = heights.reduce((m, h) => Math.max(m, h), -Infinity);
  const floor = Math.max(0, low), cell = span / (size - 1);
  for (let i = 0; i < heights.length; i += 1) heights[i] = (heights[i] - floor) * exaggerate;
  const position = new Float32Array(size * size * 3), tint = new Float32Array(size * size * 3), uv = new Float32Array(size * size * 2), index = [];
  for (let j = 0; j < size; j += 1) for (let i = 0; i < size; i += 1) {
    const k = j * size + i;
    position.set([i * cell - span / 2, heights[k], j * cell - span / 2], k * 3);
    uv.set([i / (size - 1), 1 - j / (size - 1)], k * 2);
    if (i < size - 1 && j < size - 1) index.push(k, k + size, k + 1, k + 1, k + size, k + size + 1);
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.BufferAttribute(position, 3));
  shape.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  shape.setIndex(index);
  shape.computeVertexNormals();
  const normal = shape.attributes.normal, c = new THREE.Color();
  for (let k = 0; k < size * size; k += 1) {
    const real = heights[k] / exaggerate + floor, steep = 1 - normal.getY(k), snow = 5300 - Math.abs(lat) * 48;
    c.set(colour ? colour(real, steep, lat) : real <= 0.5 ? '#2a5f86' : real > snow + steep * 1400 ? '#eef2f5' : steep > 0.18 ? '#776e66' : real > snow - 900 ? '#8b8a70' : '#557a3e');
    c.multiplyScalar(0.92 + (((k * 7919) % 101) / 101) * 0.16);
    tint.set([c.r, c.g, c.b], k * 3);
  }
  shape.setAttribute('color', new THREE.BufferAttribute(tint, 3));
  const mesh = new THREE.Mesh(shape, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  mesh.receiveShadow = mesh.castShadow = true; mesh.name = 'land';
  return {
    mesh, heights, size, span, zoom, lowest: low, highest: high, seaLevel: (0 - floor) * exaggerate,
    heightAt(x, z) {
      const u = Math.max(0, Math.min(size - 1.001, (x + span / 2) / cell)), v = Math.max(0, Math.min(size - 1.001, (z + span / 2) / cell)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * size + i;
      return a + b <= 1 ? heights[k] + (heights[k + 1] - heights[k]) * a + (heights[k + size] - heights[k]) * b : heights[k + size + 1] + (heights[k + size] - heights[k + size + 1]) * (1 - a) + (heights[k + 1] - heights[k + size + 1]) * (1 - b);
    },
  };
}

export { planWorld, realLand, tileOf, fieldNoise, drainLand, BIOMES };
