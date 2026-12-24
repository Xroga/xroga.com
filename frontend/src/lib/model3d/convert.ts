/** Reads PLY and 3MF, and writes shapes of any kind as GLB, the one form apps load everywhere. */
import { saveModel, type OpenModel } from './glb';
import { ModelFileError, type Json } from './modelFile';

export interface Shape { name: string; positions: Float32Array; index?: Uint32Array; /** Red, green, blue and cover of each corner, 0 to 255. */ colors?: Uint8Array; /** One colour for the whole shape, as #rrggbb. */ paint?: string; /** Where it stands: a column-wise 4 × 4 table. */ at?: number[]; normals?: Float32Array; /** Where a picture lies on it. */ uv?: Float32Array; picture?: { bytes: Uint8Array; mime: string }; /** The name of its material. */ look?: string; /** How much it hides what is behind, 0 to 1. */ cover?: number }

/** Shapes as one GLB. `turn` places everything: 3D printing files count in millimetres and call z up. */
export function toGlb(shapes: readonly Shape[], turn?: number[]): Uint8Array {
  const model: OpenModel = { json: { asset: { version: '2.0', generator: 'Xroga' } }, views: [], blocks: [] }, accessors: Json[] = [], meshes: Json[] = [], materials: Json[] = [], nodes: Json[] = [], known = new Map<Float32Array, { attributes: Record<string, number>; indices: Json; meshes: Map<string, number> }>(), paints = new Map<string, number>();
  const put = (data: ArrayBufferView, said: Json, target: number) => { model.views.push({ target }); model.blocks.push(new Uint8Array(data.buffer as ArrayBuffer, data.byteOffset, data.byteLength)); return accessors.push({ ...said, bufferView: model.blocks.length - 1 }) - 1; };
  const light = (hex: string) => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const images: Json[] = [], textures: Json[] = [], drawnAs = new Map<Uint8Array, number>();
  const picture = ({ bytes, mime }: { bytes: Uint8Array; mime: string }) => { if (!drawnAs.has(bytes)) { model.views.push({}); model.blocks.push(bytes); images.push({ mimeType: mime, bufferView: model.blocks.length - 1 }); drawnAs.set(bytes, textures.push({ source: images.length - 1 }) - 1); } return drawnAs.get(bytes)!; };
  for (const shape of shapes) {
    const paint = shape.paint ?? '#b9bcc2', drawn = shape.uv && shape.picture, looks = `${shape.look ?? ''}|${paint}|${shape.cover ?? 1}|${drawn ? picture(drawn) : ''}`;
    let held = known.get(shape.positions);
    if (!held) {
      const count = shape.positions.length / 3, min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
      shape.positions.forEach((v, i) => { min[i % 3] = Math.min(min[i % 3]!, v); max[i % 3] = Math.max(max[i % 3]!, v); });
      const attributes: Record<string, number> = { POSITION: put(shape.positions, { componentType: 5126, count, type: 'VEC3', min, max }, 34962) };
      if (shape.normals) attributes.NORMAL = put(shape.normals, { componentType: 5126, count, type: 'VEC3' }, 34962);
      if (shape.uv) attributes.TEXCOORD_0 = put(shape.uv, { componentType: 5126, count, type: 'VEC2' }, 34962);
      if (shape.colors) attributes.COLOR_0 = put(shape.colors, { componentType: 5121, normalized: true, count, type: 'VEC4' }, 34962);
      const index = shape.index && (count < 65_535 ? Uint16Array.from(shape.index) : shape.index);
      known.set(shape.positions, held = { attributes, indices: index ? { indices: put(index, { componentType: count < 65_535 ? 5123 : 5125, count: index.length, type: 'SCALAR' }, 34963) } : {}, meshes: new Map() });
    }
    if (!paints.has(looks)) paints.set(looks, materials.push({ name: shape.look ?? `Colour ${paint}`, ...(shape.cover !== undefined ? { alphaMode: 'BLEND' } : {}), pbrMetallicRoughness: { ...(drawn ? { baseColorTexture: { index: picture(drawn) } } : {}), baseColorFactor: [...(shape.colors ? [1, 1, 1] : light(paint)), shape.cover ?? 1], metallicFactor: 0, roughnessFactor: 0.7 }, doubleSided: true }) - 1);
    // The same shape in another colour is stored once and painted twice.
    let mesh = held.meshes.get(looks);
    if (mesh === undefined) held.meshes.set(looks, mesh = meshes.push({ name: shape.name, primitives: [{ attributes: held.attributes, material: paints.get(looks), ...held.indices }] }) - 1);
    nodes.push({ name: shape.name, mesh, ...(shape.at ? { matrix: shape.at } : {}) });
  }
  const roots = turn ? [nodes.push({ name: 'Model', matrix: turn, children: nodes.map((_, i) => i) }) - 1] : nodes.map((_, i) => i);
  Object.assign(model.json, { scene: 0, scenes: [{ nodes: roots }], nodes, meshes, materials, accessors, ...(images.length ? { images, textures } : {}) });
  return saveModel(model);
}

const READ: Record<string, [number, (v: DataView, at: number, little: boolean) => number]> = {
  char: [1, (v, i) => v.getInt8(i)], uchar: [1, (v, i) => v.getUint8(i)], short: [2, (v, i, l) => v.getInt16(i, l)], ushort: [2, (v, i, l) => v.getUint16(i, l)],
  int: [4, (v, i, l) => v.getInt32(i, l)], uint: [4, (v, i, l) => v.getUint32(i, l)], float: [4, (v, i, l) => v.getFloat32(i, l)], double: [8, (v, i, l) => v.getFloat64(i, l)],
};
const SAME: Record<string, string> = { int8: 'char', uint8: 'uchar', int16: 'short', uint16: 'ushort', int32: 'int', uint32: 'uint', float32: 'float', float64: 'double' };

export function readPly(bytes: Uint8Array): Shape[] {
  const top = new TextDecoder('latin1').decode(bytes.subarray(0, 20_000)), end = /end_header\r?\n/.exec(top);
  if (!/^ply\r?\n/.test(top) || !end) throw new ModelFileError('it is not a PLY file, whatever its name says');
  const form = /^format\s+(\S+)/m.exec(top)?.[1], elements: Array<{ name: string; count: number; fields: Array<{ name: string; type: string; list?: string }> }> = [];
  for (const line of top.slice(0, end.index).split(/\r?\n/)) {
    const [word, a, b, c, d] = line.trim().split(/\s+/);
    if (word === 'element') elements.push({ name: a!, count: Number(b), fields: [] });
    else if (word === 'property') elements[elements.length - 1]?.fields.push(a === 'list' ? { name: d!, type: SAME[c!] ?? c!, list: SAME[b!] ?? b! } : { name: b!, type: SAME[a!] ?? a! });
  }
  const start = end.index + end[0].length, text = form === 'ascii' ? new TextDecoder().decode(bytes.subarray(start)).split(/\s+/).filter(Boolean) : undefined, little = form !== 'binary_big_endian', view = new DataView(bytes.buffer, bytes.byteOffset + start, bytes.length - start);
  let at = 0;
  const next = (type: string): number => {
    if (text) { if (at >= text.length) throw new ModelFileError('the file is cut short: it holds less than it says'); return Number(text[at++]); }
    const kind = READ[type];
    if (!kind) throw new ModelFileError(`it uses a kind of number that is not known: ${type}`);
    if (at + kind[0] > view.byteLength) throw new ModelFileError('the file is cut short: it holds less than it says');
    const value = kind[1](view, at, little);
    at += kind[0];
    return value;
  };
  let positions = new Float32Array(), colors: Uint8Array | undefined;
  const index: number[] = [];
  for (const element of elements) {
    const where = element.fields.map((field) => ['x', 'y', 'z'].indexOf(field.name)), tint = element.fields.map((field) => ['red', 'green', 'blue', 'alpha'].indexOf(field.name.replace(/^diffuse_/, '')));
    // A count that the file cannot hold is damage, and must not take the computer's memory.
    if (!(element.count >= 0) || element.count * Math.max(1, element.fields.length) > (text ? text.length : view.byteLength)) throw new ModelFileError('the file is cut short: it holds less than it says');
    if (element.name === 'vertex') { positions = new Float32Array(element.count * 3); if (tint.includes(0)) colors = new Uint8Array(element.count * 4).fill(255); }
    for (let row = 0; row < element.count; row += 1) element.fields.forEach((field, f) => {
      if (field.list) {
        const many = next(field.list), corners: number[] = [];
        for (let i = 0; i < many; i += 1) corners.push(next(field.type));
        if (element.name === 'face' && /^vertex_ind/.test(field.name)) for (let i = 2; i < many; i += 1) index.push(corners[0]!, corners[i - 1]!, corners[i]!);
        return;
      }
      const value = next(field.type);
      if (element.name !== 'vertex') return;
      if (where[f]! >= 0) positions[row * 3 + where[f]!] = value;
      else if (tint[f]! >= 0) colors![row * 4 + tint[f]!] = /float|double/.test(field.type) ? Math.round(value * 255) : value;
    });
  }
  if (!index.length) throw new ModelFileError('it holds only points and no surfaces: it is a point cloud, and an app needs a surface. Programs such as MeshLab can make one from the points');
  if (index.some((v) => !(v >= 0 && v < positions.length / 3))) throw new ModelFileError('it has faces that point at corners it does not have');
  return [{ name: 'model', positions, index: Uint32Array.from(index), ...(colors ? { colors } : {}) }];
}

const attribute = (tag: string, name: string) => new RegExp(`(?:^|\\s)${name}\\s*=\\s*["']([^"']*)["']`).exec(tag)?.[1];
const UNIT: Record<string, number> = { micron: 1e-6, millimeter: 1e-3, centimeter: 1e-2, inch: 0.0254, foot: 0.3048, meter: 1 };
const plain = (text: string) => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** The shapes of a 3MF, the file 3D printing programs save, in metres with y up. */
export async function read3mf(bytes: Uint8Array): Promise<Uint8Array> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(bytes).catch(() => { throw new ModelFileError('it is not a 3MF file, or it is damaged'); });
  const files = Object.keys(zip.files).filter((name) => /\.model$/i.test(name));
  const main = files.find((name) => /^\/?3D\/3dmodel\.model$/i.test(name)) ?? files[0];
  if (!main) throw new ModelFileError('it holds no 3D model');
  interface Thing { name: string; shape?: Shape; parts: Array<{ id: string; file: string; at: number[] }> }
  const things = new Map<string, Thing>(), out: Shape[] = [];
  const table = (text?: string) => { const v = text?.trim().split(/\s+/).map(Number); return v?.length === 12 && v.every(Number.isFinite) ? [v[0]!, v[1]!, v[2]!, 0, v[3]!, v[4]!, v[5]!, 0, v[6]!, v[7]!, v[8]!, 0, v[9]!, v[10]!, v[11]!, 1] : [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; };
  const times = (a: number[], b: number[]) => Array.from({ length: 16 }, (_, i) => { const c = i >> 2, r = i & 3; return a[r]! * b[c * 4]! + a[4 + r]! * b[c * 4 + 1]! + a[8 + r]! * b[c * 4 + 2]! + a[12 + r]! * b[c * 4 + 3]!; });
  const texts = new Map<string, string>();
  let total = 0;
  for (const name of files) { const text = await zip.file(name)!.async('string'); total += text.length; if (total > 400_000_000) throw new ModelFileError('it is too large to read here'); texts.set(name.replace(/^\//, ''), text); }
  for (const [file, text] of texts) {
    const paints = new Map(Array.from(text.matchAll(/<(?:\w+:)?basematerials\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?basematerials>/g), (match) => [attribute(match[1]!, 'id'), Array.from(match[2]!.matchAll(/<(?:\w+:)?base\b([^>]*)>/g), (one) => /^#[0-9a-f]{6}/i.exec(attribute(one[1]!, 'displaycolor') ?? '')?.[0].toLowerCase())]));
    for (const match of text.matchAll(/<(?:\w+:)?object\b([^>]*)>([\s\S]*?)<\/(?:\w+:)?object>/g)) {
      const id = attribute(match[1]!, 'id')!, body = match[2]!, thing: Thing = { name: plain(attribute(match[1]!, 'name') ?? '') || `part ${id}`, parts: [] };
      const points: number[] = [], index: number[] = [];
      for (const one of body.matchAll(/<(?:\w+:)?vertex\b([^>]*)>/g)) points.push(Number(attribute(one[1]!, 'x')), Number(attribute(one[1]!, 'y')), Number(attribute(one[1]!, 'z')));
      for (const one of body.matchAll(/<(?:\w+:)?triangle\b([^>]*)>/g)) index.push(Number(attribute(one[1]!, 'v1')), Number(attribute(one[1]!, 'v2')), Number(attribute(one[1]!, 'v3')));
      if (index.some((v) => !(v >= 0 && v < points.length / 3)) || points.some((v) => !Number.isFinite(v))) throw new ModelFileError(`“${thing.name}” is damaged: its faces point at corners it does not have`);
      if (index.length) thing.shape = { name: thing.name, positions: Float32Array.from(points), index: Uint32Array.from(index), paint: paints.get(attribute(match[1]!, 'pid'))?.[Number(attribute(match[1]!, 'pindex') ?? 0)] };
      for (const one of body.matchAll(/<(?:\w+:)?component\b([^>]*)>/g)) thing.parts.push({ id: attribute(one[1]!, 'objectid')!, file: (attribute(one[1]!, '(?:\\w+:)?path') ?? file).replace(/^\//, ''), at: table(attribute(one[1]!, 'transform')) });
      things.set(`${file} ${id}`, thing);
    }
  }
  const place = (file: string, id: string, above: number[], depth: number) => {
    const thing = things.get(`${file} ${id}`);
    if (!thing || depth > 20 || out.length > 5_000) return;
    if (thing.shape) out.push({ ...thing.shape, at: above });
    for (const part of thing.parts) place(part.file, part.id, times(above, part.at), depth + 1);
  };
  const first = main.replace(/^\//, ''), text = texts.get(first)!;
  for (const one of text.matchAll(/<(?:\w+:)?item\b([^>]*)>/g)) place((attribute(one[1]!, '(?:\\w+:)?path') ?? first).replace(/^\//, ''), attribute(one[1]!, 'objectid')!, table(attribute(one[1]!, 'transform')), 0);
  const u = UNIT[attribute(/<(?:\w+:)?model\b([^>]*)>/.exec(text)?.[1] ?? '', 'unit') ?? 'millimeter'] ?? 1e-3;
  return toGlb(out, [u, 0, 0, 0, 0, 0, -u, 0, 0, u, 0, 0, 0, 0, 0, 1]);
}
