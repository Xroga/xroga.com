import assert from 'node:assert/strict';
import test from 'node:test';
import { rideClock, rideGear, rideSplits } from './ride.js';

test('the clock reads minutes, seconds and thousandths', () => {
  assert.equal(rideClock(0), '00:00.000');
  assert.equal(rideClock(75.5), '01:15.500');
});

test('gears climb with speed and stay within the box', () => {
  assert.equal(rideGear(0), 1);
  assert.equal(rideGear(20), 3);
  assert.equal(rideGear(200), 5);
});

test('each gate is reported once, against the target, and the last one finishes', () => {
  const splits = rideSplits(400, 4, 40);
  assert.equal(splits.pass(50, 5), null);
  assert.deepEqual(splits.pass(101, 9), { split: 1, against: -1, done: false });
  assert.equal(splits.pass(101, 9.1), null);
  splits.pass(201, 22); splits.pass(301, 33);
  assert.equal(splits.pass(401, 41)?.done, true);
  assert.equal(splits.pass(900, 90), null);
  splits.reset();
  assert.equal(splits.next, 1);
});
