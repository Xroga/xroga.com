import assert from 'node:assert/strict';
import { test } from 'node:test';
import { XROGA_WEATHER } from './helpersWeather';

const { body, names } = XROGA_WEATHER;

test('the weather library is plain script that defines the kit and keeps its licence', () => {
  assert.deepEqual(names, ['weatherKit']);
  assert.equal(typeof new Function(body + '\nreturn weatherKit;')(), 'function');
  assert.match(body, /MIT License[\s\S]*function weatherLibrary/);
});

test('it carries its workers and audio inside itself, so a built game loads no file for them', () => {
  assert.doesNotMatch(body, /import\.meta|atmosphere-worker\.js|sound-dsp\.js/);
  assert.doesNotMatch(body, /\bfetch\(|XMLHttpRequest|\beval\(/);
  assert.match(body, /XROGA_SKY_WORKERS\("bake"\)|XROGA_SKY_WORKERS\('bake'\)/);
});
