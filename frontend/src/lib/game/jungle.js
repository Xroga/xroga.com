/**
 * A dense old jungle in one call: giant buttressed trunks with mossed bark and roots, scanned and code-made ferns,
 * broad-leaf plants, hanging vines, mossy rocks and fallen logs, puddles that mirror the canopy, dappled sunlight,
 * light shafts, drifting mist and pollen. Scans and textures are Poly Haven (CC0); everything has a code-made stand-in.
 *
 * const jungle = jungleWorld(THREE, { renderer, scene, camera, GLTFLoader });
 * each frame: jungle.move(seconds); jungle.render();      jungle.height(x, z), jungle.obstacles, jungle.spawn
 */
import { growWilds } from './wilds.js';
import { lens } from './world.js';

const JUNGLE_SCANS = 'https://dl.polyhaven.org/file/ph-assets';

function jungleDice(seed = 1) {
  let s = (Math.abs(Math.floor(seed)) * 7919 + 17) % 2147483647 || 1;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}

const jungleHash = (x, z, seed) => { const n = Math.sin(x * 127.1 + z * 311.7 + seed * 74.7) * 43758.5453; return n - Math.floor(n); };
function jungleNoise(x, z, seed = 1) {
  const i = Math.floor(x), k = Math.floor(z), fx = x - i, fz = z - k, u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const a = jungleHash(i, k, seed), b = jungleHash(i + 1, k, seed), c = jungleHash(i, k + 1, seed), d = jungleHash(i + 1, k + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** The lie of the land: gentle rises, small hummocks, flat round the start. */
function jungleHeight(x, z, seed = 1) {
  const open = Math.min(1, Math.max(0, (Math.hypot(x, z) - 4) / 12));
  return ((jungleNoise(x / 17, z / 17, seed) - 0.5) * 2.6 + (jungleNoise(x / 5.3, z / 5.3, seed + 3) - 0.5) * 0.55) * (0.25 + 0.75 * open) + (jungleNoise(x / 1.7, z / 1.7, seed + 9) - 0.5) * 0.09;
}

/**
 * Where everything stands, from the seed alone: { trees: [{ x, z, r, turn, kind, lean }], logs, boulders, stumps,
 * obstacles: [{ x, z, r, high }] }. The middle stays open to start in.
 */
function jungleLayout({ seed = 1, size = 90, quality = 1 } = {}) {
  const random = jungleDice(seed), half = size / 2, trees = [], logs = [], boulders = [], stumps = [], obstacles = [];
  const free = (x, z, r, gap) => Math.hypot(x, z) - r > 7 && obstacles.every((o) => Math.hypot(x - o.x, z - o.z) > r + o.r + gap);
  const place = (many, r0, r1, gap, within, add) => {
    let made = 0;
    for (let tries = 0; tries < many * 40 && made < many; tries += 1) {
      const x = (random() * 2 - 1) * within, z = (random() * 2 - 1) * within, r = r0 + random() * (r1 - r0);
      if (!free(x, z, r, gap)) continue;
      add(x, z, r); made += 1;
    }
  };
  const area = (size / 90) ** 2;
  place(Math.round(46 * area), 0.5, 1.25, 3.2, half - 2, (x, z, r) => { const t = { x, z, r, turn: random() * Math.PI * 2, kind: Math.floor(random() * 3), lean: (random() - 0.5) * 0.06 }; trees.push(t); obstacles.push({ x, z, r: r * 1.35, high: 30 }); });
  place(Math.round(4 * area), 0.45, 0.55, 2, half - 8, (x, z, r) => {
    const turn = random() * Math.PI, long = 4 + random() * 3;
    logs.push({ x, z, r, turn, long });
    for (let i = -2; i <= 2; i += 1) obstacles.push({ x: x + Math.cos(turn) * long * i * 0.2, z: z - Math.sin(turn) * long * i * 0.2, r: r * 1.1, high: r * 2 });
  });
  place(Math.round(11 * area), 0.6, 1.5, 1.6, half - 4, (x, z, r) => { boulders.push({ x, z, r, turn: random() * 6.28 }); obstacles.push({ x, z, r, high: r * 1.3 }); });
  place(Math.round(6 * area), 0.45, 0.7, 1.6, half - 4, (x, z, r) => { stumps.push({ x, z, r, turn: random() * 6.28 }); obstacles.push({ x, z, r, high: r * 2 }); });
  // Thin trunks and saplings between the giants: the layer that closes the view.
  const thin = [];
  place(Math.round(90 * area * (0.5 + quality * 0.5)), 0.08, 0.2, 0.9, half - 1, (x, z, r) => { thin.push({ x, z, r, turn: random() * 6.28, lean: (random() - 0.5) * 0.2 }); obstacles.push({ x, z, r, high: 9 }); });
  return { trees, thin, logs, boulders, stumps, obstacles };
}

/* ---------- pictures painted in code ---------- */

function jungleCanvas(w, h, draw) {
  const c = Object.assign(globalThis.document.createElement('canvas'), { width: w, height: h });
  draw(c.getContext('2d'));
  return c;
}

function junglePicture(THREE, canvas, { srgb = true, repeat = false } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function jungleLeafPath(g, x, y, turn, long, wide, fill, rib) {
  g.save(); g.translate(x, y); g.rotate(turn);
  g.fillStyle = fill; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(wide, long * 0.45, 0, long); g.quadraticCurveTo(-wide, long * 0.45, 0, 0); g.fill();
  if (rib) { g.strokeStyle = rib; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, long * 0.88); g.stroke(); }
  g.restore();
}

function jungleLitter(random) {
  return jungleCanvas(512, 512, (g) => {
    g.fillStyle = '#2a2014'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 5200; i += 1) { g.fillStyle = `hsla(${20 + random() * 30},${30 + random() * 30}%,${6 + random() * 20}%,.8)`; g.fillRect(random() * 512, random() * 512, 2 + random() * 5, 2 + random() * 5); }
    for (let i = 0; i < 1100; i += 1) {
      const x = random() * 512, y = random() * 512, hue = random() < 0.25 ? 65 + random() * 30 : 20 + random() * 28;
      for (const dx of [-512, 0, 512]) for (const dy of [-512, 0, 512]) if (x + dx > -40 && x + dx < 550 && y + dy > -40 && y + dy < 550) jungleLeafPath(g, x + dx, y + dy, (i * 2.4) % 6.28, 14 + (i % 17), 6 + (i % 5), `hsl(${hue},${32 + (i % 30)}%,${11 + (i % 19)}%)`, 'rgba(230,200,140,.18)');
    }
    g.strokeStyle = '#4a3822';
    for (let i = 0; i < 90; i += 1) { g.lineWidth = 1 + random() * 2.5; const x = random() * 512, y = random() * 512; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (random() - 0.5) * 80, y + (random() - 0.5) * 80); g.stroke(); }
  });
}

function jungleBarkSkin(random) {
  return jungleCanvas(256, 512, (g) => {
    g.fillStyle = '#5b4c3c'; g.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 1500; i += 1) {
      const x = random() * 256, y = random() * 512;
      g.fillStyle = random() < 0.55 ? `rgba(20,13,7,${0.2 + random() * 0.45})` : `rgba(178,160,130,${0.08 + random() * 0.25})`;
      g.fillRect(x, y, 1 + random() * 5, 12 + random() * 70);
    }
    for (let i = 0; i < 260; i += 1) { g.fillStyle = `rgba(${90 + random() * 60},${120 + random() * 50},${70 + random() * 30},${0.1 + random() * 0.2})`; g.beginPath(); g.ellipse(random() * 256, random() * 512, 3 + random() * 14, 3 + random() * 10, 0, 0, 6.3); g.fill(); }
  });
}

/* A broad leaf blade: the picture runs from the stalk at the foot to the tip at the top. */
function jungleBlade(random, kind) {
  return jungleCanvas(256, 512, (g) => {
    const wide = [96, 124, 122][kind];
    g.beginPath(); g.moveTo(128, 510);
    if (kind === 1) { g.bezierCurveTo(128 - 40, 530, 128 - wide, 440, 128 - wide, 320); g.bezierCurveTo(128 - wide, 160, 90, 70, 128, 4); g.bezierCurveTo(166, 70, 128 + wide, 160, 128 + wide, 320); g.bezierCurveTo(128 + wide, 440, 168, 530, 128, 510); } else { g.bezierCurveTo(128 - wide, 450, 128 - wide, 160, 128, 4); g.bezierCurveTo(128 + wide, 160, 128 + wide, 450, 128, 510); }
    g.save(); g.clip();
    const fade = g.createLinearGradient(0, 512, 0, 0);
    fade.addColorStop(0, ['#2f5a1d', '#24491f', '#1e4a22'][kind]); fade.addColorStop(1, ['#6a9a2c', '#4a7c2e', '#3f7a30'][kind]);
    g.fillStyle = fade; g.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 1400; i += 1) { g.fillStyle = `rgba(${random() < 0.5 ? '10,35,5' : '170,200,80'},${random() * 0.14})`; g.beginPath(); g.arc(random() * 256, random() * 512, 1 + random() * 7, 0, 6.3); g.fill(); }
    g.strokeStyle = 'rgba(190,220,120,.55)'; g.lineWidth = 7; g.beginPath(); g.moveTo(128, 512); g.lineTo(128, 10); g.stroke();
    for (let y = 470; y > 40; y -= 34) for (const side of [-1, 1]) {
      g.lineWidth = 2.6; g.strokeStyle = 'rgba(185,215,115,.4)'; g.beginPath(); g.moveTo(128, y); g.quadraticCurveTo(128 + side * 60, y - 22, 128 + side * 125, y - 70); g.stroke();
      g.lineWidth = 7; g.strokeStyle = 'rgba(8,28,4,.18)'; g.beginPath(); g.moveTo(128, y - 15); g.quadraticCurveTo(128 + side * 60, y - 37, 128 + side * 125, y - 85); g.stroke();
    }
    for (let i = 0; i < 16; i += 1) { g.fillStyle = `rgba(150,110,30,${0.2 + random() * 0.35})`; g.beginPath(); g.arc(random() * 256, random() * 512, 1 + random() * 5, 0, 6.3); g.fill(); }
    g.restore();
    if (kind === 2) {
      // Splits and holes, as the large climbers of the forest floor have.
      g.globalCompositeOperation = 'destination-out';
      g.lineCap = 'round';
      for (let y = 420; y > 100; y -= 70) for (const side of [-1, 1]) {
        g.lineWidth = 10; g.beginPath(); g.moveTo(128 + side * 140, y - 70); g.lineTo(128 + side * 42, y - 22); g.stroke();
        g.beginPath(); g.ellipse(128 + side * 22, y - 30, 5, 13, side * 0.7, 0, 6.3); g.fill();
      }
      g.globalCompositeOperation = 'source-over';
    }
  });
}

/* A mass of small leaves seen from below, for the canopy, the vines and the young trees. */
function jungleTuft(random) {
  return jungleCanvas(512, 512, (g) => {
    g.strokeStyle = '#33291a'; g.lineWidth = 5;
    for (let i = 0; i < 14; i += 1) { const a = random() * 6.28; g.beginPath(); g.moveTo(256, 256); g.quadraticCurveTo(256 + Math.cos(a + 0.5) * 90, 256 + Math.sin(a + 0.5) * 90, 256 + Math.cos(a) * 200, 256 + Math.sin(a) * 200); g.stroke(); }
    for (let i = 0; i < 520; i += 1) {
      const a = random() * 6.28, r = random() ** 0.55 * 215;
      jungleLeafPath(g, 256 + Math.cos(a) * r, 256 + Math.sin(a) * r, a + (random() - 0.5) * 1.8, 26 + random() * 30, 9 + random() * 9, `hsl(${78 + random() * 45},${34 + random() * 28}%,${11 + random() * 27}%)`, 'rgba(210,235,150,.25)');
    }
  });
}

/* The far forest all round and the canopy overhead, painted once: what is seen between the near trunks. */
function jungleBackdrop(random, look) {
  return jungleCanvas(2048, 1024, (g) => {
    const fade = g.createLinearGradient(0, 0, 0, 1024);
    look.sky.forEach((stop, i) => fade.addColorStop([0, 0.28, 0.46, 0.54, 1][i], stop));
    g.fillStyle = fade; g.fillRect(0, 0, 2048, 1024);
    const wrap = (x, draw) => { for (const at of [x - 2048, x, x + 2048]) draw(at); };
    for (let layer = 0; layer < 3; layer += 1) {
      const light = look.far + 6 - layer * 9, alpha = 0.3 + layer * 0.2;
      for (let i = 0; i < 55; i += 1) {
        const x = random() * 2048, w = 3 + layer * 4 + random() * 9;
        g.fillStyle = `hsla(${look.hue},${14 + layer * 6}%,${look.far - layer * 7}%,${0.35 + layer * 0.15})`;
        wrap(x, (at) => { g.beginPath(); g.moveTo(at - w, 640); g.quadraticCurveTo(at - w * 0.4, 560, at - w * 0.4, 180 + layer * 40); g.lineTo(at + w * 0.4, 180 + layer * 40); g.quadraticCurveTo(at + w * 0.4, 560, at + w, 640); g.fill(); });
      }
      for (let i = 0; i < 1500; i += 1) {
        const x = random() * 2048, up = random() < 0.55, y = up ? 130 + random() ** 1.3 * 290 : 500 + random() * 90;
        g.fillStyle = `hsla(${92 + random() * 45},${22 + random() * 18}%,${light * (0.55 + random() * 0.6)}%,${alpha * 0.8})`;
        wrap(x, (at) => { if (at < -40 || at > 2090) return; for (let k = 0; k < 5; k += 1) jungleLeafPath(g, at + ((k * 37) % 30) - 15, y + ((k * 53) % 22) - 11, i + k * 1.3, 12 + (i % 14), 5, g.fillStyle); });
      }
    }
    // The morning air lies thick over the far trunks.
    if (look.veil) { g.globalAlpha = look.veil; g.fillStyle = look.fog; g.fillRect(0, 250, 2048, 420); g.globalAlpha = 1; }
    for (let i = 0; i < 420; i += 1) {
      const x = random() * 2048, y = 30 + random() ** 1.4 * 330, r = 2 + random() * 9;
      const spot = g.createRadialGradient(x, y, 0, x, y, r);
      spot.addColorStop(0, look.gap); spot.addColorStop(1, 'rgba(200,230,200,0)');
      g.fillStyle = spot; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  });
}

function jungleSoft(random, kind) {
  return jungleCanvas(128, 128, (g) => {
    if (kind === 'shaft') {
      const across = g.createLinearGradient(0, 0, 128, 0);
      across.addColorStop(0, 'rgba(255,255,255,0)'); across.addColorStop(0.5, 'rgba(255,255,255,1)'); across.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = across; g.fillRect(0, 0, 128, 128);
      for (let i = 0; i < 26; i += 1) { g.fillStyle = `rgba(0,0,0,${random() * 0.3})`; g.fillRect(random() * 128, 0, 1 + random() * 7, 128); }
      g.globalCompositeOperation = 'destination-in';
      const along = g.createLinearGradient(0, 0, 0, 128);
      along.addColorStop(0, 'rgba(0,0,0,0)'); along.addColorStop(0.3, '#000'); along.addColorStop(0.7, 'rgba(0,0,0,.8)'); along.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = along; g.fillRect(0, 0, 128, 128);
      return;
    }
    const puffs = kind === 'mist' ? 40 : 1;
    for (let i = 0; i < puffs; i += 1) {
      const r = kind === 'mist' ? 12 + random() * 26 : 62, x = kind === 'mist' ? 34 + random() * 60 : 64, y = kind === 'mist' ? 40 + random() * 48 : 64;
      const spot = g.createRadialGradient(x, y, 0, x, y, r);
      spot.addColorStop(0, `rgba(255,255,255,${kind === 'mist' ? 0.13 : 1})`); spot.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = spot; g.fillRect(0, 0, 128, 128);
    }
  });
}

/* ---------- shading shared by the whole jungle ---------- */

const JUNGLE_GLSL = `
varying vec3 jungleAt;
uniform float jungleTime, jungleSunny;
uniform vec2 jungleSlant;
float jungleHash2(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float jungleN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(jungleHash2(i), jungleHash2(i + vec2(1.0, 0.0)), f.x), mix(jungleHash2(i + vec2(0.0, 1.0)), jungleHash2(i + 1.0), f.x), f.y); }
float jungleWet(vec2 p) { return smoothstep(0.66, 0.72, jungleN(p * 0.19) * 0.78 + jungleN(p * 0.83) * 0.22); }
`;

/**
 * Gives a standard material the jungle light: broken sun through the leaves, moss where it would grow, sway, and for
 * the ground puddles. kind keeps the compiled programs apart.
 */
function jungleDress(material, shared, { kind = 'plain', moss = 0, sway = 0, ground = false, glow = 0 } = {}) {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    before?.call(material, shader, renderer);
    Object.assign(shader.uniforms, shared);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 jungleAt;\nuniform float jungleTime;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
${sway ? `
#ifdef USE_INSTANCING
float junglePhase = instanceMatrix[3].x * 0.37 + instanceMatrix[3].z * 0.53;
#else
float junglePhase = position.x * 0.2 + position.z * 0.3;
#endif
transformed.x += sin(jungleTime * 1.3 + junglePhase + position.y) * ${sway.toFixed(3)} * min(2.0, abs(position.y) + 0.2);
transformed.z += cos(jungleTime * 0.9 + junglePhase * 1.7) * ${(sway * 0.7).toFixed(3)} * min(2.0, abs(position.y) + 0.2);` : ''}
vec4 jungleSpot = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
jungleSpot = instanceMatrix * jungleSpot;
#endif
jungleAt = (modelMatrix * jungleSpot).xyz;`);
    let fragment = shader.fragmentShader.replace('#include <common>', `#include <common>\n${JUNGLE_GLSL}`);
    if (moss) {
      fragment = fragment.replace('#include <map_fragment>', `#include <map_fragment>
float jungleGrow = jungleN(jungleAt.xz * 1.7 + jungleAt.y * 0.9) * 0.6 + jungleN(vec2(jungleAt.x + jungleAt.z, jungleAt.y) * 4.3) * 0.4;
float jungleMoss = smoothstep(0.62, 0.34, jungleGrow - ${moss.toFixed(2)} * exp(-max(0.0, jungleAt.y) * 0.45) + 0.2);
vec3 jungleGreen = mix(vec3(0.028, 0.055, 0.008), vec3(0.13, 0.2, 0.025), jungleN(jungleAt.xz * 13.0 + jungleAt.y * 17.0));
diffuseColor.rgb = mix(diffuseColor.rgb, jungleGreen, jungleMoss * 0.9);`);
    }
    if (ground) {
      fragment = fragment
        .replace('#include <map_fragment>', `#include <map_fragment>
float jungleWater = jungleWet(jungleAt.xz);
float jungleDamp = smoothstep(0.5, 0.68, jungleN(jungleAt.xz * 0.19) * 0.78 + jungleN(jungleAt.xz * 0.83) * 0.22);
float jungleCarpet = smoothstep(0.52, 0.75, jungleN(jungleAt.xz * 0.31 + 7.0) * 0.7 + jungleN(jungleAt.xz * 2.3) * 0.3);
diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.55, 1.15, 0.35) + vec3(0.006, 0.014, 0.0), jungleCarpet * 0.65);
diffuseColor.rgb *= mix(1.0, 0.62, jungleDamp);
diffuseColor.rgb *= mix(1.0, 0.22, jungleWater);`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
roughnessFactor = mix(mix(roughnessFactor, roughnessFactor * 0.6, jungleDamp), 0.015, jungleWater);`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
metalnessFactor = mix(metalnessFactor, 0.55, jungleWater);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
vec2 jungleRipple = vec2(sin(jungleAt.x * 7.0 + jungleTime * 1.4 + jungleN(jungleAt.xz * 3.0) * 4.0), cos(jungleAt.z * 6.0 + jungleTime * 1.1)) * 0.012;
normal = normalize(mix(normal, (viewMatrix * vec4(normalize(vec3(jungleRipple.x, 1.0, jungleRipple.y)), 0.0)).xyz, jungleWater));`);
    }
    // Sun broken by leaves far above: one pattern over everything, carried along the sun's slant.
    fragment = fragment.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
vec2 jungleLeaf = jungleAt.xz - jungleSlant * jungleAt.y;
jungleLeaf += vec2(sin(jungleTime * 0.6 + jungleLeaf.y), cos(jungleTime * 0.5 + jungleLeaf.x)) * 0.09;
float jungleBeam = smoothstep(0.46, 0.7, jungleN(jungleLeaf * 0.33) * 0.55 + jungleN(jungleLeaf * 1.15) * 0.3 + jungleN(jungleLeaf * 3.1) * 0.15);
float junglePart = mix(1.0, 0.22 + jungleBeam * 1.6, jungleSunny);
reflectedLight.directDiffuse *= junglePart;
reflectedLight.directSpecular *= junglePart;
${glow ? `reflectedLight.indirectDiffuse += diffuseColor.rgb * ${glow.toFixed(3)};` : ''}`);
    shader.fragmentShader = fragment;
  };
  material.customProgramCacheKey = () => `jungle-${kind}-${moss}-${sway}-${ground}-${glow}`;
  material.needsUpdate = true;
  return material;
}

/* ---------- shapes ---------- */

function jungleGeometry(THREE, out) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(out.uv, 2));
  if (out.normal?.length) g.setAttribute('normal', new THREE.Float32BufferAttribute(out.normal, 3));
  g.setIndex(out.index);
  if (!out.normal?.length) g.computeVertexNormals();
  return g;
}

/* A tapered tube along a list of points, added into one growing shape. */
function jungleTube(out, points, wide, sides = 7, tile = 2) {
  const start = out.position.length / 3;
  let run = 0;
  for (let i = 0; i < points.length; i += 1) {
    const p = points[i], a = points[Math.max(0, i - 1)], b = points[Math.min(points.length - 1, i + 1)];
    let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const d = Math.hypot(dx, dy, dz) || 1; dx /= d; dy /= d; dz /= d;
    const upright = Math.abs(dy) > 0.9;
    let sx = upright ? 0 : -dz, sy = upright ? dz : 0, sz = upright ? -dy : dx;
    const s = Math.hypot(sx, sy, sz) || 1; sx /= s; sy /= s; sz /= s;
    const tx = dy * sz - dz * sy, ty = dz * sx - dx * sz, tz = dx * sy - dy * sx, r = wide(i / (points.length - 1));
    if (i) run += Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]);
    for (let k = 0; k <= sides; k += 1) {
      const t = (k / sides) * Math.PI * 2, c = Math.cos(t), v = Math.sin(t), nx = sx * c + tx * v, ny = sy * c + ty * v, nz = sz * c + tz * v;
      out.position.push(p[0] + nx * r, p[1] + ny * r, p[2] + nz * r); out.normal.push(nx, ny, nz); out.uv.push((k / sides) * Math.max(1, Math.round(r * 5)), run / tile);
    }
  }
  for (let i = 0; i + 1 < points.length; i += 1) for (let k = 0; k < sides; k += 1) { const a = start + i * (sides + 1) + k, b = a + sides + 1; out.index.push(a, a + 1, b, a + 1, b + 1, b); }
}

/* A giant of the forest: fins of buttress at the foot, furrowed bole, a few great limbs high up. Radius 1 at the bole. */
function jungleGiant(THREE, seed) {
  const random = jungleDice(seed * 31 + 5), sides = 72, rings = 34, high = 27;
  const out = { position: [], uv: [], normal: [], index: [] };
  const count = 5 + Math.floor(random() * 3);
  const fins = Array.from({ length: count }, (_, i) => ({ a: (i / count) * Math.PI * 2 + random() * 0.6, long: 1.3 + random() * 2, tall: 1 + random() * 1.9 }));
  for (let i = 0; i <= rings; i += 1) {
    const t = i / rings, y = -0.6 + (high + 0.6) * t ** 1.9;
    for (let k = 0; k <= sides; k += 1) {
      const a = (k / sides) * Math.PI * 2, round = k === sides ? 0 : k;
      let r = 1 - 0.38 * t + 0.35 * Math.exp(-Math.max(0, y) * 1.4);
      for (const fin of fins) r += fin.long * Math.max(0, Math.cos(a - fin.a + Math.sin(y * 1.7 + fin.a) * 0.07)) ** 26 * Math.exp(-Math.max(0, y) / fin.tall);
      r *= 1 + (jungleNoise(round * 0.45, y * 0.35, seed) - 0.5) * 0.2 + (jungleNoise(round * 1.15, y * 1.3, seed + 2) - 0.5) * 0.09;
      out.position.push(Math.cos(a) * r, y, Math.sin(a) * r); out.uv.push((k / sides) * 4, y / 2.6);
    }
  }
  for (let i = 0; i < rings; i += 1) for (let k = 0; k < sides; k += 1) { const a = i * (sides + 1) + k, b = a + sides + 1; out.index.push(a, b, a + 1, a + 1, b, b + 1); }
  const bole = jungleGeometry(THREE, { ...out, normal: [] });
  const limbs = { position: [], uv: [], normal: [], index: [] };
  for (let i = 0; i < 5; i += 1) {
    const a = random() * Math.PI * 2, y = 10 + random() * 13, long = 4 + random() * 5, points = [];
    for (let s = 0; s <= 6; s += 1) points.push([Math.cos(a) * (0.3 + long * (s / 6)), y + long * 0.75 * (s / 6) ** 0.7 + Math.sin(s * 1.7) * 0.2, Math.sin(a) * (0.3 + long * (s / 6))]);
    jungleTube(limbs, points, (t) => 0.34 * (1 - t) + 0.06, 7, 2.6);
  }
  // A strangler or two winding up the bole.
  for (let i = 0; i < 2; i += 1) {
    const a0 = random() * 6.28, turns = 0.6 + random(), points = [];
    for (let s = 0; s <= 40; s += 1) { const y = -0.2 + (s / 40) * 15, a = a0 + (s / 40) * turns * 6.28 * (i ? -1 : 1) + Math.sin(s * 0.9) * 0.12, r = 1.03 - 0.38 * (Math.max(0, y) / high) ** 0.5 + 0.35 * Math.exp(-Math.max(0, y) * 1.4); points.push([Math.cos(a) * r, y, Math.sin(a) * r]); }
    jungleTube(limbs, points, (t) => 0.085 * (1 - t * 0.6), 6, 1.2);
  }
  const shape = jungleJoin(THREE, [bole, jungleGeometry(THREE, limbs)]);
  return { shape, fins };
}

function jungleJoin(THREE, list) {
  const out = { position: [], uv: [], normal: [], index: [] };
  let base = 0;
  for (const g of list) {
    out.position.push(...g.attributes.position.array); out.uv.push(...g.attributes.uv.array); out.normal.push(...g.attributes.normal.array);
    for (const i of g.index.array) out.index.push(i + base);
    base += g.attributes.position.count; g.dispose();
  }
  return jungleGeometry(THREE, out);
}

/* One leaf blade on its stalk, bent over under its own weight and creased along the middle. */
function jungleFrond(out, { turn, rise, stalk, long, wide, droop, roll }) {
  const ax = Math.sin(turn), az = Math.cos(turn), sx = az, sz = -ax, across = 5, along = 10;
  const foot = [ax * stalk * 0.35, rise, az * stalk * 0.35];
  jungleTube(out.stalks, [[0, 0, 0], [ax * stalk * 0.08, rise * 0.62, az * stalk * 0.08], foot], (t) => 0.022 * (1 - t * 0.5), 5, 1);
  const start = out.leaves.position.length / 3;
  let y = foot[1], flat = 0;
  for (let i = 0; i <= along; i += 1) {
    const t = i / along;
    if (i) { const pitch = 0.75 - droop * t; flat += Math.cos(pitch) * (long / along); y += Math.sin(pitch) * (long / along); }
    const half = (wide / 2) * (0.25 + Math.sin(Math.PI * Math.min(0.96, t * 0.9 + 0.06)) * 0.85);
    for (let k = 0; k <= across; k += 1) {
      const s = (k / across) * 2 - 1;
      out.leaves.position.push(foot[0] + ax * flat + sx * half * s, y + Math.abs(s) * half * 0.34 + s * half * roll + Math.sin(t * 9 + s * 3) * 0.012, foot[2] + az * flat + sz * half * s);
      out.leaves.uv.push((k / across) * 0.98 + 0.01, t * 0.98 + 0.01);
    }
  }
  for (let i = 0; i < along; i += 1) for (let k = 0; k < across; k += 1) { const a = start + i * (across + 1) + k, b = a + across + 1; out.leaves.index.push(a, a + 1, b, a + 1, b + 1, b); }
}

function junglePlant(THREE, seed, kind) {
  const random = jungleDice(seed * 13 + kind), out = { leaves: { position: [], uv: [], index: [] }, stalks: { position: [], uv: [], normal: [], index: [] } };
  const many = [7, 9, 8][kind];
  for (let i = 0; i < many; i += 1) {
    const turn = (i / many) * Math.PI * 2 + random() * 0.8, size = 0.65 + random() * 0.55;
    jungleFrond(out, {
      turn, rise: [1.1, 0.55, 0.7][kind] * size, stalk: [0.5, 0.7, 0.8][kind], long: [1.7, 0.85, 0.95][kind] * size,
      wide: [0.52, 0.66, 0.74][kind] * size, droop: [1.9, 1.5, 1.6][kind] + random() * 0.6, roll: (random() - 0.5) * 0.4,
    });
  }
  return { leaves: jungleGeometry(THREE, out.leaves), stalks: jungleGeometry(THREE, out.stalks) };
}

/* Three crossed, cupped cards: a clump of small leaves that keeps its body from every side. */
function jungleClump(THREE) {
  const out = { position: [], uv: [], normal: [], index: [] };
  const faces = [[[1, 0, 0], [0, 1, 0]], [[0, 0, 1], [0, 1, 0]], [[1, 0, 0], [0, 0, 1]]];
  faces.forEach(([u, v]) => {
    const n = out.position.length / 3;
    for (let i = 0; i <= 2; i += 1) for (let k = 0; k <= 2; k += 1) {
      const a = k - 1, b = i - 1, cup = (a * a + b * b) * -0.12, w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const p = [0, 1, 2].map((d) => u[d] * a * 0.5 + v[d] * b * 0.5 + w[d] * cup);
      out.position.push(...p); out.uv.push(k / 2, i / 2);
      const soft = [p[0], p[1] + 0.6, p[2]], s = Math.hypot(...soft) || 1;
      out.normal.push(soft[0] / s, soft[1] / s, soft[2] / s);
    }
    for (let i = 0; i < 2; i += 1) for (let k = 0; k < 2; k += 1) { const a = n + i * 3 + k, b = a + 3; out.index.push(a, a + 1, b, a + 1, b + 1, b); }
  });
  return jungleGeometry(THREE, out);
}

function jungleStone(THREE, seed, detail = 7) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i += 1) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = 1 + (jungleNoise(x * 1.6 + y, z * 1.6 - y, seed) - 0.5) * 0.7 + (jungleNoise(x * 4 + z, y * 4, seed + 5) - 0.5) * 0.25 + (jungleNoise(x * 11 + y * 3, z * 11, seed + 8) - 0.5) * 0.07;
    p.setXYZ(i, x * k, y * k * 0.7, z * k);
    uv.setXY(i, uv.getX(i) * 4, uv.getY(i) * 2);
  }
  g.computeVertexNormals();
  return g;
}

function jungleInstances(THREE, geometry, material, list, set, { cast = true, receive = true } = {}) {
  const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, list.length)), dummy = new THREE.Object3D();
  mesh.count = list.length;
  list.forEach((item, i) => { dummy.position.set(0, 0, 0); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); set(dummy, item, i); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere?.();
  mesh.castShadow = cast; mesh.receiveShadow = receive;
  return mesh;
}

/* ---------- the world ---------- */

const JUNGLE_HOURS = {
  day: { sun: [0.38, 0.82, -0.3], light: '#ffe9bd', power: 5.2, fill: ['#bfdcc8', '#3a2c18', 1.5], fog: '#5f7f63', density: 0.024, hue: 118, far: 36, sky: ['#cfe6cf', '#486b48', '#64866a', '#3a5238', '#151a10'], gap: 'rgba(240,255,225,.95)', exposure: 1.12, shaft: '#ffedb8' },
  dawn: { sun: [0.6, 0.52, -0.45], light: '#ffc98a', power: 4.6, fill: ['#b9c8d8', '#33261a', 1.3], fog: '#7f8d80', density: 0.025, hue: 130, far: 46, veil: 0.6, sky: ['#f2dcc0', '#6f7f62', '#a8ab98', '#566048', '#14160f'], gap: 'rgba(255,232,190,.95)', exposure: 1.1, shaft: '#ffd79a' },
  dusk: { sun: [-0.55, 0.45, -0.5], light: '#ff9a5c', power: 3.6, fill: ['#7d86b8', '#241a20', 1.2], fog: '#4c4f68', density: 0.028, hue: 225, far: 26, sky: ['#d79a78', '#39465a', '#5d5f78', '#2a3038', '#0a0c10'], gap: 'rgba(255,180,120,.8)', exposure: 1.15, shaft: '#ffad72' },
};

/**
 * const jungle = jungleWorld(THREE, { renderer, scene, camera, seed: 3, time: 'day', quality: 1, GLTFLoader });
 * time: day, dawn or dusk. quality 0 draws far less for weak machines. GLTFLoader (three/addons) brings scanned
 * ferns, rocks, stumps and logs as they arrive; without it the code-made ones stay. scans: false for no downloads.
 */
function jungleWorld(THREE, { renderer, scene, camera, seed = 1, size = 90, time = 'day', quality = 1, GLTFLoader, scans = true, film = {} } = {}) {
  const hour = JUNGLE_HOURS[time] || JUNGLE_HOURS.day, random = jungleDice(seed + 100), group = new THREE.Group(), owned = [];
  const layout = jungleLayout({ seed, size, quality }), half = size / 2, rich = quality > 0;
  const height = (x, z) => jungleHeight(x, z, seed);
  const sunWay = new THREE.Vector3(...hour.sun).normalize();
  const shared = { jungleTime: { value: 0 }, jungleSunny: { value: 1 }, jungleSlant: { value: new THREE.Vector2(sunWay.x / sunWay.y, sunWay.z / sunWay.y) } };
  const keep = (thing) => { owned.push(thing); return thing; };
  const standard = (options, dress) => jungleDress(keep(new THREE.MeshStandardMaterial(options)), shared, dress);
  const add = (object) => { group.add(object); return object; };
  scene.add(group);

  // Light and air.
  const before = [scene.fog, scene.background, scene.environment, scene.environmentIntensity];
  const backdrop = keep(junglePicture(THREE, jungleBackdrop(jungleDice(seed + 1), hour)));
  backdrop.mapping = THREE.EquirectangularReflectionMapping;
  scene.background = backdrop;
  scene.fog = new THREE.FogExp2(hour.fog, hour.density);
  let around = null;
  if (renderer) {
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const maker = new THREE.PMREMGenerator(renderer);
    around = maker.fromEquirectangular(backdrop); scene.environment = around.texture; scene.environmentIntensity = 0.9;
    maker.dispose();
  }
  const fill = new THREE.HemisphereLight(hour.fill[0], hour.fill[1], hour.fill[2]);
  const sun = new THREE.DirectionalLight(hour.light, hour.power), reach = 26;
  sun.castShadow = true; sun.shadow.mapSize.setScalar(rich ? 2048 : 1024);
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 140 });
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.06; sun.shadow.radius = 3;
  add(fill); add(sun); add(sun.target);

  // Ground.
  const litter = keep(junglePicture(THREE, jungleLitter(jungleDice(seed + 2)), { repeat: true }));
  litter.repeat.set(size / 3.2, size / 3.2);
  const floor = new THREE.PlaneGeometry(size * 1.7, size * 1.7, rich ? 220 : 120, rich ? 220 : 120).rotateX(-Math.PI / 2);
  { const p = floor.attributes.position; for (let i = 0; i < p.count; i += 1) p.setY(i, height(p.getX(i), p.getZ(i))); floor.computeVertexNormals(); }
  litter.repeat.multiplyScalar(1.7);
  const soil = standard({ map: litter, roughness: 0.92, metalness: 0, color: '#b9b09f' }, { kind: 'soil', ground: true });
  const land = new THREE.Mesh(keep(floor), soil); land.receiveShadow = true; add(land);

  // Trunks and roots.
  const barkSkin = keep(junglePicture(THREE, jungleBarkSkin(jungleDice(seed + 3)), { repeat: true }));
  const bark = standard({ map: barkSkin, roughness: 0.9, color: '#cfc3b0' }, { kind: 'bark', moss: 0.42 });
  const giants = [0, 1, 2].map((k) => jungleGiant(THREE, seed * 7 + k));
  giants.forEach((giant, kind) => {
    keep(giant.shape);
    add(jungleInstances(THREE, giant.shape, bark, layout.trees.filter((t) => t.kind === kind), (d, t) => { d.position.set(t.x, height(t.x, t.z) - 0.15, t.z); d.rotation.set(t.lean, t.turn, t.lean); d.scale.set(t.r, 0.85 + t.r * 0.2, t.r); }));
  });
  const roots = { position: [], uv: [], normal: [], index: [] };
  for (const tree of layout.trees) {
    for (const fin of giants[tree.kind].fins) {
      let a = tree.turn * -1 + fin.a, out = tree.r * (1 + fin.long * 0.55);
      const points = [[tree.x + Math.cos(a) * out * 0.6, height(tree.x, tree.z) + tree.r * 0.45, tree.z + Math.sin(a) * out * 0.6]], long = 2 + random() * 3.5;
      for (let i = 1; i <= 9; i += 1) {
        out += long / 9; a += (random() - 0.5) * 0.22;
        const x = tree.x + Math.cos(a) * out, z = tree.z + Math.sin(a) * out;
        points.push([x, height(x, z) + Math.max(-0.08, 0.16 * (1 - i / 7)) + Math.sin(i * 2.1) * 0.035, z]);
      }
      jungleTube(roots, points, (t) => tree.r * 0.19 * (1 - t) ** 1.3 + 0.015, 7, 2);
    }
  }
  const rootMesh = new THREE.Mesh(keep(jungleGeometry(THREE, roots)), bark); rootMesh.castShadow = rootMesh.receiveShadow = true; add(rootMesh);

  // Young trunks.
  const pole = keep(new THREE.CylinderGeometry(0.62, 1, 11, 9, 8).translate(0, 5.3, 0));
  { const p = pole.attributes.position; for (let i = 0; i < p.count; i += 1) { const y = p.getY(i); p.setXYZ(i, p.getX(i) + Math.sin(y * 0.6) * 0.9, y, p.getZ(i) + Math.cos(y * 0.45) * 0.6 - 0.6); } const uv = pole.attributes.uv; for (let i = 0; i < uv.count; i += 1) uv.setY(i, uv.getY(i) * 5); pole.computeVertexNormals(); }
  add(jungleInstances(THREE, pole, bark, layout.thin, (d, t) => { d.position.set(t.x, height(t.x, t.z) - 0.1, t.z); d.rotation.set(t.lean, t.turn, t.lean * 0.6); d.scale.set(t.r, 0.7 + random() * 0.6, t.r); }));

  // Leaves in masses: canopy far above, young crowns in the middle, a wall at the edge.
  const tuft = keep(junglePicture(THREE, jungleTuft(jungleDice(seed + 4))));
  // Leaves in their thousands take the cheaper light.
  const tuftSkin = (kind, sway, glow, color) => jungleDress(keep(new THREE.MeshLambertMaterial({ map: tuft, alphaTest: 0.45, side: THREE.DoubleSide, color })), shared, { kind, sway, glow });
  const clump = keep(jungleClump(THREE));
  const crowns = [];
  for (let i = 0; i < (rich ? 430 : 220); i += 1) crowns.push({ x: (random() * 2 - 1) * half * 1.3, y: 13 + random() ** 0.8 * 17, z: (random() * 2 - 1) * half * 1.3, s: 3 + random() * 4.5 });
  for (const tree of layout.trees) for (let i = 0; i < (rich ? 7 : 4); i += 1) crowns.push({ x: tree.x + (random() - 0.5) * 11, y: 15 + random() * 12, z: tree.z + (random() - 0.5) * 11, s: 3 + random() * 3 });
  add(jungleInstances(THREE, clump, tuftSkin('crown', 0.03, 0.34, '#b5c79a'), crowns, (d, c) => { d.position.set(c.x, c.y, c.z); d.rotation.set((random() - 0.5) * 0.7, random() * 6.28, (random() - 0.5) * 0.7); d.scale.set(c.s, c.s * 0.55, c.s); }, { cast: false, receive: false }));
  const middling = [];
  const twigs = { position: [], uv: [], normal: [], index: [] };
  for (const t of layout.thin) {
    const low = height(t.x, t.z), many = rich ? 7 : 4;
    for (let i = 0; i < many; i += 1) {
      const up = 3.2 + (i / many) * 6 + random(), a = i * 2.4 + random(), out = 0.7 + random() * 1.3, x = t.x + Math.cos(a) * out, z = t.z + Math.sin(a) * out;
      jungleTube(twigs, [[t.x, low + up - 0.7, t.z], [(t.x + x) / 2, low + up - 0.1, (t.z + z) / 2], [x, low + up, z]], (k) => t.r * 0.28 * (1 - k) + 0.012, 4, 1);
      middling.push({ x, y: low + up, z, s: 0.9 + random() * 0.9 });
      middling.push({ x: (t.x + x) / 2 + (random() - 0.5), y: low + up + random() * 0.3, z: (t.z + z) / 2 + (random() - 0.5), s: 0.6 + random() * 0.7 });
    }
  }
  for (const t of layout.trees) for (let i = 0; i < 16; i += 1) { const a = random() * 6.28, y = random() * 8, r = t.r * (1.02 + Math.exp(-y) * 0.5); middling.push({ x: t.x + Math.cos(a) * r, y: height(t.x, t.z) + y, z: t.z + Math.sin(a) * r, s: 0.3 + random() * 0.45 }); }
  add(jungleInstances(THREE, clump, tuftSkin('middle', 0.03, 0.14, '#d6e4b8'), middling, (d, c) => { d.position.set(c.x, c.y, c.z); d.rotation.set((random() - 0.5) * 0.6, random() * 6.28, (random() - 0.5) * 0.6); d.scale.set(c.s * (0.8 + random() * 0.4), c.s * 0.72, c.s); }, { cast: false }));
  const twigMesh = new THREE.Mesh(keep(jungleGeometry(THREE, twigs)), bark); add(twigMesh);
  const wall = [];
  for (let i = 0; i < (rich ? 640 : 340); i += 1) { const a = random() * 6.28, r = half * (1.0 + random() * 0.3); const x = Math.cos(a) * r, z = Math.sin(a) * r; wall.push({ x, z, y: height(x, z) + random() ** 1.7 * 8, s: 3 + random() * 3.6 }); }
  add(jungleInstances(THREE, clump, tuftSkin('wall', 0.02, 0.05, '#52683f'), wall, (d, c) => { d.position.set(c.x, c.y, c.z); d.rotation.set((random() - 0.5) * 0.8, random() * 6.28, (random() - 0.5) * 0.8); d.scale.setScalar(c.s); }, { cast: false, receive: false }));

  // Vines: strands hanging from the limbs and loops slung between trunks, with small leaves along them.
  const vines = { position: [], uv: [], normal: [], index: [] }, vineLeaves = [];
  const strand = (points, wide) => { jungleTube(vines, points, () => wide, 5, 1); for (let i = 1; i < points.length; i += 1) for (let k = 0; k < 2; k += 1) vineLeaves.push({ x: points[i][0] + (random() - 0.5) * 0.25, y: points[i][1] + random() * 0.3, z: points[i][2] + (random() - 0.5) * 0.25, s: 0.16 + random() * 0.3 }); };
  for (let i = 0; i < (rich ? 90 : 40); i += 1) {
    const t = layout.trees[Math.floor(random() * layout.trees.length)];
    if (!t) break;
    const x = t.x + (random() - 0.5) * 9, z = t.z + (random() - 0.5) * 9, top = 13 + random() * 8, low = height(x, z) + 2.4 + random() * 5, points = [];
    for (let s = 0; s <= 14; s += 1) points.push([x + Math.sin(s * 0.55 + i) * 0.18, top - ((top - low) * s) / 14, z + Math.cos(s * 0.4 + i) * 0.18]);
    strand(points, 0.012 + random() * 0.022);
  }
  for (let i = 0; i < layout.trees.length; i += 1) {
    const a = layout.trees[i], b = layout.trees.find((t, j) => j > i && Math.hypot(t.x - a.x, t.z - a.z) < 13);
    if (!b) continue;
    const y0 = 5 + random() * 6, y1 = 5 + random() * 6, sag = 1.5 + random() * 2.5, points = [];
    for (let s = 0; s <= 18; s += 1) { const t = s / 18; points.push([a.x + (b.x - a.x) * t, y0 + (y1 - y0) * t - Math.sin(t * Math.PI) * sag, a.z + (b.z - a.z) * t]); }
    strand(points, 0.035 + random() * 0.03);
  }
  const vineMesh = new THREE.Mesh(keep(jungleGeometry(THREE, vines)), standard({ map: barkSkin, color: '#8a8a68', roughness: 0.9 }, { kind: 'vine', moss: 0.2 })); vineMesh.castShadow = true; add(vineMesh);
  add(jungleInstances(THREE, clump, tuftSkin('vineleaf', 0.05, 0.16, '#d2e4a8'), vineLeaves, (d, c) => { d.position.set(c.x, c.y, c.z); d.rotation.set(random(), random() * 6.28, random()); d.scale.setScalar(c.s); }, { cast: false }));

  // Broad-leaf plants.
  const clear = (x, z, r) => layout.obstacles.every((o) => Math.hypot(x - o.x, z - o.z) > o.r + r);
  const spots = (many, r, within, near = 2.6) => { const list = []; for (let i = 0; i < many * 8 && list.length < many; i += 1) { const x = (random() * 2 - 1) * within, z = (random() * 2 - 1) * within; if (Math.hypot(x, z) > near && clear(x, z, r)) list.push({ x, z, turn: random() * 6.28, s: 0.6 + random() ** 1.5 * 0.9 }); } return list; };
  [0, 1, 2].forEach((kind) => {
    const map = keep(junglePicture(THREE, jungleBlade(jungleDice(seed + 20 + kind), kind)));
    const skin = standard({ map, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.42 }, { kind: `blade${kind}`, sway: 0.025, glow: 0.13 });
    const stem = standard({ color: '#4f6a28', roughness: 0.6 }, { kind: 'stem', sway: 0.025 });
    for (let v = 0; v < 2; v += 1) {
      const shape = junglePlant(THREE, seed * 5 + v, kind); keep(shape.leaves); keep(shape.stalks);
      const list = spots(Math.round((rich ? 44 : 16) * (size / 90) ** 2), 0.3, half - 1, 3.4);
      const set = (d, p) => { d.position.set(p.x, height(p.x, p.z) - 0.05, p.z); d.rotation.set(0, p.turn, 0); d.scale.setScalar(p.s); };
      add(jungleInstances(THREE, shape.leaves, skin, list, set, { cast: v === 0 }));
      add(jungleInstances(THREE, shape.stalks, stem, list, set, { cast: false }));
    }
  });

  // The floor layer: ferns, grass, bushes and small rocks.
  const places = [];
  for (let i = 0; i < (rich ? 8600 : 2800); i += 1) {
    const x = (random() * 2 - 1) * half * 1.1, z = (random() * 2 - 1) * half * 1.1;
    if (Math.hypot(x, z) > 0.8 && jungleNoise(x / 3.4, z / 3.4, seed + 11) > 0.3 && clear(x, z, -0.2)) places.push([x, z, height(x, z)]);
  }
  const wilds = growWilds(THREE, places, { seed: seed + 6, mix: { grass: 0.34, fern: 0.56, bush: 0.1 }, size: [0.45, 1.15], patch: 14, reach: 28 });
  wilds.group.traverse((o) => { if (o.isMesh && !o.material.userData.jungle) { o.material.userData.jungle = true; if (o.material.map) o.material.color.set('#b9d27c'); jungleDress(o.material, shared, { kind: `wild${o.material.map ? o.material.map.uuid : o.material.side}`, glow: o.material.map ? 0.12 : 0 }); o.castShadow = false; } });
  add(wilds.group); owned.push(wilds);

  // Rocks, stumps and fallen trunks: code-made first; scans take their place when they arrive.
  const stoneSkin = standard({ color: '#77746a', roughness: 0.85 }, { kind: 'stone', moss: 0.5 });
  const stone = keep(jungleStone(THREE, seed + 1));
  const rocks = add(jungleInstances(THREE, stone, stoneSkin, layout.boulders, (d, b) => { d.position.set(b.x, height(b.x, b.z) + b.r * 0.2, b.z); d.rotation.set(0, b.turn, 0); d.scale.setScalar(b.r); }));
  const pebbles = spots(rich ? 260 : 90, 0, half - 1, 1.5);
  add(jungleInstances(THREE, keep(jungleStone(THREE, seed + 2, 1)), stoneSkin, pebbles, (d, p) => { d.position.set(p.x, height(p.x, p.z), p.z); d.rotation.set(random(), p.turn, random()); d.scale.setScalar(0.04 + random() ** 2 * 0.22); }, { cast: false }));
  const logShape = keep(new THREE.CylinderGeometry(1, 1.12, 1, 24, 10).rotateZ(Math.PI / 2));
  { const p = logShape.attributes.position; for (let i = 0; i < p.count; i += 1) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + (jungleNoise(x * 9, Math.atan2(y, z) * 4, seed) - 0.5) * 0.3; p.setXYZ(i, x, y * k, z * k); } const uv = logShape.attributes.uv; for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) * 3, uv.getY(i) * 3); logShape.computeVertexNormals(); }
  const logs = add(jungleInstances(THREE, logShape, bark, layout.logs, (d, l) => { d.position.set(l.x, height(l.x, l.z) + l.r * 0.65, l.z); d.rotation.set(0, l.turn, 0); d.scale.set(l.long, l.r, l.r); }));
  const stumpShape = keep(jungleGiant(THREE, seed + 40).shape);
  { const p = stumpShape.attributes.position; for (let i = 0; i < p.count; i += 1) { const y = p.getY(i); if (y > 1.1) p.setXYZ(i, p.getX(i) * Math.max(0, 1 - (y - 1.1) * 4), 1.1 + jungleNoise(p.getX(i) * 6, p.getZ(i) * 6, seed) * 0.5, p.getZ(i) * Math.max(0, 1 - (y - 1.1) * 4)); } stumpShape.computeVertexNormals(); }
  const stumps = add(jungleInstances(THREE, stumpShape, bark, layout.stumps, (d, s) => { d.position.set(s.x, height(s.x, s.z) - 0.1, s.z); d.rotation.set(0, s.turn, 0); d.scale.set(s.r * 0.75, s.r, s.r * 0.75); }));

  // Light shafts, mist and pollen.
  const shaftMap = keep(junglePicture(THREE, jungleSoft(jungleDice(seed + 5), 'shaft')));
  const shaftSheet = keep(new THREE.PlaneGeometry(1, 1));
  const shafts = [];
  for (let i = 0; i < (rich ? 22 : 9); i += 1) {
    const material = keep(new THREE.MeshBasicMaterial({ map: shaftMap, color: hour.shaft, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide, opacity: 0.1 }));
    const beam = new THREE.Mesh(shaftSheet, material), a = random() * 6.28, r = 5 + random() * 30, x = Math.cos(a) * r, z = Math.sin(a) * r - 4;
    beam.scale.set(0.8 + random() * 2.6, 26, 1); beam.position.set(x, height(x, z), z).addScaledVector(sunWay, 10.5); beam.userData = { strength: 0.06 + random() * 0.09, phase: random() * 6 };
    shafts.push(add(beam));
  }
  const mistMap = keep(junglePicture(THREE, jungleSoft(jungleDice(seed + 6), 'mist')));
  const mists = [];
  for (let i = 0; i < (rich ? 46 : 18); i += 1) {
    const material = keep(new THREE.SpriteMaterial({ map: mistMap, color: new THREE.Color(hour.fog).lerp(new THREE.Color('#ffffff'), 0.35), transparent: true, depthWrite: false, opacity: 0.2 }));
    const puff = new THREE.Sprite(material), x = (random() * 2 - 1) * half, z = (random() * 2 - 1) * half;
    puff.position.set(x, height(x, z) + 0.5 + random() * 0.9, z); puff.scale.set(7 + random() * 9, 1.8 + random() * 2.2, 1); puff.userData = { drift: 0.15 + random() * 0.35 };
    mists.push(add(puff));
  }
  const motes = rich ? 900 : 300, motePlace = new Float32Array(motes * 3), moteSeed = new Float32Array(motes);
  for (let i = 0; i < motes; i += 1) { motePlace.set([random() * 24 - 12, random() * 6, random() * 24 - 12], i * 3); moteSeed[i] = random() * 6.28; }
  const moteShape = keep(new THREE.BufferGeometry()); moteShape.setAttribute('position', new THREE.BufferAttribute(motePlace, 3));
  const moteMap = keep(junglePicture(THREE, jungleSoft(jungleDice(1), 'dot')));
  const pollen = new THREE.Points(moteShape, keep(new THREE.PointsMaterial({ map: moteMap, color: '#fff2b8', size: 0.035, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending })));
  pollen.frustumCulled = false; add(pollen);

  // Photographed surfaces and scanned things, as they arrive.
  let gone = false;
  const missing = [];
  const anisotropy = renderer ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
  const picture = async (slug, map) => {
    const t = await new THREE.TextureLoader().loadAsync(`${JUNGLE_SCANS}/Textures/jpg/1k/${slug}/${slug}_${map}_1k.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = anisotropy;
    if (map === 'diff') t.colorSpace = THREE.SRGBColorSpace;
    return keep(t);
  };
  const surface = async (slug, material, repeat, tint) => {
    const [map, normal] = await Promise.all([picture(slug, 'diff'), picture(slug, 'nor_gl')]);
    if (gone) return;
    map.repeat.set(...repeat); normal.repeat.set(...repeat);
    material.map = map; material.normalMap = normal; material.color.set(tint); material.needsUpdate = true;
  };
  // Poly Haven keeps the pictures of a glTF beside the model's own address.
  const loadModel = async (name) => {
    const manager = new THREE.LoadingManager();
    manager.setURLModifier((url) => url.replace(`/Models/gltf/1k/${name}/textures/`, `/Models/jpg/1k/${name}/`).replace(`/Models/gltf/1k/${name}/${name}.bin`, `/Models/gltf/8k/${name}/${name}.bin`));
    const { scene: model } = await new GLTFLoader(manager).loadAsync(`${JUNGLE_SCANS}/Models/gltf/1k/${name}/${name}_1k.gltf`);
    model.updateMatrixWorld(true);
    const parts = [];
    model.traverse((o) => {
      if (!o.isMesh) return;
      const g = o.geometry.clone().applyMatrix4(o.matrixWorld); g.computeBoundingBox();
      const box = g.boundingBox, mid = box.getCenter(new THREE.Vector3()), wide = box.getSize(new THREE.Vector3());
      g.translate(-mid.x, -box.min.y, -mid.z);
      parts.push({ geometry: keep(g), material: o.material, wide });
      keep(o.material);
      for (const key of ['map', 'normalMap', 'roughnessMap', 'aoMap', 'metalnessMap']) if (o.material[key]) keep(o.material[key]);
    });
    return parts;
  };
  const dressScan = (material, kind, options) => { if (!material.userData.jungle) { material.userData.jungle = true; material.metalness = 0; material.metalnessMap = null; jungleDress(material, shared, { kind, ...options }); } return material; };
  const jobs = [];
  if (scans) {
    jobs.push(surface('brown_mud_leaves_01', soil, [size * 1.7 / 2.6, size * 1.7 / 2.6], '#c4bba8'));
    jobs.push(surface('bark_willow_02', bark, [1, 1], '#d8cdbd'));
    jobs.push(surface('mossy_rock', stoneSkin, [1, 1], '#c8c4b8'));
    if (GLTFLoader) {
      jobs.push(loadModel('fern_02').then((parts) => {
        if (gone) return;
        const list = spots(rich ? 70 : 26, 0.15, half * 0.75, 2.2);
        parts.forEach((part, k) => {
          const skin = dressScan(part.material, 'scanfern', { sway: 0.02, glow: 0.16 });
          skin.side = THREE.DoubleSide; skin.alphaTest = 0.4; skin.transparent = false; skin.depthWrite = true; if (skin.color) skin.color.set('#e4f0c0');
          const scale = 1.15 / Math.max(part.wide.x, part.wide.z, 0.2);
          add(jungleInstances(THREE, part.geometry, skin, list.filter((_, i) => i % parts.length === k), (d, p) => { d.position.set(p.x, height(p.x, p.z) - 0.04, p.z); d.rotation.set(0, p.turn, 0); d.scale.setScalar(p.s * scale); }, { cast: false }));
        });
      }));
      jobs.push(loadModel('rock_moss_set_01').then((parts) => {
        if (gone) return;
        rocks.visible = false;
        parts.forEach((part, k) => {
          const wide = Math.max(part.wide.x, part.wide.z, 0.05);
          add(jungleInstances(THREE, part.geometry, dressScan(part.material, 'scanrock', { moss: 0.12 }), layout.boulders.filter((_, i) => i % parts.length === k), (d, b) => { d.position.set(b.x, height(b.x, b.z) - 0.1, b.z); d.rotation.set(0, b.turn, 0); d.scale.setScalar((b.r * 2.3) / wide); }));
        });
      }));
      jobs.push(loadModel('tree_stump_01').then((parts) => {
        if (gone || !parts.length) return;
        stumps.visible = false;
        const whole = parts[0], wide = Math.max(whole.wide.x, whole.wide.z);
        add(jungleInstances(THREE, whole.geometry, dressScan(whole.material, 'scanstump', { moss: 0.2 }), layout.stumps, (d, s) => { d.position.set(s.x, height(s.x, s.z) - 0.08, s.z); d.rotation.set(0, s.turn, 0); d.scale.setScalar((s.r * 2.6) / wide); }));
      }));
      if (rich) jobs.push(loadModel('dead_tree_trunk_02').then((parts) => {
        if (gone || !parts.length) return;
        const near = [...layout.logs].sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z)).slice(0, 2), hide = new THREE.Matrix4().makeScale(0, 0, 0);
        layout.logs.forEach((l, i) => { if (near.includes(l)) logs.setMatrixAt(i, hide); });
        logs.instanceMatrix.needsUpdate = true;
        const whole = parts[0], alongX = whole.wide.x >= whole.wide.z, long = alongX ? whole.wide.x : whole.wide.z;
        add(jungleInstances(THREE, whole.geometry, dressScan(whole.material, 'scanlog', { moss: 0.25 }), near, (d, l) => { d.position.set(l.x, height(l.x, l.z) - 0.05, l.z); d.rotation.set(0, l.turn + (alongX ? 0 : Math.PI / 2), 0); d.scale.setScalar(l.long / long); }));
      }));
    }
  }
  const ready = Promise.all(jobs.map((job) => job.catch((error) => { missing.push(String(error?.message || error)); }))).then(() => missing);

  const glow = camera && renderer ? lens(THREE, renderer, { glow: 0.5, over: 0.95, exposure: hour.exposure, colour: 0.93, contrast: 1.06, warm: 0.015, edge: 0.34, grain: 0.015, samples: rich ? 2 : 0, ...film }) : null;
  if (glow) owned.push(glow);
  let seconds = 0, picture3 = 0;
  const shadowBefore = renderer?.shadowMap.autoUpdate;
  if (renderer) { renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true; }
  const eye = new THREE.Vector3(), side = new THREE.Vector3(), face = new THREE.Vector3(), basis = new THREE.Matrix4();
  const move = (dt = 0.016, view = camera) => {
    dt = Math.max(0, Math.min(0.1, dt)); seconds += dt; shared.jungleTime.value = seconds;
    if (view) view.getWorldPosition(eye); else eye.set(0, 1.7, 0);
    // The shadow square follows the eye in whole steps, so shadow edges do not crawl.
    const sx = Math.round(eye.x * 2) / 2, sz = Math.round(eye.z * 2) / 2;
    sun.target.position.set(sx, 0, sz); sun.position.set(sx, 0, sz).addScaledVector(sunWay, 70);
    picture3 += 1;
    if (renderer && picture3 % 3 === 0) renderer.shadowMap.needsUpdate = true;
    wilds.move(seconds, view);
    for (const beam of shafts) {
      side.copy(eye).sub(beam.position); face.copy(side).addScaledVector(sunWay, -side.dot(sunWay)).normalize(); side.crossVectors(sunWay, face).normalize();
      beam.quaternion.setFromRotationMatrix(basis.makeBasis(side, sunWay, face));
      const near = Math.hypot(beam.position.x - eye.x - sunWay.x * 10, beam.position.z - eye.z - sunWay.z * 10);
      beam.material.opacity = beam.userData.strength * Math.min(1, Math.max(0, (near - 2.5) / 7)) * (0.8 + 0.2 * Math.sin(seconds * 0.5 + beam.userData.phase));
    }
    for (const puff of mists) {
      puff.position.x += puff.userData.drift * dt;
      if (puff.position.x > half) puff.position.x = -half;
      puff.material.opacity = 0.17 * Math.min(1, Math.max(0, (Math.hypot(puff.position.x - eye.x, puff.position.z - eye.z) - 4) / 9));
    }
    pollen.position.set(0, 0, 0);
    for (let i = 0; i < motes; i += 1) {
      let x = motePlace[i * 3] + Math.sin(seconds * 0.5 + moteSeed[i]) * dt * 0.25, y = motePlace[i * 3 + 1] + Math.sin(seconds * 0.8 + moteSeed[i] * 3) * dt * 0.14, z = motePlace[i * 3 + 2] + Math.cos(seconds * 0.4 + moteSeed[i] * 2) * dt * 0.25;
      if (x - eye.x > 12) x -= 24; else if (x - eye.x < -12) x += 24;
      if (z - eye.z > 12) z -= 24; else if (z - eye.z < -12) z += 24;
      if (y > 6) y -= 6; else if (y < 0) y += 6;
      motePlace[i * 3] = x; motePlace[i * 3 + 1] = y; motePlace[i * 3 + 2] = z;
    }
    moteShape.attributes.position.needsUpdate = true;
  };
  move(0);

  return {
    group, height, seed, size, limit: half - 2, obstacles: layout.obstacles, layout, sun, ready,
    spawn: { x: 0, z: 0 }, credits: scans ? 'Scans and textures: Poly Haven (CC0)' : '',
    move,
    render(view = camera, onto = scene) { if (glow) glow.render(onto, view, seconds); else renderer?.render(onto, view); },
    dispose() {
      gone = true; scene.remove(group);
      if (renderer) renderer.shadowMap.autoUpdate = shadowBefore;
      group.traverse((o) => { if (o.isInstancedMesh) o.dispose(); });
      owned.forEach((o) => o.dispose()); sun.shadow.map?.dispose(); around?.dispose();
      [scene.fog, scene.background, scene.environment] = before; if (before[3] !== undefined) scene.environmentIntensity = before[3];
    },
  };
}

export { jungleWorld };
// For tests only: not part of what an app imports.
export { jungleLayout, jungleHeight, JUNGLE_HOURS };
