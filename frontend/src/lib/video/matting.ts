/**
 * A subject cut out of a moving video, picture by picture, down to strands of hair. A model on the device says how
 * much each spot belongs to the subject; the full picture then draws the fine edge (the guided filter of He, Sun and Tang),
 * and calm places keep their value from one picture to the next so the edge does not flicker. Xroga's own code.
 */
import { askLocal } from '../local/ai';
import { cleanEdges } from './cutout';
import { canvasOf, drawing } from './decoder';
import { smoothed, type Rgba } from './pixels';

/** Fits rough values, made small, to the edges of the full picture. */
export function refined(picture: Rgba, small: Rgba, rough: ArrayLike<number>, reach = 3, soft = 4e-4): Uint8ClampedArray {
  const { width: w, height: h, data } = small, size = w * h, light = new Float32Array(size), value = new Float32Array(size), both = new Float32Array(size), square = new Float32Array(size);
  for (let i = 0; i < size; i += 1) { const l = light[i] = (0.299 * data[i * 4]! + 0.587 * data[i * 4 + 1]! + 0.114 * data[i * 4 + 2]!) / 255, v = value[i] = rough[i]! / 255; both[i] = l * v; square[i] = l * l; }
  const [ml, mv, mb, ms] = [light, value, both, square].map(one => smoothed(one, w, h, reach)) as [Float32Array, Float32Array, Float32Array, Float32Array], slope = new Float32Array(size), base = new Float32Array(size);
  for (let i = 0; i < size; i += 1) { slope[i] = (mb[i]! - ml[i]! * mv[i]!) / (ms[i]! - ml[i]! ** 2 + soft); base[i] = mv[i]! - slope[i]! * ml[i]!; }
  const a = smoothed(slope, w, h, reach), b = smoothed(base, w, h, reach), W = picture.width, H = picture.height, out = new Uint8ClampedArray(W * H);
  const xs = Array.from({ length: W }, (_unused, x) => Math.max(0, Math.min(w - 1, (x + 0.5) * w / W - 0.5)));
  for (let y = 0; y < H; y += 1) {
    const v = Math.max(0, Math.min(h - 1, (y + 0.5) * h / H - 0.5)), y0 = Math.floor(v), fy = v - y0, r0 = y0 * w, r1 = Math.min(h - 1, y0 + 1) * w;
    for (let x = 0; x < W; x += 1) {
      const u = xs[x]!, x0 = u | 0, x1 = x0 + 1 < w ? x0 + 1 : x0, fx = u - x0, i = y * W + x, j = i * 4;
      const p = (1 - fx) * (1 - fy), q = fx * (1 - fy), r = (1 - fx) * fy, s = fx * fy, k0 = r0 + x0, k1 = r0 + x1, k2 = r1 + x0, k3 = r1 + x1;
      const near = value[k0]! * p + value[k1]! * q + value[k2]! * r + value[k3]! * s;
      // Well inside and well outside nothing is left to decide.
      if (near < 0.004 || near > 0.996) { out[i] = near > 0.5 ? 255 : 0; continue; }
      const l = (0.299 * picture.data[j]! + 0.587 * picture.data[j + 1]! + 0.114 * picture.data[j + 2]!) / 255;
      const fine = (a[k0]! * p + a[k1]! * q + a[k2]! * r + a[k3]! * s) * l + b[k0]! * p + b[k1]! * q + b[k2]! * r + b[k3]! * s;
      out[i] = ((fine * 0.6 + near * 0.4) - 0.04) / 0.92 * 255;
    }
  }
  return out;
}
/** Values that hardly changed stay as they were; a real movement is taken over at once. */
export function calmed(now: Float32Array, before: Float32Array | undefined): Float32Array {
  if (before?.length === now.length) for (let i = 0; i < now.length; i += 1) { const gap = Math.abs(now[i]! - before[i]!); if (gap < 40) now[i] = before[i]! + (now[i]! - before[i]!) * (0.35 + 0.65 * gap / 40); }
  return now;
}

export interface Cutter { cut(layer: CanvasRenderingContext2D, fresh: boolean): Promise<void>; /** The largest share of a picture that was subject. */ most(): number }
export function createCutter(tools: { signal?: AbortSignal; onProgress?: (part: number | undefined, text: string) => void; mask: boolean }): Cutter {
  const S = 1024, tiny = drawing(canvasOf(S, S), true);
  let before: Float32Array | undefined, shown: Uint8ClampedArray | undefined, most = 0;
  return {
    most: () => most,
    async cut(layer, fresh) {
      const { width, height } = layer.canvas;
      // The model sees every picture as a square of this size, so it is drawn that way at once.
      tiny.clearRect(0, 0, S, S); tiny.imageSmoothingQuality = 'high'; tiny.drawImage(layer.canvas, 0, 0, S, S);
      const small = tiny.getImageData(0, 0, S, S);
      // A picture that is the same as the last one needs no second look.
      let changed = !shown || fresh ? 1 : 0;
      for (let i = 0; !changed && i < small.data.length; i += 1) if (Math.abs(small.data[i]! - shown![i]!) > 3) changed = 1;
      if (changed) {
        const found = await askLocal('matte', { image: small }, { ...(tools.signal ? { signal: tools.signal } : {}), onProgress: text => { if (/^(Downloading|Opening)/.test(text)) tools.onProgress?.(undefined, text); } });
        before = calmed(Float32Array.from(found), fresh ? undefined : before); shown = small.data;
      }
      most = Math.max(most, before!.reduce((sum, value) => sum + value, 0) / 255 / before!.length);
      const image = layer.getImageData(0, 0, width, height), alpha = refined(image, small, before!);
      if (tools.mask) for (let i = 0; i < alpha.length; i += 1) { image.data[i * 4] = image.data[i * 4 + 1] = image.data[i * 4 + 2] = alpha[i]!; image.data[i * 4 + 3] = 255; }
      else { cleanEdges(image, alpha); for (let i = 0; i < alpha.length; i += 1) image.data[i * 4 + 3] = Math.min(image.data[i * 4 + 3]!, alpha[i]!); }
      layer.putImageData(image, 0, 0);
    },
  };
}
