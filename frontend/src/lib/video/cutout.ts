/**
 * Separates a subject from its background without a downloaded model: colour groups of what is surely background
 * (the rim, and everything outside the box the assistant drew) against the rest, refined a few times, then fitted to
 * the picture's own edges. Good on plain, blurred or clearly different backgrounds; `sure` says how far to trust it.
 */
export interface Rgba { width: number; height: number; data: Uint8ClampedArray }
export interface Cutout { alpha: Uint8ClampedArray; sure: number; share: number }

interface Group { mean: [number, number, number]; spread: number; weight: number }
type Colours = Float32Array;

/** Brightness and two colour differences: distances here are closer to what the eye sees than plain RGB. */
function coloursOf({ width, height, data }: Rgba): Colours {
  const out = new Float32Array(width * height * 3);
  for (let i = 0; i < width * height; i += 1) {
    const r = data[i * 4]!, g = data[i * 4 + 1]!, b = data[i * 4 + 2]!, y = 0.299 * r + 0.587 * g + 0.114 * b;
    out[i * 3] = y * 0.7; out[i * 3 + 1] = (b - y) * 0.9; out[i * 3 + 2] = (r - y) * 1.1;
  }
  return out;
}

function groupsOf(colours: Colours, members: readonly number[], count: number): Group[] {
  if (!members.length) return [];
  const step = Math.max(1, Math.floor(members.length / 6000)), picked = members.filter((_one, i) => i % step === 0);
  const far = (i: number, mean: readonly number[]) => (colours[i * 3]! - mean[0]!) ** 2 + (colours[i * 3 + 1]! - mean[1]!) ** 2 + (colours[i * 3 + 2]! - mean[2]!) ** 2;
  const at = (i: number): [number, number, number] => [colours[i * 3]!, colours[i * 3 + 1]!, colours[i * 3 + 2]!];
  // Each new centre is the colour furthest from those already chosen, so the result never depends on chance.
  const means = [at(picked[picked.length >> 1]!)], nearest = picked.map(i => far(i, means[0]!));
  while (means.length < count) {
    let widest = 0;
    nearest.forEach((value, k) => { if (value > nearest[widest]!) widest = k; });
    if (nearest[widest]! < 60) break;
    means.push(at(picked[widest]!));
    picked.forEach((i, k) => { nearest[k] = Math.min(nearest[k]!, far(i, means.at(-1)!)); });
  }
  let groups: Group[] = [];
  for (let turn = 0; turn < 8; turn += 1) {
    const sums = means.map(() => [0, 0, 0, 0, 0]);
    for (const i of picked) {
      let best = 0, least = Infinity;
      means.forEach((mean, k) => { const value = far(i, mean); if (value < least) { least = value; best = k; } });
      const sum = sums[best]!;
      for (let c = 0; c < 3; c += 1) sum[c]! += colours[i * 3 + c]!;
      sum[3]! += 1; sum[4]! += least;
    }
    groups = sums.flatMap((sum, k) => {
      if (!sum[3]) return [];
      means[k] = [sum[0]! / sum[3], sum[1]! / sum[3], sum[2]! / sum[3]];
      return [{ mean: means[k]!, spread: Math.max(16, sum[4]! / sum[3] / 3), weight: sum[3] / picked.length }];
    });
  }
  // A handful of stray pixels is not a colour of the background.
  return groups.filter(group => group.weight > 0.005);
}

function cost(colours: Colours, i: number, groups: readonly Group[]): number {
  let least = Infinity;
  for (const { mean, spread, weight } of groups) {
    const value = ((colours[i * 3]! - mean[0]) ** 2 + (colours[i * 3 + 1]! - mean[1]) ** 2 + (colours[i * 3 + 2]! - mean[2]) ** 2) / (2 * spread) + 1.5 * Math.log(spread) - Math.log(weight);
    if (value < least) least = value;
  }
  return least;
}

/** Mean over a square around every pixel, in time that does not depend on its size. */
function blurred(source: Float32Array, width: number, height: number, radius: number): Float32Array {
  const across = new Float32Array(source.length), out = new Float32Array(source.length);
  const pass = (from: Float32Array, to: Float32Array, lines: number, length: number, next: number, along: number) => {
    for (let line = 0; line < lines; line += 1) {
      const start = line * next;
      let sum = 0, count = 0;
      for (let k = 0; k < Math.min(radius, length); k += 1) { sum += from[start + k * along]!; count += 1; }
      for (let k = 0; k < length; k += 1) {
        if (k + radius < length) { sum += from[start + (k + radius) * along]!; count += 1; }
        if (k - radius - 1 >= 0) { sum -= from[start + (k - radius - 1) * along]!; count -= 1; }
        to[start + k * along] = sum / count;
      }
    }
  };
  pass(source, across, height, width, width, 1);
  pass(across, out, width, height, 1, width);
  return out;
}

/** Straight-line fit of the mask to the picture's brightness in every neighbourhood, so its edge follows the real edge. */
function fit(guide: Float32Array, mask: Float32Array, width: number, height: number, radius: number, softness: number) {
  const mul = (a: Float32Array, b: Float32Array) => { const out = new Float32Array(a.length); for (let i = 0; i < a.length; i += 1) out[i] = a[i]! * b[i]!; return out; };
  const mean = (values: Float32Array) => blurred(values, width, height, radius);
  const g = mean(guide), m = mean(mask), gg = mean(mul(guide, guide)), gm = mean(mul(guide, mask)), slope = new Float32Array(guide.length), base = new Float32Array(guide.length);
  for (let i = 0; i < guide.length; i += 1) { slope[i] = (gm[i]! - g[i]! * m[i]!) / (gg[i]! - g[i]! * g[i]! + softness); base[i] = m[i]! - slope[i]! * g[i]!; }
  return { slope: mean(slope), base: mean(base) };
}

/** Removes specks and fills holes: only pieces of a real size stay. */
function tidy(mask: Uint8Array, width: number, height: number, least: number) {
  const seen = new Uint8Array(mask.length), stack: number[] = [];
  const sizes: Array<{ value: number; members: number[]; rim: boolean }> = [];
  for (let from = 0; from < mask.length; from += 1) {
    if (seen[from]) continue;
    const value = mask[from]!, members: number[] = [];
    let rim = false;
    stack.push(from); seen[from] = 1;
    while (stack.length) {
      const i = stack.pop()!, x = i % width, y = (i / width) | 0;
      members.push(i);
      if (!x || !y || x === width - 1 || y === height - 1) rim = true;
      for (const next of [x ? i - 1 : -1, x < width - 1 ? i + 1 : -1, y ? i - width : -1, y < height - 1 ? i + width : -1]) if (next >= 0 && !seen[next] && mask[next] === value) { seen[next] = 1; stack.push(next); }
    }
    sizes.push({ value, members, rim });
  }
  const largest = Math.max(0, ...sizes.filter(one => one.value).map(one => one.members.length));
  for (const one of sizes) {
    // A gap between an arm and the body is real; a pinhole is noise.
    if (one.value ? one.members.length < Math.max(least, largest * 0.08) : !one.rim && one.members.length < least) for (const i of one.members) mask[i] = one.value ? 0 : 1;
  }
}

/** `small` is a reduced copy of `full`; the mask is found on it and then fitted to every pixel of `full`. */
export function cutOut(full: Rgba, small: Rgba, box?: readonly [number, number, number, number]): Cutout {
  const { width: w, height: h } = small, colours = coloursOf(small), rim = Math.max(1, Math.round(Math.min(w, h) * 0.025));
  const [bx, by, bw, bh] = box ?? [0, 0, 1, 1], left = bx * w, top = by * h, right = (bx + bw) * w, bottom = (by + bh) * h;
  // 1 is surely background. A subject often stands on the lower edge, so that edge alone decides nothing.
  const surely = new Uint8Array(w * h), backs: number[] = [], maybes: number[] = [];
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) {
    const i = y * w + x, outside = x < left || y < top || x >= right || y >= bottom, edge = y < rim || ((x < rim || x >= w - rim) && y < h * 0.8);
    if (box ? outside : edge) { surely[i] = box ? 1 : 0; backs.push(i); } else maybes.push(i);
  }
  // A box drawn around the whole picture leaves nothing outside it, so the rim is used after all.
  if (backs.length < w * h * 0.01) for (let x = 0; x < w; x += 1) for (let y = 0; y < rim; y += 1) backs.push(y * w + x);
  const back = groupsOf(colours, backs, 6), first = maybes.map(i => cost(colours, i, back));
  const usual = backs.map(i => cost(colours, i, back)).sort((a, b) => a - b), limit = usual[Math.floor(usual.length * 0.95)]! + 3;
  let fronts = maybes.filter((_i, k) => first[k]! > limit);
  if (fronts.length < w * h * 0.002) return { alpha: new Uint8ClampedArray(full.width * full.height), sure: 0, share: 0 };
  const guide = new Float32Array(w * h), mask = new Uint8Array(w * h);
  for (let i = 0; i < guide.length; i += 1) guide[i] = (0.299 * small.data[i * 4]! + 0.587 * small.data[i * 4 + 1]! + 0.114 * small.data[i * 4 + 2]!) / 255;
  let hesitation = 0;
  for (let turn = 0; turn < 4; turn += 1) {
    const front = groupsOf(colours, fronts, 6), lean = new Float32Array(w * h);
    hesitation = 0;
    for (let i = 0; i < lean.length; i += 1) {
      const difference = surely[i] ? -9 : cost(colours, i, back) - Math.max(cost(colours, i, front), limit - 6);
      lean[i] = 1 / (1 + Math.exp(-Math.max(-9, Math.min(9, difference / 2))));
    }
    // Neighbours of the same colour decide together.
    const { slope, base } = fit(guide, lean, w, h, Math.max(2, Math.round(Math.min(w, h) / 90)), 0.002);
    fronts = [];
    for (let i = 0; i < mask.length; i += 1) {
      const value = slope[i]! * guide[i]! + base[i]!;
      mask[i] = !surely[i] && value > 0.5 ? 1 : 0;
      if (Math.abs(value - 0.5) < 0.25) hesitation += 1;
      if (mask[i]) fronts.push(i);
    }
    if (!fronts.length) break;
  }
  tidy(mask, w, h, Math.round(w * h * 0.0006));
  let area = 0, border = 0;
  for (let i = 0; i < mask.length; i += 1) { area += mask[i]!; if (mask[i] && ((i % w < w - 1 && !mask[i + 1]) || (i % w && !mask[i - 1]) || (i + w < mask.length && !mask[i + w]) || (i >= w && !mask[i - w]))) border += 1; }
  const { slope, base } = fit(guide, Float32Array.from(mask), w, h, 2, 0.0004), alpha = new Uint8ClampedArray(full.width * full.height);
  const sx = w / full.width, sy = h / full.height;
  for (let y = 0; y < full.height; y += 1) {
    const v = Math.max(0, Math.min(h - 1.001, (y + 0.5) * sy - 0.5)), y0 = Math.floor(v), b = v - y0, y1 = Math.min(h - 1, y0 + 1);
    for (let x = 0; x < full.width; x += 1) {
      const u = Math.max(0, Math.min(w - 1.001, (x + 0.5) * sx - 0.5)), x0 = Math.floor(u), a = u - x0, x1 = Math.min(w - 1, x0 + 1), i = y * full.width + x;
      const between = (values: Float32Array | Uint8Array) => (values[y0 * w + x0]! * (1 - a) + values[y0 * w + x1]! * a) * (1 - b) + (values[y1 * w + x0]! * (1 - a) + values[y1 * w + x1]! * a) * b;
      const near = between(mask);
      // Far from the edge the answer is known; the fit only decides the edge itself.
      const light = (0.299 * full.data[i * 4]! + 0.587 * full.data[i * 4 + 1]! + 0.114 * full.data[i * 4 + 2]!) / 255, value = between(slope) * light + between(base);
      const soft = near > 0.999 && value > 0.7 ? 1 : near < 0.001 && value < 0.3 ? 0 : Math.max(0, Math.min(1, (value - 0.12) / 0.76));
      // What was already see-through stays so.
      alpha[i] = Math.round(soft * full.data[i * 4 + 3]!);
    }
  }
  const share = area / mask.length;
  // Much hesitation, a ragged outline, or nearly all or nothing taken means the colours did not separate.
  const ragged = border / Math.max(1, Math.sqrt(area) * 4), sure = area ? Math.max(0, 1 - hesitation / Math.max(1, border * 6) * 0.5 - Math.max(0, ragged - 2.5) * 0.15) * (share > 0.97 ? 0.3 : 1) : 0;
  return { alpha, sure, share };
}

/** Takes the old background's colour out of half see-through edge pixels, so no halo shows on a new one. */
export function cleanEdges(picture: Rgba, alpha: Uint8ClampedArray): void {
  const { width, height, data } = picture, reach = Math.max(2, Math.round(Math.max(width, height) / 400));
  const source = Uint8ClampedArray.from(data);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const i = y * width + x;
    if (alpha[i]! < 1 || alpha[i]! > 250) continue;
    let r = 0, g = 0, b = 0, count = 0;
    for (let v = -reach; v <= reach; v += 1) for (let u = -reach; u <= reach; u += 1) {
      const near = (y + v) * width + x + u;
      if (y + v < 0 || y + v >= height || x + u < 0 || x + u >= width || alpha[near]! <= 250) continue;
      r += source[near * 4]!; g += source[near * 4 + 1]!; b += source[near * 4 + 2]!; count += 1;
    }
    if (count) { data[i * 4] = r / count; data[i * 4 + 1] = g / count; data[i * 4 + 2] = b / count; }
  }
}

/** The lines of a picture, dark on white: thin where brightness changes most, and weak ones only where they continue a strong one. */
export function outlineOf(picture: Rgba): Uint8ClampedArray {
  const { width: w, height: h, data } = picture, grey = new Float32Array(w * h);
  for (let i = 0; i < grey.length; i += 1) grey[i] = 0.299 * data[i * 4]! + 0.587 * data[i * 4 + 1]! + 0.114 * data[i * 4 + 2]!;
  const soft = blurred(blurred(grey, w, h, 1), w, h, 1), size = new Float32Array(w * h), turn = new Uint8Array(w * h);
  for (let y = 1; y < h - 1; y += 1) for (let x = 1; x < w - 1; x += 1) {
    const i = y * w + x, a = soft[i - w - 1]!, b = soft[i - w]!, c = soft[i - w + 1]!, d = soft[i - 1]!, e = soft[i + 1]!, f = soft[i + w - 1]!, g = soft[i + w]!, k = soft[i + w + 1]!;
    const gx = c + 2 * e + k - a - 2 * d - f, gy = f + 2 * g + k - a - 2 * b - c;
    size[i] = Math.hypot(gx, gy);
    turn[i] = Math.round(((Math.atan2(gy, gx) + Math.PI) % Math.PI) / (Math.PI / 4)) % 4;
  }
  const strongest = Float32Array.from(size).sort(), high = Math.max(30, strongest[Math.floor(strongest.length * 0.93)]!), low = high * 0.4, line = new Uint8Array(w * h), stack: number[] = [];
  const steps = [1, w + 1, w, w - 1];
  for (let i = w + 1; i < size.length - w - 1; i += 1) {
    const step = steps[turn[i]!]!;
    if (size[i]! < low || size[i]! < size[i - step]! || size[i]! < size[i + step]!) continue;
    line[i] = 1;
    if (size[i]! >= high) { line[i] = 2; stack.push(i); }
  }
  while (stack.length) { const i = stack.pop()!; for (const step of [1, w - 1, w, w + 1]) for (const next of [i - step, i + step]) if (line[next] === 1) { line[next] = 2; stack.push(next); } }
  const out = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let i = 0; i < line.length; i += 1) if (line[i] === 2) out[i * 4] = out[i * 4 + 1] = out[i * 4 + 2] = 20;
  return out;
}
