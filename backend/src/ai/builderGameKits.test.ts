import assert from 'node:assert/strict';
import test from 'node:test';
import { builderStepMessages, builderStepSchema } from './browserBuilderStep.js';
import { GAME_KITS_SKILL } from './builderGameKits.js';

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

test('the text holds no unfinished placeholder', () => {
  assert.doesNotMatch(GAME_KITS_SKILL.body, /TODO|undefined|\[object/);
});
