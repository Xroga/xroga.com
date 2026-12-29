/**
 * A first-person motorbike time trial on a road world: handlebars, gloved hands, hand guards and a live dash in front
 * of the eyes, lean into corners, a shaking camera that widens with speed, split times against a target, and restart.
 *
 * const world = roadWorld(THREE, { renderer, scene, camera, seed, mood: 'evening', rain: true });
 * const ride = bikeRide(THREE, { world, scene, camera, colour: '#e0611c', number: '7' });
 * each frame: ride.update({ throttle, steer, brake }, dt); world.move(dt); world.render();  ride.restart();
 */
import { craft } from './craft.js';

/** Time as 00:00.000. */
function rideClock(seconds) {
  const s = Math.max(0, seconds || 0), m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${(s - m * 60).toFixed(3).padStart(6, '0')}`;
}

/** Which of five gears a bike is in at a speed (metres a second). */
function rideGear(speed) { return Math.max(1, Math.min(5, 1 + Math.floor(Math.abs(speed) / 9))); }

/** Split times at gates along a lap: feed it distance travelled and time, it says when a gate is crossed. */
function rideSplits(length, gates = 4, target = 75) {
  let next = 1;
  return {
    gates,
    get next() { return next; },
    pass(distance, time) {
      if (next > gates || distance < (length * next) / gates) return null;
      const against = time - (target * next) / gates, done = next === gates, split = next;
      next += 1;
      return { split, against, done };
    },
    reset() { next = 1; },
  };
}

/* One hand on its grip: a gauntlet, a palm, four curled fingers, a thumb and a forearm running back to the rider. */
function rideHand(side) {
  const x = 0.335 * side, parts = [];
  const sweep = (path, radius, finish, colour, taper) => parts.push({ shape: 'sweep', path, radius, finish, colour, taper, sides: 14 });
  sweep([[x + 0.19 * side, -0.2, 0.36], [x + 0.11 * side, -0.075, 0.2], [x + 0.035 * side, 0.015, 0.085]], 0.074, 'plastic', '#d9661f', 0.66);
  sweep([[x + 0.052 * side, -0.004, 0.11], [x + 0.022 * side, 0.035, 0.055]], 0.053, 'plastic', '#8d8f92');
  parts.push({ shape: 'box', finish: 'rubber', colour: '#4a4f58', size: [0.105, 0.058, 0.105], bevel: 0.027, at: [x, 0.03, 0.028], turn: [-0.35, side * 0.2, 0] });
  for (let i = 0; i < 4; i += 1) {
    const fx = x + (i - 1.5) * 0.026;
    sweep([[fx, 0.052, 0.012], [fx, 0.047, -0.034], [fx, 0.004, -0.047], [fx, -0.028, -0.018]], 0.0128, 'rubber', i % 2 ? '#3d424b' : '#565c66', 0.82);
    parts.push({ shape: 'ball', finish: 'plastic', colour: '#d9d9d6', radius: 0.0112, squash: 0.62, at: [fx, 0.06, -0.008] });
  }
  sweep([[x - 0.05 * side, 0.018, 0.05], [x - 0.072 * side, -0.012, 0.004], [x - 0.058 * side, -0.034, -0.025]], 0.0155, 'rubber', '#3d424b', 0.85);
  return parts;
}

/* Everything the rider sees of the machine. Its origin is the middle of the handlebar. */
function rideCockpit(THREE, { colour = '#e0611c', seed = 3 } = {}) {
  const parts = [
    { shape: 'sweep', finish: 'metal', colour: '#6d747e', radius: 0.019, path: [[-0.4, 0.004, 0.012], [-0.27, -0.004, 0.0], [-0.14, -0.012, -0.012], [-0.075, -0.075, -0.035], [0.075, -0.075, -0.035], [0.14, -0.012, -0.012], [0.27, -0.004, 0], [0.4, 0.004, 0.012]] },
    { shape: 'sweep', finish: 'rubber', colour: '#101113', radius: 0.0245, mirror: 'x', path: [[0.27, -0.003, 0.0], [0.41, 0.006, 0.013]] },
    { shape: 'turn', finish: 'chrome', mirror: 'x', at: [0.418, 0.0065, 0.0135], turn: [0, 0, 1.5708], profile: [[0, -0.008], [0.027, -0.006], [0.027, 0.008], [0, 0.01]] },
    { shape: 'sweep', finish: 'chrome', radius: 0.0075, mirror: 'x', path: [[0.215, -0.005, -0.03], [0.27, -0.004, -0.085], [0.35, -0.008, -0.092], [0.385, -0.012, -0.082]], taper: 0.7 },
    { shape: 'box', finish: 'metal', colour: '#3a3f46', size: [0.055, 0.05, 0.05], bevel: 0.012, mirror: 'x', at: [0.225, -0.002, -0.014] },
    { shape: 'sweep', finish: 'rubber', colour: '#0c0d0f', radius: 0.0055, path: [[-0.21, -0.02, -0.035], [-0.12, 0.01, -0.13], [-0.05, -0.16, -0.19], [-0.04, -0.34, -0.2]] },
    { shape: 'sweep', finish: 'rubber', colour: '#0c0d0f', radius: 0.0055, path: [[0.21, -0.02, -0.035], [0.13, 0.03, -0.12], [0.06, -0.12, -0.2], [0.05, -0.34, -0.2]] },
    // Fork tops, yoke and clamps.
    { shape: 'sweep', finish: 'chrome', radius: 0.026, mirror: 'x', path: [[0.105, -0.09, -0.04], [0.125, -0.42, -0.2]] },
    { shape: 'box', finish: 'metal', colour: '#202328', size: [0.3, 0.035, 0.085], bevel: 0.014, at: [0, -0.108, -0.045] },
    { shape: 'turn', finish: 'metal', colour: '#8a9098', mirror: 'x', at: [0.105, -0.075, -0.035], profile: [[0, -0.02], [0.034, -0.018], [0.03, 0.012], [0, 0.016]] },
    { shape: 'turn', finish: 'rubber', colour: '#15161a', at: [0, -0.072, 0.06], profile: [[0, -0.03], [0.042, -0.028], [0.038, 0.012], [0, 0.018]] },
    // Tank, shrouds and front fender.
    { shape: 'loft', finish: 'paint', colour, square: 0.35, sections: [{ z: 0.08, w: 0.13, h: 0.07, y: -0.17 }, { z: 0.22, w: 0.25, h: 0.14, y: -0.19 }, { z: 0.42, w: 0.21, h: 0.12, y: -0.22 }] },
    { shape: 'loft', finish: 'paint', colour, square: 0.55, mirror: 'x', at: [0.185, -0.235, 0.06], turn: [0, -0.28, 0.12], sections: [{ z: -0.17, w: 0.03, h: 0.05 }, { z: 0, w: 0.075, h: 0.15 }, { z: 0.2, w: 0.055, h: 0.1 }] },
    { shape: 'loft', finish: 'plastic', colour, square: 0.45, sections: [{ z: -0.66, w: 0.075, h: 0.012, y: -0.355 }, { z: -0.5, w: 0.17, h: 0.022, y: -0.3 }, { z: -0.33, w: 0.2, h: 0.028, y: -0.29 }, { z: -0.18, w: 0.12, h: 0.02, y: -0.315 }] },
    { shape: 'sweep', finish: 'plastic', colour: '#f0efe9', radius: 0.006, mirror: 'x', path: [[0.02, -0.34, -0.63], [0.045, -0.285, -0.48], [0.052, -0.272, -0.33], [0.035, -0.298, -0.2]] },
    // Hand guards: a painted shield ahead of each hand on a black hoop.
    { shape: 'loft', finish: 'paint', colour, square: 0.5, mirror: 'x', at: [0.34, 0.012, -0.118], turn: [0.18, -0.22, -0.1], sections: [{ z: -0.026, w: 0.12, h: 0.045 }, { z: 0, w: 0.2, h: 0.098 }, { z: 0.026, w: 0.17, h: 0.075 }] },
    { shape: 'sweep', finish: 'plastic', colour: '#141518', radius: 0.0095, mirror: 'x', path: [[0.18, -0.008, -0.04], [0.25, 0.0, -0.118], [0.37, 0.004, -0.108], [0.425, 0.006, -0.02]] },
    // Dash hood.
    { shape: 'loft', finish: 'plastic', colour: '#17191d', square: 0.55, sections: [{ z: -0.092, w: 0.155, h: 0.03, y: 0.008 }, { z: -0.035, w: 0.19, h: 0.052, y: 0.002 }, { z: -0.004, w: 0.175, h: 0.035, y: -0.008 }] },
    ...rideHand(1), ...rideHand(-1),
  ];
  const bike = craft(THREE, { parts }, { seed, shade: 0.5 });
  bike.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.frustumCulled = false; } });
  return bike;
}

function rideDash(THREE) {
  const canvas = document.createElement('canvas'); canvas.width = 384; canvas.height = 192;
  const g = canvas.getContext('2d'), texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.146, 0.073), new THREE.MeshBasicMaterial({ map: texture, toneMapped: false }));
  mesh.position.set(0, 0.026, -0.006); mesh.rotation.x = -0.62;
  let shown = '';
  return {
    mesh,
    draw(speed, gear, revs, number) {
      const kmh = Math.round(Math.abs(speed) * 3.6), bars = Math.round(Math.max(0, Math.min(1, revs)) * 10), text = `${kmh}|${gear}|${bars}`;
      if (text === shown) return;
      shown = text;
      g.fillStyle = '#05080a'; g.fillRect(0, 0, 384, 192);
      g.fillStyle = '#ffc21c'; g.fillRect(16, 46, 84, 104); g.fillStyle = '#101010'; g.font = '900 92px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(gear), 58, 102);
      g.fillStyle = '#f4f7f5'; g.textAlign = 'right'; g.font = '800 104px ui-monospace, monospace'; g.fillText(String(kmh), 344, 104);
      g.font = '600 24px system-ui'; g.fillText('km/h', 344, 170); g.textAlign = 'left'; g.fillText(`NO ${number}`, 16, 170);
      for (let i = 0; i < 10; i += 1) { g.fillStyle = i < bars ? (i > 7 ? '#ff4433' : '#39e6a0') : '#17242a'; g.fillRect(16 + i * 35.5, 14, 29, 20); }
      texture.needsUpdate = true;
    },
    dispose() { texture.dispose(); mesh.geometry.dispose(); mesh.material.dispose(); },
  };
}

function rideHud(parent) {
  if (typeof document === 'undefined') return null;
  const root = document.createElement('div');
  root.style.cssText = 'position:fixed;inset:0;pointer-events:none;font-family:system-ui,sans-serif;color:#fff;text-shadow:0 2px 8px rgba(0,0,0,.6);z-index:5';
  const piece = (css) => { const el = document.createElement('div'); el.style.cssText = `position:absolute;${css}`; root.appendChild(el); return el; };
  const time = piece('left:24px;top:18px;font-size:34px;font-weight:800;font-style:italic;font-variant-numeric:tabular-nums');
  const goal = piece('left:26px;top:60px;font-size:12px;letter-spacing:.18em;opacity:.85');
  const split = piece('left:24px;top:84px;font-size:15px;font-weight:800;padding:3px 10px;border-radius:4px;display:none');
  const distance = piece('right:24px;top:20px;font-size:20px;font-weight:700');
  const note = piece('left:0;right:0;top:34%;text-align:center;font-size:40px;font-weight:900;font-style:italic;display:none;white-space:pre-line');
  (parent || document.body).appendChild(root);
  return { root, time, goal, split, distance, note };
}

function bikeRide(THREE, { world, scene, camera, colour = '#e0611c', number = '7', gates = 4, target, length, hud = true, parent } = {}) {
  const state = world.car({ colour, damage: false });
  state.object.visible = false;
  const lap = length || Math.round(world.points.reduce((sum, p, i) => { const q = world.points[(i + 1) % world.points.length]; return sum + Math.hypot(q[0] - p[0], q[1] - p[1]); }, 0));
  const aim = target || Math.round(lap / 24), splits = rideSplits(lap, gates, aim);
  const cockpit = new THREE.Group(), bars = new THREE.Group(), body = rideCockpit(THREE, { colour }), dash = rideDash(THREE);
  bars.add(body, dash.mesh); bars.position.set(0, -0.255, -0.56); bars.rotation.x = 0.16; cockpit.add(bars); scene.add(cockpit);
  // The sky lights the rider from above and behind; a short-reaching lamp stands in for it so the hands read.
  const fill = new THREE.PointLight('#dbe8f4', 1.9, 1.8, 1.2); fill.position.set(0.12, 0.22, -0.12); cockpit.add(fill);
  const panel = hud ? rideHud(parent) : null;
  const home = { position: state.object.position.clone(), rotation: state.object.rotation.clone(), heading: state.heading, fov: camera.fov, near: camera.near };
  camera.near = 0.05; camera.fov = 72; camera.updateProjectionMatrix();
  const ahead = new THREE.Vector3(), last = state.object.position.clone();
  let time = 0, travelled = 0, lean = 0, shake = 0, running = false, finished = false, flash = 0;

  const restart = () => {
    state.object.position.copy(home.position); state.object.rotation.copy(home.rotation);
    Object.assign(state, { speed: 0, heading: home.heading, steer: 0, drift: 0 });
    state.real?.reset?.(); last.copy(home.position); splits.reset();
    time = 0; travelled = 0; running = false; finished = false; flash = 0;
    if (panel) { panel.note.style.display = 'none'; panel.split.style.display = 'none'; }
  };

  return {
    state, cockpit, lap, target: aim,
    get time() { return time; }, get travelled() { return travelled; }, get finished() { return finished; },
    restart,
    update({ throttle = 0, steer = 0, brake = false } = {}, dt = 0.016) {
      dt = Math.max(0, Math.min(0.05, dt));
      state.drive({ throttle: finished ? 0 : throttle, steer, brake: brake || finished }, dt);
      const p = state.object.position, moved = Math.hypot(p.x - last.x, p.z - last.z);
      last.copy(p);
      if (throttle > 0 && !finished) running = true;
      if (running && !finished) { time += dt; if (moved < 5) travelled += moved; }
      const gate = splits.pass(travelled, time);
      if (gate && panel) {
        flash = 3; panel.split.style.display = 'inline-block';
        panel.split.style.background = gate.against <= 0 ? '#178f5c' : '#b8432b';
        panel.split.textContent = `${gate.done ? 'FINISH' : `SPLIT ${gate.split}`}  ${gate.against <= 0 ? '-' : '+'}${Math.abs(gate.against).toFixed(3)}`;
      }
      if (gate?.done) { finished = true; if (panel) { panel.note.style.display = 'block'; panel.note.textContent = `${rideClock(time)}\n${gate.against <= 0 ? 'Target beaten' : 'Try again'}  ·  press R`; } }
      // The eyes ride above and just behind the bars, lean with the turn and buzz with the engine.
      const fast = Math.min(1, Math.abs(state.speed) / 45), wanted = Math.max(-0.42, Math.min(0.42, steer * fast * 0.62));
      lean += (wanted - lean) * Math.min(1, dt * 5); shake += dt * (18 + Math.abs(state.speed));
      const hx = Math.sin(state.heading), hz = Math.cos(state.heading), buzz = 0.004 + fast * 0.012;
      camera.position.set(p.x - hx * 0.25, p.y + 1.38 + Math.sin(shake * 1.7) * buzz, p.z - hz * 0.25);
      ahead.set(p.x + hx * 9, p.y + 0.55, p.z + hz * 9); camera.lookAt(ahead); camera.rotateZ(lean);
      const fov = 70 + fast * 16;
      if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 4); camera.updateProjectionMatrix(); }
      // The machine stays with the eyes; a wider view would shrink it, so it is scaled to keep its size on screen.
      const widen = Math.tan((camera.fov * Math.PI) / 360) / Math.tan((70 * Math.PI) / 360);
      cockpit.position.copy(camera.position); cockpit.quaternion.copy(camera.quaternion); cockpit.scale.set(widen, widen, 1);
      bars.rotation.set(0.16, steer * 0.16, -lean * 0.35);
      bars.position.set(Math.sin(shake) * buzz * 0.4, -0.255 + Math.sin(shake * 2.3) * buzz, -0.56);
      dash.draw(state.speed, rideGear(state.speed), (Math.abs(state.speed) % 9) / 9, number);
      if (panel) {
        panel.time.textContent = rideClock(time); panel.goal.textContent = `TARGET  ${rideClock(aim)}`;
        panel.distance.textContent = `${Math.max(0, Math.round(lap - travelled))} m`;
        if (flash > 0 && (flash -= dt) <= 0 && !finished) panel.split.style.display = 'none';
      }
      return state;
    },
    dispose() {
      scene.remove(cockpit); dash.dispose(); panel?.root.remove();
      body.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
      camera.near = home.near; camera.fov = home.fov; camera.updateProjectionMatrix();
    },
  };
}

export { bikeRide };
export { rideClock, rideGear, rideSplits };
