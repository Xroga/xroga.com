import assert from 'node:assert/strict';
import test from 'node:test';
import { inspectModel, keepQuality } from './fidelity.js';

// The parts of three.js these two read.
const THREE = { SRGBColorSpace: 'srgb', NoColorSpace: '', UnsignedByteType: 1009 };
const picture = (colorSpace = '') => ({ isTexture: true, image: { width: 64, height: 64 }, anisotropy: 1, colorSpace, type: 1009 });
const model = (material: object) => {
  const mesh = { isMesh: true, name: 'box', material, scale: { x: 1, y: 1, z: 1 }, geometry: { index: { count: 36 }, attributes: { position: { count: 24 }, normal: {}, uv: {} } } };
  return { traverse: (see: (o: unknown) => void) => see(mesh) };
};

test('a model is described and its texture faults named', () => {
  const found = inspectModel(THREE, model({ name: 'paint', clearcoat: 1, map: picture(), normalMap: picture('srgb') }));
  assert.equal(found.triangles, 12);
  assert.deepEqual(found.materials[0].finishes, ['clearcoat']);
  assert.ok(found.problems.some((p: string) => /not marked sRGB/.test(p)));
  assert.ok(found.problems.some((p: string) => /data but marked sRGB/.test(p)));
  assert.ok(found.problems.some((p: string) => /anisotropy/.test(p)));
});

test('keeping quality sharpens textures and marks colour pictures', () => {
  const map = picture();
  keepQuality(THREE, { capabilities: { getMaxAnisotropy: () => 16 } }, model({ map }));
  assert.equal(map.anisotropy, 16);
  assert.equal(map.colorSpace, 'srgb');
});
