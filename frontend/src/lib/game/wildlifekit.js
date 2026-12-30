import { watchModel } from './inspect.js';
// The part of xroga-wildlife a game calls. It is pasted after the animaJS bundle by scripts/xroga/vendor-wildlife.mjs,
// which provides wildlifeLibrary(THREE) and WILDLIFE_BASE.

function wildlifeKit(THREE, options = {}) {
  const lib = wildlifeLibrary(THREE);
  const base = options.base || WILDLIFE_BASE;
  const packs = new Map();
  const antlered = new Set(['red-deer', 'fallow-deer', 'sika-deer', 'roe-deer', 'eurasian-elk', 'reindeer']);
  const view = lib.makeAnimalView({ nearSpans: 14, maxDistance: options.maxDistance || 250 });
  const unseen = new THREE.PerspectiveCamera();
  const list = Object.values(lib.animalSpecies).map((s) => ({ kind: s.key, name: s.name, latin: s.latin, pack: s.pack }));

  // Twelve animals also come sculpted, with painted coats and faces that read as real. They are used by default.
  const sculpted = new Set(lib.sculptKeys);
  const sculptBase = base.replace(/assets\/?$/, 'extras/sculpts');
  function loadSculpt(key) {
    const id = 'sculpt:' + key;
    if (!packs.has(id)) {
      const pending = lib.loadAnimalSculpt(sculptBase, key).then((models) => { for (const model of models.values()) { lib.addCloseDetail(model); dress(model); } return models; });
      pending.catch(() => packs.delete(id));
      packs.set(id, pending);
    }
    return packs.get(id);
  }

  // Each kind of body gets the surface it really has, in fine relief that catches the light: lying hair, wrinkled
  // hide, fleece, feathers, scales, wet bumps or hard shell. Nothing is added to its shape.
  // [cells in the tile, cells along the body, relief as a share of the body, shade, roughness change]
  const SURFACES = {
    hair: ['hair', 190, 0.0016, 0.42, 0], fleece: ['curl', 95, 0.0045, 0.3, 0.08], skin: ['cells', 130, 0.0009, 0.16, -0.08], hide: ['cells', 46, 0.0032, 0.26, -0.06],
    feather: ['scales', 46, 0.0022, 0.2, -0.04], scales: ['scales', 70, 0.0042, 0.36, -0.22], fish: ['scales', 48, 0.0028, 0.26, -0.4],
    wet: ['cells', 58, 0.0026, 0.24, -0.45], shell: ['cells', 40, 0.0022, 0.2, -0.38], rings: ['rings', 38, 0.006, 0.25, -0.4],
  };
  function surfaceOf(model) {
    const key = model.key, kind = model.kind;
    if (kind === 'mammal') return /buffalo/.test(key) ? 'hide' : /pig|sow|boar-piglet/.test(key) ? 'skin' : /sheep|lamb|^ram$|merino|alpaca|llama/.test(key) && !/shorn/.test(key) ? 'fleece' : 'hair';
    return { bird: 'feather', reptile: 'scales', fish: 'fish', amphibian: 'wet', annelid: 'rings', mollusc: 'wet', insect: /butterfly|moth|white$|brimstone|orange-tip|peacock|admiral|blue$/.test(key) ? null : 'shell' }[kind] || null;
  }
  const reliefs = new Map();
  function relief(kind) {
    if (reliefs.has(kind)) return reliefs.get(kind);
    const size = 256, data = new Uint8Array(size * size * 4);
    const hash = (a, b, c) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); };
    const wrap = (v, n) => ((v % n) + n) % n;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      let height = 0, tone = 0.5;
      if (kind === 'hair') {
        for (const [wide, long, salt] of [[2, 16, 1], [4, 32, 5]]) {
          const column = Math.floor(x / wide), run = Math.floor((y + hash(column, 3, salt) * long) / long) % (size / long);
          height += hash(column, run, salt) * 0.5; tone = hash(column, run, salt + 1);
        }
      } else if (kind === 'rings') {
        height = Math.pow(Math.abs(Math.sin(((y + Math.sin(x * Math.PI / 32) * 3) / size) * Math.PI * 16)), 0.5); tone = hash(x >> 3, y >> 3, 9);
      } else if (kind === 'scales') {
        const u = (x / size) * 12, v = (y / size) * 12; let best = -999;
        for (let dj = -1; dj <= 1; dj++) for (let di = -2; di <= 1; di++) {
          const i = Math.floor(u) + di, j = Math.floor(v) + dj, a = wrap(i, 12), b = wrap(j, 12);
          const dx = u - (i + 0.5 + (b % 2) * 0.5 + (hash(a, b, 2) - 0.5) * 0.2), dy = (v - (j + 0.5 + (hash(a, b, 3) - 0.5) * 0.2)) / 0.68;
          const d = dx * dx + Math.abs(dy) ** 2.2 + Math.max(0, dx) * Math.abs(dy), rank = i * 2 + (b % 2);
          if (d < 1 && rank > best) { best = rank; height = 0.2 + Math.sqrt(1 - d) * 0.5 + Math.max(0, Math.min(1, 0.4 - dx)) * 0.28; tone = hash(a, b, 4); }
        }
      } else {
        // The pattern is bent, so no rows show.
        const bend = (t, k) => Math.sin((t / size) * Math.PI * 2 * k) * 0.35;
        const u = (x / size) * 12 + bend(y, 3) + bend(y + x, 5), v = (y / size) * 12 + bend(x, 4) + bend(x - y, 7); let first = 9, second = 9;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const i = Math.floor(u) + di, j = Math.floor(v) + dj, a = wrap(i, 12), b = wrap(j, 12);
          const d = Math.hypot(u - i - 0.15 - hash(a, b, 5) * 0.7, v - j - 0.15 - hash(a, b, 6) * 0.7);
          if (d < first) { second = first; first = d; tone = hash(a, b, 7); } else if (d < second) second = d;
        }
        const t = Math.min(1, Math.max(0, (second - first) / 0.3)); height = kind === 'curl' ? Math.sqrt(Math.max(0, 1 - first * first * 1.3)) : t * t * (3 - 2 * t) * (1 - first * 0.3);
      }
      data.set([Math.min(255, height * 255), tone * 255, 0, 255], (y * size + x) * 4);
    }
    const map = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
    map.wrapS = map.wrapT = THREE.RepeatWrapping; map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter;
    map.generateMipmaps = true; map.anisotropy = 8; map.needsUpdate = true;
    reliefs.set(kind, map);
    return map;
  }
  const surfaced = new WeakSet();
  function surface(material, model, type, strength) {
    if (surfaced.has(material) || !material.isMeshStandardMaterial || material.transparent) return;
    surfaced.add(material);
    const [pattern, along, depth, shade, gloss] = SURFACES[type];
    const cells = pattern === 'hair' ? 64 : 12, span = model.span || model.radius * 2;
    const uniforms = { uRelief: { value: relief(pattern) }, uReliefRepeat: { value: along / cells / span }, uReliefDepth: { value: depth * span * strength }, uReliefShade: { value: shade * strength } };
    const before = material.onBeforeCompile, key = material.customProgramCacheKey();
    material.roughness = Math.min(1, Math.max(0.16, material.roughness + gloss));
    material.onBeforeCompile = (shader, renderer) => {
      before.call(material, shader, renderer);
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vReliefAt;\nvarying vec3 vReliefUp;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvReliefAt = position; vReliefUp = normal;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D uRelief; uniform float uReliefRepeat; uniform float uReliefDepth; uniform float uReliefShade;
          varying vec3 vReliefAt; varying vec3 vReliefUp;
          vec2 reliefAt() {
            vec3 w = pow(abs(normalize(vReliefUp)) + 0.0001, vec3(4.0)); w /= w.x + w.y + w.z;
            vec3 p = vReliefAt * uReliefRepeat;
            // Hair, scales and feathers lie from head to tail, along the body's length.
            return texture2D(uRelief, p.zx).rg * w.x + texture2D(uRelief, p.zx).rg * w.y + texture2D(uRelief, p.yx).rg * w.z;
          }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec2 reliefHere = reliefAt();
          diffuseColor.rgb *= 1.0 + ((reliefHere.r - 0.55) * 0.9 + (reliefHere.g - 0.5) * 0.7) * uReliefShade;`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          {
            float tall = reliefHere.r * uReliefDepth;
            vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
            vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
            float det = dot(sx, r1) * (gl_FrontFacing ? 1.0 : -1.0);
            vec3 slope = sign(det) * (dFdx(tall) * r1 + dFdy(tall) * r2);
            normal = normalize(abs(det) * normal - slope);
          }`);
    };
    material.customProgramCacheKey = () => key + 'xroga-surface';
  }
  function dress(model) {
    const type = surfaceOf(model);
    if (!type) return;
    for (const lod of [model, model.close]) {
      if (lod) for (const part of lod.parts) if (!/eye|cornea|iris|wing|whisker|antenna/.test(part.part || '')) surface(part.mat, model, type, 1);
    }
  }

  function load(pack) {
    if (!packs.has(pack)) {
      const pending = lib.loadAnimalPack(base, pack).then((models) => {
        for (const model of models.values()) { lib.addCloseDetail(model); dress(model); }
        return models;
      });
      pending.catch(() => packs.delete(pack));
      packs.set(pack, pending);
    }
    return packs.get(pack);
  }

  // Words from a person ("horse", "Red Fox", "bear") to the kinds that match them, best first.
  function find(words) {
    const want = String(words).toLowerCase().trim().replace(/[\s_]+/g, '-');
    const score = (s) => (s.kind === want ? 4 : s.kind.endsWith('-' + want) ? 3 : s.name.toLowerCase().replace(/ /g, '-').includes(want) ? 2 : s.kind.includes(want) ? 1 : 0);
    return list.map((s) => [score(s), s]).filter((s) => s[0]).sort((a, b) => b[0] - a[0]).map((s) => s[1].kind);
  }

  async function create(kind, choices = {}) {
    const key = lib.animalSpecies[kind] ? kind : find(kind)[0];
    if (!key) throw new Error('wildlifeKit has no animal "' + kind + '". kinds() lists all ' + list.length + '.');
    const real = sculpted.has(key) && choices.sculpt !== false;
    const model = (await (real ? loadSculpt(key) : load(lib.animalSpecies[key].pack))).get(key);
    const size = choices.scale || 1;
    const at = choices.at || { x: 0, z: 0 };
    const heading = choices.heading || 0;
    // The library's own flat chart: x is forward, z is across. It is turned and moved to where the animal lives.
    const fx = Math.cos(heading), fz = Math.sin(heading);
    const toWorld = (x, z) => [at.x + (x * fx - z * fz) * size, at.z + (x * fz + z * fx) * size];
    const toChart = (wx, wz, out) => {
      const dx = (wx - at.x) / size, dz = (wz - at.z) / size;
      return out.set(dx * fx + dz * fz, dz * fx - dx * fz);
    };
    // A chart of its own for each member of a herd, so that every foot meets the ground where that animal is.
    const surface = (height, ox, oz) => lib.makeSurface({ origin: new THREE.Vector3(ox, 0, oz), height: (x, z) => { const [wx, wz] = toWorld(x + ox, z + oz); return height(wx, wz) / size; } });
    const ground = typeof choices.ground === 'function' ? choices.ground : () => choices.ground || 0;
    const water = typeof choices.water === 'function' ? choices.water : () => choices.water || 0;

    // Insects live around a spot: a flower, a branch, a lamp. choices.perch names it ({x, y, z} in the world),
    // and choices.height says how high above the ground they fly when nothing is named.
    const spot = (ox, oz, lift) => {
      const frame = lib.makeFrame();
      const named = choices.perch;
      const chart = named ? toChart(named.x, named.z, new THREE.Vector2()) : { x: ox, y: oz };
      const [wx, wz] = toWorld(chart.x, chart.y);
      frame.position.set(chart.x, named && named.y !== undefined ? named.y / size : ground(wx, wz) / size + lift, chart.y);
      return frame;
    };

    // moveTo() keeps where the game has had the animal, and the library plants its feet along that line.
    let trail = null, now = 0;
    const followed = (seconds, out) => {
      let i = trail.length - 1;
      while (i > 0 && trail[i - 1].t >= seconds) i--;
      const b = trail[i], a = trail[i - 1] || b;
      const span = b.t - a.t;
      const f = span > 0 ? Math.min(1.5, Math.max(0, (seconds - a.t) / span)) : 1;
      return toChart(a.x + (b.x - a.x) * f, a.z + (b.z - a.z) * f, out);
    };
    const route = choices.path ? (seconds, out) => { const p = choices.path(seconds); return toChart(p.x, p.z, out); } : undefined;

    const count = Math.max(1, Math.floor(choices.count || 1));
    // Room for bodies of this size, so that a herd of bison does not stand inside itself.
    const spread = choices.spread || model.radius * size * 1.8 * Math.sqrt(count);
    const object = new THREE.Group();
    object.name = 'wildlife:' + key;
    const holder = new THREE.Group();
    object.add(holder);
    const group = lib.makeAnimalGroup(holder, model, count);

    let activity = choices.activity, followPath = null;
    function motions() {
      return Array.from({ length: count }, (_, i) => {
        const angle = i * 2.399963, reach = count > 1 ? spread * Math.sqrt((i + 0.5) / count) / size : 0;
        const ox = Math.cos(angle) * reach, oz = Math.sin(angle) * reach;
        const own = followPath || route;
        const given = { model, phase: (i * 0.618034 + (choices.seed || 0) * 0.137) % 1, ground: surface(ground, ox, oz), water: surface(water, ox, oz) };
        const rest = spot(ox, oz, 0.15 / size);
        given.home = spot(ox, oz, (choices.height === undefined ? 0.6 : choices.height) / size);
        given.flower = given.perch = () => rest;
        if (own) given.path = own;
        if (activity) given.activity = activity;
        let sample;
        try {
          sample = lib.makeAnimalMotion(given);
        } catch (error) {
          if (!activity) throw error;
          console.warn('wildlifeKit: ' + key + ' cannot "' + activity + '" (' + error.message + '); using its own motion.');
          delete given.activity;
          sample = lib.makeAnimalMotion(given);
        }
        return sample;
      });
    }
    let samples = motions();
    const positions = Array.from({ length: count }, () => new THREE.Vector3(at.x, 0, at.z));
    const upright = new THREE.Vector3(0, 1, 0);
    const placed = Array.from({ length: count }, () => ({ pose: {}, forward: new THREE.Vector3(), up: new THREE.Vector3() }));

    return {
      kind: key,
      sculpted: real,
      // Where each one is in the world, after update(): for cameras, pick-ups, hunting and collisions.
      positions,
      get position() { return positions[0]; },
      name: lib.animalSpecies[key].name,
      object,
      play(next) { if (next !== activity) { activity = next; samples = motions(); } },
      moveTo(x, z, seconds = now) {
        if (!trail) {
          trail = [{ t: seconds - 1, x, z }];
          followPath = followed;
          samples = motions();
        }
        trail.push({ t: seconds, x, z });
        while (trail.length > 2 && trail[1].t < seconds - 8) trail.shift();
      },
      update(seconds, camera) {
        now = seconds;
        // A camera moved this frame has not told three.js yet: without this, animals in front of it are left out.
        if (camera) camera.updateMatrixWorld();
        group.reset(view.update(camera || unseen));
        for (let i = 0; i < samples.length; i++) {
          const sample = samples[i];
          // A head carrying antlers stops short of the ground, or the tines go into it.
          const low = choices.lookDown === undefined ? (activity === 'graze' && antlered.has(key) ? 0.62 : undefined) : choices.lookDown;
          const pose = sample(low === undefined ? { seconds } : { seconds, lookDown: low });
          if (!pose) continue;
          // The library places a body in the world, whatever its parent does: the chart is turned and moved here.
          const [wx, wz] = toWorld(pose.position.x, pose.position.z);
          positions[i].set(wx, pose.position.y * size, wz);
          const there = placed[i];
          Object.assign(there.pose, pose);
          there.pose.position = positions[i];
          there.pose.forward = there.forward.copy(pose.forward).applyAxisAngle(upright, -heading);
          there.pose.up = there.up.copy(pose.up).applyAxisAngle(upright, -heading);
          if (size !== 1) there.pose.scale = size * (pose.scale === undefined || pose.scale === null ? 1 : pose.scale);
          group.place(there.pose);
        }
        group.finish();
        let fresh = false;
        holder.traverse((o) => { if (o.isMesh && !o.userData.wild) { o.userData.wild = true; fresh = true; if (o.isSkinnedMesh) [].concat(o.material).forEach((m) => { m.shadowSide = THREE.BackSide; }); o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
        // One of the herd is what is looked at closely.
        if (fresh) watchModel(object, lib.animalSpecies[key].name, () => ({ middle: positions[0].clone(), size: model.span * size * 1.1 }));
      },
      dispose() { group.dispose(); object.removeFromParent(); },
    };
  }

  return { create, find, kinds: () => list.map((s) => s.kind), list };
}

export { wildlifeKit };
