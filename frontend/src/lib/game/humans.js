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

/*
 * A cast chosen across the whole library, so two games, or two characters in one, are not the same faces.
 * castPeople(6, { roles: ['police', 'business'], sex: 'female', seed: 'my story', not: ['Police_Female_01'] })
 * gives six different names for human(). The same seed gives the same cast; with no seed the page's title is used.
 * roles are the library's kinds ('adult', 'military', 'medical', 'child' ...); with none, grown people of every kind
 * except swimwear and children. Asking for more than there are starts the list again.
 */
function castPeople(count = 1, { roles, sex, seed, not = [] } = {}) {
  const wanted = roles && [].concat(roles).map((role) => String(role).toLowerCase());
  let pool = Object.entries(KINDS).flatMap(([kind, many]) => {
    const words = kind.toLowerCase().split('_'), role = words.find((word) => word !== 'male' && word !== 'female');
    const fits = wanted ? wanted.includes(role) : role !== 'sports' && role !== 'child';
    return fits && (!sex || words.includes(String(sex).toLowerCase())) ? Array.from({ length: many }, (_, i) => `${kind}_${String(i + 1).padStart(2, '0')}`) : [];
  }).filter((who) => !not.includes(who));
  if (!pool.length) throw new Error(`Nobody in the library is ${[sex, ...(wanted || [])].filter(Boolean).join(' ')}. Kinds: ${Object.keys(KINDS).join(', ')}`);
  let state = 2166136261;
  for (const letter of String(seed ?? globalThis.document?.title ?? 'cast')) state = Math.imul(state ^ letter.charCodeAt(0), 16777619) >>> 0;
  const next = () => { state = (state + 0x6d2b79f5) >>> 0; let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  for (let i = pool.length - 1; i > 0; i -= 1) { const j = Math.floor(next() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  return Array.from({ length: Math.max(0, count) }, (_, i) => pool[i % pool.length]);
}

/*
 * The library's flat materials made physical: skin, cloth and hair each catch light their own way, and the lamp the
 * files carry inside each person goes (several people would otherwise flood a scene and flatten everyone in it). The
 * scene's lights and environment then shape the person.
 */
function physicalLook(THREE, model) {
  const lamps = [], made = new Map();
  model.traverse((node) => { if (node.isLight) lamps.push(node); });
  for (const lamp of lamps) lamp.parent.remove(lamp);
  const better = (old) => {
    if (!made.has(old)) {
      const hair = /opacity/i.test(old.name), head = /head/i.test(old.name);
      const material = new THREE.MeshPhysicalMaterial({ name: old.name, transparent: old.transparent, alphaTest: old.alphaTest, depthWrite: old.depthWrite, side: old.side, roughness: hair ? 0.5 : head ? 0.52 : 0.82, specularIntensity: head ? 0.6 : 0.4 });
      for (const map of ['map', 'normalMap', 'alphaMap']) if (old[map]) material[map] = old[map];
      if (!hair && !head) { material.sheen = 0.4; material.sheenRoughness = 0.8; }
      if (material.map) material.map.anisotropy = 8;
      made.set(old, material); old.dispose();
    }
    return made.get(old);
  };
  model.traverse((node) => {
    if (!node.isMesh) return;
    node.material = Array.isArray(node.material) ? node.material.map(better) : better(node.material);
    node.castShadow = true; node.receiveShadow = true;
  });
  return model;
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
 * { high: 1.75, moves: ['idle', 'walk', 'run'], detail: true }). The same calls as actor(): hero.root, hero.move({ speed,
 * turn }, dt), hero.act('wave'), hero.at(seconds, 'walk'), hold(THREE, hero, 'rifle'). moves may name any movement file
 * without its m_ or f_, such as 'sit_chair_breathe_01'. detail also uses the fine surface pictures. The people in
 * HOSTED_PEOPLE with idle, walk, run, wave and cheer come from Xroga at about 2 MB each; anyone or anything else is 25
 * to 55 MB from the library (about twice that with detail), so say so on a loading screen and reuse people; for a
 * shipped app copy those files to its own hosting and pass base.
 */
async function human(THREE, loaders, who = 'Male_Adult_01', { high = 1.75, moves = ['idle', 'walk', 'run'], detail, size = 1024, base, onProgress, make = actor, look = 'real', ...more } = {}) {
  const url = hostedPerson(who, moves, { base, size });
  // Fine surface pictures are free in a hosted file; from the library they double the download, so they are asked for.
  detail ??= Boolean(url) && look === 'real';
  // A hosted file that cannot be had is no loss: the library still has the person.
  const hosted = url ? await hostedModel(THREE, loaders, url, moves, { detail, size, onProgress }).catch(() => null) : null;
  const { model, clips } = hosted || await libraryModel(THREE, loaders, who, { moves, detail, size, base, onProgress });
  if (look === 'real') physicalLook(THREE, model);
  const got = clips.filter(Boolean), size_ = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3()).y || 1;
  // The speed at which each recorded walk and run really covers ground, at this person's height.
  const pace = (name) => { const clip = got.find((c) => c.name === name), hips = model.getObjectByName('Bip01'); if (!clip?.travel || !hips) return undefined; model.updateMatrixWorld(true); return (clip.travel * hips.parent.getWorldScale(new THREE.Vector3()).x * (high / size_)) / clip.duration; };
  const speeds = { walkSpeed: pace('walk'), runSpeed: pace('run') };
  for (const key of Object.keys(speeds)) if (!(speeds[key] > 0.3 && speeds[key] < 12)) delete speeds[key];
  const person = make(THREE, { scene: model, animations: got }, { high, name: who, ...speeds, ...more });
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

/* ---------- real bodies for the other kits: loading, dressing and posing (not told to the model) ---------- */

/* The hosted people dressed for any game. Sports_Male_01 and Sports_Female_01 wear swimwear, so they are never a default. */
const PEOPLE_DRESSED = ['Male_Adult_01', 'Female_Adult_01', 'Male_Adult_08', 'Female_Adult_05', 'Business_Male_01', 'Female_Adult_02', 'Male_Adult_03', 'Sports_Female_02', 'Sports_Male_02'];
const peopleKept = new Map();

/*
 * One more of a hosted person, sharing shapes and pictures with the others: its own bones and mixer, high metres tall,
 * without the lamp human() puts inside (a street of people would light the scene many times over).
 */
async function peopleTake(THREE, who, { high = 1.75, moves = ['idle', 'walk', 'run'], size = 1024, loaders } = {}) {
  const key = `${who}|${moves}|${size}`;
  if (!peopleKept.has(key)) {
    const cloner = loaders?.clone ? Promise.resolve(loaders.clone) : import(/* @vite-ignore */ /* webpackIgnore: true */ 'https://cdn.jsdelivr.net/npm/three@0.182.0/examples/jsm/utils/SkeletonUtils.js').then((found) => found.clone);
    const loading = Promise.all([human(THREE, loaders, who, { moves, size, high: 1.75, look: 'classic' }), cloner]);
    loading.catch(() => peopleKept.delete(key));
    peopleKept.set(key, loading);
  }
  const [first, clone] = await peopleKept.get(key);
  const person = first.copy(clone), body = person.root.children[0], lamps = [];
  person.root.traverse((node) => { if (node.isLight) lamps.push(node); });
  for (const lamp of lamps) lamp.parent.remove(lamp);
  body.scale.multiplyScalar(high / 1.75); body.position.y *= high / 1.75;
  person.who = who; person.high = high; person.pace = first.pace;
  return person;
}

/*
 * Recolours the clothes and keeps their folds and seams: peopleTint(THREE, person, { top: '#c33', legs: '#223',
 * gloves: '#111' }). Skin showing below short sleeves and shorts is left as it is.
 */
function peopleTint(THREE, person, { top, legs, gloves } = {}) {
  if (!top && !legs && !gloves) return person;
  const colours = [top, legs, gloves].map((c) => new THREE.Color(c || '#000000')), asked = [top, legs, gloves].map((c) => (c ? 1 : 0));
  person.root.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  let waist = 0; person.root.traverse((node) => { if (/pelvis$/i.test(node.name)) waist = node.getWorldPosition(v).y; });
  person.root.traverse((mesh) => {
    if (!mesh.isSkinnedMesh || !/body/i.test(mesh.material.name)) return;
    const geometry = mesh.geometry.clone(), index = geometry.getAttribute('skinIndex'), weight = geometry.getAttribute('skinWeight'), parts = new Float32Array(index.count * 4);
    for (let i = 0; i < index.count; i += 1) {
      let best = 0; for (let k = 1; k < 4; k += 1) if (weight.getComponent(i, k) > weight.getComponent(i, best)) best = k;
      const bone = mesh.skeleton.bones[index.getComponent(i, best)].name.toLowerCase();
      if (/hand|finger/.test(bone)) parts[i * 4 + 2] = 1;
      else if (/clavicle|upperarm|forearm/.test(bone)) { parts[i * 4] = 1; parts[i * 4 + 3] = 1; }
      else if (/calf/.test(bone)) { parts[i * 4 + 1] = 1; parts[i * 4 + 3] = 1; }
      // Round the middle the height decides: shirts hang over the hips and trousers start below them.
      else if (/spine|pelvis|thigh/.test(bone)) parts[i * 4 + (mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld).y > waist - 0.015 ? 0 : 1)] = 1;
    }
    geometry.setAttribute('peoplePart', new THREE.BufferAttribute(parts, 4));
    const material = mesh.material.clone();
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { peopleTop: { value: colours[0] }, peopleLegs: { value: colours[1] }, peopleGloves: { value: colours[2] }, peopleAsked: { value: new THREE.Vector3(...asked) } });
      shader.vertexShader = `attribute vec4 peoplePart; varying vec4 vPeoplePart;\n${shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vPeoplePart = peoplePart;')}`;
      shader.fragmentShader = `uniform vec3 peopleTop, peopleLegs, peopleGloves, peopleAsked; varying vec4 vPeoplePart;\n${shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        vec3 seen = sqrt(diffuseColor.rgb);
        float skin = vPeoplePart.w * step(0.32, seen.r) * step(seen.g + 0.05, seen.r) * step(seen.b + 0.025, seen.g);
        float shade = 0.3 + 1.1 * sqrt(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)));
        diffuseColor.rgb = mix(diffuseColor.rgb, peopleTop * shade, vPeoplePart.x * peopleAsked.x * (1.0 - skin));
        diffuseColor.rgb = mix(diffuseColor.rgb, peopleLegs * shade, vPeoplePart.y * peopleAsked.y * (1.0 - skin));
        diffuseColor.rgb = mix(diffuseColor.rgb, peopleGloves * shade, vPeoplePart.z * peopleAsked.z);`)}`;
    };
    material.customProgramCacheKey = () => 'xroga-people-tint';
    mesh.geometry = geometry; mesh.material = material;
  });
  return person;
}

/* Only one forearm and hand of a person is drawn ('l' or 'r'), for the view through the eyes. */
function peopleArm(person, side) {
  const wanted = new RegExp(`^(bip01)?${side}(forearm|foretwist|hand|finger)`);
  person.root.traverse((mesh) => {
    if (!mesh.isSkinnedMesh) return;
    const index = mesh.geometry.getAttribute('skinIndex'), weight = mesh.geometry.getAttribute('skinWeight'), faces = mesh.geometry.index, kept = [];
    const named = mesh.skeleton.bones.map((bone) => bone.name.toLowerCase().replace(/[^a-z0-9]/g, ''));
    const arm = named.map((name) => wanted.test(name)), above = named.map((name) => new RegExp(`^(bip01)?${side}(uparm|upperarm)`).test(name));
    // Drawn from just below the elbow down, and only where nothing but the arm moves it.
    const mine = (i) => { let low = 0, all = 0; for (let k = 0; k < 4; k += 1) { const bone = index.getComponent(i, k), much = weight.getComponent(i, k); if (arm[bone]) { low += much; all += much; } else if (above[bone]) all += much; } return low > 0.45 && all > 0.98; };
    for (let i = 0; i < faces.count; i += 3) { const a = faces.getX(i), b = faces.getX(i + 1), c = faces.getX(i + 2); if (mine(a) && mine(b) && mine(c)) kept.push(a, b, c); }
    const cut = mesh.geometry.clone(); cut.setIndex(kept); mesh.geometry = cut; mesh.visible = kept.length > 0;
  });
  return person;
}

/*
 * A real forearm and hand in place of a made one, for the view through the eyes. holder is the group the made one is in:
 * what it holds now is hidden once the real one is there. side 1 is the right hand. wrist, from (the elbow's direction),
 * dir (where the fingers point) and palm are in the holder's space; curl and trigger close the fingers. Gives the arm.
 */
async function peopleHand(THREE, holder, side, { who = 'Male_Adult_03', top, gloves, wrist, from, dir, palm, curl = 1, trigger = curl } = {}) {
  const s = side > 0 ? 'r' : 'l', person = await peopleTake(THREE, who, { high: 1.78, moves: [] });
  peopleTint(THREE, person, { top, gloves });
  const fit = peoplePoser(THREE, person, { curl: 0 });
  peopleArm(person, s);
  fit.close(s, curl, trigger);
  fit.arm(s, wrist, from, dir, palm);
  const made = [...holder.children];
  holder.add(person.root);
  for (const child of made) child.visible = false;
  person.root.traverse((o) => { if (o.isMesh) o.castShadow = false; });
  return person.root;
}

/*
 * Fits a person's real skeleton to joint positions, for kits that work out their own poses (a skater, a knight, hands on
 * a rifle). const fit = peoplePoser(THREE, person, { sole }); fit.pose(j) with j in the space person.root stands in
 * (leave the root where it is): { pelvis, neck, head, hipL, kneeL, ankleL, shL, elbowL, wristL, the same R, facing,
 * look, toeL, toeR }, each [x, y, z]. handL / handR: { dir, palm } turns a hand; chest bends the back. sole: how far the
 * given ankles are above the ground under them. L and R may be either way round: the body sorts them by facing. Arms
 * reach the same way from the shoulder as the joints do, or the wrist itself with reach: true.
 */
function peoplePoser(THREE, person, { sole, curl = 0.25, keep = false } = {}) {
  const root = person.root, body = root.children[0], scene = body.children[0];
  // keep: the recorded movements go on; the fit is made before the first of them plays.
  if (!keep) person.mixer?.stopAllAction();
  // Back to the pose the skin was bound in, as motion.js does.
  const bound = new Map();
  scene.traverse((node) => { if (node.isSkinnedMesh) node.skeleton.bones.forEach((bone, i) => { if (!bound.has(bone)) bound.set(bone, node.skeleton.boneInverses[i].clone().invert()); }); });
  const settle = (node) => { if (bound.has(node) && bound.has(node.parent)) bound.get(node.parent).clone().invert().multiply(bound.get(node)).decompose(node.position, node.quaternion, node.scale); node.children.forEach(settle); };
  settle(scene);
  root.updateWorldMatrix(true, true);
  const named = new Map();
  scene.traverse((node) => { const key = (node.name || '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/^bip01/, ''); if (!named.has(key)) named.set(key, node); });
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
  const inside = root.matrixWorld.clone().invert(), m = new THREE.Matrix4(), scale = V();
  const at = (node, out = V()) => out.setFromMatrixPosition(node.matrixWorld).applyMatrix4(inside);
  const turnOf = (node) => { const q = Q(); m.multiplyMatrices(inside, node.matrixWorld).decompose(V(), q, scale); return q; };
  const rest = new Map();
  for (const node of named.values()) rest.set(node, { p: at(node), q: turnOf(node), local: node.quaternion.clone() });
  const bone = (name) => { const found = named.get(name); if (!found) throw new Error(`Posing needs a Rocketbox person: no ${name} bone.`); return found; };
  const place = (name) => rest.get(bone(name)).p;
  const up = V(0, 1, 0), left0 = place('lthigh').clone().sub(place('rthigh')).setY(0).normalize(), fwd0 = left0.clone().cross(up);
  const floor = new THREE.Box3().setFromObject(root, true).min.y - root.position.y, ankleHigh = place('lfoot').y - floor;
  const length = (a, b) => place(a).distanceTo(place(b));
  /* The turn that carries y along the first way and z as near the second as it can. */
  const basis = (y, z) => {
    const by = y.clone().normalize(), bz = z.clone().addScaledVector(by, -z.dot(by));
    if (bz.lengthSq() < 1e-8) bz.set(by.y, by.z, by.x).addScaledVector(by, -bz.dot(by));
    bz.normalize();
    return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(by.clone().cross(bz), by, bz));
  };
  const rootTurn = Q(), parentTurn = Q(), here = V();
  const set = (node, turn) => {
    node.parent.updateWorldMatrix(true, false);
    node.parent.matrixWorld.decompose(here, parentTurn, scale);
    node.quaternion.copy(parentTurn.invert().multiply(rootTurn).multiply(turn));
    node.updateWorldMatrix(false, false);
  };
  /* Turns a bone as the change from how it rested (way y0, z0) to how it should lie (way y1, z1). */
  const aim = (node, y0, z0, y1, z1) => set(node, basis(y1, z1).multiply(basis(y0, z0).invert()).multiply(rest.get(node).q));
  const bend = (from, to, one, two, pole) => {
    const way = to.clone().sub(from), far = Math.max(Math.abs(one - two) + 0.005, Math.min(one + two - 0.003, way.length()));
    way.normalize();
    const along = (one * one - two * two + far * far) / (2 * far), out = Math.sqrt(Math.max(0, one * one - along * along));
    const side = pole.clone().addScaledVector(way, -pole.dot(way));
    if (side.lengthSq() < 1e-8) side.copy(up).addScaledVector(way, -up.dot(way));
    return [from.clone().addScaledVector(way, along).addScaledVector(side.normalize(), out), from.clone().addScaledVector(way, far)];
  };
  /* Each hand: which way the fingers point and the palm faces at rest; the fingers close a little, or as curl says. */
  const hands = {};
  for (const s of ['l', 'r']) {
    const hand = bone(`${s}hand`), mid = named.get(`${s}finger2`), first = named.get(`${s}finger1`), last = named.get(`${s}finger4`), thumb = named.get(`${s}finger01`);
    if (!mid || !first || !last || !thumb) continue;
    const dir = rest.get(mid).p.clone().sub(rest.get(hand).p).normalize(), across = rest.get(first).p.clone().sub(rest.get(last).p).normalize();
    const palm = dir.clone().cross(across).normalize();
    if (palm.dot(rest.get(thumb).p.clone().sub(rest.get(hand).p)) < 0) palm.negate();
    hands[s] = { dir, palm };
  }
  const close = (s, amount, trigger = amount) => {
    const hand = hands[s]; if (!hand) return;
    const axis = hand.dir.clone().cross(hand.palm).normalize();
    for (let finger = 0; finger < 5; finger += 1) for (let k = 0; k < 3; k += 1) {
      const node = named.get(`${s}finger${finger}${k ? k : ''}`); if (!node) continue;
      const own = axis.clone().applyQuaternion(rest.get(node).q.clone().invert());
      const by = finger === 0 ? amount * 0.35 : (finger === 1 ? trigger : amount) * (k === 0 ? 1 : 1.2);
      node.quaternion.copy(rest.get(node).local).multiply(Q().setFromAxisAngle(own, by));
    }
  };
  if (!keep) { close('l', curl); close('r', curl); }
  const lengths = { thigh: length('lthigh', 'lcalf'), calf: length('lcalf', 'lfoot'), upper: length('lupperarm', 'lforearm'), fore: length('lforearm', 'lhand') };
  const hipMid = place('lthigh').clone().add(place('rthigh')).multiplyScalar(0.5), pelvisOff = place('pelvis').clone().sub(hipMid);
  const read = (v, fallback) => (v ? (v.isVector3 ? v.clone() : V(v[0], v[1], v[2])) : fallback);

  return {
    person, bones: named, lengths, close,
    hand: (side, out = V()) => bone(`${side === 'L' ? 'l' : 'r'}hand`).getWorldPosition(out),
    /* One forearm and hand on their own ('l' or 'r'), for a first-person view: the wrist, the way the arm comes from, the fingers and the palm. */
    arm(s, wrist, from, dir, palm) {
      root.updateWorldMatrix(true, false);
      inside.copy(root.matrixWorld).invert();
      root.matrixWorld.decompose(here, rootTurn, scale);
      // The whole arm is carried to the elbow, so nothing near the cut is left pulling towards the shoulder.
      const upper = bone(`${s}upperarm`), fore = bone(`${s}forearm`), end = read(wrist), way = end.clone().sub(read(from)).normalize(), top = end.clone().addScaledVector(way, -lengths.fore - lengths.upper);
      upper.parent.updateWorldMatrix(true, false);
      upper.position.copy(upper.parent.worldToLocal(root.localToWorld(top)));
      aim(upper, place(`${s}forearm`).clone().sub(place(`${s}upperarm`)), hands[s].palm, way, read(palm));
      aim(fore, place(`${s}hand`).clone().sub(place(`${s}forearm`)), hands[s].palm, way, read(palm));
      aim(bone(`${s}hand`), hands[s].dir, hands[s].palm, read(dir), read(palm));
      root.updateWorldMatrix(false, true);
    },
    pose(j, { reach = false } = {}) {
      root.updateWorldMatrix(true, false);
      inside.copy(root.matrixWorld).invert();
      root.matrixWorld.decompose(here, rootTurn, scale);
      const pelvisAt = read(j.pelvis), neckAt = read(j.neck), U = neckAt.clone().sub(pelvisAt).normalize(), F = read(j.facing, V(0, 0, 1)).normalize();
      // The joints' own L is on the body's left only if it lies to the left of where it faces.
      const swap = read(j.hipL).sub(read(j.hipR)).dot(U.clone().cross(F)) < 0;
      const side = (name, s) => j[`${name}${swap ? (s === 'l' ? 'R' : 'L') : (s === 'l' ? 'L' : 'R')}`];
      const hipsLeft = read(side('hip', 'l')).sub(read(side('hip', 'r'))).normalize(), shLeft = read(side('sh', 'l')).sub(read(side('sh', 'r'))).normalize();
      const hipsFwd = hipsLeft.clone().cross(U), shFwd = shLeft.clone().cross(U);

      const pelvis = bone('pelvis');
      aim(pelvis, up, fwd0, U, hipsFwd);
      const turned = basis(U, hipsFwd).multiply(basis(up, fwd0).invert());
      const spot = read(side('hip', 'l')).add(read(side('hip', 'r'))).multiplyScalar(0.5).add(pelvisOff.clone().applyQuaternion(turned));
      pelvis.position.copy(pelvis.parent.worldToLocal(root.localToWorld(spot)));
      pelvis.updateWorldMatrix(false, false);
      const chest = read(j.chest, null), low = chest ? chest.clone().sub(pelvisAt).normalize() : U, high = chest ? neckAt.clone().sub(chest).normalize() : U;
      ['spine', 'spine1', 'spine2'].forEach((name, i) => aim(bone(name), up, fwd0, low.clone().lerp(high, i / 2), hipsFwd.clone().lerp(shFwd, (i + 1) / 3)));
      const look = read(j.look, F.clone()).normalize(), crown = read(j.head).sub(neckAt).normalize().add(up.clone().multiplyScalar(0.6));
      crown.addScaledVector(look, -crown.dot(look)).normalize();
      aim(bone('neck'), up, fwd0, high.clone().add(crown).normalize(), shFwd.clone().add(look).normalize());
      aim(bone('head'), up, fwd0, crown, look);

      for (const s of ['l', 'r']) {
        const thigh = bone(`${s}thigh`), calf = bone(`${s}calf`), foot = bone(`${s}foot`), ankle = read(side('ankle', s)), hipWas = read(side('hip', s));
        const pole = read(side('knee', s)).sub(hipWas.clone().add(ankle).multiplyScalar(0.5));
        pole.addScaledVector(F, 0.02);
        if (sole !== undefined) ankle.y += ankleHigh - sole;
        thigh.updateWorldMatrix(true, false);
        const hip = at(thigh), [knee, end] = bend(hip, ankle, lengths.thigh, lengths.calf, pole);
        aim(thigh, place(`${s}calf`).clone().sub(place(`${s}thigh`)), fwd0, knee.clone().sub(hip), pole);
        aim(calf, place(`${s}foot`).clone().sub(place(`${s}calf`)), fwd0, end.clone().sub(knee), pole);
        const toe = read(side('toe', s), F.clone()).normalize(), over = up.clone().addScaledVector(toe, -up.dot(toe)).normalize();
        aim(foot, up, fwd0, over, toe);

        const upper = bone(`${s}upperarm`), fore = bone(`${s}forearm`), hand = bone(`${s}hand`);
        upper.updateWorldMatrix(true, false);
        const shoulder = at(upper), shWas = read(side('sh', s)), elbowWas = read(side('elbow', s)), wristWas = read(side('wrist', s));
        const share = (lengths.upper + lengths.fore) / Math.max(0.1, shWas.distanceTo(elbowWas) + elbowWas.distanceTo(wristWas));
        const want = reach ? wristWas.clone() : shoulder.clone().add(wristWas.clone().sub(shWas).multiplyScalar(share));
        const point = elbowWas.clone().sub(shWas.clone().add(wristWas).multiplyScalar(0.5)).addScaledVector(F, -0.02);
        const [elbow, wrist] = bend(shoulder, want, lengths.upper, lengths.fore, point);
        const back = fwd0.clone().negate();
        aim(upper, place(`${s}forearm`).clone().sub(place(`${s}upperarm`)), back, elbow.clone().sub(shoulder), point);
        aim(fore, place(`${s}hand`).clone().sub(place(`${s}forearm`)), back, wrist.clone().sub(elbow), point);
        const turn = side('hand', s);
        if (turn && hands[s]) aim(hand, hands[s].dir, hands[s].palm, read(turn.dir), read(turn.palm));
        else { hand.quaternion.copy(rest.get(hand).local); hand.updateWorldMatrix(false, false); }
      }
      root.updateWorldMatrix(false, true);
    },
  };
}

export { human, castPeople, onTheSpot, rocketboxFiles };
// For the other kits, not for apps.
export { PEOPLE_DRESSED, peopleArm, peopleHand, peopleTake, peopleTint, peoplePoser };
