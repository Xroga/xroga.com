/*
 * Xroga game kit: what a modern 3D game needs before its own rules begin. Import it, change it, take it apart.
 * Light from the surroundings, sun with soft shadows, contact shadows, glow, colour grading, smooth edges, materials with depth,
 * particles, camera, sound, keyboard + mouse + touch + gamepad, a fixed step, and a resolution that holds the frame rate.
 * WebGPU where the browser has it, WebGL 2 otherwise. Uses three.js (MIT). Made by Xroga, free to use in anything you make.
 */
import * as THREE from 'three/webgpu';
import { pass, mrt, output, normalView, packNormalToRGB, unpackRGBToNormal, sample, uv, vec3, vec4, float, uniform, renderOutput, time, fract, sin, dot, vec2, mix, luminance, positionLocal, positionGeometry, instanceIndex } from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { smaa } from 'three/addons/tsl/display/SMAANode.js';
import { SkyMesh } from 'three/addons/objects/SkyMesh.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
export { THREE };

/* ---------- chance and noise that give the same world every time ---------- */
export function random(seed = 1) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const hash = (x, y, z, s) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(s, 1274126177); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const ease = t => t * t * t * (t * (t * 6 - 15) + 10);
/** Smooth noise 0..1. With `wrap` it repeats after that many cells, so a picture made of it has no seam. */
export function noise(x, y, z = 0, seed = 1, wrap = 0) {
  let xi = Math.floor(x), yi = Math.floor(y); const zi = Math.floor(z), u = ease(x - xi), v = ease(y - yi), w = ease(z - zi); let xj = xi + 1, yj = yi + 1;
  if (wrap) { xi = ((xi % wrap) + wrap) % wrap; yi = ((yi % wrap) + wrap) % wrap; xj = xi + 1 === wrap ? 0 : xi + 1; yj = yi + 1 === wrap ? 0 : yi + 1; }
  const flat = k => { const a = hash(xi, yi, k, seed), b = hash(xi, yj, k, seed), p = a + (hash(xj, yi, k, seed) - a) * u; return p + (b + (hash(xj, yj, k, seed) - b) * u - p) * v; }, low = flat(zi);
  return w ? low + (flat(zi + 1) - low) * w : low;
}
export function fbm(x, y, z = 0, { octaves = 5, seed = 1, wrap = 0, ridged = false } = {}) {
  let sum = 0, amp = 0.5, all = 0, f = 1;
  for (let o = 0; o < octaves; o++, f *= 2, amp *= 0.5) { const n = noise(x * f, y * f, z * f, seed + o, wrap * f); sum += amp * (ridged ? 1 - Math.abs(2 * n - 1) : n); all += amp; }
  return sum / all;
}

/* ---------- materials ---------- */
/**
 * A material with real depth from two functions over the unit square: height(u, v) -> 0..1 and look(height, u, v) -> { color: [r, g, b], rough, metal, glow }.
 * Gives colour, normal, roughness, metalness and glow pictures that repeat without a seam when height does.
 */
export function surface({ size = 512, height, look, depth = 4, repeat = 1, glow = 0, ...rest }) {
  const h = new Float32Array(size * size), color = new Uint8Array(size * size * 4), normal = new Uint8Array(size * size * 4), orm = new Uint8Array(size * size * 4), shine = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) h[y * size + x] = height(x / size, y / size);
  const at = (x, y) => h[((y + size) % size) * size + (x + size) % size];
  let lit = false;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = y * size + x, k = i * 4, v = look(h[i], x / size, y / size), c = v.color;
    const dx = (at(x - 1, y) - at(x + 1, y)) * depth * size / 128, dy = (at(x, y - 1) - at(x, y + 1)) * depth * size / 128, n = 1 / Math.hypot(dx, dy, 1);
    const hollow = Math.min(1, Math.max(0.25, 1 - (at(x - 3, y) + at(x + 3, y) + at(x, y - 3) + at(x, y + 3) - 4 * h[i]) * 1.5));
    color.set([c[0] * 255, c[1] * 255, c[2] * 255, 255], k);
    normal.set([(dx * n * 0.5 + 0.5) * 255, (dy * n * 0.5 + 0.5) * 255, (n * 0.5 + 0.5) * 255, 255], k);
    orm.set([hollow * 255, (v.rough ?? 0.8) * 255, (v.metal ?? 0) * 255, 255], k);
    if (v.glow) { lit = true; shine.set([c[0] * v.glow * 255, c[1] * v.glow * 255, c[2] * v.glow * 255, 255], k); }
  }
  const picture = (data, srgb) => { const t = new THREE.DataTexture(data, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  const ormMap = picture(orm);
  return new THREE.MeshPhysicalMaterial({ map: picture(color, true), normalMap: picture(normal), roughnessMap: ormMap, metalnessMap: ormMap, aoMap: ormMap, roughness: 1, metalness: 1,
    ...(lit ? { emissiveMap: picture(shine, true), emissive: 0xffffff, emissiveIntensity: glow || 3 } : {}), ...rest });
}
const tint = (hex, k) => { const c = new THREE.Color(hex).convertLinearToSRGB(); return [Math.min(1, c.r * k), Math.min(1, c.g * k), Math.min(1, c.b * k)]; };
export const materials = {
  rock: ({ color = 0x7d7268, seed = 1, ...o } = {}) => surface({ depth: 5, height: (u, v) => fbm(u * 6, v * 6, 0, { seed, wrap: 6, octaves: 6 }) * 0.6 + fbm(u * 4, v * 4, 3, { seed: seed + 9, wrap: 4, ridged: true }) * 0.4, look: h => ({ color: tint(color, 0.45 + h * 1.05), rough: 0.95 - h * 0.25 }), ...o }),
  ground: ({ color = 0x5d5a45, second = 0x3f4a2c, seed = 4, ...o } = {}) => surface({ depth: 3, height: (u, v) => fbm(u * 12, v * 12, 0, { seed, wrap: 12, octaves: 6 }), look: (h, u, v) => { const m = fbm(u * 3, v * 3, 7, { seed: seed + 3, wrap: 3 }) > 0.5 ? color : second; return { color: tint(m, 0.55 + h * 0.9), rough: 0.96 }; }, ...o }),
  /** Plates of metal with gaps, bolts and wear: ships, robots, doors, floors. `lights` makes some plates glow. */
  panels: ({ color = 0x8d99a8, cells = 6, wear = 0.5, lights = 0, light = 0x57c8ff, seed = 2, ...o } = {}) => {
    const where = (u, v) => { const row = Math.floor(v * cells), cut = 1 + Math.floor(hash(row, 1, 0, seed) * 3), x = u * cells / cut + (hash(row, 2, 0, seed) > 0.5 ? 0.5 : 0), col = Math.floor(x); return { fx: x - col, fy: v * cells - row, id: hash(((col % cells) + cells) % cells, row, 5, seed), cut }; };
    return surface({ size: 512, depth: 2.2, height: (u, v) => { const p = where(u, v), e = Math.min(p.fx * p.cut, (1 - p.fx) * p.cut, p.fy, 1 - p.fy); const bolt = Math.hypot(Math.min(p.fx * p.cut, (1 - p.fx) * p.cut) - 0.1, Math.min(p.fy, 1 - p.fy) - 0.1) < 0.022 ? 0.12 : 0; return (e < 0.018 ? 0.1 : 0.55 + p.id * 0.12) + bolt + fbm(u * 32, v * 32, 0, { seed, wrap: 32, octaves: 2 }) * 0.03; },
      look: (h, u, v) => { const p = where(u, v), dirt = fbm(u * 8, v * 8, 2, { seed, wrap: 8 }), worn = dirt > 1 - wear * 0.45, on = lights && p.id < lights && p.fy > 0.42 && p.fy < 0.58 && p.fx > 0.15 && p.fx < 0.85; return on ? { color: tint(light, 1), rough: 0.3, metal: 0, glow: 1 } : { color: h < 0.3 ? tint(color, 0.18) : tint(color, (worn ? 1.25 : 0.72 + p.id * 0.4) * (0.8 + dirt * 0.35)), rough: worn ? 0.28 : 0.38 + dirt * 0.3, metal: h < 0.3 ? 0.4 : 0.92 }; }, ...o }); },
  glow: (color = 0x57c8ff, strength = 6) => new THREE.MeshStandardMaterial({ color: 0x000000, emissive: color, emissiveIntensity: strength }),
  paint: (color = 0xb3131b, o = {}) => new THREE.MeshPhysicalMaterial({ color, metalness: 0.55, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.04, ...o }),
  glass: (color = 0x0a1420, o = {}) => new THREE.MeshPhysicalMaterial({ color, metalness: 0, roughness: 0.03, clearcoat: 1, envMapIntensity: 1.6, transparent: true, opacity: 0.86, ...o }),
};

/* ---------- shapes ---------- */
/** A boulder, asteroid or cliff piece: no ball with corners, but bumps, dents and cut faces. */
export function rock({ seed = 1, detail = 14, rough = 0.55, stretch = 0.35 } = {}) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, r = random(seed), s = [1 + (r() - 0.5) * stretch * 2, 1 + (r() - 0.5) * stretch * 2, 1 + (r() - 0.5) * stretch * 2], v = new THREE.Vector3();
  const cuts = Array.from({ length: 7 }, () => ({ n: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), d: 0.72 + r() * 0.25 })), dents = Array.from({ length: 6 }, () => ({ n: new THREE.Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize(), w: 0.15 + r() * 0.3 }));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let d = 1 + (fbm(v.x * 1.6 + 9, v.y * 1.6 + 9, v.z * 1.6 + 9, { seed }) - 0.5) * rough * 1.6 + (fbm(v.x * 6 + 9, v.y * 6 + 9, v.z * 6 + 9, { seed: seed + 5, octaves: 3 }) - 0.5) * rough * 0.25;
    for (const c of cuts) { const k = v.dot(c.n); if (k > 0) d = Math.min(d, c.d / k + 0.04); }
    for (const c of dents) { const a = Math.acos(Math.min(1, Math.max(-1, v.dot(c.n)))) / c.w; if (a < 1) d -= (1 - a * a) * c.w * 0.28; else if (a < 1.25) d += (1.25 - a) * 0.05; }
    p.setXYZ(i, v.x * d * s[0], v.y * d * s[1], v.z * d * s[2]);
  }
  g.computeVertexNormals(); return smoothed(g);
}
/** Icosahedra keep a point per face: points at the same place share one normal, so the light runs over them without edges. */
function smoothed(g) {
  const p = g.attributes.position, n = g.attributes.normal, sums = new Map(), key = i => `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`;
  for (let i = 0; i < p.count; i++) { const k = key(i), s = sums.get(k) ?? [0, 0, 0]; s[0] += n.getX(i); s[1] += n.getY(i); s[2] += n.getZ(i); sums.set(k, s); }
  for (let i = 0; i < p.count; i++) { const s = sums.get(key(i)), l = Math.hypot(...s) || 1; n.setXYZ(i, s[0] / l, s[1] / l, s[2] / l); }
  return g;
}
/** Hills from a height function in metres; ask `land.at(x, z)` where the ground is. */
export function land({ size = 400, detail = 256, height = (x, z) => fbm(x / 60 + 50, z / 60 + 50) * 14, material = materials.ground({ repeat: size / 8 }) } = {}) {
  const g = new THREE.PlaneGeometry(size, size, detail, detail).rotateX(-Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, height(p.getX(i), p.getZ(i)));
  g.computeVertexNormals(); const mesh = new THREE.Mesh(g, material); mesh.receiveShadow = true; mesh.at = height; return mesh;
}
/** Many copies of one thing drawn at once: trees, stones, lamps, people in a crowd. place(i, r) gives { at: [x, y, z], turn, size, tilt } or nothing to leave it out. */
export function scatter(geometry, material, count, place, { seed = 1, shadow = true } = {}) {
  const mesh = new THREE.InstancedMesh(geometry, material, count), r = random(seed), m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s = new THREE.Vector3(); let n = 0;
  for (let i = 0; i < count; i++) { const p = place(i, r); if (!p) continue; e.set((r() - 0.5) * (p.tilt ?? 0), p.turn ?? r() * Math.PI * 2, (r() - 0.5) * (p.tilt ?? 0)); mesh.setMatrixAt(n++, m.compose(new THREE.Vector3(...p.at), q.setFromEuler(e), typeof p.size === 'object' ? s.set(...p.size) : s.setScalar(p.size ?? 1))); }
  mesh.count = n; mesh.castShadow = shadow; mesh.receiveShadow = true; mesh.computeBoundingSphere(); return mesh;
}
/** Grass that bends in the wind on a ground from land(). keep(x, z) false leaves a place bare: roads, water, houses. */
export function grass(ground, { count = 30000, area = 95, center = [0, 0], tall = 0.55, low = 0x1d2b0c, high = 0x86993a, keep = () => true, seed = 1 } = {}) {
  const r = random(seed), pos = [], col = [], a = new THREE.Color(low), b = new THREE.Color(high), index = [];
  for (let k = 0; k < 7; k++) { const turn = r() * 6.28, far = r() * 0.22, x = Math.cos(turn * 3) * far, z = Math.sin(turn * 3) * far, up = tall * (0.55 + r() * 0.6), lean = 0.12 + r() * 0.3, w = 0.016 + r() * 0.012, base = pos.length / 3;
    for (const [h, side] of [[0, -1], [0, 1], [0.45, -0.8], [0.45, 0.8], [0.8, -0.45], [0.8, 0.45], [1, 0]]) { const out = lean * h * h; pos.push(x + Math.cos(turn) * out - Math.sin(turn) * w * side, up * h, z + Math.sin(turn) * out + Math.cos(turn) * w * side); const c = a.clone().lerp(b, h ** 1.4 * (0.75 + r() * 0.25)); col.push(c.r, c.g, c.b); }
    for (const [i, j, l] of [[0, 1, 2], [1, 3, 2], [2, 3, 4], [3, 5, 4], [4, 5, 6]]) index.push(base + i, base + j, base + l); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setIndex(index);
  const m = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), bend = positionGeometry.y.mul(positionGeometry.y), place = float(instanceIndex);
  m.positionNode = positionLocal.add(vec3(sin(time.mul(1.7).add(place.mul(0.37))).mul(bend).mul(0.28), 0, sin(time.mul(2.3).add(place.mul(0.53))).mul(bend).mul(0.16)));
  return scatter(g, m, count, (i, q) => { const x = center[0] + (q() - 0.5) * area, z = center[1] + (q() - 0.5) * area; return keep(x, z) ? { at: [x, ground.at(x, z) - 0.03, z], size: 0.7 + q() * 0.8 } : null; }, { seed, shadow: false });
}
/**
 * Something loose that follows late and settles: hair, tail, ear, belly, cloak, antenna, jelly, a leaf, a bone of a skeleton. `tip` is the end that
 * swings, in the part's own space. stiffness 20 is lazy, 90 springy, 400 tight; damping 2 wobbles long, 20 settles at once. droop pulls it down,
 * stretch makes it longer and thinner. animated: an animation moves the part too, and the swing goes on top. In a chain begin with the part at the root.
 */
export function jiggle(part, { stiffness = 90, damping = 5, tip = [0, 1, 0], droop = 0, stretch = 0, limit = 1.2, animated = false } = {}) {
  const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion(), end = new THREE.Vector3(...tip), rest = part.quaternion.clone(), size = part.scale.clone(), at = V(), speed = V(), goal = V(), root = V(), a = V(), b = V(), m = new THREE.Matrix4(), up = Q(), turn = Q(), none = Q();
  const along = new THREE.Vector3(Math.abs(end.x), Math.abs(end.y), Math.abs(end.z)).normalize(); let begun = false;
  return { part, hit(force) { speed.add(a.set(...force)); }, update(dt) {
    if (!part.parent) return; if (animated) rest.copy(part.quaternion);
    part.parent.updateWorldMatrix(true, false); m.compose(part.position, rest, size).premultiply(part.parent.matrixWorld); root.setFromMatrixPosition(m); goal.copy(end).applyMatrix4(m); const long = goal.distanceTo(root) || 1e-6;
    if (!begun || at.distanceTo(goal) > long * 12) { at.copy(goal); speed.set(0, 0, 0); begun = true; }
    speed.addScaledVector(a.copy(goal).sub(at), Math.min(stiffness, 3000) * dt).multiplyScalar(Math.exp(-damping * dt)); speed.y -= droop * dt; at.addScaledVector(speed, dt);
    part.parent.getWorldQuaternion(up).invert(); a.copy(goal).sub(root).applyQuaternion(up).normalize(); b.copy(at).sub(root); const now = b.length(); b.applyQuaternion(up).normalize(); turn.setFromUnitVectors(a, b);
    const angle = 2 * Math.acos(Math.min(1, Math.abs(turn.w))); if (angle > limit) turn.slerpQuaternions(none.identity(), turn.clone(), limit / angle);
    part.quaternion.copy(turn).multiply(rest);
    if (stretch) { const k = 1 + THREE.MathUtils.clamp(now / long - 1, -0.5, 1) * stretch, thin = 1 / Math.sqrt(k); part.scale.set(size.x * (thin + (k - thin) * along.x), size.y * (thin + (k - thin) * along.y), size.z * (thin + (k - thin) * along.z)); }
  } };
}
/** A model file (.glb) as address, or as bytes when it is packed into the page. */
export async function model(source) {
  const loader = new GLTFLoader(), file = typeof source === 'string' ? await loader.loadAsync(source) : await loader.parseAsync(source.buffer ? source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength) : source, '');
  file.scene.traverse(o => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  return Object.assign(file.scene, { animations: file.animations });
}

/* ---------- input ---------- */
function controls(element) {
  const down = new Set(), fresh = new Set(), pointer = { x: 0, y: 0, down: false, dx: 0, dy: 0 }, stick = { x: 0, y: 0 };
  const hit = code => { if (!down.has(code)) fresh.add(code); down.add(code); };
  addEventListener('keydown', e => { if (/^(Arrow|Space|Tab)/.test(e.code)) e.preventDefault(); if (!e.repeat) hit(e.code); });
  addEventListener('keyup', e => down.delete(e.code)); addEventListener('blur', () => down.clear());
  let start = null;
  element.addEventListener('pointermove', e => { pointer.dx += e.movementX; pointer.dy += e.movementY; pointer.x = e.clientX / innerWidth * 2 - 1; pointer.y = 1 - e.clientY / innerHeight * 2; if (start?.id === e.pointerId) { stick.x = Math.max(-1, Math.min(1, (e.clientX - start.x) / 60)); stick.y = Math.max(-1, Math.min(1, (start.y - e.clientY) / 60)); } });
  element.addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && e.clientX < innerWidth / 2) start = { id: e.pointerId, x: e.clientX, y: e.clientY }; else { pointer.down = true; hit('Pointer'); } });
  const up = e => { if (start?.id === e.pointerId) { start = null; stick.x = stick.y = 0; } else { pointer.down = false; down.delete('Pointer'); } };
  element.addEventListener('pointerup', up); element.addEventListener('pointercancel', up);
  const pad = () => [...(navigator.getGamepads?.() ?? [])].find(Boolean), dead = v => Math.abs(v ?? 0) < 0.15 ? 0 : v, held = [];
  return { pointer,
    /** x right, y forward, from WASD, arrows, left stick or a thumb on the left half of the screen. */
    move() { const p = pad(), k = (a, b) => (down.has(a) || down.has(b) ? 1 : 0); const x = k('KeyD', 'ArrowRight') - k('KeyA', 'ArrowLeft') + dead(p?.axes[0]) + stick.x, y = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') - dead(p?.axes[1]) + stick.y, l = Math.max(1, Math.hypot(x, y)); return { x: x / l, y: y / l }; },
    look() { const p = pad(), r = { x: pointer.dx * 0.002 + dead(p?.axes[2]) * 0.04, y: pointer.dy * 0.002 + dead(p?.axes[3]) * 0.04 }; pointer.dx = pointer.dy = 0; return r; },
    /** Held now. Codes: 'Space', 'KeyE', 'Pointer', 'Pad0' (the lower button) and so on. */
    held: (...codes) => codes.some(c => down.has(c) || (c.startsWith('Pad') && pad()?.buttons[+c.slice(3)]?.pressed)),
    pressed: (...codes) => codes.some(c => fresh.has(c)),
    poll() { pad()?.buttons.forEach((b, i) => { if (b.pressed && !held[i]) fresh.add(`Pad${i}`); held[i] = b.pressed; }); },
    rumble(strong = 0.6, ms = 160) { pad()?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: strong * 0.6 }).catch(() => {}); },
    clear() { fresh.clear(); } };
}

/* ---------- sound without a single file ---------- */
function sounds() {
  let c, main, room, hum;
  const on = () => { if (!c) { c = new AudioContext(); const squeeze = c.createDynamicsCompressor(); main = c.createGain(); main.gain.value = 0.7; main.connect(squeeze).connect(c.destination); room = c.createConvolver(); const b = c.createBuffer(2, c.sampleRate * 2, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3; } room.buffer = b; const wet = c.createGain(); wet.gain.value = 0.25; room.connect(wet).connect(main); } if (c.state === 'suspended') void c.resume(); return c; };
  addEventListener('pointerdown', on); addEventListener('keydown', on);
  const out = (gain, pan) => { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); gain.connect(p); p.connect(main); p.connect(room); };
  return {
    /** A tone that slides: shots, jumps, pick-ups, steps of a menu. */
    tone({ from = 880, to = 220, time: t = 0.18, type = 'sawtooth', volume = 0.25, pan = 0 } = {}) { if (!c) return; const o = c.createOscillator(), g = c.createGain(), n = c.currentTime; o.type = type; o.frequency.setValueAtTime(from, n); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), n + t); g.gain.setValueAtTime(volume, n); g.gain.exponentialRampToValueAtTime(0.001, n + t); o.connect(g); out(g, pan); o.start(n); o.stop(n + t); },
    /** Noise through a filter that closes: explosions, hits, wind, engines passing. */
    blast({ time: t = 0.9, from = 3000, to = 60, volume = 0.8, pan = 0 } = {}) { if (!c) return; const n = c.currentTime, b = c.createBuffer(1, c.sampleRate * t, c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = b; f.type = 'lowpass'; f.frequency.setValueAtTime(from, n); f.frequency.exponentialRampToValueAtTime(to, n + t); g.gain.setValueAtTime(volume, n); g.gain.exponentialRampToValueAtTime(0.001, n + t); s.connect(f).connect(g); out(g, pan); s.start(n); this.tone({ from: 120, to: 28, time: t * 0.7, type: 'sine', volume: volume * 0.9, pan }); },
    /** An engine or wind that goes on: call it every step with 0..1. */
    engine(power) { if (!c) return; if (!hum) { const g = c.createGain(), f = c.createBiquadFilter(), a = c.createOscillator(), b = c.createOscillator(); a.type = 'sawtooth'; b.type = 'square'; f.type = 'lowpass'; a.connect(f); b.connect(f); f.connect(g).connect(main); g.gain.value = 0; a.start(); b.start(); hum = { g, f, a, b }; } const n = c.currentTime; hum.g.gain.setTargetAtTime(power * 0.09, n, 0.08); hum.f.frequency.setTargetAtTime(140 + power * 900, n, 0.1); hum.a.frequency.setTargetAtTime(48 + power * 60, n, 0.1); hum.b.frequency.setTargetAtTime(48.7 + power * 61, n, 0.1); },
    /** Slow chords underneath. `mood` holds semitones from A. */
    music(mood = [[0, 7, 12, 15], [-4, 3, 8, 12], [-7, 0, 5, 12], [-5, 2, 7, 11]], seconds = 5, volume = 0.05) { on(); let bar = 0; const play = () => { for (const s of mood[bar++ % mood.length]) for (const off of [-4, 4]) { const o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), n = c.currentTime; o.type = 'sawtooth'; o.frequency.value = 110 * 2 ** (s / 12); o.detune.value = off; f.type = 'lowpass'; f.frequency.setValueAtTime(300, n); f.frequency.linearRampToValueAtTime(1100, n + seconds / 2); f.frequency.linearRampToValueAtTime(300, n + seconds); g.gain.setValueAtTime(0, n); g.gain.linearRampToValueAtTime(volume, n + 1.2); g.gain.linearRampToValueAtTime(0, n + seconds + 1); o.connect(f).connect(g); g.connect(main); g.connect(room); o.start(n); o.stop(n + seconds + 1.1); } }; play(); const timer = setInterval(play, seconds * 1000); return () => clearInterval(timer); },
    volume(v) { on(); main.gain.value = v; } };
}

/* ---------- particles: fire, sparks, smoke, dust, trails ---------- */
function particles(scene, camera, max = 3000) {
  const size = 64, d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const r = Math.min(1, Math.hypot(x - 31.5, y - 31.5) / 31.5), a = (1 - r) ** 2 * 255; d.set([a, a, a, a], (y * size + x) * 4); }
  const map = new THREE.DataTexture(d, size, size); map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }), max);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.setColorAt(0, new THREE.Color(0)); mesh.frustumCulled = false; mesh.count = 0; mesh.renderOrder = 5; scene.add(mesh);
  const live = [], m = new THREE.Matrix4(), s = new THREE.Vector3(), c = new THREE.Color(), q = new THREE.Quaternion(), turn = new THREE.Quaternion(), axis = new THREE.Vector3(0, 0, 1);
  return {
    /** burst(place, { count, speed, spread, direction, size, grow, life, color, to, drag, gravity, inherit }) */
    burst(at, { count = 30, speed = 8, spread = 1, direction = null, size: big = 0.6, grow = 0.5, life = 0.7, color = 0xffb060, to = 0x401000, strength = 3, drag = 1.5, gravity = 0, inherit = null } = {}) {
      const a = new THREE.Color(color).multiplyScalar(strength), b = new THREE.Color(to).multiplyScalar(strength);
      for (let i = 0; i < count && live.length < max; i++) { const v = new THREE.Vector3().randomDirection().multiplyScalar(spread); if (direction) v.add(direction); v.multiplyScalar(speed * (0.3 + Math.random() * 0.7)); if (inherit) v.add(inherit); live.push({ p: at.clone(), v, t: 0, life: life * (0.5 + Math.random() * 0.5), big: big * (0.5 + Math.random()), grow, a, b, drag, gravity, spin: Math.random() * 6.28 }); } },
    update(dt) { for (let i = live.length - 1; i >= 0; i--) { const o = live[i]; o.t += dt; if (o.t >= o.life) { live[i] = live[live.length - 1]; live.pop(); continue; } o.v.multiplyScalar(Math.exp(-o.drag * dt)); o.v.y -= o.gravity * dt; o.p.addScaledVector(o.v, dt); } },
    draw() { camera.getWorldQuaternion(q); live.forEach((o, i) => { const k = o.t / o.life; m.compose(o.p, turn.setFromAxisAngle(axis, o.spin).premultiply(q), s.setScalar(o.big * (1 + o.grow * k * 3))); mesh.setMatrixAt(i, m); mesh.setColorAt(i, c.copy(o.a).lerp(o.b, k).multiplyScalar((1 - k) ** 1.5)); }); mesh.count = live.length; mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; },
    get count() { return live.length; } };
}

/* ---------- the stage ---------- */
/**
 * const game = await createGame({ sky: 'day' | 'sunset' | 'space' | bytes or address of an .hdr, sun: [x, y, z], reach: metres the shadow covers, fog, update(dt), draw(), state() })
 * update runs 60 times a second whatever the screen does; draw runs once a frame. window.game.step(n) plays n steps at once for tests, window.game.state() is what they read.
 */
export async function createGame({ sky = 'day', sun = [-60, 40, -34], sunColor, sunPower, reach = 60, exposure = 1, fog = 0, glow = 0.35, contrast = 1.1, saturation = 1.08, vignette = 0.32, grain = 0.018, contact = true, fov = 60, update = () => {}, draw = () => {}, state = () => ({}) } = {}) {
  const renderer = new THREE.WebGPURenderer({ antialias: false, forceWebGL: /[?&]webgl\b/.test(location.search) });
  await renderer.init();
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = exposure * (sky === 'day' ? 0.5 : sky === 'sunset' ? 0.55 : 1);
  document.body.style.cssText += ';margin:0;overflow:hidden;background:#000;touch-action:none'; document.body.prepend(renderer.domElement); renderer.domElement.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block';
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(fov, innerWidth / innerHeight, 0.1, 6000);
  let stars = null; const night = sky === 'space', light = new THREE.DirectionalLight(sunColor ?? (sky === 'sunset' ? 0xffa060 : 0xffe6c4), sunPower ?? (sky === 'sunset' ? 7 : sky === 'day' ? 9 : 4)), from = new THREE.Vector3(...sun).normalize();
  light.castShadow = true; light.shadow.mapSize.set(2048, 2048); light.shadow.bias = -0.0004; light.shadow.normalBias = 0.04; Object.assign(light.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 6 }); scene.add(light, light.target);
  if (night) { const t = space(); scene.background = t; scene.environment = t; scene.environmentIntensity = 1.3; scene.add(stars = starfield()); }
  else if (sky === 'day' || sky === 'sunset') {
    const s = new SkyMesh(), low = sky === 'sunset' ? new THREE.Vector3(from.x, 0.09, from.z).normalize() : from; s.scale.setScalar(5000); s.rayleigh.value = low.y < 0.2 ? 2.6 : 1.6; s.mieCoefficient.value = low.y < 0.2 ? 0.012 : 0.004; s.mieDirectionalG.value = 0.8; s.sunPosition.value.copy(low); from.copy(low);
    const alone = new THREE.Scene(); alone.add(s.clone()); const maker = new THREE.PMREMGenerator(renderer); scene.environment = maker.fromScene(alone, 0, 0.1, 6000).texture; scene.environmentIntensity = low.y < 0.2 ? 0.5 : 0.24; scene.add(s);
  } else { const l = new HDRLoader(), t = typeof sky === 'string' ? await l.loadAsync(sky) : (() => { const r = l.parse(sky.buffer ? sky.buffer.slice(sky.byteOffset, sky.byteOffset + sky.byteLength) : sky), x = new THREE.DataTexture(r.data, r.width, r.height, THREE.RGBAFormat, r.type); x.minFilter = x.magFilter = THREE.LinearFilter; x.flipY = true; x.needsUpdate = true; return x; })(); t.mapping = THREE.EquirectangularReflectionMapping; scene.background = t; scene.environment = t; }
  if (fog) scene.fog = new THREE.FogExp2(sky === 'sunset' ? 0xc99a7c : night ? 0x05070f : 0x86a6c8, fog);

  // What makes a picture out of it: contact shadows, glow, grading, edges.
  const pipe = new THREE.RenderPipeline(renderer), view = pass(scene, camera), flash = uniform(new THREE.Vector4(1, 1, 1, 0)), hurt = uniform(0); pipe.outputColorTransform = false;
  view.setMRT(mrt({ output, normal: packNormalToRGB(normalView) }));
  let picture = view.getTextureNode('output'), shade = null;
  if (contact) { const n = view.getTextureNode('normal'); shade = ao(view.getTextureNode('depth'), sample(at => unpackRGBToNormal(n.sample(at))), camera); shade.resolutionScale = 0.5; shade.samples.value = 8; shade.radius.value = 0.6; picture = vec4(picture.rgb.mul(mix(float(1), shade.getTextureNode().r, 0.85)), 1); }
  const outside = sky === 'day' || sky === 'sunset', shine = bloom(picture, outside ? glow * 0.22 : glow, 0.55, outside ? 4 : 1); shine.setResolutionScale?.(0.5);
  const lit = renderOutput(vec4(picture.rgb.add(shine.rgb), 1)), clean = smaa(lit), mid = uv().sub(0.5), edge = dot(mid, mid);
  let rgb = clean.rgb; rgb = mix(vec3(luminance(rgb)), rgb, float(saturation)).sub(0.5).mul(contrast).add(0.5);
  rgb = rgb.mul(float(1).sub(edge.mul(vignette * 2))).add(fract(sin(dot(uv().add(fract(time)), vec2(12.9898, 78.233))).mul(43758.5453)).sub(0.5).mul(grain));
  pipe.outputNode = vec4(mix(mix(rgb, vec3(0.75, 0.02, 0.02), hurt.mul(edge).mul(2)), flash.rgb, flash.a), 1);

  // The resolution follows what this computer can draw, between 60% and what its screen has. It is shown in game.quality.
  let scale = Math.min(devicePixelRatio || 1, 1.5), top = scale, slow = 0, quick = 0;
  const fit = () => { renderer.setPixelRatio(scale); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); }; fit(); addEventListener('resize', fit);
  const input = controls(renderer.domElement), sound = sounds(), sparks = particles(scene, camera), goal = new THREE.Vector3(), aim = new THREE.Vector3(), seen = new THREE.Vector3(); let shake = 0, paused = false, before = 0, left = 0, fps = 60, frames = 0, chase = null, first = true;
  const loose = new Set(), once = dt => { input.poll(); update(dt); for (const one of loose) one.update(dt); sparks.update(dt); input.clear(); shake = Math.max(0, shake - dt * 1.6); flash.value.w = Math.max(0, flash.value.w - dt * 3); hurt.value = Math.max(0, hurt.value - dt * 1.2);
    if (chase) { const o = chase.offset, t = chase.target; goal.copy(o); if (chase.turn) goal.applyQuaternion(t.quaternion); goal.add(t.position); aim.copy(chase.ahead); if (chase.turn) aim.applyQuaternion(t.quaternion); aim.add(t.position); const k = first ? 1 : 1 - Math.exp(-dt * chase.speed); camera.position.lerp(goal, k); seen.lerp(aim, first ? 1 : 1 - Math.exp(-dt * chase.speed * 1.6)); camera.lookAt(seen); first = false; } };
  const kit = { THREE, scene, camera, renderer, light, input, sound, sparks,
    /** The camera stays behind something, softly. turn: false keeps it on the same side of the world. */
    follow(target, { offset = [0, 4, 10], ahead = [0, 1, -8], speed = 6, turn = true } = {}) { chase = { target, offset: new THREE.Vector3(...offset), ahead: new THREE.Vector3(...ahead), speed, turn }; first = true; }, free() { chase = null; },
    /** Loose parts: see jiggle above. Moved after every update. */
    jiggle(part, how) { const one = jiggle(part, how); loose.add(one); one.stop = () => loose.delete(one); return one; },
    shake(power = 0.5) { shake = Math.min(1, shake + power); }, flash(color = 0xffffff, power = 0.5) { const c = new THREE.Color(color); flash.value.set(c.r, c.g, c.b, power); }, hurt(power = 0.7) { hurt.value = power; },
    explode(at, size = 1) { sparks.burst(at, { count: 14, speed: 3 * size, size: 2.4 * size, grow: 0.7, life: 0.5, color: 0xfff0c0, to: 0xff5010, strength: 5 }); sparks.burst(at, { count: 46, speed: 16 * size, size: 0.34 * size, grow: 0, life: 1, color: 0xffc070, to: 0xff3000, strength: 8, drag: 1 }); sparks.burst(at, { count: 16, speed: 4 * size, size: 2 * size, grow: 1.2, life: 1.5, color: 0x59453a, to: 0x0c0b0b, strength: 0.6 }); },
    pause(on = !paused) { paused = on; return paused; }, get paused() { return paused; }, step(n = 1) { for (let i = 0; i < n; i++) once(1 / 60); }, state,
    get quality() { return { fps: Math.round(fps), resolution: +scale.toFixed(2), of: top, by: renderer.backend.isWebGPUBackend ? 'WebGPU' : 'WebGL 2', triangles: renderer.info.render.triangles, draws: renderer.info.render.drawCalls, frames }; } };
  const home = new THREE.Vector3(), tilt = new THREE.Quaternion();
  renderer.setAnimationLoop(now => {
    const dt = Math.min(0.1, (now - before) / 1000 || 0); before = now; frames++;
    if (!paused) { left += dt; while (left >= 1 / 60) { once(1 / 60); left -= 1 / 60; } } else { input.poll(); draw(0, true); input.clear(); }
    const at = chase?.target.position ?? camera.position; light.target.position.copy(at); light.position.copy(at).addScaledVector(from, reach * 3);
    draw(dt, false); sparks.draw(); stars?.position.copy(camera.position); home.copy(camera.position); tilt.copy(camera.quaternion);
    if (shake > 0) { const p = shake * shake, t = now / 1000; camera.position.x += (noise(t * 22, 1) - 0.5) * p * 1.6; camera.position.y += (noise(t * 22, 7) - 0.5) * p * 1.6; camera.rotateZ((noise(t * 18, 3) - 0.5) * p * 0.12); }
    pipe.render(); camera.position.copy(home); camera.quaternion.copy(tilt);
    if (dt > 0 && document.visibilityState === 'visible') { fps += (1 / dt - fps) * 0.05; slow = fps < 50 ? slow + 1 : 0; quick = fps > 58 ? quick + 1 : 0; if (slow > 45 && scale > 0.6) { scale = Math.max(0.6, scale * 0.88); slow = 0; fps = 60; fit(); } else if (quick > 900 && scale < top) { scale = Math.min(top, scale * 1.08); quick = 0; fit(); } }
  });
  return (window.game = kit);
}

/** Dust clouds and a band of light, as a picture all round: background and light at once. */
export function space({ width = 512, seed = 7, warm = 0x4a2a33, cold = 0x14344f } = {}) {
  const height = width / 2, d = new Float32Array(width * height * 4), a = new THREE.Color(warm), b = new THREE.Color(cold), v = new THREE.Vector3();
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) { const lon = x / width * Math.PI * 2, lat = (y / height - 0.5) * Math.PI; v.set(Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)); const n = fbm(v.x * 2 + 9, v.y * 2 + 9, v.z * 2 + 9, { seed, octaves: 6 }), veil = fbm(v.x * 3 + 20, v.y * 3 + 20, v.z * 3 + 20, { seed: seed + 11, octaves: 5, ridged: true }), band = Math.exp(-((v.y * 0.9 + v.x * 0.45) ** 2) * 9), k = Math.max(0, n * 1.7 - 0.62) * (0.25 + band * 1.5), c = Math.max(0, veil - 0.55) * band * 1.4, i = (y * width + x) * 4; d[i] = a.r * k + b.r * c + 0.002; d[i + 1] = a.g * k + b.g * c + 0.003; d[i + 2] = a.b * k + b.b * c + 0.008; d[i + 3] = 1; }
  const t = new THREE.DataTexture(d, width, height, THREE.RGBAFormat, THREE.FloatType); t.mapping = THREE.EquirectangularReflectionMapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true; return t;
}
/** Sharp stars of many sizes and colours that stay as far away as they are. */
export function starfield({ count = 4500, seed = 3 } = {}) {
  const r = random(seed), size = 32, d = new Uint8Array(size * size * 4), at = new THREE.Vector3(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), front = new THREE.Vector3(0, 0, 1), c = new THREE.Color();
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { const a = Math.max(0, 1 - Math.hypot(x - 15.5, y - 15.5) / 15.5) ** 3 * 255; d.set([a, a, a, a], (y * size + x) * 4); }
  const map = new THREE.DataTexture(d, size, size); map.minFilter = map.magFilter = THREE.LinearFilter; map.needsUpdate = true;
  const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false }), count);
  for (let i = 0; i < count; i++) { const milky = r() < 0.45, big = r() ** 12; at.set(r() * 2 - 1, 0, 0); const a = r() * Math.PI * 2, k = Math.sqrt(1 - at.x * at.x); at.set(Math.cos(a) * k, milky ? at.x * 0.18 : at.x, Math.sin(a) * k).normalize(); m.compose(at.clone().multiplyScalar(4000), q.setFromUnitVectors(front, at.clone().negate()), new THREE.Vector3().setScalar(9 + big * 34)); mesh.setMatrixAt(i, m); mesh.setColorAt(i, c.setHSL(r() < 0.5 ? 0.6 : 0.08, 0.35 + r() * 0.4, 0.8).multiplyScalar(0.35 + r() ** 4 * 1.4 + big * 4)); }
  mesh.frustumCulled = false; mesh.renderOrder = -1; return mesh;
}
