/* eslint-disable @typescript-eslint/no-explicit-any -- a stand-in for three.js, shaped only as far as the car needs */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { SC_SPEC, SUPERCARS, scCurve } from './supercar.js';

test('every car offered has a body', () => {
  assert.deepEqual(Object.keys(SUPERCARS).sort(), Object.keys(SC_SPEC).sort());
});

test('body lines pass through their points and never overshoot them', () => {
  const line = scCurve([[0, 0], [1, 1], [2, 1], [3, 0]]);
  assert.equal(line(1), 1);
  assert.equal(line(-4), 0);
  for (let x = 0; x <= 3; x += 0.01) assert.ok(line(x) >= -1e-9 && line(x) <= 1 + 1e-9, String(x));
});

test('every line of every body runs tail to nose, and the cabin lies inside it', () => {
  for (const [kind, spec] of Object.entries<any>(SC_SPEC)) {
    for (const line of ['floor', 'width', 'belt', 'crown', 'mid']) {
      const points: number[][] = spec[line];
      assert.equal(points[0]![0], spec.tail, `${kind} ${line}`);
      assert.equal(points.at(-1)![0], spec.nose, `${kind} ${line}`);
      points.forEach((p, i) => i && assert.ok(p[0]! > points[i - 1]![0]!, `${kind} ${line} ${i}`));
    }
    assert.ok(spec.cab.from > spec.tail && spec.cab.to < spec.nose, kind);
    assert.equal(spec.cab.lift[0][1], 0, kind);
    assert.equal(spec.cab.lift.at(-1)[1], 0, kind);
  }
});

test('the garage and the night drive only reach for drawn cars when the module is there', () => {
  for (const file of ['garage.js', 'nightdrive.js']) {
    const text = readFileSync(new URL(file, import.meta.url), 'utf8');
    for (const line of text.split('\n')) if (/Object\.hasOwn\(SUPERCARS/.test(line)) assert.match(line, /typeof SUPERCARS === 'object'/, file);
  }
});
