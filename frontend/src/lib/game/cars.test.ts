import assert from 'node:assert/strict';
import test from 'node:test';
import { CARS } from './cars.js';

/* three.js is not installed here, so the outlines are checked on their own: a bad one draws a broken body. */
test('every vehicle outline runs from back to front and keeps its cabin and wheels on the body', () => {
  for (const [kind, car] of Object.entries(CARS) as [string, { long: number; wheel: number; axles: number[]; deck: number[][]; roof: number[][] }][]) {
    for (const line of [car.deck, car.roof]) line.forEach(([z]: number[], i: number) => i && assert.ok(z > line[i - 1][0], `${kind}: outline goes backwards`));
    const half = car.long / 2;
    assert.ok(Math.abs(car.deck[0][0] + half) < 0.01 && Math.abs(car.deck.at(-1)[0] - half) < 0.01, `${kind}: the body is as long as it says`);
    assert.ok(car.roof[0][0] >= -half && car.roof.at(-1)[0] <= half, `${kind}: the cabin is on the body`);
    for (const axle of car.axles) assert.ok(Math.abs(axle) + car.wheel < half, `${kind}: a wheel sticks out of the end`);
    assert.ok(car.axles[0] > 0 && car.axles[1] < 0, `${kind}: front axle first`);
  }
});
