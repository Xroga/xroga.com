/**
 * More that can be done to a picture: looks, lenses, a flat view out of a 360° recording, and which moment makes the best
 * still. The functions over plain points are pure; the few that draw say so. Xroga's own code.
 */
import { canvasOf, drawing } from './decoder';
import type { Rgba } from './pixels';
import { tableOf, type Grade } from './grade';
import { tabled, type ColourTable } from './texts';

export interface Extras {
  /** An attached colour table, by its name; `print` tells two files of one name apart. */ lut?: { name: string; amount: number; print: string };
  /** Film grain, torn colours, large squares, few colours; each 0 to 1. */ grain: number; glitch: number; pixelate: number; posterize: number;
  /** Degrees around the colour circle. */ hue: number;
  /** Curves, tones, tints and single colours. */ grade?: Grade;
  /** Only this colour stays, everything else turns grey. */ only?: [number, number, number];
  /** The colours of this picture are taken over. */ like?: string;
  /** Sharp only in a band, like a small model; the middle of the band from 0 to 1. */ tilt?: number;
}
export const plainPoints = (more: Extras) => !more.grain && !more.glitch && !more.posterize && !more.only && !more.like && !more.lut && !more.grade;

const chroma = (r: number, g: number, b: number): [number, number] => [-0.169 * r - 0.331 * g + 0.5 * b, 0.5 * r - 0.419 * g - 0.081 * b];

/** The average and spread of brightness and colour over a few pictures. */
export function moodOf(pictures: readonly Rgba[]): { mean: number[]; spread: number[] } {
  const sum = [0, 0, 0], square = [0, 0, 0];
  let count = 0;
  for (const { data } of pictures) for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < 128) continue;
    const r = data[i]!, g = data[i + 1]!, b = data[i + 2]!, all = [0.299 * r + 0.587 * g + 0.114 * b, ...chroma(r, g, b)];
    all.forEach((value, c) => { sum[c]! += value; square[c]! += value * value; });
    count += 1;
  }
  const mean = sum.map(value => value / Math.max(1, count));
  return { mean, spread: square.map((value, c) => Math.sqrt(Math.max(1, value / Math.max(1, count) - mean[c]! ** 2))) };
}
export type Match = { from: { mean: number[]; spread: number[] }; to: { mean: number[]; spread: number[] } };

/** Works on the points of one picture. `turn` numbers the picture, so grain and tears move. */
export function touchedUp(image: Rgba, more: Extras, turn: number, match?: Match, table?: ColourTable): void {
  const { data, width, height } = image;
  if (more.grade) tabled(data, tableOf(more.grade));
  if (table && more.lut) tabled(data, table, more.lut.amount);
  if (match) {
    const by = [0, 1, 2].map(c => Math.max(0.4, Math.min(2.2, match.to.spread[c]! / match.from.spread[c]!)));
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i]!, g = data[i + 1]!, b = data[i + 2]!, [cb, cr] = chroma(r, g, b);
      const y = (0.299 * r + 0.587 * g + 0.114 * b - match.from.mean[0]!) * by[0]! + match.to.mean[0]!, u = (cb - match.from.mean[1]!) * by[1]! + match.to.mean[1]!, v = (cr - match.from.mean[2]!) * by[2]! + match.to.mean[2]!;
      data[i] = y + 1.402 * v; data[i + 1] = y - 0.344 * u - 0.714 * v; data[i + 2] = y + 1.772 * u;
    }
  }
  if (more.only) {
    const [cb, cr] = chroma(...more.only), strength = Math.max(12, Math.hypot(cb, cr));
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i]!, g = data[i + 1]!, b = data[i + 2]!, [u, v] = chroma(r, g, b), size = Math.hypot(u, v), along = size > 6 ? (u * cb + v * cr) / size / strength : 0;
      const keep = Math.max(0, Math.min(1, (along - 0.8) / 0.12)) * Math.min(1, size / 18);
      if (keep < 1) { const grey = 0.299 * r + 0.587 * g + 0.114 * b; data[i] = grey + (r - grey) * keep; data[i + 1] = grey + (g - grey) * keep; data[i + 2] = grey + (b - grey) * keep; }
    }
  }
  if (more.posterize) { const step = 255 / Math.max(1, Math.round(8 - 6 * more.posterize)); for (let i = 0; i < data.length; i += 1) if (i % 4 !== 3) data[i] = Math.round(data[i]! / step) * step; }
  let seed = (turn * 2654435761 + 1) >>> 0;
  const dice = () => { seed ^= seed << 13; seed >>>= 0; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed / 2 ** 32; };
  if (more.glitch) {
    // Bands slide sideways and red and blue come apart; most of the time a little, now and then a lot.
    const burst = Math.sin(turn * 0.7) * Math.sin(turn * 0.23) > 0.3 ? 1 : 0.25, apart = Math.round(width * 0.012 * more.glitch * (0.6 + burst)), before = new Uint8ClampedArray(data);
    for (let y = 0; y < height;) {
      const tall = Math.max(2, Math.round(height * (0.01 + dice() * 0.09))), shift = dice() < 0.3 * burst ? Math.round((dice() - 0.5) * width * 0.16 * more.glitch) : 0;
      for (let v = y; v < Math.min(height, y + tall); v += 1) for (let x = 0; x < width; x += 1) {
        const at = (v * width + x) * 4, from = (one: number) => (v * width + Math.max(0, Math.min(width - 1, one))) * 4;
        data[at] = before[from(x + shift + apart)]!; data[at + 1] = before[from(x + shift) + 1]!; data[at + 2] = before[from(x + shift - apart) + 2]!;
      }
      y += tall;
    }
  }
  if (more.grain) { const strong = more.grain * 46; for (let i = 0; i < data.length; i += 4) { const value = (dice() - 0.5) * strong; data[i]! += value; data[i + 1]! += value; data[i + 2]! += value; } }
}

/** Draws: large squares, and a band that stays sharp while the rest softens. */
export function redrawn(context: CanvasRenderingContext2D, more: Extras, { width, height }: { width: number; height: number }) {
  if (more.pixelate) {
    const across = Math.max(4, Math.round(width / (4 + more.pixelate * Math.max(width, height) / 18))), small = canvasOf(across, Math.max(4, across * height / width)), tiny = drawing(small);
    tiny.imageSmoothingQuality = 'high'; tiny.drawImage(context.canvas, 0, 0, small.width, small.height);
    context.imageSmoothingEnabled = false; context.clearRect(0, 0, width, height); context.drawImage(small, 0, 0, width, height); context.imageSmoothingEnabled = true;
  }
  if (more.tilt !== undefined) {
    const soft = canvasOf(width, height), over = drawing(soft);
    over.filter = `blur(${(Math.max(width, height) / 160).toFixed(1)}px) saturate(1.15)`; over.drawImage(context.canvas, 0, 0); over.filter = 'none';
    const mask = over.createLinearGradient(0, 0, 0, height), at = (value: number) => Math.max(0, Math.min(1, value));
    mask.addColorStop(at(more.tilt - 0.32), 'rgba(0,0,0,1)'); mask.addColorStop(at(more.tilt - 0.09), 'rgba(0,0,0,0)'); mask.addColorStop(at(more.tilt + 0.09), 'rgba(0,0,0,0)'); mask.addColorStop(at(more.tilt + 0.32), 'rgba(0,0,0,1)');
    over.globalCompositeOperation = 'destination-in'; over.fillStyle = mask; over.fillRect(0, 0, width, height);
    context.drawImage(soft, 0, 0);
  }
}

/** How much a picture must grow so that turning it by a few degrees leaves no empty corner. */
export function growFor(degrees: number, { width, height }: { width: number; height: number }): number {
  const a = Math.abs(degrees) * Math.PI / 180;
  return Math.max(Math.cos(a) + Math.sin(a) * height / width, Math.cos(a) + Math.sin(a) * width / height);
}

/** Where every point of the new picture is read in the old one. Worked out once and used for every picture. */
export interface Lookup { width: number; height: number; x: Float32Array; y: Float32Array }
export interface View { yaw: number; pitch: number; zoom: number }
/** A flat view into a 360° picture (equirectangular, 2:1), as a camera standing in its middle would see it. */
export function viewInto(from: { width: number; height: number }, to: { width: number; height: number }, view: View): Lookup {
  const x = new Float32Array(to.width * to.height), y = new Float32Array(to.width * to.height), reach = Math.tan(Math.PI / 4) / view.zoom, yaw = view.yaw * Math.PI / 180, pitch = view.pitch * Math.PI / 180;
  for (let v = 0; v < to.height; v += 1) for (let u = 0; u < to.width; u += 1) {
    const right = (2 * (u + 0.5) / to.width - 1) * reach, up = (1 - 2 * (v + 0.5) / to.height) * reach * to.height / to.width, y1 = up * Math.cos(pitch) + Math.sin(pitch), z1 = Math.cos(pitch) - up * Math.sin(pitch);
    const across = Math.atan2(right, z1) + yaw, high = Math.atan2(y1, Math.hypot(right, z1)), i = v * to.width + u;
    x[i] = (((across / (2 * Math.PI) + 0.5) % 1 + 1) % 1) * from.width - 0.5; y[i] = (0.5 - high / Math.PI) * from.height - 0.5;
  }
  return { ...to, x, y };
}
/** Straightens the bent lines of a wide lens (above 0) or bends straight ones (below 0). */
export function straightened(size: { width: number; height: number }, amount: number): Lookup {
  const { width, height } = size, x = new Float32Array(width * height), y = new Float32Array(width * height), half = Math.hypot(width, height) / 2, k = -amount * 0.5, edge = Math.min(width, height) / 2 / half, fill = amount > 0 ? 1 : 1 / (1 + k * edge * edge);
  for (let v = 0; v < height; v += 1) for (let u = 0; u < width; u += 1) {
    const dx = (u - width / 2) / half * fill, dy = (v - height / 2) / half * fill, by = 1 + k * (dx * dx + dy * dy), i = v * width + u;
    x[i] = dx * by * half + width / 2; y[i] = dy * by * half + height / 2;
  }
  return { ...size, x, y };
}
export function lookedUp(image: Rgba, map: Lookup, round = false): Uint8ClampedArray<ArrayBuffer> {
  const { data, width, height } = image, out = new Uint8ClampedArray(map.width * map.height * 4);
  for (let i = 0; i < map.x.length; i += 1) {
    const x = map.x[i]!, y = Math.max(0, Math.min(height - 1.001, map.y[i]!)), x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    if (!round && (x < -0.5 || x > width - 0.5 || map.y[i]! < -0.5 || map.y[i]! > height - 0.5)) continue;
    const left = round ? (x0 + width) % width : Math.max(0, x0), right = round ? (x0 + 1) % width : Math.min(width - 1, x0 + 1), below = Math.min(height - 1, y0 + 1);
    const a = (y0 * width + left) * 4, b = (y0 * width + right) * 4, c = (below * width + left) * 4, d = (below * width + right) * 4;
    for (let k = 0; k < 4; k += 1) out[i * 4 + k] = (data[a + k]! * (1 - fx) + data[b + k]! * fx) * (1 - fy) + (data[c + k]! * (1 - fx) + data[d + k]! * fx) * fy + 0.5;
  }
  return out;
}

/** The black bars around a film, as the area that is left. Dark scenes do not count: a bar is dark in every picture. */
export function withoutBars(pictures: readonly Rgba[]): [number, number, number, number] | undefined {
  const [first] = pictures;
  if (!first) return;
  const { width, height } = first, lit = (x: number, y: number) => pictures.some(({ data }) => { const i = (y * width + x) * 4; return data[i]! + data[i + 1]! + data[i + 2]! > 72; });
  const row = (y: number) => { let count = 0; for (let x = 0; x < width; x += 1) if (lit(x, y)) count += 1; return count > width * 0.02; }, column = (x: number) => { let count = 0; for (let y = 0; y < height; y += 1) if (lit(x, y)) count += 1; return count > height * 0.02; };
  let top = 0, bottom = height, left = 0, right = width;
  while (top < height && !row(top)) top += 1;
  if (top === height) return;
  while (!row(bottom - 1)) bottom -= 1;
  while (!column(left)) left += 1;
  while (!column(right - 1)) right -= 1;
  if (bottom - top > height * 0.985 && right - left > width * 0.985) return;
  // One point inside the edge, since the small copy mixes bar and picture there.
  const inset = (low: number, high: number, size: number): [number, number] => [low ? (low + 1) / size : 0, high < size ? (high - 1) / size : 1], [x0, x1] = inset(left, right, width), [y0, y1] = inset(top, bottom, height);
  return x1 - x0 > 0.2 && y1 - y0 > 0.2 ? [x0, y0, x1 - x0, y1 - y0] : undefined;
}

/** How well a picture would do as the still that stands for a video: sharp, neither dark nor burnt out, and colourful. */
export function appeal({ data, width, height }: Rgba): number {
  let light = 0, edge = 0, colour = 0, clipped = 0;
  const grey = (i: number) => 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!;
  for (let y = 0; y < height - 1; y += 1) for (let x = 0; x < width - 1; x += 1) {
    const i = (y * width + x) * 4, g = grey(i);
    light += g; edge += Math.min(60, Math.abs(g - grey(i + 4)) + Math.abs(g - grey(i + width * 4)));
    colour += Math.max(data[i]!, data[i + 1]!, data[i + 2]!) - Math.min(data[i]!, data[i + 1]!, data[i + 2]!);
    if (g < 12 || g > 246) clipped += 1;
  }
  const count = (width - 1) * (height - 1), mean = light / count;
  return Math.sqrt(edge / count) * 1.4 + Math.sqrt(colour / count) * 0.6 - Math.abs(mean - 122) / 26 - clipped / count * 8;
}
