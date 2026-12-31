/*
 * Xroga's animal kit: living animals with fur, feathers or scales, their own gaits and actions.
 * animalLibrary(THREE) is threejs-procedural-animals (MIT), put above this code by scripts/xroga/vendor-animals.mjs,
 * which writes the library a build receives.
 */
/* global animalLibrary */
/* A game may keep its own notes on an animal under any name. The library's read-only readings give way to what the game
 * assigns, so wolf.state = 'chase' works instead of stopping the whole game (seen live 2026-12-31). */
function openToGame(animal) {
  for (let proto = Object.getPrototypeOf(animal); proto && proto !== Object.prototype; proto = Object.getPrototypeOf(proto)) {
    for (const [name, { get, set }] of Object.entries(Object.getOwnPropertyDescriptors(proto))) {
      if (!get || set || Object.hasOwn(animal, name)) continue;
      let kept, given = false;
      Object.defineProperty(animal, name, { configurable: true, get: () => (given ? kept : get.call(animal)), set: (value) => { kept = value; given = true; } });
    }
  }
  return animal;
}

/* The library walks an animal by itself and leaves animal.object at the origin, but games are written the three.js way:
 * they set object.position and read it back. Both work: what the game writes is where the animal goes (from then on,
 * until it is asked to moveTo somewhere), and what the game reads is where the animal is. Seen live 2026-12-31. */
function driveable(animal) {
  const { object, motion } = animal, update = animal.update.bind(animal), play = animal.play.bind(animal), moveTo = animal.moveTo.bind(animal);
  const last = object.position.clone();
  let lastYaw = 0, frames = 0, driven = false;
  // The body is already placed in the world by its bones: the object's own place is only the game's note of it.
  if (object.matrix) {
    object.updateMatrix = () => {
      const { x, y, z } = object.scale, at = motion.pos;
      object.matrix.makeScale(x, y, z).setPosition(at.x * (1 - x), at.y * (1 - y), at.z * (1 - z));
      object.matrixWorldNeedsUpdate = true;
    };
  }
  animal.moveTo = (...args) => { driven = false; motion.input.follow = null; moveTo(...args); return animal; };
  animal.play = (...args) => play(...args).catch(() => 'refused');
  animal.update = (dt, ...rest) => {
    const put = object.position, moved = put.distanceTo(last) > 1e-4, turned = Math.abs(object.rotation.y - lastYaw) > 1e-4;
    const heading = turned || driven ? object.rotation.y : motion.heading;
    if ((moved || turned) && (frames === 0 || put.distanceTo(last) > 4)) motion.reset(put.clone(), heading);
    else if (moved && !driven) driven = true;
    if (driven) animal.follow(put, moved && dt > 0 && put.distanceTo(last) <= 4 ? put.clone().sub(last).divideScalar(dt) : put.clone().set(0, 0, 0), { heading });
    update(dt, ...rest);
    frames += 1;
    object.position.copy(motion.pos);
    object.rotation.set(0, motion.heading, 0);
    last.copy(object.position);
    lastYaw = object.rotation.y;
    return animal;
  };
  return animal;
}

/* Fur is drawn as whole copies of the body, one per layer, so its cost is the layers times the triangles: a horse at
 * full detail is ten million. Far off the layers are thinner than a pixel. share: how much of the screen's height the
 * animal fills; ease: 1, or less on a machine that cannot keep up. Seen live 2026-12-31 (four frames a second). */
function furLayers(full, share, ease) {
  if (!full) return 0;
  return Math.max(4, Math.round(full * Math.min(1, share * (0.7 + 1.2 * share)) * ease));
}

let furEase = 1, frameAt = 0, frameTime = 1 / 60, easedAt = 0;
function sparingFur(THREE, animal) {
  const { render } = animal, base = render?.base;
  if (!base || !render.quality?.shells) return animal;
  let built = render.quality, set = built.shells;
  const size = (base.geometry.boundingSphere || (base.geometry.computeBoundingSphere(), base.geometry.boundingSphere))?.radius || 1;
  const eye = new THREE.Vector3(), setQuality = animal.setQuality.bind(animal), before = base.onBeforeRender;
  animal.setQuality = (name) => { setQuality(name); built = render.quality; set = built.shells; return animal; };
  base.onBeforeRender = function (renderer, scene, camera, ...rest) {
    before?.call(this, renderer, scene, camera, ...rest);
    if (!camera.isPerspectiveCamera) return;
    const now = performance.now();
    if (now - frameAt > 4) { frameTime += (Math.min(0.25, (now - frameAt) / 1000) - frameTime) * 0.05; frameAt = now; }
    if (now - easedAt > 1500) { easedAt = now; furEase = Math.max(0.35, Math.min(1, furEase * (frameTime > 1 / 34 ? 0.75 : frameTime < 1 / 52 ? 1.15 : 1))); }
    const away = camera.getWorldPosition(eye).distanceTo(animal.motion.pos);
    const share = size / Math.max(0.01, away * Math.tan((camera.fov * Math.PI) / 360) / (camera.zoom || 1));
    const layers = furLayers(built.shells, share, furEase);
    if (Math.abs(layers - set) < 2 && layers !== built.shells) return;
    if (layers === set) return;
    set = layers;
    render.quality = { ...built, shells: layers, fins: built.fins && layers >= 10 };
    render.setCoverings(true);
  };
  return animal;
}

function animalKit(THREE, { threeUrl } = {}) {
  const library = animalLibrary(THREE);
  // The bodies are built off the main thread, so the game keeps drawing: the worker is this same library.
  function threeAddress() {
    if (threeUrl) return new URL(threeUrl, document.baseURI).href;
    try {
      const map = document.querySelector('script[type="importmap"]');
      const found = map && JSON.parse(map.textContent).imports.three;
      return found ? new URL(found, document.baseURI).href : null;
    } catch { return null; }
  }
  const address = threeAddress();
  let workers = Boolean(address) && typeof Worker !== 'undefined', source = null;
  const startWorker = () => {
    source ||= URL.createObjectURL(new Blob([`import * as THREE from ${JSON.stringify(address)};\n${animalLibrary.toString()}\nanimalLibrary(THREE).startWorker();`], { type: 'text/javascript' }));
    return new Worker(source, { type: 'module' });
  };
  const own = new Set();
  /* kind: a name from animals.species. Options: seed, quality hero|high|medium|low|crowd, variant, sex, age, ground, water, position, heading. */
  // The library's own coats and shapes are the default; fur and shape change them only when a game asks.
  async function create(kind, { fur, shape, ...options } = {}) {
    const made = shape ? { ...options, overrides: { ...options.overrides, shape } } : options;
    const animal = openToGame(await build(kind, made));
    driveable(animal);
    sparingFur(THREE, animal);
    animal.mount = (rider) => seatRider(THREE, animal.attachments?.seat || animal.attachments?.back, rider);
    const length = fur?.length ?? 1;
    animal.object.traverse((part) => {
      const u = part.material?.uniforms;
      if (!u?.uFurScale) return;
      u.uFurScale.value *= length;
      u.uClumpDensity.value *= fur?.clumps ?? 1;
      u.uStrandDensity.value *= fur?.strands ?? 1;
    });
    return animal;
  }
  async function build(kind, options) {
    const known = library.listSpecies();
    if (!known.includes(kind)) throw new Error(`No animal called "${kind}". The animals here are: ${known.join(', ')}.`);
    if (workers && !own.has(kind) && options.worker !== false) {
      try { return await library.createAnimal(kind, { ...options, worker: startWorker }); } catch { workers = false; }
    }
    return library.createAnimal(kind, { ...options, worker: false });
  }
  return {
    species: library.listSpecies(),
    create,
    /* A new species module of the library's own format (rig, sculpt, coat, motion). */
    register(module) { library.registerSpecies(module); own.add(module.id); },
    clear() { library.clearBuildCache(); },
  };
}

export { animalKit };
