/**
 * Bodies and things in three dimensions, built from parts. Soft parts melt into one skin that bends at its joints, hard
 * parts stay crisp. Xroga's own code; three.js is handed in by the app.
 */
import { jointsOf, boundsOf, patterned, rgbOf } from './scene.js';
import { tipOf } from './acting.js';

/** How far a point is outside a part (negative inside). Turned parts are measured in their own directions. */
function farFrom(part) {
  const at = part.at || [0, 0, 0], turn = (part.turn || [0, 0, 0]).map((v) => (-v * Math.PI) / 180);
  const back = (x, y, z) => {
    let px = x - at[0], py = y - at[1], pz = z - at[2], a, b;
    if (turn[2]) { a = Math.cos(turn[2]); b = Math.sin(turn[2]); [px, py] = [px * a - py * b, px * b + py * a]; }
    if (turn[1]) { a = Math.cos(turn[1]); b = Math.sin(turn[1]); [px, pz] = [px * a + pz * b, -px * b + pz * a]; }
    if (turn[0]) { a = Math.cos(turn[0]); b = Math.sin(turn[0]); [py, pz] = [py * a - pz * b, py * b + pz * a]; }
    return [px, py, pz];
  };
  if (part.points && part.shape === 'pillow') {
    // A flat pattern blown up like a cushion: thin at its outline, full depth further in (garments, leaves, wings, sofas).
    const pts = part.points, half = (part.depth ?? 0.12) / 2, puff = part.puff ?? half * 2.5;
    return (x, y, z) => {
      const p = back(x, y, z);
      let near = Infinity, inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const a = pts[i], b = pts[j], ex = b[0] - a[0], ey = b[1] - a[1], h = Math.max(0, Math.min(1, ((p[0] - a[0]) * ex + (p[1] - a[1]) * ey) / (ex * ex + ey * ey || 1)));
        near = Math.min(near, Math.hypot(p[0] - a[0] - ex * h, p[1] - a[1] - ey * h));
        if (a[1] > p[1] !== b[1] > p[1] && p[0] < a[0] + (ex * (p[1] - a[1])) / ey) inside = !inside;
      }
      return inside ? Math.abs(p[2]) - half * Math.sqrt(Math.min(1, near / puff)) : Math.hypot(near, p[2]);
    };
  }
  if (part.points && (!part.shape || part.shape === 'tube')) {
    const radii = [].concat(part.radius ?? 0.1), pts = part.points.map((p) => [(p[0] || 0) + at[0], (p[1] || 0) + at[1], (p[2] || 0) + at[2]]);
    const r = (i) => { if (radii.length === 1) return radii[0]; const s = (i / (pts.length - 1)) * (radii.length - 1), k = Math.min(radii.length - 2, Math.floor(s)); return radii[k] + (radii[k + 1] - radii[k]) * (s - k); };
    return (x, y, z) => {
      let best = Infinity;
      for (let i = 0; i < Math.max(1, pts.length - 1); i++) {
        const a = pts[i], b = pts[i + 1] || a, abx = b[0] - a[0], aby = b[1] - a[1], abz = b[2] - a[2];
        const h = Math.max(0, Math.min(1, ((x - a[0]) * abx + (y - a[1]) * aby + (z - a[2]) * abz) / (abx * abx + aby * aby + abz * abz || 1)));
        best = Math.min(best, Math.hypot(x - a[0] - abx * h, y - a[1] - aby * h, z - a[2] - abz * h) - (r(i) + (r(i + 1 < pts.length ? i + 1 : i) - r(i)) * h));
      }
      return best;
    };
  }
  const box = boundsOf({ ...part, at: [0, 0, 0] }), hx = (box[0][1] - box[0][0]) / 2 || 0.01, hy = (box[1][1] - box[1][0]) / 2 || 0.01, hz = (box[2][1] - box[2][0]) / 2 || 0.01;
  if (part.shape === 'box') {
    const round = Math.min(part.round ?? 0.2 * Math.min(hx, hy, hz), Math.min(hx, hy, hz));
    return (x, y, z) => { const p = back(x, y, z), qx = Math.abs(p[0]) - hx + round, qy = Math.abs(p[1]) - hy + round, qz = Math.abs(p[2]) - hz + round; return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - round; };
  }
  if (part.shape === 'cylinder' || part.shape === 'cone') {
    return (x, y, z) => { const p = back(x, y, z), share = part.shape === 'cone' ? Math.max(0, Math.min(1, 0.5 - p[1] / (2 * hy))) : 1, side = Math.hypot(p[0], (p[2] * hx) / hz) - hx * share, top = Math.abs(p[1]) - hy; return Math.min(Math.max(side, top), 0) + Math.hypot(Math.max(side, 0), Math.max(top, 0)); };
  }
  return (x, y, z) => { const p = back(x, y, z), k0 = Math.hypot(p[0] / hx, p[1] / hy, p[2] / hz), k1 = Math.hypot(p[0] / (hx * hx), p[1] / (hy * hy), p[2] / (hz * hz)); return k1 ? (k0 * (k0 - 1)) / k1 : -Math.min(hx, hy, hz); };
}

const melt = (a, b, k) => { if (k <= 0) return Math.min(a, b); const h = Math.max(0, Math.min(1, 0.5 + (0.5 * (b - a)) / k)); return b + (a - b) * h - k * h * (1 - h); };

/**
 * The surface around several parts, melted together (surface nets on a grid): positions, triangles, and for every point
 * the part it is nearest to.
 */
function skinOf(fields, box, cells, blend) {
  const size = box.map((b) => b[1] - b[0] + blend * 2), step = Math.max(...size) / cells;
  const n = size.map((s) => Math.ceil(s / step) + 2), lo = box.map((b) => b[0] - blend - step);
  const values = new Float32Array(n[0] * n[1] * n[2]), index = (i, j, k) => i + n[0] * (j + n[1] * k);
  // Each part is only measured near its own box, so many parts cost little.
  const reach = fields.map((f) => f.box.map((b, a) => [Math.max(0, Math.floor((b[0] - blend - step * 2 - lo[a]) / step)), Math.min(n[a] - 1, Math.ceil((b[1] + blend + step * 2 - lo[a]) / step))]));
  values.fill(step * 3);
  fields.forEach((f, m) => {
    const r = reach[m];
    for (let k = r[2][0]; k <= r[2][1]; k++) for (let j = r[1][0]; j <= r[1][1]; j++) for (let i = r[0][0]; i <= r[0][1]; i++) {
      const at = index(i, j, k);
      values[at] = melt(values[at], f.far(lo[0] + i * step, lo[1] + j * step, lo[2] + k * step), blend);
    }
  });
  const positions = [], cellPoint = new Int32Array(n[0] * n[1] * n[2]).fill(-1), corner = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const edges = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], v = new Array(8);
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < n[1] - 1; j++) for (let i = 0; i < n[0] - 1; i++) {
    let inside = 0;
    for (let c = 0; c < 8; c++) { v[c] = values[index(i + corner[c][0], j + corner[c][1], k + corner[c][2])]; if (v[c] < 0) inside++; }
    if (!inside || inside === 8) continue;
    let x = 0, y = 0, z = 0, many = 0;
    for (const [a, b] of edges) {
      if (v[a] < 0 === v[b] < 0) continue;
      const t = v[a] / (v[a] - v[b]);
      x += corner[a][0] + (corner[b][0] - corner[a][0]) * t; y += corner[a][1] + (corner[b][1] - corner[a][1]) * t; z += corner[a][2] + (corner[b][2] - corner[a][2]) * t; many++;
    }
    cellPoint[index(i, j, k)] = positions.length / 3;
    positions.push(lo[0] + (i + x / many) * step, lo[1] + (j + y / many) * step, lo[2] + (k + z / many) * step);
  }
  const triangles = [];
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < n[1] - 1; j++) for (let i = 1; i < n[0] - 1; i++) {
    const here = values[index(i, j, k)] < 0;
    for (let axis = 0; axis < 3; axis++) {
      const next = [i, j, k]; next[axis]++;
      if (here === values[index(...next)] < 0) continue;
      const u = (axis + 1) % 3, w = (axis + 2) % 3, at = (du, dw) => { const c = [i, j, k]; c[u] -= du; c[w] -= dw; return cellPoint[index(...c)]; };
      const q = [at(1, 1), at(0, 1), at(0, 0), at(1, 0)];
      if (q.some((p) => p < 0)) continue;
      if (here) triangles.push(q[0], q[1], q[2], q[0], q[2], q[3]); else triangles.push(q[0], q[2], q[1], q[0], q[3], q[2]);
    }
  }
  return { positions, triangles };
}

const FINISH = { matte: { roughness: 0.92, metalness: 0 }, soft: { roughness: 0.75, metalness: 0 }, gloss: { roughness: 0.25, metalness: 0.05 }, metal: { roughness: 0.3, metalness: 0.95 }, glass: { roughness: 0.05, metalness: 0, transparent: true, opacity: 0.35 }, glow: { roughness: 0.5, metalness: 0 } };

function materialOf(THREE, part, extra) {
  const finish = FINISH[part.finish] || FINISH.soft;
  const material = new THREE.MeshStandardMaterial({ color: part.color || '#b9b9b9', ...finish, side: part.shape === 'extrude' || part.shape === 'plane' ? THREE.DoubleSide : THREE.FrontSide, ...extra });
  if (part.finish === 'glow') { material.emissive = new THREE.Color(part.color || '#ffd27a'); material.emissiveIntensity = part.glow ?? 1.4; }
  if (part.opacity !== undefined) { material.transparent = true; material.opacity = part.opacity; }
  return material;
}

/** One crisp part as its own mesh. */
function meshOf(THREE, part) {
  const s = sizeFrom(part);
  let geometry, own = true;
  if (part.points && part.shape === 'lathe') geometry = new THREE.LatheGeometry(part.points.map((p) => new THREE.Vector2(Math.max(0.0001, p[0]), p[1])), 48);
  else if (part.points && part.shape === 'extrude') {
    const shape = new THREE.Shape(part.points.map((p) => new THREE.Vector2(p[0], p[1]))), depth = part.depth ?? 0.1, bevel = Math.min(part.round ?? depth * 0.2, depth * 0.45);
    geometry = new THREE.ExtrudeGeometry(shape, { depth: depth - bevel * 2, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3, curveSegments: 24 }); geometry.translate(0, 0, -(depth - bevel * 2) / 2);
  } else if (part.points) {
    const fields = [{ far: farFrom(part), box: boundsOf(part) }], made = skinOf(fields, fields[0].box, part.shape === 'pillow' ? 110 : 56, 0);
    geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(made.positions, 3)); geometry.setIndex(made.triangles); geometry.computeVertexNormals(); own = false;
  } else if (part.shape === 'box') geometry = roundBox(THREE, s, part.round ?? 0.12 * Math.min(...s));
  else if (part.shape === 'cylinder') geometry = new THREE.CylinderGeometry(s[0] / 2, s[0] / 2, s[1], 40);
  else if (part.shape === 'cone') geometry = new THREE.ConeGeometry(s[0] / 2, s[1], 40);
  else if (part.shape === 'ring') geometry = new THREE.TorusGeometry(s[0] / 2, part.thick ?? s[0] * 0.08, 18, 56);
  else if (part.shape === 'plane') geometry = new THREE.PlaneGeometry(s[0], s[1]);
  else { geometry = new THREE.SphereGeometry(0.5, 36, 24); geometry.scale(s[0], s[1], s[2]); }
  const colours = part.pattern && geometry.attributes.position;
  if (colours) paintPoints(THREE, geometry, (x, y, z) => patterned(part.color || '#b9b9b9', part.pattern, x, y, z));
  const mesh = new THREE.Mesh(geometry, materialOf(THREE, part, colours ? { vertexColors: true, color: '#ffffff' } : {}));
  if (own) { mesh.position.set(...(part.at || [0, 0, 0])); mesh.rotation.set(...(part.turn || [0, 0, 0]).map((v) => (v * Math.PI) / 180)); }
  if (part.name) mesh.name = part.name;
  mesh.castShadow = part.finish !== 'glass' && part.finish !== 'glow'; mesh.receiveShadow = true;
  return mesh;
}
function sizeFrom(part) { const b = boundsOf({ ...part, at: [0, 0, 0] }); return b.map((r) => r[1] - r[0]); }
function paintPoints(THREE, geometry, colourAt) {
  const p = geometry.attributes.position, colours = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { const rgb = colourAt(p.getX(i), p.getY(i), p.getZ(i)); c.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace); colours[i * 3] = c.r; colours[i * 3 + 1] = c.g; colours[i * 3 + 2] = c.b; }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
}
function roundBox(THREE, [w, h, d], radius) {
  const r = Math.min(radius, w / 2, h / 2, d / 2);
  const geometry = new THREE.BoxGeometry(w, h, d, 6, 6, 6), p = geometry.attributes.position, v = new THREE.Vector3(), inner = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    inner.set(Math.max(-w / 2 + r, Math.min(w / 2 - r, v.x)), Math.max(-h / 2 + r, Math.min(h / 2 - r, v.y)), Math.max(-d / 2 + r, Math.min(d / 2 - r, v.z)));
    v.sub(inner).normalize().multiplyScalar(r).add(inner);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geometry.computeVertexNormals();
  return geometry;
}

const SOFT = ['ball', 'tube', 'box', 'cylinder', 'cone', undefined];

/**
 * A head, limb or tail described a little apart from what carries it gets a neck to it, so a creature is one piece and
 * stays one when it moves.
 */
function joinUp(body, soft) {
  const index = new Map(body.all.map((j, i) => [j, i]));
  const middle = (box) => box.map((b) => (b[0] + b[1]) / 2), least = (box) => Math.min(...box.map((b) => b[1] - b[0])) / 2;
  for (const holder of body.all) for (const child of holder.joints) {
    const own = soft.filter((s) => s.joint === index.get(child)), carried = soft.filter((s) => s.joint === index.get(holder) || (holder.role === 'root' && body.all[s.joint].role === 'body'));
    if (!own.length || !carried.length) continue;
    const from = child.role === 'head' || child.role === 'neck' ? middle(own[0].box) : child.pivot, radius = least(own[0].box) * (child.role === 'head' ? 0.6 : 0.8);
    const near = carried.reduce((best, s) => (Math.hypot(...middle(s.box).map((v, a) => v - from[a])) < Math.hypot(...middle(best.box).map((v, a) => v - from[a])) ? s : best));
    const to = middle(near.box);
    let gap = false;
    for (let k = 0; k <= 20 && !gap; k++) { const p = from.map((v, a) => v + (to[a] - v) * (k / 20)); gap = Math.min(...[...own, ...carried].map((s) => s.far(...p))) > -radius * 0.45; }
    if (!gap) continue;
    const link = { points: [from, to], radius: [radius, radius * 1.15], color: (child.role === 'head' || child.role === 'neck' ? near : own[0]).part.color };
    soft.push({ part: link, joint: index.get(child), far: farFrom(link), box: boundsOf(link) });
  }
}

/**
 * A model as a three.js object that can be posed: { object, body, pose(pose), height }. With `skin` (the usual choice for
 * a creature or person) its soft parts become one surface that bends; `hard: true` on a part keeps it crisp.
 */
function makeSolid(THREE, model, { detail } = {}) {
  const body = jointsOf(model), skin = model.skin ?? body.all.some((j) => j.role === 'leg' || j.role === 'wing' || j.role === 'tail' || j.role === 'fin');
  const object = new THREE.Group(), inner = new THREE.Group();
  object.add(inner);
  const bones = body.all.map(() => new THREE.Bone()), at = new Map(body.all.map((j, i) => [j, i]));
  const soft = [];
  body.all.forEach((joint, i) => {
    const bone = bones[i];
    bone.name = joint.name;
    for (const child of joint.joints) { const b = bones[at.get(child)]; b.position.set(child.pivot[0] - joint.pivot[0], child.pivot[1] - joint.pivot[1], child.pivot[2] - joint.pivot[2]); bone.add(b); }
    for (const part of joint.parts) {
      if (skin && !part.hard && SOFT.includes(part.shape) && part.finish !== 'glow' && part.finish !== 'glass' && part.finish !== 'metal' && joint.role !== 'eye' && joint.role !== 'wheel' && joint.role !== 'mouth' && joint.role !== 'brow') { soft.push({ part, joint: i, far: farFrom(part), box: boundsOf(part) }); continue; }
      const mesh = meshOf(THREE, part);
      mesh.position.x -= joint.pivot[0]; mesh.position.y -= joint.pivot[1]; mesh.position.z -= joint.pivot[2];
      bone.add(mesh);
    }
  });
  bones[0].position.set(0, 0, 0);
  inner.add(bones[0]);
  if (soft.length) {
    joinUp(body, soft);
    const box = [0, 1, 2].map((a) => [Math.min(...soft.map((s) => s.box[a][0])), Math.max(...soft.map((s) => s.box[a][1]))]);
    const blend = model.blend ?? body.height * 0.035, made = skinOf(soft, box, detail || model.detail || 84, blend);
    const count = made.positions.length / 3, colours = new Float32Array(count * 3), skins = new Uint16Array(count * 4), weights = new Float32Array(count * 4), colour = new THREE.Color();
    const near = Math.max(blend * 0.8, body.height * 0.02);
    for (let i = 0; i < count; i++) {
      const x = made.positions[i * 3], y = made.positions[i * 3 + 1], z = made.positions[i * 3 + 2];
      const d = soft.map((s) => s.far(x, y, z)), best = Math.min(...d);
      let r = 0, g = 0, b = 0, sum = 0;
      const pull = new Map();
      d.forEach((dist, m) => {
        const w = Math.exp(-(dist - best) / (near * 0.45));
        if (w < 0.02) return;
        const part = soft[m].part, rgb = patterned(part.color || '#b9b9b9', part.pattern || model.pattern, x, y, z), sharp = Math.pow(w, 4);
        r += rgb[0] * sharp; g += rgb[1] * sharp; b += rgb[2] * sharp; sum += sharp;
        pull.set(soft[m].joint, (pull.get(soft[m].joint) || 0) + w);
      });
      colour.setRGB(r / sum, g / sum, b / sum, THREE.SRGBColorSpace);
      colours[i * 3] = colour.r; colours[i * 3 + 1] = colour.g; colours[i * 3 + 2] = colour.b;
      const most = [...pull].sort((a, b) => b[1] - a[1]).slice(0, 4), total = most.reduce((a, [, w]) => a + w, 0);
      most.forEach(([joint, w], k) => { skins[i * 4 + k] = joint; weights[i * 4 + k] = w / total; });
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(made.positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skins, 4));
    geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
    geometry.setIndex(made.triangles);
    geometry.computeVertexNormals();
    const mesh = new THREE.SkinnedMesh(geometry, materialOf(THREE, { finish: model.finish || 'soft' }, { color: '#ffffff', vertexColors: true }));
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
    inner.add(mesh);
    object.updateMatrixWorld(true);
    // The skin was measured in the model's own measures; bones remember where they stood when it was.
    mesh.bind(new THREE.Skeleton(bones));
  }
  const homes = bones.map((b) => b.position.y);
  // Where a thing is held: in the hand, following it through every movement.
  const hold = (thing, joint, offset = [0, 0, 0]) => { const i = body.all.indexOf(joint), tip = tipOf(joint); thing.position.set(tip[0] - joint.pivot[0] + offset[0], tip[1] - joint.pivot[1] + offset[1], tip[2] - joint.pivot[2] + offset[2]); bones[i].add(thing); };
  const pose = (p) => {
    body.all.forEach((joint, i) => {
      const t = p.turns[joint.name];
      bones[i].rotation.set(t ? t[0] : 0, t ? t[1] : 0, t ? t[2] : 0);
      if (joint.role === 'eye') bones[i].scale.y = joint.shut ? 0.12 : 1;
      if (joint.role === 'mouth') bones[i].scale.y = Math.max(0.2, p.open?.[joint.name] ?? 1);
      if (joint.role === 'brow') bones[i].position.y = homes[i] + (p.raise?.[joint.name] || 0);
    });
    inner.position.y = p.lift;
    inner.rotation.set(p.lean, p.spun || 0, p.roll);
    inner.scale.set(2 - p.grow, p.grow, 2 - p.grow);
  };
  return { object, body, pose, hold, bones, inner, height: body.height };
}

export { farFrom, skinOf, makeSolid, meshOf };
