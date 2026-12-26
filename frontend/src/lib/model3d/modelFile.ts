/**
 * Reads an attached 3D model (glTF, GLB, STL or OBJ) on the reader's own computer: what it is made of, what is wrong
 * with the file, and whether its parts touch. Only this description travels with the message, never the model.
 */
import { touching, type Touching } from './touching';

export interface ModelPart { name: string; loaded: string; triangles: number; materials: string[]; size?: [number, number, number] }
export interface ModelInfo {
  file: string;
  kind: 'glb' | 'gltf' | 'stl' | 'obj' | 'ply' | '3mf' | 'fbx' | 'dae' | 'vox' | 'usdz';
  /** The compression its shapes came in, when they were unpacked to be measured. */
  unpacked?: string;
  parts: ModelPart[];
  /** Every name code can ask a loaded model for, parts with no shape of their own included. */
  names: string[];
  materials: Array<{ name: string; color?: string; textured: boolean }>;
  animations: Array<{ name: string; seconds: number }>;
  textures: Array<{ name: string; type: string; bytes?: number; size?: [number, number] }>;
  triangles: number;
  size?: [number, number, number];
  skinned: boolean;
  extensions: string[];
  /** Colour versions kept in the file itself. */
  versions?: string[];
  /** Faults of the file itself, in words. */
  problems: string[];
  /** Whether its geometry could be read, and so be measured. */
  measured: boolean;
  joined?: Touching;
}

/** Any object of a glTF file. A file may hold anything, so all but the nested objects is unknown until it is looked at. */
export interface Json {
  [key: string]: unknown;
  asset?: { version?: unknown; generator?: string };
  buffers?: Json[];
  max?: number[];
  attributes?: Record<string, unknown>;
  sparse?: Record<'count', unknown> & Partial<Record<'indices' | 'values', Json>>;
  pbrMetallicRoughness?: { baseColorFactor?: number[]; baseColorTexture?: unknown; metallicFactor?: number; roughnessFactor?: number; metallicRoughnessTexture?: unknown };
}
interface Geometry { name: string; positions: Float32Array; index?: Uint32Array }
/** One shape with what it looks like, for showing the model rather than measuring it. */
export interface Seen { name: string; positions: Float32Array; index: Uint32Array; uv?: Float32Array; colors?: Float32Array; /** Its material as the file describes it. */ material?: Json; picture?: { bytes: Uint8Array; mime: string } }

const WIDTH: Record<number, [bytes: number, read: (view: DataView, at: number) => number, most: number]> = {
  5120: [1, (v, i) => v.getInt8(i), 127], 5121: [1, (v, i) => v.getUint8(i), 255], 5122: [2, (v, i) => v.getInt16(i, true), 32767],
  5123: [2, (v, i) => v.getUint16(i, true), 65535], 5125: [4, (v, i) => v.getUint32(i, true), 4294967295], 5126: [4, (v, i) => v.getFloat32(i, true), 1],
};
const LANES: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
/** What three's loader turns a name into, so code written from this description finds the part. */
const loadedName = (name: string) => name.replace(/\s/g, '_').replace(/[[\].:/]/g, '');

export class ModelFileError extends Error {}

/** The parts of a GLB: its description, and the start of its binary block. */
export function openGlb(bytes: Uint8Array): { json: Json; binary?: Uint8Array; short: number } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 20 || view.getUint32(0, true) !== 0x46546c67) throw new ModelFileError('it is not a GLB file, whatever its name says');
  if (view.getUint32(4, true) !== 2) throw new ModelFileError(`it is glTF version ${view.getUint32(4, true)}, and only version 2 is read; export it again as glTF 2.0`);
  const said = view.getUint32(8, true);
  let json: Json | undefined, binary: Uint8Array | undefined;
  for (let at = 12; at + 8 <= bytes.length;) {
    const size = view.getUint32(at, true), kind = view.getUint32(at + 4, true), part = bytes.subarray(at + 8, Math.min(bytes.length, at + 8 + size));
    if (kind === 0x4e4f534a && !json) {
      if (part.length < size) throw new ModelFileError('the file is cut short: it ends inside its own description');
      json = JSON.parse(new TextDecoder().decode(part)) as Json;
    } else if (kind === 0x004e4942 && !binary) binary = part;
    at += 8 + size + ((4 - (size % 4)) % 4);
  }
  if (!json) throw new ModelFileError('the file holds no description of a model');
  return { json, binary, short: Math.max(0, said - bytes.length) };
}

export function dataUri(uri: string): Uint8Array | undefined {
  const found = /^data:[^,]*;base64,/.exec(uri);
  if (!found) return undefined;
  const text = atob(uri.slice(found[0].length)), out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) out[i] = text.charCodeAt(i);
  return out;
}

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const times = (a: number[], b: number[]) => Array.from({ length: 16 }, (_, i) => { const c = i >> 2, r = i & 3; return a[r]! * b[c * 4]! + a[4 + r]! * b[c * 4 + 1]! + a[8 + r]! * b[c * 4 + 2]! + a[12 + r]! * b[c * 4 + 3]!; });
function placed(node: Json): number[] {
  if (Array.isArray(node.matrix) && node.matrix.length === 16) return node.matrix as number[];
  const [x, y, z, w] = (node.rotation ?? [0, 0, 0, 1]) as number[], [sx, sy, sz] = (node.scale ?? [1, 1, 1]) as number[], [tx, ty, tz] = (node.translation ?? [0, 0, 0]) as number[];
  return [(1 - 2 * (y! * y! + z! * z!)) * sx!, 2 * (x! * y! + z! * w!) * sx!, 2 * (x! * z! - y! * w!) * sx!, 0, 2 * (x! * y! - z! * w!) * sy!, (1 - 2 * (x! * x! + z! * z!)) * sy!, 2 * (y! * z! + x! * w!) * sy!, 0,
    2 * (x! * z! + y! * w!) * sz!, 2 * (y! * z! - x! * w!) * sz!, (1 - 2 * (x! * x! + y! * y!)) * sz!, 0, tx!, ty!, tz!, 1];
}

/** The size written at the start of a PNG, JPEG or WebP picture. */
function pictureSize(b: Uint8Array): [number, number] | undefined {
  if (b[0] === 0x89 && b[1] === 0x50) return [(b[16]! << 24) | (b[17]! << 16) | (b[18]! << 8) | b[19]!, (b[20]! << 24) | (b[21]! << 16) | (b[22]! << 8) | b[23]!];
  if (b[0] === 0xff && b[1] === 0xd8) for (let at = 2; at + 9 < b.length && b[at] === 0xff;) {
    if (b[at + 1]! >= 0xc0 && b[at + 1]! <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(b[at + 1]!)) return [(b[at + 7]! << 8) | b[at + 8]!, (b[at + 5]! << 8) | b[at + 6]!];
    at += 2 + ((b[at + 2]! << 8) | b[at + 3]!);
  }
  return undefined;
}

function readGltf(json: Json, binary: Uint8Array | undefined, info: ModelInfo, show?: (piece: Seen) => void): Geometry[] {
  const list = (key: string): Json[] => (Array.isArray(json[key]) ? json[key] as Json[] : []);
  const problem = (text: string) => { if (!info.problems.includes(text) && info.problems.length < 30) info.problems.push(text); };
  const nodes = list('nodes'), meshes = list('meshes'), accessors = list('accessors'), views = list('bufferViews'), materials = list('materials');
  if (!/^2\./.test(String(json.asset?.version ?? ''))) problem('It does not say it is glTF 2.0, so some programs refuse it.');
  const kept = (json.extensions as { KHR_materials_variants?: { variants?: Array<{ name?: unknown }> } } | undefined)?.KHR_materials_variants?.variants;
  if (Array.isArray(kept) && kept.length) info.versions = kept.slice(0, 200).map((one) => String(one?.name ?? ''));
  info.extensions = Array.isArray(json.extensionsRequired) ? json.extensionsRequired as string[] : [];
  const elsewhere: string[] = [];
  const buffers = list('buffers').map((buffer, index) => {
    if (buffer.uri === undefined) return index === 0 ? binary : undefined;
    const held = dataUri(String(buffer.uri));
    if (!held) elsewhere.push(String(buffer.uri));
    return held;
  });
  const slice = (index: unknown): { bytes: Uint8Array; stride: number } | undefined => {
    const view = views[Number(index)], buffer = view && buffers[Number(view.buffer)];
    if (!view || !buffer) return undefined;
    const from = Number(view.byteOffset ?? 0), end = from + Number(view.byteLength);
    if (!(end <= buffer.length)) { problem('Part of its data is missing: the file is cut short or was damaged on the way.'); return undefined; }
    return { bytes: buffer.subarray(from, end), stride: Number(view.byteStride ?? 0) };
  };
  const packed = ['KHR_draco_mesh_compression', 'EXT_meshopt_compression'].find((name) => info.extensions.includes(name) || (list('meshes').length && JSON.stringify(json.extensionsUsed ?? []).includes(name)));
  const numbers = (index: unknown, scaled = true): Float32Array | Uint32Array | undefined => {
    const accessor = accessors[Number(index)], kind = accessor && WIDTH[Number(accessor.componentType)], lanes = accessor && LANES[String(accessor.type)];
    if (!accessor || !kind || !lanes) { problem('A shape points at data that is not described in the file.'); return undefined; }
    const count = Number(accessor.count), out = scaled ? new Float32Array(count * lanes) : new Uint32Array(count * lanes);
    if (accessor.bufferView !== undefined) {
      const held = slice(accessor.bufferView);
      if (!held) return undefined;
      const [width, read, most] = kind, stride = held.stride || width * lanes, from = Number(accessor.byteOffset ?? 0);
      if (count && from + stride * (count - 1) + width * lanes > held.bytes.length) { problem('Part of its data is missing: the file is cut short or was damaged on the way.'); return undefined; }
      const view = new DataView(held.bytes.buffer, held.bytes.byteOffset, held.bytes.byteLength);
      for (let i = 0; i < count; i += 1) for (let k = 0; k < lanes; k += 1) { const value = read(view, from + i * stride + k * width); out[i * lanes + k] = accessor.normalized ? Math.max(value / most, -1) : value; }
    }
    if (accessor.sparse) {
      const at = slice(accessor.sparse.indices?.bufferView), values = slice(accessor.sparse.values?.bufferView), step = WIDTH[Number(accessor.sparse.indices?.componentType)];
      if (at && values && step) {
        const a = new DataView(at.bytes.buffer, at.bytes.byteOffset + Number(accessor.sparse.indices?.byteOffset ?? 0)), b = new DataView(values.bytes.buffer, values.bytes.byteOffset + Number(accessor.sparse.values?.byteOffset ?? 0));
        for (let i = 0; i < Number(accessor.sparse.count); i += 1) for (let k = 0; k < lanes; k += 1) out[step[1](a, i * step[0]) * lanes + k] = kind[1](b, (i * lanes + k) * kind[0]);
      }
    }
    return out;
  };

  info.materials = materials.map((material, index) => {
    const paint = material.pbrMetallicRoughness ?? {}, color = paint.baseColorFactor as number[] | undefined;
    // Stored as light, shown as a web colour.
    const hex = (value: number) => Math.round(255 * (value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0');
    return { name: String(material.name ?? `material ${index + 1}`), ...(color ? { color: '#' + color.slice(0, 3).map((value) => hex(Math.min(1, Math.max(0, value)))).join('') } : {}), textured: Boolean(paint.baseColorTexture) };
  });
  info.textures = list('images').map((image, index) => {
    const held = image.uri !== undefined ? dataUri(String(image.uri)) : slice(image.bufferView)?.bytes;
    if (image.uri !== undefined && !held) elsewhere.push(String(image.uri));
    return { name: String(image.name ?? `picture ${index + 1}`), type: String(image.mimeType ?? /^data:([^;,]+)/.exec(String(image.uri ?? ''))?.[1] ?? ''), ...(held ? { bytes: held.length, size: pictureSize(held) } : {}) };
  });
  info.animations = list('animations').map((animation, index) => ({
    name: String(animation.name ?? `animation ${index + 1}`),
    seconds: Math.max(0, ...(Array.isArray(animation.samplers) ? animation.samplers as Json[] : []).map((sampler) => Number(accessors[Number(sampler.input)]?.max?.[0] ?? 0))),
  }));
  info.skinned = list('skins').length > 0;
  if (elsewhere.length) problem(`It needs ${elsewhere.length} more ${elsewhere.length === 1 ? 'file' : 'files'} that ${elsewhere.length === 1 ? 'is' : 'are'} not in it: ${elsewhere.slice(0, 8).join(', ')}. Export it as one .glb file, which holds everything.`);
  if (packed) problem(`Its shapes are compressed (${packed}), so they were not measured, and an app needs the matching decoder to show it.`);

  info.names = [...nodes, ...meshes, ...list('scenes')].flatMap((item) => (item.name ? [loadedName(String(item.name))] : []));
  const shapes: Geometry[] = [], names = new Map<string, number>(), seen = new Set<number>();
  const visit = (index: number, above: number[]) => {
    const node = nodes[index];
    if (!node) return problem('The scene lists a part that is not in the file.');
    if (seen.has(index)) return problem('A part is listed under itself or in two places, which breaks most viewers.');
    seen.add(index);
    const world = times(above, placed(node)), mesh = meshes[Number(node.mesh)];
    const title = String(node.name || mesh?.name || `part ${index + 1}`);
    const base = loadedName(title), used = names.get(base);
    names.set(base, (used ?? 0) + 1);
    if (node.mesh !== undefined && !mesh) problem(`“${title}” points at a shape that is not in the file.`);
    if (mesh) {
      const part: ModelPart = { name: title, loaded: used ? `${base}_${used}` : base, triangles: 0, materials: [] };
      const points: Float32Array[] = [], faces: Uint32Array[] = [];
      let start = 0;
      for (const shape of (Array.isArray(mesh.primitives) ? mesh.primitives : []) as Json[]) {
        const material = info.materials[Number(shape.material)]?.name;
        if (material && !part.materials.includes(material)) part.materials.push(material);
        const mode = Number(shape.mode ?? 4), described = accessors[Number(shape.attributes?.POSITION)];
        if (mode < 4) continue;
        const count = Number((shape.indices !== undefined ? accessors[Number(shape.indices)] : described)?.count ?? 0);
        part.triangles += mode === 4 ? Math.floor(count / 3) : Math.max(0, count - 2);
        if (packed) continue;
        const local = numbers(shape.attributes?.POSITION), order = shape.indices !== undefined ? numbers(shape.indices, false) as Uint32Array | undefined : undefined;
        if (!local || (shape.indices !== undefined && !order)) continue;
        const n = local.length / 3, moved = new Float32Array(local.length);
        for (let i = 0; i < local.length; i += 3) for (let k = 0; k < 3; k += 1) moved[i + k] = world[k]! * local[i]! + world[4 + k]! * local[i + 1]! + world[8 + k]! * local[i + 2]! + world[12 + k]!;
        const from = order ?? Uint32Array.from({ length: n }, (_, i) => i);
        if (from.some((at) => at >= n)) { problem(`“${title}” has faces that point at corners it does not have.`); continue; }
        if (moved.some((value) => !Number.isFinite(value))) { problem(`“${title}” has corners with no real position.`); continue; }
        let tri = from;
        if (mode !== 4) {
          const out: number[] = [];
          for (let i = 2; i < from.length; i += 1) out.push(...(mode === 6 ? [from[0]!, from[i - 1]!, from[i]!] : i % 2 ? [from[i - 1]!, from[i - 2]!, from[i]!] : [from[i - 2]!, from[i - 1]!, from[i]!]));
          tri = Uint32Array.from(out);
        }
        if (show) {
          const material = materials[Number(shape.material)], drawn = material?.pbrMetallicRoughness?.baseColorTexture as { index?: unknown; texCoord?: unknown } | undefined;
          const image = drawn && list('images')[Number(list('textures')[Number(drawn.index)]?.source)], held = image && (image.uri !== undefined ? dataUri(String(image.uri)) : slice(image.bufferView)?.bytes);
          const uv = held ? numbers(shape.attributes?.[`TEXCOORD_${Number(drawn?.texCoord ?? 0)}`]) as Float32Array | undefined : undefined, own = shape.attributes?.COLOR_0 !== undefined ? numbers(shape.attributes.COLOR_0) as Float32Array | undefined : undefined;
          show({ name: title, positions: moved, index: tri, material, ...(uv && held ? { uv, picture: { bytes: held, mime: String(image!.mimeType ?? (held[0] === 0x89 ? 'image/png' : 'image/jpeg')) } } : {}), ...(own ? { colors: own } : {}) });
        }
        points.push(moved);
        faces.push(tri.map((at) => at + start));
        start += n;
      }
      if (points.length) {
        const positions = new Float32Array(start * 3), order = new Uint32Array(faces.reduce((sum, face) => sum + face.length, 0));
        let p = 0, f = 0;
        for (const item of points) { positions.set(item, p); p += item.length; }
        for (const item of faces) { order.set(item, f); f += item.length; }
        shapes.push({ name: title, positions, index: order });
        part.size = sizeOf(positions);
      }
      if (!part.triangles) problem(`“${title}” has no faces, so nothing of it is seen.`);
      info.parts.push(part);
    }
    for (const child of (Array.isArray(node.children) ? node.children : []) as number[]) visit(child, world);
  };
  const scene = list('scenes')[Number(json.scene ?? 0)];
  const below = new Set(nodes.flatMap((node) => (Array.isArray(node.children) ? node.children as number[] : [])));
  for (const root of (scene ? scene.nodes ?? [] : nodes.map((_, index) => index).filter((index) => !below.has(index))) as number[]) visit(root, IDENTITY);
  const unused = nodes.filter((node, index) => node.mesh !== undefined && !seen.has(index)).length;
  if (unused) problem(`${unused} ${unused === 1 ? 'part is' : 'parts are'} in the file but not in its scene, so ${unused === 1 ? 'it is' : 'they are'} never shown.`);
  return shapes;
}

function sizeOf(p: Float32Array): [number, number, number] {
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 1) { const k = i % 3; if (p[i]! < low[k]!) low[k] = p[i]!; if (p[i]! > high[k]!) high[k] = p[i]!; }
  return [high[0]! - low[0]!, high[1]! - low[1]!, high[2]! - low[2]!];
}

export function readStl(bytes: Uint8Array): Geometry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), count = bytes.length >= 84 ? view.getUint32(80, true) : 0;
  if (count && bytes.length >= 84 + count * 50) {
    const positions = new Float32Array(count * 9);
    for (let i = 0; i < count; i += 1) for (let k = 0; k < 9; k += 1) positions[i * 9 + k] = view.getFloat32(84 + i * 50 + 12 + k * 4, true);
    return [{ name: 'model', positions }];
  }
  const text = new TextDecoder().decode(bytes);
  if (!/^\s*solid\b/.test(text)) throw new ModelFileError(count ? 'the file is cut short: it holds fewer triangles than it says' : 'it is not an STL file');
  return text.split(/(?=^\s*solid\b)/m).flatMap((part, index) => {
    const values = Array.from(part.matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)).flatMap((match) => [Number(match[1]), Number(match[2]), Number(match[3])]);
    return values.length ? [{ name: /^\s*solid[ \t]+(\S[^\n\r]*)/.exec(part)?.[1]?.trim() || `solid ${index + 1}`, positions: Float32Array.from(values) }] : [];
  });
}

export function readObj(text: string): Geometry[] {
  const corners: number[] = [], parts = new Map<string, number[]>();
  let name = 'model';
  for (const line of text.split(/\r?\n/)) {
    const [kind, ...rest] = line.trim().split(/\s+/);
    if (kind === 'v') corners.push(Number(rest[0]), Number(rest[1]), Number(rest[2]));
    else if (kind === 'o' || kind === 'g') name = rest.join(' ') || name;
    else if (kind === 'f') {
      const at = rest.map((item) => { const value = parseInt(item, 10); return value < 0 ? corners.length / 3 + value : value - 1; });
      if (!parts.has(name)) parts.set(name, []);
      for (let i = 2; i < at.length; i += 1) parts.get(name)!.push(at[0]!, at[i - 1]!, at[i]!);
    }
  }
  return [...parts].map(([part, index]) => {
    // Only the corners this part uses, so that each part is measured by itself.
    const own = new Map<number, number>(), positions: number[] = [];
    const order = index.map((at) => { if (!own.has(at)) { own.set(at, own.size); positions.push(corners[at * 3] ?? NaN, corners[at * 3 + 1] ?? NaN, corners[at * 3 + 2] ?? NaN); } return own.get(at)!; });
    return { name: part, positions: Float32Array.from(positions), index: Uint32Array.from(order) };
  });
}

export function readModel(bytes: Uint8Array, file: string, budgetMs = 4_000, show?: (piece: Seen) => void): ModelInfo {
  const kind = /\.(\w+)$/.exec(file)![1]!.toLowerCase() as ModelInfo['kind'];
  const info: ModelInfo = { file, kind, parts: [], names: [], materials: [], animations: [], textures: [], triangles: 0, skinned: false, extensions: [], problems: [], measured: false };
  let shapes: Geometry[];
  if (kind === 'glb' || kind === 'gltf') {
    let json: Json, binary: Uint8Array | undefined, short = 0;
    if (kind === 'glb') ({ json, binary, short } = openGlb(bytes));
    else {
      try { json = JSON.parse(new TextDecoder().decode(bytes)) as Json; } catch { throw new ModelFileError('its text is damaged or cut short'); }
      if (!json || typeof json !== 'object' || !json.asset) throw new ModelFileError('it is not a glTF file, whatever its name says');
    }
    if (short) info.problems.push(`The file is cut short: ${short.toLocaleString('en')} bytes that it says it has are missing.`);
    shapes = readGltf(json, binary, info, show);
  } else {
    shapes = kind === 'stl' ? readStl(bytes) : readObj(new TextDecoder().decode(bytes));
    info.parts = shapes.map((shape) => ({ name: shape.name, loaded: shape.name, triangles: Math.floor((shape.index?.length ?? shape.positions.length / 3) / 3), materials: [], size: sizeOf(shape.positions) }));
  }
  // Whoever only wants to see it does not wait for the measuring.
  if (show) { if (kind !== 'glb' && kind !== 'gltf') for (const one of shapes) show({ name: one.name, positions: one.positions, index: one.index ?? Uint32Array.from({ length: one.positions.length / 3 }, (_, i) => i) }); return info; }
  info.names = [...new Set([...info.names, ...info.parts.map((part) => part.loaded)])];
  info.triangles = info.parts.reduce((sum, part) => sum + part.triangles, 0);
  if (!info.parts.length) info.problems.push('It holds no shapes: an empty scene was exported.');
  if (shapes.length) {
    info.joined = touching(shapes.map((shape) => ({ ...shape })), { ms: budgetMs, up: kind === 'stl' ? 'z' : 'y' });
    info.measured = true;
    info.size = info.joined.size;
    const longest = Math.max(...info.size);
    if ((kind === 'glb' || kind === 'gltf') && (longest > 1_000 || longest < 0.005)) info.problems.push(`glTF counts in metres, and this model is ${amount(longest)} long, so it was probably exported in another unit.`);
  }
  return info;
}

/** A length as a person would say it. */
function amount(metres: number): string {
  const m = Math.abs(metres);
  return m >= 1 ? `${+m.toFixed(2)} m` : m >= 0.01 ? `${+(m * 100).toFixed(1)} cm` : `${+(m * 1000).toFixed(2)} mm`;
}
const some = (names: readonly string[], most = 12) => names.slice(0, most).map((name) => `“${name}”`).join(', ') + (names.length > most ? ` and ${names.length - most} more` : '');

/** What was found, as evidence for the answer: facts, and what each one means and does not mean. */
export function describeModel(info: ModelInfo): string {
  const metres = /^(?:glb|gltf|3mf|fbx|dae|usdz)$/.test(info.kind), long = (value: number) => (metres ? amount(value) : `${+value.toFixed(3)} units`);
  const lines = [`3D model ${info.file}, read and measured on the person’s own computer.`,
    `${info.parts.length} ${info.parts.length === 1 ? 'part' : 'parts'}, ${info.triangles.toLocaleString('en')} triangles${info.size ? `, ${info.size.map(long).join(' × ')} (width × ${info.kind === 'stl' ? 'depth × height' : 'height × depth'})` : ''}.`];
  if (info.unpacked) lines.push(`Its shapes came compressed (${info.unpacked}) and were unpacked, so these are the real ones.`);
  if (info.problems.length) lines.push('Problems with the file:', ...info.problems.map((item) => `- ${item}`));
  const joined = info.joined;
  if (joined) {
    const [main, ...others] = joined.groups, floating = others.filter((group) => !group.stands), standing = others.filter((group) => group.stands);
    const where = (group: (typeof others)[number]) => `- ${some(group.parts, 6)}${group.pieces > group.parts.length ? ` (${group.pieces} loose pieces)` : ''}${group.gap ? `: ${long(group.gap)} from “${group.nearest}”; moving it by ${group.move!.map((value) => +(metres ? value * 1000 : value).toFixed(2)).join(', ')} ${metres ? 'mm' : 'units'} (x, y, z) closes the gap` : ''}`;
    if (!joined.complete) lines.push('The model is so detailed that not every pair of parts was compared, so whether its parts are joined is not known. Say so.');
    else if (joined.groups.length === 1 && joined.groups[0]!.pieces === 1) lines.push('It is one connected surface with no loose pieces.');
    else if (!others.length) lines.push('Every part touches the rest: the surfaces were compared, not only the boxes around them.');
    if (floating.length) lines.push(`${floating.length} ${floating.length === 1 ? 'group of parts touches' : 'groups of parts touch'} nothing and ${floating.length === 1 ? 'does' : 'do'} not stand on the ground, so ${floating.length === 1 ? 'it floats' : 'they float'} beside ${some(main!.parts, 3)}:`, ...floating.slice(0, 20).map(where), ...(floating.length > 20 ? [`- and ${floating.length - 20} more`] : []));
    if (standing.length) lines.push(`${standing.length} more ${standing.length === 1 ? 'group stands' : 'groups stand'} on the ground without touching the main one. That is right for separate objects in a scene, and a broken joint in one object:`, ...standing.slice(0, 10).map(where));
    if (joined.close.length) lines.push('Parts that come close and do not touch (a gap that may be meant, or a joint that was missed):', ...joined.close.map((item) => `- “${item.a}” and “${item.b}”: ${long(item.gap)}`));
    if (joined.skipped.length) lines.push(`Not measured, because their data is unusable: ${some(joined.skipped)}.`);
    lines.push(`Parts nearer than ${long(joined.tolerance)} count as touching. Moving parts (hinges, wheels, animated or skinned ones) were measured in their resting position only.`);
  }
  lines.push('Parts:', ...info.parts.slice(0, 150).map((part) => `- ${part.name}${part.loaded !== part.name ? ` (loaded as ${part.loaded})` : ''}: ${part.triangles.toLocaleString('en')} triangles${part.size ? `, ${part.size.map(long).join(' × ')}` : ''}${part.materials.length ? `, ${part.materials.join(' + ')}` : ''}`));
  if (info.parts.length > 150) lines.push(`- and ${info.parts.length - 150} more parts`);
  if (info.materials.length) lines.push(`Materials: ${info.materials.slice(0, 80).map((item) => `${item.name}${item.color ? ` ${item.color}` : ''}${item.textured ? ' (picture)' : ''}`).join(', ')}.`);
  if (info.textures.length) lines.push(`Pictures: ${info.textures.slice(0, 40).map((item) => `${item.name}${item.size ? ` ${item.size.join('×')}` : ''}${item.bytes ? `, ${Math.ceil(item.bytes / 1024)} KB` : ''}`).join('; ')}.`);
  if (info.animations.length) lines.push(`Animations: ${info.animations.map((item) => `${item.name} (${+item.seconds.toFixed(2)} s)`).join(', ')}.`);
  if (info.versions?.length) lines.push(`Colour versions inside the model: ${info.versions.join(', ')} (versions(gltf) from ./xroga-3d.js shows them).`);
  if (info.skinned) lines.push('It has a skeleton, so it can be posed.');
  lines.push('This was measured from the file. How it looks was not seen: say so if asked about its looks.');
  return lines.join('\n');
}
