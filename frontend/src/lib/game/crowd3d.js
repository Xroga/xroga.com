/**
 * Real people on a street: a few Rocketbox avatars (MIT), copied, worn by whichever walkers are nearest the camera.
 * The hosted people are about 2 MB each; a street shows simpler figures until they arrive.
 */
import { PEOPLE_DRESSED, peopleTake } from './humans.js';

/**
 * loaders: { FBXLoader, TGALoader, clone, GLTFLoader }, all of them optional: the hosted people need none. who: which
 * people to load; count: how many bodies walk at once. Gives back { group, show(walkers, camera, dt) }. Each walker is
 * { x, y, z, turn, speed } in metres and metres a second; show marks worn = true on the ones it dressed.
 */
async function realCrowd(THREE, loaders = {}, { who = (globalThis.navigator?.deviceMemory ?? 8) >= 8 ? PEOPLE_DRESSED.slice(0, 7) : PEOPLE_DRESSED.slice(0, 3), count = 14, reach = 70, onProgress } = {}) {
  const group = new THREE.Group(), bodies = [], loaded = [], share = Math.ceil(count / who.length), ahead = new THREE.Vector3();
  // Each copy shares shapes and pictures with the first of its kind and brings no lamp of its own.
  const add = async (name) => {
    for (let i = 0; i < share && bodies.length < count; i += 1) {
      const body = await peopleTake(THREE, name, { moves: ['idle', 'walk'], size: 512, loaders });
      body.root.visible = false; group.add(body.root); bodies.push({ body, walker: null });
      if (!i) loaded.push(body);
    }
  };
  await add(who[0]);
  // One after another, so each person that arrives can walk while the next is still coming.
  const bring = async (names) => { for (const name of names) { try { await add(name); onProgress?.(loaded.length / who.length); } catch { /* the people already here keep walking */ } } };
  // Three kinds of people count as loading; any more arrive afterwards without anyone waiting for them.
  const rest = bring(who.slice(1, 3));
  rest.then(() => bring(who.slice(3)));
  return {
    group, bodies, rest, credit: 'People: Microsoft Rocketbox (MIT)',
    show(walkers, camera, dt) {
      const away = (w) => (w.x - camera.position.x) ** 2 + (w.z - camera.position.z) ** 2;
      const near = walkers.filter((w) => away(w) < reach * reach).sort((a, b) => away(a) - away(b)).slice(0, bodies.length);
      const wanted = new Set(near);
      for (const slot of bodies) if (slot.walker && !wanted.has(slot.walker)) { slot.walker.worn = false; slot.walker = null; slot.body.root.visible = false; }
      const dressed = new Set(bodies.map((slot) => slot.walker));
      for (const walker of near) { if (dressed.has(walker)) continue; const slot = bodies.find((s) => !s.walker); if (!slot) break; slot.walker = walker; walker.worn = true; slot.body.root.visible = true; slot.body.root.rotation.y = walker.turn; }
      // People are not culled by the picture's edges, so those behind are left out here, and only near ones cast shadows.
      camera.getWorldDirection(ahead);
      for (const slot of bodies) {
        const { body, walker } = slot;
        if (!walker) continue;
        const x = walker.x - camera.position.x, z = walker.z - camera.position.z, far = Math.hypot(x, z);
        body.root.visible = far < 4 || (x * ahead.x + z * ahead.z) / far > 0.35;
        if (!body.root.visible) continue;
        const casts = far < 18;
        if (slot.casts !== casts) { slot.casts = casts; body.root.traverse((o) => { if (o.isMesh) o.castShadow = casts; }); }
        body.root.position.set(walker.x, walker.y, walker.z);
        body.move({ speed: walker.speed, turn: walker.turn }, dt);
      }
    },
  };
}

export { realCrowd };
