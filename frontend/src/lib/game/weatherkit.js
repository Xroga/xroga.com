// The part of xroga-weather a game calls. It is pasted after the AllWeatherJS bundle by scripts/xroga/vendor-weather.mjs,
// which provides weatherLibrary(THREE), XROGA_SKY_WORKERS and XROGA_WEATHER_AUDIO.

function weatherKit(THREE, options = {}) {
  const lib = weatherLibrary(THREE);
  const { scene, camera, renderer } = options;
  if (!scene || !camera || !renderer) throw new TypeError('weatherKit needs { scene, renderer, camera }.');
  const groundAt = options.ground || (() => 0);
  const seed = options.seed === undefined ? 1 : options.seed | 0;
  let sound = null, heard = null;
  const weather = lib.createWeather({
    preset: options.preset || 'fair', hour: options.hour === undefined ? 16 : options.hour, seed,
    transition: options.transition === undefined ? 3 : options.transition, timeScale: options.timeScale === undefined ? 1 : options.timeScale,
    onLightning: (flash) => { if (heard) heard(flash); if (sound) sound.lightning(flash, camera.position); },
  });
  if (renderer.toneMapping === THREE.NoToneMapping) renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const drops = lib.createPrecipitation({ scene, groundAt, seed });
  const bolts = lib.createLightning({ scene, seed, groundAt });
  const lights = options.lights !== false;
  const sun = lights ? new THREE.DirectionalLight(0xffffff, 3) : null;
  const fill = lights ? new THREE.HemisphereLight(0xffffff, 0x46402f, 1) : null;
  const fog = lights ? new THREE.FogExp2(0x9fb4cc, 0.001) : null;
  if (lights) {
    renderer.shadowMap.enabled = true;
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0002;
    sun.shadow.normalBias = 0.02;
    const reach = options.shadowRange || 45;
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: reach * 6 });
    sun.shadow.camera.updateProjectionMatrix();
    scene.add(sun, sun.target, fill);
    scene.fog = fog;
  }

  let sky = null;
  const ready = lib.createWeatherSky({ scene, renderer, camera, quality: options.quality || 'medium' })
    .then((made) => { sky = made; return true; })
    .catch((error) => {
      // A device that cannot draw the clouds still gets the light, the rain and a plain sky.
      console.warn('weatherKit: the cloud sky is not available here: ' + error.message);
      return false;
    });

  const eye = new THREE.Vector3(), ahead = new THREE.Vector3();
  const api = {
    ready,
    sun,
    fill,
    get state() { return weather.state; },
    set(preset) { weather.set(preset); },
    setHour(hour) { weather.setHour(hour); },
    onLightning(callback) { heard = callback; },
    // Browsers allow sound only after a click or a key press: call this from one.
    async play(volume = 0.7) {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return false;
      if (!sound) {
        const context = new Context();
        sound = lib.createWeatherSound(context, { seed, volume, workletURL: XROGA_WEATHER_AUDIO() });
        api.audio = context;
      }
      await api.audio.resume();
      return sound.play(weather.state);
    },
    update(dt) {
      camera.getWorldPosition(eye);
      const state = weather.update(Math.min(0.1, Math.max(0, dt || 0)), eye);
      if (sky) sky.update(state);
      else if (!scene.background || scene.background.isColor) scene.background = (scene.background || new THREE.Color()).setRGB(state.horizon.r, state.horizon.g, state.horizon.b);
      drops.update(camera, state, dt);
      bolts.update(camera, state);
      if (sound) sound.update(state);
      if (lights) {
        const night = state.night > 0.7;
        const from = night ? state.moon : state.sun;
        // Shadows follow what the camera is looking at.
        camera.getWorldDirection(ahead);
        sun.target.position.copy(eye).addScaledVector(ahead, (options.shadowRange || 45) * 0.5);
        sun.target.position.y = groundAt(sun.target.position.x, sun.target.position.z);
        sun.position.set(from.x, Math.max(0.08, from.y), from.z).normalize().multiplyScalar((options.shadowRange || 45) * 3).add(sun.target.position);
        if (night) { sun.color.setRGB(0.55, 0.68, 1); sun.intensity = 0.6 * state.moonlight; }
        else { sun.color.setRGB(state.tint.r, state.tint.g, state.tint.b); sun.intensity = 3.4 * state.sunlight; }
        const since = state.time - state.flash.time;
        const flash = since >= 0 && since < 0.5 ? state.flash.strength * Math.exp(-since * 9) : 0;
        fill.color.setRGB(state.horizon.r, state.horizon.g, state.horizon.b).lerp(new THREE.Color(1, 1, 1), 0.25);
        // The sky lights the ground too: without this much, dusk and storms go black and nothing can be played.
        fill.intensity = 0.55 + 3.6 * state.ambient + 5 * flash;
        fog.color.setRGB(state.horizon.r, state.horizon.g, state.horizon.b);
        fog.density = 0.0006 + 0.03 * state.fog + 0.004 * state.rain + 0.006 * state.snow;
      }
      return state;
    },
    dispose() {
      if (sky) sky.dispose();
      drops.dispose(); bolts.dispose();
      if (sound) { sound.stop(); api.audio.close(); }
      if (lights) { scene.remove(sun, sun.target, fill); if (scene.fog === fog) scene.fog = null; }
    },
  };
  return api;
}

export { weatherKit };
