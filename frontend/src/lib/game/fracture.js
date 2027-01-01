/**
 * Breaks a solid into convex pieces (a Voronoi cut), for walls that burst, rocks that split and glass that shatters.
 * Xroga's own. A convex mesh keeps its own shape; any other is cut from the box around it.
 */
const cutSub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cutDot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cutCross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** The faces of a convex solid on the near side of a plane, closed again where it was cut. */
function cutFaces(faces, normal, offset, eps) {
  const kept = [], rim = new Map();
  let cut = false;
  for (const face of faces) {
    const side = face.map((p) => cutDot(normal, p) - offset);
    if (side.every((d) => d <= eps)) { kept.push(face); face.forEach((p, i) => { if (side[i] >= -eps) rim.set(p.map((v) => Math.round(v / eps)).join(), p); }); continue; }
    cut = true;
    const part = [];
    face.forEach((p, i) => {
      const next = (i + 1) % face.length, q = face[next], a = side[i], b = side[next];
      if (a <= eps) { part.push(p); if (a >= -eps) rim.set(p.map((v) => Math.round(v / eps)).join(), p); }
      if ((a < -eps && b > eps) || (a > eps && b < -eps)) {
        const t = a / (a - b), at = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
        part.push(at); rim.set(at.map((v) => Math.round(v / eps)).join(), at);
      }
    });
    if (part.length > 2) kept.push(part);
  }
  if (!cut || rim.size < 3 || !kept.length) return kept;
  const lid = [...rim.values()], mid = lid.reduce((s, p) => [s[0] + p[0] / lid.length, s[1] + p[1] / lid.length, s[2] + p[2] / lid.length], [0, 0, 0]);
  const first = cutSub(lid[0], mid), across = cutCross(normal, first), angle = (p) => Math.atan2(cutDot(cutSub(p, mid), across), cutDot(cutSub(p, mid), first) * Math.hypot(...normal));
  lid.sort((a, b) => angle(a) - angle(b));
  kept.push(lid);
  return kept;
}

/**
 * breakApart(THREE, mesh, { pieces, at, seed, inside }): an array of meshes that together fill the given mesh, each
 * centred on its own middle and placed where it was in the world, ready for a physics world. at: the point of impact
 * (world), round which the pieces are smaller; inside: a material for the broken faces. The mesh is left as it was.
 * Each piece has userData { volume, away: unit direction from the point of impact }.
 */
function breakApart(THREE, mesh, { pieces = 24, at, seed = 1, inside } = {}) {
  mesh.updateMatrixWorld(true);
  const position = mesh.geometry.attributes.position, index = mesh.geometry.index, v = new THREE.Vector3();
  const corner = (i) => v.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(mesh.matrixWorld).toArray();
  const count = index ? index.count : position.count, box = new THREE.Box3().setFromObject(mesh);
  const span = box.getSize(new THREE.Vector3()).length() || 1, eps = span * 1e-6;
  let solid = [];
  for (let i = 0; i + 2 < count; i += 3) {
    const face = [corner(i), corner(i + 1), corner(i + 2)];
    if (Math.hypot(...cutCross(cutSub(face[1], face[0]), cutSub(face[2], face[0]))) > eps * eps) solid.push(face);
  }
  // Convex means no corner lies in front of any face; a mirrored mesh has its faces turned, so both ways are tried.
  const points = solid.flat(), every = Math.max(1, Math.floor(points.length / 600));
  const convex = solid.length >= 4 && solid.every((face) => {
    const n = cutCross(cutSub(face[1], face[0]), cutSub(face[2], face[0])), length = Math.hypot(...n), d = cutDot(n, face[0]);
    for (let i = 0; i < points.length; i += every) if ((cutDot(n, points[i]) - d) / length > span * 1e-4) return false;
    return true;
  });
  if (!convex) {
    const c = [];
    for (let i = 0; i < 8; i += 1) c.push([(i & 1 ? box.max : box.min).x, (i & 2 ? box.max : box.min).y, (i & 4 ? box.max : box.min).z]);
    solid = [[0, 4, 6, 2], [1, 3, 7, 5], [0, 1, 5, 4], [2, 6, 7, 3], [0, 2, 3, 1], [4, 5, 7, 6]].map((face) => face.map((i) => c[i]));
  }
  let state = (Math.floor(seed) % 2147483646) + 1;
  const random = () => ((state = (state * 48271) % 2147483647) - 1) / 2147483646;
  const hit = at ? [at.x ?? at[0], at.y ?? at[1], at.z ?? at[2]] : null;
  const low = box.min.toArray(), size = box.getSize(new THREE.Vector3()).toArray();
  // Cut points are kept inside the solid, so every one of them makes a piece.
  const planes = solid.map((face) => { const n = cutCross(cutSub(face[1], face[0]), cutSub(face[2], face[0])), length = Math.hypot(...n) || 1, unit = n.map((x) => x / length); return [unit, cutDot(unit, face[0])]; });
  const turn = planes.length && planes.every(([n, d]) => cutDot(n, box.getCenter(v).toArray()) <= d + eps) ? 1 : -1;
  const within = (p) => planes.every(([n, d]) => turn * (cutDot(n, p) - d) < 0);
  const seeds = [];
  for (let tries = 0; seeds.length < Math.max(2, Math.floor(pieces)) && tries < pieces * 60; tries += 1) {
    let p = low.map((n, k) => n + random() * size[k]);
    // Half the pieces are drawn toward the impact, so it breaks finer there.
    if (hit && seeds.length % 2) { const near = random() * 0.6; p = p.map((n, k) => hit[k] + (n - hit[k]) * near); }
    if (within(p)) seeds.push(p);
  }
  const centre = box.getCenter(new THREE.Vector3()).toArray(), outer = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const made = [];
  seeds.forEach((own, i) => {
    let faces = solid.map((face) => face.slice()), skin = faces.length;
    const original = new Set(faces.map((f) => cutCross(cutSub(f[1], f[0]), cutSub(f[2], f[0])).map((n, _, all) => Math.round((n / (Math.hypot(...all) || 1)) * 1e3)).concat(Math.round(cutDot(cutCross(cutSub(f[1], f[0]), cutSub(f[2], f[0])), f[0]) / (Math.hypot(...cutCross(cutSub(f[1], f[0]), cutSub(f[2], f[0]))) || 1) / eps / 100)).join()));
    for (let j = 0; j < seeds.length && faces.length; j += 1) {
      if (i === j) continue;
      const normal = cutSub(seeds[j], own), length = Math.hypot(...normal);
      if (length <= eps) { if (j < i) faces = []; continue; }
      const unit = normal.map((n) => n / length);
      faces = cutFaces(faces, unit, cutDot(unit, own.map((n, k) => (n + seeds[j][k]) / 2)), eps);
    }
    if (faces.length < 4) return;
    const shell = [], core = [];
    let volume = 0;
    const mid = [0, 0, 0];
    const anchor = faces[0][0];
    for (const face of faces) {
      const n = cutCross(cutSub(face[1], face[0]), cutSub(face[2], face[0])), length = Math.hypot(...n) || 1;
      const key = n.map((x) => Math.round((x / length) * 1e3)).concat(Math.round(cutDot(n, face[0]) / length / eps / 100)).join();
      const into = original.has(key) ? shell : core;
      for (let k = 1; k + 1 < face.length; k += 1) {
        const tri = [face[0], face[k], face[k + 1]];
        into.push(...tri);
        const part = cutDot(cutSub(tri[0], anchor), cutCross(cutSub(tri[1], anchor), cutSub(tri[2], anchor))) / 6;
        volume += part;
        for (let c = 0; c < 3; c += 1) mid[c] += part * (anchor[c] + tri[0][c] + tri[1][c] + tri[2][c]) / 4;
      }
    }
    if (Math.abs(volume) <= eps ** 3) return;
    const middle = mid.map((n) => n / volume);
    const flat = [...shell, ...core].flatMap((p) => cutSub(p, middle));
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(flat, 3));
    geometry.computeVertexNormals();
    geometry.addGroup(0, shell.length, 0);
    geometry.addGroup(shell.length, core.length, 1);
    const chunk = new THREE.Mesh(geometry, [outer, inside || outer]);
    chunk.position.fromArray(middle);
    chunk.castShadow = chunk.receiveShadow = true;
    const away = cutSub(middle, hit || centre), far = Math.hypot(...away) || 1;
    chunk.userData = { volume: Math.abs(volume), away: away.map((n) => n / far) };
    made.push(chunk);
  });
  return made;
}

export { breakApart };
