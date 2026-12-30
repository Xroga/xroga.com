import { CC0_COMMIT, CC0_MODELS } from './cc0Catalogue';
/**
 * xroga-assets.js: real photographed surfaces and skies, and animated characters, that any page may use for free.
 * All are CC0 (public domain): surfaces and skies from Poly Haven, characters by Kay Lousberg (KayKit). The page fetches
 * them from their publishers when it runs; three.js and its loaders are handed in by the page. It also searches and
 * loads about 9,900 CC0 models (cc0Catalogue.ts).
 */
const ASSETS = String.raw`
const HAVEN = 'https://dl.polyhaven.org/file/ph-assets';
const KAYKIT = 'https://cdn.jsdelivr.net/gh/KayKit-Game-Assets/KayKit-Character-Pack-';
const SKIES = { day: 'kloofendal_48d_partly_cloudy_puresky', clear: 'qwantani_puresky', golden: 'kloppenheim_06_puresky', sunset: 'industrial_sunset_puresky', dawn: 'kiara_1_dawn', fiery: 'the_sky_is_on_fire', overcast: 'overcast_soil_puresky', night: 'satara_night_no_lamps', moon: 'moonless_golf', studio: 'studio_small_09' };
const SURFACES = { forest: 'forrest_ground_01', leaves: 'brown_mud_leaves_01', grassrock: 'aerial_grass_rock', rock: 'rock_face', rocky: 'rocky_terrain_02', sand: 'coast_sand_01', snow: 'snow_02', asphalt: 'asphalt_02', concrete: 'concrete_wall_008', brick: 'red_brick_03', cobble: 'cobblestone_floor_08', deck: 'wood_floor_deck', wood: 'wood_table_001', metal: 'metal_plate', leather: 'leather_white', marble: 'marble_01', bark: 'bark_brown_02', denim: 'denim_fabric', roof: 'roof_tiles_14' };
/* Photographed, modelled objects with their real sizes in metres; the number is the folder that holds each one’s shape. */
const PROPS = { grass_medium_01: 8, fern_02: 8, shrub_sorrel_01: 8, nettle_plant: 8, rock_moss_set_01: 8, rock_moss_set_02: 8, boulder_01: 8, namaqualand_boulder_02: 8, dead_tree_trunk_02: 8, sofa_02: 4, sofa_03: 8, modern_arm_chair_01: 8, ArmChair_01: 4, GreenChair_01: 4, wooden_table_02: 4, round_wooden_table_01: 8, coffee_table_round_01: 8, SchoolChair_01: 4, Ottoman_01: 4, GothicBed_01: 4, GothicCabinet_01: 4, steel_frame_shelves_01: 8, Chandelier_01: 4, modern_ceiling_lamp_01: 8, potted_plant_01: 8, potted_plant_02: 8, potted_plant_04: 8, Television_01: 4, Camera_01: 8, marble_bust_01: 8, horse_statue_01: 8, treasure_chest: 8, Lantern_01: 4, Barrel_01: 8, wooden_crate_01: 8, cannon_01: 8, ship_pinnace: 4, modular_fort_01: 8, antique_katana_01: 8, covered_car: 8, street_lamp_01: 8, wooden_picnic_table: 4, stone_fire_pit: 4, vintage_grandfather_clock_01: 8 };
const CHARACTERS = { knight: 'Adventures-1.0|adventures|Knight', barbarian: 'Adventures-1.0|adventures|Barbarian', mage: 'Adventures-1.0|adventures|Mage', rogue: 'Adventures-1.0|adventures|Rogue', hooded: 'Adventures-1.0|adventures|Rogue_Hooded', skeleton: 'Skeletons-1.0|skeletons|Skeleton_Warrior', skeletonmage: 'Skeletons-1.0|skeletons|Skeleton_Mage', skeletonminion: 'Skeletons-1.0|skeletons|Skeleton_Minion', skeletonrogue: 'Skeletons-1.0|skeletons|Skeleton_Rogue' };
function characterAddress(name) { const [pack, folder, file] = (CHARACTERS[name] || CHARACTERS.knight).split('|'); return KAYKIT + pack + '@main/addons/kaykit_character_pack_' + folder + '/Characters/gltf/' + file + '.glb'; }
function textureAddress(name, map, size) { const id = SURFACES[name] || name; return HAVEN + '/Textures/jpg/' + (size || '1k') + '/' + id + '/' + id + '_' + map + '_' + (size || '1k') + '.jpg'; }
function skyAddress(name, size) { return HAVEN + '/HDRIs/hdr/' + (size || '1k') + '/' + (SKIES[name] || name) + '_' + (size || '1k') + '.hdr'; }
/** Where a model file, its shape and its pictures are published. */
function propAddress(name, asked) {
  const root = HAVEN + '/Models/';
  if (asked === undefined) return root + 'gltf/1k/' + name + '/' + name + '_1k.gltf';
  if (/\.bin$/i.test(asked)) return root + 'gltf/' + (PROPS[name] || 8) + 'k/' + name + '/' + asked.split('/').pop();
  if (/\.(jpe?g|png)$/i.test(asked)) return root + 'jpg/1k/' + name + '/' + asked.split('/').pop();
  return asked;
}
/**
 * A realistic modelled object from a photograph scan, in metres, standing on y = 0. loader is three's GLTFLoader; names
 * are in PROPS. Ask once and use object.clone() for more of the same. Gives the object, or null when it cannot be fetched.
 */
async function prop(THREE, GLTFLoader, name) {
  try {
    const manager = new THREE.LoadingManager(), main = propAddress(name);
    manager.setURLModifier((url) => (url === main || url.startsWith('data:') || url.startsWith('blob:') ? url : propAddress(name, url)));
    const object = (await new GLTFLoader(manager).loadAsync(main)).scene;
    object.traverse((part) => { if (part.isMesh) { part.castShadow = part.receiveShadow = true; } });
    return object;
  } catch (error) { return null; }
}
/**
 * A photographed material: colour, bumps and roughness. options: { repeat, size: '1k'|'2k', colour, metalness }.
 * It is returned at once and its pictures appear as they arrive; if they cannot, it stays a plain surface.
 */
function surface(THREE, name, options) {
  const o = options || {}, material = new THREE.MeshStandardMaterial({ color: o.colour || '#ffffff', roughness: 0.95, metalness: o.metalness === undefined ? (name === 'metal' ? 0.85 : 0) : o.metalness });
  const loader = new THREE.TextureLoader(); loader.setCrossOrigin('anonymous');
  for (const [slot, map] of [['map', 'diff'], ['normalMap', 'nor_gl'], ['roughnessMap', 'rough']]) {
    loader.load(textureAddress(name, map, o.size), (texture) => {
      texture.wrapS = texture.wrapT = THREE.RepeatWrapping; texture.repeat.setScalar(o.repeat || 1); texture.anisotropy = 8;
      if (slot === 'map') texture.colorSpace = THREE.SRGBColorSpace;
      material[slot] = texture; if (slot === 'roughnessMap') material.roughness = 1; material.needsUpdate = true;
    }, undefined, () => {});
  }
  return material;
}
/**
 * A photographed sky that lights the scene and shows in reflections. options: { show (also as the background), size, strength }.
 * loader is three's RGBELoader. Resolves to the sky texture, or null when it cannot be fetched.
 */
async function sky(THREE, RGBELoader, renderer, scene, name, options) {
  const o = options || {};
  try {
    const texture = await new RGBELoader().loadAsync(skyAddress(name, o.size));
    texture.mapping = THREE.EquirectangularReflectionMapping;
    const maker = new THREE.PMREMGenerator(renderer); scene.environment = maker.fromEquirectangular(texture).texture; scene.environmentIntensity = o.strength === undefined ? 0.45 : o.strength; maker.dispose();
    if (o.show) scene.background = texture;
    return texture;
  } catch (error) { return null; }
}
/**
 * A rigged, animated person or skeleton (about 2.4 units tall, facing +z) from three's GLTFLoader. names lists its
 * movements (Idle, Walking_A, Running_A, Jump_Full_Short, 1H_Melee_Attack_Chop, Death_A and many more).
 * Gives { object, names, play(name, { once, fade, speed }), update(seconds) }.
 */
async function character(THREE, GLTFLoader, name, options) {
  const o = options || {}, file = await new GLTFLoader().loadAsync(characterAddress(name)), object = file.scene, mixer = new THREE.AnimationMixer(object);
  object.traverse((part) => { if (part.isMesh) { part.castShadow = part.receiveShadow = true; part.frustumCulled = false; } });
  if (o.scale) object.scale.setScalar(o.scale);
  return player(THREE, object, file.animations, 'Idle');
}
/** Plays the movements a loaded model brought with it. Gives { object, names, play(name, { once, fade, speed }), update(seconds) }. */
function player(THREE, object, animations, first) {
  const mixer = new THREE.AnimationMixer(object);
  const names = animations.map((clip) => clip.name); let now = null;
  const play = (wanted, more) => {
    const m = more || {}, clip = animations.find((c) => c.name === wanted) || animations.find((c) => c.name.toLowerCase().includes(String(wanted).toLowerCase()));
    if (!clip) return false;
    const next = mixer.clipAction(clip);
    if (next === now && !m.once) return true;
    next.reset(); next.setLoop(m.once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); next.clampWhenFinished = Boolean(m.once); next.timeScale = m.speed || 1; next.play();
    if (now && now !== next) now.crossFadeTo(next, m.fade === undefined ? 0.2 : m.fade, false);
    now = next; return true;
  };
  play(first);
  return { object, names, play, update: (seconds) => mixer.update(seconds) };
}
const LIBRARY = 'https://raw.githubusercontent.com/Papyszoo/CC0-Public-Domain-Models/' + CC0_COMMIT + '/packs/';
let listed = null;
function libraryList() {
  return listed || (listed = CC0_MODELS.split('\n').flatMap((line) => { const [pack, names] = line.split('='); return names.split(',').map((rest) => ({ id: pack + '/' + rest.split('/').pop(), pack, name: rest.split('/').pop(), at: pack + '/models/' + (rest.includes('/') ? rest : rest + '/' + rest) })); }));
}
/**
 * Searches about 9,900 free (CC0) models by words: vehicles, weapons, buildings, nature, furniture, food, people,
 * animals, dinosaurs, monsters and more. Most are low-poly and flat coloured (Kenney, Quaternius, KayKit).
 * Gives [{ id, pack, name }], best first.
 */
function findAsset(words, most) {
  const asked = String(words).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).map((w) => (w.length > 3 ? w.replace(/s$/, '') : w));
  return libraryList().map((m) => {
    const name = m.name.toLowerCase().split(/[^a-z0-9]+/), pack = m.pack.toLowerCase();
    const score = asked.reduce((sum, w) => sum + (name.includes(w) ? 6 : name.join(' ').includes(w) ? 3 : pack.includes(w) ? 1 : 0), 0);
    // Of equal matches: one with movements first, a block-built one last unless blocks were asked for.
    const kind = (pack.includes('animated') ? 0.6 : 0) - (/cube|voxel|block/.test(pack) && !/cube|voxel|block/.test(asked.join(' ')) ? 0.8 : 0);
    return { m, score: score && score + kind - m.name.length / 1000 };
  }).filter((found) => found.score > 0).sort((a, b) => b.score - a.score).slice(0, most || 12).map(({ m }) => ({ id: m.id, pack: m.pack, name: m.name }));
}
/**
 * Loads one of them by its id, standing on y = 0 and centred. options: { height } or { size } (longest side), in metres;
 * play: a movement to start with. Animated ones list their movements in names. Null when it cannot be fetched.
 */
async function libraryModel(THREE, GLTFLoader, id, options) {
  const o = options || {}, found = libraryList().find((m) => m.id === id) || libraryList().find((m) => m.name === id);
  if (!found) return null;
  try {
    const file = await new GLTFLoader().loadAsync(LIBRARY + found.at + '.glb'), inner = file.scene, object = new THREE.Group();
    inner.traverse((part) => { if (part.isMesh) { part.castShadow = part.receiveShadow = true; if (part.isSkinnedMesh) part.frustumCulled = false; } });
    inner.updateMatrixWorld(true);
    let box = new THREE.Box3().setFromObject(inner);
    const tall = box.max.y - box.min.y, long = Math.max(box.max.x - box.min.x, tall, box.max.z - box.min.z);
    const scale = o.height ? o.height / (tall || 1) : o.size ? o.size / (long || 1) : 1;
    inner.scale.multiplyScalar(scale); inner.position.multiplyScalar(scale);
    inner.updateMatrixWorld(true); box = new THREE.Box3().setFromObject(inner);
    inner.position.x -= (box.min.x + box.max.x) / 2; inner.position.z -= (box.min.z + box.max.z) / 2; inner.position.y -= box.min.y;
    object.add(inner);
    return player(THREE, object, file.animations, o.play || 'Idle');
  } catch (error) { return null; }
}
`;

export const XROGA_ASSETS = { body: `const CC0_COMMIT = ${JSON.stringify(CC0_COMMIT)};\nconst CC0_MODELS = ${JSON.stringify(CC0_MODELS)};\n${ASSETS}`, names: ['surface', 'sky', 'prop', 'character', 'textureAddress', 'skyAddress', 'characterAddress', 'propAddress', 'PROPS', 'findAsset', 'libraryModel'] };
