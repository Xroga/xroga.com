/**
 * Colour grading as an editor does it: tone curves, shadows and highlights, a tint for dark, middle and light parts,
 * and single colours changed on their own. It is worked out once as a colour table, so every picture of a video costs
 * the same however much is changed. Xroga's own code.
 */
import type { ColourTable } from './texts';

export const HUES = { red: 0, orange: 30, yellow: 60, green: 120, aqua: 180, blue: 230, purple: 275, magenta: 315 } as const;
type Point = [number, number];
export interface HueChange { hue: number; saturation: number; lightness: number }
export interface Grade {
  curve?: { all?: Point[]; red?: Point[]; green?: Point[]; blue?: Point[] };
  /** Each from -1 to 1. */ shadows: number; highlights: number; blacks: number; whites: number; vibrance: number;
  /** A colour poured into the dark, middle or light parts. */ lift?: [number, number, number]; gamma?: [number, number, number]; gain?: [number, number, number];
  colours?: Partial<Record<keyof typeof HUES, HueChange>>;
}

const clamp = (value: number, low = 0, high = 1) => Math.max(low, Math.min(high, value));
const amount = (value: unknown, low: number, high: number) => (typeof value === 'number' && Number.isFinite(value) ? clamp(value, low, high) : 0);

/** A curve through the given points that never turns back between two of them. */
export function curveOf(points: readonly Point[]): (value: number) => number {
  const sorted = [...points].sort((a, b) => a[0] - b[0]);
  if (!sorted.length || sorted[0]![0] > 0) sorted.unshift([0, 0]);
  if (sorted[sorted.length - 1]![0] < 1) sorted.push([1, 1]);
  const xs = sorted.map(p => p[0]), ys = sorted.map(p => p[1]), n = xs.length;
  const slope = xs.slice(1).map((x, i) => (ys[i + 1]! - ys[i]!) / Math.max(1e-6, x - xs[i]!));
  const lean = xs.map((_x, i) => (i === 0 ? slope[0]! : i === n - 1 ? slope[n - 2]! : slope[i - 1]! * slope[i]! <= 0 ? 0 : 2 / (1 / slope[i - 1]! + 1 / slope[i]!)));
  return (value: number) => {
    let i = 0;
    while (i < n - 2 && value > xs[i + 1]!) i += 1;
    const wide = Math.max(1e-6, xs[i + 1]! - xs[i]!), t = clamp((value - xs[i]!) / wide), t2 = t * t, t3 = t2 * t;
    return clamp((2 * t3 - 3 * t2 + 1) * ys[i]! + (t3 - 2 * t2 + t) * wide * lean[i]! + (-2 * t3 + 3 * t2) * ys[i + 1]! + (t3 - t2) * wide * lean[i + 1]!);
  };
}

function toHsl(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), light = (max + min) / 2, span = max - min;
  if (!span) return [0, 0, light];
  const saturation = span / (1 - Math.abs(2 * light - 1));
  const hue = max === r ? ((g - b) / span + 6) % 6 : max === g ? (b - r) / span + 2 : (r - g) / span + 4;
  return [hue * 60, saturation, light];
}
function fromHsl(hue: number, saturation: number, light: number): [number, number, number] {
  const c = (1 - Math.abs(2 * light - 1)) * saturation, h = (((hue % 360) + 360) % 360) / 60, x = c * (1 - Math.abs((h % 2) - 1)), m = light - c / 2;
  const [r, g, b] = h < 1 ? [c, x, 0] : h < 2 ? [x, c, 0] : h < 3 ? [0, c, x] : h < 4 ? [0, x, c] : h < 5 ? [x, 0, c] : [c, 0, x];
  return [r! + m, g! + m, b! + m];
}

/** One colour, each part 0 to 1, as the grade leaves it. */
export function graded(grade: Grade, curves: Array<(value: number) => number>, rgb: [number, number, number]): [number, number, number] {
  let out = rgb.map(value => value) as [number, number, number];
  const light = 0.2126 * out[0] + 0.7152 * out[1] + 0.0722 * out[2];
  // Each tone control works mostly on its own part of the brightness and fades into the others.
  const move = grade.shadows * 0.35 * (1 - light) ** 2 * Math.min(1, light * 6) + grade.highlights * 0.35 * light ** 2 * Math.min(1, (1 - light) * 6)
    + grade.blacks * 0.2 * (1 - light) ** 4 + grade.whites * 0.2 * light ** 4;
  out = out.map(value => clamp(value + move)) as typeof out;
  out = out.map((value, c) => {
    const tint = (of: [number, number, number] | undefined) => (of ? (of[c]! - (of[0] + of[1] + of[2]) / 3) / 255 : 0);
    return clamp(value + tint(grade.lift) * 0.5 * (1 - value) ** 2 + tint(grade.gamma) * 0.5 * 4 * value * (1 - value) * 0.5 + tint(grade.gain) * 0.5 * value ** 2);
  }) as typeof out;
  if (grade.colours || grade.vibrance) {
    let [hue, saturation, lightness] = toHsl(...out);
    const coloured = saturation;
    for (const [name, change] of Object.entries(grade.colours ?? {}) as Array<[keyof typeof HUES, HueChange]>) {
      const apart = Math.abs(((hue - HUES[name] + 540) % 360) - 180), near = clamp(1 - apart / 45) * clamp(coloured * 4);
      if (!near) continue;
      hue += change.hue * near;
      saturation = clamp(saturation * (1 + change.saturation * near));
      lightness = clamp(lightness + change.lightness * 0.25 * near);
    }
    // Vibrance strengthens weak colours and leaves strong ones.
    saturation = clamp(saturation * (1 + grade.vibrance * (1 - saturation)));
    out = fromHsl(hue, saturation, lightness);
  }
  return out.map((value, c) => clamp(curves[c + 1]!(curves[0]!(value)))) as typeof out;
}

export function gradeTable(grade: Grade, size = 33): ColourTable {
  const curves = [grade.curve?.all, grade.curve?.red, grade.curve?.green, grade.curve?.blue].map(points => (points?.length ? curveOf(points) : (value: number) => value));
  const values = new Float32Array(size ** 3 * 3);
  for (let b = 0, at = 0; b < size; b += 1) for (let g = 0; g < size; g += 1) for (let r = 0; r < size; r += 1, at += 3) {
    values.set(graded(grade, curves, [r / (size - 1), g / (size - 1), b / (size - 1)]), at);
  }
  return { size, values, low: [0, 0, 0], high: [1, 1, 1], flat: false };
}
const made = new WeakMap<Grade, ColourTable>();
export function tableOf(grade: Grade): ColourTable {
  let table = made.get(grade);
  if (!table) made.set(grade, table = gradeTable(grade));
  return table;
}

/** What the model asked for, checked. A string says what is wrong. */
export function readGrade(value: unknown, colourOf: (value: unknown) => [number, number, number] | undefined): Grade | string | undefined {
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object') return 'grade is an object such as {"shadows":0.3,"colours":{"blue":{"saturation":0.4}}}';
  const item = value as Record<string, unknown>;
  const grade: Grade = { shadows: amount(item.shadows, -1, 1), highlights: amount(item.highlights, -1, 1), blacks: amount(item.blacks, -1, 1), whites: amount(item.whites, -1, 1), vibrance: amount(item.vibrance, -1, 1) };
  for (const key of ['lift', 'gamma', 'gain'] as const) if (item[key] !== undefined) {
    const colour = colourOf(item[key]);
    if (!colour) return `grade ${key} needs a colour such as "#204060"`;
    grade[key] = colour;
  }
  const curve = item.curve && typeof item.curve === 'object' ? (Array.isArray(item.curve) ? { all: item.curve } : item.curve as Record<string, unknown>) : undefined;
  for (const key of ['all', 'red', 'green', 'blue'] as const) {
    const points = (curve as Record<string, unknown> | undefined)?.[key];
    if (points === undefined) continue;
    if (!Array.isArray(points) || points.length < 1 || points.length > 16 || !points.every(p => Array.isArray(p) && p.length === 2 && p.every(n => typeof n === 'number' && n >= 0 && n <= 1))) return 'a grade curve is up to 16 [in, out] points from 0 to 1';
    (grade.curve ??= {})[key] = points as Point[];
  }
  const colours = item.colours ?? item.colors;
  if (colours && typeof colours === 'object') for (const [name, change] of Object.entries(colours as Record<string, Record<string, unknown>>)) {
    if (!(name in HUES)) return `grade colours are ${Object.keys(HUES).join(', ')}`;
    (grade.colours ??= {})[name as keyof typeof HUES] = { hue: amount(change?.hue, -180, 180), saturation: amount(change?.saturation, -1, 2), lightness: amount(change?.lightness, -1, 1) };
  }
  return grade;
}
