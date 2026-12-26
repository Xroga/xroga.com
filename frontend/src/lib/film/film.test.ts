import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { filmText } from '../../../../scripts/xroga/write-film-helper.mjs';
import { XROGA_FILM } from '../browserBuilder/helpersFilm';
import { withHelpers } from '../browserBuilder/helpers';
// @ts-expect-error plain JavaScript, written into builds
import { jointsOf, poseOf, placeOf, timeOf, patterned } from './scene.js';
// @ts-expect-error plain JavaScript
import { farFrom, skinOf } from './solid.js';
// @ts-expect-error plain JavaScript
import { stageOf, valueAt, sayNumber } from './graphics.js';
// @ts-expect-error plain JavaScript
import { feelAt, gaze, handOf, tipOf } from './acting.js';
// @ts-expect-error plain JavaScript
import { composeScore, mixSound, loudnessOf, EFFECTS } from './sound.js';

const fox = { parts: [
  { name: 'body', joint: 'body', at: [0, 0.6, 0], size: [0.5, 0.5, 1], color: '#c60' },
  { name: 'head', joint: 'head', at: [0, 0.95, 0.6], size: 0.4, children: [{ joint: 'jaw', at: [0, 0.86, 0.86], size: [0.18, 0.08, 0.22] }, { joint: 'eye', mirror: true, at: [0.1, 1, 0.77], size: 0.07 }] },
  { joint: 'leg', mirror: true, points: [[0.17, 0.5, 0.35], [0.17, 0, 0.38]], radius: 0.08 },
  { joint: 'leg', mirror: true, points: [[0.17, 0.5, -0.35], [0.17, 0, -0.38]], radius: 0.08 },
  { joint: 'tail', points: [[0, 0.65, -0.45], [0, 0.8, -1.1]], radius: [0.12, 0.05] },
] };

test('the helper written into builds is the engine as it is now', () => {
  assert.equal(readFileSync(new URL('../browserBuilder/helpersFilm.ts', import.meta.url), 'utf8').replace(/\r\n/g, '\n'), filmText());
});

test('the written helper is one module that parses, with nothing named twice', () => {
  const made = new Function(`${XROGA_FILM.body}\nreturn { ${XROGA_FILM.names.join(', ')} };`)() as Record<string, unknown>;
  assert.deepEqual(Object.values(made).map((one) => typeof one), ['function', 'function', 'function']);
  const out = withHelpers({ 'src/main.ts': "import { makeFilm } from './xroga-film.js';" });
  assert.match(out['src/xroga-film.js']!, /export \{ makeFilm, showObject, checkFilm \};/);
});

test('a creature has mirrored limbs, hung where they meet the body', () => {
  const body = jointsOf(fox);
  assert.equal(body.legs.length, 4);
  assert.equal(body.all.filter((j: { role: string }) => j.role === 'eye').length, 2);
  for (const leg of body.legs) assert.ok(leg.pivot[1] > 0.4, 'a leg swings from its top');
  // Diagonal pairs step together.
  const phase = (x: number, z: number) => body.legs.find((l: { middle: number[] }) => Math.sign(l.middle[0]) === x && Math.sign(l.middle[2]) === z).phase;
  assert.equal(phase(1, 1), phase(-1, -1));
  assert.notEqual(phase(1, 1), phase(-1, 1));
});

test('movement depends on the moment alone and follows what is asked', () => {
  const body = jointsOf(fox), legs = body.legs.map((l: { name: string }) => l.name);
  assert.deepEqual(poseOf(body, 'walk', 1.1, { speed: 1 }), poseOf(body, 'walk', 1.1, { speed: 1 }));
  assert.ok(legs.some((name: string) => Math.abs(poseOf(body, 'walk', 1.1, { speed: 1 }).turns[name][0]) > 0.1));
  assert.ok(!poseOf(body, 'idle', 1.3).turns[legs[0]]);
  assert.ok(poseOf(body, 'jump', 0.45).lift > 0.2);
  const jaw = body.all.find((j: { role: string }) => j.role === 'jaw').name;
  assert.ok(poseOf(body, 'idle', 2, { mouth: 1 }).turns[jaw][0] > 0.3);
  const keyed = poseOf(body, 'idle', 1, { keys: [{ t: 0, joint: 'tail', turn: [0, 0, 0] }, { t: 2, joint: 'tail', turn: [90, 0, 0] }] });
  assert.ok(keyed.turns[body.all.find((j: { role: string }) => j.role === 'tail').name][0] > 0.7);
});

test('actors walk their path, face where they go and stop at its end', () => {
  const actor = { path: [[0, 0, 0], [0, 0, 4]] };
  const middle = placeOf(actor, 2, 4), end = placeOf(actor, 4, 4);
  assert.ok(middle.moving && middle.speed > 0.9 && Math.abs(middle.turn) < 0.01);
  assert.ok(Math.abs(end.at[2] - 4) < 0.01 && !end.moving);
  const plan = timeOf([{ seconds: 2 }, { seconds: 3 }]);
  assert.equal(plan.seconds, 5);
  assert.equal(plan.at(2.5).index, 1);
});

test('soft parts melt into one closed surface', () => {
  const parts = [{ shape: 'ball', at: [0, 0, 0], size: 1 }, { points: [[0, 0, 0], [1, 0, 0]], radius: 0.2 }];
  const made = skinOf(parts.map((part) => ({ far: farFrom(part), box: [[-0.5, 1.2], [-0.5, 0.5], [-0.5, 0.5]] })), [[-0.5, 1.2], [-0.5, 0.5], [-0.5, 0.5]], 40, 0.08);
  const edges = new Map<string, number>();
  for (let i = 0; i < made.triangles.length; i += 3) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const key = [made.triangles[i + a!], made.triangles[i + b!]].sort((x, y) => x - y).join(); edges.set(key, (edges.get(key) ?? 0) + 1); }
  assert.ok(made.triangles.length > 300);
  assert.ok([...edges.values()].every((n) => n === 2), 'every edge is shared by two triangles');
  assert.notDeepEqual(patterned('#ff0000', { kind: 'stripes', size: 0.2, wavy: 0 }, 0, 0, 0.05), patterned('#ff0000', { kind: 'stripes', size: 0.2, wavy: 0 }, 0, 0, 0.15));
});

test('any flat pattern can be blown up into a soft form', () => {
  const far = farFrom({ shape: 'pillow', points: [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]], depth: 0.4, puff: 0.3 });
  assert.ok(far(0, 0, 0.19) < 0 && far(0, 0, 0.21) > 0, 'full depth in the middle');
  assert.ok(far(0.47, 0, 0.15) > 0 && far(0.7, 0, 0) > 0, 'thin at the outline, nothing beyond it');
});

test('graphics arrive, count and follow their keys', () => {
  assert.equal(stageOf({ at: 1 }, 0.5, 4), null);
  assert.equal(stageOf({ at: 1, take: 1 }, 2.5, 4).arrived, 1);
  assert.ok(stageOf({ until: 2 }, 1.9, 4).leaving > 0.5);
  assert.equal(valueAt([[0, 0], [2, 10]], 1, 0), 5);
  assert.deepEqual(valueAt([[0, [0, 0]], [2, [1, 0.5]]], 3, null), [1, 0.5]);
  assert.equal(sayNumber(3500000, { short: true, before: '$' }), '$3.5M');
  assert.equal(sayNumber(12480, {}), '12,480');
});

test('a feeling shows on the face, the eyes can follow, a hand holds', () => {
  const body = jointsOf({ parts: [
    { joint: 'body', at: [0, 1, 0], size: 1 },
    { joint: 'head', at: [0, 1.8, 0], size: 0.6, children: [{ joint: 'brow', mirror: true, at: [0.15, 2, 0.3], size: [0.15, 0.03, 0.03] }, { joint: 'mouth', at: [0, 1.65, 0.3], size: [0.2, 0.05, 0.03] }] },
    { joint: 'arm', mirror: true, points: [[0.5, 1.3, 0], [0.9, 0.6, 0]], radius: 0.1 },
  ] });
  const brows = body.all.filter((j: { role: string }) => j.role === 'brow'), angry = feelAt(body, poseOf(body, 'idle', 1), 'angry', 1, 0);
  assert.equal(Math.sign(angry.turns[brows[0].name][2]), -Math.sign(angry.turns[brows[1].name][2]));
  const mouth = body.all.find((j: { role: string }) => j.role === 'mouth').name;
  assert.ok(feelAt(body, poseOf(body, 'idle', 1), 'calm', 1, 1).open[mouth] > 2);
  const head = body.all.find((j: { role: string }) => j.role === 'head').name, before = poseOf(body, 'idle', 1).turns[head][1];
  assert.ok(gaze(body, poseOf(body, 'idle', 1), 0.8, 0).turns[head][1] > before + 0.7);
  const hand = handOf(body);
  assert.equal(hand.side, 1);
  assert.deepEqual(tipOf(hand), [0.9, 0.6, 0]);
});

test('music, effects and voices are computed here and stay inside the loud limit', () => {
  const score = composeScore({ mood: 'adventure' }, 8);
  assert.deepEqual(score, composeScore({ mood: 'adventure' }, 8));
  assert.notDeepEqual(score, composeScore({ mood: 'calm' }, 8));
  const voice = { samples: Float32Array.from({ length: 8000 }, (_, i) => Math.sin(i / 5) * 0.9), rate: 8000, at: 1 };
  const mixed = mixSound({ seconds: 3, music: { mood: 'happy' }, ambience: [{ kind: 'forest', at: 0, seconds: 3 }], effects: Object.keys(EFFECTS).map((name) => ({ name, at: 0.5 })), voices: [voice] });
  assert.equal(mixed.left.length, 3 * 44100);
  assert.ok(mixed.left.every((v: number) => Math.abs(v) <= 1) && mixed.left.some((v: number) => Math.abs(v) > 0.05));
  const loud = loudnessOf(voice.samples, 8000);
  assert.equal(loud.length, 31);
  assert.ok(Math.max(...loud) <= 1);
});
