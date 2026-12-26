/**
 * A country road through woods and hills, different for every seed: a closed route with worn asphalt, gravel edges,
 * guardrails, bend signs, grown trees, a dense ground layer, far ridges and one shared evening light.
 */
import { outdoorLight } from './atmosphere.js';
import { besidePath, growWilds } from './wilds.js';
import { growTrees } from './flora.js';
import { makeVehicle } from './cars.js';
import { carSimulation } from './vehicle.js';
import { lens } from './world.js';
import { crashDamage } from './damage.js';
import { wetGround } from './mirror.js';
import { soundscape } from './sonic.js';
import { contactShadow, landShape, shoreScenery } from './terrain.js';
import { keepContext, tyreMarks, warmUp } from './trail.js';
import { realCar } from './real.js';

const roll = (seed) => { let s = (Math.abs(Math.floor(seed)) * 6151 + 29) % 2147483647 || 1; return () => (s = (s * 48271) % 2147483647) / 2147483647; };
const eased = (a, b, t) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };

/* The route: a loop whose bends come from the seed, as points about three metres apart. */
function roadLoop(seed, length = 1800) {
  const random = roll(seed), r = length / (Math.PI * 2);
  const waves = [[2, 0.11], [3, 0.12], [5, 0.055], [8, 0.018]].map(([n, high]) => [n, high * (0.6 + random() * 0.8), random() * Math.PI * 2]);
  const count = Math.round(length / 3);
  return Array.from({ length: count }, (_, i) => {
    const a = (i / count) * Math.PI * 2, far = r * waves.reduce((sum, [n, high, at]) => sum + high * Math.sin(n * a + at), 1);
    return [Math.cos(a) * far, Math.sin(a) * far];
  });
}

/* A flat band following the route between two distances from its middle (left is positive). */
function band(THREE, points, left, right, y, along, lift) {
  const position = [], uv = [], index = [], n = points.length;
  let gone = 0;
  for (let i = 0; i <= n; i += 1) {
    const [x, z] = points[i % n], [bx, bz] = points[(i + n - 1) % n], [fx, fz] = points[(i + 1) % n];
    const dx = fx - bx, dz = fz - bz, m = Math.hypot(dx, dz) || 1, lx = dz / m, lz = -dx / m;
    if (i) gone += Math.hypot(x - points[i - 1][0], z - points[i - 1][1]);
    const up = y + (lift ? lift[i % n] : 0);
    position.push(x + lx * left, up, z + lz * left, x + lx * right, up, z + lz * right);
    uv.push(0, gone / along, 1, gone / along);
    if (i < n) { const a = i * 2; index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals();
  return g;
}

function picture(THREE, w, h, paint, colour = true) {
  const c = Object.assign(globalThis.document.createElement('canvas'), { width: w, height: h });
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/* Twelve metres of road: aggregate, wheel tracks, patches, cracks and broken paint; and where water lies. */
function asphalt(THREE, seed, rain) {
  const speckle = (g, w, h, random, count, shade) => { for (let i = 0; i < count; i += 1) { g.fillStyle = shade(random()); g.fillRect(random() * w, random() * h, 1 + random() * 2, 1 + random() * 2); } };
  const map = picture(THREE, 512, 1024, (g, w, h) => {
    const random = roll(seed + 1);
    g.fillStyle = '#3a3a3c'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, random, 26000, (t) => (t < 0.5 ? `rgba(0,0,0,${t * 0.5})` : `rgba(190,185,175,${(t - 0.5) * 0.34})`));
    for (const at of [0.14, 0.36, 0.64, 0.86]) { const worn = g.createLinearGradient((at - 0.07) * w, 0, (at + 0.07) * w, 0); worn.addColorStop(0, 'rgba(0,0,0,0)'); worn.addColorStop(0.5, 'rgba(8,8,10,.3)'); worn.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = worn; g.fillRect((at - 0.07) * w, 0, 0.14 * w, h); }
    for (let i = 0; i < 4; i += 1) { g.fillStyle = `rgba(14,14,16,${0.2 + random() * 0.25})`; g.fillRect(random() * w * 0.8, random() * h, 30 + random() * 90, 20 + random() * 120); }
    g.strokeStyle = 'rgba(10,10,12,.55)'; g.lineWidth = 1.4;
    for (let i = 0; i < 14; i += 1) { let x = random() * w, y = random() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 12; k += 1) { x += (random() - 0.5) * 16; y += random() * 18; g.lineTo(x, y); } g.stroke(); }
    const line = (x, from, long) => { g.fillStyle = '#c9c4b2'; g.fillRect(x - 5, from, 10, long); for (let i = 0; i < long / 2.4; i += 1) { g.fillStyle = `rgba(56,56,58,${random() * 0.8})`; g.fillRect(x - 5 + random() * 10, from + random() * long, 1 + random() * 3, 1 + random() * 3); } };
    line(w * 0.035, 0, h); line(w * 0.965, 0, h);
    for (let y = 0; y < h; y += h / 2) line(w / 2, y, h / 4);
  });
  const rough = picture(THREE, 256, 512, (g, w, h) => {
    const random = roll(seed + 2), tone = rain ? 70 : 215;
    g.fillStyle = `rgb(${tone},${tone},${tone})`; g.fillRect(0, 0, w, h);
    speckle(g, w, h, random, 6000, (t) => `rgba(255,255,255,${t * (rain ? 0.14 : 0.2)})`);
    for (const at of [0.14, 0.36, 0.64, 0.86]) { g.fillStyle = `rgba(0,0,0,${rain ? 0.35 : 0.1})`; g.fillRect((at - 0.04) * w, 0, 0.08 * w, h); }
    if (rain) for (let i = 0; i < 26; i += 1) { const x = random() * w, y = random() * h, r = 8 + random() * 34; const pool = g.createRadialGradient(x, y, 0, x, y, r); pool.addColorStop(0, 'rgba(6,6,6,.95)'); pool.addColorStop(1, 'rgba(6,6,6,0)'); g.fillStyle = pool; g.fillRect(x - r, y - r, r * 2, r * 2); }
  }, false);
  return { map, rough };
}

function noisy(THREE, seed, base, flecks, size = 256) {
  return picture(THREE, size, size, (g, w, h) => {
    const random = roll(seed);
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4200; i += 1) { g.fillStyle = flecks[Math.floor(random() * flecks.length)]; g.fillRect(random() * w, random() * h, 1 + random() * 3, 1 + random() * 3); }
  });
}

/**
 * const world = roadWorld(THREE, { renderer, scene, camera, seed, mood: 'evening', rain: false, models: GLTFLoader });
 * const car = world.car({ colour }); each frame car.drive(input, dt); world.follow(car, dt); world.move(dt); world.render().
 * points is the route as [x, z] pairs, width the carriageway; on(x, z) says how far from its middle a place is.
 */
function roadWorld(THREE, { renderer, scene, camera, seed = 1, length = 1800, width = 7.6, mood = 'evening', rain = false, physics = true, models, carModels, density = 1, quality = 'auto', sound = true, climb = 0, lake = false, bridge = false, cliffs = false, film = {} } = {}) {
  const random = roll(seed + 5), points = roadLoop(seed, length), n = points.length, owned = new THREE.Group(), things = [], missing = [], credits = [];
  scene.add(owned);
  const light = outdoorLight(THREE, { renderer, scene, mood });
  const keep = (...list) => { things.push(...list); return list[0]; };
  const add = (geometry, material, shadows = false) => { keep(geometry, material); const mesh = new THREE.Mesh(geometry, material); mesh.receiveShadow = true; mesh.castShadow = shadows; owned.add(mesh); return mesh; };

  // The lie of the land: where the road climbs, the hills, the water and what crosses it.
  const lie = landShape(points, { seed, width, climb, lake, bridge, cliffs });
  const nearest = lie.nearest, edge = width / 2, height = lie.ground, lift = lie.lift;

  // Ground and hills.
  const span = Math.max(...points.map(([x, z]) => Math.max(Math.abs(x), Math.abs(z)))) * 2 + 360, steps = Math.min(320, Math.round(span / 4));
  const reach = Math.max(...points.map(([x, z]) => Math.max(Math.abs(x), Math.abs(z))));
  const land = new THREE.PlaneGeometry(span, span, steps, steps).rotateX(-Math.PI / 2), at = land.attributes.position, tints = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i += 1) {
    const x = at.getX(i), z = at.getZ(i);
    at.setY(i, height(x, z) - 0.05);
    const v = 0.75 + Math.sin(x * 0.09) * Math.cos(z * 0.07) * 0.2 + random() * 0.18;
    tints.set([v, v, v * 0.92], i * 3);
  }
  land.setAttribute('color', new THREE.BufferAttribute(tints, 3)); land.computeVertexNormals();
  const earth = keep(noisy(THREE, seed + 7, '#454c2a', ['#333d1c', '#596130', '#6a5a38', '#7c7e3e', '#27301a']));
  earth.repeat.set(span / 7, span / 7);
  add(land, new THREE.MeshStandardMaterial({ map: earth, vertexColors: true, roughness: 1 }));

  const tar = asphalt(THREE, seed, rain); keep(tar.map, tar.rough);
  add(band(THREE, points, edge, -edge, 0.03, 12, lift), new THREE.MeshStandardMaterial({ map: tar.map, roughnessMap: tar.rough, roughness: 1, metalness: rain ? 0.25 : 0 }));
  const grit = keep(noisy(THREE, seed + 8, '#57503f', ['#3a352a', '#7a705a', '#2c2a20', '#958b72']));
  const verge = new THREE.MeshStandardMaterial({ map: grit, roughness: rain ? 0.55 : 1 });
  add(band(THREE, points, edge + 1.3, edge - 0.05, 0.015, 3, lift), verge); add(band(THREE, points, -edge + 0.05, -edge - 1.3, 0.015, 3, lift), verge);

  /* Where each point of the route faces, and which way is left of it. */
  const frames = points.map(([x, z], i) => { const [bx, bz] = points[(i + n - 1) % n], [fx, fz] = points[(i + 1) % n], m = Math.hypot(fx - bx, fz - bz) || 1, tx = (fx - bx) / m, tz = (fz - bz) / m; return { x, z, tx, tz, lx: tz, lz: -tx, turn: Math.atan2(tx, tz) }; });
  const many = (geometry, material, list, shadows = false) => {
    keep(geometry, material);
    const mesh = new THREE.InstancedMesh(geometry, material, list.length), dummy = new THREE.Object3D();
    list.forEach(([x, y, z, turn], i) => { dummy.position.set(x, y, z); dummy.rotation.set(0, turn, 0); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); });
    mesh.castShadow = shadows; mesh.receiveShadow = true; mesh.computeBoundingSphere?.(); owned.add(mesh);
  };

  // Guardrails: a corrugated beam on posts along both sides, with reflectors.
  const railAt = edge + 1.35, steel = new THREE.MeshStandardMaterial({ color: '#8b9096', roughness: 0.42, metalness: 0.85, side: THREE.DoubleSide });
  const profile = [[0, 0.46], [0.06, 0.52], [0, 0.58], [0.06, 0.66], [0, 0.72]];
  for (const hand of [1, -1]) {
    const position = [], index = [];
    for (let i = 0; i <= n; i += 1) { const f = frames[i % n]; for (const [out, y] of profile) position.push(f.x + f.lx * hand * (railAt - out), y + lift[i % n], f.z + f.lz * hand * (railAt - out)); }
    for (let i = 0; i < n; i += 1) for (let k = 0; k < profile.length - 1; k += 1) { const a = i * profile.length + k, b = a + profile.length; index.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setIndex(index); g.computeVertexNormals();
    add(g, steel, true);
  }
  const posts = [], studs = [];
  frames.forEach((f, i) => { for (const hand of [1, -1]) { posts.push([f.x + f.lx * hand * (railAt + 0.08), 0.36 + lift[i], f.z + f.lz * hand * (railAt + 0.08), f.turn]); if (i % 6 === 0) studs.push([f.x + f.lx * hand * (railAt - 0.09), 0.62 + lift[i], f.z + f.lz * hand * (railAt - 0.09), f.turn]); } });
  many(new THREE.BoxGeometry(0.09, 0.74, 0.13), steel, posts, true);
  many(new THREE.BoxGeometry(0.02, 0.07, 0.09), new THREE.MeshStandardMaterial({ color: '#5a0d08', emissive: '#ff3a1e', emissiveIntensity: 1.1 }), studs);

  // Bend signs on the outside of the sharper corners.
  const arrow = keep(picture(THREE, 128, 128, (g) => { g.fillStyle = '#15161a'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#f2b51d'; g.beginPath(); for (const [x, y] of [[88, 14], [40, 64], [88, 114], [66, 114], [18, 64], [66, 14]]) g.lineTo(x, y); g.fill(); }));
  const signs = [[], []];
  let last = -10;
  for (let i = 0; i < n; i += 1) {
    const a = frames[i], b = frames[(i + 8) % n], bend = Math.atan2(Math.sin(b.turn - a.turn), Math.cos(b.turn - a.turn));
    if (Math.abs(bend) < 0.34 || i - last < 4) continue;
    last = i;
    const f = frames[(i + 4) % n], hand = bend > 0 ? -1 : 1;
    signs[hand > 0 ? 0 : 1].push([f.x + f.lx * hand * (railAt + 0.6), 1.35 + lift[(i + 4) % n], f.z + f.lz * hand * (railAt + 0.6), f.turn + Math.PI]);
  }
  signs.forEach((list, k) => { if (list.length) { const face = new THREE.PlaneGeometry(0.85, 0.85); if (k === 0) face.rotateY(Math.PI).scale(-1, 1, 1).rotateY(Math.PI); many(face, new THREE.MeshStandardMaterial({ map: arrow, emissiveMap: arrow, emissive: '#ffffff', emissiveIntensity: 0.35, side: THREE.DoubleSide }), list); } });

  // Trees: pale birches close in, a mixed wood behind, and the ground layer under and between them.
  const clear = (list, keepOff) => list.filter(([x, z, y]) => nearest(x, z).distance > keepOff && (lie.water === null || y > lie.water + 0.5));
  const birches = growTrees(THREE, clear(besidePath(points, { from: railAt + 1.2, to: railAt + 7, count: Math.round(length * 0.16 * density), seed: seed + 11, height }), railAt + 0.9), { kinds: ['birch'], seed: seed + 12, size: [0.85, 1.2], shadow: true, patch: 45 });
  const woods = growTrees(THREE, clear(besidePath(points, { from: railAt + 3.5, to: 46, count: Math.round(length * 1.05 * density), seed: seed + 13, height }), railAt + 3), { kinds: ['oak', 'pine', 'pine', 'maple', 'plane'], seed: seed + 14, size: [0.85, 1.45], shadow: true, patch: 45 });
  // Thick at the road's edge, where it is seen close, and looser behind.
  const under = [...besidePath(points, { from: edge + 1.15, to: railAt + 4, count: Math.round(length * 9 * density), seed: seed + 15, height }), ...besidePath(points, { from: railAt + 2, to: 30, count: Math.round(length * 7 * density), seed: seed + 19, height })];
  const wilds = growWilds(THREE, clear(under, edge + 1.1), { seed: seed + 16, mix: { grass: 0.6, fern: 0.22, bush: 0.14, rock: 0.04 }, size: [0.8, 1.6], reach: 65 });
  const boulders = growWilds(THREE, clear(besidePath(points, { from: railAt + 2, to: 16, count: Math.round(length * 0.12), seed: seed + 17, height }), railAt + 1.5), { seed: seed + 18, mix: { rock: 1 }, size: [1.2, 3.6], patch: 60, reach: 120 });
  for (const grown of [birches, woods, wilds, boulders]) owned.add(grown.group);
  const shore = shoreScenery(THREE, points, lie, { seed, span });
  owned.add(shore.group);

  // Two lines of ridges far off, paler the farther they are.
  const haze = new THREE.Color(light.mood.haze);
  for (const [far, high, mixed] of [[0.56, 55, 0.78], [0.66, 105, 0.9]]) {
    const ridge = new THREE.CylinderGeometry(span * far, span * far, high, 180, 1, true), p = ridge.attributes.position, lift = roll(seed + Math.round(far * 100));
    for (let i = 0; i < p.count; i += 1) if (p.getY(i) > 0) { const a = Math.atan2(p.getZ(i), p.getX(i)); p.setY(i, high * (0.1 + 0.4 * Math.abs(Math.sin(a * 5 + seed) + Math.sin(a * 13) * 0.4) + lift() * 0.05)); } else p.setY(i, -10);
    add(ridge, new THREE.MeshBasicMaterial({ color: new THREE.Color('#1d2b26').lerp(haze, mixed), side: THREE.BackSide, fog: false }));
  }

  const view = lens(THREE, renderer, { glow: 0.3, over: 1.05, exposure: 1.05, colour: 0.95, contrast: 1.1, warm: 0.035, edge: 0.34, grain: 0.015, ...film });
  const walls = [];
  if (physics) for (let i = 0; i < n; i += 1) for (const hand of [1, -1]) {
    // Short boxes just outside the rail: together they keep a car on the road.
    const f = frames[i], x = f.x + f.lx * hand * (railAt + 0.55), z = f.z + f.lz * hand * (railAt + 0.55), wx = Math.abs(f.tx) * 1.6 + Math.abs(f.lx) * 0.3, wz = Math.abs(f.tz) * 1.6 + Math.abs(f.lz) * 0.3;
    walls.push({ x0: x - wx, x1: x + wx, z0: z - wz, z1: z + wz, high: 1.2, y: lift[i] });
  }
  let garage = null, gone = false, seconds = 0, rush = 0;
  // In rain the road mirrors the trees, the sky and the tail lights where water stands.
  // A flat mirror only suits a flat road.
  const mirror = rain && lie.flat ? wetGround(THREE, { renderer, scene, camera, geometry: band(THREE, points, edge, -edge, 0.042, 12), height: 0.035, hide: [wilds.group, boulders.group], share: 3, far: 220, seed }) : null;
  if (mirror) owned.add(mirror.mesh);
  const sonic = sound && typeof window !== 'undefined' ? soundscape({ engine: typeof sound === 'string' ? sound : 'car' }) : null;
  /* 0 everything; 1 shadows every third picture and no smoothing; 2 a smaller picture; 3 less far away; 4 smaller still. */
  const ratio = renderer.getPixelRatio();
  let level = 0, near = 1, spent = 0, drawn = 0, from = 0, stamp = performance.now();
  const lower = (to) => {
    level = Math.max(0, Math.min(4, to));
    renderer.shadowMap.autoUpdate = level < 1; renderer.shadowMap.needsUpdate = true;
    view.set({ samples: level < 1 ? 4 : 0 });
    renderer.setPixelRatio(ratio * (level >= 4 ? 0.6 : level >= 2 ? 0.75 : 1));
    near = level >= 3 ? 0.65 : 1;
    mirror?.off(level >= 3);
  };
  const pace = () => {
    const now = performance.now(), took = now - stamp; stamp = now;
    if (level >= 1 && drawn % 3 === 0) renderer.shadowMap.needsUpdate = true;
    drawn += 1;
    // Judged over two seconds or so of ordinary pictures; a pause or a hidden tab is not the machine being slow.
    if (quality !== 'auto' || level >= 4 || took > 400) { spent = 0; from = drawn; return; }
    spent += took;
    if (spent > 2500) { if (spent / (drawn - from) > 36) lower(level + 1); spent = 0; from = drawn; }
  };
  if (quality !== 'auto') lower(Number(quality) || 0);
  const driven = [], wrecks = [], simulations = [], joining = [];
  const dress = (object) => {
    const real = garage.make(object.userData.colour);
    for (const child of object.children) if (!child.userData.keep) child.visible = false;
    object.add(real); object.userData.real = real;
  };
  if (models) joining.push(realCar(THREE, models, { cars: carModels }).then((found) => { if (gone) return; garage = found; credits.push(found.credit); driven.forEach(dress); }, (error) => { missing.push(String(error?.message || error)); }));

  /** The player's car, at the start of the route. drive({ throttle, steer, brake, handbrake }, dt). */
  const car = (options = {}) => {
    const object = makeVehicle(THREE, options), start = frames[0], lane = width / 4;
    object.userData.colour = options.colour || '#7d8b86';
    object.position.set(start.x - start.lx * lane, lift[0] + 0.05, start.z - start.lz * lane); object.rotation.order = 'YXZ'; object.rotation.y = start.turn;
    object.add(contactShadow(THREE)); owned.add(object); driven.push(object);
    if (garage) dress(object);
    const damage = options.damage === false ? null : crashDamage(THREE, { scene, object, ground: lie.deck, seed: seed + driven.length });
    if (damage) wrecks.push(damage);
    const state = { object, speed: 0, heading: start.turn, drift: 0, rpm: 0, gear: 0, hit: 0, steer: 0, real: null, damage,
      repair() { damage?.repair(); },
      drive(wanted = {}, dt = 0.016) {
        dt = Math.max(0, Math.min(0.05, dt));
        const input = damage ? damage.drive(wanted, state.speed) : wanted;
        let blow = null;
        const { throttle = 0, steer = 0, brake = false, handbrake = false } = input;
        if (state.real) {
          state.real.drive({ throttle, steer, brake, handbrake }, dt);
          object.position.set(...state.real.position); object.quaternion.set(...state.real.rotation);
          Object.assign(state, { speed: state.real.speed, heading: state.real.heading, drift: state.real.drift, rpm: state.real.rpm, gear: state.real.gear, hit: state.real.hit, steer: state.real.steer });
        } else {
          state.speed += (throttle > 0 ? throttle * 16 * (1 - Math.abs(state.speed) / 55) : throttle * (state.speed > 0 ? 26 : 9)) * dt;
          state.speed -= state.speed * (brake || handbrake ? 2.6 : throttle ? 0.08 : 0.55) * dt;
          state.steer += (-steer * 0.5 - state.steer) * Math.min(1, dt * 6);
          state.heading += state.steer * Math.min(1, Math.abs(state.speed) / 9) * Math.sign(state.speed) * dt * 1.7;
          let x = object.position.x + Math.sin(state.heading) * state.speed * dt, z = object.position.z + Math.cos(state.heading) * state.speed * dt;
          const close = nearest(x, z);
          if (close.distance > railAt - 1) { const [px, pz] = points[close.index], k = (railAt - 1) / close.distance, into = Math.abs(state.speed) * 0.35; blow = [((px - x) / close.distance) * into, ((pz - z) / close.distance) * into]; x = px + (x - px) * k; z = pz + (z - pz) * k; state.speed *= 0.96; state.hit = into * 3; } else state.hit = 0;
          const y = lie.deck(x, z);
          object.position.set(x, y + 0.03, z); object.rotation.set(Math.atan2(y - lie.deck(x + Math.sin(state.heading) * 2, z + Math.cos(state.heading) * 2), 2), state.heading, 0);
        }
        if (state.hit) { if (damage ? damage.hit(state.hit / 3, blow || state.real?.blow) : state.hit > 9) sonic?.impact(state.hit / 3); }
        sonic?.update({ rpm: state.rpm || 900 + Math.abs(state.speed) * 190, throttle: input.throttle || 0, speed: state.speed, slide: state.drift, rain: rain ? 1 : 0, fire: !!damage?.state.burning });
        marks.follow(object, { slide: state.drift, braking: brake || handbrake, speed: state.speed, wet: !!rain, ground: lie.flat ? undefined : lie.deck });
        const turned = state.speed * dt;
        object.userData.roll(turned, state.steer, 0); object.userData.real?.userData.roll(turned, state.steer);
        object.userData.tail.emissiveIntensity = brake || throttle < 0 ? 4 : 1.6;
        return state;
      },
    };
    if (physics) joining.push(carSimulation({ x: object.position.x, z: object.position.z, heading: start.turn, walls, ...(lie.flat ? {} : { ground: lie.deck, centre: [0, 0], size: reach * 2 + 60 }), grip: rain ? 0.72 : 1, drive: options.drive || 'rear', torque: options.torque })
      .then((real) => { if (gone) real.dispose(); else { state.real = real; simulations.push(real); } }, (error) => { missing.push(String(error?.message || error)); }));
    return state;
  };

  const marks = tyreMarks(THREE, { scene: owned }), release = keepContext(renderer, { restored: () => mirror?.off(level >= 3) });
  const goal = new THREE.Vector3(), eye = new THREE.Vector3();
  let placed = false;
  /** A chase camera behind the car, pulling back and blurring the edges with speed. */
  const follow = (state, dt = 0.016, { back = 6.2, up = 2.1, look = 7 } = {}) => {
    if (state.damage?.watch(camera, dt)) { rush = 0; return; }
    const p = state.object.position, fast = Math.min(1, Math.abs(state.speed) / 45), hx = Math.sin(state.heading), hz = Math.cos(state.heading);
    goal.set(p.x - hx * (back + fast * 1.2), p.y + up, p.z - hz * (back + fast * 1.2));
    if (!placed) { camera.position.copy(goal); placed = true; } else camera.position.lerp(goal, 1 - Math.exp(-dt * 9));
    if (!lie.flat) camera.position.y = Math.max(camera.position.y, lie.deck(camera.position.x, camera.position.z) + 0.8);
    camera.lookAt(eye.set(p.x + hx * look, p.y + 0.9, p.z + hz * look));
    rush = fast;
  };

  return {
    group: owned, points, width, start: { x: points[0][0], z: points[0][1], heading: frames[0].turn }, light, missing,
    on: nearest, height, car, follow, land: lie,
    sound: sonic,
    get quality() { return level; }, set quality(to) { lower(to); },
    get credits() { return credits.join(' · '); },
    get ready() { return Promise.all(joining).then(() => warmUp(renderer, scene, camera)).then(() => missing); },
    marks,
    move(dt = 0.016) {
      seconds += dt;
      for (const one of wrecks) one.update(dt);
      light.follow(camera.position);
      shore.move(seconds); marks.update(dt);
      birches.move(seconds); woods.move(seconds); // A nearer eye to the ground layer hides more of it when the machine is slow.
      eye.copy(camera.position);
      wilds.move(seconds, { position: eye }); boulders.move(seconds, { position: eye });
      if (near < 1) for (const mesh of wilds.group.children) mesh.visible = mesh.visible && (mesh.userData.x - eye.x) ** 2 + (mesh.userData.z - eye.z) ** 2 < (mesh.userData.far * near + 20) ** 2;
      // Trees in squares far behind the haze are not drawn.
      for (const [grown, reach] of [[birches, 150], [woods, 190]]) for (const mesh of grown.group.children) if (mesh.boundingSphere) mesh.visible = mesh.boundingSphere.center.distanceTo(camera.position) < reach * near + mesh.boundingSphere.radius;
    },
    render() { pace(); if (level < 3) mirror?.render(); view.set({ rush: rush * 0.9 }); view.render(scene, camera, seconds); },
    dispose() {
      gone = true; renderer.shadowMap.autoUpdate = true; renderer.setPixelRatio(ratio);
      mirror?.dispose(); sonic?.dispose(); marks.dispose(); release(); simulations.forEach((one) => one.dispose()); wrecks.forEach((one) => one.dispose());
      for (const grown of [birches, woods, wilds, boulders]) grown.dispose();
      shore.dispose(); for (const thing of things) thing.dispose();
      view.dispose(); light.dispose(); scene.remove(owned);
    },
  };
}

export { roadLoop, roadWorld };
