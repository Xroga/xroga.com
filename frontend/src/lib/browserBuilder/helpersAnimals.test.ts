import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withHelpers } from './helpers';
import { XROGA_ANIMALS } from './helpersAnimals';

test('the animals library is plain script that defines the kit and keeps its licence', () => {
  const { body, names } = XROGA_ANIMALS;
  assert.deepEqual(names, ['animalKit']);
  assert.equal(typeof new Function(body + '\nreturn animalKit;')(), 'function');
  assert.match(body, /Majid Manzarpour[\s\S]*function animalLibrary/);
  // The fur must compile on three.js from 0.187 on, which no longer declares this function.
  assert.doesNotMatch(body, /shGetIrradianceAt/);
  // Sun lights are new in three.js: on 0.182 the name is unknown and no coat was drawn at all (seen live 2026-12-31).
  assert.doesNotMatch(body, /#if NUM_SUN_LIGHTS/);
  assert.match(body, /#if \$\{xrogaSuns\} > 0/);
  assert.doesNotMatch(body, /\bfetch\(|XMLHttpRequest|\beval\(/);
});

test('a ready animal keeps the shape and coat the library was tuned to', () => {
  // Thicker fur and wider muscle joins were tried as defaults and made real animals read as shaggy lumps.
  assert.doesNotMatch(XROGA_ANIMALS.body, /\bCOAT\b|params\.soft/);
});

// Seen live 2026-12-31: a game kept what each wolf was doing in wolf.state, which was read only, and never got past loading.
test('a game keeps its own state, speed and place on an animal', () => {
  const openToGame = new Function(XROGA_ANIMALS.body + '\nreturn openToGame;')() as <T>(animal: T) => T;
  class Animal { get state() { return 'walking'; } get speed() { return 2; } get position() { return 'here'; } }
  const wolf = openToGame(new Animal()) as unknown as Record<string, unknown>;
  assert.equal(wolf.state, 'walking');
  for (const name of ['state', 'speed', 'position']) {
    wolf[name] = 'mine';
    assert.equal(wolf[name], 'mine', name);
  }
});

// Seen live 2026-12-31: a game pinned three.js 0.170, whose shaders the coats cannot be compiled into.
test('a game that draws animals loads a three.js their coats compile on', () => {
  const page = '<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"}}</script><script type="module" src="script.js"></script>';
  const built = withHelpers({ 'index.html': page, 'script.js': "import { animalKit } from './xroga-animals.js';" });
  assert.equal(built['index.html'], page.replaceAll('0.170.0', '0.182.0'));
  const newer = page.replaceAll('0.170.0', '0.186.1');
  assert.equal(withHelpers({ 'index.html': newer, 'script.js': "import { animalKit } from './xroga-animals.js';" })['index.html'], newer);
  assert.equal(withHelpers({ 'index.html': page, 'script.js': 'const still = 1;' })['index.html'], page);
});

test('a kit Xroga wrote earlier is brought up to date, and a file of the same name that it did not write is left alone', () => {
  const uses = "import { animalKit } from './xroga-animals.js';";
  const fresh = withHelpers({ 'script.js': uses })['xroga-animals.js']!;
  const stale = `${fresh.split('\n')[0]}\nexport const animalKit = 1;\n`;
  assert.equal(withHelpers({ 'script.js': uses, 'xroga-animals.js': stale })['xroga-animals.js'], fresh);
  const mine = 'export function animalKit() {}\n';
  assert.equal(withHelpers({ 'script.js': uses, 'xroga-animals.js': mine })['xroga-animals.js'], mine);
});

/* Just enough of three.js's vector for the kit's own arithmetic. */
class V {
  constructor(public x = 0, public y = 0, public z = 0) {}
  set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; return this; }
  copy(v: V) { return this.set(v.x, v.y, v.z); }
  clone() { return new V(this.x, this.y, this.z); }
  sub(v: V) { return this.set(this.x - v.x, this.y - v.y, this.z - v.z); }
  divideScalar(s: number) { return this.set(this.x / s, this.y / s, this.z / s); }
  distanceTo(v: V) { return Math.hypot(this.x - v.x, this.y - v.y, this.z - v.z); }
}
function fakeAnimal() {
  const calls: string[] = [];
  const motion = {
    pos: new V(), heading: 0, input: { follow: null as null | { position: V; velocity: V; heading: number | null } },
    reset(position: V, heading: number) { this.pos.copy(position); this.heading = heading; calls.push('reset'); },
  };
  return {
    calls, motion,
    object: { position: new V(), rotation: { x: 0, y: 0, z: 0, set(x: number, y: number, z: number) { this.x = x; this.y = y; this.z = z; } }, scale: new V(1, 1, 1) },
    follow(position: V, velocity: V, { heading }: { heading: number | null }) { motion.input.follow = { position: position.clone(), velocity: velocity.clone(), heading }; calls.push('follow'); return this; },
    moveTo() { motion.input.follow = null; return this; },
    update(dt: number) { if (motion.input.follow) { motion.pos.copy(motion.input.follow.position); motion.heading = motion.input.follow.heading ?? motion.heading; } else motion.pos.z += dt; return this; },
    play(name: string) { return name === 'attack' ? Promise.resolve('done') : Promise.reject(new Error('unknown action')); },
  };
}
const kitPart = <T>(name: string) => new Function(XROGA_ANIMALS.body + `\nreturn ${name};`)() as T;

// Seen live 2026-12-31: a game moved horse.object.position while the horse also walked itself, and the two drifted apart.
test('an animal goes where the game puts its object, and tells where it is when the game does not', () => {
  const animal = kitPart<(a: ReturnType<typeof fakeAnimal>) => ReturnType<typeof fakeAnimal>>('driveable')(fakeAnimal());
  animal.object.position.set(0, 0, 70);          // placed before the first frame
  animal.update(0.1);
  assert.deepEqual(animal.calls, ['reset']);
  assert.ok(Math.abs(animal.object.position.z - 70.1) < 1e-9, 'it walks on from where it was placed and says where it is');
  animal.object.position.set(0, 0, 71);          // the game's own physics from here on
  animal.object.rotation.y = 1;
  animal.update(0.1);
  assert.equal(animal.motion.pos.z, 71);
  assert.equal(animal.motion.heading, 1);
  animal.update(0.1);                            // standing still is still the game's word
  assert.equal(animal.motion.pos.z, 71);
  animal.moveTo();
  animal.update(0.1);
  assert.ok(animal.motion.pos.z > 71, 'asked to walk somewhere, it walks again');
  animal.object.position.set(0, 0, 0);           // a restart: a jump, not a sprint
  animal.update(0.1);
  assert.equal(animal.calls.at(-1), 'reset');
  assert.equal(animal.motion.pos.distanceTo(new V()) < 0.2, true);
});

test('an action an animal does not have is refused, not thrown', async () => {
  const animal = kitPart<(a: ReturnType<typeof fakeAnimal>) => ReturnType<typeof fakeAnimal>>('driveable')(fakeAnimal());
  assert.equal(await animal.play('walk'), 'refused');
  assert.equal(await animal.play('attack'), 'done');
});

// Seen live 2026-12-31: a horse 140 pixels tall was drawn with every fur layer, ten million triangles a frame.
test('fur layers follow how large the animal is on screen, and a close-up keeps them all', () => {
  const furLayers = kitPart<(full: number, share: number, ease: number) => number>('furLayers');
  assert.equal(furLayers(40, 1.2, 1), 40);
  assert.equal(furLayers(40, 0.8, 1), 40);
  assert.ok(furLayers(40, 0.27, 1) >= 8 && furLayers(40, 0.27, 1) <= 12);
  assert.equal(furLayers(40, 0.02, 1), 4);
  assert.ok(furLayers(40, 0.8, 0.5) === 20, 'a machine that cannot keep up gets fewer');
  assert.equal(furLayers(0, 0.5, 1), 0);
});
