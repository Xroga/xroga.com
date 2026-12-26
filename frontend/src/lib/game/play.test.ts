/* eslint-disable @typescript-eslint/no-explicit-any */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { bits, camera, dice, dungeon, figure, gameLoop, land, levelOf, mind, route, saves, sees, sounds, together } from './play.js';
import { openWorld } from './physics.js';
import { withHelpers } from '../browserBuilder/helpers';

/** three.js is not installed here: just enough of it to see what the parts do to it. The real one is used in the browser trial. */
class Place { x = 0; y = 0; z = 0; set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } }
class Thing { position = new Place(); rotation = new Place(); scale = new Place(); children: Thing[] = []; aim = [0, 0, 0]; add(...c: Thing[]) { this.children.push(...c); } remove() { /* gone */ } lookAt(x: number, y: number, z: number) { this.aim = [x, y, z]; } traverse(f: (t: Thing) => void) { f(this); this.children.forEach((c) => c.traverse(f)); } }
class Made { attributes: Record<string, unknown> = {}; setAttribute(n: string, a: unknown) { this.attributes[n] = a; } dispose() { /* gone */ } }
const THREE = { Group: Thing, Mesh: Thing, Points: Thing, Scene: Thing, MeshStandardMaterial: Made, PointsMaterial: Made, CapsuleGeometry: Made, SphereGeometry: Made, BoxGeometry: Made, BufferGeometry: Made, BufferAttribute: class { needsUpdate = false; constructor(public array: Float32Array) { /* kept */ } }, Color: class { r = 1; g = 1; b = 1; }, AdditiveBlending: 2 } as any;

test('a game made by Builder carries the same parts as the ones tested here', async () => {
  const { gameText } = await import(new URL('../../../../scripts/xroga/write-shape-helper.mjs', import.meta.url).href);
  assert.equal(readFileSync(new URL('../browserBuilder/helpersGame.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n'), gameText()); const built = withHelpers({ 'index.html': '<script type="module" src="main.js"></script>', 'main.js': "import { openWorld, together } from './xroga-game.js';" }); assert.ok(built['xroga-game.js']?.includes('openWorld'));
});
test('the clock gives equal steps, gets lighter on a slow device, heavier again on a quick one, and never runs away', () => {
  const run = (each: number, frames: number, loop: any, from = 0) => { for (let i = 1; i <= frames; i += 1) loop.frame(from + i * each); return from + frames * each; }; let steps = 0; const told: number[] = []; const loop = gameLoop({ step: (s: number) => { steps += 1; assert.equal(s, 1 / 60); }, onDetail: (d: number) => told.push(d), clock: { document: undefined } });
  let at = run(1000 / 60, 60, loop); assert.ok(Math.abs(steps - 60) <= 1, String(steps)); at = run(50, 100, loop, at); assert.deepEqual(told, [0.75, 0.5]); run(8, 45 * 13, loop, at); assert.ok(told.at(-1)! > told.at(-2)!, String(told)); steps = 0; loop.frame(1e9); assert.ok(steps <= 6);
});
test('the same seed gives the same luck, spread evenly', () => {
  const a = dice('ab'), b = dice('ab'); assert.deepEqual([a.next(), a.whole(1, 6), a.pick([1, 2, 3])], [b.next(), b.whole(1, 6), b.pick([1, 2, 3])]); const d = dice(5), seen = [0, 0, 0, 0, 0, 0]; for (let i = 0; i < 6000; i += 1) seen[d.whole(0, 5)]! += 1; assert.ok(seen.every((n) => n > 850 && n < 1150), String(seen)); assert.deepEqual(d.mix([1, 2, 3, 4]).sort(), [1, 2, 3, 4]);
});
test('a level in text becomes few boxes that cover exactly its solid squares', () => {
  const level = levelOf(`
#......#
#.P..==#
########
########`, { solid: '#=' }); assert.equal(level.high, 4); assert.deepEqual([level.find('P').x, level.find('P').y], [2.5, 2.5]); assert.ok(level.blocks.length <= 5, String(level.blocks.length));
  for (let x = 0; x < level.wide; x += 1) for (let y = 0; y < level.high; y += 1) assert.equal(level.blocks.filter((b: any) => Math.abs(b.x - x - 0.5) < b.w / 2 && Math.abs(b.y - y - 0.5) < b.h / 2).length, level.solid(x, y) ? 1 : 0);
});
test('every dungeon can be walked from start to end, and a way through it is the shortest', () => {
  for (let seed = 1; seed <= 40; seed += 1) { const d = dungeon({ seed }), l = levelOf(d.text), at = (p: any) => [p.col, p.row]; const way = route({ wide: l.wide, high: l.high, open: (x: number, y: number) => !l.solid(x, y) && l.at(x, y) !== ' ' }, at(l.find('S')), at(l.find('E'))); assert.ok(way.length > 1, `seed ${seed}`); for (const [x, y] of way) assert.ok(!l.solid(x, y)); }
  assert.equal(dungeon({ seed: 3 }).text, dungeon({ seed: 3 }).text); const open = { wide: 5, high: 5, open: (x: number, y: number) => !(x === 2 && y < 4), corners: false }; assert.equal(route(open, [0, 0], [4, 0]).length, 13); assert.deepEqual(route({ wide: 3, high: 1, open: (x: number) => x !== 1 }, [0, 0], [2, 0]), []);
});
test('hills are the same from the same seed, level where asked, and people can walk on them', () => {
  const l = land({ seed: 4, flat: 20, size: 100 }), same = land({ seed: 4, flat: 20, size: 100 }); assert.equal(l.height(30, 12), same.height(30, 12)); assert.equal(l.height(5, 5), 0); const heights = Array.from({ length: 200 }, (_, i) => l.height(Math.sin(i) * 48, Math.cos(i * 1.7) * 48)); assert.ok(Math.max(...heights) - Math.min(...heights) > 2);
  const world = openWorld(); world.add({ shape: 'mesh', ...l.mesh(40) }); const seen = world.ray([10, 50, 10], [0, -1, 0]); assert.ok(Math.abs(seen.at[1]) < 0.4);
});
test('an enemy goes from one state to the next and sees only what is not hidden', () => {
  const said: string[] = [], m = mind({ rest: { run: (me: any) => (me.seen ? 'chase' : undefined), end: () => said.push('end') }, chase: { start: () => said.push('chase') } }, 'rest', { seen: false }); m.think(1); assert.equal(m.state, 'rest'); const me = { seen: true }, n = mind({ rest: { run: (x: any) => x.seen && 'chase' }, chase: {} }, 'rest', me); assert.equal(n.think(0.1), 'chase'); void said;
  const world = openWorld(), a = world.add({ shape: 'ball', at: [0, 0, 0] }), b = world.add({ shape: 'ball', at: [0, 0, -8] }); assert.ok(sees(world, a, b, { ahead: [0, 0, -1] })); assert.ok(!sees(world, a, b, { ahead: [0, 0, 1] })); assert.ok(!sees(world, a, b, { far: 5 })); world.add({ size: [4, 4, 0.2], at: [0, 0, -4], fixed: true }); assert.ok(!sees(world, a, b));
});
const box = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), key: (i: number) => [...m.keys()][i], get length() { return m.size; } }; };
test('a save comes back, an old one is brought up to date, and a damaged one falls back to the one before', () => {
  const store = box(), s = saves('g', { store }); assert.ok(s.save({ level: 1 })); s.save({ level: 2, name: 'श्री' }); assert.deepEqual(s.load(), { level: 2, name: 'श्री' }); store.m.set('g:save:main', store.m.get('g:save:main')!.replace('"level":2', '"level":9')); assert.deepEqual(s.load(), { level: 1 });
  s.save({ level: 5 }, 'two'); assert.deepEqual(s.list().map((o: any) => o.slot), ['two']); const next = saves('g', { store, version: 2, upgrade: (old: any) => ({ ...old, coins: 0 }) }); assert.deepEqual(next.load('two'), { level: 5, coins: 0 }); const other = saves('h', { store: box(), version: 2 }); assert.ok(!other.take('junk')); next.save({ level: 6 }); assert.ok(other.take(next.text())); assert.deepEqual(other.load(), { level: 6 }); assert.equal(s.load(), undefined, 'a newer save is not opened by an older game');
});
test('a person walks, jumps and waves without a file, and never bends into nonsense', () => {
  const p = figure(THREE, {}); for (let i = 0; i < 300; i += 1) { if (i === 200) p.act('wave'); p.move({ speed: i < 100 ? 5 : 0, grounded: i < 120 || i > 160, up: i < 140 ? 3 : -3, turn: 1 }, 1 / 60); } assert.ok(Math.abs(p.root.rotation.y - 1) < 0.01); p.root.traverse((o: any) => assert.ok(Number.isFinite(o.rotation.x + o.position.y) && Math.abs(o.rotation.x) < 2.5));
});
test('the camera stays outside walls and the move turns with it; sparks end', () => {
  const world = openWorld(); world.add({ size: [10, 10, 0.2], at: [0, 0, 3], fixed: true }); const cam = new Thing(), view = camera(THREE, cam, { world, far: 6, tilt: 0 }); for (let i = 0; i < 60; i += 1) view.follow([0, 0, 0]); assert.ok(cam.position.z > 2 && cam.position.z < 2.9, String(cam.position.z)); assert.ok(view.way({ x: 0, y: 1 })[1] < -0.99); view.turn = Math.PI / 2; const [x, z] = view.way({ x: 0, y: 1 }); assert.ok(x < -0.99 && Math.abs(z) < 0.01, `${x} ${z}`); view.follow([0, 0, 0]); assert.ok(cam.position.x - cam.aim[0]! > 1);
  const scene = new THREE.Scene(), b = bits(THREE, scene, { most: 50 }); b.burst({ many: 30 }); b.move(0.1); assert.equal(b.alive, 30); for (let i = 0; i < 20; i += 1) b.move(0.1); assert.equal(b.alive, 0);
});
test('sound without a sound device does nothing and never throws; notes have the right pitch', () => {
  const s = sounds({ make: () => { throw new Error('none'); } }); s.play('coin'); s.hum({}).stop(); assert.ok(!s.ready); assert.equal(Math.round(s.pitchOf('A4')), 440); assert.equal(Math.round(s.pitchOf('C4')), 262); s.dispose();
});
test('players see each other move smoothly, one of them leads, false messages are dropped and who goes is told', () => {
  let clock = 0; const all: any[] = [], wire = () => { const me: any = { send: (m: any) => all.forEach((o) => o !== me && o.run?.(JSON.parse(JSON.stringify(m)))), hear: (f: any) => { me.run = f; } }; all.push(me); return me; }, make = (id: string) => together(wire(), { id, name: id.toUpperCase(), now: () => clock, every: () => 0, never: () => undefined }), a = make('a'), b = make('b'), left: string[] = [], heard: any[] = [];
  b.on('leave', (who: string) => left.push(who)); b.on('hit', (d: any, who: string) => heard.push([d, who])); for (let i = 0; i <= 30; i += 1) { clock = i / 15; a.show({ x: i / 15, hat: 'red' }); a.beat(); b.beat(); } const [seen] = b.others(); assert.ok(Math.abs(seen.x - (2 - 0.12)) < 0.02, String(seen.x)); assert.equal(seen.hat, 'red'); assert.equal(seen.name, 'A'); assert.ok(a.host && !b.host); a.share({ score: 3 }); assert.deepEqual(b.shared, { score: 3 }); b.share({ score: 99 }); assert.deepEqual(a.shared, { score: 3 }); a.tell('hit', 5); assert.deepEqual(heard, [[5, 'a']]);
  all[1].run({ id: 'b', t: 'p' }); all[1].run(null); all[1].run({ id: 'z'.repeat(99), t: 'p', v: {} }); all[1].run({ id: 'a', t: 'p', v: [1] }); assert.equal(b.count, 2); const c = make('c'); assert.deepEqual(c.shared ?? (a.beat(), c.beat(), c.shared), { score: 3 }); a.close(); assert.deepEqual(left, ['a']); assert.ok(b.host); clock += 10; b.beat(); assert.equal(b.count, 1);
});
