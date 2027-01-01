import assert from 'node:assert/strict';
import { test } from 'node:test';
import { XROGA_WILDLIFE } from './helpersWildlife';

const { body, names } = XROGA_WILDLIFE;

test('the wildlife library is plain script that defines the kit and keeps its licences', () => {
  assert.deepEqual(names, ['wildlifeKit']);
  assert.equal(typeof new Function(body + '\nreturn wildlifeKit;')(), 'function');
  assert.match(body, /MIT License[\s\S]*function wildlifeLibrary/);
  assert.match(body, /xr843/);
});

test('its model packs come from the one commit the code was built from', () => {
  const commit = /Wildlife: animaJS, ([0-9a-f]{40})/.exec(body)?.[1];
  assert.ok(commit);
  assert.ok(body.includes(`https://raw.githubusercontent.com/maxliebscher/animaJS/${commit}/assets`));
});

test('the twelve sculpted animals, the most lifelike, are what a game gets for those kinds', () => {
  assert.match(body, /extras\/sculpts/);
  assert.match(body, /choices\.sculpt !== false/);
});

test('each kind of body gets its own surface, and only the near side of a skin casts its shadow', () => {
  for (const surface of ['hair', 'fleece', 'skin', 'hide', 'feather', 'scales', 'fish', 'wet', 'shell', 'rings']) assert.match(body, new RegExp(surface + ':\\s?\\['));
  assert.match(body, /xroga-surface/);
  assert.match(body, /shadowSide = THREE\.BackSide/);
  // Nothing is grown on top of an animal: no layers of fur over creatures that have none.
  assert.doesNotMatch(body, /xrogaPelt/);
});
