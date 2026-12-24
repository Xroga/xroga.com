/**
 * xroga-3d and xroga-motion, written into a build when it imports them (see helpers.ts). Both are Xroga's own code; the
 * ideas come from the projects studied for Workspace Batch 6 (docs/xroga/donor-study/BATCH6-AUDIT-20261223.md).
 */

/** The text of ../model3d/touching.js without its export, so an app checks its models exactly as Xroga does. A test compares the two. */
const TOUCHING = String.raw`
function touching(parts, options) {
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
`;

const STAGE = String.raw`
/** The shapes of a three.js object in one shared space, each with the nearest name above it. */
function partsOf(root) {
  const out = [], count = {};
  root.updateMatrixWorld(true);
  root.traverse((item) => {
    const place = item.isMesh && item.geometry && item.geometry.getAttribute('position');
    if (!place) return;
    let name = '', shown = true;
    for (let up = item; up; up = up.parent) { if (!up.visible) shown = false; if (!name && up.name && up !== root.parent) name = up.name; if (up === root) break; }
    if (!shown) return;
    if (!name) { count.part = (count.part || 0) + 1; name = 'part ' + count.part; }
    const index = item.geometry.index ? Array.from(item.geometry.index.array) : undefined, copies = item.isInstancedMesh ? item.count : 1;
    for (let c = 0; c < copies; c++) {
      const w = item.matrixWorld.elements, own = item.isInstancedMesh ? item.instanceMatrix.array.subarray(c * 16, c * 16 + 16) : null, positions = new Float64Array(place.count * 3);
      for (let i = 0; i < place.count; i++) {
        let x = place.getX(i), y = place.getY(i), z = place.getZ(i);
        for (const m of own ? [own, w] : [w]) { const a = m[0] * x + m[4] * y + m[8] * z + m[12], b = m[1] * x + m[5] * y + m[9] * z + m[13]; z = m[2] * x + m[6] * y + m[10] * z + m[14]; x = a; y = b; }
        positions[i * 3] = x; positions[i * 3 + 1] = y; positions[i * 3 + 2] = z;
      }
      out.push({ name: copies > 1 ? name + ' ' + (c + 1) : name, positions, index });
    }
  });
  return out;
}

/**
 * Whether a model is whole. options: { joints: [['Leg', 'Seat']], parts: ['Seat'], size: { height: 0.86 }, separate: true
 * for a scene of several objects, tolerance }. Gives { ok, problems, groups, size }; each problem says how to mend it.
 */
function checkModel(root, options) {
  const o = options || {}, parts = partsOf(root), found = touching(parts, o), problems = [];
  const say = (v) => String(Math.round(v * 10000) / 10000), moved = (m) => (m ? '; move it by ' + m.map(say).join(', ') : '');
  if (!parts.length) problems.push('The model has no visible shapes.');
  found.skipped.forEach((name) => problems.push(name + ' has no usable shape: a corner without a position, or no faces.'));
  (o.parts || []).forEach((name) => { if (!root.getObjectByName(name)) problems.push('The part ' + name + ' is missing.'); });
  found.joints.forEach((j) => { if (j.missing) problems.push('The part ' + j.missing + ' is missing.'); else if (!j.touches) problems.push(j.a + ' does not touch ' + j.b + (j.gap === null ? '' : ': the gap is ' + say(j.gap) + moved(j.move))); });
  if (found.complete) found.groups.slice(1).forEach((g) => { if (!(o.separate && g.stands)) problems.push(g.parts.slice(0, 5).join(', ') + ' is loose: it touches nothing else' + (g.gap ? '. The nearest is ' + g.nearest + ', ' + say(g.gap) + ' away' + moved(g.move) : '')); });
  [['width', 0], ['height', 1], ['depth', 2]].forEach(([word, k]) => { const want = o.size && o.size[word]; if (want && Math.abs(found.size[k] - want) > want * 0.02) problems.push('The ' + word + ' is ' + say(found.size[k]) + ' and should be ' + say(want) + '.'); });
  return Object.assign(found, { ok: !problems.length && found.complete, problems });
}

/** Checks a finished model once and reports what is wrong as an error of the page, so it is seen and mended. */
function mustBeWhole(root, options) {
  const result = checkModel(root, options);
  if (result.problems.length) { const error = new Error('3D model: ' + result.problems.slice(0, 8).join(' ')); if (typeof reportError === 'function') reportError(error); else console.error(error); }
  return result;
}

/**
 * A place for a 3D scene inside an element: sized with it, drawn only when something changed, still while it is out of
 * sight, and lighter on a slow device. options: { controls: OrbitControls, background, message, maxRatio }.
 * Gives { scene, camera, renderer, controls, invalidate, onFrame, fit, picture, dispose }, or null without WebGL.
 */
function openStage(THREE, element, options) {
  const o = options || {};
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: !o.background }); } catch (error) {
    const note = document.createElement('p');
    note.textContent = o.message || 'This device cannot show 3D.';
    element.append(note);
    return null;
  }
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(40, 1, 0.01, 1000), moving = new Set(), canvas = renderer.domElement;
  if (o.background) scene.background = new THREE.Color(o.background);
  canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:pan-y';
  element.append(canvas);
  const best = Math.min(o.maxRatio || 2, window.devicePixelRatio || 1);
  let ratio = best, seen = true, asked = 0, last = 0, slow = 0, quick = 0, gone = false;
  const draw = (now) => {
    asked = 0;
    if (gone || !seen) { last = 0; return; }
    const step = last ? Math.min((now - last) / 1000, 0.1) : 0;
    let more = false;
    moving.forEach((run) => { if (run(step, now / 1000) !== false) more = true; else moving.delete(run); });
    if (controls && controls.enableDamping && controls.update()) more = true;
    renderer.render(scene, camera);
    // Sharpness drops after a slow second and returns only after a long quick spell, so it never flickers between the two.
    if (more && last) {
      const ms = now - last;
      if (ms > 28) { slow++; quick = 0; } else { quick++; if (slow) slow -= 0.5; }
      if (slow > 40 && ratio > 1) { ratio = Math.max(1, ratio * 0.75); slow = 0; size(); } else if (quick > 600 && ratio < best) { ratio = Math.min(best, ratio * 1.15); quick = 0; size(); }
    }
    last = more ? now : 0;
    if (more) invalidate();
  };
  const invalidate = () => { if (!asked && !gone) asked = requestAnimationFrame(draw); };
  const size = () => {
    const w = element.clientWidth || 1, h = element.clientHeight || Math.round(w * 0.66);
    renderer.setPixelRatio(ratio); renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    invalidate();
  };
  const controls = o.controls ? new o.controls(camera, canvas) : null;
  if (controls) controls.addEventListener('change', invalidate);
  const sized = new ResizeObserver(size), watched = new IntersectionObserver((list) => { seen = list[list.length - 1].isIntersecting; if (seen) invalidate(); });
  sized.observe(element); watched.observe(element);
  const lost = (event) => event.preventDefault();
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', invalidate);
  size();
  return {
    scene, camera, renderer, controls, invalidate,
    /** Runs on every drawn frame with the seconds since the last one; return false when it is finished. */
    onFrame(run) { moving.add(run); invalidate(); return () => moving.delete(run); },
    /** Puts the whole object in view, seen from a direction such as [1, 0.6, 1.4]. */
    fit(object, from, room) {
      const box = new THREE.Box3().setFromObject(object), middle = box.getCenter(new THREE.Vector3()), radius = box.getSize(new THREE.Vector3()).length() / 2 || 1;
      const angle = Math.min(camera.fov, 2 * Math.atan(Math.tan((camera.fov * Math.PI) / 360) * camera.aspect) * (180 / Math.PI)) * (Math.PI / 360), way = new THREE.Vector3().fromArray(from || [1, 0.6, 1.4]).normalize();
      const far = (radius * (room || 1.1)) / Math.sin(angle);
      camera.near = far / 100; camera.far = far * 20;
      camera.position.copy(middle).addScaledVector(way, far); camera.lookAt(middle); camera.updateProjectionMatrix();
      if (controls) { controls.target.copy(middle); controls.update(); }
      invalidate();
    },
    /** The view as a PNG of any width, whatever the size on screen. */
    async picture(width) {
      const w = width || 1600, h = Math.round(w / camera.aspect);
      renderer.setPixelRatio(1); renderer.setSize(w, h, false); renderer.render(scene, camera);
      const made = new Promise((done) => canvas.toBlob(done, 'image/png'));
      size();
      return made;
    },
    dispose() {
      gone = true; cancelAnimationFrame(asked); sized.disconnect(); watched.disconnect(); if (controls) controls.dispose();
      canvas.removeEventListener('webglcontextlost', lost);
      release(scene); renderer.dispose(); canvas.remove();
    },
  };
}

/** Frees the graphics memory of an object that is taken away. Pass what other objects still use in keep. */
function release(root, keep) {
  const kept = new Set(keep || []), done = new Set();
  const free = (thing) => { if (thing && thing.dispose && !kept.has(thing) && !done.has(thing)) { done.add(thing); thing.dispose(); } };
  root.traverse((item) => {
    free(item.geometry);
    [].concat(item.material || []).forEach((material) => { if (kept.has(material)) return; Object.values(material).forEach((value) => { if (value && value.isTexture) free(value); }); free(material); });
  });
}

/** Moves the parts of a model apart (1 is a full exploded view) and back; 0 always gives the exact first places. */
function explode(THREE, root, amount, options) {
  const o = options || {};
  root.updateMatrixWorld(true);
  if (!root.userData.apart) {
    const middle = new THREE.Box3().setFromObject(root).getCenter(new THREE.Vector3());
    const parts = (o.parts || root.children).map((part) => ({ part, home: part.position.clone(), way: new THREE.Box3().setFromObject(part).getCenter(new THREE.Vector3()).sub(middle) }));
    Object.defineProperty(root.userData, 'apart', { value: parts, configurable: true, enumerable: false });
  }
  root.userData.apart.forEach(({ part, home, way }) => {
    part.position.copy(home);
    if (!amount) return;
    // The way is known in the space of the scene; a part is placed in the space of what holds it.
    const turn = new THREE.Matrix3().setFromMatrix4(part.parent.matrixWorld).invert();
    part.position.add(way.clone().multiplyScalar(amount * (o.reach || 1)).applyMatrix3(turn));
  });
  root.updateMatrixWorld(true);
}

/**
 * Where a label or picture was put on a model, kept by the face it is on, so it stays there when the model moves, is
 * scaled or is loaded again: anchorAt(hit) from a Raycaster hit, then placeAt(THREE, root, anchor) gives its place now.
 */
function anchorAt(hit, turn, scale) {
  if (!hit || !hit.face) return null;
  const mesh = hit.object, at = mesh.geometry.getAttribute('position'), face = [hit.face.a, hit.face.b, hit.face.c], p = mesh.worldToLocal(hit.point.clone());
  const v = face.map((i) => [at.getX(i), at.getY(i), at.getZ(i)]), minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], by = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const s = minus(v[1], v[0]), t = minus(v[2], v[0]), q = minus([p.x, p.y, p.z], v[0]), d = by(s, s) * by(t, t) - by(s, t) ** 2 || 1;
  const b = (by(t, t) * by(q, s) - by(s, t) * by(q, t)) / d, c = (by(s, s) * by(q, t) - by(s, t) * by(q, s)) / d;
  return { part: mesh.name, face, share: [1 - b - c, b, c], turn: turn || 0, scale: scale || 1 };
}
function placeAt(THREE, root, anchor) {
  const mesh = anchor && root.getObjectByName(anchor.part), at = mesh && mesh.geometry && mesh.geometry.getAttribute('position');
  if (!at || anchor.face.some((i) => i >= at.count)) return null;
  mesh.updateWorldMatrix(true, false);
  const v = anchor.face.map((i) => new THREE.Vector3().fromBufferAttribute(at, i).applyMatrix4(mesh.matrixWorld));
  const position = new THREE.Vector3();
  v.forEach((corner, i) => position.addScaledVector(corner, anchor.share[i]));
  const normal = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0])).normalize();
  const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), anchor.turn));
  return { position, normal, quaternion, scale: anchor.scale };
}

/**
 * A chosen configuration as short text for a link, and back. catalogue: { revision, options: { colour: ['red', 'blue'] } }.
 * What the catalogue no longer has comes back in missing, for the person to choose again; nothing is replaced silently.
 */
function saveChoices(choices, catalogue) {
  return encodeURIComponent(JSON.stringify({ r: catalogue.revision, c: choices }));
}
function readChoices(text, catalogue) {
  let saved = null;
  try { saved = JSON.parse(text.indexOf('%') < 0 ? text : decodeURIComponent(text)); } catch (error) { saved = null; }
  if (!saved || typeof saved.c !== 'object' || !saved.c) return { choices: {}, missing: [], changed: false, readable: false };
  const choices = {}, missing = [];
  Object.keys(saved.c).forEach((option) => { const allowed = Object.prototype.hasOwnProperty.call(catalogue.options, option) && catalogue.options[option]; if (allowed && allowed.indexOf(saved.c[option]) >= 0) choices[option] = saved.c[option]; else missing.push({ option, value: String(saved.c[option]).slice(0, 80) }); });
  return { choices, missing, changed: saved.r !== catalogue.revision, readable: true };
}
`;

const MOTION = String.raw`
const calm = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** One clock for everything that moves on the page; it stops by itself when nothing does. Return false to leave it. */
const running = new Set();
let ticking = 0, before = 0;
function tick(now) {
  const step = before ? Math.min((now - before) / 1000, 0.1) : 0;
  before = now;
  running.forEach((run) => { if (run(step) === false) running.delete(run); });
  ticking = running.size ? requestAnimationFrame(tick) : 0;
  if (!ticking) before = 0;
}
function onTick(run) {
  running.add(run);
  if (!ticking) ticking = requestAnimationFrame(tick);
  return () => running.delete(run);
}

const EASE = {
  linear: (t) => t, in: (t) => t * t * t, out: (t) => 1 - Math.pow(1 - t, 3), inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  back: (t) => 1 + 2.70158 * Math.pow(t - 1, 3) + 1.70158 * Math.pow(t - 1, 2),
  spring: (t) => (t >= 1 ? 1 : 1 - Math.exp(-6 * t) * Math.cos(10 * t)),
};

/**
 * A timeline whose picture at any second is always the same, so it can be scrubbed, tied to scrolling or saved frame by
 * frame. Each move: { target: element, list, selector or plain object, at, for, from: { x, y, scale, rotate, opacity,
 * '--name', 'position.x' }, to, ease, stagger }. Gives { duration, seek, play, pause, frames, scrub, time }.
 */
function timeline(moves, options) {
  const o = options || {}, tracks = [], first = new Map();
  moves.forEach((move) => {
    const list = typeof move.target === 'string' ? Array.from(document.querySelectorAll(move.target)) : move.target && move.target.length !== undefined && !move.target.nodeType ? Array.from(move.target) : [move.target];
    list.forEach((target, i) => { if (target) tracks.push({ target, start: (move.at || 0) + i * (move.stagger || 0), length: move.for === undefined ? 0.6 : move.for, from: move.from || {}, to: move.to || {}, ease: typeof move.ease === 'function' ? move.ease : EASE[move.ease || 'out'] || EASE.out }); });
  });
  const styled = (target) => target.style && target.setAttribute, still = { x: 0, y: 0, scale: 1, scaleX: 1, scaleY: 1, rotate: 0, opacity: 1 };
  const owner = (target, path) => path.split('.').slice(0, -1).reduce((at, key) => at[key], target);
  const read = (target, name) => {
    if (styled(target)) return name in still ? still[name] : parseFloat(getComputedStyle(target).getPropertyValue(name)) || 0;
    return owner(target, name)[name.split('.').pop()];
  };
  tracks.forEach((track) => { track.names = Array.from(new Set(Object.keys(track.from).concat(Object.keys(track.to)))); if (!first.has(track.target)) first.set(track.target, {}); const known = first.get(track.target); track.names.forEach((name) => { if (known[name] === undefined) known[name] = read(track.target, name); }); });
  tracks.sort((a, b) => a.start - b.start);
  const duration = o.duration || tracks.reduce((most, track) => Math.max(most, track.start + track.length), 0);
  let time = 0, stop = null;
  const seek = (seconds) => {
    time = Math.max(0, Math.min(duration, seconds));
    const now = new Map();
    tracks.forEach((track) => {
      if (!now.has(track.target)) now.set(track.target, {});
      const values = now.get(track.target), base = first.get(track.target), t = track.length ? Math.max(0, Math.min(1, (time - track.start) / track.length)) : time >= track.start ? 1 : 0;
      track.names.forEach((name) => {
        // Before a later move starts, what an earlier one left stands.
        if (time < track.start && values[name] !== undefined) return;
        const a = track.from[name] !== undefined ? track.from[name] : values[name] !== undefined ? values[name] : base[name], b = track.to[name] !== undefined ? track.to[name] : base[name];
        values[name] = t <= 0 ? a : t >= 1 ? b : a + (b - a) * track.ease(t);
      });
    });
    now.forEach((values, target) => {
      if (!styled(target)) { Object.keys(values).forEach((name) => { owner(target, name)[name.split('.').pop()] = values[name]; }); return; }
      if (['x', 'y', 'scale', 'scaleX', 'scaleY', 'rotate'].some((name) => name in values)) { const v = Object.assign({}, still, values); target.style.transform = 'translate(' + v.x + 'px, ' + v.y + 'px) rotate(' + v.rotate + 'deg) scale(' + v.scale * v.scaleX + ', ' + v.scale * v.scaleY + ')'; }
      Object.keys(values).forEach((name) => { if (name === 'opacity') target.style.opacity = values[name]; else if (!(name in still)) target.style.setProperty(name, values[name]); });
    });
    if (o.onChange) o.onChange(time);
  };
  const pause = () => { if (stop) stop(); stop = null; };
  const line = {
    duration, seek, pause,
    get time() { return time; },
    /** Resolves when it has finished. A person who asked for less motion sees the end at once. */
    play(from) {
      pause();
      if (calm()) { seek(duration); return Promise.resolve(); }
      seek(from === undefined ? (time >= duration ? 0 : time) : from);
      return new Promise((done) => { stop = onTick((step) => { seek(time + step); if (time < duration) return true; if (o.loop) { seek(0); return true; } done(); return false; }); });
    },
    /** Every frame in order, drawn at its exact time however long that takes: for saving a video or pictures. */
    async frames(fps, save) { pause(); const total = Math.round(duration * fps); for (let i = 0; i <= total; i++) { seek(i / fps); await save(i, i / fps); } },
    /** Follows the scrolling past an element: 0 when it enters the window, the end when it leaves. */
    scrub(element, ends) {
      const e = ends || {}, begin = e.start === undefined ? 1 : e.start, finish = e.end === undefined ? 0 : e.end, soft = e.soft === undefined ? 12 : e.soft;
      let stopped = false, live = false, settled = false;
      const where = () => { const box = element.getBoundingClientRect(), tall = innerHeight, from = box.top - tall * begin, to = box.bottom - tall * finish; return Math.max(0, Math.min(1, from === to ? 0 : -from / (to - from))) * duration; };
      const follow = () => {
        if (live || stopped) return;
        live = true;
        onTick((step) => {
          if (stopped) return (live = false);
          const want = where(), left = want - time;
          // The same softness on a 60 and a 144 Hz screen, and an end to it, so a still page costs nothing.
          if (!settled || calm() || !soft || Math.abs(left) < duration * 0.0005) { settled = true; seek(want); return (live = false); }
          seek(time + left * (1 - Math.exp(-soft * (step || 0.016))));
          return true;
        });
      };
      addEventListener('scroll', follow, { passive: true }); addEventListener('resize', follow);
      follow();
      return () => { stopped = true; removeEventListener('scroll', follow); removeEventListener('resize', follow); };
    },
  };
  if (o.start !== false) seek(0);
  return line;
}

/** Splits an element's text for animating: whole letters in every script (emoji and accents too), read aloud as one text. */
function splitText(element, by) {
  const text = element.textContent, unit = by === 'letters' ? 'grapheme' : 'word', out = [];
  const pieces = typeof Intl !== 'undefined' && Intl.Segmenter ? Array.from(new Intl.Segmenter(document.documentElement.lang || undefined, { granularity: unit }).segment(text), (s) => s.segment) : unit === 'word' ? text.split(/(\s+)/) : Array.from(text);
  // Joined scripts change shape when letters stand apart, so there the words are the smallest piece.
  if (unit === 'grapheme' && /[\u0590-\u08FF\u0900-\u0DFF]/.test(text)) return splitText(element, 'words');
  const whole = document.createElement('span'), shown = document.createElement('span');
  whole.textContent = text;
  whole.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
  shown.setAttribute('aria-hidden', 'true');
  pieces.forEach((piece) => { if (/^\s+$/.test(piece)) { shown.append(piece); return; } const span = document.createElement('span'); span.textContent = piece; span.style.display = 'inline-block'; shown.append(span); out.push(span); });
  element.replaceChildren(whole, shown);
  return out;
}
`;

export const XROGA_3D = { body: TOUCHING + STAGE, names: ['touching', 'partsOf', 'checkModel', 'mustBeWhole', 'openStage', 'release', 'explode', 'anchorAt', 'placeAt', 'saveChoices', 'readChoices'], global: 'xroga3d' } as const;
export const XROGA_MOTION = { body: MOTION, names: ['timeline', 'onTick', 'splitText'], global: 'xrogaMotion' } as const;
