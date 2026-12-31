/**
 * A whole rich outdoor world in one call, all made in code: shaped ground, a sea that is clear in the shallows and
 * foams on the shore, thousands of moving grass blades, trees and rocks, a sky, and a film picture (glow, filmic
 * colour, grading). Xroga's own code, so a game starts from a picture worth looking at, not from flat boxes.
 */

import { dice } from './play.js';
import { plant, sky, spread, weather } from './scenery.js';
import { scannedDressing } from './scanned.js';

/* A spray of leaves drawn once and cut out by its shape. */
function leafPicture(THREE, colour, seed, long = 2.4) {
  const canvas = Object.assign(globalThis.document.createElement('canvas'), { width: 256, height: 256 }), g = canvas.getContext('2d'), r = dice(seed), base = new THREE.Color(colour), tone = new THREE.Color();
  for (let i = 0; i < 520; i += 1) {
    const a = r.between(0, Math.PI * 2), d = Math.sqrt(r.next()) * 112, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, size = r.between(5, 10.5), turn = a + r.between(-0.9, 0.9);
    tone.copy(base).offsetHSL(r.between(-0.07, 0.05), r.between(-0.1, 0.06), r.between(-0.05, 0.13) - (y - 128) / 1500);
    g.fillStyle = `#${tone.getHexString()}`; g.beginPath(); g.ellipse(x, y, size, size / long, turn, 0, Math.PI * 2); g.fill();
    tone.offsetHSL(0, 0, 0.09); g.strokeStyle = `#${tone.getHexString()}`; g.lineWidth = 0.8; g.beginPath(); g.moveTo(x - Math.cos(turn) * size, y - Math.sin(turn) * size); g.lineTo(x + Math.cos(turn) * size, y + Math.sin(turn) * size); g.stroke();
  }
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
  return map;
}

/* A crown of leaf cards around a middle, lit as one soft round mass. */
function crown(THREE, { cards = 60, wide = 3, high = 2.2, card = 1.8, up = 0, seed = 1 } = {}) {
  const r = dice(seed), positions = [], normals = [], uvs = [], index = [], quad = new THREE.Vector3(), side = new THREE.Vector3(), tall = new THREE.Vector3(), out = new THREE.Vector3();
  for (let i = 0; i < cards; i += 1) {
    out.set(r.between(-1, 1), r.between(-0.7, 1), r.between(-1, 1)).normalize();
    const reach = r.between(0.35, 1), at = [out.x * wide * reach, up + out.y * high * reach, out.z * wide * reach];
    side.set(r.between(-1, 1), r.between(-0.5, 0.5), r.between(-1, 1)).normalize(); tall.crossVectors(side, out).normalize();
    const n = positions.length / 3, size = card * r.between(0.7, 1.2) / 2;
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      quad.set(...at).addScaledVector(side, u * size).addScaledVector(tall, v * size);
      positions.push(quad.x, quad.y, quad.z); uvs.push((u + 1) / 2, (v + 1) / 2);
      const soft = out.clone().add(new THREE.Vector3(0, 0.6, 0)).normalize(); normals.push(soft.x, soft.y, soft.z);
    }
    index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3)); geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); geometry.setIndex(index);
  return geometry;
}

/* Thousands of leafy trees and undergrowth that sway, as two shapes drawn many times. */
/* A fir's crown: tiers of drooping boughs, wide at the foot and narrow at the tip. */
function conifer(THREE, seed) {
  const r = dice(seed + 29), places = [], uvs = [], normals = [], index = [];
  for (let tier = 0; tier < 13; tier += 1) {
    const y = 1.3 + tier * 0.52, reach = 2.5 * (1 - tier / 14) + 0.25, boughs = tier > 9 ? 5 : 7;
    for (let b = 0; b < boughs; b += 1) {
      const way = (b / boughs) * Math.PI * 2 + tier * 0.9 + r.between(-0.25, 0.25), long = reach * r.between(0.82, 1.12), wide = long * 0.42, cos = Math.cos(way), sin = Math.sin(way), from = places.length / 3;
      for (const [out, across, drop] of [[0, -0.25, 0.32], [0, 0.25, 0.32], [1, -1, -0.3], [1, 1, -0.3]]) {
        places.push(cos * long * out - sin * wide * across, y + drop * long * 0.8, sin * long * out + cos * wide * across);
        normals.push(cos * 0.45, 0.89, sin * 0.45); uvs.push(out ? 0.98 : 0.3, across > 0 ? 0.85 : 0.15);
      }
      index.push(from, from + 2, from + 1, from + 1, from + 2, from + 3);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3)); geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3)); geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); geometry.setIndex(index);
  return geometry;
}

function jungle(THREE, height, { size, many, colour, seed = 6, tall = 1, pine = false, clear = 16 }) {
  const time = { value: 0 }, group = new THREE.Group(), owned = [], bark = new THREE.MeshStandardMaterial({ color: '#5d4630', roughness: 1 });
  const leaves = (map) => {
    // Cards keep their soft normals on both faces, or half of every crown is black.
    const material = new THREE.MeshStandardMaterial({ map, alphaTest: 0.34, side: THREE.DoubleSide, roughness: 0.78, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.2 });
    material.alphaToCoverage = true;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.wind = time;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float wind;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvec3 base = instanceMatrix[3].xyz; transformed.x += sin(wind * 1.4 + base.x * .3 + position.y) * .07 * position.y; transformed.z += cos(wind * 1.1 + base.z * .27 + position.x) * .05 * position.y;');
      // A leaf against the lens would fill the screen; it goes before the camera meets it.
      shader.fragmentShader = shader.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (length(vViewPosition) < 2.6) discard;').replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\nnormal *= faceDirection;\n#endif');
    };
    owned.push(map, material); cards.push(material);
    return material;
  };
  const cards = [];
  /* A crown card with many copies of a photographed sprig on it, in place of the drawn one. */
  const photograph = (sprig, snowy) => {
    const side = 512, canvas = Object.assign(globalThis.document.createElement('canvas'), { width: side, height: side }), brush = canvas.getContext('2d'), r = dice(seed + 17);
    for (let i = 0; i < 42; i += 1) {
      const far = Math.sqrt(r.next()) * side * 0.36, way = r.between(0, Math.PI * 2), big = side * r.between(0.2, 0.34);
      brush.save(); brush.translate(side / 2 + Math.cos(way) * far, side / 2 + Math.sin(way) * far); brush.rotate(r.between(0, Math.PI * 2)); brush.drawImage(sprig, -big / 2, -big / 2, big, big); brush.restore();
    }
    // Dark needles with snow lying on them in clumps.
    if (snowy) {
      brush.globalCompositeOperation = 'source-atop';
      brush.fillStyle = 'rgba(8,34,30,0.35)'; brush.fillRect(0, 0, side, side);
      brush.fillStyle = 'rgba(232,241,250,0.92)';
      for (let i = 0; i < 240; i += 1) { brush.beginPath(); brush.ellipse(r.between(0, side), r.between(0, side), r.between(5, 17), r.between(3, 9), r.between(0, 3.1), 0, Math.PI * 2); brush.fill(); }
    }
    const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8; owned.push(map);
    cards.forEach((material) => { material.map = map; material.emissiveMap = map; material.emissiveIntensity = snowy ? 0.05 : 0.16; material.needsUpdate = true; });
  };
  const place = (geometry, material, count, grow, apart, salt, shade) => {
    const r = dice(seed + salt), mesh = new THREE.InstancedMesh(geometry, material, count), m = new THREE.Matrix4(), q = new THREE.Quaternion(), turn = new THREE.Euler(), tint = new THREE.Color(), n = noise(seed + 3);
    let made = 0;
    for (let tries = 0; tries < count * 14 && made < count; tries += 1) {
      const x = r.between(-size * 0.45, size * 0.45), z = r.between(-size * 0.45, size * 0.45), y = height(x, z);
      // Woods grow in patches, above the beach, not on cliffs or peaks.
      // Where the game starts stays open, so the first picture is the world and not the inside of one tree.
      if (Math.hypot(x, z - 26) < clear + grow[1] * 2 || y < 2.4 || y > 30 || n.layers(x / 38, z / 38, 3) < apart || Math.hypot(height(x + 1.5, z) - y, height(x, z + 1.5) - y) > 1.7) continue;
      const k = r.between(grow[0], grow[1]);
      m.compose(new THREE.Vector3(x, y - 0.25, z), q.setFromEuler(turn.set(0, r.between(0, 6.28), 0)), new THREE.Vector3(k, k * r.between(0.85, 1.2), k));
      mesh.setMatrixAt(made, m); mesh.setColorAt(made, tint.setHSL(r.between(0.22, 0.34), 0.25, r.between(0.6, 0.95) * shade)); made += 1;
    }
    mesh.count = made; mesh.castShadow = true; mesh.receiveShadow = !material.map; group.add(mesh); owned.push(geometry, mesh);
  };
  const long = pine ? 6 : 2.4;
  const canopy = pine ? conifer(THREE, seed) : crown(THREE, { cards: 64, wide: 3, high: 2.1, card: 2.1, up: 4.4 * tall, seed });
  place(canopy, leaves(leafPicture(THREE, colour, seed, long)), many, [0.65, 1.35], 0.42, 1, 1);
  place(new THREE.CylinderGeometry(0.16, 0.34, 4.6 * tall, 6).translate(0, 2.3 * tall, 0), (() => { owned.push(bark); return bark; })(), many, [0.65, 1.35], 0.42, 1, 1.3);
  place(crown(THREE, { cards: 16, wide: 1.1, high: 0.7, card: 1.1, up: 0.55, seed: seed + 1 }), leaves(leafPicture(THREE, colour, seed + 1, 3.4)), many * 3, [0.6, 1.5], 0.36, 2, 0.95);
  return { group, time, bark, photograph, dispose() { owned.forEach((o) => o.dispose()); } };
}

/*
 * Grown trees with real boughs and leaf sprays (dgreenheck/ez-tree, MIT). Its library carries its own copy of three, so
 * only the shapes and pictures are taken from it and drawn with ours.
 */
/* Coconut palms: a leaning ringed trunk and a crown of arched fronds, each with its leaflets drawn one by one. */
function palms(THREE, height, { size, many = 90, seed = 3 }) {
  const r = dice(seed + 57), group = new THREE.Group(), owned = [], time = { value: 0 };
  const canvas = Object.assign(globalThis.document.createElement('canvas'), { width: 1024, height: 384 }), brush = canvas.getContext('2d');
  for (let i = 0; i < 86; i += 1) {
    const t = i / 86, x = 24 + t * 930, long = 178 * Math.sin(Math.PI * (0.12 + t * 0.82)) * r.between(0.82, 1);
    for (const side of [-1, 1]) {
      brush.fillStyle = `hsl(${r.between(78, 108)}, ${r.between(48, 68)}%, ${r.between(20, 38)}%)`;
      brush.beginPath(); brush.moveTo(x, 192); brush.quadraticCurveTo(x + long * 0.34, 192 + side * long * 0.56, x + long * r.between(0.55, 0.75), 192 + side * long); brush.quadraticCurveTo(x + long * 0.24, 192 + side * long * 0.6, x + 13, 192); brush.fill();
    }
  }
  brush.strokeStyle = '#8a8a3c'; brush.lineWidth = 9; brush.lineCap = 'round'; brush.beginPath(); brush.moveTo(4, 192); brush.lineTo(975, 192); brush.stroke();
  const leaf = new THREE.CanvasTexture(canvas); leaf.colorSpace = THREE.SRGBColorSpace; leaf.anisotropy = 8;
  /* One crown: fronds round the top, the young ones rising and the old ones hanging. */
  const crown = () => {
    const places = [], uvs = [], index = [];
    for (let f = 0; f < 15; f += 1) {
      const way = f * 2.4 + r.between(-0.2, 0.2), lift = 1.05 - (f / 15) * 1.5, long = r.between(3.2, 4.3), from = places.length / 3;
      for (let i = 0; i <= 14; i += 1) {
        const t = i / 14, out = long * t * Math.cos(lift * (1 - t)), up = long * (Math.sin(lift) * t - 0.55 * t * t);
        for (let j = 0; j <= 4; j += 1) {
          const across = (j / 4 - 0.5) * 1.6, x = Math.cos(way) * out - Math.sin(way) * across, z = Math.sin(way) * out + Math.cos(way) * across;
          places.push(x, up - across * across * 0.34, z); uvs.push(t, j / 4);
          if (i < 14 && j < 4) { const a = from + i * 5 + j; index.push(a, a + 5, a + 1, a + 1, a + 5, a + 6); }
        }
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(places, 3)); geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); geometry.setIndex(index); geometry.computeVertexNormals();
    return geometry;
  };
  const tall = 6.4, lean = 1.5, trunk = new THREE.CylinderGeometry(0.13, 0.24, tall, 12, 46).translate(0, tall / 2, 0), at = trunk.attributes.position;
  for (let i = 0; i < at.count; i += 1) {
    const y = at.getY(i), ring = 1 + 0.16 * Math.abs(Math.sin(y * 17)) ** 6;
    at.setXYZ(i, at.getX(i) * ring + lean * (y / tall) ** 2, y, at.getZ(i) * ring);
  }
  trunk.computeVertexNormals();
  const bark = new THREE.MeshStandardMaterial({ color: '#8d765a', roughness: 1 });
  const green = new THREE.MeshStandardMaterial({ map: leaf, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.62, emissive: '#ffffff', emissiveMap: leaf, emissiveIntensity: 0.14 });
  green.alphaToCoverage = true;
  green.onBeforeCompile = (shader) => {
    shader.uniforms.wind = time;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float wind;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += sin(wind * 1.6 + instanceMatrix[3].x + position.x + position.z) * .06 * length(position.xz);');
  };
  const top = crown().translate(lean, tall, 0), spots = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), turn = new THREE.Euler();
  for (let tries = 0; tries < many * 40 && spots.length < many; tries += 1) {
    const far = 17 + r.next() ** 1.4 * size * 0.42, way = r.between(0, Math.PI * 2), x = Math.cos(way) * far, z = 26 + Math.sin(way) * far, y = height(x, z);
    if (y < 0.8 || y > 16 || Math.hypot(height(x + 1.5, z) - y, height(x, z + 1.5) - y) > 2.2) continue;
    spots.push([x, y - 0.2, z, r.between(0, 6.28), r.between(0.75, 1.3)]);
  }
  for (const [geometry, material] of [[trunk, bark], [top, green]]) {
    const mesh = new THREE.InstancedMesh(geometry, material, spots.length);
    spots.forEach(([x, y, z, yaw, k], i) => mesh.setMatrixAt(i, m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(turn.set(0, yaw, 0)), new THREE.Vector3(k, k, k))));
    mesh.castShadow = true; mesh.receiveShadow = geometry === trunk; group.add(mesh); owned.push(mesh, geometry, material);
  }
  owned.push(leaf);
  // The scanned palm bark arrives when it can.
  new THREE.TextureLoader().load(`${SCANS}/Textures/jpg/1k/palm_tree_bark/palm_tree_bark_diff_1k.jpg`, (map) => {
    map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(2, 5); map.colorSpace = THREE.SRGBColorSpace; owned.push(map);
    bark.map = map; bark.color.set('#cbb89c'); bark.needsUpdate = true;
  });
  return { group, time, dispose() { owned.forEach((o) => o.dispose()); } };
}

async function grown(THREE, height, { size, pine, many, seed, clear, snow, gone }) {
  const { Tree } = await import('https://cdn.jsdelivr.net/npm/@dgreenheck/ez-tree@1.1.0/+esm');
  if (gone()) return null;
  const group = new THREE.Group(), owned = [], time = { value: 0 }, r = dice(seed + 91), patch = noise(seed + 3);
  const copy = (mesh, leaf) => {
    const from = mesh.geometry, geometry = new THREE.BufferGeometry(), was = mesh.material;
    for (const name of ['position', 'normal', 'uv']) { const a = from.attributes[name]; if (a) geometry.setAttribute(name, new THREE.BufferAttribute(a.array, a.itemSize)); }
    if (from.index) geometry.setIndex(new THREE.BufferAttribute(from.index.array, 1));
    let map = null;
    if (was.map?.image) { map = new THREE.Texture(was.map.image); map.colorSpace = THREE.SRGBColorSpace; map.wrapS = map.wrapT = THREE.RepeatWrapping; map.flipY = was.map.flipY; map.repeat.copy(was.map.repeat); map.needsUpdate = true; owned.push(map); }
    const material = new THREE.MeshStandardMaterial({ map, color: was.color ? '#' + was.color.getHexString() : '#ffffff', roughness: leaf ? 0.75 : 1, side: leaf ? THREE.DoubleSide : THREE.FrontSide, alphaTest: leaf ? 0.4 : 0 });
    if (leaf) {
      material.alphaToCoverage = true; material.emissive.set('#ffffff'); material.emissiveMap = map; material.emissiveIntensity = 0.22;
      material.onBeforeCompile = (shader) => {
        shader.uniforms.wind = time;
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float wind;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.x += sin(wind * 1.5 + instanceMatrix[3].x + position.y * .2) * .006 * position.y;');
        shader.fragmentShader = shader.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (length(vViewPosition) < 2.6) discard;');
        // Snow lies on the boughs, thicker on some sprays than on others.
        if (snow) shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, vec3(.82, .88, .95), smoothstep(.15, .8, fract(vMapUv.x * 1.7 + vMapUv.y * 2.3)) * .72);\n#include <opaque_fragment>');
      };
    }
    owned.push(geometry, material);
    return { geometry, material };
  };
  let sprig = null;
  const kinds = pine ? ['Pine Medium', 'Pine Large', 'Pine Small'] : ['Oak Medium', 'Ash Medium', 'Aspen Medium'];
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), turn = new THREE.Euler();
  for (let kind = 0; kind < kinds.length; kind += 1) {
    const tree = new Tree(); tree.loadPreset(kinds[kind]); tree.options.seed = seed * 13 + kind; tree.generate();
    // Its pictures load after it is grown.
    for (let wait = 0; wait < 100 && !(tree.leavesMesh.material.map?.image && tree.branchesMesh.material.map?.image); wait += 1) await new Promise((done) => setTimeout(done, 80));
    if (gone()) return null;
    sprig ||= tree.leavesMesh.material.map?.image ?? null;
    const parts = [copy(tree.branchesMesh, false), copy(tree.leavesMesh, true)];
    const box = new THREE.Box3().setFromBufferAttribute(parts[0].geometry.attributes.position), unit = (pine ? 11 : 9) / Math.max(1, box.max.y);
    const spots = [];
    for (let tries = 0; tries < many * 30 && spots.length < many / kinds.length; tries += 1) {
      // Most of them stand where the player starts and first walks.
      const far = clear + r.next() ** 1.5 * size * 0.36, way = r.between(0, Math.PI * 2), x = Math.cos(way) * far, z = 26 + Math.sin(way) * far, y = height(x, z);
      if (y < 2.4 || y > 30 || patch.layers(x / 38, z / 38, 3) < 0.36 || Math.hypot(height(x + 1.5, z) - y, height(x, z + 1.5) - y) > 1.7) continue;
      spots.push([x, y - 0.3, z, r.between(0, 6.28), unit * r.between(0.75, 1.3)]);
    }
    for (const part of parts) {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, spots.length);
      spots.forEach(([x, y, z, yaw, k], i) => mesh.setMatrixAt(i, m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(turn.set(0, yaw, 0)), new THREE.Vector3(k, k, k))));
      mesh.castShadow = true; mesh.receiveShadow = !part.material.alphaTest; group.add(mesh); owned.push(mesh);
    }
    tree.branchesMesh.geometry.dispose(); tree.leavesMesh.geometry.dispose();
  }
  return { group, time, sprig, dispose() { owned.forEach((o) => o.dispose()); } };
}

/* Smooth noise that is the same for the same seed, and layers of it. */
function noise(seed = 1) {
  const at = (x, y) => { const v = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453; return v - Math.floor(v); };
  const one = (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    return at(ix, iy) * (1 - u) * (1 - v) + at(ix + 1, iy) * u * (1 - v) + at(ix, iy + 1) * (1 - u) * v + at(ix + 1, iy + 1) * u * v;
  };
  return { one, layers: (x, y, many = 5) => { let sum = 0, size = 0.5; for (let i = 0; i < many; i += 1) { sum += one(x, y) * size; x = x * 2.03 + 11.7; y = y * 2.01 + 3.1; size *= 0.5; } return sum; },
    ridges: (x, y, many = 5) => { let sum = 0, size = 0.5; for (let i = 0; i < many; i += 1) { sum += (1 - Math.abs(one(x, y) * 2 - 1)) ** 2 * size; x = x * 2.1 + 5.3; y = y * 2.1 + 9.9; size *= 0.5; } return sum; } };
}

/* What each kind of world is made of. colours: shore, ground, high ground, steep rock. */
const WORLDS = {
  island: { scans: ['coast_sand_01', 'forest_ground_04', 'aerial_grass_rock', 'rock_face_03'], heaven: 'qwantani_sunset_puresky', colours: ['#e8d3a2', '#4a6b2c', '#33501f', '#9a8468'], rise: 62, sea: true, trees: [], palms: 230, many: 0, woods: { colour: '#57803a', many: 500 }, grass: '#7c9440', hour: 16.4, mist: 1.5, litter: ['#e9c46a', '#d8737f', '#f1efe6'], motes: 'dust', shallow: '#3fd0c0', deep: '#07395c' },
  forest: { scans: ['coast_sand_01', 'forrest_ground_01', 'forest_ground_04', 'cliff_side'], heaven: 'kloppenheim_06_puresky', colours: ['#6b5a3c', '#3d5a26', '#2f451d', '#6d665a'], rise: 30, sea: true, trees: [], many: 0, woods: { colour: '#6f8a42', many: 2600, pine: true }, grass: '#8a9446', hour: 16.6, mist: 2.6, litter: ['#c9782f', '#a4482a', '#d9b44a'], motes: 'leaves', shallow: '#5d8f7a', deep: '#10332f' },
  desert: { exposure: 0.9, scans: ['aerial_sand', 'sand_01', 'red_sand', 'cliff_side'], heaven: 'qwantani_sunset_puresky', colours: ['#e0b070', '#d79a55', '#c4783c', '#9c5432'], rise: 34, sea: false, trees: [], many: 0, grass: null, hour: 17.1, mist: 1.7, litter: ['#b9824c', '#8a5a36', '#d8b074'], motes: 'dust' },
  snow: { scans: ['snow_02', 'snow_02', 'snow_02', 'rock_face_03'], heaven: 'kloofendal_43d_clear_puresky', realRock: 0, exposure: 0.66, glow: 0.25, colours: ['#b9c4cf', '#eef3f8', '#ffffff', '#6f747d'], rise: 70, sea: true, trees: [], many: 0, woods: { colour: '#7f9c94', many: 800, pine: true }, grass: null, strata: 0.4, hour: 15.6, mist: 1.8, litter: ['#dfe8ef', '#9aa7b4', '#f4f8fb'], motes: 'snow', shallow: '#6fa9bd', deep: '#0d2c44' },
};

/** The shape of the land: heightOf(kind, seed, size) gives height(x, z) in metres; the sea lies at 0. */
function heightOf(kind = 'island', seed = 1, size = 420) {
  const n = noise(seed), k = WORLDS[kind] || WORLDS.island;
  return (x, z) => {
    const edge = Math.hypot(x, z) / (size / 2), hills = n.layers(x / 90 + 3, z / 90 + 7), peaks = n.ridges(x / 130, z / 130);
    if (kind === 'desert') return ((Math.abs(Math.sin(x / 23 + n.layers(x / 60, z / 60) * 6)) ** 1.5) * 4 + peaks ** 2 * k.rise * Math.min(1, edge * 1.4) + hills * 8) * Math.min(1, Math.max(0, (0.98 - Math.max(Math.abs(x), Math.abs(z)) / (size / 2)) / 0.2)) - 1;
    const land = hills * 14 - 4 + peaks ** 2 * k.rise * Math.min(1, Math.max(0, (Math.hypot(x, z) - 40) / 90));
    // Land sinks into the sea towards the rim, so the world has a coast and no visible end.
    const fall = Math.min(1, Math.max(0, (edge - 0.62) / 0.36));
    // High ground steps into ledges and cliffs.
    const step = 7, at = Math.floor(land / step), part = land / step - at, ledged = (at + part * part * part * (part * (part * 6 - 15) + 10)) * step;
    const stepped = land + (ledged - land) * Math.min(1, Math.max(0, (land - 5) / 6)) * Math.min(1, n.layers(x / 60, z / 60, 2) * 1.6);
    return stepped * (1 - fall) - 9 * fall;
  };
}

function ground(THREE, kind, height, size, seed, detail) {
  const k = WORLDS[kind], squares = Math.round(300 * detail), geometry = new THREE.PlaneGeometry(size, size, squares, squares).rotateX(-Math.PI / 2), pos = geometry.attributes.position, n = noise(seed + 9);
  for (let i = 0; i < pos.count; i += 1) pos.setY(i, height(pos.getX(i), pos.getZ(i)));
  geometry.computeVertexNormals();
  const normal = geometry.attributes.normal, colours = new Float32Array(pos.count * 3), c = new THREE.Color(), tones = k.colours.map((h) => new THREE.Color(h));
  const ramp = (v, a, b) => Math.min(1, Math.max(0, (v - a) / (b - a)));
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), patch = n.layers(x / 14, z / 14);
    c.copy(tones[0]).lerp(tones[1], ramp(y + patch * 2, 1.6, 3.4)).lerp(tones[2], ramp(patch, 0.45, 0.65));
    c.lerp(tones[3], ramp(1 - normal.getY(i), 0.14, 0.34));
    if (kind === 'snow') c.lerp(tones[2], ramp(y, 14, 30) * ramp(normal.getY(i), 0.6, 0.85));
    c.multiplyScalar(0.82 + n.one(x * 0.7, z * 0.7) * 0.3);
    colours.set([c.r, c.g, c.b], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0 });
  // Scanned surfaces, once they have arrived; until then these stay off.
  const scan = { wet: { value: k.sea ? 1 : 0 }, realRock: { value: k.realRock ?? 0.6 }, scanned: { value: 0 }, s0: { value: null }, s1: { value: null }, s2: { value: null }, s3: { value: null }, n1: { value: null }, n3: { value: null }, m0: { value: new THREE.Vector3(1, 1, 1) }, m1: { value: new THREE.Vector3(1, 1, 1) }, m2: { value: new THREE.Vector3(1, 1, 1) }, m3: { value: new THREE.Vector3(1, 1, 1) } };
  // Fine grain and small bumps in the shader, so the ground holds up close without any picture file.
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, scan);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 spot;\nvarying float steep;\nvarying vec3 lie;').replace('#include <begin_vertex>', '#include <begin_vertex>\nspot = position; steep = 1. - normal.y; lie = normal;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 spot;
varying float steep;
varying vec3 lie;
uniform float scanned, wet, realRock;
uniform sampler2D s0, s1, s2, s3, n1, n3;
uniform vec3 m0, m1, m2, m3;
float gh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float gn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(gh(i),gh(i+vec2(1,0)),f.x),mix(gh(i+vec2(0,1)),gh(i+vec2(1,1)),f.x),f.y);}
float grain(vec2 p){return gn(p)*.5+gn(p*3.1)*.3+gn(p*9.7)*.2;}
// Two sizes of the same picture, so it does not show as tiles.
vec3 two(sampler2D s, vec2 p){return mix(texture2D(s,p/3.5).rgb, texture2D(s,p/17.3+.37).rgb, .4);}
vec3 wall(sampler2D s){vec3 w=abs(lie); w/=w.x+w.y+w.z+1e-4; return two(s,spot.zy)*w.x+two(s,spot.xz)*w.y+two(s,spot.xy)*w.z;}
// The scan gives the detail, the world's own colour the mood.
vec3 dressed(vec3 own, vec3 pic, vec3 mean, float real){return mix(own*clamp(pic/mean,.35,2.2), pic, real);}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.72 + grain(spot.xz * 1.3) * 0.56;\nif (wet > .5 && spot.y < 0.7) diffuseColor.rgb *= 0.72;\nif (scanned > .5) {\n  vec3 own = vColor.rgb * (wet > .5 && spot.y < .7 ? .72 : 1.);\n  float bare = 1. - smoothstep(1.6, 3.4, spot.y + (gn(spot.xz / 14.) - .5) * 2.), crag = smoothstep(.12, .32, steep), other = smoothstep(.4, .62, gn(spot.xz / 21. + 7.));\n  vec3 c = mix(dressed(own, two(s1, spot.xz), m1, .3), dressed(own, two(s2, spot.xz), m2, .3), other);\n  c = mix(c, dressed(own, two(s0, spot.xz), m0, .55), bare);\n  diffuseColor.rgb = mix(c, dressed(own, wall(s3), m3, realRock), crag);\n}\nfloat layer = sin(spot.y * 2.3 + gn(spot.xz * .12) * 6.) * .5 + gn(vec2(spot.y * 4., (spot.x + spot.z) * .06)) * .9;\ndiffuseColor.rgb *= mix(1., .62 + layer * .55, smoothstep(.12, .4, steep) * ' + (k.strata ?? 1).toFixed(2) + ');')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nfloat e = .12; vec2 q = spot.xz * 2.2; float g0 = grain(q);\nvec3 bump = vec3(g0 - grain(q + vec2(e, 0.)), 0., g0 - grain(q + vec2(0., e))) * 1.6;\nif (scanned > .5) { float crag = smoothstep(.12, .32, steep); vec3 t = mix(texture2D(n1, spot.xz / 3.5).xyz, texture2D(n3, spot.xz / 3.5).xyz, crag) * 2. - 1.; bump = vec3(t.x, 0., -t.y) * .9; }\nnormal = normalize(normal + (viewMatrix * vec4(bump, 0.)).xyz);');
  };
  const mesh = new THREE.Mesh(geometry, material); mesh.receiveShadow = true;
  mesh.userData.scan = scan;
  return mesh;
}

/* A sea that knows how deep it is at every point, from a picture of the ground. */
function sea(THREE, kind, height, size, sunAt) {
  const k = WORLDS[kind], side = 256, data = new Float32Array(side * side);
  for (let j = 0; j < side; j += 1) for (let i = 0; i < side; i += 1) data[j * side + i] = height((i / (side - 1) - 0.5) * size, (j / (side - 1) - 0.5) * size);
  const depth = new THREE.DataTexture(data, side, side, THREE.RedFormat, THREE.FloatType);
  depth.magFilter = depth.minFilter = THREE.LinearFilter; depth.needsUpdate = true;
  const uniforms = { depth: { value: depth }, time: { value: 0 }, span: { value: size }, shallow: { value: new THREE.Color(k.shallow) }, deep: { value: new THREE.Color(k.deep) }, sunDir: { value: sunAt }, air: { value: new THREE.Color() }, haze: { value: 0 } };
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `uniform float time; varying vec3 spot;
void main(){ vec3 p=(modelMatrix*vec4(position,1.)).xyz; p.y+=sin(p.x*.18+time*1.1)*.09+sin(p.z*.27-time*1.4)*.06; spot=p; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader: `uniform sampler2D depth; uniform float time, span, haze; uniform vec3 shallow, deep, sunDir, air; varying vec3 spot;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float waves(vec2 p){return n(p*.35+time*vec2(.21,.13))*.6+n(p*.9-time*vec2(.17,.29))*.3+n(p*2.4+time*vec2(.4,-.2))*.1;}
void main(){
  vec2 p=spot.xz; float inside=step(abs(p.x),span*.5)*step(abs(p.y),span*.5);
  float under=max(0.,-mix(-9.,texture2D(depth,p/span+.5).r,inside));
  float e=.3, w=waves(p); vec3 up=normalize(vec3((w-waves(p+vec2(e,0.)))*1.5,1.,(w-waves(p+vec2(0.,e)))*1.5));
  vec3 eye=normalize(cameraPosition-spot); float fres=pow(1.-max(dot(up,eye),0.),4.);
  vec3 c=mix(shallow,deep,1.-exp(-under*.42));
  vec3 skyc=mix(air,air*vec3(.45,.65,1.05),clamp(reflect(-eye,up).y,0.,1.));
  c=mix(c,skyc,clamp(.04+fres*.9,0.,1.));
  c+=vec3(1.,.86,.62)*pow(max(dot(reflect(-sunDir,up),eye),0.),220.)*5.;
  float shore=1.-smoothstep(0.,1.5,under+n(p*1.7+time*.5)*.7-.35);
  float lines=smoothstep(.55,1.,sin(under*5.-time*2.2+n(p*.6)*5.))*(1.-smoothstep(.3,2.2,under));
  float foam=clamp(shore*.85+lines*.6,0.,1.)*(.55+.45*n(p*6.+time));
  c=mix(c,vec3(.95,.97,.98),foam);
  float far=length(cameraPosition-spot); c=mix(c,air,1.-exp(-far*haze));
  gl_FragColor=vec4(c,mix(.62,.97,smoothstep(0.,3.,under))+foam);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size * 6, size * 6, 200, 200).rotateX(-Math.PI / 2), material);
  return { mesh, uniforms, dispose() { depth.dispose(); material.dispose(); mesh.geometry.dispose(); } };
}

/* Blades of grass round a point, bending in the wind; moved along as the player walks. */
function meadow(THREE, height, { colour, many, reach = 34, seed = 5 }) {
  const blade = new THREE.PlaneGeometry(0.065, 0.6, 1, 3).translate(0, 0.3, 0), pos = blade.attributes.position;
  for (let i = 0; i < pos.count; i += 1) pos.setX(i, pos.getX(i) * (1 - (pos.getY(i) / 0.6) * 0.85));
  blade.computeVertexNormals();
  // Blades take their light as the ground does, so a meadow is not dark on one side.
  const normals = blade.attributes.normal; for (let i = 0; i < normals.count; i += 1) normals.setXYZ(i, 0, 1, 0);
  const time = { value: 0 }, material = new THREE.MeshStandardMaterial({ color: colour, emissive: colour, emissiveIntensity: 0.14, roughness: 0.85, side: THREE.DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.wind = time;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float wind;\nvarying float tall;').replace('#include <begin_vertex>', `#include <begin_vertex>
tall = position.y / .6; vec3 base = instanceMatrix[3].xyz; float bend = tall * tall;
transformed.x += (sin(wind * 1.7 + base.x * .35 + base.z * .21) * .16 + sin(wind * 4.1 + base.x * 2.3) * .03) * bend;
transformed.z += cos(wind * 1.3 + base.z * .31) * .11 * bend;`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float tall;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(vec3(.82, .86, .6), vec3(1.45, 1.34, .82), tall);');
  };
  const mesh = new THREE.InstancedMesh(blade, material, many), r = dice(seed), m = new THREE.Matrix4(), q = new THREE.Quaternion(), turn = new THREE.Euler(), places = [];
  for (let i = 0; i < many; i += 1) places.push([r.between(-reach, reach), r.between(-reach, reach), r.between(0, Math.PI), r.between(-0.25, 0.25), r.between(0.6, 1.35)]);
  mesh.frustumCulled = false; mesh.receiveShadow = true;
  let middle = null;
  const settle = (cx, cz) => {
    if (middle && Math.hypot(cx - middle[0], cz - middle[1]) < reach * 0.3) return;
    middle = [cx, cz];
    places.forEach(([px, pz, a, lean, grow], i) => {
      // A blade keeps its own place in the world; only those left behind are carried to the front.
      const x = px + Math.round((cx - px) / (reach * 2)) * reach * 2, z = pz + Math.round((cz - pz) / (reach * 2)) * reach * 2, y = height(x, z);
      const fits = y > 1.7 && Math.abs(height(x + 1, z) - y) < 0.7 ? grow : 0;
      m.compose(new THREE.Vector3(x, y - 0.03, z), q.setFromEuler(turn.set(lean, a, 0)), new THREE.Vector3(fits, fits, fits));
      mesh.setMatrixAt(i, m);
    });
    mesh.instanceMatrix.needsUpdate = true;
  };
  return { mesh, settle, time, dispose() { blade.dispose(); material.dispose(); mesh.dispose(); } };
}

/* Ranges of mountains standing in the air beyond the land, each paler than the one before. */
function ranges(THREE, size, colour, seed) {
  const n = noise(seed + 21), group = new THREE.Group(), tint = new THREE.Color(colour), owned = [], layers = [];
  [[1.05, 46, 0.42], [1.35, 78, 0.64], [1.75, 118, 0.82]].forEach(([out, high, air], i) => {
    const around = 220, radius = size * out, positions = [], index = [];
    for (let k = 0; k <= around; k += 1) {
      const a = (k / around) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a), top = 6 + high * (n.ridges(x * 2.6 + i * 5, z * 2.6 - i * 3) * 1.5 + n.one(x * 14 + i, z * 14) * 0.12);
      positions.push(x * radius, -14, z * radius, x * radius, top, z * radius);
      if (k < around) { const at = k * 2; index.push(at, at + 2, at + 1, at + 1, at + 2, at + 3); }
    }
    const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3)); geometry.setIndex(index);
    const material = new THREE.MeshBasicMaterial({ color: tint, side: THREE.DoubleSide, fog: false });
    const mesh = new THREE.Mesh(geometry, material); mesh.renderOrder = -5 - i; mesh.frustumCulled = false; group.add(mesh); owned.push(geometry, material); layers.push([material, air]);
  });
  return { group, breathe(air) { for (const [material, share] of layers) material.color.copy(tint).lerp(air, share); }, dispose() { owned.forEach((o) => o.dispose()); } };
}

/* Small things that lie on real ground: stones, tufts of dry growth, flowers and fallen leaves. */
function litter(THREE, height, { colours, stones = '#8b8478', many, reach, sea, scanned = false, seed = 8 }) {
  const r = dice(seed), group = new THREE.Group(), owned = [], m = new THREE.Matrix4(), q = new THREE.Quaternion(), turn = new THREE.Euler(), tint = new THREE.Color();
  const scatter = (geometry, material, count, sizes, flat, lift, colour, apart = false) => {
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    let made = 0;
    for (let tries = 0; tries < count * 4 && made < count; tries += 1) {
      // Thick where the player looks first, thinner far out.
      const far = apart ? 14 + r.next() * reach * 1.6 : r.next() ** 1.6 * reach, way = r.between(0, Math.PI * 2), x = Math.cos(way) * far, z = 26 + Math.sin(way) * far, y = height(x, z);
      if (sea && y < 1.2) continue;
      const k = r.between(sizes[0], sizes[1]);
      m.compose(new THREE.Vector3(x, y + lift * k, z), q.setFromEuler(turn.set(r.between(-0.4, 0.4), r.between(0, 6.28), r.between(-0.4, 0.4))), new THREE.Vector3(k, k * flat, k * r.between(0.7, 1.3)));
      mesh.setMatrixAt(made, m); mesh.setColorAt(made, tint.set(colour()).offsetHSL(0, 0, r.between(-0.08, 0.08))); made += 1;
    }
    mesh.count = made; mesh.receiveShadow = true; mesh.castShadow = sizes[1] > 0.3; group.add(mesh); owned.push(geometry, material, mesh);
  };
  const stone = new THREE.IcosahedronGeometry(1, 3), at = stone.attributes.position;
  for (let i = 0; i < at.count; i += 1) { const x = at.getX(i), y = at.getY(i), z = at.getZ(i), k = 0.86 + Math.sin(x * 3.1 + y * 1.7) * 0.12 + Math.sin(y * 4.3 + z * 2.9) * 0.1 + Math.sin(z * 9.7 + x * 7.3) * 0.045; at.setXYZ(i, at.getX(i) * k, at.getY(i) * k, at.getZ(i) * k); }
  stone.computeVertexNormals(); { const flat = stone.attributes.normal, v = new THREE.Vector3(), w = new THREE.Vector3(); for (let i = 0; i < at.count; i += 1) { v.fromBufferAttribute(at, i).normalize(); w.fromBufferAttribute(flat, i).lerp(v, 0.7).normalize(); flat.setXYZ(i, w.x, w.y, w.z); } }
  scatter(stone, new THREE.MeshStandardMaterial({ roughness: 0.96, flatShading: scanned }), Math.round(many * 0.07), scanned ? [0.025, 0.13] : [0.05, 0.34], 0.55, 0.1, () => stones);
  const bit = new THREE.CircleGeometry(1, 5).rotateX(-Math.PI / 2);
  scatter(bit, new THREE.MeshStandardMaterial({ roughness: 0.85, side: THREE.DoubleSide }), many, [0.04, 0.11], 1, 0.4, () => colours[Math.floor(r.next() * colours.length)]);
  // Big rocks are scanned ones where those are on.
  if (!scanned) scatter(stone.clone(), new THREE.MeshStandardMaterial({ roughness: 0.9 }), Math.round(many * 0.004), [0.5, 1.7], 0.62, 0.15, () => stones, true);
  return { group, dispose() { owned.forEach((o) => o.dispose()); } };
}

/**
 * The film picture: what is bright glows softly over several sizes, colours are mapped as a film camera would, then
 * warmed in the lights and cooled in the shadows, with a little vignette and grain.
 * const picture = lens(THREE, renderer, { glow: 0.55 }); picture.render(scene, camera, seconds) instead of renderer.render.
 */
function lens(THREE, renderer, { glow = 0.55, over = 0.92, exposure = 1.05, colour = 1.12, contrast = 1.06, warm = 0.05, edge = 0.28, grain = 0.02, rush = 0, samples = 4 } = {}) {
  const make = (samples = 0) => new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, samples });
  const full = make(samples), steps = [0, 1, 2, 3, 4].map(() => [make(), make()]), size = new THREE.Vector2();
  const vertexShader = 'varying vec2 at; void main(){ at = uv; gl_Position = vec4(position.xy, 0., 1.); }';
  const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false });
  const bright = pass('uniform sampler2D map; uniform float over; varying vec2 at; void main(){ vec3 c = texture2D(map, at).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(over, over + .6, l), 1.); }', { map: { value: null }, over: { value: over } });
  const blur = pass('uniform sampler2D map; uniform vec2 by; varying vec2 at; void main(){ vec3 s = texture2D(map, at).rgb * .227; for (int i = 1; i < 5; i++) { float w = i == 1 ? .194 : i == 2 ? .122 : i == 3 ? .054 : .016; vec2 o = by * float(i); s += (texture2D(map, at + o).rgb + texture2D(map, at - o).rgb) * w; } gl_FragColor = vec4(s, 1.); }', { map: { value: null }, by: { value: new THREE.Vector2() } });
  const last = pass(`uniform sampler2D map, g0, g1, g2, g3, g4; uniform float glow, exposure, colour, contrast, warm, edge, grain, time, rush; varying vec2 at;
vec3 film(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
void main(){
  vec3 c = texture2D(map, at).rgb;
  if (rush > 0.) {
    vec2 away = at - vec2(.5, .48);
    vec2 step = away * rush * .035 * smoothstep(.16, .62, length(away));
    for (int i = 1; i < 6; i++) c += texture2D(map, at - step * float(i) / 5.).rgb;
    c /= 6.;
  }
  c += (texture2D(g0, at).rgb * .5 + texture2D(g1, at).rgb * .6 + texture2D(g2, at).rgb * .7 + texture2D(g3, at).rgb * .8 + texture2D(g4, at).rgb) * glow * .35;
  c = film(c * exposure * .9);
  float l = dot(c, vec3(.2126, .7152, .0722)); c = mix(vec3(l), c, colour); c = clamp((c - .5) * contrast + .5, 0., 1.);
  c *= mix(vec3(1. - warm, 1., 1. + warm * 1.4), vec3(1. + warm, 1., 1. - warm), smoothstep(.1, .8, l));
  c *= 1. - edge * smoothstep(.35, .9, distance(at, vec2(.5)));
  gl_FragColor = vec4(c, 1.);
  #include <colorspace_fragment>
  // Grain goes on after the screen's colour curve: added before it, it turns dark areas into snow.
  gl_FragColor.rgb += (fract(sin(dot(at + fract(time), vec2(12.9898, 78.233))) * 43758.5453) - .5) * grain;
}`, { map: { value: null }, g0: { value: null }, g1: { value: null }, g2: { value: null }, g3: { value: null }, g4: { value: null }, rush: { value: rush }, glow: { value: glow }, exposure: { value: exposure }, colour: { value: colour }, contrast: { value: contrast }, warm: { value: warm }, edge: { value: edge }, grain: { value: grain }, time: { value: 0 } });
  const stage = new THREE.Scene(), eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bright);
  stage.add(sheet);
  const draw = (material, to) => { sheet.material = material; renderer.setRenderTarget(to); renderer.render(stage, eye); };
  return {
    set(more) { for (const [k, v] of Object.entries(more)) { if (k === 'samples') { full.samples = v; full.dispose(); } else if (k === 'over') bright.uniforms.over.value = v; else if (last.uniforms[k]) last.uniforms[k].value = v; } },
    render(scene, camera, seconds = 0) {
      renderer.getDrawingBufferSize(size);
      if (full.width !== size.x || full.height !== size.y) { full.setSize(size.x, size.y); steps.forEach(([a, b], i) => { const w = Math.max(1, size.x >> (i + 1)), h = Math.max(1, size.y >> (i + 1)); a.setSize(w, h); b.setSize(w, h); }); }
      renderer.setRenderTarget(full); renderer.render(scene, camera);
      bright.uniforms.map.value = full.texture; draw(bright, steps[0][0]);
      let from = steps[0][0];
      steps.forEach(([a, b], i) => {
        blur.uniforms.map.value = from.texture; blur.uniforms.by.value.set(1.4 / b.width, 0); draw(blur, b);
        blur.uniforms.map.value = b.texture; blur.uniforms.by.value.set(0, 1.4 / a.height); draw(blur, a);
        from = a; last.uniforms[`g${i}`].value = a.texture;
      });
      last.uniforms.map.value = full.texture; last.uniforms.time.value = seconds; draw(last, null);
    },
    dispose() { full.dispose(); steps.flat().forEach((t) => t.dispose()); [bright, blur, last].forEach((m) => m.dispose()); sheet.geometry.dispose(); },
  };
}

/* The middle colour of a picture, in the light's own measure. */
function middle(THREE, image) {
  const canvas = Object.assign(globalThis.document.createElement('canvas'), { width: 16, height: 16 }), g = canvas.getContext('2d', { willReadFrequently: true }), c = new THREE.Color(), sum = [0, 0, 0];
  g.drawImage(image, 0, 0, 16, 16);
  const data = g.getImageData(0, 0, 16, 16).data;
  for (let i = 0; i < data.length; i += 4) { c.setRGB(data[i] / 255, data[i + 1] / 255, data[i + 2] / 255, THREE.SRGBColorSpace); sum[0] += c.r / 256; sum[1] += c.g / 256; sum[2] += c.b / 256; }
  return new THREE.Vector3(...sum.map((v) => Math.max(0.02, v)));
}

/** Where the sun stands in a sky picture (rows from the top), and the colour of its horizon. */
function readSky(data, wide, high) {
  let best = -1, at = 0;
  const step = data.length / (wide * high);
  for (let i = 0; i < wide * high; i += 1) { const v = data[i * step] + data[i * step + 1] + data[i * step + 2]; if (v > best) { best = v; at = i; } }
  const u = ((at % wide) + 0.5) / wide, v = 1 - (Math.floor(at / wide) + 0.5) / high, turn = (u - 0.5) * Math.PI * 2, lift = (v - 0.5) * Math.PI;
  const horizon = [0, 0, 0], row = Math.floor(high * 0.48) * wide;
  for (let x = 0; x < wide; x += 1) for (let k = 0; k < 3; k += 1) horizon[k] += Math.min(1.2, data[(row + x) * step + k]) / wide;
  return { sun: [Math.cos(lift) * Math.cos(turn), Math.sin(lift), Math.cos(lift) * Math.sin(turn)], horizon };
}

const SCANS = 'https://dl.polyhaven.org/file/ph-assets';

/* Scanned ground, rock and bark, and a photographed sky (Poly Haven, public domain), put on as they arrive. */
function photographed(THREE, { k, scene, renderer, land, woods, heaven, RGBELoader, gone }) {
  const loader = new THREE.TextureLoader(), kept = [], missing = [];
  const picture = async (slug, map) => {
    const t = await loader.loadAsync(`${SCANS}/Textures/jpg/1k/${slug}/${slug}_${map}_1k.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); if (map === 'diff') t.colorSpace = THREE.SRGBColorSpace;
    if (gone()) t.dispose(); else kept.push(t);
    return t;
  };
  const ground = async () => {
    const [s0, s1, s2, s3, n1, n3] = await Promise.all([...k.scans.map((slug) => picture(slug, 'diff')), picture(k.scans[1], 'nor_gl'), picture(k.scans[3], 'nor_gl')]);
    const scan = land.userData.scan;
    [s0, s1, s2, s3].forEach((t, i) => { scan[`s${i}`].value = t; scan[`m${i}`].value = middle(THREE, t.image); });
    scan.n1.value = n1; scan.n3.value = n3; scan.scanned.value = 1;
  };
  const trunks = async () => {
    if (!woods) return;
    const map = await picture('bark_brown_02', 'diff'); map.repeat.set(2, 3);
    woods.bark.map = map; woods.bark.color.set('#a89682'); woods.bark.emissive.set('#140e0a'); woods.bark.needsUpdate = true;
  };
  const above = async () => {
    if (!RGBELoader) return;
    const t = await new RGBELoader().setDataType(THREE.FloatType).loadAsync(`${SCANS}/HDRIs/hdr/1k/${k.heaven}_1k.hdr`);
    if (gone()) { t.dispose(); return; }
    t.mapping = THREE.EquirectangularReflectionMapping; kept.push(t);
    const found = readSky(t.image.data, t.image.width, t.image.height);
    const fill = heaven.fill.intensity, set = heaven.set;
    scene.background = t; scene.backgroundIntensity = 0.72; scene.environment = t; scene.environmentIntensity = 0.45; heaven.dome.visible = false; heaven.fill.intensity = fill * 0.35;
    heaven.way.set(...found.sun); heaven.way.y = Math.max(0.2, heaven.way.y); heaven.way.normalize(); heaven.sun.color.set('#fff2df').lerp(new THREE.Color('#ffb06a'), Math.max(0, 1 - heaven.way.y / 0.6)); heaven.sun.intensity = 3.1;
    scene.fog.color.setRGB(...found.horizon);
    // Asking for another hour brings the drawn sky back, which can show any time of day.
    heaven.set = (hour) => { scene.background = null; scene.environment = null; scene.backgroundIntensity = 1; heaven.dome.visible = true; heaven.fill.intensity = fill; heaven.set = set; set(hour); };
  };
  const ready = Promise.all([ground(), trunks(), above()].map((job) => job.catch((error) => { missing.push(String(error?.message || error)); }))).then(() => missing);
  return { ready, dispose() { kept.forEach((t) => t.dispose()); scene.background = null; scene.environment = null; } };
}

/**
 * const world = richWorld(THREE, { renderer, scene, camera, kind: 'island', seed: 3 }); kind: 'island', 'forest',
 * 'desert' or 'snow'. Each picture: world.move(dt); world.render(). world.height(x, z) is the ground (sea at 0) for
 * walking, driving and placing things; world.sky.set(hour) changes the time of day; world.lens.set({...}) the look.
 * detail 0.5 halves the work for weak machines. Photographed ground, rock and bark arrive from Poly Haven while the
 * world already runs (scans: false for none); pass RGBELoader from three/addons/loaders/RGBELoader.js for a real sky
 * lighting everything. await world.ready gives the list of files that did not arrive. Show world.credits somewhere small.
 */
function richWorld(THREE, { renderer, scene, camera, kind = 'island', seed = 1, size = 420, hour, detail = 1, film = {}, scans = true, RGBELoader } = {}) {
  const k = WORLDS[kind] || WORLDS.island, name = WORLDS[kind] ? kind : 'island', height = heightOf(name, seed, size), owned = [];
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  if (camera.far < size * 3) { camera.far = size * 3; camera.updateProjectionMatrix(); }
  const heaven = sky(THREE, scene, { hour: hour ?? k.hour, far: size * 1.4, clouds: name === 'desert' ? 0.15 : 0.5, mist: k.mist, shadow: 90 });
  const land = ground(THREE, name, height, size, seed, detail); scene.add(land); owned.push(() => { land.geometry.dispose(); land.material.dispose(); });
  if (!k.sea) {
    // Flat sand runs on past the dunes, in the same surface, so the land has no edge to see.
    const flat = new THREE.PlaneGeometry(size * 8, size * 8).rotateX(-Math.PI / 2).translate(0, -1.02, 0), tone = new THREE.Color(k.colours[0]).lerp(new THREE.Color(k.colours[1]), 0.5);
    flat.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: flat.attributes.position.count }, () => tone.toArray()).flat(), 3));
    const apron = new THREE.Mesh(flat, land.material); apron.receiveShadow = true; scene.add(apron); owned.push(() => { scene.remove(apron); flat.dispose(); });
  }
  const toSun = new THREE.Vector3(0, 1, 0);
  const water = k.sea ? sea(THREE, name, height, size, toSun) : null;
  if (water) { scene.add(water.mesh); owned.push(() => water.dispose()); }
  const grass = k.grass ? meadow(THREE, height, { colour: k.grass, many: Math.round(45000 * detail), seed: seed + 2 }) : null;
  if (grass) { scene.add(grass.mesh); owned.push(() => grass.dispose()); }
  k.trees.forEach((tree, i) => {
    for (let form = 0; form < 2; form += 1) {
      const rock = tree === 'rock' || tree === 'cactus';
      const set = spread(THREE, plant(tree, { seed: seed + i * 7 + form, leaf: tree === 'rock' ? '#' + new THREE.Color(k.colours[3]).offsetHSL(0, 0, 0.14).getHexString() : undefined }), { many: Math.round((k.many * detail) / k.trees.length / 2), area: size * 0.82, apart: tree === 'bush' ? 2 : 3.5, seed: seed + i * 13 + form * 3, size: rock ? [0.6, 2.2] : [0.75, 1.4],
        ground: (x, z) => { const y = height(x, z); return y > (tree === 'palm' ? 1.1 : 2) && y < 34 && Math.abs(height(x + 2, z) - y) < 1.8 ? y : undefined; } });
      scene.add(set.group); owned.push(() => set.dispose());
    }
  });
  const woods = k.woods ? jungle(THREE, height, { size, many: Math.round(k.woods.many * detail), colour: k.woods.colour, pine: k.woods.pine, seed: seed + 4 }) : null;
  if (woods) { scene.add(woods.group); owned.push(() => { woods.dispose(); scene.remove(woods.group); }); }
  // Grown trees join the woods when their library arrives; without it the leafy ones stand alone.
  let real = null, stopped = false;
  owned.push(() => { stopped = true; if (real) { scene.remove(real.group); real.dispose(); real = null; } });
  const growing = woods ? grown(THREE, height, { size, pine: k.woods.pine, many: Math.round((k.palms ? 40 : 150) * detail), seed: seed + 4, clear: 24, snow: k.motes === 'snow', gone: () => stopped })
    .then((set) => { if (set) { real = set; scene.add(set.group); if (set.sprig) woods.photograph(set.sprig, k.motes === 'snow'); } }).catch(() => {}) : Promise.resolve();
  // Scanned rocks, ferns, stumps and fallen trunks, for the near ground.
  let dressing = null;
  owned.push(() => { if (dressing) { scene.remove(dressing.group); dressing.dispose(); dressing = null; } });
  const few = (globalThis.navigator?.hardwareConcurrency ?? 8) <= 4 ? 0.5 : 1;
  const dressed = scans ? scannedDressing(THREE, height, { kind: name, size, detail: detail * few, seed: seed + 6, sea: k.sea, gone: () => stopped })
    .then((set) => { if (stopped) set.dispose(); else { dressing = set; scene.add(set.group); } }).catch(() => {}) : Promise.resolve();
  const beach = k.palms ? palms(THREE, height, { size, many: Math.round(k.palms * detail), seed: seed + 9 }) : null;
  if (beach) { scene.add(beach.group); owned.push(() => { scene.remove(beach.group); beach.dispose(); }); }
  const beyond = ranges(THREE, size, k.colours[3], seed); scene.add(beyond.group); owned.push(() => { scene.remove(beyond.group); beyond.dispose(); });
  const small = litter(THREE, height, { colours: k.litter, stones: '#' + new THREE.Color(k.colours[3]).lerp(new THREE.Color('#8a8580'), 0.5).getHexString(), many: Math.round(7000 * detail), reach: size * 0.3, sea: k.sea, scanned: scans, seed: seed + 8 }); scene.add(small.group); owned.push(() => { scene.remove(small.group); small.dispose(); });
  const drift = weather(THREE, scene, { kind: k.motes, many: Math.round((k.motes === 'leaves' ? 260 : 900) * detail), area: 44, wind: [0.5, 0.2] });
  // A drifting thing is round, or pointed like a leaf, never a square dot.
  const speck = Object.assign(globalThis.document.createElement('canvas'), { width: 32, height: 32 }), brush = speck.getContext('2d');
  brush.fillStyle = '#ffffff'; brush.beginPath(); brush.ellipse(16, 16, 15, k.motes === 'leaves' ? 7 : 15, 0.7, 0, Math.PI * 2); brush.fill();
  const shape = new THREE.CanvasTexture(speck); Object.assign(drift.points.material, { map: shape, alphaTest: 0.3 }); owned.push(() => shape.dispose());
  owned.push(() => drift.dispose());
  const picture = lens(THREE, renderer, { exposure: k.exposure ?? 1.05, glow: k.glow ?? 0.6, warm: 0.085, colour: 1.04, contrast: 1.09, ...film }); owned.push(() => picture.dispose());
  let gone = false;
  const photos = scans ? photographed(THREE, { k, scene, renderer, land, woods, heaven, RGBELoader: hour === undefined ? RGBELoader : null, gone: () => gone }) : null;
  if (photos) owned.push(() => photos.dispose());
  let seconds = 0;
  const air = () => {
    toSun.copy(heaven.sun.position).sub(heaven.sun.target.position).normalize();
    if (scene.fog) beyond.breathe(scene.fog.color);
    if (!water) return;
    if (scene.fog) { water.uniforms.air.value.copy(scene.fog.color); water.uniforms.haze.value = 0.9 / (scene.fog.far || size * 4); }
    else { water.uniforms.air.value.set('#a9c8e6'); }
  };
  return {
    height, sky: heaven, lens: picture, size, kind: name, ready: Promise.all([photos ? photos.ready : [], growing, dressed]).then(([missing]) => [...missing, ...(dressing?.missing ?? [])]), credits: scans ? 'Scanned rocks and plants, textures and sky: Poly Haven (CC0)' : '',
    move(dt = 0.016) {
      // A first frame can report a time before the clock was read; time never runs backwards here.
      dt = Math.max(0, Math.min(0.1, dt));
      seconds += dt; heaven.move(seconds, camera);
      if (water) water.uniforms.time.value = seconds;
      drift.move(dt * (k.motes === 'snow' ? 1 : 0.35), camera);
      if (woods) woods.time.value = seconds;
      if (beach) beach.time.value = seconds;
      if (real) real.time.value = seconds;
      if (dressing) dressing.time.value = seconds;
      if (grass) { grass.time.value = seconds; grass.settle(camera.position.x, camera.position.z); }
      air();
    },
    render() { picture.render(scene, camera, seconds); },
    dispose() { gone = true; owned.forEach((end) => end()); scene.remove(land); if (water) scene.remove(water.mesh); if (grass) scene.remove(grass.mesh); },
  };
}

export { heightOf, lens, readSky, richWorld };
