/**
 * Sculpts one smooth body from simple round parts, the way clay is blended, and gives it bones: any animal, monster,
 * robot or object of any shape, with colour that flows from part to part. Method after Mesh Editor's clay tool
 * (Apache-2.0); written for three.js.
 */
const clayMix = (a, b, k) => { if (k <= 0) return Math.min(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

function clayPart(part, mirrored) {
  const flip = (p) => (mirrored ? [-p[0], p[1], p[2]] : p.slice());
  const a = flip(part.from || part.at || [0, 0, 0]), b = part.to ? flip(part.to) : a;
  const size = part.size ? part.size.map((n) => n / 2) : null;
  const r = part.r ?? (size ? Math.min(...size) : 0.1), r2 = part.r2 ?? r;
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], long = ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2;
  const reach = size ? size : [Math.max(r, r2), Math.max(r, r2), Math.max(r, r2)];
  const bone = part.bone && mirrored ? part.bone.replace(/(Left|_l\b|L\b)$/, (s) => ({ Left: 'Right', _l: '_r', L: 'R' }[s])) : part.bone;
  return {
    bone, cut: !!part.cut, colour: part.colour ?? part.color ?? '#b9b2a6', blend: part.blend,
    low: a.map((v, i) => Math.min(v, b[i]) - reach[i]), high: a.map((v, i) => Math.max(v, b[i]) + reach[i]),
    far(x, y, z) {
      if (size) {
        // An ellipsoid: close enough to the true distance near its surface.
        const k0 = Math.hypot((x - a[0]) / size[0], (y - a[1]) / size[1], (z - a[2]) / size[2]);
        const k1 = Math.hypot((x - a[0]) / size[0] ** 2, (y - a[1]) / size[1] ** 2, (z - a[2]) / size[2] ** 2);
        return k1 ? (k0 * (k0 - 1)) / k1 : -Math.min(...size);
      }
      const t = long ? Math.max(0, Math.min(1, ((x - a[0]) * ab[0] + (y - a[1]) * ab[1] + (z - a[2]) * ab[2]) / long)) : 0;
      return Math.hypot(x - a[0] - ab[0] * t, y - a[1] - ab[1] * t, z - a[2] - ab[2] * t) - (r + (r2 - r) * t);
    },
  };
}

/**
 * clayModel(THREE, parts, { bones, blend, detail, mirror, roughness, metalness }): parts are { from, to, r, r2 } (a
 * tapered limb), { at, r } (a ball) or { at, size: [w, h, d] } (an egg shape), each with colour, and optionally bone,
 * blend, mirror (also made at -x; a bone ending L, _l or Left gets its R twin) and cut (carved away: mouths, sockets).
 * bones: { name: { at: [x, y, z], parent } } makes it a skinned figure. detail is cells along the longest side.
 * Gives { object, mesh,
 * bones: { name: THREE.Bone }, triangles, loose }. loose lists the middle of every piece that did not join the body:
 * move those parts inward. Turn bones each frame to move it.
 */
function clayModel(THREE, parts, { bones, blend, detail = 96, mirror = false, roughness = 0.75, metalness = 0 } = {}) {
  const made = [];
  for (const part of parts) {
    made.push(clayPart(part, false));
    const at = part.from || part.at || [0, 0, 0], end = part.to || at;
    if ((part.mirror ?? mirror) && (Math.abs(at[0]) > 1e-6 || Math.abs(end[0]) > 1e-6)) made.push(clayPart(part, true));
  }
  const solid = made.filter((p) => !p.cut);
  if (!solid.length) throw new Error('clayModel needs at least one part that is not a cut');
  const low = [0, 1, 2].map((i) => Math.min(...solid.map((p) => p.low[i]))), high = [0, 1, 2].map((i) => Math.max(...solid.map((p) => p.high[i])));
  const span = Math.max(...high.map((v, i) => v - low[i])), cell = span / Math.max(16, Math.min(220, detail));
  const soft = blend ?? span * 0.025, pad = cell * 3;
  const origin = low.map((v) => v - pad), count = high.map((v, i) => Math.ceil((v - low[i] + pad * 2) / cell) + 1);
  const [nx, ny, nz] = count, total = nx * ny * nz, field = new Float32Array(total).fill(1e6);
  // Each part is only measured where it can matter, so many parts stay quick.
  for (const part of [...solid, ...made.filter((p) => p.cut)]) {
    const k = part.blend ?? soft, margin = k + cell * 3;
    const from = part.low.map((v, i) => Math.max(0, Math.floor((v - margin - origin[i]) / cell))), to = part.high.map((v, i) => Math.min(count[i] - 1, Math.ceil((v + margin - origin[i]) / cell)));
    for (let z = from[2]; z <= to[2]; z += 1) for (let y = from[1]; y <= to[1]; y += 1) for (let x = from[0]; x <= to[0]; x += 1) {
      const i = x + nx * (y + ny * z), d = part.far(origin[0] + x * cell, origin[1] + y * cell, origin[2] + z * cell);
      field[i] = part.cut ? -clayMix(-field[i], d, k) : clayMix(field[i], d, k);
    }
  }
  // Surface nets: one corner in every cell the surface passes through, joined across every edge it crosses.
  const corners = new Int32Array(total).fill(-1), position = [], step = [1, nx, nx * ny];
  for (let z = 0; z < nz - 1; z += 1) for (let y = 0; y < ny - 1; y += 1) for (let x = 0; x < nx - 1; x += 1) {
    const base = x + nx * (y + ny * z);
    let inside = 0;
    for (let c = 0; c < 8; c += 1) if (field[base + (c & 1) + (c & 2 ? nx : 0) + (c & 4 ? nx * ny : 0)] < 0) inside += 1;
    if (!inside || inside === 8) continue;
    const sum = [0, 0, 0];
    let crossings = 0;
    for (let c = 0; c < 8; c += 1) for (let axis = 0; axis < 3; axis += 1) {
      if (c & (1 << axis)) continue;
      const i = base + (c & 1) + (c & 2 ? nx : 0) + (c & 4 ? nx * ny : 0), a = field[i], b = field[i + step[axis]];
      if ((a < 0) === (b < 0)) continue;
      const t = a / (a - b);
      for (let k = 0; k < 3; k += 1) sum[k] += [x + (c & 1), y + ((c >> 1) & 1), z + ((c >> 2) & 1)][k] + (k === axis ? t : 0);
      crossings += 1;
    }
    corners[base] = position.length / 3;
    position.push(...sum.map((v, k) => origin[k] + (v / crossings) * cell));
  }
  const index = [];
  for (let z = 1; z < nz - 1; z += 1) for (let y = 1; y < ny - 1; y += 1) for (let x = 1; x < nx - 1; x += 1) {
    const i = x + nx * (y + ny * z);
    for (let axis = 0; axis < 3; axis += 1) {
      const inHere = field[i] < 0;
      if (inHere === (field[i + step[axis]] < 0)) continue;
      const u = step[(axis + 1) % 3], v = step[(axis + 2) % 3];
      const q = [corners[i - u - v], corners[i - v], corners[i], corners[i - u]];
      if (q.some((n) => n < 0)) continue;
      if (!inHere) q.reverse();
      index.push(q[0], q[1], q[2], q[0], q[2], q[3]);
    }
  }
  const points = position.length / 3, colour = new Float32Array(points * 3), tint = new THREE.Color();
  const names = bones ? Object.keys(bones) : [], skinIndex = new Uint16Array(points * 4), skinWeight = new Float32Array(points * 4);
  const tints = made.map((p) => new THREE.Color(p.colour));
  for (let n = 0; n < points; n += 1) {
    const x = position[n * 3], y = position[n * 3 + 1], z = position[n * 3 + 2];
    const fars = made.map((p) => p.far(x, y, z)), nearest = Math.min(...fars.map((d) => Math.abs(d)));
    let all = 0;
    tint.setRGB(0, 0, 0);
    const held = new Map();
    made.forEach((p, i) => {
      // Parts near this point share its colour and its bones, the nearest most.
      const share = Math.exp(-(Math.abs(fars[i]) - nearest) / Math.max(soft * 0.35, cell));
      if (share < 1e-3) return;
      all += share; tint.r += tints[i].r * share; tint.g += tints[i].g * share; tint.b += tints[i].b * share;
      const bone = names.indexOf(p.bone);
      if (bone >= 0 && !p.cut) held.set(bone, Math.max(held.get(bone) || 0, share));
    });
    colour.set([tint.r / all, tint.g / all, tint.b / all], n * 3);
    const best = [...held].sort((a, b) => b[1] - a[1]).slice(0, 4), weight = best.reduce((s, b) => s + b[1], 0);
    if (weight) best.forEach(([bone, share], k) => { skinIndex[n * 4 + k] = bone; skinWeight[n * 4 + k] = share / weight; });
    else skinWeight[n * 4] = 1;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness });
  const object = new THREE.Group(), made3 = {};
  let mesh;
  if (names.length) {
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
    mesh = new THREE.SkinnedMesh(geometry, material);
    for (const name of names) { made3[name] = new THREE.Bone(); made3[name].name = name; }
    for (const name of names) {
      const { at = [0, 0, 0], parent } = bones[name], up = bones[parent]?.at;
      made3[name].position.set(...(up ? at.map((v, i) => v - up[i]) : at));
      (made3[parent] || mesh).add(made3[name]);
    }
    object.add(mesh);
    object.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(names.map((name) => made3[name])));
    mesh.frustumCulled = false;
  } else {
    mesh = new THREE.Mesh(geometry, material);
    object.add(mesh);
  }
  mesh.castShadow = mesh.receiveShadow = true;
  // More than one piece means a part was placed too far from the body to blend into it.
  const root = Array.from({ length: points }, (_, i) => i), find = (i) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; };
  for (let i = 0; i < index.length; i += 3) { root[find(index[i])] = find(index[i + 1]); root[find(index[i + 1])] = find(index[i + 2]); }
  const bits = new Map();
  for (let n = 0; n < points; n += 1) { const bit = bits.get(find(n)) || { count: 0, at: [0, 0, 0] }; bit.count += 1; for (let k = 0; k < 3; k += 1) bit.at[k] += position[n * 3 + k]; bits.set(find(n), bit); }
  const loose = [...bits.values()].sort((a, b) => b.count - a.count).slice(1).map((bit) => bit.at.map((v) => Math.round((v / bit.count) * 1000) / 1000));
  return { object, mesh, bones: made3, triangles: index.length / 3, loose };
}

export { clayModel };
