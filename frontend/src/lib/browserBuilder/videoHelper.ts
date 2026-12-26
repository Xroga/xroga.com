/**
 * xroga-video, written into a build that imports it: scenes drawn on a canvas become a video file, every frame at its
 * exact time, with sound. From the video steps of ComfyUI. The WebM writer and the rest is Xroga's code.
 */
export const VIDEO = String.raw`
/**
 * const movie = film([
 *   { seconds: 4, draw: (ctx, t, w, h) => { ... } },
 *   { seconds: 5, enter: 'fade', draw: (ctx, t, w, h) => { const cam = keyframes([[0, { zoom: 1 }], [5, { zoom: 1.3 }]], t); ... } } ]);
 * movie.draw(ctx, seconds, width, height) shows any moment (preview, scrubbing).
 * const blob = await renderVideo({ width: 1280, height: 720, fps: 30, seconds: movie.seconds, draw: movie.draw,
 *   sound: { rate, channels }, onProgress: (share) => {}, signal });   // a .webm file that plays and seeks
 * enter: fade, wipe, slide, zoom or cut. A draw must depend on t alone. Needs WebCodecs (Chrome, Edge, recent Firefox).
 */
function keyframes(list, t, ease) {
  if (!list.length) return undefined;
  var i = 0;
  while (i < list.length && list[i][0] <= t) i++;
  if (i === 0 || i === list.length) { var end = list[Math.max(0, i - 1)][1]; return typeof end === 'object' ? Object.assign({}, end) : end; }
  var a = list[i - 1], b = list[i], k = (t - a[0]) / (b[0] - a[0]);
  k = ease ? ease(k) : k * k * (3 - 2 * k);
  if (typeof a[1] === 'number') return a[1] + (b[1] - a[1]) * k;
  var out = Object.assign({}, a[1], b[1]);
  Object.keys(out).forEach(function (name) { if (typeof a[1][name] === 'number' && typeof b[1][name] === 'number') out[name] = a[1][name] + (b[1][name] - a[1][name]) * k; });
  return out;
}
function film(scenes, options) {
  var change = (options && options.change) || 0.6, starts = [], seconds = 0;
  scenes.forEach(function (s, i) {
    var over = i && s.enter && s.enter !== 'cut' ? Math.min(change, s.seconds, scenes[i - 1].seconds) : 0;
    starts.push({ at: seconds - over, over: over }); seconds += s.seconds - over;
  });
  var show = function (ctx, i, t, w, h) { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip(); scenes[i].draw(ctx, t - starts[i].at, w, h); ctx.restore(); };
  return {
    seconds: seconds,
    draw: function (ctx, t, w, h) {
      var width = w || ctx.canvas.width, height = h || ctx.canvas.height, now = 0;
      while (now + 1 < scenes.length && t >= starts[now + 1].at) now++;
      var s = starts[now], k = s.over ? Math.min(1, (t - s.at) / s.over) : 1;
      ctx.clearRect(0, 0, width, height);
      if (k >= 1) return show(ctx, now, t, width, height);
      var kind = scenes[now].enter;
      show(ctx, now - 1, t, width, height);
      ctx.save();
      if (kind === 'wipe') { ctx.beginPath(); ctx.rect(0, 0, width * k, height); ctx.clip(); }
      else if (kind === 'slide') ctx.translate(width * (1 - k * k * (3 - 2 * k)), 0);
      else if (kind === 'zoom') { ctx.globalAlpha = k; ctx.translate(width / 2, height / 2); ctx.scale(0.8 + 0.2 * k, 0.8 + 0.2 * k); ctx.translate(-width / 2, -height / 2); }
      else ctx.globalAlpha = k;
      show(ctx, now, t, width, height);
      ctx.restore();
    },
  };
}
function videoJoin(parts) {
  var total = parts.reduce(function (n, p) { return n + p.length; }, 0), out = new Uint8Array(total), at = 0;
  parts.forEach(function (p) { out.set(p, at); at += p.length; });
  return out;
}
function videoNumber(value, bytes) { var out = new Uint8Array(bytes); for (var i = bytes - 1; i >= 0; i--) { out[i] = value % 256; value = Math.floor(value / 256); } return out; }
function videoElement(id, body) {
  var data = body instanceof Uint8Array ? body : Array.isArray(body) ? videoJoin(body) : typeof body === 'string' ? new TextEncoder().encode(body) : videoNumber(body.fixed === undefined ? body : body.fixed, body.fixed === undefined ? Math.max(1, Math.ceil(Math.log2(body + 1) / 8)) : 8);
  var size = videoNumber(data.length, 8); size[0] = 1;
  return videoJoin([videoNumber(id, Math.ceil(Math.log2(id + 1) / 8)), size, data]);
}
function videoFloat(value) { var v = new DataView(new ArrayBuffer(8)); v.setFloat64(0, value); return new Uint8Array(v.buffer); }
/** A WebM file from encoded pieces: [{ track: 1 or 2, time: milliseconds, key, data }]. */
function writeWebm(video, audio, chunks, seconds) {
  var E = videoElement;
  var head = E(0x1A45DFA3, [E(0x4286, 1), E(0x42F7, 1), E(0x42F2, 4), E(0x42F3, 8), E(0x4282, 'webm'), E(0x4287, 4), E(0x4285, 2)]);
  var info = E(0x1549A966, [E(0x2AD7B1, 1000000), E(0x4D80, 'Xroga'), E(0x5741, 'Xroga'), E(0x4489, videoFloat(seconds * 1000))]);
  var tracks = [E(0xAE, [E(0xD7, 1), E(0x73C5, 1), E(0x83, 1), E(0x86, video.codec), E(0xE0, [E(0xB0, video.width), E(0xBA, video.height)])])];
  if (audio) tracks.push(E(0xAE, [E(0xD7, 2), E(0x73C5, 2), E(0x83, 2), E(0x86, 'A_OPUS'), E(0x63A2, audio.header), E(0x56AA, 6500000), E(0x56BB, 80000000), E(0xE1, [E(0xB5, videoFloat(48000)), E(0x9F, audio.channels)])]));
  var list = chunks.slice().sort(function (a, b) { return a.time - b.time || a.track - b.track; }), groups = [];
  list.forEach(function (c) {
    var last = groups[groups.length - 1];
    if (!last || (c.track === 1 && c.key) || c.time - last.time > 30000) groups.push((last = { time: Math.round(c.time), blocks: [] }));
    last.blocks.push(c);
  });
  var clusters = groups.map(function (g) {
    return E(0x1F43B675, [E(0xE7, g.time)].concat(g.blocks.map(function (c) {
      var rel = Math.round(c.time) - g.time;
      return E(0xA3, videoJoin([new Uint8Array([0x80 | c.track, (rel >> 8) & 255, rel & 255, c.key ? 0x80 : 0]), c.data]));
    })));
  });
  var cues = function (positions) { return E(0x1C53BB6B, groups.map(function (g, i) { return E(0xBB, [E(0xB3, { fixed: g.time }), E(0xB7, [E(0xF7, 1), E(0xF1, { fixed: positions[i] })])]); })); };
  var before = videoJoin([info, E(0x1654AE6B, tracks)]), at = before.length + cues(groups.map(function () { return 0; })).length;
  var positions = clusters.map(function (c) { var here = at; at += c.length; return here; });
  return videoJoin([head, E(0x18538067, [before, cues(positions)].concat(clusters))]);
}
async function videoSound(sound, seconds, chunks, signal) {
  var channels = Math.min(2, sound.channels.length), total = Math.round(seconds * 48000), header = null;
  var config = { codec: 'opus', sampleRate: 48000, numberOfChannels: channels, bitrate: 128000 };
  var failed = null;
  var encoder = new AudioEncoder({ output: function (chunk, meta) {
    if (meta && meta.decoderConfig && meta.decoderConfig.description) header = new Uint8Array(meta.decoderConfig.description.slice(0));
    var data = new Uint8Array(chunk.byteLength); chunk.copyTo(data);
    chunks.push({ track: 2, time: chunk.timestamp / 1000, key: true, data: data });
  }, error: function (e) { failed = e; } });
  encoder.configure(config);
  for (var at = 0; at < total && !(signal && signal.aborted); at += 4800) {
    var n = Math.min(4800, total - at), planar = new Float32Array(n * channels);
    for (var c = 0; c < channels; c++) for (var i = 0; i < n; i++) {
      var x = (at + i) * sound.rate / 48000, j = Math.floor(x), f = x - j, from = sound.channels[c];
      planar[c * n + i] = (from[j] || 0) * (1 - f) + (from[j + 1] || 0) * f;
    }
    var piece = new AudioData({ format: 'f32-planar', sampleRate: 48000, numberOfFrames: n, numberOfChannels: channels, timestamp: Math.round(at / 48000 * 1e6), data: planar });
    encoder.encode(piece); piece.close();
  }
  await encoder.flush(); encoder.close();
  if (failed) throw failed;
  if (!header) { header = videoJoin([new TextEncoder().encode('OpusHead'), new Uint8Array([1, channels, 0x38, 0x01, 0x80, 0xbb, 0, 0, 0, 0, 0])]); }
  return { channels: channels, header: header };
}
async function renderVideo(o) {
  if (typeof VideoEncoder === 'undefined') throw new Error('This browser cannot write video. Chrome or Edge can.');
  var width = o.width - (o.width % 2), height = o.height - (o.height % 2), fps = o.fps || 30, frames = Math.max(1, Math.round(o.seconds * fps));
  var canvas = new OffscreenCanvas(width, height), ctx = canvas.getContext('2d'), chunks = [], failed = null;
  var bitrate = o.bitrate || Math.round(width * height * fps * 0.12), choices = [['V_VP9', 'vp09.00.40.08'], ['V_VP8', 'vp8']], pick = null;
  for (var choice of choices) if ((await VideoEncoder.isConfigSupported({ codec: choice[1], width: width, height: height, bitrate: bitrate, framerate: fps })).supported) { pick = choice; break; }
  if (!pick) throw new Error('This browser cannot write video at this size.');
  var encoder = new VideoEncoder({ output: function (chunk) {
    var data = new Uint8Array(chunk.byteLength); chunk.copyTo(data);
    chunks.push({ track: 1, time: chunk.timestamp / 1000, key: chunk.type === 'key', data: data });
  }, error: function (e) { failed = e; } });
  encoder.configure({ codec: pick[1], width: width, height: height, bitrate: bitrate, framerate: fps });
  try {
    for (var f = 0; f < frames; f++) {
      if (o.signal && o.signal.aborted) throw new Error('Stopped');
      if (failed) throw failed;
      await o.draw(ctx, f / fps, width, height, f);
      var frame = new VideoFrame(canvas, { timestamp: Math.round(f * 1e6 / fps), duration: Math.round(1e6 / fps) });
      encoder.encode(frame, { keyFrame: f % (fps * 2) === 0 }); frame.close();
      while (encoder.encodeQueueSize > 8) await new Promise(function (r) { setTimeout(r, 0); });
      if (o.onProgress && f % 5 === 0) o.onProgress(f / frames);
    }
    await encoder.flush();
    if (failed) throw failed;
  } finally { if (encoder.state !== 'closed') encoder.close(); }
  var audio = o.sound && typeof AudioEncoder !== 'undefined' ? await videoSound(o.sound, frames / fps, chunks, o.signal) : null;
  if (o.sound && !audio) throw new Error('This browser cannot write the sound of a video. Chrome or Edge can.');
  if (o.onProgress) o.onProgress(1);
  return new Blob([writeWebm({ codec: pick[0], width: width, height: height }, audio, chunks, frames / fps)], { type: 'video/webm' });
}
`;
export const VIDEO_NAMES = ['film', 'keyframes', 'renderVideo', 'writeWebm'] as const;
