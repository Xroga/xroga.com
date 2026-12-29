/**
 * Trees grown from numbers: a trunk that forks into limbs, limbs into twigs, and leaves where the twigs end, so no two
 * kinds share a silhouette and no two seeds are alike. Xroga's own code; no model files, no pictures to download.
 */
import { dice } from './play.js';

// high: metres. trunk: thickness. forks: limbs at each split. levels: splits. spread: how far limbs lean away.
const TREES = {
  oak: { high: 8, trunk: 0.3, forks: 4, levels: 3, spread: 0.95, rise: 0.25, bark: '#54463a', leaf: ['#3f6b2a', '#5d8a35', '#7a9c3e'], size: 0.56, many: 34, long: 1.7, clump: 0.85 },
  maple: { high: 7.5, trunk: 0.24, forks: 3, levels: 3, spread: 0.7, rise: 0.4, bark: '#5a4c42', leaf: ['#8c2f1c', '#c25a1e', '#d9912a'], size: 0.54, many: 34, long: 1.3, clump: 0.8 },
  birch: { high: 8.5, trunk: 0.16, forks: 3, levels: 3, spread: 0.5, rise: 0.65, bark: '#d8d3c6', leaf: ['#6f9238', '#93ad45', '#b4bf52'], size: 0.44, many: 30, long: 1.6, clump: 0.7 },
  cherry: { high: 6, trunk: 0.22, forks: 4, levels: 3, spread: 1.1, rise: 0.2, bark: '#4d3630', leaf: ['#e79ab4', '#f2bccb', '#fbe0e6'], size: 0.42, many: 40, long: 1.2, clump: 0.75 },
  plane: { high: 9, trunk: 0.28, forks: 3, levels: 3, spread: 0.65, rise: 0.55, bark: '#8b8474', leaf: ['#4c7a30', '#6a9440', '#88a94a'], size: 0.64, many: 30, long: 1.4, clump: 0.9 },
  pine: { high: 10, trunk: 0.26, bark: '#4f3a2c', leaf: ['#1f3f2a', '#2c5435', '#3d6a40'], size: 0.55, long: 3.4 },
};

/* One spray of leaves, painted once and cut out by its own shape. */
function spray(THREE, tree, seed) {
  const canvas = Object.assign(globalThis.document.createElement('canvas'), { width: 256, height: 256 }), g = canvas.getContext('2d'), r = dice(seed);
  g.strokeStyle = tree.bark; g.lineWidth = 3;
  for (let i = 0; i < 9; i += 1) { const a = (i / 9) * Math.PI * 2 + r.between(-0.3, 0.3); g.beginPath(); g.moveTo(128, 128); g.quadraticCurveTo(128 + Math.cos(a + 0.4) * 50, 128 + Math.sin(a + 0.4) * 50, 128 + Math.cos(a) * 96, 128 + Math.sin(a) * 96); g.stroke(); }
  for (let i = 0; i < 150; i += 1) {
    const a = r.between(0, Math.PI * 2), d = Math.sqrt(r.next()) * 106, size = r.between(10, 19);
    g.save(); g.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); g.rotate(a + r.between(-0.9, 0.9));
    g.fillStyle = tree.leaf[Math.floor(r.next() * tree.leaf.length)];
    g.beginPath(); g.moveTo(-size, 0); g.quadraticCurveTo(0, -size / tree.long, size, 0); g.quadraticCurveTo(0, size / tree.long, -size, 0); g.fill();
    g.strokeStyle = 'rgba(255,255,230,.28)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(-size * 0.8, 0); g.lineTo(size * 0.8, 0); g.stroke();
    g.restore();
  }
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  return map;
}

/* Bark: upright furrows, or the dark ticks of a birch. */
function barkPicture(THREE, tree, seed) {
  const canvas = Object.assign(globalThis.document.createElement('canvas'), { width: 128, height: 256 }), g = canvas.getContext('2d'), r = dice(seed + 4), pale = tree.bark === TREES.birch.bark;
  g.fillStyle = tree.bark; g.fillRect(0, 0, 128, 256);
  for (let i = 0; i < (pale ? 70 : 420); i += 1) {
    g.fillStyle = pale ? `rgba(30,26,22,${r.between(0.4, 0.85)})` : r.next() < 0.6 ? `rgba(20,14,8,${r.between(0.2, 0.55)})` : `rgba(230,215,190,${r.between(0.06, 0.2)})`;
    g.fillRect(r.between(0, 128), r.between(0, 256), pale ? r.between(8, 30) : r.between(1, 4), pale ? r.between(1, 3) : r.between(8, 40));
  }
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 8;
  return map;
}

/** The two shapes of one tree: { wood, leaves, high }, its foot at 0. kind: oak, maple, birch, cherry, plane or pine. */
function treeShape(THREE, kind = 'oak', seed = 1, high) {
  const tree = TREES[kind] || TREES.oak, H = high || tree.high, r = dice(seed * 131 + 7), up = new THREE.Vector3(0, 1, 0);
  const wood = { position: [], normal: [], uv: [], index: [] }, leaf = { position: [], normal: [], uv: [], index: [] };
  const middle = new THREE.Vector3(0, H * 0.68, 0);
  // A tapered, slightly bent limb as rings of points.
  const limb = (from, to, thick, thin, sides) => {
    const way = to.clone().sub(from), long = way.length(), side = new THREE.Vector3().crossVectors(way, Math.abs(way.y) < long * 0.95 ? up : new THREE.Vector3(1, 0, 0)).normalize(), other = new THREE.Vector3().crossVectors(way, side).normalize();
    const bend = side.clone().multiplyScalar(r.between(-0.08, 0.08) * long).addScaledVector(other, r.between(-0.08, 0.08) * long), start = wood.position.length / 3, rings = 4;
    for (let i = 0; i <= rings; i += 1) {
      const t = i / rings, at = from.clone().addScaledVector(way, t).addScaledVector(bend, Math.sin(t * Math.PI)), wide = thick + (thin - thick) * t;
      for (let k = 0; k <= sides; k += 1) {
        const a = (k / sides) * Math.PI * 2, out = side.clone().multiplyScalar(Math.cos(a)).addScaledVector(other, Math.sin(a));
        wood.position.push(at.x + out.x * wide, at.y + out.y * wide, at.z + out.z * wide); wood.normal.push(out.x, out.y, out.z); wood.uv.push(k / sides, (t * long) / 2);
      }
    }
    for (let i = 0; i < rings; i += 1) for (let k = 0; k < sides; k += 1) { const a = start + i * (sides + 1) + k, b = a + sides + 1; wood.index.push(a, b, a + 1, a + 1, b, b + 1); }
  };
  // A leaf card, lit as part of one rounded crown so it does not flicker between black and bright.
  const card = (at, size) => {
    const side = new THREE.Vector3(r.between(-1, 1), r.between(-0.6, 0.6), r.between(-1, 1)).normalize(), tall = new THREE.Vector3().crossVectors(side, new THREE.Vector3(r.between(-1, 1), r.between(0.2, 1), r.between(-1, 1))).normalize();
    const soft = at.clone().sub(middle).normalize().addScaledVector(up, 0.5).normalize(), n = leaf.position.length / 3;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const q = at.clone().addScaledVector(side, (u * size) / 2).addScaledVector(tall, (v * size) / 2);
      leaf.position.push(q.x, q.y, q.z); leaf.normal.push(soft.x, soft.y, soft.z); leaf.uv.push((u + 1) / 2, (v + 1) / 2);
    }
    leaf.index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  const scatter = (at, reach, many, size) => { for (let i = 0; i < many; i += 1) card(at.clone().add(new THREE.Vector3(r.between(-reach, reach), r.between(-reach * 0.7, reach * 0.7), r.between(-reach, reach))), size * r.between(0.75, 1.3)); };
  if (kind === 'pine') {
    limb(new THREE.Vector3(), new THREE.Vector3(0, H * 0.96, 0), tree.trunk, 0.03, 10);
    for (let tier = 0; tier < 11; tier += 1) {
      const y = H * (0.2 + tier * 0.071), long = H * 0.27 * (1 - tier / 13), turn = r.between(0, 6.28);
      for (let k = 0; k < 6; k += 1) {
        const a = turn + (k / 6) * Math.PI * 2 + r.between(-0.3, 0.3), from = new THREE.Vector3(0, y, 0), to = new THREE.Vector3(Math.cos(a) * long, y - long * 0.18, Math.sin(a) * long);
        limb(from, to, tree.trunk * 0.22 * (1 - tier / 14), 0.012, 4);
        for (let i = 1; i <= 5; i += 1) scatter(from.clone().lerp(to, i / 5.2), long * 0.08, 2, tree.size * (1.25 - i * 0.09) * (H / 10));
      }
    }
    scatter(new THREE.Vector3(0, H * 0.96, 0), H * 0.03, 8, tree.size * 0.7);
  } else {
    const fork = new THREE.Vector3(r.between(-0.03, 0.03) * H, H * r.between(0.27, 0.34), r.between(-0.03, 0.03) * H);
    limb(new THREE.Vector3(), fork, tree.trunk, tree.trunk * 0.72, 12);
    // Roots that widen the foot.
    for (let k = 0; k < 5; k += 1) { const a = (k / 5) * Math.PI * 2 + r.between(-0.3, 0.3); limb(new THREE.Vector3(Math.cos(a) * tree.trunk * 2.4, -0.05, Math.sin(a) * tree.trunk * 2.4), new THREE.Vector3(0, H * 0.05, 0), tree.trunk * 0.16, tree.trunk * 0.5, 5); }
    const grow = (from, way, long, thick, level) => {
      const to = from.clone().addScaledVector(way, long);
      limb(from, to, thick, thick * 0.55, level > 1 ? 6 : 3);
      if (level <= 1) scatter(to, tree.clump * (H / 9), tree.many, tree.size * (H / 8));
      if (level <= 0) return;
      const turn = r.between(0, 6.28);
      for (let k = 0; k < tree.forks - (level < tree.levels ? 1 : 0); k += 1) {
        const a = turn + (k / tree.forks) * Math.PI * 2 + r.between(-0.4, 0.4);
        const next = way.clone().add(new THREE.Vector3(Math.cos(a) * tree.spread, tree.rise * r.between(0.4, 1.4), Math.sin(a) * tree.spread)).normalize();
        grow(from.clone().addScaledVector(way, long * r.between(0.65, 1)), next, long * r.between(0.62, 0.78), thick * 0.55, level - 1);
      }
    };
    grow(fork, up.clone(), H * 0.25, tree.trunk * 0.72, tree.levels);
  }
  const shape = (part) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(part.position, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(part.normal, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(part.uv, 2)); g.setIndex(part.index);
    return g;
  };
  return { wood: shape(wood), leaves: shape(leaf), high: H };
}

/**
 * Many trees at little cost. places: [[x, z, y?]]. kinds: which species to mix. variants: different shapes per kind.
 * const woods = growTrees(THREE, places, { kinds: ['oak', 'birch'], seed: 3 }); scene.add(woods.group);
 * woods.move(seconds) each picture for wind. woods.dispose() when done.
 */
function growTrees(THREE, places, { kinds = ['oak', 'plane', 'maple'], seed = 1, variants = 2, high, size = [0.85, 1.2], glow = '#000000', shadow = true, patch = 90 } = {}) {
  const r = dice(seed + 3), group = new THREE.Group(), time = { value: 0 }, owned = [], made = [];
  for (const kind of kinds) {
    const tree = TREES[kind] || TREES.oak, map = spray(THREE, tree, seed), bark = barkPicture(THREE, tree, seed);
    const leafy = new THREE.MeshStandardMaterial({ map, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.75, emissive: glow, emissiveMap: map });
    leafy.onBeforeCompile = (shader) => {
      shader.uniforms.wind = time;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float wind;').replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat sway = wind * 1.6 + instanceMatrix[3].x + instanceMatrix[3].z + position.y * .7; transformed.x += sin(sway) * .05 * position.y / 6.; transformed.z += cos(sway * 1.3 + position.x) * .04 * position.y / 6.;');
      // Keep the crown's soft normal on both faces of a card, or half of it turns black.
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nnormal *= faceDirection;\n#endif');
    };
    const trunk = new THREE.MeshStandardMaterial({ map: bark, roughness: 0.95 });
    owned.push(map, bark, leafy, trunk);
    for (let v = 0; v < variants; v += 1) { const shape = treeShape(THREE, kind, seed * 17 + v * 5 + made.length, high); owned.push(shape.wood, shape.leaves); made.push({ shape, leafy, trunk, list: [] }); }
  }
  // Planted in squares of ground, so what is behind the camera or far off to the side is not drawn at all.
  const squares = new Map();
  places.forEach((place, i) => {
    const one = made[(i * 7 + Math.floor(r.next() * made.length)) % made.length], key = `${made.indexOf(one)}:${Math.floor(place[0] / patch)}:${Math.floor(place[1] / patch)}`;
    if (!squares.has(key)) squares.set(key, { ...one, list: [] });
    squares.get(key).list.push(place);
  });
  const thing = new THREE.Object3D(), tint = new THREE.Color();
  for (const one of squares.values()) {
    const meshes = [new THREE.InstancedMesh(one.shape.wood, one.trunk, one.list.length), new THREE.InstancedMesh(one.shape.leaves, one.leafy, one.list.length)];
    one.list.forEach(([x, z, y = 0], i) => {
      const k = r.between(size[0], size[1]);
      thing.position.set(x, y, z); thing.rotation.set(0, r.between(0, 6.28), 0); thing.scale.set(k, k * r.between(0.9, 1.12), k); thing.updateMatrix();
      meshes[0].setMatrixAt(i, thing.matrix); meshes[1].setMatrixAt(i, thing.matrix);
      meshes[1].setColorAt(i, tint.setHSL(r.between(0.18, 0.3), r.between(0, 0.3), r.between(0.82, 1)));
    });
    for (const mesh of meshes) { mesh.computeBoundingSphere?.(); mesh.castShadow = shadow; mesh.receiveShadow = true; group.add(mesh); owned.push(mesh); }
  }
  return { group, move(seconds) { time.value = seconds; }, dispose() { owned.forEach((o) => o.dispose()); } };
}

export { TREES, treeShape, growTrees };
