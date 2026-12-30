import assert from 'node:assert/strict';
import test from 'node:test';
import { puppet, twoBoneJoint } from './puppet.js';

const far = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test('two bones keep their lengths and reach what is in reach', () => {
  const made = twoBoneJoint([0, 0], [6, 8], 7, 7, 1);
  assert.ok(Math.abs(far([0, 0], made.joint) - 7) < 1e-6 && Math.abs(far(made.joint, made.end) - 7) < 1e-6 && far(made.end, [6, 8]) < 1e-6);
});

test('in every action the legs stay whole and nothing is left without a place', () => {
  const hero = puppet({ height: 100, cape: '#a00', scarf: '#fa0', hairStyle: 'long' });
  for (const action of ['idle', 'walk', 'run', 'jump', 'fall', 'crouch', 'attack', 'hurt', 'wave', 'cheer', 'die']) {
    for (let i = 0; i < 90; i += 1) {
      hero.update(1 / 60, { action });
      const pose = hero.pose();
      for (const [hip, knee, foot] of pose.legs) assert.ok(Math.abs(far(hip, knee) - 100 * 0.44 * 0.51) < 1e-3 && Math.abs(far(knee, foot) - 100 * 0.44 * 0.49) < 1e-3, action);
      assert.ok([pose.head, pose.hip, ...pose.arms.flat()].flat().every(Number.isFinite), action);
    }
  }
});
