/**
 * Solid bodies for games made here: Xroga's own code, plain JavaScript, no download. Metres, seconds, y up (as in three.js).
 * A flat game is the same world with { flat: true }: everything stays in one plane and turns only within it.
 * The solver takes small steps with soft contacts and keeps its impulses from step to step, so stacks stand still.
 */
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add3 = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s], cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], size3 = (a) => Math.hypot(a[0], a[1], a[2]), unit3 = (a) => { const l = size3(a); return l > 1e-12 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0]; }, held = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const three = (v, or) => (Array.isArray(v) ? [Number(v[0]) || 0, Number(v[1]) || 0, Number(v[2]) || 0] : v && typeof v === 'object' ? [Number(v.x) || 0, Number(v.y) || 0, Number(v.z) || 0] : or);
/** The three own directions of a turned body, from its quaternion. */
const axesOf = ([x, y, z, w]) => [[1 - 2 * (y * y + z * z), 2 * (x * y + w * z), 2 * (x * z - w * y)], [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)], [2 * (x * z + w * y), 2 * (y * z - w * x), 1 - 2 * (x * x + y * y)]];
const outward = (A, v) => [A[0][0] * v[0] + A[1][0] * v[1] + A[2][0] * v[2], A[0][1] * v[0] + A[1][1] * v[1] + A[2][1] * v[2], A[0][2] * v[0] + A[1][2] * v[1] + A[2][2] * v[2]], inward = (A, v) => [dot3(A[0], v), dot3(A[1], v), dot3(A[2], v)];
/** A quaternion from turns in radians about x, y and z, in that order. */
function turned(x = 0, y = 0, z = 0) { const a = Math.sin(x / 2), b = Math.sin(y / 2), c = Math.sin(z / 2), d = Math.cos(x / 2), e = Math.cos(y / 2), f = Math.cos(z / 2); return [a * e * f + d * b * c, d * b * f - a * e * c, d * e * c + a * b * f, d * e * f - a * b * c]; }

const nearOnLine = (p, a, b) => { const d = sub3(b, a), l = dot3(d, d), t = l ? held(dot3(sub3(p, a), d) / l, 0, 1) : 0; return add3(a, d, t); };
function nearOnTriangle(p, [a, b, c]) {
  const ab = sub3(b, a), ac = sub3(c, a), ap = sub3(p, a), n = cross3(ab, ac), l = dot3(n, n);
  if (l > 1e-18) { const v = dot3(cross3(ap, ac), n) / l, w = dot3(cross3(ab, ap), n) / l; if (v >= 0 && w >= 0 && v + w <= 1) return add3(add3(a, ab, v), ac, w); }
  let best, least = Infinity; for (const q of [nearOnLine(p, a, b), nearOnLine(p, b, c), nearOnLine(p, c, a)]) { const d = sub3(p, q), s = dot3(d, d); if (s < least) { least = s; best = q; } } return best;
}
/** Between a line and a solid with a nearest-point rule: going back and forth ends at the closest pair, since both are convex. */
function closest(a, b, near) { let p = add3(a, sub3(b, a), 0.5), q = near(p); for (let i = 0; i < 12; i++) { const next = nearOnLine(q, a, b), d = sub3(next, p); p = next; q = near(p); if (dot3(d, d) < 1e-12) break; } return [p, q]; }

/** Where two bodies touch or are about to: [{ at, n (from a to b), gap }]. */
function touching(a, b, margin) {
  if (a.shape.kind === 'mesh') return touching(b, a, margin).map((c) => ({ ...c, n: [-c.n[0], -c.n[1], -c.n[2]] }));
  if (b.shape.kind === 'mesh') return onMesh(a, b, margin);
  const boxA = a.shape.kind === 'box', boxB = b.shape.kind === 'box';
  if (boxA && boxB) return boxes(a, b, margin);
  if (boxA) return touching(b, a, margin).map((c) => ({ ...c, n: [-c.n[0], -c.n[1], -c.n[2]] }));
  const [a0, a1] = coreOf(a), ra = a.shape.r;
  if (!boxB) {
    const [b0, b1] = coreOf(b), out = [], put = (p, q) => { const d = sub3(q, p), l = size3(d), gap = l - ra - b.shape.r; if (gap > margin) return; const n = l > 1e-9 ? [d[0] / l, d[1] / l, d[2] / l] : [0, 1, 0]; if (!out.some((c) => size3(sub3(c.at, add3(p, n, ra))) < 0.01)) out.push({ at: add3(p, n, ra), n, gap }); };
    const [p, q] = closest(a0, a1, (v) => nearOnLine(v, b0, b1)); put(p, q);
    // Two lying side by side need a second place to rest on.
    if (a.shape.half && b.shape.half) for (const v of [a0, a1]) { const w = nearOnLine(v, b0, b1); if (size3(sub3(v, w)) < size3(sub3(p, q)) + 0.01) put(v, w); }
    return out;
  }
  const out = [], put = (p) => {
    const v = inward(b.axes, sub3(p, b.pos)), h = b.shape.halfs, c = [held(v[0], -h[0], h[0]), held(v[1], -h[1], h[1]), held(v[2], -h[2], h[2])], d = sub3(v, c), l = size3(d); let n, gap;
    if (l > 1e-9) { n = outward(b.axes, [-d[0] / l, -d[1] / l, -d[2] / l]); gap = l - ra; } else { let k = 0, deep = Infinity; for (let i = 0; i < 3; i++) if (!(a.world.flat && i === 2) && h[i] - Math.abs(v[i]) < deep) { deep = h[i] - Math.abs(v[i]); k = i; } const m = [0, 0, 0]; m[k] = v[k] < 0 ? 1 : -1; n = outward(b.axes, m); gap = -deep - ra; }
    if (gap <= margin && !out.some((o) => size3(sub3(o.at, add3(p, n, ra))) < 0.01)) out.push({ at: add3(p, n, ra), n, gap });
  };
  const near = (p) => { const v = inward(b.axes, sub3(p, b.pos)), h = b.shape.halfs; return add3(b.pos, outward(b.axes, [held(v[0], -h[0], h[0]), held(v[1], -h[1], h[1]), held(v[2], -h[2], h[2])])); };
  if (a.shape.half) { put(closest(a0, a1, near)[0]); put(a0); put(a1); } else put(a.pos);
  return out;
}
const coreOf = (b) => { if (!b.shape.half) return [b.pos, b.pos]; const y = b.axes[1]; return [add3(b.pos, y, -b.shape.half), add3(b.pos, y, b.shape.half)]; };
function boxes(a, b, margin) {
  const d = sub3(b.pos, a.pos), A = a.axes, B = b.axes, ha = a.shape.halfs, hb = b.shape.halfs; let best = -Infinity, n, kind = 0;
  const reach = (X, h, v) => Math.abs(dot3(X[0], v)) * h[0] + Math.abs(dot3(X[1], v)) * h[1] + Math.abs(dot3(X[2], v)) * h[2];
  const check = (v, which, favour) => { const l = size3(v); if (l < 1e-6) return true; const u = [v[0] / l, v[1] / l, v[2] / l], s = dot3(d, u), gap = Math.abs(s) - reach(A, ha, u) - reach(B, hb, u); if (gap > margin) return false; if (gap > best + favour) { best = gap; n = s < 0 ? [-u[0], -u[1], -u[2]] : u; kind = which; } return true; };
  const most = a.world.flat ? 2 : 3;
  for (let i = 0; i < most; i++) if (!check(A[i], 1, 0)) return []; for (let i = 0; i < most; i++) if (!check(B[i], 2, 1e-4)) return [];
  // Edge against edge, only when it separates clearly better: faces give steadier rests.
  if (!a.world.flat) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) if (!check(cross3(A[i], B[j]), 3, 0.002 + Math.abs(best) * 0.05)) return [];
  if (kind === 3) { const far = (X, h, p, v) => { const q = p.slice(); for (let i = 0; i < 3; i++) { const s = dot3(X[i], v) > 0 ? h[i] : -h[i]; for (let k = 0; k < 3; k++) q[k] += X[i][k] * s; } return q; }, p = far(A, ha, a.pos, n), q = far(B, hb, b.pos, [-n[0], -n[1], -n[2]]), ea = A.reduce((u, v) => (Math.abs(dot3(v, n)) < Math.abs(dot3(u, n)) ? v : u)), eb = B.reduce((u, v) => (Math.abs(dot3(v, n)) < Math.abs(dot3(u, n)) ? v : u)), r = sub3(q, p), c = dot3(ea, eb), t = (dot3(r, ea) - c * dot3(r, eb)) / (1 - c * c || 1); return [{ at: add3(p, ea, t), n, gap: best }]; }
  // Face against face: the other body's side is cut to the outline of this one.
  const first = kind === 1, R = first ? A : B, hr = first ? ha : hb, pr = first ? a.pos : b.pos, I = first ? B : A, hi = first ? hb : ha, pi = first ? b.pos : a.pos, m = first ? n : [-n[0], -n[1], -n[2]];
  let k = 0, f = 0; for (let i = 1; i < 3; i++) { if (Math.abs(dot3(R[i], m)) > Math.abs(dot3(R[k], m))) k = i; if (Math.abs(dot3(I[i], m)) > Math.abs(dot3(I[f], m))) f = i; }
  const side = dot3(I[f], m) > 0 ? -1 : 1, mid = add3(pi, I[f], side * hi[f]), u = (f + 1) % 3, w = (f + 2) % 3; let face = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([s, t]) => add3(add3(mid, I[u], s * hi[u]), I[w], t * hi[w]));
  for (const i of [(k + 1) % 3, (k + 2) % 3]) for (const s of [1, -1]) { const v = [R[i][0] * s, R[i][1] * s, R[i][2] * s], edge = dot3(v, pr) + hr[i], next = []; for (let j = 0; j < face.length; j++) { const p = face[j], q = face[(j + 1) % face.length], x = dot3(v, p) - edge, y = dot3(v, q) - edge; if (x <= 0) next.push(p); if (x < 0 !== y < 0 && x !== y) next.push(add3(p, sub3(q, p), x / (x - y))); } face = next; if (!face.length) return []; }
  const plane = dot3(m, pr) + hr[k], out = []; for (const p of face) { const gap = dot3(m, p) - plane; if (gap <= margin && !out.some((o) => size3(sub3(o.p, p)) < 1e-4)) out.push({ p, at: first ? p : add3(p, m, -gap), n, gap }); }
  if (out.length > 4) { // the deepest, and those that spread widest
    const keep = [out.reduce((x, y) => (y.gap < x.gap ? y : x))]; while (keep.length < 4) keep.push(out.reduce((x, y) => { const s = (o) => Math.min(...keep.map((q) => size3(sub3(q.p, o.p)))); return s(y) > s(x) ? y : x; })); return keep;
  }
  return out;
}
function onMesh(a, b, margin) {
  const out = [], reach = add3([margin, margin, margin], a.hi), lo = sub3(a.lo, [margin, margin, margin]);
  const put = (at, n, gap) => { if (gap <= margin && !out.some((o) => size3(sub3(o.at, at)) < 0.02 && dot3(o.n, n) > 0.95)) out.push({ at, n, gap }); };
  b.shape.near(sub3(lo, b.pos), sub3(reach, b.pos), (tri, flat) => {
    const t = tri.map((p) => add3(p, b.pos)), up = flat;
    if (a.shape.kind === 'box') { for (let i = 0; i < 8; i++) { const h = a.shape.halfs, p = add3(a.pos, outward(a.axes, [i & 1 ? h[0] : -h[0], i & 2 ? h[1] : -h[1], i & 4 ? h[2] : -h[2]])), gap = dot3(sub3(p, t[0]), up); if (gap > margin || gap < -0.5 * Math.max(...h) - 0.1) continue; const q = add3(p, up, -gap); if (size3(sub3(nearOnTriangle(q, t), q)) < 1e-4) put(p, [-up[0], -up[1], -up[2]], gap); } for (const p of t) { const v = inward(a.axes, sub3(p, a.pos)), h = a.shape.halfs; let k = 0, deep = Infinity; for (let i = 0; i < 3; i++) if (h[i] - Math.abs(v[i]) < deep) { deep = h[i] - Math.abs(v[i]); k = i; } if (deep > 0) { const m = [0, 0, 0]; m[k] = v[k] < 0 ? -1 : 1; const n = outward(a.axes, m); if (dot3(n, up) < -0.2) put(p, n, -deep); } } return; }
    const [a0, a1] = coreOf(a), test = (p) => { const q = nearOnTriangle(p, t), d = sub3(q, p), l = size3(d), above = dot3(sub3(p, t[0]), up); if (above < 0) { if (above > -a.shape.r * 1.5 && size3(sub3(nearOnTriangle(add3(p, up, -above), t), add3(p, up, -above))) < 1e-4) put(add3(p, up, -above), [-up[0], -up[1], -up[2]], above - a.shape.r); return; } if (l > 1e-9) put(q, [d[0] / l, d[1] / l, d[2] / l], l - a.shape.r); };
    if (a.shape.half) { test(closest(a0, a1, (p) => nearOnTriangle(p, t))[0]); test(a0); test(a1); } else test(a.pos);
  });
  // The seams between triangles of one floor must not catch a thing that slides over them.
  out.sort((x, y) => x.gap - y.gap); return out.slice(0, 8);
}
/** Triangles found by place: a floor plan of squares, each with what stands over it. */
function meshShape(points, index) {
  const tris = [], lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], at = (i) => [points[i * 3], points[i * 3 + 1], points[i * 3 + 2]], many = index ? index.length : points.length / 3; let wide = 0;
  for (let i = 0; i < many; i += 3) { const t = [0, 1, 2].map((k) => at(index ? index[i + k] : i + k)), n = cross3(sub3(t[1], t[0]), sub3(t[2], t[0])); if (size3(n) < 1e-12) continue; const a = [0, 1, 2].map((k) => Math.min(t[0][k], t[1][k], t[2][k])), b = [0, 1, 2].map((k) => Math.max(t[0][k], t[1][k], t[2][k])); tris.push({ t, n: unit3(n), a, b }); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], a[k]); hi[k] = Math.max(hi[k], b[k]); } wide += Math.max(b[0] - a[0], b[2] - a[2]); }
  if (!tris.length) throw new Error('A mesh body needs triangles'); const cell = Math.max(wide / tris.length * 1.5, Math.max(hi[0] - lo[0], hi[2] - lo[2]) / 400, 1e-3), W = Math.floor((hi[0] - lo[0]) / cell) + 1, D = Math.floor((hi[2] - lo[2]) / cell) + 1, cells = new Map();
  tris.forEach((t, i) => { for (let x = Math.floor((t.a[0] - lo[0]) / cell); x <= (t.b[0] - lo[0]) / cell; x++) for (let z = Math.floor((t.a[2] - lo[2]) / cell); z <= (t.b[2] - lo[2]) / cell; z++) { const key = x + z * W, list = cells.get(key); if (list) list.push(i); else cells.set(key, [i]); } });
  const seen = new Uint32Array(tris.length); let turn = 0;
  return { kind: 'mesh', lo, hi, near(a, b, run) { turn++; const x1 = Math.min(W - 1, Math.floor((b[0] - lo[0]) / cell)), z1 = Math.min(D - 1, Math.floor((b[2] - lo[2]) / cell)); for (let x = Math.max(0, Math.floor((a[0] - lo[0]) / cell)); x <= x1; x++) for (let z = Math.max(0, Math.floor((a[2] - lo[2]) / cell)); z <= z1; z++) for (const i of cells.get(x + z * W) || []) { const t = tris[i]; if (seen[i] === turn || t.b[1] < a[1] || t.a[1] > b[1] || t.b[0] < a[0] || t.a[0] > b[0] || t.b[2] < a[2] || t.a[2] > b[2]) continue; seen[i] = turn; run(t.t, t.n); } } };
}

/**
 * A world of bodies. world.add({ shape: 'box' | 'ball' | 'capsule' | 'mesh', size: [x, y, z] in full measures, r, h (whole height of a capsule), points and index of a
 * mesh, at, turn: [x, y, z] in radians, mass, fixed, moving (goes where its speed says and pushes others), friction, bounce, sensor (only tells), group, meets, tag,
 * drag, spinDrag, lift: 0 to 1 less weight, upright: never tips over }) gives the body: pos, q (quaternion), vel, spin are plain lists to read or set.
 * world.step(seconds) moves everything; world.on('touch' | 'leave', (a, b, contact) => ...) tells what meets; ray, inside, link, walker and car are below.
 */
function openWorld(options = {}) {
  const world = { flat: Boolean(options.flat), gravity: three(options.gravity, [0, -9.81, 0]), bodies: [], links: [], time: 0 }, ears = { touch: new Set(), leave: new Set() }; let ids = 0, pairs = new Map();
  const place = (b) => { b.axes = axesOf(b.q); const s = b.shape; if (s.kind === 'mesh') { b.lo = add3(s.lo, b.pos); b.hi = add3(s.hi, b.pos); return; } const e = s.kind === 'box' ? [0, 1, 2].map((k) => Math.abs(b.axes[0][k]) * s.halfs[0] + Math.abs(b.axes[1][k]) * s.halfs[1] + Math.abs(b.axes[2][k]) * s.halfs[2]) : [0, 1, 2].map((k) => Math.abs(b.axes[1][k]) * (s.half || 0) + s.r); b.lo = sub3(b.pos, e); b.hi = add3(b.pos, e); };
  world.add = (o) => {
    const kind = o.shape === 'ball' || o.shape === 'sphere' ? 'ball' : o.shape || 'box', size = three(o.size, [1, 1, 1]).map((v) => Math.max(1e-4, Math.abs(v))), r = Math.max(1e-4, o.r || 0.5), h = Math.max(r * 2, o.h || 1.8), shape = kind === 'box' ? { kind, halfs: size.map((v) => v / 2) } : kind === 'mesh' ? meshShape(o.points, o.index) : { kind, r, half: kind === 'capsule' ? h / 2 - r : 0 };
    const still = Boolean(o.fixed || o.moving || kind === 'mesh'), volume = kind === 'box' ? size[0] * size[1] * size[2] : (4 / 3) * Math.PI * r ** 3 + (shape.half || 0) * 2 * Math.PI * r * r, mass = o.mass > 0 ? o.mass : Math.max(1e-3, volume * 300), I = kind === 'box' ? [size[1] ** 2 + size[2] ** 2, size[0] ** 2 + size[2] ** 2, size[0] ** 2 + size[1] ** 2].map((v) => (v * mass) / 12) : kind === 'capsule' ? [(mass * (3 * r * r + h * h)) / 12, (mass * r * r) / 2, (mass * (3 * r * r + h * h)) / 12] : [0.4 * mass * r * r, 0.4 * mass * r * r, 0.4 * mass * r * r];
    const body = { id: ++ids, world, shape, tag: o.tag, data: o.data, pos: three(o.at, [0, 0, 0]), q: Array.isArray(o.q) ? o.q.slice() : turned(...three(o.turn, [0, 0, 0])), vel: three(o.vel, [0, 0, 0]), spin: three(o.spin, [0, 0, 0]), mass, im: still ? 0 : 1 / mass, ii: still || o.upright ? [0, 0, 0] : world.flat ? [0, 0, 1 / I[2]] : I.map((v) => 1 / v), friction: o.friction ?? 0.6, bounce: o.bounce ?? 0, sensor: Boolean(o.sensor), moving: Boolean(o.moving), fixed: still && !o.moving, group: o.group ?? 1, meets: o.meets ?? 0xffff, drag: o.drag ?? 0.02, spinDrag: o.spinDrag ?? 0.05, lift: o.lift || 0, asleep: false, calm: 0, force: [0, 0, 0], twist: [0, 0, 0] };
    body.push = (v, at) => { wake(body); const p = three(v, [0, 0, 0]); body.vel = add3(body.vel, p, body.im); if (at) { const t = cross3(sub3(three(at, body.pos), body.pos), p); body.spin = add3(body.spin, turnedBy(body, t)); } };
    body.pull = (v, at) => { wake(body); const p = three(v, [0, 0, 0]); body.force = add3(body.force, p); if (at) body.twist = add3(body.twist, cross3(sub3(three(at, body.pos), body.pos), p)); };
    body.speedAt = (p) => add3(body.vel, cross3(body.spin, sub3(p, body.pos)));
    /** Puts a three.js mesh where the body is; between is how far to the next step, from the game loop. */
    body.show = (mesh, between = 1) => { const p = body.was || body.pos; mesh.position.set(p[0] + (body.pos[0] - p[0]) * between, p[1] + (body.pos[1] - p[1]) * between, p[2] + (body.pos[2] - p[2]) * between); if (mesh.quaternion) { if (body.wasQ && between < 1) { const s = body.wasQ.reduce((n, v, i) => n + v * body.q[i], 0) < 0 ? -1 : 1, m = body.wasQ.map((v, i) => v + (body.q[i] * s - v) * between), l = Math.hypot(...m) || 1; mesh.quaternion.set(m[0] / l, m[1] / l, m[2] / l, m[3] / l); } else mesh.quaternion.set(...body.q); } };
    body.was = body.pos.slice(); body.wasQ = body.q.slice(); body.gone = [0, 0, 0]; body.turn = [0, 0, 0]; place(body); world.bodies.push(body); return body;
  };
  world.remove = (body) => { if (!world.bodies.includes(body)) return; for (const c of pairs.values()) if (c.a === body || c.b === body) { wake(c.a); wake(c.b); } world.bodies = world.bodies.filter((b) => b !== body); world.links = world.links.filter((l) => l.a !== body && l.b !== body); for (const [key, c] of pairs) if (c.a === body || c.b === body) pairs.delete(key); };
  world.on = (what, run) => { ears[what].add(run); return () => ears[what].delete(run); };
  const wake = (b) => { b.asleep = false; b.calm = 0; }; world.wake = wake;
  const turnedBy = (b, t) => { const v = inward(b.axes, t); return outward(b.axes, [v[0] * b.ii[0], v[1] * b.ii[1], v[2] * b.ii[2]]); };
  const weight = (b, r, n) => { const c = cross3(r, n); return b.im + dot3(c, turnedBy(b, c)); };
  const hit = (b, r, n, j) => { if (b.im) { b.vel[0] += n[0] * j * b.im; b.vel[1] += n[1] * j * b.im; b.vel[2] += n[2] * j * b.im; } if (b.ii[0] || b.ii[1] || b.ii[2]) { const t = turnedBy(b, cross3(r, [n[0] * j, n[1] * j, n[2] * j])); b.spin[0] += t[0]; b.spin[1] += t[1]; b.spin[2] += t[2]; } };
  const between = (a, b, ra, rb, n) => { const u = a.vel, v = b.vel, s = a.spin, t = b.spin; return (v[0] + t[1] * rb[2] - t[2] * rb[1] - u[0] - s[1] * ra[2] + s[2] * ra[1]) * n[0] + (v[1] + t[2] * rb[0] - t[0] * rb[2] - u[1] - s[2] * ra[0] + s[0] * ra[2]) * n[1] + (v[2] + t[0] * rb[1] - t[1] * rb[0] - u[2] - s[0] * ra[1] + s[1] * ra[0]) * n[2]; };

  // A contact direction with all that never changes within a step, so solving it is plain arithmetic: direction, both levers, both answers of the turning.
  const line = (a, b, c, n) => { const x = cross3(c.ra, n), y = cross3(c.rb, n), u = turnedBy(a, x), v = turnedBy(b, y); return { x: n[0], y: n[1], z: n[2], ax: x[0], ay: x[1], az: x[2], bx: y[0], by: y[1], bz: y[2], ux: u[0], uy: u[1], uz: u[2], vx: v[0], vy: v[1], vz: v[2], m: 1 / (a.im + b.im + dot3(x, u) + dot3(y, v) || 1) }; };
  const apart = (l, u, s, v, t) => l.x * (v[0] - u[0]) + l.y * (v[1] - u[1]) + l.z * (v[2] - u[2]) + l.bx * t[0] + l.by * t[1] + l.bz * t[2] - l.ax * s[0] - l.ay * s[1] - l.az * s[2];
  const give = (l, a, b, j) => { let v = a.vel, w = a.spin, k = j * a.im; if (k) { v[0] -= l.x * k; v[1] -= l.y * k; v[2] -= l.z * k; w[0] -= l.ux * j; w[1] -= l.uy * j; w[2] -= l.uz * j; } v = b.vel; w = b.spin; k = j * b.im; if (k) { v[0] += l.x * k; v[1] += l.y * k; v[2] += l.z * k; w[0] += l.vx * j; w[1] += l.vy * j; w[2] += l.vz * j; } };

  /** Holds two bodies together: { at } a ball joint, { at, axis } a hinge, with motor: turns per second in radians and power, or { spring: length, stiff, damp } a spring. b left out means the world. */
  world.link = (a, b, o) => {
    b = b || world.ground || (world.ground = Object.assign(world.add({ size: [0.001, 0.001, 0.001], fixed: true, sensor: true, meets: 0 }), { hidden: true })); const at = three(o.at, a.pos), at2 = three(o.to, at), axis = o.axis && unit3(three(o.axis, [0, 0, 1]));
    const link = { a, b, pa: inward(a.axes, sub3(at, a.pos)), pb: inward(b.axes, sub3(at2, b.pos)), aa: axis && inward(a.axes, axis), ab: axis && inward(b.axes, axis), motor: o.motor, power: o.power ?? 50, spring: o.spring, stiff: o.stiff ?? 200, damp: o.damp ?? 5, sum: [0, 0, 0], cut() { world.links = world.links.filter((l) => l !== link); wake(a); wake(b); } }; world.links.push(link); wake(a); wake(b); return link;
  };
  const holdLink = (l, dt, soft, first) => {
    const { a, b } = l, ra = outward(a.axes, l.pa), rb = outward(b.axes, l.pb), off = sub3(add3(b.pos, rb), add3(a.pos, ra));
    if (l.spring !== undefined) { if (!first) return; const d = size3(off) || 1e-6, n = off.map((v) => v / d), j = -((d - l.spring) * l.stiff + between(a, b, ra, rb, n) * l.damp) * dt, m = weight(a, ra, n) + weight(b, rb, n), k = held(j, -0.8 * Math.abs(d - l.spring) / (dt * m || 1) - 50 * dt, 0.8 * Math.abs(d - l.spring) / (dt * m || 1) + 50 * dt); hit(a, ra, n, -k); hit(b, rb, n, k); return; }
    // All directions at once: one after the other never settles when the joint is far from the middle of a small body.
    const E = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], give = (n) => { const u = cross3(turnedBy(a, cross3(ra, n)), ra), v = cross3(turnedBy(b, cross3(rb, n)), rb); return [0, 1, 2].map((k) => n[k] * (a.im + b.im) + u[k] + v[k]); }, K = E.map(give), want = E.map((n, k) => -(between(a, b, ra, rb, n) + (soft ? held((off[k] * 0.2) / dt, -8, 8) : 0))); if (world.flat) { K[2] = [0, 0, 1]; K[0][2] = K[1][2] = 0; want[2] = 0; }
    const x0 = cross3(K[1], K[2]), det = dot3(K[0], x0); if (Math.abs(det) > 1e-18) { const j = [dot3(want, x0) / det, dot3(K[0], cross3(want, K[2])) / det, dot3(K[0], cross3(K[1], want)) / det], l = size3(j); if (l > 0) { const n = j.map((v) => v / l); hit(a, ra, n, -l); hit(b, rb, n, l); } }
    if (!l.aa) return; const x = outward(a.axes, l.aa), y = outward(b.axes, l.ab), swing = (n, want, most) => { const m = dot3(n, turnedBy(a, n)) + dot3(n, turnedBy(b, n)); if (!m) return; const j = held((want - dot3(sub3(b.spin, a.spin), n)) / m, -most, most); a.spin = add3(a.spin, turnedBy(a, n), -j); b.spin = add3(b.spin, turnedBy(b, n), j); };
    if (!world.flat) { const u = unit3(Math.abs(x[0]) < 0.7 ? cross3(x, [1, 0, 0]) : cross3(x, [0, 1, 0])), w = cross3(x, u), e = cross3(x, y); swing(u, soft ? (-dot3(e, u) * 0.2) / dt : 0, Infinity); swing(w, soft ? (-dot3(e, w) * 0.2) / dt : 0, Infinity); }
    if (l.motor !== undefined && first) swing(x, l.motor, l.power * dt);
  };

  const meet = (dt) => {
    const list = world.bodies.filter((b) => !b.hidden).sort((a, b) => a.lo[0] - b.lo[0]), now = new Map(), open = [], g = size3(world.gravity);
    for (const b of list) {
      const far = 0.02 + size3(b.vel) * dt; let keep = 0;
      for (const a of open) {
        const room = far + 0.02 + size3(a.vel) * dt; if (a.hi[0] + room < b.lo[0] && !a.vast) { continue; } open[keep++] = a;
        if ((!a.im && !b.im && !a.sensor && !b.sensor) || (a.fixed && b.fixed) || !(a.group & b.meets) || !(b.group & a.meets) || (a.asleep && b.asleep) || a.lo[1] > b.hi[1] + room || b.lo[1] > a.hi[1] + room || a.lo[2] > b.hi[2] + room || b.lo[2] > a.hi[2] + room) continue;
        if (world.links.some((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a))) continue;
        const only = a.sensor || b.sensor, spots = touching(a, b, only ? 0 : room); if (!spots.length) continue;
        const key = a.id < b.id ? a.id + ':' + b.id : b.id + ':' + a.id, before = pairs.get(key), pair = { a, b, spots, only, near: spots.some((c) => c.gap < 0.01), told: before?.told };
        now.set(key, pair); if (only) continue;
        const friction = Math.sqrt(a.friction * b.friction), bounce = Math.max(a.bounce, b.bounce), same = before && before.a === a;
        for (const c of spots) {
          c.ra = sub3(c.at, a.pos); c.rb = sub3(add3(c.at, c.n, c.gap), b.pos); c.mid = a.im ? inward(a.axes, c.ra) : inward(b.axes, c.rb); c.own = a.im ? 1 : 2;
          c.u = unit3(Math.abs(c.n[0]) < 0.7 ? cross3(c.n, [1, 0, 0]) : cross3(c.n, [0, 1, 0])); c.w = cross3(c.n, c.u); c.N = line(a, b, c, c.n); c.U = line(a, b, c, c.u); c.W = line(a, b, c, c.w); c.friction = friction; c.jn = c.ju = c.jw = 0;
          const speed = apart(c.N, a.vel, a.spin, b.vel, b.spin); c.back = speed < -Math.max(0.6, g * dt * 4) ? -speed * bounce : 0; c.most = 0;
          const old = same && before.spots.find((o) => o.own === c.own && size3(sub3(o.mid, c.mid)) < 0.04 && dot3(o.n, c.n) > 0.9); if (old) { c.jn = old.jn; const t = add3([old.u[0] * old.ju, old.u[1] * old.ju, old.u[2] * old.ju], old.w, old.jw); c.ju = dot3(t, c.u); c.jw = dot3(t, c.w); }
        }
      }
      open.length = keep; open.push(b);
    }
    for (const [key, c] of now) { if (!c.told && c.near) { c.told = true; for (const run of ears.touch) run(c.a, c.b, c.spots[0]); } if (c.near && c.a.asleep !== c.b.asleep) { const [s, m] = c.a.asleep ? [c.a, c.b] : [c.b, c.a]; if (!c.only && (m.im || m.moving) && size3(m.vel) > 0.05) wake(s); } void key; }
    for (const [key, c] of pairs) if (c.told && !now.has(key)) for (const run of ears.leave) run(c.a, c.b);
    pairs = now;
  };
  /** A body at rest with all it rests on costs nothing until something moves it. */
  const rest = (dt) => {
    const root = new Map(), find = (b) => { let r = b; while (root.get(r) && root.get(r) !== r) r = root.get(r); return r; }, join = (a, b) => { if (a.im && b.im) root.set(find(a), find(b)); };
    for (const c of pairs.values()) if (!c.only && c.near) join(c.a, c.b); for (const l of world.links) join(l.a, l.b); const calm = new Map();
    for (const b of world.bodies) if (b.im) { b.calm = size3(b.vel) < 0.08 && size3(b.spin) < 0.08 ? b.calm + dt : 0; const r = find(b); calm.set(r, Math.min(calm.get(r) ?? Infinity, b.calm)); }
    const carried = new Set(); for (const c of pairs.values()) if (c.near && (c.a.moving || c.b.moving) && size3((c.a.moving ? c.a : c.b).vel) > 1e-4) carried.add(find(c.a.moving ? c.b : c.a));
    for (const b of world.bodies) if (b.im) { const r = find(b), sleep = calm.get(r) > 0.6 && !carried.has(r) && !b.awake; if (sleep && !b.asleep) { b.vel = [0, 0, 0]; b.spin = [0, 0, 0]; } b.asleep = sleep; }
  };
  world.step = (seconds) => {
    const dt = held(seconds, 1e-5, 1 / 20), parts = options.parts || 4, h = dt / parts; world.time += dt;
    for (const b of world.bodies) { b.was = b.pos.slice(); b.wasQ = b.q.slice(); b.gone = [0, 0, 0]; b.turn = [0, 0, 0]; if (world.flat && b.im) { b.vel[2] = 0; b.spin[0] = b.spin[1] = 0; } }
    meet(dt); const solid = [...pairs.values()].filter((c) => !c.only && !(c.a.asleep && !c.b.im) && !(c.b.asleep && !c.a.im)).sort((x, y) => dot3(sub3(y.spots[0].at, x.spots[0].at), world.gravity)), firm = 1 - Math.exp(-h * 60);
    for (let s = 0; s < parts; s++) {
      for (const b of world.bodies) if (b.im && !b.asleep) { const g = (1 - b.lift) * h, f = h * b.im; for (let k = 0; k < 3; k++) b.vel[k] += world.gravity[k] * g + b.force[k] * f; if (b.twist[0] || b.twist[1] || b.twist[2]) b.spin = add3(b.spin, turnedBy(b, b.twist), h); const d = 1 / (1 + b.drag * h), t = 1 / (1 + b.spinDrag * h); for (let k = 0; k < 3; k++) { b.vel[k] *= d; b.spin[k] *= t; } }
      for (const l of world.links) holdLink(l, h, true, true);
      for (const { a, b, spots } of solid) for (const c of spots) if (c.jn) { give(c.N, a, b, c.jn); give(c.U, a, b, c.ju); give(c.W, a, b, c.jw); }
      const run = (soft) => { for (const { a, b, spots } of solid) for (const c of spots) {
        const va = a.vel, wa = a.spin, vb = b.vel, wb = b.spin; if (c.jn || !soft) { const limit = c.friction * c.jn; let j = held(c.ju - apart(c.U, va, wa, vb, wb) * c.U.m, -limit, limit); if (j !== c.ju) give(c.U, a, b, j - c.ju); c.ju = j; j = held(c.jw - apart(c.W, va, wa, vb, wb) * c.W.m, -limit, limit); if (j !== c.jw) give(c.W, a, b, j - c.jw); c.jw = j; }
        const gap = c.gap + apart(c.N, a.gone, a.turn, b.gone, b.turn), want = gap > 0 ? gap / h : soft ? Math.max(-3, ((gap + 0.004 < 0 ? gap + 0.004 : 0) * firm) / h) : 0, j = Math.max(0, c.jn - (apart(c.N, va, wa, vb, wb) + want) * c.N.m); if (j !== c.jn) give(c.N, a, b, j - c.jn); c.jn = j; if (j > c.most) c.most = j;
      } };
      run(true); run(true); for (const l of world.links) holdLink(l, h, true);
      for (const b of world.bodies) if ((b.im || b.moving) && !b.asleep) { for (let k = 0; k < 3; k++) { const d = b.vel[k] * h; b.pos[k] += d; b.gone[k] += d; b.turn[k] += b.spin[k] * h; } const [x, y, z] = b.spin; if (x || y || z) { const [X, Y, Z, W] = b.q, k = h / 2, q = [X + k * (x * W + y * Z - z * Y), Y + k * (y * W + z * X - x * Z), Z + k * (z * W + x * Y - y * X), W - k * (x * X + y * Y + z * Z)], l = Math.hypot(...q); b.q[0] = q[0] / l; b.q[1] = q[1] / l; b.q[2] = q[2] / l; b.q[3] = q[3] / l; if (world.links.length || s === parts - 1) b.axes = axesOf(b.q); } }
      run(false); for (const l of world.links) holdLink(l, h, false);
    }
    for (const { a, b, spots } of solid) for (const c of spots) if (c.back && c.most > 0) { const v = apart(c.N, a.vel, a.spin, b.vel, b.spin); if (v < c.back) give(c.N, a, b, (c.back - v) * c.N.m); }
    for (const b of world.bodies) { b.force = [0, 0, 0]; b.twist = [0, 0, 0]; if (b.im || b.moving || b.fixed) place(b); } rest(dt);
  };

  /** What a straight line meets first: { body, at, n, far } or nothing. skip: a body, a list or a test. */
  world.ray = (from, way, far = 1000, skip) => {
    const o = three(from, [0, 0, 0]), d = unit3(three(way, [0, -1, 0])), out = typeof skip === 'function' ? skip : (b) => (Array.isArray(skip) ? skip.includes(b) : b === skip); let best;
    const take = (body, t, n) => { if (t >= 0 && t <= (best ? best.far : far)) best = { body, far: t, n, at: add3(o, d, t) }; };
    for (const b of world.bodies) {
      if (b.sensor || b.hidden || out(b)) continue; let t0 = 0, t1 = best ? best.far : far; for (let k = 0; k < 3 && t0 <= t1; k++) { if (Math.abs(d[k]) < 1e-12) { if (o[k] < b.lo[k] || o[k] > b.hi[k]) t1 = -1; } else { const p = (b.lo[k] - o[k]) / d[k], q = (b.hi[k] - o[k]) / d[k]; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); } } if (t0 > t1) continue;
      if (b.shape.kind === 'box') { const p = inward(b.axes, sub3(o, b.pos)), v = inward(b.axes, d), h = b.shape.halfs; let a = 0, z = Infinity, k = -1; for (let i = 0; i < 3; i++) { if (Math.abs(v[i]) < 1e-12) { if (Math.abs(p[i]) > h[i]) z = -1; continue; } const x = (-Math.sign(v[i]) * h[i] - p[i]) / v[i], y = (Math.sign(v[i]) * h[i] - p[i]) / v[i]; if (x > a) { a = x; k = i; } z = Math.min(z, y); } if (a <= z && k >= 0) take(b, a, b.axes[k].map((x) => -x * Math.sign(v[k]))); }
      else if (b.shape.kind === 'mesh') { const p = sub3(o, b.pos), A = add3(p, d, t0), B = add3(p, d, t1); b.shape.near([0, 1, 2].map((k) => Math.min(A[k], B[k]) - 1e-4), [0, 1, 2].map((k) => Math.max(A[k], B[k]) + 1e-4), ([x, y, z], n) => { const e = sub3(y, x), g = sub3(z, x), c = cross3(d, g), det = dot3(e, c); if (Math.abs(det) < 1e-12) return; const s = sub3(p, x), u = dot3(s, c) / det, m = cross3(s, e), w = dot3(d, m) / det; if (u >= -1e-7 && w >= -1e-7 && u + w <= 1 + 1e-7) take(b, dot3(g, m) / det, det > 0 ? n : [-n[0], -n[1], -n[2]]); }); }
      else { const [a, c] = coreOf(b); let t = t0; for (let i = 0; i < 60 && t <= t1; i++) { const p = add3(o, d, t), q = nearOnLine(p, a, c), l = size3(sub3(p, q)) - b.shape.r; if (l < 1e-4) { if (t > 0 || l > -1e-4) take(b, t, unit3(sub3(p, q))); break; } t += l; } }
    }
    return best;
  };
  /** Bodies a ball of this size would touch, for blasts, pick-ups and what is near. */
  world.inside = (at, r) => { const probe = { world, shape: { kind: 'ball', r, half: 0 }, pos: three(at, [0, 0, 0]), axes: axesOf([0, 0, 0, 1]) }; place(Object.assign(probe, { q: [0, 0, 0, 1] })); return world.bodies.filter((b) => !b.hidden && [0, 1, 2].every((k) => b.lo[k] <= probe.hi[k] && b.hi[k] >= probe.lo[k]) && touching(probe, b, 0).length); };
  world.blast = (at, r, power) => { const c = three(at, [0, 0, 0]); for (const b of world.inside(c, r)) if (b.im) { const d = sub3(b.pos, c), l = size3(d); b.push(unit3(l > 1e-6 ? d : [0, 1, 0]).map((v) => v * power * Math.max(0, 1 - l / (r * 1.5)))); } };

  /**
   * A person or creature that walks: climbs steps and slopes, slides along walls, rides moving platforms, pushes loose things. walk({ x, z } or [x, z], seconds, { jump, run, crouch })
   * each step, before world.step. Gives grounded, and fell when it dropped below o.floor. A jump just before landing or just after an edge still counts.
   */
  world.walker = (o = {}) => {
    const r = o.r || 0.35, h = o.h || 1.8, body = world.add({ ...o, shape: 'capsule', r, h, moving: true, tag: o.tag || 'player' }), me = { body, grounded: false, vel: [0, 0, 0], ground: undefined, fell: false }, steep = Math.cos(((o.slope || 50) * Math.PI) / 180), step = o.step ?? 0.35, speed = o.speed || 5, up = o.jump || 6; let since = 9, asked = 9, jumps = 0, held_ = false;
    const others = () => world.bodies.filter((b) => b !== body && !b.sensor && !b.hidden && (body.group & b.meets) && (b.group & body.meets) && [0, 1, 2].every((k) => b.lo[k] <= body.hi[k] + 0.1 && b.hi[k] >= body.lo[k] - 0.1));
    /** Out of everything it is in; gives the steepest-standing ground. */
    const free = () => { let ground; for (let i = 0; i < 5; i++) { place(body); let moved = false; for (const b of others()) for (const c of touching(body, b, 0.001)) { const n = [-c.n[0], -c.n[1], -c.n[2]]; if (n[1] > steep && (!ground || n[1] > ground.n[1])) ground = { n, body: b }; if (c.gap < -1e-4) { body.pos = add3(body.pos, n[1] > steep ? [0, 1, 0] : n, n[1] > steep ? -c.gap / n[1] : -c.gap); moved = true; if (b.im && Math.abs(n[1]) < 0.5) b.push([-n[0] * (o.strength ?? 40) * 0.02, 0, -n[2] * (o.strength ?? 40) * 0.02], c.at); const l = Math.hypot(n[0], n[2]); if (n[1] <= steep && l > 1e-6) { const u = n[0] / l, w = n[2] / l, into = me.vel[0] * u + me.vel[2] * w; if (into < 0) { me.vel[0] -= u * into; me.vel[2] -= w * into; } } if (n[1] > steep && me.vel[1] < 0) me.vel[1] = 0; if (n[1] < -0.5 && me.vel[1] > 0) me.vel[1] = 0; break; } } if (!moved) break; } return ground; };
    /** The floor a little ahead of the feet, no higher than a step. */
    const ahead = (go, far) => { const l = Math.hypot(go[0], go[2]), seen = world.ray([body.pos[0] + (go[0] / l) * far, body.pos[1] - h / 2 + step + 0.02, body.pos[2] + (go[2] / l) * far], [0, -1, 0], step + 0.06, (b) => b === body || !(body.group & b.meets) || !(b.group & body.meets)); return seen && seen.n[1] > steep ? seen : undefined; };
    me.walk = (way, dt, keys = {}) => {
      let x = (Array.isArray(way) ? way[0] : way?.x) || 0, z = world.flat ? 0 : (Array.isArray(way) ? way[1] : way?.z) || 0; const l = Math.hypot(x, z); if (l > 1) { x /= l; z /= l; } const fast = speed * (keys.run ? o.run || 1.7 : keys.crouch ? 0.5 : 1), grip = 1 - Math.exp(-dt * (me.grounded ? o.grip || 14 : o.air || 4));
      me.vel[0] += (x * fast - me.vel[0]) * grip; me.vel[2] += (z * fast - me.vel[2]) * grip; me.vel[1] += world.gravity[1] * dt * (me.vel[1] < 0 ? o.fall || 1.5 : keys.jump ? 1 : o.short || 2);
      asked = keys.jump && !held_ ? 0 : asked + dt; held_ = Boolean(keys.jump); if (me.grounded) { since = 0; jumps = 0; } else since += dt;
      if (asked < 0.12 && (since < 0.1 || jumps < (o.jumps || 1) - 1)) { if (since >= 0.1) jumps += 1; me.vel[1] = up; since = asked = 9; me.grounded = false; me.ground = undefined; me.jumped = true; } else me.jumped = false;
      const base = me.ground?.moving ? me.ground.speedAt(body.pos) : [0, 0, 0], go = [(me.vel[0] + base[0]) * dt, (me.vel[1] + base[1]) * dt, (me.vel[2] + base[2]) * dt], many = Math.max(1, Math.ceil(size3(go) / (r * 0.5))), wasGrounded = me.grounded; let ground;
      for (let i = 0; i < many; i++) {
        const start = body.pos.slice(), side = Math.hypot(go[0], go[2]) / many; body.pos = add3(body.pos, go, 1 / many); const kept = me.vel.slice(); ground = free() || ground;
        // Stopped by something low with a floor on top: onto it.
        if (wasGrounded && step && side > 1e-5 && Math.hypot(body.pos[0] - start[0], body.pos[2] - start[2]) < side * 0.97) { const floor = ahead(go, r + 0.05), rise = floor && floor.at[1] - (start[1] - h / 2); if (rise > 0.01 && rise <= step + 0.01) { const here = body.pos.slice(), slow = me.vel.slice(), up = [start[0] + go[0] / many, floor.at[1] + h / 2 + 0.002, start[2] + go[2] / many]; body.pos = up.slice(); me.vel = kept; const on = free(); if (size3(sub3(body.pos, up)) < r * 0.3) { ground = on || floor; me.vel[1] = 0; } else { body.pos = here; me.vel = slow; place(body); } } }
      }
      // Down a slope or a step the feet stay on the ground.
      // On the edge of a step the round foot has no hold yet: the floor just ahead holds it.
      if (!ground && wasGrounded && me.vel[1] <= 0 && Math.hypot(go[0], go[2]) > 1e-5) { const floor = ahead(go, r + 0.05); if (floor && Math.abs(floor.at[1] - (body.pos[1] - h / 2)) < 0.03) { ground = floor; body.pos[1] = floor.at[1] + h / 2 + 0.002; me.vel[1] = 0; } }
      if (!ground && wasGrounded && me.vel[1] <= 0) { const here = body.pos.slice(); for (let k = 0; k < 6 && !ground; k++) { body.pos[1] -= step / 6; ground = free(); } if (!ground) body.pos = here; }
      place(body); me.grounded = Boolean(ground) && me.vel[1] <= 0.01; me.ground = me.grounded ? ground.body : undefined; me.normal = ground?.n; if (me.grounded) me.vel[1] = Math.min(0, me.vel[1]); body.vel = [0, 0, 0]; me.fell = o.floor !== undefined && body.pos[1] < o.floor; return me;
    };
    me.put = (at) => { body.pos = three(at, body.pos); me.vel = [0, 0, 0]; place(body); body.was = body.pos.slice(); };
    return me;
  };

  /** A car: a body on springs with grip. drive({ gas: -1 to 1, steer: -1 to 1, brake: 0 to 1 }, seconds) before world.step; wheels tell where to draw them. Forward is -z. */
  world.car = (body, o = {}) => {
    const h = body.shape.halfs || [0.9, 0.4, 2], r = o.r || 0.35, long = o.travel || 0.35, wheels = (o.wheels || [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([x, z]) => ({ at: [x * h[0] * 0.9, -h[1] * 0.6, -z * h[2] * 0.65], front: z > 0 }))).map((w) => ({ ...w, turn: 0, roll: 0, down: long, grounded: false })), stiff = o.stiff || (body.mass * 9.81) / wheels.length / (long * 0.35), damp = o.damp || 2 * Math.sqrt((stiff * body.mass) / wheels.length) * 0.35, me = { body, wheels, speed: 0 }; body.awake = true; let steer = 0;
    me.drive = ({ gas = 0, steer: turn = 0, brake = 0 }, dt) => {
      const A = body.axes, down = A[1].map((v) => -v), ahead = A[2].map((v) => -v); me.speed = dot3(body.vel, ahead); steer += (held(turn, -1, 1) * (o.steer || 0.55) / (1 + Math.abs(me.speed) / (o.calm || 18)) - steer) * (1 - Math.exp(-dt * 8));
      for (const w of wheels) {
        const top = add3(body.pos, outward(A, w.at)), seen = world.ray(top, down, long + r, body); w.grounded = Boolean(seen); w.turn = w.front ? steer : 0; const lengthNow = seen ? Math.max(0, seen.far - r) : long, v = body.speedAt(top); w.down = lengthNow; w.roll += (me.speed / r) * dt; w.pos = add3(top, down, lengthNow); if (!seen) continue;
        const load = Math.max(0, (long - lengthNow) * stiff + dot3(v, down) * damp); body.pull(A[1].map((x) => x * load), top); const c = Math.cos(w.turn), s = Math.sin(w.turn), f = [0, 1, 2].map((k) => ahead[k] * c - A[0][k] * s), g = unit3(cross3(f, seen.n)), slip = dot3(v, g), roll = dot3(v, f), most = load * (o.grip || 1.6), share = body.mass / wheels.length;
        let along = held(gas, -1, 1) * ((o.power || body.mass * 9) / wheels.length) * Math.max(0, 1 - Math.abs(me.speed) / (o.top || 45)) - roll * share * (0.1 + (o.roll || 0)) - (brake > 0 ? held((roll * share) / dt, -1, 1) * Math.min(Math.abs((roll * share) / dt), brake * most) : 0), aside = (-slip * share * 0.7) / dt; const need = Math.hypot(along, aside); w.sliding = need > most; if (need > most) { along *= most / need; aside *= most / need; } body.pull([0, 1, 2].map((k) => f[k] * along + g[k] * aside), add3(top, down, Math.max(0, lengthNow) * 0.4));
      }
      return me;
    };
    return me;
  };
  return world;
}

export { add3, cross3, dot3, openWorld, sub3, turned, unit3 };
