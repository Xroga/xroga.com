/**
 * Real modelled creatures and people with skeletons and recorded movements, from Mesh2Motion (all art CC0), loaded
 * from GitHub at a fixed version. Xroga's own loader, player and smoothing.
 *
 * const dragon = await riggedCreature(THREE, { GLTFLoader, MeshoptDecoder }, 'dragon', { size: 8 });
 * scene.add(dragon.object); await dragon.play('fly-flap'); each frame dragon.update(dt). dragon.names lists its
 * movements; dragon.bones.head etc. can be turned or have things hung from them.
 */
const RIGGED_URL = 'https://raw.githubusercontent.com/Mesh2Motion/mesh2motion-app/342da14956893dab0d2a4687588c2ce09f423e01/static/assets/';
// [file, whose movements, longest side in metres]
const RIGGED_KINDS = {
  dragon: ['dragon/model', 'dragon', 9], trex: ['kaiju/variations/trex', 'kaiju', 8], kaiju: ['kaiju/model', 'kaiju', 12], spider: ['spider/model', 'spider', 1.6],
  shark: ['shark/model', 'shark', 4], whale: ['shark/variations/whale', 'shark', 14], snake: ['snake/model', 'snake', 2.4], horse: ['horse/model', 'horse', 2.4],
  eagle: ['bird/variations/eagle', 'bird', 2], seagull: ['bird/variations/seagull', 'bird', 1.2], bird: ['bird/model', 'bird', 0.6], fox: ['fox/model', 'fox', 1.1],
  dog: ['fox/variations/dog', 'fox', 1], cat: ['fox/variations/cat', 'fox', 0.7], panda: ['fox/variations/panda', 'fox', 1.7],
  man: ['human/model', 'human', 1.8], woman: ['human/variations/mannequin-female', 'human', 1.7], zombie: ['human/variations/zombie', 'human', 1.8],
  monster: ['human/variations/psx-monster', 'human', 2.2], demon: ['human/variations/psx-monster-05', 'human', 2.4], police: ['human/variations/psx-18-police', 'human', 1.8],
  policewoman: ['human/variations/psx-17-female-police', 'human', 1.7], doctor: ['human/variations/psx-26-doctor', 'human', 1.8], villager: ['human/variations/psx-32', 'human', 1.75],
  villagewoman: ['human/variations/psx-31-female', 'human', 1.65],
};
const RIGGED_MOVES = {
  bird: 'death flap glide hop idle land take-off walk',
  dragon: 'attack death fire-breath fly-flap fly-glide hurt idle land roar take-off walk',
  fox: 'bark bite death fall fetch flip howl idle-alert idle jump play-bow run scratch-ear shake-off sit sleep sneak swim trot walk',
  horse: 'death eating headbut idle kick lay-to-idle rear run sleep trot turn-left turn-right walk',
  human: 'angry attack-ground-pound backflip bow-pull-hold bow-pull bow-release bow burpee cheer-one-arms cheer-two-arms chest-open chop-tree chop-wood clapping climb-ladder climb-pipe climb-wall climbup-1m-rm confused consume-powerup consume crawl-rm crawl crouch-idle crouch-walk dab dagger-stab dance-arm-pump dance-body-roll dance-charleston dance-reach-hip dance-simple death-a death-b death-c death-d death-spin-rm defend dizzy dodge-back-rm dodge-back dodge-left-rm dodge-left dodge-right-rm dodge-right driving drumming drunk-walk dual-wield-combo dual-wield-cross-slash farm-harvest farm-plantseed farm-watering fighting-idle fighting-left-jab fighting-right-jab fishing-cast fishing-catch fishing-reel fixing-kneeling flying-forward-super flying-forward freefall glide golf-drive golf-idle greeting grenade-throw guitar-playing hammering head-nod help-one-arm help-two-arms hit-chest hit-head hit-knockback-rm hit-knockback idle-a idle-foldarms idle-hurt idle-lantern idle-listening idle-rail-call idle-rail idle-shakeoff idle-shield-break idle-shield idle-subtle idle-sword idle-talking idle-talkingphone idle-torch insult interact jog jump-2-rm jump-2 jump-air jump-attack jump-land jump-running jump-start jumping-jacks kick-breach kick-front kick-roundhouse kick-side kick-spin kneel knife-throw knock ladder-idle land-three-point laytoidle ledge-climb-up ledge-hang levitate-entrance levitate-idle meditate melee-hook-rec melee-hook mining moonwalk mount-idle ninjajump-idle ninjajump-land ninjajump-start one-hand-slash-combo one-hand-weapon-idle open-door overhandthrow pick-up pickup-table pistol-aim-down pistol-aim-neutral pistol-aim-up pistol-fire pistol-idle-aim pistol-idle pistol-prone pistol-reload-2 pistol-reload pistol-shoot pistol-walk polearm-idle polearm-run power-burst power-up pray punch-cross punch-jab push pushup reject rifle-fire rifle-idle rifle-reload rifle-run rifle-walk roll-rm roll rope-hang rope-pull rope-swing run-anime run-female run-stealth salute shield-dash-rm shield-oneshot shiver shovel-dig singing sit-ground-crying sit-ground-idle sitting-enter sitting-exit sitting-idle sitting-talking sitting-writing sleeping slide-exit slide-start slide spear-throw spear-thrust spell-simple-enter spell-simple-exit spell-simple-idle spell-simple-shoot sprint staff-combo staff-spin strafe-left strafe-right swim-2 swim-fwd swim-idle sword-attack-air-vertical sword-attack-rm sword-attack sword-block sword-dash-rm sword-regular-a-rec sword-regular-a sword-regular-b-rec sword-regular-b sword-regular-c-rm sword-regular-c sword-regular-combo texting-walk throw-ball tightrope-walk tired-hunched tired-kneeling tumbling turn-left-180 turn-left-90 turn-right-180 turn-right-90 two-hand-blast two-handed-horizontal-swing two-handed-overhead-slam victory-fist-pump victory walk-backwards walk-carry walk-cautious walk-female walk-formal walk-happy walk-injured walk-large walk-relaxed walk-stealth walk wall-run weapon-block weapon-draw yes zombie-idle-2 zombie-idle zombie-rise zombie-run zombie-scratch zombie-walk-2 zombie-walk-3 zombie-walk zombie-yell',
  kaiju: 'attack death hit idle roar swim tail-attack walk-rm walk',
  shark: 'bite dead-floating hit idle swim-horizontal swim-vertical',
  snake: 'bite coiled dance death hit idle sidewinding',
  spider: 'attack bite death-2 death eating hit idle jump threat-display walk',
};

/** Each triangle into four, the new points pushed out along the surface's curve; skin, texture places and colours follow. */
function smoothSkinned(THREE, geometry) {
  const names = ['position', 'normal', 'uv', 'color', 'skinIndex', 'skinWeight'].filter((n) => geometry.attributes[n]);
  const from = names.map((n) => geometry.attributes[n]);
  const count = geometry.attributes.position.count;
  const index = geometry.index ? Array.from(geometry.index.array) : Array.from({ length: count }, (_, i) => i);
  const data = from.map((a) => { const out = []; for (let i = 0; i < count; i += 1) for (let k = 0; k < a.itemSize; k += 1) out.push(k === 0 ? a.getX(i) : k === 1 ? a.getY(i) : k === 2 ? a.getZ(i) : a.getW(i)); return out; });
  const P = data[0], at = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
  // The curve is found from one direction per place, not per corner, so hard edges cannot pull apart.
  const key = (i) => at(i).map((v) => Math.round(v * 1e5)).join(), turned = new Map();
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [at(index[t]), at(index[t + 1]), at(index[t + 2])];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    for (let k = 0; k < 3; k += 1) { const id = key(index[t + k]), sum = turned.get(id) || [0, 0, 0]; turned.set(id, [sum[0] + n[0], sum[1] + n[1], sum[2] + n[2]]); }
  }
  for (const n of turned.values()) { const l = Math.hypot(...n) || 1; n[0] /= l; n[1] /= l; n[2] /= l; }
  const made = new Map(), skin = names.indexOf('skinIndex'), heft = names.indexOf('skinWeight');
  let total = count;
  const middle = (i, j) => {
    const id = i < j ? i + ':' + j : j + ':' + i;
    if (made.has(id)) return made.get(id);
    names.forEach((name, n) => {
      const size = from[n].itemSize, d = data[n];
      if (n === skin || n === heft) return;
      for (let k = 0; k < size; k += 1) d.push((d[i * size + k] + d[j * size + k]) / 2);
    });
    const a = at(i), b = at(j), na = turned.get(key(i)), nb = turned.get(key(j));
    if (na && nb) {
      const e = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], wa = e[0] * na[0] + e[1] * na[1] + e[2] * na[2], wb = -(e[0] * nb[0] + e[1] * nb[1] + e[2] * nb[2]);
      // A sharp fold is meant to stay sharp: there the middle is left on the straight line.
      if (na[0] * nb[0] + na[1] * nb[1] + na[2] * nb[2] > 0.3) for (let k = 0; k < 3; k += 1) P[total * 3 + k] -= (wa * na[k] + wb * nb[k]) / 8;
    }
    if (skin >= 0 && heft >= 0) {
      const sum = new Map();
      for (const v of [i, j]) for (let k = 0; k < 4; k += 1) { const w = data[heft][v * 4 + k]; if (w > 0) sum.set(data[skin][v * 4 + k], (sum.get(data[skin][v * 4 + k]) || 0) + w / 2); }
      const best = [...sum].sort((x, y) => y[1] - x[1]).slice(0, 4), all = best.reduce((s, x) => s + x[1], 0) || 1;
      for (let k = 0; k < 4; k += 1) { data[skin].push(best[k]?.[0] ?? 0); data[heft].push((best[k]?.[1] ?? 0) / all); }
    }
    made.set(id, total);
    return total++;
  };
  const faces = [];
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t], index[t + 1], index[t + 2]], ab = middle(a, b), bc = middle(b, c), ca = middle(c, a);
    faces.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
  const out = new THREE.BufferGeometry();
  names.forEach((name, n) => { const Kind = name === 'skinIndex' ? Uint16Array : Float32Array; out.setAttribute(name, new THREE.BufferAttribute(Kind.from(data[n]), from[n].itemSize)); });
  out.setIndex(faces);
  out.computeVertexNormals();
  return out;
}

// What a bone is, whoever named it: Mesh2Motion, Rocketbox (Bip01), Mixamo, VRM and the usual spellings.
function boneRole(raw) {
  let n = String(raw).toLowerCase().replace(/^(mixamorig\d*[:_]?|bip0?\d[ _]?|j_bip_|def[-_])/, '').replace(/leaf|_end$|nub/g, '#');
  if (n.includes('#')) return '';
  const side = /(^|[ _.-])(l|left)([ _.-]|$)|left/.test(n) ? 'L' : /(^|[ _.-])(r|right)([ _.-]|$)|right/.test(n) ? 'R' : /(^|[ _.-])c([ _.-]|$)/.test(n) ? '' : '';
  n = n.replace(/left|right/g, '').replace(/(^|[ _.-])[lrc](?=[ _.-]|$)/g, '$1').replace(/[ _.:-]/g, '');
  const finger = /(thumb|index|middle|ring|pinky|little)0?([123])/.exec(n) || /(thumb|index|middle|ring|little)(proximal|intermediate|distal)/.exec(n);
  if (finger) return side + finger[1].replace('little', 'pinky') + ({ proximal: 1, intermediate: 2, distal: 3 }[finger[2]] || finger[2]);
  const biped = /^finger([0-4])([12])?$/.exec(n);
  if (biped) return side + ['thumb', 'index', 'middle', 'ring', 'pinky'][biped[1]] + (Number(biped[2] || 0) + 1);
  if (/^(pelvis|hips?)$/.test(n)) return 'hips';
  if (/^(spine0?1?|spine)$/.test(n)) return 'spine';
  if (/^(spine1|spine02|chest)$/.test(n)) return 'spine1';
  if (/^(spine2|spine03|upperchest)$/.test(n)) return 'spine2';
  if (/^neck0?1?$/.test(n)) return 'neck';
  if (n === 'head') return 'head';
  if (/^(clavicle|shoulder)$/.test(n)) return side + 'collar';
  if (/^(upperarm|arm)$/.test(n)) return side + 'arm';
  if (/^(lowerarm|forearm)$/.test(n)) return side + 'fore';
  if (n === 'hand') return side + 'hand';
  if (/^(thigh|upleg|upperleg)$/.test(n)) return side + 'thigh';
  if (/^(calf|leg|lowerleg|shin)$/.test(n)) return side + 'shin';
  if (n === 'foot') return side + 'foot';
  if (/^(ball|toe0?|toebase|toes)$/.test(n)) return side + 'toe';
  return '';
}

/**
 * Lets any human figure with a skeleton (a realistic person from human(), a VRM avatar, any rigged GLB) make the
 * recorded movements of a source: const from = await riggedCreature(THREE, loaders, 'man'); const worn =
 * borrowMoves(THREE, from, person.object); await from.play('sword-attack'); each frame worn.update(dt), and nothing
 * else moves that figure. The source itself need not be in the scene.
 */
function borrowMoves(THREE, source, target) {
  const bonesOf = (root) => { const found = new Map(); root.traverse((o) => { const role = o.isBone ? boneRole(o.name) : ''; if (role && !found.has(role)) found.set(role, o); }); return found; };
  // The pose the skin was bound in, set bone against its parent bone, so that whatever turns the whole file stands is kept.
  const stand = (root) => root.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    const { bones, boneInverses } = o.skeleton;
    bones.forEach((bone, i) => {
      const up = bones.indexOf(bone.parent);
      if (up >= 0) boneInverses[up].clone().multiply(boneInverses[i].clone().invert()).decompose(bone.position, bone.quaternion, bone.scale);
    });
  });
  const theirs = bonesOf(source.model), mine = bonesOf(target);
  if (!mine.has('hips') || !theirs.has('hips')) throw new Error('borrowMoves needs two human skeletons; no hips bone was found');
  source.mixer.stopAllAction(); stand(source.model); stand(target);
  source.model.updateMatrixWorld(true); target.updateMatrixWorld(true);
  const turnOf = (o) => o.getWorldQuaternion(new THREE.Quaternion()), placeOf = (o) => o.getWorldPosition(new THREE.Vector3());
  // Everything is kept as seen from each figure's own root, so either may be moved or turned afterwards.
  const inRoot = (root, o) => turnOf(root).invert().multiply(turnOf(o));
  const spot = (root, o) => root.worldToLocal(placeOf(o));
  const facing = (root, bones) => { const l = bones.get('Lthigh') || bones.get('Larm'), r = bones.get('Rthigh') || bones.get('Rarm'); if (!l || !r) return 0; const d = spot(root, l).sub(spot(root, r)); return Math.atan2(-d.z, d.x); };
  const turned = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), facing(target, mine) - facing(source.object, theirs)), back = turned.clone().invert();
  const pairs = [];
  target.traverse((o) => { const role = o.isBone ? boneRole(o.name) : ''; if (role && mine.get(role) === o && theirs.has(role)) pairs.push({ to: o, from: theirs.get(role), rest: inRoot(target, o), was: inRoot(source.object, theirs.get(role)).invert() }); });
  // Figures are bound with their arms at different slopes (out level, or half down): each limb is first brought to the
  // source's slope, so that the same turn takes both to the same place.
  const along = (root, bones, from, to) => (bones.get(from) && bones.get(to) ? spot(root, bones.get(to)).sub(spot(root, bones.get(from))).normalize() : null);
  for (const one of pairs) {
    const role = boneRole(one.to.name), next = { arm: 'fore', fore: 'hand', hand: 'middle1', thigh: 'shin', shin: 'foot' }[role.slice(1)];
    if (!next) continue;
    // A hand with no middle finger follows its forearm.
    const [from, to] = [role, role[0] + next];
    const have = along(target, mine, from, to), want = along(source.object, theirs, from, to);
    if (have && want) one.rest.premultiply(new THREE.Quaternion().setFromUnitVectors(have.applyQuaternion(turned.clone().invert()), want).premultiply(turned).multiply(turned.clone().invert()));
  }
  const hips = mine.get('hips'), their = theirs.get('hips'), start = spot(source.object, their), home = spot(target, hips), scale = (home.y || 1) / (start.y || 1);
  const delta = new THREE.Quaternion(), want = new THREE.Quaternion();
  source.restart();
  return {
    bones: pairs.length,
    update(dt) {
      source.update(dt);
      source.model.updateMatrixWorld(true);
      target.updateWorldMatrix(true, true);
      const root = turnOf(target);
      for (const { to, from, rest, was } of pairs) {
        delta.copy(inRoot(source.object, from)).multiply(was);
        want.copy(root).multiply(turned).multiply(delta).multiply(back).multiply(rest);
        to.quaternion.copy(turnOf(to.parent).invert()).multiply(want);
        to.updateWorldMatrix(false, false);
        if (to === hips) {
          const moved = spot(source.object, their).sub(start).applyQuaternion(turned).multiplyScalar(scale).add(home);
          to.position.copy(to.parent.worldToLocal(target.localToWorld(moved)));
          to.updateWorldMatrix(false, false);
        }
      }
    },
  };
}

async function riggedCreature(THREE, loaders, kind = 'dragon', { size, height, detail = 1, colour, roughness, normalMap, move = 'idle', base = RIGGED_URL } = {}) {
  const found = RIGGED_KINDS[kind];
  if (!found) throw new Error('riggedCreature has ' + Object.keys(RIGGED_KINDS).join(', ') + ', not ' + kind);
  const GLTFLoader = loaders?.GLTFLoader || loaders;
  if (!GLTFLoader) throw new Error('riggedCreature needs { GLTFLoader, MeshoptDecoder } from three/addons');
  const loader = new GLTFLoader();
  if (loaders.MeshoptDecoder) loader.setMeshoptDecoder(loaders.MeshoptDecoder);
  const [file, family, longest] = found;
  const gltf = await loader.loadAsync(base + file + '.glb');
  const model = gltf.scene, bones = {};
  model.traverse((o) => {
    if (o.isBone) bones[o.name] = o;
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = true; o.frustumCulled = false;
    for (let i = 0; i < detail && o.geometry.attributes.position.count < 60000; i += 1) o.geometry = smoothSkinned(THREE, o.geometry);
    for (const m of [o.material].flat()) {
      if (colour) m.color?.set(colour);
      if (roughness !== undefined) m.roughness = roughness;
      if (normalMap) m.normalMap = normalMap;
      if (m.map) m.map.anisotropy = 8;
      m.needsUpdate = true;
    }
  });
  const object = new THREE.Group(); object.name = kind; object.add(model);
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model, true), span = box.getSize(new THREE.Vector3()), middle = box.getCenter(new THREE.Vector3());
  const k = height ? height / (span.y || 1) : (size || longest) / (Math.max(span.x, span.y, span.z) || 1);
  model.scale.multiplyScalar(k);
  model.position.set(-middle.x * k, -box.min.y * k, -middle.z * k);
  const mixer = new THREE.AnimationMixer(model), clips = new Map(), names = (RIGGED_MOVES[family] || '').split(' ').filter(Boolean);
  let now = null, asked = 0;
  const pick = (name) => names.find((n) => n === name) || names.find((n) => n.startsWith(name + '-')) || names.find((n) => n.includes(name));
  const fetchClip = (name) => {
    if (!clips.has(name)) clips.set(name, loader.loadAsync(base + family + '/animations/' + name + '.glb').then((g) => g.animations[0]));
    return clips.get(name);
  };
  const me = {
    object, model, mixer, bones, names, kind,
    get playing() { return now?.name; },
    /** Takes up the movement again after all were stopped. */
    restart() { if (now) now.action.reset().play(); },
    /** Loads ahead of time so that a movement starts at once when asked for. */
    load: (...wanted) => Promise.all(wanted.map((w) => pick(w)).filter(Boolean).map(fetchClip)),
    /** play('walk'); play('attack', { once: true, then: 'idle' }); speed makes it faster or slower. */
    async play(wanted, { fade = 0.25, once = false, then, speed = 1 } = {}) {
      const name = pick(wanted);
      if (!name) return false;
      const turn = ++asked, clip = await fetchClip(name);
      // A later order given while this one loaded wins.
      if (turn !== asked) return false;
      if (now?.name === name && !once) { now.action.timeScale = speed; return true; }
      const action = mixer.clipAction(clip);
      action.reset(); action.enabled = true; action.timeScale = speed; action.clampWhenFinished = once;
      action.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity);
      action.play();
      if (now && now.action !== action) now.action.crossFadeTo(action, fade, false);
      now = { name, action, then: once ? then : null };
      return true;
    },
    update(dt) {
      mixer.update(dt);
      if (now?.then && now.action.time >= now.action.getClip().duration - 1e-3) { const next = now.then; now.then = null; me.play(next); }
    },
  };
  await me.play(move, { fade: 0 });
  return me;
}

export { riggedCreature, smoothSkinned, borrowMoves, boneRole, RIGGED_KINDS, RIGGED_MOVES };
