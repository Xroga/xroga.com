import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const screen = readFileSync(new URL('./runner.ts', import.meta.url), 'utf8');
const steps = readFileSync(new URL('./modelSteps.ts', import.meta.url), 'utf8');

test('builder steps leave the browser only through the signed-in Xroga API call to one fixed path', () => {
  // Joining a step already under way uses the same path; the only addition is that it says so.
  assert.match(screen, /modelSteps\(Object\.assign\(\([^)]*\) => apiFetchLines\(`\/api\/browser-builder\/step\$\{turn\?\.rejoin \? '\?rejoin=1' : ''\}`, body, signal,/);
  assert.match(screen, /apiFetch\('\/api\/browser-builder\/step\/stop'/);
  for (const [, path] of (screen + steps).matchAll(/['`](\/api\/[^'`]*)/g)) assert.match(path!, /^\/api\/browser-builder\//);
  assert.doesNotMatch(screen + steps, /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|https?:\/\//);
});
