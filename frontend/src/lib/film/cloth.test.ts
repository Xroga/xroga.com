import assert from 'node:assert/strict';
import { test } from 'node:test';
// @ts-expect-error plain JavaScript
import { clothOf, CUTS, fitOf, patternOf, planClothing, stepCloth, FABRICS } from './cloth.js';

const names = (ask: object) => planClothing(ask).pieces.map((piece: { name: string }) => piece.name);

test('every named garment is cut, and one without a name is cut from its measurements', () => {
  for (const kind of Object.keys(CUTS)) assert.ok(planClothing({ kind }).pieces.length, kind);
  assert.deepEqual(names({ kind: 'hoodie' }), ['Body', 'SleeveLeft', 'SleeveRight', 'Hood']);
  assert.deepEqual(names({ top: 'thigh', sleeves: 0, cape: 'ankle' }), ['Body', 'Cape']);
  assert.deepEqual(names({ bottom: 'legs', length: 'knee' }), ['Hips', 'LegLeft', 'LegRight']);
});

test('draped cloth stays finite, outside the body, and about as long as it was cut', () => {
  const plan = planClothing({ kind: 'dress' }), body = clothOf(plan.pieces[0], FABRICS.cotton);
  for (let i = 0; i < 90; i++) stepCloth(body, plan.figure, FABRICS.cotton);
  assert.ok(body.at.every((value: number) => Number.isFinite(value)));
  for (let i = 0; i < body.held.length; i++) {
    const [x, y, z] = [body.at[i * 3], body.at[i * 3 + 1], body.at[i * 3 + 2]];
    if (y < plan.figure.crotch || y > plan.figure.H * 0.8) continue;
    const at = plan.figure.torso(y);
    assert.ok((x * x) / (at.a * at.a) + (z * z) / (at.b * at.b) > 0.96, 'inside the body');
  }
  const lowest = Math.min(...Array.from({ length: body.held.length }, (_unused, i) => body.at[i * 3 + 1] as number));
  const cutLowest = Math.min(...plan.pieces[0].rings.at(-1).map((point: number[]) => point[1]!));
  assert.ok(Math.abs(lowest - cutLowest) < 0.2, `hem moved ${lowest - cutLowest}`);
});

test('a small size on a large body is tight and a larger size is suggested', () => {
  const body = { like: 'woman', chest: 108, waist: 92, hips: 116 }, small = fitOf({ kind: 'dress', body, size: 'S' });
  assert.equal(small.places[0].feel, 'too tight');
  assert.ok(['XL', 'XXL', 'XXXL'].includes(small.suggested), small.suggested);
  assert.ok(fitOf({ kind: 'dress', body }).places.every((place: { feel: string }) => place.feel !== 'too tight'));
});

test('the pattern has the pieces to cut and the cloth to buy', () => {
  const pattern = patternOf({ kind: 'shirt' }), by = new Map<string, { count: number; width: number; height: number }>(pattern.pieces.map((piece: { name: string }) => [piece.name, piece]));
  assert.equal(by.get('Body front')!.count, 2);
  assert.equal(by.get('Sleeve')!.count, 2);
  assert.ok(by.get('Body back')!.width > 40 && by.get('Body back')!.width < 70, String(by.get('Body back')!.width));
  assert.ok(pattern.metres > 0.8 && pattern.metres < 4, String(pattern.metres));
  assert.ok(pattern.svg.startsWith('<svg') && !pattern.svg.includes('NaN'));
});
