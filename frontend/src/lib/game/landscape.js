/*
 * A finished piece of country in one call: eroded land with blended textures, rivers and lakes, a road network with
 * bends, bridges and junctions, forests, rocks, villages, traffic and one light. Xroga's own code.
 */
import { outdoorLight } from './atmosphere.js';
import { growTrees } from './flora.js';
import { matter, surfacePixels } from './look.js';
import { terraLand, terraRandom } from './terraform.js';
import { roadnetEarthworks, roadnetMeshes, roadnetPlan } from './roadnet.js';
import { trafficFlow } from './traffic.js';

const landscapeClamp = (v, a, b) => Math.max(a, Math.min(b, v));
const landscapeEase = (a, b, t) => { const k = landscapeClamp((t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

/* Colours of each kind of country: soft ground, its second shade, earth, rock and the height where snow starts (0 to 1). */
const LANDSCAPE_LOOKS = {
  mountains: { soft: '#5f7338', dry: '#8b8550', earth: '#7d6a4c', rock: '#7c7974', snow: 0.66, trees: ['pine', 'oak'], mood: 'day' },
  hills: { soft: '#63803a', dry: '#97904f', earth: '#86704f', rock: '#857f74', snow: 2, trees: ['oak', 'birch', 'maple'], mood: 'day' },
  valley: { soft: '#587737', dry: '#8c8a4a', earth: '#7d6848', rock: '#77756e', snow: 0.82, trees: ['pine', 'oak', 'birch'], mood: 'day' },
  canyon: { soft: '#b0803f', dry: '#c59455', earth: '#a85f38', rock: '#9c5434', snow: 2, trees: ['pine'], mood: 'evening' },
  islands: { soft: '#5c8438', dry: '#8f9648', earth: '#d3bd86', rock: '#82796a', snow: 2, trees: ['plane', 'oak'], mood: 'day' },
  dunes: { soft: '#d6ad6c', dry: '#e2bd7e', earth: '#c99c5c', rock: '#a97b4e', snow: 2, trees: [], mood: 'evening' },
};

function landscapeTexture(THREE, kind, seed, colour) {
  const pixels = surfacePixels(kind, 256, seed), data = colour ? pixels.colour : pixels.normal;
  const canvas = Object.assign(globalThis.document.createElement('canvas'), { width: 256, height: 256 }), g = canvas.getContext('2d'), image = g.createImageData(256, 256);
  if (colour) {
    // Grain only, around mid grey: the colour of the place comes from the land itself.
    let mean = 0;
    for (let i = 0; i < data.length; i += 4) mean += (data[i] + data[i + 1] + data[i + 2]) / 3;
    mean /= data.length / 4;
    for (let i = 0; i < data.length; i += 4) { const v = landscapeClamp(128 + ((data[i] + data[i + 1] + data[i + 2]) / 3 - mean) * 1.9, 0, 255); image.data[i] = image.data[i + 1] = image.data[i + 2] = v; image.data[i + 3] = 255; }
  } else image.data.set(data);
  g.putImageData(image, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.anisotropy = 8;
  return map;
}

/* The ground: each vertex knows its colour and how rocky it is; grain is laid over in world metres at two scales. */
function landscapeGround(THREE, land, network, look, seed) {
  const { n, cell, span, data } = land.grid, random = terraRandom(seed + 3);
  const position = new Float32Array(n * n * 3), normal = new Float32Array(n * n * 3), colour = new Float32Array(n * n * 3), stony = new Float32Array(n * n), index = new Uint32Array((n - 1) * (n - 1) * 6);
  let low = Infinity, high = -Infinity;
  for (const v of data) { low = Math.min(low, v); high = Math.max(high, v); }
  const tone = (hex) => new THREE.Color(hex);
  const soft = tone(look.soft), dry = tone(look.dry), earth = tone(look.earth), rock = tone(look.rock), snow = tone('#e9edf2'), bed = tone('#5d5647'), c = new THREE.Color();
  const patch = (x, z) => Math.sin(x * 0.031 + seed) * Math.sin(z * 0.043) + Math.sin((x + z) * 0.017) * 0.7 + Math.sin(x * 0.11 - z * 0.09) * 0.3;
  for (let j = 0; j < n; j += 1) for (let i = 0; i < n; i += 1) {
    const at = j * n + i, x = i * cell - span / 2, z = j * cell - span / 2, y = data[at];
    position.set([x, y, z], at * 3);
    const dx = data[j * n + Math.min(n - 1, i + 1)] - data[j * n + Math.max(0, i - 1)], dz = data[Math.min(n - 1, j + 1) * n + i] - data[Math.max(0, j - 1) * n + i];
    const len = Math.hypot(dx, 2 * cell, dz), up = (2 * cell) / len;
    normal.set([-dx / len, up, -dz / len], at * 3);
    const tall = (y - low) / (high - low || 1), steep = 1 - up;
    c.copy(soft).lerp(dry, landscapeEase(-0.5, 1.1, patch(x, z)));
    c.lerp(earth, landscapeEase(0.09, 0.22, steep) * 0.8);
    const stone = landscapeEase(0.18, 0.36, steep + (tall - 0.6) * 0.12);
    // Layers in the rock face.
    c.lerp(rock.clone().offsetHSL(0, 0, Math.sin(y * 0.55 + patch(x, z)) * 0.045), stone);
    const white = landscapeEase(look.snow - 0.05, look.snow + 0.08, tall + patch(x, z) * 0.03) * landscapeEase(0.55, 0.3, steep);
    c.lerp(snow, white);
    const water = land.wetLevel[at];
    if (!Number.isNaN(water) && y < water + 0.7) c.lerp(bed, landscapeEase(water + 0.7, water - 0.4, y));
    else if (land.sea > -Infinity && y < land.sea + 2.5) c.lerp(earth, landscapeEase(land.sea + 2.5, land.sea + 0.5, y));
    const road = network?.nearest(x, z);
    if (road && !road.bridge) c.lerp(earth, landscapeEase(network.width / 2 + 7, network.width / 2 + 2, road.distance) * 0.7);
    const shade = 0.93 + random() * 0.14;
    colour.set([c.r * shade, c.g * shade, c.b * shade], at * 3);
    stony[at] = stone * (1 - white);
  }
  for (let j = 0, k = 0; j < n - 1; j += 1) for (let i = 0; i < n - 1; i += 1) {
    const a = j * n + i;
    index.set([a, a + n, a + 1, a + 1, a + n, a + n + 1], k); k += 6;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3)); geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colour, 3)); geometry.setAttribute('stony', new THREE.BufferAttribute(stony, 1));
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97, metalness: 0 });
  const grass = landscapeTexture(THREE, 'grass', seed, true), stone = landscapeTexture(THREE, 'concrete', seed + 1, true), bumps = landscapeTexture(THREE, 'ground', seed + 2, false);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.softGrain = { value: grass }; shader.uniforms.rockGrain = { value: stone }; shader.uniforms.bumpGrain = { value: bumps };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float stony;\nvarying float vStony;\nvarying vec3 vPlace;\nvarying vec3 vLean;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStony = stony; vPlace = position; vLean = normal;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vStony;\nvarying vec3 vPlace;\nvarying vec3 vLean;\nuniform sampler2D softGrain;\nuniform sampler2D rockGrain;\nuniform sampler2D bumpGrain;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      float nearSoft = texture2D(softGrain, vPlace.xz / 4.3).r, wideSoft = texture2D(softGrain, vPlace.xz / 37.0 + 0.3).r;
      vec3 side = abs(normalize(vLean));
      float face = (texture2D(rockGrain, vPlace.zy / 9.0).r * side.x + texture2D(rockGrain, vPlace.xy / 9.0).r * side.z + texture2D(rockGrain, vPlace.xz / 9.0).r * side.y) / (side.x + side.y + side.z);
      float grain = mix(nearSoft * 1.1 + 0.45, face * 1.5 + 0.25, vStony) * (0.62 + wideSoft * 0.76);
      diffuseColor.rgb *= grain;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      vec3 bump = texture2D(bumpGrain, vPlace.xz / 5.0).xyz * 2.0 - 1.0;
      normal = normalize(normal + (viewMatrix * vec4(bump.x, 0.0, -bump.y, 0.0)).xyz * 0.55);`);
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true; mesh.castShadow = true; mesh.name = 'ground';
  return mesh;
}

/* Ripples for the water, repeating without a seam. */
function landscapeRipples(THREE, seed) {
  const size = 256, canvas = Object.assign(globalThis.document.createElement('canvas'), { width: size, height: size }), g = canvas.getContext('2d'), image = g.createImageData(size, size);
  const trains = [[3, 1], [-2, 5], [7, 4], [-9, 2], [5, -11], [13, 8], [-6, -14]].map(([a, b], k) => [a, b, k * 2.4 + seed, 1 / Math.hypot(a, b)]);
  const wave = (u, v) => trains.reduce((sum, [a, b, shift, tall]) => sum + Math.sin(((u * a + v * b) * Math.PI) / 128 + shift) * tall, 0) * 4;
  for (let v = 0; v < size; v += 1) for (let u = 0; u < size; u += 1) {
    const i = (v * size + u) * 4;
    image.data.set([128 + (wave(u - 1, v) - wave(u + 1, v)) * 100, 128 + (wave(u, v - 1) - wave(u, v + 1)) * 100, 255, 255], i);
  }
  g.putImageData(image, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}

/* River surfaces, lake surfaces and the sea. */
function landscapeWater(THREE, land, seed) {
  const group = new THREE.Group(), ripples = landscapeRipples(THREE, seed);
  const material = new THREE.MeshStandardMaterial({ color: '#2f6672', roughness: 0.08, metalness: 0.55, normalMap: ripples, normalScale: new THREE.Vector2(0.35, 0.35), transparent: true, opacity: 0.9, side: THREE.DoubleSide });
  const build = (position, index) => {
    const g = new THREE.BufferGeometry(), uv = [];
    for (let i = 0; i < position.length; i += 3) uv.push(position[i] / 24, position[i + 2] / 24);
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(position.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(index);
    const mesh = new THREE.Mesh(g, material);
    mesh.receiveShadow = true; group.add(mesh);
  };
  for (const river of land.rivers) {
    const position = [], index = [];
    river.forEach(([x, y, z, width], i) => {
      const a = river[Math.max(0, i - 1)], b = river[Math.min(river.length - 1, i + 1)], len = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1;
      const lx = ((b[2] - a[2]) / len) * (width / 2 + 0.8), lz = (-(b[0] - a[0]) / len) * (width / 2 + 0.8);
      position.push(x + lx, y - 0.25, z + lz, x - lx, y - 0.25, z - lz);
      if (i) { const v = i * 2 - 2; index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
    });
    build(position, index);
  }
  const { n, cell, span } = land.grid, position = [], index = [];
  const lake = (i, j) => (i >= 0 && j >= 0 && i < n && j < n ? land.lakes[j * n + i] : NaN);
  for (let j = 0; j < n - 1; j += 1) for (let i = 0; i < n - 1; i += 1) {
    // Any wet corner or neighbour floods the whole square: the shore then hides the edge.
    let level = NaN;
    for (let a = -1; a <= 2; a += 1) for (let b = -1; b <= 2; b += 1) { const w = lake(i + a, j + b); if (!Number.isNaN(w)) level = w; }
    if (Number.isNaN(level)) continue;
    const v = position.length / 3, x = i * cell - span / 2, z = j * cell - span / 2;
    position.push(x, level - 0.05, z, x + cell, level - 0.05, z, x, level - 0.05, z + cell, x + cell, level - 0.05, z + cell);
    index.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
  }
  if (index.length) build(position, index);
  if (land.sea > -Infinity) {
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(span * 8, span * 8).rotateX(-Math.PI / 2), material.clone());
    const map = ripples.clone(); map.repeat.set(span / 3, span / 3); map.needsUpdate = true;
    sea.material.normalMap = map; sea.position.y = land.sea; group.add(sea);
  }
  return { group, move: (seconds) => { ripples.offset.set(seconds * 0.018, seconds * 0.011); } };
}

/* A plain but well shaped car: a side outline pressed out, glass, wheels and lamps. Faces +z, wheels on y 0. */
function landscapeCar(THREE, colour = '#b8322a') {
  const car = new THREE.Group(), paint = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.28, metalness: 0.55 });
  const glass = new THREE.MeshStandardMaterial({ color: '#1c2630', roughness: 0.05, metalness: 0.9 }), tyre = new THREE.MeshStandardMaterial({ color: '#17181a', roughness: 0.9 }), rim = new THREE.MeshStandardMaterial({ color: '#c8ccd2', roughness: 0.3, metalness: 0.9 });
  const press = (outline, wide, bevel, material) => {
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(shape, { depth: wide - bevel * 2, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3 });
    g.translate(0, 0, -(wide - bevel * 2) / 2); g.rotateY(-Math.PI / 2);
    const mesh = new THREE.Mesh(g, material); mesh.castShadow = true; car.add(mesh);
  };
  press([[-2.1, 0.42], [2.05, 0.42], [2.15, 0.7], [1.9, 0.86], [0.85, 0.98], [-1.55, 1.02], [-2.15, 0.9]], 1.82, 0.12, paint);
  press([[-1.5, 0.98], [0.95, 0.96], [0.3, 1.42], [-0.9, 1.46]], 1.62, 0.06, glass);
  press([[-0.95, 1.42], [0.28, 1.39], [0.2, 1.52], [-0.82, 1.55]], 1.56, 0.05, paint);
  const wheel = new THREE.CylinderGeometry(0.37, 0.37, 0.28, 20).rotateZ(Math.PI / 2), hub = new THREE.CylinderGeometry(0.22, 0.22, 0.3, 12).rotateZ(Math.PI / 2);
  for (const x of [-0.82, 0.82]) for (const z of [-1.35, 1.35]) for (const [g, m] of [[wheel, tyre], [hub, rim]]) { const w = new THREE.Mesh(g, m); w.position.set(x, 0.37, z); w.castShadow = true; car.add(w); }
  for (const [z, glow] of [[2.2, '#fff4d0'], [-2.22, '#ff2a1a']]) for (const x of [-0.6, 0.6]) { const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.06), new THREE.MeshStandardMaterial({ color: glow, emissive: glow, emissiveIntensity: 0.7 })); lamp.position.set(x, 0.76, z); car.add(lamp); }
  return car;
}

/* Houses with pitched roofs along the roads near each town. */
function landscapeVillages(THREE, land, network, seed) {
  const random = terraRandom(seed + 41), spots = [];
  for (const [tx, tz] of network.towns) {
    for (let tries = 0, made = 0; tries < 160 && made < 9; tries += 1) {
      const road = network.roads[Math.floor(random() * network.roads.length)];
      if (!road) break;
      const p = road.points[Math.floor(random() * road.points.length)], side = random() < 0.5 ? 1 : -1, out = network.width / 2 + 9 + random() * 7;
      const x = p.x + p.tz * out * side, z = p.z - p.tx * out * side;
      if (p.bridge || Math.hypot(p.x - tx, p.z - tz) > 85 || land.slope(x, z) > 0.28 || land.waterAt(x, z) !== null) continue;
      const near = network.nearest(x, z);
      if ((near && near.distance < network.width / 2 + 7) || spots.some((s) => Math.hypot(s.x - x, s.z - z) < 13)) continue;
      spots.push({ x, z, y: Math.min(land.height(x - 4, z - 4), land.height(x + 4, z + 4), land.height(x, z)), turn: Math.atan2(p.x - x, p.z - z), wide: 6 + random() * 3, deep: 5 + random() * 2, tall: 3 + random() * 2.4, shade: Math.floor(random() * 4) });
      made += 1;
    }
  }
  const group = new THREE.Group();
  if (!spots.length) return { group, spots };
  const brick = matter(THREE, 'brick', { repeat: 2, seed }), plaster = matter(THREE, 'concrete', { repeat: 1, tint: '#ffffff', seed }), roofing = matter(THREE, 'wood', { repeat: 2, tint: '#a5493a', seed });
  const walls = [brick, plaster, matter(THREE, 'concrete', { tint: '#f0d9a8', seed }), matter(THREE, 'wood', { repeat: 2, seed })];
  const gable = new THREE.Shape([new THREE.Vector2(-0.58, 0), new THREE.Vector2(0.58, 0), new THREE.Vector2(0, 0.55)]);
  const roof = new THREE.ExtrudeGeometry(gable, { depth: 1.12, bevelEnabled: false }).translate(0, 0, -0.56);
  const dark = new THREE.MeshStandardMaterial({ color: '#26333d', roughness: 0.1, metalness: 0.8 });
  for (const s of spots) {
    const house = new THREE.Group();
    const part = (g, m, x, y, z, sx = 1, sy = 1, sz = 1) => { const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); mesh.scale.set(sx, sy, sz); mesh.castShadow = mesh.receiveShadow = true; house.add(mesh); };
    part(new THREE.BoxGeometry(s.wide, s.tall + 1.5, s.deep), walls[s.shade], 0, (s.tall - 1.5) / 2, 0);
    part(roof, roofing, 0, s.tall, 0, s.wide, s.deep * 0.55, s.deep);
    part(new THREE.BoxGeometry(1.1, 2.1, 0.12), dark, 0, 1.05, s.deep / 2 + 0.02);
    for (const x of [-s.wide / 3.2, s.wide / 3.2]) part(new THREE.BoxGeometry(1.2, 1.1, 0.12), dark, x, 1.8, s.deep / 2 + 0.02);
    part(new THREE.BoxGeometry(0.6, 1.8, 0.6), brick, s.wide * 0.28, s.tall + 1.5, -s.deep * 0.18);
    house.position.set(s.x, s.y, s.z); house.rotation.y = s.turn; group.add(house);
  }
  return { group, spots };
}

/**
 * The whole country. landscapeWorld(THREE, { scene, renderer, seed, kind: 'hills' | 'mountains' | 'valley' | 'canyon' |
 * 'islands' | 'dunes', size, towns, cars, trees, mood }) gives { group, land, network, traffic, height(x, z) (ground or
 * road, what wheels and feet stand on), onRoad(x, z), waterAt(x, z), spawn: { x, y, z, yaw }, update(seconds, focus),
 * car(colour), light, dispose() }. With a scene it adds itself and lights it.
 */
function landscapeWorld(THREE, { scene, renderer, seed = 1, kind = 'hills', size = 900, detail = 257, height, towns = 5, roads = true, cars = 18, trees = 1400, villages = true, mood, others } = {}) {
  const look = LANDSCAPE_LOOKS[kind] || LANDSCAPE_LOOKS.hills, group = new THREE.Group(), random = terraRandom(seed + 9);
  const land = terraLand({ seed, kind, size, detail, height });
  let network = null;
  if (roads && towns > 1) {
    network = roadnetPlan(land, { seed, towns });
    roadnetEarthworks(land, network);
    group.add(roadnetMeshes(THREE, network, land));
  }
  group.add(landscapeGround(THREE, land, network, look, seed));
  const water = landscapeWater(THREE, land, seed);
  group.add(water.group);
  const homes = villages && network ? landscapeVillages(THREE, land, network, seed) : { group: new THREE.Group(), spots: [] };
  group.add(homes.group);
  const free = (x, z, clear) => {
    if (land.waterAt(x, z) !== null || land.height(x, z) < land.sea + 1.5) return false;
    const near = network?.nearest(x, z);
    return !(near && near.distance < network.width / 2 + clear) && !homes.spots.some((s) => Math.hypot(s.x - x, s.z - z) < 8);
  };
  const woods = [];
  for (let tries = 0; woods.length < trees && tries < trees * 8; tries += 1) {
    const x = (random() - 0.5) * size * 0.98, z = (random() - 0.5) * size * 0.98;
    // Trees stand in woods with clearings between.
    const thick = Math.sin(x * 0.019 + seed) * Math.cos(z * 0.023) + Math.sin((x - z) * 0.009 + seed * 2);
    if (random() > landscapeEase(-0.5, 0.9, thick) + 0.04 || land.slope(x, z) > 0.55 || !free(x, z, 6)) continue;
    woods.push([x, z, land.height(x, z) - 0.25]);
  }
  const forest = woods.length && look.trees.length ? growTrees(THREE, woods, { kinds: look.trees, seed, variants: 1, size: kind === 'dunes' || kind === 'canyon' ? [0.45, 0.8] : [0.7, 1.15] }) : null;
  if (forest) group.add(forest.group);
  // Thin the cut-out less, or far crowns vanish and the trees look bare.
  forest?.group.traverse((o) => { if (o.isMesh && o.material.alphaTest > 0) o.material.alphaTest = 0.22; });

  const boulder = new THREE.IcosahedronGeometry(1, 1), corner = boulder.attributes.position;
  for (let i = 0; i < corner.count; i += 1) {
    const x = corner.getX(i), y = corner.getY(i), z = corner.getZ(i), k = 0.75 + 0.5 * Math.abs(Math.sin(x * 12.9 + y * 78.2 + z * 37.7));
    corner.setXYZ(i, x * k, y * k * 0.7, z * k);
  }
  boulder.computeVertexNormals();
  const stone = matter(THREE, 'concrete', { tint: `#${new THREE.Color(look.rock).lerp(new THREE.Color('#ffffff'), 0.65).getHexString()}`, seed: seed + 5 });
  stone.flatShading = true;
  const tufts = [], stones = [], thing = new THREE.Object3D();
  const scatter = (list, count, test) => { for (let tries = 0; list.length < count && tries < count * 5; tries += 1) { const x = (random() - 0.5) * size * 0.95, z = (random() - 0.5) * size * 0.95; if (test(x, z)) list.push([x, z]); } };
  scatter(stones, 700, (x, z) => free(x, z, 3) && random() < 0.15 + land.slope(x, z));
  const rocks = new THREE.InstancedMesh(boulder, stone, Math.max(1, stones.length));
  stones.forEach(([x, z], i) => { const k = 0.3 + random() ** 3 * 2.6; thing.position.set(x, land.height(x, z) + k * 0.15, z); thing.rotation.set(random() * 0.4, random() * 6.28, random() * 0.4); thing.scale.setScalar(k); thing.updateMatrix(); rocks.setMatrixAt(i, thing.matrix); });
  rocks.count = stones.length; rocks.castShadow = rocks.receiveShadow = true; group.add(rocks);
  // Grass beside the roads and in the open, where the camera of a driving or walking game looks.
  if (network && kind !== 'dunes' && kind !== 'canyon') {
    for (const road of network.roads) for (const p of road.points) if (!p.bridge) for (let k = 0; k < 6 && tufts.length < 16000; k += 1) {
      const side = random() < 0.5 ? 1 : -1, out = network.width / 2 + 1.6 + random() ** 1.6 * 16, x = p.x + p.tz * out * side + (random() - 0.5) * 3, z = p.z - p.tx * out * side + (random() - 0.5) * 3;
      if (free(x, z, 1.4) && land.slope(x, z) < 0.6) tufts.push([x, z]);
    }
  }
  const blades = new THREE.BufferGeometry(), v = [];
  for (let b = 0; b < 7; b += 1) { const a = b * 2.4, r = 0.1 + (b % 3) * 0.13, x = Math.cos(a) * r, z = Math.sin(a) * r; v.push(x - 0.035, 0, z, x + 0.035, 0, z, x * 1.9, 0.32 + (b % 4) * 0.09, z * 1.9); }
  blades.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  blades.setAttribute('normal', new THREE.Float32BufferAttribute(v.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  const sward = new THREE.InstancedMesh(blades, new THREE.MeshStandardMaterial({ color: new THREE.Color(look.soft).lerp(new THREE.Color(look.dry), 0.4), roughness: 1, side: THREE.DoubleSide }), Math.max(1, tufts.length));
  tufts.forEach(([x, z], i) => { thing.position.set(x, land.height(x, z) - 0.03, z); thing.rotation.set(0, random() * 6.28, 0); thing.scale.setScalar(0.6 + random() * 0.9); thing.updateMatrix(); sward.setMatrixAt(i, thing.matrix); });
  sward.count = tufts.length; sward.receiveShadow = true; group.add(sward);

  const paints = ['#b8322a', '#2a5d9f', '#e8e8e4', '#1d1f22', '#d08a1e', '#2f7d52', '#8d949c'];
  const traffic = network ? trafficFlow(network, { count: cars, seed }) : null;
  const models = traffic ? traffic.cars.map((car, i) => { const model = landscapeCar(THREE, paints[i % paints.length]); model.rotation.order = 'YXZ'; group.add(model); return model; }) : [];
  const move = () => models.forEach((model, i) => { const p = traffic.pose(traffic.cars[i]); model.position.set(p.x, p.y + 0.03, p.z); model.rotation.set(p.pitch, p.yaw, p.roll); });
  move();

  let light = null;
  if (scene) {
    light = outdoorLight(THREE, { renderer, scene, mood: mood || look.mood, density: 0.0011, reach: 90 });
    scene.add(group);
  }
  const ground = (x, z) => network?.height(x, z) ?? land.height(x, z);
  const first = network?.roads.reduce((a, b) => (b.length > a.length ? b : a), network.roads[0]);
  const start = first ? first.points[Math.min(8, first.points.length - 1)] : { x: 0, z: 0, tx: 0, tz: 1 };
  let time = 0;
  return {
    group, land, network, traffic, light, villages: homes.spots, height: ground,
    onRoad: (x, z) => network !== null && network.height(x, z) !== null,
    waterAt: land.waterAt,
    spawn: { x: start.x, y: ground(start.x, start.z), z: start.z, yaw: Math.atan2(start.tx, start.tz) },
    car: (colour) => landscapeCar(THREE, colour),
    update(seconds, focus) {
      time += seconds;
      water.move(time);
      forest?.move(time);
      if (traffic) { traffic.step(seconds, others ? others() : focus ? [{ x: focus.x, z: focus.z, radius: 1.6 }] : []); move(); }
      if (focus && light) light.follow(focus);
    },
    dispose() {
      group.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); for (const m of [].concat(o.material)) { m.map?.dispose(); m.normalMap?.dispose(); m.dispose(); } } });
      light?.dispose(); group.removeFromParent();
    },
  };
}

export { landscapeWorld };
export { LANDSCAPE_LOOKS, landscapeCar };
// For tests only: not part of what an app imports.
