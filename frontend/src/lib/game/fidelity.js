/**
 * Is a model still as good inside the game as it was on its own? These look at what a model is made of, keep its
 * textures sharp and correct, give its paint and glass something to reflect, and photograph it twice (as it arrived,
 * and as the game shows it) so the difference is measured and named instead of guessed.
 */
const PICTURE_SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'clearcoatMap', 'clearcoatNormalMap', 'transmissionMap', 'sheenColorMap', 'specularColorMap'];
const COLOUR_SLOTS = ['map', 'emissiveMap', 'sheenColorMap', 'specularColorMap'];
const FINISHES = ['clearcoat', 'transmission', 'sheen', 'iridescence', 'anisotropy', 'dispersion'];

function materialsOf(object) {
  const found = new Set();
  object.traverse((o) => { if (o.isMesh || o.isSprite) for (const m of [].concat(o.material)) found.add(m); });
  return [...found];
}

/** What a model is made of and what is wrong with it: { triangles, meshes, materials, textures, problems }. */
function inspectModel(THREE, object) {
  let triangles = 0, meshes = 0;
  const problems = new Set(), textures = new Set();
  object.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry, count = (g.index ? g.index.count : g.attributes.position.count) / 3;
    meshes += 1; triangles += count * (o.isInstancedMesh ? o.count : 1);
    if (!g.attributes.normal) problems.add(`“${o.name || 'a part'}” has no normals: it will light flat or black`);
    if (!g.attributes.uv && [].concat(o.material).some((m) => m.map || m.normalMap)) problems.add(`“${o.name || 'a part'}” has a texture but nothing to place it with (no uv)`);
    const s = o.scale; if (s.x * s.y * s.z === 0) problems.add(`“${o.name || 'a part'}” is scaled to nothing`);
  });
  const materials = materialsOf(object).map((m) => {
    const maps = {};
    for (const slot of PICTURE_SLOTS) {
      const t = m[slot];
      if (!t?.isTexture) continue;
      textures.add(t);
      const wide = t.image?.width || 0, high = t.image?.height || 0;
      maps[slot] = `${wide}x${high}`;
      if (COLOUR_SLOTS.includes(slot) && t.colorSpace !== THREE.SRGBColorSpace && t.type === THREE.UnsignedByteType) problems.add(`${m.name || 'a material'}: ${slot} is colour but not marked sRGB, so it looks washed out`);
      if (!COLOUR_SLOTS.includes(slot) && t.colorSpace === THREE.SRGBColorSpace) problems.add(`${m.name || 'a material'}: ${slot} is data but marked sRGB, so its surface is wrong`);
      if (t.anisotropy <= 1) problems.add('textures are not filtered for glancing angles (anisotropy 1): surfaces blur as they turn away');
    }
    return { name: m.name, type: m.type, finishes: FINISHES.filter((f) => m[f] > 0), metalness: m.metalness, roughness: m.roughness, maps };
  });
  return { triangles: Math.round(triangles), meshes, materials, textures: textures.size, problems: [...problems] };
}

/** Sharpens every texture of a model at glancing angles and marks colour pictures as colour. Changes nothing else. */
function keepQuality(THREE, renderer, object) {
  const most = renderer?.capabilities?.getMaxAnisotropy?.() || 8;
  for (const m of materialsOf(object)) {
    for (const slot of PICTURE_SLOTS) {
      const t = m[slot];
      if (!t?.isTexture) continue;
      if (t.anisotropy < most) { t.anisotropy = most; t.needsUpdate = true; }
      if (COLOUR_SLOTS.includes(slot) && t.colorSpace === THREE.NoColorSpace && t.type === THREE.UnsignedByteType) { t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; }
    }
  }
  return object;
}

/**
 * Reflections of the place itself. Photographs the scene all round from one spot and lights everything with it, so
 * paint, glass, metal and wet ground show the real lamps, signs and walls around them. hide: things to leave out (the
 * car it is taken from). Call once the scene is built, and again when the player has moved far. Returns { dispose }.
 */
function sceneReflections(THREE, renderer, scene, { at = [0, 1.2, 0], size = 256, far = 600, hide = [], use = true } = {}) {
  const cube = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const eye = new THREE.CubeCamera(0.3, far, cube), seen = hide.map((o) => o.visible);
  eye.position.set(...at); hide.forEach((o) => { o.visible = false; });
  eye.update(renderer, scene);
  hide.forEach((o, i) => { o.visible = seen[i]; });
  const maker = new THREE.PMREMGenerator(renderer), made = maker.fromCubemap(cube.texture);
  maker.dispose(); cube.dispose();
  if (use) scene.environment = made.texture;
  return { texture: made.texture, dispose() { if (scene.environment === made.texture) scene.environment = null; made.dispose(); } };
}

/* What a photograph of a model measures, over its own pixels only: brightness, highlights, colour and fine detail. */
function measurePicture(picture, mask, wide, high) {
  const light = new Float32Array(wide * high), bright = [];
  let n = 0, colour = 0, detail = 0, pairs = 0;
  for (let i = 0; i < wide * high; i += 1) {
    if (mask[i * 4] < 128) continue;
    const r = picture[i * 4] / 255, g = picture[i * 4 + 1] / 255, b = picture[i * 4 + 2] / 255, most = Math.max(r, g, b);
    light[i] = 0.2126 * r + 0.7152 * g + 0.0722 * b; bright.push(light[i]); n += 1;
    colour += most ? (most - Math.min(r, g, b)) / most : 0;
    if (i % wide && mask[(i - 1) * 4] >= 128) { detail += Math.abs(light[i] - light[i - 1]); pairs += 1; }
  }
  bright.sort((a, b) => a - b);
  const round = (v) => Math.round(v * 1000) / 1000;
  return { pixels: n, brightness: round(bright.reduce((a, b) => a + b, 0) / (n || 1)), highlights: round(bright[Math.floor(n * 0.99)] || 0), shadows: round(bright[Math.floor(n * 0.05)] || 0), colour: round(colour / (n || 1)), detail: round(detail / (pairs || 1)) };
}

/**
 * A photograph of one model by itself. environment: a lighting texture (a soft studio one is made when none is given).
 * draw(scene, camera): the game's own way of drawing (its effects pass), so what that does is measured too.
 * Returns { image: a canvas, brightness, highlights, shadows, colour, detail, pixels }.
 */
function photographModel(THREE, renderer, object, { environment, intensity = 1, draw, background = '#777b80', toward = [1.6, 0.6, 2], frame, tone = THREE.NeutralToneMapping } = {}) {
  const stage = new THREE.Scene(), parent = object.parent, kept = { tone: renderer.toneMapping, exposure: renderer.toneMappingExposure, target: renderer.getRenderTarget() };
  let studio = null;
  if (!environment) studio = studioLight(THREE, renderer);
  stage.environment = environment || studio.texture; stage.environmentIntensity = intensity; stage.background = new THREE.Color(background);
  stage.add(object); object.updateMatrixWorld(true);
  const box = frame || new THREE.Box3().setFromObject(object), middle = box.getCenter(new THREE.Vector3()), radius = box.getSize(new THREE.Vector3()).length() / 2;
  const camera = new THREE.PerspectiveCamera(35, renderer.domElement.width / renderer.domElement.height, radius / 50, radius * 20);
  camera.position.copy(middle).addScaledVector(new THREE.Vector3(...toward).normalize(), radius * 3); camera.lookAt(middle);
  const wide = renderer.domElement.width, high = renderer.domElement.height;
  const copy = () => { const c = Object.assign(globalThis.document.createElement('canvas'), { width: wide, height: high }); c.getContext('2d', { willReadFrequently: true }).drawImage(renderer.domElement, 0, 0); return c; };
  const pixels = (c) => c.getContext('2d').getImageData(0, 0, wide, high).data;
  renderer.setRenderTarget(null); renderer.toneMapping = tone; renderer.toneMappingExposure = 1;
  if (draw) draw(stage, camera); else renderer.render(stage, camera);
  const image = copy();
  stage.background = new THREE.Color('#000000'); stage.overrideMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false });
  renderer.toneMapping = THREE.NoToneMapping; renderer.setRenderTarget(null); renderer.render(stage, camera);
  const mask = copy();
  stage.overrideMaterial.dispose(); studio?.dispose();
  if (parent) parent.add(object); else stage.remove(object);
  renderer.toneMapping = kept.tone; renderer.toneMappingExposure = kept.exposure; renderer.setRenderTarget(kept.target);
  return { image, frame: box, ...measurePicture(pixels(image), pixels(mask), wide, high) };
}

/* A plain photo studio to judge a model in: a pale room with a few bright lamps. */
function studioLight(THREE, renderer) {
  const room = new THREE.Scene();
  room.add(new THREE.Mesh(new THREE.BoxGeometry(20, 12, 20), new THREE.MeshBasicMaterial({ color: '#8d9096', side: THREE.BackSide })));
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#4a4a4e' })); floor.position.y = -5.9; room.add(floor);
  const lamp = (x, y, z, w, h, power) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(power, power, power), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); room.add(m); };
  lamp(0, 5.8, 0, 8, 8, 4); lamp(9, 2, 4, 3, 6, 6); lamp(-9, 1, -2, 3, 6, 3); lamp(2, 2, -9, 6, 3, 2.5);
  const made = sceneReflections(THREE, renderer, room, { at: [0, 0, 0], use: false, far: 60 });
  room.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); });
  return made;
}

/**
 * The same model as it arrived (original) and as the game uses it (used), both photographed from the same place.
 * game: photographModel's options for the game's side (environment, intensity, draw). Returns both photographs, how
 * much each measure changed (1 is unchanged), what differs in the materials, and in words what to fix.
 */
function compareModels(THREE, renderer, original, used, { game = {}, ...view } = {}) {
  const before = photographModel(THREE, renderer, original, view);
  const after = photographModel(THREE, renderer, used, { ...view, ...game, frame: before.frame });
  const ratio = (k) => Math.round((after[k] / (before[k] || 1e-6)) * 100) / 100;
  const change = { brightness: ratio('brightness'), highlights: ratio('highlights'), colour: ratio('colour'), detail: ratio('detail') };
  const was = inspectModel(THREE, original), is = inspectModel(THREE, used), found = [];
  const named = new Map(is.materials.map((m) => [m.name, m]));
  for (const m of was.materials) {
    const now = named.get(m.name);
    if (!now) { found.push(`material ${m.name} is gone`); continue; }
    for (const f of m.finishes) if (!now.finishes.includes(f)) found.push(`${m.name} lost its ${f}`);
    for (const slot of Object.keys(m.maps)) if (now.maps[slot] !== m.maps[slot]) found.push(`${m.name}: ${slot} was ${m.maps[slot]}, now ${now.maps[slot] || 'gone'}`);
  }
  if (is.triangles < was.triangles * 0.9) found.push(`it has ${Math.round((1 - is.triangles / was.triangles) * 100)}% fewer triangles`);
  if (change.highlights < 0.75) found.push('its highlights are much weaker: give it brighter things to reflect (sceneReflections, or an HDR sky)');
  if (change.brightness < 0.6 || change.brightness > 1.6) found.push('its overall brightness differs a lot: check exposure and the strength of the environment light');
  if (change.colour < 0.75 || change.colour > 1.35) found.push('its colour has shifted: check tone mapping, grading and coloured fog');
  if (change.detail < 0.7) found.push('fine detail is lost: check pixel ratio, anisotropy, blur and bloom');
  return { original: before, used: after, change, found: [...found, ...is.problems] };
}

export { inspectModel, keepQuality, sceneReflections, photographModel, compareModels };
