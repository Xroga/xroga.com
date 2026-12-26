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

/**
 * Gives a model a skeleton and movements: const rigged = autoRig(THREE, meshOrGroup, { pose: 'T' or 'down' }). The
 * result is what actor() takes: const hero = actor(THREE, rigged, { high: 1.8 }); hero.move(...). Also usable with
 * followPose() for camera motion capture. bones holds them by name.
 */
function autoRig(THREE, model, { pose } = {}) {
  model.updateMatrixWorld(true);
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

export { autoRig, joints, skinWeights };
