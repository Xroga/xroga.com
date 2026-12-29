import assert from 'node:assert/strict';
import test from 'node:test';
import { behaviour, senses } from './brain.js';
import { rocketboxFiles } from './humans.js';
import { mouthCurve, timeline } from './speech.js';

test('a mind goes on with what it was doing until something urgent cuts in', () => {
  const me = { sees: false, shots: 0 };
  const mind = behaviour(['priority', ['sequence', 'sees', 'shoot'], ['sequence', ['wait', 1], 'walk']], { sees: () => me.sees, shoot: () => { me.shots += 1; return true; }, walk: () => undefined });
  for (let i = 0; i < 3; i += 1) assert.equal(mind.tick(me, 0.5), 'running');
  me.sees = true;
  assert.equal(mind.tick(me, 0.5), 'success');
  me.sees = false;
  assert.equal(mind.tick(me, 0.5), 'running');
  assert.deepEqual(mind.path, ['sees']);
  assert.equal(me.shots, 1);
  assert.throws(() => behaviour('fly', {}));
});

test('a wall hides what is behind it and nothing behind the back is seen', () => {
  const me = { x: 0, z: 0, yaw: 0 };
  assert.equal(senses(me, { x: 0, z: -8 }).seen, true);
  assert.equal(senses(me, { x: 0, z: 8 }).seen, false);
  assert.equal(senses(me, { x: 0, z: -8 }, [{ x: 0, y: 1.5, z: -4, w: 4, h: 3, d: 1 }]).seen, false);
});

test('only people who are in the library are asked for, and a mouth opens with the sound', () => {
  assert.match(rocketboxFiles('Military_Female_02').model, /Professions\/Military_Female_02\/Export\/Military_Female_02\.fbx$/);
  assert.match(rocketboxFiles('Female_Adult_03').motion('walk'), /_xy\/f_walk_neutral\.max\.fbx$/);
  assert.throws(() => rocketboxFiles('Male_Adult_99'));
  const curve = mouthCurve(Float32Array.from({ length: 600 }, (_, i) => (i < 300 ? 0 : Math.sin(i))), 300);
  assert.equal(curve[0], 0);
  assert.ok(curve[curve.length - 2] > 0.4);
  const film = JSON.parse(timeline({ shots: [{ for: 2, words: 'Go', who: 'Mira' }, { for: 1 }] }));
  assert.equal(film.tracks.children[0].children.length, 2);
  assert.equal(film.tracks.children[0].children[0].source_range.duration.value, 60);
});
