import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const screen = readFileSync(new URL('./runner.ts', import.meta.url), 'utf8');
const steps = readFileSync(new URL('./modelSteps.ts', import.meta.url), 'utf8');

test('builder steps leave the browser only through the signed-in Xroga API call to one fixed path', () => {
  assert.match(screen, /modelSteps\(\(body, signal\) => apiFetchLines\('\/api\/browser-builder\/step', body, signal,/);
  assert.doesNotMatch(screen + steps, /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|https?:\/\//);
});

test('a repair that thinks hard and does not answer in four minutes is asked again as a plain patch', async () => {
  const efforts: unknown[] = [];
  let calls = 0;
  const send = (body: Record<string, unknown>, signal?: AbortSignal) => new Promise<unknown>((resolve, reject) => {
    efforts.push(body.effort);
    if (++calls === 1) { signal?.addEventListener('abort', () => reject(new Error('aborted'))); return; }
    resolve({ files: { 'a.js': 'x' } });
  });
  const { modelSteps } = await import('./modelSteps');
  const asked = modelSteps(send, () => 'id', false, async () => undefined, {}, 20);
  // The limit here is 20 ms, below the four minutes, so the first call is given up on at the limit and asked again plainly.
  const out = await asked.repair('r', { 'a.js': 'y' }, ['f'], 'high');
  assert.deepEqual(efforts, ['high', 'none']);
  assert.deepEqual(out, { 'a.js': 'x' });
});

test('a plain repair that has not answered in time is asked again, and the second try is not cut short', async () => {
  let calls = 0;
  const send = (_body: Record<string, unknown>, signal?: AbortSignal) => new Promise<unknown>((resolve, reject) => {
    if (++calls === 1) { signal?.addEventListener('abort', () => reject(new Error('aborted'))); return; }
    resolve({ files: { 'a.js': 'z' } });
  });
  const { modelSteps } = await import('./modelSteps');
  const out = await modelSteps(send, () => 'id', false, async () => undefined, {}, 20).repair('r', { 'a.js': 'y' }, ['f'], 'none');
  assert.equal(calls, 2);
  assert.deepEqual(out, { 'a.js': 'z' });
});
