/**
 * Fewer triangles for the same shape. Corners are merged into a neighbour where that moves the surface least (quadric
 * errors), so colours, picture positions and bones of the corners that stay are exactly the ones they had. Open edges
 * and seams are only ever shortened along themselves.
 */

/** For every corner the first one at the same place. */
export function samePlace(p: Float32Array): Uint32Array {
  const n = p.length / 3, bits = new Uint32Array(Float32Array.from(p, (v) => v + 0).buffer), size = 1 << (32 - Math.clz32(n * 2)), table = new Int32Array(size).fill(-1), first = new Uint32Array(n);
  for (let i = 0; i < n; i += 1) {
    const x = bits[i * 3]!, y = bits[i * 3 + 1]!, z = bits[i * 3 + 2]!;
    let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
    h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
    for (let at = (h ^ (h >>> 13)) & (size - 1); ; at = (at + 1) & (size - 1)) {
      const k = table[at]!;
      if (k < 0) { table[at] = i; first[i] = i; break; }
      if (bits[k * 3] === x && bits[k * 3 + 1] === y && bits[k * 3 + 2] === z) { first[i] = k; break; }
    }
  }
  return first;
}

export function simplify(p: Float32Array, start: Uint32Array, wanted: number, limit: number, until = Infinity): { index: Uint32Array; error: number } {
  const n = p.length / 3, place = samePlace(p), q = new Float64Array(n * 10), weight = new Float64Array(n);
  let index = start.filter((_, i, all) => { const t = i - (i % 3), a = place[all[t]!]!, b = place[all[t + 1]!]!, c = place[all[t + 2]!]!; return a !== b && b !== c && a !== c; }), error = 0;
  const N = new Float64Array(3);
  const normal = (a: number, b: number, c: number) => {
    const ux = p[b * 3]! - p[a * 3]!, uy = p[b * 3 + 1]! - p[a * 3 + 1]!, uz = p[b * 3 + 2]! - p[a * 3 + 2]!, vx = p[c * 3]! - p[a * 3]!, vy = p[c * 3 + 1]! - p[a * 3 + 1]!, vz = p[c * 3 + 2]! - p[a * 3 + 2]!;
    N[0] = uy * vz - uz * vy; N[1] = uz * vx - ux * vz; N[2] = ux * vy - uy * vx;
    return Math.hypot(N[0]!, N[1]!, N[2]!);
  };
  const plane = (v: number, x: number, y: number, z: number, d: number, w: number) => {
    const at = v * 10;
    q[at]! += w * x * x; q[at + 1]! += w * y * y; q[at + 2]! += w * z * z; q[at + 3]! += w * x * y; q[at + 4]! += w * x * z; q[at + 5]! += w * y * z; q[at + 6]! += w * x * d; q[at + 7]! += w * y * d; q[at + 8]! += w * z * d; q[at + 9]! += w * d * d;
  };
  const off = (v: number, x: number, y: number, z: number) => { const a = v * 10; return q[a]! * x * x + q[a + 1]! * y * y + q[a + 2]! * z * z + 2 * (q[a + 3]! * x * y + q[a + 4]! * x * z + q[a + 5]! * y * z + q[a + 6]! * x + q[a + 7]! * y + q[a + 8]! * z) + q[a + 9]!; };
  const from = new Uint32Array(n + 1), goes = new Int32Array(n), touched = new Uint8Array(n), mark = new Uint32Array(n);
  /** Where a corner is by now: one that was merged in this round has gone to its partner, which stays. */
  const now = (v: number) => (goes[v]! >= 0 ? goes[v]! : v);
  let around = new Uint32Array(0), stamp = 0, first = true;
  /** Whether a triangle runs from a to b. */
  const runs = (a: number, b: number) => { for (let i = from[a]!; i < from[a + 1]!; i += 1) { const c = around[i]!, t = c - (c % 3); if (place[index[t + ((c - t + 1) % 3)]!] === b) return true; } return false; };

  while (index.length / 3 > wanted && Date.now() < until) {
    // Which triangle corners lie at each place.
    from.fill(0);
    for (let i = 0; i < index.length; i += 1) from[place[index[i]!]! + 1]! += 1;
    for (let i = 0; i < n; i += 1) from[i + 1]! += from[i]!;
    around = new Uint32Array(index.length);
    const at = from.slice();
    for (let i = 0; i < index.length; i += 1) around[at[place[index[i]!]!]!++] = i;
    const open = new Uint8Array(n);
    for (let i = 0; i < index.length; i += 1) {
      const t = i - (i % 3), a = place[index[i]!]!, b = place[index[t + ((i - t + 1) % 3)]!]!;
      if (runs(b, a)) continue;
      open[a]! += 1; open[b]! += 1;
      if (first) {
        // An open edge is held by a wall that stands on it.
        const l = normal(index[t]!, index[t + 1]!, index[t + 2]!) || 1, nx = N[0]! / l, ny = N[1]! / l, nz = N[2]! / l, ex = p[b * 3]! - p[a * 3]!, ey = p[b * 3 + 1]! - p[a * 3 + 1]!, ez = p[b * 3 + 2]! - p[a * 3 + 2]!, e = Math.hypot(ex, ey, ez) || 1;
        const x = (ny * ez - nz * ey) / e, y = (nz * ex - nx * ez) / e, z = (nx * ey - ny * ex) / e, d = -(x * p[a * 3]! + y * p[a * 3 + 1]! + z * p[a * 3 + 2]!);
        plane(a, x, y, z, d, e * e * 5); plane(b, x, y, z, d, e * e * 5);
      }
    }
    if (first) for (let t = 0; t < index.length; t += 3) {
      const l = normal(index[t]!, index[t + 1]!, index[t + 2]!);
      if (!l) continue;
      const x = N[0]! / l, y = N[1]! / l, z = N[2]! / l, k = index[t]! * 3, d = -(x * p[k]! + y * p[k + 1]! + z * p[k + 2]!);
      for (let i = 0; i < 3; i += 1) { const v = place[index[t + i]!]!; plane(v, x, y, z, d, l); weight[v]! += l; }
    }
    first = false;

    // The cheapest neighbour for each place.
    const who: number[] = [], to = new Uint32Array(n), cost = new Float64Array(n);
    for (let a = 0; a < n; a += 1) {
      if (from[a] === from[a + 1] || open[a]! > 2) continue;
      let best = Infinity;
      for (let i = from[a]!; i < from[a + 1]!; i += 1) for (let k = 1; k < 3; k += 1) {
        const c = around[i]!, t = c - (c % 3), b = place[index[t + ((c - t + k) % 3)]!]!;
        if (open[a] && (!open[b] || (runs(a, b) && runs(b, a)))) continue;
        const x = p[b * 3]!, y = p[b * 3 + 1]!, z = p[b * 3 + 2]!, worse = Math.max(0, off(a, x, y, z)) / (weight[a]! || 1);
        if (worse < best) { best = worse; to[a] = b; }
      }
      if (best <= limit * limit) { cost[a] = best; who.push(a); }
    }
    who.sort((a, b) => cost[a]! - cost[b]!);
    goes.fill(-1); touched.fill(0);
    let left = index.length / 3;
    const moves: Array<[number, number]> = [];
    next: for (const a of who) {
      if (left <= wanted) break;
      const b = to[a]!;
      if (touched[a] || touched[b]) continue;
      // Folding the surface over, or joining sheets that only meet here, would break it.
      stamp += 1;
      let shared = 0, gone = 0;
      for (let i = from[b]!; i < from[b + 1]!; i += 1) { const c = around[i]!, t = c - (c % 3); for (let k = 0; k < 3; k += 1) mark[place[now(index[t + k]!)]!] = stamp; }
      const seen = stamp += 1;
      moves.length = 0;
      for (let i = from[a]!; i < from[a + 1]!; i += 1) {
        const c = around[i]!, t = c - (c % 3), v = index[c]!, one = now(index[t + ((c - t + 1) % 3)]!), two = now(index[t + ((c - t + 2) % 3)]!);
        // This triangle has already gone with a neighbour.
        if (place[one] === place[two] || place[one] === a || place[two] === a) continue;
        for (const w of [place[one]!, place[two]!]) { if (mark[w] === seen - 1 && w !== b) shared += 1; if (w !== b) mark[w] = seen; }
        const along = place[one] === b ? one : place[two] === b ? two : -1;
        if (along >= 0) { gone += 1; if (!moves.some(([was, now]) => was === v && now === along)) moves.push([v, along]); continue; }
        const l0 = normal(v, one, two), x = N[0]!, y = N[1]!, z = N[2]!, l1 = normal(b, one, two);
        if (l0 && !(x * N[0]! + y * N[1]! + z * N[2]! > 0.3 * l0 * l1)) continue next;
      }
      if (shared > gone) continue;
      // Every corner at this place needs its own partner at the other, or a seam would tear.
      for (let i = from[a]!; i < from[a + 1]!; i += 1) { const v = index[around[i]!]!, partners = moves.filter(([was]) => was === v); if (partners.length !== 1) continue next; }
      for (const [v, now] of moves) goes[v] = now;
      touched[a] = touched[b] = 1;
      for (let k = 0; k < 10; k += 1) q[b * 10 + k]! += q[a * 10 + k]!;
      weight[b]! += weight[a]!;
      if (cost[a]! > error) error = cost[a]!;
      left -= gone;
    }
    const before = index.length;
    const moved = index.map((v) => (goes[v]! >= 0 ? goes[v]! : v));
    index = moved.filter((_, i) => { const t = i - (i % 3), a = place[moved[t]!]!, b = place[moved[t + 1]!]!, c = place[moved[t + 2]!]!; return a !== b && b !== c && a !== c; });
    if (index.length > before * 0.995) break;
  }
  return { index, error: Math.sqrt(error) };
}
