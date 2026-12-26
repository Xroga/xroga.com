/**
 * A hover-ship race through a winding desert canyon: layered rock walls with ledges and overhangs, natural arches,
 * boulders, cactus and scrub, boost gates, rival ships, dust and engine glow, motion blur at speed and a race HUD.
 *
 * const race = canyonRace(THREE, { renderer, scene, camera, seed: 4, mood: 'evening', laps: 1, rivals: 3 });
 * each frame: race.update({ steer, lift, throttle, brake, boost }, dt); race.render();  race.restart();
 */
import { craft } from './craft.js';
import { lens, matter } from './world.js';
import { outdoorLight } from './atmosphere.js';

function canyonNoise(x, y, seed = 1) {
  const hash = (i, j) => { let h = (i * 374761393 + j * 668265263 + seed * 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v);
  return (hash(i, j) * (1 - su) + hash(i + 1, j) * su) * (1 - sv) + (hash(i, j + 1) * (1 - su) + hash(i + 1, j + 1) * su) * sv;
}

/** The middle of the canyon floor `d` metres from the start, and half its width there. */
function canyonPath(d, seed = 1) {
  const s = seed * 1.7;
  const x = Math.sin(d / 190 + s) * 62 + Math.sin(d / 71 + s * 2.3) * 22 * Math.min(1, d / 160) - Math.sin(s) * 62 - Math.sin(s * 2.3) * 0;
  return { x, half: 17 + canyonNoise(d / 90, 3.1, seed) * 13 };
}

/* How far the wall stands back at a height up it: ledges, undercut shelves and a ragged skyline. */
function canyonWall(d, up, side, seed, height = 58) {
  const band = up * 9, ledge = (Math.floor(band) + Math.min(1, (band % 1) * 5)) / 9;
  const rough = canyonNoise(d / 23 + side * 40, up * 5, seed) * 9 + canyonNoise(d / 6.5, up * 17 + side * 9, seed + 1) * 3 + canyonNoise(d / 2.1, up * 40, seed + 2) * 0.9;
  return { out: ledge * 22 + rough - 5 + (canyonNoise(d / 55, side * 7, seed + 3) - 0.5) * 16, y: up * height * (0.65 + canyonNoise(d / 120, side * 3 + 11, seed + 4) * 0.7) };
}

function canyonLand(THREE, { seed, length }) {
  const step = 2.4, along = Math.ceil((length + 320) / step) + 1, levels = 58;
  // Grain, cracks and pitting come from a repeating surface laid along the wall.
  const grain = matter(THREE, 'concrete', { repeat: 1, seed, size: 512 });
  const rock = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.93, metalness: 0, normalMap: grain.normalMap, normalScale: new THREE.Vector2(1.7, 1.7), roughnessMap: grain.roughnessMap });
  const bands = ['#7a3420', '#a44c2a', '#c26a3a', '#8c3d27', '#d2935a', '#9d4a2d', '#b8653c', '#e0b07a'].map((c) => new THREE.Color(c));
  const tint = new THREE.Color(), group = new THREE.Group(), made = [];
  const add = (positions, colours, index, material, shadows) => {
    const g = new THREE.BufferGeometry(), uv = [];
    for (let i = 0; i < positions.length; i += 3) uv.push(positions[i + 2] / 7, (positions[i + 1] + positions[i] * 0.3) / 7);
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
    g.setIndex(index); g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, material); mesh.receiveShadow = true; mesh.castShadow = shadows; group.add(mesh); made.push(g);
    return mesh;
  };
  const CHUNK = 40;
  const grid = (rows, columns, at, material, shadows, flip) => {
    for (let from = 0; from < rows - 1; from += CHUNK) {
      const positions = [], colours = [], index = [], count = Math.min(CHUNK + 1, rows - from);
      for (let r = 0; r < count; r += 1) for (let c = 0; c < columns; c += 1) {
        const v = at(from + r, c);
        positions.push(v[0], v[1], v[2]); colours.push(tint.r, tint.g, tint.b);
      }
      for (let r = 0; r < count - 1; r += 1) for (let c = 0; c < columns - 1; c += 1) {
        const a = r * columns + c, b = a + 1, d = a + columns, e = d + 1;
        if (flip) index.push(a, b, d, b, e, d); else index.push(a, d, b, b, d, e);
      }
      add(positions, colours, index, material, shadows);
    }
  };
  for (const side of [-1, 1]) {
    grid(along, levels, (r, c) => {
      const d = r * step - 160, up = c / (levels - 1), mid = canyonPath(d, seed), wall = canyonWall(d, up, side, seed);
      const layer = wall.y * 0.21 + canyonNoise(d / 40, wall.y * 0.08, seed + 5) * 2.2;
      tint.copy(bands[Math.floor(layer) % bands.length]).lerp(bands[(Math.floor(layer) + 1) % bands.length], Math.max(0, (layer % 1) - 0.8) * 5).multiplyScalar(0.82 + canyonNoise(d / 3, wall.y / 2, seed + 6) * 0.36);
      return [mid.x + side * (mid.half + wall.out), wall.y - 1, -d];
    }, rock, true, side > 0);
    // The table land behind each rim.
    grid(along, 3, (r, c) => {
      const d = r * step - 160, mid = canyonPath(d, seed), wall = canyonWall(d, 1, side, seed);
      tint.copy(bands[4]).multiplyScalar(0.7 + canyonNoise(d / 9, c * 3, seed) * 0.3);
      return [mid.x + side * (mid.half + wall.out + c * 45), wall.y - 1 - c * 3, -d];
    }, rock, false, side > 0);
  }
  const sand = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, normalMap: grain.normalMap, normalScale: new THREE.Vector2(0.55, 0.55) });
  const dune = new THREE.Color('#c88a52'), dry = new THREE.Color('#9c6238');
  grid(along, 15, (r, c) => {
    const d = r * step - 160, mid = canyonPath(d, seed), across = (c / 14) * 2 - 1, x = mid.x + across * (mid.half + 6);
    tint.copy(dune).lerp(dry, canyonNoise(x / 6, d / 14, seed + 8)).multiplyScalar(0.88 + canyonNoise(x, d / 2.5, seed + 9) * 0.22);
    return [x, canyonNoise(x / 11, d / 17, seed + 10) * 1.5 + canyonNoise(x / 3, d / 3, seed) * 0.25 - 0.9 + Math.abs(across) ** 4 * 2.2, -d];
  }, sand, false, true);
  return { group, dispose() { for (const g of made) g.dispose(); grain.normalMap?.dispose(); grain.roughnessMap?.dispose(); grain.map?.dispose(); rock.dispose(); sand.dispose(); } };
}

/* Fallen boulders, columns of rock, cactus and dry scrub, and arches that cross the gorge. */
function canyonDressing(THREE, { seed, length }) {
  const group = new THREE.Group(), geometries = [], materials = [], dummy = new THREE.Object3D();
  let turn = seed * 977 + 13;
  const random = () => { turn = (turn * 48271) % 2147483647; return turn / 2147483647; };
  const lumpy = (geometry, amount, offset) => {
    const p = geometry.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i += 1) { v.fromBufferAttribute(p, i); v.multiplyScalar(1 + (canyonNoise(v.x * 2.3 + offset, v.y * 2.3 + v.z * 1.7, seed) - 0.5) * amount); p.setXYZ(i, v.x, v.y, v.z); }
    geometry.computeVertexNormals(); geometries.push(geometry); return geometry;
  };
  const scatter = (geometry, colour, count, place, shadows = true) => {
    const material = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.95, flatShading: true }); materials.push(material);
    const mesh = new THREE.InstancedMesh(geometry, material, count);
    for (let i = 0; i < count; i += 1) { place(dummy, i); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); }
    mesh.castShadow = shadows; mesh.receiveShadow = true; mesh.computeBoundingSphere(); group.add(mesh); return mesh;
  };
  const beside = (o, inset, high) => {
    const d = random() * length, mid = canyonPath(d, seed), side = random() < 0.5 ? -1 : 1;
    o.position.set(mid.x + side * (mid.half - inset() ), high, -d); o.rotation.set(random() * 0.4, random() * 6.3, random() * 0.4);
  };
  scatter(lumpy(new THREE.IcosahedronGeometry(1, 2), 0.55, 1), '#8f4a2c', 420, (o) => { beside(o, () => random() * 4 - 1.5, 0); const s = 0.4 + random() ** 3 * 4; o.scale.set(s * 1.3, s * 0.8, s); });
  scatter(lumpy(new THREE.CylinderGeometry(0.55, 1, 6, 9, 6), 0.45, 4), '#a3512f', 90, (o) => { beside(o, () => random() * 2 - 3, 3); o.rotation.x *= 0.2; o.rotation.z *= 0.2; const s = 0.8 + random() * 2.2; o.scale.set(s, s * (0.8 + random()), s); });
  const arm = new THREE.CapsuleGeometry(0.22, 2.4, 4, 8); geometries.push(arm);
  const stems = [];
  for (let i = 0; i < 90; i += 1) { const d = random() * length, mid = canyonPath(d, seed), side = random() < 0.5 ? -1 : 1; stems.push([mid.x + side * (mid.half - 2 - random() * 4), d, 0.6 + random() * 0.9]); }
  scatter(arm, '#4f6b36', 270, (o, i) => {
    const [x, d, s] = stems[Math.floor(i / 3)], part = i % 3, out = part === 0 ? 0 : part === 1 ? 0.55 : -0.55;
    o.position.set(x + out * s, (part === 0 ? 1.5 : part === 1 ? 2.0 : 1.6) * s, -d); o.rotation.set(0, 0, 0); o.scale.set(part ? s * 0.7 : s, part ? s * 0.45 : s, part ? s * 0.7 : s);
  });
  scatter(lumpy(new THREE.IcosahedronGeometry(1, 1), 1.1, 9), '#7d6b3a', 700, (o) => { beside(o, () => random() * 7, 0.1); const s = 0.25 + random() * 0.55; o.scale.set(s, s * 0.7, s); }, false);
  for (let d = 260; d < length - 120; d += 330 + random() * 140) {
    const mid = canyonPath(d, seed), span = mid.half + 12;
    const curve = new THREE.CatmullRomCurve3([[-span, -2, 0], [-span * 0.8, 17, 1], [-span * 0.25, 25, -1], [span * 0.35, 24, 1], [span * 0.82, 16, 0], [span, -2, 0]].map((p) => new THREE.Vector3(...p)));
    const tube = new THREE.TubeGeometry(curve, 110, 4.2, 26);
    const p = tube.attributes.position;
    for (let i = 0; i < p.count; i += 1) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = (canyonNoise(x / 4, y / 1.6 + z / 3, seed) - 0.5) * 3.4 + (canyonNoise(x / 1.3, y / 1.3 + z, seed + 2) - 0.5) * 0.9; p.setXYZ(i, x + n * 0.5, y + n, z + n * 0.6); }
    tube.computeVertexNormals(); geometries.push(tube);
    const material = new THREE.MeshStandardMaterial({ color: '#a9522f', roughness: 0.95 }); materials.push(material);
    const arch = new THREE.Mesh(tube, material); arch.position.set(mid.x, 0, -d); arch.castShadow = arch.receiveShadow = true; group.add(arch);
  }
  return { group, dispose() { for (const g of geometries) g.dispose(); for (const m of materials) m.dispose(); } };
}

function canyonShip(THREE, colour, seed) {
  const ship = craft(THREE, { parts: [
    { shape: 'loft', finish: 'paint', colour, square: 0.45, sections: [{ z: -2.3, w: 0.16, h: 0.09 }, { z: -1.2, w: 0.66, h: 0.34 }, { z: 0.1, w: 1.05, h: 0.52 }, { z: 1.2, w: 0.92, h: 0.46 }, { z: 1.55, w: 0.7, h: 0.36 }] },
    { shape: 'loft', finish: 'glass', square: 0.2, at: [0, 0.25, -0.35], sections: [{ z: -0.7, w: 0.08, h: 0.04 }, { z: -0.1, w: 0.46, h: 0.34 }, { z: 0.55, w: 0.3, h: 0.2 }] },
    { shape: 'loft', finish: 'paint', colour, square: 0.55, mirror: 'x', at: [0.98, -0.05, 0.5], sections: [{ z: -1.25, w: 0.1, h: 0.1 }, { z: -0.5, w: 0.44, h: 0.42 }, { z: 0.85, w: 0.5, h: 0.48 }, { z: 1.1, w: 0.36, h: 0.36 }] },
    { shape: 'box', finish: 'metal', colour: '#39404a', size: [0.6, 0.09, 0.62], bevel: 0.03, mirror: 'x', at: [0.63, -0.06, 0.45] },
    { shape: 'turn', finish: 'metal', colour: '#20242b', mirror: 'x', at: [0.98, -0.05, 1.62], turn: [1.5708, 0, 0], profile: [[0.13, -0.05], [0.26, -0.04], [0.21, 0.14], [0.15, 0.12]] },
    { shape: 'turn', finish: 'glow', colour: '#63d8ff', mirror: 'x', at: [0.98, -0.05, 1.6], turn: [1.5708, 0, 0], profile: [[0, 0], [0.16, 0]] },
    { shape: 'loft', finish: 'metal', colour: '#d9dde2', mirror: 'x', at: [0.42, 0.36, 1.05], turn: [0, 0, -0.42], sections: [{ z: -0.4, w: 0.05, h: 0.08 }, { z: 0.35, w: 0.06, h: 0.62, y: 0.22 }, { z: 0.55, w: 0.04, h: 0.3, y: 0.42 }] },
    { shape: 'sweep', finish: 'chrome', radius: 0.024, mirror: 'x', path: [[0.14, 0.02, -2.0], [0.42, 0.17, -0.9], [0.52, 0.24, 0.3], [0.38, 0.26, 1.35]] },
    { shape: 'box', finish: 'glow', colour: '#ffb03a', size: [0.04, 0.03, 0.9], mirror: 'x', at: [1.24, -0.03, 0.25] },
  ] }, { seed, shade: 0.45 });
  const flame = new THREE.MeshBasicMaterial({ color: '#7fdcff', transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false });
  const cone = new THREE.ConeGeometry(0.19, 1.6, 12, 1, true); cone.rotateX(Math.PI / 2); cone.translate(0, 0, 0.8);
  const flames = [-1, 1].map((side) => { const f = new THREE.Mesh(cone, flame); f.position.set(side * 0.98, -0.05, 1.68); ship.add(f); return f; });
  ship.userData.flames = flames;
  ship.userData.free = () => { cone.dispose(); flame.dispose(); ship.traverse((o) => { if (o.isMesh && o.material !== flame) { o.geometry.dispose(); o.material.dispose(); } }); };
  return ship;
}

function canyonHud(parent) {
  if (typeof document === 'undefined') return null;
  const root = document.createElement('div');
  root.style.cssText = 'position:fixed;inset:0;pointer-events:none;font-family:system-ui,sans-serif;color:#fff;text-shadow:0 2px 8px rgba(0,0,0,.65);z-index:5;font-style:italic';
  const piece = (css) => { const el = document.createElement('div'); el.style.cssText = `position:absolute;${css}`; root.appendChild(el); return el; };
  const place = piece('left:24px;top:16px;font-size:44px;font-weight:900'), clock = piece('left:26px;top:68px;font-size:17px;font-weight:700;font-variant-numeric:tabular-nums');
  const speed = piece('right:28px;bottom:22px;font-size:58px;font-weight:900;font-variant-numeric:tabular-nums'), bar = piece('right:30px;bottom:14px;width:220px;height:8px;background:rgba(0,0,0,.45);border-radius:4px;overflow:hidden');
  const fill = document.createElement('div'); fill.style.cssText = 'height:100%;width:100%;background:linear-gradient(90deg,#39c6ff,#d8f6ff)'; bar.appendChild(fill);
  const track = piece('left:28%;right:28%;top:22px;height:4px;background:rgba(255,255,255,.3)');
  const dot = (colour, size) => { const el = document.createElement('div'); el.style.cssText = `position:absolute;top:${2 - size / 2}px;width:${size}px;height:${size}px;border-radius:50%;background:${colour};transform:translateX(-50%)`; track.appendChild(el); return el; };
  const note = piece('left:0;right:0;top:36%;text-align:center;font-size:46px;font-weight:900;white-space:pre-line');
  (parent || document.body).appendChild(root);
  return { root, place, clock, speed, fill, dot, note };
}

// A low sun over the rim: warm rock against a deep blue sky and cool shade.
const CANYON_SKY = { sun: [0.55, 0.52, -0.45], light: '#ffe2b8', power: 3.3, top: '#2a62b8', horizon: '#b9d2ee', ground: '#5a3c2a', fill: ['#8fb4ee', '#7a4a32', 0.95], haze: '#b7b4bd', glow: '#ffe3b0' };

function canyonRace(THREE, { renderer, scene, camera, seed = 4, mood = CANYON_SKY, length = 2600, rivals = 3, colour = '#e8462f', hud = true, parent } = {}) {
  const light = outdoorLight(THREE, { renderer, scene, mood, density: 0.0032, reach: 70 });
  const land = canyonLand(THREE, { seed, length }), dressing = canyonDressing(THREE, { seed, length });
  scene.add(land.group, dressing.group);
  const view = lens(THREE, renderer, { glow: 0.6, over: 0.95, exposure: 0.98, colour: 1.1, contrast: 1.12, warm: 0.02 });
  const owned = new THREE.Group(); scene.add(owned);
  const player = canyonShip(THREE, colour, seed); owned.add(player);
  const paints = ['#2f6fe0', '#f0b622', '#2ba36a', '#8a4fd6', '#e4e7ea'];
  const others = Array.from({ length: Math.max(0, Math.min(5, rivals)) }, (_, i) => ({ object: canyonShip(THREE, paints[i % paints.length], seed + i + 1), d: 14 + i * 9, v: 0, lane: (i % 2 ? 1 : -1) * (0.25 + 0.12 * i), pace: 66 + i * 3.5 }));
  others.forEach((o) => owned.add(o.object));
  const ringGeometry = new THREE.TorusGeometry(5.2, 0.28, 10, 48), ringMaterial = new THREE.MeshStandardMaterial({ color: '#0d2c3a', emissive: '#35d0ff', emissiveIntensity: 2.6 });
  const gates = [];
  for (let d = 180; d < length - 60; d += 190) {
    const mid = canyonPath(d, seed), ring = new THREE.Mesh(ringGeometry, ringMaterial);
    const x = mid.x + (canyonNoise(d / 7, 2, seed) - 0.5) * mid.half; ring.position.set(x, 5 + canyonNoise(d / 11, 8, seed) * 5, -d); owned.add(ring);
    gates.push({ d, x, y: ring.position.y, ring, taken: false });
  }
  const banner = new THREE.Mesh(new THREE.TorusGeometry(11, 0.7, 8, 40, Math.PI), new THREE.MeshStandardMaterial({ color: '#222', emissive: '#ffcf3a', emissiveIntensity: 1.8 }));
  banner.position.set(canyonPath(length, seed).x, 0, -length); owned.add(banner);
  // Sand thrown up behind the ship.
  const DUST = 240, dustGeometry = new THREE.BufferGeometry(), dustAt = new Float32Array(DUST * 3), dustLife = new Float32Array(DUST);
  dustGeometry.setAttribute('position', new THREE.BufferAttribute(dustAt, 3));
  const puff = document.createElement('canvas'); puff.width = puff.height = 64;
  const ink = puff.getContext('2d'), fade = ink.createRadialGradient(32, 32, 2, 32, 32, 32);
  fade.addColorStop(0, 'rgba(255,255,255,0.75)'); fade.addColorStop(1, 'rgba(255,255,255,0)'); ink.fillStyle = fade; ink.fillRect(0, 0, 64, 64);
  const puffTexture = new THREE.CanvasTexture(puff);
  const dustMaterial = new THREE.PointsMaterial({ map: puffTexture, color: '#e3b07c', size: 2.2, transparent: true, opacity: 0.45, depthWrite: false });
  const dust = new THREE.Points(dustGeometry, dustMaterial); dust.frustumCulled = false; owned.add(dust);
  dustAt.fill(-1e4);
  const panel = hud ? canyonHud(parent) : null;
  const dots = panel ? [panel.dot('#fff', 13), ...others.map((_, i) => panel.dot(paints[i % paints.length], 9))] : [];
  const home = { fov: camera.fov, far: camera.far };
  camera.far = Math.max(camera.far, 1200); camera.updateProjectionMatrix();
  let state, time, seconds = 0, spark = 0, rush = 0;
  const restart = () => {
    state = { d: 0, x: canyonPath(0, seed).x, y: 3, vx: 0, vy: 0, speed: 0, boost: 1, hits: 0, finished: false, place: 1 };
    time = 0;
    for (const g of gates) { g.taken = false; g.ring.visible = true; }
    others.forEach((o, i) => Object.assign(o, { d: 14 + i * 9, v: 0 }));
    camera.position.set(state.x, 6, 11);
    if (panel) panel.note.textContent = '';
  };
  restart();
  const eye = new THREE.Vector3(), aim = new THREE.Vector3();

  return {
    group: owned, gates, length,
    get state() { return state; }, get time() { return time; },
    restart,
    update({ steer = 0, lift = 0, throttle = 1, brake = false, boost = false } = {}, dt = 0.016) {
      dt = Math.max(0, Math.min(0.05, dt)); seconds += dt;
      const boosting = boost && state.boost > 0.02 && !state.finished;
      state.boost = Math.max(0, Math.min(1, state.boost + dt * (boosting ? -0.42 : 0.07)));
      const wanted = state.finished ? 18 : brake ? 24 : boosting ? 112 : throttle > 0 ? 74 : throttle < 0 ? 30 : 46;
      state.speed += (wanted - state.speed) * Math.min(1, dt * (wanted > state.speed ? 0.9 : 1.8));
      state.d += state.speed * dt; if (!state.finished && state.speed > 1) time += dt;
      state.vx += (steer * 30 - state.vx) * Math.min(1, dt * 4.5); state.vy += (lift * 14 - state.vy) * Math.min(1, dt * 4);
      state.x += state.vx * dt; state.y = Math.max(1.6, Math.min(19, state.y + state.vy * dt));
      // The walls push back and cost speed.
      const mid = canyonPath(state.d, seed), room = mid.half - 2.6;
      if (Math.abs(state.x - mid.x) > room) { state.x = mid.x + Math.sign(state.x - mid.x) * room; state.vx = -Math.sign(state.x - mid.x) * 9; if (state.speed > 40) { state.speed *= 0.72; state.hits += 1; } }
      for (const g of gates) if (!g.taken && Math.abs(state.d - g.d) < 3 && Math.hypot(state.x - g.x, state.y - g.y) < 5.6) { g.taken = true; g.ring.visible = false; state.boost = Math.min(1, state.boost + 0.4); state.speed += 14; }
      const ahead = canyonPath(state.d + 6, seed), bend = (ahead.x - mid.x) / 6;
      player.position.set(state.x, state.y + Math.sin(seconds * 6) * 0.08, -state.d);
      player.rotation.set(state.vy * 0.018, -state.vx * 0.012, -state.vx * 0.022, 'YXZ');
      for (const f of player.userData.flames) f.scale.set(boosting ? 1.5 : 1, boosting ? 1.5 : 1, (boosting ? 1.5 : 0.25 + state.speed / 160) * (0.9 + Math.sin(seconds * 47 + f.position.x) * 0.1));
      let place = 1;
      others.forEach((o, i) => {
        const gap = state.d - o.d;
        o.v += (o.pace + Math.max(-12, Math.min(16, gap * 0.12)) - o.v) * Math.min(1, dt * 0.8); o.d += o.v * dt;
        const m = canyonPath(o.d, seed), x = m.x + Math.sin(seconds * 0.6 + i * 2.1) * m.half * 0.28 + o.lane * m.half * 0.6;
        o.object.rotation.set(0, -Math.atan((canyonPath(o.d + 4, seed).x - m.x) / 4) * 0.8, -Math.cos(seconds * 0.6 + i * 2.1) * 0.25);
        o.object.position.set(x, 3 + i * 1.1 + Math.sin(seconds * 2 + i) * 0.5, -o.d);
        if (o.d > state.d) place += 1;
      });
      state.place = place;
      for (let i = 0; i < 4; i += 1) {
        spark = (spark + 1) % DUST; dustLife[spark] = state.y < 7 ? 1 : 0;
        dustAt.set(dustLife[spark] ? [state.x + Math.sin(spark * 7.3) * 1.6, 0.3 + (spark % 5) * 0.18, -state.d + 2 + (spark % 9) * 0.4] : [0, -1e4, 0], spark * 3);
      }
      for (let i = 0; i < DUST; i += 1) if (dustLife[i] > 0) { dustLife[i] -= dt * 1.6; dustAt[i * 3 + 1] += dt * 2.4; dustAt[i * 3] += Math.sin(i * 3.7) * dt * 4; if (dustLife[i] <= 0) dustAt[i * 3 + 1] = -1e4; }
      dustGeometry.attributes.position.needsUpdate = true;
      rush = Math.max(0, Math.min(1, (state.speed - 45) / 60));
      eye.set(state.x - bend * 7 - state.vx * 0.05, state.y + 2.1, -state.d + 7.6 + rush * 1.6);
      camera.position.x += (eye.x - camera.position.x) * Math.min(1, dt * 7); camera.position.y += (eye.y - camera.position.y) * Math.min(1, dt * 7); camera.position.z = eye.z;
      camera.lookAt(aim.set(state.x + bend * 9, state.y + 0.6, -state.d - 12));
      camera.rotateZ(-state.vx * 0.004);
      const fov = 66 + rush * 24;
      camera.fov += (fov - camera.fov) * Math.min(1, dt * 5); camera.updateProjectionMatrix();
      light.follow(player.position);
      for (const g of gates) g.ring.rotation.z = seconds * 1.4;
      if (!state.finished && state.d >= length) { state.finished = true; if (panel) panel.note.textContent = `${place === 1 ? 'VICTORY' : `FINISHED ${place}${['', 'st', 'nd', 'rd'][place] || 'th'}`}\n${time.toFixed(2)} s  ·  press R`; }
      if (panel) {
        panel.place.textContent = `P${place} / ${others.length + 1}`; panel.clock.textContent = `${time.toFixed(2)} s`;
        panel.speed.textContent = `${Math.round(state.speed * 3.6)} km/h`; panel.fill.style.width = `${Math.round(state.boost * 100)}%`;
        [state.d, ...others.map((o) => o.d)].forEach((d, i) => { dots[i].style.left = `${Math.min(100, (d / length) * 100)}%`; });
      }
      return state;
    },
    render() { view.set({ rush: rush * 0.95 }); view.render(scene, camera, seconds); },
    dispose() {
      scene.remove(owned, land.group, dressing.group); land.dispose(); dressing.dispose(); view.dispose(); light.dispose(); panel?.root.remove();
      player.userData.free(); others.forEach((o) => o.object.userData.free());
      ringGeometry.dispose(); ringMaterial.dispose(); banner.geometry.dispose(); banner.material.dispose(); dustGeometry.dispose(); dustMaterial.dispose(); puffTexture.dispose();
      camera.fov = home.fov; camera.far = home.far; camera.updateProjectionMatrix();
    },
  };
}

export { canyonRace };
export { canyonPath };
