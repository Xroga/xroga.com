/**
 * Measures a model built from parts and finds the parts that touch nothing, so they are fixed before anyone sees them.
 * The method (build part by part, measure, refuse floating parts) follows Procedura (MIT); written for three.js.
 */

/** Points over every surface of one part, no further apart than `step`. */
function partPoints(THREE, part, step) {
  const points = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), matrix = new THREE.Matrix4();
  part.traverse((mesh) => {
    if (!mesh.isMesh || !mesh.geometry.attributes.position) return;
    const position = mesh.geometry.attributes.position, index = mesh.geometry.index;
    const count = index ? index.count : position.count, copies = mesh.isInstancedMesh ? mesh.count : 1;
    for (let copy = 0; copy < copies; copy += 1) {
      if (mesh.isInstancedMesh) { mesh.getMatrixAt(copy, matrix); matrix.premultiply(mesh.matrixWorld); } else matrix.copy(mesh.matrixWorld);
      const corner = (target, at) => {
        const i = index ? index.getX(at) : at;
        if (mesh.isSkinnedMesh) mesh.getVertexPosition(i, target); else target.fromBufferAttribute(position, i);
        return target.applyMatrix4(matrix);
      };
      for (let t = 0; t + 2 < count; t += 3) {
        corner(a, t); corner(b, t + 1); corner(c, t + 2);
        const cuts = Math.min(200, Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / step)));
        for (let u = 0; u <= cuts; u += 1) for (let v = 0; u + v <= cuts; v += 1) {
          const w = cuts - u - v;
          points.push((a.x * u + b.x * v + c.x * w) / cuts, (a.y * u + b.y * v + c.y * w) / cuts, (a.z * u + b.z * v + c.z * w) / cuts);
        }
      }
    }
  });
  return points;
}

const measured3 = (n) => Math.round(n * 1000) / 1000;

/**
 * checkParts(THREE, model): the model's parts are its direct children (name each). Gives { size: [w, h, d], triangles,
 * parts: [{ name, size, centre }], floating: [{ name, gap, nearest }], ok } in the model's own units. A part is floating
 * when no chain of touching parts joins it to the largest one; gap is how far it is from the nearest joined part.
 */
function checkParts(THREE, model) {
  model.updateMatrixWorld(true);
  let roots = model.children.filter((child) => { let has = false; child.traverse((o) => { has = has || !!o.isMesh; }); return has; });
  while (roots.length === 1 && !roots[0].isMesh) roots = roots[0].children;
  const whole = new THREE.Box3().setFromObject(model), size = whole.getSize(new THREE.Vector3());
  const span = Math.max(size.x, size.y, size.z) || 1, step = span / 120;
  const seen = new Map();
  const parts = roots.map((root, i) => {
    let name = root.name || `part${i + 1}`;
    seen.set(name, (seen.get(name) || 0) + 1);
    if (seen.get(name) > 1) name += `#${seen.get(name)}`;
    const points = partPoints(THREE, root, step), box = new THREE.Box3();
    for (let p = 0; p < points.length; p += 3) box.expandByPoint({ x: points[p], y: points[p + 1], z: points[p + 2] });
    return { name, points, box };
  }).filter((part) => part.points.length);
  // Parts touch when their surfaces pass through the same or a neighbouring cell.
  const cells = new Map(), group = parts.map((_, i) => i);
  const find = (i) => { while (group[i] !== i) i = group[i] = group[group[i]]; return i; };
  parts.forEach((part, i) => {
    for (let p = 0; p < part.points.length; p += 3) {
      const x = Math.floor(part.points[p] / step), y = Math.floor(part.points[p + 1] / step), z = Math.floor(part.points[p + 2] / step);
      const key = `${x},${y},${z}`, here = cells.get(key);
      if (here && here.has(i)) continue;
      for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) for (let dz = -1; dz <= 1; dz += 1)
        for (const other of cells.get(`${x + dx},${y + dy},${z + dz}`) || []) group[find(i)] = find(other);
      if (here) here.add(i); else cells.set(key, new Set([i]));
    }
  });
  // A part wholly inside another part's bounds is held by it, not floating.
  parts.forEach((part, i) => parts.forEach((other, j) => { if (i !== j && other.box.containsBox(part.box)) group[find(i)] = find(j); }));
  const volume = (box) => { const s = box.getSize(new THREE.Vector3()); return (s.x + step) * (s.y + step) * (s.z + step); };
  const main = parts.length ? find(parts.indexOf(parts.reduce((big, part) => (volume(part.box) > volume(big.box) ? part : big)))) : 0;
  const thin = (points) => { const out = [], every = Math.max(1, Math.floor(points.length / 3 / 1500)) * 3; for (let p = 0; p < points.length; p += every) out.push(p); return out; };
  const joined = parts.filter((_, i) => find(i) === main);
  const floating = parts.filter((_, i) => find(i) !== main).map((part) => {
    let gap = Infinity, nearest = '';
    const mine = thin(part.points);
    for (const other of joined) {
      for (const q of thin(other.points)) for (const p of mine) {
        const d = (part.points[p] - other.points[q]) ** 2 + (part.points[p + 1] - other.points[q + 1]) ** 2 + (part.points[p + 2] - other.points[q + 2]) ** 2;
        if (d < gap) { gap = d; nearest = other.name; }
      }
    }
    return { name: part.name, gap: measured3(Math.sqrt(gap)), nearest };
  });
  let triangles = 0;
  model.traverse((o) => { if (o.isMesh) triangles += ((o.geometry.index || o.geometry.attributes.position).count / 3) * (o.isInstancedMesh ? o.count : 1); });
  return {
    size: [measured3(size.x), measured3(size.y), measured3(size.z)], triangles: Math.round(triangles),
    parts: parts.map((part) => ({ name: part.name, size: part.box.getSize(new THREE.Vector3()).toArray().map(measured3), centre: part.box.getCenter(new THREE.Vector3()).toArray().map(measured3) })),
    floating, ok: !floating.length,
  };
}

export { checkParts };
