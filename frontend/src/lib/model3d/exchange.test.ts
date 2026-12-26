import assert from 'node:assert/strict';
import { test } from 'node:test';
import { deflateSync } from 'node:zlib';
import { work } from './aside';
import { OTHER_MODEL, MODEL_FILE } from './kinds';
import { describeModel, readModel } from './modelFile';
import { buildShape } from './shape.js';
import { toUsdzFile } from './shapeFiles.js';
import { readUsd, readVox } from './voxUsd';
import { cutFace } from './table';

const picture = async () => { throw new Error('no pictures here'); };
const read = async (text: string | Uint8Array, file: string) => { const told = await work({ do: 'read', bytes: typeof text === 'string' ? new TextEncoder().encode(text) : text, file }, picture); return { info: told.info!, plain: told.plain! }; };
const near = (got: readonly number[] | undefined, want: readonly number[]) => want.forEach((v, i) => assert.ok(Math.abs(got![i]! - v) < 1e-4, `${got} is not ${want}`));

/** A small FBX writer, so that both forms can be read back. A list is stored packed or plain. */
type Row = [string, unknown[], Row[]?];
function binary(rows: Row[], version = 7400): Uint8Array {
  const wide = version >= 7500, long = (n: number) => { const b = Buffer.alloc(wide ? 8 : 4); if (wide) b.writeBigUInt64LE(BigInt(n)); else b.writeUInt32LE(n); return b; }, u32 = (n: number) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
  const value = (v: unknown): Buffer => {
    if (typeof v === 'string') return Buffer.concat([Buffer.from('S'), u32(Buffer.byteLength(v)), Buffer.from(v)]);
    if (typeof v === 'bigint') { const b = Buffer.alloc(9); b.write('L'); b.writeBigInt64LE(v, 1); return b; }
    if (typeof v === 'number') { const b = Buffer.alloc(9); b.write('D'); b.writeDoubleLE(v, 1); return b; }
    if (v instanceof Uint8Array) return Buffer.concat([Buffer.from('R'), u32(v.length), v]);
    const whole = v instanceof Int32Array, raw = Buffer.from((v as Float64Array).buffer), body = raw.length > 80 ? deflateSync(raw) : raw;
    return Buffer.concat([Buffer.from(whole ? 'i' : 'd'), u32((v as Float64Array).length), u32(raw.length > 80 ? 1 : 0), u32(body.length), body]);
  };
  const node = ([name, values, inside = []]: Row, at: number): Buffer => {
    const body = Buffer.concat(values.map(value)), head = (wide ? 24 : 12) + 1 + name.length, parts: Buffer[] = [];
    let end = at + head + body.length;
    for (const one of inside) { const made = node(one, end); parts.push(made); end += made.length; }
    if (inside.length) { parts.push(Buffer.alloc(wide ? 25 : 13)); end += wide ? 25 : 13; }
    return Buffer.concat([long(end), long(values.length), long(body.length), Buffer.from([name.length]), Buffer.from(name), body, ...parts]);
  };
  const out = [Buffer.concat([Buffer.from('Kaydara FBX Binary  \0\x1a\0', 'latin1'), u32(version)])];
  for (const row of rows) out.push(node(row, out.reduce((n, b) => n + b.length, 0)));
  return new Uint8Array(Buffer.concat([...out, Buffer.alloc(25)]));
}
const say = (name: string, ...v: unknown[]): Row => ['P', [name, '', '', 'A', ...v]];
const PNG = new Uint8Array(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
/** A box 200 × 100 × 60 cm in two materials, turned and moved inside a group. */
const X = [0, 200], Y = [0, 100], Z = [0, 60], corners = Z.flatMap((z) => Y.flatMap((y) => X.flatMap((x) => [x, y, z])));
const faces = [0, 2, 3, ~1, 4, 5, 7, ~6, 0, 1, 5, ~4, 2, 6, 7, ~3, 0, 4, 6, ~2, 1, 3, 7, ~5];
const table = (extra: Row[] = []): Row[] => [
  ['GlobalSettings', [], [['Properties70', [], [say('UpAxis', 1), say('UpAxisSign', 1), say('UnitScaleFactor', 1)]]]],
  ['Objects', [], [
    ['Geometry', [1n, '\0\x01Geometry', 'Mesh'], [['Vertices', [Float64Array.from(corners)]], ['PolygonVertexIndex', [Int32Array.from(faces)]], ['LayerElementMaterial', [0], [['MappingInformationType', ['ByPolygon']], ['ReferenceInformationType', ['IndexToDirect']], ['Materials', [Int32Array.from([0, 0, 0, 1, 0, 0])]]]],
      ['LayerElementUV', [0], [['MappingInformationType', ['ByPolygonVertex']], ['ReferenceInformationType', ['IndexToDirect']], ['UV', [Float64Array.from([0, 0, 1, 0, 1, 1, 0, 1])]], ['UVIndex', [Int32Array.from(faces.map((_, i) => i % 4))]]]]]],
    ['Model', [2n, 'Top\0\x01Model', 'Mesh'], [['Properties70', [], [say('Lcl Rotation', 0, 0, 90), say('Lcl Translation', 100, 0, 0)]]]],
    ['Model', [3n, 'Desk\0\x01Model', 'Null'], [['Properties70', [], [say('Lcl Scaling', 2, 2, 2)]]]],
    ['Material', [4n, 'Oak\0\x01Material', ''], [['Properties70', [], [say('DiffuseColor', 1, 0, 0)]]]],
    ['Material', [5n, 'Print\0\x01Material', ''], [['Properties70', [], [say('DiffuseColor', 0.2, 0.2, 0.2)]]]],
    ['Texture', [6n, 'pic\0\x01Texture', '']], ['Video', [7n, 'pic\0\x01Video', 'Clip'], [['Content', [PNG]]]], ...extra]],
  ['Connections', [], ([['OO', 1n, 2n], ['OO', 2n, 3n], ['OO', 3n, 0n], ['OO', 4n, 2n], ['OO', 5n, 2n], ['OP', 6n, 5n, 'DiffuseColor'], ['OO', 7n, 6n]] as unknown[][]).map((c): Row => ['C', c])],
];

test('an FBX is read in both sizes of its binary form: places, sizes in metres, colours, a picture inside and names', async () => {
  for (const version of [7400, 7700]) {
    const { info, plain } = await read(binary(table(), version), 'desk.fbx');
    assert.equal(info.kind, 'fbx');
    near(info.size, [2, 4, 1.2]);
    assert.deepEqual([info.triangles, info.parts.map((part) => part.name), info.materials.map((one) => [one.name, Boolean(one.textured)]), info.textures.length, info.problems], [12, ['Top (Oak)', 'Top (Print)'], [['Oak', false], ['Print', true]], 1, []]);
    assert.equal(new DataView(plain.buffer, plain.byteOffset).getUint32(0, true), 0x46546c67);
    assert.match(describeModel(info), /2 m × 4 m × 1\.2 m/);
  }
});

test('movements, bones and pictures left behind are said, and the model still counts as whole', async () => {
  const away = table([['AnimationCurve', [9n, '\0\x01AnimCurve', '']]]);
  (away[1]![2] as Row[]).splice(6, 1);
  const { info } = await read(binary(away), 'desk.fbx');
  assert.match(info.problems.join(' '), /movements and bones were left out.*separate file and was left out/);
  assert.doesNotMatch(info.problems.join(' '), /missing|cut short|more files? that|holds no shapes/);
});

test('the text form of FBX is read too, with Z up', async () => {
  const text = `; FBX 7.4.0 project file\nFBXHeaderExtension:  {\n}\nGlobalSettings:  {\n Properties70:  {\n P: "UpAxis", "int", "Integer", "",2\n P: "UpAxisSign", "int", "Integer", "",1\n P: "UnitScaleFactor", "double", "Number", "",100\n }\n}\nObjects:  {\n Geometry: 140000000000001, "Geometry::", "Mesh" {\n  Vertices: *12 {\n   a: 0,0,0,2,0,0,2,1,0,\n0,1,3\n  }\n  PolygonVertexIndex: *4 {\n   a: 0,1,2,-4\n  }\n }\n Model: 140000000000002, "Model::Sail", "Mesh" {\n }\n}\nConnections:  {\n ;Geometry::, Model::Sail\n C: "OO",140000000000001,140000000000002\n C: "OO",140000000000002,0\n}\n`;
  const { info } = await read(text, 'sail.FBX');
  near(info.size, [2, 3, 1]);
  assert.deepEqual([info.parts[0]!.name, info.triangles], ['Sail', 2]);
});

test('a damaged or false file says so and never hangs', async () => {
  const whole = binary(table());
  await assert.rejects(read('hello', 'a.fbx'), /not an FBX file/);
  await assert.rejects(read(whole.subarray(0, whole.length >> 1), 'a.fbx'), /damaged or cut short/);
  for (let at = 30; at < whole.length; at += 37) { const bad = whole.slice(); bad[at] = 255; await read(bad, 'a.fbx').catch((error: Error) => assert.ok(error.message.length < 200, error.message)); }
  await assert.rejects(read('<html></html>', 'a.dae'), /not a Collada file/);
});

const dae = (body: string, scene: string, asset = '<unit meter="0.01"/><up_axis>Z_UP</up_axis>') => `<?xml version="1.0"?><COLLADA xmlns="x" version="1.4.1"><asset>${asset}</asset><library_effects><effect id="e"><profile_COMMON><technique sid="t"><lambert><diffuse><color>0 0.5 1 1</color></diffuse></lambert></technique></profile_COMMON></effect></library_effects><library_materials><material id="m" name="Blue &amp; bright"><instance_effect url="#e"/></material></library_materials><library_geometries><geometry id="g"><mesh><source id="p"><float_array id="pa" count="15">0 0 0 200 0 0 200 100 0 100 50 0 0 100 300</float_array><technique_common><accessor source="#pa" count="5" stride="3"/></technique_common></source><vertices id="v"><input semantic="POSITION" source="#p"/></vertices>${body}</mesh></geometry></library_geometries><library_visual_scenes><visual_scene id="s">${scene}</visual_scene></library_visual_scenes><scene><instance_visual_scene url="#s"/></scene></COLLADA>`;
const USE = '<instance_geometry url="#g"><bind_material><technique_common><instance_material symbol="sym" target="#m"/></technique_common></bind_material></instance_geometry>';

test('a Collada file is read: units, Z up, nested places, colours, and a face that bends inwards', async () => {
  const { info } = await read(dae('<polylist count="1" material="sym"><input semantic="VERTEX" source="#v" offset="0"/><vcount>5</vcount><p>0 1 2 3 4</p></polylist>', `<!-- two of them --><node name="Kite"><translate>0 0 100</translate><node name="Tail"><rotate>0 0 1 90</rotate>${USE}</node></node>`), 'kite.dae');
  near(info.size, [1, 3, 2]);
  assert.deepEqual([info.parts[0]!.name, info.triangles, info.materials.map((one) => one.name), info.problems], ['Tail', 3, ['Blue & bright'], []]);
});

test('a face is cut without covering the bay it leaves open', () => {
  const area = (points: number[][]) => cutFace(points).reduce((sum, three) => { const [a, b, c] = three.map((i) => points[i]!); return sum + Math.abs((b![0]! - a![0]!) * (c![1]! - a![1]!) - (b![1]! - a![1]!) * (c![0]! - a![0]!)) / 2; }, 0);
  assert.equal(area([[0, 0, 0], [4, 0, 0], [4, 4, 0], [2, 1, 0], [0, 4, 0]]), 10);
  assert.equal(area([[0, 4, 0], [2, 1, 0], [4, 4, 0], [4, 0, 0], [0, 0, 0]]), 10);
});

test('FBX and Collada count as models, and files that need another program still say how', () => {
  for (const name of ['a.fbx', 'B.DAE']) { assert.ok(MODEL_FILE.test(name)); assert.ok(!OTHER_MODEL.test(name)); }
  for (const name of ['a.vox', 'a.usdz', 'a.usda']) assert.ok(MODEL_FILE.test(name) && !OTHER_MODEL.test(name));
  for (const name of ['a.step', 'a.blend', 'a.usdc', 'a.3ds']) assert.ok(OTHER_MODEL.test(name));
});

test('a voxel model is read with only its outer faces and its colours', async () => {
  const chunk = (id: string, content: number[], children: number[] = []) => [...Buffer.from(id), ...Buffer.from(new Uint32Array([content.length, children.length]).buffer), ...content, ...children];
  const int = (...v: number[]) => [...Buffer.from(new Int32Array(v).buffer)];
  const rgba = new Array(1024).fill(0); rgba.splice(0, 4, 255, 0, 0, 255);
  const body = [...chunk('SIZE', int(2, 1, 1)), ...chunk('XYZI', [...int(2), 0, 0, 0, 1, 1, 0, 0, 1]), ...chunk('RGBA', rgba)];
  const file = Uint8Array.from([...Buffer.from('VOX '), ...int(150), ...chunk('MAIN', [], body)]);
  const { plain } = readVox(file), info = readModel(plain, 'model.glb');
  assert.equal(info.triangles, 20, 'the two faces between the cubes are left out'); assert.deepEqual(info.size!.map((v) => Math.round(v)), [2, 1, 1]);
  assert.throws(() => readVox(Uint8Array.from(Buffer.from('nothing at all, really nothing'))), /not a \.vox/);
});

test('what this program writes as USDZ is read back with the same size and triangles, and a binary USD says what to do', () => {
  const model = buildShape({ name: 'Cart', parts: [{ id: 'bed', shape: 'box', size: [200, 100, 20], color: '#cc3300' }, { id: 'wheel', shape: 'cylinder', r: 20, h: 10, at: [60, 60, -15], turn: [90, 0, 0] }] }, {}, 0.5);
  const { plain, left } = readUsd(toUsdzFile(model)), info = readModel(plain, 'model.glb');
  assert.deepEqual(left, []); assert.equal(info.triangles, model.triangles);
  const size = [...info.size!].sort((a, b) => a - b), wanted = model.size.map((v) => v / 1000).sort((a, b) => a - b); size.forEach((v, i) => assert.ok(Math.abs(v - wanted[i]!) < 0.002, `${size} ${wanted}`));
  assert.ok(info.parts.some((part) => part.name === 'bed'));
  assert.throws(() => readUsd(Uint8Array.from(Buffer.from('PXR-USDC........'))), /binary USD/);
  const plainText = '#usda 1.0\n(\n  upAxis = "Z"\n  metersPerUnit = 1\n)\ndef Xform "a"\n{\n  double3 xformOp:translate = (5, 0, 0)\n  uniform token[] xformOpOrder = ["xformOp:translate"]\n  def Mesh "tri"\n  {\n    int[] faceVertexCounts = [4]\n    int[] faceVertexIndices = [0, 1, 2, 3]\n    point3f[] points = [(0, 0, 0), (1, 0, 0), (1, 1, 0), (0, 1, 0)]\n  }\n}\n';
  const flat = readModel(readUsd(new TextEncoder().encode(plainText)).plain, 'model.glb'); assert.equal(flat.triangles, 2); assert.deepEqual(flat.size!.map((v) => Math.round(v * 1000) / 1000), [1, 0, 1]);
});

test('an attached voxel or USDZ model reaches the message with its measures', async () => {
  const { readAttachedModel } = await import('./attached');
  const usdz = toUsdzFile(buildShape({ name: 'Cart', parts: [{ id: 'bed', shape: 'box', size: [200, 100, 20] }] }, {}, 0.5));
  const said = await readAttachedModel(new File([usdz as BlobPart], 'cart.usdz'));
  assert.match(said, /cart\.usdz/); assert.match(said, /triangles/); assert.match(said, /bed/); assert.doesNotMatch(said, /was not read/);
});
