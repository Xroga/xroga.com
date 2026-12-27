/**
 * Realistic people: the 117 rigged avatars of Microsoft Rocketbox (MIT, https://github.com/microsoft/Microsoft-Rocketbox)
 * with their recorded movements. Xroga's own loader; the files are fetched when a person is asked for, never packed in.
 * Eleven of them are served by Xroga as small web files (frontend/public/game-assets/people); the rest come from the
 * library itself. three.js and its FBX and TGA loaders are handed in.
 */

import { actor } from './actors.js';
import { garageBase } from './garage.js';

const ROCKETBOX = 'https://raw.githubusercontent.com/microsoft/Microsoft-Rocketbox/master/Assets/';
const KINDS = { Male_Adult: 20, Female_Adult: 20, Business_Male: 7, Business_Female: 4, Military_Male: 6, Military_Female: 2, Police_Male: 7, Police_Female: 1, Medical_Male: 5, Medical_Female: 3, Fire_Male: 7, Fire_Female: 3, Construction_Male: 8, Construction_Female: 1, Pilot_Male: 3, Pilot_Female: 2, Sports_Male: 4, Sports_Female: 2, Male_Child: 2, Female_Child: 2, Female_Party: 2, Chef_Female: 1, Delivery_Male: 1, Gardener_Male: 1, Security_Male: 1, Security_Female: 1, Wood_Male: 1 };

/* [folder, file without the m_ or f_ in front]. "static" stays on the spot; "xy" walks, and its travel is taken out. */
const MOTIONS = { idle: ['static', 'idle_neutral_01'], walk: ['xy', 'walk_neutral'], run: ['xy', 'run_neutral'], wave: ['static', 'wave_01'], cheer: ['static', 'cheer_01'] };

/* The people and movements served by Xroga, listed with their source in game-assets/people/people.json. */
const HOSTED_PEOPLE = ['Male_Adult_01', 'Male_Adult_03', 'Male_Adult_08', 'Female_Adult_01', 'Female_Adult_02', 'Female_Adult_05', 'Business_Male_01', 'Sports_Male_01', 'Sports_Male_02', 'Sports_Female_01', 'Sports_Female_02'];

/** The hosted file that serves this request, or null when it must come from the library: another person or movement, pictures finer than 1024, or the caller's own base. */
function hostedPerson(who, moves = ['idle', 'walk', 'run'], { base, size = 1024 } = {}) {
  if (base !== undefined || size > 1024 || !HOSTED_PEOPLE.includes(who) || !moves.every((name) => Object.hasOwn(MOTIONS, name))) return null;
  // Beside the car files, so a downloaded game finds both on Xroga.
  return `${garageBase().replace(/cars\/$/, 'people/')}${who}.glb`;
}

/*
 * The compressed file keeps its points as small whole numbers and hides their size in the skeleton. Code that works on the
 * body itself (the fighters' clothes) needs them as FBXLoader gives them: each point times the mesh is where it stands.
 */
function unpack(THREE, mesh, detail) {
  mesh.updateWorldMatrix(true, false);
  const { skeleton, geometry } = mesh, bind = mesh.bindMatrix.clone(), stands = mesh.matrixWorld.clone();
  const whole = new THREE.Matrix4().multiplyMatrices(skeleton.bones[0].matrixWorld, skeleton.boneInverses[0]).multiply(bind);
  const move = stands.clone().invert().multiply(whole), turn = new THREE.Matrix3().getNormalMatrix(move), v = new THREE.Vector3();
  for (const [name, at] of [['position', (p) => p.applyMatrix4(move)], ['normal', (p) => p.applyMatrix3(turn).normalize()]]) {
    const old = geometry.getAttribute(name), values = new Float32Array(old.count * 3);
    for (let i = 0; i < old.count; i += 1) at(v.fromBufferAttribute(old, i)).toArray(values, i * 3);
    geometry.setAttribute(name, new THREE.BufferAttribute(values, 3));
  }
  const back = bind.multiply(whole.invert());
  geometry.boundingBox = null; geometry.boundingSphere = null;
  mesh.bind(new THREE.Skeleton(skeleton.bones, skeleton.boneInverses.map((m) => m.clone().multiply(back))), stands);
  // The pictures of a .glb read top down, so the relief's up is turned back here, for any material that borrows it.
  if (detail && geometry.index && geometry.getAttribute('uv')) {
    geometry.computeTangents();
    const tangent = geometry.getAttribute('tangent');
    for (let i = 0; i < tangent.count; i += 1) tangent.setW(i, -tangent.getW(i));
  }
}

/* The hosted file made to be what FBXLoader gives for the same person: the same materials and light, centimetres, the same bone names. */
async function hostedModel(THREE, loaders, url, moves, { detail, size, onProgress }) {
  const GLTFLoader = loaders?.GLTFLoader || (await import(/* @vite-ignore */ /* webpackIgnore: true */ 'https://cdn.jsdelivr.net/npm/three@0.182.0/examples/jsm/loaders/GLTFLoader.js')).GLTFLoader;
  const { MeshoptDecoder } = await import(/* @vite-ignore */ /* webpackIgnore: true */ 'https://cdn.jsdelivr.net/npm/three@0.182.0/examples/jsm/libs/meshopt_decoder.module.js');
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf = await loader.loadAsync(url, (event) => { if (event.total) onProgress?.(Math.min(0.99, event.loaded / event.total)); });
  const model = gltf.scene, made = new Map(), smaller = new Map();
  const fit = async (texture) => {
    const image = texture?.image;
    if (!image || !(image.width > size) || typeof createImageBitmap !== 'function') return texture;
    if (!smaller.has(texture)) smaller.set(texture, createImageBitmap(image, { resizeWidth: size, resizeHeight: Math.round((image.height * size) / image.width), premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).then((small) => { texture.image = small; texture.needsUpdate = true; image.close?.(); return texture; }));
    return smaller.get(texture);
  };
  const meshes = []; model.traverse((node) => { if (node.isMesh) meshes.push(node); });
  for (const node of meshes) {
    const old = node.material;
    if (!made.has(old)) {
      const material = new THREE.MeshPhongMaterial({ name: old.name, map: await fit(old.map), normalMap: detail ? await fit(old.normalMap) : null, specular: 0x000000, shininess: 8 });
      // Hair and lashes are cut out of their picture, by its see-through part and its green as the library's own files do.
      if (/opacity/i.test(old.name)) {
        const green = material.map.clone(); green.colorSpace = THREE.NoColorSpace; green.needsUpdate = true;
        Object.assign(material, { alphaMap: green, transparent: true, alphaTest: 0.35, depthWrite: true, side: THREE.DoubleSide });
      }
      made.set(old, material); old.dispose();
    }
    node.material = made.get(old);
    if (node.isSkinnedMesh) unpack(THREE, node, detail && Boolean(node.material.normalMap));
  }
  // FBXLoader puts the file's surrounding light inside each person; games are lit with it.
  model.add(new THREE.AmbientLight(0x808080, 1));
  model.updateMatrixWorld(true);
  const clips = moves.map((name) => { const clip = gltf.animations.find((c) => c.name === name)?.clone(); if (clip) onTheSpot(clip); return clip; });
  onProgress?.(1);
  return { model, clips };
}

/** Where one person's files are: rocketboxFiles('Military_Male_01'). Throws on a name that is not in the library. */
function rocketboxFiles(who = 'Male_Adult_01', base = ROCKETBOX) {
  const match = /^([A-Za-z]+_[A-Za-z]+)_(\d\d)$/.exec(who), many = match && KINDS[match[1]];
  if (!many || Number(match[2]) < 1 || Number(match[2]) > many) throw new Error(`No person called ${who}. Kinds and how many: ${Object.entries(KINDS).map(([kind, n]) => `${kind}_01..${String(n).padStart(2, '0')}`).join(', ')}`);
  const group = /_Adult_/.test(who) ? 'Adults' : /_Child_/.test(who) ? 'Children' : 'Professions';
  const sex = /(^|_)Female(_|$)/.test(who) ? 'f' : 'm';
  return {
    model: `${base}Avatars/${group}/${who}/Export/${who}.fbx`, textures: `${base}Avatars/${group}/${who}/Textures/`,
    motion: (name, folder) => `${base}Animations/all_animations_max_motextr_${folder || MOTIONS[name]?.[0] || 'static'}/${sex}_${MOTIONS[name]?.[1] || name}.max.fbx`,
  };
}

/** A recorded movement made to play on the spot: the hips keep their rise and fall and lose their travel. */
function onTheSpot(clip) {
  for (const track of clip.tracks) {
    if (!/(^|\/)Bip01\.position$/.test(track.name)) continue;
    const v = track.values;
    // The library's figures stand along z in their own files, so the two flat axes are the ones that drift.
    const spread = [0, 1, 2].map((axis) => { let low = Infinity, high = -Infinity; for (let i = axis; i < v.length; i += 3) { low = Math.min(low, v[i]); high = Math.max(high, v[i]); } return high - low; });
    const rise = spread.indexOf(Math.min(...spread));
    // How far one turn of the movement travels, so whoever plays it can match its steps to the ground.
    clip.travel = Math.hypot(...[0, 1, 2].filter((axis) => axis !== rise).map((axis) => v[v.length - 3 + axis] - v[axis]));
    for (let i = 0; i < v.length; i += 3) for (let axis = 0; axis < 3; axis += 1) if (axis !== rise) v[i + axis] = v[axis];
  }
  return clip;
}

/** A texture no larger than the graphics card needs (the library's are 2048 wide): halved in place, pixel by pixel. */
function shrink(texture, limit) {
  let { data, width, height } = texture.image || {};
  while (data && width > limit && width % 2 === 0 && height % 2 === 0) {
    const small = new Uint8Array(data.length / 4), line = width * 4;
    for (let y = 0, out = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) {
      const at = y * line + x * 4;
      for (let k = 0; k < 4; k += 1, out += 1) small[out] = (data[at + k] + data[at + k + 4] + data[at + k + line] + data[at + k + line + 4]) >> 2;
    }
    data = small; width /= 2; height /= 2;
    texture.image = { data, width, height }; texture.needsUpdate = true;
  }
}

/* The person straight from the library: FBX and TGA files. */
async function libraryModel(THREE, { FBXLoader, TGALoader }, who, { moves, detail, size, base, onProgress }) {
  const files = rocketboxFiles(who, base), manager = new THREE.LoadingManager();
  const tga = new TGALoader(manager);
  // Fine pictures are left out unless asked for: an empty one stands in, so nothing is fetched.
  const skipped = (url) => /_specular|_wrinkle/i.test(url) || (!detail && /_normal\.tga$/i.test(url));
  manager.addHandler(/\.tga$/i, { setPath(path) { tga.setPath(path); return this; }, load: (url, done, progress, fail) => (skipped(url) ? new THREE.Texture() : tga.load(url, (t) => { shrink(t, size); done?.(t); }, progress, fail)) });
  // Every picture is waited for: a person shown before them would be black.
  let pictures = () => {}; const loaded = new Promise((done) => { pictures = done; manager.onLoad = done; }), loader = new FBXLoader(manager);
  loader.setResourcePath(files.textures);
  let count = 0; const tell = () => onProgress?.((count += 1) / (moves.length + 1));
  const [model, ...clips] = await Promise.all([
    loader.loadAsync(files.model).then((m) => { tell(); return m; }),
    ...moves.map((name) => new FBXLoader().loadAsync(files.motion(name)).then((m) => { tell(); const clip = onTheSpot(m.animations[0]); clip.name = name; clip.tracks = clip.tracks.filter((t) => !t.name.startsWith('MotionExtractionHelper')); return clip; }, () => { tell(); return null; })),
  ]);
  const late = setTimeout(pictures, 240000);
  await loaded; clearTimeout(late);
  model.traverse((node) => {
    if (!node.isMesh) return;
    for (const material of [].concat(node.material)) {
      material.specularMap = null;
      if (!detail) material.normalMap = null;
      if (material.map) material.map.colorSpace = THREE.SRGBColorSpace;
      // Hair and lashes are cut out of their picture.
      if (/opacity/i.test(material.name)) { material.transparent = true; material.alphaTest = 0.35; material.depthWrite = true; material.side = THREE.DoubleSide; }
      material.vertexColors = false; material.color?.set('#ffffff'); material.shininess = 8; material.needsUpdate = true;
    }
  });
  return { model, clips };
}

/**
 * A real person as an actor(): const hero = await human(THREE, { FBXLoader, TGALoader }, 'Female_Adult_03',
 * { high: 1.75, moves: ['idle', 'walk', 'run'], detail: false }). The same calls as actor(): hero.root, hero.move({ speed,
 * turn }, dt), hero.act('wave'), hero.at(seconds, 'walk'), hold(THREE, hero, 'rifle'). moves may name any movement file
 * without its m_ or f_, such as 'sit_chair_breathe_01'. detail also uses the fine surface pictures. The people in
 * HOSTED_PEOPLE with idle, walk, run, wave and cheer come from Xroga at about 2 MB each; anyone or anything else is 25
 * to 55 MB from the library (about twice that with detail), so say so on a loading screen and reuse people; for a
 * shipped app copy those files to its own hosting and pass base.
 */
async function human(THREE, loaders, who = 'Male_Adult_01', { high = 1.75, moves = ['idle', 'walk', 'run'], detail = false, size = 1024, base, onProgress, make = actor, ...more } = {}) {
  const url = hostedPerson(who, moves, { base, size });
  // A hosted file that cannot be had is no loss: the library still has the person.
  const hosted = url ? await hostedModel(THREE, loaders, url, moves, { detail, size, onProgress }).catch(() => null) : null;
  const { model, clips } = hosted || await libraryModel(THREE, loaders, who, { moves, detail, size, base, onProgress });
  const got = clips.filter(Boolean), size_ = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).y || 1;
  // The speed at which each recorded walk and run really covers ground, at this person's height.
  const pace = (name) => { const clip = got.find((c) => c.name === name), hips = model.getObjectByName('Bip01'); if (!clip?.travel || !hips) return undefined; model.updateMatrixWorld(true); return (clip.travel * hips.parent.getWorldScale(new THREE.Vector3()).x * (high / size_)) / clip.duration; };
  const speeds = { walkSpeed: pace('walk'), runSpeed: pace('run') };
  for (const key of Object.keys(speeds)) if (!(speeds[key] > 0.3 && speeds[key] < 12)) delete speeds[key];
  const person = make(THREE, { scene: model, animations: got }, { high, ...speeds, ...more });
  /* Another of the same person, sharing the shapes and pictures: copy(clone) with clone from three/addons/utils/SkeletonUtils.js. */
  person.copy = (clone) => make(THREE, { scene: clone(model), animations: got }, { high, ...speeds, ...more });
  person.pace = speeds;
  let hand; model.traverse((node) => { if (!hand && /R[_ ]Hand$/i.test(node.name)) hand = node; });
  person.parts.rightHand = hand || person.parts.rightHand;
  person.who = who;
  return person;
}

// Which file would serve a request, for whoever wants to say how long a person will take.
human.hosted = hostedPerson;

export { human, onTheSpot, rocketboxFiles };
