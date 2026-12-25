import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const screen = readFileSync(new URL('./runner.ts', import.meta.url), 'utf8');
const steps = readFileSync(new URL('./modelSteps.ts', import.meta.url), 'utf8');

test('builder steps leave the browser only through the signed-in Xroga API call to one fixed path', () => {
  assert.match(screen, /modelSteps\(\(body, signal\) => apiFetchLines\('\/api\/browser-builder\/step', body, signal,/);
  assert.doesNotMatch(screen + steps, /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|https?:\/\//);
});
