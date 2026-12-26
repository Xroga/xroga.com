/*
 * Crash damage for any vehicle made of meshes: the body crumples where it was struck, paint is scraped to the metal,
 * glass stars over, pieces and sparks fly, a tyre goes flat, and a badly hurt engine smokes and then burns.
 *
 * const damage = crashDamage(THREE, { scene, object });   // object: the car, facing +z
 * damage.hit(metresPerSecond, [dx, dz]);                   // [dx, dz]: the sudden change in its velocity
 * damage.update(dt);                                       // every frame
 * damage.pull, damage.power                                // add to the steering, multiply the throttle
 * damage.repair();                                         // as new
 */

/** Where on the car it was struck, in its own space, from the change in its velocity and the way it was facing. */
function struckAt(blow, heading, wide = 1.9, long = 4.4) {
  const length = Math.hypot(blow?.[0] || 0, blow?.[1] || 0);
  if (!length) return [0, long / 2];
  // The side struck is the one the change of speed pushed away from.
  const wx = -blow[0] / length, wz = -blow[1] / length;
  const x = wx * Math.cos(heading) - wz * Math.sin(heading), z = wx * Math.sin(heading) + wz * Math.cos(heading);
  const out = Math.min(wide / 2 / (Math.abs(x) || 1e-6), long / 2 / (Math.abs(z) || 1e-6));
  return [x * out, z * out];
}

/* The same crumple for the same place, so that pieces of the body that touch stay together. */
function crumple(x, y, z) {
  const s = Math.sin(x * 12.9 + y * 78.2 + z * 37.7) * 43758.5;
  const wave = Math.sin(x * 9 + z * 5) * Math.sin(y * 11 - z * 7) * Math.sin(x * 4 - y * 6 + z * 13);
  return (s - Math.floor(s)) * 0.3 + wave;
}

/** Where a point of the body ends up after a strike at `at` [x, z]: pushed in toward the middle, and creased. */
function dented(x, y, z, at, depth, radius) {
  const far = Math.hypot(x - at[0], (y - 0.65) * 0.7, z - at[1]);
  if (far >= radius) return null;
  const share = (1 - far / radius) ** 1.5, inward = Math.hypot(at[0], at[1]) || 1, rough = crumple(x, y, z);
  const push = depth * share * (0.85 + rough * 0.55);
  return [x - (at[0] / inward) * push, y - depth * share * (0.18 + rough * 0.4), z - (at[1] / inward) * push];
}

function dice2(seed) {
  let s = (Math.floor(seed) % 2147483646) + 1;
  return () => ((s = (s * 48271) % 2147483647) - 1) / 2147483646;
}

function crackedGlass(THREE, random) {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d'); g.fillStyle = 'rgba(70,96,110,0.34)'; g.fillRect(0, 0, 512, 512);
  g.strokeStyle = 'rgba(236,244,248,0.92)'; g.lineCap = 'round';
  for (let star = 0; star < 5; star += 1) {
    const cx = random() * 512, cy = random() * 512, arms = 9 + Math.floor(random() * 6), reach = 90 + random() * 150, tips = [];
    for (let a = 0; a < arms; a += 1) {
      let x = cx, y = cy, way = (a / arms) * Math.PI * 2 + random() * 0.4;
      g.beginPath(); g.moveTo(x, y);
      for (let step = 0; step < 4; step += 1) { way += random() * 0.5 - 0.25; x += Math.cos(way) * reach / 4; y += Math.sin(way) * reach / 4; g.lineTo(x, y); if (step < 3) tips.push([x, y, step]); }
      g.lineWidth = 2.2; g.stroke();
    }
    g.lineWidth = 1.1;
    for (let ring = 0; ring < 3; ring += 1) {
      const on = tips.filter((t) => t[2] === ring);
      g.beginPath(); on.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.stroke();
    }
    const white = g.createRadialGradient(cx, cy, 0, cx, cy, 26); white.addColorStop(0, 'rgba(245,250,252,0.95)'); white.addColorStop(1, 'rgba(245,250,252,0)');
    g.fillStyle = white; g.fillRect(cx - 26, cy - 26, 52, 52);
  }
  const map = new THREE.CanvasTexture(c); map.wrapS = map.wrapT = THREE.RepeatWrapping; map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

/* A ragged soft puff, for flame and smoke. */
function puffPicture(THREE, random) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  for (let i = 0; i < 70; i += 1) {
    const a = random() * Math.PI * 2, out = random() ** 0.8 * 40, x = 64 + Math.cos(a) * out, y = 64 + Math.sin(a) * out, r = 8 + random() * 16;
    const soft = g.createRadialGradient(x, y, 0, x, y, r); soft.addColorStop(0, 'rgba(255,255,255,0.3)'); soft.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = soft; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return new THREE.CanvasTexture(c);
}

/* Pictures that always face the camera, each with its own size, strength, turn and heat. */
function puffs(THREE, map, many, { glow = false, young, old }) {
  const geometry = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1);
  geometry.index = quad.index; geometry.setAttribute('position', quad.getAttribute('position')); geometry.setAttribute('uv', quad.getAttribute('uv'));
  const place = new THREE.InstancedBufferAttribute(new Float32Array(many * 3), 3), look = new THREE.InstancedBufferAttribute(new Float32Array(many * 4), 4);
  geometry.setAttribute('place', place); geometry.setAttribute('look', look); geometry.instanceCount = many;
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { map: { value: map }, young: { value: new THREE.Color(young) }, old: { value: new THREE.Color(old) } },
    vertexShader: 'attribute vec3 place; attribute vec4 look; varying vec2 at; varying vec2 worn; void main() { at = uv; worn = vec2(look.y, look.w); float c = cos(look.z), s = sin(look.z); vec4 seen = modelViewMatrix * vec4(place, 1.0); seen.xy += mat2(c, s, -s, c) * position.xy * look.x; gl_Position = projectionMatrix * seen; }',
    fragmentShader: 'uniform sampler2D map; uniform vec3 young; uniform vec3 old; varying vec2 at; varying vec2 worn; void main() { float a = texture2D(map, at).a * worn.x; if (a < 0.004) discard; gl_FragColor = vec4(mix(old, young, worn.y), a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n }',
  });
  const mesh = new THREE.Mesh(geometry, material); mesh.frustumCulled = false; mesh.userData.damageEffect = true;
  const live = Array.from({ length: many }, () => ({ left: 0 }));
  let next = 0;
  return {
    mesh,
    add(at, speed, life, size, grow, strength) {
      const one = live[next]; next = (next + 1) % many;
      Object.assign(one, { x: at.x, y: at.y, z: at.z, vx: speed[0], vy: speed[1], vz: speed[2], left: life, life, size, grow, strength, turn: (at.x * 31 + next) % 6.28 });
    },
    update(dt) {
      live.forEach((one, i) => {
        if (one.left <= 0) { look.setXYZW(i, 0, 0, 0, 0); return; }
        one.left -= dt; one.x += one.vx * dt; one.y += one.vy * dt; one.z += one.vz * dt;
        const age = 1 - Math.max(0, one.left) / one.life;
        place.setXYZ(i, one.x, one.y, one.z);
        look.setXYZW(i, one.size + one.grow * age, one.strength * Math.min(1, age * 8) * (1 - age), one.turn + age * 1.4, Math.max(0, 1 - age * 1.8));
      });
      place.needsUpdate = true; look.needsUpdate = true;
    },
    dispose() { geometry.dispose(); quad.dispose(); material.dispose(); },
  };
}

function crashDamage(THREE, { scene, object, ground = () => 0, seed = 1, wide = 1.95, long = 4.5 } = {}) {
  const random = dice2(seed * 977 + 5), between = () => random() * 2 - 1;
  const state = { wear: 0, engine: 0, glass: false, flat: [false, false, false, false], burning: false, crashed: 0, last: 0 };
  const changed = new Map(), swapped = new Map(), tilted = new Map(), scratches = [], owned = new THREE.Group();
  owned.userData.damageEffect = true; scene.add(owned);
  const puff = puffPicture(THREE, random), cracks = crackedGlass(THREE, random);
  const flames = puffs(THREE, puff, 90, { glow: true, young: '#ffc24a', old: '#d92f08' });
  const smoke = puffs(THREE, puff, 110, { young: '#3a3330', old: '#141312' });
  owned.add(smoke.mesh, flames.mesh);
  const glowing = new THREE.PointLight('#ff6a1f', 0, 14, 2); owned.add(glowing);

  const shardShape = new THREE.TetrahedronGeometry(0.05), shardSkin = new THREE.MeshStandardMaterial({ roughness: 0.35, metalness: 0.4, flatShading: true });
  const shards = new THREE.InstancedMesh(shardShape, shardSkin, 160), bits = Array.from({ length: 160 }, () => ({ left: 0 }));
  shards.frustumCulled = false; owned.add(shards);
  const dummy = new THREE.Object3D(), tint = new THREE.Color();
  dummy.scale.setScalar(0); dummy.updateMatrix();
  for (let i = 0; i < 160; i += 1) { shards.setMatrixAt(i, dummy.matrix); shards.setColorAt(i, tint.set('#222222')); }

  const lines = new THREE.BufferGeometry(), ends = new Float32Array(260 * 6);
  lines.setAttribute('position', new THREE.BufferAttribute(ends, 3));
  const glint = new THREE.LineBasicMaterial({ color: '#ffb347', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  const streaks = new THREE.LineSegments(lines, glint); streaks.frustumCulled = false; owned.add(streaks);
  const sparks = Array.from({ length: 260 }, () => ({ left: 0 }));
  let side = 0, nextSpark = 0, nextBit = 0, quiet = 0, owedFire = 0, owedSmoke = 0;

  const spray = (at, away, speed) => {
    for (let i = 0; i < Math.min(200, speed * 11); i += 1) {
      const s = sparks[nextSpark]; nextSpark = (nextSpark + 1) % sparks.length;
      Object.assign(s, { x: at.x, y: at.y + between() * 0.3, z: at.z, vx: away.x * random() * 7 + between() * 6, vy: random() * 5, vz: away.z * random() * 7 + between() * 6, left: 0.25 + random() * 0.6 });
    }
    const paint = object.userData.colour || '#8a9096';
    for (let i = 0; i < Math.min(90, speed * 4); i += 1) {
      const n = nextBit; nextBit = (nextBit + 1) % bits.length;
      const kind = random();
      shards.setColorAt(n, tint.set(kind < 0.35 ? paint : kind < 0.7 ? '#121314' : '#54666e'));
      Object.assign(bits[n], { x: at.x + between() * 0.4, y: at.y + random() * 0.4, z: at.z + between() * 0.4, vx: away.x * random() * 5 + between() * 3.5, vy: 1 + random() * 4, vz: away.z * random() * 5 + between() * 3.5, spin: between() * 14, turn: random() * 6, size: 0.35 + random() * random() * 1.6, left: 9 });
    }
    if (shards.instanceColor) shards.instanceColor.needsUpdate = true;
  };

  /* The meshes that make up the body as it is seen now: not the wheels, and not parts that are hidden. */
  const body = () => {
    const wheels = new Set([...(object.userData.wheels || []), ...(object.userData.real?.userData.wheels || [])]);
    const found = [];
    const walk = (node) => {
      if (!node.visible || wheels.has(node) || node.userData.damageEffect) return;
      if (node.isMesh && !node.isInstancedMesh) found.push(node);
      node.children.forEach(walk);
    };
    walk(object);
    return found;
  };

  const scratch = (points, normals, paint) => {
    const position = [], colour = [], side = new THREE.Vector3(), along = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    points.forEach((p, i) => {
      const n = normals[i];
      along.crossVectors(n, up); if (along.lengthSq() < 0.1) along.set(0, 0, 1); along.normalize();
      side.crossVectors(n, along).normalize().multiplyScalar(0.004 + random() * 0.008);
      along.multiplyScalar(0.06 + random() * 0.18); along.y += between() * 0.03;
      const c = tint.set(random() < 0.55 ? '#c9ccd0' : random() < 0.6 ? '#17181a' : paint).toArray([]);
      const at = p.clone().addScaledVector(n, 0.009);
      for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
        position.push(at.x + along.x * u + side.x * v, at.y + along.y * u + side.y * v, at.z + along.z * u + side.z * v);
        colour.push(...c);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
    g.computeVertexNormals();
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.75, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
    mesh.userData.damageEffect = true; object.add(mesh); scratches.push(mesh);
  };

  const dent = (at, depth, radius, speed) => {
    object.updateMatrixWorld(true);
    const home = object.matrixWorld.clone().invert(), p = new THREE.Vector3(), marks = [], faces = [];
    for (const mesh of body()) {
      const into = home.clone().multiply(mesh.matrixWorld), out = into.clone().invert();
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
      const round = mesh.geometry.boundingSphere.clone().applyMatrix4(into);
      if (Math.hypot(round.center.x - at[0], round.center.z - at[1]) > radius + round.radius) continue;
      let geometry = changed.has(mesh) ? mesh.geometry : null;
      const from = mesh.geometry.getAttribute('position'), moves = [];
      for (let i = 0; i < from.count; i += 1) {
        p.fromBufferAttribute(from, i).applyMatrix4(into);
        const to = dented(p.x, p.y, p.z, at, depth, radius);
        if (to) moves.push([i, to]);
      }
      const material = mesh.material, seeThrough = material.transparent && material.opacity < 0.7;
      if (seeThrough && speed > 8 && !swapped.has(mesh) && Math.hypot(round.center.x - at[0], round.center.z - at[1]) < 3) {
        geometry = geometry || mesh.geometry.clone();
        const all = geometry.getAttribute('position'), uv = new Float32Array(all.count * 2);
        for (let i = 0; i < all.count; i += 1) { p.fromBufferAttribute(all, i).applyMatrix4(into); uv[i * 2] = (p.x + p.y * 0.8) * 0.55; uv[i * 2 + 1] = (p.z + p.y * 0.9) * 0.5; }
        geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        const broken = material.clone();
        broken.map = cracks; broken.color.set('#ffffff'); broken.opacity = 0.95; broken.metalness = 0.2; broken.roughness = 0.25;
        swapped.set(mesh, material); mesh.material = broken; state.glass = true;
      }
      if (!moves.length && !geometry) continue;
      if (!changed.has(mesh)) {
        geometry = geometry || mesh.geometry.clone();
        // Positions in plain numbers, whatever the file stored them as, so that moving one does not clip it.
        const plain = new Float32Array(from.count * 3);
        for (let i = 0; i < from.count; i += 1) { plain[i * 3] = from.getX(i); plain[i * 3 + 1] = from.getY(i); plain[i * 3 + 2] = from.getZ(i); }
        geometry.setAttribute('position', new THREE.BufferAttribute(plain, 3));
        changed.set(mesh, mesh.geometry); mesh.geometry = geometry;
      }
      const position = mesh.geometry.getAttribute('position');
      for (const [i, [x, y, z]] of moves) { p.set(x, y, z).applyMatrix4(out); position.setXYZ(i, p.x, p.y, p.z); }
      if (moves.length) {
        position.needsUpdate = true; mesh.geometry.computeVertexNormals(); mesh.geometry.computeBoundingSphere();
        if (mesh.material === object.userData.paint || /^Paint/.test(mesh.material.name)) {
          const normal = mesh.geometry.getAttribute('normal'), turn = new THREE.Matrix3().getNormalMatrix(into);
          for (let k = 0; k < 34; k += 1) {
            const [i] = moves[Math.floor(random() * moves.length)];
            marks.push(new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(into));
            faces.push(new THREE.Vector3().fromBufferAttribute(normal, i).applyMatrix3(turn).normalize());
          }
        }
      }
    }
    if (marks.length) scratch(marks, faces, object.userData.colour || '#8a9096');
  };

  const flatten = (at) => {
    const pivots = (object.userData.real || object).userData.wheels || [];
    object.updateMatrixWorld(true);
    for (const wheel of pivots) {
      const pivot = wheel.parent, p = object.worldToLocal(pivot.getWorldPosition(new THREE.Vector3()));
      if (Math.hypot(p.x - at[0], p.z - at[1]) > 1.35 || tilted.has(pivot)) continue;
      tilted.set(pivot, [pivot.position.y, pivot.rotation.z]);
      pivot.position.y -= 0.05; pivot.rotation.z = p.x > 0 ? -0.11 : 0.11;
      state.flat[(p.z > 0 ? 0 : 2) + (p.x > 0 ? 0 : 1)] = true;
    }
  };

  const engineAt = new THREE.Vector3(), seen = new THREE.Vector3();

  return {
    state, group: owned,
    /** speed: how sudden, in metres a second. blow: the change of velocity [x, z]; without it, the front. */
    hit(speed, blow) {
      if (!(speed > 3) || quiet > 0) return false;
      quiet = 0.45;
      const at = struckAt(blow, headingOf(THREE, object), wide, long);
      const hard = Math.min(30, speed), depth = Math.min(0.55, 0.05 + (hard - 3) * 0.028);
      dent(at, depth, 0.75 + depth * 1.9, hard);
      if (hard > 8) flatten(at);
      state.wear = Math.min(1, state.wear + (hard - 3) / 45);
      state.engine = Math.min(1, state.engine + (hard - 3) / (at[1] > long * 0.25 ? 26 : 60));
      state.burning = state.burning || state.engine >= 0.85 || hard >= 22;
      state.last = hard; side = Math.atan2(at[0], at[1]);
      if (hard >= 13) state.crashed = 4.5;
      const where = object.localToWorld(new THREE.Vector3(at[0], 0.6, at[1])), away = where.clone().sub(object.position).setY(0).normalize();
      spray(where, away, hard);
      return true;
    },
    /* Steering to add: a flat front tyre drags toward its own side (positive steers right). */
    get pull() { return (state.flat[1] ? 0.22 : 0) - (state.flat[0] ? 0.22 : 0) + (state.flat[3] ? 0.08 : 0) - (state.flat[2] ? 0.08 : 0); },
    get power() { return state.burning ? 0.3 : 1 - state.engine * 0.45 - (state.flat.some(Boolean) ? 0.2 : 0); },
    update(dt = 0.016) {
      quiet = Math.max(0, quiet - dt); state.crashed = Math.max(0, state.crashed - dt);
      object.localToWorld(engineAt.set(0, 0.85, long * 0.3));
      if (state.burning) {
        owedFire += dt * 54;
        for (; owedFire >= 1; owedFire -= 1) flames.add({ x: engineAt.x + between() * 0.5, y: engineAt.y + random() * 0.15, z: engineAt.z + between() * 0.4 }, [between() * 0.3, 1.4 + random() * 1.6, between() * 0.3], 0.4 + random() * 0.5, 0.45 + random() * 0.4, 0.55, 1);
      }
      if (state.burning || state.engine > 0.32) {
        owedSmoke += dt * (state.burning ? 24 : 4 + state.engine * 14);
        for (; owedSmoke >= 1; owedSmoke -= 1) smoke.add({ x: engineAt.x + between() * 0.3, y: engineAt.y + (state.burning ? 0.7 : 0.1), z: engineAt.z + between() * 0.3 }, [between() * 0.4 + 0.25, 1.1 + random(), between() * 0.4], 2 + random() * 1.4, 0.45, 2.4, state.burning ? 0.85 : 0.25 + state.engine * 0.4);
      }
      flames.update(dt); smoke.update(dt);
      glowing.position.copy(engineAt); glowing.position.y += 0.5;
      glowing.intensity = state.burning ? 22 + Math.sin(performance.now() / 47) * 6 + random() * 5 : 0;
      sparks.forEach((s, i) => {
        if (s.left <= 0) { ends.fill(0, i * 6, i * 6 + 6); return; }
        s.left -= dt; s.vy -= 9.8 * dt; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
        if (s.y < ground(s.x, s.z) + 0.03) { s.y = ground(s.x, s.z) + 0.03; s.vy *= -0.4; }
        ends.set([s.x, s.y, s.z, s.x - s.vx * 0.035, s.y - s.vy * 0.035, s.z - s.vz * 0.035], i * 6);
      });
      lines.getAttribute('position').needsUpdate = true;
      let moved = false;
      bits.forEach((b, i) => {
        if (b.left <= 0) return;
        moved = true; b.left -= dt;
        const floor = ground(b.x, b.z) + 0.03;
        if (b.y > floor + 0.001 || Math.abs(b.vy) > 0.6) { b.vy -= 9.8 * dt; b.turn += b.spin * dt; } else { b.vx *= 0.86; b.vz *= 0.86; b.vy = 0; }
        b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
        if (b.y < floor) { b.y = floor; b.vy *= -0.32; b.vx *= 0.7; b.vz *= 0.7; }
        dummy.position.set(b.x, b.y, b.z); dummy.rotation.set(b.turn, b.turn * 0.7, 0); dummy.scale.setScalar(b.left > 0 ? b.size * Math.min(1, b.left) : 0); dummy.updateMatrix();
        shards.setMatrixAt(i, dummy.matrix);
      });
      if (moved) shards.instanceMatrix.needsUpdate = true;
    },
    /** The driver's input as the hurt car answers it. */
    drive(input, speed = 0) {
      const pull = this.pull * Math.min(1, Math.abs(speed) / 8);
      return { ...input, throttle: (input.throttle || 0) * this.power, steer: Math.max(-1, Math.min(1, (input.steer || 0) + pull)) };
    },
    /** After a hard crash, a camera that swings round the wreck. True while it has the camera. */
    watch(camera, dt = 0.016) {
      if (!(state.crashed > 0)) return false;
      // From the side that was struck, a little off square, so the bent metal is seen.
      const angle = headingOf(THREE, object) + side + 0.85 - (4.5 - state.crashed) * 0.14, p = object.position;
      seen.set(p.x + Math.sin(angle) * 6.8, p.y + 2.5, p.z + Math.cos(angle) * 6.8);
      camera.position.lerp(seen, 1 - Math.exp(-dt * 7)); camera.lookAt(p.x, p.y + 0.7, p.z);
      return true;
    },
    repair() {
      for (const [mesh, geometry] of changed) { mesh.geometry.dispose(); mesh.geometry = geometry; }
      for (const [mesh, material] of swapped) { mesh.material.dispose(); mesh.material = material; }
      for (const [pivot, [y, lean]] of tilted) { pivot.position.y = y; pivot.rotation.z = lean; }
      for (const mesh of scratches) { object.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); }
      changed.clear(); swapped.clear(); tilted.clear(); scratches.length = 0;
      Object.assign(state, { wear: 0, engine: 0, glass: false, flat: [false, false, false, false], burning: false, crashed: 0, last: 0 });
    },
    dispose() {
      this.repair(); scene.remove(owned); flames.dispose(); smoke.dispose(); puff.dispose(); cracks.dispose();
      shardShape.dispose(); shardSkin.dispose(); shards.dispose(); lines.dispose(); glint.dispose();
    },
  };
}

function headingOf(THREE, object) {
  const ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(object.quaternion);
  return Math.atan2(ahead.x, ahead.z);
}

export { crashDamage };
// For tests only: not part of what an app imports.
export { struckAt, dented };
