/**
 * Clouds, smoke, fire and nebulae with real depth: a grid of density, marched through by each ray and lit from the
 * sun's side. Xroga's own code; the idea of a density grid is that of OpenVDB.
 *
 * const sky = volume(THREE, { kind: 'cloud'|'smoke'|'fire'|'mist'|'nebula', size: [40, 10, 40], seed, density, colour,
 *   glow, steps, sun: [x, y, z] }); scene.add(sky.mesh); each frame sky.update(dt, camera). Set sky.mesh.position, and
 * sky.dispose() when done. Put it after the solid things: what stands inside it hides the whole of it at that point.
 */
const VOLUMES = {
  cloud: { size: [30, 9, 30], colour: '#ffffff', shade: '#7d8ba6', density: 4, cover: 0.34, soft: 0.3, rise: 0, drift: 0.012, glow: 0, tall: 0 },
  smoke: { size: [4, 8, 4], colour: '#9a948e', shade: '#2b2826', density: 3.5, cover: 0.2, soft: 0.34, rise: 0.12, drift: 0.015, glow: 0, tall: 1 },
  fire: { size: [2.4, 4, 2.4], colour: '#ffd24a', shade: '#e0340a', density: 6, cover: 0.22, soft: 0.24, rise: 0.55, drift: 0.02, glow: 1, tall: 1 },
  mist: { size: [40, 3, 40], colour: '#cfd8df', shade: '#9aa7b3', density: 1.2, cover: 0.2, soft: 0.6, rise: 0, drift: 0.008, glow: 0, tall: 0 },
  nebula: { size: [60, 40, 60], colour: '#ff7ad9', shade: '#2b3fbf', density: 1.6, cover: 0.3, soft: 0.42, rise: 0, drift: 0.003, glow: 0.8, tall: 0 },
};

/** A tileable cube of noise: the same seed gives the same cube. */
function densityGrid(side = 48, seed = 1) {
  const data = new Uint8Array(side * side * side);
  const hash = (x, y, z) => { let h = Math.imul(x ^ Math.imul(seed, 374761393), 668265263) ^ Math.imul(y, 2246822519) ^ Math.imul(z, 3266489917); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const soft = (t) => t * t * (3 - 2 * t), mix = (a, b, t) => a + (b - a) * t;
  const noise = (x, y, z, cells) => {
    const fx = (x / side) * cells, fy = (y / side) * cells, fz = (z / side) * cells, ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz), u = soft(fx - ix), v = soft(fy - iy), w = soft(fz - iz);
    const at = (i, j, k) => hash((ix + i) % cells, (iy + j) % cells, (iz + k) % cells);
    return mix(mix(mix(at(0, 0, 0), at(1, 0, 0), u), mix(at(0, 1, 0), at(1, 1, 0), u), v), mix(mix(at(0, 0, 1), at(1, 0, 1), u), mix(at(0, 1, 1), at(1, 1, 1), u), v), w);
  };
  let i = 0;
  for (let z = 0; z < side; z += 1) for (let y = 0; y < side; y += 1) for (let x = 0; x < side; x += 1) data[i++] = Math.round(255 * (noise(x, y, z, 3) * 0.55 + noise(x, y, z, 7) * 0.28 + noise(x, y, z, 15) * 0.17));
  return data;
}

function volume(THREE, options = {}) {
  const kind = VOLUMES[options.kind] ? options.kind : 'cloud', o = { ...VOLUMES[kind], steps: 40, seed: 1, sun: [0.4, 0.8, 0.3], ...options };
  const grid = new THREE.Data3DTexture(densityGrid(48, o.seed), 48, 48, 48);
  grid.format = THREE.RedFormat; grid.minFilter = grid.magFilter = THREE.LinearFilter; grid.wrapS = grid.wrapT = grid.wrapR = THREE.RepeatWrapping; grid.unpackAlignment = 1; grid.needsUpdate = true;
  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, transparent: true, depthWrite: false, side: THREE.BackSide,
    uniforms: { grid: { value: grid }, eye: { value: new THREE.Vector3() }, time: { value: 0 }, colour: { value: new THREE.Color(o.colour) }, shade: { value: new THREE.Color(o.shade) }, sun: { value: new THREE.Vector3(...o.sun).normalize() }, density: { value: o.density }, cover: { value: o.cover }, soft: { value: o.soft }, rise: { value: o.rise }, drift: { value: o.drift }, glow: { value: o.glow }, tall: { value: o.tall }, size: { value: new THREE.Vector3(...o.size) } },
    vertexShader: 'out vec3 place; void main() { place = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `precision highp float; precision highp sampler3D;
      uniform sampler3D grid; uniform vec3 eye, colour, shade, sun, size; uniform float time, density, cover, soft, rise, drift, glow, tall;
      in vec3 place; out vec4 pixel;
      // place runs from -0.5 to 0.5 in each direction of the box.
      float thick(vec3 p) {
        float longest = max(size.x, max(size.y, size.z));
        vec3 q = p * size / longest + vec3(time * drift, -time * rise * size.y / longest * 0.2, time * drift * 0.4);
        float n = texture(grid, q * 1.7).r * 0.56 + texture(grid, q * 4.3).r * 0.29 + texture(grid, q * 11.0).r * 0.15;
        // Rounded off toward the sides, and for a plume narrow below and thinning above.
        vec3 d = p * 2.0;
        float wide = tall > 0.5 ? mix(0.45, 1.0, p.y + 0.5) : 1.0;
        float edge = 1.0 - smoothstep(0.45, 1.0, length(vec3(d.x / wide, tall > 0.5 ? d.y * 0.7 : d.y, d.z / wide)));
        if (tall > 0.5) edge *= smoothstep(0.0, 0.12, p.y + 0.5) * (1.0 - smoothstep(0.2, 0.5, p.y));
        // The noise decides the outline; the rounded shape only says where it may be.
        return clamp((edge * 0.85 + (n - 0.5) * 3.6 - cover) / (soft * 2.4), 0.0, 1.0) * smoothstep(0.0, 0.2, edge);
      }
      void main() {
        vec3 way = normalize(place - eye);
        vec3 inv = 1.0 / way, a = (-0.5 - eye) * inv, b = (0.5 - eye) * inv, lo = min(a, b), hi = max(a, b);
        float from = max(max(lo.x, max(lo.y, lo.z)), 0.0), to = min(hi.x, min(hi.y, hi.z));
        if (to <= from) discard;
        float stride = (to - from) / float(STEPS);
        float t = from + stride * fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        vec4 sum = vec4(0.0);
        for (int i = 0; i < STEPS; i++) {
          vec3 p = eye + way * t;
          float here = thick(p);
          if (here > 0.003) {
            float lit = glow > 0.5 ? clamp(here * 1.4 - p.y, 0.0, 1.0) : clamp((here - thick(p + sun * 0.08)) * 2.2 + 0.55 + p.y * 0.35, 0.0, 1.0);
            float alpha = 1.0 - exp(-here * density * stride * length(way * size) / max(size.x, max(size.y, size.z)) * 6.0);
            vec3 c = mix(shade, colour, lit) * (1.0 + glow * here);
            sum.rgb += (1.0 - sum.a) * alpha * c;
            sum.a += (1.0 - sum.a) * alpha;
            if (sum.a > 0.97) break;
          }
          t += stride;
        }
        if (sum.a < 0.004) discard;
        pixel = vec4(sum.rgb / sum.a, sum.a);
      }`.replace(/STEPS/g, String(Math.round(o.steps))),
  });
  if (o.glow >= 0.5) material.blending = THREE.AdditiveBlending;
  const geometry = new THREE.BoxGeometry(1, 1, 1), mesh = new THREE.Mesh(geometry, material);
  mesh.scale.set(...o.size); mesh.renderOrder = 2;
  const inverse = new THREE.Matrix4();
  // The eye in the box's own measure, taken as it is drawn so that several cameras each see it right.
  mesh.onBeforeRender = (renderer, scene, camera) => { inverse.copy(mesh.matrixWorld).invert(); material.uniforms.eye.value.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inverse); material.uniformsNeedUpdate = true; };
  return {
    mesh, kind,
    update(dt = 1 / 60) { material.uniforms.time.value += dt; },
    set density(value) { material.uniforms.density.value = value; },
    get density() { return material.uniforms.density.value; },
    dispose() { geometry.dispose(); material.dispose(); grid.dispose(); mesh.removeFromParent(); },
  };
}

export { volume, densityGrid };
