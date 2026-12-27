/**
 * Original high-detail road cars drawn entirely in code: lofted body panels with creases and panel gaps, clearcoat
 * paint, glass with a fitted cabin behind it, lamps under lenses, mirrors, lined wheel wells, multi-spoke wheels over
 * drilled discs, treaded tyres, a contact shadow, three levels of detail, steering, brake lamps and dents.
 * const car = supercar(THREE, { kind: 'supercar', colour: '#b3121f' }); scene.add(car);
 * Faces +z, stands on y 0, and the driver sits on +x. The paint is only as good as what it reflects: give the scene an
 * environment, or pass renderer and the car brings its own evening sky to mirror.
 */

const SUPERCARS = {
  supercar: 'low mid engined two seat supercar', gt: 'long nose fastback grand tourer', rally: 'turbo rally hatchback with wing and arches',
  pickup: 'double wheeled-arch pickup truck with an open bed', classic: '1960s style coupe with chrome and whitewall tyres',
};

/* Each line is [z, value] from tail to nose. belt is the shoulder crease, crown the wing tops, mid the centre line,
 * lift how far the glasshouse stands above the centre line. */
const SC_SPEC = {
  supercar: {
    tail: -2.22, nose: 2.3, radius: 0.35, axles: [1.42, -1.36], track: 0.84, tyre: [0.27, 0.34], flare: 0.012, paint: '#b3121f',
    floor: [[-2.22, 0.36], [-1.85, 0.2], [-1.3, 0.16], [1.4, 0.14], [2.3, 0.14]],
    width: [[-2.22, 0.93], [-1.9, 0.985], [-1.36, 1.0], [-0.55, 0.955], [0.35, 0.945], [1.42, 0.98], [1.95, 0.93], [2.3, 0.73]],
    belt: [[-2.22, 0.81], [-1.9, 0.855], [-1.36, 0.87], [-0.55, 0.815], [0.45, 0.765], [1.42, 0.8], [1.95, 0.585], [2.16, 0.49], [2.3, 0.36]],
    crown: [[-2.22, 0.86], [-1.9, 0.94], [-1.36, 0.98], [-0.5, 0.91], [0.5, 0.8], [1.42, 0.87], [1.95, 0.665], [2.16, 0.545], [2.3, 0.39]],
    mid: [[-2.22, 0.86], [-1.5, 0.92], [-0.4, 0.89], [0.7, 0.75], [1.4, 0.68], [1.95, 0.54], [2.16, 0.47], [2.3, 0.39]],
    cab: { from: -1.5, to: 1.18, header: 0.18, back: -0.48, side: [-0.66, 1.05], pillars: [], wide: [[-1.5, 0.42], [-0.8, 0.66], [0, 0.74], [0.7, 0.72], [1.18, 0.6]], lift: [[-1.5, 0], [-0.9, 0.18], [-0.3, 0.3], [0.15, 0.33], [0.7, 0.19], [1.18, 0]] },
    seats: [-0.22], sweep: [0.34, 0.12], bulge: [0.03, 0.02],
    head: 'blade', tail_: 'bar', front: 'intakes', scallop: { z: -0.5, long: 0.42, deep: 0.12 }, exhaust: 'centre', diffuser: true, louvres: true, lip: true, spokes: [10, 'split'],
  },
  gt: {
    tail: -2.3, nose: 2.45, radius: 0.36, axles: [1.55, -1.32], track: 0.83, tyre: [0.27, 0.31], flare: 0.018, paint: '#123a63',
    floor: [[-2.3, 0.38], [-1.9, 0.23], [-1.3, 0.18], [1.5, 0.17], [2.45, 0.18]],
    width: [[-2.3, 0.84], [-1.9, 0.95], [-1.32, 0.99], [-0.4, 0.93], [0.6, 0.93], [1.55, 0.96], [2.1, 0.91], [2.45, 0.74]],
    belt: [[-2.3, 0.82], [-1.9, 0.9], [-1.32, 0.92], [-0.3, 0.86], [0.7, 0.83], [1.55, 0.83], [2.1, 0.69], [2.45, 0.5]],
    crown: [[-2.3, 0.87], [-1.9, 0.96], [-1.32, 1.0], [-0.3, 0.94], [0.7, 0.93], [1.55, 0.92], [2.1, 0.77], [2.45, 0.54]],
    mid: [[-2.3, 0.9], [-1.9, 0.95], [-1.0, 0.95], [0.7, 0.92], [1.55, 0.87], [2.1, 0.74], [2.45, 0.55]],
    cab: { from: -2.0, to: 0.82, header: -0.15, back: -0.85, side: [-1.25, 0.72], pillars: [-0.55], wide: [[-2.0, 0.5], [-1.2, 0.68], [-0.4, 0.75], [0.3, 0.75], [0.82, 0.68]], lift: [[-2.0, 0], [-1.35, 0.23], [-0.75, 0.37], [-0.2, 0.39], [0.35, 0.22], [0.82, 0]] },
    seats: [-0.55, -1.15], sweep: [0.26, 0.14], bulge: [0.07, 0.04],
    head: 'blade', tail_: 'bar', front: 'grille', scallop: { z: 0.95, long: 0.34, deep: 0.045 }, exhaust: 'sides', diffuser: true, spokes: [7, 'twin'],
  },
  rally: {
    tail: -2.0, nose: 2.1, radius: 0.345, axles: [1.32, -1.24], track: 0.8, tyre: [0.26, 0.26], flare: 0.06, paint: '#e8eaed', accent: '#1356d0', rim: '#e2e2de',
    floor: [[-2.0, 0.34], [-1.7, 0.25], [1.7, 0.21], [2.1, 0.22]],
    width: [[-2.0, 0.83], [-1.6, 0.91], [-1.24, 0.93], [-0.4, 0.89], [0.5, 0.89], [1.32, 0.93], [1.8, 0.89], [2.1, 0.76]],
    belt: [[-2.0, 0.93], [-1.24, 0.95], [0, 0.89], [0.9, 0.87], [1.32, 0.83], [1.8, 0.74], [2.1, 0.6]],
    crown: [[-2.0, 0.98], [-1.24, 1.02], [0, 0.96], [0.9, 0.95], [1.32, 0.91], [1.8, 0.81], [2.1, 0.64]],
    mid: [[-2.0, 0.98], [-1.0, 1.0], [0.3, 0.97], [1.0, 0.94], [1.32, 0.9], [1.8, 0.81], [2.1, 0.65]],
    cab: { from: -1.97, to: 1.02, header: 0.22, back: -1.55, side: [-1.5, 0.92], pillars: [-0.42], wide: [[-1.97, 0.66], [-1.5, 0.74], [0, 0.76], [1.02, 0.7]], lift: [[-1.97, 0], [-1.8, 0.3], [-1.55, 0.47], [-0.6, 0.52], [0.2, 0.49], [1.02, 0]] },
    seats: [-0.12, -0.95], sweep: [0.2, 0.08], bulge: [0.05, 0.03],
    head: 'blade', tail_: 'stacks', front: 'grille', exhaust: 'one', diffuser: true, wing: true, scoop: true, pod: true, flaps: true, stripes: true, arches: true, spokes: [8, 'split'],
  },
  pickup: {
    tail: -2.65, nose: 2.6, radius: 0.43, axles: [1.72, -1.6], track: 0.86, tyre: [0.31, 0.31], flare: 0.05, paint: '#4a5560', rim: '#2b2e33',
    floor: [[-2.65, 0.56], [-2.3, 0.45], [2.2, 0.42], [2.6, 0.48]],
    width: [[-2.65, 0.97], [-1.6, 1.02], [-0.5, 0.98], [0.9, 0.98], [1.72, 1.02], [2.3, 0.99], [2.6, 0.9]],
    belt: [[-2.65, 1.14], [-0.6, 1.14], [0.8, 1.12], [1.72, 1.09], [2.3, 1.02], [2.6, 0.93]],
    crown: [[-2.65, 1.18], [-0.6, 1.19], [0.8, 1.2], [1.72, 1.19], [2.3, 1.12], [2.6, 1.0]],
    mid: [[-2.65, 1.18], [-0.6, 1.19], [0.8, 1.21], [1.72, 1.22], [2.3, 1.14], [2.6, 1.02]],
    cab: { from: -0.7, to: 1.38, header: 0.6, back: -0.52, side: [-0.55, 1.28], pillars: [0.18], wide: [[-0.7, 0.8], [0, 0.82], [0.9, 0.82], [1.38, 0.76]], lift: [[-0.7, 0], [-0.62, 0.55], [-0.45, 0.66], [0.55, 0.66], [0.78, 0.56], [1.38, 0]] },
    seats: [0.5, -0.2], sweep: [0.16, 0.05], bulge: [0.03, 0.01], bed: [-2.5, -0.8],
    head: 'blade', tail_: 'stacks', front: 'truck', exhaust: 'side1', arches: true, steps: true, spokes: [6, 'twin'],
  },
  classic: {
    tail: -2.3, nose: 2.25, radius: 0.34, axles: [1.38, -1.28], track: 0.76, tyre: [0.2, 0.2], flare: 0.014, paint: '#1f5f4e', rim: '#c9ccd1', whitewall: true,
    floor: [[-2.3, 0.42], [-1.9, 0.27], [-1.3, 0.22], [1.4, 0.22], [2.25, 0.34]],
    width: [[-2.3, 0.62], [-1.85, 0.82], [-1.28, 0.88], [-0.3, 0.85], [0.6, 0.84], [1.38, 0.87], [1.9, 0.82], [2.25, 0.66]],
    belt: [[-2.3, 0.66], [-1.85, 0.82], [-1.28, 0.87], [-0.3, 0.83], [0.7, 0.84], [1.38, 0.85], [1.9, 0.8], [2.25, 0.68]],
    crown: [[-2.3, 0.72], [-1.85, 0.92], [-1.28, 0.99], [-0.3, 0.91], [0.7, 0.93], [1.38, 0.95], [1.9, 0.9], [2.25, 0.76]],
    mid: [[-2.3, 0.7], [-1.85, 0.85], [-1.0, 0.9], [0.7, 0.91], [1.38, 0.88], [1.9, 0.84], [2.25, 0.72]],
    cab: { from: -1.45, to: 0.82, header: 0.18, back: -0.66, side: [-0.86, 0.72], pillars: [-0.3], wide: [[-1.45, 0.52], [-0.8, 0.66], [0, 0.69], [0.82, 0.66]], lift: [[-1.45, 0], [-1.0, 0.27], [-0.55, 0.46], [0.15, 0.46], [0.45, 0.33], [0.82, 0]] },
    seats: [-0.25], sweep: [0.2, 0.2], bulge: [0.09, 0.08],
    head: 'round', tail_: 'round', front: 'chrome', exhaust: 'sides', chrome: true, spokes: [24, 'wire'],
  },
};

const scClamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const scSmooth = (a, b, v) => { const t = scClamp((v - a) / (b - a || 1), 0, 1); return t * t * (3 - 2 * t); };
const scMix = (a, b, t) => a + (b - a) * t;

/* A smooth line through [x, y] points that never overshoots them. */
function scCurve(points) {
  const n = points.length, d = [], m = [];
  for (let i = 0; i < n - 1; i += 1) d.push((points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0]));
  for (let i = 0; i < n; i += 1) {
    const a = d[i - 1] ?? d[i], b = d[i] ?? d[i - 1];
    m.push(a * b <= 0 ? 0 : (2 * a * b) / (a + b));
  }
  return (x) => {
    if (x <= points[0][0]) return points[0][1];
    if (x >= points[n - 1][0]) return points[n - 1][1];
    let i = 0;
    while (x > points[i + 1][0]) i += 1;
    const [x0, y0] = points[i], [x1, y1] = points[i + 1], h = x1 - x0, t = (x - x0) / h, t2 = t * t, t3 = t2 * t;
    return y0 * (2 * t3 - 3 * t2 + 1) + m[i] * h * (t3 - 2 * t2 + t) + y1 * (-2 * t3 + 3 * t2) + m[i + 1] * h * (t3 - t2);
  };
}

/* The shape of one body: every surface is a function, so panel gaps, lamps and vents can be laid exactly on it. */
function scSurface(spec) {
  const floor = scCurve(spec.floor), width = scCurve(spec.width), belt = scCurve(spec.belt), crown = scCurve(spec.crown), mid = scCurve(spec.mid);
  const wide = scCurve(spec.cab.wide), lift = scCurve(spec.cab.lift), arch = spec.radius + 0.065;
  const lower = scCurve([[0, 0.91], [0.1, 0.968], [0.32, 1], [0.5, 0.99], [0.62, 0.972]]);
  const upper = scCurve([[0.62, 0.972], [0.72, 0.99], [0.84, 0.978], [1, 0.93]]);
  const bottom = (z) => {
    let y = floor(z);
    for (const a of spec.axles) if (Math.abs(z - a) < arch) y = Math.max(y, spec.radius + Math.sqrt(arch * arch - (z - a) ** 2));
    return Math.min(y, belt(z) - 0.025);
  };
  const side = (z, y) => {
    const low = floor(z), top = belt(z), t = scClamp((y - low) / (top - low), 0, 1);
    // Towards nose and tail the flank is too shallow to carry its curves, so it flattens.
    const flat = Math.max(scSmooth(spec.nose - 0.55, spec.nose - 0.05, z), scSmooth(spec.tail + 0.45, spec.tail, z));
    let x = width(z) * scMix(t < 0.62 ? lower(t) : upper(t), 0.965, flat * 0.85);
    let flare = 0;
    for (const a of spec.axles) { const r = Math.hypot(z - a, y - spec.radius); flare = Math.max(flare, Math.exp(-(((r - arch - 0.04) / 0.085) ** 2))); }
    x += spec.flare * flare * (1 - scSmooth(0.86, 1, t)) * (1 - flat);
    const cut = spec.scallop;
    if (cut) {
      // An air channel: shallow at the front, deepening to a sharp back edge.
      const u = (z - cut.z + cut.long) / (cut.long * 2);
      const along = u <= 0 || u >= 1 ? 0 : (1 - u) ** 0.6 * scSmooth(0, 0.14, u);
      x -= cut.deep * along * scSmooth(0.16, 0.4, t) * (1 - scSmooth(0.72, 0.9, t));
    }
    return [x, y, z];
  };
  const spine = (z) => {
    const xs = width(z) * 0.93, ys = belt(z), yf = crown(z), yc = mid(z);
    return [[xs, ys], [xs * 0.93, ys + (yf - ys) * 0.62 + 0.012], [xs * 0.72, yf], [xs * 0.42, scMix(yf, yc, 0.75)], [0, yc]];
  };
  /* Across the top from the shoulder (s 0) to the centre line (s 1). */
  const top = (z, s) => {
    const p = spine(z), k = scClamp(s, 0, 1) * 4, i = Math.min(3, Math.floor(k)), t = k - i;
    const at = (j) => p[j] || (j < 0 ? [p[0][0] + 0.005, p[0][1] - 0.03] : [-p[3][0], p[3][1]]);
    const a = at(i - 1), b = at(i), c = at(i + 1), d = at(i + 2);
    const run = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
    return [Math.max(0, run(0)), run(1), z];
  };
  const reach = (z, x) => { let a = 0, b = 1; for (let i = 0; i < 24; i += 1) { const m = (a + b) / 2; if (top(z, m)[0] > x) a = m; else b = m; } return (a + b) / 2; };
  const deck = (z, x) => top(z, reach(z, x))[1];
  /* The glasshouse: side (from the sill of the glass up to the roof rail, v 0..1) and roof (rail to centre, v 0..1). */
  const rail = (z) => {
    const w = Math.min(wide(z), width(z) * 0.9), l = Math.max(0, lift(z)), x = w - (w * 0.24) * scClamp(l / 0.34, 0, 1);
    return { w, l, x };
  };
  const glassSide = (z, v) => {
    const { w, l, x } = rail(z), a = deck(z, w), b = deck(z, x) + l * 0.85;
    return [scMix(w, x, v) + Math.sin(v * Math.PI) * 0.018 * scClamp(l * 3, 0, 1), scMix(a, b, v), z];
  };
  const glassTop = (z, v) => {
    const { l, x } = rail(z), at = x * (1 - v), k = 1 - v;
    return [at, deck(z, at) + l * (1 - 0.15 * k ** 2.4), z];
  };
  return { floor, width, belt, crown, mid, bottom, side, top, reach, deck, rail, glassSide, glassTop, arch };
}

/* Collects indexed geometry by the material it wears. */
function scBin(THREE, warp) {
  const bins = new Map();
  const give = (name, position, index) => {
    if (!bins.has(name)) bins.set(name, { p: [], n: [], i: [] });
    const bin = bins.get(name), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setIndex(index); g.computeVertexNormals();
    const n = g.attributes.normal.array, first = bin.p.length / 3;
    for (let k = 0; k < position.length; k += 3) {
      // The two halves of the car meet smoothly on the centre line.
      if (Math.abs(position[k]) < 1e-4 && Math.hypot(n[k + 1], n[k + 2]) > 0.2) { const l = Math.hypot(n[k + 1], n[k + 2]); n[k] = 0; n[k + 1] /= l; n[k + 2] /= l; }
    }
    for (let k = 0; k < position.length; k += 1) { bin.p.push(position[k]); bin.n.push(n[k]); }
    for (const k of index) bin.i.push(first + k);
  };
  /* A grid over fn(u, v), u and v in 0..1 (or the given samples). out: the way its front should face. pick names the
   * material of each cell, or null to leave a hole. both: also its mirror image on the other side. */
  const sheet = (name, fn, us, vs, { out, pick, both = true } = {}) => {
    const U = Array.isArray(us) ? us : Array.from({ length: us + 1 }, (_, i) => i / us);
    const V = Array.isArray(vs) ? vs : Array.from({ length: vs + 1 }, (_, i) => i / vs);
    const pts = [];
    for (const u of U) for (const v of V) pts.push(fn(u, v));
    const w = V.length, cells = new Map();
    let sum = 0;
    for (let a = 0; a < U.length - 1; a += 1) for (let b = 0; b < w - 1; b += 1) {
      const k = a * w + b, quad = [k, k + w, k + w + 1, k + 1];
      const wear = pick ? pick((U[a] + U[a + 1]) / 2, (V[b] + V[b + 1]) / 2) : name;
      if (!wear) continue;
      const [p0, p1, p2, p3] = quad.map((q) => pts[q]);
      const ax = p2[0] - p0[0], ay = p2[1] - p0[1], az = p2[2] - p0[2], bx = p3[0] - p1[0], by = p3[1] - p1[1], bz = p3[2] - p1[2];
      const n = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
      const c = [(p0[0] + p2[0]) / 2, (p0[1] + p2[1]) / 2, (p0[2] + p2[2]) / 2];
      const way = typeof out === 'function' ? out(c) : out || [c[0], c[1] - 0.55, 0];
      sum += n[0] * way[0] + n[1] * way[1] + n[2] * way[2];
      if (!cells.has(wear)) cells.set(wear, []);
      cells.get(wear).push(quad);
    }
    for (const [wear, quads] of cells) {
      for (const mirror of both ? [1, -1] : [1]) {
        const position = [], index = [], seen = new Map(), flip = (sum < 0) !== (mirror < 0);
        const use = (q) => {
          if (!seen.has(q)) { const [x, y, z] = pts[q]; const at = warp(x * mirror, y, z); seen.set(q, position.length / 3); position.push(at[0], at[1], at[2]); }
          return seen.get(q);
        };
        for (const q of quads) {
          const [a, b, c, d] = q.map(use);
          if (flip) index.push(a, c, b, a, d, c); else index.push(a, b, c, a, c, d);
        }
        give(wear, position, index);
      }
    }
  };
  /* A ready-made shape set down at a place. */
  const place = new THREE.Object3D();
  const put = (name, geometry, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => {
    const g = geometry.clone();
    place.position.set(x, y, z); place.rotation.set(rx, ry, rz); place.scale.set(sx, sy, sz); place.updateMatrix(); g.applyMatrix4(place.matrix);
    if (!bins.has(name)) bins.set(name, { p: [], n: [], i: [] });
    const bin = bins.get(name), first = bin.p.length / 3, p = g.attributes.position, n = g.attributes.normal;
    for (let k = 0; k < p.count; k += 1) { bin.p.push(p.getX(k), p.getY(k), p.getZ(k)); bin.n.push(n.getX(k), n.getY(k), n.getZ(k)); }
    const count = g.index ? g.index.count : p.count, mirrored = sx * sy * sz < 0;
    for (let k = 0; k < count; k += 3) {
      const [a, b, c] = [0, 1, 2].map((j) => first + (g.index ? g.index.getX(k + j) : k + j));
      bin.i.push(a, mirrored ? c : b, mirrored ? b : c);
    }
    g.dispose();
    if (geometry.userData.once) geometry.dispose();
  };
  /* Vertices of separate panels that share a place share their shading where the panels nearly agree; how nearly is
   * asked of soften(z), so creases stay sharp on the flanks and roll over softly at nose and tail. */
  const weld = (bin, soften) => {
    const at = new Map();
    for (let k = 0; k < bin.p.length; k += 3) {
      const key = Math.round(bin.p[k] * 500) + ',' + Math.round(bin.p[k + 1] * 500) + ',' + Math.round(bin.p[k + 2] * 500);
      if (!at.has(key)) at.set(key, []);
      at.get(key).push(k);
    }
    const n = bin.n.slice();
    for (const same of at.values()) {
      if (same.length < 2) continue;
      for (const k of same) {
        const limit = soften(bin.p[k + 2]);
        let x = 0, y = 0, z = 0;
        for (const j of same) if (n[k] * n[j] + n[k + 1] * n[j + 1] + n[k + 2] * n[j + 2] > limit) { x += n[j]; y += n[j + 1]; z += n[j + 2]; }
        const l = Math.hypot(x, y, z) || 1;
        bin.n[k] = x / l; bin.n[k + 1] = y / l; bin.n[k + 2] = z / l;
      }
    }
  };
  const done = (soften) => [...bins].map(([name, bin]) => {
    if (soften && name === 'paint') weld(bin, soften);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(bin.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(bin.n, 3));
    g.setIndex(bin.i); g.computeBoundingSphere();
    return [name, g];
  });
  return { sheet, put, done };
}

/* A box with rounded edges. */
function scSoftBox(THREE, x, y, z, r = 0.03, segments = 3) {
  const radius = Math.min(r, x / 2 - 0.002, y / 2 - 0.002, z / 2 - 0.002), shape = new THREE.Shape(), w = x / 2 - radius, h = y / 2 - radius;
  shape.absarc(w, h, radius, 0, Math.PI / 2); shape.absarc(-w, h, radius, Math.PI / 2, Math.PI); shape.absarc(-w, -h, radius, Math.PI, Math.PI * 1.5); shape.absarc(w, -h, radius, Math.PI * 1.5, Math.PI * 2);
  const g = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.001, z - radius * 2), bevelEnabled: true, bevelThickness: radius, bevelSize: radius * 0.999, bevelOffset: -radius * 0.999, bevelSegments: segments, curveSegments: segments + 1 });
  g.translate(0, 0, -(z - radius * 2) / 2);
  g.userData.once = true;
  return g;
}

const scOnce = (g) => { g.userData.once = true; return g; };

/* Everything of the car that does not turn, at a level of detail (1 full, 0.5 middle, 0.25 far). */
function scBody(THREE, spec, detail) {
  const S = scSurface(spec), { tail, nose, cab } = spec, fine = detail === 1, mid_ = detail >= 0.5;
  const halfWide = Math.max(...spec.width.map(([, v]) => v));
  // Seen from above the nose and tail are rounded: the corners are drawn back.
  const warp = (x, y, z) => {
    const f = scSmooth(nose - 0.75, nose + 0.05, z), r = scSmooth(tail + 0.65, tail - 0.05, z), k = Math.min(1.15, Math.abs(x) / halfWide) ** 2.4;
    return [x, y, z - spec.sweep[0] * f * f * k + spec.sweep[1] * r * r * k];
  };
  const bin = scBin(THREE, warp), { sheet, put } = bin;
  const steps = (a, b, size) => { const n = Math.max(1, Math.ceil(Math.abs(b - a) / size)); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); };
  const zs = (() => {
    const set = new Set(steps(tail, nose, 0.045 / detail));
    for (const a of spec.axles) for (let i = 0; i <= 28 * detail; i += 1) set.add(a - S.arch * Math.cos((Math.PI * i) / (28 * detail)));
    for (const z of [cab.from, cab.to, cab.header, cab.back, ...(spec.bed || [])]) set.add(z);
    if (spec.scallop) for (const z of steps(spec.scallop.z - spec.scallop.long, spec.scallop.z + spec.scallop.long, 0.03 / detail)) set.add(z);
    return [...set].sort((a, b) => a - b).filter((z, i, all) => z >= tail && z <= nose && (!i || z - all[i - 1] > 0.004));
  })();
  const span = (u, v) => { const low = S.floor(u), split = scMix(low, S.belt(u), 0.62), from = S.bottom(u), at = Math.max(from, split); return v <= 1 ? scMix(from, at, v) : scMix(at, S.belt(u), v - 1); };

  /* Flanks, in two panels so the character line between them stays crisp. */
  const rows = Math.max(3, Math.round(16 * detail));
  sheet('paint', (z, v) => S.side(z, span(z, v)), zs, rows, { out: [1, 0, 0] });
  sheet('paint', (z, v) => S.side(z, span(z, 1 + v)), zs, Math.max(3, Math.round(10 * detail)), { out: [1, 0, 0] });
  /* Shoulders, bonnet and tail deck, opened where the cabin and the load bed are. */
  const inCab = (z) => z > cab.from + 1e-4 && z < cab.to - 1e-4;
  const inBed = (z) => spec.bed && z > spec.bed[0] - 1e-4 && z < spec.bed[1] + 1e-4;
  const across = Math.max(6, Math.round(34 * detail));
  const stop = (z) => {
    if (inBed(z)) return S.reach(z, S.width(z) * 0.93 - 0.13);
    if (z <= cab.from || z >= cab.to) return 1;
    return S.reach(z, S.rail(z).w);
  };
  const topRuns = spec.bed ? [[tail, spec.bed[0]], [spec.bed[0], spec.bed[1]], [spec.bed[1], cab.from], [cab.from, cab.to], [cab.to, nose]] : [[tail, cab.from], [cab.from, cab.to], [cab.to, nose]];
  for (const [a, b] of topRuns) {
    const run = [a, ...zs.filter((z) => z > a + 0.004 && z < b - 0.004), b], middle = (a + b) / 2;
    const cut = inBed(middle) ? (z) => S.reach(z, S.width(z) * 0.93 - 0.13) : inCab(middle) ? stop : () => 1;
    sheet('paint', (z, v) => S.top(z, v * cut(z)), run, across, { out: [0, 1, 0] });
  }

  /* Glasshouse. Cells are named paint, glass or black trim by where they fall. */
  const czs = (() => {
    const set = new Set(steps(cab.from, cab.to, 0.035 / detail));
    for (const z of [cab.header, cab.back, ...cab.side]) set.add(z);
    for (const z of cab.pillars) { set.add(z - 0.045); set.add(z + 0.045); }
    return [...set].sort((a, b) => a - b).filter((z, i, all) => !i || z - all[i - 1] > 0.004);
  })();
  const sideV = [0, 0.07, 0.3, 0.5, 0.7, 0.9, 1], topV = [0, 0.055, 0.1, ...steps(0.1, 1, 0.09 / detail).slice(1)];
  sheet('paint', (z, v) => S.glassSide(z, v), czs, sideV, {
    out: (c) => [c[0], 0.2, 0],
    pick: (z, v) => {
      if (v > 0.9 && z > cab.side[0] && z < cab.side[1]) return 'black';
      if (z < cab.side[0] || z > cab.side[1]) return 'paint';
      if (v < 0.07) return spec.chrome ? 'chrome' : 'black';
      return cab.pillars.some((at) => Math.abs(z - at) < 0.045) ? 'black' : 'glass';
    },
  });
  sheet('paint', (z, v) => S.glassTop(z, v), czs, topV, {
    out: [0, 1, 0],
    pick: (z, v) => {
      if (v < 0.055) return 'paint';
      const screen = z > cab.header, rear = z < cab.back;
      if (screen || rear) return v < 0.1 ? 'black' : 'glass';
      return 'paint';
    },
  });

  /* Closed nose and tail faces, rounded off. */
  const faces = [1, -1].map((way, index) => {
    const z = way > 0 ? nose : tail, low = S.bottom(z), ring = [];
    const edge = S.side(z, low)[0];
    for (let i = 0; i < 6; i += 1) ring.push([(edge * i) / 6, low]);
    for (let i = 0; i <= 20; i += 1) { const p = S.side(z, scMix(low, S.belt(z), i / 20)); ring.push([p[0], p[1]]); }
    for (let i = 1; i <= 24; i += 1) { const p = S.top(z, i / 24); ring.push([p[0], p[1]]); }
    const cy = (low + S.mid(z)) / 2, bulge = spec.bulge[index];
    const depth = (r) => z + way * bulge * (1 - scClamp(r, 0, 1) ** 2.6);
    const radial = [0, 0.25, 0.45, 0.62, 0.76, 0.87, 0.95, 1];
    sheet('paint', (u, r) => { const i = Math.round(u * (ring.length - 1)), [x, y] = ring[i]; return [x * r, cy + (y - cy) * r, depth(r)]; }, ring.length - 1, radial, { out: [0, 0, way] });
    // How far out from the middle of the face a point is, 1 on its edge.
    const ratio = (x, y) => {
      const dx = Math.abs(x), dy = y - cy, l = Math.hypot(dx, dy);
      if (l < 1e-5) return 0;
      let best = 2;
      for (let i = 0; i < ring.length - 1; i += 1) {
        const [ax, ay] = ring[i], ex = ring[i + 1][0] - ax, ey = ring[i + 1][1] - ay, det = -dx * ey + dy * ex;
        if (Math.abs(det) < 1e-9) continue;
        const t = (-ax * ey + (ay - cy) * ex) / det, k = (dx * (ay - cy) - dy * ax) / det;
        if (t > 0 && k >= -0.001 && k <= 1.001) best = Math.min(best, t);
      }
      return 1 / best;
    };
    return { way, z, cy, low, high: S.mid(z), wide: edge, at: (x, y, off = 0) => [x, y, depth(ratio(x, y)) + way * off] };
  });
  const [front, rear] = faces;

  /* Underside, wheel wells and the dark inside of the arches. */
  sheet('black', (z, v) => [S.side(z, S.floor(z))[0] * v * 0.97, S.floor(z) + 0.012, z], zs.filter((_, i) => i % 3 === 0 || i === zs.length - 1), 2, { out: [0, -1, 0] });
  const inner = spec.track - Math.max(...spec.tyre) / 2 - 0.08;
  for (const a of spec.axles) {
    const r = S.arch - 0.004;
    sheet('dark', (u, v) => { const t = Math.PI * u, z = a - Math.cos(t) * r, y = spec.radius + Math.sin(t) * r; return [scMix(inner, S.side(z, Math.max(y, S.floor(z)))[0] - 0.012, v), y, z]; }, Math.round(24 * detail), 2, { out: (c) => [0, spec.radius - c[1], a - c[2]] });
    sheet('dark', (u, v) => { const t = Math.PI * u; return [inner, spec.radius + Math.sin(t) * r * v - (1 - v) * 0.1, a - Math.cos(t) * r * v]; }, Math.round(24 * detail), 2, { out: [1, 0, 0] });
    // The rolled lip of the arch.
    if (mid_) {
      const lip = spec.arches ? 0.085 : 0.02, proud = spec.arches ? 0.022 : 0.004;
      sheet(spec.arches ? 'black' : 'paint', (u, v) => {
        const t = scMix(0.015, 0.985, u) * Math.PI, rr = S.arch + v * lip, z = a - Math.cos(t) * rr, y = Math.max(S.floor(z), Math.min(spec.radius + Math.sin(t) * rr, S.belt(z) - 0.01));
        const p = S.side(z, y);
        return [p[0] + proud * Math.sin(Math.PI * scClamp(v * 0.85 + 0.15, 0, 1)) + 0.002, y, z];
      }, Math.round(48 * detail), 3, { out: [1, 0, 0] });
    }
  }

  /* Lays a dark gap, a lamp or a vent on the skin, lifted a little along its normal. */
  const lift = (fn, off) => (u, v) => {
    const p = fn(u, v), a = fn(u + 0.001, v), b = fn(u - 0.001, v), c = fn(u, v + 0.001), d = fn(u, v - 0.001);
    const ux = a[0] - b[0], uy = a[1] - b[1], uz = a[2] - b[2], vx = c[0] - d[0], vy = c[1] - d[1], vz = c[2] - d[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    if (nx * p[0] + ny * (p[1] - 0.5) < 0) { nx = -nx; ny = -ny; nz = -nz; }
    return [p[0] + (nx / l) * off, p[1] + (ny / l) * off, p[2] + (nz / l) * off];
  };
  /* A narrow ribbon along a path on the skin. path(t) gives [z, other] and on turns that into a point. */
  const gap = (on, path, wide = 0.0045, name = 'gap', off = 0.0025, parts = 40) => {
    sheet(name, (u, v) => {
      const t = scClamp(u, 0, 1), [az, ay] = path(t), [bz, by] = path(Math.min(1, t + 0.01)), [cz, cy] = path(Math.max(0, t - 0.01));
      const p = on(az, ay), q = on(bz, by), r = on(cz, cy), d = [q[0] - r[0], q[1] - r[1], q[2] - r[2]];
      const n = on === onSide ? [1, 0, 0] : [0, 1, 0];
      let sx = d[1] * n[2] - d[2] * n[1], sy = d[2] * n[0] - d[0] * n[2], sz = d[0] * n[1] - d[1] * n[0];
      const l = Math.hypot(sx, sy, sz) || 1, w = (v - 0.5) * wide;
      return [p[0] + (sx / l) * w + n[0] * off, p[1] + (sy / l) * w + n[1] * off, p[2] + (sz / l) * w];
    }, parts, 1, { out: on === onSide ? [1, 0, 0] : [0, 1, 0] });
  };
  const onSide = (z, y) => S.side(z, y);
  const onX = (z, x) => S.top(z, S.reach(z, x));
  const line = (pts) => {
    const cz = scCurve(pts.map((p, i) => [i, p[0]])), cy = scCurve(pts.map((p, i) => [i, p[1]]));
    return (t) => [cz(t * (pts.length - 1)), cy(t * (pts.length - 1))];
  };

  if (mid_) {
    /* Door, boot, bonnet and bumper shut lines. */
    const doorFront = Math.min(cab.to - 0.02, spec.axles[0] - S.arch - 0.07), doorBack = Math.max(cab.side[0] - 0.02, spec.axles[1] + S.arch + 0.08);
    const sill = (z) => S.floor(z) + 0.11, brim = (z) => S.belt(z) - 0.012;
    const back = doorBack;
    gap(onSide, line([[doorFront, brim(doorFront)], [doorFront + 0.03, scMix(sill(doorFront), brim(doorFront), 0.5)], [doorFront - 0.02, sill(doorFront)]]));
    gap(onSide, line([[back, brim(back)], [back - 0.03, scMix(sill(back), brim(back), 0.5)], [back + 0.04, sill(back)]]));
    gap(onSide, line([[back + 0.04, sill(back)], [(back + doorFront) / 2, sill((back + doorFront) / 2)], [doorFront - 0.02, sill(doorFront)]]));
    if (cab.pillars.length) { const z = cab.pillars[0]; if (z - back > 0.5) gap(onSide, line([[z, brim(z)], [z - 0.02, scMix(sill(z), brim(z), 0.5)], [z, sill(z)]])); }
    for (const z of [doorBack + 0.16, ...(cab.pillars.length && !spec.bed ? [] : spec.bed ? [cab.pillars[0] + 0.14] : [])]) {
      const at = S.side(z, scMix(S.floor(z), S.belt(z), 0.8));
      put(spec.chrome ? 'chrome' : 'black', scSoftBox(THREE, 0.018, 0.028, 0.15, 0.008, 2), at[0] + 0.004, at[1], at[2]);
      put(spec.chrome ? 'chrome' : 'black', scSoftBox(THREE, 0.018, 0.028, 0.15, 0.008, 2), -at[0] - 0.004, at[1], at[2]);
    }
    const hoodBack = cab.to + 0.07, hoodFront = nose - 0.34, hoodX = (z) => S.width(z) * 0.93 * 0.62;
    gap(onX, line([[hoodBack, hoodX(hoodBack)], [(hoodBack + hoodFront) / 2, hoodX((hoodBack + hoodFront) / 2)], [hoodFront, hoodX(hoodFront)]]));
    gap(onX, (t) => [hoodBack + 0.02 * Math.sin(t * Math.PI / 2), hoodX(hoodBack) * (1 - t)]);
    gap(onX, (t) => [hoodFront + 0.14 * Math.sin(t * Math.PI / 2), hoodX(hoodFront) * (1 - t)]);
    const lid = tail + 0.24, lidFront = cab.from - 0.04;
    if (!spec.bed && lidFront - lid > 0.25) {
      gap(onX, line([[lid, S.width(lid) * 0.5], [(lid + lidFront) / 2, S.width(lid) * 0.53], [lidFront, S.width(lidFront) * 0.5]]));
      gap(onX, (t) => [lid, S.width(lid) * 0.5 * (1 - t)]);
    }
    // Bumper joints, low on the corners, and the fuel cap.
    gap(onSide, line([[nose - 0.3, S.belt(nose - 0.3) - 0.015], [spec.axles[0] + S.arch + 0.02, spec.radius + 0.12]]), 0.004);
    gap(onSide, line([[tail + 0.26, S.belt(tail + 0.26) - 0.015], [spec.axles[1] - S.arch - 0.02, spec.radius + 0.16]]), 0.004);
    const capZ = spec.axles[1] - 0.05, capY = scMix(S.floor(capZ), S.belt(capZ), 0.88);
    if (capY > spec.radius + S.arch + 0.03) gap(onSide, (t) => [capZ + Math.cos(t * Math.PI * 2) * 0.065, capY + Math.sin(t * Math.PI * 2) * 0.05], 0.004);
    /* Sill skirt. */
    const a = spec.axles[1] + S.arch + 0.02, b = spec.axles[0] - S.arch - 0.02;
    sheet('black', (u, v) => { const z = scMix(a, b, u), p = S.side(z, S.floor(z) + v * 0.1); return [p[0] + 0.006 + (1 - v) * 0.012, p[1] - 0.004, z]; }, Math.round(30 * detail), 3, { out: [1, 0, 0] });
  }

  /* The air channel behind the door. */
  if (spec.scallop && spec.scallop.deep > 0.08 && mid_) {
    const c = spec.scallop, z0 = c.z - c.long * 0.84, z1 = c.z + c.long * 0.25;
    sheet('mesh', lift((u, v) => { const z = scMix(z0, z1, u), low = S.floor(z), h = S.belt(z) - low; return S.side(z, low + h * scMix(scMix(0.36, 0.55, u), scMix(0.74, 0.66, u), v)); }, 0.003), 16, 6, { out: [1, 0, 0] });
    for (let i = 1; i < 4; i += 1) gap(onSide, (t) => { const z = scMix(z0 + 0.02, z1 - 0.06 * i, t), low = S.floor(z); return [z, low + (S.belt(z) - low) * (0.4 + i * 0.085)]; }, 0.009, 'black', 0.007, 16);
  }

  /* Lamps. */
  if (spec.head === 'blade') {
    const z0 = nose - (spec.bed ? 0.34 : 0.6), z1 = nose - (spec.bed ? 0.05 : 0.14);
    // A swept leaf along the top of each front wing.
    const shape = (u, v) => {
      const z = scMix(z0, z1, u), s0 = spec.bed ? 0.06 : scMix(0.17, 0.12, u), s1 = s0 + (spec.bed ? 0.2 : 0.19) * Math.sin(Math.PI * scClamp(u * 0.82 + 0.13, 0, 1)) ** 0.8;
      return S.top(z, scMix(s0, s1, v));
    };
    sheet('chromeDark', lift(shape, 0.004), 24, 8, { out: [0, 1, 0] });
    sheet('head', lift((u, v) => shape(scMix(0.1, 0.92, u), scMix(0.1, 0.24, v)), 0.009), 20, 2, { out: [0, 1, 0] });
    for (const u of [0.45, 0.68]) {
      const p = lift(shape, 0.012)(u, 0.62), w = warp(...p);
      for (const x of [1, -1]) { put('chrome', scOnce(new THREE.TorusGeometry(0.033, 0.008, 6, 16)), w[0] * x, w[1], w[2], -Math.PI / 2 + 0.3); put('head', scOnce(new THREE.SphereGeometry(0.022, 10, 8)), w[0] * x, w[1] - 0.008, w[2]); }
    }
    sheet('lens', lift(shape, 0.028), 24, 8, { out: [0, 1, 0] });
  } else {
    for (const x of [1, -1]) {
      const cy = front.cy + (front.high - front.cy) * 0.55, cx = front.wide * 0.68, p = warp(...front.at(cx, cy, 0.012));
      put('chrome', scOnce(new THREE.TorusGeometry(0.135, 0.028, 10, 36)), p[0] * x, p[1], p[2] + 0.02, 0, x * 0.18);
      put('chromeDark', scOnce(new THREE.SphereGeometry(0.128, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2)), p[0] * x, p[1], p[2] + 0.005, -Math.PI / 2, 0, 0, 1, 0.5, 1);
      put('head', scOnce(new THREE.SphereGeometry(0.045, 16, 10)), p[0] * x, p[1], p[2] + 0.02);
      put('lens', scOnce(new THREE.SphereGeometry(0.128, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2)), p[0] * x, p[1], p[2] + 0.022, Math.PI / 2, 0, 0, 1, 0.45, 1);
    }
  }
  /* Panels on the nose and tail faces, drawn in (across, up). */
  const panel = (face, name, x0, x1, yLow, yHigh, off = 0.004, both = true, nu = 20, nv = 6) => {
    const at = (u, v) => { const x = scMix(x0, x1, u), k = Math.abs(x); return face.at(x, scMix(typeof yLow === 'function' ? yLow(k) : yLow, typeof yHigh === 'function' ? yHigh(k) : yHigh, v), off); };
    sheet(name, at, nu, nv, { out: [0, 0, face.way], both });
  };
  const fw = front.wide, fl = front.low, fh = front.high - front.low;
  if (spec.front === 'intakes') {
    panel(front, 'black', 0.0, fw * 0.4, fl + 0.02, fl + fh * 0.42, 0.004);
    panel(front, 'mesh', 0.02, fw * 0.37, fl + 0.045, fl + fh * 0.37, 0.009);
    panel(front, 'black', fw * 0.52, fw * 0.95, (x) => fl + 0.02 + (x - fw * 0.52) * 0.05, (x) => fl + fh * 0.35 + (x - fw * 0.52) * 0.42, 0.004);
    panel(front, 'mesh', fw * 0.55, fw * 0.91, (x) => fl + 0.05 + (x - fw * 0.55) * 0.05, (x) => fl + fh * 0.3 + (x - fw * 0.55) * 0.4, 0.009);
    panel(front, 'chromeDark', fw * 0.56, fw * 0.92, (x) => fl + fh * 0.16 + (x - fw * 0.55) * 0.16, (x) => fl + fh * 0.19 + (x - fw * 0.55) * 0.16, 0.018);
  } else if (spec.front === 'grille') {
    panel(front, 'black', 0, fw * 0.55, (x) => fl + 0.04 + x * 0.06, (x) => fl + fh * 0.62 - (x / fw) ** 3 * fh * 0.5, 0.004);
    panel(front, 'mesh', 0, fw * 0.5, (x) => fl + 0.07 + x * 0.06, (x) => fl + fh * 0.57 - (x / fw) ** 3 * fh * 0.5, 0.009);
    panel(front, 'black', fw * 0.66, fw * 0.93, fl + 0.05, fl + fh * 0.3, 0.008);
    panel(front, 'chrome', 0, fw * 0.54, (x) => fl + fh * 0.63 - (x / fw) ** 3 * fh * 0.5, (x) => fl + fh * 0.655 - (x / fw) ** 3 * fh * 0.5, 0.012);
  } else if (spec.front === 'truck') {
    panel(front, 'black', 0, fw * 0.62, fl + fh * 0.3, fl + fh * 0.86, 0.004);
    panel(front, 'mesh', 0, fw * 0.58, fl + fh * 0.34, fl + fh * 0.82, 0.009);
    for (const k of [0.45, 0.58, 0.71]) panel(front, 'chrome', 0, fw * 0.58, fl + fh * k, fl + fh * (k + 0.035), 0.02);
    panel(front, 'black', 0, fw * 0.98, fl - 0.04, fl + fh * 0.2, 0.05);
    panel(front, 'chrome', 0, fw * 0.4, fl - 0.02, fl + fh * 0.08, 0.06);
    panel(front, 'amber', fw * 0.72, fw * 0.9, fl + fh * 0.5, fl + fh * 0.58, 0.012);
  } else {
    const cy = front.cy + fh * 0.04;
    panel(front, 'black', 0, fw * 0.4, cy - fh * 0.26, cy + fh * 0.2, 0.004);
    for (let i = 0; i <= 14; i += 1) { const x = (i / 14) * fw * 0.38; panel(front, 'chrome', x - 0.006, x + 0.006, cy - fh * 0.24, cy + fh * 0.18, 0.016, i > 0, 1, 3); }
    panel(front, 'chrome', 0, fw * 0.41, cy + fh * 0.19, cy + fh * 0.23, 0.02);
    panel(front, 'chrome', 0, fw * 0.41, cy - fh * 0.29, cy - fh * 0.25, 0.02);
    panel(front, 'amber', fw * 0.62, fw * 0.76, fl + fh * 0.17, fl + fh * 0.26, 0.012);
  }
  if (spec.front !== 'truck' && !spec.chrome) panel(front, 'black', 0, fw * 1.0, fl - 0.025, fl + 0.025, 0.035);

  const rw = rear.wide, rl = rear.low, rh = rear.high - rear.low;
  if (spec.tail_ === 'bar') {
    panel(rear, 'black', 0, rw * 0.96, (x) => rl + rh * 0.64 - (x / rw) * 0.02, rl + rh * 0.86, 0.004);
    panel(rear, 'tail', 0, rw * 0.93, rl + rh * 0.76, rl + rh * 0.8, 0.012);
    panel(rear, 'tail', rw * 0.6, rw * 0.9, rl + rh * 0.69, rl + rh * 0.72, 0.012);
    panel(rear, 'mesh', 0, rw * 0.62, rl + rh * 0.37, rl + rh * 0.6, 0.006);
  } else if (spec.tail_ === 'stacks') {
    panel(rear, 'black', rw * 0.74, rw * 0.96, rl + rh * 0.5, rl + rh * 0.9, 0.004);
    panel(rear, 'tail', rw * 0.77, rw * 0.93, rl + rh * 0.68, rl + rh * 0.86, 0.012);
    panel(rear, 'amber', rw * 0.77, rw * 0.93, rl + rh * 0.55, rl + rh * 0.62, 0.012);
    panel(rear, 'tail', 0, rw * 0.2, rl + rh * 0.92, rl + rh * 0.95, 0.008);
    if (spec.bed) panel(rear, 'black', 0, rw * 0.3, rl + rh * 0.72, rl + rh * 0.8, 0.012);
  } else {
    for (const x of [1, -1]) for (const [k, r, name] of [[0.72, 0.075, 'tail'], [0.45, 0.04, 'amber']]) {
      const p = warp(...rear.at(rw * k, rl + rh * 0.62, 0.006));
      put('chrome', scOnce(new THREE.TorusGeometry(r, 0.016, 8, 24)), p[0] * x, p[1], p[2], 0, -x * 0.25);
      put(name, scOnce(new THREE.SphereGeometry(r, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2)), p[0] * x, p[1], p[2] + 0.008, -Math.PI / 2, -x * 0.25, 0, 1, 0.5, 1);
    }
  }
  if (!spec.chrome) panel(rear, 'black', 0, rw * 0.97, rl - 0.01, rl + rh * (spec.bed ? 0.14 : 0.3), 0.012);
  const plates = [[rear, spec.bed ? 0.3 : spec.tail_ === 'bar' ? 0.5 : 0.42]];
  if (spec.front !== 'intakes') plates.push([front, spec.front === 'chrome' ? 0.02 : 0.1]);
  for (const [face, up] of plates) {
    const y = face.low + (face.high - face.low) * up;
    const p = warp(...face.at(0, y, face.way > 0 ? 0.07 : 0.022));
    put('black', scSoftBox(THREE, 0.5, 0.13, 0.012, 0.006, 1), 0, p[1], p[2] - face.way * 0.004);
    put('plate', scSoftBox(THREE, 0.47, 0.105, 0.012, 0.005, 1), 0, p[1], p[2] + face.way * 0.003);
    put('chromeDark', scSoftBox(THREE, 0.4, 0.008, 0.004, 0.002, 1), 0, p[1] - 0.035, p[2] + face.way * 0.01);
    put('chromeDark', scSoftBox(THREE, 0.16, 0.03, 0.004, 0.002, 1), 0, p[1] + 0.008, p[2] + face.way * 0.01);
  }

  /* Splitter, diffuser and exhausts. */
  if (spec.diffuser && mid_) {
    const y = rear.low;
    for (let i = -3; i <= 3; i += 1) if (i) put('black', scSoftBox(THREE, 0.018, 0.15, 0.42, 0.007, 1), i * 0.19, y - 0.015, tail + 0.19, -0.16);
    put('black', scSoftBox(THREE, rw * 1.5, 0.025, 0.4, 0.01, 1), 0, y + 0.04, tail + 0.2, -0.16);
  }
  if (!spec.chrome && spec.front !== 'truck') {
    sheet('black', (u, v) => { const x = u * fw * 0.98; const p = front.at(x, fl, 0); return [x, fl - 0.012, p[2] - 0.14 + v * 0.2]; }, 20, 2, { out: [0, 1, 0] });
    sheet('black', (u, v) => { const x = u * fw * 0.98; const p = front.at(x, fl, 0); return [x, fl - 0.034 + v * 0.022, p[2] + 0.06]; }, 20, 1, { out: [0, 0, 1] });
  }
  const pipes = spec.exhaust === 'centre' ? [[-0.11, rl + rh * 0.19], [0.11, rl + rh * 0.19]] : spec.exhaust === 'sides' ? [[-rw * 0.62, rl + rh * 0.13], [rw * 0.62, rl + rh * 0.13]]
    : spec.exhaust === 'one' ? [[-rw * 0.55, rl + rh * 0.1]] : [[-rw * 0.62, rl - 0.06]];
  for (const [x, y] of pipes) {
    const p = warp(...rear.at(x, Math.max(y, rl + 0.01), 0)), z = p[2] - 0.03, up = Math.max(y, rl - 0.08);
    put('chrome', scOnce(new THREE.CylinderGeometry(0.066, 0.066, 0.18, 24, 1, true)), x, up, z + 0.04, Math.PI / 2);
    put('chrome', scOnce(new THREE.TorusGeometry(0.062, 0.008, 8, 24)), x, up, z - 0.05);
    put('gap', scOnce(new THREE.CircleGeometry(0.058, 20)), x, up, z + 0.02, 0, Math.PI);
  }

  /* Chrome bumpers and side spear. */
  if (spec.chrome) {
    for (const face of [front, rear]) {
      const y = face.low + (face.high - face.low) * 0.12, path = [];
      for (let i = -12; i <= 12; i += 1) { const x = (i / 12) * face.wide * 1.04, p = warp(...face.at(Math.abs(x), y, 0.075)); path.push(new THREE.Vector3(x, y, p[2])); }
      put('chrome', scOnce(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 48, 0.05, 10)), 0, 0, 0);
      for (const x of [-1, 1]) { put('chrome', scOnce(new THREE.SphereGeometry(0.05, 12, 10)), path[x < 0 ? 0 : 24].x, y, path[x < 0 ? 0 : 24].z); put('chrome', scSoftBox(THREE, 0.06, 0.15, 0.09, 0.028), x * 0.34, y + 0.02, path[x < 0 ? 8 : 16].z + face.way * 0.025); }
    }
    gap(onSide, (t) => { const z = scMix(tail + 0.3, nose - 0.3, t); return [z, scMix(S.floor(z), S.belt(z), 0.66)]; }, 0.02, 'chrome', 0.008, 80);
  }

  /* Mirrors, on stalks at the foot of the windscreen. */
  const mz = cab.side[1] - 0.12, foot = S.glassSide(mz, 0);
  for (const x of [1, -1]) {
    const mx = x * (foot[0] + 0.2), my = foot[1] + 0.13;
    put('black', scSoftBox(THREE, 0.19, 0.022, 0.07, 0.01, 2), x * (foot[0] + 0.07), foot[1] + 0.055, mz - 0.01, 0, 0, x * 0.5);
    put('paint', scOnce(new THREE.SphereGeometry(1, 24, 16)), mx, my, mz - 0.02, 0, x * 0.12, 0, 0.12, 0.07, 0.085);
    put('black', scOnce(new THREE.SphereGeometry(1, 20, 8)), mx, my - 0.042, mz - 0.02, 0, x * 0.12, 0, 0.11, 0.035, 0.08);
    put('mirror', scOnce(new THREE.CircleGeometry(1, 24)), mx, my, mz - 0.094, 0, Math.PI + x * 0.16, 0, 0.098, 0.052, 1);
  }

  /* Wipers, aerial, engine louvres, wing, scoop, light pod, flaps, stripes, steps, load bed. */
  if (fine) {
    for (const [a, b] of [[0.5, -0.02], [-0.04, -0.5]]) {
      const path = [];
      for (let i = 0; i <= 8; i += 1) { const t = i / 8, x = scMix(a, b, t), z = scMix(cab.to - 0.07, cab.to - 0.2, t); const w = S.rail(z), v = scClamp(1 - Math.abs(x) / Math.max(0.01, w.x), 0, 1), p = S.glassTop(z, v); path.push(new THREE.Vector3(x, p[1] + 0.018, z)); }
      put('black', scOnce(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 12, 0.009, 5)), 0, 0, 0);
    }
  }
  if (spec.louvres) {
    for (let i = 0; i < 5; i += 1) {
      const z = cab.back - 0.14 - i * 0.14;
      sheet('black', (u, v) => { const l = S.rail(z), zz = z - v * 0.07, p = S.glassTop(zz, scMix(0.2, 1, u)); return [p[0], p[1] + 0.012 + v * 0.008 * Math.min(1, l.l * 6), zz]; }, 10, 2, { out: [0, 1, 0] });
    }
  }
  if (spec.lip) {
    const z = tail + 0.02;
    sheet('black', (u, v) => { const x = u * S.width(z) * 0.82, p = warp(x, 0, z); return [x, S.deck(z, x) + 0.008 + v * 0.05, p[2] + 0.11 - v * 0.14 - (p[2] - z)]; }, 20, 4, { out: [0, 1, -0.3] });
  }
  if (spec.wing) {
    const top = S.glassTop(cab.back + 0.02, 1)[1] + 0.02, z = cab.back - 0.12;
    sheet('paint', (u, v) => [u * 0.74, top + 0.02 + 0.035 * v - 0.02 * u * u, z - 0.2 + v * 0.32], 16, 6, { out: [0, 1, 0] });
    sheet('black', (u, v) => [u * 0.74, top + 0.004 + 0.03 * v - 0.02 * u * u, z - 0.2 + v * 0.32], 16, 6, { out: [0, -1, 0] });
    for (const x of [-1, 1]) put('black', scSoftBox(THREE, 0.025, 0.15, 0.36, 0.01, 2), x * 0.745, top + 0.005, z - 0.04);
  }
  if (spec.scoop) {
    const z = cab.header - 0.22, y = S.glassTop(z, 1)[1] + 0.035;
    put('paint', scSoftBox(THREE, 0.36, 0.1, 0.34, 0.045), 0, y, z, 0.03);
    put('mesh', scSoftBox(THREE, 0.28, 0.055, 0.02, 0.008, 1), 0, y + 0.008, z + 0.172);
  }
  if (spec.pod) {
    const y = front.low + (front.high - front.low) * 0.66;
    for (const x of [-0.33, -0.12, 0.12, 0.33]) {
      const p = warp(...front.at(Math.abs(x), y, 0.035));
      put('black', scOnce(new THREE.CylinderGeometry(0.085, 0.07, 0.09, 24)), x, y, p[2], Math.PI / 2);
      put('chrome', scOnce(new THREE.TorusGeometry(0.076, 0.01, 8, 28)), x, y, p[2] + 0.048);
      put('head', scOnce(new THREE.CircleGeometry(0.035, 16)), x, y, p[2] + 0.05);
      put('lens', scOnce(new THREE.CircleGeometry(0.074, 24)), x, y, p[2] + 0.056);
    }
  }
  if (spec.flaps) for (const a of spec.axles) for (const x of [-1, 1]) put('flap', scSoftBox(THREE, spec.tyre[0] + 0.04, 0.3, 0.015, 0.006, 1), x * spec.track, 0.24, a - spec.radius - 0.1, -0.12);
  if (spec.stripes) {
    const z0 = spec.axles[1] + S.arch + 0.1, z1 = spec.axles[0] - S.arch - 0.1;
    for (const [lo, hi, name] of [[0.3, 0.46, 'accent'], [0.49, 0.53, 'accent2']]) {
      sheet(name, lift((u, v) => { const z = scMix(z0 + u * 0.1, z1, u), low = S.floor(z); return S.side(z, low + (S.belt(z) - low) * (scMix(lo, hi, v) + u * 0.18)); }, 0.0035), 40, 3, { out: [1, 0, 0] });
    }
    sheet('accent', lift((u, v) => onX(scMix(cab.to + 0.09, nose - 0.3, u), scMix(0.16, 0.34, v)), 0.003), 30, 3, { out: [0, 1, 0] });
  }
  if (spec.steps) for (const x of [-1, 1]) put('black', scSoftBox(THREE, 0.2, 0.06, spec.axles[0] - spec.axles[1] - S.arch * 2 - 0.1, 0.028), x * (S.width(0) + 0.05), S.floor(0) - 0.02, (spec.axles[0] + spec.axles[1]) / 2);
  if (spec.bed) {
    const [a, b] = spec.bed, deepY = 0.68, lipX = (z) => S.width(z) * 0.93 - 0.13;
    sheet('black', (u, v) => { const z = scMix(a, b, u); return [lipX(z), scMix(deepY, S.deck(z, lipX(z)), v), z]; }, 30, 2, { out: [-1, 0, 0] });
    sheet('black', (u, v) => [lipX(scMix(a, b, u)) * v, deepY, scMix(a, b, u)], 30, 3, { out: [0, 1, 0] });
    for (const [z, way] of [[a, 1], [b, -1]]) sheet('black', (u, v) => [lipX(z) * u, scMix(deepY, S.deck(z, lipX(z) * u), v), z], 8, 2, { out: [0, 0, way] });
    for (let i = -6; i <= 6; i += 1) put('dark', scSoftBox(THREE, 0.05, 0.022, b - a - 0.1, 0.01, 1), i * 0.115, deepY + 0.008, (a + b) / 2);
    for (const x of [-1, 1]) put('black', scSoftBox(THREE, 0.1, 0.035, b - a, 0.015, 2), x * (lipX(a) + 0.04), S.deck(a, lipX(a)) + 0.022, (a + b) / 2);
  }

  if (mid_) scCabin(THREE, spec, S, bin, fine);
  // Cosines of the widest angle still shaded as one surface: about 70 degrees at the ends, 20 along the flanks.
  const soften = (z) => scMix(0.94, 0.34, Math.max(scSmooth(nose - 1.1, nose - 0.45, z), scSmooth(tail + 0.6, tail + 0.2, z)));
  return { parts: bin.done(soften), S, front, rear };
}

/* Behind the glass: a lined tub, bucket seats, a dashboard with lit dials, a console and a roll hoop. */
function scCabin(THREE, spec, S, bin, fine) {
  const { cab } = spec, { sheet, put } = bin, bedY = Math.max(S.floor(0) + 0.07, 0.2) + (spec.bed ? 0.16 : 0);
  const edge = (z) => S.rail(z).w, rim = (z) => S.deck(z, edge(z));
  sheet('cabin', (u, v) => { const z = scMix(cab.from, cab.to, u); return [edge(z) * (1 - v * 0.04), scMix(rim(z), bedY, v), z]; }, 30, 3, { out: [-1, 0, 0] });
  sheet('cabin', (u, v) => { const z = scMix(cab.from, cab.to, u); return [edge(z) * 0.96 * v, bedY, z]; }, 30, 2, { out: [0, 1, 0] });
  for (const [z, way] of [[cab.from + 0.01, 1], [cab.to - 0.01, -1]]) sheet('cabin', (u, v) => [edge(z) * u * 0.98, scMix(bedY, S.deck(z, edge(z) * u) - 0.004, v), z], 8, 2, { out: [0, 0, way] });
  // Parcel deck behind the seats, so the eye never looks into an empty hull.
  const shelfZ = Math.min(...spec.seats) - 0.42;
  if (shelfZ - cab.from > 0.1) sheet('cabin', (u, v) => { const z = scMix(cab.from, shelfZ, u); return [edge(z) * 0.97 * v, rim(z) - 0.09, z]; }, 8, 2, { out: [0, 1, 0] });
  const belt = S.belt(spec.seats[0]);
  spec.seats.forEach((z, row) => {
    const head = S.mid(z) + Math.max(0, cab.lift.reduce((best, [at, l]) => (Math.abs(at - z) < Math.abs(best[0] - z) ? [at, l] : best), cab.lift[0])[1]) - 0.07;
    const high = scClamp(head - bedY - 0.12, 0.45, 0.74) * (row ? 0.9 : 1), x = Math.min(0.37, edge(z) * 0.52);
    for (const side of [1, -1]) {
      const bx = side * x;
      put('seat', scSoftBox(THREE, 0.42, 0.11, 0.46, 0.05), bx, bedY + 0.14, z + 0.06, -0.1);
      put('seat', scSoftBox(THREE, 0.3, high * 0.8, 0.1, 0.045), bx, bedY + 0.16 + high * 0.4, z - 0.22, -0.24);
      for (const k of [-1, 1]) {
        put('seatTrim', scSoftBox(THREE, 0.085, high * 0.66, 0.15, 0.04), bx + k * 0.18, bedY + 0.15 + high * 0.35, z - 0.18, -0.24, 0, -k * 0.1);
        put('seatTrim', scSoftBox(THREE, 0.08, 0.14, 0.42, 0.035), bx + k * 0.2, bedY + 0.17, z + 0.06, -0.1);
      }
      put('seatTrim', scSoftBox(THREE, 0.24, 0.19, 0.11, 0.05), bx, bedY + 0.14 + high * 0.9, z - 0.22 - high * 0.2, -0.15);
      put('stitch', scSoftBox(THREE, 0.07, high * 0.62, 0.012, 0.004, 1), bx, bedY + 0.16 + high * 0.4, z - 0.165, -0.24);
    }
  });
  const dz = Math.min(spec.seats[0] + 0.72, cab.to - 0.3), dw = edge(dz) * 1.86, dy = Math.min(belt - 0.02, S.deck(dz, 0) + 0.02);
  put('cabin', scSoftBox(THREE, dw, 0.18, 0.3, 0.07), 0, dy - 0.06, dz + 0.13, 0.12);
  put('seatTrim', scSoftBox(THREE, dw * 0.98, 0.035, 0.1, 0.015, 2), 0, dy - 0.03, dz - 0.01);
  put('black', scSoftBox(THREE, 0.34, 0.1, 0.09, 0.04), 0.36, dy + 0.035, dz + 0.06);
  put('dial', scSoftBox(THREE, 0.27, 0.075, 0.008, 0.003, 1), 0.36, dy + 0.035, dz + 0.012);
  put('dial', scSoftBox(THREE, 0.24, 0.13, 0.01, 0.004, 1), 0, dy - 0.02, dz - 0.04, -0.2);
  put('cabin', scSoftBox(THREE, 0.2, 0.22, dz - spec.seats[0] + 0.35, 0.05), 0, bedY + 0.1, (dz + spec.seats[0] - 0.3) / 2);
  put('chrome', scOnce(new THREE.SphereGeometry(0.035, 12, 10)), 0, bedY + 0.27, spec.seats[0] + 0.28);
  if (fine) for (const x of [-0.62, -0.2, 0.2, 0.62]) put('chrome', scOnce(new THREE.TorusGeometry(0.038, 0.007, 6, 16)), x, dy - 0.08, dz - 0.03);
  put('chromeDark', scOnce(new THREE.CylinderGeometry(0.008, 0.008, 0.12, 8)), 0, S.glassTop(cab.header, 1)[1] - 0.08, cab.header - 0.02, 0.5);
  put('black', scSoftBox(THREE, 0.19, 0.06, 0.03, 0.014, 2), 0, S.glassTop(cab.header, 1)[1] - 0.13, cab.header - 0.04);
}

/* The steering wheel, apart so it can turn. Returns its place and tilt too. */
function scHelm(THREE, spec, S) {
  const bin = scBin(THREE, (x, y, z) => [x, y, z]), dz = Math.min(spec.seats[0] + 0.72, spec.cab.to - 0.3);
  const dy = Math.min(S.belt(spec.seats[0]) - 0.02, S.deck(dz, 0) + 0.02);
  bin.put('black', scOnce(new THREE.TorusGeometry(0.165, 0.024, 12, 40)), 0, 0, 0);
  for (const a of [0, Math.PI, -Math.PI / 2]) bin.put('black', scSoftBox(THREE, 0.14, 0.038, 0.02, 0.009, 2), Math.cos(a) * 0.09, Math.sin(a) * 0.09, 0, 0, 0, a);
  bin.put('chromeDark', scSoftBox(THREE, 0.11, 0.08, 0.035, 0.016, 2), 0, -0.005, -0.008);
  bin.put('accent', scSoftBox(THREE, 0.022, 0.05, 0.052, 0.008, 1), 0, 0.165, 0);
  return { parts: bin.done(), at: [0.36, dy - 0.04, dz - 0.14], tilt: -0.28 };
}

/* One corner: what turns (tyre, rim, disc) and what only steers (caliper). Built for the +x side. */
function scWheel(THREE, spec, wide, detail) {
  const R = spec.radius, rimR = R * (spec.whitewall ? 0.66 : spec.bed ? 0.62 : 0.74), half = wide / 2, round = detail === 1 ? 144 : detail === 0.5 ? 48 : 20;
  const identity = (x, y, z) => [x, y, z], bin = scBin(THREE, identity), still = scBin(THREE, identity);
  const turned = (name, profile, segments, displace) => {
    const g = new THREE.LatheGeometry(profile.map(([r, x]) => new THREE.Vector2(r, x)), segments).rotateZ(-Math.PI / 2);
    if (displace) {
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i += 1) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = displace(x, Math.atan2(z, y), Math.hypot(y, z));
        p.setXYZ(i, x, y * k, z * k);
      }
      g.computeVertexNormals();
    }
    bin.put(name, scOnce(g));
  };
  const tread = [[rimR + 0.005, -half + 0.03], [rimR + 0.012, -half], [scMix(rimR, R, 0.45), -half - 0.014], [R - 0.028, -half - 0.004], [R - 0.008, -half + 0.022]];
  const face = [];
  const grooves = [-0.5, -0.16, 0.16, 0.5];
  for (const g of grooves) face.push([R, half * g - 0.014], [R - 0.012, half * g - 0.008], [R - 0.012, half * g + 0.008], [R, half * g + 0.014]);
  const profile = [...tread, [R - 0.001, -half + 0.045], ...face, [R - 0.001, half - 0.045], ...tread.slice().reverse().map(([r, x]) => [r, -x])];
  // Grooves across the shoulders, set at a slant.
  turned('rubber', profile, round, detail === 1 ? (x, a, r) => {
    if (r < R - 0.014 || Math.abs(x) < half * 0.5) return 1;
    const k = (((a / (Math.PI * 2)) * 48 + Math.abs(x) * 9) % 1 + 1) % 1;
    return k < 0.3 ? 1 - 0.012 / r : 1;
  } : null);
  if (detail === 1) {
    for (const [r, t] of [[scMix(rimR, R, 0.4), 0.0045], [scMix(rimR, R, 0.72), 0.003]]) bin.put('rubber', scOnce(new THREE.TorusGeometry(r, t, 6, 96)), half + 0.006, 0, 0, 0, Math.PI / 2);
    if (spec.whitewall) bin.put('whitewall', scOnce(new THREE.RingGeometry(rimR + 0.014, rimR + 0.062, 72)), half + 0.019, 0, 0, 0, Math.PI / 2);
  } else if (spec.whitewall) bin.put('whitewall', scOnce(new THREE.RingGeometry(rimR + 0.014, rimR + 0.062, 32)), half + 0.019, 0, 0, 0, Math.PI / 2);
  // Barrel and polished lip.
  turned('rimDark', [[rimR - 0.012, half - 0.02], [rimR - 0.035, half - 0.07], [rimR - 0.04, -half + 0.04], [rimR - 0.008, -half + 0.02]], Math.min(round, 64));
  turned('rim', [[rimR + 0.012, half - 0.016], [rimR + 0.008, half + 0.006], [rimR - 0.008, half + 0.01], [rimR - 0.02, half - 0.004], [rimR - 0.024, half - 0.03]], Math.min(round, 64));
  turned('rim', [[rimR + 0.01, -half + 0.012], [rimR - 0.012, -half + 0.006]], Math.min(round, 48));
  const faceX = half - 0.022, hubR = rimR * 0.2, [count, style] = spec.spokes;
  // Spokes bow inwards from the lip to the hub.
  const dish = (g) => {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i += 1) {
      const r = Math.hypot(p.getX(i), p.getY(i));
      p.setZ(i, p.getZ(i) - 0.06 * (1 - scClamp((r - hubR) / (rimR - hubR), 0, 1)) ** 1.6);
    }
    g.computeVertexNormals();
    return g;
  };
  const bar = (points, depth) => {
    const s = new THREE.Shape();
    points.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: detail === 1, bevelThickness: 0.006, bevelSize: 0.005, bevelSegments: 2, steps: 1 });
  };
  const spokes = detail === 0.25 ? Math.min(count, 6) : count;
  for (let i = 0; i < spokes; i += 1) {
    const a = (i / spokes) * Math.PI * 2, r0 = hubR * 0.8, r1 = rimR - 0.016;
    const cut = (x0, x1) => Array.from({ length: 5 }, (_, k) => [scMix(x0[0], x1[0], k / 4), scMix(x0[1], x1[1], k / 4)]);
    const along = (lo, hi) => [...cut(lo[0], hi[0]), ...cut(hi[1], lo[1])];
    const shapes = [];
    if (style === 'wire') shapes.push([[-0.004, r0], [0.004, r0], [0.004, r1], [-0.004, r1]]);
    else if (style === 'split') {
      const spread = (rimR * Math.PI) / spokes * 0.42;
      shapes.push(along([[-0.022, r0], [0.022, r0]], [[-0.014, rimR * 0.5], [0.014, rimR * 0.5]]));
      for (const k of [-1, 1]) shapes.push(along([[-0.011 + k * 0.004, rimR * 0.47], [0.011 + k * 0.004, rimR * 0.47]], [[k * spread - 0.012, r1], [k * spread + 0.012, r1]]));
    } else {
      for (const k of [-1, 1]) shapes.push(along([[k * 0.022 - 0.011, r0], [k * 0.022 + 0.011, r0]], [[k * 0.05 - 0.016, r1], [k * 0.05 + 0.016, r1]]));
    }
    for (const points of shapes) {
      const g = dish(bar(points, style === 'wire' ? 0.008 : 0.028));
      g.rotateZ(a + (style === 'wire' ? (i % 2 ? 0.28 : -0.28) : 0));
      g.rotateY(Math.PI / 2);
      bin.put(style === 'wire' ? 'chrome' : 'rim', scOnce(g), faceX - 0.028, 0, 0);
    }
  }
  bin.put('rim', scOnce(new THREE.CylinderGeometry(hubR, hubR * 1.15, 0.05, 32)), faceX - 0.07, 0, 0, 0, 0, -Math.PI / 2);
  bin.put(spec.chrome ? 'chrome' : 'chromeDark', scOnce(new THREE.SphereGeometry(hubR * 0.55, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2)), faceX - 0.045, 0, 0, 0, 0, -Math.PI / 2, 1, spec.chrome ? 1.4 : 0.6, 1);
  if (detail === 1 && style !== 'wire') {
    for (let i = 0; i < 5; i += 1) { const a = (i / 5) * Math.PI * 2 + 0.3; bin.put('chrome', scOnce(new THREE.CylinderGeometry(0.009, 0.009, 0.022, 8)), faceX - 0.04, Math.cos(a) * hubR * 0.74, Math.sin(a) * hubR * 0.74, 0, 0, -Math.PI / 2); }
    bin.put('chrome', scOnce(new THREE.CylinderGeometry(0.006, 0.006, 0.035, 6)), half - 0.012, rimR - 0.038, 0, 0, 0, -Math.PI / 2 + 0.3);
  }
  // Drilled disc with its hat, turning behind the spokes.
  if (detail >= 0.5) {
    const discR = rimR * 0.8, disc = new THREE.Shape();
    disc.absarc(0, 0, discR, 0, Math.PI * 2);
    const bore = new THREE.Path(); bore.absarc(0, 0, rimR * 0.34, 0, Math.PI * 2, true); disc.holes.push(bore);
    if (detail === 1) for (let i = 0; i < 36; i += 1) {
      const a = (i / 36) * Math.PI * 2, r = discR * (i % 3 === 0 ? 0.86 : i % 3 === 1 ? 0.73 : 0.6), hole = new THREE.Path();
      hole.absarc(Math.cos(a) * r, Math.sin(a) * r, 0.008, 0, Math.PI * 2, true); disc.holes.push(hole);
    }
    const g = new THREE.ExtrudeGeometry(disc, { depth: 0.022, bevelEnabled: false, curveSegments: detail === 1 ? 40 : 16 });
    g.rotateY(Math.PI / 2);
    bin.put('disc', scOnce(g), faceX - 0.135, 0, 0);
    bin.put('rimDark', scOnce(new THREE.CylinderGeometry(rimR * 0.36, rimR * 0.36, 0.05, 32)), faceX - 0.11, 0, 0, 0, 0, Math.PI / 2);
    const pad = new THREE.Shape(), from = Math.PI * 0.72, to = Math.PI * 1.2;
    pad.absarc(0, 0, discR + 0.018, from, to, false); pad.absarc(0, 0, discR * 0.62, to, from, true);
    const c = new THREE.ExtrudeGeometry(pad, { depth: 0.062, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.01, bevelSegments: 2, curveSegments: 12 });
    c.rotateY(Math.PI / 2);
    still.put('caliper', scOnce(c), faceX - 0.155, 0, 0);
  }
  return { turns: bin.done(), still: still.done() };
}

/* The colours a car wears. Lamps are named so that night scenes leave their glass clear. */
function scWears(THREE, spec, colour, interior) {
  const solid = (name, color, roughness, metalness = 0, more = {}) => { const m = new THREE.MeshStandardMaterial({ color, roughness, metalness, ...more }); m.name = name; return m; };
  const coat = (name, color) => { const m = new THREE.MeshPhysicalMaterial({ color, metalness: 0.55, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.03 }); m.name = name; return m; };
  const glass = new THREE.MeshPhysicalMaterial({ color: '#141d22', roughness: 0.02, metalness: 0.2, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.6 }); glass.name = 'glass';
  const lens = new THREE.MeshPhysicalMaterial({ color: '#cfdde6', roughness: 0.01, metalness: 0.1, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 2.2 }); lens.name = 'lens';
  return {
    paint: coat('paint', colour), accent: coat('accent', spec.accent || '#d9141c'), accent2: coat('accent2', '#e2221f'), glass, lens,
    black: solid('black', '#0b0c0e', 0.42, 0.15), gap: solid('gap', '#020203', 0.9), dark: solid('dark', '#060607', 0.95), mesh: solid('mesh', '#15171a', 0.35, 0.7),
    flap: solid('flap', '#b3161d', 0.7), rubber: solid('rubber', '#101113', 0.82), whitewall: solid('whitewall', '#d9d5c8', 0.7),
    chrome: solid('chrome', '#e6e9ee', 0.08, 1), chromeDark: solid('chromeDark', '#4b4f57', 0.16, 1), mirror: solid('mirror', '#aebccc', 0.02, 1),
    rim: solid('rim', spec.rim || '#b9bec6', spec.rim === '#e2e2de' ? 0.35 : 0.2, spec.rim === '#e2e2de' ? 0.3 : 0.95), rimDark: solid('rimDark', '#3a3d43', 0.35, 0.85),
    disc: solid('disc', '#8a8d92', 0.34, 0.9), caliper: coat('caliper', spec.chrome ? '#55585e' : '#d4151c'),
    cabin: solid('cabin', '#17181b', 0.75), seat: solid('seat', interior, 0.55), seatTrim: solid('seatTrim', '#111215', 0.5), stitch: solid('stitch', '#c9b08a', 0.7),
    dial: solid('dial', '#04121c', 0.25, 0, { emissive: '#39b6e8', emissiveIntensity: 0.55 }),
    head: solid('head.light', '#ffffff', 0.2, 0, { emissive: '#e8f1ff', emissiveIntensity: 1.6 }),
    tail: solid('tail.light', '#2a0103', 0.25, 0, { emissive: '#d4000a', emissiveIntensity: 0.9 }),
    amber: solid('amber.light', '#6a3600', 0.3, 0, { emissive: '#ff8a10', emissiveIntensity: 0.35 }),
    plate: solid('plate', '#e9e9e2', 0.45),
  };
}

/* The soft dark patch a car presses onto the road, from how near each point is to the body and the tyres. */
function scShadow(THREE, spec) {
  const W = 64, H = 128, data = new Uint8Array(W * H * 4), wide = 2.8, long = spec.nose - spec.tail + 1.1, middle = (spec.nose + spec.tail) / 2;
  const half = Math.max(...spec.width.map(([, v]) => v));
  for (let j = 0; j < H; j += 1) for (let i = 0; i < W; i += 1) {
    const x = (i / (W - 1) - 0.5) * wide, z = middle + (0.5 - j / (H - 1)) * long;
    const dx = Math.max(0, Math.abs(x) - half + 0.3), dz = Math.max(0, Math.max(spec.tail + 0.45 - z, z - spec.nose + 0.45));
    let a = 0.72 * (1 - scSmooth(0, 0.62, Math.hypot(dx, dz)));
    for (const axle of spec.axles) a = Math.max(a, 0.93 * (1 - scSmooth(0.05, 0.4, Math.hypot((Math.abs(x) - spec.track) * 1.6, z - axle))));
    data[(j * W + i) * 4 + 3] = Math.round(a * 255);
  }
  const map = new THREE.DataTexture(data, W, H); map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
  const material = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 });
  material.name = 'contact-shadow'; material.userData.keep = true;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(wide, long).rotateX(-Math.PI / 2), material);
  mesh.position.set(0, 0.012, middle); mesh.renderOrder = -1; mesh.name = 'contact-shadow';
  return mesh;
}

const scSkies = new WeakMap();

/* An evening sky with a bright horizon and soft boxes, for the paint to mirror. */
function scSky(THREE, renderer) {
  if (scSkies.has(renderer)) return scSkies.get(renderer);
  const room = new THREE.Scene(), things = [];
  const dome = new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec3 vWay; void main() { vWay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec3 vWay; void main() { vec3 w = normalize(vWay); float h = w.y; vec3 c = h > 0.0 ? mix(vec3(1.5, 1.05, 0.7), mix(vec3(0.45, 0.6, 0.95), vec3(0.16, 0.27, 0.55), smoothstep(0.2, 0.8, h)), smoothstep(0.0, 0.25, h)) : mix(vec3(0.16, 0.13, 0.11), vec3(0.045, 0.043, 0.042), smoothstep(0.0, 0.4, -h)); c += vec3(14.0, 8.0, 3.6) * pow(max(0.0, dot(w, normalize(vec3(0.75, 0.2, 0.45)))), 300.0); gl_FragColor = vec4(c, 1.0); }',
  }));
  room.add(dome); things.push(dome);
  for (const [x, y, z, w, h, k] of [[0, 30, 6, 30, 7, 2.2], [-30, 12, -8, 3, 16, 3], [28, 9, 16, 9, 2.5, 3.5], [6, 7, -32, 24, 1.6, 2]]) {
    const card = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k * 0.95, k * 0.9), side: THREE.DoubleSide }));
    card.position.set(x, y, z); card.lookAt(0, 0, 0); room.add(card); things.push(card);
  }
  const pmrem = new THREE.PMREMGenerator(renderer), texture = pmrem.fromScene(room, 0.015).texture;
  pmrem.dispose();
  for (const t of things) { t.geometry.dispose(); t.material.dispose(); }
  scSkies.set(renderer, texture);
  return texture;
}

const scMade = new WeakMap();

/**
 * A car of a kind in SUPERCARS. lod: false keeps only the finest level (for scenes that join meshes up); detail 1,
 * 0.5 or 0.25 keeps only that one;
 * renderer gives the paint a sky to mirror; env is a ready environment map instead.
 * userData: roll(metres, steerRadians), brake(on), headlights(on), light(prefix, on), hit(point, strength), repair(),
 * wheels, fronts, eye, long, wide, paint.
 */
function supercar(THREE, { kind = 'supercar', colour, interior = '#7a3b22', lod = true, detail, shadow = true, renderer, env } = {}) {
  const spec = SC_SPEC[kind] || SC_SPEC.supercar, name = SC_SPEC[kind] ? kind : 'supercar';
  let cache = scMade.get(THREE);
  if (!cache) scMade.set(THREE, (cache = new Map()));
  const build = (fineness) => {
    const key = `${name}:${fineness}`;
    if (!cache.has(key)) {
      const body = scBody(THREE, spec, fineness);
      cache.set(key, {
        body: body.parts, helm: fineness >= 0.5 ? scHelm(THREE, spec, body.S) : null,
        wheels: spec.tyre.map((wide) => scWheel(THREE, spec, wide, fineness)),
      });
    }
    return cache.get(key);
  };
  // One level when a detail is asked for or lod is off; else three that swap by distance.
  const single = detail !== undefined || !lod;
  const wanted = single ? [[detail >= 0.75 || detail === undefined ? 1 : detail >= 0.4 ? 0.5 : 0.25, 0]] : [[1, 0], [0.5, 16], [0.25, 42]];
  const wears = scWears(THREE, spec, colour || spec.paint, interior);
  const sky = env || (renderer ? scSky(THREE, renderer) : null);
  if (sky) for (const m of Object.values(wears)) m.envMap = sky;

  const car = new THREE.Group(), wheels = [], fronts = [], helms = [], shells = [], levels = [];
  const mesh = (partName, geometry, into) => {
    const made = new THREE.Mesh(geometry, wears[partName]);
    made.castShadow = !wears[partName].transparent && partName !== 'gap';
    made.receiveShadow = false;
    into.add(made);
    return made;
  };
  for (const [fineness, distance] of wanted) {
    const made = build(fineness), level = new THREE.Group(), body = new THREE.Group();
    level.add(body);
    for (const [partName, geometry] of made.body) shells.push(mesh(partName, geometry, body));
    if (made.helm) {
      const mount = new THREE.Group(), wheel = new THREE.Group();
      mount.position.set(...made.helm.at); mount.rotation.x = made.helm.tilt; mount.add(wheel); body.add(mount);
      for (const [partName, geometry] of made.helm.parts) mesh(partName, geometry, wheel);
      helms.push(wheel);
    }
    spec.axles.forEach((z, axle) => {
      for (const x of [1, -1]) {
        const steer = new THREE.Group(), spin = new THREE.Group(), hand = new THREE.Group(), held = new THREE.Group();
        steer.position.set(x * spec.track, spec.radius, z);
        steer.add(spin, held); spin.add(hand);
        hand.rotation.y = held.rotation.y = x > 0 ? 0 : Math.PI;
        // The caliper trails the axle on both sides.
        held.scale.z = x > 0 ? 1 : -1;
        for (const [partName, geometry] of made.wheels[axle].turns) mesh(partName, geometry, hand);
        for (const [partName, geometry] of made.wheels[axle].still) mesh(partName, geometry, held);
        level.add(steer);
        wheels.push(spin);
        if (z > 0) fronts.push(steer);
      }
    });
    levels.push([level, distance]);
  }
  if (!single) {
    const tree = new THREE.LOD();
    for (const [level, distance] of levels) tree.addLevel(level, distance, 0.08);
    car.add(tree);
  } else car.add(levels[0][0]);
  if (shadow) car.add(scShadow(THREE, spec));

  let braking = false, lit = true;
  const bent = new Map();
  const lamps = () => {
    wears.head.emissiveIntensity = lit ? 2.4 : 0;
    wears.tail.emissiveIntensity = braking ? 1.05 : lit ? 0.42 : 0.06;
  };
  lamps();
  const light = (prefix, on) => {
    if (prefix.startsWith('head')) lit = !!on;
    else if (prefix.startsWith('tail') || prefix.startsWith('brake')) braking = !!on;
    lamps();
  };
  car.userData = {
    kind: name, wheels, fronts, paint: wears.paint, tail: wears.tail, long: spec.nose - spec.tail, wide: Math.max(...spec.width.map(([, v]) => v)) * 2,
    /** Where the driver's eyes are, in the car's own space. */
    eye: [0.36, Math.min(1.75, scCurve(spec.mid)(spec.seats[0]) + 0.2), spec.seats[0] - 0.05],
    roll(distance, turn = 0) {
      for (const w of wheels) w.rotation.x += distance / spec.radius;
      for (const f of fronts) f.rotation.y = turn;
      for (const h of helms) h.rotation.z = -turn * 5;
    },
    light,
    headlights(on) { light('headlamp', on); },
    brake(on) { light('tail', on); },
    /** Dents the body around a point given in the car's own space; strength 0..1. */
    hit(point, strength = 0.5) {
      const reach = 0.45 + strength * 0.4, deep = 0.2 * scClamp(strength, 0, 1);
      for (const shell of shells) {
        shell.geometry.computeBoundingSphere();
        const ball = shell.geometry.boundingSphere;
        if (Math.hypot(ball.center.x - point.x, ball.center.y - point.y, ball.center.z - point.z) > ball.radius + reach) continue;
        // Shapes are shared between cars of a kind, so a car takes its own copy before it is first bent.
        if (!bent.has(shell)) { bent.set(shell, shell.geometry); shell.geometry = shell.geometry.clone(); }
        const p = shell.geometry.attributes.position;
        let touched = false;
        for (let i = 0; i < p.count; i += 1) {
          const x = p.getX(i), y = p.getY(i), z = p.getZ(i), d = Math.hypot(x - point.x, y - point.y, z - point.z);
          if (d >= reach) continue;
          // Every material moves by the same rule of place alone, so panels do not come apart.
          const k = (1 - d / reach) ** 1.5 * deep, crumple = 1 + 0.5 * Math.sin(x * 7 + z * 6) * Math.sin(y * 9 - z * 5);
          const tx = -x, ty = 0.55 - y, tz = -z * 0.5, l = Math.hypot(tx, ty, tz) || 1;
          p.setXYZ(i, x + (tx / l) * k * crumple, y + (ty / l) * k * crumple * 0.5, z + (tz / l) * k * crumple);
          touched = true;
        }
        if (touched) { p.needsUpdate = true; shell.geometry.computeVertexNormals(); shell.geometry.computeBoundingSphere(); }
      }
      wears.glass.roughness = Math.min(0.45, wears.glass.roughness + strength * 0.12);
      wears.paint.clearcoatRoughness = Math.min(0.3, wears.paint.clearcoatRoughness + strength * 0.05);
    },
    repair() {
      for (const [shell, whole] of bent) { shell.geometry.dispose(); shell.geometry = whole; }
      bent.clear(); wears.glass.roughness = 0.02; wears.paint.clearcoatRoughness = 0.03;
    },
  };
  return car;
}

export { supercar, SUPERCARS };
export { scCurve, SC_SPEC };
