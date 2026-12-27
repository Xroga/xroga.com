/**
 * What makes a 3D game look less like blocks: Xroga's own code, no download. Surfaces with grain and relief made from
 * numbers, objects a place is filled with, equipment on people, and light. three.js is handed in.
 */

const SURFACES = {
  concrete: { a: [132, 130, 126], b: [96, 94, 92], rough: 0.92, relief: 1.4, speck: 0.35 },
  asphalt: { a: [62, 63, 66], b: [38, 39, 42], rough: 0.88, relief: 1.8, speck: 0.6 },
  ground: { a: [128, 106, 78], b: [82, 68, 50], rough: 1, relief: 2.6, speck: 0.45 },
  sand: { a: [196, 168, 120], b: [164, 136, 94], rough: 1, relief: 1.6, speck: 0.3 },
  grass: { a: [92, 116, 52], b: [50, 72, 32], rough: 1, relief: 2.4, speck: 0.55 },
  brick: { a: [152, 74, 52], b: [112, 52, 40], rough: 0.9, relief: 2.2, speck: 0.25, bricks: [4, 8] },
  wood: { a: [142, 102, 62], b: [96, 66, 40], rough: 0.75, relief: 1.2, speck: 0.15, grain: true, planks: 5 },
  metal: { a: [116, 122, 128], b: [86, 90, 96], rough: 0.42, metal: 0.85, relief: 0.6, speck: 0.2 },
  rust: { a: [138, 82, 48], b: [84, 60, 50], rough: 0.72, metal: 0.55, relief: 1.3, speck: 0.4 },
  fabric: { a: [104, 112, 84], b: [80, 88, 66], rough: 1, relief: 0.9, speck: 0.5 },
};

/** The same tileable picture every time: height (0 to 1) and colour of a surface, as pixel arrays. */
function surfacePixels(kind = 'concrete', size = 256, seed = 1) {
  const s = SURFACES[kind] || SURFACES.concrete, height = new Float32Array(size * size), colour = new Uint8ClampedArray(size * size * 4);
  const hash = (x, y) => { let h = Math.imul(x ^ (seed * 374761393), 668265263) ^ Math.imul(y, 2246822519); h = Math.imul(h ^ (h >>> 13), 3266489917); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const value = (x, y, cells) => { const fx = (x / size) * cells, fy = (y / size) * cells, ix = Math.floor(fx), iy = Math.floor(fy), u = fx - ix, v = fy - iy, at = (i, j) => hash((i + cells) % cells, (j + cells) % cells), soft = (t) => t * t * (3 - 2 * t); const top = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * soft(u), low = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * soft(u); return top + (low - top) * soft(v); };
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    let n = value(x, y, 6) * 0.5 + value(x, y, 17) * 0.3 + value(x, y, 53) * 0.2, mortar = 0;
    if (s.grain) n = value(x, y, 5) * 0.25 + value((x * 9) % size, y, 9) * 0.35 + value((x * 31) % size, y, 7) * 0.4;
    if (s.bricks) { const [across, down] = s.bricks, row = Math.floor((y / size) * down), bx = ((x / size) * across + (row % 2) * 0.5) % 1, by = ((y / size) * down) % 1; if (bx < 0.035 || by < 0.09) mortar = 1; else n = n * 0.6 + hash(Math.floor((x / size) * across + (row % 2) * 0.5) % across, row) * 0.4; }
    if (s.planks && ((x / size) * s.planks) % 1 < 0.025) mortar = 1;
    const grit = (hash(x, y) - 0.5) * s.speck, i = y * size + x, t = Math.min(1, Math.max(0, n * 1.6 - 0.3 + grit * 0.6));
    height[i] = mortar ? 0.1 : 0.45 + n * 0.5 + grit * 0.25;
    for (let k = 0; k < 3; k += 1) colour[i * 4 + k] = mortar ? (s.planks ? s.b[k] * 0.45 : 168 - k * 6 + grit * 60) : s.b[k] + (s.a[k] - s.b[k]) * t + grit * 26;
    colour[i * 4 + 3] = 255;
  }
  const normal = new Uint8ClampedArray(size * size * 4), at = (x, y) => height[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
    const dx = (at(x - 1, y) - at(x + 1, y)) * s.relief * 2, dy = (at(x, y + 1) - at(x, y - 1)) * s.relief * 2, l = Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
    normal[i] = (dx / l) * 127 + 128; normal[i + 1] = (dy / l) * 127 + 128; normal[i + 2] = (1 / l) * 127 + 128; normal[i + 3] = 255;
  }
  return { size, colour, normal, rough: s.rough, metal: s.metal || 0 };
}

/**
 * A material with grain and relief: matter(THREE, 'concrete', 'asphalt', 'ground', 'sand', 'grass', 'brick', 'wood',
 * 'metal', 'rust' or 'fabric', { repeat: 4, tint: '#fff', seed }). repeat is how often it tiles across a face.
 */
function matter(THREE, kind = 'concrete', { repeat = 1, tint = '#ffffff', seed = 1, size = 256, make = (w) => Object.assign(globalThis.document.createElement('canvas'), { width: w, height: w }) } = {}) {
  const pixels = surfacePixels(kind, size, seed);
  const texture = (data, colour) => {
    const canvas = make(size), g = canvas.getContext('2d'), image = g.createImageData(size, size);
    image.data.set(data); g.putImageData(image, 0, 0);
    const t = new THREE.CanvasTexture(canvas); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...[].concat(repeat, repeat).slice(0, 2)); t.anisotropy = 8;
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return new THREE.MeshStandardMaterial({ color: tint, map: texture(pixels.colour, true), normalMap: texture(pixels.normal, false), roughness: pixels.rough, metalness: pixels.metal });
}

/**
 * A thing to fill a place with: prop(THREE, 'crate', 'barrel', 'sandbags', 'container', 'lamp', 'rock', 'house' or
 * 'fence', { seed }). Gives { group, size: [x, y, z] } with the foot at y 0; add a fixed body of that size at
 * [x, size[1] / 2, z] to make it solid. Materials are shared between calls with the same kit.
 */
function prop(THREE, kind = 'crate', { seed = 1, kit = {}, make } = {}) {
  const paint = (name, options) => (kit[`${name}${options?.tint || ''}`] ||= matter(THREE, name, { ...options, make }));
  const group = new THREE.Group();
  const add = (geometry, material, at = [0, 0, 0], turn = [0, 0, 0]) => { const m = new THREE.Mesh(geometry, material); m.position.set(...at); m.rotation.set(...turn); m.castShadow = m.receiveShadow = true; group.add(m); return m; };
  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), tube = (r, h, sides = 16) => new THREE.CylinderGeometry(r, r, h, sides);
  let n = seed * 7.13;
  const luck = () => { n = (n * 9301 + 49297) % 233280; return n / 233280; };
  let size;
  if (kind === 'barrel') {
    const metal = paint('rust'); add(tube(0.38, 1.05), metal, [0, 0.525, 0]);
    for (const y of [0.06, 0.36, 0.7, 0.99]) add(tube(0.4, 0.045), paint('metal'), [0, y, 0]);
    size = [0.8, 1.05, 0.8];
  } else if (kind === 'sandbags') {
    const cloth = paint('fabric', { tint: '#c9b48c' });
    for (let row = 0; row < 4; row += 1) for (let i = 0; i < 4 - (row % 2); i += 1) { const bag = add(new THREE.CapsuleGeometry(0.14, 0.3, 4, 10), cloth, [-0.9 + i * 0.6 + (row % 2) * 0.3 + (luck() - 0.5) * 0.04, 0.11 + row * 0.2, (luck() - 0.5) * 0.06], [0, (luck() - 0.5) * 0.12, Math.PI / 2]); bag.scale.set(0.8, 1, 1.25); }
    size = [2.4, 0.85, 0.45];
  } else if (kind === 'container') {
    const skin = paint('metal', { tint: ['#a8432f', '#2f5f8a', '#3f6b45', '#8a7a3a'][Math.floor(luck() * 4)] });
    add(box(5.8, 2.5, 2.3), skin, [0, 1.25, 0]);
    for (let x = -2.75; x <= 2.75; x += 0.34) for (const z of [-1.18, 1.18]) add(box(0.14, 2.3, 0.05), skin, [x, 1.25, z]);
    for (const x of [-2.92, 2.92]) for (const z of [-1.17, 1.17]) add(box(0.14, 2.56, 0.14), paint('rust'), [x, 1.28, z]);
    size = [5.95, 2.56, 2.45];
  } else if (kind === 'lamp') {
    add(tube(0.06, 3.4, 8), paint('metal'), [0, 1.7, 0]); add(box(0.5, 0.14, 0.24), paint('metal'), [0.2, 3.42, 0]);
    add(box(0.32, 0.05, 0.18), new THREE.MeshStandardMaterial({ color: '#fff2c8', emissive: '#ffd27a', emissiveIntensity: 2.5 }), [0.26, 3.33, 0]);
    size = [0.2, 3.5, 0.2];
  } else if (kind === 'rock') {
    const g = new THREE.IcosahedronGeometry(0.8, 2), p = g.attributes.position, moved = new Map();
    for (let i = 0; i < p.count; i += 1) { const key = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`; if (!moved.has(key)) moved.set(key, 0.75 + luck() * 0.5); const f = moved.get(key); p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * 0.7, p.getZ(i) * f); }
    g.computeVertexNormals(); add(g, paint('concrete', { tint: '#b7ab98' }), [0, 0.42, 0]);
    size = [1.5, 0.95, 1.5];
  } else if (kind === 'house') {
    const wide = 5 + Math.floor(luck() * 3), deep = 4.5, high = 3 * (1 + Math.floor(luck() * 2));
    add(box(wide, high, deep), paint('brick', { repeat: 2 }), [0, high / 2, 0]);
    add(box(wide + 0.3, 0.22, deep + 0.3), paint('concrete'), [0, high + 0.11, 0]); add(box(wide + 0.08, 0.35, deep + 0.08), paint('concrete'), [0, 0.17, 0]);
    const glass = new THREE.MeshStandardMaterial({ color: '#22303f', roughness: 0.08, metalness: 0.9 });
    for (let floor = 0; floor < high / 3; floor += 1) for (let x = -wide / 2 + 1.1; x < wide / 2 - 0.6; x += 1.6) for (const z of [-deep / 2, deep / 2]) {
      const door = floor === 0 && Math.abs(x) < 0.8 && z > 0, y = door ? 1.1 : floor * 3 + 1.7;
      add(box(1, door ? 2.2 : 1.2, 0.08), paint('wood', { tint: '#8a7a66' }), [x, y, z]); add(box(0.82, door ? 2 : 1.02, 0.12), door ? paint('wood') : glass, [x, y, z]);
      if (!door) add(box(1.15, 0.1, 0.24), paint('concrete'), [x, y - 0.66, z]);
    }
    size = [wide, high, deep];
  } else if (kind === 'fence') {
    const wood = paint('wood', { tint: '#b5a48c' });
    for (let x = -1.5; x <= 1.5; x += 0.25) add(box(0.17, 1.1 + luck() * 0.12, 0.04), wood, [x, 0.6, 0], [0, 0, (luck() - 0.5) * 0.05]);
    for (const y of [0.35, 0.9]) add(box(3.2, 0.1, 0.05), wood, [0, y, -0.045]);
    size = [3.2, 1.2, 0.12];
  } else {
    const wood = paint('wood');
    add(box(0.92, 0.92, 0.92), wood, [0, 0.46, 0]);
    for (const a of [-0.45, 0.45]) for (const b of [-0.45, 0.45]) { add(box(0.1, 0.96, 0.1), paint('wood', { tint: '#9a8468' }), [a, 0.48, b]); add(box(1, 0.1, 0.1), wood, [0, 0.48 + a, b]); add(box(0.1, 0.1, 1), wood, [a, 0.48 + b, 0]); }
    size = [1, 0.97, 1];
  }
  return { group, size, kit };
}

/** Equipment on a figure(): dress(THREE, person, 'soldier', 'worker' or 'armour', { colour }). */
function dress(THREE, person, what = 'soldier', { colour, make } = {}) {
  const tint = colour || { soldier: '#8d9268', worker: '#e59a2b', armour: '#c9ced6' }[what] || '#8d9268', k = 1;
  const cloth = matter(THREE, what === 'armour' ? 'metal' : 'fabric', { tint, size: 128, make }), dark = new THREE.MeshStandardMaterial({ color: '#23262b', roughness: 0.6 });
  const add = (part, geometry, material, at) => { const m = new THREE.Mesh(geometry, material); m.position.set(...at); m.castShadow = true; m.userData.gear = part; person.parts[part].add(m); return m; };
  const vest = add('chest', new THREE.CapsuleGeometry(0.2 * k, 0.18, 4, 12), cloth, [0, 0.27, 0]); vest.scale.z = 0.8; vest.userData.wear = tint;
  for (const x of [-0.09, 0, 0.09]) add('chest', new THREE.BoxGeometry(0.075, 0.11, 0.05), dark, [x, 0.17, -0.17]);
  add('chest', new THREE.BoxGeometry(0.24, 0.3, 0.12), cloth, [0, 0.28, 0.2]);
  add('head', new THREE.SphereGeometry(0.16, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), cloth, [0, 0.16, 0]);
  if (what !== 'worker') add('head', new THREE.BoxGeometry(0.19, 0.035, 0.04), dark, [0, 0.14, -0.128]);
  add('hips', new THREE.CylinderGeometry(0.175, 0.175, 0.07, 14), dark, [0, 0.03, 0]).scale.z = 0.75;
  for (const side of ['leftFoot', 'rightFoot']) add(side, new THREE.BoxGeometry(0.13, 0.17, 0.27), dark, [0, -0.39, -0.035]);
  return person;
}

/**
 * Light that makes surfaces read: daylight(THREE, renderer, scene, { sky: '#9db7d6', ground: '#6e6252' }). Filmic
 * tone, soft shadows, and reflections of the sky on metal. Call once, beside sky() or your own sun.
 */
function daylight(THREE, renderer, scene, { sky = '#a9c4e4', ground = '#6e6252', exposure = 1, strength = 0.75 } = {}) {
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = exposure;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const around = new THREE.Scene(), maker = new THREE.PMREMGenerator(renderer);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(10, 16, 12), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: { up: { value: new THREE.Color(sky) }, down: { value: new THREE.Color(ground) } }, vertexShader: 'varying float y; void main() { y = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform vec3 up, down; varying float y; void main() { gl_FragColor = vec4(mix(down, up, smoothstep(-0.25, 0.35, y)), 1.0); }' }));
  around.add(ball);
  const made = maker.fromScene(around); scene.environment = made.texture; if ('environmentIntensity' in scene) scene.environmentIntensity = strength;
  ball.geometry.dispose(); ball.material.dispose(); maker.dispose();
  return { dispose() { made.dispose(); scene.environment = null; } };
}

export { daylight, dress, matter, prop, surfacePixels };
