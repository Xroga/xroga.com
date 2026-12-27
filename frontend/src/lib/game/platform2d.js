/*
 * A complete painted 2D platformer in one call, on a plain canvas (no THREE, no image files): parallax scenery, lights
 * and glow, particles, an articulated hero with a flowing scarf, five kinds of enemy, a boss, coins and powers, moving
 * platforms, checkpoints, HUD, sound, keyboard, gamepad and touch. Four themes: forest, cave, neon, snow.
 *
 * const game = sideScroller({ parent: document.body, theme: 'forest', seed: 3 });
 * or with your own level:  sideScroller({ level: { name: 'My level', theme: 'cave', rows: ['....', 'S..o..G', '#######'] } });
 *
 * Level characters (one per 48 pixel tile):  # ground   = thin platform   ^ spikes   ~ deadly liquid   X crate
 *   S start   C checkpoint   G goal   o coin   + heart   J double jump   D extra air dash   * shield   ! spring
 *   w beetle   h hopper   f bat   t spitter   u spike ball   B boss   M platform moving sideways   V moving up and down
 */

const P2D_TILE = 48;

const P2D_FEEL = {
  run: 330, accel: 2600, friction: 3000, air: 1900, gravity: 2200, fall: 900, jump: 850, cut: 0.45, coyote: 0.1,
  buffer: 0.12, slide: 120, wallJumpX: 370, wallJumpY: 800, wallLock: 0.14, dash: 780, dashTime: 0.17, dashRest: 0.28,
  double: 740, spring: 1180, slashTime: 0.24, hurtTime: 1.2, step: 1 / 120,
};

const P2D_THEMES = {
  forest: { label: 'Glimmerwood', boss: 'Thornback the Old', sky: ['#14324a', '#2f6f73', '#a9d3a2', '#f2e2a6'], sun: '#fff1bd', haze: '#9fd0b4', far: '#4f8b86', mid: '#285e58', near: '#123733', leaf: ['#3f8f4f', '#6cb55a', '#b4dd62'], soil: ['#5a3f30', '#33231f', '#8a6344'], cap: ['#8ccb45', '#4c9636', '#d8f27a'], accent: '#ffd45a', glow: '#bfff8a', ambient: '#dfe6da', liquid: ['#3fd0b0', '#0d5a5c'], weather: 'leaf', notes: [0, 2, 4, 7, 9], root: 196 },
  cave: { label: 'Crystal Deep', boss: 'Geode Maw', sky: ['#07060f', '#140f2b', '#231a45', '#3a2456'], sun: '#7d6bff', haze: '#3b2c70', far: '#1d1740', mid: '#171131', near: '#0b0819', leaf: ['#2a7f9e', '#48c8d8', '#b6f4ff'], soil: ['#3b3357', '#1c1831', '#5c5084'], cap: ['#6f64a8', '#433a70', '#a99cf0'], accent: '#5ff0ff', glow: '#62e8ff', ambient: '#59538a', liquid: ['#ff9a3c', '#8a1f18'], weather: 'mote', notes: [0, 3, 5, 7, 10], root: 146.8 },
  neon: { label: 'Neon Rooftops', boss: 'Rivet Warden', sky: ['#070519', '#1c0d3d', '#52185a', '#c8456a'], sun: '#ff8bd0', haze: '#7a2a78', far: '#2a1550', mid: '#1a0f3a', near: '#0c0820', leaf: ['#1fe0ff', '#ff3fb4', '#ffd23f'], soil: ['#2b2748', '#141228', '#46406e'], cap: ['#4b4676', '#2e2a50', '#27f3ff'], accent: '#ff4fc3', glow: '#3ff6ff', ambient: '#7a6aa8', liquid: ['#c04bff', '#2a0a5e'], weather: 'rain', notes: [0, 3, 5, 7, 10], root: 110 },
  snow: { label: 'Aurora Pass', boss: 'Rimehorn', sky: ['#0b1a3d', '#27477a', '#7fa6c9', '#f3d6c8'], sun: '#eaf6ff', haze: '#b9d3e8', far: '#7796bd', mid: '#43628c', near: '#1f3456', leaf: ['#2d5a63', '#45807f', '#eaf6ff'], soil: ['#6a7fa6', '#35456a', '#93abcf'], cap: ['#ffffff', '#c5ddf2', '#ffffff'], accent: '#8fe6ff', glow: '#bfeaff', ambient: '#cdd8ee', liquid: ['#7fdcff', '#1b4f86'], weather: 'snow', notes: [0, 2, 4, 7, 11], root: 174.6 },
};

const P2D_KINDS = {
  w: { kind: 'beetle', w: 40, h: 30, speed: 70, hp: 1 },
  h: { kind: 'hopper', w: 38, h: 34, speed: 150, hp: 1 },
  f: { kind: 'bat', w: 36, h: 30, speed: 110, hp: 1, flies: true },
  t: { kind: 'spitter', w: 40, h: 48, speed: 0, hp: 2 },
  u: { kind: 'urchin', w: 36, h: 36, speed: 100, hp: 1, spiky: true },
};

function p2dRandom(seed) {
  let s = (Math.floor(Math.abs(seed || 1) * 7919) % 2147483646) + 1;
  return () => { s = (s * 48271) % 2147483647; return (s - 1) / 2147483646; };
}

/** A whole level made from a seed, built from pieces that the hero can always cross. */
function p2dLevel(seed = 1, theme = 'forest') {
  const luck = p2dRandom(seed), tall = 15, base = 11, cells = [], movers = [];
  let at = 0, ground = base;
  const put = (x, y, ch) => { if (y >= 0 && y < tall) { while (cells.length <= x) cells.push(Array(tall).fill('.')); cells[x][y] = ch; } };
  const column = (x, top) => { for (let y = 0; y < tall; y += 1) put(x, y, y >= top ? '#' : '.'); };
  const floor = (n, top = ground) => { for (let i = 0; i < n; i += 1) column(at + i, top); at += n; return at - n; };
  const empty = (n, fill) => { for (let i = 0; i < n; i += 1) { for (let y = 0; y < tall; y += 1) put(at + i, y, '.'); if (fill) { put(at + i, tall - 2, fill); put(at + i, tall - 1, '#'); } } at += n; return at - n; };
  const arc = (x, n, y) => { for (let i = 0; i < n; i += 1) put(x + i, y - (i > 0 && i < n - 1 ? 1 : 0), 'o'); };
  const pieces = {
    meadow() { const x = floor(9); arc(x + 2, 4, ground - 2); put(x + 6, ground - 1, 'w'); put(x + 1, ground - 4, '='); put(x + 2, ground - 4, '='); put(x + 3, ground - 4, '='); put(x + 2, ground - 5, 'o'); },
    gap() { floor(3); const wide = 3 + Math.floor(luck() * 2), x = empty(wide, luck() < 0.5 ? '~' : null); arc(x, wide, ground - 3); floor(3); },
    steps() { const x = floor(3); put(x + 1, ground - 1, 'h'); ground -= 2; const y = floor(3); put(y + 1, ground - 1, 'o'); ground -= 2; const z = floor(4); arc(z, 4, ground - 2); put(z + 2, ground - 1, 'w'); ground += 2; floor(3); ground += 2; floor(3); },
    ferry() { floor(3); const x = empty(8, '~'); movers.push({ x: x + 0.5, y: ground, w: 3, dx: 4, dy: 0, seconds: 4.6 }); arc(x + 2, 4, ground - 3); floor(3); },
    lift() { const x = floor(8); put(x + 1, ground - 1, '!'); for (let i = 3; i < 7; i += 1) put(x + i, ground - 6, '='); arc(x + 3, 4, ground - 7); put(x + 5, ground - 1, 'u'); },
    spikes() { floor(3); const x = floor(3); for (let i = 0; i < 3; i += 1) put(x + i, ground - 1, '^'); arc(x, 3, ground - 3); floor(3); },
    swarm() { const x = floor(11); put(x + 3, ground - 4, 'f'); put(x + 8, ground - 5, 'f'); for (let i = 4; i < 7; i += 1) put(x + i, ground - 3, '='); put(x + 5, ground - 4, 'o'); put(x + 9, ground - 1, 't'); put(x + 1, ground - 1, 'X'); },
    wall() { const x = floor(4); put(x + 1, ground - 1, 'X'); ground -= 5; const y = floor(5); arc(y, 4, ground - 2); put(y - 1, ground + 1, 'o'); put(y - 1, ground + 3, 'o'); ground += 5; floor(3); },
    hoist() { floor(3); const x = empty(5, '^'); movers.push({ x: x + 1, y: ground, w: 3, dx: 0, dy: -3, seconds: 4 }); put(x + 2, ground - 5, 'o'); floor(4); },
  };
  floor(7); put(2, ground - 1, 'S'); put(5, ground - 1, 'o'); put(6, ground - 1, 'o');
  pieces.meadow(); pieces.gap();
  const first = floor(4); put(first + 1, ground - 1, 'J'); put(first + 3, ground - 1, 'C');
  const rest = ['steps', 'ferry', 'swarm', 'wall', 'lift', 'spikes', 'hoist'];
  for (let i = rest.length - 1; i > 0; i -= 1) { const j = Math.floor(luck() * (i + 1)); [rest[i], rest[j]] = [rest[j], rest[i]]; }
  rest.forEach((name, i) => {
    pieces[name]();
    if (i === 1) { const x = floor(3); put(x + 1, ground - 1, 'D'); }
    if (i === 3) { const x = floor(4); put(x + 1, ground - 1, 'C'); put(x + 3, ground - 1, '+'); }
  });
  const door = floor(5); put(door + 1, ground - 1, 'C'); put(door + 2, ground - 1, '*'); put(door + 3, ground - 1, '+');
  const arena = floor(20);
  put(arena + 13, ground - 1, 'B');
  for (const x of [arena + 2, arena + 3, arena + 4, arena + 15, arena + 16, arena + 17]) put(x, ground - 4, '=');
  const end = floor(6); put(end + 3, ground - 1, 'G');
  const rows = [];
  for (let y = 0; y < tall; y += 1) rows.push(cells.map((c) => c[y]).join(''));
  const look = P2D_THEMES[theme] || P2D_THEMES.forest;
  return { name: look.label, theme: P2D_THEMES[theme] ? theme : 'forest', rows, movers };
}

/** Reads level data (or a plain list of rows, or one string with new lines) and never fails on a rough one. */
function p2dParse(data) {
  const raw = typeof data === 'string' ? data.replace(/^\n+|\n+$/g, '').split('\n') : Array.isArray(data) ? data : data?.rows || data?.map || [];
  const lines = raw.map((r) => String(r));
  if (!lines.length) lines.push('S........G');
  const w = Math.max(10, ...lines.map((r) => r.length));
  while (lines.length < 12) lines.unshift('');
  if (!lines.some((r) => /[#=]/.test(r))) lines.push('#'.repeat(w));
  const h = lines.length, grid = [], level = { name: data?.name || '', theme: P2D_THEMES[data?.theme] ? data.theme : 'forest', w, h, grid, start: null, goal: null, boss: null, coins: [], items: [], enemies: [], checkpoints: [], springs: [], crates: [], movers: [] };
  for (let y = 0; y < h; y += 1) {
    grid.push(Array(w).fill('.'));
    for (let x = 0; x < w; x += 1) {
      const ch = lines[y][x] || '.', cx = (x + 0.5) * P2D_TILE, feet = (y + 1) * P2D_TILE;
      if ('#=^~'.includes(ch)) grid[y][x] = ch;
      else if (ch === 'X') { grid[y][x] = 'X'; level.crates.push({ cx: x, cy: y }); }
      else if (ch === 'S') level.start = { x: cx, y: feet };
      else if (ch === 'G') level.goal = { x: cx, y: feet };
      else if (ch === 'C') level.checkpoints.push({ x: cx, y: feet, on: false });
      else if (ch === 'o') level.coins.push({ x: cx, y: feet - P2D_TILE / 2, got: false });
      else if ('+JD*'.includes(ch)) level.items.push({ x: cx, y: feet - P2D_TILE / 2, kind: { '+': 'heart', J: 'double', D: 'dash', '*': 'shield' }[ch], got: false });
      else if (ch === '!') level.springs.push({ x: cx, y: feet, squash: 0 });
      else if (ch === 'B') level.boss = { x: cx, y: feet };
      else if (ch === 'M' || ch === 'V') level.movers.push({ x, y, w: 3, dx: ch === 'M' ? 4 : 0, dy: ch === 'V' ? -3 : 0, seconds: 4.4 });
      else if (P2D_KINDS[ch]) level.enemies.push({ ch, x: cx, y: feet });
    }
  }
  for (const m of data?.movers || []) level.movers.push({ x: +m.x || 0, y: +m.y || 0, w: m.w || 3, dx: +m.dx || 0, dy: +m.dy || 0, seconds: m.seconds || 4.4 });
  const stand = (x) => { for (let y = 1; y < h; y += 1) if ('#='.includes(grid[y][x]) && grid[y - 1][x] === '.') return { x: (x + 0.5) * P2D_TILE, y: y * P2D_TILE }; return null; };
  for (let x = 1; !level.start && x < w; x += 1) level.start = stand(x);
  for (let x = w - 2; !level.goal && x > 0; x -= 1) level.goal = stand(x);
  level.start ||= { x: P2D_TILE * 1.5, y: P2D_TILE * 4 };
  level.goal ||= { x: (w - 1.5) * P2D_TILE, y: level.start.y };
  level.bossName = data?.boss?.name || (P2D_THEMES[level.theme]).boss;
  level.bossHp = Math.max(1, data?.boss?.hp || 8);
  return level;
}

/** Everything that moves in a level, as plain numbers: no drawing, no browser. */
function p2dWorld(data, options = {}) {
  const level = p2dParse(data), hearts = options.hearts || 5;
  const world = {
    level, time: 0, state: 'playing', events: [], coins: 0, total: level.coins.length, deaths: 0, maxHearts: hearts,
    powers: { double: !!options.doubleJump, dash: 1, shield: false },
    hero: { x: level.start.x, y: level.start.y, vx: 0, vy: 0, w: 24, h: 58, face: 1, ground: false, wall: 0, coyote: 0, buffer: 0, dashT: 0, dashRest: 0, dashes: 1, jumps: 0, lock: 0, slash: 0, hurt: 0, drop: 0, hearts, rising: false, land: 0, stride: 0, on: null },
    checkpoint: { x: level.start.x, y: level.start.y }, safe: { x: level.start.x, y: level.start.y }, held: {},
    movers: level.movers.map((m) => ({ ...m, px: m.x * P2D_TILE, py: m.y * P2D_TILE, vx: 0, vy: 0, wide: m.w * P2D_TILE })),
    enemies: [], shots: [], boss: null,
  };
  for (const e of level.enemies) {
    const kind = P2D_KINDS[e.ch];
    world.enemies.push({ ...kind, x: e.x, y: kind.flies ? e.y - 10 : e.y, homeX: e.x, homeY: e.y - 10, vx: -kind.speed, vy: 0, face: -1, t: (e.x % 97) / 40, dead: 0, flash: 0, ground: false });
  }
  if (level.boss) world.boss = { ...level.boss, homeX: level.boss.x, w: 112, h: 124, vx: 0, vy: 0, face: -1, hp: level.bossHp, max: level.bossHp, mode: 'sleep', t: 0, turn: 0, flash: 0, ground: true, dead: 0 };
  return world;
}

function p2dCell(world, cx, cy) {
  if (cx < 0 || cx >= world.level.w) return '#';
  if (cy < 0 || cy >= world.level.h) return '.';
  return world.level.grid[cy][cx];
}

function p2dSolid(world, px, py) { const c = p2dCell(world, Math.floor(px / P2D_TILE), Math.floor(py / P2D_TILE)); return c === '#' || c === 'X'; }

// Moves a body by its speed against the tiles: one axis at a time so corners never catch.
function p2dMove(world, body, dt) {
  const half = body.w / 2, T = P2D_TILE;
  let hitX = 0, hitY = 0;
  body.x += body.vx * dt;
  if (body.vx) {
    const edge = body.x + Math.sign(body.vx) * half;
    for (let y = body.y - body.h + 1; ; y += T / 2) {
      const py = Math.min(y, body.y - 1);
      if (p2dSolid(world, edge, py)) { hitX = Math.sign(body.vx); body.x = hitX > 0 ? Math.floor(edge / T) * T - half - 0.01 : (Math.floor(edge / T) + 1) * T + half + 0.01; body.vx = 0; break; }
      if (py >= body.y - 1) break;
    }
  }
  const before = body.y;
  body.y += body.vy * dt;
  body.ground = false;
  const edge = body.vy >= 0 ? body.y : body.y - body.h;
  for (const px of [body.x - half + 1, body.x, body.x + half - 1]) {
    const cell = p2dCell(world, Math.floor(px / T), Math.floor(edge / T)), top = Math.floor(edge / T) * T;
    if (cell === '#' || cell === 'X') {
      if (body.vy >= 0) { body.y = top; body.ground = true; } else body.y = top + T + body.h;
      hitY = body.vy >= 0 ? 1 : -1; body.vy = 0; break;
    }
    if (cell === '=' && body.vy >= 0 && before <= top + 0.5 && !body.drop) { body.y = top; body.ground = true; hitY = 1; body.vy = 0; break; }
  }
  return { hitX, hitY };
}

function p2dTouch(a, b) { return Math.abs(a.x - b.x) * 2 < a.w + b.w && a.y > b.y - b.h && b.y > a.y - a.h; }

function p2dHurt(world, fromX, back) {
  const hero = world.hero, emit = world.events;
  if (hero.hurt > 0 && !back) return;
  if (world.powers.shield && !back) { world.powers.shield = false; hero.hurt = P2D_FEEL.hurtTime; emit.push({ type: 'shield', x: hero.x, y: hero.y - 30 }); return; }
  hero.hearts -= 1; hero.hurt = P2D_FEEL.hurtTime; hero.dashT = 0;
  emit.push({ type: 'hurt', x: hero.x, y: hero.y - 30 });
  if (hero.hearts <= 0) { hero.hearts = 0; world.state = 'lost'; world.deaths += 1; emit.push({ type: 'lose', x: hero.x, y: hero.y - 30 }); return; }
  if (back) { hero.x = world.safe.x; hero.y = world.safe.y; hero.vx = 0; hero.vy = 0; hero.on = null; emit.push({ type: 'respawn', x: hero.x, y: hero.y - 30 }); } else { hero.vx = (hero.x < fromX ? -1 : 1) * 300; hero.vy = -420; hero.lock = 0.22; }
}

/** After losing: back to the last checkpoint with full hearts, coins kept, boss rested. */
function p2dRevive(world) {
  const hero = world.hero;
  Object.assign(hero, { x: world.checkpoint.x, y: world.checkpoint.y, vx: 0, vy: 0, hearts: world.maxHearts, hurt: 1.5, dashT: 0, lock: 0, on: null });
  world.safe = { ...world.checkpoint }; world.shots = []; world.state = 'playing';
  const b = world.boss;
  if (b && !b.dead) Object.assign(b, { x: b.homeX, y: world.level.boss.y, vx: 0, vy: 0, hp: b.max, mode: 'sleep', t: 0 });
}

function p2dStrike(world, target, amount, from) {
  if (target.flash > 0 || target.dead) return false;
  target.hp -= amount; target.flash = 0.35;
  const boss = target === world.boss;
  world.events.push({ type: target.hp <= 0 ? (boss ? 'bossdown' : 'kill') : (boss ? 'bosshit' : 'hit'), x: target.x, y: target.y - target.h / 2, from, kind: target.kind });
  if (target.hp <= 0) { target.dead = 0.001; target.vy = -200; }
  return true;
}

function p2dEnemy(world, e, dt) {
  const hero = world.hero, dx = hero.x - e.x, dy = (hero.y - 30) - (e.y - e.h / 2);
  e.t += dt; e.flash = Math.max(0, e.flash - dt);
  if (e.dead) { e.dead += dt; return; }
  if (Math.abs(dx) > 900) return;
  if (e.kind === 'bat') {
    const near = Math.hypot(dx, dy) < 260;
    const tx = near ? hero.x : e.homeX + Math.sin(e.t * 0.9) * 90, ty = near ? hero.y - 24 : e.homeY + Math.sin(e.t * 2.3) * 24;
    e.vx += Math.max(-1, Math.min(1, (tx - e.x) / 60)) * 320 * dt; e.vy += Math.max(-1, Math.min(1, (ty - e.y) / 40)) * 320 * dt;
    e.vx = Math.max(-e.speed, Math.min(e.speed, e.vx * 0.995)); e.vy = Math.max(-e.speed, Math.min(e.speed, e.vy * 0.995));
    e.x += e.vx * dt; e.y += e.vy * dt; e.face = e.vx < 0 ? -1 : 1;
    return;
  }
  e.vy = Math.min(900, e.vy + P2D_FEEL.gravity * dt);
  if (e.kind === 'spitter') {
    e.face = dx < 0 ? -1 : 1;
    if (e.t > 2.4 && Math.abs(dx) < 520 && Math.abs(dy) < 260) { e.t = 0; world.shots.push({ x: e.x + e.face * 18, y: e.y - 34, vx: e.face * 250, vy: -60, g: 120, r: 9, life: 3 }); world.events.push({ type: 'spit', x: e.x, y: e.y - 34 }); }
    e.vx = 0; p2dMove(world, e, dt); return;
  }
  if (e.kind === 'hopper') {
    if (e.ground) { e.vx = 0; if (e.t > 1.3) { e.t = 0; e.face = Math.abs(dx) < 420 ? Math.sign(dx) || 1 : -e.face; e.vx = e.face * e.speed; e.vy = -620; } }
    const wasVx = e.vx, hit = p2dMove(world, e, dt);
    if (hit.hitX) e.vx = -wasVx * 0.5;
    return;
  }
  e.vx = e.face * e.speed;
  const hit = p2dMove(world, e, dt);
  // Turn at walls, and at ledges so walkers stay on their platform.
  if (hit.hitX || (e.ground && !'#=X'.includes(p2dCell(world, Math.floor((e.x + e.face * (e.w / 2 + 2)) / P2D_TILE), Math.floor((e.y + 4) / P2D_TILE))))) e.face = -e.face;
}

function p2dBoss(world, b, dt) {
  const hero = world.hero, dx = hero.x - b.x, rage = b.hp <= b.max / 2 ? 1.35 : 1;
  b.flash = Math.max(0, b.flash - dt); b.t += dt;
  if (b.dead) { b.dead += dt; return; }
  const go = (mode) => { b.mode = mode; b.t = 0; };
  b.vy = Math.min(1100, b.vy + P2D_FEEL.gravity * dt);
  if (b.mode === 'sleep') { b.vx = 0; if (Math.abs(dx) < 430 && Math.abs(hero.y - b.y) < 260) { go('roar'); world.events.push({ type: 'roar', x: b.x, y: b.y - 60 }); } } else if (b.mode === 'roar') { b.vx = 0; b.face = dx < 0 ? -1 : 1; if (b.t > 1.1) go('walk'); } else if (b.mode === 'walk') {
    b.face = dx < 0 ? -1 : 1; b.vx = b.face * 90 * rage;
    if (b.t > 1.6 / rage) { b.turn += 1; go(['windCharge', 'windLeap', 'windSpit'][b.turn % 3]); }
  } else if (b.mode === 'windCharge') { b.vx = 0; b.face = dx < 0 ? -1 : 1; if (b.t > 0.7 / rage) go('charge'); } else if (b.mode === 'charge') {
    b.vx = b.face * 470 * rage;
    if (b.t > 1.2) go('tired');
  } else if (b.mode === 'windLeap') {
    b.vx = 0;
    if (b.t > 0.55 / rage) { go('leap'); b.vy = -780; b.air = Math.max(-330, Math.min(330, dx / 0.8)); }
  } else if (b.mode === 'leap') {
    b.vx = b.air;
    if (b.ground && b.t > 0.15) { go('tired'); for (const way of [-1, 1]) world.shots.push({ x: b.x + way * 50, y: b.y - 14, vx: way * 330, vy: 0, g: 0, r: 14, life: 1.5, wave: true }); world.events.push({ type: 'slam', x: b.x, y: b.y }); }
  } else if (b.mode === 'windSpit') {
    b.vx = 0; b.face = dx < 0 ? -1 : 1;
    if (b.t > 0.6 / rage) { const n = rage > 1 ? 5 : 3; for (let i = 0; i < n; i += 1) world.shots.push({ x: b.x + b.face * 30, y: b.y - 80, vx: b.face * (130 + i * 85), vy: -420 - (i % 2) * 90, g: 900, r: 11, life: 4 }); world.events.push({ type: 'spit', x: b.x, y: b.y - 80 }); go('tired'); }
  } else if (b.mode === 'tired') { b.vx *= 0.9; if (b.t > 1.2 / rage) go('walk'); }
  const hit = p2dMove(world, b, dt);
  if (hit.hitX && b.mode === 'charge') { go('tired'); world.events.push({ type: 'slam', x: b.x + hit.hitX * 48, y: b.y }); }
  if (b.y > world.level.h * P2D_TILE + 200) { b.y = world.level.boss.y; b.x = b.homeX; b.vy = 0; }
}

/** One moment of play. input holds booleans: left right down jump dash slash. */
function p2dStep(world, input = {}, dt = P2D_FEEL.step) {
  const F = P2D_FEEL, hero = world.hero, level = world.level, T = P2D_TILE, emit = world.events;
  if (world.state !== 'playing') return world;
  const press = (name) => input[name] && !world.held[name];
  const jumpNow = press('jump'), dashNow = press('dash'), slashNow = press('slash');
  world.held = { jump: !!input.jump, dash: !!input.dash, slash: !!input.slash };
  world.time += dt;
  for (const m of world.movers) {
    const share = (1 - Math.cos((world.time / m.seconds) * Math.PI * 2)) / 2;
    const px = (m.x + m.dx * share) * T, py = (m.y + m.dy * share) * T;
    m.vx = px - m.px; m.vy = py - m.py; m.px = px; m.py = py;
  }
  if (hero.on) { hero.x += hero.on.vx; hero.y = hero.on.py; }

  for (const key of ['hurt', 'dashRest', 'lock', 'drop', 'land', 'slash']) hero[key] = Math.max(0, hero[key] - dt);
  hero.coyote = hero.ground ? F.coyote : Math.max(0, hero.coyote - dt);
  hero.buffer = jumpNow ? F.buffer : Math.max(0, hero.buffer - dt);
  const move = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  hero.wall = 0;
  if (!hero.ground) for (const way of [-1, 1]) if (p2dSolid(world, hero.x + way * (hero.w / 2 + 3), hero.y - 44) && p2dSolid(world, hero.x + way * (hero.w / 2 + 3), hero.y - 12)) hero.wall = way;
  if (move && !hero.lock && !hero.dashT) hero.face = move;

  if (slashNow && !hero.slash) { hero.slash = F.slashTime; emit.push({ type: 'slash', x: hero.x + hero.face * 30, y: hero.y - 32 }); }
  if (dashNow && hero.dashes > 0 && !hero.dashRest) {
    hero.dashes -= 1; hero.dashT = F.dashTime; hero.dashRest = F.dashRest + F.dashTime;
    if (hero.wall) hero.face = -hero.wall; else if (move) hero.face = move;
    emit.push({ type: 'dash', x: hero.x, y: hero.y - 30 });
  }
  if (hero.buffer > 0) {
    if (input.down && hero.ground && p2dCell(world, Math.floor(hero.x / T), Math.floor((hero.y + 2) / T)) === '=') { hero.drop = 0.2; hero.buffer = 0; hero.coyote = 0; hero.y += 2; } else if (hero.coyote > 0) {
      hero.vy = -F.jump; hero.buffer = 0; hero.coyote = 0; hero.ground = false; hero.rising = true; hero.on = null; hero.dashT = 0;
      emit.push({ type: 'jump', x: hero.x, y: hero.y });
    } else if (hero.wall) {
      hero.vy = -F.wallJumpY; hero.vx = -hero.wall * F.wallJumpX; hero.face = -hero.wall; hero.lock = F.wallLock; hero.buffer = 0; hero.rising = true; hero.dashT = 0;
      emit.push({ type: 'walljump', x: hero.x + hero.wall * 12, y: hero.y - 20 });
    } else if (jumpNow && world.powers.double && hero.jumps < 1) {
      hero.vy = -F.double; hero.jumps += 1; hero.buffer = 0; hero.rising = true; hero.dashT = 0;
      emit.push({ type: 'double', x: hero.x, y: hero.y });
    }
  }
  if (hero.rising && !input.jump && hero.vy < 0) { hero.vy *= F.cut; hero.rising = false; }
  if (hero.vy >= 0) hero.rising = false;

  if (hero.dashT > 0) {
    hero.dashT = Math.max(0, hero.dashT - dt); hero.vx = hero.face * F.dash; hero.vy = 0;
    if (!hero.dashT) hero.vx = hero.face * F.run;
  } else {
    if (!hero.lock) {
      const want = move * F.run, rate = (hero.ground ? (move ? F.accel : F.friction) : F.air) * dt;
      hero.vx += Math.max(-rate, Math.min(rate, want - hero.vx));
    }
    hero.vy = Math.min(F.fall, hero.vy + F.gravity * dt);
    if (hero.wall && move === hero.wall && hero.vy > F.slide) hero.vy = F.slide;
  }
  const wasAir = !hero.ground, falling = hero.vy, hit = p2dMove(world, hero, dt);
  hero.on = null;
  for (const m of world.movers) {
    if (hero.vy >= 0 && !hero.drop && hero.x + hero.w / 2 > m.px && hero.x - hero.w / 2 < m.px + m.wide && hero.y >= m.py - 3 - Math.max(0, m.vy) && hero.y <= m.py + 10 + Math.abs(m.vy)) { hero.y = m.py; hero.vy = 0; hero.ground = true; hero.on = m; break; }
  }
  if (hero.ground) {
    if (wasAir && falling > 260) { hero.land = 0.18; emit.push({ type: 'land', x: hero.x, y: hero.y, hard: falling > 700 }); }
    hero.jumps = 0; if (!hero.dashT) hero.dashes = world.powers.dash;
    hero.stride += Math.abs(hero.vx) * dt;
    const under = (dx) => '#='.includes(p2dCell(world, Math.floor((hero.x + dx) / T), Math.floor((hero.y + 2) / T)));
    if (!hero.on && under(-30) && under(30)) world.safe = { x: hero.x, y: hero.y };
  }
  if (hero.wall && hit.hitX) hero.dashes = world.powers.dash;

  // Spikes, liquid and bottomless falls send the hero back to safe ground.
  const low = p2dCell(world, Math.floor(hero.x / T), Math.floor((hero.y - 4) / T));
  if ((low === '^' && hero.y % T > T - 26) || (low === '^' && hero.y % T === 0) || (low === '~' && (hero.y - 4) % T > 10) || hero.y > level.h * T + 120) { p2dHurt(world, hero.x, true); return world; }

  for (const s of level.springs) {
    s.squash = Math.max(0, s.squash - dt);
    if (hero.vy >= 0 && Math.abs(hero.x - s.x) < 30 && hero.y > s.y - 24 && hero.y <= s.y + 1) { hero.vy = -F.spring; hero.rising = false; hero.ground = false; hero.jumps = 0; hero.dashes = world.powers.dash; s.squash = 0.3; emit.push({ type: 'spring', x: s.x, y: s.y }); }
  }
  for (const c of level.coins) if (!c.got && Math.abs(c.x - hero.x) < 28 && Math.abs(c.y - (hero.y - 29)) < 44) { c.got = true; world.coins += 1; emit.push({ type: 'coin', x: c.x, y: c.y }); }
  for (const c of level.items) {
    if (c.got || Math.abs(c.x - hero.x) > 30 || Math.abs(c.y - (hero.y - 29)) > 46) continue;
    c.got = true;
    if (c.kind === 'heart') hero.hearts = Math.min(world.maxHearts, hero.hearts + 1);
    if (c.kind === 'double') world.powers.double = true;
    if (c.kind === 'dash') { world.powers.dash = 2; hero.dashes = 2; }
    if (c.kind === 'shield') world.powers.shield = true;
    emit.push({ type: 'power', x: c.x, y: c.y, kind: c.kind });
  }
  for (const c of level.checkpoints) if (!c.on && Math.abs(c.x - hero.x) < 30 && Math.abs(c.y - hero.y) < 60) { c.on = true; world.checkpoint = { x: c.x, y: c.y }; emit.push({ type: 'checkpoint', x: c.x, y: c.y }); }

  const blade = hero.slash > F.slashTime - 0.14 ? { x: hero.x + hero.face * 38, y: hero.y - 4, w: 60, h: 60 } : null;
  if (blade) {
    for (const c of level.crates) {
      if (level.grid[c.cy][c.cx] === 'X' && p2dTouch(blade, { x: (c.cx + 0.5) * T, y: (c.cy + 1) * T, w: T, h: T })) { level.grid[c.cy][c.cx] = '.'; world.coins += 1; world.total += 1; emit.push({ type: 'crate', x: (c.cx + 0.5) * T, y: (c.cy + 0.5) * T }); }
    }
    for (const s of world.shots) if (!s.wave && s.life > 0 && p2dTouch(blade, { x: s.x, y: s.y + s.r, w: s.r * 2, h: s.r * 2 })) { s.life = 0; emit.push({ type: 'hit', x: s.x, y: s.y }); }
  }

  const foes = world.boss ? [...world.enemies, world.boss] : world.enemies;
  for (const e of world.enemies) p2dEnemy(world, e, dt);
  if (world.boss) p2dBoss(world, world.boss, dt);
  for (const e of foes) {
    if (e.dead || Math.abs(e.x - hero.x) > 200) continue;
    if (blade && p2dTouch(blade, e) && p2dStrike(world, e, 1, 'slash')) { if (e !== world.boss) e.x += hero.face * 14; if (!hero.ground) hero.vy = Math.min(hero.vy, -260); }
    if (e.dead || !p2dTouch(hero, e)) continue;
    const stomp = hero.vy > 60 && hero.y - (e.y - e.h) < Math.min(30, e.h * 0.6) && !e.spiky;
    if (stomp) { p2dStrike(world, e, 1, 'stomp'); hero.vy = input.jump ? -760 : -480; hero.rising = false; hero.jumps = 0; hero.dashes = world.powers.dash; } else if (hero.dashT > 0) p2dStrike(world, e, 1, 'dash');
    else if (!e.flash) p2dHurt(world, e.x, false);
  }
  for (const s of world.shots) {
    s.life -= dt; s.vy += s.g * dt; s.x += s.vx * dt; s.y += s.vy * dt;
    if (p2dSolid(world, s.x, s.y)) s.life = 0;
    if (s.life > 0 && Math.abs(s.x - hero.x) < hero.w / 2 + s.r * 0.7 && s.y > hero.y - hero.h - s.r * 0.5 && s.y < hero.y + s.r * 0.5) { if (!hero.dashT) p2dHurt(world, s.x, false); if (!s.wave) s.life = 0; }
  }
  world.shots = world.shots.filter((s) => s.life > 0);
  world.enemies = world.enemies.filter((e) => e.dead < 0.6);
  if (world.state === 'playing' && (!world.boss || world.boss.dead) && Math.abs(hero.x - level.goal.x) < 34 && Math.abs(hero.y - level.goal.y) < 70) { world.state = 'won'; emit.push({ type: 'win', x: hero.x, y: hero.y - 30 }); }
  return world;
}

/* ------------------------------------------------------------------ drawing ------------------------------------- */

function p2dCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
}

function p2dRgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function p2dAlpha(hex, a) { const [r, g, b] = p2dRgb(hex); return `rgba(${r},${g},${b},${a})`; }
function p2dMix(a, b, t) { const x = p2dRgb(a), y = p2dRgb(b); return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')}`; }

const p2dGlows = new Map();
// A soft round light, made once per colour and stretched wherever it is wanted.
function p2dGlow(g, x, y, r, color, alpha = 1) {
  let sprite = p2dGlows.get(color);
  if (!sprite) {
    sprite = p2dCanvas(128, 128);
    const c = sprite.getContext('2d'), fade = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    fade.addColorStop(0, p2dAlpha(color, 1)); fade.addColorStop(0.25, p2dAlpha(color, 0.55)); fade.addColorStop(0.6, p2dAlpha(color, 0.16)); fade.addColorStop(1, p2dAlpha(color, 0));
    c.fillStyle = fade; c.fillRect(0, 0, 128, 128);
    p2dGlows.set(color, sprite);
  }
  const was = g.globalAlpha;
  g.globalAlpha = was * alpha; g.drawImage(sprite, x - r, y - r, r * 2, r * 2); g.globalAlpha = was;
}

function p2dDisc(g, x, y, rx, ry, fill, turn = 0) { g.fillStyle = fill; g.beginPath(); g.ellipse(x, y, Math.max(0.1, rx), Math.max(0.1, ry), turn, 0, 7); g.fill(); }
function p2dShape(g, points, fill) { g.fillStyle = fill; g.beginPath(); points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill(); }
function p2dLine(g, points, width, color) { g.strokeStyle = color; g.lineWidth = width; g.lineCap = 'round'; g.lineJoin = 'round'; g.beginPath(); points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }
function p2dRound(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }

// A clump of foliage: many small leaves over a dark core, lit from the upper left.
function p2dClump(g, rnd, x, y, r, dark, mid, light) {
  p2dDisc(g, x, y, r, r * 0.8, dark);
  for (let i = 0; i < r * 1.5; i += 1) {
    const a = rnd() * 7, d = Math.sqrt(rnd()) * r * 1.08, px = x + Math.cos(a) * d, py = y + Math.sin(a) * d * 0.8, up = (px - x) * -0.5 + (y - py);
    p2dDisc(g, px, py, 3 + rnd() * r * 0.13, 2 + rnd() * r * 0.07, up > r * 0.35 ? light : up > -r * 0.2 ? mid : dark, rnd() * 3);
  }
}

// Backdrops are painted once into strips that repeat without a seam: everything near an edge is drawn twice.
function p2dBackdrops(theme, look, seed) {
  const W = 1600, H = 620, rnd = p2dRandom(seed + 31), layers = [];
  const paint = (speed, rise, draw) => {
    const canvas = p2dCanvas(W, H), g = canvas.getContext('2d');
    draw(g);
    layers.push({ canvas, speed, rise });
  };
  const wrap = (x, reach, draw) => { draw(x); if (x < reach) draw(x + W); if (x > W - reach) draw(x - W); };
  const ridge = (g, base, amp, color, bumps, cap) => {
    const points = [];
    for (let x = 0; x <= W; x += 16) {
      const a = (x / W) * Math.PI * 2;
      points.push([x, base - amp * (0.55 * Math.abs(Math.sin(a * bumps + seed)) + 0.3 * Math.abs(Math.sin(a * (bumps * 2 + 1) + 2)) + 0.12 * Math.sin(a * 17))]);
    }
    const shade = g.createLinearGradient(0, base - amp, 0, H);
    shade.addColorStop(0, color); shade.addColorStop(1, p2dMix(color, look.haze, 0.55));
    p2dShape(g, [...points, [W, H], [0, H]], shade);
    if (cap) {
      g.save(); g.beginPath(); points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.lineTo(W, H); g.lineTo(0, H); g.clip();
      for (let i = 1; i < points.length - 1; i += 1) { const [x, y] = points[i]; if (y < base - amp * 0.45) p2dShape(g, [[x - 22, y - 2], [x + 22, y - 2], [x + 6, y + 16 + rnd() * 22], [x, y + 8], [x - 9, y + 14 + rnd() * 14]], cap); }
      g.restore();
    }
  };
  const mist = (g, y, h, alpha) => { const f = g.createLinearGradient(0, y - h, 0, y + h); f.addColorStop(0, p2dAlpha(look.haze, 0)); f.addColorStop(0.5, p2dAlpha(look.haze, alpha)); f.addColorStop(1, p2dAlpha(look.haze, 0)); g.fillStyle = f; g.fillRect(0, y - h, W, h * 2); };
  const pine = (g, x, base, tall, color, snow) => {
    p2dLine(g, [[x, base], [x, base - tall * 0.9]], tall * 0.035, color);
    for (let k = 0; k < 6; k += 1) {
      const y = base - tall * (0.18 + k * 0.14), wide = tall * (0.26 - k * 0.035);
      p2dShape(g, [[x, y - tall * 0.2], [x + wide, y + 6], [x + wide * 0.4, y - 1], [x, y + 9], [x - wide * 0.4, y - 1], [x - wide, y + 6]], color);
      if (snow) p2dShape(g, [[x, y - tall * 0.2], [x + wide * 0.62, y - 6], [x + wide * 0.2, y - tall * 0.07], [x, y - tall * 0.03], [x - wide * 0.55, y - 3]], snow);
    }
  };

  if (theme === 'forest') {
    paint(0.08, 0.02, (g) => { ridge(g, 400, 170, p2dMix(look.far, look.haze, 0.55), 2); mist(g, 400, 90, 0.7); ridge(g, 470, 110, p2dMix(look.far, look.haze, 0.25), 3); mist(g, 480, 80, 0.55); });
    paint(0.2, 0.05, (g) => {
      for (let i = 0; i < 26; i += 1) wrap(i * 62 + rnd() * 34, 150, (x) => {
        const r = p2dRandom(i + 4), tall = 200 + r() * 190;
        p2dLine(g, [[x, H], [x + r() * 14 - 7, H - tall]], 8 + r() * 8, look.far);
        for (let k = 0; k < 4; k += 1) p2dClump(g, r, x + r() * 80 - 40, H - tall + r() * 90 - 40, 30 + r() * 30, look.far, p2dMix(look.far, look.leaf[0], 0.3), p2dMix(look.far, look.sun, 0.3));
      });
      mist(g, 520, 130, 0.6);
    });
    paint(0.42, 0.1, (g) => {
      for (let i = 0; i < 7; i += 1) wrap(i * 230 + rnd() * 90, 190, (x) => {
        const r = p2dRandom(i + 40), wide = 30 + r() * 30, lean = r() * 40 - 20;
        p2dShape(g, [[x - wide * 1.6, H], [x - wide / 2, H - 120], [x - wide * 0.4 + lean, 0], [x + wide * 0.4 + lean, 0], [x + wide / 2, H - 120], [x + wide * 1.7, H]], look.mid);
        for (let k = 0; k < 9; k += 1) p2dLine(g, [[x - wide * 0.3 + r() * wide * 0.6 + lean * r(), r() * H * 0.8], [x - wide * 0.3 + r() * wide * 0.6 + lean * r(), r() * H]], 2, p2dMix(look.mid, look.near, 0.7));
        p2dLine(g, [[x - wide * 0.45, H - 130], [x - wide * 0.38 + lean, 6]], 4, p2dAlpha(look.sun, 0.22));
        p2dLine(g, [[x + lean * 0.6, 200], [x + lean + 70, 130], [x + 120, 135]], 11, look.mid);
        for (let k = 0; k < 6; k += 1) p2dClump(g, r, x + r() * 260 - 130, r() * 110, 38 + r() * 34, look.near, look.mid, p2dMix(look.mid, look.leaf[1], 0.45));
      });
      for (let i = 0; i < 30; i += 1) wrap(i * 54 + rnd() * 30, 90, (x) => { const r = p2dRandom(i + 90); p2dClump(g, r, x, H - 20 - r() * 40, 30 + r() * 28, look.near, look.mid, p2dMix(look.mid, look.leaf[1], 0.4)); });
    });
  } else if (theme === 'cave') {
    const rocks = (g, color, n, reach, salt) => {
      for (let i = 0; i < n; i += 1) wrap(i * (W / n) + rnd() * 50, 130, (x) => {
        const r = p2dRandom(i + salt), top = 70 + r() * reach, wide = 34 + r() * 60, up = 50 + r() * reach;
        p2dShape(g, [[x - wide, 0], [x + wide, 0], [x + wide * 0.45, top * 0.5], [x + 6, top], [x - wide * 0.35, top * 0.6]], color);
        p2dShape(g, [[x - wide * 1.3 + 80, H], [x - wide * 0.3 + 80, H - up], [x + 90, H - up * 1.15], [x + wide + 80, H]], color);
        p2dLine(g, [[x - wide * 0.7, 6], [x + 4, top - 8]], 3, p2dAlpha(look.leaf[1], 0.12));
      });
    };
    const crystal = (g, x, y, tall, color, r, flip = 1) => {
      p2dGlow(g, x, y - flip * tall * 0.4, tall * 1.8, color, 0.55);
      for (let k = -2; k <= 2; k += 1) {
        const h = tall * (1 - Math.abs(k) * 0.24) * (0.8 + r() * 0.4) * flip, bx = x + k * tall * 0.17, lean = k * tall * 0.14;
        p2dShape(g, [[bx - tall * 0.09, y], [bx + lean - tall * 0.07, y - h * 0.75], [bx + lean * 1.3, y - h], [bx + lean + tall * 0.09, y - h * 0.72], [bx + tall * 0.1, y]], p2dMix(color, '#14102c', 0.45));
        p2dShape(g, [[bx - tall * 0.09, y], [bx + lean - tall * 0.07, y - h * 0.75], [bx + lean * 1.3, y - h], [bx + tall * 0.01, y]], p2dAlpha(color, 0.75));
      }
    };
    paint(0.07, 0.03, (g) => { rocks(g, p2dMix(look.far, look.haze, 0.6), 18, 220, 3); mist(g, 380, 200, 0.55); });
    paint(0.2, 0.08, (g) => { rocks(g, look.far, 12, 190, 50); for (let i = 0; i < 6; i += 1) wrap(i * 265 + 90, 160, (x) => crystal(g, x, H - 120 - ((i * 53) % 90), 70, i % 2 ? '#b06bff' : look.leaf[1], p2dRandom(i + 2))); mist(g, 560, 120, 0.5); });
    paint(0.45, 0.14, (g) => {
      rocks(g, look.mid, 8, 130, 120);
      for (let i = 0; i < 5; i += 1) wrap(i * 320 + 40, 120, (x) => crystal(g, x, H - 46, 54, i % 2 ? look.leaf[1] : '#ff6fd8', p2dRandom(i + 20)));
      for (let i = 0; i < 9; i += 1) wrap(i * 178 + 130, 90, (x) => { const r = p2dRandom(i + 7), tall = 30 + r() * 60; p2dGlow(g, x, H - 60 - tall, 50, look.leaf[1], 0.45); p2dLine(g, [[x, H - 40], [x + 5, H - 60 - tall]], 6, '#2c3a62'); p2dDisc(g, x + 5, H - 62 - tall, 20 + r() * 14, 11, p2dMix(look.leaf[0], look.mid, 0.2)); p2dDisc(g, x + 1, H - 66 - tall, 13, 5, p2dAlpha(look.leaf[2], 0.7)); });
    });
  } else if (theme === 'neon') {
    const towers = (g, color, n, low, high, salt, lit) => {
      for (let i = 0; i < n; i += 1) wrap(i * (W / n) + rnd() * 24, 190, (x) => {
        const r = p2dRandom(i + salt), wide = (W / n) * (0.75 + r() * 0.55), tall = low + r() * (high - low), top = H - tall;
        const face = g.createLinearGradient(0, top, 0, H);
        face.addColorStop(0, color); face.addColorStop(1, p2dMix(color, look.haze, 0.5));
        g.fillStyle = face; g.fillRect(x, top, wide, tall);
        g.fillRect(x + wide * 0.25, top - 22, wide * 0.4, 22);
        p2dLine(g, [[x + wide * 0.45, top - 22], [x + wide * 0.45, top - 22 - r() * 50]], 3, color);
        g.fillStyle = p2dAlpha(look.sun, 0.25); g.fillRect(x, top, 2, tall);
        const hue = look.leaf[Math.floor(r() * 3)];
        for (let wy = top + 14; wy < H - 20; wy += 17) for (let wx = x + 9; wx < x + wide - 12; wx += 14) if (r() < lit) { g.fillStyle = p2dAlpha(r() < 0.75 ? '#ffd9a0' : hue, 0.25 + r() * 0.55); g.fillRect(wx, wy, 6, 8); }
        if (r() < 0.55) {
          // A glowing sign made of shapes, no writing.
          const sx = x + wide * 0.12, sy = top + 36 + r() * 90, sw = 22 + r() * 18, sh = 60 + r() * 70;
          p2dGlow(g, sx + sw / 2, sy + sh / 2, sh * 1.3, hue, 0.4);
          g.strokeStyle = hue; g.lineWidth = 3; p2dRound(g, sx, sy, sw, sh, 7); g.stroke();
          for (let k = 0; k < 4; k += 1) { const yy = sy + 12 + k * (sh - 20) / 4; p2dLine(g, k % 2 ? [[sx + 6, yy], [sx + sw - 6, yy + 6]] : [[sx + 7, yy + 6], [sx + sw / 2, yy], [sx + sw - 7, yy + 6]], 3, '#fff3fb'); }
        }
      });
    };
    paint(0.06, 0.02, (g) => { towers(g, p2dMix(look.far, look.haze, 0.5), 22, 150, 370, 1, 0.16); mist(g, 500, 160, 0.65); });
    paint(0.18, 0.06, (g) => { towers(g, look.far, 13, 140, 330, 60, 0.22); mist(g, 580, 140, 0.55); });
    paint(0.4, 0.12, (g) => {
      towers(g, look.mid, 8, 90, 220, 130, 0.14);
      for (let k = 0; k < 2; k += 1) { g.strokeStyle = p2dAlpha(look.near, 0.75); g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, 130 + k * 70); for (let x = 0; x < W; x += 400) g.quadraticCurveTo(x + 200, 190 + k * 70, x + 400, 130 + k * 70); g.stroke(); }
    });
  } else {
    paint(0.06, 0.02, (g) => { ridge(g, 430, 250, look.far, 2, '#eef6ff'); mist(g, 440, 100, 0.75); });
    paint(0.18, 0.06, (g) => {
      ridge(g, 500, 130, p2dMix(look.far, look.mid, 0.5), 3, '#dcebfb');
      for (let i = 0; i < 60; i += 1) wrap(i * 27 + rnd() * 16, 60, (x) => pine(g, x, H - 40 - ((i * 37) % 60), 70 + ((i * 53) % 60), p2dMix(look.mid, look.haze, 0.3), p2dAlpha('#eaf4ff', 0.5)));
      mist(g, 580, 110, 0.7);
    });
    paint(0.42, 0.12, (g) => {
      for (let i = 0; i < 17; i += 1) wrap(i * 94 + rnd() * 50, 120, (x) => pine(g, x, H + 10, 150 + ((i * 97) % 190), look.mid, '#b9d2ee'));
      const drift = g.createLinearGradient(0, H - 70, 0, H); drift.addColorStop(0, '#c4d9f2'); drift.addColorStop(1, '#6f8dbb');
      for (let i = 0; i < 16; i += 1) wrap(i * 100, 130, (x) => p2dDisc(g, x, H, 120, 34 + ((i * 29) % 30), drift));
    });
  }

  // Dark shapes close to the camera, passing faster than the ground.
  const front = p2dCanvas(W, 150), over = p2dCanvas(W, 130);
  {
    const g = front.getContext('2d'), h = over.getContext('2d');
    for (let i = 0; i < 9; i += 1) wrap(i * 178 + rnd() * 100, 110, (x) => {
      const r = p2dRandom(i + 300), ink = p2dMix(look.near, '#000000', 0.45);
      if (theme === 'forest') for (let k = 0; k < 13; k += 1) { const a = -2.9 + k * 0.22 + r() * 0.1, len = 50 + r() * 60; g.strokeStyle = ink; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.moveTo(x, 160); g.quadraticCurveTo(x + Math.cos(a) * len * 0.5, 150 + Math.sin(a) * len * 1.3, x + Math.cos(a) * len * 1.2, 150 + Math.sin(a) * len * 0.8); g.stroke(); }
      else if (theme === 'neon') { g.fillStyle = ink; g.fillRect(x - 40, 116, 80, 40); g.fillRect(x - 3, 60, 6, 60); p2dDisc(g, x, 60, 9, 9, ink); p2dGlow(g, x, 58, 30, look.accent, 0.6); } else for (let k = 0; k < 4; k += 1) p2dShape(g, [[x + k * 24 - 70, 150], [x + k * 24 - 44 + r() * 20, 70 + r() * 60], [x + k * 24 - 10, 150]], theme === 'snow' ? p2dMix(look.near, '#cfe2f7', 0.1 + k * 0.05) : ink);
    });
    for (let i = 0; i < 12; i += 1) wrap(i * 134 + rnd() * 60, 130, (x) => {
      const r = p2dRandom(i + 500), ink = p2dMix(look.near, '#000000', 0.3);
      if (theme === 'forest') { p2dClump(h, r, x, -8 + r() * 14, 46 + r() * 30, ink, p2dMix(look.near, look.leaf[0], 0.18), p2dMix(look.near, look.leaf[1], 0.35)); if (i % 3 === 0) { p2dLine(h, [[x, 20], [x + 8, 70], [x - 2, 112]], 3, ink); for (let k = 0; k < 6; k += 1) p2dDisc(h, x + (k % 2 ? 9 : -4), 36 + k * 14, 8, 4, ink, k % 2 ? 0.6 : -0.6); } } else if (theme !== 'neon') p2dShape(h, [[x - 60, -2], [x + 60, -2], [x + 14, 36 + r() * 30], [x + 6, 30], [x - 4, 60 + r() * 60], [x - 20, 26]], theme === 'snow' ? p2dAlpha('#bfe0ff', 0.55) : ink);
    });
  }
  return { layers, front, over, W, H };
}

// The ground is painted in wide pieces, once, the first time each piece is on screen.
function p2dChunk(world, look, theme, index, wide, scale) {
  const T = P2D_TILE, level = world.level, pad = 24, canvas = p2dCanvas((wide * T + pad * 2) * scale, (level.h * T + pad * 2) * scale), g = canvas.getContext('2d');
  g.scale(scale, scale); g.translate(pad - index * wide * T, pad);
  const solid = (x, y) => y >= level.h ? p2dCell(world, x, level.h - 1) === '#' : p2dCell(world, x, y) === '#';
  const depth = (x, y) => { for (let d = 1; d < 4; d += 1) if (!solid(x, y - d)) return d - 1; return 3; };
  const from = index * wide - 1, to = (index + 1) * wide + 1;
  const each = (fn) => { for (let y = 0; y < level.h; y += 1) for (let x = from; x < to; x += 1) if (x >= 0 && x < level.w) fn(x, y, x * T, y * T, p2dRandom(x * 131 + y * 977 + 5)); };
  // Bodies, with rounded outer corners.
  each((x, y, px, py) => {
    if (!solid(x, y)) return;
    const up = solid(x, y - 1), down = solid(x, y + 1), left = solid(x - 1, y), right = solid(x + 1, y), r = 15;
    const deep = depth(x, y), f = g.createLinearGradient(0, py, 0, py + T);
    f.addColorStop(0, p2dMix(look.soil[0], look.soil[1], deep / 3)); f.addColorStop(1, p2dMix(look.soil[0], look.soil[1], Math.min(3, deep + (solid(x, y - 1) || deep ? 1 : 0.6)) / 3));
    g.fillStyle = f;
    g.beginPath(); g.roundRect(px - (left ? 0.6 : 0), py - (up ? 0.6 : 0), T + (left ? 0.6 : 0) + (right ? 0.6 : 0), T + (up ? 0.6 : 0) + 0.6, [!up && !left ? r : 0, !up && !right ? r : 0, !down && !right ? r : 0, !down && !left ? r : 0]); g.fill();
  });
  g.save(); g.globalCompositeOperation = 'source-atop';
  each((x, y, px, py, rnd) => {
    if (!solid(x, y)) return;
    const deep = depth(x, y), fade = 1 - deep * 0.24;
    if (theme === 'neon') {
      g.strokeStyle = p2dAlpha(look.soil[2], 0.55 * fade); g.lineWidth = 2; p2dRound(g, px + 4, py + 4, T - 8, T - 8, 5); g.stroke();
      p2dLine(g, [[px + 6, py + 6], [px + T - 6, py + 6]], 1.5, p2dAlpha('#ffffff', 0.12 * fade));
      for (const [bx, by] of [[10, 10], [38, 10], [10, 38], [38, 38]]) p2dDisc(g, px + bx, py + by, 2, 2, p2dAlpha('#c9c4ff', 0.3 * fade));
      if (rnd() < 0.2) { const hue = look.leaf[Math.floor(rnd() * 3)]; g.fillStyle = p2dAlpha(hue, 0.8 * fade); g.fillRect(px + 12, py + 22, 24, 4); p2dGlow(g, px + 24, py + 24, 30, hue, 0.35 * fade); }
      return;
    }
    for (let i = 0; i < 5; i += 1) {
      const sx = px + rnd() * T, sy = py + rnd() * T, turn = rnd() * 0.8 - 0.4, big = i === 0 && rnd() < 0.55, rx = big ? 11 + rnd() * 9 : 2 + rnd() * 5, ry = rx * (0.55 + rnd() * 0.2), shown = Math.max(0.12, 1 - deep * 0.36);
      p2dDisc(g, sx, sy + 2, rx, ry, p2dAlpha(look.soil[1], 0.7 * shown), turn);
      p2dDisc(g, sx, sy, rx * 0.9, ry * 0.85, p2dAlpha(p2dMix(look.soil[0], look.soil[2], 0.3 + rnd() * 0.6), 0.85 * shown), turn);
      p2dDisc(g, sx - rx * 0.2, sy - ry * 0.35, rx * 0.45, ry * 0.25, p2dAlpha('#ffffff', 0.14 * shown), turn);
    }
    if (theme === 'cave' && rnd() < 0.09) { const cx = px + 10 + rnd() * 28, cy = py + 14 + rnd() * 22; p2dGlow(g, cx, cy, 30, look.glow, 0.5); p2dShape(g, [[cx, cy - 12], [cx + 5, cy], [cx, cy + 8], [cx - 5, cy]], look.glow); }
    if (theme === 'forest' && rnd() < 0.18) p2dLine(g, [[px + rnd() * T, py], [px + rnd() * T, py + 20 + rnd() * 20], [px + rnd() * T, py + T]], 3, p2dAlpha('#a98259', 0.35));
  });
  // Shade under overhangs and along the sides, light on the left edge.
  each((x, y, px, py) => {
    if (!solid(x, y)) return;
    const edge = (x0, y0, x1, y1, color) => { const f = g.createLinearGradient(x0, y0, x1, y1); f.addColorStop(0, color); f.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = f; g.fillRect(px, py, T, T); };
    if (!solid(x, y + 1)) edge(px, py + T, px, py + T - 22, 'rgba(0,0,0,0.5)');
    if (!solid(x - 1, y)) edge(px, py, px + 14, py, p2dAlpha(look.sun, 0.28));
    if (!solid(x + 1, y)) edge(px + T, py, px + T - 16, py, 'rgba(0,0,0,0.45)');
  });
  g.restore();
  // Caps: grass, moss, snow or lit metal on every open top, spilling over the edges.
  each((x, y, px, py, rnd) => {
    if (!solid(x, y) || solid(x, y - 1) || y === 0 || p2dCell(world, x, y - 1) === '~') return;
    const left = solid(x - 1, y), right = solid(x + 1, y);
    if (theme === 'neon') {
      g.fillStyle = look.cap[1]; p2dRound(g, px - (left ? 1 : 3), py - 1, T + (left ? 1 : 3) + (right ? 1 : 3), 11, 3); g.fill();
      g.fillStyle = look.cap[2]; g.fillRect(px - (left ? 1 : 3), py, T + (left ? 1 : 3) + (right ? 1 : 3), 2.5);
      for (let i = 0; i < 3; i += 1) p2dGlow(g, px + i * 20 + 4, py + 1, 16, look.cap[2], 0.45);
      return;
    }
    const x0 = px - (left ? 1 : 6), x1 = px + T + (right ? 1 : 6);
    g.fillStyle = look.cap[1]; g.beginPath(); g.moveTo(x0, py + 2);
    g.quadraticCurveTo(x0 + 2, py - 5, x0 + 10, py - 4); g.lineTo(x1 - 10, py - 4); g.quadraticCurveTo(x1 - 2, py - 5, x1, py + 2);
    for (let sx = x1; sx > x0; sx -= 11) g.quadraticCurveTo(sx - 4, py + 10 + rnd() * (theme === 'snow' ? 16 : 12), Math.max(x0, sx - 11), py + 7 + rnd() * 4);
    g.closePath(); g.fill();
    g.fillStyle = look.cap[0]; p2dRound(g, x0 + 1, py - 5, x1 - x0 - 2, 9, 5); g.fill();
    for (let i = 0; i < 7; i += 1) {
      const tx = px + rnd() * T;
      if (theme === 'forest') p2dShape(g, [[tx - 3, py - 3], [tx + rnd() * 6 - 3, py - 9 - rnd() * 7], [tx + 3, py - 3]], rnd() < 0.5 ? look.cap[0] : look.cap[2]);
      else p2dDisc(g, tx, py - 3, 3 + rnd() * 6, 2 + rnd() * 2, look.cap[0]);
    }
    p2dLine(g, [[x0 + 8, py - 3.5], [x1 - 8, py - 3.5]], 1.6, p2dAlpha(look.cap[2], 0.9));
  });
  return { canvas, x: index * wide * T - pad, y: -pad, w: wide * T + pad * 2, h: level.h * T + pad * 2 };
}

// The hero: a young courier in a short coat, round goggles and a very long scarf. Original to this file.
const P2D_HERO = { ink: '#1a1024', skin: '#f2b58a', hair: '#4a2338', coat: '#2f7fa8', coatDark: '#1d4f73', coatLight: '#63c0d8', trousers: '#3a2f55', boot: '#8a4a32', scarf: '#ff5a48', scarfDark: '#b92f45', brass: '#f4c45a', lens: '#a8f2ff' };

// Two-bone reach: where the knee or elbow goes between a root and a target.
function p2dJoint(ax, ay, bx, by, a, b, bend) {
  const dx = bx - ax, dy = by - ay, d = Math.max(0.01, Math.min(a + b - 0.01, Math.hypot(dx, dy)));
  const base = Math.atan2(dy, dx), turn = Math.acos(Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d))));
  return [ax + Math.cos(base + turn * bend) * a, ay + Math.sin(base + turn * bend) * a];
}

/** Where the hero's hips, feet, hands and head are, for this moment (feet at 0,0, facing right). */
function p2dPose(hero, time) {
  const speed = Math.min(1, Math.abs(hero.vx) / P2D_FEEL.run), phase = (hero.stride / 96) * Math.PI * 2;
  const pose = { hip: [0, -23], lean: 0.04, feet: [[-7, 0], [8, 0]], hands: [[-13, -24], [13, -25]], head: 0, squashX: 1, squashY: 1 };
  if (hero.dashT > 0) Object.assign(pose, { lean: 0.95, hip: [-2, -24], feet: [[-24, -14], [-16, -6]], hands: [[-18, -30], [-12, -38]], squashX: 1.28, squashY: 0.78 });
  else if (hero.wall && !hero.ground && hero.vy > 0) Object.assign(pose, { lean: -0.16, feet: [[2, -14], [11, -3]], hands: [[-14, -34], [13, -50]] });
  else if (!hero.ground) {
    const up = Math.max(-1, Math.min(1, -hero.vy / 600));
    Object.assign(pose, { lean: 0.14 * speed, hip: [0, -25], feet: [[-9 - 3 * up, -11 + 7 * up], [9, -13 - 4 * up]], hands: [[-17, -32 - 8 * up], [16, -34 - 10 * up]], squashX: 1 - 0.14 * Math.abs(up), squashY: 1 + 0.16 * Math.abs(up) });
  } else if (speed > 0.08) {
    const step = (p) => [Math.sin(p) * 17 * speed, -Math.max(0, Math.cos(p)) * 13 * speed];
    Object.assign(pose, { lean: 0.26 * speed, hip: [1, -22 - Math.abs(Math.cos(phase)) * 3 * speed], feet: [step(phase), step(phase + Math.PI)], hands: [[Math.sin(phase + Math.PI) * 17 * speed - 3, -27 - Math.abs(Math.sin(phase)) * 4], [Math.sin(phase) * 17 * speed + 4, -27 - Math.abs(Math.sin(phase)) * 4]] });
  } else {
    const breath = Math.sin(time * 2.6);
    pose.hip = [0, -23 + breath * 0.8]; pose.head = breath * 0.5;
  }
  if (hero.land > 0) { const k = hero.land / 0.18; pose.squashX *= 1 + 0.28 * k; pose.squashY *= 1 - 0.24 * k; pose.hip = [pose.hip[0], pose.hip[1] + 5 * k]; }
  if (hero.slash > 0) { const k = 1 - hero.slash / P2D_FEEL.slashTime, a = -1.9 + Math.min(1, k * 2.2) * 2.6; pose.hands[1] = [6 + Math.cos(a) * 19, -34 + Math.sin(a) * 19]; pose.lean += 0.12; }
  return pose;
}

function p2dDrawHero(g, hero, time, scarf) {
  const C = P2D_HERO, pose = p2dPose(hero, time), face = hero.face;
  const tube = (points, width, color) => { p2dLine(g, points, width + 3.4, C.ink); p2dLine(g, points, width, color); };
  // The scarf is simulated in the world, so it streams behind every movement.
  for (let pass = 0; pass < 2; pass += 1) {
    for (let i = 0; i < scarf.length - 1; i += 1) {
      const k = 1 - i / scarf.length, a = scarf[i], b = scarf[i + 1];
      p2dLine(g, [[a.x, a.y], [b.x, b.y]], 4 + k * 7 + (pass ? 0 : 3.4), pass ? (i % 4 < 2 ? C.scarf : C.scarfDark) : C.ink);
    }
  }
  g.save(); g.translate(hero.x, hero.y); g.scale(face * pose.squashX, pose.squashY);
  const [hx, hy] = pose.hip, sx = hx + Math.sin(pose.lean) * 17, sy = hy - Math.cos(pose.lean) * 17;
  const leg = (foot, far) => {
    const knee = p2dJoint(hx, hy, foot[0], foot[1] - 4, 12, 12, -1);
    tube([[hx, hy], knee, [foot[0], foot[1] - 4]], 7.5, far ? '#2a2142' : C.trousers);
    g.save(); g.translate(foot[0], foot[1] - 4); g.rotate(Math.max(-0.7, Math.min(0.9, -foot[1] * 0.04 * (foot[0] < 0 ? 1 : -0.4))));
    g.fillStyle = far ? '#5e3024' : C.boot; g.strokeStyle = C.ink; g.lineWidth = 2; p2dRound(g, -5.5, -5, 14, 10, [4, 7, 3, 3]); g.fill(); g.stroke();
    p2dLine(g, [[-3, -3], [3, -3]], 1.6, p2dAlpha('#ffd9a8', 0.7));
    g.restore();
  };
  const arm = (hand, far) => {
    const elbow = p2dJoint(sx, sy + 2, hand[0], hand[1], 10.5, 10.5, 1);
    tube([[sx, sy + 2], elbow, hand], 6.5, far ? C.coatDark : C.coat);
    p2dDisc(g, hand[0], hand[1], 5, 5, C.ink); p2dDisc(g, hand[0], hand[1], 3.6, 3.6, far ? '#c98a68' : C.skin);
  };
  arm(pose.hands[0], true); leg(pose.feet[0], true);
  leg(pose.feet[1], false);
  // Coat with a flaring hem, belt and collar.
  g.save(); g.translate(hx, hy); g.rotate(pose.lean);
  const flap = Math.min(1, Math.abs(hero.vx) / 330) * 6 + Math.sin(time * 14) * (hero.ground ? 0.4 : 1.6);
  const coat = g.createLinearGradient(-12, -22, 12, 4); coat.addColorStop(0, C.coatLight); coat.addColorStop(0.45, C.coat); coat.addColorStop(1, C.coatDark);
  g.fillStyle = coat; g.strokeStyle = C.ink; g.lineWidth = 2.4; g.beginPath();
  g.moveTo(-8, -20); g.quadraticCurveTo(0, -24, 9, -20); g.quadraticCurveTo(13, -8, 12, 6); g.quadraticCurveTo(2, 3, -4, 7); g.quadraticCurveTo(-9 - flap, 8, -14 - flap, 3); g.quadraticCurveTo(-9, -6, -8, -20); g.closePath(); g.fill(); g.stroke();
  p2dLine(g, [[-9.5, -4], [11, -4]], 4, '#3b2436'); g.fillStyle = C.brass; g.fillRect(2, -6.5, 5, 5);
  p2dLine(g, [[4, -19], [5, -8]], 1.4, p2dAlpha('#ffffff', 0.5));
  p2dLine(g, [[-7, -19], [6, -3]], 2.6, '#6b3a2c');
  g.restore();
  arm(pose.hands[1], false);
  // Scarf wrap, then the big head.
  const nx = sx + Math.sin(pose.lean) * 3, ny = sy - 3;
  p2dDisc(g, nx + 1, ny, 11, 6.5, C.ink); p2dDisc(g, nx + 1, ny, 9.4, 5, C.scarf); p2dLine(g, [[nx - 5, ny + 1], [nx + 8, ny - 1]], 1.6, C.scarfDark);
  g.save(); g.translate(nx + 1 + Math.sin(pose.lean) * 7, ny - 13 + pose.head); g.rotate(pose.lean * 0.35);
  p2dDisc(g, -1, 0, 14.6, 14, C.ink); p2dDisc(g, -1, 0, 13, 12.4, C.hair);
  p2dDisc(g, 3.5, 2.5, 10, 9.6, C.skin);
  p2dShape(g, [[-13, -3], [-20, 3], [-12, 4], [-17, 11], [-7, 8], [-4, -2]], C.hair);
  p2dShape(g, [[-10, -8], [-3, -17], [1, -12], [8, -15], [8, -9], [15, -5], [6, -6], [3, -1], [-1, -6], [-6, 4], [-10, 0]], C.hair);
  p2dLine(g, [[-7, -9], [2, -11.5], [9, -8]], 1.8, p2dAlpha('#ff9fc4', 0.45));
  p2dLine(g, [[-12, -4], [2, -6.5], [14, -3.5]], 3.4, '#43283a');
  for (const [gx, gr] of [[3.5, 4.6], [11.5, 3.6]]) { p2dDisc(g, gx, -5.6, gr + 1.5, gr + 1.5, C.ink); p2dDisc(g, gx, -5.6, gr + 0.4, gr + 0.4, C.brass); p2dDisc(g, gx, -5.6, gr - 1.2, gr - 1.2, C.lens); p2dDisc(g, gx - 1, -6.8, 1.1, 1.1, '#ffffff'); }
  const blink = (time % 3.4) < 0.12 || hero.hurt > 0.9;
  for (const [ex, er] of [[4.5, 2.1], [11, 1.7]]) if (blink) p2dLine(g, [[ex - er, 3], [ex + er, 3]], 1.6, C.ink); else { p2dDisc(g, ex, 2.6, er, er * 1.4, C.ink); p2dDisc(g, ex - 0.5, 1.6, 0.8, 0.8, '#ffffff'); }
  p2dDisc(g, 2, 6.5, 2.6, 1.5, p2dAlpha('#ff5f6d', 0.4));
  p2dLine(g, hero.hurt > 0.9 ? [[7, 8.5], [10, 7.6]] : [[7, 7.4], [8.6, 8.4], [10.5, 7]], 1.3, C.ink);
  g.restore();
  // Rim light along the back.
  p2dLine(g, [[sx - 9, sy + 1], [hx - 11 - flap * 0.4, hy - 2]], 1.6, 'rgba(255,240,200,0.55)');
  g.restore();
  if (hero.slash > 0.06) {
    const k = 1 - hero.slash / P2D_FEEL.slashTime, sweep = -1.9 + Math.min(1, k * 2.2) * 3;
    g.save(); g.translate(hero.x + face * 8, hero.y - 32); g.scale(face, 1); g.globalCompositeOperation = 'lighter';
    for (const [r, w, color] of [[44, 12, 'rgba(110,220,255,0.35)'], [47, 6, 'rgba(190,245,255,0.6)'], [49, 2.4, 'rgba(255,255,255,0.95)']]) { g.strokeStyle = color; g.lineWidth = w * (1 - k * 0.6); g.lineCap = 'round'; g.beginPath(); g.arc(0, 0, r, Math.max(-1.9, sweep - 2), sweep); g.stroke(); }
    g.restore();
  }
}

// Creatures face right in their own space; feet at 0,0.
function p2dDrawEnemy(g, e, theme, time) {
  const skins = { forest: ['#7a3f6b', '#c4628c', '#ffcf4a'], cave: ['#2d5f8a', '#54a7c8', '#8ff6ff'], neon: ['#4a3b6e', '#8b74c4', '#ff4fc3'], snow: ['#5d7fb3', '#a9c8ee', '#8fe6ff'] }, [dark, body, eye] = skins[theme] || skins.forest, ink = '#160c1e';
  const eyes = (x, y, r, gap) => { for (const k of [0, 1]) { p2dGlow(g, x + k * gap, y, r * 4, eye, 0.5); p2dDisc(g, x + k * gap, y, r, r * 1.2, '#fffdf0'); p2dDisc(g, x + k * gap + 1, y + 0.4, r * 0.5, r * 0.8, ink); p2dLine(g, [[x + k * gap - r, y - r * (k ? 0.9 : 2)], [x + k * gap + r, y - r * (k ? 2 : 0.9)]], 2, ink); } };
  const shade = (x, y, r) => { const f = g.createRadialGradient(x - r * 0.4, y - r * 0.5, 1, x, y, r * 1.3); f.addColorStop(0, p2dMix(body, '#ffffff', 0.35)); f.addColorStop(0.4, body); f.addColorStop(1, p2dMix(dark, ink, 0.35)); return f; };
  g.save(); g.translate(e.x, e.y);
  if (e.dead) { g.globalAlpha = Math.max(0, 1 - e.dead / 0.6); g.scale(1 + e.dead * 1.5, Math.max(0.15, 1 - e.dead * 3)); }
  if (e.kind === 'beetle') {
    g.scale(e.face, 1);
    for (let i = 0; i < 6; i += 1) { const x = -13 + (i % 3) * 12 + (i > 2 ? 5 : 0), step = Math.sin(e.t * 14 + i * 2.1); p2dLine(g, [[x, -12], [x + step * 4 - 3, -9], [x + step * 6, -Math.max(0, step) * 4]], 3.6, ink); }
    p2dDisc(g, 15, -14, 11, 10, ink); p2dDisc(g, 15, -14, 9, 8, dark);
    g.fillStyle = shade(-3, -22, 22); g.strokeStyle = ink; g.lineWidth = 2.5; g.beginPath(); g.moveTo(-23, -10); g.bezierCurveTo(-24, -40, 14, -42, 15, -14); g.quadraticCurveTo(-4, -6, -23, -10); g.closePath(); g.fill(); g.stroke();
    p2dLine(g, [[-6, -33], [-3, -11]], 1.6, p2dAlpha(ink, 0.6));
    for (const [x, y, r] of [[-13, -20, 3.5], [2, -25, 2.8], [6, -16, 2]]) p2dDisc(g, x, y, r, r * 0.8, p2dAlpha(eye, 0.75));
    g.strokeStyle = p2dAlpha('#ffffff', 0.5); g.lineWidth = 2; g.beginPath(); g.arc(-4, -18, 15, 3.6, 4.8); g.stroke();
    p2dLine(g, [[20, -21], [24, -31], [30, -32]], 2.6, ink);
    eyes(14, -16, 2.7, 7);
  } else if (e.kind === 'hopper') {
    const air = !e.ground, squat = e.ground ? Math.max(0, e.t - 0.95) * 0.8 : 0, sx = air ? 0.86 : 1 + squat, sy = air ? 1.2 : 1 - squat + Math.sin(e.t * 4) * 0.03;
    g.scale(e.face * sx, sy);
    for (const k of [-1, 1]) p2dLine(g, [[k * 10, -10], [k * 21, air ? -2 : -9], [k * (air ? 16 : 22), air ? 8 : -1]], 6, ink);
    p2dDisc(g, 0, -18, 21, 19, ink); p2dDisc(g, 0, -18, 19, 17, shade(0, -18, 19));
    p2dDisc(g, 3, -10, 12, 8, p2dAlpha('#fff1d8', 0.35));
    for (const [x, y] of [[-12, -24], [-7, -31], [-15, -15]]) p2dDisc(g, x, y, 2.6, 2.4, p2dAlpha(dark, 0.8));
    p2dLine(g, [[-6, -34], [-10, -44 + Math.sin(e.t * 6) * 2]], 2.4, ink); p2dGlow(g, -10, -45, 10, eye, 0.9); p2dDisc(g, -10, -45, 3.4, 3.4, eye);
    eyes(3, -24, 3.6, 10);
    p2dLine(g, [[0, -13], [7, -10], [15, -14]], 2, ink); p2dShape(g, [[5, -10.5], [7, -6], [9, -10.6]], '#ffffff');
  } else if (e.kind === 'bat') {
    g.scale(e.face, 1);
    const flap = Math.sin(e.t * 13);
    for (const k of [-1, 1]) {
      const tip = [k * 37, -18 - flap * 20], mid = [k * 22, -30 - flap * 12];
      g.fillStyle = p2dMix(dark, ink, 0.25); g.strokeStyle = ink; g.lineWidth = 2; g.beginPath(); g.moveTo(k * 7, -20); g.quadraticCurveTo(mid[0], mid[1] - 6, tip[0], tip[1]); g.quadraticCurveTo(k * 26, tip[1] + 8, k * 27, -9 - flap * 7); g.quadraticCurveTo(k * 19, -14, k * 16, -4 - flap * 4); g.quadraticCurveTo(k * 11, -12, k * 5, -8); g.closePath(); g.fill(); g.stroke();
      p2dLine(g, [[k * 7, -19], mid, tip], 2, body);
    }
    p2dShape(g, [[-10, -22], [-12, -38], [-2, -28]], dark); p2dShape(g, [[10, -22], [12, -38], [2, -28]], dark);
    p2dDisc(g, 0, -17, 13, 14, ink); p2dDisc(g, 0, -17, 11.4, 12.4, shade(0, -17, 12));
    eyes(-2, -20, 2.8, 8);
    for (const x of [1, 7]) p2dShape(g, [[x - 2, -11], [x, -6], [x + 2, -11]], '#ffffff');
  } else if (e.kind === 'spitter') {
    const wind = Math.max(0, e.t - 1.8) / 0.6, sway = Math.sin(time * 2 + e.x) * 3;
    g.scale(e.face, 1);
    for (const [x, a] of [[-16, -0.35], [16, 0.35], [-8, -0.1]]) p2dDisc(g, x, -5, 15, 6, theme === 'neon' ? '#3b3560' : '#2f6a48', a);
    p2dLine(g, [[0, -2], [-7 + sway, -18], [sway, -30]], 10, ink); p2dLine(g, [[0, -2], [-7 + sway, -18], [sway, -30]], 6.5, '#3f8a55');
    g.translate(sway + 2, -36); g.scale(1 + wind * 0.25, 1 + wind * 0.2);
    p2dDisc(g, 0, 0, 18, 16, ink); p2dDisc(g, 0, 0, 16, 14, shade(0, 0, 16));
    p2dShape(g, [[4, -3], [22, -9 - wind * 5], [17, 1], [22, 11 + wind * 4], [4, 7]], ink);
    p2dGlow(g, 12, 2, 10 + wind * 26, eye, 0.5 + wind * 0.5);
    for (let i = 0; i < 3; i += 1) { p2dShape(g, [[8 + i * 4, -5 - i], [10 + i * 4, 0], [12 + i * 4, -6 - i]], '#fff6e6'); p2dShape(g, [[8 + i * 4, 8 + i], [10 + i * 4, 3], [12 + i * 4, 9 + i]], '#fff6e6'); }
    for (const [x, y] of [[-9, -8], [-12, 2], [-4, 8]]) p2dDisc(g, x, y, 2.6, 2.6, p2dAlpha('#fff1c0', 0.7));
    eyes(-5, -7, 2.8, 9);
  } else {
    const roll = (e.x / 17) % 7;
    g.translate(0, -18);
    p2dGlow(g, 0, 0, 34, eye, 0.3);
    for (let i = 0; i < 11; i += 1) { const a = roll + (i / 11) * Math.PI * 2; p2dShape(g, [[Math.cos(a - 0.24) * 12, Math.sin(a - 0.24) * 12], [Math.cos(a) * 24, Math.sin(a) * 24], [Math.cos(a + 0.24) * 12, Math.sin(a + 0.24) * 12]], ink); p2dLine(g, [[Math.cos(a) * 16, Math.sin(a) * 16], [Math.cos(a) * 22, Math.sin(a) * 22]], 1.4, p2dAlpha(eye, 0.8)); }
    p2dDisc(g, 0, 0, 15, 15, ink); p2dDisc(g, 0, 0, 13, 13, shade(0, 0, 13));
    eyes(e.face > 0 ? -1 : -7, -1, 2.8, 8);
  }
  if (e.flash > 0 && !e.dead) { g.globalCompositeOperation = 'lighter'; p2dGlow(g, 0, e.kind === 'urchin' ? 0 : -e.h / 2, 30, '#ffffff', e.flash * 2.6); }
  g.restore();
}

function p2dDrawBoss(g, b, theme, time) {
  const looks = { forest: ['#6a4632', '#9a6b42', '#3c2a24', '#7fbb3f', '#ffd23f'], cave: ['#453a6e', '#7565ad', '#241d40', '#56eaff', '#ff6fd8'], neon: ['#4b5070', '#8d94bd', '#22243a', '#ff3fb4', '#3ff6ff'], snow: ['#8ea4cc', '#e8f1ff', '#4a5c88', '#8fe6ff', '#ff7a5a'] }, [hide, lit, dark, trim, eye] = looks[theme] || looks.forest, ink = '#140b1a';
  const breath = Math.sin(time * 2.4) * 2, rest = b.mode === 'sleep', wind = b.mode.startsWith('wind'), tired = b.mode === 'tired';
  const shake = wind ? Math.sin(time * 60) * 2.5 : 0, air = !b.ground;
  g.save(); g.translate(b.x + shake, b.y); g.scale(b.face * 1.22, 1.22);
  if (b.dead) { g.globalAlpha = Math.max(0, 1 - b.dead / 2); g.rotate(Math.sin(b.dead * 30) * 0.06); g.translate(0, b.dead * 26); }
  if (b.mode === 'windLeap') g.scale(1.12, 0.85);
  if (air) g.scale(0.94, 1.08);
  if (b.mode === 'charge') g.rotate(0.16);
  const fill = (x, y, r, a, c) => { const f = g.createRadialGradient(x - r * 0.35, y - r * 0.5, 2, x, y, r * 1.2); f.addColorStop(0, a); f.addColorStop(0.55, c); f.addColorStop(1, ink); return f; };
  const stride = Math.abs(b.vx) > 20 && !air ? Math.sin(time * (b.mode === 'charge' ? 22 : 9)) : 0;
  const limb = (points, width, color) => { p2dLine(g, points, width + 5, ink); p2dLine(g, points, width, color); };
  for (const [x, k] of [[-30, -1], [24, 1]]) { const fx = x + stride * 14 * k; limb([[x, -38], [x - 8, -20], [fx, -8]], 22, dark); p2dDisc(g, fx + 5, -7, 19, 9, ink); p2dDisc(g, fx + 5, -8, 16, 7, hide); for (let i = 0; i < 3; i += 1) p2dShape(g, [[fx + 12 + i * 4, -6], [fx + 22 + i * 3, -1], [fx + 12 + i * 4, -1]], '#f2e8d8'); }
  const raise = wind ? -34 : air ? -20 : 0;
  limb([[-30, -68], [-52, -46 + raise * 0.5 - stride * 6], [-44, -20 + raise - stride * 10]], 18, dark);
  // Back plates or crystals behind the body.
  for (let i = 0; i < 6; i += 1) {
    const a = -3.05 + i * 0.36, x = -6 + Math.cos(a) * 46, y = -64 + Math.sin(a) * 40 + breath, x1 = -6 + Math.cos(a) * (76 + (i % 2) * 12), y1 = -64 + Math.sin(a) * (66 + (i % 2) * 10) + breath;
    if (theme === 'cave' || theme === 'neon') p2dGlow(g, x1, y1, 24, trim, 0.55);
    p2dShape(g, [[x - 12, y + 6], [x1, y1], [x + 12, y - 4]], ink);
    p2dShape(g, [[x - 8, y + 3], [x1, y1 + 3], [x + 8, y - 3]], theme === 'neon' ? dark : theme === 'forest' ? '#d9c39a' : trim);
    p2dLine(g, [[x - 4, y], [x1, y1 + 2]], 2, p2dAlpha('#ffffff', 0.55));
  }
  g.fillStyle = fill(-6, -62 + breath, 58, lit, hide); g.strokeStyle = ink; g.lineWidth = 3.5; g.beginPath();
  g.moveTo(-50, -44); g.bezierCurveTo(-66, -108 + breath, 26, -128 + breath, 46, -76 + breath); g.bezierCurveTo(56, -40, 24, -26, -8, -28); g.bezierCurveTo(-30, -28, -46, -32, -50, -44); g.closePath(); g.fill(); g.stroke();
  g.save(); g.clip();
  for (let i = 0; i < 26; i += 1) { const r = p2dRandom(i + 9), x = r() * 100 - 58, y = -30 - r() * 85 + breath; p2dDisc(g, x, y + 1.5, 9, 6, p2dAlpha(ink, 0.3), r()); p2dDisc(g, x, y, 7, 4.5, p2dAlpha(r() < 0.5 ? lit : hide, 0.75), r()); }
  p2dDisc(g, 14, -36, 34, 18, p2dAlpha('#f4dfc0', 0.22));
  g.restore();
  if (theme === 'forest') for (let i = 0; i < 9; i += 1) p2dClump(g, p2dRandom(i + 2), -44 + i * 9, -88 + breath - Math.sin((i / 8) * 3.14) * 18, 11, '#2e5a2c', '#4f8a34', trim);
  else if (theme === 'snow') for (let i = 0; i < 12; i += 1) p2dShape(g, [[-52 + i * 8.5, -80 - Math.sin((i / 11) * 3.14) * 26 + breath], [-58 + i * 8.5, -52 - (i % 3) * 8 + breath], [-42 + i * 8.5, -82 - Math.sin((i / 11) * 3.14) * 26 + breath]], p2dAlpha('#ffffff', 0.85));
  else for (let i = 0; i < 3; i += 1) { const x = -36 + i * 20; p2dGlow(g, x, -66 + breath, 18, trim, 0.7); p2dLine(g, [[x, -80 + breath], [x + 6, -66 + breath], [x - 2, -52 + breath]], 3.5, trim); }
  const back = wind || air ? 34 : 0;
  limb([[18, -58], [38 - back, -36 + raise * 0.5 + stride * 6], [44 - back + (air ? 8 : 0), -15 + raise + stride * 10]], 20, hide);
  const fy = -16 + raise + stride * 10, fx = 44 - back + (air ? 8 : 0);
  p2dDisc(g, fx + 3, fy, 17, 15, ink); p2dDisc(g, fx + 3, fy, 14, 12, fill(fx, fy, 14, lit, dark));
  for (let i = 0; i < 3; i += 1) p2dShape(g, [[fx + 12, fy - 8 + i * 7], [fx + 26, fy - 4 + i * 8], [fx + 11, fy - 2 + i * 7]], '#f2e8d8');
  // Head: low and forward, with horns and a jaw.
  g.save(); g.translate(44, -74 + breath + (tired ? 16 : 0) + (b.mode === 'roar' ? -10 : 0)); if (tired) g.rotate(0.22);
  if (b.mode === 'roar') g.rotate(-0.2);
  for (const [x, k] of [[-10, 0.75], [10, 1]]) { g.strokeStyle = ink; g.lineCap = 'round'; for (const [w, c] of [[14 * k, ink], [9 * k, theme === 'neon' ? '#c9cff0' : '#eadfc6']]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x, -16); g.quadraticCurveTo(x - 14, -44 * k, x + 12, -48 * k); g.stroke(); } }
  p2dDisc(g, 4, 0, 30, 25, ink); p2dDisc(g, 4, 0, 27, 22, fill(4, 0, 26, lit, hide));
  const gape = b.mode === 'roar' || b.mode === 'windSpit' ? 16 : wind ? 7 : 3 + Math.max(0, breath);
  p2dShape(g, [[6, 8], [36, 4], [32, 12 + gape], [8, 16 + gape * 0.6]], ink);
  if (gape > 6) p2dGlow(g, 24, 12 + gape / 2, gape * 1.8, eye, 0.85);
  for (let i = 0; i < 4; i += 1) { p2dShape(g, [[10 + i * 6, 7 - i * 0.6], [13 + i * 6, 14 - i], [16 + i * 6, 6 - i * 0.6]], '#fff4e2'); p2dShape(g, [[11 + i * 6, 15 + gape * 0.6 - i], [14 + i * 6, 7 + gape * 0.6], [17 + i * 6, 14 + gape * 0.6 - i]], '#fff4e2'); }
  p2dShape(g, [[-10, -16], [30, -9], [28, -1], [-8, -5]], dark);
  for (const [x, r] of [[6, 4.6], [20, 3.8]]) {
    if (rest) p2dLine(g, [[x - r, -3], [x + r, -2]], 2.5, ink);
    else { p2dGlow(g, x, -3, 22, eye, 0.9); p2dDisc(g, x, -3, r, tired ? r * 0.35 : r * 0.7, '#fff8d8'); p2dDisc(g, x + 1.5, -3, r * 0.4, r * 0.55, eye); }
  }
  g.restore();
  g.strokeStyle = p2dAlpha('#ffffff', 0.45); g.lineWidth = 3; g.beginPath(); g.arc(-4, -62 + breath, 44, 3.5, 4.6); g.stroke();
  if (b.flash > 0) { g.globalCompositeOperation = 'lighter'; p2dGlow(g, 0, -60, 90, '#ffffff', Math.min(1, b.flash * 2.4)); }
  if (tired && !b.dead) for (let i = 0; i < 3; i += 1) { const a = time * 4 + i * 2.1, x = 46 + Math.cos(a) * 24, y = -122 + Math.sin(a) * 7; p2dShape(g, [[x, y - 6], [x + 2, y - 2], [x + 6, y], [x + 2, y + 2], [x, y + 6], [x - 2, y + 2], [x - 6, y], [x - 2, y - 2]], '#ffe680'); }
  g.restore();
}

/* ------------------------------------------------------------------ sound ---------------------------------------- */

function p2dSound(look, on) {
  let ctx = null, out = null, music = null, hiss = null, next = 0, beat = 0, streak = 0, last = 0, muted = !on, theme = look;
  const wake = () => {
    if (muted) return;
    if (!ctx) {
      const Make = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Make) return;
      ctx = new Make(); out = ctx.createDynamicsCompressor(); out.connect(ctx.destination); music = ctx.createGain(); music.gain.value = 0.5; music.connect(out);
      hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = hiss.getChannelData(0), rnd = p2dRandom(8);
      for (let i = 0; i < data.length; i += 1) data[i] = rnd() * 2 - 1;
      next = ctx.currentTime + 0.1;
    }
    if (ctx.state === 'suspended') ctx.resume();
  };
  const tone = (from, to, loud, long, type = 'sine', when = 0, into = out) => {
    const at = ctx.currentTime + when, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + long);
    g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(loud, at + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, at + long);
    o.connect(g); g.connect(into); o.start(at); o.stop(at + long + 0.05);
  };
  const noise = (kind, from, to, loud, long) => {
    const at = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = hiss; f.type = kind; f.frequency.setValueAtTime(from, at); f.frequency.exponentialRampToValueAtTime(to, at + long);
    g.gain.setValueAtTime(loud, at); g.gain.exponentialRampToValueAtTime(0.001, at + long); s.connect(f); f.connect(g); g.connect(out); s.start(at, 0, long + 0.05);
  };
  const note = (step, octave = 1) => theme.root * octave * 2 ** ((theme.notes[((step % 5) + 5) % 5] + 12 * Math.floor(step / 5)) / 12);
  const sounds = {
    jump: () => { tone(300, 620, 0.12, 0.14, 'square'); noise('lowpass', 900, 300, 0.12, 0.1); },
    double: () => { tone(500, 1100, 0.1, 0.18, 'triangle'); tone(750, 1500, 0.07, 0.2, 'sine', 0.04); },
    walljump: () => { tone(260, 700, 0.12, 0.13, 'square'); noise('bandpass', 2000, 600, 0.18, 0.12); },
    land: () => noise('lowpass', 600, 120, 0.3, 0.13),
    dash: () => noise('bandpass', 3200, 500, 0.45, 0.24),
    slash: () => noise('highpass', 5000, 1600, 0.28, 0.13),
    hit: () => { tone(220, 70, 0.25, 0.14, 'square'); noise('bandpass', 1400, 400, 0.3, 0.1); },
    kill: () => { tone(520, 90, 0.2, 0.22, 'sawtooth'); noise('lowpass', 3000, 200, 0.35, 0.22); },
    crate: () => { noise('bandpass', 1100, 250, 0.5, 0.22); tone(180, 60, 0.2, 0.12, 'square'); },
    coin: () => { const now = ctx.currentTime; streak = now - last < 0.7 ? Math.min(12, streak + 1) : 0; last = now; tone(note(streak, 4), note(streak, 4), 0.11, 0.1, 'triangle'); tone(note(streak + 3, 4), note(streak + 3, 4), 0.1, 0.24, 'sine', 0.06); },
    power: () => [0, 2, 4, 5, 7].forEach((s, i) => tone(note(s, 3), note(s, 3), 0.13, 0.3, 'triangle', i * 0.07)),
    checkpoint: () => [0, 4, 7].forEach((s, i) => tone(note(s, 2), note(s, 2), 0.14, 0.7, 'sine', i * 0.09)),
    spring: () => tone(180, 1200, 0.18, 0.3, 'triangle'),
    spit: () => { tone(600, 180, 0.12, 0.18, 'sawtooth'); noise('bandpass', 900, 300, 0.2, 0.12); },
    hurt: () => { tone(400, 90, 0.25, 0.3, 'sawtooth'); noise('lowpass', 1500, 200, 0.3, 0.2); },
    shield: () => tone(900, 300, 0.2, 0.3, 'triangle'),
    roar: () => { tone(110, 48, 0.35, 0.9, 'sawtooth'); tone(83, 41, 0.3, 0.9, 'square'); noise('lowpass', 800, 120, 0.4, 0.8); },
    slam: () => { tone(120, 30, 0.45, 0.4); noise('lowpass', 900, 80, 0.55, 0.4); },
    bosshit: () => { tone(180, 55, 0.35, 0.25, 'square'); noise('bandpass', 1000, 200, 0.4, 0.18); },
    bossdown: () => { sounds.roar(); [0, 1, 2].forEach((i) => tone(200 - i * 40, 30, 0.3, 0.6, 'sawtooth', 0.2 + i * 0.25)); },
    win: () => [0, 2, 4, 5, 4, 5, 7, 10].forEach((s, i) => tone(note(s, 2), note(s, 2), 0.15, 0.5, 'triangle', i * 0.13)),
    lose: () => [5, 3, 1, -2].forEach((s, i) => tone(note(s, 1), note(s, 1) * 0.97, 0.18, 0.55, 'triangle', i * 0.22)),
  };
  return {
    wake,
    theme(t) { theme = t; },
    play(name) { if (ctx && !muted && ctx.state === 'running') sounds[name]?.(); },
    // A quiet tune made as it goes: a bass note, soft chords and a wandering melody in the theme's scale.
    tick(fighting) {
      if (!ctx || muted || ctx.state !== 'running') return;
      const long = fighting ? 0.17 : 0.27;
      if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
      while (next < ctx.currentTime + 0.2) {
        const when = next - ctx.currentTime, bar = Math.floor(beat / 8) % 4, chord = [0, 3, 1, 4][bar], at = beat % 8, r = p2dRandom(beat % 64 + 3)();
        if (at === 0) { tone(note(chord, 0.5), note(chord, 0.5), 0.1, long * 7.5, 'triangle', when, music); [0, 2, 4].forEach((s) => tone(note(chord + s, 1), note(chord + s, 1), 0.028, long * 7.8, 'sine', when, music)); }
        if (at % 2 === 0 || r < 0.3) tone(note(chord + [0, 2, 4, 2, 5, 4, 2, 1][at], 2), note(chord + [0, 2, 4, 2, 5, 4, 2, 1][at], 2), 0.04, long * 1.6, 'sine', when, music);
        if (fighting) tone(note(chord, 0.5), note(chord, 0.25), 0.09, long * 0.8, 'square', when, music);
        next += long; beat += 1;
      }
    },
    mute(value) { muted = value; if (ctx) { if (value) ctx.suspend(); else ctx.resume(); } else if (!value) wake(); },
    get muted() { return muted; },
    close() { ctx?.close?.(); ctx = null; muted = true; },
  };
}

/* ------------------------------------------------------------------ the game ------------------------------------- */

const P2D_KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowDown: 'down', KeyS: 'down', ArrowUp: 'jump', KeyW: 'jump', Space: 'jump', KeyZ: 'jump', ShiftLeft: 'dash', ShiftRight: 'dash', KeyK: 'dash', KeyC: 'dash', KeyX: 'slash', KeyJ: 'slash' };

function sideScroller(options = {}) {
  const opts = options || {}, quality = opts.quality === 0 ? 0 : 1, seed = opts.seed ?? 1;
  const own = !opts.canvas, parent = opts.parent || document.body, canvas = opts.canvas || document.createElement('canvas');
  if (own) {
    canvas.style.cssText = 'display:block;width:100%;height:100%;';
    if (parent === document.body) { canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block;'; document.body.style.margin = '0'; }
    parent.appendChild(canvas);
  }
  canvas.style.touchAction = 'none'; canvas.style.userSelect = 'none';
  const g = canvas.getContext('2d', { alpha: false }), light = p2dCanvas(4, 4), lg = light.getContext('2d');
  let world, look, theme, back, sky, shade, chunks = new Map(), source;
  let view = { w: 960, h: 540, scale: 1 }, cam = { x: 0, y: 0 }, shake = 0, clock = 0, stop = 0, endT = 0, banner = 3, toast = null, flash = 0, fade = 1, cover = true;
  let parts = [], ghosts = [], scarf = [], weather = [], dead = false, raf = 0, last = 0, rest = 0, paused = false, frameCost = 0;
  const keys = {}, scripted = {}, pointers = new Map();
  let padHeld = {}, touching = opts.touch ?? (globalThis.matchMedia?.('(pointer: coarse)').matches || false), tapped = false;
  const sound = p2dSound(P2D_THEMES.forest, opts.sound !== false);
  const rnd = p2dRandom(seed + 71);

  function size() {
    const box = canvas.getBoundingClientRect(), cw = box.width || canvas.width || 960, ch = box.height || canvas.height || 540;
    const dpr = Math.min(globalThis.devicePixelRatio || 1, quality ? 1.5 : 1);
    const pw = Math.round(cw * dpr), ph = Math.round(ch * dpr);
    const scale = Math.max(Math.min(ph / 500, pw / 760), ph / 860);
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    if (view.scale !== scale) chunks = new Map();
    view = { w: pw / scale, h: ph / scale, scale, cw, ch };
    light.width = Math.ceil(view.w / 4); light.height = Math.ceil(view.h / 4);
    sky = null;
  }

  function load(data) {
    source = data || p2dLevel(seed, opts.theme);
    const named = opts.theme && P2D_THEMES[opts.theme] ? opts.theme : null;
    world = p2dWorld(named && data && !data.theme ? { ...(Array.isArray(data) || typeof data === 'string' ? { rows: p2dRows(data) } : data), theme: named } : source, opts);
    if (named && !source.theme) world.level.theme = named;
    theme = world.level.theme; look = P2D_THEMES[theme]; sound.theme(look);
    back = p2dBackdrops(theme, look, seed); chunks = new Map(); sky = null;
    reset();
  }

  function reset() {
    const hero = world.hero;
    parts = []; ghosts = []; endT = 0; banner = 3.2; toast = null; fade = 1; stop = 0;
    scarf = Array.from({ length: 11 }, (_, i) => ({ x: hero.x - i * 5, y: hero.y - 36, px: hero.x - i * 5, py: hero.y - 36 }));
    weather = Array.from({ length: (quality ? 1 : 0.5) * (look.weather === 'rain' ? 140 : look.weather === 'snow' ? 150 : look.weather === 'leaf' ? 46 : 60) }, () => ({ x: rnd() * 1400, y: rnd() * 700, z: 0.35 + rnd() * 0.9, p: rnd() * 7 }));
    aim(true);
  }

  function aim(snap, dt = 0) {
    const hero = world.hero, level = world.level, T = P2D_TILE, b = world.boss;
    let tx = hero.x - view.w / 2 + hero.face * 70 + hero.vx * 0.12, ty = hero.y - view.h * 0.72;
    // In the boss fight the camera holds both in the picture.
    if (b && !b.dead && b.mode !== 'sleep') tx = (hero.x * 1.2 + b.x * 0.8) / 2 - view.w / 2;
    const clampX = (v) => Math.max(0, Math.min(level.w * T - view.w, v)), clampY = (v) => level.h * T < view.h ? level.h * T - view.h : Math.max(-T * 2, Math.min(level.h * T - view.h, v));
    // Keep a good band of the ground in the picture while the hero is above it.
    for (let y = Math.floor(hero.y / T); y < Math.min(level.h, Math.floor(hero.y / T) + 6); y += 1) if ('#~^'.includes(p2dCell(world, Math.floor(hero.x / T), y)) && y * T >= hero.y) { ty = Math.max(ty, Math.min(hero.y - view.h * 0.34, y * T - view.h + 120)); break; }
    tx = clampX(tx); ty = clampY(ty);
    if (snap) { cam = { x: tx, y: ty }; return; }
    cam.x += (tx - cam.x) * (1 - Math.exp(-dt * 6)); cam.y += (ty - cam.y) * (1 - Math.exp(-dt * (hero.ground ? 5 : 3)));
    cam.y = Math.max(hero.y - view.h * 0.86, Math.min(hero.y - view.h * 0.25, cam.y)); cam.y = clampY(cam.y);
  }

  const spark = (x, y, n, o = {}) => {
    for (let i = 0; i < n * (quality ? 1 : 0.5); i += 1) {
      const a = (o.from ?? 0) + rnd() * (o.spread ?? 6.28), s = (o.speed ?? 200) * (0.3 + rnd() * 0.9);
      parts.push({ x: x + (rnd() - 0.5) * (o.wide ?? 8), y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: (o.life ?? 0.5) * (0.6 + rnd() * 0.7), age: 0, r: (o.r ?? 4) * (0.5 + rnd()), color: o.color ?? '#ffffff', g: o.g ?? 500, kind: o.kind || 'glow' });
    }
    if (parts.length > 700) parts.splice(0, parts.length - 700);
  };
  const ring = (x, y, color, r = 46) => parts.push({ x, y, vx: 0, vy: 0, life: 0.35, age: 0, r, color, g: 0, kind: 'ring' });

  function react(event) {
    const { type, x, y } = event, dust = theme === 'snow' ? '#ffffff' : theme === 'neon' ? '#8ff6ff' : theme === 'cave' ? '#b9aef0' : '#e6d4a8';
    sound.play(type);
    if (type === 'jump' || type === 'land') spark(x, y - 2, type === 'land' && event.hard ? 18 : 8, { from: 3.3, spread: 2.8, speed: 110, color: dust, kind: 'dust', r: 6, g: -30, wide: 24 });
    if (type === 'land' && event.hard) shake = Math.max(shake, 4);
    if (type === 'double') { ring(x, y - 6, look.glow, 40); spark(x, y, 14, { from: 0.4, spread: 2.3, color: look.glow }); }
    if (type === 'walljump') spark(x, y, 10, { color: dust, kind: 'dust', r: 5, speed: 130, g: 50 });
    if (type === 'dash') { ring(x, y, '#bff4ff', 34); spark(x, y, 14, { speed: 260, color: '#9fe8ff', g: 0 }); shake = Math.max(shake, 3); }
    if (type === 'coin') { ring(x, y, '#ffe27a', 30); spark(x, y, 9, { color: '#ffd24a', speed: 190, r: 3.5 }); }
    if (type === 'hit' || type === 'bosshit') { spark(x, y, 18, { color: '#fff3c0', speed: 340, r: 4 }); ring(x, y, '#ffffff', 40); stop = 0.06; shake = Math.max(shake, 5); }
    if (type === 'kill') { spark(x, y, 26, { color: look.accent, speed: 320, r: 5 }); spark(x, y, 12, { color: '#3a2444', kind: 'dust', speed: 130, r: 10, g: -40 }); ring(x, y, '#ffffff', 56); stop = 0.07; shake = Math.max(shake, 6); }
    if (type === 'crate') { spark(x, y, 20, { color: '#b9824a', kind: 'chip', speed: 300, r: 6 }); spark(x, y, 8, { color: '#ffd24a' }); shake = Math.max(shake, 5); }
    if (type === 'power') { ring(x, y, look.glow, 90); spark(x, y, 34, { color: look.glow, speed: 260, g: -60, life: 0.9 }); flash = 0.35; toast = { text: { heart: 'Heart restored', double: 'Double jump: press jump again in the air', dash: 'Second air dash', shield: 'Shield: blocks one hit' }[event.kind], t: 3 }; }
    if (type === 'checkpoint') { ring(x, y - 40, look.accent, 80); spark(x, y - 40, 28, { color: look.accent, g: -80, life: 1, speed: 150 }); toast = { text: 'Checkpoint', t: 2 }; }
    if (type === 'spring') spark(x, y - 20, 10, { from: 3.6, spread: 2.2, color: look.glow });
    if (type === 'hurt' || type === 'shield') { spark(x, y, 24, { color: type === 'hurt' ? '#ff5566' : '#7fe0ff', speed: 300 }); shake = 10; flash = type === 'hurt' ? -0.45 : 0.3; stop = 0.09; }
    if (type === 'respawn') { fade = 0.8; aim(true); }
    if (type === 'roar') { shake = 9; toast = { text: world.level.bossName, t: 2.6, big: true }; }
    if (type === 'slam') { shake = 12; spark(x, y - 4, 30, { from: 3.2, spread: 3.1, color: dust, kind: 'dust', r: 11, speed: 260, g: 100, wide: 80 }); }
    if (type === 'bossdown') { shake = 16; stop = 0.25; flash = 0.8; for (let i = 0; i < 4; i += 1) spark(x, y, 30, { color: [look.accent, look.glow, '#ffffff', '#ffd24a'][i], speed: 200 + i * 120, life: 1.4, g: 200 }); toast = { text: 'The way is open', t: 3 }; }
    if (type === 'win') { spark(x, y, 60, { color: '#ffd24a', speed: 420, life: 1.5 }); opts.onWin?.(api); }
    if (type === 'lose') opts.onLose?.(api);
    opts.onEvent?.(event, api);
  }

  function input() {
    const touch = {};
    for (const [, name] of pointers) if (name) touch[name] = true;
    const pad = {};
    const gp = [...(globalThis.navigator?.getGamepads?.() || [])].find(Boolean);
    if (gp) {
      const b = (i) => gp.buttons[i]?.pressed;
      Object.assign(pad, { left: gp.axes[0] < -0.35 || b(14), right: gp.axes[0] > 0.35 || b(15), down: gp.axes[1] > 0.6 || b(13), jump: b(0), slash: b(2) || b(3), dash: b(1) || b(5) || b(7), start: b(9) });
      if (pad.start && !padHeld.start) { if (world.state === 'playing') api.pause(); else again(); }
      if (pad.jump && !padHeld.jump && world.state !== 'playing' && endT > 0.8) again();
      if (Object.values(pad).some(Boolean)) sound.wake();
      padHeld = pad;
    }
    const out = {};
    for (const name of ['left', 'right', 'down', 'jump', 'dash', 'slash']) out[name] = !!(Object.entries(P2D_KEYS).some(([code, n]) => n === name && keys[code]) || touch[name] || pad[name] || scripted[name]);
    return out;
  }

  function again() {
    if (world.state === 'won') { load(source); return; }
    if (world.state === 'lost') { p2dRevive(world); endT = 0; fade = 1; aim(true); }
  }

  function simulate(dt) {
    clock += dt; banner -= dt; fade = Math.max(0, fade - dt * 1.8); shake *= Math.exp(-dt * 9); flash -= Math.sign(flash) * Math.min(Math.abs(flash), dt * 1.6);
    if (toast && (toast.t -= dt) <= 0) toast = null;
    if (world.state !== 'playing') endT += dt;
    const held = input();
    if (stop > 0) stop -= dt;
    else {
      rest += dt;
      while (rest >= P2D_FEEL.step) {
        rest -= P2D_FEEL.step;
        world.events = [];
        p2dStep(world, held, P2D_FEEL.step);
        for (const e of world.events) react(e);
        step(P2D_FEEL.step);
        if (stop > 0) { rest = 0; break; }
      }
    }
    for (const p of parts) { p.age += dt; p.vy += p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.kind === 'dust') { p.vx *= 0.92; p.vy *= 0.92; } }
    parts = parts.filter((p) => p.age < p.life);
    for (const gh of ghosts) gh.age += dt;
    ghosts = ghosts.filter((gh) => gh.age < 0.25);
    const hero = world.hero;
    if (hero.dashT > 0 && (!ghosts.length || ghosts[ghosts.length - 1].age > 0.03)) ghosts.push({ x: hero.x, y: hero.y, face: hero.face, age: 0 });
    if (hero.wall && !hero.ground && hero.vy > 0 && rnd() < dt * 30) spark(hero.x + hero.wall * 12, hero.y - 8, 1, { color: '#e8dcc0', kind: 'dust', r: 5, speed: 40, g: 40 });
    if (hero.ground && Math.abs(hero.vx) > 250 && rnd() < dt * 14) spark(hero.x - hero.face * 10, hero.y - 2, 1, { color: theme === 'snow' ? '#ffffff' : '#d9c79c', kind: 'dust', r: 5, speed: 40, g: -40 });
    aim(false, dt);
    sound.tick(world.boss && !world.boss.dead && world.boss.mode !== 'sleep');
  }

  function step(dt) {
    const hero = world.hero, pose = p2dPose(hero, clock);
    // Verlet chain for the scarf.
    const head = scarf[0];
    head.x = hero.x + hero.face * (Math.sin(pose.lean) * 17 - 4); head.y = hero.y + (pose.hip[1] - Math.cos(pose.lean) * 17 - 3) * pose.squashY;
    for (let i = 1; i < scarf.length; i += 1) {
      const p = scarf[i], vx = (p.x - p.px) * 0.9, vy = (p.y - p.py) * 0.9;
      p.px = p.x; p.py = p.y;
      p.x += vx - hero.face * 420 * dt * dt * 3 + Math.sin(clock * 9 + i * 0.8) * 0.09; p.y += vy + 500 * dt * dt + Math.cos(clock * 11 + i) * 0.06;
      const a = scarf[i - 1], dx = p.x - a.x, dy = p.y - a.y, d = Math.hypot(dx, dy) || 1;
      if (d > 5 || d < 3) { const want = d > 5 ? 5 : 3; p.x = a.x + (dx / d) * want; p.y = a.y + (dy / d) * want; }
    }
  }

  /* ---- painting one frame ---- */
  function paintSky() {
    sky = p2dCanvas(view.w / 2, view.h / 2);
    const s = sky.getContext('2d'), w = sky.width, h = sky.height, f = s.createLinearGradient(0, 0, 0, h);
    look.sky.forEach((c, i) => f.addColorStop(i / (look.sky.length - 1), c));
    s.fillStyle = f; s.fillRect(0, 0, w, h);
    const sx = w * (theme === 'forest' ? 0.68 : 0.76), sy = h * 0.2;
    if (theme !== 'cave') {
      for (let i = 0; i < 90; i += 1) { if (theme === 'forest') break; s.fillStyle = p2dAlpha('#ffffff', 0.15 + rnd() * 0.6); const d = rnd() * 1.4 + 0.4; s.fillRect(rnd() * w, rnd() * h * 0.5, d, d); }
      p2dGlow(s, sx, sy, h * 0.55, look.sun, 0.75);
      p2dDisc(s, sx, sy, h * 0.06, h * 0.06, look.sun);
      if (theme !== 'forest') { p2dDisc(s, sx - h * 0.014, sy - h * 0.01, h * 0.012, h * 0.012, p2dAlpha(look.haze, 0.45)); p2dDisc(s, sx + h * 0.02, sy + h * 0.018, h * 0.018, h * 0.016, p2dAlpha(look.haze, 0.35)); }
      if (theme !== 'neon') for (let i = 0; i < 26; i += 1) { const cx = rnd() * w, cy = h * (0.12 + rnd() * 0.45), cw = 30 + rnd() * 80; for (let k = 0; k < 7; k += 1) p2dDisc(s, cx + (rnd() - 0.5) * cw, cy + rnd() * 6, cw * (0.2 + rnd() * 0.25), 4 + rnd() * 8, p2dAlpha(look.sky[3], 0.09)); }
    } else {
      p2dGlow(s, w * 0.3, h * 0.45, h * 0.8, '#3d2f8f', 0.7); p2dGlow(s, w * 0.8, h * 0.6, h * 0.7, '#14607a', 0.55);
    }
    shade = p2dCanvas(view.w / 2, view.h / 2);
    const v = shade.getContext('2d'), r = v.createRadialGradient(w / 2, h * 0.52, h * 0.34, w / 2, h * 0.52, Math.hypot(w, h) * 0.58);
    r.addColorStop(0, 'rgba(8,4,20,0)'); r.addColorStop(1, `rgba(8,4,20,${theme === 'snow' ? 0.38 : 0.55})`);
    v.fillStyle = r; v.fillRect(0, 0, w, h);
  }

  function drawBack() {
    if (!sky) paintSky();
    g.drawImage(sky, 0, 0, view.w, view.h);
    g.save(); g.globalCompositeOperation = 'lighter';
    if (theme === 'snow') {
      // Aurora curtains.
      for (let k = 0; k < 2; k += 1) for (let x = -20; x < view.w + 20; x += 18) {
        const wave = Math.sin(x * 0.006 + clock * 0.25 + k * 2) * 40 + Math.sin(x * 0.017 - clock * 0.4) * 16, top = 30 + k * 46 + wave;
        g.globalAlpha = 0.12 + 0.07 * Math.sin(x * 0.045 + clock * 1.3 + k); p2dGlow(g, x, top + 46, 30, k ? '#7a6cff' : '#46ffb4'); g.drawImage(p2dGlows.get(k ? '#7a6cff' : '#46ffb4'), x - 17, top - 20, 34, 150 + Math.sin(x * 0.03) * 40); g.globalAlpha = 1;
      }
    }
    g.restore();
    const span = world.level.h * P2D_TILE - view.h;
    back.layers.forEach((layer, i) => {
      const x = -(((cam.x * layer.speed) % back.W) + back.W) % back.W, y = view.h - back.H + Math.max(0, span - cam.y) * layer.rise + (i === back.layers.length - 1 ? 30 : 0);
      for (let at = x; at < view.w; at += back.W) g.drawImage(layer.canvas, at, y);
      if (y + back.H < view.h) { g.fillStyle = look.near; g.fillRect(0, y + back.H - 1, view.w, view.h - y - back.H + 1); }
      if (i === 1 && (theme === 'forest' || theme === 'snow')) rays();
    });
  }

  function rays() {
    g.save(); g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i += 1) {
      const x = ((i * 310 - cam.x * 0.15) % 1860 + 1860) % 1860 - 300, sway = Math.sin(clock * 0.4 + i) * 20, wide = 40 + (i % 3) * 34;
      const f = g.createLinearGradient(x + 200, 0, x, view.h);
      f.addColorStop(0, p2dAlpha(look.sun, 0.13 + 0.04 * Math.sin(clock * 0.7 + i * 2))); f.addColorStop(1, p2dAlpha(look.sun, 0));
      p2dShape(g, [[x + 260 + sway, -10], [x + 260 + wide + sway, -10], [x + wide * 2.4, view.h], [x, view.h]], f);
    }
    g.restore();
  }

  const onScreen = (x, y, reach = 80) => x > cam.x - reach && x < cam.x + view.w + reach && y > cam.y - reach && y < cam.y + view.h + reach;

  function drawDecor() {
    const T = P2D_TILE, level = world.level, x0 = Math.floor(cam.x / T) - 1, x1 = Math.ceil((cam.x + view.w) / T) + 1;
    for (let x = Math.max(0, x0); x < Math.min(level.w, x1); x += 1) for (let y = 1; y < level.h; y += 1) {
      if (level.grid[y][x] !== '#' || level.grid[y - 1][x] !== '.') continue;
      const r = p2dRandom(x * 37 + y * 113), px = x * T + 6 + r() * 36, py = y * T - 3, roll = r(), sway = Math.sin(clock * 1.8 + x * 0.7) * 3 + (Math.abs(world.hero.x - px) < 34 && Math.abs(world.hero.y - y * T) < 20 ? (px - world.hero.x) * 0.25 : 0);
      if (theme === 'forest') {
        if (roll < 0.55) for (let k = 0; k < 5; k += 1) { const bx = px + k * 4 - 8, tall = 9 + r() * 13; g.strokeStyle = look.leaf[k % 3]; g.lineWidth = 2.2; g.lineCap = 'round'; g.beginPath(); g.moveTo(bx, py + 2); g.quadraticCurveTo(bx + sway * 0.3, py - tall * 0.6, bx + sway + (k - 2) * 2, py - tall); g.stroke(); }
        if (roll > 0.5 && roll < 0.68) { p2dLine(g, [[px, py], [px + sway, py - 17]], 2, '#4c8f3a'); const hue = ['#ff7ab0', '#fff3a0', '#9fd8ff'][x % 3]; for (let k = 0; k < 5; k += 1) p2dDisc(g, px + sway + Math.cos(k * 1.256) * 4, py - 17 + Math.sin(k * 1.256) * 4, 3.4, 3.4, hue); p2dDisc(g, px + sway, py - 17, 2.4, 2.4, '#ffb52e'); }
        if (roll > 0.92) { p2dLine(g, [[px, py], [px, py - 12]], 6, '#efe0c4'); g.fillStyle = '#e2554a'; g.beginPath(); g.ellipse(px, py - 12, 13, 10, 0, Math.PI, 0); g.fill(); for (const [dx, dy] of [[-6, -15], [3, -19], [7, -14]]) p2dDisc(g, px + dx, py + dy, 2, 1.6, '#fff4e0'); }
      } else if (theme === 'cave') {
        if (roll < 0.14) { p2dGlow(g, px, py - 12, 34, look.glow, 0.5); for (const [dx, tall, lean] of [[-6, 14, -4], [1, 24, 1], [8, 17, 6]]) { p2dShape(g, [[px + dx - 4, py + 2], [px + dx + lean, py - tall], [px + dx + 4, py + 2]], '#3a8fc0'); p2dShape(g, [[px + dx - 4, py + 2], [px + dx + lean, py - tall], [px + dx, py + 2]], '#9ff4ff'); } } else if (roll < 0.34) { p2dLine(g, [[px, py], [px + sway * 0.4, py - 10]], 3, '#7a6cb0'); p2dDisc(g, px + sway * 0.4, py - 11, 7, 4.5, '#ff6fd8'); p2dGlow(g, px, py - 11, 16, '#ff6fd8', 0.45); } else if (roll < 0.5) p2dShape(g, [[px - 12, py + 2], [px - 5, py - 9], [px + 6, py - 6], [px + 13, py + 2]], '#4a4072');
      } else if (theme === 'neon') {
        if (roll < 0.07) { p2dLine(g, [[px, py], [px, py - 62], [px + 14, py - 66]], 4, '#3a3560'); p2dDisc(g, px + 16, py - 64, 8, 4, '#dff9ff'); p2dGlow(g, px + 16, py - 62, 54, look.glow, 0.5); } else if (roll < 0.2) { g.fillStyle = '#332e58'; p2dRound(g, px - 13, py - 16, 26, 18, 3); g.fill(); for (let k = 0; k < 3; k += 1) p2dLine(g, [[px - 8, py - 12 + k * 5], [px + 8, py - 12 + k * 5]], 2, '#5a5390'); p2dDisc(g, px + 8, py - 12, 1.8, 1.8, Math.sin(clock * 4 + x) > 0 ? look.accent : '#553366'); }
      } else {
        if (roll < 0.4) p2dDisc(g, px, py, 10 + r() * 16, 4 + r() * 4, '#f2f9ff');
        if (roll > 0.86) { p2dLine(g, [[px, py], [px, py - 12]], 4, '#5a4636'); for (let k = 0; k < 3; k += 1) { const yy = py - 8 - k * 11, wide = 17 - k * 4; p2dShape(g, [[px - wide, yy], [px + sway * 0.2 * k, yy - 18], [px + wide, yy]], '#2f6468'); p2dShape(g, [[px - wide * 0.55, yy - 8], [px + sway * 0.2 * k, yy - 18], [px + wide * 0.55, yy - 8]], '#eef7ff'); } }
      }
    }
  }

  function drawTerrain() {
    const T = P2D_TILE, level = world.level, wide = 8;
    for (let i = Math.floor(cam.x / (wide * T)); i <= Math.floor((cam.x + view.w) / (wide * T)); i += 1) {
      if (i < 0 || i * wide >= level.w) continue;
      if (!chunks.has(i)) { chunks.set(i, p2dChunk(world, look, theme, i, wide, view.scale)); if (chunks.size > 9) chunks.delete(chunks.keys().next().value); }
      const c = chunks.get(i);
      g.drawImage(c.canvas, c.x, c.y, c.w, c.h);
    }
    const bottom = level.h * T;
    const x0 = Math.max(0, Math.floor(cam.x / T) - 1), x1 = Math.min(level.w, Math.ceil((cam.x + view.w) / T) + 1);
    for (let x = x0; x < x1; x += 1) for (let y = 0; y < level.h; y += 1) {
      const cell = level.grid[y][x], px = x * T, py = y * T;
      if (cell === '=') {
        const left = level.grid[y][x - 1] !== '=', right = level.grid[y][x + 1] !== '=';
        plank(px - (left ? 2 : 0), py, T + (left ? 2 : 0) + (right ? 2 : 0), left, right);
      } else if (cell === '^') {
        for (let k = 0; k < 3; k += 1) {
          const sx = px + 8 + k * 16, tall = 22 + ((x + k) % 2) * 6, metal = theme === 'cave' ? '#b9a8ff' : theme === 'snow' ? '#cfeeff' : theme === 'neon' ? '#ff6fb8' : '#e9dcc4';
          p2dShape(g, [[sx - 9, py + T], [sx, py + T - tall - 3], [sx + 9, py + T]], '#1a0f22');
          p2dShape(g, [[sx - 6, py + T], [sx, py + T - tall], [sx + 6, py + T]], p2dMix(metal, '#3a2a48', 0.4));
          p2dShape(g, [[sx - 6, py + T], [sx, py + T - tall], [sx, py + T]], metal);
        }
        p2dGlow(g, px + 24, py + T - 14, 30, '#ff5060', 0.18);
      } else if (cell === '~') {
        const [top, deep] = look.liquid, surface = level.grid[y - 1]?.[x] !== '~';
        const f = g.createLinearGradient(0, py + 10, 0, bottom); f.addColorStop(0, p2dAlpha(top, 0.9)); f.addColorStop(1, deep);
        g.fillStyle = f; g.beginPath(); g.moveTo(px, py + T + 1);
        for (let k = 0; k <= T; k += 8) g.lineTo(px + k, py + (surface ? 13 + Math.sin((px + k) * 0.07 + clock * 3) * 3 + Math.sin((px + k) * 0.031 - clock * 1.7) * 2 : 0));
        g.lineTo(px + T + 0.5, py + T + 1); g.closePath(); g.fill();
        if (surface) {
          g.strokeStyle = p2dAlpha('#ffffff', 0.7); g.lineWidth = 2; g.beginPath();
          for (let k = 0; k <= T; k += 8) { const yy = py + 13 + Math.sin((px + k) * 0.07 + clock * 3) * 3 + Math.sin((px + k) * 0.031 - clock * 1.7) * 2; if (k) g.lineTo(px + k, yy); else g.moveTo(px, yy); }
          g.stroke();
          for (let k = 0; k < 2; k += 1) { const t = (clock * 0.5 + x * 0.37 + k * 0.5) % 1; p2dDisc(g, px + ((x * 29 + k * 23) % 44) + 2, py + T - t * 30, 2 + k, 2 + k, p2dAlpha('#ffffff', 0.45 * (1 - t))); }
          p2dGlow(g, px + 24, py + 16, 52, top, 0.22);
        }
      } else if (cell === 'X') {
        g.fillStyle = '#2a1620'; p2dRound(g, px, py, T, T, 6); g.fill();
        const f = g.createLinearGradient(px, py, px + T, py + T); f.addColorStop(0, '#d89b58'); f.addColorStop(1, '#8a5130');
        g.fillStyle = f; p2dRound(g, px + 2.5, py + 2.5, T - 5, T - 5, 4); g.fill();
        g.strokeStyle = '#6b3b25'; g.lineWidth = 6; g.strokeRect(px + 7, py + 7, T - 14, T - 14); p2dLine(g, [[px + 9, py + 9], [px + T - 9, py + T - 9]], 6, '#6b3b25');
        p2dLine(g, [[px + 5, py + 4], [px + T - 8, py + 4]], 1.6, p2dAlpha('#fff0c8', 0.7));
        for (const [dx, dy] of [[7, 7], [41, 7], [7, 41], [41, 41]]) p2dDisc(g, px + dx, py + dy, 2.2, 2.2, '#e8d2a0');
      }
    }
  }

  function plank(x, y, w, left, right) {
    const metal = theme === 'neon', stone = theme === 'cave', base = metal ? '#3c3766' : stone ? '#51477c' : theme === 'snow' ? '#7390bb' : '#9a6a40';
    g.fillStyle = '#1a0f1e'; p2dRound(g, x, y - 2, w, 19, [left ? 8 : 0, right ? 8 : 0, right ? 8 : 0, left ? 8 : 0]); g.fill();
    g.fillStyle = base; g.fillRect(x + (left ? 2 : 0), y, w - (left ? 2 : 0) - (right ? 2 : 0), 14);
    g.fillStyle = p2dAlpha('#000000', 0.28); g.fillRect(x + 1, y + 9, w - 2, 5);
    if (metal) { g.fillStyle = look.glow; g.fillRect(x + 2, y, w - 4, 2.5); g.fillRect(x + 8, y + 7, w - 16, 2); p2dGlow(g, x + w / 2, y + 2, 34, look.glow, 0.35); } else {
      p2dLine(g, [[x + 6, y + 6], [x + w * 0.45, y + 7]], 1.4, p2dAlpha('#000000', 0.3)); p2dLine(g, [[x + w * 0.55, y + 4], [x + w - 8, y + 5]], 1.4, p2dAlpha('#000000', 0.3));
      g.fillStyle = look.cap[0]; p2dRound(g, x + 1, y - 3, w - 2, 6, 3); g.fill();
      for (let k = 8; k < w; k += 15) p2dDisc(g, x + k, y + 3, 5 + ((k + x) % 7), 3 + ((k * 3 + x) % 4), look.cap[1]);
      p2dLine(g, [[x + 6, y - 2], [x + w - 6, y - 2]], 1.4, p2dAlpha(look.cap[2], 0.9));
    }
  }

  function drawMovers() {
    for (const m of world.movers) {
      if (!onScreen(m.px, m.py, m.wide + 80)) continue;
      const x = m.px, y = m.py, w = m.wide;
      for (const k of [18, w - 18]) { const pulse = 0.7 + Math.sin(clock * 9 + k) * 0.3; p2dGlow(g, x + k, y + 26, 22 * pulse + 8, look.glow, 0.7); p2dDisc(g, x + k, y + 18, 8, 5, '#1a1028'); p2dDisc(g, x + k, y + 21, 4, 3 + pulse * 3, look.glow); }
      g.fillStyle = '#170d22'; p2dRound(g, x - 2, y - 2, w + 4, 22, 9); g.fill();
      const f = g.createLinearGradient(0, y, 0, y + 18); f.addColorStop(0, '#c7a064'); f.addColorStop(0.2, '#8d6a46'); f.addColorStop(1, '#43303a');
      g.fillStyle = f; p2dRound(g, x, y, w, 18, 7); g.fill();
      p2dLine(g, [[x + 7, y + 2], [x + w - 7, y + 2]], 2, p2dAlpha('#fff2c8', 0.85));
      for (let k = 14; k < w - 6; k += 24) { p2dDisc(g, x + k, y + 9, 3.2, 3.2, '#e9c67a'); p2dDisc(g, x + k, y + 9, 1.3, 1.3, '#5a3a2a'); }
      p2dLine(g, [[x + w / 2 - 14, y + 13], [x + w / 2 + 14, y + 13]], 3, look.glow);
    }
  }

  function drawThings() {
    const level = world.level;
    for (const s of level.springs) {
      if (!onScreen(s.x, s.y)) continue;
      const k = s.squash > 0 ? Math.sin(s.squash * 30) * s.squash * 2 : 0, top = s.y - 20 - k * 16;
      g.fillStyle = '#2a1a30'; p2dRound(g, s.x - 22, s.y - 6, 44, 8, 3); g.fill();
      for (let i = 0; i < 3; i += 1) p2dLine(g, [[s.x - 13, s.y - 6 - i * (s.y - 6 - top) / 3], [s.x + 13, s.y - 6 - (i + 0.6) * (s.y - 6 - top) / 3]], 3.5, '#cfd3e8');
      g.fillStyle = '#1a0f22'; p2dRound(g, s.x - 24, top - 9, 48, 12, 6); g.fill();
      g.fillStyle = '#ff5a6e'; p2dRound(g, s.x - 22, top - 8, 44, 9, 5); g.fill();
      p2dLine(g, [[s.x - 16, top - 6], [s.x + 14, top - 6]], 2, '#ffd0d6');
    }
    for (const c of level.checkpoints) {
      if (!onScreen(c.x, c.y, 120)) continue;
      // A lantern post that lights when passed.
      p2dLine(g, [[c.x - 8, c.y], [c.x - 8, c.y - 76], [c.x + 10, c.y - 82]], 7, '#1c1024'); p2dLine(g, [[c.x - 8, c.y], [c.x - 8, c.y - 76], [c.x + 10, c.y - 82]], 3.6, '#8a6a58');
      const lx = c.x + 11 + Math.sin(clock * 2 + c.x) * 2, ly = c.y - 62;
      p2dLine(g, [[c.x + 10, c.y - 82], [lx, ly - 11]], 1.6, '#c9b080');
      if (c.on) p2dGlow(g, lx, ly, 70, look.accent, 0.75);
      p2dShape(g, [[lx - 9, ly - 8], [lx, ly - 15], [lx + 9, ly - 8], [lx + 7, ly + 11], [lx - 7, ly + 11]], '#2b1a2c');
      g.fillStyle = c.on ? '#fff2b8' : '#56506a'; p2dRound(g, lx - 5, ly - 6, 10, 14, 3); g.fill();
      if (c.on) p2dDisc(g, lx, ly + 1, 3 + Math.sin(clock * 11) * 0.8, 5, look.accent);
    }
    const goal = level.goal;
    if (onScreen(goal.x, goal.y, 160)) {
      const open = !world.boss || world.boss.dead, x = goal.x, y = goal.y;
      for (const k of [-1, 1]) { g.fillStyle = '#1d1028'; p2dRound(g, x + k * 36 - 11, y - 96, 22, 98, 6); g.fill(); g.fillStyle = look.soil[2]; p2dRound(g, x + k * 36 - 8, y - 93, 16, 93, 4); g.fill(); for (let i = 0; i < 4; i += 1) p2dDisc(g, x + k * 36, y - 80 + i * 22, 3, 3, open ? look.glow : '#5a3444'); }
      for (const [w, c] of [[20, '#1d1028'], [13, look.soil[2]]]) { g.strokeStyle = c; g.lineWidth = w; g.lineCap = 'butt'; g.beginPath(); g.arc(x, y - 92, 36, Math.PI, 0); g.stroke(); }
      g.save(); g.beginPath(); g.moveTo(x - 25, y); g.lineTo(x - 25, y - 92); g.arc(x, y - 92, 25, Math.PI, 0); g.lineTo(x + 25, y); g.closePath(); g.clip();
      g.fillStyle = open ? '#1a2a55' : '#1a0e18'; g.fillRect(x - 30, y - 130, 60, 132);
      if (open) { g.globalCompositeOperation = 'lighter'; for (let i = 0; i < 5; i += 1) p2dGlow(g, x + Math.sin(clock * 2 + i * 1.3) * 10, y - 20 - i * 20, 34, i % 2 ? look.glow : look.accent, 0.55); for (let i = 0; i < 9; i += 1) p2dDisc(g, x + Math.sin(i * 9 + clock) * 20, y - ((clock * 30 + i * 17) % 115), 2, 2, '#ffffff'); } else for (let i = -18; i <= 18; i += 12) p2dLine(g, [[x + i, y], [x + i, y - 118]], 4, '#6a4a5a');
      g.restore();
      p2dShape(g, [[x, y - 141], [x + 8, y - 130], [x, y - 119], [x - 8, y - 130]], open ? look.accent : '#6a3448');
      if (open) p2dGlow(g, x, y - 66, 110, look.glow, 0.35);
    }
    for (const c of level.coins) {
      if (c.got || !onScreen(c.x, c.y)) continue;
      const turn = Math.cos(clock * 3.2 + c.x * 0.03), y = c.y + Math.sin(clock * 3 + c.x * 0.05) * 3, w = Math.max(1.6, Math.abs(turn) * 11);
      p2dGlow(g, c.x, y, 26, '#ffc83a', 0.55);
      p2dDisc(g, c.x + turn * 2, y, w + 1.6, 13, '#7a3f10'); p2dDisc(g, c.x, y, w, 11.5, '#ffc42e'); p2dDisc(g, c.x, y, w * 0.68, 8, '#ffe685');
      p2dShape(g, [[c.x, y - 6], [c.x + w * 0.4, y], [c.x, y + 6], [c.x - w * 0.4, y]], '#e89a18'); p2dDisc(g, c.x - w * 0.35, y - 5, w * 0.18, 2.6, '#ffffff');
    }
    for (const c of level.items) {
      if (c.got || !onScreen(c.x, c.y)) continue;
      const y = c.y - 4 + Math.sin(clock * 2.6) * 5, hue = { heart: '#ff5478', double: '#7dffb0', dash: '#5fd8ff', shield: '#b79bff' }[c.kind];
      p2dGlow(g, c.x, y, 46, hue, 0.75);
      for (let i = 0; i < 3; i += 1) { const a = clock * 2.4 + i * 2.09; p2dDisc(g, c.x + Math.cos(a) * 22, y + Math.sin(a) * 8, 2.4, 2.4, '#ffffff'); }
      p2dDisc(g, c.x, y, 16, 16, p2dAlpha('#140a26', 0.75)); g.strokeStyle = hue; g.lineWidth = 2.5; g.beginPath(); g.arc(c.x, y, 16, 0, 7); g.stroke();
      icon(g, c.kind, c.x, y, 1, hue);
    }
  }

  function icon(s, kind, x, y, k, hue) {
    s.save(); s.translate(x, y); s.scale(k, k);
    if (kind === 'heart') { s.fillStyle = hue; s.beginPath(); s.moveTo(0, 9); s.bezierCurveTo(-16, -1, -8, -14, 0, -5); s.bezierCurveTo(8, -14, 16, -1, 0, 9); s.fill(); p2dDisc(s, -4.5, -4.5, 2.4, 1.8, 'rgba(255,255,255,0.8)', -0.6); }
    if (kind === 'double') for (const dy of [-5, 3]) p2dLine(s, [[-7, dy + 4], [0, dy - 3], [7, dy + 4]], 3.4, hue);
    if (kind === 'dash') { p2dShape(s, [[2, -10], [-7, 2], [-1, 2], [-3, 10], [8, -3], [1, -3], [5, -10]], hue); }
    if (kind === 'shield') { p2dShape(s, [[0, -10], [9, -6], [7, 4], [0, 10], [-7, 4], [-9, -6]], hue); p2dLine(s, [[0, -6], [0, 6]], 2.4, '#ffffff'); }
    s.restore();
  }

  function drawActors() {
    for (const e of world.enemies) if (onScreen(e.x, e.y)) p2dDrawEnemy(g, e, theme, clock);
    if (world.boss && world.boss.dead < 2 && onScreen(world.boss.x, world.boss.y, 160)) p2dDrawBoss(g, world.boss, theme, clock);
    const hero = world.hero;
    g.save(); g.globalCompositeOperation = 'lighter';
    for (const gh of ghosts) { const a = 1 - gh.age / 0.25; p2dDisc(g, gh.x, gh.y - 30, 17, 26, p2dAlpha('#4fd8ff', 0.32 * a), gh.face * 0.5); p2dGlow(g, gh.x, gh.y - 30, 34, '#4fd8ff', 0.45 * a); }
    g.restore();
    // Contact shadow.
    for (let y = Math.floor(hero.y / P2D_TILE); y < world.level.h; y += 1) if ('#=X'.includes(p2dCell(world, Math.floor(hero.x / P2D_TILE), y))) { const gap = y * P2D_TILE - hero.y; if (gap < 200 && gap > -4) p2dDisc(g, hero.x, y * P2D_TILE, 20 * (1 - gap / 260), 5 * (1 - gap / 260), 'rgba(10,4,20,0.4)'); break; }
    if (!(hero.hurt > 0 && Math.floor(clock * 18) % 2 === 0) && world.state !== 'lost') p2dDrawHero(g, hero, clock, scarf);
    if (world.powers.shield) { g.strokeStyle = p2dAlpha('#bda6ff', 0.55 + Math.sin(clock * 6) * 0.2); g.lineWidth = 2.5; g.beginPath(); g.ellipse(hero.x, hero.y - 32, 30, 40, 0, 0, 7); g.stroke(); p2dGlow(g, hero.x, hero.y - 32, 48, '#8f6bff', 0.25); }
    for (const s of world.shots) {
      const hue = world.boss && world.boss.mode !== 'sleep' && Math.abs(s.x - world.boss.x) < 500 ? look.accent : '#c9ff5a';
      g.save(); g.globalCompositeOperation = 'lighter';
      if (s.wave) { for (let i = 0; i < 4; i += 1) p2dGlow(g, s.x - Math.sign(s.vx) * i * 16, s.y - i * 1.5, 26 - i * 4, hue, 0.8 - i * 0.18); g.restore(); p2dShape(g, [[s.x - 14, s.y + 14], [s.x - 2, s.y - 20 - Math.sin(clock * 30) * 4], [s.x + 4, s.y - 2], [s.x + 12, s.y - 12], [s.x + 16, s.y + 14]], p2dAlpha('#fff8e0', 0.9)); continue; }
      p2dGlow(g, s.x, s.y, s.r * 3.4, hue, 0.9); p2dGlow(g, s.x - s.vx * 0.03, s.y - s.vy * 0.03, s.r * 2, hue, 0.6); p2dDisc(g, s.x, s.y, s.r * 0.6, s.r * 0.6, '#ffffff');
      g.restore();
    }
  }

  function drawParts() {
    g.save();
    for (const p of parts) {
      const k = 1 - p.age / p.life;
      if (p.kind === 'dust') p2dDisc(g, p.x, p.y, p.r * (1.6 - k), p.r * (1.4 - k), p2dAlpha(p.color, 0.5 * k));
      else if (p.kind === 'chip') { g.save(); g.translate(p.x, p.y); g.rotate(p.age * 12 + p.r); g.fillStyle = p2dAlpha(p.color, Math.min(1, k * 2)); g.fillRect(-p.r, -p.r / 2, p.r * 2, p.r); g.restore(); }
    }
    g.globalCompositeOperation = 'lighter';
    for (const p of parts) {
      const k = 1 - p.age / p.life;
      if (p.kind === 'glow') { p2dGlow(g, p.x, p.y, p.r * 3 * k + 1, p.color, k); p2dDisc(g, p.x, p.y, p.r * 0.45 * k, p.r * 0.45 * k, '#ffffff'); }
      if (p.kind === 'ring') { g.strokeStyle = p2dAlpha(p.color, k * 0.8); g.lineWidth = 1 + k * 4; g.beginPath(); g.arc(p.x, p.y, p.r * (1 - k * k * 0.85), 0, 7); g.stroke(); }
    }
    g.restore();
  }

  // Darkness with holes of light in it, multiplied over the scene, then a little added glow.
  function drawLight() {
    const dim = look.ambient;
    lg.globalCompositeOperation = 'source-over'; lg.fillStyle = dim; lg.fillRect(0, 0, light.width, light.height);
    lg.save(); lg.scale(0.25, 0.25); lg.translate(-cam.x, -cam.y); lg.globalCompositeOperation = 'lighter';
    const hero = world.hero, lamp = (x, y, r, color, a = 1) => { if (onScreen(x, y, r)) p2dGlow(lg, x, y, r, color, a); };
    lamp(hero.x, hero.y - 34, theme === 'cave' ? 290 : 200, '#ffe9c8', 1);
    lamp(hero.x, hero.y - 34, 110, '#ffffff', 0.6);
    for (const c of world.level.coins) if (!c.got) lamp(c.x, c.y, 80, '#ffd070', 0.8);
    for (const c of world.level.items) if (!c.got) lamp(c.x, c.y, 150, look.glow, 0.9);
    for (const c of world.level.checkpoints) if (c.on) lamp(c.x + 11, c.y - 60, 220, '#ffe0a0');
    lamp(world.level.goal.x, world.level.goal.y - 70, 260, look.glow, 0.9);
    for (const s of world.shots) lamp(s.x, s.y, 120, look.accent, 0.9);
    for (const e of world.enemies) lamp(e.x, e.y - 18, 90, look.glow, 0.6);
    if (world.boss && !world.boss.dead) lamp(world.boss.x, world.boss.y - 60, 260, '#ffd8c0', 0.9);
    for (const p of parts) if (p.kind === 'ring') lamp(p.x, p.y, p.r * 3, p.color, 1 - p.age / p.life);
    if (theme === 'cave' || theme === 'neon') {
      const T = P2D_TILE;
      for (let x = Math.floor(cam.x / T) - 3; x < (cam.x + view.w) / T + 3; x += 1) {
        const r = p2dRandom(x * 7 + 3);
        if (r() < 0.3) lamp(x * T, (3 + r() * 9) * T, 180 + r() * 90, theme === 'neon' ? look.leaf[Math.abs(x) % 3] : ['#56eaff', '#b06bff', '#ff6fd8'][Math.abs(x) % 3], 0.65);
      }
      if (theme === 'cave') for (const m of world.movers) lamp(m.px + m.wide / 2, m.py + 10, 150, look.glow, 0.8);
    }
    lg.restore();
    g.save(); g.globalCompositeOperation = 'multiply'; g.imageSmoothingEnabled = true; g.drawImage(light, 0, 0, light.width * 4, light.height * 4); g.restore();
  }

  function drawFront(dt) {
    g.save();
    const span = world.level.h * P2D_TILE - view.h, x = -(((cam.x * 1.28) % back.W) + back.W) % back.W, low = view.h - 92 + Math.max(0, span - cam.y) * 0.9;
    g.globalAlpha = 0.9;
    for (let at = x; at < view.w; at += back.W) { g.drawImage(back.front, at, low); g.drawImage(back.over, at + 240, -26 - Math.max(0, cam.y) * 0.25); g.drawImage(back.over, at + 240 - back.W, -26 - Math.max(0, cam.y) * 0.25); }
    g.globalAlpha = 1;
    const kind = look.weather;
    for (const w of weather) {
      if (kind === 'rain') { w.y += 900 * w.z * dt; w.x -= 160 * w.z * dt; } else if (kind === 'snow') { w.y += 55 * w.z * dt; w.x += Math.sin(clock + w.p) * 22 * dt - 14 * dt; } else if (kind === 'leaf') { w.y += 34 * w.z * dt; w.x += (Math.sin(clock * 0.9 + w.p) * 40 - 16) * dt; } else { w.y -= 9 * w.z * dt; w.x += Math.sin(clock * 0.7 + w.p) * 14 * dt; }
      const px = (((w.x - cam.x * w.z * 0.7) % (view.w + 60)) + view.w + 60) % (view.w + 60) - 30, py = (((w.y - cam.y * w.z * 0.7) % (view.h + 60)) + view.h + 60) % (view.h + 60) - 30;
      if (kind === 'rain') p2dLine(g, [[px, py], [px - 3 * w.z, py + 17 * w.z]], 1.1, `rgba(170,210,255,${0.16 + w.z * 0.18})`);
      else if (kind === 'snow') p2dDisc(g, px, py, 1 + w.z * 2, 1 + w.z * 2, `rgba(255,255,255,${0.35 + w.z * 0.4})`);
      else if (kind === 'leaf') {
        if (w.p < 3.2) p2dDisc(g, px, py, 5 * w.z, 2.4 * w.z, p2dAlpha(look.leaf[Math.floor(w.p) % 3], 0.85), clock * 2 + w.p);
        else { const a = 0.45 + Math.sin(clock * 3 + w.p * 5) * 0.45; p2dGlow(g, px, py, 9 * w.z, look.glow, a); p2dDisc(g, px, py, 1.3, 1.3, `rgba(255,255,220,${a})`); }
      } else { const a = 0.3 + Math.sin(clock * 2 + w.p * 4) * 0.3; p2dGlow(g, px, py, 7 * w.z, w.p < 3.5 ? look.glow : '#ff8ee0', a); }
    }
    g.restore();
    g.drawImage(shade, 0, 0, view.w, view.h);
  }

  function text(t, x, y, size, color = '#ffffff', align = 'center', alpha = 1) {
    g.save(); g.globalAlpha = alpha; g.font = `800 ${size}px "Trebuchet MS", "Segoe UI", system-ui, sans-serif`; g.textAlign = align; g.textBaseline = 'middle';
    g.lineJoin = 'round'; g.lineWidth = Math.max(3, size / 6); g.strokeStyle = 'rgba(22,10,34,0.85)'; g.strokeText(t, x, y); g.fillStyle = color; g.fillText(t, x, y); g.restore();
  }
  const panel = (x, y, w, h, r = 14) => { g.fillStyle = 'rgba(16,10,30,0.55)'; p2dRound(g, x, y, w, h, r); g.fill(); g.strokeStyle = 'rgba(255,236,190,0.35)'; g.lineWidth = 1.5; g.stroke(); };

  function buttons() {
    const w = view.w, h = view.h;
    // A narrow upright screen stacks the action buttons so nothing overlaps.
    if (w < 620) return [['left', 52, h - 82, 40], ['right', 142, h - 82, 40], ['down', 97, h - 28, 22], ['jump', w - 60, h - 80, 46], ['slash', w - 60, h - 178, 36], ['dash', w - 60, h - 262, 36]];
    return [['left', 66, h - 82, 44], ['right', 190, h - 82, 44], ['down', 128, h - 30, 24], ['jump', w - 76, h - 80, 50], ['slash', w - 184, h - 60, 38], ['dash', w - 90, h - 188, 38]];
  }

  function drawHud() {
    if (opts.hud === false) return;
    const hero = world.hero, w = view.w, h = view.h;
    panel(14, 14, 30 + world.maxHearts * 30, 44);
    for (let i = 0; i < world.maxHearts; i += 1) {
      const full = i < hero.hearts, pulse = full && hero.hearts === 1 ? 1 + Math.sin(clock * 9) * 0.14 : 1;
      if (full) p2dGlow(g, 44 + i * 30, 36, 20, '#ff3c68', 0.55);
      icon(g, 'heart', 44 + i * 30, 37, 1.25 * pulse, full ? '#ff4d74' : '#4a3a55');
    }
    panel(14, 66, 132, 36, 12);
    p2dDisc(g, 36, 84, 11, 11, '#8a4a10'); p2dDisc(g, 36, 84, 9, 9, '#ffc42e'); p2dShape(g, [[36, 78], [40, 84], [36, 90], [32, 84]], '#fff0a0');
    text(`${world.coins} / ${world.total}`, 56, 85, 18, '#ffe9a8', 'left');
    let at = 156;
    const badge = (kind, hue, on, count) => { panel(at, 66, 36, 36, 12); icon(g, kind, at + 18, 84, 1, on ? hue : '#5a5070'); if (count > 1) text(String(count), at + 30, 96, 11); at += 42; };
    badge('dash', '#5fd8ff', hero.dashes > 0, hero.dashes);
    if (world.powers.double) badge('double', '#7dffb0', hero.jumps < 1);
    if (world.powers.shield) badge('shield', '#b79bff', true);
    // Sound and pause, top right.
    panel(w - 100, 14, 40, 36); panel(w - 54, 14, 40, 36);
    p2dShape(g, [[w - 92, 28], [w - 86, 28], [w - 79, 22], [w - 79, 42], [w - 86, 36], [w - 92, 36]], sound.muted ? '#7a6a88' : '#fff0cc');
    if (sound.muted) p2dLine(g, [[w - 75, 27], [w - 66, 37]], 2.6, '#ff6070'); else for (const r of [6, 11]) { g.strokeStyle = '#fff0cc'; g.lineWidth = 2; g.beginPath(); g.arc(w - 77, 32, r, -0.8, 0.8); g.stroke(); }
    g.fillStyle = '#fff0cc'; g.fillRect(w - 41, 24, 5, 16); g.fillRect(w - 32, 24, 5, 16);
    const b = world.boss;
    if (b && b.mode !== 'sleep' && !(b.dead > 2)) {
      const bw = Math.min(460, w - 60), x = (w - bw) / 2, y = h - (touching ? 160 : 40);
      text(world.level.bossName, w / 2, y - 16, 18, '#ffd9a8');
      panel(x - 4, y - 4, bw + 8, 20, 9);
      const f = g.createLinearGradient(x, 0, x + bw, 0); f.addColorStop(0, '#ff3d5e'); f.addColorStop(1, '#ffa53a');
      g.fillStyle = f; p2dRound(g, x, y, Math.max(0.1, bw * b.hp / b.max), 12, 6); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x + 3, y + 2, Math.max(0, bw * b.hp / b.max - 6), 3);
      for (let i = 1; i < b.max; i += 1) p2dLine(g, [[x + (bw * i) / b.max, y + 1], [x + (bw * i) / b.max, y + 11]], 1.5, 'rgba(20,8,30,0.6)');
    }
    if (banner > 0) {
      const a = Math.min(1, banner, (3.2 - banner) * 2), name = opts.title || world.level.name || look.label;
      text(name, w / 2, h * 0.26, 44, '#fff3d0', 'center', Math.max(0, a));
      g.save(); g.globalAlpha = Math.max(0, a); p2dLine(g, [[w / 2 - 110, h * 0.26 + 34], [w / 2 + 110, h * 0.26 + 34]], 2.5, look.accent); p2dShape(g, [[w / 2, h * 0.26 + 27], [w / 2 + 7, h * 0.26 + 34], [w / 2, h * 0.26 + 41], [w / 2 - 7, h * 0.26 + 34]], look.accent); g.restore();
      text(touching ? 'Reach the gate' : 'Arrows move   Space jump   Shift dash   X slash', w / 2, h * 0.26 + 60, 16, '#ffffff', 'center', Math.max(0, a));
    }
    if (toast) text(toast.text, w / 2, toast.big ? h * 0.28 : 128, toast.big ? 36 : 19, toast.big ? '#ffb0a0' : '#fff0c0', 'center', Math.min(1, toast.t * 2));
    if (touching && world.state === 'playing') {
      const held = new Set([...pointers.values()]);
      for (const [name, x, y, r] of buttons()) {
        g.fillStyle = held.has(name) ? 'rgba(255,236,180,0.45)' : 'rgba(16,10,30,0.38)'; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); g.strokeStyle = 'rgba(255,240,205,0.6)'; g.lineWidth = 2; g.stroke();
        if (name === 'left' || name === 'right' || name === 'down') { g.save(); g.translate(x, y); g.rotate(name === 'left' ? -Math.PI / 2 : name === 'right' ? Math.PI / 2 : Math.PI); p2dShape(g, [[0, -r * 0.42], [r * 0.4, r * 0.28], [-r * 0.4, r * 0.28]], '#fff0cc'); g.restore(); } else if (name === 'jump') icon(g, 'double', x, y, 2.2, '#fff0cc');
        else if (name === 'dash') icon(g, 'dash', x, y, 1.9, '#9fe8ff');
        else { g.strokeStyle = '#fff0cc'; g.lineWidth = 5; g.lineCap = 'round'; g.beginPath(); g.arc(x - 5, y + 4, 19, -1.7, 0.3); g.stroke(); }
      }
    }
    if (paused || (world.state !== 'playing' && endT > 0.6)) {
      const won = world.state === 'won', a = paused ? 1 : Math.min(1, (endT - 0.6) * 2.5);
      g.save(); g.globalAlpha = a; g.fillStyle = 'rgba(10,4,22,0.55)'; g.fillRect(0, 0, w, h); panel(w / 2 - 200, h / 2 - 116, 400, 232, 24); g.restore();
      text(paused ? 'Paused' : won ? 'Level complete' : 'Out of hearts', w / 2, h / 2 - 66, 38, paused ? '#fff3d0' : won ? '#ffe27a' : '#ff9aa8', 'center', a);
      if (!paused) {
        text(`Coins  ${world.coins} of ${world.total}`, w / 2, h / 2 - 12, 21, '#ffffff', 'center', a);
        text(won ? `Time  ${Math.floor(world.time / 60)}:${String(Math.floor(world.time % 60)).padStart(2, '0')}   Falls  ${world.deaths}` : 'Back to the last lantern', w / 2, h / 2 + 22, 17, '#cfc4ee', 'center', a);
        if (won) for (let i = 0; i < 3; i += 1) { const got = i === 0 || (i === 1 ? world.coins >= world.total * 0.6 : world.deaths === 0 && world.coins >= world.total * 0.8), x = w / 2 - 54 + i * 54, y = h / 2 - 118 - (i === 1 ? 10 : 0); if (got) p2dGlow(g, x, y, 40, '#ffd24a', 0.8 * a); p2dShape(g, Array.from({ length: 10 }, (_, k) => { const r = k % 2 ? 10 : 23, q = -Math.PI / 2 + k * Math.PI / 5; return [x + Math.cos(q) * r, y + Math.sin(q) * r]; }), got ? '#ffd24a' : '#4a3a55'); }
      }
      const pulse = 0.75 + Math.sin(clock * 4) * 0.25;
      text(paused ? 'Press P or tap to go on' : touching ? (won ? 'Tap to play again' : 'Tap to try again') : (won ? 'Press Enter or R to play again' : 'Press Enter or R to try again'), w / 2, h / 2 + 74, 19, '#9fe8ff', 'center', a * pulse);
    }
  }

  function render(dt = 1 / 60) {
    g.setTransform(view.scale, 0, 0, view.scale, 0, 0);
    drawBack();
    const sx = Math.round((cam.x + (rnd() - 0.5) * shake) * view.scale) / view.scale, sy = Math.round((cam.y + (rnd() - 0.5) * shake) * view.scale) / view.scale;
    g.save(); g.translate(-sx, -sy);
    drawDecor(); drawTerrain(); drawMovers(); drawThings(); drawActors();
    g.restore();
    if (quality || theme === 'cave') drawLight();
    g.save(); g.translate(-sx, -sy); drawParts(); g.restore();
    drawFront(dt);
    if (flash > 0) { g.fillStyle = `rgba(255,250,230,${flash * 0.6})`; g.fillRect(0, 0, view.w, view.h); }
    if (flash < 0) { g.fillStyle = `rgba(200,20,50,${-flash * 0.6})`; g.fillRect(0, 0, view.w, view.h); }
    drawHud();
    if (fade > 0 && cover) { g.fillStyle = `rgba(8,4,18,${Math.min(1, fade)})`; g.fillRect(0, 0, view.w, view.h); }
  }

  function frame(dt = 1 / 60) {
    if (dead) return;
    const t0 = performance.now();
    if (!paused) simulate(dt);
    else input();
    render(paused ? 0 : dt);
    frameCost += (performance.now() - t0 - frameCost) * 0.05;
  }

  function loop(now) {
    if (dead) return;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    frame(dt);
    raf = requestAnimationFrame(loop);
  }

  /* ---- controls ---- */
  const keydown = (e) => {
    const name = P2D_KEYS[e.code];
    if (name || e.code === 'Enter') e.preventDefault();
    keys[e.code] = true; sound.wake(); touching = opts.touch ?? false;
    if (e.repeat) return;
    if (e.code === 'KeyP' || e.code === 'Escape') api.pause();
    if (e.code === 'KeyM') sound.mute(!sound.muted);
    if ((e.code === 'Enter' || e.code === 'KeyR') && world.state !== 'playing') again();
    else if (e.code === 'KeyR') api.restart();
    else if (name === 'jump' && world.state !== 'playing' && endT > 1) again();
    if (paused && (e.code === 'Enter' || name === 'jump')) api.pause(false);
  };
  const keyup = (e) => { keys[e.code] = false; };
  const blur = () => { for (const k of Object.keys(keys)) keys[k] = false; pointers.clear(); };
  const spot = (e) => { const box = canvas.getBoundingClientRect(); return [((e.clientX - box.left) / (box.width || 1)) * view.w, ((e.clientY - box.top) / (box.height || 1)) * view.h]; };
  const under = (x, y) => buttons().find(([, bx, by, r]) => Math.hypot(x - bx, y - by) < r * 1.3)?.[0] || null;
  const down = (e) => {
    sound.wake();
    const [x, y] = spot(e);
    if (e.pointerType === 'touch' && opts.touch !== false) { tapped = !touching; touching = true; }
    if (y < 56 && x > view.w - 100) { if (x > view.w - 56) api.pause(); else sound.mute(!sound.muted); return; }
    if (paused) { api.pause(false); return; }
    if (world.state !== 'playing') { if (endT > 0.8) again(); return; }
    if (touching && !tapped) { pointers.set(e.pointerId, under(x, y)); canvas.setPointerCapture?.(e.pointerId); }
    tapped = false;
    e.preventDefault();
  };
  const moved = (e) => { if (pointers.has(e.pointerId)) pointers.set(e.pointerId, under(...spot(e))); };
  const up = (e) => pointers.delete(e.pointerId);
  const hidden = () => { if (document.hidden && world.state === 'playing') paused = true; };

  const api = {
    canvas,
    get world() { return world; },
    get level() { return source; },
    get state() { return paused ? 'paused' : world.state; },
    get coins() { return world.coins; },
    get hearts() { return world.hero.hearts; },
    get frameMs() { return frameCost; },
    restart() { paused = false; load(source); },
    pause(value) { if (world.state !== 'playing') return; paused = value ?? !paused; blur(); },
    load(data) { paused = false; load(data); },
    setTheme(name) { if (P2D_THEMES[name]) { source = { ...(Array.isArray(source) || typeof source === 'string' ? { rows: p2dRows(source) } : source), theme: name, name: P2D_THEMES[name].label }; load(source); } },
    /** Hold or let go of controls from code: left right down jump dash slash. */
    press(state) { Object.assign(scripted, state); },
    mute(value = true) { sound.mute(value); },
    frame,
    dispose() {
      if (dead) return;
      dead = true; cancelAnimationFrame(raf); sound.close(); observer?.disconnect();
      removeEventListener('keydown', keydown); removeEventListener('keyup', keyup); removeEventListener('blur', blur); removeEventListener('resize', size); document.removeEventListener('visibilitychange', hidden);
      canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('pointermove', moved); canvas.removeEventListener('pointerup', up); canvas.removeEventListener('pointercancel', up);
      chunks = new Map(); back = null; sky = null; parts = []; if (own) canvas.remove();
    },
  };

  addEventListener('keydown', keydown); addEventListener('keyup', keyup); addEventListener('blur', blur); addEventListener('resize', size); document.addEventListener('visibilitychange', hidden);
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('pointermove', moved); canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
  const observer = globalThis.ResizeObserver ? new ResizeObserver(size) : null;
  size(); observer?.observe(canvas);
  load(opts.level);
  if (opts.auto !== false) { last = performance.now(); render(0); raf = requestAnimationFrame(loop); } else { cover = false; render(0); cover = true; }
  return api;
}

function p2dRows(data) { return typeof data === 'string' ? data.replace(/^\n+|\n+$/g, '').split('\n') : data; }

export { sideScroller };
export { p2dLevel, p2dParse, p2dWorld, p2dStep, P2D_THEMES, P2D_FEEL };

export { p2dRevive, p2dPose, P2D_TILE };
