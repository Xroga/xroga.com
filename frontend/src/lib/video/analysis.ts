/**
 * Frame selection and motion measurement for video inspection. Pure functions, no browser objects.
 * Adapted from MIT-licensed work listed in docs/xroga/video-intelligence/THIRD_PARTY_NOTICES.md:
 * claude-video (time parsing, even sampling), claude-real-video (change channels, de-duplication,
 * adaptive scene detection), claude-watch (shot pacing) and agentic-video (motion profile idea).
 */

/** Side of the square colour signature each sampled frame is reduced to. */
export const SIGNATURE_SIDE = 64;
export interface FrameSample { time: number; rgb: Uint8Array }

export function formatTime(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const tenths = Math.round(safe * 10);
  const whole = Math.floor(tenths / 10), hours = Math.floor(whole / 3600), minutes = Math.floor(whole / 60) % 60;
  const rest = `${String(whole % 60).padStart(2, '0')}.${tenths % 10}`;
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

/** Seconds from `12`, `12.5`, `1:02`, `1:02:03` or a finite number. */
export function parseTime(value: unknown): number | undefined {
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0 ? value : undefined;
  if (typeof value !== 'string' || !value.trim()) return;
  const parts = value.trim().replace(/s$/i, '').split(':');
  if (parts.length > 3 || parts.some(part => !/^\d+(?:\.\d+)?$/.test(part))) return;
  if (parts.length > 1 && parts.slice(1).some(part => Number(part) >= 60)) return;
  return parts.reduce((total, part) => total * 60 + Number(part), 0);
}

/** Evenly spaced picks that always keep the first and the last item. */
export function evenSample<T>(items: readonly T[], count: number): T[] {
  if (count >= items.length) return [...items];
  if (count <= 1) return items.slice(0, Math.max(0, count));
  return Array.from({ length: count }, (_unused, i) => items[Math.round(i * (items.length - 1) / (count - 1))]!);
}

/** Evenly spread moments of a range, never the very first or last instant. */
export function spreadTimes(start: number, end: number, count: number): number[] {
  const span = end - start;
  if (!Number.isFinite(span) || span <= 0 || count < 1) return [Math.max(0, start || 0)];
  return Array.from({ length: count }, (_unused, i) => Math.round((start + (i + 0.5) * span / count) * 1000) / 1000);
}

/** How many moments the first pass looks at: dense for a short clip, bounded for a long one. */
export function scanBudget(duration: number, ceiling: number): number {
  return Math.max(1, Math.min(ceiling, Math.max(24, Math.ceil(duration * 2))));
}

function averaged(rgb: Uint8Array, cells: number): Float32Array {
  const step = SIGNATURE_SIDE / cells, out = new Float32Array(cells * cells * 3);
  for (let y = 0; y < SIGNATURE_SIDE; y += 1) for (let x = 0; x < SIGNATURE_SIDE; x += 1) {
    const cell = (Math.floor(y / step) * cells + Math.floor(x / step)) * 3, at = (y * SIGNATURE_SIDE + x) * 3;
    for (let c = 0; c < 3; c += 1) out[cell + c]! += rgb[at + c]! / (step * step);
  }
  return out;
}

function changedCells(a: Float32Array, b: Float32Array, tolerance: number): number {
  let changed = 0;
  for (let i = 0; i < a.length; i += 3) {
    if (Math.max(Math.abs(a[i]! - b[i]!), Math.abs(a[i + 1]! - b[i + 1]!), Math.abs(a[i + 2]! - b[i + 2]!)) > tolerance) changed += 1;
  }
  return changed;
}

/** Percent of coarse regions that differ: cuts, pans and large movement. */
export function globalChange(a: Uint8Array, b: Uint8Array): number {
  return 100 * changedCells(averaged(a, 16), averaged(b, 16), 25) / 256;
}

/** A few finer regions changing hard marks a small but real change, such as new text or a cursor. */
export function hasLocalChange(a: Uint8Array, b: Uint8Array): boolean {
  return changedCells(averaged(a, 32), averaged(b, 32), 45) >= 3 || changedCells(averaged(a, 64), averaged(b, 64), 105) >= 6;
}

/** Drop frames that look like any of the last few kept frames, so A-B-A does not repeat a picture. */
export function distinctFrames<T extends FrameSample>(samples: readonly T[], threshold = 8, window = 4): T[] {
  const kept: T[] = [];
  for (const sample of samples) {
    const recent = kept.slice(-window);
    if (recent.every(other => globalChange(sample.rgb, other.rgb) > threshold || hasLocalChange(sample.rgb, other.rgb))) kept.push(sample);
  }
  return kept;
}

/** Shot starts: a large change, or one that stands far above the quiet frames around it. */
export function sceneStarts(samples: readonly FrameSample[]): number[] {
  if (!samples.length) return [];
  const starts = [0], recent: number[] = [];
  for (let i = 1; i < samples.length; i += 1) {
    const change = globalChange(samples[i - 1]!.rgb, samples[i]!.rgb);
    const quiet = recent.length ? recent.reduce((a, b) => a + b, 0) / recent.length : 0;
    if (change >= 40 || change >= 15 && change >= 3 * quiet) starts.push(samples[i]!.time);
    recent.push(change);
    if (recent.length > 4) recent.shift();
  }
  return starts;
}

/** The pictures worth showing: every shot start first, then other distinct moments across the whole video. */
export function selectKeyframes<T extends FrameSample>(samples: readonly T[], starts: readonly number[], count: number): T[] {
  if (!samples.length || count < 1) return [];
  const shots = samples.filter(sample => starts.includes(sample.time) || sample.time === samples[0]!.time);
  const chosen = new Set<T>(evenSample(shots, count));
  const others = distinctFrames(samples).filter(sample => !chosen.has(sample));
  const room = count - chosen.size;
  if (room > 0) for (const sample of evenSample(others, room)) chosen.add(sample);
  // A still video keeps its end as well as its start.
  if (chosen.size < Math.min(count, 2)) chosen.add(samples.at(-1)!);
  return [...chosen].sort((a, b) => a.time - b.time);
}

export interface MotionSpan {
  start: number; end: number; duration: number;
  /** Estimated from how quickly the picture changes; an inference, not a measurement of the code. */
  profile: 'starts fast, settles slowly' | 'starts slowly, ends fast' | 'eases in and out' | 'steady' | 'single jump';
  /** Fraction of the frame that changed: x, y, width, height. */
  region: [number, number, number, number];
}

function lumaChange(a: Uint8Array, b: Uint8Array) {
  let total = 0, left = SIGNATURE_SIDE, top = SIGNATURE_SIDE, right = -1, bottom = -1;
  for (let p = 0; p < SIGNATURE_SIDE * SIGNATURE_SIDE; p += 1) {
    const i = p * 3;
    const difference = Math.abs(0.299 * (a[i]! - b[i]!) + 0.587 * (a[i + 1]! - b[i + 1]!) + 0.114 * (a[i + 2]! - b[i + 2]!));
    total += difference;
    if (difference > 12) {
      const x = p % SIGNATURE_SIDE, y = Math.floor(p / SIGNATURE_SIDE);
      left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
    }
  }
  return { amount: total / (SIGNATURE_SIDE * SIGNATURE_SIDE), box: right < 0 ? undefined : [left, top, right + 1, bottom + 1] as const };
}

/** When something moves between closely spaced samples, how long it lasts, where, and roughly how it eases. */
export function motionSpans(samples: readonly FrameSample[]): MotionSpan[] {
  const steps = samples.slice(1).map((sample, i) => ({ from: samples[i]!.time, to: sample.time, ...lumaChange(samples[i]!.rgb, sample.rgb) }));
  const ordered = steps.map(step => step.amount).sort((a, b) => a - b);
  const noise = ordered[Math.floor(ordered.length * 0.25)] ?? 0;
  const threshold = Math.max(0.15, noise * 3);
  const spans: MotionSpan[] = [];
  let run: typeof steps = [];
  const close = () => {
    if (!run.length) return;
    const start = run[0]!.from, end = run.at(-1)!.to, total = run.reduce((sum, step) => sum + step.amount, 0);
    let reached = 0, half = end;
    for (const step of run) { reached += step.amount; if (reached >= total / 2) { half = (step.from + step.to) / 2; break; } }
    const position = (half - start) / Math.max(1e-6, end - start);
    const peak = Math.max(...run.map(step => step.amount)), mean = total / run.length;
    const profile: MotionSpan['profile'] = run.length < 3 ? 'single jump'
      : position < 0.38 ? 'starts fast, settles slowly' : position > 0.62 ? 'starts slowly, ends fast'
        : peak > mean * 1.45 ? 'eases in and out' : 'steady';
    const boxes = run.flatMap(step => step.box ? [step.box] : []);
    const box = boxes.length ? [Math.min(...boxes.map(b => b[0])), Math.min(...boxes.map(b => b[1])), Math.max(...boxes.map(b => b[2])), Math.max(...boxes.map(b => b[3]))] : [0, 0, SIGNATURE_SIDE, SIGNATURE_SIDE];
    const part = (value: number) => Math.round(100 * value / SIGNATURE_SIDE) / 100;
    spans.push({ start, end, duration: Math.round((end - start) * 1000) / 1000, profile,
      region: [part(box[0]!), part(box[1]!), part(box[2]! - box[0]!), part(box[3]! - box[1]!)] });
    run = [];
  };
  // A single quiet sample inside a movement, common near the end of an easing curve, does not split it.
  let pause: typeof steps = [];
  for (const step of steps) {
    if (step.amount > threshold) { if (run.length) run.push(...pause); pause = []; run.push(step); }
    else if (run.length && !pause.length) pause = [step];
    else { close(); pause = []; }
  }
  close();
  return spans;
}

export interface Pacing { shots: number; cutsPerMinute: number; meanShotSeconds: number; medianShotSeconds: number }

export function shotPacing(starts: readonly number[], duration: number): Pacing {
  if (!starts.length || duration <= 0) return { shots: 0, cutsPerMinute: 0, meanShotSeconds: 0, medianShotSeconds: 0 };
  const lengths = starts.map((start, i) => Math.max(0, (starts[i + 1] ?? duration) - start)).sort((a, b) => a - b);
  const round = (value: number) => Math.round(value * 100) / 100, middle = Math.floor(lengths.length / 2);
  return { shots: lengths.length, cutsPerMinute: round(lengths.length / (duration / 60)),
    meanShotSeconds: round(lengths.reduce((a, b) => a + b, 0) / lengths.length),
    medianShotSeconds: round(lengths.length % 2 ? lengths[middle]! : (lengths[middle - 1]! + lengths[middle]!) / 2) };
}
