/**
 * xroga-assets.js: real photographed surfaces and skies, and animated characters, that any page may use for free.
 * All are CC0 (public domain): surfaces and skies from Poly Haven, characters by Kay Lousberg (KayKit). The page fetches
 * them from their publishers when it runs; three.js and its loaders are handed in by the page.
 */
const ASSETS = String.raw`
const HAVEN = 'https://dl.polyhaven.org/file/ph-assets';
const KAYKIT = 'https://cdn.jsdelivr.net/gh/KayKit-Game-Assets/KayKit-Character-Pack-';
const SKIES = { day: 'kloofendal_48d_partly_cloudy_puresky', clear: 'qwantani_puresky', golden: 'kloppenheim_06_puresky', sunset: 'industrial_sunset_puresky', dawn: 'kiara_1_dawn', fiery: 'the_sky_is_on_fire', overcast: 'overcast_soil_puresky', night: 'satara_night_no_lamps', moon: 'moonless_golf', studio: 'studio_small_09' };
const SURFACES = { forest: 'forrest_ground_01', leaves: 'brown_mud_leaves_01', grassrock: 'aerial_grass_rock', rock: 'rock_face', rocky: 'rocky_terrain_02', sand: 'coast_sand_01', snow: 'snow_02', asphalt: 'asphalt_02', concrete: 'concrete_wall_008', brick: 'red_brick_03', cobble: 'cobblestone_floor_08', deck: 'wood_floor_deck', wood: 'wood_table_001', metal: 'metal_plate', leather: 'leather_white', marble: 'marble_01', bark: 'bark_brown_02', denim: 'denim_fabric', roof: 'roof_tiles_14' };
const CHARACTERS = { knight: 'Adventures-1.0|adventures|Knight', barbarian: 'Adventures-1.0|adventures|Barbarian', mage: 'Adventures-1.0|adventures|Mage', rogue: 'Adventures-1.0|adventures|Rogue', hooded: 'Adventures-1.0|adventures|Rogue_Hooded', skeleton: 'Skeletons-1.0|skeletons|Skeleton_Warrior', skeletonmage: 'Skeletons-1.0|skeletons|Skeleton_Mage', skeletonminion: 'Skeletons-1.0|skeletons|Skeleton_Minion', skeletonrogue: 'Skeletons-1.0|skeletons|Skeleton_Rogue' };
function characterAddress(name) { const [pack, folder, file] = (CHARACTERS[name] || CHARACTERS.knight).split('|'); return KAYKIT + pack + '@main/addons/kaykit_character_pack_' + folder + '/Characters/gltf/' + file + '.glb'; }
function textureAddress(name, map, size) { const id = SURFACES[name] || name; return HAVEN + '/Textures/jpg/' + (size || '1k') + '/' + id + '/' + id + '_' + map + '_' + (size || '1k') + '.jpg'; }
function skyAddress(name, size) { return HAVEN + '/HDRIs/hdr/' + (size || '1k') + '/' + (SKIES[name] || name) + '_' + (size || '1k') + '.hdr'; }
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
  const names = file.animations.map((clip) => clip.name); let now = null;
  const play = (wanted, more) => {
    const m = more || {}, clip = file.animations.find((c) => c.name === wanted) || file.animations.find((c) => c.name.toLowerCase().includes(String(wanted).toLowerCase()));
    if (!clip) return false;
    const next = mixer.clipAction(clip);
    if (next === now && !m.once) return true;
    next.reset(); next.setLoop(m.once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); next.clampWhenFinished = Boolean(m.once); next.timeScale = m.speed || 1; next.play();
    if (now && now !== next) now.crossFadeTo(next, m.fade === undefined ? 0.2 : m.fade, false);
    now = next; return true;
  };
  play('Idle');
  return { object, names, play, update: (seconds) => mixer.update(seconds) };
}
`;

export const XROGA_ASSETS = { body: ASSETS, names: ['surface', 'sky', 'character', 'textureAddress', 'skyAddress', 'characterAddress'] };
