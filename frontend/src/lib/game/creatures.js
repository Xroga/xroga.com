/**
 * Characters and creatures made in code, with skeletons that move: a drawn-style person with face, hair, clothes and
 * weapon, and beasts, dragons, birds, spiders, insects and sea rays. Each is one object to add to a scene and one
 * move(dt, state) a frame.
 */
import { dice } from './play.js';
import { beast } from './beasts.js';

/* Shapes gathered ring by ring, each corner tied to one or two bones, so limbs bend without breaking. */
function flesh() {
  const groups = new Map();
  const into = (key) => { let g = groups.get(key); if (!g) groups.set(key, (g = { position: [], colour: [], skin: [], weight: [], index: [] })); return g; };
  return {
    groups,
    /**
     * rings: [{ at: [x,y,z], rx, rz, bone, other, blend, colour }]. up true stacks rings upwards, false along z.
     * from/to cut the ring to an open arc (radians), for coats and collars.
     */
    loft(key, rings, { sides = 14, up = true, from = 0, to = Math.PI * 2, caps = true } = {}) {
      const g = into(key), start = g.position.length / 3, open = to - from < Math.PI * 2 - 0.01;
      for (const ring of rings) {
        for (let i = 0; i <= sides; i += 1) {
          const a = from + ((to - from) * i) / sides, c = Math.cos(a), s = Math.sin(a), [x, y, z] = ring.at;
          g.position.push(x + s * ring.rx, up ? y : y + c * ring.rz, up ? z + c * ring.rz : z);
          const under = !up && c < -0.35 && ring.belly;
          g.colour.push(...(under ? ring.belly : ring.colour || [1, 1, 1]));
          g.skin.push(ring.bone, ring.other ?? ring.bone, 0, 0); g.weight.push(1 - (ring.blend ?? 0), ring.blend ?? 0, 0, 0);
        }
      }
      const row = sides + 1;
      for (let r = 0; r < rings.length - 1; r += 1) for (let i = 0; i < sides; i += 1) {
        const a = start + r * row + i, b = a + 1, c = a + row + 1, d = a + row;
        g.index.push(a, b, c, a, c, d);
      }
      if (caps && !open) for (const [r, flip] of [[0, true], [rings.length - 1, false]]) {
        const ring = rings[r], at = g.position.length / 3;
        g.position.push(...ring.at); g.colour.push(...(ring.colour || [1, 1, 1])); g.skin.push(ring.bone, ring.other ?? ring.bone, 0, 0); g.weight.push(1 - (ring.blend ?? 0), ring.blend ?? 0, 0, 0);
        for (let i = 0; i < sides; i += 1) { const a = start + r * row + i; g.index.push(at, ...(flip ? [a + 1, a] : [a, a + 1])); }
      }
    },
    /* Flat skin stretched between points: wings, fins, frills. points: [{ at, bone }], faces: index triples. */
    sheet(key, points, faces, colour = [1, 1, 1]) {
      const g = into(key), start = g.position.length / 3;
      for (const p of points) { g.position.push(...p.at); g.colour.push(...(p.colour || colour)); g.skin.push(p.bone, p.bone, 0, 0); g.weight.push(1, 0, 0, 0); }
      for (const f of faces) g.index.push(start + f[0], start + f[1], start + f[2]);
    },
    build(THREE, root, skeleton, materials, { outline = 0 } = {}) {
      for (const [key, g] of groups) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(g.position, 3)); geometry.setAttribute('color', new THREE.Float32BufferAttribute(g.colour, 3));
        geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(g.skin, 4)); geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(g.weight, 4));
        geometry.setIndex(g.index); geometry.computeVertexNormals();
        const mesh = new THREE.SkinnedMesh(geometry, materials[key]); mesh.castShadow = true; mesh.frustumCulled = false;
        root.add(mesh); mesh.bind(skeleton, new THREE.Matrix4());
        if (outline) { const line = new THREE.SkinnedMesh(geometry, inked(THREE, outline)); line.frustumCulled = false; root.add(line); line.bind(skeleton, new THREE.Matrix4()); }
      }
    },
  };
}

/* The dark drawn line round a shape: its back faces pushed out a little. */
function inked(THREE, width) {
  const material = new THREE.MeshBasicMaterial({ color: '#17121a', side: THREE.BackSide });
  material.onBeforeCompile = (shader) => { shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normalize(normal) * ${width.toFixed(4)};`); };
  material.customProgramCacheKey = () => `ink${width}`;
  return material;
}

function boneSet(THREE, root) {
  const bones = [], at = [];
  return {
    bones,
    add(position, parent) {
      const bone = new THREE.Bone(), here = new THREE.Vector3(...position);
      bones.push(bone); at.push(here);
      if (parent === undefined) { bone.position.copy(here); root.add(bone); } else { bone.position.copy(here).sub(at[parent]); bones[parent].add(bone); }
      return bones.length - 1;
    },
    skeleton() { root.updateMatrixWorld(true); return new THREE.Skeleton(bones); },
  };
}

function steps(THREE) {
  const data = new Uint8Array([120, 120, 120, 255, 190, 190, 190, 255, 255, 255, 255, 255]), t = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  t.needsUpdate = true; t.minFilter = t.magFilter = THREE.NearestFilter;
  return t;
}

/* A drawn face on clear glass: large eyes with light in them, brows and a mouth. */
function face(THREE, { eyes, hair, shut, female }) {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  for (const side of [-1, 1]) {
    const x = 256 + side * 92, y = 268;
    g.lineCap = 'round'; g.strokeStyle = hair; g.lineWidth = female ? 9 : 15;
    g.beginPath(); g.moveTo(x - side * 48, y - 66); g.quadraticCurveTo(x, y - (female ? 90 : 78), x + side * 56, y - (female ? 66 : 74)); g.stroke();
    if (shut) { g.strokeStyle = '#2a1a20'; g.lineWidth = 10; g.beginPath(); g.moveTo(x - 46, y); g.quadraticCurveTo(x, y + 22, x + 46, y); g.stroke(); continue; }
    const high = female ? 52 : 36;
    g.save(); g.beginPath(); g.ellipse(x, y, 46, high, 0, 0, 6.3); g.fillStyle = '#fdfbfa'; g.fill(); g.clip();
    const iris = g.createLinearGradient(0, y - high, 0, y + high); iris.addColorStop(0, '#120c14'); iris.addColorStop(0.45, eyes); iris.addColorStop(1, '#ffe9b0');
    g.fillStyle = iris; g.beginPath(); g.ellipse(x, y + 4, 29, high * 0.98, 0, 0, 6.3); g.fill();
    g.fillStyle = '#140d16'; g.beginPath(); g.ellipse(x, y + 2, 12, high * 0.45, 0, 0, 6.3); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x - 12, y - high * 0.42, 11, 13, 0, 0, 6.3); g.fill(); g.beginPath(); g.arc(x + 13, y + high * 0.38, 5, 0, 6.3); g.fill();
    g.fillStyle = 'rgba(40,20,40,.28)'; g.fillRect(x - 50, y - high, 100, high * 0.32);
    g.restore();
    g.strokeStyle = '#1d1117'; g.lineWidth = female ? 13 : 10;
    g.beginPath(); g.moveTo(x - 50, y - high * 0.35); g.quadraticCurveTo(x, y - high * 1.28, x + 50, y - high * 0.35); g.stroke();
    if (female) { g.lineWidth = 7; g.beginPath(); g.moveTo(x + side * 46, y - high * 0.45); g.lineTo(x + side * 62, y - high * 0.72); g.stroke(); }
    g.fillStyle = 'rgba(240,110,120,.2)'; g.beginPath(); g.ellipse(x + side * 16, y + 76, 34, 14, 0, 0, 6.3); g.fill();
  }
  g.strokeStyle = 'rgba(150,80,70,.6)'; g.lineWidth = 5; g.beginPath(); g.moveTo(258, 326); g.lineTo(250, 340); g.stroke();
  g.strokeStyle = '#7c3338'; g.lineWidth = 7; g.beginPath(); g.moveTo(230, 388); g.quadraticCurveTo(256, 398, 282, 388); g.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

/* One lock of hair: a flat, curved, tapering blade. */
function lock(THREE, points, wide) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p))), position = [], index = [], many = 12, out = new THREE.Vector3(), side = new THREE.Vector3(), along = new THREE.Vector3();
  for (let i = 0; i <= many; i += 1) {
    const t = i / many, p = curve.getPoint(t), w = wide * Math.sin(Math.PI * (0.18 + t * 0.82)) + 0.001;
    curve.getTangent(t, along); out.set(p.x, 0, p.z).normalize(); side.crossVectors(along, out).normalize();
    const bulge = out.multiplyScalar(w * 0.45);
    position.push(p.x - side.x * w, p.y - side.y * w, p.z - side.z * w, p.x + bulge.x, p.y + bulge.y, p.z + bulge.z, p.x + side.x * w, p.y + side.y * w, p.z + side.z * w);
  }
  for (let i = 0; i < many; i += 1) for (const k of [0, 1]) { const a = i * 3 + k; index.push(a, a + 1, a + 4, a, a + 4, a + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setIndex(index); g.computeVertexNormals();
  return g;
}

/**
 * A character in a drawn (anime) or painted style, about 1.7 m, facing +z, feet at 0.
 * body: female or male. outfit: coat, jacket, armor, dress or casual. hairStyle: long, short, spiky, ponytail or bun.
 * weapon: none, sword, katana, staff, blaster. horns and wings make demons, angels and bosses; size scales it.
 */
function animeCharacter(THREE, { body = 'female', outfit = 'coat', hairStyle = 'long', hair = '#2b3052', eyes = '#d9871c', skin = '#f6d3bd', main = '#c9b496', second = '#1f2230', accent = '#b3263c', weapon = 'none', horns = false, wings = false, size = 1, style = 'drawn', seed = 1 } = {}) {
  const random = dice(seed).next, female = body === 'female', root = new THREE.Group(), rig = boneSet(THREE, root), mesh = flesh();
  const tone = steps(THREE), drawn = style !== 'painted';
  const paint = (colour, more = {}) => (drawn ? new THREE.MeshToonMaterial({ color: colour, gradientMap: tone, vertexColors: true, side: THREE.DoubleSide, ...more }) : new THREE.MeshStandardMaterial({ color: colour, roughness: 0.7, vertexColors: true, side: THREE.DoubleSide, ...more }));
  const materials = { skin: paint(skin), main: paint(main), second: paint(second), accent: paint(accent), boot: paint('#181a22'), wing: paint(new THREE.Color(accent).multiplyScalar(0.3)) };

  const hips = rig.add([0, 0.96, 0]), spine = rig.add([0, 1.1, 0], hips), chest = rig.add([0, 1.28, 0], spine), neck = rig.add([0, 1.45, 0], chest), head = rig.add([0, 1.505, 0], neck), mane = rig.add([0, 1.575, -0.09], head);
  const shoulders = female ? 0.165 : 0.21, hipWide = female ? 0.1 : 0.095;
  const arms = [-1, 1].map((s) => { const up = rig.add([s * shoulders, 1.38, 0], chest), low = rig.add([s * (shoulders + 0.075), 1.12, 0], up), hand = rig.add([s * (shoulders + 0.135), 0.87, 0.01], low); return { s, up, low, hand }; });
  const legs = [-1, 1].map((s) => { const up = rig.add([s * hipWide, 0.93, 0], hips), low = rig.add([s * hipWide, 0.51, 0], up), foot = rig.add([s * hipWide, 0.09, 0], low); return { s, up, low, foot }; });

  const shirt = outfit === 'armor' || outfit === 'jacket' ? 'second' : outfit === 'casual' ? 'main' : outfit === 'dress' ? 'main' : 'second';
    const ring = (y, rx, rz, bone, other, blend, z = 0) => ({ at: [0, y, z], rx, rz, bone, other, blend });
  const torso = female
    ? [ring(0.9, 0.13, 0.095, hips), ring(0.98, 0.15, 0.105, hips), ring(1.08, 0.103, 0.078, spine, hips, 0.4), ring(1.16, 0.105, 0.082, spine), ring(1.27, 0.128, 0.108, chest, spine, 0.4, 0.012), ring(1.34, 0.132, 0.1, chest, chest, 0, 0.01), ring(1.4, 0.145, 0.072, chest), ring(1.45, 0.06, 0.05, neck, chest, 0.5)]
    : [ring(0.9, 0.125, 0.095, hips), ring(0.99, 0.135, 0.1, hips), ring(1.08, 0.122, 0.09, spine, hips, 0.4), ring(1.18, 0.14, 0.1, spine), ring(1.29, 0.175, 0.118, chest, spine, 0.4), ring(1.38, 0.19, 0.11, chest), ring(1.43, 0.16, 0.08, chest), ring(1.47, 0.07, 0.062, neck, chest, 0.5)];
  mesh.loft(shirt, torso.slice(0, 2), { sides: 20 });
  mesh.loft(shirt, torso.slice(1, 4), { sides: 20, caps: false });
  mesh.loft(shirt, torso.slice(3), { sides: 20, caps: false });
  mesh.loft('skin', [ring(1.43, 0.043, 0.042, neck, chest, 0.5), ring(1.5, 0.036, 0.038, neck), ring(1.545, 0.04, 0.042, head)], { sides: 14, caps: false });
  mesh.loft('accent', [ring(0.965, 0.156, 0.11, hips), ring(1.005, 0.146, 0.104, hips)], { sides: 20, caps: false });

  const limb = (key, list) => mesh.loft(key, list.map(([x, y, z, r, bone, other, blend, flat = 1]) => ({ at: [x, y, z], rx: r, rz: r * flat, bone, other, blend })), { sides: 14 });
  const sleeves = outfit === 'dress' ? 'skin' : outfit === 'casual' ? 'main' : outfit === 'armor' ? 'second' : 'main';
  for (const a of arms) {
    const x = (t) => a.s * (shoulders + t), r = female ? 1 : 1.22;
    limb(sleeves, [[x(-0.02), 1.41, 0, 0.042 * r, chest, a.up, 0.5], [x(0.01), 1.37, 0, 0.047 * r, a.up], [x(0.045), 1.24, 0, 0.038 * r, a.up], [x(0.072), 1.135, 0, 0.032 * r, a.up, a.low, 0.35]]);
    limb(sleeves, [[x(0.072), 1.135, 0, 0.032 * r, a.low, a.up, 0.35], [x(0.095), 1.05, 0, (sleeves === 'main' ? 0.043 : 0.031) * r, a.low], [x(0.128), 0.9, 0.008, (sleeves === 'main' ? 0.036 : 0.022) * r, a.low]]);
    limb('skin', [[x(0.128), 0.91, 0.008, 0.019 * r, a.low, a.hand, 0.5], [x(0.14), 0.85, 0.012, 0.031 * r, a.hand, a.hand, 0, 0.5], [x(0.147), 0.8, 0.015, 0.026 * r, a.hand, a.hand, 0, 0.45], [x(0.15), 0.765, 0.018, 0.006, a.hand]]);
    limb('skin', [[x(0.125), 0.86, 0.03, 0.012, a.hand], [x(0.11), 0.815, 0.048, 0.008, a.hand]]);
    if (outfit === 'armor') limb('accent', [[x(-0.035), 1.43, 0, 0.05 * r, a.up], [x(0.015), 1.4, 0, 0.085 * r, a.up], [x(0.04), 1.32, 0, 0.055 * r, a.up]]);
  }
  const trousers = outfit === 'dress' ? 'skin' : 'second';
  for (const l of legs) {
    const x = l.s * hipWide, r = female ? 1 : 1.08;
    limb(trousers, [[x * 0.9, 0.98, 0, 0.07 * r, hips, l.up, 0.4], [x, 0.88, 0, 0.082 * r, l.up], [x, 0.7, 0, 0.062 * r, l.up], [x, 0.54, 0.004, 0.047 * r, l.up, l.low, 0.3]]);
    limb(trousers, [[x, 0.54, 0.004, 0.047 * r, l.low, l.up, 0.3], [x, 0.4, -0.006, 0.052 * r, l.low], [x, 0.18, 0, 0.033 * r, l.low], [x, 0.09, 0, 0.03, l.low]]);
    limb('boot', [[x, 0.36, -0.002, 0.056 * r, l.low], [x, 0.2, 0, 0.043 * r, l.low], [x, 0.1, 0, 0.044, l.low, l.foot, 0.5], [x, 0.035, 0.005, 0.05, l.foot]]);
    mesh.loft('boot', [-0.06, 0, 0.07, 0.13, 0.165].map((z, i) => ({ at: [x, [0.05, 0.055, 0.044, 0.033, 0.022][i], z], rx: [0.035, 0.05, 0.052, 0.042, 0.012][i], rz: [0.035, 0.052, 0.04, 0.03, 0.012][i], bone: l.foot })), { sides: 12, up: false });
    if (outfit === 'armor') limb('accent', [[x, 0.56, 0.01, 0.062, l.low], [x, 0.5, 0.012, 0.066, l.low], [x, 0.3, 0, 0.052, l.low]]);
  }
  // Skirts and coat tails follow the legs as they swing.
  const tail = (key, drop, flare, from, to) => {
    for (const s of [-1, 1]) {
      const leg = legs[s < 0 ? 0 : 1], rows = [];
      for (let i = 0; i <= 5; i += 1) { const t = i / 5; rows.push({ at: [0, 1.02 - drop * t, -0.005], rx: 0.158 + flare * t, rz: 0.116 + flare * t, bone: hips, other: leg.up, blend: Math.min(0.75, t * 0.85) }); }
      mesh.loft(key, rows, { sides: 12, caps: false, from: s > 0 ? from : Math.PI * 2 - to, to: s > 0 ? to : Math.PI * 2 - from });
    }
  };
  if (outfit === 'coat') {
    tail('main', 0.62, 0.11, 0.55, Math.PI);
    for (const s of [-1, 1]) mesh.loft('main', torso.slice(1).map((r) => ({ ...r, rx: r.rx + 0.022, rz: r.rz + 0.022 })), { sides: 10, caps: false, from: s > 0 ? 0.6 : Math.PI, to: s > 0 ? Math.PI : Math.PI * 2 - 0.6 });
    mesh.loft('main', [ring(1.43, 0.08, 0.072, chest), ring(1.53, 0.1, 0.09, neck)], { sides: 16, caps: false, from: 0.9, to: Math.PI * 2 - 0.9 });
  }
  if (outfit === 'dress') tail('main', 0.45, 0.13, 0, Math.PI);
  if (outfit === 'jacket') { for (const s of [-1, 1]) mesh.loft('main', torso.slice(2).map((r) => ({ ...r, rx: r.rx + 0.02, rz: r.rz + 0.02 })), { sides: 10, caps: false, from: s > 0 ? 0.35 : Math.PI, to: s > 0 ? Math.PI : Math.PI * 2 - 0.35 }); }
  if (outfit === 'armor') { mesh.loft('main', torso.slice(2, 7).map((r) => ({ ...r, rx: r.rx + 0.018, rz: r.rz + 0.022 })), { sides: 20, caps: false }); mesh.loft('accent', [ring(1.3, 0.04, 0.142, chest), ring(1.36, 0.05, 0.135, chest)], { sides: 8 }); tail('accent', 0.22, 0.04, 0.7, 2.4); }
  if (wings) for (const s of [-1, 1]) {
    const a = rig.add([s * 0.08, 1.34, -0.11], chest), b = rig.add([s * 0.5, 1.66, -0.2], a), c = rig.add([s * 1.05, 1.5, -0.24], b);
    const bar = (x, y, z, rad, bone) => ({ at: [s * x, y, z], rx: rad, rz: rad, bone });
    mesh.loft('boot', [bar(0.06, 1.33, -0.11, 0.035, a), bar(0.5, 1.68, -0.2, 0.026, b)], { sides: 8, up: false }); mesh.loft('boot', [bar(0.5, 1.68, -0.2, 0.026, b), bar(1.1, 1.53, -0.24, 0.01, c)], { sides: 8, up: false });
    mesh.sheet('wing', [{ at: [s * 0.08, 1.34, -0.11], bone: a }, { at: [s * 0.5, 1.68, -0.2], bone: b }, { at: [s * 1.08, 1.52, -0.24], bone: c }, { at: [s * 1.0, 0.92, -0.24], bone: c }, { at: [s * 0.66, 1.2, -0.2], bone: b }, { at: [s * 0.46, 0.7, -0.18], bone: b }, { at: [s * 0.1, 1.02, -0.11], bone: a }], [[0, 1, 4], [1, 2, 3], [1, 3, 4], [0, 4, 5], [0, 5, 6]]);
    root.userData.wings = [...(root.userData.wings || []), { s, a, b }];
  }
  mesh.build(THREE, root, rig.skeleton(), materials, { outline: drawn ? 0.0045 : 0 });

  // Head, face and hair ride on the head bone.
  const top = rig.bones[head];
  const skull = new THREE.SphereGeometry(0.105, 40, 32), p = skull.attributes.position;
  for (let i = 0; i < p.count; i += 1) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const low = Math.max(0, -y / 0.105);
    x *= 1 - low ** 2.1 * (female ? 0.4 : 0.26); z *= 1 - low ** 2 * 0.2; if (z > 0) z *= 0.93; if (y < 0) y *= female ? 0.98 : 1.05;
    p.setXYZ(i, x, y, z);
  }
  skull.computeVertexNormals();
  const plain = (colour) => (drawn ? new THREE.MeshToonMaterial({ color: colour, gradientMap: tone, side: THREE.DoubleSide }) : new THREE.MeshStandardMaterial({ color: colour, roughness: 0.65, side: THREE.DoubleSide }));
  const hang = (geometry, material, parent = top, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
  const headMesh = hang(skull, plain(skin), top, 0, 0.085, 0.005);
  if (drawn) headMesh.add(new THREE.Mesh(skull, inked(THREE, 0.0032)));
  const open = face(THREE, { eyes, hair, female }), shut = face(THREE, { eyes, hair, female, shut: true });
  const front = skull.clone(); { const q = front.attributes.position, uv = front.attributes.uv; const keep = []; for (let i = 0; i < q.count; i += 1) uv.setXY(i, 0.5 + q.getX(i) / 0.166, 0.53 + q.getY(i) / 0.175); const all = front.index.array; for (let i = 0; i < all.length; i += 3) if ([0, 1, 2].every((k) => q.getZ(all[i + k]) > 0.035)) keep.push(all[i], all[i + 1], all[i + 2]); front.setIndex(keep); }
  const looks = new THREE.MeshBasicMaterial({ map: open, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 });
  hang(front, looks, headMesh).scale.setScalar(1.006);
  for (const s of [-1, 1]) hang(new THREE.SphereGeometry(0.02, 10, 8).scale(0.45, 1, 0.7), plain(skin), headMesh, s * 0.102, -0.01, -0.005);

  const strands = plain(hair), cap = new THREE.SphereGeometry(0.112, 32, 20, 0, Math.PI * 2, 0, Math.PI * 0.56).rotateX(-0.66);
  hang(cap, strands, headMesh, 0, 0.006, -0.008);
  const put = (points, wide, parent = headMesh) => { const g = lock(THREE, points, wide), m = hang(g, strands, parent); if (drawn) m.add(new THREE.Mesh(g, inked(THREE, 0.0022))); return m; };
  const spiky = hairStyle === 'spiky';
  // A fringe swept across the brow, then locks down the sides and back.
  for (let i = 0; i < 9; i += 1) {
    const u = i / 8 - 0.5, x = u * 0.17, fall = 0.044 - Math.abs(u) * 0.05 + (i % 2) * 0.016 + random() * 0.012;
    put([[x * 0.45, 0.112, 0.035], [x * 0.95, 0.088, 0.105], [x * 1.12 + 0.012, fall, 0.108 - Math.abs(u) * 0.035]], 0.013 + random() * 0.006);
  }
  const length = { long: 0.42, ponytail: 0.1, bun: 0.07, short: 0.11, spiky: 0.09 }[hairStyle] ?? 0.4;
  for (let i = 0; i < (spiky ? 34 : 24); i += 1) {
    const a = Math.PI * (0.42 + (1.16 * (i % 24)) / 23) + (random() - 0.5) * 0.15, s = Math.sin(a), c = Math.cos(a), y = spiky ? random() * 0.07 : 0.02 + random() * 0.04;
    const end = spiky ? [s * 0.19, y + 0.05 + random() * 0.07, c * 0.19] : [s * (0.108 + random() * 0.03), y - length - random() * 0.04, c * 0.1 - (length > 0.3 ? 0.035 : 0)];
    put([[s * 0.06, 0.1, c * 0.06 - 0.008], [s * 0.128, y + 0.01, c * 0.126], [(s * 0.128 + end[0]) / 2, (y + end[1]) / 2, (c * 0.126 + end[2]) / 2 - 0.012], end], 0.024 + random() * 0.012);
  }
  if (hairStyle === 'ponytail') for (let i = 0; i < 9; i += 1) put([[0, 0.05, -0.11], [(random() - 0.5) * 0.08, 0.06, -0.2], [(random() - 0.5) * 0.1, -0.16, -0.2], [(random() - 0.5) * 0.1, -0.34 - random() * 0.08, -0.14]], 0.022);
  if (hairStyle === 'bun') hang(new THREE.SphereGeometry(0.052, 20, 16), strands, headMesh, 0, 0.085, -0.085);
  if (horns) for (const s of [-1, 1]) { const g = new THREE.ConeGeometry(0.022, 0.17, 10).translate(0, 0.085, 0); const horn = hang(g, plain('#2a1418'), headMesh, s * 0.062, 0.078, 0.02); horn.rotation.set(-0.3, 0, -s * 0.5); }

  let held = null;
  if (weapon !== 'none') {
    held = new THREE.Group(); held.position.set(0.012, -0.055, 0.025); rig.bones[arms[1].hand].add(held);
    const steel = new THREE.MeshStandardMaterial({ color: '#dfe6ee', metalness: 0.9, roughness: 0.2 }), grip = plain('#231a1e'), glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(accent).multiplyScalar(2.6) });
    const add = (g, m, y = 0, z = 0) => hang(g, m, held, 0, y, z);
    if (weapon === 'sword' || weapon === 'katana') {
      held.rotation.x = Math.PI / 2 - 0.25;
      add(new THREE.CylinderGeometry(0.016, 0.018, 0.22, 10), grip, 0.02);
      add(weapon === 'sword' ? new THREE.BoxGeometry(0.19, 0.028, 0.045) : new THREE.CylinderGeometry(0.045, 0.045, 0.012, 16), plain(accent), 0.14);
      const blade = new THREE.BoxGeometry(weapon === 'sword' ? 0.058 : 0.032, 0.86, 0.008, 1, 16, 1), q = blade.attributes.position;
      for (let i = 0; i < q.count; i += 1) { const t = (q.getY(i) + 0.43) / 0.86; q.setX(i, q.getX(i) * (t > 0.86 ? Math.max(0.05, (1 - t) / 0.14) : 1) + (weapon === 'katana' ? t * t * 0.09 : 0)); }
      blade.computeVertexNormals(); add(blade, steel, 0.58);
      add(new THREE.BoxGeometry(0.006, 0.7, 0.012), glow, 0.55);
    } else if (weapon === 'staff') {
      add(new THREE.CylinderGeometry(0.016, 0.02, 1.5, 10), grip, 0.2);
      add(new THREE.OctahedronGeometry(0.07), glow, 1.0);
      add(new THREE.TorusGeometry(0.11, 0.012, 8, 32), plain(accent), 1.0);
    } else {
      held.rotation.x = Math.PI / 2;
      add(new THREE.BoxGeometry(0.055, 0.3, 0.085), plain(second), 0.12, 0.02);
      add(new THREE.CylinderGeometry(0.018, 0.022, 0.16, 12), steel, 0.34, 0.035);
      add(new THREE.BoxGeometry(0.06, 0.12, 0.015), glow, 0.14, 0.066);
    }
  }
  root.scale.setScalar(size);

  const b = rig.bones;
  let seconds = random() * 10, stride = 0, pace = 0, act = null, blink = 2 + random() * 3;
  const lengths = { attack: 0.65, wave: 1.6, jump: 0.8, hit: 0.45, die: 1.4, cheer: 1.6 };
  const me = {
    object: root, bones: b, weapon: held,
    /* attack, wave, jump, hit, cheer or die; die stays down. */
    play(name) { if (lengths[name] && act?.name !== 'die') act = { name, t: 0 }; return me; },
    get busy() { return act ? act.name : null; },
    /* speed in metres a second picks standing, walking or running. */
    move(dt = 0.016, { speed = 0 } = {}) {
      dt = Math.max(0, Math.min(0.1, dt)); seconds += dt;
      pace += (speed - pace) * Math.min(1, dt * 8);
      const go = Math.min(1, pace / 1.2), run = Math.max(0, Math.min(1, (pace - 2) / 2.5));
      stride += dt * (go ? 3.2 + pace * 1.5 : 0);
      const s = Math.sin(stride), breathe = Math.sin(seconds * 1.7);
      for (const bone of b) bone.rotation.set(0, 0, 0);
      b[hips].position.set(0, 0.96 + Math.abs(Math.cos(stride)) * go * (0.025 + run * 0.045) - run * 0.03 + breathe * 0.003 * (1 - go), 0);
      b[hips].rotation.y = s * 0.09 * go; b[chest].rotation.y = -s * 0.16 * go; b[spine].rotation.x = run * 0.22 + breathe * 0.012; b[head].rotation.x = -run * 0.14; b[head].rotation.y = Math.sin(seconds * 0.4) * 0.14 * (1 - go);
      legs.forEach((l, i) => {
        const w = stride + i * Math.PI;
        b[l.up].rotation.x = -Math.sin(w) * (0.45 + run * 0.45) * go - run * 0.12;
        b[l.low].rotation.x = Math.max(0, Math.cos(w)) * (0.7 + run * 1.1) * go + 0.04;
        b[l.foot].rotation.x = -b[l.low].rotation.x * 0.35 + Math.sin(w) * 0.2 * go;
      });
      arms.forEach((a, i) => {
        const w = stride + (1 - i) * Math.PI;
        b[a.up].rotation.x = -Math.sin(w) * (0.4 + run * 0.6) * go;
        b[a.up].rotation.z = a.s * (0.05 + breathe * 0.012);
        b[a.low].rotation.x = -(0.14 + run * 1.3 + Math.max(0, Math.sin(w)) * 0.35 * go);
      });
      if (held && weapon !== 'blaster') b[arms[1].low].rotation.x = Math.min(b[arms[1].low].rotation.x, -0.45);
      if (held && weapon === 'blaster') { b[arms[1].up].rotation.x = -1.35; b[arms[1].low].rotation.x = -0.15; b[arms[1].hand].rotation.x = 0; }
      b[mane].rotation.x = go * 0.12 + run * 0.45 + Math.sin(seconds * 2.3) * 0.03 + Math.sin(stride * 2) * 0.05 * go;
      for (const w of root.userData.wings || []) { const flap = Math.sin(seconds * (act ? 9 : 2.4)); b[w.a].rotation.y = w.s * (0.2 + flap * 0.3); b[w.b].rotation.y = w.s * flap * 0.25; }
      if (act) {
        act.t += dt;
        const t = Math.min(1, act.t / lengths[act.name]), bell = Math.sin(Math.PI * t), right = arms[1], left = arms[0];
        if (act.name === 'attack') {
          const raise = t < 0.35 ? t / 0.35 : Math.max(0, 1 - (t - 0.35) / 0.2), swing = t < 0.35 ? 0 : Math.sin(Math.PI * Math.min(1, (t - 0.35) / 0.65));
          b[right.up].rotation.x = -raise * 2.7 - swing * 1.1; b[right.up].rotation.z = raise * 0.35; b[right.low].rotation.x = -raise * 0.9 - 0.2;
          b[chest].rotation.y = raise * 0.55 - swing * 0.75; b[spine].rotation.x += swing * 0.35; b[legs[0].up].rotation.x -= swing * 0.5; b[legs[0].low].rotation.x += swing * 0.5;
        } else if (act.name === 'wave') { b[right.up].rotation.z = 2.5 * Math.min(1, bell * 2); b[right.low].rotation.z = Math.sin(t * 22) * 0.45; b[right.low].rotation.x = -0.2; } else if (act.name === 'cheer') { for (const a of arms) { b[a.up].rotation.z = a.s * 2.6 * Math.min(1, bell * 2); b[a.low].rotation.x = -0.35; } b[hips].position.y += Math.abs(Math.sin(t * 12)) * 0.07; } else if (act.name === 'jump') {
          b[hips].position.y += bell * 0.55;
          legs.forEach((l, i) => { b[l.up].rotation.x = -bell * (i ? 1 : 0.45); b[l.low].rotation.x = bell * 1.3; });
          for (const a of arms) { b[a.up].rotation.z = a.s * bell * 1.1; b[a.up].rotation.x = -bell * 0.7; }
        } else if (act.name === 'hit') { b[spine].rotation.x = -bell * 0.45; b[head].rotation.x = -bell * 0.4; for (const a of [left, right]) b[a.up].rotation.z = a.s * bell * 0.5; } else if (act.name === 'die') {
          const down = t * t;
          b[hips].position.y -= down * 0.82; b[hips].rotation.x = -down * 1.5;
          for (const l of legs) { b[l.up].rotation.x = -down * 0.25 * (l.s + 1.4); b[l.low].rotation.x = down * 0.5; }
          for (const a of arms) b[a.up].rotation.z = a.s * down * 1.1;
        }
        if (t >= 1 && act.name !== 'die') act = null;
      }
      blink -= dt;
      const closed = blink < 0.12 || act?.name === 'hit' || act?.name === 'die';
      if (blink < 0) blink = 2 + random() * 4;
      if (looks.map !== (closed ? shut : open)) looks.map = closed ? shut : open;
      return me;
    },
  };
  return me.move(0);
}

/* The old names that now have a fully sculpted body in beasts.js, with the size that matches what they were. */
const CREATURE_SKINNED = { dragon: ['dragon', 0.42], wolf: ['wolf', 1], beast: ['bear', 0.85], bird: ['eagle', 1.1], spider: ['spider', 0.45], horse: ['horse', 1], cat: ['cat', 1], lion: ['lion', 1], tiger: ['tiger', 1], bear: ['bear', 1], deer: ['deer', 1], eagle: ['eagle', 1], shark: ['shark', 1], fish: ['fish', 1] };

/* What tells one kind of creature from another, for those still built here. lengths in metres at size 1. */
const BEASTS = {
  ant: { legs: 3, long: 0.9, high: 0.45, thick: 0.17, neck: 0.18, tail: 0.65, wings: 0, horns: 0, jaw: 0.24, colour: '#6e2b14', belly: '#8d4420', glow: '#ffae45', sprawl: 0.75, bulb: true, feelers: true },
  ray: { legs: 0, long: 1.4, high: 3, thick: 0.28, neck: 0.3, tail: 2.2, wings: 2.6, horns: 0, jaw: 0.2, colour: '#232b3d', belly: '#c9d3e0', glow: '#7fe3ff', glide: true },
};

/**
 * A creature facing +z with its feet at 0 (rays, sharks and fish float). kind: dragon, wolf, beast, bird, spider, ant,
 * ray, horse, cat, lion, tiger, bear, deer, eagle, shark or fish. size scales it; colour, belly and glow (eyes and
 * markings) restyle it.
 */
function creature(THREE, { kind = 'dragon', size = 1, colour, belly, glow, seed = 1, saddle = false } = {}) {
  if (!BEASTS[kind]) {
    const asked = CREATURE_SKINNED[kind] ? kind : 'dragon', [name, scale] = CREATURE_SKINNED[asked];
    const colours = {};
    if (colour) colours.body = colour;
    if (belly) colours.belly = belly;
    if (glow) colours.eye = glow;
    const made = beast(THREE, { kind: name, seed, colours, scale: scale * size });
    const jawAt = made.plan.joints.findIndex((joint) => joint.name === 'jaw');
    const me = {
      object: made.object, kind: asked, bones: made.bones, head: made.bones[made.plan.head], jaw: made.bones[jawAt],
      seat: saddle ? made.seat : null,
      play(act) { made.play(act); return me; },
      get busy() { return made.busy; },
      move(dt, state) { made.move(dt, state); return me; },
    };
    return me;
  }
  const k = BEASTS[kind], random = dice(seed).next, root = new THREE.Group(), rig = boneSet(THREE, root), mesh = flesh();
  const main = new THREE.Color(colour || k.colour), under = new THREE.Color(belly || k.belly), light = new THREE.Color(glow || k.glow);
  const hide = new THREE.MeshStandardMaterial({ roughness: k.sprawl ? 0.32 : 0.62, metalness: k.sprawl ? 0.35 : 0.08, vertexColors: true });
  const skinThin = new THREE.MeshStandardMaterial({ roughness: 0.55, vertexColors: true, side: THREE.DoubleSide, emissive: main.clone().multiplyScalar(0.12) });
  const mottled = () => { const c = main.clone(); c.offsetHSL(0, 0, (random() - 0.5) * 0.07); return c.toArray(); };
  const high = k.high, half = k.long / 2;

  const body = rig.add([0, high, -half * 0.5]), shoulder = rig.add([0, high, half * 0.4], body);
  const necks = [shoulder];
  for (let i = 1; i <= 3; i += 1) necks.push(rig.add([0, high + k.neck * 0.62 * (i / 3) ** 1.2, half * 0.4 + k.neck * 0.8 * (i / 3)], necks[i - 1]));
  const tails = [body];
  for (let i = 1; i <= 6; i += 1) tails.push(rig.add([0, high - (high * 0.45 * (i / 6) ** 1.4) * (k.bulb ? 0 : 1), -half * 0.5 - k.tail * (i / 6)], tails[i - 1]));

  const spineRings = [];
  const along = (bone, z, y, r, wide = 1) => spineRings.push({ at: [0, y, z], rx: r * wide, rz: r, bone, colour: mottled(), belly: under.toArray() });
  const boneZ = (i) => -half * 0.5 - k.tail * (i / 6), boneY = (i) => high - (k.bulb ? 0 : high * 0.45 * (i / 6) ** 1.4);
  if (k.bulb) {
    along(tails[6], boneZ(6), boneY(6), 0.02);
    for (const [i, r] of [[5, 0.85], [4, 1.35], [3, 1.45], [2, 1.05]]) along(tails[i], boneZ(i), boneY(i), k.thick * r);
    along(tails[1], boneZ(1), high, k.thick * 0.3); along(body, -half * 0.5, high, k.thick * 0.75); along(body, -half * 0.1, high, k.thick * 0.4); along(shoulder, half * 0.3, high, k.thick); along(shoulder, half * 0.55, high, k.thick * 0.5);
  } else {
    for (let i = 6; i >= 1; i -= 1) along(tails[i], boneZ(i), boneY(i), 0.015 + k.thick * 0.75 * (1 - i / 6.3) ** 1.1);
    along(body, -half * 0.5, high, k.thick * 0.92, k.glide ? 2.2 : 1); along(body, -half * 0.1, high, k.thick, k.glide ? 2.8 : 0.95); along(shoulder, half * 0.4, high + 0.03, k.thick * 1.12, k.glide ? 2.1 : 1);
  }
  for (let i = 1; i <= 3; i += 1) along(necks[i], half * 0.4 + k.neck * 0.8 * (i / 3), high + k.neck * 0.62 * (i / 3) ** 1.2, k.thick * (0.78 - i * 0.1));
  mesh.loft('hide', spineRings, { sides: 22, up: false });

  // Legs: hip, knee and foot, planted or sprawled out sideways.
  const legs = [];
  for (let pair = 0; pair < k.legs; pair += 1) {
    const t = k.legs === 1 ? 0.45 : k.legs === 2 ? pair : pair / (k.legs - 1);
    const z = k.sprawl ? half * 0.55 - t * half * 0.75 : k.legs === 1 ? 0 : -half * 0.45 + t * half * 0.8, parent = k.sprawl ? shoulder : k.legs === 1 ? body : pair ? shoulder : body;
    for (const s of [-1, 1]) {
      const hipAt = [s * k.thick * 0.7, high - k.thick * 0.2, z];
      const kneeAt = k.sprawl ? [s * (k.thick + k.sprawl * 0.45), high + k.sprawl * 0.3, z + (t - 0.5) * -0.5] : [s * k.thick * 0.95, high * 0.48, z + (pair ? 0.12 : -0.16) * k.long * 0.3];
      const footAt = k.sprawl ? [s * (k.thick + k.sprawl * 0.8), 0.04, z + (t - 0.5) * -1.1] : [s * k.thick * 0.95, 0.06, z + (pair ? 0.02 : 0.1) * k.long * 0.2];
      const hip = rig.add(hipAt, parent), knee = rig.add(kneeAt, hip);
      const r = k.sprawl ? k.thick * 0.2 : k.thick * 0.42, mid = (a, b, u) => a.map((v, i) => v + (b[i] - v) * u);
      const ringAt = (at, radius, bone, other, blend) => ({ at, rx: radius, rz: radius, bone, other, blend, colour: mottled() });
      mesh.loft('hide', [ringAt(footAt, r * 0.3, knee), ringAt(mid(footAt, kneeAt, 0.5), r * 0.5, knee), ringAt(kneeAt, r * 0.66, knee, hip, 0.5), ringAt(mid(kneeAt, hipAt, 0.5), r * 1.05, hip), ringAt(hipAt, r * 1.05, hip), ringAt([hipAt[0] * 0.7, hipAt[1] + r * 1.1, hipAt[2]], r * 0.3, hip)], { sides: 14 });
      if (!k.sprawl) for (const toe of [-1, 0, 1]) mesh.loft('hide', [ringAt(footAt, r * 0.3, knee), ringAt([footAt[0] + toe * r * 0.55, 0.025, footAt[2] + r * 1.3], r * 0.06, knee)], { sides: 6 });
      legs.push({ s, pair, hip, knee });
    }
  }

  const wingBones = [];
  if (k.wings) for (const s of [-1, 1]) {
    const span = k.wings, y = high + k.thick * (k.glide ? 0 : 0.7), z = half * 0.3;
    const a = rig.add([s * k.thick * (k.glide ? 1.5 : 0.6), y, z], shoulder), b = rig.add([s * span * 0.45, y + (k.glide ? 0 : span * 0.14), z + span * 0.04], a), c = rig.add([s * span * 0.78, y + (k.glide ? 0 : span * 0.08), z - span * 0.08], b);
    const tone = main.clone().offsetHSL(0.02, 0, 0.06).toArray(), edge = (k.glide ? under : main).clone().offsetHSL(0, 0.1, 0.12).toArray();
    const pt = (x, dy, dz, bone, shade = tone) => ({ at: [s * x, y + dy, z + dz], bone, colour: shade });
    const points = [pt(k.thick * 0.6, 0, 0.1, a), pt(span * 0.45, k.glide ? 0 : span * 0.14, span * 0.04, b), pt(span * 0.78, k.glide ? 0 : span * 0.08, -span * 0.08, c), pt(span * 1.08, 0, -span * 0.32, c, edge),
      pt(span * 0.8, -0.04, -span * 0.3, c, edge), pt(span * 0.68, -0.03, -span * 0.44, b, edge), pt(span * 0.46, -0.05, -span * 0.32, b, edge), pt(span * 0.28, -0.06, -span * 0.45, a, edge), pt(k.thick * 0.6, -0.05, -half * 0.8, a)];
    mesh.sheet('thin', points, [[0, 1, 8], [1, 6, 8], [6, 7, 8], [1, 2, 6], [2, 5, 6], [2, 4, 5], [2, 3, 4]]);
    const bonesAt = [points[0], points[1], points[2], points[3]];
    for (let i = 0; i < 3; i += 1) mesh.loft('hide', [bonesAt[i], bonesAt[i + 1]].map((p, j) => ({ at: p.at, rx: k.thick * 0.14 * (1 - (i + j) * 0.24), rz: k.thick * 0.14 * (1 - (i + j) * 0.24), bone: p.bone, colour: mottled() })), { sides: 8, up: false });
    wingBones.push({ s, a, b, c });
  }
  mesh.build(THREE, root, rig.skeleton(), { hide, thin: skinThin });

  // Head: skull, two jaws, teeth, eyes that shine, horns, ears or feelers.
  const headBone = rig.bones[necks[3]], head = new THREE.Group(); headBone.add(head);
  const solid = new THREE.MeshStandardMaterial({ color: main, roughness: hide.roughness, metalness: hide.metalness }), bone = new THREE.MeshStandardMaterial({ color: '#e9dfc8', roughness: 0.4 });
  const dark = new THREE.MeshStandardMaterial({ color: '#2a161a', roughness: 0.5 }), shine = new THREE.MeshBasicMaterial({ color: light.clone().multiplyScalar(3) });
  const add = (g, m, x = 0, y = 0, z = 0, parent = head) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o; };
  const J = k.jaw, wide = J * 0.5;
  add(new THREE.SphereGeometry(wide * 0.95, 24, 18).scale(1, 0.85, 1.15), solid, 0, J * 0.12, J * 0.15);
  const snout = (lower) => { const g = new THREE.CylinderGeometry(wide * (k.beak ? 0.05 : 0.32), wide * (lower ? 0.6 : 0.75), J * (lower ? 0.85 : 1), 16).rotateX(Math.PI / 2).scale(1, lower ? 0.35 : 0.55, 1).translate(0, 0, J * (lower ? 0.42 : 0.5)); return g; };
  add(snout(false), k.beak ? shine.clone() : solid, 0, J * 0.05, J * 0.32);
  if (k.beak) head.children.at(-1).material.color.set(light).multiplyScalar(0.8);
  const jaw = new THREE.Group(); jaw.position.set(0, -J * 0.14, J * 0.25); head.add(jaw);
  add(snout(true), k.beak ? bone : solid, 0, -J * 0.03, 0, jaw);
  if (!k.beak && !k.sprawl && !k.glide) for (let i = 0; i < 6; i += 1) for (const s of [-1, 1]) {
    const z = J * (0.3 + i * 0.12), x = s * wide * (0.55 - i * 0.055);
    add(new THREE.ConeGeometry(J * 0.028, J * 0.11, 6).rotateX(Math.PI), bone, x, -J * 0.1, z + J * 0.3);
    add(new THREE.ConeGeometry(J * 0.024, J * 0.09, 6), bone, x * 0.9, J * 0.08, z - J * 0.05, jaw);
  }
  for (const s of [-1, 1]) {
    add(new THREE.SphereGeometry(J * (k.sprawl ? 0.14 : 0.085), 14, 12), shine, s * wide * 0.66, J * 0.25, J * 0.5);
    if (!k.beak && !k.glide) add(new THREE.BoxGeometry(wide * 0.6, J * 0.07, J * 0.3), solid, s * wide * 0.62, J * 0.36, J * 0.5).rotation.z = s * 0.35;
    if (k.horns) { const horn = add(new THREE.ConeGeometry(J * 0.11, J * 0.95, 10).translate(0, J * 0.47, 0), bone, s * wide * 0.55, J * 0.38, 0); horn.rotation.set(-0.9, 0, -s * 0.4); add(new THREE.ConeGeometry(J * 0.07, J * 0.4, 8).translate(0, J * 0.2, 0), bone, s * wide * 0.85, J * 0.15, J * 0.1).rotation.set(-1.1, 0, -s * 0.9); }
    if (k.ears) add(new THREE.ConeGeometry(J * 0.16, J * 0.42, 4).translate(0, J * 0.2, 0), solid, s * wide * 0.62, J * 0.42, J * 0.02).rotation.z = -s * 0.25;
    if (k.feelers) { const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(s * wide * 0.3, J * 0.4, J * 0.5), new THREE.Vector3(s * J * 0.9, J * 1.5, J * 0.9), new THREE.Vector3(s * J * 1.1, J * 0.8, J * 2)); add(new THREE.TubeGeometry(curve, 16, J * 0.03, 6), solid); }
    if (k.sprawl) add(new THREE.TorusGeometry(J * 0.35, J * 0.07, 6, 14, Math.PI * 0.75), dark, s * wide * 0.45, -J * 0.1, J * 1.05).rotation.set(Math.PI / 2, 0, s > 0 ? -0.2 : 1.0);
  }
  if (k.sprawl) for (let i = 0; i < 4; i += 1) add(new THREE.SphereGeometry(J * 0.06, 8, 8), shine, (i - 1.5) * wide * 0.32, J * 0.48, J * 0.38);
  if (saddle) {
    const seat = new THREE.Group(); seat.position.set(0, k.thick * 1.02, half * 0.65); rig.bones[body].add(seat);
    add(new THREE.BoxGeometry(k.thick * 0.9, 0.09, k.long * 0.3), new THREE.MeshStandardMaterial({ color: '#5a2f1c', roughness: 0.75 }), 0, 0, 0, seat);
    root.userData.seat = seat;
  }
  root.scale.setScalar(size);

  const b = rig.bones;
  let seconds = random() * 10, stride = 0, pace = 0, act = null;
  const lengths = { attack: 0.8, roar: 1.6, hit: 0.45, die: 1.8 };
  const me = {
    object: root, kind, bones: b, head, jaw,
    /* Where a rider sits, when made with a saddle. */
    seat: root.userData.seat || null,
    play(name) { if (lengths[name] && act?.name !== 'die') act = { name, t: 0 }; return me; },
    get busy() { return act ? act.name : null; },
    /* speed drives the gait; flying beats the wings and tucks the legs. */
    move(dt = 0.016, { speed = 0, flying = k.glide } = {}) {
      dt = Math.max(0, Math.min(0.1, dt)); seconds += dt;
      pace += (speed - pace) * Math.min(1, dt * 6);
      const go = flying ? 0 : Math.min(1, pace / 1);
      stride += dt * (go ? 3 + pace * (k.sprawl ? 5 : 1.4) : 0);
      for (const bone of b) bone.rotation.set(0, 0, 0);
      const breathe = Math.sin(seconds * 1.5), flap = Math.sin(seconds * (k.glide ? 2 : flying ? 5.5 : 1.3));
      b[body].position.set(0, high + breathe * 0.012 + Math.abs(Math.cos(stride)) * go * 0.05 + (flying ? -flap * 0.14 * (k.glide ? 0.6 : 1) : 0), -half * 0.5);
      tails.slice(1).forEach((i, n) => { b[i].rotation.y = Math.sin(seconds * 2 - n * 0.6 + stride * 0.4) * (0.06 + go * 0.05) * (k.bulb ? 0.2 : 1); if (k.glide) b[i].rotation.x = Math.sin(seconds * 2 - n * 0.7) * 0.07; });
      necks.slice(1).forEach((i, n) => { b[i].rotation.y = Math.sin(seconds * 0.7 - n * 0.4) * 0.09; b[i].rotation.x = Math.sin(seconds * 1.1 - n * 0.5) * 0.035; });
      legs.forEach((l) => {
        const w = stride + (l.pair + (l.s > 0 ? 1 : 0)) * Math.PI;
        if (k.sprawl) { b[l.hip].rotation.y = l.s * Math.sin(w) * 0.32 * go; b[l.hip].rotation.z = l.s * Math.max(0, Math.cos(w)) * 0.28 * go; } else { b[l.hip].rotation.x = -Math.sin(w) * 0.5 * go + (flying ? 0.8 : 0); b[l.knee].rotation.x = Math.max(0, Math.cos(w)) * 0.8 * go + (flying ? 0.7 : 0); }
      });
      for (const w of wingBones) {
        const beat = flying ? flap : 0;
        b[w.a].rotation.z = w.s * (flying ? beat * (k.glide ? 0.3 : 0.55) : -0.15 + breathe * 0.02);
        b[w.b].rotation.z = w.s * (flying ? Math.sin(seconds * (k.glide ? 2 : 5.5) - 0.8) * (k.glide ? 0.3 : 0.45) : 0.5);
        b[w.c].rotation.z = w.s * (flying ? Math.sin(seconds * (k.glide ? 2 : 5.5) - 1.5) * 0.35 : -1.3);
        if (!flying) b[w.a].rotation.y = w.s * 0.6;
      }
      jaw.rotation.x = 0.06 + Math.max(0, breathe) * 0.05;
      if (act) {
        act.t += dt;
        const t = Math.min(1, act.t / lengths[act.name]), bell = Math.sin(Math.PI * t);
        if (act.name === 'attack') { const lunge = t < 0.35 ? -t / 0.35 : Math.sin(Math.PI * Math.min(1, (t - 0.35) / 0.65)) * 1.4; necks.slice(1).forEach((i) => { b[i].rotation.x = lunge * 0.28; }); b[body].position.z += lunge * k.long * 0.14; jaw.rotation.x = bell * 0.85; } else if (act.name === 'roar') { necks.slice(1).forEach((i) => { b[i].rotation.x = -bell * 0.28; }); jaw.rotation.x = bell * (0.8 + Math.sin(seconds * 40) * 0.06); for (const w of wingBones) { b[w.a].rotation.z = w.s * bell * 0.6; b[w.b].rotation.z *= 1 - bell; b[w.c].rotation.z *= 1 - bell; b[w.a].rotation.y *= 1 - bell; } } else if (act.name === 'hit') { b[shoulder].rotation.x = -bell * 0.25; necks.slice(1).forEach((i) => { b[i].rotation.y += bell * 0.3; }); } else if (act.name === 'die') { const down = t * t; b[body].position.y -= down * (high - k.thick * 0.7); b[body].rotation.z = down * (k.sprawl ? Math.PI : 1.35); if (k.sprawl) b[body].position.y += down * k.thick; necks.slice(1).forEach((i) => { b[i].rotation.x = down * 0.25; }); jaw.rotation.x = down * 0.5; }
        if (t >= 1 && act.name !== 'die') act = null;
      }
      return me;
    },
  };
  return me.move(0);
}

export { animeCharacter, creature };
