import assert from 'node:assert/strict';
import test from 'node:test';
import { boneRole } from './rigged.js';
import { sculptMix, sculptBoneName, parseSculptObj, parseSculptTarget } from './sculpted.js';

test('the shape files asked for add up to one whole body of each kind', () => {
  for (const options of [{}, { gender: 0, age: 7, muscle: 0.8, weight: 0.2 }, { gender: 1, age: 200, ethnicity: { asian: 1 } }]) {
    const mix = sculptMix(options) as [string, number][];
    const sum = (re: RegExp) => mix.filter(([f]) => re.test(f)).reduce((s, [, w]) => s + w, 0);
    assert.ok(Math.abs(sum(/universal-/) - 1) < 1e-9);
    assert.ok(Math.abs(sum(/\/(african|asian|caucasian)-/) - 1) < 1e-9);
  }
});

test('its skeleton is one the recorded movements understand', () => {
  const roles = ['root', 'spine05', 'spine01', 'head', 'upperarm01.L', 'lowerarm01.R', 'wrist.L', 'upperleg01.R', 'lowerleg01.L', 'foot.R', 'finger2-1.L'].map((n) => boneRole(sculptBoneName(n)));
  assert.deepEqual(roles, ['hips', 'spine', 'spine2', 'head', 'Larm', 'Rfore', 'Lhand', 'Rthigh', 'Lshin', 'Rfoot', 'Lindex1']);
});

test('mesh and shape files are read', () => {
  const obj = parseSculptObj('v 0 0 0\nv 1 0 0\nv 0 1 0\nvt 0 0\ng body\nf 1/1 2/1 3/1\n');
  assert.deepEqual(obj.faces, [{ group: 'body', corners: [[0, 0], [1, 0], [2, 0]] }]);
  assert.deepEqual(parseSculptTarget('# note\n5 0.1 -0.2 0\n'), [[5, 0.1, -0.2, 0]]);
});
