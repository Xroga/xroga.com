import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { GARAGE_CARS, garageBase } from './garage.js';

const at = new URL('../../../public/game-assets/cars/', import.meta.url);

test('every car offered to a game is served, in full and light form, and is public domain', () => {
  const listed = JSON.parse(readFileSync(new URL('cars.json', at), 'utf8'));
  assert.equal(listed.licence, 'CC0-1.0');
  for (const id of Object.keys(GARAGE_CARS)) {
    for (const suffix of ['', '-far']) assert.ok(existsSync(new URL(`${id}${suffix}.glb`, at)), `${id}${suffix}`);
    assert.ok(listed.cars.some((car: { id: string }) => car.id === id), id);
  }
});

test('the files come from the page that shows the game, else from Xroga', () => {
  assert.equal(garageBase(null), 'https://xroga.com/game-assets/cars/');
  assert.equal(garageBase({ ancestorOrigins: ['http://localhost:3000'] }), 'http://localhost:3000/game-assets/cars/');
  assert.equal(garageBase({ origin: 'https://someone-else.example', hostname: 'someone-else.example' }), 'https://xroga.com/game-assets/cars/');
});
