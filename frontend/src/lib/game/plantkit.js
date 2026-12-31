/* global plantLibrary */
/*
 * Xroga's plant kit: grow one plant or plant whole fields, swaying in the wind.
 * plantLibrary(THREE) is WeedsJS plant geometry (MIT, Copyright (c) 2026 maxliebscher), bundled above this file's code.
 */
function plantKit(THREE) {
  const library = plantLibrary(THREE), catalog = library.plantCatalog, names = Object.keys(catalog);
  const shapes = new Map(), skins = new Map(), clock = { value: 0 }, wind = { value: 1 };
  const check = (name) => {
    if (Object.hasOwn(catalog, name)) return;
    const part = String(name).toLowerCase().slice(0, 4), near = names.filter((one) => one.toLowerCase().includes(part)).slice(0, 8);
    throw new Error(`No plant called "${name}". ${near.length ? `Near names: ${near.join(', ')}.` : 'The names are in plants.names.'}`);
  };
  /* season spring, summer, autumn or winter; maturity 0 young to 1 dried; growth 0 to 1; height in metres. */
  function geometry(name, { variant = 0, season = 'summer', detail = 'near', maturity, growth, height, fruit, wetness, seed } = {}) {
    check(name);
    const options = { variant: variant % (catalog[name].variants || 1), season, lod: detail };
    for (const [key, value] of Object.entries({ maturity, growth, height, fruit, wetness, seed })) if (value !== undefined) options[key] = value;
    const key = name + JSON.stringify(options);
    if (!shapes.has(key)) shapes.set(key, library.createPlantGeometry(name, options));
    return shapes.get(key);
  }
  function material(shape) {
    const roughness = shape.userData.material?.roughness ?? 0.85, key = roughness.toFixed(2);
    if (!skins.has(key)) {
      const skin = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness, metalness: 0 });
      skin.onBeforeCompile = (shader) => {
        shader.uniforms.plantClock = clock;
        shader.uniforms.plantWind = wind;
        shader.vertexShader = 'uniform float plantClock;\nuniform float plantWind;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef USE_INSTANCING
  vec3 plantAt = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#else
  vec3 plantAt = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
#endif
  float plantBend = max(position.y, 0.0);
  plantBend *= plantBend * plantWind * 0.05 / (1.0 + plantBend);
  transformed.x += (sin(plantClock * 1.7 + plantAt.x * 0.6 + plantAt.z * 0.4) + 0.3 * sin(plantClock * 4.1 + position.y * 7.0 + plantAt.x)) * plantBend;
  transformed.z += sin(plantClock * 1.3 + plantAt.z * 0.7) * plantBend * 0.6;`);
      };
      skins.set(key, skin);
    }
    return skins.get(key);
  }
  function plant(name, options = {}) {
    const shape = geometry(name, options), mesh = new THREE.Mesh(shape, material(shape));
    mesh.castShadow = options.shadow !== false;
    mesh.receiveShadow = true;
    return mesh;
  }
  /* spots [{ x, y, z, scale, turn }]: one instanced mesh for each variant, so thousands cost a few draw calls. */
  function field(name, spots, options = {}) {
    check(name);
    const group = new THREE.Group(), kinds = Math.min(options.variants || 3, catalog[name].variants || 1);
    const at = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3(), place = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0);
    const random = (n) => { const v = Math.sin(n * 91.7 + 3.1) * 43758.5453; return v - Math.floor(v); };
    for (let kind = 0; kind < kinds; kind += 1) {
      const mine = spots.filter((spot, i) => i % kinds === kind);
      if (!mine.length) continue;
      const shape = geometry(name, { ...options, variant: kind }), mesh = new THREE.InstancedMesh(shape, material(shape), mine.length);
      mine.forEach((spot, i) => {
        const n = i * kinds + kind, scale = spot.scale ?? 0.8 + random(n) * 0.45;
        place.compose(at.set(spot.x, spot.y || 0, spot.z), turn.setFromAxisAngle(up, spot.turn ?? random(n + 0.5) * Math.PI * 2), size.set(scale, scale, scale));
        mesh.setMatrixAt(i, place);
      });
      mesh.castShadow = options.shadow !== false;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
    return group;
  }
  return {
    names,
    has: (name) => Object.hasOwn(catalog, name),
    geometry,
    plant,
    field,
    /* Call once a frame: seconds since the start, and the wind from 0 to 3. */
    update(seconds, strength = 1) { clock.value = seconds; wind.value = strength; },
    dispose() { shapes.forEach((shape) => shape.dispose()); skins.forEach((skin) => skin.dispose()); shapes.clear(); skins.clear(); },
  };
}

export { plantKit };
