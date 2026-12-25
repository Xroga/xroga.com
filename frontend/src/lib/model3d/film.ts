/**
 * A model as a picture or a film. Every frame is drawn for its own moment and pressed by the browser's encoder, so a slow
 * device takes longer but never drops one. The MP4 around it is written here; nothing is downloaded.
 */
import { filmName, piecesOf } from './pieces';
import type { ShownModel } from './seen';
import { pngOf } from './png';
import { FRONT, openView, type Camera, type ModelView, type Scene } from './view';

export interface Shot { seconds: number; from: Camera; to: Camera; apart: [number, number]; words?: string; sub?: string }
export interface FilmPlan { shots: Shot[]; background: string; seconds: number }

const between = (v: unknown, or: number, low: number, high: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(high, Math.max(low, v)) : or);
const cameraOf = (said: unknown, or: Camera): Camera => { const c = (said && typeof said === 'object' ? said : {}) as Record<string, unknown>, aim = Array.isArray(c.aim) ? c.aim : []; return { turn: between(c.turn, or.turn, -3600, 3600), height: between(c.height, or.height, -20, 89), zoom: between(c.zoom, or.zoom, 0.2, 12), aim: [0, 1, 2].map((k) => between(aim[k], or.aim[k]!, -1, 1)) as [number, number, number] }; };
/** The film a plan describes, or one slow turn around the model. */
export function filmOf(plan: { film?: unknown; background?: unknown }, moves = 0): FilmPlan {
  const said = (plan.film && typeof plan.film === 'object' ? plan.film : {}) as { shots?: unknown; background?: unknown }, colour = [said.background, plan.background].find((v): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) ?? '#eceef1', shots: Shot[] = [];
  let last = FRONT;
  for (const one of (Array.isArray(said.shots) ? said.shots.slice(0, 24) : []) as Array<Record<string, unknown>>) {
    if (!one || typeof one !== 'object') continue;
    const from = cameraOf(one.from, last), to = cameraOf(one.to, from), apart = (Array.isArray(one.apart) ? one.apart : [one.apart, one.apart]) as unknown[], text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 160) : undefined);
    shots.push({ seconds: between(one.seconds, 4, 0.5, 60), from, to, apart: [between(apart[0], 0, 0, 1), between(apart[1], 0, 0, 1)], words: text(one.words), sub: text(one.sub) }); last = to;
  }
  if (!shots.length) { const seconds = Math.min(20, Math.max(8, moves)); shots.push({ seconds, from: FRONT, to: { ...FRONT, turn: FRONT.turn + 360 }, apart: [0, 0] }); }
  return { shots, background: colour, seconds: Math.min(180, shots.reduce((sum, shot) => sum + shot.seconds, 0)) };
}
/** What is seen at a moment of the film. */
export function momentOf(film: FilmPlan, time: number): { camera: Camera; apart: number; shot: Shot; into: number } {
  let at = time, shot = film.shots[0]!;
  for (const one of film.shots) { shot = one; if (at < one.seconds) break; if (one !== film.shots.at(-1)) at -= one.seconds; }
  // A full turn runs evenly, so the film can repeat without a stop; other moves start and end softly.
  const t = Math.min(1, at / shot.seconds), even = film.shots.length === 1 && Math.abs(shot.to.turn - shot.from.turn) >= 360, s = even ? t : t * t * (3 - 2 * t), mix = (a: number, b: number) => a + (b - a) * s;
  return { shot, into: at, apart: mix(shot.apart[0], shot.apart[1]), camera: { turn: mix(shot.from.turn, shot.to.turn), height: mix(shot.from.height, shot.to.height), zoom: mix(shot.from.zoom, shot.to.zoom), aim: [0, 1, 2].map((k) => mix(shot.from.aim[k]!, shot.to.aim[k]!)) as [number, number, number] } };
}

/** The words of a shot over its picture, large and small, with room to every side. */
export function writeWords(c: CanvasRenderingContext2D, { shot, into }: { shot: Shot; into: number }, w: number, h: number, background: string) {
  if (!shot.words && !shot.sub) return;
  const seen = Math.max(0, Math.min(1, into / 0.5, (shot.seconds - into) / 0.4)), light = [1, 3, 5].map((i) => parseInt(background.slice(i, i + 2), 16)).reduce((sum, v, i) => sum + v * [0.3, 0.59, 0.11][i]!, 0) > 140, unit = Math.min(w, h * 1.3) / 100;
  c.save(); c.globalAlpha = seen; c.fillStyle = light ? '#14171c' : '#ffffff'; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  const put = (text: string, size: number, weight: number, bottom: number) => { c.font = `${weight} ${size}px "Inter", system-ui, "Segoe UI", "Noto Sans", sans-serif`; const lines: string[] = ['']; for (const word of text.split(/\s+/)) { const next = `${lines.at(-1)} ${word}`.trim(); if (c.measureText(next).width > w * 0.86 && lines.at(-1)) lines.push(word); else lines[lines.length - 1] = next; } lines.forEach((line, i) => c.fillText(line, w / 2, bottom - (lines.length - 1 - i) * size * 1.18, w * 0.92)); return bottom - lines.length * size * 1.18; };
  let bottom = h - h * 0.07; if (shot.sub) bottom = put(shot.sub, unit * 3, 500, bottom) - unit; if (shot.words) put(shot.words, unit * 5.6, 750, bottom); c.restore();
}

const canvasOf = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: w, height: h });
function stage(model: ShownModel, w: number, h: number): Promise<{ canvas: HTMLCanvasElement; view: ModelView }> {
  return new Promise((done, fail) => {
    const canvas = canvasOf(w, h), wait = model.parts.filter((part) => part.picture && part.uv).length; let ready = 0;
    const view = openView(canvas, model, () => { ready += 1; if (ready >= wait) done({ canvas, view: view! }); });
    if (!view) fail(new Error('This browser has no 3D graphics')); else if (!wait) done({ canvas, view }); else setTimeout(() => done({ canvas, view }), 4_000);
  });
}

/**
 * How a large picture is cut, so that a phone with little memory draws it as well as a strong computer: no piece has more points than Full HD.
 * Drawn at once, an 8K picture needs more than two gigabytes on the graphics chip.
 */
export function piecesFor(width: number, height: number): { across: number; down: number; w: number; h: number } {
  const across = Math.ceil(width / 2048), w = Math.ceil(width / across), down = Math.ceil((w * height) / (1920 * 1080)); return { across, down, w, h: Math.ceil(height / down) };
}

export async function pictureOf(model: ShownModel, camera: Camera, { width = 2400, height = 1800, background = '#eceef1', time = 0, apart = 0, hidden }: { width?: number; height?: number; background?: string; time?: number; apart?: number; hidden?: ReadonlySet<string> }): Promise<Blob> {
  const { across, w, h } = piecesFor(width, height), high = Math.min(h, 512), { view } = await stage(model, w, high), one = new Uint8Array(w * high * 4), all = new Uint8Array(width * high * 4), scene: Scene = { background, time, apart, hidden };
  const strip = (top: number, rows: number) => {
    for (let k = 0; k < across; k += 1) {
      view.draw(camera, { ...scene, piece: { left: k * w, top, width, height, again: top > 0 || k > 0 } }); view.read(one);
      if (view.lost()) throw new Error('This device stopped its 3D graphics. Close other tabs and try again');
      const wide = Math.min(w, width - k * w) * 4; for (let y = 0; y < rows; y += 1) { const from = (high - 1 - y) * w * 4; all.set(one.subarray(from, from + wide), (y * width + k * w) * 4); }
    }
    return all;
  };
  try {
    if (typeof CompressionStream !== 'undefined') return await pngOf(width, height, high, strip);
    const sheet = canvasOf(width, height), c = sheet.getContext('2d', { alpha: false })!;
    for (let top = 0; top < height; top += high) c.putImageData(new ImageData(new Uint8ClampedArray(strip(top, Math.min(high, height - top))), width, high), 0, top);
    return await new Promise<Blob>((done, fail) => sheet.toBlob((blob) => (blob ? done(blob) : fail(new Error('The picture could not be saved'))), 'image/png'));
  } finally { view.free(); }
}

let taken: Uint8ClampedArray | undefined, line: Uint8ClampedArray | undefined;
/** One moment of the film, drawn piece by piece onto the sheet, with its words. */
function drawMoment(c: CanvasRenderingContext2D, { canvas, view }: { canvas: HTMLCanvasElement; view: ModelView }, film: FilmPlan, time: number, width: number, height: number, hidden?: ReadonlySet<string>) {
  const { across, down, w, h } = piecesFor(width, height), moment = momentOf(film, time);
  for (let k = 0; k < across * down; k += 1) {
    const left = (k % across) * w, top = Math.floor(k / across) * h; view.draw(moment.camera, { time, apart: moment.apart, background: film.background, hidden, piece: { left, top, width, height, again: k > 0 } });
    if (across * down === 1) { c.drawImage(canvas, 0, 0); continue; }
    // Read back point by point: handed over as a picture, every piece of every frame would stay on the graphics chip for a while.
    const size = w * h * 4; if (taken?.length !== size) { taken = new Uint8ClampedArray(size); line = new Uint8ClampedArray(w * 4); } view.read(new Uint8Array(taken.buffer));
    for (let y = 0; y < h >> 1; y += 1) { const a = y * w * 4, b = (h - 1 - y) * w * 4; line!.set(taken.subarray(a, a + w * 4)); taken.copyWithin(a, b, b + w * 4); taken.set(line!, b); }
    c.putImageData(new ImageData(taken as Uint8ClampedArray<ArrayBuffer>, w, h), left, top);
  }
  writeWords(c, moment, width, height, film.background);
}

const CODECS = ['avc1.640034', 'avc1.640033', 'avc1.64002a', 'avc1.4d402a', 'avc1.42e02a'];
export async function filmFile(model: ShownModel, film: FilmPlan, { width = 1920, height = 1080, fps = 30, hidden, signal, onShare, plan = '' }: { plan?: string; width?: number; height?: number; fps?: number; hidden?: ReadonlySet<string>; signal?: AbortSignal; onShare?: (share: number) => void } = {}): Promise<Blob> {
  if (typeof VideoEncoder === 'undefined') return recorded(model, film, { width, height, fps, hidden, signal, onShare });
  let config: VideoEncoderConfig | undefined;
  for (const codec of CODECS) { const one: VideoEncoderConfig = { codec, width, height, framerate: fps, bitrate: Math.round(width * height * fps * 0.14), avc: { format: 'avc' } }; if ((await VideoEncoder.isConfigSupported(one).catch(() => undefined))?.supported) { config = one; break; } }
  if (!config) return recorded(model, film, { width, height, fps, hidden, signal, onShare });
  // The whole picture lies in ordinary memory; the graphics chip holds one piece of it.
  const cut = piecesFor(width, height), sheet = canvasOf(width, height), c = sheet.getContext('2d', { alpha: false, willReadFrequently: true })!, frames = Math.max(1, Math.round(film.seconds * fps)), each = fps * 2, many = Math.ceil(frames / each), kept = await piecesOf(filmName(model, plan, film, width, height, fps, [...(hidden ?? [])].sort(), config.codec));
  let shown = await stage(model, cut.w, cut.h), lost = 0, inside = width * height > 4e6 ? 3 : 8;
  let samples: Array<{ data: Uint8Array; key: boolean }> = [], head: Uint8Array | undefined, tone: VideoColorSpaceInit | undefined, failed: Error | undefined, known: Uint8Array | undefined;
  const encoder = new VideoEncoder({ output: (chunk, meta) => { const data = new Uint8Array(chunk.byteLength); chunk.copyTo(data); samples.push({ data, key: chunk.type === 'key' }); tone ??= meta?.decoderConfig?.colorSpace; const d = meta?.decoderConfig?.description; if (d && !head) head = ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice() : new Uint8Array(d as ArrayBuffer).slice(); }, error: (error) => { failed = error; } });
  try {
    encoder.configure(config);
    for (let piece = 0; piece < many; piece += 1) {
      const before = await kept.read(piece);
      if (before) { known ??= before.head; onShare?.(Math.min(1, ((piece + 1) * each) / frames)); signal?.throwIfAborted(); continue; }
      samples = [];
      for (let i = piece * each; i < Math.min(frames, (piece + 1) * each); i += 1) {
        signal?.throwIfAborted(); if (failed) throw failed;
        drawMoment(c, shown, film, i / fps, width, height, hidden);
        const frame = new VideoFrame(sheet, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) }); encoder.encode(frame, { keyFrame: i % each === 0 }); frame.close(); onShare?.(i / frames);
        // The encoder is waited for only when it is behind, and the page gets its turn. Large frames are heavy, so fewer of them wait.
        while (encoder.encodeQueueSize > (width * height > 4e6 ? 1 : 3) && !failed) await new Promise((next) => setTimeout(next, 2));
        // Those inside the encoder take memory too. One that gives nothing back until it holds more is allowed more.
        for (let since = performance.now(), had = samples.length; i - piece * each + 1 - samples.length > inside && !failed;) { await new Promise((next) => setTimeout(next, 2)); if (samples.length !== had) { had = samples.length; since = performance.now(); } else if (performance.now() - since > 400) inside += 4; }
        if (i % 6 === 5) await new Promise((next) => setTimeout(next));
      }
      await encoder.flush(); if (failed) throw failed;
      // The graphics chip was taken away (memory, a sleeping phone): only this piece is drawn again.
      if (shown.view.lost()) { if ((lost += 1) > 5) throw new Error('This device keeps stopping its 3D graphics. What is ready is kept: close other tabs and press Video again'); shown.view.free(); await new Promise((next) => setTimeout(next, 500 * lost)); shown = await stage(model, cut.w, cut.h); piece -= 1; continue; }
      if (!head || !samples.length) throw new Error('The film could not be written');
      // Pieces of another encoder do not fit together with these: begin again with this one.
      if (known && (known.length !== head.length || known.some((v, k) => v !== head![k]))) { await kept.clear(); known = undefined; return await filmFile(model, film, { plan, width, height, fps, hidden, signal, onShare }); }
      known ??= head;
      const bytes = new Uint8Array(samples.reduce((sum, one) => sum + one.data.length, 0)); let at = 0; for (const one of samples) { bytes.set(one.data, at); at += one.data.length; }
      await kept.keep(piece, { data: bytes.buffer as ArrayBuffer, sizes: samples.map((one) => one.data.length), keys: samples.map((one) => one.key), head, tone, at: Date.now() });
    }
    const all = []; for (let piece = 0; piece < many; piece += 1) { const one = await kept.read(piece); if (!one) throw new Error('A piece of the film is missing. Press Video again'); all.push({ ...one, data: new Blob([one.data]) }); }
    const file = new Blob([mp4Head(all.flatMap((one) => one.sizes.map((size, k) => ({ size, key: one.keys[k]! }))), all[0]!.head, width, height, fps, all[0]!.tone) as BlobPart, ...all.map((one) => one.data)], { type: 'video/mp4' });
    await kept.clear(); return file;
  } finally { if (encoder.state !== 'closed') encoder.close(); shown.view.free(); taken = line = undefined; }
}

/** For browsers without that encoder: the film is played once and recorded, in the form the browser can write. */
async function recorded(model: ShownModel, film: FilmPlan, { width, height, fps, hidden, signal, onShare }: { width: number; height: number; fps: number; hidden?: ReadonlySet<string>; signal?: AbortSignal; onShare?: (share: number) => void }): Promise<Blob> {
  const type = typeof MediaRecorder === 'undefined' ? undefined : ['video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find((kind) => MediaRecorder.isTypeSupported(kind));
  if (!type) throw new Error('This browser cannot write films. A current Chrome, Edge, Firefox or Safari can');
  const cut = piecesFor(width, height), shown = await stage(model, cut.w, cut.h), sheet = canvasOf(width, height), c = sheet.getContext('2d', { alpha: false })!, recorder = new MediaRecorder(sheet.captureStream(fps), { mimeType: type, videoBitsPerSecond: 12_000_000 }), pieces: Blob[] = [];
  recorder.ondataavailable = (event) => { if (event.data.size) pieces.push(event.data); };
  const over = new Promise<void>((done) => { recorder.onstop = () => done(); });
  try {
    const start = performance.now(); recorder.start();
    for (;;) { const time = (performance.now() - start) / 1000; if (time >= film.seconds || signal?.aborted) break; drawMoment(c, shown, film, time, width, height, hidden); onShare?.(time / film.seconds); await new Promise((next) => requestAnimationFrame(next)); }
    recorder.stop(); await over; signal?.throwIfAborted(); return new Blob(pieces, { type: type.split(';')[0] });
  } finally { shown.view.free(); }
}

/** One video track as an MP4 that starts playing before it is fully loaded: everything that stands before the pictures themselves. */
export function mp4Head(samples: ReadonlyArray<{ size: number; key: boolean }>, head: Uint8Array, w: number, h: number, fps: number, tone?: VideoColorSpaceInit): Uint8Array {
  // The colours as the encoder really wrote them; players shift dark tones when this is wrong.
  const kind = (names: Record<string, number>, name?: string | null) => names[name ?? ''] ?? 1, colours = [kind({ bt709: 1, bt470bg: 5, smpte170m: 6 }, tone?.primaries), kind({ bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 }, tone?.transfer), kind({ bt709: 1, bt470bg: 5, smpte170m: 6 }, tone?.matrix)];
  const u = (...v: number[]) => { const out = new Uint8Array(v.length * 4), d = new DataView(out.buffer); v.forEach((n, i) => d.setUint32(i * 4, n)); return out; }, s = (...v: number[]) => { const out = new Uint8Array(v.length * 2), d = new DataView(out.buffer); v.forEach((n, i) => d.setUint16(i * 2, n)); return out; }, t = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0));
  const join = (list: Uint8Array[]) => { const out = new Uint8Array(list.reduce((sum, b) => sum + b.length, 0)); let at = 0; for (const b of list) { out.set(b, at); at += b.length; } return out; }, box = (name: string, ...inside: Uint8Array[]) => { const body = join(inside); return join([u(body.length + 8), t(name), body]); };
  const scale = fps * 512, long = samples.length * 512, films = Math.round((samples.length * 1000) / fps), matrix = u(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000), size = samples.reduce((sum, one) => sum + one.size, 0), keys = samples.flatMap((one, i) => (one.key ? [i + 1] : []));
  const top = box('ftyp', t('isom'), u(0x200), t('isomiso2avc1mp41'));
  const moov = (from: number) => box('moov', box('mvhd', u(0, 0, 0, 1000, films, 0x10000, 0x01000000, 0, 0), matrix, u(0, 0, 0, 0, 0, 0, 2)), box('trak', box('tkhd', u(3, 0, 0, 1, 0, films, 0, 0, 0, 0), matrix, u(w * 65536, h * 65536)), box('mdia', box('mdhd', u(0, 0, 0, scale, long), s(0x55c4, 0)), box('hdlr', u(0, 0), t('vide'), u(0, 0, 0), t('Xroga\0')), box('minf', box('vmhd', u(1, 0, 0)), box('dinf', box('dref', u(0, 1), box('url ', u(1)))),
    box('stbl', box('stsd', u(0, 1), box('avc1', u(0), s(0, 1), u(0, 0, 0, 0), s(w, h), u(0x480000, 0x480000, 0), s(1), new Uint8Array(32), s(24, 0xffff), box('avcC', head), box('colr', t('nclx'), s(...colours), Uint8Array.of(tone?.fullRange ? 128 : 0)))), box('stts', u(0, 1, samples.length, 512)), box('stss', u(0, keys.length, ...keys)), box('stsc', u(0, 1, 1, samples.length, 1)), box('stsz', u(0, 0, samples.length, ...samples.map((one) => one.size))), box('stco', u(0, 1, from)))))));
  const at = top.length + moov(0).length + 8;
  if (at + size > 4e9) throw new Error('The film is too large for one file. Make it shorter or choose a smaller size');
  return join([top, moov(at), u(size + 8), t('mdat')]);
}
export function mp4(samples: ReadonlyArray<{ data: Uint8Array; key: boolean }>, head: Uint8Array, w: number, h: number, fps: number, tone?: VideoColorSpaceInit): Uint8Array {
  const start = mp4Head(samples.map((one) => ({ size: one.data.length, key: one.key })), head, w, h, fps, tone), out = new Uint8Array(start.length + samples.reduce((sum, one) => sum + one.data.length, 0)); out.set(start); let at = start.length; for (const one of samples) { out.set(one.data, at); at += one.data.length; } return out;
}
