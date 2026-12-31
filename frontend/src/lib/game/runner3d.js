/**
 * An endless three-lane runner: a real person (Microsoft Rocketbox, MIT, with recorded movement) sprints along rail
 * lines through a golden-hour city, an underground line and a harbour; jumps, rolls, changes lanes, runs up ramps onto
 * train roofs, takes coins and power-ups. Every street, train and picture is made here in code. Xroga's own code;
 * three.js and its loader and pass classes are handed in. Metres, seconds; the runner heads toward -z.
 */
import { human } from './humans.js';
import { fitMotions, loadMotions } from './motion.js';
import { cinematicFrame } from './effects.js';
import { keepContext, warmUp } from './trail.js';

const RUNNER_LANE = 2.3;
const RUNNER_ROOF = 3.05;
const RUNNER_PIECE = 24;
const RUNNER_THEMES = ['city', 'metro', 'harbor'];
const runnerClamp = (v, a, b) => Math.max(a, Math.min(b, v));
const runnerDice = (seed = 1) => { let s = (Math.abs(Math.floor(seed)) * 9301 + 49297) % 2147483647 || 1; return () => (s = (s * 48271) % 2147483647) / 2147483647; };

/* ---------------------------------------------------------------- rules */

/*
 * The course is laid row by row. One lane of every row is the way through (clear, a hurdle to jump, a bar to roll
 * under, or a ramp up a train), and it never moves more than one lane at a time into a lane no train stands in, so
 * there is always a way. Oncoming trains run only beside the way.
 */
function runnerCourse(seed = 1) {
  const random = runnerDice(seed), busy = [0, 0, 0], path = [], items = [], coins = [], powers = [];
  let at = 34, safe = 1, before = 0, row = 0, sincePower = 6;
  const pick = (list) => { let t = random() * list.reduce((n, e) => n + e[1], 0); for (const [name, weight] of list) if ((t -= weight) <= 0) return name; return list[0][0]; };
  const line = (lane, from, to, y = 0.9) => { for (let s = from; s <= to; s += 1.7) coins.push({ s, lane, y, taken: false }); };
  return {
    seed, path, items, coins, powers,
    upTo(distance) {
      while (at < distance) {
        row += 1; sincePower += 1;
        const hard = Math.min(1, at / 1400);
        const open = [safe - 1, safe, safe + 1].filter((l) => l >= 0 && l <= 2 && busy[l] < before);
        if (busy[safe] < at) safe = open.length && random() < 0.55 ? open[Math.floor(random() * open.length)] : safe;
        path.push({ s: at, lane: safe - 1 });
        for (let l = 0; l < 3; l += 1) {
          if (busy[l] >= at) continue;
          const lane = l - 1;
          if (l === safe) {
            const kind = row < 3 ? 'clear' : pick([['clear', 3], ['barrier', 2.4], ['gantry', 1.8], ['ramp', 1.1]]);
            if (kind === 'barrier') { items.push({ kind, lane, s: at, long: 0.35 }); for (let k = -3; k <= 3; k += 1) coins.push({ s: at + k * 1.15, lane, y: 0.9 + 1.15 * (1 - (k / 3.6) ** 2), taken: false }); }
            else if (kind === 'gantry') { items.push({ kind, lane, s: at, long: 0.35 }); line(lane, at - 2, at + 2, 0.55); }
            else if (kind === 'ramp') {
              const cars = random() < 0.5 ? 14 : 21;
              items.push({ kind, lane, s: at, long: 6 }, { kind: 'train', lane, s: at + 6, long: cars, base: at + 6, speed: 0 });
              line(lane, at + 8, at + 5 + cars, RUNNER_ROOF + 0.9);
              busy[l] = at + 6 + cars + 9;
            } else if (random() < 0.75) line(lane, at - 4, at + 4);
            if (kind === 'clear' && sincePower > 14) { powers.push({ s: at + 6, lane, y: 1.1, kind: ['magnet', 'shield', 'double'][Math.floor(random() * 3)], taken: false }); sincePower = 0; }
          } else {
            const kind = pick([['clear', 4 - hard * 2.5], ['barrier', 1.2], ['gantry', 1], ['train', 1.5 + hard * 1.6], ['oncoming', hard * 1.6]]);
            if (kind === 'barrier' || kind === 'gantry') items.push({ kind, lane, s: at, long: 0.35 });
            else if (kind !== 'clear') {
              const long = random() < 0.5 ? 14 : 21;
              items.push({ kind: 'train', lane, s: at, long, base: at, speed: kind === 'oncoming' ? 0.6 : 0 });
              busy[l] = at + long + 2;
            }
          }
        }
        before = at;
        at += 17 - hard * 3 + random() * 7;
      }
      return this;
    },
    /* Drop what is far behind, so a long run does not grow without end. */
    forget(distance) { for (const list of [items, coins, powers, path]) while (list.length && list[0].s + (list[0].long || 0) * 3 < distance - 60) list.shift(); },
  };
}

function runnerNew() {
  return { s: 0, x: 0, y: 0, vy: 0, lane: 0, from: 0, grounded: true, roll: 0, queued: false, speed: 11, time: 0, coins: 0, score: 0, alive: true, caught: 0, shield: 0, magnet: 0, double: 0, safe: 0, streak: 0 };
}

/* Where an oncoming train stands now: it closes on the runner and meets them where it was laid. */
const runnerNose = (item, s) => (item.speed ? item.base + (item.base - s) * item.speed : item.s);

/* One step of the run. input: { left, right, up, down } true only on the picture the player asked. Returns what happened. */
function runnerStep(run, input, course, dt = 1 / 60) {
  const events = [];
  if (!run.alive) return events;
  dt = runnerClamp(dt, 0, 0.05);
  run.time += dt;
  run.speed = Math.min(23, 11 + run.time * 0.085) * (run.caught > 5.4 ? 0.8 : 1);
  for (const key of ['caught', 'shield', 'magnet', 'double', 'safe', 'roll']) run[key] = Math.max(0, run[key] - dt);
  if (input.left && run.lane > -1) { run.from = run.lane; run.lane -= 1; events.push({ type: 'lane', way: -1 }); }
  if (input.right && run.lane < 1) { run.from = run.lane; run.lane += 1; events.push({ type: 'lane', way: 1 }); }
  if (input.up && run.grounded) { run.vy = 8.4; run.grounded = false; run.roll = 0; events.push({ type: 'jump' }); }
  if (input.down) {
    if (run.grounded) { run.roll = 0.72; events.push({ type: 'roll' }); }
    else { run.vy = Math.min(run.vy, -13); run.queued = true; }
  }
  const was = run.s;
  run.s += run.speed * dt;
  run.score += run.speed * dt * (run.double > 0 ? 2 : 1);
  const target = run.lane * RUNNER_LANE, gap = target - run.x;
  run.x += Math.sign(gap) * Math.min(Math.abs(gap), dt * (9 + run.speed * 0.35));

  // What is underfoot: the ground, a ramp, or a train roof.
  let floor = 0;
  for (const item of course.items) {
    if (Math.abs(run.x - item.lane * RUNNER_LANE) > 1.15) continue;
    const nose = runnerNose(item, run.s);
    if (run.s < nose - 0.3 || run.s > nose + item.long + 0.2) continue;
    if (item.kind === 'ramp') { const h = RUNNER_ROOF * runnerClamp((run.s - nose) / item.long, 0, 1); if (run.y > h - 0.8) floor = Math.max(floor, h); }
    else if (item.kind === 'train' && run.y > RUNNER_ROOF - 0.55) floor = Math.max(floor, RUNNER_ROOF);
  }
  if (!run.grounded || floor < run.y - 0.05) {
    run.grounded = false;
    run.vy -= 26 * dt; run.y += run.vy * dt;
    if (run.y <= floor && run.vy <= 0) {
      run.y = floor; run.vy = 0; run.grounded = true; events.push({ type: 'land' });
      if (run.queued) { run.roll = 0.72; run.queued = false; events.push({ type: 'roll' }); }
    }
  } else { run.y = floor; run.vy = 0; }

  // Coins and power-ups.
  const tall = run.roll > 0 ? 0.9 : 1.75;
  for (const coin of course.coins) {
    if (coin.taken || coin.s < run.s - 2) continue;
    if (coin.s > run.s + 9) continue;
    const dx = coin.lane * RUNNER_LANE + (coin.pull || 0) - run.x, ds = coin.s - run.s, dy = coin.y - (run.y + tall * 0.5);
    if (run.magnet > 0 && ds < 7 && ds > -1) { const k = Math.min(1, dt * 9); coin.pull = (coin.pull || 0) + (run.x - coin.lane * RUNNER_LANE - (coin.pull || 0)) * k; coin.y += (run.y + 0.9 - coin.y) * k; coin.s += (run.s - coin.s) * k; }
    if (Math.abs(ds) < 0.8 && Math.abs(dx) < 1 && Math.abs(dy) < 1.15) { coin.taken = true; run.coins += 1; run.score += run.double > 0 ? 20 : 10; run.streak += 1; events.push({ type: 'coin', streak: run.streak }); }
  }
  for (const power of course.powers) {
    if (power.taken || Math.abs(power.s - run.s) > 0.9 || Math.abs(power.lane * RUNNER_LANE - run.x) > 1 || Math.abs(power.y - run.y - tall * 0.5) > 1.2) continue;
    power.taken = true; run[power.kind] = power.kind === 'shield' ? 12 : 9; events.push({ type: 'power', kind: power.kind });
  }

  // What is in the way.
  for (const item of course.items) {
    if (item.gone || item.kind === 'ramp' || run.safe > 0) continue;
    const nose = runnerNose(item, run.s), half = item.kind === 'train' ? 1.15 : 1;
    if (run.s + 0.3 < nose || run.s - 0.3 > nose + item.long || Math.abs(run.x - item.lane * RUNNER_LANE) > half) continue;
    const hit = item.kind === 'barrier' ? run.y < 0.75 : item.kind === 'gantry' ? run.y + tall > 1.2 && run.y < 2.2 : run.y < RUNNER_ROOF - 0.55;
    if (!hit) continue;
    // Stepping into the side of a train throws the runner back; meeting a thing head on ends it.
    const side = item.kind === 'train' && was + 0.3 >= runnerNose(item, was) && run.lane === item.lane && run.from !== run.lane;
    if (side) {
      run.lane = run.from; run.safe = 0.35; events.push({ type: 'bump' });
      if (run.caught > 0 && !(run.shield > 0)) { run.alive = false; events.push({ type: 'crash', why: 'caught' }); }
      run.caught = 6;
    } else if (run.shield > 0) { run.shield = 0; run.safe = 1; item.gone = true; events.push({ type: 'smash', item }); }
    else { run.alive = false; run.streak = 0; events.push({ type: 'crash', why: item.kind }); }
    break;
  }
  return events;
}

/* ---------------------------------------------------------------- building */

/* Gathers shapes by material and hands back one mesh for each, so a whole street costs a few draws. */
function runnerBuilder(THREE) {
  const groups = new Map(), tint = new THREE.Color(), v = new THREE.Vector3(), n = new THREE.Vector3(), turn = new THREE.Matrix3();
  const group = (key) => { let g = groups.get(key); if (!g) { g = { p: [], n: [], u: [], c: [] }; groups.set(key, g); } return g; };
  const quad = (key, a, b, c, d, colour = '#ffffff', uv = [0, 0, 1, 1]) => {
    const g = group(key);
    tint.set(colour);
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    n.set(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx).normalize();
    const at = [[a, uv[0], uv[1]], [b, uv[2], uv[1]], [c, uv[2], uv[3]], [d, uv[0], uv[3]]];
    for (const i of [0, 1, 2, 0, 2, 3]) { const [p, s, t] = at[i]; g.p.push(...p); g.n.push(n.x, n.y, n.z); g.u.push(s, t); g.c.push(tint.r, tint.g, tint.b); }
  };
  return {
    quad,
    /* A box by its centre; unit is how many metres one turn of the picture covers. */
    box(key, x, y, z, w, h, d, colour, unit = 2) {
      const a = x - w / 2, b = x + w / 2, c = y - h / 2, e = y + h / 2, f = z - d / 2, g = z + d / 2;
      const U = (p, q) => [0, 0, p / unit, q / unit];
      quad(key, [a, c, g], [b, c, g], [b, e, g], [a, e, g], colour, U(w, h));
      quad(key, [b, c, f], [a, c, f], [a, e, f], [b, e, f], colour, U(w, h));
      quad(key, [b, c, g], [b, c, f], [b, e, f], [b, e, g], colour, U(d, h));
      quad(key, [a, c, f], [a, c, g], [a, e, g], [a, e, f], colour, U(d, h));
      quad(key, [a, e, g], [b, e, g], [b, e, f], [a, e, f], colour, U(w, d));
      if (c > 0.3) quad(key, [a, c, f], [b, c, f], [b, c, g], [a, c, g], colour, U(w, d));
    },
    /* Any three.js shape, placed by a matrix. */
    add(key, geometry, matrix, colour = '#ffffff') {
      const g = group(key), flat = geometry.index ? geometry.toNonIndexed() : geometry, p = flat.getAttribute('position'), normal = flat.getAttribute('normal'), uv = flat.getAttribute('uv');
      tint.set(colour); turn.getNormalMatrix(matrix);
      for (let i = 0; i < p.count; i += 1) {
        v.fromBufferAttribute(p, i).applyMatrix4(matrix); g.p.push(v.x, v.y, v.z);
        v.fromBufferAttribute(normal, i).applyMatrix3(turn).normalize(); g.n.push(v.x, v.y, v.z);
        g.u.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0); g.c.push(tint.r, tint.g, tint.b);
      }
      if (flat !== geometry) flat.dispose();
    },
    meshes(materials, { cast = true, receive = true } = {}) {
      const out = new THREE.Group();
      for (const [key, g] of groups) {
        const geometry = new THREE.BufferGeometry();
        for (const [name, list, size] of [['position', g.p, 3], ['normal', g.n, 3], ['uv', g.u, 2], ['color', g.c, 3]]) geometry.setAttribute(name, new THREE.Float32BufferAttribute(list, size));
        geometry.computeBoundingSphere();
        const mesh = new THREE.Mesh(geometry, materials[key]);
        mesh.castShadow = cast && !/^(glow|water|ground)/.test(key); mesh.receiveShadow = receive && !/^glow/.test(key);
        out.add(mesh);
      }
      return out;
    },
  };
}

function runnerCanvas(THREE, w, h, draw, { srgb = true, repeat = true } = {}) {
  if (typeof document !== 'object') return null;
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  const texture = new THREE.CanvasTexture(canvas);
  if (srgb) texture.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { texture.wrapS = texture.wrapT = THREE.RepeatWrapping; }
  texture.anisotropy = 8;
  return texture;
}

const runnerSpeckle = (g, w, h, many, dark, light, size = 2, random = runnerDice(5)) => {
  for (let i = 0; i < many; i += 1) { g.fillStyle = random() < 0.5 ? dark : light; g.fillRect(random() * w, random() * h, 1 + random() * size, 1 + random() * size); }
};

/* One block of wall with four windows across and four floors: its colour, which windows are lit, and how shiny each part is. */
function runnerFacade(THREE, kind, seed) {
  const random = runnerDice(seed), W = 512, H = 512, cells = [];
  for (let row = 0; row < 4; row += 1) for (let col = 0; col < 4; col += 1) cells.push({ x: col * 128, y: row * 128, lit: random() < 0.2, blind: random(), sky: random() });
  const wall = [['#8c4a35', '#7a3f2f', '#9a5940'], ['#cbb59a', '#bfa88c', '#d6c3aa'], ['#5d6a74', '#54606a', '#687580']][kind];
  const window_ = (c) => [c.x + 30, c.y + 24, 68, 84];
  const colour = runnerCanvas(THREE, W, H, (g) => {
    g.fillStyle = wall[0]; g.fillRect(0, 0, W, H);
    if (kind === 0) for (let y = 0; y < H; y += 10) for (let x = (y / 10) % 2 ? -12 : 0; x < W; x += 24) { g.fillStyle = wall[Math.floor(random() * 3)]; g.fillRect(x + 1, y + 1, 22, 8); }
    runnerSpeckle(g, W, H, 2600, 'rgba(0,0,0,.14)', 'rgba(255,240,220,.1)', 3);
    for (const c of cells) {
      const [x, y, w, h] = window_(c);
      g.fillStyle = kind === 2 ? '#2b333b' : '#e2d5c0'; g.fillRect(x - 6, y - 6, w + 12, h + 12);
      const glass = g.createLinearGradient(x, y, x + w * 0.6, y + h);
      glass.addColorStop(0, c.sky < 0.5 ? '#9fb8d0' : '#e7b98a'); glass.addColorStop(0.45, '#3c4a5c'); glass.addColorStop(1, '#151b25');
      g.fillStyle = c.lit ? '#ffcf87' : glass; g.fillRect(x, y, w, h);
      if (c.blind < 0.4) { g.fillStyle = c.blind < 0.2 ? '#cdbfa5' : '#7d5b46'; g.fillRect(x, y, w, h * (0.2 + c.blind)); }
      g.fillStyle = kind === 2 ? '#20272e' : '#d8cab3'; g.fillRect(x + w / 2 - 2, y, 4, h); g.fillRect(x, y + h * 0.42, w, 4);
      g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x - 10, y + h + 6, w + 20, 6);
      g.fillStyle = '#d9c9ae'; g.fillRect(x - 10, y + h + 1, w + 20, 6);
      // Rain has drawn dirt down from the sill.
      const stain = g.createLinearGradient(0, y + h + 12, 0, y + h + 36); stain.addColorStop(0, 'rgba(20,10,5,.25)'); stain.addColorStop(1, 'rgba(20,10,5,0)');
      g.fillStyle = stain; g.fillRect(x, y + h + 12, w, 24);
    }
  });
  const glow = runnerCanvas(THREE, W, H, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
    for (const c of cells) if (c.lit) { const [x, y, w, h] = window_(c); g.fillStyle = '#b97a35'; g.fillRect(x, y + h * (c.blind < 0.4 ? 0.2 + c.blind : 0), w, h * (c.blind < 0.4 ? 0.8 - c.blind : 1)); g.fillStyle = '#000'; g.fillRect(x + w / 2 - 2, y, 4, h); }
  });
  const gloss = runnerCanvas(THREE, W, H, (g) => {
    g.fillStyle = 'rgb(0,225,0)'; g.fillRect(0, 0, W, H);
    for (const c of cells) { g.fillStyle = 'rgb(0,28,0)'; g.fillRect(...window_(c)); }
  }, { srgb: false });
  return new THREE.MeshStandardMaterial({ map: colour, emissiveMap: glow, emissive: glow ? 0xffffff : 0, emissiveIntensity: 1.5, roughnessMap: gloss, roughness: 1, metalness: 0.15, vertexColors: true });
}

/* Wet street: dark aggregate, patches of standing water that mirror the sky. */
function runnerStreet(THREE, seed, base, grit, puddles) {
  const size = 512;
  const water = (g, fill) => {
    const random = runnerDice(seed + 3);
    for (let i = 0; i < puddles; i += 1) {
      const x = random() * size, y = random() * size, r = 18 + random() * 60;
      for (let k = 0; k < 7; k += 1) {
        const px = x + (random() - 0.5) * r * 1.6, py = y + (random() - 0.5) * r * 2.4, pr = r * (0.3 + random() * 0.6);
        for (const ox of [-size, 0, size]) for (const oy of [-size, 0, size]) { const soft = g.createRadialGradient(px + ox, py + oy, pr * 0.5, px + ox, py + oy, pr); soft.addColorStop(0, fill(1)); soft.addColorStop(1, fill(0)); g.fillStyle = soft; g.fillRect(px + ox - pr, py + oy - pr, pr * 2, pr * 2); }
      }
    }
  };
  const map = runnerCanvas(THREE, size, size, (g) => {
    g.fillStyle = base; g.fillRect(0, 0, size, size);
    runnerSpeckle(g, size, size, 9000, 'rgba(0,0,0,.28)', grit, 2, runnerDice(seed));
    water(g, (a) => `rgba(8,12,18,${a * 0.5})`);
  });
  const rough = runnerCanvas(THREE, size, size, (g) => { g.fillStyle = 'rgb(0,205,0)'; g.fillRect(0, 0, size, size); water(g, (a) => `rgba(0,14,0,${a})`); }, { srgb: false });
  return new THREE.MeshStandardMaterial({ map, roughnessMap: rough, roughness: 1, metalness: 0.06, vertexColors: true, envMapIntensity: 1.5 });
}

/* Posters and shop signs, eight on one sheet; every name is made up. */
function runnerSigns(THREE) {
  const words = [['NORTHLINE', 'every 4 minutes', '#0f4c5c', '#f2e9d8'], ['KOI & CO', 'noodle house', '#9c2c1c', '#ffe3b0'], ['SOLSTICE', 'summer festival', '#e0862b', '#2b1a12'], ['PAPER MOON', 'books \u00B7 coffee', '#1f2a44', '#e8d9a8'],
    ['VERDANT', 'grown in town', '#2f5d3a', '#eef4d9'], ['TIDE RUN 10K', 'harbour loop', '#d7d2c4', '#1d3a4a'], ['LUMEN', 'repair \u00B7 reuse', '#3a2c52', '#ffd56b'], ['ORBIT RADIO', '98.4', '#111418', '#69e0c4']];
  return runnerCanvas(THREE, 1024, 1024, (g) => {
    words.forEach(([big, small, back, ink], i) => {
      const x = (i % 2) * 512, y = Math.floor(i / 2) * 256;
      g.fillStyle = back; g.fillRect(x, y, 512, 256);
      g.fillStyle = ink; g.globalAlpha = 0.14; g.beginPath(); g.arc(x + 400, y + 60, 130, 0, 7); g.fill(); g.globalAlpha = 1;
      g.textAlign = 'center'; g.font = `800 ${big.length > 9 ? 56 : 74}px system-ui, sans-serif`; g.fillText(big, x + 256, y + 132);
      g.font = '500 30px system-ui, sans-serif'; g.fillText(small, x + 256, y + 188);
      g.strokeStyle = ink; g.lineWidth = 6; g.strokeRect(x + 16, y + 16, 480, 224);
    });
  }, { repeat: false });
}
const runnerSignUv = (i) => [(i % 2) * 0.5, 1 - (Math.floor(i / 2) + 1) * 0.25, (i % 2) * 0.5 + 0.5, 1 - Math.floor(i / 2) * 0.25];

function runnerMaterials(THREE) {
  const std = (more) => new THREE.MeshStandardMaterial({ vertexColors: true, ...more });
  const noisy = (base, many, size = 256) => runnerCanvas(THREE, size, size, (g) => { g.fillStyle = base; g.fillRect(0, 0, size, size); runnerSpeckle(g, size, size, many, 'rgba(0,0,0,.2)', 'rgba(255,255,255,.14)', 3); });
  const signs = runnerSigns(THREE);
  const tiles = runnerCanvas(THREE, 256, 256, (g) => {
    g.fillStyle = '#6d726f'; g.fillRect(0, 0, 256, 256);
    const random = runnerDice(11);
    for (let y = 0; y < 8; y += 1) for (let x = -1; x < 4; x += 1) { const l = 196 + Math.floor(random() * 34); g.fillStyle = `rgb(${l - 6},${l},${l - 8})`; g.fillRect(x * 64 + (y % 2) * 32 + 2, y * 32 + 2, 60, 28); }
    runnerSpeckle(g, 256, 256, 500, 'rgba(60,40,20,.12)', 'rgba(255,255,255,.1)', 6);
  });
  const corrugated = runnerCanvas(THREE, 128, 128, (g) => {
    for (let x = 0; x < 128; x += 1) { const l = 190 + Math.round(55 * Math.sin((x / 16) * Math.PI)); g.fillStyle = `rgb(${l},${l},${l})`; g.fillRect(x, 0, 1, 128); }
    runnerSpeckle(g, 128, 128, 260, 'rgba(90,40,10,.25)', 'rgba(255,255,255,.15)', 3);
  });
  return {
    paint: std({ roughness: 0.82, map: noisy('#f4f4f4', 700) }),
    metal: std({ roughness: 0.34, metalness: 0.85 }),
    wet: std({ roughness: 0.32, metalness: 0.25 }),
    glass: std({ roughness: 0.06, metalness: 0.9, envMapIntensity: 1.6 }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: true }),
    signs: new THREE.MeshStandardMaterial({ map: signs, emissiveMap: signs, emissive: signs ? 0xffffff : 0, emissiveIntensity: 0.3, roughness: 0.5, vertexColors: true }),
    tiles: std({ map: tiles, roughness: 0.24, metalness: 0.08 }),
    corrugated: std({ map: corrugated, roughness: 0.55, metalness: 0.4 }),
    concrete: std({ map: noisy('#d9d6cf', 2400), roughness: 0.9 }),
    facade0: runnerFacade(THREE, 0, 3), facade1: runnerFacade(THREE, 1, 8), facade2: runnerFacade(THREE, 2, 13),
    ground: runnerStreet(THREE, 2, '#3b3a3c', 'rgba(190,180,170,.3)', 9),
    groundMetro: runnerStreet(THREE, 7, '#2a2826', 'rgba(150,130,110,.35)', 4),
    groundHarbor: runnerStreet(THREE, 9, '#5d564e', 'rgba(230,215,190,.3)', 7),
    water: new THREE.MeshStandardMaterial({ color: '#12303b', roughness: 0.08, metalness: 0.85, vertexColors: false, envMapIntensity: 1.7 }),
  };
}

/* The three rail lines with their sleepers and ballast, under every theme. */
function runnerTracks(b, groundKey) {
  const half = RUNNER_PIECE / 2;
  b.quad(groundKey, [-4, 0, half], [4, 0, half], [4, 0, -half], [-4, 0, -half], '#ffffff', [0, 0, 1.6, 4.8]);
  for (const lane of [-1, 0, 1]) {
    const x = lane * RUNNER_LANE;
    for (let z = -half + 0.3; z < half; z += 0.75) b.box('paint', x, 0.025, z, 1.9, 0.05, 0.28, '#4a3526');
    for (const side of [-0.66, 0.66]) { b.box('metal', x + side, 0.085, 0, 0.09, 0.09, RUNNER_PIECE, '#8c8f94'); b.box('wet', x + side, 0.05, 0, 0.2, 0.03, RUNNER_PIECE, '#3a2a1e'); }
  }
}

function runnerCityPiece(THREE, b, random) {
  const half = RUNNER_PIECE / 2, m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1);
  const place = (x, y, z, sx = 1, sy = 1, sz = 1, ry = 0, rz = 0) => m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(new THREE.Euler(0, ry, rz)), one.set(sx, sy, sz));
  const pole = new THREE.CylinderGeometry(0.06, 0.08, 1, 8), leaf = new THREE.IcosahedronGeometry(1, 1), tank = new THREE.CylinderGeometry(1, 1, 1.6, 12), cap = new THREE.ConeGeometry(1.15, 0.6, 12);
  const lp = leaf.getAttribute('position');
  for (let i = 0; i < lp.count; i += 1) { const k = 0.75 + 0.5 * Math.abs(Math.sin(lp.getX(i) * 12.9 + lp.getY(i) * 78.2 + lp.getZ(i) * 37.7)); lp.setXYZ(i, lp.getX(i) * k, lp.getY(i) * k, lp.getZ(i) * k); }
  runnerTracks(b, 'ground');
  for (const side of [-1, 1]) {
    b.box('concrete', side * 4.15, 0.12, 0, 0.3, 0.24, RUNNER_PIECE, '#b8b0a2');
    b.box('concrete', side * 5.9, 0.09, 0, 3.2, 0.18, RUNNER_PIECE, '#8d857a', 1.5);
    // A row of buildings, each its own height and kind.
    let z = -half;
    while (z < half - 1) {
      const long = Math.min(half - z, 7 + random() * 7), high = 9 + Math.floor(random() * 5) * 3, kind = Math.floor(random() * 3), x = side * (7.5 + random() * 0.5), mid = z + long / 2;
      const tone = ['#ffffff', '#e8dccd', '#f4d9c4', '#d5dde2'][Math.floor(random() * 4)];
      // The street face is one picture of windows, four by four to every twelve metres.
      const u = [0, 0, long / 12, (high - 3.4) / 12], near = z + long - 0.05, far = z + 0.05;
      if (side < 0) b.quad(`facade${kind}`, [x, 3.4, near], [x, 3.4, far], [x, high, far], [x, high, near], tone, u);
      else b.quad(`facade${kind}`, [x, 3.4, far], [x, 3.4, near], [x, high, near], [x, high, far], tone, u);
      // The end walls, seen as the runner comes up the street.
      const back = x + side * 7;
      b.quad(`facade${kind}`, [Math.min(x, back), 0, near], [Math.max(x, back), 0, near], [Math.max(x, back), high, near], [Math.min(x, back), high, near], tone, [0, 0, 7 / 12, high / 12]);
      b.box('concrete', x + side * 3.6, high + 0.15, mid, 7.4, 0.3, long - 0.1, '#6e655c');
      b.box('concrete', x - side * 0.12, high - 0.1, mid, 0.55, 0.45, long, '#c9bba5');
      b.box('concrete', x - side * 0.08, 3.4, mid, 0.4, 0.3, long, '#c9bba5');
      for (let y = 6.4; y < high - 2; y += 3) b.box('concrete', x - side * 0.05, y, mid, 0.14, 0.1, long - 0.2, '#b9ab95');
      for (const edge of [z + 0.18, z + long - 0.18]) b.box('concrete', x - side * 0.1, high / 2 + 1.7, edge, 0.24, high - 3.4, 0.34, '#bcae98');
      // Ground floor: piers, lit shop windows, a sign and an awning.
      b.box('paint', x + side * 0.25, 1.7, mid, 0.2, 3.4, long - 0.1, '#2b2320');
      const bays = Math.max(1, Math.floor(long / 3.2)), bay = long / bays;
      for (let i = 0; i < bays; i += 1) {
        const c = z + bay * (i + 0.5);
        b.box('concrete', x, 1.5, c - bay / 2 + 0.15, 0.5, 3, 0.3, '#5c4d42');
        if (random() < 0.62) {
          b.box('glow', x + side * 0.08, 1.45, c, 0.06, 2, bay - 0.7, ['#6b4a26', '#5a3a20', '#31505a', '#70542f'][Math.floor(random() * 4)]);
          for (let k = 0; k < 5; k += 1) b.box('paint', x + side * 0.02, 0.9 + (k % 2) * 0.55, c - bay / 2 + 0.7 + k * ((bay - 1.4) / 4), 0.05, 0.3 + random() * 0.5, 0.18, '#1d140f');
        } else { b.box('wet', x + side * 0.08, 1.25, c, 0.1, 2.5, bay - 0.9, ['#355a52', '#6e2f23', '#2d3a55'][Math.floor(random() * 3)]); b.box('metal', x, 1.2, c + bay / 2 - 0.75, 0.08, 0.3, 0.06, '#c9a45c'); }
        for (const f of [c - bay / 2 + 0.4, c, c + bay / 2 - 0.4]) b.box('metal', x - side * 0.02, 1.45, f, 0.06, 2.1, 0.06, '#2a2a2c');
      }
      const sign = Math.floor(random() * 8), sw = Math.min(long - 1.4, 4.4), sx = x - side * 0.34;
      const face = side < 0 ? [[sx, 2.78, mid + sw / 2], [sx, 2.78, mid - sw / 2], [sx, 3.62, mid - sw / 2], [sx, 3.62, mid + sw / 2]] : [[sx, 2.78, mid - sw / 2], [sx, 2.78, mid + sw / 2], [sx, 3.62, mid + sw / 2], [sx, 3.62, mid - sw / 2]];
      b.quad('signs', ...face, '#ffffff', runnerSignUv(sign));
      if (random() < 0.75) {
        const colour = ['#a8382a', '#1f5c58', '#c57a22', '#30456e'][Math.floor(random() * 4)], stripes = Math.max(3, Math.floor((long - 1) / 0.7)), w = (long - 1) / stripes;
        for (let i = 0; i < stripes; i += 1) {
          const a = z + 0.5 + i * w, c = i % 2 ? '#e8dcc4' : colour, p = [[x - side * 0.1, 2.75, a], [x - side * 1.35, 2.3, a], [x - side * 1.35, 2.3, a + w], [x - side * 0.1, 2.75, a + w]];
          if (side < 0) b.quad('paint', p[3], p[2], p[1], p[0], c); else b.quad('paint', ...p, c);
          b.box('paint', x - side * 1.35, 2.19, a + w / 2, 0.04, 0.22, w, c);
        }
      }
      // Fire escapes: landings, rails and the ladders between.
      if (random() < 0.7 && kind !== 2) {
        const c = z + 1.6 + random() * Math.max(0.1, long - 4), fx = x - side * 0.75;
        for (let y = 4.6; y < high - 1.5; y += 3) {
          b.box('metal', fx, y, c, 1.2, 0.07, 2.6, '#2c2a29');
          b.box('metal', fx - side * 0.55, y + 0.95, c, 0.05, 0.05, 2.6, '#2c2a29');
          for (let k = -1.25; k <= 1.26; k += 0.42) b.box('metal', fx - side * 0.55, y + 0.5, c + k, 0.03, 0.9, 0.03, '#2c2a29');
          for (let k = 0; k < 11; k += 1) b.box('metal', fx + side * 0.15, y + 0.15 + k * 0.27, c - 0.9 + k * 0.17, 0.6, 0.04, 0.12, '#2c2a29');
        }
      }
      for (let k = 0; k < 3; k += 1) if (random() < 0.5) { const y = 5 + Math.floor(random() * ((high - 5) / 3)) * 3, c = z + 1 + random() * (long - 2); b.box('metal', x - side * 0.3, y, c, 0.55, 0.45, 0.8, '#a9a49a'); b.box('paint', x - side * 0.58, y, c, 0.02, 0.3, 0.62, '#3a3a3a'); }
      if (random() < 0.45) {
        const tx = x + side * 3, th = high + 2.2;
        for (const [dx, dz] of [[-0.6, -0.6], [0.6, -0.6], [-0.6, 0.6], [0.6, 0.6]]) b.box('metal', tx + dx, high + 0.9, mid + dz, 0.12, 1.4, 0.12, '#33302d');
        b.add('paint', tank, place(tx, th, mid), '#7b5a41'); b.add('metal', cap, place(tx, th + 1.1, mid), '#55504a');
      }
      z += long;
    }
    // Street furniture along the pavement.
    for (let k = -half + 3; k < half; k += 9) {
      const x = side * 4.75, what = random();
      if (what < 0.42) {
        b.add('metal', pole, place(x, 2.2, k, 1, 4.4, 1), '#23272b');
        b.box('metal', x - side * 0.45, 4.4, k, 1, 0.07, 0.07, '#23272b');
        b.box('glow', x - side * 0.9, 4.28, k, 0.32, 0.14, 0.32, '#ffdca0');
      } else if (what < 0.75) {
        b.add('paint', pole, place(x + side * 0.2, 1, k, 2.2, 2, 2.2), '#4d3626');
        for (let i = 0; i < 5; i += 1) b.add('paint', leaf, place(x + side * 0.2 + (random() - 0.5) * 1.2, 2.6 + random() * 1.2, k + (random() - 0.5) * 1.2, 0.8, 0.7, 0.8, random() * 6), ['#4f6b2c', '#63802f', '#7c8f35', '#8a7a2e'][Math.floor(random() * 4)]);
        b.box('concrete', x + side * 0.2, 0.32, k, 1, 0.3, 1, '#786f64');
      } else {
        b.box('paint', x + side * 0.4, 0.55, k, 0.55, 0.75, 0.55, '#285246'); b.box('metal', x + side * 0.4, 0.97, k, 0.62, 0.08, 0.62, '#2a2d30');
        b.box('paint', x + side * 0.6, 0.6, k + 1.5, 0.5, 0.08, 1.6, '#80562f'); b.box('paint', x + side * 0.88, 0.95, k + 1.5, 0.08, 0.45, 1.6, '#80562f');
      }
    }
  }
  // Wires and their frame over the lines.
  for (const side of [-1, 1]) b.box('metal', side * 3.9, 3.1, -4, 0.16, 6.2, 0.16, '#3b3f43');
  b.box('metal', 0, 6.1, -4, 7.9, 0.12, 0.12, '#3b3f43');
  for (const lane of [-1, 0, 1]) { b.box('metal', lane * RUNNER_LANE, 5.5, 0, 0.025, 0.025, RUNNER_PIECE, '#17181a'); b.box('metal', lane * RUNNER_LANE, 5.8, -4, 0.03, 0.55, 0.03, '#17181a'); }
  for (const g of [pole, leaf, tank, cap]) g.dispose();
}

function runnerMetroPiece(THREE, b, random) {
  const half = RUNNER_PIECE / 2;
  runnerTracks(b, 'groundMetro');
  for (const side of [-1, 1]) {
    b.box('concrete', side * 5.6, 0.45, 0, 3, 0.9, RUNNER_PIECE, '#77736b', 1.5);
    b.box('paint', side * 4.16, 0.93, 0, 0.14, 0.05, RUNNER_PIECE, '#e9b325');
    const x = side * 7.1;
    if (side < 0) b.quad('tiles', [x, 0.9, half], [x, 0.9, -half], [x, 4.2, -half], [x, 4.2, half], '#ffffff', [0, 0, 16, 2.2]);
    else b.quad('tiles', [x, 0.9, -half], [x, 0.9, half], [x, 4.2, half], [x, 4.2, -half], '#ffffff', [0, 0, 16, 2.2]);
    b.box('wet', x - side * 0.04, 2.55, 0, 0.05, 0.22, RUNNER_PIECE, random() < 0.5 ? '#1f7a70' : '#b0452b');
    for (let k = -half + 4; k < half; k += 8) {
      const sx = x - side * 0.07, w = 2.6, sign = Math.floor(random() * 8);
      const face = side < 0 ? [[sx, 1.3, k + w / 2], [sx, 1.3, k - w / 2], [sx, 2.35, k - w / 2], [sx, 2.35, k + w / 2]] : [[sx, 1.3, k - w / 2], [sx, 1.3, k + w / 2], [sx, 2.35, k + w / 2], [sx, 2.35, k - w / 2]];
      b.quad('signs', ...face, '#ffffff', runnerSignUv(sign));
      for (const dz of [-w / 2 - 0.05, w / 2 + 0.05]) b.box('metal', sx, 1.82, k + dz, 0.06, 1.15, 0.08, '#9da3a8');
      if (random() < 0.6) { b.box('paint', side * 6.4, 1.35, k + 3, 0.5, 0.08, 1.8, '#6d4a2c'); b.box('metal', side * 6.4, 1.12, k + 3, 0.4, 0.4, 0.1, '#3c4044'); }
    }
    // Iron columns at the platform edge.
    for (let k = -half + 2; k < half; k += 6) {
      b.box('paint', side * 4.5, 2.75, k, 0.32, 3.7, 0.32, '#2d5a55');
      b.box('metal', side * 4.5, 4.5, k, 0.6, 0.18, 0.6, '#48706a');
      b.box('metal', side * 4.5, 1.02, k, 0.52, 0.2, 0.52, '#48706a');
      b.box('glow', side * 4.33, 3.2, k, 0.03, 0.5, 0.12, '#e9f6ff');
    }
    for (const [y, r, c] of [[4.35, 0.14, '#8b5a3c'], [4.6, 0.09, '#7c8288'], [4.82, 0.06, '#232323']]) b.box('metal', side * 6.9, y, 0, r, r, RUNNER_PIECE, c);
  }
  // The vault, in flat strips, with ribs and lamps.
  const arc = (a, r) => [-Math.cos(a) * 7.1 * r, 4.2 + Math.sin(a) * 2.7 * r];
  for (let i = 0; i < 10; i += 1) {
    const [x0, y0] = arc((i / 10) * Math.PI, 1), [x1, y1] = arc(((i + 1) / 10) * Math.PI, 1);
    b.quad('concrete', [x0, y0, -half], [x0, y0, half], [x1, y1, half], [x1, y1, -half], i % 3 ? '#77716a' : '#6a655f', [i, 0, i + 1, 10]);
    for (const k of [-half + 0.3, 0]) {
      const [a0, b0] = arc((i / 10) * Math.PI, 0.965), [a1, b1] = arc(((i + 1) / 10) * Math.PI, 0.965);
      b.quad('concrete', [a0, b0, k + 0.25], [a1, b1, k + 0.25], [x1, y1, k + 0.25], [x0, y0, k + 0.25], '#a49a8b');
      b.quad('concrete', [a0, b0, k - 0.25], [a0, b0, k + 0.25], [a1, b1, k + 0.25], [a1, b1, k - 0.25], '#b5ab9b');
    }
  }
  for (const x of [-2.6, 2.6]) for (let k = -half + 3; k < half; k += 6) { b.box('metal', x, 6.35, k, 0.34, 0.1, 2.3, '#c5cacd'); b.box('glow', x, 6.28, k, 0.22, 0.05, 2.1, '#fff1d0'); }
}

function runnerHarborPiece(THREE, b, random) {
  const half = RUNNER_PIECE / 2, m = new THREE.Matrix4(), post = new THREE.CylinderGeometry(0.16, 0.22, 0.6, 10);
  runnerTracks(b, 'groundHarbor');
  const colours = ['#a7442e', '#2e5f7a', '#c78d2c', '#3f6b4a', '#7b3b55', '#b9b3a6'];
  // Left: stacked containers and a warehouse or two.
  b.box('concrete', -6, 0.05, 0, 4, 0.1, RUNNER_PIECE, '#8a8073');
  for (let z = -half + 3.2; z < half; z += 6.4) {
    const tall = 1 + Math.floor(random() * 3), x = -6.6 - random() * 1.2;
    for (let i = 0; i < tall; i += 1) {
      const c = colours[Math.floor(random() * 6)], dz = (random() - 0.5) * 0.3, y = 1.4 + i * 2.66;
      b.box('corrugated', x, y, z + dz, 2.5, 2.55, 6, c, 1.1);
      for (const ez of [-3.02, 3.02]) { b.box('metal', x, y - 1.24, z + dz + ez * 0.99, 2.54, 0.12, 0.1, '#35332f'); b.box('metal', x, y + 1.24, z + dz + ez * 0.99, 2.54, 0.12, 0.1, '#35332f'); }
      for (const ex of [-1.22, -0.45, 0.45, 1.22]) b.box('metal', x + ex, y, z + dz + 3.04, 0.07, 2.4, 0.05, '#8d8a83');
    }
    const far = -11 - random() * 4, h = 5 + random() * 5;
    b.box('corrugated', far - 3, h / 2, z, 6, h, 6.2, random() < 0.5 ? '#8c7660' : '#6f7d82', 2);
    b.box('metal', far - 3, h + 0.2, z, 6.6, 0.3, 6.4, '#4b4640');
    if (random() < 0.6) b.box('glow', far + 0.02, h * 0.55, z, 0.04, 0.7, 2.4, '#c9883d');
  }
  // Right: the quay edge, bollards, lamps, water and a crane.
  b.box('concrete', 4.6, -0.55, 0, 0.9, 1.5, RUNNER_PIECE, '#9b9184', 1.5);
  b.box('paint', 4.2, 0.22, 0, 0.14, 0.1, RUNNER_PIECE, '#d7a11f');
  b.quad('water', [5, -1.1, half], [140, -1.1, half], [140, -1.1, -half], [5, -1.1, -half]);
  for (let z = -half + 2; z < half; z += 4) { b.add('metal', post, m.makeTranslation(4.6, 0.45, z), '#22262a'); b.box('paint', 5.1, -0.4, z + 2, 0.25, 0.9, 0.6, '#1d1d1f'); }
  for (let z = -half + 6; z < half; z += 12) {
    b.box('metal', 4.75, 2.3, z, 0.12, 4.4, 0.12, '#2a3034');
    b.box('metal', 4.4, 4.5, z, 0.8, 0.08, 0.08, '#2a3034');
    b.box('glow', 4.05, 4.4, z, 0.3, 0.2, 0.3, '#ffd28a');
  }
  if (random() < 0.67) {
    const x = 11 + random() * 8, z = (random() - 0.5) * 8, c = random() < 0.5 ? '#b5502c' : '#c69a2a';
    for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) b.box('paint', x + dx, 5.5, z + dz, 0.45, 13, 0.45, c);
    for (let y = 2; y < 12; y += 3) { for (const dz of [-2, 2]) b.box('paint', x, y, z + dz, 4.2, 0.18, 0.18, c); for (const dx of [-2, 2]) b.box('paint', x + dx, y + 1.5, z, 0.18, 0.18, 4.2, c); }
    b.box('paint', x - 3, 12.6, z, 16, 0.8, 1.2, c); b.box('paint', x + 2.6, 13.6, z, 2.6, 1.4, 2, '#d8d2c2'); b.box('glow', x + 1.28, 13.7, z, 0.04, 0.6, 1.5, '#7fb6c9');
    b.box('metal', x - 8, 9.6, z, 0.06, 5.4, 0.06, '#1b1b1b'); b.box('corrugated', x - 8, 5.9, z, 2.4, 2, 4, colours[Math.floor(random() * 6)], 1.1);
  } else {
    // A moored ship.
    const x = 17 + random() * 6;
    b.box('paint', x, 0.4, 0, 6, 3, 18, '#1f2d3d'); b.box('paint', x, -0.6, 0, 6.1, 0.8, 18.1, '#8c2f24'); b.box('paint', x + 0.6, 3.1, 4, 3.6, 2.4, 5, '#e6e0d2');
    for (let k = 2; k < 6.5; k += 1) b.box('glow', x - 1.22, 3.4, k, 0.04, 0.45, 0.6, '#c9a36a');
    b.box('paint', x + 0.6, 5.2, 5, 1.1, 2, 1.1, '#b5502c');
  }
  post.dispose();
}

/* One carriage train: rounded roof, windows and doors on its sides, a driver's face with lamps at each end. */
function runnerTrain(THREE, materials, long, livery) {
  const b = runnerBuilder(THREE), [body, stripe] = [['#c9ced3', '#c0392b'], ['#1f6f6a', '#f2c14e'], ['#d9b12f', '#2f3b47'], ['#8d2f3c', '#e8e2d4']][livery];
  const shell = [[1.02, 0.55], [1.08, 0.75], [1.08, 2.5], [0.98, 2.78], [0.7, 2.98], [0.3, 3.04], [-0.3, 3.04], [-0.7, 2.98], [-0.98, 2.78], [-1.08, 2.5], [-1.08, 0.75], [-1.02, 0.55]];
  for (let i = 0; i < shell.length - 1; i += 1) {
    const [x0, y0] = shell[i], [x1, y1] = shell[i + 1];
    b.quad('wet', [x0, y0, 0], [x0, y0, -long], [x1, y1, -long], [x1, y1, 0], y0 > 2.6 && y1 > 2.6 ? '#8e949a' : body);
  }
  for (const [z, way] of [[0, 1], [-long, -1]]) {
    for (let i = 1; i < shell.length - 1; i += 1) {
      const a = [shell[0][0], shell[0][1], z], c = [shell[i][0], shell[i][1], z], d = [shell[i + 1][0], shell[i + 1][1], z];
      if (way > 0) b.quad('wet', a, c, d, d, body); else b.quad('wet', a, d, c, c, body);
    }
    b.box('glass', 0, 2.05, z + way * 0.03, 1.7, 0.9, 0.04, '#16222e');
    b.box('wet', 0, 1.3, z + way * 0.03, 2.1, 0.22, 0.05, stripe);
    b.box('paint', 0, 2.68, z + way * 0.035, 0.8, 0.2, 0.04, '#0c0c0c'); b.box('glow', 0, 2.68, z + way * 0.06, 0.6, 0.09, 0.01, '#ffb347');
    for (const x of [-0.7, 0.7]) { b.box('metal', x, 0.95, z + way * 0.04, 0.34, 0.24, 0.06, '#d5d9dc'); b.box('glow', x, 0.95, z + way * 0.08, 0.22, 0.14, 0.01, way > 0 ? '#fff4cf' : '#ff3a22'); }
    b.box('metal', 0, 0.6, z + way * 0.12, 2, 0.16, 0.22, '#2b2e31');
  }
  for (const side of [-1, 1]) {
    const x = side * 1.09;
    b.box('wet', x, 1.28, -long / 2, 0.02, 0.2, long - 0.1, stripe);
    b.box('metal', x, 2.5, -long / 2, 0.03, 0.05, long - 0.1, '#aab0b5');
    for (let z = 1.1; z < long - 0.9; z += 1.45) {
      if (Math.abs((z % 7) - 3.6) < 0.8) {
        for (const dz of [-0.34, 0.34]) { b.box('metal', x, 1.55, -(z + dz), 0.025, 1.85, 0.62, '#8d949a'); b.box('glass', x + side * 0.02, 1.95, -(z + dz), 0.01, 0.75, 0.4, '#1b2a38'); }
      } else { b.box('metal', x, 1.93, -z, 0.02, 0.92, 1.18, '#2e3338'); b.box((Math.floor(z * 3) + livery) % 4 === 0 ? 'glow' : 'glass', x + side * 0.012, 1.93, -z, 0.012, 0.8, 1.06, (Math.floor(z * 3) + livery) % 4 === 0 ? '#8d6a3a' : '#24384a'); }
    }
  }
  for (let z = 2.5; z < long - 2; z += 5) b.box('metal', 0, 3.1, -z, 1.1, 0.14, 2.2, '#777d83');
  const wheel = new THREE.CylinderGeometry(0.34, 0.34, 0.14, 14).rotateZ(Math.PI / 2), m = new THREE.Matrix4();
  for (const z of [1.6, 3, long - 3, long - 1.6]) {
    for (const x of [-0.66, 0.66]) b.add('metal', wheel, m.makeTranslation(x, 0.45, -z), '#4a4d50');
    b.box('metal', 0, 0.5, -z, 1.7, 0.18, 0.9, '#222427');
  }
  b.box('paint', 0, 0.5, -long / 2, 1.5, 0.22, long - 7, '#191a1c');
  wheel.dispose();
  return b.meshes(materials);
}

function runnerThing(THREE, materials, kind) {
  const b = runnerBuilder(THREE);
  if (kind === 'barrier') {
    for (const x of [-0.82, 0.82]) { b.box('metal', x, 0.45, 0, 0.09, 0.9, 0.09, '#3b3e42'); b.box('paint', x, 0.05, 0, 0.16, 0.1, 0.6, '#2b2b2b'); b.box('glow', x, 1.04, 0, 0.14, 0.14, 0.14, '#ff8a1e'); }
    for (const [y, h] of [[0.82, 0.28], [0.42, 0.16]]) for (let i = 0; i < 8; i += 1) b.box('wet', -0.82 + 0.205 * (i + 0.5), y, 0, 0.206, h, 0.08, i % 2 ? '#f1ece0' : '#cf3a22');
  } else if (kind === 'gantry') {
    for (const x of [-1.02, 1.02]) { b.box('metal', x, 1.15, 0, 0.12, 2.3, 0.12, '#474b50'); b.box('paint', x, 0.06, 0, 0.3, 0.12, 0.5, '#2b2b2b'); }
    b.box('metal', 0, 2.3, 0, 2.16, 0.12, 0.14, '#474b50');
    b.box('wet', 0, 1.62, 0, 1.98, 0.72, 0.1, '#e2a21c');
    for (let i = 0; i < 9; i += 1) b.box('paint', -0.88 + i * 0.22, 1.32, 0.056, 0.11, 0.12, 0.01, '#1b1b1b');
    for (const [x, w] of [[-0.44, 0.5], [0.44, 0.5]]) { b.box('paint', x, 1.75, 0.056, w, 0.09, 0.01, '#1b1b1b'); b.box('paint', x, 1.56, 0.056, w * 0.6, 0.09, 0.01, '#1b1b1b'); }
    b.box('glow', 0, 1.22, 0.02, 1.9, 0.05, 0.05, '#ffcc55');
  } else {
    // A ramp of grated steel from the track up to the roof; its foot is at the origin.
    const long = 6;
    b.quad('metal', [-1.02, 0.05, 0], [1.02, 0.05, 0], [1.02, RUNNER_ROOF, -long], [-1.02, RUNNER_ROOF, -long], '#767b80');
    for (let i = 1; i < 14; i += 1) { const k = i / 14; b.box('paint', 0, k * RUNNER_ROOF + 0.02, -k * long, 2.02, 0.05, 0.09, i % 4 === 0 ? '#e3ac22' : '#35383c'); }
    for (const x of [-1.04, 1.04]) {
      b.quad('wet', [x, 0, 0], [x, 0, -long], [x, RUNNER_ROOF + 0.08, -long], [x, 0.13, 0], '#d39a18');
      b.quad('wet', [x, 0.13, 0], [x, RUNNER_ROOF + 0.08, -long], [x, 0, -long], [x, 0, 0], '#d39a18');
      b.box('metal', x, RUNNER_ROOF / 2, -long + 0.1, 0.1, RUNNER_ROOF, 0.14, '#33363a');
    }
  }
  return b.meshes(materials);
}

/* ---------------------------------------------------------------- sky and light */

const RUNNER_MOODS = {
  city: { top: [0.09, 0.2, 0.45], middle: [0.42, 0.45, 0.6], low: [1.05, 0.6, 0.32], fog: [0.62, 0.42, 0.33], near: 30, far: 175, sun: [1, 0.68, 0.4], power: 3.6, sky: [0.55, 0.65, 0.95], floor: [0.35, 0.22, 0.16], fill: 1.0, env: 0.9, exposure: 1.02 },
  metro: { top: [0.02, 0.02, 0.03], middle: [0.03, 0.03, 0.04], low: [0.05, 0.04, 0.04], fog: [0.035, 0.032, 0.032], near: 18, far: 110, sun: [1, 0.86, 0.66], power: 1.5, sky: [1, 0.9, 0.75], floor: [0.34, 0.27, 0.2], fill: 1.9, env: 0.45, exposure: 1.12 },
  harbor: { top: [0.1, 0.13, 0.34], middle: [0.55, 0.3, 0.45], low: [1.15, 0.46, 0.2], fog: [0.55, 0.3, 0.28], near: 35, far: 200, sun: [1, 0.55, 0.3], power: 3.3, sky: [0.55, 0.55, 0.95], floor: [0.3, 0.18, 0.15], fill: 1.05, env: 1, exposure: 1 },
};

const RUNNER_SKY = `uniform vec3 top, middle, low, sunWay; uniform float time; varying vec3 way;
float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { return n(p) * 0.5 + n(p * 2.2) * 0.27 + n(p * 4.9) * 0.15 + n(p * 10.3) * 0.08; }
void main() {
  vec3 v = normalize(way);
  float up = max(v.y, 0.0), near = max(dot(v, sunWay), 0.0);
  vec3 c = mix(low, middle, smoothstep(0.0, 0.16, up));
  c = mix(c, top, smoothstep(0.14, 0.65, up));
  c += low * (pow(near, 8.0) * 0.55 + pow(near, 120.0) * 1.2) + vec3(1.0, 0.85, 0.6) * smoothstep(0.9993, 0.9996, near) * 12.0 * step(0.05, low.r);
  vec2 p = v.xz / (up + 0.14);
  float cloud = smoothstep(0.48, 0.82, fbm(p * 1.25 + vec2(time * 0.006, 0.0))) * smoothstep(0.02, 0.2, up);
  float lit = smoothstep(0.45, 0.9, fbm(p * 1.25 + sunWay.xz * 0.12 + vec2(time * 0.006, 0.0)));
  c = mix(c, mix(low * 1.15 + 0.1 * step(0.05, low.r), middle * 0.75, lit), cloud * 0.85 * step(0.05, low.r));
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/* ---------------------------------------------------------------- sound */

function runnerSound() {
  let ctx = null, out = null, hiss = null, muted = false, next = 0, beat = 0, gone = false;
  const wake = () => {
    if (gone) return;
    try {
      if (!ctx) {
        ctx = new (globalThis.AudioContext || globalThis.webkitAudioContext)();
        out = ctx.createGain(); out.gain.value = muted ? 0 : 0.6;
        const limit = ctx.createDynamicsCompressor(); out.connect(limit); limit.connect(ctx.destination);
        hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const data = hiss.getChannelData(0); let seed = 7;
        for (let i = 0; i < data.length; i += 1) { seed = (seed * 48271) % 2147483647; data[i] = seed / 1073741824 - 1; }
      }
      ctx.resume?.();
    } catch { ctx = null; }
  };
  const tone = (from, to, loud, long, type = 'sine', when = 0) => {
    if (!ctx) return;
    const at = ctx.currentTime + when, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + long);
    g.gain.setValueAtTime(loud, at); g.gain.exponentialRampToValueAtTime(0.001, at + long); o.connect(g); g.connect(out); o.start(at); o.stop(at + long + 0.03);
  };
  const noise = (type, frequency, loud, long, when = 0) => {
    if (!ctx) return;
    const at = ctx.currentTime + when, source = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    source.buffer = hiss; f.type = type; f.frequency.value = frequency; g.gain.setValueAtTime(loud, at); g.gain.exponentialRampToValueAtTime(0.001, at + long);
    source.connect(f); f.connect(g); g.connect(out); source.start(at, (frequency % 700) / 1000, long + 0.03);
  };
  return {
    wake,
    coin(streak) { const f = 880 * 2 ** ((streak % 12) / 12); tone(f, f, 0.12, 0.09, 'triangle'); tone(f * 1.5, f * 1.5, 0.1, 0.2, 'triangle', 0.05); },
    jump() { tone(240, 520, 0.1, 0.16); noise('bandpass', 900, 0.12, 0.2); },
    roll() { noise('lowpass', 700, 0.45, 0.45); },
    lane() { noise('bandpass', 1500, 0.1, 0.12); },
    step() { noise('lowpass', 420, 0.2, 0.07); noise('highpass', 3500, 0.03, 0.03); },
    land() { noise('lowpass', 300, 0.5, 0.16); },
    bump() { tone(140, 60, 0.4, 0.2); noise('lowpass', 900, 0.4, 0.2); },
    crash() { tone(120, 30, 0.8, 0.6); noise('lowpass', 2000, 0.9, 0.5); noise('highpass', 3000, 0.3, 0.7, 0.05); },
    power() { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.14, 0.25, 'square', i * 0.07)); },
    /* A running beat: drum, hat and a bass line, laid a little ahead of time. */
    music(on) {
      if (!ctx || !on) { next = 0; return; }
      const gap = 60 / 132 / 2;
      if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
      while (next < ctx.currentTime + 0.25) {
        const when = next - ctx.currentTime;
        if (beat % 2 === 0) tone(130, 40, 0.32, 0.16, 'sine', when);
        if (beat % 4 === 2) noise('bandpass', 1800, 0.18, 0.13, when);
        noise('highpass', 7000, beat % 2 ? 0.07 : 0.03, 0.04, when);
        const bass = [55, 55, 65.4, 55, 73.4, 55, 65.4, 49][Math.floor(beat / 2) % 8];
        if (beat % 2) tone(bass * 2, bass * 2, 0.07, 0.18, 'sawtooth', when);
        beat += 1; next += gap;
      }
    },
    mute() { muted = !muted; if (out) out.gain.value = muted ? 0 : 0.6; return muted; },
    dispose() { gone = true; ctx?.close?.(); ctx = null; },
  };
}

/* ---------------------------------------------------------------- screen */

function runnerScreen(parent, press) {
  if (typeof document !== 'object') return null;
  const root = document.createElement('div');
  root.style.cssText = 'position:fixed;inset:0;overflow:hidden;user-select:none;-webkit-user-select:none;touch-action:none;color:#fff;font-family:system-ui,"Segoe UI",sans-serif;font-weight:800;text-shadow:0 2px 6px rgba(0,0,0,.55);z-index:5';
  const make = (css, text = '', to = root) => { const el = document.createElement('div'); el.style.cssText = css; el.textContent = text; to.appendChild(el); return el; };
  const score = make('position:absolute;right:20px;top:14px;font-size:clamp(24px,4.4vw,42px);letter-spacing:.04em;font-variant-numeric:tabular-nums');
  const distance = make('position:absolute;right:22px;top:64px;font-size:14px;opacity:.85');
  const purse = make('position:absolute;left:18px;top:16px;display:flex;align-items:center;gap:8px;font-size:clamp(20px,3vw,30px);background:rgba(10,8,14,.38);padding:5px 16px 5px 8px;border-radius:40px');
  make('width:22px;height:22px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#fff3b0,#ffc321 45%,#b9700c);box-shadow:0 0 0 2px #ffe27a inset', '', purse);
  const coins = make('', '0', purse);
  const powers = make('position:absolute;left:18px;top:68px;display:flex;flex-direction:column;gap:6px;font-size:12px;letter-spacing:.14em');
  const bars = {};
  for (const [name, colour] of [['magnet', '#ff5a6e'], ['shield', '#4fd4ff'], ['double', '#ffd23f']]) {
    const row = make('display:none;width:150px', name === 'double' ? 'DOUBLE SCORE' : name.toUpperCase(), powers);
    const track = make('height:5px;margin-top:3px;background:rgba(0,0,0,.35);border-radius:3px', '', row);
    bars[name] = { row, fill: make(`height:5px;width:100%;border-radius:3px;background:${colour}`, '', track) };
  }
  const toast = make('position:absolute;left:0;right:0;top:22%;text-align:center;font-size:clamp(18px,3vw,30px);letter-spacing:.2em;opacity:0;transition:opacity .35s');
  const card = make('position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;padding-bottom:9%;box-sizing:border-box;text-align:center;background:linear-gradient(rgba(8,6,14,0) 45%,rgba(8,6,14,.62))');
  const title = make('font-size:clamp(34px,7vw,76px);letter-spacing:.06em;font-style:italic;line-height:1', '', card);
  const line = make('margin-top:10px;font-size:clamp(14px,2vw,19px);font-weight:600', '', card);
  const go = make('margin-top:20px;font-size:18px;letter-spacing:.16em;color:#241300;text-shadow:none;background:linear-gradient(#ffe27a,#ffb21f);padding:13px 38px;border-radius:40px;cursor:pointer;box-shadow:0 8px 26px rgba(0,0,0,.4)', 'RUN', card);
  const hint = make('margin-top:14px;font-size:12px;font-weight:500;opacity:.8;letter-spacing:.06em', '\u2190 \u2192 change lane \u00B7 \u2191 or Space jump \u00B7 \u2193 roll \u00B7 P pause \u00B7 M sound \u00B7 or swipe', card);
  const themes = make('position:absolute;right:16px;bottom:12px;display:flex;gap:8px;font-size:11px;letter-spacing:.14em');
  for (const name of ['city', 'metro', 'harbor']) {
    const chip = make('padding:8px 12px;border-radius:20px;background:rgba(10,8,14,.42);border:1px solid rgba(255,255,255,.3);cursor:pointer', name.toUpperCase(), themes);
    chip.addEventListener('pointerdown', (e) => { e.stopPropagation(); press(`theme:${name}`); });
  }
  go.addEventListener('pointerdown', (e) => { e.stopPropagation(); press('go'); });
  let from = null;
  root.addEventListener('pointerdown', (e) => { from = { x: e.clientX, y: e.clientY }; press('touch'); root.setPointerCapture?.(e.pointerId); });
  root.addEventListener('pointermove', (e) => {
    if (!from) return;
    const x = e.clientX - from.x, y = e.clientY - from.y;
    if (Math.max(Math.abs(x), Math.abs(y)) < 28) return;
    press(Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : y > 0 ? 'down' : 'up');
    from = null;
  });
  root.addEventListener('pointerup', () => { from = null; });
  (parent || document.body).appendChild(root);
  let last = '', fade = 0;
  return {
    say(text) { toast.textContent = text; toast.style.opacity = 1; fade = 1.3; },
    draw(dt, state, name) {
      if (fade > 0 && (fade -= dt) <= 0) toast.style.opacity = 0;
      score.textContent = String(Math.floor(state.score)).padStart(6, '0');
      distance.textContent = `${Math.floor(state.distance)} m${state.best ? `  \u00B7  best ${state.best}` : ''}`;
      coins.textContent = state.coins;
      for (const [key, bar] of Object.entries(bars)) { bar.row.style.display = state[key] > 0 ? 'block' : 'none'; bar.fill.style.width = `${Math.min(100, (state[key] / (key === 'shield' ? 12 : 9)) * 100)}%`; }
      const view = state.phase === 'run' ? '' : state.phase;
      themes.style.display = view === 'title' || view === 'over' ? 'flex' : 'none';
      if (view + state.coins === last) return;
      last = view + state.coins;
      card.style.display = view ? 'flex' : 'none';
      title.textContent = view === 'load' ? 'LOADING' : view === 'over' ? (state.why === 'caught' ? 'CAUGHT' : 'WIPED OUT') : view === 'pause' ? 'PAUSED' : name;
      line.textContent = view === 'over' ? `${Math.floor(state.score)} points \u00B7 ${state.coins} coins \u00B7 ${Math.floor(state.distance)} m` : view === 'load' ? 'Lacing up\u2026' : view === 'title' ? 'Outrun the inspector. Take everything that shines.' : '';
      go.textContent = view === 'over' ? 'RUN AGAIN' : view === 'pause' ? 'RESUME' : 'RUN';
      go.style.display = view === 'load' ? 'none' : 'block'; hint.style.display = view === 'title' ? 'block' : 'none';
    },
    dispose() { root.remove(); },
  };
}

/* ---------------------------------------------------------------- runner's body */

/* A person from the hosted set, moved by the recorded clips with the weights and times chosen here. */
async function runnerPerson(THREE, loaders, who, pack, base) {
  const person = await human(THREE, loaders, who, { moves: [], high: 1.78, base, look: 'classic' });
  const fitted = fitMotions(THREE, person, pack), weights = new Map();
  const flat = []; person.root.traverse((node) => { if (node.isMesh) { node.castShadow = true; node.frustumCulled = false; } if (node.isAmbientLight) flat.push(node); });
  for (const light of flat) light.removeFromParent();
  person.root.rotation.y = Math.PI - fitted.facing;
  return {
    root: person.root, fitted,
    /* wanted: { name: [weight, time] }. */
    pose(dt, wanted, rate = 14) {
      for (const name of Object.keys(wanted)) if (!weights.has(name)) weights.set(name, { w: 0, t: 0 });
      let total = 0;
      for (const [name, one] of weights) {
        const [w, t] = wanted[name] || [0, one.t];
        one.w += (w - one.w) * (dt > 0 ? 1 - Math.exp(-dt * rate) : 1); one.t = t; total += one.w;
      }
      for (const [name, one] of weights) {
        const share = one.w / (total || 1), seconds = fitted.seconds(name);
        for (const half of ['lower', 'upper']) { const action = fitted.action(name, half); action.setEffectiveWeight(share < 0.004 ? 0 : share); action.time = fitted.loops(name) ? ((one.t % seconds) + seconds) % seconds : runnerClamp(one.t, 0, seconds - 1e-3); }
      }
      fitted.mixer.update(0);
    },
    dispose() { fitted.mixer.stopAllAction(); person.root.removeFromParent(); },
  };
}

/**
 * A complete endless runner in one call: const game = endlessRunner(THREE, { renderer, scene, camera, GLTFLoader,
 * EffectComposer, RenderPass, UnrealBloomPass, ShaderPass }); each frame game.update(dt); game.render(). Arrows / WASD,
 * Space, swipes, title screen, HUD, coins, power-ups, sound and music are inside. theme: 'city' | 'metro' | 'harbor'
 * or 'all' (they take turns). update(dt, { left, right, up, down }) steers from outside, each true for one picture.
 * game.state: { phase: 'load'|'title'|'run'|'pause'|'over', score, coins, distance, best }; game.start();
 * game.restart(); game.setTheme(name); game.dispose(); game.ready is a promise. who picks the runner from human().
 */
function endlessRunner(THREE, { renderer, scene, camera, parent, GLTFLoader, FBXLoader, TGALoader, EffectComposer, RenderPass, UnrealBloomPass, ShaderPass, theme = 'all', seed = 1, who = 'Sports_Male_02', chaser = 'Male_Adult_08', title = 'RAIL RUSH', hud = true, sound = true, motions, motionsBase, peopleBase } = {}) {
  const world = new THREE.Group(); scene.add(world);
  const kept = { fog: scene.fog, background: scene.background, environment: scene.environment, near: camera.near, far: camera.far, fov: camera.fov, shadows: renderer.shadowMap.enabled, type: renderer.shadowMap.type, ratio: renderer.getPixelRatio(), tone: renderer.toneMapping };
  camera.near = 0.2; camera.far = 900; camera.fov = 62; camera.updateProjectionMatrix();
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const materials = runnerMaterials(THREE);

  // Sky, sun and the reflections each place gives.
  const sunWay = new THREE.Vector3(-0.3, 0.3, -0.9).normalize();
  const skyUniforms = { top: { value: new THREE.Color() }, middle: { value: new THREE.Color() }, low: { value: new THREE.Color() }, sunWay: { value: sunWay }, time: { value: 0 } };
  const skyMaterial = new THREE.ShaderMaterial({ uniforms: skyUniforms, side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: 'varying vec3 way; void main() { way = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }', fragmentShader: RUNNER_SKY });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), skyMaterial); dome.frustumCulled = false; dome.renderOrder = 1000; world.add(dome);
  const environments = {};
  if (renderer.isWebGLRenderer) {
    const bake = new THREE.PMREMGenerator(renderer), box = new THREE.BoxGeometry(1, 1, 1);
    for (const name of RUNNER_THEMES) {
      const mood = RUNNER_MOODS[name], studio = new THREE.Scene(), copy = dome.clone();
      skyUniforms.top.value.setRGB(...mood.top); skyUniforms.middle.value.setRGB(...mood.middle); skyUniforms.low.value.setRGB(...mood.low);
      studio.add(copy);
      // Lit things round about, so wet steel and glass have something to mirror.
      const lamp = (x, y, z, w, h, d, c) => { const m = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ color: new THREE.Color(...c) })); m.position.set(x, y, z); m.scale.set(w, h, d); studio.add(m); };
      if (name === 'metro') for (let z = -20; z <= 20; z += 8) { lamp(-3, 5, z, 0.5, 0.2, 3, [6, 5, 4]); lamp(3, 5, z, 0.5, 0.2, 3, [6, 5, 4]); }
      else for (let z = -30; z <= 30; z += 9) { lamp(-14, 3 + (z % 2), z, 4, 9, 7, [0.1, 0.07, 0.06]); lamp(14, 4, z + 3, 4, 11, 6, [0.14, 0.09, 0.07]); lamp(-11.9, 3, z, 0.1, 1, 2, [2.5, 1.5, 0.6]); }
      lamp(0, -3, 0, 80, 1, 80, mood.floor.map((c) => c * 0.3));
      environments[name] = bake.fromScene(studio, 0.02, 0.1, 100);
      studio.traverse((o) => { if (o.material && o.material !== skyMaterial) o.material.dispose(); });
    }
    bake.dispose(); box.dispose();
  }
  const sun = new THREE.DirectionalLight(0xffffff, 3), fill = new THREE.HemisphereLight(0xffffff, 0x444444, 1), rim = new THREE.DirectionalLight(new THREE.Color(0.75, 0.82, 1), 0.7);
  sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 24, bottom: -24, near: 1, far: 100 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  // A second light from behind the camera keeps the runner's back readable against the sunset.
  rim.position.set(2, 3, 6);
  world.add(sun, sun.target, fill, rim);
  scene.background = null; scene.fog = new THREE.Fog(0x000000, 30, 175);

  const random = runnerDice(seed + 21);
  const pieces = {};
  for (const name of RUNNER_THEMES) pieces[name] = [0, 1, 2].map(() => {
    const b = runnerBuilder(THREE);
    ({ city: runnerCityPiece, metro: runnerMetroPiece, harbor: runnerHarborPiece })[name](THREE, b, random);
    return b.meshes(materials);
  });
  // The far city: towers in the haze that never come closer.
  const skyline = (() => {
    const b = runnerBuilder(THREE);
    for (let i = 0; i < 90; i += 1) {
      const side = i % 2 ? 1 : -1, x = side * (14 + random() * 90), z = -140 - random() * 130, h = 16 + random() ** 2 * 70;
      b.box('far', x, h / 2 - 2, z, 7 + random() * 9, h, 7, random() < 0.5 ? '#6a5560' : '#80645c', 14);
      if (random() < 0.4) b.box('far', x, h + 3, z, 0.6, 10, 0.6, '#5c4a55');
    }
    const material = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true, opacity: 0.75 });
    const group = b.meshes({ far: material }, { cast: false, receive: false });
    world.add(group);
    return { group, material };
  })();

  // Where each stretch is: placed along the line, its place chosen by distance.
  let fixed = RUNNER_THEMES.includes(theme) ? theme : null;
  const themeAt = (index) => fixed || RUNNER_THEMES[Math.floor(Math.max(0, index) / 16) % 3];
  const placed = new Map(), spare = new Map();
  const lay = (distance) => {
    const first = Math.floor(distance / RUNNER_PIECE) - 1, last = first + 9;
    for (const [index, piece] of placed) if (index < first || index > last || piece.theme !== themeAt(index)) { piece.object.visible = false; spare.get(piece.key).push(piece.object); placed.delete(index); }
    for (let index = first; index <= last; index += 1) {
      let piece = placed.get(index);
      if (!piece) {
        const name = themeAt(index), variant = ((index * 7 + 5) % 3 + 3) % 3, key = `${name}${variant}`;
        if (!spare.has(key)) spare.set(key, []);
        let object = spare.get(key).pop();
        if (!object) { object = pieces[name][variant].clone(); world.add(object); }
        object.visible = true;
        piece = { object, theme: name, key };
        placed.set(index, piece);
      }
      piece.object.position.z = distance - (index + 0.5) * RUNNER_PIECE;
    }
    return placed.get(Math.floor(distance / RUNNER_PIECE))?.theme || themeAt(0);
  };

  // Obstacles and trains are taken from a store and put back once passed.
  const store = new Map(), shown = new Map();
  const thing = (key, make) => {
    if (!store.has(key)) store.set(key, []);
    const object = store.get(key).pop() || make();
    object.visible = true; object.userData.key = key;
    if (!object.parent) world.add(object);
    return object;
  };
  const put = (object) => { object.visible = false; store.get(object.userData.key).push(object); };
  const models = { barrier: runnerThing(THREE, materials, 'barrier'), gantry: runnerThing(THREE, materials, 'gantry'), ramp: runnerThing(THREE, materials, 'ramp') };
  const trains = {};
  for (const long of [14, 21]) for (let livery = 0; livery < 4; livery += 1) trains[`${long}:${livery}`] = runnerTrain(THREE, materials, long, livery);

  // Coins: a gold disc with a raised rim and a star, drawn many times at once.
  const coinShape = (() => {
    const b = runnerBuilder(THREE), m = new THREE.Matrix4();
    const disc = new THREE.CylinderGeometry(0.3, 0.3, 0.07, 22).rotateX(Math.PI / 2), ring = new THREE.TorusGeometry(0.29, 0.045, 8, 22), star = new THREE.OctahedronGeometry(0.14);
    b.add('c', disc, m.identity()); b.add('c', ring, m.identity()); b.add('c', star, m.makeScale(1, 1, 0.55));
    const group = b.meshes({ c: null }, { cast: false, receive: false });
    disc.dispose(); ring.dispose(); star.dispose();
    return group.children[0].geometry;
  })();
  const coinMaterial = new THREE.MeshStandardMaterial({ color: '#ffc62e', metalness: 0.95, roughness: 0.22, emissive: '#7a4a00', emissiveIntensity: 0.7 });
  const coinMesh = new THREE.InstancedMesh(coinShape, coinMaterial, 160);
  coinMesh.frustumCulled = false; coinMesh.castShadow = true; world.add(coinMesh);
  const powerColours = { magnet: [3, 0.35, 0.5], shield: [0.35, 1.8, 3], double: [3, 2, 0.3] };
  const gem = new THREE.IcosahedronGeometry(0.28, 0), halo = new THREE.TorusGeometry(0.46, 0.035, 8, 30);
  const powerModel = (kind) => {
    const group = new THREE.Group(), material = new THREE.MeshBasicMaterial({ color: new THREE.Color(...powerColours[kind]) });
    group.add(new THREE.Mesh(gem, material), new THREE.Mesh(halo, material));
    return group;
  };
  const bubble = new THREE.Mesh(new THREE.SphereGeometry(1.05, 24, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.2, 2), transparent: true, opacity: 0.14, depthWrite: false, blending: THREE.AdditiveBlending }));
  bubble.visible = false; world.add(bubble);

  // Sparks and dust: one cloud of points reused.
  const BITS = 260, bits = { at: new Float32Array(BITS * 3), v: new Float32Array(BITS * 3), c: new Float32Array(BITS * 3), life: new Float32Array(BITS), next: 0 };
  const bitShape = new THREE.BufferGeometry();
  bitShape.setAttribute('position', new THREE.BufferAttribute(bits.at, 3)); bitShape.setAttribute('color', new THREE.BufferAttribute(bits.c, 3));
  const bitMaterial = new THREE.PointsMaterial({ size: 0.11, vertexColors: true, transparent: true, depthWrite: false });
  const cloud = new THREE.Points(bitShape, bitMaterial); cloud.frustumCulled = false; world.add(cloud);
  const burst = (x, y, z, colour, many, force = 3) => {
    for (let i = 0; i < many; i += 1) {
      const k = bits.next++ % BITS;
      bits.at.set([x + (Math.random() - 0.5) * 0.3, y + Math.random() * 0.2, z], k * 3);
      bits.v.set([(Math.random() - 0.5) * force, Math.random() * force, (Math.random() - 0.3) * force], k * 3);
      bits.c.set(colour, k * 3); bits.life[k] = 0.35 + Math.random() * 0.4;
    }
  };
  bits.at.fill(-99);

  const frame = cinematicFrame(THREE, { renderer, scene, camera, EffectComposer, RenderPass, UnrealBloomPass, ShaderPass, bloom: 0.42, radius: 0.5, threshold: 0.92, vignette: 0.34, grain: 0.016, saturation: 1.12, contrast: 1.06, blur: 0.35 });
  for (const buffer of [frame.composer?.renderTarget1, frame.composer?.renderTarget2]) if (buffer) { buffer.samples = 2; buffer.dispose(); }

  const state = { phase: 'load', score: 0, coins: 0, distance: 0, best: 0, magnet: 0, shield: 0, double: 0, why: '', theme: themeAt(0), speed: 0, seconds: 0 };
  let run = runnerNew(), course = runnerCourse(seed), games = 0, hero = null, guard = null, gone = false;
  const queued = {};
  const audio = sound && typeof window !== 'undefined' ? runnerSound() : null;
  let clockRun = 0, stride = 0, rolled = 0, aired = 0, dead = 0, landing = 0, lean = 0, shake = 0, stepped = 0, guardBack = 3.4;

  const clearThings = () => { for (const object of shown.values()) put(object); shown.clear(); };
  const restart = () => {
    games += 1; run = runnerNew(); course = runnerCourse(seed + games - 1); clearThings();
    Object.assign(state, { phase: hero ? 'run' : 'load', score: 0, coins: 0, distance: 0, why: '', magnet: 0, shield: 0, double: 0 });
    dead = 0; rolled = 0; aired = 0; stride = 0; guardBack = 3.2; bubble.visible = false;
    for (const key of Object.keys(queued)) delete queued[key];
  };
  const begin = () => { if (state.phase === 'title') { state.phase = 'run'; guardBack = 2.6; } else if (state.phase === 'over' && dead > 0.6) restart(); else if (state.phase === 'pause') state.phase = 'run'; };
  const press = (name) => {
    audio?.wake();
    if (name === 'go') begin();
    else if (name === 'mute') audio?.mute();
    else if (name === 'pause') { if (state.phase === 'run') state.phase = 'pause'; else if (state.phase === 'pause') state.phase = 'run'; }
    else if (name.startsWith('theme:')) api.setTheme(name.slice(6));
    else if (name !== 'touch') { if (state.phase === 'run') queued[name] = true; else if (name === 'up') begin(); }
  };
  const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'up', KeyW: 'up', Space: 'up', ArrowDown: 'down', KeyS: 'down', KeyP: 'pause', KeyM: 'mute', Enter: 'go', KeyR: 'go' };
  const keydown = (e) => { const name = KEYS[e.code]; if (!name) return; e.preventDefault?.(); if (!e.repeat) press(name); };
  globalThis.addEventListener?.('keydown', keydown);
  const hidden = () => { if (globalThis.document?.hidden && state.phase === 'run') state.phase = 'pause'; };
  globalThis.document?.addEventListener?.('visibilitychange', hidden);
  const screen = hud ? runnerScreen(parent, press) : null;
  const release = keepContext(renderer, {});

  const loading = (async () => {
    screen?.draw(0, state, title);
    const loaders = { GLTFLoader, FBXLoader, TGALoader };
    const pack = await (motions || loadMotions(motionsBase ? { base: motionsBase } : {}));
    const [a, b] = await Promise.all([runnerPerson(THREE, loaders, who, pack, peopleBase), chaser ? runnerPerson(THREE, loaders, chaser, pack, peopleBase).catch(() => null) : null]);
    if (gone) return;
    hero = a; guard = b;
    world.add(hero.root);
    if (guard) world.add(guard.root);
    state.phase = 'title';
    update(1 / 60);
    await warmUp(renderer, scene, camera);
  })();

  const mood = {}, wantColour = new THREE.Color();
  let moodName = '';
  const blendMood = (name, dt) => {
    const to = RUNNER_MOODS[name], k = moodName ? 1 - Math.exp(-dt * 3) : 1;
    const colour = (target, rgb) => target.lerp(wantColour.setRGB(...rgb), k);
    colour(skyUniforms.top.value, to.top); colour(skyUniforms.middle.value, to.middle); colour(skyUniforms.low.value, to.low);
    colour(scene.fog.color, to.fog); colour(sun.color, to.sun); colour(fill.color, to.sky); colour(fill.groundColor, to.floor);
    for (const key of ['near', 'far']) scene.fog[key] += (to[key] - scene.fog[key]) * k;
    sun.intensity += (to.power - sun.intensity) * k; fill.intensity += (to.fill - fill.intensity) * k;
    frame.set({ exposure: (mood.exposure = (mood.exposure ?? to.exposure) + (to.exposure - (mood.exposure ?? to.exposure)) * k) });
    if (moodName !== name) {
      moodName = name;
      scene.environment = environments[name]?.texture || null; scene.environmentIntensity = to.env;
      // Underground there is no far city, and the light comes from the lamps.
      skyline.group.visible = name !== 'metro';
      sunWay.set(-0.3, name === 'harbor' ? 0.17 : 0.3, -0.9).normalize();
    }
  };

  const matrix = new THREE.Matrix4(), spin = new THREE.Quaternion(), size = new THREE.Vector3(1, 1, 1), spot = new THREE.Vector3(), upright = new THREE.Vector3(0, 1, 0);
  const placeThings = () => {
    const seen = new Set();
    for (const item of course.items) {
      const nose = runnerNose(item, run.s), rel = nose - run.s;
      if (item.gone || rel > 190 || rel + item.long < -14) continue;
      seen.add(item);
      let object = shown.get(item);
      if (!object) {
        const livery = Math.abs(Math.floor(item.base ?? item.s)) % 4;
        object = item.kind === 'train' ? thing(`train${item.long}:${livery}`, () => trains[`${item.long}:${livery}`].clone()) : thing(item.kind, () => models[item.kind].clone());
        shown.set(item, object);
      }
      object.position.set(item.lane * RUNNER_LANE, 0, -rel);
    }
    for (const power of course.powers) {
      const rel = power.s - run.s;
      if (power.taken || rel > 150 || rel < -4) continue;
      seen.add(power);
      let object = shown.get(power);
      if (!object) { object = thing(`power${power.kind}`, () => powerModel(power.kind)); shown.set(power, object); }
      object.position.set(power.lane * RUNNER_LANE, power.y + Math.sin(state.seconds * 3) * 0.1, -rel);
      object.rotation.set(state.seconds * 1.3, state.seconds * 2.2, 0);
    }
    for (const [item, object] of shown) if (!seen.has(item)) { put(object); shown.delete(item); }
    let n = 0;
    for (const coin of course.coins) {
      const rel = coin.s - run.s;
      if (coin.taken || rel > 90 || rel < -3 || n >= 160) continue;
      spin.setFromAxisAngle(upright, state.seconds * 3.4 + coin.s * 0.35);
      coinMesh.setMatrixAt(n, matrix.compose(spot.set(coin.lane * RUNNER_LANE + (coin.pull || 0), coin.y, -rel), spin, size));
      n += 1;
    }
    coinMesh.count = n; coinMesh.instanceMatrix.needsUpdate = true;
  };

  const animate = (dt) => {
    if (!hero) return;
    const f = hero.fitted, playing = state.phase === 'run';
    const pose = {};
    if (state.phase === 'title' || state.phase === 'load') {
      clockRun += dt;
      pose.idle_look = [1, clockRun];
    } else if (state.phase === 'over') {
      pose[run.y > 0.5 ? 'knockback' : 'die_back'] = [1, Math.min(1.9, dead * 1.35)];
    } else {
      if (playing) stride = (stride + (run.speed * dt) / (f.stride('sprint') * 1.45)) % 1;
      const gait = runnerClamp((run.speed - 11) / 9, 0, 1);
      const cycle = (name) => ((stride + f.lead(name)) % 1) * f.seconds(name);
      if (run.roll > 0 && run.grounded) { rolled += dt; pose.roll = [1, 0.22 + (rolled / 0.72) * 1.2]; }
      else if (!run.grounded) {
        rolled = 0; aired += playing ? dt : 0;
        if (run.vy > -3) pose.jump_start = [1, 0.55 + Math.min(0.22, aired * 0.6)];
        else pose.jump_air = [1, aired];
      } else {
        rolled = 0; aired = 0;
        pose.run = [1 - gait * 0.75, cycle('run')];
        pose.sprint = [gait * 0.75 + 0.001, cycle('sprint')];
        if (landing > 0) { pose.jump_land = [landing * 3, 0.3 + (0.18 - landing)]; }
      }
    }
    landing = Math.max(0, landing - dt);
    hero.pose(dt, pose, run.roll > 0 ? 22 : 13);
    hero.root.position.set(run.x, run.y, 0);
    // The body leans and turns into a lane change.
    lean += (runnerClamp((run.lane * RUNNER_LANE - run.x) * 0.35, -0.5, 0.5) - lean) * Math.min(1, dt * 10);
    hero.root.rotation.set(0, Math.PI - f.facing - (playing ? lean : 0), 0);

    if (guard) {
      // The inspector is close at the start and after a stumble, else out of sight.
      const want = state.phase === 'title' ? 3.4 : state.phase === 'over' ? 1.3 : run.caught > 0 ? 2.3 : run.time < 2.5 ? 2.8 : 9;
      guardBack += (want - guardBack) * Math.min(1, dt * (state.phase === 'over' ? 3 : 1.4));
      const g = guard.fitted;
      guard.root.visible = guardBack < 7.5;
      guard.root.position.set(state.phase === 'title' ? 1.6 : run.x * 0.9 + 0.35, 0, guardBack);
      guard.pose(dt, state.phase === 'title' ? { idle_breathe: [1, clockRun] } : state.phase === 'over' && guardBack < 1.7 ? { idle: [1, dead] } : { run: [1, ((stride + 0.37 + g.lead('run')) % 1) * g.seconds('run')] });
    }
  };

  const film = (dt) => {
    const tall = camera.aspect < 1;
    if (state.phase === 'title' || state.phase === 'load') {
      const a = Math.sin(state.seconds * 0.25) * 0.14;
      camera.position.set(2.1 + a, 1.55, -3.6); camera.lookAt(-0.2, 1.15, 0.8);
      camera.fov = tall ? 70 : 50;
    } else {
      const back = tall ? 6.4 : 5.1, high = 2.75 + run.y * 0.78;
      spot.set(run.x * 0.72, high, back);
      // It comes round from the front when the run begins.
      camera.position.lerp(spot, 1 - Math.exp(-dt * (run.time < 1 ? 4 : 11)));
      camera.lookAt(run.x * 0.8 + (camera.position.x - run.x * 0.72) * 0.2, 1.25 + run.y * 0.85, -5.5);
      const fov = (tall ? 76 : 60) + runnerClamp((run.speed - 11) * 0.7, 0, 8);
      camera.fov += (fov - camera.fov) * Math.min(1, dt * 4);
    }
    camera.updateProjectionMatrix();
    shake = Math.max(0, shake - dt * 1.8);
    if (shake > 0) camera.position.x += (Math.random() - 0.5) * shake * 0.4, camera.position.y += (Math.random() - 0.5) * shake * 0.3;
  };

  function update(dt = 1 / 60, input) {
    if (gone) return state;
    dt = runnerClamp(dt, 0, 0.05);
    state.seconds += dt;
    skyUniforms.time.value = state.seconds;
    if (input && state.phase === 'title') state.phase = 'run';
    if (state.phase === 'run') {
      const asked = input ? { ...queued, ...input } : { ...queued };
      for (const key of Object.keys(queued)) delete queued[key];
      course.upTo(run.s + 220);
      const events = runnerStep(run, asked, course, dt);
      for (const e of events) {
        if (e.type === 'coin') { audio?.coin(e.streak); burst(run.x, run.y + 1, -0.3, [1, 0.8, 0.2], 5, 2); }
        else if (e.type === 'jump') audio?.jump();
        else if (e.type === 'roll') { audio?.roll(); burst(run.x, run.y + 0.1, 0, [0.65, 0.55, 0.45], 16, 2.5); }
        else if (e.type === 'lane') audio?.lane();
        else if (e.type === 'land') { audio?.land(); landing = 0.18; burst(run.x, run.y + 0.05, 0, [0.6, 0.5, 0.42], 10, 2); }
        else if (e.type === 'bump') { audio?.bump(); shake = 0.6; screen?.say('WATCH OUT'); }
        else if (e.type === 'power') { audio?.power(); screen?.say(e.kind === 'double' ? 'DOUBLE SCORE' : e.kind.toUpperCase()); }
        else if (e.type === 'smash') { audio?.crash(); shake = 0.8; burst(run.x, run.y + 1, -0.5, [0.4, 0.85, 1], 50, 6); }
        else if (e.type === 'crash') { audio?.crash(); shake = 1; state.phase = 'over'; state.why = e.why; dead = 0; state.best = Math.max(state.best, Math.floor(run.score)); frame.flash([0.35, 0.12, 0.05]); burst(run.x, run.y + 0.8, -0.3, [1, 0.7, 0.3], 60, 6); }
      }
      Object.assign(state, { score: run.score, coins: run.coins, distance: run.s, speed: run.speed, magnet: run.magnet, shield: run.shield, double: run.double });
      // A footfall twice every stride.
      const beat = Math.floor(stride * 2);
      if (beat !== stepped && run.grounded && run.roll <= 0) { audio?.step(); burst(run.x, run.y + 0.03, 0.25, [0.45, 0.38, 0.32], 2, 1); }
      stepped = beat;
      course.forget(run.s);
    } else if (state.phase === 'over') dead += dt;
    else if (state.phase === 'title' || state.phase === 'load') course.upTo(220);
    audio?.music(state.phase === 'run');

    state.theme = lay(run.s);
    blendMood(state.theme, dt);
    placeThings();
    if (state.phase !== 'pause') animate(dt);
    bubble.visible = run.shield > 0 && state.phase === 'run';
    bubble.position.set(run.x, run.y + 0.95, 0);
    bubble.scale.setScalar(1 + Math.sin(state.seconds * 8) * 0.025);
    for (let i = 0; i < BITS; i += 1) {
      const k = i * 3;
      if (bits.life[i] <= 0) { bits.at[k + 1] = -99; continue; }
      bits.life[i] -= dt; bits.v[k + 1] -= 8 * dt;
      bits.at[k] += bits.v[k] * dt; bits.at[k + 1] += bits.v[k + 1] * dt; bits.at[k + 2] += (bits.v[k + 2] + (state.phase === 'run' ? run.speed * 0.8 : 0)) * dt;
    }
    bitShape.attributes.position.needsUpdate = true; bitShape.attributes.color.needsUpdate = true;
    film(dt);
    sun.target.position.set(0, 0, -16); sun.position.copy(sun.target.position).addScaledVector(sunWay, 55);
    // The shadow is cast a little steeper than the sun stands, so the street is not one long shade.
    sun.position.y += 24; sun.target.updateMatrixWorld();
    screen?.draw(dt, state, title);
    return state;
  }

  const sized = new THREE.Vector2();
  let drawnAt = '', stamp = 0, spent = 0, drawn = 0, level = Math.min(kept.ratio, 1.25);
  const api = {
    state, group: world,
    get ready() { return loading; },
    get run() { return run; },
    get course() { return course; },
    update,
    start: begin,
    restart,
    setTheme(name) { fixed = RUNNER_THEMES.includes(name) ? name : null; },
    render(dt = 1 / 60) {
      if (gone) return;
      renderer.getSize(sized);
      const key = `${sized.x}x${sized.y}x${level}`;
      if (key !== drawnAt) { drawnAt = key; camera.aspect = sized.x / Math.max(1, sized.y); camera.updateProjectionMatrix(); renderer.setPixelRatio(level); frame.composer?.setPixelRatio(level); frame.setSize(sized.x, sized.y); }
      // Slower cards draw fewer pixels.
      const now = globalThis.performance.now(), took = now - stamp; stamp = now;
      if (took < 250) { spent += took; drawn += 1; }
      if (spent > 2000) { const each = spent / drawn; spent = 0; drawn = 0; if (each > 25 && level > 0.6) level = Math.max(0.6, level - 0.15); else if (each < 17 && level < Math.min(kept.ratio, 1.25)) level = Math.min(kept.ratio, 1.25, level + 0.1); }
      frame.render(dt);
    },
    dispose() {
      if (gone) return;
      gone = true;
      globalThis.removeEventListener?.('keydown', keydown); globalThis.document?.removeEventListener?.('visibilitychange', hidden);
      screen?.dispose(); audio?.dispose(); release(); frame.dispose(); hero?.dispose(); guard?.dispose();
      const shapes = [coinShape, gem, halo, bitShape, dome.geometry, bubble.geometry];
      for (const group of [...Object.values(pieces).flat(), ...Object.values(models), ...Object.values(trains), skyline.group]) group.traverse((o) => { if (o.isMesh) shapes.push(o.geometry); });
      for (const g of shapes) g.dispose();
      for (const m of [...Object.values(materials), coinMaterial, bitMaterial, skyMaterial, skyline.material, bubble.material]) { for (const value of Object.values(m)) if (value?.isTexture) value.dispose(); m.dispose(); }
      for (const list of store.values()) for (const object of list) object.traverse((o) => { if (o.isMesh && o.material.isMeshBasicMaterial && o.material !== materials.glow) o.material.dispose(); });
      for (const one of Object.values(environments)) one.dispose();
      sun.shadow.map?.dispose(); coinMesh.dispose();
      scene.remove(world); Object.assign(scene, { fog: kept.fog, background: kept.background, environment: kept.environment });
      renderer.shadowMap.enabled = kept.shadows; renderer.shadowMap.type = kept.type; renderer.setPixelRatio(kept.ratio); renderer.toneMapping = kept.tone;
      camera.near = kept.near; camera.far = kept.far; camera.fov = kept.fov; camera.updateProjectionMatrix();
    },
  };
  return api;
}

export { endlessRunner };
// For tests only: not part of what an app imports.
export { runnerCourse, runnerNew, runnerStep, runnerNose, RUNNER_LANE, RUNNER_ROOF, RUNNER_THEMES };
