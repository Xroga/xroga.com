/** Takes the shake of a hand out of a video: how the whole picture moves is measured, and only the smooth part is kept. */
import { flowBetween, pyramid, type Grey } from './track';

/** Movement of the whole picture, in shares of its width, with its turn in radians. */
export interface Shake { time: number; x: number; y: number; turn: number }
const middle = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1]!;

export function createShake(first: Grey, time: number) {
  let before = pyramid(first), at: Shake = { time, x: 0, y: 0, turn: 0 };
  const path = [at], { width, height } = first;
  return {
    next(image: Grey, now: number) {
      const after = pyramid(image), moved: Array<[number, number, number, number]> = [];
      for (let v = 0; v < 6; v += 1) for (let u = 0; u < 9; u += 1) {
        const x = (u + 0.75) * width / 9.5, y = (v + 0.75) * height / 6.5, to = flowBetween(before, after, [x, y]);
        if (to) moved.push([x - width / 2, y - height / 2, to[0] - x, to[1] - y]);
      }
      if (moved.length >= 8) {
        // Things that move by themselves are outvoted by the background.
        let dx = middle(moved.map(one => one[2])), dy = middle(moved.map(one => one[3]));
        const calm = moved.filter(one => Math.hypot(one[2] - dx, one[3] - dy) < Math.max(1.5, width * 0.012));
        let cross = 0, whole = 1e-6;
        for (const [x, y, mx, my] of calm) { cross += x * (my - dy) - y * (mx - dx); whole += x * x + y * y; }
        if (calm.length >= 6) { dx = calm.reduce((sum, one) => sum + one[2], 0) / calm.length; dy = calm.reduce((sum, one) => sum + one[3], 0) / calm.length; }
        at = { time: now, x: at.x + dx / width, y: at.y + dy / width, turn: at.turn + (calm.length >= 6 ? Math.max(-0.05, Math.min(0.05, cross / whole)) : 0) };
      } else at = { ...at, time: now };
      path.push(at);
      before = after;
    },
    path,
  };
}

/** What to move the picture by at a moment so that only the smooth part of its movement stays, within the margin cut off around it. */
export function calmAt(path: readonly Shake[], time: number, margin: number, reach = 0.8): { x: number; y: number; turn: number } {
  if (path.length < 2) return { x: 0, y: 0, turn: 0 };
  const find = (wanted: number) => { let low = 0, high = path.length - 1; while (low < high) { const mid = (low + high) >> 1; if (path[mid]!.time < wanted) low = mid + 1; else high = mid; } return low; };
  const k = find(time), b = path[k]!, a = path[Math.max(0, k - 1)]!, mix = b.time > a.time ? Math.max(0, Math.min(1, (time - a.time) / (b.time - a.time))) : 1;
  const real = { x: a.x + (b.x - a.x) * mix, y: a.y + (b.y - a.y) * mix, turn: a.turn + (b.turn - a.turn) * mix };
  // Near the ends the window shrinks on both sides, or a pan would be pulled back there.
  const wide = Math.max(1e-3, Math.min(reach, time - path[0]!.time, path.at(-1)!.time - time));
  let x = 0, y = 0, turn = 0, weight = 0;
  for (let i = find(time - wide); i < path.length && path[i]!.time <= time + wide; i += 1) { const w = Math.exp(-(((path[i]!.time - time) / reach) ** 2) * 4); x += path[i]!.x * w; y += path[i]!.y * w; turn += path[i]!.turn * w; weight += w; }
  if (!weight) return { x: 0, y: 0, turn: 0 };
  const hold = (value: number, most: number) => Math.max(-most, Math.min(most, value));
  return { x: hold(x / weight - real.x, margin * 0.8), y: hold(y / weight - real.y, margin * 0.45), turn: hold(turn / weight - real.turn, margin * 0.4) };
}
