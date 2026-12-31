import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { HELPERS } from './helpers';

// Held: the live website does not ship it yet, and telling the model would break the games that import it.
// Take it out of this list, and put its sentence back in builderSkills.ts, with the website release that carries it.
const HELD = new Set(['scannedDressing']);

/** A function the model is never told about is never used: every helper is named to it, by file and by function. */
test('the model is told of every built-in file and function', () => {
  const told = ['builderSkills.ts', 'builderGameKits.ts', 'completeApps.ts', 'browserBuilderStep.ts'].map((name) => readFileSync(new URL(`../../../../backend/src/ai/${name}`, import.meta.url), 'utf8')).join('\n');
  const unknown = Object.entries(HELPERS).flatMap(([file, helper]) => [
    ...(told.includes(`${file}.js`) ? [] : [`${file}.js`]),
    ...helper.names.filter((name) => !HELD.has(name) && !new RegExp(`(?<![\\w$])${name}(?![\\w$])`).test(told)).map((name) => `${file}: ${name}`),
  ]);
  assert.deepEqual(unknown, []);
});
