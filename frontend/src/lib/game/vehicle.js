/**
 * Real driving: Jolt Physics (MIT, https://github.com/jrouwe/JoltPhysics.js), the engine of Horizon Forbidden West,
 * run in the browser and set up the way its own wheeled-vehicle demo does: a weighted body on four sprung wheels,
 * engine, gearbox, limited-slip differential, anti-roll bars and tyre friction. Xroga's own code around it.
 */
const FIXED = 0;
const MOVING = 1;

/**
 * const car = await carSimulation({ x, z, heading, walls, drive: 'rear' }); each picture car.drive({ throttle: -1..1,
 * steer: -1..1, brake, handbrake }, dt), then read car.position [x, y, z] (y is the ground under a car at rest),
 * car.rotation [x, y, z, w], car.heading, car.speed (m/s, negative backwards), car.steer (radians at the wheels),
 * car.rpm, car.gear, car.drift (sideways m/s), car.grounded (wheels touching) and car.hit (how hard it just struck: three times car.blow, the change of velocity [x, z]).
 * walls: [{ x0, z0, x1, z1, high }] that stand still. ground: (x, z) => height for hills, over size metres.
 * others(list of { x, z, heading }) moves solid cars about. drive: 'rear', 'front' or 'all'. car.reset() rights it.
 */
async function carSimulation({ x = 0, z = 0, heading = 0, mass = 1450, torque = 560, drive = 'rear', grip = 1, walls = [], ground, size = 400, centre, engine } = {}) {
  const init = engine || (await import(/* @vite-ignore */ /* webpackIgnore: true */ 'https://cdn.jsdelivr.net/npm/jolt-physics@1.1.2/dist/jolt-physics.wasm-compat.js')).default;
  const Jolt = await init();

  const settings = new Jolt.JoltSettings(), pairs = new Jolt.ObjectLayerPairFilterTable(2);
  pairs.EnableCollision(FIXED, MOVING); pairs.EnableCollision(MOVING, MOVING);
  const layers = new Jolt.BroadPhaseLayerInterfaceTable(2, 2);
  layers.MapObjectToBroadPhaseLayer(FIXED, new Jolt.BroadPhaseLayer(0)); layers.MapObjectToBroadPhaseLayer(MOVING, new Jolt.BroadPhaseLayer(1));
  settings.mObjectLayerPairFilter = pairs; settings.mBroadPhaseLayerInterface = layers;
  settings.mObjectVsBroadPhaseLayerFilter = new Jolt.ObjectVsBroadPhaseLayerFilterTable(layers, 2, pairs, 2);
  const world = new Jolt.JoltInterface(settings);
  Jolt.destroy(settings);
  const system = world.GetPhysicsSystem(), bodies = system.GetBodyInterface();

  const quaternion = (turn) => new Jolt.Quat(0, Math.sin(turn / 2), 0, Math.cos(turn / 2));
  const fixed = (shape, px, py, pz) => {
    const made = bodies.CreateBody(new Jolt.BodyCreationSettings(shape, new Jolt.RVec3(px, py, pz), quaternion(0), Jolt.EMotionType_Static, FIXED));
    made.SetFriction(1); bodies.AddBody(made.GetID(), Jolt.EActivation_DontActivate);
    return made;
  };
  const block = (wide, high, long) => new Jolt.BoxShape(new Jolt.Vec3(wide / 2, high / 2, long / 2), 0.05, null);
  if (ground) {
    // Hills become triangles the wheels can feel.
    const step = 3, count = Math.ceil(size / step), triangles = new Jolt.TriangleList();
    const [cx, cz] = centre || [x, z];
    const corner = (i, j) => { const px = cx - size / 2 + i * step, pz = cz - size / 2 + j * step; return new Jolt.Float3(px, ground(px, pz), pz); };
    for (let i = 0; i < count; i += 1) for (let j = 0; j < count; j += 1) {
      triangles.push_back(new Jolt.Triangle(corner(i, j), corner(i, j + 1), corner(i + 1, j + 1), 0));
      triangles.push_back(new Jolt.Triangle(corner(i, j), corner(i + 1, j + 1), corner(i + 1, j), 0));
    }
    fixed(new Jolt.MeshShapeSettings(triangles).Create().Get(), 0, 0, 0);
  } else fixed(block(20000, 2, 20000), 0, -1, 0);
  for (const wall of walls) fixed(block(wall.x1 - wall.x0, wall.high || 6, wall.z1 - wall.z0), (wall.x0 + wall.x1) / 2, (wall.y || 0) + (wall.high || 6) / 2, (wall.z0 + wall.z1) / 2);

  // The body's weight sits low, so it leans into a corner and does not roll over.
  const halfWide = 0.9, halfHigh = 0.28, halfLong = 2.15, radius = 0.36, axle = 1.42, under = -0.1, shortest = 0.2, longest = 0.4;
  const shape = new Jolt.OffsetCenterOfMassShapeSettings(new Jolt.Vec3(0, -0.34, 0), new Jolt.BoxShapeSettings(new Jolt.Vec3(halfWide, halfHigh, halfLong))).Create().Get();
  const startY = (ground ? ground(x, z) : 0) + 0.95;
  const made = new Jolt.BodyCreationSettings(shape, new Jolt.RVec3(x, startY, z), quaternion(heading), Jolt.EMotionType_Dynamic, MOVING);
  made.mOverrideMassProperties = Jolt.EOverrideMassProperties_CalculateInertia;
  made.mMassPropertiesOverride.mMass = mass;
  // Air holds a car back with the square of its speed, applied below; the engine's plain damping would cap it early.
  made.mLinearDamping = 0;
  const chassis = bodies.CreateBody(made);
  bodies.AddBody(chassis.GetID(), Jolt.EActivation_Activate);

  const vehicle = new Jolt.VehicleConstraintSettings();
  vehicle.mMaxPitchRollAngle = Math.PI / 3;
  vehicle.mWheels.clear();
  // Front left, front right, back left, back right; only the front steers and only the back has a handbrake.
  for (const [wx, wz] of [[halfWide, axle], [-halfWide, axle], [halfWide, -axle], [-halfWide, -axle]]) {
    const wheel = new Jolt.WheelSettingsWV();
    wheel.mPosition = new Jolt.Vec3(wx, under, wz);
    wheel.mRadius = radius; wheel.mWidth = 0.26;
    wheel.mSuspensionMinLength = shortest; wheel.mSuspensionMaxLength = longest;
    wheel.mSuspensionSpring.mFrequency = 1.9; wheel.mSuspensionSpring.mDamping = 0.6;
    wheel.mMaxSteerAngle = wz > 0 ? 0.6 : 0;
    wheel.mMaxBrakeTorque = 2600;
    wheel.mMaxHandBrakeTorque = wz > 0 ? 0 : 6000;
    vehicle.mWheels.push_back(wheel);
  }
  const controls = new Jolt.WheeledVehicleControllerSettings();
  controls.mEngine.mMaxTorque = torque;
  controls.mEngine.mMaxRPM = 7200;
  controls.mTransmission.mClutchStrength = 10;
  controls.mDifferentials.clear();
  const axles = drive === 'all' ? [[0, 1, 0.45], [2, 3, 0.55]] : drive === 'front' ? [[0, 1, 1]] : [[2, 3, 1]];
  for (const [left, right, share] of axles) {
    const differential = new Jolt.VehicleDifferentialSettings();
    differential.mLeftWheel = left; differential.mRightWheel = right; differential.mEngineTorqueRatio = share;
    differential.mLimitedSlipRatio = 1.4;
    controls.mDifferentials.push_back(differential);
  }
  vehicle.mController = controls;
  vehicle.mAntiRollBars.clear();
  for (const [left, right] of [[0, 1], [2, 3]]) { const bar = new Jolt.VehicleAntiRollBar(); bar.mLeftWheel = left; bar.mRightWheel = right; bar.mStiffness = 2200; vehicle.mAntiRollBars.push_back(bar); }

  const constraint = new Jolt.VehicleConstraint(chassis, vehicle);
  constraint.SetVehicleCollisionTester(new Jolt.VehicleCollisionTesterCastCylinder(MOVING, 0.05));
  system.AddConstraint(constraint);
  system.AddStepListener(new Jolt.VehicleConstraintStepListener(constraint));
  const controller = Jolt.castObject(constraint.GetController(), Jolt.WheeledVehicleController);

  // Sideways grip against slip angle, and grip forwards against wheel spin: Jolt's own curves, set here so that
  // the handbrake can let the back go and a wet or icy road can lower all of it.
  const curve = (target, points, share) => { target.Clear(); for (const [at, value] of points) target.AddPoint(at, value * share); };
  let surface = 1;
  const tyres = (tail) => {
    for (let i = 0; i < 4; i += 1) {
      const wheel = Jolt.castObject(constraint.GetWheel(i).GetSettings(), Jolt.WheelSettingsWV);
      curve(wheel.mLateralFriction, [[0, 0], [3, 1.2], [20, 1]], surface * (i > 1 ? tail : 1));
      curve(wheel.mLongitudinalFriction, [[0, 0], [0.06, 1.2], [0.2, 1]], surface);
    }
  };
  tyres(1);
  let loose = 1;
  const rest = under * -1 + (shortest + longest) / 2 - 0.02 + radius;
  const traffic = [];
  let coming = null, safe = [x, z, heading], wanted = 1, steering = 0, owed = 0, gone = false;
  const car = {
    position: [x, startY - rest, z], rotation: [0, Math.sin(heading / 2), 0, Math.cos(heading / 2)],
    heading, speed: 0, steer: 0, rpm: 0, gear: 0, drift: 0, grounded: 4, hit: 0, blow: [0, 0],
    drive({ throttle = 0, steer = 0, brake = false, handbrake = false } = {}, dt = 1 / 60) {
      if (gone) return car;
      let forward = Math.max(-1, Math.min(1, throttle)), braking = brake ? 1 : 0;
      // Asked to go the other way while still rolling: brake first, then change direction.
      if (forward * wanted < 0) {
        if ((forward > 0 && car.speed < -0.5) || (forward < 0 && car.speed > 0.5)) { forward = 0; braking = 1; }
        else wanted = forward;
      }
      // Less lock the faster it goes, and the wheel turns at a driver's pace.
      const lock = Math.max(-1, Math.min(1, steer)) / (1 + Math.abs(car.speed) / 22);
      steering += Math.max(-dt * 3.5, Math.min(dt * 3.5, lock - steering));
      if (handbrake) forward = 0;
      // Reversing is slow.
      if (forward < 0 && car.speed < -9) forward = 0;
      // A locked wheel holds little sideways, so the tail steps out; the grip comes back over half a second.
      const want = handbrake ? 0.32 : Math.min(1, loose + dt * 1.4);
      if (want !== loose) { loose = want; tyres(loose); }
      controller.SetDriverInput(forward, steering, braking, handbrake ? 1 : 0);
      bodies.ActivateBody(chassis.GetID());
      owed = Math.min(0.1, owed + Math.max(0, dt));
      car.hit = 0;
      const steps = Math.floor(owed * 120 + 1e-6);
      if (steps && coming) { car.carry(coming, steps / 120); coming = null; }
      const before = chassis.GetLinearVelocity(), was = [before.GetX(), before.GetZ()];
      let stepped = 0;
      while (owed >= 1 / 120) { const v = chassis.GetLinearVelocity(), fast = Math.hypot(v.GetX(), v.GetZ()); if (fast > 0.1) bodies.AddForce(chassis.GetID(), new Jolt.Vec3(-v.GetX() * (0.42 * fast + 9), 0, -v.GetZ() * (0.42 * fast + 9)), Jolt.EActivation_Activate); world.Step(1 / 120, 1); owed -= 1 / 120; stepped += 1; }
      const at = chassis.GetPosition(), turn = chassis.GetRotation(), now = chassis.GetLinearVelocity();
      const qx = turn.GetX(), qy = turn.GetY(), qz = turn.GetZ(), qw = turn.GetW();
      // The car's own forward (+z) and left (+x) in the world.
      const ahead = [2 * (qx * qz + qw * qy), 1 - 2 * (qx * qx + qy * qy)], left = [1 - 2 * (qy * qy + qz * qz), 2 * (qx * qz - qw * qy)];
      const up = [2 * (qx * qy - qw * qz), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz + qw * qx)];
      // Never hand a game a broken car: one that is nowhere, under the road or flung into the sky goes back.
      const high = at.GetY() - (ground ? ground(at.GetX(), at.GetZ()) : 0);
      if (!Number.isFinite(at.GetX() + at.GetZ() + qw) || !(high > -0.6 && high < 40) || Math.hypot(now.GetX(), now.GetZ()) > 130) { car.reset(...safe); return car; }
      car.position = [at.GetX() - up[0] * rest, at.GetY() - up[1] * rest, at.GetZ() - up[2] * rest];
      car.rotation = [qx, qy, qz, qw];
      car.heading = Math.atan2(ahead[0], ahead[1]);
      car.speed = now.GetX() * ahead[0] + now.GetZ() * ahead[1];
      car.drift = now.GetX() * left[0] + now.GetZ() * left[1];
      car.steer = -steering * 0.6;
      car.rpm = controller.GetEngine().GetCurrentRPM();
      car.gear = controller.GetTransmission().GetCurrentGear();
      car.grounded = [0, 1, 2, 3].filter((i) => constraint.GetWheel(i).HasContact()).length;
      // A change of speed no engine or brake could make means it struck something.
      const change = Math.hypot(now.GetX() - was[0], now.GetZ() - was[1]);
      if (stepped && change > 1.5 + stepped * 0.2) { car.hit = change * 3; car.blow = [now.GetX() - was[0], now.GetZ() - was[1]]; }
      if (car.grounded === 4 && up[1] > 0.85 && !car.hit) safe = [car.position[0], car.position[2], car.heading];
      if (up[1] < 0.2) car.reset();
      return car;
    },
    others(list) { coming = list; },
    carry(list, time) {
      const me = chassis.GetPosition(), mx = me.GetX(), mz = me.GetZ();
      list.forEach((other, i) => {
        const turn = quaternion(other.heading);
        let one = traffic[i];
        if (!one) {
          const solid = bodies.CreateBody(new Jolt.BodyCreationSettings(block(1.9, 1.4, 4.4), new Jolt.RVec3(other.x, -50, other.z), turn, Jolt.EMotionType_Kinematic, MOVING));
          bodies.AddBody(solid.GetID(), Jolt.EActivation_Activate);
          one = traffic[i] = { body: solid, x: other.x, z: other.z, away: true };
        }
        const jumped = Math.hypot(other.x - one.x, other.z - one.z) > 1.5;
        one.x = other.x; one.z = other.z;
        if (!jumped && !one.away) { bodies.MoveKinematic(one.body.GetID(), new Jolt.RVec3(other.x, 0.8, other.z), turn, time); return; }
        // Placed, not driven there. One that would appear inside this car waits under the ground until they are apart:
        // a body that cannot be pushed, put inside the car, can only throw it through the road.
        one.away = Math.hypot(other.x - mx, other.z - mz) < 5;
        bodies.SetPositionAndRotation(one.body.GetID(), new Jolt.RVec3(other.x, one.away ? -50 : 0.8, other.z), turn, Jolt.EActivation_Activate);
        bodies.SetLinearAndAngularVelocity(one.body.GetID(), new Jolt.Vec3(0, 0, 0), new Jolt.Vec3(0, 0, 0));
      });
    },
    reset(px = car.position[0], pz = car.position[2], turn = car.heading) {
      bodies.SetPositionAndRotation(chassis.GetID(), new Jolt.RVec3(px, (ground ? ground(px, pz) : 0) + 0.95, pz), quaternion(turn), Jolt.EActivation_Activate);
      bodies.SetLinearAndAngularVelocity(chassis.GetID(), new Jolt.Vec3(0, 0, 0), new Jolt.Vec3(0, 0, 0));
      car.position = [px, ground ? ground(px, pz) : 0, pz]; car.heading = turn; car.speed = 0; steering = 0;
    },
    /* 1 dry, about 0.7 wet, 0.25 ice. */
    grip(value) { surface = value; tyres(loose); },
    dispose() { if (!gone) { gone = true; Jolt.destroy(world); } },
  };
  if (grip !== 1) car.grip(grip);
  return car;
}

export { carSimulation };
