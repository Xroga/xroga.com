import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { withHelpers } from '../browserBuilder/helpers';
import { XROGA_GAME } from '../browserBuilder/helpersGame';

test('an app gets the city, its car, the characters and the creatures with the game parts', () => {
  for (const name of ['cityWorld', 'makeCar', 'animeCharacter', 'creature', 'realCar', 'havenModel', 'scannedSurface', 'frontages', 'realCrowd', 'carSimulation', 'inspectModel', 'keepQuality', 'sceneReflections', 'photographModel', 'compareModels', 'growTrees', 'treeShape', 'shopPictures', 'makeVehicle', 'CARS', 'figureCrowd', 'roadWorld', 'crashDamage', 'craft', 'wetGround', 'soundscape', 'landShape', 'shoreScenery', 'contactShadow', 'tyreMarks', 'replay', 'warmUp', 'keepContext', 'roadLoop', 'outdoorLight', 'sunHaze', 'MOODS', 'growWilds', 'besidePath']) assert.ok(XROGA_GAME.names.includes(name), name);
  assert.match(XROGA_GAME.body, /function cityWorld\(THREE/);
});

test('the bundled game parts parse as one module (no name declared twice)', () => {
  const lib = Object.entries(withHelpers({ 'main.js': "import { cityWorld } from './xroga-game.js'" })).find(([name]) => name.includes('xroga-game'))![1];
  const file = join(mkdtempSync(join(tmpdir(), 'xroga-game-')), 'lib.mjs');
  try {
    writeFileSync(file, lib);
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } finally { rmSync(dirname(file), { recursive: true, force: true }); }
});

test('no game file renames what it imports: the bundle drops imports, so a new name would not exist', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  const here = new URL('./', import.meta.url);
  for (const name of readdirSync(here).filter((one) => one.endsWith('.js'))) assert.doesNotMatch(readFileSync(new URL(name, here), 'utf8'), /^import\s*\{[^}]*\sas\s[^}]*\}\s*from\s*'\.\//m, name);
});
