/**
 * A city district with real architecture, drawn in code: terraces of townhouses whose windows are recessed into the wall
 * with frames, reflective glass, sills and shutters, balconies with iron railings, cornices, mansard and tiled roofs with
 * dormers and chimneys, shopfronts with awnings, named signs and lit rooms behind the glass, kerbs, cobbles and asphalt,
 * a square with a fountain and a clock tower, trees, lamps, café tables, bicycles and parked cars. Daylight, dusk and a
 * rainy night that mirrors its lamps. Xroga's own code; nothing is downloaded.
 *
 * const quarter = cityQuarter(THREE, { scene, renderer, seed: 3, style: 'boulevard', time: 'day' });
 * camera.position.set(quarter.spawn.x, quarter.spawn.y + 1.7, quarter.spawn.z);
 * each frame: quarter.collide(player, 0.4); player.y = quarter.ground(player.x, player.z);
 *             quarter.update(dt, camera); quarter.render(camera);
 */
import { dice } from './play.js';
import { wetGround } from './mirror.js';
import { supercar } from './supercar.js';

const QUARTER_KERB = 0.14;
const QUARTER_GROUND = 4.1;

const QUARTER_STYLES = {
  boulevard: {
    walls: ['#ece0c6', '#e6d7b8', '#ddd0b4', '#f0e7d2', '#d9c7a3', '#e9ddc9'], trim: ['#f6efdd', '#e3d5b6'], roof: ['#6d7781', '#5d6873', '#78828a'], roofKind: 'zinc',
    frames: ['#f4f1e8', '#e9e4d6', '#3a3f44'], shutters: ['#8d9a93', '#cfc6ae', '#5a6b78'], doors: ['#1f3b2f', '#4a1f22', '#1e2b45', '#3a2b1f'],
    floors: [4, 5], bay: [1.9, 2.3], shutter: 0.12, balcony: 'lines', roofs: ['mansard', 'mansard', 'mansard', 'mansard', 'hip'], shop: 0.72, stone: 1,
  },
  oldtown: {
    walls: ['#d99a62', '#e6c27a', '#c96f55', '#9db0a0', '#e8d9b5', '#b8c4cc', '#d9a7a0', '#efe6d0', '#c9a15a', '#a8695a'], trim: ['#f5eeda', '#e9ddc0', '#d8c9a8'], roof: ['#a8492f', '#93402c', '#b65a36', '#7e3b2c'], roofKind: 'tile',
    frames: ['#f3efe2', '#e8e2cf', '#5b3b28'], shutters: ['#2f5d4a', '#7a2f28', '#2e4f6e', '#6b4a2f', '#46584a'], doors: ['#5a3620', '#2f4a3a', '#6e2d24', '#27435a'],
    floors: [2, 4], bay: [1.8, 2.5], shutter: 0.65, balcony: 'some', roofs: ['pitched', 'pitched', 'gable', 'gable', 'stepped', 'hip'], shop: 0.55, stone: 0.35,
  },
  brick: {
    walls: ['#a55a40', '#8d4734', '#b4735a', '#6f3b30', '#c09a7a', '#9a6a50'], trim: ['#e8e0d0', '#d5cbb6'], roof: ['#3e434c', '#4a4f58', '#5a3a34'], roofKind: 'tile',
    frames: ['#f2eee4', '#1f2428', '#e6ddc8'], shutters: ['#22333b', '#3d4f3a', '#e8e0d0'], doors: ['#1d2b36', '#5b1f1f', '#22402f', '#c9962f'],
    floors: [3, 4], bay: [1.9, 2.4], shutter: 0.1, balcony: 'some', roofs: ['pitched', 'gable', 'stepped', 'hip', 'flat'], shop: 0.6, stone: 0.3, brick: true,
  },
};

const QUARTER_SHOPS = {
  boulevard: [['Boulangerie Moineau', 0], ['Librairie des Tilleuls', 1], ['Café de la Lanterne', 2], ['Maison Verlaine', 3], ['Fleurs Capucine', 3], ['Chocolaterie Aubade', 0], ['Atelier Brume', 1], ['Le Petit Héron', 2], ['Papeterie Solange', 1], ['Fromagerie Valmont', 0], ['Bistrot Amandier', 2], ['Galerie Orme', 3]],
  oldtown: [['The Copper Kettle', 2], ['Lindenholt Books', 1], ['Marlow & Finch', 3], ['Old Well Bakery', 0], ['Saffron Cellar', 2], ['Wren Apothecary', 1], ['Juniper Threads', 3], ['The Salt Loaf', 0], ['Amberlight Teas', 2], ['Cobbler Tansy', 1], ['Bramble Market', 0], ['Vellum & Ink', 1]],
  brick: [['Harbor Row Coffee', 2], ['Pennywhistle Books', 1], ['Ashby Provisions', 0], ['The Tin Lantern', 2], ['Foxglove & Co.', 3], ['Cinder Street Bread', 0], ['Northgate Outfitters', 3], ['Rook Records', 1], ['Mallow Kitchen', 2], ['Quill Stationers', 1], ['Bellamy Cheese', 0], ['Larkspur Studio', 3]],
};

const QUARTER_TIMES = {
  day: { sun: ['#ffe2b8', 3.7], from: [0.55, 0.66, 0.4], sky: ['#3f74bb', '#d7e3ea', '#f4e2c6'], hemi: ['#bcd4f2', '#8a7358', 0.85], fog: ['#cfd9df', 0.0032], exposure: 0.98, glow: 0, room: 0.42, env: 0.75, wet: false, cloud: 0.55 },
  dusk: { sun: ['#ff9a52', 2.6], from: [0.85, 0.27, 0.28], sky: ['#27386b', '#e58a62', '#ffc27a'], hemi: ['#8b86c4', '#5a3d33', 0.85], fog: ['#a9777a', 0.0048], exposure: 1.02, glow: 0.8, room: 0.95, env: 0.7, wet: false, cloud: 0.7 },
  night: { sun: ['#8fabe0', 0.7], from: [-0.4, 0.75, 0.35], sky: ['#0c1426', '#2a3854', '#55495c'], hemi: ['#5a6e9e', '#322a2c', 0.95], fog: ['#1d2538', 0.0085], exposure: 1.14, glow: 1, room: 0.95, env: 0.65, wet: true, cloud: 1 },
};

/* ---------------------------------------------------------------- the plan: pure numbers, the same for the same seed */

/** Where the streets, blocks, houses and obstacles are. No THREE needed, so a test can walk it. */
function quarterPlan({ seed = 1, style = 'boulevard', blocks = 3 } = {}) {
  const name = style === 'paris' ? 'boulevard' : QUARTER_STYLES[style] ? style : 'boulevard';
  const look = QUARTER_STYLES[name];
  const random = dice(seed * 7 + 5).next;
  const between = (a, b) => a + random() * (b - a);
  const pick = (list) => list[Math.floor(random() * list.length) % list.length];
  const count = Math.max(2, Math.min(4, Math.round(blocks)));
  const main = Math.ceil(count / 2);
  const axis = (alongX) => {
    const widths = [], sizes = [];
    for (let i = 0; i <= count; i += 1) widths.push(alongX && i === main ? 15 : i === 0 || i === count ? 9.5 : between(8, 10.5));
    for (let i = 0; i < count; i += 1) sizes.push(between(31, 39));
    const total = widths.reduce((a, b) => a + b, 0) + sizes.reduce((a, b) => a + b, 0);
    let at = -total / 2;
    const streets = [], spans = [];
    for (let i = 0; i <= count; i += 1) {
      const boulevard = alongX && i === main, pave = boulevard ? 3.4 : 1.7;
      streets.push({ at: at + widths[i] / 2, width: widths[i], road: widths[i] - pave * 2, pave, boulevard });
      at += widths[i];
      if (i < count) { spans.push([at, at + sizes[i]]); at += sizes[i]; }
    }
    return { streets, spans, half: total / 2 };
  };
  const ax = axis(true), az = axis(false);
  // The square lies beside the boulevard, in the middle of the district.
  const square = { i: main < count ? main : main - 1, k: Math.floor((count - 1) / 2) };
  const solids = [], lots = [];
  const shops = QUARTER_SHOPS[name].map((s) => s);
  let shopAt = Math.floor(random() * shops.length);

  const house = (ox, oz, yaw, width, depth, corners) => {
    const floors = look.floors[0] + Math.floor(random() * (look.floors[1] - look.floors[0] + 1));
    const floorHigh = between(3.0, 3.35);
    const shop = random() < look.shop;
    let sign = null;
    if (shop) { sign = shopAt % shops.length; shopAt += 1; }
    lots.push({
      ox, oz, yaw, width, depth, floors, floorHigh, height: QUARTER_GROUND + floors * floorHigh, left: corners[0], right: corners[1], shop, sign,
      wall: pick(look.walls), trim: pick(look.trim), roof: pick(look.roof), roofKind: pick(look.roofs), frame: pick(look.frames), shutter: pick(look.shutters), door: pick(look.doors),
      shutters: random() < look.shutter, stone: random() < look.stone, bay: between(look.bay[0], look.bay[1]), balcony: random(), flowers: random() < 0.3, awning: random() < 0.62,
      seed: Math.floor(random() * 1e6),
    });
  };
  const cut = (length) => {
    const many = Math.max(1, Math.round(length / between(7.2, 9.4)));
    const parts = Array.from({ length: many }, () => between(0.75, 1.3)), sum = parts.reduce((a, b) => a + b, 0);
    return parts.map((p) => (p / sum) * length);
  };
  /* One row of houses: from (ox, oz) going along its own right hand, facing yaw. */
  const row = (ox, oz, yaw, length, depth, leftCorner, rightCorner) => {
    const widths = cut(length);
    let at = 0;
    widths.forEach((w, n) => {
      house(ox + Math.cos(yaw) * at, oz - Math.sin(yaw) * at, yaw, w, depth, [leftCorner && n === 0, rightCorner && n === widths.length - 1]);
      at += w;
    });
  };
  for (let i = 0; i < count; i += 1) for (let k = 0; k < count; k += 1) {
    const [x0, x1] = ax.spans[i], [z0, z1] = az.spans[k];
    if (i === square.i && k === square.k) continue;
    const depth = between(8, 9.5);
    row(x0, z1, 0, x1 - x0, depth, true, true); // faces south
    row(x1, z0, Math.PI, x1 - x0, depth, true, true); // faces north
    row(x1, z1 - depth, Math.PI / 2, z1 - z0 - depth * 2, depth, false, false); // faces east
    row(x0, z0 + depth, -Math.PI / 2, z1 - z0 - depth * 2, depth, false, false); // faces west
    solids.push({ x0, x1, z0, z1 });
  }
  // A ring of houses round the outside, so every street ends at a wall and not at nothing.
  const bx = ax.half, bz = az.half;
  row(-bx, -bz, 0, bx * 2, 9, false, false);
  row(bx, bz, Math.PI, bx * 2, 9, false, false);
  row(-bx, bz, Math.PI / 2, bz * 2, 9, false, false);
  row(bx, -bz, -Math.PI / 2, bz * 2, 9, false, false);

  const streets = [];
  ax.streets.forEach((s) => streets.push({ from: { x: s.at, z: -bz }, to: { x: s.at, z: bz }, width: s.road, pave: s.pave, boulevard: s.boulevard }));
  az.streets.forEach((s) => streets.push({ from: { x: -bx, z: s.at }, to: { x: bx, z: s.at }, width: s.road, pave: s.pave, boulevard: false }));
  const [sx0, sx1] = ax.spans[square.i], [sz0, sz1] = az.spans[square.k];
  const plaza = { x0: sx0, x1: sx1, z0: sz0, z1: sz1, x: (sx0 + sx1) / 2, z: (sz0 + sz1) / 2 };
  const boulevard = ax.streets[main];
  return { style: name, seed, count, ax, az, lots, solids, streets, plaza, half: { x: bx, z: bz }, boulevard, spawn: { x: boulevard.at + 1.8, y: 0, z: Math.min(bz - 8, plaza.z1 + 26), yaw: Math.PI } };
}

/** Pushes a point {x, z} of some radius out of houses, the outer wall and posts. True when it was touching something. */
function quarterPush(plan, posts, position, radius = 0.4) {
  let hit = false;
  const limitX = plan.half.x - radius, limitZ = plan.half.z - radius;
  if (position.x > limitX) { position.x = limitX; hit = true; }
  if (position.x < -limitX) { position.x = -limitX; hit = true; }
  if (position.z > limitZ) { position.z = limitZ; hit = true; }
  if (position.z < -limitZ) { position.z = -limitZ; hit = true; }
  for (const s of plan.solids) {
    const x0 = s.x0 - radius, x1 = s.x1 + radius, z0 = s.z0 - radius, z1 = s.z1 + radius;
    if (position.x <= x0 || position.x >= x1 || position.z <= z0 || position.z >= z1) continue;
    const left = position.x - x0, right = x1 - position.x, back = position.z - z0, front = z1 - position.z;
    const least = Math.min(left, right, back, front);
    if (least === left) position.x = x0; else if (least === right) position.x = x1; else if (least === back) position.z = z0; else position.z = z1;
    hit = true;
  }
  for (const p of posts) {
    const dx = position.x - p.x, dz = position.z - p.z, far = p.r + radius, d = Math.hypot(dx, dz);
    if (d >= far) continue;
    if (d < 1e-5) position.x += far; else { position.x = p.x + (dx / d) * far; position.z = p.z + (dz / d) * far; }
    hit = true;
  }
  return hit;
}

/** The height of the ground: 0 on the road, a kerb higher on pavements and the square. */
function quarterFloor(plan, x, z) {
  const lies = (streets, v) => streets.some((s) => Math.abs(v - s.at) < s.road / 2);
  return lies(plan.ax.streets, x) || lies(plan.az.streets, z) ? 0 : QUARTER_KERB;
}

/* ---------------------------------------------------------------- pictures: surfaces painted in code */

function quarterCanvas(w, h, paint) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  paint(c.getContext('2d'), w, h);
  return c;
}
function quarterTexture(THREE, image, colour = true) {
  const t = new THREE.CanvasTexture(image);
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  return t;
}
/* A normal map from a grey height picture, wrapping round its edges. */
function quarterNormals(THREE, heights, strength) {
  const w = heights.width, h = heights.height, from = heights.getContext('2d').getImageData(0, 0, w, h).data;
  const out = quarterCanvas(w, h, (g) => {
    const image = g.createImageData(w, h);
    const at = (x, y) => from[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * strength, dy = (at(x, y + 1) - at(x, y - 1)) * strength, len = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
      image.data[i] = (dx / len) * 127.5 + 127.5; image.data[i + 1] = (dy / len) * 127.5 + 127.5; image.data[i + 2] = (1 / len) * 127.5 + 127.5; image.data[i + 3] = 255;
    }
    g.putImageData(image, 0, 0);
  });
  return quarterTexture(THREE, out, false);
}
/* A surface as two pictures painted together: paint(colour, height, random). Colour is near white where a tint follows. */
function quarterSurface(THREE, seed, size, strength, paint) {
  const random = dice(seed).next, a = document.createElement('canvas'), b = document.createElement('canvas');
  a.width = a.height = b.width = b.height = size;
  const g = a.getContext('2d'), h = b.getContext('2d', { willReadFrequently: true });
  paint(g, h, random, size);
  return { map: quarterTexture(THREE, a), normalMap: quarterNormals(THREE, b, strength) };
}
function quarterGrain(g, random, size, many, dark, light, big = 3) {
  for (let i = 0; i < many; i += 1) {
    g.fillStyle = random() < 0.55 ? `rgba(40,30,20,${random() * dark})` : `rgba(255,255,255,${random() * light})`;
    const s = 1 + random() * big;
    g.fillRect(random() * size, random() * size, s, s);
  }
}
/* A soft blot drawn nine times over so that the picture still repeats. */
function quarterBlot(g, size, x, y, r, colour) {
  for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) {
    if (x + ox + r < 0 || x + ox - r > size || y + oy + r < 0 || y + oy - r > size) continue;
    const fade = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
    fade.addColorStop(0, colour); fade.addColorStop(1, colour.replace(/[\d.]+\)$/, '0)'));
    g.fillStyle = fade; g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
  }
}
function quarterSurfaces(THREE, seed) {
  const blocks = (g, h, random, size, rows, per, gap, tone, jitter) => {
    g.fillStyle = tone.mortar; g.fillRect(0, 0, size, size);
    h.fillStyle = '#404040'; h.fillRect(0, 0, size, size);
    const high = size / rows;
    for (let r = 0; r < rows; r += 1) {
      const wide = size / per, shift = (r % 2) * wide * 0.5 + random() * jitter;
      for (let c = -1; c <= per; c += 1) {
        const x = c * wide + shift + gap / 2, y = r * high + gap / 2, l = tone.light + (random() - 0.5) * tone.spread;
        g.fillStyle = `hsl(${tone.hue + (random() - 0.5) * tone.turn},${tone.sat}%,${l}%)`; g.fillRect(x, y, wide - gap, high - gap);
        h.fillStyle = '#b8b8b8'; h.fillRect(x, y, wide - gap, high - gap);
        h.fillStyle = '#d0d0d0'; h.fillRect(x + gap, y + gap, wide - gap * 3, high - gap * 3);
      }
    }
  };
  return {
    plaster: quarterSurface(THREE, seed + 1, 512, 1.6, (g, h, random, size) => {
      g.fillStyle = '#efece6'; g.fillRect(0, 0, size, size); h.fillStyle = '#808080'; h.fillRect(0, 0, size, size);
      for (let i = 0; i < 46; i += 1) quarterBlot(g, size, random() * size, random() * size, 30 + random() * 90, random() < 0.55 ? 'rgba(120,95,65,.07)' : 'rgba(255,255,255,.16)');
      for (let i = 0; i < 26; i += 1) { g.fillStyle = `rgba(90,70,50,${0.015 + random() * 0.035})`; g.fillRect(random() * size, random() * size, 1 + random() * 3, 30 + random() * 120); }
      quarterGrain(g, random, size, 5200, 0.1, 0.14, 2); quarterGrain(h, random, size, 5000, 0.35, 0.3, 3);
    }),
    stone: quarterSurface(THREE, seed + 2, 512, 3.2, (g, h, random, size) => {
      blocks(g, h, random, size, 6, 3, 5, { mortar: '#b7ab95', hue: 39, turn: 6, sat: 24, light: 82, spread: 9 }, 40);
      for (let i = 0; i < 40; i += 1) quarterBlot(g, size, random() * size, random() * size, 20 + random() * 60, 'rgba(110,90,60,.08)');
      quarterGrain(g, random, size, 6000, 0.14, 0.14, 2); quarterGrain(h, random, size, 3000, 0.25, 0.2, 3);
    }),
    brick: quarterSurface(THREE, seed + 3, 512, 2.6, (g, h, random, size) => {
      blocks(g, h, random, size, 20, 6, 4, { mortar: '#d8d0c2', hue: 24, turn: 8, sat: 14, light: 80, spread: 24 }, 6);
      quarterGrain(g, random, size, 7000, 0.18, 0.16, 2);
    }),
    cobble: quarterSurface(THREE, seed + 4, 512, 4.2, (g, h, random, size) => {
      g.fillStyle = '#3b352f'; g.fillRect(0, 0, size, size); h.fillStyle = '#181818'; h.fillRect(0, 0, size, size);
      const rows = 16, high = size / rows;
      for (let r = 0; r < rows; r += 1) {
        let x = random() * 30;
        const start = x;
        while (x < start + size) {
          let wide = 30 + random() * 20;
          if (start + size - x - wide < 24) wide = start + size - x;
          const l = 40 + random() * 22, hue = 22 + random() * 26, sat = 5 + random() * 12, lift = random() * 3;
          for (const at of [x, x - size]) {
            g.fillStyle = `hsl(${hue},${sat}%,${l}%)`; g.beginPath(); g.roundRect(at + 2, r * high + 2 + lift * 0.4, wide - 4, high - 4, 9); g.fill();
            g.fillStyle = 'rgba(255,255,255,.1)'; g.beginPath(); g.roundRect(at + 5, r * high + 4, wide - 12, high * 0.36, 6); g.fill();
            for (let step = 0; step < 4; step += 1) { h.fillStyle = `rgb(${95 + step * 38},${95 + step * 38},${95 + step * 38})`; h.beginPath(); h.roundRect(at + 2 + step * 2.4, r * high + 2 + step * 2.4, wide - 4 - step * 4.8, high - 4 - step * 4.8, 9); h.fill(); }
          }
          x += wide;
        }
      }
      quarterGrain(g, random, size, 8000, 0.22, 0.12, 2); quarterGrain(h, random, size, 2500, 0.25, 0.18, 3);
    }),
    asphalt: quarterSurface(THREE, seed + 5, 512, 1.8, (g, h, random, size) => {
      g.fillStyle = '#5e5e60'; g.fillRect(0, 0, size, size); h.fillStyle = '#808080'; h.fillRect(0, 0, size, size);
      for (let i = 0; i < 26; i += 1) quarterBlot(g, size, random() * size, random() * size, 40 + random() * 100, random() < 0.6 ? 'rgba(20,20,24,.16)' : 'rgba(190,185,175,.09)');
      quarterGrain(g, random, size, 16000, 0.4, 0.22, 2); quarterGrain(h, random, size, 9000, 0.5, 0.5, 2);
    }),
    paving: quarterSurface(THREE, seed + 6, 512, 2.4, (g, h, random, size) => {
      blocks(g, h, random, size, 5, 4, 4, { mortar: '#6d665c', hue: 36, turn: 10, sat: 11, light: 66, spread: 12 }, 30);
      for (let i = 0; i < 90; i += 1) { g.fillStyle = 'rgba(40,35,30,.22)'; g.beginPath(); g.arc(random() * size, random() * size, 1 + random() * 3.5, 0, 7); g.fill(); }
      quarterGrain(g, random, size, 8000, 0.18, 0.14, 2);
    }),
    tile: quarterSurface(THREE, seed + 7, 512, 4, (g, h, random, size) => {
      g.fillStyle = '#d8d0c8'; g.fillRect(0, 0, size, size); h.fillStyle = '#404040'; h.fillRect(0, 0, size, size);
      const rows = 12, per = 12, high = size / rows, wide = size / per;
      for (let r = 0; r <= rows; r += 1) for (let c = -1; c <= per; c += 1) {
        const x = c * wide + (r % 2) * wide / 2, y = r * high - high * 0.3, l = 66 + random() * 30;
        g.fillStyle = `hsl(20,${8 + random() * 10}%,${l}%)`; g.beginPath(); g.roundRect(x + 1.5, y, wide - 3, high * 1.18, [0, 0, wide / 2, wide / 2]); g.fill();
        g.fillStyle = 'rgba(40,20,10,.42)'; g.fillRect(x + 1, y + high * 1.04, wide - 2, high * 0.16);
        const slope = h.createLinearGradient(0, y, 0, y + high * 1.18); slope.addColorStop(0, '#505050'); slope.addColorStop(1, '#e8e8e8');
        h.fillStyle = slope; h.beginPath(); h.roundRect(x + 1.5, y, wide - 3, high * 1.18, [0, 0, wide / 2, wide / 2]); h.fill();
      }
      quarterGrain(g, random, size, 5000, 0.2, 0.15, 3);
    }),
    zinc: quarterSurface(THREE, seed + 8, 512, 3, (g, h, random, size) => {
      g.fillStyle = '#e4e8ea'; g.fillRect(0, 0, size, size); h.fillStyle = '#606060'; h.fillRect(0, 0, size, size);
      for (let i = 0; i < 40; i += 1) quarterBlot(g, size, random() * size, random() * size, 30 + random() * 90, random() < 0.5 ? 'rgba(60,70,80,.12)' : 'rgba(255,255,255,.18)');
      for (let x = 0; x < size; x += 64) { g.fillStyle = 'rgba(20,30,40,.4)'; g.fillRect(x, 0, 3, size); g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(x + 3, 0, 4, size); h.fillStyle = '#f0f0f0'; h.fillRect(x, 0, 8, size); }
      for (let y = 0; y < size; y += 170) { g.fillStyle = 'rgba(20,30,40,.3)'; g.fillRect(0, y, size, 3); h.fillStyle = '#202020'; h.fillRect(0, y, size, 3); }
      quarterGrain(g, random, size, 2500, 0.12, 0.12, 2);
    }),
  };
}

/* Four rooms seen through shop glass, two by two: bread, books, café, clothes and flowers. */
function quarterRooms(random) {
  return quarterCanvas(1024, 1024, (g) => {
    for (let kind = 0; kind < 4; kind += 1) {
      const ox = (kind % 2) * 512, oy = Math.floor(kind / 2) * 512;
      g.save(); g.translate(ox, oy); g.beginPath(); g.rect(0, 0, 512, 512); g.clip();
      const wall = g.createLinearGradient(0, 0, 0, 512);
      const tones = [['#ffdca0', '#8a5426'], ['#e9c58a', '#3f2a1c'], ['#ffc98a', '#5c2c1e'], ['#fff1dc', '#8d7866']][kind];
      wall.addColorStop(0, tones[0]); wall.addColorStop(1, tones[1]); g.fillStyle = wall; g.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 4; i += 1) { const x = 70 + i * 124; const lamp = g.createRadialGradient(x, 50, 3, x, 50, 90); lamp.addColorStop(0, 'rgba(255,248,220,1)'); lamp.addColorStop(0.15, 'rgba(255,220,150,.6)'); lamp.addColorStop(1, 'rgba(255,200,120,0)'); g.fillStyle = lamp; g.fillRect(x - 90, -40, 180, 180); g.fillStyle = '#2b1d14'; g.fillRect(x - 1, 0, 2, 38); }
      if (kind === 0 || kind === 1) for (let row = 130; row < 400; row += 72) {
        g.fillStyle = '#4a2f1c'; g.fillRect(16, row + 50, 480, 9);
        for (let x = 24; x < 486; x += kind ? 12 : 36) {
          if (kind) { g.fillStyle = `hsl(${random() * 360},${30 + random() * 35}%,${25 + random() * 35}%)`; const tall = 30 + random() * 20; g.fillRect(x, row + 50 - tall, 9, tall); }
          else { g.fillStyle = `hsl(${28 + random() * 12},${55 + random() * 20}%,${40 + random() * 20}%)`; g.beginPath(); g.ellipse(x + 12, row + 36, 15, 11 + random() * 6, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(255,235,190,.5)'; g.beginPath(); g.moveTo(x + 6, row + 30); g.lineTo(x + 18, row + 38); g.stroke(); }
        }
      }
      if (kind === 2) {
        g.fillStyle = '#3a2016'; g.fillRect(30, 150, 220, 130);
        for (let i = 0; i < 40; i += 1) { g.fillStyle = `hsl(${random() * 80 + 10},60%,${35 + random() * 30}%)`; g.fillRect(40 + (i % 10) * 20, 165 + Math.floor(i / 10) * 28, 9, 20); }
        for (let i = 0; i < 4; i += 1) { g.fillStyle = 'rgba(255,230,180,.85)'; g.fillRect(290 + (i % 2) * 100, 120 + Math.floor(i / 2) * 90, 70, 62); g.fillStyle = `hsl(${random() * 200},35%,38%)`; g.fillRect(296 + (i % 2) * 100, 126 + Math.floor(i / 2) * 90, 58, 50); }
        for (const x of [90, 250, 420]) { g.fillStyle = '#21130d'; g.beginPath(); g.arc(x - 34, 338, 17, 0, 7); g.fill(); g.fillRect(x - 56, 352, 44, 100); g.fillStyle = '#6b3d22'; g.fillRect(x - 10, 388, 66, 9); g.fillRect(x + 20, 396, 7, 70); }
      }
      if (kind === 3) for (const x of [90, 210, 330, 440]) {
        const hue = random() * 360;
        g.fillStyle = '#d9b99a'; g.beginPath(); g.arc(x, 190, 20, 0, 7); g.fill();
        g.fillStyle = `hsl(${hue},45%,38%)`; g.beginPath(); g.moveTo(x - 24, 214); g.lineTo(x + 24, 214); g.lineTo(x + 42, 370); g.lineTo(x - 42, 370); g.fill();
        g.fillStyle = '#3a2c24'; g.fillRect(x - 3, 370, 6, 80); g.fillRect(x - 24, 446, 48, 7);
      }
      g.fillStyle = 'rgba(30,18,10,.55)'; g.fillRect(0, 462, 512, 50);
      g.restore();
    }
  });
}

/* What shows in the windows upstairs, four side by side: dark glass with a curtain, sheer cloth, a blind, a lamp. */
function quarterPanes(random, lit) {
  return quarterCanvas(512, 192, (g) => {
    for (let i = 0; i < 4; i += 1) {
      g.save(); g.translate(i * 128, 0); g.beginPath(); g.rect(0, 0, 128, 192); g.clip();
      const back = g.createLinearGradient(0, 0, 0, 192);
      if (lit) { back.addColorStop(0, i === 3 ? '#bfd8ff' : '#ffd99a'); back.addColorStop(1, i === 3 ? '#31476e' : '#8a4a1c'); }
      else { back.addColorStop(0, '#5d6f7d'); back.addColorStop(0.5, '#2a343d'); back.addColorStop(1, '#161b20'); }
      g.fillStyle = back; g.fillRect(0, 0, 128, 192);
      const cloth = lit ? ['#ffe9c2', '#fff2d8', '#e0a860', '#c8d4ee'][i] : ['#b9ac97', '#cfcabc', '#8f8a7c', '#3a4650'][i];
      g.fillStyle = cloth;
      if (i === 0) for (const side of [0, 1]) { g.save(); if (side) { g.translate(128, 0); g.scale(-1, 1); } g.beginPath(); g.moveTo(0, 0); g.lineTo(50, 0); g.quadraticCurveTo(40, 80, 14, 110); g.quadraticCurveTo(26, 150, 24, 192); g.lineTo(0, 192); g.fill(); g.restore(); }
      if (i === 1) { g.globalAlpha = 0.75; for (let x = 0; x < 128; x += 14) { g.fillRect(x, 62 + random() * 8, 9, 130); } g.fillRect(0, 62, 128, 8); }
      if (i === 2) { g.fillRect(0, 0, 128, 84); g.fillStyle = 'rgba(0,0,0,.22)'; for (let y = 6; y < 84; y += 9) g.fillRect(0, y, 128, 2); }
      if (i === 3) { g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(70, 96, 36, 96); g.beginPath(); g.arc(88, 86, 16, 0, 7); g.fill(); }
      g.globalAlpha = 1; g.restore();
    }
  });
}

function quarterSigns(names) {
  return quarterCanvas(1024, 64 * names.length, (g) => {
    const fonts = ['600 40px Georgia, serif', 'italic 600 42px "Palatino Linotype", Georgia, serif', '700 36px "Trebuchet MS", sans-serif', '400 42px "Times New Roman", serif'];
    const boards = [['#1f3a2e', '#ead9a8'], ['#232a44', '#f1e3c0'], ['#5a1f24', '#f3e2bd'], ['#f0e7d2', '#3b2a1e'], ['#1c1c1e', '#d9b76a'], ['#2f5560', '#f5ecd6']];
    names.forEach(([name], i) => {
      const [back, ink] = boards[(i * 5 + 1) % boards.length];
      g.fillStyle = back; g.fillRect(0, i * 64, 1024, 64);
      g.strokeStyle = ink; g.globalAlpha = 0.7; g.lineWidth = 3; g.strokeRect(10, i * 64 + 7, 1004, 50); g.globalAlpha = 1;
      g.fillStyle = ink; g.font = fonts[i % fonts.length]; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(i % 2 ? name : name.toUpperCase(), 512, i * 64 + 34, 960);
    });
  });
}

/* A sprig of leaves on nothing, for tree crowns, hedges and flower boxes. */
function quarterLeaves(random) {
  return quarterCanvas(256, 256, (g) => {
    for (let i = 0; i < 150; i += 1) {
      const a = random() * 6.283, r = Math.sqrt(random()) * 108;
      g.save(); g.translate(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); g.rotate(random() * 6.283);
      g.fillStyle = `hsl(${72 + random() * 38},${30 + random() * 24}%,${20 + random() * 32}%)`;
      g.beginPath(); g.moveTo(-17, 0); g.quadraticCurveTo(0, -11, 19, 0); g.quadraticCurveTo(0, 11, -17, 0); g.fill();
      g.strokeStyle = 'rgba(230,255,170,.3)'; g.beginPath(); g.moveTo(-14, 0); g.lineTo(15, 0); g.stroke();
      g.restore();
    }
  });
}

const quarterGlowPicture = () => quarterCanvas(128, 128, (g) => {
  const fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, 'rgba(255,255,255,1)'); fade.addColorStop(0.25, 'rgba(255,255,255,.45)'); fade.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fade; g.fillRect(0, 0, 128, 128);
});

/* ---------------------------------------------------------------- shapes */

/*
 * Triangles gathered into one shape. Points are [right, up, out] in the frame set last (a house front), and are turned
 * into the world as they are added. A face's corners go anticlockwise as seen from its front.
 */
function quarterMesh() {
  const position = [], normal = [], uv = [], colour = [];
  let c = 1, s = 0, ox = 0, oy = 0, oz = 0;
  const world = (p) => [ox + c * p[0] + s * p[2], oy + p[1], oz - s * p[0] + c * p[2]];
  const api = {
    position, normal, uv, colour,
    at(x, y, z, yaw) { ox = x; oy = y; oz = z; c = Math.cos(yaw); s = Math.sin(yaw); return api; },
    tri(p0, p1, p2, tint, t0, t1, t2) {
      const a = world(p0), b = world(p1), d = world(p2);
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz);
      if (len < 1e-9) return api;
      nx /= len; ny /= len; nz /= len;
      // Pictures are laid by the metre: along the face, and up it.
      const flat = Math.abs(ny) > 0.999, ax = flat ? 1 : nz, az = flat ? 0 : -nx, al = Math.hypot(ax, az);
      const lay = (p) => [(p[0] * ax + p[2] * az) / al, flat ? -p[2] : p[1] / Math.max(0.35, Math.sqrt(1 - ny * ny))];
      for (const [p, t] of [[a, t0], [b, t1], [d, t2]]) {
        position.push(p[0], p[1], p[2]); normal.push(nx, ny, nz);
        const l = t || lay(p); uv.push(l[0], l[1]);
        const k = tint.length > 3 ? Math.min(1, 0.6 + (p[1] - tint[3]) * 0.3) : 1;
        colour.push(tint[0] * k, tint[1] * k, tint[2] * k);
      }
      return api;
    },
    quad(p0, p1, p2, p3, tint, t) {
      api.tri(p0, p1, p2, tint, t?.[0], t?.[1], t?.[2]); api.tri(p0, p2, p3, tint, t?.[0], t?.[2], t?.[3]);
      return api;
    },
    /* A block from its corner of least right, up and out. The faces named in skip (f, b, l, r, t, u) are left off. */
    box(u, v, d, w, h, deep, tint, skip = '') {
      const u1 = u + w, v1 = v + h, d1 = d + deep;
      if (!skip.includes('f')) api.quad([u, v, d1], [u1, v, d1], [u1, v1, d1], [u, v1, d1], tint);
      if (!skip.includes('b')) api.quad([u1, v, d], [u, v, d], [u, v1, d], [u1, v1, d], tint);
      if (!skip.includes('l')) api.quad([u, v, d], [u, v, d1], [u, v1, d1], [u, v1, d], tint);
      if (!skip.includes('r')) api.quad([u1, v, d1], [u1, v, d], [u1, v1, d], [u1, v1, d1], tint);
      if (!skip.includes('t')) api.quad([u, v1, d1], [u1, v1, d1], [u1, v1, d], [u, v1, d], tint);
      if (!skip.includes('u')) api.quad([u, v, d], [u1, v, d], [u1, v, d1], [u, v, d1], tint);
      return api;
    },
    /* A round post or pot standing on [u, v, d], from radius a at the foot to b at the top. */
    post(u, v, d, a, b, h, tint, sides = 8) {
      for (let i = 0; i < sides; i += 1) {
        const p = (i / sides) * 6.28318, q = ((i + 1) / sides) * 6.28318;
        const low = (t) => [u + Math.sin(t) * a, v, d + Math.cos(t) * a], high = (t) => [u + Math.sin(t) * b, v + h, d + Math.cos(t) * b];
        api.quad(low(p), low(q), high(q), high(p), tint);
        api.tri([u, v + h, d], high(p), high(q), tint);
      }
      return api;
    },
    /* A rod from one point to another. */
    rod(from, to, r, tint, sides = 5) {
      const dir = [to[0] - from[0], to[1] - from[1], to[2] - from[2]], len = Math.hypot(...dir) || 1;
      const n = dir.map((x) => x / len), help = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      let e = cross(help, n); const el = Math.hypot(...e); e = e.map((x) => x / el);
      const f = cross(n, e);
      const ring = (p, i) => { const t = (i / sides) * 6.28318, cs = Math.cos(t) * r, sn = Math.sin(t) * r; return [p[0] + e[0] * cs + f[0] * sn, p[1] + e[1] * cs + f[1] * sn, p[2] + e[2] * cs + f[2] * sn]; };
      for (let i = 0; i < sides; i += 1) api.quad(ring(from, i), ring(from, i + 1), ring(to, i + 1), ring(to, i), tint);
      return api;
    },
    build(THREE) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
      g.computeBoundingSphere();
      return g;
    },
  };
  return api;
}

/* ---------------------------------------------------------------- parked cars */

/* A supercar.js car taken apart into what it is made of, standing where it stood: paint, matte, metal and glass. */
function quarterCarParts(THREE, car) {
  const parts = {}, v = new THREE.Vector3(), way = new THREE.Matrix3();
  car.updateMatrixWorld(true);
  car.traverse((o) => {
    // Lenses are clear covers over the lamps: nothing to see on a car nobody is driving.
    if (!o.isMesh || o.material.name === 'lens' || o.material.name === 'contact-shadow') return;
    const name = o.material.name;
    const kind = name === 'paint' || name === 'glass' ? name : /^(chrome|rim|mirror|head|disc)/.test(name) ? 'metal' : 'matte';
    const part = parts[kind] || (parts[kind] = { p: [], n: [], c: [] });
    const colour = name === 'paint' || name === 'glass' ? { r: 1, g: 1, b: 1 } : name === 'tail.light' || name === 'amber.light' ? o.material.emissive.clone().multiplyScalar(0.35) : o.material.color;
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry, p = g.attributes.position, n = g.attributes.normal;
    way.getNormalMatrix(o.matrixWorld);
    // A mirrored wheel turns its faces inside out unless two corners change places.
    const order = o.matrixWorld.determinant() < 0 ? [0, 2, 1] : [0, 1, 2];
    for (let i = 0; i + 2 < p.count; i += 3) for (const k of order) {
      v.fromBufferAttribute(p, i + k).applyMatrix4(o.matrixWorld); part.p.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i + k).applyMatrix3(way).normalize(); part.n.push(v.x, v.y, v.z);
      part.c.push(colour.r, colour.g, colour.b);
    }
    if (g !== o.geometry) g.dispose();
  });
  return parts;
}

/* The same shape with far fewer triangles: corners closer than a cell become one, and what collapses is dropped. */
function quarterThin(part, cell) {
  const sums = new Map(), keys = [];
  for (let i = 0; i < part.p.length; i += 3) {
    const key = `${Math.round(part.p[i] / cell)},${Math.round(part.p[i + 1] / cell)},${Math.round(part.p[i + 2] / cell)}`;
    keys.push(key);
    let sum = sums.get(key);
    if (!sum) sums.set(key, (sum = [0, 0, 0, 0]));
    sum[0] += part.p[i]; sum[1] += part.p[i + 1]; sum[2] += part.p[i + 2]; sum[3] += 1;
  }
  const out = { p: [], n: [], c: [] };
  for (let t = 0; t < keys.length; t += 3) {
    if (keys[t] === keys[t + 1] || keys[t + 1] === keys[t + 2] || keys[t] === keys[t + 2]) continue;
    for (let k = t; k < t + 3; k += 1) {
      const sum = sums.get(keys[k]);
      out.p.push(sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3]);
      for (let a = 0; a < 3; a += 1) { out.n.push(part.n[k * 3 + a]); out.c.push(part.c[k * 3 + a]); }
    }
  }
  return out;
}

/* What the district gives up, step by step, to keep its frame rate. */
const QUARTER_LEVELS = [
  { name: 'high', scale: 1, share: 3, far: 80, every: 1, lamps: 5, shadow: 2048, rain: 5000, near: 26, nightShadow: true },
  { name: 'medium', scale: 0.85, share: 4, far: 60, every: 2, lamps: 3, shadow: 1024, rain: 3000, near: 18, nightShadow: false },
  { name: 'low', scale: 0.7, share: 5, far: 45, every: 3, lamps: 2, shadow: 1024, rain: 1800, near: 12, nightShadow: false },
];

/*
 * Watches the time between frames and says when to give something up (1) or take it back (-1). Frames after a change,
 * and pauses such as a hidden tab, are not counted.
 */
function quarterGovernor() {
  let skip = 45, frames = 0, spent = 0, calm = 0, raised = false;
  return {
    rest() { skip = 45; frames = 0; spent = 0; calm = 0; },
    frame(gap, level) {
      if (!(gap > 0 && gap < 250)) return 0;
      if (skip > 0) { skip -= 1; return 0; }
      frames += 1; spent += gap;
      if (spent < 1500 && frames < 90) return 0;
      const each = spent / frames;
      frames = 0; spent = 0;
      if (each > 31 && level < QUARTER_LEVELS.length - 1) { calm = 0; return 1; }
      calm = each < 17.5 ? calm + 1 : 0;
      // Taken back only once, so it never swings to and fro.
      if (calm >= 6 && level > 0 && !raised) { raised = true; calm = 0; return -1; }
      return 0;
    },
  };
}

/* ---------------------------------------------------------------- the district */

/**
 * The whole district in one call, added to the scene with its own sun, sky, fog, reflections and tone mapping.
 * style: 'boulevard' (limestone, zinc mansards, iron balconies), 'oldtown' (painted plaster, clay tiles, shutters) or
 * 'brick'. time: 'day', 'dusk' or 'night' (rain). Returns spawn {x, y, z, yaw} (yaw: forward is sin, cos), streets
 * [{from, to, width}], bounds, collide(position, radius), ground(x, z), update(dt, camera), render(camera),
 * setTime(time), setQuality(name) and dispose(). quality: 'auto' (default) lowers detail when frames run slow; or
 * 'high', 'medium', 'low'.
 */
function cityQuarter(THREE, { scene, renderer, seed = 1, style = 'boulevard', time = 'day', blocks = 3, shadows = true, reflections = true, quality = 'auto' } = {}) {
  const plan = quarterPlan({ seed, style, blocks });
  const look = QUARTER_STYLES[plan.style];
  const random = dice(seed * 13 + 3).next;
  const between = (a, b) => a + random() * (b - a);
  const pick = (list) => list[Math.floor(random() * list.length) % list.length];
  const group = new THREE.Group(); group.name = 'cityQuarter'; scene.add(group);
  const posts = [], lamps = [], trash = [];
  const keep = (thing) => { trash.push(thing); return thing; };
  const shade = new THREE.Color();
  const rgb = (hex, k = 1) => { shade.set(hex); return [shade.r * k, shade.g * k, shade.b * k]; };
  const WHITE = [1, 1, 1];

  /* -------- materials */
  const surfaces = quarterSurfaces(THREE, seed);
  Object.values(surfaces).forEach((s) => { keep(s.map); keep(s.normalMap); });
  const scaled = (surface, metres) => { for (const t of [surface.map, surface.normalMap]) t.repeat.set(1 / metres, 1 / metres); return surface; };
  scaled(surfaces.plaster, 4.5); scaled(surfaces.stone, 3.2); scaled(surfaces.brick, 2); scaled(surfaces.cobble, 2.2); scaled(surfaces.asphalt, 5); scaled(surfaces.paving, 3); scaled(surfaces.tile, 2.6); scaled(surfaces.zinc, 3.2);
  const standard = (options) => keep(new THREE.MeshStandardMaterial({ vertexColors: true, ...options }));
  const surfaced = (surface, options = {}) => standard({ map: surface.map, normalMap: surface.normalMap, roughness: 0.9, ...options });
  const picture = (canvas, colour = true) => keep(quarterTexture(THREE, canvas, colour));
  const rooms = picture(quarterRooms(random));
  const panes = picture(quarterPanes(random, false)), litPanes = picture(quarterPanes(random, true));
  const signs = picture(quarterSigns(QUARTER_SHOPS[plan.style]));
  const leaf = picture(quarterLeaves(random)); leaf.wrapS = leaf.wrapT = THREE.ClampToEdgeWrapping;
  const soft = picture(quarterGlowPicture());
  const M = {
    wall: surfaced(look.brick ? surfaces.brick : surfaces.plaster, { roughness: 0.93 }),
    plaster: surfaced(surfaces.plaster),
    stone: surfaced(surfaces.stone, { roughness: 0.85 }),
    trim: standard({ map: surfaces.plaster.map, roughness: 0.8 }),
    roof: surfaced(look.roofKind === 'zinc' ? surfaces.zinc : surfaces.tile, look.roofKind === 'zinc' ? { roughness: 0.45, metalness: 0.55 } : { roughness: 0.78 }),
    chimney: surfaced(surfaces.brick),
    paint: standard({ roughness: 0.55 }),
    iron: standard({ roughness: 0.42, metalness: 0.65 }),
    cloth: standard({ roughness: 0.95, side: THREE.DoubleSide }),
    cobble: surfaced(surfaces.cobble, { roughness: 0.82 }),
    asphalt: surfaced(surfaces.asphalt, { roughness: 0.9 }),
    paving: surfaced(surfaces.paving, { roughness: 0.86 }),
    kerb: surfaced(surfaces.stone, { roughness: 0.75 }),
    mark: standard({ roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2 }),
    room: standard({ color: '#241a14', emissive: '#ffffff', emissiveMap: rooms, emissiveIntensity: 0.4, roughness: 1, vertexColors: false }),
    glow: standard({ color: '#3a3026', emissive: '#ffffff', emissiveIntensity: 0.4, roughness: 0.8 }),
    shopGlass: keep(new THREE.MeshStandardMaterial({ color: '#8fa6b4', roughness: 0.03, metalness: 0.95, transparent: true, opacity: 0.2, depthWrite: false, envMapIntensity: 1.6 })),
    glass: keep(new THREE.MeshStandardMaterial({ color: '#c3d2dc', map: panes, roughness: 0.06, metalness: 0.55, envMapIntensity: 1.7 })),
    litGlass: keep(new THREE.MeshStandardMaterial({ color: '#8fa0ad', map: panes, roughness: 0.08, metalness: 0.3, emissive: '#ffffff', emissiveMap: litPanes, emissiveIntensity: 0, envMapIntensity: 1.1 })),
    sign: keep(new THREE.MeshStandardMaterial({ map: signs, roughness: 0.6, emissive: '#ffffff', emissiveMap: signs, emissiveIntensity: 0 })),
    leaf: keep(new THREE.MeshStandardMaterial({ map: leaf, alphaTest: 0.45, roughness: 0.85, side: THREE.DoubleSide, vertexColors: true })),
    lantern: keep(new THREE.MeshStandardMaterial({ color: '#d8d0b8', emissive: '#ffb45a', emissiveIntensity: 0, roughness: 0.2, vertexColors: true })),
    water: keep(new THREE.MeshStandardMaterial({ color: '#2e5d63', roughness: 0.04, metalness: 0.7, envMapIntensity: 1.5, normalMap: surfaces.asphalt.normalMap, normalScale: new THREE.Vector2(0.18, 0.18) })),
  };
  const NO_SHADOW = new Set(['room', 'shopGlass', 'glass', 'litGlass', 'sign', 'cobble', 'asphalt', 'paving', 'mark', 'water']);

  /* -------- merged shapes, a quarter of the district each so that what is behind the camera is not drawn */
  const meshes = new Map();
  let part = 0, frame = [0, 0, 0, 0];
  const M_ = (key) => {
    const id = `${key}|${part}`;
    let mesh = meshes.get(id);
    if (!mesh) { mesh = quarterMesh(); meshes.set(id, mesh); }
    return mesh.at(frame[0], frame[1], frame[2], frame[3]);
  };
  const third = (v, half) => Math.max(0, Math.min(2, Math.floor((v / half + 1) * 1.5)));
  const place = (x, z, yaw, y = 0) => { frame = [x, y, z, yaw]; part = third(x, plan.half.x) + third(z, plan.half.z) * 3; };
  const toWorld = (u, v, d) => { const c = Math.cos(frame[3]), s = Math.sin(frame[3]); return [frame[0] + c * u + s * d, frame[1] + v, frame[2] - s * u + c * d]; };

  /* -------- kits drawn many times */
  const kits = new Map();
  const kit = (name, parts) => kits.set(name, { parts, at: new Map() });
  const shape = (draw) => { const mesh = quarterMesh(); draw(mesh); return keep(mesh.build(THREE)); };
  const put = (name, u, v, d, { sx = 1, sy = 1, sz = 1, turn = 0, tint = null } = {}) => {
    const list = kits.get(name).at;
    let here = list.get(part);
    if (!here) { here = []; list.set(part, here); }
    const [x, y, z] = toWorld(u, v, d);
    here.push({ x, y, z, yaw: frame[3] + turn, sx, sy, sz, tint });
  };
  /* A window one metre wide and one high, its foot at 0: the frame and bars. It is stretched to the opening. */
  const windowFrame = (bars) => shape((m) => {
    m.box(-0.5, 0, -0.03, 0.07, 1, 0.08, WHITE, 'b'); m.box(0.43, 0, -0.03, 0.07, 1, 0.08, WHITE, 'b');
    m.box(-0.43, 0.945, -0.03, 0.86, 0.055, 0.08, WHITE, 'blr'); m.box(-0.43, 0, -0.03, 0.86, 0.065, 0.09, WHITE, 'blr');
    m.box(-0.03, 0.065, -0.025, 0.06, 0.88, 0.06, WHITE, 'btu');
    for (const h of bars) m.box(-0.43, h, -0.025, 0.86, 0.025, 0.045, WHITE, 'blr');
  });
  const pane = (i) => shape((m) => m.quad([-0.5, 0, -0.02], [0.5, 0, -0.02], [0.5, 1, -0.02], [-0.5, 1, -0.02], WHITE, [[i / 4, 0], [(i + 1) / 4, 0], [(i + 1) / 4, 1], [i / 4, 1]]));
  kit('frame', [[windowFrame([0.36, 0.68]), M.paint, true]]);
  kit('sash', [[windowFrame([0.5, 0.75]), M.paint, true]]);
  for (let i = 0; i < 4; i += 1) kit(`glass${i}`, [[pane(i), M.glass]]);
  for (let i = 0; i < 2; i += 1) kit(`lit${i}`, [[pane(i), M.litGlass]]);
  const shutter = (m) => {
    m.box(-0.5, 0, 0, 0.1, 1, 0.05, WHITE, 'b'); m.box(0.4, 0, 0, 0.1, 1, 0.05, WHITE, 'b');
    for (const y of [0, 0.47, 0.94]) m.box(-0.4, y, 0, 0.8, 0.06, 0.05, WHITE, 'blr');
    for (let y = 0.085; y < 0.92; y += 0.065) if (Math.abs(y - 0.49) > 0.05) m.quad([-0.4, y, 0.042], [0.4, y, 0.042], [0.4, y + 0.05, 0.008], [-0.4, y + 0.05, 0.008], WHITE);
    m.quad([-0.4, 0.04, 0.004], [0.4, 0.04, 0.004], [0.4, 0.96, 0.004], [-0.4, 0.96, 0.004], [0.45, 0.45, 0.45]);
  };
  kit('shutter', [[shape(shutter), M.paint, true]]);
  const ink = rgb('#20242a');
  /* One metre of wrought railing, a metre high: rails, flat bars and two scrolls, seen from both sides. */
  const wrought = standard({ roughness: 0.42, metalness: 0.65, side: THREE.DoubleSide });
  kit('rail', [[shape((m) => {
    m.box(-0.5, 0.96, -0.025, 1, 0.045, 0.06, ink, 'blr'); m.box(-0.5, 0.8, 0, 1, 0.022, 0.012, ink, 'blr'); m.box(-0.5, 0.08, 0, 1, 0.03, 0.012, ink, 'blr');
    for (let i = 0; i < 8; i += 1) { const u = -0.437 + i * 0.125; m.quad([u - 0.009, 0, 0], [u + 0.009, 0, 0], [u + 0.009, 0.96, 0], [u - 0.009, 0.96, 0], ink); }
    for (const u of [-0.25, 0.25]) { let was = null; for (let i = 0; i <= 11; i += 1) { const t = i / 11 * 10, r = 0.022 + i / 11 * 0.085, at = (k) => [u + Math.cos(t) * k, 0.45 + Math.sin(t) * k * 1.6, 0.004], now = [at(r - 0.008), at(r + 0.008)]; if (was) m.quad(was[0], was[1], now[1], now[0], ink); was = now; } }
  }), wrought]]);
  /* Crossed sprigs filling a ball, lit as a ball. */
  const bush = (many, rx, ry, size, tint, clumps = 0) => {
    const mesh = quarterMesh();
    // A crown is several clumps with sky between them, not one ball.
    const heads = Array.from({ length: clumps }, (_, i) => { const a = i * 2.4, h = -0.6 + (i / Math.max(1, clumps - 1)) * 1.35; const r = 0.66 * Math.sqrt(Math.max(0.1, 1 - h * h * 0.8)); return [Math.cos(a) * r * rx, h * ry, Math.sin(a) * r * rx]; });
    for (let i = 0; i < many; i += 1) {
      const a = random() * 6.283, h = random() * 2 - 1, r = Math.sqrt(1 - h * h) * (0.45 + random() * 0.55);
      const head = clumps ? heads[i % clumps] : [0, 0, 0], k = clumps ? 0.46 : 1;
      const c = [head[0] + Math.cos(a) * r * rx * k, head[1] + h * ry * (0.5 + random() * 0.5) * k, head[2] + Math.sin(a) * r * rx * k];
      const t = random() * 6.283, s = size * between(0.7, 1.25), lean = between(-0.8, 0.8);
      const ex = [Math.cos(t) * s, 0, Math.sin(t) * s], ey = [-Math.sin(t) * Math.sin(lean) * s, Math.cos(lean) * s, Math.cos(t) * Math.sin(lean) * s];
      const corner = (i1, i2) => [c[0] + ex[0] * i1 + ey[0] * i2, c[1] + ex[1] * i1 + ey[1] * i2, c[2] + ex[2] * i1 + ey[2] * i2];
      const light = 0.62 + (h + 1) * 0.26 + random() * 0.14, start = mesh.normal.length;
      mesh.quad(corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1), [tint[0] * light, tint[1] * light, tint[2] * light], [[0, 0], [1, 0], [1, 1], [0, 1]]);
      for (let k = start; k < mesh.normal.length; k += 3) {
        const x = mesh.position[k] / rx, y = mesh.position[k + 1] / ry + 0.35, z = mesh.position[k + 2] / rx, l = Math.hypot(x, y, z) || 1;
        mesh.normal[k] = x / l; mesh.normal[k + 1] = y / l; mesh.normal[k + 2] = z / l;
      }
    }
    return keep(mesh.build(THREE));
  };
  kit('sprigs', [[bush(13, 0.5, 0.2, 0.2, rgb('#cfd8b4')), M.leaf, true]]);
  kit('crown', [[bush(520, 2.2, 1.95, 0.33, rgb('#cdd8ae'), 9), M.leaf, true]]);
  kit('topiary', [[bush(60, 0.42, 0.55, 0.22, rgb('#b4c89c')), M.leaf, true]]);
  const bark = rgb('#4a3b2e');
  kit('trunk', [[shape((m) => {
    m.post(0, 0, 0, 0.2, 0.13, 2.7, bark, 9);
    for (const [x, y, z] of [[0.9, 4.2, 0.2], [-0.8, 4.1, 0.5], [0.1, 4.5, -0.9], [0.1, 5, 0.2]]) m.rod([0, 2.5, 0], [x, y, z], 0.065, bark, 6);
    for (let i = 0; i < 20; i += 1) { const a = i / 20 * 6.283; m.box(Math.cos(a) * 0.66 - 0.07, 0, Math.sin(a) * 0.66 - 0.07, 0.14, 0.025, 0.14, ink, 'u'); }
  }), M.paint]]);
  /* A street lantern: a fluted foot, a slim post and a glazed head. */
  kit('lamp', [
    [shape((m) => {
      m.post(0, 0, 0, 0.19, 0.16, 0.18, ink, 10); m.post(0, 0.18, 0, 0.13, 0.085, 0.6, ink, 10); m.post(0, 0.78, 0, 0.1, 0.1, 0.07, ink, 10);
      m.post(0, 0.85, 0, 0.062, 0.042, 2.55, ink, 8); m.post(0, 3.4, 0, 0.09, 0.12, 0.09, ink, 8);
      for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) m.rod([x * 0.105, 3.49, z * 0.105], [x * 0.185, 3.98, z * 0.185], 0.014, ink, 4);
      m.post(0, 3.98, 0, 0.3, 0.07, 0.2, ink, 4); m.post(0, 4.18, 0, 0.06, 0.012, 0.16, ink, 6);
    }), M.iron],
    [shape((m) => m.post(0, 3.5, 0, 0.14, 0.24, 0.47, WHITE, 4)), M.lantern],
  ]);
  kit('wallLamp', [
    [shape((m) => { m.rod([0, 0.35, 0], [0, 0.45, 0.4], 0.018, ink); m.rod([0, 0.1, 0], [0, 0.4, 0.3], 0.012, ink); m.post(0, 0.3, 0.42, 0.14, 0.03, 0.1, ink, 4); m.box(-0.06, 0.2, -0.0, 0.12, 0.3, 0.03, ink, 'b'); }), M.iron],
    [shape((m) => m.post(0, 0.04, 0.42, 0.06, 0.11, 0.26, WHITE, 4)), M.lantern],
  ]);
  kit('pot', [[shape((m) => { m.post(0, 0, 0, 0.11, 0.09, 0.34, rgb('#b5623f'), 5); }), M.paint]]);
  kit('bollard', [[shape((m) => { m.post(0, 0, 0, 0.09, 0.065, 0.82, ink, 9); m.post(0, 0.82, 0, 0.09, 0.09, 0.04, ink, 9); m.post(0, 0.86, 0, 0.07, 0.02, 0.08, ink, 9); }), M.iron]]);
  const wood = rgb('#8a5a34');
  kit('bench', [[shape((m) => {
    for (let i = 0; i < 4; i += 1) m.box(-0.9, 0.44, -0.24 + i * 0.13, 1.8, 0.035, 0.1, wood);
    for (let i = 0; i < 3; i += 1) m.box(-0.9, 0.6 + i * 0.14, -0.3 - i * 0.03, 1.8, 0.1, 0.03, wood);
    for (const u of [-0.82, 0, 0.82]) { m.rod([u, 0, 0.14], [u, 0.45, 0.14], 0.028, ink); m.rod([u, 0, -0.34], [u, 0.45, -0.22], 0.028, ink); m.rod([u, 0.43, -0.24], [u, 0.98, -0.36], 0.024, ink); m.rod([u, 0.44, -0.26], [u, 0.44, 0.18], 0.024, ink); }
  }), M.paint]]);
  kit('bin', [[shape((m) => { m.post(0, 0, 0, 0.23, 0.26, 0.9, rgb('#24392f'), 12); for (const y of [0.12, 0.74]) m.post(0, y, 0, 0.275, 0.275, 0.05, ink, 12); m.post(0, 0.9, 0, 0.28, 0.2, 0.08, ink, 12); }), M.iron]]);
  kit('table', [
    [shape((m) => {
      m.post(0, 0, 0, 0.22, 0.04, 0.05, ink); m.post(0, 0.05, 0, 0.028, 0.028, 0.68, ink, 6); m.post(0, 0.73, 0, 0.36, 0.36, 0.025, rgb('#d9d4c8'), 16);
      m.post(0.08, 0.755, 0.05, 0.035, 0.045, 0.085, rgb('#f2eee4'), 8); m.post(-0.1, 0.755, -0.08, 0.03, 0.03, 0.14, rgb('#7fa08a'), 6);
      for (const side of [-1, 1]) {
        const u = side * 0.68;
        m.box(u - 0.2, 0.44, -0.2, 0.4, 0.035, 0.4, wood);
        for (const a of [-0.17, 0.17]) for (const b of [-0.17, 0.17]) m.rod([u + a, 0, b], [u + a * 0.85, 0.44, b * 0.85], 0.015, ink, 4);
        for (const b of [-0.16, 0.16]) m.rod([u + side * 0.17, 0.44, b], [u + side * 0.23, 0.92, b], 0.015, ink, 4);
        m.box(u + side * 0.2 - 0.015, 0.7, -0.19, 0.03, 0.18, 0.38, wood);
      }
    }), M.paint],
  ]);
  kit('umbrella', [[shape((m) => {
    m.post(0, 0, 0, 0.025, 0.025, 2.45, rgb('#b9a27a'), 6);
    for (let i = 0; i < 8; i += 1) {
      const a = i / 8 * 6.283, b = (i + 1) / 8 * 6.283, at = (t, r, y) => [Math.cos(t) * r, y, Math.sin(t) * r], tone = i % 2 ? WHITE : [0.82, 0.82, 0.82];
      m.tri([0, 2.55, 0], at(b, 1.3, 2.08), at(a, 1.3, 2.08), tone); m.quad(at(b, 1.3, 2.08), at(b, 1.31, 1.9), at(a, 1.31, 1.9), at(a, 1.3, 2.08), tone);
    }
  }), M.cloth, true]]);
  kit('planter', [[shape((m) => { m.box(-0.34, 0, -0.34, 0.68, 0.55, 0.68, rgb('#8b8174')); m.box(-0.39, 0.5, -0.39, 0.78, 0.1, 0.78, rgb('#a39886')); }), M.paint]]);
  kit('bicycle', [[shape((m) => {
    const hoop = (u, r) => { for (let i = 0; i < 18; i += 1) { const a = i / 18 * 6.283, b = (i + 1) / 18 * 6.283; m.rod([u + Math.cos(a) * r, 0.34 + Math.sin(a) * r, 0], [u + Math.cos(b) * r, 0.34 + Math.sin(b) * r, 0], 0.022, rgb('#17181a'), 4); if (!(i % 2)) m.rod([u, 0.34, 0], [u + Math.cos(a) * r, 0.34 + Math.sin(a) * r, 0], 0.004, rgb('#9aa0a4'), 3); } };
    hoop(-0.55, 0.32); hoop(0.55, 0.32);
    const tube = (a, b) => m.rod([a[0], a[1], 0], [b[0], b[1], 0], 0.019, WHITE, 5);
    tube([-0.55, 0.34], [-0.08, 0.3]); tube([-0.08, 0.3], [-0.22, 0.82]); tube([-0.55, 0.34], [-0.21, 0.78]); tube([-0.21, 0.76], [0.36, 0.78]); tube([-0.08, 0.3], [0.38, 0.72]); tube([0.55, 0.34], [0.34, 0.92]);
    m.box(-0.34, 0.86, -0.055, 0.24, 0.05, 0.11, rgb('#3b2417')); m.rod([0.34, 0.92, -0.24], [0.34, 0.92, 0.24], 0.016, ink); m.box(0.44, 0.66, -0.15, 0.28, 0.2, 0.3, rgb('#a57a48'));
  }), M.paint, true]]);

  const contact = keep(new THREE.MeshBasicMaterial({ map: soft, color: '#000000', transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
  kit('underCar', [[keep(new THREE.PlaneGeometry(5.6, 3.1).rotateX(-Math.PI / 2).translate(0, 0.022, 0)), contact]]);

  /* -------- walls with holes in them */
  /* A flat wall from u0..u1, v0..v1 with holes [u, v, wide, high] (sorted, all of one height and level), and the reveals. */
  const pierced = (key, u0, u1, v0, v1, holes, tint, deep = 0.24, inner = tint) => {
    const m = M_(key), face = (a, b, c, d) => { if (c - a > 0.005 && d - b > 0.005) m.quad([a, b, 0], [c, b, 0], [c, d, 0], [a, d, 0], tint); };
    if (!holes.length) { face(u0, v0, u1, v1); return; }
    const low = holes[0][1], high = low + holes[0][3];
    face(u0, v0, u1, low); face(u0, high, u1, v1);
    let at = u0;
    for (const [a, , w] of holes) { face(at, low, a, high); at = a + w; }
    face(at, low, u1, high);
    const dim = [inner[0] * 0.72, inner[1] * 0.72, inner[2] * 0.72];
    for (const [a, b, w, h] of holes) {
      const c = a + w, t = b + h, R = -deep;
      m.quad([a, b, 0], [a, b, R], [a, t, R], [a, t, 0], dim);
      m.quad([c, b, R], [c, b, 0], [c, t, 0], [c, t, R], dim);
      m.quad([a, b, 0], [c, b, 0], [c, b, R], [a, b, R], inner);
      m.quad([a, t, R], [c, t, R], [c, t, 0], [a, t, 0], [dim[0] * 0.8, dim[1] * 0.8, dim[2] * 0.8]);
    }
  };
  const windowAt = (lot, u, v, w, h, deep, dark = false) => {
    put(lot.sash ? 'sash' : 'frame', u, v, -deep + 0.05, { sx: w, sy: h, tint: lot.frame });
    const i = Math.floor(random() * 4), bright = !dark && random() < 0.38;
    put(bright ? `lit${i % 2}` : `glass${i}`, u, v, -deep + 0.03, { sx: w, sy: h });
  };
  const railing = (u0, u1, v, d, tall = 1) => {
    const n = Math.max(1, Math.round(u1 - u0)), wide = (u1 - u0) / n;
    for (let i = 0; i < n; i += 1) put('rail', u0 + (i + 0.5) * wide, v, d, { sx: wide, sy: tall });
  };
  const balcony = (lot, u0, u1, v, out) => {
    const stone = M_('trim'), tint = rgb(lot.trim);
    stone.box(u0, v - 0.14, -0.02, u1 - u0, 0.14, out, tint, 'b');
    stone.box(u0 + 0.04, v - 0.2, -0.02, u1 - u0 - 0.08, 0.06, out - 0.08, rgb(lot.trim, 0.8), 'bt');
    const n = Math.max(2, Math.ceil((u1 - u0) / 1.9) + 1);
    for (let i = 0; i < n; i += 1) {
      const u = u0 + 0.14 + (i / (n - 1)) * (u1 - u0 - 0.42);
      stone.box(u, v - 0.3, 0, 0.14, 0.1, out * 0.66, tint, 'bt'); stone.box(u, v - 0.52, 0, 0.14, 0.22, out * 0.33, tint, 'bt');
    }
    railing(u0 + 0.03, u1 - 0.03, v, out - 0.07);
    for (const u of [u0 + 0.04, u1 - 0.04]) { M_('iron').box(u - 0.015, v + 0.96, 0, 0.03, 0.045, out - 0.07, ink); for (let d = 0.12; d < out - 0.1; d += 0.13) M_('iron').box(u - 0.008, v, d, 0.016, 0.96, 0.016, ink, 'tu'); }
  };
  /* The upper floors of one face: wall, windows and what hangs about them. */
  const upper = (lot, width, front) => {
    const tint = rgb(lot.wall), trim = rgb(lot.trim);
    const many = Math.max(1, Math.floor((width - 0.5) / lot.bay)), bay = (width - 0.5) / many;
    const french = lot.balcony < (plan.style === 'boulevard' ? 0.85 : 0.35);
    for (let floor = 0; floor < lot.floors; floor += 1) {
      const v0 = QUARTER_GROUND + floor * lot.floorHigh, v1 = v0 + lot.floorHigh;
      const continuous = front && plan.style === 'boulevard' && (floor === 1 || floor === lot.floors - 1) && lot.floors > 3;
      const small = front && !continuous && french && plan.style !== 'boulevard' && floor === 1 && many > 1;
      const tall = continuous || small;
      const w = Math.min(1.25, bay * 0.58), h = tall ? lot.floorHigh - 0.62 : Math.min(1.85, lot.floorHigh - 1.3), foot = v0 + (tall ? 0.06 : 0.9);
      const holes = [];
      for (let i = 0; i < many; i += 1) holes.push([0.25 + bay * (i + 0.5) - w / 2, foot, w, h]);
      pierced(floor === 0 && lot.stone ? 'stone' : 'wall', 0, width, v0, v1, holes, floor === 0 && lot.stone ? rgb(lot.trim, 0.95) : tint);
      for (let i = 0; i < many; i += 1) {
        const u = 0.25 + bay * (i + 0.5), m = M_('trim');
        windowAt(lot, u, foot, w, h, 0.24);
        // The stone round the opening: jambs, a head (hooded or gabled on the chief floor) and a sill.
        m.box(u - w / 2 - 0.12, foot, 0, 0.12, h, 0.045, trim, 'btu'); m.box(u + w / 2, foot, 0, 0.12, h, 0.045, trim, 'btu');
        m.box(u - w / 2 - 0.16, foot + h, 0, w + 0.32, 0.15, 0.075, trim, 'b');
        if (floor === 1 && plan.style !== 'brick') {
          m.box(u - w / 2 - 0.22, foot + h + 0.21, 0, w + 0.44, 0.07, 0.17, trim, 'b');
          if (lot.seed % 3 === 0) { const l = u - w / 2 - 0.22, r = u + w / 2 + 0.22, y = foot + h + 0.28; m.tri([l, y, 0.12], [r, y, 0.12], [u, y + 0.3, 0.12], trim); m.quad([l, y, 0.12], [u, y + 0.3, 0.12], [u, y + 0.3, 0], [l, y, 0], trim); m.quad([u, y + 0.3, 0.12], [r, y, 0.12], [r, y, 0], [u, y + 0.3, 0], trim); }
        } else if (floor === 0) m.box(u - 0.09, foot + h + 0.02, 0, 0.18, 0.22, 0.11, trim, 'b');
        if (!tall) { m.box(u - w / 2 - 0.16, foot - 0.09, -0.2, w + 0.32, 0.09, 0.34, trim, 'b'); m.box(u - w / 2 - 0.1, foot - 0.15, 0, w + 0.2, 0.06, 0.07, rgb(lot.trim, 0.8), 'b'); }
        else if (!continuous && !small) railing(u - w / 2, u + w / 2, foot, -0.04);
        if (lot.shutters && !tall && bay - w > 0.62) {
          const closed = random() < 0.08, sw = w / 2;
          for (const side of [-1, 1]) {
            if (closed) put('shutter', u + side * w / 4, foot, -0.12, { sx: sw, sy: h, tint: lot.shutter });
            else { const turn = between(0.04, 0.3); put('shutter', u + side * (w / 2 + 0.02 + Math.cos(turn) * sw / 2), foot, 0.055 + Math.sin(turn) * sw / 2, { sx: sw, sy: h, turn: -side * turn, tint: lot.shutter }); }
          }
        }
        if (lot.flowers && !tall && floor < 3 && random() < 0.6) {
          M_('paint').box(u - w / 2 + 0.03, foot - 0.01, 0.08, w - 0.06, 0.15, 0.17, rgb('#5d3b29'));
          for (let k = 0; k < 2; k += 1) put('sprigs', u + (k - 0.5) * w * 0.46, foot + 0.2, 0.17, { sx: w * 0.55, tint: '#ffffff' });
          for (let k = 0; k < 9; k += 1) M_('paint').box(u - w / 2 + 0.08 + random() * (w - 0.2), foot + 0.18 + random() * 0.17, 0.2 + random() * 0.1, 0.055, 0.055, 0.04, rgb(['#d8323f', '#e8667a', '#f2b134'][lot.seed % 3]), 'b');
        }
        if (small && i % 2 === 0) balcony(lot, u - w / 2 - 0.28, u + w / 2 + 0.28, v0 + 0.06, 0.6);
      }
      if (continuous) balcony(lot, 0.18, width - 0.18, v0 + 0.06, 0.66);
      // A band of stone between floors.
      if (floor > 0 && !continuous && lot.seed % 2) M_('trim').box(0, v0 - 0.07, 0, width, 0.12, 0.06, trim, 'b');
    }
    // The cornice under the roof: mouldings stepping out, with small blocks beneath.
    const m = M_('trim'), top = lot.height;
    m.box(0, top - 0.34, 0, width, 0.14, 0.09, trim, 'b'); m.box(-0.02, top - 0.1, 0, width + 0.04, 0.1, 0.3, trim, 'b'); m.box(-0.04, top, 0, width + 0.08, 0.09, 0.4, trim, 'b');
    for (let u = 0.12; u < width - 0.16; u += 0.46) m.box(u, top - 0.2, 0, 0.15, 0.1, 0.2, trim, 'bt');
  };

  /* -------- the foot of a house: shops with rooms behind the glass, or a door and barred windows */
  const awningTones = ['#8e2f2a', '#274a3a', '#2c3f63', '#b8862f', '#5b2f4a', '#3d5a60'];
  const doorway = (lot, u, w, high) => {
    const m = M_('paint'), tint = rgb(lot.door), back = -0.34;
    for (const side of [0, 1]) {
      const a = u - w / 2 + side * w / 2;
      m.box(a + 0.01, QUARTER_KERB, back - 0.04, w / 2 - 0.02, high - 0.62, 0.06, tint, 'b');
      for (const [y, h] of [[0.34, 0.6], [1.06, 0.95]]) { m.box(a + 0.1, QUARTER_KERB + y, back + 0.02, w / 2 - 0.2, h, 0.025, rgb(lot.door, 0.72), 'b'); m.box(a + 0.15, QUARTER_KERB + y + 0.05, back + 0.045, w / 2 - 0.3, h - 0.1, 0.012, rgb(lot.door, 1.25), 'b'); }
      M_('iron').post(u + (side - 0.5) * 0.14, 1.15, back + 0.07, 0.035, 0.035, 0.07, rgb('#d8b45a'), 8);
    }
    m.box(u - w / 2, high - 0.48, back - 0.02, w, 0.08, 0.1, rgb(lot.trim), 'b');
    put('glass2', u, high - 0.4, back, { sx: w - 0.06, sy: 0.4 });
    M_('kerb').box(u - w / 2 - 0.08, 0, back, w + 0.16, QUARTER_KERB + 0.04, 0.62, rgb('#cfc8bb'), 'bu');
  };
  const ground = (lot, width, front) => {
    const stone = lot.stone, key = stone ? 'stone' : 'wall', tint = stone ? rgb(lot.trim, 0.93) : rgb(lot.wall, 0.86);
    const low = [tint[0], tint[1], tint[2], 0];
    const m = M_('trim'), trim = rgb(lot.trim);
    const shop = front && lot.shop;
    if (shop) {
      const names = QUARTER_SHOPS[plan.style], kind = names[lot.sign][1];
      const u0 = 0.38, u1 = width - 0.38, door = 1.15, doorFirst = lot.seed % 2 === 0;
      const d0 = doorFirst ? u0 : u1 - door, w0 = doorFirst ? u0 + door + 0.14 : u0, w1 = doorFirst ? u1 : u1 - door - 0.14;
      // The wall round one wide opening, then the woodwork set into it.
      const wall = M_(key);
      for (const [a, b] of [[0, u0], [u1, width]]) wall.quad([a, 0, 0], [b, 0, 0], [b, 3.1, 0], [a, 3.1, 0], low);
      wall.quad([0, 3.1, 0], [width, 3.1, 0], [width, QUARTER_GROUND, 0], [0, QUARTER_GROUND, 0], tint);
      for (const [a, turn] of [[u0, 1], [u1, -1]]) wall.quad([a, 0, turn > 0 ? 0 : -0.3], [a, 0, turn > 0 ? -0.3 : 0], [a, 3.1, turn > 0 ? -0.3 : 0], [a, 3.1, turn > 0 ? 0 : -0.3], rgb(lot.trim, 0.6));
      const paint = M_('paint'), wood = rgb(lot.door), deep = -0.28;
      paint.box(w0, QUARTER_KERB, deep, w1 - w0, 0.42, 0.1, wood, 'b');
      for (let u = w0 + 0.12; u < w1 - 0.5; u += 0.72) paint.box(u, QUARTER_KERB + 0.09, deep + 0.1, 0.56, 0.24, 0.015, rgb(lot.door, 0.72), 'b');
      const leaves = Math.max(1, Math.round((w1 - w0) / 1.5)), lw = (w1 - w0) / leaves;
      for (let i = 0; i <= leaves; i += 1) paint.box(Math.min(w1 - 0.07, Math.max(w0, w0 + i * lw - 0.035)), 0.56, deep, 0.07, 2.5, 0.09, wood, 'b');
      paint.box(w0, 2.5, deep, w1 - w0, 0.07, 0.08, wood, 'b'); paint.box(w0, 3.02, deep, w1 - w0, 0.08, 0.12, wood, 'b'); paint.box(w0, 0.54, deep, w1 - w0, 0.06, 0.12, wood, 'b');
      M_('shopGlass').quad([w0, 0.6, deep + 0.02], [w1, 0.6, deep + 0.02], [w1, 3.02, deep + 0.02], [w0, 3.02, deep + 0.02], WHITE);
      // The door, glazed, with its step.
      for (const [a, w] of [[d0, 0.11], [d0 + door - 0.11, 0.11]]) paint.box(a, QUARTER_KERB, deep - 0.14, w, 2.96, 0.09, wood, 'b');
      paint.box(d0, QUARTER_KERB, deep - 0.14, door, 0.62, 0.07, wood, 'b'); paint.box(d0, 2.34, deep - 0.14, door, 0.1, 0.07, wood, 'b'); paint.box(d0, 3, deep - 0.14, door, 0.1, 0.09, wood, 'b');
      M_('shopGlass').quad([d0 + 0.11, 0.76, deep - 0.1], [d0 + door - 0.11, 0.76, deep - 0.1], [d0 + door - 0.11, 2.34, deep - 0.1], [d0 + 0.11, 2.34, deep - 0.1], WHITE);
      M_('iron').box(d0 + (doorFirst ? door - 0.24 : 0.17), 1.1, deep - 0.05, 0.035, 0.45, 0.05, rgb('#d8b45a'));
      M_('kerb').box(d0 - 0.04, 0, -0.55, door + 0.08, QUARTER_KERB + 0.03, 0.56, rgb('#d5cec0'), 'bu');
      // The room: back and side walls, floor and ceiling, lit from within, with goods standing in the window.
      const room = M_('room'), a = u0, b = u1, back = -2.5, col = (kind % 2) * 0.5, rowAt = kind < 2 ? 0.5 : 0;
      const t = (u, v) => [col + u * 0.5, rowAt + v * 0.5];
      room.quad([a, 0.14, back], [b, 0.14, back], [b, 3.1, back], [a, 3.1, back], WHITE, [t(0, 0), t(1, 0), t(1, 1), t(0, 1)]);
      room.quad([a, 0.14, -0.3], [a, 0.14, back], [a, 3.1, back], [a, 3.1, -0.3], WHITE, [t(0, 0), t(0.25, 0), t(0.25, 1), t(0, 1)]);
      room.quad([b, 0.14, back], [b, 0.14, -0.3], [b, 3.1, -0.3], [b, 3.1, back], WHITE, [t(0.75, 0), t(1, 0), t(1, 1), t(0.75, 1)]);
      room.quad([a, 3.1, back], [a, 3.1, -0.3], [b, 3.1, -0.3], [b, 3.1, back], WHITE, [t(0.1, 0.9), t(0.1, 0.99), t(0.9, 0.99), t(0.9, 0.9)]);
      room.quad([a, 0.15, -0.3], [b, 0.15, -0.3], [b, 0.15, back], [a, 0.15, back], WHITE, [t(0.1, 0), t(0.9, 0), t(0.9, 0.08), t(0.1, 0.08)]);
      const goods = M_('glow'), span = w1 - w0 - 0.3;
      goods.box(w0 + 0.12, 0.56, -0.95, w1 - w0 - 0.24, 0.05, 0.6, rgb('#8a6238'));
      for (let u = w0 + 0.22; u < w0 + 0.12 + span; u += between(0.34, 0.52)) {
        const d = between(-0.85, -0.55);
        if (kind === 0) { goods.post(u, 0.61, d, 0.13, 0.13, 0.06, rgb('#c9b48a'), 8); goods.post(u, 0.67, d, 0.11, 0.05, between(0.08, 0.16), rgb(pick(['#c9822f', '#a9621f', '#e0a94e'])), 8); }
        else if (kind === 1) for (let k = 0; k < 3; k += 1) goods.box(u - 0.1, 0.61 + k * 0.055, d - 0.07 + k * 0.01, 0.2, 0.05, 0.14, rgb(pick(['#8c2f2a', '#2c4a6e', '#d8c9a0', '#3f5f43'])));
        else if (kind === 2) { goods.post(u, 0.61, d, 0.045, 0.045, between(0.22, 0.34), rgb(pick(['#3f5f43', '#7a3a2a', '#d8c9a0'])), 7); goods.post(u + 0.11, 0.61, d + 0.1, 0.05, 0.06, 0.09, rgb('#f2eee4'), 7); }
        else { goods.post(u, 0.61, d, 0.07, 0.11, 0.24, rgb(pick(['#b5623f', '#4a6a78', '#e8e0d0'])), 8); put('sprigs', u, 1, d, { sx: 0.34, sy: 1.3, sz: 0.8, tint: pick(['#ffffff', '#ffb3c4', '#ffe28a']) }); }
      }
      // Lamps hanging inside.
      for (let u = w0 + 0.6; u < w1 - 0.4; u += 1.3) { M_('iron').box(u - 0.006, 2.62, -0.9, 0.012, 0.48, 0.012, ink); M_('lantern').post(u, 2.46, -0.9, 0.16, 0.04, 0.16, WHITE, 8); }
      // The name board and its moulding.
      m.box(0.16, 3.14, 0, width - 0.32, 0.07, 0.14, trim, 'b'); m.box(0.16, 3.72, 0, width - 0.32, 0.1, 0.18, trim, 'b');
      const sw = Math.min(width - 0.6, 6.4), sa = (width - sw) / 2, n = names.length, t0 = 1 - (lot.sign + 1) / n, t1 = 1 - lot.sign / n;
      M_('paint').box(sa - 0.03, 3.21, 0, sw + 0.06, 0.51, 0.055, wood, 'b');
      M_('sign').quad([sa, 3.23, 0.062], [sa + sw, 3.23, 0.062], [sa + sw, 3.7, 0.062], [sa, 3.7, 0.062], WHITE, [[0, t0], [1, t0], [1, t1], [0, t1]]);
      // Lanterns on the piers, a hanging sign and often an awning.
      put('wallLamp', 0.2, 2.45, 0.02); lamps.push({ point: toWorld(0.2, 2.62, 0.45), weak: true });
      if (random() < 0.55) {
        const u = width - 0.2;
        M_('iron').box(u - 0.02, 3.86, 0, 0.04, 0.04, 0.95, ink);
        M_('paint').box(u - 0.035, 3.3, 0.2, 0.07, 0.52, 0.66, rgb(pick(awningTones)));
        M_('paint').box(u - 0.042, 3.38, 0.28, 0.084, 0.36, 0.5, rgb('#e8dcc0'), 'fbtu'); M_('paint').post(u, 3.48, 0.53, 0.09, 0.09, 0.16, rgb(pick(awningTones)), 10);
        for (const d of [0.3, 0.74]) M_('iron').box(u - 0.008, 3.82, d, 0.016, 0.05, 0.016, ink);
      }
      if (lot.awning) {
        const cloth = M_('cloth'), tone = rgb(awningTones[lot.seed % awningTones.length]), pale = rgb('#efe6d2'), striped = lot.seed % 3 !== 0;
        const out = 1.35, hi = 3.1, lo = 2.52, n2 = Math.max(4, Math.round((w1 - w0) / 0.42)), step = (w1 - w0 + 0.2) / n2;
        for (let i = 0; i < n2; i += 1) {
          const a2 = w0 - 0.1 + i * step, b2 = a2 + step, c = striped && i % 2 ? pale : tone;
          cloth.quad([a2, lo, out], [b2, lo, out], [b2, hi, 0.02], [a2, hi, 0.02], c);
          cloth.quad([a2, lo - 0.16, out], [b2, lo - 0.16, out], [b2, lo, out], [a2, lo, out], c);
          cloth.tri([a2, lo - 0.16, out], [(a2 + b2) / 2, lo - 0.25, out], [b2, lo - 0.16, out], c);
        }
        for (const u of [w0 - 0.1, w1 + 0.1]) { M_('iron').rod([u, 2.45, 0.02], [u, lo, out - 0.02], 0.016, ink); cloth.tri([u, lo, out], [u, hi, 0.02], [u, lo, 0.02], tone); }
      }
    } else {
      const many = Math.max(1, Math.floor((width - 0.6) / lot.bay)), bay = (width - 0.6) / many, at = lot.seed % many;
      const w = Math.min(1.2, bay * 0.6);
      // Wall first in upright strips, each opening with its own head and foot, so the door may reach the street.
      let from = 0;
      const wall = M_(key);
      for (let i = 0; i < many; i += 1) {
        const u = 0.3 + bay * (i + 0.5), isDoor = front && i === at, ow = isDoor ? Math.min(1.5, bay * 0.8) : w, a = u - ow / 2;
        wall.quad([from, 0, 0], [a, 0, 0], [a, QUARTER_GROUND, 0], [from, QUARTER_GROUND, 0], low);
        from = a + ow;
        const foot = isDoor ? 0 : 1.15, head = isDoor ? 3.2 : 3, deep = isDoor ? 0.38 : 0.22, dim = rgb(lot.trim, 0.62);
        if (foot > 0) wall.quad([a, 0, 0], [from, 0, 0], [from, foot, 0], [a, foot, 0], low);
        wall.quad([a, head, 0], [from, head, 0], [from, QUARTER_GROUND, 0], [a, QUARTER_GROUND, 0], tint);
        wall.quad([a, foot, 0], [a, foot, -deep], [a, head, -deep], [a, head, 0], dim).quad([from, foot, -deep], [from, foot, 0], [from, head, 0], [from, head, -deep], dim)
          .quad([a, head, -deep], [from, head, -deep], [from, head, 0], [a, head, 0], dim).quad([a, foot, 0], [from, foot, 0], [from, foot, -deep], [a, foot, -deep], dim);
        m.box(a - 0.15, foot, 0, 0.15, head - foot, 0.06, trim, 'btu'); m.box(from, foot, 0, 0.15, head - foot, 0.06, trim, 'btu');
        m.box(a - 0.22, head, 0, ow + 0.44, 0.2, 0.11, trim, 'b');
        if (isDoor) { doorway(lot, u, ow, head); m.box(u - 0.13, head + 0.2, 0, 0.26, 0.26, 0.09, trim, 'b'); put('wallLamp', u + ow / 2 + 0.34, 2.3, 0.02); lamps.push({ point: toWorld(u + ow / 2 + 0.34, 2.5, 0.45), weak: true }); }
        else {
          windowAt(lot, u, foot, ow, head - foot, deep, true);
          m.box(a - 0.18, foot - 0.1, -0.18, ow + 0.36, 0.1, 0.3, trim, 'b');
          for (let k = a + 0.1; k < from - 0.05; k += 0.16) M_('iron').box(k, foot, -0.06, 0.018, head - foot - 0.35, 0.018, ink, 'u');
          M_('iron').box(a, foot + head - foot - 0.38, -0.065, ow, 0.03, 0.03, ink);
        }
      }
      wall.quad([from, 0, 0], [width, 0, 0], [width, QUARTER_GROUND, 0], [from, QUARTER_GROUND, 0], low);
    }
    // A plinth at the foot and a heavy band over the ground floor.
    if (!shop) m.box(0, 0, 0, 0.1, 0.62, 0.07, rgb(lot.trim, 0.66), 'bu');
    m.box(0, QUARTER_GROUND - 0.14, 0, width, 0.2, 0.17, trim, 'b');
  };

  /* -------- roofs */
  /* A roof or one tier of it: the rectangle at the eaves drawn in to the rectangle above by l, r, f, b. */
  const tier = (width, depth, v, rise, [l, r, f, b], tint, wallTint, over = 0.3) => {
    const roof = M_('roof'), wall = M_('wall');
    const u0 = l ? -0.02 : 0, u1 = r ? width + 0.02 : width;
    const a = [u0, v, over * (f ? 1 : 0)], c = [u1, v, over * (f ? 1 : 0)], e = [u1, v, -depth - 0.1], g = [u0, v, -depth - 0.1];
    const A = [u0 + l, v + rise, -f], C = [u1 - r, v + rise, -f], E = [u1 - r, v + rise, -depth + b], G = [u0 + l, v + rise, -depth + b];
    roof.quad(a, c, C, A, tint); roof.quad(e, g, G, E, tint);
    (r ? roof : wall).quad(c, e, E, C, r ? tint : wallTint);
    (l ? roof : wall).quad(g, a, A, G, l ? tint : wallTint);
    if (E[2] < C[2] - 0.05) roof.quad(A, C, E, G, tint);
  };
  const chimney = (lot, u, v, d) => {
    const m = M_('chimney'), high = between(1.4, 2.3), wide = between(0.9, 1.5);
    m.box(u - 0.24, v, d - wide / 2, 0.48, high, wide, rgb(pick(['#c98a6c', '#b06c52', '#d8c3a8'])), 'u');
    M_('trim').box(u - 0.3, v + high, d - wide / 2 - 0.06, 0.6, 0.12, wide + 0.12, rgb(lot.trim, 0.85));
    for (let k = d - wide / 2 + 0.17; k < d + wide / 2 - 0.1; k += 0.3) put('pot', u, v + high + 0.12, k, { sy: between(0.8, 1.35) });
  };
  const dormer = (lot, u, v, d) => {
    const w = 1.1, h = 1.15, wall = M_('trim'), roof = M_('roof'), trim = rgb(lot.trim), tint = rgb(lot.roof), back = d - 1.5;
    for (const side of [-w / 2 - 0.02, w / 2 - 0.1]) wall.box(u + side, v, back, 0.12, h, d - back, trim, 'u');
    wall.box(u - w / 2, v, d - 0.1, w, 0.14, 0.12, trim); wall.box(u - w / 2, v + h - 0.08, d - 0.1, w, 0.14, 0.12, trim);
    windowAt(lot, u, v + 0.14, w - 0.2, h - 0.22, -d, false);
    const top = v + h + 0.06, peak = top + 0.42, l = u - w / 2 - 0.14, r = u + w / 2 + 0.14, fr = d + 0.12;
    wall.tri([l + 0.1, top, d], [r - 0.1, top, d], [u, peak - 0.07, d], trim);
    roof.quad([l, top - 0.03, fr], [u, peak, fr], [u, peak, back], [l, top - 0.03, back], tint);
    roof.quad([u, peak, fr], [r, top - 0.03, fr], [r, top - 0.03, back], [u, peak, back], tint);
    wall.box(l, top - 0.09, d - 0.04, r - l, 0.08, 0.16, trim);
  };
  const roofOn = (lot) => {
    const { width, depth, height } = lot, tint = rgb(lot.roof), wallTint = rgb(lot.wall), trim = rgb(lot.trim), top = height + 0.09;
    const kind = lot.roofKind, hipL = lot.left, hipR = lot.right;
    const rows = Math.max(1, Math.floor((width - 0.7) / 2.3)), gap = width / rows;
    if (kind === 'mansard') {
      const rise = 2.5, s = 1.15;
      tier(width, depth, top, rise, [hipL ? s : 0, hipR ? s : 0, s, s], tint, wallTint, 0.04);
      M_('trim').box(hipL ? s - 0.1 : 0, top + rise - 0.03, -s - 0.08, width - (hipL ? s - 0.1 : 0) - (hipR ? s - 0.1 : 0), 0.12, 0.16, rgb('#9aa3a8'), 'b');
      tier(width - (hipL ? s : 0) - (hipR ? s : 0), depth - s * 2, 0, 0, [0, 0, 0, 0], tint, wallTint);
      const inner = (hipL ? s : 0), iw = width - (hipL ? s : 0) - (hipR ? s : 0), D = depth - s * 2;
      M_('roof').quad([inner, top + rise, -s], [inner + iw, top + rise, -s], [inner + iw, top + rise + 0.8, -s - D / 2], [inner, top + rise + 0.8, -s - D / 2], tint);
      M_('roof').quad([inner + iw, top + rise, -s - D], [inner, top + rise, -s - D], [inner, top + rise + 0.8, -s - D / 2], [inner + iw, top + rise + 0.8, -s - D / 2], tint);
      M_('roof').tri([inner, top + rise, -s - D], [inner, top + rise, -s], [inner, top + rise + 0.8, -s - D / 2], tint).tri([inner + iw, top + rise, -s], [inner + iw, top + rise, -s - D], [inner + iw, top + rise + 0.8, -s - D / 2], tint);
      for (let i = 0; i < rows; i += 1) dormer(lot, gap * (i + 0.5), top + 0.42, -0.2);
      chimney(lot, 0.28, top + 1.2, -depth * 0.52); if (hipR || width > 9) chimney(lot, width - (hipR ? 1.6 : 0.28), top + 1.6, -depth * 0.45);
      return;
    }
    if (kind === 'flat') {
      M_('roof').quad([0, top, 0], [width, top, 0], [width, top, -depth], [0, top, -depth], tint);
      const wall = M_('wall');
      wall.box(0, top, -0.22, width, 0.75, 0.22, wallTint, 'u'); wall.box(0, top, -depth, 0.16, 0.5, depth - 0.22, wallTint, 'u'); wall.box(width - 0.16, top, -depth, 0.16, 0.5, depth - 0.22, wallTint, 'u');
      M_('trim').box(-0.02, top + 0.75, -0.28, width + 0.04, 0.1, 0.34, trim);
      chimney(lot, 0.6, top, -depth * 0.6);
      return;
    }
    if (kind === 'gable' || kind === 'stepped') {
      // The gable faces the street: the ridge runs back from it.
      const rise = Math.min(4.2, width * 0.42), mid = width / 2, peak = top + rise, back = -depth - 0.1;
      const roof = M_('roof'), wall = M_('wall'), over = kind === 'gable' ? 0.32 : -0.05;
      const ww = 0.95, wv = top + 0.45, wh = Math.min(1.35, rise * 0.45);
      const edge = (v) => mid * (v - top) / rise; // how far in from the side the slope has come
      wall.quad([0, top, 0], [width, top, 0], [width - edge(wv), wv, 0], [edge(wv), wv, 0], wallTint);
      wall.quad([edge(wv), wv, 0], [mid - ww / 2, wv, 0], [mid - ww / 2, wv + wh, 0], [edge(wv + wh), wv + wh, 0], wallTint);
      wall.quad([mid + ww / 2, wv, 0], [width - edge(wv), wv, 0], [width - edge(wv + wh), wv + wh, 0], [mid + ww / 2, wv + wh, 0], wallTint);
      wall.tri([edge(wv + wh), wv + wh, 0], [width - edge(wv + wh), wv + wh, 0], [mid, peak, 0], wallTint);
      const dim = rgb(lot.wall, 0.7), a = mid - ww / 2, b = mid + ww / 2;
      wall.quad([a, wv, 0], [a, wv, -0.22], [a, wv + wh, -0.22], [a, wv + wh, 0], dim).quad([b, wv, -0.22], [b, wv, 0], [b, wv + wh, 0], [b, wv + wh, -0.22], dim)
        .quad([a, wv + wh, -0.22], [b, wv + wh, -0.22], [b, wv + wh, 0], [a, wv + wh, 0], dim).quad([a, wv, 0], [b, wv, 0], [b, wv, -0.22], [a, wv, -0.22], dim);
      windowAt(lot, mid, wv, ww, wh, 0.22);
      M_('trim').box(a - 0.14, wv - 0.09, -0.1, ww + 0.28, 0.09, 0.24, trim, 'b'); M_('trim').box(a - 0.14, wv + wh, 0, ww + 0.28, 0.13, 0.08, trim, 'b');
      roof.quad([0, top, over], [mid, peak, over], [mid, peak, back], [0, top, back], tint);
      roof.quad([mid, peak, over], [width, top, over], [width, top, back], [mid, peak, back], tint);
      wall.tri([width, top, back], [0, top, back], [mid, peak, back], wallTint);
      if (kind === 'gable') {
        // Barge boards under the overhang, and a finial.
        const board = M_('paint'), tone = rgb(lot.trim, 0.8), t = 0.18;
        board.quad([0, top - t, over], [mid, peak - t, over], [mid, peak, over], [0, top, over], tone).quad([mid, peak - t, over], [width, top - t, over], [width, top, over], [mid, peak, over], tone);
        M_('iron').post(mid, peak - 0.05, over - 0.1, 0.05, 0.012, 0.55, ink, 6);
      } else {
        const m = M_('trim'), stairs = 5;
        for (let i = 0; i < stairs; i += 1) {
          const v = top + (rise * i) / stairs, high = rise / stairs + 0.3, inset = mid * i / stairs, sw = mid / stairs + 0.06;
          for (const u of [inset, width - inset - sw]) { wall.box(u, v, -0.24, sw, high, 0.26, wallTint, 'u'); m.box(u - 0.05, v + high, -0.3, sw + 0.1, 0.09, 0.4, trim); }
        }
        wall.box(mid - 0.3, peak - 0.1, -0.24, 0.6, 0.75, 0.26, wallTint, 'u'); m.box(mid - 0.36, peak + 0.65, -0.3, 0.72, 0.1, 0.4, trim);
      }
      chimney(lot, width * 0.22, top + rise * 0.2, -depth * 0.62);
      return;
    }
    // Ridge along the street, hipped at corners and on some houses.
    const hip = kind === 'hip', rise = Math.min(3.8, depth * 0.42), half = depth / 2;
    tier(width, depth, top, rise, [hip || hipL ? Math.min(half * 0.8, width * 0.45) : 0, hip || hipR ? Math.min(half * 0.8, width * 0.45) : 0, half, half], tint, wallTint, 0.34);
    M_('paint').box(-0.02, top - 0.05, 0.28, width + 0.04, 0.1, 0.12, rgb('#4b4a48'));
    if (!hip && random() < 0.75) for (let i = 0; i < rows; i += 1) if (rows < 3 || i % 2 === 0) { const up = 0.55, d = -half * (up / rise) - 0.1; dormer(lot, gap * (i + 0.5), top + up, d); }
    chimney(lot, 0.3, top + rise * 0.55, -half); if (random() < 0.5) chimney(lot, width - 0.3, top + rise * 0.55, -half);
  };

  /* -------- the houses */
  for (const lot of plan.lots) {
    lot.sash = plan.style === 'brick';
    place(lot.ox, lot.oz, lot.yaw);
    ground(lot, lot.width, true);
    upper(lot, lot.width, true);
    roofOn(lot);
    // A downpipe at the join, and the shadow where wall meets pavement.
    M_('iron').rod([0.09, QUARTER_KERB, 0.09], [0.09, lot.height - 0.2, 0.09], 0.05, rgb('#59605f'), 6);
    M_('iron').box(0, lot.height - 0.3, 0.02, 0.2, 0.2, 0.18, rgb('#59605f'));
    // Sides: windowed where they look on to a street, otherwise a plain gable wall.
    const c = Math.cos(lot.yaw), s = Math.sin(lot.yaw);
    const sides = [
      { corner: lot.left, x: lot.ox - s * lot.depth, z: lot.oz - c * lot.depth, yaw: lot.yaw - Math.PI / 2 },
      { corner: lot.right, x: lot.ox + c * lot.width, z: lot.oz - s * lot.width, yaw: lot.yaw + Math.PI / 2 },
    ];
    for (const side of sides) {
      place(side.x, side.z, side.yaw);
      if (side.corner) {
        const flat = { ...lot, shop: false };
        ground(flat, lot.depth, false); upper(flat, lot.depth, false);
      } else M_('plaster').quad([0, 0, 0], [lot.depth, 0, 0], [lot.depth, lot.height, 0], [0, lot.height, 0], rgb(lot.wall, 0.9));
    }
    place(lot.ox - s * lot.depth + c * lot.width, lot.oz - c * lot.depth - s * lot.width, lot.yaw + Math.PI);
    M_('plaster').quad([0, 0, 0], [lot.width, 0, 0], [lot.width, lot.height, 0], [0, lot.height, 0], rgb(lot.wall, 0.82));
  }

  /* -------- the ground */
  const { ax, az, plaza, half } = plan;
  const wetQuads = quarterMesh();
  const flat = (key, x0, z0, x1, z1, y, tint = WHITE) => {
    place((x0 + x1) / 2, (z0 + z1) / 2, 0);
    const u = (x1 - x0) / 2, d = (z1 - z0) / 2;
    M_(key).quad([-u, y, d], [u, y, d], [u, y, -d], [-u, y, -d], tint);
  };
  const shine = (x0, z0, x1, z1, y) => wetQuads.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], WHITE);
  // Land beyond the outer houses, so a high view does not look into nothing.
  const beyond = new THREE.Mesh(keep(new THREE.CircleGeometry(600, 40).rotateX(-Math.PI / 2)), keep(new THREE.MeshStandardMaterial({ color: '#6f6a61', roughness: 1 })));
  beyond.position.y = -0.05; group.add(beyond);
  // The roadway under everything, in pieces so each part of the district can be left out when unseen.
  for (const [a, b] of [[-half.x, 0], [0, half.x]]) for (const [c, d] of [[-half.z, 0], [0, half.z]]) { flat('cobble', a, c, b, d, 0); }
  shine(-half.x, -half.z, half.x, half.z, 0.012);
  const bl = plan.boulevard;
  flat('asphalt', bl.at - bl.road / 2, -half.z, bl.at, half.z, 0.006); flat('asphalt', bl.at, -half.z, bl.at + bl.road / 2, half.z, 0.006);
  for (let z = -half.z + 2; z < half.z - 3; z += 4.5) if (!az.streets.some((s) => Math.abs(z + 1 - s.at) < s.width / 2 + 2)) flat('mark', bl.at - 0.07, z, bl.at + 0.07, z + 2.2, 0.012, rgb('#d9d4c4', 0.85));
  for (const s of az.streets) for (const side of [-1, 1]) {
    const z = s.at + side * (s.width / 2 + 1.5);
    if (Math.abs(z) > half.z - 2) continue;
    for (let x = bl.at - bl.road / 2 + 0.35; x < bl.at + bl.road / 2 - 0.3; x += 0.95) flat('mark', x, z - 1.3, x + 0.5, z + 1.3, 0.013, rgb('#e4dfd0', 0.9));
  }
  // Pavements: rounded islands with a granite kerb and a dark gutter.
  const rounded = (x0, z0, x1, z1, r) => {
    const points = [];
    for (const [cx, cz, from] of [[x1 - r, z1 - r, 0], [x1 - r, z0 + r, 1], [x0 + r, z0 + r, 2], [x0 + r, z1 - r, 3]]) for (let i = 0; i <= 6; i += 1) {
      const a = (from + i / 6) * Math.PI / 2;
      points.push([cx + Math.sin(a) * r, cz + Math.cos(a) * r, Math.sin(a), Math.cos(a)]);
    }
    return points;
  };
  const island = (x0, z0, x1, z1) => {
    const points = rounded(x0, z0, x1, z1, 1.3), mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
    place(mx, mz, 0);
    const paving = M_('paving'), kerb = M_('kerb'), mark = M_('mark'), y = QUARTER_KERB, stone = rgb('#c4c0b8');
    points.forEach((p, i) => {
      const q = points[(i + 1) % points.length];
      const at = (n, inward, v) => [n[0] - n[2] * inward - mx, v, n[1] - n[3] * inward - mz];
      paving.tri([0, y - 0.002, 0], at(p, 0.24, y - 0.002), at(q, 0.24, y - 0.002), WHITE);
      kerb.quad(at(p, 0, y), at(q, 0, y), at(q, 0.26, y), at(p, 0.26, y), stone);
      kerb.quad(at(p, 0, 0), at(q, 0, 0), at(q, 0, y), at(p, 0, y), stone);
      mark.quad(at(p, -0.3, 0.009), at(q, -0.3, 0.009), at(q, 0, 0.009), at(p, 0, 0.009), rgb('#2b2723'));
    });
    wetQuads.quad([x0 + 0.3, y + 0.008, z1 - 0.3], [x1 - 0.3, y + 0.008, z1 - 0.3], [x1 - 0.3, y + 0.008, z0 + 0.3], [x0 + 0.3, y + 0.008, z0 + 0.3], WHITE);
  };
  for (let i = 0; i < plan.count; i += 1) for (let k = 0; k < plan.count; k += 1) {
    const [x0, x1] = ax.spans[i], [z0, z1] = az.spans[k];
    island(x0 - ax.streets[i].pave * 0 - (ax.streets[i].width - ax.streets[i].road) / 2, z0 - az.streets[k].pave, x1 + ax.streets[i + 1].pave, z1 + az.streets[k + 1].pave);
  }
  for (const side of [-1, 1]) {
    flat('paving', side < 0 ? -half.x : half.x - ax.streets[0].pave, -half.z, side < 0 ? -half.x + ax.streets[0].pave : half.x, half.z, QUARTER_KERB);
    flat('paving', -half.x, side < 0 ? -half.z : half.z - az.streets[0].pave, half.x, side < 0 ? -half.z + az.streets[0].pave : half.z, QUARTER_KERB + 0.002);
    place(0, 0, 0);
    const k = M_('kerb'), stone = rgb('#c4c0b8'), px = half.x - ax.streets[0].pave, pz = half.z - az.streets[0].pave;
    k.box(side < 0 ? -px - 0.02 : px - 0.24, 0, -pz, 0.26, QUARTER_KERB + 0.004, pz * 2, stone, 'u');
    k.box(-px, 0, side < 0 ? -pz - 0.02 : pz - 0.24, px * 2, QUARTER_KERB + 0.006, 0.26, stone, 'u');
  }

  /* -------- the square: a fountain, trees, benches, tables and the clock tower */
  const K = QUARTER_KERB;
  const post = (x, z, r) => posts.push({ x, z, r });
  const at = (x, z, yaw = 0, y = K) => place(x, z, yaw, y);
  const tree = (x, z, size = 1) => {
    at(x, z, random() * 6.28);
    put('trunk', 0, 0, 0, { sx: size, sy: size, sz: size });
    put('crown', 0, 4.7 * size, 0, { sx: size * between(0.9, 1.1), sy: size * between(0.85, 1.15), sz: size, tint: pick(['#ffffff', '#e4f2c0', '#c8e0b4', '#f4e8a8']) });
    post(x, z, 0.32);
  };
  const lamp = (x, z) => { at(x, z, random() * 0.2); put('lamp', 0, 0, 0); post(x, z, 0.2); lamps.push({ point: [x, K + 3.75, z], weak: false }); };
  const water = [];
  {
    const cx = plaza.x, cz = plaza.z + 3;
    at(cx, cz);
    const stone = M_('kerb'), tone = rgb('#d8d0bf'), dark = rgb('#b8ae9c');
    const basin = (r, y, high, thick) => {
      for (let i = 0; i < 16; i += 1) {
        const a = i / 16 * 6.2832, b = (i + 1) / 16 * 6.2832, p = (t, rr, v) => [Math.sin(t) * rr, v, Math.cos(t) * rr];
        stone.quad(p(a, r, y), p(b, r, y), p(b, r, y + high), p(a, r, y + high), tone);
        stone.quad(p(b, r - thick, y), p(a, r - thick, y), p(a, r - thick, y + high), p(b, r - thick, y + high), dark);
        stone.quad(p(a, r + 0.07, y + high), p(b, r + 0.07, y + high), p(b, r - thick - 0.05, y + high + 0.001), p(a, r - thick - 0.05, y + high + 0.001), tone);
        stone.quad(p(b, r, y + high - 0.09), p(a, r, y + high - 0.09), p(a, r + 0.07, y + high), p(b, r + 0.07, y + high), dark);
        M_('water').tri([0, y + high * 0.78, 0], p(a, r - thick, y + high * 0.78), p(b, r - thick, y + high * 0.78), WHITE);
      }
    };
    basin(3.3, 0, 0.62, 0.3);
    stone.post(0, 0, 0, 0.55, 0.3, 1.5, tone, 12); stone.post(0, 1.5, 0, 0.3, 0.75, 0.25, tone, 12);
    basin(1.25, 1.72, 0.2, 0.12);
    stone.post(0, 1.72, 0, 0.2, 0.14, 1.05, tone, 10); stone.post(0, 2.77, 0, 0.14, 0.4, 0.18, tone, 10); stone.post(0, 2.95, 0, 0.1, 0.02, 0.45, dark, 8);
    for (let i = 0; i < 700; i += 1) { const tier2 = i % 3; water.push({ x: cx, z: cz, a: random() * 6.2832, out: tier2 ? between(1.15, 1.35) : between(0.2, 0.5), from: K + (tier2 ? 1.95 : 3.3), up: tier2 ? 0.12 : 1.1, down: tier2 ? 1.5 : 1.3, t: random(), rate: tier2 ? 1.5 : 1 }); }
    post(cx, cz, 3.45);
    for (let i = 0; i < 4; i += 1) {
      const a = i * Math.PI / 2 + Math.PI / 4, x = cx + Math.sin(a) * 6.4, z = cz + Math.cos(a) * 6.4;
      at(x, z, a + Math.PI); put('bench', 0, 0, 0); post(x, z, 0.8);
    }
    for (const x of [plaza.x0 + 3.4, plaza.x1 - 3.4]) for (let z = plaza.z0 + 11; z < plaza.z1 - 2; z += 7.2) tree(x, z, 1.05);
    for (const [x, z] of [[plaza.x0 + 7.5, plaza.z0 + 11], [plaza.x1 - 7.5, plaza.z0 + 11], [plaza.x0 + 7.5, plaza.z1 - 3], [plaza.x1 - 7.5, plaza.z1 - 3]]) lamp(x, z);
    for (let i = 0; i < 9; i += 1) {
      const x = plaza.x1 - 8 - (i % 3) * 2.7 + between(-0.3, 0.3), z = plaza.z1 - 6.2 - Math.floor(i / 3) * 2.4 + between(-0.3, 0.3);
      if (Math.hypot(x - cx, z - cz) < 5.2) continue;
      at(x, z, between(-0.4, 0.4)); put('table', 0, 0, 0); if (i % 2 === 0) put('umbrella', 0, 0, 0, { tint: pick(awningTones) }); post(x, z, 0.75);
    }
    // The clock tower at the head of the square.
    const tx = plaza.x, tz = plaza.z0 + 4.2, w = 5.6;
    for (let side = 0; side < 4; side += 1) {
      const yaw = side * Math.PI / 2;
      at(tx + Math.sin(yaw) * w / 2 - Math.cos(yaw) * w / 2, tz + Math.cos(yaw) * w / 2 + Math.sin(yaw) * w / 2, yaw, 0);
      const trim = rgb(look.trim[0]), body = rgb('#e0d3b6'), m = M_('trim');
      pierced('stone', 0, w, 0, 5, [[w / 2 - 0.9, 0.14, 1.8, 3.4]], body, 0.5);
      M_('paint').box(w / 2 - 0.9, 0.14, -0.55, 1.8, 3.4, 0.05, rgb(look.doors[0]), 'b');
      for (let u = w / 2 - 0.62; u < w / 2 + 0.8; u += 0.3) M_('paint').box(u, 0.2, -0.5, 0.025, 3.3, 0.02, rgb(look.doors[0], 0.5), 'b');
      m.box(w / 2 - 1.15, 3.54, 0, 2.3, 0.3, 0.2, trim, 'b');
      m.box(-0.15, 5, -0.1, w + 0.3, 0.35, 0.35, trim);
      pierced('stone', 0, w, 5.35, 12.5, [[w / 2 - 0.95, 7, 0.7, 2.8], [w / 2 + 0.25, 7, 0.7, 2.8]], body, 0.35);
      for (const u of [w / 2 - 0.6, w / 2 + 0.6]) { put('frame', u, 7, -0.28, { sx: 0.7, sy: 2.8, tint: look.frames[0] }); put('glass3', u, 7, -0.3, { sx: 0.7, sy: 2.8 }); m.box(u - 0.45, 6.88, 0, 0.9, 0.12, 0.14, trim, 'b'); m.box(u - 0.48, 9.8, 0, 0.96, 0.18, 0.12, trim, 'b'); }
      m.box(-0.15, 12.5, -0.1, w + 0.3, 0.3, 0.32, trim);
      pierced('stone', 0, w, 12.8, 16.8, [], body);
      for (const [u, d] of [[0, 0], [w - 0.4, 0]]) m.box(u, 5.35, d, 0.4, 11.45, 0.09, trim, 'b');
      // The clock: a pale face, a dark rim, twelve marks and two hands.
      const cu = w / 2, cv = 14.8, iron = M_('iron');
      for (let i = 0; i < 28; i += 1) {
        const a = i / 28 * 6.2832, b = (i + 1) / 28 * 6.2832, p = (t, r, d) => [cu + Math.sin(t) * r, cv + Math.cos(t) * r, d];
        M_('lantern').tri([cu, cv, 0.06], p(b, 1.38, 0.06), p(a, 1.38, 0.06), rgb('#f4ecd8'));
        iron.quad(p(a, 1.55, 0.11), p(a, 1.38, 0.11), p(b, 1.38, 0.11), p(b, 1.55, 0.11), ink);
      }
      for (let i = 0; i < 12; i += 1) { const a = i / 12 * 6.2832; iron.rod([cu + Math.sin(a) * 1.08, cv + Math.cos(a) * 1.08, 0.09], [cu + Math.sin(a) * 1.27, cv + Math.cos(a) * 1.27, 0.09], 0.025, ink, 4); }
      iron.rod([cu, cv, 0.11], [cu + 0.62, cv + 0.36, 0.11], 0.045, ink, 5); iron.rod([cu, cv, 0.14], [cu - 0.35, cv + 0.99, 0.14], 0.03, ink, 5);
      m.box(-0.3, 16.8, -0.1, w + 0.6, 0.4, 0.55, trim);
      const roof = M_('roof'), tone = rgb(look.roof[0]);
      roof.quad([-0.25, 17.2, 0.4], [w + 0.25, 17.2, 0.4], [w - 1.5, 19.6, -1.5], [1.5, 19.6, -1.5], tone);
      roof.tri([1.5, 19.6, -1.5], [w - 1.5, 19.6, -1.5], [w / 2, 25, -w / 2], tone);
      M_('iron').post(w / 2, 24.8, -w / 2, 0.09, 0.02, 1.5, rgb('#d8b45a'), 6);
    }
    plan.solids.push({ x0: tx - w / 2, x1: tx + w / 2, z0: tz - w / 2, z1: tz + w / 2 });
  }

  /* -------- the streets: lamps, trees, furniture, bicycles and parked cars */
  const paints = ['#a3252a', '#e8e2d0', '#27506e', '#5f7f6a', '#1f2226', '#d6a53a', '#8e98a0', '#6b2d3c'];
  const parked = [], makes = ['classic', 'classic', 'gt', 'gt', 'rally', 'pickup', 'classic', 'supercar'];
  const clearOfCrossing = (z, room) => az.streets.every((s) => Math.abs(z - s.at) > s.width / 2 + room) && Math.abs(z) < half.z - room;
  for (const side of [-1, 1]) {
    const edge = bl.at + side * (bl.road / 2);
    let n = 0;
    for (let z = -half.z + 6; z < half.z - 4; z += 6.4, n += 1) {
      if (!clearOfCrossing(z, 1.6)) continue;
      const x = edge + side * 0.75;
      if (n % 2 === 0) tree(x, z); else lamp(x, z);
      if (n % 2 === 0 && random() < 0.7) { at(edge + side * 0.6, z + 1.7); put('bollard', 0, 0, 0); post(edge + side * 0.6, z + 1.7, 0.12); }
      if (n % 7 === 3) { at(edge + side * 1.2, z + 3.2, -side * Math.PI / 2); put('bench', 0, 0, 0); post(edge + side * 1.2, z + 3.2, 0.85); }
      if (n % 7 === 5) { at(edge + side * 0.6, z + 3); put('bin', 0, 0, 0); post(edge + side * 0.6, z + 3, 0.3); }
    }
    for (let z = -half.z + 9; z < half.z - 8; z += between(6.6, 9.5)) {
      if (!clearOfCrossing(z, 5.5) || random() < 0.42 || Math.abs(z - plan.spawn.z) < 8) continue;
      // Nose first in the way that side of the road drives.
      const x = edge - side * 1.12, yaw = side > 0 ? Math.PI : 0;
      parked.push({ x, z, yaw, kind: pick(makes), tint: pick(paints) });
      at(x, z, yaw + Math.PI / 2, 0); put('underCar', 0, 0, 0);
      for (const dz of [-1.55, 0, 1.55]) post(x, z + dz, 0.95);
    }
  }
  // Narrow streets: lamps at intervals, with the odd bicycle and planter against the walls.
  for (const lot of plan.lots) {
    const c = Math.cos(lot.yaw), s = Math.sin(lot.yaw);
    const wx = (u, d) => lot.ox + c * u + s * d, wz = (u, d) => lot.oz - s * u + c * d;
    const onBoulevard = Math.abs(wx(lot.width / 2, 3) - bl.at) < bl.road / 2 + 1;
    const roll = (lot.seed % 1000) / 1000;
    if (lot.shop && onBoulevard && roll < 0.6) {
      for (const u of [1.4, lot.width - 1.9]) { const x = wx(u, 1.2), z = wz(u, 1.2); at(x, z, lot.yaw); put('table', 0, 0, 0, { sx: 0.85, sz: 0.85 }); post(x, z, 0.65); if (u > 2 && lot.width > 7) continue; }
    } else if (roll < 0.22) {
      const x = wx(lot.width * 0.7, 0.42), z = wz(lot.width * 0.7, 0.42); at(x, z, lot.yaw + between(-0.06, 0.06)); put('bicycle', 0, 0, 0, { tint: pick(paints) }); post(x, z, 0.35);
    } else if (roll < 0.6) {
      for (const u of [0.55, lot.width - 0.55]) { const x = wx(u, 0.45), z = wz(u, 0.45); at(x, z, lot.yaw); put('planter', 0, 0, 0, { sx: 0.8, sy: 0.85, sz: 0.8 }); put('topiary', 0, 0.95, 0, { tint: '#ffffff' }); post(x, z, 0.32); }
    }
  }
  ax.streets.forEach((s, i) => {
    if (s.boulevard) return;
    const x = s.at + (i === ax.streets.length - 1 ? -1 : 1) * (s.road / 2 + 0.45);
    for (let z = -half.z + 8; z < half.z - 6; z += 13) if (clearOfCrossing(z, 1)) lamp(x, z);
  });
  az.streets.forEach((s, k) => {
    const z = s.at + (k === az.streets.length - 1 ? -1 : 1) * (s.road / 2 + 0.45);
    for (let x = -half.x + 11; x < half.x - 6; x += 14) if (ax.streets.every((v) => Math.abs(x - v.at) > v.width / 2 + 1)) lamp(x, z);
  });

  /* -------- turn what was gathered into meshes */
  // A material with little to draw is one mesh for the whole district: a draw call costs more than what culling would save.
  const sizes = {};
  for (const [id, mesh] of meshes) { const key = id.split('|')[0]; sizes[key] = (sizes[key] || 0) + mesh.position.length / 9; }
  for (const [id, mesh] of [...meshes]) {
    const key = id.split('|')[0];
    if (sizes[key] > 14000 || id === key) continue;
    let whole = meshes.get(key);
    if (!whole) { whole = quarterMesh(); meshes.set(key, whole); }
    for (const list of ['position', 'normal', 'uv', 'colour']) for (const value of mesh[list]) whole[list].push(value);
    meshes.delete(id);
  }
  for (const [id, mesh] of meshes) {
    if (!mesh.position.length) continue;
    const key = id.split('|')[0];
    const made = new THREE.Mesh(keep(mesh.build(THREE)), M[key]);
    made.name = id;
    made.castShadow = !NO_SHADOW.has(key); made.receiveShadow = true;
    made.matrixAutoUpdate = false;
    group.add(made);
  }
  const matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), where = new THREE.Vector3(), size = new THREE.Vector3();
  for (const { parts, at: chunks } of kits.values()) {
    const all = [...chunks.values()].flat(), each = parts.reduce((sum, [g]) => sum + (g.index?.count || g.attributes.position.count) / 3, 0);
    if (all.length * each < 40000) { chunks.clear(); if (all.length) chunks.set(0, all); }
  }
  for (const [name, { parts, at: chunks }] of kits) for (const list of chunks.values()) for (const [geometry, material, tinted] of parts) {
    const made = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((o, i) => {
      matrix.compose(where.set(o.x, o.y, o.z), turn.setFromAxisAngle(up, o.yaw), size.set(o.sx, o.sy, o.sz));
      made.setMatrixAt(i, matrix);
      if (tinted) made.setColorAt(i, shade.set(o.tint || '#ffffff'));
    });
    made.name = name;
    made.castShadow = !/^(glass|lit|rail|frame|sash|pot|sprigs|wallLamp|under)/.test(name); made.receiveShadow = !/^(glass|lit|crown|sprigs|topiary|under)/.test(name);
    made.computeBoundingSphere();
    keep(made);
    group.add(made);
  }

  /* -------- parked cars: full shapes near the camera, thinned ones further off */
  const lacquer = keep(new THREE.MeshStandardMaterial({ roughness: 0.24, metalness: 0.5, envMapIntensity: 1.4 }));
  const carWears = {
    paint: lacquer,
    matte: standard({ roughness: 0.65, metalness: 0.15 }),
    metal: standard({ roughness: 0.22, metalness: 0.9, envMapIntensity: 1.3 }),
    glass: keep(new THREE.MeshStandardMaterial({ color: '#18242c', roughness: 0.04, metalness: 0.9, envMapIntensity: 1.7 })),
    trim: standard({ roughness: 0.45, metalness: 0.5 }),
  };
  const fleets = [...new Set(parked.map((c) => c.kind))].map((kind) => {
    const made = supercar(THREE, { kind, detail: 0.25, shadow: false, env: null });
    const parts = quarterCarParts(THREE, made), list = parked.filter((c) => c.kind === kind);
    const thin = (name, cell) => (parts[name] ? quarterThin(parts[name], cell) : { p: [], n: [], c: [] });
    const rest = thin('matte', 0.1), shiny = thin('metal', 0.1);
    for (const key of ['p', 'n', 'c']) for (const value of shiny[key]) rest[key].push(value);
    const build = (level, name, part) => {
      const g = keep(new THREE.BufferGeometry());
      g.setAttribute('position', new THREE.Float32BufferAttribute(part.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(part.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(part.c, 3));
      const mesh = keep(new THREE.InstancedMesh(g, carWears[name], list.length));
      mesh.name = `car-${level}-${name}`; mesh.frustumCulled = false; mesh.receiveShadow = true;
      // The painted body is shadow enough; the dark patch beneath does the rest.
      mesh.castShadow = name === 'paint';
      if (name === 'paint') list.forEach((c, i) => mesh.setColorAt(i, shade.set(c.tint)));
      group.add(mesh);
      return mesh;
    };
    return {
      list,
      near: Object.entries(parts).map(([name, part]) => build('near', name, part)),
      far: [build('far', 'paint', thin('paint', 0.11)), build('far', 'trim', rest), build('far', 'glass', thin('glass', 0.09))],
    };
  });
  const stand = new THREE.Matrix4(), upright = new THREE.Vector3(0, 1, 0), spot = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), swing = new THREE.Quaternion();
  /* Sorts the parked cars into near and far about a point. */
  const parkAround = (x, z, reach) => {
    for (const fleet of fleets) for (const [meshes2, wanted] of [[fleet.near, true], [fleet.far, false]]) {
      let n = 0;
      for (const c of fleet.list) {
        if ((Math.hypot(c.x - x, c.z - z) < reach) !== wanted) continue;
        stand.compose(spot.set(c.x, 0, c.z), swing.setFromAxisAngle(upright, c.yaw), one);
        for (const mesh of meshes2) { mesh.setMatrixAt(n, stand); if (mesh.instanceColor) mesh.setColorAt(n, shade.set(c.tint)); }
        n += 1;
      }
      for (const mesh of meshes2) { mesh.count = n; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
    }
  };
  parkAround(plan.spawn.x, plan.spawn.z, 26);

  /* -------- sky, sun, lamps, rain and the wet road */
  const uniforms = { haze: { value: new THREE.Color() }, top: { value: new THREE.Color() }, middle: { value: new THREE.Color() }, low: { value: new THREE.Color() }, sunDir: { value: new THREE.Vector3() }, sunTint: { value: new THREE.Color() }, cloud: { value: 0.5 }, drift: { value: 0 } };
  const skyMaterial = keep(new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, uniforms,
    vertexShader: 'varying vec3 dir; void main(){ dir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }',
    fragmentShader: `uniform vec3 top, middle, low, haze, sunDir, sunTint; uniform float cloud, drift; varying vec3 dir;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + 11.7; a *= .5; } return v; }
void main(){
  vec3 d = normalize(dir); float h = max(d.y, 0.);
  vec3 c = mix(mix(low, middle, smoothstep(0., .16, h)), top, smoothstep(.1, .75, h));
  float toward = max(dot(d, sunDir), 0.);
  c += sunTint * (pow(toward, 900.) * 6. + pow(toward, 14.) * .28);
  vec2 at = d.xz / (h + .16) * 1.3 + drift;
  float puff = smoothstep(.72 - cloud * .26, .98 - cloud * .2, fbm(at) + fbm(at * 3.1) * .22);
  vec3 lit = mix(middle, low, .5) * (1.05 - fbm(at * 1.7 + 4.) * .45) + sunTint * pow(toward, 3.) * .35 + .05 * (1. - cloud);
  c = mix(c, lit, puff * smoothstep(0., .12, h) * .88);
  c = mix(haze, c, smoothstep(-.03, .05, d.y));
  gl_FragColor = vec4(c, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  }));
  const dome = new THREE.Mesh(keep(new THREE.SphereGeometry(100, 32, 16)), skyMaterial);
  dome.frustumCulled = false; dome.renderOrder = 10; group.add(dome);
  const sun = new THREE.DirectionalLight(), hemi = new THREE.HemisphereLight();
  sun.castShadow = shadows;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 48, bottom: -48, near: 1, far: 240 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05; sun.shadow.radius = 3.5;
  group.add(sun, sun.target, hemi);
  renderer.shadowMap.enabled = shadows;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  // Warm light that follows the camera from lamp to lamp: a few real lights, and painted pools under all the rest.
  const lights = Array.from({ length: QUARTER_LEVELS[0].lamps }, () => { const l = new THREE.PointLight('#ffab55', 0, 17, 1.7); group.add(l); return l; });
  const glowDots = new THREE.BufferGeometry();
  glowDots.setAttribute('position', new THREE.Float32BufferAttribute(lamps.flatMap((l) => l.point), 3));
  const halo = new THREE.Points(keep(glowDots), keep(new THREE.PointsMaterial({ map: soft, color: '#ffb461', size: 1.9, transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending })));
  group.add(halo);
  const poolMaterial = keep(new THREE.MeshBasicMaterial({ map: soft, color: '#ff9c46', transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4 }));
  const spills = plan.lots.filter((l) => l.shop).map((l) => ({ x: l.ox + Math.cos(l.yaw) * l.width / 2 + Math.sin(l.yaw) * 0.9, z: l.oz - Math.sin(l.yaw) * l.width / 2 + Math.cos(l.yaw) * 0.9, yaw: l.yaw, w: l.width, d: 3.6 }));
  const pools = new THREE.InstancedMesh(keep(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)), poolMaterial, lamps.filter((l) => !l.weak).length + spills.length);
  let p = 0;
  for (const l of lamps) if (!l.weak) pools.setMatrixAt(p++, matrix.compose(where.set(l.point[0], QUARTER_KERB + 0.03, l.point[2]), turn.identity(), size.set(8, 1, 8)));
  for (const s of spills) pools.setMatrixAt(p++, matrix.compose(where.set(s.x, QUARTER_KERB + 0.025, s.z), turn.setFromAxisAngle(up, s.yaw), size.set(s.w * 1.2, 1, s.d)));
  pools.computeBoundingSphere(); keep(pools); group.add(pools);

  // Water thrown by the fountain.
  const dropGeometry = keep(new THREE.BufferGeometry());
  const drops = new Float32Array(water.length * 3);
  dropGeometry.setAttribute('position', new THREE.BufferAttribute(drops, 3));
  const spray = new THREE.Points(dropGeometry, keep(new THREE.PointsMaterial({ map: soft, color: '#dff2ff', size: 0.11, transparent: true, opacity: 0.7, depthWrite: false })));
  spray.frustumCulled = false; group.add(spray);

  // Rain: streaks that fall in a box carried with the camera.
  const many = 5000, streaks = new Float32Array(many * 6), ends = new Float32Array(many * 2);
  for (let i = 0; i < many; i += 1) { const x = random() * 36, y = random() * 18, z = random() * 36; for (let k = 0; k < 2; k += 1) { streaks.set([x, y, z], i * 6 + k * 3); ends[i * 2 + k] = k; } }
  const rainGeometry = keep(new THREE.BufferGeometry());
  rainGeometry.setAttribute('position', new THREE.BufferAttribute(streaks, 3)); rainGeometry.setAttribute('end', new THREE.BufferAttribute(ends, 1));
  const rain = new THREE.LineSegments(rainGeometry, keep(new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { time: { value: 0 }, eye: { value: new THREE.Vector3() } },
    vertexShader: 'attribute float end; uniform float time; uniform vec3 eye; varying float a; void main(){ vec3 p = position; p.y -= time * 15.; vec3 box = vec3(36., 18., 36.); p = mod(p - eye + box * .5, box) + eye - box * .5; p.y += end * .48; p.x += end * .03; a = (1. - end) * .22 + .04; a *= smoothstep(.6, 2.5, distance(p, eye)); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }',
    fragmentShader: 'varying float a; void main(){ gl_FragColor = vec4(.72, .8, .95, a); }',
  })));
  rain.frustumCulled = false; group.add(rain);

  // What is too fine to be made out in a puddle is left out of the mirrored pass.
  const unmirrored = [rain, halo, pools, spray, beyond, ...group.children.filter((o) => /^(rail|sprigs|pot|frame|sash|topiary|underCar|table|bicycle|bollard)$|^car-(near|far)-(matte|metal|trim)$|^(mark|cobble|asphalt|paving|kerb|glow)(\||$)/.test(o.name))];
  const pmrem = new THREE.PMREMGenerator(renderer);
  let drawn = null, reflected = null, mirror = null, wet = null, state = 'day', clock = 0, lastCamera = null;
  const fog = new THREE.FogExp2('#ffffff', 0.004);
  const fixed = QUARTER_LEVELS.findIndex((l) => l.name === quality), governor = quarterGovernor();
  const sharp = renderer.getPixelRatio();
  let level = Math.max(0, fixed), automatic = fixed < 0, last = 0, since = 0;
  const dropMirror = () => { if (mirror) { group.remove(mirror.mesh); mirror.dispose(); mirror = null; } };
  const makeMirror = (camera) => {
    const L = QUARTER_LEVELS[level];
    mirror = wetGround(THREE, { renderer, scene, camera, geometry: wet, seed, wet: 1, share: L.share, far: L.far, hide: unmirrored, air: { color: fog.color, far: L.far * 1.9 } });
    mirror.camera = camera;
    group.add(mirror.mesh);
  };
  /* Puts the present level into force. */
  const applyLevel = () => {
    const L = QUARTER_LEVELS[level], t = QUARTER_TIMES[state];
    const ratio = sharp * L.scale;
    if (Math.abs(renderer.getPixelRatio() - ratio) > 0.001) renderer.setPixelRatio(ratio);
    lights.forEach((l, i) => { l.visible = t.glow > 0 && i < L.lamps; });
    if (sun.shadow.mapSize.x !== L.shadow) { sun.shadow.map?.dispose(); sun.shadow.map = null; sun.shadow.mapSize.set(L.shadow, L.shadow); }
    // By night the moon's shadows are too faint to be worth drawing the district twice.
    sun.castShadow = shadows && (state !== 'night' || L.nightShadow);
    rainGeometry.setDrawRange(0, L.rain * 2);
    if (mirror && mirror.level !== level) { const camera = mirror.camera; dropMirror(); if (t.wet && camera) { makeMirror(camera); mirror.level = level; } }
    drawn = null; lit.set(Infinity, 0, 0); parkedAt.set(Infinity, 0, 0);
  };
  const surroundings = () => {
    const room = new THREE.Scene(), made = [];
    const ball = new THREE.Mesh(new THREE.SphereGeometry(100, 32, 16), skyMaterial); room.add(ball); made.push(ball.geometry);
    const t = QUARTER_TIMES[state];
    // A street seen all round, so that glass and lacquer have houses to reflect and not only sky.
    for (let i = 0; i < 22; i += 1) {
      const a = i / 22 * 6.2832, high = between(9, 20), g = new THREE.BoxGeometry(11, high, 3);
      const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(pick(look.walls)).multiplyScalar(state === 'day' ? 0.55 : state === 'dusk' ? 0.25 : 0.07) });
      const box = new THREE.Mesh(g, m); box.position.set(Math.sin(a) * 36, high / 2 - 3, Math.cos(a) * 36); box.rotation.y = a; room.add(box); made.push(g, m);
      if (t.glow && i % 2) { const wg = new THREE.BoxGeometry(1.6, 1.8, 0.2), wm = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc06a').multiplyScalar(1.6 * t.glow) }); const w = new THREE.Mesh(wg, wm); w.position.set(Math.sin(a) * 34, between(0, 5), Math.cos(a) * 34); w.rotation.y = a; room.add(w); made.push(wg, wm); }
    }
    const floorG = new THREE.CircleGeometry(80, 24).rotateX(-Math.PI / 2), floorM = new THREE.MeshBasicMaterial({ color: state === 'night' ? '#0c0d12' : '#6a625a' });
    const floor = new THREE.Mesh(floorG, floorM); floor.position.y = -3; room.add(floor); made.push(floorG, floorM);
    reflected?.dispose();
    reflected = pmrem.fromScene(room, 0.02);
    made.forEach((x) => x.dispose());
    return reflected.texture;
  };
  const setTime = (next) => {
    state = QUARTER_TIMES[next] ? next : next === 'rain' ? 'night' : 'day';
    const t = QUARTER_TIMES[state];
    const from = new THREE.Vector3(...t.from).normalize();
    uniforms.top.value.set(t.sky[0]); uniforms.middle.value.set(t.sky[1]); uniforms.low.value.set(t.sky[2]);
    uniforms.sunDir.value.copy(from); uniforms.sunTint.value.set(t.sun[0]).multiplyScalar(state === 'night' ? 0.12 : 1); uniforms.cloud.value = t.cloud; uniforms.haze.value.set(t.fog[0]);
    sun.color.set(t.sun[0]); sun.intensity = t.sun[1]; sun.userData.from = from;
    hemi.color.set(t.hemi[0]); hemi.groundColor.set(t.hemi[1]); hemi.intensity = t.hemi[2];
    fog.color.set(t.fog[0]); fog.density = t.fog[1]; scene.fog = fog;
    renderer.toneMappingExposure = t.exposure;
    scene.environment = surroundings(); scene.environmentIntensity = t.env;
    M.litGlass.emissiveIntensity = t.glow * 1.25; M.room.emissiveIntensity = t.room; M.glow.emissiveIntensity = t.glow * 0.5 + 0.06;
    M.glow.emissive.set('#ffb870');
    M.lantern.emissiveIntensity = t.glow * 3.2; M.sign.emissiveIntensity = t.glow * 0.3;
    halo.visible = pools.visible = t.glow > 0;
    halo.material.opacity = t.glow * (t.wet ? 0.6 : 0.32); poolMaterial.opacity = t.glow * (t.wet ? 0.34 : 0.2);
    rain.visible = t.wet;
    // Rain darkens stone and lets it shine.
    for (const [key, dry, damp] of [['cobble', 0.82, 0.3], ['asphalt', 0.9, 0.25], ['paving', 0.86, 0.34], ['kerb', 0.75, 0.3], ['roof', look.roofKind === 'zinc' ? 0.45 : 0.78, 0.25]]) {
      M[key].roughness = t.wet ? damp : dry; M[key].color.setScalar(t.wet && key !== 'roof' ? 0.56 : 1);
    }
    if (t.wet && reflections) {
      wet = wet || keep(wetQuads.build(THREE));
      if (!mirror && lastCamera) { makeMirror(lastCamera); mirror.level = level; }
    } else dropMirror();
    if (automatic) level = t.wet ? 1 : 0;
    governor.rest();
    applyLevel();
    focus.set(Infinity, 0, 0);
    if (lastCamera) update(0, lastCamera);
  };

  const parkedAt = new THREE.Vector3(Infinity, 0, 0);
  const focus = new THREE.Vector3(Infinity, 0, 0), ahead = new THREE.Vector3(), aim = new THREE.Vector3(), lit = new THREE.Vector3(Infinity, 0, 0);
  /** Each frame: moves the rain, the fountain and the clouds, and keeps shadows and lamp light round the camera. */
  function update(dt, camera) {
    clock += dt;
    uniforms.drift.value = clock * 0.004;
    rain.material.uniforms.time.value = clock % 600;
    for (let i = 0; i < water.length; i += 1) {
      const w = water[i], t = (w.t + clock * w.rate * 0.9) % 1;
      drops[i * 3] = w.x + Math.sin(w.a) * w.out * t; drops[i * 3 + 2] = w.z + Math.cos(w.a) * w.out * t;
      drops[i * 3 + 1] = w.from + w.up * 4 * t * (1 - t) - w.down * t * t;
    }
    dropGeometry.attributes.position.needsUpdate = true;
    M.water.normalMap.offset.set(clock * 0.03, clock * 0.021);
    if (!camera) return;
    lastCamera = camera;
    camera.getWorldPosition(spot);
    if (parkedAt.distanceTo(spot) > 2.5) { parkedAt.copy(spot); parkAround(spot.x, spot.z, QUARTER_LEVELS[level].near); }
    camera.getWorldPosition(rain.material.uniforms.eye.value);
    camera.getWorldDirection(ahead);
    aim.copy(rain.material.uniforms.eye.value).addScaledVector(ahead.setY(0).normalize(), 24).setY(0);
    if (aim.distanceTo(focus) > 3) {
      // Shadows move in whole texels so their edges do not crawl.
      focus.copy(aim);
      sun.target.position.set(Math.round(aim.x * 2) / 2, 0, Math.round(aim.z * 2) / 2);
      sun.position.copy(sun.target.position).addScaledVector(sun.userData.from, 110);
      sun.target.updateMatrixWorld();
    }
    if (QUARTER_TIMES[state].glow && aim.distanceTo(lit) > 2) {
      lit.copy(aim);
      const eye = rain.material.uniforms.eye.value;
      const near = lamps.map((l) => ({ l, d: (l.point[0] - eye.x - ahead.x * 9) ** 2 + (l.point[2] - eye.z - ahead.z * 9) ** 2 + (l.weak ? 60 : 0) })).sort((a, b) => a.d - b.d);
      lights.forEach((light, i) => {
        const one = near[i];
        light.intensity = one ? QUARTER_TIMES[state].glow * (one.l.weak ? 9 : 22) : 0;
        if (one) light.position.set(...one.l.point);
      });
    }
  }
  const eyeNow = new THREE.Vector3(), lookNow = new THREE.Vector3(), eyeThen = new THREE.Vector3(), lookThen = new THREE.Vector3();
  let fovThen = 0, wideThen = 0;
  /** Draws the frame, first mirroring the street when it is wet. */
  function render(camera) {
    if (!lastCamera) update(0, camera);
    const now = performance.now(), gap = now - last;
    last = now;
    if (automatic) {
      const change = governor.frame(gap, level);
      if (change) { level += change; governor.rest(); applyLevel(); update(0, camera); }
    }
    since += 1;
    if (wet && reflections && QUARTER_TIMES[state].wet && (!sun.castShadow || sun.shadow.map)) {
      if (!mirror || mirror.camera !== camera) { dropMirror(); makeMirror(camera); mirror.level = level; drawn = null; }
      // The street stands still, so the picture in the puddles is only drawn again once the eye has moved or turned.
      camera.getWorldPosition(eyeNow); camera.getWorldDirection(lookNow);
      const moved = eyeNow.distanceTo(eyeThen) > 0.06 || lookNow.angleTo(lookThen) > 0.008 || camera.fov !== fovThen || renderer.domElement.width !== wideThen;
      if (mirror !== drawn || (moved && since >= QUARTER_LEVELS[level].every)) {
        mirror.render();
        since = 0; drawn = mirror; eyeThen.copy(eyeNow); lookThen.copy(lookNow); fovThen = camera.fov; wideThen = renderer.domElement.width;
      }
    }
    renderer.render(scene, camera);
  }
  setTime(time);
  update(0, null);

  return {
    group, style: plan.style, seed,
    spawn: { ...plan.spawn },
    streets: plan.streets.map(({ from, to, width }) => ({ from: { ...from }, to: { ...to }, width })),
    plaza: { x: plaza.x, y: QUARTER_KERB, z: plaza.z, width: plaza.x1 - plaza.x0, depth: plaza.z1 - plaza.z0 },
    bounds: { minX: -half.x, maxX: half.x, minZ: -half.z, maxZ: half.z },
    collide: (position, radius) => quarterPush(plan, posts, position, radius),
    ground: (x, z) => quarterFloor(plan, x, z),
    update, render,
    setTime,
    get time() { return state; },
    get quality() { return QUARTER_LEVELS[level].name; },
    /** 'high', 'medium' or 'low' holds that level; 'auto' lets the frame rate choose. */
    setQuality(name) {
      const at2 = QUARTER_LEVELS.findIndex((l) => l.name === name);
      automatic = at2 < 0;
      level = automatic ? (QUARTER_TIMES[state].wet ? 1 : 0) : at2;
      governor.rest(); applyLevel();
      if (lastCamera) update(0, lastCamera);
    },
    dispose() {
      scene.remove(group);
      if (scene.environment === reflected?.texture) scene.environment = null;
      if (scene.fog === fog) scene.fog = null;
      reflected?.dispose(); pmrem.dispose(); mirror?.dispose(); sun.shadow.map?.dispose(); renderer.setPixelRatio(sharp);
      trash.forEach((thing) => thing.dispose());
    },
  };
}

export { cityQuarter };
export { quarterPlan, quarterPush, quarterFloor, quarterThin, quarterGovernor };
