/**
 * Makes a file from the attached videos on the person's own device. Pictures and sound are read, drawn and written as
 * a stream, so length costs time and not memory, and nothing is uploaded. A finished file is opened again and read at
 * its start, middle and end before anyone is told it exists.
 */
import { ALL_FORMATS, MovOutputFormat, OggOutputFormat, WebMOutputFormat, AudioBufferSink, AudioBufferSource, BlobSource, BufferTarget, canEncodeAudio, CanvasSink, CanvasSource, getFirstEncodableVideoCodec, Input, Mp4OutputFormat, Output, WavOutputFormat, type InputAudioTrack, type InputVideoTrack } from 'mediabunny';
import { change, drawCard, drawWave, filterOf, fitted, heatPicture, lit, moved, saidOf, writeText } from './compose';
import { projectCues, toCsv, toSrt, toText, toVtt, type Cue } from './cues';
import { canvasOf, drawing, throwIfStopped } from './decoder';
import { outlineOf } from './cutout';
import { CARD, channels, isFilm, isPicture, isStill, isWords, landed, planEdit, type EditPlan, type EditRequest, type SourceFacts, type Span } from './edits';
import { createGif, paletteOf } from './gif';
import type { Region } from './requests';
import { cleaner, composed, ducker, echo, filter, isStereo, middleOnly, noiseOf, robot } from './effects';
import { detailed, keyed, levelsOf, styled, type Rgba } from './pixels';
import { createSharpener, type Sharpener } from './sharpen';
import { soften, Tempo } from './sound';
import { calmAt, createShake, type Shake } from './steady';
import { prepare } from './stills';
import { createTracker, greyOf, lostSpans, placeAt, type Grey, type Sighting } from './track';
import { createWatch, emptyScene, watchFacts, watchTable, type Watch, type WatchAsk } from './watch';

export interface MadeFile { file: File; seconds?: number; width?: number; height?: number; thumbnail?: string; notes: string[] }
export interface RenderHelp {
  fileOf(video: string): File | undefined;
  cuesOf(video: string): Promise<{ cues: Cue[]; note?: string }>;
  quietOf(video: string): Promise<readonly Span[]>;
  onProgress?: (part: number) => void;
  signal?: AbortSignal;
}
const RATE = 48_000;
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`;

interface Source { input: Input; video: InputVideoTrack | null; audio: InputAudioTrack | null; facts: SourceFacts; picture?: undefined }
interface Still { input?: undefined; video: null; audio: null; facts: SourceFacts; picture: HTMLCanvasElement }

async function openSource(id: string, file: File | undefined): Promise<Source | Still> {
  if (!file) throw new Error(`${id} is not open on this page any more. Attach it again.`);
  if (isPicture(id)) {
    // The camera's turn is applied first, so every region means what the person sees.
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error(`${id} is a picture format this browser cannot open. JPG, PNG and WebP work.`); });
    const scale = Math.min(1, 3840 / Math.max(bitmap.width, bitmap.height)), picture = canvasOf(bitmap.width * scale, bitmap.height * scale);
    drawing(picture).drawImage(bitmap, 0, 0, picture.width, picture.height);
    bitmap.close();
    return { video: null, audio: null, picture, facts: { duration: 3600, width: picture.width, height: picture.height, fps: 0, hasSound: false } };
  }
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const video = await input.getPrimaryVideoTrack(), audio = await input.getPrimaryAudioTrack();
    if (!video && !audio) throw new Error();
    const [width, height, stats, duration] = await Promise.all([video?.getDisplayWidth() ?? 0, video?.getDisplayHeight() ?? 0, video?.computePacketStats(120), input.computeDuration()]);
    return { input, video, audio, facts: { duration, width, height, fps: stats?.averagePacketRate ?? 0, hasSound: Boolean(audio) } };
  } catch {
    input.dispose();
    throw new Error(`${id} is in a format this browser cannot take apart. MP4, MOV, WebM, MKV, MP3, M4A and WAV work.`);
  }
}

/** Any stretch of a recording as two channels at 48 kHz, whatever it was recorded in, optionally played `ratio` times as fast. */
function soundReader(track: InputAudioTrack) {
  const sink = new AudioBufferSink(track), pad = 0.04;
  return async (from: number, count: number, ratio = 1): Promise<Float32Array[]> => {
    // A little more is read on both sides, so changing the rate leaves no click where two stretches meet.
    const begin = from - pad * ratio, length = (count / RATE + 2 * pad) * ratio, rate = await track.getSampleRate(), size = Math.ceil(length * rate) + 1;
    let whole: AudioBuffer | undefined;
    for await (const { buffer, timestamp } of sink.buffers(Math.max(0, begin), begin + length)) {
      whole ??= new AudioBuffer({ length: size, numberOfChannels: buffer.numberOfChannels, sampleRate: rate });
      const at = Math.round((timestamp - begin) * rate), skip = Math.max(0, -at);
      for (let c = 0; c < Math.min(whole.numberOfChannels, buffer.numberOfChannels); c += 1) {
        const samples = buffer.getChannelData(c).subarray(skip, Math.max(skip, Math.min(buffer.length, size - at)));
        if (samples.length) whole.copyToChannel(samples as Float32Array<ArrayBuffer>, c, Math.max(0, at));
      }
    }
    if (!whole) return [new Float32Array(count), new Float32Array(count)];
    const room = new OfflineAudioContext(2, Math.ceil(length / ratio * RATE), RATE), play = room.createBufferSource();
    play.buffer = whole; play.playbackRate.value = ratio; play.connect(room.destination); play.start();
    const done = await room.startRendering(), skip = Math.round(pad * RATE);
    return [0, 1].map(c => { const out = new Float32Array(count); out.set(done.getChannelData(c).subarray(skip, skip + count)); return out; });
  };
}

/** What is listened to once and then used for every pass over the sound. */
type Heard = Map<string, Float32Array>;

/** The sound of the whole timeline, block by block. Every part is exactly as long as its pictures. */
async function* soundOf(edit: EditRequest, plan: EditPlan, sources: ReadonlyMap<string, Source | Still>, heard: Heard, signal?: AbortSignal, gain = 1): AsyncGenerator<Float32Array[]> {
  const readers = new Map([...sources].flatMap(([id, source]) => source.audio ? [[id, soundReader(source.audio)] as const] : []));
  const tune = edit.music?.style && composed(edit.music.style, RATE), music = tune ? async (from: number, count: number) => tune(from, count) : edit.music?.video ? readers.get(edit.music.video) : undefined, song = tune ? Infinity : edit.music?.video && sources.get(edit.music.video)?.facts.duration;
  const total = Math.round(plan.duration * RATE), edge = Math.round(0.004 * RATE), block = 10 * RATE, ratio = 2 ** (edit.pitch / 12);
  const under = edit.music?.duck ? ducker(RATE) : undefined, beside = edit.withs.flatMap(one => { const read = one.volume > 0 && readers.get(one.video); return read ? [{ ...one, read, length: sources.get(one.video)!.facts.duration - one.start }] : []; });
  const colour = [...(edit.effect === 'phone' ? [filter('high', 400, RATE), filter('low', 3200, RATE)] : []), ...(edit.bass ? [filter('bass', 160, RATE, edit.bass)] : []), ...(edit.treble ? [filter('treble', 4500, RATE, edit.treble)] : []), ...(edit.effect === 'echo' ? [echo(RATE)] : [])];
  let done = 0;
  const finish = async (samples: Float32Array[]) => {
    const size = samples[0]!.length;
    for (const change of colour) change(samples);
    if (music && song) {
      const quiet = under && Float32Array.from({ length: size }, (_unused, i) => under((samples[0]![i]! + samples[1]![i]!) / 2));
      for (let at = 0; at < size;) {
        const from = ((done + at) / RATE) % song, count = Math.min(size - at, song === Infinity ? size : Math.max(1, Math.round((song - from) * RATE)));
        const played = await music(from, count);
        // Music fades away over the last second and a half instead of stopping dead.
        for (let c = 0; c < 2; c += 1) for (let i = 0; i < count; i += 1) samples[c]![at + i]! += played[c]![i]! * edit.music!.volume * (quiet ? quiet[at + i]! : 1) * Math.min(1, (total - done - at - i) / (1.5 * RATE));
        at += count;
      }
    }
    for (const one of beside) {
      const count = Math.min(size, Math.round(one.length * RATE) - done);
      if (count <= 0) continue;
      const also = await one.read(one.start + done / RATE, count);
      for (let c = 0; c < 2; c += 1) for (let i = 0; i < count; i += 1) samples[c]![i]! += also[c]![i]! * one.volume;
    }
    if (edit.fade) for (let c = 0; c < 2; c += 1) for (let i = 0; i < size; i += 1) samples[c]![i]! *= Math.min(1, (done + i) / (edit.fade * RATE), (total - done - i) / (edit.fade * RATE));
    if (gain !== 1) for (const channel of samples) for (let i = 0; i < channel.length; i += 1) channel[i]! *= gain;
    samples.forEach(soften);
    done += size;
    return samples;
  };
  if (!edit.mute) for (const [id, read] of readers) {
    const used = plan.parts.filter(part => part.video === id && !part.hold);
    if (!used.length) continue;
    const from = Math.min(...used.map(part => part.start)), to = Math.max(...used.map(part => part.end));
    if (edit.clean && !heard.has(id)) {
      // A minute from different places says enough about a steady noise.
      const pieces = to - from <= 60 ? [[from, to - from]] : [0, 1, 2].map(i => [from + (to - from - 20) * i / 2, 20]);
      heard.set(id, await noiseOf((async function* () { for (const [at, length] of pieces) { throwIfStopped(signal); yield await read(at!, Math.round(length! / ratio * RATE), ratio); } })()));
    }
    if (edit.keep && !heard.has(`${id} sides`)) {
      if (!isStereo(await read((from + to) / 2 - Math.min(10, (to - from) / 2), Math.round(Math.min(20, to - from) * RATE)))) throw new Error(`both sides of ${id} carry the same sound, so its voice and music cannot be told apart here`);
      heard.set(`${id} sides`, new Float32Array(0));
    }
  }
  for (const [index, part] of plan.parts.entries()) {
    const begin = Math.round(part.at * RATE), length = (index + 1 < plan.parts.length ? Math.round(plan.parts[index + 1]!.at * RATE) : total) - begin;
    const read = edit.mute || part.hold ? undefined : readers.get(part.video);
    // Played faster the sound is also higher; the pace is then put back without touching the pitch.
    const tempo = Math.abs(part.speed / ratio - 1) < 1e-6 ? undefined : new Tempo(part.speed / ratio, RATE);
    const stages = read ? [...(edit.clean ? [cleaner(heard.get(part.video)!)] : []), ...(edit.keep ? [middleOnly(edit.keep, RATE)] : []), ...(edit.effect === 'robot' ? [robot()] : [])] : [];
    const whole = tempo ? Math.round((part.end - part.start) / ratio * RATE) : length;
    let made = 0, taken = 0;
    const cut = (samples: Float32Array[]) => {
      const kept = samples.map(channel => channel.length > length - made ? channel.slice(0, length - made) : channel);
      // A few milliseconds of fade at every cut: a wave broken in the middle is heard as a click.
      for (const channel of kept) for (let i = 0; i < channel.length; i += 1) { const near = Math.min(made + i, length - 1 - made - i); if (near < edge) channel[i]! *= near / edge; }
      made += kept[0]!.length;
      return kept;
    };
    while (made < length) {
      throwIfStopped(signal);
      const count = Math.min(block, whole - taken), last = whole - taken <= block;
      if (!read || count <= 0) { yield await finish(cut([0, 1].map(() => new Float32Array(Math.min(block, length - made))))); continue; }
      const from = part.reverse ? part.end - (taken + count) / RATE * ratio : part.start + taken / RATE * ratio;
      let samples = await read(from, count, ratio);
      for (const one of edit.bleeps) if (one.video === part.video) {
        const first = Math.max(0, Math.round((one.start - from) / ratio * RATE)), stop = Math.min(count, Math.round((one.end - from) / ratio * RATE));
        for (const channel of samples) for (let i = first; i < stop; i += 1) channel[i] = one.beep ? 0.16 * Math.sin(2 * Math.PI * 1000 * (from + i / RATE * ratio)) : 0;
      }
      if (part.reverse) samples.forEach(channel => channel.reverse());
      for (const stage of stages) samples = stage.push(samples, last);
      taken += count;
      if (tempo) samples = tempo.push(samples, last);
      if (samples[0]!.length) yield await finish(cut(samples));
    }
  }
}

/** How loud the finished sound is at each picture, for the moving bars. */
async function loudness(sound: AsyncGenerator<Float32Array[]>, plan: EditPlan): Promise<Float32Array> {
  const energy = new Float64Array(plan.frames + 1), step = RATE / plan.fps;
  let at = 0;
  for await (const [left, right] of sound) for (let i = 0; i < left!.length; i += 1, at += 1) energy[Math.min(plan.frames, Math.floor(at / step))]! += left![i]! ** 2 + right![i]! ** 2;
  const loud = Float32Array.from(energy, value => Math.sqrt(value / step)), high = Float32Array.from(loud).sort()[Math.floor(loud.length * 0.97)] || 1;
  return loud.map(value => Math.min(1, value / high));
}

type Shot = HTMLCanvasElement | undefined;
const copyOf = (picture: HTMLCanvasElement) => { const copy = canvasOf(picture.width, picture.height); drawing(copy).drawImage(picture, 0, 0); return copy; };
/** The pictures at the given moments, in the order given, also when that is backwards. */
async function* shots(sink: CanvasSink, times: readonly number[], backwards = false): AsyncGenerator<Shot> {
  if (!backwards) { for await (const shot of sink.canvasesAtTimestamps(times)) yield shot?.canvas as Shot; return; }
  // Decoders only run forwards, so a short run is read, kept and handed out from its end.
  for (let at = 0; at < times.length; at += 16) {
    const run: Shot[] = [];
    for await (const shot of sink.canvasesAtTimestamps(times.slice(at, at + 16).reverse())) run.push(shot ? copyOf(shot.canvas as HTMLCanvasElement) : undefined);
    yield* run.reverse();
  }
}
/** Small grey pictures of a stretch of a video, for measuring movement. */
async function* greys(source: Source, width: number, times: readonly number[], signal?: AbortSignal): AsyncGenerator<{ time: number; picture: Grey }> {
  const height = Math.max(8, Math.round(width * source.facts.height / source.facts.width)), sink = new CanvasSink(source.video!, { width, height, fit: 'fill', poolSize: 1 });
  let i = 0;
  for await (const shot of sink.canvasesAtTimestamps(times)) {
    throwIfStopped(signal);
    if (shot) yield { time: times[i]!, picture: greyOf((shot.canvas.getContext('2d') as CanvasRenderingContext2D).getImageData(0, 0, width, height).data, width, height) };
    i += 1;
  }
}
const evenly = (from: number, to: number, step: number) => Array.from({ length: Math.max(1, Math.ceil((to - from) / step - 1e-6)) }, (_unused, i) => from + i * step);

async function watched(source: Source, from: number, to: number, ask: WatchAsk, signal?: AbortSignal, onProgress?: (part: number) => void): Promise<Watch> {
  const scene: Grey[] = [], width = Math.min(256, source.facts.width);
  for await (const { picture } of greys(source, width, evenly(from, to, Math.max(0.1, (to - from) / 31)), signal)) scene.push(picture);
  if (!scene.length) throw new Error('its pictures could not be read');
  const watch = createWatch(emptyScene(scene), scene[0]!.width, scene[0]!.height, ask), times = evenly(from, to, 1 / Math.min(12, Math.max(6, source.facts.fps || 12)));
  let seen = 0;
  for await (const { time, picture } of greys(source, width, times, signal)) { watch.see(picture, time); seen += 1; if (seen % 40 === 0) onProgress?.(seen / times.length); }
  return watch.end();
}

/** Counts what moves in one video, with a picture of where and a table of every one. */
export async function watchFile(id: string, file: File | undefined, ask: WatchAsk & { start?: number; end?: number }, signal?: AbortSignal, onProgress?: (part: number) => void): Promise<{ facts: string[]; picture: HTMLCanvasElement; table: string }> {
  const source = await openSource(id, file);
  try {
    if (!source.video) throw new Error(`${id} has no moving picture.`);
    if (!(await source.video.canDecode())) throw new Error(`This browser cannot show the pictures of ${id}.`);
    const from = Math.min(ask.start ?? 0, source.facts.duration - 0.1), to = Math.min(ask.end ?? Infinity, source.facts.duration), watch = await watched(source as Source, from, to, ask, signal, onProgress);
    const shot = await new CanvasSink(source.video, { width: Math.min(1280, source.facts.width) }).getCanvas((from + to) / 2);
    if (!shot) throw new Error(`${id} has no picture there.`);
    const picture = heatPicture(shot.canvas as HTMLCanvasElement, watch.heat, watch.width, watch.height);
    guides(drawing(picture), ask, area => [area[0] * picture.width, area[1] * picture.height, area[2] * picture.width, area[3] * picture.height]);
    return { facts: watchFacts(watch, ask).map((line, i) => i ? line : `${id} from ${clock(from)} to ${clock(to)}: ${line}`), picture, table: watchTable(watch) };
  } finally { source.input?.dispose(); }
}
/** The counting line and the watched area. */
function guides(context: CanvasRenderingContext2D, ask: WatchAsk, at: (area: Region) => readonly number[]) {
  context.save(); context.strokeStyle = '#ffd60a'; context.lineWidth = Math.max(2, context.canvas.width / 400); context.setLineDash([context.lineWidth * 4, context.lineWidth * 3]);
  if (ask.line) { const [x1, y1, x2, y2] = ask.line, [ax, ay] = at([x1, y1, 0, 0]), [bx, by] = at([x2, y2, 0, 0]); context.beginPath(); context.moveTo(ax!, ay!); context.lineTo(bx!, by!); context.stroke(); }
  if (ask.region) { const [x, y, w, h] = at(ask.region); context.strokeRect(x!, y!, w!, h!); }
  context.restore();
}

/** How much louder a quiet recording must become, from its loud moments and its peak. */
async function gainFor(sound: AsyncGenerator<Float32Array[]>): Promise<number> {
  let peak = 0;
  const levels: number[] = [];
  for await (const [left] of sound) for (let at = 0; at < left!.length; at += 4800) {
    let energy = 0;
    const to = Math.min(left!.length, at + 4800);
    for (let i = at; i < to; i += 1) { energy += left![i]! ** 2; peak = Math.max(peak, Math.abs(left![i]!)); }
    levels.push(Math.sqrt(energy / (to - at)));
  }
  const loud = levels.sort((a, b) => a - b)[Math.floor(levels.length * 0.85)] ?? 0;
  return loud < 0.0005 ? 1 : Math.max(0.25, Math.min(12, 0.13 / loud, 1.6 / peak));
}

/** The path of the crop: the subject's middle, smoothed so the picture glides instead of shaking. */
export function glide(path: readonly Sighting[], time: number, reach = 0.7): [number, number] {
  let x = 0, y = 0, weight = 0;
  for (let step = -4; step <= 4; step += 1) {
    const [left, top, width, height] = placeAt(path, time + step * reach / 4)!, near = 5 - Math.abs(step);
    x += (left + width / 2) * near; y += (top + height / 2) * near; weight += near;
  }
  return [x / weight, y / weight];
}

/** Follows each area to hide, or to keep in view, through the stretch of the source that is used. */
async function followed(wanted: ReadonlyArray<EditRequest['hide'][number]>, plan: EditPlan, sources: ReadonlyMap<string, Source | Still>, signal?: AbortSignal, purpose: 'cover' | 'crop' = 'cover'): Promise<{ paths: Sighting[][]; notes: string[] }> {
  const paths: Sighting[][] = [], notes: string[] = [];
  for (const one of wanted) {
    const source = sources.get(one.video), used = plan.parts.filter(part => part.video === one.video), length = source?.facts.duration ?? 0;
    if (source?.picture) { paths.push([{ time: 0, region: one.region, found: true }]); continue; }
    if (!source?.video || !used.length) { if (purpose === 'cover') notes.push(`Nothing was covered in ${one.video}: it is not part of this file.`); paths.push([]); continue; }
    if (!one.follow) { paths.push([{ time: one.at, region: one.region, found: true }]); continue; }
    const from = Math.max(one.start ?? 0, Math.min(...used.map(part => part.start))), to = Math.min(one.end ?? Infinity, length, Math.max(...used.map(part => part.end)));
    const width = Math.min(480, source.facts.width), height = Math.max(8, Math.round(width * source.facts.height / source.facts.width));
    const sink = new CanvasSink(source.video, { width, height, fit: 'fill', poolSize: 1 });
    const grey = async (time: number) => { const shot = await sink.getCanvas(time); if (!shot) return; return greyOf((shot.canvas.getContext('2d') as CanvasRenderingContext2D).getImageData(0, 0, width, height).data, width, height); };
    const at = Math.max(from, Math.min(one.at, to)), first = await grey(at);
    if (!first) throw new Error(`${one.video} has no picture at ${clock(at)}.`);
    const step = 1 / Math.min(15, Math.max(8, source.facts.fps || 15)), path: Sighting[] = [{ time: at, region: one.region, found: true }];
    // Followed onwards and backwards from the moment that was pointed at.
    const onwards = createTracker(first, one.region), backwards = createTracker(first, one.region);
    const times = Array.from({ length: Math.max(0, Math.ceil((to - at) / step)) }, (_unused, i) => Math.min(to - 0.001, at + (i + 1) * step));
    let i = 0;
    for await (const shot of sink.canvasesAtTimestamps(times)) {
      throwIfStopped(signal);
      if (shot) path.push(onwards.next(greyOf((shot.canvas.getContext('2d') as CanvasRenderingContext2D).getImageData(0, 0, width, height).data, width, height), times[i]!));
      i += 1;
    }
    // Reading backwards picture by picture is slow for a decoder, so a second is read forwards and then used in reverse.
    for (let end = at; end > from + 0.001; end -= 1) {
      const begin = Math.max(from, end - 1), run: Array<{ time: number; picture: ReturnType<typeof greyOf> }> = [], moments = Array.from({ length: Math.ceil((end - begin) / step - 1e-6) }, (_unused, k) => begin + k * step);
      let k = 0;
      for await (const shot of sink.canvasesAtTimestamps(moments)) {
        throwIfStopped(signal);
        if (shot) run.push({ time: moments[k]!, picture: greyOf((shot.canvas.getContext('2d') as CanvasRenderingContext2D).getImageData(0, 0, width, height).data, width, height) });
        k += 1;
      }
      for (const { time, picture } of run.reverse()) path.unshift(backwards.next(picture, time));
    }
    const lost = lostSpans(path).filter(span => span.end - span.start > 0.15);
    if (lost.length) notes.push(purpose === 'crop' ? `The subject was out of view in ${one.video} at ${lost.slice(0, 6).map(span => `${clock(span.start)}–${clock(span.end)}`).join(', ')}; the crop waited there.` : `The covered area was lost from view in ${one.video} at ${lost.slice(0, 6).map(span => `${clock(span.start)}–${clock(span.end)}`).join(', ')}${lost.length > 6 ? ' and more' : ''}. The cover stayed where it was last seen: check those moments before sharing.`);
    paths.push(path);
  }
  return { paths, notes };
}

function cover(context: CanvasRenderingContext2D, plan: { width: number; height: number }, spot: { x: number; y: number; width: number; height: number }, style: 'blur' | 'box', small: HTMLCanvasElement) {
  // A margin, since what is followed can sit a little off between two pictures.
  const grow = 0.12, x = Math.max(0, Math.floor(spot.x - spot.width * grow)), y = Math.max(0, Math.floor(spot.y - spot.height * grow));
  const width = Math.min(plan.width, Math.ceil(spot.x + spot.width * (1 + grow))) - x, height = Math.min(plan.height, Math.ceil(spot.y + spot.height * (1 + grow))) - y;
  if (width < 1 || height < 1) return;
  if (style === 'box') { context.fillStyle = '#000'; context.fillRect(x, y, width, height); return; }
  // A few large squares: a soft blur of letters or a face can be undone, this cannot.
  const across = Math.max(1, Math.min(8, Math.round(width / 12))), down = Math.max(1, Math.min(8, Math.round(height / 12)));
  const tiny = drawing(small);
  small.width = across; small.height = down;
  tiny.imageSmoothingQuality = 'high';
  tiny.drawImage(context.canvas, x, y, width, height, 0, 0, across, down);
  context.imageSmoothingEnabled = false;
  context.drawImage(small, 0, 0, across, down, x, y, width, height);
  context.imageSmoothingEnabled = true;
}

/** Opens the finished file and reads it, so a broken or cut-off one is never handed over. */
async function checked(blob: Blob, plan: EditPlan, wants: { picture: boolean; sound: boolean }): Promise<string | undefined> {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const video = await input.getPrimaryVideoTrack(), audio = await input.getPrimaryAudioTrack();
    if (Boolean(video) !== wants.picture || (wants.sound && !audio)) throw new Error('a track is missing');
    const length = await (video ?? audio)!.computeDuration();
    if (Math.abs(length - plan.duration) > Math.max(0.12, 2 / plan.fps)) throw new Error(`it is ${length.toFixed(2)} seconds long instead of ${plan.duration.toFixed(2)}`);
    if (audio && !(await new AudioBufferSink(audio).getBuffer(plan.duration / 2))) throw new Error('its sound cannot be read');
    if (!video) return;
    if (await video.getDisplayWidth() !== plan.width || await video.getDisplayHeight() !== plan.height) throw new Error('its size is wrong');
    const sink = new CanvasSink(video, { width: 160, height: Math.max(1, Math.round(160 * plan.height / plan.width)), fit: 'fill' });
    let still: string | undefined;
    for (const at of [0, plan.duration / 2, Math.max(0, plan.duration - 1.5 / plan.fps)]) {
      const shot = await sink.getCanvas(at);
      if (!shot) throw new Error(`no picture can be read at ${at.toFixed(1)} seconds`);
      if (at || !still) { const small = canvasOf(shot.canvas.width, shot.canvas.height); drawing(small).drawImage(shot.canvas, 0, 0); if (!still || at === plan.duration / 2) still = small.toDataURL('image/jpeg', 0.6); }
    }
    return still;
  } catch (error) {
    throw new Error(`The file was written but did not pass its check (${error instanceof Error ? error.message : 'it cannot be opened'}), so it is not offered.`);
  } finally { input.dispose(); }
}

export async function makeFile(edit: EditRequest, help: RenderHelp): Promise<MadeFile> {
  const { signal, onProgress } = help, sources = new Map<string, Source | Still>(), notes: string[] = [];
  let sharper: Sharpener | undefined;
  try {
    for (const id of new Set([...edit.parts.filter(part => !part.card).map(part => part.video), ...(edit.music?.video ? [edit.music.video] : []), ...edit.withs.map(one => one.video), ...edit.erase.map(one => one.video), ...edit.overlays.map(one => one.picture), ...(edit.background && isPicture(edit.background) ? [edit.background] : [])])) { throwIfStopped(signal); sources.set(id, await openSource(id, help.fileOf(id))); }
    if (edit.parts.some(part => part.card)) sources.set(CARD, { video: null, audio: null, picture: canvasOf(2, 2), facts: { duration: 3600, width: 0, height: 0, fps: 0, hasSound: false } });
    if (edit.panorama || edit.erase.length || edit.flatten || edit.cutout) {
      onProgress?.(0);
      await prepare(edit, {
        notes, signal,
        async picture(id, start) {
          const source = sources.get(id);
          if (!source) throw new Error(`${id} is not available in this conversation.`);
          if (source.picture) return { canvas: source.picture, facts: source.facts };
          const shot = source.video && await new CanvasSink(source.video, { width: source.facts.width, height: source.facts.height, fit: 'fill' }).getCanvas(start);
          if (!shot) throw new Error(`${id} has no picture there.`);
          return { canvas: shot.canvas as HTMLCanvasElement, facts: source.facts };
        },
        replace(id, picture) { sources.get(id)?.input?.dispose(); sources.set(id, { video: null, audio: null, picture, facts: { duration: 3600, width: picture.width, height: picture.height, fps: 0, hasSound: false } }); },
      });
    }
    const quiet = new Map<string, readonly Span[]>();
    if (edit.tighten) for (const id of new Set(edit.parts.map(part => part.video))) if (sources.get(id)!.audio) quiet.set(id, await help.quietOf(id));
    const plan = planEdit(edit, id => sources.get(id)?.facts, id => quiet.get(id) ?? []);
    const spoken = plan.parts.flatMap(part => (part.say ? [{ ...part.say, start: part.at, end: part.at + part.frames / plan.fps }] : []));
    if (edit.tighten) notes.push(plan.removed > 0.05 ? `${plan.removed.toFixed(1)} seconds of pauses were taken out.` : 'No long pauses were found, so none were taken out.');
    const finished = (file: File, more: Partial<MadeFile> = {}): MadeFile => ({ file, notes, ...more });

    const cues: Cue[] = [];
    let unread: string | undefined;
    if (edit.captions) {
      for (const id of new Set(edit.parts.filter(part => !part.card).map(part => part.video))) {
        const heard = edit.lines ? { cues: edit.lines } : await help.cuesOf(id);
        cues.push(...projectCues(heard.cues, plan.parts.filter(part => !part.hold && !part.reverse), id));
        if ('note' in heard && heard.note) { notes.push(heard.note); unread ??= heard.note; }
      }
      cues.sort((a, b) => a.start - b.start);
      // A film of several parts is still the film without captions, and says so; captions alone cannot be made from silence.
      const alone = isWords(edit.format) || edit.parts.length < 2;
      if (!cues.length && !alone) notes.push(unread ? 'It has no captions, because the speech could not be read.' : 'It has no captions, because nobody speaks in it.');
      else if (!cues.length && plan.parts.every(part => part.card || part.hold || part.reverse)) throw new Error('Captions need a part that plays forwards.');
      if (!cues.length && alone) throw new Error(unread ? `The speech could not be read for captions: ${unread}` : 'No speech was heard in this part, so there is nothing to write as captions.');
    }
    if (isWords(edit.format)) {
      const [write, type] = ({ srt: [toSrt, 'application/x-subrip'], vtt: [toVtt, 'text/vtt'], txt: [toText, 'text/plain'], csv: [toCsv, 'text/csv'] } as const)[edit.format as 'srt'];
      return finished(new File([write(cues)], edit.name, { type }), { seconds: plan.duration });
    }
    if (edit.words) notes.push('The coloured word follows the length of each line, so it can be slightly early or late.');

    const pictures = isFilm(edit.format) || edit.format === 'gif' || isStill(edit.format);
    if (pictures && !plan.width) throw new Error('This is a sound recording with no picture. Ask for m4a or wav, for moving bars with wave true, or add a video.');
    if (pictures) for (const [id, source] of sources) if (source.video && !(await source.video.canDecode())) throw new Error(`This browser cannot show the pictures of ${id}. Another browser, such as Chrome or Edge, may.`);
    const audible = Boolean(edit.music?.style) || [...sources.entries()].some(([id, source]) => source.audio && (id === edit.music?.video || edit.withs.some(one => one.video === id && one.volume > 0) || (!edit.mute && edit.parts.some(part => part.video === id))));
    const sound = audible && edit.format !== 'gif' && !isStill(edit.format);
    if (!pictures && !sound) throw new Error('There is no sound to save.');
    if (sound) for (const [id, source] of sources) if (source.audio && !(await source.audio.canDecode())) throw new Error(`This browser cannot play the sound of ${id}.`);

    const canvas = canvasOf(plan.width || 2, plan.height || 2), context = drawing(canvas, edit.format === 'gif'), small = canvasOf(8, 8);
    // Only an edit that changes the picture itself needs a second canvas; a plain cut is drawn straight onto the first.
    const layered = pictures && Boolean(edit.turn || edit.flip || edit.look || edit.key || edit.steady || edit.place || edit.transition || edit.style || edit.withs.length || edit.background === 'blur' || plan.parts.some(part => part.move));
    const [px, py, pw, ph] = edit.place ?? [0, 0, 1, 1], room = { width: Math.max(2, Math.round(pw * plan.width)), height: Math.max(2, Math.round(ph * plan.height)) };
    const stage = edit.turn % 180 ? { width: room.height, height: room.width } : room, look = edit.look && { ...edit.look };
    const haze = drawing(edit.background === 'blur' ? canvasOf(128 * Math.min(1, plan.width / plan.height), 128 * Math.min(1, plan.height / plan.width)) : small);
    const touched = Boolean(edit.key || edit.style || look?.sharpen || look?.calm);
    // Only sharper: the graphics chip does it, and the picture never has to come back to the processor.
    if (pictures && look?.sharpen && !look.calm && !edit.key && !edit.style) sharper = createSharpener(Math.round(stage.width), Math.round(stage.height), look.sharpen);
    const layer = layered ? drawing(canvasOf(stage.width, stage.height), touched && !sharper) : context;
    if (look && !('filter' in context)) throw new Error('This browser cannot change colours. Chrome, Edge or Firefox can.');
    const hidden = pictures ? await followed(edit.hide, plan, sources, signal) : { paths: [], notes: [] };
    // Following a subject only means something when part of the picture is cut away.
    const kept = pictures && edit.focus.length ? await followed(edit.focus.map(one => ({ ...one, follow: true, style: 'box' as const })), plan, sources, signal, 'crop') : { paths: [], notes: [] };
    notes.push(...kept.notes);
    const heardOnce: Heard = new Map(), shakes = new Map<string, Shake[]>(), marks = new Map<string, Watch>();
    if (pictures && (edit.steady || edit.mark)) for (const id of new Set(plan.parts.filter(part => !part.hold).map(part => part.video))) {
      const source = sources.get(id)!, used = plan.parts.filter(part => part.video === id && !part.hold);
      if (!source.video) continue;
      const from = Math.min(...used.map(part => part.start)), to = Math.min(source.facts.duration, Math.max(...used.map(part => part.end)));
      if (edit.steady) {
        let shake: ReturnType<typeof createShake> | undefined;
        for await (const { time, picture } of greys(source as Source, Math.min(320, source.facts.width), evenly(from, to, 1 / Math.min(30, source.facts.fps || 30)), signal)) { if (shake) shake.next(picture, time); else shake = createShake(picture, time); }
        if (shake) shakes.set(id, shake.path);
      }
      if (edit.mark) { const watch = await watched(source as Source, from, to, edit.mark, signal); marks.set(id, watch); notes.push(...watchFacts(watch, edit.mark)); }
    }
    if (look?.auto) {
      const samples: Rgba[] = [];
      for (const part of plan.parts.filter(one => !one.card).slice(0, 8)) {
        const source = sources.get(part.video)!, picture = source.picture ?? (source.video ? (await new CanvasSink(source.video, { width: 160 }).getCanvas((part.start + Math.min(part.end, source.facts.duration)) / 2))?.canvas as HTMLCanvasElement | undefined : undefined);
        if (picture) { const one = canvasOf(160, 90), tiny = drawing(one, true); tiny.drawImage(picture, 0, 0, 160, 90); samples.push(tiny.getImageData(0, 0, 160, 90)); }
      }
      if (samples.length) { const { brightness, contrast } = levelsOf(samples); look.brightness *= brightness; look.contrast *= contrast; }
    }
    const loud = edit.wave && audible && isFilm(edit.format) ? await loudness(soundOf(edit, plan, sources, heardOnce, signal), plan) : undefined;
    const seeThrough = (edit.format === 'png' || edit.format === 'webp') && (edit.background === 'transparent' || (!edit.background && (Boolean(edit.cutout) || Boolean(edit.key) || edit.parts.every(part => isPicture(part.video)))));
    const ground = () => {
      context.clearRect(0, 0, plan.width, plan.height);
      if (seeThrough) return;
      const behind = edit.background && isPicture(edit.background) ? sources.get(edit.background)!.picture! : undefined;
      context.fillStyle = edit.background?.startsWith('#') ? edit.background : edit.cutout ? '#fff' : '#000';
      context.fillRect(0, 0, plan.width, plan.height);
      if (behind) fitted(context, behind, [0, 0, 1, 1], plan, 'crop');
    };
    notes.push(...hidden.notes);
    const bench = edit.style && isFilm(edit.format) ? Math.min(1, 960 / Math.max(stage.width, stage.height)) : 1;
    /** What is changed on the pixels of a part's own picture, before it takes its place. */
    const touch = () => {
      if (edit.style && bench < 1) {
        const one = canvasOf(stage.width * bench, stage.height * bench), tiny = drawing(one, true);
        tiny.drawImage(layer.canvas, 0, 0, one.width, one.height);
        const image = tiny.getImageData(0, 0, one.width, one.height);
        if (edit.key) keyed(image, edit.key.colour, edit.key.width);
        styled(image, edit.style); tiny.putImageData(image, 0, 0);
        layer.clearRect(0, 0, stage.width, stage.height); layer.drawImage(one, 0, 0, stage.width, stage.height);
        return;
      }
      const sharp = sharper?.draw(layer.canvas);
      if (sharp) { layer.save(); layer.resetTransform(); layer.filter = 'none'; layer.globalAlpha = 1; layer.globalCompositeOperation = 'copy'; layer.drawImage(sharp, 0, 0); layer.restore(); return; }
      const image = layer.getImageData(0, 0, stage.width, stage.height);
      if (edit.key) keyed(image, edit.key.colour, edit.key.width);
      if (look?.sharpen || look?.calm) detailed(image, look.sharpen, look.calm);
      if (edit.style) styled(image, edit.style);
      layer.putImageData(image, 0, 0);
    };
    const drawAll = async (each: (frame: number) => Promise<void> | void) => {
      let frame = 0, before: HTMLCanvasElement | undefined;
      const spare = edit.transition ? canvasOf(plan.width, plan.height) : small;
      // Other videos run along with the finished file, each read once from its start.
      const others = edit.withs.map(one => {
        const source = sources.get(one.video)!;
        if (!source.video) return { one, picture: source.picture as Shot, next: undefined };
        const count = Math.min(plan.frames, Math.max(1, Math.floor((source.facts.duration - one.start) * plan.fps)));
        const sink = new CanvasSink(source.video, { width: Math.max(2, Math.round(one.place[2] * plan.width)), height: Math.max(2, Math.round(one.place[3] * plan.height)), fit: one.fit === 'pad' ? 'contain' : 'cover', poolSize: 2, alpha: one.fit === 'pad' });
        return { one, picture: undefined as Shot, next: shots(sink, Array.from({ length: count }, (_unused, i) => one.start + i / plan.fps)) };
      });
      const beside = (behind: boolean) => { for (const { one, picture } of others) if (one.behind === behind && picture) fitted(context, picture, [0, 0, 1, 1], { width: one.place[2] * plan.width, height: one.place[3] * plan.height }, one.fit, one.place[0] * plan.width, one.place[1] * plan.height); };
      try {
        for (const [index, part] of plan.parts.entries()) {
          const source = sources.get(part.video)!, [x, y, w, h] = part.region, { width: W, height: H } = source.facts, opened = frame, next = plan.parts[index + 1];
          const following = edit.focus.findIndex(one => one.video === part.video), path = kept.paths[following], shake = part.hold ? undefined : shakes.get(part.video), watch = marks.get(part.video), fit = path?.length ? 'crop' : edit.fit;
          const windowAt = (time: number): Region => {
            if (!path?.length) return part.region;
            const wide = Math.min(W * w, H * h * stage.width / stage.height) / W, tall = wide * W * stage.height / stage.width / H, [cx, cy] = glide(path, time);
            return [Math.max(x, Math.min(x + w - wide, cx - wide / 2)), Math.max(y, Math.min(y + h - tall, cy - tall / 2)), wide, tall];
          };
          const covered = (time: number) => {
            edit.hide.forEach((one, i) => {
              if (one.video !== part.video || time < (one.start ?? 0) || time > (one.end ?? Infinity)) return;
              const place: Region | undefined = placeAt(hidden.paths[i]!, time);
              if (place) cover(layer, stage, landed(place, windowAt(time), source.facts, stage, fit), one.style, small);
            });
            if (!watch) return;
            const at = (area: Region) => { const spot = landed(area, windowAt(time), source.facts, stage, fit); return [spot.x, spot.y, spot.width, spot.height] as const; }, size = Math.max(12, Math.round(stage.width / 48));
            guides(layer, edit.mark!, at);
            layer.save(); layer.font = `600 ${size}px system-ui, sans-serif`; layer.textBaseline = 'top'; layer.lineWidth = Math.max(2, stage.width / 480);
            for (const mover of watch.movers) {
              if (time < mover.from || time > mover.to) continue;
              const place = placeAt(mover.path.map(step => ({ time: step.time, region: step.box, found: true })), time)!, [bx, by, bw, bh] = at(place), counted = mover.crossed && mover.crossed.time <= time;
              layer.strokeStyle = layer.fillStyle = counted ? '#34d399' : '#38bdf8';
              layer.strokeRect(bx, by, bw, bh); layer.fillRect(bx, Math.max(0, by - size * 1.3), size * (0.7 + 0.6 * String(mover.id).length), size * 1.3);
              layer.fillStyle = '#000'; layer.fillText(String(mover.id), bx + size * 0.3, Math.max(0, by - size * 1.3) + size * 0.15);
            }
            if (edit.mark!.line) { const count = String(watch.movers.filter(mover => mover.crossed && mover.crossed.time <= time).length); layer.font = `700 ${size * 2}px system-ui, sans-serif`; layer.fillStyle = '#000'; layer.fillRect(size, size, layer.measureText(count).width + size, size * 2.5); layer.fillStyle = '#34d399'; layer.fillText(count, size * 1.5, size * 1.3); }
            layer.restore();
          };
          const words = () => {
            const now = frame / plan.fps, cue = edit.captions ? cues.find(line => line.start <= now && line.end > now) : undefined;
            for (const one of edit.overlays) if (now >= (one.start ?? 0) && now < (one.end ?? Infinity)) {
              const logo = sources.get(one.picture)!.picture!;
              context.globalAlpha = one.opacity;
              fitted(context, logo, [0, 0, 1, 1], { width: one.region[2] * plan.width, height: one.region[3] * plan.height }, 'pad', one.region[0] * plan.width, one.region[1] * plan.height);
              context.globalAlpha = 1;
            }
            for (const text of [...edit.texts, ...spoken]) if (now >= (text.start ?? 0) && now < (text.end ?? Infinity)) writeText(context, plan, text.text, text.place, text);
            if (cue) writeText(context, plan, cue.text, edit.captionPlace, edit.words ? { said: saidOf(cue, now) } : {});
            if (edit.fade) {
              const dark = 1 - Math.min(1, (now + 0.5 / plan.fps) / edit.fade, (plan.duration - now - 0.5 / plan.fps) / edit.fade);
              if (dark > 0) { context.fillStyle = `rgba(0,0,0,${dark})`; context.fillRect(0, 0, plan.width, plan.height); }
            }
          };
          const blended = edit.transition && part.first && index ? Math.min(Math.round(edit.transition.seconds * plan.fps), Math.floor(part.frames * 0.8)) : 0;
          const step = async (time: number, picture?: HTMLCanvasElement) => {
            throwIfStopped(signal);
            ground();
            for (const other of others) if (other.next) { const got = await other.next.next(); if (!got.done && got.value) other.picture = got.value; }
            if (layered) beside(true);
            const nth = frame - opened;
            if (part.card) drawCard(context, plan, part.card, edit.transition && index ? 9 : nth / plan.fps, edit.transition && next ? 9 : (part.frames - nth) / plan.fps);
            else if (picture) {
              const loose = Boolean(path?.length || source.picture);
              if (edit.background === 'blur') {
                // The same picture, large and soft, fills what the whole picture leaves free.
                const aspect = w * W / (h * H), wide = Math.min(1, aspect * stage.height / stage.width), tall = Math.min(1, stage.width / aspect / stage.height);
                // Softened on a tiny copy and then enlarged: it looks the same and costs a fraction.
                haze.filter = 'blur(3px) brightness(.7)';
                fitted(haze, picture, loose ? part.region : [(1 - wide) / 2, (1 - tall) / 2, wide, tall], { width: haze.canvas.width * 1.2, height: haze.canvas.height * 1.2 }, 'crop', -haze.canvas.width * 0.1, -haze.canvas.height * 0.1);
                context.drawImage(haze.canvas, 0, 0, plan.width, plan.height);
              }
              if (layered) layer.clearRect(0, 0, stage.width, stage.height);
              if (loose) fitted(layer, picture, windowAt(time), stage, fit); else layer.drawImage(picture, 0, 0);
              covered(time);
              if (layered) {
                if (touched) touch();
                if (look && (look.warmth || look.vignette)) lit(layer, look, stage);
                const slow = moved(part.move, part.frames > 1 ? nth / (part.frames - 1) : 0), view = windowAt(time), per = (fit === 'crop' ? Math.max : Math.min)(stage.width / (view[2] * W), stage.height / (view[3] * H)) * W;
                const margin = 0.06, calm = shake ? calmAt(shake, time, margin) : { x: 0, y: 0, turn: 0 }, grow = slow.scale * (shake ? 1 + 2 * margin : 1);
                context.save();
                context.beginPath(); context.rect(px * plan.width, py * plan.height, room.width, room.height); context.clip();
                context.translate(px * plan.width + room.width / 2, py * plan.height + room.height / 2);
                context.scale(edit.flip === 'horizontal' ? -1 : 1, edit.flip === 'vertical' ? -1 : 1);
                context.rotate(edit.turn * Math.PI / 180);
                context.scale(grow, grow);
                context.translate(calm.x * per + slow.x * stage.width, calm.y * per + slow.y * stage.height);
                context.rotate(calm.turn);
                if (look) context.filter = filterOf(look, stage);
                context.drawImage(layer.canvas, -stage.width / 2, -stage.height / 2);
                context.restore();
              }
            } else if (loud) drawWave(context, plan, loud, frame, edit.background?.startsWith('#') && channels(edit.background).reduce((sum, value) => sum + value, 0) > 420 ? '#111827' : '#ffffff');
            if (layered) beside(false);
            if (blended && before && nth < blended) change(context, before, spare, edit.transition!.style, (nth + 1) / (blended + 1), plan);
            if (edit.transition && next?.first && nth === part.frames - 1) before = copyOf(canvas);
            words();
            await each(frame);
            frame += 1;
            if (frame % 10 === 0) onProgress?.(frame / plan.frames);
          };
          const times = Array.from({ length: part.frames }, (_unused, i) => part.hold ? part.start : Math.min(part.end - 0.0005, part.start + i * part.speed / plan.fps));
          if (part.reverse) times.reverse();
          if (!source.video) {
            for (const time of times) await step(time, part.card ? undefined : source.picture);
            continue;
          }
          const whole = w > 0.999 && h > 0.999;
          const sink = new CanvasSink(source.video, path?.length ? { width: W, height: H, fit: 'fill', poolSize: 2 } : { width: stage.width, height: stage.height, fit: edit.fit === 'pad' ? 'contain' : 'cover', poolSize: 2, alpha: edit.fit === 'pad' && Boolean(edit.background),
            ...(whole ? {} : { crop: { left: Math.round(x * W), top: Math.round(y * H), width: Math.max(1, Math.round(w * W)), height: Math.max(1, Math.round(h * H)) } }) });
          const opening = await source.video.getFirstTimestamp();
          if (part.hold) {
            const shot = await sink.getCanvas(Math.max(part.start, opening));
            if (!shot) throw new Error(`${part.video} has no picture at ${clock(part.start)}.`);
            for (const time of times) await step(time, shot.canvas as HTMLCanvasElement);
            continue;
          }
          let i = 0, last: Shot;
          for await (const shot of shots(sink, times.map(time => Math.max(time, opening)), part.reverse)) {
            if (!shot && !last) throw new Error(`${part.video} has no picture at ${clock(times[i]!)}.`);
            // Where a recording has a hole, its last picture stays, as a player would show it.
            await step(times[i]!, shot ?? last);
            // The reader keeps two pictures, so this one stays whole until after the next.
            if (shot) last = shot;
            i += 1;
          }
        }
      } finally { for (const other of others) await other.next?.return(undefined); }
    };

    if (isStill(edit.format)) {
      plan.parts = [{ ...plan.parts[0]!, frames: 1 }]; plan.frames = 1;
      await drawAll(() => {});
      if (edit.outline) { const image = context.getImageData(0, 0, plan.width, plan.height); image.data.set(outlineOf(image)); context.putImageData(image, 0, 0); }
      const type = edit.format === 'jpg' ? 'image/jpeg' : `image/${edit.format}`;
      const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, 0.92));
      // A browser that cannot write a format quietly writes another one.
      if (!blob?.size || blob.type !== type) throw new Error(`This browser could not write a ${edit.format} picture. Ask for png or jpg.`);
      const seen = await createImageBitmap(blob).catch(() => undefined);
      if (seen?.width !== plan.width || seen.height !== plan.height) throw new Error('The picture was written but could not be opened again, so it is not offered.');
      seen.close();
      return finished(new File([blob], edit.name, { type }), { width: plan.width, height: plan.height, thumbnail: thumbnailOf(canvas) });
    }
    if (edit.format === 'gif') {
      if (plan.duration > 60) throw new Error(`A GIF of ${Math.round(plan.duration)} seconds would be far larger than the video. Choose up to 60 seconds, or an mp4.`);
      const kept: Uint8ClampedArray[] = [], every = Math.max(1, Math.floor(plan.frames / 24));
      const take = () => context.getImageData(0, 0, plan.width, plan.height).data;
      await drawAll(frame => { if (frame % every === 0) kept.push(take()); });
      const gif = createGif(plan.width, plan.height, paletteOf(kept), plan.fps);
      await drawAll(() => gif.add(take()));
      const file = new File([gif.finish()], edit.name, { type: 'image/gif' });
      const seen = await createImageBitmap(file).catch(() => undefined);
      if (seen?.width !== plan.width) throw new Error('The GIF was written but could not be opened again, so it is not offered.');
      seen.close();
      return finished(file, { seconds: plan.duration, width: plan.width, height: plan.height, thumbnail: thumbnailOf(canvas) });
    }

    const wav = edit.format === 'wav', open = edit.format === 'webm' || edit.format === 'ogg', target = new BufferTarget();
    const output = new Output({ format: wav ? new WavOutputFormat() : edit.format === 'webm' ? new WebMOutputFormat() : edit.format === 'ogg' ? new OggOutputFormat() : edit.format === 'mov' ? new MovOutputFormat({ fastStart: 'in-memory' }) : new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
    const stop = () => { void output.cancel().catch(() => {}); };
    signal?.addEventListener('abort', stop, { once: true });
    try {
      const gain = sound && edit.level ? await gainFor(soundOf(edit, plan, sources, heardOnce, signal)) : 1;
      let film: CanvasSource | undefined, voice: AudioBufferSource | undefined;
      if (isFilm(edit.format)) {
        const bitrate = Math.round(Math.max(1_000_000, Math.min(24_000_000, plan.width * plan.height * plan.fps * 0.11)));
        const codec = await getFirstEncodableVideoCodec(open ? ['vp9', 'av1', 'vp8'] : ['avc', 'hevc', 'vp9', 'av1'], { width: plan.width, height: plan.height, bitrate });
        if (!codec) throw new Error(`This browser cannot write a ${plan.width}x${plan.height} video. Try a smaller size, or Chrome or Edge.`);
        if (codec !== 'avc' && !open) notes.push('This browser wrote the pictures in a newer format, which some older players cannot show.');
        film = new CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 2 });
        output.addVideoTrack(film, { frameRate: plan.fps });
      }
      if (sound) {
        const codec = wav ? 'pcm-s16' as const : !open && await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: RATE, bitrate: 160_000 }) ? 'aac' as const : await canEncodeAudio('opus') ? 'opus' as const : undefined;
        if (!codec) throw new Error('This browser cannot write sound. Use a current Chrome, Edge or Safari, or ask for the video without sound.');
        voice = new AudioBufferSource(codec === 'pcm-s16' ? { codec } : { codec, bitrate: 160_000 });
        output.addAudioTrack(voice);
      }
      await output.start();
      await Promise.all([
        film && drawAll(frame => film!.add(frame / plan.fps, 1 / plan.fps)).then(() => film!.close()),
        voice && (async () => {
          let heard = 0;
          for await (const samples of soundOf(edit, plan, sources, heardOnce, signal, gain)) {
            const buffer = new AudioBuffer({ length: samples[0]!.length, numberOfChannels: 2, sampleRate: RATE });
            samples.forEach((channel, c) => buffer.copyToChannel(channel as Float32Array<ArrayBuffer>, c));
            await voice!.add(buffer);
            heard += samples[0]!.length;
            if (!film) onProgress?.(heard / (plan.duration * RATE));
          }
          voice!.close();
        })(),
      ]);
      await output.finalize();
    } catch (error) {
      if (output.state !== 'canceled') await output.cancel().catch(() => {});
      throwIfStopped(signal);
      throw error;
    } finally { signal?.removeEventListener('abort', stop); }
    throwIfStopped(signal);
    const type = wav ? 'audio/wav' : edit.format === 'webm' ? 'video/webm' : edit.format === 'ogg' ? 'audio/ogg' : edit.format === 'mov' ? 'video/quicktime' : film(edit) ? 'video/mp4' : 'audio/mp4', file = new File([target.buffer!], edit.name, { type });
    const thumbnail = await checked(file, plan, { picture: film(edit), sound });
    if (film(edit) && !sound && !edit.mute && !audible) notes.push('The source has no sound, so this file has none.');
    return finished(file, { seconds: plan.duration, ...(film(edit) ? { width: plan.width, height: plan.height } : {}), ...(thumbnail ? { thumbnail } : {}) });
  } finally { sharper?.close(); for (const source of sources.values()) source.input?.dispose(); }
}
const film = (edit: EditRequest) => isFilm(edit.format);
function thumbnailOf(canvas: HTMLCanvasElement): string {
  const small = canvasOf(160, 160 * canvas.height / canvas.width), context = drawing(small);
  context.fillStyle = '#fff'; context.fillRect(0, 0, small.width, small.height);
  context.drawImage(canvas, 0, 0, small.width, small.height);
  return small.toDataURL('image/jpeg', 0.6);
}
