/** A person's own 3D file as something the viewer can show, and as one surface that can be cut or placed. */
import { work } from './aside';
import { readModel, type Seen } from './modelFile';
import type { ShapeModel, ShapePart } from './shape';
import type { LoadDraco } from './unpack';

export interface ShownPart extends ShapePart { /** Where its picture lies on it. */ uv?: Float32Array; picture?: { bytes: Uint8Array; mime: string } }
export interface ShownModel extends Omit<ShapeModel, 'parts'> { parts: ShownPart[] }

/** Every shape of a file in millimetres with z up. */
async function shapesOf(bytes: Uint8Array, file: string, loadDraco: LoadDraco): Promise<Seen[]> {
  const kind = /\.(\w+)$/.exec(file)?.[1]?.toLowerCase(), out: Seen[] = [], plain = /^(?:stl|obj)$/.test(kind ?? '') ? undefined : (await work({ do: 'read', bytes, file, look: true }, loadDraco)).plain;
  readModel(plain ?? bytes, plain ? 'model.glb' : file, 0, (piece) => out.push(piece));
  // glTF is in metres with y up. OBJ does not say; most programs write y up. An STL is made for printing, with z up.
  if (kind !== 'stl') { const scale = kind === 'obj' ? 1 : 1000; for (const { positions: p } of out) for (let i = 0; i < p.length; i += 3) { const y = p[i + 1]!; p[i] = p[i]! * scale; p[i + 1] = -p[i + 2]! * scale; p[i + 2] = y * scale; } }
  return out;
}

export async function meshOfFile(bytes: Uint8Array, file: string, loadDraco: LoadDraco): Promise<{ positions: Float32Array; index: Uint32Array }> {
  const shapes = await shapesOf(bytes, file, loadDraco), positions = new Float32Array(shapes.reduce((sum, one) => sum + one.positions.length, 0)), index = new Uint32Array(shapes.reduce((sum, one) => sum + one.index.length, 0));
  let p = 0, i = 0;
  for (const one of shapes) { index.set(one.index.map((at) => at + p / 3), i); i += one.index.length; positions.set(one.positions, p); p += one.positions.length; }
  if (!index.length) throw new Error(`${file} holds no shapes that can be read`);
  return { positions, index };
}

const hex = (light: number) => Math.round(255 * Math.min(1, Math.max(0, light <= 0.0031308 ? light * 12.92 : 1.055 * light ** (1 / 2.4) - 0.055))).toString(16).padStart(2, '0');

export async function showFile(bytes: Uint8Array, file: string, loadDraco: LoadDraco): Promise<ShownModel> {
  const shapes = await shapesOf(bytes, file, loadDraco), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  if (!shapes.length) throw new Error(`${file} holds no shapes that can be read`);
  for (const { positions: p } of shapes) for (let i = 0; i < p.length; i += 1) { const k = i % 3; low[k] = Math.min(low[k]!, p[i]!); high[k] = Math.max(high[k]!, p[i]!); }
  const shift = [-(low[0]! + high[0]!) / 2, -(low[1]! + high[1]!) / 2, -low[2]!] as [number, number, number], names = new Map<string, number>();
  const parts = shapes.map((shape): ShownPart => {
    const { index } = shape, faces = index.length / 3, given = shape.positions, flat = new Float32Array(index.length), sums = new Map<string, number[]>(), keys: string[] = [];
    const normal = (t: number) => { const [a, b, c] = [index[t]! * 3, index[t + 1]! * 3, index[t + 2]! * 3], u = [0, 1, 2].map((k) => given[b + k]! - given[a + k]!), v = [0, 1, 2].map((k) => given[c + k]! - given[a + k]!); return [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]; };
    // The light follows a curve and breaks at an edge: faces that meet softly share their direction.
    for (let i = 0; i < given.length / 3; i += 1) keys.push(`${given[i * 3]},${given[i * 3 + 1]},${given[i * 3 + 2]}`);
    for (let t = 0; t < index.length; t += 3) { const n = normal(t), long = Math.hypot(n[0]!, n[1]!, n[2]!) || 1; flat.set(n.map((x) => x / long), t); for (let k = 0; k < 3; k += 1) { const key = keys[index[t + k]!]!, sum = sums.get(key); if (sum) { sum[0]! += n[0]!; sum[1]! += n[1]!; sum[2]! += n[2]!; } else sums.set(key, n); } }
    const count = faces * 3, positions = new Float32Array(count * 3), normals = new Float32Array(count * 3), uv = shape.uv && new Float32Array(count * 2), colors = shape.colors && new Uint8Array(count * 4), lanes = shape.colors ? Math.round(shape.colors.length / (given.length / 3)) : 0;
    const lo = [Infinity, Infinity, Infinity] as [number, number, number], hi = [-Infinity, -Infinity, -Infinity] as [number, number, number];
    for (let i = 0; i < count; i += 1) {
      const at = index[i]!, face = i - (i % 3), sum = sums.get(keys[at]!)!, long = Math.hypot(sum[0]!, sum[1]!, sum[2]!) || 1, soft = (sum[0]! * flat[face]! + sum[1]! * flat[face + 1]! + sum[2]! * flat[face + 2]!) / long > 0.7;
      for (let k = 0; k < 3; k += 1) { const v = given[at * 3 + k]! + shift[k]!; positions[i * 3 + k] = v; lo[k] = Math.min(lo[k]!, v); hi[k] = Math.max(hi[k]!, v); normals[i * 3 + k] = soft ? sum[k]! / long : flat[face + k]!; }
      if (uv) { uv[i * 2] = shape.uv![at * 2]!; uv[i * 2 + 1] = shape.uv![at * 2 + 1]!; }
      if (colors) { for (let k = 0; k < 3; k += 1) colors[i * 4 + k] = parseInt(hex(shape.colors![at * lanes + k]!), 16); colors[i * 4 + 3] = 255; }
    }
    const paint = shape.material?.pbrMetallicRoughness, base = paint?.baseColorFactor ?? (paint || shape.material ? [1, 1, 1, 1] : [0.52, 0.56, 0.62, 1]), see = shape.material?.alphaMode === 'BLEND' ? base[3] ?? 1 : 1, glow = (shape.material?.emissiveFactor as number[] | undefined)?.some((v) => v > 0.5) ? 1 : 0;
    const used = names.get(shape.name) ?? 0; names.set(shape.name, used + 1);
    return { id: used ? `${shape.name} ${used + 1}` : shape.name, positions, normals, index: Uint32Array.from({ length: count }, (_, i) => i), color: `#${base.slice(0, 3).map(hex).join('')}`, material: 'plastic', metal: paint ? Number(paint.metallicFactor ?? 1) * (paint.metallicRoughnessTexture ? 0.3 : 1) : 0, rough: paint ? Math.max(0.05, Number(paint.roughnessFactor ?? 1)) : 0.6, cover: Math.max(0.12, see), glow, open: 0, lo, hi, volume: 0, ...(uv ? { uv, picture: shape.picture } : {}), ...(colors ? { colors } : {}) };
  });
  return { name: file.replace(/\.\w+$/, ''), parts, moves: [], size: [high[0]! - low[0]!, high[1]! - low[1]!, high[2]! - low[2]!], volume: 0, triangles: parts.reduce((sum, part) => sum + part.index.length / 3, 0), notes: [], shift };
}
