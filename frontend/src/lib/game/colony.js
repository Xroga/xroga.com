/*
 * A whole real-time strategy game where ants are the army, in one call: a miniature world of giant grass, leaves,
 * pebbles, mushrooms, dew and water seen from above; workers that gather food and resin; nest, brood chamber,
 * barracks, beetle den and thorn tower; soldiers, acid spitters and horned beetles; an enemy that gathers, expands and
 * attacks; fog of war, box selection, right-click orders, build menu, minimap, win and lose, touch, and its own sound.
 * All art and sound is made by this file. three.js is handed in.
 *
 * const war = colonyWar(THREE, { seed: 7, faction: 'red', difficulty: 'normal' });
 * war.state.winner  // null, 0 (the player) or 1;   war.restart(seed);   war.dispose();   await war.ready;
 *
 * The top half is the rules with no drawing, so they can be tested: colonyGame, colonyStep, colonyFlow, ...
 */

/* ------------------------------------------------------------------ rules ------------------------------------- */

const COLONY_HALF_X = 64, COLONY_HALF_Z = 48, COLONY_CELL = 2, COLONY_COLS = 64, COLONY_ROWS = 48, COLONY_POP_MAX = 70;

const COLONY_UNITS = {
  worker: { name: 'Worker', food: 50, resin: 0, time: 8, pop: 1, hp: 40, speed: 6.2, damage: 3, every: 1, range: 0.6, radius: 0.7, sight: 14, size: 0.95, from: 'nest' },
  soldier: { name: 'Soldier', food: 60, resin: 10, time: 10, pop: 1, hp: 110, speed: 6, damage: 12, every: 0.9, range: 0.8, radius: 0.9, sight: 16, size: 1.3, from: 'barracks' },
  spitter: { name: 'Acid spitter', food: 50, resin: 35, time: 12, pop: 1, hp: 60, speed: 5.6, damage: 13, every: 1.5, range: 10, radius: 0.8, sight: 17, size: 1.1, from: 'barracks' },
  beetle: { name: 'Horn beetle', food: 140, resin: 80, time: 22, pop: 3, hp: 420, speed: 3.9, damage: 34, every: 1.6, range: 1.2, radius: 1.6, sight: 15, size: 2.1, from: 'den', siege: 1.8 },
};

const COLONY_BUILDINGS = {
  nest: { name: 'Queen nest', food: 250, resin: 60, time: 40, hp: 1400, radius: 4, sight: 22, supply: 12 },
  chamber: { name: 'Brood chamber', food: 80, resin: 0, time: 14, hp: 350, radius: 2.4, sight: 12, supply: 8 },
  barracks: { name: 'War chamber', food: 120, resin: 30, time: 20, hp: 650, radius: 3, sight: 14, supply: 0 },
  den: { name: 'Beetle den', food: 140, resin: 90, time: 26, hp: 750, radius: 3.2, sight: 14, supply: 0 },
  tower: { name: 'Thorn tower', food: 60, resin: 50, time: 16, hp: 420, radius: 1.7, sight: 20, supply: 0, damage: 15, every: 1.2, range: 13 },
};

const COLONY_LEVELS = [
  { name: 'easy', workers: 8, firstWave: 260, wave: 4, grow: 1, income: 0.75, towers: 1 },
  { name: 'normal', workers: 12, firstWave: 190, wave: 6, grow: 2, income: 1, towers: 2 },
  { name: 'hard', workers: 16, firstWave: 130, wave: 8, grow: 3, income: 1.3, towers: 3 },
];

const colonyClamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** The same list of numbers from 0 to 1 every time for a seed. */
function colonyRandom(seed = 1) {
  let a = (Math.floor(seed) * 2654435761 + 12345) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function colonyCellOf(x, z) {
  return colonyClamp(Math.floor((z + COLONY_HALF_Z) / COLONY_CELL), 0, COLONY_ROWS - 1) * COLONY_COLS
    + colonyClamp(Math.floor((x + COLONY_HALF_X) / COLONY_CELL), 0, COLONY_COLS - 1);
}

const colonyCellX = (i) => (i % COLONY_COLS) * COLONY_CELL - COLONY_HALF_X + COLONY_CELL / 2;
const colonyCellZ = (i) => Math.floor(i / COLONY_COLS) * COLONY_CELL - COLONY_HALF_Z + COLONY_CELL / 2;

/** Which cells are filled by water, stones, mushrooms and buildings. */
function colonyGrid(obstacles = [], buildings = []) {
  const blocked = new Uint8Array(COLONY_COLS * COLONY_ROWS);
  for (const list of [obstacles, buildings]) for (const o of list) {
    const r = o.r ?? COLONY_BUILDINGS[o.type].radius;
    for (let i = 0; i < blocked.length; i += 1) {
      if (Math.hypot(colonyCellX(i) - o.x, colonyCellZ(i) - o.z) < r + 0.25) blocked[i] = 1;
    }
  }
  return blocked;
}

const COLONY_STEPS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];

/** How far every cell is from the goal, walking round what is in the way (Dijkstra; no cutting of corners). */
function colonyFlow(blocked, x, z, radius = 0) {
  const cost = new Float32Array(COLONY_COLS * COLONY_ROWS).fill(Infinity), heap = [];
  const push = (i, c) => {
    cost[i] = c;
    let k = heap.length; heap.push([c, i]);
    while (k > 0) { const up = (k - 1) >> 1; if (heap[up][0] <= c) break; heap[k] = heap[up]; k = up; }
    heap[k] = [c, i];
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      let k = 0;
      for (;;) {
        let low = k * 2 + 1;
        if (low >= heap.length) break;
        if (low + 1 < heap.length && heap[low + 1][0] < heap[low][0]) low += 1;
        if (heap[low][0] >= last[0]) break;
        heap[k] = heap[low]; k = low;
      }
      heap[k] = last;
    }
    return top;
  };
  push(colonyCellOf(x, z), 0);
  if (radius > 0) for (let i = 0; i < cost.length; i += 1) if (Math.hypot(colonyCellX(i) - x, colonyCellZ(i) - z) < radius + 0.3) push(i, 0);
  while (heap.length) {
    const [c, i] = pop();
    if (c > cost[i]) continue;
    const cx = i % COLONY_COLS, cz = (i - cx) / COLONY_COLS;
    for (const [dx, dz, step] of COLONY_STEPS) {
      const nx = cx + dx, nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= COLONY_COLS || nz >= COLONY_ROWS) continue;
      const n = nz * COLONY_COLS + nx;
      if (blocked[n] || (dx && dz && (blocked[cz * COLONY_COLS + nx] || blocked[nz * COLONY_COLS + cx]))) continue;
      if (c + step < cost[n] - 1e-4) push(n, c + step);
    }
  }
  return cost;
}

/** Whether a straight walk between two points stays clear of filled cells. */
function colonyClear(blocked, ax, az, bx, bz, wide = 0.6) {
  const dx = bx - ax, dz = bz - az, long = Math.hypot(dx, dz), steps = Math.ceil(long / 0.8);
  const sx = long ? (-dz / long) * wide : 0, sz = long ? (dx / long) * wide : 0;
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps, x = ax + dx * t, z = az + dz * t;
    if (blocked[colonyCellOf(x + sx, z + sz)] || blocked[colonyCellOf(x - sx, z - sz)]) return false;
  }
  return true;
}

/** The next point to walk to on the way down a flow field: the furthest of the next few cells that is in sight. */
function colonyNext(blocked, cost, x, z) {
  let at = colonyCellOf(x, z), best = null;
  for (let hop = 0; hop < 5; hop += 1) {
    const cx = at % COLONY_COLS, cz = (at - cx) / COLONY_COLS;
    let low = cost[at], next = -1;
    for (const [dx, dz] of COLONY_STEPS) {
      const nx = cx + dx, nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= COLONY_COLS || nz >= COLONY_ROWS) continue;
      if (dx && dz && (blocked[cz * COLONY_COLS + nx] || blocked[nz * COLONY_COLS + cx])) continue;
      const n = nz * COLONY_COLS + nx;
      if (cost[n] < low) { low = cost[n]; next = n; }
    }
    if (next < 0) break;
    at = next;
    const px = colonyCellX(at), pz = colonyCellZ(at);
    if (best && !colonyClear(blocked, x, z, px, pz, 0.7)) break;
    best = [px, pz];
  }
  return best;
}

/** Places around a point where a group can stand without piling up: a sunflower of slots. */
function colonySlots(count, x, z, gap = 2) {
  const out = [];
  for (let i = 0; i < count; i += 1) {
    const r = gap * 0.75 * Math.sqrt(i), a = i * 2.39996;
    out.push([x + Math.cos(a) * r, z + Math.sin(a) * r]);
  }
  return out;
}

/** The land: stones, mushrooms and ponds, mirrored through the middle so both sides are even, and what to gather. */
function colonyMap(seed = 1) {
  const luck = colonyRandom(seed), obstacles = [], resources = [];
  const starts = [{ x: -47, z: 31 }, { x: 47, z: -31 }];
  const both = (list, item) => { list.push(item, { ...item, x: -item.x, z: -item.z }); };
  // Two ponds beside the middle, leaving a middle road and two side roads.
  const lean = luck() * 6 - 3;
  for (const [x, z, r] of [[-17 + lean, -9, 7.5], [-22 + lean, -13, 5.5], [-11 + lean, -11, 4.5]]) both(obstacles, { kind: 'water', x, z, r });
  both(resources, { kind: 'food', x: -52, z: 17, amount: 1500 });
  both(resources, { kind: 'resin', x: -30, z: 37, amount: 900 });
  both(resources, { kind: 'food', x: -46, z: -24, amount: 1800 });
  both(resources, { kind: 'resin', x: -55, z: -36, amount: 900 });
  both(resources, { kind: 'food', x: -5 + lean, z: 8, amount: 1200 });
  const free = (x, z, r) => starts.every((s) => Math.hypot(x - s.x, z - s.z) > r + 15)
    && resources.every((s) => Math.hypot(x - s.x, z - s.z) > r + 6)
    && obstacles.every((s) => Math.hypot(x - s.x, z - s.z) > r + s.r + 5);
  for (let tries = 0, made = 0; tries < 900 && made < 15; tries += 1) {
    const x = luck() * 118 - 59, z = luck() * 86 - 43, kind = luck() < 0.6 ? 'pebble' : 'mushroom';
    const r = kind === 'pebble' ? 1.8 + luck() * 2.6 : 1.5 + luck() * 1.2;
    if (!free(x, z, r) || !free(-x, -z, r) || Math.hypot(x, z) < r + 3) continue;
    both(obstacles, { kind, x, z, r });
    made += 1;
  }
  return { seed, obstacles, resources, starts };
}

function colonyEmit(state, type, x, z, more) {
  if (state.events.length < 200) state.events.push({ type, x, z, ...more });
}

function colonyRegrid(state) {
  state.blocked = colonyGrid(state.map.obstacles, state.buildings);
  state.flows.clear();
}

function colonyUnit(state, type, team, x, z) {
  const kind = COLONY_UNITS[type];
  const unit = { id: state.nextId++, kind: 'unit', type, team, x, z, face: team ? -0.8 : 2.3, speed: 0, gait: (state.nextId * 1.7) % 6.28, hp: kind.hp, max: kind.hp, radius: kind.radius, order: null, cooldown: 0, carry: null, work: 0, stuck: 0, best: Infinity, hit: 0, strike: 0 };
  state.units.push(unit); state.byId.set(unit.id, unit);
  return unit;
}

function colonyBuilding(state, type, team, x, z, built = 1) {
  const kind = COLONY_BUILDINGS[type];
  const b = { id: state.nextId++, kind: 'building', type, team, x, z, radius: kind.radius, hp: built >= 1 ? kind.hp : kind.hp * 0.15, max: kind.hp, built, queue: [], rally: null, cooldown: 0, hit: 0 };
  state.buildings.push(b); state.byId.set(b.id, b);
  colonyRegrid(state);
  return b;
}

/**
 * A new war: colonyGame({ seed, difficulty: 'easy' | 'normal' | 'hard' }). Team 0 is the player, team 1 the computer.
 * With { duel: true } the computer plays both sides.
 */
function colonyGame({ seed = 1, difficulty = 'normal', duel = false } = {}) {
  const level = typeof difficulty === 'number' ? colonyClamp(Math.round(difficulty), 0, 2) : Math.max(0, ['easy', 'normal', 'hard'].indexOf(difficulty === 'medium' ? 'normal' : difficulty));
  const map = colonyMap(seed), cells = COLONY_COLS * COLONY_ROWS;
  const state = {
    seed, level, map, time: 0, winner: null, nextId: 1, units: [], buildings: [], shots: [], events: [], byId: new Map(), flows: new Map(), blocked: null,
    resources: [], luck: colonyRandom(seed + 99), seen: new Uint8Array(cells), vision: new Uint8Array(cells), visionClock: 0,
    teams: [0, 1].map((t) => ({ food: 220, resin: 60, ai: t === 1 || duel, clock: t * 0.5, waves: 0, kills: 0, lost: 0, attacked: -99 })),
  };
  for (const r of map.resources) { const made = { id: state.nextId++, ...r, max: r.amount, radius: r.kind === 'food' ? 2 : 1.7 }; state.resources.push(made); state.byId.set(made.id, made); }
  map.starts.forEach((s, team) => {
    colonyBuilding(state, 'nest', team, s.x, s.z);
    const inward = team ? -1 : 1;
    for (let i = 0; i < 5; i += 1) {
      const u = colonyUnit(state, 'worker', team, s.x - inward * (5 - i * 0.4), s.z - inward * (2 + i * 1.5));
      colonyGatherOrder(state, u, colonyNearResource(state, u.x, u.z, i < 4 ? 'food' : 'resin'));
    }
    for (let i = 0; i < 3; i += 1) colonyUnit(state, 'soldier', team, s.x + inward * (6 + i * 0.6), s.z - inward * (3 + i * 2.2));
  });
  colonyVision(state);
  return state;
}

function colonyPopulation(state, team) {
  let used = 0, cap = 0;
  for (const u of state.units) if (u.team === team) used += COLONY_UNITS[u.type].pop;
  for (const b of state.buildings) {
    if (b.team !== team) continue;
    if (b.built >= 1) cap += COLONY_BUILDINGS[b.type].supply;
    for (const q of b.queue) used += COLONY_UNITS[q.type].pop;
  }
  return { used, cap: Math.min(COLONY_POP_MAX, cap) };
}

function colonyNearResource(state, x, z, kind) {
  let best = null, low = Infinity;
  for (const r of state.resources) {
    if (r.amount <= 0 || (kind && r.kind !== kind)) continue;
    const d = Math.hypot(r.x - x, r.z - z);
    if (d < low) { low = d; best = r; }
  }
  return best;
}

function colonySetOrder(unit, order) { unit.order = order; unit.stuck = 0; unit.best = Infinity; unit.work = 0; }

function colonyGatherOrder(state, unit, resource) {
  if (!resource || unit.type !== 'worker') return false;
  colonySetOrder(unit, { kind: 'gather', target: resource.id, x: resource.x, z: resource.z });
  return true;
}

/**
 * What a right click means: colonyOrder(state, ids, { x, z, target, force }). On an enemy it attacks, on food or
 * resin workers gather, on an unfinished building of their own they build, on the ground the army fights its way
 * there (force: true only walks).
 */
function colonyOrder(state, ids, { x, z, target = null, force = false } = {}) {
  const units = ids.map((id) => state.byId.get(id)).filter((u) => u && u.kind === 'unit' && u.hp > 0);
  const thing = target === null ? null : state.byId.get(target);
  if (thing) { x = thing.x; z = thing.z; }
  const walkers = [];
  for (const u of units) {
    if (thing && thing.team !== undefined && thing.team !== u.team) colonySetOrder(u, { kind: 'attack', target: thing.id, x, z });
    else if (thing && thing.amount > 0 && u.type === 'worker') colonyGatherOrder(state, u, thing);
    else if (thing && thing.kind === 'building' && thing.team === u.team && u.type === 'worker' && thing.built < 1) colonySetOrder(u, { kind: 'build', target: thing.id, x, z });
    else if (thing && thing.kind === 'building' && thing.type === 'nest' && thing.team === u.team && u.carry) colonySetOrder(u, { kind: 'return', x, z, again: null });
    else walkers.push(u);
  }
  if (!walkers.length) return units.length;
  // Each walker keeps its side of the group, so paths do not cross.
  const cx = walkers.reduce((s, u) => s + u.x, 0) / walkers.length, cz = walkers.reduce((s, u) => s + u.z, 0) / walkers.length;
  const gap = Math.max(...walkers.map((u) => u.radius)) * 2.1;
  const slots = colonySlots(walkers.length, x, z, gap).map(([sx, sz]) => (state.blocked[colonyCellOf(sx, sz)] ? [x, z] : [colonyClamp(sx, 1 - COLONY_HALF_X, COLONY_HALF_X - 1), colonyClamp(sz, 1 - COLONY_HALF_Z, COLONY_HALF_Z - 1)]));
  const key = (px, pz) => (px - x) * (z - cz) - (pz - z) * (x - cx);
  slots.sort((a, b) => key(a[0], a[1]) - key(b[0], b[1]));
  walkers.map((u) => [u, (u.x - cx) * (z - cz) - (u.z - cz) * (x - cx)]).sort((a, b) => a[1] - b[1]).forEach(([u], i) => {
    const fights = !force && u.type !== 'worker';
    colonySetOrder(u, { kind: fights ? 'attackmove' : 'move', x: slots[i][0], z: slots[i][1], gx: x, gz: z, spread: walkers.length });
  });
  return units.length;
}

/** Whether a building may stand here: on the map, clear of water, stones, other buildings and food. */
function colonyCanPlace(state, type, x, z, team = 0) {
  const r = COLONY_BUILDINGS[type].radius;
  if (Math.abs(x) > COLONY_HALF_X - r - 1 || Math.abs(z) > COLONY_HALF_Z - r - 1) return false;
  if (state.map.obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r + 0.6)) return false;
  if (state.buildings.some((o) => Math.hypot(o.x - x, o.z - z) < o.radius + r + 1.2)) return false;
  if (state.resources.some((o) => o.amount > 0 && Math.hypot(o.x - x, o.z - z) < o.radius + r + 1.6)) return false;
  return team !== 0 || !!state.seen[colonyCellOf(x, z)] || state.teams[0].ai;
}

/** colonyBuild(state, team, type, x, z, workerIds): pays, lays the foundation and sends the workers. */
function colonyBuild(state, team, type, x, z, workerIds = []) {
  const kind = COLONY_BUILDINGS[type], purse = state.teams[team];
  if (!kind || purse.food < kind.food || purse.resin < kind.resin || !colonyCanPlace(state, type, x, z, team)) return null;
  purse.food -= kind.food; purse.resin -= kind.resin;
  const b = colonyBuilding(state, type, team, x, z, 0.001);
  let workers = workerIds.map((id) => state.byId.get(id)).filter((u) => u && u.type === 'worker' && u.team === team);
  if (!workers.length) workers = state.units.filter((u) => u.team === team && u.type === 'worker').sort((a, c) => Math.hypot(a.x - x, a.z - z) - Math.hypot(c.x - x, c.z - z)).slice(0, 1);
  for (const u of workers) colonySetOrder(u, { kind: 'build', target: b.id, x, z });
  colonyEmit(state, 'place', x, z, { team });
  return b;
}

/** colonyTrain(state, buildingId, type): pays and queues one; false if it cannot. */
function colonyTrain(state, buildingId, type) {
  const b = state.byId.get(buildingId), kind = COLONY_UNITS[type];
  if (!b || !kind || b.kind !== 'building' || b.type !== kind.from || b.built < 1 || b.queue.length >= 5) return false;
  const purse = state.teams[b.team], pop = colonyPopulation(state, b.team);
  if (purse.food < kind.food || purse.resin < kind.resin || pop.used + kind.pop > pop.cap) return false;
  purse.food -= kind.food; purse.resin -= kind.resin;
  b.queue.push({ type, left: kind.time });
  return true;
}

function colonyHurt(state, target, amount, from) {
  if (!target || target.hp <= 0) return;
  target.hp -= amount; target.hit = 0.18;
  const purse = state.teams[target.team];
  if (from && state.time - purse.attacked > 12 && target.team === 0) colonyEmit(state, 'alarm', target.x, target.z, { team: target.team });
  purse.attacked = state.time; purse.threat = [target.x, target.z];
  // Fight back when not busy with anything that matters more.
  if (target.kind === 'unit' && from && target.type !== 'worker' && (!target.order || target.order.kind === 'attackmove') && !target.order?.foe) {
    if (target.order) target.order.foe = from.id;
    else colonySetOrder(target, { kind: 'attackmove', x: target.x, z: target.z, gx: target.x, gz: target.z, foe: from.id });
  }
  if (target.hp <= 0) {
    state.teams[target.team].lost += 1; state.teams[1 - target.team].kills += 1;
    colonyEmit(state, target.kind === 'unit' ? 'death' : 'collapse', target.x, target.z, { team: target.team, what: target.type, face: target.face });
    state.byId.delete(target.id);
    if (target.kind === 'building') { state.buildings.splice(state.buildings.indexOf(target), 1); colonyRegrid(state); }
  }
}

function colonyFlowTo(state, x, z, radius) {
  const key = colonyCellOf(x, z) * 32 + Math.round(radius * 4);
  let flow = state.flows.get(key);
  if (!flow) {
    if (state.flows.size > 48) state.flows.delete(state.flows.keys().next().value);
    flow = colonyFlow(state.blocked, x, z, radius);
    state.flows.set(key, flow);
  }
  return flow;
}

/* Walk towards a point, round obstacles. True once within `near` of it. */
function colonyWalk(state, u, dt, x, z, near, radius = 0) {
  const far = Math.hypot(x - u.x, z - u.z);
  if (far <= near) { u.speed = Math.max(0, u.speed - dt * 30); return true; }
  let px = x, pz = z;
  if (radius > 0 || !colonyClear(state.blocked, u.x, u.z, x, z, 0.7)) {
    const next = colonyNext(state.blocked, colonyFlowTo(state, x, z, radius), u.x, u.z);
    if (next) [px, pz] = next;
  }
  const want = Math.atan2(px - u.x, pz - u.z), turn = Math.atan2(Math.sin(want - u.face), Math.cos(want - u.face));
  u.face += colonyClamp(turn, -dt * 11, dt * 11);
  const top = COLONY_UNITS[u.type].speed * (u.carry ? 0.88 : 1) * (Math.abs(turn) > 1.6 ? 0.25 : 1);
  u.speed = Math.min(top, u.speed + dt * 30);
  const step = Math.min(far, u.speed * dt), heading = Math.abs(turn) < 0.5 ? want : u.face;
  const nx = u.x + Math.sin(heading) * step, nz = u.z + Math.cos(heading) * step;
  colonyShift(state, u, nx - u.x, nz - u.z);
  u.gait += (step * 5.2) / COLONY_UNITS[u.type].size;
  return false;
}

/* Move by a small amount without entering a filled cell: slide along it instead. */
function colonyShift(state, u, dx, dz) {
  const free = (x, z) => !state.blocked[colonyCellOf(x, z)];
  const x = colonyClamp(u.x + dx, 0.6 - COLONY_HALF_X, COLONY_HALF_X - 0.6), z = colonyClamp(u.z + dz, 0.6 - COLONY_HALF_Z, COLONY_HALF_Z - 0.6);
  if (free(x, z) || !free(u.x, u.z)) { u.x = x; u.z = z; } else if (free(x, u.z)) u.x = x; else if (free(u.x, z)) u.z = z;
}

/** Push overlapping ants apart, using buckets so a large army stays cheap. */
function colonySeparate(state, dt) {
  const buckets = new Map(), size = 4;
  for (const u of state.units) {
    const key = Math.floor(u.x / size) * 1000 + Math.floor(u.z / size);
    let list = buckets.get(key);
    if (!list) buckets.set(key, (list = []));
    list.push(u);
  }
  const busy = (u) => u.order && (u.order.kind === 'gather' || u.order.kind === 'return');
  for (const a of state.units) {
    const bx = Math.floor(a.x / size), bz = Math.floor(a.z / size);
    for (let i = -1; i <= 1; i += 1) for (let j = -1; j <= 1; j += 1) {
      for (const b of buckets.get((bx + i) * 1000 + bz + j) || []) {
        if (b.id <= a.id) continue;
        let dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
        // Workers on their rounds walk past each other.
        const need = (a.radius + b.radius) * (busy(a) && busy(b) ? 0.45 : 0.95);
        if (d >= need) continue;
        if (d < 1e-4) { dx = Math.cos(a.id); dz = Math.sin(a.id); d = 1; }
        const push = Math.min(need - d, dt * 7) / d, heavy = (b.radius * b.radius) / (a.radius * a.radius + b.radius * b.radius);
        colonyShift(state, a, -dx * push * heavy, -dz * push * heavy);
        colonyShift(state, b, dx * push * (1 - heavy), dz * push * (1 - heavy));
      }
    }
  }
}

const colonyGap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) - (b.kind === 'building' ? b.radius : b.radius || 0);

/* The nearest enemy within reach; units before buildings. */
function colonyFoe(state, u, reach) {
  let best = null, low = reach;
  for (const o of state.units) {
    if (o.team === u.team || o.hp <= 0) continue;
    const d = colonyGap(u, o);
    if (d < low) { low = d; best = o; }
  }
  if (best) return best;
  for (const o of state.buildings) {
    if (o.team === u.team) continue;
    const d = colonyGap(u, o);
    if (d < low) { low = d; best = o; }
  }
  return best;
}

function colonyStrike(state, u, target, dt) {
  const kind = COLONY_UNITS[u.type], reach = kind.range + u.radius * 0.5;
  if (colonyGap(u, target) > reach) {
    const solid = target.kind === 'building';
    colonyWalk(state, u, dt, target.x, target.z, 0.3, solid ? target.radius : 0);
    return;
  }
  u.speed = 0;
  const want = Math.atan2(target.x - u.x, target.z - u.z);
  u.face += colonyClamp(Math.atan2(Math.sin(want - u.face), Math.cos(want - u.face)), -dt * 12, dt * 12);
  if (u.cooldown > 0) return;
  u.cooldown = kind.every; u.strike = 0.3;
  const harm = kind.damage * (target.kind === 'building' ? kind.siege || 1 : 1);
  if (u.type === 'spitter') {
    state.shots.push({ x: u.x, z: u.z, y: 1.4, sx: u.x, sz: u.z, target: target.id, tx: target.x, tz: target.z, t: 0, long: Math.max(0.2, Math.hypot(target.x - u.x, target.z - u.z) / 24), damage: harm, from: u.id });
    colonyEmit(state, 'spit', u.x, u.z, { team: u.team });
  } else {
    colonyEmit(state, 'bite', target.x, target.z, { heavy: u.type === 'beetle' });
    colonyHurt(state, target, harm, u);
  }
}

function colonyWorkerStep(state, u, dt, o) {
  const target = o.target === undefined ? null : state.byId.get(o.target);
  if (o.kind === 'gather') {
    if (u.carry && (u.carry.amount >= 8 || u.carry.kind !== target?.kind)) { colonySetOrder(u, { kind: 'return', again: o.target, x: o.x, z: o.z }); return; }
    if (!target || target.amount <= 0) {
      const next = colonyNearResource(state, u.x, u.z, target?.kind);
      if (next && Math.hypot(next.x - u.x, next.z - u.z) < 36) colonyGatherOrder(state, u, next);
      else if (u.carry) colonySetOrder(u, { kind: 'return', again: null, x: u.x, z: u.z });
      else u.order = null;
      return;
    }
    if (colonyWalk(state, u, dt, target.x, target.z, target.radius + u.radius + 0.5)) {
      u.face = Math.atan2(target.x - u.x, target.z - u.z);
      u.work += dt; u.strike = 0.15;
      if (u.work >= 2.2) {
        const take = Math.min(8, target.amount);
        target.amount -= take; u.carry = { kind: target.kind, amount: take }; u.work = 0;
        colonyEmit(state, 'gather', u.x, u.z, { team: u.team });
        colonySetOrder(u, { kind: 'return', again: o.target, x: o.x, z: o.z });
      }
    }
  } else if (o.kind === 'return') {
    let home = null, low = Infinity;
    for (const b of state.buildings) if (b.team === u.team && b.type === 'nest' && b.built >= 1) { const d = Math.hypot(b.x - u.x, b.z - u.z); if (d < low) { low = d; home = b; } }
    if (!home) { u.speed = 0; return; }
    if (colonyGap(u, home) < 1.3 || colonyWalk(state, u, dt, home.x, home.z, home.radius + 1.2, home.radius)) {
      if (u.carry) {
        const purse = state.teams[u.team];
        purse[u.carry.kind] += u.carry.amount * (purse.ai ? COLONY_LEVELS[state.level].income : 1);
        u.carry = null;
      }
      const again = o.again === null ? null : state.byId.get(o.again);
      const next = again && again.amount > 0 ? again : colonyNearResource(state, u.x, u.z, again?.kind);
      if (o.again === null || !colonyGatherOrder(state, u, next)) u.order = null;
    }
  } else if (o.kind === 'build') {
    if (!target || target.built >= 1) {
      const other = state.buildings.find((b) => b.team === u.team && b.built < 1 && Math.hypot(b.x - u.x, b.z - u.z) < 20);
      if (other) colonySetOrder(u, { kind: 'build', target: other.id, x: other.x, z: other.z });
      else if (!colonyGatherOrder(state, u, colonyNearResource(state, u.x, u.z, 'food'))) u.order = null;
      return;
    }
    if (colonyGap(u, target) < 1.6 || colonyWalk(state, u, dt, target.x, target.z, target.radius + 1.4, target.radius)) {
      u.face = Math.atan2(target.x - u.x, target.z - u.z); u.strike = 0.15; u.speed = 0;
      const kind = COLONY_BUILDINGS[target.type], part = dt / kind.time;
      target.built = Math.min(1, target.built + part);
      target.hp = Math.min(target.max, target.hp + target.max * 0.85 * part);
      if (target.built >= 1) colonyEmit(state, 'built', target.x, target.z, { team: u.team, what: target.type });
    }
  }
}

function colonyUnitStep(state, u, dt) {
  u.cooldown -= dt; u.hit = Math.max(0, u.hit - dt); u.strike = Math.max(0, u.strike - dt);
  const o = u.order, kind = COLONY_UNITS[u.type];
  if (!o) {
    u.speed = 0;
    if (u.type !== 'worker') { const foe = colonyFoe(state, u, kind.sight * 0.7); if (foe) colonySetOrder(u, { kind: 'attackmove', x: u.x, z: u.z, gx: u.x, gz: u.z, foe: foe.id }); }
    return;
  }
  if (o.kind === 'attack') {
    const target = state.byId.get(o.target);
    if (!target) { u.order = null; return; }
    colonyStrike(state, u, target, dt);
  } else if (o.kind === 'attackmove') {
    let foe = o.foe === undefined ? null : state.byId.get(o.foe);
    if (!foe || (foe.kind === 'building' && u.cooldown <= 0) || Math.hypot(foe.x - u.x, foe.z - u.z) > kind.sight * 1.5) {
      o.look = (o.look || 0) - dt;
      if (o.look <= 0 || (o.foe !== undefined && !foe)) { o.look = 0.3; foe = colonyFoe(state, u, kind.sight * 0.75); o.foe = foe?.id; }
    }
    if (foe) colonyStrike(state, u, foe, dt);
    else colonyMoveStep(state, u, dt, o);
  } else if (o.kind === 'move') colonyMoveStep(state, u, dt, o);
  else colonyWorkerStep(state, u, dt, o);
}

/* Walk to a slot; give up gracefully when the crowd will not let it in. */
function colonyMoveStep(state, u, dt, o) {
  const far = Math.hypot(o.x - u.x, o.z - u.z);
  if (far < 0.45) { u.order = null; u.speed = 0; return; }
  if (far < u.best - 0.6) { u.best = far; u.stuck = 0; } else u.stuck += dt;
  if ((u.stuck > 0.9 && far < 3 + Math.sqrt(o.spread || 1) * u.radius) || u.stuck > 12) { u.order = null; u.speed = 0; return; }
  // Far off, the whole group shares one field to the clicked point; near, each takes its own slot.
  const shared = o.gx !== undefined && far > 12 && !colonyClear(state.blocked, u.x, u.z, o.x, o.z, 0.7);
  colonyWalk(state, u, dt, shared ? o.gx : o.x, shared ? o.gz : o.z, 0.4);
}

function colonyShotStep(state, dt) {
  for (let i = state.shots.length - 1; i >= 0; i -= 1) {
    const s = state.shots[i], target = state.byId.get(s.target);
    if (target) { s.tx = target.x; s.tz = target.z; }
    s.t += dt / s.long;
    const t = Math.min(1, s.t);
    s.x = s.sx + (s.tx - s.sx) * t; s.z = s.sz + (s.tz - s.sz) * t; s.y = 1.4 + Math.sin(t * Math.PI) * (s.tower ? 1.5 : 2.6) + (s.tower ? (1 - t) * 3.4 : 0);
    if (s.t >= 1) {
      state.shots.splice(i, 1);
      colonyEmit(state, 'splash', s.x, s.z);
      colonyHurt(state, target, s.damage, state.byId.get(s.from));
    }
  }
}

function colonyBuildingStep(state, b, dt) {
  b.hit = Math.max(0, b.hit - dt); b.cooldown -= dt;
  if (b.built < 1) return;
  const job = b.queue[0];
  if (job) {
    job.left -= dt;
    if (job.left <= 0) {
      b.queue.shift();
      const toward = Math.atan2(-b.x, -b.z);
      let x = b.x, z = b.z;
      for (let i = 0; i < 16; i += 1) {
        const a = toward + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.4;
        x = b.x + Math.sin(a) * (b.radius + 1.6); z = b.z + Math.cos(a) * (b.radius + 1.6);
        if (!state.blocked[colonyCellOf(x, z)]) break;
      }
      const u = colonyUnit(state, job.type, b.team, x, z);
      u.face = Math.atan2(x - b.x, z - b.z);
      colonyEmit(state, 'trained', x, z, { team: b.team, what: job.type });
      if (b.rally) colonyOrder(state, [u.id], b.rally);
      else if (u.type === 'worker') colonyGatherOrder(state, u, colonyNearResource(state, b.x, b.z, state.teams[b.team].resin < state.teams[b.team].food * 0.4 ? 'resin' : 'food'));
      else colonyOrder(state, [u.id], { x: x + Math.sin(u.face) * 3, z: z + Math.cos(u.face) * 3, force: true });
    }
  }
  const kind = COLONY_BUILDINGS[b.type];
  if (kind.damage && b.cooldown <= 0) {
    let foe = null, low = kind.range;
    for (const u of state.units) { if (u.team === b.team) continue; const d = Math.hypot(u.x - b.x, u.z - b.z); if (d < low) { low = d; foe = u; } }
    if (foe) {
      b.cooldown = kind.every;
      state.shots.push({ x: b.x, z: b.z, y: 5, sx: b.x, sz: b.z, target: foe.id, tx: foe.x, tz: foe.z, t: 0, long: Math.max(0.2, low / 26), damage: kind.damage, tower: true });
      colonyEmit(state, 'spit', b.x, b.z, { team: b.team });
    } else b.cooldown = 0.25;
  }
}

/** What each side can see now, and what the player has seen. */
function colonyVision(state) {
  const { vision, seen } = state;
  vision.fill(0);
  const look = (x, z, r) => {
    const c = Math.ceil(r / COLONY_CELL), at = colonyCellOf(x, z), cx = at % COLONY_COLS, cz = (at - cx) / COLONY_COLS;
    for (let j = Math.max(0, cz - c); j <= Math.min(COLONY_ROWS - 1, cz + c); j += 1) {
      for (let i = Math.max(0, cx - c); i <= Math.min(COLONY_COLS - 1, cx + c); i += 1) {
        if ((i - cx) ** 2 + (j - cz) ** 2 <= (r / COLONY_CELL) ** 2) { vision[j * COLONY_COLS + i] = 1; seen[j * COLONY_COLS + i] = 1; }
      }
    }
  };
  for (const u of state.units) if (u.team === 0) look(u.x, u.z, COLONY_UNITS[u.type].sight);
  for (const b of state.buildings) if (b.team === 0) look(b.x, b.z, COLONY_BUILDINGS[b.type].sight);
}

/** Whether the player can see this point now. */
const colonySees = (state, x, z) => !!state.vision[colonyCellOf(x, z)];

/* ------------------------------------------------------------------ the computer's colony -------------------- */

function colonyPlaceNear(state, team, type, x, z, from = 7) {
  for (let ring = from; ring < from + 16; ring += 2) {
    for (let i = 0; i < 12; i += 1) {
      const a = (i / 12) * Math.PI * 2 + ring + Math.atan2(-x, -z), px = x + Math.sin(a) * ring, pz = z + Math.cos(a) * ring;
      if (colonyCanPlace(state, type, px, pz, team)) return [px, pz];
    }
  }
  return null;
}

/** One second of thought: gather, grow, build, expand, defend and attack. It pays for everything like the player. */
function colonyThink(state, team) {
  const me = state.teams[team], level = COLONY_LEVELS[state.level];
  const mine = state.units.filter((u) => u.team === team), workers = mine.filter((u) => u.type === 'worker'), army = mine.filter((u) => u.type !== 'worker');
  const built = state.buildings.filter((b) => b.team === team), have = (type) => built.filter((b) => b.type === type);
  const home = have('nest')[0] || built[0];
  if (!home) return;
  const onResin = workers.filter((u) => state.byId.get(u.order?.target ?? u.order?.again)?.kind === 'resin').length;
  let resinHands = onResin;
  for (const u of workers) {
    if (u.order) continue;
    const kind = resinHands < Math.floor(workers.length * 0.35) ? 'resin' : 'food';
    if (colonyGatherOrder(state, u, colonyNearResource(state, u.x, u.z, kind) || colonyNearResource(state, u.x, u.z))) resinHands += kind === 'resin' ? 1 : 0;
  }
  if (resinHands < Math.floor(workers.length * 0.3)) {
    const u = workers.find((w) => w.order?.kind === 'gather' && state.byId.get(w.order.target)?.kind === 'food' && !w.carry);
    if (u) colonyGatherOrder(state, u, colonyNearResource(state, u.x, u.z, 'resin'));
  }
  // A foundation with nobody on it gets a builder again.
  for (const b of built) if (b.built < 1 && !workers.some((u) => u.order?.target === b.id)) {
    const u = workers.filter((w) => w.order?.kind !== 'build').sort((a, c) => Math.hypot(a.x - b.x, a.z - b.z) - Math.hypot(c.x - b.x, c.z - b.z))[0];
    if (u) colonySetOrder(u, { kind: 'build', target: b.id, x: b.x, z: b.z });
  }
  for (const n of have('nest')) if (n.built >= 1 && n.queue.length === 0 && workers.length < level.workers) colonyTrain(state, n.id, 'worker');
  const pop = colonyPopulation(state, team), pending = built.some((b) => b.built < 1);
  const raise = (type, x = home.x, z = home.z, from = 8) => {
    const spot = colonyPlaceNear(state, team, type, x, z, from);
    return spot ? colonyBuild(state, team, type, spot[0], spot[1]) : null;
  };
  if (!pending) {
    if (pop.cap - pop.used < 4 && pop.cap < COLONY_POP_MAX) raise('chamber');
    else if (!have('barracks').length) raise('barracks');
    else if (have('tower').length < level.towers && state.time > 60 + have('tower').length * 70) raise('tower', home.x * 0.86, home.z * 0.8, 5);
    else if (!have('den').length && state.time > 200 - state.level * 40) raise('den');
    else if (have('barracks').length < 2 && me.food > 350) raise('barracks');
    else if (have('nest').length < 2 && state.time > 220 - state.level * 40) {
      const patch = state.resources.filter((r) => r.kind === 'food' && r.amount > 300 && Math.hypot(r.x - home.x, r.z - home.z) > 25 && !built.some((b) => Math.hypot(r.x - b.x, r.z - b.z) < 18))
        .sort((a, b) => Math.hypot(a.x - home.x, a.z - home.z) - Math.hypot(b.x - home.x, b.z - home.z))[0];
      if (patch) raise('nest', patch.x, patch.z, 8);
    }
  }
  // Keep a little back for the next building before spending everything on soldiers.
  if (have('barracks').length) {
    for (const d of have('den')) if (d.queue.length < 1) colonyTrain(state, d.id, 'beetle');
    for (const b of have('barracks')) if (b.queue.length < 1) {
      const spitters = army.filter((u) => u.type === 'spitter').length;
      if (!colonyTrain(state, b.id, spitters < army.length * 0.4 ? 'spitter' : 'soldier')) colonyTrain(state, b.id, 'soldier');
    }
  }
  const danger = state.units.find((u) => u.team !== team && built.some((b) => Math.hypot(u.x - b.x, u.z - b.z) < 17));
  if (danger) {
    const free = army.filter((u) => !u.order || (u.order.kind === 'attackmove' && !u.order.foe));
    if (free.length) colonyOrder(state, free.map((u) => u.id), { x: danger.x, z: danger.z });
    return;
  }
  const wanted = Math.min(26, level.wave + me.waves * level.grow);
  const ready = army.filter((u) => !u.order);
  if (state.time > level.firstWave && ready.length >= wanted) {
    const aim = state.buildings.filter((b) => b.team !== team).sort((a, b) => Math.hypot(a.x - home.x, a.z - home.z) - Math.hypot(b.x - home.x, b.z - home.z))[0];
    if (aim) { colonyOrder(state, ready.map((u) => u.id), { x: aim.x, z: aim.z }); me.waves += 1; colonyEmit(state, 'wave', home.x, home.z, { team }); }
  }
}

/** Move the war on by dt seconds. */
function colonyStep(state, dt) {
  if (state.winner !== null) return state;
  const step = Math.min(0.05, dt);
  state.time += step;
  state.teams.forEach((t, i) => {
    if (!t.ai) return;
    t.clock -= step;
    if (t.clock <= 0) { t.clock = 1; colonyThink(state, i); }
  });
  for (const b of [...state.buildings]) if (b.hp > 0) colonyBuildingStep(state, b, step);
  for (const u of state.units) if (u.hp > 0) colonyUnitStep(state, u, step);
  colonyShotStep(state, step);
  state.units = state.units.filter((u) => u.hp > 0);
  colonySeparate(state, step);
  state.visionClock -= step;
  if (state.visionClock <= 0) { state.visionClock = 0.2; colonyVision(state); }
  for (const team of [0, 1]) if (!state.buildings.some((b) => b.team === team && b.type === 'nest')) {
    state.winner = 1 - team;
    colonyEmit(state, 'end', 0, 0, { winner: state.winner });
    break;
  }
  return state;
}

/* ------------------------------------------------------------------ art -------------------------------------- */

const COLONY_TEAMS = {
  red: { body: '#c4421f', flag: '#ff6a3c', map: '#ff7a4d', label: 'Red ants' },
  black: { body: '#3a4258', flag: '#6f8dff', map: '#86a4ff', label: 'Black ants' },
  gold: { body: '#d08f1c', flag: '#ffd23c', map: '#ffd95c', label: 'Golden ants' },
};

/* Every material darkens by what the colony can see: one texture, read by world position. */
function colonyFogged(material, fog, sway = 0) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.colonyFog = fog.map; shader.uniforms.colonyTime = fog.time; shader.uniforms.colonySway = { value: sway };
    const bend = sway ? `
      { vec4 colonyAt = vec4(0.0, 0.0, 0.0, 1.0);
        #ifdef USE_INSTANCING
          colonyAt = instanceMatrix * colonyAt;
        #endif
        float colonyHigh = max(position.y, 0.0);
        float colonyWave = sin(colonyTime * 1.3 + colonyAt.x * 0.21 + colonyAt.z * 0.17) + 0.4 * sin(colonyTime * 3.1 + colonyAt.z * 0.5);
        transformed.x += colonyWave * colonyHigh * colonyHigh * colonySway;
        transformed.z += colonyWave * colonyHigh * colonyHigh * colonySway * 0.5; }` : '';
    shader.vertexShader = `uniform float colonyTime;\nuniform float colonySway;\nvarying vec2 colonyWorld;\n${shader.vertexShader}`
      .replace('#include <begin_vertex>', `#include <begin_vertex>${bend}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 colonyW = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            colonyW = instanceMatrix * colonyW;
          #endif
          colonyWorld = (modelMatrix * colonyW).xz; }`);
    shader.fragmentShader = `uniform sampler2D colonyFog;\nvarying vec2 colonyWorld;\n${shader.fragmentShader}`
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        { vec2 colonyUv = (colonyWorld + vec2(${COLONY_HALF_X}.0, ${COLONY_HALF_Z}.0)) / vec2(${COLONY_HALF_X * 2}.0, ${COLONY_HALF_Z * 2}.0);
          float colonyLit = texture2D(colonyFog, colonyUv).r;
          vec2 colonyOut = max(abs(colonyUv - 0.5) - 0.5, 0.0);
          colonyLit = mix(colonyLit, 0.55, clamp(length(colonyOut) * 14.0, 0.0, 1.0));
          float colonyGrey = dot(gl_FragColor.rgb, vec3(0.3, 0.55, 0.15));
          vec3 colonyDim = mix(vec3(colonyGrey), gl_FragColor.rgb, 0.5) * vec3(0.42, 0.52, 0.62);
          vec3 colonyDark = vec3(colonyGrey) * vec3(0.09, 0.15, 0.19) + vec3(0.012, 0.028, 0.036);
          gl_FragColor.rgb = colonyLit < 0.5 ? mix(colonyDark, colonyDim, smoothstep(0.05, 0.5, colonyLit)) : mix(colonyDim, gl_FragColor.rgb, smoothstep(0.5, 0.95, colonyLit)); }`);
  };
  material.customProgramCacheKey = () => `colony${sway ? 'sway' : ''}`;
  return material;
}

/* Join shapes into one, each painted: [geometry, colour or (x, y, z) => colour]. */
function colonyMerge(THREE, parts) {
  const position = [], normal = [], colour = [], tint = new THREE.Color();
  for (const [shape, paint] of parts) {
    const g = shape.index ? shape.toNonIndexed() : shape, p = g.attributes.position, n = g.attributes.normal;
    for (let i = 0; i < p.count; i += 1) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      position.push(x, y, z); normal.push(n.getX(i), n.getY(i), n.getZ(i));
      tint.set(typeof paint === 'function' ? paint(x, y, z) : paint);
      colour.push(tint.r, tint.g, tint.b);
    }
    if (g !== shape) g.dispose();
    shape.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  return out;
}

const colonyShade = (hex, k) => {
  const n = parseInt(hex.slice(1), 16), f = (v) => Math.round(colonyClamp(v * k, 0, 255)).toString(16).padStart(2, '0');
  return `#${f(n >> 16)}${f((n >> 8) & 255)}${f(n & 255)}`;
};

function colonyBall(THREE, rx, ry, rz, x, y, z, detail = 18) {
  const g = new THREE.SphereGeometry(1, detail, Math.max(5, Math.round(detail * 0.65)));
  g.scale(rx, ry, rz); g.translate(x, y, z);
  return g;
}

/* A tapering limb through points. */
function colonyLimb(THREE, points, thick, thin = thick * 0.5, sides = 6) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.2);
  const steps = Math.max(3, points.length * 2 + 1), g = new THREE.TubeGeometry(curve, steps, 1, sides, false), p = g.attributes.position, at = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= steps; i += 1) {
    curve.getPointAt(i / steps, at);
    const r = thick + (thin - thick) * (i / steps);
    for (let k = 0; k <= sides; k += 1) {
      const n = i * (sides + 1) + k;
      v.fromBufferAttribute(p, n).sub(at).setLength(r).add(at);
      p.setXYZ(n, v.x, v.y, v.z);
    }
  }
  return g;
}

/* One leg, from the hip at the origin out along +x: thigh up, shin down, foot along the ground. */
function colonyLeg(THREE) {
  const joint = (x, y, z, r) => [colonyBall(THREE, r, r, r, x, y, z, 6), '#8d8079'];
  return colonyMerge(THREE, [
    [colonyLimb(THREE, [[0, 0, 0], [0.22, 0.17, 0], [0.42, 0.24, 0]], 0.065, 0.052), '#e8ded8'],
    joint(0.42, 0.24, 0, 0.062),
    [colonyLimb(THREE, [[0.42, 0.24, 0], [0.56, -0.02, 0.01], [0.7, -0.31, 0.02]], 0.047, 0.032), '#d6c9c1'],
    joint(0.7, -0.31, 0.02, 0.038),
    [colonyLimb(THREE, [[0.7, -0.31, 0.02], [0.82, -0.37, 0.06], [0.95, -0.38, 0.11]], 0.028, 0.012, 5), '#75665f'],
  ]);
}

/* The body of one kind of ant, facing +z, standing on its legs. White parts take the colony colour. */
function colonyAntBody(THREE, type) {
  const soldier = type === 'soldier', spitter = type === 'spitter', head = soldier ? 1.35 : 1;
  const skin = '#ffffff', dusk = '#9b8f8a', black = '#140d0a';
  const parts = [];
  // Abdomen with plate bands.
  const lift = spitter ? 0.2 : 0;
  const gaster = colonyBall(THREE, 0.34, 0.3, 0.48, 0, 0, 0, 24);
  gaster.rotateX(spitter ? 0.55 : 0.14); gaster.translate(0, 0.45 + lift, -0.64);
  parts.push([gaster, (x, y, z) => (Math.sin((z + y * 0.35) * 26) > 0.74 ? '#fff0c8' : y < 0.36 + lift ? dusk : z < -0.86 ? '#b9aca6' : skin)]);
  parts.push([colonyBall(THREE, 0.1, 0.14, 0.12, 0, 0.42, -0.14, 10), dusk]);
  parts.push([colonyBall(THREE, 0.19, 0.2, 0.24, 0, 0.44, 0.13, 16), skin]);
  parts.push([colonyBall(THREE, 0.15, 0.15, 0.19, 0, 0.41, -0.03, 12), skin]);
  parts.push([colonyBall(THREE, 0.08, 0.08, 0.1, 0, 0.44, 0.36, 8), dusk]);
  const hz = 0.58;
  parts.push([colonyBall(THREE, 0.27 * head, 0.21 * head, 0.26 * head, 0, 0.47, hz, 22), skin]);
  for (const s of [-1, 1]) {
    parts.push([colonyBall(THREE, 0.085, 0.1, 0.11, s * 0.2 * head, 0.54, hz + 0.08 * head, 12), black]);
    parts.push([colonyBall(THREE, 0.022, 0.022, 0.022, s * 0.235 * head, 0.62, hz + 0.13 * head, 6), '#ffffff']);
    // Elbowed antennae.
    parts.push([colonyLimb(THREE, [[s * 0.08, 0.6, hz + 0.2 * head], [s * 0.24, 0.92, hz + 0.3], [s * 0.3, 0.98, hz + 0.36]], 0.03, 0.022, 5), dusk]);
    parts.push([colonyLimb(THREE, [[s * 0.3, 0.98, hz + 0.36], [s * 0.4, 0.86, hz + 0.6], [s * 0.45, 0.68, hz + 0.72]], 0.024, 0.014, 5), dusk]);
    // Jaws: long sickles for soldiers.
    const jaw = soldier ? 0.48 : 0.24;
    parts.push([colonyLimb(THREE, [[s * 0.13 * head, 0.4, hz + 0.2 * head], [s * (0.19 + jaw * 0.25), 0.36, hz + 0.2 * head + jaw * 0.65], [s * 0.03, 0.36, hz + 0.2 * head + jaw]], soldier ? 0.075 : 0.045, 0.008, 6), soldier ? '#5b3a26' : '#6e4a34']);
  }
  if (soldier) for (const s of [-1, 1]) parts.push([colonyLimb(THREE, [[s * 0.12, 0.58, 0.14], [s * 0.2, 0.75, 0.04]], 0.05, 0.004, 6), dusk]);
  if (spitter) parts.push([colonyLimb(THREE, [[0, 0.95, -0.94], [0, 1.12, -0.98], [0, 1.16, -0.82]], 0.075, 0.03, 8), dusk]);
  return colonyMerge(THREE, parts);
}

/* The horned beetle: domed wing cases with a seam, a shield, and a horned head. */
function colonyBeetleBody(THREE) {
  const skin = '#ffffff', dusk = '#77706c', black = '#120c0a';
  const shell = colonyBall(THREE, 0.55, 0.46, 0.68, 0, 0.5, -0.33, 36);
  const parts = [
    [shell, (x, y, z) => (Math.abs(x) < 0.028 ? '#2c2320' : y < 0.36 ? '#534a47' : Math.sin(Math.abs(x) * 44) > 0.86 ? '#b4aaa4' : z > 0.2 ? '#cfc5bf' : skin)],
    [colonyBall(THREE, 0.42, 0.3, 0.3, 0, 0.52, 0.34, 24), skin],
    [colonyBall(THREE, 0.24, 0.2, 0.2, 0, 0.45, 0.66, 16), dusk],
    [colonyLimb(THREE, [[0, 0.5, 0.78], [0, 0.66, 1.08], [0, 1.02, 1.16], [0, 1.28, 0.96]], 0.11, 0.015, 8), '#4a3528'],
    [colonyLimb(THREE, [[0, 0.74, 0.4], [0, 1.0, 0.52], [0, 1.02, 0.7]], 0.08, 0.01, 8), '#4a3528'],
  ];
  for (const s of [-1, 1]) {
    parts.push([colonyBall(THREE, 0.075, 0.075, 0.075, s * 0.2, 0.52, 0.75, 8), black]);
    parts.push([colonyLimb(THREE, [[s * 0.12, 0.45, 0.8], [s * 0.34, 0.6, 0.98], [s * 0.44, 0.52, 1.08]], 0.025, 0.035, 5), dusk]);
  }
  return colonyMerge(THREE, parts);
}

/* A canvas, drawn once. */
function colonyCanvas(w, h, draw) {
  const canvas = globalThis.document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  draw(canvas.getContext('2d'), w, h);
  return canvas;
}

function colonyTexture(THREE, canvas, colour = true) {
  const t = new THREE.CanvasTexture(canvas);
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function colonyNoise(seed, period = 0) {
  const hash = (x, y) => { if (period) { x = ((x % period) + period) % period; y = ((y % period) + period) % period; } let h = Math.imul(x ^ (seed * 374761393), 668265263) ^ Math.imul(y, 2246822519); h = Math.imul(h ^ (h >>> 13), 3266489917); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  return (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y), u = x - ix, v = y - iy, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    const top = hash(ix, iy) + (hash(ix + 1, iy) - hash(ix, iy)) * a, low = hash(ix, iy + 1) + (hash(ix + 1, iy + 1) - hash(ix, iy + 1)) * a;
    return top + (low - top) * b;
  };
}

/* The forest floor, painted: soil, moss, worn trails, damp rings, grit, crumbs of leaf and tiny clover. */
function colonyGroundPicture(map, pad, size) {
  const wide = (COLONY_HALF_X + pad) * 2, deep = (COLONY_HALF_Z + pad) * 2, scale = size / wide;
  return colonyCanvas(size, Math.round(deep * scale), (g, w, h) => {
    const noise = colonyNoise(map.seed + 3), luck = colonyRandom(map.seed + 17);
    const small = colonyCanvas(w / 4, h / 4, (s, sw, sh) => {
      const image = s.createImageData(sw, sh), d = image.data;
      for (let y = 0; y < sh; y += 1) for (let x = 0; x < sw; x += 1) {
        const wx = x / sw * wide, wz = y / sh * deep;
        const a = noise(wx * 0.07, wz * 0.07) * 0.62 + noise(wx * 0.23, wz * 0.23) * 0.27 + noise(wx * 0.9, wz * 0.9) * 0.11;
        const moss = colonyClamp((a - 0.4) * 5.5, 0, 1), dry = noise(wx * 0.11 + 40, wz * 0.11), grain = noise(wx * 2.6, wz * 2.6) - 0.5;
        const soil = [103 + dry * 34, 72 + dry * 24, 44 + dry * 10], green = [48 + dry * 40, 90 + dry * 28, 30];
        for (let k = 0; k < 3; k += 1) d[(y * sw + x) * 4 + k] = soil[k] + (green[k] - soil[k]) * moss + grain * 34;
        d[(y * sw + x) * 4 + 3] = 255;
      }
      s.putImageData(image, 0, 0);
    });
    g.drawImage(small, 0, 0, w, h);
    const px = (x) => (x + COLONY_HALF_X + pad) * scale, pz = (z) => (z + COLONY_HALF_Z + pad) * scale;
    const dot = (x, z, r, style) => { g.fillStyle = style; g.beginPath(); g.arc(x, z, r, 0, 6.3); g.fill(); };
    // Trails worn between the two nests and out to the food.
    const [a, b] = map.starts, trails = [[a, { x: -14, z: 22 }, { x: 14, z: -2 }, b], [a, { x: -50, z: -8 }, { x: -24, z: -30 }, { x: 8, z: -36 }, b], [a, { x: -8, z: 36 }, { x: 24, z: 30 }, { x: 50, z: 8 }, b]];
    for (const [s, c1, c2, e] of trails) {
      for (let i = 0; i <= 520; i += 1) {
        const t = i / 520, u = 1 - t;
        const x = u * u * u * s.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * e.x, z = u * u * u * s.z + 3 * u * u * t * c1.z + 3 * u * t * t * c2.z + t * t * t * e.z;
        for (let k = 0; k < 3; k += 1) dot(px(x + (luck() - 0.5) * 3.6), pz(z + (luck() - 0.5) * 3.6), scale * (0.4 + luck() * 1.3), `rgba(172,132,82,${0.05 + luck() * 0.06})`);
      }
    }
    // Bare worked earth round each nest.
    for (const s of map.starts) {
      const fill = g.createRadialGradient(px(s.x), pz(s.z), scale * 2, px(s.x), pz(s.z), scale * 13);
      fill.addColorStop(0, 'rgba(150,100,60,0.85)'); fill.addColorStop(0.55, 'rgba(142,98,60,0.5)'); fill.addColorStop(1, 'rgba(142,98,60,0)');
      g.fillStyle = fill; g.fillRect(px(s.x) - scale * 14, pz(s.z) - scale * 14, scale * 28, scale * 28);
    }
    // Wet sand round the water.
    const ponds = map.obstacles.filter((o) => o.kind === 'water');
    for (const [grow, style] of [[2.6, 'rgba(150,126,78,0.35)'], [1.5, 'rgba(84,70,44,0.6)'], [0.6, 'rgba(38,44,30,0.9)']]) {
      for (const o of ponds) dot(px(o.x), pz(o.z), (o.r + grow) * scale, style);
    }
    // Shade under stones and caps.
    for (const o of map.obstacles) if (o.kind !== 'water') {
      const fill = g.createRadialGradient(px(o.x), pz(o.z), o.r * scale * 0.5, px(o.x), pz(o.z), o.r * scale * 1.7);
      fill.addColorStop(0, 'rgba(18,20,8,0.7)'); fill.addColorStop(1, 'rgba(18,20,8,0)');
      g.fillStyle = fill; g.fillRect(px(o.x) - o.r * scale * 2, pz(o.z) - o.r * scale * 2, o.r * scale * 4, o.r * scale * 4);
    }
    // Grit, lit from the upper left.
    for (let i = 0; i < 5200; i += 1) {
      const x = luck() * w, z = luck() * h, r = scale * (0.07 + luck() ** 3 * 0.42), tone = 62 + luck() * 92;
      dot(x + r * 0.45, z + r * 0.55, r, 'rgba(25,16,6,0.4)');
      dot(x, z, r, `rgb(${tone + 16},${tone},${tone * 0.76})`);
      dot(x - r * 0.3, z - r * 0.3, r * 0.45, 'rgba(255,244,214,0.3)');
    }
    // Moss tufts, clover and fallen needles.
    for (let i = 0; i < 1500; i += 1) {
      const x = luck() * w, z = luck() * h, wx = x / scale, wz = z / scale;
      if (noise(wx * 0.07, wz * 0.07) * 0.62 + noise(wx * 0.23, wz * 0.23) * 0.27 < 0.42) continue;
      for (let k = 0; k < 16; k += 1) dot(x + (luck() - 0.5) * scale * 2, z + (luck() - 0.5) * scale * 2, scale * (0.08 + luck() * 0.2), `hsl(${70 + luck() * 45},${42 + luck() * 25}%,${18 + luck() * 27}%)`);
      if (luck() < 0.2) {
        const r = scale * (0.3 + luck() * 0.25), turn = luck() * 6;
        for (let k = 0; k < 3; k += 1) dot(x + Math.cos(turn + k * 2.09) * r, z + Math.sin(turn + k * 2.09) * r, r * 0.9, `hsl(${96 + luck() * 20},48%,${30 + luck() * 12}%)`);
        dot(x, z, r * 0.35, 'rgba(210,235,150,0.55)');
      }
    }
    g.lineCap = 'round';
    for (let i = 0; i < 900; i += 1) {
      const x = luck() * w, z = luck() * h, turn = luck() * 6.3, long = scale * (0.6 + luck() * 2);
      g.strokeStyle = `hsla(${28 + luck() * 30},${35 + luck() * 30}%,${28 + luck() * 36}%,0.75)`; g.lineWidth = scale * (0.07 + luck() * 0.09);
      g.beginPath(); g.moveTo(x, z); g.quadraticCurveTo(x + Math.cos(turn) * long * 0.5 + (luck() - 0.5) * long * 0.4, z + Math.sin(turn) * long * 0.5, x + Math.cos(turn) * long, z + Math.sin(turn) * long); g.stroke();
    }
  });
}

function colonyLeafPicture(seed, hue, light) {
  return colonyCanvas(256, 512, (g, w, h) => {
    const luck = colonyRandom(seed), fill = g.createLinearGradient(0, 0, w, h);
    fill.addColorStop(0, `hsl(${hue + 8},56%,${light + 9}%)`); fill.addColorStop(0.55, `hsl(${hue},55%,${light}%)`); fill.addColorStop(1, `hsl(${hue - 16},58%,${light - 6}%)`);
    g.fillStyle = fill; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 1600; i += 1) { g.fillStyle = `hsla(${hue - 30 + luck() * 50},50%,${light - 12 + luck() * 26}%,0.28)`; g.beginPath(); g.arc(luck() * w, luck() * h, 1 + luck() * 5, 0, 6.3); g.fill(); }
    g.lineCap = 'round';
    const vein = (ax, ay, bx, by, wide) => { g.strokeStyle = `hsla(${hue + 6},52%,${light + 24}%,0.75)`; g.lineWidth = wide; g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo((ax + bx) / 2, ay - (ay - by) * 0.28, bx, by); g.stroke(); };
    vein(w / 2, h, w / 2, 0, 9);
    for (let i = 0; i < 9; i += 1) for (const s of [-1, 1]) {
      const y = h * (0.9 - i * 0.095);
      vein(w / 2, y, w / 2 + s * w * 0.48, y - h * 0.13, 4);
      for (let k = 1; k < 4; k += 1) vein(w / 2 + s * w * 0.12 * k, y - h * 0.032 * k, w / 2 + s * w * (0.12 * k + 0.07), y - h * (0.032 * k + 0.06), 1.5);
    }
    for (let i = 0; i < 5; i += 1) { g.fillStyle = 'rgba(112,72,20,0.55)'; g.beginPath(); g.arc(luck() * w, luck() * h, 3 + luck() * 11, 0, 6.3); g.fill(); }
  });
}

/* A leaf lying from the origin towards +z, one long, its edge and tip lifted. */
function colonyLeafShape(THREE) {
  const g = new THREE.PlaneGeometry(1, 1, 10, 20), p = g.attributes.position;
  for (let i = 0; i < p.count; i += 1) {
    const u = p.getX(i) * 2, t = p.getY(i) + 0.5;
    const half = 0.27 * Math.sin(Math.PI * Math.min(0.999, t ** 0.8 * 0.97 + 0.02)) ** 0.85 * (1 + 0.035 * Math.sin(t * 60));
    p.setXYZ(i, u * half + Math.sin(t * 3) * 0.05, 0.085 * u * u * Math.sin(Math.PI * t) + 0.09 * t ** 4 - 0.012 * Math.exp(-u * u * 60), t);
  }
  const index = g.index.array;
  for (let i = 0; i < index.length; i += 3) { const k = index[i + 1]; index[i + 1] = index[i + 2]; index[i + 2] = k; }
  g.computeVertexNormals();
  const n = g.attributes.normal;
  if (n.getY(Math.floor(n.count / 2)) < 0) { for (let i = 0; i < index.length; i += 3) { const k = index[i + 1]; index[i + 1] = index[i + 2]; index[i + 2] = k; } g.computeVertexNormals(); }
  return g;
}

/* A tuft of curved blades, one unit tall. */
function colonyTuft(THREE, seed, blades, spread, wide, arch) {
  const luck = colonyRandom(seed), position = [], colour = [], index = [], tint = new THREE.Color(), steps = 9;
  for (let b = 0; b < blades; b += 1) {
    const turn = luck() * 6.283, out = [Math.cos(turn), Math.sin(turn)], side = [-out[1], out[0]];
    const high = 0.55 + luck() * 0.45, lean = arch * (0.4 + luck() * 0.9), w = wide * (0.7 + luck() * 0.6), base = [(luck() - 0.5) * spread, (luck() - 0.5) * spread];
    const hue = 0.2 + luck() * 0.09, sat = 0.55 + luck() * 0.2, from = position.length / 3;
    for (let i = 0; i <= steps; i += 1) {
      const t = i / steps, reach = lean * t * t, y = high * (t - lean * 0.45 * t ** 3), half = (w / 2) * (1 - t ** 2.2) + 0.002;
      // Three across, so the blade has a fold down its middle.
      for (const k of [-1, 0, 1]) {
        position.push(base[0] + out[0] * (reach + (k ? 0 : -half * 0.55)) + side[0] * half * k, y, base[1] + out[1] * (reach + (k ? 0 : -half * 0.55)) + side[1] * half * k);
        tint.setHSL(hue - t * 0.02 + (k ? 0 : 0.015), sat, 0.1 + t * 0.34 + (k ? 0 : 0.06));
        colour.push(tint.r, tint.g, tint.b);
      }
      if (i) for (let k = 0; k < 2; k += 1) { const a = from + (i - 1) * 3 + k; index.push(a, a + 1, a + 3, a + 1, a + 4, a + 3); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  g.setIndex(index); g.computeVertexNormals();
  return g;
}

/* A lumpy stone of radius 1, mossy on top. */
function colonyStone(THREE, seed, detail = 7) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, noise = colonyNoise(seed), v = new THREE.Vector3(), colour = [], tint = new THREE.Color(), moss = new THREE.Color();
  for (let i = 0; i < p.count; i += 1) {
    v.fromBufferAttribute(p, i);
    const bump = noise(v.x * 1.7 + 9, v.y * 1.7 + v.z * 1.3) * 0.34 + noise(v.z * 4 + 3, v.x * 4 - v.y * 3) * 0.1;
    const fine = noise(v.x * 9 + v.y * 5, v.z * 9);
    v.multiplyScalar(0.77 + bump + fine * 0.025);
    p.setXYZ(i, v.x, v.y * 0.66, v.z);
    tint.setHSL(0.07 + noise(v.x * 2, v.z * 2) * 0.05, 0.14, 0.17 + noise(v.x * 3.1 + 5, v.z * 3.1) * 0.2 + (fine - 0.5) * 0.16);
    const green = colonyClamp((v.y * 0.66 + noise(v.x * 3, v.z * 3 + 7) - 0.72) * 2.6, 0, 1);
    moss.setHSL(0.22 + fine * 0.05, 0.66, 0.06 + fine * 0.17);
    tint.lerp(moss, green);
    colour.push(tint.r, tint.g, tint.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  return colonySmooth(THREE, g);
}

/* Normals shared between faces that meet, so a surface reads round and not cut. */
function colonySmooth(THREE, g) {
  g.computeVertexNormals();
  const p = g.attributes.position, n = g.attributes.normal, sums = new Map();
  const key = (i) => `${Math.round(p.getX(i) * 300)},${Math.round(p.getY(i) * 300)},${Math.round(p.getZ(i) * 300)}`;
  for (let i = 0; i < p.count; i += 1) {
    const k = key(i), sum = sums.get(k) || [0, 0, 0];
    sum[0] += n.getX(i); sum[1] += n.getY(i); sum[2] += n.getZ(i); sums.set(k, sum);
  }
  for (let i = 0; i < p.count; i += 1) {
    const [x, y, z] = sums.get(key(i)), long = Math.hypot(x, y, z) || 1;
    n.setXYZ(i, x / long, y / long, z / long);
  }
  return g;
}

/* A mushroom with a cap of radius 1: stem, gills and dotted dome. */
function colonyShroom(THREE, seed, hue) {
  const luck = colonyRandom(seed);
  const turn = (profile, sides) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides);
  const cap = turn([[1, 1.3], [1.02, 1.4], [0.94, 1.62], [0.74, 1.87], [0.46, 2.04], [0.2, 2.11], [0.001, 2.13]], 40);
  const gills = turn([[0.28, 1.52], [0.7, 1.38], [1, 1.3]], 72);
  const gn = gills.attributes.normal;
  for (let i = 0; i < gn.count; i += 1) gn.setXYZ(i, gn.getX(i), -Math.abs(gn.getY(i)), gn.getZ(i));
  const base = new THREE.Color(hue), deep = base.clone().multiplyScalar(0.62), light = base.clone().lerp(new THREE.Color('#ffd9a0'), 0.35), out = new THREE.Color();
  const parts = [
    [turn([[0.001, 0], [0.46, 0], [0.4, 0.18], [0.27, 0.5], [0.23, 1], [0.3, 1.45], [0.001, 1.6]], 24), (x, y) => (y < 0.2 ? '#b59f7c' : '#efe4c8')],
    [cap, (x, y) => `#${out.copy(deep).lerp(y > 1.85 ? light : base, colonyClamp((y - 1.3) * 2.4, 0, 1)).getHexString()}`],
    [gills, (x, y, z) => (Math.sin(Math.atan2(z, x) * 36) > 0 ? '#f3e6c4' : '#b99e76')],
    [new THREE.TorusGeometry(0.29, 0.055, 6, 20).rotateX(Math.PI / 2).translate(0, 1.05, 0), '#f6ecd4'],
  ];
  for (let i = 0; i < 16; i += 1) {
    const a = luck() * 6.3, r = 0.15 + luck() * 0.74, y = r < 0.46 ? 2.13 - r * r * 0.45 : 2.04 - (r - 0.46) * 0.95;
    const s = 0.06 + luck() * 0.09;
    const spot = new THREE.SphereGeometry(s, 10, 8).scale(1, 0.35, 1);
    spot.rotateZ(-Math.cos(a) * r * 0.75); spot.rotateX(Math.sin(a) * r * 0.75);
    spot.translate(Math.cos(a) * r, y + 0.01, Math.sin(a) * r);
    parts.push([spot, '#fff6de']);
  }
  return colonyMerge(THREE, parts);
}

/* Water with ripples, a deep middle, a foam line at the shore and the sun dancing on it. */
function colonyWater(THREE, map, fog) {
  const ponds = map.obstacles.filter((o) => o.kind === 'water');
  const shared = { colonyFog: fog.map, colonyTime: fog.time, ponds: { value: ponds.map((o) => new THREE.Vector3(o.x, o.z, o.r)) } };
  const material = new THREE.ShaderMaterial({
    uniforms: shared, transparent: true,
    vertexShader: 'varying vec3 w; void main() { vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `uniform vec3 ponds[${ponds.length}]; uniform float colonyTime; uniform sampler2D colonyFog; varying vec3 w;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
      float wave(vec2 p) { return noise(p * 0.9 + vec2(colonyTime * 0.35, colonyTime * 0.2)) * 0.6 + noise(p * 2.3 - vec2(colonyTime * 0.5, -colonyTime * 0.3)) * 0.3; }
      void main() {
        float inside = -100.0;
        for (int i = 0; i < ${ponds.length}; i++) inside = max(inside, ponds[i].z - length(w.xz - ponds[i].xy));
        inside += (noise(w.xz * 0.8) - 0.5) * 0.9;
        if (inside < -0.1) discard;
        float e = 0.12;
        vec3 n = normalize(vec3((wave(w.xz - vec2(e, 0)) - wave(w.xz + vec2(e, 0))) * 1.6, 1.0, (wave(w.xz - vec2(0, e)) - wave(w.xz + vec2(0, e))) * 1.6));
        vec3 view = normalize(cameraPosition - w), sun = normalize(vec3(-0.45, 0.75, -0.35));
        float deep = smoothstep(0.0, 4.5, inside);
        vec3 col = mix(vec3(0.16, 0.30, 0.20), vec3(0.008, 0.07, 0.11), deep);
        float fres = pow(1.0 - max(dot(n, view), 0.0), 3.0);
        vec3 r = reflect(-view, n);
        vec3 sky = mix(vec3(0.12, 0.30, 0.14), vec3(0.45, 0.70, 0.85), smoothstep(0.35, 0.95, r.y + (noise(r.xz * 5.0 + w.xz * 0.12) - 0.5) * 0.7));
        col = mix(col, sky, 0.12 + fres * 0.7);
        col += vec3(1.0, 0.93, 0.7) * pow(max(dot(r, sun), 0.0), 90.0) * 1.3;
        col += vec3(0.5, 0.75, 0.6) * smoothstep(0.58, 0.74, wave(w.xz * 0.6 + 7.0)) * 0.06;
        float ring = fract(inside * 0.9 - colonyTime * 0.35 + noise(w.xz * 0.5));
        float foam = smoothstep(0.55, 0.0, inside) + smoothstep(0.86, 1.0, ring) * smoothstep(2.0, 0.3, inside) * 0.6;
        col = mix(col, vec3(0.75, 0.86, 0.76), clamp(foam * (0.35 + 0.5 * noise(w.xz * 4.0 + colonyTime)), 0.0, 0.8));
        float lit = texture2D(colonyFog, (w.xz + vec2(${COLONY_HALF_X}.0, ${COLONY_HALF_Z}.0)) / vec2(${COLONY_HALF_X * 2}.0, ${COLONY_HALF_Z * 2}.0)).r;
        col *= lit < 0.5 ? mix(vec3(0.07, 0.12, 0.17), vec3(0.3, 0.4, 0.5), lit * 2.0) : mix(vec3(0.3, 0.4, 0.5), vec3(1.0), (lit - 0.5) * 2.0);
        gl_FragColor = vec4(col, smoothstep(-0.1, 0.25, inside));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const group = new THREE.Group();
  if (!ponds.length) return group;
  for (const side of [-1, 1]) {
    const own = ponds.filter((o) => Math.sign(o.x) === side);
    if (!own.length) continue;
    const x0 = Math.min(...own.map((o) => o.x - o.r - 1)), x1 = Math.max(...own.map((o) => o.x + o.r + 1));
    const z0 = Math.min(...own.map((o) => o.z - o.r - 1)), z1 = Math.max(...own.map((o) => o.z + o.r + 1));
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), material);
    plane.position.set((x0 + x1) / 2, 0.09 + side * 0.002, (z0 + z1) / 2);
    group.add(plane);
  }
  return group;
}

/* Buildings: each is { body } in soil, wood and leaf, { glow } for lit openings, built around the origin. */
function colonyHouse(THREE, type, colony, seed = 1) {
  const luck = colonyRandom(seed), r = COLONY_BUILDINGS[type].radius, noise = colonyNoise(seed);
  const solid = [], glow = [];
  const turn = (profile, sides = 36) => new THREE.LatheGeometry(profile.map(([a, y]) => new THREE.Vector2(a, y)), sides);
  const lumpy = (g, amount) => {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i += 1) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + (noise(x * 1.6 + y, z * 1.6 - y) - 0.5) * amount;
      p.setXYZ(i, x * k, y * (1 + (k - 1) * 0.5), z * k);
    }
    g.computeVertexNormals();
    return g;
  };
  const soil = (a, b) => (x, y, z) => (noise(x * 5 + y * 3, z * 5) > 0.55 ? a : b);
  const pellets = (count, ring, size, height = () => 0.1) => {
    for (let i = 0; i < count; i += 1) {
      const a = luck() * 6.3, d = ring[0] + luck() * (ring[1] - ring[0]), s = size * (0.5 + luck());
      solid.push([lumpy(new THREE.IcosahedronGeometry(s, 0), 0.5).translate(Math.cos(a) * d, height(d) + s * 0.3, Math.sin(a) * d), ['#8d6238', '#a87a46', '#6e4b2c', '#b59059'][i % 4]]);
    }
  };
  // A doorway: dark tunnel mouth with a lit inside and a ring of pellets.
  const door = (angle, far, y, size) => {
    const at = [Math.sin(angle) * far, y, Math.cos(angle) * far];
    const place = (g) => { g.rotateY(angle); g.translate(...at); return g; };
    solid.push([place(new THREE.CircleGeometry(size, 20).translate(0, 0, 0.02)), '#150b05']);
    glow.push([place(new THREE.CircleGeometry(size * 0.55, 18).translate(0, -size * 0.2, 0.05)), '#ff9a2e']);
    solid.push([place(new THREE.TorusGeometry(size, size * 0.24, 8, 20)), soil('#c89a60', '#99693c')]);
  };
  const flag = (x, y, z, high) => {
    solid.push([colonyLimb(THREE, [[x, y, z], [x + 0.08, y + high * 0.6, z], [x, y + high, z]], 0.11, 0.07), '#caa96c']);
    const cloth = new THREE.PlaneGeometry(1.5, 0.9, 8, 2), p = cloth.attributes.position;
    for (let i = 0; i < p.count; i += 1) { const u = p.getX(i) / 1.5 + 0.5; p.setXYZ(i, p.getX(i) + 0.75, p.getY(i) * (1 - u * 0.75), Math.sin(u * 5) * 0.16 * u); }
    cloth.computeVertexNormals();
    solid.push([cloth.clone().translate(x, y + high - 0.45, z), colony.flag]);
    cloth.dispose();
    solid.push([colonyBall(THREE, 0.18, 0.18, 0.18, x, y + high + 0.1, z, 10), '#f0d27a']);
  };
  if (type === 'nest') {
    solid.push([lumpy(turn([[r * 1.08, 0], [r * 0.86, 0.6], [r * 0.64, 1.55], [r * 0.45, 2.6], [r * 0.3, 3.35], [r * 0.19, 3.7], [r * 0.13, 3.4], [r * 0.001, 2.7]], 48), 0.3), (x, y, z) => (y > 3.3 ? '#c8995c' : noise(x * 4, z * 4 + y * 6) > 0.6 ? '#a9743f' : noise(x * 2, y * 5) > 0.5 ? '#8a5a30' : '#97663a')]);
    pellets(420, [0.2, r * 1.18], 0.17, (d) => Math.max(0, 3.6 - (d / r) * 3.5));
    door(0.15, r * 0.82, 0.85, 0.82); door(-1.5, r * 0.76, 0.8, 0.52); door(1.7, r * 0.7, 1.15, 0.48);
    glow.push([new THREE.CircleGeometry(r * 0.13, 20).rotateX(-Math.PI / 2).translate(0, 3.42, 0), '#ffb347']);
    for (let i = 0; i < 6; i += 1) {
      const a = 0.9 + i * 1.02;
      solid.push([colonyLimb(THREE, [[Math.sin(a) * r * 0.95, 0, Math.cos(a) * r * 0.95], [Math.sin(a) * r * 0.82, 1.7, Math.cos(a) * r * 0.82], [Math.sin(a) * r * 0.5, 3.1, Math.cos(a) * r * 0.5]], 0.17, 0.03), '#6b4a24']);
    }
    flag(-r * 0.62, 1.2, -r * 0.35, 4.2); flag(r * 0.66, 1.1, -r * 0.2, 3.3);
  } else if (type === 'chamber') {
    solid.push([lumpy(turn([[r, 0], [r * 0.93, 0.5], [r * 0.72, 1.15], [r * 0.4, 1.55], [0.001, 1.7]], 32), 0.14), soil('#a9764a', '#8f5f37')]);
    pellets(60, [0.3, r * 1.1], 0.15, (d) => Math.max(0, 1.7 - (d / r) ** 2 * 1.6));
    door(0.1, r * 0.86, 0.6, 0.48);
    for (let i = 0; i < 11; i += 1) {
      const a = -0.9 + luck() * 4.4 + 1.2, d = r * (0.95 + luck() * 0.28);
      const egg = colonyBall(THREE, 0.2, 0.2, 0.34, 0, 0, 0, 14);
      egg.rotateY(luck() * 3); egg.translate(Math.sin(a) * d, 0.22, Math.cos(a) * d);
      solid.push([egg, '#f7efd8']);
    }
    flag(-r * 0.3, 1.4, -r * 0.2, 2.2);
  } else if (type === 'barracks') {
    solid.push([lumpy(turn([[r * 0.98, 0], [r * 0.95, 0.8], [r * 0.82, 1.05], [r * 0.66, 1.0], [0.001, 1.1]], 40), 0.1), soil('#7b5232', '#69442a')]);
    solid.push([lumpy(turn([[r * 0.8, 1.0], [r * 0.7, 1.8], [r * 0.46, 2.5], [r * 0.2, 2.9], [0.001, 3.05]], 40), 0.08), (x, y, z) => (Math.sin(Math.atan2(z, x) * 12) > 0.82 ? '#e0c178' : noise(x * 3, z * 3) > 0.5 ? '#6f8a32' : '#5d7a2a')]);
    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * 6.283;
      if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.5) continue;
      solid.push([colonyLimb(THREE, [[Math.sin(a) * r * 0.9, 0.5, Math.cos(a) * r * 0.9], [Math.sin(a) * r * 1.2, 1.15, Math.cos(a) * r * 1.2], [Math.sin(a) * r * 1.22, 1.85, Math.cos(a) * r * 1.22]], 0.19, 0.01), i % 2 ? '#d9c48c' : '#a88a52']);
    }
    door(0, r * 0.97, 0.75, 0.75);
    for (const s of [-1, 1]) solid.push([colonyLimb(THREE, [[s * 1.15, 0, r * 0.98], [s * 1.2, 1.5, r * 1.1], [s * 0.45, 2.3, r * 1.05]], 0.22, 0.02), '#e8d9ae']);
    flag(0, 2.9, 0, 2.1);
  } else if (type === 'den') {
    solid.push([lumpy(turn([[r * 1.02, 0], [r * 0.9, 0.7], [r * 0.6, 1.3], [0.001, 1.45]], 32), 0.3), soil('#6d5038', '#57402c')]);
    for (const [z, high, thick] of [[r * 0.55, 3.1, 0.52], [0, 3.4, 0.6], [-r * 0.55, 2.8, 0.48]]) {
      solid.push([colonyLimb(THREE, [[-r * 0.85, 0, z], [-r * 0.6, high * 0.75, z], [0, high, z + 0.15], [r * 0.6, high * 0.75, z], [r * 0.85, 0, z]], thick, thick * 0.85, 12), (x, y, k) => (noise(x * 3 + k, y * 3) > 0.66 ? '#6f8c33' : Math.sin((x + y) * 11 + noise(x, k) * 6) > 0.3 ? '#7a5433' : '#63422a')]);
    }
    door(0, r * 0.93, 1.0, 1.05);
    for (const s of [-1, 1]) solid.push([colonyLimb(THREE, [[s * 1.3, 0.2, r], [s * 1.7, 1.5, r * 1.15], [s * 0.9, 2.5, r * 1.05]], 0.24, 0.015), '#eadfbd']);
    pellets(40, [r * 0.8, r * 1.15], 0.2);
    flag(0, 3.5, 0, 1.9);
  } else {
    solid.push([lumpy(turn([[r * 1.05, 0], [r * 0.75, 0.5], [r * 0.45, 0.8], [0.001, 0.9]], 24), 0.25), soil('#87603c', '#6b4a2e')]);
    for (let i = 0; i < 3; i += 1) {
      const a = (i / 3) * 6.283 + 0.5;
      solid.push([colonyLimb(THREE, [[Math.sin(a) * r, 0, Math.cos(a) * r], [Math.sin(a + 0.7) * r * 0.55, 2.2, Math.cos(a + 0.7) * r * 0.55], [Math.sin(a + 1.5) * r * 0.42, 4.1, Math.cos(a + 1.5) * r * 0.42]], 0.26, 0.15, 8), i % 2 ? '#8a6234' : '#74522c']);
      for (let k = 0; k < 3; k += 1) {
        const t = 0.25 + k * 0.24, b = a + t * 1.6, d = r * (1 - t * 0.6);
        solid.push([colonyLimb(THREE, [[Math.sin(b) * d, t * 4, Math.cos(b) * d], [Math.sin(b) * (d + 0.75), t * 4 + 0.35, Math.cos(b) * (d + 0.75)]], 0.12, 0.005), '#d8c28a']);
      }
    }
    solid.push([turn([[0.2, 3.7], [0.95, 4.15], [1.05, 4.45], [0.82, 4.4], [0.001, 4.15]], 24), (x, y, z) => (Math.sin(Math.atan2(z, x) * 9) > 0.4 ? '#93a843' : '#758f34')]);
    glow.push([colonyBall(THREE, 0.66, 0.74, 0.66, 0, 4.85, 0, 24), '#8fe23a']);
    for (let i = 0; i < 6; i += 1) {
      const a = (i / 6) * 6.283;
      solid.push([colonyLimb(THREE, [[Math.sin(a) * 0.95, 4.3, Math.cos(a) * 0.95], [Math.sin(a) * 0.98, 5.15, Math.cos(a) * 0.98], [Math.sin(a) * 0.3, 5.75, Math.cos(a) * 0.3]], 0.11, 0.015), '#b99a58']);
    }
    flag(r * 0.8, 0.2, -r * 0.3, 2.6);
  }
  return { body: colonyMerge(THREE, solid), glow: colonyMerge(THREE, glow) };
}

/* ------------------------------------------------------------------ sound ----------------------------------- */

function colonySounds(muted = false) {
  let ctx = null, master = null, hiss = null, quiet = muted, chirp = 0;
  const last = {};
  const wake = () => {
    if (!ctx) {
      const Make = globalThis.AudioContext || globalThis.webkitAudioContext;
      if (!Make) return;
      try { ctx = new Make(); } catch { return; }
      const limit = ctx.createDynamicsCompressor(); limit.connect(ctx.destination);
      master = ctx.createGain(); master.gain.value = quiet ? 0 : 0.55; master.connect(limit);
      hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = hiss.getChannelData(0), luck = colonyRandom(5);
      for (let i = 0; i < data.length; i += 1) data[i] = luck() * 2 - 1;
      // A soft breeze that never stops.
      const wind = ctx.createBufferSource(), low = ctx.createBiquadFilter(), level = ctx.createGain(), sway = ctx.createOscillator(), depth = ctx.createGain();
      wind.buffer = hiss; wind.loop = true; low.type = 'lowpass'; low.frequency.value = 380; level.gain.value = 0.05; sway.frequency.value = 0.09; depth.gain.value = 180;
      sway.connect(depth); depth.connect(low.frequency); wind.connect(low); low.connect(level); level.connect(master); wind.start(); sway.start();
    }
    if (ctx.state === 'suspended') ctx.resume();
  };
  const tone = (from, to, long, loud, when = 0, type = 'sine') => {
    const at = ctx.currentTime + when, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(from, at); o.frequency.exponentialRampToValueAtTime(Math.max(30, to), at + long);
    g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(loud, at + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, at + long);
    o.connect(g); g.connect(master); o.start(at); o.stop(at + long + 0.05);
  };
  const noise = (type, frequency, long, loud, when = 0, q = 1) => {
    const at = ctx.currentTime + when, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = hiss; f.type = type; f.frequency.value = frequency; f.Q.value = q;
    g.gain.setValueAtTime(loud, at); g.gain.exponentialRampToValueAtTime(0.0001, at + long);
    s.connect(f); f.connect(g); g.connect(master); s.start(at, (frequency % 700) / 500, long + 0.05);
  };
  const VOICES = {
    select: () => { tone(900, 1500, 0.06, 0.1, 0, 'triangle'); tone(1200, 1900, 0.05, 0.08, 0.06, 'triangle'); },
    order: () => { noise('bandpass', 2600, 0.04, 0.3, 0, 8); noise('bandpass', 3100, 0.04, 0.25, 0.06, 8); tone(420, 620, 0.09, 0.07, 0, 'square'); },
    bite: () => { noise('bandpass', 1500, 0.05, 0.22, 0, 3); tone(220, 90, 0.07, 0.08, 0, 'square'); },
    heavy: () => { noise('lowpass', 500, 0.16, 0.4); tone(130, 45, 0.18, 0.25); },
    spit: () => { noise('bandpass', 900, 0.14, 0.18, 0, 2); tone(700, 240, 0.12, 0.06, 0, 'sawtooth'); },
    splash: () => noise('highpass', 2400, 0.12, 0.12),
    death: () => { noise('lowpass', 900, 0.18, 0.28); tone(520, 110, 0.2, 0.08, 0, 'sawtooth'); },
    collapse: () => { noise('lowpass', 320, 0.9, 0.7); tone(90, 32, 0.8, 0.35); noise('bandpass', 1200, 0.4, 0.2, 0.15); },
    place: () => { noise('lowpass', 700, 0.14, 0.4); tone(180, 90, 0.14, 0.2); },
    built: () => { [523, 659, 784].forEach((f, i) => tone(f, f, 0.22, 0.14, i * 0.09, 'triangle')); },
    trained: () => { tone(660, 990, 0.12, 0.12, 0, 'triangle'); tone(990, 1320, 0.12, 0.09, 0.09, 'triangle'); },
    gather: () => tone(1400, 900, 0.05, 0.03),
    deny: () => { tone(200, 150, 0.12, 0.14, 0, 'square'); tone(160, 120, 0.14, 0.12, 0.12, 'square'); },
    alarm: () => { for (let i = 0; i < 3; i += 1) { tone(740, 740, 0.13, 0.13, i * 0.3, 'square'); tone(554, 554, 0.13, 0.13, i * 0.3 + 0.15, 'square'); } },
    win: () => { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, f, 0.4, 0.2, i * 0.15, 'triangle')); },
    lose: () => { [392, 330, 262, 196].forEach((f, i) => tone(f, f * 0.96, 0.6, 0.2, i * 0.28, 'sawtooth')); },
  };
  return {
    wake,
    play(name, loud = true) {
      if (!ctx || quiet || !loud || !VOICES[name]) return;
      const gap = { bite: 0.07, spit: 0.09, splash: 0.09, death: 0.1, gather: 0.3, alarm: 6 }[name] || 0.02;
      if (ctx.currentTime - (last[name] ?? -99) < gap) return;
      last[name] = ctx.currentTime; VOICES[name]();
    },
    /** Now and then a cricket. */
    tick(dt) {
      if (!ctx || quiet) return;
      chirp -= dt;
      if (chirp > 0) return;
      chirp = 2 + Math.random() * 5;
      const f = 3900 + Math.random() * 900;
      for (let i = 0; i < 4; i += 1) tone(f, f, 0.035, 0.012, i * 0.06);
    },
    mute(value = !quiet) { quiet = value; if (master) master.gain.value = quiet ? 0 : 0.55; return quiet; },
    close() { ctx?.close?.(); ctx = null; },
  };
}

/* ------------------------------------------------------------------ the game on screen ---------------------- */

const COLONY_CSS = `
.colony-ui{position:absolute;inset:0;pointer-events:none;font:600 13px/1.25 system-ui,"Segoe UI",sans-serif;color:#f4ecd8;user-select:none;-webkit-user-select:none;overflow:hidden;z-index:5}
.colony-ui *{box-sizing:border-box}
.colony-veil{position:absolute;inset:0;background:radial-gradient(120% 100% at 50% 45%,transparent 58%,rgba(8,14,6,.55) 100%)}
.colony-blur{position:absolute;left:0;right:0;height:13%;backdrop-filter:blur(2.2px);-webkit-backdrop-filter:blur(2.2px)}
.colony-blur.top{top:0;-webkit-mask-image:linear-gradient(#000,transparent);mask-image:linear-gradient(#000,transparent)}
.colony-blur.low{bottom:0;-webkit-mask-image:linear-gradient(transparent,#000);mask-image:linear-gradient(transparent,#000)}
.colony-panel{position:absolute;pointer-events:auto;background:linear-gradient(160deg,rgba(46,40,24,.93),rgba(20,20,12,.95));border:1px solid rgba(222,184,104,.42);border-radius:12px;box-shadow:0 8px 26px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,236,190,.12)}
.colony-top{top:10px;left:50%;transform:translateX(-50%);display:flex;gap:18px;padding:8px 18px;white-space:nowrap;align-items:center}
.colony-top span{display:flex;align-items:center;gap:7px;font-size:16px;font-variant-numeric:tabular-nums}
.colony-top i{width:13px;height:13px;border-radius:50%;display:inline-block;box-shadow:inset 0 -3px 4px rgba(0,0,0,.35),0 0 8px rgba(255,200,120,.35)}
.colony-top small{opacity:.6;font-weight:600}
.colony-map{left:10px;bottom:10px;padding:6px}
.colony-map canvas{display:block;border-radius:7px;width:208px;height:156px;cursor:crosshair;touch-action:none}
.colony-info{left:50%;transform:translateX(-50%);bottom:10px;min-width:260px;max-width:36vw;padding:9px 14px}
.colony-info b{font-size:15px;color:#ffe2a0}
.colony-info p{margin:4px 0 0;font-weight:500;opacity:.82;font-size:12px}
.colony-bar{height:7px;background:#0d0d08;border-radius:5px;overflow:hidden;margin-top:6px}
.colony-bar i{display:block;height:100%;background:linear-gradient(90deg,#7fbf35,#c8ee6a)}
.colony-chips{display:flex;flex-wrap:wrap;gap:5px;margin-top:6px}
.colony-chips span,.colony-queue span{display:flex;align-items:center;gap:3px;background:rgba(255,230,170,.09);border-radius:7px;padding:2px 7px 2px 2px}
.colony-chips img,.colony-queue img{width:30px;height:30px}
.colony-queue{display:flex;gap:5px;margin-top:6px}
.colony-card{right:10px;bottom:10px;padding:8px;display:grid;grid-template-columns:repeat(3,auto);gap:6px}
.colony-card:empty{display:none}
.colony-btn{pointer-events:auto;cursor:pointer;position:relative;min-width:84px;font:inherit;color:inherit;background:linear-gradient(180deg,rgba(108,92,52,.55),rgba(46,40,22,.7));border:1px solid rgba(226,190,112,.34);border-radius:9px;padding:3px 2px 4px;text-align:center;touch-action:manipulation}
.colony-btn:hover,.colony-btn.on{border-color:#ffd97a;background:linear-gradient(180deg,rgba(148,122,62,.7),rgba(70,58,28,.8))}
.colony-btn.off{filter:grayscale(.8) brightness(.62)}
.colony-btn img{display:block;margin:0 auto;width:54px;height:46px;object-fit:contain}
.colony-btn em{display:block;font-style:normal;font-size:10.5px;white-space:nowrap;overflow:hidden}
.colony-btn u{display:block;text-decoration:none;font-size:10px;color:#ffc27a;font-variant-numeric:tabular-nums}
.colony-btn u s{text-decoration:none;color:#ffb347;margin-left:5px}
.colony-btn kbd{position:absolute;left:4px;top:2px;font:700 10px system-ui;color:#ffe2a0;opacity:.75}
.colony-quick{left:10px;bottom:182px;display:flex;gap:6px;position:absolute}
.colony-quick .colony-btn{min-width:0;padding:6px 10px;background:linear-gradient(180deg,rgba(60,52,30,.92),rgba(24,22,12,.94));font-size:12px}
.colony-note{position:absolute;top:60px;left:50%;transform:translateX(-50%);padding:6px 16px;border-radius:20px;background:rgba(20,18,8,.82);border:1px solid rgba(255,210,120,.5);white-space:nowrap;transition:opacity .35s}
.colony-goal{position:absolute;left:12px;top:10px;padding:8px 13px;max-width:250px}
.colony-goal b{color:#ffe2a0}.colony-goal p{margin:3px 0 0;font-weight:500;font-size:11.5px;opacity:.8}
.colony-box{position:absolute;border:1.5px solid #c9ff7a;background:rgba(170,255,90,.13);border-radius:3px;display:none}
.colony-end{position:absolute;inset:0;display:none;align-items:center;justify-content:center;flex-direction:column;pointer-events:auto;background:radial-gradient(circle,rgba(20,18,6,.6),rgba(4,6,2,.88));text-align:center}
.colony-end h1{margin:0;font:800 clamp(40px,8vw,84px)/1 Georgia,serif;letter-spacing:.05em;color:#ffe2a0;text-shadow:0 4px 30px rgba(255,170,40,.5)}
.colony-end p{margin:12px 0 22px;font-size:15px;opacity:.85}
.colony-end .colony-btn{font-size:16px;padding:12px 30px}
.colony-ui.small .colony-goal,.colony-ui.small .colony-blur{display:none}
.colony-ui.small .colony-map canvas{width:128px;height:96px}
.colony-ui.small .colony-quick{bottom:122px}
.colony-ui.small .colony-card{grid-template-columns:repeat(3,auto);gap:4px;padding:5px}.colony-ui.small .colony-btn{min-width:62px}
.colony-ui.small .colony-btn img{width:36px;height:32px}
.colony-ui.small .colony-btn em{font-size:9px}
.colony-ui.small .colony-info{bottom:auto;top:52px;min-width:0;max-width:70vw;font-size:11px}
.colony-ui.small .colony-info p{display:none}
.colony-ui.small .colony-top{gap:10px;padding:5px 10px}.colony-ui.small .colony-top span{font-size:13px}.colony-ui.small .colony-top small{display:none}
`;

/**
 * The whole game; see the top of the file. Options: seed; faction 'red', 'black' or 'gold'; difficulty 'easy',
 * 'normal' or 'hard'; quality 0 or 1; element to fill (the page if not given); renderer, scene and camera to reuse;
 * sound: false to start muted; autostart: false to drive update(dt) yourself.
 */
function colonyWar(THREE, {
  element = globalThis.document?.body, renderer, scene, camera, seed = 7, faction = 'red', difficulty = 'normal', quality = 1, sound = true, autostart = true,
} = {}) {
  const doc = globalThis.document, win = globalThis.window;
  const fine = quality > 0, ownRenderer = !renderer;
  renderer ||= new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  scene ||= new THREE.Scene();
  camera ||= new THREE.PerspectiveCamera(34, 1, 1, 600);
  camera.fov = 34; camera.near = 1; camera.far = 600;
  const canvas = renderer.domElement;
  if (element !== doc.body && win.getComputedStyle(element).position === 'static') element.style.position = 'relative';
  if (element === doc.body) { doc.body.style.margin = '0'; doc.body.style.overflow = 'hidden'; }
  if (!canvas.parentNode) element.appendChild(canvas);
  canvas.style.display = 'block'; canvas.style.touchAction = 'none';
  renderer.setPixelRatio(Math.min(win.devicePixelRatio || 1, fine ? 1.35 : 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const sides = { 0: COLONY_TEAMS[faction] || COLONY_TEAMS.red };
  sides[1] = faction === 'black' ? COLONY_TEAMS.red : COLONY_TEAMS.black;
  const audio = colonySounds(!sound);
  const fogData = new Uint8Array(COLONY_COLS * COLONY_ROWS * 4), fogNow = new Float32Array(COLONY_COLS * COLONY_ROWS);
  const fogMap = new THREE.DataTexture(fogData, COLONY_COLS, COLONY_ROWS);
  fogMap.magFilter = fogMap.minFilter = THREE.LinearFilter;
  const fog = { map: { value: fogMap }, time: { value: 0 } };

  let state = null, land = null, selected = [], placing = null, over = false, clock = 0, hudClock = 0, noteTime = 0, gone = false, buttonsKey = '';
  const solidKit = (options = {}) => colonyFogged(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, ...options }), fog);

  /* ---------------- light ---------------- */
  scene.background = new THREE.Color('#0c1a14');
  scene.fog = new THREE.Fog('#27402c', 130, 260);
  const sky = new THREE.Scene(), maker = new THREE.PMREMGenerator(renderer);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: 'varying vec3 d; void main() { d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 d; void main() {
      vec3 c = mix(vec3(0.16, 0.12, 0.06), vec3(0.20, 0.34, 0.14), smoothstep(-0.3, 0.1, d.y));
      c = mix(c, vec3(0.55, 0.72, 0.9), smoothstep(0.15, 0.85, d.y));
      c += vec3(9.0, 7.4, 5.0) * pow(max(dot(d, normalize(vec3(-0.5, 0.7, -0.3))), 0.0), 60.0);
      c += vec3(2.4, 3.0, 3.4) * pow(max(dot(d, normalize(vec3(0.6, 0.45, 0.6))), 0.0), 30.0);
      gl_FragColor = vec4(c, 1.0); }`,
  }));
  sky.add(dome);
  const around = maker.fromScene(sky);
  scene.environment = around.texture;
  if ('environmentIntensity' in scene) scene.environmentIntensity = 0.55;
  dome.geometry.dispose(); dome.material.dispose(); maker.dispose();
  const lights = new THREE.Group();
  const sun = new THREE.DirectionalLight('#ffdca0', 3.1), hemi = new THREE.HemisphereLight('#b9dcff', '#4a4020', 0.85), rim = new THREE.DirectionalLight('#8fd0ff', 0.9);
  sun.castShadow = true; sun.shadow.mapSize.set(fine ? 2048 : 1024, fine ? 2048 : 1024);
  Object.assign(sun.shadow.camera, { left: -52, right: 52, top: 52, bottom: -52, near: 10, far: 200 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.05; sun.shadow.radius = 3;
  rim.position.set(30, 25, -40);
  lights.add(sun, sun.target, hemi, rim);
  scene.add(lights);

  /* ---------------- shared shapes ---------------- */
  const world = new THREE.Group();
  scene.add(world);
  const chitin = (extra = {}) => colonyFogged(fine
    ? new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.08, clearcoat: 0.85, clearcoatRoughness: 0.22, ...extra })
    : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.15, ...extra }), fog);
  const ROOM = COLONY_POP_MAX * 2 + 24;
  const instances = (geometry, material, count, shadow = true, parent = world) => {
    const m = new THREE.InstancedMesh(geometry, material, count);
    m.count = 0; m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = shadow;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    parent.add(m);
    return m;
  };
  const bodyKit = chitin(), ants = new THREE.Group();
  scene.add(ants);
  const bodies = {};
  for (const type of Object.keys(COLONY_UNITS)) {
    bodies[type] = instances(type === 'beetle' ? colonyBeetleBody(THREE) : colonyAntBody(THREE, type), bodyKit, ROOM, true, ants);
    bodies[type].setColorAt(0, new THREE.Color());
  }
  const legs = instances(colonyLeg(THREE), chitin({ roughness: 0.5 }), ROOM * 6, fine, ants);
  legs.setColorAt(0, new THREE.Color());
  const glowDot = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
  const acid = instances(new THREE.SphereGeometry(0.25, 10, 8), new THREE.MeshStandardMaterial({ color: '#63b31c', emissive: '#3f8f10', emissiveIntensity: 0.7, roughness: 0.08, metalness: 0.2 }), ROOM, false, ants);
  const loads = instances(new THREE.IcosahedronGeometry(0.27, 1), new THREE.MeshStandardMaterial({ roughness: 0.3, emissive: '#3a1a05' }), ROOM, true, ants);
  loads.setColorAt(0, new THREE.Color());
  const flat = (geometry, opacity, count, order = 2) => {
    const m = instances(geometry, new THREE.MeshBasicMaterial({ transparent: true, opacity, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }), count, false, ants);
    m.renderOrder = order; m.setColorAt(0, new THREE.Color());
    return m;
  };
  const shade = colonyTexture(THREE, colonyCanvas(64, 64, (g) => { const f = g.createRadialGradient(32, 32, 2, 32, 32, 31); f.addColorStop(0, 'rgba(0,0,0,0.6)'); f.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = f; g.fillRect(0, 0, 64, 64); }));
  const blots = instances(new THREE.PlaneGeometry(2.2, 2.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false }), ROOM, false, ants);
  const teamRings = flat(new THREE.RingGeometry(0.86, 1.04, 28).rotateX(-Math.PI / 2), 0.6, ROOM);
  const picks = flat(new THREE.RingGeometry(1.02, 1.22, 32).rotateX(-Math.PI / 2), 0.95, ROOM + 20, 3);
  const halls = flat(new THREE.RingGeometry(1.04, 1.1, 64).rotateX(-Math.PI / 2), 0.95, 40, 3);
  const barBack = instances(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: '#0c0d08', transparent: true, opacity: 0.85, depthTest: false, toneMapped: false }), ROOM + 60, false, ants);
  const barFill = instances(new THREE.PlaneGeometry(1, 1).translate(0.5, 0, 0), new THREE.MeshBasicMaterial({ depthTest: false, transparent: true, toneMapped: false }), ROOM + 60, false, ants);
  barFill.setColorAt(0, new THREE.Color()); barBack.renderOrder = 8; barFill.renderOrder = 9;
  const shotBlobs = instances(new THREE.SphereGeometry(0.19, 8, 6), glowDot, 200, false, ants);
  shotBlobs.setColorAt(0, new THREE.Color());
  const marker = new THREE.Mesh(new THREE.RingGeometry(0.75, 1, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
  marker.position.y = 0.2; ants.add(marker);
  let markerLife = 0;

  /* Bits that fly, puff and stain: one pool of soft sprites. */
  const soft = colonyTexture(THREE, colonyCanvas(64, 64, (g) => { const f = g.createRadialGradient(32, 32, 0, 32, 32, 31); f.addColorStop(0, 'rgba(255,255,255,1)'); f.addColorStop(0.55, 'rgba(255,255,255,0.75)'); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.fillRect(0, 0, 64, 64); }));
  const PUFFS = 500, puffs = [];
  const puffGeo = new THREE.PlaneGeometry(1, 1);
  const puffMesh = instances(puffGeo, new THREE.MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false, toneMapped: false }), PUFFS, false, ants);
  puffGeo.setAttribute('colonyAlpha', new THREE.InstancedBufferAttribute(new Float32Array(PUFFS), 1));
  puffMesh.material.onBeforeCompile = (s) => {
    s.vertexShader = `attribute float colonyAlpha; varying float colonyA;\n${s.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\ncolonyA = colonyAlpha;');
    s.fragmentShader = `varying float colonyA;\n${s.fragmentShader}`.replace('#include <dithering_fragment>', '#include <dithering_fragment>\ngl_FragColor.a *= colonyA;');
  };
  puffMesh.setColorAt(0, new THREE.Color()); puffMesh.renderOrder = 6;
  const burst = (x, y, z, colour, count, { speed = 3, up = 3, size = 0.5, life = 0.6, fall = 9, grow = 0, alpha = 1 } = {}) => {
    for (let i = 0; i < count && puffs.length < PUFFS; i += 1) {
      const a = Math.random() * 6.283, v = speed * (0.3 + Math.random() * 0.7);
      puffs.push({ x, y, z, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vy: up * (0.3 + Math.random()), age: 0, life: life * (0.6 + Math.random() * 0.7), size: size * (0.6 + Math.random() * 0.8), colour, fall, grow, alpha });
    }
  };

  /* ---------------- the land ---------------- */
  function buildLand(map) {
    const group = new THREE.Group(), made = [], luck = colonyRandom(map.seed + 41), dummy = new THREE.Object3D(), tint = new THREE.Color();
    world.add(group);
    const PAD = 26;
    const ground = colonyTexture(THREE, colonyGroundPicture(map, PAD, fine ? 2560 : 1280));
    const bumps = colonyNoise(map.seed + 8), coarse = colonyNoise(map.seed + 8, 32), finer = colonyNoise(map.seed + 9, 80);
    const normals = colonyTexture(THREE, colonyCanvas(256, 256, (g) => {
      const image = g.createImageData(256, 256), d = image.data;
      const h = (x, y) => coarse(x / 8, y / 8) * 0.6 + finer(x / 3.2, y / 3.2) * 0.4;
      for (let y = 0; y < 256; y += 1) for (let x = 0; x < 256; x += 1) {
        const dx = (h(x - 1, y) - h(x + 1, y)) * 3, dy = (h(x, y + 1) - h(x, y - 1)) * 3, l = Math.hypot(dx, dy, 1), i = (y * 256 + x) * 4;
        d[i] = (dx / l) * 127 + 128; d[i + 1] = (dy / l) * 127 + 128; d[i + 2] = (1 / l) * 127 + 128; d[i + 3] = 255;
      }
      g.putImageData(image, 0, 0);
    }), false);
    normals.wrapS = normals.wrapT = THREE.RepeatWrapping; normals.repeat.set(16, 12);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry((COLONY_HALF_X + PAD) * 2, (COLONY_HALF_Z + PAD) * 2).rotateX(-Math.PI / 2), colonyFogged(new THREE.MeshStandardMaterial({ map: ground, normalMap: normals, roughness: 0.96 }), fog));
    floor.receiveShadow = true; group.add(floor);
    const beyond = new THREE.Mesh(new THREE.PlaneGeometry(700, 600).rotateX(-Math.PI / 2), colonyFogged(new THREE.MeshStandardMaterial({ color: '#3a4a1e', roughness: 1 }), fog));
    beyond.position.y = -0.3; group.add(beyond);
    made.push(ground, normals);

    group.add(colonyWater(THREE, map, fog));

    // Stones and mushrooms where the rules say they are.
    const stoneKit = solidKit({ roughness: 0.78 }), stones = [0, 1, 2].map((i) => colonyStone(THREE, map.seed + i * 13)), grit = colonyStone(THREE, map.seed + 5, 2), gritAt = [];
    const shroomKit = solidKit({ roughness: 0.42, side: THREE.DoubleSide });
    const shrooms = ['#d8321f', '#e08a1e', '#b9783a'].map((hue, i) => colonyShroom(THREE, map.seed + i, hue));
    const stoneAt = [[], [], []], shroomAt = [[], [], []];
    const put = (list, x, y, z, sx, sy, sz, turn, tilt = 0) => list.push([x, y, z, sx, sy, sz, turn, tilt]);
    map.obstacles.forEach((o) => {
      if (o.kind === 'pebble') {
        put(stoneAt[Math.floor(luck() * 3)], o.x, o.r * 0.22, o.z, o.r * 1.05, o.r * (0.85 + luck() * 0.3), o.r, luck() * 6);
        for (let i = 0; i < 4; i += 1) { const a = luck() * 6.3, s = 0.25 + luck() * 0.55; put(gritAt, o.x + Math.cos(a) * o.r, s * 0.2, o.z + Math.sin(a) * o.r, s, s, s, luck() * 6); }
      } else if (o.kind === 'mushroom') {
        const kind = Math.floor(luck() * 3);
        put(shroomAt[kind], o.x, 0, o.z, o.r * 1.1, o.r * 0.78, o.r * 1.1, luck() * 6, (luck() - 0.5) * 0.16);
        for (let i = 0; i < 2; i += 1) { const a = luck() * 6.3, s = o.r * (0.3 + luck() * 0.25); put(shroomAt[kind], o.x + Math.cos(a) * o.r * 0.95, 0, o.z + Math.sin(a) * o.r * 0.95, s, s * (0.75 + luck() * 0.35), s, luck() * 6, (luck() - 0.5) * 0.35); }
      }
    });
    // Little stones everywhere, and great ones beyond the edge.
    for (let i = 0; i < (fine ? 260 : 90); i += 1) { const s = 0.16 + luck() ** 3 * 0.5; put(gritAt, luck() * 140 - 70, s * 0.12, luck() * 108 - 54, s, s, s, luck() * 6); }
    for (let i = 0; i < 40; i += 1) {
      const side = luck() < 0.5, x = side ? (luck() < 0.5 ? -1 : 1) * (COLONY_HALF_X + 4 + luck() * 18) : luck() * 160 - 80, z = side ? luck() * 110 - 55 : (luck() < 0.7 ? -1 : 1) * (COLONY_HALF_Z + 4 + luck() * 16);
      if (i % 3) put(stoneAt[i % 3], x, 0.8, z, 2 + luck() * 3, 2 + luck() * 2.5, 2 + luck() * 3, luck() * 6);
      else { const s = 1.4 + luck() * 2.2; put(shroomAt[i % 2], x, 0, z, s, s * 1.3, s, luck() * 6, (luck() - 0.5) * 0.3); }
    }
    // In blocks, so that what is off the screen is not drawn.
    const scatter = (geometry, material, list, shadow = true) => {
      const blocks = new Map();
      for (const one of list) {
        const key = `${Math.floor((one[0] + 96) / 38)},${Math.floor((one[2] + 76) / 38)}`;
        if (!blocks.has(key)) blocks.set(key, []);
        blocks.get(key).push(one);
      }
      for (const block of blocks.values()) {
        const m = new THREE.InstancedMesh(geometry, material, block.length);
        block.forEach(([x, y, z, sx, sy, sz, turn, tilt], i) => {
          dummy.position.set(x, y, z); dummy.rotation.set(tilt, turn, tilt * 0.6, 'YXZ'); dummy.scale.set(sx, sy, sz); dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
        });
        m.castShadow = shadow; m.receiveShadow = true; m.computeBoundingSphere(); group.add(m);
      }
    };
    stones.forEach((g, i) => scatter(g, stoneKit, stoneAt[i]));
    shrooms.forEach((g, i) => scatter(g, shroomKit, shroomAt[i]));
    scatter(grit, stoneKit, gritAt, false);

    // Ground cover: cushions of moss and drifts of clover.
    const cushion = colonyStone(THREE, map.seed + 77, 3), tone = cushion.attributes.color, at = cushion.attributes.position, speck = colonyNoise(map.seed + 5);
    for (let i = 0; i < tone.count; i += 1) {
      const n = speck(at.getX(i) * 11, at.getZ(i) * 11 + at.getY(i) * 7);
      tint.setHSL(0.2 + n * 0.08, 0.66, 0.025 + n * n * 0.2 + Math.max(0, at.getY(i)) * 0.045);
      const k2 = 0.8 + speck(at.getX(i) * 4 + 3, at.getZ(i) * 4 + at.getY(i) * 3) * 0.42; at.setXYZ(i, at.getX(i) * k2, at.getY(i) * k2, at.getZ(i) * k2); tone.setXYZ(i, tint.r, tint.g, tint.b);
    }
    const leaflets = [];
    for (let i = 0; i < 3; i += 1) for (const s of [-1, 1]) {
      const half = colonyBall(THREE, 0.24, 0.035, 0.36, s * 0.15, 0, 0.42, 6);
      half.rotateX(-0.2); half.rotateY(i * 2.094); half.translate(0, 0.45, 0);
      leaflets.push([half, (x, y, z) => (Math.hypot(x, z) < 0.3 ? '#86b23c' : s > 0 ? '#2f6a18' : '#3d7d20')]);
    }
    leaflets.push([colonyLimb(THREE, [[0, 0, 0], [0.04, 0.25, 0], [0, 0.45, 0]], 0.035, 0.03, 4), '#5f8a2c']);
    const clover = colonyMerge(THREE, leaflets), mossAt = [], cloverAt = [];
    for (let i = 0, n = 0; i < 4000 && n < (fine ? 130 : 55); i += 1) {
      const x = luck() * 140 - 70, z = luck() * 104 - 52;
      if (bumps(x * 0.07 + 9, z * 0.07) < 0.52 || !map.starts.every((s) => Math.hypot(x - s.x, z - s.z) > 9) || map.obstacles.some((o) => o.kind === 'water' && Math.hypot(x - o.x, z - o.z) < o.r + 1.2)) continue;
      n += 1;
      for (let k = 0; k < 4; k += 1) { const s = 0.35 + luck() * 0.9; put(mossAt, x + (luck() - 0.5) * 2.6, -s * 0.12, z + (luck() - 0.5) * 2.6, s, s * 0.6, s, luck() * 6); }
      if (n % 2) for (let k = 0; k < 7; k += 1) { const s = 0.55 + luck() * 0.55; put(cloverAt, x + (luck() - 0.5) * 3.4, -0.12, z + (luck() - 0.5) * 3.4, s, s * (0.6 + luck() * 0.7), s, luck() * 6, (luck() - 0.5) * 0.3); }
    }
    colonySmooth(THREE, cushion);
    scatter(cushion, solidKit({ roughness: 0.95 }), mossAt, false);
    scatter(clover, colonyFogged(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), fog, 0.06), cloverAt, false);

    // Giant grass round the edge, short tufts inside.
    const grassKit = colonyFogged(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide }), fog, 0.035);
    const tallKit = colonyFogged(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide }), fog, 0.022);
    const tall = [1, 2, 3].map((i) => colonyTuft(THREE, map.seed + i, 9, 0.22, 0.085, 0.55)), tallAt = [[], [], []];
    const short = [4, 5].map((i) => colonyTuft(THREE, map.seed + i, 13, 0.5, 0.12, 0.9)), shortAt = [[], []];
    const rows = fine ? 330 : 160;
    for (let i = 0; i < rows; i += 1) {
      const where = luck();
      let x, z, high;
      if (where < 0.36) { x = luck() * 176 - 88; z = -COLONY_HALF_Z - 2 - luck() * 20; high = 8 + luck() * 8; }
      else if (where < 0.72) { x = (luck() < 0.5 ? -1 : 1) * (COLONY_HALF_X + 3 + luck() * 20); z = luck() * 128 - 64; high = 8 + luck() * 8; }
      else { x = luck() * 176 - 88; z = COLONY_HALF_Z + 6 + luck() * 16; high = 3 + luck() * 3; }
      put(tallAt[i % 3], x, -0.1, z, high, high, high, luck() * 6);
    }
    const clear = (x, z, r) => map.starts.every((s) => Math.hypot(x - s.x, z - s.z) > 9) && map.obstacles.every((o) => o.kind !== 'water' || Math.hypot(x - o.x, z - o.z) > o.r + r) && map.resources.every((o) => Math.hypot(x - o.x, z - o.z) > 4);
    for (let i = 0, n = 0; i < 2000 && n < (fine ? 230 : 80); i += 1) {
      const x = luck() * 126 - 63, z = luck() * 94 - 47;
      if (!clear(x, z, 0.5)) continue;
      const s = 0.8 + luck() * 1.1;
      put(shortAt[n % 2], x, -0.05, z, s, s * (0.8 + luck() * 0.5), s, luck() * 6); n += 1;
    }
    // Reeds at the water and tufts hugging stones.
    for (const o of map.obstacles) {
      for (let i = 0; i < (o.kind === 'water' ? 12 : 3); i += 1) {
        const a = luck() * 6.3, x = o.x + Math.cos(a) * (o.r + 0.4), z = o.z + Math.sin(a) * (o.r + 0.4), s = o.kind === 'water' ? 1.6 + luck() * 2.2 : 1 + luck() * 1.3;
        if (map.obstacles.some((p) => p.kind === 'water' && Math.hypot(x - p.x, z - p.z) < p.r - 0.2)) continue;
        put(shortAt[i % 2], x, -0.05, z, s * 0.8, s, s * 0.8, luck() * 6);
      }
    }
    tall.forEach((g, i) => scatter(g, tallKit, tallAt[i], fine));
    short.forEach((g, i) => scatter(g, grassKit, shortAt[i], fine));

    // Great leaves lying over the edge and a few fallen ones inside.
    const leafGeo = colonyLeafShape(THREE);
    [[1, 96, 33], [2, 76, 36], [3, 34, 44]].forEach(([n, hue, light], k) => {
      const map2 = colonyTexture(THREE, colonyLeafPicture(map.seed + n, hue, light));
      made.push(map2);
      const kit = colonyFogged(new THREE.MeshStandardMaterial({ map: map2, roughness: 0.55, side: THREE.DoubleSide }), fog);
      const list = [];
      for (let i = 0; i < (k === 2 ? 5 : 11); i += 1) {
        if (k < 2) {
          const side = Math.floor(luck() * 4), s = 13 + luck() * 10;
          const x = side < 2 ? (side ? 1 : -1) * (COLONY_HALF_X + 17) : luck() * 140 - 70, z = side >= 2 ? (side === 2 ? -1 : 1) * (COLONY_HALF_Z + 16) : luck() * 100 - 50;
          put(list, x, 0.08 + i * 0.03 + k * 0.2, z, s, s, s, Math.atan2(-x, -z) + (luck() - 0.5) * 1.6, (luck() - 0.5) * 0.1);
        } else {
          const x = luck() * 100 - 50, z = luck() * 76 - 38, s = 4 + luck() * 4;
          if (clear(x, z, s * 0.5)) put(list, x, 0.05 + i * 0.004, z, s, s * 0.45, s, luck() * 6);
        }
      }
      scatter(leafGeo, kit, list);
    });

    // Daisies past the edge.
    const daisy = [];
    for (let i = 0; i < 16; i += 1) {
      const a = (i / 16) * 6.283, petal = colonyBall(THREE, 0.2, 0.05, 0.62, 0, 0, 0.72, 12);
      petal.rotateX(-0.22); petal.rotateY(a); petal.translate(0, 3, 0);
      daisy.push([petal, i % 2 ? '#fdf7ea' : '#f1e8f4']);
    }
    daisy.push([colonyBall(THREE, 0.42, 0.26, 0.42, 0, 3.02, 0, 18), (x, y, z) => (Math.sin(x * 40) * Math.sin(z * 40) > 0 ? '#ffc21a' : '#e89a08')]);
    daisy.push([colonyLimb(THREE, [[0, 0, 0], [0.2, 1.6, 0], [0, 3, 0]], 0.1, 0.09), '#4f7a24']);
    const daisies = [];
    for (let i = 0; i < 12; i += 1) {
      const s = 1.3 + luck() * 1.3, x = i % 2 ? (luck() < 0.5 ? -1 : 1) * (COLONY_HALF_X + 3 + luck() * 8) : luck() * 140 - 70, z = i % 2 ? luck() * 90 - 45 : -COLONY_HALF_Z - 3 - luck() * 8;
      put(daisies, x, 0, z, s, s, s, luck() * 6, 0.15);
    }
    scatter(colonyMerge(THREE, daisy), colonyFogged(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }), fog, 0.004), daisies);

    // Dew: clear beads with a bright glint.
    const dewKit = colonyFogged(fine
      ? new THREE.MeshPhysicalMaterial({ color: '#d8f4ff', roughness: 0.03, metalness: 0, clearcoat: 1, transparent: true, opacity: 0.42, envMapIntensity: 3, specularIntensity: 1, depthWrite: false })
      : new THREE.MeshStandardMaterial({ color: '#d8f4ff', roughness: 0.05, transparent: true, opacity: 0.45, depthWrite: false }), fog);
    const dew = [], glints = [];
    for (let i = 0, n = 0; i < 600 && n < 60; i += 1) {
      const x = luck() * 124 - 62, z = luck() * 92 - 46, s = 0.18 + luck() ** 2 * 0.5;
      if (!clear(x, z, 0.3)) continue;
      put(dew, x, s * 0.7, z, s, s * 0.82, s, 0);
      put(glints, x - s * 0.35, s * 1.25, z - s * 0.3, s * 0.16, s * 0.12, s * 0.16, 0);
      n += 1;
    }
    scatter(new THREE.SphereGeometry(1, 24, 18), dewKit, dew, false);
    scatter(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), glints, false);

    // Lily pads on the ponds.
    const pad = new THREE.RingGeometry(0.001, 1, 36, 4, 0.3, 5.75).rotateX(-Math.PI / 2), pads = [];
    const skin = [], at2 = pad.attributes.position;
    for (let i = 0; i < at2.count; i += 1) {
      const x = at2.getX(i), z = at2.getZ(i), d = Math.hypot(x, z), vein = Math.abs(Math.sin(Math.atan2(z, x) * 5.5)) > 0.93 ? 0.06 : 0;
      tint.setHSL(0.27 - d * d * 0.04, 0.55, 0.11 + d * 0.1 + vein + (d > 0.95 ? 0.07 : 0)); skin.push(tint.r, tint.g, tint.b);
      at2.setY(i, d * d * d * 0.09);
    }
    pad.setAttribute('color', new THREE.Float32BufferAttribute(skin, 3)); pad.computeVertexNormals();
    for (const o of map.obstacles) if (o.kind === 'water' && o.r > 5) for (let i = 0; i < 4; i += 1) { const a = luck() * 6.3, d = luck() * o.r * 0.65, s = 0.6 + luck() * 0.9; put(pads, o.x + Math.cos(a) * d, 0.15 + i * 0.004, o.z + Math.sin(a) * d, s, 1, s, luck() * 6); }
    scatter(pad, colonyFogged(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, side: THREE.DoubleSide }), fog), pads, false);

    // Pollen drifting and shafts of light.
    const motes = new Float32Array((fine ? 260 : 90) * 3);
    for (let i = 0; i < motes.length; i += 3) { motes[i] = luck() * 130 - 65; motes[i + 1] = 1 + luck() * 12; motes[i + 2] = luck() * 100 - 50; }
    const moteGeo = new THREE.BufferGeometry();
    moteGeo.setAttribute('position', new THREE.BufferAttribute(motes, 3));
    const pollen = new THREE.Points(moteGeo, new THREE.PointsMaterial({ map: soft, color: '#ffeaa0', size: 0.55, transparent: true, opacity: 0.75, depthWrite: false, blending: THREE.AdditiveBlending }));
    pollen.frustumCulled = false; group.add(pollen);
    const beam = colonyTexture(THREE, colonyCanvas(128, 256, (g, w, h) => {
      for (let x = 0; x < w; x += 1) {
        const a = Math.sin((x / w) * Math.PI) ** 3 * (0.75 + 0.25 * Math.sin(x * 0.35));
        const f = g.createLinearGradient(0, 0, 0, h);
        f.addColorStop(0, 'rgba(255,240,190,0)'); f.addColorStop(0.45, `rgba(255,240,190,${a})`); f.addColorStop(1, 'rgba(255,240,190,0)');
        g.fillStyle = f; g.fillRect(x, 0, 1, h);
      }
    }));
    made.push(beam);
    const beamKit = new THREE.MeshBasicMaterial({ map: beam, transparent: true, opacity: 0.085, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const beams = [];
    for (let i = 0; i < 7; i += 1) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(5 + luck() * 9, 70), beamKit);
      m.position.set(-55 + i * 18 + luck() * 10, 16, -30 + luck() * 50); m.rotation.set(-0.35, 0, -0.55);
      m.renderOrder = 7; group.add(m); beams.push(m);
    }

    // What there is to gather.
    const piles = new Map();
    const berryKit = colonyFogged(fine ? new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.12 }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22 }), fog);
    const amberKit = colonyFogged(new THREE.MeshStandardMaterial({ color: '#f08a0c', emissive: '#8a3400', emissiveIntensity: 0.9, roughness: 0.06, metalness: 0.15, transparent: true, opacity: 0.9 }), fog);
    for (const r of state.resources) {
      const heap = new THREE.Group(), goods = new THREE.Group();
      heap.position.set(r.x, 0, r.z); heap.add(goods);
      if (r.kind === 'food') {
        const fruit = [], leaves = [];
        [[0, 0, 0.95], [1.3, 0.3, 0.75], [-1.1, 0.7, 0.8], [-0.4, -1.2, 0.7], [0.8, -0.9, 0.62], [0.2, 1.3, 0.6], [-1.6, -0.6, 0.5], [1.7, -0.6, 0.45]].forEach(([x, z, s], i) => {
          const hue = i % 3 === 2 ? '#8a1f6a' : '#d61c2c';
          for (let k = 0; k < 11; k += 1) {
            const a = k * 2.4, up = k / 11, d = Math.sin(Math.PI * (0.15 + up * 0.75)) * s * 0.62;
            fruit.push([colonyBall(THREE, s * 0.36, s * 0.36, s * 0.36, x + Math.cos(a) * d, s * 0.35 + up * s * 0.85, z + Math.sin(a) * d, 10), k % 4 ? hue : colonyShade(hue, 1.25)]);
          }
          if (i < 5) fruit.push([colonyLimb(THREE, [[x, s * 1.25, z], [x + 0.2, s * 1.7, z + 0.1]], 0.07, 0.03), '#5d7a24']);
        });
        const body = new THREE.Mesh(colonyMerge(THREE, fruit), berryKit);
        body.castShadow = body.receiveShadow = true; goods.add(body);
        for (let i = 0; i < 5; i += 1) {
          const leaf = colonyBall(THREE, 0.55, 0.06, 1.3, 0, 0.1, 1.2, 14);
          leaf.rotateY(i * 1.26 + 0.3);
          leaves.push([leaf, i % 2 ? '#4f8128' : '#679c30']);
        }
        const skirt = new THREE.Mesh(colonyMerge(THREE, leaves), solidKit({ roughness: 0.55 }));
        skirt.receiveShadow = true; heap.add(skirt);
      } else {
        const bark = new THREE.Mesh(colonyMerge(THREE, [
          [colonyLimb(THREE, [[-2, 0.25, 0.6], [-0.3, 0.55, 0], [1.9, 0.3, -0.7]], 0.55, 0.42, 10), (x, y, z) => (Math.sin(x * 9 + z * 5) > 0.2 ? '#6b4526' : '#4f3219')],
          [colonyLimb(THREE, [[0.2, 0.6, -0.1], [0.7, 1.4, 0.3], [0.9, 2.1, 0.2]], 0.24, 0.1, 8), '#5c3b20'],
        ]), solidKit({ roughness: 0.9 }));
        bark.castShadow = bark.receiveShadow = true; heap.add(bark);
        [[-1.1, 1, 0.45, 0.6], [-0.1, 1.15, -0.1, 0.85], [1, 0.95, -0.5, 0.6], [0.3, 0.9, 0.6, 0.45], [0.9, 2.1, 0.2, 0.4], [-1.5, 0.4, -0.4, 0.45], [1.4, 0.35, 0.8, 0.5]].forEach(([x, y, z, s], i) => {
          const drop = new THREE.Mesh(colonyStone(THREE, i + 3, 5).scale(s, s * 1.6, s), amberKit);
          drop.geometry.deleteAttribute('color'); drop.position.set(x, y, z); drop.rotation.set(i * 0.2, i * 2, 0.1); drop.castShadow = true; goods.add(drop);
        });
      }
      group.add(heap); piles.set(r.id, goods);
    }

    return {
      group, piles, pollen, beams, houses: new Map(),
      dispose() {
        world.remove(group);
        group.traverse((o) => { o.geometry?.dispose(); if (o.material) [].concat(o.material).forEach((m) => m.dispose()); });
        made.forEach((t) => t.dispose());
      },
    };
  }

  /* ---------------- buildings ---------------- */
  const houseShapes = new Map();
  const houseKit = solidKit({ roughness: 0.85, side: THREE.DoubleSide });
  const lampKit = colonyFogged(new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide }), fog);
  function houseShape(type, team) {
    const key = `${type}${team}`;
    if (!houseShapes.has(key)) houseShapes.set(key, colonyHouse(THREE, type, sides[team], 11 + type.length + team));
    return houseShapes.get(key);
  }
  function houseMesh(b) {
    const shape = houseShape(b.type, b.team), g = new THREE.Group();
    const body = new THREE.Mesh(shape.body, houseKit), glow = new THREE.Mesh(shape.glow, lampKit);
    body.castShadow = body.receiveShadow = true;
    g.add(body, glow);
    g.position.set(b.x, 0, b.z); g.rotation.y = Math.atan2(-b.x, -b.z) * 0.18;
    world.add(g);
    return g;
  }
  const ghost = new THREE.Group();
  const ghostKit = new THREE.MeshBasicMaterial({ color: '#8dff6a', transparent: true, opacity: 0.4, depthWrite: false });
  const ghostBody = new THREE.Mesh(new THREE.BufferGeometry(), ghostKit);
  const ghostRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1, 48).rotateX(-Math.PI / 2), ghostKit);
  ghostRing.position.y = 0.2; ghost.add(ghostBody, ghostRing); ghost.visible = false; scene.add(ghost);

  /* ---------------- camera ---------------- */
  const view = { x: 0, z: 0, far: 52, wantX: 0, wantZ: 0, wantFar: 52, shake: 0 };
  const TILT = 0.98;
  const look = (x, z) => { const edge = 8 + Math.max(0, view.wantFar - 46) * 0.55; view.wantX = colonyClamp(x, -COLONY_HALF_X + edge, COLONY_HALF_X - edge); view.wantZ = colonyClamp(z, -COLONY_HALF_Z + 4, COLONY_HALF_Z - 2); };
  function placeCamera(dt) {
    const k = 1 - Math.exp(-dt * 12);
    view.x += (view.wantX - view.x) * k; view.z += (view.wantZ - view.z) * k; view.far += (view.wantFar - view.far) * k;
    view.shake = Math.max(0, view.shake - dt * 2);
    const far = view.far * Math.max(1, Math.min(1.7, 1.25 / (camera.aspect || 1.6)));
    const jig = view.shake * Math.sin(clock * 60) * 0.4;
    camera.position.set(view.x + jig, Math.sin(TILT) * far, view.z + Math.cos(TILT) * far);
    camera.lookAt(view.x + jig, 0, view.z);
    camera.updateMatrixWorld();
    sun.target.position.set(view.x, 0, view.z - 4);
    sun.position.set(view.x - 38, 62, view.z - 24);
    sun.target.updateMatrixWorld();
  }
  const rect = () => canvas.getBoundingClientRect();
  const ray = new THREE.Raycaster(), floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.3), hitPoint = new THREE.Vector3(), seen = new THREE.Vector3();
  function ground(px, py) {
    const r = rect();
    ray.setFromCamera({ x: ((px - r.left) / r.width) * 2 - 1, y: -((py - r.top) / r.height) * 2 + 1 }, camera);
    return ray.ray.intersectPlane(floorPlane, hitPoint) ? { x: hitPoint.x, z: hitPoint.z } : null;
  }
  function screen(x, y, z) {
    const r = rect();
    seen.set(x, y, z).project(camera);
    return { x: r.left + (seen.x * 0.5 + 0.5) * r.width, y: r.top + (-seen.y * 0.5 + 0.5) * r.height };
  }
  /* What is under the pointer: a unit, then a building, then something to gather. */
  function thingAt(px, py, reach = 26) {
    let best = null, low = reach;
    for (const u of state.units) {
      if (u.team !== 0 && !colonySees(state, u.x, u.z)) continue;
      const s = screen(u.x, 0.6, u.z), d = Math.hypot(s.x - px, s.y - py) - (u.type === 'beetle' ? 14 : 0);
      if (d < low) { low = d; best = u; }
    }
    if (best) return best;
    const at = ground(px, py);
    for (const b of state.buildings) {
      if (b.team !== 0 && !state.seen[colonyCellOf(b.x, b.z)]) continue;
      const s = screen(b.x, b.radius * 0.6, b.z), edge = screen(b.x + b.radius, b.radius * 0.6, b.z);
      if (Math.hypot(s.x - px, s.y - py) < Math.abs(edge.x - s.x) * 1.05 || (at && Math.hypot(at.x - b.x, at.z - b.z) < b.radius)) return b;
    }
    if (at) for (const r of state.resources) if (r.amount > 0 && state.seen[colonyCellOf(r.x, r.z)] && Math.hypot(at.x - r.x, at.z - r.z) < r.radius + 1) return r;
    return null;
  }

  /* ---------------- controls of the war ---------------- */
  const mineUnits = () => selected.map((id) => state.byId.get(id)).filter((t) => t && t.kind === 'unit' && t.team === 0);
  function note(text, seconds = 2.4) { ui.note.textContent = text; ui.note.style.opacity = 1; noteTime = seconds; }
  function select(what, add = false) {
    let ids = what;
    if (what === 'army') ids = state.units.filter((u) => u.team === 0 && u.type !== 'worker').map((u) => u.id);
    else if (what === 'workers') ids = state.units.filter((u) => u.team === 0 && u.type === 'worker').map((u) => u.id);
    else if (what === 'idle') {
      const idle = state.units.filter((u) => u.team === 0 && u.type === 'worker' && !u.order);
      ids = idle.length ? [idle[0].id] : [];
      if (idle.length) look(idle[0].x, idle[0].z); else note('No idle workers');
    } else if (what === 'home') {
      const nest = state.buildings.find((b) => b.team === 0 && b.type === 'nest');
      if (nest) { look(nest.x, nest.z); ids = [nest.id]; } else ids = [];
    }
    selected = add ? [...new Set([...selected, ...ids])] : ids;
    placing = null; buttonsKey = '';
    if (selected.length) audio.play('select');
    return selected;
  }
  function order(x, z, target = null, force = false) {
    const ids = mineUnits().map((u) => u.id);
    const building = state.byId.get(selected[0]);
    if (!ids.length) {
      if (building?.kind === 'building' && building.team === 0) { building.rally = target === null ? { x, z } : { target }; mark(x, z, '#ffe07a'); note('Rally point set'); audio.play('order'); }
      return 0;
    }
    const thing = target === null ? null : state.byId.get(target);
    colonyOrder(state, ids, { x, z, target, force });
    mark(thing ? thing.x : x, thing ? thing.z : z, thing && thing.team === 1 ? '#ff5236' : thing && thing.amount ? '#ffd23c' : '#9dff5a', thing?.radius);
    audio.play('order');
    return ids.length;
  }
  function mark(x, z, colour, size = 1.2) { marker.position.set(x, 0.25, z); marker.material.color.set(colour); marker.userData.size = size + 0.3; markerLife = 0.8; }
  function startPlacing(type) {
    const kind = COLONY_BUILDINGS[type], purse = state.teams[0];
    if (purse.food < kind.food || purse.resin < kind.resin) { note(`Not enough for a ${kind.name.toLowerCase()}: ${kind.food} food, ${kind.resin} resin`); audio.play('deny'); return false; }
    placing = type;
    ghostBody.geometry = houseShape(type, 0).body;
    ghostRing.scale.setScalar(kind.radius + 0.6);
    const at = pointer.seen ? ground(pointer.x, pointer.y) : null;
    ghost.position.set(at?.x ?? view.x, 0, at?.z ?? view.z);
    note(`Tap clear ground to place the ${kind.name.toLowerCase()}`, 5);
    buttonsKey = '';
    return true;
  }
  function build(type, x, z) {
    const b = colonyBuild(state, 0, type, x, z, mineUnits().filter((u) => u.type === 'worker').map((u) => u.id));
    if (b) { placing = null; buttonsKey = ''; note(`${COLONY_BUILDINGS[type].name} started`); } else { note('Cannot build there'); audio.play('deny'); }
    return b;
  }
  function train(type, from) {
    const kind = COLONY_UNITS[type];
    const homes = state.buildings.filter((b) => b.team === 0 && b.type === kind.from && b.built >= 1);
    const b = homes.find((h) => h.id === (from ?? selected[0])) || homes.sort((a, c) => a.queue.length - c.queue.length)[0];
    if (!b) { note(`Build a ${COLONY_BUILDINGS[kind.from].name.toLowerCase()} first`); audio.play('deny'); return false; }
    const ok = colonyTrain(state, b.id, type);
    if (!ok) {
      const pop = colonyPopulation(state, 0), purse = state.teams[0];
      note(purse.food < kind.food || purse.resin < kind.resin ? `Not enough: ${kind.food} food, ${kind.resin} resin` : pop.used + kind.pop > pop.cap ? 'No room: build a brood chamber' : 'The queue is full');
      audio.play('deny');
    } else audio.play('select');
    return ok;
  }

  /* ---------------- the screen around the world ---------------- */
  const style = doc.createElement('style'); style.textContent = COLONY_CSS; doc.head.appendChild(style);
  const root = doc.createElement('div'); root.className = 'colony-ui';
  root.innerHTML = `<div class="colony-blur top"></div><div class="colony-blur low"></div><div class="colony-veil"></div>
    <div class="colony-panel colony-goal"><b>${sides[0].label} against ${sides[1].label.toLowerCase()}</b><p>Destroy the enemy queen nest and keep yours. Drag to select, right click to order, arrows or WASD to look, wheel to zoom. H nest, Q army, E idle worker, M sound.</p></div>
    <div class="colony-panel colony-top"></div><div class="colony-note" style="opacity:0"></div><div class="colony-box"></div>
    <div class="colony-quick"><button class="colony-btn" data-q="army">Army</button><button class="colony-btn" data-q="idle">Idle</button><button class="colony-btn" data-q="home">Nest</button><button class="colony-btn" data-q="box">Box</button><button class="colony-btn" data-q="mute">Sound</button></div>
    <div class="colony-panel colony-map"><canvas width="256" height="192"></canvas></div>
    <div class="colony-panel colony-info"></div><div class="colony-panel colony-card"></div>
    <div class="colony-end"><h1></h1><p></p><button class="colony-btn" data-q="again">Play again</button></div>`;
  element.appendChild(root);
  const part = (name) => root.querySelector(`.colony-${name}`);
  const ui = { top: part('top'), note: part('note'), box: part('box'), info: part('info'), card: part('card'), end: part('end'), goal: part('goal'), map: root.querySelector('canvas') };
  if (!fine) root.querySelectorAll('.colony-blur').forEach((b) => b.remove());

  /* Portraits for the buttons, taken from the models themselves. */
  const pictures = {};
  function portraits() {
    const eye = new THREE.PerspectiveCamera(28, 1, 1, 200), box = new THREE.Box3(), size = new THREE.Vector3(), middle = new THREE.Vector3();
    const before = renderer.getViewport(new THREE.Vector4()), ratio = renderer.getPixelRatio(), full = renderer.getSize(new THREE.Vector2());
    const clearWas = renderer.getClearAlpha(), backdrop = scene.background, haze = scene.fog.near, lit = fogData.slice(), hidden = [world, ants, ghost].filter((g) => g.visible);
    // Full light and nothing else about while the pictures are taken.
    for (let i = 0; i < fogData.length; i += 4) { fogData[i] = 255; fogData[i + 3] = 255; }
    fogMap.needsUpdate = true;
    hidden.forEach((g) => { g.visible = false; });
    scene.background = null; scene.fog.near = 1e4; scene.fog.far = 2e4;
    renderer.setSize(Math.max(160, full.x), Math.max(160, full.y), false);
    renderer.setClearAlpha(0);
    const shoot = (name, object, turn) => {
      object.rotation.y = turn; scene.add(object); object.updateMatrixWorld(true);
      box.setFromObject(object); box.getSize(size); box.getCenter(middle);
      const reach = Math.max(size.x, size.y * 1.1, size.z) * 0.98 + 0.15;
      eye.position.set(middle.x, middle.y + reach * 0.85, middle.z + reach * 1.6); eye.lookAt(middle);
      renderer.setViewport(0, 0, 128, 128); renderer.setScissor(0, 0, 128, 128); renderer.setScissorTest(true);
      renderer.render(scene, eye);
      const px = Math.round(128 * ratio);
      pictures[name] = colonyCanvas(128, 128, (g) => g.drawImage(canvas, 0, canvas.height - px, px, px, 0, 0, 128, 128)).toDataURL();
      scene.remove(object);
    };
    const one = new THREE.Object3D(), tone = new THREE.Color();
    const single = (geometry, material, places, colourOf) => {
      const m = new THREE.InstancedMesh(geometry, material, places.length);
      places.forEach(([x, y, z, ry], i) => { one.position.set(x, y, z); one.rotation.set(0, ry, 0); one.updateMatrix(); m.setMatrixAt(i, one.matrix); m.setColorAt(i, tone.set(colourOf)); });
      m.castShadow = m.receiveShadow = true;
      return m;
    };
    for (const type of Object.keys(COLONY_UNITS)) {
      const g = new THREE.Group();
      const places = [0, 1, 2, 3, 4, 5].map((i) => { const s = i < 3 ? 1 : -1, k = i % 3; return [s * 0.13, 0.4, 0.26 - k * 0.18, (s > 0 ? 0 : Math.PI) - s * [0.65, 0, -0.75][k]]; });
      const body = single(bodies[type].geometry, bodyKit, [[0, 0, 0, 0]], sides[0].body), limbs = single(legs.geometry, legs.material, places, sides[0].body);
      g.add(body, limbs);
      shoot(type, g, 0.85);
      body.dispose(); limbs.dispose();
    }
    for (const type of Object.keys(COLONY_BUILDINGS)) {
      const shape = houseShape(type, 0), g = new THREE.Group(), body = new THREE.Mesh(shape.body, houseKit);
      body.castShadow = body.receiveShadow = true;
      g.add(body, new THREE.Mesh(shape.glow, lampKit));
      shoot(type, g, 0.3);
    }
    renderer.setScissorTest(false); renderer.setClearAlpha(clearWas); renderer.setViewport(before);
    renderer.setSize(full.x, full.y, false);
    fogData.set(lit); fogMap.needsUpdate = true;
    hidden.forEach((g) => { g.visible = true; });
    scene.background = backdrop; scene.fog.near = haze; scene.fog.far = 260;
    buttonsKey = '';
  }

  const cost = (k) => `<u>${k.food}<s>${k.resin || 0}</s></u>`;
  function commands() {
    const picked = selected.map((id) => state.byId.get(id)).filter(Boolean);
    const first = picked[0], list = [];
    if (first?.kind === 'building' && first.team === 0 && first.built >= 1) {
      for (const [type, k] of Object.entries(COLONY_UNITS)) if (k.from === first.type) list.push({ act: 'train', type, name: k.name, k });
    }
    if (!first || picked.some((u) => u.type === 'worker' && u.team === 0)) {
      for (const [type, k] of Object.entries(COLONY_BUILDINGS)) list.push({ act: 'build', type, name: k.name, k });
    } else if (first.kind === 'unit') {
      for (const [type, k] of Object.entries(COLONY_UNITS)) if (type !== 'worker') list.push({ act: 'train', type, name: k.name, k });
    }
    return list;
  }
  let shown = [];
  function hud() {
    const purse = state.teams[0], pop = colonyPopulation(state, 0), time = Math.floor(state.time);
    ui.top.innerHTML = `<span><i style="background:#e0344a"></i>${Math.floor(purse.food)} <small>food</small></span><span><i style="background:#ffb01f"></i>${Math.floor(purse.resin)} <small>resin</small></span><span><i style="background:${sides[0].flag}"></i>${pop.used}/${pop.cap} <small>ants</small></span><span>${Math.floor(time / 60)}:${String(time % 60).padStart(2, '0')}</span>`;
    selected = selected.filter((id) => state.byId.has(id));
    const picked = selected.map((id) => state.byId.get(id)), first = picked[0];
    let info = '';
    if (!first) {
      const idle = state.units.filter((u) => u.team === 0 && u.type === 'worker' && !u.order).length;
      info = `<b>Your colony</b><p>${idle ? `${idle} idle worker${idle > 1 ? 's' : ''}. ` : ''}Pick a building below, or drag over your ants.</p>`;
    } else if (picked.length > 1) {
      const count = {};
      for (const u of picked) count[u.type] = (count[u.type] || 0) + 1;
      info = `<b>${picked.length} selected</b><div class="colony-chips">${Object.entries(count).map(([t, n]) => `<span><img src="${pictures[t] || ''}" alt="">${n}</span>`).join('')}</div>`;
    } else if (first.kind === 'building') {
      const k = COLONY_BUILDINGS[first.type];
      info = `<b>${first.team ? 'Enemy ' : ''}${k.name}</b><p>${first.built < 1 ? `Building ${Math.floor(first.built * 100)}%` : `Strength ${Math.ceil(first.hp)} / ${first.max}`}</p><div class="colony-bar"><i style="width:${(first.built < 1 ? first.built : first.hp / first.max) * 100}%"></i></div>`;
      if (first.team === 0 && first.queue.length) info += `<div class="colony-queue">${first.queue.map((q, i) => `<span><img src="${pictures[q.type] || ''}" alt="">${i ? '' : `${Math.ceil(q.left)}s`}</span>`).join('')}</div>`;
    } else if (first.kind === 'unit') {
      const k = COLONY_UNITS[first.type];
      info = `<b>${first.team ? 'Enemy ' : ''}${k.name}</b><p>Strength ${Math.ceil(first.hp)} / ${first.max}. Attack ${k.damage}${k.range > 3 ? ', ranged' : ''}.</p><div class="colony-bar"><i style="width:${(first.hp / first.max) * 100}%"></i></div>`;
    } else info = `<b>${first.kind === 'food' ? 'Berry heap' : 'Resin seep'}</b><p>${Math.ceil(first.amount)} left. Right click with workers to gather.</p>`;
    if (ui.info.innerHTML !== info) ui.info.innerHTML = info;
    shown = commands();
    const key = shown.map((c) => c.act + c.type).join() + placing;
    if (key !== buttonsKey) {
      buttonsKey = key;
      ui.card.innerHTML = shown.map((c, i) => `<button class="colony-btn" data-i="${i}" title="${c.name}: ${c.k.food} food, ${c.k.resin || 0} resin"><kbd>${i + 1}</kbd><img src="${pictures[c.type] || ''}" alt=""><em>${c.name}</em>${cost(c.k)}</button>`).join('');
    }
    [...ui.card.children].forEach((b, i) => {
      const c = shown[i];
      b.classList.toggle('off', purse.food < c.k.food || purse.resin < c.k.resin);
      b.classList.toggle('on', c.act === 'build' && placing === c.type);
    });
    root.classList.toggle('small', element.clientWidth < 900 || element.clientHeight < 500);
  }
  function command(i) {
    const c = shown[i];
    if (!c) return;
    if (c.act === 'build') startPlacing(c.type); else train(c.type);
    hud();
  }

  /* Minimap. */
  const mapGround = colonyCanvas(256, 192, () => {});
  function drawMapGround(map) {
    const g = mapGround.getContext('2d');
    g.fillStyle = '#6d6a34'; g.fillRect(0, 0, 256, 192);
    for (const o of map.obstacles) { g.fillStyle = o.kind === 'water' ? '#2e7f95' : o.kind === 'pebble' ? '#9a917e' : '#b8603a'; g.beginPath(); g.arc((o.x + COLONY_HALF_X) * 2, (o.z + COLONY_HALF_Z) * 2, o.r * 2, 0, 6.3); g.fill(); }
  }
  const fogCanvas = colonyCanvas(COLONY_COLS, COLONY_ROWS, () => {});
  function minimap() {
    const g = ui.map.getContext('2d'), mx = (x) => (x + COLONY_HALF_X) * 2, mz = (z) => (z + COLONY_HALF_Z) * 2;
    g.drawImage(mapGround, 0, 0);
    const f = fogCanvas.getContext('2d'), image = f.createImageData(COLONY_COLS, COLONY_ROWS);
    for (let i = 0; i < fogNow.length; i += 1) { image.data[i * 4 + 1] = 10; image.data[i * 4 + 2] = 14; image.data[i * 4 + 3] = fogNow[i] > 0.75 ? 0 : fogNow[i] > 0.3 ? 110 : 205; }
    f.putImageData(image, 0, 0);
    g.drawImage(fogCanvas, 0, 0, 256, 192);
    for (const r of state.resources) if (r.amount > 0 && state.seen[colonyCellOf(r.x, r.z)]) { g.fillStyle = r.kind === 'food' ? '#ff5468' : '#ffc12e'; g.fillRect(mx(r.x) - 3, mz(r.z) - 3, 6, 6); }
    for (const b of state.buildings) if (b.team === 0 || state.seen[colonyCellOf(b.x, b.z)]) {
      g.fillStyle = sides[b.team].map; const s = b.radius * 3;
      g.fillRect(mx(b.x) - s / 2, mz(b.z) - s / 2, s, s); g.strokeStyle = '#140f08'; g.strokeRect(mx(b.x) - s / 2, mz(b.z) - s / 2, s, s);
    }
    for (const u of state.units) if (u.team === 0 || colonySees(state, u.x, u.z)) { g.fillStyle = sides[u.team].map; g.fillRect(mx(u.x) - 2, mz(u.z) - 2, 4, 4); }
    const r = rect(), corners = [[r.left, r.top], [r.right, r.top], [r.right, r.bottom], [r.left, r.bottom]].map(([x, y]) => ground(x, y));
    if (corners.every(Boolean)) { g.strokeStyle = 'rgba(255,248,220,0.9)'; g.lineWidth = 1.5; g.beginPath(); corners.forEach((c, i) => (i ? g.lineTo(mx(c.x), mz(c.z)) : g.moveTo(mx(c.x), mz(c.z)))); g.closePath(); g.stroke(); }
  }

  /* ---------------- hands ---------------- */
  const keys = new Set(), touches = new Map(), pointer = { x: 0, y: 0, seen: false };
  let drag = null, boxMode = false, lastTap = { time: 0, id: 0 }, pinch = 0;
  const listeners = [];
  const on = (target, name, fn, options) => { target.addEventListener(name, fn, options); listeners.push([target, name, fn, options]); };
  const showBox = (d) => {
    const r = element.getBoundingClientRect();
    Object.assign(ui.box.style, { display: 'block', left: `${Math.min(d.x, d.nx) - r.left}px`, top: `${Math.min(d.y, d.ny) - r.top}px`, width: `${Math.abs(d.nx - d.x)}px`, height: `${Math.abs(d.ny - d.y)}px` });
  };
  function boxSelect(d, add) {
    const [x0, x1, y0, y1] = [Math.min(d.x, d.nx), Math.max(d.x, d.nx), Math.min(d.y, d.ny), Math.max(d.y, d.ny)];
    let got = state.units.filter((u) => { if (u.team !== 0) return false; const s = screen(u.x, 0.5, u.z); return s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1; });
    // A box round a mixed crowd takes the army and leaves the workers to their work.
    if (got.some((u) => u.type !== 'worker')) got = got.filter((u) => u.type !== 'worker');
    if (got.length) select(got.map((u) => u.id), add);
    else if (!add) select([]);
  }
  function tap(px, py, touch, shift) {
    const at = ground(px, py);
    if (placing) { if (at) build(placing, at.x, at.z); return; }
    const thing = thingAt(px, py, touch ? 34 : 24);
    const armed = mineUnits().length > 0;
    if (thing && thing.team === 0 && !(touch && armed && thing.kind === 'building' && thing.built < 1)) {
      const now = clock;
      if (thing.kind === 'unit' && lastTap.id === thing.id && now - lastTap.time < 0.4) {
        select(state.units.filter((u) => u.team === 0 && u.type === thing.type && Math.hypot(u.x - thing.x, u.z - thing.z) < 30).map((u) => u.id));
      } else select([thing.id], shift);
      lastTap = { time: now, id: thing.id };
    } else if (touch && armed && at) order(at.x, at.z, thing ? thing.id : null);
    else if (thing) select([thing.id]);
    else if (!shift) select([]);
  }
  on(canvas, 'contextmenu', (e) => e.preventDefault());
  on(canvas, 'pointerdown', (e) => {
    audio.wake();
    e.preventDefault();
    canvas.setPointerCapture?.(e.pointerId);
    pointer.x = e.clientX; pointer.y = e.clientY; pointer.seen = true;
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) { const [a, b] = [...touches.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); drag = { kind: 'pinch', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; ui.box.style.display = 'none'; return; }
      drag = { kind: boxMode ? 'box' : 'touch', x: e.clientX, y: e.clientY, nx: e.clientX, ny: e.clientY, moved: false, id: e.pointerId };
    } else if (e.button === 0) drag = { kind: 'box', x: e.clientX, y: e.clientY, nx: e.clientX, ny: e.clientY, moved: false };
    else if (e.button === 1) drag = { kind: 'pan', x: e.clientX, y: e.clientY };
    else if (e.button === 2) {
      if (placing) { placing = null; return; }
      const at = ground(e.clientX, e.clientY), thing = thingAt(e.clientX, e.clientY);
      if (at) order(at.x, at.z, thing ? thing.id : null, e.shiftKey);
    }
  });
  const slide = (dx, dy) => { const k = view.far / Math.max(300, rect().height) * 0.66; look(view.wantX - dx * k, view.wantZ - dy * k * 1.2); view.x = view.wantX; view.z = view.wantZ; };
  on(canvas, 'pointermove', (e) => {
    pointer.x = e.clientX; pointer.y = e.clientY; pointer.seen = true;
    if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (placing) { const at = ground(e.clientX, e.clientY); if (at) ghost.position.set(at.x, 0, at.z); }
    if (!drag) return;
    if (drag.kind === 'pinch') {
      if (touches.size < 2) return;
      const [a, b] = [...touches.values()], apart = Math.hypot(a.x - b.x, a.y - b.y), x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
      view.wantFar = colonyClamp(view.wantFar * (pinch / Math.max(10, apart)), 26, 84); pinch = apart;
      slide(x - drag.x, y - drag.y); drag.x = x; drag.y = y;
    } else if (drag.kind === 'pan') { slide(e.clientX - drag.x, e.clientY - drag.y); drag.x = e.clientX; drag.y = e.clientY; }
    else {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > (e.pointerType === 'touch' ? 10 : 5)) drag.moved = true;
      if (drag.kind === 'box') { drag.nx = e.clientX; drag.ny = e.clientY; if (drag.moved && !placing) showBox(drag); }
      else if (drag.moved) { slide(e.clientX - drag.nx, e.clientY - drag.ny); drag.nx = e.clientX; drag.ny = e.clientY; }
    }
  });
  const lift = (e) => {
    touches.delete(e.pointerId);
    ui.box.style.display = 'none';
    if (!drag) return;
    if (drag.kind === 'pinch') { if (!touches.size) drag = null; return; }
    if (e.type !== 'pointercancel') {
      if (drag.kind === 'box' && drag.moved && !placing) boxSelect(drag, e.shiftKey);
      else if ((drag.kind === 'box' || drag.kind === 'touch') && !drag.moved) tap(e.clientX, e.clientY, e.pointerType === 'touch', e.shiftKey);
    }
    drag = null; hud();
  };
  on(canvas, 'pointerup', lift);
  on(canvas, 'pointercancel', lift);
  on(canvas, 'wheel', (e) => { e.preventDefault(); view.wantFar = colonyClamp(view.wantFar * (e.deltaY > 0 ? 1.12 : 0.89), 26, 84); }, { passive: false });
  on(win, 'keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    audio.wake();
    const k = e.key.toLowerCase();
    if (k.startsWith('arrow') || k === ' ') e.preventDefault();
    keys.add(k);
    if (e.repeat) return;
    if (k >= '1' && k <= '9') command(Number(k) - 1);
    else if (k === 'escape') { if (placing) placing = null; else select([]); }
    else if (k === 'h' || k === ' ') select('home');
    else if (k === 'q') select('army');
    else if (k === 'e') select('idle');
    else if (k === 'm') note(audio.mute() ? 'Sound off' : 'Sound on');
  });
  on(win, 'keyup', (e) => keys.delete(e.key.toLowerCase()));
  on(win, 'blur', () => keys.clear());
  on(root, 'pointerdown', (e) => {
    const b = e.target.closest?.('button');
    if (!b) return;
    e.preventDefault(); audio.wake();
    if (b.dataset.i !== undefined) command(Number(b.dataset.i));
    else if (b.dataset.q === 'box') { boxMode = !boxMode; b.classList.toggle('on', boxMode); note(boxMode ? 'Drag one finger to select' : 'Drag one finger to look around'); }
    else if (b.dataset.q === 'mute') note(audio.mute() ? 'Sound off' : 'Sound on');
    else if (b.dataset.q === 'again') restart(state.seed + 1);
    else if (b.dataset.q) { select(b.dataset.q); hud(); }
  });
  let mapDrag = false;
  const mapAt = (e) => { const r = ui.map.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * COLONY_HALF_X * 2 - COLONY_HALF_X, z: ((e.clientY - r.top) / r.height) * COLONY_HALF_Z * 2 - COLONY_HALF_Z }; };
  on(ui.map, 'contextmenu', (e) => e.preventDefault());
  on(ui.map, 'pointerdown', (e) => {
    e.preventDefault(); audio.wake();
    const at = mapAt(e);
    if (e.button === 2) { order(at.x, at.z); return; }
    mapDrag = true; ui.map.setPointerCapture?.(e.pointerId); look(at.x, at.z);
  });
  on(ui.map, 'pointermove', (e) => { if (mapDrag) { const at = mapAt(e); look(at.x, at.z); } });
  on(ui.map, 'pointerup', () => { mapDrag = false; });

  function resize() {
    const w = element === doc.body ? win.innerWidth : element.clientWidth, h = element === doc.body ? win.innerHeight : element.clientHeight || win.innerHeight;
    renderer.setSize(w, h);
    camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix();
  }
  on(win, 'resize', resize);

  /* ---------------- drawing the living things ---------------- */
  const m4 = new THREE.Matrix4(), local = new THREE.Matrix4(), q = new THREE.Quaternion(), qy = new THREE.Quaternion(), v = new THREE.Vector3(), s3 = new THREE.Vector3(), euler = new THREE.Euler(), colour = new THREE.Color();
  const hips = [[0.14, 0.4, 0.27], [0.15, 0.39, 0.1], [0.12, 0.39, -0.07]], splay = [0.68, -0.05, -0.8], reachOf = [0.95, 1.02, 1.2];
  const corpses = [];
  const set = (mesh, i, x, y, z, sx, sy, sz, ry = 0, tint) => {
    euler.set(0, ry, 0); q.setFromEuler(euler);
    m4.compose(v.set(x, y, z), q, s3.set(sx, sy, sz));
    mesh.setMatrixAt(i, m4);
    if (tint) mesh.setColorAt(i, colour.set(tint));
  };
  const flush = (mesh, count) => { mesh.count = count; mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; };
  const unitMatrix = new THREE.Matrix4();
  function drawAnts(dt) {
    const counts = { worker: 0, soldier: 0, spitter: 0, beetle: 0 };
    let nl = 0, nb = 0, na = 0, nr = 0, np = 0, nh = 0, nload = 0;
    const chosen = new Set(selected);
    const bar = (x, y, z, wide, share, team) => {
      if (nh >= ROOM + 60) return;
      m4.compose(v.set(x, y, z), camera.quaternion, s3.set(wide + 0.1, 0.24, 1)); barBack.setMatrixAt(nh, m4);
      const left = v.set(-wide / 2, 0, 0).applyQuaternion(camera.quaternion);
      left.x += x; left.y += y; left.z += z;
      m4.compose(left, camera.quaternion, s3.set(Math.max(0.01, wide * share), 0.15, 1)); barFill.setMatrixAt(nh, m4);
      barFill.setColorAt(nh, colour.set(team ? '#ff5a3c' : share > 0.6 ? '#8ee04a' : share > 0.3 ? '#ffc23c' : '#ff6a3c'));
      nh += 1;
    };
    const drawOne = (type, team, x, z, face, gait, moving, size, opts) => {
      const i = counts[type];
      if (i >= ROOM) return;
      counts[type] = i + 1;
      const big = type === 'beetle', scale = size;
      const bob = moving ? Math.abs(Math.sin(gait)) * 0.035 : Math.sin(clock * 2.2 + opts.id) * 0.012;
      euler.set(opts.nod, face, moving ? Math.sin(gait) * 0.045 : opts.roll, 'YXZ'); q.setFromEuler(euler);
      const ahead = opts.lunge;
      unitMatrix.compose(v.set(x + Math.sin(face) * ahead, bob * scale + opts.sink, z + Math.cos(face) * ahead), q, s3.setScalar(scale));
      bodies[type].setMatrixAt(i, unitMatrix);
      colour.set(sides[team].body);
      if (type === 'worker') colour.lerp(tintLight, 0.16);
      if (big) colour.multiplyScalar(0.72);
      if (opts.hit > 0) colour.multiplyScalar(1.7).lerp(white, 0.035);
      bodies[type].setColorAt(i, colour);
      for (let side = 0; side < 2; side += 1) for (let k = 0; k < 3; k += 1) {
        const dir = side ? -1 : 1, phase = gait + ((k + side) % 2 ? Math.PI : 0) + (k === 2 ? 0.25 : 0);
        const swing = moving ? Math.sin(phase) * 0.34 : Math.sin(clock * 1.3 + opts.id + k * 2) * 0.02;
        const up = moving ? Math.max(0, Math.cos(phase)) * 0.38 : opts.curl;
        const yaw = (side ? Math.PI : 0) - dir * (splay[k] + swing);
        const hip = hips[k], wide = big ? 2.4 : 1;
        local.compose(v.set(dir * hip[0] * wide, hip[1], hip[2] * (big ? 1.8 : 1) - (big ? 0.1 : 0)), qy.setFromEuler(euler.set(0, yaw, up, 'YXZ')), s3.set(reachOf[k] * (big ? 0.86 : 1), 1, big ? 1.9 : 1));
        if (big) local.elements[5] *= 1.1;
        m4.multiplyMatrices(unitMatrix, local);
        legs.setMatrixAt(nl, m4);
        legs.setColorAt(nl, colour.set(sides[team].body).multiplyScalar(big ? 0.45 : 0.72));
        nl += 1;
      }
      set(blots, nb, x, 0.07, z, scale, 1, scale, face); nb += 1;
      if (type === 'spitter') {
        v.set(0, 0.93, -0.72).applyMatrix4(unitMatrix);
        const pulse = 1 + Math.sin(clock * 5 + opts.id) * 0.1;
        set(acid, na, v.x, v.y, v.z, scale * pulse * 0.95, scale * pulse * 0.95, scale * pulse); na += 1;
      }
    };
    for (const u of state.units) {
      if (u.team !== 0 && !colonySees(state, u.x, u.z)) continue;
      const kind = COLONY_UNITS[u.type], moving = u.speed > 0.4;
      const strike = u.strike > 0 ? Math.sin(Math.min(1, u.strike / 0.3) * Math.PI) : 0;
      const working = u.order && (u.order.kind === 'gather' || u.order.kind === 'build') && u.strike > 0;
      drawOne(u.type, u.team, u.x, u.z, u.face, working ? clock * 11 + u.id : u.gait, moving, kind.size, {
        id: u.id, hit: u.hit, nod: working ? 0.2 + Math.sin(clock * 9 + u.id) * 0.14 : -strike * 0.2, lunge: working ? Math.sin(clock * 9 + u.id) * 0.1 : strike * 0.35, roll: 0, sink: 0, curl: 0,
      });
      if (u.carry && nload < ROOM) {
        v.set(0, 0.5, 1.05).applyMatrix4(unitMatrix);
        set(loads, nload, v.x, v.y, v.z, 1, 1, 1, u.face, u.carry.kind === 'food' ? '#e8303c' : '#ffb21f'); nload += 1;
      }
      const ring = u.radius * 1.05;
      if (u.type !== 'worker' || chosen.has(u.id)) { set(teamRings, nr, u.x, 0.11, u.z, ring, 1, ring, 0, sides[u.team].map); nr += 1; }
      if (chosen.has(u.id)) { set(picks, np, u.x, 0.14, u.z, ring, 1, ring, 0, u.team ? '#ff5a3c' : '#c8ff6a'); np += 1; }
      if (u.hp < u.max || (chosen.has(u.id) && selected.length === 1)) bar(u.x, kind.size * 1.35 + 0.5, u.z, 0.7 + kind.size * 0.6, u.hp / u.max, u.team);
    }
    // The fallen roll on their backs, curl up and sink.
    for (let i = corpses.length - 1; i >= 0; i -= 1) {
      const c = corpses[i];
      c.age += dt;
      if (c.age > 7) { corpses.splice(i, 1); continue; }
      drawOne(c.type, c.team, c.x, c.z, c.face, 0, false, COLONY_UNITS[c.type].size, { id: c.id, hit: 0, nod: 0, lunge: 0, roll: Math.min(1, c.age * 5) * 2.9, sink: Math.min(1, c.age * 5) * 0.75 * COLONY_UNITS[c.type].size - Math.max(0, c.age - 5) * 0.6, curl: 0.8 });
    }
    for (const [type, mesh] of Object.entries(bodies)) flush(mesh, counts[type]);
    flush(legs, nl); flush(blots, nb); flush(acid, na); flush(loads, nload); flush(teamRings, nr);
    // Buildings: rising as they are built, flags of health.
    let nb2 = 0;
    for (const b of state.buildings) {
      let house = land.houses.get(b.id);
      if (!house) { house = houseMesh(b); land.houses.set(b.id, house); }
      house.visible = b.team === 0 || !!state.seen[colonyCellOf(b.x, b.z)];
      const grow = b.built >= 1 ? 1 : 0.16 + b.built * 0.84;
      house.scale.set(0.82 + grow * 0.18, grow, 0.82 + grow * 0.18);
      house.position.x = b.x + (b.hit > 0 ? Math.sin(clock * 90) * 0.07 : 0);
      if (!house.visible) continue;
      if (chosen.has(b.id) && nb2 < 40) { set(halls, nb2, b.x, 0.16, b.z, b.radius, 1, b.radius, 0, b.team ? '#ff5a3c' : '#c8ff6a'); nb2 += 1; }
      if (chosen.has(b.id) && b.team === 0 && b.rally && b.rally.x !== undefined && np < ROOM + 20) { set(picks, np, b.rally.x, 0.2, b.rally.z, 0.6, 1, 0.6, 0, '#ffe07a'); np += 1; }
      if (b.hp < b.max || chosen.has(b.id) || b.built < 1) bar(b.x, (b.type === 'tower' ? 6.6 : b.type === 'chamber' ? 3.4 : 5) * grow + 0.8, b.z, b.radius * 1.6, b.built < 1 ? b.built : b.hp / b.max, b.team);
      if (b.built < 1 && Math.random() < dt * 6) burst(b.x + (Math.random() - 0.5) * b.radius * 1.6, 0.4, b.z + (Math.random() - 0.5) * b.radius * 1.6, '#b9925e', 1, { speed: 1, up: 2, size: 1.3, life: 0.9, fall: 0, grow: 1.6, alpha: 0.6 });
      else if (b.built >= 1 && b.hp < b.max * 0.45 && Math.random() < dt * 7) burst(b.x + (Math.random() - 0.5) * b.radius, b.radius * 0.8, b.z, '#3b332a', 1, { speed: 0.4, up: 3, size: 1.4, life: 1.6, fall: -1, grow: 2, alpha: 0.55 });
    }
    for (const [id, house] of land.houses) if (!state.byId.has(id)) { world.remove(house); land.houses.delete(id); }
    flush(picks, np); flush(halls, nb2);
    flush(barBack, nh); flush(barFill, nh);
    let ns = 0;
    for (const sh of state.shots) {
      if (ns >= 190 || !colonySees(state, sh.x, sh.z)) continue;
      set(shotBlobs, ns, sh.x, sh.y, sh.z, 1, 1, 1, 0, sh.tower ? '#f2ff8a' : '#b8ff3c'); ns += 1;
      burst(sh.x, sh.y, sh.z, '#8fe31f', 1, { speed: 0.4, up: 0, size: 0.6, life: 0.25, fall: 2, alpha: 0.75 });
    }
    flush(shotBlobs, ns);
    for (const r of state.resources) {
      const goods = land.piles.get(r.id), share = r.amount / r.max;
      if (goods) { goods.visible = r.amount > 0; const k = 0.45 + share * 0.55; goods.scale.set(k, k, k); }
    }
  }
  const white = new THREE.Color('#ffffff'), tintLight = new THREE.Color('#ffb27a');

  function drawPuffs(dt) {
    const alpha = puffGeo.attributes.colonyAlpha;
    let n = 0;
    for (let i = puffs.length - 1; i >= 0; i -= 1) {
      const p = puffs[i];
      p.age += dt;
      if (p.age >= p.life) { puffs[i] = puffs[puffs.length - 1]; puffs.pop(); continue; }
      p.vy -= p.fall * dt; p.x += p.vx * dt; p.y = Math.max(0.1, p.y + p.vy * dt); p.z += p.vz * dt;
      const t = p.age / p.life, size = p.size * (1 + p.grow * t);
      m4.compose(v.set(p.x, p.y, p.z), camera.quaternion, s3.set(size, size, size));
      puffMesh.setMatrixAt(n, m4); puffMesh.setColorAt(n, colour.set(p.colour)); alpha.array[n] = (1 - t * t) * p.alpha; n += 1;
    }
    alpha.needsUpdate = true;
    flush(puffMesh, n);
  }

  function happen() {
    for (const e of state.events) {
      const near = Math.hypot(e.x - view.x, e.z - view.z) < view.far * 0.9, known = colonySees(state, e.x, e.z);
      if (e.type === 'bite') { if (known) { burst(e.x, 0.8, e.z, '#ffe6a8', 3, { speed: 4, size: 0.35, life: 0.25 }); audio.play(e.heavy ? 'heavy' : 'bite', near); } }
      else if (e.type === 'spit') audio.play('spit', near && known);
      else if (e.type === 'splash') { if (known) { burst(e.x, 0.9, e.z, '#b6f53a', 8, { speed: 3.5, size: 0.45, life: 0.45 }); audio.play('splash', near); } }
      else if (e.type === 'death') {
        if (known || e.team === 0) {
          corpses.push({ id: corpses.length + 1, type: e.what, team: e.team, x: e.x, z: e.z, face: e.face || 0, age: 0 });
          if (corpses.length > 30) corpses.shift();
          burst(e.x, 0.6, e.z, '#e9d27a', 10, { speed: 3, size: 0.4, life: 0.5 });
          audio.play('death', near);
        }
      } else if (e.type === 'collapse') {
        burst(e.x, 1.2, e.z, '#a17c50', 50, { speed: 9, up: 6, size: 1.7, life: 1.4, fall: 7, grow: 1.5, alpha: 0.9 });
        burst(e.x, 2, e.z, '#ffb14a', 20, { speed: 8, up: 9, size: 0.7, life: 0.9 });
        view.shake = near ? 1 : 0.3; audio.play('collapse');
        if (e.team === 0) note(`Your ${COLONY_BUILDINGS[e.what].name.toLowerCase()} has fallen`, 4); else note(`Enemy ${COLONY_BUILDINGS[e.what].name.toLowerCase()} destroyed`, 4);
      } else if (e.type === 'built') { burst(e.x, 1, e.z, '#ffe48a', 24, { speed: 6, up: 5, size: 0.5, life: 0.9 }); if (e.team === 0) { audio.play('built'); note(`${COLONY_BUILDINGS[e.what].name} ready`); buttonsKey = ''; } }
      else if (e.type === 'trained') { if (e.team === 0) audio.play('trained', near); }
      else if (e.type === 'place') { if (e.team === 0) audio.play('place'); }
      else if (e.type === 'gather') audio.play('gather', near && e.team === 0);
      else if (e.type === 'alarm') { audio.play('alarm'); note('Your colony is under attack', 4); mark(e.x, e.z, '#ff3c1e', 3); }
      else if (e.type === 'wave' && e.team === 1 && state.teams[1].waves === 1) note('Scouts report: an enemy column is marching', 5);
      else if (e.type === 'end') {
        over = true;
        const won = e.winner === 0, t = Math.floor(state.time);
        ui.end.style.display = 'flex';
        ui.end.querySelector('h1').textContent = won ? 'Victory' : 'Defeat';
        ui.end.querySelector('p').textContent = `${won ? 'The enemy queen is gone and the garden is yours.' : 'Your queen nest has fallen.'} Time ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}, enemies slain ${state.teams[0].kills}, ants lost ${state.teams[0].lost}.`;
        audio.play(won ? 'win' : 'lose');
      }
    }
    state.events.length = 0;
  }

  function updateFog(dt, snap = false) {
    const k = snap ? 1 : 1 - Math.exp(-dt * 6);
    for (let i = 0; i < fogNow.length; i += 1) {
      const want = state.vision[i] ? 1 : state.seen[i] ? 0.5 : 0;
      fogNow[i] += (want - fogNow[i]) * k;
      fogData[i * 4] = Math.round(fogNow[i] * 255); fogData[i * 4 + 3] = 255;
    }
    fogMap.needsUpdate = true;
  }

  let owed = 0;
  function update(dt = 1 / 60) {
    if (gone) return;
    const step = Math.min(0.1, Math.max(0, dt));
    clock += step; fog.time.value = clock;
    const speed = view.far * 0.9 * step;
    const dx = (keys.has('d') || keys.has('arrowright') ? 1 : 0) - (keys.has('a') || keys.has('arrowleft') ? 1 : 0);
    const dz = (keys.has('s') || keys.has('arrowdown') ? 1 : 0) - (keys.has('w') || keys.has('arrowup') ? 1 : 0);
    if (dx || dz) look(view.wantX + dx * speed, view.wantZ + dz * speed);
    owed = Math.min(0.2, owed + step);
    while (owed >= 1 / 30) { colonyStep(state, 1 / 30); owed -= 1 / 30; }
    placeCamera(step || 0.016);
    happen();
    updateFog(step);
    drawAnts(step);
    drawPuffs(step);
    audio.tick(step);
    if (placing) {
      const ok = colonyCanPlace(state, placing, ghost.position.x, ghost.position.z, 0);
      ghostKit.color.set(ok ? '#8dff6a' : '#ff5a3c');
    }
    ghost.visible = !!placing;
    if (markerLife > 0) {
      markerLife -= step;
      const k = marker.userData.size * (0.7 + Math.max(0, markerLife) * 0.8);
      marker.scale.set(k, 1, k); marker.material.opacity = Math.max(0, Math.min(1, markerLife * 2));
    } else marker.material.opacity = 0;
    const motes = land.pollen.geometry.attributes.position;
    for (let i = 0; i < motes.count; i += 1) {
      motes.setX(i, motes.getX(i) + Math.sin(clock * 0.7 + i) * step * 0.6 + step * 0.35);
      motes.setY(i, motes.getY(i) + Math.cos(clock * 0.9 + i * 1.7) * step * 0.4);
      if (motes.getX(i) > 66) motes.setX(i, -66);
    }
    motes.needsUpdate = true;
    if (noteTime > 0) { noteTime -= step; if (noteTime <= 0) ui.note.style.opacity = 0; }
    hudClock -= step;
    if (hudClock <= 0) { hudClock = 0.15; hud(); minimap(); }
    renderer.render(scene, camera);
  }

  function restart(nextSeed = seed) {
    if (land) { for (const h of land.houses.values()) world.remove(h); land.dispose(); }
    state = colonyGame({ seed: nextSeed, difficulty });
    api.state = state;
    selected = []; placing = null; over = false; buttonsKey = ''; corpses.length = 0; puffs.length = 0; markerLife = 0;
    ui.end.style.display = 'none';
    land = buildLand(state.map);
    drawMapGround(state.map);
    const home = state.map.starts[0];
    view.far = view.wantFar = 46;
    look(home.x + 14, home.z - 6); view.x = view.wantX; view.z = view.wantZ;
    updateFog(1, true);
    hud(); minimap();
  }

  const api = {
    state: null, renderer, scene, camera, update, restart, select, order, build, train,
    look(x, z, far) { look(x, z); view.x = view.wantX; view.z = view.wantZ; if (far) view.far = view.wantFar = far; },
    screenOf: (x, z, y = 0.5) => screen(x, y, z),
    get selected() { return selected.slice(); },
    get placing() { return placing; },
    get over() { return over; },
    mute: (value) => audio.mute(value),
    dispose() {
      if (gone) return;
      gone = true;
      renderer.setAnimationLoop(null);
      listeners.forEach(([t, n, f, o]) => t.removeEventListener(n, f, o));
      root.remove(); style.remove(); audio.close();
      for (const h of land.houses.values()) world.remove(h);
      land.dispose();
      for (const group of [ants, ghost]) group.traverse((o) => { if (o !== ghostBody) o.geometry?.dispose(); if (o.material) o.material.dispose(); o.dispose?.(); });
      for (const shape of houseShapes.values()) { shape.body.dispose(); shape.glow.dispose(); }
      houseKit.dispose(); lampKit.dispose(); soft.dispose(); shade.dispose(); fogMap.dispose(); around.dispose(); sun.shadow.map?.dispose();
      scene.remove(world, ants, ghost, lights);
      scene.environment = null; scene.fog = null; scene.background = null;
      if (ownRenderer) { renderer.dispose(); canvas.remove(); }
    },
  };

  resize();
  restart(seed);
  resize();
  // The shaders are built side by side before the first picture, with a word on screen meanwhile.
  const waking = doc.createElement('div');
  waking.className = 'colony-end'; waking.style.display = 'flex'; waking.innerHTML = '<p>Waking the colony...</p>';
  root.appendChild(waking);
  const begin = () => {
    waking.remove();
    if (gone) return api;
    portraits(); hud();
    if (autostart) {
      let last = 0;
      renderer.setAnimationLoop((now) => { const dt = last ? (now - last) / 1000 : 1 / 60; last = now; update(dt); });
    }
    return api;
  };
  api.ready = (renderer.compileAsync ? renderer.compileAsync(scene, camera) : Promise.resolve()).then(begin, begin);
  return api;
}

export { colonyWar };

export { COLONY_UNITS, COLONY_BUILDINGS, colonyRandom, colonyGrid, colonyFlow, colonyClear, colonyNext, colonySlots, colonyMap, colonyGame, colonyStep, colonyOrder, colonyBuild, colonyTrain, colonyCanPlace, colonyPopulation, colonyCellOf, colonyUnit };
