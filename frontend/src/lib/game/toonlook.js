/*
 * A finished cartoon look for any model or whole scene: soft bands of light with a coloured rim, smooth surfaces
 * instead of facets, and an ink outline that stays the same width on screen at any size. The idea of a smooth-normal
 * toon pass with ink follows GeoMeshy's toon renderer (MIT, Lucas Luchetta); the code is Xroga's own.
 */

/** One normal for every place in space, so a surface made of separate faces still shades and inks as one. */
function toonNormals(THREE, geometry) {
  const at = geometry.attributes.position, own = geometry.attributes.normal || (geometry.computeVertexNormals(), geometry.attributes.normal);
  const sums = new Map(), keys = new Array(at.count);
  for (let i = 0; i < at.count; i += 1) {
    const key = keys[i] = `${Math.round(at.getX(i) * 1e4)},${Math.round(at.getY(i) * 1e4)},${Math.round(at.getZ(i) * 1e4)}`;
    let sum = sums.get(key);
    if (!sum) sums.set(key, sum = [0, 0, 0]);
    sum[0] += own.getX(i); sum[1] += own.getY(i); sum[2] += own.getZ(i);
  }
  const smooth = new Float32Array(at.count * 3);
  for (let i = 0; i < at.count; i += 1) {
    const [x, y, z] = sums.get(keys[i]), long = Math.hypot(x, y, z) || 1;
    smooth.set([x / long, y / long, z / long], i * 3);
  }
  return new THREE.BufferAttribute(smooth, 3);
}

/** The normals to shade with: rounded where neighbouring faces nearly agree, unchanged at a hard edge or on a thin sheet. */
function toonShading(THREE, geometry) {
  const own = geometry.attributes.normal, round = geometry.attributes.toonNormal, out = new Float32Array(own.count * 3);
  for (let i = 0; i < own.count; i += 1) {
    const agree = own.getX(i) * round.getX(i) + own.getY(i) * round.getY(i) + own.getZ(i) * round.getZ(i);
    const from = agree > 0.7 ? round : own;
    out.set([from.getX(i), from.getY(i), from.getZ(i)], i * 3);
  }
  return new THREE.BufferAttribute(out, 3);
}

function toonRamp(THREE, bands) {
  const data = new Uint8Array(64 * 4);
  for (let i = 0; i < 64; i += 1) {
    const at = i / 63 * bands, step = Math.floor(at), soft = Math.min(1, (at - step) * 5);
    const level = Math.round(255 * Math.min(1, 0.42 + 0.58 * (step + soft * soft * (3 - 2 * soft)) / bands));
    data.set([level, level, level, 255], i * 4);
  }
  const map = new THREE.DataTexture(data, 64, 1);
  map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
  return map;
}

/** The outline: the back of a slightly larger shell, grown on the screen so near and far lines match. */
function toonInk(THREE, colour, width) {
  // Set a little behind the surface, so a thin wing or sheet is not painted over by its own line.
  const material = new THREE.MeshBasicMaterial({ color: colour, side: THREE.BackSide, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 8 });
  const uniforms = { inkWidth: { value: width } };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 toonNormal; uniform float inkWidth;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec3 inkNormal = toonNormal;
        #ifdef USE_SKINNING
          inkNormal = vec4(skinMatrix * vec4(inkNormal, 0.0)).xyz;
        #endif
        #ifdef USE_INSTANCING
          inkNormal = mat3(instanceMatrix) * inkNormal;
        #endif
        vec3 inkView = normalize(normalMatrix * inkNormal);
        gl_Position.xy += normalize(inkView.xy + 1e-5) * inkWidth * clamp(5.0 / gl_Position.w, 0.3, 1.0) * gl_Position.w * vec2(projectionMatrix[0][0] / projectionMatrix[1][1], 1.0);`);
  };
  material.customProgramCacheKey = () => 'xroga-ink';
  material.userData.uniforms = uniforms;
  return material;
}

/**
 * Gives everything under `root` the cartoon look. Call it once the meshes are there. `outline` is the line width as a
 * share of the screen height (0 for none); `bands` how many steps of light; `rim` the colour of the edge light.
 * Returns { outlines, setOutline(width), dispose() }.
 */
function cartoonLook(THREE, root, { outline = 0.0045, ink = '#231a22', bands = 3, rim = '#ffffff', rimStrength = 0.22, smooth = true } = {}) {
  const ramp = toonRamp(THREE, bands), line = toonInk(THREE, ink, outline), outlines = [], restore = [];
  const rimColour = new THREE.Color(rim), meshes = [], made = new Map();
  const fuzz = [];
  // Layers of fur drawn over a body belong to a real coat: a cartoon has its plain surface.
  root.traverse((part) => { if (!part.isMesh || part.userData.toon || !part.geometry?.attributes.position) return; if ([].concat(part.material).some((m) => m.userData.fuzz)) { if (part.visible) { fuzz.push(part); part.visible = false; } } else meshes.push(part); });
  const toon = (source) => {
    if (made.has(source)) return made.get(source);
    // A thin membrane, fin or sheet lights itself its own way; a flat toon colour and a line turn it into a black blade.
    if (source.userData.sheet) return source;
    // Glass, additive glows, sprites and custom shaders keep what they were given.
    if (!source.isMeshStandardMaterial && !source.isMeshLambertMaterial && !source.isMeshPhongMaterial && !source.isMeshBasicMaterial) return source;
    const material = new THREE.MeshToonMaterial({ color: source.color, map: source.map, gradientMap: ramp, vertexColors: source.vertexColors, side: source.side, transparent: source.transparent, opacity: source.opacity, alphaTest: source.alphaTest });
    if (source.emissive) { material.emissive.copy(source.emissive); material.emissiveIntensity = source.emissiveIntensity; material.emissiveMap = source.emissiveMap; }
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { toonRim: { value: rimColour }, toonRimStrength: { value: rimStrength } });
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 toonRim; uniform float toonRimStrength;')
        .replace('#include <opaque_fragment>', 'outgoingLight += toonRim * smoothstep(0.62, 0.86, 1.0 - abs(dot(normal, normalize(vViewPosition)))) * toonRimStrength;\n#include <opaque_fragment>');
    };
    // Only the far side casts into the shadow map, or the hard bands show the model's shadow on itself in patches.
    material.shadowSide = THREE.BackSide;
    material.customProgramCacheKey = () => 'xroga-toon';
    made.set(source, material);
    return material;
  };
  for (const mesh of meshes) {
    const geometry = mesh.geometry, before = mesh.material, normal = geometry.attributes.normal;
    if (!geometry.attributes.toonNormal) geometry.setAttribute('toonNormal', toonNormals(THREE, geometry));
    if (smooth && geometry.attributes.normal) geometry.setAttribute('normal', toonShading(THREE, geometry));
    mesh.material = Array.isArray(before) ? before.map(toon) : toon(before);
    mesh.userData.toon = true;
    // A cartoon body takes no shadow of its own (it still casts one on the ground): hard bands turn it into dirty patches.
    const shaded = mesh.receiveShadow; mesh.receiveShadow = false;
    restore.push(() => { mesh.receiveShadow = shaded; mesh.material = before; if (normal) geometry.setAttribute('normal', normal); delete mesh.userData.toon; });
    const solid = [].concat(before).every((m) => !m.transparent && !m.userData.sheet);
    if (!outline || !solid) continue;
    let shell;
    if (mesh.isSkinnedMesh) {
      shell = new THREE.SkinnedMesh(geometry, line);
      shell.bindMode = mesh.bindMode; shell.bind(mesh.skeleton, mesh.bindMatrix);
    } else if (mesh.isInstancedMesh) {
      shell = new THREE.InstancedMesh(geometry, line, mesh.count);
      shell.instanceMatrix = mesh.instanceMatrix;
    } else shell = new THREE.Mesh(geometry, line);
    shell.userData.toon = true; shell.userData.ink = true;
    shell.morphTargetInfluences = mesh.morphTargetInfluences; shell.morphTargetDictionary = mesh.morphTargetDictionary;
    shell.frustumCulled = mesh.frustumCulled; shell.raycast = () => {};
    // The line has no size of its own: whoever measures the model measures the model.
    if (mesh.isSkinnedMesh) { shell.computeBoundingBox = () => { mesh.computeBoundingBox(); shell.boundingBox = mesh.boundingBox; }; shell.computeBoundingSphere = () => { mesh.computeBoundingSphere(); shell.boundingSphere = mesh.boundingSphere; }; }
    mesh.add(shell);
    outlines.push(shell);
  }
  return {
    outlines,
    setOutline(width) { line.userData.uniforms.inkWidth.value = width; for (const shell of outlines) shell.visible = width > 0; },
    dispose() {
      for (const shell of outlines) shell.parent?.remove(shell);
      for (const undo of restore) undo();
      for (const part of fuzz) part.visible = true;
      for (const material of made.values()) material.dispose();
      line.dispose(); ramp.dispose();
    },
  };
}

export { cartoonLook };
