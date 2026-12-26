/*
 * What a game leaves behind and survives: rubber on the road and spray off it, a recording of where something went
 * to be played back as a ghost, shaders made ready before they are first seen, and a picture that comes back after
 * the graphics card drops it.
 */

/**
 * const marks = tyreMarks(THREE, { scene });  each frame for each car:
 * marks.follow(car.object, { slide: car.drift, braking, speed: car.speed, wet, ground });  then marks.update(dt).
 */
function tyreMarks(THREE, { scene, most = 1200, track = 0.82, axle = 1.45 } = {}) {
  const position = new Float32Array(most * 18), geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(position, 3).setUsage(THREE.DynamicDrawUsage));
  const rubber = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: '#050505', transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, side: THREE.DoubleSide }));
  rubber.frustumCulled = false; rubber.userData.damageEffect = true;
  const drops = 600, at = new Float32Array(drops * 3), way = new Float32Array(drops * 3), life = new Float32Array(drops), cloud = new THREE.BufferGeometry();
  cloud.setAttribute('position', new THREE.BufferAttribute(at, 3).setUsage(THREE.DynamicDrawUsage));
  const spray = new THREE.Points(cloud, new THREE.PointsMaterial({ color: '#c9d2da', size: 0.09, transparent: true, opacity: 0.45, depthWrite: false }));
  spray.frustumCulled = false; spray.userData.damageEffect = true;
  at.fill(-1e4);
  scene.add(rubber, spray);
  const held = new Map(), point = new THREE.Vector3();
  let next = 0, drop = 0, roll = 5;
  const random = () => (roll = (roll * 48271) % 2147483647) / 2147483647;
  return {
    get laid() { return Math.min(next, most); },
    follow(object, { slide = 0, braking = false, speed = 0, wet = false, ground } = {}) {
      const skidding = Math.abs(slide) > 3.2 || (braking && Math.abs(speed) > 9);
      const last = held.get(object) || [null, null];
      held.set(object, last);
      object.updateMatrixWorld();
      for (const [k, side] of [[0, -1], [1, 1]]) {
        point.set(side * track, 0, -axle).applyMatrix4(object.matrixWorld);
        const y = (ground ? ground(point.x, point.z) : point.y) + 0.052;
        if (wet && Math.abs(speed) > 8) for (let i = 0; i < Math.min(4, Math.floor(Math.abs(speed) / 9)); i += 1) {
          const n = drop % drops; drop += 1;
          at.set([point.x + (random() - 0.5) * 0.3, y + 0.05, point.z + (random() - 0.5) * 0.3], n * 3);
          way.set([(random() - 0.5) * 1.6, 0.8 + random() * 1.8, (random() - 0.5) * 1.6], n * 3); life[n] = 0.35 + random() * 0.35;
        }
        if (!skidding) { last[k] = null; continue; }
        const from = last[k], dx = from ? point.x - from[0] : 0, dz = from ? point.z - from[2] : 0, long = Math.hypot(dx, dz);
        if (from && long < 0.25) continue;
        if (from && long < 4) {
          const wx = (-dz / long) * 0.13, wz = (dx / long) * 0.13, n = (next % most) * 18;
          const a = [from[0] - wx, from[1], from[2] - wz], b = [from[0] + wx, from[1], from[2] + wz], c = [point.x - wx, y, point.z - wz], d = [point.x + wx, y, point.z + wz];
          position.set([...a, ...b, ...c, ...b, ...d, ...c], n); next += 1;
          geometry.attributes.position.needsUpdate = true;
        }
        last[k] = [point.x, y, point.z];
      }
    },
    update(dt = 0.016) {
      let moved = false;
      for (let i = 0; i < drops; i += 1) {
        if (life[i] <= 0) continue;
        life[i] -= dt; moved = true; way[i * 3 + 1] -= 9.8 * dt;
        for (let k = 0; k < 3; k += 1) at[i * 3 + k] += way[i * 3 + k] * dt;
        if (life[i] <= 0) at[i * 3 + 1] = -1e4;
      }
      if (moved) cloud.attributes.position.needsUpdate = true;
    },
    clear() { position.fill(0); next = 0; geometry.attributes.position.needsUpdate = true; held.clear(); },
    dispose() { rubber.removeFromParent(); spray.removeFromParent(); geometry.dispose(); cloud.dispose(); rubber.material.dispose(); spray.material.dispose(); },
  };
}

/**
 * Records where something was, to show it again: const tape = replay(); tape.record(dt, [x, y, z, heading]);
 * tape.at(seconds) gives the place between the samples; tape.save() is plain data for localStorage.
 */
function replay({ every = 0.1, longest = 900, data } = {}) {
  let samples = Array.isArray(data) ? data.filter((one) => Array.isArray(one) && one.every(Number.isFinite)) : [], waited = every;
  return {
    get seconds() { return Math.max(0, (samples.length - 1) * every); },
    record(dt, values) {
      waited += dt;
      if (waited < every - 1e-9 || samples.length * every >= longest) return;
      waited = Math.max(0, waited - every) % every; samples.push(values.map((v) => Math.round(v * 1000) / 1000));
    },
    at(seconds, angles = [3]) {
      if (!samples.length) return null;
      const place = Math.max(0, Math.min(samples.length - 1, seconds / every)), i = Math.floor(place), j = Math.min(samples.length - 1, i + 1), t = place - i;
      // Angles turn the short way round.
      return samples[i].map((v, k) => v + (angles.includes(k) ? Math.atan2(Math.sin(samples[j][k] - v), Math.cos(samples[j][k] - v)) : samples[j][k] - v) * t);
    },
    save: () => samples.map((one) => [...one]),
    clear() { samples = []; waited = every; },
  };
}

/** Make every shader in the scene ready before the first look, so nothing stutters when it comes into view. */
async function warmUp(renderer, scene, camera) {
  try { if (renderer.compileAsync) await renderer.compileAsync(scene, camera); else renderer.compile(scene, camera); return true; } catch { return false; }
}

/** When the graphics card drops the picture, ask for it back and say so: keepContext(renderer, { lost, restored }). */
function keepContext(renderer, { lost, restored } = {}) {
  const canvas = renderer.domElement;
  const gone = (event) => { event.preventDefault(); lost?.(); };
  const back = () => { renderer.shadowMap.needsUpdate = true; restored?.(); };
  canvas.addEventListener('webglcontextlost', gone); canvas.addEventListener('webglcontextrestored', back);
  return () => { canvas.removeEventListener('webglcontextlost', gone); canvas.removeEventListener('webglcontextrestored', back); };
}

export { tyreMarks, replay, warmUp, keepContext };
