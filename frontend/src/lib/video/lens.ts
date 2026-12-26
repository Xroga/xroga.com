/**
 * A wide-open lens: what is at the chosen distance stays sharp and the rest softens the more the farther it is from
 * that distance. Colours of sharp things are kept out of the blur behind them, so no glow stands around a person.
 * Xroga's own code.
 */
export interface Lens { focus?: [number, number]; strength: number }
interface Rgba { width: number; height: number; data: Uint8ClampedArray }

export function readLens(value: unknown): Lens | string | undefined {
  if (value === undefined || value === false) return undefined;
  if (value !== true && typeof value !== 'object') return 'portrait is true or {"focus":[x,y],"strength":0.6}';
  const item = value === true ? {} : value as Record<string, unknown>, focus = item.focus;
  if (focus !== undefined && !(Array.isArray(focus) && focus.length === 2 && focus.every(n => typeof n === 'number' && n >= 0 && n <= 1))) return 'portrait focus is [x, y] as fractions of the picture';
  return { strength: typeof item.strength === 'number' ? Math.max(0.05, Math.min(1, item.strength)) : 0.6, ...(focus ? { focus: focus as [number, number] } : {}) };
}

/** Without a chosen point, the nearer part of the middle of the picture is taken: usually the person or thing. */
export function focusDepth(map: ArrayLike<number>, width: number, height: number, focus?: readonly [number, number]): number {
  const [cx, cy, rx, ry] = focus ? [focus[0], focus[1], 0.02, 0.02] : [0.5, 0.55, 0.25, 0.3];
  const seen: number[] = [];
  for (let y = Math.max(0, Math.floor((cy - ry) * height)); y < Math.min(height, Math.ceil((cy + ry) * height)); y += 1)
    for (let x = Math.max(0, Math.floor((cx - rx) * width)); x < Math.min(width, Math.ceil((cx + rx) * width)); x += 1) seen.push(map[y * width + x]!);
  seen.sort((a, b) => a - b);
  return seen.length ? seen[Math.floor(seen.length * (focus ? 0.5 : 0.8))]! : 255;
}

/** A soft blur of `radius` points in which every point counts as much as its weight. */
function softened(data: Uint8ClampedArray, weight: Float32Array, width: number, height: number, radius: number): Float32Array {
  const n = width * height;
  let now = new Float32Array(n * 4), next = new Float32Array(n * 4);
  for (let i = 0; i < n; i += 1) { const w = weight[i]!; now[i * 4] = data[i * 4]! * w; now[i * 4 + 1] = data[i * 4 + 1]! * w; now[i * 4 + 2] = data[i * 4 + 2]! * w; now[i * 4 + 3] = w; }
  // Three box blurs across and down look like one smooth lens blur.
  for (let pass = 0; pass < 6; pass += 1) {
    const across = pass % 2 === 0, lines = across ? height : width, long = across ? width : height, step = across ? 4 : width * 4;
    for (let line = 0; line < lines; line += 1) {
      const start = (across ? line * width : line) * 4;
      for (let c = 0; c < 4; c += 1) {
        let sum = 0;
        for (let k = -radius; k <= radius; k += 1) sum += now[start + Math.max(0, Math.min(long - 1, k)) * step + c]!;
        for (let k = 0; k < long; k += 1) {
          next[start + k * step + c] = sum / (radius * 2 + 1);
          sum += now[start + Math.min(long - 1, k + radius + 1) * step + c]! - now[start + Math.max(0, k - radius) * step + c]!;
        }
      }
    }
    [now, next] = [next, now];
  }
  for (let i = 0; i < n; i += 1) { const w = now[i * 4 + 3]!; if (w > 1e-4) { now[i * 4] = now[i * 4]! / w; now[i * 4 + 1] = now[i * 4 + 1]! / w; now[i * 4 + 2] = now[i * 4 + 2]! / w; } else { now[i * 4] = data[i * 4]!; now[i * 4 + 1] = data[i * 4 + 1]!; now[i * 4 + 2] = data[i * 4 + 2]!; } }
  return now;
}

/** The same blur, worked out on a smaller copy when it is wide: a blur holds no fine detail, so none is lost. */
function blurred(data: Uint8ClampedArray, weight: Float32Array, width: number, height: number, radius: number): (i: number, c: number) => number {
  const by = Math.max(1, Math.min(4, Math.floor(radius / 3))), w = Math.ceil(width / by), h = Math.ceil(height / by);
  const small = new Uint8ClampedArray(w * h * 4), light = new Float32Array(w * h), sum = new Float32Array(w * h * 4);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const i = y * width + x, at = Math.floor(y / by) * w + Math.floor(x / by), m = weight[i]!;
    sum[at * 4] += data[i * 4]! * m; sum[at * 4 + 1] += data[i * 4 + 1]! * m; sum[at * 4 + 2] += data[i * 4 + 2]! * m; sum[at * 4 + 3] += m;
    light[at] += 1;
  }
  for (let i = 0; i < w * h; i += 1) { const m = sum[i * 4 + 3]!; for (let c = 0; c < 3; c += 1) small[i * 4 + c] = m ? sum[i * 4 + c]! / m : 0; light[i] = m / light[i]!; }
  const soft = softened(small, light, w, h, Math.max(1, Math.round(radius / by)));
  if (by === 1) return (i, c) => soft[i * 4 + c]!;
  return (i, c) => {
    const x = Math.max(0, Math.min(w - 1, (i % width + 0.5) / by - 0.5)), y = Math.max(0, Math.min(h - 1, (Math.floor(i / width) + 0.5) / by - 0.5));
    const x0 = x | 0, y0 = y | 0, x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), fx = x - x0, fy = y - y0;
    return (soft[(y0 * w + x0) * 4 + c]! * (1 - fx) + soft[(y0 * w + x1) * 4 + c]! * fx) * (1 - fy) + (soft[(y1 * w + x0) * 4 + c]! * (1 - fx) + soft[(y1 * w + x1) * 4 + c]! * fx) * fy;
  };
}

/** Changes the picture in place; `map` gives for every point how near it is, from 0 far to 255 near. */
export function throughLens(image: Rgba, map: ArrayLike<number>, lens: Lens): void {
  const { width, height, data } = image, sharp = focusDepth(map, width, height, lens.focus);
  const far = new Float32Array(width * height);
  for (let i = 0; i < far.length; i += 1) far[i] = Math.max(0, Math.min(1, (Math.abs(map[i]! - sharp) - 18) / 90));
  const widest = Math.max(2, Math.round(Math.max(width, height) * 0.022 * lens.strength));
  const weight = far.map(f => 0.02 + f * f);
  const levels = [0.25, 0.5, 1].map(part => ({ part, picture: blurred(data, weight, width, height, Math.max(1, Math.round(widest * part))) }));
  for (let i = 0; i < far.length; i += 1) {
    const f = far[i]!;
    if (f <= 0) continue;
    const upper = levels.findIndex(level => f <= level.part), high = levels[upper < 0 ? levels.length - 1 : upper]!, low = upper > 0 ? levels[upper - 1]! : undefined;
    const t = Math.max(0, Math.min(1, (f - (low?.part ?? 0)) / (high.part - (low?.part ?? 0))));
    for (let c = 0; c < 3; c += 1) { const under = low ? low.picture(i, c) : data[i * 4 + c]!; data[i * 4 + c] = under + (high.picture(i, c) - under) * t; }
  }
}
