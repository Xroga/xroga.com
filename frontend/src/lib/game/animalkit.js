/*
 * Xroga's animal kit: living animals with fur, feathers or scales, their own gaits and actions.
 * animalLibrary(THREE) is threejs-procedural-animals (MIT), put above this code by scripts/xroga/vendor-animals.mjs,
 * which writes the library a build receives.
 */
/* global animalLibrary */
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
  async function create(kind, options = {}) {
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
