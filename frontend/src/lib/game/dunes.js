/**
 * A desert crossing: wind-shaped dunes with ripples, long baked shadows and drifting sand, a hazy low-sun sky with
 * light shafts, a cloaked traveller (Microsoft Rocketbox person, MIT, with recorded movement) whose cloak and scarf
 * are simulated cloth, footprints, waystones with banners and a far gate to reach. Xroga's own code; three.js and its
 * loader and pass classes are handed in. Metres, seconds, y up, the journey runs toward +z.
 */
import { human } from './humans.js';
import { fitMotions, loadMotions, motionController } from './motion.js';
import { cinematicFrame } from './effects.js';
import { soundscape } from './sonic.js';
import { keepContext, warmUp } from './trail.js';

const duneClamp = (v, a, b) => Math.max(a, Math.min(b, v));
const duneStep = (a, b, t) => { const k = duneClamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const duneHash = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
function duneNoise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (duneHash(i, j) * (1 - u) + duneHash(i + 1, j) * u) * (1 - v) + (duneHash(i, j + 1) * (1 - u) + duneHash(i + 1, j + 1) * u) * v;
}

/* The wind blows this way (x, z); dune crests lie across it. */
const DUNE_WIND = [0.93, 0.37];
/* Toward the low sun: ahead and to the left of the journey. */
const DUNE_SUN = (() => { const v = [-0.66, 0.27, 0.7], m = Math.hypot(...v); return v.map((c) => c / m); })();

/* One dune from trough to trough: a long gentle windward face, a sharp crest at 0.72, a short steep slip face. */
function duneProfile(p) {
  return p < 0.72 ? (p / 0.72) ** 1.7 : (1 - (p - 0.72) / 0.28) ** 1.55;
}
function duneWave(x, z, seed, length, turn, warp) {
  const wx = DUNE_WIND[0] * Math.cos(turn) - DUNE_WIND[1] * Math.sin(turn), wz = DUNE_WIND[0] * Math.sin(turn) + DUNE_WIND[1] * Math.cos(turn);
  const u = x * wx + z * wz, v = z * wx - x * wz;
  const at = (u + (duneNoise(v / (length * 0.9) + seed, u / (length * 1.7)) - 0.5) * warp + (duneNoise(v / (length * 0.33), seed + u / (length * 0.8)) - 0.5) * warp * 0.22) / length;
  const p = at - Math.floor(at);
  // Dunes die out and start again along their length.
  const tall = 0.18 + 0.82 * duneStep(0.2, 0.85, duneNoise(v / (length * 1.15) + seed * 3, Math.floor(at) * 0.71 + 11));
  // The height of this dune blends into the next one's in the trough, so there is no step.
  return { h: duneProfile(p) * tall, p, tall };
}

/* A few places the dunes settle to level ground, so the stones stand firmly. */
function duneCourse(seed = 1) {
  let s = (Math.abs(Math.floor(seed)) * 7919 + 13) % 2147483647 || 1;
  const random = () => (s = (s * 48271) % 2147483647) / 2147483647;
  const stones = [];
  for (let i = 0; i < 4; i += 1) stones.push({ x: (i % 2 ? 1 : -1) * (8 + random() * 17), z: 36 + i * 46 + random() * 12, lit: false });
  return { seed, start: { x: 0, z: 0 }, stones, gate: { x: 0, z: 236 } };
}

function duneHeight(x, z, course) {
  const seed = (course?.seed || 1) % 97;
  let h = duneWave(x, z, seed, 78, 0, 46).h * 8.2 + duneWave(x + 40, z - 90, seed + 5, 29, 0.55, 15).h * 1.5
    + (duneNoise(x / 210 + seed, z / 210) - 0.5) * 9 + (duneNoise(x / 12, z / 12 + seed) - 0.5) * 0.32;
  if (course) {
    const flat = (at, level, near, far) => { const d = Math.hypot(x - at.x, z - at.z); if (d < far) h += (level - h) * (1 - duneStep(near, far, d)); };
    flat(course.gate, 3.2, 17, 48);
    for (const stone of course.stones) flat(stone, stone.base ?? 3, 2.5, 13);
  }
  return h;
}

/* How much sun reaches a point of the sand, 0 to 1: march toward the sun over the dunes. */
function duneShade(x, y, z, course) {
  const flat = Math.hypot(DUNE_SUN[0], DUNE_SUN[2]), rise = DUNE_SUN[1] / flat, dx = DUNE_SUN[0] / flat, dz = DUNE_SUN[2] / flat;
  let clear = 1;
  for (let d = 0.9; d < 75; d *= 1.34) {
    const over = y + 0.04 + rise * d - duneHeight(x + dx * d, z + dz * d, course);
    clear = Math.min(clear, over / (d * 0.045) + 0.5);
    if (clear <= 0) return 0;
  }
  return Math.min(1, clear);
}

/* The same heights, remembered every half metre as they are first asked for: cheap enough for thousands of asks a picture. */
function duneLookup(course, cell = 0.5) {
  const seen = new Map();
  const at = (i, j) => { const key = (i + 32768) * 65536 + j + 32768; let h = seen.get(key); if (h === undefined) { h = duneHeight(i * cell, j * cell, course); seen.set(key, h); } return h; };
  return (x, z) => {
    const u = x / cell, v = z / cell, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
}

/* ---------------------------------------------------------------- cloth */

function clothNew({ cols = 14, rows = 20, width = 0.5, hem = width * 2, length = 1.3 } = {}) {
  const count = cols * rows, pos = new Float32Array(count * 3), prev = new Float32Array(count * 3), links = [], tether = new Float32Array(count);
  const rest = new Float32Array(count * 2);
  for (let j = 0; j < rows; j += 1) for (let i = 0; i < cols; i += 1) {
    const t = j / (rows - 1), k = j * cols + i;
    rest[k * 2] = (i / (cols - 1) - 0.5) * (width + (hem - width) * t);
    rest[k * 2 + 1] = t * length;
    pos.set([rest[k * 2], -rest[k * 2 + 1], 0], k * 3);
  }
  prev.set(pos);
  const link = (a, b, stiff) => links.push(a, b, Math.hypot(rest[b * 2] - rest[a * 2], rest[b * 2 + 1] - rest[a * 2 + 1]), stiff);
  for (let j = 0; j < rows; j += 1) for (let i = 0; i < cols; i += 1) {
    const k = j * cols + i;
    if (i + 1 < cols) link(k, k + 1, 1);
    if (j + 1 < rows) link(k, k + cols, 1);
    if (i + 1 < cols && j + 1 < rows) { link(k, k + cols + 1, 0.6); link(k + 1, k + cols, 0.6); }
    if (i + 2 < cols) link(k, k + 2, 0.15);
    if (j + 2 < rows) link(k, k + cols * 2, 0.1);
    // No point may hang further from its pin than the cloth is long there: cloth does not stretch.
    tether[k] = Math.hypot(rest[k * 2] - rest[i * 2], rest[k * 2 + 1]) * 1.015;
  }
  const ends = new Int32Array(links.length / 2), long = new Float32Array(links.length / 4), give = new Float32Array(links.length / 4);
  for (let n = 0; n < long.length; n += 1) { ends[n * 2] = links[n * 4]; ends[n * 2 + 1] = links[n * 4 + 1]; long[n] = links[n * 4 + 2]; give[n] = links[n * 4 + 3]; }
  return { cols, rows, pos, prev, ends, long, give, tether, held: new Float32Array(cols * 3), from: new Float32Array(cols * 3), left: 0, clock: 0, started: false };
}

/* Put every point straight below its pin, at rest. */
function clothHang(c, pins) {
  for (let j = 0; j < c.rows; j += 1) for (let i = 0; i < c.cols; i += 1) {
    const k = (j * c.cols + i) * 3, t = j ? c.tether[j * c.cols + i] : 0;
    c.pos[k] = pins[i * 3]; c.pos[k + 1] = pins[i * 3 + 1] - t * 0.98; c.pos[k + 2] = pins[i * 3 + 2] - j * 0.004;
  }
  c.prev.set(c.pos); c.held.set(pins); c.started = true; c.left = 0;
}

/*
 * One picture's worth of cloth, in fixed small steps. pins is cols * 3 world positions for the top row. wind is metres
 * per second. colliders are capsules { a: [x,y,z], b: [x,y,z], r }. floor(x, z) is the ground.
 */
function clothStep(c, dt, { pins, wind = [0, 0, 0], colliders = [], floor, gravity = 9.8, gust = 0.35 } = {}) {
  const { pos, prev, ends, long, give, cols, rows, tether, from } = c, count = cols * rows;
  if (!c.started || Math.hypot(pins[0] - c.held[0], pins[1] - c.held[1], pins[2] - c.held[2]) > 2.5) clothHang(c, pins);
  const H = 1 / 60;
  c.left = Math.min(c.left + Math.max(0, dt), H * 4);
  const steps = Math.floor(c.left / H + 1e-6);
  from.set(c.held);
  for (let s = 1; s <= steps; s += 1) {
    c.left -= H; c.clock += H;
    for (let i = 0; i < cols * 3; i += 1) c.held[i] = from[i] + (pins[i] - from[i]) * (s / steps);
    // Air pushes each patch of cloth along its own face, harder the more squarely it meets it.
    for (let j = 0; j < rows; j += 1) for (let i = 0; i < cols; i += 1) {
      const n = j * cols + i, k = n * 3;
      if (!j) continue;
      const l = (i ? n - 1 : n) * 3, r = (i < cols - 1 ? n + 1 : n) * 3, u = (n - cols) * 3, d = (j < rows - 1 ? n + cols : n) * 3;
      const ax = pos[r] - pos[l], ay = pos[r + 1] - pos[l + 1], az = pos[r + 2] - pos[l + 2], bx = pos[d] - pos[u], by = pos[d + 1] - pos[u + 1], bz = pos[d + 2] - pos[u + 2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const m = Math.hypot(nx, ny, nz) || 1; nx /= m; ny /= m; nz /= m;
      const flutter = 1 + gust * Math.sin(c.clock * 5.3 + i * 0.7 + j * 0.45) + gust * 0.7 * Math.sin(c.clock * 11.7 - j * 0.9 + i * 0.3);
      const vx = (pos[k] - prev[k]) / H, vy = (pos[k + 1] - prev[k + 1]) / H, vz = (pos[k + 2] - prev[k + 2]) / H;
      const rx = wind[0] * flutter - vx, ry = wind[1] * flutter - vy, rz = wind[2] * flutter - vz;
      const through = (rx * nx + ry * ny + rz * nz) * 2.6;
      const x = pos[k], y = pos[k + 1], z = pos[k + 2];
      pos[k] += (x - prev[k]) * 0.992 + (nx * through + rx * 0.45) * H * H;
      pos[k + 1] += (y - prev[k + 1]) * 0.992 + (ny * through + ry * 0.45 - gravity) * H * H;
      pos[k + 2] += (z - prev[k + 2]) * 0.992 + (nz * through + rz * 0.45) * H * H;
      prev[k] = x; prev[k + 1] = y; prev[k + 2] = z;
    }
    for (let i = 0; i < cols * 3; i += 1) { prev[i] = pos[i]; pos[i] = c.held[i]; }
    for (let turn = 0; turn < 5; turn += 1) {
      for (let n = 0; n < long.length; n += 1) {
        const i = ends[n * 2], j = ends[n * 2 + 1], wi = i < cols ? 0 : 1, wj = j < cols ? 0 : 1;
        if (!wi && !wj) continue;
        const a = i * 3, b = j * 3, x = pos[b] - pos[a], y = pos[b + 1] - pos[a + 1], z = pos[b + 2] - pos[a + 2], l = Math.sqrt(x * x + y * y + z * z) || 1e-9;
        const f = ((l - long[n]) / l / (wi + wj)) * give[n];
        pos[a] += x * f * wi; pos[a + 1] += y * f * wi; pos[a + 2] += z * f * wi; pos[b] -= x * f * wj; pos[b + 1] -= y * f * wj; pos[b + 2] -= z * f * wj;
      }
    }
    for (let n = cols; n < count; n += 1) {
      const k = n * 3, p = (n % cols) * 3;
      for (const o of colliders) {
        const ex = o.b[0] - o.a[0], ey = o.b[1] - o.a[1], ez = o.b[2] - o.a[2];
        const t = duneClamp(((pos[k] - o.a[0]) * ex + (pos[k + 1] - o.a[1]) * ey + (pos[k + 2] - o.a[2]) * ez) / (ex * ex + ey * ey + ez * ez || 1), 0, 1);
        const x = pos[k] - o.a[0] - ex * t, y = pos[k + 1] - o.a[1] - ey * t, z = pos[k + 2] - o.a[2] - ez * t, l = Math.sqrt(x * x + y * y + z * z);
        if (l < o.r && l > 1e-6) {
          const out = (o.r - l) / l;
          pos[k] += x * out; pos[k + 1] += y * out; pos[k + 2] += z * out;
          // Cloth drags on what it rests against.
          prev[k] += (pos[k] - prev[k]) * 0.2; prev[k + 1] += (pos[k + 1] - prev[k + 1]) * 0.2; prev[k + 2] += (pos[k + 2] - prev[k + 2]) * 0.2;
        }
      }
      const x = pos[k] - c.held[p], y = pos[k + 1] - c.held[p + 1], z = pos[k + 2] - c.held[p + 2], far = Math.sqrt(x * x + y * y + z * z);
      if (far > tether[n]) { const s2 = tether[n] / far; pos[k] = c.held[p] + x * s2; pos[k + 1] = c.held[p + 1] + y * s2; pos[k + 2] = c.held[p + 2] + z * s2; }
      if (floor) { const g = floor(pos[k], pos[k + 2]) + 0.02; if (pos[k + 1] < g) { pos[k + 1] = g; prev[k] += (pos[k] - prev[k]) * 0.6; prev[k + 2] += (pos[k + 2] - prev[k + 2]) * 0.6; } }
    }
  }
  return c;
}

/* A woven, sun-faded picture for the cloth, and its ragged lower edge. */
function duneWeave(THREE, ragged) {
  if (typeof document !== 'object') return {};
  const paint = (alpha) => {
    const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 512;
    const g = canvas.getContext('2d'), data = g.createImageData(256, 512);
    for (let y = 0; y < 512; y += 1) for (let x = 0; x < 256; x += 1) {
      const k = (y * 256 + x) * 4;
      let v;
      if (alpha) {
        // Torn strips hang lower than the rest.
        const edge = 512 - 8 - ragged * (duneNoise(x / 9, 3) * 46 + duneNoise(x / 2.3, 9) * 16 + (duneNoise(x / 23, 7) > 0.62 ? 40 : 0));
        v = y < edge ? 255 : 0;
      } else {
        const weave = 0.93 + 0.07 * ((x % 3 ? 1 : 0) * (y % 3 ? 1 : 0)), stain = 0.72 + 0.4 * duneNoise(x / 40, y / 55) + 0.18 * duneNoise(x / 9, y / 13) - 0.09;
        v = 255 * duneClamp(weave * stain * (y > 430 ? 1 - (y - 430) / 260 : 1), 0, 1);
      }
      data.data[k] = data.data[k + 1] = data.data[k + 2] = v; data.data[k + 3] = 255;
    }
    g.putImageData(data, 0, 0);
    const texture = new THREE.CanvasTexture(canvas);
    if (!alpha) texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
  };
  return { map: paint(false), alphaMap: ragged ? paint(true) : null };
}

/**
 * Simulated cloth for a cape, scarf, flag or banner:
 *   const cape = clothSheet(THREE, { parent: scene, width: 0.5, hem: 1.1, length: 1.3, colour: '#5a2a1c',
 *     pin: (t, out) => out.set(...) });  // t goes 0..1 along the held edge; write its world position into out
 *   each frame: cape.update(dt, { wind: [x, y, z], colliders: [{ a: [x,y,z], b: [x,y,z], r: 0.15 }], floor: (x, z) => 0 });
 * cape.mesh is the THREE.Mesh, cape.reset() drops it back below its pins, cape.dispose() removes it. hem is the width
 * of the free end, ragged 0..1 tears its lower edge.
 */
function clothSheet(THREE, { parent, pin, width = 0.5, hem = width, length = 1, cols = 13, rows = 19, colour = '#6b2a1c', ragged = 0, roughness = 0.92, material } = {}) {
  const sim = clothNew({ cols, rows, width, hem, length });
  const geometry = new THREE.BufferGeometry(), uv = new Float32Array(cols * rows * 2), index = [], pins = new Float32Array(cols * 3), point = new THREE.Vector3();
  for (let j = 0; j < rows; j += 1) for (let i = 0; i < cols; i += 1) {
    uv.set([i / (cols - 1), 1 - j / (rows - 1)], (j * cols + i) * 2);
    if (i < cols - 1 && j < rows - 1) { const a = j * cols + i; index.push(a, a + cols, a + 1, a + 1, a + cols, a + cols + 1); }
  }
  const attribute = new THREE.BufferAttribute(sim.pos, 3);
  geometry.setAttribute('position', attribute); geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geometry.setIndex(index);
  const own = !material;
  if (own) {
    const pictures = duneWeave(THREE, ragged);
    material = new THREE.MeshStandardMaterial({ color: colour, roughness, metalness: 0, side: THREE.DoubleSide, ...pictures, alphaTest: ragged ? 0.5 : 0 });
    // Thin cloth glows a little where the sun is behind it.
    material.emissive = new THREE.Color(colour).multiplyScalar(0.12);
    if (pictures.map) material.emissiveMap = pictures.map;
  }
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true; mesh.receiveShadow = true; mesh.frustumCulled = false;
  parent?.add(mesh);
  const held = () => { for (let i = 0; i < cols; i += 1) { pin?.(i / (cols - 1), point); point.toArray(pins, i * 3); } };
  return {
    mesh, sim,
    update(dt = 1 / 60, options = {}) { held(); clothStep(sim, dt, { ...options, pins }); attribute.needsUpdate = true; geometry.computeVertexNormals(); },
    reset() { sim.started = false; },
    dispose() { mesh.removeFromParent?.(); geometry.dispose(); if (own) { material.map?.dispose(); material.alphaMap?.dispose(); material.dispose(); } },
  };
}

/* ---------------------------------------------------------------- look */

const DUNE_SKY_GLSL = `
uniform vec3 duneSun;
float duneH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float duneN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(duneH(i), duneH(i + vec2(1, 0)), f.x), mix(duneH(i + vec2(0, 1)), duneH(i + vec2(1, 1)), f.x), f.y); }
vec3 duneAir(vec3 v) {
  float up = max(v.y, 0.0), near = max(dot(v, duneSun), 0.0);
  vec3 low = vec3(0.62, 0.40, 0.23), middle = vec3(0.50, 0.40, 0.33), high = vec3(0.15, 0.19, 0.27);
  vec3 c = mix(low, middle, smoothstep(0.0, 0.2, up));
  c = mix(c, high, smoothstep(0.12, 0.75, up));
  c += vec3(1.0, 0.55, 0.22) * (pow(near, 5.0) * 0.3 + pow(near, 40.0) * 0.45);
  return c;
}`;
const DUNE_SKY_FRAGMENT = `
uniform float time;
varying vec3 way;
${DUNE_SKY_GLSL}
void main() {
  vec3 v = normalize(way);
  vec3 c = duneAir(v);
  float near = dot(v, duneSun);
  if (v.y > 0.0) {
    vec2 p = v.xz / (v.y + 0.12);
    float wisp = duneN(p * vec2(1.1, 4.2) + time * 0.004) * 0.6 + duneN(p * vec2(3.1, 11.0)) * 0.3 + duneN(p * vec2(9.0, 27.0)) * 0.1;
    wisp = smoothstep(0.5, 0.9, wisp) * smoothstep(0.03, 0.25, v.y) * (1.0 - smoothstep(0.5, 0.9, v.y));
    c = mix(c, vec3(0.78, 0.6, 0.45) + vec3(0.5, 0.3, 0.1) * pow(max(near, 0.0), 6.0), wisp * 0.55);
    // Bands of blown dust lie low on the horizon.
    c *= 1.0 - 0.09 * duneN(vec2(v.x * 3.0 + v.z * 2.0, v.y * 38.0)) * (1.0 - smoothstep(0.02, 0.2, v.y));
  }
  c += vec3(1.0, 0.82, 0.55) * (smoothstep(0.99965, 0.99985, near) * 14.0 + pow(max(near, 0.0), 900.0) * 1.3);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/* Everything in the desert fades into the same air as the sky behind it. */
function duneHaze(material, uniforms, more) {
  material.fog = false;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'varying vec3 duneView;\n' + shader.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\nduneView = mvPosition.xyz;');
    shader.fragmentShader = `varying vec3 duneView;\n${DUNE_SKY_GLSL}\n` + shader.fragmentShader.replace('#include <tonemapping_fragment>', `
  { vec3 ray = normalize((vec4(duneView, 0.0) * viewMatrix).xyz);
    float thick = 1.0 - exp(-pow(length(duneView) * 0.0042, 1.35));
    gl_FragColor.rgb = mix(gl_FragColor.rgb, duneAir(normalize(vec3(ray.x, max(ray.y, 0.015), ray.z))), thick); }
#include <tonemapping_fragment>`);
    more?.(shader);
  };
  material.customProgramCacheKey = () => (more ? more.key : 'dune-haze');
  return material;
}

/* What the traveller wears keeps some colour in shadow and catches the low sun along its edges. */
function duneRim(material, uniforms) {
  const more = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  { vec3 ray = normalize((vec4(duneView, 0.0) * viewMatrix).xyz);
    float edge = pow(1.0 - abs(dot(normalize(vNormal), normalize(-duneView))), 3.0);
    totalEmissiveRadiance += diffuseColor.rgb * 0.22 + vec3(1.0, 0.52, 0.22) * edge * (0.05 + 0.4 * pow(max(dot(ray, duneSun), 0.0), 2.0)); }`);
  };
  more.key = 'dune-rim';
  return duneHaze(material, uniforms, more);
}

function duneSandMaterial(THREE, uniforms) {
  const material = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.52, 0.27, 0.105), roughness: 0.93, metalness: 0 });
  const more = (shader) => {
    shader.vertexShader = 'attribute float lit;\nvarying float duneLit;\nvarying vec3 duneAt;\nvarying vec3 duneUp;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nduneLit = lit; duneAt = position; duneUp = normal;');
    shader.fragmentShader = 'uniform vec2 duneWind;\nvarying float duneLit;\nvarying vec3 duneAt;\nvarying vec3 duneUp;\n' + shader.fragmentShader
      .replace('#include <normal_fragment_maps>', `
  { vec2 p = duneAt.xz;
    float warp = duneN(p * 0.55) * 7.0 + duneN(p * 1.9) * 1.4;
    float q = dot(p, duneWind) * 38.0 + warp;
    // Ripples lie on the gentle faces; on the steep slip face sand just slides.
    float gentle = smoothstep(0.80, 0.93, normalize(duneUp).y);
    float fade = 1.0 - smoothstep(0.7, 2.4, fwidth(q));
    float patchy = smoothstep(0.18, 0.55, duneN(p * 0.11 + 5.0));
    float wave = (cos(q) + 0.45 * cos(2.0 * q + 1.1)) * gentle * fade * (0.25 + 0.75 * patchy);
    float q2 = dot(p, duneWind) * 5.3 + duneN(p * 0.16) * 11.0;
    float wide = cos(q2) * gentle * (1.0 - smoothstep(0.6, 2.0, fwidth(q2)));
    vec3 tilt = vec3(duneWind.x, 0.0, duneWind.y) * (wave * 0.38 + wide * 0.09);
    tilt += vec3(duneN(p * 23.0) - 0.5, 0.0, duneN(p * 23.0 + 17.0) - 0.5) * 0.22 * (1.0 - smoothstep(6.0, 22.0, length(duneView)));
    normal = normalize(normal + (viewMatrix * vec4(tilt, 0.0)).xyz);
  }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  { vec2 p = duneAt.xz;
    float broad = duneN(p * 0.035) * 0.6 + duneN(p * 0.13 + 9.0) * 0.4;
    diffuseColor.rgb *= mix(vec3(0.86, 0.80, 0.76), vec3(1.14, 1.12, 1.06), broad);
    diffuseColor.rgb *= 0.93 + 0.14 * duneN(p * 46.0) * (1.0 - smoothstep(4.0, 30.0, length(duneView))) + 0.04;
  }`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
  reflectedLight.directDiffuse *= duneLit;
  reflectedLight.directSpecular *= duneLit;
  { // A few grains catch the sun.
    vec3 cell = floor(duneAt * 38.0);
    float grain = fract(sin(dot(cell, vec3(12.99, 78.23, 37.72))) * 43758.55);
    vec3 ray = normalize((vec4(duneView, 0.0) * viewMatrix).xyz);
    float facing = pow(max(dot(reflect(ray, normalize(duneUp)), duneSun), 0.0), 3.0);
    totalEmissiveRadiance += vec3(1.0, 0.75, 0.45) * step(0.9945, grain) * facing * duneLit * 1.3 * (1.0 - smoothstep(4.0, 17.0, length(duneView)));
  }`);
  };
  more.key = 'dune-sand';
  return duneHaze(material, uniforms, more);
}

/* The sand: one still grid, fine along the way walked and coarse far off, cut into pieces that can be left undrawn. */
function duneAxis(from, to, fine, far) {
  const out = [];
  for (let v = from; v <= to + 1e-6; v += fine) out.push(v);
  for (const side of [-1, 1]) {
    let v = side < 0 ? from : out[out.length - 1], step = fine;
    while (Math.abs(v) < far) { step *= 1.13; v += side * step; if (side < 0) out.unshift(v); else out.push(v); }
  }
  return out;
}

function duneGround(THREE, course, material) {
  const xs = duneAxis(-48, 48, 0.75, 1100), zs = duneAxis(-24, 262, 0.8, 1100), group = new THREE.Group(), e = 0.35, made = [];
  const cache = new Map();
  const point = (i, j) => {
    const key = j * xs.length + i;
    let p = cache.get(key);
    if (!p) {
      const x = xs[i], z = zs[j], y = duneHeight(x, z, course), nx = duneHeight(x - e, z, course) - duneHeight(x + e, z, course), nz = duneHeight(x, z - e, course) - duneHeight(x, z + e, course), m = Math.hypot(nx, 2 * e, nz);
      p = [x, y, z, nx / m, (2 * e) / m, nz / m, duneShade(x, y, z, course)];
      cache.set(key, p);
    }
    return p;
  };
  const many = 9, cutX = Math.ceil((xs.length - 1) / many), cutZ = Math.ceil((zs.length - 1) / many);
  for (let cz = 0; cz < many; cz += 1) for (let cx = 0; cx < many; cx += 1) {
    const x0 = cx * cutX, z0 = cz * cutZ, w = Math.min(cutX, xs.length - 1 - x0), h = Math.min(cutZ, zs.length - 1 - z0);
    if (w <= 0 || h <= 0) continue;
    const pos = new Float32Array((w + 1) * (h + 1) * 3), nor = new Float32Array(pos.length), lit = new Float32Array((w + 1) * (h + 1)), index = [];
    for (let j = 0; j <= h; j += 1) for (let i = 0; i <= w; i += 1) {
      const p = point(x0 + i, z0 + j), k = j * (w + 1) + i;
      pos.set([p[0], p[1], p[2]], k * 3); nor.set([p[3], p[4], p[5]], k * 3); lit[k] = p[6];
      if (i < w && j < h) index.push(k, k + w + 1, k + 1, k + 1, k + w + 1, k + w + 2);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geometry.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geometry.setAttribute('lit', new THREE.BufferAttribute(lit, 1));
    geometry.setIndex(index); geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, material); mesh.receiveShadow = true;
    group.add(mesh); made.push(geometry);
  }
  return { group, dispose() { for (const g of made) g.dispose(); } };
}

/* Footprints: small patches that lie on the sand and darken one side of a hollow and light the other. */
function duneTracks(THREE, course, many = 260) {
  const geometry = new THREE.PlaneGeometry(0.26, 0.44, 4, 6).rotateX(-Math.PI / 2);
  const born = new THREE.InstancedBufferAttribute(new Float32Array(many).fill(-999), 1);
  geometry.setAttribute('born', born);
  const uniforms = { now: { value: 0 }, sunWay: { value: new THREE.Vector2(DUNE_SUN[0], DUNE_SUN[2]).normalize() } };
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.SrcColorFactor,
    vertexShader: `attribute float born; uniform float now; uniform vec2 sunWay; varying vec2 vUv; varying float old; varying vec2 sun;
      void main() { vUv = uv; old = (now - born) / 80.0;
        mat4 m = modelMatrix * instanceMatrix;
        sun = vec2(dot(sunWay, normalize(m[0].xz)), dot(sunWay, -normalize(m[2].xz)));
        gl_Position = projectionMatrix * viewMatrix * m * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 vUv; varying float old; varying vec2 sun;
      float sunk(vec2 p) {
        float sole = 1.0 - smoothstep(0.55, 1.0, length((p - vec2(0.0, 0.17)) / vec2(0.3, 0.27)));
        float heel = 1.0 - smoothstep(0.55, 1.0, length((p - vec2(0.0, -0.24)) / vec2(0.24, 0.18)));
        return max(sole, heel);
      }
      void main() {
        vec2 p = vUv - 0.5;
        float d = sunk(p);
        vec2 slope = vec2(sunk(p + vec2(0.05, 0.0)) - sunk(p - vec2(0.05, 0.0)), sunk(p + vec2(0.0, 0.04)) - sunk(p - vec2(0.0, 0.04)));
        float fade = 1.0 - clamp(old, 0.0, 1.0);
        float shade = 0.5 + (dot(slope, sun) * 0.2 - d * 0.09) * fade;
        gl_FragColor = vec4(vec3(clamp(shade, 0.2, 0.75)), 1.0);
      }`,
  });
  const mesh = new THREE.InstancedMesh(geometry, material, many);
  mesh.frustumCulled = false; mesh.renderOrder = 1;
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  for (let i = 0; i < many; i += 1) mesh.setMatrixAt(i, zero);
  const up = new THREE.Vector3(), forward = new THREE.Vector3(), side = new THREE.Vector3(), matrix = new THREE.Matrix4();
  let next = 0;
  return {
    mesh, count: () => next,
    stamp(x, z, heading) {
      const e = 0.12, y = duneHeight(x, z, course);
      up.set(duneHeight(x - e, z, course) - duneHeight(x + e, z, course), 2 * e, duneHeight(x, z - e, course) - duneHeight(x, z + e, course)).normalize();
      forward.set(Math.sin(heading), 0, Math.cos(heading)).addScaledVector(up, -up.x * Math.sin(heading) - up.z * Math.cos(heading)).normalize();
      // The patch's own -z is the toe.
      side.crossVectors(up, forward.negate());
      matrix.makeBasis(side, up, forward).setPosition(x, y + 0.008, z);
      const i = next % many; next += 1;
      mesh.setMatrixAt(i, matrix); mesh.instanceMatrix.needsUpdate = true;
      born.setX(i, uniforms.now.value); born.needsUpdate = true;
    },
    update(dt) { uniforms.now.value += dt; },
    clear() { for (let i = 0; i < many; i += 1) mesh.setMatrixAt(i, zero); mesh.instanceMatrix.needsUpdate = true; },
    dispose() { geometry.dispose(); material.dispose(); },
  };
}

/* Blown sand: thin streaks hugging the ground, and plumes lifting off the crests. */
function duneDrift(THREE, course, heightAt, many = 520) {
  const geometry = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  geometry.index = quad.index; geometry.setAttribute('position', quad.getAttribute('position')); geometry.setAttribute('uv', quad.getAttribute('uv'));
  const at = new Float32Array(many * 4), shape = new Float32Array(many * 3);
  geometry.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4)); geometry.setAttribute('shape', new THREE.InstancedBufferAttribute(shape, 3));
  const uniforms = { wind: { value: new THREE.Vector3(DUNE_WIND[0], 0.06, DUNE_WIND[1]).normalize() }, duneSun: { value: new THREE.Vector3(...DUNE_SUN) } };
  const material = new THREE.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 at; attribute vec3 shape; uniform vec3 wind; varying vec2 vUv; varying float a; varying vec3 ray;
      void main() { vUv = uv; a = at.w;
        vec3 toEye = normalize(cameraPosition - at.xyz);
        vec3 side = normalize(cross(wind, toEye));
        vec3 p = at.xyz + wind * position.x * shape.x + side * position.y * shape.y;
        ray = p - cameraPosition;
        a *= smoothstep(1.5, 5.0, length(ray));
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
    fragmentShader: `varying vec2 vUv; varying float a; varying vec3 ray;
      ${DUNE_SKY_GLSL}
      void main() {
        float soft = smoothstep(0.0, 0.5, 0.5 - abs(vUv.y - 0.5)) * smoothstep(0.0, 0.45, 0.5 - abs(vUv.x - 0.5));
        float streak = 0.45 + 0.55 * duneN(vec2(vUv.x * 5.0, vUv.y * 17.0));
        float near = pow(max(dot(normalize(ray), duneSun), 0.0), 4.0);
        gl_FragColor = vec4(vec3(0.72, 0.43, 0.2) + vec3(0.9, 0.55, 0.22) * near, soft * streak * a * 2.6);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false; mesh.renderOrder = 3;
  const grains = Array.from({ length: many }, () => ({ x: 0, z: 0, y: 0, life: 0, age: 1, lift: 0, speed: 0, strength: 0 }));
  const born = (g, i, eye, ahead, first) => {
    const plume = i % 3 === 0;
    let x = eye.x + ahead.x * 24 + (Math.random() - 0.5) * (plume ? 130 : 46), z = eye.z + ahead.z * 24 + (Math.random() - 0.5) * (plume ? 130 : 46);
    if (plume) {
      // Slide along the wind to the nearest crest, where sand lifts off.
      let best = -1e9, bx = x, bz = z;
      for (let d = -28; d <= 28; d += 6) { const h = heightAt(x + DUNE_WIND[0] * d, z + DUNE_WIND[1] * d) - heightAt(x + DUNE_WIND[0] * (d + 6), z + DUNE_WIND[1] * (d + 6)); if (h > best) { best = h; bx = x + DUNE_WIND[0] * d; bz = z + DUNE_WIND[1] * d; } }
      x = bx; z = bz;
    }
    Object.assign(g, { x, z, y: heightAt(x, z), lift: plume ? 0.5 + Math.random() * 1.1 : 0.04 + Math.random() ** 3 * 0.5, life: 1.2 + Math.random() * (plume ? 2.4 : 2), age: 0, speed: plume ? 3.5 + Math.random() * 3 : 4 + Math.random() * 4, plume });
    g.age = first ? Math.random() * g.life : 0;
    shape.set(plume ? [3.5 + Math.random() * 6, 0.35 + Math.random() * 0.9, 0] : [0.6 + Math.random() * 2.2, 0.035 + Math.random() * 0.1, 0], i * 3);
    g.strength = plume ? 0.2 + Math.random() * 0.16 : 0.16 + Math.random() * 0.2;
  };
  let started = false;
  return {
    mesh,
    update(dt, eye, ahead, force = 1) {
      for (let i = 0; i < many; i += 1) {
        const g = grains[i];
        if ((g.age += dt) > g.life || !started) born(g, i, eye, ahead, !started);
        const k = g.age / g.life, x = g.x + DUNE_WIND[0] * g.speed * g.age * force, z = g.z + DUNE_WIND[1] * g.speed * g.age * force;
        // Plumes leave the crest level; streaks follow the ground.
        const y = g.plume ? g.y + g.lift * k * 1.6 : heightAt(x, z) + g.lift;
        at.set([x, y, z, g.strength * Math.sin(Math.PI * Math.min(1, k)) * duneClamp(force, 0, 1.6)], i * 4);
      }
      started = true;
      geometry.attributes.at.needsUpdate = true; geometry.attributes.shape.needsUpdate = true;
    },
    dispose() { geometry.dispose(); quad.dispose(); material.dispose(); },
  };
}

/* Weathered stone: broken boxes and towers, their faces pitted by moving each corner. */
function duneRough(THREE, geometry, rough, seed = 1) {
  const p = geometry.getAttribute('position'), colours = new Float32Array(p.count * 3), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 1) {
    v.fromBufferAttribute(p, i);
    const n = (a, b, c) => duneNoise(a * 1.7 + c * 0.9 + seed, b * 1.7 - c * 1.3) - 0.5;
    p.setXYZ(i, v.x + n(v.x, v.y, v.z) * rough, v.y + n(v.z, v.x, v.y) * rough * 0.6, v.z + n(v.y, v.z, v.x) * rough);
    const tone = 0.7 + 0.5 * duneNoise(v.x * 0.6 + seed, v.y * 2.3 + v.z * 0.6) + 0.2 * duneNoise(v.x * 4, v.y * 4 + v.z * 4) - 0.1;
    colours.set([tone, tone * 0.95, tone * 0.9], i * 3);
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function duneRuins(THREE, course, uniforms) {
  const group = new THREE.Group(), geometries = [];
  // Courses of worn blocks, drawn from where each point stands.
  const masonry = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  { vec3 at = cameraPosition + (vec4(duneView, 0.0) * viewMatrix).xyz;
    float row = at.y * 1.35 + duneN(at.xz * 0.7) * 0.35, along = (at.x + at.z) * 0.62 + floor(row) * 0.47;
    float joint = min(smoothstep(0.0, 0.1, fract(row)), smoothstep(0.0, 0.05, fract(along)));
    float tone = duneH(vec2(floor(row), floor(along)));
    diffuseColor.rgb *= mix(0.5, 0.82 + 0.34 * tone, joint) * (0.82 + 0.36 * duneN(vec2(at.x + at.z, at.y) * 3.1));
    diffuseColor.rgb *= mix(1.0, 0.72, smoothstep(0.55, 0.9, duneN(vec2((at.x + at.z) * 1.7, at.y * 0.16)))); }`);
  };
  masonry.key = 'dune-stone';
  const stone = duneHaze(new THREE.MeshStandardMaterial({ color: new THREE.Color(0.27, 0.17, 0.11), vertexColors: true, roughness: 0.95, flatShading: true }), uniforms, masonry);
  const put = (geometry, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const mesh = new THREE.Mesh(geometry, stone); mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz);
    mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); geometries.push(geometry); return mesh;
  };
  const box = (w, h, d, rough, seed) => duneRough(THREE, new THREE.BoxGeometry(w, h, d, Math.ceil(w * 1.6), Math.ceil(h * 1.2), Math.ceil(d * 1.6)).toNonIndexed(), rough, seed);
  const ground = (x, z) => duneHeight(x, z, course);
  // The gate: two stepped towers, a broken arch between them and a doorway of light.
  const { gate } = course, base = ground(gate.x, gate.z);
  for (const side of [-1, 1]) {
    let y = base - 1;
    for (const [w, h] of [[7, 9], [5.6, 8], [4.2, 7], [2.6, 5]]) { put(box(w, h, w, 0.24, side * 3 + w), gate.x + side * 9, y + h / 2, gate.z); put(box(w + 0.7, 0.7, w + 0.7, 0.14, w), gate.x + side * 9, y + h, gate.z); y += h; }
    put(duneRough(THREE, new THREE.ConeGeometry(1.3, 7, 6, 5).toNonIndexed(), 0.3, 4), gate.x + side * 9, y + 3.5, gate.z);
    for (let k = 0; k < 3; k += 1) put(box(1.1, 14 - k * 3, 2.4, 0.35, k), gate.x + side * (13 + k * 1.5), base + (14 - k * 3) / 2 - 1, gate.z + k - 1);
  }
  for (let i = 0; i <= 10; i += 1) {
    if (i === 6) continue;
    const a = Math.PI * (i / 10);
    put(box(2.2, 2.3, 3, 0.35, i), gate.x - Math.cos(a) * 6, base + 8 + Math.sin(a) * 6, gate.z, 0, 0, Math.PI / 2 - a);
  }
  // Fallen masonry and standing stumps along the way.
  let s = course.seed * 331 + 7;
  const random = () => (s = (s * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 46; i += 1) {
    const near = i < 24 ? course.stones[i % 4] : course.gate;
    const x = near.x + (random() - 0.5) * (i < 24 ? 16 : 70), z = near.z + (random() - 0.5) * (i < 24 ? 16 : 50);
    if (Math.hypot(x - gate.x, z - gate.z) < 9 || Math.hypot(x - near.x, z - near.z) < 2.4) continue;
    const w = 0.5 + random() * 1.8, h = 0.4 + random() * random() * 3.6;
    put(box(w, h, w * (0.6 + random()), 0.3, i), x, ground(x, z) + h * 0.12, z, (random() - 0.5) * 0.7, random() * 3, (random() - 0.5) * 0.7);
  }
  // A dead city far off, pale in the haze.
  for (let i = 0; i < 34; i += 1) {
    const x = -40 + (random() - 0.5) * 330 + (i % 2 ? 170 : 0), z = 470 + random() * 150, h = 14 + random() ** 2 * 80, w = 5 + random() * 13;
    put(box(w, h, w, 1.2, i), x, ground(x, z) + h / 2 - 4, z, 0, random(), 0);
    put(duneRough(THREE, new THREE.ConeGeometry(w * 0.34, h * 0.45, 5, 3).toNonIndexed(), 0.8, i), x, ground(x, z) + h - 4 + h * 0.22, z);
  }
  return { group, stone, dispose() { for (const g of geometries) g.dispose(); stone.dispose(); } };
}

/* Light shafts: bright sky smeared away from the sun, so towers and the traveller cut dark rays into it. */
const DUNE_RAYS = {
  uniforms: { tDiffuse: { value: null }, sun: { value: null }, strength: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 sun; uniform float strength; varying vec2 vUv;
    void main() {
      vec4 here = texture2D(tDiffuse, vUv);
      vec2 step = (sun - vUv) / 26.0, p = vUv;
      float jitter = fract(sin(dot(vUv, vec2(12.9898, 78.233))) * 43758.5453);
      p += step * jitter;
      vec3 sum = vec3(0.0); float weight = 1.0;
      for (int i = 0; i < 26; i++) {
        vec3 c = texture2D(tDiffuse, clamp(p, 0.001, 0.999)).rgb;
        float bright = max(dot(c, vec3(0.3, 0.6, 0.1)) - 0.9, 0.0);
        sum += min(c * bright, vec3(1.5)) * weight;
        weight *= 0.94; p += step;
      }
      gl_FragColor = vec4(here.rgb + sum * vec3(1.0, 0.72, 0.42) * strength * 0.055, here.a);
    }`,
};

function duneScreen(parent, held, press) {
  if (typeof document !== 'object') return null;
  const root = document.createElement('div');
  root.style.cssText = 'position:fixed;inset:0;font-family:Georgia,"Times New Roman",serif;color:#fff1dc;user-select:none;-webkit-user-select:none;touch-action:none;text-shadow:0 1px 6px rgba(40,18,4,.75);overflow:hidden;z-index:5';
  const make = (css, text = '', to = root) => { const el = document.createElement('div'); el.style.cssText = css; el.textContent = text; to.appendChild(el); return el; };
  const goal = make('position:absolute;left:0;right:0;top:4.5%;text-align:center;font-size:clamp(14px,2.1vw,21px);letter-spacing:.18em;text-transform:uppercase');
  const far = make('position:absolute;left:0;right:0;top:calc(4.5% + 30px);text-align:center;font-size:13px;letter-spacing:.3em;opacity:.8');
  const marks = make('position:absolute;left:24px;top:20px;font-size:20px;letter-spacing:.3em');
  const arrow = make('position:absolute;left:50%;top:14%;width:14px;height:14px;margin-left:-7px;border-left:2px solid #fff1dc;border-top:2px solid #fff1dc;transform:rotate(45deg);opacity:0');
  const card = make('position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;transition:opacity 1.1s;pointer-events:none;background:radial-gradient(ellipse at center,rgba(30,14,4,.34),rgba(30,14,4,0) 65%)');
  const title = make('font-size:clamp(30px,6vw,66px);letter-spacing:.32em;margin-left:.32em', '', card);
  const line = make('margin-top:14px;font-size:clamp(13px,1.7vw,18px);letter-spacing:.14em;opacity:.92', '', card);
  const hint = make('margin-top:28px;font:12px system-ui,sans-serif;letter-spacing:.1em;opacity:.75', '', card);
  const bar = make('position:absolute;right:16px;bottom:14px;display:flex;gap:8px');
  const button = (label, name) => { const b = make('font:12px system-ui,sans-serif;letter-spacing:.1em;padding:9px 13px;border:1px solid rgba(255,241,220,.45);border-radius:20px;background:rgba(40,20,8,.28);cursor:pointer', label, bar); b.addEventListener('pointerdown', (e) => { e.stopPropagation(); press(name); }); return b; };
  button('RUN', 'run'); button('CAMERA', 'camera'); button('SOUND', 'mute'); button('RESTART', 'restart');
  const stick = make('position:absolute;width:104px;height:104px;margin:-52px 0 0 -52px;border-radius:50%;border:1px solid rgba(255,241,220,.45);display:none');
  const knob = make('position:absolute;left:32px;top:32px;width:40px;height:40px;border-radius:50%;background:rgba(255,241,220,.45)', '', stick);
  const fingers = new Map();
  root.addEventListener('pointerdown', (e) => {
    press('start');
    const kind = e.clientX < root.clientWidth * 0.45 && e.pointerType !== 'mouse' ? 'walk' : 'look';
    fingers.set(e.pointerId, { kind, x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY });
    if (kind === 'walk') { stick.style.display = 'block'; stick.style.left = `${e.clientX}px`; stick.style.top = `${e.clientY}px`; }
    root.setPointerCapture?.(e.pointerId);
  });
  root.addEventListener('pointermove', (e) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    if (f.kind === 'walk') {
      const x = duneClamp((e.clientX - f.x) / 46, -1, 1), y = duneClamp((e.clientY - f.y) / 46, -1, 1);
      held.stick = [x, -y]; knob.style.transform = `translate(${x * 30}px,${y * 30}px)`;
    } else { held.turn += (e.clientX - f.lx) * 0.005; held.tilt += (e.clientY - f.ly) * 0.0035; }
    f.lx = e.clientX; f.ly = e.clientY;
  });
  const end = (e) => { if (fingers.get(e.pointerId)?.kind === 'walk') { held.stick = null; stick.style.display = 'none'; knob.style.transform = ''; } fingers.delete(e.pointerId); };
  root.addEventListener('pointerup', end); root.addEventListener('pointercancel', end);
  (parent || document.body).appendChild(root);
  let shown = '';
  return {
    card(heading, text, small = '') { if (shown !== heading + text) { shown = heading + text; if (heading || text) { title.textContent = heading; line.textContent = text; hint.textContent = small; } } card.style.opacity = heading || text ? 1 : 0; },
    draw(state, bearing) {
      (goal.style.opacity = far.style.opacity = marks.style.opacity = state.phase === 'title' ? 0 : 1);
      goal.textContent = state.objective; far.textContent = state.phase === 'walk' ? `${Math.round(state.distance)} m` : '';
      marks.textContent = '\u25C6'.repeat(state.lit) + '\u25C7'.repeat(state.stones - state.lit);
      // Points the way only when the goal is out of sight.
      const off = Math.abs(bearing) > 0.6;
      arrow.style.opacity = off && state.phase === 'walk' ? 0.85 : 0;
      arrow.style.left = `${50 + duneClamp(bearing, -1.6, 1.6) * 25}%`;
      arrow.style.transform = `rotate(${bearing > 0 ? 135 : -45}deg)`;
    },
    dispose() { root.remove(); },
  };
}

/* A short bell for a waystone, made from two tones. */
function duneChime() {
  let ctx = null;
  return {
    play(notes = [523, 784, 1047]) {
      try {
        ctx ||= new (globalThis.AudioContext || globalThis.webkitAudioContext)();
        ctx.resume?.();
        notes.forEach((f, i) => {
          const at = ctx.currentTime + i * 0.16, o = ctx.createOscillator(), g = ctx.createGain();
          o.type = 'sine'; o.frequency.value = f; g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(0.16, at + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, at + 2.4);
          o.connect(g); g.connect(ctx.destination); o.start(at); o.stop(at + 2.5);
        });
      } catch { /* No sound here. */ }
    },
    dispose() { ctx?.close?.(); ctx = null; },
  };
}

/**
 * A whole desert journey in one call: walk a cloaked traveller across wind-shaped dunes, light four waystones and reach
 * the far gate. const game = duneJourney(THREE, { renderer, scene, camera, GLTFLoader, EffectComposer, RenderPass,
 * UnrealBloomPass, ShaderPass }); each frame game.update(dt); game.render(). Keys (WASD or arrows, Shift run, C camera,
 * R restart, M mute), mouse drag to look and touch are inside, with title, HUD and sound. update(dt, { forward: -1..1,
 * side: -1..1 (right is positive), run }) drives it from outside instead. game.state: { phase: 'load'|'title'|'walk'|
 * 'done', lit, stones, distance, time, objective }; game.restart(); game.dispose(); game.ready is a promise.
 * who picks another person of human().
 */
function duneJourney(THREE, { renderer, scene, camera, parent, GLTFLoader, FBXLoader, TGALoader, EffectComposer, RenderPass, UnrealBloomPass, ShaderPass, seed = 1, who = 'Male_Adult_03', hud = true, sound = true, title = 'THE LONG SAND', motions, motionsBase, peopleBase } = {}) {
  const course = duneCourse(seed);
  for (const stone of course.stones) { stone.base = duneHeight(stone.x, stone.z, { ...course, stones: [] }); }
  const world = new THREE.Group(); scene.add(world);
  const kept = { fog: scene.fog, background: scene.background, environment: scene.environment, near: camera.near, far: camera.far, fov: camera.fov, shadows: renderer.shadowMap.enabled, type: renderer.shadowMap.type, ratio: renderer.getPixelRatio() };
  camera.near = 0.15; camera.far = 3000; camera.fov = 52; camera.updateProjectionMatrix();
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setPixelRatio(Math.min(kept.ratio, 1.25));

  const sunWay = new THREE.Vector3(...DUNE_SUN), air = { duneSun: { value: sunWay }, duneWind: { value: new THREE.Vector2(...DUNE_WIND) } };
  const skyUniforms = { duneSun: air.duneSun, time: { value: 0 } };
  const skyMaterial = new THREE.ShaderMaterial({ uniforms: skyUniforms, side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: 'varying vec3 way; void main() { way = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }', fragmentShader: DUNE_SKY_FRAGMENT });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), skyMaterial); dome.frustumCulled = false; dome.renderOrder = 1000; world.add(dome);
  let environment = null;
  if (renderer.isWebGLRenderer) {
    const bake = new THREE.PMREMGenerator(renderer), studio = new THREE.Scene(), copy = dome.clone();
    studio.add(copy);
    // Under the horizon the sand itself throws warm light back up.
    const floor = new THREE.Mesh(new THREE.CircleGeometry(60, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.28, 0.14, 0.055) })); floor.position.y = -2; studio.add(floor);
    environment = bake.fromScene(studio, 0, 0.1, 200); bake.dispose(); floor.geometry.dispose(); floor.material.dispose();
    scene.environment = environment.texture; scene.environmentIntensity = 0.62;
  }
  scene.fog = null; scene.background = null;
  const sun = new THREE.DirectionalLight(new THREE.Color(1, 0.66, 0.36), 4.4), fill = new THREE.HemisphereLight(new THREE.Color(0.34, 0.36, 0.5), new THREE.Color(0.42, 0.21, 0.09), 0.55);
  sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536);
  Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14, near: 1, far: 90 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  world.add(sun, sun.target, fill);

  const floorAt = duneLookup(course);
  const sandMaterial = duneSandMaterial(THREE, air);
  const ground = duneGround(THREE, course, sandMaterial), ruins = duneRuins(THREE, course, air), tracks = duneTracks(THREE, course), drift = duneDrift(THREE, course, floorAt);
  world.add(ground.group, ruins.group, tracks.mesh, drift.mesh);
  // Cloth rests on the slope under its wearer, taken once a picture.
  const slope = { x: 0, z: 0, y: 0, dx: 0, dz: 0 };
  const under = (x, z) => slope.y + (x - slope.x) * slope.dx + (z - slope.z) * slope.dz;

  // Waystones: a leaning stone, a pole and a banner that the wind takes.
  const glowMaterial = () => new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 0.22, 0.06), transparent: true, opacity: 0.9 });
  const poleMaterial = duneHaze(new THREE.MeshStandardMaterial({ color: '#2c1d12', roughness: 0.8 }), air);
  const pieces = [];
  const markers = course.stones.map((stone, i) => {
    const base = floorAt(stone.x, stone.z), group = new THREE.Group();
    const slab = duneRough(THREE, new THREE.CylinderGeometry(0.22, 0.46, 2.6, 6, 8).toNonIndexed(), 0.16, i + 2);
    const rock = new THREE.Mesh(slab, ruins.stone); rock.position.y = 1.1; rock.rotation.z = (i % 2 ? 1 : -1) * 0.07; rock.castShadow = true;
    const ember = new THREE.Mesh(new THREE.OctahedronGeometry(0.17), glowMaterial()); ember.position.y = 2.8;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 4.2, 6), poleMaterial); pole.position.set(0.9, 2, 0.3); pole.castShadow = true;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.26, 46, 10, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 0.62, 0.25), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide })); beam.position.y = 25.5;
    group.add(rock, ember, pole, beam); group.position.set(stone.x, base, stone.z); world.add(group);
    pieces.push(slab, ember.geometry, ember.material, pole.geometry, beam.geometry, beam.material);
    const banner = clothSheet(THREE, { parent: world, width: 0.75, hem: 0.45, length: 1.9, cols: 6, rows: 11, colour: '#7a2414', ragged: 1, pin: (t, out) => out.set(stone.x + 0.9, base + 4.05 - t * 0.75, stone.z + 0.3) });
    return { stone, group, ember, beam, banner, base };
  });
  const gateBase = floorAt(course.gate.x, course.gate.z);
  const doorway = new THREE.Mesh(new THREE.PlaneGeometry(8, 12), new THREE.ShaderMaterial({
    uniforms: { power: { value: 0.12 }, time: skyUniforms.time }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float power, time; varying vec2 vUv; void main() { float a = smoothstep(0.0, 0.5, 0.5 - abs(vUv.x - 0.5)) * (1.0 - smoothstep(0.3, 1.0, vUv.y)); a *= 0.75 + 0.25 * sin(vUv.x * 40.0 + time * 1.7) * sin(vUv.x * 13.0 - time); gl_FragColor = vec4(vec3(1.0, 0.66, 0.3) * a * power * 2.5, 1.0); }',
  }));
  doorway.position.set(course.gate.x, gateBase + 6, course.gate.z); world.add(doorway);

  // Picture: bloom and grade, with the light shafts laid in before them.
  const frame = cinematicFrame(THREE, { renderer, scene, camera, EffectComposer, RenderPass, UnrealBloomPass, ShaderPass, bloom: 0.32, radius: 0.55, threshold: 0.95, vignette: 0.5, grain: 0.022, saturation: 1.04, contrast: 1.07 });
  let rays = null;
  for (const buffer of [frame.composer?.renderTarget1, frame.composer?.renderTarget2]) if (buffer) { buffer.samples = 2; buffer.dispose(); }
  if (frame.composer && ShaderPass) {
    rays = new ShaderPass({ ...DUNE_RAYS, uniforms: { tDiffuse: { value: null }, sun: { value: new THREE.Vector2() }, strength: { value: 0 } } });
    frame.composer.insertPass(rays, 1);
  }

  const state = { phase: 'load', lit: 0, stones: course.stones.length, distance: 0, time: 0, objective: '', run: false, view: 'follow', done: 0, seconds: 0 };
  const held = { keys: new Set(), stick: null, turn: 0, tilt: 0 };
  let muted = false, hero = null, gone = false, cape = null, scarf = null;
  const extras = [], colliders = [];
  const chime = sound ? duneChime() : null;
  const wind = sound && typeof window !== 'undefined' ? soundscape({ engine: null, volume: 0.55 }) : null;
  const press = (name) => {
    wind?.start();
    if (name === 'start' && state.phase === 'title') { state.phase = 'walk'; state.view = 'follow'; }
    if (name === 'camera') state.view = state.view === 'follow' ? 'film' : 'follow';
    if (name === 'mute') { muted = !muted; wind?.mute(muted); }
    if (name === 'run') state.run = !state.run;
    if (name === 'restart') restart();
  };
  const down = (e) => {
    if (/^(Arrow|Space)/.test(e.code)) e.preventDefault?.();
    if (!e.repeat) { if (e.code === 'KeyC') press('camera'); else if (e.code === 'KeyR') press('restart'); else if (e.code === 'KeyM') press('mute'); else press('start'); }
    held.keys.add(e.code);
  };
  const up = (e) => held.keys.delete(e.code), blur = () => { held.keys.clear(); held.stick = null; };
  globalThis.addEventListener?.('keydown', down); globalThis.addEventListener?.('keyup', up); globalThis.addEventListener?.('blur', blur);
  const screen = hud ? duneScreen(parent, held, press) : null;
  const release = keepContext(renderer, {});

  const camAt = new THREE.Vector3(), camLook = new THREE.Vector3(), want = new THREE.Vector3(), look = new THREE.Vector3(), v1 = new THREE.Vector3(), ahead = new THREE.Vector3();
  const view = { yaw: 0, tilt: 0.0, placed: false, shot: 0, shotTime: 0 };
  const start = () => {
    if (!hero) return;
    hero.root.position.set(course.start.x, floorAt(course.start.x, course.start.z), course.start.z);
    Object.assign(hero.state, { heading: 0.12, yaw: 0.12, vx: 0, vz: 0, speed: 0 });
    view.yaw = 0.12; view.tilt = 0; view.placed = false;
    hero.update(0, {});
    cape?.reset(); scarf?.reset();
    for (let i = 0; i < 90; i += 1) dress(1 / 60);
  };
  function restart() {
    for (const m of markers) { m.stone.lit = false; m.ember.material.color.setRGB(0.5, 0.22, 0.06); m.beam.material.opacity = 0; }
    Object.assign(state, { phase: hero ? 'title' : 'load', lit: 0, time: 0, done: 0, view: 'follow', run: false });
    tracks.clear(); start();
  }

  // Dressing the traveller: a hood and mantle that ride the head and shoulders, a cloak and a scarf that fly.
  const bone = {}, at = {};
  const where = (name) => at[name].setFromMatrixPosition(bone[name].matrixWorld);
  const frameOf = { forward: new THREE.Vector3(), side: new THREE.Vector3(), up: new THREE.Vector3(0, 1, 0) };
  const wear = () => {
    const b = hero.fitted.bones;
    for (const [name, key] of [['head', 'head'], ['neck', 'neck'], ['chest', 'spine2'], ['pelvis', 'pelvis'], ['ls', 'Lupperarm'], ['rs', 'Rupperarm'], ['lh', 'Lforearm'], ['rh', 'Rforearm'], ['lt', 'Lthigh'], ['rt', 'Rthigh'], ['lc', 'Lcalf'], ['rc', 'Rcalf'], ['lf', 'Lfoot'], ['rf', 'Rfoot']]) { bone[name] = b[key] || b.pelvis; at[name] = new THREE.Vector3(); }
    hero.root.traverse((node) => {
      if (!node.isMesh) return;
      node.castShadow = true; node.frustumCulled = false;
      for (const material of [].concat(node.material)) {
        if (/body/i.test(material.name)) material.color.setRGB(0.42, 0.29, 0.2);
        duneRim(material, air); material.needsUpdate = true;
      }
    });
    // The loader puts a flat light inside each person; the desert lights the traveller instead.
    const flat = []; hero.root.traverse((node) => { if (node.isAmbientLight) flat.push(node); }); for (const light of flat) light.removeFromParent();
    const pictures = duneWeave(THREE, 0);
    const wool = duneRim(new THREE.MeshStandardMaterial({ color: '#3d2416', roughness: 0.95, side: THREE.DoubleSide, map: pictures.map || null }), air);
    // A hood: a shell round the head, open at the face, drawn to a soft point behind.
    const hoodShape = new THREE.SphereGeometry(0.145, 22, 16, Math.PI * 0.5 + 0.92, Math.PI * 2 - 1.84, 0, Math.PI * 0.74);
    const p = hoodShape.getAttribute('position');
    for (let i = 0; i < p.count; i += 1) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), back = duneStep(0.02, -0.14, z), fold = 1 + (duneNoise(x * 40, y * 40 + z * 31) - 0.5) * 0.11;
      p.setXYZ(i, x * 0.93 * fold, y * (y > 0 ? 1.08 : 1.25) * fold - back * 0.02, z * 1.06 * fold - back * 0.05);
    }
    hoodShape.computeVertexNormals();
    const mantleShape = new THREE.LatheGeometry([[0.1, 0.12], [0.15, 0.07], [0.235, 0.0], [0.27, -0.11], [0.265, -0.2]].map((q) => new THREE.Vector2(...q)), 40);
    const m = mantleShape.getAttribute('position');
    for (let i = 0; i < m.count; i += 1) {
      const x = m.getX(i), y = m.getY(i), z = m.getZ(i), a = Math.atan2(x, z), fold = 1 + 0.09 * Math.sin(a * 11) * duneStep(0.08, -0.2, y) + (duneNoise(a * 9, y * 20) - 0.5) * 0.12;
      m.setXYZ(i, x * fold, y - (y < -0.15 ? duneNoise(a * 7, 2) * 0.09 : 0), z * fold * 0.72);
    }
    mantleShape.computeVertexNormals();
    const hood = new THREE.Mesh(hoodShape, wool), mantle = new THREE.Mesh(mantleShape, wool);
    hood.castShadow = mantle.castShadow = true;
    world.add(hood, mantle); extras.push(hood, mantle, wool, hoodShape, mantleShape);
    const capePin = (t, out) => {
      const side = t * 2 - 1, wide = 0.235;
      out.copy(where('neck')).addScaledVector(frameOf.side, side * wide).addScaledVector(frameOf.forward, -0.155 + side * side * 0.085).addScaledVector(frameOf.up, 0.03 - side * side * 0.1);
    };
    cape = clothSheet(THREE, { parent: world, width: 0.47, hem: 1.25, length: 1.36, cols: 15, rows: 20, colour: '#4a2414', ragged: 1, pin: capePin });
    scarf = clothSheet(THREE, { parent: world, width: 0.19, hem: 0.15, length: 1.7, cols: 4, rows: 22, colour: '#b8461c', ragged: 0.6, pin: (t, out) => out.copy(where('neck')).addScaledVector(frameOf.side, 0.07 + t * 0.14).addScaledVector(frameOf.forward, -0.12).addScaledVector(frameOf.up, 0.1 - t * 0.02) });
    for (const sheet of [cape, scarf]) duneRim(sheet.mesh.material, air);
    for (let i = 0; i < 9; i += 1) colliders.push({ a: [0, 0, 0], b: [0, 0, 0], r: 0.1 });
    extras.hood = hood; extras.mantle = mantle;
  };
  const capsule = (i, a, b, r, back = 0) => { where(a).addScaledVector(frameOf.forward, back).toArray(colliders[i].a); where(b).addScaledVector(frameOf.forward, back).toArray(colliders[i].b); colliders[i].r = r; };
  const windNow = [0, 0, 0];
  function dress(dt) {
    hero.root.updateMatrixWorld(true);
    const heading = hero.state.heading;
    frameOf.forward.set(Math.sin(heading), 0, Math.cos(heading)); frameOf.side.set(Math.cos(heading), 0, -Math.sin(heading));
    where('neck'); where('pelvis');
    const lean = duneClamp((at.neck.x - at.pelvis.x) * frameOf.forward.x + (at.neck.z - at.pelvis.z) * frameOf.forward.z, -0.3, 0.4);
    extras.hood.position.copy(where('head')).addScaledVector(frameOf.up, 0.075).addScaledVector(frameOf.forward, -0.005);
    extras.hood.rotation.set(lean * 0.5, heading, 0, 'YXZ');
    extras.mantle.position.copy(where('neck')).addScaledVector(frameOf.up, -0.025).addScaledVector(frameOf.forward, -0.03);
    extras.mantle.rotation.set(lean * 0.8, heading, 0, 'YXZ');
    capsule(0, 'pelvis', 'neck', 0.175, -0.015); capsule(1, 'lt', 'lc', 0.12); capsule(2, 'rt', 'rc', 0.12); capsule(3, 'lc', 'lf', 0.09); capsule(4, 'rc', 'rf', 0.09); capsule(5, 'ls', 'rs', 0.14); capsule(6, 'ls', 'lh', 0.08); capsule(7, 'rs', 'rh', 0.08); capsule(8, 'head', 'head', 0.16);
    const gust = 1 + 0.45 * Math.sin(state.seconds * 0.83) + 0.3 * Math.sin(state.seconds * 2.17);
    windNow[0] = DUNE_WIND[0] * 3.6 * gust; windNow[1] = 0.25 * gust; windNow[2] = DUNE_WIND[1] * 3.6 * gust;
    const here = hero.root.position, e = 0.6;
    Object.assign(slope, { x: here.x, z: here.z, y: floorAt(here.x, here.z), dx: (floorAt(here.x + e, here.z) - floorAt(here.x - e, here.z)) / (2 * e), dz: (floorAt(here.x, here.z + e) - floorAt(here.x, here.z - e)) / (2 * e) });
    const options = { wind: windNow, colliders, floor: under };
    cape.update(dt, options);
    // The light scarf rides higher on the same wind.
    scarf.update(dt, { ...options, wind: [windNow[0] * 1.5, 1.9 * gust, windNow[2] * 1.5] });
  }

  const loading = (async () => {
    screen?.card(title, 'Gathering the traveller\u2026');
    const [pack, person] = await Promise.all([motions || loadMotions(motionsBase ? { base: motionsBase } : {}), human(THREE, { GLTFLoader, FBXLoader, TGALoader }, who, { moves: [], high: 1.8, base: peopleBase, look: 'classic' })]);
    if (gone) return;
    person.root.position.set(course.start.x, floorAt(course.start.x, course.start.z), course.start.z);
    world.add(person.root);
    hero = motionController(THREE, person, fitMotions(THREE, person, pack), { ground: floorAt, keys: false, paces: { walk: 1.55, run: 3.9, sprint: 5.2 }, blocked: (x, z) => Math.hypot(x, z - 120) > 190 });
    wear(); start();
    state.phase = 'title';
    await warmUp(renderer, scene, camera);
  })();

  const target = () => markers.find((m) => !m.stone.lit)?.stone || course.gate;
  const feet = { lf: false, rf: false };
  const film = (dt) => {
    const pos = hero.root.position, heading = hero.state.heading;
    let fov = 50, stiff = 7;
    if (state.phase === 'title') {
      // A slow pass round the traveller while the title stands.
      const a = 2.55 + Math.sin(state.seconds * 0.09) * 0.35 + heading;
      want.set(pos.x + Math.sin(a) * 4.8, pos.y + 1.25, pos.z + Math.cos(a) * 4.8);
      look.set(pos.x, pos.y + 1.3, pos.z); fov = 46; stiff = 0;
    } else if (state.phase === 'done') {
      state.done += dt;
      const a = Math.PI + state.done * 0.11;
      want.set(course.gate.x + Math.sin(a) * (17 + state.done), gateBase + 3 + Math.min(9, state.done * 0.6), course.gate.z + Math.cos(a) * (17 + state.done));
      look.set(course.gate.x, gateBase + 8, course.gate.z); fov = 55; stiff = 1.2;
    } else if (state.view === 'film') {
      view.shotTime += dt;
      if (view.shotTime > 7) { view.shotTime = 0; view.shot = (view.shot + 1) % 3; view.placed = false; }
      const [turn, back, rise, up, wide] = [[0.42, 3.4, 0.55, 1.15, 40], [-1.45, 6.5, 1.3, 1.0, 38], [0.08, 11, 4.2, 0.6, 46]][view.shot];
      const a = view.yaw + Math.PI + turn;
      want.set(pos.x + Math.sin(a) * back, pos.y + rise, pos.z + Math.cos(a) * back);
      look.set(pos.x, pos.y + up, pos.z); fov = wide; stiff = 5;
    } else {
      const sin = Math.sin(view.yaw), cos = Math.cos(view.yaw), back = 4.5;
      // A little to the right of the shoulder, so the way ahead stays open.
      want.set(pos.x - sin * back - cos * 0.55, pos.y + 1.7 + view.tilt * 3, pos.z - cos * back + sin * 0.55);
      look.set(pos.x + sin * 4 - cos * 0.45, pos.y + 1.28 - view.tilt * 2, pos.z + cos * 4 + sin * 0.45);
    }
    want.y = Math.max(want.y, floorAt(want.x, want.z) + 0.55);
    if (!view.placed || !stiff) { camAt.copy(want); camLook.copy(look); view.placed = true; }
    else { camAt.lerp(want, 1 - Math.exp(-dt * stiff)); camLook.lerp(look, 1 - Math.exp(-dt * stiff * 1.7)); camAt.y = Math.max(camAt.y, floorAt(camAt.x, camAt.z) + 0.45); }
    camera.position.copy(camAt); camera.lookAt(camLook);
    // A tall phone screen needs a wider view.
    fov *= camera.aspect < 1 ? 1.3 : 1;
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3 || 1); camera.updateProjectionMatrix(); }
  };

  const update = (dt = 1 / 60, given) => {
    if (gone) return state;
    dt = duneClamp(dt, 0, 0.05);
    state.seconds += dt; skyUniforms.time.value = state.seconds;
    if (!hero) { camera.position.set(0, floorAt(0, -6) + 3, -6); camera.lookAt(0, floorAt(0, 10) + 2, 10); return state; }
    if (given && state.phase === 'title') state.phase = 'walk';
    const keys = held.keys, key = (...codes) => codes.some((c) => keys.has(c));
    const input = given || {
      forward: (key('KeyW', 'ArrowUp') ? 1 : 0) - (key('KeyS', 'ArrowDown') ? 1 : 0) + (held.stick ? held.stick[1] : 0),
      side: (key('KeyD', 'ArrowRight') ? 1 : 0) - (key('KeyA', 'ArrowLeft') ? 1 : 0) + (held.stick ? held.stick[0] : 0),
      run: state.run || key('ShiftLeft', 'ShiftRight'),
    };
    const walking = state.phase === 'walk', forward = walking ? duneClamp(input.forward || 0, -1, 1) : 0, side = walking ? duneClamp(input.side || 0, -1, 1) : 0;
    view.yaw -= held.turn; view.tilt = duneClamp(view.tilt + held.tilt, -0.35, 0.6); held.turn = 0; held.tilt = 0;
    hero.state.yaw = view.yaw;
    hero.update(dt, { forward, side, walk: !input.run, sprint: false });
    // The camera swings round behind the way being walked; walking back toward it is left alone.
    if (hero.state.speed > 0.3 && forward >= 0) view.yaw += Math.atan2(Math.sin(hero.state.heading - view.yaw), Math.cos(hero.state.heading - view.yaw)) * (1 - Math.exp(-dt * (side ? 1.3 : 0.6)));
    if (walking) state.time += dt;
    dress(dt);
    // A foot that comes down leaves its print.
    for (const foot of ['lf', 'rf']) {
      const p = where(foot), low = p.y - floorAt(p.x, p.z) < 0.135;
      if (low && !feet[foot] && hero.state.speed > 0.3) {
        tracks.stamp(p.x + frameOf.forward.x * 0.07, p.z + frameOf.forward.z * 0.07, hero.state.heading);
        wind?.step('ground');
      }
      feet[foot] = low;
    }
    tracks.update(dt);
    for (const m of markers) {
      // Far banners hang as they are: too small to see them move.
      if (Math.hypot(m.stone.x - camera.position.x, m.stone.z - camera.position.z) < 90 || !m.banner.sim.started) m.banner.update(dt, { wind: windNow });
      m.ember.rotation.y += dt; m.ember.position.y = 2.8 + Math.sin(state.seconds * 1.6) * 0.07;
      if (walking && !m.stone.lit && Math.hypot(hero.root.position.x - m.stone.x, hero.root.position.z - m.stone.z) < 3) {
        m.stone.lit = true; state.lit += 1; chime?.play();
        m.ember.material.color.setRGB(5, 2.6, 0.8);
      }
      m.beam.material.opacity += ((m.stone.lit ? 0.16 : 0) - m.beam.material.opacity) * Math.min(1, dt * 2);
    }
    const goal = target();
    state.distance = Math.hypot(goal.x - hero.root.position.x, goal.z - hero.root.position.z);
    state.objective = state.phase === 'done' ? '' : state.lit < state.stones ? 'Wake the waystones' : 'Pass through the far gate';
    doorway.material.uniforms.power.value += ((state.lit === state.stones ? 0.5 : 0.1) - doorway.material.uniforms.power.value) * Math.min(1, dt);
    if (walking && state.lit === state.stones && Math.hypot(hero.root.position.x - course.gate.x, hero.root.position.z - course.gate.z) < 4.5) { state.phase = 'done'; state.done = 0; chime?.play([392, 523, 659, 784, 1047]); }
    film(dt);
    camera.getWorldDirection(ahead);
    drift.update(dt, camera.position, ahead, 1 + 0.4 * Math.sin(state.seconds * 0.83));
    sun.target.position.copy(hero.root.position); sun.position.copy(hero.root.position).addScaledVector(sunWay, 45); sun.target.updateMatrixWorld();
    wind?.update({ speed: 24 + 9 * Math.sin(state.seconds * 0.83) + hero.state.speed * 2 });
    const bearing = Math.atan2(goal.x - hero.root.position.x, goal.z - hero.root.position.z) - view.yaw;
    if (screen) {
      if (state.phase === 'title') screen.card(title, 'Four waystones sleep in the sand. Wake them and cross the gate.', 'Press any key or tap to set out  \u00B7  WASD / arrows walk  \u00B7  Shift run  \u00B7  drag to look  \u00B7  C camera');
      else if (state.phase === 'done' && state.done > 2) screen.card('CROSSED', `You reached the gate in ${Math.floor(state.time / 60)}:${String(Math.floor(state.time % 60)).padStart(2, '0')}.`, 'Press R to walk again');
      else screen.card('', '');
      // A positive turn on screen is to the right, the other way from a heading.
      screen.draw(state, -Math.atan2(Math.sin(bearing), Math.cos(bearing)));
    }
    return state;
  };

  let size = '';
  const sunPoint = new THREE.Vector3(), sized = new THREE.Vector2();
  // Slower cards draw fewer pixels.
  let stamp = 0, spent = 0, drawn = 0, level = Math.min(kept.ratio, 1.25);
  return {
    state, course, group: world,
    get ready() { return loading; },
    get person() { return hero?.person || null; },
    update,
    restart,
    render(dt = 1 / 60) {
      if (gone) return;
      renderer.getSize(sized);
      const key = `${sized.x}x${sized.y}x${level}`;
      if (key !== size) { size = key; camera.aspect = sized.x / Math.max(1, sized.y); camera.updateProjectionMatrix(); renderer.setPixelRatio(level); frame.composer?.setPixelRatio(level); frame.setSize(sized.x, sized.y); }
      const now = globalThis.performance.now(), took = now - stamp; stamp = now;
      if (took < 250) { spent += took; drawn += 1; }
      if (spent > 2000) { const each = spent / drawn; spent = 0; drawn = 0; if (each > 30 && level > 0.6) level = Math.max(0.6, level - 0.15); else if (each < 17 && level < Math.min(kept.ratio, 1.25)) level = Math.min(kept.ratio, 1.25, level + 0.1); }
      if (rays) {
        camera.updateMatrixWorld();
        sunPoint.copy(sunWay).multiplyScalar(1000).add(camera.position).project(camera);
        const facing = camera.getWorldDirection(v1).dot(sunWay);
        rays.uniforms.sun.value.set(sunPoint.x * 0.5 + 0.5, sunPoint.y * 0.5 + 0.5);
        rays.uniforms.strength.value = duneStep(0.25, 0.8, facing);
        rays.enabled = facing > 0.25;
      }
      frame.render(dt);
    },
    dispose() {
      if (gone) return;
      gone = true;
      globalThis.removeEventListener?.('keydown', down); globalThis.removeEventListener?.('keyup', up); globalThis.removeEventListener?.('blur', blur);
      screen?.dispose(); wind?.dispose(); chime?.dispose(); release(); frame.dispose(); rays?.material?.dispose?.();
      ground.dispose(); ruins.dispose(); tracks.dispose(); drift.dispose(); sandMaterial.dispose(); poleMaterial.dispose(); skyMaterial.dispose(); dome.geometry.dispose(); environment?.dispose(); sun.shadow.map?.dispose(); doorway.geometry.dispose(); doorway.material.dispose();
      for (const thing of [...pieces, ...extras]) thing.dispose?.();
      for (const m of markers) m.banner.dispose();
      cape?.dispose(); scarf?.dispose(); hero?.dispose();
      scene.remove(world); Object.assign(scene, { fog: kept.fog, background: kept.background, environment: kept.environment });
      renderer.shadowMap.enabled = kept.shadows; renderer.shadowMap.type = kept.type; renderer.setPixelRatio(kept.ratio);
      camera.near = kept.near; camera.far = kept.far; camera.fov = kept.fov; camera.updateProjectionMatrix();
    },
  };
}

export { duneJourney, clothSheet };
// For tests only: not part of what an app imports.
export { duneHeight, duneLookup, duneShade, duneCourse, duneProfile, clothNew, clothStep, clothHang };
