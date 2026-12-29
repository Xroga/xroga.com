/*
 * A whole boss fight in one call: an original carved-stone hall with glowing sigils, braziers and tall windows, an
 * armoured hero with a sword and four spells, and a great stone-and-ember titan whose blows are shown before they
 * fall. Rules are plain numbers (arenaFight) apart from what is drawn. All art is made here; wall and floor stone
 * from polyhaven.com (CC0) is laid on when it loads. Xroga's own code; three.js and its pass classes are handed in.
 *
 * const game = await arenaBattle(THREE, { element: document.body, EffectComposer, RenderPass, UnrealBloomPass, ShaderPass });
 * game.restart();  game.dispose();   // it runs by itself; game.fight.state tells how it stands
 */

import { effects, cinematicFrame } from './effects.js';
import { controls, sounds, dice } from './play.js';
import { daylight, surfacePixels } from './look.js';
import { peoplePoser, peopleTake, peopleTint } from './humans.js';

const ARENA = { radius: 15.5, hero: { hp: 220, stamina: 100, mana: 100, speed: 6.4, radius: 0.45 }, boss: { hp: 1700, radius: 1.7 } };

/** The four spells, by number key. */
const ARENA_SPELLS = [
  { id: 'sunfire', name: 'Sunfire', key: '1', mana: 22, wait: 3.5, damage: 75 },
  { id: 'frost', name: 'Frost Lances', key: '2', mana: 26, wait: 6, damage: 30 },
  { id: 'ward', name: 'Aegis Ward', key: '3', mana: 30, wait: 11, damage: 0 },
  { id: 'storm', name: 'Skybreak', key: '4', mana: 45, wait: 16, damage: 150 },
];

/* What the titan can do: how long it warns, how long it rests after, how hard it hits, and from how far. */
const ARENA_ATTACKS = {
  slam: { name: 'Earthshatter', warn: 1.15, rest: 1.1, damage: 48, near: 0, far: 7.5 },
  sweep: { name: 'Reaping Arc', warn: 0.95, rest: 0.9, damage: 36, near: 0, far: 6 },
  charge: { name: 'Juggernaut Rush', warn: 1.05, rest: 1.3, damage: 44, near: 5, far: 40 },
  meteors: { name: 'Falling Embers', warn: 1.5, rest: 0.7, damage: 32, near: 4, far: 40 },
  nova: { name: 'Cinder Nova', warn: 1.35, rest: 1.2, damage: 40, near: 0, far: 9 },
};

const arenaClamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const arenaTurn = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
/** Forward for a facing: 0 looks along +z. */
const arenaAhead = (facing) => [Math.sin(facing), Math.cos(facing)];

/** Is the point (x, z), with a body this wide, inside a warned shape? A ring counts at its present radius. */
function arenaInside(shape, x, z, body = 0) {
  const dx = x - shape.x, dz = z - shape.z, far = Math.hypot(dx, dz);
  if (shape.kind === 'circle') return far <= shape.r + body;
  if (shape.kind === 'ring') return Math.abs(far - shape.r) <= shape.wide / 2 + body;
  if (shape.kind === 'arc') return far <= shape.r + body && (far < 0.6 || Math.abs(arenaTurn(shape.facing, Math.atan2(dx, dz))) <= shape.angle / 2);
  const [ax, az] = arenaAhead(shape.facing), along = dx * ax + dz * az, side = Math.abs(dx * az - dz * ax);
  return along >= -body && along <= shape.long + body && side <= shape.wide / 2 + body;
}

/** A pose between keys: keys is [[time, { joint: angle }], ...] in rising time; joints a key leaves out are 0. */
function arenaPose(keys, t) {
  let i = 0;
  while (i < keys.length - 2 && t > keys[i + 1][0]) i += 1;
  const [t0, a] = keys[i], [t1, b] = keys[Math.min(i + 1, keys.length - 1)];
  const k = arenaClamp((t - t0) / (t1 - t0 || 1), 0, 1), s = k * k * (3 - 2 * k), out = {};
  for (const name of new Set([...Object.keys(a), ...Object.keys(b)])) out[name] = (a[name] || 0) * (1 - s) + (b[name] || 0) * s;
  return out;
}

/**
 * The fight as numbers. const f = arenaFight({ seed, difficulty }); f.step(seconds, { x, z, dodge, attack, heavy,
 * spell: 0..3 }) moves it on and gives what happened as [{ type, ... }]. x and z are the wished direction over ground.
 */
function arenaFight({ seed = 7, difficulty = 1 } = {}) {
  const luck = dice(seed);
  const hero = { x: 0, z: 8, facing: Math.PI, hp: ARENA.hero.hp, stamina: 100, mana: 100, speed: 0, action: 'free', t: 0, long: 0, combo: 0, safe: 0, ward: 0, struck: false, dodgeX: 0, dodgeZ: 0 };
  const boss = { x: 0, z: -4, facing: 0, hp: ARENA.boss.hp * difficulty, most: ARENA.boss.hp * difficulty, phase: 1, state: 'wake', attack: '', t: 0, long: 2.2, zones: [], last: '', slow: 0, speed: 0, hit: false };
  const state = { time: 0, result: null, hero, boss, shots: [], falls: [], waits: [0, 0, 0, 0] };
  let events = [];
  const tell = (type, more) => events.push({ type, ...more });
  const distance = () => Math.hypot(boss.x - hero.x, boss.z - hero.z);
  const toBoss = () => Math.atan2(boss.x - hero.x, boss.z - hero.z);
  const toHero = () => Math.atan2(hero.x - boss.x, hero.z - boss.z);
  const keepIn = (who, body) => { const far = Math.hypot(who.x, who.z), most = ARENA.radius - body; if (far > most) { who.x *= most / far; who.z *= most / far; } };

  const hurtBoss = (amount, by) => {
    if (boss.state === 'dead') return;
    boss.hp = Math.max(0, boss.hp - amount);
    tell('bossHit', { amount, by, x: boss.x, z: boss.z });
    if (boss.hp <= 0) { boss.state = 'dead'; boss.t = 0; boss.zones = []; state.falls = []; state.result = 'victory'; tell('victory', {}); return; }
    if (boss.phase === 1 && boss.hp <= boss.most / 2) { boss.phase = 2; boss.state = 'roar'; boss.t = 0; boss.long = 1.8; boss.zones = []; tell('phase', { phase: 2 }); }
  };
  const hurtHero = (amount, from) => {
    if (state.result || hero.safe > 0) return false;
    if (hero.ward > 0) { tell('warded', { from }); hero.safe = 0.3; return false; }
    hero.hp = Math.max(0, hero.hp - amount); hero.safe = 0.55;
    tell('heroHit', { amount, from });
    if (hero.hp <= 0) { hero.action = 'down'; hero.t = 0; state.result = 'defeat'; tell('defeat', {}); } else { hero.action = 'flinch'; hero.t = 0; hero.long = 0.32; }
    return true;
  };

  const begin = (action, long) => { hero.action = action; hero.t = 0; hero.long = long; hero.struck = false; };
  const cast = (index) => {
    const spell = ARENA_SPELLS[index];
    if (!spell || state.waits[index] > 0 || hero.mana < spell.mana) { tell('refused', { index }); return; }
    state.waits[index] = spell.wait; hero.mana -= spell.mana; hero.facing = toBoss();
    begin('cast', index === 3 ? 0.75 : 0.42);
    tell('cast', { index, id: spell.id });
    if (spell.id === 'ward') hero.ward = 3.2;
    if (spell.id === 'sunfire') state.shots.push({ id: 'sunfire', x: hero.x, z: hero.z, wait: 0.18, speed: 19, damage: spell.damage });
    if (spell.id === 'frost') for (let i = 0; i < 3; i += 1) state.shots.push({ id: 'frost', x: hero.x, z: hero.z, wait: 0.12 + i * 0.13, speed: 24, damage: spell.damage, side: i - 1 });
    if (spell.id === 'storm') for (let i = 0; i < 3; i += 1) state.falls.push({ kind: 'storm', wait: 0.45 + i * 0.22, damage: spell.damage / 3 });
  };

  const heroStep = (dt, input) => {
    hero.t += dt; hero.safe = Math.max(0, hero.safe - dt); hero.ward = Math.max(0, hero.ward - dt);
    hero.mana = Math.min(100, hero.mana + dt * 6.5);
    if (hero.action !== 'dodge') hero.stamina = Math.min(100, hero.stamina + dt * 24);
    for (let i = 0; i < 4; i += 1) state.waits[i] = Math.max(0, state.waits[i] - dt);
    if (hero.action === 'down') return;
    const wishX = input.x || 0, wishZ = input.z || 0, push = Math.min(1, Math.hypot(wishX, wishZ));
    if (hero.action !== 'free' && hero.action !== 'dodge' && hero.t >= hero.long) hero.action = 'free';
    if (hero.action === 'dodge' && hero.t >= hero.long) hero.action = 'free';
    const free = hero.action === 'free' || (hero.action.startsWith('attack') && hero.t > hero.long * 0.68);
    if (input.dodge && hero.stamina >= 22 && hero.action !== 'dodge' && hero.action !== 'flinch') {
      hero.stamina -= 22; begin('dodge', 0.52); hero.safe = 0.42;
      const way = push > 0.2 ? Math.atan2(wishX, wishZ) : toBoss() + Math.PI;
      hero.dodgeX = Math.sin(way); hero.dodgeZ = Math.cos(way); hero.facing = way; tell('dodge', {});
    } else if (free && input.spell !== undefined && input.spell !== null) cast(input.spell);
    else if (free && input.heavy && hero.stamina >= 28) { hero.stamina -= 28; hero.combo = 0; hero.facing = toBoss(); begin('heavy', 0.95); tell('swing', { heavy: true, combo: 0 }); }
    else if (free && input.attack && hero.stamina >= 9) {
      hero.combo = hero.action.startsWith('attack') ? (hero.combo + 1) % 3 : 0; hero.stamina -= 9;
      if (distance() < 8) hero.facing = toBoss();
      begin(`attack${hero.combo}`, hero.combo === 2 ? 0.6 : 0.46); tell('swing', { heavy: false, combo: hero.combo });
    }
    let go = 0;
    if (hero.action === 'dodge') { const k = hero.t / hero.long; go = 13 * (1 - k * 0.75); hero.x += hero.dodgeX * go * dt; hero.z += hero.dodgeZ * go * dt; }
    else if (hero.action === 'free' && push > 0.05) {
      go = ARENA.hero.speed * push; const way = Math.atan2(wishX, wishZ);
      hero.x += Math.sin(way) * go * dt; hero.z += Math.cos(way) * go * dt; hero.facing += arenaTurn(hero.facing, way) * Math.min(1, dt * 14);
    } else if (hero.action.startsWith('attack') || hero.action === 'heavy') {
      const [ax, az] = arenaAhead(hero.facing), at = hero.action === 'heavy' ? 0.55 : 0.42;
      if (hero.t < hero.long * at && distance() > ARENA.boss.radius + 1.4) { hero.x += ax * 3.5 * dt; hero.z += az * 3.5 * dt; }
      if (!hero.struck && hero.t >= hero.long * at) {
        hero.struck = true;
        if (distance() <= ARENA.boss.radius + 2.1 && Math.abs(arenaTurn(hero.facing, toBoss())) < 1.3) hurtBoss(hero.action === 'heavy' ? 96 : [34, 40, 62][hero.combo], hero.action === 'heavy' ? 'heavy' : 'blade');
      }
    }
    hero.speed = go;
    // The titan is solid.
    const gap = distance(), least = ARENA.boss.radius + ARENA.hero.radius;
    if (gap < least && boss.state !== 'dead') { const k = least / (gap || 1); hero.x = boss.x + (hero.x - boss.x) * k; hero.z = boss.z + (hero.z - boss.z) * k; }
    keepIn(hero, ARENA.hero.radius);
  };

  const choose = () => {
    const far = distance();
    const open = Object.entries(ARENA_ATTACKS).filter(([name, a]) => far >= a.near && far <= a.far && name !== boss.last);
    return open.length ? luck.pick(open)[0] : null;
  };
  const strikeStart = (name) => {
    boss.attack = boss.last = name; boss.state = 'windup'; boss.t = 0; boss.hit = false;
    boss.long = ARENA_ATTACKS[name].warn * (boss.phase === 2 ? 0.82 : 1);
    boss.facing = toHero();
    const [ax, az] = arenaAhead(boss.facing);
    if (name === 'slam') boss.zones = [{ kind: 'circle', x: boss.x + ax * 3.4, z: boss.z + az * 3.4, r: 3.4 }];
    else if (name === 'sweep') boss.zones = [{ kind: 'arc', x: boss.x, z: boss.z, facing: boss.facing, r: 6.2, angle: 2.5 }];
    else if (name === 'charge') boss.zones = [{ kind: 'line', x: boss.x, z: boss.z, facing: boss.facing, long: Math.min(16, distance() + 4), wide: 3.4 }];
    else if (name === 'nova') boss.zones = [{ kind: 'circle', x: boss.x, z: boss.z, r: 2.6 }];
    else {
      boss.zones = [{ kind: 'circle', x: hero.x, z: hero.z, r: 2.1 }];
      for (let i = 0, n = boss.phase === 2 ? 8 : 4; i < n; i += 1) {
        const a = luck.between(0, Math.PI * 2), r = luck.between(2.5, 8);
        const spot = { kind: 'circle', x: hero.x + Math.sin(a) * r, z: hero.z + Math.cos(a) * r, r: 1.9 };
        keepIn(spot, 1); boss.zones.push(spot);
      }
    }
    tell('telegraph', { attack: name, title: ARENA_ATTACKS[name].name, seconds: boss.long, zones: boss.zones });
  };

  const bossStep = (dt) => {
    boss.t += dt; boss.slow = Math.max(0, boss.slow - dt); boss.speed = 0;
    if (boss.state === 'dead') return;
    const pace = (boss.slow > 0 ? 0.55 : 1) * (boss.phase === 2 ? 1.25 : 1);
    if (boss.state === 'wake' || boss.state === 'roar') { boss.facing += arenaTurn(boss.facing, toHero()) * Math.min(1, dt * 3); if (boss.t >= boss.long) { boss.state = 'walk'; boss.t = 0; boss.long = 1.2; } return; }
    if (state.result) return;
    if (boss.state === 'walk') {
      boss.facing += arenaTurn(boss.facing, toHero()) * Math.min(1, dt * 3.2);
      if (distance() > ARENA.boss.radius + 2) { const [ax, az] = arenaAhead(boss.facing); boss.speed = 2.3 * pace; boss.x += ax * boss.speed * dt; boss.z += az * boss.speed * dt; keepIn(boss, ARENA.boss.radius); }
      if (boss.t >= boss.long) { const name = choose(); if (name) strikeStart(name); else boss.long += 0.4; }
    } else if (boss.state === 'windup') {
      if (boss.t >= boss.long) {
        boss.state = 'strike'; boss.t = 0;
        const name = boss.attack;
        boss.long = name === 'charge' ? 0.55 : name === 'nova' ? 1.1 : 0.35;
        tell('strike', { attack: name, zones: boss.zones });
        if (name === 'slam' || name === 'sweep') { if (boss.zones.some((z) => arenaInside(z, hero.x, hero.z, 0.3))) hurtHero(ARENA_ATTACKS[name].damage, name); }
        else if (name === 'meteors') boss.zones.forEach((z, i) => state.falls.push({ kind: 'meteor', wait: 0.45 + i * 0.09, zone: z, damage: ARENA_ATTACKS.meteors.damage }));
        else if (name === 'nova') boss.zones = [{ kind: 'ring', x: boss.x, z: boss.z, r: 1.5, wide: 1.1 }];
        else boss.zones = [{ ...boss.zones[0] }];
      }
    } else if (boss.state === 'strike') {
      if (boss.attack === 'charge') {
        const line = boss.zones[0], [ax, az] = arenaAhead(line.facing), step = (line.long / boss.long) * dt;
        boss.speed = step / dt; boss.x += ax * step; boss.z += az * step; keepIn(boss, ARENA.boss.radius);
        if (!boss.hit && distance() < ARENA.boss.radius + 0.9) boss.hit = hurtHero(ARENA_ATTACKS.charge.damage, 'charge');
      } else if (boss.attack === 'nova') {
        const ring = boss.zones[0]; ring.r += dt * 12;
        if (!boss.hit && arenaInside(ring, hero.x, hero.z, 0.2)) boss.hit = hurtHero(ARENA_ATTACKS.nova.damage, 'nova');
      }
      if (boss.t >= boss.long) { boss.state = 'rest'; boss.t = 0; boss.long = ARENA_ATTACKS[boss.attack].rest * (boss.phase === 2 ? 0.7 : 1) / difficulty; boss.zones = []; }
    } else if (boss.state === 'rest' && boss.t >= boss.long) { boss.state = 'walk'; boss.t = 0; boss.long = luck.between(0.3, 1.1) * (boss.phase === 2 ? 0.6 : 1); }
  };

  const airStep = (dt) => {
    for (const shot of [...state.shots]) {
      if (shot.wait > 0) { shot.wait -= dt; if (shot.wait <= 0) { shot.x = hero.x; shot.z = hero.z; tell('shot', { id: shot.id, x: shot.x, z: shot.z, side: shot.side || 0, seconds: Math.max(0.05, (distance() - ARENA.boss.radius) / shot.speed) }); shot.left = Math.max(0.05, (distance() - ARENA.boss.radius) / shot.speed); } continue; }
      shot.left -= dt;
      if (shot.left <= 0) { state.shots.splice(state.shots.indexOf(shot), 1); if (shot.id === 'frost') boss.slow = 3; hurtBoss(shot.damage, shot.id); }
    }
    for (const fall of [...state.falls]) {
      fall.wait -= dt;
      if (fall.wait > 0) continue;
      state.falls.splice(state.falls.indexOf(fall), 1);
      if (fall.kind === 'storm') { tell('storm', { x: boss.x, z: boss.z }); hurtBoss(fall.damage, 'storm'); }
      else { tell('meteor', { zone: fall.zone }); if (arenaInside(fall.zone, hero.x, hero.z, 0.2)) hurtHero(fall.damage, 'meteor'); }
    }
  };

  return {
    state,
    step(dt, input = {}) {
      events = [];
      state.time += dt;
      heroStep(dt, state.result === 'victory' ? {} : input);
      bossStep(dt);
      airStep(dt);
      return events;
    },
  };
}

/* ---------------------------------------------------------------- drawing ---------------------------------------- */

/* Meshes under one joint that share a paint become one, to spare the graphics card. */
function arenaMerge(THREE, group) {
  const by = new Map(), loose = group.children.filter((c) => c.isMesh && !c.userData.keep);
  for (const mesh of loose) {
    mesh.updateMatrix();
    const g = (mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()).applyMatrix4(mesh.matrix);
    if (mesh.matrix.determinant() < 0) for (const name of ['position', 'normal', 'uv']) { const a = g.attributes[name]; if (!a) continue; for (let i = 0; i < a.count; i += 3) for (let k = 0; k < a.itemSize; k += 1) { const x = (i + 1) * a.itemSize + k, y = (i + 2) * a.itemSize + k, held = a.array[x]; a.array[x] = a.array[y]; a.array[y] = held; } }
    if (!by.has(mesh.material)) by.set(mesh.material, []);
    by.get(mesh.material).push(g);
    group.remove(mesh); mesh.geometry.dispose();
  }
  for (const [material, list] of by) {
    const out = new THREE.BufferGeometry();
    for (const [name, size] of [['position', 3], ['normal', 3], ['uv', 2]]) {
      const all = new Float32Array(list.reduce((s, g) => s + g.attributes.position.count, 0) * size);
      let at = 0;
      for (const g of list) { if (g.attributes[name]) all.set(g.attributes[name].array, at); at += g.attributes.position.count * size; }
      out.setAttribute(name, new THREE.BufferAttribute(all, size));
    }
    list.forEach((g) => g.dispose());
    const mesh = new THREE.Mesh(out, material); mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh);
  }
  for (const child of group.children) if (child.isGroup) arenaMerge(THREE, child);
}

/* Small helpers for building by hand: part(geometry, paint, where, turn, scale). */
function arenaMaker(THREE) {
  const part = (parent, geometry, material, at = [0, 0, 0], turn = [0, 0, 0], scale = [1, 1, 1]) => {
    const m = new THREE.Mesh(geometry, material); m.position.set(...at); m.rotation.set(...turn); m.scale.set(...scale); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
  };
  const joint = (parent, at) => { const g = new THREE.Group(); g.position.set(...at); parent.add(g); return g; };
  const turned = (profile, sides = 20) => new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), sides);
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const ball = (r, w = 18, h = 12, ...rest) => new THREE.SphereGeometry(r, w, h, ...rest);
  const tube = (top, low, h, sides = 14) => new THREE.CylinderGeometry(top, low, h, sides);
  const spike = (r, h, sides = 7) => new THREE.ConeGeometry(r, h, sides);
  const ring = (r, thick, arc = Math.PI * 2, sides = 8, round = 32) => new THREE.TorusGeometry(r, thick, sides, round, arc);
  /* A tapering curve: horns, claws, chains of one piece. */
  const horn = (points, thick, sides = 9) => {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), steps = 16;
    const g = new THREE.TubeGeometry(curve, steps, thick, sides, false), p = g.attributes.position, middle = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i <= steps; i += 1) {
      curve.getPointAt(i / steps, middle);
      const k = (1 - (i / steps) * 0.93) * (1 + 0.08 * Math.sin(i * 2.6));
      for (let j = 0; j <= sides; j += 1) { const n = i * (sides + 1) + j; v.fromBufferAttribute(p, n).sub(middle).multiplyScalar(k).add(middle); p.setXYZ(n, v.x, v.y, v.z); }
    }
    g.computeVertexNormals();
    return g;
  };
  /* A broken lump of rock, the same for the same seed. */
  const rock = (r, seed = 1, rough = 0.32, detail = 1) => {
    const g = new THREE.IcosahedronGeometry(r, detail), p = g.attributes.position, moved = new Map(), luck = dice(seed);
    for (let i = 0; i < p.count; i += 1) {
      const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
      if (!moved.has(key)) moved.set(key, 1 + luck.between(-rough, rough));
      const k = moved.get(key); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
    }
    g.computeVertexNormals();
    return g;
  };
  return { part, joint, turned, box, ball, tube, spike, ring, horn, rock };
}

/* ---------- the hero: a knight in dark plate with gold edges ---------- */
function arenaKnight(THREE) {
  const { part, joint, turned, box, ball, tube, spike, ring, horn } = arenaMaker(THREE);
  const paint = (color, metalness, roughness, more) => new THREE.MeshStandardMaterial({ color, metalness, roughness, ...more });
  const steel = paint('#8d97a8', 0.92, 0.33), dark = paint('#2b303b', 0.85, 0.42), gold = paint('#c99a45', 1, 0.28), leather = paint('#3a2418', 0.1, 0.75);
  const cloth = paint('#8a1620', 0.05, 0.85, { side: THREE.DoubleSide }), glow = paint('#0a1418', 0, 0.4, { emissive: '#5fe1ff', emissiveIntensity: 3.2 });
  const root = new THREE.Group(), body = joint(root, [0, 0, 0]), hips = joint(body, [0, 0.98, 0]);
  const j = { root, body, hips };

  part(hips, tube(0.17, 0.2, 0.2, 16), dark, [0, 0, 0], [0, 0, 0], [1, 1, 0.78]);
  part(hips, ring(0.19, 0.035), gold, [0, 0.07, 0], [Math.PI / 2, 0, 0], [1, 0.8, 1]);
  part(hips, ball(0.055, 10, 8), glow, [0, 0.07, -0.0], [0, 0, 0], [1, 1, 0.5]).position.z = 0.165;
  // Plates that hang over the thighs.
  for (let i = 0; i < 9; i += 1) {
    const a = (i / 9) * Math.PI * 2 + 0.35;
    if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.3) continue;
    part(hips, box(0.13, 0.25, 0.028), steel, [Math.sin(a) * 0.2, -0.12, Math.cos(a) * 0.165], [-0.2 * Math.cos(a), a, 0.2 * Math.sin(a)]);
    part(hips, box(0.13, 0.025, 0.036), gold, [Math.sin(a) * 0.222, -0.245, Math.cos(a) * 0.186], [-0.2 * Math.cos(a), a, 0.2 * Math.sin(a)]);
  }

  const spine = joint(hips, [0, 0.08, 0]); j.spine = spine;
  part(spine, turned([[0.15, 0], [0.165, 0.08], [0.2, 0.22], [0.245, 0.36], [0.235, 0.46], [0.16, 0.54], [0.085, 0.57]], 24), steel, [0, 0, 0], [0, 0, 0], [1, 1, 0.72]);
  for (const [y, r] of [[0.05, 0.158], [0.11, 0.172], [0.17, 0.188]]) part(spine, ring(r, 0.012), gold, [0, y, 0], [Math.PI / 2, 0, 0], [1, 0.72, 1]);
  part(spine, box(0.022, 0.3, 0.02), gold, [0, 0.35, 0.171], [0.08, 0, 0]);
  part(spine, ball(0.05, 12, 8), glow, [0, 0.39, 0.175], [0, 0, 0], [1, 1.2, 0.45]);
  for (const s of [-1, 1]) part(spine, ring(0.09, 0.012, Math.PI), gold, [s * 0.09, 0.42, 0.155], [-0.1, s * 0.35, s * -0.5]);
  part(spine, tube(0.1, 0.13, 0.08, 16), dark, [0, 0.55, 0], [0, 0, 0], [1, 1, 0.85]);
  part(spine, ring(0.103, 0.016), gold, [0, 0.59, 0], [Math.PI / 2, 0, 0]);

  const head = joint(spine, [0, 0.67, 0]); j.head = head;
  part(head, turned([[0.085, -0.08], [0.12, -0.02], [0.128, 0.06], [0.118, 0.13], [0.08, 0.185], [0.02, 0.21], [0, 0.212]], 22), steel, [0, 0, 0], [0, 0, 0], [1, 1, 1.08]);
  part(head, box(0.17, 0.022, 0.03), glow, [0, 0.045, 0.128]);
  part(head, box(0.2, 0.03, 0.05), gold, [0, 0.075, 0.12]);
  part(head, box(0.026, 0.17, 0.04), gold, [0, -0.005, 0.13], [-0.05, 0, 0]);
  for (let i = -2; i <= 2; i += 1) part(head, box(0.008, 0.055, 0.02), dark, [i * 0.03, -0.035, 0.132 - Math.abs(i) * 0.006]);
  part(head, ring(0.135, 0.012, Math.PI), gold, [0, 0.05, 0], [0, -Math.PI / 2, 0]);
  for (const s of [-1, 1]) {
    part(head, horn([[0, 0, 0], [s * 0.07, 0.07, -0.04], [s * 0.09, 0.18, -0.13]], 0.026), gold, [s * 0.11, 0.06, 0]);
    part(head, ball(0.03, 8, 6), gold, [s * 0.122, 0.04, 0.02]);
  }
  for (let i = 0; i < 7; i += 1) part(head, horn([[0, 0, 0], [0, 0.08 - i * 0.004, -0.06], [0, 0.04 - i * 0.02, -0.17 - i * 0.008]], 0.025), cloth, [0, 0.2 - i * i * 0.004, 0.04 - i * 0.03]);

  for (const [side, s] of [['L', 1], ['R', -1]]) {
    const shoulder = joint(spine, [s * 0.27, 0.45, 0]); j[`arm${side}`] = shoulder;
    const pad = joint(shoulder, [0, 0, 0]); j[`pad${side}`] = pad;
    for (let i = 0; i < 3; i += 1) {
      const r = 0.14 - i * 0.018;
      part(pad, ball(r, 18, 9, 0, Math.PI * 2, 0, Math.PI * 0.52), i === 1 ? dark : steel, [s * (0.015 + i * 0.035), 0.03 - i * 0.055, 0], [0, 0, -s * (0.35 + i * 0.22)], [1, 0.85, 1.05]);
      part(pad, ring(r * 0.99, 0.01), gold, [s * (0.015 + i * 0.035) + s * 0.001, 0.028 - i * 0.055, 0], [Math.PI / 2, s * (0.35 + i * 0.22), 0], [1, 1.05, 1]);
    }
    part(pad, spike(0.028, 0.13), gold, [s * 0.07, 0.15, 0], [0, 0, -s * 0.5]);
    part(shoulder, tube(0.062, 0.052, 0.27), dark, [0, -0.15, 0]);
    const elbow = joint(shoulder, [0, -0.3, 0]); j[`fore${side}`] = elbow;
    part(elbow, ball(0.065, 12, 8), gold, [0, 0, 0]);
    part(elbow, spike(0.035, 0.1), steel, [0, 0, -0.08], [-Math.PI / 2, 0, 0]);
    part(elbow, turned([[0.05, -0.27], [0.062, -0.2], [0.07, -0.08], [0.055, -0.02]], 16), steel);
    for (const y of [-0.24, -0.1]) part(elbow, ring(y < -0.2 ? 0.056 : 0.069, 0.009), gold, [0, y, 0], [Math.PI / 2, 0, 0]);
    const hand = joint(elbow, [0, -0.31, 0]); j[`hand${side}`] = hand;
    part(hand, box(0.075, 0.095, 0.085), dark, [0, -0.02, 0]);
    part(hand, box(0.085, 0.035, 0.095), steel, [0, -0.005, 0.005]);
    for (let i = -1; i <= 1; i += 1) part(hand, box(0.02, 0.05, 0.03), steel, [i * 0.025, -0.07, 0.025]);

    const thigh = joint(hips, [s * 0.11, -0.03, 0]); j[`leg${side}`] = thigh;
    part(thigh, turned([[0.065, -0.43], [0.082, -0.3], [0.1, -0.08], [0.085, 0]], 16), dark);
    part(thigh, turned([[0.074, -0.4], [0.095, -0.28], [0.105, -0.14]], 16), steel, [0, 0, 0.012]);
    const knee = joint(thigh, [0, -0.45, 0]); j[`shin${side}`] = knee;
    part(knee, ball(0.07, 12, 8), gold, [0, 0, 0.035], [0, 0, 0], [1, 1.1, 0.9]);
    part(knee, turned([[0.055, -0.43], [0.06, -0.34], [0.084, -0.16], [0.07, -0.03]], 16), steel);
    part(knee, box(0.014, 0.33, 0.02), gold, [0, -0.2, 0.078], [0.06, 0, 0]);
    part(knee, tube(0.066, 0.07, 0.07, 14), leather, [0, -0.4, 0]);
    part(knee, box(0.12, 0.09, 0.2), dark, [0, -0.46, 0.04]);
    part(knee, ball(0.065, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), steel, [0, -0.46, 0.14], [Math.PI / 2, 0, 0], [0.95, 1, 0.75]);
    part(knee, box(0.13, 0.02, 0.24), gold, [0, -0.5, 0.055]);
  }

  // The sword in the right hand, along the hand's forward.
  const sword = joint(j.handR, [0, -0.04, 0.02]); j.sword = sword; sword.rotation.x = Math.PI / 2;
  const bladeShape = new THREE.Shape([[-0.045, 0], [-0.038, 0.55], [-0.052, 0.82], [0, 1.06], [0.052, 0.82], [0.038, 0.55], [0.045, 0]].map(([x, y]) => new THREE.Vector2(x, y)));
  const blade = new THREE.ExtrudeGeometry(bladeShape, { depth: 0.008, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.01, bevelSegments: 1 }).translate(0, 0, -0.004);
  part(sword, blade, paint('#dfe8f4', 0.95, 0.16), [0, 0.13, 0]);
  part(sword, box(0.014, 0.7, 0.028), glow, [0, 0.52, 0]);
  part(sword, box(0.3, 0.035, 0.05), gold, [0, 0.12, 0]);
  for (const s of [-1, 1]) part(sword, horn([[0, 0, 0], [s * 0.05, 0.02, 0], [s * 0.07, 0.09, 0]], 0.02), gold, [s * 0.14, 0.12, 0]);
  part(sword, tube(0.022, 0.022, 0.2), leather, [0, 0, 0]);
  part(sword, ball(0.035, 10, 8), gold, [0, -0.12, 0]);
  part(sword, ball(0.02, 8, 6), glow, [0, 0.12, 0.028]);
  const tip = joint(sword, [0, 1.12, 0]), middle = joint(sword, [0, 0.55, 0]);

  // The cloak, waved by the graphics card.
  const flow = { time: { value: 0 }, speed: { value: 0 } };
  const cloakGeometry = new THREE.PlaneGeometry(0.62, 1.22, 14, 18).translate(0, -0.61, 0);
  { const p = cloakGeometry.attributes.position; for (let i = 0; i < p.count; i += 1) { const down = -p.getY(i) / 1.22; p.setX(i, p.getX(i) * (0.75 + down * 0.65)); if (down > 0.98) p.setY(i, p.getY(i) + Math.abs(Math.sin(p.getX(i) * 23)) * 0.09); } cloakGeometry.computeVertexNormals(); }
  const cloakPaint = paint('#7d121c', 0.05, 0.82, { side: THREE.DoubleSide });
  cloakPaint.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { flowTime: flow.time, flowSpeed: flow.speed });
    shader.vertexShader = `uniform float flowTime, flowSpeed;\n${shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float down = clamp(-position.y / 1.22, 0.0, 1.0);
      float fold = sin(position.x * 24.0 + sin(position.y * 3.0) * 1.5) * 0.028 * (0.3 + down);
      transformed.z += fold + sin(flowTime * (2.0 + flowSpeed * 0.8) - down * 5.0 + position.x * 4.0) * (0.03 + flowSpeed * 0.012) * down;
      transformed.z -= down * down * (0.14 + flowSpeed * 0.085);
      transformed.y += down * down * flowSpeed * 0.035;`)}`;
  };
  const cloak = part(spine, cloakGeometry, cloakPaint, [0, 0.52, -0.175]); cloak.userData.keep = true; cloak.frustumCulled = false;
  for (const s of [-1, 1]) part(spine, ball(0.035, 10, 8), gold, [s * 0.19, 0.52, -0.14]);
  const tabard = part(hips, new THREE.PlaneGeometry(0.19, 0.5, 3, 6).translate(0, -0.25, 0), cloth, [0, 0.03, 0.2], [-0.12, 0, 0]); tabard.userData.keep = true;
  part(hips, box(0.2, 0.025, 0.012), gold, [0, -0.45, 0.262], [-0.12, 0, 0]);

  arenaMerge(THREE, root);
  return { ...j, tip, middle, flow, cloak, glow };
}

/*
 * The knight as a real person: the rig above still makes every pose, and the body is fitted to its joints. Of the made
 * armour only the pauldrons, cloak and sword stay. Gives { move(), from(vector) } once the person is here.
 */
function arenaBody(THREE, knight, person) {
  peopleTint(THREE, person, { top: '#414a63', legs: '#2b2523', gloves: '#1c1612' });
  const fit = peoplePoser(THREE, person, { sole: 0.075, curl: 0.25 });
  fit.close('r', 1.25);
  knight.root.add(person.root);
  const kept = new Set([knight.cloak]);
  for (const group of [knight.padL, knight.padR, knight.sword]) group.traverse((o) => kept.add(o));
  knight.root.traverse((o) => { if (o.isMesh && !kept.has(o) && !o.isSkinnedMesh) o.visible = false; });
  person.root.traverse((o) => { if (o.isMesh) { o.visible = true; o.receiveShadow = true; } });
  const v = new THREE.Vector3(), w = new THREE.Vector3();
  const at = (part, x = 0, y = 0, z = 0) => knight.root.worldToLocal(part.localToWorld(v.set(x, y, z))).toArray();
  const way = (part, x, y, z) => { const a = at(part), b = at(part, x, y, z); return [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; };
  return {
    move() {
      knight.root.updateMatrixWorld(true);
      const joints = { pelvis: at(knight.hips), neck: at(knight.head, 0, -0.09, 0), head: at(knight.head, 0, 0.05, 0), facing: way(knight.hips, 0, 0, 1), look: way(knight.head, 0, 0, 1) };
      for (const s of ['L', 'R']) {
        const shin = knight[`shin${s}`];
        Object.assign(joints, { [`sh${s}`]: at(knight[`arm${s}`]), [`elbow${s}`]: at(knight[`fore${s}`]), [`wrist${s}`]: at(knight[`hand${s}`]), [`hip${s}`]: at(knight[`leg${s}`]), [`knee${s}`]: at(shin), [`ankle${s}`]: at(shin, 0, -0.43, 0) });
        const toe = way(shin, 0, 0, 1);
        if (joints[`ankle${s}`][1] < 0.22) toe[1] = 0;
        joints[`toe${s}`] = toe;
      }
      // The sword hand closes round a grip that points ahead.
      joints.handR = { dir: way(knight.handR, 0, -1, 0), palm: way(knight.handR, 1, 0, 0) };
      fit.pose(joints);
      knight.root.updateMatrixWorld(true);
      for (const s of ['L', 'R']) {
        const arm = knight[`arm${s}`];
        knight[`pad${s}`].position.copy(arm.worldToLocal(fit.bones.get(`${s.toLowerCase()}upperarm`).getWorldPosition(v)));
        knight[`pad${s}`].scale.setScalar(0.82);
      }
      const grip = fit.hand('R', v).lerp(fit.bones.get('rfinger2').getWorldPosition(w), 0.75);
      knight.sword.position.copy(knight.handR.worldToLocal(grip));
      knight.root.updateMatrixWorld(true);
    },
    from: (out) => fit.hand('L', out).lerp(fit.bones.get('lfinger2').getWorldPosition(w), 1),
  };
}

/* ---------- the titan: basalt plates over a molten heart ---------- */
function arenaTitan(THREE, noise) {
  const { part, joint, box, ball, tube, spike, ring, horn, rock } = arenaMaker(THREE);
  const heat = { value: 1 }, clock = { value: 0 };
  const stone = (color, width) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: 0.78, metalness: 0.25, flatShading: true });
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { crackNoise: { value: noise }, crackHeat: heat, crackTime: clock });
      shader.vertexShader = `varying vec3 crackAt;\n${shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n crackAt = position;')}`;
      shader.fragmentShader = `precision highp sampler3D;\nuniform sampler3D crackNoise; uniform float crackHeat, crackTime; varying vec3 crackAt;\n${shader.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec2 grain = texture(crackNoise, crackAt * 0.55).rg; float fine = texture(crackNoise, crackAt * 2.4).g;
          diffuseColor.rgb *= 0.45 + grain.g * 0.75 + fine * 0.55;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float seam = abs(texture(crackNoise, crackAt * 0.46 + vec3(0.21)).r - 0.5);
          float crack = 1.0 - smoothstep(0.0, ${width.toFixed(3)}, seam + (fine - 0.5) * 0.02);
          float pulse = 0.7 + 0.3 * sin(crackTime * 2.2 - crackAt.y * 3.0 + grain.r * 6.0);
          totalEmissiveRadiance += mix(vec3(1.6, 0.14, 0.01), vec3(4.2, 1.5, 0.2), crack * crack) * crack * pulse * crackHeat;`)}`;
    };
    m.customProgramCacheKey = () => `arena-stone-${width}`;
    return m;
  };
  const hide = stone('#3d3433', 0.028), plate = stone('#584b47', 0.012);
  const iron = new THREE.MeshStandardMaterial({ color: '#4d4a52', metalness: 0.9, roughness: 0.4 });
  const bronze = new THREE.MeshStandardMaterial({ color: '#a9722f', metalness: 1, roughness: 0.34 });
  const bone = new THREE.MeshStandardMaterial({ color: '#cdbb98', metalness: 0.1, roughness: 0.55 });
  const molten = new THREE.MeshStandardMaterial({ color: '#2a0a02', emissive: '#ff7a1e', emissiveIntensity: 4 });
  const root = new THREE.Group(), body = joint(root, [0, 0, 0]), hips = joint(body, [0, 2.05, 0]);
  const j = { root, body, hips };
  let seed = 3;
  const lump = (parent, r, at, scale = [1, 1, 1], material = hide, detail = 1) => { seed += 1; return part(parent, rock(r, seed, 0.2, detail), material, at, [seed, seed * 2.3, seed * 0.7], scale); };

  lump(hips, 0.55, [0, 0, 0], [1.25, 0.75, 0.95]);
  part(hips, ring(0.66, 0.09, Math.PI * 2, 8, 24), iron, [0, 0.2, 0], [Math.PI / 2, 0, 0], [1.05, 0.85, 1]);
  part(hips, box(0.42, 0.34, 0.12), bronze, [0, 0.16, 0.6]);
  part(hips, ball(0.11, 12, 8), molten, [0, 0.16, 0.68], [0, 0, 0], [1, 1, 0.5]);
  for (let i = 0; i < 7; i += 1) {
    const a = -1.5 + i * 0.5;
    part(hips, box(0.24, 0.7 - Math.abs(i - 3) * 0.06, 0.07), i % 2 ? iron : bronze, [Math.sin(a) * 0.68, -0.28, Math.cos(a) * 0.58], [-0.16 * Math.cos(a), a, 0.16 * Math.sin(a)]);
    part(hips, spike(0.09, 0.2, 4), i % 2 ? iron : bronze, [Math.sin(a) * 0.74, -0.72 + Math.abs(i - 3) * 0.03, Math.cos(a) * 0.63], [Math.PI, a, 0]);
  }

  const spine = joint(hips, [0, 0.3, 0]); j.spine = spine;
  lump(spine, 0.48, [0, 0.22, 0.02], [1.1, 0.8, 0.85], plate);
  for (const [y, w] of [[0.02, 0.5], [0.24, 0.6]]) for (const s of [-1, 1]) lump(spine, 0.2, [s * w * 0.5, y, 0.33], [1.3, 0.55, 0.7], hide);
  lump(spine, 0.78, [0, 0.86, -0.18], [1.35, 1, 0.82]);
  // The open chest with the heart burning in it.
  const heart = part(spine, ball(0.27, 24, 16), molten, [0, 0.83, 0.36]); heart.userData.keep = true;
  for (const s of [-1, 1]) {
    lump(spine, 0.42, [s * 0.5, 1.02, 0.28], [1.15, 0.8, 0.7], plate);
    lump(spine, 0.26, [s * 0.48, 0.62, 0.3], [1.1, 0.85, 0.65], plate);
    for (let i = 0; i < 4; i += 1) part(spine, horn([[s * 0.55, 0, -0.1], [s * 0.38, 0.02, 0.3], [s * 0.08, -0.02, 0.42]], 0.055), bone, [0, 0.55 + i * 0.17, 0.1 + Math.sin(i) * 0.03], [0, 0, s * (i - 1.5) * 0.1]);
    part(spine, horn([[0, 0, 0], [s * 0.3, 0.55, -0.35], [s * 0.34, 1.15, -0.4], [s * 0.2, 1.6, -0.2]], 0.17), plate, [s * 0.5, 1.15, -0.45]);
  }
  for (let i = 0; i < 6; i += 1) part(spine, spike(0.11 - i * 0.008, 0.55 - i * 0.04, 5), molten, [Math.sin(i * 2.4) * 0.16, 1.45 - i * 0.22, -0.72 + i * 0.03], [-0.9 - i * 0.12, 0, Math.sin(i * 2.4) * 0.4]);
  for (let i = 0; i < 18; i += 1) { const a = (i / 18) * Math.PI * 2; part(spine, ring(0.1, 0.028, Math.PI * 2, 6, 10), iron, [Math.sin(a) * 0.72, 0.42 - Math.abs(Math.sin(a)) * 0.14 + Math.sin(a) * 0.2, Math.cos(a) * 0.5 - 0.03], [i % 2 ? Math.PI / 2 : 0, a + Math.PI / 2, 0.3]); }
  part(spine, ring(0.44, 0.07, Math.PI * 2, 8, 24), bronze, [0, 1.38, 0.05], [Math.PI / 2 - 0.25, 0, 0]);

  const head = joint(spine, [0, 1.58, 0.28]); j.head = head;
  lump(head, 0.34, [0, 0.1, 0], [1, 1.05, 0.95], plate);
  part(head, box(0.56, 0.11, 0.2), iron, [0, 0.19, 0.24], [0.2, 0, 0]);
  part(head, spike(0.07, 0.26, 4), bronze, [0, 0.12, 0.35], [Math.PI, Math.PI / 4, 0], [1, 1, 0.6]);
  for (const s of [-1, 1]) {
    part(head, ball(0.055, 10, 8), molten, [s * 0.13, 0.1, 0.3], [0, 0, s * 0.35], [1.5, 0.6, 0.8]);
    lump(head, 0.14, [s * 0.2, -0.03, 0.2], [0.9, 1.1, 0.8], plate);
    part(head, horn([[0, 0, 0], [s * 0.42, 0.14, -0.06], [s * 0.66, 0.52, 0.02], [s * 0.56, 0.95, 0.3]], 0.15), bone, [s * 0.24, 0.24, -0.02]);
    part(head, horn([[0, 0, 0], [s * 0.2, -0.12, 0.12], [s * 0.26, -0.08, 0.36]], 0.07), bone, [s * 0.28, 0, 0.02]);
    for (const k of [0.38, 0.62]) part(head, ring(0.12 - k * 0.04, 0.02), bronze, [s * (0.24 + k * 0.72), 0.24 + k * 0.4, -0.04], [Math.PI / 2, -s * 0.9, 0]);
  }
  for (let i = 0; i < 7; i += 1) { const a = -1.4 + i * 0.466; part(head, spike(0.045, 0.34 - Math.abs(i - 3) * 0.055, 5), bronze, [Math.sin(a) * 0.27, 0.45 - Math.abs(i - 3) * 0.02, Math.cos(a) * 0.2 - 0.03], [0.25 * Math.cos(a), 0, -0.35 * Math.sin(a)]); }
  part(head, ring(0.3, 0.045, Math.PI * 2, 8, 24), bronze, [0, 0.3, -0.02], [Math.PI / 2 - 0.15, 0, 0]);
  const jaw = joint(head, [0, -0.08, 0.08]); j.jaw = jaw;
  lump(jaw, 0.2, [0, -0.08, 0.14], [1.2, 0.55, 1], hide);
  part(jaw, box(0.24, 0.05, 0.14), molten, [0, -0.01, 0.15]);
  for (let i = -3; i <= 3; i += 1) part(jaw, spike(0.028, 0.12 + (Math.abs(i) === 3 ? 0.08 : 0), 5), bone, [i * 0.055, 0.02, 0.27 - Math.abs(i) * 0.02]);

  for (const [side, s] of [['L', 1], ['R', -1]]) {
    const shoulder = joint(spine, [s * 1.12, 1.12, -0.08]); j[`arm${side}`] = shoulder;
    lump(shoulder, 0.52, [s * 0.1, 0.1, 0], [1.1, 0.95, 1.05], plate);
    part(shoulder, ring(0.5, 0.075, Math.PI * 2, 8, 24), bronze, [s * 0.14, -0.08, 0], [Math.PI / 2, s * 0.35, 0]);
    for (let i = 0; i < 3; i += 1) part(shoulder, horn([[0, 0, 0], [s * 0.18, 0.26, 0], [s * 0.2, 0.55 - i * 0.08, 0]], 0.1), bone, [s * (0.2 + i * 0.07), 0.4 - i * 0.1, (i - 1) * 0.3], [(i - 1) * 0.4, 0, 0]);
    lump(shoulder, 0.29, [s * 0.04, -0.5, 0], [0.9, 1.4, 0.9]);
    const elbow = joint(shoulder, [s * 0.06, -0.98, 0]); j[`fore${side}`] = elbow;
    lump(elbow, 0.24, [0, 0, -0.05], [1, 1, 1], hide);
    part(elbow, spike(0.12, 0.45, 5), bone, [0, 0, -0.32], [-Math.PI / 2 - 0.3, 0, 0]);
    lump(elbow, 0.38, [0, -0.5, 0.03], [0.95, 1.4, 0.95], plate);
    for (const [y, r] of [[-0.24, 0.34], [-0.82, 0.3]]) part(elbow, ring(r, 0.065, Math.PI * 2, 8, 20), iron, [0, y, 0.03], [Math.PI / 2, 0, 0]);
    const hand = joint(elbow, [0, -1.02, 0.05]); j[`hand${side}`] = hand;
    lump(hand, 0.3, [0, -0.1, 0], [1.05, 0.95, 1], hide);
    for (let i = -1; i <= 1; i += 1) { lump(hand, 0.1, [i * 0.18, -0.34, 0.14], [0.9, 1.3, 0.9], plate, 0); part(hand, spike(0.05, 0.22, 5), bone, [i * 0.18, -0.52, 0.2], [Math.PI - 0.4, 0, 0]); }
    lump(hand, 0.11, [-s * 0.3, -0.16, 0.18], [1, 1, 1.3], plate, 0);

    const thigh = joint(hips, [s * 0.46, -0.15, 0]); j[`leg${side}`] = thigh;
    lump(thigh, 0.34, [s * 0.04, -0.4, 0], [0.95, 1.55, 1]);
    const knee = joint(thigh, [s * 0.08, -0.9, 0.05]); j[`shin${side}`] = knee;
    lump(knee, 0.22, [0, 0.02, 0.18], [1.1, 1.2, 0.8], plate, 0);
    part(knee, spike(0.1, 0.36, 5), bone, [0, 0.1, 0.4], [1.2, 0, 0]);
    lump(knee, 0.3, [0, -0.45, -0.02], [1, 1.5, 1], plate);
    part(knee, ring(0.31, 0.06, Math.PI * 2, 8, 20), bronze, [0, -0.62, 0], [Math.PI / 2, 0, 0]);
    lump(knee, 0.34, [0, -0.92, 0.14], [1.1, 0.55, 1.45], hide);
    for (let i = -1; i <= 1; i += 1) part(knee, spike(0.075, 0.24, 5), bone, [i * 0.19, -0.99, 0.62], [Math.PI / 2 + 0.2, 0, 0]);
  }

  // A maul in the right hand.
  const maul = joint(j.handR, [0, -0.15, 0.08]); maul.rotation.x = Math.PI / 2 - 0.15; j.maul = maul;
  part(maul, tube(0.085, 0.1, 2.5, 10), iron, [0, 0.62, 0]);
  for (const y of [-0.55, -0.1, 0.3, 1.3]) part(maul, ring(0.11, 0.035, Math.PI * 2, 8, 16), bronze, [0, y, 0], [Math.PI / 2, 0, 0]);
  part(maul, spike(0.11, 0.3, 6), bronze, [0, -0.76, 0], [Math.PI, 0, 0]);
  lump(maul, 0.44, [0, 1.95, 0], [1.25, 0.95, 0.95], plate);
  for (const s of [-1, 1]) {
    part(maul, tube(0.4, 0.44, 0.14, 8), bronze, [s * 0.5, 1.95, 0], [0, 0, Math.PI / 2]);
    part(maul, spike(0.22, 0.42, 6), iron, [s * 0.77, 1.95, 0], [0, 0, -s * Math.PI / 2]);
    part(maul, spike(0.13, 0.4, 5), iron, [0, 1.95 + s * 0.02, s * 0.52], [s * Math.PI / 2, 0, 0]);
  }
  part(maul, spike(0.14, 0.45, 6), iron, [0, 2.5, 0]);
  part(maul, ring(0.46, 0.05, Math.PI * 2, 8, 24), molten, [0, 1.95, 0], [0, Math.PI / 2, 0]);
  const head_ = joint(maul, [0, 1.95, 0]);

  arenaMerge(THREE, root);
  return { ...j, heart, maulHead: head_, heat, clock, molten };
}

/* Joint angles for each thing either of them does. Positive x swings a limb back, negative forward. */
const ARENA_KNIGHT = {
  stand: { armL_z: 0.18, armR_z: -0.2, foreL: -0.35, foreR: -0.55, armR: -0.15, legL_z: 0.05, legR_z: -0.05, sword: 0.55 },
  attack0: [[0, { armR: -0.4, foreR: -0.6, armR_z: -0.3 }], [0.14, { armR: -2.2, armR_z: -1.3, foreR: -0.5, spine_y: -0.8, legL: -0.45, legR: 0.3, shinL: 0.4, armL: 0.4 }], [0.26, { armR: -1.1, armR_z: 0.55, foreR: -0.2, spine_y: 0.75, legL: -0.55, shinL: 0.5, legR: 0.35, armL: 0.5, sword: 0.5 }], [0.46, { armR: -0.5, armR_z: 0.3, foreR: -0.5, spine_y: 0.3 }]],
  attack1: [[0, { armR: -0.8, armR_z: 0.4, spine_y: 0.4 }], [0.12, { armR: -1.5, armR_z: 0.9, foreR: -0.9, spine_y: 0.85, legR: -0.45, legL: 0.3, shinR: 0.4 }], [0.26, { armR: -1.35, armR_z: -1.25, foreR: -0.1, spine_y: -0.8, legR: -0.55, shinR: 0.55, legL: 0.35, sword: 0.5 }], [0.46, { armR: -0.5, armR_z: -0.5, spine_y: -0.3 }]],
  attack2: [[0, { armR: -0.8 }], [0.24, { armR: -3.0, foreR: -0.7, armL: -2.6, foreL: -0.9, spine_x: -0.3, hips_y: 0.08, legL: -0.3, sword: 0.2 }], [0.36, { armR: -0.5, foreR: -0.1, armL: -0.3, spine_x: 0.6, hips_y: -0.2, legL: -0.85, shinL: 1.0, legR: 0.4, shinR: 0.3, sword: 0.9 }], [0.6, { armR: -0.4, spine_x: 0.15 }]],
  heavy: [[0, {}], [0.4, { armR: -3.2, foreR: -1.0, armL: -2.9, foreL: -1.0, spine_x: -0.45, spine_y: -0.4, legL: -0.5, legR: 0.4, shinL: 0.4, hips_y: -0.06, sword: -0.1 }], [0.55, { armR: -0.6, foreR: -0.05, armL: -0.55, spine_x: 0.75, hips_y: -0.3, legL: -1.1, shinL: 1.3, legR: 0.5, shinR: 0.5, sword: 1.0 }], [0.95, { armR: -0.3, spine_x: 0.2 }]],
  cast: [[0, {}], [0.14, { armL: -1.55, foreL: -0.1, armL_z: -0.15, spine_y: -0.35, armR: 0.35, legL: -0.35, shinL: 0.3, legR: 0.25, head_x: -0.05 }], [0.34, { armL: -1.6, armL_z: -0.1, spine_y: -0.2, armR: 0.35, legL: -0.35, shinL: 0.3, legR: 0.25 }], [0.75, { armL: -0.2 }]],
  flinch: [[0, {}], [0.08, { spine_x: -0.45, head_x: -0.3, armL_z: 0.7, armR_z: -0.7, legL: 0.3, shinR: 0.4 }], [0.32, {}]],
  down: [[0, {}], [0.45, { hips_y: -0.45, legL: -1.3, shinL: 2.1, legR: 0.3, shinR: 1.5, spine_x: 0.35, head_x: 0.5, armR: -0.3 }], [1.3, { hips_y: -0.78, body_x: 1.25, legL: -0.2, shinL: 0.3, legR: 0.1, shinR: 0.2, spine_x: 0.1, head_x: -0.3, armL: -2.6, armR: -2.4, armL_z: 0.5, armR_z: -0.5 }]],
};
const ARENA_TITAN = {
  stand: { armL_z: 0.28, armR_z: -0.3, foreL: -0.35, foreR: -0.75, armR: -0.25, spine_x: 0.14, head_x: -0.1, legL_z: 0.07, legR_z: -0.07, legL: -0.12, legR: -0.12, shinL: 0.24, shinR: 0.24, hips_y: -0.04, maul: 0.2 },
  slam: [[0, {}], [1, { armR: -3.1, foreR: -0.7, armL: -2.9, foreL: -0.8, armL_z: -0.45, armR_z: 0.45, spine_x: -0.5, head_x: -0.25, hips_y: 0.12, jaw: 0.55 }]],
  slamHit: [[0, { armR: -3.1, foreR: -0.7, armL: -2.9, spine_x: -0.5 }], [0.14, { armR: -0.85, foreR: -0.05, armL: -0.85, foreL: -0.1, armL_z: -0.4, armR_z: 0.4, spine_x: 0.85, hips_y: -0.55, legL: -0.85, shinL: 1.35, legR: -0.3, shinR: 1.0, jaw: 0.3, maul: 0.35 }], [1.2, {}]],
  sweep: [[0, {}], [1, { armR: -1.35, armR_z: -1.55, foreR: -0.5, spine_y: -1.05, spine_x: 0.2, armL: -0.9, legL: -0.3, legR: 0.2, jaw: 0.35, maul: 0.3 }]],
  sweepHit: [[0, { armR: -1.35, armR_z: -1.55, spine_y: -1.05 }], [0.18, { armR: -1.2, armR_z: 0.85, foreR: -0.1, spine_y: 1.15, spine_x: 0.35, armL: 0.4, armL_z: 0.8, legR: -0.5, shinR: 0.6, maul: 0.45 }], [1.1, {}]],
  charge: [[0, {}], [1, { spine_x: 0.75, head_x: -0.55, hips_y: -0.45, legL: -0.8, shinL: 1.3, legR: 0.5, shinR: 0.7, armL: 0.7, armR: 0.6, jaw: 0.4 }]],
  meteors: [[0, {}], [1, { armL: -2.95, armL_z: 0.55, foreL: -0.35, armR: -0.7, armR_z: -0.7, spine_x: -0.35, head_x: -0.55, jaw: 0.75, hips_y: 0.08 }]],
  nova: [[0, {}], [1, { armL: -0.9, armR: -0.9, armL_z: -0.55, armR_z: 0.55, foreL: -1.7, foreR: -1.7, spine_x: 0.55, head_x: 0.45, hips_y: -0.4, legL: -0.55, shinL: 1.0, legR: -0.55, shinR: 1.0 }]],
  novaHit: [[0, { spine_x: 0.55, hips_y: -0.4 }], [0.16, { armL: -0.5, armR: -0.5, armL_z: 1.6, armR_z: -1.6, spine_x: -0.5, head_x: -0.6, jaw: 0.85, hips_y: 0.1 }], [1.6, {}]],
  roar: [[0, {}], [0.4, { armL_z: 1.3, armR_z: -1.3, armL: -0.5, armR: -0.7, foreL: -0.9, spine_x: -0.45, head_x: -0.65, jaw: 0.9 }], [1.4, { armL_z: 1.3, armR_z: -1.3, armL: -0.5, armR: -0.7, foreL: -0.9, spine_x: -0.45, head_x: -0.65, jaw: 0.9 }], [1.8, {}]],
  down: [[0, {}], [0.9, { hips_y: -0.75, legL: -1.35, shinL: 2.0, legR: 0.2, shinR: 1.5, spine_x: 0.45, head_x: 0.5, jaw: 0.6, armL: -0.2, armR: -0.4 }], [1.7, { hips_y: -0.8, legL: -1.35, shinL: 2.0, legR: 0.2, shinR: 1.5, spine_x: 0.5, head_x: 0.6, jaw: 0.6 }], [2.7, { hips_y: -1.3, body_x: 1.2, legL: -0.3, shinL: 0.5, shinR: 0.3, armL: -2.4, armR: -2.2, armL_z: 0.6, armR_z: -0.6 }]],
};

/* Sets a rig from a pose laid over its standing pose, easing towards it. */
function arenaPosed(rig, stand, pose, ease, hipsHigh) {
  const want = (name) => (stand[name] || 0) + (pose[name] || 0);
  const set = (part, axis, value) => { part.rotation[axis] += (value - part.rotation[axis]) * ease; };
  for (const name of ['armL', 'armR', 'foreL', 'foreR', 'legL', 'legR', 'shinL', 'shinR', 'spine', 'head', 'body']) {
    const part = rig[name];
    set(part, 'x', want(name) + want(`${name}_x`)); set(part, 'y', want(`${name}_y`)); set(part, 'z', want(`${name}_z`));
  }
  if (rig.jaw) set(rig.jaw, 'x', want('jaw'));
  if (rig.sword) set(rig.sword, 'x', Math.PI / 2 + want('sword') - 0.55);
  if (rig.maul) set(rig.maul, 'x', Math.PI / 2 - 0.35 + want('maul'));
  rig.hips.position.y += (hipsHigh + want('hips_y') - rig.hips.position.y) * ease;
}

/* A walking or running stride laid over a pose. */
function arenaStride(pose, phase, much, run) {
  const add = (name, v) => { pose[name] = (pose[name] || 0) + v * much; };
  const s = Math.sin(phase), c = Math.cos(phase);
  add('legL', -s * run); add('legR', s * run); add('shinL', Math.max(0, c) * run * 1.5); add('shinR', Math.max(0, -c) * run * 1.5);
  add('armL', s * run * 0.75); add('armR', -s * run * 0.25); add('hips_y', Math.abs(c) * 0.07 - 0.05); add('spine_x', run * 0.14); add('spine_y', s * 0.12);
}

/* ---------- the hall ---------- */
function arenaCanvas(size, draw) {
  const canvas = globalThis.document.createElement('canvas'); canvas.width = canvas.height = size;
  draw(canvas.getContext('2d'), size);
  return canvas;
}

/* The floor: rings of fitted slabs, cut lines and a great sigil. Returns the lines that glow as their own picture. */
function arenaFloorArt(size, stonePicture) {
  const luck = dice(29), mid = size / 2, unit = size / 2 / 20;
  const circle = (g, r) => { g.beginPath(); g.arc(mid, mid, r * unit, 0, Math.PI * 2); g.stroke(); };
  const spoke = (g, a, r0, r1) => { g.beginPath(); g.moveTo(mid + Math.cos(a) * r0 * unit, mid + Math.sin(a) * r0 * unit); g.lineTo(mid + Math.cos(a) * r1 * unit, mid + Math.sin(a) * r1 * unit); g.stroke(); };
  const rune = (g, x, y, s, turn) => {
    g.save(); g.translate(x, y); g.rotate(turn); g.beginPath();
    const spot = () => [luck.pick([-1, 0, 1]) * s * 0.55, luck.pick([-1, -0.5, 0, 0.5, 1]) * s];
    g.moveTo(0, -s); g.lineTo(0, s);
    for (let i = 0; i < 2; i += 1) { g.moveTo(...spot()); g.lineTo(...spot()); }
    g.stroke(); g.restore();
  };
  const colour = arenaCanvas(size, (g) => {
    g.fillStyle = '#6d665f'; g.fillRect(0, 0, size, size);
    const edges = [0, 3.2, 5.6, 8, 10.4, 12.8, 15.2, 17.6, 20.5];
    for (let ringAt = 1; ringAt < edges.length; ringAt += 1) {
      const count = Math.round(5 + ringAt * 4), shift = luck.next() * 6;
      for (let i = 0; i < count; i += 1) {
        const a = shift + (i / count) * Math.PI * 2, b = shift + ((i + 1) / count) * Math.PI * 2, shade = luck.between(78, 126);
        g.fillStyle = `rgb(${shade + 8},${shade},${shade - 7})`;
        g.beginPath(); g.arc(mid, mid, edges[ringAt] * unit, a, b); g.arc(mid, mid, edges[ringAt - 1] * unit, b, a, true); g.closePath(); g.fill();
      }
    }
    if (stonePicture) { g.globalCompositeOperation = 'overlay'; g.globalAlpha = 0.9; const tile = size / 5; for (let x = 0; x < 5; x += 1) for (let y = 0; y < 5; y += 1) g.drawImage(stonePicture, x * tile, y * tile, tile, tile); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; }
    // Wear, stains and grit.
    for (let i = 0; i < 2600; i += 1) { const v = luck.next() < 0.5 ? 0 : 255; g.fillStyle = `rgba(${v},${v},${v},${luck.between(0.02, 0.09)})`; g.beginPath(); g.ellipse(luck.next() * size, luck.next() * size, luck.between(1, size / 90), luck.between(1, size / 140), luck.next() * 3, 0, 7); g.fill(); }
    g.lineCap = 'round';
    g.strokeStyle = '#2a2521'; g.lineWidth = unit * 0.11;
    for (let ringAt = 1; ringAt < edges.length; ringAt += 1) { circle(g, edges[ringAt]); const count = Math.round(5 + ringAt * 4); luck.next(); for (let i = 0; i < count; i += 1) spoke(g, (i / count) * Math.PI * 2 + ringAt * 1.7, edges[ringAt - 1], edges[ringAt]); }
    g.lineWidth = unit * 0.035;
    for (let i = 0; i < 90; i += 1) { let x = luck.next() * size, y = luck.next() * size; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 6; k += 1) { x += luck.between(-1, 1) * unit * 0.6; y += luck.between(-1, 1) * unit * 0.6; g.lineTo(x, y); } g.stroke(); }
    // The carved bands.
    g.strokeStyle = '#8a7350'; g.lineWidth = unit * 0.16; for (const r of [3.2, 8.9, 9.9, 16.2]) circle(g, r);
    g.strokeStyle = '#2f2922'; g.lineWidth = unit * 0.08;
    for (let i = 0; i < 48; i += 1) { const a = (i / 48) * Math.PI * 2; rune(g, mid + Math.cos(a) * 9.4 * unit, mid + Math.sin(a) * 9.4 * unit, unit * 0.32, a + Math.PI / 2); }
    for (let i = 0; i < 110; i += 1) { const a = (i / 110) * Math.PI * 2; g.beginPath(); g.arc(mid + Math.cos(a) * 16.6 * unit, mid + Math.sin(a) * 16.6 * unit, unit * 0.22, a, a + 4.2); g.stroke(); }
  });
  const sigil = arenaCanvas(size / 2, (g) => {
    g.scale(0.5, 0.5); g.fillStyle = '#000'; g.fillRect(0, 0, size, size); g.strokeStyle = '#fff'; g.lineCap = 'round';
    g.lineWidth = unit * 0.07; for (const r of [2.6, 3.05, 6.9]) circle(g, r);
    g.lineWidth = unit * 0.045; for (const r of [7.25, 16.2]) circle(g, r);
    for (const turn of [0, Math.PI / 3]) { g.beginPath(); for (let i = 0; i <= 3; i += 1) { const a = turn + (i / 3) * Math.PI * 2 - Math.PI / 2; g.lineTo(mid + Math.cos(a) * 6.9 * unit, mid + Math.sin(a) * 6.9 * unit); } g.stroke(); }
    for (let i = 0; i < 6; i += 1) { const a = (i / 6) * Math.PI * 2 - Math.PI / 2, x = mid + Math.cos(a) * 6.9 * unit, y = mid + Math.sin(a) * 6.9 * unit; g.beginPath(); g.arc(x, y, unit * 0.75, 0, 7); g.stroke(); g.lineWidth = unit * 0.08; rune(g, x, y, unit * 0.42, a + Math.PI / 2); g.lineWidth = unit * 0.045; }
    g.lineWidth = unit * 0.075;
    for (let i = 0; i < 28; i += 1) { const a = (i / 28) * Math.PI * 2; rune(g, mid + Math.cos(a) * 4.55 * unit, mid + Math.sin(a) * 4.55 * unit, unit * 0.42, a + Math.PI / 2); }
    for (let i = 0; i < 12; i += 1) spoke(g, (i / 12) * Math.PI * 2, 0.9, 2.6);
    circle(g, 0.9);
  });
  return { colour, sigil };
}

/* A relief picture from the brightness of another. */
function arenaRelief(source, strength = 2.4) {
  const size = 1024;
  return arenaCanvas(size, (g) => {
    g.drawImage(source, 0, 0, size, size);
    const image = g.getImageData(0, 0, size, size), data = image.data, high = new Float32Array(size * size);
    for (let i = 0; i < high.length; i += 1) high[i] = data[i * 4] / 255;
    for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
      const i = y * size + x, dx = (high[y * size + Math.max(0, x - 1)] - high[y * size + Math.min(size - 1, x + 1)]) * strength, dy = (high[Math.min(size - 1, y + 1) * size + x] - high[Math.max(0, y - 1) * size + x]) * strength, long = Math.hypot(dx, dy, 1);
      data[i * 4] = (dx / long) * 127 + 128; data[i * 4 + 1] = (dy / long) * 127 + 128; data[i * 4 + 2] = (1 / long) * 127 + 128;
    }
    g.putImageData(image, 0, 0);
  });
}

/* A tall pointed window of coloured glass, each one its own colours. */
function arenaGlass(seed) {
  const luck = dice(seed), wide = 256, high = 640;
  const canvas = globalThis.document.createElement('canvas'); canvas.width = wide; canvas.height = high;
  const g = canvas.getContext('2d');
  const tones = [['#2b4f9e', '#4a86d9', '#8fd0ff', '#e8c56a'], ['#6b2a8c', '#a24fc4', '#d99cff', '#ffd98a'], ['#1d6f7a', '#35a8a0', '#a5f0d8', '#f0a858']][seed % 3];
  g.fillStyle = '#05070c'; g.fillRect(0, 0, wide, high);
  for (let y = 0; y < high; y += 32) for (let x = 0; x < wide; x += 32) {
    g.fillStyle = luck.pick(tones); g.globalAlpha = luck.between(0.45, 0.95);
    const off = (y / 32) % 2 ? 16 : 0;
    g.beginPath(); g.moveTo(x + off, y - 16); g.lineTo(x + off + 16, y); g.lineTo(x + off, y + 16); g.lineTo(x + off - 16, y); g.closePath(); g.fill();
  }
  g.globalAlpha = 1; g.strokeStyle = '#080a10'; g.lineWidth = 3;
  for (let k = -high; k < wide + high; k += 32) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + high, high); g.moveTo(k, 0); g.lineTo(k - high, high); g.stroke(); }
  // A round rose near the top and the stone tracery.
  g.lineWidth = 9;
  for (let i = 0; i < 8; i += 1) { const a = (i / 8) * Math.PI * 2; g.fillStyle = tones[i % 4]; g.beginPath(); g.ellipse(128 + Math.cos(a) * 44, 170 + Math.sin(a) * 44, 40, 20, a, 0, 7); g.fill(); g.stroke(); }
  g.fillStyle = '#ffe7b0'; g.beginPath(); g.arc(128, 170, 24, 0, 7); g.fill(); g.stroke();
  g.beginPath(); g.arc(128, 170, 92, 0, 7); g.stroke();
  for (const x of [4, 86, 170, 252]) { g.beginPath(); g.moveTo(x, 262); g.lineTo(x, high); g.stroke(); }
  for (const x of [45, 128, 211]) { g.beginPath(); g.arc(x, 300, 41, Math.PI, 0); g.stroke(); }
  for (const y of [420, 540]) { g.beginPath(); g.moveTo(0, y); g.lineTo(wide, y); g.stroke(); }
  return canvas;
}

function arenaHall(THREE, scene, fx, quality, renderer) {
  const { part, joint, turned, box, ball, tube, spike, ring, rock } = arenaMaker(THREE);
  const made = [], keep = (thing) => { made.push(thing); return thing; };
  const texture = (canvas, colour = true, repeat) => {
    const t = keep(new THREE.CanvasTexture(canvas)); t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
    return t;
  };
  const grain = surfacePixels('concrete', 256, 4);
  const fromPixels = (data) => arenaCanvas(256, (g) => { const image = g.createImageData(256, 256); image.data.set(data); g.putImageData(image, 0, 0); });
  const grainColour = fromPixels(grain.colour), grainNormal = fromPixels(grain.normal);
  const stone = (color, repeat = [1, 1], more = {}) => keep(new THREE.MeshStandardMaterial({ color, roughness: 0.82, metalness: 0.05, map: texture(grainColour, true, repeat), normalMap: texture(grainNormal, false, repeat), ...more }));
  const pale = stone('#d6cdc0', [2, 3]), warm = stone('#b3a393', [2, 1]), shadowed = stone('#7d7480', [6, 3]);
  const gilt = keep(new THREE.MeshStandardMaterial({ color: '#a8843f', metalness: 1, roughness: 0.38 }));
  const iron = keep(new THREE.MeshStandardMaterial({ color: '#33302f', metalness: 0.85, roughness: 0.45 }));

  // Floor
  const art = arenaFloorArt(quality ? 2048 : 1024);
  const floorPaint = keep(new THREE.MeshStandardMaterial({ map: texture(art.colour), normalMap: texture(arenaRelief(art.colour), false), roughness: 0.62, metalness: 0.12, emissive: '#3fb8ff', emissiveMap: texture(art.sigil), emissiveIntensity: 0.9 }));
  const floor = new THREE.Mesh(new THREE.CircleGeometry(20, 96), floorPaint); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

  const hall = new THREE.Group(); scene.add(hall);
  // A low step round the floor.
  part(hall, turned([[17.7, 0], [17.7, 0.28], [18.2, 0.3], [18.2, 0.55], [20.2, 0.57], [20.2, 0]].reverse(), 96), warm);
  part(hall, ring(17.72, 0.05, Math.PI * 2, 6, 128), gilt, [0, 0.29, 0], [Math.PI / 2, 0, 0]);

  // Wall
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(23, 23, 18, 96, 1, true), shadowed);
  shadowed.side = THREE.BackSide; wall.position.y = 9; hall.add(wall);
  for (const [y, r] of [[0.9, 22.8], [12.6, 22.6], [13.4, 22.9]]) part(hall, ring(r, 0.28, Math.PI * 2, 6, 128), warm, [0, y, 0], [Math.PI / 2, 0, 0]);

  // Columns: fluted shafts with footed bases and carved capitals.
  const shaft = new THREE.CylinderGeometry(0.62, 0.72, 7.6, 96, 1, true);
  { const p = shaft.attributes.position; for (let i = 0; i < p.count; i += 1) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 - 0.085 * Math.abs(Math.sin(a * 9)) ** 0.6; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } shaft.computeVertexNormals(); }
  const foot = turned([[1.15, 0], [1.15, 0.25], [1.02, 0.3], [1.05, 0.45], [0.9, 0.55], [0.82, 0.62], [0.86, 0.75], [0.72, 0.9]], 32);
  const capital = turned([[0.62, 0], [0.72, 0.1], [0.66, 0.2], [0.72, 0.32], [0.98, 0.72], [1.1, 0.8], [1.02, 0.9]], 32);
  const columns = [];
  for (let i = 0; i < 12; i += 1) {
    const a = ((i + 0.5) / 12) * Math.PI * 2, c = joint(hall, [Math.sin(a) * 19.2, 0.55, Math.cos(a) * 19.2]); c.rotation.y = a;
    part(c, box(2.3, 0.3, 2.3), warm, [0, 0.15, 0]); part(c, foot, pale, [0, 0.3, 0]); part(c, shaft, pale, [0, 4.95, 0]); part(c, capital, pale, [0, 8.7, 0]);
    for (const y of [1.25, 8.66]) part(c, ring(0.72, 0.07, Math.PI * 2, 8, 32), gilt, [0, y, 0], [Math.PI / 2, 0, 0]);
    for (let k = 0; k < 8; k += 1) { const b = (k / 8) * Math.PI * 2; part(c, spike(0.13, 0.5, 4), gilt, [Math.sin(b) * 0.82, 9.2, Math.cos(b) * 0.82], [Math.PI - 0.45 * Math.cos(b), 0, 0.45 * Math.sin(b)]); }
    part(c, box(2.2, 0.42, 2.2), warm, [0, 9.8, 0]); part(c, box(1.7, 2.6, 1.5), pale, [0, 11.3, 0]); part(c, spike(0.5, 2.2, 4), warm, [0, 13.9, 0], [0, Math.PI / 4, 0]);
    // A banner on the inner face.
    columns.push(c);
  }
  // Pointed arches between the columns.
  const span = 2 * 19.2 * Math.sin(Math.PI / 12), arc = new THREE.TorusGeometry(span * 0.78, 0.3, 6, 24, Math.acos(1 - (span / 2) / (span * 0.78)));
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2, r = 19.2 * Math.cos(Math.PI / 12), g = joint(hall, [Math.sin(a) * r, 9.9, Math.cos(a) * r]); g.rotation.y = a + Math.PI;
    const turn = arc.parameters.arc, out = span * 0.78 - span / 2;
    part(g, arc, warm, [out, 0, 0], [0, 0, Math.PI - turn]);
    part(g, arc, warm, [-out, 0, 0], [0, 0, 0]);
    part(g, ball(0.42, 12, 10), gilt, [0, Math.sin(turn) * span * 0.78 + 0.1, 0]);
  }

  // Windows, their frames and the light that falls from them.
  const shaftTime = { value: 0 }, shafts = [];
  const shaftPaint = (colour) => keep(new THREE.ShaderMaterial({
    uniforms: { colour: { value: new THREE.Color(colour) }, time: shaftTime, noise: { value: fx.noise } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; varying vec3 vWorld; varying vec3 vFace; void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; vFace = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `precision highp sampler3D; uniform vec3 colour; uniform float time; uniform sampler3D noise; varying vec2 vUv; varying vec3 vWorld; varying vec3 vFace;
      void main() {
        float soft = pow(abs(dot(normalize(cameraPosition - vWorld), normalize(vFace))), 2.0);
        float n = texture(noise, vWorld * 0.09 + vec3(0.0, -time * 0.02, time * 0.01)).r;
        float a = soft * smoothstep(0.0, 0.55, vUv.y) * smoothstep(1.0, 0.75, vUv.y) * (0.25 + n * n * 1.6) * 0.075;
        a *= smoothstep(2.0, 9.0, length(cameraPosition - vWorld));
        gl_FragColor = vec4(colour * a, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  const arch = (w, h) => { const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(-w / 2, h - w * 0.8); s.quadraticCurveTo(-w / 2, h - w * 0.2, 0, h); s.quadraticCurveTo(w / 2, h - w * 0.2, w / 2, h - w * 0.8); s.lineTo(w / 2, 0); s.closePath(); return s; };
  const pane = new THREE.ShapeGeometry(arch(3.4, 8.4), 16);
  { const p = pane.attributes.position, uv = pane.attributes.uv; for (let i = 0; i < p.count; i += 1) uv.setXY(i, p.getX(i) / 3.4 + 0.5, p.getY(i) / 8.4); }
  const frameShape = arch(4.3, 9.1); frameShape.holes.push(arch(3.4, 8.4));
  const frameGeometry = new THREE.ExtrudeGeometry(frameShape, { depth: 0.55, bevelEnabled: true, bevelSize: 0.1, bevelThickness: 0.1, bevelSegments: 1, curveSegments: 16 });
  const glassPaints = [0, 1, 2].map((k) => keep(new THREE.MeshBasicMaterial({ map: texture(arenaGlass(k + 3)), color: new THREE.Color().setScalar(1.55), fog: false })));
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2, g = joint(hall, [Math.sin(a) * 22.55, 2.6, Math.cos(a) * 22.55]); g.rotation.y = a + Math.PI;
    part(g, pane, glassPaints[i % 3], [0, 0.1, 0]).castShadow = false;
    part(g, frameGeometry, warm, [0, -0.15, -0.1]);
    part(g, box(4.7, 0.4, 1.1), warm, [0, -0.25, 0.25]);
    if (i % 2 === 0) {
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 3.4, 15, 24, 1, true), shaftPaint(['#7fa8ff', '#c99cff', '#8fe6d0'][i % 3]));
      beam.position.set(Math.sin(a) * 16.8, 4.6, Math.cos(a) * 16.8);
      beam.rotation.set(0, a, 0, 'YXZ'); beam.rotation.x = -0.78; beam.renderOrder = 10; scene.add(beam); shafts.push(beam);
    }
  }

  // Banners that stir.
  const bannerArt = arenaCanvas(256, (g) => {
    g.fillStyle = '#4a0f18'; g.fillRect(0, 0, 256, 256); g.strokeStyle = '#b08a3e'; g.lineWidth = 9; g.strokeRect(34, 6, 188, 244);
    g.lineWidth = 6; g.beginPath(); g.arc(128, 96, 42, 0, 7); g.moveTo(128, 30); g.lineTo(128, 210); g.moveTo(72, 96); g.lineTo(184, 96); g.moveTo(92, 160); g.lineTo(128, 210); g.lineTo(164, 160); g.stroke();
  });
  const bannerPaint = keep(new THREE.MeshStandardMaterial({ map: texture(bannerArt), side: THREE.DoubleSide, roughness: 0.9 }));
  bannerPaint.onBeforeCompile = (shader) => { shader.uniforms.stir = shaftTime; shader.vertexShader = `uniform float stir;\n${shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n float hang = 1.0 - uv.y; transformed.z += sin(stir * 1.4 + position.y * 1.7 + position.x * 2.5) * 0.14 * hang + sin(position.x * 9.0) * 0.05;\n transformed.y += step(uv.y, 0.001) * abs(uv.x - 0.5) * -1.3;')}`; };
  const banner = new THREE.PlaneGeometry(1.5, 4.6, 10, 14);
  columns.forEach((c, i) => { if (i % 2) return; part(c, banner, bannerPaint, [0, 6.1, -0.92], [0, Math.PI, 0]); part(c, tube(0.05, 0.05, 1.9, 8), gilt, [0, 8.45, -0.92], [0, 0, Math.PI / 2]); });

  // Braziers with standing fire and their own lamps.
  const braziers = [], bowl = turned([[0, 0], [0.25, 0.02], [0.68, 0.3], [0.84, 0.55], [0.9, 0.58], [0.82, 0.62], [0.7, 0.45], [0, 0.35]], 28);
  const stand = turned([[0.6, 0], [0.62, 0.12], [0.3, 0.25], [0.16, 0.5], [0.24, 0.7], [0.12, 0.85], [0.12, 1.25], [0.26, 1.38]], 20);
  const embers = keep(new THREE.MeshStandardMaterial({ color: '#1a0c06', emissive: '#ff5a12', emissiveIntensity: 2.4, flatShading: true }));
  for (let i = 0; i < 4; i += 1) {
    const a = ((i + 0.5) / 4) * Math.PI * 2, at = [Math.sin(a) * 16.6, 0, Math.cos(a) * 16.6], g = joint(hall, at);
    part(g, stand, iron); part(g, bowl, iron, [0, 1.38, 0]); part(g, ring(0.87, 0.05, Math.PI * 2, 8, 32), gilt, [0, 1.95, 0], [Math.PI / 2, 0, 0]);
    for (let k = 0; k < 9; k += 1) part(g, rock(0.17, 40 + k, 0.3, 0), embers, [Math.sin(k * 2.4) * 0.09 * k, 1.82, Math.cos(k * 2.4) * 0.09 * k]);
    for (let k = 0; k < 6; k += 1) { const b = (k / 6) * Math.PI * 2; part(g, spike(0.06, 0.34, 4), gilt, [Math.sin(b) * 0.88, 2.1, Math.cos(b) * 0.88]); }
    fx.fire({ at: [at[0], 1.8, at[2]], size: 1.15, high: 2.1, light: false });
    const lamp = new THREE.PointLight('#ff8a3c', 45, 22, 1.7); lamp.position.set(at[0] * 0.93, 3.2, at[2] * 0.93); scene.add(lamp); braziers.push(lamp);
  }
  // Fallen stones at the edge.
  const rubble = new THREE.InstancedMesh(rock(1, 77, 0.35, 0), pale, 90), spot = new THREE.Object3D(), luck = dice(61);
  for (let i = 0; i < 90; i += 1) {
    const a = luck.next() * Math.PI * 2, r = luck.between(16.4, 18), s = luck.next() ** 2 * 0.35 + 0.05;
    spot.position.set(Math.sin(a) * r, s * 0.4 + (r > 17.7 ? 0.5 : 0), Math.cos(a) * r); spot.rotation.set(luck.next() * 6, luck.next() * 6, luck.next() * 6); spot.scale.set(s, s * 0.6, s); spot.updateMatrix(); rubble.setMatrixAt(i, spot.matrix);
  }
  rubble.castShadow = rubble.receiveShadow = true; hall.add(rubble);
  // Iron lamps hung on chains, high up.
  const link = ring(0.16, 0.035, Math.PI * 2, 5, 10), crystal = keep(new THREE.MeshStandardMaterial({ color: '#112', emissive: '#8fd8ff', emissiveIntensity: 3 }));
  for (let i = 0; i < 6; i += 1) {
    const a = (i / 6) * Math.PI * 2, g = joint(hall, [Math.sin(a) * 13, 9.5, Math.cos(a) * 13]);
    for (let k = 0; k < 22; k += 1) part(g, link, iron, [0, 1 + k * 0.26, 0], [0, k % 2 ? Math.PI / 2 : 0, 0]);
    part(g, ring(0.8, 0.06, Math.PI * 2, 8, 32), gilt, [0, 0, 0], [Math.PI / 2, 0, 0]);
    for (let k = 0; k < 6; k += 1) { const b = (k / 6) * Math.PI * 2; part(g, tube(0.02, 0.02, 1.3, 6), iron, [Math.sin(b) * 0.4, 0.45, Math.cos(b) * 0.4], [0.62 * -Math.cos(b), 0, 0.62 * Math.sin(b)]); part(g, spike(0.07, 0.28, 6), crystal, [Math.sin(b) * 0.8, 0.18, Math.cos(b) * 0.8]); }
  }
  for (const child of [...hall.children]) if (child.isGroup) arenaMerge(THREE, child);
  arenaMerge(THREE, hall);
  hall.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  for (const c of columns) c.traverse((o) => { if (o.isMesh) o.castShadow = true; });

  // Better stone from polyhaven (CC0) when it arrives; the hall is complete without it.
  const loader = new THREE.TextureLoader(), from = (id, kind) => `https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/${id}/${id}_${kind}_1k.jpg`;
  const lay = (materials, id, repeat, kind, slot) => loader.load(from(id, kind), (t) => {
    keep(t); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); t.anisotropy = 8; if (slot === 'map') t.colorSpace = THREE.SRGBColorSpace;
    for (const m of materials) { m[slot] = t; m.needsUpdate = true; }
  }, undefined, () => {});
  lay([shadowed], 'medieval_blocks_02', [22, 3], 'diff', 'map'); lay([shadowed], 'medieval_blocks_02', [22, 3], 'nor_gl', 'normalMap');
  loader.load(from('monastery_stone_floor', 'diff'), (t) => {
    const better = arenaFloorArt(floorPaint.map.image.width, t.image);
    floorPaint.map.image = better.colour; floorPaint.map.needsUpdate = true; t.dispose();
  }, undefined, () => {});

  return {
    floor: floorPaint, braziers,
    update(time, dt, rage) {
      shaftTime.value = time;
      braziers.forEach((lamp, i) => { lamp.intensity = 45 * (0.85 + 0.15 * Math.sin(time * 11 + i * 2) * Math.sin(time * 6.3 + i)); });
      floorPaint.emissiveIntensity = 0.55 + Math.sin(time * 1.6) * 0.2 + rage * 0.3;
      floorPaint.emissive.set(rage > 0.5 ? '#ff5a24' : '#3fb8ff');
    },
    dispose() {
      for (const t of made) t.dispose();
      for (const beam of shafts) { scene.remove(beam); beam.geometry.dispose(); }
      for (const lamp of braziers) scene.remove(lamp);
      for (const group of [hall, floor]) { group.traverse((o) => { o.geometry?.dispose(); }); scene.remove(group); }
    },
  };
}

/* The warnings painted on the floor, filling up until the blow falls. */
function arenaWarnings(THREE, scene, noise) {
  const plane = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), clock = { value: 0 };
  const marks = Array.from({ length: 12 }, () => {
    const material = new THREE.ShaderMaterial({
      uniforms: { kind: { value: 0 }, fill: { value: 0 }, angle: { value: 1 }, inner: { value: 0 }, shape: { value: new THREE.Vector2(1, 1) }, time: clock, noise: { value: noise }, strength: { value: 1 } },
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vAt; void main() { vAt = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `precision highp sampler3D; uniform float kind, fill, angle, inner, time, strength; uniform vec2 shape; uniform sampler3D noise; varying vec2 vAt;
        void main() {
          float a = 0.0; float n = texture(noise, vec3(vAt * shape * 0.14, time * 0.12)).r;
          if (kind < 0.5) {
            float r = length(vAt); if (r > 1.0) discard;
            float edge = smoothstep(1.0 - 0.14 / shape.x, 1.0, r);
            a = edge * 1.3 + 0.12 + smoothstep(fill, fill - 0.12, r) * (0.3 + n * 0.3) + exp(-pow((r - fill) * shape.x * 5.0, 2.0)) * 0.8;
          } else if (kind < 1.5) {
            float r = length(vAt), turn = abs(atan(vAt.x, vAt.y)); if (r > 1.0 || turn > angle * 0.5) discard;
            float edge = smoothstep(1.0 - 0.16 / shape.x, 1.0, r) + smoothstep(0.12 / (r * shape.x + 0.01), 0.0, angle * 0.5 - turn);
            a = edge * 1.1 + 0.12 + smoothstep(fill, fill - 0.12, r) * (0.3 + n * 0.3) + exp(-pow((r - fill) * shape.x * 5.0, 2.0)) * 0.8;
          } else if (kind < 2.5) {
            float along = vAt.y * 0.5 + 0.5, side = abs(vAt.x);
            float edge = smoothstep(1.0 - 0.2 / shape.x, 1.0, side);
            float chevron = step(0.6, fract(along * shape.y * 1.4 - side * 0.8 - time * 2.0));
            a = edge * 1.1 + 0.1 + smoothstep(fill, fill - 0.06, along) * (0.3 + n * 0.3) + chevron * 0.16;
          } else {
            float r = length(vAt); if (r > 1.0 || r < inner) discard;
            a = smoothstep(inner, 1.0, r) * (0.7 + n);
          }
          vec3 colour = mix(vec3(1.1, 0.08, 0.02), vec3(2.6, 0.9, 0.15), smoothstep(0.35, 1.1, a));
          gl_FragColor = vec4(colour * a * strength * 0.55, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const mesh = new THREE.Mesh(plane, material); mesh.visible = false; mesh.renderOrder = 1; scene.add(mesh);
    return mesh;
  });
  return {
    show(zones, fill, time) {
      clock.value = time;
      marks.forEach((mesh, i) => {
        const z = zones[i]; mesh.visible = Boolean(z); if (!z) return;
        const u = mesh.material.uniforms;
        mesh.position.set(z.x, 0.035 + i * 0.001, z.z); mesh.rotation.y = 0; u.fill.value = fill; u.strength.value = 0.75 + fill * 0.35;
        if (z.kind === 'circle') { u.kind.value = 0; mesh.scale.set(z.r, 1, z.r); u.shape.value.set(z.r, z.r); }
        else if (z.kind === 'arc') { u.kind.value = 1; u.angle.value = z.angle; mesh.scale.set(z.r, 1, z.r); mesh.rotation.y = z.facing; u.shape.value.set(z.r, z.r); }
        else if (z.kind === 'line') { u.kind.value = 2; const [ax, az] = arenaAhead(z.facing); mesh.position.x += ax * z.long / 2; mesh.position.z += az * z.long / 2; mesh.scale.set(z.wide / 2, 1, z.long / 2); mesh.rotation.y = z.facing; u.shape.value.set(z.wide / 2, z.long / 2); }
        else { u.kind.value = 3; const out = z.r + z.wide / 2; mesh.scale.set(out, 1, out); u.inner.value = Math.max(0, (z.r - z.wide / 2) / out); u.shape.value.set(out, out); }
      });
    },
    dispose() { marks.forEach((m) => { scene.remove(m); m.material.dispose(); }); plane.dispose(); },
  };
}

const ARENA_STYLE = `.xa{position:absolute;inset:0;pointer-events:none;color:#f4e9d4;font:600 13px/1.3 Cinzel,"Trajan Pro",Georgia,serif;letter-spacing:.06em;user-select:none;overflow:hidden;z-index:2}
.xa div{box-sizing:border-box}
.xa-boss{position:absolute;left:50%;top:3%;transform:translateX(-50%);width:min(620px,84%);text-align:center;text-shadow:0 1px 8px #000}
.xa-boss b{display:block;font-size:clamp(14px,2.2vw,21px);color:#ffd9a0;margin-bottom:5px;font-weight:600}
.xa-bar{position:relative;height:11px;border:1px solid #c6a15b;background:rgba(8,6,10,.72);box-shadow:0 0 0 2px rgba(0,0,0,.55),0 2px 14px #000;transform:skewX(-18deg);overflow:hidden}
.xa-bar i{position:absolute;left:0;top:0;bottom:0;transform-origin:left;width:100%}
.xa-bar i.lag{background:#f3d28a;transition:transform .7s cubic-bezier(.6,0,.4,1) .25s}
.xa-boss .xa-bar i.now{background:linear-gradient(180deg,#ff8a4a,#b3200e 55%,#6d0f08)}
.xa-warn{margin-top:9px;font-size:13px;color:#ff9a70;min-height:18px;text-transform:uppercase;letter-spacing:.22em}
.xa-hero{position:absolute;left:max(2.4%,env(safe-area-inset-left));bottom:4%;width:min(300px,38%);text-shadow:0 1px 6px #000}
.xa-hero .xa-bar{margin-top:6px}
.xa-hero .xa-bar:nth-child(2){height:14px}
.xa-hero .hp{background:linear-gradient(180deg,#ff6b6b,#a5121f)}
.xa-hero .st{background:linear-gradient(180deg,#b6e86a,#4f8a1c)}
.xa-hero .mp{background:linear-gradient(180deg,#7fd8ff,#1d63b8)}
.xa-hero .st-bar,.xa-hero .mp-bar{height:7px;width:82%}
.xa-spells{position:absolute;right:max(2.4%,env(safe-area-inset-right));bottom:4%;display:flex;gap:12px}
.xa-spell{width:64px;text-align:center;font-size:10px;text-shadow:0 1px 4px #000}
.xa-gem{position:relative;width:52px;height:52px;margin:0 auto 5px;transform:rotate(45deg) scale(.86);border:2px solid #c6a15b;background:rgba(10,8,14,.75);box-shadow:0 2px 12px #000,inset 0 0 14px var(--c);overflow:hidden;pointer-events:auto;cursor:pointer;padding:0}
.xa-gem span{position:absolute;inset:-12px;display:flex;align-items:center;justify-content:center;transform:rotate(-45deg);font-size:22px;color:#fff;text-shadow:0 0 12px var(--c),0 0 3px var(--c)}
.xa-gem em{position:absolute;inset:-12px;transform:rotate(-45deg);background:conic-gradient(rgba(0,0,0,.78) var(--left,0%),transparent 0)}
.xa-gem.off{filter:grayscale(.85) brightness(.7)}
.xa-keys{position:absolute;left:50%;bottom:1.2%;transform:translateX(-50%);font:500 11px system-ui,sans-serif;letter-spacing:.02em;opacity:.72;white-space:nowrap;text-shadow:0 1px 3px #000}
.xa-lock{position:absolute;width:30px;height:30px;margin:-15px;border:2px solid #ffe2ac;transform:rotate(45deg);box-shadow:0 0 10px #ff8a3a;opacity:.85}
.xa-lock:after{content:"";position:absolute;inset:11px;background:#fff}
.xa-end{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;background:radial-gradient(ellipse at center,rgba(0,0,0,.25),rgba(0,0,0,.82));opacity:0;transition:opacity 1.1s;text-align:center}
.xa-end h1{margin:0;font-size:clamp(34px,8vw,92px);font-weight:700;letter-spacing:.2em;text-shadow:0 0 34px var(--c),0 4px 20px #000;color:#fff6e4}
.xa-end p{margin:10px 16px 26px;font-size:15px;opacity:.85}
.xa-end button{pointer-events:auto;font:600 16px Cinzel,Georgia,serif;letter-spacing:.2em;color:#fff1d4;background:linear-gradient(180deg,rgba(120,80,30,.55),rgba(30,18,8,.8));border:1px solid #d8b36a;padding:13px 34px;cursor:pointer;box-shadow:0 0 22px rgba(0,0,0,.7)}
.xa-title{position:absolute;left:0;right:0;top:30%;text-align:center;font-size:clamp(24px,5vw,58px);letter-spacing:.24em;text-shadow:0 0 30px #ff6a1e,0 3px 12px #000;transition:opacity 1s}
.xa-title small{display:block;font-size:13px;letter-spacing:.5em;opacity:.8;margin-top:8px}
.xa-hurt{position:absolute;inset:0;box-shadow:inset 0 0 160px 40px rgba(190,10,0,.85);opacity:0}
@media (max-width:760px){.xa-keys{display:none}.xa-spells{right:auto;left:max(2.4%,env(safe-area-inset-left));bottom:104px;gap:6px}.xa-spell{width:52px;font-size:0}.xa-hero{width:52%}.xa-title{letter-spacing:.1em}}`;

function arenaHud(element, names, { again, cast }) {
  const page = element.ownerDocument, root = page.createElement('div'); root.className = 'xa';
  const style = page.createElement('style'); style.textContent = ARENA_STYLE; root.append(style);
  const make = (cls, parent = root, tag = 'div') => { const el = page.createElement(tag); el.className = cls; parent.append(el); return el; };
  const bar = (parent, cls, extra = '') => { const b = make(`xa-bar ${extra}`, parent), lag = make('lag', b, 'i'), now = make(`now ${cls}`, b, 'i'); return (k) => { lag.style.transform = now.style.transform = `scaleX(${arenaClamp(k, 0, 1)})`; }; };
  const hurt = make('xa-hurt');
  const boss = make('xa-boss'); make('', boss, 'b').textContent = names.boss;
  const bossBar = bar(boss, ''), warn = make('xa-warn', boss);
  const hero = make('xa-hero'); make('', hero).textContent = names.hero;
  const hpBar = bar(hero, 'hp'), stBar = bar(hero, 'st', 'st-bar'), mpBar = bar(hero, 'mp', 'mp-bar');
  const spells = make('xa-spells');
  const gems = ARENA_SPELLS.map((spell, i) => {
    const slot = make('xa-spell', spells), gem = make('xa-gem', slot, 'button'); gem.type = 'button'; gem.setAttribute('aria-label', spell.name);
    gem.style.setProperty('--c', ['#ff8a2a', '#53c8ff', '#8fffd0', '#c58bff'][i]);
    make('', gem, 'span').textContent = ['☀', '❄', '⛨', '⚡'][i];
    const shade = make('', gem, 'em'); make('', slot).textContent = `${spell.key} ${spell.name}`;
    gem.addEventListener('pointerdown', (e) => { e.preventDefault(); cast(i); });
    return { gem, shade };
  });
  make('xa-keys').textContent = 'WASD move · SPACE dodge · CLICK / J attack · RIGHT CLICK / K heavy · 1-4 spells · Q lock-on · drag to look · R restart';
  const lock = make('xa-lock');
  const title = make('xa-title'); title.textContent = names.boss.split(',')[0].toUpperCase(); make('', title, 'small').textContent = (names.boss.split(',')[1] || 'awakens').trim().toUpperCase();
  const end = make('xa-end'), head = make('', end, 'h1'), line = make('', end, 'p'), button = make('', end, 'button');
  button.type = 'button'; button.textContent = 'FIGHT AGAIN'; button.addEventListener('click', again); end.style.display = 'none';
  if (page.defaultView.getComputedStyle(element).position === 'static') element.style.position = 'relative';
  element.append(root);
  let shown = '', warnFor = 0, red = 0;
  return {
    root, lock,
    warn(text, seconds) { warn.textContent = text; warnFor = seconds; },
    hurt() { red = 1; },
    update(state, dt, time) {
      bossBar(state.boss.hp / state.boss.most); hpBar(state.hero.hp / ARENA.hero.hp); stBar(state.hero.stamina / 100); mpBar(state.hero.mana / 100);
      gems.forEach(({ gem, shade }, i) => { shade.style.setProperty('--left', `${(state.waits[i] / ARENA_SPELLS[i].wait) * 100}%`); gem.classList.toggle('off', state.waits[i] > 0 || state.hero.mana < ARENA_SPELLS[i].mana); });
      warnFor -= dt; if (warnFor <= 0) warn.textContent = '';
      red = Math.max(0, red - dt * 2); hurt.style.opacity = String(Math.max(red, state.hero.hp < 60 && state.hero.hp > 0 ? 0.3 + Math.sin(time * 4) * 0.1 : 0));
      title.style.opacity = state.time > 0.3 && state.time < 3 ? '1' : '0';
      const result = state.result && ((state.result === 'victory' && state.boss.state === 'dead' && state.boss.t > 3) || (state.result === 'defeat' && state.hero.t > 1.8)) ? state.result : '';
      if (result !== shown) {
        shown = result; end.style.display = result ? 'flex' : 'none';
        if (result) {
          head.textContent = result === 'victory' ? 'VICTORY' : 'YOU FELL';
          head.style.setProperty('--c', result === 'victory' ? '#ffb53a' : '#c5121f');
          line.textContent = result === 'victory' ? `${names.boss} is stone again. Time ${Math.floor(state.time / 60)}:${String(Math.floor(state.time % 60)).padStart(2, '0')}` : `${names.boss} still has ${Math.ceil((state.boss.hp / state.boss.most) * 100)} percent of its strength. Watch the floor, and dodge through the blow.`;
          page.defaultView.requestAnimationFrame(() => { end.style.opacity = '1'; });
        } else end.style.opacity = '0';
      }
    },
    dispose() { root.remove(); },
  };
}

/**
 * The whole game in one call; see the top of the file. Give the pass classes of three/addons for bloom and grade.
 * quality 0 is lighter. names: boss and hero. autostart false leaves the clock to you: game.step(seconds), game.render(seconds).
 */
async function arenaBattle(THREE, {
  element = globalThis.document.body, renderer, scene = new THREE.Scene(), camera, EffectComposer, RenderPass, UnrealBloomPass, ShaderPass,
  quality = 1, boss = 'Vaelgrim, the Ember Titan', hero = 'The Warden', difficulty = 1, seed = 7, autostart = true, sound = true,
  who = 'Male_Adult_08',
} = {}) {
  const win = element.ownerDocument.defaultView, sizeOf = () => [element.clientWidth || win.innerWidth, element.clientHeight || win.innerHeight];
  if (element === element.ownerDocument.body) { element.style.margin = '0'; element.style.height = '100vh'; element.style.overflow = 'hidden'; element.style.background = '#05060a'; }
  const own = !renderer;
  if (own) {
    renderer = new THREE.WebGLRenderer({ antialias: !EffectComposer, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(win.devicePixelRatio || 1, quality ? 1.25 : 1));
    renderer.setSize(...sizeOf());
    renderer.domElement.style.display = 'block';
    element.append(renderer.domElement);
  }
  camera ||= new THREE.PerspectiveCamera(52, sizeOf()[0] / sizeOf()[1], 0.2, 120);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene.background = new THREE.Color('#06070d'); scene.fog = new THREE.FogExp2('#0d0e1a', 0.016);
  const sky = daylight(THREE, renderer, scene, { sky: '#6272a8', ground: '#4a3527', strength: 0.65 });
  const hemi = new THREE.HemisphereLight('#8c9ade', '#4d3524', 1.5); scene.add(hemi);
  const moon = new THREE.DirectionalLight('#a9bcff', 2.3); moon.position.set(-9, 17, 7); moon.castShadow = true;
  moon.shadow.mapSize.set(quality ? 2048 : 1024, quality ? 2048 : 1024); Object.assign(moon.shadow.camera, { left: -19, right: 19, top: 19, bottom: -19, near: 2, far: 45 }); moon.shadow.bias = -0.0004; moon.shadow.normalBias = 0.03; scene.add(moon);
  const rim = new THREE.DirectionalLight('#ff9a5a', 1.3); rim.position.set(8, 6, -11); scene.add(rim);

  const fx = effects(THREE, scene, { camera, quality, lights: 3 });
  const hall = arenaHall(THREE, scene, fx, quality, renderer);
  fx.dust({ count: 650, area: [32, 11, 32], colour: [1.3, 1.0, 0.75], size: 0.02 });
  const knight = arenaKnight(THREE), titan = arenaTitan(THREE, fx.noise);
  knight.root.scale.setScalar(1.08); titan.root.scale.setScalar(1.06);
  scene.add(knight.root, titan.root);
  const warnings = arenaWarnings(THREE, scene, fx.noise);
  let warden = null, closed = false;
  // The made knight fights until the person is here, or for good if the person cannot be had.
  if (who && globalThis.document && globalThis.createImageBitmap) {
    peopleTake(THREE, who, { high: 1.86, moves: [] }).then((person) => { if (!closed) { warden = arenaBody(THREE, knight, person); warden.move(); } }).catch((why) => { globalThis.console?.warn?.('arena: the made knight stays', why?.message || why); });
  }
  const castFrom = (out) => (warden ? warden.from(out) : knight.handL.getWorldPosition(out));
  const frame = cinematicFrame(THREE, { renderer, scene, camera, EffectComposer, RenderPass, UnrealBloomPass, ShaderPass, effects: fx, quality, exposure: 1.15, bloom: 0.42 });
  const audio = sound ? sounds({ volume: 0.55 }) : { play() {}, music() {}, wake() {}, dispose() {}, ready: false };
  const input = controls(element, { actions: {
    dodge: { keys: ['Space', 'ShiftLeft'], pad: 1, touch: '⤳', label: 'dodge' }, attack: { keys: ['KeyJ', 'Mouse0'], pad: 2, touch: '⚔', label: 'attack' }, heavy: { keys: ['KeyK', 'Mouse2'], pad: 3, touch: '✦', label: 'heavy attack' },
    spell0: { keys: ['Digit1'], pad: 4 }, spell1: { keys: ['Digit2'], pad: 5 }, spell2: { keys: ['Digit3'], pad: 6 }, spell3: { keys: ['Digit4'], pad: 7 },
    lock: { keys: ['KeyQ', 'Tab'], pad: 11 }, again: { keys: ['KeyR'], pad: 9 },
  } });

  let fight, locked = true, yaw = 0, pitch = 0.28, time = 0, shake = 0, asked = null, buffered = {}, stride = 0, bossStride = 0, ward, trail, hitStop = 0, musicOn = false, walkedL = false;
  const eye = new THREE.Vector3(0, 4, 16), aim = new THREE.Vector3(0, 2, 0), want = new THREE.Vector3(), aimWant = new THREE.Vector3(), here = new THREE.Vector3(), there = new THREE.Vector3();
  const heroAt = (high = 1.3) => [fight.state.hero.x, high, fight.state.hero.z];
  const bossAt = (high = 2.6) => [fight.state.boss.x, high, fight.state.boss.z];

  const restart = () => {
    fight = arenaFight({ seed, difficulty });
    ward?.remove(); ward = fx.shield({ at: heroAt(1), radius: 1.3, kind: 'frost', on: false });
    trail?.remove(); trail = fx.ribbon({ kind: 'frost', width: 0.42, long: 12, fade: 0.14 });
    titan.root.visible = true; yaw = 0; locked = true; buffered = {};
    eye.set(2.6, 4.2, 15.5); aim.set(0, 2.5, -1);
  };
  const hud = arenaHud(element, { boss, hero }, { again: () => restart(), cast: (i) => { asked = i; } });
  restart();

  const react = (events) => {
    const s = fight.state;
    for (const e of events) {
      if (e.type === 'telegraph') { hud.warn(e.title, e.seconds + 0.3); audio.play({ wave: 'sawtooth', from: 55, to: 120, long: e.seconds, low: 500, noise: 0.25, loud: 0.7 }); if (e.attack === 'meteors') fx.impact({ at: bossAt(6), kind: 'fire', size: 0.8, ground: 0 }); }
      else if (e.type === 'strike') {
        const z = e.zones[0];
        if (e.attack === 'slam') { shake = 1; audio.play('blast'); fx.explosion({ at: [z.x, 0.7, z.z], size: 3, ground: 0 }); fx.shockwave({ at: [z.x, 0, z.z], radius: 5, colour: [2, 0.7, 0.15] }); }
        else if (e.attack === 'sweep') { shake = 0.55; audio.play({ noise: 1, low: 2600, lowTo: 200, long: 0.45, loud: 1 }); for (let i = -6; i <= 6; i += 1) { const a = z.facing + (i / 6) * z.angle / 2; fx.burst('spark', { at: [z.x + Math.sin(a) * 4.6, 0.35, z.z + Math.cos(a) * 4.6], many: 8, colour: [6, 2.4, 0.5], speed: 6, aim: [Math.cos(a), 0.7, -Math.sin(a)], spread: 0.6 }); fx.burst('puff', { at: [z.x + Math.sin(a) * 4.4, 0.3, z.z + Math.cos(a) * 4.4], many: 2, colour: [0.14, 0.1, 0.08], speed: 2, life: 0.9, size: 0.6 }); } }
        else if (e.attack === 'nova') { shake = 0.9; audio.play('blast'); fx.shockwave({ at: [z.x, 0.2, z.z], radius: 15, colour: [2.2, 0.65, 0.1], seconds: 1.15, shell: true }); fx.burst('ember', { at: bossAt(1.2), many: 160, colour: [5, 1.6, 0.25], speed: 12, life: 1.6, size: 0.07 }); }
        else if (e.attack === 'charge') { shake = 0.4; audio.play({ noise: 1, low: 700, long: 0.55, loud: 1.2 }); }
      }
      else if (e.type === 'meteor') { const z = e.zone; fx.spell({ from: [z.x + 4, 13, z.z - 3], to: [z.x, 0.25, z.z], kind: 'fire', speed: 55, size: 0.42, arc: 0, hit: false, onHit: () => { shake = Math.max(shake, 0.45); audio.play('blast', { loud: 0.5 }); fx.explosion({ at: [z.x, 0.55, z.z], size: 1.9, ground: 0, thick: 0.45 }); } }); }
      else if (e.type === 'swing') { audio.play({ noise: 0.7, low: e.heavy ? 1800 : 4200, lowTo: 300, long: e.heavy ? 0.42 : 0.2, loud: 0.55 }); trail.clear(); }
      else if (e.type === 'dodge') { audio.play({ noise: 0.6, low: 1500, long: 0.22, loud: 0.5 }); fx.burst('puff', { at: heroAt(0.15), many: 10, colour: [0.1, 0.09, 0.09], speed: 1.6, life: 0.8, size: 0.35 }); }
      else if (e.type === 'cast') {
        castFrom(here);
        if (e.id === 'sunfire') audio.play({ noise: 0.6, wave: 'sawtooth', from: 180, to: 520, long: 0.4, low: 2400 });
        else if (e.id === 'ward') { audio.play('power'); fx.shockwave({ at: heroAt(0.1), radius: 2.6, colour: [2.6, 2, 0.8], seconds: 0.5 }); }
        else if (e.id === 'storm') { audio.play({ wave: 'triangle', from: 120, to: 900, long: 0.6, loud: 0.8 }); fx.burst('mote', { at: here, many: 60, colour: [3, 1.6, 6], speed: 4, life: 0.8, size: 0.07 }); }
        else audio.play('laser');
      }
      else if (e.type === 'shot') {
        castFrom(here);
        const side = e.side * 1.7, a = s.hero.facing;
        there.set(s.boss.x, 2.7 + Math.abs(e.side) * 0.3, s.boss.z).lerp(here, ARENA.boss.radius * 0.6 / Math.max(2, here.distanceTo(there.set(s.boss.x, 2.7, s.boss.z))));
        if (e.id === 'sunfire') fx.spell({ from: here, to: there.clone(), kind: 'fire', speed: here.distanceTo(there) / e.seconds, size: 0.34, arc: 0.35 });
        else fx.spell({ from: [here.x + Math.cos(a) * side, here.y + 0.5, here.z - Math.sin(a) * side], to: [there.x + Math.cos(a) * e.side * 0.5, there.y, there.z - Math.sin(a) * e.side * 0.5], kind: 'frost', speed: here.distanceTo(there) / e.seconds, size: 0.2, arc: 0.9 });
      }
      else if (e.type === 'storm') { shake = 0.5; audio.play({ noise: 1, low: 9000, lowTo: 120, long: 0.7, loud: 1.2 }); fx.lightning({ from: [e.x + (Math.random() - 0.5) * 5, 14, e.z + (Math.random() - 0.5) * 5], to: [e.x, 2.8, e.z], kind: 'arcane', width: 0.5, seconds: 0.4 }); }
      else if (e.type === 'bossHit') {
        const dx = s.hero.x - s.boss.x, dz = s.hero.z - s.boss.z, l = Math.hypot(dx, dz) || 1;
        if (e.by === 'blade' || e.by === 'heavy') {
          const at = [s.boss.x + (dx / l) * 1.3, 1.7, s.boss.z + (dz / l) * 1.3];
          hitStop = e.by === 'heavy' ? 0.1 : 0.05; shake = Math.max(shake, e.by === 'heavy' ? 0.6 : 0.25); audio.play('hit');
          fx.burst('spark', { at, many: e.by === 'heavy' ? 90 : 40, colour: [7, 3.4, 0.8], speed: 9, aim: [dx / l, 0.5, dz / l], spread: 0.9, life: 0.6 });
          fx.burst('ember', { at, many: 14, colour: [4, 1.2, 0.2], speed: 3 });
        } else fx.burst('ember', { at: bossAt(2.6), many: 24, colour: [4, 1.4, 0.25], speed: 4 });
      }
      else if (e.type === 'heroHit') { hud.hurt(); frame.flash([0.28, 0.01, 0]); shake = Math.max(shake, 0.7); audio.play('hit', { pitch: 0.6, loud: 1.4 }); fx.burst('spark', { at: heroAt(1.2), many: 30, colour: [6, 1.2, 0.3], speed: 6 }); }
      else if (e.type === 'warded') { ward.hit(bossAt(1.5)); audio.play({ wave: 'sine', from: 880, to: 440, long: 0.3, noise: 0.3 }); }
      else if (e.type === 'refused') audio.play('tap');
      else if (e.type === 'phase') { shake = 1; hud.warn('The heart burns open', 2.5); audio.play({ wave: 'sawtooth', from: 90, to: 38, long: 1.6, noise: 0.8, low: 900, loud: 1.4 }); fx.shockwave({ at: [s.boss.x, 0.1, s.boss.z], radius: 10, colour: [2.4, 0.6, 0.1], seconds: 0.9, shell: true }); fx.explosion({ at: bossAt(3), size: 3, ground: 0, chunks: false }); }
      else if (e.type === 'victory') { audio.play('win'); shake = 1; }
      else if (e.type === 'defeat') audio.play('lose');
    }
  };

  let deathPuffs = 0;
  const draw = (dt) => {
    const s = fight.state, h = s.hero, b = s.boss;
    time += dt;
    // The knight
    knight.root.position.set(h.x, 0, h.z);
    knight.root.rotation.y += arenaTurn(knight.root.rotation.y, h.facing) * Math.min(1, dt * 18);
    let pose = {};
    if (h.action === 'down') pose = arenaPose(ARENA_KNIGHT.down, h.t);
    else if (h.action === 'dodge') {
      const k = h.t / h.long;
      pose = { legL: -1.5, legR: -1.3, shinL: 2.1, shinR: 2.0, spine_x: 0.9, head_x: 0.4, armL: -0.9, armR: -0.7, foreL: -1.4, foreR: -1.2, hips_y: -0.42 };
      knight.body.rotation.x = k * Math.PI * 2;
    } else if (ARENA_KNIGHT[h.action]) pose = arenaPose(ARENA_KNIGHT[h.action], h.t);
    if (h.action !== 'dodge' && Math.abs(knight.body.rotation.x) > 3) knight.body.rotation.x -= Math.PI * 2;
    if (h.action === 'free' && h.speed > 0.2) { stride += dt * h.speed * 1.75; arenaStride(pose, stride, Math.min(1, h.speed / 5), 0.82); }
    else if (h.action === 'free') { pose.spine_x = Math.sin(time * 1.8) * 0.02; pose.hips_y = Math.sin(time * 1.8) * 0.008; }
    // A dodge rolls the whole body round its own middle.
    knight.body.position.set(0, h.action === 'dodge' ? 0.62 - Math.cos(knight.body.rotation.x) * 0.62 : 0, h.action === 'dodge' ? -Math.sin(knight.body.rotation.x) * 0.62 : 0);
    const roll = knight.body.rotation.x;
    arenaPosed(knight, ARENA_KNIGHT.stand, pose, 1 - Math.exp(-dt * (h.action === 'free' ? 14 : 30)), 0.98);
    if (h.action === 'dodge') knight.body.rotation.x = roll;
    knight.flow.time.value = time; knight.flow.speed.value += (h.speed - knight.flow.speed.value) * Math.min(1, dt * 6);
    knight.root.updateMatrixWorld(true);
    warden?.move();
    const swinging = (h.action.startsWith('attack') && h.t > h.long * 0.2 && h.t < h.long * 0.72) || (h.action === 'heavy' && h.t > 0.4 && h.t < 0.66);
    if (swinging) { knight.tip.getWorldPosition(here); knight.middle.getWorldPosition(there); trail.push(here.lerp(there, 0.2)); }

    // The titan
    titan.root.position.set(b.x, 0, b.z);
    titan.root.rotation.y += arenaTurn(titan.root.rotation.y, b.facing) * Math.min(1, dt * 10);
    let big = {};
    const k = b.long ? b.t / b.long : 0;
    if (b.state === 'dead') big = arenaPose(ARENA_TITAN.down, b.t);
    else if (b.state === 'windup') big = arenaPose(ARENA_TITAN[b.attack] || ARENA_TITAN.slam, Math.min(1, k * 1.25));
    else if (b.state === 'strike' || b.state === 'rest') {
      const since = b.state === 'strike' ? b.t : b.t + (b.attack === 'charge' ? 0.55 : b.attack === 'nova' ? 1.1 : 0.35);
      const after = ARENA_TITAN[`${b.attack}Hit`];
      if (after) big = arenaPose(after, since);
      else if (b.attack === 'charge') { big = arenaPose(ARENA_TITAN.charge, b.state === 'strike' ? 1 : 1 - k); if (b.state === 'strike') { bossStride += dt * 16; arenaStride(big, bossStride, 1, 0.9); } }
      else big = arenaPose(ARENA_TITAN.meteors, 1 - Math.min(1, since / 1.2));
    } else if (b.state === 'wake') big = arenaPose(ARENA_TITAN.roar, b.t * 0.82);
    else if (b.state === 'roar') big = arenaPose(ARENA_TITAN.roar, b.t);
    else if (b.speed > 0.2) { bossStride += dt * b.speed * 1.5; arenaStride(big, bossStride, 1, 0.55); }
    else { big.spine_x = Math.sin(time * 1.2) * 0.04; big.head_y = Math.sin(time * 0.5) * 0.15; }
    arenaPosed(titan, ARENA_TITAN.stand, big, 1 - Math.exp(-dt * (b.state === 'strike' ? 30 : 9)), 2.05);
    // Heavy feet throw up dust.
    if (b.speed > 0.2 && b.state !== 'dead') { const left = Math.sin(bossStride) > 0; if (left !== walkedL) { walkedL = left; (left ? titan.shinL : titan.shinR).getWorldPosition(here); fx.burst('puff', { at: [here.x, 0.1, here.z], many: 9, colour: [0.12, 0.1, 0.09], speed: 2.4, aim: [0, 0.1, 0], life: 1, size: 0.55 }); shake = Math.max(shake, 0.12); audio.play('land', { loud: 0.9, pitch: 0.5 }); } }
    const rage = b.phase === 2 ? 1 : 0;
    titan.clock.value = time;
    titan.heat.value = b.state === 'dead' ? Math.max(0.04, 1 - b.t / 3.5) : 0.85 + rage * 0.8 + (b.state === 'windup' ? k * 1.4 : 0);
    titan.molten.emissiveIntensity = 3 * titan.heat.value + 0.4;
    titan.heart.scale.setScalar(1 + Math.sin(time * (rage ? 7 : 3.4)) * 0.07);
    titan.root.updateMatrixWorld(true);
    if (b.state !== 'dead' && Math.random() < dt * (rage ? 30 : 9)) { titan.heart.getWorldPosition(here); fx.burst('ember', { at: here, many: 2, colour: [4.5, 1.4, 0.2], speed: 1.4, jitter: 0.8, life: 2 }); }
    if (b.state === 'dead') {
      deathPuffs -= dt;
      if (b.t < 2.8 && deathPuffs <= 0) { deathPuffs = 0.22; titan.spine.getWorldPosition(here); fx.explosion({ at: [here.x + (Math.random() - 0.5) * 2, here.y + (Math.random() - 0.3), here.z + (Math.random() - 0.5) * 2], size: 1.6 + Math.random(), ground: 0, wave: false }); audio.play('blast', { loud: 0.45 }); }
    }

    // Warnings, ward, hall
    const zones = b.state === 'windup' ? b.zones : b.state === 'strike' && b.attack === 'nova' ? b.zones : s.falls.filter((f) => f.zone).map((f) => f.zone);
    warnings.show(zones, b.state === 'windup' ? Math.min(1, b.t / b.long) : 1, time);
    ward.set({ on: h.ward > 0, at: [h.x, 1.05, h.z] });
    hall.update(time, dt, rage);

    // Camera
    const bx = b.x - h.x, bz = b.z - h.z, gap = Math.hypot(bx, bz) || 1;
    if (locked && b.state !== 'dead') {
      const back = Math.atan2(-bx, -bz);
      // Swings faster when the titan has got round behind the camera.
      const behind = Math.abs(arenaTurn(yaw, back));
      yaw += arenaTurn(yaw, back) * Math.min(1, dt * (behind > 1.4 ? 6 : gap > 3 ? 2.6 : 1.2));
      const range = 7.6 + Math.min(2.5, gap * 0.18), close = arenaClamp((6 - gap) / 3, 0, 1);
      want.set(h.x + Math.sin(yaw) * range + Math.cos(yaw) * 1.3, 3.5 + close * 1.4 + pitch * 1.5, h.z + Math.cos(yaw) * range - Math.sin(yaw) * 1.3);
      aimWant.set(h.x + bx * 0.6, 2, h.z + bz * 0.6);
    } else {
      const range = b.state === 'dead' ? 11 : 7;
      if (b.state === 'dead') yaw += dt * 0.12;
      const cx = b.state === 'dead' ? (h.x + b.x) / 2 : h.x, cz = b.state === 'dead' ? (h.z + b.z) / 2 : h.z;
      want.set(cx + Math.sin(yaw) * range * Math.cos(pitch), 1.6 + range * Math.sin(pitch + 0.05), cz + Math.cos(yaw) * range * Math.cos(pitch));
      aimWant.set(cx, 1.7, cz);
    }
    const far = Math.hypot(want.x, want.z); if (far > 17.2) { want.x *= 17.2 / far; want.z *= 17.2 / far; want.y += (far - 17.2) * 0.35; }
    eye.lerp(want, 1 - Math.exp(-dt * 6)); aim.lerp(aimWant, 1 - Math.exp(-dt * 8));
    shake = Math.max(0, shake - dt * 2.2);
    // The camera is never inside the titan.
    const nearX = eye.x - b.x, nearZ = eye.z - b.z, near = Math.hypot(nearX, nearZ) || 1;
    if (near < 4.2 && eye.y < 7) { eye.x = b.x + (nearX / near) * 4.2; eye.z = b.z + (nearZ / near) * 4.2; }
    camera.position.copy(eye);
    camera.position.x += Math.sin(time * 61) * shake * shake * 0.28; camera.position.y += Math.sin(time * 73) * shake * shake * 0.22;
    camera.lookAt(aim);
    camera.updateMatrixWorld();
    // Lock mark over the titan's heart.
    titan.heart.getWorldPosition(here).project(camera);
    const seen = locked && b.state !== 'dead' && b.state !== 'wake' && here.z < 1;
    hud.lock.style.display = seen ? 'block' : 'none';
    if (seen) { hud.lock.style.left = `${(here.x * 0.5 + 0.5) * 100}%`; hud.lock.style.top = `${(0.5 - here.y * 0.5) * 100}%`; }
    hud.update(s, dt, time);
  };

  const step = (dt = 1 / 60) => {
    const read = input.read();
    for (const name of ['dodge', 'attack', 'heavy']) if (read.pressed(name)) buffered[name] = 0.22;
    for (let i = 0; i < 4; i += 1) if (read.pressed(`spell${i}`)) asked = i;
    if (read.pressed('lock')) locked = !locked;
    if (read.pressed('again')) restart();
    if (read.look.x || read.look.y) {
      if (Math.abs(read.look.x) > 3) locked = false;
      yaw -= read.look.x * 0.006; pitch = arenaClamp(pitch + read.look.y * 0.004, -0.05, 0.9);
    }
    // The stick points where the camera looks.
    const look = Math.atan2(aim.x - eye.x, aim.z - eye.z), fx_ = Math.sin(look), fz = Math.cos(look);
    const s = fight.state, h = s.hero;
    const order = { x: fx_ * read.y - fz * read.x, z: fz * read.y + fx_ * read.x, spell: asked, dodge: buffered.dodge > 0, attack: buffered.attack > 0, heavy: buffered.heavy > 0 };
    asked = null;
    let events = [];
    if (hitStop > 0) hitStop -= dt;
    else {
      const before = [h.action, h.t];
      events = fight.step(dt, order);
      // A press is kept a moment, so it lands as soon as the hero can act.
      if (h.t <= dt && (h.action !== before[0] || h.t < before[1])) { if (h.action === 'dodge') buffered.dodge = 0; if (h.action.startsWith('attack')) buffered.attack = 0; if (h.action === 'heavy') buffered.heavy = 0; }
    }
    for (const name of Object.keys(buffered)) buffered[name] = Math.max(0, buffered[name] - dt);
    react(events);
    if (!musicOn && audio.ready) { musicOn = true; audio.music({ beat: 92, loud: 0.3, lines: [{ drums: 'k . . k s . k . k . k k s . h h' }, { wave: 'sawtooth', loud: 0.3, notes: 'D2 - - - D2 - F2 - A#1 - - - C2 - E2 -' }, { wave: 'triangle', loud: 0.28, notes: 'D4 - F4 - A4 - - - A#4 - A4 - G4 - E4 -' }] }); }
    draw(dt);
    fx.update(dt);
    return events;
  };
  const render = (dt = 1 / 60) => frame.render(dt);

  const resize = () => { const [w, h] = sizeOf(); camera.aspect = w / Math.max(1, h); camera.fov = w < h ? 68 : 52; camera.updateProjectionMatrix(); frame.setSize(w, h); };
  resize(); win.addEventListener('resize', resize);
  let last = 0, slow = 0, frames = 0;
  if (autostart) renderer.setAnimationLoop((now) => {
    const real = last ? Math.min(0.1, (now - last) / 1000) : 1 / 60; last = now;
    // A slow device gets fewer pixels before it gets a slower game.
    frames += 1; slow += real;
    if (frames === 90) { if (slow / frames > 1 / 38 && renderer.getPixelRatio() > 0.7) { renderer.setPixelRatio(renderer.getPixelRatio() * 0.8); frame.composer?.setPixelRatio(renderer.getPixelRatio()); resize(); } frames = 0; slow = 0; }
    for (let left = Math.min(real, 1 / 15); left > 1e-4; left -= 1 / 30) step(Math.min(left, 1 / 30));
    render(real);
  });

  return {
    scene, camera, renderer, fx, knight, titan, hud, step, render, restart,
    get fight() { return fight; },
    dispose() {
      closed = true; renderer.setAnimationLoop(null); win.removeEventListener('resize', resize);
      input.dispose(); audio.dispose(); hud.dispose(); frame.dispose(); warnings.dispose(); hall.dispose(); fx.dispose(); sky.dispose();
      for (const rigged of [knight.root, titan.root]) { rigged.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); }); scene.remove(rigged); }
      scene.remove(hemi, moon, rim); moon.shadow.map?.dispose();
      if (own) { renderer.domElement.remove(); renderer.dispose(); }
    },
  };
}

export { arenaBattle };
export { ARENA, ARENA_ATTACKS, ARENA_SPELLS, arenaFight, arenaInside, arenaPose };
