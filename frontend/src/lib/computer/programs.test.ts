import assert from 'node:assert/strict';
import test from 'node:test';
import { describePrograms, namedPrograms, programsIn } from './programs';

const installed = programsIn({ programs: [
  { name: 'Blender', at: 'C:\\Program Files\\Blender Foundation\\Blender 5.3\\' }, { name: 'Microsoft Visual C++ 2022 X64 Runtime', at: '' },
  { name: 'Google Chrome', at: 'C:\\Program Files\\Google\\Chrome' }, { name: '7-Zip 26.00 (x64)', at: 'C:\\Program Files\\7-Zip\\' }, { name: 3 },
] });

test('a program the message names is found with its place, in whatever sentence it stands', () => {
  assert.deepEqual(namedPrograms(installed, 'it not a build, use my computer, build in my blender app').map(one => one.name), ['Blender']);
  assert.match(describePrograms(namedPrograms(installed, 'open Chrome and Blender')), /Blender in C:\\Program Files.*Google Chrome in/);
  assert.equal(describePrograms(namedPrograms(installed, 'clean my downloads folder')), '');
  assert.deepEqual(programsIn({}), []);
});
