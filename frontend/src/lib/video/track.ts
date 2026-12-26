/**
 * Following one area of a video from picture to picture: pyramidal Lucas–Kanade flow on a grid of points, each
 * checked by tracking it back again, and a search for the original look when the area is lost. Xroga's own code; the
 * method is described by Bouguet and used by OpenCV's lk_track sample.
 */
import type { Region } from './requests';

export interface Grey { width: number; height: number; data: Float32Array }
export interface Sighting { time: number; region: Region; found: boolean }

export function greyOf(rgba: Uint8ClampedArray, width: number, height: number): Grey {
  const data = new Float32Array(width * height);
  for (let i = 0; i < data.length; i += 1) data[i] = 0.299 * rgba[i * 4]! + 0.587 * rgba[i * 4 + 1]! + 0.114 * rgba[i * 4 + 2]!;
  return { width, height, data };
}

function halved(image: Grey): Grey {
  const width = image.width >> 1, height = image.height >> 1, data = new Float32Array(width * height);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const at = 2 * y * image.width + 2 * x;
    data[y * width + x] = (image.data[at]! + image.data[at + 1]! + image.data[at + image.width]! + image.data[at + image.width + 1]!) / 4;
  }
  return { width, height, data };
}
export const pyramid = (image: Grey) => { const levels = [image]; while (levels.length < 4 && Math.min(levels.at(-1)!.width, levels.at(-1)!.height) >= 32) levels.push(halved(levels.at(-1)!)); return levels; };

const HALF = 6;
function sample(image: Grey, x: number, y: number): number {
  const left = Math.max(0, Math.min(image.width - 2, Math.floor(x))), top = Math.max(0, Math.min(image.height - 2, Math.floor(y)));
  const a = Math.max(0, Math.min(1, x - left)), b = Math.max(0, Math.min(1, y - top)), at = top * image.width + left;
  return (image.data[at]! * (1 - a) + image.data[at + 1]! * a) * (1 - b) + (image.data[at + image.width]! * (1 - a) + image.data[at + image.width + 1]! * a) * b;
}

const SPAN = 2 * HALF + 1;
// Reused for every point: a video asks for this many thousands of times.
const patch = new Float32Array(SPAN * SPAN), gx = new Float32Array(SPAN * SPAN), gy = new Float32Array(SPAN * SPAN), rim = new Float32Array((SPAN + 2) * (SPAN + 2));
/** A square of the picture around a point that need not lie on a pixel. */
function square(image: Grey, x: number, y: number, half: number, out: Float32Array) {
  const size = 2 * half + 1, left = Math.floor(x) - half, top = Math.floor(y) - half, a = x - Math.floor(x), b = y - Math.floor(y), { width, height, data } = image;
  if (left < 0 || top < 0 || left + size >= width || top + size >= height) { for (let v = 0, i = 0; v < size; v += 1) for (let u = 0; u < size; u += 1, i += 1) out[i] = sample(image, x + u - half, y + v - half); return; }
  const p = (1 - a) * (1 - b), q = a * (1 - b), r = (1 - a) * b, s = a * b;
  for (let v = 0, i = 0; v < size; v += 1) for (let u = 0, at = (top + v) * width + left; u < size; u += 1, i += 1, at += 1) out[i] = data[at]! * p + data[at + 1]! * q + data[at + width]! * r + data[at + width + 1]! * s;
}

type Point = [number, number];
/** Where a point went, or nothing when the picture around it has no detail to follow or it left the frame. */
export function flowBetween(from: readonly Grey[], to: readonly Grey[], [px, py]: Point): Point | undefined {
  let dx = 0, dy = 0;
  for (let level = from.length - 1; level >= 0; level -= 1) {
    const scale = 1 / 2 ** level, x = px * scale, y = py * scale, a = from[level]!, b = to[level]!;
    dx *= 2; dy *= 2;
    let xx = 0, xy = 0, yy = 0;
    square(a, x, y, HALF + 1, rim);
    for (let v = 0, i = 0; v < SPAN; v += 1) for (let u = 0, at = (v + 1) * (SPAN + 2) + 1; u < SPAN; u += 1, i += 1, at += 1) {
      const ix = (rim[at + 1]! - rim[at - 1]!) / 2, iy = (rim[at + SPAN + 2]! - rim[at - SPAN - 2]!) / 2;
      patch[i] = rim[at]!; gx[i] = ix; gy[i] = iy;
      xx += ix * ix; xy += ix * iy; yy += iy * iy;
    }
    const det = xx * yy - xy * xy, weakest = (xx + yy - Math.sqrt((xx - yy) ** 2 + 4 * xy * xy)) / 2;
    // A flat or striped patch can slide without changing, so its movement is unknown.
    if (weakest / patch.length < 1.5) { if (level) continue; return; }
    for (let turn = 0; turn < 10; turn += 1) {
      let bx = 0, by = 0;
      square(b, x + dx, y + dy, HALF, rim);
      for (let i = 0; i < patch.length; i += 1) { const difference = patch[i]! - rim[i]!; bx += difference * gx[i]!; by += difference * gy[i]!; }
      const mx = (yy * bx - xy * by) / det, my = (xx * by - xy * bx) / det;
      dx += mx; dy += my;
      if (mx * mx + my * my < 0.002) break;
    }
  }
  const x = px + dx, y = py + dy;
  return Number.isFinite(x) && Number.isFinite(y) && x >= 0 && y >= 0 && x < to[0]!.width && y < to[0]!.height ? [x, y] : undefined;
}

const middle = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1]!;

interface Look { values: Float32Array; size: number }
const LOOK = 16;
function lookOf(image: Grey, x: number, y: number, width: number, height: number): Look {
  const values = new Float32Array(LOOK * LOOK);
  let mean = 0;
  for (let v = 0; v < LOOK; v += 1) for (let u = 0; u < LOOK; u += 1) mean += values[v * LOOK + u] = sample(image, x + (u + 0.5) * width / LOOK, y + (v + 0.5) * height / LOOK);
  mean /= values.length;
  let size = 1e-6;
  for (let i = 0; i < values.length; i += 1) { values[i]! -= mean; size += values[i]! ** 2; }
  return { values, size: Math.sqrt(size) };
}
/** 1 is the same look, 0 is unrelated; brightness and contrast do not matter. */
const alike = (a: Look, b: Look) => { let sum = 0; for (let i = 0; i < a.values.length; i += 1) sum += a.values[i]! * b.values[i]!; return sum / (a.size * b.size); };

/** Follows an area through pictures given in time order. Times where it was not seen are marked, never guessed. */
export function createTracker(first: Grey, region: Region) {
  const { width: W, height: H } = first;
  let box = { x: region[0] * W, y: region[1] * H, width: region[2] * W, height: region[3] * H };
  const start = { ...box }, look = lookOf(first, box.x, box.y, box.width, box.height);
  let before = pyramid(first), found = true;
  const asRegion = (): Region => [box.x / W, box.y / H, box.width / W, box.height / H];
  const search = (image: Grey) => {
    let best = 0, at = box;
    // Coarse first, then around the best place.
    for (const size of [1, 0.8, 1.25]) {
      const width = box.width * size, height = box.height * size, sx = Math.max(2, width / 6), sy = Math.max(2, height / 6);
      for (let y = 0; y + height <= H; y += sy) for (let x = 0; x + width <= W; x += sx) {
        const score = alike(look, lookOf(image, x, y, width, height));
        if (score > best) { best = score; at = { x, y, width, height }; }
      }
    }
    for (let step = Math.max(1, box.width / 12); step >= 0.5; step /= 2) for (const [mx, my] of [[-step, 0], [step, 0], [0, -step], [0, step]] as const) {
      const score = alike(look, lookOf(image, at.x + mx, at.y + my, at.width, at.height));
      if (score > best) { best = score; at = { ...at, x: at.x + mx, y: at.y + my }; }
    }
    return { best, at };
  };
  return {
    region: asRegion,
    next(image: Grey, time: number): Sighting {
      const after = pyramid(image);
      if (found) {
        const moved: Array<{ from: Point; to: Point }> = [];
        for (let v = 1; v <= 6; v += 1) for (let u = 1; u <= 6; u += 1) {
          const from: Point = [box.x + box.width * u / 7, box.y + box.height * v / 7];
          if (from[0] < 0 || from[1] < 0 || from[0] >= W || from[1] >= H) continue;
          const to = flowBetween(before, after, from), back = to && flowBetween(after, before, to);
          if (to && back && Math.abs(back[0] - from[0]) < 1 && Math.abs(back[1] - from[1]) < 1) moved.push({ from, to });
        }
        if (moved.length >= 5) {
          const dx = middle(moved.map(one => one.to[0] - one.from[0])), dy = middle(moved.map(one => one.to[1] - one.from[1])), cx = box.x + box.width / 2, cy = box.y + box.height / 2;
          const grown = moved.flatMap(({ from, to }) => { const old = Math.hypot(from[0] - cx, from[1] - cy); return old > Math.min(box.width, box.height) / 5 ? [Math.hypot(to[0] - cx - dx, to[1] - cy - dy) / old] : []; });
          const scale = grown.length >= 5 ? Math.max(0.9, Math.min(1.1, middle(grown))) : 1;
          const width = Math.min(W, Math.max(start.width / 4, box.width * scale)), height = Math.min(H, Math.max(start.height / 4, box.height * scale));
          box = { x: cx + dx - width / 2, y: cy + dy - height / 2, width, height };
          const inside = box.x + box.width / 2 > 0 && box.y + box.height / 2 > 0 && box.x + box.width / 2 < W && box.y + box.height / 2 < H;
          // Small errors add up, so the area must still resemble what was pointed at.
          found = inside && alike(look, lookOf(image, box.x, box.y, box.width, box.height)) > 0.35;
        } else found = alike(look, lookOf(image, box.x, box.y, box.width, box.height)) > 0.9;
      }
      if (!found) {
        const { best, at } = search(image);
        if (best > 0.8) { box = at; found = true; }
      }
      before = after;
      return { time, region: asRegion(), found };
    },
  };
}

/** Times during which the area was not seen, as ranges. */
export function lostSpans(path: readonly Sighting[]): Array<{ start: number; end: number }> {
  const spans: Array<{ start: number; end: number }> = [];
  path.forEach((one, i) => {
    if (one.found) return;
    const end = path[i + 1]?.time ?? one.time, last = spans.at(-1);
    if (last && path[i - 1] && !path[i - 1]!.found) last.end = end; else spans.push({ start: one.time, end });
  });
  return spans;
}

/** Where the area is at a moment, between the two nearest sightings. */
export function placeAt(path: readonly Sighting[], time: number): Region | undefined {
  if (!path.length) return;
  let i = path.findIndex(one => one.time >= time);
  if (i < 0) i = path.length - 1;
  const b = path[i]!, a = path[Math.max(0, i - 1)]!;
  if (a === b || b.time <= a.time) return b.region;
  const mix = Math.max(0, Math.min(1, (time - a.time) / (b.time - a.time)));
  return a.region.map((value, k) => value * (1 - mix) + b.region[k]! * mix) as Region;
}
