/**
 * Heavy physics for many bodies at once and for ragdolls whose joints only bend as a body's do, on JoltPhysics (MIT,
 * by Jorrit Rouwe; loaded from its official web build). Metres, seconds, y up. For a few bodies openWorld needs no download.
 *
 * const world = await joltWorld(THREE, { scene }); world.add(floor, { fixed: true }); world.add(crate);
 * const doll = world.ragdoll({ at: [0, 1, 0] }); doll.push([40, 20, 0]); each frame world.step(dt).
 */
const JOLT_URL = 'https://cdn.jsdelivr.net/npm/jolt-physics@1.1.2/dist/jolt-physics.wasm-compat.js';
// A person in metres: [name, parent, centre height, sideways, half length, radius, lies along x, joint height, joint sideways, swing, twist]
const DOLL = [
  ['hips', '', 1.0, 0, 0.06, 0.13, true],
  ['chest', 'hips', 1.3, 0, 0.1, 0.15, false, 1.14, 0, 0.4, 0.3],
  ['head', 'chest', 1.68, 0, 0.03, 0.11, false, 1.55, 0, 0.6, 0.6],
  ...[-1, 1].flatMap((s) => [
    [s < 0 ? 'armL' : 'armR', 'chest', 1.42, s * 0.34, 0.09, 0.055, true, 1.42, s * 0.19, 1.4, 0.6],
    [s < 0 ? 'handL' : 'handR', s < 0 ? 'armL' : 'armR', 1.42, s * 0.64, 0.1, 0.045, true, 1.42, s * 0.49, 1.2, 0.3],
    [s < 0 ? 'legL' : 'legR', 'hips', 0.72, s * 0.11, 0.15, 0.075, false, 0.93, s * 0.11, 0.9, 0.2],
    [s < 0 ? 'shinL' : 'shinR', s < 0 ? 'legL' : 'legR', 0.29, s * 0.11, 0.17, 0.06, false, 0.5, s * 0.11, 0.8, 0.1],
  ]),
];

async function joltWorld(THREE, { scene, gravity = -9.81, library } = {}) {
  const made = library || await import(/* @vite-ignore */ /* webpackIgnore: true */ JOLT_URL);
  const J = await made.default();
  const STILL = 0, LOOSE = 1;
  const pairs = new J.ObjectLayerPairFilterTable(2);
  pairs.EnableCollision(STILL, LOOSE); pairs.EnableCollision(LOOSE, LOOSE);
  const layers = new J.BroadPhaseLayerInterfaceTable(2, 2);
  layers.MapObjectToBroadPhaseLayer(STILL, new J.BroadPhaseLayer(0)); layers.MapObjectToBroadPhaseLayer(LOOSE, new J.BroadPhaseLayer(1));
  const settings = new J.JoltSettings();
  settings.mObjectLayerPairFilter = pairs; settings.mBroadPhaseLayerInterface = layers;
  settings.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(layers, 2, pairs, 2);
  const jolt = new J.JoltInterface(settings); J.destroy(settings);
  const system = jolt.GetPhysicsSystem(), bodies = system.GetBodyInterface();
  system.SetGravity(new J.Vec3(0, gravity, 0));
  const shown = [], all = [];
  let dolls = 0;

  const vec = (v) => new J.Vec3(v[0], v[1], v[2]);
  function body(shape, at, q, { fixed, mass, friction = 0.6, bounce = 0.1, group } = {}) {
    const s = new J.BodyCreationSettings(shape, new J.RVec3(at[0], at[1], at[2]), new J.Quat(q[0], q[1], q[2], q[3]), fixed ? J.EMotionType_Static : J.EMotionType_Dynamic, fixed ? STILL : LOOSE);
    s.mFriction = friction; s.mRestitution = bounce;
    if (mass > 0 && !fixed) { s.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia; s.mMassPropertiesOverride.mMass = mass; }
    if (group) { s.mCollisionGroup.SetGroupFilter(group.filter); s.mCollisionGroup.SetGroupID(group.id); s.mCollisionGroup.SetSubGroupID(group.part); }
    const one = bodies.CreateBody(s); J.destroy(s);
    bodies.AddBody(one.GetID(), J.EActivation_Activate);
    all.push(one);
    return one;
  }
  function handle(one, mesh) {
    const id = one.GetID();
    const me = {
      mesh, body: one,
      push(v, at) { bodies.ActivateBody(id); if (at) bodies.AddImpulse(id, vec(v), new J.RVec3(at[0], at[1], at[2])); else bodies.AddImpulse(id, vec(v)); },
      speed(v) { if (v) { bodies.ActivateBody(id); bodies.SetLinearVelocity(id, vec(v)); } const now = bodies.GetLinearVelocity(id); return [now.GetX(), now.GetY(), now.GetZ()]; },
      at() { const p = one.GetPosition(); return [p.GetX(), p.GetY(), p.GetZ()]; },
      remove() { const i = shown.indexOf(me); if (i >= 0) shown.splice(i, 1); bodies.RemoveBody(id); bodies.DestroyBody(id); all.splice(all.indexOf(one), 1); mesh?.removeFromParent?.(); },
    };
    if (mesh) shown.push(me);
    return me;
  }
  // The solid that fits a mesh: a ball or box for those shapes, the outer hull otherwise, the very triangles for a still one.
  function shapeOf(mesh, { shape, fixed }) {
    const g = mesh.geometry, kind = shape || (g.type === 'SphereGeometry' ? 'ball' : g.type === 'BoxGeometry' || g.type === 'PlaneGeometry' ? 'box' : fixed ? 'mesh' : 'hull');
    const points = g.attributes.position, s = mesh.scale, p = new THREE.Vector3();
    const corner = (i) => { p.fromBufferAttribute(points, i).multiply(s); return [p.x, p.y, p.z]; };
    if (kind === 'ball') { g.computeBoundingSphere(); return { shape: new J.SphereShape(g.boundingSphere.radius * Math.max(s.x, s.y, s.z)), middle: [0, 0, 0] }; }
    if (kind === 'box') {
      g.computeBoundingBox(); const b = g.boundingBox, half = ['x', 'y', 'z'].map((k) => Math.max(0.05, ((b.max[k] - b.min[k]) * s[k]) / 2));
      return { shape: new J.BoxShape(vec(half), Math.min(0.04, ...half.map((h) => h * 0.8))), middle: ['x', 'y', 'z'].map((k) => ((b.max[k] + b.min[k]) * s[k]) / 2) };
    }
    if (kind === 'mesh') {
      const index = g.index, n = (index ? index.count : points.count) / 3, list = new J.TriangleList();
      list.resize(n);
      for (let t = 0; t < n; t += 1) { const tri = list.at(t); for (let k = 0; k < 3; k += 1) { const c = corner(index ? index.getX(t * 3 + k) : t * 3 + k); const v = tri.get_mV(k); v.x = c[0]; v.y = c[1]; v.z = c[2]; } }
      return { shape: new J.MeshShapeSettings(list).Create().Get(), middle: [0, 0, 0] };
    }
    const hull = new J.ConvexHullShapeSettings();
    for (let i = 0; i < points.count; i += 1) hull.mPoints.push_back(vec(corner(i)));
    return { shape: hull.Create().Get(), middle: [0, 0, 0] };
  }

  const world = {
    jolt: J, system,
    /** A three.js mesh becomes solid where it stands. { fixed, mass, friction, bounce, shape: 'box'|'ball'|'hull'|'mesh' } */
    add(mesh, options = {}) {
      mesh.updateMatrixWorld(true);
      const { shape, middle } = shapeOf(mesh, options);
      // A box not centred on its mesh's own point is moved to where its middle really is.
      const off = new THREE.Vector3(...middle).applyQuaternion(mesh.quaternion), at = [mesh.position.x + off.x, mesh.position.y + off.y, mesh.position.z + off.z];
      // With no mass given, things are as light as goods and crates are, not as heavy as water: a thrown ball scatters them.
      mesh.geometry.computeBoundingBox();
      const b = mesh.geometry.boundingBox, volume = (b.max.x - b.min.x) * mesh.scale.x * (b.max.y - b.min.y) * mesh.scale.y * (b.max.z - b.min.z) * mesh.scale.z;
      const me = handle(body(shape, at, mesh.quaternion.toArray(), { ...options, mass: options.mass || Math.max(0.1, Math.abs(volume) * 150) }), mesh);
      me.middle = middle;
      return me;
    },
    /** Holds two bodies at a point, or both as a hinge about axis. b left out means the world. */
    joint(a, b, { at, axis } = {}) {
      const s = axis ? new J.HingeConstraintSettings() : new J.PointConstraintSettings();
      s.mPoint1 = s.mPoint2 = new J.RVec3(at[0], at[1], at[2]);
      if (axis) { const x = new THREE.Vector3(...axis).normalize(), side = new THREE.Vector3(x.y, x.z, x.x).cross(x).normalize(); s.mHingeAxis1 = s.mHingeAxis2 = vec([x.x, x.y, x.z]); s.mNormalAxis1 = s.mNormalAxis2 = vec([side.x, side.y, side.z]); }
      const link = s.Create(b ? b.body : J.Body.prototype.sFixedToWorld, a.body);
      system.AddConstraint(link);
      return () => system.RemoveConstraint(link);
    },
    /** A jointed figure that falls like a person. at is where the feet stand. */
    ragdoll({ at = [0, 0, 0], height = 1.75, colour = '#c98a5a', material, mass = 70 } = {}) {
      const k = height / 1.75, filter = new J.GroupFilterTable(DOLL.length), id = dolls++;
      DOLL.forEach(([, parent], i) => { if (parent) filter.DisableCollision(i, DOLL.findIndex((d) => d[0] === parent)); });
      const skin = material || new THREE.MeshStandardMaterial({ color: colour, roughness: 0.75 });
      const parts = {};
      const sum = DOLL.reduce((n, d) => n + d[5] * d[5] * (d[4] + d[5]), 0);
      DOLL.forEach(([name, parent, y, x, half, radius, lies, jointY, jointX, swing, twist], i) => {
        const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius * k, half * 2 * k, 6, 14), skin);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.position.set(at[0] + x * k, at[1] + y * k, at[2]);
        if (lies) mesh.rotation.z = Math.PI / 2;
        scene?.add(mesh);
        const part = handle(body(new J.CapsuleShape(half * k, radius * k), mesh.position.toArray(), mesh.quaternion.toArray(), { mass: (mass * radius * radius * (half + radius)) / sum, group: { filter, id, part: i } }), mesh);
        part.middle = [0, 0, 0];
        parts[name] = part;
        if (!parent) return;
        // The bone's own line, from the joint outward: the swing cone opens about it.
        const along = vec(lies ? [Math.sign(x), 0, 0] : [0, y > jointY ? 1 : -1, 0]), across = vec([0, 0, 1]);
        const s = new J.SwingTwistConstraintSettings();
        s.mPosition1 = s.mPosition2 = new J.RVec3(at[0] + jointX * k, at[1] + jointY * k, at[2]);
        s.mTwistAxis1 = s.mTwistAxis2 = along; s.mPlaneAxis1 = s.mPlaneAxis2 = across;
        s.mNormalHalfConeAngle = s.mPlaneHalfConeAngle = swing; s.mTwistMinAngle = -twist; s.mTwistMaxAngle = twist;
        system.AddConstraint(s.Create(parts[parent].body, part.body));
      });
      return { parts, push(v, name = 'chest') { parts[name].push(v); }, remove() { Object.values(parts).forEach((p) => p.remove()); } };
    },
    step(dt = 1 / 60) {
      const t = Math.min(dt, 1 / 20);
      if (t > 0) jolt.Step(t, t > 1 / 55 ? 2 : 1);
      for (const one of shown) {
        if (!one.body.IsActive()) continue;
        const p = one.body.GetPosition(), q = one.body.GetRotation();
        one.mesh.quaternion.set(q.GetX(), q.GetY(), q.GetZ(), q.GetW());
        const off = new THREE.Vector3(...one.middle).applyQuaternion(one.mesh.quaternion);
        one.mesh.position.set(p.GetX() - off.x, p.GetY() - off.y, p.GetZ() - off.z);
      }
    },
    dispose() { J.destroy(jolt); shown.length = 0; all.length = 0; },
  };
  return world;
}

export { joltWorld };
