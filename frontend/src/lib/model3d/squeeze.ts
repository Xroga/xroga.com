/**
 * Puts the numbers of a model in an order that gzip packs far better, without changing one of them. An app puts them
 * back with RESTORE, which is written into it as text.
 */
import { listOf, openModel, saveModel } from './glb';

const WIDTH: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
/** [where, how many numbers in one row, bytes of a number, how many rows, kind or step]: 0 whole numbers, -1 corners in order of first use, above 0 floats that are whole multiples of it. */
export type Range = [from: number, lanes: number, width: number, rows: number, step: number];

/** The largest power of two that every number is a whole multiple of, when that leaves small whole numbers. */
function stepOf(values: Float32Array): number {
  let most = 0, low = 0;
  const bits = new Uint32Array(values.buffer, values.byteOffset, values.length);
  for (let i = 0; i < bits.length; i += 1) {
    const v = bits[i]!, exponent = (v >>> 23) & 255, m = v & 0x7fffff;
    if (v === 0x80000000 || exponent === 255 || (exponent === 0 && m)) return 0;
    if (!exponent) continue;
    const last = exponent - 150 + (m ? 31 - Math.clz32(m & -m) : 23);
    if (last < low) low = last;
    if (exponent - 126 > most) most = exponent - 126;
    if (most - low > 24) return 0;
  }
  return 2 ** low;
}

/** `sizeOf` says how large some bytes are once zipped: a block whose own order packs better keeps it. */
export async function squeeze(bytes: Uint8Array, sizeOf: (part: Uint8Array) => Promise<number>): Promise<{ bytes: Uint8Array; ranges: Range[] } | undefined> {
  const model = openModel(bytes);
  if (!model?.blocks.length) return undefined;
  // Saved anew, so every block starts at a whole number of four bytes.
  const whole = saveModel(model), view = new DataView(whole.buffer), start = 28 + view.getUint32(12, true), out = whole.slice(), ranges: Range[] = [];
  const kinds = new Map<number, { types: Set<number>; lanes: number; index: boolean }>(), lanesOf: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
  const tried: Array<Promise<{ range: Range; better: boolean }>> = [];
  const indices = new Set(listOf(model.json, 'meshes').flatMap((mesh) => (Array.isArray(mesh.primitives) ? mesh.primitives as Array<{ indices?: number }> : []).map((shape) => shape.indices)));
  listOf(model.json, 'accessors').forEach((item, i) => {
    const at = Number(item.bufferView), known = kinds.get(at) ?? { types: new Set<number>(), lanes: lanesOf[String(item.type)] ?? 1, index: true };
    known.types.add(Number(item.componentType)); known.index &&= indices.has(i);
    if (known.lanes !== (lanesOf[String(item.type)] ?? 1)) known.lanes = 0;
    kinds.set(at, known);
  });
  let at = start;
  model.views.forEach((item, i) => {
    const from = at, size = model.blocks[i]!.length, kind = kinds.get(i);
    at += Math.ceil(size / 4) * 4;
    if (!kind || size < 64) return;
    const one = kind.types.size === 1 ? [...kind.types][0]! : 0, stride = Number(item.byteStride ?? 0), width = one && WIDTH[one] && !(stride % WIDTH[one]) ? WIDTH[one] : stride % 4 ? 1 : 4;
    const lanes = stride ? stride / width : kind.lanes || 1, rows = Math.floor(size / (lanes * width)), n = rows * lanes;
    if (lanes > 255 || !rows) return;
    let step = 0;
    if (one === 5126) step = stepOf(new Float32Array(whole.buffer, from, n));
    const read = width === 4 ? new Int32Array(whole.buffer, from, n) : width === 2 ? new Int16Array(whole.buffer, from, n) : new Int8Array(whole.buffer, from, n);
    if (kind.index && lanes === 1 && width > 1) {
      const list = width === 4 ? new Uint32Array(whole.buffer, from, n) : new Uint16Array(whole.buffer, from, n);
      let next = 0;
      if (list.every((v) => v < next || (v === next && ++next > 0))) step = -1;
    }
    const floats = step > 0 ? new Float32Array(whole.buffer, from, n) : undefined, last = new Int32Array(lanes);
    let next = 0;
    for (let k = 0; k < n; k += 1) {
      const lane = k % lanes, value = floats ? Math.round(floats[k]! / step) : read[k]!;
      let z: number;
      if (step === -1) { const v = width === 2 ? value & 0xffff : value >>> 0; z = next - v; if (!z) next += 1; } else { const d = (value - last[lane]!) << (32 - width * 8) >> (32 - width * 8); last[lane] = value; z = (d << 1) ^ (d >> 31); }
      for (let b = 0; b < width; b += 1) out[from + (b * lanes + lane) * rows + (k - lane) / lanes] = z >>> (b * 8);
    }
    const end = from + n * width;
    tried.push(Promise.all([sizeOf(whole.subarray(from, end)), sizeOf(out.subarray(from, end))]).then(([plain, ordered]) => ({ range: [from, lanes, width, rows, step], better: ordered < plain })));
  });
  for (const { range, better } of await Promise.all(tried)) if (better) ranges.push(range); else { const end = range[0] + range[1] * range[2] * range[3]; out.set(whole.subarray(range[0], end), range[0]); }
  return { bytes: out, ranges };
}

/** Undoes squeeze: `restore(bytes, ranges)` changes the bytes in place. Plain JavaScript, for the app. */
export const RESTORE = `function restore(bytes, ranges) {
  for (const [from, lanes, width, rows, step] of ranges) {
    const n = rows * lanes, packed = bytes.slice(from, from + n * width), Kind = step > 0 ? Float32Array : width === 4 ? Int32Array : width === 2 ? Int16Array : Int8Array;
    const out = new Kind(bytes.buffer, bytes.byteOffset + from, n), last = new Int32Array(lanes);
    let next = 0;
    for (let row = 0, k = 0; row < rows; row++) for (let lane = 0; lane < lanes; lane++, k++) {
      let z = 0;
      for (let b = 0; b < width; b++) z |= packed[(b * lanes + lane) * rows + row] << (b * 8);
      if (step === -1) { out[k] = next - (z >>> 0); if (!z) next++; continue; }
      const value = last[lane] = last[lane] + ((z >>> 1) ^ -(z & 1)) | 0;
      out[k] = step > 0 ? value * step : value;
    }
  }
  return bytes;
}`;
