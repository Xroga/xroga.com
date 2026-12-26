/**
 * A living city in one call: streets with markings and pavements, towers and shop fronts with lit windows and signs,
 * street lamps, trees, traffic, people, rain and a wet road that carries the lights, a drivable car and a camera that
 * follows it. It is drawn in code, so it runs at once; with GLTFLoader passed as models, a detailed car, street furniture
 * and scanned asphalt, paving and brick (real.js) replace the drawn ones as they arrive.
 */
import { dice } from './play.js';
import { lens } from './world.js';
import { realCar, havenModel, scannedSurface, CAR_CREDIT } from './real.js';
import { frontages, shopPictures } from './frontages.js';
import { realCrowd } from './crowd3d.js';
import { carSimulation } from './vehicle.js';
import { sceneReflections } from './fidelity.js';
import { growTrees } from './flora.js';

const LOTS = 46, ROAD = 16, PAVE = 4, CELL = LOTS + ROAD;
const STYLES = [
  { wall: '#8d8579', frame: '#4a453e', glass: '#27333f', cols: 4, lit: 0.45 },
  { wall: '#7a4a38', frame: '#d9cdbb', glass: '#1f2a33', cols: 4, lit: 0.35 },
  { wall: '#31414f', frame: '#56697a', glass: '#3d5f7a', cols: 6, lit: 0.55 },
  { wall: '#b9b4aa', frame: '#6d6a64', glass: '#2b3844', cols: 3, lit: 0.3 },
  { wall: '#c8a878', frame: '#5b4a34', glass: '#24323c', cols: 5, lit: 0.4 },
  { wall: '#2f5d5a', frame: '#d8d3c2', glass: '#1d2b33', cols: 4, lit: 0.4 },
  { wall: '#d9d2c4', frame: '#2e3238', glass: '#33485a', cols: 8, lit: 0.35 },
  { wall: '#4a2f2a', frame: '#b9a58b', glass: '#20262e', cols: 5, lit: 0.5 },
  { wall: '#22262d', frame: '#39414d', glass: '#24384d', cols: 8, lit: 0.6 },
];
const SIGNS = ['CAFE', 'NOODLES', '24H', 'HOTEL', 'BOOKS', 'ARCADE', 'PIZZA', 'CINEMA', 'MARKET', 'RECORDS', 'RAMEN', 'GARAGE'];
const NEON = ['#ff3d81', '#2ee6ff', '#ffb52e', '#7cff5b', '#b86bff', '#ff5b3d'];

function canvas(wide, high, paint) {
  const c = document.createElement('canvas'); c.width = wide; c.height = high;
  paint(c.getContext('2d'), wide, high);
  return c;
}
function texture(THREE, image, { colour = true, repeat = true } = {}) {
  const t = new THREE.CanvasTexture(image);
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
function speckle(g, wide, high, many, random, dark = 0.12, light = 0.08) {
  for (let i = 0; i < many; i += 1) {
    g.fillStyle = random() < 0.5 ? `rgba(0,0,0,${random() * dark})` : `rgba(255,255,255,${random() * light})`;
    g.fillRect(random() * wide, random() * high, 1 + random() * 3, 1 + random() * 3);
  }
}

/* One tile of a building's face: four floors, so floors keep one size on every building. */
function facade(THREE, style, seed) {
  const random = dice(seed).next, size = 512, floor = size / 4, bay = size / style.cols;
  const panes = [];
  for (let row = 0; row < 4; row += 1) for (let col = 0; col < style.cols; col += 1) panes.push({ x: col * bay + bay * 0.14, y: row * floor + floor * 0.2, w: bay * 0.72, h: floor * 0.62, on: random() < style.lit, tone: random() });
  const face = canvas(size, size, (g) => {
    g.fillStyle = style.wall; g.fillRect(0, 0, size, size); speckle(g, size, size, 2600, random);
    for (let row = 0; row < 4; row += 1) { g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, row * floor + floor * 0.9, size, floor * 0.1); g.fillStyle = 'rgba(255,255,255,.14)'; g.fillRect(0, row * floor + floor * 0.88, size, 3); }
    for (const p of panes) {
      g.fillStyle = style.frame; g.fillRect(p.x - 4, p.y - 4, p.w + 8, p.h + 8);
      const shine = g.createLinearGradient(p.x, p.y, p.x + p.w, p.y + p.h);
      shine.addColorStop(0, style.glass); shine.addColorStop(0.45, '#7d97ad'); shine.addColorStop(0.55, style.glass); shine.addColorStop(1, '#10161d');
      g.fillStyle = shine; g.fillRect(p.x, p.y, p.w, p.h);
      g.fillStyle = style.frame; g.fillRect(p.x + p.w / 2 - 1.5, p.y, 3, p.h);
      if (p.tone > 0.7) { g.fillStyle = 'rgba(235,228,210,.55)'; g.fillRect(p.x, p.y, p.w, p.h * (p.tone - 0.55)); }
      g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(p.x - 6, p.y + p.h + 4, p.w + 12, 5);
    }
  });
  const glow = canvas(size, size, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, size, size);
    for (const p of panes) if (p.on) {
      const warm = p.tone < 0.7;
      const light = g.createLinearGradient(0, p.y, 0, p.y + p.h);
      light.addColorStop(0, warm ? '#ffe2a8' : '#d5ecff'); light.addColorStop(1, warm ? '#b5722c' : '#4d7ba8');
      g.globalAlpha = 0.55 + random() * 0.45; g.fillStyle = light; g.fillRect(p.x, p.y, p.w, p.h);
      g.fillStyle = 'rgba(0,0,0,.45)'; for (let i = 0; i < 3; i += 1) if (random() < 0.6) g.fillRect(p.x + random() * p.w * 0.8, p.y + p.h * 0.55, p.w * 0.16, p.h * 0.45);
      g.globalAlpha = 1;
    }
  });
  const rough = canvas(size, size, (g) => { g.fillStyle = '#e6e6e6'; g.fillRect(0, 0, size, size); g.fillStyle = '#1c1c1c'; for (const p of panes) g.fillRect(p.x, p.y, p.w, p.h); });
  return new THREE.MeshStandardMaterial({ map: texture(THREE, face), emissiveMap: texture(THREE, glow), emissive: '#ffffff', emissiveIntensity: 0, roughnessMap: texture(THREE, rough, { colour: false }), roughness: 1, metalness: 0.15, vertexColors: true });
}

/* Quads gathered into one shape, so a whole city of one look is drawn at once. */
function sheets() {
  const position = [], uv = [], index = [], colour = [];
  let shade = [1, 1, 1];
  const quad = (a, b, c, d, u = 1, v = 1) => {
    const at = position.length / 3;
    position.push(...a, ...b, ...c, ...d); uv.push(0, 0, u, 0, u, v, 0, v);
    // The two lower corners come first: a little darker, as walls are where rain splashes dirt up.
    for (const k of [0.8, 0.8, 1, 1]) colour.push(shade[0] * k, shade[1] * k, shade[2] * k); index.push(at, at + 1, at + 2, at, at + 2, at + 3);
  };
  return {
    quad,
    tint(to) { shade = to; },
    /* Four walls (textured by their size in metres) and no top. */
    walls(x0, z0, x1, z1, y0, y1, tile = 14, up = tile) {
      const v = (y1 - y0) / up, a = (x1 - x0) / tile, b = (z1 - z0) / tile;
      quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], a, v);
      quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], a, v);
      quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], b, v);
      quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], b, v);
    },
    top(x0, z0, x1, z1, y, tile = 8) { quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0], (x1 - x0) / tile, (z1 - z0) / tile); },
    box(x0, z0, x1, z1, y0, y1, tile) { this.walls(x0, z0, x1, z1, y0, y1, tile); this.top(x0, z0, x1, z1, y1, tile); },
    build(THREE, material) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(index); g.computeVertexNormals();
      if (material.vertexColors) g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
      const mesh = new THREE.Mesh(g, material); mesh.castShadow = mesh.receiveShadow = true;
      return mesh;
    },
  };
}

/* A soft round or streak of light laid on the road. */
function spot(THREE, long = false) {
  return texture(THREE, canvas(64, long ? 256 : 64, (g, w, h) => {
    g.translate(w / 2, h / 2); g.scale(1, h / w);
    const fade = g.createRadialGradient(0, 0, 0, 0, 0, w / 2);
    fade.addColorStop(0, 'rgba(255,255,255,1)'); fade.addColorStop(0.4, 'rgba(255,255,255,.4)'); fade.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = fade; g.fillRect(-w / 2, -w / 2, w, w);
  }), { repeat: false });
}
const shine = (THREE, map, colour, opacity) => new THREE.MeshBasicMaterial({ map, color: colour, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });

/**
 * A car with a shaped body, glass, wheels that turn and lights, two metres wide and four and a half long, facing +z.
 * kind: sport, sedan or van.
 */
function makeCar(THREE, { colour = '#d62828', kind = 'sport' } = {}) {
  // Side views: [along, up]. The belly has two wheel arches; the roof line is what tells the kinds apart.
  const roof = { sport: [[-2.2, 0.95], [-1.5, 0.98], [-0.6, 1.22], [0.25, 1.22], [1.05, 0.86], [2.05, 0.66]], sedan: [[-2.2, 1.02], [-1.45, 1.06], [-0.9, 1.5], [0.45, 1.5], [1.15, 1.02], [2.15, 0.82]], van: [[-2.2, 1.6], [-2.0, 1.95], [0.7, 1.95], [1.45, 1.25], [2.1, 1.05], [2.2, 0.8]] }[kind] || [];
  const belt = kind === 'sport' ? 0.84 : kind === 'van' ? 1.2 : 1.0, axle = 1.42, wheel = kind === 'van' ? 0.42 : 0.4;
  const side = new THREE.Shape();
  side.moveTo(-2.25, 0.42); side.lineTo(-axle - 0.5, 0.36);
  side.absarc(-axle, 0.36, 0.5, Math.PI, 0, true); side.lineTo(axle - 0.5, 0.36); side.absarc(axle, 0.36, 0.5, Math.PI, 0, true);
  side.lineTo(2.25, 0.4); side.quadraticCurveTo(2.36, 0.55, 2.22, roof.at(-1)[1] - 0.06);
  side.lineTo(1.1, belt + 0.02); side.lineTo(-1.55, belt + 0.06); side.lineTo(-2.2, Math.min(roof[0][1], belt + 0.16)); side.quadraticCurveTo(-2.34, 0.7, -2.25, 0.42);
  const paint = new THREE.MeshPhysicalMaterial({ color: colour, roughness: 0.28, metalness: 0.55, clearcoat: 1, clearcoatRoughness: 0.08 });
  const dark = new THREE.MeshStandardMaterial({ color: '#0d0f12', roughness: 0.75 });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#0b141d', roughness: 0.04, metalness: 0.9, clearcoat: 1 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#c9ced6', roughness: 0.22, metalness: 1 });
  const head = new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#fff3d6', emissiveIntensity: 2.2 });
  const tail = new THREE.MeshStandardMaterial({ color: '#400', emissive: '#ff1e1e', emissiveIntensity: 1.6 });
  const car = new THREE.Group(), body = new THREE.Group(); car.add(body);
  const extrude = (shape, wide, bevel) => {
    const g = new THREE.ExtrudeGeometry(shape, { depth: wide - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 14 });
    g.translate(0, 0, -(wide - bevel * 2) / 2); g.rotateY(-Math.PI / 2);
    return g;
  };
  // Narrow the nose and tail and draw the upper body in, so it is not a slab.
  const tuck = (g, above, by) => {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i += 1) {
      const z = p.getZ(i), y = p.getY(i), end = 1 - Math.max(0, Math.abs(z) - 1.5) * 0.16, high = 1 - Math.max(0, y - above) * by;
      p.setX(i, p.getX(i) * end * high);
    }
    g.computeVertexNormals();
    return g;
  };
  const add = (geometry, material, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geometry, material); m.position.set(x, y, z); m.castShadow = true; body.add(m); return m; };
  add(tuck(extrude(side, 1.96, 0.09), 0.62, 0.16), paint);
  const cabin = new THREE.Shape();
  const top = kind === 'van' ? roof.slice(0, -1) : roof.slice(1, -1);
  cabin.moveTo(top[0][0] - 0.05, belt - 0.02); for (const [a, u] of top) cabin.lineTo(a, u); cabin.lineTo(top.at(-1)[0] + 0.02, belt - 0.04);
  add(tuck(extrude(cabin, 1.66, 0.1), belt, 0.3), glass);
  // The roof skin and pillars over the glass.
  const high = Math.max(...top.map(([, u]) => u)), flat = top.filter(([, u]) => u > high - 0.08);
  const roofLong = Math.max(0.5, flat.at(-1)[0] - flat[0][0]), roofAt = (flat[0][0] + flat.at(-1)[0]) / 2;
  add(new THREE.BoxGeometry(1.66 * (1 - (high - belt) * 0.3), 0.07, roofLong), paint, 0, high + 0.09, roofAt);
  for (const x of [-1, 1]) {
    add(new THREE.BoxGeometry(0.06, high - belt + 0.1, 0.11), paint, x * 0.79 * (1 - (high - belt) * 0.15), (high + belt) / 2, roofAt - 0.08).rotation.z = x * 0.22;
    add(new THREE.BoxGeometry(0.26, 0.13, 0.16), paint, x * 1.1, belt + 0.1, top.at(-1)[0] - 0.12);
    add(new THREE.BoxGeometry(0.5, 0.1, 0.07), head, x * 0.56, roof.at(-1)[1] - 0.14, 2.36);
    add(new THREE.BoxGeometry(0.55, 0.09, 0.07), tail, x * 0.5, belt - 0.14, -2.45);
    add(new THREE.CylinderGeometry(0.09, 0.09, 0.18, 12).rotateX(Math.PI / 2), chrome, x * 0.5, 0.43, -2.45);
    add(new THREE.BoxGeometry(0.08, 0.14, axle * 2 - 1.05), dark, x * 1.0, 0.36, 0);
  }
  add(new THREE.BoxGeometry(1.1, 0.2, 0.06), dark, 0, 0.52, 2.43);
  add(new THREE.BoxGeometry(1.72, 0.2, 0.16), dark, 0, 0.43, -2.38);
  add(new THREE.BoxGeometry(1.5, 0.035, 0.04), tail, 0, belt - 0.05, -2.45);
  add(new THREE.BoxGeometry(0.5, 0.14, 0.04), chrome, 0, belt - 0.3, -2.45);
  if (kind === 'sport') {
    add(new THREE.BoxGeometry(1.8, 0.05, 0.34), paint, 0, belt + 0.34, -2.02);
    for (const x of [-0.6, 0.6]) add(new THREE.BoxGeometry(0.06, 0.24, 0.16), dark, x, belt + 0.21, -1.98);
  }
  const tyre = new THREE.TorusGeometry(wheel - 0.12, 0.13, 12, 28).rotateY(Math.PI / 2), disc = new THREE.CylinderGeometry(wheel - 0.14, wheel - 0.14, 0.2, 24).rotateZ(Math.PI / 2), spoke = new THREE.BoxGeometry(0.05, (wheel - 0.14) * 1.9, 0.07), hub = new THREE.CylinderGeometry(0.07, 0.07, 0.26, 12).rotateZ(Math.PI / 2);
  const wheels = [], fronts = [];
  for (const z of [axle, -axle]) for (const x of [-0.9, 0.9]) {
    const turn = new THREE.Group(), roll = new THREE.Group(); turn.position.set(x, wheel, z); turn.add(roll); car.add(turn);
    const rubber = new THREE.Mesh(tyre, dark); rubber.castShadow = true; roll.add(rubber, new THREE.Mesh(disc, dark), new THREE.Mesh(hub, chrome));
    for (let i = 0; i < 5; i += 1) { const s = new THREE.Mesh(spoke, chrome); s.position.x = Math.sign(x) * 0.11; s.rotation.x = (i * Math.PI) / 5; roll.add(s); }
    wheels.push(roll); if (z > 0) fronts.push(turn);
  }
  car.userData = {
    wheels, fronts, body, paint, tail,
    /* Turns the wheels for a distance travelled, steers the front pair and leans the body. */
    roll(distance, steer = 0, lean = 0) { for (const w of wheels) w.rotation.x += distance / wheel; for (const f of fronts) f.rotation.y = steer; body.rotation.z = lean; },
  };
  return car;
}

/* A sky painted once: it lights the whole city and shows in glass and paint. */
function skyPicture(THREE, hour, seed) {
  const night = hour < 6 || hour >= 19.5, dusk = !night && (hour < 8 || hour >= 17);
  const tones = night ? ['#070b1c', '#1b2552', '#59427a', '#a0617a'] : dusk ? ['#22386b', '#6c6fa8', '#d79a86', '#ffd08a'] : ['#2f6fc4', '#74a9e0', '#bcd8ee', '#dfe9f0'];
  const random = dice(seed + 9).next;
  const t = texture(THREE, canvas(1024, 512, (g, w, h) => {
    const fade = g.createLinearGradient(0, 0, 0, h * 0.52);
    tones.forEach((c, i) => fade.addColorStop(i / 3, c));
    g.fillStyle = fade; g.fillRect(0, 0, w, h); g.fillStyle = night ? '#3a3148' : '#6b6660'; g.fillRect(0, h * 0.52, w, h);
    if (night) for (let i = 0; i < 500; i += 1) { g.fillStyle = `rgba(255,255,255,${random() * 0.7})`; g.fillRect(random() * w, random() * h * 0.4, 1, 1); }
    for (let i = 0; i < 70; i += 1) {
      const x = random() * w, y = h * (0.12 + random() * 0.34), r = 20 + random() * 70;
      const puff = g.createRadialGradient(x, y, 0, x, y, r);
      puff.addColorStop(0, night ? 'rgba(70,60,110,.22)' : dusk ? 'rgba(255,190,150,.35)' : 'rgba(255,255,255,.4)'); puff.addColorStop(1, 'rgba(255,255,255,0)');
      g.save(); g.translate(x, y); g.scale(2.4, 0.6); g.translate(-x, -y); g.fillStyle = puff; g.fillRect(x - r, y - r, r * 2, r * 2); g.restore();
    }
    const sx = w * 0.62, sy = h * (dusk ? 0.44 : night ? 0.2 : 0.14);
    const sun = g.createRadialGradient(sx, sy, 0, sx, sy, night ? 30 : 90);
    sun.addColorStop(0, '#fff'); sun.addColorStop(night ? 0.35 : 0.12, night ? '#dfe8ff' : '#fff1c4'); sun.addColorStop(1, 'rgba(255,200,120,0)');
    g.fillStyle = sun; g.fillRect(sx - 90, sy - 90, 180, 180);
  }), { repeat: false });
  t.mapping = THREE.EquirectangularReflectionMapping;
  return { picture: t, night, dusk, air: tones[2] };
}

function mirrorRoad(THREE, renderer, scene, camera, { half, wet, mask, air, hide }) {
  const target = new THREE.WebGLRenderTarget(2, 2, { type: THREE.HalfFloatType }), under = new THREE.PerspectiveCamera(), size = new THREE.Vector2(), ahead = new THREE.Vector3(), through = new THREE.Matrix4();
  mask.repeat.set(1, 1);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { grain: { value: null }, grainy: { value: 0 }, map: { value: target.texture }, mask: { value: mask }, through: { value: through }, wet: { value: wet }, air: { value: air.color }, far: { value: air.far }, texel: { value: new THREE.Vector2() } },
    vertexShader: 'uniform mat4 through; varying vec4 seen; varying vec3 world; void main(){ vec4 w = modelMatrix * vec4(position, 1.); world = w.xyz; seen = through * w; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `uniform sampler2D map, mask, grain; uniform float wet, far, grainy; uniform vec3 air; uniform vec2 texel; varying vec4 seen; varying vec3 world;
void main(){
  float dry = texture2D(mask, world.xz / 48.).g, pool = 1. - smoothstep(.04, .4, dry);
  float ripple = sin(world.x * 7.3 + world.z * 3.1) * sin(world.z * 9.7 - world.x * 2.3);
  vec2 at = seen.xy / seen.w + vec2(ripple * .0015, ripple * .004) * (1. - pool);
  at += (texture2D(grain, world.xz / 4.).rg - .5) * .03 * grainy * (1. - pool);
  float soft = mix(11., 1.5, pool);
  vec3 c = vec3(0.); for (int i = -3; i <= 3; i++) c += texture2D(map, at + vec2(0., float(i) * texel.y * soft)).rgb; c /= 7.;
  vec3 eye = normalize(cameraPosition - world); float glance = pow(1. - clamp(eye.y, 0., 1.), 3.);
  float away = distance(world, cameraPosition);
  gl_FragColor = vec4(mix(c, air, smoothstep(far * .2, far, away)), clamp(wet * (.004 + .06 * glance + .42 * pool), 0., .5));
}`,
  });
  const geometry = new THREE.PlaneGeometry(half * 2, half * 2).rotateX(-Math.PI / 2), mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = 0.035; mesh.renderOrder = -1;
  return {
    mesh,
    off(value) { mesh.visible = !value; },
    rough(map) { material.uniforms.grain.value = map; material.uniforms.grainy.value = 1; },
    render() {
      renderer.getDrawingBufferSize(size);
      const w = Math.max(2, size.x >> 1), h = Math.max(2, size.y >> 1);
      if (target.width !== w || target.height !== h) { target.setSize(w, h); material.uniforms.texel.value.set(1 / w, 1 / h); }
      camera.updateMatrixWorld(); camera.getWorldDirection(ahead);
      under.position.set(camera.position.x, -camera.position.y, camera.position.z); under.up.set(0, -1, 0);
      under.lookAt(camera.position.x + ahead.x, -camera.position.y - ahead.y, camera.position.z + ahead.z);
      under.projectionMatrix.copy(camera.projectionMatrix); under.updateMatrixWorld();
      through.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(under.projectionMatrix).multiply(under.matrixWorldInverse);
      const shown = [mesh, ...hide.filter(Boolean)]; shown.forEach((o) => { o.visible = false; });
      const before = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(target); renderer.render(scene, under); renderer.setRenderTarget(null);
      renderer.shadowMap.autoUpdate = before; shown.forEach((o) => { o.visible = true; });
    },
    dispose() { target.dispose(); geometry.dispose(); material.dispose(); mask.dispose(); },
  };
}

/**
 * blocks: how many blocks each way. hour: 12 day, 18 dusk, 22 night. rain: true wets the road. traffic, people: how many.
 */
function cityWorld(THREE, { renderer, scene, camera, seed = 1, blocks = 6, hour = 21, rain = false, traffic = 24, people = 60, film = {}, models, actors, physics, quality = 'auto' } = {}) {
  const random = dice(seed).next, pick = (list) => list[Math.floor(random() * list.length)];
  const half = (blocks * CELL + ROAD) / 2, lane = (i) => -half + ROAD / 2 + i * CELL;
  const heaven = skyPicture(THREE, hour, seed), night = heaven.night, lit = night ? 1 : heaven.dusk ? 0.55 : 0, wet = rain ? 1 : night ? 0.45 : 0;
  const owned = new THREE.Group(); scene.add(owned);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const maker = new THREE.PMREMGenerator(renderer), around = maker.fromEquirectangular(heaven.picture); maker.dispose();
  scene.background = heaven.picture; scene.environment = around.texture; scene.environmentIntensity = night ? 0.7 : 1;
  scene.fog = new THREE.Fog(heaven.air, rain ? 45 : 90, rain ? 380 : 640);
  if (camera.far < 900) { camera.far = 900; camera.updateProjectionMatrix(); }
  const ambient = new THREE.HemisphereLight(night ? '#5a6cb4' : '#cfe2ff', night ? '#4a3436' : '#8a7c6a', night ? 1.05 : 0.9);
  const sun = new THREE.DirectionalLight(night ? '#9fb4ff' : heaven.dusk ? '#ffb377' : '#fff2dd', night ? 1.1 : heaven.dusk ? 2.2 : 3);
  const sunFrom = new THREE.Vector3(0.45, heaven.dusk ? 0.35 : 0.85, 0.3).normalize();
  sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.4;
  Object.assign(sun.shadow.camera, { left: -90, right: 90, top: 90, bottom: -90, near: 1, far: 420 });
  owned.add(ambient, sun, sun.target);

  /* The ground: asphalt everywhere, then lines, crossings and raised pavements. */
  const tar = canvas(512, 512, (g, w, h) => { g.fillStyle = '#34363a'; g.fillRect(0, 0, w, h); speckle(g, w, h, 9000, random, 0.22, 0.06); });
  const puddle = canvas(512, 512, (g, w, h) => {
    g.fillStyle = wet ? '#6a6a6a' : '#e0e0e0'; g.fillRect(0, 0, w, h);
    if (wet) for (let i = 0; i < 46; i += 1) { const x = random() * w, y = random() * h, r = 7 + random() ** 2 * 46, p = g.createRadialGradient(x, y, 0, x, y, r); p.addColorStop(0, 'rgba(8,8,8,.95)'); p.addColorStop(0.7, 'rgba(10,10,10,.7)'); p.addColorStop(1, 'rgba(60,60,60,0)'); g.fillStyle = p; g.fillRect(x - r, y - r, r * 2, r * 2); }
  });
  const flat = (wide, long, material, x, z, y = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(wide, long).rotateX(-Math.PI / 2), material); m.position.set(x, y, z); m.receiveShadow = true; owned.add(m); return m; };
  const tarMap = texture(THREE, tar), wetMap = texture(THREE, puddle, { colour: false }); tarMap.repeat.set((half * 3) / 8, (half * 3) / 8); wetMap.repeat.set((half * 3) / 24, (half * 3) / 24);
  const road = flat(half * 6, half * 6, new THREE.MeshStandardMaterial({ map: tarMap, roughnessMap: wetMap, roughness: 1, metalness: wet * 0.08, color: wet ? '#c4c7d0' : '#ffffff', envMapIntensity: 1 + wet * 0.2 }), 0, 0);
  const lines = sheets(), yellow = sheets(), y = 0.02;
  const mark = (into, x0, z0, x1, z1) => into.top(x0, z0, x1, z1, y);
  for (let i = 0; i <= blocks; i += 1) for (let j = 0; j < blocks; j += 1) {
    const at = lane(i), from = lane(j) + ROAD / 2 + 4, to = lane(j + 1) - ROAD / 2 - 4;
    for (const upright of [true, false]) {
      for (const d of [-0.22, 0.1]) mark(yellow, ...(upright ? [at + d, from, at + d + 0.12, to] : [from, at + d, to, at + d + 0.12]));
      for (let s = from; s < to - 3; s += 6) for (const d of [-4, 4]) mark(lines, ...(upright ? [at + d, s, at + d + 0.14, s + 3] : [s, at + d, s + 3, at + d + 0.14]));
      for (const end of [from - 3.4, to + 1]) for (let s = -6.6; s < 6.6; s += 1.5) mark(lines, ...(upright ? [at + s, end, at + s + 0.7, end + 2.4] : [end, at + s, end + 2.4, at + s + 0.7]));
    }
  }
  const painted = (colour) => new THREE.MeshStandardMaterial({ color: colour, roughness: wet ? 0.25 : 0.8, metalness: wet * 0.3, polygonOffset: true, polygonOffsetFactor: -2 });
  owned.add(lines.build(THREE, painted('#d9d9d4')), yellow.build(THREE, painted('#e0a21b')));

  const paving = canvas(256, 256, (g, w, h) => { g.fillStyle = '#8b8781'; g.fillRect(0, 0, w, h); speckle(g, w, h, 2500, random); g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2; for (let i = 0; i <= 4; i += 1) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, h); g.moveTo(0, i * 64); g.lineTo(w, i * 64); g.stroke(); } });
  const walk = sheets(), walkMaterial = new THREE.MeshStandardMaterial({ map: texture(THREE, paving), roughness: wet ? 0.4 : 0.9, metalness: wet * 0.2 });
  const faces = STYLES.map((s, i) => facade(THREE, s, seed * 31 + i)), towers = STYLES.map(() => sheets());
  const lawns = sheets(), parks = [], roofs = sheets(), ledges = sheets(), shops = [sheets(), sheets(), sheets()], solid = [], fronts = frontages(THREE, { random, night });
  for (const f of faces) f.emissiveIntensity = lit * 1.35;
  const signFaces = SIGNS.map((word, i) => canvas(256, 80, (g, w, h) => {
    g.fillStyle = '#0b0c10'; g.fillRect(0, 0, w, h); g.strokeStyle = NEON[i % NEON.length]; g.lineWidth = 5; g.strokeRect(6, 6, w - 12, h - 12);
    g.fillStyle = '#fff'; g.shadowColor = NEON[i % NEON.length]; g.shadowBlur = 18; g.font = 'bold 40px system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(word, w / 2, h / 2 + 2); g.fillText(word, w / 2, h / 2 + 2);
  }));
  const signMaterials = signFaces.map((s) => { const map = texture(THREE, s, { repeat: false }); return new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0.25 + lit * 1.9, roughness: 0.4 }); });
  const signs = SIGNS.map(() => sheets()), glows = NEON.map(() => []);
  const shopKinds = shopPictures(canvas, random).map((face) => { const map = texture(THREE, face); return new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0.04 + lit * 0.34, roughness: 0.18, metalness: 0.15 }); });

  let lot = 0;
  const tanks = [];
  for (let bx = 0; bx < blocks; bx += 1) for (let bz = 0; bz < blocks; bz += 1) {
    const x0 = lane(bx) + ROAD / 2, z0 = lane(bz) + ROAD / 2, x1 = x0 + LOTS, z1 = z0 + LOTS;
    walk.box(x0, z0, x1, z1, 0, 0.22, 4);
    const park = random() < 0.08, middle = 1 - Math.hypot((x0 + x1) / 2, (z0 + z1) / 2) / half;
    if (park) { parks.push({ x0, z0 }); continue; }
    const cut = x0 + PAVE + (LOTS - PAVE * 2) * (0.35 + random() * 0.3), across = z0 + PAVE + (LOTS - PAVE * 2) * (0.35 + random() * 0.3);
    for (const [a0, a1] of [[x0 + PAVE, cut - 0.3], [cut + 0.3, x1 - PAVE]]) for (const [b0, b1] of [[z0 + PAVE, across - 0.3], [across + 0.3, z1 - PAVE]]) {
      const style = Math.floor(random() * STYLES.length), tall = 12 + random() * 22 + Math.max(0, middle) ** 2 * (30 + random() * 70), ground = 5;
      shops[(lot += 1) % 3].walls(a0, b0, a1, b1, 0.22, ground, 12, ground - 0.22);
      ledges.box(a0 - 0.5, b0 - 0.5, a1 + 0.5, b1 + 0.5, ground, ground + 0.5, 6);
      let lower = ground + 0.5, inset = 0;
      const age = 0.72 + random() * 0.36, warm = (random() - 0.5) * 0.16;
      towers[style].tint([age * (1 + warm), age, age * (1 - warm)]);
      const tiers = tall > 45 ? 3 : tall > 24 ? 2 : 1;
      for (let t = 0; t < tiers; t += 1) {
        const upper = ground + (tall * (t + 1)) / tiers;
        towers[style].walls(a0 + inset, b0 + inset, a1 - inset, b1 - inset, lower, upper, 14);
        if (t === 0) fronts.windows({ x0: a0, z0: b0, x1: a1, z1: b1, from: lower, to: Math.min(upper, lower + 17.5), cols: STYLES[style].cols, style });
        ledges.box(a0 + inset - 0.3, b0 + inset - 0.3, a1 - inset + 0.3, b1 - inset + 0.3, upper, upper + 0.6, 6);
        lower = upper + 0.6; if (t < tiers - 1) inset += 1.4;
      }
      const w = a1 - a0 - inset * 2, d = b1 - b0 - inset * 2;
      roofs.top(a0 + inset, b0 + inset, a1 - inset, b1 - inset, lower + 0.01, 6);
      // A wall round the roof, and on some a water tank on legs.
      for (const [px0, pz0, px1, pz1] of [[a0 + inset, b0 + inset, a1 - inset, b0 + inset + 0.25], [a0 + inset, b1 - inset - 0.25, a1 - inset, b1 - inset], [a0 + inset, b0 + inset, a0 + inset + 0.25, b1 - inset], [a1 - inset - 0.25, b0 + inset, a1 - inset, b1 - inset]]) ledges.box(px0, pz0, px1, pz1, lower, lower + 1, 4);
      if (w > 5 && d > 5 && random() < 0.4) tanks.push([a0 + inset + 2 + random() * (w - 4), lower, b0 + inset + 2 + random() * (d - 4)]);
      for (let k = 0; k < 5; k += 1) { const s = 0.8 + random() * 2.2, px = a0 + inset + 1 + random() * Math.max(0.1, w - s - 2), pz = b0 + inset + 1 + random() * Math.max(0.1, d - s - 2); ledges.box(px, pz, px + s, pz + s, lower, lower + 0.7 + random() * 1.8, 4); }
      if (tall > 60) ledges.box((a0 + a1) / 2 - 0.15, (b0 + b1) / 2 - 0.15, (a0 + a1) / 2 + 0.15, (b0 + b1) / 2 + 0.15, lower, lower + 12, 4);
      solid.push({ x0: a0, z0: b0, x1: a1, z1: b1 });
      fronts.doors({ x0: a0, z0: b0, x1: a1, z1: b1, north: b0 - z0 < 8, west: a0 - x0 < 8 });
      // A shop sign on the face that looks onto a street, and sometimes a tall one on a corner.
      for (const face of [b0 - z0 < 8 ? 'north' : 'south', a0 - x0 < 8 ? 'west' : 'east']) {
        if (random() < 0.2) continue;
        const which = Math.floor(random() * SIGNS.length), tone = which % NEON.length, sw = 4 + random() * 2.5, sh = sw * 0.3, high = 3.6 + random() * 0.8, along = 0.3 + random() * 0.4;
        const out = 0.56;
        if (face === 'north' || face === 'south') {
          const x = a0 + (a1 - a0) * along, z = face === 'north' ? b0 - out : b1 + out, f = face === 'north' ? -1 : 1;
          signs[which].quad([x - (sw / 2) * f, high, z], [x + (sw / 2) * f, high, z], [x + (sw / 2) * f, high + sh, z], [x - (sw / 2) * f, high + sh, z]);
          glows[tone].push([x, z + f * 4.5, 0]);
        } else {
          const z = b0 + (b1 - b0) * along, x = face === 'west' ? a0 - out : a1 + out, f = face === 'west' ? -1 : 1;
          signs[which].quad([x, high, z + (sw / 2) * f], [x, high, z - (sw / 2) * f], [x, high + sh, z - (sw / 2) * f], [x, high + sh, z + (sw / 2) * f]);
          glows[tone].push([x + f * 4.5, z, Math.PI / 2]);
        }
      }
    }
  }
  owned.add(walk.build(THREE, walkMaterial), ...shops.map((sheet, i) => sheet.build(THREE, shopKinds[i])), ledges.build(THREE, new THREE.MeshStandardMaterial({ color: '#55585f', roughness: 0.8 })), roofs.build(THREE, new THREE.MeshStandardMaterial({ color: '#2d2f34', roughness: 0.95 })));
  towers.forEach((t, i) => owned.add(t.build(THREE, faces[i])));
  signs.forEach((s, i) => owned.add(s.build(THREE, signMaterials[i])));
  // A skyline past the last street, so the city does not stop at its edge.
  const far = STYLES.map(() => sheets());
  for (let i = 0; i < 150; i += 1) {
    const a = random() * Math.PI * 2, d = half * (1.5 + random() * 0.9), w = 14 + random() * 26, x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (Math.abs(x) < half + 30 && Math.abs(z) < half + 30) continue;
    far[Math.floor(random() * STYLES.length)].box(x - w / 2, z - w / 2, x + w / 2, z + w / 2, 0, 20 + random() ** 2 * 90, 14);
  }
  far.forEach((t, i) => { const m = t.build(THREE, faces[i]); m.castShadow = false; owned.add(m); });
  owned.add(fronts.build());

  /* Lamps and trees along the pavements. */
  const posts = [], trees = [];
  for (let i = 0; i <= blocks; i += 1) for (let j = 0; j < blocks; j += 1) for (let s = 8; s < LOTS; s += 17) for (const d of [-1, 1]) {
    const at = lane(i) + d * (ROAD / 2 + 0.8), along = lane(j) + ROAD / 2 + s;
    if (Math.abs(at) > half) continue;
    posts.push([at, along, -d, 0], [along, at, 0, -d]);
    trees.push([at + d * 1.6, along + 8], [along + 8, at + d * 1.6]);
  }
  for (const { x0, z0 } of parks) {
    lawns.top(x0 + 3, z0 + 3, x0 + LOTS - 3, z0 + LOTS - 3, 0.24, 4);
    for (let i = 0; i < 26; i += 1) trees.push([x0 + 5 + random() * (LOTS - 10), z0 + 5 + random() * (LOTS - 10)]);
  }
  const lawnMaterial = new THREE.MeshStandardMaterial({ map: texture(THREE, canvas(256, 256, (g, w, h) => { g.fillStyle = '#3c5227'; g.fillRect(0, 0, w, h); for (let i = 0; i < 5200; i += 1) { g.strokeStyle = `hsl(${72 + random() * 46} ${28 + random() * 24}% ${16 + random() * 24}%)`; const x = random() * w, y = random() * h; g.beginPath(); g.moveTo(x, y); g.lineTo(x + random() * 4 - 2, y - 3 - random() * 6); g.stroke(); } })), color: '#8f9a86', roughness: 1 });
  if (parks.length) owned.add(lawns.build(THREE, lawnMaterial));
  const lamp = new THREE.MeshStandardMaterial({ color: '#fff', emissive: night ? '#ffd9a0' : '#888880', emissiveIntensity: night ? 3.2 : 0.2 });
  const iron = new THREE.MeshStandardMaterial({ color: '#23262b', roughness: 0.5, metalness: 0.7 });
  const many = (geometry, material, list, place, shadow = true) => {
    const m = new THREE.InstancedMesh(geometry, material, list.length), thing = new THREE.Object3D();
    list.forEach((item, i) => { thing.position.set(0, 0, 0); thing.rotation.set(0, 0, 0); thing.scale.set(1, 1, 1); place(thing, item, i); thing.updateMatrix(); m.setMatrixAt(i, thing.matrix); });
    m.castShadow = shadow; m.frustumCulled = false; owned.add(m);
    return m;
  };
  many(new THREE.CylinderGeometry(1.3, 1.3, 2.2, 14), new THREE.MeshStandardMaterial({ color: '#6b4a34', roughness: 0.9 }), tanks, (t, [x, y, z]) => t.position.set(x, y + 2.6, z), false);
  many(new THREE.ConeGeometry(1.45, 0.7, 14), new THREE.MeshStandardMaterial({ color: '#3a3d42', roughness: 0.6, metalness: 0.5 }), tanks, (t, [x, y, z]) => t.position.set(x, y + 4.05, z), false);
  many(new THREE.BoxGeometry(1.8, 1.5, 1.8), new THREE.MeshStandardMaterial({ color: '#2b2d31', roughness: 0.7, metalness: 0.6, wireframe: true }), tanks, (t, [x, y, z]) => t.position.set(x, y + 0.75, z), false);
  many(new THREE.CylinderGeometry(0.09, 0.14, 6.4, 8), iron, posts, (t, [x, z]) => t.position.set(x, 3.2, z));
  many(new THREE.BoxGeometry(1.7, 0.1, 0.1), iron, posts, (t, [x, z, dx, dz]) => { t.position.set(x + dx * 0.8, 6.35, z + dz * 0.8); t.rotation.y = dz ? Math.PI / 2 : 0; });
  many(new THREE.BoxGeometry(0.62, 0.16, 0.34), lamp, posts, (t, [x, z, dx, dz]) => { t.position.set(x + dx * 1.6, 6.3, z + dz * 1.6); t.rotation.y = dz ? Math.PI / 2 : 0; }, false);
  // Grown, not cut out: trunks that fork, several kinds, leaves that move.
  const woods = growTrees(THREE, trees, { kinds: ['plane', 'oak', 'birch', 'maple'], seed: seed + 5, size: [0.62, 0.86], glow: night ? '#070b05' : '#000000' });
  owned.add(woods.group);

  /* Light lying on the road: pools under lamps and, on a wet road, long streaks under signs and lamps. */
  if (lit) {
    const round = spot(THREE), streak = spot(THREE, true);
    const pool = new THREE.PlaneGeometry(11, 11).rotateX(-Math.PI / 2);
    many(pool, shine(THREE, round, '#ffbf73', 0.22 * lit), posts, (t, [x, z, dx, dz]) => t.position.set(x + dx * 2.2, 0.26, z + dz * 2.2), false);
    if (wet) {
      const long = new THREE.PlaneGeometry(1.5, 13).rotateX(-Math.PI / 2);
      many(long, shine(THREE, streak, '#ffd9a0', 0.16 * wet * lit), posts, (t, [x, z, dx, dz]) => { t.position.set(x + dx * 5, 0.05, z + dz * 5); t.rotation.y = dx ? Math.PI / 2 : 0; }, false);
      glows.forEach((list, i) => { if (list.length) many(new THREE.PlaneGeometry(1.8, 10).rotateX(-Math.PI / 2), shine(THREE, streak, NEON[i], 0.18 * wet * lit), list, (t, [x, z, turn]) => { t.position.set(x, 0.07, z); t.rotation.y = turn; }, false); });
    }
  }

  /* Traffic keeps to the right of the middle line and turns at crossings. */
  const paints = ['#c1121f', '#1d4e89', '#e9e9e4', '#111317', '#f4b400', '#2a9d8f', '#8d99ae', '#6a4c93'];
  const headings = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  const cars = Array.from({ length: traffic }, (_, i) => {
    const thing = makeCar(THREE, { colour: pick(paints), kind: ['sedan', 'sedan', 'van', 'sport'][i % 4] });
    const way = Math.floor(random() * 4), road = Math.floor(random() * (blocks + 1)), at = -half + ROAD + random() * (half * 2 - ROAD * 2);
    const [dx, dz] = headings[way];
    thing.position.set(dx ? at : lane(road) - dz * 2.4, 0, dz ? at : lane(road) + dx * 2.4);
    thing.rotation.y = Math.atan2(dx, dz); owned.add(thing);
    return { thing, way, road, speed: 7 + random() * 6, going: 0, turned: -1 };
  });

  /* People walking the pavements, drawn as six shared parts. */
  const walkers = Array.from({ length: people }, () => {
    const bx = Math.floor(random() * blocks), bz = Math.floor(random() * blocks);
    // Each keeps their own line along the pavement, so they do not walk in single file.
    const inset = 0.9 + random() * 2.4, x0 = lane(bx) + ROAD / 2 + inset, z0 = lane(bz) + ROAD / 2 + inset, edge = LOTS - inset * 2;
    return { x0, z0, edge, inset, at: random() * edge * 4, speed: (0.9 + random() * 0.8) * (random() < 0.5 ? -1 : 1), phase: random() * 6, tall: 0.9 + random() * 0.18, coat: new THREE.Color().setHSL(random(), 0.35, 0.2 + random() * 0.35), skin: new THREE.Color(pick(['#f1c9a5', '#d9a066', '#a56b46', '#6f4a35'])) };
  });
  const part = (geometry, colourOf) => {
    const m = many(geometry, new THREE.MeshStandardMaterial({ roughness: 0.85 }), walkers, () => {});
    walkers.forEach((w, i) => m.setColorAt(i, colourOf(w)));
    return m;
  };
  const jeans = new THREE.Color('#2b3448');
  const figure = people ? {
    torso: part(new THREE.CapsuleGeometry(0.2, 0.42, 4, 10).scale(1.15, 1, 0.75), (w) => w.coat),
    head: part(new THREE.SphereGeometry(0.14, 12, 10), (w) => w.skin),
    legs: [-1, 1].map(() => part(new THREE.CapsuleGeometry(0.085, 0.62, 3, 8).translate(0, -0.4, 0), () => jeans)),
    arms: [-1, 1].map(() => part(new THREE.CapsuleGeometry(0.058, 0.52, 3, 8).translate(0, -0.3, 0), (w) => w.coat)),
  } : null;
  const dummy = new THREE.Object3D(), put = (mesh, i, x, y0, z, turn, swing, size) => { dummy.position.set(x, y0, z); dummy.rotation.set(swing, turn, 0, 'YXZ'); dummy.scale.setScalar(size); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix); };
  let company = null;
  const stroll = (dt, seconds) => {
    if (!figure) return;
    walkers.forEach((w, i) => {
      // With real people about, those left far behind come back to a block near the camera, out of sight.
      // The first few dozen stay on the blocks around it, so the street in view is busy.
      if (company && Math.hypot(w.x0 + w.edge / 2 - camera.position.x, w.z0 + w.edge / 2 - camera.position.z) > (i < 48 ? 80 : 200) && !w.spot?.worn) {
        const near = (v) => Math.max(0, Math.min(blocks - 1, Math.floor((v + half) / CELL + (random() - 0.5) * 1.6)));
        w.x0 = lane(near(camera.position.x)) + ROAD / 2 + w.inset; w.z0 = lane(near(camera.position.z)) + ROAD / 2 + w.inset;
      }
      w.at = (w.at + w.speed * dt + w.edge * 4) % (w.edge * 4);
      const side = Math.floor(w.at / w.edge), s = w.at - side * w.edge;
      const x = w.x0 + [s, w.edge, w.edge - s, 0][side], z = w.z0 + [0, s, w.edge, w.edge - s][side];
      const turn = [Math.PI / 2, 0, -Math.PI / 2, Math.PI][side] + (w.speed < 0 ? Math.PI : 0);
      w.spot = w.spot || { y: 0.22 }; Object.assign(w.spot, { x, z, turn, speed: Math.abs(w.speed) });
      // A walker wearing a real body hides its simple one.
      const step = Math.sin(seconds * Math.abs(w.speed) * 5 + w.phase), k = w.spot.worn ? 0 : w.tall, rx = Math.cos(turn), rz = -Math.sin(turn);
      put(figure.torso, i, x, 0.22 + 1.14 * k, z, turn, 0.04, k);
      put(figure.head, i, x, 0.22 + 1.68 * k, z, turn, 0, k);
      [-1, 1].forEach((d, j) => {
        put(figure.legs[j], i, x + rx * d * 0.11 * k, 0.22 + 0.85 * k, z + rz * d * 0.11 * k, turn, step * d * 0.55, k);
        put(figure.arms[j], i, x + rx * d * 0.31 * k, 0.22 + 1.4 * k, z + rz * d * 0.31 * k, turn, -step * d * 0.45, k);
      });
    });
    company?.show(walkers.map((w) => w.spot), camera, dt);
    [figure.torso, figure.head, ...figure.legs, ...figure.arms].forEach((m) => { m.instanceMatrix.needsUpdate = true; });
  };

  let drops3 = null;
  const drops = rain ? (() => {
    const count = 3500, p = new Float32Array(count * 6);
    for (let i = 0; i < count; i += 1) { const x = (random() - 0.5) * 70, h = random() * 30, z = (random() - 0.5) * 70; p.set([x, h, z, x + 0.05, h + 0.7, z], i * 6); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const lines3 = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#b9cdf0', transparent: true, opacity: 0.32, depthWrite: false })); lines3.frustumCulled = false; owned.add(lines3); drops3 = lines3;
    return { fall(dt) { for (let i = 0; i < count; i += 1) { const k = i * 6; let h = p[k + 1] - 26 * dt; if (h < 0) h += 30; p[k + 1] = h; p[k + 4] = h + 0.7; } g.attributes.position.needsUpdate = true; lines3.position.set(camera.position.x, 0, camera.position.z); } };
  })() : null;

  /* A wet road mirrors the city: the scene seen from under the street, laid back on it where the water stands. */
  const mirror = wet ? mirrorRoad(THREE, renderer, scene, camera, { half, wet, mask: texture(THREE, puddle, { colour: false }), air: scene.fog, hide: [road, drops3] }) : null;
  if (mirror) owned.add(mirror.mesh);

  const picture = lens(THREE, renderer, { glow: night ? 0.42 : 0.28, over: night ? 1.05 : 1.15, exposure: night ? 1.1 : 1, colour: 1.15, contrast: 1.08, ...film });
  const driven = [], joining = [], simulations = [];
  let seconds = 0;
  /* True where a circle of this radius touches no building and stays inside the city. */
  const free = (x, z, r = 1) => Math.abs(x) < half - r && Math.abs(z) < half - r && !solid.some((s) => x > s.x0 - r && x < s.x1 + r && z > s.z0 - r && z < s.z1 + r);
  const blocked = (x, z, heading) => [-1.6, 0, 1.6].some((d) => !free(x + Math.sin(heading) * d, z + Math.cos(heading) * d, 1.05));
  const roadTraffic = (dt) => {
    for (const c of cars) {
      const [dx, dz] = headings[c.way], p = c.thing.position;
      const ahead = [...cars.map((o) => o.thing), ...driven].some((o) => o !== c.thing && (o.position.x - p.x) * dx + (o.position.z - p.z) * dz > 0 && (o.position.x - p.x) * dx + (o.position.z - p.z) * dz < 9 && Math.abs((o.position.x - p.x) * dz - (o.position.z - p.z) * dx) < 2);
      c.going += ((ahead ? 0 : c.speed) - c.going) * Math.min(1, dt * (ahead ? 5 : 1.2));
      p.x += dx * c.going * dt; p.z += dz * c.going * dt;
      // At the middle of a crossing, maybe turn; at the edge of the city, always.
      const along = dx ? p.x : p.z, cross = Math.round((along + half - ROAD / 2) / CELL), middle = lane(cross), past = (along - middle) * (dx + dz);
      if (past >= 0 && past < 2 && c.turned !== cross) {
        c.turned = cross;
        const edge = (dx + dz > 0 && cross >= blocks) || (dx + dz < 0 && cross <= 0);
        if (edge || random() < 0.3) {
          let way = (c.way + (random() < 0.5 ? 1 : 3)) % 4;
          const [nx, nz] = headings[way];
          if ((c.road >= blocks && nx + nz > 0) || (c.road <= 0 && nx + nz < 0)) way = (way + 2) % 4;
          const [tx, tz] = headings[way], corner = c.road;
          p.set(tx ? middle : lane(corner) - tz * 2.4, 0, tz ? middle : lane(corner) + tx * 2.4);
          c.road = cross; c.turned = corner; c.way = way;
        }
      }
      const want = Math.atan2(headings[c.way][0], headings[c.way][1]);
      c.thing.rotation.y += Math.atan2(Math.sin(want - c.thing.rotation.y), Math.cos(want - c.thing.rotation.y)) * Math.min(1, dt * 7);
      c.thing.userData.roll(c.going * dt);
    }
  };

  // Rings where rain lands near the camera.
  const rings = rain ? (() => {
    const count = 260, ring = new THREE.InstancedMesh(new THREE.RingGeometry(0.66, 0.74, 10).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#cfdcf5', transparent: true, opacity: 0.07, depthWrite: false }), count), thing = new THREE.Object3D();
    const at = Array.from({ length: count }, () => ({ x: 0, z: 0, age: random() }));
    ring.frustumCulled = false; owned.add(ring);
    return { fall(dt) { at.forEach((d, i) => { d.age += dt * 2.6; if (d.age > 1) { d.age %= 1; d.x = camera.position.x + (random() - 0.5) * 34; d.z = camera.position.z + (random() - 0.5) * 34; } thing.position.set(d.x, 0.05, d.z); thing.scale.setScalar(0.02 + d.age * 0.13); thing.updateMatrix(); ring.setMatrixAt(i, thing.matrix); }); ring.instanceMatrix.needsUpdate = true; } };
  })() : null;

  let gone = false, garage = null;
  const missing = [], credits = ['Poly Haven (CC0) textures and models'];
  /* Cars reflect the street they are in, not the painted sky: photographed round the player, again when they have moved on. */
  let mirrored = null, arrived = false;
  const taken = new THREE.Vector3(), shiny = new Set();
  const reflective = (car) => car.traverse((o) => { if (!o.material) return; shiny.add(o.material); o.material.envMapIntensity = night ? 2.4 : 1.2; if (mirrored) { if (!o.material.envMap) o.material.needsUpdate = true; o.material.envMap = mirrored.texture; } });
  const reflect = () => {
    const player = driven[0];
    if (!player || (mirrored && taken.distanceToSquared(player.position) < CELL * CELL)) return;
    taken.copy(player.position);
    const made = sceneReflections(THREE, renderer, scene, { at: [player.position.x, 1.3, player.position.z], size: 128, far: 300, hide: [...driven, ...(drops3 ? [drops3] : [])], use: false });
    const old = mirrored; mirrored = made; driven.forEach(reflective);
    for (const m of shiny) { if (!m.envMap) m.needsUpdate = true; m.envMap = made.texture; }
    old?.dispose();
  };
  /* What a slower machine gives up, one step at a time, dearest first that shows least. */
  let level = typeof quality === 'number' ? Math.max(0, Math.min(4, quality)) : 0, frames = 0, spent = 0, last = 0;
  const ratio = renderer.getPixelRatio();
  const lower = (to) => {
    level = to;
    renderer.shadowMap.autoUpdate = level < 1;
    mirror?.off(level >= 2);
    if (level >= 4) renderer.setPixelRatio(Math.min(ratio, 0.8));
  };
  const pace = () => {
    const now = performance.now(), took = now - last; last = now;
    if (level >= 1 && frames % 3 === 0) renderer.shadowMap.needsUpdate = true;
    frames += 1;
    // Judged over two seconds or so of ordinary pictures; a pause or a hidden tab is not the machine being slow.
    if (quality !== 'auto' || level >= 4 || took > 400 || (models && !arrived)) { spent = 0; pace.from = frames; return; }
    spent += took;
    if (spent > 2500) { if (spent / (frames - (pace.from || 0)) > 36) lower(level + 1); spent = 0; }
    if (!spent) pace.from = frames;
  };
  const dress = (c, colour) => {
    const real = garage.make(colour);
    for (const child of c.children) if (!child.userData.keep) child.visible = false;
    reflective(real);
    c.add(real);
    if (night && driven.includes(c)) for (const [x, y, z, colour, power] of [[0, 3.2, -4, '#cdd8ff', 30], [2.6, 2.2, 2, '#ffd9a8', 14]]) { const l = new THREE.PointLight(colour, power, 12, 2); l.position.set(x, y, z); l.userData.keep = true; c.add(l); }
    return real;
  };
  /* The detailed car is heavy: the player's always wears it, and the three nearest others do. */
  const nearest = () => {
    if (!garage || !cars.length) return;
    const close = [...cars].sort((a, b) => a.thing.position.distanceToSquared(camera.position) - b.thing.position.distanceToSquared(camera.position)).slice(0, level >= 3 ? 0 : 3);
    for (const c of cars) {
      const want = close.includes(c);
      if (want && !c.real) c.real = dress(c.thing, paints[cars.indexOf(c) % paints.length]);
      if (c.real) { c.real.visible = want; for (const child of c.thing.children) if (child !== c.real) child.visible = !want; }
    }
  };
  const arrive = () => {
    const attempt = (job) => job.catch((error) => { missing.push(String(error?.message || error)); });
    const ground = scannedSurface(THREE, 'asphalt_02', { repeat: (half * 6) / 4 }).then((t) => {
      if (gone) return;
      Object.assign(road.material, { map: t.map, normalMap: t.normalMap }); road.material.color.set(wet ? '#8f929c' : '#ffffff'); road.material.needsUpdate = true;
      mirror?.rough(t.normalMap);
    });
    const paved = scannedSurface(THREE, 'concrete_pavers', { repeat: 2 }).then((t) => { if (!gone) { Object.assign(walkMaterial, t, { metalness: 0 }); walkMaterial.roughness = wet ? 0.55 : 1; walkMaterial.needsUpdate = true; } });
    const turf = scannedSurface(THREE, 'sparse_grass', { repeat: 1 }).then((t) => { if (!gone) { Object.assign(lawnMaterial, { map: t.map, normalMap: t.normalMap }); lawnMaterial.color.set('#7f8f6a'); lawnMaterial.needsUpdate = true; } });
    const bricks = scannedSurface(THREE, 'brick_wall_006').then((t) => { if (!gone) faces.forEach((f, i) => { if (i < 2) { fronts.brick(f.map, STYLES[i], t.map.image); } }); });
    const furniture = ['fire_hydrant', 'painted_wooden_bench', 'metal_trash_can', 'covered_car'].map((name, kind) => havenModel(THREE, models, name).then((model) => {
      if (gone) return;
      const spots = posts.filter((_, i) => (i * 7 + kind * 11) % 37 === 0).slice(0, name === 'covered_car' ? 8 : 26);
      for (const [x, z, dx, dz] of spots) {
        const one = model.clone(true), back = name === 'covered_car' ? -0.4 : name === 'painted_wooden_bench' ? 1.9 : 0.2;
        one.position.set(x - dx * back + dz * (2 + kind), 0.22, z - dz * back + dx * (2 + kind)); one.rotation.y = Math.atan2(dx, dz);
        if (name === 'covered_car') { one.position.set(x + dx * 1.9 + dz * 5, 0, z + dz * 1.9 + dx * 5); one.rotation.y += Math.PI / 2; }
        owned.add(one);
      }
    }));
    const wheels = realCar(THREE, models).then((found) => {
      if (gone) return;
      garage = found; credits.unshift(CAR_CREDIT);
      for (const d of driven) if (!d.userData.real) d.userData.real = dress(d, d.userData.colour);
    });
    return Promise.all([ground, paved, turf, bricks, wheels, ...furniture].map(attempt)).then(() => { arrived = true; return missing; });
  };

  /**
   * The player's car. drive(input, dt) with input { throttle: -1..1, steer: -1..1, brake: true|false }; read speed
   * (metres a second), and hit after a bump.
   */
  const car = (options = {}) => {
    const object = makeCar(THREE, options);
    object.position.set(lane(Math.floor(blocks / 2)) + 2.4, 0, lane(Math.floor(blocks / 2)) + ROAD);
    owned.add(object); driven.push(object); object.userData.colour = options.colour || '#d62828';
    if (garage) object.userData.real = dress(object, object.userData.colour);
    let beam = null;
    if (lit) {
      beam = new THREE.Mesh(new THREE.PlaneGeometry(6, 16).rotateX(-Math.PI / 2).translate(0, 0.09, 10), shine(THREE, spot(THREE, true), '#fff0cc', 0.3 * lit));
      beam.userData.keep = true; object.add(beam);
    }
    function simulated(input, dt) {
      const real = state.real;
      real.others(cars.map((c) => ({ x: c.thing.position.x, z: c.thing.position.z, heading: c.thing.rotation.y })));
      real.drive(input, dt);
      object.position.set(...real.position); object.quaternion.set(...real.rotation);
      Object.assign(state, { speed: real.speed, heading: real.heading, slide: real.drift, drift: real.drift, hit: real.hit, rpm: real.rpm, gear: real.gear });
      object.userData.roll(real.speed * dt, real.steer, 0); object.userData.real?.userData.roll(real.speed * dt, real.steer);
      object.userData.tail.emissiveIntensity = input.brake || input.throttle < 0 ? 4 : 1.6;
      return state;
    }
    if (physics) {
      // Buildings, lamp posts and the city's edge are solid.
      const edge = [[-half - 4, -half - 4, -half, half + 4], [half, -half - 4, half + 4, half + 4], [-half, -half - 4, half, -half], [-half, half, half, half + 4]].map(([x0, z0, x1, z1]) => ({ x0, z0, x1, z1 }));
      const posted = posts.map(([x, z]) => ({ x0: x - 0.15, z0: z - 0.15, x1: x + 0.15, z1: z + 0.15 }));
      joining.push(carSimulation({ x: object.position.x, z: object.position.z, walls: [...solid, ...edge, ...posted], grip: rain ? 0.72 : 1, drive: options.drive || 'rear', torque: options.torque, ...(typeof physics === 'object' ? physics : {}) })
        .then((real) => { if (gone) real.dispose(); else { state.real = real; simulations.push(real); } }, (error) => { missing.push(String(error?.message || error)); }));
    }
    const state = { object, speed: 0, heading: 0, slide: 0, hit: 0, steer: 0, rpm: 0, gear: 0, drift: 0, real: null,
      drive({ throttle = 0, steer = 0, brake = false, handbrake = false } = {}, dt = 0.016) {
        dt = Math.max(0, Math.min(0.05, dt));
        if (state.real) return simulated({ throttle, steer, brake, handbrake }, dt);
        brake = brake || handbrake;
        const top = options.top || 46;
        state.speed += (throttle > 0 ? throttle * 18 * (1 - Math.abs(state.speed) / (top * 1.1)) : throttle * (state.speed > 0 ? 26 : 9)) * dt;
        state.speed -= state.speed * (brake ? 2.6 : throttle ? 0.08 : 0.55) * dt;
        state.speed = Math.max(-12, Math.min(top, state.speed));
        state.steer += (-steer * 0.55 / (1 + Math.abs(state.speed) / 26) - state.steer) * Math.min(1, dt * 8);
        const turn = (state.speed / 2.9) * Math.tan(state.steer) * (brake ? 1.45 : 1);
        state.heading += Math.max(-2.4, Math.min(2.4, turn)) * dt;
        // Grip lets the direction of travel lag the nose, more with the brake held: a drift.
        state.slide += (-turn * (brake ? 0.28 : 0.05) - state.slide) * Math.min(1, dt * 4);
        const way = state.heading + state.slide, p = object.position;
        const nx = p.x + Math.sin(way) * state.speed * dt, nz = p.z + Math.cos(way) * state.speed * dt;
        state.hit = 0;
        const bump = cars.find((c) => (c.thing.position.x - nx) ** 2 + (c.thing.position.z - nz) ** 2 < 11 && (c.thing.position.x - p.x) * (nx - p.x) + (c.thing.position.z - p.z) * (nz - p.z) > 0);
        if (bump) { state.hit = Math.abs(state.speed); bump.going *= 0.3; state.speed *= -0.3; }
        else if (!blocked(nx, nz, state.heading)) { p.x = nx; p.z = nz; }
        else if (!blocked(nx, p.z, state.heading)) { p.x = nx; state.hit = Math.abs(state.speed) * 0.4; state.speed *= 0.92; }
        else if (!blocked(p.x, nz, state.heading)) { p.z = nz; state.hit = Math.abs(state.speed) * 0.4; state.speed *= 0.92; }
        else { state.hit = Math.abs(state.speed); state.speed *= -0.25; }
        object.rotation.y = state.heading;
        object.userData.roll(state.speed * dt, state.steer, Math.max(-0.06, Math.min(0.06, turn * state.speed * 0.0015)));
        object.userData.real?.userData.roll(state.speed * dt, state.steer);
        object.userData.tail.emissiveIntensity = brake || throttle < 0 ? 4 : 1.6;
        return state;
      },
    };
    return state;
  };

  const folk = actors && people ? realCrowd(THREE, actors, actors).then((found) => { if (gone) return; company = found; owned.add(found.group); credits.push(found.credit); return found.rest; }).catch((error) => { missing.push(String(error?.message || error)); }) : null;
  if (level) lower(level);
  const ready = Promise.all([models ? arrive() : null, folk]).then(() => missing);
  const look = new THREE.Vector3(), wanted = new THREE.Vector3();
  let settled = false;
  return {
    size: half * 2, night, lens: picture, lane, free, car, solid, ready,
    /* With physics on, resolves once every car made so far drives on the real simulation. */
    get driving() { return Promise.all(joining); },
    /* Show this small on screen: the detailed car may only be used with its credit. */
    get credits() { return models ? credits.join(' · ') : actors ? credits.slice(1).join(' · ') : ''; },
    /* A camera behind the car that lags on turns and widens with speed; view 'chase' or 'hood'. */
    chase(state, dt = 0.016, view = 'chase') {
      const p = state.object.position, f = [Math.sin(state.heading), Math.cos(state.heading)];
      if (view === 'hood') { camera.position.set(p.x + f[0] * 0.3, 1.55, p.z + f[1] * 0.3); look.set(p.x + f[0] * 20, 1.2, p.z + f[1] * 20); }
      else {
        let back = 8.5;
        while (back > 3 && !free(p.x - f[0] * back, p.z - f[1] * back, 0.3)) back -= 0.5;
        wanted.set(p.x - f[0] * back, 3.1, p.z - f[1] * back);
        if (!settled) { camera.position.copy(wanted); settled = true; }
        camera.position.lerp(wanted, Math.min(1, Math.max(0, dt) * 6));
        look.set(p.x + f[0] * 5, 1.1, p.z + f[1] * 5);
      }
      camera.lookAt(look);
      const fov = 58 + Math.min(20, Math.abs(state.speed) * 0.45);
      if (Math.abs(camera.fov - fov) > 0.1) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
    },
    move(dt = 0.016) {
      dt = Math.max(0, Math.min(0.1, dt));
      seconds += dt;
      woods.move(seconds);
      roadTraffic(dt); stroll(dt, seconds); drops?.fall(dt); rings?.fall(dt); nearest();
      for (const c of cars) if (c.real?.visible) c.real.userData.roll(c.going * dt);
      sun.target.position.set(Math.round(camera.position.x / 4) * 4, 0, Math.round(camera.position.z / 4) * 4);
      sun.position.copy(sun.target.position).addScaledVector(sunFrom, 180);
    },
    /* 0 everything; 1 shadows every third picture; 2 no wet mirror; 3 only your car detailed; 4 a smaller picture. */
    get quality() { return level; },
    set quality(to) { lower(Math.max(0, Math.min(4, to))); },
    render() { pace(); if (arrived && garage) reflect(); if (level < 2) mirror?.render(); picture.render(scene, camera, seconds); },
    dispose() {
      gone = true; woods.dispose(); owned.remove(woods.group); renderer.shadowMap.autoUpdate = true; renderer.setPixelRatio(ratio); scene.remove(owned); simulations.forEach((one) => one.dispose()); picture.dispose(); mirrored?.dispose(); mirror?.dispose(); around.dispose(); heaven.picture.dispose();
      owned.traverse((o) => { o.geometry?.dispose(); for (const m of [o.material].flat()) if (m) { for (const v of Object.values(m)) if (v?.isTexture) v.dispose(); m.dispose(); } });
    },
  };
}

export { cityWorld, makeCar };
