/**
 * A sky worked out from the air itself: sunlight scattered by air, haze and ozone round a planet, so noon is blue,
 * dusk turns gold and red and night has stars, with clouds, rain and snow. It also lights the scene to match. Xroga's
 * own code, after the published method of keeping the scattered light in a small table and drawing the sky from it.
 */
import { weather } from './scenery.js';

const ATMO_PLANET = 6360e3, ATMO_TOP = 6460e3;
const ATMO_RAYLEIGH = [5.802e-6, 13.558e-6, 33.1e-6], ATMO_OZONE = [0.65e-6, 1.881e-6, 0.085e-6], ATMO_MIE = 3.996e-6;

// cover: cloud. thick: how dark their undersides. haze: dust in the air. fog: per metre. sun: how much gets through.
const SKY_WEATHER = {
  clear: { cover: 0.18, thick: 0.2, haze: 1, fog: 0.0042, sun: 1, fall: null },
  cloudy: { cover: 0.55, thick: 0.45, haze: 1.6, fog: 0.004, sun: 0.8, fall: null },
  overcast: { cover: 0.96, thick: 0.8, haze: 3, fog: 0.007, sun: 0.14, fall: null },
  rain: { cover: 0.98, thick: 0.95, haze: 4, fog: 0.014, sun: 0.07, fall: 'rain' },
  storm: { cover: 1, thick: 1.1, haze: 4, fog: 0.018, sun: 0.04, fall: 'rain' },
  fog: { cover: 0.7, thick: 0.4, haze: 8, fog: 0.045, sun: 0.22, fall: null },
  snow: { cover: 0.92, thick: 0.45, haze: 4, fog: 0.016, sun: 0.22, fall: 'snow' },
};

/** Where the sun stands at an hour of the day, as a direction [x, y, z]. It rises in +x and passes south (+z). */
function skySun(hour = 12, latitude = 40, tilt = 12) {
  const rad = Math.PI / 180, angle = ((hour - 12) / 24) * Math.PI * 2, lat = latitude * rad, dec = tilt * rad;
  const up = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(angle);
  const east = -Math.cos(dec) * Math.sin(angle);
  const south = Math.cos(angle) * Math.cos(dec) * Math.sin(lat) - Math.sin(dec) * Math.cos(lat);
  const l = Math.hypot(east, up, south);
  return [east / l, up / l, south / l];
}

const atmoReach = (r, mu, radius) => { const d = r * r * (mu * mu - 1) + radius * radius; return d < 0 ? -1 : -r * mu + Math.sqrt(d); };
const atmoHits = (r, mu) => mu < 0 && r * r * (mu * mu - 1) + ATMO_PLANET * ATMO_PLANET >= 0;
function atmoDensity(high) { return [Math.exp(-high / 8000), Math.exp(-high / 1200), Math.max(0, 1 - Math.abs(high - 25000) / 15000)]; }

/** How much of each colour of light gets through the air from a height, looking up at cosine mu from straight up. */
function skyTransmittance(high, mu, haze = 1) {
  const r = ATMO_PLANET + Math.max(1, high);
  if (atmoHits(r, mu)) return [0, 0, 0];
  const far = atmoReach(r, mu, ATMO_TOP), steps = 24, depth = [0, 0, 0];
  let from = 0;
  for (let i = 0; i < steps; i += 1) {
    const to = far * ((i + 1) / steps) ** 2, t = (from + to) / 2, h = Math.sqrt(r * r + t * t + 2 * r * mu * t) - ATMO_PLANET, d = atmoDensity(h);
    for (let k = 0; k < 3; k += 1) depth[k] += d[k] * (to - from);
    from = to;
  }
  return [0, 1, 2].map((c) => Math.exp(-(ATMO_RAYLEIGH[c] * depth[0] + ATMO_MIE * 1.11 * haze * depth[1] + ATMO_OZONE[c] * depth[2])));
}

/** The light coming from one direction of the sky for a sun direction, in linear colour (noon zenith is near 0.3). */
function skyRadiance(way, sun, haze = 1, through = skyTransmittance) {
  const r = ATMO_PLANET + 200, mu = Math.max(-1, Math.min(1, way[1])), nu = way[0] * sun[0] + way[1] * sun[1] + way[2] * sun[2];
  const far = atmoHits(r, mu) ? -r * mu - Math.sqrt(r * r * (mu * mu - 1) + ATMO_PLANET * ATMO_PLANET) : atmoReach(r, mu, ATMO_TOP);
  const rayleigh = (3 / (16 * Math.PI)) * (1 + nu * nu), g = 0.8, mie = (3 / (8 * Math.PI)) * ((1 - g * g) * (1 + nu * nu)) / ((2 + g * g) * (1 + g * g - 2 * g * nu) ** 1.5);
  const out = [0, 0, 0], seen = [1, 1, 1], steps = 20;
  let from = 0;
  for (let i = 0; i < steps; i += 1) {
    const to = far * ((i + 1) / steps) ** 2, t = (from + to) / 2, step = to - from;
    const rr = Math.sqrt(r * r + t * t + 2 * r * mu * t), h = rr - ATMO_PLANET, d = atmoDensity(h);
    const muSun = (r * sun[1] + t * nu) / rr, lit = through(h, muSun, haze);
    // Light that has bounced more than once: a soft share that follows how high the sun is.
    const again = 0.075 * Math.max(0, muSun + 0.18);
    for (let c = 0; c < 3; c += 1) {
      const air = ATMO_RAYLEIGH[c] * d[0], dust = ATMO_MIE * haze * d[1], gone = air + dust * 1.11 + ATMO_OZONE[c] * d[2];
      const gain = (air * rayleigh + dust * mie) * lit[c] + (air + dust) * again, keep = Math.exp(-gone * step);
      out[c] += seen[c] * gain * ((1 - keep) / Math.max(gone, 1e-9));
      seen[c] *= keep;
    }
    from = to;
  }
  return out.map((v) => v * 18);
}

/* Transmittance kept in a table, so drawing a new sky takes a few tens of milliseconds. */
function atmoTable(haze) {
  const W = 128, H = 32, data = new Float32Array(W * H * 3);
  for (let j = 0; j < H; j += 1) for (let i = 0; i < W; i += 1) data.set(skyTransmittance((j / (H - 1)) ** 2 * 100e3, (i / (W - 1)) * 1.3 - 0.3, haze), (j * W + i) * 3);
  return (high, mu) => {
    const x = Math.max(0, Math.min(W - 1.001, ((mu + 0.3) / 1.3) * (W - 1))), y = Math.max(0, Math.min(H - 1.001, Math.sqrt(Math.max(0, high) / 100e3) * (H - 1)));
    const i = x | 0, j = y | 0, f = x - i, g = y - j, a = (j * W + i) * 3, b = a + W * 3;
    return [0, 1, 2].map((c) => (data[a + c] * (1 - f) + data[a + 3 + c] * f) * (1 - g) + (data[b + c] * (1 - f) + data[b + 3 + c] * f) * g);
  };
}

/* Cloud noise that joins at its edges. */
function atmoCloudPicture(THREE, n = 256) {
  const value = (x, y, f) => { let h = Math.imul(((x % f) + f) % f, 374761393) ^ Math.imul(((y % f) + f) % f, 668265263) ^ Math.imul(f, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const soft = (x, y, f) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b); return (value(i, j, f) * (1 - u) + value(i + 1, j, f) * u) * (1 - v) + (value(i, j + 1, f) * (1 - u) + value(i + 1, j + 1, f) * u) * v; };
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) {
    for (let c = 0; c < 2; c += 1) {
      let sum = 0, weight = 0.5;
      for (let f = c ? 16 : 5; f <= 128; f *= 2) { sum += soft((x / n) * f + c * 31, (y / n) * f + c * 17, f) * weight; weight *= 0.55; }
      data[(y * n + x) * 4 + c] = Math.min(255, sum * (c ? 270 : 250));
    }
    data[(y * n + x) * 4 + 3] = 255;
  }
  const map = new THREE.DataTexture(data, n, n);
  Object.assign(map, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, needsUpdate: true });
  return map;
}

const SKY_DOME_FRAGMENT = `
uniform sampler2D table, noise;
uniform vec3 sunWay, sunColour, cloudLight, cloudShade, moonWay;
uniform float cover, thick, time, night, flash;
varying vec3 way;
float cloudAt(vec2 p) {
  float n = texture2D(noise, p * 0.11 + time * vec2(0.0016, 0.0006)).r;
  float fine = texture2D(noise, p * 0.47 - time * vec2(0.002, 0.0011)).g;
  return smoothstep(1.02 - cover * 0.9, 1.34 - cover * 0.8, n * 0.95 + fine * 0.34);
}
void main() {
  vec3 v = normalize(way);
  vec2 flat2 = normalize(v.xz + vec2(1e-5)), toSun = normalize(sunWay.xz + vec2(1e-5));
  float around = acos(clamp(dot(flat2, toSun), -1.0, 1.0)) / 3.14159265;
  float rise = asin(clamp(v.y, -1.0, 1.0)) / 1.5707963;
  float row = rise >= 0.0 ? 0.25 + 0.75 * sqrt(rise) : 0.25 - 0.25 * sqrt(-rise);
  vec3 c = texture2D(table, vec2((around * 95.0 + 0.5) / 96.0, (row * 63.0 + 0.5) / 64.0)).rgb;
  float near = dot(v, sunWay);
  c += sunColour * smoothstep(0.99996, 0.99998, near) * 40.0;
  c += sunColour * (pow(max(near, 0.0), 700.0) * 0.6 + pow(max(near, 0.0), 40.0) * 0.06);
  if (night > 0.0 && v.y > 0.0) {
    vec3 cell = floor(v * 260.0);
    float star = fract(sin(dot(cell, vec3(12.99, 78.23, 37.72))) * 43758.55);
    float round = 1.0 - smoothstep(0.1, 0.5, length(fract(v * 260.0) - 0.5));
    c += vec3(0.8, 0.86, 1.0) * step(0.9965, star) * round * (0.3 + 4.0 * fract(star * 91.0)) * night * smoothstep(0.0, 0.2, v.y) * (1.0 - cover);
    float moon = dot(v, moonWay);
    c += vec3(0.75, 0.8, 0.9) * (smoothstep(0.99988, 0.99991, moon) * (0.6 + 0.6 * texture2D(noise, v.xy * 9.0).r) + pow(max(moon, 0.0), 300.0) * 0.08) * night;
  }
  if (v.y > 0.0) {
    vec2 p = v.xz / (v.y + 0.09);
    float thin = texture2D(noise, p * vec2(0.035, 0.11) + time * 0.0008).r;
    c = mix(c, cloudLight * 0.9, smoothstep(0.52, 0.85, thin) * 0.3 * (1.0 - cover) * smoothstep(0.03, 0.3, v.y));
    float d = cloudAt(p);
    if (d > 0.001) {
      // Cloud between here and the sun is in shadow; thin edges near the sun shine.
      float behind = cloudAt(p + toSun * 0.3) * 0.65 + cloudAt(p + toSun * 0.75) * 0.35;
      float lit = exp(-behind * (1.2 + thick * 2.0)) * (1.0 - d * thick * 0.45);
      vec3 cloud = mix(cloudShade, cloudLight, lit) + sunColour * pow(max(near, 0.0), 8.0) * (1.0 - d) * 1.6 * (1.0 - thick * 0.7);
      c = mix(c, cloud + flash * d, d * smoothstep(0.015, 0.16, v.y));
    }
  }
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/**
 * const sky = physicalSky(THREE, { scene, renderer, hour: 17.5, weather: 'clear' }); each frame
 * sky.update(dt, camera). Adds the sky, sun, moonlight, soft fill, reflections and fog, so add no other lights.
 * sky.set({ hour, weather }) changes it; dayMinutes makes the day pass by itself.
 */
function physicalSky(THREE, { scene, renderer, hour = 14, weather: now = 'clear', latitude = 40, dayMinutes = 0, shadowReach = 32, shadows = true, fog = true, exposure = 1 } = {}) {
  const before = { background: scene.background, environment: scene.environment, fog: scene.fog, strength: scene.environmentIntensity };
  const W = 96, H = 64, table = new Uint16Array(W * H * 4), map = new THREE.DataTexture(table, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  const noise = atmoCloudPicture(THREE);
  const uniforms = { table: { value: map }, noise: { value: noise }, sunWay: { value: new THREE.Vector3(0, 1, 0) }, moonWay: { value: new THREE.Vector3(0, 1, 0) }, sunColour: { value: new THREE.Color() }, cloudLight: { value: new THREE.Color() }, cloudShade: { value: new THREE.Color() }, cover: { value: 0 }, thick: { value: 0 }, time: { value: 0 }, night: { value: 0 }, flash: { value: 0 } };
  const material = new THREE.ShaderMaterial({ uniforms, side: THREE.BackSide, depthWrite: false, fog: false, vertexShader: 'varying vec3 way; void main() { way = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }', fragmentShader: SKY_DOME_FRAGMENT });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), material);
  dome.frustumCulled = false; dome.renderOrder = 1000; scene.add(dome);
  const sun = new THREE.DirectionalLight(0xffffff, 3), fill = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
  sun.castShadow = shadows; sun.shadow.mapSize.set(1536, 1536);
  Object.assign(sun.shadow.camera, { left: -shadowReach, right: shadowReach, top: shadowReach, bottom: -shadowReach, near: 1, far: shadowReach * 6 });
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.05;
  scene.add(sun, sun.target, fill);
  scene.fog = fog ? new THREE.FogExp2(0x8899aa, 0.003) : before.fog;
  if (renderer) { renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = exposure; if (shadows) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; } }
  const bake = renderer ? new THREE.PMREMGenerator(renderer) : null, studio = new THREE.Scene();
  let environment = null, falling = null, fallKind = null, tables = {}, baked = -100, clock = 0, strike = 3;
  const state = { hour, weather: SKY_WEATHER[now] ? now : 'clear', direction: [0, 1, 0], night: 0 };
  const light = new THREE.Vector3(), centre = new THREE.Vector3();

  function draw(reflect = true) {
    const look = SKY_WEATHER[state.weather], way = skySun(state.hour, latitude), elevation = way[1];
    const through = (tables[look.haze] ||= atmoTable(look.haze)), night = Math.min(1, Math.max(0, (-elevation - 0.02) / 0.15));
    const grey = look.cover > 0.8 ? (look.cover - 0.8) * 5 : 0;
    const paint = (rgb, out) => { const l = rgb[0] * 0.25 + rgb[1] * 0.6 + rgb[2] * 0.15; for (let c = 0; c < 3; c += 1) out[c] = rgb[c] + (l * (1 - look.thick * 0.45) - rgb[c]) * grey * 0.85; return out; };
    const flat = [Math.hypot(way[0], way[2]), way[1]], texel = [0, 0, 0];
    for (let j = 0; j < H; j += 1) {
      const row = j / (H - 1), rise = row >= 0.25 ? ((row - 0.25) / 0.75) ** 2 : -(((0.25 - row) / 0.25) ** 2), a = rise * Math.PI / 2;
      for (let i = 0; i < W; i += 1) {
        const b = (i / (W - 1)) * Math.PI;
        paint(skyRadiance([Math.cos(a) * Math.cos(b), Math.sin(a), Math.cos(a) * Math.sin(b)], [flat[0], flat[1], 0], look.haze, through), texel);
        const moonlit = night * (0.018 + 0.02 * (1 - Math.abs(rise)));
        table.set([THREE.DataUtils.toHalfFloat(texel[0] + moonlit * 0.5), THREE.DataUtils.toHalfFloat(texel[1] + moonlit * 0.65), THREE.DataUtils.toHalfFloat(texel[2] + moonlit), 15360], (j * W + i) * 4);
      }
    }
    map.needsUpdate = true;
    const reach = through(200, Math.max(elevation, 0.015), look.haze), above = paint(skyRadiance([0, 1, 0], way, look.haze, through), [0, 0, 0]);
    const horizon = [0, 0, 0];
    for (let i = 0; i < 6; i += 1) { const b = (i / 6) * Math.PI * 2, s = paint(skyRadiance([Math.cos(b) * 0.998, 0.06, Math.sin(b) * 0.998], way, look.haze, through), [0, 0, 0]); for (let c = 0; c < 3; c += 1) horizon[c] += s[c] / 6 + night * 0.004 * (c + 1); }
    const day = Math.max(0, Math.min(1, (elevation + 0.03) / 0.12));
    state.direction = way; state.night = night;
    uniforms.sunWay.value.set(...way); uniforms.moonWay.value.set(-way[0], Math.max(0.35, -way[1]), -way[2] * 0.6).normalize();
    uniforms.sunColour.value.setRGB(...reach).multiplyScalar(day * Math.min(1, look.sun * 1.4));
    uniforms.cloudLight.value.setRGB(...[0, 1, 2].map((c) => reach[c] * day * (0.95 - look.thick * 0.55) + above[c] * 0.8 + night * 0.012 * (c + 1)));
    uniforms.cloudShade.value.setRGB(...[0, 1, 2].map((c) => (above[c] * 1.1 + horizon[c] * 0.25 + reach[c] * day * 0.12) * (1 - look.thick * 0.45) + night * 0.006 * (c + 1)));
    uniforms.cover.value = look.cover; uniforms.thick.value = look.thick; uniforms.night.value = night;
    // By day the sun lights the world; after it sets the moon does, faint and blue.
    if (elevation > -0.03) { light.set(...way); light.y = Math.max(light.y, 0.04); sun.color.setRGB(...reach); sun.intensity = 4.2 * day * look.sun; } else { light.copy(uniforms.moonWay.value); sun.color.setRGB(0.45, 0.6, 1); sun.intensity = 1.3 * night * look.sun; }
    fill.color.setRGB(...[0, 1, 2].map((c) => above[c] * 1.3 + horizon[c] * 0.3 + [0.02, 0.028, 0.05][c] + night * [0.015, 0.025, 0.05][c]));
    fill.groundColor.setRGB(...[0, 1, 2].map((c) => (reach[c] * day * look.sun * 0.18 + above[c] * 0.25) * [0.75, 0.65, 0.45][c] + 0.008));
    fill.intensity = 1.25 + grey * 0.9;
    if (scene.fog && fog) { scene.fog.color.setRGB(...horizon); scene.fog.density = look.fog; }
    if (look.fall !== fallKind) {
      if (falling) { scene.remove(falling.points); falling.points.geometry.dispose(); falling.points.material.dispose(); }
      fallKind = look.fall; falling = fallKind ? weather(THREE, scene, { kind: fallKind, many: fallKind === 'rain' ? (state.weather === 'storm' ? 3500 : 2200) : 1800, area: 36 }) : null;
    }
    if (bake && reflect) {
      scene.remove(dome); studio.add(dome);
      const next = bake.fromScene(studio, 0, 0.1, 100);
      studio.remove(dome); scene.add(dome);
      environment?.dispose(); environment = next;
      scene.environment = next.texture; scene.environmentIntensity = 0.65;
    }
    baked = state.hour;
  }
  draw();

  const me = {
    sun, fill, dome, state,
    set({ hour: h, weather: w } = {}) { if (h !== undefined) state.hour = ((h % 24) + 24) % 24; if (w && SKY_WEATHER[w]) state.weather = w; draw(); },
    update(dt = 1 / 60, camera) {
      clock += dt; uniforms.time.value = clock;
      if (dayMinutes > 0) { state.hour = (state.hour + (dt * 24) / (dayMinutes * 60)) % 24; if (Math.abs(state.hour - baked) > 0.12) draw(); }
      if (state.weather === 'storm') {
        strike -= dt;
        if (strike < 0) { uniforms.flash.value = 1.2; strike = 2 + ((clock * 7.31) % 6); }
      }
      uniforms.flash.value *= Math.exp(-dt * 9);
      if (uniforms.flash.value > 0.01) fill.intensity = 1.25 + uniforms.flash.value * 6; else if (state.weather === 'storm') fill.intensity = 2.15;
      if (camera) camera.getWorldPosition(centre);
      // The shadow follows in whole steps, so its edges do not crawl.
      const step = (shadowReach * 2) / 1536 * 8, x = Math.round(centre.x / step) * step, z = Math.round(centre.z / step) * step;
      sun.target.position.set(x, 0, z); sun.position.copy(sun.target.position).addScaledVector(light, shadowReach * 3);
      sun.target.updateMatrixWorld();
      if (camera) falling?.move(dt, camera);
    },
    dispose() {
      scene.remove(dome, sun, sun.target, fill); if (falling) scene.remove(falling.points);
      dome.geometry.dispose(); material.dispose(); map.dispose(); noise.dispose(); environment?.dispose(); bake?.dispose(); sun.shadow.map?.dispose();
      Object.assign(scene, { background: before.background, environment: before.environment, fog: before.fog, environmentIntensity: before.strength });
    },
  };
  me.update(0);
  return me;
}

export { SKY_WEATHER, physicalSky };
// For tests only: not part of what an app imports.
export { skySun, skyTransmittance, skyRadiance };
