/**
 * A living face on a human(): blinking, looking, expressions and mouth shapes for speech, on the face bones the
 * Rocketbox people already have. Xroga's own code. The idea of a handful of mouth shapes follows Rhubarb Lip Sync and
 * the old animators' charts; the shapes here are read from the spoken words and the loudness of the sound.
 */

/* [bone, up, side (away from the middle), forward] in metres on a person of 1.75 m, at full strength. */
const BROWS_UP = [['MMiddleEyebrow', 0.006, 0, 0], ['LInnerEyebrow', 0.007, 0, 0], ['RInnerEyebrow', 0.007, 0, 0], ['LOuterEyebrow', 0.005, 0, 0], ['ROuterEyebrow', 0.005, 0, 0]];
const EXPRESSIONS = {
  neutral: [],
  smile: [['LMouthCorner', 0.006, 0.005, 0], ['RMouthCorner', 0.006, 0.005, 0], ['LCheek', 0.003, 0, 0], ['RCheek', 0.003, 0, 0], ['LEyeBlinkBottom', 0.0015, 0, 0], ['REyeBlinkBottom', 0.0015, 0, 0]],
  sad: [['LMouthCorner', -0.006, 0, 0], ['RMouthCorner', -0.006, 0, 0], ['LInnerEyebrow', 0.006, 0, 0], ['RInnerEyebrow', 0.006, 0, 0], ['LOuterEyebrow', -0.003, 0, 0], ['ROuterEyebrow', -0.003, 0, 0]],
  angry: [['LInnerEyebrow', -0.007, -0.002, 0], ['RInnerEyebrow', -0.007, -0.002, 0], ['MMiddleEyebrow', -0.004, 0, 0], ['LOuterEyebrow', 0.002, 0, 0], ['ROuterEyebrow', 0.002, 0, 0], ['LMouthCorner', -0.002, 0, 0], ['RMouthCorner', -0.002, 0, 0]],
  surprised: [...BROWS_UP, ['LEyeBlinkTop', 0.002, 0, 0], ['REyeBlinkTop', 0.002, 0, 0], ['jaw', 0.35, 0, 0]],
  afraid: [...BROWS_UP, ['LMouthCorner', -0.002, 0.005, 0], ['RMouthCorner', -0.002, 0.005, 0], ['jaw', 0.15, 0, 0]],
};
/* The mouth shapes: how far the jaw is open (0 to 1), how wide the corners, how far the lips come forward. */
const SHAPES = { rest: [0, 0, 0], closed: [0, -0.001, 0], teeth: [0.15, 0.003, 0], open: [1, 0.001, 0], wide: [0.35, 0.006, 0], round: [0.55, -0.006, 0.005], pout: [0.2, -0.007, 0.007], lip: [0.12, 0, 0] };
const LETTERS = [[/^(m|b|p)/, 'closed'], [/^(f|v)/, 'lip'], [/^(oo|u|w|q)/, 'pout'], [/^o/, 'round'], [/^(ee|e|i|y)/, 'wide'], [/^a/, 'open'], [/^(th|s|z|c|d|t|n|l|r|k|g|j|ch|sh|x|h)/, 'teeth']];

/** The mouth shapes of a line, spread over its length: visemes('Move out', 1.2) gives [{ at, shape }]. */
function visemes(words = '', seconds = 1) {
  const list = [];
  let text = words.toLowerCase().replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
  while (text) {
    if (text[0] === ' ') { list.push('rest'); text = text.slice(1); continue; }
    const found = LETTERS.find(([like]) => like.test(text)), taken = found ? text.match(found[0])[0].length : 1;
    const shape = found ? found[1] : 'teeth';
    if (list[list.length - 1] !== shape) list.push(shape);
    text = text.slice(taken);
  }
  return list.map((shape, i) => ({ at: (i / list.length) * seconds, shape }));
}

/**
 * const face = faceOf(THREE, person). After person.move() or person.at() each picture: face.update(seconds).
 * face.express('smile' | 'sad' | 'angry' | 'surprised' | 'afraid' | 'neutral', strength); face.say(words, seconds, curve)
 * moves the mouth (curve is mouthCurve() of the sound, when there is one); face.look(point) turns the eyes;
 * face.blink(). It blinks on its own. has tells how many face bones were found (0 on people without them).
 */
function faceOf(THREE, person, { blinkEvery = 3.5, random = Math.random } = {}) {
  const bones = {};
  person.root.traverse((node) => { const found = /^Bip01[_ ]?(MJaw|[LRM](?:InnerEyebrow|OuterEyebrow|MiddleEyebrow|MouthCorner|UpperLip|Upperlip|BottomLip|Cheek|EyeBlinkTop|EyeBlinkBottom|Eye))$/i.exec(node.name || ''); if (found) bones[found[1].toLowerCase()] = node; });
  const rest = new Map(Object.values(bones).map((b) => [b, { at: b.position.clone(), turn: b.quaternion.clone() }]));
  const size = (person.high || 1.75) / 1.75;
  let mood = 'neutral', power = 0, goal = 0, line = null, clock = 0, next = blinkEvery * random(), closing = -1, gaze = null;
  const now = { jaw: 0, wide: 0, out: 0 };
  const up = new THREE.Vector3(0, 1, 0), turn = new THREE.Quaternion(), scale = new THREE.Vector3(), inverse = new THREE.Quaternion();
  const axes = () => {
    person.root.getWorldQuaternion(turn);
    // Which way the person faces, from the head itself: the eyes sit in front of it.
    const side = new THREE.Vector3(1, 0, 0).applyQuaternion(turn);
    if (bones.leye && bones.reye) side.copy(bones.leye.getWorldPosition(new THREE.Vector3())).sub(bones.reye.getWorldPosition(new THREE.Vector3())).normalize();
    return { side, front: new THREE.Vector3().crossVectors(side, up).normalize() };
  };
  const move = (bone, world) => {
    bone.parent.getWorldQuaternion(inverse).invert(); bone.parent.getWorldScale(scale);
    bone.position.add(world.applyQuaternion(inverse).divide(scale));
  };
  return {
    has: Object.keys(bones).length,
    express(name = 'neutral', strength = 1) { if (!EXPRESSIONS[name]) throw new Error(`No expression called ${name}`); mood = name; power = 0; goal = strength; },
    say(words, seconds = Math.max(0.6, words.length * 0.065), curve, fps = 30) { line = { shapes: visemes(words, seconds), seconds, curve, fps, t: 0 }; },
    blink() { closing = 0; },
    look(point) { gaze = point; },
    update(dt = 1 / 60) {
      for (const [bone, was] of rest) { bone.position.copy(was.at); bone.quaternion.copy(was.turn); }
      if (!this.has) return;
      person.root.updateMatrixWorld(true);
      const { side, front } = axes();
      clock += dt; power += (goal - power) * (1 - Math.exp(-dt * 6));
      if (clock > next) { closing = 0; next = clock + blinkEvery * (0.5 + random()); }
      let shape = SHAPES.rest, loud = 1;
      if (line) {
        line.t += dt;
        if (line.t > line.seconds) line = null;
        else { shape = SHAPES[[...line.shapes].reverse().find((s) => s.at <= line.t)?.shape || 'rest']; if (line.curve) loud = line.curve[Math.floor(line.t * line.fps)] ?? 0; }
      }
      const soft = 1 - Math.exp(-dt * 22);
      now.jaw += (shape[0] * (0.35 + 0.65 * loud) - now.jaw) * soft; now.wide += (shape[1] - now.wide) * soft; now.out += (shape[2] - now.out) * soft;
      let lid = 0;
      if (closing >= 0) { closing += dt; lid = Math.sin(Math.min(1, closing / 0.18) * Math.PI); if (closing >= 0.18) closing = -1; }
      let jaw = now.jaw;
      const push = (key, high, across, ahead) => {
        const bone = bones[key.toLowerCase()]; if (!bone) return;
        const out = key[0] === 'L' ? 1 : key[0] === 'R' ? -1 : 0;
        move(bone, up.clone().multiplyScalar(high * size).addScaledVector(side, out * across * size).addScaledVector(front, ahead * size));
      };
      for (const [key, high, across, ahead] of EXPRESSIONS[mood]) { if (key === 'jaw') jaw = Math.max(jaw, high * power); else push(key, high * power, across * power, ahead * power); }
      for (const s of ['L', 'R']) { push(`${s}EyeBlinkTop`, -0.0115 * lid, 0, 0); push(`${s}EyeBlinkBottom`, 0.0025 * lid, 0, 0); push(`${s}MouthCorner`, 0, now.wide, now.out * 0.6); }
      push('MUpperLip', 0, 0, now.out); push('MUpperlip', 0, 0, now.out); push('MBottomLip', 0, 0, now.out);
      const jawBone = bones.mjaw;
      if (jawBone && jaw > 0.001) {
        jawBone.parent.getWorldQuaternion(inverse).invert();
        // The chin drops: a turn about the line through both ears.
        const axis = side.clone().applyQuaternion(inverse).normalize();
        jawBone.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, jaw * 0.22));
      }
      if (gaze) for (const eye of [bones.leye, bones.reye]) {
        if (!eye) continue;
        const from = eye.getWorldPosition(new THREE.Vector3()), to = (gaze.getWorldPosition ? gaze.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(...gaze)).sub(from).normalize();
        const bend = new THREE.Quaternion().setFromUnitVectors(front, to);
        // Eyes turn only so far; past that a head would have to follow.
        const angle = 2 * Math.acos(Math.min(1, Math.abs(bend.w)));
        if (angle > 0.5) bend.slerp(new THREE.Quaternion(), 1 - 0.5 / angle);
        eye.parent.getWorldQuaternion(inverse);
        eye.quaternion.premultiply(inverse.clone().invert().multiply(bend).multiply(inverse));
      }
    },
  };
}

export { faceOf, visemes };
