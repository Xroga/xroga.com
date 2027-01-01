/**
 * Bones for a model that has none, so a plain statue of a person can stand, walk and be driven by a camera. Xroga's own
 * code (the established automatic riggers are GPL and are not used). It expects an upright person, arms out or down,
 * facing -z or +z, and places bones by proportion: good for stylised and simple figures, not for fine hands or faces.
 */

/* name: [parent, height, side]; height is a share of the whole, side a share of the half width of the arms. */
const BONES = {
  hips: [null, 0.53, 0], spine: ['hips', 0.62, 0], chest: ['spine', 0.72, 0], neck: ['chest', 0.83, 0], head: ['neck', 0.88, 0], crown: ['head', 1, 0],
  leftArm: ['chest', 0.8, 1], leftForeArm: ['leftArm', 0.8, 1], leftHand: ['leftForeArm', 0.8, 1], leftFingers: ['leftHand', 0.8, 1],
  rightArm: ['chest', 0.8, -1], rightForeArm: ['rightArm', 0.8, -1], rightHand: ['rightForeArm', 0.8, -1], rightFingers: ['rightHand', 0.8, -1],
  leftLeg: ['hips', 0.5, 1], leftShin: ['leftLeg', 0.28, 1], leftFoot: ['leftShin', 0.05, 1], leftToe: ['leftFoot', 0.02, 1],
  rightLeg: ['hips', 0.5, -1], rightShin: ['rightLeg', 0.28, -1], rightFoot: ['rightShin', 0.05, -1], rightToe: ['rightFoot', 0.02, -1],
};
const ENDS = new Set(['crown', 'leftFingers', 'rightFingers', 'leftToe', 'rightToe']);

/** Where each joint goes in a model of this box, arms held out ('T') or down ('down'). */
function joints(min, max, pose, shoulder) {
  const high = max[1] - min[1], mid = [(min[0] + max[0]) / 2, (min[2] + max[2]) / 2], reach = (max[0] - min[0]) / 2, out = {};
  const edge = shoulder || high * 0.11;
  for (const [name, [, up, side]] of Object.entries(BONES)) {
    let x = 0, y = min[1] + up * high, z = mid[1];
    if (/Arm|Hand|Fingers/.test(name)) {
      const along = /Fingers/.test(name) ? reach : /Hand/.test(name) ? edge + (reach - edge) * 0.82 : /ForeArm/.test(name) ? edge + (reach - edge) * 0.45 : edge;
      if (pose === 'down') { x = side * Math.min(reach, high * 0.13); y = min[1] + high * (/Fingers/.test(name) ? 0.38 : /Hand/.test(name) ? 0.46 : /ForeArm/.test(name) ? 0.62 : 0.8); }
      else x = side * along;
    } else if (side) x = side * high * 0.055;
    if (/Toe/.test(name)) z = mid[1] - high * 0.08;
    out[name] = [mid[0] + x, y, z];
  }
  return out;
}

/* Half the width of the body below the arms: where the shoulders are. */
function torsoHalf(meshes, min, max) {
  const high = max[1] - min[1], mid = (min[0] + max[0]) / 2; let widest = 0;
  for (const mesh of meshes) {
    const pos = mesh.geometry.attributes.position, m = mesh.matrixWorld.elements;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), up = (m[1] * x + m[5] * y + m[9] * z + m[13] - min[1]) / high;
      if (up > 0.56 && up < 0.72) widest = Math.max(widest, Math.abs(m[0] * x + m[4] * y + m[8] * z + m[12] - mid));
    }
  }
  return widest > high * 0.05 && widest < high * 0.2 ? widest : high * 0.11;
}

/* How far a point is from the stretch between two joints. */
function fromSegment(p, a, b) {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ap = [p[0] - a[0], p[1] - a[1], p[2] - a[2]];
  const t = Math.max(0, Math.min(1, (ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / (ab[0] ** 2 + ab[1] ** 2 + ab[2] ** 2 || 1)));
  return Math.hypot(ap[0] - ab[0] * t, ap[1] - ab[1] * t, ap[2] - ab[2] * t);
}

/** Which bones move each corner, and by how much: the two nearest, the nearer far more. */
function skinWeights(points, places, names, pose) {
  const spans = names.filter((n) => !ENDS.has(n)).map((name) => ({ at: names.indexOf(name), name, from: places[name], to: places[names.find((c) => BONES[c][0] === name && !(name === 'chest' && c !== 'neck') && !(name === 'hips' && c !== 'spine')) || name] }));
  const edge = Math.abs(places.leftArm[0] - places.hips[0]), middle = places.hips[0];
  return points.map((p) => {
    // With the arms held out, what is wider than the shoulders is arm and what is not is body.
    const arm = pose === 'T' && Math.abs(p[0] - middle) > edge * 1.04 && p[1] > places.spine[1];
    const near = spans
      .filter((s) => pose !== 'T' || arm === /Arm|Hand/.test(s.name))
      // A limb never takes hold of the other side of the body.
      .filter((s) => !(/^left/.test(s.name) && p[0] < places.hips[0] - 0.02) && !(/^right/.test(s.name) && p[0] > places.hips[0] + 0.02))
      .map((s) => [s.at, 1 / (fromSegment(p, s.from, s.to) ** 4 + 1e-8)]).sort((a, b) => b[1] - a[1]).slice(0, 2);
    const total = near.reduce((sum, [, w]) => sum + w, 0);
    return [[near[0][0], near[1]?.[0] ?? 0], [near[0][1] / total, near[1] ? near[1][1] / total : 0]];
  });
}

/* Standing, walking and running as turns of the bones over one loop. [bone, axis, swing, phase, lean] */
function movements(THREE, bones, pose) {
  const rest = pose === 'down' ? 0 : 1.35;
  const make = (name, seconds, swings) => {
    const times = Array.from({ length: 17 }, (_, i) => (i / 16) * seconds);
    const tracks = swings.map(([bone, axis, swing, phase = 0, lean = 0]) => {
      const values = times.flatMap((t) => {
        const turn = new THREE.Euler(); turn[axis] = lean + swing * Math.sin((t / seconds) * Math.PI * 2 + phase);
        const q = new THREE.Quaternion().setFromEuler(turn);
        // Arms held out are first brought down to the sides.
        if (rest && /^(left|right)Arm$/.test(bone)) q.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), bone[0] === 'l' ? -rest : rest));
        return q.toArray();
      });
      return new THREE.QuaternionKeyframeTrack(`${bones[bone].name}.quaternion`, times, values);
    });
    return new THREE.AnimationClip(name, seconds, tracks);
  };
  const step = (leg, arm, knee) => [['leftLeg', 'x', leg], ['rightLeg', 'x', leg, Math.PI], ['leftShin', 'x', knee / 2, 1.6, knee / 2], ['rightShin', 'x', knee / 2, 1.6 + Math.PI, knee / 2], ['leftArm', 'x', arm, Math.PI], ['rightArm', 'x', arm], ['spine', 'y', 0.05]];
  return [
    make('idle', 3, [['spine', 'x', 0.02], ['head', 'y', 0.08], ['leftArm', 'x', 0.03], ['rightArm', 'x', 0.03, Math.PI]]),
    make('walk', 1.1, step(0.45, 0.3, -0.8)),
    make('run', 0.7, step(0.85, 0.75, -1.5)),
  ];
}

/* A four-legged body from its box: long the way it lies, the head at the end that stands higher. Places are [along,
 * up, across] shares: along from the tail (-1) to the nose (1), up of the height, across of half the width. */
const FOUR_LEG_BONES = {
  hips: [null, -0.45, 0.66, 0], spine: ['hips', 0, 0.66, 0], chest: ['spine', 0.42, 0.66, 0], neck: ['chest', 0.62, 0.74, 0], head: ['neck', 0.78, 0.86, 0], nose: ['head', 1, 0.82, 0],
  tail: ['hips', -0.68, 0.68, 0], tailTip: ['tail', -1, 0.55, 0],
  ...Object.fromEntries([['frontLeft', 'chest', 0.42, 1], ['frontRight', 'chest', 0.42, -1], ['backLeft', 'hips', -0.45, 1], ['backRight', 'hips', -0.45, -1]].flatMap(([leg, on, along, side]) => [
    [leg + 'Leg', [on, along, 0.5, 0.55 * side]], [leg + 'Shin', [leg + 'Leg', along, 0.27, 0.55 * side]], [leg + 'Foot', [leg + 'Shin', along, 0.04, 0.55 * side]]])),
};

function fourRig(THREE, model) {
  const meshes = []; model.traverse((n) => { if (n.isMesh) meshes.push(n); });
  const all = meshes.map((mesh) => mesh.geometry.clone().applyMatrix4(mesh.matrixWorld));
  const box = new THREE.Box3().setFromObject(model), min = box.min.toArray(), max = box.max.toArray();
  const long = max[0] - min[0] > max[2] - min[2] ? 0 : 2, wide = 2 - long, mid = (min[long] + max[long]) / 2, half = (max[long] - min[long]) / 2 || 1, high = max[1] - min[1] || 1, centre = (min[wide] + max[wide]) / 2, side = (max[wide] - min[wide]) / 2 || 1;
  const top = [min[1], min[1]];
  for (const g of all) { const pos = g.attributes.position; for (let i = 0; i < pos.count; i += 1) { const v = [pos.getX(i), pos.getY(i), pos.getZ(i)], along = (v[long] - mid) / half; if (Math.abs(along) > 0.6) { const end = along > 0 ? 1 : 0; top[end] = Math.max(top[end], v[1]); } } }
  const ahead = top[1] >= top[0] ? 1 : -1;
  /* The animal's left, seen from where its nose points. */
  const left = long === 2 ? ahead : -ahead;
  const names = Object.keys(FOUR_LEG_BONES), places = {}, bones = {};
  for (const name of names) {
    const [, along, up, across] = FOUR_LEG_BONES[name], at = [0, min[1] + up * high, 0];
    at[long] = mid + along * ahead * half; at[wide] = centre + across * left * side; places[name] = at;
    bones[name] = new THREE.Bone(); bones[name].name = name;
  }
  for (const name of names) { const [parent] = FOUR_LEG_BONES[name], at = places[name], from = parent ? places[parent] : [0, 0, 0]; bones[name].position.set(at[0] - from[0], at[1] - from[1], at[2] - from[2]); if (parent) bones[parent].add(bones[name]); }
  const scene = new THREE.Group(); scene.add(bones.hips); scene.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(names.map((n) => bones[n]));
  const ends = new Set(['nose', 'tailTip']), spans = names.filter((n) => !ends.has(n)).map((name) => ({ name, at: names.indexOf(name), from: places[name], to: places[names.find((c) => FOUR_LEG_BONES[c][0] === name && !(name === 'hips' && c !== 'spine') && !(name === 'chest' && c !== 'neck')) || name] }));
  meshes.forEach((mesh, m) => {
    const geometry = all[m], pos = geometry.attributes.position, index = [], weight = [];
    for (let i = 0; i < pos.count; i += 1) {
      const p = [pos.getX(i), pos.getY(i), pos.getZ(i)], up = (p[1] - min[1]) / high, forward = ((p[long] - mid) * ahead) / half, toLeft = ((p[wide] - centre) * left) / side;
      // Below the belly a point belongs to the one leg in its quarter; above it, to the body.
      const leg = up < 0.45 ? (forward > 0 ? 'front' : 'back') + (toLeft > 0 ? 'Left' : 'Right') : '';
      const near = spans.filter((sp) => (leg ? sp.name.startsWith(leg) : !/^(front|back)/.test(sp.name) || (up < 0.58 && /Leg$/.test(sp.name) && (sp.name.startsWith('front') === forward > 0) && (sp.name.includes('Left') === toLeft > 0))))
        .map((sp) => [sp.at, 1 / (fromSegment(p, sp.from, sp.to) ** 4 + 1e-8)]).sort((a, b) => b[1] - a[1]).slice(0, 2);
      const total = near.reduce((sum, [, w]) => sum + w, 0);
      index.push(near[0][0], near[1]?.[0] ?? 0, 0, 0); weight.push(near[0][1] / total, near[1] ? near[1][1] / total : 0, 0, 0);
    }
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(index, 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4));
    const skin = new THREE.SkinnedMesh(geometry, mesh.material); skin.castShadow = true; scene.add(skin); skin.bind(skeleton);
  });
  /* A leg swings about the line across the body; a positive turn about it takes a hanging leg backwards. */
  const axis = new THREE.Vector3(); axis.setComponent(wide, left);
  const make = (name, seconds, swings) => {
    const times = Array.from({ length: 17 }, (_, i) => (i / 16) * seconds);
    return new THREE.AnimationClip(name, seconds, swings.map(([bone, swing, at = 0, lean = 0, round = 'side']) => new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, times.flatMap((t) => new THREE.Quaternion().setFromAxisAngle(round === 'up' ? new THREE.Vector3(0, 1, 0) : axis, lean + swing * Math.sin((t / seconds + at) * Math.PI * 2)).toArray()))));
  };
  /* at: where in the stride each foot is, as shares of it. */
  const stride = (swing, bend, at) => Object.entries(at).flatMap(([leg, when]) => [[leg + 'Leg', swing, when], [leg + 'Shin', bend, when + 0.25, /^front/.test(leg) ? bend : -bend]]);
  const animations = [
    make('idle', 3.2, [['neck', 0.05], ['head', 0.06, 0.3], ['tail', 0.35, 0, 0, 'up']]),
    make('walk', 1.2, [...stride(0.34, 0.28, { backLeft: 0, frontLeft: 0.75, backRight: 0.5, frontRight: 0.25 }), ['neck', 0.05, 0.1], ['tail', 0.2, 0, 0, 'up']]),
    make('run', 0.6, [...stride(0.7, 0.5, { backLeft: 0, backRight: 0.1, frontLeft: 0.5, frontRight: 0.6 }), ['spine', 0.14, 0.2], ['neck', 0.12, 0.5], ['tail', 0.25, 0.3]]),
  ];
  return { scene, bones, pose: 'four', ahead: [long === 0 ? ahead : 0, 0, long === 2 ? ahead : 0], animations };
}

/* A body with no legs (fish, snake, eel, worm) bends along its length; a winged one (bird, bat, dragon) beats two wings
 * out to its sides. Both are read from the model's box alone. */
function waveRig(THREE, model, wings) {
  const meshes = []; model.traverse((n) => { if (n.isMesh) meshes.push(n); });
  const all = meshes.map((mesh) => mesh.geometry.clone().applyMatrix4(mesh.matrixWorld));
  const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3()).toArray(), mid = box.getCenter(new THREE.Vector3()).toArray();
  // Wings are usually the widest thing about a bird, so its body is the other way.
  const widest = size[0] > size[2] ? 0 : 2, long = wings ? 2 - widest : widest, wide = 2 - long, half = size[long] / 2 || 1, span = size[wide] / 2 || 1;
  const scene = new THREE.Group(), bones = {}, list = [];
  const bone = (name, parent, at, from) => { const b = new THREE.Bone(); b.name = name; b.position.set(at[0] - from[0], at[1] - from[1], at[2] - from[2]); (parent || scene).add(b); bones[name] = b; list.push(b); return b; };
  const point = (along, across = 0) => { const at = [...mid]; at[long] = mid[long] + along * half; at[wide] = mid[wide] + across * span; return at; };
  const count = wings ? 1 : 9, places = Array.from({ length: count }, (_, i) => point(count > 1 ? 1 - (i / (count - 1)) * 2 : 0));
  places.forEach((at, i) => bone(wings ? 'body' : 'spine' + i, i ? bones['spine' + (i - 1)] : null, at, i ? places[i - 1] : [0, 0, 0]));
  if (wings) for (const [name, side] of [['Left', 1], ['Right', -1]]) { bone('wing' + name, bones.body, point(0, side * 0.14), point(0)); bone('wingTip' + name, bones['wing' + name], point(0, side * 0.55), point(0, side * 0.14)); }
  scene.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(list);
  meshes.forEach((mesh, m) => {
    const geometry = all[m], pos = geometry.attributes.position, index = [], weight = [];
    for (let i = 0; i < pos.count; i += 1) {
      const p = [pos.getX(i), pos.getY(i), pos.getZ(i)];
      let first = 0, second = 0, share = 0;
      if (wings) {
        const across = (p[wide] - mid[wide]) / span, far = Math.abs(across), wing = across > 0 ? 1 : 3;
        if (far > 0.14) { first = wing; second = wing + 1; share = Math.min(1, Math.max(0, (far - 0.45) * 5)); if (far < 0.22) { second = 0; share = (0.22 - far) / 0.08; } }
      } else {
        const place = Math.min(count - 1, Math.max(0, ((1 - (p[long] - mid[long]) / half) / 2) * (count - 1)));
        first = Math.floor(place); second = Math.min(count - 1, first + 1); share = place - first;
      }
      index.push(first, second, 0, 0); weight.push(1 - share, share, 0, 0);
    }
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(index, 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weight, 4));
    const skin = new THREE.SkinnedMesh(geometry, mesh.material); skin.castShadow = true; scene.add(skin); skin.bind(skeleton);
  });
  const forward = new THREE.Vector3(); forward.setComponent(long, 1);
  const up = new THREE.Vector3(0, 1, 0);
  const make = (name, seconds, turns) => {
    const times = Array.from({ length: 25 }, (_, i) => (i / 24) * seconds);
    return new THREE.AnimationClip(name, seconds, turns.map(([joint, axis, swing, late]) => new THREE.QuaternionKeyframeTrack(`${joint}.quaternion`, times, times.flatMap((t) => new THREE.Quaternion().setFromAxisAngle(axis, swing * Math.sin((t / seconds - late) * Math.PI * 2)).toArray()))));
  };
  // A wing to the far side turns the other way about the body's length to go up.
  const lift = wide === 0 ? (long === 2 ? 1 : -1) : long === 0 ? -1 : 1;
  const beats = (swing) => [['wingLeft', forward, swing * lift, 0], ['wingRight', forward, -swing * lift, 0], ['wingTipLeft', forward, swing * 0.7 * lift, 0.12], ['wingTipRight', forward, -swing * 0.7 * lift, 0.12]];
  // The bend starts small at the head and grows toward the tail, each joint a little after the one before.
  const swim = (swing) => Array.from({ length: count }, (_, i) => ['spine' + i, up, swing * (0.25 + i / count), i * 0.12]);
  const animations = wings ? [make('idle', 2.4, beats(0.12)), make('walk', 0.9, beats(0.6)), make('run', 0.45, beats(0.8))]
    : [make('idle', 3, swim(0.07)), make('walk', 1.2, swim(0.2)), make('run', 0.55, swim(0.28))];
  return { scene, bones, pose: wings ? 'wings' : 'wave', animations };
}

/**
 * Gives a model a skeleton and movements: const rigged = autoRig(THREE, meshOrGroup, { pose: 'T' or 'down' }). The
 * result is what actor() takes: const hero = actor(THREE, rigged, { high: 1.8 }); hero.move(...). Also usable with
 * followPose() for camera motion capture. bones holds them by name.
 * For a four-legged model (horse, dog, cat, cow, a beast) give { legs: 4 }: it gets idle, walk and a gallop, and
 * ahead says which way its nose points. { legs: 0 } is for a fish or snake (it swims or slithers) and
 * { wings: true } for a bird, bat or dragon (it beats its wings); they get idle, walk and run too.
 */
function autoRig(THREE, model, { pose, legs = 2, wings = false } = {}) {
  model.updateMatrixWorld(true);
  if (wings || legs === 0) return waveRig(THREE, model, wings);
  if (legs === 4) return fourRig(THREE, model);
  const meshes = []; model.traverse((n) => { if (n.isMesh) meshes.push(n); });
  if (!meshes.length) throw new Error('There is no mesh in this model to give bones to');
  const box = new THREE.Box3().setFromObject(model), min = box.min.toArray(), max = box.max.toArray();
  const stance = pose || (max[0] - min[0] > (max[1] - min[1]) * 0.55 ? 'T' : 'down');
  const places = joints(min, max, stance, torsoHalf(meshes, min, max)), names = Object.keys(BONES), bones = {};
  for (const name of names) { bones[name] = new THREE.Bone(); bones[name].name = name; }
  for (const name of names) {
    const [parent] = BONES[name], at = places[name], from = parent ? places[parent] : [0, 0, 0];
    bones[name].position.set(at[0] - from[0], at[1] - from[1], at[2] - from[2]);
    if (parent) bones[parent].add(bones[name]);
  }
  const scene = new THREE.Group(); scene.add(bones.hips); scene.updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(names.map((n) => bones[n]));
  for (const mesh of meshes) {
    const geometry = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld), pos = geometry.attributes.position;
    const points = Array.from({ length: pos.count }, (_, i) => [pos.getX(i), pos.getY(i), pos.getZ(i)]), weights = skinWeights(points, places, names, stance);
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(weights.flatMap(([i]) => [...i, 0, 0]), 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights.flatMap(([, w]) => [...w, 0, 0]), 4));
    const skin = new THREE.SkinnedMesh(geometry, mesh.material); skin.castShadow = true; scene.add(skin); skin.bind(skeleton);
  }
  return { scene, bones, pose: stance, animations: movements(THREE, bones, stance) };
}

/* The names the common skeletons give each part: Mixamo, Rocketbox, autoRig and the usual game exports. */
const POSE_PARTS = { hips: /^(hips|pelvis)$/, spine: /^spine0?1?$/, chest: /^(chest|spine0?[23])$/, neck: /^neck0?1?$/, head: /^head$/, Arm: /^(arm|upperarm)$/, ForeArm: /^(forearm|lowerarm)$/, Hand: /^hand$/, Leg: /^(upleg|upperleg|thigh)$/, Shin: /^(shin|calf|lowerleg)$/, Foot: /^foot$/ };
const POSE_LIMBS = ['leftArm', 'leftForeArm', 'leftHand', 'rightArm', 'rightForeArm', 'rightHand', 'leftLeg', 'leftShin', 'leftFoot', 'rightLeg', 'rightShin', 'rightFoot'];
/* Standing easy, x to the character's right, y up, z ahead: what a limb does when no pose says otherwise. */
const POSE_EASY = { leftArm: [-0.14, -1, 0], leftForeArm: [-0.08, -1, 0.12], rightArm: [0.14, -1, 0], rightForeArm: [0.08, -1, 0.12], leftLeg: [-0.03, -1, 0], leftShin: [-0.02, -1, -0.02], rightLeg: [0.03, -1, 0], rightShin: [0.02, -1, -0.02] };

function posePartsOf(root) {
  const all = [];
  root.traverse((node) => { if (node.name) all.push(node); });
  const found = {};
  // Real bones first: a mesh or group may share a part's name.
  for (const node of all.sort((a, b) => Number(!a.isBone) - Number(!b.isBone))) {
    let name = node.name.toLowerCase().replace(/^.*:|mixamorig\d*|bip0?0?1|armature/g, '').replace(/[\s_.\-]+/g, ' ').trim();
    let side = '';
    const sided = /^(left|right|l|r)\s+|\s+(left|right|l|r)$|^(left|right)/.exec(name);
    if (sided) { side = (sided[1] || sided[2] || sided[3])[0] === 'l' ? 'left' : 'right'; name = name.replace(sided[0], ''); }
    name = name.replace(/\s+/g, '');
    // In Mixamo and its like "Leg" is the shin and "UpLeg" the thigh; autoRig calls the thigh "Leg".
    if (name === 'leg') name = all.some((o) => /up.?leg/i.test(o.name)) ? 'shin' : 'thigh';
    for (const [part, like] of Object.entries(POSE_PARTS)) {
      const limb = /^[A-Z]/.test(part);
      if (limb !== Boolean(side) || !like.test(name)) continue;
      found[limb ? side + part : part] ??= node;
    }
  }
  return found;
}

/**
 * A movement nobody recorded, written as poses: const clip = poseClip(THREE, hero, [{ t: 0 }, { t: 0.3, rightArm:
 * [0.3, 0.8, -0.4], chest: [-10, 35, 0] }, { t: 0.55, rightArm: [-0.4, -0.2, 1], chest: [20, -30, 0], rise: -0.08 }]);
 * then hero.teach('slash', clip); hero.act('slash'). A limb is the direction it points: x to the character's right,
 * y up, z ahead. hips, spine, chest, neck and head are [bend forward, turn right, lean right] in degrees. rise moves
 * the hips up (or down) and ahead moves them forward, both as shares of the hip height. A part a pose leaves out keeps
 * what the pose before it had. Works on any person with a skeleton, whatever it stands in when it is loaded.
 */
function poseClip(THREE, person, poses, { name = 'move' } = {}) {
  const root = person.root || person.scene || person, parts = posePartsOf(root);
  if (!parts.hips) throw new Error('This model has no skeleton with hips to pose');
  person.mixer?.stopAllAction();
  root.updateMatrixWorld(true);
  const at = (node) => node.getWorldPosition(new THREE.Vector3()), turnOf = (node) => node.getWorldQuaternion(new THREE.Quaternion());
  const pair = parts.leftLeg && parts.rightLeg ? 'Leg' : 'Arm', up = new THREE.Vector3(0, 1, 0);
  if (!parts['left' + pair] || !parts['right' + pair]) throw new Error('This skeleton has no left and right limbs to tell its front from its back');
  const right = at(parts['right' + pair]).sub(at(parts['left' + pair])).setY(0).normalize(), front = new THREE.Vector3().crossVectors(up, right);
  const rest = new Map(Object.values(parts).map((node) => [node, { q: node.quaternion.clone(), p: node.position.clone() }]));
  const high = at(parts.hips).y - Math.min(...Object.values(parts).map((node) => at(node).y)) || 1;
  /* Turns a bone by a turn measured in the world, keeping what its parents have already done. */
  const put = (node, turn) => { const world = turn.multiply(turnOf(node)); node.quaternion.copy(turnOf(node.parent).invert().multiply(world)); node.updateMatrixWorld(true); };
  const angle = (axis, degrees) => new THREE.Quaternion().setFromAxisAngle(axis, (degrees * Math.PI) / 180);
  const sorted = [...poses].sort((a, b) => a.t - b.t), times = sorted.map((pose) => pose.t), turns = new Map([...rest.keys()].map((node) => [node, []])), places = [];
  const held = { ...POSE_EASY };
  for (const pose of sorted) {
    Object.assign(held, pose);
    for (const [node, { q, p }] of rest) { node.quaternion.copy(q); node.position.copy(p); }
    root.updateMatrixWorld(true);
    const moved = at(parts.hips).addScaledVector(up, (held.rise || 0) * high).addScaledVector(front, (held.ahead || 0) * high);
    parts.hips.position.copy(parts.hips.parent.worldToLocal(moved));
    parts.hips.updateMatrixWorld(true);
    for (const part of ['hips', 'spine', 'chest', 'neck', 'head']) {
      if (!parts[part] || !held[part]) continue;
      const [bend = 0, turn = 0, lean = 0] = held[part];
      put(parts[part], angle(up, -turn).multiply(angle(front, lean)).multiply(angle(right.clone().negate(), bend)));
    }
    for (const limb of POSE_LIMBS) {
      const node = parts[limb]; if (!node || !held[limb]) continue;
      const next = parts[limb.replace(/(ForeArm|Arm|Leg|Shin)$/, (part) => ({ Arm: 'ForeArm', ForeArm: 'Hand', Leg: 'Shin', Shin: 'Foot' })[part])];
      const child = next && next !== node ? next : node.children.find((c) => c.isBone);
      if (!child) continue;
      const [x, y, z] = held[limb];
      const want = new THREE.Vector3().addScaledVector(right, x).addScaledVector(up, y).addScaledVector(front, z).normalize();
      put(node, new THREE.Quaternion().setFromUnitVectors(at(child).sub(at(node)).normalize(), want));
    }
    for (const [node, list] of turns) list.push(...node.quaternion.toArray());
    places.push(...parts.hips.position.toArray());
  }
  for (const [node, { q, p }] of rest) { node.quaternion.copy(q); node.position.copy(p); }
  root.updateMatrixWorld(true);
  const tracks = [...turns].map(([node, values]) => new THREE.QuaternionKeyframeTrack(`${node.name}.quaternion`, times, values));
  tracks.push(new THREE.VectorKeyframeTrack(`${parts.hips.name}.position`, times, places));
  return new THREE.AnimationClip(name, times[times.length - 1], tracks);
}

export { autoRig, joints, skinWeights, poseClip };
