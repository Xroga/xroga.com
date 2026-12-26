/**
 * Several photos of the same scene as one better photo: dark and bright ones joined so sky and shade both show, near and
 * far sharpness joined, noise averaged away, or passers-by left out. Xroga's own code after the published methods
 * (exposure fusion by Mertens, Kautz and Van Reeth on Laplacian pyramids; the median of a stack).
 */
import { inverse, laidOn, lyingOn, smoothed, type Rgba } from './pixels';

export const STACKS = ['light', 'focus', 'calm', 'empty'] as const;
export type Stack = typeof STACKS[number];
interface Plane { width: number; height: number; values: Float32Array }

const half = ({ width, height, values }: Plane): Plane => {
  const w = (width + 1) >> 1, h = (height + 1) >> 1, across = new Float32Array(w * height), out = new Float32Array(w * h), near = (v: number, most: number) => v < 0 ? 0 : v > most ? most : v;
  for (let y = 0; y < height; y += 1) for (let x = 0; x < w; x += 1) { const row = y * width, c = x * 2; across[y * w + x] = (values[row + near(c - 1, width - 1)]! + 2 * values[row + near(c, width - 1)]! + values[row + near(c + 1, width - 1)]!) / 4; }
  for (let y = 0; y < h; y += 1) { const a = near(y * 2 - 1, height - 1) * w, b = near(y * 2, height - 1) * w, c = near(y * 2 + 1, height - 1) * w; for (let x = 0; x < w; x += 1) out[y * w + x] = (across[a + x]! + 2 * across[b + x]! + across[c + x]!) / 4; }
  return { width: w, height: h, values: out };
};
/** Adds the smaller plane, drawn twice as large, `times` onto the larger one. */
const addDouble = (onto: Plane, small: Plane, times: number) => {
  for (let y = 0; y < onto.height; y += 1) {
    const v = y / 2, y0 = Math.floor(v), y1 = Math.min(small.height - 1, y0 + 1), fy = v - y0;
    for (let x = 0; x < onto.width; x += 1) {
      const u = x / 2, x0 = Math.floor(u), x1 = Math.min(small.width - 1, x0 + 1), fx = u - x0, a = y0 * small.width, b = y1 * small.width;
      onto.values[y * onto.width + x]! += times * ((small.values[a + x0]! * (1 - fx) + small.values[a + x1]! * fx) * (1 - fy) + (small.values[b + x0]! * (1 - fx) + small.values[b + x1]! * fx) * fy);
    }
  }
};

function weightsOf({ width, height, data }: Rgba, how: Stack): Float32Array {
  const size = width * height, grey = new Float32Array(size), out = new Float32Array(size);
  for (let i = 0; i < size; i += 1) grey[i] = (0.299 * data[i * 4]! + 0.587 * data[i * 4 + 1]! + 0.114 * data[i * 4 + 2]!) / 255;
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const i = y * width + x, edge = Math.abs(4 * grey[i]! - grey[x ? i - 1 : i]! - grey[x < width - 1 ? i + 1 : i]! - grey[y ? i - width : i]! - grey[y < height - 1 ? i + width : i]!);
    if (how === 'focus') { out[i] = edge; continue; }
    const r = data[i * 4]! / 255, g = data[i * 4 + 1]! / 255, b = data[i * 4 + 2]! / 255, mean = (r + g + b) / 3, colour = Math.sqrt(((r - mean) ** 2 + (g - mean) ** 2 + (b - mean) ** 2) / 3);
    // Neither burnt out nor black counts most; a little detail and colour decide between equals.
    out[i] = (Math.min(edge, 0.3) + 0.2) * (colour + 0.15) * Math.exp(-((r - 0.5) ** 2 + (g - 0.5) ** 2 + (b - 0.5) ** 2) / 0.14) + 1e-9;
  }
  return how === 'focus' ? smoothed(out, width, height, Math.max(2, Math.round(width / 160))).map(value => value ** 4 + 1e-12) : out;
}

/** The photos laid onto the first one; `loose` counts those that could not be, and are taken as they lie. */
export function together(pictures: readonly Rgba[]): { laid: Rgba[]; loose: number } {
  const first = pictures[0]!;
  let loose = 0;
  const laid = pictures.map((picture, i) => {
    if (!i) return first;
    const m = lyingOn(first, picture), corners = m && Math.hypot(m[2]! / m[8]!, m[5]! / m[8]!);
    // A hand moves a little between two photos; more than a third of the picture is a wrong match.
    if (m && corners! < first.width / 3) return laidOn(picture, inverse(m), first);
    loose += 1;
    if (picture.width !== first.width || picture.height !== first.height) throw new Error(`photo ${i + 1} does not show the same scene as the first one`);
    return picture;
  });
  return { laid, loose };
}

/** Joined exposures lie close to the middle: the darkest and brightest are drawn apart again, the same for all three colours. */
function spreadOut(planes: readonly Float32Array[], out: Rgba): void {
  const size = planes[0]!.length, count = new Uint32Array(256), bright = (i: number) => 0.299 * planes[0]![i]! + 0.587 * planes[1]![i]! + 0.114 * planes[2]![i]!;
  for (let i = 0; i < size; i += 1) count[Math.max(0, Math.min(255, Math.round(bright(i))))]! += 1;
  const at = (part: number) => { let sum = 0, v = 0; while (v < 255 && (sum += count[v]!) < size * part) v += 1; return v; };
  const low = Math.min(40, at(0.005)), high = Math.max(low + 100, at(0.99)), times = Math.max(1, 245 / (high - low));
  for (let c = 0; c < 3; c += 1) for (let i = 0; i < size; i += 1) out.data[i * 4 + c] = (planes[c]![i]! - low) * times;
}

export function stacked(laid: readonly Rgba[], how: Stack): Rgba {
  const { width, height } = laid[0]!, size = width * height, out: Rgba = { width, height, data: new Uint8ClampedArray(size * 4).fill(255) };
  if (how === 'calm' || how === 'empty') {
    const here = new Float32Array(laid.length), middle = laid.length >> 1;
    for (let i = 0; i < size; i += 1) for (let c = 0; c < 3; c += 1) {
      let sum = 0;
      for (let k = 0; k < laid.length; k += 1) { here[k] = laid[k]!.data[i * 4 + c]!; sum += here[k]!; }
      if (how === 'calm') { out.data[i * 4 + c] = sum / laid.length; continue; }
      here.sort();
      out.data[i * 4 + c] = laid.length % 2 ? here[middle]! : (here[middle - 1]! + here[middle]!) / 2;
    }
    return out;
  }
  const weights = laid.map(picture => weightsOf(picture, how));
  for (let i = 0; i < size; i += 1) { let sum = 0; for (const one of weights) sum += one[i]!; for (const one of weights) one[i]! /= sum; }
  const levels = Math.max(1, Math.floor(Math.log2(Math.min(width, height))) - 1), total: Plane[][] = [[], [], []];
  laid.forEach((picture, k) => {
    const heavy: Plane[] = [{ width, height, values: weights[k]! }];
    while (heavy.length < levels) heavy.push(half(heavy.at(-1)!));
    for (let c = 0; c < 3; c += 1) {
      let now: Plane = { width, height, values: Float32Array.from({ length: size }, (_unused, i) => picture.data[i * 4 + c]!) };
      for (let level = 0; level < levels; level += 1) {
        const small = level < levels - 1 ? half(now) : undefined, sum = total[c]![level] ??= { width: now.width, height: now.height, values: new Float32Array(now.values.length) }, share = heavy[level]!.values;
        if (small) addDouble(now, small, -1);
        for (let i = 0; i < share.length; i += 1) sum.values[i]! += now.values[i]! * share[i]!;
        if (small) now = small;
      }
    }
  });
  total.forEach((planes, c) => { for (let level = levels - 2; level >= 0; level -= 1) addDouble(planes[level]!, planes[level + 1]!, 1); for (let i = 0; i < size; i += 1) if (how === 'focus') out.data[i * 4 + c] = planes[0]!.values[i]!; });
  if (how === 'light') spreadOut(total.map(planes => planes[0]!.values), out);
  return out;
}
