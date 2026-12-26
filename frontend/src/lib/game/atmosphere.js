/**
 * One light for a whole outdoor world: a low sun, the sky's bounce, a painted sky that everything reflects, and air
 * that thickens with distance and glows towards the sun. Muted colours; nothing is lit on its own.
 */

/* sun: direction towards it. haze: colour of the far air. glow: its colour looking into the sun. */
const MOODS = {
  evening: { sun: [0.5, 0.3, -0.62], light: '#ffd3a0', power: 3.4, top: '#46597a', horizon: '#c9bca4', ground: '#2e3024', fill: ['#93a8c8', '#3d3a2a', 0.85], haze: '#8d9489', glow: '#f2c488', density: 0.0062 },
  day: { sun: [0.35, 0.8, -0.3], light: '#fff3e0', power: 3, top: '#4a78b8', horizon: '#c4d4e2', ground: '#4a4a38', fill: ['#b7cdee', '#5a5440', 1], haze: '#aebccb', glow: '#e8e2cc', density: 0.0032 },
  overcast: { sun: [0.2, 0.85, -0.2], light: '#dfe4ea', power: 1.2, top: '#7d8794', horizon: '#aab1b8', ground: '#33352e', fill: ['#c2ccd8', '#4a4a40', 1.5], haze: '#8f979c', glow: '#a9afb2', density: 0.0075 },
  night: { sun: [-0.4, 0.55, -0.5], light: '#93a8e0', power: 0.7, top: '#05080f', horizon: '#1b2436', ground: '#08090a', fill: ['#4a5a8c', '#14120e', 0.55], haze: '#141a26', glow: '#39466a', density: 0.006 },
};

const unit = (v) => { const n = Math.hypot(...v) || 1; return v.map((x) => x / n); };

/**
 * Makes every material's fog glow towards the sun. Call before the first picture is drawn; gives back a function that
 * puts three's own fog back.
 */
function sunHaze(THREE, { sun, glow }) {
  const chunks = THREE.ShaderChunk, names = ['fog_pars_vertex', 'fog_vertex', 'fog_pars_fragment', 'fog_fragment'], old = names.map((name) => chunks[name]);
  const d = unit(sun), c = new THREE.Color(glow);
  const vec = (a) => `vec3(${a.map((x) => x.toFixed(4)).join(', ')})`;
  chunks.fog_pars_vertex = `${old[0]}\n#ifdef USE_FOG\nvarying vec3 hazeView;\n#endif`;
  chunks.fog_vertex = `${old[1]}\n#ifdef USE_FOG\nhazeView = mvPosition.xyz;\n#endif`;
  chunks.fog_pars_fragment = `${old[2]}\n#ifdef USE_FOG\nvarying vec3 hazeView;\n#endif`;
  chunks.fog_fragment = `#ifdef USE_FOG
    float hazeAmount = 1.0 - exp( - fogDensity * vFogDepth );
    float hazeSun = max( 0.0, dot( normalize( hazeView ), normalize( ( viewMatrix * vec4( ${vec(d)}, 0.0 ) ).xyz ) ) );
    gl_FragColor.rgb = mix( gl_FragColor.rgb, mix( fogColor, ${vec([c.r, c.g, c.b])}, hazeSun * hazeSun * hazeSun ), hazeAmount );
  #endif`;
  return () => names.forEach((name, i) => { chunks[name] = old[i]; });
}

/* The whole sky, painted once: a gradient, the sun with its glow, and soft bands of cloud. */
function paintedSky(THREE, mood, sun) {
  const w = 1024, h = 512, c = Object.assign(globalThis.document.createElement('canvas'), { width: w, height: h }), g = c.getContext('2d');
  const fade = g.createLinearGradient(0, 0, 0, h);
  fade.addColorStop(0, mood.top); fade.addColorStop(0.47, mood.horizon); fade.addColorStop(0.53, mood.haze); fade.addColorStop(1, mood.ground);
  g.fillStyle = fade; g.fillRect(0, 0, w, h);
  let state = 7;
  const next = () => (state = (state * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 260; i += 1) {
    const x = next() * w, y = h * (0.08 + next() ** 1.5 * 0.38), rx = 30 + next() * 120, ry = 4 + next() * 16;
    g.fillStyle = `rgba(255,250,240,${0.015 + next() * 0.05})`;
    for (const at of [x - w, x, x + w]) { g.beginPath(); g.ellipse(at, y, rx, ry, 0, 0, Math.PI * 2); g.fill(); }
  }
  const x = (Math.atan2(sun[2], sun[0]) / (Math.PI * 2) + 0.5) * w, y = (0.5 - Math.asin(sun[1]) / Math.PI) * h;
  for (const at of [x - w, x, x + w]) {
    const halo = g.createRadialGradient(at, y, 0, at, y, h * 0.36);
    halo.addColorStop(0, `${mood.glow}ee`); halo.addColorStop(0.12, `${mood.glow}88`); halo.addColorStop(1, `${mood.glow}00`);
    g.fillStyle = halo; g.fillRect(at - h, y - h, h * 2, h * 2);
    g.fillStyle = '#fff8e8'; g.beginPath(); g.arc(at, y, 7, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * Lights a scene in one mood: 'evening', 'day', 'overcast' or 'night', or your own object shaped like MOODS.evening.
 * Gives back { mood, sun, direction, follow(position), dispose() }; call follow each frame so shadows stay near you.
 */
function outdoorLight(THREE, { renderer, scene, mood = 'evening', density, reach = 45 } = {}) {
  const look = typeof mood === 'string' ? MOODS[mood] || MOODS.evening : { ...MOODS.evening, ...mood };
  const direction = unit(look.sun), before = [scene.fog, scene.background, scene.environment, scene.environmentIntensity];
  const restore = sunHaze(THREE, { sun: direction, glow: look.glow });
  const sky = paintedSky(THREE, look, direction);
  scene.background = sky; scene.environment = sky; scene.environmentIntensity = 0.75;
  scene.fog = new THREE.FogExp2(look.haze, density ?? look.density);
  const fill = new THREE.HemisphereLight(look.fill[0], look.fill[1], look.fill[2]);
  const sun = new THREE.DirectionalLight(look.light, look.power);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 5 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
  scene.add(fill, sun, sun.target);
  if (renderer) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; }
  const follow = (at) => { sun.target.position.set(at.x, 0, at.z); sun.position.set(at.x + direction[0] * reach * 2.5, direction[1] * reach * 2.5, at.z + direction[2] * reach * 2.5); };
  follow({ x: 0, z: 0 });
  return {
    mood: look, sun, direction, follow,
    dispose() { restore(); scene.remove(fill, sun, sun.target); sun.shadow.map?.dispose(); sky.dispose(); [scene.fog, scene.background, scene.environment, scene.environmentIntensity] = before; },
  };
}

export { MOODS, sunHaze, outdoorLight };
