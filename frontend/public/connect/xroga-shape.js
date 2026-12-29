(() => {
// Written by Xroga. It is part of this app and needs nothing from Xroga to run.
/**
 * Real 3D objects from a short plan: parts with measures, cuts, joints, copies and movements become closed solids with
 * named parts. One engine for the chat (in a worker), for apps built here (written into them as xroga-shape, a test
 * compares the two texts) and for Node. It needs no library. Lengths are millimetres, z is up.
 *
 * Every shape is a distance: how far a point is from its surface, below zero inside. Cutting and joining are then
 * arithmetic, and one mesher (dual contouring) finds the surface with its edges sharp.
 */
const TAU = Math.PI * 2, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const MATERIALS = {
  plastic: [0, 0.45], matte: [0, 0.9], rubber: [0, 0.95], wood: [0, 0.65], ceramic: [0, 0.15], stone: [0, 0.85], fabric: [0, 1], skin: [0, 0.6], paint: [0, 0.25],
  metal: [1, 0.3], steel: [1, 0.25], chrome: [1, 0.05], brushed: [1, 0.5], gold: [1, 0.2], copper: [1, 0.3], glass: [0, 0.03, 0.28], water: [0, 0.05, 0.6], light: [0, 0.5, 1, 1],
};
const METAL_COLORS = { metal: '#b8bcc4', steel: '#c3c8cf', chrome: '#e6e8ec', brushed: '#aeb3ba', gold: '#e2b04a', copper: '#c9784f' };

// ---- Outlines: closed lines in a plane ----

/** Distance to closed lines, below zero inside (even-odd, so a line inside another is a hole). */
function flat(loops) {
  const s = [], lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (const loop of loops) for (let i = 0; i < loop.length; i++) {
    const a = loop[i], b = loop[(i + 1) % loop.length];
    if (a[0] === b[0] && a[1] === b[1]) continue;
    s.push(a[0], a[1], b[0], b[1]);
    for (const k of [0, 1]) { lo[k] = Math.min(lo[k], a[k]); hi[k] = Math.max(hi[k], a[k]); }
  }
  const n = s.length / 4, N = n > 24 ? 40 : 12, w = hi[0] - lo[0], h = hi[1] - lo[1], pad = Math.max(w, h) * 0.12 + 1e-6, x0 = lo[0] - pad, y0 = lo[1] - pad, cx = (w + 2 * pad) / N, cy = (h + 2 * pad) / N, half = Math.hypot(cx, cy) / 2;
  const far = (i, x, y) => { const ax = s[i * 4], ay = s[i * 4 + 1], dx = s[i * 4 + 2] - ax, dy = s[i * 4 + 3] - ay, t = clamp(((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy), 0, 1), ex = x - ax - t * dx, ey = y - ay - t * dy; return ex * ex + ey * ey; };
  // For each small square: the pieces of line that can be nearest there, and whether its middle is inside.
  const near = [], cross = [], inside = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = x0 + (i + 0.5) * cx, y = y0 + (j + 0.5) * cy, all = new Float64Array(n);
    let best = Infinity, odd = false;
    for (let k = 0; k < n; k++) { all[k] = Math.sqrt(far(k, x, y)); best = Math.min(best, all[k]); const ay = s[k * 4 + 1], by = s[k * 4 + 3]; if (ay > y !== by > y && x < (s[k * 4 + 2] - s[k * 4]) * (y - ay) / (by - ay) + s[k * 4]) odd = !odd; }
    const list = [], hit = [];
    for (let k = 0; k < n; k++) { if (all[k] <= best + 2 * half) list.push(k); if (all[k] <= half * 1.001) hit.push(k); }
    near.push(list); cross.push(hit); inside.push(odd);
  }
  const f = (x, y) => {
    const i = Math.floor((x - x0) / cx), j = Math.floor((y - y0) / cy);
    // Far out the box around the lines is near enough: the true distance is never smaller.
    if (i < 0 || j < 0 || i >= N || j >= N) return Math.hypot(Math.max(lo[0] - x, 0, x - hi[0]), Math.max(lo[1] - y, 0, y - hi[1]));
    const at = j * N + i, mx = x0 + (i + 0.5) * cx, my = y0 + (j + 0.5) * cy, dx = x - mx, dy = y - my;
    let best = Infinity, odd = inside[at];
    for (const k of near[at]) best = Math.min(best, far(k, x, y));
    for (const k of cross[at]) {
      const ax = s[k * 4], ay = s[k * 4 + 1], bx = s[k * 4 + 2], by = s[k * 4 + 3];
      if (dx * (ay - my) - dy * (ax - mx) > 0 === dx * (by - my) - dy * (bx - mx) > 0) continue;
      const ex = bx - ax, ey = by - ay;
      if (ex * (my - ay) - ey * (mx - ax) > 0 !== ex * (y - ay) - ey * (x - ax) > 0) odd = !odd;
    }
    return odd ? -Math.sqrt(best) : Math.sqrt(best);
  };
  return { f, lo, hi };
}

/** An SVG path as closed lines. */
function pathLoops(text) {
  const words = String(text).slice(0, 60000).match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi) || [], loops = [];
  let line = [], x = 0, y = 0, sx = 0, sy = 0, px = 0, py = 0, last = '', at = 0, command = '';
  const end = () => { if (line.length > 2) loops.push(line); line = []; };
  const num = () => { const v = Number(words[at++]); if (!Number.isFinite(v)) throw new Error('the outline path is not complete'); return v; };
  const curve = (p, steps) => { for (let i = 1; i <= steps; i++) line.push(p(i / steps)); };
  while (at < words.length && loops.length < 400) {
    if (/[a-zA-Z]/.test(words[at])) command = words[at++]; else if (!command) throw new Error('the outline path does not start with M');
    const kind = command.toUpperCase(), rel = command !== kind, ox = rel ? x : 0, oy = rel ? y : 0;
    if (kind === 'Z') { end(); x = sx; y = sy; last = kind; continue; }
    if (kind === 'M') { end(); x = ox + num(); y = oy + num(); sx = x; sy = y; line.push([x, y]); command = rel ? 'l' : 'L'; } else {
      if (!line.length) line.push([x, y]);
      if (kind === 'L') { x = ox + num(); y = oy + num(); line.push([x, y]); } else if (kind === 'H') { x = ox + num(); line.push([x, y]); } else if (kind === 'V') { y = oy + num(); line.push([x, y]); } else if (kind === 'C' || kind === 'S') {
        const x0 = x, y0 = y, ax = kind === 'C' ? ox + num() : /[CS]/.test(last) ? 2 * x - px : x, ay = kind === 'C' ? oy + num() : /[CS]/.test(last) ? 2 * y - py : y;
        px = ox + num(); py = oy + num(); x = ox + num(); y = oy + num();
        const bx = px, by = py, ex = x, ey = y;
        curve((t) => { const u = 1 - t; return [u * u * u * x0 + 3 * u * u * t * ax + 3 * u * t * t * bx + t * t * t * ex, u * u * u * y0 + 3 * u * u * t * ay + 3 * u * t * t * by + t * t * t * ey]; }, 14);
      } else if (kind === 'Q' || kind === 'T') {
        const x0 = x, y0 = y;
        if (kind === 'Q') { px = ox + num(); py = oy + num(); } else { px = /[QT]/.test(last) ? 2 * x - px : x; py = /[QT]/.test(last) ? 2 * y - py : y; }
        x = ox + num(); y = oy + num();
        const bx = px, by = py, ex = x, ey = y;
        curve((t) => { const u = 1 - t; return [u * u * x0 + 2 * u * t * bx + t * t * ex, u * u * y0 + 2 * u * t * by + t * t * ey]; }, 12);
      } else if (kind === 'A') {
        let rx = Math.abs(num()), ry = Math.abs(num()); const turn = num() * TAU / 360;
        // The two marks may be written without a space between them.
        const mark = () => { const w = words[at]; if (/^[01]\d/.test(w)) { words[at] = w.slice(1); return Number(w[0]); } return num(); };
        const large = mark(), sweep = mark(), x0 = x, y0 = y; x = ox + num(); y = oy + num();
        const c = Math.cos(turn), sn = Math.sin(turn), hx = (x0 - x) / 2, hy = (y0 - y) / 2, ux = c * hx + sn * hy, uy = -sn * hx + c * hy;
        if (!rx || !ry) line.push([x, y]); else {
          const grow = Math.sqrt(Math.max(1, ux * ux / (rx * rx) + uy * uy / (ry * ry))); rx *= grow; ry *= grow;
          const q = Math.sqrt(Math.max(0, (rx * rx * ry * ry - rx * rx * uy * uy - ry * ry * ux * ux) / (rx * rx * uy * uy + ry * ry * ux * ux || 1))) * (Boolean(large) === Boolean(sweep) ? -1 : 1), mx = q * rx * uy / ry, my = -q * ry * ux / rx;
          const a0 = Math.atan2((uy - my) / ry, (ux - mx) / rx); let da = Math.atan2((-uy - my) / ry, (-ux - mx) / rx) - a0;
          if (sweep && da < 0) da += TAU; if (!sweep && da > 0) da -= TAU;
          const X = (x0 + x) / 2, Y = (y0 + y) / 2;
          curve((t) => { const a = a0 + da * t, ex = rx * Math.cos(a) + mx, ey = ry * Math.sin(a) + my; return [c * ex - sn * ey + X, sn * ex + c * ey + Y]; }, Math.max(4, Math.ceil(Math.abs(da) / 0.16)));
        }
      } else throw new Error(`the outline path has the unknown command ${command}`);
    }
    last = kind;
  }
  end();
  // Paths are drawn with y going down.
  return loops.map((loop) => loop.map(([a, b]) => [a, -b]));
}

/** The lines around the dark part of a picture, as smooth as its half tones allow. data holds 0 to 255 for each point. */
function traced({ data, w, h }, level) {
  const at = (x, y) => (x < 0 || y < 0 || x >= w || y >= h ? 0 : data[y * w + x]), next = new Map(), key = (x, y) => y * (2 * w + 5) + x;
  const mid = (a, b) => clamp((level - a) / (b - a || 1), 0.001, 0.999), points = new Map();
  for (let y = -1; y < h; y++) for (let x = -1; x < w; x++) {
    const a = at(x, y), b = at(x + 1, y), c = at(x + 1, y + 1), d = at(x, y + 1), kind = (a >= level ? 1 : 0) | (b >= level ? 2 : 0) | (c >= level ? 4 : 0) | (d >= level ? 8 : 0);
    if (!kind || kind === 15) continue;
    const X = 2 * x + 2, Y = 2 * y + 2, side = [key(X + 1, Y), key(X + 2, Y + 1), key(X + 1, Y + 2), key(X, Y + 1)];
    const place = [[x + mid(a, b), y], [x + 1, y + mid(b, c)], [x + mid(d, c), y + 1], [x, y + mid(a, d)]];
    const full = a + b + c + d >= 4 * level;
    const ways = { 1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 5: full ? [[3, 2], [1, 0]] : [[3, 0], [1, 2]], 6: [[0, 2]], 7: [[3, 2]], 8: [[2, 3]], 9: [[2, 0]], 10: full ? [[0, 3], [2, 1]] : [[0, 1], [2, 3]], 11: [[2, 1]], 12: [[1, 3]], 13: [[1, 0]], 14: [[0, 3]] }[kind];
    for (const [from, to] of ways) { next.set(side[from], side[to]); points.set(side[from], place[from]); }
  }
  const loops = [];
  while (next.size) {
    const loop = []; let k = next.keys().next().value;
    while (next.has(k)) { loop.push(points.get(k)); const to = next.get(k); next.delete(k); k = to; }
    const short = thin(loop, 0.18);
    if (short.length > 2 && Math.abs(area(short)) > 2) loops.push(short.map(([x, y]) => [x, -y]));
  }
  return loops;
}
const area = (loop) => loop.reduce((sum, p, i) => { const q = loop[(i + 1) % loop.length]; return sum + (p[0] * q[1] - q[0] * p[1]) / 2; }, 0);
/** The same line with fewer points, moved by no more than `off`. */
function thin(loop, off) {
  if (loop.length < 5) return loop;
  const keep = new Uint8Array(loop.length), half = loop.length >> 1, stack = [[0, half], [half, loop.length]];
  keep[0] = keep[half] = 1;
  while (stack.length) {
    const [a, b] = stack.pop(), p = loop[a], q = loop[b % loop.length], dx = q[0] - p[0], dy = q[1] - p[1], long = Math.hypot(dx, dy) || 1; let most = off, at = -1;
    for (let i = a + 1; i < b; i++) { const d = Math.abs((loop[i][0] - p[0]) * dy - (loop[i][1] - p[1]) * dx) / long; if (d > most) { most = d; at = i; } }
    if (at >= 0) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return loop.filter((_, i) => keep[i]);
}
/** A soft curve through points of any dimension. */
function softened(points, closed) {
  if (points.length < 3) return points;
  const out = [], n = points.length, get = (i) => (closed ? points[(i + n) % n] : points[clamp(i, 0, n - 1)]), steps = Math.max(2, Math.min(12, Math.floor(260 / n)));
  for (let i = 0; i < (closed ? n : n - 1); i++) for (let s = 0; s < steps; s++) {
    const t = s / steps, a = get(i - 1), b = get(i), c = get(i + 1), d = get(i + 2);
    out.push(b.map((_, k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t)));
  }
  if (!closed) out.push(points[n - 1]);
  return out;
}
function fitted(loops, size) {
  let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
  for (const loop of loops) for (const p of loop) for (const k of [0, 1]) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
  const w = hi[0] - lo[0] || 1, h = hi[1] - lo[1] || 1, s = size ? (size.length > 1 && size[0] && size[1] ? [size[0] / w, size[1] / h] : [(size[0] || 0) / w || size[1] / h, (size[0] || 0) / w || size[1] / h]) : [1, 1];
  return loops.map((loop) => loop.map((p) => [(p[0] - (lo[0] + hi[0]) / 2) * s[0], (p[1] - (lo[1] + hi[1]) / 2) * s[1]]));
}
function gear(teeth, module) {
  const r = module * teeth / 2, base = r * Math.cos(TAU / 18), outer = r + module, foot = Math.max(module * 0.5, r - 1.25 * module), inv = (rho) => { const a = Math.acos(Math.min(1, base / rho)); return Math.tan(a) - a; }, half = (rho) => Math.PI / (2 * teeth) * 0.97 + inv(r) - inv(Math.max(base, rho)), side = [];
  for (let i = 0; i <= 6; i++) { const rho = Math.max(base, foot) + (outer - Math.max(base, foot)) * i / 6; side.push([rho, Math.max(0.004, half(rho))]); }
  const loop = [];
  for (let t = 0; t < teeth; t++) { const a = TAU * t / teeth, put = (rho, by) => loop.push([rho * Math.cos(a + by), rho * Math.sin(a + by)]); put(foot, -side[0][1]); for (const [rho, by] of side) put(rho, -by); for (const [rho, by] of side.slice().reverse()) put(rho, by); put(foot, side[0][1]); }
  return loop;
}

// ---- Shapes ----

const numbers = (v, n, or) => { const list = Array.isArray(v) ? v.map(Number) : typeof v === 'number' ? Array(n).fill(v) : or; return list && list.length >= n && list.slice(0, n).every((x) => Number.isFinite(x) && Math.abs(x) < 1e6) ? list.slice(0, n) : or; };
const positive = (v, or) => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v < 1e6 ? v : or);
const pairs = (v, n) => (Array.isArray(v) ? v.slice(0, 600).filter((p) => Array.isArray(p) && p.length >= n && p.slice(0, n).every((x) => typeof x === 'number' && Number.isFinite(x))).map((p) => p.slice()) : []);

/** Soft hills, the same for the same seed. */
function hills(x, y, z, seed) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), u = x - X, v = y - Y, w = z - Z, s = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const g = (i, j, k) => { let h = Math.imul(X + i, 374761393) ^ Math.imul(Y + j, 668265263) ^ Math.imul(Z + k, 2147483647) ^ Math.imul(seed, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); h ^= h >>> 16; const a = (h & 1 ? 1 : -1) * (u - i), b = (h & 2 ? 1 : -1) * (v - j), c = (h & 4 ? 1 : -1) * (w - k); return a + b + c; };
  const a = s(u), b = s(v), c = s(w), m = (p, q, t) => p + (q - p) * t;
  return m(m(m(g(0, 0, 0), g(1, 0, 0), a), m(g(0, 1, 0), g(1, 1, 0), a), b), m(m(g(0, 0, 1), g(1, 0, 1), a), m(g(0, 1, 1), g(1, 1, 1), a), b), c) * 0.7;
}
const layers = (x, y, z, seed) => hills(x, y, z, seed) + hills(x * 2.03, y * 2.03, z * 2.03, seed + 1) * 0.5 + hills(x * 4.1, y * 4.1, z * 4.1, seed + 2) * 0.25;

/** A drawn outline given height. */
function raised(outline, h, round) {
  const r = Math.min(round || 0, h / 2 * 0.98), { f, lo, hi } = outline;
  return { f: (x, y, z) => { const a = f(x, y) + r, b = Math.abs(z) - h / 2 + r; return Math.min(Math.max(a, b), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0)) - r; }, lo: [lo[0], lo[1], -h / 2], hi: [hi[0], hi[1], h / 2] };
}

/** Distance to a closed set of triangles, for a person's own file that is cut or joined. Everything lies in flat lists: it is asked millions of times. */
function meshField({ positions: p, index }) {
  const n = index.length / 3, order = Uint32Array.from({ length: n }, (_, i) => i), mid = new Float64Array(n * 3), most = Math.max(4, n), box = new Float64Array(most * 6), left = new Int32Array(most), right = new Int32Array(most), from = new Int32Array(most), to = new Int32Array(most); let nodes = 0;
  for (let i = 0; i < n * 3; i++) mid[i] = (p[index[i - i % 3] * 3 + i % 3] + p[index[i - i % 3 + 1] * 3 + i % 3] + p[index[i - i % 3 + 2] * 3 + i % 3]) / 3;
  const split = (a, b) => {
    const id = nodes++, at = id * 6; from[id] = a; to[id] = b;
    for (let k = 0; k < 3; k++) { let lo = Infinity, hi = -Infinity; for (let i = a; i < b; i++) for (let c = 0; c < 3; c++) { const v = p[index[order[i] * 3 + c] * 3 + k]; if (v < lo) lo = v; if (v > hi) hi = v; } box[at + k] = lo; box[at + 3 + k] = hi; }
    if (b - a > 4) { let k = 0; for (const o of [1, 2]) if (box[at + 3 + o] - box[at + o] > box[at + 3 + k] - box[at + k]) k = o; order.subarray(a, b).sort((x, y) => mid[x * 3 + k] - mid[y * 3 + k]); const half = (a + b) >> 1; left[id] = split(a, half); right[id] = split(half, b); }
    return id;
  };
  split(0, n);
  // The triangles in the order of the tree, each as a corner and two sides with their products.
  const T = new Float64Array(n * 12);
  for (let i = 0; i < n; i++) {
    const a = index[order[i] * 3] * 3, b = index[order[i] * 3 + 1] * 3, c = index[order[i] * 3 + 2] * 3, o = i * 12;
    for (let k = 0; k < 3; k++) { T[o + k] = p[a + k]; T[o + 3 + k] = p[b + k] - p[a + k]; T[o + 6 + k] = p[c + k] - p[a + k]; }
    T[o + 9] = T[o + 3] ** 2 + T[o + 4] ** 2 + T[o + 5] ** 2; T[o + 10] = T[o + 3] * T[o + 6] + T[o + 4] * T[o + 7] + T[o + 5] * T[o + 8]; T[o + 11] = T[o + 6] ** 2 + T[o + 7] ** 2 + T[o + 8] ** 2;
  }
  const far = (i, x, y, z) => {
    const o = i * 12, wx = x - T[o], wy = y - T[o + 1], wz = z - T[o + 2], ux = T[o + 3], uy = T[o + 4], uz = T[o + 5], vx = T[o + 6], vy = T[o + 7], vz = T[o + 8], uu = T[o + 9], uv = T[o + 10], vv = T[o + 11], wu = wx * ux + wy * uy + wz * uz, wv = wx * vx + wy * vy + wz * vz, ww = wx * wx + wy * wy + wz * wz, D = uu * vv - uv * uv;
    if (D > 0) { const s = (vv * wu - uv * wv) / D, r = (uu * wv - uv * wu) / D; if (s >= 0 && r >= 0 && s + r <= 1) { const ex = wx - s * ux - r * vx, ey = wy - s * uy - r * vy, ez = wz - s * uz - r * vz; return ex * ex + ey * ey + ez * ez; } }
    // Outside its three sides the nearest place lies on one of them.
    let t = uu > 0 ? wu / uu : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; let best = ww - 2 * t * wu + t * t * uu;
    t = vv > 0 ? wv / vv : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; best = Math.min(best, ww - 2 * t * wv + t * t * vv);
    const qq = uu - 2 * uv + vv, qw = wv - wu + uu - uv; t = qq > 0 ? qw / qq : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; best = Math.min(best, ww - 2 * wu + uu - 2 * t * qw + t * t * qq);
    return best > 0 ? best : 0;
  };
  const gapTo = (id, x, y, z) => { const o = id * 6; let d = 0, v = box[o] - x; if (v > 0) d = v * v; else { v = x - box[o + 3]; if (v > 0) d = v * v; } v = box[o + 1] - y; if (v > 0) d += v * v; else { v = y - box[o + 4]; if (v > 0) d += v * v; } v = box[o + 2] - z; if (v > 0) d += v * v; else { v = z - box[o + 5]; if (v > 0) d += v * v; } return d; };
  const stack = new Int32Array(256), gap = new Float64Array(256);
  /** Inside when a line upwards, slightly aslant so it never runs along an edge, leaves the surface an odd number of times. */
  const within = (x, y, z) => {
    const dx = 0.00137, dy = 0.00211; let odd = false, top = 0; stack[0] = 0;
    while (top >= 0) {
      const id = stack[top--], o = id * 6, up = box[o + 5] - z; if (up < 0 || x > box[o + 3] || y > box[o + 4] || x + dx * up < box[o] || y + dy * up < box[o + 1]) continue;
      if (left[id]) { stack[++top] = left[id]; stack[++top] = right[id]; continue; }
      for (let i = from[id]; i < to[id]; i++) {
        const q = i * 12, az = T[q + 2] - z, bz = az + T[q + 5], cz = az + T[q + 8], ax = T[q] - x, ay = T[q + 1] - y, bx = ax + T[q + 3] - dx * bz, by = ay + T[q + 4] - dy * bz, cx = ax + T[q + 6] - dx * cz, cy = ay + T[q + 7] - dy * cz, Ax = ax - dx * az, Ay = ay - dy * az, A = bx * cy - by * cx, B = cx * Ay - cy * Ax, C = Ax * by - Ay * bx;
        if (A > 0 !== B > 0 || B > 0 !== C > 0 || A + B + C === 0) continue;
        if ((A * az + B * bz + C * cz) / (A + B + C) > 0) odd = !odd;
      }
    }
    return odd;
  };
  // Neighbouring points are asked one after another, so the triangle nearest to the last one is a close first guess; and
  // a point nearer to the last one than any surface is lies on the same side of it.
  // Far from the surface only that it is far matters: deep inside a round body every wall is equally near and all would be asked.
  const enough = Math.max(box[3] - box[0], box[4] - box[1], box[5] - box[2]) / 10, enough2 = enough * enough;
  let last = 0, lx = 0, ly = 0, lz = 0, ld = 0;
  const f = (x, y, z) => {
    let best = Math.min(enough2, far(last, x, y, z)), near = last, top = 0; stack[0] = 0; gap[0] = gapTo(0, x, y, z);
    while (top >= 0) {
      const id = stack[top]; if (gap[top--] >= best) continue;
      if (!left[id]) { for (let i = from[id], e = to[id]; i < e; i++) { const v = far(i, x, y, z); if (v < best) { best = v; near = i; } } continue; }
      const l = left[id], r = right[id], A = gapTo(l, x, y, z), B = gapTo(r, x, y, z);
      if (A < B) { if (B < best) { stack[++top] = r; gap[top] = B; } if (A < best) { stack[++top] = l; gap[top] = A; } } else { if (A < best) { stack[++top] = l; gap[top] = A; } if (B < best) { stack[++top] = r; gap[top] = B; } }
    }
    const d = Math.sqrt(best), moved = Math.hypot(x - lx, y - ly, z - lz), inside = moved < Math.abs(ld) ? ld < 0 : within(x, y, z);
    last = near; lx = x; ly = y; lz = z; ld = inside ? -d : d;
    return ld;
  };
  return { f, lo: [box[0], box[1], box[2]], hi: [box[3], box[4], box[5]] };
}

/** One shape around its own middle: its distance, its box, and its thinnest measure. */
function shapeOf(part, help, note) {
  const kind = String(part.shape || 'box').toLowerCase(), r = positive(part.r, positive(part.d, 20) / 2), h = positive(part.h, 10), round = positive(part.round, 0);
  if (kind === 'box') {
    const s = numbers(part.size, 3, [10, 10, 10]).map((v) => Math.abs(v) / 2 || 0.05), e = Math.min(round, Math.min(...s) * 0.999), [a, b, c] = s.map((v) => v - e);
    return { f: (x, y, z) => { const X = Math.abs(x) - a, Y = Math.abs(y) - b, Z = Math.abs(z) - c; return Math.hypot(Math.max(X, 0), Math.max(Y, 0), Math.max(Z, 0)) + Math.min(Math.max(X, Y, Z), 0) - e; }, lo: s.map((v) => -v), hi: s, fine: Math.min(...s) * 2, grain: e ? e / 3 : Infinity };
  }
  if (kind === 'sphere') {
    const s = part.size ? numbers(part.size, 3, [r * 2, r * 2, r * 2]).map((v) => Math.abs(v) / 2 || 0.05) : [r, r, r], [a, b, c] = s, least = Math.min(...s);
    return { f: (x, y, z) => (Math.hypot(x / a, y / b, z / c) - 1) * least, lo: s.map((v) => -v), hi: s, fine: least * 2, grain: least / 14 };
  }
  if (kind === 'cylinder' || kind === 'cone') {
    const top = typeof part.r2 === 'number' && part.r2 >= 0 ? part.r2 : kind === 'cone' ? 0 : r, e = Math.min(round, h / 2 * 0.99, Math.max(r, top) * 0.99), R = Math.max(r, top);
    if (top === r) return { f: (x, y, z) => { const a = Math.hypot(x, y) - r + e, b = Math.abs(z) - h / 2 + e; return Math.min(Math.max(a, b), 0) + Math.hypot(Math.max(a, 0), Math.max(b, 0)) - e; }, lo: [-r, -r, -h / 2], hi: [r, r, h / 2], fine: Math.min(2 * r, h), grain: Math.min(r / 12, e ? e / 3 : Infinity) };
    const line = flat([[[r, -h / 2], [top, h / 2], [-top, h / 2], [-r, -h / 2]]]);
    return { f: (x, y, z) => line.f(Math.hypot(x, y), z), lo: [-R, -R, -h / 2], hi: [R, R, h / 2], fine: Math.min(2 * R, h), grain: R / 14 };
  }
  if (kind === 'torus') {
    const t = positive(part.thick, r / 2) / 2, R = Math.max(r - t, t * 0.01);
    return { f: (x, y, z) => Math.hypot(Math.hypot(x, y) - R, z) - t, lo: [-R - t, -R - t, -t], hi: [R + t, R + t, t], fine: t * 2, grain: Math.min(t / 5, R / 16) };
  }
  if (kind === 'tube' || kind === 'capsule') {
    let points = pairs(part.points, 3); if (points.length < 2) { if (part.points) note('its points are not at least two [x, y, z]'); points = [[0, 0, -h / 2], [0, 0, h / 2]]; }
    const radii = Array.isArray(part.r) ? pairs(part.r.map((v) => [v]), 1).map((v) => Math.max(0.01, v[0])) : [r];
    points = points.map((q, i) => [q[0], q[1], q[2], radii[Math.min(i, radii.length - 1)]]);
    if (part.smooth !== false && points.length > 2) points = softened(points, Boolean(part.closed)).map((q) => [q[0], q[1], q[2], Math.max(0.01, q[3])]);
    if (part.closed) points.push(points[0]);
    const lo = [0, 1, 2].map((k) => Math.min(...points.map((q) => q[k] - q[3]))), hi = [0, 1, 2].map((k) => Math.max(...points.map((q) => q[k] + q[3]))), runs = [];
    for (let i = 0; i < points.length - 1; i += 8) { const some = points.slice(i, i + 9); runs.push({ some, lo: [0, 1, 2].map((k) => Math.min(...some.map((q) => q[k] - q[3]))), hi: [0, 1, 2].map((k) => Math.max(...some.map((q) => q[k] + q[3]))) }); }
    let steep = 1; for (let i = 1; i < points.length; i++) { const a = points[i - 1], b = points[i], long = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1; steep = Math.max(steep, Math.hypot(1, Math.min(3, Math.abs(b[3] - a[3]) / long))); }
    return { f: (x, y, z) => {
      let best = Infinity;
      for (const run of runs) {
        const near = Math.hypot(Math.max(run.lo[0] - x, 0, x - run.hi[0]), Math.max(run.lo[1] - y, 0, y - run.hi[1]), Math.max(run.lo[2] - z, 0, z - run.hi[2]));
        if (near >= best) continue;
        for (let i = 1; i < run.some.length; i++) { const a = run.some[i - 1], b = run.some[i], dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / (dx * dx + dy * dy + dz * dz || 1), 0, 1); best = Math.min(best, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy, z - a[2] - t * dz) - a[3] - t * (b[3] - a[3])); }
      }
      return best / steep;
    }, lo, hi, fine: 2 * Math.min(...points.map((q) => q[3])), grain: Math.min(...points.map((q) => q[3])) / 4 };
  }
  if (kind === 'lathe') {
    let line = pairs(part.points, 2).map(([a, b]) => [Math.max(0, a), b]);
    if (line.length < 2) { note('a lathe needs points [[radius, height], …]'); line = [[r, 0], [r, h]]; }
    if (part.smooth) line = softened(line, false).map(([a, b]) => [Math.max(0, a), b]);
    const both = flat([[...line, ...line.slice().reverse().map(([a, b]) => [-a, b])]]), R = Math.max(...line.map((q) => q[0])), z0 = Math.min(...line.map((q) => q[1])), z1 = Math.max(...line.map((q) => q[1]));
    return { f: (x, y, z) => both.f(Math.hypot(x, y), z), lo: [-R, -R, z0], hi: [R, R, z1], fine: Math.min(2 * R, z1 - z0), grain: Math.min(R / 16, part.smooth ? (z1 - z0) / 50 : Infinity) };
  }
  if (kind === 'screw') {
    const d = positive(part.d, r * 2), pitch = positive(part.pitch, d / 6), top = d / 2, foot = Math.max(top - 0.613 * pitch, top * 0.2), hand = part.left ? 1 : -1;
    return { f: (x, y, z) => { const turn = z / pitch + hand * Math.atan2(y, x) / TAU, t = Math.abs(turn - Math.floor(turn) - 0.5) * 2, R = foot + (top - foot) * clamp((t - 0.25) / 0.625, 0, 1); return Math.max((Math.hypot(x, y) - R) * 0.6, Math.abs(z) - h / 2); }, lo: [-top, -top, -h / 2], hi: [top, top, h / 2], fine: pitch * 0.55, grain: pitch / 6 };
  }
  if (kind === 'terrain' || kind === 'relief') {
    const [w, d, H] = numbers(part.size, 3, [100, 100, 20]).map(Math.abs), base = positive(part.base, H * 0.08), seed = Math.trunc(Number(part.seed) || 1);
    let rows = pairs((part.heights || []).map((row) => [row]).filter((row) => Array.isArray(row[0])).map((row) => row[0]), 2), nx = 97, ny = Math.max(2, Math.round(97 * d / w)), grid;
    const picture = kind === 'relief' && part.picture !== undefined ? help.picture?.(String(part.picture)) : undefined;
    if (kind === 'relief' && part.picture !== undefined && !picture) note('its picture is not here: attach it again');
    if (picture) { nx = Math.min(240, picture.w); ny = Math.max(2, Math.round(nx * picture.h / picture.w)); grid = Float64Array.from({ length: nx * ny }, (_, i) => { const x = Math.floor((i % nx + 0.5) / nx * picture.w), y = Math.floor((ny - 1 - Math.floor(i / nx) + 0.5) / ny * picture.h), v = picture.light[y * picture.w + x] / 255; return part.invert ? 1 - v : v; }); } else if (rows.length > 1) { ny = rows.length; nx = Math.min(...rows.map((row) => row.length)); const all = rows.flatMap((row) => row.slice(0, nx)), least = Math.min(...all), most = Math.max(...all); grid = Float64Array.from({ length: nx * ny }, (_, i) => (rows[ny - 1 - Math.floor(i / nx)][i % nx] - least) / (most - least || 1)); } else {
      const rough = positive(part.detail, 3), raw = Float64Array.from({ length: nx * ny }, (_, i) => { const u = i % nx / (nx - 1), v = Math.floor(i / nx) / (ny - 1), edge = part.island ? clamp(1.15 - 2.1 * Math.hypot(u - 0.5, v - 0.5), 0, 1) : 1; return (0.5 + 0.62 * layers(u * rough + 7, v * rough * d / w + 3, 0.5, seed)) * edge; }), least = Math.min(...raw), most = Math.max(...raw);
      grid = raw.map((v) => (v - least) / (most - least || 1));
    }
    let slope = 0; const up = H - base; for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const v = grid[j * nx + i]; if (i) slope = Math.max(slope, Math.abs(v - grid[j * nx + i - 1]) * up / (w / (nx - 1))); if (j) slope = Math.max(slope, Math.abs(v - grid[(j - 1) * nx + i]) * up / (d / (ny - 1))); }
    const easy = 1 / Math.hypot(1, Math.min(slope, 12) * 1.2);
    return { f: (x, y, z) => { const u = clamp((x / w + 0.5) * (nx - 1), 0, nx - 1.001), v = clamp((y / d + 0.5) * (ny - 1), 0, ny - 1.001), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, at = j * nx + i, height = (grid[at] * (1 - a) + grid[at + 1] * a) * (1 - b) + (grid[at + nx] * (1 - a) + grid[at + nx + 1] * a) * b; return Math.max((z + H / 2 - base - height * up) * easy, Math.abs(x) - w / 2, Math.abs(y) - d / 2, -H / 2 - z); }, lo: [-w / 2, -d / 2, -H / 2], hi: [w / 2, d / 2, H / 2], fine: Math.max(base, Math.min(w, d) / 90), grain: Math.max(w, d) / (picture ? 160 : 100) };
  }
  if (kind === 'file') {
    const mesh = help.mesh?.(String(part.file || '')); if (!mesh) { note(`the file ${part.file || ''} is not here: attach it again`); return undefined; }
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < mesh.positions.length; i++) { lo[i % 3] = Math.min(lo[i % 3], mesh.positions[i]); hi[i % 3] = Math.max(hi[i % 3], mesh.positions[i]); }
    const long = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) || 1, want = Array.isArray(part.size) ? numbers(part.size, 3, null) : undefined, one = positive(part.size, 0), s = want ? want.map((v, k) => v / (hi[k] - lo[k] || 1)) : [1, 1, 1].map(() => (one ? one / long : 1)), m = lo.map((v, k) => (v + hi[k]) / 2);
    const positions = Float64Array.from(mesh.positions, (v, i) => (v - m[i % 3]) * s[i % 3]), size = lo.map((v, k) => (hi[k] - v) * s[k] / 2), index = mesh.index || Uint32Array.from({ length: positions.length / 3 }, (_, i) => i);
    let field; const own = { positions, index };
    return { f: (x, y, z) => (field = field || meshField(own)).f(x, y, z), lo: size.map((v) => -v), hi: size, fine: Math.max(...size) / 28, grain: Math.max(...size) / 50, mesh: own };
  }
  // Everything else is an outline with a height.
  let loops; const size = part.size !== undefined ? numbers(part.size, 2, typeof part.size === 'number' ? [part.size, part.size] : undefined) : undefined;
  if (kind === 'text') {
    const high = positive(typeof part.size === 'number' ? part.size : part.size?.[1], 10), drawn = help.letters?.(String(part.text ?? '').slice(0, 200), { font: typeof part.font === 'string' ? part.font.slice(0, 60) : '', bold: part.bold !== false, italic: Boolean(part.italic) });
    if (!drawn) { note(part.text ? 'words can only be drawn in a browser' : 'it has no words'); return undefined; }
    loops = traced(drawn, 128).map((loop) => loop.map(([a, b]) => [a * high / drawn.line, b * high / drawn.line])); if (!loops.length) { note('its words draw nothing'); return undefined; } loops = fitted(loops);
  } else if (kind === 'star') { const k = clamp(Math.round(positive(part.sides, 5)), 3, 200), inner = positive(part.r2, r * 0.45); loops = [Array.from({ length: k * 2 }, (_, i) => { const a = TAU / 4 + TAU * i / (2 * k), R = i % 2 ? inner : r; return [R * Math.cos(a), R * Math.sin(a)]; })]; } else if (kind === 'polygon') { const k = clamp(Math.round(positive(part.sides, 6)), 3, 200); loops = [Array.from({ length: k }, (_, i) => { const a = TAU * (i + (k % 2 ? 0 : 0.5)) / k + (k % 2 ? TAU / 4 : 0); return [r * Math.cos(a), r * Math.sin(a)]; })]; } else if (kind === 'gear') loops = [gear(clamp(Math.round(positive(part.teeth, 20)), 6, 200), positive(part.module, r * 2 / clamp(positive(part.teeth, 20), 6, 200)))]; else if (kind === 'heart') loops = fitted(pathLoops('M12 21.3l-1.5-1.3C5.4 15.4 2 12.3 2 8.5 2 5.4 4.4 3 7.5 3c1.7 0 3.4.8 4.5 2.1C13.1 3.8 14.8 3 16.5 3 19.6 3 22 5.4 22 8.5c0 3.8-3.4 6.9-8.5 11.5z'), size || [r * 2]); else if (kind === 'outline') {
    if (part.picture !== undefined) { const picture = help.picture?.(String(part.picture)); if (!picture) { note('its picture is not here: attach it again'); return undefined; } loops = fitted(traced({ data: picture.dark, w: picture.w, h: picture.h }, 128), size || [40]); } else if (part.path) { loops = pathLoops(part.path); loops = fitted(loops, size); } else { let line = pairs(part.points, 2); if (part.smooth) line = softened(line, true); loops = [line.map((q) => [q[0], q[1]])]; for (const hole of Array.isArray(part.holes) ? part.holes.slice(0, 60) : []) { const inner = pairs(hole, 2); if (inner.length > 2) loops.push(part.smooth ? softened(inner, true) : inner); } if (size) loops = fitted(loops, size); }
    if (!loops.length || loops[0].length < 3) { note('its outline is not a closed line of at least three points'); return undefined; }
  } else { note(`there is no shape called ${kind}`); return undefined; }
  const hole = positive(part.hole, 0); if (hole) loops.push(Array.from({ length: 64 }, (_, i) => [hole * Math.cos(TAU * i / 64), hole * Math.sin(TAU * i / 64)]));
  const outline = flat(loops), made = raised(outline, h, round), wide = Math.min(outline.hi[0] - outline.lo[0], outline.hi[1] - outline.lo[1]);
  return { ...made, fine: Math.min(h, kind === 'text' ? (outline.hi[1] - outline.lo[1]) * 0.09 : kind === 'gear' ? wide / 40 : wide * 0.25), grain: kind === 'text' ? (outline.hi[1] - outline.lo[1]) / 24 : kind === 'polygon' || kind === 'star' ? (round ? round / 3 : hole ? hole / 8 : Math.max(wide, h) / 30) : kind === 'gear' ? wide / 100 : wide / 60 };
}

/** What is done to a shape itself: hollow, narrower, twisted, bent, stretched, uneven. */
function changed(part, shape, note) {
  let { f, lo, hi, fine, grain } = shape; let same = true;
  const scale = part.scale !== undefined ? numbers(part.scale, 3, undefined)?.map((v) => Math.abs(v) || 1) : undefined;
  if (scale) { const g = f, [a, b, c] = scale, least = Math.min(a, b, c); f = (x, y, z) => g(x / a, y / b, z / c) * least; lo = lo.map((v, k) => v * scale[k]); hi = hi.map((v, k) => v * scale[k]); fine *= least; grain *= least; same = false; }
  const wall = positive(part.hollow, 0), taper = typeof part.taper === 'number' && part.taper >= 0 && part.taper <= 20 ? part.taper : 1, twist = typeof part.twist === 'number' && Math.abs(part.twist) <= 3600 ? part.twist * TAU / 360 : 0;
  const z0 = lo[2], H = hi[2] - lo[2] || 1, R = Math.hypot(Math.max(-lo[0], hi[0]), Math.max(-lo[1], hi[1]));
  const shell = () => {
    if (!wall) return; const g = f, open = String(part.open || ''), top = open === 'top' || open === 'both', bottom = open === 'bottom' || open === 'both', a = z0 + 2.2 * wall, b = z0 + H - 2.2 * wall;
    f = (x, y, z) => Math.max(g(x, y, z), -(g(x, y, top && z > b ? b : bottom && z < a ? a : z) + wall)); fine = Math.min(fine, wall); same = false;
  };
  if (taper !== 1 || twist) {
    shell(); const g = f, wide = Math.max(1, taper), ease = 1 / Math.hypot(1, Math.abs(twist) * R / H, Math.abs(1 - taper) * R / H);
    f = (x, y, z) => { const t = clamp((z - z0) / H, 0, 1), s = Math.max(0.002, 1 + (taper - 1) * t), a = twist * t, c = Math.cos(a), n = Math.sin(a); return g((x * c + y * n) / s, (y * c - x * n) / s, z) * Math.min(1, s) * ease; };
    const out = twist ? [R * wide, R * wide] : [Math.max(-lo[0], hi[0]) * wide, Math.max(-lo[1], hi[1]) * wide]; lo = [-out[0], -out[1], lo[2]]; hi = [out[0], out[1], hi[2]]; if (twist) fine = Math.min(fine, R / 6); grain = Math.min(grain, twist ? R / 20 : Infinity); same = false;
  } else shell();
  // Widths and shifts along the height, as a lattice gives: [[at 0..1, width, depth, x, y], ...].
  const lattice = Array.isArray(part.lattice) ? part.lattice.filter((row) => Array.isArray(row) && Number.isFinite(row[0])).slice(0, 24).map(([at, w = 1, d = w, x = 0, y = 0]) => [clamp(at, 0, 1), clamp(Number(w) || 1, 0.02, 20), clamp(Number(d) || 1, 0.02, 20), Number(x) || 0, Number(y) || 0]).sort((a, b) => a[0] - b[0]) : [];
  if (lattice.length) {
    const g = f, low = lo[2], tall = hi[2] - lo[2] || 1;
    const row = (t) => { let i = 0; while (i < lattice.length - 1 && lattice[i + 1][0] <= t) i++; const a = lattice[i], b = lattice[Math.min(i + 1, lattice.length - 1)], k = t <= a[0] || b === a ? 0 : (t - a[0]) / (b[0] - a[0] || 1), s = k * k * (3 - 2 * k); return [1, 2, 3, 4].map((j) => a[j] + (b[j] - a[j]) * s); };
    const steep = lattice.slice(1).reduce((most, b, i) => { const a = lattice[i], run = Math.max(0.02, b[0] - a[0]) * tall; return Math.max(most, 1.5 * (Math.max(Math.abs(b[1] - a[1]), Math.abs(b[2] - a[2])) * R + Math.hypot(b[3] - a[3], b[4] - a[4])) / run); }, 0), ease = 1 / Math.hypot(1, steep);
    f = (x, y, z) => { const [w, d, ox, oy] = row(clamp((z - low) / tall, 0, 1)); return g((x - ox) / w, (y - oy) / d, z) * Math.min(1, w, d) * ease; };
    const wx = Math.max(...lattice.map((a) => a[1])), wy = Math.max(...lattice.map((a) => a[2])), ox = lattice.map((a) => a[3]), oy = lattice.map((a) => a[4]);
    lo = [lo[0] * wx + Math.min(0, ...ox), lo[1] * wy + Math.min(0, ...oy), lo[2]]; hi = [hi[0] * wx + Math.max(0, ...ox), hi[1] * wy + Math.max(0, ...oy), hi[2]]; same = false;
  }
  const wave = part.wave && typeof part.wave === 'object' ? { height: positive(part.wave.height, 0), length: positive(part.wave.length, R) } : undefined;
  if (wave && wave.height && wave.length) {
    const g = f, k = TAU / wave.length, along = part.wave.axis === 'y' ? 1 : 0, up = wave.height, ease = 1 / Math.hypot(1, up * k);
    f = (x, y, z) => g(x, y, z - up * Math.sin(k * (along ? y : x))) * ease;
    lo = [lo[0], lo[1], lo[2] - up]; hi = [hi[0], hi[1], hi[2] + up]; fine = Math.min(fine, wave.length / 8); grain = Math.min(grain, wave.length / 12); same = false;
  }
  // Toward a ball: 0 leaves it, 1 makes it the ball of its mean half size.
  const cast = typeof part.cast === 'number' ? clamp(part.cast, 0, 1) : 0;
  if (cast) {
    const g = f, mid = lo.map((v, i) => (v + hi[i]) / 2), round = hi.reduce((n, v, i) => n + (v - lo[i]) / 6, 0);
    f = (x, y, z) => g(x, y, z) * (1 - cast) + (Math.hypot(x - mid[0], y - mid[1], z - mid[2]) - round) * cast;
    lo = lo.map((v, i) => Math.min(v, mid[i] - round)); hi = hi.map((v, i) => Math.max(v, mid[i] + round)); same = false;
  }
  const bend = typeof part.bend === 'number' && Number.isFinite(part.bend) ? clamp(Math.abs(part.bend), 0, 340) * TAU / 360 : 0;
  if (bend > 0.01) {
    // The middle line keeps its length. The inside of the arc may not close up on itself, so a thick piece bends less than asked.
    const way = part.bend < 0 ? -1 : 1, low = lo[2], tall = hi[2] - lo[2] || 1, inner = Math.max(way > 0 ? hi[0] : -lo[0], 0.001), outer = way > 0 ? -lo[0] : hi[0], angle = Math.min(bend, tall / (inner * 1.08)), arc = tall / angle, ease = (arc - inner) / arc, g = f;
    f = (x, y, z) => { const u = x * way, up = z - low, far = Math.hypot(up, arc - u); let a = Math.atan2(up, arc - u); if (a < angle / 2 - Math.PI) a += TAU; a = clamp(a, 0, angle); const s = Math.sin(a), c = Math.cos(a), dx = u - arc + arc * c, dz = up - arc * s; return g((dx * c - dz * s) * way, y, low + a * arc + dx * s + dz * c) * Math.min(ease, Math.max(0.02, far / arc)); };
    const box = [[Infinity, -Infinity], [Infinity, -Infinity]]; for (let i = 0; i <= 360; i++) for (const from of [inner, -outer]) { const a = angle * i / 360, at = [(arc - (arc - from) * Math.cos(a)) * way, low + (arc - from) * Math.sin(a)]; at.forEach((v, k) => { box[k][0] = Math.min(box[k][0], v); box[k][1] = Math.max(box[k][1], v); }); }
    const spare = (arc + outer) * 1e-4; lo = [box[0][0] - spare, lo[1], box[1][0] - spare]; hi = [box[0][1] + spare, hi[1], box[1][1] + spare]; fine *= ease; grain = Math.min(grain, arc / 6); same = false;
    if (angle < bend - 0.01 && note) note(`It is too thick to bend by ${Math.round(bend * 360 / TAU)} degrees; it is bent by ${Math.round(angle * 360 / TAU)}.`);
  }
  const bumps = part.bumps && typeof part.bumps === 'object' ? { size: positive(part.bumps.size, R / 2), height: positive(part.bumps.height, R / 10), seed: Math.trunc(Number(part.bumps.seed) || 1) } : undefined;
  if (bumps) { const g = f, { size: s, height: up, seed } = bumps, ease = 1 / (1 + 3.4 * up / s); f = (x, y, z) => { const d = g(x, y, z); return d > 3 * up ? d - 1.3 * up : d < -3 * up ? d + 1.3 * up : (d - up * layers(x / s, y / s, z / s, seed)) * ease; }; lo = lo.map((v) => v - up * 1.3); hi = hi.map((v) => v + up * 1.3); fine = Math.min(fine, s / 3); grain = Math.min(grain, s / 7); same = false; }
  return { f, lo, hi, fine, grain, mesh: same ? shape.mesh : undefined };
}

// ---- Places ----

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
/** Row-wise turn, then a move. */
const after = (a, b) => { const m = new Array(12); for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) m[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]; m[9 + i] = a[i * 3] * b[9] + a[i * 3 + 1] * b[10] + a[i * 3 + 2] * b[11] + a[9 + i]; } return m; };
const put = (m, p) => [0, 1, 2].map((i) => m[i * 3] * p[0] + m[i * 3 + 1] * p[1] + m[i * 3 + 2] * p[2] + m[9 + i]);
const about = (axis, degrees) => { const a = degrees * TAU / 360, c = Math.cos(a), s = Math.sin(a); return axis === 'x' ? [1, 0, 0, 0, c, -s, 0, s, c, 0, 0, 0] : axis === 'y' ? [c, 0, s, 0, 1, 0, -s, 0, c, 0, 0, 0] : [c, -s, 0, s, c, 0, 0, 0, 1, 0, 0, 0]; };
const moved = (at) => [1, 0, 0, 0, 1, 0, 0, 0, 1, ...at];
const turned = (t) => after(about('z', t[2]), after(about('y', t[1]), about('x', t[0])));
function boxOf(lo, hi, m) { const a = [Infinity, Infinity, Infinity], b = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < 8; i++) put(m, [i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]]).forEach((v, k) => { a[k] = Math.min(a[k], v); b[k] = Math.max(b[k], v); }); return [a, b]; }

/** Every copy a part asks for, as places relative to its group. */
function copies(part, note) {
  let list = [IDENTITY]; const repeats = (Array.isArray(part.repeat) ? part.repeat : part.repeat ? [part.repeat] : []).slice(0, 3);
  for (const one of repeats) {
    if (!one || typeof one !== 'object') continue;
    const count = clamp(Math.round(Number(one.count) || 1), 1, 400), step = numbers(one.step, 3, undefined), axis = /^[xyz]$/.test(one.around) ? one.around : undefined, all = [];
    for (let i = 0; i < count; i++) {
      const angle = axis ? (typeof one.angle === 'number' && Math.abs(one.angle) < 360 ? one.angle * i / Math.max(1, count - 1) : 360 * i / count) : 0;
      let m = axis ? about(axis, angle) : IDENTITY; if (step) m = after(moved(step.map((v) => v * i)), m); for (const old of list) all.push(after(m, old));
    }
    list = all;
  }
  for (const axis of String(part.mirror || '').match(/[xyz]/g) || []) { const m = IDENTITY.slice(); m['xyz'.indexOf(axis) * 4] = -1; list = [...list, ...list.map((old) => after(m, old))]; }
  if (list.length > 600) { note('only its first 600 copies are made'); list = list.slice(0, 600); }
  return list;
}

/** A shape at all its places, as one distance. */
function placed(shape, places) {
  const all = places.map((m) => {
    const back = [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]], [lo, hi] = boxOf(shape.lo, shape.hi, m); return { b: back, t: [m[9], m[10], m[11]], lo, hi };
  }), g = shape.f;
  const one = ({ b, t }, x, y, z) => { const X = x - t[0], Y = y - t[1], Z = z - t[2]; return g(b[0] * X + b[1] * Y + b[2] * Z, b[3] * X + b[4] * Y + b[5] * Z, b[6] * X + b[7] * Y + b[8] * Z); };
  const f = all.length === 1 ? (x, y, z) => one(all[0], x, y, z) : (x, y, z) => {
    let best = Infinity; for (const c of all) { if (best < Infinity && Math.hypot(Math.max(c.lo[0] - x, 0, x - c.hi[0]), Math.max(c.lo[1] - y, 0, y - c.hi[1]), Math.max(c.lo[2] - z, 0, z - c.hi[2])) >= best) continue; best = Math.min(best, one(c, x, y, z)); } return best;
  };
  return { f, lo: [0, 1, 2].map((k) => Math.min(...all.map((c) => c.lo[k]))), hi: [0, 1, 2].map((k) => Math.max(...all.map((c) => c.hi[k]))), fine: shape.fine, grain: shape.grain };
}
const softMin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k / 4; };

// ---- The plan ----

/** The plan as data, from text or an object. Throws only when it is no plan at all. */
function readPlan(text) {
  let plan = text;
  if (typeof text === 'string') { const from = text.indexOf('{'), to = text.lastIndexOf('}'); try { plan = JSON.parse(text.slice(from, to + 1)); } catch { try { plan = JSON.parse(text.slice(from, to + 1).replace(/^\s*\/\/.*$/gm, '').replace(/,(\s*[}\]])/g, '$1')); } catch { throw new Error('the plan is not complete'); } } }
  if (!plan || typeof plan !== 'object' || !Array.isArray(plan.parts) || !plan.parts.length) throw new Error('the plan has no parts');
  return plan;
}

/** The bodies of a plan as distances, in the order they were written. */
function bodiesOf(plan, help) {
  const notes = [], bodies = [], groups = new Map(), names = new Set(); let count = 0;
  const units = { mm: 1, cm: 10, m: 1000, in: 25.4, inch: 25.4 }[plan.unit] || 1;
  const say = (id) => (text) => { if (notes.length < 20) notes.push(`${id}: ${text}`); };
  const found = (ids, id) => { const list = (Array.isArray(ids) ? ids : [ids]).map(String), out = list.includes('all') ? bodies.slice() : list.flatMap((name) => (groups.get(name) || bodies.filter((b) => b.id === name))); if (!out.length) say(id)(`there is no part called ${list.join(', ')} before it`); return out; };
  const walk = (parts, outer, from) => {
    for (const part of parts) {
      if (!part || typeof part !== 'object') continue;
      if (++count > 400) { if (count === 401) notes.push('Only the first 400 parts are made'); return; }
      let id = String(part.id || part.name || part.shape || 'part').slice(0, 60); const acts = part.cut !== undefined || part.join !== undefined || part.keep !== undefined;
      if (!acts) { const plain = id; for (let i = 2; names.has(id); i++) id = `${plain} ${i}`; names.add(id); }
      const note = say(id), own = { color: part.color ?? from.color, material: part.material ?? from.material };
      const at = numbers(part.at, 3, [0, 0, 0]), turn = numbers(part.turn, 3, [0, 0, 0]);
      let here = after(moved(at), turned(turn));
      if (Array.isArray(part.parts)) { const before = bodies.length; walk(part.parts.slice(0, 400), copies(part, note).flatMap((m) => outer.map((o) => after(o, after(m, here)))), own); groups.set(id, bodies.slice(before)); continue; }
      let shape; try { shape = shapeOf(part, help, note); if (shape) shape = changed(part, shape, note); } catch (error) { note(error.message); }
      if (!shape) continue;
      // Standing on another part: its box and this one's meet, so no sum of heights is needed.
      if (part.on !== undefined) {
        const base = found(part.on, id);
        if (base.length) {
          const side = { top: [2, 1], bottom: [2, -1], right: [0, 1], left: [0, -1], back: [1, 1], front: [1, -1] }[part.side || 'top'] || [2, 1], [k, way] = side, back = outer[0], [lo, hi] = boxOf(shape.lo, shape.hi, turned(turn));
          const local = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
          for (const b of base) { const inverse = [back[0], back[3], back[6], back[1], back[4], back[7], back[2], back[5], back[8], 0, 0, 0], shift = put(inverse, [-back[9], -back[10], -back[11]]), [a, c] = boxOf(b.lo, b.hi, [...inverse.slice(0, 9), ...shift]); a.forEach((v, i) => { local[0][i] = Math.min(local[0][i], v); local[1][i] = Math.max(local[1][i], c[i]); }); }
          const sink = typeof part.sink === 'number' ? part.sink : 0, place = [0, 1, 2].map((i) => (i === k ? (way > 0 ? local[1][i] - lo[i] : local[0][i] - hi[i]) - way * sink : (local[0][i] + local[1][i]) / 2 - (lo[i] + hi[i]) / 2) + at[i]);
          here = after(moved(place), turned(turn));
        }
      }
      const places = copies(part, note).flatMap((m) => outer.map((o) => after(o, after(m, here)))), blend = positive(part.blend, 0);
      if (!acts) { bodies.push({ id, ...own, shape, places, steps: [], ...(({ lo, hi }) => ({ lo, hi }))(placed(shape, places)), fine: shape.fine, grain: shape.grain }); continue; }
      const how = part.cut !== undefined ? 'cut' : part.join !== undefined ? 'join' : 'keep', tool = placed(shape, places), targets = found(part[how], id);
      for (const body of targets) {
        if (how === 'cut' && [0, 1, 2].some((k) => tool.lo[k] > body.hi[k] || tool.hi[k] < body.lo[k])) { if (targets.length === 1) note(`it does not reach ${body.id}, so nothing is cut`); continue; }
        body.steps.push({ how, f: tool.f, lo: tool.lo, hi: tool.hi, blend });
        // A thin tool leaves a thin gap, which must be seen as well.
        body.fine = Math.min(body.fine, tool.fine, blend ? blend : Infinity); body.grain = Math.min(body.grain, tool.grain * (how === 'cut' ? 2 : 1.4), blend ? blend / 5 : Infinity);
        if (how === 'join') { body.lo = body.lo.map((v, k) => Math.min(v, tool.lo[k])); body.hi = body.hi.map((v, k) => Math.max(v, tool.hi[k])); body.steps.at(-1).within = [body.lo, body.hi]; }
        if (how === 'keep') { body.lo = body.lo.map((v, k) => Math.max(v, tool.lo[k])); body.hi = body.hi.map((v, k) => Math.min(v, tool.hi[k])); if (body.lo.some((v, k) => v >= body.hi[k])) { note(`nothing of ${body.id} is left`); body.gone = true; } }
      }
    }
  };
  walk(plan.parts.slice(0, 400), [IDENTITY], {});
  return { bodies: bodies.filter((b) => !b.gone), groups, notes, units };
}
/**
 * Melts two surfaces where they meet at an angle. Where they lie in one plane there is no corner to fill, and a plain
 * soft minimum would swell the wall by a quarter of the blend, so there it does nothing and the measures stay.
 */
function melted(g, t, k, inner, other, within) {
  return (x, y, z, a, b) => {
    const low = Math.min(a, b), soft = softMin(a, b, k), gain = low - soft;
    if (gain < k * 1e-4 || Math.abs(low) > k) return soft;
    const e = k * 0.01, ax = inner * g(x + e, y, z) - a, ay = inner * g(x, y + e, z) - a, az = inner * g(x, y, z + e) - a, bx = other * t(x + e, y, z) - b, by = other * t(x, y + e, z) - b, bz = other * t(x, y, z + e) - b;
    const same = Math.max(0, (ax * bx + ay * by + az * bz) / (Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz) || 1));
    const filled = low - gain * (1 - same * same * same);
    // Where a corner runs out at the side of both parts its filling ends with them.
    return within ? Math.min(low, Math.max(filled, within[0][0] - x, x - within[1][0], within[0][1] - y, y - within[1][1], within[0][2] - z, z - within[1][2])) : filled;
  };
}
function fieldOf(body) {
  let f = placed(body.shape, body.places).f;
  for (const step of body.steps) {
    const g = f, { f: t, blend: k, lo, hi } = step, melt = k ? melted(g, t, k, step.how === 'join' ? 1 : -1, step.how === 'keep' ? -1 : 1, step.within) : undefined, out = (x, y, z) => Math.hypot(Math.max(lo[0] - x, 0, x - hi[0]), Math.max(lo[1] - y, 0, y - hi[1]), Math.max(lo[2] - z, 0, z - hi[2]));
    // A tool far away changes nothing, so it is not asked.
    if (step.how === 'join') f = k ? (x, y, z) => { const a = g(x, y, z); return out(x, y, z) > a + k ? a : melt(x, y, z, a, t(x, y, z)); } : (x, y, z) => { const a = g(x, y, z); return out(x, y, z) >= a ? a : Math.min(a, t(x, y, z)); };
    else if (step.how === 'cut') f = k ? (x, y, z) => { const a = g(x, y, z); return -out(x, y, z) < a - k ? a : -melt(x, y, z, -a, t(x, y, z)); } : (x, y, z) => { const a = g(x, y, z); return -out(x, y, z) < a && out(x, y, z) > 0 ? Math.max(a, -out(x, y, z)) : Math.max(a, -t(x, y, z)); };
    else f = k ? (x, y, z) => -melt(x, y, z, -g(x, y, z), -t(x, y, z)) : (x, y, z) => Math.max(g(x, y, z), t(x, y, z));
  }
  return f;
}

// ---- The mesher ----

/** The surface where the distance is zero, as closed triangles with sharp edges. */
function surfaceOf(f, lo, hi, cell) {
  const B = 8, from = lo.map((v) => v - cell * 1.37), n = hi.map((v, k) => Math.ceil((v - from[k]) / cell + 1.4)), blocks = n.map((v) => Math.ceil(v / B)), reach = cell * B * Math.sqrt(3) / 2 * 1.02, S = B + 1, value = new Float64Array(S * S * S), slots = new Map(), W = n[0] + 3, WH = W * (n[1] + 3);
  let sums = new Float64Array(13 * 4096), used = 0, quads = [];
  const slot = (x, y, z) => { const key = (x + 1) + (y + 1) * W + (z + 1) * WH; let at = slots.get(key); if (at === undefined) { at = used++; slots.set(key, at); if (used * 16 > sums.length) { const more = new Float64Array(sums.length * 2); more.set(sums); sums = more; } sums[at * 16 + 13] = x; sums[at * 16 + 14] = y; sums[at * 16 + 15] = z; } return at; };
  const e = cell * 0.02, G = [0, 0, 0], lean = (x, y, z) => { const a = f(x + e, y - e, z - e), b = f(x - e, y - e, z + e), c = f(x - e, y + e, z - e), d = f(x + e, y + e, z + e); let gx = a - b - c + d, gy = -a - b + c + d, gz = -a + b - c + d; const l = Math.hypot(gx, gy, gz) || 1; G[0] = gx / l; G[1] = gy / l; G[2] = gz / l; };
  const STEP = [1, S, S * S], P = [0, 0, 0];
  for (let bz = 0; bz < blocks[2]; bz++) for (let by = 0; by < blocks[1]; by++) for (let bx = 0; bx < blocks[0]; bx++) {
    const ox = from[0] + bx * B * cell, oy = from[1] + by * B * cell, oz = from[2] + bz * B * cell, m = B * cell / 2;
    if (Math.abs(f(ox + m, oy + m, oz + m)) > reach) continue;
    let low = false, high = false;
    for (let k = 0, i = 0; k < S; k++) for (let j = 0; j < S; j++) for (let l = 0; l < S; l++, i++) { const v = f(ox + l * cell, oy + j * cell, oz + k * cell); value[i] = v; if (v < 0) low = true; else high = true; }
    if (!low || !high) continue;
    for (let k = 0; k < B; k++) for (let j = 0; j < B; j++) for (let l = 0; l < B; l++) {
      const i = l + j * S + k * S * S, a = value[i];
      for (let axis = 0; axis < 3; axis++) {
        const b = value[i + STEP[axis]]; if (a < 0 === b < 0) continue;
        P[0] = ox + l * cell; P[1] = oy + j * cell; P[2] = oz + k * cell; const start = P[axis];
        // Two better guesses after the first: distances bend near other surfaces.
        let t0 = 0, t1 = 1, v0 = a, v1 = b, t = a / (a - b);
        for (let g = 0; g < 3; g++) { P[axis] = start + t * cell; const v = f(P[0], P[1], P[2]); if (Math.abs(v) < cell * 1e-6) break; if (v < 0 === v0 < 0) { t0 = t; v0 = v; } else { t1 = t; v1 = v; } t = clamp(t0 + (t1 - t0) * v0 / (v0 - v1), t0 + (t1 - t0) * 0.02, t1 - (t1 - t0) * 0.02); if (g === 2) P[axis] = start + t * cell; }
        lean(P[0], P[1], P[2]);
        const X = bx * B + l, Y = by * B + j, Z = bz * B + k, four = axis === 0 ? [[0, -1, -1], [0, 0, -1], [0, 0, 0], [0, -1, 0]] : axis === 1 ? [[-1, 0, -1], [-1, 0, 0], [0, 0, 0], [0, 0, -1]] : [[-1, -1, 0], [0, -1, 0], [0, 0, 0], [-1, 0, 0]], ids = [];
        for (const [dx, dy, dz] of four) {
          const at = slot(X + dx, Y + dy, Z + dz) * 16, px = (P[0] - from[0]) / cell - X - dx - 0.5, py = (P[1] - from[1]) / cell - Y - dy - 0.5, pz = (P[2] - from[2]) / cell - Z - dz - 0.5, [gx, gy, gz] = G, d = gx * px + gy * py + gz * pz;
          sums[at] += gx * gx; sums[at + 1] += gx * gy; sums[at + 2] += gx * gz; sums[at + 3] += gy * gy; sums[at + 4] += gy * gz; sums[at + 5] += gz * gz; sums[at + 6] += gx * d; sums[at + 7] += gy * d; sums[at + 8] += gz * d; sums[at + 9] += px; sums[at + 10] += py; sums[at + 11] += pz; sums[at + 12] += 1; ids.push(at / 16);
        }
        if (a < 0) quads.push(ids[0], ids[1], ids[2], ids[3], G[0], G[1], G[2]); else quads.push(ids[3], ids[2], ids[1], ids[0], G[0], G[1], G[2]);
      }
    }
  }
  const positions = new Float64Array(used * 3);
  for (let i = 0; i < used; i++) {
    const at = i * 16, c = sums[at + 12], m = [sums[at + 9] / c, sums[at + 10] / c, sums[at + 11] / c], x = sharpest(sums, at, m);
    const spot = (v) => [0, 1, 2].map((k) => clamp(from[k] + (sums[at + 13 + k] + 0.5 + clamp(v[k], -0.5, 0.5)) * cell, lo[k], hi[k]));
    let p = spot(x);
    // A corner that could not be told exactly is put on the surface instead of beside it.
    if (Math.abs(f(p[0], p[1], p[2])) > cell * 0.03) { const q = spot(m); if (Math.abs(f(q[0], q[1], q[2])) < Math.abs(f(p[0], p[1], p[2]))) p = q; }
    positions.set(p, i * 3);
  }
  const index = new Uint32Array(quads.length / 7 * 6); let o = 0;
  const upright = (a, b, c, q) => { const p = positions, ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2], vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz); return l < 1e-12 ? 0.5 : (nx * quads[q + 4] + ny * quads[q + 5] + nz * quads[q + 6]) / l; };
  for (let q = 0; q < quads.length; q += 7) {
    const a = quads[q], b = quads[q + 1], c = quads[q + 2], d = quads[q + 3], one = Math.min(upright(a, b, c, q), upright(a, c, d, q)), two = Math.min(upright(a, b, d, q), upright(b, c, d, q));
    if (one >= two) index.set([a, b, c, a, c, d], o); else index.set([a, b, d, b, c, d], o); o += 6;
  }
  return { positions, index };
}
/** The point that lies on all the planes met in one small cube, or as near as they allow. */
function sharpest(s, at, m) {
  const A = [[s[at], s[at + 1], s[at + 2]], [s[at + 1], s[at + 3], s[at + 4]], [s[at + 2], s[at + 4], s[at + 5]]], V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], r = [0, 1, 2].map((i) => s[at + 6 + i] - A[i][0] * m[0] - A[i][1] * m[1] - A[i][2] * m[2]);
  for (let round = 0; round < 6; round++) for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
    if (Math.abs(A[p][q]) < 1e-12) continue;
    const w = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(w || 1) / (Math.abs(w) + Math.sqrt(w * w + 1)), c = 1 / Math.sqrt(t * t + 1), n = t * c;
    for (let k = 0; k < 3; k++) { const a = A[k][p], b = A[k][q]; A[k][p] = c * a - n * b; A[k][q] = n * a + c * b; }
    for (let k = 0; k < 3; k++) { const a = A[p][k], b = A[q][k]; A[p][k] = c * a - n * b; A[q][k] = n * a + c * b; }
    for (let k = 0; k < 3; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = c * a - n * b; V[k][q] = n * a + c * b; }
  }
  const most = Math.max(A[0][0], A[1][1], A[2][2]), x = m.slice();
  for (let i = 0; i < 3; i++) { if (A[i][i] < most * 0.06) continue; const w = (V[0][i] * r[0] + V[1][i] * r[1] + V[2][i] * r[2]) / A[i][i]; for (let k = 0; k < 3; k++) x[k] += V[k][i] * w; }
  return x;
}

/** Corners with the light they need: one normal across a curve, two at an edge. */
function lit(positions, index, normalAt) {
  const p = [], n = [], out = new Uint32Array(index.length), known = new Map(), g = [0, 0, 0];
  for (let t = 0; t < index.length; t += 3) {
    const c = [index[t], index[t + 1], index[t + 2]].map((v) => [positions[v * 3], positions[v * 3 + 1], positions[v * 3 + 2]]), [A, B, C] = c, u = B.map((v, k) => v - A[k]), w = C.map((v, k) => v - A[k]), face = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], long = Math.hypot(...face) || 1;
    for (let k = 0; k < 3; k++) face[k] /= long;
    for (let k = 0; k < 3; k++) {
      const v = c[k], a = 0.12; normalAt(v[0] + ((A[0] + B[0] + C[0]) / 3 - v[0]) * a, v[1] + ((A[1] + B[1] + C[1]) / 3 - v[1]) * a, v[2] + ((A[2] + B[2] + C[2]) / 3 - v[2]) * a, g, t / 3, index[t + k], face);
      const use = g[0] * face[0] + g[1] * face[1] + g[2] * face[2] > 0.6 ? g : face, key = `${index[t + k]},${Math.round(use[0] * 40)},${Math.round(use[1] * 40)},${Math.round(use[2] * 40)}`;
      let at = known.get(key); if (at === undefined) { at = p.length / 3; known.set(key, at); p.push(v[0], v[1], v[2]); n.push(use[0], use[1], use[2]); } out[t + k] = at;
    }
  }
  return { positions: Float32Array.from(p), normals: Float32Array.from(n), index: out };
}

/** Whether every edge has a partner that runs the other way, and how much is inside. */
function closed(positions, index) {
  const edges = new Map(); let volume = 0;
  const spot = new Map(), same = new Uint32Array(positions.length / 3); for (let i = 0; i < same.length; i++) { const key = `${positions[i * 3]},${positions[i * 3 + 1]},${positions[i * 3 + 2]}`, at = spot.get(key); if (at === undefined) { spot.set(key, i); same[i] = i; } else same[i] = at; }
  const n = same.length;
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [same[index[t]], same[index[t + 1]], same[index[t + 2]]], p = positions;
    volume += (p[a * 3] * (p[b * 3 + 1] * p[c * 3 + 2] - p[b * 3 + 2] * p[c * 3 + 1]) + p[a * 3 + 1] * (p[b * 3 + 2] * p[c * 3] - p[b * 3] * p[c * 3 + 2]) + p[a * 3 + 2] * (p[b * 3] * p[c * 3 + 1] - p[b * 3 + 1] * p[c * 3])) / 6;
    for (const [x, y] of [[a, b], [b, c], [c, a]]) if (x !== y) { const key = x < y ? x * n + y : y * n + x; edges.set(key, (edges.get(key) || 0) + (x < y ? 1 : -1)); }
  }
  let open = 0; for (const v of edges.values()) if (v) open++;
  return { open, volume };
}

/** A colour as #rrggbb. */
function hex(value, or) {
  const text = String(value ?? '').trim().toLowerCase(), names = { black: '#17181a', white: '#f4f5f6', red: '#d22f2f', green: '#2f9e44', blue: '#2563eb', yellow: '#f2c230', orange: '#f08c2e', purple: '#7e3fd1', pink: '#ec5fa0', brown: '#7a4e2d', grey: '#8b9099', gray: '#8b9099', silver: '#c3c8cf', navy: '#1d2f5f', teal: '#148a8a', beige: '#dcc9a3', cream: '#f3e9d2', wood: '#a9743f' };
  if (/^#[0-9a-f]{6}$/.test(text)) return text; if (/^#[0-9a-f]{3}$/.test(text)) return `#${[...text.slice(1)].map((c) => c + c).join('')}`; return names[text] || or;
}

/**
 * The model of a plan. help: { letters(text, look), picture(name), mesh(file), thin(positions, index, moved) }, each optional.
 * detail 0.5 is quick, 1 usual, 2 fine. Gives parts with positions, normals, index (z up, in millimetres), colour and material,
 * the size, the volume in cubic centimetres, what moves, and notes on what could not be done.
 */
function buildShape(text, help = {}, detail = 1) {
  const plan = readPlan(text), { bodies, groups, notes, units } = bodiesOf(plan, help), parts = [], fineness = clamp(Number(detail) || 1, 0.3, 3);
  if (!bodies.length) throw new Error(notes[0] || 'nothing in the plan could be made');
  const share = clamp(Math.sqrt(16 / bodies.length), 0.5, 1);
  for (const body of bodies) {
    const f = fieldOf(body), alone = !body.steps.length, box = alone ? body.shape : body, long = Math.max(...box.hi.map((v, k) => v - box.lo[k])) || 1;
    let made, field = f, opened = 0;
    if (alone && body.shape.mesh) made = body.shape.mesh; else {
      field = alone ? body.shape.f : f; const cell = clamp(Math.min(body.grain / (fineness * share), body.fine / 1.7), long / (190 * Math.max(1, fineness) * Math.max(0.6, share)), long / 12); made = surfaceOf(field, box.lo, box.hi, cell);
      if (!made.index.length) { notes.push(`${body.id}: nothing of it is left`); continue; }
      if (help.thin) made = { positions: made.positions, index: help.thin(made.positions, made.index, cell * 0.035) || made.index };
      const e = cell * 0.02; opened = closed(made.positions, made.index).open;
      made = lit(made.positions, made.index, (x, y, z, g) => { const a = field(x + e, y - e, z - e), b = field(x - e, y - e, z + e), c = field(x - e, y + e, z - e), d = field(x + e, y + e, z + e), gx = a - b - c + d, gy = -a - b + c + d, gz = -a + b - c + d, l = Math.hypot(gx, gy, gz) || 1; g[0] = gx / l; g[1] = gy / l; g[2] = gz / l; });
    }
    if (!made.normals) { opened = closed(made.positions, made.index).open; made = lit(made.positions, made.index, (x, y, z, g, t, v, face) => { g[0] = face[0]; g[1] = face[1]; g[2] = face[2]; }); }
    const places = alone ? body.places : [IDENTITY], count = made.positions.length / 3, positions = new Float32Array(count * 3 * places.length), normals = new Float32Array(positions.length), index = new Uint32Array(made.index.length * places.length);
    places.forEach((m, i) => {
      const flip = m[0] * (m[4] * m[8] - m[5] * m[7]) - m[1] * (m[3] * m[8] - m[5] * m[6]) + m[2] * (m[3] * m[7] - m[4] * m[6]) < 0;
      for (let v = 0; v < count; v++) for (let k = 0; k < 3; k++) { const p = made.positions, n = made.normals, at = (i * count + v) * 3 + k; positions[at] = (m[k * 3] * p[v * 3] + m[k * 3 + 1] * p[v * 3 + 1] + m[k * 3 + 2] * p[v * 3 + 2] + m[9 + k]) * units; normals[at] = m[k * 3] * n[v * 3] + m[k * 3 + 1] * n[v * 3 + 1] + m[k * 3 + 2] * n[v * 3 + 2]; }
      for (let t = 0; t < made.index.length; t += 3) { const at = i * made.index.length + t, o = i * count; index[at] = made.index[t] + o; index[at + 1] = made.index[t + (flip ? 2 : 1)] + o; index[at + 2] = made.index[t + (flip ? 1 : 2)] + o; }
    });
    const material = Object.hasOwn(MATERIALS, String(body.material)) ? String(body.material) : 'plastic', look = MATERIALS[material], shades = Array.isArray(body.color) ? body.color.slice(0, 8).map((c) => hex(c, '#9aa0a8')) : undefined, own = METAL_COLORS[material] || { glass: '#dfeaf0', water: '#3f86b8', wood: '#a9743f' }[material] || '#9aa7b8';
    if (body.material && material !== String(body.material)) notes.push(`${body.id}: there is no material called ${body.material}, so it is plastic`);
    const part = { id: body.id, positions, normals, index, color: shades ? shades[0] : hex(body.color, own), material, metal: look[0], rough: look[1], cover: look[2] ?? 1, glow: look[3] ?? 0, open: opened };
    if (shades?.length > 1) {
      // A list of colours runs from the lowest point to the highest.
      let a = Infinity, b = -Infinity; for (let i = 2; i < positions.length; i += 3) { a = Math.min(a, positions[i]); b = Math.max(b, positions[i]); }
      const rgb = shades.map((c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16))); part.colors = new Uint8Array(positions.length / 3 * 4);
      for (let i = 0; i < positions.length / 3; i++) { const t = clamp((positions[i * 3 + 2] - a) / (b - a || 1), 0, 0.9999) * (rgb.length - 1), k = Math.floor(t); for (let c = 0; c < 3; c++) part.colors[i * 4 + c] = Math.round(rgb[k][c] + (rgb[k + 1][c] - rgb[k][c]) * (t - k)); part.colors[i * 4 + 3] = 255; }
    }
    parts.push(part);
  }
  if (!parts.length) throw new Error(notes[0] || 'nothing in the plan could be made');
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; let volume = 0, triangles = 0;
  for (const part of parts) { part.lo = [Infinity, Infinity, Infinity]; part.hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < part.positions.length; i++) { const v = part.positions[i], k = i % 3; if (v < part.lo[k]) part.lo[k] = v; if (v > part.hi[k]) part.hi[k] = v; } part.lo.forEach((v, k) => { lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], part.hi[k]); }); part.volume = Math.abs(closed(part.positions, part.index).volume) / 1000; volume += part.volume; triangles += part.index.length / 3; }
  // The model stands on the ground, in the middle.
  const shift = [-(lo[0] + hi[0]) / 2, -(lo[1] + hi[1]) / 2, -lo[2]];
  for (const part of parts) { for (let i = 0; i < part.positions.length; i++) part.positions[i] += shift[i % 3]; part.lo = part.lo.map((v, k) => v + shift[k]); part.hi = part.hi.map((v, k) => v + shift[k]); }
  const moves = [];
  for (const move of Array.isArray(plan.moves) ? plan.moves.slice(0, 60) : []) {
    const ids = (Array.isArray(move?.part) ? move.part : [move?.part]).map(String).flatMap((id) => (groups.get(id)?.map((b) => b.id) || [id])).filter((id) => parts.some((p) => p.id === id));
    if (!ids.length) { notes.push(`There is no part called ${move?.part} to move`); continue; }
    const own = parts.filter((p) => ids.includes(p.id)), middle = [0, 1, 2].map((k) => (Math.min(...own.map((p) => p.lo[k])) + Math.max(...own.map((p) => p.hi[k]))) / 2), pivot = numbers(move.around, 3, undefined);
    moves.push({ parts: ids, turn: numbers(move.turn, 3, [0, 0, 0]), by: numbers(move.by, 3, [0, 0, 0]).map((v) => v * units), around: pivot ? pivot.map((v, k) => v * units + shift[k]) : middle, start: Math.max(0, Number(move.start) || 0), seconds: clamp(Number(move.seconds) || 2, 0.1, 120), loop: move.loop !== false, back: Boolean(move.back), even: Boolean(move.even) || (move.loop !== false && !move.back) });
  }
  const badly = parts.filter((p) => p.open); if (badly.length) notes.push(`${badly.map((p) => p.id).slice(0, 4).join(', ')}: the surface is not closed everywhere`);
  return { name: String(plan.name || 'Model').slice(0, 80), parts, moves, size: hi.map((v, k) => v - lo[k]), volume, triangles, notes, shift };
}
/** Where a movement has its parts at a time: a row-wise turn and a move, in the model's own millimetres. */
function placeAtTime(move, time) {
  let t = (time - move.start) / move.seconds; if (t < 0) t = 0;
  if (move.loop) t %= move.back ? 2 : 1; else t = Math.min(t, move.back ? 2 : 1);
  if (move.back && t > 1) t = 2 - t; const s = move.even ? t : t * t * (3 - 2 * t);
  return after(moved(move.around.map((v, k) => v + move.by[k] * s)), after(turned(move.turn.map((v) => v * s)), moved(move.around.map((v) => -v))));
}

/**
 * What buildShape made, as files other programs open: GLB and USDZ (with materials and movement), STL, OBJ and 3MF. Part of the
 * same engine as shape.js and, like it, written into apps that use it.
 */

/** One place for all movements of a part at a time. */
function placeOf(model, id, time) {
  let m = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
  for (const move of model.moves) if (move.parts.includes(id)) { const a = placeAtTime(move, time), b = m; m = new Array(12); for (let i = 0; i < 3; i++) { for (let j = 0; j < 3; j++) m[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j]; m[9 + i] = a[i * 3] * b[9] + a[i * 3 + 1] * b[10] + a[i * 3 + 2] * b[11] + a[9 + i]; } }
  return m;
}
/** How long the movements take together, in seconds. */
const lengthOf = (model) => model.moves.reduce((most, move) => Math.max(most, move.start + move.seconds * (move.back ? 2 : 1)), 0);

const joinedBytes = (list) => { const out = new Uint8Array(list.reduce((sum, b) => sum + b.length, 0)); let at = 0; for (const b of list) { out.set(b, at); at += b.length; } return out; };
const bytesOf = (a) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);

/** GLB counts in metres and has y up. */
/**
 * A flat place for every surface, so a picture can be painted on the model in any program: each patch that looks the same way (of the six) is laid flat as seen from there
 * and the patches are packed beside each other in one square, all at the same scale. Corners shared between patches are doubled.
 */
function unwrapped(part) {
  const { positions: p, index } = part, triangles = index.length / 3, facing = new Uint8Array(triangles);
  for (let t = 0; t < triangles; t++) {
    // The smooth direction of the corners, not the flat one of the triangle, so patches do not break into crumbs on round forms.
    const n = [0, 1, 2].map((i) => part.normals[index[t * 3] * 3 + i] + part.normals[index[t * 3 + 1] * 3 + i] + part.normals[index[t * 3 + 2] * 3 + i]), axis = Math.abs(n[0]) > Math.abs(n[1]) ? (Math.abs(n[0]) > Math.abs(n[2]) ? 0 : 2) : Math.abs(n[1]) > Math.abs(n[2]) ? 1 : 2;
    facing[t] = axis * 2 + (n[axis] < 0 ? 1 : 0);
  }
  // Ragged borders are smoothed: a triangle whose two neighbours look another way joins them, if its surface can be seen from there too.
  // The same point may be stored more than once (a hard edge), so points are told apart by where they are.
  const points = new Map(), id = Int32Array.from({ length: p.length / 3 }, (_, i) => { const key = `${Math.round(p[i * 3] * 1000)},${Math.round(p[i * 3 + 1] * 1000)},${Math.round(p[i * 3 + 2] * 1000)}`; let got = points.get(key); if (got === undefined) points.set(key, got = points.size); return got; });
  const corner = points.size, edges = new Map(), beside = new Int32Array(triangles * 3).fill(-1);
  for (let t = 0; t < triangles; t++) for (let k = 0; k < 3; k++) { const a = id[index[t * 3 + k]], b = id[index[t * 3 + (k + 1) % 3]], key = a < b ? a * corner + b : b * corner + a, was = edges.get(key); if (was === undefined) edges.set(key, t * 3 + k); else { beside[t * 3 + k] = (was / 3) | 0; beside[was] = t; } }
  const sees = (t, way) => (part.normals[index[t * 3] * 3 + (way >> 1)] + part.normals[index[t * 3 + 1] * 3 + (way >> 1)] + part.normals[index[t * 3 + 2] * 3 + (way >> 1)]) * (way & 1 ? -1 : 1) > 1.2;
  for (let pass = 0; pass < 6; pass++) for (let t = 0; t < triangles; t++) {
    const [a, b, c] = [0, 1, 2].map((k) => (beside[t * 3 + k] < 0 ? -1 : facing[beside[t * 3 + k]])), way = a === b || a === c ? a : b === c ? b : -1;
    if (way >= 0 && way !== facing[t] && sees(t, way)) facing[t] = way;
  }
  // Triangles that share a corner and look the same way make one patch.
  const same = new Int32Array(triangles).map((_, t) => t), root = (t) => { while (same[t] !== t) { same[t] = same[same[t]]; t = same[t]; } return t; }, seen = new Map();
  for (let t = 0; t < triangles; t++) for (let k = 0; k < 3; k++) { const key = id[index[t * 3 + k]] * 6 + facing[t], was = seen.get(key); if (was === undefined) seen.set(key, t); else same[root(t)] = root(was); }
  const corners = [], patches = new Map(), made = new Map(), next = new Uint32Array(index.length);
  for (let t = 0; t < triangles; t++) {
    const patch = root(t), axis = facing[t] >> 1, flip = facing[t] & 1;
    let box = patches.get(patch); if (!box) patches.set(patch, box = { lo: [Infinity, Infinity], hi: [-Infinity, -Infinity], own: [] });
    for (let k = 0; k < 3; k++) {
      const from = index[t * 3 + k], key = from * triangles + patch; let at = made.get(key);
      if (at === undefined) {
        const x = p[from * 3], y = p[from * 3 + 1], z = p[from * 3 + 2], u = axis === 0 ? (flip ? -y : y) : axis === 1 ? (flip ? x : -x) : x, v = axis === 2 ? (flip ? -y : y) : z;
        at = corners.push([from, u, v]) - 1; made.set(key, at); box.own.push(at); box.lo = [Math.min(box.lo[0], u), Math.min(box.lo[1], v)]; box.hi = [Math.max(box.hi[0], u), Math.max(box.hi[1], v)];
      }
      next[t * 3 + k] = at;
    }
  }
  // Shelves, tallest first; the width is chosen near that of a square and widened until it all fits under itself.
  const list = [...patches.values()].map((box) => ({ box, w: box.hi[0] - box.lo[0], h: box.hi[1] - box.lo[1] })).sort((a, b) => b.h - a.h);
  const gap = Math.sqrt(list.reduce((n, one) => n + one.w * one.h, 0) || 1) / 200;
  let side = Math.max(Math.sqrt(list.reduce((n, one) => n + (one.w + gap) * (one.h + gap), 0)), ...list.map((one) => one.w + 2 * gap)), height = Infinity;
  for (let turn = 0; turn < 40 && height > side; turn++) {
    if (turn) side *= 1.08;
    let x = gap, y = gap, row = 0;
    for (const one of list) { if (x + one.w + gap > side) { x = gap; y += row + gap; row = 0; } one.x = x; one.y = y; x += one.w + gap; row = Math.max(row, one.h); }
    height = y + row + gap;
  }
  side = Math.max(side, height);
  const uv = new Float32Array(corners.length * 2), positions = new Float32Array(corners.length * 3), normals = new Float32Array(corners.length * 3), colors = part.colors ? new Uint8Array(corners.length * 4) : part.colors;
  for (const one of list) for (const at of one.box.own) { uv[at * 2] = (corners[at][1] - one.box.lo[0] + one.x) / side; uv[at * 2 + 1] = (corners[at][2] - one.box.lo[1] + one.y) / side; }
  corners.forEach(([from], at) => { for (let k = 0; k < 3; k++) { positions[at * 3 + k] = p[from * 3 + k]; normals[at * 3 + k] = part.normals[from * 3 + k]; } if (colors) for (let k = 0; k < 4; k++) colors[at * 4 + k] = part.colors[from * 4 + k]; });
  return { ...part, positions, normals, colors, index: next, uv, patches: list.length };
}

function toGlbFile(model) {
  const blocks = [], views = [], accessors = [], materials = [], meshes = [], nodes = [], looks = new Map(); let at = 0;
  const put = (data, type, count, more, target) => { const b = bytesOf(data), size = data instanceof Float32Array ? 5126 : data instanceof Uint32Array ? 5125 : data instanceof Uint16Array ? 5123 : 5121; views.push({ buffer: 0, byteOffset: at, byteLength: b.length, ...(target ? { target } : {}) }); blocks.push(b); at += b.length; const rest = (4 - at % 4) % 4; if (rest) { blocks.push(new Uint8Array(rest)); at += rest; } return accessors.push({ bufferView: views.length - 1, componentType: size, count, type, ...more }) - 1; };
  const light = (hex) => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return +(v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).toFixed(5); });
  const up = (list, scale) => { const out = new Float32Array(list.length); for (let i = 0; i < list.length; i += 3) { out[i] = list[i] * scale; out[i + 1] = list[i + 2] * scale; out[i + 2] = -list[i + 1] * scale; } return out; };
  for (const part of model.parts.map(unwrapped)) {
    const p = up(part.positions, 0.001), count = p.length / 3, min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < p.length; i++) { min[i % 3] = Math.min(min[i % 3], p[i]); max[i % 3] = Math.max(max[i % 3], p[i]); }
    const key = `${part.material}|${part.color}|${part.colors ? 1 : 0}`;
    if (!looks.has(key)) { const base = part.colors ? [1, 1, 1] : light(part.color); looks.set(key, materials.push({ name: `${part.material} ${part.color}`, pbrMetallicRoughness: { baseColorFactor: [...base, part.cover], metallicFactor: part.metal, roughnessFactor: part.rough }, ...(part.cover < 1 ? { alphaMode: 'BLEND' } : {}), ...(part.glow ? { emissiveFactor: base } : {}) }) - 1); }
    const attributes = { POSITION: put(p, 'VEC3', count, { min, max }, 34962), NORMAL: put(up(part.normals, 1), 'VEC3', count, {}, 34962) }; const uv = Float32Array.from(part.uv); for (let i = 1; i < uv.length; i += 2) uv[i] = 1 - uv[i]; attributes.TEXCOORD_0 = put(uv, 'VEC2', count, {}, 34962); if (part.colors) attributes.COLOR_0 = put(part.colors, 'VEC4', count, { normalized: true }, 34962);
    const index = count < 65535 ? Uint16Array.from(part.index) : part.index;
    meshes.push({ name: part.id, primitives: [{ attributes, indices: put(index, 'SCALAR', index.length, {}, 34963), material: looks.get(key) }] }); nodes.push({ name: part.id, mesh: meshes.length - 1 });
  }
  const long = lengthOf(model), animations = [];
  if (long) {
    const steps = Math.min(600, Math.max(2, Math.ceil(long * 24) + 1)), times = Float32Array.from({ length: steps }, (_, i) => long * i / (steps - 1)), input = put(times, 'SCALAR', steps, { min: [0], max: [long] }), channels = [], samplers = [];
    model.parts.forEach((part, node) => {
      if (!model.moves.some((move) => move.parts.includes(part.id))) return;
      const turns = new Float32Array(steps * 4), places = new Float32Array(steps * 3); let last = [0, 0, 0, 1];
      times.forEach((time, i) => {
        // The very end of a loop is its start again, so it is read just before.
        const m = placeOf(model, part.id, i === steps - 1 ? time - 1e-6 : time), [a, b, c, d, e, f, g, h, k] = m, sum = a + e + k; let q;
        if (sum > 0) { const s = Math.sqrt(sum + 1) * 2; q = [(h - f) / s, (c - g) / s, (d - b) / s, s / 4]; } else if (a > e && a > k) { const s = Math.sqrt(1 + a - e - k) * 2; q = [s / 4, (b + d) / s, (c + g) / s, (h - f) / s]; } else if (e > k) { const s = Math.sqrt(1 + e - a - k) * 2; q = [(b + d) / s, s / 4, (f + h) / s, (c - g) / s]; } else { const s = Math.sqrt(1 + k - a - e) * 2; q = [(c + g) / s, (f + h) / s, s / 4, (d - b) / s]; }
        q = [q[0], q[2], -q[1], q[3]]; if (q[0] * last[0] + q[1] * last[1] + q[2] * last[2] + q[3] * last[3] < 0) q = q.map((v) => -v); last = q; turns.set(q, i * 4); places.set([m[9] / 1000, m[11] / 1000, -m[10] / 1000], i * 3);
      });
      for (const [path, data, type] of [['rotation', turns, 'VEC4'], ['translation', places, 'VEC3']]) { samplers.push({ input, output: put(data, type, steps, {}), interpolation: 'LINEAR' }); channels.push({ sampler: samplers.length - 1, target: { node, path } }); }
    });
    animations.push({ name: 'Movement', channels, samplers });
  }
  const json = { asset: { version: '2.0', generator: 'Xroga' }, scene: 0, scenes: [{ name: model.name, nodes: nodes.map((_, i) => i) }], nodes, meshes, materials, accessors, bufferViews: views, buffers: [{ byteLength: at }], ...(animations.length ? { animations } : {}) };
  let text = new TextEncoder().encode(JSON.stringify(json)); if (text.length % 4) text = joinedBytes([text, new Uint8Array(4 - text.length % 4).fill(32)]);
  return joinedBytes([bytesOf(Uint32Array.of(0x46546c67, 2, 28 + text.length + at, text.length, 0x4e4f534a)), text, bytesOf(Uint32Array.of(at, 0x004e4942)), ...blocks]);
}

/** STL for 3D printing: millimetres, z up, no colours. */
function toStlFile(model) {
  const count = model.parts.reduce((sum, part) => sum + part.index.length / 3, 0), out = new DataView(new ArrayBuffer(84 + count * 50)); let at = 84; out.setUint32(80, count, true);
  for (const { positions: p, index } of model.parts) for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3], u = [0, 1, 2].map((k) => p[b + k] - p[a + k]), v = [0, 1, 2].map((k) => p[c + k] - p[a + k]), n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n) || 1;
    for (let k = 0; k < 3; k++) { out.setFloat32(at + k * 4, n[k] / l, true); out.setFloat32(at + 12 + k * 4, p[a + k], true); out.setFloat32(at + 24 + k * 4, p[b + k], true); out.setFloat32(at + 36 + k * 4, p[c + k], true); } at += 50;
  }
  return new Uint8Array(out.buffer);
}

/** OBJ with each part by name. */
function toObjFile(model) {
  const lines = ['# Made with Xroga. Millimetres, z up.']; let from = 1; const n = (v) => +v.toFixed(4);
  for (const { id, positions: p, normals, index, uv } of model.parts.map(unwrapped)) {
    for (let i = 0; i < uv.length; i += 2) lines.push(`vt ${+uv[i].toFixed(5)} ${+uv[i + 1].toFixed(5)}`);
    lines.push(`o ${id.replace(/\s+/g, '_')}`); for (let i = 0; i < p.length; i += 3) lines.push(`v ${n(p[i])} ${n(p[i + 1])} ${n(p[i + 2])}`); for (let i = 0; i < p.length; i += 3) lines.push(`vn ${n(normals[i])} ${n(normals[i + 1])} ${n(normals[i + 2])}`);
    for (let t = 0; t < index.length; t += 3) lines.push('f ' + [0, 1, 2].map((k) => `${index[t + k] + from}/${index[t + k] + from}/${index[t + k] + from}`).join(' ')); from += p.length / 3;
  }
  return new TextEncoder().encode(lines.join('\n') + '\n');
}

/** Files in one ZIP, not squeezed. Some programs read them in place and want each to start at a round number of bytes. */
function zipped(files, round = 1) {
  const table = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; }), out = [], list = []; let at = 0;
  for (const [name, data] of files) {
    let crc = 0xffffffff; for (let i = 0; i < data.length; i++) crc = table[(crc ^ data[i]) & 255] ^ (crc >>> 8); crc = (crc ^ 0xffffffff) >>> 0;
    const title = new TextEncoder().encode(name), short = (round - (at + 30 + title.length) % round) % round, gap = new Uint8Array(short && short < 4 ? short + round : short); if (gap.length) { gap[0] = 0x86; gap[1] = 0x19; gap[2] = (gap.length - 4) & 255; gap[3] = (gap.length - 4) >> 8; }
    const head = (sign, more) => { const v = new DataView(new ArrayBuffer(sign === 0x04034b50 ? 30 : 46)); let o = 0; const w = (n, x) => { if (n === 2) v.setUint16(o, x, true); else v.setUint32(o, x, true); o += n; }; w(4, sign); if (more !== undefined) w(2, 20); w(2, 20); w(2, 0x800); w(2, 0); w(2, 0); w(2, 0x21); w(4, crc); w(4, data.length); w(4, data.length); w(2, title.length); w(2, more === undefined ? gap.length : 0); if (more !== undefined) { w(2, 0); w(2, 0); w(2, 0); w(4, 0); w(4, more); } return new Uint8Array(v.buffer); };
    out.push(head(0x04034b50), title, gap, data); list.push(head(0x02014b50, at), title); at += 30 + title.length + gap.length + data.length;
  }
  const size = list.reduce((sum, b) => sum + b.length, 0), end = new DataView(new ArrayBuffer(22)); end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, at, true);
  return joinedBytes([...out, ...list, new Uint8Array(end.buffer)]);
}
/** 3MF for 3D printing: each part its own body with its colour. */
function to3mfFile(model) {
  const safe = (v) => v.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]), n = (v) => +v.toFixed(4), colors = [...new Set(model.parts.map((p) => p.color))];
  const objects = model.parts.map((part, i) => {
    // Corners that are only apart for the light are one corner to a printer.
    const known = new Map(), same = [], p = part.positions, points = []; for (let k = 0; k < p.length; k += 3) { const key = `${n(p[k])}" y="${n(p[k + 1])}" z="${n(p[k + 2])}`; if (!known.has(key)) known.set(key, points.push(`<vertex x="${key}"/>`) - 1); same.push(known.get(key)); }
    const faces = []; for (let t = 0; t < part.index.length; t += 3) { const [a, b, c] = [same[part.index[t]], same[part.index[t + 1]], same[part.index[t + 2]]]; if (a !== b && b !== c && a !== c) faces.push(`<triangle v1="${a}" v2="${b}" v3="${c}"/>`); }
    return `<object id="${i + 2}" type="model" name="${safe(part.id)}" pid="1" pindex="${colors.indexOf(part.color)}"><mesh><vertices>${points.join('')}</vertices><triangles>${faces.join('')}</triangles></mesh></object>`;
  });
  const whole = model.parts.length + 2, xml = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Title">${safe(model.name)}</metadata><metadata name="Application">Xroga</metadata><resources><basematerials id="1">${colors.map((c) => `<base name="${c}" displaycolor="${c.toUpperCase()}"/>`).join('')}</basematerials>${objects.join('')}<object id="${whole}" type="model" name="${safe(model.name)}"><components>${model.parts.map((_, i) => `<component objectid="${i + 2}"/>`).join('')}</components></object></resources><build><item objectid="${whole}"/></build></model>`, text = (v) => new TextEncoder().encode(v);
  return zipped([['[Content_Types].xml', text('<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>')], ['_rels/.rels', text('<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>')], ['3D/3dmodel.model', text(xml)]]);
}

/** USDZ for iPhone, iPad and Apple's programs: metres, y up, with materials and movement. */
function toUsdzFile(model) {
  const n = (v) => +v.toFixed(5), light = (hex) => [1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return n(v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); });
  const up = (list, scale) => { const out = []; for (let i = 0; i < list.length; i += 3) out.push(`(${n(list[i] * scale)}, ${n(list[i + 2] * scale)}, ${n(-list[i + 1] * scale)})`); return out.join(', '); };
  const text = (v) => '"' + v.replace(/[\\"]/g, '\\$&').replace(/[\r\n]+/g, ' ') + '"', long = lengthOf(model), frames = long ? Math.min(600, Math.max(2, Math.ceil(long * 24) + 1)) : 0, out = [], looks = new Map(), looked = [];
  out.push(`#usda 1.0\n(\n    customLayerData = {\n        string creator = "Xroga"\n    }\n    defaultPrim = "Root"\n    metersPerUnit = 1\n    upAxis = "Y"\n${frames ? `    startTimeCode = 0\n    endTimeCode = ${frames - 1}\n    timeCodesPerSecond = ${n((frames - 1) / long)}\n    framesPerSecond = ${n((frames - 1) / long)}\n` : ''})\n\ndef Xform "Root" (\n    assetInfo = {\n        string name = ${text(model.name)}\n    }\n    kind = "component"\n)\n{\n`);
  model.parts.map(unwrapped).forEach((part, i) => {
    const key = `${part.material}|${part.color}|${part.colors ? 1 : 0}`; if (!looks.has(key)) { looks.set(key, looks.size); looked.push(part); }
    // Written the way this format counts: each row says where one direction goes, and the last one the place.
    const place = (time) => { const [a, b, c, d, e, f, g, h, k, x, y, z] = placeOf(model, part.id, time), row = (...v) => `(${v.map(n).join(', ')})`; return `(${row(a, g, -d, 0)}, ${row(c, k, -f, 0)}, ${row(-b, -h, e, 0)}, ${row(x / 1000, z / 1000, -y / 1000, 1)})`; };
    const moves = frames && model.moves.some((move) => move.parts.includes(part.id)), count = part.index.length / 3;
    out.push(`    def Xform "Part_${i + 1}" (\n        displayName = ${text(part.id)}\n    )\n    {\n`);
    if (moves) out.push(`        matrix4d xformOp:transform.timeSamples = {\n${Array.from({ length: frames }, (_, f) => `            ${f}: ${place(f === frames - 1 ? long - 1e-6 : long * f / (frames - 1))},\n`).join('')}        }\n        uniform token[] xformOpOrder = ["xformOp:transform"]\n`);
    out.push(`        def Mesh "Surface" (\n            prepend apiSchemas = ["MaterialBindingAPI"]\n        )\n        {\n            uniform bool doubleSided = 1\n            int[] faceVertexCounts = [`, new Array(count).fill(3).join(', '), ']\n            int[] faceVertexIndices = [', Array.from(part.index).join(', '), ']\n            point3f[] points = [', up(part.positions, 0.001), ']\n            normal3f[] normals = [', up(part.normals, 1), '] (\n                interpolation = "vertex"\n            )\n');
    const flat = []; for (let c = 0; c < part.uv.length; c += 2) flat.push(`(${n(part.uv[c])}, ${n(part.uv[c + 1])})`); out.push('            texCoord2f[] primvars:st = [', flat.join(', '), '] (\n                interpolation = "vertex"\n            )\n');
    if (part.colors) { const own = []; for (let c = 0; c < part.colors.length; c += 4) own.push(`(${n(part.colors[c] / 255)}, ${n(part.colors[c + 1] / 255)}, ${n(part.colors[c + 2] / 255)})`); out.push('            color3f[] primvars:displayColor = [', own.join(', '), '] (\n                interpolation = "vertex"\n            )\n'); }
    out.push(`            uniform token subdivisionScheme = "none"\n            rel material:binding = </Root/Looks/Look_${looks.get(key) + 1}>\n        }\n    }\n`);
  });
  out.push('    def Scope "Looks"\n    {\n');
  looked.forEach((part, i) => {
    const color = `(${light(part.color).join(', ')})`, at = `/Root/Looks/Look_${i + 1}`;
    out.push(`        def Material "Look_${i + 1}"\n        {\n            token outputs:surface.connect = <${at}/Surface.outputs:surface>\n            def Shader "Surface"\n            {\n                uniform token info:id = "UsdPreviewSurface"\n                color3f inputs:diffuseColor${part.colors ? `.connect = <${at}/Colors.outputs:result>` : ` = ${color}`}\n${part.glow ? `                color3f inputs:emissiveColor = ${color}\n` : ''}                float inputs:metallic = ${n(part.metal)}\n                float inputs:roughness = ${n(part.rough)}\n                float inputs:opacity = ${n(part.cover)}\n                token outputs:surface\n            }\n${part.colors ? `            def Shader "Colors"\n            {\n                uniform token info:id = "UsdPrimvarReader_float3"\n                string inputs:varname = "displayColor"\n                float3 inputs:fallback = ${color}\n                float3 outputs:result\n            }\n` : ''}        }\n`);
  });
  out.push('    }\n}\n');
  const code = new TextEncoder();
  return zipped([['model.usda', joinedBytes(out.map((one) => code.encode(one)))]], 64);
}

/* The part of xroga-shape that joins the 3D engine (model3d/shape.js) to a page and to three.js. */

/** Words as a drawing, so text can be a shape. */
function drawLetters(text, look) {
  const canvas = document.createElement('canvas'), c = canvas.getContext('2d', { willReadFrequently: true }), lines = text.split('\n').slice(0, 12); let size = 170;
  const set = () => { c.font = `${look.italic ? 'italic ' : ''}${look.bold ? 800 : 500} ${size}px ${look.font ? `"${look.font.replace(/["\\]/g, '')}", ` : ''}system-ui, "Segoe UI", "Noto Sans", sans-serif`; }; set();
  const wide = Math.max(1, ...lines.map((line) => c.measureText(line).width)); if (wide > 3600) { size *= 3600 / wide; set(); }
  const w = canvas.width = Math.ceil(Math.min(wide, 3600) + size * 0.5), h = canvas.height = Math.ceil(size * 1.25 * lines.length + size * 0.6); set(); c.fillStyle = '#fff'; c.textAlign = 'center'; lines.forEach((line, i) => c.fillText(line, w / 2, size * (1.1 + i * 1.25)));
  const line = c.measureText('H').actualBoundingBoxAscent || size * 0.72, data = c.getImageData(0, 0, w, h).data; return { data: Uint8Array.from({ length: w * h }, (_, i) => data[i * 4 + 3]), w, h, line };
}
/** The model of a plan. detail 0.5 is quick enough while a measure is being dragged, 1 is for showing and saving. */
function makeShape(plan, detail) { return buildShape(plan, { letters: drawLetters }, detail); }

/** The model as a three.js group in metres with y up, each part a mesh by its id. Pass the THREE the app imports. */
function toThree(THREE, model) {
  const group = new THREE.Group(), inner = new THREE.Group(); inner.scale.setScalar(0.001); inner.rotation.x = -Math.PI / 2; group.add(inner); group.name = model.name;
  for (const part of model.parts) {
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.BufferAttribute(part.positions, 3)); geometry.setAttribute('normal', new THREE.BufferAttribute(part.normals, 3)); geometry.setIndex(new THREE.BufferAttribute(part.index, 1));
    if (part.colors) geometry.setAttribute('color', new THREE.BufferAttribute(Float32Array.from({ length: part.positions.length }, (_, i) => Math.pow(part.colors[Math.floor(i / 3) * 4 + i % 3] / 255, 2.2)), 3));
    const color = part.colors ? '#ffffff' : part.color, material = new THREE.MeshPhysicalMaterial({ color, metalness: part.metal, roughness: part.rough, vertexColors: Boolean(part.colors), ...(part.cover < 1 ? { transparent: true, opacity: part.cover, depthWrite: false } : {}), ...(part.glow ? { emissive: color, emissiveIntensity: 1 } : {}) });
    const mesh = new THREE.Mesh(geometry, material); mesh.name = part.id; mesh.castShadow = part.cover === 1; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; inner.add(mesh);
  }
  return group;
}
/** Puts the parts where the plan's moves have them at a time in seconds; lengthOf(model) is how long they take. */
function moveTo(group, model, seconds) {
  if (!lengthOf(model)) return;
  for (const mesh of group.children[0].children) { const m = placeOf(model, mesh.name, seconds); mesh.matrix.set(m[0], m[1], m[2], m[9], m[3], m[4], m[5], m[10], m[6], m[7], m[8], m[11], 0, 0, 0, 1); mesh.matrixWorldNeedsUpdate = true; }
}
/** Saves bytes such as toStlFile(model) under a name. */
function saveFile(bytes, name) { const link = document.createElement('a'), url = URL.createObjectURL(new Blob([bytes])); link.href = url; link.download = name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 10000); }
window.xrogaShape = { makeShape, toThree, moveTo, saveFile, lengthOf, toGlbFile, toStlFile, toObjFile, to3mfFile };
})();
