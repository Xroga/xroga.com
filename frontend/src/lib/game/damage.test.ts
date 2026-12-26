import assert from 'node:assert/strict';
import test from 'node:test';
import { dented, struckAt } from './damage.js';

test('the side struck is the one the change of speed pushed away from, whichever way the car faces', () => {
  for (const heading of [0, 1.2, -2.5, Math.PI]) {
    const forward = [Math.sin(heading), Math.cos(heading)];
    // Stopped dead while driving forward: the front was struck.
    const [x, z] = struckAt([-forward[0] * 8, -forward[1] * 8], heading, 2, 4);
    assert.ok(Math.abs(x) < 1e-6 && Math.abs(z - 2) < 1e-6, `${heading}: ${x} ${z}`);
    // Shoved toward its own right (local -x): struck on the left (+x).
    const [sx, sz] = struckAt([-Math.cos(heading), Math.sin(heading)], heading, 2, 4);
    assert.ok(Math.abs(sx - 1) < 1e-6 && Math.abs(sz) < 1e-6, `${heading}: ${sx} ${sz}`);
  }
  assert.deepEqual(struckAt(null, 0, 2, 4), [0, 2]);
});

test('a dent pushes the body in near the strike and leaves the far end alone', () => {
  const front = [0, 2.2];
  const moved = dented(0.2, 0.7, 2.1, front, 0.4, 1.4)!;
  assert.ok(moved[2] < 2.1 - 0.15 && moved[2] > 1.2, String(moved));
  assert.equal(dented(0, 0.7, -2, front, 0.4, 1.4), null);
  // The same place moves the same way, so joined panels do not come apart.
  assert.deepEqual(dented(0.2, 0.7, 2.1, front, 0.4, 1.4), moved);
});
