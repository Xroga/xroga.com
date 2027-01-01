/**
 * Real animals: artist-made, rigged and animated models by Animal Animator (https://sketchfab.com/animalanimator),
 * CC BY 4.0, served by Xroga as small web files (frontend/public/game-assets/animals, listed in animals.json with each
 * model's page). The licence asks that the author is named wherever the models are shown, so a small line is put on
 * the page with the first animal. Xroga's own loader; the files are fetched when an animal is asked for.
 *
 * const lion = await realAnimal(THREE, { GLTFLoader, MeshoptDecoder }, 'lion');
 * scene.add(lion.object); lion.play('walk'); each frame lion.update(dt).
 */
import { garageBase } from './garage.js';
import { seatRider } from './mount.js';

/* Longest side in metres when walking or swimming, and the turn that makes a model built along x face +z. */
const ALONG_X = -Math.PI / 2;
const ANIMAL_KINDS = {
  lion: [2.8], tiger: [3], wolf: [1.8], hyena: [1.7, ALONG_X], fennec: [0.65], cat: [0.75], panda: [1.8], chimpanzee: [1.3],
  horse: [2.5], giraffe: [5], elephant: [6.5], crocodile: [4.5], snake: [2.6, ALONG_X], trex: [12], pteranodon: [5],
  pliosaur: [10], shark: [5], whale: [24, -ALONG_X], hummingbird: [0.12, ALONG_X], butterfly: [0.1, ALONG_X], dragonfly: [0.09, ALONG_X], beetle: [0.03],
};

const ANIMAL_CREDIT = 'Animal models: Animal Animator (sketchfab.com/animalanimator), CC BY 4.0';

/* What a plain word means among the clips' own names, best first. */
const ANIMAL_MOVES = {
  idle: [/idle(?!.*perch)/i, /idle/i, /rest|breath|bask|drift|hover/i, /chew|ruminat/i, /swim_?cruise|glide|swim/i],
  walk: [/walk(?!.*bipedal)/i, /walk/i, /swim_?cruise|cruise|swim_slow|move_slow/i, /forward_flight|flight|fly|swim|glide/i, /trot/i],
  run: [/gallop|run/i, /swim_?fast|move_fast/i, /trot/i, /flight_realspeed|forward_flight|flap|flight|fly|swim/i],
  trot: [/trot/i, /walk/i],
  swim: [/swim_?cruise|swim_slow|swim/i, /cruise/i],
  fly: [/forward_flight|flight_forward|flapping|flight_loop|07_fly|^fly/i, /flight|fly|hover/i],
  glide: [/soar|glide/i, /flight|fly/i],
  attack: [/attack|bite|strike|pounce|lunge/i, /kick|threat|hunt/i],
  roar: [/roar|howl/i, /threat|snarl|hiss|hoot|gape|display/i],
  eat: [/eat|feed|chew|ruminat|bamboo|flower/i],
  jump: [/leap|jump|breach|takeoff|take_off/i, /pounce/i],
  land: [/land/i],
  sleep: [/sleep|lie|rest/i, /sit|perch/i],
  sit: [/sit|perch|coiled/i],
};

/** The clip meant by a word: its own name, else what the word means for this animal, else null. */
function animalMove(names, wanted) {
  const word = String(wanted).toLowerCase();
  const own = names.find((n) => n.toLowerCase() === word);
  if (own) return own;
  for (const like of ANIMAL_MOVES[word] || []) { const found = names.find((n) => like.test(n)); if (found) return found; }
  return names.find((n) => n.toLowerCase().includes(word)) || null;
}

const animalsBase = () => garageBase().replace(/cars\/$/, 'animals/');
const animalsKept = new Map();

/* A second animal of a kind shares the first one's shape and pictures, with its own skeleton and materials. */
function copyRigged(THREE, source) {
  const copy = source.clone(true), twin = new Map(), from = [], to = [];
  source.traverse((o) => from.push(o)); copy.traverse((o) => to.push(o));
  from.forEach((o, i) => twin.set(o, to[i]));
  from.forEach((o, i) => {
    const mesh = to[i];
    if (o.isMesh) mesh.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
    if (o.isSkinnedMesh) mesh.bind(new THREE.Skeleton(o.skeleton.bones.map((b) => twin.get(b)), o.skeleton.boneInverses), o.bindMatrix);
  });
  return copy;
}

/* A licence condition, not decoration: the author's name stays on any page that shows the models. */
function animalNotice(doc) {
  if (!doc?.body || doc.getElementById('xroga-animal-credit')) return;
  const line = doc.createElement('a');
  line.id = 'xroga-animal-credit'; line.href = 'https://sketchfab.com/animalanimator'; line.target = '_blank'; line.rel = 'noopener';
  line.textContent = ANIMAL_CREDIT;
  line.style.cssText = 'position:fixed;left:6px;bottom:4px;z-index:60;font:10px/1.3 sans-serif;color:#fff;opacity:.55;text-shadow:0 1px 2px #000;text-decoration:none';
  doc.body.appendChild(line);
}

/* The top of the back above the middle of the spine, as an object that follows that bone. */
function backSeat(THREE, object, model, bones) {
  const spine = Object.keys(bones).filter((name) => /spine/i.test(name)).sort();
  const bone = bones[spine[Math.floor((spine.length - 1) / 2)]] || model;
  object.updateMatrixWorld(true);
  const at = bone.getWorldPosition(new THREE.Vector3()), box = new THREE.Box3().setFromObject(model, true);
  const down = new THREE.Raycaster(new THREE.Vector3(at.x, box.max.y + 1, at.z), new THREE.Vector3(0, -1, 0));
  const hit = down.intersectObject(model, true)[0];
  const seat = new THREE.Object3D();
  seat.name = 'seat';
  seat.position.set(at.x, hit ? hit.point.y : at.y, at.z);
  object.getWorldQuaternion(seat.quaternion);
  object.add(seat);
  seat.position.copy(object.worldToLocal(seat.position));
  seat.quaternion.identity();
  seat.updateWorldMatrix(true, false);
  bone.attach(seat);
  return seat;
}

async function realAnimal(THREE, loaders, kind = 'lion', { size, height, colour, move = 'idle', notice = true, base } = {}) {
  const found = ANIMAL_KINDS[kind];
  if (!found) throw new Error('realAnimal has ' + Object.keys(ANIMAL_KINDS).join(', ') + ', not ' + kind);
  const GLTFLoader = loaders?.GLTFLoader || loaders;
  if (!GLTFLoader || !loaders?.MeshoptDecoder) throw new Error('realAnimal needs { GLTFLoader, MeshoptDecoder } from three/addons');
  const url = (base || animalsBase()) + kind + '.glb';
  if (!animalsKept.has(url)) {
    const loader = new GLTFLoader(); loader.setMeshoptDecoder(loaders.MeshoptDecoder);
    animalsKept.set(url, loader.loadAsync(url).catch((e) => { animalsKept.delete(url); throw e; }));
  }
  const gltf = await animalsKept.get(url), model = copyRigged(THREE, gltf.scene), bones = {};
  model.traverse((o) => {
    if (o.isBone) bones[o.name] = o;
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true; o.frustumCulled = false;
    for (const m of [o.material].flat()) {
      if (colour) m.color?.multiply(new THREE.Color(colour));
      if (m.map) m.map.anisotropy = 8;
    }
  });
  const object = new THREE.Group(); object.name = kind; object.add(model);
  const mixer = new THREE.AnimationMixer(model), names = gltf.animations.map((c) => c.name), clip = (name) => gltf.animations.find((c) => c.name === name);
  // Sized as it moves: at rest a snake lies coiled and a bird's wings are folded.
  const going = animalMove(names, 'walk');
  if (going) mixer.clipAction(clip(going)).play();
  mixer.update(0);
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model, true), span = box.getSize(new THREE.Vector3()), middle = box.getCenter(new THREE.Vector3());
  const k = height ? height / (span.y || 1) : (size || found[0]) / (Math.max(span.x, span.y, span.z) || 1);
  const stand = new THREE.Group();
  stand.scale.setScalar(k); stand.rotation.y = found[1] || 0;
  model.position.sub(new THREE.Vector3(middle.x, box.min.y, middle.z));
  stand.add(model); object.add(stand);
  mixer.stopAllAction();
  let now = null;
  const me = {
    object, model, mixer, bones, names, kind, credit: ANIMAL_CREDIT,
    get playing() { return now?.name; },
    restart() { if (now) now.action.reset().play(); },
    load: () => Promise.resolve(),
    /** play('walk'); play('attack', { once: true, then: 'idle' }); speed makes it faster or slower. */
    async play(wanted, { fade = 0.25, once = false, then, speed = 1 } = {}) {
      const name = animalMove(names, wanted);
      if (!name) return false;
      if (now?.name === name && !once) { now.action.timeScale = speed; return true; }
      const action = mixer.clipAction(clip(name));
      action.reset(); action.enabled = true; action.timeScale = speed; action.clampWhenFinished = once;
      action.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
      action.play();
      if (now && now.action !== action) action.crossFadeFrom(now.action, fade, false);
      now = { name, action, then: once ? then : undefined };
      return true;
    },
    update(dt) { mixer.update(dt); },
    /* horse.mount(rider): the saddle is found on the animal's own back, and goes where its spine goes. */
    mount(rider) {
      if (!seat) seat = backSeat(THREE, object, model, bones);
      return seatRider(THREE, seat, rider);
    },
  };
  let seat = null;
  mixer.addEventListener('finished', (event) => { if (now && event.action === now.action && now.then) me.play(now.then); });
  await me.play(move);
  mixer.update(0);
  if (notice && typeof document === 'object') animalNotice(document);
  return me;
}

export { realAnimal, animalMove, ANIMAL_KINDS, ANIMAL_CREDIT };
