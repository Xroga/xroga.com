import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { gzipSync } from 'node:zlib';
import JSZip from 'jszip';
import { isChatAttachment, readyToSend } from '../chatUploads';
import { work } from './aside';
import { readAttachedModel } from './attached';
import { DRACO_BALL, MESHOPT_BALL } from './balls.fixture';
import { toGlb, type Shape } from './convert';
import { fitted } from './fit';
import { openModel } from './glb';
import { lighter } from './lighter';
import { readModel } from './modelFile';
import { withModels } from './modelModule';
import { simplify } from './simplify';
import { squeeze, RESTORE } from './squeeze';
import type { Draco } from './unpack';

globalThis.FileReader ??= class { result = ''; onload?: () => void; readAsDataURL(file: Blob) { void file.arrayBuffer().then((bytes) => { this.result = `data:${file.type};base64,${Buffer.from(bytes).toString('base64')}`; this.onload?.(); }); } } as unknown as typeof FileReader;
/** The decoder the browser loads from the site, loaded from the same file. */
const draco = async (): Promise<Draco> => {
  const held = { exports: {} as unknown as (options: object) => Promise<Draco> };
  new Function('module', 'exports', 'require', '__dirname', readFileSync(new URL('../../../public/draco/draco_decoder.js', import.meta.url), 'utf8'))(held, held.exports, createRequire(import.meta.url), '.');
  return held.exports({});
};
const none = async (): Promise<Draco> => { throw new Error('not here'); };
const ball = (text: string) => new Uint8Array(Buffer.from(text, 'base64'));
const file = (name: string, bytes: Uint8Array | string) => new File([bytes as BlobPart], name);
const zip = async (part: Uint8Array) => gzipSync(part).length;
const restore = new Function(`${RESTORE};return restore;`)() as (bytes: Uint8Array, ranges: unknown) => Uint8Array;
/** A round body with `n` steps, bumpy enough that no zip can guess it. */
function round(name: string, n: number, at = [0, 0, 0], size = 1, rough = 0): Shape {
  const positions: number[] = [], index: number[] = [];
  let seed = 7;
  const chance = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff - 0.5;
  for (let y = 0; y <= n; y += 1) for (let x = 0; x < n; x += 1) { const a = (x / n) * 2 * Math.PI, b = (y / n) * Math.PI, end = y === 0 || y === n, r = size / 2 * (1 + (end ? 0 : chance() * rough)), wide = end ? 0 : Math.sin(b); positions.push(at[0]! + wide * Math.cos(a) * r, at[1]! + Math.cos(b) * r, at[2]! + wide * Math.sin(a) * r); }
  for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) { const a = y * n + x, b = y * n + ((x + 1) % n); index.push(a, b, a + n, b, b + n, a + n); }
  return { name, positions: Float32Array.from(positions), index: Uint32Array.from(index) };
}

test('compressed shapes, Meshopt and Draco, are unpacked, measured and usable without a decoder', async () => {
  for (const [bytes, kind] of [[ball(MESHOPT_BALL), 'EXT_meshopt_compression'], [ball(DRACO_BALL), 'KHR_draco_mesh_compression']] as const) {
    const { info, plain } = await work({ do: 'read', bytes, file: 'ball.glb' }, draco);
    assert.deepEqual([info!.measured, info!.unpacked, info!.problems, info!.triangles, info!.joined!.groups.length], [true, kind, [], 128, 1]);
    assert.deepEqual(info!.size!.map((v) => +v.toFixed(2)), [1, 1, 1]);
    assert.doesNotMatch(JSON.stringify(openModel(plain!)!.json), /compression/);
  }
});

test('a compressed file that is damaged, or whose decoder is not there, is not called measured', async () => {
  const cut = ball(MESHOPT_BALL);
  openModel(cut)!.blocks[2]![0] = 0;
  await assert.rejects(work({ do: 'read', bytes: cut, file: 'ball.glb' }, draco), /damaged/);
  const { info, plain } = await work({ do: 'read', bytes: ball(DRACO_BALL), file: 'ball.glb' }, none);
  assert.deepEqual([info!.measured, plain], [false, undefined]);
  assert.match(info!.problems.join(' '), /were not measured/);
});

test('the packed order gives back the very same bytes', async () => {
  const model = toGlb([round('A', 40, [0, 0, 0], 1, 0.02), round('B', 12, [3, 0, 0])]), packed = (await squeeze(model, zip))!;
  assert.ok(gzipSync(packed.bytes).length < gzipSync(model).length);
  assert.deepEqual(restore(packed.bytes.slice(), packed.ranges), model);
});

test('fewer triangles keep the shape: closed bodies stay closed, flat sheets keep their edge, seams do not tear', () => {
  const body = round('A', 60), less = simplify(body.positions, body.index!, 1_500, 0.01);
  assert.ok(less.index.length / 3 <= 1_500 && less.index.length / 3 > 1_200 && less.error < 0.01, `${less.index.length / 3} ${less.error}`);
  const runs = new Map<string, number>(), at = (v: number) => Array.from(body.positions.subarray(v * 3, v * 3 + 3), (n) => n.toFixed(5)).join();
  for (let i = 0; i < less.index.length; i += 1) { const t = i - (i % 3), a = at(less.index[i]!), b = at(less.index[t + ((i - t + 1) % 3)]!), key = a < b ? `${a}|${b}` : `${b}|${a}`; runs.set(key, (runs.get(key) ?? 0) + (a < b ? 1 : -1)); }
  assert.ok([...runs.values()].every((count) => count === 0), 'every edge still has a triangle on both sides');
  // A flat sheet of 2 × 200 triangles needs two of them, and stays as large as it was.
  const n = 10, p: number[] = [], index: number[] = [];
  for (let y = 0; y <= n; y += 1) for (let x = 0; x <= n; x += 1) p.push(x / n, 0, y / n);
  for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) { const a = y * (n + 1) + x; index.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2); }
  const sheet = simplify(Float32Array.from(p), Uint32Array.from(index), 2, 0.001);
  let area = 0;
  for (let t = 0; t < sheet.index.length; t += 3) { const [a, b, c] = [0, 1, 2].map((k) => sheet.index[t + k]! * 3) as [number, number, number]; area += Math.abs((p[b]! - p[a]!) * (p[c + 2]! - p[a + 2]!) - (p[b + 2]! - p[a + 2]!) * (p[c]! - p[a]!)) / 2; }
  assert.ok(sheet.index.length / 3 < 20 && Math.abs(area - 1) < 1e-6, `${sheet.index.length / 3} ${area}`);
});

test('a model is made to fit by the least harmful step, and its names and joints stay', async () => {
  const model = toGlb([round('Body', 90, [0, 0, 0], 1, 0.004), round('Knob', 60, [0.55, 0, 0], 0.2, 0.004)]), before = readModel(model, 'a.glb');
  const steps = { lighter: async (bytes: Uint8Array, how: object) => lighter(bytes, how), draw: async () => undefined, sound: async (made: Uint8Array) => readModel(made, 'a.glb').joined!.groups.length === before.joined!.groups.length };
  const roomy = (await fitted(model, 2_000_000, steps))!, seen = (await fitted(model, 72_000, steps))!, tight = (await fitted(model, 30_000, steps))!;
  assert.deepEqual([roomy.triangles, seen.triangles], [undefined, undefined], 'rounding alone is enough');
  assert.ok(tight.triangles![1] < tight.triangles![0] && tight.moved! < 0.01);
  for (const one of [roomy, seen, tight]) {
    assert.deepEqual(restore(one.bytes.slice(), one.ranges), one.model);
    const after = readModel(one.model, 'a.glb');
    assert.deepEqual([after.names, after.problems, after.joined!.groups.length], [before.names, [], before.joined!.groups.length]);
  }
  assert.equal(await fitted(model, 200, steps), undefined);
});

test('a large STL goes into an app as a light GLB, and the module gives a file that opens', async () => {
  const body = round('model', 250, [0, 0, 0], 40, 0.003), stl = new Uint8Array(84 + 50 * (body.index!.length / 3)), view = new DataView(stl.buffer);
  view.setUint32(80, body.index!.length / 3, true);
  body.index!.forEach((v, i) => [0, 1, 2].forEach((k) => view.setFloat32(84 + Math.floor(i / 3) * 50 + 12 + (i % 3) * 12 + k * 4, body.positions[v * 3 + k]!, true)));
  const said = await readAttachedModel(file('gear.stl', stl), async () => undefined);
  assert.match(said, /GLTFLoader \(the file was turned into GLB/);
  const made = withModels({ 'a.js': "import { loadModel } from './xroga-model-gear.js'" }), folder = Object.entries(made).filter(([name]) => name.includes('xroga-model-'));
  assert.ok(folder.every(([, text]) => text.length < 400_000));
  // The pieces are put in one module, since a data address cannot import its neighbours.
  const whole = folder.find(([name]) => name.endsWith('gear.js'))![1].replace(/import (piece\d) from '\.\/([^']+)';\n/g, (_, name: string, from: string) => `const ${name} = ${/export default (".*");/.exec(made[from]!)![1]};\n`);
  const { loadModel } = await import(`data:text/javascript;base64,${Buffer.from(whole).toString('base64')}`) as { loadModel(): Promise<ArrayBuffer> };
  const opened = readModel(new Uint8Array(await loadModel()), 'gear.glb');
  assert.deepEqual([opened.problems.filter((item) => !/another unit/.test(item)), opened.triangles > 10_000], [[], true]);
});

test('PLY and 3MF files are read, in the unit they are in', async () => {
  const ply = 'ply\nformat ascii 1.0\nelement vertex 4\nproperty float x\nproperty float y\nproperty float z\nproperty uchar red\nproperty uchar green\nproperty uchar blue\nelement face 1\nproperty list uchar int vertex_indices\nend_header\n0 0 0 255 0 0\n1 0 0 0 255 0\n1 1 0 0 0 255\n0 1 0 9 9 9\n4 0 1 2 3\n';
  const read = await work({ do: 'read', bytes: new TextEncoder().encode(ply), file: 'scan.ply' }, none);
  assert.deepEqual([read.info!.kind, read.info!.triangles, read.info!.size], ['ply', 2, [1, 1, 0]]);
  assert.match(await readAttachedModel(file('dots.ply', ply.replace('element face 1\nproperty list uchar int vertex_indices\n', '').replace('4 0 1 2 3\n', ''))), /point cloud/);
  assert.match(await readAttachedModel(file('huge.ply', ply.replace('vertex 4', 'vertex 4000000000'))), /cut short/);
  const corners = Array.from({ length: 8 }, (_, i) => `<vertex x="${i & 1 ? 20 : 0}" y="${i & 2 ? 20 : 0}" z="${i & 4 ? 20 : 0}"/>`).join(''), faces = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]].flatMap(([a, b, c, d]) => [[a, b, c], [a, c, d]]).map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join('');
  const box = new JSZip();
  box.file('3D/3dmodel.model', `<?xml version="1.0"?><model unit="millimeter" xmlns="x"><resources><basematerials id="9"><base name="Red" displaycolor="#FF0000FF"/></basematerials><object id="1" name="Cube &amp; lid" pid="9" pindex="0" type="model"><mesh><vertices>${corners}</vertices><triangles>${faces}</triangles></mesh></object><object id="2" type="model"><components><component objectid="1"/><component objectid="1" transform="1 0 0 0 1 0 0 0 1 0 0 30"/></components></object></resources><build><item objectid="2"/></build></model>`);
  const print = await work({ do: 'read', bytes: await box.generateAsync({ type: 'uint8array' }), file: 'part.3mf' }, none);
  assert.deepEqual([print.info!.triangles, print.info!.size!.map((v) => Math.round(v * 1000)), print.info!.parts[0]!.name, print.info!.materials[0]!.color], [24, [20, 50, 20], 'Cube & lid', '#ff0000'], 'z up in millimetres becomes y up in metres');
  assert.equal(print.info!.joined!.groups.length, 2);
});

test('a 3D file only its own program opens is answered with how to get one that is read', async () => {
  for (const name of ['chair.fbx', 'chair.blend', 'chair.STEP', 'chair.usdz']) assert.equal(isChatAttachment(file(name, 'x')), true, name);
  const [sent] = await readyToSend([file('chair.blend', 'BLENDER')]);
  assert.match(Buffer.from(sent!.url.split(',')[1]!, 'base64').toString('utf8'), /was not read.*Export, glTF 2\.0/);
});
