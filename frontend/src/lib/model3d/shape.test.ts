import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { buildShape } from './shape.js';
import { lengthOf, placeOf, to3mfFile, toGlbFile, toObjFile, toStlFile } from './shapeFiles.js';
import { readModel } from './modelFile';
import { read3mf } from './convert';
import { filmOf, momentOf, mp4 } from './film';
import { planIn } from './shapes';

const near = (value: number, wanted: number, share: number) => assert.ok(Math.abs(value - wanted) <= Math.abs(wanted) * share, `${value} is not near ${wanted}`);
const one = (part: Record<string, unknown>, detail?: number) => buildShape({ name: 'x', parts: [{ id: 'a', ...part }] }, {}, detail);

test('shapes have the measures and the volume they were given, and no opening in their surface', () => {
  const cases: Array<[Record<string, unknown>, number, number[]]> = [
    [{ shape: 'box', size: [40, 30, 20] }, 24, [40, 30, 20]],
    [{ shape: 'cylinder', r: 10, h: 30 }, Math.PI * 3, [20, 20, 30]],
    [{ shape: 'sphere', r: 10 }, (4 / 3) * Math.PI, [20, 20, 20]],
    [{ shape: 'cone', r: 12, h: 30 }, (Math.PI * 1.44 * 3) / 3, [24, 24, 30]],
  ];
  for (const [part, volume, size] of cases) {
    const model = one(part);
    near(model.volume, volume, 0.01); // A needle-sharp tip ends within one mesh cell of its true point.
    size.forEach((wanted, k) => near(model.size[k]!, wanted, part.shape === 'cone' ? 0.02 : 0.01));
    assert.equal(model.parts[0]!.open, 0); assert.deepEqual(model.notes, []);
  }
});

test('a hole is really cut, a joined part becomes one with the other, and what is only shared can be kept', () => {
  const plate = { id: 'plate', shape: 'box', size: [50, 50, 6] };
  const cut = buildShape({ parts: [plate, { id: 'hole', shape: 'cylinder', r: 5, h: 20, cut: 'plate' }] });
  assert.equal(cut.parts.length, 1); near(cut.volume, 15 - Math.PI * 0.25 * 0.6 * 1, 0.01); assert.equal(cut.parts[0]!.open, 0);
  const joined = buildShape({ parts: [plate, { id: 'post', shape: 'cylinder', r: 5, h: 40, at: [0, 0, 20], join: 'plate', blend: 3 }] });
  assert.equal(joined.parts.length, 1); assert.ok(joined.size[2] > 40);
  const kept = buildShape({ parts: [{ id: 'a', shape: 'box', size: [20, 20, 20] }, { id: 'b', shape: 'box', size: [20, 20, 20], at: [10, 0, 0], keep: 'a' }] });
  near(kept.volume, 4, 0.02);
});

test('a melted joint fills the corner and leaves the outer measures alone', () => {
  const parts = [{ id: 'base', shape: 'box', size: [80, 90, 6] }, { id: 'wall', shape: 'box', size: [80, 6, 60], at: [0, 20, 27], join: 'base', blend: 6 }], soft = buildShape({ parts }), plain = buildShape({ parts: parts.map((part) => ({ ...part, blend: 0 })) });
  near(soft.size[0]!, 80, 0.004); assert.ok(soft.volume > plain.volume * 1.005 && soft.volume < plain.volume * 1.06, `${soft.volume} ${plain.volume}`); assert.equal(soft.parts[0]!.open, 0);
});

test('an attached model is shown as it is, and can be cut like any other shape', () => {
  const corner = (i: number) => [i & 1 ? 20 : -20, i & 2 ? 20 : -20, i & 4 ? 20 : -20], mesh = { positions: Float32Array.from(Array.from({ length: 8 }, (_, i) => corner(i)).flat()), index: Uint32Array.of(0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5) }, help = { mesh: () => mesh }, file = { id: 'own', shape: 'file', file: 'a.stl' };
  const whole = buildShape({ parts: [file] }, help); assert.equal(whole.triangles, 12); near(whole.volume, 64, 0.001);
  const cut = buildShape({ parts: [file, { id: 'hole', shape: 'cylinder', r: 8, h: 60, cut: 'own' }] }, help, 0.3); near(cut.volume, 64 - Math.PI * 0.64 * 4, 0.02); assert.equal(cut.parts[0]!.open, 0); near(cut.size[0]!, 40, 0.005);
});

test('a plan with mistakes says what is wrong and never runs text as code', () => {
  assert.throws(() => buildShape({ parts: [] }));
  assert.throws(() => buildShape('{"parts":[{'));
  const odd = buildShape({ parts: [{ id: 'good', shape: 'box', size: [10, 10, 10] }, { id: 'bad', shape: 'nothing-like-this' }, { id: 'c', shape: 'sphere', r: 3, cut: 'missing' }] });
  assert.ok(odd.parts.some((part) => part.id === 'good')); assert.ok(odd.notes.length >= 1);
});

test('every file it writes is read back with the same measures', async () => {
  const model = buildShape({ name: 'Fan <1>', parts: [{ id: 'stand', shape: 'box', size: [60, 40, 10], round: 2 }, { id: 'pole', shape: 'cylinder', r: 4, h: 80, on: 'stand', sink: 1 }, { id: 'blade', shape: 'box', size: [30, 4, 10], at: [0, 0, 90], color: ['#ff0000', '#0000ff'] }], moves: [{ part: 'blade', turn: [0, 360, 0], seconds: 2 }] }, {}, 0.6);
  assert.equal(lengthOf(model), 2);
  const glb = readModel(toGlbFile(model), 'a.glb'); assert.equal(glb.triangles, model.triangles); assert.deepEqual(glb.problems, []);
  for (const [name, bytes] of [['a.stl', toStlFile(model)], ['a.obj', toObjFile(model)]] as const) assert.equal(readModel(bytes, name).triangles, model.triangles, name);
  assert.equal(readModel(await read3mf(to3mfFile(model)), 'm.glb').triangles, model.triangles);
  const half = placeOf(model, 'blade', 1); near(half[0]!, -1, 0.01);
});

test('a film turns softly from shot to shot, and without a plan goes once around', () => {
  const turn = filmOf({}); assert.equal(turn.shots.length, 1); near(momentOf(turn, turn.seconds).camera.turn - momentOf(turn, 0).camera.turn, 360, 0.001);
  const film = filmOf({ film: { shots: [{ seconds: 2, from: { turn: 0 }, to: { turn: 90 }, words: 'Hello' }, { seconds: 3, apart: [0, 1] }] } });
  assert.equal(film.seconds, 5); near(momentOf(film, 1).camera.turn, 45, 0.001); assert.equal(momentOf(film, 2.5).camera.turn, 90); near(momentOf(film, 5).apart, 1, 0.001);
  assert.ok(filmOf({ film: { shots: Array.from({ length: 90 }, () => ({ seconds: 9999 })) } }).seconds <= 180);
});

test('the film file has its parts in order and points at the first picture', () => {
  const bytes = mp4([{ data: Uint8Array.of(1, 2, 3), key: true }, { data: Uint8Array.of(4, 5), key: false }], Uint8Array.of(1, 100, 0, 51), 64, 48, 30), view = new DataView(bytes.buffer), names: string[] = []; let data = 0;
  for (let at = 0; at < bytes.length; at += view.getUint32(at)) { const name = String.fromCharCode(...bytes.subarray(at + 4, at + 8)); names.push(name); if (name === 'mdat') data = at + 8; }
  assert.deepEqual(names, ['ftyp', 'moov', 'mdat']);
  const text = Buffer.from(bytes).toString('latin1'), stco = text.indexOf('stco'); assert.equal(view.getUint32(stco + 12), data); assert.equal(bytes[data], 1);
});

test('a plan still being written is not taken for a whole one', () => {
  assert.equal(planIn('{"name":"a","parts":[{"id"'), undefined); assert.equal(planIn('[1]'), undefined); assert.ok(planIn('{"file":"a.stl"}')); assert.ok(planIn('{"parts":[]}'));
});

test('apps made by Builder carry the same engine as the chat', async () => {
  const root = path.resolve(process.cwd(), process.cwd().endsWith('frontend') ? '..' : '.');
  const { helperText } = await import(pathToFileURL(path.join(root, 'scripts/xroga/write-shape-helper.mjs')).href) as { helperText(): string };
  assert.equal(readFileSync(path.join(root, 'frontend/src/lib/browserBuilder/helpersShape.ts'), 'utf8').replace(/\r\n/g, '\n'), helperText(), 'Run: node scripts/xroga/write-shape-helper.mjs');
});
