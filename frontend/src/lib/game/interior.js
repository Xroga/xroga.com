/**
 * Walkable interiors that look photographed: an abandoned glazed pool hall, a lived-in apartment, a warehouse, a temple
 * hall or a space station. Real structure (walls with openings, frames, beams, stairs, galleries), scanned surfaces
 * worn in world space so nothing visibly repeats, sunlight through the openings with light shafts, bounced light and
 * contact shade worked out from the room itself while it loads, mirroring puddles and water, props, collision and
 * things to use. Xroga's own code; three.js is handed in. Scans and models from polyhaven.com (CC0).
 */
import { havenModel } from './real.js';

const ITR_HAVEN = 'https://dl.polyhaven.org/file/ph-assets';
const ITR_KINDS = { pool: 'pool', hall: 'pool', abandoned: 'pool', bath: 'pool', apartment: 'apartment', flat: 'apartment', home: 'apartment', house: 'apartment', room: 'apartment', warehouse: 'warehouse', industrial: 'warehouse', factory: 'warehouse', temple: 'temple', castle: 'temple', church: 'temple', station: 'station', scifi: 'station', 'sci-fi': 'station', spaceship: 'station', space: 'station' };

/* Every surface: the scan laid on it, how big one picture of it is in metres, its colour until then, and how it wears. */
const ITR_SURF = {
  deck: { scan: 'concrete_floor_worn_001', metres: 3, colour: '#d9d4c8', albedo: [0.3, 0.28, 0.25], wet: 1, shine: 1 },
  pooltile: { tile: 0.16, colour: '#9fc4bd', albedo: [0.33, 0.46, 0.44], rough: 0.14, missing: 0.13 },
  poolfloor: { tile: 0.24, colour: '#b9cfc8', albedo: [0.34, 0.42, 0.4], rough: 0.2, missing: 0.16, wet: 0.7, shine: 0.6 },
  walltile: { tile: 0.2, colour: '#d8d8cc', albedo: [0.55, 0.55, 0.5], rough: 0.18, missing: 0.1 },
  plaster: { scan: 'plastered_wall_04', metres: 3.2, colour: '#d3dccd', albedo: [0.52, 0.55, 0.48] },
  paint: { scan: 'worn_plaster_wall', metres: 2.6, colour: '#efe9df', albedo: [0.55, 0.52, 0.46] },
  cleanpaint: { scan: 'plastered_wall_04', metres: 2.4, colour: '#f1ebe0', albedo: [0.62, 0.58, 0.52] },
  accent: { scan: 'plastered_wall_04', metres: 2.4, colour: '#9dbab5', albedo: [0.32, 0.43, 0.41] },
  concrete: { scan: 'concrete_wall_004', metres: 3, colour: '#cfccc5', albedo: [0.28, 0.27, 0.25] },
  brick: { scan: 'brick_wall_006', metres: 2.4, colour: '#d6cabe', albedo: [0.25, 0.17, 0.13], regular: true },
  factoryfloor: { scan: 'concrete_floor_02', metres: 3.4, colour: '#bdb9b0', albedo: [0.22, 0.21, 0.19], wet: 0.7, shine: 1 },
  stone: { scan: 'sandstone_brick_wall_01', metres: 2.8, colour: '#d8cdbb', albedo: [0.4, 0.34, 0.25], regular: true },
  flags: { scan: 'monastery_stone_floor', metres: 3, colour: '#cfc6b6', albedo: [0.27, 0.24, 0.2], regular: true, wet: 0.25, shine: 0.5 },
  marble: { scan: 'marble_01', metres: 2.4, colour: '#cfc8bb', albedo: [0.45, 0.42, 0.37] },
  parquet: { scan: 'herringbone_parquet', metres: 1.9, colour: '#d9c6ad', albedo: [0.27, 0.15, 0.07], regular: true, shine: 0.06, matt: 2.1, bump: 0.45 },
  planks: { scan: 'old_wooden_floor_02', metres: 2, colour: '#c9bba6', albedo: [0.2, 0.14, 0.09], regular: true },
  wood: { scan: 'weathered_brown_planks', metres: 1.6, colour: '#c5ac8c', albedo: [0.2, 0.13, 0.08], regular: true },
  darkwood: { scan: 'weathered_brown_planks', metres: 1.4, colour: '#6d5240', albedo: [0.07, 0.045, 0.03], regular: true },
  rust: { scan: 'rusty_metal_02', metres: 1.2, colour: '#d7c3b4', albedo: [0.17, 0.09, 0.05], metal: 0.55 },
  steel: { scan: 'metal_plate_02', metres: 1.5, colour: '#aab0b4', albedo: [0.25, 0.26, 0.27], metal: 0.75, rough: 0.42 },
  chrome: { colour: '#cfd4d8', albedo: [0.5, 0.5, 0.52], metal: 1, rough: 0.22 },
  hull: { colour: '#a9b2bb', albedo: [0.42, 0.45, 0.48], tile: 1.2, rough: 0.45, metal: 0.25 },
  hulldark: { colour: '#4a525b', albedo: [0.09, 0.1, 0.12], tile: 1.6, metal: 0.6, rough: 0.38 },
  grate: { scan: 'metal_plate', metres: 1.2, colour: '#8c9298', albedo: [0.14, 0.15, 0.16], metal: 0.55, rough: 0.34, shine: 0.6, bump: 0.35 },
  cloth: { colour: '#6f7f86', albedo: [0.16, 0.21, 0.24], rough: 0.95 },
  linen: { colour: '#b9b0a0', albedo: [0.45, 0.41, 0.34], rough: 0.95 },
  leather: { colour: '#5a3a2a', albedo: [0.1, 0.05, 0.03], rough: 0.55 },
  rug: { colour: '#7a2f28', albedo: [0.18, 0.05, 0.04], rough: 1 },
  gold: { colour: '#c29a4a', albedo: [0.4, 0.3, 0.1], rough: 0.32, metal: 1 },
  white: { colour: '#a9a79f', albedo: [0.4, 0.39, 0.36], rough: 0.4 },
  card: { colour: '#8d6f4a', albedo: [0.25, 0.16, 0.08], rough: 0.9 },
  black: { colour: '#17181a', albedo: [0.02, 0.02, 0.02], rough: 0.4 },
  red: { colour: '#9c2b1e', albedo: [0.25, 0.04, 0.02], rough: 0.5 },
  blue: { colour: '#2f5570', albedo: [0.05, 0.1, 0.18], rough: 0.5 },
  green: { colour: '#3f5a45', albedo: [0.06, 0.11, 0.07], rough: 0.6 },
};

const ITR_LOOK = {
  pool: { sun: [0.74, 0.55, 0.39], sunColour: [1, 0.86, 0.62], sunPower: 8.5, sky: [0.62, 0.8, 1.05], skyPower: 1.7, ground: [0.16, 0.2, 0.11], wear: 1, moss: 0.75, wet: 0.62, dust: 0.013, exposure: 1.12, warmth: 0.6, boost: 1.55 },
  apartment: { sun: [0.78, 0.45, 0.3], sunColour: [1, 0.82, 0.58], sunPower: 6, sky: [0.65, 0.8, 1.05], skyPower: 2, ground: [0.2, 0.2, 0.17], wear: 0.12, moss: 0, wet: 0, dust: 0.007, exposure: 1.05, warmth: 0.6, boost: 1.95 },
  warehouse: { sun: [0.66, 0.62, 0.42], sunColour: [1, 0.88, 0.68], sunPower: 8, sky: [0.6, 0.74, 0.95], skyPower: 1.6, ground: [0.14, 0.14, 0.12], wear: 0.85, moss: 0.2, wet: 0.45, dust: 0.012, exposure: 1.1, warmth: 0.6, boost: 1.45 },
  temple: { sun: [0.72, 0.6, 0.34], sunColour: [1, 0.78, 0.5], sunPower: 11, sky: [0.55, 0.72, 1], skyPower: 3, ground: [0.2, 0.18, 0.12], wear: 0.7, moss: 0.35, wet: 0.3, dust: 0.017, exposure: 1.5, warmth: 0.8, boost: 2.1 },
  station: { sun: [0.8, 0.45, 0.4], sunColour: [0.8, 0.88, 1], sunPower: 6, sky: [0.02, 0.03, 0.07], skyPower: 1, ground: [0.01, 0.01, 0.02], wear: 0.18, moss: 0, wet: 0, dust: 0.006, exposure: 1.15, warmth: 0.15, boost: 1.3, space: true },
};

/* The same numbers every time for the same seed. */
function itrRandom(seed = 1) {
  let s = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) >>> 0;
  return (from = 0, to = 1) => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return from + (((t ^ (t >>> 14)) >>> 0) / 4294967296) * (to - from); };
}

/*
 * The layout of a place, as plain numbers: boxes (the structure and what blocks the way), parts (shapes of the props),
 * openings with glass, lamps, vines, things to use. No three.js here, so it can be checked without a screen.
 */
function itrPlan(kind = 'pool', seed = 1) {
  const name = ITR_KINDS[String(kind).toLowerCase()] || 'pool', rand = itrRandom(seed);
  const plan = { kind: name, seed, look: ITR_LOOK[name], boxes: [], parts: [], panes: [], lamps: [], vines: [], tufts: [], ivy: [], litter: [], water: [], scans: [], interacts: [], doors: [] };

  const box = (x0, y0, z0, x1, y1, z1, mat, more = {}) => {
    const b = { x0: Math.min(x0, x1), y0: Math.min(y0, y1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), z1: Math.max(z0, z1), mat, solid: true, lit: true, draw: true, ...more };
    plan.boxes.push(b); return b;
  };
  const at = (x, y, z, w, h, d, mat, more) => box(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, mat, more);
  const thin = (x, y, z, w, h, d, mat, more = {}) => at(x, y, z, w, h, d, mat, { lit: false, ...more });
  const block = (x, y, z, w, h, d, more = {}) => at(x, y, z, w, h, d, 'black', { lit: false, draw: false, ...more });
  const part = (shape, mat, pos, size, rot = [0, 0, 0], more = {}) => { const p = { shape, mat, pos, size, rot, ...more }; plan.parts.push(p); return p; };
  const cyl = (mat, x, y, z, r, h, rot, more) => part('cyl', mat, [x, y, z], [r, h], rot, more);
  const bev = (mat, x, y, z, w, h, d, rot, more) => part('bevel', mat, [x, y, z], [w, h, d], rot, more);

  /* A wall across axis 'x' (standing at x = c, running along z) or 'z', t thick away from the room, with openings. */
  const wall = (axis, c, t, a0, a1, y0, y1, mat, openings = [], more = {}) => {
    const put = (from, to, low, high) => { if (to - from < 0.01 || high - low < 0.01) return; if (axis === 'x') box(c, low, from, c + t, high, to, mat, more); else box(from, low, c, to, high, c + t, mat, more); };
    const columns = [...new Set(openings.map((o) => `${o.a}|${o.b}`))].map((k) => k.split('|').map(Number)).sort((p, q) => p[0] - q[0]);
    let from = a0;
    for (const [a, b] of columns) {
      put(from, a, y0, y1);
      let low = y0;
      for (const o of openings.filter((q) => q.a === a && q.b === b).sort((p, q) => p.y0 - q.y0)) { put(a, b, low, o.y0); low = o.y1; if (o.window) glaze(axis, c + t * 0.6, o); }
      put(a, b, low, y1);
      from = b;
    }
    put(from, a1, y0, y1);
  };
  /* A frame with its bars in an opening, and glass in most of its squares. */
  const glaze = (axis, c, o) => {
    const { a, b, y0, y1 } = o, [across, up] = o.bars || [3, 4], frame = o.frame || 'rust', w = (b - a) / across, h = (y1 - y0) / up;
    const bar = (from, to, low, high, deep = 0.1) => { if (axis === 'x') box(c - deep / 2, low, from, c + deep / 2, high, to, frame, { lit: false }); else box(from, low, c - deep / 2, to, high, c + deep / 2, frame, { lit: false }); };
    for (let i = 0; i <= across; i += 1) { const u = a + i * w, t = i === 0 || i === across ? 0.14 : 0.055; bar(Math.max(a, u - t / 2), Math.min(b, u + t / 2), y0, y1, t > 0.1 ? 0.18 : 0.09); }
    for (let j = 0; j <= up; j += 1) { const v = y0 + j * h, t = j === 0 || j === up ? 0.14 : 0.055; bar(a, b, Math.max(y0, v - t / 2), Math.min(y1, v + t / 2), t > 0.1 ? 0.18 : 0.085); }
    for (let i = 0; i < across; i += 1) for (let j = 0; j < up; j += 1) if (rand() >= (o.broken ?? 0)) plan.panes.push({ axis, c, a: a + i * w, b: a + (i + 1) * w, y0: y0 + j * h, y1: y0 + (j + 1) * h });
    // Nobody walks out through a window.
    if (y0 < 1.9) { if (axis === 'x') block(c, y0, (a + b) / 2, 0.2, y1 - y0, b - a); else block((a + b) / 2, y0, c, b - a, y1 - y0, 0.2); }
  };
  const stairs = (x0, x1, zFrom, zTo, yFrom, yTo, mat, more = {}) => {
    const steps = Math.max(1, Math.round(Math.abs(yTo - yFrom) / 0.2)), rise = (yTo - yFrom) / steps, run = (zTo - zFrom) / steps, low = Math.min(yFrom, yTo);
    for (let i = 0; i < steps; i += 1) box(x0, more.open ? yFrom + (i + 1) * rise - 0.22 : low - 0.05, zFrom + i * run, x1, yFrom + (i + 1) * rise, zFrom + (i + 1) * run, mat, more);
  };
  const railing = (axis, c, a0, a1, y, mat = 'rust', gap) => {
    for (const [from, to] of gap ? [[a0, gap[0]], [gap[1], a1]] : [[a0, a1]]) {
      if (to - from < 0.2) continue;
      const n = Math.max(1, Math.round((to - from) / 1.3));
      for (let i = 0; i <= n; i += 1) { const u = from + (i / n) * (to - from); if (axis === 'x') thin(c, y, u, 0.06, 1.05, 0.06, mat, { solid: false }); else thin(u, y, c, 0.06, 1.05, 0.06, mat, { solid: false }); }
      for (const h of [0.55, 1.02]) if (axis === 'x') thin(c, y + h, (from + to) / 2, 0.05, 0.05, to - from, mat, { solid: false }); else thin((from + to) / 2, y + h, c, to - from, 0.05, 0.05, mat, { solid: false });
      if (axis === 'x') block(c, y, (from + to) / 2, 0.1, 1.1, to - from); else block((from + to) / 2, y, c, to - from, 1.1, 0.1);
    }
  };

  /* Props. */
  const pipeRun = (from, to, r = 0.09, mat = 'rust') => {
    const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]], l = Math.hypot(...d), axis = Math.abs(d[0]) > Math.abs(d[1]) && Math.abs(d[0]) > Math.abs(d[2]) ? 0 : Math.abs(d[1]) > Math.abs(d[2]) ? 1 : 2;
    const rot = axis === 0 ? [0, 0, Math.PI / 2] : axis === 1 ? [0, 0, 0] : [Math.PI / 2, 0, 0], mid = [0, 1, 2].map((i) => from[i] + d[i] / 2);
    cyl(mat, ...mid, r, l, rot);
    for (let u = 0.3; u < l; u += 1.9) cyl(mat, ...[0, 1, 2].map((i) => from[i] + (d[i] * u) / l), r * 1.35, 0.09, rot);
  };
  const scan = (model, x, y, z, turn, size, fallback) => { plan.scans.push({ model, x, y, z, turn, fallback }); if (size) block(x, y, z, size[0], size[1], size[2]); };
  const crate = (x, y, z, s = 0.8, turn = rand(-0.3, 0.3)) => { scan(rand() < 0.5 ? 'wooden_crate_01' : 'wooden_crate_02', x, y, z, turn, [s, s, s], { type: 'crate', size: s }); };
  const barrel = (x, y, z) => scan(rand() < 0.5 ? 'Barrel_01' : 'Barrel_02', x, y, z, rand(0, 6), [0.62, 0.92, 0.62], { type: 'barrel' });
  const bench = (x, z, turn = 0, y = 0) => {
    const c = Math.cos(turn), s = Math.sin(turn), p = (u, v) => [x + u * c + v * s, z - u * s + v * c];
    for (const [v, h] of [[-0.14, 0.46], [0, 0.46], [0.14, 0.46]]) { const [px, pz] = p(0, v); bev('wood', px, y + h, pz, 1.8, 0.05, 0.12, [0, turn, 0]); }
    for (const u of [-0.75, 0.75]) { const [px, pz] = p(u, 0); bev('rust', px, y + 0.22, pz, 0.07, 0.44, 0.42, [0, turn, 0]); }
    block(x, y, z, Math.abs(1.8 * c) + Math.abs(0.45 * s), 0.5, Math.abs(1.8 * s) + Math.abs(0.45 * c));
  };
  const rubble = (x, y, z, spread, many, mat = 'concrete') => {
    for (let i = 0; i < many; i += 1) { const a = rand(0, 6.3), d = rand() ** 1.6 * spread, s = rand(0.04, 0.24) * (1 - d / spread * 0.6); part('rock', mat, [x + Math.cos(a) * d, y + s * 0.3, z + Math.sin(a) * d], [s, s * rand(0.4, 0.8), s * rand(0.7, 1.3)], [rand(-0.4, 0.4), rand(0, 6), rand(-0.4, 0.4)], { seed: Math.floor(rand(1, 99)) }); }
  };
  const vine = (x, y, z, length, out = [0, 0], thick = 1) => plan.vines.push({ x, y, z, length, out, thick, seed: Math.floor(rand(1, 1e6)) });
  const ivy = (x, y, z, out, wide, high) => plan.ivy.push({ x, y, z, out, wide, high, seed: Math.floor(rand(1, 1e6)) });
  const lamp = (x, y, z, colour, power, more = {}) => plan.lamps.push({ x, y, z, colour, power, range: 9, ...more });
  const hangLamp = (x, top, drop, z, power = 4) => {
    cyl('black', x, top - drop / 2, z, 0.012, drop); cyl('steel', x, top - drop - 0.09, z, 0.24, 0.18, [0, 0, 0], { top: 0.07, open: true });
    part('glow', 'white', [x, top - drop - 0.17, z], [0.14, 0.05, 0.14], [0, 0, 0], { colour: [1, 0.72, 0.42], power: 9 });
    lamp(x, top - drop - 0.26, z, [1, 0.72, 0.42], power);
  };
  const usable = (type, label, x, y, z, more = {}) => { const it = { id: `${type}-${plan.interacts.length}`, type, label, x, y, z, reach: 1.9, ...more }; plan.interacts.push(it); return it; };
  const note = (x, y, z, text, turn = rand(-0.6, 0.6)) => { part('box', 'linen', [x, y + 0.008, z], [0.24, 0.012, 0.32], [0, turn, 0]); usable('note', 'Read the note', x, y, z, { text }); };
  const item = (x, y, z, title) => usable('item', `Take ${title}`, x, y, z, { title, mesh: true });
  const lever = (x, y, z, face) => { bev('steel', x, y, z, face[0] ? 0.08 : 0.3, 0.45, face[0] ? 0.3 : 0.08); usable('switch', 'Throw the light switch', x + face[0] * 0.08, y, z + face[1] * 0.08, { face }); };
  const door = (x, z, width, height, axis, mat, label = 'Open the door', slide = false) => { plan.doors.push({ x, z, width, height, axis, mat, slide }); usable('door', label, x, 1.1, z, { door: plan.doors.length - 1, reach: 2.4 }); };

  let W, L, H;
  if (name === 'pool') {
    W = 9; L = 15; H = 9.2;
    const px = 4, z0 = -9, zMid = 0.4, z1 = 7;
    // The deck round the pool, thick enough that its sides are the pool's tiled walls.
    for (const [a, b, c, d] of [[-W, -L, -px, L], [px, -L, W, L], [-px, -L, px, z0], [-px, z1, px, L]]) box(a, -2.6, b, c, 0, d, 'pooltile', { faces: { 2: 'deck' } });
    box(-px, -2.6, zMid, px, -1.2, z1, 'poolfloor'); box(-px, -2.6, z0, px, -2.2, zMid, 'poolfloor');
    stairs(-px, px, zMid - 1.5, zMid, -2.2, -1.2, 'poolfloor'); stairs(-2.2, 2.2, z1 - 1.8, z1, -1.2, 0, 'pooltile');
    // A raised stone lip.
    for (const [a, b, c, d] of [[-px - 0.3, z0 - 0.3, -px, z1], [px, z0 - 0.3, px + 0.3, z1], [-px, z0 - 0.3, px, z0]]) box(a, 0, b, c, 0.09, d, 'concrete', { solid: false });
    plan.water.push({ x0: -px, x1: px, z0, z1: zMid - 0.8, y: -1.62 });
    const bays = [-11, -5.5, 0, 5.5, 11];
    wall('x', W, 0.45, -L, L, 0, H, 'plaster', bays.map((z) => ({ a: z - 1.7, b: z + 1.7, y0: 0.85, y1: 7.6, window: true, bars: [4, 8], broken: 0.16 })));
    wall('x', -W, -0.45, -L, L, 0, H, 'plaster', [...bays.map((z) => ({ a: z - 1.4, b: z + 1.4, y0: 5.7, y1: 7.6, window: true, bars: [3, 3], broken: 0.3 })), { a: -14.2, b: -12.8, y0: 0, y1: 2.5 }]);
    wall('z', -L, -0.45, -W - 0.45, W + 0.45, 0, H, 'plaster', [{ a: -3.4, b: 3.4, y0: 1, y1: 7.8, window: true, bars: [6, 8], broken: 0.2 }]);
    wall('z', L, 0.45, -W - 0.45, W + 0.45, 0, H, 'plaster', [{ a: -1.3, b: 1.3, y0: 0, y1: 3 }]);
    // Behind the two doorways.
    box(-W - 2.6, -0.3, -14.6, -W - 0.45, 0, -12.4, 'concrete'); box(-W - 2.9, 0, -14.9, -W - 2.6, 2.9, -12.1, 'concrete'); box(-W - 2.6, 2.6, -14.6, -W - 0.45, 2.9, -12.4, 'concrete'); box(-W - 2.6, 0, -14.9, -W - 0.45, 2.9, -14.6, 'concrete'); box(-W - 2.6, 0, -12.4, -W - 0.45, 2.9, -12.1, 'concrete');
    door(0, L + 0.2, 2.6, 3, 'z', 'rust', 'Open the double doors');
    box(-1.8, -0.3, L + 0.45, 1.8, 0, L + 3, 'concrete'); box(-1.8, 0, L + 3, 1.8, 3.4, L + 3.3, 'concrete'); box(-1.6, 0, L + 0.45, -1.3, 3.4, L + 3, 'concrete'); box(1.3, 0, L + 0.45, 1.6, 3.4, L + 3, 'concrete'); box(-1.3, 3, L + 0.45, 1.3, 3.4, L + 3, 'concrete');
    // Roof with a long skylight, two of its bays fallen in.
    box(-W - 0.45, H, -L - 0.45, -2.4, H + 0.35, L + 0.45, 'concrete'); box(2.4, H, -L - 0.45, W + 0.45, H + 0.35, L + 0.45, 'concrete');
    box(-2.4, H, -L - 0.45, 2.4, H + 0.35, -12.4, 'concrete'); box(-2.4, H, 12.4, 2.4, H + 0.35, L + 0.45, 'concrete');
    for (let i = 0; i < 9; i += 1) {
      const z = -12.4 + i * 2.755;
      box(-2.4, H - 0.05, z - 0.11, 2.4, H + 0.3, z + 0.11, 'concrete');
      for (const x of [-1.2, 0, 1.2]) thin(x, H + 0.12, z + 1.38, 0.07, 0.1, 2.76, 'rust');
      if (i < 8) for (const x of [-1.8, -0.6, 0.6, 1.8]) if (rand() > (i === 2 || i === 5 ? 1 : 0.22)) plan.panes.push({ axis: 'y', c: H + 0.2, a: x - 0.6, b: x + 0.6, y0: z + 0.11, y1: z + 2.64 });
    }
    for (const z of [-13.75, -8.25, -2.75, 2.75, 8.25, 13.75]) { box(-W, H - 0.75, z - 0.2, W, H, z + 0.2, 'concrete'); for (const s of [-1, 1]) box(s * W, H - 1.4, z - 0.2, s * (W - 0.55), H - 0.75, z + 0.2, 'concrete'); }
    for (const x of [-6.2, 6.2]) {
      box(x - 0.18, H - 0.55, -L, x + 0.18, H, L, 'concrete');
      for (const z of [-8.25, -2.75, 2.75, 8.25]) { box(x - 0.3, 0, z - 0.3, x + 0.3, H - 0.55, z + 0.3, 'walltile'); box(x - 0.4, 0, z - 0.4, x + 0.4, 0.22, z + 0.4, 'concrete'); box(x - 0.42, H - 0.75, z - 0.42, x + 0.42, H - 0.55, z + 0.42, 'concrete'); }
    }
    // A gallery along the dim side, with stairs up to it.
    box(-W, 3.95, -5.6, -5.9, 4.25, L, 'concrete', { faces: { 2: 'planks' } });
    stairs(-W, -7.5, -11.9, -5.6, 0, 4.25, 'concrete', { open: true });
    railing('x', -5.95, -5.6, L, 4.25); thin(-7.45, 0, -5.75, 0.14, 3.95, 0.14, 'rust'); block(-7.45, 0, -5.75, 0.14, 3.95, 0.14);
    // Changing cubicles and lockers.
    for (let i = 0; i < 9; i += 1) { const z = 7.5 + i * 0.62; bev(['blue', 'green', 'rust'][Math.floor(rand(0, 3))], -8.72, 0.98, z, 0.5, 1.9, 0.58); bev('black', -8.45, 1.35, z + 0.18, 0.02, 0.12, 0.04); }
    block(-8.72, 0, 10, 0.55, 2, 5.6);
    for (const s of [-1, 1]) for (const z of [-7.6, -2]) {
      // Chrome steps into the water.
      for (const dz of [-0.28, 0.28]) { cyl('chrome', s * (px - 0.1), -0.35, z + dz, 0.028, 1.7); part('arc', 'chrome', [s * (px + 0.12), 0.5, z + dz], [0.22, 0.028], [0, s > 0 ? 0 : Math.PI, 0]); cyl('chrome', s * (px + 0.34), 0.25, z + dz, 0.028, 0.5); }
      for (let k = 0; k < 4; k += 1) bev('chrome', s * (px - 0.12), -0.3 - k * 0.3, z, 0.1, 0.035, 0.56);
    }
    bev('white', 0, 0.62, z0 - 0.1, 0.55, 0.08, 2.6); bev('concrete', 0, 0.3, z0 - 0.95, 0.7, 0.6, 0.7); block(0, 0, z0 - 0.95, 0.75, 0.66, 0.75);
    for (const [x, z, turn] of [[7.6, -8.2, Math.PI / 2], [7.8, 3, Math.PI / 2 + 0.2], [-7.6, -2.5, Math.PI / 2], [-1.5, 12.8, 0], [5.6, -12.6, 0.4]]) bench(x, z, turn);
    for (const [x, z, t] of [[6.4, 10.5, 0.5], [6.9, -4.2, -0.3], [-5.2, 11.4, 2.4]]) {
      // Deck chairs.
      const c = Math.cos(t), s = Math.sin(t);
      for (let k = 0; k < 7; k += 1) bev('white', x + s * (k * 0.2 - 0.6), 0.34, z + c * (k * 0.2 - 0.6), 0.62, 0.035, 0.15, [0, t, 0]);
      for (let k = 0; k < 3; k += 1) bev('white', x + s * (0.82 + k * 0.14), 0.45 + k * 0.17, z + c * (0.82 + k * 0.14), 0.62, 0.035, 0.18, [-0.85, t, 0]);
      for (const u of [-0.3, 0.3]) for (const v of [-0.55, 0.65]) cyl('steel', x + c * u + s * v, 0.16, z - s * u + c * v, 0.022, 0.34);
      block(x, 0, z, 0.9, 0.45, 0.9);
    }
    pipeRun([-8.8, 3.1, -L + 0.3], [-8.8, 3.1, L - 0.3], 0.13); pipeRun([-8.8, 3.45, -L + 0.3], [-8.8, 3.45, -6], 0.07);
    for (const z of [-8.25, 2.75]) pipeRun([8.75, 0.1, z + 0.55], [8.75, H - 0.8, z + 0.55], 0.1);
    pipeRun([8.75, 0.55, -L + 0.3], [8.75, 0.55, -9], 0.11);
    bev('rust', 1.6, -0.72, -5.2, 0.34, 0.34, 7.4, [0.34, 0.42, 0.2]); rubble(2.6, -2.2, -7.6, 1.8, 90); rubble(-2.6, -2.2, -3, 1.3, 45, 'walltile'); rubble(7.4, 0, -12.6, 1.6, 80); rubble(-7.3, 0, 13.4, 1.4, 50); rubble(1, -2.2, -5, 2.6, 60); rubble(5, 0, 6.4, 1, 18);
    for (const [x, z] of [[7.9, -13.8], [8.35, -12.9], [-4.9, -13.9]]) barrel(x, 0, z);
    for (const [x, z] of [[-8.3, 1.3], [-8.4, 2.3], [5.2, 13.8]]) crate(x, 0, z);
    crate(-8.3, 0.8, 1.7, 0.7);
    for (const [x, z, r] of [[5.4, -9.6, 0], [8.2, 7.9, 1], [-5.4, -8.8, 2], [5.6, 2.9, 3], [-3, 13.9, 4], [3.1, 13.7, 5]]) scan(x > 4 ? 'potted_plant_02' : 'fern_02', x, 0, z, r, [0.4, 0.5, 0.4], { type: 'plant' });
    for (const [x, z] of [[2.4, -1.9], [-2.6, -6.4], [3.1, -8]]) scan('fern_02', x, x === 2.4 ? -1.7 : -2.2, z, rand(0, 6), null, { type: 'plant' });
    scan('lifebuoy', 8.9, 1.9, -2.75, -Math.PI / 2, null, { type: 'ring' });
    for (const z of bays) for (let k = 0; k < 3; k += 1) { const dz = rand(-1.6, 1.6); vine(8.9, 7.7 + rand(-0.2, 0.3), z + dz, rand(1.2, 6.5) * (k ? 0.7 : 1), [-1, 0], rand(0.6, 1.3)); }
    for (const [z, high] of [[-8.25, 6.5], [-2.75, 3.2], [8.25, 4.4], [13.6, 7], [-13.6, 8]]) ivy(8.97, high * 0.45, z, [-1, 0], 2.2, high);
    for (const [x, high] of [[-6.4, 7], [7, 5]]) ivy(x, high * 0.45, -14.97, [0, 1], 3, high);
    ivy(-8.97, 6.4, -13.4, [1, 0], 2.6, 4.5); ivy(-8.97, 7.6, 2.75, [1, 0], 1.6, 2.6); ivy(5.2, 8.2, 14.97, [0, -1], 3, 2.4);
    for (const [x, z, out] of [[6.2, -8.25, [-1, 0]], [-6.2, 2.75, [1, 0]], [6.2, 8.25, [-1, 0]]]) ivy(x + out[0] * 0.33, 1.9, z, out, 0.65, 3.6);
    for (let i = 0; i < 26; i += 1) vine((i % 2 ? 2.35 : -2.35) + rand(-0.2, 0.2), H - 0.05, rand(-11, 11), rand(0.6, 3), [0, 0], 1);
    for (let i = 0; i < 16; i += 1) vine(rand(-2.3, 2.3), H - 0.1, [-6.89, -4.1, 1.4, 4.2][i % 4] + rand(-1.3, 1.3), rand(0.8, 3.6), [0, 0], 0.8);
    for (let i = 0; i < 10; i += 1) vine(-5.85, 4.1, rand(-5, 14), rand(0.5, 2.2), [1, 0], 0.8);
    for (let i = 0; i < 7; i += 1) vine(rand(-3.4, 3.4), 7.9, -14.85, rand(1, 5), [0, 1], 1);
    for (let i = 0; i < 150; i += 1) { const x = rand() < 0.65 ? rand(7.4, 8.95) : rand(-8.9, -7); plan.tufts.push({ x, y: 0, z: rand(-14.8, 14.8), s: rand(0.1, x > 0 ? 0.55 : 0.28) }); }
    for (let i = 0; i < 40; i += 1) plan.tufts.push({ x: rand(-3.9, 3.9), y: -2.2, z: rand(-8.9, -1.4), s: rand(0.2, 0.75) });
    for (let i = 0; i < 2600; i += 1) { const x = rand(-8.9, 8.9), z = rand(-14.9, 14.9); plan.litter.push({ x, y: Math.abs(x) < px && z > z0 && z < z1 ? (z < -1.1 ? -2.19 : z > 5.2 ? 9 : -1.19) : 0.006, z }); }
    hangLamp(-7.3, 3.95, 0.5, -1.5, 3); hangLamp(-7.3, 3.95, 0.5, 6, 3); hangLamp(-7.3, 3.95, 0.5, 12.5, 3);
    lever(-8.9, 1.35, 5.6, [1, 0]);
    note(7.6, 0.49, -8.2, 'Last day of the season. Water supply shut at the main valve. Whoever finds this: the gallery stairs are still sound.');
    item(-7.6, 4.4, 13.6, 'the brass key'); item(0.6, -2.05, -8.2, 'the old medal'); item(7.9, 0.15, 14.2, 'the whistle');
    plan.spawn = { x: 4.3, y: 0, z: 12.2, yaw: Math.PI + 0.36, pitch: 0.04 };
  } else if (name === 'apartment') {
    W = 5.5; L = 4.5; H = 3.1;
    box(-W, -0.3, -L, W, 0, L, 'parquet');
    wall('x', W, 0.35, -L, L, 0, H, 'cleanpaint', [{ a: -3.6, b: -0.9, y0: 0.35, y1: 2.75, window: true, bars: [3, 2], frame: 'white' }, { a: 0.6, b: 3.3, y0: 0.35, y1: 2.75, window: true, bars: [3, 2], frame: 'white' }]);
    wall('x', -W, -0.35, -L, L, 0, H, 'cleanpaint', [{ a: -2.6, b: -0.8, y0: 0.9, y1: 2.4, window: true, bars: [2, 2], frame: 'white' }]);
    wall('z', -L, -0.35, -W - 0.35, W + 0.35, 0, H, 'accent'); wall('z', L, 0.35, -W - 0.35, W + 0.35, 0, H, 'cleanpaint');
    wall('x', -1.7, -0.14, -L, L, 0, H, 'cleanpaint', [{ a: 1.4, b: 2.5, y0: 0, y1: 2.2 }]);
    door(-1.77, 1.95, 1.1, 2.2, 'x', 'white');
    box(-W - 0.35, H, -L - 0.35, W + 0.35, H + 0.25, L + 0.35, 'cleanpaint');
    for (const x of [1.6]) box(x - 0.12, H - 0.18, -L, x + 0.12, H, L, 'darkwood');
    for (const [a, b, c, d] of [[-1.7, -L, W, -L + 0.02], [-1.7, L - 0.02, W, L], [-W, -L, -1.84, -L + 0.02], [-W, L - 0.02, -1.84, L], [-W, -L, -W + 0.02, L]]) box(a, 0, b, c, 0.09, d, 'white', { solid: false, lit: false });
    // Sitting.
    box(0.3, 0, -0.9, 4.3, 0.012, 2.9, 'rug', { solid: false });
    scan('sofa_03', 1, 0, 1, Math.PI / 2, [0.95, 0.75, 2.2], { type: 'sofa' });
    bev('darkwood', 2.7, 0.4, 1, 0.75, 0.06, 1.3); for (const dx of [-0.3, 0.3]) for (const dz of [-0.55, 0.55]) cyl('black', 2.7 + dx, 0.19, 1 + dz, 0.022, 0.38); block(2.7, 0, 1, 0.75, 0.44, 1.3);
    bev('marble', 2.6, 0.5, 0.7, 0.14, 0.14, 0.14); cyl('white', 2.75, 0.48, 1.3, 0.05, 0.1); bev('red', 2.7, 0.45, 1, 0.22, 0.035, 0.3, [0, 0.4, 0]);
    bev('darkwood', 4.95, 0.28, 3.9, 0.6, 0.55, 0.9); scan('potted_plant_01', 4.95, 0, 3.9, 0, [0.6, 0.9, 0.6], { type: 'plant' }); scan('potted_plant_02', 4.8, 0, -4, 2, [0.5, 0.8, 0.5], { type: 'plant' });
    // A wall of books.
    for (let level = 0; level < 5; level += 1) {
      bev('darkwood', 2.5, 0.1 + level * 0.45, 4.3, 3, 0.04, 0.34);
      if (level < 4) for (let x = 1.05; x < 3.9;) { const w = rand(0.025, 0.07), h = rand(0.22, 0.36); if (rand() < 0.86) bev(['red', 'blue', 'green', 'linen', 'leather', 'black', 'gold'][Math.floor(rand(0, 7))], x + w / 2, 0.12 + level * 0.45 + h / 2, 4.3 + rand(-0.02, 0.02), w * 0.92, h, 0.24); else if (rand() < 0.4) cyl('white', x + 0.08, 0.2 + level * 0.45, 4.3, 0.07, 0.16, [0, 0, 0], { top: 0.04 }); x += rand() < 0.86 ? w : 0.22; }
    }
    for (const x of [1, 2.5, 4]) bev('darkwood', x, 1, 4.3, 0.04, 1.86, 0.34); block(2.5, 0, 4.3, 3, 1.95, 0.34);
    // Cooking and eating.
    for (let i = 0; i < 6; i += 1) { const x = -1.2 + i * 0.62; bev('white', x, 0.45, -4.15, 0.6, 0.86, 0.62); bev('chrome', x, 0.72, -3.83, 0.3, 0.025, 0.02); if (i !== 2 && i !== 3) { bev('white', x, 2.25, -4.3, 0.6, 0.72, 0.36); bev('chrome', x, 1.99, -4.11, 0.3, 0.025, 0.02); } }
    bev('marble', 0.35, 0.9, -4.12, 3.75, 0.045, 0.7); block(0.35, 0, -4.15, 3.75, 0.92, 0.66); bev('black', 0.67, 0.928, -4.1, 0.56, 0.008, 0.5); bev('steel', 0.67, 1.95, -4.3, 0.9, 0.12, 0.4);
    cyl('steel', 0.55, 1.01, -4.2, 0.12, 0.16); cyl('chrome', -0.9, 1.06, -4.3, 0.022, 0.28); cyl('chrome', -0.9, 1.19, -4.22, 0.018, 0.18, [Math.PI / 2, 0, 0]); cyl('red', 1.7, 0.99, -4.25, 0.07, 0.14); cyl('green', 1.9, 1.04, -4.3, 0.05, 0.24);
    bev('wood', 3.6, 0.74, -2.6, 1.5, 0.055, 0.95); for (const dx of [-0.66, 0.66]) for (const dz of [-0.4, 0.4]) bev('wood', 3.6 + dx, 0.36, -2.6 + dz, 0.07, 0.72, 0.07); block(3.6, 0, -2.6, 1.5, 0.77, 0.95);
    scan('dining_chair_02', 3.3, 0, -3.3, 0, [0.45, 0.45, 0.45], { type: 'chair' }); scan('dining_chair_02', 3.9, 0, -1.85, Math.PI - 0.3, [0.45, 0.45, 0.45], { type: 'chair' });
    part('lathe', 'white', [3.6, 0.77, -2.6], [0.16, 0.09], [0, 0, 0]); for (let i = 0; i < 4; i += 1) part('rock', 'red', [3.6 + rand(-0.07, 0.07), 0.85, -2.6 + rand(-0.07, 0.07)], [0.045, 0.045, 0.045], [0, 0, 0], { seed: i + 1, smooth: true });
    // Bedroom.
    bev('darkwood', -4.2, 0.22, -1.9, 2.3, 0.3, 1.7); bev('linen', -4.15, 0.48, -1.9, 2.15, 0.24, 1.6, [0, 0, 0], { soft: 0.09 }); bev('accent', -3.75, 0.62, -1.9, 1.35, 0.09, 1.66, [0, 0, 0], { soft: 0.04 }); bev('darkwood', -5.4, 0.65, -1.9, 0.1, 1.1, 1.8);
    for (const dz of [-0.4, 0.4]) bev('white', -5.02, 0.67, -1.9 + dz, 0.45, 0.16, 0.65, [0, 0, 0.2], { soft: 0.075 });
    block(-4.25, 0, -1.9, 2.4, 0.65, 1.75);
    for (const dz of [-3.1, -0.7]) { bev('darkwood', -5.2, 0.28, dz, 0.45, 0.55, 0.45); cyl('linen', -5.2, 0.83, dz, 0.16, 0.22, [0, 0, 0], { top: 0.11 }); cyl('gold', -5.2, 0.63, dz, 0.03, 0.18); block(-5.2, 0, dz, 0.45, 0.58, 0.45); }
    bev('darkwood', -3.4, 1.1, 4.2, 1.9, 2.2, 0.55); for (const x of [-3.5, -3.3]) bev('gold', x, 1.15, 3.9, 0.025, 0.3, 0.025); block(-3.4, 0, 4.2, 1.9, 2.2, 0.55);
    box(-4.8, 0, -3, -2.4, 0.012, 0.4, 'linen', { solid: false });
    for (const [x, y, z, w, h] of [[-1.69, 1.7, -0.6, 1.1, 0.75], [-1.69, 1.75, -2.6, 0.5, 0.65], [-5.48, 1.7, 1.4, 0.9, 1.2]]) { bev('black', x, y, z, 0.035, h, w); part('painting', 'linen', [x + 0.022, y, z], [w - 0.13, h - 0.13], [0, Math.PI / 2, 0], { seed: Math.floor(rand(1, 1e6)) }); }
    // Curtains.
    for (const z of [-3.85, -0.65, 0.35, 3.55]) for (let k = 0; k < 5; k += 1) cyl('linen', 5.34 - (k % 2) * 0.05, 1.45, z + k * 0.09 - 0.18, 0.06, 2.8, [0, 0, 0], { solidShade: false });
    for (const z of [-2.25, 1.95]) cyl('black', 5.34, 2.9, z, 0.016, 3.3, [Math.PI / 2, 0, 0]);
    hangLamp(2.7, H, 0.7, 1, 1.5); hangLamp(3.6, H, 0.9, -2.6, 1.2); hangLamp(-3.6, H, 0.6, 0, 1.3);
    lever(4.6, 1.3, 4.46, [0, -1]);
    note(3.2, 0.77, -2.45, 'Back after eight. The kettle works if you hold the button. Feed the plants.');
    item(-5.2, 0.6, -0.55, 'the house keys');
    plan.spawn = { x: 0.1, y: 0, z: 3.1, yaw: Math.PI - 0.75, pitch: -0.08 };
  } else if (name === 'warehouse') {
    W = 11; L = 16; H = 9;
    box(-W, -0.3, -L, W, 0, L, 'factoryfloor');
    const bays = [-12, -6, 0, 6, 12];
    wall('x', W, 0.45, -L, L, 0, H, 'brick', bays.map((z) => ({ a: z - 1.9, b: z + 1.9, y0: 2.6, y1: 7.6, window: true, bars: [5, 6], broken: 0.14 })));
    wall('x', -W, -0.45, -L, L, 0, H, 'brick', bays.map((z) => ({ a: z - 1.5, b: z + 1.5, y0: 5.4, y1: 7.4, window: true, bars: [4, 3], broken: 0.3 })));
    wall('z', -L, -0.45, -W - 0.45, W + 0.45, 0, H, 'brick', [{ a: -2.4, b: 2.4, y0: 0, y1: 4 }]); wall('z', L, 0.45, -W - 0.45, W + 0.45, 0, H, 'brick');
    door(0, -L - 0.2, 4.8, 4, 'z', 'rust', 'Raise the shutter', true);
    box(-3, -0.3, -L - 4, 3, 0, -L - 0.45, 'concrete'); box(-3, 0, -L - 4.3, 3, 4.4, -L - 4, 'concrete'); box(-3.3, 0, -L - 4, -3, 4.4, -L - 0.45, 'concrete'); box(3, 0, -L - 4, 3.3, 4.4, -L - 0.45, 'concrete'); box(-3, 4, -L - 4, 3, 4.4, -L - 0.45, 'concrete');
    box(-W - 0.45, H, -L - 0.45, -3, H + 0.3, L + 0.45, 'concrete'); box(3, H, -L - 0.45, W + 0.45, H + 0.3, L + 0.45, 'concrete');
    for (let z = -L; z <= L; z += 4) { box(-3, H, z - 0.5, 3, H + 0.3, z + 0.5, 'concrete'); if (z < L) for (const x of [-2, 0, 2]) thin(x, H + 0.06, z + 2, 0.08, 0.14, 4, 'rust'); }
    for (let z = -12; z <= 12; z += 6) {
      thin(0, H - 1.05, z, W * 2, 0.16, 0.14, 'rust'); thin(0, H - 0.16, z, W * 2, 0.16, 0.14, 'rust');
      for (let x = -W + 1; x < W; x += 1.6) { part('box', 'rust', [x, H - 0.55, z], [0.07, 1.15, 0.07], [0, 0, 0.8]); thin(x + 0.8, H - 1, z, 0.07, 0.9, 0.07, 'rust'); }
    }
    for (const x of [-6, 6]) for (const z of [-9, -3, 3, 9]) { box(x - 0.16, 0, z - 0.03, x + 0.16, H - 1, z + 0.03, 'rust', { lit: false }); for (const s of [-1, 1]) box(x + s * 0.14, 0, z - 0.16, x + s * 0.18, H - 1, z + 0.16, 'rust', { lit: false }); box(x - 0.3, 0, z - 0.3, x + 0.3, 0.12, z + 0.3, 'concrete'); }
    box(-W, 3.4, 9, W, 3.65, L, 'steel');
    stairs(-W + 0.1, -W + 1.6, 3.6, 9, 0, 3.65, 'steel', { open: true }); railing('z', 9.05, -W, W, 3.65, 'rust', [-W + 0.1, -W + 1.7]);
    for (const x of [-4.5, 0, 4.5]) { thin(x, 0, 9.2, 0.18, 3.4, 0.18, 'rust'); block(x, 0, 9.2, 0.18, 3.4, 0.18); }
    // Racking with loads on it.
    for (const [rx, z] of [[-8.2, -10], [-8.2, -4], [-8.2, 0], [2.6, -5], [2.6, 1]]) {
      for (const dx of [-0.55, 0.55]) for (const dz of [-1.7, 0, 1.7]) thin(rx + dx, 0, z + dz, 0.08, 3.4, 0.08, 'blue');
      for (const y of [0.15, 1.35, 2.55]) { thin(rx, y, z, 1.2, 0.07, 3.5, 'wood'); for (let k = -1.25; k < 1.5; k += 0.85) if (rand() < 0.68) { const s = rand(0.5, 0.75); if (y < 1) crate(rx, y + 0.07, z + k, s, rand(-0.15, 0.15)); else bev(rand() < 0.5 ? 'wood' : 'card', rx + rand(-0.1, 0.1), y + 0.07 + s / 2, z + k, s, s, s, [0, rand(-0.2, 0.2), 0], { soft: 0.02 }); } }
      block(rx, 0, z, 1.25, 3.4, 3.55);
    }
    for (const [x, z] of [[7.6, -13.6], [8.4, -13.2], [8, -14.4], [-3, 7.8], [-2.2, 8.3], [9.8, 7]]) barrel(x, 0, z);
    for (const [x, z] of [[5, 12], [5.9, 11.6], [-7, 13], [4, -13], [-1.5, -9.5]]) crate(x, 0, z, 1);
    crate(5.4, 1, 11.8, 0.8);
    // A boiler and a machine.
    cyl('rust', 8.6, 1.9, 3, 1.25, 3.2); cyl('rust', 8.6, 3.62, 3, 1.25, 0.25, [0, 0, 0], { top: 0.5 }); for (const y of [0.6, 1.9, 3.1]) cyl('steel', 8.6, y, 3, 1.29, 0.09); for (const dx of [-0.8, 0.8]) for (const dz of [-0.8, 0.8]) cyl('steel', 8.6 + dx, 0.18, 3 + dz, 0.11, 0.36); block(8.6, 0, 3, 2.5, 3.8, 2.5);
    pipeRun([8.6, 3.7, 3], [8.6, 5.2, 3], 0.2); pipeRun([8.6, 5.2, 3], [W - 0.05, 5.2, 3], 0.2); pipeRun([10.75, 1, -L + 0.3], [10.75, 1, L - 0.3], 0.12); pipeRun([10.75, 1.45, -L + 0.3], [10.75, 1.45, 3], 0.08); pipeRun([-10.75, 4.6, -L + 0.3], [-10.75, 4.6, 8.8], 0.16);
    bev('green', 8, 0.6, -6.5, 1.3, 1.2, 2.6); bev('green', 8.1, 1.55, -7.2, 0.9, 0.7, 0.9); cyl('chrome', 7.9, 1.35, -6, 0.28, 1.1, [Math.PI / 2, 0, 0]); for (let k = 0; k < 5; k += 1) { cyl('black', 7.34, 1, -7.3 + k * 0.22, 0.05, 0.04, [0, 0, Math.PI / 2]); } bev('red', 7.33, 0.7, -5.8, 0.02, 0.18, 0.18); block(8, 0, -6.5, 1.35, 1.9, 2.65);
    scan('utility_box_01', -10.8, 1.2, 6.5, Math.PI / 2, null, { type: 'panel' });
    rubble(-9.5, 0, -14.5, 1.8, 70, 'brick'); rubble(4, 0, 5, 1.2, 25); rubble(9.5, 0, 14, 1.6, 50);
    for (let i = 0; i < 1400; i += 1) plan.litter.push({ x: rand(-10.9, 10.9), y: 0.006, z: rand(-15.9, 15.9) });
    for (let i = 0; i < 40; i += 1) plan.tufts.push({ x: rand(9.8, 10.9), y: 0, z: rand(-15.8, 15.8), s: rand(0.08, 0.3) });
    for (const z of bays) if (rand() < 0.8) vine(10.9, 7.7, z + rand(-1.8, 1.8), rand(1, 4), [-1, 0], 0.7);
    for (const z of [-9, 0]) hangLamp(-3, H - 1, 1.6, z, 7); hangLamp(4, H - 1, 1.6, -11, 7); hangLamp(0, 3.4, 0.35, 12.5, 4);
    lever(-10.9, 1.35, -1.8, [1, 0]);
    note(2.6, 1.43, -5, 'Shift log: shutter motor replaced. Pressure on the boiler reads high, do not light it.');
    item(9, 4, 13, 'the foreman\'s badge'); item(-9.6, 0.15, 14.6, 'the fuse');
    plan.spawn = { x: -4, y: 0, z: 7, yaw: Math.PI - 0.55, pitch: 0.06 };
  } else if (name === 'temple') {
    W = 9; L = 18; H = 11;
    box(-W, -0.3, -L, W, 0, L, 'flags');
    const bays = [-10, -5, 0, 5, 10, 15];
    wall('x', W, 0.7, -L, L, 0, H, 'stone', bays.map((z) => ({ a: z - 0.85, b: z + 0.85, y0: 2.4, y1: 8.6, window: true, bars: [3, 9], frame: 'darkwood', broken: 0.2 })));
    wall('x', -W, -0.7, -L, L, 0, H, 'stone', bays.map((z) => ({ a: z - 0.6, b: z + 0.6, y0: 6.2, y1: 8.4, window: true, bars: [2, 4], frame: 'darkwood', broken: 0.2 })));
    wall('z', -L, -0.7, -W - 0.7, W + 0.7, 0, H, 'stone', [{ a: -1, b: 1, y0: 6, y1: 9.4, window: true, bars: [3, 5], frame: 'gold' }]); wall('z', L, 0.7, -W - 0.7, W + 0.7, 0, H, 'stone', [{ a: -1.6, b: 1.6, y0: 0, y1: 3.8 }]);
    door(0, L + 0.3, 3.2, 3.8, 'z', 'darkwood', 'Push open the great doors');
    box(-2.2, -0.3, L + 0.7, 2.2, 0, L + 3.5, 'flags'); box(-2.2, 0, L + 3.5, 2.2, 4.2, L + 3.8, 'stone'); box(-2.2, 0, L + 0.7, -1.6, 4.2, L + 3.5, 'stone'); box(1.6, 0, L + 0.7, 2.2, 4.2, L + 3.5, 'stone'); box(-1.6, 3.8, L + 0.7, 1.6, 4.2, L + 3.5, 'stone');
    box(-W - 0.7, H, -L - 0.7, W + 0.7, H + 0.4, L + 0.7, 'darkwood');
    for (let z = -15; z <= 15; z += 3) box(-W, H - 0.5, z - 0.17, W, H, z + 0.17, 'darkwood');
    for (const x of [-5.4, 5.4]) {
      box(x - 0.35, H - 1.3, -L, x + 0.35, H - 0.5, L, 'stone');
      for (let z = -7.5; z <= 12.5; z += 5) {
        cyl('stone', x, 4.6, z, 0.52, 8.6, [0, 0, 0], { top: 0.44, seg: 20, flute: true });
        box(x - 0.75, 0, z - 0.75, x + 0.75, 0.35, z + 0.75, 'stone'); cyl('stone', x, 0.48, z, 0.68, 0.26, [0, 0, 0], { seg: 20 });
        cyl('stone', x, 9.1, z, 0.46, 0.4, [0, 0, 0], { top: 0.7, seg: 20 }); box(x - 0.75, 9.3, z - 0.75, x + 0.75, H - 1.3, z + 0.75, 'stone'); block(x, 0, z, 1.05, 9.3, 1.05);
      }
    }
    // The raised end, its steps and what stands on it.
    box(-W, 0, -L, W, 1.2, -13, 'marble'); stairs(-4, 4, -11.2, -13, 0, 1.2, 'marble');
    box(-1.6, 1.2, -16.6, 1.6, 2.1, -15.2, 'marble'); box(-1.8, 2.1, -16.75, 1.8, 2.25, -15.05, 'marble');
    scan('gothic_statue', 0, 2.25, -16, 0, [0.8, 2, 0.8], { type: 'statue' });
    for (const x of [-4.6, 4.6]) scan('marble_bust_01', x, 2.2, -15.5, x > 0 ? -0.4 : 0.4, null, { type: 'statue' });
    for (const x of [-4.6, 4.6]) box(x - 0.35, 1.2, -15.85, x + 0.35, 2.2, -15.15, 'stone');
    scan('treasure_chest', -2.9, 1.2, -15.4, 0.3, [1, 0.6, 0.6], { type: 'chest' });
    box(-1.3, 0, -11.2, 1.3, 0.014, 14, 'rug', { solid: false }); for (const x of [-1.22, 1.22]) box(x - 0.05, 0.014, -11.2, x + 0.05, 0.02, 14, 'gold', { solid: false, lit: false });
    for (const [x, z, y] of [[-3.2, -12.3, 0], [3.2, -12.3, 0], [-6.6, -14.4, 1.2], [6.6, -14.4, 1.2], [-3.6, 2.5, 0], [3.6, 2.5, 0], [-3.6, 12.5, 0], [3.6, 12.5, 0]]) {
      cyl('black', x, y + 0.55, z, 0.07, 1.1); for (let k = 0; k < 3; k += 1) cyl('black', x + Math.cos(k * 2.09) * 0.18, y + 0.12, z + Math.sin(k * 2.09) * 0.18, 0.03, 0.42, [Math.sin(k * 2.09) * 0.7, 0, -Math.cos(k * 2.09) * 0.7]);
      cyl('rust', x, y + 1.2, z, 0.16, 0.24, [0, 0, 0], { top: 0.36, open: true }); part('flame', 'gold', [x, y + 1.42, z], [0.2, 0.55, 0.2]); lamp(x, y + 1.55, z, [1, 0.52, 0.2], 9, { flicker: true, range: 12 }); block(x, y, z, 0.6, 1.35, 0.6);
    }
    for (let z = -5; z <= 10; z += 5) for (const s of [-1, 1]) { part('banner', s > 0 ? 'rug' : 'blue', [s * 5.4 - s * 0.6, 6, z], [1.05, 3.4], [0, -s * Math.PI / 2, 0]); cyl('gold', s * 4.78, 7.75, z, 0.035, 1.3, [Math.PI / 2, 0, 0]); }
    rubble(7.8, 0, 16, 1.8, 90, 'stone'); rubble(-7.6, 0, -2, 1.3, 40, 'stone');
    for (const [x, z] of [[-8, 15.5], [-7.4, 16.6], [8.1, -6]]) barrel(x, 0, z);
    for (let i = 0; i < 1500; i += 1) { const x = rand(-8.9, 8.9), z = rand(-12.9, 17.9); plan.litter.push({ x, y: 0.022, z }); }
    for (let i = 0; i < 90; i += 1) plan.tufts.push({ x: rand(7.6, 8.9), y: 0, z: rand(-10.8, 17.8), s: rand(0.08, 0.35) });
    for (const z of bays) vine(8.9, 8.8, z + rand(-1.2, 1.2), rand(1.5, 6), [-1, 0], 1.1);
    for (const [z, high] of [[-7.5, 5], [2.5, 3.5], [12.5, 6.5]]) ivy(8.97, high * 0.45, z, [-1, 0], 2, high);
    for (const [z, high] of [[-2.5, 4], [16, 7]]) ivy(-8.97, high * 0.45, z, [1, 0], 2.4, high);
    lever(-8.9, 1.35, 13.5, [1, 0]);
    note(1.2, 2.27, -15.3, 'When the fires are lit the old doors will answer. Take the seal and go quietly.');
    item(-2.9, 1.95, -15, 'the temple seal'); item(7.8, 0.3, 16, 'a silver coin');
    plan.spawn = { x: 1.8, y: 0, z: 14.5, yaw: Math.PI + 0.14, pitch: 0.1 };
  } else {
    W = 5; L = 16; H = 4.4;
    box(-W, -0.3, -L, W, 0, L, 'grate'); for (const x of [-1.5, 1.5]) box(x - 0.2, 0, -L, x + 0.2, 0.012, L, 'hulldark', { solid: false });
    const bays = [-12, -6, 0, 6, 12];
    wall('x', W, 0.45, -L, L, 0, H, 'hull', bays.map((z) => ({ a: z - 2.3, b: z + 2.3, y0: 0.9, y1: 3.5, window: true, bars: [3, 1], frame: 'hulldark' })));
    wall('x', -W, -0.45, -L, L, 0, H, 'hull'); wall('z', -L, -0.45, -W - 0.45, W + 0.45, 0, H, 'hull', [{ a: -1.2, b: 1.2, y0: 0, y1: 2.8 }]); wall('z', L, 0.45, -W - 0.45, W + 0.45, 0, H, 'hull');
    door(0, -L - 0.2, 2.4, 2.8, 'z', 'hulldark', 'Open the airlock', true);
    box(-1.7, -0.3, -L - 3.5, 1.7, 0, -L - 0.45, 'grate'); box(-1.7, 0, -L - 3.8, 1.7, 3.1, -L - 3.5, 'hull'); box(-1.7, 0, -L - 3.5, -1.2, 3.1, -L - 0.45, 'hull'); box(1.2, 0, -L - 3.5, 1.7, 3.1, -L - 0.45, 'hull'); box(-1.2, 2.8, -L - 3.5, 1.2, 3.1, -L - 0.45, 'hull');
    box(-W - 0.45, H, -L - 0.45, W + 0.45, H + 0.3, L + 0.45, 'hulldark');
    for (let z = -15; z <= 15; z += 3) {
      for (const s of [-1, 1]) { box(s * W, 0, z - 0.17, s * (W - 0.35), H, z + 0.17, 'hulldark'); box(s * (W - 0.35), H - 0.75, z - 0.17, s * (W - 1), H - 0.25, z + 0.17, 'hulldark'); part('glow', 'white', [s * (W - 0.37), 1.9, z], [0.03, 1.4, 0.05], [0, 0, 0], { colour: [0.25, 0.75, 1], power: 2.5, lamp: true }); }
      box(-W, H - 0.25, z - 0.17, W, H, z + 0.17, 'hulldark');
    }
    for (let z = -13.5; z <= 13.5; z += 3) { for (const x of [-2.3, 2.3]) part('glow', 'white', [x, H - 0.03, z], [0.32, 0.03, 1.9], [0, 0, 0], { colour: [0.85, 0.93, 1], power: 4.5, lamp: true }); if (Math.abs(((z + 13.5) / 3) % 2) < 0.5) for (const x of [-2.3, 2.3]) lamp(x, H - 0.2, z, [0.8, 0.9, 1], 3.2, { range: 7 }); }
    for (const x of [-3.6, -0.5, 0.5, 3.6]) pipeRun([x, H - 0.12, -L], [x, H - 0.12, L], 0.07, x === 0.5 ? 'red' : 'steel');
    pipeRun([-4.75, 3.4, -L], [-4.75, 3.4, L], 0.14, 'steel'); pipeRun([-4.8, 0.3, -L], [-4.8, 0.3, L], 0.09, 'hulldark');
    for (const z of [-10.5, -4.5, 1.5, 7.5]) {
      // A desk of screens.
      bev('hulldark', -4.45, 0.45, z, 0.75, 0.9, 1.9); bev('hull', -4.3, 0.94, z, 0.95, 0.08, 2); block(-4.4, 0, z, 0.95, 1, 2);
      for (let k = -1; k <= 1; k += 1) { bev('black', -4.72, 1.45, z + k * 0.62, 0.06, 0.5, 0.58, [0, 0, 0.12]); part('screen', 'black', [-4.67, 1.45, z + k * 0.62], [0.52, 0.42], [0, Math.PI / 2, 0], { seed: Math.floor(rand(1, 1e6)) }); }
      for (let k = 0; k < 12; k += 1) part('glow', 'white', [-4.05, 0.99, z - 0.8 + k * 0.14], [0.06, 0.015, 0.08], [0, 0, 0], { colour: [[0.2, 1, 0.5], [1, 0.5, 0.15], [0.3, 0.7, 1]][Math.floor(rand(0, 3))], power: 2 });
      lamp(-3.9, 1.5, z, [0.25, 0.65, 1], 0.8, { range: 4 });
      cyl('black', -3.6, 0.28, z + 0.2, 0.05, 0.55); bev('cloth', -3.6, 0.58, z + 0.2, 0.5, 0.09, 0.5, [0, 0.3, 0], { soft: 0.03 }); bev('cloth', -3.33, 0.95, z + 0.28, 0.1, 0.65, 0.48, [0, 0.3, 0], { soft: 0.04 }); block(-3.55, 0, z + 0.2, 0.55, 0.9, 0.55);
    }
    for (const [x, y, z, s] of [[3.9, 0, -14.4, 1], [2.8, 0, -14.7, 0.8], [4, 1, -14.4, 0.8], [3.8, 0, 14.2, 1.1], [-3.9, 0, 14.3, 1]]) { bev('hulldark', x, y + s / 2, z, s, s, s, [0, rand(-0.2, 0.2), 0], { soft: 0.07 }); bev('gold', x, y + s / 2, z, s + 0.02, 0.08, s + 0.02); block(x, y, z, s, s, s); }
    for (const z of [10.8, 12.4]) { cyl('hulldark', -4.2, 0.2, z, 0.62, 0.4); cyl('glass', -4.2, 1.45, z, 0.5, 2.1); cyl('hulldark', -4.2, 2.65, z, 0.62, 0.3); part('glow', 'white', [-4.2, 0.43, z], [0.7, 0.03, 0.7], [0, 0, 0], { colour: [0.3, 1, 0.8], power: 3 }); lamp(-4, 1, z, [0.3, 1, 0.8], 1.4, { range: 4 }); block(-4.2, 0, z, 1.25, 2.8, 1.25); }
    cyl('hulldark', 0, 0.35, 3, 0.75, 0.7, [0, 0, 0], { top: 0.55, seg: 24 }); part('glow', 'white', [0, 0.72, 3], [0.8, 0.02, 0.8], [0, 0, 0], { colour: [0.3, 0.8, 1], power: 2 }); lamp(0, 1.3, 3, [0.3, 0.75, 1], 2, { range: 5 }); block(0, 0, 3, 1.4, 0.75, 1.4);
    part('holo', 'white', [0, 1.45, 3], [0.36, 0.36, 0.36]);
    scan('utility_box_01', -4.9, 1.3, -14.5, Math.PI / 2, null, { type: 'panel' });
    lever(4.9, 1.35, 9, [-1, 0]);
    note(-4.1, 0.99, -4.1, 'Log 41. The outer ring lost pressure. The core is still in the airlock cradle. Do not leave it there.');
    item(0.3, 0.3, -L - 2.4, 'the reactor core'); item(3.9, 1.3, 14.2, 'a data chip');
    plan.spawn = { x: -0.6, y: 0, z: 13.2, yaw: Math.PI - 0.16, pitch: 0 };
  }
  plan.bounds = { x0: -W, x1: W, y0: name === 'pool' ? -2.3 : 0, y1: H, z0: -L, z1: L };
  return plan;
}

/* What to multiply a scan by so that it reflects as much, and nearly in the colour, as the surface is meant to. */
function itrLevel(image, want) {
  const c = globalThis.document.createElement('canvas'); c.width = c.height = 16;
  const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(image, 0, 0, 16, 16);
  const data = g.getImageData(0, 0, 16, 16).data, mean = [0, 0, 0];
  for (let i = 0; i < data.length; i += 4) for (let k = 0; k < 3; k += 1) mean[k] += (data[i + k] / 255) ** 2.2 / 256;
  const light = (v) => v[0] * 0.2126 + v[1] * 0.7152 + v[2] * 0.0722, all = light(want) / Math.max(0.01, light(mean));
  return want.map((v, k) => Math.min(4, Math.max(0.25, all * 0.45 + (v / Math.max(0.01, mean[k])) * 0.55)));
}

/* A tree of boxes to cast rays through. trace() returns the box hit first (or -1) and leaves where in hit. */
function itrBvh(boxes) {
  const n = boxes.length, b = new Float64Array(n * 6), list = Array.from({ length: n }, (_, i) => i), nodes = [];
  boxes.forEach((o, i) => b.set([o.x0, o.y0, o.z0, o.x1, o.y1, o.z1], i * 6));
  const order = new Int32Array(n);
  let placed = 0;
  const bounds = (some) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const i of some) for (let k = 0; k < 3; k += 1) { lo[k] = Math.min(lo[k], b[i * 6 + k]); hi[k] = Math.max(hi[k], b[i * 6 + 3 + k]); } return [...lo, ...hi]; };
  const make = (some) => {
    const id = nodes.length, node = { box: bounds(some), from: 0, count: 0, right: 0 };
    nodes.push(node);
    if (some.length <= 3) { node.from = placed; node.count = some.length; for (const i of some) order[placed++] = i; return id; }
    // Cut where the two halves' boxes cover the least: long walls make a middle cut wasteful.
    let best = null;
    for (let k = 0; k < 3; k += 1) {
      const sorted = [...some].sort((p, q) => b[p * 6 + k] + b[p * 6 + 3 + k] - b[q * 6 + k] - b[q * 6 + 3 + k]);
      const sweep = (part) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; return part.map((i) => { for (let j = 0; j < 3; j += 1) { lo[j] = Math.min(lo[j], b[i * 6 + j]); hi[j] = Math.max(hi[j], b[i * 6 + 3 + j]); } const x = hi[0] - lo[0], y = hi[1] - lo[1], z = hi[2] - lo[2]; return x * y + y * z + z * x; }); };
      const left = sweep(sorted), right = sweep([...sorted].reverse()).reverse();
      for (let i = 1; i < sorted.length; i += 1) { const cost = left[i - 1] * i + right[i] * (sorted.length - i); if (!best || cost < best.cost) best = { cost, i, sorted }; }
    }
    make(best.sorted.slice(0, best.i));
    node.right = make(best.sorted.slice(best.i));
    return id;
  };
  if (n) make(list);
  const box = new Float64Array(nodes.length * 6), from = new Int32Array(nodes.length), count = new Int32Array(nodes.length), right = new Int32Array(nodes.length);
  nodes.forEach((o, i) => { box.set(o.box, i * 6); from[i] = o.from; count[i] = o.count; right[i] = o.right; });
  const stack = new Int32Array(128), nears = new Float64Array(128), hit = { t: 0, face: 0 };
  let ox = 0, oy = 0, oz = 0, ix = 0, iy = 0, iz = 0, best = 0;
  // How far along the ray a node starts, or -1 where it is missed.
  const enters = (node) => {
    const o = node * 6;
    let t0 = (box[o] - ox) * ix, t1 = (box[o + 3] - ox) * ix, near = t0 < t1 ? t0 : t1, leave = t0 < t1 ? t1 : t0;
    t0 = (box[o + 1] - oy) * iy; t1 = (box[o + 4] - oy) * iy;
    if (t0 > t1) { const t = t0; t0 = t1; t1 = t; }
    if (t0 > near) near = t0; if (t1 < leave) leave = t1;
    t0 = (box[o + 2] - oz) * iz; t1 = (box[o + 5] - oz) * iz;
    if (t0 > t1) { const t = t0; t0 = t1; t1 = t; }
    if (t0 > near) near = t0; if (t1 < leave) leave = t1;
    return leave < 0 || near > leave || near > best ? -1 : near < 0 ? 0 : near;
  };
  return {
    hit,
    trace(px, py, pz, dx, dy, dz, far = 1e9) {
      ox = px; oy = py; oz = pz; ix = 1 / (dx || 1e-9); iy = 1 / (dy || 1e-9); iz = 1 / (dz || 1e-9); best = far;
      let found = -1, top = 0;
      if (n && enters(0) >= 0) { stack[0] = 0; nears[0] = 0; top = 1; }
      while (top) {
        const node = stack[--top];
        if (nears[top] > best) continue;
        const many = count[node];
        if (!many) {
          // The nearer half is looked through first, so the farther one is often never opened.
          const a = node + 1, z = right[node], ta = enters(a), tz = enters(z);
          if (ta >= 0 && tz >= 0) { const nearA = ta <= tz; stack[top] = nearA ? z : a; nears[top++] = nearA ? tz : ta; stack[top] = nearA ? a : z; nears[top++] = nearA ? ta : tz; }
          else if (ta >= 0) { stack[top] = a; nears[top++] = ta; } else if (tz >= 0) { stack[top] = z; nears[top++] = tz; }
          continue;
        }
        for (let s = from[node], end = s + many; s < end; s += 1) {
          const i = order[s], o = i * 6;
          let a0 = (b[o] - ox) * ix, a1 = (b[o + 3] - ox) * ix, enter = a0 < a1 ? a0 : a1, out = a0 < a1 ? a1 : a0, axis = 0;
          a0 = (b[o + 1] - oy) * iy; a1 = (b[o + 4] - oy) * iy;
          if (a0 > a1) { const t = a0; a0 = a1; a1 = t; }
          if (a0 > enter) { enter = a0; axis = 1; } if (a1 < out) out = a1;
          a0 = (b[o + 2] - oz) * iz; a1 = (b[o + 5] - oz) * iz;
          if (a0 > a1) { const t = a0; a0 = a1; a1 = t; }
          if (a0 > enter) { enter = a0; axis = 2; } if (a1 < out) out = a1;
          if (enter > out || enter <= 1e-5 || enter >= best) continue;
          best = enter; found = i;
          hit.face = axis * 2 + ((axis === 0 ? dx : axis === 1 ? dy : dz) > 0 ? 1 : 0);
        }
      }
      hit.t = best;
      return found;
    },
  };
}

/* The highest thing under a footprint that a walker at y can stand on. */
function itrFloor(boxes, x, y, z, r = 0.3, step = 0.45) {
  let top = -100;
  for (const b of boxes) if (b.solid && !b.gone && b.y1 <= y + step && b.y1 > top && x + r * 0.6 > b.x0 && x - r * 0.6 < b.x1 && z + r * 0.6 > b.z0 && z - r * 0.6 < b.z1) top = b.y1;
  return top;
}
function itrBlocked(boxes, x, y, z, r = 0.3, tall = 1.7, step = 0.45) {
  for (const b of boxes) if (b.solid && !b.gone && b.y1 > y + step && b.y0 < y + tall && x + r > b.x0 && x - r < b.x1 && z + r > b.z0 && z - r < b.z1) return b;
  return null;
}
/* Walks a position (its y is at the feet) sliding along what is in the way and climbing steps. */
function itrMove(boxes, pos, dx, dz, r = 0.3, tall = 1.7) {
  const parts = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (r * 0.6)));
  for (let i = 0; i < parts; i += 1) {
    for (const [mx, mz] of [[dx / parts, 0], [0, dz / parts]]) {
      if (!mx && !mz) continue;
      const x = pos.x + mx, z = pos.z + mz, floor = itrFloor(boxes, x, pos.y, z, r), y = floor > pos.y ? floor : pos.y;
      if (!itrBlocked(boxes, x, y, z, r, tall)) { pos.x = x; pos.z = z; pos.y = y; }
    }
  }
  return pos;
}

/*
 * The faces of the drawn boxes that can be seen from inside, each given its own patch of one picture of the light.
 * A patch is w by h texels; density is texels to the metre.
 */
function itrCharts(plan, budget = 60000) {
  const solid = plan.boxes.filter((b) => b.draw && b.lit), { bounds } = plan;
  const inside = (x, y, z, own) => solid.some((b) => b !== own && x > b.x0 && x < b.x1 && y > b.y0 && y < b.y1 && z > b.z0 && z < b.z1);
  const faces = [];
  for (const box of plan.boxes) {
    if (!box.draw) continue;
    const lo = [box.x0, box.y0, box.z0], hi = [box.x1, box.y1, box.z1];
    for (let f = 0; f < 6; f += 1) {
      const axis = f >> 1, sign = f & 1 ? -1 : 1, u = axis === 0 ? 2 : 0, v = axis === 1 ? 2 : 1, plane = sign > 0 ? hi[axis] : lo[axis];
      const face = { box, f, axis, sign, u, v, plane, u0: lo[u], u1: hi[u], v0: lo[v], v1: hi[v], mat: box.faces?.[f] || box.mat };
      if (box.lit) {
        const probe = (a, b) => { const p = [0, 0, 0]; p[axis] = plane + sign * 0.01; p[u] = face.u0 + (face.u1 - face.u0) * a; p[v] = face.v0 + (face.v1 - face.v0) * b; return p; };
        const spots = [0.5, 0.027, 0.219, 0.383, 0.641, 0.813, 0.971], marks = spots.flatMap((a) => spots.map((b) => probe(a, b)));
        // Faces turned out of the building are never seen.
        const slack = plan.kind === 'pool' || plan.kind === 'temple' ? 3.6 : 4.4, c = marks[0];
        if (c[0] < bounds.x0 - slack || c[0] > bounds.x1 + slack || c[2] < bounds.z0 - slack - 0.2 || c[2] > bounds.z1 + slack + 0.2 || c[1] > bounds.y1 + 0.34 || c[1] < bounds.y0 - 0.05) continue;
        if (axis < 2 && (axis === 0 ? Math.abs(plane) > bounds.x1 + 0.3 && sign === Math.sign(plane) : plane > bounds.y1 + 0.3)) continue;
        if (axis === 2 && Math.abs(plane) > bounds.z1 + 0.3 && sign === Math.sign(plane)) continue;
        if (marks.every((p) => inside(p[0], p[1], p[2], box))) continue;
      }
      faces.push(face);
    }
  }
  const lit = faces.filter((face) => face.box.lit);
  const area = (face) => (face.u1 - face.u0) * (face.v1 - face.v0);
  let density = Math.min(7, Math.sqrt(budget / lit.reduce((s, face) => s + area(face), 0))), total = 0;
  for (const face of lit) {
    face.w = Math.max(2, Math.min(512, Math.ceil((face.u1 - face.u0) * density)));
    face.h = Math.max(2, Math.min(512, Math.ceil((face.v1 - face.v0) * density)));
    face.base = total; total += face.w * face.h;
  }
  // Shelves, tallest first, one texel of margin round each.
  const width = 1024;
  let x = 0, y = 0, row = 0;
  for (const face of [...lit].sort((a, b) => b.h - a.h)) {
    if (x + face.w + 2 > width) { x = 0; y += row; row = 0; }
    face.x = x + 1; face.y = y + 1; x += face.w + 2; row = Math.max(row, face.h + 2);
  }
  return { faces, lit, total, width, height: Math.max(4, Math.ceil((y + row) / 4) * 4), density };
}

/*
 * Light worked out from the room itself: sky and sun coming in, bouncing off each surface's own colour, shaded in the
 * corners. Done in slices so the page stays alive. Returns irradiance per texel and a grid of probes for the props.
 */
async function itrBake(plan, charts, { rays = 56, probeRays = 96, spacing = 1.1, pause = () => Promise.resolve(), progress = () => {} } = {}) {
  const look = plan.look, { lit, total } = charts;
  // Bars and rails barely change bounced light and cost much of the time; the sun's own shadow still draws them.
  const boxes = plan.boxes.filter((b) => b.draw && (b.lit || Math.min(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0) > 0.3)), tree = itrBvh(boxes);
  const faceOf = boxes.map(() => new Array(6).fill(null));
  const index = new Map(boxes.map((b, i) => [b, i]));
  for (const face of lit) faceOf[index.get(face.box)][face.f] = face;
  const s = look.sun, sl = Math.hypot(...s), sun = s.map((v) => v / sl);
  const sunE = look.sunColour.map((c) => c * look.sunPower);
  const sky = (dy, out, k) => {
    const up = dy > -0.05, from = up ? look.sky : look.ground, m = up ? look.skyPower * (0.75 + 0.25 * Math.max(0, dy)) : look.skyPower * 0.8;
    for (let c = 0; c < 3; c += 1) out[k + c] += from[c] * m;
  };
  const alb = new Float32Array(total * 3), direct = new Float32Array(total * 3), lamps = new Float32Array(total * 3), open = new Float32Array(total * 3), valid = new Uint8Array(total);
  const hits = new Int32Array(total * rays).fill(-1);
  const occluded = (p, d, far) => tree.trace(p[0], p[1], p[2], d[0], d[1], d[2], far) >= 0;
  const lampLight = (p, n, out, k) => {
    for (const l of plan.lamps) {
      const x = l.x - p[0], y = l.y - p[1], z = l.z - p[2], d = Math.hypot(x, y, z);
      if (d > l.range || d < 0.02) continue;
      const cos = n ? (x * n[0] + y * n[1] + z * n[2]) / d : 1;
      if (cos <= 0) continue;
      if (occluded(p, [x / d, y / d, z / d], d - 0.05)) continue;
      const fall = (l.power * cos * Math.max(0, 1 - (d / l.range) ** 4)) / (d * d + 0.35);
      for (let c = 0; c < 3; c += 1) out[k + c] += l.colour[c] * fall;
    }
  };
  let mark = Date.now();
  const breathe = async (share) => { if (Date.now() - mark > 24) { progress(share); await pause(); mark = Date.now(); } };
  const random = itrRandom(plan.seed + 7);
  const side = Math.ceil(Math.sqrt(rays));
  for (const face of lit) {
    const { axis, sign, u, v, plane, w, h, base } = face, n = [0, 0, 0]; n[axis] = sign;
    const colour = ITR_SURF[face.mat].albedo;
    const low = [0, 0, 0], high = [0, 0, 0]; low[axis] = plane - 0.02; high[axis] = plane + 0.02; low[u] = face.u0; high[u] = face.u1; low[v] = face.v0; high[v] = face.v1;
    const covering = boxes.filter((b) => b !== face.box && b.lit && b.x0 < high[0] && b.x1 > low[0] && b.y0 < high[1] && b.y1 > low[1] && b.z0 < high[2] && b.z1 > low[2]);
    for (let j = 0; j < h; j += 1) {
      for (let i = 0; i < w; i += 1) {
        const t = base + j * w + i, p = [0, 0, 0];
        p[axis] = plane + sign * 0.012; p[u] = face.u0 + ((i + 0.5) / w) * (face.u1 - face.u0); p[v] = face.v0 + ((j + 0.5) / h) * (face.v1 - face.v0);
        for (let c = 0; c < 3; c += 1) alb[t * 3 + c] = colour[c];
        // A texel buried in another box takes its light from its neighbours later.
        if (covering.some((b) => p[0] > b.x0 && p[0] < b.x1 && p[1] > b.y0 && p[1] < b.y1 && p[2] > b.z0 && p[2] < b.z1)) continue;
        valid[t] = 1;
        const cos = n[0] * sun[0] + n[1] * sun[1] + n[2] * sun[2];
        if (cos > 0 && !occluded(p, sun, 1e9)) for (let c = 0; c < 3; c += 1) direct[t * 3 + c] = sunE[c] * cos;
        lampLight(p, n, lamps, t * 3);
        const turn = random();
        for (let k = 0; k < rays; k += 1) {
          const a = ((k % side) + random()) / side, r2 = Math.min(0.999, (Math.floor(k / side) + random()) / Math.ceil(rays / side)), phi = (a + turn) * 6.283185, r = Math.sqrt(r2), d = [0, 0, 0];
          d[axis] = sign * Math.sqrt(1 - r2); d[u] = r * Math.cos(phi); d[v] = r * Math.sin(phi);
          const found = tree.trace(p[0], p[1], p[2], d[0], d[1], d[2]);
          if (found < 0) { sky(d[1], open, t * 3); continue; }
          const other = faceOf[found][tree.hit.face];
          if (!other) continue;
          const at = tree.hit.t, hu = p[other.u] + d[other.u] * at, hv = p[other.v] + d[other.v] * at;
          const x = Math.min(other.w - 1, Math.max(0, Math.floor(((hu - other.u0) / (other.u1 - other.u0)) * other.w))), y = Math.min(other.h - 1, Math.max(0, Math.floor(((hv - other.v0) / (other.v1 - other.v0)) * other.h)));
          hits[t * rays + k] = other.base + y * other.w + x;
        }
        for (let c = 0; c < 3; c += 1) open[t * 3 + c] /= rays;
      }
      await breathe((0.8 * (base + j * w)) / total);
    }
  }
  // Fill the buried ones, so bounces and the picture's edges take no black from them.
  const spread = (data) => {
    for (const face of lit) {
      const { w, h, base } = face;
      for (let round = 0; round < 3; round += 1) {
        const seen = valid.slice(base, base + w * h);
        for (let j = 0; j < h; j += 1) for (let i = 0; i < w; i += 1) {
          if (seen[j * w + i]) continue;
          const sum = [0, 0, 0]; let n = 0;
          for (const [x, y] of [[i - 1, j], [i + 1, j], [i, j - 1], [i, j + 1]]) if (x >= 0 && y >= 0 && x < w && y < h && seen[y * w + x]) { for (let c = 0; c < 3; c += 1) sum[c] += data[(base + y * w + x) * 3 + c]; n += 1; }
          if (n) for (let c = 0; c < 3; c += 1) data[(base + j * w + i) * 3 + c] = sum[c] / n;
        }
      }
    }
  };
  // Light goes round four times: what a texel receives is what the ones it sees give off.
  const bounce = async (first, source) => {
    let now = Float32Array.from(first);
    for (let round = 0; round < 4; round += 1) {
      const out = new Float32Array(total * 3), leave = new Float32Array(total * 3);
      for (let i = 0; i < total * 3; i += 1) leave[i] = alb[i] * ((source ? source[i] : 0) + now[i]);
      spread(leave);
      for (let t = 0; t < total; t += 1) {
        if (!valid[t]) continue;
        let r = 0, g = 0, b = 0;
        for (let k = 0; k < rays; k += 1) { const h = hits[t * rays + k]; if (h >= 0) { r += leave[h * 3]; g += leave[h * 3 + 1]; b += leave[h * 3 + 2]; } }
        out[t * 3] = first[t * 3] + r / rays; out[t * 3 + 1] = first[t * 3 + 1] + g / rays; out[t * 3 + 2] = first[t * 3 + 2] + b / rays;
        if ((t & 4095) === 0) await breathe(0.8 + round * 0.01);
      }
      now = out;
    }
    return now;
  };
  // Sky gives pi times its mean brightness on a surface that sees all of it.
  for (let i = 0; i < open.length; i += 1) open[i] *= Math.PI;
  const indirect = await bounce(open, direct);
  const lampAll = await bounce(new Float32Array(total * 3), lamps);
  const smooth = (data) => {
    for (const face of lit) {
      const { w, h, base } = face, from = data.slice(base * 3, (base + w * h) * 3);
      for (let j = 0; j < h; j += 1) for (let i = 0; i < w; i += 1) {
        let r = 0, g = 0, b = 0, n = 0;
        for (let y = -1; y <= 1; y += 1) for (let x = -1; x <= 1; x += 1) {
          const a = i + x, c = j + y; if (a < 0 || c < 0 || a >= w || c >= h || !valid[base + c * w + a]) continue;
          const weight = (x ? 1 : 2) * (y ? 1 : 2), o = (c * w + a) * 3;
          r += from[o] * weight; g += from[o + 1] * weight; b += from[o + 2] * weight; n += weight;
        }
        if (n) { data[(base + j * w + i) * 3] = r / n; data[(base + j * w + i) * 3 + 1] = g / n; data[(base + j * w + i) * 3 + 2] = b / n; }
      }
    }
  };
  for (const data of [indirect, lampAll]) { smooth(data); smooth(data); }
  for (let i = 0; i < total * 3; i += 1) { indirect[i] *= look.boost; lampAll[i] = lampAll[i] * look.boost + lamps[i]; }
  spread(indirect); spread(lampAll);

  // Probes: what light arrives from six sides at points all through the air.
  const { bounds } = plan;
  const size = [bounds.x1 - bounds.x0, bounds.y1 - bounds.y0, bounds.z1 - bounds.z0];
  const dim = size.map((v) => Math.max(2, Math.ceil(v / spacing) + 1)), cell = size.map((v, i) => v / (dim[i] - 1));
  const count = dim[0] * dim[1] * dim[2];
  const probes = new Float32Array(count * 36), good = new Uint8Array(count);
  const leaveA = new Float32Array(total * 3), leaveB = new Float32Array(total * 3);
  for (let i = 0; i < total * 3; i += 1) { leaveA[i] = (alb[i] * (direct[i] + indirect[i] / look.boost)) / Math.PI; leaveB[i] = (alb[i] * lampAll[i]) / Math.PI; }
  const dirs = [];
  for (let k = 0; k < probeRays; k += 1) { const y = 1 - (2 * (k + 0.5)) / probeRays, r = Math.sqrt(1 - y * y), a = k * 2.399963; dirs.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
  const radiance = new Float32Array(6);
  for (let z = 0; z < dim[2]; z += 1) {
    for (let y = 0; y < dim[1]; y += 1) for (let x = 0; x < dim[0]; x += 1) {
      const p = [bounds.x0 + x * cell[0], bounds.y0 + y * cell[1], bounds.z0 + z * cell[2]].map((v, i) => Math.min([bounds.x1, bounds.y1, bounds.z1][i] - 0.12, Math.max([bounds.x0, bounds.y0, bounds.z0][i] + 0.12, v)));
      const id = (z * dim[1] + y) * dim[0] + x;
      if (boxes.some((b) => b.lit && p[0] > b.x0 && p[0] < b.x1 && p[1] > b.y0 && p[1] < b.y1 && p[2] > b.z0 && p[2] < b.z1)) continue;
      good[id] = 1;
      const lampHere = new Float32Array(18);
      for (let f = 0; f < 6; f += 1) { const n = [0, 0, 0]; n[f >> 1] = f & 1 ? -1 : 1; lampLight(p, n, lampHere, f * 3); }
      for (const d of dirs) {
        radiance.fill(0);
        const found = tree.trace(p[0], p[1], p[2], d[0], d[1], d[2]);
        if (found < 0) sky(d[1], radiance, 0);
        else {
          const other = faceOf[found][tree.hit.face];
          if (other) {
            const at = tree.hit.t, hu = p[other.u] + d[other.u] * at, hv = p[other.v] + d[other.v] * at;
            const i = Math.min(other.w - 1, Math.max(0, Math.floor(((hu - other.u0) / (other.u1 - other.u0)) * other.w))), j = Math.min(other.h - 1, Math.max(0, Math.floor(((hv - other.v0) / (other.v1 - other.v0)) * other.h)));
            const t = (other.base + j * other.w + i) * 3;
            for (let c = 0; c < 3; c += 1) { radiance[c] = leaveA[t + c]; radiance[c + 3] = leaveB[t + c]; }
          }
        }
        for (let f = 0; f < 6; f += 1) {
          const cos = d[f >> 1] * (f & 1 ? -1 : 1);
          if (cos <= 0) continue;
          const w = (4 * Math.PI * cos) / probeRays, o = id * 36 + f * 6;
          for (let c = 0; c < 6; c += 1) probes[o + c] += radiance[c] * w;
        }
      }
      for (let f = 0; f < 6; f += 1) for (let c = 0; c < 3; c += 1) { probes[id * 36 + f * 6 + c] *= look.boost * 1.15; probes[id * 36 + f * 6 + 3 + c] = probes[id * 36 + f * 6 + 3 + c] * look.boost + lampHere[f * 3 + c]; }
    }
    await breathe(0.84 + (0.16 * z) / dim[2]);
  }
  for (let round = 0; round < 3; round += 1) {
    const seen = good.slice();
    for (let id = 0; id < count; id += 1) {
      if (seen[id]) continue;
      const x = id % dim[0], y = Math.floor(id / dim[0]) % dim[1], z = Math.floor(id / (dim[0] * dim[1]));
      const near = [x > 0 && id - 1, x < dim[0] - 1 && id + 1, y > 0 && id - dim[0], y < dim[1] - 1 && id + dim[0], z > 0 && id - dim[0] * dim[1], z < dim[2] - 1 && id + dim[0] * dim[1]].filter((o) => o !== false && seen[o]);
      if (!near.length) continue;
      for (let k = 0; k < 36; k += 1) probes[id * 36 + k] = near.reduce((a, o) => a + probes[o * 36 + k], 0) / near.length;
      good[id] = 1;
    }
  }
  return { indirect, lamps: lampAll, probes: { data: probes, dim, cell, min: [bounds.x0, bounds.y0, bounds.z0] }, tree, sun };
}

/* ---- Drawing. ---- */

/* Four layers of soft noise in one picture that repeats without a seam. */
function itrNoise(THREE, size = 256) {
  const data = new Uint8Array(size * size * 4), rand = itrRandom(11);
  const grid = Array.from({ length: 4 }, () => Float32Array.from({ length: 64 * 64 }, () => rand()));
  const value = (g, x, y, cells) => { const fx = (x / size) * cells, fy = (y / size) * cells, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy, at = (i, j) => g[((j % cells) * 64) + (i % cells)], sm = (t) => t * t * (3 - 2 * t); const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * sm(u), b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * sm(u); return a + (b - a) * sm(v); };
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) for (let c = 0; c < 4; c += 1) data[(y * size + x) * 4 + c] = 255 * (value(grid[c], x, y, 8) * 0.5 + value(grid[c], x, y, 16) * 0.27 + value(grid[(c + 1) % 4], x, y, 32) * 0.15 + value(grid[(c + 2) % 4], x, y, 64) * 0.08);
  const t = new THREE.DataTexture(data, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

const ITR_PROBE_GLSL = `
uniform highp sampler3D itrProbe; uniform vec3 itrMin, itrCell, itrDim; uniform float itrLamp;
vec3 itrSide(vec3 g, float side, float half_){ return texture(itrProbe, vec3((side * itrDim.x + g.x) / (itrDim.x * 6.), g.y / itrDim.y, (half_ * itrDim.z + g.z) / (itrDim.z * 2.))).rgb; }
vec3 itrAmbient(vec3 p, vec3 n){
  vec3 g = clamp((p + n * .35 - itrMin) / itrCell, vec3(0.), itrDim - 1.) + .5, n2 = n * n;
  float sx = n.x > 0. ? 0. : 1., sy = n.y > 0. ? 2. : 3., sz = n.z > 0. ? 4. : 5.;
  vec3 a = itrSide(g, sx, 0.) * n2.x + itrSide(g, sy, 0.) * n2.y + itrSide(g, sz, 0.) * n2.z;
  vec3 b = itrSide(g, sx, 1.) * n2.x + itrSide(g, sy, 1.) * n2.y + itrSide(g, sz, 1.) * n2.z;
  return a + b * itrLamp;
}`;

const ITR_HEAD = `
varying vec3 vItrP; varying vec3 vItrN; varying vec2 vItrM;
uniform sampler2D itrNoiseMap, itrMirror, itrLampMap; uniform mat4 itrMirrorMatrix;
uniform float itrPlane, itrMirrorOn, itrWear, itrMoss, itrWet, itrShine, itrTileSize, itrMissing, itrFloorY;
uniform vec3 itrBand;
float itrGloss = 0.; float itrDull = -1.; float itrFlat = 0.; vec2 itrLean = vec2(0.);
vec4 itrNz(vec2 at){ return texture2D(itrNoiseMap, at); }
float itrHash(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
// Two copies of the scan, each pushed somewhere else by slow noise: the repeat cannot be seen.
vec4 itrTex(sampler2D s, vec2 uv){
#ifdef ITR_REGULAR
  return texture2D(s, uv);
#else
  float k = itrNz(uv * .047).r * 8., f = fract(k); vec2 a = sin(vec2(3., 7.) * floor(k)), b = sin(vec2(3., 7.) * (floor(k) + 1.));
  vec2 dx = dFdx(uv), dy = dFdy(uv); vec4 ca = textureGrad(s, uv + a, dx, dy), cb = textureGrad(s, uv + b, dx, dy);
  return mix(ca, cb, smoothstep(.2, .8, f - .1 * dot(ca.rgb - cb.rgb, vec3(1.))));
#endif
}`;

const ITR_WEAR = `
{
  vec3 n = normalize(vItrN); float along = abs(n.x) > .5 ? vItrP.z : vItrP.x;
  float big = itrNz(vItrP.xz * .019 + vItrP.y * .031).g, mid = itrNz(vec2(vItrP.x + vItrP.z, vItrP.y * 1.3 - vItrP.z) * .083).b, fine = itrNz(vec2(vItrP.x - vItrP.z, vItrP.y + vItrP.z) * .71).a;
  diffuseColor.rgb *= mix(1., mix(.66, 1.28, big) * mix(.82, 1.16, mid), .35 + .65 * itrWear);
#ifdef ITR_TILE
  {
    vec2 q = vItrM / itrTileSize, id = floor(q), f = fract(q); vec2 wide = fwidth(q);
    float h = itrHash(id), h2 = itrHash(id + 17.3);
    vec2 edge = min(f, 1. - f) * itrTileSize; float grout = 1. - smoothstep(.0035, .0035 + max(wide.x, wide.y) * itrTileSize, min(edge.x, edge.y));
    float far_ = clamp(max(wide.x, wide.y) * 2., 0., 1.); grout *= 1. - far_ * .65;
    float gone = step(1.0 - itrMissing, itrNz(id * itrTileSize * .061).r * 1.12 + h * .17 - .04) * step(.001, itrMissing);
    diffuseColor.rgb *= mix(.82, 1.12, h) * mix(1., 1.12, h2 * itrWear);
    if (abs(n.y) < .5 && itrMissing > 0.) diffuseColor.rgb = mix(diffuseColor.rgb, itrBand * mix(.8, 1.15, h), step(abs(vItrP.y - itrFloorY - 1.05), .11) + step(abs(vItrP.y + .3), .12));
    itrLean = (vec2(h, h2) - .5) * .05;
    if (gone > .5) { diffuseColor.rgb = vec3(.27, .245, .2) * (.6 + fine * .8) * (.7 + .5 * mid); itrDull = .95; itrLean = (vec2(itrNz(vItrM * 1.7).r, itrNz(vItrM * 1.7).g) - .5) * .5; }
    else itrDull = mix(itrDull < 0. ? roughness : itrDull, .5, smoothstep(.5, .75, mid) * itrWear);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.09, .08, .065) * (.6 + fine), grout); if (grout > .4) itrDull = .93;
  }
#endif
  float flat_ = 1. - abs(n.y);
  if (flat_ > .5) {
    float streak = smoothstep(.56, .8, itrNz(vec2(along * .23, vItrP.y * .013)).r) * smoothstep(.3, .75, itrNz(vec2(along * .06, vItrP.y * .07)).g);
    diffuseColor.rgb *= mix(vec3(1.), vec3(.5, .4, .29), streak * itrWear);
    float foot = smoothstep(1.3, 0., vItrP.y - itrFloorY + (mid - .5) * 2.2) * itrWear;
    diffuseColor.rgb *= mix(vec3(1.), vec3(.48, .45, .36), foot);
  }
  float damp = smoothstep(.5, .72, itrNz(vItrP.xz * .09 + vItrP.y * .05).b + (mid - .5) * .6);
  float green = damp * smoothstep(.45, .68, itrNz(vec2(along, vItrP.y) * .31).r + smoothstep(1.6, 0., vItrP.y - itrFloorY) * .2) * itrMoss;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.045, .085, .018) * (.4 + 1.5 * fine), green * .88);
  if (green > .3) itrDull = .96;
  if (n.y > .7 && itrWet > 0.) {
    float p = itrNz(vItrP.xz * .042).r * .7 + itrNz(vItrP.xz * .163 + .37).g * .3 + (fine - .5) * .035;
    float level = .66 - .2 * itrWet;
    float pool = smoothstep(level, level + .018, p), ring = smoothstep(level - .09, level, p);
    diffuseColor.rgb *= mix(1., .55, ring) * mix(1., .7, pool);
    float base_ = itrDull < 0. ? roughness : itrDull;
    itrDull = mix(mix(base_, .2, ring), .015, pool); itrFlat = pool; itrGloss = max(pool, ring * .3);
    itrLean *= 1. - pool;
  }
}`;

const ITR_MIRROR = `
if (itrMirrorOn > .5 && vItrN.y > .7 && abs(vItrP.y - itrPlane) < .06 && (itrGloss > 0. || itrShine > 0.)) {
  vec4 q = itrMirrorMatrix * vec4(vItrP, 1.);
  vec2 wobble = (itrNz(vItrP.xz * .9).rg - .5) * (itrFlat > .5 ? .0025 : itrGloss > 0. ? .009 : .0015);
  float soft = clamp(roughnessFactor, 0., 1.);
  vec3 seen = textureLod(itrMirror, q.xy / q.w + wobble * (1. - itrFlat * .7), soft * 7.5).rgb;
  float facing = clamp(normalize(cameraPosition - vItrP).y, 0., 1.), fres = .035 + .965 * pow(1. - facing, 4.);
  float k = max(itrGloss * clamp(fres * 1.5 + .07 * itrFlat, 0., .95), itrShine * fres * (1. - soft) * .9);
  outgoingLight = mix(outgoingLight, seen, clamp(k, 0., .95));
}`;

/* Gives a standard material the room's light, and for the structure its wear, tiles and puddles. */
function itrPatch(THREE, material, shared, own = {}) {
  const { lightmapped = false, worn = false, tile = false, regular = false } = own;
  const uniforms = worn ? {
    itrWear: { value: own.wear ?? shared.look.wear }, itrMoss: { value: own.moss ?? shared.look.moss }, itrWet: { value: own.wet ?? 0 }, itrShine: { value: own.shine ?? 0 },
    itrTileSize: { value: own.tileSize || 1 }, itrMissing: { value: own.missing || 0 }, itrFloorY: { value: 0 }, itrBand: { value: new THREE.Color(own.band || '#1f4a52') },
  } : {};
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vItrP; varying vec3 vItrN; varying vec2 vItrM;')
      .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
      vec4 itrW = vec4(transformed, 1.); vec3 itrON = objectNormal;
      #ifdef USE_INSTANCING
      itrW = instanceMatrix * itrW; itrON = mat3(instanceMatrix) * itrON;
      #endif
      itrW = modelMatrix * itrW; vItrP = itrW.xyz; vItrN = normalize(mat3(modelMatrix) * itrON); vItrM = uv;`);
    let f = shader.fragmentShader;
    const chunk = (name) => THREE.ShaderChunk[name];
    let light = chunk('lights_fragment_maps').replace('iblIrradiance += getIBLIrradiance( geometryNormal );', '');
    light = lightmapped
      ? light.replace('irradiance += lightMapIrradiance;', 'irradiance += lightMapIrradiance + texture2D(itrLampMap, vLightMapUv).rgb * itrLamp;')
      : `${light}\nirradiance += itrAmbient(vItrP, inverseTransformDirection(geometryNormal, viewMatrix));`;
    f = f.replace('#include <lights_fragment_maps>', light);
    if (worn) {
      f = f.replace('#include <map_fragment>', `#ifdef USE_MAP\n diffuseColor *= itrTex(map, vMapUv);\n#endif\n${ITR_WEAR}`)
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor = roughness;\n#ifdef USE_ROUGHNESSMAP\n roughnessFactor *= itrTex(roughnessMap, vRoughnessMapUv).g;\n#endif\nif (itrDull >= 0.) roughnessFactor = itrDull;`)
        .replace('#include <normal_fragment_maps>', `${chunk('normal_fragment_maps').replace('texture2D( normalMap, vNormalMapUv )', 'itrTex( normalMap, vNormalMapUv )')}
        {
          vec3 wn = inverseTransformDirection(normal, viewMatrix);
          vec3 t1 = abs(vItrN.x) > .5 ? vec3(0., 0., 1.) : vec3(1., 0., 0.), t2 = abs(vItrN.y) > .5 ? vec3(0., 0., 1.) : vec3(0., 1., 0.);
          wn = normalize(mix(wn, normalize(vItrN), itrFlat) + t1 * itrLean.x + t2 * itrLean.y);
          normal = normalize((viewMatrix * vec4(wn, 0.)).xyz);
        }`)
        .replace('#include <opaque_fragment>', `${ITR_MIRROR}\n#include <opaque_fragment>`);
    }
    f = f.replace('#include <common>', `#include <common>\n${worn ? '' : 'varying vec3 vItrP; varying vec3 vItrN; varying vec2 vItrM; uniform sampler2D itrLampMap;'}${worn ? ITR_HEAD : ''}\n${lightmapped ? 'uniform float itrLamp;' : ITR_PROBE_GLSL}`);
    shader.fragmentShader = f;
  };
  material.defines = { ...material.defines };
  if (tile) material.defines.ITR_TILE = '';
  if (regular) material.defines.ITR_REGULAR = '';
  material.customProgramCacheKey = () => `itr-${+lightmapped}${+worn}${+tile}${+regular}`;
  material.userData.itr = true;
  return material;
}

/* A box with rounded edges, and other shapes the props are made of. */
function itrShape(THREE, part) {
  const [a, b, c] = part.size;
  if (part.shape === 'bevel') {
    const r = Math.min(part.soft ?? 0.015, a / 2.2, b / 2.2, c / 2.2), seg = part.soft ? 4 : 1;
    const g = new THREE.BoxGeometry(a, b, c, seg * 2 + 1, seg * 2 + 1, seg * 2 + 1), p = g.attributes.position, nm = g.attributes.normal, v = new THREE.Vector3(), core = new THREE.Vector3();
    const half = [a / 2, b / 2, c / 2], cuts = seg * 2 + 1;
    for (let i = 0; i < p.count; i += 1) {
      v.fromBufferAttribute(p, i);
      for (let k = 0; k < 3; k += 1) {
        const h = half[k], step = Math.round(((v.getComponent(k) + h) / (2 * h)) * cuts);
        // The cuts crowd into the rounded edge, leaving one flat span in the middle.
        const x = step <= seg ? -h + (step / seg) * r : h - ((cuts - step) / seg) * r;
        v.setComponent(k, x); core.setComponent(k, Math.max(-h + r, Math.min(h - r, x)));
      }
      const out = v.sub(core).normalize(); nm.setXYZ(i, out.x, out.y, out.z); out.multiplyScalar(r).add(core); p.setXYZ(i, out.x, out.y, out.z);
    }
    return g;
  }
  if (part.shape === 'box') return new THREE.BoxGeometry(a, b, c);
  if (part.shape === 'cyl') {
    const g = new THREE.CylinderGeometry(part.top ?? a, a, b, part.seg || (a > 0.3 ? 28 : a > 0.06 ? 14 : 8), part.flute ? 1 : 1, !!part.open);
    if (part.flute) { const p = g.attributes.position; for (let i = 0; i < p.count; i += 1) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z); if (r > 0.01) { const k = 1 - 0.05 * (Math.round((Math.atan2(z, x) / 6.2832) * 20) & 1); p.setXYZ(i, x * k, p.getY(i), z * k); } } g.computeVertexNormals(); }
    return g;
  }
  if (part.shape === 'arc') return new THREE.TorusGeometry(a, b, 8, 12, Math.PI);
  if (part.shape === 'lathe') return new THREE.LatheGeometry([[0, 0], [0.55, 0], [1, 1], [0.9, 1], [0.5, 0.15], [0, 0.15]].map(([x, y]) => new THREE.Vector2(x * a, y * b)), 24);
  if (part.shape === 'rock') {
    const g = new THREE.IcosahedronGeometry(1, part.smooth ? 2 : 1), p = g.attributes.position;
    for (let i = 0; i < p.count; i += 1) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = part.smooth ? 1 : 0.62 + 0.75 * Math.abs(Math.sin((x * 12.9 + y * 78.2 + z * 37.7 + (part.seed || 1)) * 4.1) % 1);
      p.setXYZ(i, x * k * a, y * k * b, z * k * c);
    }
    g.computeVertexNormals(); return g;
  }
  return new THREE.BoxGeometry(a, b, c);
}

/* Gathers triangles by material, with texture places measured in metres, so a whole room is a handful of draws. */
function itrPile(THREE) {
  const piles = new Map();
  const pile = (key) => { if (!piles.has(key)) piles.set(key, { position: [], normal: [], uv: [], uv1: [] }); return piles.get(key); };
  const p = new THREE.Vector3(), n = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), m = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
  return {
    face(key, face, atlas) {
      const to = pile(key), { axis, sign, u, v, plane, u0, u1, v0, v1 } = face;
      // Winding that faces the way the face does.
      const flip = axis === 2 ? sign < 0 : sign > 0;
      const corners = flip ? [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]] : [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]];
      for (const [a, b] of corners) {
        const at = [0, 0, 0]; at[axis] = plane; at[u] = a ? u1 : u0; at[v] = b ? v1 : v0;
        to.position.push(...at); to.normal.push(axis === 0 ? sign : 0, axis === 1 ? sign : 0, axis === 2 ? sign : 0);
        to.uv.push(axis === 0 ? -sign * at[2] : axis === 1 ? at[0] : sign * at[0], axis === 1 ? -sign * at[2] : at[1]);
        if (face.w) to.uv1.push((face.x + a * face.w) / atlas.width, (face.y + b * face.h) / atlas.height);
      }
    },
    shape(key, geometry, pos, rot) {
      const to = pile(key), g = geometry.index ? geometry.toNonIndexed() : geometry;
      if (!g.attributes.normal) g.computeVertexNormals();
      m.compose(p.set(...pos), q.setFromEuler(e.set(...rot, 'YXZ')), one);
      g.applyMatrix4(m);
      const gp = g.attributes.position, gn = g.attributes.normal;
      for (let i = 0; i < gp.count; i += 3) {
        let ax = 0, ay = 0, az = 0;
        for (let k = 0; k < 3; k += 1) { n.fromBufferAttribute(gn, i + k); ax += n.x; ay += n.y; az += n.z; }
        const axis = Math.abs(ax) > Math.abs(ay) && Math.abs(ax) > Math.abs(az) ? 0 : Math.abs(ay) > Math.abs(az) ? 1 : 2;
        for (let k = 0; k < 3; k += 1) {
          p.fromBufferAttribute(gp, i + k); n.fromBufferAttribute(gn, i + k);
          to.position.push(p.x, p.y, p.z); to.normal.push(n.x, n.y, n.z);
          to.uv.push(axis === 0 ? p.z : p.x, axis === 1 ? p.z : p.y);
        }
      }
      if (g !== geometry) g.dispose();
      geometry.dispose();
    },
    meshes(materialFor) {
      return [...piles].map(([key, d]) => {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(d.position, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(d.normal, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(d.uv, 2));
        if (d.uv1.length) g.setAttribute('uv1', new THREE.Float32BufferAttribute(d.uv1, 2));
        const mesh = new THREE.Mesh(g, materialFor(key, d.uv1.length > 0));
        mesh.castShadow = mesh.receiveShadow = true;
        return mesh;
      });
    },
  };
}

/* Pictures drawn once for leaves, grass, dust on glass, flames and screens. */
function itrPicture(THREE, width, height, paint) {
  const c = globalThis.document.createElement('canvas'); c.width = width; c.height = height;
  paint(c.getContext('2d'), width, height);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function itrLeaves(g, w, h, rand) {
  g.clearRect(0, 0, w, h);
  g.strokeStyle = '#3b3a1c'; g.lineWidth = 3; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, h * 0.8); g.stroke();
  for (let i = 0; i < 11; i += 1) {
    const y = 18 + i * (h * 0.075), side = i % 2 ? 1 : -1, len = w * rand(0.22, 0.34), a = side * rand(0.3, 1.1) + (side < 0 ? Math.PI : 0);
    g.save(); g.translate(w / 2 + side * rand(2, 16), y); g.rotate(a);
    g.fillStyle = `hsl(${rand(68, 108)},${rand(38, 62)}%,${rand(19, 36)}%)`;
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(len * 0.3, -len * 0.42, len * 0.8, -len * 0.3, len, 0); g.bezierCurveTo(len * 0.8, len * 0.3, len * 0.3, len * 0.42, 0, 0); g.fill();
    g.strokeStyle = 'rgba(190,205,110,0.4)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(0, 0); g.lineTo(len * 0.85, 0); g.stroke(); g.restore();
  }
}
function itrGrass(g, w, h, rand) {
  g.clearRect(0, 0, w, h);
  for (let i = 0; i < 60; i += 1) {
    const x = w / 2 + rand(-w * 0.22, w * 0.22), tip = x + rand(-w * 0.28, w * 0.28), top = rand(h * 0.04, h * 0.6);
    g.fillStyle = `hsl(${rand(55, 100)},${rand(30, 55)}%,${rand(18, 40)}%)`;
    g.beginPath(); g.moveTo(x - 3.2, h); g.quadraticCurveTo(x, (h + top) / 2, tip, top); g.quadraticCurveTo(x + 4, (h + top) / 2, x + 3.2, h); g.fill();
  }
}

const ITR_QUAD = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }';

/* The finished picture: shafts of sun through the dusty air, glare round bright things, and a filmic grade. */
function itrPost(THREE, renderer, { look, bounds, sun, sunDepth, sunMatrix, noise, quality }) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const screen = new THREE.Mesh(geometry), stage = new THREE.Scene(), eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  screen.frustumCulled = false; stage.add(screen);
  const pass = (fragment, uniforms, more = {}) => new THREE.ShaderMaterial({ vertexShader: ITR_QUAD, fragmentShader: fragment, uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, v]) => [k, { value: v }])), depthTest: false, depthWrite: false, ...more });
  const sunColour = new THREE.Vector3(...look.sunColour).multiplyScalar(look.sunPower);
  const air = pass(`uniform sampler2D depthMap, sunDepth, noise; uniform mat4 unproject, world, sunMatrix; uniform vec3 boxMin, boxMax, sunDir, sunColour; uniform float density, time; varying vec2 vUv;
void main(){
  float d = texture2D(depthMap, vUv).x;
  vec4 v = unproject * vec4(vUv * 2. - 1., d * 2. - 1., 1.); v /= v.w;
  vec3 from = world[3].xyz, to = (world * v).xyz, ray = to - from; float len = length(ray); ray /= len;
  vec3 inv = 1. / ray, a = (boxMin - from) * inv, b = (boxMax - from) * inv, lo = min(a, b), hi = max(a, b);
  float t0 = max(max(max(lo.x, lo.y), lo.z), 0.), t1 = min(min(min(hi.x, hi.y), hi.z), len);
  if (t1 <= t0) { gl_FragColor = vec4(0.); return; }
  float step_ = (t1 - t0) / float(STEPS), t = t0 + step_ * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
  float sum = 0.;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = from + ray * t; vec4 s = sunMatrix * vec4(p, 1.); vec3 q = s.xyz * .5 + .5;
    float lit = step(q.z - .0015, texture2D(sunDepth, q.xy).x);
    float thick = .45 + 1.3 * texture2D(noise, p.xz * .045 + vec2(p.y * .06 - time * .006, time * .004)).r;
    sum += lit * thick * step_; t += step_;
  }
  float c = dot(ray, sunDir), g = .55, phase = (1. - g * g) / pow(1. + g * g - 2. * g * c, 1.5) * .45 + .35;
  gl_FragColor = vec4(sunColour * (1. - exp(-sum * density * .22)) / .22 * phase, 1.);
}`, { depthMap: null, sunDepth, noise, unproject: new THREE.Matrix4(), world: new THREE.Matrix4(), sunMatrix, boxMin: new THREE.Vector3(bounds.x0, bounds.y0, bounds.z0), boxMax: new THREE.Vector3(bounds.x1 + 0.3, bounds.y1, bounds.z1), sunDir: new THREE.Vector3(...sun), sunColour, density: look.dust, time: 0 }, { defines: { STEPS: quality > 1 ? 48 : quality ? 26 : 16 } });
  const soft = pass(`uniform sampler2D from; uniform vec2 along; varying vec2 vUv;
void main(){ vec3 c = texture2D(from, vUv).rgb * .2; for (int i = 1; i <= 4; i++) { float w = .2 - float(i) * .04; c += (texture2D(from, vUv + along * (float(i) * 1.5 - .5)).rgb + texture2D(from, vUv - along * (float(i) * 1.5 - .5)).rgb) * w; } gl_FragColor = vec4(c, 1.); }`, { from: null, along: new THREE.Vector2() });
  const shrink = pass(`uniform sampler2D from; uniform vec2 texel; uniform float floor_; varying vec2 vUv;
void main(){ vec3 c = vec3(0.); for (int i = 0; i < 4; i++) c += texture2D(from, vUv + texel * (vec2(float(i & 1), float(i >> 1)) * 2. - 1.)).rgb; c *= .25;
  float l = max(c.r, max(c.g, c.b)); if (floor_ > 0.) c *= max(l - floor_, 0.) / max(l, .0001); gl_FragColor = vec4(min(c, vec3(30.)), 1.); }`, { from: null, texel: new THREE.Vector2(), floor_: 0 });
  const grow = pass(`uniform sampler2D from; uniform vec2 texel; varying vec2 vUv;
void main(){ vec3 c = texture2D(from, vUv).rgb * 4.; for (int i = 0; i < 4; i++) c += texture2D(from, vUv + texel * (vec2(float(i & 1), float(i >> 1)) * 2. - 1.)).rgb; gl_FragColor = vec4(c / 8., 1.); }`, { from: null, texel: new THREE.Vector2() }, { blending: THREE.AdditiveBlending, transparent: true });
  const film = pass(`uniform sampler2D colour, air, glow; uniform vec2 texel; uniform float exposure, warmth, time; varying vec2 vUv;
vec3 film(vec3 v){ const mat3 a = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777), b = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602);
  v = a * (v / .6); v = (v * (v + .0245786) - .000090537) / (v * (.983729 * v + .4329510) + .238081); return clamp(b * v, 0., 1.); }
void main(){
  vec3 c = texture2D(colour, vUv).rgb;
  vec3 near = texture2D(colour, vUv + vec2(texel.x, 0.)).rgb + texture2D(colour, vUv - vec2(texel.x, 0.)).rgb + texture2D(colour, vUv + vec2(0., texel.y)).rgb + texture2D(colour, vUv - vec2(0., texel.y)).rgb;
  float here = dot(c, vec3(.3, .6, .1)), round_ = dot(near, vec3(.075, .15, .025)); c *= clamp(1. + (here - round_) / (here + round_ + .05) * .4, .85, 1.22);
  c += texture2D(air, vUv).rgb + texture2D(glow, vUv).rgb * .09;
  c = film(c * exposure);
  float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, 1.05);
  c += mix(vec3(-.006, .002, .016), vec3(.022, .006, -.018), smoothstep(.04, .65, l)) * warmth;
  c = pow(max(c, 0.), vec3(1. / 2.2)); c = mix(c, c * c * (3. - 2. * c), .18);
  vec2 off = vUv - .5; c *= 1. - .3 * smoothstep(.18, .85, dot(off, off) * 2.);
  c += (fract(sin(dot(gl_FragCoord.xy + fract(time) * 61.7, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .02;
  gl_FragColor = vec4(c, 1.);
}`, { colour: null, air: null, glow: null, texel: new THREE.Vector2(), exposure: look.exposure, warmth: look.warmth, time: 0 });

  let main = null, haze = null, hazeB = null, glow = [], clock = 0;
  const size = new THREE.Vector2();
  const release = () => { if (!main) return; main.depthTexture.dispose(); for (const t of [main, haze, hazeB, ...glow]) t.dispose(); main = null; };
  const draw = (material, target) => { screen.material = material; renderer.setRenderTarget(target); renderer.render(stage, eye); };
  return {
    render(scene, camera, dt, scale) {
      renderer.getDrawingBufferSize(size);
      const w = Math.max(2, Math.round(size.x * scale)), h = Math.max(2, Math.round(size.y * scale));
      if (!main || main.width !== w || main.height !== h) {
        release();
        const target = (a, b, more = {}) => new THREE.WebGLRenderTarget(Math.max(1, a | 0), Math.max(1, b | 0), { type: THREE.HalfFloatType, depthBuffer: false, ...more });
        main = target(w, h, { depthBuffer: true, samples: quality ? 4 : 0, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
        haze = target(w / 2, h / 2); hazeB = target(w / 2, h / 2);
        glow = [1, 2, 3, 4, 5].map((i) => target(w / 2 ** i, h / 2 ** i));
      }
      clock += dt;
      const autoClear = renderer.autoClear, before = renderer.getRenderTarget();
      renderer.autoClear = true;
      renderer.setRenderTarget(main); renderer.render(scene, camera);
      const a = air.uniforms;
      a.depthMap.value = main.depthTexture; a.unproject.value.copy(camera.projectionMatrixInverse); a.world.value.copy(camera.matrixWorld); a.time.value = clock;
      draw(air, haze);
      soft.uniforms.from.value = haze.texture; soft.uniforms.along.value.set(1 / haze.width, 0); draw(soft, hazeB);
      soft.uniforms.from.value = hazeB.texture; soft.uniforms.along.value.set(0, 1 / haze.height); draw(soft, haze);
      let from = main;
      glow.forEach((to, i) => { shrink.uniforms.from.value = from.texture; shrink.uniforms.texel.value.set(0.5 / to.width, 0.5 / to.height); shrink.uniforms.floor_.value = i ? 0 : 1.6; draw(shrink, to); from = to; });
      renderer.autoClear = false;
      for (let i = glow.length - 1; i > 0; i -= 1) { grow.uniforms.from.value = glow[i].texture; grow.uniforms.texel.value.set(1 / glow[i].width, 1 / glow[i].height); draw(grow, glow[i - 1]); }
      renderer.autoClear = true;
      const f = film.uniforms;
      f.colour.value = main.texture; f.air.value = haze.texture; f.glow.value = glow[0].texture; f.texel.value.set(1 / w, 1 / h); f.time.value = clock;
      draw(film, before);
      renderer.autoClear = autoClear;
    },
    dispose() { release(); geometry.dispose(); for (const m of [air, soft, shrink, grow, film]) m.dispose(); },
  };
}

/* What a floor at one height reflects: the room drawn again from underneath. */
function itrReflector(THREE, renderer, height) {
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const under = new THREE.PerspectiveCamera(), matrix = new THREE.Matrix4(), size = new THREE.Vector2();
  const eye = new THREE.Vector3(), ahead = new THREE.Vector3(), plane = new THREE.Plane(), clip = new THREE.Vector4(), q = new THREE.Vector4();
  return {
    target, matrix, height,
    render(scene, camera, scale) {
      renderer.getDrawingBufferSize(size);
      const w = Math.max(4, Math.round(size.x * scale)), h = Math.max(4, Math.round(size.y * scale));
      if (target.width !== w || target.height !== h) target.setSize(w, h);
      eye.setFromMatrixPosition(camera.matrixWorld); if (eye.y <= height) return false;
      camera.getWorldDirection(ahead);
      under.position.set(eye.x, 2 * height - eye.y, eye.z);
      under.up.set(0, 1, 0).applyQuaternion(camera.quaternion); under.up.y *= -1;
      under.lookAt(eye.x + ahead.x, 2 * height - eye.y - ahead.y, eye.z + ahead.z);
      under.far = camera.far; under.projectionMatrix.copy(camera.projectionMatrix); under.updateMatrixWorld();
      matrix.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(under.projectionMatrix).multiply(under.matrixWorldInverse);
      // The near plane is tipped onto the floor, so nothing below it gets into the picture.
      plane.set(new THREE.Vector3(0, 1, 0), -height + 0.01).applyMatrix4(under.matrixWorldInverse);
      clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
      const p = under.projectionMatrix.elements;
      q.set((Math.sign(clip.x) + p[8]) / p[0], (Math.sign(clip.y) + p[9]) / p[5], -1, (1 + p[10]) / p[14]);
      clip.multiplyScalar(2 / clip.dot(q));
      p[2] = clip.x; p[6] = clip.y; p[10] = clip.z + 1; p[14] = clip.w;
      under.projectionMatrixInverse.copy(under.projectionMatrix).invert();
      const before = renderer.getRenderTarget();
      renderer.setRenderTarget(target); renderer.clear(); renderer.render(scene, under); renderer.setRenderTarget(before);
      return true;
    },
    dispose() { target.dispose(); },
  };
}

const ITR_STAND_INS = { barrel: [['cyl', 'rust', [0, 0.45, 0], [0.3, 0.9]], ['cyl', 'steel', [0, 0.28, 0], [0.315, 0.04]], ['cyl', 'steel', [0, 0.64, 0], [0.315, 0.04]]], plant: [], ring: [['arc', 'red', [0, 0, 0], [0.33, 0.07]], ['arc', 'white', [0, 0, 0], [0.33, 0.07], [0, 0, Math.PI]]], panel: [['bevel', 'steel', [0, 0.3, 0], [0.6, 0.75, 0.18]]], sofa: [['bevel', 'cloth', [0, 0.25, 0], [2.1, 0.34, 0.9]], ['bevel', 'cloth', [0, 0.6, -0.34], [2.1, 0.5, 0.24]], ['bevel', 'cloth', [-1, 0.46, 0], [0.22, 0.4, 0.9]], ['bevel', 'cloth', [1, 0.46, 0], [0.22, 0.4, 0.9]]], chair: [['bevel', 'wood', [0, 0.45, 0], [0.44, 0.05, 0.44]], ['bevel', 'wood', [0, 0.75, -0.2], [0.44, 0.55, 0.04]], ['bevel', 'wood', [-0.18, 0.22, -0.18], [0.04, 0.44, 0.04]], ['bevel', 'wood', [0.18, 0.22, -0.18], [0.04, 0.44, 0.04]], ['bevel', 'wood', [-0.18, 0.22, 0.18], [0.04, 0.44, 0.04]], ['bevel', 'wood', [0.18, 0.22, 0.18], [0.04, 0.44, 0.04]]], statue: [['cyl', 'marble', [0, 0.5, 0], [0.28, 1]], ['rock', 'marble', [0, 1.2, 0], [0.18, 0.22, 0.18]]], chest: [['bevel', 'darkwood', [0, 0.25, 0], [0.9, 0.5, 0.55]], ['bevel', 'gold', [0, 0.36, 0], [0.94, 0.07, 0.58]]] };

/**
 * A finished place to walk in, in one call:
 *   const room = await interior(THREE, { renderer, scene, camera, kind: 'pool' });   // or 'apartment', 'warehouse', 'temple', 'station'
 *   renderer.setAnimationLoop(() => { room.update(); room.render(); });              // room.render() replaces renderer.render
 * WASD or arrows walk, Shift runs, drag looks, E or a tap uses; touch has its own stick. It takes a few seconds to load.
 * Options: seed; GLTFLoader (from three/addons/loaders/GLTFLoader.js: photoscanned barrels, plants and furniture);
 * view 'third' with player (your Object3D, feet at its origin, facing +z); onUse(thing) when something is used;
 * onProgress(0..1); quality 0, 1 or 2; controls, hud, sound, scans: false to leave those out.
 */
async function interior(THREE, options = {}) {
  const { kind = 'pool', seed = 1, GLTFLoader, view = 'first', player = null, onUse, onProgress, quality = 1, controls = true, hud = true, sound = true, scans = true } = options;
  const doc = globalThis.document;
  const renderer = options.renderer || new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  if (!options.renderer) { renderer.setSize(globalThis.innerWidth, globalThis.innerHeight); renderer.setPixelRatio(Math.min(1.5, globalThis.devicePixelRatio || 1)); doc.body.style.margin = '0'; }
  if (!renderer.domElement.parentNode) doc.body.append(renderer.domElement);
  const scene = options.scene || new THREE.Scene();
  const camera = options.camera || new THREE.PerspectiveCamera(68, globalThis.innerWidth / globalThis.innerHeight, 0.08, 600);
  camera.fov = options.fov || 68; camera.near = 0.08; camera.updateProjectionMatrix();

  // What is shown while the light is worked out.
  const veil = doc.createElement('div');
  veil.style.cssText = 'position:fixed;inset:0;z-index:40;background:#0b0c0d;color:#cfc8b8;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;font:500 13px system-ui;letter-spacing:.22em;text-transform:uppercase';
  veil.innerHTML = 'Lighting the place<div style="width:220px;height:2px;background:#ffffff22"><i style="display:block;height:100%;width:0;background:#e8d7ac"></i></div>';
  if (hud) doc.body.append(veil);
  const progress = (v) => { onProgress?.(v); const bar = veil.querySelector('i'); if (bar) bar.style.width = `${Math.round(v * 100)}%`; };
  const channel = new globalThis.MessageChannel(), waiting = [];
  channel.port1.onmessage = () => waiting.shift()?.();
  const pause = () => new Promise((done) => { waiting.push(done); channel.port2.postMessage(0); });
  progress(0.02); await new Promise((done) => setTimeout(done, 30));

  const plan = itrPlan(kind, seed), { look, bounds } = plan, rand = itrRandom(seed + 3);
  const noise = itrNoise(THREE);

  // Scans first: they take longest and can fail; the place is whole without them.
  const textures = new Map(), loader = new THREE.TextureLoader();
  const soon = (promise, ms = 14000) => Promise.race([promise, new Promise((_, no) => setTimeout(() => no(new Error('slow')), ms))]);
  const fetchScan = (name, map) => {
    const key = `${name}_${map}`;
    if (!textures.has(key)) textures.set(key, soon(loader.loadAsync(`${ITR_HAVEN}/Textures/jpg/1k/${name}/${key}_1k.jpg`)).then((t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); if (map === 'diff') t.colorSpace = THREE.SRGBColorSpace; return t;
    }).catch(() => null));
    return textures.get(key);
  };
  const missing = [];
  const used = new Set([...plan.boxes.filter((b) => b.draw).flatMap((b) => [b.mat, ...Object.values(b.faces || {})]), ...plan.parts.map((p) => p.mat), ...plan.doors.map((d) => d.mat), 'rust', 'steel', 'wood', 'white', 'gold']);
  const scanned = new Map(), scales = new Map();
  const arriving = Promise.all([...used].filter((m) => ITR_SURF[m]?.scan).map(async (m) => {
    const s = ITR_SURF[m], maps = await Promise.all(['diff', 'nor_gl', 'rough'].map((k) => fetchScan(s.scan, k)));
    if (maps.some((t) => !t)) missing.push(s.scan);
    if (maps[0]) scales.set(m, itrLevel(maps[0].image, s.albedo));
    scanned.set(m, maps);
  }));
  progress(0.1);

  const charts = itrCharts(plan, [30000, 48000, 120000][quality] || 48000);
  const bake = await itrBake(plan, charts, { rays: [32, 48, 120][quality] || 48, probeRays: quality > 1 ? 192 : 96, spacing: quality ? 1 : 1.4, pause, progress: (v) => progress(0.1 + v * 0.86) });
  await arriving;
  progress(0.97);

  const half = THREE.DataUtils.toHalfFloat, white = half(1);
  const atlas = (data) => {
    const out = new Uint16Array(charts.width * charts.height * 4);
    for (const face of charts.lit) {
      // One texel more all round, copied from the edge, so smoothing never reaches a neighbour's patch.
      for (let j = -1; j <= face.h; j += 1) for (let i = -1; i <= face.w; i += 1) {
        const from = (face.base + Math.min(face.h - 1, Math.max(0, j)) * face.w + Math.min(face.w - 1, Math.max(0, i))) * 3, to = ((face.y + j) * charts.width + face.x + i) * 4;
        out[to] = half(Math.min(200, data[from])); out[to + 1] = half(Math.min(200, data[from + 1])); out[to + 2] = half(Math.min(200, data[from + 2])); out[to + 3] = white;
      }
    }
    const t = new THREE.DataTexture(out, charts.width, charts.height, THREE.RGBAFormat, THREE.HalfFloatType);
    t.magFilter = t.minFilter = THREE.LinearFilter; t.channel = 1; t.needsUpdate = true;
    return t;
  };
  const lightMap = atlas(bake.indirect), lampMap = atlas(bake.lamps);
  const { dim, cell, min, data } = bake.probes;
  const probeData = new Uint16Array(dim[0] * 6 * dim[1] * dim[2] * 2 * 4);
  for (let z = 0; z < dim[2]; z += 1) for (let y = 0; y < dim[1]; y += 1) for (let x = 0; x < dim[0]; x += 1) for (let f = 0; f < 6; f += 1) for (let l = 0; l < 2; l += 1) {
    const from = (((z * dim[1] + y) * dim[0] + x) * 6 + f) * 6 + l * 3, to = (((l * dim[2] + z) * dim[1] + y) * dim[0] * 6 + f * dim[0] + x) * 4;
    for (let c = 0; c < 3; c += 1) probeData[to + c] = half(Math.min(200, data[from + c]));
    probeData[to + 3] = white;
  }
  const probeMap = new THREE.Data3DTexture(probeData, dim[0] * 6, dim[1], dim[2] * 2);
  probeMap.format = THREE.RGBAFormat; probeMap.type = THREE.HalfFloatType; probeMap.magFilter = probeMap.minFilter = THREE.LinearFilter; probeMap.unpackAlignment = 1; probeMap.needsUpdate = true;

  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); blank.needsUpdate = true;
  const uniforms = {
    itrNoiseMap: { value: noise }, itrProbe: { value: probeMap }, itrLampMap: { value: lampMap }, itrLamp: { value: 1 },
    itrMin: { value: new THREE.Vector3(...min) }, itrCell: { value: new THREE.Vector3(...cell) }, itrDim: { value: new THREE.Vector3(...dim) },
    itrMirror: { value: blank }, itrMirrorMatrix: { value: new THREE.Matrix4() }, itrMirrorOn: { value: 0 }, itrPlane: { value: 0 },
  };
  const shared = { uniforms, look };

  const root = new THREE.Group(); root.name = 'interior'; scene.add(root);
  const made = new Map();
  const materialFor = (key, lightmapped) => {
    const id = `${key}|${+lightmapped}`;
    if (made.has(id)) return made.get(id);
    if (key === 'glass') { const m = new THREE.MeshStandardMaterial({ color: '#bfe3e0', roughness: 0.05, metalness: 0.4, transparent: true, opacity: 0.2, depthWrite: false }); made.set(id, m); return m; }
    const s = ITR_SURF[key] || ITR_SURF.concrete, maps = scanned.get(key);
    const m = new THREE.MeshStandardMaterial({ color: s.colour, roughness: s.rough ?? (maps?.[2] ? s.matt || 1 : 0.85), metalness: s.metal || 0 });
    if (maps) {
      const [map, normal, rough] = maps.map((t) => { if (!t) return null; const c = t.clone(); c.repeat.set(1 / s.metres, 1 / s.metres); return c; });
      m.map = map; m.normalMap = normal; m.roughnessMap = rough;
      // Without the picture, the colour alone stands for it.
      if (!map) m.color.setRGB(...s.albedo); else if (scales.has(key)) m.color.setRGB(...scales.get(key));
      if (s.bump !== undefined) m.normalScale.setScalar(s.bump);
    }
    if (lightmapped) m.lightMap = lightMap;
    if (key === 'rug' && rugPicture) { m.map = rugPicture.clone(); m.map.repeat.set(1 / 2.6, 1 / 2.6); m.map.offset.set(0.5, 0.5); m.color.set('#ffffff'); }
    m.shadowSide = THREE.DoubleSide;
    // Scans carry their own roughness; a plain surface keeps its own.
    if (s.tile && s.scan) m.roughnessMap = null;
    itrPatch(THREE, m, shared, { lightmapped, worn: true, tile: !!s.tile, tileSize: s.tile, missing: (s.missing || 0) * Math.min(1, look.wear * 1.2), regular: !!s.regular, wet: (s.wet || 0) * look.wet, shine: s.shine || 0, moss: ['chrome', 'white', 'black', 'gold', 'linen', 'cloth', 'rug'].includes(key) ? 0 : look.moss });
    made.set(id, m); return m;
  };

  // The structure and the props, merged by surface.
  const pile = itrPile(THREE);
  for (const face of charts.faces) pile.face(face.mat, face, charts);
  const dynamic = new THREE.Group(); root.add(dynamic);
  const glows = [], flames = [], holos = [];
  const ownMaterials = [], ownTextures = [];
  const glowMaterial = (colour, power) => { const key = `${colour}|${power}`; if (!made.has(key)) { const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(...colour).multiplyScalar(power) }); m.userData = { colour, power }; made.set(key, m); } return made.get(key); };
  // A woven rug and, for the framed places, paintings of a far country.
  const rugPicture = used.has('rug') ? itrPicture(THREE, 256, 256, (g) => {
    const r = itrRandom(seed + 41);
    g.fillStyle = '#6e2620'; g.fillRect(0, 0, 256, 256);
    for (const [inset, colour, wide] of [[6, '#c9a66a', 5], [16, '#24303f', 12], [30, '#c9a66a', 3]]) { g.strokeStyle = colour; g.lineWidth = wide; g.strokeRect(inset, inset, 256 - inset * 2, 256 - inset * 2); }
    for (let y = 52; y < 210; y += 26) for (let x = 52; x < 210; x += 26) { g.save(); g.translate(x, y); g.rotate(0.785); g.fillStyle = (x + y) % 52 ? '#b98d55' : '#2c3a49'; g.fillRect(-6, -6, 12, 12); g.fillStyle = '#7d2f27'; g.fillRect(-2.5, -2.5, 5, 5); g.restore(); }
    for (let i = 0; i < 2600; i += 1) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,225,190'},${r(0.04, 0.2)})`; g.fillRect(r(0, 256), r(0, 256), r(1, 3), 1); }
  }) : null;
  if (rugPicture) { rugPicture.wrapS = rugPicture.wrapT = THREE.RepeatWrapping; ownTextures.push(rugPicture); }
  const painting = (which) => itrPicture(THREE, 128, 128, (g) => {
    const r = itrRandom(which), hue = r(15, 215);
    const sky = g.createLinearGradient(0, 0, 0, 90); sky.addColorStop(0, `hsl(${hue + 20},28%,52%)`); sky.addColorStop(1, `hsl(${hue - 10},45%,78%)`); g.fillStyle = sky; g.fillRect(0, 0, 128, 128);
    g.fillStyle = 'rgba(255,240,205,0.85)'; g.beginPath(); g.arc(r(25, 100), r(28, 55), r(6, 12), 0, 7); g.fill();
    for (let k = 0; k < 4; k += 1) { g.fillStyle = `hsl(${hue - k * 22},${22 + k * 6}%,${54 - k * 12}%)`; g.beginPath(); g.moveTo(0, 128); for (let x = 0; x <= 128; x += 8) g.lineTo(x, 62 + k * 17 + Math.sin(x * r(0.02, 0.07) + k * 2) * r(4, 9)); g.lineTo(128, 128); g.fill(); }
    for (let i = 0; i < 700; i += 1) { g.fillStyle = `rgba(${r() < 0.5 ? '30,25,20' : '250,240,220'},${r(0.03, 0.14)})`; g.fillRect(r(0, 128), r(0, 128), r(1, 6), 1); }
  });
  const flamePicture = plan.parts.some((p) => p.shape === 'flame') ? itrPicture(THREE, 64, 128, (g) => { const r = g.createRadialGradient(32, 92, 2, 32, 80, 46); r.addColorStop(0, '#fff6d8'); r.addColorStop(0.3, '#ffb340'); r.addColorStop(0.7, '#d8480a88'); r.addColorStop(1, '#00000000'); g.fillStyle = r; g.beginPath(); g.moveTo(32, 2); g.bezierCurveTo(44, 46, 62, 72, 56, 98); g.bezierCurveTo(48, 130, 16, 130, 8, 98); g.bezierCurveTo(2, 72, 24, 50, 32, 2); g.fill(); }) : null;
  for (const part of plan.parts) {
    if (part.shape === 'glow') {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(...part.size), glowMaterial(part.colour, part.power)); mesh.position.set(...part.pos); dynamic.add(mesh);
      if (part.lamp || part.colour[0] === 1) glows.push(mesh);
    } else if (part.shape === 'flame') {
      const m = new THREE.MeshBasicMaterial({ map: flamePicture, color: new THREE.Color(3.2, 2.4, 1.6), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
      const holder = new THREE.Group(); holder.position.set(...part.pos);
      for (let k = 0; k < 3; k += 1) { const q = new THREE.Mesh(new THREE.PlaneGeometry(part.size[0] * 1.7, part.size[1]), m); q.rotation.y = k * 1.047; holder.add(q); }
      ownMaterials.push(m); flames.push(holder); dynamic.add(holder);
    } else if (part.shape === 'screen') {
      const r = itrRandom(part.seed), picture = itrPicture(THREE, 128, 104, (g, w, h) => {
        g.fillStyle = '#04141c'; g.fillRect(0, 0, w, h); g.strokeStyle = g.fillStyle = r() < 0.75 ? '#57d9ff' : '#ffb257';
        for (let y = 10; y < 46; y += 7) g.fillRect(8, y, r(14, 70), 2);
        g.beginPath(); for (let x = 6; x < w - 4; x += 5) g.lineTo(x, 70 + Math.sin(x * r(0.08, 0.2)) * r(3, 16)); g.stroke();
        g.strokeRect(84, 10, 36, 36); g.beginPath(); g.arc(102, 28, r(6, 14), 0, r(2, 6)); g.stroke(); g.globalAlpha = 0.25; for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1);
      });
      const m = new THREE.MeshBasicMaterial({ map: picture, color: new THREE.Color(1.7, 1.7, 1.7) }), mesh = new THREE.Mesh(new THREE.PlaneGeometry(...part.size), m);
      mesh.position.set(...part.pos); mesh.rotation.y = part.rot[1]; dynamic.add(mesh); ownMaterials.push(m); ownTextures.push(picture);
    } else if (part.shape === 'painting') {
      const picture = painting(part.seed), m = new THREE.MeshStandardMaterial({ map: picture, roughness: 0.7 }), mesh = new THREE.Mesh(new THREE.PlaneGeometry(...part.size), m);
      itrPatch(THREE, m, shared); mesh.position.set(...part.pos); mesh.rotation.y = part.rot[1]; mesh.receiveShadow = true; dynamic.add(mesh); ownMaterials.push(m); ownTextures.push(picture);
    } else if (part.shape === 'holo') {
      const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.15, 0.75, 1.4), wireframe: true, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending });
      const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(part.size[0] / 1.3, 2), m); mesh.position.set(...part.pos); dynamic.add(mesh); holos.push(mesh); ownMaterials.push(m);
    } else if (part.shape === 'banner') {
      const g = new THREE.PlaneGeometry(part.size[0], part.size[1], 10, 16), p = g.attributes.position;
      for (let i = 0; i < p.count; i += 1) { const x = p.getX(i), y = p.getY(i), low = 0.5 - y / part.size[1]; p.setZ(i, Math.sin(x * 9) * 0.05 * low + Math.sin(y * 2.1) * 0.03); if (low > 0.96) p.setY(i, y + Math.abs(x) * 0.7 - 0.2); }
      g.computeVertexNormals();
      const back = g.clone(); back.rotateY(Math.PI);
      pile.shape(part.mat, g, part.pos, part.rot); pile.shape(part.mat, back, part.pos, part.rot);
    } else pile.shape(part.mat, itrShape(THREE, part), part.pos, part.rot);
  }

  // Scanned models, or plain shapes where one did not arrive.
  const litByProbes = new Set();
  const probeLit = (object) => object.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true;
    for (const m of [].concat(o.material)) if (m.isMeshStandardMaterial && !litByProbes.has(m) && !m.userData.itr) { litByProbes.add(m); itrPatch(THREE, m, shared); m.needsUpdate = true; }
  });
  // A plain shape stands where each scanned model will be, and stays if it never arrives.
  const standing = plan.scans.map((s) => {
    const own = itrPile(THREE), { type, size } = s.fallback;
    if (type === 'crate') {
      own.shape('wood', itrShape(THREE, { shape: 'bevel', size: [size, size, size] }), [s.x, s.y + size / 2, s.z], [0, s.turn, 0]);
      for (const y of [0.08, 0.92]) own.shape('darkwood', itrShape(THREE, { shape: 'bevel', size: [size * 1.04, size * 0.1, size * 1.04] }), [s.x, s.y + y * size, s.z], [0, s.turn, 0]);
    } else for (const [shape, mat, pos, sized, rot = [0, 0, 0]] of ITR_STAND_INS[type] || []) {
      const c = Math.cos(s.turn), n = Math.sin(s.turn);
      own.shape(mat, itrShape(THREE, { shape, size: sized }), [s.x + pos[0] * c + pos[2] * n, s.y + pos[1], s.z - pos[0] * n + pos[2] * c], [rot[0], rot[1] + s.turn, rot[2]]);
    }
    const group = new THREE.Group(); for (const mesh of own.meshes(materialFor)) group.add(mesh);
    root.add(group); return group;
  });
  for (const mesh of pile.meshes(materialFor)) { if (mesh.material.transparent) mesh.castShadow = false; root.add(mesh); }

  // Glass: clouded and streaked.
  const dirt = itrPicture(THREE, 128, 128, (g) => {
    g.fillStyle = 'rgba(190,205,190,0.16)'; g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 90; i += 1) { g.fillStyle = `rgba(${rand(90, 170) | 0},${rand(110, 165) | 0},${rand(80, 140) | 0},${rand(0.02, 0.16)})`; g.beginPath(); g.ellipse(rand(0, 128), rand() < 0.6 ? rand(92, 128) : rand(0, 128), rand(3, 24), rand(3, 18), 0, 0, 7); g.fill(); }
    for (let i = 0; i < 24; i += 1) { g.fillStyle = `rgba(225,230,215,${rand(0.04, 0.2)})`; g.fillRect(rand(0, 128), rand(0, 80), rand(0.5, 2), rand(12, 70)); }
  });
  ownTextures.push(dirt);
  const glassMaterial = new THREE.MeshBasicMaterial({ map: dirt, color: new THREE.Color(...look.sky).multiplyScalar(look.space ? 6 : 1.25), transparent: true, depthWrite: false, side: THREE.DoubleSide, opacity: look.wear > 0.5 ? 0.85 : 0.22 });
  ownMaterials.push(glassMaterial);
  const panes = [];
  {
    const position = [], uv = [];
    for (const p of plan.panes) {
      const at = (a, b) => (p.axis === 'x' ? [p.c, b, a] : p.axis === 'y' ? [a, p.c, b] : [a, b, p.c]), turn = rand() < 0.5;
      for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { position.push(...at(a ? p.b : p.a, b ? p.y1 : p.y0)); uv.push(turn ? 1 - a : a, b); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const mesh = new THREE.Mesh(g, glassMaterial); root.add(mesh); panes.push(mesh);
  }

  // Outside: sky, the sun's glare, ground and trees beyond the windows (or stars and a planet).
  const outside = new THREE.Group(); root.add(outside);
  const skyMaterial = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { sky: { value: new THREE.Color(...look.sky) }, sunDir: { value: new THREE.Vector3(...bake.sun) }, sunColour: { value: new THREE.Color(...look.sunColour) }, space: { value: look.space ? 1 : 0 }, power: { value: look.skyPower }, noise: { value: noise } },
    vertexShader: 'varying vec3 vD; void main(){ vD = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position = p; }',
    fragmentShader: `uniform vec3 sky, sunDir, sunColour; uniform float space, power; uniform sampler2D noise; varying vec3 vD;
void main(){ vec3 d = normalize(vD); float s = max(dot(d, sunDir), 0.); vec3 c;
  if (space < .5) {
    c = mix(sky * 1.55 + vec3(.5, .4, .25), sky * .9, smoothstep(0., .55, d.y)) * power * 1.05;
    c = mix(c, vec3(1.5) * power, smoothstep(.55, .75, texture2D(noise, d.xz / (abs(d.y) + .35) * .23).r) * .5);
    c += sunColour * (pow(s, 12.) * 1.6 + pow(s, 900.) * 40.);
    float tree = .02 + .2 * texture2D(noise, vec2(atan(d.z, d.x) * .9, .3)).g;
    c = mix(c, vec3(.06, .1, .045) * (1.2 + 3. * texture2D(noise, d.xz * 4. + d.y * 3.).a), smoothstep(tree + .025, tree - .025, d.y));
  } else {
    vec3 q = d * 190.; vec3 cell = floor(q); float h = fract(sin(dot(cell, vec3(12.989, 78.23, 37.71))) * 43758.5453);
    c = sky * .4 + vec3(step(.985, h) * pow(fract(h * 91.), 6.) * 9.) * smoothstep(.5, .1, length(fract(q) - .5));
    c += vec3(.05, .025, .09) * smoothstep(.5, .85, texture2D(noise, d.xy * .9 + d.z * .4).r);
    vec3 planet = normalize(vec3(1., -.16, -.22)); float a = dot(d, planet), r = .9;
    if (a > r) { vec3 n = normalize(d - planet * a) * sqrt(max(0., 1. - a * a)) / sqrt(1. - r * r); n = n - planet * sqrt(max(0., 1. - dot(n, n)));
      float land = smoothstep(.45, .62, texture2D(noise, n.yz * .55 + n.x * .2).r + .25 * texture2D(noise, n.yz * 2.3).g - .1), cloud = smoothstep(.55, .8, texture2D(noise, n.zy * vec2(.6, 1.9) + .4).b);
      vec3 ground = mix(vec3(.02, .1, .28), vec3(.2, .16, .08), land); ground = mix(ground, vec3(.9), cloud);
      float day = smoothstep(-.1, .5, dot(n, normalize(vec3(.1, .8, .5)))); c = ground * day * 2.6 + vec3(.2, .5, 1.3) * pow(1. - max(dot(n, -planet), 0.), 3.) * (.2 + day); }
    else c += vec3(.15, .4, 1.) * pow(smoothstep(r - .035, r, a), 3.) * 1.2;
    c += sunColour * pow(s, 1500.) * 60.;
  }
  gl_FragColor = vec4(c, 1.); }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(300, 32, 20), skyMaterial); outside.add(dome); ownMaterials.push(skyMaterial);

  // Leaves and grass.
  const leafPicture = itrPicture(THREE, 256, 256, (g, w, h) => itrLeaves(g, w, h, rand)), grassPicture = itrPicture(THREE, 128, 128, (g, w, h) => itrGrass(g, w, h, rand));
  ownTextures.push(leafPicture, grassPicture);
  const plantMaterial = (map) => { const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.62 }); itrPatch(THREE, m, shared); ownMaterials.push(m); return m; };
  const dummy = new THREE.Object3D(), tint = new THREE.Color();
  const scatter = (geometry, material, list, cast) => {
    if (!list.length) { geometry.dispose(); return null; }
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((o, i) => {
      dummy.position.set(o.x, o.y, o.z); dummy.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ'); dummy.scale.set(o.sx || o.s, o.sy || o.s, o.s); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix);
      if (o.tint) mesh.setColorAt(i, tint.setRGB(...o.tint));
    });
    mesh.castShadow = cast; mesh.receiveShadow = true; mesh.computeBoundingSphere(); root.add(mesh);
    return mesh;
  };
  const leaves = [], stems = [];
  for (const v of plan.vines) {
    const r = itrRandom(v.seed);
    let x = v.x, z = v.z, y = v.y;
    const steps = Math.ceil(v.length / 0.13);
    for (let i = 0; i < steps; i += 1) {
      const k = i / steps;
      x += r(-0.035, 0.035); z += r(-0.035, 0.035); y -= 0.13;
      if (y < 0.05) break;
      stems.push({ x, y: y + 0.07, z, s: 1, sx: 1 - k * 0.6, sy: 1 });
      for (let j = 0; j < 2; j += 1) if (r() < 0.85 - k * 0.35) leaves.push({ x: x + r(-0.13, 0.13) * v.thick + v.out[0] * r(0, 0.12), y: y + r(-0.08, 0.08), z: z + r(-0.13, 0.13) * v.thick + v.out[1] * r(0, 0.12), s: r(0.17, 0.34) * (1 - k * 0.4) * v.thick, ry: Math.atan2(v.out[0], v.out[1]) + r(-1.1, 1.1) + (v.out[0] || v.out[1] ? 0 : r(0, 6.3)), rx: r(-0.7, 0.5), rz: r(-0.6, 0.6), tint: [r(0.75, 1.25), r(0.85, 1.2), r(0.6, 1)] });
    }
    // A clump where it starts.
    for (let j = 0; j < 14; j += 1) leaves.push({ x: v.x + r(-0.35, 0.35), y: v.y + r(-0.25, 0.12), z: v.z + r(-0.35, 0.35), s: r(0.2, 0.42) * v.thick, ry: r(0, 6.3), rx: r(-1.2, 0.6), rz: r(-0.8, 0.8), tint: [r(0.7, 1.1), r(0.8, 1.15), r(0.6, 1)] });
  }
  // Creepers spread over walls, thick at the foot and ragged at the top.
  for (const v of plan.ivy) {
    const r = itrRandom(v.seed), many = Math.round(v.wide * v.high * 34);
    for (let i = 0; i < many; i += 1) {
      const up = r() ** 1.25 - 0.5, edge = 1 - Math.max(0, up) * 1.3, a = (r() + r() - 1) * v.wide * 0.7 * edge + Math.sin(up * 9 + v.seed) * v.wide * 0.16, off = r(0.03, 0.16);
      leaves.push({ x: v.x + (v.out[0] ? v.out[0] * off : a), y: v.y + up * v.high, z: v.z + (v.out[1] ? v.out[1] * off : a), s: r(0.16, 0.36), ry: Math.atan2(v.out[0], v.out[1]) + r(-0.6, 0.6), rx: r(-0.5, 0.3), rz: r(-3.1, 3.1), tint: [r(0.65, 1.2), r(0.8, 1.2), r(0.55, 1)] });
    }
  }
  scatter(new THREE.PlaneGeometry(1, 1), plantMaterial(leafPicture), leaves.filter((l) => l.y > 0.05 || plan.kind === 'pool'), true);
  if (stems.length) { const bark = new THREE.MeshStandardMaterial({ color: '#2e2a17', roughness: 1 }); itrPatch(THREE, bark, shared); ownMaterials.push(bark); scatter(new THREE.CylinderGeometry(0.011, 0.011, 0.15, 4), bark, stems, false); }
  const blades = [];
  for (const t of plan.tufts) for (let k = 0; k < 3; k += 1) blades.push({ x: t.x + rand(-0.04, 0.04), y: t.y + t.s * 0.46, z: t.z + rand(-0.04, 0.04), s: t.s * rand(0.8, 1.2), ry: k * 1.05 + rand(0, 1), tint: [rand(0.8, 1.3), rand(0.85, 1.15), rand(0.6, 1)] });
  scatter(new THREE.PlaneGeometry(1, 1), plantMaterial(grassPicture), blades, false);
  if (plan.litter.length) {
    const dead = new THREE.MeshStandardMaterial({ map: leafPicture, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.9, color: '#c9a060' }); itrPatch(THREE, dead, shared); ownMaterials.push(dead);
    scatter(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), dead, plan.litter.filter((l) => l.y < 5 && (l.x * l.x > 30 || rand() < 0.45)).map((l) => ({ x: l.x, y: l.y + rand(0, 0.012), z: l.z, s: rand(0.05, 0.19), ry: rand(0, 6.3), tint: [rand(0.55, 1.4), rand(0.5, 1.2), rand(0.4, 0.9)] })), false);
  }
  if (!look.space) {
    // Ground round the building and foliage close outside.
    const grassGround = new THREE.MeshStandardMaterial({ color: '#4a5730', roughness: 1 }); ownMaterials.push(grassGround);
    const far = 90, x1 = bounds.x1 + 0.6, z1 = bounds.z1 + 0.6;
    for (const [w, d, x, z] of [[far, far * 2, x1 + far / 2, 0], [far, far * 2, -x1 - far / 2, 0], [x1 * 2, far, 0, z1 + far / 2], [x1 * 2, far, 0, -z1 - far / 2]]) { const g = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), grassGround); g.position.set(x, -0.35, z); outside.add(g); }
    const bush = [];
    for (let i = 0; i < 2600; i += 1) {
      const clump = i % 26, r = itrRandom(clump * 31 + 5), side = clump < 17 ? 1 : -1;
      const cz = r(-bounds.z1, bounds.z1), cx = side > 0 ? bounds.x1 + r(look.moss ? 2.4 : 5, look.moss ? 9 : 14) : r(-bounds.x1 - 3, bounds.x1 + 3), high = r(1, 3.6), wide = r(1, 2.2);
      bush.push({ x: (side > 0 ? cx : cx) + rand(-wide, wide), y: rand(0, high), z: (side > 0 ? cz : -bounds.z1 - r(2, 8)) + rand(-wide, wide), s: rand(0.4, 0.9), ry: rand(0, 6.3), rx: rand(-1, 1), tint: [rand(0.8, 1.4), rand(0.9, 1.3), rand(0.6, 1)] });
    }
    const far_ = plantMaterial(leafPicture); far_.emissive = new THREE.Color('#1d2b0c'); far_.emissiveIntensity = look.moss ? 0.7 : 2.6;
    const m = scatter(new THREE.PlaneGeometry(1, 1), far_, bush, false); if (m) outside.add(m);
  }

  // Sun.
  const sunLight = new THREE.DirectionalLight(new THREE.Color(...look.sunColour), look.sunPower);
  const middle = new THREE.Vector3(0, (bounds.y0 + bounds.y1) / 2, 0), reach = Math.hypot(bounds.x1 + 1, (bounds.y1 - bounds.y0) / 2 + 1, bounds.z1 + 1);
  sunLight.position.set(...bake.sun).multiplyScalar(reach + 6).add(middle); sunLight.target.position.copy(middle);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.setScalar([1024, 2048, 4096][quality] || 2048);
  Object.assign(sunLight.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 2 + 14 }); sunLight.shadow.camera.updateProjectionMatrix();
  sunLight.shadow.bias = -0.00025; sunLight.shadow.normalBias = 0.025; sunLight.shadow.radius = 2.2;
  sunLight.shadow.autoUpdate = false; sunLight.shadow.needsUpdate = true;
  root.add(sunLight, sunLight.target);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;

  // Water.
  const waterMeshes = plan.water.map((w) => {
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { noise: { value: noise }, mirror: { value: blank }, mirrorMatrix: { value: new THREE.Matrix4() }, mirrorOn: { value: 0 }, time: { value: 0 }, deep: { value: new THREE.Color('#0d2a1e') } },
      vertexShader: 'varying vec3 vP; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform sampler2D noise, mirror; uniform mat4 mirrorMatrix; uniform float mirrorOn, time; uniform vec3 deep; varying vec3 vP;
void main(){
  vec2 a = texture2D(noise, vP.xz * .19 + time * vec2(.011, .007)).rg - .5, b = texture2D(noise, vP.xz * .53 - time * vec2(.009, .014)).ba - .5;
  vec3 n = normalize(vec3((a.x + b.x) * .09, 1., (a.y + b.y) * .09)), v = normalize(cameraPosition - vP);
  float f = .025 + .975 * pow(1. - max(dot(n, v), 0.), 4.);
  vec4 q = mirrorMatrix * vec4(vP, 1.);
  vec3 seen = mirrorOn > .5 ? textureLod(mirror, q.xy / q.w + n.xz * .12, .6).rgb : vec3(.3, .38, .4);
  float scum = smoothstep(.56, .72, texture2D(noise, vP.xz * .13).b + (texture2D(noise, vP.xz * 1.1).r - .5) * .3);
  float alpha = clamp(f + .5, 0., 1.);
  vec3 c = (seen * clamp(f * 1.6 + .08, 0., 1.) + deep * .5) / alpha;
  c = mix(c, vec3(.05, .09, .015), scum * .75); alpha = mix(alpha, .95, scum);
  gl_FragColor = vec4(c, alpha);
}`,
    });
    ownMaterials.push(m);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w.x1 - w.x0, w.z1 - w.z0).rotateX(-Math.PI / 2), m); mesh.position.set((w.x0 + w.x1) / 2, w.y, (w.z0 + w.z1) / 2); mesh.userData.at = w; root.add(mesh);
    return mesh;
  });

  // Doors and things to take.
  const boxes = plan.boxes.slice();
  let dead = false;
  const doors = plan.doors.map((d) => {
    const group = new THREE.Group(), swing = !d.slide, leaves2 = d.width > 1.5 && swing ? 2 : 1, w = d.width / leaves2;
    for (let i = 0; i < leaves2; i += 1) {
      const hinge = new THREE.Group(), sign = i ? -1 : 1, edge = leaves2 === 2 ? (i ? d.width / 2 : -d.width / 2) : -d.width / 2;
      const local = itrPile(THREE);
      local.shape(d.mat, itrShape(THREE, { shape: 'bevel', size: [w - 0.02, d.height - 0.03, 0.09] }), [sign * w / 2, d.height / 2, 0], [0, 0, 0]);
      for (const y of [0.18, 0.5, 0.82]) local.shape(d.mat === 'rust' ? 'steel' : 'darkwood', itrShape(THREE, { shape: 'bevel', size: [w - 0.16, 0.08, 0.12] }), [sign * w / 2, d.height * y, 0], [0, 0, 0]);
      local.shape('gold', itrShape(THREE, { shape: 'bevel', size: [0.05, 0.24, 0.17] }), [sign * (w - 0.14), 1.05, 0], [0, 0, 0]);
      for (const mesh of local.meshes(materialFor)) hinge.add(mesh);
      hinge.position.x = edge; group.add(hinge); hinge.userData.sign = sign;
    }
    group.position.set(d.x, 0, d.z); if (d.axis === 'x') group.rotation.y = -Math.PI / 2; dynamic.add(group);
    const solid = { x0: d.x - (d.axis === 'x' ? 0.08 : d.width / 2), x1: d.x + (d.axis === 'x' ? 0.08 : d.width / 2), y0: 0, y1: d.height, z0: d.z - (d.axis === 'x' ? d.width / 2 : 0.08), z1: d.z + (d.axis === 'x' ? d.width / 2 : 0.08), solid: true };
    boxes.push(solid);
    return { ...d, group, solid, open: 0, to: 0 };
  });
  const itemGlow = new THREE.MeshStandardMaterial({ color: '#d9b25a', metalness: 0.9, roughness: 0.28, emissive: '#7a5512', emissiveIntensity: 0.9 }); itrPatch(THREE, itemGlow, shared); ownMaterials.push(itemGlow);
  const interacts = plan.interacts.map((it) => {
    const thing = { id: it.id, type: it.type, kind: it.type, label: it.label, text: it.text, title: it.title, x: it.x, y: it.y, z: it.z, position: new THREE.Vector3(it.x, it.y, it.z), reach: it.reach, used: false, def: it };
    if (it.type === 'item') { const mesh = new THREE.Mesh(new THREE.TorusKnotGeometry(0.07, 0.022, 48, 8), itemGlow); mesh.position.copy(thing.position); dynamic.add(mesh); thing.mesh = mesh; }
    if (it.type === 'switch') { const handle = new THREE.Group(); handle.position.copy(thing.position); const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.22, 8).translate(0, 0.11, 0), new THREE.MeshStandardMaterial({ color: '#b32318', roughness: 0.4 })); itrPatch(THREE, bar.material, shared); ownMaterials.push(bar.material); handle.add(bar); handle.rotation.set(it.face[1] * 0.7, 0, -it.face[0] * 0.7); dynamic.add(handle); thing.mesh = handle; }
    return thing;
  });

  // Dust in the sunlight: a second look from the sun records where its light reaches.
  const sunCamera = new THREE.OrthographicCamera(-reach, reach, reach, -reach, 1, reach * 2 + 14);
  sunCamera.position.copy(sunLight.position); sunCamera.lookAt(middle); sunCamera.updateMatrixWorld();
  const depthSize = [1024, 1536, 2048][quality] || 1536;
  const sunTarget = new THREE.WebGLRenderTarget(depthSize, depthSize, { depthTexture: new THREE.DepthTexture(depthSize, depthSize, THREE.FloatType) });
  const sunMatrix = new THREE.Matrix4().multiplyMatrices(sunCamera.projectionMatrix, sunCamera.matrixWorldInverse);
  const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  const sunLook = () => {
    const hidden = [];
    root.traverse((o) => { if (o.visible && (o === outside || panes.includes(o) || waterMeshes.includes(o) || o.isInstancedMesh || o.isPoints)) hidden.push(o); });
    hidden.forEach((o) => { o.visible = false; });
    const own = scene.children.filter((o) => o !== root && o.visible); own.forEach((o) => { o.visible = false; });
    const before = renderer.getRenderTarget(), shadows = renderer.shadowMap.autoUpdate;
    scene.overrideMaterial = depthOnly; renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(sunTarget); renderer.clear(); renderer.render(scene, sunCamera); renderer.setRenderTarget(before);
    scene.overrideMaterial = null; renderer.shadowMap.autoUpdate = shadows;
    hidden.forEach((o) => { o.visible = true; }); own.forEach((o) => { o.visible = true; });
  };
  const motes = new THREE.BufferGeometry();
  {
    const many = quality ? 1800 : 700, at = new Float32Array(many * 3);
    for (let i = 0; i < many; i += 1) at.set([rand(bounds.x0 * 0.3, bounds.x1), rand(bounds.y0, bounds.y1 * 0.85), rand(bounds.z0, bounds.z1)], i * 3);
    motes.setAttribute('position', new THREE.BufferAttribute(at, 3));
  }
  const moteMaterial = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { sunDepth: { value: sunTarget.depthTexture }, sunMatrix: { value: sunMatrix }, time: { value: 0 }, colour: { value: new THREE.Color(...look.sunColour) }, size: { value: 1 } },
    vertexShader: `uniform sampler2D sunDepth; uniform mat4 sunMatrix; uniform float time, size; varying float lit;
void main(){ vec3 p = position + vec3(sin(time * .13 + position.z * 7.), sin(time * .09 + position.x * 5.) - .2, cos(time * .11 + position.y * 9.)) * .35;
  vec3 q = (sunMatrix * vec4(p, 1.)).xyz * .5 + .5; lit = step(q.z - .002, texture2D(sunDepth, q.xy).x);
  vec4 v = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * v; gl_PointSize = clamp(size * 7. / -v.z, 1., 4.); lit *= smoothstep(.4, 1.6, -v.z); }`,
    fragmentShader: 'uniform vec3 colour; varying float lit; void main(){ vec2 d = gl_PointCoord - .5; gl_FragColor = vec4(colour * 1.4, lit * smoothstep(.5, .15, length(d)) * .55); }',
  });
  ownMaterials.push(moteMaterial);
  const dust = new THREE.Points(motes, moteMaterial); dust.frustumCulled = false; root.add(dust);

  const post = itrPost(THREE, renderer, { look, bounds, sun: bake.sun, sunDepth: sunTarget.depthTexture, sunMatrix, noise, quality });
  const mirrors = [];
  if (quality) {
    const wet = plan.boxes.some((b) => ITR_SURF[b.faces?.[2] || b.mat]?.shine && b.y1 === 0);
    if (wet) mirrors.push({ ...itrReflector(THREE, renderer, 0), deck: true });
    for (const w of waterMeshes) mirrors.push({ ...itrReflector(THREE, renderer, w.position.y), water: w });
  }

  // The room as it looks from its middle, for what shines and for whatever a game adds.
  scene.background = new THREE.Color('#000');
  const cube = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType }), cubeCamera = new THREE.CubeCamera(0.1, 500, cube);
  cubeCamera.position.set(0, Math.min(3, bounds.y1 * 0.5), bounds.z1 * 0.2);
  renderer.shadowMap.needsUpdate = true;
  cubeCamera.update(renderer, scene);
  const pmrem = new THREE.PMREMGenerator(renderer), environment = pmrem.fromCubemap(cube.texture);
  scene.environment = environment.texture;
  cube.dispose(); pmrem.dispose();
  sunLook();
  progress(1);

  // Scanned models, put in as they come.
  const ready = !GLTFLoader || !scans ? Promise.resolve() : Promise.all([...new Set(plan.scans.map((s) => s.model))].map(async (name) => {
    let model;
    try { model = await soon(havenModel(THREE, GLTFLoader, name), 45000); } catch { missing.push(name); return; }
    if (dead) return;
    plan.scans.forEach((s, i) => {
      if (s.model !== name) return;
      const copy = model.clone(true); copy.position.set(s.x, s.y, s.z); copy.rotation.y = s.turn; probeLit(copy); root.add(copy);
      root.remove(standing[i]); standing[i].traverse((o) => o.geometry?.dispose());
    });
    sunLight.shadow.needsUpdate = true; sunLook();
  }));

  // ---- Walking about. ----
  const spawn = plan.spawn;
  const state = { x: spawn.x, y: spawn.y, z: spawn.z, yaw: spawn.yaw, pitch: spawn.pitch || 0, speed: 0, fall: 0, step: 0 };
  const position = new THREE.Vector3(state.x, state.y, state.z);
  const keys = new Set(), stick = { x: 0, y: 0 };
  let near = null, used2 = 0, lampsOn = true, lampsNow = 1, scale = options.scale || 1, spent = 0, frames = 0, last = 0, clock = 0, told = 0, audio = null;
  if (player) { probeLit(player); if (!player.parent) scene.add(player); }

  const noisy = (length, pitch, loud) => {
    if (!sound || !audio || audio.state !== 'running') return;
    const n = Math.floor(audio.sampleRate * length), buffer = audio.createBuffer(1, n, audio.sampleRate), d = buffer.getChannelData(0);
    for (let i = 0; i < n; i += 1) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3;
    const source = audio.createBufferSource(), filter = audio.createBiquadFilter(), gain = audio.createGain();
    filter.type = 'lowpass'; filter.frequency.value = pitch; gain.gain.value = loud; source.buffer = buffer; source.connect(filter).connect(gain).connect(audio.destination); source.start();
  };
  const wake = () => { if (sound && !audio && globalThis.AudioContext) audio = new globalThis.AudioContext(); audio?.resume?.(); };

  // Words on the screen.
  const layer = doc.createElement('div');
  layer.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:30;font:500 14px system-ui;color:#f4efe2;text-shadow:0 1px 3px #000';
  layer.innerHTML = '<i data-dot style="position:absolute;left:50%;top:50%;width:4px;height:4px;margin:-2px;border-radius:2px;background:#ffffffaa"></i><button data-use style="display:none;position:absolute;left:50%;top:62%;transform:translateX(-50%);pointer-events:auto;background:#000000a6;color:inherit;border:1px solid #ffffff44;border-radius:20px;padding:8px 18px;font:inherit;cursor:pointer"></button><div data-say style="position:absolute;left:50%;bottom:9%;transform:translateX(-50%);max-width:min(560px,86vw);text-align:center;line-height:1.5;background:#000000b3;border-radius:10px;padding:10px 18px;display:none"></div><div data-hint style="position:absolute;left:16px;bottom:12px;opacity:.65;font-size:12px">WASD walk &middot; drag to look &middot; E use</div><i data-stick style="display:none;position:absolute;width:90px;height:90px;margin:-45px;border-radius:50%;border:2px solid #ffffff55;background:#ffffff11"></i>';
  const el = (name) => layer.querySelector(`[data-${name}]`);
  if (hud) { doc.body.append(layer); if (player || view === 'third') el('dot').style.display = 'none'; }
  veil.remove();
  const say = (text, seconds = 5) => { const box = el('say'); box.textContent = text; box.style.display = text ? 'block' : 'none'; told = clock + seconds; };

  const actOn = (thing = near) => {
    if (!thing || thing.used && thing.type === 'item') return null;
    noisy(0.12, 1800, 0.35);
    if (thing.type === 'door') { const d = doors[thing.def.door]; d.to = d.to ? 0 : 1; d.solid.gone = !!d.to; thing.used = !!d.to; thing.label = d.to ? 'Close it' : thing.def.label; noisy(0.9, 300, 0.5); }
    else if (thing.type === 'switch') { lampsOn = !lampsOn; thing.used = !lampsOn; thing.mesh.rotation.set(thing.def.face[1] * (lampsOn ? 0.7 : 2.4), 0, -thing.def.face[0] * (lampsOn ? 0.7 : 2.4)); say(lampsOn ? 'The lamps come on.' : 'The lamps go out.', 2); }
    else if (thing.type === 'note') { thing.used = true; say(thing.text, 8); }
    else { thing.used = true; thing.mesh.visible = false; used2 += 1; say(`You take ${thing.title}. ${used2} of ${interacts.filter((o) => o.type === 'item').length}.`, 3); }
    onUse?.(thing);
    return thing;
  };
  el('use').addEventListener('click', () => { wake(); actOn(); });

  const listeners = [];
  const on = (target, type, fn, how) => { target.addEventListener(type, fn, how); listeners.push(() => target.removeEventListener(type, fn, how)); };
  const canvas = renderer.domElement;
  if (controls) {
    canvas.style.touchAction = 'none'; canvas.tabIndex = 0;
    on(globalThis, 'keydown', (e) => { wake(); keys.add(e.code); if (e.code === 'KeyE' || e.code === 'KeyF' || e.code === 'Enter') { if (!e.repeat) actOn(); } if (/^(Arrow|Space)/.test(e.code)) e.preventDefault(); });
    on(globalThis, 'keyup', (e) => keys.delete(e.code));
    on(globalThis, 'blur', () => keys.clear());
    const pointers = new Map();
    on(canvas, 'pointerdown', (e) => {
      wake(); canvas.focus?.({ preventScroll: true });
      const walk = e.pointerType === 'touch' && e.clientX < globalThis.innerWidth * 0.42;
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, walk, moved: 0 });
      canvas.setPointerCapture?.(e.pointerId);
      if (walk) Object.assign(el('stick').style, { display: 'block', left: `${e.clientX}px`, top: `${e.clientY}px` });
    });
    on(canvas, 'pointermove', (e) => {
      const p = pointers.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY; p.moved += Math.abs(dx) + Math.abs(dy);
      if (p.walk) { stick.x = Math.max(-1, Math.min(1, (p.x - p.sx) / 55)); stick.y = Math.max(-1, Math.min(1, (p.y - p.sy) / 55)); }
      else { state.yaw -= dx * 0.0042; state.pitch = Math.max(-1.3, Math.min(1.3, state.pitch - dy * 0.0035)); }
    });
    const up = (e) => { const p = pointers.get(e.pointerId); if (!p) return; pointers.delete(e.pointerId); if (p.walk) { stick.x = stick.y = 0; el('stick').style.display = 'none'; } else if (p.moved < 8 && e.type === 'pointerup') actOn(); };
    on(canvas, 'pointerup', up); on(canvas, 'pointercancel', up);
  }
  on(globalThis, 'resize', () => { if (options.renderer) return; renderer.setSize(globalThis.innerWidth, globalThis.innerHeight); camera.aspect = globalThis.innerWidth / globalThis.innerHeight; camera.updateProjectionMatrix(); });
  camera.aspect = canvas.clientWidth && canvas.clientHeight ? canvas.clientWidth / canvas.clientHeight : camera.aspect; camera.updateProjectionMatrix();

  const forward = new THREE.Vector3(), eye = new THREE.Vector3();
  const look3 = view === 'third' || !!player;
  const walk = itrBvh(boxes.filter((b) => b.draw !== false));
  function update(dt, input = {}) {
    if (dead) return;
    const now = globalThis.performance.now();
    if (dt === undefined) dt = last ? (now - last) / 1000 : 1 / 60;
    if (last && !options.scale) {
      spent += now - last; frames += 1;
      // Draws a little smaller where the device cannot keep up, and sharper again when it can.
      if (frames >= 45) { const ms = spent / frames; if (ms > 30 && scale > 0.6) scale = Math.max(0.6, scale - 0.12); else if (ms < 18 && scale < 1) scale = Math.min(1, scale + 0.08); spent = 0; frames = 0; }
    }
    last = now; dt = Math.min(0.05, Math.max(0, dt)); clock += dt;
    const key = (...names) => (names.some((n) => keys.has(n)) ? 1 : 0);
    const ahead = input.forward ?? (key('KeyW', 'ArrowUp') - key('KeyS', 'ArrowDown') - stick.y);
    const aside = input.strafe ?? (key('KeyD') - key('KeyA') + stick.x);
    state.yaw -= (input.turn ?? (key('ArrowRight') - key('ArrowLeft'))) * dt * 2.1;
    if (input.use) actOn();
    const run = input.run ?? !!key('ShiftLeft', 'ShiftRight');
    const much = Math.min(1, Math.hypot(ahead, aside)), pace = (run ? 4.8 : 2.5) * much;
    state.speed += (pace - state.speed) * Math.min(1, dt * 9);
    const s = Math.sin(state.yaw), c = Math.cos(state.yaw), len = Math.hypot(ahead, aside) || 1;
    const dx = ((s * ahead - c * aside) / len) * state.speed * dt, dz = ((c * ahead + s * aside) / len) * state.speed * dt;
    position.set(state.x, state.y, state.z);
    if (much > 0.01) itrMove(boxes, position, dx, dz, 0.28, 1.7);
    const floor = itrFloor(boxes, position.x, position.y, position.z, 0.28);
    if (position.y > floor + 0.002) { state.fall += 14 * dt; position.y = Math.max(floor, position.y - state.fall * dt); }
    else { if (state.fall > 3) noisy(0.2, 500, 0.6); state.fall = 0; position.y = floor; }
    if (position.y < -20) position.set(spawn.x, spawn.y, spawn.z);
    const before = state.step;
    if (state.speed > 0.3 && !state.fall) state.step += state.speed * dt;
    if (Math.floor(state.step / 0.75) !== Math.floor(before / 0.75)) noisy(0.11, itrFloor(boxes, position.x, position.y, position.z) < -1 ? 2600 : 900 + Math.random() * 500, 0.22);
    state.x = position.x; state.y = position.y; state.z = position.z;

    // The camera follows the eyes, eased over steps.
    state.eyeY = state.eyeY === undefined ? position.y : state.eyeY + (position.y - state.eyeY) * Math.min(1, dt * 12);
    const cp = Math.cos(state.pitch);
    forward.set(Math.sin(state.yaw) * cp, Math.sin(state.pitch), Math.cos(state.yaw) * cp);
    if (look3) {
      if (player) {
        player.position.copy(position);
        if (much > 0.05) { const want = Math.atan2(dx, dz); player.rotation.y += Math.atan2(Math.sin(want - player.rotation.y), Math.cos(want - player.rotation.y)) * Math.min(1, dt * 10); }
        player.userData.speed = state.speed;
        sunLight.shadow.needsUpdate = true;
      }
      eye.set(position.x, state.eyeY + 1.55, position.z);
      const back = 3.1, tx = eye.x - forward.x * back, ty = eye.y - forward.y * back + 0.35, tz = eye.z - forward.z * back;
      const d = Math.hypot(tx - eye.x, ty - eye.y, tz - eye.z), found = walk.trace(eye.x, eye.y, eye.z, (tx - eye.x) / d, (ty - eye.y) / d, (tz - eye.z) / d, d);
      const k = found < 0 ? 1 : Math.max(0.1, (walk.hit.t - 0.22) / d);
      camera.position.set(eye.x + (tx - eye.x) * k, eye.y + (ty - eye.y) * k, eye.z + (tz - eye.z) * k);
      camera.lookAt(eye.x + forward.x * 2, eye.y + forward.y * 2, eye.z + forward.z * 2);
    } else {
      camera.position.set(position.x, state.eyeY + 1.62 + Math.sin(state.step * 8.4) * 0.022 * Math.min(1, state.speed / 2), position.z);
      camera.lookAt(camera.position.x + forward.x, camera.position.y + forward.y, camera.position.z + forward.z);
    }

    // What can be used: the nearest one the walker faces.
    near = null;
    let best = 1e9;
    for (const thing of interacts) {
      if (thing.used && thing.type === 'item') continue;
      const x = thing.x - position.x, z = thing.z - position.z, flat = Math.hypot(x, z), y = thing.y - position.y;
      if (flat > thing.reach || y > 2.4 || y < -0.8) continue;
      const facing = flat < 0.5 ? 1 : (x * Math.sin(state.yaw) + z * Math.cos(state.yaw)) / flat;
      const score = flat - facing;
      if (facing > 0.2 && score < best) { best = score; near = thing; }
    }
    const button = el('use');
    button.style.display = near ? 'block' : 'none';
    if (near && button.textContent !== `E · ${near.label}`) button.textContent = `E · ${near.label}`;
    if (told && clock > told) { el('say').style.display = 'none'; told = 0; }

    for (const d of doors) {
      if (Math.abs(d.to - d.open) < 0.001) continue;
      d.open += Math.sign(d.to - d.open) * Math.min(Math.abs(d.to - d.open), dt * 0.9);
      const e = d.open * d.open * (3 - 2 * d.open);
      if (d.slide) d.group.position.y = e * (d.height - 0.08);
      else for (const hinge of d.group.children) hinge.rotation.y = hinge.userData.sign * e * 1.75;
      sunLight.shadow.needsUpdate = true;
    }
    lampsNow += ((lampsOn ? 1 : 0) - lampsNow) * Math.min(1, dt * 14);
    uniforms.itrLamp.value = lampsNow;
    for (const mesh of glows) mesh.material.color.setRGB(...mesh.material.userData.colour).multiplyScalar(mesh.material.userData.power * (0.04 + 0.96 * lampsNow));
    for (const [i, f] of flames.entries()) { const w = 1 + Math.sin(clock * 11 + i * 3) * 0.1 + Math.sin(clock * 23 + i) * 0.07; f.scale.set(w * lampsNow, (2 - w) * lampsNow, w * lampsNow); }
    for (const h of holos) { h.rotation.y += dt * 0.5; h.position.y = 1.45 + Math.sin(clock) * 0.05; }
    for (const thing of interacts) if (thing.type === 'item' && thing.mesh.visible) { thing.mesh.rotation.y += dt * 1.6; thing.mesh.position.y = thing.y + 0.05 + Math.sin(clock * 2.3 + thing.x) * 0.03; }
    moteMaterial.uniforms.time.value = clock;
    for (const w of waterMeshes) w.material.uniforms.time.value = clock;
  }

  const frustum = new THREE.Frustum(), seeing = new THREE.Matrix4(), box3 = new THREE.Box3();
  function render() {
    if (dead) return;
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(seeing.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    uniforms.itrMirrorOn.value = 0; uniforms.itrMirror.value = blank;
    const hide = [dust, ...waterMeshes];
    let deck = null;
    for (const mirror of mirrors) {
      const w = mirror.water?.userData.at;
      if (w) { mirror.water.material.uniforms.mirrorOn.value = 0; mirror.water.material.uniforms.mirror.value = blank; if (!frustum.intersectsBox(box3.set(new THREE.Vector3(w.x0, w.y - 0.05, w.z0), new THREE.Vector3(w.x1, w.y + 0.05, w.z1)))) continue; }
      const shown = hide.map((o) => o.visible); hide.forEach((o) => { o.visible = false; });
      const ok = mirror.render(scene, camera, scale * 0.5);
      hide.forEach((o, i) => { o.visible = shown[i]; });
      if (!ok) continue;
      if (w) { const u = mirror.water.material.uniforms; u.mirror.value = mirror.target.texture; u.mirrorMatrix.value.copy(mirror.matrix); u.mirrorOn.value = 1; }
      else deck = mirror;
    }
    if (deck) { uniforms.itrMirror.value = deck.target.texture; uniforms.itrMirrorMatrix.value.copy(deck.matrix); uniforms.itrPlane.value = deck.height; uniforms.itrMirrorOn.value = 1; }
    post.render(scene, camera, 1 / 60, scale);
  }

  update(1 / 60);
  return {
    scene, camera, renderer, group: root, state, spawn, bounds, kind: plan.kind, interacts, lamps: plan.lamps,
    stats: { texels: charts.total, faces: charts.faces.length, missing }, ready,
    get near() { return near; },
    get position() { return position; },
    get sharpness() { return scale; },
    update, render, say,
    use: actOn,
    /** Lamps on or off. */
    light(value) { lampsOn = !!value; },
    /** Put your own thing into the room, lit like the rest of it. */
    add(object) { probeLit(object); scene.add(object); return object; },
    /** Slide something { x, y (feet), z } by dx, dz without passing through anything; stairs are climbed. */
    move(pos, dx, dz, radius = 0.3, tall = 1.7) { itrMove(boxes, pos, dx, dz, radius, tall); const floor = itrFloor(boxes, pos.x, pos.y, pos.z, radius); if (floor > -50) pos.y = floor; return pos; },
    floorAt(x, z, y = 1) { return itrFloor(boxes, x, y, z); },
    blocked(x, y, z, radius = 0.3) { return !!itrBlocked(boxes, x, y, z, radius); },
    /** Whether nothing of the building stands between two points. */
    sees(a, b) { const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1; return walk.trace(a.x, a.y, a.z, (b.x - a.x) / d, (b.y - a.y) / d, (b.z - a.z) / d, d) < 0; },
    teleport(x, y, z, yaw = state.yaw, pitch = 0) { Object.assign(state, { x, y, z, yaw, pitch, eyeY: y, fall: 0 }); update(0); },
    dispose() {
      dead = true; listeners.forEach((off) => off()); layer.remove(); veil.remove(); audio?.close?.();
      channel.port1.close(); channel.port2.close();
      post.dispose(); mirrors.forEach((m) => m.dispose()); environment.dispose(); sunTarget.dispose(); depthOnly.dispose();
      root.traverse((o) => { o.geometry?.dispose(); });
      for (const m of new Set([...made.values(), ...ownMaterials])) m.dispose();
      for (const t of [noise, lightMap, lampMap, probeMap, blank, flamePicture, ...ownTextures]) t?.dispose();
      scene.remove(root); scene.environment = null;
    },
  };
}

export { interior };
// For tests only: not part of what an app imports.
export { itrPlan, itrBvh, itrMove, itrFloor, itrBlocked, itrCharts, itrBake };
