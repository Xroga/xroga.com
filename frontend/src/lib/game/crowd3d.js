/**
 * Real people on a street: a few Rocketbox avatars (MIT), copied, worn by whichever walkers are nearest the camera.
 * The files are large (each person is tens of megabytes), so a street shows simpler figures until they arrive.
 */
import { human } from './humans.js';

/**
 * loaders: { FBXLoader, TGALoader, clone } (clone from three/addons/utils/SkeletonUtils.js). who: which people to load;
 * count: how many bodies walk at once. Gives back { group, show(walkers, camera, dt) }. Each walker is
 * { x, y, z, turn, speed } in metres and metres a second; show marks worn = true on the ones it dressed.
 */
async function realCrowd(THREE, loaders, { who = (globalThis.navigator?.deviceMemory ?? 8) >= 8 ? ['Female_Adult_01', 'Male_Adult_01', 'Business_Male_01', 'Female_Adult_02', 'Male_Adult_03', 'Female_Adult_05', 'Male_Adult_08'] : ['Female_Adult_01', 'Male_Adult_01', 'Business_Male_01'], count = 14, reach = 70, onProgress } = {}) {
  const group = new THREE.Group(), bodies = [];
  const loaded = [];
  // One after another, so each person that arrives can walk while the next is still coming.
  const add = (person) => { loaded.push(person); const share = Math.ceil(count / who.length); for (let i = 0; i < share && bodies.length < count; i += 1) { const body = i ? person.copy(loaders.clone) : person; body.root.visible = false; group.add(body.root); bodies.push({ body, walker: null }); } };
  add(await human(THREE, loaders, who[0], { moves: ['idle', 'walk'], size: 512 }));
  const bring = async (names) => { for (const name of names) { try { add(await human(THREE, loaders, name, { moves: ['idle', 'walk'], size: 512 })); onProgress?.(loaded.length / who.length); } catch { /* the people already here keep walking */ } } };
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
      for (const { body, walker } of bodies) {
        if (!walker) continue;
        body.root.position.set(walker.x, walker.y, walker.z);
        body.move({ speed: walker.speed, turn: walker.turn }, dt);
      }
    },
  };
}

export { realCrowd };
