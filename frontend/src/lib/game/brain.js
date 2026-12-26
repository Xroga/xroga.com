/**
 * How characters think, and how a game camera moves. Xroga's own code, plain JavaScript, no download. The behaviour tree
 * follows the node kinds of BehaviorTree.CPP and LimboAI (both MIT); the camera rigs follow what Phantom Camera (MIT)
 * offers. No code of theirs is used.
 */

const DONE = 'success', FAILED = 'failure', RUNNING = 'running';

/*
 * A tree is data: a node is [kind, ...]. A name stands for one of the doer's actions; it gets (me, seconds, memory) and
 * returns true, false, nothing (still going) or one of 'success', 'failure', 'running'.
 */
const NODES = {
  sequence: (run, kids, m) => { for (let i = m.at || 0; i < kids.length; i += 1) { const r = run(kids[i], i); if (r !== DONE) { m.at = r === RUNNING ? i : 0; return r; } } m.at = 0; return DONE; },
  selector: (run, kids, m) => { for (let i = m.at || 0; i < kids.length; i += 1) { const r = run(kids[i], i); if (r !== FAILED) { m.at = r === RUNNING ? i : 0; return r; } } m.at = 0; return FAILED; },
  /* Looked at from the top every time, so something urgent cuts in on what was going on. */
  priority: (run, kids, m, _a, _me, _dt, drop) => { for (let i = 0; i < kids.length; i += 1) { const r = run(kids[i], i); if (r !== FAILED) { if (m.at !== undefined && m.at !== i) drop(m.at); m.at = r === RUNNING ? i : undefined; return r; } } return FAILED; },
  parallel: (run, kids) => { const all = kids.map((kid, i) => run(kid, i)); return all.includes(FAILED) ? FAILED : all.every((r) => r === DONE) ? DONE : RUNNING; },
  random: (run, kids, m, _a, me) => { m.at = m.at ?? Math.floor((me.random || Math.random)() * kids.length); const r = run(kids[m.at], m.at); if (r !== RUNNING) m.at = undefined; return r; },
  invert: (run, [kid]) => { const r = run(kid, 0); return r === DONE ? FAILED : r === FAILED ? DONE : RUNNING; },
  succeed: (run, [kid]) => (run(kid, 0) === RUNNING ? RUNNING : DONE),
  repeat: (run, [kid], m, times) => { const r = run(kid, 0); if (r === RUNNING) return RUNNING; if (r === FAILED) { m.n = 0; return FAILED; } m.n = (m.n || 0) + 1; if (times && m.n >= times) { m.n = 0; return DONE; } return RUNNING; },
  retry: (run, [kid], m, times = 3) => { const r = run(kid, 0); if (r !== FAILED) { if (r === DONE) m.n = 0; return r; } m.n = (m.n || 0) + 1; if (m.n >= times) { m.n = 0; return FAILED; } return RUNNING; },
  cooldown: (run, [kid], m, seconds, _me, dt) => { m.left = Math.max(0, (m.left || 0) - dt); if (m.left > 0 && !m.going) return FAILED; const r = run(kid, 0); m.going = r === RUNNING; if (r !== RUNNING) m.left = seconds; return r; },
  limit: (run, [kid], m, seconds, _me, dt) => { m.t = (m.t || 0) + dt; const r = m.t > seconds ? FAILED : run(kid, 0); if (r !== RUNNING) m.t = 0; return r; },
  wait: (_run, _k, m, seconds, _me, dt) => { m.t = (m.t || 0) + dt; if (m.t < seconds) return RUNNING; m.t = 0; return DONE; },
  chance: (run, [kid], m, odds, me) => { if (!m.going && (me.random || Math.random)() > odds) return FAILED; const r = run(kid, 0); m.going = r === RUNNING; return r; },
};
const WITH_VALUE = new Set(['repeat', 'retry', 'cooldown', 'limit', 'wait', 'chance']);

/**
 * behaviour(tree, actions) gives one mind per character: const mind = behaviour(['priority', ['sequence', 'seesPlayer',
 * 'attack'], ['sequence', 'heardNoise', 'goLook'], 'patrol'], { seesPlayer, attack, heardNoise, goLook, patrol });
 * mind.tick(me, seconds) each step. Kinds: sequence, selector, priority, parallel, random; invert, succeed; with a number
 * first: repeat, retry, cooldown, limit, wait, chance. mind.path lists the actions run last, for a debug line.
 */
function behaviour(tree, actions = {}) {
  const check = (node) => {
    if (typeof node === 'string' || typeof node === 'function') { if (typeof node === 'string' && !actions[node]) throw new Error(`The tree names "${node}", which is not among the actions`); return; }
    if (!Array.isArray(node) || !NODES[node[0]]) throw new Error(`Not a node of a tree: ${JSON.stringify(node)}`);
    node.slice(WITH_VALUE.has(node[0]) ? 2 : 1).forEach(check);
  };
  check(tree);
  let memory = {};
  const mind = {
    path: [], reset() { memory = {}; },
    tick(me, dt = 1 / 60) {
      mind.path = [];
      const step = (node, key) => {
        const m = (memory[key] ||= {});
        if (typeof node === 'string' || typeof node === 'function') {
          const act = typeof node === 'string' ? actions[node] : node, said = act(me, dt, m);
          mind.path.push(typeof node === 'string' ? node : node.name || 'action');
          return said === true ? DONE : said === false ? FAILED : said === DONE || said === FAILED ? said : RUNNING;
        }
        const [kind, ...rest] = node, value = WITH_VALUE.has(kind) ? rest.shift() : undefined;
        const drop = (i) => { for (const old of Object.keys(memory)) if (old === `${key}.${i}` || old.startsWith(`${key}.${i}.`)) delete memory[old]; };
        return NODES[kind]((kid, i) => step(kid, `${key}.${i}`), rest, m, value, me, dt, drop);
      };
      return step(tree, '0');
    },
  };
  return mind;
}

/**
 * Whether one character can see or hear another: senses(me, other, walls, { range: 25, angle: 110, hearing: 6 }).
 * me and other are { x, y, z } with me.yaw (0 faces -z); walls are boxes { x, y, z, w, h, d }. Gives { seen, heard, far }.
 */
function senses(me, other, walls = [], { range = 25, angle = 110, hearing = 6, noise = 0, eye = 1.6 } = {}) {
  const dx = other.x - me.x, dz = other.z - me.z, far = Math.hypot(dx, dz);
  const facing = far < 0.001 ? 1 : (-Math.sin(me.yaw || 0) * dx - Math.cos(me.yaw || 0) * dz) / far;
  let seen = far <= range && facing >= Math.cos((angle * Math.PI) / 360);
  if (seen) {
    const from = [me.x, (me.y || 0) + eye, me.z], to = [other.x, (other.y || 0) + eye * 0.75, other.z];
    seen = !walls.some((w) => {
      let near = 0, away = 1;
      for (let axis = 0; axis < 3; axis += 1) {
        const c = [w.x, w.y, w.z][axis], half = [w.w, w.h, w.d][axis] / 2, d = to[axis] - from[axis];
        if (Math.abs(d) < 1e-9) { if (from[axis] < c - half || from[axis] > c + half) return false; continue; }
        const a = (c - half - from[axis]) / d, b = (c + half - from[axis]) / d;
        near = Math.max(near, Math.min(a, b)); away = Math.min(away, Math.max(a, b));
      }
      return near <= away;
    });
  }
  return { seen, heard: far <= hearing + noise, far };
}

/**
 * A game and film camera: const shots = cameraRig(THREE, camera). shots.add('play', { follow: hero.root,
 * offset: [0, 2.2, 4.5], look: hero.root, lookUp: 1.4, damping: 8, priority: 10 }); shots.add('duel', { group: [a, b],
 * offset: [0, 3, 6], priority: 0 }); shots.use('duel') glides there over blend seconds; shots.shake(0.6);
 * shots.update(seconds) each picture. follow may also be a point [x, y, z] or path (a function of seconds giving one);
 * group frames all of them, moving back as they spread; deadZone lets the target move that far before the camera does;
 * behind turns the offset with the target. The highest priority is shown unless use() chose one.
 */
function cameraRig(THREE, camera) {
  const rigs = new Map(), at = new THREE.Vector3().copy(camera.position), look = new THREE.Vector3(), want = new THREE.Vector3(), seen = new THREE.Vector3();
  const from = { at: new THREE.Vector3(), look: new THREE.Vector3(), fov: camera.fov };
  let chosen = null, live = null, mix = 1, long = 0.8, clock = 0, shake = 0, started = false;
  const spot = (thing, out) => (Array.isArray(thing) ? out.set(...thing) : typeof thing === 'function' ? out.set(...thing(clock)) : thing.getWorldPosition(out));
  const best = () => chosen || [...rigs.entries()].sort((a, b) => (b[1].priority || 0) - (a[1].priority || 0))[0]?.[0];
  const aim = (rig, dt) => {
    let spread = 0;
    if (rig.group) {
      const points = rig.group.map((one) => spot(one, new THREE.Vector3()));
      seen.set(0, 0, 0); points.forEach((p) => seen.add(p)); seen.divideScalar(points.length || 1);
      spread = Math.max(0, ...points.map((p) => p.distanceTo(seen)));
    } else if (rig.follow) spot(rig.follow, seen);
    else seen.set(0, 0, 0);
    if (rig.deadZone && rig.held && rig.held.distanceTo(seen) < rig.deadZone) seen.copy(rig.held);
    else if (rig.deadZone) rig.held = (rig.held || new THREE.Vector3()).copy(seen);
    const off = new THREE.Vector3(...(rig.offset || [0, 2.5, 5]));
    if (spread) off.multiplyScalar(1 + spread / Math.max(1, off.length()));
    if (rig.behind && rig.follow?.quaternion) off.applyQuaternion(rig.follow.getWorldQuaternion(new THREE.Quaternion()));
    want.copy(seen).add(off);
    const eye = rig.look ? spot(rig.look, new THREE.Vector3()) : seen.clone();
    eye.y += rig.lookUp ?? 1;
    const soft = rig.damping && dt ? 1 - Math.exp(-rig.damping * dt) : 1;
    rig.at = rig.at ? rig.at.lerp(want, soft) : want.clone();
    rig.eye = rig.eye ? rig.eye.lerp(eye, soft) : eye.clone();
  };
  return {
    get now() { return live; },
    add(name, rig) { rigs.set(name, { ...rig }); return this; },
    use(name, seconds = 0.8) { if (name && !rigs.has(name)) throw new Error(`No camera shot called ${name}`); chosen = name || null; long = seconds; return this; },
    shake(strength = 0.5) { shake = Math.min(2, shake + strength); },
    update(dt = 1 / 60) {
      clock += dt;
      const name = best(), rig = rigs.get(name); if (!rig) return;
      if (name !== live) {
        from.at.copy(at); from.look.copy(look); from.fov = camera.fov; mix = started && long > 0 ? 0 : 1; rig.at = rig.eye = null; live = name;
      }
      aim(rig, dt); started = true;
      mix = Math.min(1, mix + dt / Math.max(0.001, long));
      const eased = mix * mix * (3 - 2 * mix);
      at.lerpVectors(from.at, rig.at, eased); look.lerpVectors(from.look, rig.eye, eased);
      camera.position.copy(at); camera.lookAt(look);
      const fov = from.fov + ((rig.fov ?? from.fov) - from.fov) * eased;
      if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }
      if (shake > 0.001) {
        const k = shake * shake * 0.08;
        camera.position.x += Math.sin(clock * 61) * k; camera.position.y += Math.sin(clock * 47 + 2) * k; camera.rotation.z += Math.sin(clock * 53 + 1) * k * 0.4;
        shake *= Math.exp(-dt * 6);
      }
    },
  };
}

export { behaviour, cameraRig, senses };
