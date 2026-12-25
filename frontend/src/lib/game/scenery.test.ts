import assert from 'node:assert/strict';
import test from 'node:test';
import { building, cloth, plant } from './scenery.js';

test('every plant and house is made of few whole triangles, stands on the ground and is the same from the same seed', () => {
  for (const kind of ['oak', 'pine', 'palm', 'birch', 'bush', 'grass', 'flower', 'cactus', 'dead', 'rock']) {
    const b = plant(kind, { seed: 3 }), again = plant(kind, { seed: 3 }), y = b.points.filter((_: number, i: number) => i % 3 === 1), many = b.points.length / 9;
    assert.ok(b.points.every(Number.isFinite) && b.normals.every(Number.isFinite), kind); assert.ok(many > 5 && many < 3000, `${kind} ${many}`); assert.ok(Math.min(...y) > -0.5 && Math.min(...y) < 0.4, `${kind} foot ${Math.min(...y)}`); assert.deepEqual(b.points, again.points); assert.equal(b.colours.length, b.points.length);
  }
  const house = building({ floors: 2 }); assert.deepEqual(house.size, [8, 6, 7]); assert.ok(house.points.length / 9 < 1500);
});
test('a flag hangs from its pins without stretching, blows in the wind and lies over a ball', () => {
  const reach = (c: { points: Float32Array; across: number }) => { let worst = 0; for (let i = 0; i < c.points.length / 3 - 1; i += 1) if ((i + 1) % (c.across + 1)) worst = Math.max(worst, Math.hypot(...[0, 1, 2].map((k) => c.points[i * 3 + 3 + k]! - c.points[i * 3 + k]!))); return worst; };
  const flag = cloth({ pins: 'left' }); for (let i = 0; i < 180; i += 1) flag.move(1 / 60, { wind: [6, 0, 3] }); assert.ok(flag.points.every(Number.isFinite)); assert.ok(reach(flag) < (2 / 14) * 1.12, String(reach(flag))); const end = flag.points[flag.across * 3]!; assert.ok(end > 0, String(end));
  const sheet = cloth({ pins: () => false, at: [0, 1.5, 0], wide: 2, high: 2 }); for (let i = 0; i < 180; i += 1) sheet.move(1 / 60, { balls: [{ at: [0, 0, 0.05], r: 0.5 }], floor: -0.5 }); for (let i = 0; i < sheet.points.length; i += 3) { assert.ok(Math.hypot(sheet.points[i]!, sheet.points[i + 1]!, sheet.points[i + 2]! - 0.05) > 0.5); assert.ok(sheet.points[i + 1]! >= -0.5); }
});
