import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const screen = readFileSync(new URL('./runner.ts', import.meta.url), 'utf8');
const steps = readFileSync(new URL('./modelSteps.ts', import.meta.url), 'utf8');

test('builder steps leave the browser only through the signed-in Xroga API call to one fixed path', () => {
  // The one other call is the same signed-in API telling the server which attempt to stop; it carries nothing but that id.
  assert.match(screen, /apiFetch\('\/api\/browser-builder\/cancel', \{ method: 'POST', body: JSON\.stringify\(\{ attempt \}\) \}\)/);
  // Joining a step already under way uses the same path; the only addition is that it says so.
  assert.match(screen, /modelSteps\(Object\.assign\(\(body[\s\S]*?return apiFetchLines\(`\/api\/browser-builder\/step\$\{turn\?\.rejoin \? '\?rejoin=1' : ''\}`, body, signal,/);
  assert.match(screen, /apiFetch\('\/api\/browser-builder\/step\/stop'/);
  for (const [, path] of (screen + steps).matchAll(/['`](\/api\/[^'`]*)/g)) assert.match(path!, /^\/api\/(?:browser-builder\/|build-runs$)/);
  assert.doesNotMatch(screen + steps, /\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|https?:\/\//);
});

test('a repair that goes silent is asked again at the same effort, never at a lower one', async () => {
  const efforts: unknown[] = [];
  let calls = 0;
  const send = (body: Record<string, unknown>, signal?: AbortSignal) => new Promise<unknown>((resolve, reject) => {
    efforts.push(body.effort);
    if (++calls === 1) { signal?.addEventListener('abort', () => reject(new Error('aborted'))); return; }
    resolve({ files: { 'a.js': 'x' } });
  });
  const { modelSteps } = await import('./modelSteps');
  const asked = modelSteps(send, () => 'id', false, async () => undefined, {}, 20);
  // The limit here is 20 ms, below the four minutes, so the first call is given up on at the limit and asked again.
  const out = await asked.repair('r', { 'a.js': 'y' }, ['f'], 'high');
  assert.deepEqual(efforts, ['high', 'high']);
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

test('a reply that keeps showing signs of life is never cut off, however long it takes; silence is', async () => {
  const { modelSteps } = await import('./modelSteps');
  let calls = 0;
  // Ten signs of life 8 ms apart: 80 ms in all, longer than the 30 ms silence limit, but never silent for 30 ms.
  const steady = modelSteps((_body, signal, alive) => new Promise<unknown>((resolve, reject) => {
    calls++;
    signal?.addEventListener('abort', () => reject(new Error('aborted')));
    let beats = 0;
    const tick = setInterval(() => { alive?.(); if (++beats === 10) { clearInterval(tick); resolve({ plan: ['a'] }); } }, 8);
  }), () => 'id', false, async () => undefined, {}, 30);
  assert.deepEqual(await steady.plan('x', 'none'), ['a']);
  assert.equal(calls, 1);
  calls = 0;
  const silent = modelSteps((_body, signal) => new Promise<unknown>((_, reject) => { calls++; signal?.addEventListener('abort', () => reject(new Error('aborted'))); }),
    () => 'id', false, async () => undefined, {}, 30);
  await assert.rejects(silent.plan('x', 'none'), /took too long/);
  assert.equal(calls, 3);
});

test('a repair is made at the higher of what its failures call for and what the plan judged', async () => {
  const { modelSteps } = await import('./modelSteps');
  const efforts: unknown[] = [];
  const steps = modelSteps(async (body: Record<string, unknown>) => { efforts.push(body.effort); return { files: { 'a.js': 'x' } }; }, () => 'id', false, async () => undefined);
  await steps.repair('r', { 'a.js': 'y' }, ['f'], 'high', undefined, { effort: 'none' });
  await steps.repair('r', { 'a.js': 'y' }, ['f'], 'high', undefined, { effort: 'max' });
  await steps.repair('r', { 'a.js': 'y' }, ['f'], 'max', undefined, { effort: 'high' });
  assert.deepEqual(efforts, ['high', 'max', 'max']);
});

test('the plan’s judgement of how hard to think reaches the writer, also when it is none', async () => {
  const { modelSteps } = await import('./modelSteps');
  const plan = (depth?: string) => modelSteps(async () => ({ plan: ['a'], ...(depth ? { depth } : {}) }), () => 'id', false, async () => undefined).plan('r', 'high');
  assert.deepEqual(await plan('none'), { plan: ['a'], depth: 'none' });
  assert.deepEqual(await plan('max'), { plan: ['a'], depth: 'max' });
  assert.deepEqual(await plan(), ['a']);
});
