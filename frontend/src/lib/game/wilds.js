/**
 * The ground layer that stops a landscape looking bare: clumps of curved grass blades, ferns, leafy bushes and mossy
 * rocks, all made from rules, planted in squares that are hidden when far away, and swaying in the wind.
 */

const lot = (seed) => { let s = (Math.abs(Math.floor(seed)) * 7919 + 11) % 2147483647 || 1; return () => (s = (s * 48271) % 2147483647) / 2147483647; };

function meshFrom(THREE, position, normal, extra = {}) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  if (extra.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(extra.uv, 2));
  if (extra.colour) g.setAttribute('color', new THREE.Float32BufferAttribute(extra.colour, 3));
  return g;
}

/* A strip that rises and bends over: blades of grass and fern fronds are both this. */
function bentStrip(out, { from, turn, long, lean, droop, wide, parts, tint, uv }) {
  const ax = Math.sin(turn), az = Math.cos(turn), sx = Math.cos(turn), sz = -Math.sin(turn);
  const at = (t) => {
    const flat = long * t * (lean + droop * t * 0.5), high = long * t * (1 - droop * t * 0.75);
    return [from[0] + ax * flat, from[1] + high, from[2] + az * flat, wide(t)];
  };
  for (let i = 0; i < parts; i += 1) {
    const a = at(i / parts), b = at((i + 1) / parts);
    const quad = [[a, -1, i / parts], [a, 1, i / parts], [b, 1, (i + 1) / parts], [a, -1, i / parts], [b, 1, (i + 1) / parts], [b, -1, (i + 1) / parts]];
    for (const [p, side, t] of quad) {
      out.position.push(p[0] + sx * p[3] * side, p[1], p[2] + sz * p[3] * side);
      // Lit as if it were part of the ground, so no blade turns black side-on.
      out.normal.push(ax * 0.25, 1, az * 0.25);
      if (uv) out.uv.push(side < 0 ? 0 : 1, t);
      if (tint) out.colour.push(...tint(t));
    }
  }
}

function grassClump(THREE, random) {
  const out = { position: [], normal: [], colour: [] };
  for (let i = 0; i < 26; i += 1) {
    const shade = 0.7 + random() * 0.6, dry = random() < 0.2;
    bentStrip(out, {
      from: [(random() - 0.5) * 0.34, 0, (random() - 0.5) * 0.34], turn: random() * Math.PI * 2, long: 0.22 + random() * 0.45, lean: 0.12 + random() * 0.3,
      droop: 0.2 + random() * 0.5, wide: (t) => 0.011 * (1 - t * 0.92), parts: 3,
      tint: (t) => (dry ? [0.16 + t * 0.2, 0.13 + t * 0.16, 0.05 + t * 0.04] : [0.025 + t * 0.09, 0.06 + t * 0.17, 0.015 + t * 0.03]).map((v) => v * shade),
    });
  }
  return meshFrom(THREE, out.position, out.normal, { colour: out.colour });
}

function fernClump(THREE, random) {
  const out = { position: [], normal: [], uv: [] };
  for (let i = 0; i < 9; i += 1) bentStrip(out, { from: [0, 0.05, 0], turn: (i / 9) * Math.PI * 2 + random() * 0.5, long: 0.55 + random() * 0.45, lean: 0.55 + random() * 0.35, droop: 0.55 + random() * 0.3, wide: (t) => 0.17 * Math.sin(Math.PI * Math.min(0.98, t * 0.86 + 0.1)), parts: 6, uv: true });
  return meshFrom(THREE, out.position, out.normal, { uv: out.uv });
}

function bushClump(THREE, random) {
  const position = [], normal = [], uv = [];
  for (let i = 0; i < 46; i += 1) {
    const a = random() * Math.PI * 2, lift = random() * Math.PI * 0.5, r = 0.35 + random() * 0.45;
    const c = [Math.cos(a) * Math.cos(lift) * r, 0.12 + Math.sin(lift) * r * 0.9, Math.sin(a) * Math.cos(lift) * r];
    const out = [c[0], c[1] + 0.25, c[2]], n = Math.hypot(...out) || 1;
    const turn = random() * Math.PI, tip = random() - 0.5, size = 0.2 + random() * 0.18;
    const ux = Math.cos(turn) * size, uz = Math.sin(turn) * size, vy = size * Math.cos(tip), vx = -Math.sin(turn) * size * Math.sin(tip), vz = Math.cos(turn) * size * Math.sin(tip);
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) {
      position.push(c[0] + ux * (u * 2 - 1) + vx * (v * 2 - 1), c[1] + vy * (v * 2 - 1), c[2] + uz * (u * 2 - 1) + vz * (v * 2 - 1));
      normal.push(out[0] / n, out[1] / n, out[2] / n);
      uv.push(u, v);
    }
  }
  return meshFrom(THREE, position, normal, { uv });
}

function mossyRock(THREE, random) {
  const g = new THREE.IcosahedronGeometry(0.6, 3), p = g.attributes.position;
  const knobs = Array.from({ length: 7 }, () => [random() * 2 - 1, random() * 2 - 1, random() * 2 - 1, (random() - 0.4) * 0.55]);
  const colour = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i += 1) {
    const v = [p.getX(i), p.getY(i), p.getZ(i)], n = Math.hypot(...v) || 1, d = v.map((x) => x / n);
    let r = 1;
    for (const [kx, ky, kz, high] of knobs) r += high * Math.max(0, (d[0] * kx + d[1] * ky + d[2] * kz) / (Math.hypot(kx, ky, kz) || 1)) ** 3;
    r += Math.sin(d[0] * 11 + d[2] * 7) * Math.sin(d[1] * 9 + d[0] * 5) * 0.07;
    p.setXYZ(i, v[0] * r * 1.15, v[1] * r * 0.7, v[2] * r);
    const moss = Math.max(0, d[1] - 0.25) * (0.7 + Math.sin(d[0] * 17 + d[2] * 13) * 0.5), grey = 0.1 + random() * 0.05;
    colour.set([grey * (1 - moss) + 0.045 * moss, grey * (1 - moss) + 0.09 * moss, grey * 0.95 * (1 - moss) + 0.025 * moss], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colour, 3));
  g.computeVertexNormals();
  return g;
}

/* The pictures of a fern frond and of a spray of leaves, drawn from branching rules. */
function frondPicture(THREE, random, kind) {
  const size = 256, c = Object.assign(globalThis.document.createElement('canvas'), { width: size, height: size }), g = c.getContext('2d');
  const leaf = (x, y, turn, long, wide, light) => {
    g.save(); g.translate(x, y); g.rotate(turn);
    g.fillStyle = `hsl(${80 + random() * 34} ${34 + random() * 22}% ${light}%)`;
    g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(wide, long * 0.45, 0, long); g.quadraticCurveTo(-wide, long * 0.45, 0, 0); g.fill();
    g.strokeStyle = `hsla(75 40% ${light + 14}% / .6)`; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, long * 0.85); g.stroke();
    g.restore();
  };
  if (kind === 'fern') {
    g.strokeStyle = '#4a5224'; g.lineWidth = 3; g.beginPath(); g.moveTo(size / 2, size); g.lineTo(size / 2, 6); g.stroke();
    for (let i = 0; i < 22; i += 1) {
      const t = i / 22, y = size - 14 - t * (size - 30), long = 108 * (1 - t * 0.75);
      // The picture's foot is the frond's root, so leaflets angle up towards the tip.
      for (const side of [-1, 1]) leaf(size / 2, y, side * -(Math.PI * 0.62), long, 11 * (1 - t * 0.5), 19 + random() * 14 + t * 6);
    }
  } else {
    for (let i = 0; i < 170; i += 1) {
      const a = random() * Math.PI * 2, r = random() ** 0.6 * size * 0.4;
      leaf(size / 2 + Math.cos(a) * r, size / 2 + Math.sin(a) * r, a - Math.PI / 2 + (random() - 0.5), 18 + random() * 20, 7 + random() * 5, 15 + random() * 20);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/** Places beside a line of [x, z] points: from and to metres out on both sides (or one side: 1 left, -1 right). */
function besidePath(points, { from = 5, to = 15, count = 1000, seed = 1, side = 0, height = () => 0 } = {}) {
  const random = lot(seed), places = [];
  for (let i = 0; i < count; i += 1) {
    const k = Math.floor(random() * points.length), a = points[k], b = points[(k + 1) % points.length];
    const dx = b[0] - a[0], dz = b[1] - a[1], n = Math.hypot(dx, dz) || 1, t = random(), hand = side || (random() < 0.5 ? 1 : -1);
    const out = from + random() ** 1.4 * (to - from);
    const x = a[0] + dx * t + (dz / n) * out * hand, z = a[1] + dz * t - (dx / n) * out * hand;
    places.push([x, z, height(x, z)]);
  }
  return places;
}

/**
 * Plants the ground layer at places [[x, z, y]]. mix: how much of each of grass, fern, bush and rock.
 * Gives back { group, move(seconds, camera), dispose() }; give move the camera and far squares are hidden.
 */
function growWilds(THREE, places, { seed = 1, mix = { grass: 0.6, fern: 0.2, bush: 0.14, rock: 0.06 }, size = [0.7, 1.4], patch = 30, reach = 80 } = {}) {
  const random = lot(seed), group = new THREE.Group(), time = { value: 0 }, owned = [];
  const sway = (material) => {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.wind = time;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float wind;').replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat gust = sin(wind * 1.6 + instanceMatrix[3].x * 0.23 + instanceMatrix[3].z * 0.31);\ntransformed.x += gust * transformed.y * transformed.y * 0.09;\ntransformed.z += sin(wind * 2.3 + instanceMatrix[3].x * 0.4) * transformed.y * 0.025;');
      // Both faces keep the upward normal.
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nnormal *= faceDirection;\n#endif');
    };
    return material;
  };
  const card = (kind) => { const map = frondPicture(THREE, random, kind); owned.push(map); return sway(new THREE.MeshStandardMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.8 })); };
  const kinds = {
    grass: { make: () => grassClump(THREE, random), material: sway(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.85 })), near: 0.7 },
    fern: { make: () => fernClump(THREE, random), material: card('fern'), near: 1 },
    bush: { make: () => bushClump(THREE, random), material: card('bush'), near: 1.4 },
    rock: { make: () => mossyRock(THREE, random), material: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }), near: 1.6 },
  };
  const total = Object.values(mix).reduce((a, b) => a + b, 0) || 1;
  const squares = new Map();
  for (const place of places) {
    let roll = random() * total, name = 'grass';
    for (const [kind, share] of Object.entries(mix)) { roll -= share; if (roll <= 0) { name = kind; break; } }
    if (!kinds[name]) continue;
    const key = `${name}:${Math.floor(place[0] / patch)}:${Math.floor(place[1] / patch)}`;
    if (!squares.has(key)) squares.set(key, { name, list: [] });
    squares.get(key).list.push(place);
  }
  const shapes = {}, dummy = new THREE.Object3D(), colour = new THREE.Color(), meshes = [];
  for (const { name, list } of squares.values()) {
    shapes[name] ||= [kinds[name].make(), kinds[name].make()];
    const mesh = new THREE.InstancedMesh(shapes[name][meshes.length % 2], kinds[name].material, list.length);
    let cx = 0, cz = 0;
    list.forEach(([x, z, y = 0], i) => {
      const s = size[0] + random() ** 1.6 * (size[1] - size[0]);
      dummy.position.set(x, y - (name === 'rock' ? 0.12 * s : 0.02), z); dummy.rotation.set(0, random() * Math.PI * 2, 0); dummy.scale.set(s, s * (0.8 + random() * 0.45), s); dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      mesh.setColorAt(i, colour.setHSL(0.2 + random() * 0.12, 0.12, 0.72 + random() * 0.28));
      cx += x / list.length; cz += z / list.length;
    });
    mesh.computeBoundingSphere?.();
    mesh.receiveShadow = true; mesh.castShadow = name === 'rock' || name === 'bush';
    mesh.userData = { x: cx, z: cz, far: reach * kinds[name].near };
    group.add(mesh); meshes.push(mesh);
  }
  owned.push(...Object.values(kinds).map((k) => k.material), ...Object.values(shapes).flat());
  return {
    group,
    move(seconds, camera) {
      time.value = seconds;
      if (camera) for (const mesh of meshes) mesh.visible = (mesh.userData.x - camera.position.x) ** 2 + (mesh.userData.z - camera.position.z) ** 2 < (mesh.userData.far + patch * 0.7) ** 2;
    },
    dispose() { for (const thing of owned) thing.dispose(); for (const mesh of meshes) mesh.dispose(); },
  };
}

export { besidePath, growWilds };
