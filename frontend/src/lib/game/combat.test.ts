/* eslint-disable @typescript-eslint/no-explicit-any */
import assert from 'node:assert/strict';
import test from 'node:test';
import { arm, battle, soldier, waves } from './combat.js';
import { film } from './cinema.js';
import { openWorld } from './physics.js';

const ground = () => { const world = openWorld({}); world.add({ size: [60, 1, 60], at: [0, -0.5, 0], fixed: true }); return world; };
const person = (world: any, war: any, x: number, z: number, team: string) => { const walker = world.walker({ at: [x, 0.95, z], r: 0.35, h: 1.8, speed: 4 }); return { walker, me: war.join(walker.body, { team }) }; };
const run = (world: any, war: any, seconds: number, each: (dt: number) => void) => { for (let t = 0; t < seconds; t += 1 / 60) { each(1 / 60); war.step(1 / 60); world.step(1 / 60); } };

test('a weapon keeps its rate, empties, reloads from the spare and a head hit counts double', () => {
  const world = ground(), war = battle(world), gun = arm({ rate: 10, mag: 3, spare: 4, reload: 1, spread: 0, damage: 20 });
  const a = person(world, war, 0, 0, 'blue'), b = person(world, war, 0, -6, 'red');
  let shots = 0;
  for (let i = 0; i < 30; i += 1) { gun.ready(1 / 60); if (gun.pull(true)) shots += 1; }
  assert.equal(shots, 3); assert.equal(gun.ammo, 0); assert.ok(gun.loading > 0);
  for (let i = 0; i < 70; i += 1) gun.ready(1 / 60);
  assert.equal(gun.ammo, 3); assert.equal(gun.spare, 1);
  const y = b.me.body.pos[1];
  assert.equal(war.shoot(gun, [0, y, 0], [0, 0, -1], a.me)[0].part, 'body'); assert.equal(b.me.health, 80);
  assert.equal(war.shoot(gun, [0, y + 0.75, 0], [0, 0, -1], a.me)[0].part, 'head'); assert.equal(b.me.health, 40);
  let downed = 0; war.on('down', () => { downed += 1; });
  war.shoot(gun, [0, y + 0.75, 0], [0, 0, -1], a.me); assert.ok(b.me.down); assert.equal(downed, 1);
});

test('a wall stops shots and blasts, a rocket flies before it bursts, and a team is not hurt by its own', () => {
  const world = ground(), war = battle(world);
  const a = person(world, war, 0, 0, 'blue'), b = person(world, war, 0, -12, 'red'), friend = person(world, war, 3, 0, 'blue');
  world.add({ size: [3, 3, 0.4], at: [0, 1.5, -10], fixed: true });
  war.shoot(arm({ spread: 0 }), [0, 1, 0], [0, 0, -1], a.me); assert.equal(b.me.health, 100);
  war.boom([0, 1, -9], 6, 80, a.me); assert.equal(b.me.health, 100);
  war.shoot(arm({ spread: 0 }), [0, 1, 0], [1, 0, 0], a.me); assert.equal(friend.me.health, 100);
  const c = person(world, war, -12, 0, 'red');
  war.shoot(arm({ speed: 20, blast: 3, damage: 90, spread: 0 }), [0, 1, 0], [-1, 0, 0], a.me);
  assert.equal(c.me.health, 100); run(world, war, 1, () => {}); assert.ok(c.me.health < 60, String(c.me.health)); assert.equal(war.flying().length, 0);
});

test('an opponent notices, shoots, hides behind a wall when hurt and searches when the player is gone', () => {
  const world = ground(), war = battle(world, { seed: 4 });
  const player = person(world, war, 0, 8, 'blue'), foe = person(world, war, 0, -4, 'red');
  world.add({ size: [3, 3, 0.5], at: [6, 1.5, -2], fixed: true });
  const brain = soldier(war, foe.me, foe.walker, { skill: 0.9, cover: [[6, -4]], grid: { wide: 30, high: 30, size: 1, x0: -15, z0: -15, open: (c: number, r: number) => !(c >= 19 && c <= 22 && r === 13) } });
  brain.ahead = [0, 0, 1];
  const seen = new Set<string>();
  run(world, war, 3, (dt) => { seen.add(brain.think(dt, player.me)); });
  assert.ok(seen.has('notice') && seen.has('attack'), [...seen].join()); assert.ok(player.me.health < 100);
  foe.me.health = 30;
  let closest = Infinity;
  run(world, war, 3, (dt) => { seen.add(brain.think(dt, player.me)); closest = Math.min(closest, Math.hypot(foe.me.body.pos[0] - 6, foe.me.body.pos[2] + 4)); });
  assert.ok(seen.has('cover'), [...seen].join()); assert.ok(closest < 0.8, String(closest));
  player.me.down = true;
  run(world, war, 14, (dt) => { seen.add(brain.think(dt, player.me)); });
  assert.ok(seen.has('search')); assert.equal(brain.state, 'patrol');
});

test('waves come only when the last one is gone, and end', () => {
  let alive = 0; const made: number[] = [];
  const all = waves({ rest: 1, last: 2, alive: () => alive, spawn: (n: number) => { made.push(n); alive += 1; } });
  for (let i = 0; i < 200; i += 1) all.step(0.05);
  assert.equal(made.length, 3); alive = 0;
  for (let i = 0; i < 200; i += 1) all.step(0.05);
  assert.equal(made.length, 7); alive = 0; all.step(0.05); assert.ok(all.done);
});

test('a film gives the same picture at the same second, with its words, fades and subtitle file', () => {
  const at: number[] = [], cam = { position: { set: (...p: number[]) => { at.splice(0, 3, ...p); } }, lookAt() {}, fov: 0, updateProjectionMatrix() {} };
  const acted: number[] = [];
  const movie = film(cam, [{ for: 2, from: [0, 1, 10], to: [0, 1, 6], ease: 'even', title: 'Night', fade: 0.5 }, { for: 3, around: [0, 0, 0], radius: 5, angle: [0, 90], who: 'Mira', words: 'We move at dawn.', lens: 50, act: (t: number) => acted.push(t) }]);
  assert.equal(movie.long, 5);
  assert.equal(movie.seek(1).title, 'Night'); assert.deepEqual(at, [0, 1, 8]);
  assert.equal(movie.seek(0).dark, 1);
  const shown = movie.seek(5); assert.equal(shown.words, 'Mira: We move at dawn.'); assert.ok(Math.abs(at[0]! - 5) < 1e-9); assert.ok(Math.abs(cam.fov - 26.99) < 0.1); assert.equal(acted.at(-1), 3);
  movie.seek(1); assert.deepEqual(at, [0, 1, 8]);
  assert.match(movie.subtitles(), /00:00:02,000 --> 00:00:05,000\nMira: We move at dawn\./);
});
