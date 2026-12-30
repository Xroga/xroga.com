import assert from 'node:assert/strict';
import { test } from 'node:test';
import { XROGA_ANIMALS } from './helpersAnimals';

test('the animals library is plain script that defines the kit and keeps its licence', () => {
  const { body, names } = XROGA_ANIMALS;
  assert.deepEqual(names, ['animalKit']);
  assert.equal(typeof new Function(body + '\nreturn animalKit;')(), 'function');
  assert.match(body, /Majid Manzarpour[\s\S]*function animalLibrary/);
  // The fur must compile on three.js from 0.187 on, which no longer declares this function.
  assert.doesNotMatch(body, /shGetIrradianceAt/);
  assert.doesNotMatch(body, /\bfetch\(|XMLHttpRequest|\beval\(/);
});

test('a ready animal keeps the shape and coat the library was tuned to', () => {
  // Thicker fur and wider muscle joins were tried as defaults and made real animals read as shaggy lumps.
  assert.doesNotMatch(XROGA_ANIMALS.body, /\bCOAT\b|params\.soft/);
});
