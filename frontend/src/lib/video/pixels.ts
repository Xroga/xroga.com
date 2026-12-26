/**
 * Work on the pixels of one picture: straightening a photographed page, taking something out, drawing styles, a colour
 * made see-through, clearer or calmer pictures, and joining overlapping photos. Xroga's own code after published
 * methods (Telea and PatchMatch filling, Kuwahara, unsharp masking, Harris corners with RANSAC).
 */
import type { Region } from './requests';

export interface Rgba { width: number; height: number; data: Uint8ClampedArray }
type Corner = [x: number, y: number];
export type Corners = [Corner, Corner, Corner, Corner];
const blank = (width: number, height: number): Rgba => ({ width, height, data: new Uint8ClampedArray(width * height * 4) });
const lumaOf = ({ width, height, data }: Rgba) => { const out = new Float32Array(width * height); for (let i = 0; i < out.length; i += 1) out[i] = 0.299 * data[i * 4]! + 0.587 * data[i * 4 + 1]! + 0.114 * data[i * 4 + 2]!; return out; };

/** An even average over a square around every point, at the same cost for any size. */
/** Old television pictures hold two moments, one in the even and one in the odd lines. Where they differ, the odd lines are filled in from their neighbours; calm places keep every line. */
export function oneMoment(image: Rgba): void {
  const { data, width, height } = image, row = width * 4;
  for (let y = 1; y < height - 1; y += 2) for (let x = 0; x < width; x += 1) {
    const i = y * row + x * 4;
    // A comb: this line is brighter, or darker, than both the lines beside it, which are alike.
    let comb = 0;
    for (let c = 0; c < 3; c += 1) { const up = data[i - row + c]!, down = data[i + row + c]!, now = data[i + c]!, a = now - up, b = now - down; if (a * b > 0) comb = Math.max(comb, Math.min(Math.abs(a), Math.abs(b)) - Math.abs(up - down) * 0.5); }
    if (comb <= 8) continue;
    const share = Math.min(1, (comb - 8) / 12);
    for (let c = 0; c < 3; c += 1) data[i + c] = data[i + c]! * (1 - share) + (data[i - row + c]! + data[i + row + c]!) / 2 * share;
  }
}
export function smoothed(values: Float32Array, width: number, height: number, reach: number): Float32Array {
  const across = new Float32Array(values.length), out = new Float32Array(values.length);
  const line = (from: Float32Array, to: Float32Array, start: number, step: number, count: number) => {
    let sum = 0, n = 0;
    for (let i = 0; i < Math.min(reach, count); i += 1) { sum += from[start + i * step]!; n += 1; }
    for (let i = 0; i < count; i += 1) {
      if (i + reach < count) { sum += from[start + (i + reach) * step]!; n += 1; }
      if (i - reach - 1 >= 0) { sum -= from[start + (i - reach - 1) * step]!; n -= 1; }
      to[start + i * step] = sum / n;
    }
  };
  for (let y = 0; y < height; y += 1) line(values, across, y * width, 1, width);
  for (let x = 0; x < width; x += 1) line(across, out, x, width, height);
  return out;
}

/** The mapping that takes each of four points to its partner. */
export function mapping(from: readonly Corner[], to: readonly Corner[]): number[] | undefined {
  const rows = from.flatMap(([x, y], i) => { const [u, v] = to[i]!; return [[x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]]; });
  // More than four pairs are met as closely as possible.
  const a = from.length === 4 ? rows : Array.from({ length: 8 }, (_r, i) => Array.from({ length: 9 }, (_c, j) => rows.reduce((sum, row) => sum + row[i]! * row[j]!, 0)));
  for (let k = 0; k < 8; k += 1) {
    let best = k;
    for (let i = k + 1; i < 8; i += 1) if (Math.abs(a[i]![k]!) > Math.abs(a[best]![k]!)) best = i;
    if (Math.abs(a[best]![k]!) < 1e-10) return;
    [a[k], a[best]] = [a[best]!, a[k]!];
    for (let i = 0; i < 8; i += 1) if (i !== k) { const by = a[i]![k]! / a[k]![k]!; for (let j = k; j < 9; j += 1) a[i]![j]! -= by * a[k]![j]!; }
  }
  return [...a.slice(0, 8).map((row, i) => row[8]! / row[i]!), 1];
}
export const mapped = (m: readonly number[], x: number, y: number): Corner => { const w = m[6]! * x + m[7]! * y + m[8]!; return [(m[0]! * x + m[1]! * y + m[2]!) / w, (m[3]! * x + m[4]! * y + m[5]!) / w]; };
function pick({ width, height, data }: Rgba, x: number, y: number, out: Uint8ClampedArray, at: number) {
  const left = Math.max(0, Math.min(width - 2, Math.floor(x))), top = Math.max(0, Math.min(height - 2, Math.floor(y))), a = Math.max(0, Math.min(1, x - left)), b = Math.max(0, Math.min(1, y - top)), i = (top * width + left) * 4, down = width * 4;
  for (let c = 0; c < 4; c += 1) out[at + c] = (data[i + c]! * (1 - a) + data[i + 4 + c]! * a) * (1 - b) + (data[i + down + c]! * (1 - a) + data[i + down + 4 + c]! * a) * b;
}

/** The four corners of a light sheet on a darker ground, clockwise from the top left as shares of the picture, or nothing when none is clear. */
export function pageCorners(image: Rgba): Corners | undefined {
  const { width, height } = image, grey = smoothed(lumaOf(image), width, height, 2), counts = new Float64Array(256);
  for (const value of grey) counts[Math.min(255, Math.round(value))]! += 1;
  // The brightness that separates light and dark best.
  let total = 0, below = 0, sumBelow = 0, best = 0, limit = 128;
  counts.forEach((count, i) => { total += i * count; });
  for (let i = 0; i < 256; i += 1) {
    below += counts[i]!; sumBelow += i * counts[i]!;
    const above = grey.length - below;
    if (!below || !above) continue;
    const apart = below * above * (sumBelow / below - (total - sumBelow) / above) ** 2;
    if (apart > best) { best = apart; limit = i; }
  }
  const group = new Int32Array(grey.length).fill(-1), stack: number[] = [];
  let widest: number[] = [];
  for (let start = 0; start < grey.length; start += 1) {
    if (group[start]! >= 0 || grey[start]! <= limit) continue;
    const members = [start]; group[start] = start; stack.push(start);
    while (stack.length) { const at = stack.pop()!, x = at % width; for (const next of [x ? at - 1 : -1, x < width - 1 ? at + 1 : -1, at - width, at + width]) if (next >= 0 && next < grey.length && group[next]! < 0 && grey[next]! > limit) { group[next] = start; members.push(next); stack.push(next); } }
    if (members.length > widest.length) widest = members;
  }
  if (widest.length < grey.length * 0.12) return;
  // The farthest points in many directions are its outline; its corners are the four that enclose the most.
  const outline: Corner[] = [];
  for (let k = 0; k < 72; k += 1) {
    const c = Math.cos(k * Math.PI / 36), s = Math.sin(k * Math.PI / 36);
    let far = -Infinity, at = 0;
    for (const one of widest) { const x = one % width, value = x * c + (one - x) / width * s; if (value > far) { far = value; at = one; } }
    const point: Corner = [at % width, Math.floor(at / width)];
    if (!outline.length || Math.hypot(point[0] - outline.at(-1)![0], point[1] - outline.at(-1)![1]) > 2) outline.push(point);
  }
  const area = (points: readonly Corner[]) => Math.abs(points.reduce((sum, [x, y], i) => { const [u, v] = points[(i + 1) % points.length]!; return sum + x * v - u * y; }, 0)) / 2;
  let four: Corner[] | undefined, most = 0;
  const n = outline.length;
  for (let a = 0; a < n; a += 1) for (let b = a + 1; b < n; b += 1) for (let c = b + 1; c < n; c += 1) for (let d = c + 1; d < n; d += 1) { const points = [outline[a]!, outline[b]!, outline[c]!, outline[d]!], size = area(points); if (size > most) { most = size; four = points; } }
  // A sheet fills its four corners and does not fill the whole photo.
  const share = widest.length / Math.max(1, most);
  if (!four || share < 0.8 || share > 1.15 || most > 0.97 * grey.length) return;
  const first = four.reduce((low, [x, y], i) => x + y < four![low]![0] + four![low]![1] ? i : low, 0);
  return [0, 1, 2, 3].map(i => { const [x, y] = four![(first + i) % 4]!; return [x / (width - 1), y / (height - 1)]; }) as Corners;
}

/** Width to height of the sheet itself, worked out from how its sides run together, or nothing when it was seen almost straight on. */
function shapeOf([a, b, d, c]: Corner[]): number | undefined {
  const cross = (p: number[], q: number[]) => [p[1]! * q[2]! - p[2]! * q[1]!, p[2]! * q[0]! - p[0]! * q[2]!, p[0]! * q[1]! - p[1]! * q[0]!], dot = (p: number[], q: number[]) => p[0]! * q[0]! + p[1]! * q[1]! + p[2]! * q[2]!;
  const [m1, m2, m3, m4] = [a!, b!, c!, d!].map(([x, y]) => [x, y, 1]) as [number[], number[], number[], number[]];
  const k2 = dot(cross(m1, m4), m3) / dot(cross(m2, m4), m3), k3 = dot(cross(m1, m4), m2) / dot(cross(m3, m4), m2);
  const n2 = m2.map((value, i) => k2 * value - m1[i]!), n3 = m3.map((value, i) => k3 * value - m1[i]!), long = Math.max(...[a!, b!, c!, d!].flat().map(Math.abs));
  // Sides that hardly run together say nothing reliable.
  if (Math.abs(n2[2]!) < 0.03 || Math.abs(n3[2]!) < 0.03) return;
  const focal = -(n2[0]! * n3[0]! + n2[1]! * n3[1]!) / (n2[2]! * n3[2]!);
  if (!(focal > (0.8 * long) ** 2 && focal < (12 * long) ** 2)) return;
  const ratio = Math.sqrt(((n2[0]! ** 2 + n2[1]! ** 2) / focal + n2[2]! ** 2) / ((n3[0]! ** 2 + n3[1]! ** 2) / focal + n3[2]! ** 2));
  return ratio > 0.2 && ratio < 5 ? ratio : undefined;
}

/** The page seen straight from the front. */
export function flattened(image: Rgba, corners: Corners): Rgba {
  const at = corners.map(([x, y]) => [x * (image.width - 1), y * (image.height - 1)] as Corner), far = (a: number, b: number) => Math.hypot(at[a]![0] - at[b]![0], at[a]![1] - at[b]![1]);
  let width = Math.round(Math.max(far(0, 1), far(3, 2))), height = Math.round(Math.max(far(0, 3), far(1, 2)));
  const real = shapeOf(corners.map(([x, y]) => [(x - 0.5) * image.width, (y - 0.5) * image.height] as Corner));
  if (real) { if (width / height < real) width = Math.round(height * real); else height = Math.round(width / real); }
  // Paper is nearly always one of a few shapes; tilt makes the far side look shorter than it is.
  const long = Math.max(width, height), ratio = long / Math.min(width, height), paper = [Math.SQRT2, 11 / 8.5].sort((a, b) => Math.abs(a - ratio) - Math.abs(b - ratio))[0]!;
  if (Math.abs(paper - ratio) / paper < 0.06) { if (width > height) height = Math.round(width / paper); else width = Math.round(height / paper); }
  const m = mapping([[0, 0], [width - 1, 0], [width - 1, height - 1], [0, height - 1]], at);
  if (width < 8 || height < 8 || !m) throw new Error('the four corners do not enclose a page');
  const out = blank(width, height);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) { const [u, v] = mapped(m, x, y); pick(image, u, v, out.data, (y * width + x) * 4); }
  return out;
}
/** Shadows and yellow light taken off a page, so paper is white and ink dark. */
export function inked(image: Rgba, plain: boolean): void {
  const { width, height, data } = image, reach = Math.max(6, Math.round(Math.max(width, height) / 14));
  const paper = [0, 1, 2].map(c => {
    const values = new Float32Array(width * height), step = Math.max(1, reach >> 1), w = Math.ceil(width / step), h = Math.ceil(height / step), light = new Float32Array(w * h);
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) { const at = Math.floor(y / step) * w + Math.floor(x / step); light[at] = Math.max(light[at]!, data[(y * width + x) * 4 + c]!); }
    const even = smoothed(light, w, h, 2);
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) values[y * width + x] = even[Math.floor(y / step) * w + Math.floor(x / step)]!;
    return smoothed(values, width, height, step);
  });
  for (let i = 0; i < width * height; i += 1) {
    const lit = [0, 1, 2].map(c => Math.min(1, data[i * 4 + c]! / Math.max(24, paper[c]![i]!)));
    if (plain) { const grey = 0.299 * lit[0]! + 0.587 * lit[1]! + 0.114 * lit[2]!, value = 255 * Math.max(0, Math.min(1, (grey - 0.45) / 0.4)); data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = value; }
    else for (let c = 0; c < 3; c += 1) data[i * 4 + c] = 255 * Math.max(0, Math.min(1, (lit[c]! - 0.12) / 0.8));
  }
}

/**
 * Fills an area from what surrounds it, so that what stood there is gone. A small copy is filled first by looking, patch
 * by patch, for similar places outside the area; the full picture then takes its pixels from the places found.
 */
export function filled(image: Rgba, [rx, ry, rw, rh]: Region): void {
  const { width, height, data } = image, pad = 1.1;
  const x0 = Math.max(0, Math.floor((rx - rw * pad) * width)), y0 = Math.max(0, Math.floor((ry - rh * pad) * height)), x1 = Math.min(width, Math.ceil((rx + rw * (1 + pad)) * width)), y1 = Math.min(height, Math.ceil((ry + rh * (1 + pad)) * height));
  const hx0 = Math.max(0, Math.floor(rx * width)) - x0, hy0 = Math.max(0, Math.floor(ry * height)) - y0, hx1 = Math.min(width, Math.ceil((rx + rw) * width)) - x0, hy1 = Math.min(height, Math.ceil((ry + rh) * height)) - y0;
  const W = x1 - x0, H = y1 - y0;
  if ((hx1 - hx0) * (hy1 - hy0) > 0.6 * W * H) throw new Error('too little is left around the area to fill it from');
  const R = 3, finest = Math.max(1, Math.max(W, H) / 220), levels: number[] = [];
  for (let by = finest; Math.min(W, H) / by > 48 && levels.length < 5; by *= 1.7) levels.push(by);
  if (!levels.length) levels.push(finest);
  let seed = 7;
  const random = () => { seed = (seed * 1_103_515_245 + 12_345) & 0x7fffffff; return seed / 0x7fffffff; };
  let field: { w: number; h: number; to: Int32Array } | undefined, colour: Float32Array | undefined;
  for (const by of levels.reverse()) {
    const w = Math.max(R * 2 + 3, Math.round(W / by)), h = Math.max(R * 2 + 3, Math.round(H / by)), now = new Float32Array(w * h * 3), hole = new Uint8Array(w * h);
    for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
      const fx = Math.floor(x * W / w), tx = Math.max(fx + 1, Math.floor((x + 1) * W / w)), fy = Math.floor(y * H / h), ty = Math.max(fy + 1, Math.floor((y + 1) * H / h));
      if (tx > hx0 && fx < hx1 && ty > hy0 && fy < hy1) hole[y * w + x] = 1;
      let r = 0, g = 0, b = 0, n = 0;
      for (let v = fy; v < ty; v += 1) for (let u = fx; u < tx; u += 1) { const at = ((y0 + v) * width + x0 + u) * 4; r += data[at]!; g += data[at + 1]!; b += data[at + 2]!; n += 1; }
      now.set([r / n, g / n, b / n], (y * w + x) * 3);
    }
    const holes: number[] = [], usable: number[] = [];
    for (let i = 0; i < w * h; i += 1) if (hole[i]) holes.push(i);
    for (let y = R; y < h - R; y += 1) for (let x = R; x < w - R; x += 1) { let clear = true; for (let v = -R; v <= R && clear; v += 1) for (let u = -R; u <= R; u += 1) if (hole[(y + v) * w + x + u]) { clear = false; break; } if (clear) usable.push(y * w + x); }
    if (!usable.length) { if (by === levels.at(-1)) throw new Error('too little is left around the area to fill it from'); continue; }
    const allowed = new Uint8Array(w * h);
    for (const i of usable) allowed[i] = 1;
    const to = new Int32Array(w * h).fill(-1);
    if (field && colour) {
      for (const i of holes) {
        const x = i % w, y = (i - x) / w, px = Math.min(field.w - 1, Math.floor(x * field.w / w)), py = Math.min(field.h - 1, Math.floor(y * field.h / h)), old = py * field.w + px;
        now.set(colour.subarray(old * 3, old * 3 + 3), i * 3);
        const was = field.to[old]!;
        if (was >= 0) { const at = Math.round((was % field.w + 0.5) * w / field.w) + Math.round(Math.floor(was / field.w) * h / field.h + 0.5 * h / field.h) * w; if (allowed[at]) to[i] = at; }
      }
    } else {
      // A first guess from the rim inwards: each point takes the place whose surroundings fit what is already there, so
      // lines and patterns grow into the area instead of starting from a flat average.
      const open = new Set(holes), choice = usable.length > 6000 ? usable.filter((_one, i) => i % Math.ceil(usable.length / 6000) === 0) : usable;
      while (open.size) {
        const known = (i: number) => { const x = i % w, y = (i - x) / w; let n = 0; for (let v = -R; v <= R; v += 1) for (let u = -R; u <= R; u += 1) if (x + u >= 0 && y + v >= 0 && x + u < w && y + v < h && !open.has((y + v) * w + x + u)) n += 1; return n; };
        const ranked = [...open].map(i => [i, known(i)] as const).sort((p, q) => q[1] - p[1]), ready = ranked.filter(one => one[1] > 0 && one[1] >= ranked[0]![1] * 0.8);
        if (!ready.length) break;
        for (const [i] of ready) {
          const x = i % w, y = (i - x) / w, near: Array<[number, number]> = [];
          for (let v = -R; v <= R; v += 1) for (let u = -R; u <= R; u += 1) if (x + u >= 0 && y + v >= 0 && x + u < w && y + v < h && !open.has((y + v) * w + x + u)) near.push([((y + v) * w + x + u) * 3, (v * w + u) * 3]);
          let best = Infinity, from = choice[0]!;
          for (const at of choice) { let sum = 0; for (const [p, by] of near) { const q = at * 3 + by; sum += (now[p]! - now[q]!) ** 2 + (now[p + 1]! - now[q + 1]!) ** 2 + (now[p + 2]! - now[q + 2]!) ** 2; if (sum >= best) break; } if (sum < best) { best = sum; from = at; } }
          now.copyWithin(i * 3, from * 3, from * 3 + 3); to[i] = from; open.delete(i);
        }
      }
    }
    const inner = holes.map(i => { const x = Math.max(R, Math.min(w - R - 1, i % w)), y = Math.max(R, Math.min(h - R - 1, Math.floor(i / w))); return y * w + x; });
    const apart = (a: number, b: number, limit: number) => { let sum = 0; for (let v = -R; v <= R; v += 1) { for (let u = -R; u <= R; u += 1) { const p = (a + v * w + u) * 3, q = (b + v * w + u) * 3; const r = now[p]! - now[q]!, g = now[p + 1]! - now[q + 1]!, l = now[p + 2]! - now[q + 2]!; sum += r * r + g * g + l * l; } if (sum >= limit) return sum; } return sum; };
    for (let round = 0; round < 8; round += 1) {
      const cost = new Float32Array(w * h).fill(Infinity);
      holes.forEach((i, k) => { if (to[i]! < 0) to[i] = usable[Math.floor(random() * usable.length)]!; cost[i] = apart(inner[k]!, to[i]!, Infinity); });
      for (let turn = 0; turn < 4; turn += 1) {
        const step = turn % 2 ? -1 : 1;
        for (let n = 0; n < holes.length; n += 1) {
          const k = step > 0 ? n : holes.length - 1 - n, i = holes[k]!, x = i % w, attempt = (at: number) => { if (at < 0 || at >= w * h || !allowed[at]) return; const value = apart(inner[k]!, at, cost[i]!); if (value < cost[i]!) { cost[i] = value; to[i] = at; } };
          if (x - step >= 0 && x - step < w && to[i - step]! >= 0) attempt(to[i - step]! + step);
          if (i - step * w >= 0 && i - step * w < w * h && to[i - step * w]! >= 0) attempt(to[i - step * w]! + step * w);
          for (let reach = Math.max(w, h); reach >= 1; reach /= 2) { const at = to[i]!, ax = at % w, nx = Math.round(ax + (random() * 2 - 1) * reach), ny = Math.round((at - ax) / w + (random() * 2 - 1) * reach); if (nx >= 0 && ny >= 0 && nx < w && ny < h) attempt(ny * w + nx); }
        }
      }
      // Every patch that covers a point has a say in its colour; the better it fits, the more.
      const sum = new Float32Array(w * h * 3), weight = new Float32Array(w * h), typical = Math.max(60, [...holes].map(i => cost[i]!).sort((a, b) => a - b)[Math.floor(holes.length * 0.25)]! * 0.5);
      holes.forEach((i, k) => { const x = i % w, y = (i - x) / w, deep = Math.min(x - hx0 * w / W, y - hy0 * h / H, hx1 * w / W - x, hy1 * h / H - y), good = Math.exp(-cost[i]! / (2 * typical)) * 1.25 ** -Math.max(0, deep); for (let v = -R; v <= R; v += 1) for (let u = -R; u <= R; u += 1) { const p = inner[k]! + v * w + u, q = to[i]! + v * w + u; if (!hole[p]) continue; weight[p]! += good; for (let c = 0; c < 3; c += 1) sum[p * 3 + c]! += now[q * 3 + c]! * good; } });
      for (const i of holes) if (weight[i]! > 0) for (let c = 0; c < 3; c += 1) now[i * 3 + c] = sum[i * 3 + c]! / weight[i]!;
    }
    const shift = new Int32Array(w * h).fill(-1);
    // Kept as the place each point itself was taken from, not the patch around it.
    holes.forEach((i, k) => { shift[i] = to[i]! + (i - inner[k]!); });
    field = { w, h, to: shift }; colour = now;
  }
  if (!field || !colour) throw new Error('too little is left around the area to fill it from');
  const { w, h, to } = field, source = data.slice();
  for (let v = hy0; v < hy1; v += 1) for (let u = hx0; u < hx1; u += 1) {
    const gx = (u + 0.5) * w / W - 0.5, gy = (v + 0.5) * h / H - 0.5, out = [0, 0, 0];
    let weight = 0;
    for (let dy = 0; dy <= 1; dy += 1) for (let dx = 0; dx <= 1; dx += 1) {
      const cx = Math.max(0, Math.min(w - 1, Math.floor(gx) + dx)), cy = Math.max(0, Math.min(h - 1, Math.floor(gy) + dy)), at = to[cy * w + cx]!, part = (Math.abs(gx - cx) <= 0.5 && Math.abs(gy - cy) <= 0.5) ? 1 : 0;
      if (at < 0 || !part) continue;
      const tx = Math.max(0, Math.min(W - 1, u + Math.round((at % w - cx) * W / w))), ty = Math.max(0, Math.min(H - 1, v + Math.round((Math.floor(at / w) - cy) * H / h)));
      if (tx >= hx0 && tx < hx1 && ty >= hy0 && ty < hy1) continue;
      const p = ((y0 + ty) * width + x0 + tx) * 4;
      // Fine grain comes from the place found, overall colour from the smooth filling.
      for (let c = 0; c < 3; c += 1) out[c]! += source[p + c]! * part;
      weight += part;
    }
    const p = ((y0 + v) * width + x0 + u) * 4, near = (Math.min(h - 1, Math.floor(v * h / H)) * w + Math.min(w - 1, Math.floor(u * w / W))) * 3;
    for (let c = 0; c < 3; c += 1) data[p + c] = weight > 0.2 ? out[c]! / weight : colour[near + c]!;
  }
  // The seam is softened over a few pixels inside the area only.
  const soft = Math.max(1, Math.round(Math.min(hx1 - hx0, hy1 - hy0) / 24)), before = data.slice();
  for (let v = hy0; v < hy1; v += 1) for (let u = hx0; u < hx1; u += 1) {
    const edge = Math.min(u - hx0 + (x0 + hx0 ? 0 : soft), v - hy0 + (y0 + hy0 ? 0 : soft), hx1 - 1 - u + (x0 + hx1 < width ? 0 : soft), hy1 - 1 - v + (y0 + hy1 < height ? 0 : soft));
    if (edge >= soft) continue;
    const sum = [0, 0, 0]; let n = 0;
    for (let dy = -soft; dy <= soft; dy += 1) for (let dx = -soft; dx <= soft; dx += 1) { const x = x0 + u + dx, y = y0 + v + dy; if (x < 0 || y < 0 || x >= width || y >= height) continue; const at = (y * width + x) * 4; for (let c = 0; c < 3; c += 1) sum[c]! += before[at + c]!; n += 1; }
    const at = ((y0 + v) * width + x0 + u) * 4, mix = 0.7 * (1 - edge / soft);
    for (let c = 0; c < 3; c += 1) data[at + c] = before[at + c]! * (1 - mix) + sum[c]! / n * mix;
  }
}

/** A colour, usually the green behind a person, made see-through, and its shine taken off the edges. */
export function keyed(image: { data: Uint8ClampedArray }, colour: readonly [number, number, number], width = 0.5): void {
  const { data } = image, [r, g, b] = colour, cb = -0.169 * r - 0.331 * g + 0.5 * b, cr = 0.5 * r - 0.419 * g - 0.081 * b, strength = Math.max(20, Math.hypot(cb, cr)), near = strength * width * 0.62, far = strength * width * 1.25;
  const main = g >= r && g >= b ? 1 : b >= r ? 2 : 0, p = (main + 1) % 3, q = (main + 2) % 3;
  for (let i = 0; i < data.length; i += 4) {
    const R = data[i]!, G = data[i + 1]!, B = data[i + 2]!, away = Math.hypot(-0.169 * R - 0.331 * G + 0.5 * B - cb, 0.5 * R - 0.419 * G - 0.081 * B - cr);
    if (away <= near) { data[i + 3] = 0; continue; }
    if (away < far) data[i + 3] = data[i + 3]! * (away - near) / (far - near);
    if (away < far * 1.6) { const most = Math.max(data[i + p]!, data[i + q]!); if (data[i + main]! > most) data[i + main] = most; }
  }
}

export type Style = 'sketch' | 'cartoon' | 'painting' | 'edges' | 'normal';
export function styled(image: Rgba, style: Style): void {
  const { width, height, data } = image, count = width * height, unit = Math.max(1, Math.round(Math.max(width, height) / 500)), grey = lumaOf(image);
  const slopes = (from: Float32Array) => {
    const dx = new Float32Array(count), dy = new Float32Array(count);
    for (let y = 1; y < height - 1; y += 1) for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x, a = from[i - width - 1]!, b = from[i - width]!, c = from[i - width + 1]!, d = from[i - 1]!, e = from[i + 1]!, f = from[i + width - 1]!, g = from[i + width]!, h = from[i + width + 1]!;
      dx[i] = (c + 2 * e + h - a - 2 * d - f) / 8; dy[i] = (f + 2 * g + h - a - 2 * b - c) / 8;
    }
    return { dx, dy };
  };
  if (style === 'sketch') {
    const turned = grey.map(value => 255 - value), soft = smoothed(smoothed(turned, width, height, 3 * unit), width, height, 3 * unit);
    for (let i = 0; i < count; i += 1) { const value = Math.min(255, grey[i]! * 255 / Math.max(1, 255 - soft[i]!)); data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = 255 * (value / 255) ** 1.6; }
    return;
  }
  if (style === 'normal') {
    const { dx, dy } = slopes(smoothed(grey, width, height, 1));
    for (let i = 0; i < count; i += 1) { const x = -dx[i]! / 24, y = dy[i]! / 24, size = Math.hypot(x, y, 1); data[i * 4] = 127.5 + 127.5 * x / size; data[i * 4 + 1] = 127.5 + 127.5 * y / size; data[i * 4 + 2] = 127.5 + 127.5 / size; }
    return;
  }
  if (style === 'edges') {
    // Thin lines: only the crest of each slope, and a weak piece only where it continues a strong one.
    const { dx, dy } = slopes(smoothed(smoothed(grey, width, height, 1), width, height, 1)), size = new Float32Array(count);
    for (let i = 0; i < count; i += 1) size[i] = Math.hypot(dx[i]!, dy[i]!);
    const sorted = size.filter(value => value > 1).sort(), strong = Math.max(6, sorted[Math.floor(sorted.length * 0.86)] ?? 6), weak = strong * 0.4, mark = new Uint8Array(count), stack: number[] = [];
    for (let y = 1; y < height - 1; y += 1) for (let x = 1; x < width - 1; x += 1) {
      const i = y * width + x, ax = Math.abs(dx[i]!), ay = Math.abs(dy[i]!), next = ax > 2.4 * ay ? 1 : ay > 2.4 * ax ? width : dx[i]! * dy[i]! > 0 ? width + 1 : width - 1;
      if (size[i]! < weak || size[i]! < size[i - next]! || size[i]! <= size[i + next]!) continue;
      mark[i] = 1; if (size[i]! >= strong) { mark[i] = 2; stack.push(i); }
    }
    while (stack.length) { const i = stack.pop()!; for (const next of [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1]) if (mark[i + next] === 1) { mark[i + next] = 2; stack.push(i + next); } }
    for (let i = 0; i < count; i += 1) data[i * 4] = data[i * 4 + 1] = data[i * 4 + 2] = mark[i] === 2 ? 255 : 0;
    return;
  }
  // Each point takes the average of the calmest of four squares around it: flat patches with firm edges.
  const reach = style === 'painting' ? 4 * unit : 2 * unit, planes = [0, 1, 2].map(c => Float32Array.from({ length: count }, (_u, i) => data[i * 4 + c]!));
  const half = Math.max(1, reach >> 1), means = planes.map(plane => smoothed(plane, width, height, half)), squares = smoothed(grey.map(value => value * value), width, height, half), even = smoothed(grey, width, height, half);
  const { dx, dy } = slopes(smoothed(grey, width, height, unit));
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    let least = Infinity, from = 0;
    for (const [u, v] of [[-half, -half], [half, -half], [-half, half], [half, half]] as const) { const at = Math.max(0, Math.min(height - 1, y + v)) * width + Math.max(0, Math.min(width - 1, x + u)), rough = squares[at]! - even[at]! ** 2; if (rough < least) { least = rough; from = at; } }
    const i = y * width + x;
    const light = Math.max(1, 0.299 * means[0]![from]! + 0.587 * means[1]![from]! + 0.114 * means[2]![from]!);
    // Brightness goes in steps and the colour itself stays; firm edges become dark lines.
    const step = style === 'cartoon' ? (Math.round(light / 28) * 28 + 8) / light * (1 - Math.max(0, Math.min(1, (Math.hypot(dx[i]!, dy[i]!) - 9) / 9))) : 1;
    for (let c = 0; c < 3; c += 1) data[i * 4 + c] = style === 'cartoon' ? (light + (means[c]![from]! - light) * 1.25) * step : means[c]![from]!;
  }
}

/** Detail brought out, or grain taken off while edges stay. Both from 0 to 1. */
export function detailed(image: Rgba, sharpen: number, calm: number): void {
  const { width, height, data } = image, unit = Math.max(1, Math.round(Math.max(width, height) / 1600));
  if (calm > 0) {
    const planes = [0, 1, 2].map(c => Float32Array.from({ length: width * height }, (_u, i) => data[i * 4 + c]!)), guide = lumaOf(image), reach = 2 * unit, limit = (6 + 26 * calm) ** 2;
    const mean = smoothed(guide, width, height, reach), square = smoothed(guide.map(value => value * value), width, height, reach);
    planes.forEach((plane, c) => {
      const own = smoothed(plane, width, height, reach), both = smoothed(plane.map((value, i) => value * guide[i]!), width, height, reach);
      const a = own.map((value, i) => (both[i]! - value * mean[i]!) / (square[i]! - mean[i]! ** 2 + limit)), b = own.map((value, i) => value - a[i]! * mean[i]!), sa = smoothed(a, width, height, reach), sb = smoothed(b, width, height, reach);
      for (let i = 0; i < plane.length; i += 1) data[i * 4 + c] = sa[i]! * guide[i]! + sb[i]!;
    });
  }
  if (sharpen > 0) { const guide = lumaOf(image), soft = smoothed(smoothed(guide, width, height, unit), width, height, unit); for (let i = 0; i < guide.length; i += 1) { const more = Math.max(-40, Math.min(40, (guide[i]! - soft[i]!) * sharpen * 2.2)); for (let c = 0; c < 3; c += 1) data[i * 4 + c]! += more; } }
}

/** Darkest and lightest parts that matter, from small copies of the pictures: how to spread them over the full range. */
export function levelsOf(pictures: readonly Rgba[]): { brightness: number; contrast: number } {
  const counts = new Float64Array(256);
  let total = 0;
  for (const picture of pictures) for (const value of lumaOf(picture)) { counts[Math.min(255, Math.round(value))]! += 1; total += 1; }
  const at = (share: number) => { let sum = 0; for (let i = 0; i < 256; i += 1) { sum += counts[i]!; if (sum >= total * share) return i / 255; } return 1; };
  const low = at(0.005), high = at(0.995), slope = Math.max(1, Math.min(1.7, 0.97 / Math.max(0.05, high - low)));
  // A picture with little range is placed around the middle, where faces are, instead of being pushed to black.
  const contrast = Math.max(0.5, 1 + 2 * (slope * low - Math.max(0.012, 0.5 - slope * (high - low) / 2)));
  return { brightness: slope / contrast, contrast };
}

interface Spot { x: number; y: number; look: Float32Array }
function spots(image: Rgba): Spot[] {
  const { width, height } = image, grey = smoothed(lumaOf(image), width, height, 1), xx = new Float32Array(grey.length), xy = new Float32Array(grey.length), yy = new Float32Array(grey.length);
  for (let y = 1; y < height - 1; y += 1) for (let x = 1; x < width - 1; x += 1) { const i = y * width + x, dx = grey[i + 1]! - grey[i - 1]!, dy = grey[i + width]! - grey[i - width]!; xx[i] = dx * dx; xy[i] = dx * dy; yy[i] = dy * dy; }
  const a = smoothed(xx, width, height, 2), b = smoothed(xy, width, height, 2), c = smoothed(yy, width, height, 2), cell = Math.max(8, Math.round(Math.max(width, height) / 34)), out: Spot[] = [], soft = smoothed(grey, width, height, 2);
  // The best corner of every cell, so they are spread over the whole picture.
  for (let cy = 12; cy < height - 12; cy += cell) for (let cx = 12; cx < width - 12; cx += cell) {
    let best = 60, bx = -1, by = -1;
    for (let y = cy; y < Math.min(height - 12, cy + cell); y += 1) for (let x = cx; x < Math.min(width - 12, cx + cell); x += 1) { const i = y * width + x, weakest = (a[i]! + c[i]! - Math.sqrt((a[i]! - c[i]!) ** 2 + 4 * b[i]! ** 2)) / 2; if (weakest > best) { best = weakest; bx = x; by = y; } }
    if (bx < 0) continue;
    const look = new Float32Array(100);
    let mean = 0, size = 1e-6;
    for (let v = 0; v < 10; v += 1) for (let u = 0; u < 10; u += 1) mean += look[v * 10 + u] = soft[Math.min(height - 1, Math.max(0, by + Math.round((v - 4.5) * 2.4))) * width + Math.min(width - 1, Math.max(0, bx + Math.round((u - 4.5) * 2.4)))]!;
    mean /= 100;
    for (let i = 0; i < 100; i += 1) { look[i]! -= mean; size += look[i]! ** 2; }
    size = Math.sqrt(size);
    for (let i = 0; i < 100; i += 1) look[i]! /= size;
    out.push({ x: bx, y: by, look });
  }
  return out;
}
/** How the second picture lies on the first, from what both show, or nothing when they do not overlap clearly. */
export function lyingOn(first: Rgba, second: Rgba): number[] | undefined {
  const a = spots(first), b = spots(second), pairs: Array<[Corner, Corner]> = [];
  // The best place for each spot is looked for around it, since the other picture's corners may fall elsewhere.
  const best = (one: Spot, others: readonly Spot[]) => { let top = -1, next = -1, at = -1; others.forEach((other, i) => { let sum = 0; for (let k = 0; k < 100; k += 1) sum += one.look[k]! * other.look[k]!; if (sum > top) { next = top; top = sum; at = i; } else if (sum > next) next = sum; }); return top > 0.72 && (1 - top) < 0.82 * (1 - next) ? at : -1; };
  b.forEach((one, i) => { const at = best(one, a); if (at >= 0 && best(a[at]!, b) === i) pairs.push([[one.x, one.y], [a[at]!.x, a[at]!.y]]); });
  if (pairs.length < 8) return;
  let seed = 11, agreed: typeof pairs = [];
  const random = () => { seed = (seed * 1_103_515_245 + 12_345) & 0x7fffffff; return seed / 0x7fffffff; }, near = Math.max(2.5, first.width / 220);
  for (let turn = 0; turn < 1500; turn += 1) {
    const four = Array.from({ length: 4 }, () => pairs[Math.floor(random() * pairs.length)]!);
    if (new Set(four).size < 4) continue;
    const m = mapping(four.map(one => one[0]), four.map(one => one[1]));
    if (!m) continue;
    const with_ = pairs.filter(([from, to]) => { const [x, y] = mapped(m, ...from); return Math.hypot(x - to[0], y - to[1]) < near; });
    if (with_.length > agreed.length) agreed = with_;
  }
  if (agreed.length < Math.max(8, pairs.length * 0.3)) return;
  return mapping(agreed.map(one => one[0]), agreed.map(one => one[1]));
}
const joined = (a: readonly number[], b: readonly number[]) => Array.from({ length: 9 }, (_u, i) => { const r = Math.floor(i / 3), c = i % 3; return a[r * 3]! * b[c]! + a[r * 3 + 1]! * b[3 + c]! + a[r * 3 + 2]! * b[6 + c]!; });
export function inverse(m: readonly number[]): number[] {
  const [a, b, c, d, e, f, g, h, i] = m as [number, number, number, number, number, number, number, number, number];
  return [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d];
}
/** A picture as it lies on another of the size given, whose points `back` takes to its own; where it has nothing the other shows. */
export function laidOn(picture: Rgba, back: readonly number[], under: Rgba): Rgba {
  const { width, height } = under, out = { width, height, data: new Uint8ClampedArray(under.data) };
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) { const [u, v] = mapped(back, x, y); if (u >= 0 && v >= 0 && u <= picture.width - 1 && v <= picture.height - 1) pick(picture, u, v, out.data, (y * width + x) * 4); }
  return out;
}
/** Overlapping photos, in order from one side to the other, as one wide picture. */
export function stitched(pictures: readonly Rgba[]): Rgba {
  const centre = pictures.length >> 1, places: number[][] = pictures.map(() => []);
  places[centre] = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const link = (from: number, onto: number) => { const m = lyingOn(pictures[onto]!, pictures[from]!); if (!m) throw new Error(`pictures ${Math.min(from, onto) + 1} and ${Math.max(from, onto) + 1} do not clearly show the same thing at their edges`); places[from] = joined(places[onto]!, m); };
  for (let i = centre + 1; i < pictures.length; i += 1) link(i, i - 1);
  for (let i = centre - 1; i >= 0; i -= 1) link(i, i + 1);
  const corners = pictures.flatMap((one, i) => ([[0, 0], [one.width, 0], [one.width, one.height], [0, one.height]] as Corner[]).map(([x, y]) => mapped(places[i]!, x, y)));
  const x0 = Math.min(...corners.map(one => one[0])), x1 = Math.max(...corners.map(one => one[0])), y0 = Math.min(...corners.map(one => one[1])), y1 = Math.max(...corners.map(one => one[1]));
  const width = Math.ceil(x1 - x0), height = Math.ceil(y1 - y0), one = pictures[centre]!;
  if (!(width > 8 && height > 8) || width > one.width * pictures.length * 2.5 || height > one.height * 3 || width * height > 40_000_000) throw new Error('the pictures cannot be laid side by side without heavy distortion');
  const sum = new Float32Array(width * height * 3), weight = new Float32Array(width * height), out = blank(width, height), pixel = new Uint8ClampedArray(4);
  pictures.forEach((picture, k) => {
    const back = inverse(places[k]!);
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
      const [u, v] = mapped(back, x + x0, y + y0);
      if (!(u >= 0 && v >= 0 && u <= picture.width - 1 && v <= picture.height - 1)) continue;
      pick(picture, u, v, pixel, 0);
      // Each photo counts most at its middle, so no seam shows.
      const w = (Math.min(u, picture.width - 1 - u, v, picture.height - 1 - v) + 0.5) ** 3, i = y * width + x;
      for (let c = 0; c < 3; c += 1) sum[i * 3 + c]! += pixel[c]! * w;
      weight[i]! += w;
    }
  });
  for (let i = 0; i < weight.length; i += 1) if (weight[i]) { for (let c = 0; c < 3; c += 1) out.data[i * 4 + c] = sum[i * 3 + c]! / weight[i]!; out.data[i * 4 + 3] = 255; }
  // The ragged rim is cut off: rows and columns that are mostly empty go.
  const rows = Array.from({ length: height }, (_u, y) => { let n = 0; for (let x = 0; x < width; x += 1) if (weight[y * width + x]) n += 1; return n / width; }), columns = Array.from({ length: width }, (_u, x) => { let n = 0; for (let y = 0; y < height; y += 1) if (weight[y * width + x]) n += 1; return n / height; });
  const span = (values: number[]) => { const most = Math.max(...values) * 0.97, from = values.findIndex(value => value >= most), to = values.length - [...values].reverse().findIndex(value => value >= most); return [from, to] as const; };
  const [top, bottom] = span(rows), left = columns.findIndex(value => value > 0.5), right = width - [...columns].reverse().findIndex(value => value > 0.5), cut = blank(right - left, bottom - top);
  for (let y = 0; y < cut.height; y += 1) cut.data.set(out.data.subarray(((y + top) * width + left) * 4, ((y + top) * width + right) * 4), y * cut.width * 4);
  return cut;
}
