/**
 * Films and a film look for scenes made here: Xroga's own code, plain JavaScript, no download. A film is a list of shots;
 * any moment of it can be asked for, so it plays, scrubs and records the same. three.js is handed in.
 */

const smoothShot = (t) => t * t * (3 - 2 * t);
const EASES = { even: (t) => t, soft: smoothShot, in: (t) => t * t * t, out: (t) => 1 - (1 - t) ** 3 };
const between = (a, b, t) => a.map((v, i) => v + ((b ?? a)[i] - v) * t);
const two = (v, t) => (Array.isArray(v) ? v[0] + (v[1] - v[0]) * t : v);

/**
 * film(camera, shots, { over: element }). A shot: { for: seconds, from: [x, y, z], to, look: [x, y, z], lookTo, around:
 * [x, y, z], radius: 6 or [from, to], angle: [from, to] in degrees, high, lens: 35 or [from, to] (mm), ease: 'soft',
 * words: 'a spoken line', who: 'its speaker', title: 'large words', fade: seconds, shake, act(seconds in the shot,
 * film seconds) }. onShot(shot, index) is told as each shot begins while playing. seek(seconds) sets the camera, the words and the dark; act() should set its actors from the time
 * alone. play(draw) runs it, stop() ends, long is its length, onEnd is called once.
 */
function film(camera, shots, { over, onEnd, onShot } = {}) {
  const starts = []; let long = 0;
  for (const shot of shots) { starts.push(long); long += shot.for ?? 3; }
  let dark, line, head;
  if (over) {
    const page = over.ownerDocument, make = (css) => { const el = page.createElement('div'); el.style.cssText = css; over.append(el); return el; };
    dark = make('position:absolute;inset:0;background:#000;opacity:0;pointer-events:none');
    head = make('position:absolute;left:6%;right:6%;top:38%;text-align:center;color:#fff;font:700 clamp(24px,6vw,64px) system-ui,sans-serif;letter-spacing:.04em;text-shadow:0 2px 18px #000;pointer-events:none');
    line = make('position:absolute;left:8%;right:8%;bottom:9%;text-align:center;color:#fff;font:500 clamp(14px,2.4vw,24px) system-ui,sans-serif;text-shadow:0 1px 4px #000,0 0 12px #000;pointer-events:none');
    line.setAttribute('aria-live', 'polite');
  }
  let frame = 0, started = 0;
  const me = {
    long, shots, time: 0, onEnd,
    at(seconds) { const t = Math.min(long, Math.max(0, seconds)); let i = shots.length - 1; while (i > 0 && starts[i] > t) i -= 1; return { index: i, shot: shots[i], inside: t - starts[i], time: t }; },
    seek(seconds) {
      const { index, shot, inside, time } = me.at(seconds), length = shot.for ?? 3, raw = length ? Math.min(1, inside / length) : 1, t = (EASES[shot.ease] || EASES.soft)(raw);
      me.time = time;
      shot.act?.(inside, time);
      const aim = shot.around && !shot.look ? shot.around : shot.look ? between(shot.look, shot.lookTo, t) : [0, 0, 0];
      let place;
      if (shot.around) {
        const angle = (two(shot.angle ?? 0, t) * Math.PI) / 180, radius = two(shot.radius ?? 6, t);
        place = [shot.around[0] + Math.sin(angle) * radius, shot.around[1] + two(shot.high ?? 1.6, t), shot.around[2] + Math.cos(angle) * radius];
      } else place = between(shot.from ?? [0, 2, 8], shot.to, t);
      const shake = shot.shake || 0, wob = (f) => Math.sin(time * f) * shake * 0.05;
      camera.position.set(place[0] + wob(23), place[1] + wob(31), place[2] + wob(19));
      camera.lookAt(aim[0], aim[1], aim[2]);
      if (shot.lens !== undefined && camera.isPerspectiveCamera !== false) { camera.fov = (2 * Math.atan(12 / two(shot.lens, t)) * 180) / Math.PI; camera.updateProjectionMatrix?.(); }
      const fade = shot.fade || 0, black = fade ? Math.max(0, 1 - Math.min(inside, length - inside) / fade) : 0;
      const shown = { index, title: shot.title || '', words: shot.words ? (shot.who ? `${shot.who}: ${shot.words}` : shot.words) : '', dark: black };
      if (over) { dark.style.opacity = String(black); head.textContent = shown.title; line.textContent = shown.words; }
      return shown;
    },
    play(draw, { loop = false, from = 0, clock = globalThis } = {}) {
      me.stop(); started = 0; let playing = -1;
      const step = (now) => {
        if (!started) started = now - from * 1000;
        let t = (now - started) / 1000;
        if (t >= long && loop) { started = now; t = 0; }
        const shown = me.seek(t); if (shown.index !== playing) { playing = shown.index; onShot?.(shots[playing], playing); } draw?.(shown, me.time);
        if (t >= long && !loop) { frame = 0; me.onEnd?.(); return; }
        frame = clock.requestAnimationFrame(step);
      };
      frame = clock.requestAnimationFrame(step);
    },
    stop() { if (frame) globalThis.cancelAnimationFrame?.(frame); frame = 0; },
    /** The spoken lines as a subtitle file. */
    subtitles() {
      const stamp = (s) => new Date(Math.round(s * 1000)).toISOString().slice(11, 23).replace('.', ',');
      return shots.map((shot, i) => ({ shot, i })).filter(({ shot }) => shot.words).map(({ shot, i }, n) => `${n + 1}\n${stamp(starts[i])} --> ${stamp(starts[i] + (shot.for ?? 3))}\n${shot.who ? `${shot.who}: ` : ''}${shot.words}\n`).join('\n');
    },
  };
  return me;
}

/**
 * The look of a film over a three.js scene: const look = grade(THREE, renderer, { glow: 0.6, edge: 0.35, warm: 0.1,
 * contrast: 1.08, colour: 1.05, grain: 0.03, bars: 0, lift: [0, 0, 0], gamma: [1, 1, 1], gain: [1, 1, 1], focus: 0,
 * aperture: 0.6 }). focus is the distance in metres that stays sharp, the rest blurring as through a lens. look.render(scene, camera, seconds) instead of
 * renderer.render; look.set({...}) any time. Light spills from bright places, corners darken, and bars frames it as
 * cinema. On a slow device set glow to 0 or call renderer.render.
 */
function grade(THREE, renderer, options = {}) {
  const o = { glow: 0.6, edge: 0.35, warm: 0.1, contrast: 1.08, colour: 1.05, grain: 0.03, bars: 0, lift: [0, 0, 0], gamma: [1, 1, 1], gain: [1, 1, 1], focus: 0, aperture: 0.6, ...options };
  const triple = (value) => new THREE.Vector3(...(Array.isArray(value) ? value : [value, value, value]));
  const uniforms = { map: { value: null }, texel: { value: new THREE.Vector2(1, 1) }, time: { value: 0 }, ...Object.fromEntries(['glow', 'edge', 'warm', 'contrast', 'colour', 'grain', 'bars', 'focus', 'aperture'].map((k) => [k, { value: o[k] }])), lift: { value: triple(o.lift) }, gamma: { value: triple(o.gamma) }, gain: { value: triple(o.gain) }, depth: { value: null }, range: { value: new THREE.Vector2(0.1, 1000) } };
  const material = new THREE.ShaderMaterial({
    uniforms, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `uniform sampler2D map; uniform vec2 texel; uniform float time, glow, edge, warm, contrast, colour, grain, bars, focus, aperture; uniform vec3 lift, gamma, gain; uniform sampler2D depth; uniform vec2 range; varying vec2 at;
      float away(vec2 p) { float z = texture2D(depth, p).x * 2.0 - 1.0; return 2.0 * range.x * range.y / (range.y + range.x - z * (range.y - range.x)); }
      // How far a point is out of focus, 0 sharp to 1, as a lens with this opening would see it.
      float soft(vec2 p) { return clamp(abs(1.0 - focus / away(p)) * aperture, 0.0, 1.0); }
      vec3 bright(vec2 p) { vec3 c = texture2D(map, p).rgb; return max(c - 0.75, 0.0) * 4.0; }
      void main() {
        vec3 c = texture2D(map, at).rgb;
        if (focus > 0.0) {
          float mine = soft(at); vec3 sum = c; float weight = 1.0;
          for (int i = 1; i < 48; i++) {
            float a = float(i) * 2.399963, r = sqrt(float(i) / 48.0) * 22.0; vec2 p = at + vec2(cos(a), sin(a)) * r * texel;
            // A sharp thing in front never smears into what is behind it.
            float spread = away(p) > away(at) ? min(soft(p), mine) : soft(p);
            float w = step(r, spread * 22.0 + 0.5); sum += texture2D(map, p).rgb * w; weight += w;
          }
          c = sum / weight;
        }
        if (glow > 0.0) { vec3 sum = vec3(0.0); for (int i = 0; i < 16; i++) { float a = float(i) * 2.399963, r = sqrt(float(i) + 0.5) * 5.0; sum += bright(at + vec2(cos(a), sin(a)) * r * texel); } c += sum / 16.0 * glow; }
        float grey = dot(c, vec3(0.299, 0.587, 0.114)); c = mix(vec3(grey), c, colour);
        c = pow(max(c * gain + lift * (1.0 - c), 0.0), 1.0 / max(gamma, vec3(0.05)));
        c = (c - 0.5) * contrast + 0.5; c *= vec3(1.0 + warm * 0.5, 1.0, 1.0 - warm * 0.5);
        c *= 1.0 - edge * smoothstep(0.35, 0.85, distance(at, vec2(0.5)));
        c += (fract(sin(dot(at + fract(time), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * grain;
        if (abs(at.y - 0.5) > 0.5 - bars) c = vec3(0.0);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const scene = new THREE.Scene(), eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material), size = new THREE.Vector2();
  scene.add(sheet);
  const target = new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType });
  if (o.focus && THREE.DepthTexture) target.depthTexture = new THREE.DepthTexture(1, 1);
  return {
    set(more) {
      for (const [k, v] of Object.entries(more)) {
        if (!uniforms[k]) continue;
        if (k === 'lift' || k === 'gamma' || k === 'gain') uniforms[k].value.copy(triple(v)); else uniforms[k].value = v;
      }
      if (uniforms.focus.value && !target.depthTexture && THREE.DepthTexture) { target.depthTexture = new THREE.DepthTexture(1, 1); target.dispose(); }
    },
    render(world, camera, seconds = 0) {
      renderer.getDrawingBufferSize(size);
      if (target.width !== size.x || target.height !== size.y) target.setSize(size.x, size.y);
      uniforms.texel.value.set(1 / size.x, 1 / size.y); uniforms.time.value = seconds; uniforms.map.value = target.texture; uniforms.depth.value = target.depthTexture || null; uniforms.range.value.set(camera.near || 0.1, camera.far || 1000);
      renderer.setRenderTarget(target); renderer.render(world, camera); renderer.setRenderTarget(null); renderer.render(scene, eye);
    },
    dispose() { target.dispose(); material.dispose(); sheet.geometry.dispose(); },
  };
}

/**
 * A film as a video file, made in the browser: await record(canvas, movie, draw, { fps: 30, sound: MediaStream, rate:
 * 8e6, onProgress }). It plays once from the start in real time and gives a Blob (webm, or mp4 where the browser makes
 * it). Words on the page are not part of the canvas: draw them into it, or give movie.subtitles() beside the file.
 *
 * Better, and what to use on any laptop: give mediabunny (import * as mediabunny from 'mediabunny'; make the renderer
 * with preserveDrawingBuffer: true) and every frame is drawn and written one by one, so a slow device only takes longer
 * and no frame is lost. Sound then goes in as audio: an AudioBuffer of the whole film.
 */
async function record(canvas, movie, draw, { fps = 30, sound, audio, mediabunny, rate = 8e6, onProgress, make = globalThis.MediaRecorder, clock = globalThis } = {}) {
  if (mediabunny && !sound && typeof globalThis.VideoEncoder !== 'undefined') {
    const { width, height } = canvas, codec = await mediabunny.getFirstEncodableVideoCodec(['avc', 'vp9', 'av1'], { width, height });
    if (codec) {
      const mp4 = codec === 'avc';
      const output = new mediabunny.Output({ format: mp4 ? new mediabunny.Mp4OutputFormat({ fastStart: 'in-memory' }) : new mediabunny.WebMOutputFormat(), target: new mediabunny.BufferTarget() });
      const video = new mediabunny.CanvasSource(canvas, { codec, bitrate: rate });
      output.addVideoTrack(video, { frameRate: fps });
      const heard = audio && await mediabunny.getFirstEncodableAudioCodec(mp4 ? ['aac', 'opus'] : ['opus'], { numberOfChannels: audio.numberOfChannels, sampleRate: audio.sampleRate });
      const track = heard ? new mediabunny.AudioBufferSource({ codec: heard, bitrate: 160_000 }) : null;
      if (track) output.addAudioTrack(track);
      await output.start();
      const writing = track?.add(audio), frames = Math.max(1, Math.round(movie.long * fps));
      for (let i = 0; i < frames; i += 1) {
        const shown = await movie.seek(i / fps);
        draw?.(shown, i / fps);
        await video.add(i / fps, 1 / fps);
        if (i % 15 === 0) { onProgress?.(i / frames); await new Promise((next) => clock.setTimeout(next)); }
      }
      await writing;
      await output.finalize();
      onProgress?.(1);
      return new Blob([output.target.buffer], { type: mp4 ? 'video/mp4' : 'video/webm' });
    }
  }
  if (!make || !canvas.captureStream) throw new Error('This browser cannot save video from a page');
  const stream = canvas.captureStream(fps);
  for (const track of sound?.getAudioTracks?.() || []) stream.addTrack(track);
  const type = ['video/mp4;codecs=avc1', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((t) => make.isTypeSupported?.(t)) || '';
  const recorder = new make(stream, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: rate }), parts = [];
  recorder.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  const stopped = new Promise((done, failed) => { recorder.onstop = done; recorder.onerror = (e) => failed(e.error || new Error('The video could not be saved')); });
  const before = movie.onEnd;
  movie.seek(0); draw?.(movie.at(0), 0); recorder.start(1000);
  movie.onEnd = () => { movie.onEnd = before; clock.setTimeout(() => recorder.stop(), 100); };
  movie.play((shown, time) => { draw?.(shown, time); onProgress?.(movie.long ? time / movie.long : 1); }, { clock });
  await stopped;
  stream.getTracks().forEach((track) => track.stop());
  return new Blob(parts, { type: recorder.mimeType || type || 'video/webm' });
}

/**
 * A person's own videos cut into one: const cut = await footage([{ file, from: 2, to: 8, title: 'Day one' },
 * { file: other, speed: 2 }], { width: 1280, height: 720, mix: 0.5 }); then await cut.seek(t) draws the frame at t on
 * cut.canvas, and record(cut.canvas, cut, null, { mediabunny, audio: cut.audio }) saves it with its sound. file is a
 * File from an input or a same-origin url; from and to are seconds; mix is how long one dissolves into the next.
 */
async function footage(parts, { width = 1280, height = 720, mix = 0.5, fit = 'cover', document: page = globalThis.document, Offline = globalThis.OfflineAudioContext, rate = 48000 } = {}) {
  const canvas = page.createElement('canvas'); canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d');
  const clips = [];
  let long = 0;
  for (const part of [].concat(parts)) {
    const video = page.createElement('video'), url = typeof part.file === 'string' ? part.file : URL.createObjectURL(part.file);
    video.muted = true; video.preload = 'auto'; video.playsInline = true;
    await new Promise((done, failed) => { video.onloadeddata = done; video.onerror = () => failed(new Error('This video cannot be opened here: ' + (part.file?.name || part.file))); video.src = url; });
    // A recording made in a browser may not say how long it is until it has been sought to its end.
    if (!Number.isFinite(video.duration)) await new Promise((done) => { video.ondurationchange = () => { if (Number.isFinite(video.duration)) done(); }; video.currentTime = 1e9; });
    const from = Math.max(0, part.from || 0), to = Math.min(video.duration, part.to ?? video.duration), speed = part.speed || 1;
    if (!(to > from)) throw new Error('A part has no length: from ' + from + ' to ' + to);
    const length = (to - from) / speed, at = Math.max(0, long - (clips.length ? mix : 0));
    clips.push({ video, url, from, speed, at, length, title: part.title, fit: part.fit || fit, volume: part.volume ?? 1, file: part.file });
    long = at + length;
  }
  const goTo = (video, time) => new Promise((done) => {
    if (Math.abs(video.currentTime - time) < 1e-4 && video.readyState >= 2) return done();
    video.onseeked = () => done(); video.currentTime = time;
  });
  async function seek(t) {
    ctx.globalAlpha = 1; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, width, height);
    for (const [i, clip] of clips.entries()) {
      const into = t - clip.at;
      if (into < 0 || into > clip.length) continue;
      await goTo(clip.video, Math.min(clip.from + into * clip.speed, clip.video.duration - 0.001));
      const { videoWidth: w, videoHeight: h } = clip.video, scale = (clip.fit === 'contain' ? Math.min : Math.max)(width / w, height / h);
      ctx.globalAlpha = i && mix ? Math.min(1, into / mix) : 1;
      ctx.drawImage(clip.video, (width - w * scale) / 2, (height - h * scale) / 2, w * scale, h * scale);
      if (clip.title) {
        ctx.font = `700 ${Math.round(height * 0.065)}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.lineWidth = height * 0.012; ctx.strokeStyle = 'rgba(0,0,0,0.6)'; ctx.fillStyle = '#fff'; ctx.lineJoin = 'round';
        ctx.strokeText(clip.title, width / 2, height * 0.86, width * 0.9); ctx.fillText(clip.title, width / 2, height * 0.86, width * 0.9);
      }
    }
    ctx.globalAlpha = 1;
    return canvas;
  }
  let audio = null;
  if (Offline) {
    const mixed = new Offline(2, Math.max(1, Math.ceil(long * rate)), rate);
    let heard = false;
    for (const [i, clip] of clips.entries()) {
      let sound;
      try { sound = await mixed.decodeAudioData(await (typeof clip.file === 'string' ? (await fetch(clip.file)).arrayBuffer() : clip.file.arrayBuffer())); } catch { continue; }
      const source = mixed.createBufferSource(), gain = mixed.createGain(), end = clip.at + clip.length;
      source.buffer = sound; source.playbackRate.value = clip.speed;
      gain.gain.setValueAtTime(i && mix ? 0 : clip.volume, clip.at);
      if (i && mix) gain.gain.linearRampToValueAtTime(clip.volume, clip.at + mix);
      if (i < clips.length - 1 && mix) { gain.gain.setValueAtTime(clip.volume, end - mix); gain.gain.linearRampToValueAtTime(0, end); }
      source.connect(gain); gain.connect(mixed.destination); source.start(clip.at, clip.from, clip.length * clip.speed);
      heard = true;
    }
    if (heard) audio = await mixed.startRendering();
  }
  await seek(0);
  return { canvas, long, audio, seek, dispose() { for (const clip of clips) { clip.video.removeAttribute('src'); if (typeof clip.file !== 'string') URL.revokeObjectURL(clip.url); } } };
}

export { film, grade, record, footage };
