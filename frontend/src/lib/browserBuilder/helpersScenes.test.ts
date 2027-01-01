import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { XROGA_SCENES } from './helpersScenes';

test('builds are given the scene library as it is now, not an older copy', () => {
  // Seen live: three fixes to the car never reached a build, because the written copy was not made again.
  const source = readFileSync(new URL('../site/scenes.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  for (const mark of ['CarConcept', 'SURFACES', 'mirrored', 'view[2] = -view[2]', 'roll(speed = 0)']) {
    assert.ok(source.includes(mark) && XROGA_SCENES.body.includes(mark), `${mark}: run scripts/xroga/write-shape-helper.mjs`);
  }
});
