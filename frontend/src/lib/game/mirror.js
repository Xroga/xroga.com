/*
 * Flat ground that mirrors what stands on it, where rain lies: the scene drawn once more from underneath and laid back
 * on the ground, sharp in the puddles and smeared by the surface between them.
 */
function mirrorRoad(THREE, renderer, scene, camera, { half = 200, wet = 1, mask, air, hide = [], geometry: shape, height = 0, share = 2, far }) {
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
  const geometry = shape || new THREE.PlaneGeometry(half * 2, half * 2).rotateX(-Math.PI / 2), mesh = new THREE.Mesh(geometry, material);
  mesh.position.y = shape ? 0 : height + 0.035; mesh.renderOrder = -1;
  return {
    mesh,
    off(value) { mesh.visible = !value; },
    rough(map) { material.uniforms.grain.value = map; material.uniforms.grainy.value = 1; },
    render() {
      renderer.getDrawingBufferSize(size);
      const w = Math.max(2, Math.floor(size.x / share)), h = Math.max(2, Math.floor(size.y / share));
      if (target.width !== w || target.height !== h) { target.setSize(w, h); material.uniforms.texel.value.set(1 / w, 1 / h); }
      camera.updateMatrixWorld(); camera.getWorldDirection(ahead);
      under.position.set(camera.position.x, height * 2 - camera.position.y, camera.position.z); under.up.set(0, -1, 0);
      under.lookAt(camera.position.x + ahead.x, height * 2 - camera.position.y - ahead.y, camera.position.z + ahead.z);
      // A nearer horizon costs much less and is hard to tell apart in a puddle.
      if (far) { under.fov = camera.fov; under.aspect = camera.aspect; under.near = camera.near; under.far = far; under.updateProjectionMatrix(); } else under.projectionMatrix.copy(camera.projectionMatrix);
      under.updateMatrixWorld();
      through.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(under.projectionMatrix).multiply(under.matrixWorldInverse);
      const shown = [mesh, ...hide.filter(Boolean)]; shown.forEach((o) => { o.visible = false; });
      const before = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
      renderer.setRenderTarget(target); renderer.render(scene, under); renderer.setRenderTarget(null);
      renderer.shadowMap.autoUpdate = before; shown.forEach((o) => { o.visible = true; });
    },
    dispose() { target.dispose(); geometry.dispose(); material.dispose(); mask.dispose(); },
  };
}

/* Where water stands: low places in a noise of the ground, the same picture for the same seed. */
function puddleMask(THREE, seed = 1) {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d'), image = g.createImageData(256, 256), turn = (seed % 97) * 0.37;
  const wave = (x, y, f) => Math.sin((x * f + Math.sin(y * f * 0.7 + turn) * 1.7) * 6.2832 / 256) * Math.sin((y * f + Math.sin(x * f * 0.9 - turn) * 1.4) * 6.2832 / 256);
  for (let y = 0; y < 256; y += 1) for (let x = 0; x < 256; x += 1) {
    const v = 0.5 + wave(x, y, 2) * 0.34 + wave(x + 61, y + 19, 5) * 0.22 + wave(x + 13, y + 97, 11) * 0.1, i = (y * 256 + x) * 4;
    image.data[i] = image.data[i + 1] = image.data[i + 2] = Math.max(0, Math.min(255, (v - 0.28) * 620)); image.data[i + 3] = 255;
  }
  g.putImageData(image, 0, 0);
  const map = new THREE.CanvasTexture(c); map.wrapS = map.wrapT = THREE.RepeatWrapping;
  return map;
}

/**
 * Rain-wet ground that mirrors the scene, in puddles and at a glance, for any flat floor or road:
 * const wet = wetGround(THREE, { renderer, scene, camera, size: 200 });  scene.add(wet.mesh);
 * each frame, before drawing: wet.render();   pass geometry (lying flat at height) for a road of its own shape.
 */
function wetGround(THREE, { renderer, scene, camera, size = 200, height = 0, wet = 1, geometry, hide, share, far, seed = 1, air } = {}) {
  const fog = scene.fog, seen = air || { color: fog?.color || new THREE.Color('#9aa4ac'), far: fog?.far || 600 };
  const made = mirrorRoad(THREE, renderer, scene, camera, { half: size / 2, height, wet, mask: puddleMask(THREE, seed), air: seen, hide: hide || [], geometry, share, far });
  return made;
}

export { wetGround };
// Used by cityWorld.
export { mirrorRoad, puddleMask };
