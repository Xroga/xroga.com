/**
 * xroga-world.js: the parts of a whole outdoor world for three.js, so a game or film starts from a lit landscape with
 * water, plants, creatures and film finishing instead of boxes on a flat colour. Nothing is loaded: every shape and
 * surface is worked out in the page. Written for Xroga; three.js (MIT) is handed in by the page that uses it.
 */
const WORLD = String.raw`
function seeded(seed) { let a = (seed || 7) >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function valueNoise(seed) {
  const rand = seeded(seed), table = new Float32Array(512); for (let i = 0; i < 512; i++) table[i] = rand();
  const at = (x, y) => table[((x * 73856093) ^ (y * 19349663)) & 511], soft = (v) => v * v * (3 - 2 * v);
  const one = (x, y) => { const ix = Math.floor(x), iy = Math.floor(y), fx = soft(x - ix), fy = soft(y - iy), a = at(ix, iy), b = at(ix + 1, iy), c = at(ix, iy + 1), d = at(ix + 1, iy + 1); return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy; };
  return (x, y, octaves) => { let sum = 0, size = 0.5, f = 1; for (let i = 0; i < (octaves || 5); i++) { sum += one(x * f + i * 17.3, y * f - i * 9.1) * size; f *= 2.03; size *= 0.5; } return sum; };
}
const TIMES = {
  dawn: { top: '#2b4a7a', low: '#f2a37b', sun: '#ffc193', height: 0.09, power: 2.6, fill: 0.75, fog: '#c9a5a2', exposure: 1.05 },
  day: { top: '#2f6fc4', low: '#bfe0f5', sun: '#fff3df', height: 0.72, power: 3.1, fill: 0.95, fog: '#c4dcec', exposure: 0.95 },
  golden: { top: '#3b66a5', low: '#ffcf8a', sun: '#ffb45e', height: 0.2, power: 3.4, fill: 0.8, fog: '#e3bd93', exposure: 1.0 },
  dusk: { top: '#1b2150', low: '#d9606a', sun: '#ff7a45', height: 0.05, power: 2.0, fill: 0.6, fog: '#7d5a7a', exposure: 1.15 },
  night: { top: '#040918', low: '#1b2a4a', sun: '#9fc0ff', height: 0.55, power: 0.7, fill: 0.35, fog: '#111c33', exposure: 1.35 },
  overcast: { top: '#7f8c99', low: '#c7ced4', sun: '#e8eef2', height: 0.6, power: 1.2, fill: 1.5, fog: '#b8c1c8', exposure: 1.0 },
};
const SKY_VERTEX = 'varying vec3 way; void main(){ way = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }';
const SKY_FRAGMENT = [
  'varying vec3 way; uniform vec3 top, low, sunColour, sunWay; uniform float time, cloud, stars;',
  'float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
  'float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }',
  'float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a*n(p); p = p*2.03 + 7.1; a *= 0.5; } return s; }',
  'void main(){ vec3 d = normalize(way); float up = max(d.y, 0.0);',
  ' vec3 colour = mix(low, top, pow(up, 0.55));',
  ' float s = max(dot(d, sunWay), 0.0); colour += sunColour * (pow(s, 1500.0) * 18.0 + pow(s, 24.0) * 0.35 + pow(s, 4.0) * 0.12);',
  ' vec2 q = d.xz / (up + 0.12) * 1.4 + vec2(time * 0.006, time * 0.002);',
  ' float c = smoothstep(1.0 - cloud, 1.25 - cloud * 0.6, fbm(q)) * smoothstep(0.0, 0.18, d.y);',
  ' colour = mix(colour, mix(low * 1.15, vec3(1.0), 0.35) + sunColour * pow(s, 3.0) * 0.6, c * 0.85);',
  ' colour += vec3(stars) * step(0.9985, h(floor(d.xz / (up + 0.3) * 420.0))) * up;',
  ' gl_FragColor = vec4(colour, 1.0); }'].join('\n');
const WATER_VERTEX = [
  'varying vec3 at; uniform float time, swell;',
  'void main(){ vec4 p = modelMatrix * vec4(position, 1.0);',
  ' p.y += (sin(p.x*0.21 + time*1.1) + sin(p.z*0.17 - time*0.9) + sin((p.x+p.z)*0.37 + time*1.7)*0.5) * swell;',
  ' at = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }'].join('\n');
const WATER_FRAGMENT = [
  'varying vec3 at; uniform vec3 deep, shallow, sunColour, sunWay, skyLow, skyTop, fogColour; uniform float time, fogDensity, clear;',
  'float h(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }',
  'float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }',
  'float wave(vec2 p){ return n(p*0.35 + time*vec2(0.21, 0.13)) + 0.5*n(p*0.9 - time*vec2(0.3, 0.17)) + 0.25*n(p*2.3 + time*vec2(-0.4, 0.5)); }',
  'void main(){ vec2 p = at.xz; float e = 0.12;',
  ' vec3 normal = normalize(vec3(wave(p - vec2(e, 0.0)) - wave(p + vec2(e, 0.0)), 1.1, wave(p - vec2(0.0, e)) - wave(p + vec2(0.0, e))));',
  ' vec3 view = normalize(cameraPosition - at); float f = 0.03 + 0.97 * pow(1.0 - max(dot(view, normal), 0.0), 5.0);',
  ' vec3 back = reflect(-view, normal); vec3 sky = mix(skyLow, skyTop, pow(max(back.y, 0.0), 0.5));',
  ' vec3 body = mix(deep, shallow, max(dot(view, normal), 0.0) * 0.8);',
  ' vec3 colour = mix(body, sky, f) + sunColour * pow(max(dot(back, sunWay), 0.0), 220.0) * 6.0;',
  ' float far = length(cameraPosition - at); colour = mix(colour, fogColour, 1.0 - exp(-fogDensity*fogDensity*far*far));',
  ' gl_FragColor = vec4(colour, mix(clear, 1.0, f)); }'].join('\n');
const FILM_FRAGMENT = [
  'varying vec2 uv0; uniform sampler2D picture; uniform float time, exposure, bloom, vignette, grain, saturation, fade;',
  'vec3 aces(vec3 x){ return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14), 0.0, 1.0); }',
  'void main(){ vec3 colour = texture(picture, uv0).rgb; vec3 glow = vec3(0.0);',
  ' for (int i = 2; i < 7; i++) glow += max(textureLod(picture, uv0, float(i)).rgb - 0.85, 0.0);',
  ' colour = aces((colour + glow * bloom * 0.3) * exposure);',
  ' float grey = dot(colour, vec3(0.2126, 0.7152, 0.0722)); colour = mix(vec3(grey), colour, saturation);',
  ' vec2 c = uv0 - 0.5; colour *= 1.0 - vignette * dot(c, c);',
  ' colour = pow(colour, vec3(1.0/2.2));',
  ' colour += (fract(sin(dot(uv0 * (time + 1.0), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * grain;',
  ' gl_FragColor = vec4(colour * fade, 1.0); }'].join('\n');

/** A smooth skin along a path: points [[x,y,z],…] with a radius at each, closed at both ends. */
function loft(THREE, points, radii, sides, squash) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2]))), rings = Math.max(12, points.length * 8), n = sides || 18;
  const frames = curve.computeFrenetFrames(rings, false), position = [], index = [], uv = [];
  for (let i = 0; i <= rings; i++) {
    const t = i / rings, at = curve.getPointAt(t), k = t * (radii.length - 1), a = Math.floor(k), r0 = radii[a] + (radii[Math.min(a + 1, radii.length - 1)] - radii[a]) * (k - a);
    const r = r0 * Math.sin(Math.min(Math.PI / 2, Math.min(t, 1 - t) * rings / 3 * Math.PI / 2 + 0.3));
    for (let j = 0; j <= n; j++) {
      const angle = (j / n) * Math.PI * 2, v = at.clone().addScaledVector(frames.normals[i], Math.cos(angle) * r * (squash || 1)).addScaledVector(frames.binormals[i], Math.sin(angle) * r);
      position.push(v.x, v.y, v.z); uv.push(j / n, t);
    }
  }
  for (let i = 0; i < rings; i++) for (let j = 0; j < n; j++) { const a = i * (n + 1) + j, b = a + n + 1; index.push(a, a + 1, b, b, a + 1, b + 1); }
  for (const [ring, way] of [[0, -1], [rings, 1]]) {
    const at = curve.getPointAt(ring / rings), centre = position.length / 3; position.push(at.x, at.y, at.z); uv.push(0.5, ring / rings);
    for (let j = 0; j < n; j++) { const a = ring * (n + 1) + j; if (way > 0) index.push(centre, a + 1, a); else index.push(centre, a, a + 1); }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3)); geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(index); geometry.computeVertexNormals();
  return geometry;
}
/** Paints a shape point by point: coat(x,y,z) gives a colour. */
function paint(THREE, geometry, coat) {
  const p = geometry.attributes.position, colours = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i++) { coat(c, p.getX(i), p.getY(i), p.getZ(i)); colours[i * 3] = c.r; colours[i * 3 + 1] = c.g; colours[i * 3 + 2] = c.b; }
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  return geometry;
}

/*
 * A four-legged or two-legged animal or creature with a skin, a face, a coat and a walk. Sizes are in metres and every
 * one can be given, so any beast can be made; the presets are only starting shapes.
 */
const CREATURES = {
  elephant: { length: 3.6, height: 3.0, girth: 1.05, leg: 0.34, neck: 0.5, head: 0.66, trunk: 2.0, ears: 1.0, tusks: 1, tail: 1.1, coat: '#8a8580', belly: '#77716c' },
  giraffe: { length: 2.3, height: 3.4, girth: 0.6, leg: 0.16, neck: 2.3, head: 0.34, ears: 0.18, horns: 0.25, tail: 1.2, coat: '#e0b56a', spots: '#8a4f24' },
  lion: { length: 2.0, height: 1.15, girth: 0.46, leg: 0.17, neck: 0.45, head: 0.34, ears: 0.14, mane: 1, tail: 1.1, coat: '#c99a58', belly: '#e6cf9e' },
  tiger: { length: 2.1, height: 1.1, girth: 0.44, leg: 0.17, neck: 0.45, head: 0.33, ears: 0.14, tail: 1.1, coat: '#d97a26', belly: '#f1e2c6', stripes: '#241712' },
  zebra: { length: 2.1, height: 1.45, girth: 0.46, leg: 0.11, neck: 0.85, head: 0.32, ears: 0.2, tail: 0.8, coat: '#eeeae2', stripes: '#181514', mane: 0.3 },
  horse: { length: 2.2, height: 1.6, girth: 0.48, leg: 0.12, neck: 0.95, head: 0.34, ears: 0.18, tail: 1.0, coat: '#7a4a2a', mane: 0.4 },
  deer: { length: 1.5, height: 1.2, girth: 0.3, leg: 0.07, neck: 0.7, head: 0.22, ears: 0.18, horns: 0.6, tail: 0.25, coat: '#a9713f', belly: '#e2cda8' },
  dog: { length: 1.0, height: 0.6, girth: 0.2, leg: 0.07, neck: 0.25, head: 0.18, ears: 0.14, tail: 0.45, coat: '#b08355', belly: '#e5d3b4' },
  bear: { length: 1.9, height: 1.2, girth: 0.62, leg: 0.24, neck: 0.35, head: 0.38, ears: 0.13, tail: 0.15, coat: '#4f3422' },
  panda: { length: 1.4, height: 0.95, girth: 0.52, leg: 0.2, neck: 0.25, head: 0.36, ears: 0.14, tail: 0.15, coat: '#f1eee8', dark: '#161514' },
  monkey: { length: 0.8, height: 0.7, girth: 0.17, leg: 0.06, neck: 0.15, head: 0.16, ears: 0.08, tail: 0.9, coat: '#5d4532', belly: '#bd9f7d' },
  crocodile: { length: 3.2, height: 0.55, girth: 0.34, leg: 0.11, neck: 0.3, head: 0.34, ears: 0, tail: 2.2, coat: '#4d5a32', belly: '#a7a878' },
};
function creature(THREE, spec) {
  const s = Object.assign({}, CREATURES.horse, typeof spec === 'string' ? CREATURES[spec] : Object.assign({}, CREATURES[spec && spec.kind], spec));
  const group = new THREE.Group(), noise = valueNoise(s.seed || 11), coatColour = new THREE.Color(s.coat), belly = new THREE.Color(s.belly || s.coat);
  const mark = s.stripes || s.spots ? new THREE.Color(s.stripes || s.spots) : null;
  const legLength = Math.max(0.12, s.height - s.girth * 1.45), body = legLength + s.girth * 0.85, half = s.length / 2;
  const coat = (c, x, y, z) => {
    c.copy(coatColour).lerp(belly, Math.min(1, Math.max(0, (body - y) / (s.girth || 1) - 0.15)));
    if (s.stripes && Math.sin(x * 16 / Math.max(0.5, s.length / 2) + noise(y * 3, z * 3) * 7) > 0.55) c.copy(mark);
    if (s.spots && noise(x * 5 + z * 4.3, y * 5.2, 3) > 0.47) c.copy(mark);
    c.multiplyScalar(0.86 + noise(x * 9, (y + z) * 9, 4) * 0.3);
  };
  const skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: s.roughness === undefined ? 0.92 : s.roughness });
  const solid = (colour, rough) => new THREE.MeshStandardMaterial({ color: colour, roughness: rough === undefined ? 0.8 : rough });
  const part = (name, geometry, material, parent, painted) => { if (painted !== false && material === skin) paint(THREE, geometry, coat); const mesh = new THREE.Mesh(geometry, material); mesh.name = name; mesh.castShadow = mesh.receiveShadow = true; (parent || group).add(mesh); return mesh; };
  const g = s.girth;
  part('body', loft(THREE, [[-half, body + g * 0.1, 0], [-half * 0.55, body + g * 0.14, 0], [0, body - g * 0.04, 0], [half * 0.5, body + g * 0.12, 0], [half * 0.82, body + g * 0.18, 0]], [g * 0.62, g * 0.98, g * 0.9, g * 0.96, g * 0.6], 24, 1.06), skin);
  const headHigh = body + g * 0.45 + s.neck * 0.72, headOut = half * 0.82 + s.neck * 0.62;
  const neck = new THREE.Group(); neck.position.set(half * 0.66, body + g * 0.18, 0); group.add(neck);
  const to = (x, y, z) => [x - neck.position.x, y - neck.position.y, z || 0];
  const neckGeometry = loft(THREE, [to(half * 0.55, body + g * 0.12), to(half * 0.82 + s.neck * 0.28, body + g * 0.3 + s.neck * 0.38), to(headOut, headHigh)], [g * 0.66, Math.max(s.head * 0.62, g * 0.34), s.head * 0.58], 18);
  paint(THREE, neckGeometry, (c, x, y, z) => coat(c, x + neck.position.x, y + neck.position.y, z)); part('neck', neckGeometry, skin, neck, false);
  const h = s.head, head = new THREE.Group(); head.position.set(headOut - neck.position.x, headHigh - neck.position.y, 0); neck.add(head);
  const headGeometry = loft(THREE, [[-h * 0.6, h * 0.1, 0], [0, h * 0.16, 0], [h * 0.55, -h * 0.08, 0], [h * (s.trunk ? 0.8 : 1.25), -h * 0.32, 0]], [h * 0.62, h * 0.76, h * 0.45, h * (s.trunk ? 0.34 : 0.24)], 20);
  paint(THREE, headGeometry, (c, x, y, z) => coat(c, x + headOut, y + headHigh, z)); part('head', headGeometry, skin, head, false);
  for (const side of [-1, 1]) {
    part('eye', new THREE.SphereGeometry(h * 0.1, 14, 12), solid('#fdfbf5', 0.25), head).position.set(h * 0.42, h * 0.24, side * h * 0.56);
    part('pupil', new THREE.SphereGeometry(h * 0.065, 12, 10), solid(s.eyes || '#1b110b', 0.08), head).position.set(h * 0.48, h * 0.24, side * h * 0.61);
    if (s.ears) {
      const big = s.trunk ? h * 1.15 * s.ears : s.ears;
      const ear = part('ear', new THREE.SphereGeometry(big, 20, 14), solid(s.dark || s.coat), head); ear.scale.set(s.trunk ? 0.16 : 0.35, 1, s.trunk ? 0.85 : 0.7);
      ear.position.set(s.trunk ? -h * 0.3 : -h * 0.12, s.trunk ? h * 0.1 : h * 0.75, side * h * (s.trunk ? 1.0 : 0.5)); ear.rotation.set(side * (s.trunk ? 0.12 : 0.3), side * (s.trunk ? -0.5 : 0), 0);
    }
    if (s.dark) part('patch', new THREE.SphereGeometry(h * 0.2, 14, 12), solid(s.dark), head).position.set(h * 0.34, h * 0.22, side * h * 0.52);
    if (s.tusks) part('tusk', loft(THREE, [[h * 0.6, -h * 0.4, side * h * 0.34], [h * 1.3, -h * 0.95, side * h * 0.42], [h * 1.9, -h * 0.75, side * h * 0.4]], [h * 0.11, h * 0.08, h * 0.02], 10), solid('#efe6d0', 0.35), head);
    if (s.horns) part('horn', loft(THREE, [[-h * 0.1, h * 0.7, side * h * 0.25], [-h * 0.3, h * 0.7 + s.horns * 0.6, side * h * 0.45], [-h * 0.1, h * 0.7 + s.horns, side * h * 0.75]], [h * 0.12, h * 0.08, h * 0.04], 8), solid('#6b4a2c', 0.6), head);
  }
  part('nose', new THREE.SphereGeometry(h * 0.16, 14, 12), solid(s.nose || '#2a1d18', 0.4), head).position.set(h * (s.trunk ? 0.85 : 1.34), -h * 0.3, 0);
  const trunk = [];
  if (s.trunk) {
    let holder = head, piece = s.trunk / 4;
    for (let i = 0; i < 4; i++) {
      const link = new THREE.Group(); link.position.set(i ? 0 : h * 0.72, i ? -piece : -h * 0.3, 0); holder.add(link); holder = link; trunk.push(link);
      const shape = loft(THREE, [[0, piece * 0.08, 0], [piece * 0.06, -piece * 0.5, 0], [0, -piece * 1.06, 0]], [h * (0.3 - i * 0.055), h * (0.27 - i * 0.055), h * (0.245 - i * 0.055)], 14);
      part('trunk', paint(THREE, shape, (c, x, y, z) => coat(c, x + headOut, y + headHigh - i * piece, z)), skin, link, false);
    }
  }
  if (s.mane) {
    const rand = seeded(5), hair = solid(s.maneColour || (s.mane >= 1 ? '#6d3f1d' : '#2b1c12'), 0.95), tuft = new THREE.ConeGeometry(h * 0.11, h * 0.7 * Math.max(0.5, s.mane), 6);
    const many = new THREE.InstancedMesh(tuft, hair, s.mane >= 1 ? 620 : 90), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1);
    for (let i = 0; i < many.count; i++) {
      let p, way;
      if (s.mane >= 1) { const a = rand() * Math.PI * 2, back = rand(); way = new THREE.Vector3(-0.35 - back * 0.5, Math.sin(a), Math.cos(a)).normalize(); p = new THREE.Vector3(-h * 0.25 - back * h * 0.7, h * 0.02 + Math.sin(a) * h * 0.78, Math.cos(a) * h * 0.74); }
      else { const t = i / many.count; p = new THREE.Vector3(-h * 0.3 - t * s.neck * 0.62, h * 0.66 - t * s.neck * 0.66, (rand() - 0.5) * h * 0.16); way = new THREE.Vector3(-0.6, 0.8, 0).normalize(); }
      many.setMatrixAt(i, m.compose(p, q.setFromUnitVectors(up, way), one));
    }
    many.castShadow = true; many.name = 'mane'; head.add(many);
  }
  const legs = [];
  for (const [front, side] of [[1, -1], [1, 1], [-1, -1], [-1, 1]]) {
    const hip = new THREE.Group(); hip.position.set(front * half * 0.62, body - g * 0.2, side * g * 0.55); group.add(hip);
    const upper = (body - g * 0.2) * 0.52, lower = body - g * 0.2 - upper, r = s.leg, bend = front > 0 ? 0.04 : -0.14;
    const top = loft(THREE, [[0, r, 0], [bend * upper * 0.5, -upper * 0.45, 0], [bend * upper, -upper * 1.04, 0]], [r * 1.9, r * 1.2, r * 0.82], 14);
    part('thigh', paint(THREE, top, (c, x, y, z) => { coat(c, x + hip.position.x, y + hip.position.y, z + hip.position.z); if (s.dark) c.set(s.dark); }), skin, hip, false);
    const knee = new THREE.Group(); knee.position.set(bend * upper, -upper, 0); hip.add(knee);
    const joint = new THREE.SphereGeometry(r * 0.9, 14, 10);
    part('knee', paint(THREE, joint, (c, x, y, z) => { coat(c, x + hip.position.x, y + lower, z + hip.position.z); if (s.dark) c.set(s.dark); }), skin, knee, false);
    const bottom = loft(THREE, [[0, r * 0.4, 0], [-bend * lower * 0.3, -lower * 0.5, 0], [-bend * lower * 0.7, -lower + r * 0.5, 0]], [r * 0.85, r * 0.66, r * (s.trunk ? 0.95 : 0.62)], 12);
    part('shin', paint(THREE, bottom, (c, x, y, z) => { coat(c, x + hip.position.x, y + lower, z + hip.position.z); if (s.dark) c.set(s.dark); }), skin, knee, false);
    const foot = part('foot', new THREE.SphereGeometry(r * (s.trunk ? 1.05 : 0.95), 16, 10), solid(s.dark || s.feet || '#3b2c20', 0.7), knee); foot.scale.set(1.25, 0.55, 1); foot.position.set(-bend * lower * 0.7 + r * 0.2, -lower + r * 0.5, 0);
    legs.push({ hip, knee, phase: front > 0 ? (side < 0 ? 0 : 0.5) : (side < 0 ? 0.75 : 0.25), front });
  }
  const tail = [];
  let holder = group, piece = (s.tail || 0.1) / 3;
  for (let i = 0; i < 3 && s.tail; i++) {
    const link = new THREE.Group(); link.position.set(i ? -piece : -half * 0.96, i ? -piece * 0.45 : body + g * 0.18, 0); holder.add(link); holder = link; tail.push(link);
    const thick = s.tail > s.length * 0.55 ? g * 0.34 : Math.max(0.02, s.leg * 0.42);
    const shape = loft(THREE, [[0, 0, 0], [-piece * 0.55, -piece * 0.2, 0], [-piece * 1.04, -piece * 0.46, 0]], [thick * (1 - i * 0.26), thick * (0.86 - i * 0.26), thick * (0.74 - i * 0.26)], 10);
    part('tail', paint(THREE, shape, (c, x, y, z) => coat(c, x - half - i * piece, y + body, z)), skin, link, false);
  }
  if (tail.length && (s.mane || s.kind === 'elephant')) part('tuft', new THREE.SphereGeometry(Math.max(0.05, s.leg * 0.55), 10, 8), solid('#2b1c12', 0.95), tail[2]).position.set(-piece, -piece * 0.5, 0);
  group.userData.spec = s;
  const phase = seeded(s.seed || 3)() * 6;
  /** pose(time, speed): breathing, looking and tail at rest; a four-beat walk when speed (metres a second) is above 0. The front is +x. */
  group.userData.pose = (time, speed) => {
    const v = speed || 0, stride = Math.max(0.4, (s.height || 1) * 0.9), cycle = v ? time * v / stride : 0, t = time + phase;
    legs.forEach((leg) => {
      const a = (cycle + leg.phase) * Math.PI * 2, amount = v ? 0.36 : 0;
      leg.hip.rotation.z = Math.sin(a) * amount;
      leg.knee.rotation.z = -Math.max(0, Math.cos(a)) * amount * (leg.front > 0 ? 1.5 : -1.1);
    });
    group.children[0].position.y = Math.sin(t * 1.7) * s.girth * 0.012 + (v ? Math.abs(Math.sin(cycle * Math.PI * 4)) * s.height * 0.012 : 0);
    neck.rotation.z = Math.sin(t * 0.53) * 0.07 + (v ? Math.sin(cycle * Math.PI * 4) * 0.03 : 0);
    head.rotation.y = Math.sin(t * 0.37) * 0.28; head.rotation.z = Math.sin(t * 0.71) * 0.06;
    tail.forEach((link, i) => { link.rotation.y = Math.sin(t * 1.9 - i * 0.8) * 0.32; });
    trunk.forEach((link, i) => { link.rotation.z = Math.sin(t * 0.9 - i * 0.7) * 0.16 + i * 0.12; });
  };
  group.userData.pose(0, 0);
  return group;
}

/**
 * A lit outdoor world filling an element. options: { time: 'dawn'|'day'|'golden'|'dusk'|'night'|'overcast', seed, fog,
 * cloud, bloom, vignette, grain, saturation, fov, size, preserve }.
 */
function openWorld(THREE, element, options) {
  const o = options || {};
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: Boolean(o.preserve), powerPreference: 'high-performance' }); }
  catch (error) { const note = document.createElement('p'); note.textContent = o.message || 'This device cannot show 3D.'; element.append(note); return null; }
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(o.fov || 45, 16 / 9, 0.3, 4000), rand = seeded(o.seed || 21), noise = valueNoise(o.seed || 21), waiting = [];
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.cssText = 'display:block;width:100%;height:100%;touch-action:none';
  element.append(renderer.domElement);
  const skyUniforms = { top: { value: new THREE.Color() }, low: { value: new THREE.Color() }, sunColour: { value: new THREE.Color() }, sunWay: { value: new THREE.Vector3(0, 1, 0) }, time: { value: 0 }, cloud: { value: o.cloud === undefined ? 0.5 : o.cloud }, stars: { value: 0 } };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 20), new THREE.ShaderMaterial({ uniforms: skyUniforms, vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT, side: THREE.BackSide, depthWrite: false }));
  sky.frustumCulled = false; scene.add(sky);
  const sun = new THREE.DirectionalLight(0xffffff, 3), ambient = new THREE.HemisphereLight(0xffffff, 0x404030, 1);
  sun.castShadow = true; const shadowSize = navigator.hardwareConcurrency > 4 ? 2048 : 1024; sun.shadow.mapSize.set(shadowSize, shadowSize);
  const reach = o.size ? o.size / 4 : 45; Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 8 }); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target, ambient);
  scene.fog = new THREE.FogExp2(0xbfd0e0, o.fog === undefined ? 0.006 : o.fog);
  const waters = [];
  const finish = { exposure: 1, bloom: o.bloom === undefined ? 1 : o.bloom, vignette: o.vignette === undefined ? 0.85 : o.vignette, grain: o.grain === undefined ? 0.035 : o.grain, saturation: o.saturation === undefined ? 1.08 : o.saturation, fade: 1 };
  const film = { picture: { value: null }, time: { value: 0 } }; Object.keys(finish).forEach((key) => { film[key] = { value: finish[key] }; });
  const screen = new THREE.Scene(), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  screen.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: film, vertexShader: 'varying vec2 uv0; void main(){ uv0 = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: FILM_FRAGMENT, depthTest: false, toneMapped: false })));
  let target = null, ratio = Math.min(window.devicePixelRatio || 1, o.maxRatio || 1.5), slow = 0;
  const size = (width, height) => {
    const w = width || element.clientWidth || 640, h = height || element.clientHeight || Math.round(w * 9 / 16);
    const r = width ? 1 : ratio; renderer.setPixelRatio(r); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    if (target) target.dispose();
    target = new THREE.WebGLRenderTarget(Math.round(w * r), Math.round(h * r), { type: THREE.HalfFloatType, samples: 4, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    film.picture.value = target.texture;
  };
  const world = {
    scene, camera, renderer, sun, finish, noise, random: rand, canvas: renderer.domElement,
    setTime(name) {
      const t = TIMES[name] || TIMES.golden, way = new THREE.Vector3(-0.55, t.height, -0.62).normalize();
      skyUniforms.top.value.set(t.top); skyUniforms.low.value.set(t.low); skyUniforms.sunColour.value.set(t.sun); skyUniforms.sunWay.value.copy(way); skyUniforms.stars.value = name === 'night' ? 1 : 0;
      sun.color.set(t.sun); sun.intensity = t.power; ambient.color.set(t.low); ambient.groundColor.set('#4a3c2a'); ambient.intensity = t.fill; scene.fog.color.set(t.fog); finish.exposure = t.exposure;
      world.sunWay = way;
      waters.forEach((u) => { u.skyLow.value.set(t.low); u.skyTop.value.set(t.top); u.sunColour.value.set(t.sun); u.sunWay.value.copy(way); u.fogColour.value.set(t.fog); });
    },
    /** Rolling ground. options: { size, height, segments, level: [{x,z,radius,y}], colours: {low, mid, high, rock}, material (a photographed one, for example surface(THREE, 'forest') from xroga-assets.js) }. Gives { mesh, heightAt(x,z) }. */
    terrain(more) {
      const m = Object.assign({ size: o.size || 240, height: 9, segments: 220, level: [] }, more), colours = Object.assign({ low: '#8c7a4b', mid: '#4f7a2e', high: '#7a8a46', rock: '#6f665c' }, m.colours);
      const heightAt = (x, z) => {
        let y = (noise(x * 0.018, z * 0.018, 5) - 0.42) * m.height * 2;
        m.level.forEach((p) => { const d = Math.hypot(x - p.x, z - p.z), k = Math.min(1, Math.max(0, (p.radius * 1.8 - d) / (p.radius * 0.8))); y += ((p.y || 0) - y) * k * k * (3 - 2 * k); });
        return y;
      };
      const geometry = new THREE.PlaneGeometry(m.size, m.size, m.segments, m.segments); geometry.rotateX(-Math.PI / 2);
      const p = geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, heightAt(p.getX(i), p.getZ(i)));
      geometry.computeVertexNormals();
      const normal = geometry.attributes.normal, low = new THREE.Color(colours.low), mid = new THREE.Color(colours.mid), high = new THREE.Color(colours.high), rock = new THREE.Color(colours.rock), c = new THREE.Color();
      let i = 0;
      if (m.material) { const uv = geometry.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * m.size / 4, uv.getY(k) * m.size / 4); }
      paint(THREE, geometry, (out, x, y, z) => {
        const up = normal.getY(i++), patch = noise(x * 0.07 + 40, z * 0.07, 4);
        out.copy(low).lerp(mid, Math.min(1, Math.max(0, (patch - 0.34) * 4))).lerp(high, Math.min(1, Math.max(0, y / (m.height || 1) - 0.1)));
        out.lerp(c.copy(rock), Math.min(1, Math.max(0, (0.9 - up) * 7))); out.multiplyScalar(0.8 + noise(x * 0.9, z * 0.9, 3) * 0.42);
      });
      if (m.material) { m.material.vertexColors = false; }
      const mesh = new THREE.Mesh(geometry, m.material || new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97 })); mesh.receiveShadow = true; mesh.name = 'ground'; scene.add(mesh);
      return { mesh, heightAt, size: m.size };
    },
    /** Moving water that mirrors the sky. options: { level, size, x, z, radius, deep, shallow, swell, clear }. */
    water(more) {
      const m = Object.assign({ level: 0, size: o.size || 240, deep: '#0b3a4a', shallow: '#2f8f94', swell: 0.06, clear: 0.72 }, more);
      const geometry = m.radius ? new THREE.CircleGeometry(m.radius, 72) : new THREE.PlaneGeometry(m.size, m.size, 160, 160); geometry.rotateX(-Math.PI / 2);
      const uniforms = { time: skyUniforms.time, swell: { value: m.swell }, clear: { value: m.clear }, deep: { value: new THREE.Color(m.deep) }, shallow: { value: new THREE.Color(m.shallow) }, sunColour: { value: skyUniforms.sunColour.value.clone() }, sunWay: { value: skyUniforms.sunWay.value.clone() }, skyLow: { value: skyUniforms.low.value.clone() }, skyTop: { value: skyUniforms.top.value.clone() }, fogColour: { value: scene.fog.color.clone() }, fogDensity: { value: scene.fog.density } };
      const mesh = new THREE.Mesh(geometry, new THREE.ShaderMaterial({ uniforms, vertexShader: WATER_VERTEX, fragmentShader: WATER_FRAGMENT, transparent: true }));
      mesh.position.set(m.x || 0, m.level, m.z || 0); mesh.name = 'water'; scene.add(mesh); waters.push(uniforms); return mesh;
    },
    /** Many plants or stones at once. kind: grass, tree, pine, palm, bush, rock, flower. options: { count, on: terrain, x, z, radius, avoid: [{x,z,radius}], minY, scale, colour }. */
    plant(kind, more) {
      const m = Object.assign({ count: kind === 'grass' ? 9000 : kind === 'flower' ? 700 : 90, x: 0, z: 0, radius: ((more && more.on && more.on.size) || o.size || 160) * 0.45, avoid: [], scale: 1 }, more);
      const sway = (material, much) => { material.onBeforeCompile = (shader) => { shader.uniforms.time = skyUniforms.time; shader.vertexShader = 'uniform float time;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vec3 root = vec3(instanceMatrix[3]); float bend = max(position.y, 0.0) * ' + much.toFixed(3) + '; transformed.x += sin(time * 1.6 + root.x * 0.3 + root.z * 0.2) * bend; transformed.z += cos(time * 1.3 + root.z * 0.3) * bend * 0.7;'); }; return material; };
      const leaf = (colour, much) => sway(new THREE.MeshStandardMaterial({ color: colour, roughness: 0.9, side: THREE.DoubleSide }), much);
      const bark = new THREE.MeshStandardMaterial({ color: '#5b4330', roughness: 1 });
      const lumpy = (radius, x, y, z, squash) => { const g = new THREE.IcosahedronGeometry(radius, 3), p = g.attributes.position, v = new THREE.Vector3(); for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); v.multiplyScalar(0.72 + noise(v.x * 2.4 + x, v.z * 2.4 + v.y * 1.7, 3) * 0.62); p.setXYZ(i, v.x + x, v.y * (squash || 1) + y, v.z + z); } g.computeVertexNormals(); return g; };
      let parts;
      if (kind === 'grass') {
        const blades = new THREE.PlaneGeometry(0.07, 0.55, 1, 3), p = blades.attributes.position; for (let i = 0; i < p.count; i++) { const t = (p.getY(i) + 0.275) / 0.55; p.setXYZ(i, p.getX(i) * (1 - t * 0.9), t * 0.55, t * t * 0.16); } blades.computeVertexNormals();
        parts = [[blades, leaf(m.colour || '#6d9a35', 0.28)]];
      } else if (kind === 'tree') {
        parts = [[loft(THREE, [[0, 0, 0], [0.08, 1.4, 0.03], [-0.05, 2.7, 0]], [0.28, 0.18, 0.11], 10), bark], [lumpy(1.35, 0, 3.4, 0, 0.82), leaf(m.colour || '#3f6b2a', 0.012)], [lumpy(0.9, 0.85, 2.9, 0.4, 0.8), leaf(m.colour || '#4c7a30', 0.014)], [lumpy(0.85, -0.8, 3.0, -0.35, 0.8), leaf(m.colour || '#35602a', 0.014)]];
      } else if (kind === 'pine') {
        parts = [[loft(THREE, [[0, 0, 0], [0, 2, 0], [0, 4, 0]], [0.22, 0.13, 0.05], 8), bark]].concat([0, 1, 2, 3].map((i) => { const cone = new THREE.ConeGeometry(1.35 - i * 0.27, 1.5 - i * 0.14, 11, 3); cone.translate(0, 1.6 + i * 0.85, 0); return [cone, leaf(m.colour || '#24492c', 0.01)]; }));
      } else if (kind === 'palm') {
        const trunkPath = [[0, 0, 0], [0.35, 1.8, 0], [0.9, 3.6, 0]], fronds = [];
        for (let i = 0; i < 9; i++) { const frond = new THREE.PlaneGeometry(2.4, 0.6, 12, 1), p = frond.attributes.position; for (let k = 0; k < p.count; k++) { const t = (p.getX(k) + 1.2) / 2.4; p.setXYZ(k, t * 2.4, Math.sin(t * 2.6) * 0.55 - t * t * 0.9 - Math.abs(p.getY(k)) * 0.4, p.getY(k) * Math.sin(Math.PI * Math.min(0.97, t + 0.05)) * (k % 2 ? 1 : 0.55)); } frond.rotateY((i / 9) * Math.PI * 2); frond.translate(0.9, 3.6, 0); frond.computeVertexNormals(); fronds.push([frond, leaf(m.colour || '#4a8a2f', 0.02)]); }
        parts = [[loft(THREE, trunkPath, [0.22, 0.14, 0.11], 9), bark]].concat(fronds);
      } else if (kind === 'bush') parts = [[lumpy(0.6, 0, 0.35, 0, 0.75), leaf(m.colour || '#47702d', 0.02)], [lumpy(0.4, 0.45, 0.25, 0.2, 0.8), leaf(m.colour || '#557f33', 0.02)]];
      else if (kind === 'flower') { const head = new THREE.IcosahedronGeometry(0.06, 1); head.translate(0, 0.36, 0); const stem = new THREE.CylinderGeometry(0.008, 0.008, 0.36, 4); stem.translate(0, 0.18, 0); parts = [[stem, leaf('#4f7a2e', 0.2)], [head, leaf(m.colour || '#f2c14e', 0.2)]]; }
      else parts = [[lumpy(0.7, 0, 0.25, 0, 0.62), new THREE.MeshStandardMaterial({ color: m.colour || '#7b746a', roughness: 0.95, flatShading: true })]];
      const places = [], matrix = new THREE.Matrix4(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), tint = new THREE.Color();
      for (let tried = 0; places.length < m.count && tried < m.count * 6; tried++) {
        const a = rand() * Math.PI * 2, d = Math.sqrt(rand()) * m.radius, x = m.x + Math.cos(a) * d, z = m.z + Math.sin(a) * d;
        if (m.avoid.some((p) => Math.hypot(x - p.x, z - p.z) < p.radius)) continue;
        const y = m.on ? m.on.heightAt(x, z) : 0; if (m.minY !== undefined && y < m.minY) continue;
        places.push([x, y, z, (0.65 + rand() * 0.75) * m.scale, rand() * Math.PI * 2, 0.8 + rand() * 0.4]);
      }
      const group = new THREE.Group(); group.name = kind;
      parts.forEach(([geometry, material]) => {
        const mesh = new THREE.InstancedMesh(geometry, material, places.length);
        places.forEach(([x, y, z, k, angle, shade], i) => { mesh.setMatrixAt(i, matrix.compose(new THREE.Vector3(x, y - 0.04, z), turn.setFromAxisAngle(up, angle), new THREE.Vector3(k, k, k))); mesh.setColorAt(i, tint.setScalar(shade)); });
        mesh.castShadow = kind !== 'grass' && kind !== 'flower'; mesh.receiveShadow = true; group.add(mesh);
      });
      scene.add(group); return group;
    },
    creature(spec, place) { const made = creature(THREE, spec); if (place) { made.position.set(place.x || 0, place.y === undefined ? (place.on ? place.on.heightAt(place.x || 0, place.z || 0) : 0) : place.y, place.z || 0); made.rotation.y = place.turn || 0; } scene.add(made); return made; },
    /** Drifting fireflies, dust, snow, rain, embers or leaves. options: { count, x, y, z, spread, height, size, colour }. */
    particles(kind, more) {
      const m = Object.assign({ count: kind === 'rain' ? 4000 : 700, x: 0, y: 0, z: 0, spread: 40, height: 14 }, more);
      const look = { fireflies: ['#d8ff7a', 0.16, 0.15], dust: ['#ffe2b0', 0.06, 0.1], snow: ['#ffffff', 0.12, -1.1], rain: ['#b9d4ee', 0.07, -14], embers: ['#ff8a3a', 0.11, 1.4], leaves: ['#d88a2b', 0.18, -0.7] }[kind] || ['#ffffff', 0.1, 0];
      const start = new Float32Array(m.count * 3); for (let i = 0; i < m.count; i++) { start[i * 3] = (rand() - 0.5) * m.spread; start[i * 3 + 1] = rand() * m.height; start[i * 3 + 2] = (rand() - 0.5) * m.spread; }
      const geometry = new THREE.BufferGeometry(); geometry.setAttribute('position', new THREE.BufferAttribute(start.slice(), 3));
      const dot = document.createElement('canvas'); dot.width = dot.height = 64; const d = dot.getContext('2d'), soft = d.createRadialGradient(32, 32, 0, 32, 32, 32); soft.addColorStop(0, '#fff'); soft.addColorStop(1, 'rgba(255,255,255,0)'); d.fillStyle = soft; d.fillRect(0, 0, 64, 64);
      const points = new THREE.Points(geometry, new THREE.PointsMaterial({ color: new THREE.Color(m.colour || look[0]).multiplyScalar(kind === 'fireflies' || kind === 'embers' ? 3 : 1), size: m.size || look[1], map: new THREE.CanvasTexture(dot), transparent: true, depthWrite: false }));
      points.position.set(m.x, m.y, m.z); points.frustumCulled = false; scene.add(points);
      waiting.push((time) => { const p = geometry.attributes.position.array; for (let i = 0; i < m.count; i++) { const k = i * 3, rise = (((start[k + 1] + time * look[2]) % m.height) + m.height) % m.height; p[k] = start[k] + Math.sin(time * 0.6 + i) * 0.4; p[k + 1] = rise; p[k + 2] = start[k + 2] + Math.cos(time * 0.5 + i * 1.7) * 0.4; } geometry.attributes.position.needsUpdate = true; });
      return points;
    },
    /**
     * A film camera. shots: [{ for: seconds, from: [x,y,z], to: [x,y,z], look: [x,y,z], lookTo: [x,y,z], fov, fovTo, shake }].
     * Gives { duration, at(time) }: at moves the camera and fades through black between shots, so any frame can be scrubbed.
     */
    shots(list) {
      const duration = list.reduce((sum, shot) => sum + shot.for, 0), a = new THREE.Vector3(), b = new THREE.Vector3();
      return { duration, at(time) {
        let t = Math.max(0, Math.min(duration - 0.001, time)), i = 0; while (t >= list[i].for) { t -= list[i].for; i++; }
        const shot = list[i], k = t / shot.for, e = k * k * (3 - 2 * k) * 0.7 + k * 0.3;
        camera.position.fromArray(shot.from).lerp(a.fromArray(shot.to || shot.from), e);
        b.fromArray(shot.look || [0, 1, 0]).lerp(a.fromArray(shot.lookTo || shot.look || [0, 1, 0]), e);
        const shake = shot.shake || 0.012; camera.position.x += (noise(time * 0.7, 3.1, 3) - 0.5) * shake * 4; camera.position.y += (noise(time * 0.9, 9.7, 3) - 0.5) * shake * 4;
        camera.lookAt(b); camera.fov = (shot.fov || o.fov || 45) + ((shot.fovTo || shot.fov || o.fov || 45) - (shot.fov || o.fov || 45)) * e; camera.updateProjectionMatrix();
        finish.fade = Math.min(1, t / 0.5 + (i ? 0 : 0.02), (shot.for - t) / 0.5);
        return i;
      } };
    },
    /** Draws the moment "time" (seconds): everything that moves follows it, so playing, scrubbing and saving agree. */
    render(time) {
      skyUniforms.time.value = time; film.time.value = time % 61; waiting.forEach((run) => run(time));
      sky.position.copy(camera.position);
      sun.target.position.set(camera.position.x, 0, camera.position.z).addScaledVector(camera.getWorldDirection(new THREE.Vector3()).setY(0), reach * 0.5);
      sun.position.copy(sun.target.position).addScaledVector(world.sunWay, reach * 3);
      Object.keys(finish).forEach((key) => { film[key].value = finish[key]; });
      renderer.setRenderTarget(target); renderer.render(scene, camera); renderer.setRenderTarget(null); renderer.render(screen, flat);
    },
    /** Runs each frame with (time, step). Gets lighter by itself on a slow device. Gives a function that stops it. */
    start(each) {
      let last = performance.now(), time = 0, asked = 0, gone = false;
      const tick = (now) => {
        if (gone) return; asked = requestAnimationFrame(tick);
        const step = Math.min(0.1, (now - last) / 1000); last = now; time += step;
        if (step > 0.04) { if (++slow > 40 && ratio > 0.7) { ratio *= 0.8; slow = 0; size(); } } else if (slow) slow--;
        if (each) each(time, step); world.render(time);
      };
      asked = requestAnimationFrame(tick);
      return () => { gone = true; cancelAnimationFrame(asked); };
    },
    /** A fixed picture size for saving a film, and size() with nothing to fit the page again. */
    size,
  };
  const watched = new ResizeObserver(() => size()); watched.observe(element);
  world.dispose = () => { watched.disconnect(); if (target) target.dispose(); renderer.dispose(); renderer.domElement.remove(); };
  size(); world.setTime(o.time || 'golden');
  return world;
}
`;

export const XROGA_WORLD = { body: WORLD, names: ['openWorld', 'creature', 'loft', 'paint', 'valueNoise', 'seeded'] };
