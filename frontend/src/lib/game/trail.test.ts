import assert from 'node:assert/strict';
import test from 'node:test';
import { replay } from './trail.js';

test('a recording plays back between its samples, turning the short way, and ignores damaged data', () => {
  const tape = replay({ every: 0.1 });
  tape.record(0, [0, 0, 0, 3.1]); tape.record(0.1, [2, 0, 4, -3.1]);
  const half = tape.at(0.05)!;
  assert.deepEqual(half.slice(0, 3), [1, 0, 2]);
  assert.ok(Math.abs(Math.abs(half[3]!) - Math.PI) < 0.05);
  assert.equal(tape.at(99)![0], 2);
  assert.equal(replay({ data: tape.save() }).seconds, tape.seconds);
  assert.equal(replay({ data: [['x'], 7] }).at(0), null);
});
