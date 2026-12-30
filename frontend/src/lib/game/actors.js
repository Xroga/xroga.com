/**
 * What is seen and heard of the people in a game or film: Xroga's own code, plain JavaScript, no download. Weapons and
 * tools in the hands, rigged character files with their own movements, and spoken lines. three.js is handed in.
 */
import { watchModel } from './inspect.js';

import { peopleHand } from './humans.js';

/* Each shape: [kind, size, place, paint]. Forward is -z, the grip is at the origin. */
const HELD = {
  rifle: { tip: [0, 0.035, -0.62], parts: [['box', [0.06, 0.09, 0.42], [0, 0.02, -0.12], 'body'], ['tube', [0.017, 0.3], [0, 0.035, -0.47], 'metal'], ['box', [0.045, 0.16, 0.07], [0, -0.09, -0.17], 'metal'], ['box', [0.05, 0.11, 0.06], [0, -0.06, 0.03], 'grip'], ['box', [0.055, 0.1, 0.18], [0, -0.005, 0.18], 'grip'], ['box', [0.02, 0.035, 0.1], [0, 0.085, -0.08], 'metal']] },
  pistol: { tip: [0, 0.035, -0.22], parts: [['box', [0.045, 0.065, 0.24], [0, 0.035, -0.08], 'metal'], ['box', [0.04, 0.12, 0.06], [0, -0.04, 0.02], 'grip'], ['box', [0.012, 0.02, 0.012], [0, 0.077, -0.18], 'body']] },
  shotgun: { tip: [0, 0.04, -0.72], parts: [['box', [0.07, 0.09, 0.26], [0, 0.02, -0.04], 'body'], ['tube', [0.024, 0.55], [0, 0.04, -0.44], 'metal'], ['tube', [0.03, 0.18], [0, -0.01, -0.38], 'grip'], ['box', [0.055, 0.11, 0.24], [0, -0.02, 0.2], 'grip']] },
  launcher: { tip: [0, 0.05, -0.5], parts: [['tube', [0.075, 0.85], [0, 0.05, -0.08], 'body'], ['tube', [0.095, 0.1], [0, 0.05, -0.47], 'metal'], ['box', [0.04, 0.13, 0.06], [0, -0.08, 0.02], 'grip'], ['box', [0.035, 0.09, 0.05], [0, -0.06, -0.24], 'grip']] },
  blade: { tip: [0, 0.6, -0.02], parts: [['box', [0.035, 0.62, 0.008], [0, 0.4, 0], 'metal'], ['box', [0.16, 0.03, 0.03], [0, 0.08, 0], 'body'], ['box', [0.03, 0.14, 0.03], [0, 0, 0], 'grip']] },
  torch: { tip: [0, 0.035, -0.16], parts: [['tube', [0.028, 0.22], [0, 0.02, -0.04], 'metal'], ['tube', [0.042, 0.05], [0, 0.02, -0.15], 'body']] },
};

/** A weapon or tool made of simple parts: gear(THREE, 'rifle', 'pistol', 'shotgun', 'launcher', 'blade' or 'torch', { body, metal, grip }). model.tip is where shots leave. */
function gear(THREE, kind = 'rifle', colours = {}) {
  const spec = HELD[kind] || HELD.rifle, root = new THREE.Group();
  const paint = Object.fromEntries(Object.entries({ body: '#4a5240', metal: '#3a3f46', grip: '#2a211b', ...colours }).map(([name, colour]) => [name, new THREE.MeshStandardMaterial({ color: colour, roughness: name === 'metal' ? 0.35 : 0.7, metalness: name === 'metal' ? 0.8 : 0.1 })]));
  for (const [shape, size, at, name] of spec.parts) {
    const mesh = new THREE.Mesh(shape === 'tube' ? new THREE.CylinderGeometry(size[0], size[0], size[1], 14) : new THREE.BoxGeometry(...size), paint[name]);
    mesh.position.set(...at); if (shape === 'tube') mesh.rotation.x = Math.PI / 2; mesh.castShadow = true; root.add(mesh);
  }
  const tip = new THREE.Group(); tip.position.set(...spec.tip); root.add(tip); root.tip = tip;
  return root;
}

/**
 * The weapon in the player's own hands, in front of the camera. const hands = inHands(THREE, camera, { kind: 'rifle' });
 * each picture hands.move({ speed, look: input.look, loading: gun.loading, aiming }, seconds); hands.fire() kicks and
 * flashes; hands.swap('pistol') changes it. Add the camera to the scene so the hands are drawn. Real arms take the place
 * of the simple ones once they arrive; sleeve and gloves recolour them, real: false keeps the simple ones.
 */
function inHands(THREE, camera, { kind = 'rifle', colours, sleeve = '#3d4a3a', skin = '#c89170', gloves, who, real = true } = {}) {
  const root = new THREE.Group(); root.scale.setScalar(0.55); camera.add(root);
  const arm = (colour, at, turn) => { const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.26, 4, 10), new THREE.MeshStandardMaterial({ color: colour, roughness: 0.8 })); m.position.set(...at); m.rotation.set(...turn); return m; };
  const flash = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.95 }));
  let model, clock = 0, kick = 0, lit = 0, swayX = 0, swayY = 0, aim = 0, rise = 0, now = kind;
  const set = (name) => {
    now = name; if (model) root.remove(model); model = gear(THREE, name, colours); root.add(model); model.tip.add(flash); rise = 1;
    const grip = arm(sleeve, [0.05, -0.13, 0.17], [1.1, 0, 0.3]), hand = arm(skin, [0, -0.05, 0.035], [1.3, 0, 0]); hand.scale.set(0.8, 0.3, 0.8);
    const long = name === 'rifle' || name === 'shotgun' || name === 'launcher', fore = long ? arm(sleeve, [-0.09, -0.11, -0.18], [1.1, 0, -0.55]) : null;
    // Each hand in a group of its own, so a real one can take its place without touching the weapon.
    const right = new THREE.Group(), left = new THREE.Group(); right.add(grip, hand); if (fore) left.add(fore); model.add(right, left);
    if (real && globalThis.document && globalThis.createImageBitmap) {
      const low = name === 'pistol' ? 0.012 : 0, at = name === 'shotgun' ? -0.3 : name === 'launcher' ? -0.22 : -0.17, worn = { who, top: sleeve, gloves };
      const kept = (why) => { globalThis.console?.warn?.('hands: the simple ones stay', why?.message || why); };
      peopleHand(THREE, right, 1, { ...worn, curl: 1.15, trigger: name === 'blade' || name === 'torch' ? 1.15 : 0.5, wrist: [0.047, -0.1 + low, 0.1], from: [0.17, -0.27, 0.42], dir: [-0.12, 0.35, -0.93], palm: [-1, -0.1, -0.1] }).catch(kept);
      if (long) peopleHand(THREE, left, -1, { ...worn, curl: 0.75, wrist: [-0.06, -0.075, at + 0.07], from: [-0.3, -0.27, at + 0.36], dir: [0.72, 0.12, -0.68], palm: [0.25, 1, 0.1] }).catch(kept);
    }
  };
  set(kind); flash.visible = false;
  return {
    root, get kind() { return now; }, get model() { return model; },
    fire(strength = 1) { kick = Math.min(1.6, kick + strength); lit = 0.05; },
    swap(name) { if (name !== now) set(name); },
    move({ speed = 0, look = { x: 0, y: 0 }, loading = 0, aiming = false } = {}, dt = 1 / 60) {
      const soft = 1 - Math.exp(-dt * 12);
      clock += dt * (2 + speed * 2.2); kick *= Math.exp(-dt * 14); lit -= dt; rise *= Math.exp(-dt * 8); aim += ((aiming ? 1 : 0) - aim) * soft;
      swayX += (Math.max(-1, Math.min(1, -(look.x || 0) / 40)) - swayX) * soft; swayY += (Math.max(-1, Math.min(1, (look.y || 0) / 40)) - swayY) * soft;
      const walk = Math.min(1, speed / 4) * (1 - aim * 0.85), dip = loading ? Math.sin(Math.min(1, loading) * Math.PI) : 0;
      root.position.set(0.17 * (1 - aim) + Math.cos(clock) * 0.012 * walk + swayX * 0.02, -0.16 + aim * 0.07 - Math.abs(Math.sin(clock)) * 0.014 * walk - dip * 0.13 - rise * 0.2 + swayY * 0.02, -0.36 + kick * 0.05);
      root.rotation.set(kick * 0.09 - dip * 0.7 + swayY * 0.05, swayX * 0.09, dip * 0.5);
      flash.visible = lit > 0;
    },
    dispose() { camera.remove(root); },
  };
}

/** Puts gear into the hand of a figure() (or any person with a right hand part): hold(THREE, person, 'rifle'). Gives the model. */
function hold(THREE, person, kind = 'rifle', colours) {
  const hand = person.parts?.rightHand || person.hand, model = gear(THREE, kind, colours);
  if (!hand) throw new Error('This person has no right hand to hold it');
  model.position.set(0, -0.28, 0); model.rotation.x = -Math.PI / 2; hand.add(model);
  return model;
}

const MOVES = { idle: /idle|stand|breath/i, walk: /walk/i, run: /run|sprint|jog/i, jump: /jump/i, wave: /wave|hello|greet/i, hit: /hit|punch|attack|slash|shoot|fire/i, down: /death|die|dying|fall|down/i, cheer: /cheer|dance|yes|thumb|victory/i, sit: /sit/i };

/**
 * A rigged character from a .glb or .gltf file with its own movements: const gltf = await new GLTFLoader().loadAsync(url);
 * const hero = actor(THREE, gltf, { high: 1.8, turned: Math.PI (when it faces the wrong way), clips: { run: 'Sprint' } }).
 * It is scaled to high and stands on 0. Each picture hero.move({ speed, grounded, turn }, seconds) blends standing,
 * walking and running by how fast it goes; act('wave', 'hit', 'cheer', 'jump' or 'down') plays once over them;
 * at(seconds, name) poses it exactly, for films. parts.rightHand takes hold(). has lists the movements found.
 */
function actor(THREE, gltf, { high = 1.8, turned = 0, clips = {}, walkSpeed = 1.6, runSpeed = 4.5, name: called } = {}) {
  const scene = gltf.scene, root = new THREE.Group(), body = new THREE.Group(); body.add(scene); root.add(body);
  const box = new THREE.Box3().setFromObject(scene), tall = box.max.y - box.min.y || 1, size = high / tall;
  body.scale.setScalar(size); body.position.y = -box.min.y * size; body.rotation.y = turned;
  let hand;
  scene.traverse((node) => { if (node.isMesh) { node.castShadow = true; node.frustumCulled = false; } if (!hand && /(right.?hand|hand.?r$|hand_r|r_hand|mixamorig.?righthand$|palm.?r)/i.test(node.name || '')) hand = node; });
  const mixer = new THREE.AnimationMixer(scene), found = {};
  for (const [move, like] of Object.entries(MOVES)) {
    const named = clips[move] && gltf.animations.find((c) => c.name === clips[move]);
    // The shortest matching name is the plain one: "Walk" before "WalkJump".
    const clip = named || gltf.animations.filter((c) => like.test(c.name)).sort((a, b) => a.name.length - b.name.length)[0];
    if (clip) found[move] = mixer.clipAction(clip);
  }
  if (!found.idle && gltf.animations[0]) found.idle = mixer.clipAction(gltf.animations[0]);
  const loops = ['idle', 'walk', 'run'], weight = { idle: 1, walk: 0, run: 0 };
  for (const name of loops) if (found[name]) { found[name].play(); found[name].setEffectiveWeight(weight[name]); }
  let once, onceName = '', left = 0;
  const me = {
    root, mixer, has: Object.keys(found), parts: { rightHand: hand },
    /* A movement made with poseClip, played by name with act(). */
    teach(name, clip) { found[name] = mixer.clipAction(clip); if (!me.has.includes(name)) me.has.push(name); return me; },
    act(name) {
      const action = found[name]; if (!action) return false;
      once?.fadeOut(0.15); once = action; onceName = name; left = action.getClip().duration;
      action.reset(); action.setLoop(THREE.LoopOnce, 1); action.clampWhenFinished = true; action.setEffectiveWeight(1); action.fadeIn(0.12); action.play();
      return true;
    },
    move({ speed = 0, grounded = true, turn } = {}, dt = 1 / 60) {
      if (turn !== undefined) { const d = Math.atan2(Math.sin(turn - root.rotation.y), Math.cos(turn - root.rotation.y)); root.rotation.y += d * (1 - Math.exp(-dt * 12)); }
      if (!grounded && found.jump && onceName !== 'jump' && onceName !== 'down') me.act('jump');
      if (once && onceName !== 'down' && (left -= dt) <= 0) { once.fadeOut(0.2); once = undefined; onceName = ''; }
      const running = found.run ? Math.max(0, Math.min(1, (speed - walkSpeed) / Math.max(0.1, runSpeed - walkSpeed))) : 0;
      const going = found.walk || found.run ? Math.max(0, Math.min(1, speed / (walkSpeed * 0.6))) : 0;
      const want = { idle: 1 - going, walk: going * (1 - running), run: going * running };
      if (!found.walk) { want.run += want.walk; want.walk = 0; }
      const soft = 1 - Math.exp(-dt * 10), covered = once ? 0.05 : 1;
      for (const name of loops) if (found[name]) { weight[name] += (want[name] - weight[name]) * soft; found[name].setEffectiveWeight(weight[name] * covered); }
      // Running starts in step with walking, so a change of pace does not cross the legs.
      if (found.walk && found.run && weight.run < 0.02) found.run.time = (found.walk.time / found.walk.getClip().duration) * found.run.getClip().duration;
      // The feet keep pace with the ground.
      if (found.walk) found.walk.timeScale = Math.max(0.6, Math.min(1.8, speed / walkSpeed || 1));
      if (found.run) found.run.timeScale = Math.max(0.7, Math.min(1.4, speed / runSpeed || 1));
      mixer.update(dt);
    },
    at(seconds, name = 'idle') {
      const action = found[name] || found.idle; if (!action) return;
      mixer.stopAllAction(); action.reset(); action.setLoop(name === 'down' ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); action.clampWhenFinished = true; action.setEffectiveWeight(1); action.play(); mixer.setTime(0); mixer.update(seconds); once = undefined; onceName = '';
    },
    pace: { walkSpeed, runSpeed },
    dispose() { mixer.stopAllAction(); root.parent?.remove(root); },
  };
  watchModel(root, called || scene.name || 'character');
  return me;
}

/**
 * Spoken lines. const cast = voices({ Mira: { pitch: 1.2, rate: 1, like: /female|samantha|zira/i, lang: 'en' }, Sam: { pitch: 0.8 } });
 * cast.say('Mira', 'We move at dawn.') speaks with the device's own voice (heard, not part of a saved video);
 * film(camera, shots, { onShot: cast.shot }) speaks each line as its shot begins. For a saved video give audio files:
 * const track = await soundtrack(movie, { 0: 'line0.mp3' }, { music: 'tune.mp3' }) and record(..., { sound: track.stream }),
 * calling track.start() as it begins.
 */
function voices(cast = {}, { speech = globalThis.speechSynthesis, make = globalThis.SpeechSynthesisUtterance } = {}) {
  const me = {
    can: Boolean(speech && make),
    say(who, words) {
      if (!me.can || !words) return false;
      const how = cast[who] || {}, line = new make(words), all = speech.getVoices?.() || [], lang = how.lang || 'en';
      const mine = all.filter((v) => v.lang?.startsWith(lang)), picked = (how.like && mine.find((v) => how.like.test(v.name))) || mine[0];
      if (picked) line.voice = picked; line.lang = picked?.lang || lang; line.pitch = how.pitch ?? 1; line.rate = how.rate ?? 1; line.volume = how.volume ?? 1;
      speech.speak(line); return true;
    },
    shot(shot) { if (shot.words) { speech?.cancel(); me.say(shot.who, shot.words); } },
    stop() { speech?.cancel(); },
  };
  return me;
}
async function soundtrack(movie, lines = {}, { music, musicLoud = 0.25, context, read = async (from) => (typeof from === 'string' ? (await fetch(from)).arrayBuffer() : from) } = {}) {
  const audio = context || new globalThis.AudioContext(), out = audio.createMediaStreamDestination(), starts = [];
  let at = 0; for (const shot of movie.shots) { starts.push(at); at += shot.for ?? 3; }
  const load = async (from) => audio.decodeAudioData((await read(from)).slice(0));
  const voiced = await Promise.all(Object.entries(lines).map(async ([index, from]) => ({ at: starts[Number(index)] ?? 0, buffer: await load(from) })));
  const tune = music ? await load(music) : undefined;
  let playing = [];
  return {
    stream: out.stream, context: audio,
    /* The whole film's sound as one buffer, for saving frame by frame: record(..., { mediabunny, audio: await track.mix() }). */
    mix(rate = 48000, Offline = globalThis.OfflineAudioContext) {
      const all = new Offline(2, Math.max(1, Math.ceil(at * rate)), rate);
      const add = (buffer, when, loud, loop) => { const source = all.createBufferSource(), gain = all.createGain(); source.buffer = buffer; source.loop = Boolean(loop); gain.gain.value = loud; source.connect(gain); gain.connect(all.destination); source.start(when); };
      for (const line of voiced) add(line.buffer, line.at, 1);
      if (tune) add(tune, 0, musicLoud, true);
      return all.startRendering();
    },
    start(from = 0) {
      this.stop(); audio.resume?.();
      const play = (buffer, when, loud, loop) => { const source = audio.createBufferSource(), gain = audio.createGain(); source.buffer = buffer; source.loop = Boolean(loop); gain.gain.value = loud; source.connect(gain); gain.connect(out); gain.connect(audio.destination); source.start(audio.currentTime + Math.max(0, when - from), Math.max(0, Math.min(from - when, buffer.duration))); source.stop(audio.currentTime + movie.long - from); playing.push(source); };
      for (const line of voiced) if (line.at + line.buffer.duration > from) play(line.buffer, line.at, 1);
      if (tune) play(tune, 0, musicLoud, true);
    },
    stop() { for (const source of playing) { try { source.stop(); } catch { /* already over */ } } playing = []; },
  };
}

export { actor, gear, hold, inHands, soundtrack, voices };
