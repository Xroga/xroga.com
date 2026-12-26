/**
 * What moves in a video from a camera that stands still: each moving thing followed under its own number, counted as it
 * crosses a line or enters an area, how long it stayed, and where movement gathers. It sees movement, not what a thing
 * is; the assistant says that from the pictures. Xroga's own code: a slowly learned background, connected areas, and
 * matching by overlap and direction in two passes, so a thing half hidden for a moment keeps its number.
 */
import type { Region } from './requests';
import type { Grey } from './track';

export interface Mover { id: number; from: number; to: number; path: Array<{ time: number; box: Region }>; crossed?: { time: number; way: string }; entered?: number; left?: number }
export interface Watch { movers: Mover[]; heat: Float32Array; width: number; height: number; busiest: { time: number; count: number }; steady: boolean }
export type Line = [x1: number, y1: number, x2: number, y2: number];
export interface WatchAsk { line?: Line; region?: Region; least?: number }

/** The empty scene, from pictures spread over the whole video: what each spot shows most of the time. */
export function emptyScene(pictures: readonly Grey[]): Float32Array {
  const out = new Float32Array(pictures[0]!.data.length), values = new Float32Array(pictures.length);
  for (let i = 0; i < out.length; i += 1) { pictures.forEach((one, k) => { values[k] = one.data[i]!; }); values.sort(); out[i] = values[values.length >> 1]!; }
  return out;
}

function areas(mask: Uint8Array, width: number, height: number, least: number): Region[] {
  const seen = new Uint8Array(mask.length), stack: number[] = [], out: Region[] = [];
  for (let start = 0; start < mask.length; start += 1) {
    if (!mask[start] || seen[start]) continue;
    let x0 = width, y0 = height, x1 = 0, y1 = 0, count = 0;
    stack.push(start); seen[start] = 1;
    while (stack.length) {
      const at = stack.pop()!, x = at % width, y = (at - x) / width;
      count += 1; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (let dy = -2; dy <= 2; dy += 1) for (let dx = -2; dx <= 2; dx += 1) {
        const nx = x + dx, ny = y + dy, next = ny * width + nx;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height || !mask[next] || seen[next]) continue;
        seen[next] = 1; stack.push(next);
      }
    }
    if (count >= least) out.push([x0 / width, y0 / height, (x1 - x0 + 1) / width, (y1 - y0 + 1) / height]);
  }
  return out;
}
const overlap = (a: Region, b: Region) => {
  const w = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]), h = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
  return w <= 0 || h <= 0 ? 0 : w * h / (a[2] * a[3] + b[2] * b[3] - w * h);
};
const centre = ([x, y, w, h]: Region) => [x + w / 2, y + h / 2] as const;
/** Where a step from a to b meets the line, and from which side. */
function crossing(a: readonly [number, number], b: readonly [number, number], [x1, y1, x2, y2]: Line): number {
  const side = (px: number, py: number) => (x2 - x1) * (py - y1) - (y2 - y1) * (px - x1), from = side(...a), to = side(...b);
  if (from === 0 || Math.sign(from) === Math.sign(to)) return 0;
  const along = (px: number, py: number) => (b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0]);
  return Math.sign(along(x1, y1)) === Math.sign(along(x2, y2)) ? 0 : Math.sign(to - from);
}

export function createWatch(scene: Float32Array, width: number, height: number, ask: WatchAsk = {}) {
  const back = Float32Array.from(scene), heat = new Float32Array(width * height), mask = new Uint8Array(width * height);
  const live: Array<Mover & { box: Region; vx: number; vy: number; seen: number }> = [], done: Mover[] = [];
  const least = Math.max(6, (ask.least ?? 0.0012) * width * height);
  let next = 1, frames = 0, restless = 0, busiest = { time: 0, count: 0 };
  const finish = (one: (typeof live)[number]) => {
    // A flicker of light or a leaf is not a thing: it must last and go somewhere.
    const [ax, ay] = centre(one.path[0]!.box), far = Math.max(...one.path.map(step => { const [x, y] = centre(step.box); return Math.hypot(x - ax, y - ay); }));
    if (one.path.length >= 4 && far > 0.04) done.push({ id: one.id, from: one.from, to: one.seen, path: one.path, ...(one.crossed ? { crossed: one.crossed } : {}), ...(one.entered === undefined ? {} : { entered: one.entered, left: one.left ?? one.seen }) });
  };
  return {
    see(image: Grey, time: number) {
      frames += 1;
      // Light that changes everywhere at once is not movement.
      let shift = 0, n = 0;
      for (let i = 0; i < back.length; i += 7) { const d = image.data[i]! - back[i]!; if (Math.abs(d) < 40) { shift += d; n += 1; } }
      shift = n ? shift / n : 0;
      let moving = 0;
      for (let i = 0; i < mask.length; i += 1) { const on = Math.abs(image.data[i]! - shift - back[i]!) > 22 ? 1 : 0; mask[i] = on; moving += on; }
      for (let i = 0; i < mask.length; i += 1) back[i]! += Math.max(-1, Math.min(1, image.data[i]! - back[i]!)) * (mask[i] ? 0.02 : 0.25);
      if (moving > 0.45 * mask.length) { restless += 1; return; }
      const found = areas(mask, width, height, least);
      for (let i = 0; i < mask.length; i += 1) if (mask[i]) heat[i]! += 1;
      const free = new Set(found.keys());
      const match = (score: (one: (typeof live)[number], box: Region) => number, limit: number, who: typeof live) => {
        const pairs = who.flatMap(one => [...free].map(k => ({ one, k, value: score(one, found[k]!) }))).filter(pair => pair.value > limit).sort((a, b) => b.value - a.value), used = new Set<number>();
        for (const { one, k } of pairs) {
          if (used.has(one.id) || !free.has(k)) continue;
          used.add(one.id); free.delete(k);
          const box = found[k]!, [x, y] = centre(box), [ox, oy] = centre(one.box), gap = Math.max(1e-3, time - one.seen);
          one.vx = one.vx * 0.5 + (x - ox) / gap * 0.5; one.vy = one.vy * 0.5 + (y - oy) / gap * 0.5;
          if (ask.line && !one.crossed) {
            const way = crossing([ox, oy], [x, y], ask.line);
            const [x1, y1, x2, y2] = ask.line;
            if (way) one.crossed = { time, way: Math.abs(y2 - y1) > Math.abs(x2 - x1) ? (x > ox ? 'right' : 'left') : (y > oy ? 'down' : 'up') };
          }
          if (ask.region) {
            const [rx, ry, rw, rh] = ask.region, inside = x >= rx && y >= ry && x <= rx + rw && y <= ry + rh;
            if (inside) { one.entered ??= time; one.left = time; }
          }
          one.box = box; one.seen = time; one.path.push({ time, box });
        }
        return who.filter(one => !used.has(one.id));
      };
      const ahead = (one: (typeof live)[number]): Region => { const gap = time - one.seen; return [one.box[0] + one.vx * gap, one.box[1] + one.vy * gap, one.box[2], one.box[3]]; };
      const rest = match((one, box) => overlap(ahead(one), box), 0.12, live);
      match((one, box) => { const [x, y] = centre(ahead(one)), [bx, by] = centre(box), reach = Math.max(box[2], box[3], one.box[2], one.box[3]) * 1.5 + 0.02; return 1 - Math.hypot(x - bx, y - by) / reach; }, 0, rest);
      for (const k of free) live.push({ id: next++, from: time, to: time, seen: time, box: found[k]!, vx: 0, vy: 0, path: [{ time, box: found[k]! }], ...(ask.region && (() => { const [x, y] = centre(found[k]!), [rx, ry, rw, rh] = ask.region!; return x >= rx && y >= ry && x <= rx + rw && y <= ry + rh; })() ? { entered: time, left: time } : {}) });
      for (let i = live.length - 1; i >= 0; i -= 1) if (time - live[i]!.seen > 1) finish(live.splice(i, 1)[0]!);
      const now = live.filter(one => one.seen === time && one.path.length >= 4).length;
      if (now > busiest.count) busiest = { time, count: now };
    },
    end(): Watch {
      live.forEach(finish);
      done.sort((a, b) => a.from - b.from).forEach((one, i) => { one.id = i + 1; });
      return { movers: done, heat, width, height, busiest, steady: restless <= frames * 0.3 };
    },
  };
}

const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`;
/** What was counted, in plain lines. */
export function watchFacts(watch: Watch, ask: WatchAsk): string[] {
  if (!watch.steady) return ['The camera itself moves here, so moving things cannot be counted this way.'];
  const { movers } = watch, out = [`${movers.length} moving ${movers.length === 1 ? 'thing was' : 'things were'} followed. Each keeps one number while in view; two that touch can count as one.`];
  if (ask.line) {
    const ways = new Map<string, number>();
    for (const one of movers) if (one.crossed) ways.set(one.crossed.way, (ways.get(one.crossed.way) ?? 0) + 1);
    const total = [...ways.values()].reduce((sum, value) => sum + value, 0);
    out.push(`${total} crossed the line${total ? `: ${[...ways].map(([way, count]) => `${count} going ${way}`).join(', ')}` : ''}.`);
  }
  if (ask.region) {
    const inside = movers.filter(one => one.entered !== undefined), stays = inside.map(one => one.left! - one.entered!);
    out.push(`${inside.length} came into the area${inside.length ? `; they stayed ${(stays.reduce((sum, value) => sum + value, 0) / stays.length).toFixed(1)} seconds on average, the longest ${Math.max(...stays).toFixed(1)}` : ''}.`);
  }
  if (watch.busiest.count) out.push(`Most at once: ${watch.busiest.count} at ${clock(watch.busiest.time)}.`);
  return out;
}
export const watchTable = (watch: Watch) => ['number,first seen (s),last seen (s),crossed at (s),direction,entered area (s),left area (s)',
  ...watch.movers.map(one => [one.id, one.from.toFixed(2), one.to.toFixed(2), one.crossed?.time.toFixed(2) ?? '', one.crossed?.way ?? '', one.entered?.toFixed(2) ?? '', one.left?.toFixed(2) ?? ''].join(','))].join('\r\n') + '\r\n';
