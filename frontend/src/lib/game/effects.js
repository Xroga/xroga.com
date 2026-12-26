/*
 * Film-like effects drawn with shaders, no pictures to download: fire and smoke marched through a volume of noise,
 * explosions with a shockwave and debris, sparks, embers, snow and dust, ribbons, spell shots, shields, portals, a
 * black hole that bends what is behind it, and lightning. cinematicFrame() adds bloom, grade and motion blur.
 * Xroga's own code; three.js (and its pass classes) are handed in.
 *
 * const fx = effects(THREE, scene, { camera, quality: 1 });
 * fx.fire({ at: [0, 0, 0], size: 1.2, high: 2 }); fx.explosion({ at: [3, 1, 0], size: 3 });
 * fx.spell({ from, to, kind: 'fire', onHit: (where) => {} });
 * each frame: fx.update(seconds);   on leaving: fx.dispose();
 */

/** Spell colours: the bright heart, the body and the deep edge, above 1 so that bloom catches them. */
const FX_KINDS = {
  fire: { heart: [4.6, 2.9, 1], body: [2.4, 0.72, 0.1], edge: [0.75, 0.08, 0.01], light: '#ff8a3a' },
  frost: { heart: [5, 8, 9], body: [0.7, 2.6, 4.8], edge: [0.08, 0.35, 1.1], light: '#7fd4ff' },
  arcane: { heart: [8, 6, 10], body: [3, 0.9, 5.5], edge: [0.6, 0.08, 1.4], light: '#b56bff' },
  void: { heart: [2.4, 1.2, 4], body: [0.9, 0.1, 2.2], edge: [0.12, 0, 0.35], light: '#6a35d9' },
  holy: { heart: [9, 8.2, 5.5], body: [4, 2.9, 0.9], edge: [1.1, 0.6, 0.08], light: '#ffd27a' },
  poison: { heart: [6, 9, 3], body: [1.2, 4, 0.5], edge: [0.1, 0.8, 0.05], light: '#7dff5a' },
};

/** The same small random numbers for the same seed, 0 to 1. */
function fxRandom(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** A jagged path from one point to another by halving and shoving: 2^depth + 1 points, the ends exact. */
function fxBolt(from, to, { depth = 6, spread = 0.18, seed = 1 } = {}) {
  const luck = fxRandom(seed);
  let points = [[...from], [...to]], shove = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) * spread;
  for (let level = 0; level < depth; level += 1) {
    const next = [points[0]];
    for (let i = 1; i < points.length; i += 1) {
      const a = points[i - 1], b = points[i];
      next.push([0, 1, 2].map((k) => (a[k] + b[k]) / 2 + (luck() - 0.5) * 2 * shove), b);
    }
    points = next; shove *= 0.52;
  }
  return points;
}

/** Where a thrown speck is after age seconds, slowed by drag and pulled by gravity (the same sum as the shader). */
function fxFlight(start, speed, age, { drag = 1.2, gravity = -9 } = {}) {
  const k = Math.max(0.001, drag), go = (1 - Math.exp(-k * age)) / k;
  return [0, 1, 2].map((i) => start[i] + speed[i] * go + (i === 1 ? (gravity / k) * (age - go) : 0));
}

/** Two tileable fields of soft noise, side by side in a cube of side n (two bytes a place). */
function fxNoiseVolume(n = 48, seed = 5) {
  const luck = fxRandom(seed), out = new Uint8Array(n * n * n * 2), layers = [4, 8, 16], tables = [0, 1].map(() => layers.map((c) => Float32Array.from({ length: c * c * c }, luck)));
  const raw = [new Float32Array(n * n * n), new Float32Array(n * n * n)];
  for (let channel = 0; channel < 2; channel += 1) for (let layer = 0; layer < layers.length; layer += 1) {
    const c = layers[layer], table = tables[channel][layer], weight = 0.55 ** layer;
    const at = Array.from({ length: n }, (_, i) => { const f = (i / n) * c, lo = Math.floor(f), t = f - lo; return [lo % c, (lo + 1) % c, t * t * (3 - 2 * t)]; });
    let o = 0;
    for (let z = 0; z < n; z += 1) for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1, o += 1) {
      const [x0, x1, u] = at[x], [y0, y1, v] = at[y], [z0, z1, w] = at[z], a = z0 * c * c, b = z1 * c * c, p = y0 * c, q = y1 * c;
      const near = (table[a + p + x0] * (1 - u) + table[a + p + x1] * u) * (1 - v) + (table[a + q + x0] * (1 - u) + table[a + q + x1] * u) * v;
      const far = (table[b + p + x0] * (1 - u) + table[b + p + x1] * u) * (1 - v) + (table[b + q + x0] * (1 - u) + table[b + q + x1] * u) * v;
      raw[channel][o] += (near + (far - near) * w) * weight;
    }
  }
  for (let channel = 0; channel < 2; channel += 1) {
    let low = Infinity, high = -Infinity;
    for (const v of raw[channel]) { if (v < low) low = v; if (v > high) high = v; }
    for (let i = 0; i < raw[channel].length; i += 1) out[i * 2 + channel] = Math.round(((raw[channel][i] - low) / (high - low || 1)) * 255);
  }
  return out;
}

const FX_END = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';

const FX_VOLUME_VERTEX = `varying vec3 vPlace; varying vec3 vEye;
void main() {
  vPlace = position;
  vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/* mode 0 fire, 1 smoke, 2 a burst that rolls outward and cools. Colour comes out already multiplied by cover. */
const FX_VOLUME_FRAGMENT = `precision highp sampler3D;
uniform sampler3D noise; uniform float time, mode, age, seed, power, cover; uniform vec3 heart, body, edge, soot, under;
varying vec3 vPlace; varying vec3 vEye;
vec2 field(vec3 p) { return texture(noise, p).rg; }
float sootAt; float heatAt;
void sampleAt(vec3 p) {
  vec3 flow = vec3(seed * 0.37, -time, seed * 0.19);
  if (mode < 0.5) {
    float h = p.y + 0.5;
    vec2 warp = field(p * vec3(0.9, 0.55, 0.9) + flow * vec3(1.0, 0.75, 1.0)) - 0.5;
    vec3 q = p + vec3(warp.x, 0.0, warp.y) * (0.12 + h * 0.55);
    float n = field(q * vec3(1.9, 1.05, 1.9) + flow * 1.35).r, fine = field(q * vec3(4.3, 2.4, 4.3) + flow * 2.3).g;
    float wide = 0.36 * (1.0 - h * 0.78) * smoothstep(0.0, 0.14, h) + 0.02;
    float body_ = wide - length(q.xz) + (n - 0.52) * 0.42 + (fine - 0.5) * 0.2 - max(h - 0.55, 0.0) * 0.22;
    float flame = smoothstep(0.0, 0.13, body_) * smoothstep(1.0, 0.7, h) * smoothstep(0.0, 0.05, h);
    heatAt = flame * clamp(1.12 - h * 1.15 + (fine - 0.5) * 0.7 + body_ * 1.1, 0.05, 1.0);
    sootAt = smoothstep(-0.06, 0.16, body_) * smoothstep(0.42, 0.8, h) * smoothstep(1.0, 0.8, h) * fine * 0.55;
  } else if (mode < 1.5) {
    float h = p.y + 0.5;
    vec2 warp = field(p * 0.8 + flow * 0.22) - 0.5;
    vec3 q = p + vec3(warp.x, warp.y * 0.4, warp.y) * 0.34;
    float n = field(q * 1.7 + flow * 0.3).r, fine = field(q * 4.1 + flow * 0.5).g;
    float wide = 0.12 + h * 0.27;
    float d = wide - length(q.xz) + (n - 0.5) * 0.62 + (fine - 0.5) * 0.26;
    sootAt = smoothstep(0.0, 0.2, d) * smoothstep(0.0, 0.2, h) * smoothstep(1.0, 0.55, h);
    heatAt = 0.0;
  } else {
    float grow = 0.14 + 0.34 * (1.0 - exp(-age * 5.0));
    vec3 q = p - vec3(0.0, age * 0.06, 0.0);
    vec3 dir = q / (length(q) + 1e-4);
    vec2 lobes = field(dir * 0.7 + vec3(seed * 0.13) + vec3(0.0, -age * 0.12, 0.0));
    float fine = field(q * 3.6 + vec3(seed) - dir * age * 0.5).g;
    float d = grow * (0.5 + lobes.x * 0.62) - length(q) + (fine - 0.5) * 0.17;
    vec3 rim = abs(p);
    float shell = smoothstep(0.0, 0.075, d) * smoothstep(0.5, 0.4, max(max(rim.x, rim.y), rim.z));
    float cool = exp(-age * 1.6);
    heatAt = shell * clamp(cool * 1.5 - 0.35 + (fine - 0.5) * 1.5 + lobes.y * 0.35 - d * 1.2, 0.0, 1.0);
    sootAt = shell * clamp(age * 1.7 - 0.12, 0.0, 1.0) * (0.8 + fine * 1.4);
  }
}
vec3 glowOf(float t) {
  vec3 c = mix(vec3(0.0), edge, smoothstep(0.0, 0.3, t));
  c = mix(c, body, smoothstep(0.25, 0.65, t));
  return mix(c, heart, smoothstep(0.66, 1.0, t));
}
void main() {
  vec3 ray = normalize(vPlace - vEye), inv = 1.0 / ray;
  vec3 a = (-0.5 - vEye) * inv, b = (0.5 - vEye) * inv, lo = min(a, b), hi = max(a, b);
  float near = max(max(max(lo.x, lo.y), lo.z), 0.0), far = min(min(hi.x, hi.y), hi.z);
  if (far <= near) discard;
  float stride = (far - near) / float(STEPS);
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float t = near + stride * jitter;
  vec3 colour = vec3(0.0); float held = 0.0;
  for (int i = 0; i < STEPS; i++) {
    vec3 p = vEye + ray * t;
    sampleAt(p);
    float heat = heatAt, soot_ = sootAt;
    if (heat > 0.003 || soot_ > 0.003) {
      float thick = soot_ * (mode > 0.5 && mode < 1.5 ? 6.5 : 7.0) + heat * 2.2;
      float take = 1.0 - exp(-thick * stride);
      vec3 lit = soot;
      if (soot_ > 0.003) {
        sampleAt(p + vec3(0.03, 0.09, 0.02));
        lit = soot * (0.35 + 1.1 * (1.0 - clamp(sootAt * 1.6, 0.0, 1.0))) * (0.6 + 0.8 * smoothstep(-0.4, 0.5, p.y));
        lit += under * pow(1.0 - clamp(p.y + 0.5, 0.0, 1.0), 2.0);
      }
      colour += (1.0 - held) * (glowOf(heat) * stride * 1.15 * power + lit * take * step(0.003, soot_));
      held += (1.0 - held) * take * min(1.0, cover);
      if (held > 0.97) break;
    }
    t += stride;
  }
  if (mode > 1.5) { float fade = smoothstep(2.2, 0.8, age); colour *= fade; held *= fade; }
  if (held < 0.002 && dot(colour, colour) < 0.00001) discard;
  gl_FragColor = vec4(colour, held * cover);
  ${FX_END}
}`;

/* Every speck of one kind is one draw; the card works out where each is from how it was thrown. */
const FX_SPECK_VERTEX = `attribute vec3 aFrom, aSpeed, aColour; attribute vec4 aLife;
uniform float time, drag, gravity, stretch, wobble, swell;
varying vec2 vAt; varying vec3 vColour; varying float vAge, vSeed;
void main() {
  float age = time - aLife.x, k = max(drag, 0.001), part = age / max(aLife.y, 0.001);
  vAt = position.xy * 2.0; vColour = aColour; vAge = part; vSeed = aLife.w;
  if (age < 0.0 || part >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float go = (1.0 - exp(-k * age)) / k;
  vec3 p = aFrom + aSpeed * go + vec3(0.0, gravity / k * (age - go), 0.0);
  p += wobble * vec3(sin(age * 3.1 + aLife.w * 31.0), sin(age * 2.3 + aLife.w * 17.0) * 0.5, cos(age * 2.7 + aLife.w * 47.0));
  vec3 speed = aSpeed * exp(-k * age) + vec3(0.0, gravity / k * (1.0 - exp(-k * age)), 0.0);
  vec4 view = viewMatrix * vec4(p, 1.0);
  float size = aLife.z * (1.0 + part * swell);
  vec2 quad = position.xy * size;
  if (stretch > 0.0) {
    vec2 along = (viewMatrix * vec4(speed, 0.0)).xy; float fast = length(along);
    along = fast > 0.001 ? along / fast : vec2(0.0, 1.0);
    quad = along * position.y * (size + fast * stretch) + vec2(along.y, -along.x) * position.x * size * (1.0 - part * 0.6);
  }
  view.xy += quad;
  gl_Position = projectionMatrix * view;
}`;

const FX_SPECK_FRAGMENT = `precision highp sampler3D;
uniform sampler3D noise; uniform float puff, time, fadeIn;
varying vec2 vAt; varying vec3 vColour; varying float vAge, vSeed;
void main() {
  float r = length(vAt);
  float fade = smoothstep(0.0, fadeIn, vAge) * (1.0 - smoothstep(0.55, 1.0, vAge));
  if (puff > 0.5) {
    float n = texture(noise, vec3(vAt * 0.34 + vSeed, vSeed * 3.0 + time * 0.07)).r;
    float a = smoothstep(1.0, 0.1, r + (n - 0.5) * 1.3) * fade * 0.55;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vColour * (0.7 + n * 0.6 + vAt.y * 0.18) * a, a);
  } else {
    float a = exp(-r * r * 4.5) * fade * step(r, 1.0);
    if (a < 0.004) discard;
    gl_FragColor = vec4(vColour * a, 0.0);
  }
  ${FX_END}
}`;

const FX_PLAIN_VERTEX = `varying vec2 vUv; varying vec3 vPlace; varying vec3 vFace; varying vec3 vWay;
void main() {
  vUv = uv; vPlace = position;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vFace = normalize(mat3(modelMatrix) * normal); vWay = cameraPosition - world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

/* A flat glow that always faces the viewer. ring draws a halo with a thin bright circle in it. */
const FX_GLOW_VERTEX = `varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 centre = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vec2 size = vec2(length(modelMatrix[0].xyz), length(modelMatrix[1].xyz));
  centre.xy += position.xy * size;
  gl_Position = projectionMatrix * centre;
}`;

const FX_GLOW_FRAGMENT = `uniform vec3 colour; uniform float strength, ring, time; varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0; float r = length(p); if (r > 1.0) discard;
  float a = exp(-r * r * 7.0) * (1.0 - r);
  if (ring > 0.0) {
    float turn = atan(p.y, p.x);
    a = exp(-pow((r - ring) * 34.0, 2.0)) * (1.0 + 0.35 * sin(turn * 3.0 - time * 2.0)) + exp(-pow((r - ring) * 7.0, 2.0)) * 0.22;
    a *= step(ring * 0.93, r);
  }
  gl_FragColor = vec4(colour * a * strength, 0.0);
  ${FX_END}
}`;

const FX_RIBBON_FRAGMENT = `precision highp sampler3D;
uniform sampler3D noise; uniform vec3 heart, body, edge; uniform float time, strength, flow; varying vec2 vUv;
void main() {
  float side = abs(vUv.y * 2.0 - 1.0), along = vUv.x;
  float n = texture(noise, vec3(along * 1.6 - time * flow, vUv.y * 0.7, time * 0.11)).r;
  float a = smoothstep(1.0, 0.15, side + (n - 0.5) * 1.4 * flow) * along;
  if (a < 0.005) discard;
  vec3 c = mix(edge, body, smoothstep(0.1, 0.6, a));
  c = mix(c, heart, smoothstep(0.7, 1.0, (1.0 - side) * along));
  gl_FragColor = vec4(c * a * strength, 0.0);
  ${FX_END}
}`;

const FX_SHIELD_FRAGMENT = `uniform vec3 colour, rim; uniform float time, strength; uniform vec4 hits[4]; varying vec3 vPlace; varying vec3 vFace; varying vec3 vWay;
float hexEdge(vec2 p) {
  const vec2 s = vec2(1.0, 1.7320508);
  vec2 a = mod(p, s) - s * 0.5, b = mod(p - s * 0.5, s) - s * 0.5;
  vec2 g = dot(a, a) < dot(b, b) ? a : b; g = abs(g);
  return smoothstep(0.40, 0.49, max(dot(g, normalize(s)), g.x));
}
void main() {
  vec3 n = normalize(vPlace), w = pow(abs(n), vec3(6.0)); w /= (w.x + w.y + w.z);
  float hex = hexEdge(n.zy * 7.0) * w.x + hexEdge(n.xz * 7.0) * w.y + hexEdge(n.xy * 7.0) * w.z;
  float fresnel = pow(1.0 - abs(dot(normalize(vFace), normalize(vWay))), 2.6);
  float struck = 0.0;
  for (int i = 0; i < 4; i++) {
    float age = time - hits[i].w; if (age < 0.0 || age > 0.9) continue;
    float d = acos(clamp(dot(n, hits[i].xyz), -1.0, 1.0));
    struck += (exp(-pow((d - age * 2.6) * 7.0, 2.0)) + exp(-d * d * 14.0) * (1.0 - age)) * (1.0 - age / 0.9);
  }
  float sweep = 0.5 + 0.5 * sin(n.y * 9.0 - time * 3.0);
  float a = fresnel * 0.9 + hex * (0.07 + fresnel * 0.45 + sweep * 0.06 + struck * 1.3) + struck * 0.35;
  gl_FragColor = vec4(mix(colour, rim, clamp(fresnel + struck, 0.0, 1.0)) * a * strength, 0.0);
  ${FX_END}
}`;

const FX_SWIRL_FRAGMENT = `precision highp sampler3D;
uniform sampler3D noise; uniform vec3 heart, body, edge; uniform float time, strength, disc; varying vec2 vUv; varying vec3 vPlace;
void main() {
  float r, turn;
  if (disc > 0.5) { r = length(vPlace.xy); turn = atan(vPlace.y, vPlace.x); }
  else { vec2 p = vUv * 2.0 - 1.0; r = length(p); turn = atan(p.y, p.x); }
  if (disc > 0.5) {
    float k = clamp((r - 1.35) / 2.3, 0.0, 1.0);
    float spin = turn + time * 1.7 / (0.35 + r * r * 0.22);
    float n = texture(noise, vec3(cos(spin) * 0.55, sin(spin) * 0.55, r * 0.85 - time * 0.12)).r;
    float fine = texture(noise, vec3(cos(spin) * 1.3, sin(spin) * 1.3, r * 2.6)).g;
    float a = smoothstep(0.0, 0.09, k) * pow(1.0 - k, 1.6) * (0.25 + n * n * 2.0 + fine * 0.5);
    float beam = 1.0 + 0.75 * cos(turn - 0.4);
    vec3 c = mix(heart, body, smoothstep(0.0, 0.28, k)); c = mix(c, edge, smoothstep(0.25, 0.85, k));
    gl_FragColor = vec4(c * a * beam * strength, 0.0);
  } else {
    if (r > 1.0) discard;
    float twist = turn * 1.0 + 2.6 / (r + 0.28) - time * 1.9;
    float n = texture(noise, vec3(cos(twist) * 0.34, sin(twist) * 0.34, r * 0.9 + time * 0.18)).r;
    float m = texture(noise, vec3(cos(twist * 2.0) * 0.5, sin(twist * 2.0) * 0.5, r * 2.0 - time * 0.3)).g;
    float arms = smoothstep(0.42, 0.95, n * 0.75 + m * 0.45);
    float rim = exp(-pow((r - 0.9) * 9.0, 2.0));
    vec3 deep = edge * 0.12 * r;
    vec3 c = deep + body * arms * r * 0.8 + heart * rim * (0.35 + m) * 0.7 + heart * exp(-r * r * 30.0) * 0.6;
    float a = smoothstep(1.0, 0.94, r);
    gl_FragColor = vec4(c * a * strength, a * smoothstep(0.0, 0.5, strength));
  }
  ${FX_END}
}`;

const FX_WAVE_FRAGMENT = `precision highp sampler3D;
uniform sampler3D noise; uniform vec3 colour; uniform float strength, flat_; varying vec2 vUv; varying vec3 vPlace; varying vec3 vFace; varying vec3 vWay;
void main() {
  float a;
  if (flat_ > 0.5) {
    float r = length(vPlace.xy), turn = atan(vPlace.y, vPlace.x);
    float n = texture(noise, vec3(cos(turn) * 1.4, sin(turn) * 1.4, r * 1.3)).r;
    a = (exp(-pow((r - 0.94) * 30.0, 2.0)) + smoothstep(0.35, 0.93, r) * smoothstep(1.0, 0.94, r) * n * n * 0.7);
  } else {
    a = pow(1.0 - abs(dot(normalize(vFace), normalize(vWay))), 3.0) * 0.45;
  }
  gl_FragColor = vec4(colour * a * strength, 0.0);
  ${FX_END}
}`;

const FX_FALL_VERTEX = `attribute vec4 aSeed; uniform vec3 area, middle, drift; uniform float time, size, wobble;
varying float vSeed; varying float vNear;
void main() {
  vSeed = aSeed.w;
  vec3 p = aSeed.xyz * area + drift * time * (0.6 + aSeed.w * 0.8);
  p += wobble * vec3(sin(time * (0.7 + aSeed.w) + aSeed.x * 40.0), sin(time * 0.5 + aSeed.z * 30.0) * 0.4, cos(time * 0.9 + aSeed.y * 50.0));
  p = mod(p - middle + area * 0.5, area) - area * 0.5 + middle;
  vec4 view = viewMatrix * vec4(p, 1.0);
  vNear = smoothstep(0.3, 2.5, -view.z);
  view.xy += position.xy * size * (0.5 + aSeed.w);
  gl_Position = projectionMatrix * view;
}`;

/** Everything for one scene's effects. quality 0 marches fewer steps and throws fewer specks. */
function effects(THREE, scene, { camera, quality = 1, lights = 5, seed = 11 } = {}) {
  const luck = fxRandom(seed), live = new Set(), lenses = [], root = new THREE.Group(); root.name = 'xroga-effects'; scene.add(root);
  const side = 48, noise = new THREE.Data3DTexture(fxNoiseVolume(side, seed), side, side, side);
  noise.format = THREE.RGFormat; noise.type = THREE.UnsignedByteType; noise.wrapS = noise.wrapT = noise.wrapR = THREE.RepeatWrapping;
  noise.minFilter = noise.magFilter = THREE.LinearFilter; noise.unpackAlignment = 1; noise.needsUpdate = true;
  const plane = new THREE.PlaneGeometry(1, 1), cube = new THREE.BoxGeometry(1, 1, 1), ball = new THREE.SphereGeometry(1, quality ? 40 : 24, quality ? 28 : 16);
  const clock = { value: 0 }, v3 = (a) => (a?.isVector3 ? a.clone() : new THREE.Vector3(...(a || [0, 0, 0])));
  const hdr = (c, k = 1) => (Array.isArray(c) ? new THREE.Color().setRGB(c[0] * k, c[1] * k, c[2] * k) : new THREE.Color(c).multiplyScalar(k));
  const kindOf = (name) => FX_KINDS[name] || FX_KINDS.fire;
  const shader = (vertexShader, fragmentShader, uniforms, more = {}) => new THREE.ShaderMaterial({
    vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, ...more,
  });

  // A fixed set of lamps, so that no shader has to be built again when something flashes.
  const lamps = Array.from({ length: lights }, () => { const l = new THREE.PointLight('#ffffff', 0, 14, 1.8); root.add(l); return { light: l, owner: null }; });
  const borrow = (owner, colour, distance) => {
    const slot = lamps.find((l) => !l.owner) || lamps.find((l) => l.owner.brief);
    if (!slot) return null;
    slot.owner = owner; slot.light.color.set(colour); slot.light.distance = distance; return slot.light;
  };
  const giveBack = (owner) => { for (const slot of lamps) if (slot.owner === owner) { slot.owner = null; slot.light.intensity = 0; } };

  /* One thing that lives in the scene: step(dt, age) gives false when it is over. */
  const keep = (thing) => {
    thing.age = 0; live.add(thing);
    thing.remove = () => {
      if (!live.delete(thing)) return;
      giveBack(thing);
      for (const o of thing.objects || []) { o.parent?.remove(o); o.material?.dispose?.(); if (o.geometry && o.geometry !== plane && o.geometry !== cube && o.geometry !== ball) o.geometry.dispose(); }
      thing.ended?.();
    };
    return thing;
  };
  const add = (object, parent = root) => { object.frustumCulled = false; parent.add(object); return object; };

  /* ---------- specks ---------- */
  const pool = (most, { drag, gravity, stretch = 0, wobble = 0, swell = 0, puff = 0, fadeIn = 0.02 }) => {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setIndex(plane.index); geometry.setAttribute('position', plane.attributes.position);
    const buffers = { aFrom: 3, aSpeed: 3, aColour: 3, aLife: 4 };
    for (const [name, size] of Object.entries(buffers)) { const a = new THREE.InstancedBufferAttribute(new Float32Array(most * size), size); a.setUsage(THREE.DynamicDrawUsage); geometry.setAttribute(name, a); }
    geometry.getAttribute('aLife').array.fill(-1000);
    geometry.instanceCount = most;
    const material = shader(FX_SPECK_VERTEX, FX_SPECK_FRAGMENT, { noise: { value: noise }, time: clock, drag: { value: drag }, gravity: { value: gravity }, stretch: { value: stretch }, wobble: { value: wobble }, swell: { value: swell }, puff: { value: puff }, fadeIn: { value: fadeIn } });
    const mesh = add(new THREE.Mesh(geometry, material)); mesh.renderOrder = puff ? 3 : 6;
    let next = 0, first = -1, count = 0;
    return {
      mesh,
      throw(from, speed, colour, life, size) {
        const i = next; next = (next + 1) % most; if (first < 0) first = i; count += 1;
        geometry.getAttribute('aFrom').array.set(from, i * 3); geometry.getAttribute('aSpeed').array.set(speed, i * 3);
        geometry.getAttribute('aColour').array.set(colour, i * 3); geometry.getAttribute('aLife').array.set([clock.value, life, size, luck()], i * 4);
      },
      send() {
        if (!count) return;
        for (const name of Object.keys(buffers)) geometry.getAttribute(name).needsUpdate = true;
        count = 0; first = -1;
      },
      dispose() { root.remove(mesh); geometry.dispose(); material.dispose(); },
    };
  };
  const many = quality ? 1 : 0.5;
  const specks = {
    spark: pool(Math.round(1600 * many), { drag: 1.4, gravity: -11, stretch: 0.045 }),
    ember: pool(Math.round(900 * many), { drag: 0.7, gravity: 0.55, wobble: 0.22, fadeIn: 0.12 }),
    mote: pool(Math.round(1200 * many), { drag: 2.6, gravity: -0.4, wobble: 0.06, fadeIn: 0.08 }),
    puff: pool(Math.round(500 * many), { drag: 1.9, gravity: 0.5, swell: 2.6, puff: 1, fadeIn: 0.14 }),
  };
  const around = (spread) => { const a = luck() * Math.PI * 2, y = luck() * 2 - 1, r = Math.sqrt(1 - y * y) * spread; return [Math.cos(a) * r, y * spread, Math.sin(a) * r]; };
  /** Throws specks: burst('spark', { at, many, colour: [r, g, b], speed, aim: [x, y, z], spread, life, size }). */
  const burst = (kind, { at = [0, 0, 0], many: n = 40, colour = [6, 3, 0.8], speed = 6, aim, spread = 1, life = 0.8, size = 0.035, jitter = 0 } = {}) => {
    const p = v3(at), to = aim ? v3(aim).normalize() : null, target = specks[kind] || specks.spark;
    for (let i = 0; i < Math.round(n * many); i += 1) {
      const d = around(1), fast = speed * (0.25 + luck() * 0.9);
      const go = to ? [to.x + d[0] * spread, to.y + d[1] * spread, to.z + d[2] * spread] : d;
      const shift = jitter ? around(jitter * luck()) : [0, 0, 0];
      target.throw([p.x + shift[0], p.y + shift[1], p.z + shift[2]], [go[0] * fast, go[1] * fast, go[2] * fast], colour, life * (0.45 + luck() * 0.8), size * (0.6 + luck() * 0.8));
    }
  };

  /* ---------- glows, ribbons, volumes ---------- */
  const glow = (colour, size, strength = 1, ring = 0, parent = root) => {
    const material = shader(FX_GLOW_VERTEX, FX_GLOW_FRAGMENT, { colour: { value: hdr(colour) }, strength: { value: strength }, ring: { value: ring }, time: clock });
    const mesh = add(new THREE.Mesh(plane, material), parent); mesh.scale.setScalar(size); mesh.renderOrder = 7; return mesh;
  };

  const strip = (length, look, width, flow = 0.55) => {
    const geometry = new THREE.BufferGeometry(), positions = new Float32Array(length * 6), uvs = new Float32Array(length * 4), index = [];
    for (let i = 0; i < length; i += 1) { uvs.set([i / (length - 1), 0, i / (length - 1), 1], i * 4); if (i) { const a = (i - 1) * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage)); geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2)); geometry.setIndex(index);
    const material = shader(FX_PLAIN_VERTEX, FX_RIBBON_FRAGMENT, { noise: { value: noise }, heart: { value: hdr(look.heart, 0.7) }, body: { value: hdr(look.body) }, edge: { value: hdr(look.edge) }, time: clock, strength: { value: 1 }, flow: { value: flow } }, { side: THREE.DoubleSide });
    const mesh = add(new THREE.Mesh(geometry, material)); mesh.renderOrder = 5;
    const here = new THREE.Vector3(), along = new THREE.Vector3(), eye = new THREE.Vector3(), across = new THREE.Vector3();
    // points run from the tail to the head.
    const lay = (points, wide = width, even = false) => {
      const n = points.length;
      if (!n) return;
      for (let i = 0; i < length; i += 1) {
        const k = Math.max(0, i - (length - n)), p = points[k];
        here.set(p[0], p[1], p[2]);
        const a = points[Math.max(0, k - 1)], b = points[Math.min(n - 1, k + 1)];
        along.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        if (camera) eye.copy(camera.position).sub(here); else eye.set(0, 0, 1);
        across.crossVectors(along, eye).normalize().multiplyScalar(wide * 0.5 * (even ? 1 : 0.15 + 0.85 * (i / (length - 1))));
        positions.set([here.x + across.x, here.y + across.y, here.z + across.z, here.x - across.x, here.y - across.y, here.z - across.z], i * 6);
      }
      geometry.attributes.position.needsUpdate = true;
    };
    return { mesh, material, lay };
  };

  const volume = (mode, look, extra = {}) => {
    const uniforms = {
      noise: { value: noise }, time: { value: 0 }, mode: { value: mode }, age: { value: 0 }, seed: { value: luck() * 9 }, power: { value: 1 }, cover: { value: 1 },
      heart: { value: hdr(look.heart) }, body: { value: hdr(look.body) }, edge: { value: hdr(look.edge) },
      soot: { value: new THREE.Color(extra.soot || '#3a3532') }, under: { value: hdr(extra.under || [0, 0, 0]) },
    };
    const material = shader(FX_VOLUME_VERTEX, FX_VOLUME_FRAGMENT, uniforms, { defines: { STEPS: extra.steps || (quality ? 30 : 16) } });
    const mesh = add(new THREE.Mesh(cube, material)); mesh.renderOrder = 4;
    const local = new THREE.Vector3();
    // Inside the box only its far faces are in view.
    mesh.onBeforeRender = (renderer, s, eye) => {
      local.setFromMatrixPosition(eye.matrixWorld); mesh.worldToLocal(local);
      const inside = Math.abs(local.x) < 0.52 && Math.abs(local.y) < 0.52 && Math.abs(local.z) < 0.52;
      material.side = inside ? THREE.BackSide : THREE.FrontSide; material.depthTest = !inside;
    };
    return mesh;
  };

  /* ---------- fire and smoke ---------- */
  /** A standing flame with its light, embers and smoke: fire({ at, size, high, kind: 'fire', light: true }). set({ power }). */
  const fire = ({ at = [0, 0, 0], size = 1, high = size * 1.8, kind = 'fire', light = true, smoke = false, embers = true, strength = 1 } = {}) => {
    const look = kindOf(kind), where = v3(at), mesh = volume(0, look);
    mesh.scale.set(size * 1.25, high, size * 1.25); mesh.position.copy(where).y += high * 0.5 - high * 0.04;
    const halo = glow(look.body, size * 3.2, 0.06);
    halo.position.copy(where).y += high * 0.3;
    let owed = 0, power = strength, puffs = 0;
    const thing = keep({
      objects: [mesh, halo], position: where,
      set(more = {}) {
        if (more.power !== undefined) power = more.power;
        if (more.at) { const to = v3(more.at); mesh.position.add(to.clone().sub(where)); halo.position.add(to.clone().sub(where)); where.copy(to); }
      },
      step(dt) {
        const flicker = 0.86 + 0.14 * Math.sin(clock.value * 13 + mesh.material.uniforms.seed.value * 7) * Math.sin(clock.value * 7.3);
        mesh.material.uniforms.time.value = (clock.value * 0.95) / Math.sqrt(Math.max(0.4, high));
        mesh.material.uniforms.power.value = power; mesh.material.uniforms.cover.value = Math.min(1, power);
        halo.material.uniforms.strength.value = 0.06 * power * flicker;
        if (lamp) { lamp.intensity = 24 * size * power * flicker; lamp.position.set(where.x, where.y + high * 0.45, where.z); }
        if (embers) { owed += dt * 9 * size * power; while (owed > 1) { owed -= 1; burst('ember', { at: [where.x, where.y + high * 0.3, where.z], many: 1 / many, colour: [look.body[0], look.body[1], look.body[2]], speed: 0.9, aim: [0, 1, 0], spread: 0.6, life: 2.2, size: 0.028 * Math.sqrt(size), jitter: size * 0.3 }); } }
        if (smoke) { puffs += dt * 3 * power; while (puffs > 1) { puffs -= 1; burst('puff', { at: [where.x, where.y + high * 0.85, where.z], many: 1 / many, colour: [0.05, 0.045, 0.045], speed: 0.5, aim: [0, 1, 0], spread: 0.35, life: 3, size: size * 0.55 }); } }
        return true;
      },
    });
    const lamp = light ? borrow(thing, look.light, 7 + size * 5) : null;
    return thing;
  };

  /** A rolling column of smoke: smoke({ at, size, high, colour, under: [r, g, b] glow at its foot }). */
  const smoke = ({ at = [0, 0, 0], size = 2, high = size * 2.5, colour = '#4a4644', under = [0, 0, 0], thick = 1 } = {}) => {
    const where = v3(at), mesh = volume(1, FX_KINDS.fire, { soot: colour, under, steps: quality ? 26 : 14 });
    mesh.scale.set(size, high, size); mesh.position.copy(where).y += high * 0.5; mesh.material.uniforms.cover.value = thick;
    return keep({ objects: [mesh], position: where, set(more = {}) { if (more.thick !== undefined) mesh.material.uniforms.cover.value = more.thick; }, step() { mesh.material.uniforms.time.value = clock.value * 0.55 / Math.sqrt(Math.max(1, size)); return true; } });
  };

  /* ---------- shockwaves, debris, explosions ---------- */
  const flatRing = new THREE.RingGeometry(0.02, 1, 72, 3);
  /** A ring that races out over the ground: shockwave({ at, radius, colour, seconds, shell: true }). */
  const shockwave = ({ at = [0, 0, 0], radius = 5, colour = [3, 1.8, 0.8], seconds = 0.7, shell = false } = {}) => {
    const where = v3(at), uniforms = (flat) => ({ noise: { value: noise }, colour: { value: hdr(colour) }, strength: { value: 1 }, flat_: { value: flat } });
    const ring = add(new THREE.Mesh(flatRing.clone(), shader(FX_PLAIN_VERTEX, FX_WAVE_FRAGMENT, uniforms(1), { side: THREE.DoubleSide })));
    ring.rotation.x = -Math.PI / 2; ring.position.copy(where).y += 0.05;
    const objects = [ring];
    if (shell) { const dome = add(new THREE.Mesh(ball, shader(FX_PLAIN_VERTEX, FX_WAVE_FRAGMENT, uniforms(0)))); dome.position.copy(where); objects.push(dome); }
    return keep({ objects, step(dt, age) {
      const k = age / seconds; if (k >= 1) return false;
      const grow = radius * (1 - (1 - k) ** 3);
      for (const o of objects) { o.scale.setScalar(Math.max(0.01, grow)); o.material.uniforms.strength.value = (1 - k) ** 1.6; }
      return true;
    } });
  };

  const chip = new THREE.DodecahedronGeometry(1, 0);
  /** Chunks thrown out that bounce and settle: debris({ at, many, size, colour, speed, ground }). */
  const debris = ({ at = [0, 0, 0], many: n = 30, size = 0.14, colour = '#4b4038', speed = 7, ground = 0, seconds = 3.5 } = {}) => {
    const count = Math.round(n * many), material = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.9, flatShading: true });
    const mesh = add(new THREE.InstancedMesh(chip.clone(), material, count)); mesh.castShadow = true;
    const where = v3(at), bits = Array.from({ length: count }, () => { const d = around(1); return { p: where.clone(), v: new THREE.Vector3(d[0], Math.abs(d[1]) + 0.35, d[2]).multiplyScalar(speed * (0.3 + luck() * 0.8)), turn: new THREE.Vector3(luck() * 9, luck() * 9, luck() * 9), size: size * (0.35 + luck()) }; });
    const box = new THREE.Object3D();
    return keep({ objects: [mesh], step(dt, age) {
      if (age > seconds) return false;
      bits.forEach((b, i) => {
        b.v.y -= 14 * dt; b.p.addScaledVector(b.v, dt);
        if (b.p.y < ground + b.size * 0.5) { b.p.y = ground + b.size * 0.5; b.v.y = Math.abs(b.v.y) * 0.3; b.v.x *= 0.7; b.v.z *= 0.7; b.turn.multiplyScalar(0.6); }
        box.position.copy(b.p); box.rotation.set(b.turn.x * age, b.turn.y * age, b.turn.z * age);
        box.scale.set(b.size, b.size * 0.6, b.size * 0.8).multiplyScalar(Math.min(1, (seconds - age) * 2)); box.updateMatrix(); mesh.setMatrixAt(i, box.matrix);
      });
      mesh.instanceMatrix.needsUpdate = true; return true;
    } });
  };

  /** A blast: rolling fire that turns to smoke, a flash, a shockwave, sparks and chunks: explosion({ at, size }). */
  const explosion = ({ at = [0, 0, 0], size = 3, kind = 'fire', ground, chunks = true, wave = true, thick = 0.8 } = {}) => {
    const look = kindOf(kind), where = v3(at), floor = ground ?? Math.max(0, where.y - size * 0.35);
    const mesh = volume(2, look, { soot: '#6e625a', under: look.body.map((v) => v * 0.06), steps: quality ? 36 : 20 });
    mesh.scale.setScalar(size * 1.5); mesh.position.copy(where); mesh.material.uniforms.cover.value = thick;
    const flash = glow(look.body, size * 2.6, 0.9); flash.position.copy(where);
    const thing = keep({ objects: [mesh, flash], brief: true, position: where, step(dt, age) {
      mesh.material.uniforms.age.value = age; mesh.material.uniforms.time.value = age;
      flash.material.uniforms.strength.value = Math.max(0, 1 - age * 5) * 0.8;
      if (lamp) { if (!lampGone()) lamp.intensity = 60 * size * Math.exp(-age * 5); }
      return age < 2.2;
    } });
    const lamp = borrow(thing, look.light, size * 6);
    const lampGone = () => !lamps.some((l) => l.owner === thing);
    if (lamp) lamp.position.copy(where).y += 0.4;
    if (wave) shockwave({ at: [where.x, floor, where.z], radius: size * 2.2, colour: look.body.map((v) => v * 0.55), seconds: 0.55, shell: false });
    burst('spark', { at: where, many: 90, colour: look.heart.map((v) => v * 0.7), speed: size * 4.5, life: 0.9, size: 0.02 * Math.sqrt(size) });
    burst('ember', { at: where, many: 40, colour: look.body, speed: size * 1.5, life: 2.4, size: 0.035 });
    burst('puff', { at: [where.x, floor + 0.15, where.z], many: 22, colour: [0.11, 0.09, 0.075], speed: size * 2, aim: [0, 0.08, 0], spread: 1, life: 1.6, size: size * 0.3 });
    if (chunks) debris({ at: [where.x, floor + 0.2, where.z], many: 26, size: size * 0.045, speed: 3 + size * 1.6, ground: floor });
    return thing;
  };

  /* ---------- ribbons, spells, lightning ---------- */
  /** A flowing trail: const r = ribbon({ kind: 'arcane', width: 0.4, long: 24 }); r.push(point) each frame. */
  const ribbon = ({ kind = 'arcane', width = 0.35, long = 26, fade = 0.35 } = {}) => {
    const s = strip(long, kindOf(kind), width), points = [];
    let still = 0;
    const thing = keep({ objects: [s.mesh], push(p) { const q = p.isVector3 ? [p.x, p.y, p.z] : [...p]; points.push(q); if (points.length > long) points.shift(); still = 0; }, clear() { points.length = 0; }, end() { thing.ending = true; },
      step(dt) {
        still += dt;
        if ((still > fade / long || thing.ending) && points.length) points.shift();
        s.mesh.visible = points.length > 1;
        if (points.length > 1) s.lay(points);
        return !(thing.ending && !points.length);
      } });
    s.mesh.visible = false;
    return thing;
  };

  /** A spell shot that flies to its mark and bursts there: spell({ from, to, kind, speed, size, arc, onHit }). to may be a moving object's Vector3. */
  const spell = ({ from = [0, 1, 0], to = [0, 1, -10], kind = 'fire', speed = 18, size = 0.28, arc = 0.6, onHit, hit = true } = {}) => {
    const look = kindOf(kind), start = v3(from), aim = to?.isVector3 ? to : v3(to), where = start.clone();
    const core = add(new THREE.Mesh(ball, shader(FX_PLAIN_VERTEX, FX_SWIRL_FRAGMENT, { noise: { value: noise }, heart: { value: hdr(look.heart) }, body: { value: hdr(look.body) }, edge: { value: hdr(look.edge) }, time: clock, strength: { value: 1 }, disc: { value: 0 } })));
    core.scale.setScalar(size * 0.6);
    const halo = glow(look.body, size * 5.5, 0.55), hot = glow(look.heart, size * 1.7, 0.8);
    const trails = [strip(22, look, size * 2.1, 0.8), strip(20, look, size * 0.55, 0.3), strip(20, look, size * 0.55, 0.3)], paths = [[], [], []];
    const total = Math.max(0.12, start.distanceTo(aim) / speed);
    let done = false, after = 0;
    const thing = keep({ objects: [core, halo, hot, ...trails.map((t) => t.mesh)], brief: true, position: where, kind, step(dt, age) {
      if (!done) {
        const k = Math.min(1, age / total);
        where.lerpVectors(start, aim, k); where.y += Math.sin(k * Math.PI) * arc;
        const spin = age * 19, r = size * 1.1 * Math.min(1, age * 6);
        paths[0].push([where.x, where.y, where.z]);
        paths[1].push([where.x + Math.cos(spin) * r, where.y + Math.sin(spin) * r, where.z + Math.sin(spin) * r * 0.5]);
        paths[2].push([where.x - Math.cos(spin) * r, where.y - Math.sin(spin) * r, where.z - Math.sin(spin) * r * 0.5]);
        core.position.copy(where); halo.position.copy(where); hot.position.copy(where); core.rotation.y += dt * 8;
        burst(kind === 'fire' ? 'ember' : 'mote', { at: where, many: 2 / many, colour: look.body, speed: 1.1, life: 0.6, size: 0.045, jitter: size * 0.5 });
        if (lamp) { lamp.position.copy(where); lamp.intensity = 16 * size * 4; }
        if (k >= 1) {
          done = true; core.visible = halo.visible = hot.visible = false;
          giveBack(thing);
          if (hit) impact({ at: where, kind, size: size * 4 });
          onHit?.(where.clone());
        }
      } else { after += dt; for (const p of paths) { p.shift(); p.shift(); } }
      paths.forEach((p, i) => { if (p.length > 22 - (i ? 2 : 0)) p.shift(); trails[i].mesh.visible = p.length > 1; if (p.length > 1) trails[i].lay(p); });
      return after < 0.3;
    } });
    for (const t of trails) t.mesh.visible = false;
    const lamp = borrow(thing, look.light, 10);
    return thing;
  };

  /** What a spell leaves where it lands: impact({ at, kind, size }). */
  const impact = ({ at = [0, 0, 0], kind = 'fire', size = 1.2, ground } = {}) => {
    const look = kindOf(kind), where = v3(at), flash = glow(look.body, size * 2.2, 1);
    flash.position.copy(where);
    if (kind === 'fire') explosion({ at: where, size, kind, ground, chunks: false, wave: false });
    else {
      burst('mote', { at: where, many: 70, colour: look.body, speed: size * 5, life: 0.9, size: 0.06 });
      burst('spark', { at: where, many: 50, colour: look.heart.map((v) => v * 0.6), speed: size * 6, life: 0.6, size: 0.022 });
      burst('puff', { at: where, many: 10, colour: look.edge.map((v) => v * 0.35), speed: size, life: 1, size: size * 0.35 });
    }
    shockwave({ at: [where.x, ground ?? where.y, where.z], radius: size * 1.7, colour: look.body.map((v) => v * 0.6), seconds: 0.45, shell: true });
    return keep({ objects: [flash], step(dt, age) { flash.material.uniforms.strength.value = Math.max(0, 1 - age * 4); flash.scale.setScalar(size * (2.2 + age * 5)); return age < 0.25; } });
  };

  /** A forked bolt that crackles for a while: lightning({ from, to, kind: 'frost', seconds, width, forks }). */
  const lightning = ({ from = [0, 8, 0], to = [0, 0, 0], kind = 'frost', seconds = 0.45, width = 0.28, forks = 3 } = {}) => {
    const look = kindOf(kind), a = v3(from).toArray(), b = v3(to).toArray(), main = strip(65, look, width, 0.12);
    const branches = Array.from({ length: forks }, () => strip(17, look, width * 0.45, 0.12));
    const flash = glow(look.body, 2.6, 0.7); flash.position.set(...b);
    let since = 1, turn = 0;
    const thing = keep({ objects: [main.mesh, flash, ...branches.map((s) => s.mesh)], brief: true, step(dt, age) {
      since += dt;
      if (since > 0.055) {
        since = 0; turn += 1;
        const path = fxBolt(a, b, { depth: 6, spread: 0.11, seed: seed * 97 + turn * 13 + Math.floor(a[0] * 31) });
        main.lay(path, width, true);
        branches.forEach((s, i) => {
          const at = path[8 + Math.floor(luck() * 40)], end = [at[0] + (luck() - 0.5) * 3, at[1] - luck() * 2.2, at[2] + (luck() - 0.5) * 3];
          s.lay(fxBolt(at, end, { depth: 4, spread: 0.2, seed: turn * 31 + i * 7 + 1 }));
          // A branch thins towards its tip, so it is laid from the tip inward.
          s.mesh.material.uniforms.strength.value = 0.8;
        });
      }
      const fade = Math.max(0, 1 - age / seconds) * (turn % 3 === 0 ? 0.55 : 1);
      main.material.uniforms.strength.value = 0.4 + fade * 1.4; for (const s of branches) s.material.uniforms.strength.value = fade;
      flash.material.uniforms.strength.value = fade;
      if (lamp) { lamp.position.set(b[0], b[1] + 0.5, b[2]); lamp.intensity = 80 * fade; }
      return age < seconds;
    } });
    const lamp = borrow(thing, look.light, 18);
    burst('spark', { at: b, many: 45, colour: look.heart.map((v) => v * 0.6), speed: 7, life: 0.6, size: 0.022 });
    return thing;
  };

  /* ---------- shield, portal, black hole ---------- */
  /** A honeycomb ward round something: const s = shield({ at, radius, kind }); s.hit(point); s.set({ on, at }). */
  const shield = ({ at = [0, 1, 0], radius = 1.4, kind = 'frost', on = true } = {}) => {
    const look = kindOf(kind), hits = [0, 1, 2, 3].map(() => new THREE.Vector4(0, 1, 0, -10));
    const mesh = add(new THREE.Mesh(ball, shader(FX_PLAIN_VERTEX, FX_SHIELD_FRAGMENT, { colour: { value: hdr(look.edge) }, rim: { value: hdr(look.body, 0.8) }, time: clock, strength: { value: 0 }, hits: { value: hits } }, { side: THREE.DoubleSide })));
    mesh.position.copy(v3(at)); mesh.renderOrder = 8;
    let shown = 0, want = on, slot = 0;
    return keep({ objects: [mesh], position: mesh.position,
      get on() { return want; },
      set(more = {}) { if (more.on !== undefined) want = more.on; if (more.at) mesh.position.copy(v3(more.at)); },
      hit(point) {
        const d = v3(point).sub(mesh.position).normalize(); hits[slot].set(d.x, d.y, d.z, clock.value); slot = (slot + 1) % 4;
        burst('spark', { at: d.multiplyScalar(radius).add(mesh.position), many: 24, colour: look.body, speed: 5, life: 0.5, size: 0.022 });
      },
      step(dt) {
        shown += ((want ? 1 : 0) - shown) * (1 - Math.exp(-dt * 12));
        mesh.visible = shown > 0.02; mesh.scale.setScalar(radius * (0.85 + 0.15 * shown)); mesh.material.uniforms.strength.value = shown;
        return true;
      } });
  };

  /** A doorway of swirling light in a ring: portal({ at, radius, kind, turn }). set({ open: 0 to 1 }). */
  const portal = ({ at = [0, 2, 0], radius = 1.6, kind = 'arcane', turn = 0 } = {}) => {
    const look = kindOf(kind), group = add(new THREE.Group());
    group.position.copy(v3(at)); group.rotation.y = turn;
    const face = add(new THREE.Mesh(plane, shader(FX_PLAIN_VERTEX, FX_SWIRL_FRAGMENT, { noise: { value: noise }, heart: { value: hdr(look.heart, 0.22) }, body: { value: hdr(look.body, 0.42) }, edge: { value: hdr(look.edge) }, time: clock, strength: { value: 1 }, disc: { value: 0 } }, { side: THREE.DoubleSide })), group);
    face.scale.setScalar(radius * 2.1); face.renderOrder = 2;
    const rim = add(new THREE.Mesh(new THREE.TorusGeometry(radius * 1.03, radius * 0.045, 10, 96), new THREE.MeshStandardMaterial({ color: '#15101f', metalness: 0.9, roughness: 0.3, emissive: hdr(look.edge), emissiveIntensity: 0.3 })), group);
    const halo = glow(look.body, radius * 4.4, 0.05, 0, group);
    let owed = 0, open = 1;
    const thing = keep({ objects: [face, rim, halo, group], position: group.position,
      set(more = {}) { if (more.open !== undefined) open = more.open; },
      step(dt) {
        group.scale.setScalar(0.05 + open * 0.95); face.material.uniforms.strength.value = open;
        if (lamp) { lamp.position.copy(group.position); lamp.intensity = 14 * open * (0.9 + 0.1 * Math.sin(clock.value * 9)); }
        owed += dt * 40 * open;
        const c = Math.cos(turn), s = Math.sin(turn);
        while (owed > 1) {
          owed -= 1;
          const a = luck() * Math.PI * 2, r = radius * (1.05 + luck() * 0.45), x = Math.cos(a) * r, y = Math.sin(a) * r, out = (luck() - 0.5) * 0.3;
          specks.mote.throw([group.position.x + x * c + out * s, group.position.y + y, group.position.z - x * s + out * c], [(-x * 0.7 - y * 1.6) * c, -y * 0.7 + x * 1.6, -(-x * 0.7 - y * 1.6) * s], look.body, 0.9, 0.05);
        }
        return true;
      } });
    const lamp = borrow(thing, look.light, 10);
    return thing;
  };

  /** A black hole with its hot disc; under cinematicFrame it bends the picture behind it: blackHole({ at, radius }). */
  const blackHole = ({ at = [0, 4, 0], radius = 1, tilt = 0.22 } = {}) => {
    const group = add(new THREE.Group()); group.position.copy(v3(at));
    const horizon = add(new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ color: '#000000', fog: false })), group); horizon.scale.setScalar(radius);
    const disc = add(new THREE.Mesh(new THREE.RingGeometry(1.35, 3.65, 128, 6), shader(FX_PLAIN_VERTEX, FX_SWIRL_FRAGMENT, { noise: { value: noise }, heart: { value: hdr([7, 5.6, 4]) }, body: { value: hdr([3.6, 1.5, 0.35]) }, edge: { value: hdr([0.9, 0.16, 0.05]) }, time: clock, strength: { value: 1 }, disc: { value: 1 } }, { side: THREE.DoubleSide })), group);
    disc.scale.setScalar(radius);
    disc.renderOrder = 6; disc.rotation.set(-Math.PI / 2 + tilt, 0.08, 0);
    // The far side of the disc, lifted over and under the hole by its pull.
    const crown = glow([2.6, 1.3, 0.42], radius * 3.4, 0.5, 0.66, group); crown.renderOrder = 6;
    const veil = glow([1.2, 0.4, 0.12], radius * 9, 0.04, 0, group);
    const lens = { position: group.position, radius };
    lenses.push(lens);
    let owed = 0;
    return keep({ objects: [horizon, disc, crown, veil, group], position: group.position, ended() { lenses.splice(lenses.indexOf(lens), 1); },
      step(dt) {
        owed += dt * 24;
        while (owed > 1) {
          owed -= 1;
          const a = luck() * Math.PI * 2, r = radius * (2.6 + luck() * 2.4), x = Math.cos(a) * r, z = Math.sin(a) * r;
          specks.mote.throw([group.position.x + x, group.position.y + (luck() - 0.5) * radius * 0.6, group.position.z + z], [-z * 1.6 - x * 1.2, -0.2, x * 1.6 - z * 1.2], [2.4, 1.1, 0.35], 1.1, 0.05);
        }
        return true;
      } });
  };

  /* ---------- weather and endless drifting specks ---------- */
  const drift = ({ count, area, speed, colour, size, wobble, strength, follow }) => {
    const n = Math.round(count * many), geometry = new THREE.InstancedBufferGeometry();
    geometry.setIndex(plane.index); geometry.setAttribute('position', plane.attributes.position); geometry.setAttribute('uv', plane.attributes.uv);
    geometry.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from({ length: n * 4 }, luck), 4)); geometry.instanceCount = n;
    const material = shader(
      FX_FALL_VERTEX.replace('varying float vNear;', 'varying float vNear; varying vec2 vUv;').replace('vSeed = aSeed.w;', 'vSeed = aSeed.w; vUv = uv;'),
      `uniform vec3 colour; uniform float strength; varying float vSeed; varying float vNear; varying vec2 vUv;
      void main() { float r = length(vUv * 2.0 - 1.0); float a = smoothstep(1.0, 0.2, r) * vNear * strength * (0.45 + vSeed * 0.55); if (a < 0.004) discard; gl_FragColor = vec4(colour * a, a * 0.35); ${FX_END} }`,
      { area: { value: v3(area) }, middle: { value: new THREE.Vector3() }, drift: { value: v3(speed) }, time: clock, size: { value: size }, wobble: { value: wobble }, colour: { value: hdr(colour) }, strength: { value: strength } });
    const mesh = add(new THREE.Mesh(geometry, material)); mesh.renderOrder = 9;
    return keep({ objects: [mesh], set(more = {}) { if (more.strength !== undefined) material.uniforms.strength.value = more.strength; },
      step() { if (follow && camera) material.uniforms.middle.value.copy(camera.position); else material.uniforms.middle.value.set(0, area[1] / 2, 0); return true; } });
  };
  /** Falling snow round the viewer: snow({ count, wind: [x, y, z] }). */
  const snow = ({ count = 2600, area = [34, 18, 34], wind = [0.5, -1.3, 0.2], size = 0.05 } = {}) => drift({ count, area, speed: wind, colour: [1.2, 1.3, 1.5], size, wobble: 0.5, strength: 0.85, follow: true });
  /** Dust hanging in the light: dust({ count, area, colour }). */
  const dust = ({ count = 700, area = [30, 10, 30], colour = [1.6, 1.15, 0.7], size = 0.022, follow = false } = {}) => drift({ count, area, speed: [0.12, 0.05, 0.08], colour, size, wobble: 0.6, strength: 0.6, follow });

  return {
    root, noise, lenses, kinds: FX_KINDS,
    fire, smoke, explosion, shockwave, debris, burst, ribbon, spell, impact, lightning, shield, portal, blackHole, snow, dust,
    get count() { return live.size; },
    update(dt = 1 / 60) {
      const step = Math.min(0.05, Math.max(0, dt));
      clock.value += step;
      for (const thing of [...live]) { thing.age += step; if (thing.step(step, thing.age) === false) thing.remove(); }
      for (const p of Object.values(specks)) p.send();
    },
    clear() { for (const thing of [...live]) thing.remove(); },
    dispose() {
      for (const thing of [...live]) thing.remove();
      for (const p of Object.values(specks)) p.dispose();
      scene.remove(root); noise.dispose(); plane.dispose(); cube.dispose(); ball.dispose(); flatRing.dispose(); chip.dispose();
    },
  };
}

/* The last pass: smears along the way the view turned, bends round black holes, tones and grades the picture. */
const FX_FILM_FRAGMENT = `uniform sampler2D tDiffuse; uniform vec2 shift; uniform float aspect, exposure, vignette, grain, time, saturation, contrast, fade;
uniform vec4 lens[3]; uniform vec3 shade, shine, flash; varying vec2 vUv;
vec3 filmic(vec3 x) { x /= 0.6; vec3 a = x * (x + 0.0245786) - 0.000090537, b = x * (0.983729 * x + 0.4329510) + 0.238081; return a / b; }
void main() {
  vec2 at = vUv; float dark = 1.0;
  for (int i = 0; i < 3; i++) {
    if (lens[i].z <= 0.0) continue;
    vec2 d = (at - lens[i].xy) * vec2(aspect, 1.0); float r = length(d), size = lens[i].z;
    if (r < size * 6.0 && r > 1e-4) {
      float pull = size * size * 1.15 / max(r, size) * smoothstep(size * 6.0, size * 2.0, r) * smoothstep(size * 1.2, size * 1.9, r);
      at -= d / r * pull / vec2(aspect, 1.0);
    }
  }
  vec3 c = texture2D(tDiffuse, at).rgb;
  vec2 move = shift * (0.35 + distance(vUv, vec2(0.5)) * 1.3);
  if (dot(move, move) > 1e-7) {
    for (int i = 1; i <= 5; i++) c += texture2D(tDiffuse, at - move * (float(i) / 5.0 - 0.5)).rgb;
    c /= 6.0;
  }
  c = c * exposure + flash;
  const mat3 into = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  const mat3 outOf = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  c = clamp(outOf * filmic(into * c), 0.0, 1.0);
  float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(grey), c, saturation);
  c += shade * (1.0 - smoothstep(0.0, 0.45, grey)) + shine * smoothstep(0.35, 1.0, grey);
  c = max(c, 0.0);
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c = (c - 0.5) * contrast + 0.5;
  vec2 q = (vUv - 0.5) * vec2(min(aspect, 1.7), 1.0);
  c *= 1.0 - vignette * smoothstep(0.28, 1.05, length(q));
  c += (fract(sin(dot(vUv * 917.0 + fract(time * 7.13), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * grain;
  gl_FragColor = vec4(c * fade, 1.0);
}`;

/** How far to smear the picture, from where a fixed point ahead was and is on screen: capped, and none after a cut. */
function fxBlurShift(before, after, amount = 0.5, cap = 0.012) {
  const x = (after[0] - before[0]) * 0.5 * amount, y = (after[1] - before[1]) * 0.5 * amount, long = Math.hypot(x, y);
  if (!Number.isFinite(long) || long > 0.12) return [0, 0];
  const k = long > cap ? cap / long : 1;
  return [x * k, y * k];
}

/**
 * The finished-film picture: const frame = cinematicFrame(THREE, { renderer, scene, camera, EffectComposer,
 * RenderPass, UnrealBloomPass, ShaderPass, effects: fx }); frame.render(seconds) each picture; frame.setSize(w, h).
 * Without the pass classes it draws plainly with filmic tone.
 */
function cinematicFrame(THREE, { renderer, scene, camera, EffectComposer, RenderPass, UnrealBloomPass, ShaderPass, effects: fx, quality = 1, bloom = 0.36, radius = 0.4, threshold = 1.15, exposure = 1, vignette = 0.42, grain = 0.028, blur = 0.6, saturation = 1.06, contrast = 1.05 } = {}) {
  const size = new THREE.Vector2(), look = { exposure, fade: 1 };
  if (!EffectComposer || !RenderPass || !ShaderPass) {
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = exposure;
    return { composer: null, flash() {}, set(more = {}) { if (more.exposure !== undefined) renderer.toneMappingExposure = more.exposure; }, setSize(w, h) { renderer.setSize(w, h); }, render() { renderer.render(scene, camera); }, dispose() {} };
  }
  renderer.getSize(size);
  const ratio = renderer.getPixelRatio();
  const target = new THREE.WebGLRenderTarget(Math.max(1, size.x * ratio), Math.max(1, size.y * ratio), { type: THREE.HalfFloatType, samples: quality ? 4 : 0 });
  const composer = new EffectComposer(renderer, target);
  composer.setPixelRatio(ratio); composer.setSize(size.x, size.y);
  composer.addPass(new RenderPass(scene, camera));
  let glowPass = null;
  if (UnrealBloomPass && bloom > 0) { glowPass = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), bloom, radius, threshold); composer.addPass(glowPass); }
  const film = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null }, shift: { value: new THREE.Vector2() }, aspect: { value: size.x / Math.max(1, size.y) }, exposure: { value: exposure }, vignette: { value: vignette }, grain: { value: grain }, time: { value: 0 },
      saturation: { value: saturation }, contrast: { value: contrast }, fade: { value: 1 }, lens: { value: [0, 1, 2].map(() => new THREE.Vector4()) },
      shade: { value: new THREE.Vector3(-0.004, 0.004, 0.018) }, shine: { value: new THREE.Vector3(0.016, 0.004, -0.014) }, flash: { value: new THREE.Vector3() },
    },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: FX_FILM_FRAGMENT,
  });
  composer.addPass(film);
  const uniforms = film.uniforms, mark = new THREE.Vector3(), was = new THREE.Vector3(), now = new THREE.Vector3();
  let marked = false, clock = 0;
  return {
    composer, bloomPass: glowPass, filmPass: film,
    /** A wash of colour that dies away: flash([r, g, b]). */
    flash(colour = [0.5, 0.05, 0.02]) { uniforms.flash.value.set(...colour); },
    set(more = {}) {
      for (const [k, v] of Object.entries(more)) if (uniforms[k] && typeof v === 'number') uniforms[k].value = v;
      if (glowPass && more.bloom !== undefined) glowPass.strength = more.bloom;
      Object.assign(look, more);
    },
    setSize(w, h) { renderer.setSize(w, h); composer.setSize(w, h); uniforms.aspect.value = w / Math.max(1, h); },
    render(dt = 1 / 60) {
      clock += dt; uniforms.time.value = clock;
      uniforms.flash.value.multiplyScalar(Math.exp(-dt * 7));
      camera.updateMatrixWorld();
      if (marked && blur > 0) {
        now.copy(mark).project(camera);
        uniforms.shift.value.set(...fxBlurShift([was.x, was.y], [now.x, now.y], blur));
      }
      camera.getWorldDirection(mark).multiplyScalar(12).add(camera.position); was.copy(mark).project(camera); marked = true;
      const lensUniforms = uniforms.lens.value;
      for (let i = 0; i < 3; i += 1) {
        const l = fx?.lenses?.[i];
        lensUniforms[i].set(0, 0, 0, 0);
        if (!l) continue;
        now.copy(l.position).applyMatrix4(camera.matrixWorldInverse);
        if (now.z > -0.5) continue;
        const height = (l.radius / -now.z) * camera.projectionMatrix.elements[5] * 0.5;
        now.copy(l.position).project(camera);
        lensUniforms[i].set(now.x * 0.5 + 0.5, now.y * 0.5 + 0.5, height, 0);
      }
      composer.render(dt);
    },
    dispose() { composer.dispose?.(); target.dispose(); glowPass?.dispose?.(); film.material?.dispose?.(); },
  };
}

export { effects, cinematicFrame };
export { FX_KINDS, fxBolt, fxFlight, fxNoiseVolume, fxRandom, fxBlurShift };
