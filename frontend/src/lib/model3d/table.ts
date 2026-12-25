/** Places in space as column-wise 4 × 4 tables, for the formats that say where a part stands in steps. */
export type Table = number[];
export const still = (): Table => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export const times = (...tables: Table[]): Table => tables.reduce((a, b) => Array.from({ length: 16 }, (_, i) => { const c = i >> 2, r = i & 3; return a[r]! * b[c * 4]! + a[4 + r]! * b[c * 4 + 1]! + a[8 + r]! * b[c * 4 + 2]! + a[12 + r]! * b[c * 4 + 3]!; }));
export const moved = ([x = 0, y = 0, z = 0]: readonly number[]): Table => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
export const scaled = ([x = 1, y = 1, z = 1]: readonly number[]): Table => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1];
/** A turn of some degrees round a line. */
export function turned([x = 0, y = 0, z = 0]: readonly number[], degrees: number): Table {
  const long = Math.hypot(x, y, z) || 1, a = x / long, b = y / long, c = z / long, s = Math.sin((degrees * Math.PI) / 180), k = Math.cos((degrees * Math.PI) / 180), n = 1 - k;
  return [a * a * n + k, a * b * n + c * s, a * c * n - b * s, 0, a * b * n - c * s, b * b * n + k, b * c * n + a * s, 0, a * c * n + b * s, b * c * n - a * s, c * c * n + k, 0, 0, 0, 0, 1];
}
/** Corners that are the same in everything become one, which is what a surface needs to look smooth and be small. */
export class Corners {
  readonly positions: number[] = []; readonly normals: number[] = []; readonly uv: number[] = []; readonly index: number[] = [];
  private readonly known = new Map<string, number>();
  add(p: readonly number[], n?: readonly number[], t?: readonly number[]): void {
    const key = `${p.join()} ${n?.map((v) => v.toFixed(3)).join() ?? ''} ${t?.map((v) => v.toFixed(5)).join() ?? ''}`;
    let at = this.known.get(key);
    if (at === undefined) { at = this.positions.length / 3; this.known.set(key, at); this.positions.push(p[0]!, p[1]!, p[2]!); if (n) this.normals.push(n[0]!, n[1]!, n[2]!); if (t) this.uv.push(t[0]!, 1 - t[1]!); }
    this.index.push(at);
  }
  /** What toGlb needs; normals and picture places only when every corner has them. */
  shape() { const n = this.positions.length; return { positions: Float32Array.from(this.positions), index: Uint32Array.from(this.index), ...(this.normals.length === n && n ? { normals: Float32Array.from(this.normals) } : {}), ...(this.uv.length * 3 === n * 2 && n ? { uv: Float32Array.from(this.uv) } : {}) }; }
}
/** Cuts a flat face with any number of corners into triangles, also when it bends inwards. Gives places in the list. */
export function cutFace(points: ReadonlyArray<readonly number[]>): Array<[number, number, number]> {
  const n = points.length, fan = Array.from({ length: Math.max(0, n - 2) }, (_, i): [number, number, number] => [0, i + 1, i + 2]);
  if (n < 4) return fan;
  const up = [0, 0, 0];
  points.forEach((a, i) => { const b = points[(i + 1) % n]!; for (let k = 0; k < 3; k += 1) { const u = (k + 1) % 3, v = (k + 2) % 3; up[k]! += (a[u]! - b[u]!) * (a[v]! + b[v]!); } });
  // Seen from the side it faces most, the face is flat and only two numbers count.
  const k = Math.abs(up[0]!) > Math.abs(up[1]!) ? (Math.abs(up[0]!) > Math.abs(up[2]!) ? 0 : 2) : Math.abs(up[1]!) > Math.abs(up[2]!) ? 1 : 2, sign = up[k]! < 0 ? -1 : 1, u = (k + 1) % 3, v = (k + 2) % 3;
  const side = (a: number, b: number, c: number) => sign * ((points[b]![u]! - points[a]![u]!) * (points[c]![v]! - points[a]![v]!) - (points[b]![v]! - points[a]![v]!) * (points[c]![u]! - points[a]![u]!));
  if (points.every((_, i) => side(i, (i + 1) % n, (i + 2) % n) >= 0)) return fan;
  const left = points.map((_, i) => i), out: Array<[number, number, number]> = [];
  while (left.length > 3) {
    const at = left.findIndex((b, i) => { const a = left[(i + left.length - 1) % left.length]!, c = left[(i + 1) % left.length]!; return side(a, b, c) > 0 && left.every((p) => p === a || p === b || p === c || side(a, b, p) < 0 || side(b, c, p) < 0 || side(c, a, p) < 0); });
    if (at < 0) return fan;
    out.push([left[(at + left.length - 1) % left.length]!, left[at]!, left[(at + 1) % left.length]!]);
    left.splice(at, 1);
  }
  out.push(left as [number, number, number]);
  return out;
}
