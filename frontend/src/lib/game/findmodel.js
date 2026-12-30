/**
 * A model asked for by words, from a free source, kept on the person's computer by the Workspace (lib/models). The game
 * runs sealed, so it asks the Workspace and gets the file's bytes back. Outside the Workspace (a published copy), or when
 * no source can deliver, the answer is null and the game uses something else.
 *
 * const shark = await findModel(THREE, { GLTFLoader, MeshoptDecoder }, 'great white shark');
 * if (shark) { scene.add(shark.object); shark.play('walk'); } each frame shark?.update(dt).
 */
import { animalMove } from './animals.js';

let modelAsked = 0;

function askForModel(words, detail, still, wait) {
  if (typeof window !== 'object' || window.parent === window) return Promise.resolve(null);
  const id = ++modelAsked;
  return new Promise((done) => {
    const end = (value) => { removeEventListener('message', heard); clearTimeout(timer); done(value); };
    const heard = (event) => {
      if (event.source !== window.parent || event.data?.xrogaModelReply !== id) return;
      if (!event.data.ok) console.info('findModel: ' + words + ': ' + event.data.why);
      end(event.data.ok ? event.data : null);
    };
    const timer = setTimeout(() => end(null), wait);
    addEventListener('message', heard);
    window.parent.postMessage({ xrogaModel: id, words, detail, still }, '*');
  });
}

/* A licence that asks for the maker's name gets a line on the page. */
function modelNotice(doc, text) {
  if (!text || !doc?.body || [...doc.querySelectorAll('[data-xroga-credit]')].some((line) => line.textContent === text)) return;
  const line = doc.createElement('div');
  line.dataset.xrogaCredit = '1'; line.textContent = text;
  line.style.cssText = 'position:fixed;right:6px;bottom:' + (4 + 13 * doc.querySelectorAll('[data-xroga-credit]').length) + 'px;z-index:60;font:10px/1.3 sans-serif;color:#fff;opacity:.55;text-shadow:0 1px 2px #000';
  doc.body.appendChild(line);
}

async function findModel(THREE, loaders, words, { size, height, detail = 'full', still = false, move = 'idle', wait = 180000 } = {}) {
  const GLTFLoader = loaders?.GLTFLoader || loaders;
  const got = await askForModel(String(words), detail, still, wait);
  if (!got) return null;
  let gltf;
  try {
    const loader = new GLTFLoader();
    if (loaders?.MeshoptDecoder) loader.setMeshoptDecoder(loaders.MeshoptDecoder);
    gltf = await loader.parseAsync(got.bytes, '');
  } catch (error) { console.info('findModel: ' + words + ' could not be read', error); return null; }
  const model = gltf.scene, bones = {};
  model.traverse((o) => {
    if (o.isBone) bones[o.name] = o;
    if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; if (o.material?.map) o.material.map.anisotropy = 8; }
  });
  const object = new THREE.Group(); object.name = got.name; object.add(model);
  const mixer = new THREE.AnimationMixer(model), names = gltf.animations.map((c) => c.name);
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model, true), span = box.getSize(new THREE.Vector3()), middle = box.getCenter(new THREE.Vector3());
  const k = height ? height / (span.y || 1) : (size || got.metres || Math.max(span.x, span.y, span.z)) / (Math.max(span.x, span.y, span.z) || 1);
  const stand = new THREE.Group(); stand.scale.setScalar(k);
  model.position.sub(new THREE.Vector3(middle.x, box.min.y, middle.z));
  stand.add(model); object.add(stand);
  let now = null;
  const me = {
    object, model, mixer, bones, names, name: got.name, source: got.source, credit: got.credit,
    get playing() { return now?.name; },
    play(wanted, { fade = 0.25, speed = 1, once = false } = {}) {
      const name = animalMove(names, wanted);
      if (!name) return false;
      const action = mixer.clipAction(gltf.animations.find((c) => c.name === name));
      if (now?.name === name && !once) { action.timeScale = speed; return true; }
      action.reset(); action.timeScale = speed; action.clampWhenFinished = once;
      action.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
      action.play();
      if (now && now.action !== action) action.crossFadeFrom(now.action, fade, false);
      now = { name, action };
      return true;
    },
    update(dt) { mixer.update(dt); },
  };
  me.play(move);
  mixer.update(0);
  if (typeof document === 'object') modelNotice(document, got.credit);
  return me;
}

export { findModel };
