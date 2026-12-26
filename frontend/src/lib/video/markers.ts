/**
 * ArUco markers and AprilTags: found in a picture, drawn, and used as a ruler. Written for Xroga; only the tables of dot
 * patterns are taken over (`markerCodes.ts`). A marker of known size lying on a flat thing gives real lengths on it.
 */
import { MARKER_CODES } from './markerCodes';

export type Spot = [x: number, y: number];
export interface Marker { kind: string; id: number; /** From the marker's own top left, clockwise, in points of the picture. */ corners: [Spot, Spot, Spot, Spot]; /** Dots that were read wrongly and put right. */ wrong: number }
export const MARKER_KINDS = Object.keys(MARKER_CODES);
export const markerKind = (value: unknown): string | undefined => { const asked = String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, ''); return MARKER_KINDS.find(kind => kind.toLowerCase() === asked) ?? (asked === 'aruco' ? 'ArUco4x4' : asked === 'apriltag' ? 'AprilTag36h11' : undefined); };
/** How many wrong dots each family can bear without one marker being taken for another. */
const BEARS: Record<string, number> = { ArUco4x4: 0, ArUco5x5: 1, ArUco6x6: 3, ArUco7x7: 4, ArUcoOriginal: 0, AprilTag36h11: 3, AprilTag25h9: 3 };

const opened = new Map<string, { side: number; codes: Uint8Array[] }>();
/** The markers of a family, each as its dots row by row, 1 for white. */
function family(kind: string) {
  let one = opened.get(kind);
  if (!one) {
    const [side, text] = MARKER_CODES[kind]!, raw = Uint8Array.from(atob(text), letter => letter.charCodeAt(0)), dots = side * side, bytes = Math.ceil(dots / 8);
    one = { side, codes: Array.from({ length: raw.length / bytes }, (_unused, i) => Uint8Array.from({ length: dots }, (_none, k) => {
      const at = k >> 3, held = at === bytes - 1 ? dots - at * 8 : 8;
      return raw[i * bytes + at]! >> (held - 1 - k % 8) & 1;
    })) };
    opened.set(kind, one);
  }
  return one;
}

/** A marker as dots with its black rim, 1 for black. */
export function markerDots(kind: string, id: number): { width: number; height: number; dots: Uint8Array } {
  const { side, codes } = family(kind), code = codes[id];
  if (!code) throw new Error(`${kind} has the numbers 0 to ${codes.length - 1}, not ${id}`);
  const wide = side + 2, dots = new Uint8Array(wide * wide).fill(1);
  for (let y = 0; y < side; y += 1) for (let x = 0; x < side; x += 1) dots[(y + 1) * wide + x + 1] = code[y * side + x] ? 0 : 1;
  return { width: wide, height: wide, dots };
}

/** The change of view that takes a unit square to four corners, as nine numbers. */
export function viewOf([a, b, c, d]: readonly Spot[]): number[] {
  const [x0, y0] = a!, [x1, y1] = b!, [x2, y2] = c!, [x3, y3] = d!, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3, dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, size = dx1 * dy2 - dx2 * dy1 || 1e-12, g = (sx * dy2 - dx2 * sy) / size, h = (dx1 * sy - sx * dy1) / size;
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
}
export const through = (m: readonly number[], x: number, y: number): Spot => { const w = m[6]! * x + m[7]! * y + m[8]!; return [(m[0]! * x + m[1]! * y + m[2]!) / w, (m[3]! * x + m[4]! * y + m[5]!) / w]; };
export function undone(m: readonly number[]): number[] {
  const [a, b, c, d, e, f, g, h, i] = m as [number, number, number, number, number, number, number, number, number];
  return [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d];
}

/** The outline of every dark patch, by walking round it. */
function outlines(dark: Uint8Array, width: number, height: number, least: number): Spot[][] {
  const seen = new Uint8Array(dark.length), found: Spot[][] = [], STEP = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]] as const, inside = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && dark[y * width + x] === 1;
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
    const at = y * width + x;
    if (!dark[at] || seen[at] || (x && dark[at - 1])) continue;
    const line: Spot[] = [];
    let px = x, py = y, from = 4, first = -1;
    for (let steps = 0; steps < 40_000; steps += 1) {
      let to = -1;
      for (let k = 1; k <= 8; k += 1) { const way = (from + k) % 8; if (inside(px + STEP[way]![0], py + STEP[way]![1])) { to = way; break; } }
      if (to < 0 || (px === x && py === y && to === first)) break;
      if (first < 0) first = to;
      line.push([px, py]); seen[py * width + px] = 1;
      px += STEP[to]![0]; py += STEP[to]![1]; from = (to + 4) % 8;
    }
    if (line.length >= least) found.push(line);
  }
  return found;
}
/** Four corners, when the outline is a square seen at an angle. */
function square(line: readonly Spot[]): number[] | undefined {
  let near = 0, far = 0;
  const n = line.length, away = (from: Spot) => line.reduce((best, [x, y], i) => { const reach = (x - from[0]) ** 2 + (y - from[1]) ** 2; return reach > best[1] ? [i, reach] as [number, number] : best; }, [0, -1] as [number, number])[0];
  near = away(line[0]!); far = away(line[near]!);
  const [a, b] = [Math.min(near, far), Math.max(near, far)], tolerance = Math.max(1.5, n * 0.018), split = (from: number, to: number): number[] => {
    const [x0, y0] = line[from % n]!, [x1, y1] = line[to % n]!, long = Math.hypot(x1 - x0, y1 - y0) || 1;
    let best = 0, at = -1;
    for (let i = from + 1; i < to; i += 1) { const [x, y] = line[i % n]!, off = Math.abs((x1 - x0) * (y0 - y) - (x0 - x) * (y1 - y0)) / long; if (off > best) { best = off; at = i; } }
    return best > tolerance ? [...split(from, at), at, ...split(at, to)] : [];
  }, four = [a, ...split(a, b), b, ...split(b, a + n)];
  return four.length === 4 ? four.map(i => i % n).sort((one, other) => one - other) : undefined;
}
/** Each side as the best straight line through its points; corners are where two sides meet, finer than a point. */
function sharpened(line: readonly Spot[], at: readonly number[]): Spot[] | undefined {
  const n = line.length, sides = at.map((from, k) => {
    const long = (at[(k + 1) % 4]! - from + n) % n, trim = Math.max(1, Math.floor(long * 0.12)), points: Spot[] = [];
    for (let i = trim; i <= long - trim; i += 1) points.push(line[(from + i) % n]!);
    if (points.length < 2) return;
    const mx = points.reduce((sum, [x]) => sum + x, 0) / points.length, my = points.reduce((sum, [, y]) => sum + y, 0) / points.length;
    let xx = 0, xy = 0, yy = 0;
    for (const [x, y] of points) { xx += (x - mx) ** 2; xy += (x - mx) * (y - my); yy += (y - my) ** 2; }
    const lean = Math.atan2(2 * xy, xx - yy) / 2;
    return [mx, my, Math.cos(lean), Math.sin(lean)] as const;
  });
  const out: Spot[] = [];
  for (let k = 0; k < 4; k += 1) {
    const one = sides[(k + 3) % 4], two = sides[k];
    if (!one || !two) return;
    const cross = one[2] * two[3] - one[3] * two[2];
    if (Math.abs(cross) < 0.1) return;
    const t = ((two[0] - one[0]) * two[3] - (two[1] - one[1]) * two[2]) / cross;
    out.push([one[0] + t * one[2] + 0.5, one[1] + t * one[3] + 0.5]);
  }
  return out;
}

/** Every marker in a picture given as brightness, 0 to 255. */
export function findMarkers(grey: ArrayLike<number>, width: number, height: number, kinds: readonly string[] = MARKER_KINDS): Marker[] {
  const sums = new Float64Array((width + 1) * (height + 1)), found: Marker[] = [], dark = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) { let row = 0; for (let x = 0; x < width; x += 1) { row += grey[y * width + x]!; sums[(y + 1) * (width + 1) + x + 1] = sums[y * (width + 1) + x + 1]! + row; } }
  const at = (x: number, y: number) => { const u = Math.max(0, Math.min(width - 1.001, x - 0.5)), v = Math.max(0, Math.min(height - 1.001, y - 0.5)), i = Math.floor(v) * width + Math.floor(u), a = u % 1, b = v % 1; return (grey[i]! * (1 - a) + grey[i + 1]! * a) * (1 - b) + (grey[i + width]! * (1 - a) + grey[i + width + 1]! * a) * b; };
  const least = Math.max(40, Math.max(width, height) * 0.03), wanted = kinds.filter(kind => MARKER_CODES[kind]);
  for (const reach of [...new Set([7, 15, Math.round(Math.max(width, height) / 28), Math.round(Math.max(width, height) / 9)])]) {
    for (let y = 0; y < height; y += 1) {
      const top = Math.max(0, y - reach), low = Math.min(height, y + reach + 1);
      for (let x = 0; x < width; x += 1) {
        const left = Math.max(0, x - reach), right = Math.min(width, x + reach + 1), mean = (sums[low * (width + 1) + right]! - sums[top * (width + 1) + right]! - sums[low * (width + 1) + left]! + sums[top * (width + 1) + left]!) / ((right - left) * (low - top));
        dark[y * width + x] = grey[y * width + x]! < mean - 7 ? 1 : 0;
      }
    }
    for (const line of outlines(dark, width, height, least)) {
      const rough = square(line), corners = rough && sharpened(line, rough);
      if (!corners) continue;
      const turn = corners.map(([x, y], i) => { const [bx, by] = corners[(i + 1) % 4]!, [cx, cy] = corners[(i + 2) % 4]!; return (bx - x) * (cy - by) - (by - y) * (cx - bx); }), long = corners.map(([x, y], i) => Math.hypot(corners[(i + 1) % 4]![0] - x, corners[(i + 1) % 4]![1] - y));
      if (!(turn.every(value => value > 0) || turn.every(value => value < 0)) || Math.min(...long) < 9 || Math.min(...long) < Math.max(...long) * 0.12) continue;
      if (turn[0]! < 0) corners.reverse();
      const middle = (of: readonly Spot[]): Spot => [of.reduce((sum, [x]) => sum + x, 0) / 4, of.reduce((sum, [, y]) => sum + y, 0) / 4], [mx, my] = middle(corners), view = viewOf(corners);
      let best: Marker | undefined;
      for (const side of new Set(wanted.map(kind => family(kind).side))) {
        const wide = side + 2, cells = new Float32Array(wide * wide);
        for (let y = 0; y < wide; y += 1) for (let x = 0; x < wide; x += 1) { let sum = 0; for (const v of [0.32, 0.5, 0.68]) for (const u of [0.32, 0.5, 0.68]) { const [px, py] = through(view, (x + u) / wide, (y + v) / wide); sum += at(px, py); } cells[y * wide + x] = sum / 9; }
        // The best dividing brightness between black and white, as Otsu finds it.
        const row = [...cells].sort((a, b) => a - b), total = row.reduce((sum, value) => sum + value, 0);
        let edge = 0, most = -1, held = 0;
        for (let i = 1; i < row.length; i += 1) { held += row[i - 1]!; const gap = held / i - (total - held) / (row.length - i), worth = i * (row.length - i) * gap * gap; if (worth > most) { most = worth; edge = (row[i - 1]! + row[i]!) / 2; } }
        if (row.at(-1)! - row[0]! < 25) continue;
        let rim = 0; const bits = new Uint8Array(side * side);
        for (let y = 0; y < wide; y += 1) for (let x = 0; x < wide; x += 1) { const white = cells[y * wide + x]! > edge ? 1 : 0; if (!x || !y || x === wide - 1 || y === wide - 1) rim += white; else bits[(y - 1) * side + x - 1] = white; }
        if (rim > (side > 5 ? 2 : 1)) continue;
        for (let quarter = 0, turned: Uint8Array = bits; quarter < 4; quarter += 1, turned = Uint8Array.from(turned, (_unused, i) => turned[(side - 1 - i % side) * side + Math.floor(i / side)]!)) for (const kind of wanted) {
          const { side: own, codes } = family(kind), bears = Math.min(BEARS[kind]!, best ? best.wrong - 1 : 9);
          if (own !== side || bears < 0) continue;
          for (let id = 0; id < codes.length; id += 1) {
            const code = codes[id]!; let wrong = 0;
            for (let i = 0; i < code.length && wrong <= bears; i += 1) wrong += code[i]! ^ turned[i]!;
            // A quarter turn clockwise of the dots means the marker's own top left lies one corner back.
            if (wrong <= bears && (!best || wrong < best.wrong)) { best = { kind, id, wrong, corners: [0, 1, 2, 3].map(i => corners[(i + 4 - quarter) % 4]!) as Marker['corners'] }; if (!wrong) break; }
          }
        }
        if (best && !best.wrong) break;
      }
      if (!best) continue;
      const twin = found.findIndex(one => { const [x, y] = middle(one.corners); return Math.hypot(x - mx, y - my) < Math.max(...long) * 0.3; });
      if (twin < 0) found.push(best); else if (best.wrong < found[twin]!.wrong) found[twin] = best;
    }
  }
  return found.sort((a, b) => a.id - b.id);
}

const reachOf = ({ corners }: Marker) => corners.reduce((sum, [x, y], i) => { const [bx, by] = corners[(i + 1) % 4]!; return sum + Math.hypot(bx - x, by - y); }, 0);
/** Lengths on the flat thing a marker lies on. `side` is the marker's black edge in any unit; points are those of the picture. */
export function measured(markers: readonly Marker[], side: number, lines: ReadonlyArray<readonly [Spot, Spot]>): Array<{ length: number; by: Marker }> {
  const by = [...markers].sort((a, b) => reachOf(b) - reachOf(a))[0];
  if (!by) return [];
  const back = undone(viewOf(by.corners));
  return lines.map(([a, b]) => { const [x0, y0] = through(back, ...a), [x1, y1] = through(back, ...b); return { length: Math.hypot(x1 - x0, y1 - y0) * side, by }; });
}
/** How far the marker is turned clockwise, in degrees. */
export const turnOf = ({ corners: [a, b] }: Marker) => Math.round(Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI);
