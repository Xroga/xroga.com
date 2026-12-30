// The part of xroga-wildlife a game calls. It is pasted after the animaJS bundle by scripts/xroga/vendor-wildlife.mjs,
// which provides wildlifeLibrary(THREE) and WILDLIFE_BASE.

function wildlifeKit(THREE, options = {}) {
  const lib = wildlifeLibrary(THREE);
  const base = options.base || WILDLIFE_BASE;
  const packs = new Map();
  const view = lib.makeAnimalView({ nearSpans: 14, maxDistance: options.maxDistance || 250 });
  const unseen = new THREE.PerspectiveCamera();
  const list = Object.values(lib.animalSpecies).map((s) => ({ kind: s.key, name: s.name, latin: s.latin, pack: s.pack }));

  function load(pack) {
    if (!packs.has(pack)) {
      const pending = lib.loadAnimalPack(base, pack).then((models) => {
        for (const model of models.values()) lib.addCloseDetail(model);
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
    const model = (await load(lib.animalSpecies[key].pack)).get(key);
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
    object.scale.setScalar(size);
    object.position.set(at.x, 0, at.z);
    object.rotation.y = -heading;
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

    return {
      kind: key,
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
        group.reset(view.update(camera || unseen));
        for (const sample of samples) {
          const pose = sample({ seconds });
          if (pose) group.place(pose);
        }
        group.finish();
        holder.traverse((o) => { if (o.isMesh && !o.userData.wild) { o.userData.wild = true; o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; } });
      },
      dispose() { group.dispose(); object.removeFromParent(); },
    };
  }

  return { create, find, kinds: () => list.map((s) => s.kind), list };
}

export { wildlifeKit };
