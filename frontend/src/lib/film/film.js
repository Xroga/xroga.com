/**
 * An original animated film from a description: a cast, places, shots, voices and music, played in the page and saved as
 * a video file, and the same bodies shown as a product to turn around. Every frame is drawn for its own moment, so a slow
 * device only takes longer. Xroga's own code; the app hands in three.js (3D) and mediabunny (saving).
 */
import { seeded, seedOf, noise2, rgbOf, shade, poseOf, placeOf, timeOf } from './scene.js';
import { makeSolid } from './solid.js';
import { flatBody, drawFlat } from './flat.js';
import { mixSound, loudnessOf } from './sound.js';
import { drawGraphics } from './graphics.js';
import { finishFrame, blurred } from './finish.js';
import { feelAt, gaze, handOf } from './acting.js';
import { changeVoice } from './voices.js';
import { pinSpots } from './hotspots.js';
import { JOINS, joinShots, subtitlesOf } from './joins.js';
import { bakeClips, writeSTL, trianglesOf, makeSprites } from './assets.js';

const LIGHT = {
  day: { sky: ['#4f9be8', '#d8eefc'], sun: '#fff3df', power: 2.6, angle: [4, 9, 6], fill: ['#cfe6ff', '#7a6a4a', 1.1] },
  dawn: { sky: ['#53629e', '#ffc7a3'], sun: '#ffc9a0', power: 2.0, angle: [-9, 2.5, 4], fill: ['#b9c4ff', '#6a5048', 0.9] },
  sunset: { sky: ['#3b3a7a', '#ff9a56'], sun: '#ff9d4d', power: 2.8, angle: [9, 2.4, 3], fill: ['#c3b4ff', '#8a5a48', 1.5] },
  night: { sky: ['#050a1f', '#1c2b55'], sun: '#a9c2ff', power: 1.1, angle: [-5, 8, 3], fill: ['#6f86c9', '#232a40', 1.4], near: 0.7, stars: true },
  overcast: { sky: ['#8593a3', '#c9d1d8'], sun: '#e8eef5', power: 1.2, angle: [2, 9, 4], fill: ['#dfe6ee', '#6c6a66', 1.6] },
  studio: { sky: ['#e9eaee', '#bfc2ca'], sun: '#ffffff', power: 2.0, angle: [5, 8, 7], fill: ['#ffffff', '#9a9aa4', 1.4] },
  cave: { sky: ['#07070b', '#171019'], sun: '#ffb26b', power: 1.6, angle: [1, 3, 2], fill: ['#6a5280', '#2a1c22', 1.2] },
};
const WEATHER = {
  rain: { many: 1400, fall: 11, drift: 1, colour: '#cfe4ff', size: 0.035, long: 7 },
  snow: { many: 900, fall: 0.9, drift: 0.5, colour: '#ffffff', size: 0.06 },
  leaves: { many: 160, fall: 0.6, drift: 1.1, colour: '#d98a32', size: 0.12 },
  petals: { many: 220, fall: 0.45, drift: 0.9, colour: '#ffc4d8', size: 0.09 },
  sparks: { many: 200, fall: -1.4, drift: 0.4, colour: '#ffb347', size: 0.05 },
  bubbles: { many: 220, fall: -0.7, drift: 0.2, colour: '#d6f4ff', size: 0.07 },
  fireflies: { many: 90, fall: 0.02, drift: 0.8, colour: '#e9ff7a', size: 0.08, blink: true },
  dust: { many: 300, fall: 0.05, drift: 0.3, colour: '#f3e2c0', size: 0.03 },
  stars: { many: 700, fall: 0, drift: 0, colour: '#ffffff', size: 0.08, blink: true },
};
const fail = (message) => { throw new Error(message); };
const sheet = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const ease = (t) => t * t * (3 - 2 * t);
const mix = (a, b, t) => a.map((v, i) => v + ((b[i] ?? v) - v) * t);

/** A line of words lasts this long when no recording says otherwise. */
const readFor = (text) => String(text).trim().split(/\s+/).length / 2.5 + 0.7;

/** What a set may hold, filled in. */
function setOf(film, name) {
  const set = (typeof name === 'object' ? name : film.sets?.[name]) || {};
  const light = LIGHT[set.light] || LIGHT.day;
  return { ...set, light, sky: typeof set.sky === 'string' ? [set.sky, set.sky] : set.sky || light.sky };
}
const castOf = (film, who) => (typeof who === 'object' ? who : film.cast?.[who]) || fail(`The film has no "${who}" in its cast.`);

/** Words that are wrong in a film before it is drawn: unknown names, shots with nothing to see. */
function checkFilm(film) {
  const problems = [];
  if (!film.shots?.length) problems.push('The film has no shots.');
  (film.shots || []).forEach((shot, i) => {
    const where = `Shot ${i + 1}`;
    if (typeof shot.set === 'string' && !film.sets?.[shot.set]) problems.push(`${where} uses the set "${shot.set}", which is not in sets.`);
    for (const actor of shot.actors || []) if (typeof actor.who === 'string' && !film.cast?.[actor.who]) problems.push(`${where} has "${actor.who}", who is not in the cast.`);
    for (const line of [].concat(shot.say || [])) if (!line.text && !line.audio) problems.push(`${where} has a line with neither text nor audio.`);
    if (!shot.actors?.length && !shot.title && !shot.set && !shot.graphics?.length) problems.push(`${where} has nothing to see: give it a set, actors, graphics or a title.`);
    for (const actor of shot.actors || []) for (const thing of actor.holds ? [].concat(actor.holds) : []) if (typeof (thing.what ?? thing) === 'string' && !film.cast?.[thing.what ?? thing]) problems.push(`${where}: "${actor.who}" holds "${thing.what ?? thing}", which is not in the cast.`);
  });
  for (const [name, model] of Object.entries(film.cast || {})) if (!(model.parts || []).length) problems.push(`"${name}" in the cast has no parts.`);
  return problems;
}

/** The loudness of the line being said by someone at a time of a shot, for the mouth. */
function mouthAt(lines, who, into) {
  for (const line of lines) {
    if (line.who !== who || into < line.at || into > line.at + line.seconds) continue;
    const k = into - line.at;
    return line.loud ? line.loud[Math.floor(k * 30)] || 0 : Math.abs(Math.sin(k * 11) * Math.sin(k * 4.3 + 1)) * 0.9;
  }
  return 0;
}

// ---- Three dimensions ----

function worldOf(THREE, film, set, width, height) {
  const scene = new THREE.Scene(), moving = [];
  const sky = sheet(4, 512), c = sky.getContext('2d'), g = c.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, set.sky[0]); g.addColorStop(0.75, set.sky[1]); c.fillStyle = g; c.fillRect(0, 0, 4, 512);
  const back = new THREE.CanvasTexture(sky); back.colorSpace = THREE.SRGBColorSpace; scene.background = back;
  if (set.fog !== false) scene.fog = new THREE.Fog(set.sky[1], set.fog?.near ?? 18, set.fog?.far ?? 90);
  const sun = new THREE.DirectionalLight(set.light.sun, set.light.power);
  sun.position.set(...set.light.angle);
  sun.castShadow = set.shadows !== false;
  sun.shadow.mapSize.set(2048, 2048);
  const reach = set.reach ?? 14;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: 80 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  sun.position.multiplyScalar(3);
  scene.add(sun, sun.target, new THREE.HemisphereLight(set.light.fill[0], set.light.fill[1], set.light.fill[2]));
  // A soft light from where the camera stands, so whoever faces away from the sun is still seen.
  const fill = new THREE.DirectionalLight('#fff1e4', set.light.near ?? 0.9);
  scene.add(fill, fill.target);
  for (const lamp of set.lamps || []) { const point = new THREE.PointLight(lamp.color || '#ffcf8a', lamp.power ?? 8, lamp.reach ?? 20); point.position.set(...lamp.at); scene.add(point); }

  const ground = set.ground === false || set.ground === undefined && set.space ? null : { color: '#6f9a4a', size: 140, bumps: 0, flat: 5, ...set.ground };
  const groundAt = (x, z) => {
    if (!ground || !ground.bumps) return 0;
    const far = Math.max(0, Math.min(1, (Math.hypot(x, z) - ground.flat) / (ground.flat + 4)));
    return (noise2(x * 0.09 + 11, z * 0.09 + 5) - 0.45) * ground.bumps * 2.4 * far + (noise2(x * 0.5, z * 0.5) - 0.5) * ground.bumps * 0.12 * far;
  };
  if (ground) {
    const geometry = new THREE.PlaneGeometry(ground.size, ground.size, 200, 200);
    geometry.rotateX(-Math.PI / 2);
    const p = geometry.attributes.position, colours = new Float32Array(p.count * 3), one = rgbOf(ground.color), two = rgbOf(ground.color2 || shade(ground.color, -0.22)), colour = new THREE.Color();
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      p.setY(i, groundAt(x, z));
      const t = noise2(x * 0.22, z * 0.22) * 0.75 + noise2(x * 1.7, z * 1.7) * 0.25, rgb = mix(one, two, t);
      colour.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace);
      colours.set([colour.r, colour.g, colour.b], i * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3));
    geometry.computeVertexNormals();
    const floor = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
    floor.receiveShadow = true; scene.add(floor);
  }
  if (set.water) {
    const water = { level: 0.05, color: '#2f86b8', size: 140, waves: 0.12, ...set.water };
    const geometry = new THREE.PlaneGeometry(water.size, water.size, 160, 160);
    geometry.rotateX(-Math.PI / 2);
    const surface = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: water.color, roughness: 0.12, metalness: 0.35, transparent: true, opacity: water.opacity ?? 0.86 }));
    surface.position.y = water.level; surface.receiveShadow = true; scene.add(surface);
    const p = geometry.attributes.position;
    moving.push((t) => {
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, (Math.sin(x * 0.8 + t * 1.6) + Math.sin(z * 1.1 + t * 1.1) + Math.sin((x + z) * 0.37 - t * 0.9)) * water.waves * 0.33); }
      p.needsUpdate = true; geometry.computeVertexNormals();
    });
  }
  // Things standing about: each model is built once and copied.
  const built = new Map();
  for (const thing of set.things || []) {
    const model = thing.use ? castOf(film, thing.use) : thing;
    if (!built.has(model)) built.set(model, makeSolid(THREE, model, { detail: model.detail || 56 }));
    const solid = built.get(model), random = seeded(seedOf(thing.seed ?? JSON.stringify(thing.scatter || thing.at || 0)));
    const places = thing.scatter
      ? Array.from({ length: thing.scatter.count || 12 }, () => { const inner = thing.scatter.inner ?? 4, outer = thing.scatter.radius ?? 22, far = Math.sqrt(random() * (outer * outer - inner * inner) + inner * inner), a = random() * Math.PI * 2, around = thing.scatter.around || [0, 0, 0]; return [around[0] + Math.sin(a) * far, null, around[2] + Math.cos(a) * far, random() * 360]; })
      : [[...(thing.at || [0, 0, 0]), thing.turn || 0]];
    for (const [x, y, z, turn] of places) {
      const copy = solid.object.clone(true), scale = Array.isArray(thing.scale) ? thing.scale[0] + random() * (thing.scale[1] - thing.scale[0]) : thing.scale || 1;
      copy.position.set(x, (y ?? 0) + (thing.float ? 0 : groundAt(x, z)) - (thing.float ? 0 : solid.body.bounds[1][0] * scale), z);
      copy.rotation.y = (turn * Math.PI) / 180; copy.scale.setScalar(scale); scene.add(copy);
      if (thing.sway) { const late = random() * 6; moving.push((t) => { copy.rotation.z = Math.sin(t * 1.2 + late) * 0.035 * (thing.sway === true ? 1 : thing.sway); }); }
    }
  }
  for (const kind of [].concat(set.weather || [], set.light.stars ? 'stars' : [])) {
    const look = WEATHER[kind];
    if (!look) continue;
    const random = seeded(seedOf(kind)), many = look.many, wide = kind === 'stars' ? 160 : 30, tall = kind === 'stars' ? 60 : 14, seeds = Array.from({ length: many }, () => [random(), random(), random(), random()]);
    const geometry = look.long ? new THREE.BufferGeometry() : new THREE.BufferGeometry(), points = new Float32Array(many * (look.long ? 6 : 3));
    geometry.setAttribute('position', new THREE.BufferAttribute(points, 3));
    const dot = sheet(32, 32), d = dot.getContext('2d'), soft = d.createRadialGradient(16, 16, 1, 16, 16, 15);
    soft.addColorStop(0, '#ffffff'); soft.addColorStop(1, 'rgba(255,255,255,0)'); d.fillStyle = soft; d.fillRect(0, 0, 32, 32);
    const material = look.long ? new THREE.LineBasicMaterial({ color: look.colour, transparent: true, opacity: 0.45 }) : new THREE.PointsMaterial({ color: look.colour, size: look.size * (kind === 'stars' ? 6 : 2), map: new THREE.CanvasTexture(dot), transparent: true, depthWrite: false, fog: kind !== 'stars' });
    const cloud = look.long ? new THREE.LineSegments(geometry, material) : new THREE.Points(geometry, material);
    cloud.frustumCulled = false; scene.add(cloud);
    moving.push((t) => {
      for (let i = 0; i < many; i++) {
        const [a, b, e, f] = seeds[i];
        const x = (a - 0.5) * wide + Math.sin(t * (0.3 + f) + f * 20) * look.drift, z = kind === 'stars' ? -40 - e * 60 : (e - 0.5) * wide;
        const y = kind === 'stars' ? 4 + b * tall : (((b * tall - t * look.fall * (0.7 + f * 0.6)) % tall) + tall) % tall;
        if (look.long) points.set([x, y, z, x + 0.04, y + look.size * look.long, z], i * 6); else points.set([x, y, z], i * 3);
      }
      geometry.attributes.position.needsUpdate = true;
      if (look.blink) material.opacity = 0.7 + 0.3 * Math.sin(t * 2.3);
    });
  }
  const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 500);
  return { scene, camera, moving, groundAt, floats: !ground || Boolean(set.water && set.water.level > 0.5), sun, fill };
}

/** Where the camera is and looks at a moment: given by the shot, or framing whoever is in it. */
function cameraAt(shot, into, seconds, places, THREE, camera) {
  const c = shot.camera || {}, t = c.ease === false ? into / seconds : ease(Math.min(1, into / seconds));
  const point = (v) => (typeof v === 'string' ? places.get(v)?.middle : v);
  let target, from;
  const everyone = [...places.values()];
  const centre = everyone.length ? everyone.reduce((a, p) => mix(a, p.middle, 1 / (everyone.indexOf(p) + 1)), everyone[0].middle) : [0, 1, 0];
  const size = everyone.length ? Math.max(...everyone.map((p) => p.height + Math.hypot(p.middle[0] - centre[0], p.middle[2] - centre[2]) * 2)) : 4;
  const look = point(c.look) || centre, lookTo = point(c.lookTo) || look;
  target = mix(look, lookTo, t);
  if (c.orbit) {
    const o = c.orbit, around = point(o.around) || centre, a = ((o.from ?? -40) + ((o.to ?? 40) - (o.from ?? -40)) * t) * (Math.PI / 180), r = o.radius ?? size * 2.2;
    from = [around[0] + Math.sin(a) * r, around[1] + (o.height ?? size * 0.3), around[2] + Math.cos(a) * r];
    target = c.look ? target : around;
  } else if (c.follow && places.get(c.follow)) {
    const who = places.get(c.follow), off = c.offset || [who.height * 1.6, who.height * 0.7, who.height * 2.4];
    target = point(c.look) || who.middle;
    from = [who.middle[0] + off[0], who.middle[1] + off[1], who.middle[2] + off[2]];
  } else if (c.from) {
    from = mix(point(c.from) || c.from, point(c.to) || c.to || c.from, t);
  } else {
    const away = Math.max(2.5, size * (2.1 - 0.3 * t));
    from = [target[0] + away * 0.45, target[1] + away * 0.22, target[2] + away];
  }
  if (c.shake) from = [from[0] + (noise2(into * 7, 1) - 0.5) * c.shake, from[1] + (noise2(into * 7, 9) - 0.5) * c.shake, from[2]];
  camera.position.set(...from);
  camera.fov = (c.fov ?? 40) + ((c.fovTo ?? c.fov ?? 40) - (c.fov ?? 40)) * t;
  camera.updateProjectionMatrix();
  camera.lookAt(new THREE.Vector3(...target));
  if (c.roll) camera.rotateZ((c.roll * Math.PI) / 180);
}

// ---- Two dimensions ----

function drawBackdrop(c, film, set, view, width, height, t) {
  const g = c.createLinearGradient(0, 0, 0, height);
  g.addColorStop(0, set.sky[0]); g.addColorStop(1, set.sky[1]); c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = g; c.fillRect(0, 0, width, height);
  const scale = width / view.width, toScreen = (x, y, depth = 1) => new DOMMatrix().translate(width / 2, height / 2).scale(scale, -scale).translate(-view.at[0] * depth, -view.at[1] * (0.6 + 0.4 * depth)).translate(x, y);
  if (set.light.stars) { const r = seeded(7); for (let i = 0; i < 240; i++) { c.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(t * 1.3 + i)); c.fillStyle = '#ffffff'; c.fillRect(r() * width, r() * height * 0.7, 1 + r() * 2, 1 + r() * 2); } c.globalAlpha = 1; }
  if (set.sun !== false && !set.space) { const at = set.sun?.at || [0.78, 0.22], radius = (set.sun?.size ?? 0.06) * width, glow = c.createRadialGradient(at[0] * width, at[1] * height, radius * 0.4, at[0] * width, at[1] * height, radius * 3); glow.addColorStop(0, set.sun?.color || (set.light.stars ? '#eef2ff' : '#fff1b8')); glow.addColorStop(0.3, set.sun?.color || (set.light.stars ? '#dfe6ff' : '#ffe28a')); glow.addColorStop(0.34, 'rgba(255,230,160,0.25)'); glow.addColorStop(1, 'rgba(255,230,160,0)'); c.fillStyle = glow; c.fillRect(0, 0, width, height); }
  if (set.clouds) { const r = seeded(31); c.fillStyle = set.cloudColor || 'rgba(255,255,255,0.82)'; for (let i = 0; i < (set.clouds === true ? 6 : set.clouds); i++) { const x = (((r() * 1.4 + t * 0.006 * (0.5 + r())) % 1.4) - 0.2) * width, y = r() * height * 0.38, w = width * (0.05 + r() * 0.08); c.beginPath(); for (let k = -2; k <= 2; k++) { const rr = w * (0.55 - Math.abs(k) * 0.12); c.moveTo(x + k * w * 0.45 + rr, y); c.arc(x + k * w * 0.45, y - (k % 2 ? rr * 0.15 : rr * 0.35), rr, 0, Math.PI * 2); } c.fill(); } }
  const layers = set.hills === false ? [] : set.hills || (set.ground === false ? [] : [{ color: shade(set.ground?.color || '#6f9a4a', 0.38), height: 0.28, depth: 0.25 }, { color: shade(set.ground?.color || '#6f9a4a', 0.16), height: 0.18, depth: 0.55 }]);
  const unit = view.width / 16, floor = set.ground?.level ?? 0;
  layers.forEach((hill, i) => {
    const depth = hill.depth ?? 0.4, m = toScreen(0, floor, depth), span = view.width * 2 + Math.abs(view.at[0]) * 2, left = view.at[0] * depth - span / 2;
    c.setTransform(m); c.beginPath(); c.moveTo(left, -view.width);
    for (let x = left; x <= left + span; x += unit / 4) c.lineTo(x, (hill.height ?? 0.2) * view.width * 0.5 * (hill.shape === 'city' ? 0.3 + Math.floor(noise2(Math.floor(x / unit) * 3.1 + i, 1) * 5) / 5 : 0.35 + noise2(x / (unit * 2.4) + i * 9, i) * 0.9));
    c.lineTo(left + span, -view.width); c.closePath(); c.fillStyle = hill.color; c.fill();
  });
  if (set.ground !== false && !set.space) {
    const m = toScreen(0, floor), far = view.width * 3 + Math.abs(view.at[0]);
    c.setTransform(m); c.fillStyle = set.ground?.color || '#6f9a4a'; c.fillRect(view.at[0] - far, -view.width, far * 2, view.width);
    c.fillStyle = set.ground?.color2 || shade(set.ground?.color || '#6f9a4a', -0.2); const r = seeded(5);
    for (let i = 0; i < 90; i++) { const x = (r() - 0.5) * far, y = -r() * view.width * 0.25; c.beginPath(); c.ellipse(x, y, unit * (0.1 + r() * 0.25), unit * 0.05, 0, 0, Math.PI * 2); c.fill(); }
  }
  c.setTransform(1, 0, 0, 1, 0, 0);
}
function drawWeather(c, set, width, height, t) {
  for (const kind of [].concat(set.weather || [])) {
    const look = WEATHER[kind];
    if (!look || kind === 'stars') continue;
    const random = seeded(seedOf(kind)), many = Math.round(look.many * 0.35), unit = height / 100;
    c.fillStyle = c.strokeStyle = look.colour;
    for (let i = 0; i < many; i++) {
      const a = random(), b = random(), e = random(), x = (((a * width + Math.sin(t * (0.3 + e) + e * 20) * look.drift * unit * 6) % width) + width) % width, y = (((b * height + t * look.fall * unit * 11 * (0.7 + e * 0.6)) % height) + height) % height;
      c.globalAlpha = look.blink ? 0.35 + 0.65 * Math.abs(Math.sin(t * 2 + i)) : 0.8;
      if (look.long) { c.lineWidth = unit * 0.14; c.beginPath(); c.moveTo(x, y); c.lineTo(x - unit * 0.25, y + unit * 2.4); c.stroke(); }
      else { c.beginPath(); c.arc(x, y, unit * look.size * (4 + e * 5), 0, Math.PI * 2); c.fill(); }
    }
    c.globalAlpha = 1;
  }
}

// ---- Words on the picture ----

function writeOver(c, shot, lines, into, seconds, width, height, look) {
  c.setTransform(1, 0, 0, 1, 0, 0);
  const font = look.font || 'system-ui, "Segoe UI", Arial, sans-serif';
  const wrap = (text, size, most) => { c.font = `700 ${size}px ${font}`; const words = String(text).split(/\s+/), rows = ['']; for (const word of words) { const next = rows[rows.length - 1] ? rows[rows.length - 1] + ' ' + word : word; if (c.measureText(next).width > most && rows[rows.length - 1]) rows.push(word); else rows[rows.length - 1] = next; } return rows; };
  const put = (rows, size, y, colour) => rows.forEach((row, i) => { c.font = `700 ${size}px ${font}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.direction = /[֐-ࣿ]/.test(row) ? 'rtl' : 'ltr'; c.lineJoin = 'round'; c.lineWidth = size * 0.2; c.strokeStyle = 'rgba(8,8,20,0.6)'; c.strokeText(row, width / 2, y + i * size * 1.2); c.fillStyle = colour; c.fillText(row, width / 2, y + i * size * 1.2); });
  const short = Math.min(width, height);
  if (shot.title) {
    const title = typeof shot.title === 'string' ? { text: shot.title } : shot.title, appear = ease(Math.max(0, Math.min(1, into / 0.8, (seconds - into) / 0.5)));
    const size = short * (title.size || 0.11), rows = wrap(title.text, size, width * 0.86), y = height * (title.place === 'bottom' ? 0.72 : title.place === 'top' ? 0.18 : 0.46) - (rows.length - 1) * size * 0.6;
    c.globalAlpha = appear; put(rows, size, y + (1 - appear) * size * 0.5, title.color || '#ffffff');
    if (title.sub) put(wrap(title.sub, size * 0.42, width * 0.8), size * 0.42, y + rows.length * size * 1.2 + size * 0.1, title.color || '#ffffff');
    c.globalAlpha = 1;
  }
  const said = shot.captions === false ? null : lines.find((line) => line.text && into >= line.at && into <= line.at + line.seconds);
  const text = said ? said.text : typeof shot.caption === 'string' ? shot.caption : '';
  if (text) { const size = short * 0.045, rows = wrap(text, size, width * 0.84); put(rows, size, height * 0.91 - (rows.length - 1) * size * 1.2, '#ffffff'); }
}

// ---- The film ----

/**
 * makeFilm({ stage, THREE, mediabunny, width, height, fps, style: '3d'|'2d', cast, sets, shots, music, autoplay })
 * Returns { canvas, ready, seconds, play(), pause(), seek(t), frame(t), save(name), check() }.
 */
function makeFilm(film) {
  const width = film.width || 1280, height = film.height || 720, fps = film.fps || 30, flat = film.style === '2d' || !film.THREE, THREE = film.THREE;
  if (!flat && !THREE.SkinnedMesh) fail('Give makeFilm the three.js module as THREE.');
  const canvas = sheet(width, height), c = canvas.getContext('2d', { alpha: false }), problems = checkFilm(film);
  if (problems.length) fail(problems.join(' '));
  let renderer = null, rows = film.shots, plan = null, sound = null, previous = null;
  const worlds = new Map(), solids = new Map(), flats = new Map(), pictures = new Map(), spare = {};
  if (!flat) {
    renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    renderer.setSize(width, height, false);
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = film.exposure ?? 1.05;
  }
  const worldFor = (shot) => { const key = shot.set ?? '·'; if (!worlds.has(key)) worlds.set(key, worldOf(THREE, film, setOf(film, shot.set), width, height)); return worlds.get(key); };
  const bodyFor = (i, k, who) => {
    const key = i + ':' + k, map = flat ? flats : solids;
    if (map.has(key)) return map.get(key);
    const model = castOf(film, who), made = flat ? flatBody(model) : makeSolid(THREE, model);
    map.set(key, made);
    return made;
  };

  const ready = (async () => {
    // Voices first: how long they take sets how long their shots are.
    const Context = window.AudioContext || window.webkitAudioContext, context = Context ? new Context() : null, heard = new Map();
    const load = async (src) => {
      if (!heard.has(src)) heard.set(src, (async () => { try { const data = await (await fetch(src)).arrayBuffer(), buffer = await context.decodeAudioData(data); return { samples: buffer.getChannelData(0), rate: buffer.sampleRate }; } catch { return null; } })());
      return heard.get(src);
    };
    const addresses = new Set(film.shots.flatMap((shot) => (shot.graphics || []).filter((g) => g.type === 'picture' && g.src).map((g) => g.src)));
    await Promise.all([...addresses].map((src) => new Promise((done) => { const image = new Image(); image.crossOrigin = 'anonymous'; image.onload = () => { pictures.set(src, image); done(); }; image.onerror = done; image.src = src; })));
    if (document.fonts?.ready) await document.fonts.ready;
    rows = await Promise.all(film.shots.map(async (shot) => {
      let at = 0.4;
      const lines = [];
      for (const line of [].concat(shot.say || [])) {
        const sample = changeVoice(line.audio && context ? await load(line.audio) : null, line.voice), seconds = sample ? sample.samples.length / sample.rate : readFor(line.text || '');
        const starts = line.at ?? at;
        lines.push({ ...line, at: starts, seconds, sample, loud: sample ? loudnessOf(sample.samples, sample.rate) : null });
        at = starts + seconds + 0.35;
      }
      return { ...shot, lines, seconds: Math.max(shot.seconds || 0, lines.length ? Math.max(...lines.map((l) => l.at + l.seconds)) + 0.5 : 0) || 4 };
    }));
    plan = timeOf(rows);
    const voices = [], effects = [], ambience = [];
    plan.rows.forEach(({ shot, start, seconds }) => {
      const set = setOf(film, shot.set);
      for (const line of shot.lines) if (line.sample) voices.push({ ...line.sample, at: start + line.at, volume: line.volume });
      for (const s of [].concat(shot.sounds || [])) effects.push({ name: s.name || s, at: start + (s.at || 0), volume: s.volume });
      for (const kind of [].concat(shot.ambience ?? set.ambience ?? [])) { const last = ambience[ambience.length - 1]; if (last && last.kind === kind && Math.abs(last.at + last.seconds - start) < 0.01) last.seconds += seconds; else ambience.push({ kind, at: start, seconds }); }
    });
    sound = { context, ...mixSound({ seconds: plan.seconds, music: film.music === false ? null : film.music || { mood: 'calm' }, ambience, effects, voices }) };
    api.seconds = plan.seconds;
    draw(0);
    return api;
  })();

  function drawShot(row, into, time) {
    const { shot, index, seconds } = row, set = setOf(film, shot.set), places = new Map();
    const actors = (shot.actors || []).map((actor, k) => {
      const made = bodyFor(index, k, actor.who), body = flat ? made : made.body, at = placeOf(actor, into, seconds), scale = actor.scale || 1;
      const doing = [].concat(actor.do || (at.speed > body.height * 1.6 ? 'run' : at.speed > 0.05 ? 'walk' : 'idle'));
      // A later action of the same actor: then: [{ at: seconds, do: 'sit' }].
      let now = doing, mood = actor.mood;
      for (const next of actor.then || []) if (into >= next.at) { if (next.do) now = [].concat(next.do); if (next.mood) mood = next.mood; }
      const moving = now.filter((word) => (word !== 'walk' && word !== 'run') || at.moving);
      const name = actor.name || (typeof actor.who === 'string' ? actor.who : 'actor' + k);
      const mouth = mouthAt(shot.lines, name, into);
      const pose = feelAt(body, poseOf(body, moving.length ? moving : ['idle'], time, { speed: at.speed / scale, travelled: at.travelled / scale, mouth, seed: seedOf(name), energy: actor.energy, keys: actor.keys }), mood, time, mouth);
      return { actor, made, body, at, pose, scale, name, k };
    });
    for (const a of actors) {
      if (!a.actor.lookAt) continue;
      const other = typeof a.actor.lookAt === 'string' ? actors.find((b) => b.name === a.actor.lookAt) : null;
      const to = other ? [other.at.at[0], other.at.at[1] + other.body.height * other.scale * 0.8, other.at.at[2]] : a.actor.lookAt;
      if (!Array.isArray(to)) continue;
      const dx = to[0] - a.at.at[0], dz = (to[2] || 0) - a.at.at[2], up = to[1] - a.at.at[1] - a.body.height * a.scale * 0.8;
      let yaw = 0;
      if (flat) a.toward = dx < 0 ? -1 : 1;
      else { yaw = Math.atan2(dx, dz) - (a.actor.face === 'camera' ? 0 : a.at.turn); yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw)); }
      gaze(a.body, a.pose, yaw, Math.atan2(up, Math.hypot(dx, flat ? 0 : dz) || 1));
    }
    const carried = (a) => [].concat(a.actor.holds || []).map((thing) => ({ name: thing.what ?? thing, joint: handOf(a.body, thing.by), offset: thing.offset, size: thing.scale || 1 }));
    if (flat) {
      const cam = shot.camera || {}, t = ease(Math.min(1, into / seconds));
      const spot = (a) => [a.at.at[0], a.at.at[1] + (a.body.height * a.scale) / 2];
      const followed = actors.find((a) => a.name === cam.follow), everyone = actors.length ? actors.map(spot) : [[0, 2]];
      const middle = followed ? spot(followed) : [everyone.reduce((s, p) => s + p[0], 0) / everyone.length, everyone.reduce((s, p) => s + p[1], 0) / everyone.length];
      const spread = actors.length ? Math.max(...actors.map((a) => Math.max(a.body.height * a.scale * 3.2, Math.abs(spot(a)[0] - middle[0]) * 2.6))) : 16;
      const from = cam.at || middle, to = cam.to || from, view = { at: [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t], width: (cam.width || spread) + ((cam.widthTo || (cam.width || spread) * (cam.width ? 1 : 0.9)) - (cam.width || spread)) * t };
      drawBackdrop(c, film, set, view, width, height, time);
      const scale = width / view.width, place = () => c.setTransform(new DOMMatrix().translate(width / 2, height / 2).scale(scale, -scale).translate(-view.at[0], -view.at[1]));
      const floor = set.ground?.level ?? 0;
      for (const [n, thing] of (set.things || []).entries()) {
        const model = thing.use ? castOf(film, thing.use) : thing, key = 'thing' + n + (thing.use || '');
        if (!flats.has(key)) flats.set(key, flatBody(model));
        const body = flats.get(key), random = seeded(seedOf(key)), size = Array.isArray(thing.scale) ? thing.scale[0] : thing.scale || 1;
        const spots = thing.scatter ? Array.from({ length: thing.scatter.count || 8 }, () => [(random() - 0.5) * 2 * (thing.scatter.radius ?? 20), floor, Array.isArray(thing.scale) ? thing.scale[0] + random() * (thing.scale[1] - thing.scale[0]) : size]) : [[thing.at?.[0] || 0, thing.at?.[1] ?? floor, size]];
        for (const [x, y, s] of spots) { place(); drawFlat(c, body, poseOf(body, thing.sway ? 'idle' : 'idle', time + x, {}), { x, y: y - (thing.float ? 0 : body.bounds[1][0] * s), scale: s, look: film.look }); }
      }
      for (const a of actors) {
        place();
        const x = a.at.at[0], y = a.at.at[1] + floor - (a.actor.float ? 0 : a.body.bounds[1][0] * a.scale);
        if (!a.actor.float && set.ground !== false && !set.space) { c.fillStyle = 'rgba(0,0,0,0.18)'; c.beginPath(); c.ellipse(x, floor, ((a.body.bounds[0][1] - a.body.bounds[0][0]) * a.scale) / 2.4, a.body.height * a.scale * 0.05, 0, 0, Math.PI * 2); c.fill(); }
        const facing = a.actor.face === 'left' ? -1 : a.actor.face === 'right' ? 1 : a.toward ?? (Math.sin(a.at.turn) < -0.05 ? -1 : 1);
        const held = carried(a).map((thing) => { const key = 'held' + thing.name; if (!flats.has(key)) flats.set(key, flatBody(castOf(film, thing.name))); return { ...thing, body: flats.get(key) }; });
        drawFlat(c, a.body, a.pose, { x, y, scale: a.scale, facing, look: film.look, held });
        places.set(a.name, { middle: spot(a), height: a.body.height * a.scale });
      }
      drawWeather(c, set, width, height, time);
    } else {
      const world = worldFor(shot);
      for (const run of world.moving) run(time);
      for (const [key, solid] of solids) solid.object.visible = key.startsWith(index + ':');
      for (const a of actors) {
        const object = a.made.object;
        if (object.parent !== world.scene) world.scene.add(object);
        const floats = a.actor.float ?? (world.floats || [].concat(a.actor.do || []).some((w) => w === 'fly' || w === 'swim' || w === 'hover' || w === 'glide'));
        const y = a.at.at[1] + (floats ? 0 : world.groundAt(a.at.at[0], a.at.at[2]) - a.body.bounds[1][0] * a.scale);
        object.position.set(a.at.at[0], y, a.at.at[2]);
        object.rotation.y = a.actor.face === 'camera' ? 0 : a.at.turn;
        object.scale.setScalar(a.scale);
        a.made.pose(a.pose);
        for (const [n, thing] of carried(a).entries()) {
          const key = `${index}:${a.k}:held${n}`;
          if (!solids.has(key)) { const prop = makeSolid(THREE, castOf(film, thing.name)); prop.object.scale.setScalar(thing.size); a.made.hold(prop.object, thing.joint, thing.offset); solids.set(key, prop); }
        }
        places.set(a.name, { middle: [a.at.at[0], y + ((a.body.bounds[1][0] + a.body.bounds[1][1]) / 2) * a.scale, a.at.at[2]], height: a.body.height * a.scale });
      }
      cameraAt(shot, into, seconds, places, THREE, world.camera);
      world.fill.position.copy(world.camera.position).y += 2;
      renderer.render(world.scene, world.camera);
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.drawImage(renderer.domElement, 0, 0, width, height);
    }
    finishFrame(c, { ...film.look, ...shot.look }, time, spare);
    drawGraphics(c, shot.graphics, into, seconds, width, height, { font: film.look?.font, pictures });
    writeOver(c, shot, shot.lines, into, seconds, width, height, film.look || {});
  }

  function draw(time) {
    if (!plan) return canvas;
    const row = plan.at(time), cut = row.shot.cut || (row.index ? 'cut' : 'black'), long = Math.min(0.7, row.seconds / 3);
    if (JOINS[cut] && row.index && row.into < long) {
      const before = plan.rows[row.index - 1];
      drawShot({ ...before, index: row.index - 1 }, before.seconds - 0.001, time);
      previous = previous || sheet(width, height);
      previous.getContext('2d').drawImage(canvas, 0, 0);
      drawShot(row, row.into, time);
      joinShots(c, previous, cut, row.into / long, canvas.width, canvas.height);
      return canvas;
    }
    drawShot(row, row.into, time);
    const dark = Math.max(cut === 'black' ? 1 - row.into / long : 0, plan.seconds - time < 0.8 ? 1 - (plan.seconds - time) / 0.8 : 0);
    if (dark > 0 && film.fade !== false && !(time === 0)) { c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = `rgba(0,0,0,${Math.min(1, dark)})`; c.fillRect(0, 0, width, height); }
    return canvas;
  }

  // ---- Playing ----
  let time = 0, playing = false, ticking = 0, source = null, began = 0, controls = null;
  const stopSound = () => { if (source) { try { source.stop(); } catch { /* already over */ } source = null; } };
  const buffer = () => { const b = sound.context.createBuffer(2, sound.left.length, sound.rate); b.copyToChannel(sound.left, 0); b.copyToChannel(sound.right, 1); return b; };
  let held = null;
  function pause() { playing = false; cancelAnimationFrame(ticking); stopSound(); controls?.show(); }
  async function play() {
    await ready;
    if (playing) return;
    if (time >= plan.seconds - 0.05) time = 0;
    playing = true;
    let clock = () => (performance.now() - began) / 1000;
    if (sound.context) {
      await sound.context.resume().catch(() => {});
      if (sound.context.state === 'running') {
        source = sound.context.createBufferSource(); source.buffer = held || (held = buffer()); source.connect(sound.context.destination); source.start(0, time);
        const start = sound.context.currentTime - time;
        clock = () => sound.context.currentTime - start;
      }
    }
    began = performance.now() - time * 1000;
    const step = () => {
      if (!playing) return;
      time = Math.min(plan.seconds, clock());
      draw(time); controls?.show();
      if (time >= plan.seconds) return pause();
      ticking = requestAnimationFrame(step);
    };
    controls?.show();
    ticking = requestAnimationFrame(step);
  }
  function seek(to) { const was = playing; pause(); time = Math.max(0, Math.min(plan ? plan.seconds : 0, to)); draw(time); controls?.show(); if (was) play(); }

  // ---- Saving ----
  async function save(name = 'film.mp4', { onShare, signal, download = true } = {}) {
    await ready;
    pause();
    const media = film.mediabunny, stop = () => { if (signal?.aborted) throw new DOMException('Stopped.', 'AbortError'); };
    let blob;
    if (media && typeof VideoEncoder !== 'undefined') {
      const videoCodec = (await media.getFirstEncodableVideoCodec(['avc', 'vp9', 'av1'], { width, height })) || fail('This browser cannot write video.');
      const mp4 = videoCodec === 'avc';
      const audioCodec = await media.getFirstEncodableAudioCodec(mp4 ? ['aac', 'opus'] : ['opus'], { numberOfChannels: 2, sampleRate: sound.rate });
      const output = new media.Output({ format: mp4 ? new media.Mp4OutputFormat({ fastStart: 'in-memory' }) : new media.WebMOutputFormat(), target: new media.BufferTarget() });
      const video = new media.CanvasSource(canvas, { codec: videoCodec, bitrate: Math.round(width * height * fps * 0.11) });
      output.addVideoTrack(video, { frameRate: fps });
      const audio = audioCodec && sound.context ? new media.AudioBufferSource({ codec: audioCodec, bitrate: 160_000 }) : null;
      if (audio) output.addAudioTrack(audio);
      await output.start();
      const writing = audio ? audio.add(held || (held = buffer())) : null;
      const frames = Math.max(1, Math.round(plan.seconds * fps)), samples = film.motionBlur === false ? 1 : film.motionBlur || 3, finer = film.sharp === false ? 1 : 1.5;
      if (renderer) renderer.setSize(Math.round(width * finer), Math.round(height * finer), false);
      for (let i = 0; i < frames; i++) {
        stop();
        blurred(c, draw, i / fps, 1 / fps, samples, spare);
        await video.add(i / fps, 1 / fps);
        if (i % 15 === 0) { onShare?.(i / frames); controls?.saving(i / frames); await new Promise((done) => setTimeout(done)); }
      }
      if (renderer) renderer.setSize(width, height, false);
      await writing;
      await output.finalize();
      blob = new Blob([output.target.buffer], { type: mp4 ? 'video/mp4' : 'video/webm' });
    } else {
      // Without an encoder the film is recorded while it plays.
      const stream = canvas.captureStream(fps), out = sound.context?.createMediaStreamDestination();
      if (out) out.stream.getAudioTracks().forEach((track) => stream.addTrack(track));
      const recorder = new MediaRecorder(stream), pieces = [];
      recorder.ondataavailable = (e) => pieces.push(e.data);
      const done = new Promise((finish) => { recorder.onstop = finish; });
      time = 0; recorder.start(); await play();
      if (source && out) source.connect(out);
      while (playing) { stop(); onShare?.(time / plan.seconds); controls?.saving(time / plan.seconds); await new Promise((r) => setTimeout(r, 200)); }
      recorder.stop(); await done;
      blob = new Blob(pieces, { type: recorder.mimeType });
    }
    const filename = blob.type.includes('mp4') ? name.replace(/\.\w+$/, '') + '.mp4' : name.replace(/\.\w+$/, '') + '.webm';
    if (download) { const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: filename }); document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(link.href), 60_000); }
    controls?.saving();
    seek(time);
    return { blob, name: filename, seconds: plan.seconds };
  }

  /** What a viewer would not see: someone outside the picture for a whole shot. */
  async function check() {
    await ready;
    const found = [];
    if (!flat) for (const row of plan.rows) {
      const names = new Map();
      for (const share of [0.15, 0.5, 0.85]) {
        const into = row.seconds * share;
        drawShot({ ...row, index: plan.rows.indexOf(row) }, into, row.start + into);
        const camera = worldFor(row.shot).camera;
        camera.updateMatrixWorld();
        (row.shot.actors || []).forEach((actor, k) => {
          const solid = solids.get(plan.rows.indexOf(row) + ':' + k), name = actor.name || actor.who;
          const p = new THREE.Vector3(0, (solid.body.bounds[1][0] + solid.body.bounds[1][1]) / 2, 0).applyMatrix4(solid.object.matrixWorld).project(camera);
          names.set(name, names.get(name) || (Math.abs(p.x) < 1.05 && Math.abs(p.y) < 1.05 && p.z < 1));
        });
      }
      for (const [name, seen] of names) if (!seen) found.push(`Shot ${plan.rows.indexOf(row) + 1}: "${name}" is never inside the picture. Move the camera or the path.`);
    }
    draw(time);
    return found;
  }

  /** The spoken lines as a subtitle file, 'srt' or 'vtt'. */
  const captions = async (format = 'srt') => { await ready; return subtitlesOf(plan.rows, format); };
  /** One moment as a picture, for a poster or a thumbnail. */
  const picture = async (at = 0, type = 'image/png') => { await ready; pause(); draw(at); const made = await new Promise((done) => canvas.toBlob(done, type, 0.92)); draw(time); return made; };

  const api = { canvas, ready, seconds: 0, play, pause, seek, save, check, captions, picture, frame: (t) => draw(t), get time() { return time; }, get playing() { return playing; } };
  if (film.stage) controls = playerIn(film.stage, api, film);
  ready.then(() => { controls?.show(); if (film.autoplay && !matchMedia('(prefers-reduced-motion: reduce)').matches) play(); }, (error) => controls?.failed(error));
  return api;
}

const clockText = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function playerIn(stage, api, film) {
  const box = document.createElement('div'), bar = document.createElement('div'), button = document.createElement('button'), line = document.createElement('input'), clock = document.createElement('span'), save = document.createElement('button');
  box.style.cssText = 'display:flex;flex-direction:column;gap:8px;width:100%;max-width:100%';
  api.canvas.style.cssText = `width:100%;height:auto;max-height:80vh;object-fit:contain;border-radius:12px;background:#000;aspect-ratio:${api.canvas.width}/${api.canvas.height}`;
  bar.style.cssText = 'display:flex;align-items:center;gap:10px;flex-wrap:wrap;font:14px system-ui,sans-serif';
  const plain = 'min-height:40px;padding:0 16px;border-radius:999px;border:1px solid currentColor;background:transparent;color:inherit;font:inherit;cursor:pointer';
  button.type = save.type = 'button'; button.style.cssText = save.style.cssText = plain;
  button.textContent = 'Play'; save.textContent = 'Save video';
  Object.assign(line, { type: 'range', min: 0, max: 1000, value: 0 }); line.setAttribute('aria-label', 'Time in the film'); line.style.cssText = 'flex:1;min-width:120px';
  clock.textContent = 'Getting the film ready…';
  button.onclick = () => (api.playing ? api.pause() : api.play());
  api.canvas.onclick = button.onclick;
  line.oninput = () => api.seek((line.value / 1000) * api.seconds);
  save.onclick = async () => {
    save.disabled = button.disabled = true;
    try { await api.save(film.name || 'film.mp4'); clock.textContent = 'Saved'; } catch (error) { clock.textContent = error.message || 'The film could not be saved.'; }
    save.disabled = button.disabled = false; save.textContent = 'Save video';
  };
  bar.append(button, line, clock, save); box.append(api.canvas, bar); stage.append(box);
  return {
    show: () => { button.textContent = api.playing ? 'Pause' : 'Play'; line.value = api.seconds ? Math.round((api.time / api.seconds) * 1000) : 0; clock.textContent = `${clockText(api.time)} / ${clockText(api.seconds)}`; },
    saving: (share) => { save.textContent = share === undefined ? 'Save video' : `Saving ${Math.round(share * 100)}%`; },
    failed: (error) => { clock.textContent = error.message || 'The film could not be made.'; },
  };
}

// ---- One thing to look at from all sides: a product, a character, a building ----

/**
 * showObject({ stage, THREE, model, background, light, turn, variants: { name: { partName: '#colour' } } })
 * Drag to turn, wheel or pinch to come closer. Returns { use(variant), explode(share), picture(), glb(GLTFExporter, { motions }), stl({ height }), pose(words) }.
 */
function showObject({ stage, THREE, model, light = 'studio', turn = true, variants, hotspots, ground = true, width = 1200, height = 900 }) {
  const look = LIGHT[light] || LIGHT.studio, set = { light: look, sky: look.sky, fog: false, reach: 4, ground: false };
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(width, height, false); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping;
  let now = model, solid, chosen = null, doing = 'idle', apart = 0;
  const world = worldOf(THREE, {}, set, width, height);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(20, 48), new THREE.ShadowMaterial({ opacity: 0.22 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true;
  if (ground) world.scene.add(floor);
  const rebuild = () => {
    if (solid) { world.scene.remove(solid.object); solid.object.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); }
    solid = makeSolid(THREE, now);
    floor.position.y = solid.body.bounds[1][0] - 0.001;
    world.scene.add(solid.object);
  };
  rebuild();
  const size = solid.body.height, middle = new THREE.Vector3(0, (solid.body.bounds[1][0] + solid.body.bounds[1][1]) / 2, 0);
  const widest = Math.max(size, ...solid.body.bounds.map((b) => b[1] - b[0]));
  let around = 0.5, up = 0.25, far = widest * 1.9, held = null, last = 0, running = true;
  const element = renderer.domElement;
  element.style.cssText = 'width:100%;height:auto;touch-action:none;cursor:grab;border-radius:12px';
  element.tabIndex = 0; element.setAttribute('role', 'img'); element.setAttribute('aria-label', 'The object. Drag, or use the arrow keys, to turn it.');
  const pointers = new Map();
  element.onpointerdown = (e) => { element.setPointerCapture(e.pointerId); pointers.set(e.pointerId, [e.clientX, e.clientY]); held = true; };
  element.onpointermove = (e) => {
    const was = pointers.get(e.pointerId);
    if (!was) return;
    if (pointers.size === 2) { const [a, b] = [...pointers.values()], before = Math.hypot(a[0] - b[0], a[1] - b[1]); pointers.set(e.pointerId, [e.clientX, e.clientY]); const [x, y] = [...pointers.values()]; far = Math.max(widest * 0.8, Math.min(widest * 8, far * (before / (Math.hypot(x[0] - y[0], x[1] - y[1]) || before)))); return; }
    around -= (e.clientX - was[0]) * 0.008; up = Math.max(-0.3, Math.min(1.45, up + (e.clientY - was[1]) * 0.006)); pointers.set(e.pointerId, [e.clientX, e.clientY]);
  };
  element.onpointerup = element.onpointercancel = (e) => { pointers.delete(e.pointerId); held = pointers.size ? true : null; };
  element.onwheel = (e) => { e.preventDefault(); far = Math.max(widest * 0.8, Math.min(widest * 8, far * (e.deltaY > 0 ? 1.1 : 0.9))); };
  element.onkeydown = (e) => { const step = { ArrowLeft: [0.15, 0], ArrowRight: [-0.15, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] }[e.key]; if (step) { e.preventDefault(); around += step[0]; up += step[1]; } };
  const pinned = hotspots?.length ? pinSpots(THREE, element, model, hotspots) : null;
  stage?.append(pinned?.holder || element);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const draw = (now2) => {
    const step = last ? Math.min(0.1, (now2 - last) / 1000) : 0;
    last = now2;
    if (turn && !held && !calm) around += step * 0.35;
    solid.pose(poseOf(solid.body, doing, now2 / 1000, {}));
    if (apart) solid.object.children[0].children[0].traverse((o) => { if (o.isBone) { o.userData.home = o.userData.home || o.position.clone(); o.position.copy(o.userData.home).multiplyScalar(1 + apart); } else if (o.isMesh && !o.isSkinnedMesh) { o.userData.home = o.userData.home || o.position.clone(); o.position.copy(o.userData.home).multiplyScalar(1 + apart); } });
    world.camera.position.set(Math.sin(around) * Math.cos(up) * far, middle.y + Math.sin(up) * far, Math.cos(around) * Math.cos(up) * far);
    world.camera.lookAt(middle);
    world.fill.position.copy(world.camera.position).y += 2;
    renderer.render(world.scene, world.camera);
    pinned?.follow(world.camera, solid.object);
  };
  const loop = (at) => { if (!running) return; draw(at); requestAnimationFrame(loop); };
  requestAnimationFrame(loop);
  const paint = (parts, colours) => (parts || []).map((p) => ({ ...p, color: colours[p.name] ?? p.color, children: p.children && paint(p.children, colours) }));
  return {
    canvas: element,
    use(name) { chosen = variants?.[name] || (typeof name === 'object' ? name : null); now = chosen ? { ...model, parts: paint(model.parts, chosen) } : model; rebuild(); return chosen; },
    explode(share) { apart = share; if (!share) rebuild(); },
    pose(words) { doing = words; },
    picture: () => new Promise((done) => { draw(performance.now()); element.toBlob(done, 'image/png'); }),
    glb: (GLTFExporter, { motions = [], seconds, fps } = {}) => new Promise((done, error) => {
      const animations = motions.length ? bakeClips(THREE, solid, motions, { seconds, fps }) : [];
      new GLTFExporter().parse(solid.object, (data) => done(new Blob([data], { type: 'model/gltf-binary' })), error, { binary: true, animations });
    }),
    stl({ height: tall = 100 } = {}) { solid.pose(poseOf(solid.body, 'idle', 0, {})); return writeSTL(trianglesOf(THREE, solid.object), tall); },
    stop() { running = false; renderer.dispose(); pinned?.holder.remove(); element.remove(); },
  };
}
export { makeFilm, showObject, checkFilm, makeSprites };
