/** How often a movement is repeated, such as squats, press-ups or curls, from the bend of a person's joints over time. */
export interface Moment { time: number; joints: ReadonlyArray<{ name: string; x: number; y: number; sure: number }> }
const BENDS: Array<[string, string, string, string]> = ['left', 'right'].flatMap((side): Array<[string, string, string, string]> => [
  ['elbow', `${side} shoulder`, `${side} elbow`, `${side} wrist`], ['knee', `${side} hip`, `${side} knee`, `${side} ankle`], ['hip', `${side} shoulder`, `${side} hip`, `${side} knee`], ['shoulder', `${side} elbow`, `${side} shoulder`, `${side} hip`]]);

/** The angle at each joint in degrees; `shape` is the picture's width over its height. */
export function bends({ joints }: Moment, shape: number): Map<string, number> {
  const out = new Map<string, number>(), at = (name: string) => joints.find(joint => joint.name === name && joint.sure > 0.3);
  for (const [, a, b, c] of BENDS) {
    const from = at(a), mid = at(b), to = at(c);
    if (!from || !mid || !to) continue;
    const u = [(from.x - mid.x) * shape, from.y - mid.y] as const, v = [(to.x - mid.x) * shape, to.y - mid.y] as const, long = Math.hypot(...u) * Math.hypot(...v);
    if (long > 1e-6) out.set(b, Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / long))) * 180 / Math.PI);
  }
  return out;
}
export interface Reps { joint: string; count: number; times: number[]; least: number; most: number }
/** A repetition is a full bend and back. The joint that swings widest is counted; nothing is told from a small wobble. */
export function countReps(moments: readonly Moment[], shape: number): Reps | undefined {
  const angles = moments.map(moment => bends(moment, shape));
  let best: Reps | undefined, widest = 0;
  for (const [, , joint] of BENDS) {
    const raw = angles.flatMap((one, i) => one.has(joint) ? [{ time: moments[i]!.time, value: one.get(joint)! }] : []);
    if (raw.length < 5 || raw.length < moments.length * 0.4) continue;
    // One wrong look among three is ignored.
    const line = raw.map((one, i) => ({ time: one.time, value: i && i < raw.length - 1 ? [raw[i - 1]!.value, one.value, raw[i + 1]!.value].sort((a, b) => a - b)[1]! : one.value })), order = line.map(one => one.value).sort((a, b) => a - b);
    const low = order[Math.floor(order.length * 0.08)]!, high = order[Math.ceil(order.length * 0.92) - 1]!, swing = high - low;
    if (swing < 25 || swing <= widest) continue;
    const times: number[] = [];
    let state = 0, turned = 0;
    // Whichever end it rests at is where a repetition begins and ends.
    const start = line[0]!.value > (low + high) / 2 ? 1 : -1;
    for (const { time, value } of line) {
      const side = value > high - swing * 0.3 ? 1 : value < low + swing * 0.3 ? -1 : 0;
      if (!side || side === state) continue;
      if (state && side === start && turned) times.push(time);
      turned = side === -start ? 1 : 0; state = side;
    }
    widest = swing; best = { joint, count: times.length, times, least: low, most: high };
  }
  return best;
}
