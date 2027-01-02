import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { builderStepMessages, builderStepSchema } from './browserBuilderStep.js';
import { GAME_KITS, GAME_KITS_SKILL, gameKitsBody, planKitsBody } from './builderGameKits.js';

const written = (request: string, skill: string) => builderStepMessages(builderStepSchema.parse({ step: 'write', attempt: '11111111-1111-4111-8111-111111111111', request, skills: [skill], plan: ['Write the code'] })).map((message) => String(message.content)).join('\n');
const told = (request: string) => written(request, 'games-and-animation');

test('a game being written is told of the finished kits, once', () => {
  const asked = told('make me a motorbike racing game');
  assert.equal(asked.split('## game-kits').length, 2);
  for (const call of ['bikeRide', 'canyonRace', 'oceanWorld', 'arenaBattle', 'jungleWorld', 'firstPerson', 'carFleet']) assert.ok(asked.includes(call), call);
});

test('other work does not carry them', () => {
  const asked = written('a booking form for a dentist', 'forms-and-input');
  assert.ok(!asked.includes('## game-kits'));
});

test('the planner is told of the close parts by name, briefly', () => {
  const told = planKitsBody('a first-person jungle dinosaur shooter');
  assert.match(told, /- realAnimal, animalMove: /);
  assert.match(told, /- jungleWorld, firstPerson: FIRST PERSON SHOOTER IN A JUNGLE/);
  assert.ok(told.length < 4_000, String(told.length));
  assert.equal(planKitsBody('a sudoku'), '');
});

test('the text holds no unfinished placeholder', () => {
  assert.doesNotMatch(GAME_KITS_SKILL.body, /TODO|undefined|\[object/);
});

test('the kits a request calls for are listed first, and none are lost', () => {
  const body = gameKitsBody('a realistic supercar race on a mountain road at night');
  assert.ok(body.indexOf('nightDrive(THREE') < body.indexOf('ALSO AVAILABLE'));
  assert.ok(body.lastIndexOf('colonyWar') > body.indexOf('ALSO AVAILABLE'));
  for (const kit of GAME_KITS) assert.ok(body.includes(kit.line), kit.id);
});

test('every registered capability names functions the helper really has', () => {
  const helper = ['helpersGame.ts', 'helpersPlants.ts', 'helpersAnimals.ts', 'helpersWildlife.ts', 'helpersWeather.ts', 'helpersGeology.ts'].map((file) => readFileSync(new URL(`../../../frontend/src/lib/browserBuilder/${file}`, import.meta.url), 'utf8')).join('\n');
  assert.equal(new Set(GAME_KITS.map((kit) => kit.id)).size, GAME_KITS.length);
  for (const kit of GAME_KITS) for (const name of kit.exports) assert.match(helper, new RegExp(`function ${name}\\b`), `${kit.id}: ${name}`);
});

test('a change to a game that names no game still gets the kits, and is told to keep the game', () => {
  const step = builderStepSchema.parse({ step: 'write', attempt: '11111111-1111-4111-8111-111111111111', request: 'make it faster', plan: ['Faster'],
    files: { 'script.js': "import { endlessRunner } from './xroga-game.js';" } });
  const said = builderStepMessages(step).map((m) => String(m.content)).join('\n');
  assert.ok(said.includes('## game-kits') && said.includes('THIS GAME ALREADY EXISTS'));
  const plain = builderStepSchema.parse({ step: 'write', attempt: '11111111-1111-4111-8111-111111111111', request: 'make it faster', plan: ['Faster'], files: { 'script.js': 'const a = 1;' } });
  assert.ok(!builderStepMessages(plain).map((m) => String(m.content)).join('\n').includes('## game-kits'));
});

test('a website is told of the finished parts its subject calls for, and no others', async () => {
  const { siteKitsBody } = await import('./builderGameKits.js');
  const zoo = siteKitsBody('build a beautiful website for our zoo and wildlife sanctuary');
  assert.match(zoo, /xroga-wildlife/);
  assert.match(zoo, /xroga-animals/);
  assert.match(siteKitsBody('a landing page for a mountain climbing school'), /xroga-geology/);
  assert.match(siteKitsBody('a florist website with our flowers'), /xroga-plants/);
  assert.equal(siteKitsBody('a website for our accounting firm and its house tools'), '');
});
