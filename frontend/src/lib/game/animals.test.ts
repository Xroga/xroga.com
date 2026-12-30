import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
// @ts-expect-error: plain JavaScript library
import { ANIMAL_CREDIT, ANIMAL_KINDS, animalMove } from './animals.js';

const folder = join(__dirname, '../../../public/game-assets/animals');
const listed = JSON.parse(readFileSync(join(folder, 'animals.json'), 'utf8'));

test('every animal has its file, its page and its author under CC BY', () => {
  assert.deepEqual(Object.keys(ANIMAL_KINDS).sort(), Object.keys(listed.models).sort());
  for (const [name, model] of Object.entries<{ author: string; licence: string; page: string }>(listed.models)) {
    assert.ok(statSync(join(folder, name + '.glb')).size < 7_000_000, name + ' is small enough for a weak laptop');
    assert.match(model.author, /^Animal Animator/, name);
    assert.match(model.licence, /^CC-BY-4\.0/, name);
    assert.match(model.page, /^https:\/\/sketchfab\.com\/3d-models\//, name);
  }
  assert.match(ANIMAL_CREDIT, /Animal Animator.*CC BY 4\.0/);
});

test('plain words find a movement for every animal', () => {
  for (const [name, model] of Object.entries<{ author: string; licence: string; page: string }>(listed.models)) {
    for (const word of ['idle', 'walk', 'run']) assert.ok(animalMove(model.movements, word), `${name} has nothing for ${word}: ${model.movements}`);
  }
  assert.equal(animalMove(listed.models.shark.movements, 'swim'), 'WS_Swim_Cruise_Loop');
  assert.equal(animalMove(listed.models.lion.movements, 'run'), 'Run_Gallop');
  assert.equal(animalMove(listed.models.chimpanzee.movements, 'walk'), '02_KnuckleWalk');
  assert.equal(animalMove(listed.models.lion.movements, 'no such thing'), null);
});
