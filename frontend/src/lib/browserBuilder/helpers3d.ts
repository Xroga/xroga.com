/**
 * xroga-3d, written into a build when it imports it (see helpers.ts). It is Xroga's own code; the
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
 * A chosen configuration as short text for a link, and back. catalogue: { revision, options: { colour: ['red', 'blue'] },
 * defaults: { colour: 'red' } }. What is as usual is left out of the link.
 * What the catalogue no longer has comes back in missing, for the person to choose again; nothing is replaced silently.
 */
function saveChoices(choices, catalogue) {
  const usual = catalogue.defaults || {}, own = {};
  Object.keys(choices).forEach((option) => { if (choices[option] !== usual[option]) own[option] = choices[option]; });
  return encodeURIComponent(JSON.stringify({ r: catalogue.revision, c: own }));
}
function readChoices(text, catalogue) {
  let saved = null;
  try { saved = JSON.parse(text.indexOf('%') < 0 ? text : decodeURIComponent(text)); } catch (error) { saved = null; }
  if (!saved || typeof saved.c !== 'object' || !saved.c) return { choices: {}, missing: [], changed: false, readable: false };
  const choices = Object.assign({}, catalogue.defaults), missing = [];
  Object.keys(saved.c).forEach((option) => { const allowed = Object.prototype.hasOwnProperty.call(catalogue.options, option) && catalogue.options[option]; if (allowed && allowed.indexOf(saved.c[option]) >= 0) choices[option] = saved.c[option]; else missing.push({ option, value: String(saved.c[option]).slice(0, 80) }); });
  return { choices, missing, changed: saved.r !== catalogue.revision, readable: true };
}

/**
 * Studio light that is drawn once into the scene's surroundings, so metal, glass and paint have something to reflect and
 * no picture has to be loaded. kind: 'soft', 'product', 'warm', 'night', or your own list of panels
 * { at: [x, y, z], size: [w, h], colour, power }. Gives back a function that takes it away.
 */
function studio(THREE, stage, kind, options) {
  const o = options || {}, SETS = {
    soft: { base: '#d9dde3', panels: [{ at: [0, 5, 0], size: [9, 9], power: 3 }, { at: [6, 2, 3], size: [4, 5], power: 2 }, { at: [-6, 2, 3], size: [4, 5], power: 1.5 }] },
    product: { base: '#7d828a', panels: [{ at: [0, 5, 1], size: [6, 3], power: 7 }, { at: [6, 1.5, 1], size: [1.2, 6], power: 8 }, { at: [-6, 1.5, 1], size: [1.2, 6], power: 6 }, { at: [0, 1, -6], size: [8, 1], power: 3 }] },
    warm: { base: '#8a6f5c', panels: [{ at: [5, 2, 4], size: [4, 4], colour: '#ffb874', power: 7 }, { at: [-6, 3, 1], size: [5, 5], colour: '#9db7ff', power: 1.6 }, { at: [0, 6, 0], size: [6, 6], colour: '#ffe2c4', power: 2 }] },
    night: { base: '#0b0d14', panels: [{ at: [6, 2, 0], size: [1, 7], colour: '#5aa2ff', power: 9 }, { at: [-6, 2, 0], size: [1, 7], colour: '#ff5ac8', power: 8 }, { at: [0, 6, -1], size: [5, 1], power: 4 }] },
  };
  const set = Array.isArray(kind) ? { base: o.base || '#60646b', panels: kind } : SETS[kind || 'soft'] || SETS.soft, room = new THREE.Scene();
  room.background = new THREE.Color(set.base);
  set.panels.forEach((panel) => {
    const light = new THREE.Mesh(new THREE.PlaneGeometry(panel.size[0], panel.size[1]), new THREE.MeshBasicMaterial({ color: new THREE.Color(panel.colour || '#ffffff').multiplyScalar(panel.power || 1), side: THREE.DoubleSide }));
    light.position.fromArray(panel.at); light.lookAt(0, 0, 0); room.add(light);
  });
  const maker = new THREE.PMREMGenerator(stage.renderer), made = maker.fromScene(room, 0.03), old = stage.scene.environment;
  stage.scene.environment = made.texture;
  if ('environmentIntensity' in stage.scene) stage.scene.environmentIntensity = o.power || 1;
  stage.renderer.toneMapping = THREE.ACESFilmicToneMapping; stage.renderer.toneMappingExposure = o.exposure || 1;
  release(room); maker.dispose(); stage.invalidate();
  return () => { if (stage.scene.environment === made.texture) stage.scene.environment = old; made.dispose(); stage.invalidate(); };
}

const SURFACES = {
  plastic: { roughness: 0.35, clearcoat: 0.3 }, matte: { roughness: 0.9 }, rubber: { roughness: 0.95, specularIntensity: 0.3 }, ceramic: { roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.05 }, paint: { roughness: 0.4, metalness: 0.5, clearcoat: 1, clearcoatRoughness: 0.03 },
  metal: { roughness: 0.35, metalness: 1 }, chrome: { roughness: 0.03, metalness: 1 }, brushed: { roughness: 0.4, metalness: 1, anisotropy: 0.8 }, gold: { colour: '#ffcf70', roughness: 0.2, metalness: 1 }, copper: { colour: '#e39a72', roughness: 0.25, metalness: 1 },
  wood: { roughness: 0.6, clearcoat: 0.15, clearcoatRoughness: 0.4 }, leather: { roughness: 0.55, sheen: 0.2 }, fabric: { roughness: 1, sheen: 0.6, sheenRoughness: 0.7 }, velvet: { roughness: 1, sheen: 1, sheenRoughness: 0.3 },
  glass: { roughness: 0.02, transmission: 1, thickness: 0.05, ior: 1.5 }, frosted: { roughness: 0.45, transmission: 1, thickness: 0.05, ior: 1.45 }, stone: { roughness: 0.8 }, skin: { roughness: 0.6, sheen: 0.25 }, glow: { roughness: 1, emissiveIntensity: 2 },
};
/** A material that looks like something: surface(THREE, 'velvet', '#7a1f2b', { map }). */
function surface(THREE, kind, colour, more) {
  const s = Object.assign({}, SURFACES[kind] || SURFACES.plastic), tint = new THREE.Color(colour || s.colour || '#ffffff');
  delete s.colour;
  const made = new THREE.MeshPhysicalMaterial(Object.assign(s, more || {}));
  made.color.copy(tint); made.name = kind;
  if (s.sheen) made.sheenColor.copy(tint).lerp(new THREE.Color('#ffffff'), 0.4);
  if (kind === 'glow') made.emissive.copy(tint);
  return made;
}

/** Changes a material softly instead of at a jump: repaint(THREE, stage, material, { color: '#204030', roughness: 0.2 }, 0.4). */
function repaint(THREE, stage, material, changes, seconds) {
  const names = Object.keys(changes), first = {}, last = {}, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  names.forEach((name) => { const now = material[name]; first[name] = now && now.isColor ? now.clone() : now; last[name] = now && now.isColor ? new THREE.Color(changes[name]) : changes[name]; });
  const job = (material.userData.job = {}), put = (t) => names.forEach((name) => { if (last[name] && last[name].isColor) material[name].copy(first[name]).lerp(last[name], t); else if (typeof first[name] === 'number') material[name] = first[name] + (last[name] - first[name]) * t; else if (t >= 1) { material[name] = last[name]; material.needsUpdate = true; } });
  Object.defineProperty(material.userData, 'job', { value: job, enumerable: false, configurable: true, writable: true });
  let at = 0;
  if (calm || seconds === 0) { put(1); stage.invalidate(); return; }
  stage.onFrame((step) => { if (material.userData.job !== job) return false; at = Math.min(1, at + step / (seconds || 0.4)); put(1 - Math.pow(1 - at, 3)); return at < 1; });
}

/**
 * A texture made in the browser, the same for the same seed and without a seam when it repeats: grain(THREE, 'wood',
 * { colour: '#9a6b42', repeat: [2, 1] }) gives { map, bumpMap } for a material. Kinds: wood, weave, knit, leather, noise,
 * brushed, carbon, stone, checker.
 */
function grain(THREE, kind, options) {
  const o = options || {}, n = o.size || 512, seed = o.seed || 1, tint = new THREE.Color(o.colour || '#ffffff').getRGB({ r: 0, g: 0, b: 0 }, THREE.SRGBColorSpace), dots = (x, y, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s + seed * 97, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
  // Smooth chance on a grid that goes round, so the right edge meets the left one.
  const soft = (u, v, cu, cv, s) => { const x = u * cu, y = v * cv, i = Math.floor(x), k = Math.floor(y), a = x - i, b = y - k, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b), at = (dx, dy) => dots((((i + dx) % cu) + cu) % cu, (((k + dy) % cv) + cv) % cv, s); return (at(0, 0) * (1 - p) + at(1, 0) * p) * (1 - q) + (at(0, 1) * (1 - p) + at(1, 1) * p) * q; };
  const cloud = (u, v, cu, cv) => (soft(u, v, cu, cv, 1) * 8 + soft(u, v, cu * 2, cv * 2, 2) * 4 + soft(u, v, cu * 4, cv * 4, 3) * 2 + soft(u, v, cu * 8, cv * 8, 4)) / 15, TAU = Math.PI * 2;
  const KINDS = {
    wood: (u, v) => { const ring = Math.sin((u * 7 + cloud(u, v, 4, 2) * 2.2) * TAU) * 0.5 + 0.5, fibre = soft(u, v, 200, 5, 7); return [0.5 + ring * 0.32 + fibre * 0.18, 0.4 + fibre * 0.6]; },
    weave: (u, v) => { const x = u * 48, y = v * 48, over = (Math.floor(x) + Math.floor(y)) % 2, a = Math.sin((over ? y : x) * Math.PI) ** 2, b = Math.sin((over ? x : y) * Math.PI) ** 2; const h = 0.35 + 0.65 * Math.abs(a) * (0.6 + 0.4 * b); return [0.72 + h * 0.28 - dots(Math.floor(x), Math.floor(y), 5) * 0.08, h]; },
    knit: (u, v) => { const x = u * 24, y = v * 32 + Math.abs((x % 1) - 0.5) * 1.4, h = (Math.sin(y * TAU) * 0.5 + 0.5) * Math.sin((x % 1) * Math.PI); return [0.7 + h * 0.3, h]; },
    leather: (u, v) => { let near = 9, next = 9; const c = 40, x = u * c, y = v * c, i = Math.floor(x), k = Math.floor(y); for (let dx = -1; dx < 2; dx++) for (let dy = -1; dy < 2; dy++) { const a = (i + dx + c) % c, b = (k + dy + c) % c, d = Math.hypot(i + dx + dots(a, b, 1) - x, k + dy + dots(a, b, 2) - y); if (d < near) { next = near; near = d; } else if (d < next) next = d; } const h = Math.min(1, (next - near) * 2.2); return [0.86 + h * 0.14, h]; },
    noise: (u, v) => { const h = cloud(u, v, 8, 8); return [0.8 + h * 0.2, h]; },
    brushed: (u, v) => { const h = soft(u, v, 3, n / 2, 3) * 0.6 + soft(u, v, 6, n / 4, 4) * 0.4; return [0.88 + h * 0.12, h]; },
    carbon: (u, v) => { const x = u * 32, y = v * 32, twill = (Math.floor(x) + Math.floor(y)) % 4 < 2, h = Math.sin((twill ? x : y) * Math.PI) ** 2; return [twill ? 0.5 + h * 0.3 : 0.2 + h * 0.25, h]; },
    stone: (u, v) => { const h = cloud(u, v, 6, 6), vein = 1 - Math.min(1, Math.abs(cloud(u, v, 3, 3) - 0.5) * 22); return [0.75 + h * 0.25 - vein * 0.35, h]; },
    checker: (u, v) => { const h = (Math.floor(u * 8) + Math.floor(v * 8)) % 2; return [h ? 1 : 0.55, 1]; },
  };
  const draw = KINDS[kind] || KINDS.noise, sheet = () => { const c = document.createElement('canvas'); c.width = c.height = n; const paper = c.getContext('2d'); return { c, paper, data: paper.createImageData(n, n) }; }, a = sheet(), b = sheet();
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = draw(x / n, y / n), i = (y * n + x) * 4, h = Math.max(0, Math.min(1, v[1])) * 255; a.data.data[i] = tint.r * v[0] * 255; a.data.data[i + 1] = tint.g * v[0] * 255; a.data.data[i + 2] = tint.b * v[0] * 255; b.data.data[i] = b.data.data[i + 1] = b.data.data[i + 2] = h; a.data.data[i + 3] = b.data.data[i + 3] = 255; }
  return Object.fromEntries([['map', a], ['bumpMap', b]].map(([name, one]) => { one.paper.putImageData(one.data, 0, 0); const t = new THREE.CanvasTexture(one.c); t.wrapS = t.wrapT = THREE.RepeatWrapping; if (o.repeat) t.repeat.fromArray(o.repeat); t.anisotropy = 8; if (name === 'map') t.colorSpace = THREE.SRGBColorSpace; return [name, t]; }));
}

/** Words as a picture for a label, a print or an engraving (use it as bumpMap): { font, colour, background, width, align }. */
function textPicture(THREE, text, options) {
  const o = options || {}, canvas = document.createElement('canvas'), paper = canvas.getContext('2d'), w = (canvas.width = o.width || 1024), family = o.font || 'system-ui, sans-serif', lines = String(text).split('\n');
  let px = 200;
  paper.font = '600 ' + px + 'px ' + family;
  px = Math.min(o.most || 400, (px * w * 0.92) / Math.max(1, ...lines.map((line) => paper.measureText(line).width)));
  const h = (canvas.height = o.height || Math.ceil(px * 1.25 * lines.length));
  if (o.background) { paper.fillStyle = o.background; paper.fillRect(0, 0, w, h); }
  paper.font = '600 ' + px + 'px ' + family; paper.fillStyle = o.colour || '#ffffff'; paper.textBaseline = 'middle'; paper.textAlign = o.align || 'center';
  const at = o.align === 'left' ? w * 0.04 : o.align === 'right' ? w * 0.96 : w / 2;
  lines.forEach((line, i) => paper.fillText(line, at, h / 2 + (i - (lines.length - 1) / 2) * px * 1.25));
  const made = new THREE.CanvasTexture(canvas);
  made.colorSpace = THREE.SRGBColorSpace; made.anisotropy = 8; made.userData = { aspect: w / h };
  return made;
}

/** Puts a picture on a model where anchorAt found it, wrapped round its shape. Needs DecalGeometry from three/addons/geometries/DecalGeometry.js. */
function decal(THREE, DecalGeometry, root, anchor, picture, width) {
  const place = placeAt(THREE, root, anchor), mesh = place && root.getObjectByName(anchor.part);
  if (!mesh) return null;
  const image = picture.image || {}, tall = width * ((image.height || 1) / (image.width || 1)), turn = new THREE.Euler().setFromQuaternion(place.quaternion);
  const made = new THREE.Mesh(new DecalGeometry(mesh, place.position, turn, new THREE.Vector3(width, tall, Math.max(width, tall) / 2).multiplyScalar(place.scale)), new THREE.MeshStandardMaterial({ map: picture, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 0.6 }));
  // Its corners are in the space of the scene; hung on the part, it moves with it.
  made.name = 'print on ' + anchor.part; made.applyMatrix4(mesh.matrixWorld.clone().invert()); mesh.add(made);
  return made;
}

/**
 * Pointing at, choosing and moving parts. options: { onHover(part, hit), onPick(part, hit), drag: true or a list of names, onDrag(part),
 * mark: colour }. A turn of the camera never counts as a choice. Gives { pick(name), reset, dispose }.
 */
function picker(THREE, stage, root, options) {
  const o = options || {}, ray = new THREE.Raycaster(), at = new THREE.Vector2(), canvas = stage.renderer.domElement, homes = new Map(), lit = new Map();
  let over = null, chosen = null, down = null, held = null;
  const partOf = (item) => { let up = item; while (up && up !== root && !up.name) up = up.parent; return up === root ? item : up; };
  const look = (event) => { const box = canvas.getBoundingClientRect(); at.set(((event.clientX - box.left) / box.width) * 2 - 1, 1 - ((event.clientY - box.top) / box.height) * 2); ray.setFromCamera(at, stage.camera); const hit = ray.intersectObject(root, true).find((one) => { for (let up = one.object; up; up = up.parent) if (!up.visible) return false; return !!one.face; }); return hit ? { part: partOf(hit.object), hit } : null; };
  // Each part is lit by a copy of its material: the same material may be on parts that were not chosen.
  const light = (part, on) => { if (!part || !o.mark) return; part.traverse((item) => { if (!item.isMesh || Array.isArray(item.material)) return; if (on && !lit.has(item) && item.material.emissive) { const copy = item.material.clone(); copy.emissive.set(o.mark); copy.emissiveIntensity = 0.35; lit.set(item, item.material); item.material = copy; } else if (!on && lit.has(item)) { item.material.dispose(); item.material = lit.get(item); lit.delete(item); } }); stage.invalidate(); };
  const choose = (part, hit) => { if (part !== chosen) { light(chosen, false); chosen = part; light(part, true); } if (o.onPick) o.onPick(part, hit || null); };
  const mayMove = (part) => o.drag === true || (Array.isArray(o.drag) && o.drag.indexOf(part.name) >= 0);
  const start = (event) => {
    const found = look(event);
    down = { x: event.clientX, y: event.clientY, found };
    if (!found || !o.drag || !mayMove(found.part)) return;
    const part = found.part, plane = new THREE.Plane().setFromNormalAndCoplanarPoint(stage.camera.getWorldDirection(new THREE.Vector3()).negate(), found.hit.point);
    if (!homes.has(part)) homes.set(part, part.position.clone());
    held = { part, plane, last: found.hit.point.clone() };
    if (stage.controls) stage.controls.enabled = false;
    canvas.setPointerCapture(event.pointerId);
  };
  const move = (event) => {
    if (held) {
      look(event);
      const now = ray.ray.intersectPlane(held.plane, new THREE.Vector3());
      if (!now) return;
      const turn = new THREE.Matrix3().setFromMatrix4(held.part.parent.matrixWorld).invert();
      held.part.position.add(now.clone().sub(held.last).applyMatrix3(turn)); held.last = now;
      if (o.onDrag) o.onDrag(held.part);
      stage.invalidate();
      return;
    }
    if (event.pointerType === 'touch' || event.buttons) return;
    const found = look(event), part = found ? found.part : null;
    canvas.style.cursor = part ? 'pointer' : '';
    if (part !== over) { over = part; if (o.onHover) o.onHover(part, found && found.hit); }
  };
  const end = (event) => { const was = down; down = null; if (held) { held = null; if (stage.controls) stage.controls.enabled = true; } if (was && event.type === 'pointerup' && Math.hypot(event.clientX - was.x, event.clientY - was.y) < 6) choose(was.found ? was.found.part : null, was.found && was.found.hit); };
  const leave = () => { if (over && o.onHover) o.onHover(null, null); over = null; };
  const events = { pointerdown: start, pointermove: move, pointerup: end, pointercancel: end, pointerleave: leave };
  Object.keys(events).forEach((name) => canvas.addEventListener(name, events[name]));
  return {
    /** Chooses by name: for buttons beside the model, so that keyboards and screen readers can choose too. */
    pick(name) { choose((name && root.getObjectByName(name)) || null); },
    reset() { homes.forEach((home, part) => part.position.copy(home)); homes.clear(); stage.invalidate(); },
    dispose() { light(chosen, false); Object.keys(events).forEach((name) => canvas.removeEventListener(name, events[name])); },
  };
}

/** Draws a coloured line round a part, whatever its material: const undo = outline(THREE, stage, part, { colour, width: pixels }). Call undo() to take it away. */
function outline(THREE, stage, part, options) {
  const o = options || {}, made = [], look = new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { ink: { value: new THREE.Color(o.colour || '#1f7aff') }, wide: { value: o.width || 3 }, view: { value: new THREE.Vector2(1, 1) } }, vertexShader: 'uniform float wide; uniform vec2 view; attribute vec3 away; void main() { vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); vec3 n = normalize(normalMatrix * away); vec2 d = (projectionMatrix * vec4(n, 0.0)).xy; p.xy += normalize(d + vec2(1e-6)) * wide * 2.0 / view * p.w; gl_Position = p; }', fragmentShader: 'uniform vec3 ink; void main() { gl_FragColor = vec4(ink, 1.0);\n#include <colorspace_fragment>\n}' });
  const meshes = []; part.traverse((item) => { if (item.isMesh && !item.isSkinnedMesh && !item.isInstancedMesh && item.geometry.getAttribute('position')) meshes.push(item); });
  meshes.forEach((mesh) => {
    const g = new THREE.BufferGeometry(), at = mesh.geometry.getAttribute('position'), index = mesh.geometry.index, sums = new Map(), n = index ? index.count : at.count, v = [0, 1, 2].map(() => new THREE.Vector3()), e = new THREE.Vector3(), f = new THREE.Vector3(), key = (i) => at.getX(i).toFixed(5) + ',' + at.getY(i).toFixed(5) + ',' + at.getZ(i).toFixed(5);
    // Corners in the same place get one direction, or the line would tear open at every edge.
    for (let i = 0; i + 2 < n; i += 3) { const c = [0, 1, 2].map((k) => (index ? index.getX(i + k) : i + k)); c.forEach((a, k) => v[k].fromBufferAttribute(at, a)); e.subVectors(v[1], v[0]).cross(f.subVectors(v[2], v[0])); c.forEach((a) => { const k = key(a); if (!sums.has(k)) sums.set(k, new THREE.Vector3()); sums.get(k).add(e); }); }
    const away = new Float32Array(at.count * 3);
    for (let i = 0; i < at.count; i++) { const s = sums.get(key(i)); if (s && s.lengthSq()) e.copy(s).normalize().toArray(away, i * 3); }
    g.setAttribute('position', at); if (index) g.setIndex(index); g.setAttribute('away', new THREE.BufferAttribute(away, 3));
    const line = new THREE.Mesh(g, look); line.raycast = () => {}; line.name = 'outline'; line.onBeforeRender = (renderer) => { renderer.getSize(look.uniforms.view.value); look.uniformsNeedUpdate = true; }; mesh.add(line); made.push(line);
  });
  stage.invalidate();
  // The places and the index still belong to the part itself, so only what was added here is freed.
  return () => { made.forEach((line) => { if (line.parent) line.parent.remove(line); line.geometry.deleteAttribute('position'); line.geometry.setIndex(null); line.geometry.dispose(); }); look.dispose(); stage.invalidate(); };
}

/** The colour versions a model brought with it (KHR_materials_variants): const looks = await versions(gltf); looks.names; await looks.show('Red'); looks.show(null) gives the first look back. */
function versions(gltf, stage) {
  const known = (gltf.userData && gltf.userData.gltfExtensions && gltf.userData.gltfExtensions.KHR_materials_variants) || {}, names = (known.variants || []).map((v) => v.name), first = new Map();
  return { names, async show(name) {
    const at = names.indexOf(name), jobs = [];
    if (name !== null && at < 0) throw new Error('The model has no version ' + name + '. It has: ' + (names.join(', ') || 'none') + '.');
    gltf.scene.traverse((item) => {
      const list = item.isMesh && item.userData.gltfExtensions && item.userData.gltfExtensions.KHR_materials_variants;
      if (!list) return;
      if (!first.has(item)) first.set(item, item.material);
      const one = name === null ? null : list.mappings.find((m) => m.variants.indexOf(at) >= 0);
      if (!one) { item.material = first.get(item); return; }
      jobs.push(gltf.parser.getDependency('material', one.material).then((material) => { item.material = material; gltf.parser.assignFinalMaterial(item); }));
    });
    await Promise.all(jobs);
    if (stage) stage.invalidate();
  } };
}

/**
 * Keeps ordinary HTML elements on places of the model, so labels stay sharp, readable aloud and clickable. list: [{ element, at: () => Vector3 or a Vector3, part }]. A label whose place is
 * turned away or covered by the model gets the attribute data-behind and lets clicks through; style it, for example with opacity. root: what can cover it. Gives { update, dispose }.
 */
function tags(THREE, stage, root, list, options) {
  const o = options || {}, holder = stage.renderer.domElement.parentElement, ray = new THREE.Raycaster(), p = new THREE.Vector3(), way = new THREE.Vector3(), before = stage.scene.onBeforeRender, was = new THREE.Matrix4();
  if (getComputedStyle(holder).position === 'static') holder.style.position = 'relative';
  list.forEach((one) => { one.element.style.position = 'absolute'; one.element.style.left = '0'; one.element.style.top = '0'; if (one.element.parentElement !== holder) holder.append(one.element); });
  let checked = 0, later = 0;
  const place = (look) => {
    const c = stage.camera, w = holder.clientWidth, h = holder.clientHeight;
    list.forEach((one) => {
      const spot = typeof one.at === 'function' ? one.at() : one.at;
      if (!spot) { one.element.hidden = true; return; }
      p.copy(spot).project(c);
      const inside = p.z > -1 && p.z < 1;
      one.element.hidden = !inside;
      one.element.style.transform = 'translate(-50%, -50%) translate(' + Math.round((p.x + 1) * w * 5) / 10 + 'px, ' + Math.round((1 - p.y) * h * 5) / 10 + 'px)';
      if (!inside || !look) return;
      way.subVectors(spot, c.position); const far = way.length(); ray.set(c.position, way.normalize());
      const hit = ray.intersectObject(root, true).find((one) => { for (let up = one.object; up; up = up.parent) if (!up.visible) return false; return true; }), behind = !!hit && hit.distance < far * (1 - (o.room || 0.01));
      if (behind !== one.behind) { one.behind = behind; one.element.toggleAttribute('data-behind', behind); one.element.style.pointerEvents = behind ? 'none' : ''; }
    });
  };
  // Where a label stands is worked out for every picture; what covers it at most ten times a second, and once more at rest.
  const update = () => { const now = performance.now(), look = now - checked > 100; if (look) checked = now; place(look); clearTimeout(later); if (!look) later = setTimeout(() => { checked = performance.now(); place(true); }, 110); };
  stage.scene.onBeforeRender = function (...rest) { before.apply(this, rest); stage.camera.updateMatrixWorld(); if (rest[2] === stage.camera) update(); };
  stage.invalidate();
  return { update: () => { was.identity(); checked = 0; stage.invalidate(); }, dispose() { clearTimeout(later); stage.scene.onBeforeRender = before; list.forEach((one) => one.element.remove()); } };
}

/**
 * Moves the camera through stops: const go = cameraPath(THREE, stage, [{ position: [x, y, z], target: [x, y, z], at: 0 }, ...]); go(0.5) shows the middle, so scrolling or a slider can drive it, and
 * the same number always gives the same view. here() gives the present view as a stop, to write down while you look for a good one.
 */
function cameraPath(THREE, stage, stops) {
  const vector = (v) => (v.isVector3 ? v.clone() : new THREE.Vector3().fromArray(v)), n = stops.length, times = stops.map((s, i) => (s.at === undefined ? (n > 1 ? i / (n - 1) : 0) : s.at)), aims = stops.map((s) => vector(s.target)), arms = stops.map((s, i) => new THREE.Spherical().setFromVector3(vector(s.position).sub(aims[i])));
  // Round the target and not straight at the next place, or the camera would pass through the object. The shorter way round is taken.
  arms.forEach((arm, i) => { if (!i) return; while (arm.theta - arms[i - 1].theta > Math.PI) arm.theta -= 2 * Math.PI; while (arm.theta - arms[i - 1].theta < -Math.PI) arm.theta += 2 * Math.PI; });
  const curve = (get, i, t) => { const a = get(Math.max(0, i - 1)), b = get(i), c = get(i + 1), d = get(Math.min(n - 1, i + 2)), left = times[Math.max(0, i - 1)], right = times[Math.min(n - 1, i + 2)], len = times[i + 1] - times[i] || 1e-9, m = i ? ((c - a) / (times[i + 1] - left || 1e-9)) * len : 0, k = i + 2 < n ? ((d - b) / (right - times[i] || 1e-9)) * len : 0, u = t * t, w = u * t; return (2 * w - 3 * u + 1) * b + (w - 2 * u + t) * m + (3 * u - 2 * w) * c + (w - u) * k; };
  const go = (at) => {
    const v = Math.max(times[0], Math.min(times[n - 1], at));
    let i = 0; while (i < n - 2 && v > times[i + 1]) i++;
    const t = n > 1 ? (v - times[i]) / (times[i + 1] - times[i] || 1e-9) : 0, on = (get) => (n > 1 ? curve(get, i, t) : get(0)), aim = new THREE.Vector3(on((k) => aims[k].x), on((k) => aims[k].y), on((k) => aims[k].z));
    stage.camera.position.setFromSpherical(new THREE.Spherical(Math.exp(on((k) => Math.log(arms[k].radius || 1e-6))), Math.max(0.001, Math.min(Math.PI - 0.001, on((k) => arms[k].phi))), on((k) => arms[k].theta))).add(aim); stage.camera.lookAt(aim);
    if (stage.controls) stage.controls.target.copy(aim);
    stage.invalidate();
  };
  return go;
}
/** The present view as a stop for cameraPath. */
function here(stage) { const round = (v) => v.toArray().map((n) => Math.round(n * 1000) / 1000), c = stage.camera; return { position: round(c.position), target: stage.controls ? round(stage.controls.target) : round(c.getWorldDirection(c.position.clone()).add(c.position)) }; }

/**
 * How large something is, with thin lines beside it to show. unit: 'mm', 'cm', 'm', 'in' or 'ft'; the model is in metres. Gives { width, height, depth, text, lines, marks: [{ at, text }] }: add lines to
 * the scene and give marks to tags. Sizes come from the real corners, so a turned part is measured as it stands.
 */
function sizesOf(THREE, root, options) {
  const o = options || {}, unit = o.unit || 'cm', by = { mm: 1000, cm: 100, m: 1, in: 1 / 0.0254, ft: 1 / 0.3048 }[unit], box = new THREE.Box3().setFromObject(root, true), size = box.getSize(new THREE.Vector3()), gap = Math.max(size.x, size.y, size.z) * 0.08, a = box.min, b = box.max;
  if (!by) throw new Error('There is no unit ' + unit + '.');
  const say = (n) => { const v = n * by, d = unit === 'mm' ? 0 : unit === 'm' || unit === 'ft' ? 2 : 1; return v.toLocaleString(o.language, { maximumFractionDigits: d }) + ' ' + unit; }, V = (x, y, z) => new THREE.Vector3(x, y, z), z = b.z + gap, x = b.x + gap, end = gap * 0.25;
  const rows = [[V(a.x, a.y, z), V(b.x, a.y, z), V(0, 0, end), size.x], [V(x, a.y, b.z), V(x, b.y, b.z), V(end, 0, 0), size.y], [V(x, a.y, a.z), V(x, a.y, b.z), V(end, 0, 0), size.z]], points = rows.flatMap(([from, to, tick]) => [from, to, from.clone().sub(tick), from.clone().add(tick), to.clone().sub(tick), to.clone().add(tick)]);
  const lines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color: o.colour || '#333333' })); lines.name = 'sizes'; lines.raycast = () => {};
  return { width: size.x, height: size.y, depth: size.z, text: [size.x, size.y, size.z].map(say).join(' \u00d7 '), lines, marks: rows.map(([from, to, tick, n]) => ({ at: from.clone().add(to).multiplyScalar(0.5), text: say(n) })) };
}

/** Brings the camera in from further round and away; ends in the view that fit gave. Still for people who asked for less motion. */
function intro(THREE, stage, seconds, options) {
  const o = options || {}, c = stage.camera, goal = c.position.clone(), aim = stage.controls ? stage.controls.target.clone() : new THREE.Vector3(), arm = new THREE.Spherical().setFromVector3(goal.clone().sub(aim));
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return Promise.resolve();
  let at = 0, over = false;
  const stop = () => { over = true; }, canvas = stage.renderer.domElement;
  canvas.addEventListener('pointerdown', stop, { once: true }); canvas.addEventListener('wheel', stop, { once: true, passive: true });
  return new Promise((done) => stage.onFrame((step) => {
    if (over) { done(); return false; }
    at = Math.min(1, at + step / (seconds || 1.6));
    const left = Math.pow(1 - at, 3);
    c.position.setFromSpherical(new THREE.Spherical(arm.radius * (1 + left * (o.away || 0.6)), Math.max(0.05, arm.phi - left * (o.above || 0.25)), arm.theta - left * (o.round || 1.2))).add(aim); c.lookAt(aim);
    if (at < 1) return true;
    c.position.copy(goal); done(); return false;
  }));
}

/** Turns an object slowly while nobody touches the scene. Gives a function that ends it. */
function idleTurn(stage, object, speed, wait) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  let rest = 0, ended = false;
  const canvas = stage.renderer.domElement, busy = () => { rest = wait === undefined ? 4 : wait; };
  ['pointerdown', 'pointermove', 'wheel'].forEach((name) => canvas.addEventListener(name, busy, { passive: true }));
  const off = stage.onFrame((step) => { if (ended) return false; if (rest > 0) rest -= step; else object.rotation.y += step * (speed || 0.25); return true; });
  return () => { ended = true; off(); ['pointerdown', 'pointermove', 'wheel'].forEach((name) => canvas.removeEventListener(name, busy)); };
}

/** Plays the movements a model brought: const film = player(THREE, stage, gltf.scene, gltf.animations); film.play('Walk'). One movement flows into the next. */
function player(THREE, stage, root, clips) {
  const mixer = new THREE.AnimationMixer(root), actions = {};
  clips.forEach((clip) => { actions[clip.name] = mixer.clipAction(clip); });
  let now = null, off = null, speed = 1;
  const run = () => { if (!off) off = stage.onFrame((step) => { mixer.update(step * speed); if (now && now.isRunning()) return true; off = null; return false; }); };
  mixer.addEventListener('finished', () => stage.invalidate());
  return {
    names: Object.keys(actions),
    /** options: { fade: seconds, speed, once }. */
    play(name, options) {
      const o = options || {}, next = actions[name];
      if (!next) throw new Error('The model has no movement ' + name + '. It has: ' + (Object.keys(actions).join(', ') || 'none') + '.');
      speed = o.speed || 1; next.reset(); next.setLoop(o.once ? THREE.LoopOnce : THREE.LoopRepeat, o.once ? 1 : Infinity); next.clampWhenFinished = !!o.once;
      if (now && now !== next) next.crossFadeFrom(now, o.fade === undefined ? 0.3 : o.fade, false);
      now = next; next.play(); run();
    },
    pause(on) { if (now) { now.paused = on !== false; if (!now.paused) run(); } },
    speed(value) { speed = value; },
    /** Shows one moment, for a slider or for scrolling. */
    seek(name, seconds) { const one = actions[name]; if (!one) return; if (now !== one) { mixer.stopAllAction(); now = one; one.play(); } one.paused = true; one.time = Math.max(0, Math.min(one.getClip().duration, seconds)); mixer.update(0); stage.invalidate(); },
    length: (name) => (actions[name] ? actions[name].getClip().duration : 0),
    stop() { mixer.stopAllAction(); now = null; stage.invalidate(); },
    dispose() { mixer.stopAllAction(); mixer.uncacheRoot(root); if (off) off(); },
  };
}

/** A soft shadow under an object, drawn once from its real shape: far lighter than live shadows. Call its update() after the object changed. */
function groundShadow(THREE, stage, object, options) {
  const o = options || {}, n = o.size || 512, box = new THREE.Box3().setFromObject(object), size = box.getSize(new THREE.Vector3()), middle = box.getCenter(new THREE.Vector3()), wide = Math.max(size.x, size.z, 1e-6) * 1.8, tall = Math.max(size.y * (o.reach || 0.5), 1e-6);
  const target = () => new THREE.WebGLRenderTarget(n, n), a = target(), b = target(), camera = new THREE.OrthographicCamera(-wide / 2, wide / 2, wide / 2, -wide / 2, 0, tall);
  camera.position.set(middle.x, box.min.y, middle.z); camera.up.set(0, 0, 1); camera.lookAt(middle.x, box.min.y + 1, middle.z);
  const depth = new THREE.MeshDepthMaterial(); depth.side = THREE.DoubleSide;
  depth.onBeforeCompile = (shader) => { shader.fragmentShader = shader.fragmentShader.replace(/gl_FragColor = vec4\( vec3\( 1\.0 - fragCoordZ \), opacity \);/, 'gl_FragColor = vec4( vec3( 0.0 ), 1.0 - fragCoordZ );'); };
  const blur = new THREE.ShaderMaterial({ uniforms: { map: { value: null }, way: { value: new THREE.Vector2() } }, vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'uniform sampler2D map; uniform vec2 way; varying vec2 v; void main() { float s = 0.0; float w = 0.0; for (int i = -8; i <= 8; i++) { float k = exp(-float(i * i) / 32.0); s += texture2D(map, v + way * float(i)).a * k; w += k; } gl_FragColor = vec4(0.0, 0.0, 0.0, s / w); }', depthTest: false, depthWrite: false, blending: THREE.NoBlending });
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blur), flat = new THREE.Scene(), plane = new THREE.Mesh(new THREE.PlaneGeometry(wide, wide), new THREE.MeshBasicMaterial({ map: a.texture, transparent: true, opacity: o.strength || 0.6, depthWrite: false, toneMapped: false }));
  sheet.frustumCulled = false; flat.add(sheet);
  // Seen from below, left and right are swapped; the plane lies face up and is turned to match.
  plane.rotation.x = -Math.PI / 2; plane.scale.y = -1; plane.material.side = THREE.DoubleSide; plane.position.set(middle.x, box.min.y + size.y * 0.001, middle.z); plane.name = 'ground shadow'; plane.renderOrder = -1; plane.raycast = () => {};
  stage.scene.add(plane);
  const update = () => {
    const r = stage.renderer, was = { target: r.getRenderTarget(), background: stage.scene.background, override: stage.scene.overrideMaterial, alpha: r.getClearAlpha(), clear: r.getClearColor(new THREE.Color()), environment: stage.scene.environment }, shown = [];
    stage.scene.children.forEach((item) => { shown.push([item, item.visible]); let has = item === object; item.traverse((one) => { if (one === object) has = true; }); if (!has) item.visible = false; });
    stage.scene.background = null; stage.scene.overrideMaterial = depth; r.setClearColor(0x000000, 0); r.setRenderTarget(a); r.clear(); r.render(stage.scene, camera);
    stage.scene.overrideMaterial = was.override;
    for (let i = 0; i < 2; i++) for (const [from, to, way] of [[a, b, [(o.soft || 1) / n, 0]], [b, a, [0, (o.soft || 1) / n]]]) { blur.uniforms.map.value = from.texture; blur.uniforms.way.value.fromArray(way).multiplyScalar(i ? 1 : 2.5); r.setRenderTarget(to); r.clear(); r.render(flat, camera); }
    shown.forEach(([item, on]) => { item.visible = on; });
    stage.scene.background = was.background; r.setRenderTarget(was.target); r.setClearColor(was.clear, was.alpha); stage.invalidate();
  };
  update();
  return { plane, update, dispose() { plane.removeFromParent(); plane.geometry.dispose(); plane.material.dispose(); sheet.geometry.dispose(); blur.dispose(); depth.dispose(); a.dispose(); b.dispose(); stage.invalidate(); } };
}

/** Many copies of one shape in a single draw: places are [x, y, z] or { at, turn: [x, y, z], scale, colour }. */
function many(THREE, geometry, material, places) {
  const made = new THREE.InstancedMesh(geometry, material, places.length), one = new THREE.Object3D();
  places.forEach((place, i) => { const p = Array.isArray(place) ? { at: place } : place; one.position.fromArray(p.at); one.rotation.set(0, 0, 0); if (p.turn) one.rotation.fromArray(p.turn); one.scale.setScalar(1); if (Array.isArray(p.scale)) one.scale.fromArray(p.scale); else if (p.scale) one.scale.setScalar(p.scale); one.updateMatrix(); made.setMatrixAt(i, one.matrix); if (p.colour) made.setColorAt(i, new THREE.Color(p.colour)); });
  made.instanceMatrix.needsUpdate = true; made.computeBoundingSphere();
  return made;
}

/** Saves what the person built as a .glb file. Lights, helpers, shadows and hidden parts stay out. Needs GLTFExporter from three/addons/exporters/GLTFExporter.js. */
async function saveGlb(GLTFExporter, root, name) {
  const hidden = [], copy = root.clone(true);
  copy.traverse((item) => { if (item !== copy && (!item.visible || item.isLight || item.isCamera || item.name === 'ground shadow' || /Helper$|Controls/.test(item.type))) hidden.push(item); });
  hidden.forEach((item) => item.removeFromParent());
  const bytes = await new GLTFExporter().parseAsync(copy, { binary: true, onlyVisible: true }), blob = new Blob([bytes], { type: 'model/gltf-binary' });
  if (name) { const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = name.replace(/\.glb$/i, '') + '.glb'; link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 10000); }
  return blob;
}

/**
 * What a configuration costs, line by line, in the smallest coin so no rounding is lost. catalogue.prices: { base: 19900,
 * options: { wood: { oak: 0, walnut: 4500 } }, percent: { rush: { yes: 15 } } }. The shop's server must work it out again: a page can be changed.
 */
function priceOf(catalogue, choices, quantity) {
  const p = catalogue.prices || {}, n = Math.max(1, Math.floor(quantity || 1)), has = (table, option, value) => table && Object.prototype.hasOwnProperty.call(table, option) && Object.prototype.hasOwnProperty.call(table[option], value), lines = [{ option: 'base', value: '', amount: p.base || 0 }];
  Object.keys(choices).forEach((option) => { const value = choices[option]; if (has(p.options, option, value) && p.options[option][value]) lines.push({ option, value, amount: p.options[option][value] }); });
  const sum = lines.reduce((all, line) => all + line.amount, 0);
  Object.keys(choices).forEach((option) => { const value = choices[option]; if (has(p.percent, option, value) && p.percent[option][value]) lines.push({ option, value, amount: Math.round((sum * p.percent[option][value]) / 100) }); });
  const each = lines.reduce((all, line) => all + line.amount, 0);
  return { lines, each, quantity: n, total: each * n };
}

/** Undo and redo for anything that is plain data: const steps = history(choices); steps.push(next); steps.undo(). */
function history(first, most) {
  const copy = (value) => JSON.parse(JSON.stringify(value)), list = [copy(first)];
  let at = 0;
  return { get now() { return copy(list[at]); }, get canUndo() { return at > 0; }, get canRedo() { return at < list.length - 1; }, push(value) { if (JSON.stringify(value) === JSON.stringify(list[at])) return; list.splice(at + 1); list.push(copy(value)); if (list.length > (most || 100)) list.shift(); at = list.length - 1; }, undo() { if (at) at--; return copy(list[at]); }, redo() { if (at < list.length - 1) at++; return copy(list[at]); } };
}
`;

export const XROGA_3D = { body: TOUCHING + STAGE, names: ['touching', 'partsOf', 'checkModel', 'mustBeWhole', 'openStage', 'release', 'explode', 'anchorAt', 'placeAt', 'saveChoices', 'readChoices', 'studio', 'surface', 'repaint', 'grain', 'textPicture', 'decal', 'picker', 'outline', 'versions', 'tags', 'cameraPath', 'here', 'sizesOf', 'intro', 'idleTurn', 'player', 'groundShadow', 'many', 'saveGlb', 'priceOf', 'history'], global: 'xroga3d' } as const;
export { XROGA_MOTION } from './helpersMotion';
