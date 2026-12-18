// Shapes that draw themselves, from manim's Create, DrawBorderThenFill, ShowPassingFlash and Circumscribe: the outline of a rectangle, ellipse, line or arrow as a list of points,
// and the part of it drawn so far. Pure maths so it is tested alone; the canvas only strokes what this returns. Written fresh (manim is MIT).

export type Pt = readonly [number, number];
export type DrawShape = 'rect' | 'ellipse' | 'line' | 'arrow';

/** The paths of a shape in its box: one polyline for most, two for an arrow (the shaft, then the head). The rectangle starts at its top-left corner and goes clockwise; the ellipse starts at the top. */
export function outlinePaths(shape: DrawShape, x: number, y: number, w: number, h: number): Pt[][] {
  if (shape === 'rect') return [[[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]]];
  if (shape === 'ellipse') {
    const n = 120;
    const pts: Pt[] = [];
    for (let i = 0; i <= n; i++) {
      const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
      pts.push([x + w / 2 + (w / 2) * Math.cos(a), y + h / 2 + (h / 2) * Math.sin(a)]);
    }
    return [pts];
  }
  const a: Pt = [x, y];
  const b: Pt = [x + w, y + h];
  if (shape === 'line') return [[a, b]];
  // arrow: the shaft from a to b, and a head at b whose size follows the length
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const head = Math.min(len * 0.35, Math.max(12, len * 0.18));
  const wing = (s: number): Pt => [b[0] - ux * head + -uy * s * head * 0.55, b[1] - uy * head + ux * s * head * 0.55];
  return [[a, b], [wing(1), b, wing(-1)]];
}

export function pathLength(pts: readonly Pt[]): number {
  let s = 0;
  for (let i = 1; i < pts.length; i++) s += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
  return s;
}

/** The stretch of a polyline between two fractions of its length (0 to 1), with the end points cut exactly. */
export function slicePath(pts: readonly Pt[], from: number, to: number): Pt[] {
  const total = pathLength(pts);
  const a = Math.max(0, Math.min(1, from)) * total;
  const b = Math.max(0, Math.min(1, to)) * total;
  if (b <= a || total === 0) return [];
  const out: Pt[] = [];
  let walked = 0;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1]!;
    const q = pts[i]!;
    const seg = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const s0 = walked;
    const s1 = walked + seg;
    walked = s1;
    if (seg === 0 || s1 <= a || s0 >= b) continue;
    const t0 = Math.max(0, (a - s0) / seg);
    const t1 = Math.min(1, (b - s0) / seg);
    const at = (t: number): Pt => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    if (out.length === 0) out.push(at(t0));
    out.push(at(t1));
  }
  return out;
}

/**
 * What to stroke at a moment: `fraction` of the way through the drawing (0 to 1). Create draws from the start to the fraction; with `passing` a short bright stretch (a fifth of the length)
 * travels along the path instead (ShowPassingFlash). Across several paths (an arrow) the fraction runs over their combined length, in order.
 */
export function drawnParts(paths: readonly (readonly Pt[])[], fraction: number, passing = false): Pt[][] {
  const lengths = paths.map(pathLength);
  const total = lengths.reduce((a, b) => a + b, 0);
  if (total === 0) return [];
  const window = passing ? 0.2 : 1;
  const hi = passing ? fraction * (1 + window) : fraction;
  const lo = passing ? hi - window : 0;
  const parts: Pt[][] = [];
  let before = 0;
  paths.forEach((p, i) => {
    const s0 = before / total;
    const s1 = (before + lengths[i]!) / total;
    before += lengths[i]!;
    const a = Math.max(lo, s0);
    const b = Math.min(hi, s1);
    if (b > a && lengths[i]! > 0) {
      const part = slicePath(p, (a - s0) / (s1 - s0), (b - s0) / (s1 - s0));
      if (part.length > 1) parts.push(part);
    }
  });
  return parts;
}
