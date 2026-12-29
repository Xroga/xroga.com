import test from 'node:test';
import assert from 'node:assert/strict';
import { shooterSlide, shooterSight, shooterRayBall, shooterRayTrunk, shooterWave, shooterArm, shooterReload, shooterPull, shooterThink, shooterSteer } from './shooter.js';

const trunk = { x: 0, z: 5, r: 1, high: 30 };

test('walkers are pushed out of trunks, kept inside the edge, and can clear a low log in a jump', () => {
  const [x, z] = shooterSlide([trunk], 0.2, 5, 0.5);
  assert.ok(Math.hypot(x - trunk.x, z - trunk.z) >= 1.5 - 1e-6);
  assert.ok(Math.abs(Math.hypot(...shooterSlide([], 30, 40, 0.4, 10)) - 10) < 1e-6);
  assert.deepEqual(shooterSlide([{ x: 0, z: 0, r: 1, high: 0.6 }], 0.2, 0, 0.4, 99, 0.9), [0.2, 0]);
});

test('trunks block sight and shots; logs below the eye do not block sight', () => {
  assert.equal(shooterSight([trunk], 0, 0, 0, 10), false);
  assert.equal(shooterSight([trunk], 4, 0, 4, 10), true);
  assert.equal(shooterSight([{ ...trunk, high: 0.8 }], 0, 0, 0, 10), true);
  assert.ok(Math.abs(shooterRayTrunk([0, 1.6, 0], [0, 0, 1], trunk) - 4) < 1e-6);
  assert.equal(shooterRayTrunk([0, 1.6, 0], [0, 0, -1], trunk), Infinity);
  assert.ok(Math.abs(shooterRayBall([0, 0, 0], [0, 0, 1], [0, 0, 8], 1) - 7) < 1e-6);
  assert.equal(shooterRayBall([0, 0, 0], [0, 0, 1], [3, 0, 8], 1), Infinity);
});

test('the weapon fires at its rate, empties, reloads by itself and runs out', () => {
  const arm = shooterArm({ size: 3, spare: 3, rate: 10, long: 1 });
  let fired = 0;
  for (let i = 0; i < 600; i += 1) if (shooterPull(arm, 1 / 60, true)) fired += 1;
  assert.equal(fired, 6);
  assert.equal(arm.rounds, 0);
  assert.equal(shooterReload(arm), false);
  assert.equal(shooterReload(shooterArm()), false);
});

test('an enemy hunts what it saw, strikes when near, staggers when hit and forgets in the end', () => {
  const me = { kind: 'stalker', state: 'roam', since: 0, cool: 0, memory: null as unknown };
  const none = { seen: false, heard: false, hurt: false, far: 20, x: 0, z: 0 };
  assert.equal(shooterThink(me, none, 0.1), 'roam');
  assert.equal(shooterThink(me, { ...none, heard: true }, 0.1), 'hunt');
  assert.equal(shooterThink(me, { ...none, seen: true, far: 2 }, 0.1), 'strike');
  for (let i = 0; i < 10; i += 1) shooterThink(me, none, 0.1);
  assert.equal(me.state, 'hunt');
  assert.equal(shooterThink(me, { ...none, hurt: true }, 0.05), 'hurt');
  for (let i = 0; i < 120; i += 1) shooterThink(me, none, 0.1);
  assert.equal(me.state, 'roam');
  me.state = 'dead';
  assert.equal(shooterThink(me, { ...none, seen: true, far: 1 }, 0.1), 'dead');
});

test('a hunter gets round a trunk to its goal without passing through it', () => {
  const me = { x: 0.1, z: 0, state: 'hunt' };
  for (let i = 0; i < 400; i += 1) {
    shooterSteer(me, [0, 10], [me], [trunk], 3, 1 / 60);
    assert.ok(Math.hypot(me.x - trunk.x, me.z - trunk.z) >= trunk.r + 0.5);
  }
  assert.ok(Math.hypot(me.x, me.z - 10) < 1, `ended at ${me.x}, ${me.z}`);
});

test('waves grow', () => {
  assert.equal(shooterWave(1).drones, 0);
  assert.ok(shooterWave(4).stalkers > shooterWave(1).stalkers && shooterWave(4).drones > 0 && shooterWave(9).speed <= 1.4);
});
