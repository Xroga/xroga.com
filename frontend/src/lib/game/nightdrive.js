/**
 * A rainy night race on a mountain road: a winding, climbing, banked circuit with rock cuttings and a drop on the
 * other side, wet asphalt that mirrors every lamp, rain, spray, headlight beams in mist, pine forest and far ridges.
 * const game = nightDrive(THREE, { renderer, scene, camera, parent, EffectComposer, RenderPass, UnrealBloomPass,
 * ShaderPass, GLTFLoader }); each frame game.update(dt); game.render(). Keys, touch, rivals, laps, HUD and sound are
 * inside. update(dt, input) with { throttle: -1..1, steer: -1..1 (right is positive), brake, handbrake } drives it
 * from outside instead. With GLTFLoader the cars are finished models; the hero car is "Car Concept" (CC BY 4.0).
 */
import { carFleet } from './garage.js';
import { supercar, SUPERCARS } from './supercar.js';
import { realCar, CAR_CREDIT } from './real.js';
import { cinematicFrame } from './effects.js';
import { sceneReflections } from './fidelity.js';
import { soundscape } from './sonic.js';
import { warmUp, keepContext } from './trail.js';

const NIGHT_HERO = 'https://cdn.jsdelivr.net/gh/KhronosGroup/glTF-Sample-Assets@main/Models/CarConcept/glTF-Binary/CarConcept.glb?night';
const NIGHT_HALF = 6.4;
const NIGHT_RAIL = NIGHT_HALF + 0.75;
const NIGHT_LAMPS = 10;
const NIGHT_FOG = [0.017, 0.025, 0.032];
const NIGHT_DENSITY = 0.0062;

const nightRandom = (seed = 1) => { let s = (Math.abs(Math.floor(seed)) * 9301 + 49297) % 2147483647 || 1; return () => (s = (s * 48271) % 2147483647) / 2147483647; };
const nightClamp = (v, a, b) => Math.max(a, Math.min(b, v));
const nightSmooth = (a, b, t) => { const k = nightClamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
const nightHash = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
function nightNoise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (nightHash(i, j) * (1 - u) + nightHash(i + 1, j) * u) * (1 - v) + (nightHash(i, j + 1) * (1 - u) + nightHash(i + 1, j + 1) * u) * v;
}
const nightRidged = (x, y) => (1 - Math.abs(nightNoise(x, y) * 2 - 1)) * 0.6 + (1 - Math.abs(nightNoise(x * 2.7, y * 2.7) * 2 - 1)) * 0.28 + nightNoise(x * 7.1, y * 7.1) * 0.12;

/* The circuit: a loop that bends, climbs and banks, as samples about two metres apart. */
function nightCourse(seed = 1, length = 2200) {
  const random = nightRandom(seed), r = length / (Math.PI * 2);
  const waves = [[2, 0.1], [3, 0.11], [5, 0.07], [8, 0.022]].map(([n, high]) => [n, high * (0.65 + random() * 0.7), random() * Math.PI * 2]);
  const hills = [[1, 13], [2, 7], [3, 3.5]].map(([n, high]) => [n, high * (0.6 + random() * 0.6), random() * Math.PI * 2]);
  const count = Math.round(length / 2);
  const raw = Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2, far = r * waves.reduce((sum, [n, high, at]) => sum + high * Math.sin(n * a + at), 1);
    return { x: Math.cos(a) * far, z: Math.sin(a) * far, y: hills.reduce((sum, [n, high, at]) => sum + high * Math.sin(n * a + at), 0) };
  });
  let gone = 0;
  const samples = raw.map((p, i) => {
    const before = raw[(i + count - 1) % count], after = raw[(i + 1) % count], m = Math.hypot(after.x - before.x, after.z - before.z) || 1;
    const s = gone;
    gone += Math.hypot(after.x - p.x, after.z - p.z);
    return { ...p, s, tx: (after.x - before.x) / m, tz: (after.z - before.z) / m, slope: (after.y - before.y) / m, turn: 0, bank: 0 };
  });
  const turns = samples.map((p, i) => {
    const q = samples[(i + 1) % count];
    return Math.atan2(Math.sin(Math.atan2(q.tx, q.tz) - Math.atan2(p.tx, p.tz)), Math.cos(Math.atan2(q.tx, q.tz) - Math.atan2(p.tx, p.tz))) / (Math.hypot(q.x - p.x, q.z - p.z) || 1);
  });
  samples.forEach((p, i) => {
    let sum = 0;
    for (let k = -8; k <= 8; k += 1) sum += turns[(i + k + count) % count];
    p.turn = sum / 17;
    // Left bends (positive) raise the right edge: height changes by bank per metre to the left.
    p.bank = nightClamp(-p.turn * 3.2, -0.085, 0.085);
  });
  return { samples, length: gone, count, seed };
}

/* The road at a distance along it: position, heading, slope, bend and bank, blended between samples. */
function nightSpot(course, s, u = 0, out = {}) {
  const { samples, count, length } = course;
  const at = ((s % length) + length) % length;
  let i = Math.min(count - 1, Math.floor((at / length) * count));
  while (i > 0 && samples[i].s > at) i -= 1;
  while (i < count - 1 && samples[i + 1].s <= at) i += 1;
  const a = samples[i], b = samples[(i + 1) % count], step = ((i + 1 < count ? b.s : length) - a.s) || 1, k = (at - a.s) / step;
  const mix = (p, q) => p + (q - p) * k;
  let tx = mix(a.tx, b.tx), tz = mix(a.tz, b.tz);
  const m = Math.hypot(tx, tz) || 1; tx /= m; tz /= m;
  out.i = i; out.tx = tx; out.tz = tz; out.turn = mix(a.turn, b.turn); out.bank = mix(a.bank, b.bank); out.slope = mix(a.slope, b.slope);
  out.heading = Math.atan2(tx, tz);
  out.x = mix(a.x, b.x) + tz * u; out.z = mix(a.z, b.z) - tx * u; out.y = mix(a.y, b.y) + out.bank * u;
  return out;
}

function nightCar(more = {}) { return { s: 0, u: 0, a: 0, v: 0, w: 0, steer: 0, hit: 0, drift: 0, top: 78, power: 17, grip: 17, lap: 0, ...more }; }

/* One step of a car in the road's own coordinates: s along it, u to the left, a its heading against the road's. */
function nightStep(car, input, course, dt = 1 / 60) {
  dt = nightClamp(dt, 0, 0.05);
  const here = nightSpot(course, car.s);
  const { throttle = 0, steer = 0, brake = false, handbrake = false } = input;
  const speed = Math.abs(car.v);
  if (brake || (throttle < 0 && car.v > 0.5)) car.v -= Math.min(Math.max(0, car.v), (brake ? 30 : 30 * -throttle) * dt);
  else if (throttle >= 0) car.v += throttle * car.power * Math.max(0, 1 - (car.v / car.top) ** 2) * dt;
  else car.v = Math.max(-9, car.v + throttle * 8 * dt);
  car.v -= (car.v * 0.035 + Math.sign(car.v) * (throttle ? 0.2 : 1.6) * Math.min(1, speed)) * dt;
  car.v -= here.slope * 6 * dt;
  car.steer += nightClamp(steer - car.steer, -dt * 4.5, dt * 4.5);
  const hold = car.grip + Math.max(0, -here.bank * car.steer * -1) * 30;
  const most = Math.min(speed / 7, hold / Math.max(speed, 1), 1.9) * (handbrake ? 1.5 : 1);
  const yaw = -car.steer * most * (car.v < 0 ? -1 : 1);
  // The back steps out under the handbrake and comes back by itself.
  car.w += (handbrake ? car.steer * speed * 0.55 : 0) * dt;
  car.w *= Math.exp(-dt * (handbrake ? 1 : 3.2));
  if (handbrake) car.v *= Math.exp(-dt * 0.35);
  const ahead = (car.v * Math.cos(car.a) - car.w * Math.sin(car.a)) / Math.max(0.4, 1 - car.u * here.turn);
  car.a += (yaw - here.turn * ahead) * dt;
  // Hands off the wheel, the car settles back along the road.
  if (Math.abs(steer) < 0.05 && !handbrake) car.a *= Math.exp(-dt * 1.6);
  car.a = Math.atan2(Math.sin(car.a), Math.cos(car.a));
  car.s += ahead * dt;
  car.u += (car.v * Math.sin(car.a) + car.w * Math.cos(car.a)) * dt;
  car.hit = 0;
  const limit = NIGHT_RAIL - 1.05;
  if (Math.abs(car.u) > limit) {
    const side = Math.sign(car.u), into = Math.max(0, (car.v * Math.sin(car.a) + car.w) * side);
    car.u = side * limit;
    if (car.a * side > 0) car.a *= into > 4 ? -0.25 : 0;
    car.w = 0; car.v *= 1 - Math.min(0.25, into * 0.012); car.hit = into;
  }
  car.drift = Math.abs(car.w) + Math.max(0, Math.abs(car.steer) * speed - 22) * 0.12;
  if (car.s >= course.length) { car.s -= course.length; car.lap += 1; }
  else if (car.s < 0) { car.s += course.length; car.lap -= 1; }
  return car;
}

/* How a rival drives: a line that cuts bends, a speed the next bend allows, and room for the car ahead. */
function nightRival(car, course, others = [], skill = 0.9) {
  let sharp = 0;
  const spot = {};
  for (let d = 0; d < 110; d += 8) sharp = Math.max(sharp, Math.abs(nightSpot(course, car.s + d, 0, spot).turn) * (1 - d / 260));
  const want = Math.min(car.top, Math.sqrt((car.grip * 0.82 * skill) / Math.max(sharp, 0.0008)));
  let lane = nightClamp(nightSpot(course, car.s + 28, 0, spot).turn * 190, -1, 1) * 3 + (car.lane || 0);
  for (const other of others) {
    if (other === car) continue;
    let gap = other.s - car.s;
    if (gap > course.length / 2) gap -= course.length; else if (gap < -course.length / 2) gap += course.length;
    if (gap > -4 && gap < 22 && Math.abs(other.u - lane) < 2.4) lane = other.u > 0 ? other.u - 3 : other.u + 3;
  }
  lane = nightClamp(lane, -4.8, 4.8);
  const turn = nightSpot(course, car.s, 0, spot).turn;
  const aim = Math.atan2(lane - car.u, 10 + Math.abs(car.v) * 0.55);
  const yaw = turn * car.v + (aim - car.a) * 2.6;
  const most = Math.min(Math.abs(car.v) / 7, car.grip / Math.max(Math.abs(car.v), 1), 1.9) || 0.2;
  return { steer: nightClamp(-yaw / most, -1, 1), throttle: car.v < want ? 1 : car.v > want + 5 ? -0.6 : 0.1, brake: false, handbrake: false };
}

/* How far round the race a car is, in metres. */
const nightProgress = (car, course) => car.lap * course.length + car.s;

function nightPicture(THREE, w, h, paint, colour = true) {
  const c = Object.assign(globalThis.document.createElement('canvas'), { width: w, height: h });
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* A flat sheet of heights turned into a surface that lights as bumps. */
function nightBumps(THREE, size, height, strength) {
  return nightPicture(THREE, size, size, (g) => {
    const made = g.createImageData(size, size);
    for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) {
      const dx = (height((x + 1) % size, y) - height((x + size - 1) % size, y)) * strength, dy = (height(x, (y + 1) % size) - height(x, (y + size - 1) % size)) * strength;
      const m = Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
      made.data[i] = 128 - (dx / m) * 127; made.data[i + 1] = 128 + (dy / m) * 127; made.data[i + 2] = 128 + (1 / m) * 127; made.data[i + 3] = 255;
    }
    g.putImageData(made, 0, 0);
  }, false);
}

const NIGHT_COMMON = `
float sq(float x) { return x * x; }
float nHash(vec2 p) { vec3 h = fract(mod(p.xyx, 289.0) * 0.1031); h += dot(h, h.yzx + 33.33); return fract((h.x + h.y) * h.z); }
float nNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(nHash(i), nHash(i + vec2(1, 0)), f.x), mix(nHash(i + vec2(0, 1)), nHash(i + vec2(1, 1)), f.x), f.y); }
`;

const NIGHT_ROAD_VERTEX = `
attribute vec2 road; uniform mat4 mirrorMatrix; varying vec2 vRoad; varying vec3 vWorld; varying vec3 vNormalW; varying vec4 vMirror;
void main() { vRoad = road; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; vNormalW = normalize(mat3(modelMatrix) * normal);
  vMirror = mirrorMatrix * w; gl_Position = projectionMatrix * viewMatrix * w; }`;

const NIGHT_ROAD_FRAGMENT = `${NIGHT_COMMON}
uniform sampler2D mirror; uniform float mirrorOn, time, wet, half_; uniform vec3 fogColour; uniform float fogDensity;
uniform vec3 lamps[${NIGHT_LAMPS}]; uniform vec4 cars[6]; uniform vec2 ways[6];
varying vec2 vRoad; varying vec3 vWorld; varying vec3 vNormalW; varying vec4 vMirror;
/* Rings where drops land: each cell of the ground gets a drop now and then. */
vec2 ripple(vec2 p, float t) {
  vec2 cell = floor(p); float h = nHash(cell);
  vec2 d = vec2(nHash(cell + 7.1), nHash(cell + 3.7)) * 0.3 + 0.35 - fract(p);
  float age = fract(t * (0.9 + h * 0.6) + h * 9.0), r = length(d), ring = r - age * 0.36;
  float wave = sin(ring * 60.0) * smoothstep(-0.1, -0.01, ring) * smoothstep(0.06, 0.0, ring) * (1.0 - age);
  return d / max(r, 0.001) * wave;
}
void main() {
  float u = vRoad.x, s = vRoad.y, au = abs(u);
  float dist = distance(cameraPosition, vWorld), near = 1.0 - smoothstep(25.0, 90.0, dist);
  float tracks = exp(-sq((au - 1.9) / 0.42)) + exp(-sq((au - 4.6) / 0.42));
  float pool = nNoise(vec2(u * 0.55, s * 0.085)) * 0.65 + nNoise(vec2(u * 1.7, s * 0.31)) * 0.35;
  float puddle = smoothstep(0.52, 0.66, pool + tracks * 0.1 + smoothstep(half_ - 1.4, half_, au) * 0.12) * wet;
  float grain = mix(0.5, nNoise(vec2(u, s) * 23.0), 1.0 - smoothstep(12.0, 40.0, dist)), coarse = nNoise(vec2(u, s) * 6.0);
  /* Paint: two edge lines, a double line down the middle and lane dashes, worn at the edges. */
  float aa = max(fwidth(u), 0.01);
  float line = 1.0 - smoothstep(0.075, 0.075 + aa, abs(au - (half_ - 0.45)));
  line = max(line, 1.0 - smoothstep(0.06, 0.06 + aa, abs(au - 0.14)));
  line = max(line, (1.0 - smoothstep(0.06, 0.06 + aa, abs(au - 3.25))) * step(fract(s / 9.0), 0.42));
  line *= 0.62 + 0.38 * smoothstep(0.25, 0.75, coarse + grain * 0.4);
  vec3 albedo = vec3(0.016, 0.018, 0.021) * (0.55 + grain * 0.75 + coarse * 0.35);
  albedo = mix(albedo, au < 0.4 ? vec3(0.34, 0.22, 0.03) : vec3(0.36, 0.38, 0.38), line);
  vec2 bump = (vec2(nNoise(vec2(u, s) * 14.0 + 3.0), nNoise(vec2(u, s) * 14.0 + 11.0)) - 0.5) * (1.0 - puddle * 0.94) * 0.38 * near;
  bump += (vec2(nNoise(vec2(u, s) * 2.3 + 5.0), nNoise(vec2(u, s) * 2.3 + 17.0)) - 0.5) * (0.05 - puddle * 0.035);
  if (dist < 45.0 && wet > 0.0) bump += (ripple(vec2(u, s) * 1.5, time) + ripple(vec2(u, s) * 2.3 + 31.0, time * 1.13)) * 0.14 * (0.2 + puddle) * (1.0 - smoothstep(20.0, 45.0, dist));
  vec3 n = normalize(vNormalW + vec3(bump.x, 0.0, bump.y) * 0.55);
  vec3 view = normalize(cameraPosition - vWorld);
  float gloss = max(puddle, wet * 0.4);
  float shade = 1.0, spec = mix(60.0, 900.0, gloss);
  vec3 light = vec3(0.16, 0.22, 0.32) * (0.6 + 0.4 * n.y), shine = vec3(0.0);
  for (int i = 0; i < ${NIGHT_LAMPS}; i++) {
    vec3 to = lamps[i] - vWorld; float d2 = dot(to, to); vec3 l = to * inversesqrt(d2);
    float fall = 75.0 / (20.0 + d2) * smoothstep(1600.0, 400.0, d2);
    light += vec3(1.0, 0.56, 0.2) * fall * max(dot(n, l), 0.0) * 1.5;
    shine += vec3(1.0, 0.6, 0.25) * pow(max(dot(n, normalize(l + view)), 0.0), spec) * fall * gloss * 5.0;
  }
  for (int i = 0; i < 6; i++) {
    if (cars[i].w <= 0.0) continue;
    vec2 d = vWorld.xz - cars[i].xz, way = ways[i];
    float along = dot(d, way), side = dot(d, vec2(way.y, -way.x));
    float beam = smoothstep(2.0, 4.5, along) * exp(-max(along, 0.0) / 17.0) * exp(-sq((abs(side) - 0.55) / (0.45 + max(along, 0.0) * 0.11)));
    light += vec3(0.72, 0.84, 1.0) * beam * 4.5 * cars[i].w;
    float back = exp(-sq((along + 3.6) / 2.1)) * exp(-sq(side / 1.3));
    shine += vec3(1.0, 0.025, 0.008) * back * (0.12 + pow(max(grain, 0.0), 6.0) * 0.9) * cars[i].w;
    shade *= 1.0 - 0.85 * exp(-sq(sq(along / 2.5)) * sq(along / 2.5) - sq(sq(side / 1.15)));
  }
  vec3 colour = albedo * light * (1.0 - puddle * 0.55) * shade + shine * shade;
  float facing = clamp(dot(n, view), 0.0, 1.0);
  float fresnel = 0.035 + 0.965 * pow(1.0 - facing, 4.0);
  float strength = fresnel * mix(0.5, 1.0, gloss) * (1.0 - line * 0.5);
  vec3 seen = fogColour * 1.6;
  if (mirrorOn > 0.5 && vMirror.w > 0.0) {
    vec2 at = vMirror.xy / vMirror.w + bump * vec2(0.022, 0.05);
    float blur = mix(2.2, 0.3, gloss) + (1.0 - near) * 0.4;
    /* Rough wet ground drags every light down into a streak. */
    float long_ = mix(0.07, 0.005, puddle);
    vec3 sum = vec3(0.0); float total = 0.0;
    for (int i = 0; i < 7; i++) {
      float k = (float(i) - 3.0 + nHash(gl_FragCoord.xy) - 0.5) / 3.0, w = 1.0 - abs(k) * 0.72;
      sum += textureLod(mirror, clamp(at + vec2((coarse - 0.5) * 0.004, k * long_), vec2(0.002), vec2(0.998)), blur).rgb * w; total += w;
    }
    seen = sum / total;
  }
  colour += seen * strength * 1.8 * (0.35 + 0.65 * shade);
  float fog = 1.0 - exp(-pow(dist * fogDensity, 1.5));
  gl_FragColor = vec4(mix(colour, fogColour, fog), 1.0);
}`;

/* The road as a strip of triangles that follows the circuit, banked, carrying (metres left, metres along). */
function nightRibbon(THREE, course, columns, place, from = 0, to = course.count) {
  const position = [], uv = [], road = [], index = [], n = columns.length;
  for (let i = from; i <= to; i += 1) {
    const p = course.samples[i % course.count], s = i >= course.count ? course.length + course.samples[i % course.count].s : p.s;
    columns.forEach((c, k) => {
      const [u, y, across = k / (n - 1)] = place(c, k, p, i % course.count, s);
      position.push(p.x + p.tz * u, y, p.z - p.tx * u); uv.push(across, s); road.push(u, s);
    });
    if (i < to) for (let k = 0; k < n - 1; k += 1) { const a = (i - from) * n + k, b = a + n; index.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('road', new THREE.Float32BufferAttribute(road, 2)); g.setIndex(index); g.computeVertexNormals();
  return g;
}

/* Which side of the road is rock at a sample, and how high: 1 left, -1 right. */
function nightCut(course, i) {
  const s = course.samples[i].s, k = nightNoise((s / course.length) * 14 + course.seed * 3.1, 0.5);
  const side = nightNoise((s / course.length) * 5 + course.seed, 7.5) > 0.5 ? 1 : -1;
  return { side, high: nightSmooth(0.36, 0.6, k) * (7 + nightNoise(s * 0.04, 2.5) * 9) };
}

/* Height of the land anywhere: under the road near it, cliffs or a fall beside it, rolling mountains far off. */
function nightLand(course) {
  const cell = 24, grid = new Map();
  course.samples.forEach((p, i) => {
    const key = `${Math.floor(p.x / cell)},${Math.floor(p.z / cell)}`;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(i);
  });
  const near = (x, z) => {
    const cx = Math.floor(x / cell), cz = Math.floor(z / cell);
    let best = -1, far = 1e12;
    for (let ring = 0; ring <= 4; ring += 1) {
      for (let i = -ring; i <= ring; i += 1) for (let j = -ring; j <= ring; j += 1) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
        for (const k of grid.get(`${cx + i},${cz + j}`) || []) { const p = course.samples[k], d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < far) { far = d; best = k; } }
      }
      if (best >= 0 && Math.sqrt(far) < ring * cell) break;
    }
    return { index: best, distance: Math.sqrt(far) };
  };
  const height = (x, z) => {
    const wild = nightRidged(x * 0.008 + 3, z * 0.008) * 34 - 20;
    const { index, distance } = near(x, z);
    if (index < 0) return wild;
    const p = course.samples[index], u = (x - p.x) * p.tz - (z - p.z) * p.tx, edge = NIGHT_HALF + 1.6;
    const under = p.y + p.bank * nightClamp(u, -edge, edge) - 0.3;
    if (distance <= edge) return under;
    const cut = nightCut(course, index), past = distance - edge;
    const up = cut.high > 0.5 && Math.sign(u) === cut.side;
    const rough = (nightNoise(x * 0.11, z * 0.11) - 0.5) * 3;
    const shape = up ? under + cut.high * nightSmooth(3, 6.5, past) + nightSmooth(5, 45, past) * 12 + rough * nightSmooth(4, 9, past)
      : under - nightSmooth(1.5, 30, past) * 11 + rough * nightSmooth(2, 8, past) + nightSmooth(45, 100, past) * 9;
    const far = nightSmooth(55, 100, distance);
    return shape * (1 - far) + wild * far;
  };
  return { near, height };
}

/* A conifer: a tapering trunk and whorls of drooping boughs, each a bent card of needles. */
function nightPine(THREE, seed, boughs = 1) {
  const random = nightRandom(seed), position = [], normal = [], uv = [], shade = [], index = [];
  const push = (p, n, u, v, c) => { position.push(...p); normal.push(...n); uv.push(u, v); shade.push(c, c, c); return position.length / 3 - 1; };
  const tiers = Math.round(15 * boughs), tall = 12;
  for (let t = 0; t < tiers; t += 1) {
    const k = t / tiers, y = 1.3 + k * (tall - 1.6), reach = (1 - k) ** 0.85 * 3.2 + 0.4, around = Math.max(4, Math.round((6 - k * 2) * boughs));
    for (let b = 0; b < around; b += 1) {
      const a = (b / around) * Math.PI * 2 + t * 1.9 + random() * 0.7, long = reach * (0.75 + random() * 0.45), wide = long * 0.5, drop = long * (0.28 + random() * 0.2);
      const dx = Math.cos(a), dz = Math.sin(a), sx = -dz, sz = dx, lift = y + (random() - 0.5) * 0.5, first = position.length / 3;
      for (let j = 0; j <= 2; j += 1) {
        const f = j / 2, out = 0.08 + f * long, dy = lift + Math.sin(f * 2.4) * long * 0.14 - f * f * drop, w = wide * (0.35 + Math.sin(f * 2.6 + 0.35) * 0.75);
        for (const side of [-1, 0, 1]) push([dx * out + sx * w * side, dy - Math.abs(side) * w * 0.28, dz * out + sz * w * side], [dx * 0.6 + sx * side * 0.4, 0.75, dz * 0.6 + sz * side * 0.4], f, (side + 1) / 2, 0.35 + f * 0.65);
      }
      for (let j = 0; j < 2; j += 1) for (let e = 0; e < 2; e += 1) { const q = first + j * 3 + e; index.push(q, q + 3, q + 1, q + 1, q + 3, q + 4); }
    }
  }
  // The trunk, its bark drawn from the dark corner of the picture.
  const sides = 7, first = position.length / 3;
  for (let j = 0; j <= 1; j += 1) for (let i = 0; i <= sides; i += 1) { const a = (i / sides) * Math.PI * 2, r = j ? 0.04 : 0.28; push([Math.cos(a) * r, j * tall, Math.sin(a) * r], [Math.cos(a), 0, Math.sin(a)], 0.02, 0.5, 0.45); }
  for (let i = 0; i < sides; i += 1) { const q = first + i; index.push(q, q + sides + 1, q + 1, q + 1, q + sides + 1, q + sides + 2); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(shade, 3)); g.setIndex(index);
  return g;
}

/* One bough seen from above: a stem, twigs and thousands of needles, clear between them. */
function nightNeedles(THREE) {
  return nightPicture(THREE, 512, 256, (g, w, h) => {
    const random = nightRandom(77);
    g.lineCap = 'round';
    const needle = (x, y, a, long) => { const t = random(); g.strokeStyle = t < 0.55 ? '#1d3a2a' : t < 0.85 ? '#2c4f37' : '#47694a'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * long, y + Math.sin(a) * long); g.stroke(); };
    for (let x = 6; x < w - 30; x += 17) for (const side of [-1, 1]) {
      const long = (h / 2 - 16) * (1 - (x / w) * 0.75) * (0.75 + random() * 0.35), a = side * (0.75 + random() * 0.3);
      for (let d = 0; d < long / Math.sin(Math.abs(a)); d += 4) {
        const px = x + Math.cos(a) * d, py = h / 2 + Math.sin(a) * d;
        needle(px, py, a - 0.95 + random() * 0.3, 14 + random() * 8); needle(px, py, a + 0.95 - random() * 0.3, 14 + random() * 8);
      }
      g.strokeStyle = '#1a1410'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, h / 2); g.lineTo(x + Math.cos(a) * long, h / 2 + Math.sin(a) * long); g.stroke();
    }
    for (let x = 0; x < w - 8; x += 3) { needle(x, h / 2, -0.7, 16); needle(x, h / 2, 0.7, 16); }
    g.fillStyle = '#17120e'; g.fillRect(0, h / 2 - 5, 24, 10); g.fillRect(0, h / 2 - 2, w - 20, 4);
  });
}

/* A whole conifer painted once, for the ones far off. */
function nightSilhouette(THREE) {
  return nightPicture(THREE, 256, 512, (g, w, h) => {
    const random = nightRandom(91);
    g.fillStyle = '#0d120f'; g.fillRect(w / 2 - 4, h * 0.2, 8, h * 0.8);
    for (let y = 14; y < h - 34; y += 7) {
      const reach = (y / h) ** 0.85 * w * 0.47 + 5;
      for (const side of [-1, 1]) {
        const long = reach * (0.6 + random() * 0.45);
        g.strokeStyle = random() < 0.6 ? '#152620' : '#203629'; g.lineWidth = 2;
        for (let d = 0; d < long; d += 3) { const x = w / 2 + side * d, py = y + (d / long) ** 2 * 22 + d * 0.12; g.beginPath(); g.moveTo(x, py - 3); g.lineTo(x + side * (3 + random() * 5), py + 5 + random() * 9 * (1 - d / long)); g.stroke(); }
      }
    }
  });
}

/* A weathered rock face: a sheet along the cutting, pushed in and out by noise. */
function nightRock(THREE, course, land, side) {
  const rows = 22, pieces = [];
  let from = -1;
  for (let i = 0; i <= course.count; i += 1) {
    const cut = i < course.count ? nightCut(course, i) : null;
    const on = cut && cut.side === side && cut.high > 0.5;
    if (on && from < 0) from = i;
    if (!on && from >= 0) { if (i - from > 3) pieces.push([Math.max(0, from - 1), Math.min(course.count - 1, i)]); from = -1; }
  }
  return pieces.map(([a, b]) => nightRibbon(THREE, course, Array.from({ length: rows }, (_, k) => k / (rows - 1)), (k, row, p, i, s) => {
    const cut = nightCut(course, i), high = cut.side === side ? cut.high : 0;
    const ledge = nightRidged(s * 0.09 + side * 20, k * high * 0.21) - 0.6, fine = nightNoise(s * 0.6, k * high * 0.7) - 0.5;
    const out = NIGHT_HALF + 3.2 + k * 3.4 + ledge * 3 * Math.min(1, high / 4) + fine * 0.7 - (k > 0.97 ? -2.5 : 0);
    return [side * out, p.y + p.bank * side * NIGHT_RAIL - 0.5 + k * (high + 0.8) + (k > 0 && k < 1 ? fine * 0.6 : 0), k * high];
  }, a, b));
}

const NIGHT_BEAM = `uniform vec3 colour; uniform float strength, time; varying float vAlong; varying vec3 vN, vView, vAxis;
${NIGHT_COMMON}
void main() {
  float soft = pow(abs(dot(normalize(vN), normalize(vView))), 2.6) * (1.0 - 0.92 * smoothstep(0.55, 0.97, abs(dot(normalize(vAxis), normalize(vView)))));
  float a = soft * pow(max(1.0 - vAlong, 0.0), 2.2) * smoothstep(0.0, 0.03, vAlong) * (0.75 + 0.5 * nNoise(vec2(vAlong * 9.0 - time * 3.0, vN.x * 4.0 + time)));
  a *= smoothstep(4.0, 16.0, length(vView));
  gl_FragColor = vec4(colour * a * strength, 1.0);
}`;
const NIGHT_BEAM_VERTEX = `varying float vAlong; varying vec3 vN, vView, vAxis;
void main() { vAlong = uv.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vAxis = normalMatrix * vec3(0.0, 0.0, 1.0); vView = -mv.xyz; gl_Position = projectionMatrix * mv; }`;

/* A glow round a lamp in wet air, always facing the eye and never smaller than a spark. */
const NIGHT_GLOW_VERTEX = `attribute vec3 tint; attribute float size; uniform float scale; varying vec3 vTint; varying float vFar;
void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vTint = tint; vFar = -mv.z; gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(size * scale / max(-mv.z, 0.5), 2.0, 420.0); }`;
const NIGHT_GLOW = `varying vec3 vTint; varying float vFar;
void main() { vec2 p = gl_PointCoord - 0.5; float r = length(p) * 2.0; if (r > 1.0) discard;
  float core = exp(-r * r * 90.0) * 5.0, halo = exp(-r * 5.0) * 0.34 + pow(max(1.0 - r, 0.0), 2.0) * 0.07;
  float ray = exp(-abs(p.y) * 160.0) * exp(-abs(p.x) * 7.0) * 0.5;
  gl_FragColor = vec4(vTint * (core + halo + ray) * exp(-vFar * 0.0035) * smoothstep(2.0, 11.0, vFar), 1.0); }`;

/* Rain: streaks that live in a box carried round the eye, drawn along the way they move past it. */
const NIGHT_RAIN_VERTEX = `attribute vec3 seed; uniform float time; uniform vec3 eye, move, lamps[${NIGHT_LAMPS}], head, way; varying float vA; varying vec3 vC;
void main() {
  vec3 box = vec3(36.0, 18.0, 36.0);
  vec3 fall = vec3(1.6, -13.0 - seed.x * 5.0, 0.8);
  vec3 p = mod(seed * box + fall * time - eye, box) - box * 0.5 + eye;
  vec3 rel = fall - move;
  vec3 along = normalize(rel) * min(length(rel) * 0.016, 0.62);
  vec3 side = normalize(cross(along, p - eye)) * (0.0038 + 0.003 * seed.y);
  vec3 q = p + along * position.y + side * position.x;
  vec3 light = vec3(0.05, 0.075, 0.1);
  for (int i = 0; i < ${NIGHT_LAMPS}; i++) { vec3 d = lamps[i] - p; light += vec3(1.0, 0.6, 0.25) * 7.0 / (3.0 + dot(d, d)); }
  vec3 d = p - head; float ahead = dot(d, way);
  light += vec3(0.6, 0.75, 1.0) * smoothstep(1.0, 5.0, ahead) * exp(-max(ahead, 0.0) / 14.0) * exp(-dot(d - way * ahead, d - way * ahead) / (1.0 + max(ahead, 0.0) * 0.25)) * 1.4;
  vC = light; vA = (1.0 - abs(position.y)) * smoothstep(2.0, 8.0, distance(p, eye));
  gl_Position = projectionMatrix * viewMatrix * vec4(q, 1.0);
}`;
const NIGHT_RAIN = `varying float vA; varying vec3 vC; void main() { gl_FragColor = vec4(vC * vA * 0.85, 1.0); }`;

/* Water on the lens: still beads and a few that run, each bending the picture behind it. */
const NIGHT_LENS = `uniform sampler2D tDiffuse; uniform float time, aspect, amount; varying vec2 vUv;
${NIGHT_COMMON}
vec3 drops(vec2 uv, float cells, float rate, float share) {
  vec2 p = uv * vec2(aspect, 1.0) * cells; vec2 cell = floor(p); float h = nHash(cell + cells);
  if (h > share) return vec3(0.0);
  float life = fract(time * rate * (0.5 + h) + h * 37.0);
  vec2 centre = vec2(0.25 + nHash(cell + 1.3) * 0.5, 0.3 + nHash(cell + 4.9) * 0.4);
  vec2 d = (fract(p) - centre) * vec2(1.0, 0.85);
  float r = 0.09 + nHash(cell + 8.1) * 0.13, m = smoothstep(r, r * 0.55, length(d)) * smoothstep(0.0, 0.03, life) * (1.0 - life);
  return vec3(d / r, m);
}
void main() {
  float edge = 0.25 + smoothstep(0.15, 0.7, distance(vUv, vec2(0.5, 0.45)));
  vec3 a = drops(vUv, 9.0, 0.16, 0.22), b = drops(vUv + 0.37, 23.0, 0.28, 0.3);
  vec2 bend = -a.xy * a.z * 0.035 - b.xy * b.z * 0.016;
  float m = max(a.z, b.z) * edge * amount;
  vec3 c = texture2D(tDiffuse, vUv + bend * edge * amount).rgb;
  c += m * (0.015 + 0.09 * smoothstep(0.2, 1.0, a.y * a.z + b.y * b.z));
  c *= 1.0 - smoothstep(0.5, 1.0, max(length(a.xy) * step(0.01, a.z), 0.0)) * a.z * 0.25 * edge * amount;
  gl_FragColor = vec4(c, 1.0);
}`;

const NIGHT_SKY = `varying vec3 vWay; uniform float time; uniform vec3 fogColour;
${NIGHT_COMMON}
float cloud(vec2 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++) { s += a * nNoise(p); p = p * 2.13 + 7.3; a *= 0.5; } return s; }
void main() {
  vec3 d = normalize(vWay); float up = max(d.y, 0.0);
  float c = cloud(d.xz / (up + 0.22) * 1.7 + time * 0.012);
  float moon = max(dot(d, normalize(vec3(-0.35, 0.42, 0.84))), 0.0);
  vec3 col = mix(vec3(0.03, 0.044, 0.06), vec3(0.006, 0.011, 0.022), up);
  col += vec3(0.07, 0.095, 0.125) * smoothstep(0.42, 0.85, c) * (0.45 + pow(moon, 5.0) * 2.6);
  col += vec3(0.55, 0.68, 0.85) * pow(moon, 90.0) * 0.55 * (1.0 - smoothstep(0.35, 0.75, c)) + vec3(0.1, 0.13, 0.17) * pow(moon, 8.0);
  gl_FragColor = vec4(mix(col, fogColour * 1.7, 1.0 - smoothstep(0.0, 0.3, up)), 1.0);
}`;

/* Far mountains: jagged rings round the eye, mist lying at their feet, darker the nearer they are. */
function nightRidges(THREE, seed) {
  const group = new THREE.Group();
  [[900, 250, [0.035, 0.05, 0.068]], [720, 170, [0.02, 0.031, 0.043]], [560, 100, [0.01, 0.017, 0.023]]].forEach(([far, high, colour], layer) => {
    const around = 360, position = [], index = [], tall = [];
    for (let i = 0; i <= around; i += 1) {
      const a = (i / around) * Math.PI * 2, x = Math.cos(a) * far, z = Math.sin(a) * far, q = (i % around) / around;
      const peak = high * (0.25 + 0.75 * nightRidged(Math.cos(q * Math.PI * 2) * (3 + layer) + seed + layer * 9, Math.sin(q * Math.PI * 2) * (3 + layer)) ** 2) + nightNoise(i * 0.9, layer) * 7;
      position.push(x, -90, z, x, peak, z); tall.push(0, peak + 90);
      if (i < around) { const k = i * 2; index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setIndex(index);
    const material = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { colour: { value: new THREE.Vector3(...colour) }, mist: { value: new THREE.Vector3(...NIGHT_FOG).multiplyScalar(1.7) } },
      vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 colour, mist; varying vec3 vP;\n${NIGHT_COMMON}\nvoid main() { float n = nNoise(vec2(atan(vP.z, vP.x) * 90.0, vP.y * 0.22)) * 0.6 + nNoise(vec2(atan(vP.z, vP.x) * 400.0, vP.y * 0.9)) * 0.4;
        vec3 c = colour * (0.75 + n * 0.5); gl_FragColor = vec4(mix(mist, c, smoothstep(-30.0, 75.0 + n * 25.0, vP.y)), 1.0); }`,
    });
    group.add(new THREE.Mesh(g, material));
  });
  return group;
}

/* What the paint and glass mirror: a cold sky, a soft box overhead and rows of warm and white lamps. */
function nightStudio(THREE, renderer) {
  const room = new THREE.Scene();
  const flat = (r, g, b) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), side: THREE.DoubleSide, fog: false });
  room.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec3 vP; void main() { float y = normalize(vP).y; vec3 c = y > 0.0 ? mix(vec3(0.16, 0.22, 0.3), vec3(0.04, 0.06, 0.1), y) : vec3(0.012, 0.014, 0.018); c += vec3(0.2, 0.28, 0.38) * exp(-abs(y - 0.06) * 24.0); gl_FragColor = vec4(c, 1.0); }',
  })));
  const panel = (at, w, h, colour) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), flat(...colour)); m.position.set(...at); m.lookAt(0, 1, 0); room.add(m); };
  panel([0, 22, 4], 6, 30, [1.1, 1.35, 1.7]); panel([-24, 7, 12], 18, 1.2, [2.6, 3.2, 4]);
  for (let i = -4; i <= 4; i += 1) { panel([-14, 6, i * 9], 0.9, 0.9, [22, 12, 4]); panel([14, 6, i * 9 + 4], 0.9, 0.9, [22, 12, 4]); }
  panel([20, 3, -18], 10, 0.5, [5, 0.3, 0.1]);
  const made = sceneReflections(THREE, renderer, room, { at: [0, 1, 0], use: false, far: 120 });
  room.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  return made;
}

/*
 * A finished model drawn in a few calls: parts that never move against each other are joined by material. moving are
 * the nodes that turn (wheels), each joined within itself.
 */
function nightJoin(THREE, root, moving = []) {
  const made = [], still = new Set(moving);
  for (const home of [root, ...moving]) {
    root.updateMatrixWorld(true);
    const back = new THREE.Matrix4().copy(home.matrixWorld).invert(), groups = new Map();
    const walk = (o) => {
      if (o !== home && still.has(o)) return;
      if (o.isMesh && !o.isInstancedMesh && !o.isSkinnedMesh && !Array.isArray(o.material) && o.geometry.attributes.normal && o.visible) {
        if (!groups.has(o.material)) groups.set(o.material, []);
        groups.get(o.material).push(o);
      }
      for (const child of o.children) walk(child);
    };
    walk(home);
    for (const [material, parts] of groups) {
      if (parts.length < 2) continue;
      const position = [], normal = [], uv = [], index = [], point = new THREE.Vector3(), turn = new THREE.Matrix3(), place = new THREE.Matrix4();
      for (const part of parts) {
        const g = part.geometry, at = g.attributes.position, n = g.attributes.normal, t = g.attributes.uv, first = position.length / 3;
        place.multiplyMatrices(back, part.matrixWorld); turn.getNormalMatrix(place);
        const flipped = place.determinant() < 0;
        for (let i = 0; i < at.count; i += 1) {
          point.set(at.getX(i), at.getY(i), at.getZ(i)).applyMatrix4(place); position.push(point.x, point.y, point.z);
          point.set(n.getX(i), n.getY(i), n.getZ(i)).applyMatrix3(turn).normalize(); normal.push(point.x, point.y, point.z);
          uv.push(t ? t.getX(i) : 0, t ? t.getY(i) : 0);
        }
        const count = g.index ? g.index.count : at.count;
        for (let i = 0; i < count; i += 3) {
          const [a, b, c] = [0, 1, 2].map((k) => first + (g.index ? g.index.getX(i + k) : i + k));
          index.push(a, flipped ? c : b, flipped ? b : c);
        }
        // Its children, if it has any, stay where they are.
        part.geometry = new THREE.BufferGeometry(); part.material = new THREE.MeshBasicMaterial({ visible: false });
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index);
      const mesh = new THREE.Mesh(g, material); home.add(mesh); made.push(g);
      for (const part of parts) if (!part.children.length) part.removeFromParent();
    }
  }
  return made;
}

/* A low sports car built from a side outline, used until (or unless) the finished models arrive. */
function nightStandIn(THREE, colour) {
  const car = new THREE.Group(), wheels = [], fronts = [];
  const paint = new THREE.MeshPhysicalMaterial({ color: colour, metalness: 0.6, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.04 });
  const outline = (points, wide, material, bevel) => {
    const shape = new THREE.Shape(); points.forEach(([z, y], i) => (i ? shape.lineTo(z, y) : shape.moveTo(z, y)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: wide, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 12 });
    g.translate(0, 0, -wide / 2); g.rotateY(-Math.PI / 2); car.add(new THREE.Mesh(g, material));
  };
  outline([[-2.15, 0.35], [-2.2, 0.82], [-1.5, 0.92], [0.7, 0.82], [2.05, 0.52], [2.2, 0.3], [1.9, 0.24], [-1.9, 0.24]], 1.66, paint, 0.14);
  outline([[-1.35, 0.9], [-0.55, 1.2], [0.25, 1.19], [1.05, 0.8]], 1.25, new THREE.MeshPhysicalMaterial({ color: '#05080c', metalness: 0.8, roughness: 0.04 }), 0.08);
  const tyre = new THREE.CylinderGeometry(0.36, 0.36, 0.3, 28).rotateZ(Math.PI / 2), rim = new THREE.CylinderGeometry(0.24, 0.24, 0.32, 10).rotateZ(Math.PI / 2);
  const rubber = new THREE.MeshStandardMaterial({ color: '#07070a', roughness: 0.7 }), alloy = new THREE.MeshStandardMaterial({ color: '#9aa2ac', metalness: 0.95, roughness: 0.25, flatShading: true });
  for (const [x, z] of [[0.86, 1.4], [-0.86, 1.4], [0.86, -1.4], [-0.86, -1.4]]) {
    const steer = new THREE.Group(), spin = new THREE.Group(); steer.position.set(x, 0.36, z); steer.add(spin); spin.add(new THREE.Mesh(tyre, rubber), new THREE.Mesh(rim, alloy)); car.add(steer);
    wheels.push(spin); if (z > 0) fronts.push(steer);
  }
  car.userData = { roll(distance, turn = 0) { for (const w of wheels) w.rotation.x += distance / 0.36; for (const f of fronts) f.rotation.y = turn; }, brake() {} };
  return car;
}

function nightScreen(parent, held, onButton) {
  const doc = globalThis.document, home = parent || doc.body, root = doc.createElement('div');
  root.dataset.nightHud = '';
  root.style.cssText = `position:${parent ? 'absolute' : 'fixed'};inset:0;pointer-events:none;user-select:none;touch-action:none;font:600 14px/1.25 system-ui,Segoe UI,sans-serif;color:#e8f2ff;text-shadow:0 1px 6px #000;z-index:5;`;
  const box = (css, html = '') => { const el = doc.createElement('div'); el.style.cssText = `position:absolute;${css}`; el.innerHTML = html; root.appendChild(el); return el; };
  const place = box('left:18px;top:14px;font-size:30px;font-weight:800;letter-spacing:1px;');
  const times = box('right:18px;top:14px;text-align:right;font-variant-numeric:tabular-nums;');
  const speed = box('right:22px;bottom:18px;text-align:right;');
  const map = doc.createElement('canvas'); map.width = map.height = 150; map.style.cssText = 'position:absolute;left:14px;top:62px;width:112px;height:112px;opacity:.85;'; root.appendChild(map);
  const middle = box('left:0;right:0;top:26%;text-align:center;font-size:64px;font-weight:900;letter-spacing:4px;');
  const note = box('left:0;right:0;bottom:6px;text-align:center;font-size:11px;font-weight:500;opacity:.65;');
  const touch = typeof globalThis.matchMedia === 'function' && globalThis.matchMedia('(pointer:coarse)').matches;
  const button = (css, label, name) => {
    const el = box(`${css};pointer-events:auto;width:66px;height:66px;border-radius:50%;border:2px solid rgba(190,215,255,.5);background:rgba(10,20,35,.45);display:flex;align-items:center;justify-content:center;font-size:${label.length > 2 ? 12 : 24}px;`, label);
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); el.setPointerCapture?.(e.pointerId); onButton(name, true); });
    for (const kind of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(kind, () => onButton(name, false));
    return el;
  };
  if (touch) { button('left:16px;bottom:22px', '&#9664;', 'left'); button('left:96px;bottom:22px', '&#9654;', 'right'); button('right:16px;bottom:104px', 'GAS', 'up'); button('right:96px;bottom:104px', 'BRAKE', 'down'); button('right:96px;bottom:184px', 'DRIFT', 'hand'); }
  button(`right:16px;top:${touch ? 92 : 86}px;transform:scale(.7)`, 'VIEW', 'camera');
  const again = box('left:50%;top:62%;transform:translateX(-50%);display:none;pointer-events:auto;cursor:pointer;padding:12px 30px;border-radius:30px;border:2px solid #bcd6ff;background:rgba(10,20,35,.7);font-size:18px;', 'RACE AGAIN');
  again.addEventListener('pointerdown', (e) => { e.preventDefault(); onButton('restart', true); });
  home.appendChild(root);
  const clock = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
  return {
    draw(state, course, cars, credit) {
      place.innerHTML = `${state.position}<span style="font-size:16px;opacity:.7"> / ${cars.length}</span>`;
      times.innerHTML = `<div style="font-size:18px">LAP ${Math.min(state.laps, state.lap)} / ${state.laps}</div><div style="font-size:22px">${clock(state.time)}</div><div style="opacity:.7">BEST ${state.best ? clock(state.best) : '--'}</div>`;
      speed.innerHTML = `<div style="font-size:46px;font-weight:800;line-height:1">${Math.round(Math.abs(state.speed) * 3.6)}</div><div style="opacity:.7">KM/H &nbsp; GEAR ${state.speed < -0.3 ? 'R' : state.gear}</div>`;
      middle.textContent = state.phase === 'count' ? (state.count > 0.05 ? String(Math.ceil(state.count)) : 'GO') : state.phase === 'done' ? `P${state.position}  ${clock(state.time)}` : state.flash > 0 ? state.message : '';
      middle.style.fontSize = state.phase === 'done' || (state.phase === 'race' && state.message !== 'GO') ? '34px' : '64px';
      again.style.display = state.phase === 'done' ? 'block' : 'none';
      note.textContent = `${touch ? '' : 'Arrows or WASD drive - Space drift - C camera - R restart - M mute. '}${credit}`;
      const g = map.getContext('2d'), far = Math.max(...course.samples.map((p) => Math.max(Math.abs(p.x), Math.abs(p.z)))), k = 68 / far;
      g.clearRect(0, 0, 150, 150); g.lineWidth = 4; g.strokeStyle = 'rgba(210,230,255,.75)'; g.beginPath();
      course.samples.forEach((p, i) => { if (i % 6 === 0) g[i ? 'lineTo' : 'moveTo'](75 - p.x * k, 75 - p.z * k); });
      g.closePath(); g.stroke();
      const at = {};
      [...cars].reverse().forEach((c) => { nightSpot(course, c.s, c.u, at); g.fillStyle = c.player ? '#ff4a30' : '#ffd87a'; g.beginPath(); g.arc(75 - at.x * k, 75 - at.z * k, c.player ? 6 : 4, 0, 7); g.fill(); });
    },
    dispose() { root.remove(); },
  };
}

/**
 * The whole game in one call; see the top of the file. quality 'auto' lowers and raises detail to hold the frame rate,
 * or 0 (full) to 3 (lightest). camera views: 'chase', 'hood', 'cinema'. parent: element for the HUD.
 */
function nightDrive(THREE, { renderer, scene, camera, parent, seed = 4, length = 2200, laps = 3, rivals = 3, view = 'chase', quality = 'auto', hud = true, sound = true, GLTFLoader, carBase, hero = 'concept', EffectComposer, RenderPass, UnrealBloomPass, ShaderPass } = {}) {
  const course = nightCourse(seed, length), land = nightLand(course), random = nightRandom(seed + 3);
  const world = new THREE.Group(), things = [];
  scene.add(world);
  const keep = (thing) => { things.push(thing); return thing; };
  const add = (geometry, material, into = world) => { keep(geometry); keep(material); const mesh = new THREE.Mesh(geometry, material); into.add(mesh); return mesh; };
  const kept = { fog: scene.fog, background: scene.background, environment: scene.environment, far: camera.far, near: camera.near, fov: camera.fov, ratio: renderer.getPixelRatio(), shadows: renderer.shadowMap.enabled };
  const fogColour = new THREE.Color().setRGB(...NIGHT_FOG);
  scene.fog = new THREE.FogExp2(fogColour, NIGHT_DENSITY); scene.background = fogColour; scene.environment = null;
  camera.near = 0.3; camera.far = 2400; camera.fov = 55; camera.updateProjectionMatrix();
  renderer.shadowMap.enabled = false;
  renderer.setPixelRatio(Math.min(kept.ratio, 1.5));

  world.add(new THREE.HemisphereLight('#6d8cb4', '#0b0d0c', 0.9));
  const moon = new THREE.DirectionalLight('#9ab8e6', 0.85); moon.position.set(-60, 80, 140); world.add(moon);

  const studio = nightStudio(THREE, renderer);

  /* Sky and far mountains travel with the eye. */
  const skyMaterial = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { time: { value: 0 }, fogColour: { value: fogColour } }, vertexShader: 'varying vec3 vWay; void main() { vWay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: NIGHT_SKY });
  const sky = add(new THREE.SphereGeometry(1900, 48, 24), skyMaterial);
  // Drawn after the solid things, so the clouds are worked out only where sky shows.
  sky.renderOrder = 10;
  const ridges = nightRidges(THREE, seed); world.add(ridges);
  for (const r of ridges.children) { keep(r.geometry); keep(r.material); }

  /* The road. */
  const roadUniforms = {
    mirror: { value: null }, mirrorMatrix: { value: new THREE.Matrix4() }, mirrorOn: { value: 1 }, time: { value: 0 }, wet: { value: 1 }, half_: { value: NIGHT_HALF },
    fogColour: { value: fogColour }, fogDensity: { value: NIGHT_DENSITY }, lamps: { value: Array.from({ length: NIGHT_LAMPS }, () => new THREE.Vector3(0, -999, 0)) },
    cars: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) }, ways: { value: Array.from({ length: 6 }, () => new THREE.Vector2(0, 1)) },
  };
  const columns = [-1.12, -1, -0.66, -0.33, 0, 0.33, 0.66, 1, 1.12];
  const road = add(nightRibbon(THREE, course, columns, (c, k, p) => [c * NIGHT_HALF, p.y + p.bank * c * NIGHT_HALF - (Math.abs(c) > 1 ? 0.12 : 0)]),
    new THREE.ShaderMaterial({ uniforms: roadUniforms, vertexShader: NIGHT_ROAD_VERTEX, fragmentShader: NIGHT_ROAD_FRAGMENT }));

  /* Gravel shoulders, then the land itself. */
  const lumps = keep(nightBumps(THREE, 256, (x, y) => nightNoise(x / 6, y / 6) + nightNoise(x / 2, y / 2) * 0.5 + nightNoise(x / 19, y / 19) * 1.5, 1.6));
  lumps.wrapS = lumps.wrapT = THREE.RepeatWrapping;
  const gravelBumps = keep(lumps.clone()); gravelBumps.repeat.set(1, 1 / 2.5);
  for (const side of [1, -1]) {
    add(nightRibbon(THREE, course, side > 0 ? [NIGHT_HALF * 1.0, NIGHT_HALF + 1.1, NIGHT_HALF + 2.4] : [-NIGHT_HALF - 2.4, -NIGHT_HALF - 1.1, -NIGHT_HALF],
      (u, k, p) => [u, p.y + p.bank * u - 0.035 - Math.max(0, Math.abs(u) - NIGHT_HALF - 1) * 0.2]),
    new THREE.MeshPhongMaterial({ color: '#202327', specular: '#38424e', shininess: 40, normalMap: gravelBumps, normalScale: new THREE.Vector2(1.4, 1.4) }));
  }
  const reach = Math.max(...course.samples.map((p) => Math.max(Math.abs(p.x), Math.abs(p.z)))) + 190;
  {
    const tile = 180, cell = 3.6;
    const ground = keep(new THREE.MeshLambertMaterial({ vertexColors: true, normalMap: lumps, normalScale: new THREE.Vector2(1.2, 1.2) }));
    for (let cx = -reach; cx < reach; cx += tile) for (let cz = -reach; cz < reach; cz += tile) {
      const close = land.near(cx + tile / 2, cz + tile / 2).distance < 190;
      const steps = close ? Math.round(tile / cell) : 14;
      const g = keep(new THREE.PlaneGeometry(tile, tile, steps, steps).rotateX(-Math.PI / 2).translate(cx + tile / 2, 0, cz + tile / 2));
      const at = g.attributes.position, tint = new Float32Array(at.count * 3), uv = g.attributes.uv;
      for (let i = 0; i < at.count; i += 1) {
        const x = at.getX(i), z = at.getZ(i);
        at.setY(i, land.height(x, z) - (close ? 0 : 1.5));
        const moss = nightNoise(x * 0.06, z * 0.06), v = 0.6 + nightNoise(x * 0.5, z * 0.5) * 0.7;
        tint.set([0.018 * v * (1.4 - moss), 0.027 * v * (0.8 + moss * 0.5), 0.019 * v], i * 3);
        uv.setXY(i, x / 7, z / 7);
      }
      g.setAttribute('color', new THREE.BufferAttribute(tint, 3)); g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, ground); world.add(mesh);
    }
  }
  const stone = keep(new THREE.MeshPhongMaterial({ color: '#2a323a', specular: '#2c3844', shininess: 28, normalMap: lumps, normalScale: new THREE.Vector2(1.1, 1.1), side: THREE.DoubleSide }));
  for (const side of [1, -1]) for (const g of nightRock(THREE, course, land, side)) {
    keep(g);
    const uv = g.attributes.uv, road2 = g.attributes.road, at = g.attributes.position;
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, road2.getY(i) / 6, at.getY(i) / 5);
    world.add(new THREE.Mesh(g, stone));
  }

  /* Loose rocks and wet grass along the verges. */
  const dummy = new THREE.Object3D(), spot = {};
  const chunks = [];
  const inChunks = (list, geometry, material, far, cell = 110) => {
    const groups = new Map();
    for (const item of list) { const key = `${Math.floor(item.x / cell)},${Math.floor(item.z / cell)}`; if (!groups.has(key)) groups.set(key, []); groups.get(key).push(item); }
    for (const items of groups.values()) {
      const mesh = new THREE.InstancedMesh(geometry, material, items.length);
      items.forEach((o, i) => { dummy.position.set(o.x, o.y, o.z); dummy.rotation.set(o.tilt || 0, o.turn, 0); dummy.scale.set(o.size * (o.wide || 1), o.size, o.size * (o.wide || 1)); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); if (o.tone) mesh.setColorAt(i, new THREE.Color(o.tone, o.tone, o.tone)); });
      mesh.computeBoundingSphere(); world.add(mesh); chunks.push({ mesh, ...far });
    }
  };
  {
    const rocks = [], tufts = [];
    for (let i = 0; i < course.count; i += 1) for (let k = 0; k < 5; k += 1) {
      const side = random() < 0.5 ? 1 : -1, u = side * (NIGHT_RAIL + 0.35 + random() * random() * 5);
      nightSpot(course, course.samples[i].s + random() * 2, u, spot);
      const y = land.height(spot.x, spot.z);
      if (k === 0 && random() < 0.6) rocks.push({ x: spot.x, y: y + 0.1, z: spot.z, turn: random() * 6, tilt: random() - 0.5, size: 0.18 + random() ** 3 * 0.9 });
      else tufts.push({ x: spot.x, y: y - 0.02, z: spot.z, turn: random() * 6, size: 0.45 + random() * 0.9, tone: 0.5 + random() * 0.7 });
    }
    const boulder = keep(new THREE.IcosahedronGeometry(1, 2)), at = boulder.attributes.position;
    for (let i = 0; i < at.count; i += 1) { const x = at.getX(i), y = at.getY(i), z = at.getZ(i), k = 0.7 + nightRidged(x * 1.7 + z, y * 1.7 - z) * 0.55; at.setXYZ(i, x * k, y * k * 0.7, z * k); }
    boulder.computeVertexNormals();
    inChunks(rocks, boulder, stone, { to: 130 });
    const blades = keep(nightPicture(THREE, 256, 128, (g, w, h) => { const r = nightRandom(5); for (let i = 0; i < 190; i += 1) { const x = 20 + r() * (w - 40), lean = (r() - 0.5) * 90; g.strokeStyle = r() < 0.6 ? '#33492e' : '#586a41'; g.lineWidth = 1.5 + r() * 2; g.beginPath(); g.moveTo(x, h); g.quadraticCurveTo(x + lean * 0.2, h * 0.5, x + lean, h - 30 - r() * 95); g.stroke(); } }));
    const tuft = keep(new THREE.BufferGeometry()), p = [], n = [], uv = [], index = [];
    for (let q = 0; q < 3; q += 1) { const a = (q / 3) * Math.PI, dx = Math.cos(a) * 0.6, dz = Math.sin(a) * 0.6, b = p.length / 3; p.push(-dx, 0, -dz, dx, 0, dz, -dx, 0.6, -dz, dx, 0.6, dz); for (let i = 0; i < 4; i += 1) n.push(0, 1, 0); uv.push(0, 0, 1, 0, 0, 1, 1, 1); index.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    tuft.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); tuft.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); tuft.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); tuft.setIndex(index);
    inChunks(tufts, tuft, keep(new THREE.MeshLambertMaterial({ map: blades, alphaTest: 0.4, side: THREE.DoubleSide })), { to: 90 });
  }

  /* The forest: full conifers near, painted crossed cards beyond. */
  {
    const trees = [];
    const plant = (x, z, size) => {
      const near = land.near(x, z);
      if (near.index >= 0 && near.distance < NIGHT_HALF + 5.5) return;
      if (near.index >= 0 && near.distance < 16) { const cut = nightCut(course, near.index), p = course.samples[near.index]; if (cut.high > 0.5 && Math.sign((x - p.x) * p.tz - (z - p.z) * p.tx) === cut.side && near.distance < 13.5) return; }
      trees.push({ x, z, y: land.height(x, z) - 0.4, turn: random() * 6, size, wide: 0.8 + random() * 0.45, tone: 0.65 + random() * 0.6 });
    };
    for (let i = 0; i < course.count; i += 1) for (let k = 0; k < 3; k += 1) {
      const side = random() < 0.5 ? 1 : -1, far = NIGHT_HALF + 6 + (k === 0 ? random() * 9 : random() ** 1.4 * 60);
      nightSpot(course, course.samples[i].s + random() * 2, side * far, spot);
      plant(spot.x, spot.z, 0.55 + random() * 0.75);
    }
    for (let i = 0; i < 3400; i += 1) { const x = (random() * 2 - 1) * reach, z = (random() * 2 - 1) * reach; if (land.near(x, z).distance > 55) plant(x, z, 0.8 + random() * 0.9); }
    const needles = keep(nightNeedles(THREE));
    const foliage = keep(new THREE.MeshLambertMaterial({ map: needles, alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, color: '#b9d6d0', emissive: '#050a0c' }));
    // A card lit from behind keeps the same soft normal as from the front.
    foliage.onBeforeCompile = (shader) => { shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n\tnormal = normalize( vNormal );'); };
    for (let kind = 0; kind < 3; kind += 1) inChunks(trees.filter((_, i) => i % 3 === kind), keep(nightPine(THREE, seed + kind * 13)), foliage, { to: 55, tree: true }, 55);
    const flat = keep(new THREE.BufferGeometry()), p = [], n = [], uv = [], index = [];
    for (let q = 0; q < 2; q += 1) { const a = q * Math.PI / 2, dx = Math.cos(a) * 3.2, dz = Math.sin(a) * 3.2, b = p.length / 3; p.push(-dx, 0, -dz, dx, 0, dz, -dx, 12.4, -dz, dx, 12.4, dz); for (let i = 0; i < 4; i += 1) n.push(0, 1, 0); uv.push(0, 0, 1, 0, 0, 1, 1, 1); index.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); }
    flat.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); flat.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); flat.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); flat.setIndex(index);
    const card = keep(new THREE.MeshLambertMaterial({ map: keep(nightSilhouette(THREE)), alphaTest: 0.35, side: THREE.DoubleSide, color: '#c4dde0', emissive: '#040809' }));
    inChunks(trees, flat, card, { from: 55, to: 450, tree: false }, 55);
  }

  /* Guardrails: a corrugated beam on posts with reflectors. */
  const glows = { position: [], tint: [], size: [] };
  const glow = (x, y, z, colour, size) => { glows.position.push(x, y, z); glows.tint.push(...colour); glows.size.push(size); };
  {
    const steel = keep(new THREE.MeshStandardMaterial({ color: '#7d8894', metalness: 0.85, roughness: 0.3, side: THREE.DoubleSide, envMap: studio.texture, envMapIntensity: 0.9 }));
    const profile = [[0, 0.42], [-0.08, 0.5], [0.01, 0.58], [-0.08, 0.66], [0, 0.74]];
    const posts = [], studs = [];
    for (const side of [1, -1]) {
      const g = keep(nightRibbon(THREE, course, profile, ([out, y], k, p) => [side * (NIGHT_RAIL + out), p.y + p.bank * side * NIGHT_RAIL + y]));
      world.add(new THREE.Mesh(g, steel));
      course.samples.forEach((p, i) => {
        const at = nightSpot(course, p.s, side * (NIGHT_RAIL + 0.09), {});
        if (i % 2 === 0) posts.push({ x: at.x, y: at.y + 0.37, z: at.z, turn: at.heading, size: 1 });
        if (i % 4 === 0) { const q = nightSpot(course, p.s, side * (NIGHT_RAIL - 0.12), {}); studs.push({ x: q.x, y: q.y + 0.58, z: q.z, turn: q.heading, size: 1 }); }
      });
    }
    inChunks(posts, keep(new THREE.BoxGeometry(0.1, 0.76, 0.14)), steel, { to: 260 });
    inChunks(studs, keep(new THREE.BoxGeometry(0.03, 0.09, 0.12)), keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 1.0, 0.16) })), { to: 300 });
  }

  /* Sodium lamps, turn about, leaning over the road. */
  const lampList = [];
  {
    const metal = keep(new THREE.MeshStandardMaterial({ color: '#2c323a', metalness: 0.7, roughness: 0.45 }));
    const mast = keep(new THREE.CylinderGeometry(0.07, 0.11, 6, 8).translate(0, 3, 0));
    const arm = keep(new THREE.BoxGeometry(0.09, 0.09, 1.5).translate(0, 5.96, 0.7));
    const head = keep(new THREE.BoxGeometry(0.3, 0.12, 0.55).translate(0, 5.93, 1.45));
    const bright = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 7.5, 2.4) }));
    const lens = keep(new THREE.BoxGeometry(0.22, 0.05, 0.42).translate(0, 5.85, 1.45));
    const masts = [], n = Math.round(course.length / 34);
    for (let i = 0; i < n; i += 1) {
      const s = (i + 0.5) * (course.length / n), side = i % 2 ? 1 : -1;
      const at = nightSpot(course, s, side * (NIGHT_RAIL + 0.55), {});
      masts.push({ x: at.x, y: at.y, z: at.z, turn: at.heading - side * Math.PI / 2, size: 1 });
      const over = nightSpot(course, s, side * (NIGHT_RAIL - 0.9), {});
      lampList.push([over.x, at.y + 5.8, over.z]);
      glow(over.x, at.y + 5.8, over.z, [1.3, 0.65, 0.22], 2.8);
    }
    for (const [g, m] of [[mast, metal], [arm, metal], [head, metal], [lens, bright]]) inChunks(masts, g, m, { to: 420 });
  }
  const glowUniforms = { scale: { value: 800 } };
  const glowMaterial = keep(new THREE.ShaderMaterial({ uniforms: glowUniforms, vertexShader: NIGHT_GLOW_VERTEX, fragmentShader: NIGHT_GLOW, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  const points = (data) => {
    const g = keep(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute(data.position, 3)); g.setAttribute('tint', new THREE.Float32BufferAttribute(data.tint, 3)); g.setAttribute('size', new THREE.Float32BufferAttribute(data.size, 1));
    const p = new THREE.Points(g, glowMaterial); p.frustumCulled = false; world.add(p); return p;
  };
  points(glows);
  const posts = [0, 1, 2].map(() => { const l = new THREE.PointLight('#ffa348', 150, 34, 2); world.add(l); return l; });

  /* Mist lying in the hollows beside the road. */
  const mists = [];
  {
    const veil = keep(nightPicture(THREE, 256, 128, (g, w, h) => { const made = g.createImageData(w, h); for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) { const dx = (x / w - 0.5) * 2, dy = (y / h - 0.5) * 2, k = Math.max(0, 1 - Math.hypot(dx, dy)) ** 1.6 * (nightNoise(x / 31, y / 17) * 0.7 + nightNoise(x / 9, y / 7) * 0.3); made.data.set([255, 255, 255, k * 255], (y * w + x) * 4); } g.putImageData(made, 0, 0); }));
    const material = keep(new THREE.SpriteMaterial({ map: veil, color: new THREE.Color(0.11, 0.15, 0.19), transparent: true, opacity: 0.55, depthWrite: false, fog: false }));
    for (let i = 0; i < 90; i += 1) {
      const s = (i / 90) * course.length, side = random() < 0.5 ? 1 : -1;
      nightSpot(course, s, side * (19 + random() * 34), spot);
      const sprite = new THREE.Sprite(material); sprite.position.set(spot.x, land.height(spot.x, spot.z) + 4 + random() * 5, spot.z); sprite.scale.set(34 + random() * 40, 9 + random() * 9, 1);
      world.add(sprite); mists.push(sprite);
    }
  }

  /* Rain. */
  const rainUniforms = { time: { value: 0 }, eye: { value: new THREE.Vector3() }, move: { value: new THREE.Vector3() }, lamps: roadUniforms.lamps, head: { value: new THREE.Vector3() }, way: { value: new THREE.Vector3(0, 0, 1) } };
  const rain = new THREE.InstancedBufferGeometry();
  {
    rain.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3));
    rain.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4]);
    const seeds = new Float32Array(7000 * 3);
    for (let i = 0; i < seeds.length; i += 1) seeds[i] = random();
    rain.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 3));
    rain.instanceCount = 7000;
  }
  const rainMesh = add(rain, new THREE.ShaderMaterial({ uniforms: rainUniforms, vertexShader: NIGHT_RAIN_VERTEX, fragmentShader: NIGHT_RAIN, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  rainMesh.frustumCulled = false;

  /* Spray thrown up by the tyres: a fine mist and bright beads, lit red by the tail lamps. */
  const SPRAY = 2600;
  const spray = { at: new Float32Array(SPRAY * 3), v: new Float32Array(SPRAY * 3), age: new Float32Array(SPRAY).fill(9), life: new Float32Array(SPRAY).fill(1), next: 0, size: new Float32Array(SPRAY), tint: new Float32Array(SPRAY * 4) };
  const sprayGeometry = keep(new THREE.BufferGeometry());
  for (const [name, array, n] of [['position', spray.at, 3], ['size', spray.size, 1], ['tint', spray.tint, 4]]) sprayGeometry.setAttribute(name, new THREE.BufferAttribute(array, n).setUsage(THREE.DynamicDrawUsage));
  const sprayMesh = new THREE.Points(sprayGeometry, keep(new THREE.ShaderMaterial({
    uniforms: glowUniforms, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'attribute float size; attribute vec4 tint; uniform float scale; varying vec4 vT; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); vT = tint; vT *= smoothstep(1.0, 3.5, -mv.z); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(size * scale / max(-mv.z, 0.5), 0.0, 260.0); }',
    fragmentShader: `varying vec4 vT;\n${NIGHT_COMMON}\nvoid main() { vec2 p = gl_PointCoord - 0.5; float soft = smoothstep(0.5, 0.05, length(p)); vec2 g = gl_PointCoord * 11.0, c = floor(g) + floor(vT.r * 997.0); float bead = step(0.82, nHash(c)) * smoothstep(0.34, 0.08, length(fract(g) - 0.3 - 0.4 * vec2(nHash(c + 3.1), nHash(c + 9.7)))); float a = soft * (0.3 + bead * 2.2); gl_FragColor = vec4(vT.rgb * a, vT.a * a * 0.35); }`,
  })));
  sprayMesh.frustumCulled = false; world.add(sprayMesh);
  const throwSpray = (x, y, z, vx, vy, vz, colour, size, life) => {
    const i = spray.next; spray.next = (i + 1) % SPRAY;
    spray.at.set([x, y, z], i * 3); spray.v.set([vx, vy, vz], i * 3); spray.age[i] = 0; spray.life[i] = life; spray.size[i] = size; spray.tint.set(colour, i * 4);
  };

  /* The cars. */
  const beamCone = keep(new THREE.CylinderGeometry(0.11, 2.3, 17, 28, 1, true).translate(0, -8.5, 0).rotateX(-Math.PI / 2));
  // Along the beam runs from the lamp (0) to its far end (1).
  { const uv = beamCone.attributes.uv; for (let i = 0; i < uv.count; i += 1) uv.setY(i, 1 - uv.getY(i)); }
  const beamMaterial = keep(new THREE.ShaderMaterial({ uniforms: { colour: { value: new THREE.Color(0.55, 0.7, 1) }, strength: { value: 0.13 }, time: roadUniforms.time }, vertexShader: NIGHT_BEAM_VERTEX, fragmentShader: NIGHT_BEAM, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending }));
  const tailMaterial = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 0.08, 0.035) }));
  const headMaterial = keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(1.9, 2.3, 3) }));
  const bulb = keep(new THREE.SphereGeometry(1, 12, 8));
  const colours = ['#030406', '#b9c2cc', '#e8e9ec', '#7d0d12', '#123a78', '#c58a12'];
  const count = 1 + nightClamp(Math.round(rivals), 0, 5);
  const cars = Array.from({ length: count }, (_, k) => {
    const player = k === 0;
    const car = nightCar({ player, top: player ? 78 : 66 + random() * 5, power: player ? 17 : 15 + random(), grip: player ? 19 : 17, skill: 0.82 + k * 0.035, lane: player ? 0 : (random() - 0.5) * 1.6, colour: colours[k] });
    const holder = new THREE.Group(); holder.rotation.order = 'YXZ'; world.add(holder);
    const body = nightStandIn(THREE, car.colour); holder.add(body);
    const lamps = new THREE.Group(); holder.add(lamps);
    const marks = { position: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], tint: [0.32, 0.42, 0.6, 0.32, 0.42, 0.6, 1.1, 0.04, 0.02, 1.1, 0.04, 0.02], size: [0, 0, 0, 0] };
    const spark = points(marks); holder.add(spark);
    const beams = [-1, 1].map(() => { const m = new THREE.Mesh(beamCone, beamMaterial); lamps.add(m); return m; });
    const fit = (model) => {
      // Measured in the car's own space, wherever on the road it is by now.
      holder.remove(model);
      model.updateMatrixWorld(true);
      const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
      const nose = nightClamp(size.z / 2, 1.7, 2.7), wide = nightClamp(size.x / 2, 0.75, 1.15);
      beams.forEach((beam, i) => { beam.position.set((i ? 1 : -1) * wide * 0.66, 0.66, nose - 0.12); beam.rotation.set(0.04, (i ? 1 : -1) * 0.035, 0); });
      // Lamps are set into the body: found by looking in from the nose and tail.
      const ray = new THREE.Raycaster(), at = spark.geometry.attributes.position;
      const found = (x, y, way) => { ray.set(new THREE.Vector3(x, y, way * 5), new THREE.Vector3(0, 0, -way)); const hit = ray.intersectObject(model, true)[0]; return hit ? hit.point.z + way * 0.03 : way * (nose - 0.1); };
      [[-wide * 0.68, 0.66, 1], [wide * 0.68, 0.66, 1], [-wide * 0.62, 0.8, -1], [wide * 0.62, 0.8, -1]].forEach(([x, y, way], i) => {
        const z = found(x, y, way); at.setXYZ(i, x, y, z + way * 0.04);
        car.lampsAt[i] = [x, y, z];
      });
      at.needsUpdate = true;
      holder.add(model);
      lamps.children.filter((o) => o.userData.lamp).forEach((o) => lamps.remove(o));
      car.lampsAt.forEach(([x, y, z], i) => {
        const m = new THREE.Mesh(bulb, i < 2 ? headMaterial : tailMaterial); m.userData.lamp = true; m.position.set(x, y, z);
        m.scale.set(i < 2 ? 0.06 : 0.2, i < 2 ? 0.018 : 0.025, 0.02); lamps.add(m);
      });
    };
    car.lampsAt = [];
    car.holder = holder; car.body = body; car.spark = spark; car.fit = fit;
    car.wear = (model, finished) => {
      holder.remove(car.body); car.body = model; holder.add(model);
      model.traverse((o) => {
        if (!o.isMesh) return;
        for (const m of [].concat(o.material)) {
          // A material that asks to be left alone (a contact shadow) is.
          if (m.userData.nightDone || m.userData.keep) continue;
          m.userData.nightDone = true;
          m.envMap = studio.texture; m.envMapIntensity = /paint/i.test(m.name) ? 1.1 : 0.9;
          if (finished && m.transparent && !/light|lens|lamp/i.test(m.name)) { m.color.set('#05080c'); m.opacity = 0.9; m.roughness = 0.12; m.metalness = 0.8; m.envMapIntensity = 2; }
          // The finished car's paint becomes deep wet gloss in this car's colour.
          if (finished && /^paint|\.paint$/i.test(m.name)) { m.color.set(car.colour); if (/2/.test(m.name)) m.color.multiplyScalar(0.3); m.metalness = 0.55; m.roughness = 0.24; if ('clearcoat' in m) { m.clearcoat = 1; m.clearcoatRoughness = 0.035; } }
          if (m.emissiveIntensity > 1.6) m.emissiveIntensity = 1.6;
          m.needsUpdate = true;
        }
      });
      fit(model);
      // Lamps are found on the separate parts first; then the car is joined up.
      if (finished) for (const g of nightJoin(THREE, model, [...(model.userData.wheels || []), ...(model.userData.fronts || [])])) keep(g);
    };
    car.wear(body, false);
    return car;
  });
  const player = cars[0];

  const credits = new Set();
  let gone = false;
  const missing = [], joining = [];
  // hero may name a car drawn in code ('supercar', 'gt', ...); it needs no files.
  const drawnHero = typeof SUPERCARS === 'object' && Object.hasOwn(SUPERCARS, hero);
  if (drawnHero) player.wear(supercar(THREE, { kind: hero, colour: player.colour, detail: 1 }), true);
  if (GLTFLoader) {
    const ids = ['evsedan24', 'coupe72', 'muscle68', 'roadster66', 'saloon68'];
    joining.push(carFleet(THREE, GLTFLoader, { cars: ids.slice(0, Math.max(1, count - 1)), far: true, ...(carBase ? { base: carBase } : {}) }).then((fleet) => {
      if (gone) return;
      credits.add(fleet.credit);
      cars.slice(1).forEach((car, i) => { const model = fleet.make(car.colour, ids[i % ids.length]); model.userData.headlights?.(true); car.wear(model, true); });
      if (!GARAGE_HERO() && !drawnHero) { const model = fleet.make(player.colour, fleet.ids.includes(hero) ? hero : ids[1]); player.wear(model, true); }
    }).catch((error) => missing.push(String(error?.message || error))));
    if (GARAGE_HERO()) joining.push(realCar(THREE, GLTFLoader, { url: NIGHT_HERO }).then((found) => {
      if (gone) return;
      credits.add(CAR_CREDIT);
      player.wear(found.make(player.colour), true);
    }).catch(async (error) => {
      missing.push(String(error?.message || error));
      const fleet = await carFleet(THREE, GLTFLoader, { cars: ['coupe72'], ...(carBase ? { base: carBase } : {}) });
      if (!gone) player.wear(fleet.make(player.colour), true);
    }).catch((error) => missing.push(String(error?.message || error))));
  }
  function GARAGE_HERO() { return hero === 'concept'; }

  /* The player's own headlamps light what is ahead; a red lamp glows behind. */
  const headlamps = new THREE.SpotLight('#cfe0ff', 520, 80, 0.62, 0.7, 1.7); headlamps.position.set(0, 0.8, 1.9); headlamps.target.position.set(0, 0.1, 22); player.holder.add(headlamps, headlamps.target);
  const tailGlow = new THREE.PointLight('#ff1606', 14, 9, 2); tailGlow.position.set(0, 0.75, -2.9); player.holder.add(tailGlow);
  // A cool rim from the side the camera sits on, so black paint shows its shape.
  const rim = new THREE.PointLight('#8fb6ee', 16, 12, 2); rim.position.set(-3.4, 2.4, 2.6); player.holder.add(rim);

  /* The mirror the wet road shows: the scene seen from under the road's own tilted plane. */
  const mirrorTarget = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
  roadUniforms.mirror.value = mirrorTarget.texture;
  const mirrorCamera = new THREE.PerspectiveCamera();
  const planePoint = new THREE.Vector3(), planeNormal = new THREE.Vector3(), eyeWay = new THREE.Vector3(), mirrored = new THREE.Plane(), clip = new THREE.Vector4(), corner = new THREE.Vector4();
  const reflect = (v) => v.addScaledVector(planeNormal, -2 * v.dot(planeNormal));
  const drawMirror = () => {
    camera.updateMatrixWorld();
    const eye = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
    eyeWay.set(0, 0, -1).applyQuaternion(camera.quaternion);
    // The plane the road lies in a little way ahead, where its reflections are read.
    const at = nightSpot(course, player.s + 9, 0, {});
    planePoint.set(at.x, at.y, at.z);
    const along = new THREE.Vector3(at.tx, at.slope, at.tz), across = new THREE.Vector3(at.tz, at.bank, -at.tx);
    planeNormal.crossVectors(along, across).normalize(); if (planeNormal.y < 0) planeNormal.negate();
    const height = eye.clone().sub(planePoint).dot(planeNormal);
    mirrorCamera.position.copy(eye).addScaledVector(planeNormal, -2 * height);
    const up = reflect(new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion));
    const target = mirrorCamera.position.clone().add(reflect(eyeWay.clone()));
    mirrorCamera.up.copy(up); mirrorCamera.lookAt(target);
    mirrorCamera.far = camera.far; mirrorCamera.near = camera.near; mirrorCamera.updateMatrixWorld();
    mirrorCamera.projectionMatrix.copy(camera.projectionMatrix);
    roadUniforms.mirrorMatrix.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(mirrorCamera.projectionMatrix).multiply(mirrorCamera.matrixWorldInverse);
    // Nothing under the road may show in it: the near side of the view is tipped onto the plane.
    mirrored.setFromNormalAndCoplanarPoint(planeNormal, planePoint.clone().addScaledVector(planeNormal, -0.08)).applyMatrix4(mirrorCamera.matrixWorldInverse);
    clip.set(mirrored.normal.x, mirrored.normal.y, mirrored.normal.z, mirrored.constant);
    const m = mirrorCamera.projectionMatrix.elements;
    corner.set((Math.sign(clip.x) + m[8]) / m[0], (Math.sign(clip.y) + m[9]) / m[5], -1, (1 + m[10]) / m[14]);
    clip.multiplyScalar(2 / clip.dot(corner));
    m[2] = clip.x; m[6] = clip.y; m[10] = clip.z + 1; m[14] = clip.w;
    const hidden = [road, rainMesh, sprayMesh, ...chunks.filter((c) => c.mesh.visible && (c.tree || c.to < 100)).map((c) => c.mesh)];
    hidden.forEach((o) => { o.visible = false; });
    const before = renderer.getRenderTarget(), scale = glowUniforms.scale.value;
    glowUniforms.scale.value = scale * mirrorTarget.height / Math.max(1, renderer.domElement.height);
    renderer.setRenderTarget(mirrorTarget); renderer.clear(); renderer.render(scene, mirrorCamera); renderer.setRenderTarget(before);
    glowUniforms.scale.value = scale;
    hidden.forEach((o) => { o.visible = true; });
  };

  const frame = cinematicFrame(THREE, { renderer, scene, camera, EffectComposer, RenderPass, UnrealBloomPass, ShaderPass, bloom: 0.3, radius: 0.4, threshold: 1.6, exposure: 1.18, vignette: 0.5, grain: 0.03, blur: 0.5, saturation: 1.05, contrast: 1.07 });
  let lensPass = null;
  if (frame.composer && ShaderPass) {
    lensPass = new ShaderPass({ uniforms: { tDiffuse: { value: null }, time: roadUniforms.time, aspect: { value: 16 / 9 }, amount: { value: 1 } }, vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: NIGHT_LENS });
    frame.composer.addPass(lensPass);
  }

  /* Quality: 0 everything; 1 a smaller mirror; 2 a smaller picture, less rain; 3 the mirror every other picture. */
  let level = 0, spent = 0, drawn = 0, calm = 0, stamp = 0, turns = 0;
  const sized = new THREE.Vector2(), was = new THREE.Vector2();
  const lower = (to) => {
    level = nightClamp(to, 0, 3);
    renderer.setPixelRatio(Math.min(kept.ratio, 1.5) * [1, 0.9, 0.75, 0.6][level]);
    for (const target of [frame.composer?.renderTarget1, frame.composer?.renderTarget2]) if (target) { target.samples = [2, 2, 0, 0][level]; target.dispose(); }
    rain.instanceCount = [7000, 5500, 3500, 2000][level];
    was.set(0, 0);
  };
  const resize = () => {
    renderer.getSize(sized);
    const ratio = renderer.getPixelRatio(), w = Math.max(1, sized.x), h = Math.max(1, sized.y);
    if (w === was.x && h === was.y) return;
    was.set(w, h);
    camera.aspect = w / h; camera.updateProjectionMatrix();
    frame.composer?.setPixelRatio(ratio); frame.setSize(w, h);
    const k = [0.55, 0.45, 0.45, 0.38][level];
    mirrorTarget.setSize(Math.max(2, Math.round(w * ratio * k)), Math.max(2, Math.round(h * ratio * k)));
    glowUniforms.scale.value = (h * ratio) / (2 * Math.tan((camera.fov * Math.PI) / 360));
    if (lensPass) lensPass.uniforms.aspect.value = w / h;
  };
  lower(quality === 'auto' ? 1 : Number(quality) || 0);
  const pace = () => {
    const now = globalThis.performance.now(), took = now - stamp; stamp = now;
    if (quality !== 'auto' || took > 250) return;
    spent += took; drawn += 1;
    if (spent < 1400) return;
    const each = spent / drawn; spent = 0; drawn = 0;
    if (each > 30 && level < 3) { lower(level + 1); calm = 0; }
    else if (each < 17.5 && level > 0 && (calm += 1) > 3) { lower(level - 1); calm = 0; }
  };

  const state = { phase: 'count', count: 3, time: 0, lap: 1, laps: Math.max(1, laps), position: count, speed: 0, gear: 1, best: 0, lapStart: 0, message: '', flash: 0, view, seconds: 0 };
  const line = () => {
    cars.forEach((car, i) => {
      // The player starts at the back; the rivals stand ahead in two files.
      const back = i === 0 ? 0 : 7 + (i - 1) * 7;
      Object.assign(car, { s: 30 + back, u: i === 0 ? -1.6 : i % 2 ? 2.6 : -2.2, a: 0, v: 0, w: 0, steer: 0, lap: 0, done: 0 });
    });
    Object.assign(state, { phase: 'count', count: 3, time: 0, lap: 1, position: count, speed: 0, lapStart: 0, flash: 0, message: '' });
    spray.age.fill(9);
  };
  line();

  const keys = new Set(), buttons = new Set();
  let muted = false;
  const views = ['chase', 'hood', 'cinema'];
  const press = (name) => {
    if (name === 'camera') { state.view = views[(views.indexOf(state.view) + 1) % views.length]; placed = false; }
    if (name === 'restart') line();
  };
  const down = (e) => {
    if (/^(Arrow|Space)/.test(e.code)) e.preventDefault?.();
    if (!e.repeat) { if (e.code === 'KeyC') press('camera'); if (e.code === 'KeyR') press('restart'); if (e.code === 'KeyM') { muted = !muted; sonic?.mute(muted); } }
    keys.add(e.code);
  };
  const up = (e) => keys.delete(e.code), blur = () => { keys.clear(); buttons.clear(); };
  globalThis.addEventListener?.('keydown', down); globalThis.addEventListener?.('keyup', up); globalThis.addEventListener?.('blur', blur);
  const held = (name, ...codes) => buttons.has(name) || codes.some((c) => keys.has(c));
  const own = () => ({
    throttle: (held('up', 'ArrowUp', 'KeyW') ? 1 : 0) - (held('down', 'ArrowDown', 'KeyS') ? 1 : 0),
    steer: (held('right', 'ArrowRight', 'KeyD') ? 1 : 0) - (held('left', 'ArrowLeft', 'KeyA') ? 1 : 0),
    brake: false, handbrake: held('hand', 'Space'),
  });
  const screen = hud ? nightScreen(parent, buttons, (name, on) => { if (name === 'camera' || name === 'restart') { if (on) press(name); } else if (on) buttons.add(name); else buttons.delete(name); }) : null;
  const sonic = sound && typeof window !== 'undefined' ? soundscape({ engine: typeof sound === 'string' ? sound : 'car' }) : null;
  const release = keepContext(renderer, { restored: () => was.set(0, 0) });

  const want = new THREE.Vector3(), look = new THREE.Vector3(), eyeAt = new THREE.Vector3(), lookAt = new THREE.Vector3(), velocity = new THREE.Vector3(), lastEye = new THREE.Vector3();
  let shown = 1, drawnPhase = '', placed = false, shot = 0, shotTime = 0, chaseWay = 0;
  const local = (car, x, y, z, out) => out.set(x, y, z).applyQuaternion(car.holder.quaternion).add(car.holder.position);
  const film = (dt) => {
    const fast = Math.min(1, Math.abs(player.v) / 60);
    let fov = 55, stiff = 12, bank = 0;
    if (state.view === 'hood') { local(player, 0, 1.12, 0.35, want); local(player, 0, 0.75, 14, look); stiff = 0; fov = 68 + fast * 8; }
    else if (state.view === 'cinema') {
      shotTime += dt; if (shotTime > 6) { shotTime = 0; shot = (shot + 1) % 3; placed = false; }
      if (shot === 0) { local(player, 2.3, 0.8, 5.6, want); local(player, -0.7, 0.72, -1.5, look); fov = 44; stiff = 0; bank = -0.04; }
      else if (shot === 1) { local(player, 5.6, 1.15, 1.6, want); local(player, 0, 0.7, 0.6, look); fov = 40; stiff = 0; }
      else { local(player, -2.2, 3.2, -10, want); local(player, 0, 0.4, 14, look); fov = 46; stiff = 6; }
    } else {
      // Held to the car itself so it never slips out of view; only its direction eases.
      const heading = player.holder.rotation.y;
      chaseWay += Math.atan2(Math.sin(heading - chaseWay), Math.cos(heading - chaseWay)) * (placed ? 1 - Math.exp(-dt * 5) : 1);
      const back = 5.7 + fast * 0.5, dx = Math.sin(chaseWay), dz = Math.cos(chaseWay), at = player.holder.position;
      want.set(at.x - dx * back, at.y + 1.9, at.z - dz * back);
      look.set(at.x + dx * 7, at.y + 0.75 + nightSpot(course, player.s, 0, {}).slope * 6, at.z + dz * 7);
      fov = 56 + fast * 11; stiff = 0;
    }
    // Before the start the camera comes round from the front to the chase place.
    if (state.phase === 'count' && state.view === 'chase') {
      const k = nightSmooth(1.6, 0.15, state.count);
      const turn = -0.55 - k * 2.59, far = 6.4 + k * 0.4;
      local(player, Math.sin(turn) * far, 0.72 + k * 1.35, Math.cos(turn) * far, want);
      local(player, 0, 0.75, k * 8, look); fov = 46 + k * 9; stiff = 0;
    }
    if (!placed || !stiff) { eyeAt.copy(want); lookAt.copy(look); placed = true; }
    else { eyeAt.lerp(want, 1 - Math.exp(-dt * stiff)); lookAt.lerp(look, 1 - Math.exp(-dt * stiff * 1.6)); }
    camera.position.copy(eyeAt);
    if (player.hit > 2 || player.drift > 4) camera.position.y += (Math.random() - 0.5) * 0.04;
    camera.lookAt(lookAt); camera.rotateZ(bank);
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * (stiff ? Math.min(1, dt * 4) : 1); camera.updateProjectionMatrix(); was.set(0, 0); }
  };

  const order = new THREE.Vector3(), tail = new THREE.Vector3();
  const place = (car, dt) => {
    const at = nightSpot(course, car.s, car.u, spot);
    car.holder.position.set(at.x, at.y + 0.02, at.z);
    car.holder.rotation.set(-Math.atan(at.slope) * Math.cos(car.a), at.heading + car.a + (car.w ? Math.atan2(-car.w, Math.max(8, Math.abs(car.v))) * 0.6 : 0), Math.atan(at.bank) * Math.cos(car.a));
    car.body.userData.roll?.(car.v * dt, -car.steer * 0.24);
    // Spray from the rear wheels, more the faster.
    const fast = Math.abs(car.v);
    if (fast < 6 || camera.position.distanceTo(car.holder.position) > 90) return;
    const many = Math.min(16, Math.round(fast * dt * (car.player ? 9 : 4)) + (car.drift > 3 ? 5 : 0));
    car.holder.updateMatrixWorld();
    for (let i = 0; i < many; i += 1) {
      const side = i % 2 ? 1 : -1, red = Math.random() < 0.55;
      local(car, side * (0.78 + Math.random() * 0.25), 0.12 + Math.random() * 0.18, -1.5 - Math.random() * 1.2, tail);
      order.set(side * (0.4 + Math.random() * 2.8), 0.8 + Math.random() * (red ? 3.8 : 2.4), fast * (0.35 + Math.random() * 0.4)).applyQuaternion(car.holder.quaternion);
      const colour = red ? [0.75, 0.07, 0.035, 0.22] : [0.085, 0.115, 0.15, 0.3];
      throwSpray(tail.x, tail.y, tail.z, order.x, order.y, order.z, colour, 0.2 + Math.random() * (red ? 0.5 : 1.1), 0.35 + Math.random() * 0.4);
    }
  };

  const update = (dt = 1 / 60, input) => {
    if (gone) return state;
    dt = nightClamp(dt, 0, 0.05);
    state.seconds += dt; state.flash = Math.max(0, state.flash - dt);
    const wanted = input || own();
    const racing = state.phase !== 'count';
    if (!racing) { state.count -= dt; if (state.count <= 0) { state.phase = 'race'; state.message = 'GO'; state.flash = 1; } }
    else if (state.phase === 'race') state.time += dt;
    for (const car of cars) {
      const lapWas = car.lap;
      if (racing) {
        const drive = car === player && state.phase === 'race' ? wanted : nightRival(car, course, cars, car.skill || 0.85);
        // A field that keeps together: far ahead eases off, far behind pushes harder.
        if (!car.player) { const gap = nightProgress(car, course) - nightProgress(player, course); car.power = nightClamp(15.5 - gap * 0.03, 11, 19); car.top = nightClamp(68 - gap * 0.05, 52, 76); }
        nightStep(car, drive, course, dt);
      }
      if (car.lap > lapWas && car === player && state.phase === 'race') {
        const took = state.time - state.lapStart; state.lapStart = state.time;
        if (!state.best || took < state.best) state.best = took;
        if (car.lap >= state.laps) state.phase = 'done';
        else { state.message = car.lap === state.laps - 1 ? 'FINAL LAP' : `LAP ${car.lap + 1}`; state.flash = 2; }
      }
      if (car.lap >= state.laps && !car.done) car.done = state.time;
    }
    // Cars shoulder each other apart.
    for (let i = 0; i < cars.length; i += 1) for (let j = i + 1; j < cars.length; j += 1) {
      const a = cars[i], b = cars[j];
      let gap = b.s - a.s;
      if (gap > course.length / 2) gap -= course.length; else if (gap < -course.length / 2) gap += course.length;
      const side = b.u - a.u;
      if (Math.abs(gap) < 4.4 && Math.abs(side) < 2.05) {
        const push = (2.05 - Math.abs(side)) * 0.5 * (side >= 0 ? 1 : -1);
        a.u = nightClamp(a.u - push, -6, 6); b.u = nightClamp(b.u + push, -6, 6);
        const [behind, ahead] = gap > 0 ? [a, b] : [b, a];
        if (behind.v > ahead.v && Math.abs(side) < 1.6) { const k = (behind.v - ahead.v) * 0.4; behind.v -= k; ahead.v += k * 0.6; if (behind.player || ahead.player) sonic?.impact(k); }
      }
    }
    if (state.phase !== 'done') state.position = 1 + cars.slice(1).filter((c) => nightProgress(c, course) > nightProgress(player, course)).length;
    state.lap = player.lap + 1; state.speed = player.v;
    state.gear = 1 + Math.min(6, Math.floor(Math.max(0, player.v) / 12));
    const inGear = (Math.max(0, player.v) % 12) / 12;
    if (player.hit > 2) sonic?.impact(player.hit);
    sonic?.update({ rpm: racing ? 1800 + inGear * 4200 + state.gear * 200 : 1200 + Math.max(0, wanted.throttle || 0) * 4000, throttle: Math.max(0, wanted.throttle || 0), speed: player.v, slide: player.drift, rain: 1 });

    for (const car of cars) place(car, dt);
    player.holder.updateMatrixWorld();
    const braking = (wanted.throttle || 0) < 0 || wanted.brake;
    tailGlow.intensity = braking ? 34 : 14;
    film(dt);
    // A lamp glows only toward the side it faces, never through the body from behind.
    for (const car of cars) {
      const facing = (camera.position.x - car.holder.position.x) * Math.sin(car.holder.rotation.y) + (camera.position.z - car.holder.position.z) * Math.cos(car.holder.rotation.y);
      const size = car.spark.geometry.attributes.size, head = nightSmooth(-0.5, 2, facing) * 0.75, back = nightSmooth(0.5, -2, facing) * 0.6;
      size.array.set([head, head, back, back]); size.needsUpdate = true;
    }
    for (const car of cars) car.holder.visible = car.player || camera.position.distanceTo(car.holder.position) > 3.6;

    // Lamps and cars nearest the eye light the road.
    camera.getWorldDirection(order);
    const ax = camera.position.x + order.x * 26, az = camera.position.z + order.z * 26;
    const nearLamps = lampList.map((l) => [(l[0] - ax) ** 2 + (l[2] - az) ** 2, l]).sort((a, b) => a[0] - b[0]);
    roadUniforms.lamps.value.forEach((v, i) => v.set(...(nearLamps[i]?.[1] || [0, -999, 0])));
    posts.forEach((light, i) => light.position.set(...(nearLamps[i]?.[1] || [0, -999, 0])));
    roadUniforms.cars.value.forEach((v, i) => {
      const car = cars[i];
      if (!car) { v.set(0, 0, 0, 0); return; }
      v.set(car.holder.position.x, car.holder.position.y, car.holder.position.z, 1);
      roadUniforms.ways.value[i].set(Math.sin(car.holder.rotation.y), Math.cos(car.holder.rotation.y));
    });
    roadUniforms.time.value = state.seconds; skyMaterial.uniforms.time.value = state.seconds;
    rainUniforms.time.value = state.seconds % 600;
    velocity.copy(camera.position).sub(lastEye).divideScalar(Math.max(dt, 1e-3));
    if (velocity.length() > 120) velocity.set(0, 0, 0);
    lastEye.copy(camera.position);
    rainUniforms.eye.value.copy(camera.position); rainUniforms.move.value.lerp(velocity, 0.3);
    local(player, 0, 0.75, 2.1, rainUniforms.head.value);
    rainUniforms.way.value.set(0, 0, 1).applyQuaternion(player.holder.quaternion);
    sky.position.copy(camera.position); ridges.position.set(camera.position.x, camera.position.y * 0.5 - 6, camera.position.z);

    for (let i = 0; i < SPRAY; i += 1) {
      if (spray.age[i] > spray.life[i]) { spray.size[i] = 0; continue; }
      spray.age[i] += dt;
      const k = i * 3, drag = Math.exp(-dt * 2.2);
      spray.v[k] *= drag; spray.v[k + 2] *= drag; spray.v[k + 1] = spray.v[k + 1] * drag - 6 * dt;
      spray.at[k] += spray.v[k] * dt; spray.at[k + 1] += spray.v[k + 1] * dt; spray.at[k + 2] += spray.v[k + 2] * dt;
      spray.size[i] *= 1 + dt * 2.4;
      const left = Math.max(0, 1 - spray.age[i] / spray.life[i]);
      spray.tint[i * 4 + 3] = left * 0.3;
      const fade = Math.exp(-dt * 2.6);
      spray.tint[i * 4] *= fade; spray.tint[i * 4 + 1] *= fade; spray.tint[i * 4 + 2] *= fade;
    }
    for (const name of ['position', 'size', 'tint']) sprayGeometry.attributes[name].needsUpdate = true;

    for (const chunk of chunks) {
      const c = chunk.mesh.boundingSphere.center, d = Math.hypot(c.x - camera.position.x, c.z - camera.position.z);
      const reachNow = [1, 0.85, 0.75, 0.6][level];
      chunk.mesh.visible = d < chunk.to * reachNow + 30 && (chunk.from === undefined || d >= chunk.from * reachNow + 30);
    }
    if ((shown += dt) > 0.08 || state.phase !== drawnPhase) { shown = 0; drawnPhase = state.phase; screen?.draw(state, course, cars, [...credits].join(' - ')); }
    return state;
  };

  return {
    state, course, cars, group: world, missing,
    get ready() { return Promise.all(joining).then(() => warmUp(renderer, scene, camera)).then(() => missing); },
    get credits() { return [...credits].join(' - '); },
    get quality() { return level; }, set quality(to) { lower(to); },
    update,
    setView(name) { if (views.includes(name)) { state.view = name; placed = false; shot = 0; shotTime = 0; } },
    restart: line,
    render(dt = 1 / 60) {
      if (gone) return;
      resize(); pace(); turns += 1;
      if (level < 3 || turns % 2) drawMirror();
      frame.render(dt);
    },
    dispose() {
      if (gone) return;
      gone = true;
      globalThis.removeEventListener?.('keydown', down); globalThis.removeEventListener?.('keyup', up); globalThis.removeEventListener?.('blur', blur);
      screen?.dispose(); sonic?.dispose(); release(); frame.dispose(); lensPass?.material?.dispose?.(); mirrorTarget.dispose(); studio.dispose(); headlamps.dispose?.();
      for (const thing of things) thing.dispose?.();
      // The cars' own shapes and pictures.
      for (const car of cars) car.body.traverse((o) => {
        if (!o.isMesh) return;
        o.geometry?.dispose();
        for (const m of [].concat(o.material)) { for (const value of Object.values(m)) if (value?.isTexture && value !== studio.texture) value.dispose(); m.dispose(); }
      });
      scene.remove(world); scene.fog = kept.fog; scene.background = kept.background; scene.environment = kept.environment;
      renderer.shadowMap.enabled = kept.shadows; renderer.setPixelRatio(kept.ratio);
      camera.near = kept.near; camera.far = kept.far; camera.fov = kept.fov; camera.updateProjectionMatrix();
    },
  };
}

export { nightDrive };
// For tests only: not part of what an app imports.
export { nightCourse, nightSpot, nightCar, nightStep, nightRival, nightProgress, nightLand, nightCut };
