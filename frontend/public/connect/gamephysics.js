/*
 * Real physics for a three.js game: bodies, a walker, cars with springs, ropes, ragdolls, blasts, rays, and how hard things hit.
 * Uses Rapier (Apache-2.0). Made by Xroga, free to use in anything you make. Import it only where the game needs it: it adds about 2 MB.
 */
import * as THREE from 'three/webgpu';
import RAPIER from '@dimforge/rapier3d-compat';
export { RAPIER };
const v3 = a => (Array.isArray(a) ? { x: a[0], y: a[1], z: a[2] } : a);

/** `game` is what createGame gives, or anything with a scene. Call world.step(1 / 60) in update(dt). */
export async function physics(game, { gravity = -9.81 } = {}) {
  await RAPIER.init();
  const world = new RAPIER.World({ x: 0, y: gravity, z: 0 }), events = new RAPIER.EventQueue(true), things = new Set(), owner = new Map(), cars = new Set(), after = new Set(); let fine = 1;
  const at = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3(), inverse = new THREE.Matrix4(), whole = new THREE.Matrix4();

  /** The shape of an object with everything in it, in its own space with its size in the world. */
  function shapeOf(object, kind) {
    object.updateWorldMatrix(true, true); object.matrixWorld.decompose(at, turn, size); inverse.compose(at, turn, new THREE.Vector3(1, 1, 1)).invert();
    const points = [], index = [], p = new THREE.Vector3();
    object.traverse(part => { const g = part.geometry; if (!g?.attributes.position || part.isInstancedMesh || part.isSprite) return; const from = points.length / 3, pos = g.attributes.position; whole.multiplyMatrices(inverse, part.matrixWorld);
      for (let i = 0; i < pos.count; i++) { p.fromBufferAttribute(pos, i).applyMatrix4(whole); points.push(p.x, p.y, p.z); }
      if (g.index) for (let i = 0; i < g.index.count; i++) index.push(from + g.index.getX(i)); else for (let i = 0; i < pos.count; i++) index.push(from + i); });
    if (!points.length) throw new Error('physics: this object has no surface');
    const box = new THREE.Box3().setFromArray(points), half = box.getSize(new THREE.Vector3()).multiplyScalar(0.5), mid = box.getCenter(new THREE.Vector3()), least = 0.005;
    const made = kind === 'ball' ? RAPIER.ColliderDesc.ball(Math.max(half.x, half.y, half.z))
      : kind === 'capsule' ? RAPIER.ColliderDesc.capsule(Math.max(least, half.y - Math.max(half.x, half.z)), Math.max(half.x, half.z))
      : kind === 'cylinder' ? RAPIER.ColliderDesc.cylinder(half.y, Math.max(half.x, half.z))
      : kind === 'mesh' ? RAPIER.ColliderDesc.trimesh(new Float32Array(points), new Uint32Array(index))
      : kind === 'hull' ? RAPIER.ColliderDesc.convexHull(new Float32Array(points))
      : RAPIER.ColliderDesc.cuboid(Math.max(least, half.x), Math.max(least, half.y), Math.max(least, half.z));
    if (!made) throw new Error('physics: no hull fits this object, use shape: "box"');
    return kind === 'mesh' || kind === 'hull' ? made : made.setTranslation(mid.x, mid.y, mid.z);
  }
  const place = one => { const p = one.body.translation(), r = one.body.rotation(); one.before.copy(one.now); one.was.copy(one.is); one.now.set(p.x, p.y, p.z); one.is.set(r.x, r.y, r.z, r.w); };
  const show = (one, share) => { at.lerpVectors(one.before, one.now, share); turn.slerpQuaternions(one.was, one.is, share); const up = one.object.parent;
    if (up && up !== game.scene) { up.updateWorldMatrix(true, false); up.worldToLocal(at); turn.premultiply(up.getWorldQuaternion(new THREE.Quaternion()).invert()); } one.object.position.copy(at); one.object.quaternion.copy(turn); };

  const kit = { RAPIER, world, things,
    /** A body for an object that is already in its place. fixed: the ground; moved: you move it (lifts, doors). A 'mesh' shape is for what does not move. */
    add(object, { shape = 'box', mass, density = 1, bounce = 0.1, friction = 0.7, fixed = shape === 'mesh', moved = false, damping = 0.02, spin = 0.05, fast = false, onHit, from = 0 } = {}) {
      const collider = shapeOf(object, shape); object.matrixWorld.decompose(at, turn, size);
      const body = world.createRigidBody((fixed ? RAPIER.RigidBodyDesc.fixed() : moved ? RAPIER.RigidBodyDesc.kinematicPositionBased() : RAPIER.RigidBodyDesc.dynamic()).setTranslation(at.x, at.y, at.z).setRotation(turn).setLinearDamping(damping).setAngularDamping(spin).setCcdEnabled(fast));
      if (mass) collider.setMass(mass); else collider.setDensity(density);
      collider.setRestitution(bounce).setFriction(friction); if (onHit) collider.setActiveEvents(RAPIER.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(from);
      const c = world.createCollider(collider, body), one = { object, body, collider: c, onHit, before: at.clone(), now: at.clone(), was: turn.clone(), is: turn.clone(), push(force) { body.applyImpulse(v3(force), true); }, remove() { things.delete(one); owner.delete(c.handle); if (body.isValid()) world.removeRigidBody(body); } };
      things.add(one); owner.set(c.handle, one); return one;
    },
    /** A person or animal: walks up steps and slopes, slides along walls. move([x, y, z] in metres a second, dt) does gravity and says whether it stands. */
    walker(object, { step = 0.35, slope = 50, stick = 0.3, push = true } = {}) {
      const one = kit.add(object, { shape: 'capsule', moved: true }), c = world.createCharacterController(0.02); let fall = 0;
      c.enableAutostep(step, 0.15, true); c.setMaxSlopeClimbAngle(slope * Math.PI / 180); c.setMinSlopeSlideAngle(slope * Math.PI / 180); c.enableSnapToGround(stick); c.setApplyImpulsesToDynamicBodies(push);
      return Object.assign(one, { ground: false, jump(speed = 5) { fall = speed; one.ground = false; }, move([x, , z], dt) { fall += gravity * (fall < 0 ? 1.9 : 1) * dt; if (fall > 0) c.disableSnapToGround(); else c.enableSnapToGround(stick);
        c.computeColliderMovement(one.collider, { x: x * dt, y: fall * dt, z: z * dt }); const d = c.computedMovement(), p = one.body.translation(); one.ground = c.computedGrounded(); if (one.ground && fall < 0) fall = -0.5; one.body.setNextKinematicTranslation({ x: p.x + d.x, y: p.y + d.y, z: p.z + d.z }); return one.ground; } });
    },
    /** A car; speed in metres a second forwards, sliding in metres a second sideways. wheels: [{ object, at: [x, y, z] in the body, radius, steer, drive }]. Forward is -z. drive({ gas -1..1, brake 0..1, steer -1..1, hand 0..1 }) every step. */
    car(object, wheels, { mass = 1200, power = 6000, brakes = 60, lock = 0.55, spring = 32, rest = 0.3, travel = 0.22, grip = 2, side = 1 } = {}) {
      const one = kit.add(object, { mass, friction: 0.3, spin: 0.4 }), c = world.createVehicleController(one.body); one.body.setAdditionalMassProperties(mass * 0.6, { x: 0, y: -0.35, z: 0 }, { x: mass * 0.3, y: mass * 0.3, z: mass * 0.3 }, { x: 0, y: 0, z: 0, w: 1 }, true);
      c.indexUpAxis = 1; c.setIndexForwardAxis = 2; let angle = 0;
      wheels.forEach((w, i) => { c.addWheel(v3(w.at), { x: 0, y: -1, z: 0 }, { x: -1, y: 0, z: 0 }, rest, w.radius); c.setWheelSuspensionStiffness(i, spring); c.setWheelSuspensionCompression(i, 0.45 * 2 * Math.sqrt(spring)); c.setWheelSuspensionRelaxation(i, 0.6 * 2 * Math.sqrt(spring)); c.setWheelMaxSuspensionTravel(i, travel); c.setWheelFrictionSlip(i, grip); c.setWheelSideFrictionStiffness(i, side); });
      const driven = wheels.filter(w => w.drive).length || 1, car = Object.assign(one, { controller: c, speed: 0, sliding: 0,
        drive({ gas = 0, brake = 0, steer = 0, hand = 0 }) { const quick = Math.min(1, Math.abs(car.speed) / 40); angle += (steer * lock * (1 - 0.65 * quick) - angle) * 0.18; if (gas || brake || steer) one.body.wakeUp();
          wheels.forEach((w, i) => { c.setWheelSteering(i, w.steer ? angle : 0); c.setWheelEngineForce(i, w.drive ? -gas * power / driven : 0); c.setWheelBrake(i, brake * brakes + (w.steer ? 0 : hand * brakes)); c.setWheelFrictionSlip(i, w.steer ? grip : grip * (1 - 0.6 * hand)); }); },
        wheels(dt) { c.updateVehicle(dt); const p = one.body.linvel(); at.set(p.x, p.y, p.z).applyQuaternion(one.is.clone().invert()); car.speed = -at.z; car.sliding = Math.abs(at.x); }, draw() { wheels.forEach((w, i) => { if (!w.object) return; w.object.position.set(w.at[0], w.at[1] - (c.wheelSuspensionLength(i) ?? rest), w.at[2]); w.object.rotation.set(-(c.wheelRotation(i) ?? 0), c.wheelSteering(i) ?? 0, 0, 'YXZ'); }); } });
      cars.add(car); return car;
    },
    /** A rope or chain through points: links with joints. Give object to draw each link, or read links[i].body. hold: the first one stays where it is. */
    rope(points, { thick = 0.05, density = 1, hold = true, make } = {}) {
      const links = [], up = new THREE.Vector3(0, 1, 0); let last;
      points.slice(1).forEach((to, i) => { const a = new THREE.Vector3(...points[i]), b = new THREE.Vector3(...to), long = a.distanceTo(b), object = make?.(long, thick) ?? new THREE.Mesh(new THREE.CapsuleGeometry(thick, Math.max(0.01, long - thick * 2), 4, 8), new THREE.MeshStandardNodeMaterial({ color: 0x6b5a45, roughness: 0.9 }));
        object.position.copy(a).lerp(b, 0.5); object.quaternion.setFromUnitVectors(up, b.clone().sub(a).normalize()); object.castShadow = true; game.scene.add(object); const one = kit.add(object, { shape: 'capsule', density, damping: 0.4, spin: 0.8 });
        const end = { x: 0, y: long / 2, z: 0 }, start = { x: 0, y: -long / 2, z: 0 }; one.long = long;
        if (!last && hold) { const pin = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(a.x, a.y, a.z)); world.createImpulseJoint(RAPIER.JointData.spherical({ x: 0, y: 0, z: 0 }, start), pin, one.body, true); }
        if (last) world.createImpulseJoint(RAPIER.JointData.spherical({ x: 0, y: last.long / 2, z: 0 }, start), last.body, one.body, true).setContactsEnabled(false); one.end = end; links.push(one); last = one; });
      return links;
    },
    /** A figure that falls. parts: [{ object, to: index of the part it hangs on, at: [x, y, z] in the world where they meet }]; every part is an object in the scene. */
    ragdoll(parts, { density = 1, stiff = 1.5 } = {}) {
      const made = parts.map(part => kit.add(part.object, { shape: part.shape ?? 'capsule', density, damping: 0.1, spin: stiff, bounce: 0 }));
      // A light arm under a heavy body throws it back up like a spring, so no part weighs less than a third of the heaviest, and the steps are finer.
      const most = Math.max(...made.map(one => one.body.mass())); for (const one of made) if (one.body.mass() < most * 0.35) one.collider.setMass(most * 0.35); fine = 2;
      parts.forEach((part, i) => { if (part.to === undefined) return; const own = one => { const p = new THREE.Vector3(...part.at).sub(one.now).applyQuaternion(one.is.clone().invert()); return { x: p.x, y: p.y, z: p.z }; }, a = made[part.to], b = made[i]; world.createImpulseJoint(RAPIER.JointData.spherical(own(a), own(b)), a.body, b.body, true).setContactsEnabled(false); });
      return made;
    },
    /** Everything near is thrown outwards, less with distance. */
    blast(where, power = 20, reach = 8) { const p = v3(where); for (const one of things) { if (!one.body.isDynamic()) continue; const t = one.body.translation(), d = new THREE.Vector3(t.x - p.x, t.y - p.y + 0.4, t.z - p.z), far = d.length(); if (far > reach) continue; d.normalize().multiplyScalar(power * (1 - far / reach) * Math.min(one.body.mass(), 50)); one.body.applyImpulse(d, true); one.body.applyTorqueImpulse({ x: d.z * 0.1, y: 0, z: -d.x * 0.1 }, true); } },
    /** What a straight line meets first: { thing, at, normal, far }, or nothing. skip: a thing it goes through. */
    ray(from, to, { skip } = {}) { const a = new THREE.Vector3(...Object.values(v3(from))), d = new THREE.Vector3(...Object.values(v3(to))).sub(a), long = d.length(); d.normalize(); const hit = world.castRayAndGetNormal(new RAPIER.Ray(a, d), long, true, undefined, undefined, undefined, skip?.body); return hit ? { thing: owner.get(hit.collider.handle), at: a.addScaledVector(d, hit.timeOfImpact), normal: hit.normal, far: hit.timeOfImpact } : undefined; },
    /** One fixed step. onHit(other, force in newtons) is called afterwards, so it may add or remove things. */
    step(dt = 1 / 60) { for (const car of cars) if (car.body.isValid()) car.wheels(dt); world.timestep = dt / fine; for (let i = 0; i < fine; i++) world.step(events); for (const one of things) place(one);
      events.drainContactForceEvents(e => { const a = owner.get(e.collider1()), b = owner.get(e.collider2()), force = e.maxForceMagnitude(); if (a?.onHit) after.add([a, b, force]); if (b?.onHit) after.add([b, a, force]); }); for (const [one, other, force] of after) one.onHit(other, force); after.clear(); kit.draw(1); },
    /** For screens faster than the steps: share 0..1 of the way from the last step to this one. */
    draw(share = 1) { for (const one of things) if (!one.body.isFixed()) show(one, share); for (const car of cars) if (things.has(car)) car.draw(); } };
  return kit;
}
