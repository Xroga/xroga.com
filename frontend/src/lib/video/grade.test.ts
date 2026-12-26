import assert from 'node:assert/strict';
import { test } from 'node:test';
import { curveOf, gradeTable, readGrade, type Grade } from './grade';
import { closer, ramped, zoomAt } from './keys';
import { tabled } from './texts';

const none: Grade = { shadows: 0, highlights: 0, blacks: 0, whites: 0, vibrance: 0 };
const apply = (grade: Grade, rgb: number[]) => { const data = new Uint8ClampedArray([...rgb, 255]); tabled(data, gradeTable(grade)); return [...data.slice(0, 3)]; };

test('a grade that changes nothing leaves colours as they are', () => {
  for (const rgb of [[0, 0, 0], [255, 255, 255], [12, 200, 99]]) apply(none, rgb).forEach((value, c) => assert.ok(Math.abs(value - rgb[c]!) <= 1));
});

test('shadows lift dark parts and leave light ones, one colour changes alone', () => {
  assert.ok(apply({ ...none, shadows: 1 }, [50, 50, 50])[0]! > 80);
  assert.ok(Math.abs(apply({ ...none, shadows: 1 }, [235, 235, 235])[0]! - 235) <= 3);
  const bluer = { ...none, colours: { blue: { hue: 0, saturation: 0.6, lightness: 0 } } };
  assert.ok(apply(bluer, [90, 120, 190])[2]! > 205);
  apply(bluer, [190, 90, 90]).forEach((value, c) => assert.ok(Math.abs(value - [190, 90, 90][c]!) <= 2));
});

test('a curve passes through its points without turning back', () => {
  const curve = curveOf([[0.25, 0.15], [0.75, 0.85]]);
  assert.ok(Math.abs(curve(0.25) - 0.15) < 1e-6 && Math.abs(curve(0.75) - 0.85) < 1e-6);
  for (let i = 1; i <= 100; i += 1) assert.ok(curve(i / 100) >= curve((i - 1) / 100));
});

test('a colour that does not exist is named', () => {
  assert.equal(typeof readGrade({ colours: { pink: {} } }, () => undefined), 'string');
});

test('zooms ease from one view to the next and stay inside the picture', () => {
  const keys = [{ at: 2, zoom: 2, x: 0, y: 0.5, ease: 1 }];
  assert.equal(zoomAt(keys, 1).zoom, 1);
  assert.ok(zoomAt(keys, 2.5).zoom > 1.3 && zoomAt(keys, 2.5).zoom < 1.6);
  assert.deepEqual(closer([0, 0, 1, 1], zoomAt(keys, 9)), [0, 0.25, 0.5, 0.5]);
});

test('a speed ramp covers the whole stretch and ends at the asked speed', () => {
  const pieces = ramped(1, 5, 1, 0.25);
  assert.equal(pieces[0]!.start, 1);
  assert.equal(pieces.at(-1)!.end, 5);
  assert.ok(Math.abs(pieces.at(-1)!.speed - 0.25) < 1e-9 && pieces[0]!.speed === 1);
});
