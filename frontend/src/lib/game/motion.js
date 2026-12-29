/**
 * Lifelike movement for the people of humans.js, and a player that is steered in one call. Xroga's own code. The
 * movements are Microsoft Rocketbox motion capture (MIT) and the CC0 animations of mesh2motion, served by Xroga in
 * game-assets/motions (licence.json names each). Every movement is stored as bone turns in one common frame, so it
 * plays on any Rocketbox person. Metres, seconds, y up; three.js is handed in.
 */

import { human } from './humans.js';
import { garageBase } from './garage.js';

/** Every movement in the pack. */
const MOTION_NAMES = ['idle', 'idle_breathe', 'idle_look', 'idle_scratch', 'idle_stretch', 'idle_waiting', 'wave', 'cheer', 'walk', 'walk_female', 'run', 'sprint', 'sit_down', 'sit', 'stand_up', 'jump_start', 'jump_air', 'jump_land', 'crouch', 'crouch_walk', 'walk_back', 'strafe_left', 'strafe_right', 'roll', 'aim', 'shoot', 'reload', 'rifle_aim', 'rifle_shoot', 'rifle_walk', 'rifle_run', 'guard', 'punch', 'punch_cross', 'punch_hook', 'kick', 'kick_round', 'kick_side', 'block', 'slash', 'throw', 'hit', 'hit_head', 'knockback', 'get_up', 'die', 'die_back', 'climb', 'climb_wall', 'ledge_up', 'swim', 'tread', 'pick_up', 'open_door', 'dance', 'drive', 'talk', 'fall'];

const motionBase = () => garageBase().replace(/cars\/$/, 'motions/');

/** The pack read from its two files: the list and the numbers. */
function readMotionPack(list, numbers) {
  return { ...list, data: numbers instanceof Int16Array ? numbers : new Int16Array(numbers) };
}

const packs = new Map();
/** const pack = await loadMotions(); fetched once, about 3 MB. */
function loadMotions({ base = motionBase(), read = fetch } = {}) {
  if (!packs.has(base)) {
    const got = async (file) => { const answer = await read(`${base}${file}`); if (!answer.ok) throw new Error(`No movements at ${base}${file}`); return answer; };
    const loading = Promise.all([got('motions.json').then((a) => a.json()), got('motions.bin').then((a) => a.arrayBuffer())]).then(([list, numbers]) => readMotionPack(list, numbers));
    loading.catch(() => packs.delete(base));
    packs.set(base, loading);
  }
  return packs.get(base);
}

/** The name a bone of a Rocketbox person has, plain: no spaces or underlines. */
function boneKey(bone) {
  const plain = { pelvis: 'pelvis', spine1: 'spine', spine2: 'spine1', spine3: 'spine2', neck: 'neck', head: 'head' };
  if (plain[bone]) return `bip01${plain[bone]}`;
  const side = bone[0].toLowerCase(), part = bone.slice(1);
  const finger = /^(thumb|index|middle|ring|pinky)(\d)$/.exec(part);
  if (finger) return `bip01${side}finger${['thumb', 'index', 'middle', 'ring', 'pinky'].indexOf(finger[1])}${finger[2] === '1' ? '' : Number(finger[2]) - 1}`;
  return `bip01${side}${part === 'toe' ? 'toe0' : part}`;
}

/* The bone each limb bone points at. */
function pointsAt(bone) {
  const side = bone[0], part = bone.slice(1);
  if (side !== 'L' && side !== 'R') return null;
  const next = { upperarm: 'forearm', forearm: 'hand', hand: 'middle1', thigh: 'calf', calf: 'foot' }[part];
  if (next) return side + next;
  return /[12]$/.test(part) ? bone.slice(0, -1) + (Number(bone.slice(-1)) + 1) : null;
}

const LOWER = /^(pelvis|[LR](thigh|calf|foot|toe))$/;

/**
 * The movements of the pack fitted to one person from human(). Returns { bones, clip(name, 'upper' or 'lower'),
 * facing, hip, seconds(name), stride(name), lead(name), action(name, half), mixer }. The person must be a Rocketbox one.
 */
function fitMotions(THREE, person, pack) {
  const root = person.root, body = root.children[0], scene = body.children[0];
  person.mixer?.stopAllAction();
  root.updateMatrixWorld(true);

  /* Back to the pose the skin was bound in: what a file happens to stand in is not the rest pose. */
  const bound = new Map();
  scene.traverse((node) => { if (node.isSkinnedMesh) node.skeleton.bones.forEach((bone, i) => { if (!bound.has(bone)) bound.set(bone, node.skeleton.boneInverses[i].clone().invert()); }); });
  // Only how each bone sits on its parent is read: compressed skins hide an extra scale in the whole, which cancels here.
  const settle = (node) => {
    if (bound.has(node) && bound.has(node.parent)) bound.get(node.parent).clone().invert().multiply(bound.get(node)).decompose(node.position, node.quaternion, node.scale);
    node.children.forEach(settle);
  };
  settle(scene);
  root.updateMatrixWorld(true);

  const named = new Map();
  scene.traverse((node) => { const key = (node.name || '').toLowerCase().replace(/[^a-z0-9]/g, ''); if (!named.has(key)) named.set(key, node); });
  const bones = {};
  for (const bone of pack.bones) { const node = named.get(boneKey(bone)); if (node) bones[bone] = node; }
  for (const bone of ['pelvis', 'Lthigh', 'Rthigh', 'Lcalf', 'Rcalf', 'Lfoot', 'Rfoot']) if (!bones[bone]) throw new Error(`These movements need a Rocketbox person: no ${bone} bone.`);

  /* Everything below is measured inside the person's root. */
  const inside = root.matrixWorld.clone().invert();
  const matrixOf = (node) => inside.clone().multiply(node.matrixWorld);
  const at = (node) => new THREE.Vector3().setFromMatrixPosition(matrixOf(node));
  const turnOf = (node) => { const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3(); matrixOf(node).decompose(p, q, s); return q; };
  const left = at(bones.Lthigh).sub(at(bones.Rthigh)).setY(0).normalize(), up = new THREE.Vector3(0, 1, 0);
  const forward = left.clone().cross(up);
  const frame = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(left, up, forward)).invert();
  const unframe = frame.clone().invert();

  const rest = {};
  for (const [bone, node] of Object.entries(bones)) rest[bone] = turnOf(node);
  /* The soles stand on the ground: the lowest point of the skin in the rest pose. */
  const box = new THREE.Box3().setFromObject(root, true), floor = box.min.y - root.position.y;
  if (Number.isFinite(floor)) body.position.y -= floor;
  const middle = root.worldToLocal(bones.pelvis.getWorldPosition(new THREE.Vector3()));
  body.position.x -= middle.x; body.position.z -= middle.z;
  root.updateMatrixWorld(true);
  inside.copy(root.matrixWorld).invert();
  const toeY = Math.min(at(bones.Ltoe || bones.Lfoot).y, at(bones.Rtoe || bones.Rfoot).y);
  const pelvisRest = at(bones.pelvis), hip = pelvisRest.y - toeY;
  const ankle = (at(bones.Lfoot).y + at(bones.Rfoot).y) / 2;
  const toParent = matrixOf(bones.pelvis.parent).invert();

  /* For each bone, the nearest moved bone above it. */
  const chain = Object.keys(bones).map((bone) => {
    const node = bones[bone];
    let above = node.parent;
    while (above && above !== scene && !Object.values(bones).includes(above)) above = above.parent;
    const owner = Object.keys(bones).find((other) => bones[other] === above);
    return { bone, node, owner, parentRest: turnOf(node.parent) };
  });
  const depth = (node) => (node.parent && node !== scene ? depth(node.parent) + 1 : 0);
  chain.sort((a, b) => depth(a.node) - depth(b.node));

  const align = {};
  const alignTo = (source) => {
    if (align[source]) return align[source];
    const out = {};
    for (const [bone, direction] of Object.entries(pack.rests[source] || {})) {
      const next = pointsAt(bone);
      if (!bones[bone] || !bones[next]) continue;
      const mine = at(bones[next]).sub(at(bones[bone])).normalize().applyQuaternion(frame);
      out[bone] = new THREE.Quaternion().setFromUnitVectors(mine, new THREE.Vector3(...direction).normalize());
    }
    // A bone with nothing to point at turns as its parent does.
    for (const bone of Object.keys(bones)) if (/[LR](thumb|index|middle|ring|pinky)3$/.test(bone)) out[bone] = out[bone.slice(0, -1) + '2'];
    return (align[source] = out);
  };
  // The rest pose was measured before anything moves; every source is fitted to it now.
  for (const source of Object.keys(pack.rests)) alignTo(source);

  const count = pack.bones.length, frameSize = count * 4;
  const turnAt = (info, i, b, q) => { const from = info.at + i * frameSize + b * 4; return q.set(pack.data[from] / pack.quat, pack.data[from + 1] / pack.quat, pack.data[from + 2] / pack.quat, pack.data[from + 3] / pack.quat).normalize(); };
  const placeAt = (info, i, v) => { const from = info.at + info.frames * frameSize + i * 3; return v.set(pack.data[from] / pack.metre, pack.data[from + 1] / pack.metre, pack.data[from + 2] / pack.metre); };

  const built = new Map();
  const build = (name) => {
    if (built.has(name)) return built.get(name);
    const info = pack.clips[name];
    if (!info) throw new Error(`No movement called ${name}. There are: ${Object.keys(pack.clips).join(', ')}`);
    const times = new Float32Array(info.frames), values = {}, places = new Float32Array(info.frames * 3);
    for (const { bone } of chain) values[bone] = new Float32Array(info.frames * 4);
    const fit = align[info.rest], posed = {}, delta = new THREE.Quaternion(), place = new THREE.Vector3();
    for (let i = 0; i < info.frames; i += 1) {
      times[i] = i / pack.fps;
      for (const { bone, owner, parentRest } of chain) {
        turnAt(info, i, pack.bones.indexOf(bone), delta);
        const world = unframe.clone().multiply(delta).multiply(fit[bone] || new THREE.Quaternion()).multiply(frame).multiply(rest[bone]);
        const parent = owner ? posed[owner].clone().multiply(rest[owner].clone().invert()).multiply(parentRest) : parentRest.clone();
        posed[bone] = world;
        parent.invert().multiply(world).toArray(values[bone], i * 4);
      }
      placeAt(info, i, place).applyQuaternion(unframe).multiplyScalar(hip).add(pelvisRest).applyMatrix4(toParent).toArray(places, i * 3);
    }
    const halves = {};
    for (const half of ['lower', 'upper']) {
      const tracks = chain.filter((c) => LOWER.test(c.bone) === (half === 'lower')).map((c) => new THREE.QuaternionKeyframeTrack(`${c.node.uuid}.quaternion`, times, values[c.bone]));
      if (half === 'lower') tracks.push(new THREE.VectorKeyframeTrack(`${bones.pelvis.uuid}.position`, times, places));
      halves[half] = new THREE.AnimationClip(`${name}:${half}`, info.seconds, tracks);
    }
    built.set(name, halves);
    return halves;
  };

  /* Where in its cycle a step begins (the left leg furthest ahead), so blended gaits keep step. */
  const leads = new Map();
  const lead = (name) => {
    if (leads.has(name)) return leads.get(name);
    const info = pack.clips[name], a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Quaternion();
    let best = 0, most = -Infinity;
    const down = (side, i, out) => out.set(...pack.rests[info.rest][`${side}thigh`]).applyQuaternion(turnAt(info, i, pack.bones.indexOf(`${side}thigh`), q));
    for (let i = 0; i < info.frames - 1; i += 1) {
      const ahead = down('L', i, a).z - down('R', i, b).z;
      if (ahead > most) { most = ahead; best = i; }
    }
    leads.set(name, best / Math.max(1, info.frames - 1));
    return leads.get(name);
  };

  const mixer = new THREE.AnimationMixer(scene), actions = new Map();
  const action = (name, half) => {
    const key = `${name}:${half}`;
    if (!actions.has(key)) { const made = mixer.clipAction(build(name)[half]); made.play(); made.setEffectiveWeight(0); actions.set(key, made); }
    return actions.get(key);
  };
  /* Which way the person faces inside the root, as a turn about y. */
  const facing = Math.atan2(forward.x, forward.z);
  return {
    bones, mixer, facing, hip, ankle, action,
    clip: (name, half = 'lower') => build(name)[half],
    has: (name) => Object.hasOwn(pack.clips, name),
    seconds: (name) => pack.clips[name].seconds,
    loops: (name) => pack.clips[name].loop,
    /* Metres covered by one turn of a gait. */
    stride: (name) => pack.clips[name].travel * hip,
    lead,
  };
}

/** How much of each gait a forward speed wants: { idle, walk, run, sprint }, adding to one. */
function gaitWeights(speed, paces = { walk: 1.4, run: 3.4, sprint: 6 }) {
  const out = { idle: 0, walk: 0, run: 0, sprint: 0 };
  const steps = [['idle', 0], ['walk', paces.walk], ['run', paces.run], ['sprint', paces.sprint]];
  const s = Math.max(0, Math.min(paces.sprint, speed));
  for (let i = 1; i < steps.length; i += 1) {
    const [low, from] = steps[i - 1], [high, to] = steps[i];
    if (s <= to) {
      // Standing gives way to walking quickly: half a walk is a shuffle.
      const t = low === 'idle' ? Math.min(1, s / (to * 0.55)) : (s - from) / (to - from);
      out[low] = 1 - t; out[high] = t; break;
    }
  }
  return out;
}

/**
 * The knee and hip turned so that the ankle reaches a point in the world (two bones, the knee kept bending the way it
 * already does). The foot keeps the angle it had.
 */
function reachWithLeg(THREE, thigh, calf, foot, target) {
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  thigh.updateWorldMatrix(true, true);
  a.setFromMatrixPosition(thigh.matrixWorld); b.setFromMatrixPosition(calf.matrixWorld); c.setFromMatrixPosition(foot.matrixWorld);
  const footTurn = foot.getWorldQuaternion(new THREE.Quaternion());
  const upper = a.distanceTo(b), lower = b.distanceTo(c);
  const want = target.clone().sub(a), far = Math.max(Math.abs(upper - lower) + 1e-4, Math.min(upper + lower - 1e-4, want.length()));
  want.setLength(far);
  const bend = (x, y, z) => Math.acos(Math.max(-1, Math.min(1, (x * x + y * y - z * z) / (2 * x * y))));
  const ab = b.clone().sub(a), ac = c.clone().sub(a);
  let axis = ac.clone().cross(ab);
  if (axis.lengthSq() < 1e-10) axis = new THREE.Vector3(1, 0, 0).applyQuaternion(thigh.getWorldQuaternion(new THREE.Quaternion()));
  axis.normalize();
  const turnWorld = (bone, q) => {
    const parent = bone.parent.getWorldQuaternion(new THREE.Quaternion()), own = bone.getWorldQuaternion(new THREE.Quaternion());
    bone.quaternion.copy(parent.invert().multiply(q.clone().multiply(own)));
    bone.updateWorldMatrix(false, true);
  };
  // The knee first, to the length wanted; then the whole leg toward the target.
  const knee = bend(upper, lower, far) - bend(upper, lower, ac.length());
  turnWorld(calf, new THREE.Quaternion().setFromAxisAngle(axis, knee));
  c.setFromMatrixPosition(foot.matrixWorld);
  turnWorld(thigh, new THREE.Quaternion().setFromUnitVectors(c.sub(a).normalize(), want.clone().normalize()));
  const parent = foot.parent.getWorldQuaternion(new THREE.Quaternion());
  foot.quaternion.copy(parent.invert().multiply(footTurn));
  foot.updateWorldMatrix(false, true);
}

/* Movements that hold their last moment until something else is asked for. */
const HELD_AT_END = new Set(['die', 'die_back', 'sit_down']);
/* Only the arms and chest move for these while the legs carry on. */
const ARMS_ONLY = new Set(['shoot', 'rifle_shoot', 'reload', 'throw', 'wave', 'talk', 'punch', 'punch_cross', 'punch_hook', 'block', 'hit', 'hit_head', 'slash']);
const FIDGETS = ['idle_look', 'idle_breathe', 'idle_scratch', 'idle_stretch'];
const KEYS = { forward: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], sprint: ['ShiftLeft', 'ShiftRight'], walk: ['AltLeft', 'CapsLock'], crouch: ['KeyC', 'ControlLeft'], jump: ['Space'], punch: ['KeyF'], kick: ['KeyG'], roll: ['KeyR'], wave: ['KeyQ'], sit: ['KeyE'], dance: ['KeyB'], aim: ['KeyV'] };

/**
 * Steering, blending, jumping, foot planting and the camera for a person whose movements are fitted. Used by
 * lifelikePlayer(); call it yourself with your own person and pack.
 */
function motionController(THREE, person, fitted, { camera, ground = () => 0, blocked, water, heading = 0, keys = false, element, weapon = 'pistol', female = false, gravity = 12, jumpSpeed = 4.4, paces: asked } = {}) {
  const root = person.root;
  const gait = { walk: female && fitted.has('walk_female') ? 'walk_female' : 'walk', run: 'run', sprint: 'sprint' };
  const paces = { walk: 1.45, run: 3.4, sprint: 5.8, back: 1.1, side: 1.2, crouch: 1.1, ...asked };
  const state = {
    heading, speed: 0, vx: 0, vz: 0, vy: 0, grounded: true, crouching: false, aiming: false, swimming: false, dead: false, seated: false,
    doing: '', yaw: heading, pitch: 0.16, distance: 3.6, stepped: 0,
  };
  const aimPose = weapon === 'rifle' ? 'rifle_aim' : weapon === 'fists' ? 'guard' : 'aim';
  const shot = weapon === 'rifle' ? 'rifle_shoot' : 'shoot';
  const weights = { lower: new Map(), upper: new Map() };
  const times = new Map();
  let phase = 0, clock = 0, once = null, still = 0, nextFidget = 7, fidget = null, fidgets = 0, landing = 0, drop = 0, punches = 0;
  const locks = { L: null, R: null };
  const held = new Set(), pressed = new Set(), mouse = { aim: false, fire: false };
  const temp = new THREE.Vector3();

  root.position.y = ground(root.position.x, root.position.z);
  root.rotation.y = heading - fitted.facing;

  const listeners = [];
  const listen = (target, type, fn) => { target?.addEventListener(type, fn); listeners.push([target, type, fn]); };
  if (keys && typeof window === 'object') {
    listen(window, 'keydown', (e) => { if (!e.repeat) pressed.add(e.code); held.add(e.code); if (e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'AltLeft') e.preventDefault(); });
    listen(window, 'keyup', (e) => held.delete(e.code));
    listen(window, 'blur', () => { held.clear(); mouse.aim = false; });
    const where = element || window;
    let dragging = false;
    listen(where, 'contextmenu', (e) => e.preventDefault());
    listen(where, 'pointerdown', (e) => { dragging = true; if (e.button === 2) mouse.aim = true; else if (e.button === 0 && mouse.aim) mouse.fire = true; });
    listen(window, 'pointerup', (e) => { dragging = false; if (e.button === 2) mouse.aim = false; });
    listen(window, 'pointermove', (e) => { if (!dragging && !globalThis.document?.pointerLockElement) return; state.yaw -= e.movementX * 0.005; state.pitch = Math.max(-0.5, Math.min(1.1, state.pitch + e.movementY * 0.004)); });
    listen(where, 'wheel', (e) => { state.distance = Math.max(1.6, Math.min(9, state.distance + e.deltaY * 0.004)); });
  }

  const keyboard = () => {
    const down = (name) => KEYS[name].some((code) => held.has(code));
    const hit = (name) => KEYS[name].some((code) => pressed.has(code));
    const input = { forward: down('forward') - down('back'), side: down('right') - down('left'), sprint: down('sprint'), walk: down('walk'), crouch: down('crouch'), aim: down('aim') || mouse.aim, shoot: mouse.fire };
    for (const name of ['jump', 'punch', 'kick', 'roll', 'wave', 'sit', 'dance']) input[name] = hit(name);
    pressed.clear(); mouse.fire = false;
    return input;
  };

  /** Plays one movement; true when it started. */
  function play(name, { speed = 1, from = 0, to, fade = 0.14, arms } = {}) {
    if (!fitted.has(name) || (state.dead && !/^die/.test(name))) return false;
    if (/^die/.test(name)) { state.dead = true; state.speed = 0; }
    state.seated = name === 'sit_down';
    once = { name, t: from, speed, to: to ?? fitted.seconds(name) * (name === 'knockback' ? 0.7 : 1), fade, arms: arms ?? (ARMS_ONLY.has(name) && (state.speed > 0.2 || state.aiming || /shoot|reload|talk|wave/.test(name))) };
    times.set(name, from); fidget = null; still = 0;
    return true;
  }

  const blend = (half, wanted, dt, rate) => {
    const map = weights[half];
    for (const name of Object.keys(wanted)) if (!map.has(name)) map.set(name, 0);
    const soft = dt > 0 ? 1 - Math.exp(-dt * rate) : 1;
    let total = 0;
    for (const [name, w] of map) { const next = w + ((wanted[name] || 0) - w) * soft; map.set(name, next); total += next; }
    for (const [name, w] of map) {
      const action = fitted.action(name, half), share = w / (total || 1);
      action.setEffectiveWeight(share < 0.002 ? 0 : share);
      action.time = times.get(name) ?? 0;
      if (w < 0.001 && !wanted[name]) { action.setEffectiveWeight(0); map.delete(name); }
    }
  };

  function update(dt = 1 / 60, given) {
    dt = Math.min(0.05, Math.max(0, dt)); clock += dt;
    const input = { forward: 0, side: 0, ...(keys ? keyboard() : {}), ...given };
    const moveAsked = Math.hypot(input.forward, input.side) > 0.1;
    const level = water?.(root.position.x, root.position.z);
    const bed = ground(root.position.x, root.position.z);
    state.swimming = level !== undefined && level !== null && level - bed > 1.2;
    state.aiming = Boolean(input.aim) && !state.swimming && !state.dead;
    state.crouching = Boolean(input.crouch) && state.grounded && !state.swimming;

    /* Sitting and getting up. */
    if (input.sit && state.grounded && !state.dead) {
      if (state.seated) { state.seated = false; play('stand_up'); } else if (!once || ARMS_ONLY.has(once.name)) play('sit_down', { fade: 0.3 });
    }
    if (state.seated && moveAsked) { state.seated = false; play('stand_up', { speed: 1.5 }); }

    /* Climbing: the game says where the ladder or wall is, the climb input moves up (1), down (-1) or holds (0). */
    state.climbing = input.climb !== undefined && input.climb !== false && !state.dead;
    if (input.play) play(input.play);

    /* The actions. */
    if (!state.dead && !state.seated && !state.climbing) {
      if (input.punch) play(['punch', 'punch_cross', 'punch_hook'][punches++ % 3], { speed: 1.15, fade: 0.08 });
      if (input.kick && state.grounded) play('kick', { speed: 1.15, fade: 0.1 });
      if (input.shoot && state.aiming) play(shot, { fade: 0.04, arms: true });
      if (input.roll && state.grounded && !once) play('roll', { speed: 1.3, fade: 0.1 });
      if (input.wave) play('wave', { fade: 0.25 });
      if (input.dance) play('dance', { fade: 0.25, to: fitted.seconds('dance') * 4 });
      if (input.jump && state.grounded && !state.swimming) { state.vy = jumpSpeed; state.grounded = false; once = null; times.set('jump_air', 0); times.set('jump_start', 0.35); }
    }

    /* Where to go: the keys are read as the camera sees them. */
    const busy = state.dead || state.seated || state.climbing || (once && !once.arms && /^(kick|sit|stand|punch|hit|knockback|get_up|pick|open|die|block|slash|ledge)/.test(once.name));
    let top = input.sprint ? paces.sprint : input.walk ? paces.walk : paces.run;
    if (state.aiming) top = paces.walk;
    if (state.crouching) top = paces.crouch;
    if (state.swimming) top = 1.4;
    let wantX = 0, wantZ = 0;
    if (!busy && moveAsked) {
      const length = Math.max(1, Math.hypot(input.forward, input.side));
      const f = input.forward / length, s = input.side / length, sin = Math.sin(state.yaw), cos = Math.cos(state.yaw);
      // The camera looks along +z at yaw 0, so its right hand points to -x.
      const x = sin * f - cos * s, z = cos * f + sin * s;
      if (state.aiming) top = f < -0.3 ? paces.back : Math.abs(s) > Math.abs(f) ? paces.side : paces.walk;
      wantX = x * top; wantZ = z * top;
    }
    if (once?.name === 'roll') { wantX = Math.sin(state.heading) * 3.2; wantZ = Math.cos(state.heading) * 3.2; }

    /* Turning first, then speeding up: nobody slides sideways into a run. */
    if (state.aiming) state.heading = turnToward(state.heading, state.yaw, dt * 14);
    else if (wantX || wantZ) state.heading = turnToward(state.heading, Math.atan2(wantX, wantZ), dt * 11);
    const rate = state.grounded ? (wantX || wantZ ? 7 : 10) : 1.5;
    const ease = 1 - Math.exp(-dt * rate);
    if (state.aiming || !state.grounded) { state.vx += (wantX - state.vx) * ease; state.vz += (wantZ - state.vz) * ease; }
    else {
      const now = Math.hypot(state.vx, state.vz), next = now + (Math.hypot(wantX, wantZ) - now) * ease;
      state.vx = Math.sin(state.heading) * next; state.vz = Math.cos(state.heading) * next;
    }
    const x = root.position.x + state.vx * dt, z = root.position.z + state.vz * dt;
    if (!blocked?.(x, z)) { root.position.x = x; root.position.z = z; } else { state.vx = 0; state.vz = 0; }
    state.speed = Math.hypot(state.vx, state.vz);
    root.rotation.y = state.heading - fitted.facing;

    /* Up and down. */
    const under = ground(root.position.x, root.position.z);
    if (state.climbing) {
      state.grounded = true; state.vy = 0; state.vx = 0; state.vz = 0;
      root.position.y = Math.max(under, root.position.y + Number(input.climb) * 0.8 * dt);
    } else if (state.swimming) {
      state.grounded = true; state.vy = 0;
      root.position.y += (level - 1.25 - root.position.y) * (1 - Math.exp(-dt * 4));
    } else if (!state.grounded || under < root.position.y - 0.45) {
      state.grounded = false; state.vy -= gravity * dt; root.position.y += state.vy * dt;
      if (root.position.y <= under && state.vy <= 0) { root.position.y = under; state.grounded = true; landing = state.vy < -3.5 ? 0.28 : 0.001; times.set('jump_land', 0.1); state.vy = 0; }
    } else root.position.y += (under - root.position.y) * (1 - Math.exp(-dt * 18));
    landing = Math.max(0, landing - dt);

    /* Which movements, and how much of each. */
    const lower = {}, upper = {};
    const both = (name, weight) => { if (weight > 0) { lower[name] = (lower[name] || 0) + weight; upper[name] = (upper[name] || 0) + weight; } };
    const run = (name) => times.set(name, ((times.get(name) ?? 0) + dt) % fitted.seconds(name));
    let sharp = 9;
    if (state.climbing) {
      const length = fitted.seconds('climb');
      times.set('climb', (((times.get('climb') ?? 0) + dt * Number(input.climb)) % length + length) % length);
      both('climb', 1);
    } else if (state.swimming) {
      const name = state.speed > 0.35 ? 'swim' : 'tread';
      run(name); both(name, 1);
    } else if (!state.grounded) {
      const name = state.vy > 1.5 ? 'jump_start' : state.vy < -7 ? 'fall' : 'jump_air';
      if (name === 'jump_start') times.set(name, Math.min(0.75, (times.get(name) ?? 0.35) + dt)); else run(name);
      both(name, 1); sharp = 12;
    } else {
      /* The legs: gaits share one cycle, and it turns exactly as fast as the ground goes by. */
      const local = state.heading - Math.atan2(state.vx, state.vz);
      const ahead = state.speed > 0.05 ? Math.cos(local) : 1, sideways = state.speed > 0.05 ? Math.sin(local) : 0;
      const parts = {};
      if (state.crouching) {
        const t = Math.min(1, state.speed / 0.7);
        parts.crouch = 1 - t; parts.crouch_walk = t;
      } else if (state.aiming && (ahead < 0.7) && state.speed > 0.15) {
        const t = Math.min(1, state.speed / 0.7);
        parts.idle = 1 - t;
        // A positive angle here is movement to the right hand.
        if (ahead < -0.5) parts.walk_back = t; else parts[sideways > 0 ? 'strafe_right' : 'strafe_left'] = t;
      } else {
        const w = gaitWeights(state.speed, paces);
        if (w.idle) parts.idle = w.idle;
        for (const key of ['walk', 'run', 'sprint']) if (w[key]) parts[gait[key]] = w[key];
      }
      let cycle = 0, moving = 0;
      for (const [name, weight] of Object.entries(parts)) if (fitted.stride(name) > 0.1) { cycle += fitted.stride(name) * weight; moving += weight; }
      if (moving > 0) { const step = (state.speed * dt) / (cycle / moving); phase = (phase + step) % 1; state.stepped += step * 2; }
      for (const [name, weight] of Object.entries(parts)) {
        if (fitted.stride(name) > 0.1) times.set(name, ((phase + fitted.lead(name)) % 1) * fitted.seconds(name));
        else run(name);
        both(name, weight);
      }
      /* Someone left standing looks about. */
      still = state.speed < 0.05 && !once && !state.aiming && !state.crouching && !state.seated ? still + dt : 0;
      if (!still) fidget = null;
      if (still > nextFidget && !fidget) { fidget = FIDGETS[fidgets++ % FIDGETS.length]; times.set(fidget, 0); nextFidget = 6 + (fidgets % 3) * 2; }
      if (fidget) {
        const t = times.get(fidget) + dt;
        if (t >= fitted.seconds(fidget) - 0.3) { fidget = null; still = 0; }
        else { times.set(fidget, t); lower.idle = 0; upper.idle = 0; both(fidget, 1); sharp = 3.5; }
      }
      if (landing > 0.001 && state.speed < 1) { times.set('jump_land', Math.min(fitted.seconds('jump_land'), times.get('jump_land') + dt)); for (const map of [lower, upper]) { for (const k of Object.keys(map)) map[k] *= 0.3; map.jump_land = 0.7; } sharp = 16; }
    }
    if (state.seated && (!once || once.name === 'sit_down') && (!once || once.t >= once.to - 0.05)) {
      once = null; run('sit');
      for (const map of [lower, upper]) { for (const k of Object.keys(map)) delete map[k]; map.sit = 1; }
      sharp = 6;
    }
    if (state.aiming) { for (const k of Object.keys(upper)) delete upper[k]; run(aimPose); upper[aimPose] = 1; }

    /* A single movement laid over the rest. */
    if (once) {
      once.t += dt * once.speed;
      const length = fitted.seconds(once.name);
      const end = once.to, holds = HELD_AT_END.has(once.name);
      times.set(once.name, once.t > length ? (fitted.loops(once.name) ? once.t % length : length - 1e-3) : once.t);
      const share = holds || once.name === 'knockback' ? 1 : Math.max(0, Math.min(1, (end - once.t) / Math.max(0.05, once.fade * 1.6)));
      for (const [half, map] of [['lower', lower], ['upper', upper]]) {
        if (half === 'lower' && once.arms) continue;
        for (const k of Object.keys(map)) map[k] *= 1 - share;
        if (share > 0) map[once.name] = (map[once.name] || 0) + share;
      }
      sharp = Math.max(sharp, 0.9 / once.fade * 2.3);
      state.doing = once.name;
      if (once.t >= end && !holds) {
        const knocked = once.name === 'knockback';
        once = null;
        // Knocked down, then up again from the ground.
        if (knocked) play('get_up', { speed: 1.4, fade: 0.3 });
      }
    } else state.doing = '';

    blend('lower', lower, dt, sharp);
    blend('upper', upper, dt, once ? sharp : state.aiming ? 14 : 9);
    fitted.mixer.update(0);
    plantFeet(dt);
    if (camera) follow(dt);
    return state;
  }

  /* Each foot rests on the ground under it, and a planted foot does not slide. */
  function plantFeet(dt) {
    root.updateMatrixWorld(true);
    const lying = state.dead || state.climbing || /^(knockback|get_up|sit_down|stand_up)$/.test(state.doing) || state.swimming || state.seated || !state.grounded || once?.name === 'roll';
    const base = root.position.y, feet = [];
    for (const side of ['L', 'R']) {
      const foot = fitted.bones[`${side}foot`];
      const at = new THREE.Vector3().setFromMatrixPosition(foot.matrixWorld);
      feet.push({ side, foot, at, height: at.y - base, under: ground(at.x, at.z) });
    }
    if (lying) { locks.L = locks.R = null; drop *= Math.exp(-dt * 10); return; }
    /* The hips come down to what the lower foot needs on a slope or a step. */
    const need = Math.max(-0.4, Math.min(0, ...feet.map((f) => f.under - base)));
    drop += (need - drop) * (dt > 0 ? 1 - Math.exp(-dt * 12) : 1);
    if (Math.abs(drop) > 0.001) {
      const pelvis = fitted.bones.pelvis;
      pelvis.getWorldPosition(temp); temp.y += drop;
      pelvis.position.copy(pelvis.parent.worldToLocal(temp));
      pelvis.updateWorldMatrix(false, true);
    }
    for (const f of feet) {
      const down = f.height < fitted.ankle + 0.035;
      const target = new THREE.Vector3(f.at.x, f.under + Math.max(fitted.ankle * 0.9, f.height), f.at.z);
      let lock = locks[f.side];
      if (down && !lock) lock = locks[f.side] = { x: f.at.x, z: f.at.z, hold: 1 };
      if (lock) {
        const gone = Math.hypot(lock.x - f.at.x, lock.z - f.at.z);
        if (!down || gone > (state.speed < 0.1 ? 0.14 : 0.22)) lock.hold -= dt * 9;
        if (lock.hold <= 0) locks[f.side] = null;
        else { target.x += (lock.x - f.at.x) * lock.hold; target.z += (lock.z - f.at.z) * lock.hold; }
      }
      if (target.distanceTo(temp.setFromMatrixPosition(f.foot.matrixWorld)) > 0.004) reachWithLeg(THREE, fitted.bones[`${f.side}thigh`], fitted.bones[`${f.side}calf`], f.foot, target);
    }
  }

  const look = new THREE.Vector3(), eye = new THREE.Vector3();
  let looked = false, reach = state.distance;
  /* Over the shoulder, closer when aiming. */
  function follow(dt) {
    const wanted = state.aiming ? 1.8 : state.distance;
    reach += (wanted - reach) * (1 - Math.exp(-dt * 10));
    // The shoulder offset stays inside the picture, on a tall phone screen too.
    const half = Math.tan(((camera.fov || 50) * Math.PI) / 360) * (camera.aspect || 1.6);
    const back = reach, side = Math.min(state.aiming ? 0.55 : 0.25, back * half * 0.45);
    const sin = Math.sin(state.yaw), cos = Math.cos(state.yaw);
    const goal = new THREE.Vector3(root.position.x - cos * side, root.position.y + (state.crouching || state.seated ? 1.05 : 1.45), root.position.z + sin * side);
    if (!looked) { look.copy(goal); looked = true; }
    look.lerp(goal, 1 - Math.exp(-dt * 14));
    const flat = Math.cos(state.pitch) * back;
    eye.set(look.x - sin * flat, look.y + Math.sin(state.pitch) * back, look.z - cos * flat);
    eye.y = Math.max(eye.y, ground(eye.x, eye.z) + 0.25);
    camera.position.copy(eye);
    camera.lookAt(look);
  }

  return {
    root, person, state, play, update, fitted,
    get position() { return root.position; },
    revive() { state.dead = false; once = null; },
    dispose() { for (const [target, type, fn] of listeners) target?.removeEventListener(type, fn); fitted.mixer.stopAllAction(); root.parent?.remove(root); },
  };
}

/* One angle moved toward another the short way round. */
function turnToward(from, to, share) {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + d * (1 - Math.exp(-share));
}

/**
 * A lifelike player in one call:
 *   const hero = await lifelikePlayer(THREE, { FBXLoader, TGALoader }, { who: 'Male_Adult_01', scene, camera, ground: (x, z) => 0, element: renderer.domElement });
 *   each frame: hero.update(dt); // WASD move, Shift sprint, Space jump, C crouch, F punch, G kick, R roll, E sit, Q wave, right mouse aim, left shoot
 * With keys: false, steer it: hero.update(dt, { forward: 1, side: 0, sprint, walk, crouch, aim, shoot, jump, punch, kick, play: 'hit' }).
 * { climb: 1 } climbs a ladder or wall where your game puts one. hero.play(name) plays any of MOTION_NAMES, hero.state tells speed, grounded, doing, dead. blocked(x, z) stops walls,
 * water(x, z) gives the water level for swimming, weapon is 'pistol', 'rifle' or 'fists'.
 */
async function lifelikePlayer(THREE, loaders, { who = 'Male_Adult_01', scene, camera, at = [0, 0, 0], high = 1.75, keys = true, motions, base, onProgress, ...more } = {}) {
  const [pack, person] = await Promise.all([motions || loadMotions({ base }), human(THREE, loaders, who, { moves: [], high, onProgress })]);
  person.root.position.set(at[0], at[1], at[2]);
  scene?.add(person.root);
  return motionController(THREE, person, fitMotions(THREE, person, pack), { camera, keys, female: /(^|_)Female(_|$)/.test(who), ...more });
}

export { lifelikePlayer };
export { MOTION_NAMES, boneKey, fitMotions, gaitWeights, loadMotions, motionBase, motionController, reachWithLeg, readMotionPack, turnToward };
