/**
 * Motion capture with an ordinary camera or video, on the device: a character copies what the person does. Xroga's own
 * code; body points come from Google's MediaPipe Pose Landmarker (Apache 2.0), fetched only when asked. FreeMoCap, which
 * does this with several cameras, is AGPL and is not used.
 */

const VISION = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
const POSE = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';

/**
 * const tracker = await poseTracker(); then each picture const points = tracker.read(videoOrImage, performance.now());
 * points is 33 [x, y, z] in metres around the hips (y up, seen as in a mirror), or null when nobody is seen. Ask for the
 * camera with navigator.mediaDevices.getUserMedia({ video: true }) after a button press, and say it stays on the device.
 */
async function poseTracker({ engine, still = false, mirror = true } = {}) {
  let marker = engine;
  if (!marker) {
    const { FilesetResolver, PoseLandmarker } = await import(/* @vite-ignore */ /* webpackIgnore: true */ 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/+esm');
    marker = await PoseLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(`${VISION}/wasm`), { baseOptions: { modelAssetPath: POSE }, runningMode: still ? 'IMAGE' : 'VIDEO', numPoses: 1 });
  }
  return {
    read(source, at = performance.now()) {
      const found = still ? marker.detect(source) : marker.detectForVideo(source, at);
      const points = found.worldLandmarks?.[0];
      return points ? points.map((p) => [mirror ? -p.x : p.x, -p.y, -p.z]) : null;
    },
    close() { marker.close?.(); },
  };
}

/* [bone of a rig, its child, from landmark, to landmark]; a pair stands for the middle of two. Left of the picture's
   person drives the right of a mirrored character. */
const LIMBS = [
  ['spine', 'neck', [23, 24], [11, 12]],
  ['leftArm', 'leftForeArm', 12, 14], ['leftForeArm', 'leftHand', 14, 16], ['rightArm', 'rightForeArm', 11, 13], ['rightForeArm', 'rightHand', 13, 15],
  ['leftLeg', 'leftShin', 24, 26], ['leftShin', 'leftFoot', 26, 28], ['rightLeg', 'rightShin', 23, 25], ['rightShin', 'rightFoot', 25, 27],
];
const ROCKETBOX_BONES = { spine: 'Spine', neck: 'Neck', leftArm: 'L_UpperArm', leftForeArm: 'L_Forearm', leftHand: 'L_Hand', rightArm: 'R_UpperArm', rightForeArm: 'R_Forearm', rightHand: 'R_Hand', leftLeg: 'L_Thigh', leftShin: 'L_Calf', leftFoot: 'L_Foot', rightLeg: 'R_Thigh', rightShin: 'R_Calf', rightFoot: 'R_Foot' };

/**
 * Poses a character as the points say: followPose(THREE, person, points, { softness: 0.5 }). person is a human(), an
 * actor() over autoRig(), or autoRig()'s own result. Call it after move() or at(), each picture. Gives how many limbs
 * it could set.
 */
function followPose(THREE, person, points, { softness = 1, ground = true } = {}) {
  if (!points) return 0;
  const root = person.root || person.scene, found = new Map();
  root.traverse((n) => found.set((n.name || '').replace(/^Bip01[_ ]?/, '').replace(/ /g, '_'), n));
  const bone = (name) => found.get(name) || found.get(ROCKETBOX_BONES[name]);
  const mid = (at) => (Array.isArray(at) ? new THREE.Vector3(...points[at[0]]).add(new THREE.Vector3(...points[at[1]])).multiplyScalar(0.5) : new THREE.Vector3(...points[at]));
  const whole = root.getWorldQuaternion(new THREE.Quaternion());
  // The lower foot stays where it stood, so a crouch or a wide stance does not leave the person in the air.
  const lowest = () => { root.updateMatrixWorld(true); return Math.min(...['leftFoot', 'rightFoot'].map((n) => bone(n)?.getWorldPosition(new THREE.Vector3()).y ?? Infinity)) - root.position.y; };
  if (ground && person.floor === undefined) person.floor = lowest();
  let set = 0;
  for (const [name, next, from, to] of LIMBS) {
    const part = bone(name), child = bone(next); if (!part || !child) continue;
    part.updateWorldMatrix(true, true);
    const now = child.getWorldPosition(new THREE.Vector3()).sub(part.getWorldPosition(new THREE.Vector3())).normalize();
    const want = mid(to).sub(mid(from)).normalize().applyQuaternion(whole);
    const turn = new THREE.Quaternion().setFromUnitVectors(now, want);
    if (softness < 1) turn.slerp(new THREE.Quaternion(), 1 - softness);
    const parent = part.parent.getWorldQuaternion(new THREE.Quaternion()), world = part.getWorldQuaternion(new THREE.Quaternion()).premultiply(turn);
    part.quaternion.copy(parent.invert().multiply(world));
    set += 1;
  }
  // lowest() is measured from the person's own place, so only the change since last time is applied.
  if (ground && set && Number.isFinite(person.floor)) { const lift = person.floor - lowest(); if (Number.isFinite(lift)) { root.position.y += lift - (person.lifted || 0); person.lifted = lift; } }
  return set;
}

/**
 * Keeps what was performed as a movement to play again: const take = recorder(THREE, person); take.add(seconds) after
 * each followPose; take.clip('dance') gives an AnimationClip for an AnimationMixer or for a GLTFExporter.
 */
function recorder(THREE, person) {
  const bones = []; (person.root || person.scene).traverse((n) => { if (n.isBone) bones.push(n); });
  const times = [], turns = bones.map(() => []);
  return {
    add(seconds) { times.push(seconds); bones.forEach((b, i) => turns[i].push(...b.quaternion.toArray())); },
    clip(name = 'take') {
      if (!times.length) throw new Error('Nothing was recorded');
      return new THREE.AnimationClip(name, times[times.length - 1] - times[0], bones.map((b, i) => new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, times.map((t) => t - times[0]), turns[i])));
    },
  };
}

export { followPose, poseTracker, recorder };
