/**
 * Whether the parts of a 3D model really touch, found from its triangles and not from boxes around them: a box check
 * calls a round table on splayed legs joined when it is not. Used on attached models here, and written into builds as
 * part of xroga-3d (helpers3d.ts holds the same text, which a test compares).
 *
 * parts: [{ name, positions: [x, y, z, ...] in one shared space, index?: [a, b, c, ...] }]
 * options: { tolerance, joints: [[name, name]], ms, up: 'y' | 'z' }
 */
export function touching(parts, options) {
  const o = options || {}, until = Date.now() + (o.ms || 1500), up = o.up === 'z' ? 2 : 1;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity], skipped = [];
  let triangles = 0;
  const whole = parts.filter((part) => {
    const p = part.positions, count = (part.index ? part.index.length : p.length / 3) / 3;
    let good = count >= 1 && p.length >= 9;
    for (let i = 0; good && i < p.length; i++) if (!Number.isFinite(p[i])) good = false;
    for (let i = 0; good && part.index && i < part.index.length; i++) if (!(part.index[i] < p.length / 3)) good = false;
    if (!good) { skipped.push(part.name); return false; }
    for (let i = 0; i < p.length; i += 3) for (let k = 0; k < 3; k++) { if (p[i + k] < min[k]) min[k] = p[i + k]; if (p[i + k] > max[k]) max[k] = p[i + k]; }
    triangles += Math.floor(count);
    return true;
  });
  const size = whole.length ? [max[0] - min[0], max[1] - min[1], max[2] - min[2]] : [0, 0, 0], across = Math.hypot(size[0], size[1], size[2]);
  const near = o.tolerance || across * 0.001;
  const result = { triangles, size, min, max, tolerance: near, skipped, groups: [], close: [], joints: [], complete: true, closeComplete: true };
  if (!whole.length) return result;

  const chain = (n) => {
    const to = new Int32Array(n).map((_, i) => i);
    const root = (i) => { while (to[i] !== i) { to[i] = to[to[i]]; i = to[i]; } return i; };
    return { root, join: (a, b) => { const x = root(a), y = root(b); if (x !== y) to[y] = x; return x !== y; } };
  };

  // Each part is taken apart into its loose pieces: a mesh joined in name only is as broken as two meshes.
  const pieces = [], step = across / 100000 || 1;
  whole.forEach((part, of) => {
    const p = part.positions, n = p.length / 3, at = new Map(), same = new Int32Array(n), links = chain(n);
    for (let i = 0; i < n; i++) {
      const key = Math.round((p[i * 3] - min[0]) / step) * 17179869184 + Math.round((p[i * 3 + 1] - min[1]) / step) * 131072 + Math.round((p[i * 3 + 2] - min[2]) / step);
      const first = at.get(key);
      if (first === undefined) { at.set(key, i); same[i] = i; } else same[i] = first;
    }
    const index = part.index || Array.from({ length: n - (n % 3) }, (_, i) => i), by = new Map();
    for (let t = 0; t + 2 < index.length; t += 3) { links.join(same[index[t]], same[index[t + 1]]); links.join(same[index[t]], same[index[t + 2]]); }
    for (let t = 0; t + 2 < index.length; t += 3) { const r = links.root(same[index[t]]); if (!by.has(r)) by.set(r, []); by.get(r).push(index[t], index[t + 1], index[t + 2]); }
    by.forEach((list) => {
      const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
      for (const v of list) for (let k = 0; k < 3; k++) { const c = p[v * 3 + k]; if (c < low[k]) low[k] = c; if (c > high[k]) high[k] = c; }
      pieces.push({ of, name: part.name, p, list, low, high, tree: null });
    });
  });

  /** A tree of boxes over a piece's triangles, so two pieces of thousands are compared in a few hundred steps. */
  const tree = (piece) => {
    if (piece.tree) return piece.tree;
    const { p, list } = piece, n = list.length / 3, order = new Int32Array(n).map((_, i) => i), box = (piece.box = new Float64Array(n * 6));
    for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
      const a = p[list[t * 3] * 3 + k], b = p[list[t * 3 + 1] * 3 + k], c = p[list[t * 3 + 2] * 3 + k];
      box[t * 6 + k] = Math.min(a, b, c); box[t * 6 + 3 + k] = Math.max(a, b, c);
    }
    const make = (from, to) => {
      const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
      for (let i = from; i < to; i++) for (let k = 0, at = order[i] * 6; k < 3; k++) { if (box[at + k] < low[k]) low[k] = box[at + k]; if (box[at + 3 + k] > high[k]) high[k] = box[at + 3 + k]; }
      if (to - from <= 6) return { low, high, own: Array.from(order.subarray(from, to)) };
      const wx = high[0] - low[0], wy = high[1] - low[1], wz = high[2] - low[2], wide = wx >= wy && wx >= wz ? 0 : wy >= wz ? 1 : 2, cut = low[wide] + high[wide];
      let half = from;
      for (let i = from; i < to; i++) { const t = order[i]; if (box[t * 6 + wide] + box[t * 6 + 3 + wide] < cut) { order[i] = order[half]; order[half++] = t; } }
      if (half === from || half === to) half = (from + to) >> 1;
      return { low, high, left: make(from, half), right: make(half, to) };
    };
    return (piece.tree = make(0, n));
  };
  const apart = (a, b) => { let d = 0; for (let k = 0; k < 3; k++) { const g = Math.max(a.low[k] - b.high[k], b.low[k] - a.high[k], 0); d += g * g; } return d; };
  const facesApart = (x, s, y, t) => { let d = 0; for (let k = 0; k < 3; k++) { const g = Math.max(x[s * 6 + k] - y[t * 6 + 3 + k], y[t * 6 + k] - x[s * 6 + 3 + k], 0); d += g * g; } return d; };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const along = (a, d, t) => [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t], clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  /** Nearest points of two line pieces. */
  const lines = (a, b, c, d) => {
    const u = sub(b, a), v = sub(d, c), w = sub(a, c), uu = dot(u, u), vv = dot(v, v), uv = dot(u, v), uw = dot(u, w), vw = dot(v, w), det = uu * vv - uv * uv;
    let s = det > 1e-12 * uu * vv ? clamp((uv * vw - vv * uw) / det) : 0;
    const t = vv ? clamp((uv * s + vw) / vv) : 0;
    s = uu ? clamp((uv * t - uw) / uu) : 0;
    return [along(a, u, s), along(c, v, t)];
  };
  /** The point of a triangle nearest to a point, when it lies on its face; its edges are covered by lines(). */
  const onFace = (q, [a, b, c]) => {
    const n = cross(sub(b, a), sub(c, a)), nn = dot(n, n);
    if (!nn) return null;
    const f = along(q, n, -dot(sub(q, a), n) / nn);
    return dot(cross(sub(b, a), sub(f, a)), n) >= 0 && dot(cross(sub(c, b), sub(f, b)), n) >= 0 && dot(cross(sub(a, c), sub(f, c)), n) >= 0 ? f : null;
  };
  const pierces = (a, b, face) => {
    const n = cross(sub(face[1], face[0]), sub(face[2], face[0])), x = dot(sub(a, face[0]), n), y = dot(sub(b, face[0]), n);
    if (x * y > 0 || x === y) return null;
    const q = along(a, sub(b, a), x / (x - y));
    return onFace(q, face) ? q : null;
  };
  const faces = (s, t) => {
    let best = null, d = Infinity;
    const take = (pair) => { const g = sub(pair[1], pair[0]), v = dot(g, g); if (v < d) { d = v; best = pair; } };
    for (let i = 0; i < 3; i++) {
      const x = pierces(s[i], s[(i + 1) % 3], t) || pierces(t[i], t[(i + 1) % 3], s);
      if (x) return { d: 0, pair: [x, x] };
      const f = onFace(s[i], t), g = onFace(t[i], s);
      if (f) take([s[i], f]);
      if (g) take([g, t[i]]);
      for (let j = 0; j < 3; j++) take(lines(s[i], s[(i + 1) % 3], t[j], t[(j + 1) % 3]));
    }
    return { d, pair: best };
  };
  let late = false;
  const corner = (piece, t) => [0, 1, 2].map((c) => { const v = piece.list[t * 3 + c] * 3; return [piece.p[v], piece.p[v + 1], piece.p[v + 2]]; });
  /** The gap between two pieces and where it is; stops as soon as they touch, or cannot be nearer than the limit. */
  const gap = (a, b, limit) => {
    let best = { d: limit * limit, pair: null };
    const stack = [[tree(a), tree(b)]];
    for (let turn = 0; stack.length; turn++) {
      if (turn % 256 === 0 && Date.now() > until) { late = true; break; }
      const [x, y] = stack.pop();
      if (apart(x, y) >= best.d) continue;
      if (x.own && y.own) {
        for (const s of x.own) for (const t of y.own) {
          if (facesApart(a.box, s, b.box, t) >= best.d) continue;
          const found = faces(corner(a, s), corner(b, t));
          if (found.d < best.d) best = found;
          if (best.pair && best.d <= near * near) return { gap: 0, pair: best.pair };
        }
        continue;
      }
      const next = x.own || (!y.own && y.high[0] - y.low[0] + y.high[1] - y.low[1] + y.high[2] - y.low[2] > x.high[0] - x.low[0] + x.high[1] - x.low[1] + x.high[2] - x.low[2])
        ? [[x, y.left], [x, y.right]] : [[x.left, y], [x.right, y]];
      next.sort((m, n) => apart(n[0], n[1]) - apart(m[0], m[1]));
      stack.push(next[0], next[1]);
    }
    return best.pair ? { gap: Math.sqrt(best.d), pair: best.pair } : null;
  };
  /** A part held inside a closed one, such as an eye in a head, belongs to it although no surface meets. */
  const inside = (a, b) => {
    for (let k = 0; k < 3; k++) if (a.low[k] < b.low[k] || a.high[k] > b.high[k]) return false;
    const from = corner(a, 0)[0];
    return [[1, 0.0137, 0.0071], [0.0113, 1, 0.0091]].every((way) => {
      const end = along(from, way, across * 2);
      let hits = 0;
      for (let t = 0; t < b.list.length / 3; t++) if (pierces(from, end, corner(b, t))) hits++;
      return hits % 2 === 1;
    });
  };

  const groups = chain(pieces.length), wide = across * 0.025, order = pieces.map((_, i) => i).sort((a, b) => pieces[a].low[0] - pieces[b].low[0]);
  const pairs = (reach, visit) => {
    for (let i = 0; i < order.length; i++) for (let j = i + 1; j < order.length && pieces[order[j]].low[0] <= pieces[order[i]].high[0] + reach; j++) {
      if (apart(pieces[order[i]], pieces[order[j]]) <= reach * reach) visit(order[i], order[j]);
      if (late || Date.now() > until) { late = true; return false; }
    }
    return true;
  };
  // First only whether pieces touch, which settles what hangs together. What was not compared in time is never called loose.
  const met = new Set(), pairOf = (a, b) => (a.of < b.of ? a.of + ' ' + b.of : b.of + ' ' + a.of);
  result.complete = pairs(near, (i, j) => {
    const a = pieces[i], b = pieces[j];
    if (groups.root(i) === groups.root(j)) return;
    if (gap(a, b, near * 1.0001) || inside(a, b) || inside(b, a)) { groups.join(i, j); met.add(pairOf(a, b)); }
  }) && !late;
  // Then the parts that come close to each other without touching, although something else may hold both.
  const closest = new Map();
  result.closeComplete = result.complete && pairs(wide, (i, j) => {
    const a = pieces[i], b = pieces[j], key = pairOf(a, b), known = closest.get(key);
    if (a.of === b.of || met.has(key)) return;
    const found = gap(a, b, known ? known.gap : wide);
    if (found && !found.gap) { met.add(key); closest.delete(key); } else if (found) closest.set(key, { a: a.name, b: b.name, gap: found.gap });
  }) && !late;
  if (!result.closeComplete) closest.clear();
  const wanted = (name) => pieces.filter((piece) => piece.name === name);
  for (const [a, b] of o.joints || []) {
    const from = wanted(a), to = wanted(b);
    if (!from.length || !to.length) { result.joints.push({ a, b, missing: from.length ? b : a, touches: false }); continue; }
    let best = null;
    for (const x of from) for (const y of to) { const found = gap(x, y, best ? best.gap : across * 2); if (found && (!best || found.gap < best.gap)) best = found; if (!best || best.gap) if (inside(x, y) || inside(y, x)) best = { gap: 0, pair: null }; }
    result.joints.push({ a, b, touches: Boolean(best && !best.gap), gap: best ? best.gap : null, move: best && best.gap ? sub(best.pair[1], best.pair[0]) : null });
  }
  if (!result.complete) return result;
  const by = new Map();
  pieces.forEach((piece, i) => { const r = groups.root(i); if (!by.has(r)) by.set(r, []); by.get(r).push(piece); });
  const span = (list) => list.reduce((sum, piece) => sum + Math.hypot(piece.high[0] - piece.low[0], piece.high[1] - piece.low[1], piece.high[2] - piece.low[2]), 0);
  const all = Array.from(by.values()).sort((a, b) => span(b) - span(a));
  all.forEach((list, at) => {
    const low = Math.min(...list.map((piece) => piece.low[up])), group = { parts: Array.from(new Set(list.map((piece) => piece.name))), pieces: list.length, stands: low <= min[up] + near, gap: null, nearest: null, move: null };
    if (at && at <= 40) {
      const rest = [];
      all.forEach((other, k) => { if (k !== at) for (const x of list) for (const y of other) rest.push([apart(x, y), x, y]); });
      rest.sort((a, b) => a[0] - b[0]);
      let best = null;
      for (const [d, x, y] of rest) {
        if (best && d >= best.gap * best.gap) break;
        const found = gap(x, y, best ? best.gap : across * 2);
        if (found) best = Object.assign(found, { name: y.name });
        if (late) break;
      }
      if (best) { group.gap = best.gap; group.nearest = best.name; group.move = sub(best.pair[1], best.pair[0]); }
    }
    result.groups.push(group);
  });
  result.close = Array.from(closest.values()).sort((a, b) => a.gap - b.gap).slice(0, 8);
  return result;
}
