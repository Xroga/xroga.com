/**
 * Finished 3D models and scanned materials that arrive while a game runs: a detailed concept car, street furniture and
 * surfaces. The car is "Car Concept" by Eric Chadwick, Darmstadt Graphics Group (CC BY 4.0, from the Khronos glTF
 * sample assets): a game that shows it has to show that credit. Poly Haven's models and textures are public domain.
 */
import { keepQuality } from './fidelity.js';
import { carFleet } from './garage.js';

const CONCEPT_CAR = 'https://cdn.jsdelivr.net/gh/KhronosGroup/glTF-Sample-Assets@main/Models/CarConcept/glTF-Binary/CarConcept.glb';
const HAVEN = 'https://dl.polyhaven.org/file/ph-assets';
const CAR_CREDIT = 'Car: “Car Concept” by Eric Chadwick / Darmstadt Graphics Group, CC BY 4.0';
// Poly Haven keeps a model's shapes in an 8k folder, but for these in a 4k one.
const FOUR = ['painted_wooden_bench', 'shrub_01', 'modular_street_seating', 'WetFloorSign_01'];

const catalogues = new Map();

/**
 * Searches the whole of Poly Haven (public domain) by words: const found = await findModels('wooden chair'), or
 * { type: 'textures' }. Gives [{ name, title, tags, metres }], best first; pass name to havenModel or scannedSurface.
 * A page that uses it shows "Powered by Poly Haven".
 */
async function findModels(words, { type = 'models', most = 8 } = {}) {
  if (!catalogues.has(type)) {
    const load = fetch(`https://api.polyhaven.com/assets?type=${type}`).then((r) => { if (!r.ok) throw new Error(`Poly Haven answered ${r.status}`); return r.json(); });
    load.catch(() => catalogues.delete(type));
    catalogues.set(type, load);
  }
  const all = await catalogues.get(type), asked = String(words).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map((w) => (w.length > 3 ? w.replace(/s$/, '') : w));
  const scored = Object.entries(all).map(([name, a]) => {
    const own = `${name} ${a.name}`.toLowerCase(), more = `${(a.categories || []).join(' ')} ${(a.tags || []).join(' ')}`.toLowerCase();
    return { score: asked.reduce((sum, w) => sum + (own.includes(w) ? 3 : more.includes(w) ? 1 : 0), 0), name, title: a.name, tags: a.tags, metres: a.dimensions?.map((mm) => Math.round(mm) / 1000) };
  }).filter((a) => a.score > 0);
  return scored.sort((a, b) => b.score - a.score).slice(0, most).map(({ score, ...a }) => a);
}

/** A scanned surface from Poly Haven by name: { map, normalMap, roughnessMap }, each repeating every `metres`. */
async function scannedSurface(THREE, name, { repeat = 1, anisotropy = 8 } = {}) {
  const loader = new THREE.TextureLoader();
  const one = async (kind) => {
    const t = await loader.loadAsync(`${HAVEN}/Textures/jpg/1k/${name}/${name}_${kind}_1k.jpg`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); t.anisotropy = anisotropy;
    if (kind === 'diff') t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  const [map, normalMap, roughnessMap] = await Promise.all([one('diff'), one('nor_gl'), one('rough')]);
  return { map, normalMap, roughnessMap };
}

/**
 * A Poly Haven model by name (street_lamp_01, fire_hydrant, painted_wooden_bench, metal_trash_can, covered_car,
 * concrete_road_barrier, shrub_01, ...): pass GLTFLoader from three/addons/loaders/GLTFLoader.js. Returns its scene,
 * standing on the ground at its own true size in metres.
 */
async function havenModel(THREE, GLTFLoader, name) {
  const manager = new THREE.LoadingManager(), shapes = FOUR.includes(name) ? '4k' : '8k';
  // Where this model's own files are; a model the list cannot be had for is looked for where they usually are.
  const own = await fetch(`https://api.polyhaven.com/files/${name}`).then((r) => r.json()).then((files) => files.gltf['1k'].gltf).catch(() => null);
  manager.setURLModifier((url) => own ? Object.entries(own.include).find(([path]) => url.endsWith(path))?.[1].url ?? url : url
    .replace(`/Models/gltf/1k/${name}/textures/`, `/Models/jpg/1k/${name}/`)
    .replace(`/Models/gltf/1k/${name}/${name}.bin`, `/Models/gltf/${shapes}/${name}/${name}.bin`));
  const { scene } = await new GLTFLoader(manager).loadAsync(`${HAVEN}/Models/gltf/1k/${name}/${name}_1k.gltf`);
  scene.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; });
  keepQuality(THREE, { capabilities: { getMaxAnisotropy: () => 8 } }, scene);
  const box = new THREE.Box3().setFromObject(scene), holder = new THREE.Group();
  scene.position.y -= box.min.y; holder.add(scene);
  return holder;
}

/**
 * The detailed car (about 210,000 triangles, with its interior). const garage = await realCar(THREE, GLTFLoader);
 * const car = garage.make('#c1121f'); add car to the scene (it faces +z and stands at y 0), then
 * car.userData.roll(metres, steerRadians) turns its wheels. Copies share their shapes, so a few cost little memory,
 * but each is heavy to draw: give the near ones this and the far ones a plain car.
 */
async function realCar(THREE, GLTFLoader, { url = CONCEPT_CAR, cars = ['coupe72'] } = {}) {
  // Xroga's own finished cars first; the sample concept car stands in where they cannot be reached.
  if (url === CONCEPT_CAR) { try { return await carFleet(THREE, GLTFLoader, { cars }); } catch { /* use the concept car */ } }
  const { scene } = await new GLTFLoader().loadAsync(url);
  const box = new THREE.Box3().setFromObject(scene), middle = box.getCenter(new THREE.Vector3());
  scene.position.set(-middle.x, -box.min.y, -middle.z);
  const glass = new THREE.MeshStandardMaterial({ color: '#1b2a33', roughness: 0.03, metalness: 0.7, transparent: true, opacity: 0.36, depthWrite: false });
  scene.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = o.material.name !== 'Glass'; o.receiveShadow = false;
    // Glass that bends light costs a second picture of the whole scene; tinted glass does not.
    if (o.material.transmission > 0) { const clear = glass.clone(); clear.name = o.material.name; o.material = clear; }
  });
  // Sharp at glancing angles, as the model was made to be seen.
  keepQuality(THREE, { capabilities: { getMaxAnisotropy: () => 8 } }, scene);
  return {
    credit: CAR_CREDIT,
    make(colour) {
      const car = new THREE.Group(), body = scene.clone(true); car.add(body); car.updateMatrixWorld(true);
      if (colour) {
        const painted = new Map();
        body.traverse((o) => {
          if (!o.isMesh || !/^Paint/.test(o.material.name)) return;
          if (!painted.has(o.material)) { const m = o.material.clone(); m.color.set(colour); if (/2/.test(m.name)) m.color.multiplyScalar(0.35); painted.set(o.material, m); }
          o.material = painted.get(o.material);
        });
      }
      const wheels = [], fronts = [];
      for (const side of ['FrontL', 'FrontR', 'RearL', 'RearR']) {
        const whole = body.getObjectByName(`Wheel${side}`);
        if (!whole) continue;
        // Pivots at the wheel's own middle: one to steer, one inside it to roll, with the brake pad left still.
        const centre = new THREE.Box3().setFromObject(whole).getCenter(new THREE.Vector3());
        const steer = new THREE.Group(), spin = new THREE.Group(); steer.position.copy(car.worldToLocal(centre)); steer.add(spin); car.add(steer); car.updateMatrixWorld(true);
        for (const part of [...whole.children]) (/BrakePad/.test(part.name) ? steer : spin).attach(part);
        if (whole.isMesh) spin.attach(whole);
        wheels.push(spin); if (side.startsWith('Front')) fronts.push(steer);
      }
      car.userData = { wheels, fronts, roll(distance, turn = 0) { for (const w of wheels) w.rotation.x += distance / 0.36; for (const f of fronts) f.rotation.y = turn; } };
      return car;
    },
  };
}

export { realCar, havenModel, findModels, scannedSurface, CAR_CREDIT };
