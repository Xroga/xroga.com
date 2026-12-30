/**
 * What makes a 3D game look less like blocks: Xroga's own code, no download. Surfaces with grain and relief made from
 * numbers, objects a place is filled with, equipment on people, and light. three.js is handed in.
 */

const SURFACES = {
  concrete: { a: [132, 130, 126], b: [96, 94, 92], rough: 0.92, relief: 1.4, speck: 0.35 },
  asphalt: { a: [62, 63, 66], b: [38, 39, 42], rough: 0.88, relief: 1.8, speck: 0.6 },
  ground: { a: [128, 106, 78], b: [82, 68, 50], rough: 1, relief: 2.6, speck: 0.45 },
  sand: { a: [196, 168, 120], b: [164, 136, 94], rough: 1, relief: 1.6, speck: 0.3 },
  grass: { a: [92, 116, 52], b: [50, 72, 32], rough: 1, relief: 2.4, speck: 0.55 },
  brick: { a: [152, 74, 52], b: [112, 52, 40], rough: 0.9, relief: 2.2, speck: 0.25, bricks: [4, 8] },
  wood: { a: [142, 102, 62], b: [96, 66, 40], rough: 0.75, relief: 1.2, speck: 0.15, grain: true, planks: 5 },
  metal: { a: [116, 122, 128], b: [86, 90, 96], rough: 0.42, metal: 0.85, relief: 0.6, speck: 0.2 },
  rust: { a: [138, 82, 48], b: [84, 60, 50], rough: 0.72, metal: 0.55, relief: 1.3, speck: 0.4 },
  fabric: { a: [104, 112, 84], b: [80, 88, 66], rough: 1, relief: 0.9, speck: 0.5 },
  marble: { a: [226, 222, 214], b: [138, 134, 132], rough: 0.18, relief: 0.2, speck: 0.08, pattern: 'veins', count: [3, 3] },
  stone: { a: [140, 134, 122], b: [88, 84, 78], rough: 0.95, relief: 2.6, speck: 0.35, pattern: 'cells', count: [5, 5], gap: 0.06 },
  tiles: { a: [214, 214, 208], b: [180, 182, 180], rough: 0.25, relief: 1.6, speck: 0.08, pattern: 'tiles', count: [4, 4], gap: 0.03, gapColour: [112, 112, 108] },
  leather: { a: [122, 78, 48], b: [86, 52, 32], rough: 0.6, relief: 1.1, speck: 0.2, pattern: 'cells', count: [22, 22], gap: 0.08 },
  scales: { a: [72, 128, 92], b: [34, 66, 52], rough: 0.45, metal: 0.25, relief: 2.4, speck: 0.15, pattern: 'scales', count: [10, 12] },
  plates: { a: [132, 140, 150], b: [96, 102, 112], rough: 0.38, metal: 0.85, relief: 1.6, speck: 0.12, pattern: 'hex', count: [6, 6], gap: 0.07 },
  carbon: { a: [52, 54, 58], b: [22, 23, 26], rough: 0.3, metal: 0.4, relief: 1.2, speck: 0.05, pattern: 'weave', count: [16, 16] },
  lava: { a: [70, 40, 34], b: [34, 22, 22], rough: 0.85, relief: 2.4, speck: 0.3, pattern: 'cells', count: [5, 5], gap: 0.09, gapColour: [255, 122, 24], glow: 1 },
  snow: { a: [244, 247, 252], b: [208, 218, 234], rough: 0.7, relief: 1, speck: 0.12 },
  water: { a: [46, 118, 142], b: [18, 70, 100], rough: 0.08, relief: 1.2, speck: 0.03, pattern: 'waves', count: [5, 7] },
};

const rgb = (value, or) => (Array.isArray(value) ? value : /^#(?:[0-9a-f]{3}){1,2}$/i.test(value) ? [0, 1, 2].map((at) => parseInt(value.length === 4 ? value[at + 1].repeat(2) : value.slice(at * 2 + 1, at * 2 + 3), 16)) : or);

/** A surface by name, or one described for this game: any colours, finish and pattern, starting from the nearest named one. */
function surfaceOf(kind) {
  if (typeof kind === 'string') return SURFACES[kind] || SURFACES.concrete;
  const base = SURFACES[kind?.like] || SURFACES.concrete, s = { ...base, ...kind };
  s.a = rgb(kind?.a, base.a); s.b = rgb(kind?.b, base.b); s.gapColour = rgb(kind?.gapColour, base.gapColour);
  if (kind?.pattern) { delete s.bricks; delete s.planks; delete s.grain; }
  return s;
}

/** Where one point of a tile falls in a pattern: how much it is a groove, a height, and a number for its cell. */
function patternAt(s, u, v, hash) {
  const [across, down] = [].concat(s.count || 6, s.count || 6).slice(0, 2).map((n) => Math.max(1, Math.round(n))), gap = s.gap ?? 0.04;
  const x = u * across, y = v * down, wrap = (i, n) => ((i % n) + n) % n;
  if (s.pattern === 'tiles' || s.pattern === 'brick') {
    const row = Math.floor(y), sx = x + (s.pattern === 'brick' ? (wrap(row, 2)) * 0.5 : 0), fx = sx % 1, fy = y % 1;
    return { groove: fx < gap || fy < gap * (s.pattern === 'brick' ? 2.4 : 1), lift: 0, cell: hash(wrap(Math.floor(sx), across), wrap(row, down)) };
  }
  if (s.pattern === 'cells' || s.pattern === 'hex') {
    const hex = s.pattern === 'hex', cx = Math.floor(x), cy = Math.floor(y);
    let first = 9, second = 9, cell = 0;
    for (let j = -1; j <= 1; j += 1) for (let i = -1; i <= 1; i += 1) {
      const gx = cx + i, gy = cy + j, hx = wrap(gx, across), hy = wrap(gy, down);
      const px = gx + (hex ? 0.25 + wrap(gy, 2) * 0.5 : hash(hx, hy)), py = gy + (hex ? 0.5 : hash(hy + 31, hx + 17));
      const d = Math.hypot(x - px, y - py);
      if (d < first) { second = first; first = d; cell = hash(hx + 7, hy + 3); } else if (d < second) second = d;
    }
    return { groove: second - first < gap, lift: Math.min(1, (second - first) * 1.6) * 0.3, cell };
  }
  if (s.pattern === 'scales') {
    // Overlapping round scales: the nearest row that covers the point lies on top.
    for (let row = Math.floor(y) - 1; row <= Math.floor(y) + 1; row += 1) {
      const shift = wrap(row, 2) * 0.5, column = Math.floor(x - shift + 0.5), dx = x - shift - column, dy = y - row, d = Math.hypot(dx * 1.7, dy * 0.9);
      if (d < 1) return { groove: d > 0.9, lift: (1 - d) * 0.5, cell: hash(wrap(column, across), wrap(row, down)) };
    }
    return { groove: true, lift: 0, cell: 0 };
  }
  if (s.pattern === 'weave') {
    const over = wrap(Math.floor(x) + Math.floor(y), 2) === 0, f = over ? y % 1 : x % 1;
    return { groove: false, lift: Math.sin(f * Math.PI) * 0.4 - 0.2, cell: over ? 0.8 : 0.25 };
  }
  if (s.pattern === 'waves') {
    const wave = Math.sin((y + Math.sin(u * Math.PI * 2 * across) * 0.35) * Math.PI * 2);
    return { groove: false, lift: wave * 0.2, cell: 0.5 + wave * 0.4 };
  }
  if (s.pattern === 'scatter') {
    // Loose pieces lying over one another: gravel, fallen leaves, scrap. Each has its own size, turn and length.
    let top = 0, cell = 0;
    for (let j = -1; j <= 1; j += 1) for (let i = -1; i <= 1; i += 1) for (let n = 0; n < 2; n += 1) {
      const gx = Math.floor(x) + i, gy = Math.floor(y) + j, hx = wrap(gx, across) + n * across, hy = wrap(gy, down);
      const dx = x - gx - hash(hx, hy), dy = y - gy - hash(hy + 41, hx + 5), turn = hash(hx + 9, hy + 2) * Math.PI, long = 0.45 + hash(hx + 3, hy + 8) * 0.3;
      const a = (dx * Math.cos(turn) + dy * Math.sin(turn)) / long, b = (dy * Math.cos(turn) - dx * Math.sin(turn)) / (long * (0.45 + hash(hx + 1, hy + 6) * 0.45));
      const high = (1 - a * a - b * b) * (0.5 + hash(hx + 13, hy + 4) * 0.5);
      if (high > top) { top = high; cell = hash(hx + 7, hy + 3); }
    }
    return { groove: top <= gap, lift: Math.sqrt(top) * 0.45, cell };
  }
  if (s.pattern === 'cracks') {
    // The borders between patches, pushed about so that no line runs straight.
    const bend = (a, b) => Math.sin(a * Math.PI * 2 * 2 + Math.sin(b * Math.PI * 2 * 3) * 1.4) * 0.08 + Math.sin(b * Math.PI * 2 * 9 + a * Math.PI * 2 * 7) * 0.025;
    const px = x + bend(u, v), py = y + bend(v, u), cx = Math.floor(px), cy = Math.floor(py);
    let first = 9, second = 9;
    for (let j = -1; j <= 1; j += 1) for (let i = -1; i <= 1; i += 1) {
      const gx = cx + i, gy = cy + j, d = Math.hypot(px - gx - hash(wrap(gx, across), wrap(gy, down)), py - gy - hash(wrap(gy, down) + 31, wrap(gx, across) + 17));
      if (d < first) { second = first; first = d; } else if (d < second) second = d;
    }
    return { groove: second - first < gap, lift: 0, cell: 0.5 };
  }
  if (s.pattern === 'arcs') {
    // Fan paving: rows of half circles of setts, each row set half a fan along.
    for (let row = Math.floor(y); row <= Math.floor(y) + 2; row += 1) {
      const shift = wrap(row, 2) * 0.5, column = Math.floor(x - shift + 0.5), dx = x - shift - column, dy = row - y, d = Math.hypot(dx, dy * 0.75);
      if (dy >= 0 && d < 0.72) {
        const ring = Math.floor(d * 6), round = Math.atan2(dy, dx) / Math.PI * (2 + ring * 2), fr = (d * 6) % 1, fa = wrap(round, 1);
        return { groove: fr < gap * 4 || fa < gap * 3, lift: 0.1, cell: hash(wrap(column, across) * 13 + ring, wrap(row, down) * 7 + Math.floor(round)) };
      }
    }
    return { groove: true, lift: 0, cell: 0 };
  }
  if (s.pattern === 'runes') {
    // Carved signs made of strokes on a three by three grid, one in most squares.
    const cx = wrap(Math.floor(x), across), cy = wrap(Math.floor(y), down), fx = (x % 1 - 0.22) / 0.56, fy = (y % 1 - 0.16) / 0.68;
    let cut = false;
    if (fx > -0.1 && fx < 1.1 && fy > -0.1 && fy < 1.1 && hash(cx + 19, cy + 23) > 0.15) for (let n = 0; n < 4 && !cut; n += 1) {
      const dot = (k) => [Math.floor(hash(cx * 7 + n, cy * 11 + k) * 3) / 2, Math.floor(hash(cy * 5 + k, cx * 3 + n) * 3) / 2], a = dot(1), b = dot(2), vx = b[0] - a[0], vy = b[1] - a[1], t = Math.max(0, Math.min(1, ((fx - a[0]) * vx + (fy - a[1]) * vy) / (vx * vx + vy * vy || 1)));
      cut = Math.hypot(fx - a[0] - vx * t, fy - a[1] - vy * t) < Math.max(0.05, gap);
    }
    return { groove: cut, lift: 0, cell: 0.6 };
  }
  if (s.pattern === 'veins') {
    const turn = Math.sin(u * Math.PI * 2 * across + Math.sin(v * Math.PI * 2 * down) * 2.4 + Math.sin((u + v) * Math.PI * 2 * 3) * 1.3);
    return { groove: false, lift: 0, cell: Math.min(1, Math.abs(turn) * 2.2) };
  }
  return null;
}

/** The same tileable picture every time: height (0 to 1) and colour of a surface, as pixel arrays. */
function surfacePixels(kind = 'concrete', size = 256, seed = 1) {
  const s = surfaceOf(kind), height = new Float32Array(size * size), colour = new Uint8ClampedArray(size * size * 4);
  const glow = s.glow ? new Uint8ClampedArray(size * size * 4).map((_, at) => (at % 4 === 3 ? 255 : 0)) : null;
  const hash = (x, y) => { let h = Math.imul(x ^ (seed * 374761393), 668265263) ^ Math.imul(y, 2246822519); h = Math.imul(h ^ (h >>> 13), 3266489917); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const value = (x, y, cells) => { const fx = (x / size) * cells, fy = (y / size) * cells, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy, at = (i, j) => hash((i + cells) % cells, (j + cells) % cells), soft = (t) => t * t * (3 - 2 * t); const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * soft(u), low = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * soft(u); return top + (low - top) * soft(v); };
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    let n = value(x, y, 6) * 0.5 + value(x, y, 17) * 0.3 + value(x, y, 53) * 0.2, mortar = 0;
    if (s.grain) n = value(x, y, 5) * 0.25 + value((x * 9) % size, y, 9) * 0.35 + value((x * 31) % size, y, 7) * 0.4;
    if (s.bricks) { const [across, down] = s.bricks, row = Math.floor((y / size) * down), bx = ((x / size) * across + (row % 2) * 0.5) % 1, by = ((y / size) * down) % 1; if (bx < 0.035 || by < 0.09) mortar = 1; else n = n * 0.6 + hash(Math.floor((x / size) * across + (row % 2) * 0.5) % across, row) * 0.4; }
    if (s.planks && ((x / size) * s.planks) % 1 < 0.025) mortar = 1;
    const made = s.pattern ? patternAt(s, x / size, y / size, hash) : null;
    if (made) { if (made.groove) mortar = 1; n = n * 0.45 + made.cell * 0.55; }
    const grit = (hash(x, y) - 0.5) * s.speck, i = y * size + x, t = Math.min(1, Math.max(0, n * 1.6 - 0.3 + grit * 0.6));
    height[i] = mortar ? 0.1 : 0.45 + n * 0.5 + grit * 0.25 + (made ? made.lift : 0);
    for (let k = 0; k < 3; k += 1) colour[i * 4 + k] = mortar ? (s.gapColour ? s.gapColour[k] + grit * 40 : s.planks || s.pattern ? s.b[k] * 0.45 : 168 - k * 6 + grit * 60) : s.b[k] + (s.a[k] - s.b[k]) * t + grit * 26;
    if (mortar && s.glow && s.gapColour) for (let k = 0; k < 3; k += 1) glow[i * 4 + k] = s.gapColour[k];
    colour[i * 4 + 3] = 255;
  }
  // Use: grime gathered in patches and in the joints, and scratches through the top of it.
  const wear = Math.max(0, Math.min(1, s.wear || 0));
  if (wear) {
    for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
      const i = y * size + x;
      // Bent by a finer noise, so no patch shows the squares it was made from.
      const bx = (x + (value(x, y, 13) - 0.5) * size * 0.14 + size) % size, by = (y + (value(x, y, 11) - 0.5) * size * 0.14 + size) % size, patch = value(bx, by, 4) * 0.62 + value(bx, by, 9) * 0.26 + value(x, y, 61) * 0.12;
      const grime = wear * Math.min(1, Math.max(0, (patch - 0.44) * 2.4) + (height[i] < 0.2 ? 0.5 : 0));
      colour[i * 4] *= 1 - grime * 0.45; colour[i * 4 + 1] *= 1 - grime * 0.5; colour[i * 4 + 2] *= 1 - grime * 0.55;
    }
    for (let n = 0; n < Math.round(wear * size * 0.3); n += 1) {
      const from = [hash(n, 7) * size, hash(n, 11) * size], way = hash(n, 13) * Math.PI * 2, long = (0.03 + hash(n, 17) ** 2 * 0.22) * size;
      for (let d = 0; d < long; d += 1) {
        const x = Math.floor(from[0] + Math.cos(way) * d + size * 2) % size, y = Math.floor(from[1] + Math.sin(way) * d + size * 2) % size, i = y * size + x;
        const deep = Math.sin((d / long) * Math.PI);
        height[i] -= deep * 0.12;
        for (let k = 0; k < 3; k += 1) colour[i * 4 + k] += (190 - colour[i * 4 + k]) * deep * 0.45;
      }
    }
  }
  if (s.over) laid(s, size, seed, colour, height, value);
  const normal = new Uint8ClampedArray(size * size * 4), at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const dx = (at(x - 1, y) - at(x + 1, y)) * s.relief * 2, dy = (at(x, y + 1) - at(x, y - 1)) * s.relief * 2, l = Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
    normal[i] = (dx / l) * 127 + 128; normal[i + 1] = (dy / l) * 127 + 128; normal[i + 2] = (1 / l) * 127 + 128; normal[i + 3] = 255;
  }
  return { size, colour, normal, glow, rough: s.rough, metal: s.metal || 0 };
}

/** A second surface laid on the first: moss in the joints, snow on the high parts, rust in patches. */
function laid(s, size, seed, colour, height, value) {
  const over = typeof s.over === 'string' ? { like: s.over } : s.over, amount = Math.max(0, Math.min(1, over.amount ?? 0.5)), where = over.where || 'patches';
  const top = surfacePixels({ ...over, over: undefined }, size, seed + 101);
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const i = y * size + x, patch = value(x, y, 5) * 0.6 + value(x, y, 13) * 0.28 + value(x, y, 47) * 0.12;
    const lean = where === 'low' ? (0.55 - height[i]) * 1.6 : where === 'high' ? (height[i] - 0.62) * 1.6 : 0;
    const cover = amount ? Math.max(0, Math.min(1, (patch + lean - (1 - amount)) * 5 + 0.5)) : 0;
    for (let k = 0; k < 3; k += 1) colour[i * 4 + k] += (top.colour[i * 4 + k] - colour[i * 4 + k]) * cover;
    // It has a little thickness of its own.
    height[i] += cover * (0.08 + (value(x, y, 37) - 0.5) * 0.12);
  }
}

/**
 * A material with grain and relief: matter(THREE, 'concrete', 'asphalt', 'ground', 'sand', 'grass', 'brick', 'wood',
 * 'metal', 'rust', 'fabric', 'marble', 'stone', 'tiles', 'leather', 'scales', 'plates', 'carbon', 'lava', 'snow' or 'water',
 * { repeat: 4, tint: '#fff', seed, wear }). repeat is how often it tiles across a face. Any other surface is described instead of
 * named: matter(THREE, { like: 'stone', a: '#4a6', b: '#132', gapColour: '#0ff', glow: 1, rough, metal, relief, speck,
 * pattern: 'tiles' | 'brick' | 'cells' | 'hex' | 'scales' | 'weave' | 'waves' | 'veins' | 'scatter' (gravel, leaves) |
 * 'cracks' | 'arcs' (fan paving) | 'runes' (carved signs; with glow they light up), count: [8, 8], gap: 0.05 }),
 * over: { like: 'grass', where: 'low' (in the joints) | 'high' (on top) | 'patches', amount: 0 to 1 } lays a second surface on it,
 * wear: 0 to 1 (scratches and grime, on any of them),
 * with clearcoat (car paint, lacquer), sheen (cloth), transmission (glass, water) or iridescence (beetle, pearl), 0 to 1.
 */
function matter(THREE, kind = 'concrete', { repeat = 1, tint = '#ffffff', seed = 1, wear = 0, size = 256, make = (w) => Object.assign(globalThis.document.createElement('canvas'), { width: w, height: w }) } = {}) {
  const pixels = surfacePixels(wear ? { ...(typeof kind === 'string' ? { like: kind } : kind), wear } : kind, size, seed);
  const texture = (data, colour) => {
    const canvas = make(size), g = canvas.getContext('2d'), image = g.createImageData(size, size);
    image.data.set(data); g.putImageData(image, 0, 0);
    const t = new THREE.CanvasTexture(canvas); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...[].concat(repeat, repeat).slice(0, 2)); t.anisotropy = 8;
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  // The finer surfaces of a film renderer, when the description asks for them.
  const finer = typeof kind === 'object' && ['clearcoat', 'sheen', 'transmission', 'iridescence'].filter((name) => kind[name] !== undefined);
  const material = new (finer && finer.length && THREE.MeshPhysicalMaterial || THREE.MeshStandardMaterial)({ color: tint, map: texture(pixels.colour, true), normalMap: texture(pixels.normal, false), roughness: pixels.rough, metalness: pixels.metal });
  for (const name of finer || []) material[name] = kind[name];
  if (pixels.glow) { material.emissive = new THREE.Color('#ffffff'); material.emissiveMap = texture(pixels.glow, true); }
  return material;
}

/**
 * A thing to fill a place with: prop(THREE, 'crate', 'barrel', 'sandbags', 'container', 'lamp', 'rock', 'house' or
 * 'fence', { seed }). Gives { group, size: [x, y, z] } with the foot at y 0; add a fixed body of that size at
 * [x, size[1] / 2, z] to make it solid. Materials are shared between calls with the same kit.
 */
function prop(THREE, kind = 'crate', { seed = 1, kit = {}, make } = {}) {
  const paint = (name, options) => (kit[`${name}${options?.tint || ''}`] ||= matter(THREE, name, { ...options, make }));
  const group = new THREE.Group();
  const add = (geometry, material, at = [0, 0, 0], turn = [0, 0, 0]) => { const m = new THREE.Mesh(geometry, material); m.position.set(...at); m.rotation.set(...turn); m.castShadow = m.receiveShadow = true; group.add(m); return m; };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), tube = (r, h, sides = 16) => new THREE.CylinderGeometry(r, r, h, sides);
  let n = seed * 7.13;
  const luck = () => { n = (n * 9301 + 49297) % 233280; return n / 233280; };
  let size;
  if (kind === 'barrel') {
    const metal = paint('rust'); add(tube(0.38, 1.05), metal, [0, 0.525, 0]);
    for (const y of [0.06, 0.36, 0.7, 0.99]) add(tube(0.4, 0.045), paint('metal'), [0, y, 0]);
    size = [0.8, 1.05, 0.8];
  } else if (kind === 'sandbags') {
    const cloth = paint('fabric', { tint: '#c9b48c' });
    for (let row = 0; row < 4; row += 1) for (let i = 0; i < 4 - (row % 2); i += 1) { const bag = add(new THREE.CapsuleGeometry(0.14, 0.3, 4, 10), cloth, [-0.9 + i * 0.6 + (row % 2) * 0.3 + (luck() - 0.5) * 0.04, 0.11 + row * 0.2, (luck() - 0.5) * 0.06], [0, (luck() - 0.5) * 0.12, Math.PI / 2]); bag.scale.set(0.8, 1, 1.25); }
    size = [2.4, 0.85, 0.45];
  } else if (kind === 'container') {
    const skin = paint('metal', { tint: ['#a8432f', '#2f5f8a', '#3f6b45', '#8a7a3a'][Math.floor(luck() * 4)] });
    add(box(5.8, 2.5, 2.3), skin, [0, 1.25, 0]);
    for (let x = -2.75; x <= 2.75; x += 0.34) for (const z of [-1.18, 1.18]) add(box(0.14, 2.3, 0.05), skin, [x, 1.25, z]);
    for (const x of [-2.92, 2.92]) for (const z of [-1.17, 1.17]) add(box(0.14, 2.56, 0.14), paint('rust'), [x, 1.28, z]);
    size = [5.95, 2.56, 2.45];
  } else if (kind === 'lamp') {
    add(tube(0.06, 3.4, 8), paint('metal'), [0, 1.7, 0]); add(box(0.5, 0.14, 0.24), paint('metal'), [0.2, 3.42, 0]);
    add(box(0.32, 0.05, 0.18), new THREE.MeshStandardMaterial({ color: '#fff2c8', emissive: '#ffd27a', emissiveIntensity: 2.5 }), [0.26, 3.33, 0]);
    size = [0.2, 3.5, 0.2];
  } else if (kind === 'rock') {
    const g = new THREE.IcosahedronGeometry(0.8, 2), p = g.attributes.position, moved = new Map();
    for (let i = 0; i < p.count; i += 1) { const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`; if (!moved.has(key)) moved.set(key, 0.75 + luck() * 0.5); const f = moved.get(key); p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * 0.7, p.getZ(i) * f); }
    g.computeVertexNormals(); add(g, paint('concrete', { tint: '#b7ab98' }), [0, 0.42, 0]);
    size = [1.5, 0.95, 1.5];
  } else if (kind === 'house') {
    const wide = 5 + Math.floor(luck() * 3), deep = 4.5, high = 3 * (1 + Math.floor(luck() * 2));
    add(box(wide, high, deep), paint('brick', { repeat: 2 }), [0, high / 2, 0]);
    add(box(wide + 0.3, 0.22, deep + 0.3), paint('concrete'), [0, high + 0.11, 0]); add(box(wide + 0.08, 0.35, deep + 0.08), paint('concrete'), [0, 0.17, 0]);
    const glass = new THREE.MeshStandardMaterial({ color: '#22303f', roughness: 0.08, metalness: 0.9 });
    for (let floor = 0; floor < high / 3; floor += 1) for (let x = -wide / 2 + 1.1; x < wide / 2 - 0.6; x += 1.6) for (const z of [-deep / 2, deep / 2]) {
      const door = floor === 0 && Math.abs(x) < 0.8 && z > 0, y = door ? 1.1 : floor * 3 + 1.7;
      add(box(1, door ? 2.2 : 1.2, 0.08), paint('wood', { tint: '#8a7a66' }), [x, y, z]); add(box(0.82, door ? 2 : 1.02, 0.12), door ? paint('wood') : glass, [x, y, z]);
      if (!door) add(box(1.15, 0.1, 0.24), paint('concrete'), [x, y - 0.66, z]);
    }
    size = [wide, high, deep];
  } else if (kind === 'fence') {
    const wood = paint('wood', { tint: '#b5a48c' });
    for (let x = -1.5; x <= 1.5; x += 0.25) add(box(0.17, 1.1 + luck() * 0.12, 0.04), wood, [x, 0.6, 0], [0, 0, (luck() - 0.5) * 0.05]);
    for (const y of [0.35, 0.9]) add(box(3.2, 0.1, 0.05), wood, [0, y, -0.045]);
    size = [3.2, 1.2, 0.12];
  } else {
    const wood = paint('wood');
    add(box(0.92, 0.92, 0.92), wood, [0, 0.46, 0]);
    for (const a of [-0.45, 0.45]) for (const b of [-0.45, 0.45]) { add(box(0.1, 0.96, 0.1), paint('wood', { tint: '#9a8468' }), [a, 0.48, b]); add(box(1, 0.1, 0.1), wood, [0, 0.48 + a, b]); add(box(0.1, 0.1, 1), wood, [a, 0.48 + b, 0]); }
    size = [1, 0.97, 1];
  }
  return { group, size, kit };
}

/** Equipment on a figure(): dress(THREE, person, 'soldier', 'worker' or 'armour', { colour }). */
function dress(THREE, person, what = 'soldier', { colour, make } = {}) {
  const tint = colour || { soldier: '#8d9268', worker: '#e59a2b', armour: '#c9ced6' }[what] || '#8d9268', k = 1;
  const cloth = matter(THREE, what === 'armour' ? 'metal' : 'fabric', { tint, size: 128, make }), dark = new THREE.MeshStandardMaterial({ color: '#23262b', roughness: 0.6 });
  const add = (part, geometry, material, at) => { const m = new THREE.Mesh(geometry, material); m.position.set(...at); m.castShadow = true; m.userData.gear = part; person.parts[part].add(m); return m; };
  const vest = add('chest', new THREE.CapsuleGeometry(0.2 * k, 0.18, 4, 12), cloth, [0, 0.27, 0]); vest.scale.z = 0.8; vest.userData.wear = tint;
  for (const x of [-0.09, 0, 0.09]) add('chest', new THREE.BoxGeometry(0.075, 0.11, 0.05), dark, [x, 0.17, -0.17]);
  add('chest', new THREE.BoxGeometry(0.24, 0.3, 0.12), cloth, [0, 0.28, 0.2]);
  add('head', new THREE.SphereGeometry(0.16, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), cloth, [0, 0.16, 0]);
  if (what !== 'worker') add('head', new THREE.BoxGeometry(0.19, 0.035, 0.04), dark, [0, 0.14, -0.128]);
  add('hips', new THREE.CylinderGeometry(0.175, 0.175, 0.07, 14), dark, [0, 0.03, 0]).scale.z = 0.75;
  for (const side of ['leftFoot', 'rightFoot']) add(side, new THREE.BoxGeometry(0.13, 0.17, 0.27), dark, [0, -0.39, -0.035]);
  return person;
}

/**
 * Light that makes surfaces read: daylight(THREE, renderer, scene, { sky: '#9db7d6', ground: '#6e6252' }). Filmic
 * tone, soft shadows, and reflections of the sky on metal. Call once, beside sky() or your own sun.
 */
function daylight(THREE, renderer, scene, { sky = '#a9c4e4', ground = '#6e6252', exposure = 1, strength = 0.75 } = {}) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = exposure;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const around = new THREE.Scene(), maker = new THREE.PMREMGenerator(renderer);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(10, 16, 12), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { up: { value: new THREE.Color(sky) }, down: { value: new THREE.Color(ground) } }, vertexShader: 'varying float y; void main() { y = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform vec3 up, down; varying float y; void main() { gl_FragColor = vec4(mix(down, up, smoothstep(-0.25, 0.35, y)), 1.0); }' }));
  around.add(ball);
  const made = maker.fromScene(around); scene.environment = made.texture; if ('environmentIntensity' in scene) scene.environmentIntensity = strength;
  ball.geometry.dispose(); ball.material.dispose(); maker.dispose();
  return { dispose() { made.dispose(); scene.environment = null; } };
}

export { daylight, dress, matter, prop, surfacePixels };
