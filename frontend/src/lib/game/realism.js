/**
 * One call that makes any three.js scene look less like a toy: shade in corners, small shadows where things touch,
 * light bounced from bright neighbours, reflections on wet ground, soft glow and a film grade. It draws the scene once
 * and works from its depth, so no material has to change. Xroga's own code, after the usual published screen methods.
 */
const POST_VERTEX = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';

// Where a pixel is, from the depth buffer, and which way its surface faces.
const POST_PLACE = `
uniform sampler2D depthMap;
uniform mat4 projection, unproject;
uniform vec2 texel;
varying vec2 vUv;
vec3 placeAt(vec2 uv) { float d = texture2D(depthMap, uv).x; vec4 p = unproject * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0); return p.xyz / p.w; }
vec3 facing(vec2 uv, vec3 p) {
  vec3 l = placeAt(uv - vec2(texel.x, 0.0)), r = placeAt(uv + vec2(texel.x, 0.0)), d = placeAt(uv - vec2(0.0, texel.y)), u = placeAt(uv + vec2(0.0, texel.y));
  vec3 x = abs(r.z - p.z) < abs(p.z - l.z) ? r - p : p - l, y = abs(u.z - p.z) < abs(p.z - d.z) ? u - p : p - d;
  return normalize(cross(x, y));
}
float speckle(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;

// Red: how open the spot is, times its contact shadow. Green, blue, alpha: colour bounced onto it.
const POST_SHADE = `${POST_PLACE}
uniform sampler2D colourMap;
uniform vec3 sunView;
uniform float radius, strength, contact, bounce;
void main() {
  float depth = texture2D(depthMap, vUv).x;
  if (depth >= 1.0) { gl_FragColor = vec4(1.0, 0.0, 0.0, 0.0); return; }
  vec3 p = placeAt(vUv), n = facing(vUv, p);
  float turn = speckle(gl_FragCoord.xy) * 6.2831853, reach = radius * clamp(-p.z / 12.0, 0.45, 2.5);
  float spread = min(0.18, reach * projection[1][1] * 0.5 / -p.z), shut = 0.0;
  vec3 given = vec3(0.0);
  for (int i = 0; i < 14; i++) {
    float t = (float(i) + 0.6) / 14.0, a = turn + float(i) * 2.399963;
    vec2 uv = vUv + vec2(cos(a), sin(a)) * spread * t * vec2(projection[0][0] / projection[1][1], 1.0);
    vec3 q = placeAt(uv), v = q - p;
    float far = length(v) + 1e-4;
    float rises = max(0.0, dot(n, v) / far - 0.08);
    float close = clamp(1.0 - (far * far) / (reach * reach * 4.0), 0.0, 1.0);
    shut += rises * close;
    given += texture2D(colourMap, uv).rgb * rises * close;
  }
  float open = clamp(1.0 - shut / 14.0 * 2.3 * strength, 0.0, 1.0);
  float lit = 1.0;
  if (contact > 0.0 && dot(n, sunView) > 0.05) {
    float length_ = clamp(-p.z * 0.045, 0.12, 0.9), jitter = speckle(gl_FragCoord.yx + 17.0);
    vec3 from = p + n * (-p.z * 0.0018 + 0.008);
    for (int i = 0; i < 12; i++) {
      float t = (float(i) + jitter) / 12.0;
      vec3 q = from + sunView * length_ * t;
      vec4 s = projection * vec4(q, 1.0);
      vec2 uv = s.xy / s.w * 0.5 + 0.5;
      if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
      float gap = placeAt(uv).z - q.z;
      if (gap > 0.012 && gap < 0.2 + length_ * 0.3) { lit = 1.0 - contact * (1.0 - t * 0.6); break; }
    }
  }
  float fade = clamp((-p.z - 45.0) / 60.0, 0.0, 1.0);
  gl_FragColor = vec4(mix(open * lit, 1.0, fade), given / 14.0 * bounce * (1.0 - fade));
}`;

// Smooths the shade without carrying it across edges.
const POST_SMOOTH = `${POST_PLACE}
uniform sampler2D shadeMap;
uniform vec2 along;
void main() {
  float z = placeAt(vUv).z, total = 0.0;
  vec4 sum = vec4(0.0);
  for (int i = -3; i <= 3; i++) {
    vec2 uv = vUv + along * float(i);
    float w = exp(-float(i * i) / 7.0) * max(0.0, 1.0 - abs(placeAt(uv).z - z) / (0.05 + abs(z) * 0.025)) + 1e-4;
    sum += texture2D(shadeMap, uv) * w; total += w;
  }
  gl_FragColor = sum / total;
}`;

// Follows the mirrored ray through the depth buffer until it passes behind something.
const POST_MIRROR = `${POST_PLACE}
uniform sampler2D colourMap;
uniform mat4 world;
uniform vec3 upView;
uniform float wet;
float ground(vec2 p) { return fract(sin(dot(floor(p), vec2(127.1, 311.7))) * 43758.5453); }
float blot(vec2 p) { vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(ground(p), ground(p + vec2(1, 0)), f.x), mix(ground(p + vec2(0, 1)), ground(p + vec2(1, 1)), f.x), f.y); }
void main() {
  gl_FragColor = vec4(0.0);
  float depth = texture2D(depthMap, vUv).x;
  if (depth >= 1.0) return;
  vec3 p = placeAt(vUv), n = facing(vUv, p);
  float level = smoothstep(0.86, 0.97, dot(n, upView));
  if (level <= 0.0) return;
  vec3 at = (world * vec4(p, 1.0)).xyz;
  float pool = smoothstep(0.42, 0.68, blot(at.xz * 0.45) * 0.65 + blot(at.xz * 1.7) * 0.35);
  vec3 ripple = vec3(blot(at.xz * 6.0) - 0.5, 0.0, blot(at.xz * 6.0 + 9.0) - 0.5) * (1.0 - pool) * 0.18;
  vec3 eye = normalize(p), ray = reflect(eye, normalize(upView + (viewMatrix * vec4(ripple, 0.0)).xyz));
  float shine = 0.03 + 0.97 * pow(1.0 - clamp(dot(-eye, upView), 0.0, 1.0), 4.0);
  float step_ = 0.12 + -p.z * 0.02, gone = step_ * (0.4 + speckle(gl_FragCoord.xy));
  vec3 colour = vec3(0.0);
  float found = 0.0;
  for (int i = 0; i < 28; i++) {
    vec3 q = p + ray * gone;
    vec4 s = projection * vec4(q, 1.0);
    vec2 uv = s.xy / s.w * 0.5 + 0.5;
    if (s.w <= 0.0 || uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
    float gap = placeAt(uv).z - q.z;
    if (gap > 0.0 && gap < step_ * 2.5) {
      colour = texture2D(colourMap, uv).rgb;
      found = (1.0 - smoothstep(0.75, 1.0, max(abs(uv.x - 0.5), abs(uv.y - 0.5)) * 2.0));
      break;
    }
    step_ *= 1.12; gone += step_;
  }
  if (found <= 0.0) { vec4 s = projection * vec4(p + ray * 400.0, 1.0); vec2 uv = s.xy / s.w * 0.5 + 0.5; if (uv.y < 1.0 && uv.x > 0.0 && uv.x < 1.0 && texture2D(depthMap, uv).x >= 1.0) { colour = texture2D(colourMap, uv).rgb; found = 0.8; } }
  float weight = level * wet * mix(shine * 0.7, clamp(shine * 2.0 + 0.12, 0.0, 0.9), pool);
  gl_FragColor = vec4(colour, weight * found);
}`;

// Each level of the glow: four soft taps, the first one keeping only what is brighter than white.
const POST_SHRINK = `
uniform sampler2D from;
uniform vec2 texel;
uniform float floor_;
varying vec2 vUv;
void main() {
  vec3 c = vec3(0.0);
  c += texture2D(from, vUv + texel * vec2(-1.0, -1.0)).rgb; c += texture2D(from, vUv + texel * vec2(1.0, -1.0)).rgb;
  c += texture2D(from, vUv + texel * vec2(-1.0, 1.0)).rgb; c += texture2D(from, vUv + texel * vec2(1.0, 1.0)).rgb;
  c = min(c * 0.25, vec3(30.0));
  if (floor_ > 0.0) { float b = max(c.r, max(c.g, c.b)); c *= max(0.0, b - floor_) / max(b, 1e-4); }
  gl_FragColor = vec4(c, 1.0);
}`;
const POST_GROW = `
uniform sampler2D from;
uniform vec2 texel;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(from, vUv).rgb * 4.0;
  c += (texture2D(from, vUv + vec2(texel.x, 0.0)).rgb + texture2D(from, vUv - vec2(texel.x, 0.0)).rgb + texture2D(from, vUv + vec2(0.0, texel.y)).rgb + texture2D(from, vUv - vec2(0.0, texel.y)).rgb) * 2.0;
  c += texture2D(from, vUv + texel).rgb + texture2D(from, vUv - texel).rgb + texture2D(from, vUv + vec2(texel.x, -texel.y)).rgb + texture2D(from, vUv + vec2(-texel.x, texel.y)).rgb;
  gl_FragColor = vec4(c / 16.0, 1.0);
}`;

const POST_FILM = `
uniform sampler2D colourMap, shadeMap, mirrorMap, glowMap, depthMap;
uniform vec2 texel, sunAt;
uniform vec3 rayColour;
uniform float exposure, bloom, contrast, saturation, warmth, vignette, grain, time, mirrors, view, rays;
varying vec2 vUv;
vec3 film(vec3 v) {
  const mat3 into = mat3(0.59719, 0.07600, 0.02840, 0.35458, 0.90834, 0.13383, 0.04823, 0.01566, 0.83777);
  const mat3 outOf = mat3(1.60475, -0.10208, -0.00327, -0.53108, 1.10813, -0.07276, -0.07367, -0.00605, 1.07602);
  v = into * (v / 0.6);
  v = (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081);
  return clamp(outOf * v, 0.0, 1.0);
}
void main() {
  vec3 c = texture2D(colourMap, vUv).rgb;
  vec4 shade = texture2D(shadeMap, vUv);
  // Very bright things (lamps, sky) are not dimmed by shade.
  float bright = smoothstep(1.0, 4.0, max(c.r, max(c.g, c.b)));
  c *= mix(shade.r, 1.0, bright);
  c += shade.gba * clamp(c * 2.0 + 0.04, 0.0, 1.0);
  if (mirrors > 0.0) { vec4 m = texture2D(mirrorMap, vUv); c = mix(c, m.rgb, m.a); }
  c += texture2D(glowMap, vUv).rgb * bloom;
  // Shafts of light: the open sky seen on the way from here to the sun, so whatever stands before it cuts them.
  if (rays > 0.0) {
    vec2 way = (sunAt - vUv) / 48.0, at = vUv + way * fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    float lit = 0.0, weight = 1.0, all = 0.0;
    for (int i = 0; i < 48; i++) {
      vec2 off = at - sunAt;
      lit += weight * step(0.99999, texture2D(depthMap, at).x) * smoothstep(0.55, 0.0, length(off));
      all += weight; weight *= 0.965; at += way;
    }
    c += rayColour * (lit / all) * rays * 0.3;
  }
  // A little sharpening against the softness of drawing small.
  vec3 near = texture2D(colourMap, vUv + vec2(texel.x, 0.0)).rgb + texture2D(colourMap, vUv - vec2(texel.x, 0.0)).rgb + texture2D(colourMap, vUv + vec2(0.0, texel.y)).rgb + texture2D(colourMap, vUv - vec2(0.0, texel.y)).rgb;
  float here = dot(texture2D(colourMap, vUv).rgb, vec3(0.3, 0.6, 0.1)), round = dot(near, vec3(0.3, 0.6, 0.1)) * 0.25;
  c *= clamp(1.0 + (here - round) / (here + round + 0.05) * 0.35, 0.85, 1.2);
  c = film(c * exposure);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, saturation);
  // Cool shadows against warm light.
  c += mix(vec3(-0.008, 0.002, 0.02), vec3(0.022, 0.006, -0.018), smoothstep(0.05, 0.7, l)) * warmth;
  c = pow(max(c, 0.0), vec3(1.0 / 2.2));
  c = mix(c, c * c * (3.0 - 2.0 * c), contrast);
  vec2 off = vUv - 0.5;
  c *= 1.0 - vignette * smoothstep(0.2, 0.85, dot(off, off) * 2.0);
  float n = fract(sin(dot(gl_FragCoord.xy + fract(time) * 61.7, vec2(12.9898, 78.233))) * 43758.5453);
  c += (n - 0.5) * grain;
  if (view > 0.5) c = vec3(shade.r);
  gl_FragColor = vec4(c, 1.0);
}`;

/** How sharp to draw next, from how long frames have been taking: eases down when slow and back up when quick. */
function postSharpness(scale, ms, target = 24, floor = 0.6) {
  // Far behind, one step of a tenth at a time would leave a slideshow on screen for a minute: go straight there.
  if (ms > target * 2) return Math.max(floor, Math.round(Math.min(scale - 0.1, scale * Math.sqrt(target / ms)) * 10) / 10);
  if (ms > target * 1.15) return Math.max(floor, Math.round((scale - 0.1) * 100) / 100);
  if (ms < target * 0.75) return Math.min(1, Math.round((scale + 0.1) * 100) / 100);
  return scale;
}

/**
 * const look = realLook(THREE, { renderer, scene, camera }); then look.render(dt) instead of renderer.render, and
 * look.setSize(w, h) on resize. wet: 0 to 1 mirrors level ground. quality 0, 1 or 2. auto keeps the frame rate by
 * drawing a little smaller when the device cannot keep up.
 */
function realLook(THREE, { renderer, scene, camera, quality = 1, auto = true, targetMs = 24, sun, shade = 1, contact = 0.55, bounce = 0.6, radius = 0.8, wet = 0, rays = 0, bloom = 0.12, threshold = 1.1, exposure, contrast = 0.22, saturation = 1.06, warmth = 0.7, vignette = 0.28, grain = 0.018 } = {}) {
  const set = { quality, auto, shade, contact, bounce, radius, wet, rays, bloom, threshold, contrast, saturation, warmth, vignette, grain, view: 0 };
  const flat = new THREE.BufferGeometry();
  flat.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  const screen = new THREE.Mesh(flat), stage = new THREE.Scene(), eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  screen.frustumCulled = false; stage.add(screen);
  const pass = (fragment, uniforms) => new THREE.ShaderMaterial({ vertexShader: POST_VERTEX, fragmentShader: fragment, uniforms: Object.fromEntries(Object.entries(uniforms).map(([k, v]) => [k, { value: v }])), depthTest: false, depthWrite: false });
  const place = () => ({ depthMap: null, projection: new THREE.Matrix4(), unproject: new THREE.Matrix4(), texel: new THREE.Vector2() });
  const passes = {
    shade: pass(POST_SHADE, { ...place(), colourMap: null, sunView: new THREE.Vector3(0, 1, 0), radius, strength: shade, contact, bounce }),
    smooth: pass(POST_SMOOTH, { ...place(), shadeMap: null, along: new THREE.Vector2() }),
    mirror: pass(POST_MIRROR, { ...place(), colourMap: null, world: new THREE.Matrix4(), upView: new THREE.Vector3(0, 1, 0), wet }),
    shrink: pass(POST_SHRINK, { from: null, texel: new THREE.Vector2(), floor_: 0 }),
    grow: pass(POST_GROW, { from: null, texel: new THREE.Vector2() }),
    film: pass(POST_FILM, { colourMap: null, shadeMap: null, mirrorMap: null, glowMap: null, depthMap: null, texel: new THREE.Vector2(), exposure: 1, bloom, contrast, saturation, warmth, vignette, grain, time: 0, mirrors: 0, view: 0, rays: 0, sunAt: new THREE.Vector2(0.5, 1), rayColour: new THREE.Color() }),
  };
  passes.grow.blending = THREE.AdditiveBlending; passes.grow.transparent = true;
  const buffer = (w, h, more = {}) => new THREE.WebGLRenderTarget(Math.max(1, w | 0), Math.max(1, h | 0), { type: THREE.HalfFloatType, depthBuffer: false, ...more });
  const size = new THREE.Vector2(), ahead = new THREE.Vector3(), toSun = new THREE.Vector3();
  let main = null, shadeA, shadeB, mirrorBuffer, glow = [], scale = 1, found = null, clock = 0, frames = 0, spent = 0, last = 0;

  function build() {
    release();
    renderer.getDrawingBufferSize(size);
    const w = Math.max(1, Math.round(size.x * scale)), h = Math.max(1, Math.round(size.y * scale));
    main = buffer(w, h, { depthBuffer: true, samples: set.quality > 0 ? 4 : 0, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
    const part = set.quality > 1 ? 0.75 : 0.5;
    shadeA = buffer(w * part, h * part); shadeB = buffer(w * part, h * part); mirrorBuffer = buffer(w * 0.5, h * 0.5);
    glow = [];
    for (let i = 0; i < 5; i += 1) glow.push(buffer(w / 2 ** (i + 1), h / 2 ** (i + 1)));
  }
  function release() {
    if (!main) return;
    main.depthTexture.dispose();
    for (const t of [main, shadeA, shadeB, mirrorBuffer, ...glow]) t.dispose();
    main = null;
  }
  const draw = (material, target) => { screen.material = material; renderer.setRenderTarget(target); renderer.render(stage, eye); };
  const aim = (material) => { const u = material.uniforms; u.depthMap.value = main.depthTexture; u.projection.value.copy(camera.projectionMatrix); u.unproject.value.copy(camera.projectionMatrixInverse); u.texel.value.set(1 / main.width, 1 / main.height); return u; };
  build();

  return {
    settings: set,
    get sharpness() { return scale; },
    set(more = {}) { const rebuild = more.quality !== undefined && more.quality !== set.quality; Object.assign(set, more); if (more.exposure !== undefined) exposure = more.exposure; if (rebuild) build(); },
    setSize(w, h) { renderer.setSize(w, h); build(); },
    render(dt = 1 / 60) {
      clock += dt;
      const stamp = globalThis.performance?.now() || 0;
      // Slow frames count too (only a hidden tab's long pause is left out), and a slow device is judged by time, not
      // by a number of frames it takes a minute to draw.
      if (last && stamp - last < 2000 && clock > 2) { spent += stamp - last; frames += 1; }
      last = stamp;
      if (frames >= 60 || (frames >= 4 && spent >= 1500)) {
        const ms = spent / frames, next = set.auto ? postSharpness(scale, ms, targetMs) : 1;
        // Already as small as it goes and still far behind: give up the edge smoothing and bounced light.
        const spare = set.auto && set.quality > 0 && next === scale && ms > targetMs * 2;
        frames = 0; spent = 0;
        if (spare) set.quality = 0;
        if (next !== scale || spare) { scale = next; build(); }
      }
      renderer.getDrawingBufferSize(passes.shrink.uniforms.texel.value);
      if (Math.abs(Math.round(passes.shrink.uniforms.texel.value.x * scale) - main.width) > 1) build();
      const autoClear = renderer.autoClear;
      renderer.autoClear = true;
      renderer.setRenderTarget(main); renderer.render(scene, camera);

      if (sun === undefined && !found) scene.traverse((o) => { if (o.isDirectionalLight && !found) found = o; });
      const light = sun === undefined ? found : sun;
      const s = aim(passes.shade);
      if (light?.isDirectionalLight) s.sunView.value.setFromMatrixPosition(light.matrixWorld).sub(light.target.position); else if (Array.isArray(light)) s.sunView.value.fromArray(light); else s.sunView.value.set(0.4, 0.8, 0.3);
      s.sunView.value.transformDirection(camera.matrixWorldInverse);
      s.colourMap.value = main.texture; s.radius.value = set.radius; s.strength.value = set.shade; s.contact.value = set.contact; s.bounce.value = set.quality > 0 ? set.bounce : 0;
      draw(passes.shade, shadeA);
      const b = aim(passes.smooth);
      b.shadeMap.value = shadeA.texture; b.along.value.set(1.5 / shadeA.width, 0); draw(passes.smooth, shadeB);
      b.shadeMap.value = shadeB.texture; b.along.value.set(0, 1.5 / shadeA.height); draw(passes.smooth, shadeA);

      const wetNow = set.quality > 0 ? set.wet : 0;
      if (wetNow > 0) {
        const m = aim(passes.mirror);
        m.colourMap.value = main.texture; m.world.value.copy(camera.matrixWorld); m.upView.value.set(0, 1, 0).transformDirection(camera.matrixWorldInverse); m.wet.value = wetNow;
        draw(passes.mirror, mirrorBuffer);
      }

      const down = passes.shrink.uniforms;
      let from = main;
      glow.forEach((to, i) => { down.from.value = from.texture; down.texel.value.set(0.5 / to.width, 0.5 / to.height); down.floor_.value = i ? 0 : set.threshold; draw(passes.shrink, to); from = to; });
      renderer.autoClear = false;
      for (let i = glow.length - 1; i > 0; i -= 1) { const up = passes.grow.uniforms; up.from.value = glow[i].texture; up.texel.value.set(1 / glow[i].width, 1 / glow[i].height); draw(passes.grow, glow[i - 1]); }
      renderer.autoClear = true;

      const f = passes.film.uniforms;
      f.colourMap.value = main.texture; f.shadeMap.value = shadeA.texture; f.mirrorMap.value = mirrorBuffer.texture; f.glowMap.value = glow[0].texture; f.texel.value.set(1 / main.width, 1 / main.height);
      f.exposure.value = exposure ?? renderer.toneMappingExposure ?? 1; f.bloom.value = set.bloom; f.contrast.value = set.contrast; f.saturation.value = set.saturation; f.warmth.value = set.warmth; f.vignette.value = set.vignette; f.grain.value = set.grain; f.time.value = clock; f.mirrors.value = wetNow; f.view.value = set.view;
      // The sun's place on the screen; the shafts fade as the view turns away from it.
      toSun.copy(s.sunView.value);
      f.rays.value = 0;
      if (set.rays > 0 && toSun.z < -0.05) {
        ahead.copy(toSun).multiplyScalar(1000).applyMatrix4(camera.projectionMatrix);
        f.sunAt.value.set(ahead.x * 0.5 + 0.5, ahead.y * 0.5 + 0.5);
        f.rays.value = set.rays * Math.min(1, (-toSun.z - 0.05) * 2);
        if (light?.color) f.rayColour.value.copy(light.color); else f.rayColour.value.setRGB(1, 0.92, 0.78);
        f.depthMap.value = main.depthTexture;
      }
      draw(passes.film, null);
      renderer.autoClear = autoClear;
    },
    dispose() { release(); flat.dispose(); for (const p of Object.values(passes)) p.dispose(); },
  };
}

/**
 * Takes the speckle out of a traced picture and leaves its edges: each point becomes the mean of the neighbours that
 * look like it, over widening rings (the à-trous filter). strength is how unlike a neighbour may be, in levels of 255.
 */
function denoise(data, width, height, { strength = 24, rounds = 3 } = {}) {
  let from = Uint8ClampedArray.from(data);
  const near = 1 / (2 * strength * strength), kernel = [0.375, 0.25, 0.0625];
  for (let round = 0; round < rounds; round += 1) {
    const to = Uint8ClampedArray.from(from), step = 1 << round;
    for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) {
      const at = (y * width + x) * 4, r = from[at], g = from[at + 1], b = from[at + 2];
      let sr = 0, sg = 0, sb = 0, all = 0;
      for (let j = -2; j <= 2; j += 1) {
        const yy = y + j * step; if (yy < 0 || yy >= height) continue;
        for (let k = -2; k <= 2; k += 1) {
          const xx = x + k * step; if (xx < 0 || xx >= width) continue;
          const n = (yy * width + xx) * 4, dr = from[n] - r, dg = from[n + 1] - g, db = from[n + 2] - b;
          const w = kernel[j < 0 ? -j : j] * kernel[k < 0 ? -k : k] * Math.exp(-(dr * dr + dg * dg + db * db) * near);
          sr += from[n] * w; sg += from[n + 1] * w; sb += from[n + 2] * w; all += w;
        }
      }
      to[at] = sr / all; to[at + 1] = sg / all; to[at + 2] = sb / all;
    }
    from = to;
  }
  return from;
}

/**
 * A still as a film renderer makes it: light is followed as it bounces, so shadows are soft, metal and glass reflect
 * what is really round them and colour spills from surface to surface. const still = await photoRender(THREE, { scene,
 * camera, onProgress }); then still.canvas, or still.url() to show or save. It draws on its own canvas and leaves the
 * game's renderer alone. The renderer (three-gpu-pathtracer, MIT) is fetched only when asked. Getting it ready takes up to
 * two or three minutes the first time on an ordinary laptop; the picture itself is quick after that, so keep the
 * returned draw(camera) for further views. Not for frames of play.
 */
async function photoRender(THREE, { scene, camera, width = 1280, height = 720, samples = 200, exposure = 1, sky = ['#7fa8e8', '#d8d2c4'], onProgress, library } = {}) {
  const made = library || await import(/* @vite-ignore */ /* webpackIgnore: true */ 'https://esm.sh/three-gpu-pathtracer@0.0.23?deps=three@0.188.0,three-mesh-bvh@0.7.8');
  const renderer = new THREE.WebGLRenderer({ preserveDrawingBuffer: true });
  renderer.setSize(width, height, false); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = exposure;
  const tracer = new made.WebGLPathTracer(renderer);
  Object.assign(tracer, { renderDelay: 0, fadeDuration: 0, minSamples: 1, dynamicLowRes: false, filterGlossyFactor: 0.5 });
  tracer.tiles.set(1, 1);
  // With no surroundings of its own a scene is lit by an open sky, so shade is not black and metal has something to show.
  let above;
  if (!scene.environment) { above = new made.GradientEquirectTexture(); above.topColor.set(sky[0]); above.bottomColor.set(sky[1]); above.update(); }
  const draw = async (view = camera, count = samples) => {
    const had = [scene.environment, scene.background];
    if (above) { scene.environment = above; if (!scene.background) scene.background = above; }
    try {
      view.updateMatrixWorld();
      tracer.setScene(scene, view);
      const stop = Date.now() + 600000;
      while (tracer.samples < count && Date.now() < stop) {
        tracer.renderSample();
        onProgress?.(Math.min(1, tracer.samples / count), tracer.isCompiling ? 'preparing' : 'rendering');
        await new Promise((next) => setTimeout(next, tracer.isCompiling ? 120 : 0));
      }
    } finally { [scene.environment, scene.background] = had; }
    return renderer.domElement;
  };
  await draw();
  // The picture without its speckle: url() gives this one. { clean: false } gives it as traced.
  const cleaned = () => {
    const out = document.createElement('canvas'); out.width = width; out.height = height;
    const c = out.getContext('2d', { willReadFrequently: true }); c.drawImage(renderer.domElement, 0, 0);
    const picture = c.getImageData(0, 0, width, height); picture.data.set(denoise(picture.data, width, height)); c.putImageData(picture, 0, 0);
    return out;
  };
  return { canvas: renderer.domElement, draw, cleaned, url: (type = 'image/png', { clean = true } = {}) => (clean ? cleaned() : renderer.domElement).toDataURL(type), dispose() { tracer.dispose(); above?.dispose(); renderer.dispose(); } };
}

export { realLook, photoRender, denoise };
// For tests only: not part of what an app imports.
export { postSharpness };
