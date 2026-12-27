import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';
import { MOTION_NAMES, boneKey, gaitWeights, readMotionPack, turnToward } from './motion.js';

const folder = new URL('../../../public/game-assets/motions/', import.meta.url);
const list = JSON.parse(readFileSync(new URL('motions.json', folder), 'utf8'));
const bytes = readFileSync(new URL('motions.bin', folder));
const pack = readMotionPack(list, new Int16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)));

test('the pack is small, licensed, and holds every listed movement', () => {
  const total = ['motions.bin', 'motions.json', 'licence.json'].reduce((sum, file) => sum + statSync(new URL(file, folder)).size, 0);
  assert.ok(total < 8 * 1024 * 1024, `${total} bytes`);
  assert.deepEqual(Object.keys(pack.clips).sort(), [...MOTION_NAMES].sort());
  const licence = JSON.parse(readFileSync(new URL('licence.json', folder), 'utf8'));
  assert.deepEqual(licence.sources.map((s: { licence: string }) => s.licence), ['MIT', 'CC0-1.0']);
});

test('every movement has whole frames of unit turns inside the file', () => {
  let end = 0;
  for (const [name, clip] of Object.entries(pack.clips)) {
    assert.equal(clip.at, end, name);
    end = clip.at + clip.frames * (pack.bones.length * 4 + 3);
    for (const at of [clip.at, clip.at + (clip.frames - 1) * pack.bones.length * 4]) {
      const length = Math.hypot(...[0, 1, 2, 3].map((i) => pack.data[at + i] / pack.quat));
      assert.ok(Math.abs(length - 1) < 0.01, name);
    }
  }
  assert.equal(end, pack.data.length);
  for (const gait of ['walk', 'walk_female', 'run', 'sprint', 'crouch_walk', 'walk_back', 'strafe_left', 'strafe_right']) assert.ok(pack.clips[gait].travel > 0.5, gait);
  assert.ok(pack.clips.sprint.travel > pack.clips.run.travel && pack.clips.run.travel > pack.clips.walk.travel);
});

test('the bone names are those of the hosted people', () => {
  const file = readFileSync(new URL('../people/Male_Adult_01.glb', folder));
  const nodes = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString('utf8')).nodes.map((n: { name: string }) => n.name.toLowerCase().replace(/[^a-z0-9]/g, ''));
  for (const bone of pack.bones) assert.ok(nodes.includes(boneKey(bone)), bone);
});

test('gaits add to one and turning takes the short way', () => {
  for (const speed of [0, 0.3, 1.4, 2, 3.4, 5, 9]) assert.ok(Math.abs(Object.values(gaitWeights(speed)).reduce((a, b) => a + b, 0) - 1) < 1e-9);
  assert.equal(gaitWeights(0).idle, 1);
  assert.equal(gaitWeights(1.4).walk, 1);
  assert.equal(gaitWeights(9).sprint, 1);
  assert.ok(turnToward(3, -3, 0.5) > 3);
});
