/**
 * Rock for any world: cliffs, arches, basalt columns, towers, slot corridors, sea stacks, mesas and loose stones,
 * built from a seed by GeoloJS. `lib` is the library (compile, formations, piece, geometry); `THREE` is the game's.
 */
function geologyKit(THREE, lib, options = {}) {
  const ground = options.ground || (() => 0);
  const stoneKinds = ['field', 'boulder', 'slab', 'talus', 'pebble', 'chip', 'menhir', 'capstone'];

  // One tiling grain, made here: a normal in RGB and its height in A.
  const grain = (() => {
    const n = 256, height = new Float32Array(n * n), data = new Uint8Array(n * n * 4);
    let s = 7; const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let cells = 4, weight = 0.5; cells <= 128; cells *= 2, weight *= 0.62) {
      const lattice = Array.from({ length: cells * cells }, random);
      const pick = (i, j) => lattice[(j % cells) * cells + (i % cells)];
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const u = (x / n) * cells, v = (y / n) * cells, i = Math.floor(u), j = Math.floor(v);
        const a = (u - i) * (u - i) * (3 - 2 * (u - i)), b = (v - j) * (v - j) * (3 - 2 * (v - j));
        const value = (pick(i, j) * (1 - a) + pick(i + 1, j) * a) * (1 - b) + (pick(i, j + 1) * (1 - a) + pick(i + 1, j + 1) * a) * b;
        height[y * n + x] += (cells < 32 ? 1 - Math.abs(value * 2 - 1) : value) * weight;
      }
    }
    const at = (x, y) => height[((y + n) % n) * n + ((x + n) % n)];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * 5, dy = (at(x, y + 1) - at(x, y - 1)) * 5, l = Math.hypot(dx, dy, 1);
      data.set([128 - (dx / l) * 127, 128 - (dy / l) * 127, 128 + 127 / l, Math.min(255, at(x, y) * 190)], (y * n + x) * 4);
    }
    const map = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
    map.wrapS = map.wrapT = THREE.RepeatWrapping; map.magFilter = THREE.LinearFilter;
    map.minFilter = THREE.LinearMipmapLinearFilter; map.generateMipmaps = true; map.anisotropy = 8; map.needsUpdate = true;
    return map;
  })();

  function material(moss = 0, metres = 1.3) {
    const stone = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    stone.onBeforeCompile = (shader) => {
      shader.uniforms.uGrain = { value: grain };
      shader.uniforms.uGrainScale = { value: 1 / metres };
      shader.uniforms.uMoss = { value: moss };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vRockAt;\nvarying vec3 vRockUp;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vec4 rockAt = vec4(transformed, 1.0); vec3 rockUp = objectNormal;
          #ifdef USE_INSTANCING
          rockAt = instanceMatrix * rockAt; rockUp = mat3(instanceMatrix) * rockUp;
          #endif
          vRockAt = (modelMatrix * rockAt).xyz; vRockUp = normalize(mat3(modelMatrix) * rockUp);`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D uGrain; uniform float uGrainScale; uniform float uMoss;
          varying vec3 vRockAt; varying vec3 vRockUp;
          vec4 rockGrain(vec3 p, vec3 w) { return texture2D(uGrain, p.zy) * w.x + texture2D(uGrain, p.xz) * w.y + texture2D(uGrain, p.xy) * w.z; }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 rockW = pow(abs(normalize(vRockUp)), vec3(4.0)); rockW /= rockW.x + rockW.y + rockW.z;
          float fine = rockGrain(vRockAt * uGrainScale, rockW).a;
          float broad = rockGrain(vRockAt * uGrainScale * 0.11, rockW).a;
          diffuseColor.rgb *= (0.45 + 0.85 * fine) * (0.65 + 0.55 * broad);
          float streak = texture2D(uGrain, vec2((vRockAt.x + vRockAt.z) * 0.21, vRockAt.y * 0.02)).a;
          diffuseColor.rgb *= 1.0 - smoothstep(0.55, 0.85, streak) * 0.35 * (1.0 - rockW.y);
          float mossed = uMoss * smoothstep(0.45, 0.85, normalize(vRockUp).y + (broad - 0.55) * 1.4 + (fine - 0.5) * 0.6);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.11, 0.02) * (0.5 + 1.4 * fine), clamp(mossed, 0.0, 1.0));`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          {
            vec3 q = vRockAt * uGrainScale, n = normalize(vRockUp);
            vec3 ax = texture2D(uGrain, q.zy).xyz * 2.0 - 1.0, ay = texture2D(uGrain, q.xz).xyz * 2.0 - 1.0, az = texture2D(uGrain, q.xy).xyz * 2.0 - 1.0;
            vec3 bend = vec3(0.0, ax.y, ax.x) * rockW.x + vec3(ay.x, 0.0, ay.y) * rockW.y + vec3(az.x, az.y, 0.0) * rockW.z;
            normal = normalize(normal + (viewMatrix * vec4(bend * 1.1, 0.0)).xyz);
          }`);
    };
    stone.customProgramCacheKey = () => 'xroga-rock';
    return stone;
  }

  const shadowed = (mesh) => { mesh.castShadow = true; mesh.receiveShadow = true; return mesh; };
  let made = 0;

  function formation(kind, choices) {
    const type = lib.formations[kind];
    const form = choices.form && type.forms[choices.form] ? choices.form : Object.keys(type.forms)[0];
    const at = choices.at || { x: 0, z: 0 }, heading = choices.heading || 0;
    const seed = Number.isFinite(choices.seed) ? choices.seed : ++made * 101;
    const spec = { id: 'rock', kind, form, seed };
    if (choices.size) spec.size = choices.size.map((v) => Math.min(32, Math.max(0.2, v)));
    if (Number.isFinite(choices.process)) spec[form === 'trovant' ? 'growth' : type.process] = Math.min(1, Math.max(0, choices.process));
    const stone = material(choices.moss || 0);
    const object = new THREE.LOD();
    let info;
    ['near', 'mid', 'far'].forEach((lod, level) => {
      const site = lib.compile({ seed, lod, formations: [spec] });
      const group = new THREE.Group();
      for (const cell of site.cells) group.add(shadowed(new THREE.Mesh(lib.geometry(cell), stone)));
      object.addLevel(group, [0, 45, 110][level]);
      if (!level) info = site.objects[0];
    });
    object.position.set(at.x, ground(at.x, at.z), at.z);
    object.rotation.y = heading;
    const c = Math.cos(heading), s = Math.sin(heading), base = object.position.y;
    const place = (x, z) => [at.x + c * x + s * z, at.z - s * x + c * z];
    const colliders = info.colliders.map((prism) => ({ footprint: prism.footprint.map(([x, z]) => place(x, z)), bottom: base + prism.bottom, top: base + prism.top }));
    const [px, pz] = place(info.peak[0], info.peak[2]);
    return { kind, form, object, colliders, peak: new THREE.Vector3(px, base + info.peak[1], pz), blocked: (x, z, radius = 0.4, y) => blockedBy(colliders, x, z, radius, y === undefined ? ground(x, z) : y),
      dispose: () => object.traverse((o) => o.geometry && o.geometry.dispose()) };
  }

  // A convex footprint blocks a body of this radius standing at height y.
  function blockedBy(colliders, x, z, radius, y) {
    return colliders.some(({ footprint, bottom, top }) => {
      if (top < y + 0.15 || bottom > y + 1.8) return false;
      let inside = false;
      for (let i = 0, j = footprint.length - 1; i < footprint.length; j = i++) {
        const [ax, az] = footprint[i], [bx, bz] = footprint[j];
        if ((az > z) !== (bz > z) && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
        const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2 || 1)));
        if (Math.hypot(x - ax - t * (bx - ax), z - az - t * (bz - az)) < radius) return true;
      }
      return inside;
    });
  }

  /** Loose stones strewn over the ground: a few shapes, drawn many times. */
  function stones(choices = {}) {
    const kind = stoneKinds.includes(choices.kind) ? choices.kind : 'boulder';
    const rock = choices.rock || 'granite';
    const count = Math.max(1, Math.floor(choices.count || 60)), radius = choices.radius || 25, at = choices.at || { x: 0, z: 0 };
    const [small, large] = choices.size || [0.3, 1.6];
    let s = (Math.floor(Number.isFinite(choices.seed) ? choices.seed : ++made * 101) % 2147483646) + 1;
    const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const stone = material(choices.moss || 0, 0.9);
    const object = new THREE.Group();
    const shapes = Math.min(6, count), dummy = new THREE.Object3D(), positions = [];
    for (let shape = 0; shape < shapes; shape++) {
      const site = lib.compile({ seed: s + shape, lod: 'near', rock, pieces: [{ id: 'stone', kind, size: [1, 0.55 + random() * 0.3, 0.8 + random() * 0.3] }] });
      const geometry = lib.geometry(site.cells[0]);
      geometry.computeBoundingBox();
      const middle = geometry.boundingBox.getCenter(new THREE.Vector3()), tall = geometry.boundingBox.max.y - geometry.boundingBox.min.y;
      geometry.translate(-middle.x, -geometry.boundingBox.min.y - tall * 0.22, -middle.z);
      const copies = Math.floor(count / shapes) + (shape < count % shapes ? 1 : 0);
      const mesh = shadowed(new THREE.InstancedMesh(geometry, stone, copies));
      for (let i = 0; i < copies; i++) {
        const r = radius * Math.sqrt(random()), a = random() * Math.PI * 2, x = at.x + r * Math.cos(a), z = at.z + r * Math.sin(a);
        const scale = small + (large - small) * random() ** 3;
        dummy.position.set(x, ground(x, z), z);
        dummy.rotation.set((random() - 0.5) * 0.25, random() * Math.PI * 2, (random() - 0.5) * 0.25);
        dummy.scale.setScalar(scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        positions.push({ x, y: dummy.position.y, z, size: scale });
      }
      mesh.computeBoundingSphere();
      object.add(mesh);
    }
    return { kind, object, positions, dispose: () => object.traverse((o) => o.geometry && o.geometry.dispose()) };
  }

  return {
    kinds: () => Object.fromEntries(Object.entries(lib.formations).map(([kind, type]) => [kind, Object.keys(type.forms)])),
    stoneKinds: () => [...stoneKinds],
    create(kind, choices = {}) {
      if (lib.formations[kind]) return formation(kind, choices);
      // A form's own name ("seaStack", "mesa", "organ") finds its family.
      const family = Object.keys(lib.formations).find((key) => lib.formations[key].forms[kind]);
      if (family) return formation(family, { ...choices, form: kind });
      return stones({ count: 1, radius: 0, size: [1.5, 1.5], ...choices, kind });
    },
    stones,
    material,
  };
}
export { geologyKit };
