/**
 * Photoscanned rocks, ferns, shrubs, stumps and fallen trunks (Poly Haven, public domain) scattered through an outdoor
 * world as instanced meshes. They arrive while the world already runs; a model that does not arrive is left out.
 * const set = await scannedDressing(THREE, world.height, { kind: 'forest', size: world.size }); scene.add(set.group);
 */
import { dice } from './play.js';

/* name, how many, smallest and largest size in metres, how close to the start it may stand, how deep it sits. */
const DRESSING = {
  forest: [['boulder_01', 9, 1.6, 3.6, 12, 0.22], ['rock_moss_set_01', 54, 0.5, 1.7, 7, 0.15], ['rock_09', 40, 0.2, 0.9, 5, 0.2], ['tree_stump_01', 12, 0.9, 1.5, 9, 0.06], ['dead_tree_trunk', 8, 2.4, 4.2, 11, 0.12], ['fern_02', 340, 0.6, 1.3, 3, 0.03], ['shrub_04', 30, 0.9, 1.9, 8, 0.05], ['nettle_plant', 48, 0.5, 1, 4, 0.03]],
  island: [['boulder_01', 8, 1.4, 3.2, 12, 0.25], ['rock_07', 40, 0.3, 1.1, 6, 0.2], ['rock_moss_set_02', 30, 0.5, 1.6, 8, 0.15], ['fern_02', 240, 0.6, 1.3, 3, 0.03], ['shrub_04', 32, 0.9, 1.8, 8, 0.05], ['periwinkle_plant', 60, 0.4, 0.8, 4, 0.03], ['dead_tree_trunk', 5, 2.2, 3.6, 12, 0.12]],
  desert: [['quiver_tree_02', 22, 3.5, 7, 12, 0.02], ['dead_quiver_trunk', 10, 1.8, 3.4, 9, 0.05], ['shrub_03', 110, 0.5, 1.3, 3, 0.04], ['cheiridopsis_succulent', 50, 0.4, 0.9, 3, 0.04], ['namaqualand_boulder_02', 8, 2, 5.5, 14, 0.2], ['namaqualand_boulder_05', 8, 1.6, 4.5, 14, 0.2], ['rock_07', 70, 0.2, 1.2, 5, 0.25], ['rock_09', 60, 0.2, 0.9, 4, 0.25], ['dry_branches_medium_01', 34, 0.6, 1.4, 4, 0.04]],
  snow: [['boulder_01', 14, 1.2, 4, 12, 0.3], ['rock_09', 46, 0.3, 1.3, 6, 0.3], ['rock_07', 30, 0.4, 1.4, 7, 0.3], ['dead_tree_trunk', 9, 2.4, 4.2, 10, 0.2], ['tree_stump_01', 12, 0.8, 1.3, 8, 0.15], ['dry_branches_medium_01', 40, 0.5, 1.2, 4, 0.08]],
};


/* The files of one model, as the library lists them; its pictures live apart from its shapes. */
async function havenParts(THREE, GLTFLoader, name) {
  const own = (await (await fetch(`https://api.polyhaven.com/files/${name}`)).json()).gltf['1k'].gltf;
  const manager = new THREE.LoadingManager();
  manager.setURLModifier((url) => Object.entries(own.include).find(([path]) => url.endsWith(path))?.[1].url ?? url);
  const { scene } = await new GLTFLoader(manager).loadAsync(own.url);
  scene.updateMatrixWorld(true);
  const found = [];
  scene.traverse((o) => { if (o.isMesh) found.push(o); });
  return found;
}

/* One part as our own geometry and material, standing on its own foot at the origin. */
function ourPart(THREE, mesh, { snow, time, plant }) {
  const geometry = new THREE.BufferGeometry(), from = mesh.geometry, read = ['getX', 'getY', 'getZ'];
  for (const [name, wide] of [['position', 3], ['normal', 3], ['uv', 2]]) {
    const a = from.attributes[name];
    if (!a) continue;
    const data = new Float32Array(a.count * wide);
    for (let i = 0; i < a.count; i += 1) for (let k = 0; k < wide; k += 1) data[i * wide + k] = a[read[k]](i);
    geometry.setAttribute(name, new THREE.BufferAttribute(data, wide));
  }
  if (from.index) geometry.setIndex(new THREE.BufferAttribute(from.index.array, 1));
  geometry.applyMatrix4(new THREE.Matrix4().fromArray(mesh.matrixWorld.elements));
  geometry.computeBoundingBox();
  const box = geometry.boundingBox, span = box.getSize(new THREE.Vector3()), middle = box.getCenter(new THREE.Vector3());
  geometry.translate(-middle.x, -box.min.y, -middle.z);
  geometry.computeBoundingSphere();
  const was = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material, pictures = [];
  const picture = (old, colour) => {
    if (!old?.image) return null;
    const t = new THREE.Texture(old.image);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.flipY = old.flipY; t.anisotropy = 8; if (colour) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
    pictures.push(t);
    return t;
  };
  const cut = was.alphaTest > 0 || was.transparent || plant;
  const material = new THREE.MeshStandardMaterial({ map: picture(was.map, true), normalMap: picture(was.normalMap), roughnessMap: picture(was.roughnessMap), aoMap: picture(was.aoMap), roughness: 1, metalness: 0, side: cut ? THREE.DoubleSide : THREE.FrontSide, alphaTest: cut ? 0.4 : 0 });
  if (cut) { material.alphaToCoverage = true; material.emissive.set('#ffffff'); material.emissiveMap = material.map; material.emissiveIntensity = 0.12; }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.wind = time;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float wind;\nvarying float vUp;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${cut ? 'transformed.x += sin(wind * 1.7 + instanceMatrix[3].x * 3.1 + position.y * 4.) * .03 * position.y;' : ''}`)
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvUp = normalize(mat3(instanceMatrix) * objectNormal).y;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vUp;');
    // Snow settles on what faces the sky.
    if (snow) shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, vec3(.82, .88, .95), smoothstep(.35, .85, vUp) * .85);\n#include <opaque_fragment>');
  };
  material.customProgramCacheKey = () => `scan${snow ? 's' : ''}${cut ? 'c' : ''}`;
  return { geometry, material, size: Math.max(span.x, span.y, span.z) || 1, cut, dispose() { geometry.dispose(); material.dispose(); pictures.forEach((t) => t.dispose()); } };
}

/** kind: 'forest', 'island', 'desert' or 'snow'. height(x, z) is the ground; sea says whether land below 1 m is under water. */
async function scannedDressing(THREE, height, { kind = 'forest', size = 420, detail = 1, seed = 1, sea = kind !== 'desert', start = [0, 26], GLTFLoader, gone = () => false } = {}) {
  const Loader = GLTFLoader || (await import('https://cdn.jsdelivr.net/npm/three@0.186.1/examples/jsm/loaders/GLTFLoader.js/+esm')).GLTFLoader;
  const group = new THREE.Group(), owned = [], time = { value: 0 }, missing = [];
  const list = DRESSING[kind] || DRESSING.forest, m = new THREE.Matrix4(), q = new THREE.Quaternion(), turn = new THREE.Euler();
  await Promise.all(list.map(async ([name, many, least, most, clear, sink], order) => {
    let found;
    try { found = await havenParts(THREE, Loader, name); } catch { missing.push(name); return; }
    if (gone()) return;
    const parts = found.map((mesh) => ourPart(THREE, mesh, { snow: kind === 'snow', time, plant: /fern|shrub|nettle|periwinkle|grass|flower/.test(name) }));
    owned.push(...parts);
    const r = dice(seed * 101 + order * 7), wanted = Math.max(1, Math.round(many * detail));
    // Kept by quarter of the land around the start, so that what is behind the camera is not drawn.
    const spots = parts.map(() => [[], [], [], []]);
    let placed = 0;
    for (let tries = 0; tries < wanted * 30 && placed < wanted; tries += 1) {
      // Half of each kind stands close to where play starts, where it is looked at.
      const far = clear + r.next() ** 1.3 * (placed < wanted * 0.55 ? 34 : size * 0.3), way = r.between(0, Math.PI * 2), x = start[0] + Math.cos(way) * far, z = start[1] + Math.sin(way) * far, y = height(x, z);
      if ((sea && y < 1.2) || y > 36 || Math.hypot(height(x + 1, z) - y, height(x, z + 1) - y) > 1.2) continue;
      const which = Math.floor(r.next() * parts.length) % parts.length, long = least + (most - least) * r.next() ** 1.8, k = long / parts[which].size;
      spots[which][(x > start[0] ? 1 : 0) + (z > start[1] ? 2 : 0)].push([x, y - long * sink, z, r.between(0, 6.28), k]);
      placed += 1;
    }
    parts.forEach((part, i) => spots[i].forEach((quarter) => {
      if (!quarter.length) return;
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, quarter.length);
      quarter.forEach(([x, y, z, yaw, k], at) => mesh.setMatrixAt(at, m.compose(new THREE.Vector3(x, y, z), q.setFromEuler(turn.set(0, yaw, 0)), new THREE.Vector3(k, k, k))));
      mesh.computeBoundingSphere();
      // Small leaves take shade but cast none: their shadows cost more than they show.
      mesh.castShadow = !part.cut; mesh.receiveShadow = true;
      group.add(mesh); owned.push(mesh);
    }));
  }));
  return { group, time, missing, dispose() { owned.forEach((one) => one.dispose()); } };
}

export { scannedDressing };
