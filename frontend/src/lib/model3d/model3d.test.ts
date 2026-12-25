import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { isChatAttachment, readyToSend } from '../chatUploads';
import { staticProblems } from '../browserBuilder/guards';
import { withoutRows } from '../browserBuilder/modelSteps';
import { XROGA_3D } from '../browserBuilder/helpers3d';
import { readAttachedModel } from './attached';
import { withSmallerPictures } from './fit';
import { describeModel, openGlb, readModel } from './modelFile';
import { withModels } from './modelModule';
import { touching } from './touching';

// Node has no FileReader; the browser's turns a file into a data address.
globalThis.FileReader ??= class { result = ''; onload?: () => void; readAsDataURL(file: Blob) { void file.arrayBuffer().then((bytes) => { this.result = `data:${file.type};base64,${Buffer.from(bytes).toString('base64')}`; this.onload?.(); }); } } as unknown as typeof FileReader;

const FACES = [[0, 1, 3, 2], [4, 6, 7, 5], [0, 4, 5, 1], [2, 3, 7, 6], [0, 2, 6, 4], [1, 5, 7, 3]].flatMap(([a, b, c, d]) => [a!, b!, c!, a!, c!, d!]);
type Box = { name: string; at: [number, number, number]; size: [number, number, number]; material?: number };
const corners = (size: number[]) => Array.from({ length: 8 }, (_, i) => [(i & 1 ? 0.5 : -0.5) * size[0]!, (i & 2 ? 0.5 : -0.5) * size[1]!, (i & 4 ? 0.5 : -0.5) * size[2]!]).flat();
const solid = (box: Box) => ({ name: box.name, positions: corners(box.size).map((value, i) => value + box.at[i % 3]!), index: FACES });

/** A GLB as a 3D program writes it: one shape per part, each placed by its node. */
function glb(boxes: Box[], more: Record<string, unknown> = {}, picture?: Uint8Array): Uint8Array {
  const parts: Uint8Array[] = [], views: object[] = [], accessors: object[] = [];
  let at = 0;
  const put = (bytes: Uint8Array) => { views.push({ buffer: 0, byteOffset: at, byteLength: bytes.length }); parts.push(bytes); at += Math.ceil(bytes.length / 4) * 4; return views.length - 1; };
  const meshes = boxes.map((box) => {
    accessors.push({ bufferView: put(new Uint8Array(Float32Array.from(corners(box.size)).buffer)), componentType: 5126, count: 8, type: 'VEC3' }, { bufferView: put(new Uint8Array(Uint16Array.from(FACES).buffer)), componentType: 5123, count: 36, type: 'SCALAR' });
    return { name: `${box.name} mesh`, primitives: [{ attributes: { POSITION: accessors.length - 2 }, indices: accessors.length - 1, material: box.material ?? 0 }] };
  });
  const images = picture ? [{ name: 'wood', mimeType: 'image/png', bufferView: put(picture) }] : undefined;
  const json = { asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: boxes.map((_, i) => i) }], nodes: boxes.map((box, i) => ({ name: box.name, mesh: i, translation: box.at })), meshes, accessors, bufferViews: views, buffers: [{ byteLength: at }], materials: [{ name: 'Oak wood', pbrMetallicRoughness: { baseColorFactor: [1, 0, 0, 1] } }], ...(images ? { images } : {}), ...more };
  const text = new TextEncoder().encode(JSON.stringify(json)), room = Math.ceil(text.length / 4) * 4, out = new Uint8Array(28 + room + at), view = new DataView(out.buffer);
  [0x46546c67, 2, out.length, room, 0x4e4f534a].forEach((value, i) => view.setUint32(i * 4, value, true));
  out.fill(32, 20, 20 + room).set(text, 20);
  view.setUint32(20 + room, at, true); view.setUint32(24 + room, 0x004e4942, true);
  let from = 28 + room;
  for (const part of parts) { out.set(part, from); from += Math.ceil(part.length / 4) * 4; }
  return out;
}
const legs = [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]].map(([x, z], i): Box => ({ name: `Leg ${i + 1}`, at: [x!, 0.2, z!], size: [0.04, 0.4, 0.04] }));
const chair = (seat = 0.42): Box[] => [{ name: 'Seat', at: [0, seat, 0], size: [0.5, 0.04, 0.5] }, ...legs];
const file = (name: string, bytes: Uint8Array) => new File([bytes as BlobPart], name);

test('a sound model is measured and every joint is found to touch', () => {
  const info = readModel(glb(chair()), 'chair.glb');
  assert.deepEqual(info.problems, []);
  assert.equal(info.triangles, 60);
  assert.deepEqual(info.size!.map((value) => +value.toFixed(3)), [0.5, 0.44, 0.5]);
  assert.equal(info.joined!.groups.length, 1);
  const said = describeModel(info);
  assert.match(said, /Every part touches the rest/);
  assert.match(said, /Leg 1 \(loaded as Leg_1\)/);
  assert.match(said, /Oak wood #ff0000/);
});

test('a seat 20 mm above its legs is found, with the move that mends it', () => {
  const said = describeModel(readModel(glb(chair(0.44)), 'chair.glb'));
  assert.match(said, /“Leg 1”: 2 cm from “Seat”; moving it by 0, 20, 0 mm/);
  assert.doesNotMatch(said, /Every part touches/);
});

test('surfaces decide, not boxes: a ball in the corner of an L shape does not touch it', () => {
  const upright = solid({ name: 'Upright', at: [0, 0.5, 0], size: [0.1, 1, 0.1] }), foot = solid({ name: 'Foot', at: [0.5, 0.05, 0], size: [1, 0.1, 0.1] });
  const bracket = { name: 'Bracket', positions: [...upright.positions, ...foot.positions], index: [...FACES, ...FACES.map((i) => i + 8)] };
  const found = touching([bracket, solid({ name: 'Ball', at: [0.6, 0.6, 0], size: [0.1, 0.1, 0.1] })]);
  assert.equal(found.groups.length, 2);
  assert.equal(found.groups[1]!.stands, false);
  assert.ok(Math.abs(found.groups[1]!.gap! - 0.45) < 1e-6);
});

test('a slanted part is measured at its surface, and one through another touches', () => {
  const beam = { name: 'Beam', positions: [0, 0, 0, 1, 1, 0, 1, 1, 0.1], index: [0, 1, 2] };
  assert.equal(touching([beam, solid({ name: 'Post', at: [0.5, 0.5, 0.02], size: [0.02, 0.02, 0.2] })]).groups.length, 1);
  assert.equal(touching([beam, solid({ name: 'Post', at: [0.8, 0.2, 0], size: [0.02, 0.02, 0.2] })]).groups.length, 2);
});

test('named joints are checked even when something else holds both parts', () => {
  const parts = [solid({ name: 'Seat', at: [0, 0.4, 0], size: [0.5, 0.04, 0.5] }), solid({ name: 'Post', at: [0, 0.65, 0.2], size: [0.04, 0.42, 0.04] }), solid({ name: 'Side', at: [0.1, 0.6, 0.2], size: [0.2, 0.5, 0.02] })];
  const found = touching(parts, { joints: [['Post', 'Seat'], ['Side', 'Seat'], ['Arm', 'Seat']] });
  assert.equal(found.groups.length, 1);
  assert.deepEqual(found.joints.map((joint) => [joint.touches, joint.missing]), [[false, undefined], [true, undefined], [false, 'Arm']]);
  assert.ok(Math.abs(found.joints[0]!.gap! - 0.02) < 1e-6);
  assert.equal(found.close[0]?.a === 'Seat' || found.close[0]?.b === 'Seat', true);
});

test('an eye inside a closed head belongs to it; separate things on the ground are not called broken', () => {
  assert.equal(touching([solid({ name: 'Head', at: [0, 0, 0], size: [1, 1, 1] }), solid({ name: 'Eye', at: [0.2, 0.2, 0.2], size: [0.1, 0.1, 0.1] })]).groups.length, 1);
  const scene = readModel(glb([{ name: 'House', at: [0, 1, 0], size: [2, 2, 2] }, { name: 'Tree', at: [4, 0.5, 0], size: [0.3, 1, 0.3] }]), 'scene.glb');
  assert.match(describeModel(scene), /right for separate objects in a scene/);
  assert.doesNotMatch(describeModel(scene), /floats/);
});

test('when there is no time to compare everything, nothing is claimed', () => {
  const many = Array.from({ length: 300 }, (_, i) => solid({ name: `P${i}`, at: [i * 0.1, 0, 0], size: [0.2, 0.2, 0.2] }));
  const found = touching(many, { ms: -1 });
  assert.equal(found.complete, false);
  assert.deepEqual(found.groups, []);
  const info = readModel(glb(chair(0.44)), 'chair.glb', -1);
  assert.match(describeModel(info), /is not known/);
  assert.doesNotMatch(describeModel(info), /floats|touches the rest/);
});

test('damaged and mistaken files are named for what they are', async () => {
  const whole = glb(chair());
  assert.match(readModel(whole.subarray(0, whole.length - 200), 'chair.glb').problems.join(' '), /cut short: 200 bytes/);
  assert.match(await readAttachedModel(file('chair.glb', whole.subarray(0, 60))), /could not be read: the file is cut short/);
  assert.match(await readAttachedModel(file('chair.glb', new TextEncoder().encode('<html>not a model at all</html>'))), /not a GLB file/);
  assert.match(await readAttachedModel(file('chair.gltf', new TextEncoder().encode('{"asset":'))), /damaged or cut short/);
  assert.match(readModel(glb([]), 'empty.glb').problems.join(' '), /no shapes/);
  assert.match(readModel(glb(chair().map((box) => ({ ...box, at: box.at.map((v) => v * 10_000) as Box['at'], size: box.size.map((v) => v * 10_000) as Box['size'] }))), 'big.glb').problems.join(' '), /another unit/);
  const outside = JSON.stringify({ asset: { version: '2.0' }, buffers: [{ uri: 'chair.bin', byteLength: 10 }], images: [{ uri: 'wood.png' }], meshes: [], nodes: [] });
  assert.match(readModel(new TextEncoder().encode(outside), 'chair.gltf').problems.join(' '), /2 more files that are not in it: chair\.bin, wood\.png/);
  const loop = JSON.stringify({ asset: { version: '2.0' }, scenes: [{ nodes: [0] }], nodes: [{ children: [0] }] });
  assert.match(readModel(new TextEncoder().encode(loop), 'loop.gltf').problems.join(' '), /listed under itself/);
});

test('STL and OBJ files are measured too', () => {
  const box = solid({ name: 'Cube', at: [0, 0, 0], size: [2, 2, 2] });
  const obj = `o Cube\n${Array.from({ length: 8 }, (_, i) => `v ${box.positions.slice(i * 3, i * 3 + 3).join(' ')}`).join('\n')}\n${Array.from({ length: 12 }, (_, i) => `f ${box.index.slice(i * 3, i * 3 + 3).map((at) => at + 1).join(' ')}`).join('\n')}`;
  assert.deepEqual([readModel(new TextEncoder().encode(obj), 'c.obj').triangles, readModel(new TextEncoder().encode(obj), 'c.obj').joined!.groups.length], [12, 1]);
  const stl = new Uint8Array(84 + 50 * 12), view = new DataView(stl.buffer);
  view.setUint32(80, 12, true);
  box.index.forEach((at, i) => [0, 1, 2].forEach((k) => view.setFloat32(84 + Math.floor(i / 3) * 50 + 12 + (i % 3) * 12 + k * 4, box.positions[at * 3 + k]!, true)));
  assert.deepEqual(readModel(stl, 'c.stl').size, [2, 2, 2]);
  assert.throws(() => readModel(stl.subarray(0, 300), 'c.stl'), /cut short/);
});

test('an attached model travels as its description and becomes a module of the build that asks for it', async () => {
  const model = file('My Chair.glb', glb(chair()));
  assert.equal(isChatAttachment(model), true);
  const [sent] = await readyToSend([model]);
  const words = Buffer.from(sent!.url.split(',')[1]!, 'base64').toString('utf8');
  assert.match(words, /5 parts, 60 triangles/);
  assert.match(words, /from '\.\/xroga-model-my-chair\.js'/);
  const built = withModels({ 'index.html': '<script type="module" src="script.js"></script>', 'script.js': "import { loadModel } from './xroga-model-my-chair.js';" });
  const made = built['xroga-model-my-chair.js']!;
  const loaded = await import(`data:text/javascript;base64,${Buffer.from(made).toString('base64')}`) as { loadModel: () => Promise<ArrayBuffer>; parts: string[]; materials: string[] };
  assert.deepEqual(new Uint8Array(await loaded.loadModel()), new Uint8Array(await model.arrayBuffer()));
  assert.deepEqual(loaded.parts, ['Seat', 'Leg_1', 'Leg_2', 'Leg_3', 'Leg_4']);
  // Later requests carry one line of it, never the model.
  assert.ok(withoutRows(built)['xroga-model-my-chair.js']!.length < 500);
  assert.equal(withModels({ 'a.js': "import './xroga-model-other.js'" })['xroga-model-other.js'], undefined);
});

test('a name the model does not have is a problem to mend, and its real names are given', async () => {
  await readAttachedModel(file('stool.glb', glb(chair())));
  const app = (code: string) => withModels({ 'script.js': `import { loadModel } from './xroga-model-stool.js';\n${code}` });
  assert.match(staticProblems(app("model.getObjectByName('Leg 1').visible = false;")).join(' '), /part “Leg 1”, which it does not have\. Its parts are: Seat, Leg_1/);
  assert.deepEqual(staticProblems(app("model.getObjectByName('Leg_1'); model.getObjectByName('Leg_1_mesh_1'); const lamp = new Group(); lamp.name = 'Lamp'; scene.getObjectByName('Lamp');")), []);
  const react = (code: string) => withModels({ 'src/Stool.tsx': `import { modelUrl } from './xroga-model-stool';\nconst { nodes, materials } = useGLTF(url);\n${code}` });
  assert.match(staticProblems(react("materials['Oak'].color.set(c)")).join(' '), /material “Oak”.*Oak wood/);
  assert.deepEqual(staticProblems(react("materials['Oak wood'].color.set(c); nodes.Seat.geometry")), []);
});

test('pictures are made smaller and the shapes stay as they were', async () => {
  const picture = new Uint8Array(5_001).fill(7), model = glb(chair(), {}, picture);
  const smaller = (await withSmallerPictures(model, 512, async () => ({ bytes: new Uint8Array(101).fill(9), type: 'image/jpeg' })))!;
  assert.ok(smaller.length < model.length - 4_800);
  assert.equal(new DataView(smaller.buffer).getUint32(8, true), smaller.length);
  const before = readModel(model, 'a.glb'), after = readModel(smaller, 'a.glb');
  assert.deepEqual([after.parts, after.size, after.problems], [before.parts, before.size, []]);
  assert.equal(after.textures[0]!.bytes, 101);
  assert.equal(await withSmallerPictures(glb(chair()), 512, async () => undefined), undefined);
  assert.ok(openGlb(smaller).binary);
});

test('apps built here check their models with the same code', () => {
  const own = readFileSync(new URL('./touching.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(XROGA_3D.body.replace(/\r\n/g, '\n').includes(own.slice(own.indexOf('export function')).replace('export function', 'function').trim()));
});
