/**
 * Makes a file from the attached videos on the person's own device. Pictures and sound are read, drawn and written as
 * a stream, so length costs time and not memory, and nothing is uploaded. A finished file is opened again and read at
 * its start, middle and end before anyone is told it exists.
 */
import { ALL_FORMATS, MovOutputFormat, OggOutputFormat, WebMOutputFormat, AudioBufferSink, AudioBufferSource, BlobSource, BufferTarget, canEncodeAudio, Conversion, EncodedPacketSink, EncodedVideoPacketSource, StreamTarget, type MetadataTags, CanvasSink, CanvasSource, getFirstEncodableVideoCodec, Input, Mp4OutputFormat, Output, WavOutputFormat, type InputAudioTrack, type InputVideoTrack } from 'mediabunny';
import { change, drawCard, drawSound, drawWave, filterOf, fitted, heatPicture, lit, moved, saidOf, writeText } from './compose';
import { fewWords, projectCues, toCsv, toSrt, toText, toVtt, type Cue } from './cues';
import { canvasOf, contactSheet, drawing, throwIfStopped } from './decoder';
import { outlineOf } from './cutout';
import { CARD, channels, isClear, isFilm, isLoop, isMade, isPicture, isStill, isWords, landed, planEdit, type EditPlan, type EditRequest, type SourceFacts, type Span } from './edits';
import { appeal, growFor, lookedUp, moodOf, plainPoints, redrawn, straightened, touchedUp, viewInto, withoutBars, type Match } from './extras';
import { flashGuard } from './flashes';
import { beatsOf, steadyBeats } from './beats';
import { closer, zoomAt } from './keys';
import { throughLens } from './lens';
import { areasAt, coverable, find, type Found } from './found';
import { createGif, paletteOf } from './gif';
import type { Region } from './requests';
import { cleaner, composed, MUSIC_BEAT, ducker, echo, filter, isStereo, middleOnly, noiseOf, robot } from './effects';
import { oneMoment, detailed, keyed, levelsOf, styled, type Rgba } from './pixels';
import { createSharpener, type Sharpener } from './sharpen';
import { soften, Tempo } from './sound';
import { loudnessMeter, madeSound, played, soundChanges, type Maker } from './sounds';
import { calmAt, createShake, type Shake } from './steady';
import { prepare } from './stills';
import { freeRoom, madeOnDisk, partedAt, stretches, weak, type DiskFile } from './store';
import { createTracker, greyOf, lostSpans, placeAt, type Grey, type Sighting } from './track';
import type { Cutter } from './matting';
import type { AssScript } from './ass';
import type { Deep } from './deep';
import { askLocal } from '@/lib/local/ai';
import { keptText, parseCube } from './texts';
import { createWatch, emptyScene, lineCount, tintsOf, watchFacts, watchTable, type Watch, type WatchAsk } from './watch';

export interface MadeFile { file: File; seconds?: number; width?: number; height?: number; thumbnail?: string; notes: string[] }
export interface RenderHelp {
  fileOf(video: string): File | undefined;
  cuesOf(video: string): Promise<{ cues: Cue[]; note?: string }>;
  quietOf(video: string): Promise<readonly Span[]>;
  onProgress?: (part: number, text?: string) => void;
  signal?: AbortSignal;
  /** The most bytes the finished sound or video may take; it is written lighter to fit. */
  room?: number;
  /** The file came out too large once already. */
  again?: boolean;
}
const RATE = 48_000;
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${(seconds % 60).toFixed(1).padStart(4, '0')}`;

interface Source { input: Input; video: InputVideoTrack | null; audio: InputAudioTrack | null; facts: SourceFacts; picture?: undefined; play?: undefined }
interface Still { input?: undefined; video: null; audio: null; facts: SourceFacts; picture: HTMLCanvasElement; play?: undefined; /** Its real size, when this is a smaller copy. */ reduced?: [number, number] }
/** A sound worked out here. A new maker is asked for whenever it is to begin again. */
interface Own { input?: undefined; video: null; audio: null; facts: SourceFacts; picture?: undefined; play: () => Maker }
type Any = Source | Still | Own;

async function openSource(id: string, file: File | undefined, made: EditRequest['made'] = {}): Promise<Any> {
  const own = isMade(id) ? made[id] : undefined;
  if (own) return { video: null, audio: null, play: () => 'tune' in own ? played(own.tune, RATE) : madeSound(own.sound, RATE, own.seconds), facts: { duration: own.seconds, width: 0, height: 0, fps: 0, hasSound: true } };
  if (!file) throw new Error(`${id} is not open on this page any more. Attach it again.`);
  if (isPicture(id)) {
    // The camera's turn is applied first, so every region means what the person sees.
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error(`${id} is a picture format this browser cannot open. JPG, PNG and WebP work.`); });
    const { width, height } = bitmap, scale = drawable(Math.max(width, height) > 8192 ? 8192 / Math.max(width, height) : 1, width, height), picture = canvasOf(width * scale, height * scale);
    drawing(picture).drawImage(bitmap, 0, 0, picture.width, picture.height);
    bitmap.close();
    return { video: null, audio: null, picture, ...(scale < 0.999 ? { reduced: [width, height] as [number, number] } : {}), facts: { duration: 3600, width: picture.width, height: picture.height, fps: 0, hasSound: false } };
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

/** Browsers draw nothing at all, without an error, on a canvas larger than they allow; this finds that out. */
function canDraw(width: number, height: number): boolean {
  const canvas = canvasOf(width, height);
  try { const context = drawing(canvas); context.fillStyle = '#f00'; context.fillRect(width - 1, height - 1, 1, 1); return context.getImageData(width - 1, height - 1, 1, 1).data[0] === 255; } catch { return false; } finally { canvas.width = canvas.height = 1; }
}
/** The largest scale at which a picture can be drawn on this device. */
function drawable(scale: number, width: number, height: number): number {
  let fits = scale;
  // Every browser in use allows 16 million points.
  while (width * height * fits * fits > 16_000_000 && !canDraw(Math.round(width * fits), Math.round(height * fits))) fits *= 0.85;
  return fits;
}

/** A made sound read like a recording. */
function madeReader(source: Own) {
  let maker = source.play(), next = 0;
  return async (from: number, count: number, ratio = 1): Promise<Float32Array[]> => {
    if (from < next - 0.001) maker = source.play();
    next = from + count * ratio / RATE;
    const left = Math.max(0, Math.round((source.facts.duration - from) * RATE)), need = Math.ceil(count * ratio) + 1, got = maker(from, need);
    for (const channel of got) if (left < need) channel.fill(0, left);
    if (Math.abs(ratio - 1) < 1e-6) return got.map(channel => channel.slice(0, count));
    return got.map(channel => Float32Array.from({ length: count }, (_unused, i) => { const at = i * ratio, low = Math.floor(at), part = at - low; return channel[low]! * (1 - part) + (channel[low + 1] ?? 0) * part; }));
  };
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
async function* soundOf(edit: EditRequest, plan: EditPlan, sources: ReadonlyMap<string, Any>, heard: Heard, signal?: AbortSignal, gain = 1): AsyncGenerator<Float32Array[]> {
  const readers = new Map([...sources].flatMap(([id, source]) => source.audio ? [[id, soundReader(source.audio)] as const] : source.play ? [[id, madeReader(source)] as const] : []));
  // Each sound that is laid over has a reader of its own, since several can run from the same recording.
  const laid = edit.sounds.flatMap(one => { const source = sources.get(one.video)!, read = source.audio ? soundReader(source.audio) : source.play ? madeReader(source) : undefined, length = Math.min(one.seconds ?? Infinity, source.facts.duration - one.from); return read && length > 0 ? [{ ...one, read, first: Math.round(one.at * RATE), count: Math.round(length * RATE) }] : []; });
  const tune = edit.music?.style && composed(edit.music.style, RATE), music = tune ? async (from: number, count: number) => tune(from, count) : edit.music?.video ? readers.get(edit.music.video) : undefined, song = tune ? Infinity : edit.music?.video && sources.get(edit.music.video)?.facts.duration;
  const total = Math.round(plan.duration * RATE), edge = Math.round(0.004 * RATE), block = 10 * RATE, ratio = 2 ** (edit.pitch / 12);
  const under = edit.music?.duck ? ducker(RATE) : undefined, beside = edit.withs.flatMap(one => { const read = one.volume > 0 && readers.get(one.video); return read ? [{ ...one, read, length: sources.get(one.video)!.facts.duration - one.start }] : []; });
  const colour = [...(edit.effect === 'phone' ? [filter('high', 400, RATE), filter('low', 3200, RATE)] : []), ...(edit.bass ? [filter('bass', 160, RATE, edit.bass)] : []), ...(edit.treble ? [filter('treble', 4500, RATE, edit.treble)] : []), ...(edit.effect === 'echo' ? [echo(RATE)] : []), ...soundChanges(edit.voice, RATE)];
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
    for (const one of laid) {
      const from = Math.max(done, one.first), stop = Math.min(done + size, one.first + one.count);
      if (stop <= from) continue;
      const also = await one.read(one.from + (from - one.first) / RATE, stop - from), soft = 0.01 * RATE;
      for (let c = 0; c < 2; c += 1) for (let i = 0; i < stop - from; i += 1) samples[c]![from - done + i]! += also[c]![i]! * one.volume * Math.min(1, (one.first + one.count - from - i) / soft);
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
    const read = edit.mute || part.hold || part.speed > 8 || part.speed < 0.2 ? undefined : readers.get(part.video);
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
/** The shape or the pitches of the sound at each picture. */
async function shapes(sound: AsyncGenerator<Float32Array[]>, plan: EditPlan, style: 'line' | 'circle' | 'spectrum'): Promise<Float32Array[]> {
  const count = style === 'line' ? 240 : style === 'circle' ? 96 : 48, size = 2048, out: Float32Array[] = [];
  let held = new Float32Array(0), begin = 0;
  const turns = style === 'line' ? [] : Array.from({ length: count }, (_unused, i) => { const hertz = 50 * 200 ** (i / (count - 1)), long = Math.min(size, Math.ceil(RATE / hertz * 6)); return Float32Array.from({ length: long * 2 }, (_none, k) => { const n = k >> 1, wave = 2 * Math.PI * hertz * n / RATE, soft = (0.5 - 0.5 * Math.cos(2 * Math.PI * n / long)) / long; return (k & 1 ? Math.sin(wave) : Math.cos(wave)) * soft; }); });
  const take = (at: number) => {
    const value = (i: number) => held[at - begin + i] ?? 0;
    if (style === 'line') { let zero = 0; for (let i = 0; i < 960; i += 1) if (value(i) <= 0 && value(i + 1) > 0) { zero = i; break; } return Float32Array.from({ length: count }, (_unused, i) => Math.max(-1, Math.min(1, value(zero + i * 4) * 1.6))); }
    return Float32Array.from(turns, turn => { let a = 0, b = 0; for (let k = 0; k < turn.length; k += 2) { const sample = value(k >> 1); a += sample * turn[k]!; b += sample * turn[k + 1]!; } return Math.max(0, Math.min(1, (20 * Math.log10(Math.hypot(a, b) + 1e-6) + 62) / 50)); });
  };
  const ready = (last: boolean) => { while (out.length < plan.frames) { const at = Math.round(out.length / plan.fps * RATE); if (!last && at + 2048 + 960 > begin + held.length) break; out.push(take(at)); } const keep = Math.max(0, Math.round(out.length / plan.fps * RATE) - begin); held = held.slice(Math.min(keep, held.length)); begin += keep; };
  for await (const [left, right] of sound) { const both = new Float32Array(held.length + left!.length); both.set(held); for (let i = 0; i < left!.length; i += 1) both[held.length + i] = (left![i]! + right![i]!) / 2; held = both; ready(false); }
  ready(true);
  return out;
}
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
async function* greys(source: Source, width: number, times: readonly number[], signal?: AbortSignal, colour = false): AsyncGenerator<{ time: number; picture: Grey; colours: Float32Array[] }> {
  const height = Math.max(8, Math.round(width * source.facts.height / source.facts.width)), sink = new CanvasSink(source.video!, { width, height, fit: 'fill', poolSize: 1 });
  let i = 0;
  for await (const shot of sink.canvasesAtTimestamps(times)) {
    throwIfStopped(signal);
    if (shot) { const { data } = (shot.canvas.getContext('2d') as CanvasRenderingContext2D).getImageData(0, 0, width, height); yield { time: times[i]!, picture: greyOf(data, width, height), colours: colour ? tintsOf(data) : [] }; }
    i += 1;
  }
}
const evenly = (from: number, to: number, step: number) => Array.from({ length: Math.max(1, Math.ceil((to - from) / step - 1e-6)) }, (_unused, i) => from + i * step);

async function watched(source: Source, from: number, to: number, ask: WatchAsk, signal?: AbortSignal, onProgress?: (part: number) => void): Promise<Watch> {
  const scene: Grey[] = [], tints: Grey[][] = [[], []], width = Math.min(256, source.facts.width);
  for await (const { picture, colours } of greys(source, width, evenly(from, to, Math.max(0.1, (to - from) / 31)), signal, true)) { scene.push(picture); colours.forEach((one, c) => tints[c]!.push({ ...picture, data: one })); }
  if (!scene.length) throw new Error('its pictures could not be read');
  const watch = createWatch(emptyScene(scene), scene[0]!.width, scene[0]!.height, ask, tints.map(emptyScene)), times = evenly(from, to, 1 / Math.min(12, Math.max(6, source.facts.fps || 12)));
  let seen = 0;
  for await (const { time, picture, colours } of greys(source, width, times, signal, true)) { watch.see(picture, time, colours); seen += 1; if (seen % 40 === 0) onProgress?.(seen / times.length); }
  return { ...watch.end(), seconds: to - from };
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
    return { facts: watchFacts(watch, ask).map((line, i) => i ? line : `${id} from ${clock(from)} to ${clock(to)}: ${line}`), picture, table: watchTable(watch, ask) };
  } finally { source.input?.dispose(); }
}
/** The counting line and the watched area. */
function guides(context: CanvasRenderingContext2D, ask: WatchAsk, at: (area: Region) => readonly number[], counts?: ReadonlyMap<string, number>) {
  context.save(); context.strokeStyle = '#ffd60a'; context.lineWidth = Math.max(2, context.canvas.width / 400); context.setLineDash([context.lineWidth * 4, context.lineWidth * 3]);
  if (ask.line) { const [x1, y1, x2, y2] = ask.line, [ax, ay] = at([x1, y1, 0, 0]), [bx, by] = at([x2, y2, 0, 0]); context.beginPath(); context.moveTo(ax!, ay!); context.lineTo(bx!, by!); context.stroke(); }
  if (ask.region) { const [x, y, w, h] = at(ask.region); context.strokeRect(x!, y!, w!, h!); }
  const size = Math.max(12, Math.round(context.canvas.width / 52)), colours = ['#ff9f0a', '#64d2ff', '#bf5af2', '#30d158', '#ff6482', '#ffd60a'];
  context.font = `600 ${size}px system-ui, sans-serif`; context.textBaseline = 'top';
  const named = (name: string, x: number, y: number, colour: string) => { const said = counts?.get(name) === undefined ? name : `${name}: ${counts.get(name)}`, wide = context.measureText(said).width + size * 0.8; context.fillStyle = colour; context.fillRect(Math.max(0, Math.min(context.canvas.width - wide, x)), Math.max(0, y), wide, size * 1.4); context.fillStyle = '#000'; context.fillText(said, Math.max(0, Math.min(context.canvas.width - wide, x)) + size * 0.4, Math.max(0, y) + size * 0.2); };
  (ask.areas ?? []).forEach(({ name, region }, i) => { const [x, y, w, h] = at(region), colour = context.strokeStyle = colours[i % colours.length]!; context.strokeRect(x!, y!, w!, h!); named(name, x!, y!, colour); });
  (ask.lines ?? []).forEach(({ name, line: [x1, y1, x2, y2] }, i) => { const [ax, ay] = at([x1, y1, 0, 0]), [bx, by] = at([x2, y2, 0, 0]), colour = context.strokeStyle = colours[(i + 3) % colours.length]!; context.beginPath(); context.moveTo(ax!, ay!); context.lineTo(bx!, by!); context.stroke(); named(name, (ax! + bx!) / 2, (ay! + by!) / 2, colour); });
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

/** What brings the sound to a wanted loudness, never above its loudest possible peak by more than the soft end takes up. */
async function gainTo(wanted: number, sound: AsyncGenerator<Float32Array[]>): Promise<{ gain: number; short: number }> {
  const meter = loudnessMeter();
  for await (const samples of sound) meter.push(samples);
  const { lufs, peak } = meter.end();
  if (!Number.isFinite(lufs)) return { gain: 1, short: 0 };
  const full = 10 ** ((wanted - lufs) / 20), gain = Math.min(full, 60, 1.9 / Math.max(1e-6, peak));
  return { gain, short: 20 * Math.log10(full / gain) };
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
async function followed(wanted: ReadonlyArray<EditRequest['hide'][number]>, plan: EditPlan, sources: ReadonlyMap<string, Any>, signal?: AbortSignal, purpose: 'cover' | 'crop' = 'cover'): Promise<{ paths: Sighting[][]; notes: string[] }> {
  const paths: Sighting[][] = [], notes: string[] = [];
  for (const one of wanted) {
    if (one.what) { paths.push([]); continue; }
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

function wordsFile({ format, name }: EditRequest, cues: Cue[]): File {
  const [write, type] = ({ srt: [toSrt, 'application/x-subrip'], vtt: [toVtt, 'text/vtt'], txt: [toText, 'text/plain'], csv: [toCsv, 'text/csv'] } as const)[format as 'srt'];
  return new File([write(cues)], name, { type });
}

export async function makeFile(asked: EditRequest, help: RenderHelp): Promise<MadeFile> {
  if (isWords(asked.format) && asked.lines && asked.parts.every(part => part.card)) return { file: wordsFile(asked, asked.lines), notes: [] };
  // Looking at the sources settles some of what was asked for, so the work goes on with a copy.
  const edit: EditRequest = { ...asked, parts: asked.parts.map(part => ({ ...part })) }, room_ = help.room && edit.under ? Math.min(help.room, edit.under) : help.room ?? edit.under;
  const { signal, onProgress } = help, sources = new Map<string, Any>(), notes: string[] = [];
  const deepOpen: Deep[] = [];
  let disk: DiskFile | undefined;
  let sharper: Sharpener | undefined;
  try {
    const wanted = [...new Set([...edit.parts.filter(part => !part.card).map(part => part.video), ...(edit.music?.video ? [edit.music.video] : []), ...edit.withs.map(one => one.video), ...edit.erase.map(one => one.video), ...edit.overlays.map(one => one.picture), ...edit.sounds.map(one => one.video), ...(edit.more.like ? [edit.more.like] : []), ...(edit.tags?.cover ? [edit.tags.cover] : []), ...(edit.background && isPicture(edit.background) ? [edit.background] : [])])];
    const opened = await Promise.allSettled(wanted.map(async id => { sources.set(id, await openSource(id, help.fileOf(id), edit.made)); }));
    throwIfStopped(signal);
    for (const one of opened) if (one.status === 'rejected') throw one.reason;
    // They opened in any order; a resumed film is known by theirs.
    for (const id of wanted) { const source = sources.get(id)!; sources.delete(id); sources.set(id, source); }
    for (const [id, source] of sources) if (source.picture && 'reduced' in source && source.reduced) notes.push(`${id} is ${source.reduced.join(' x ')} points, more than this browser can work on; it was used at ${source.picture.width} x ${source.picture.height}.`);
    if (edit.parts.some(part => part.card)) sources.set(CARD, { video: null, audio: null, picture: canvasOf(2, 2), facts: { duration: 3600, width: 0, height: 0, fps: 0, hasSound: false } });
    if (onlyCopied(edit)) {
      const source = sources.get(edit.parts[0]!.video) as Source, tags = edit.tags && await tagsOf(edit.tags, edit.tags.cover ? sources.get(edit.tags.cover)!.picture : undefined), file = await copied(edit, source, help, tags);
      if (file && !(help.room && file.size > help.room)) {
        const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
        try {
          const video = await input.getPrimaryVideoTrack(), seconds = await input.computeDuration(), wanted = Math.min(edit.parts[0]!.end ?? Infinity, source.facts.duration) - (edit.parts[0]!.start ?? 0), shot = video && await video.canDecode() ? await new CanvasSink(video, { width: 320 }).getCanvas(seconds / 2) : undefined;
          notes.push('Taken over exactly as it was, without any loss.', ...(Math.abs(seconds - wanted) > 0.3 ? [`A lossless cut can only begin at certain pictures, so it is ${seconds.toFixed(1)} seconds long instead of ${wanted.toFixed(1)}.`] : []));
          return { file, notes, seconds, ...(video ? { width: await video.getDisplayWidth(), height: await video.getDisplayHeight() } : {}), ...(shot ? { thumbnail: thumbnailOf(shot.canvas as HTMLCanvasElement) } : {}) };
        } finally { input.dispose(); }
      }
      if (edit.copy) notes.push(`It could not be taken over as it is into ${edit.format}, so it was written anew.`);
    }
    if (edit.panorama || edit.stack || edit.erase.length || edit.flatten || (edit.cutout && isStill(edit.format))) {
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
    await looked(edit, sources, signal, notes);
    const quiet = new Map<string, readonly Span[]>();
    if (edit.tighten) for (const id of new Set(edit.parts.map(part => part.video))) if (sources.get(id)!.audio) quiet.set(id, await help.quietOf(id));
    if (edit.onBeat && edit.music) {
      const track = edit.music.video ? sources.get(edit.music.video)?.audio : undefined, facts = edit.music.video ? sources.get(edit.music.video)?.facts : undefined;
      let beats = edit.music.style ? steadyBeats(MUSIC_BEAT[edit.music.style], 3600) : [];
      if (track) {
        onProgress?.(0, 'Finding the beat');
        const heard = await soundReader(track)(0, Math.round(Math.min(facts!.duration, 240) * RATE)), mono = new Float32Array(Math.floor(heard[0]!.length / 2));
        // Half the rate is plenty for hearing a pulse.
        for (let i = 0; i < mono.length; i += 1) mono[i] = (heard[0]![i * 2]! + heard[1]![i * 2]!) / 2;
        const found = beatsOf(mono, RATE / 2), every = found.length > 1 ? (found[found.length - 1]! - found[0]!) / (found.length - 1) : 0;
        // Past what was listened to, the same pulse goes on.
        for (let at = (found[found.length - 1] ?? 0) + every; every && at < 3600; at += every) found.push(at);
        beats = found;
      }
      if (beats.length) edit.beats = beats;
      notes.push(beats.length ? 'Each shot starts on a beat of the music.' : 'No steady beat was heard in that music, so the shots keep their lengths.');
    }
    let plan = planEdit(edit, id => sources.get(id)?.facts, id => quiet.get(id) ?? []);
    const many = isStill(edit.format) && (edit.every || edit.sheet) ? edit.sheet ? edit.sheet.count / plan.duration : 1 / edit.every! : 0;
    if (many) plan = planEdit({ ...edit, fps: many }, id => sources.get(id)?.facts, id => quiet.get(id) ?? []);
    if (isFilm(edit.format) && edit.under && plan.width && !edit.size && !edit.longest) {
      // Fewer points look better than many that are badly written.
      const bits = edit.under * 8 * 0.93 / plan.duration - 64_000, need = plan.width * plan.height * plan.fps * 0.032;
      if (bits <= 40_000) throw new Error(`${plan.duration.toFixed(0)} seconds of video do not fit into ${size(edit.under)}. A shorter piece, or only the sound, does`);
      if (bits < need) { const by = Math.sqrt(bits / need), before = [plan.width, plan.height]; plan.width = Math.max(64, 2 * Math.round(plan.width * by / 2)); plan.height = Math.max(64, 2 * Math.round(plan.height * by / 2)); notes.push(`Made ${plan.width} x ${plan.height} instead of ${before.join(' x ')}, so that it stays clear within ${size(edit.under)}.`); }
    }
    const spoken = plan.parts.flatMap(part => (part.say ? [{ ...part.say, start: part.at, end: part.at + part.frames / plan.fps }] : []));
    if (edit.tighten) notes.push(plan.removed > 0.05 ? `${plan.removed.toFixed(1)} seconds of pauses were taken out.` : 'No long pauses were found, so none were taken out.');
    let lastCut = () => {};
    const finished = (file: File, more: Partial<MadeFile> = {}): MadeFile => { lastCut(); return { file, notes, ...more }; };

    const cues: Cue[] = [];
    let unread: string | undefined;
    if (edit.captions) {
      for (const id of new Set(edit.parts.filter(part => !part.card).map(part => part.video))) {
        const heard = edit.lines ? { cues: edit.lines } : await help.cuesOf(id);
        cues.push(...projectCues(edit.captionWords ? fewWords(heard.cues, edit.captionWords) : heard.cues, plan.parts.filter(part => !part.hold && !part.reverse), id));
        if ('note' in heard && heard.note) { notes.push(heard.note); unread ??= heard.note; }
      }
      cues.sort((a, b) => a.start - b.start);
      // A film of several parts is still the film without captions, and says so; captions alone cannot be made from silence.
      const alone = isWords(edit.format) || edit.parts.length < 2;
      if (!cues.length && !alone && !edit.styled) notes.push(unread ? 'It has no captions, because the speech could not be read.' : 'It has no captions, because nobody speaks in it.');
      else if (!cues.length && plan.parts.every(part => part.card || part.hold || part.reverse)) throw new Error('Captions need a part that plays forwards.');
      if (!cues.length && alone && !edit.styled) throw new Error(unread ? `The speech could not be read for captions: ${unread}` : 'No speech was heard in this part, so there is nothing to write as captions.');
    }
    if (isWords(edit.format)) {
      return finished(wordsFile(edit, cues), { seconds: plan.duration });
    }
    if (edit.words) notes.push('The coloured word follows the length of each line, so it can be slightly early or late.');

    const pictures = isFilm(edit.format) || isLoop(edit.format) || isStill(edit.format);
    if (pictures && !plan.width) throw new Error('This is a sound recording with no picture. Ask for m4a or wav, for moving bars with wave true, or add a video.');
    if (pictures) for (const [id, source] of sources) if (source.video && !(await source.video.canDecode())) throw new Error(`This browser cannot show the pictures of ${id}. Another browser, such as Chrome or Edge, may.`);
    const audible = Boolean(edit.music?.style) || edit.sounds.length > 0 || [...sources.entries()].some(([id, source]) => (source.audio || source.play) && (id === edit.music?.video || edit.withs.some(one => one.video === id && one.volume > 0) || (!edit.mute && edit.parts.some(part => part.video === id))));
    const sound = audible && !isLoop(edit.format) && !isStill(edit.format);
    if (!pictures && !sound) throw new Error('There is no sound to save.');
    if (sound) for (const [id, source] of sources) if (source.audio && !(await source.audio.canDecode())) throw new Error(`This browser cannot play the sound of ${id}.`);

        if (pictures) {
      const seen = plan.parts.map(part => sources.get(part.video)!.facts).filter(facts => facts.width), finest = Math.max(0, ...seen.map(facts => Math.max(facts.width, facts.height)));
      if (edit.longest && finest && Math.max(plan.width, plan.height) > finest * 1.05) notes.push(`The source is ${finest} points on its longer side. It was enlarged smoothly to ${Math.max(plan.width, plan.height)}, which adds size but no new detail.`);
      if (isLoop(edit.format) && !edit.size && !edit.longest && finest > 480) notes.push(`Kept to ${plan.width} x ${plan.height}, since a ${edit.format === 'gif' ? 'GIF' : 'moving PNG'} in full size is very large. Name a size for a larger one.`);
      if (plan.width * plan.height > 16_000_000 && !canDraw(plan.width, plan.height)) throw new Error(`this browser cannot draw pictures of ${plan.width} x ${plan.height} points; 3840 x 2160 works here, and Chrome or Edge on a computer can make the full size`);
    }
    if (sound && !edit.mute && plan.parts.some(part => sources.get(part.video)!.facts.hasSound && (part.speed > 8 || part.speed < 0.2))) notes.push('At that speed the sound cannot be understood, so it was left out there.');
    const canvas = canvasOf(plan.width || 2, plan.height || 2), context = drawing(canvas, isLoop(edit.format)), small = canvasOf(8, 8);
    const filmCut = pictures && Boolean(edit.cutout) && !isStill(edit.format);
    // Only an edit that changes the picture itself needs a second canvas; a plain cut is drawn straight onto the first.
    const layered = pictures && Boolean(edit.turn || edit.flip || edit.look || edit.key || edit.steady || edit.place || edit.transition || edit.style || edit.withs.length || edit.background === 'blur' || plan.parts.some(part => part.move) || edit.straighten || edit.lens || edit.view || edit.trail || edit.smooth || edit.more.hue || edit.more.pixelate || edit.more.tilt !== undefined || filmCut || !plainPoints(edit.more));
    const [px, py, pw, ph] = edit.place ?? [0, 0, 1, 1], room = { width: Math.max(2, Math.round(pw * plan.width)), height: Math.max(2, Math.round(ph * plan.height)) };
    const stage = edit.turn % 180 ? { width: room.height, height: room.width } : room, look = edit.look && { ...edit.look };
    const haze = drawing(edit.background === 'blur' ? canvasOf(128 * Math.min(1, plan.width / plan.height), 128 * Math.min(1, plan.height / plan.width)) : small);
    const points = !plainPoints(edit.more), touched = Boolean(edit.key || edit.style || look?.sharpen || look?.calm || points || edit.lens || edit.view);
    // Only sharper: the graphics chip does it, and the picture never has to come back to the processor.
    if (pictures && look?.sharpen && !look.calm && !edit.key && !edit.style && !points && !edit.lens && !edit.view) sharper = createSharpener(Math.round(stage.width), Math.round(stage.height), look.sharpen);
    const layer = layered ? drawing(canvasOf(stage.width, stage.height), (touched && !sharper) || filmCut) : context;
    if (look && !('filter' in context)) throw new Error('This browser cannot change colours. Chrome, Edge or Firefox can.');
    const hidden = pictures ? await followed(edit.hide, plan, sources, signal) : { paths: [], notes: [] };
    // Following a subject only means something when part of the picture is cut away.
    const kept = pictures && edit.focus.length ? await followed(edit.focus.map(one => ({ ...one, follow: true, style: 'box' as const })), plan, sources, signal, 'crop') : { paths: [], notes: [] };
    notes.push(...kept.notes);
    const spots = new Map<number, Found[]>(), loading = (text: string, part?: number) => { if (part !== undefined) onProgress?.(part, text); };
    if (pictures) for (const [i, one] of edit.hide.entries()) if (one.what) {
      const kind = coverable(one.what), source = sources.get(one.video), used = plan.parts.filter(part => part.video === one.video);
      if (!kind) throw new Error(`"${one.what}" is not among what can be found by itself (faces, people and 80 everyday things such as cars or phones); point at it with at and region, and it is followed`);
      if (!source || !used.length) continue;
      const wide = Math.min(1280, source.facts.width), size = { width: wide, height: Math.max(8, Math.round(wide * source.facts.height / source.facts.width)) }, own = canvasOf(size.width, size.height);
      if (source.picture) { drawing(own, true).drawImage(source.picture, 0, 0, size.width, size.height); spots.set(i, await find(kind, (async function* () { yield { time: 0, canvas: own }; })(), signal, loading)); }
      else if (source.video) {
        const from = Math.max(one.start ?? 0, Math.min(...used.map(part => part.start))), to = Math.min(one.end ?? Infinity, source.facts.duration, Math.max(...used.map(part => part.end))), times = evenly(from, to, 0.25), sink = new CanvasSink(source.video, { ...size, fit: 'fill', poolSize: 1 });
        spots.set(i, await find(kind, (async function* () { let k = 0; for await (const shot of sink.canvasesAtTimestamps(times)) { onProgress?.(k / times.length, `Looking for ${one.what}`); if (shot) { drawing(own, true).drawImage(shot.canvas, 0, 0); yield { time: times[k]!, canvas: own }; } k += 1; } })(), signal, loading));
      }
      const most = Math.max(0, ...(spots.get(i) ?? []).map(look => look.areas.length));
      if (!most) throw new Error(`no ${one.what} were found in ${one.video}, so nothing was covered and no file is offered`);
      notes.push(`${one.what[0]!.toUpperCase()}${one.what.slice(1)} were looked for ${source.picture ? 'once' : 'four times a second'} and covered, up to ${most} at once. Small, turned or hidden ones can be missed: watch the whole result before sharing it.`);
    }
    const heardOnce: Heard = new Map(), shakes = new Map<string, Shake[]>(), marks = new Map<string, Watch>(), tallies = new Map<string, Map<string, ReturnType<typeof lineCount>>>();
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
    let match: Match | undefined;
    if (edit.more.like) {
      const from: Rgba[] = [], small_ = (picture: HTMLCanvasElement) => { const one = canvasOf(160, 90), tiny = drawing(one, true); tiny.drawImage(picture, 0, 0, 160, 90); return tiny.getImageData(0, 0, 160, 90); };
      for (const part of plan.parts.filter(one => !one.card).slice(0, 8)) { const source = sources.get(part.video)!, picture = source.picture ?? (source.video ? (await new CanvasSink(source.video, { width: 160 }).getCanvas((part.start + Math.min(part.end, source.facts.duration)) / 2))?.canvas as HTMLCanvasElement | undefined : undefined); if (picture) from.push(small_(picture)); }
      if (from.length) match = { from: moodOf(from), to: moodOf([small_(sources.get(edit.more.like)!.picture!)]) };
    }
    const drawnAs = edit.wave && edit.wave !== 'bars' && audible && isFilm(edit.format) ? edit.wave : undefined, waves = drawnAs && await shapes(soundOf(edit, plan, sources, heardOnce, signal), plan, drawnAs);
    const loud = edit.wave === 'bars' && audible && isFilm(edit.format) ? await loudness(soundOf(edit, plan, sources, heardOnce, signal), plan) : undefined;
    const seeThrough = (edit.format === 'png' || edit.format === 'webp' || (isClear(edit.format) && !edit.parts.every(part => part.card))) && (edit.background === 'transparent' || (!edit.background && (Boolean(edit.cutout) || Boolean(edit.key) || (isStill(edit.format) && edit.parts.every(part => isPicture(part.video))))));
    let script: AssScript | undefined, drawScript: typeof import('./ass').drawAss | undefined;
    if (edit.styled && pictures) { const { parseAss, assFonts, drawAss } = await import('./ass'); script = parseAss(keptText(edit.styled.name)?.text ?? ''); await assFonts(script); drawScript = drawAss; }
    const deeps = new Map<string, Deep>();
    if (pictures && edit.portrait) for (const id of new Set(plan.parts.filter(part => !part.card && sources.get(part.video)?.picture).map(part => part.video))) {
      onProgress?.(0, 'Reading the distances in the picture');
      const source = sources.get(id)!, picture = source.picture!, scale = Math.min(1, 2048 / Math.max(picture.width, picture.height)), sharp = canvasOf(picture.width * scale, picture.height * scale), pen = drawing(sharp, true);
      pen.drawImage(picture, 0, 0, sharp.width, sharp.height);
      const image = pen.getImageData(0, 0, sharp.width, sharp.height), map = await askLocal('depth', { image }, { ...(signal ? { signal } : {}) });
      throughLens(image, map, edit.portrait); pen.putImageData(image, 0, 0);
      (source as { picture: HTMLCanvasElement }).picture = sharp;
      notes.push('The background was softened by its distance, worked out from the picture; fine edges such as hair can be imperfect.');
    }
    if (pictures) for (const id of new Set(plan.parts.filter(part => part.deep).map(part => part.video))) {
      onProgress?.(0, 'Reading the distances in the picture');
      const { deepPicture } = await import('./deep'), picture = sources.get(id)!.picture!, scale = Math.min(1, 1600 / Math.max(picture.width, picture.height)), look_ = canvasOf(picture.width * scale, picture.height * scale), pen = drawing(look_, true);
      pen.drawImage(picture, 0, 0, look_.width, look_.height);
      const map = await askLocal('depth', { image: pen.getImageData(0, 0, look_.width, look_.height) }, { ...(signal ? { signal } : {}) }), shades = new ImageData(look_.width, look_.height);
      map.forEach((value, i) => { shades.data.fill(value, i * 4, i * 4 + 3); shades.data[i * 4 + 3] = 255; }); pen.putImageData(shades, 0, 0);
      deeps.set(id, deepPicture(picture, look_)); deepOpen.push(deeps.get(id)!);
      notes.push('The picture was given distance: the camera moves through it and near things move more than far ones. People and things in it stand still.');
    }
    const table = edit.more.lut && parseCube(keptText(edit.more.lut.name)?.text ?? '');
    let cutter: Cutter | undefined;
    if (filmCut) {
      const { createCutter } = await import('./matting'), own = cutter = createCutter({ mask: edit.mask, ...(signal ? { signal } : {}), onProgress: (part, text) => { onProgress?.(part ?? 0, text); } });
      lastCut = () => { if (own.most() < 0.004) throw new Error('no clear subject was found to cut out, so no file is offered'); };
    }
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
    const lens = edit.lens ? straightened(stage, edit.lens) : undefined;
    const touch = (turn: number) => {
      if (lens) layer.putImageData(new ImageData(lookedUp(layer.getImageData(0, 0, stage.width, stage.height), lens), stage.width, stage.height), 0, 0);
      if (!edit.key && !edit.style && !look?.sharpen && !look?.calm && !points) return;
      if (edit.style && bench < 1) {
        const one = canvasOf(stage.width * bench, stage.height * bench), tiny = drawing(one, true);
        tiny.drawImage(layer.canvas, 0, 0, one.width, one.height);
        const image = tiny.getImageData(0, 0, one.width, one.height);
        if (edit.key) keyed(image, edit.key.colour, edit.key.width);
        styled(image, edit.style); if (points) touchedUp(image, edit.more, turn, match, table); tiny.putImageData(image, 0, 0);
        layer.clearRect(0, 0, stage.width, stage.height); layer.drawImage(one, 0, 0, stage.width, stage.height);
        return;
      }
      const sharp = sharper?.draw(layer.canvas);
      if (sharp) { layer.save(); layer.resetTransform(); layer.filter = 'none'; layer.globalAlpha = 1; layer.globalCompositeOperation = 'copy'; layer.drawImage(sharp, 0, 0); layer.restore(); return; }
      const image = layer.getImageData(0, 0, stage.width, stage.height);
      if (edit.key) keyed(image, edit.key.colour, edit.key.width);
      if (look?.sharpen || look?.calm) detailed(image, look.sharpen, look.calm);
      if (edit.style) styled(image, edit.style);
      if (points) touchedUp(image, edit.more, turn, match, table);
      layer.putImageData(image, 0, 0);
    };
    /** Draws the pictures from one number up to another, in order. Stretches can be drawn on their own. */
    const drawAll = async (each: (frame: number) => Promise<void> | void, first = 0, stop = plan.frames) => {
      const trail = edit.trail ? drawing(canvasOf(plan.width, plan.height)) : undefined;
      const guard = edit.calmFlashes ? flashGuard(plan.width, plan.height, plan.fps) : undefined;
      let frame = 0, before: HTMLCanvasElement | undefined, cutPart: number | undefined, stillCut: { of: number; picture: HTMLCanvasElement } | undefined;
      const spare = edit.transition ? canvasOf(plan.width, plan.height) : small;
      // Other videos run along with the finished file, each read once from its start.
      const others = edit.withs.map(one => {
        const source = sources.get(one.video)!;
        if (!source.video) return { one, picture: source.picture as Shot, next: undefined };
        const count = Math.min(stop, Math.max(first + 1, Math.floor((source.facts.duration - one.start) * plan.fps))) - first;
        const sink = new CanvasSink(source.video, { width: Math.max(2, Math.round(one.place[2] * plan.width)), height: Math.max(2, Math.round(one.place[3] * plan.height)), fit: one.fit === 'pad' ? 'contain' : 'cover', poolSize: 2, alpha: one.fit === 'pad' });
        return { one, picture: undefined as Shot, next: shots(sink, Array.from({ length: count }, (_unused, i) => one.start + (first + i) / plan.fps)) };
      });
      const beside = (behind: boolean) => { for (const { one, picture } of others) if (one.behind === behind && picture) {
        const wide = one.place[2] * plan.width, tall = one.place[3] * plan.height, left = one.place[0] * plan.width, top = one.place[1] * plan.height;
        context.save();
        if (one.round) { context.beginPath(); if (one.round === 1) { const side = Math.min(wide, tall); context.arc(left + wide / 2, top + tall / 2, side / 2, 0, Math.PI * 2); } else context.roundRect(left, top, wide, tall, one.round * Math.min(wide, tall) / 2); context.clip(); }
        fitted(context, picture, [0, 0, 1, 1], { width: wide, height: tall }, one.fit, left, top);
        context.restore();
      } };
      try {
        for (const [index, part] of plan.parts.entries()) {
          if (frame + part.frames <= first) { frame += part.frames; continue; }
          if (frame >= stop) break;
          const source = sources.get(part.video)!, [x, y, w, h] = part.region, { width: W, height: H } = source.facts, opened = frame, next = plan.parts[index + 1];
          const following = edit.focus.findIndex(one => one.video === part.video), path = kept.paths[following], shake = part.hold ? undefined : shakes.get(part.video), watch = marks.get(part.video), fit = path?.length ? 'crop' : edit.fit;
          let near: ReturnType<typeof zoomAt> | undefined;
          const windowAt = (time: number): Region => {
            const whole = windowFor(time);
            return near && near.zoom > 1 ? closer(whole, near) : whole;
          };
          const windowFor = (time: number): Region => {
            if (!path?.length) return part.region;
            const wide = Math.min(W * w, H * h * stage.width / stage.height) / W, tall = wide * W * stage.height / stage.width / H, [cx, cy] = glide(path, time);
            return [Math.max(x, Math.min(x + w - wide, cx - wide / 2)), Math.max(y, Math.min(y + h - tall, cy - tall / 2)), wide, tall];
          };
          const covered = (time: number) => {
            edit.hide.forEach((one, i) => {
              if (one.video !== part.video || time < (one.start ?? 0) || time > (one.end ?? Infinity)) return;
              const found = spots.get(i);
              if (found) { for (const area of source.picture ? found[0]!.areas : areasAt(found, time)) cover(layer, stage, landed(area, windowAt(time), source.facts, stage, fit), one.style, small); return; }
              const place: Region | undefined = placeAt(hidden.paths[i]!, time);
              if (place) cover(layer, stage, landed(place, windowAt(time), source.facts, stage, fit), one.style, small);
            });
            if (!watch) return;
            const at = (area: Region) => { const spot = landed(area, windowAt(time), source.facts, stage, fit); return [spot.x, spot.y, spot.width, spot.height] as const; }, size = Math.max(12, Math.round(stage.width / 48));
            // How many are inside each area now, and have crossed each line so far.
            const { areas, lines } = edit.mark!, sums = tallies.get(part.video) ?? new Map((lines ?? []).map(one => [one.name, lineCount(watch.movers, one.line)] as const)); tallies.set(part.video, sums);
            const boxes = areas?.length ? watch.movers.filter(mover => time >= mover.from && time <= mover.to).map(mover => placeAt(mover.path.map(step => ({ time: step.time, region: step.box, found: true })), time)) : [];
            guides(layer, edit.mark!, at, new Map([...(areas ?? []).map(({ name, region: [ax, ay, aw, ah] }) => [name, boxes.filter(box => { if (!box) return false; const cx = box[0] + box[2] / 2, cy = box[1] + box[3] / 2; return cx >= ax && cy >= ay && cx <= ax + aw && cy <= ay + ah; }).length] as const), ...(lines ?? []).map(({ name }) => [name, sums.get(name)!.filter(one => one.time <= time).length] as const)]));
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
          const words = (time: number) => {
            const now = frame / plan.fps, cue = edit.captions && !script ? cues.find(line => line.start <= now && line.end > now) : undefined;
            for (const one of edit.overlays) if (now >= (one.start ?? 0) && now < (one.end ?? Infinity)) {
              const logo = sources.get(one.picture)!.picture!;
              context.globalAlpha = one.opacity;
              fitted(context, logo, [0, 0, 1, 1], { width: one.region[2] * plan.width, height: one.region[3] * plan.height }, 'pad', one.region[0] * plan.width, one.region[1] * plan.height);
              context.globalAlpha = 1;
            }
            for (const text of [...edit.texts, ...spoken]) if (now >= (text.start ?? 0) && now < (text.end ?? Infinity)) writeText(context, plan, text.text, text.place, text);
            if (edit.progress) { context.fillStyle = edit.progress; context.fillRect(0, plan.height - Math.max(4, plan.height / 110), plan.width * (now + 1 / plan.fps) / plan.duration, Math.max(4, plan.height / 110)); }
            if (edit.counter) { const seconds = edit.counter.way === 'up' ? Math.floor(now) : Math.ceil(plan.duration - now - 1e-6); writeText(context, plan, `${seconds >= 3600 ? `${Math.floor(seconds / 3600)}:` : ''}${String(Math.floor(seconds / 60) % 60).padStart(seconds >= 3600 ? 2 : 1, '0')}:${String(seconds % 60).padStart(2, '0')}`, edit.counter.place, { size: 1.6 }); }
            if (script && !part.card) drawScript!(context, plan.width, plan.height, script, time);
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
            near = edit.zooms ? zoomAt(edit.zooms, frame / plan.fps) : undefined;
            if (part.card) drawCard(context, plan, part.card, edit.transition && index ? 9 : nth / plan.fps, edit.transition && next ? 9 : (part.frames - nth) / plan.fps);
            else if (picture) {
              const loose = Boolean(edit.zooms || path?.length || source.picture || (edit.deinterlace && !edit.view));
              if (edit.background === 'blur') {
                // The same picture, large and soft, fills what the whole picture leaves free.
                const aspect = w * W / (h * H), wide = Math.min(1, aspect * stage.height / stage.width), tall = Math.min(1, stage.width / aspect / stage.height);
                // Softened on a tiny copy and then enlarged: it looks the same and costs a fraction.
                haze.filter = 'blur(3px) brightness(.7)';
                fitted(haze, picture, loose ? part.region : [(1 - wide) / 2, (1 - tall) / 2, wide, tall], { width: haze.canvas.width * 1.2, height: haze.canvas.height * 1.2 }, 'crop', -haze.canvas.width * 0.1, -haze.canvas.height * 0.1);
                context.drawImage(haze.canvas, 0, 0, plan.width, plan.height);
              }
              if (layered) layer.clearRect(0, 0, stage.width, stage.height);
              if (source.picture && edit.view) layer.putImageData(new ImageData(lookedUp((() => { const own = canvasOf(W, H), all = drawing(own, true); all.drawImage(picture, 0, 0); return all.getImageData(0, 0, W, H); })(), viewInto(source.facts, stage, edit.view), true), stage.width, stage.height), 0, 0);
              else if (loose) fitted(layer, picture, windowAt(time), stage, fit); else layer.drawImage(picture, 0, 0);
              covered(time);
              // A picture that stands still is cut out once.
              if (cutter) { if (stillCut?.of === index) { layer.clearRect(0, 0, stage.width, stage.height); layer.drawImage(stillCut.picture, 0, 0); } else { await cutter.cut(layer, cutPart !== index); cutPart = index; if ((source.picture || part.hold) && !part.deep && !edit.hide.length && !watch) stillCut = { of: index, picture: copyOf(layer.canvas) }; } }
              if (layered) {
                if (touched) touch(frame);
                if (edit.more.pixelate || edit.more.tilt !== undefined) redrawn(layer, edit.more, stage);
                if (look && (look.warmth || look.vignette)) lit(layer, look, stage);
                const slow = moved(part.deep ? undefined : part.move, part.frames > 1 ? nth / (part.frames - 1) : 0), view = windowAt(time), per = (fit === 'crop' ? Math.max : Math.min)(stage.width / (view[2] * W), stage.height / (view[3] * H)) * W;
                const margin = 0.06, calm = shake ? calmAt(shake, time, margin) : { x: 0, y: 0, turn: 0 }, grow = slow.scale * (shake ? 1 + 2 * margin : 1);
                context.save();
                context.beginPath(); context.rect(px * plan.width, py * plan.height, room.width, room.height); context.clip();
                context.translate(px * plan.width + room.width / 2, py * plan.height + room.height / 2);
                context.scale(edit.flip === 'horizontal' ? -1 : 1, edit.flip === 'vertical' ? -1 : 1);
                context.rotate((edit.turn + edit.straighten) * Math.PI / 180);
                const level = edit.straighten ? growFor(edit.straighten, stage) : 1;
                context.scale(grow * level, grow * level);
                context.translate(calm.x * per + slow.x * stage.width, calm.y * per + slow.y * stage.height);
                context.rotate(calm.turn);
                if (look || edit.more.hue) context.filter = [look ? filterOf(look, stage) : '', edit.more.hue ? `hue-rotate(${edit.more.hue}deg)` : ''].filter(one => one && one !== 'none').join(' ') || 'none';
                context.drawImage(layer.canvas, -stage.width / 2, -stage.height / 2);
                context.restore();
              }
            } else if (loud || waves) { const ink = edit.background?.startsWith('#') && channels(edit.background).reduce((sum, value) => sum + value, 0) > 420 ? '#111827' : '#ffffff'; if (loud) drawWave(context, plan, loud, frame, ink); else if (waves?.[frame]) drawSound(context, plan, drawnAs!, waves[frame]!, ink); }
            if (trail) { if (frame > first) { context.globalAlpha = 0.5 + edit.trail * 0.42; context.drawImage(trail.canvas, 0, 0); context.globalAlpha = 1; } trail.globalCompositeOperation = 'copy'; trail.drawImage(canvas, 0, 0); }
            if (layered) beside(false);
            if (blended && before && nth < blended) change(context, before, spare, edit.transition!.style, (nth + 1) / (blended + 1), plan);
            if (edit.transition && next?.first && nth === part.frames - 1) before = copyOf(canvas);
            guard?.(context, frame === first);
            words(time);
            await each(frame);
            frame += 1;
            if (frame % 5 === 0) onProgress?.(frame / plan.frames);
          };
          const times = Array.from({ length: part.frames }, (_unused, i) => part.hold ? part.start : Math.min(part.end - 0.0005, part.start + i * part.speed / plan.fps));
          if (part.reverse) times.reverse();
          // Only the wanted stretch of this part.
          times.splice(Math.max(0, stop - opened)); times.splice(0, Math.max(0, first - opened)); frame = Math.max(opened, first);
          if (!source.video) {
            const deep = part.deep ? deeps.get(part.video) : undefined;
            for (const time of times) await step(time, part.card ? undefined : deep ? deep.at(part.move, part.frames > 1 ? (frame - opened) / (part.frames - 1) : 0.5) : source.picture);
            continue;
          }
          const whole = w > 0.999 && h > 0.999;
          const sink = new CanvasSink(source.video, path?.length || edit.zooms || edit.deinterlace ? { width: W, height: H, fit: 'fill', poolSize: 2 } : edit.view ? { width: W, height: H, fit: 'fill', poolSize: 2 } : { width: stage.width, height: stage.height, fit: edit.fit === 'pad' ? 'contain' : 'cover', poolSize: 2, alpha: edit.fit === 'pad' && Boolean(edit.background),
            ...(whole || path?.length || edit.zooms || (edit.deinterlace && !edit.view) ? {} : { crop: { left: Math.round(x * W), top: Math.round(y * H), width: Math.max(1, Math.round(w * W)), height: Math.max(1, Math.round(h * H)) } }) });
          const lined = edit.deinterlace ? drawing(canvasOf(W, H), true) : undefined, untied = (picture: HTMLCanvasElement) => { if (!lined) return picture; lined.drawImage(picture, 0, 0); const image = lined.getImageData(0, 0, W, H); oneMoment(image); lined.putImageData(image, 0, 0); return lined.canvas; };
          const opening = await source.video.getFirstTimestamp();
          if (part.hold) {
            const shot = await sink.getCanvas(Math.max(part.start, opening));
            if (!shot) throw new Error(`${part.video} has no picture at ${clock(part.start)}.`);
            const held = untied(shot.canvas as HTMLCanvasElement);
            for (const time of times) await step(time, held);
            continue;
          }
          let i = 0, last: Shot;
          const inside = edit.view ? viewInto({ width: W, height: H }, stage, edit.view) : undefined, view = inside && drawing(canvasOf(W, H), true), flat = inside && drawing(canvasOf(stage.width, stage.height));
          const seenAs = (picture: HTMLCanvasElement): HTMLCanvasElement => { if (!inside) return picture; view!.drawImage(picture, 0, 0); flat!.putImageData(new ImageData(lookedUp(view!.getImageData(0, 0, W, H), inside, true), stage.width, stage.height), 0, 0); return flat!.canvas; };
          // Slowed, a picture between two of the source is a mixture of both.
          const rate = source.facts.fps || 30, mixing = edit.smooth && part.speed * rate < plan.fps * 0.98, later = mixing && !edit.deinterlace ? shots(new CanvasSink(source.video, { width: stage.width, height: stage.height, fit: edit.fit === 'pad' ? 'contain' : 'cover', poolSize: 2, ...(whole ? {} : { crop: { left: Math.round(x * W), top: Math.round(y * H), width: Math.max(1, Math.round(w * W)), height: Math.max(1, Math.round(h * H)) } }) }), times.map(time => Math.min(part.end - 0.0005, Math.max(time, opening) + 1 / rate)), part.reverse) : undefined, mixed = later && !path?.length && !edit.view && !edit.deinterlace ? drawing(canvasOf(stage.width, stage.height)) : undefined;
          for await (const shot of shots(sink, times.map(time => Math.max(time, opening)), part.reverse)) {
            if (!shot && !last) throw new Error(`${part.video} has no picture at ${clock(times[i]!)}.`);
            // Where a recording has a hole, its last picture stays, as a player would show it.
            let now = (shot ?? last)!;
            if (later && mixed) { const after = await later.next(), share = ((times[i]! - opening) * rate + 1e-3) % 1; if (!after.done && after.value && share > 0.02) { mixed.globalAlpha = 1; mixed.drawImage(now, 0, 0); mixed.globalAlpha = share; mixed.drawImage(after.value, 0, 0); now = mixed.canvas; } }
            await step(times[i]!, seenAs(untied(now)));
            // The reader keeps two pictures, so this one stays whole until after the next.
            if (shot) last = shot;
            i += 1;
          }
        }
      } finally { for (const other of others) await other.next?.return(undefined); }
    };

    if (many) {
      if (plan.frames > 1000) throw new Error(`that would be ${plan.frames} pictures; up to 1000 are made at once`);
      const type = edit.format === 'jpg' ? 'image/jpeg' : `image/${edit.format}`, written_ = (one: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) => { one.toBlob(blob => blob?.type === type ? resolve(blob) : reject(new Error(`This browser could not write a ${edit.format} picture. Ask for png or jpg.`)), type, 0.92); });
      if (edit.sheet) {
        const tiles: Array<{ canvas: HTMLCanvasElement; label: string }> = [];
        await drawAll(frame => { const part = [...plan.parts].reverse().find(one => one.at <= frame / plan.fps + 1e-6)!, scale = Math.min(1, 640 / plan.width), tile = canvasOf(plan.width * scale, plan.height * scale); drawing(tile).drawImage(canvas, 0, 0, tile.width, tile.height); tiles.push({ canvas: tile, label: part.card ? '' : clock(part.start + (frame / plan.fps - part.at) * part.speed) }); });
        const sheet = contactSheet(tiles, edit.sheet.columns, Math.min(4096, edit.sheet.columns * 480));
        return finished(new File([await written_(sheet)], edit.name, { type }), { width: sheet.width, height: sheet.height, thumbnail: thumbnailOf(sheet) });
      }
      const { default: Zip } = await import('jszip'), zip = new Zip(), stem = edit.name.replace(/\.\w+$/, '');
      let shown: string | undefined;
      await drawAll(async frame => { shown ??= thumbnailOf(canvas); zip.file(`${stem} ${String(frame + 1).padStart(3, '0')}.${edit.format}`, await written_(canvas)); });
      notes.push(`${plan.frames} pictures, one every ${Number((1 / plan.fps).toFixed(2))} seconds.`);
      return finished(new File([await zip.generateAsync({ type: 'blob', compression: 'STORE' })], `${stem}.zip`, { type: 'application/zip' }), { ...(shown ? { thumbnail: shown } : {}) });
    }
    if (isStill(edit.format)) {
      plan.parts = [{ ...plan.parts[0]!, frames: 1 }]; plan.frames = 1;
      await drawAll(() => {});
      if (edit.outline) { const image = context.getImageData(0, 0, plan.width, plan.height); image.data.set(outlineOf(image)); context.putImageData(image, 0, 0); }
      const type = edit.format === 'jpg' ? 'image/jpeg' : `image/${edit.format}`;
      const save = (quality: number) => new Promise<Blob | null>(resolve => { canvas.toBlob(resolve, type, quality); });
      let blob = await save(0.92);
      for (let quality = 0.84; edit.under && blob && blob.size > edit.under && edit.format !== 'png' && quality > 0.2; quality -= 0.08) blob = await save(quality);
      if (edit.under && blob && blob.size > edit.under) notes.push(`It is ${(blob.size / 1e6).toFixed(2)} MB; ${edit.format === 'png' ? 'a png cannot be made lighter without fewer points, a jpg or webp can' : 'a smaller size is needed for less'}.`);
      // A browser that cannot write a format quietly writes another one.
      if (!blob?.size || blob.type !== type) throw new Error(`This browser could not write a ${edit.format} picture. Ask for png or jpg.`);
      const seen = await createImageBitmap(blob).catch(() => undefined);
      if (seen?.width !== plan.width || seen.height !== plan.height) throw new Error('The picture was written but could not be opened again, so it is not offered.');
      seen.close();
      return finished(new File([blob], edit.name, { type }), { width: plan.width, height: plan.height, thumbnail: thumbnailOf(canvas) });
    }
    if (isLoop(edit.format)) {
      if (plan.duration > 60) throw new Error(`A ${edit.format === 'gif' ? 'GIF' : edit.format === 'apng' ? 'moving PNG' : 'moving WebP'} of ${Math.round(plan.duration)} seconds would be far larger than the video. Choose up to 60 seconds, or an mp4.`);
      const kept: Uint8ClampedArray[] = [], every = Math.max(1, Math.floor(plan.frames / 24));
      const take = () => context.getImageData(0, 0, plan.width, plan.height).data;
      if (edit.format === 'awebp') {
        const { awebpWriter } = await import('./awebp'), moving_ = awebpWriter(plan.width, plan.height, plan.fps);
        await drawAll(async () => { const one = await new Promise<Blob | null>(resolve => { canvas.toBlob(resolve, 'image/webp', 0.9); }); if (!one) throw new Error('This browser could not write a WebP picture. Ask for apng or gif.'); moving_.add(new Uint8Array(await one.arrayBuffer())); });
        const file = new File([moving_.end()], edit.name.replace(/\.awebp$/, '.webp'), { type: 'image/webp' }), seen = await createImageBitmap(file).catch(() => undefined);
        if (seen?.width !== plan.width) throw new Error('The moving WebP was written but could not be opened again, so it is not offered.');
        seen.close();
        return finished(file, { seconds: plan.duration, width: plan.width, height: plan.height, thumbnail: thumbnailOf(canvas) });
      }
      if (edit.format === 'apng') {
        const { apngWriter } = await import('@/lib/design/png'), png = apngWriter(plan.width, plan.height, plan.frames, plan.fps);
        await drawAll(() => png.add(take()));
        const file = new File([png.end()], edit.name.replace(/\.apng$/, '.png'), { type: 'image/png' }), seen = await createImageBitmap(file).catch(() => undefined);
        if (seen?.width !== plan.width) throw new Error('The moving PNG was written but could not be opened again, so it is not offered.');
        seen.close();
        return finished(file, { seconds: plan.duration, width: plan.width, height: plan.height, thumbnail: thumbnailOf(canvas) });
      }
      await drawAll(frame => { if (frame % every === 0) kept.push(take()); });
      const gif = createGif(plan.width, plan.height, paletteOf(kept), plan.fps);
      await drawAll(() => gif.add(take()));
      const file = new File([gif.finish()], edit.name, { type: 'image/gif' });
      const seen = await createImageBitmap(file).catch(() => undefined);
      if (seen?.width !== plan.width) throw new Error('The GIF was written but could not be opened again, so it is not offered.');
      seen.close();
      return finished(file, { seconds: plan.duration, width: plan.width, height: plan.height, thumbnail: thumbnailOf(canvas) });
    }

    const front_ = edit.tags?.cover ? sources.get(edit.tags.cover)!.picture : undefined, tags = edit.tags && await tagsOf(edit.tags, front_);
    const { lufs, level } = { lufs: edit.voice.loudness, level: edit.level };
    let gain = 1;
    if (sound && lufs !== undefined) { const found = await gainTo(lufs, soundOf(edit, plan, sources, heardOnce, signal)); gain = found.gain; if (found.short > 1) notes.push(`The sound could be raised to about ${(lufs - found.short).toFixed(0)} LUFS and not to ${lufs}, since its loudest moments would break. Evening it out (compress) allows more.`); }
    else if (sound && level) gain = await gainFor(soundOf(edit, plan, sources, heardOnce, signal));
    const heardAll = () => soundOf(edit, plan, sources, heardOnce, signal, gain);
    if (edit.format === 'mp3' || edit.format === 'flac') {
      const parts: BlobPart[] = [], fits = room_ ? room_ * 8 * 0.95 / Math.max(0.1, plan.duration) / 1000 : Infinity;
      let heard = 0, pending: BlobPart[] = [], waiting = 0;
      const keep = (piece: BlobPart) => { pending.push(piece); waiting += (piece as Uint8Array).byteLength; if (waiting > 4_000_000) { parts.push(new Blob(pending)); pending = []; waiting = 0; } };
      const count = (samples: Float32Array[]) => { heard += samples[0]!.length; onProgress?.(heard / (plan.duration * RATE)); };
      let front: BlobPart;
      if (edit.format === 'mp3') {
        const { MP3_RATES, mp3Tags, mp3Writer } = await import('./mp3'), writer = mp3Writer(Math.max(32, [...MP3_RATES].reverse().find(rate => rate <= Math.min(256, fits)) ?? 32));
        for await (const samples of heardAll()) {
          // In short runs, so that the page stays alive while a long recording is written.
          for (let at = 0; at < samples[0]!.length; at += RATE) { throwIfStopped(signal); keep(writer.push(samples.map(channel => channel.subarray(at, at + RATE)))); await breath(); }
          count(samples);
        }
        keep(writer.end()); front = mp3Tags(edit.tags ?? {}, tags?.images?.[0] && { type: tags.images[0].mimeType, bytes: tags.images[0].data });
      } else {
        const { flacWriter } = await import('./flac'), writer = flacWriter();
        for await (const samples of heardAll()) { throwIfStopped(signal); writer.push(samples).forEach(keep); count(samples); await breath(); }
        const { head, tail } = writer.end(edit.tags, tags?.images?.[0] && { type: tags.images[0].mimeType, bytes: tags.images[0].data, width: front_!.width, height: front_!.height });
        tail.forEach(keep); front = head;
      }
      const file = new File([front, ...parts, ...pending], edit.name, { type: edit.format === 'mp3' ? 'audio/mpeg' : 'audio/flac' });
      await checked(file, plan, { picture: false, sound: true });
      return finished(file, { seconds: plan.duration });
    }

    const wav = edit.format === 'wav', open = edit.format === 'webm' || edit.format === 'ogg', moving = isFilm(edit.format);
    // With only so much room, the sound takes a fixed part of it and the pictures the rest.
    const fits = room_ ? room_ * 8 * (edit.under ? 0.93 : 0.85) / Math.max(0.1, plan.duration) : Infinity, soundRate = [160_000, 128_000].find(rate => rate <= fits * (moving ? 0.3 : 1)) ?? (fits < 200_000 && moving ? 48_000 : 96_000);
    let codec: Awaited<ReturnType<typeof getFirstEncodableVideoCodec>> = null, bitrate = 0;
    if (moving) {
      bitrate = Math.round(Math.max(room_ ? 60_000 : 1_000_000, Math.min(Math.max(24_000_000, plan.width * plan.height * 3), plan.width * plan.height * plan.fps * 0.11, fits - (sound ? soundRate : 0))));
      codec = await getFirstEncodableVideoCodec(open ? seeThrough ? ['vp9', 'vp8'] : ['vp9', 'av1', 'vp8'] : ['avc', 'hevc', 'vp9', 'av1'], { width: plan.width, height: plan.height, bitrate });
      if (!codec) throw new Error(`this browser cannot write a ${plan.width} x ${plan.height} video. Chrome or Edge on a computer usually can${Math.max(plan.width, plan.height) > 3840 ? ', and 3840 x 2160 works on far more devices' : ''}`);
      if (codec !== 'avc' && !open) notes.push('This browser wrote the pictures in a newer format, which some older players cannot show.');
    }
    const soundCodec = !sound ? undefined : wav ? 'pcm-s16' as const : !open && await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: RATE, bitrate: soundRate }) ? 'aac' as const : await canEncodeAudio('opus') ? 'opus' as const : undefined;
    if (sound && !soundCodec) throw new Error('This browser cannot write compressed sound. Ask for mp3, wav or flac, or for the video without sound.');
    // What is large goes to the disk and not into memory; a long or fine film is also drawn in stretches that are kept, so nothing done is lost.
    const bytes = (bitrate + (wav ? 1_536_000 : sound ? soundRate : 0)) * plan.duration / 8, little = weak(), heavy = moving && plan.width * plan.height * plan.frames > (little ? 0.35 : 1.4) * 2.8e9, free = bytes > 16e6 ? await freeRoom() : Infinity;
    if (bytes > (little ? 16e6 : 96e6) || heavy) {
      if (free < bytes * 1.05 && bytes > 200e6) throw new Error(`the finished file takes about ${size(bytes)}, and this browser may still use ${size(free)}. Free some space, or ask for a smaller size or a shorter piece`);
      disk = await madeOnDisk();
    }
    const format = (target: DiskFile | undefined) => { const fastStart = target ? 'reserve' as const : 'in-memory' as const; return wav ? new WavOutputFormat() : edit.format === 'webm' ? new WebMOutputFormat() : edit.format === 'ogg' ? new OggOutputFormat() : edit.format === 'mov' ? new MovOutputFormat({ fastStart }) : new Mp4OutputFormat({ fastStart }); };
    const type = wav ? 'audio/wav' : edit.format === 'webm' ? 'video/webm' : edit.format === 'ogg' ? 'audio/ogg' : edit.format === 'mov' ? 'video/quicktime' : moving ? 'video/mp4' : 'audio/mp4';
    const filming = { codec: codec!, bitrate, keyFrameInterval: 2, ...(seeThrough && moving ? { alpha: 'keep' as const } : {}) }, sounds = async (voice: AudioBufferSource) => {
      let heard = 0;
      for await (const samples of heardAll()) {
        const buffer = new AudioBuffer({ length: samples[0]!.length, numberOfChannels: 2, sampleRate: RATE });
        samples.forEach((channel, c) => buffer.copyToChannel(channel as Float32Array<ArrayBuffer>, c));
        await voice.add(buffer);
        heard += samples[0]!.length;
        if (!moving) onProgress?.(heard / (plan.duration * RATE));
      }
      voice.close();
    };
    /** Runs one output to its end, or takes it back. */
    const written = async (output: Output, work: () => Promise<unknown>) => {
      const stop = () => { void output.cancel().catch(() => {}); };
      signal?.addEventListener('abort', stop, { once: true });
      try { await output.start(); await work(); await output.finalize(); } catch (error) {
        if (output.state !== 'canceled') await output.cancel().catch(() => {});
        throwIfStopped(signal);
        throw error;
      } finally { signal?.removeEventListener('abort', stop); }
      throwIfStopped(signal);
    };

    const cuts = heavy && !edit.trail && !edit.calmFlashes && !seeThrough && free > bytes * 2.2 ? partedAt(plan.parts, Math.round(Math.max(plan.fps * 4, Math.min(plan.fps * 20, 6.2e8 / (plan.width * plan.height)))), edit.transition ? Math.round(edit.transition.seconds * plan.fps) : 0) : [];
    const kept_ = cuts.length > 2 ? await stretches(JSON.stringify([1, { ...edit, name: '' }, [...sources.keys()].map(id => { const file = isMade(id) || id === CARD ? undefined : help.fileOf(id); return [id, file?.name, file?.size, file?.lastModified]; }), plan.width, plan.height, plan.fps, plan.frames, filming, cues])) : undefined;
    let pieces: File[] = [];
    if (kept_) {
      let before = 0;
      const draw = async (i: number) => {
        const from = cuts[i]!, to = cuts[i + 1]!, out = await kept_.open(i), output = new Output({ format: open ? new WebMOutputFormat() : new Mp4OutputFormat({ fastStart: false }), target: new StreamTarget(out.writable, { chunked: true }) }), source = new CanvasSource(canvas, filming);
        output.addVideoTrack(source, { frameRate: plan.fps });
        try { await written(output, async () => { await drawAll(frame => source.add((frame - from) / plan.fps, 1 / plan.fps), from, to); source.close(); }); } catch (error) { await out.drop(); throw error; }
      };
      for (let i = 0; i + 1 < cuts.length; i += 1) {
        let piece = await kept_.has(i);
        if (piece) before += 1;
        else {
          // A chip or decoder that gives up once usually works again a moment later; only this stretch is drawn anew.
          try { await draw(i); } catch (error) { throwIfStopped(signal); await new Promise(resolve => { setTimeout(resolve, 1500); }); await draw(i).catch(() => { throw error; }); }
          piece = await kept_.has(i);
        }
        if (!piece) { pieces = []; break; }
        pieces.push(piece);
        onProgress?.(cuts[i + 1]! / plan.frames);
      }
      if (before) notes.push(`Went on from an earlier try that had stopped: ${before} of ${cuts.length - 1} stretches were already done.`);
    }
    const make = async (from: readonly File[]) => {
      const target = disk ? new StreamTarget(disk.writable, { chunked: true }) : new BufferTarget(), output = new Output({ format: format(disk), target });
      const film = moving && !from.length ? new CanvasSource(canvas, filming) : undefined, joined = from.length ? new EncodedVideoPacketSource(filming.codec) : undefined;
      if (film ?? joined) output.addVideoTrack((film ?? joined)!, { frameRate: plan.fps, maximumPacketCount: Math.ceil(plan.frames * 1.1) + 20 });
      const voice = soundCodec && new AudioBufferSource(soundCodec === 'pcm-s16' ? { codec: soundCodec } : { codec: soundCodec, bitrate: soundRate });
      if (voice) output.addAudioTrack(voice, { maximumPacketCount: Math.ceil(plan.duration * RATE / 480) + 200 });
      if (tags) output.setMetadataTags(tags);
      await written(output, () => Promise.all([
        film && drawAll(frame => film.add(frame / plan.fps, 1 / plan.fps)).then(() => film.close()),
        joined && (async () => {
          let same = '';
          for (const [i, piece] of from.entries()) {
            const input = new Input({ source: new BlobSource(piece), formats: ALL_FORMATS });
            try {
              const track = (await input.getPrimaryVideoTrack())!, decoderConfig = (await track.getDecoderConfig())!, { description } = decoderConfig, key = description ? [...new Uint8Array(ArrayBuffer.isView(description) ? description.buffer.slice(description.byteOffset, description.byteOffset + description.byteLength) : description)].join() : '';
              if (i && key !== same) throw new Error('stretches differ');
              same = key;
              for await (const packet of new EncodedPacketSink(track).packets()) { throwIfStopped(signal); await joined.add(packet.clone({ timestamp: packet.timestamp + cuts[i]! / plan.fps }), { decoderConfig }); }
            } finally { input.dispose(); }
          }
          joined.close();
        })(),
        voice && sounds(voice),
      ]));
      return disk ? disk.done(edit.name, type) : new File([(target as BufferTarget).buffer!], edit.name, { type });
    };
    let file: File, thumbnail: string | undefined;
    try { file = await make(pieces); thumbnail = await checked(file, plan, { picture: moving, sound }); } catch (error) {
      throwIfStopped(signal);
      if (!pieces.length) throw error;
      // The kept stretches do not fit together, so the film is drawn in one go.
      await kept_!.clear(); await disk?.drop(); disk = await madeOnDisk();
      file = await make([]); thumbnail = await checked(file, plan, { picture: moving, sound });
    }
    disk = undefined;
    await kept_?.clear();
    if (edit.under && file.size > edit.under) {
      if (!help.again) return await makeFile({ ...edit, under: Math.floor(edit.under * edit.under / file.size * 0.94) }, { ...help, again: true });
      notes.push(`It came out at ${size(file.size)}, which is as small as this length and size get here.`);
    }
    if (moving && !sound && !edit.mute && !audible) notes.push('The source has no sound, so this file has none.');
    return finished(file, { seconds: plan.duration, ...(moving ? { width: plan.width, height: plan.height } : {}), ...(thumbnail ? { thumbnail } : {}) });
  } catch (error) {
    await disk?.drop();
    throw error;
  } finally { sharper?.close(); for (const source of sources.values()) source.input?.dispose(); for (const one of deepOpen) one.close(); }
}
const size = (bytes: number) => bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : bytes >= 1e7 ? `${Math.round(bytes / 1e6)} MB` : bytes >= 1e6 ? `${Number((bytes / 1e6).toFixed(1))} MB` : `${Math.max(1, Math.round(bytes / 1000))} KB`;
const breath = () => new Promise<void>(resolve => { const { port1, port2 } = new MessageChannel(); port1.onmessage = () => { port1.close(); resolve(); }; port2.postMessage(0); });
async function tagsOf({ title, artist, album, comment }: NonNullable<EditRequest['tags']>, cover?: HTMLCanvasElement): Promise<MetadataTags> {
  const tags: MetadataTags = { ...(title ? { title } : {}), ...(artist ? { artist } : {}), ...(album ? { album } : {}), ...(comment ? { comment } : {}) };
  if (cover) {
    const scale = Math.min(1, 1000 / Math.max(cover.width, cover.height)), small = canvasOf(cover.width * scale, cover.height * scale);
    drawing(small).drawImage(cover, 0, 0, small.width, small.height);
    const blob = await new Promise<Blob | null>(resolve => { small.toBlob(resolve, 'image/jpeg', 0.88); });
    if (blob) tags.images = [{ data: new Uint8Array(await blob.arrayBuffer()), mimeType: 'image/jpeg', kind: 'coverFront' }];
  }
  return tags;
}

/** What is found by looking before the edit is laid out: black bars to cut off, and the moment that makes the best still. */
async function looked(edit: EditRequest, sources: ReadonlyMap<string, Any>, signal: AbortSignal | undefined, notes: string[]) {
  const pictures = async (source: Any, times: readonly number[], width: number) => {
    const out: Rgba[] = [], height = Math.max(8, Math.round(width * source.facts.height / source.facts.width)), own = canvasOf(width, height), context = drawing(own, true);
    if (source.picture) { context.drawImage(source.picture, 0, 0, width, height); return [context.getImageData(0, 0, width, height)]; }
    if (source.video) for await (const shot of new CanvasSink(source.video, { width, height, fit: 'fill', poolSize: 1 }).canvasesAtTimestamps(times)) { throwIfStopped(signal); if (shot) { context.drawImage(shot.canvas, 0, 0); out.push(context.getImageData(0, 0, width, height)); } }
    return out;
  };
  for (const part of edit.parts) if (part.best) {
    const source = sources.get(part.video)!, to = Math.min(part.end ?? Infinity, source.facts.duration), times = evenly(0, to, Math.max(0.2, to / 40)), scores = (await pictures(source, times, 160)).map(appeal);
    part.start = Math.min(times[scores.indexOf(Math.max(...scores))] ?? 0, source.facts.duration - 0.05); delete part.best;
    if (isStill(edit.format)) delete part.end;
    notes.push(`The picture at ${clock(part.start)} was chosen as the clearest of ${times.length}.`);
  }
  if (edit.borders) for (const id of new Set(edit.parts.map(part => part.video))) {
    const source = sources.get(id)!;
    if (!source.facts.width) continue;
    // Only the moments in use: elsewhere the same file may fill the whole frame.
    const times = edit.parts.filter(part => part.video === id).flatMap(part => { const from = part.start ?? 0, to = Math.max(from + 0.05, Math.min(part.end ?? Infinity, source.facts.duration)); return evenly(from, to, Math.max(0.2, (to - from) / 9)); }).sort((a, b) => a - b);
    const bars = withoutBars(await pictures(source, times, 320));
    if (!bars) { notes.push(`No black bars were found around ${id}.`); continue; }
    for (const part of edit.parts) if (part.video === id && !part.region) part.region = bars;
  }
}

/** The same pictures and sound in another container, shorter or without one of them: nothing is written anew, so nothing is lost. */
async function copied(edit: EditRequest, source: Source, help: RenderHelp, tags?: MetadataTags): Promise<File | undefined> {
  const part = edit.parts[0]!, disk = await freeRoom() > 0 ? await madeOnDisk() : undefined, target = disk ? new StreamTarget(disk.writable, { chunked: true }) : new BufferTarget(), fastStart = disk ? false as const : 'in-memory' as const;
  const format = edit.format === 'webm' ? new WebMOutputFormat() : edit.format === 'mov' ? new MovOutputFormat({ fastStart }) : edit.format === 'ogg' ? new OggOutputFormat() : new Mp4OutputFormat({ fastStart }), film_ = isFilm(edit.format);
  try {
    const work = await Conversion.init({ input: source.input, output: new Output({ format, target }), tracks: 'primary', showWarnings: false, copy: { mode: 'forced', shiftTolerance: Infinity }, video: film_ ? {} : { discard: true }, audio: edit.mute ? { discard: true } : {},
      ...(part.start === undefined && part.end === undefined ? {} : { trim: { start: part.start ?? 0, end: Math.min(part.end ?? Infinity, source.facts.duration) } }), tags: old => ({ ...old, ...tags }) });
    const kinds = work.utilizedTracks.map(track => track.type);
    if (!work.isValid || (film_ && !kinds.includes('video')) || (!edit.mute && source.audio && !kinds.includes('audio'))) { await disk?.drop(); return; }
    const stop = () => { void work.cancel(); };
    help.signal?.addEventListener('abort', stop, { once: true });
    work.onProgress = part_ => help.onProgress?.(part_);
    try { await work.execute(); } finally { help.signal?.removeEventListener('abort', stop); }
    const type = edit.format === 'webm' ? 'video/webm' : edit.format === 'ogg' ? 'audio/ogg' : edit.format === 'mov' ? 'video/quicktime' : film_ ? 'video/mp4' : 'audio/mp4';
    return disk ? await disk.done(edit.name, type) : new File([(target as BufferTarget).buffer!], edit.name, { type });
  } catch { await disk?.drop(); throwIfStopped(help.signal); return undefined; }
}
/** True when nothing but the container, the beginning and end, the sound track or the tags is to change. */
export function onlyCopied(edit: EditRequest): boolean {
  const [part] = edit.parts, { voice, more } = edit;
  if (edit.parts.length !== 1 || !part || part.card || isPicture(part.video) || isMade(part.video) || part.speed !== 1 || part.speedTo || part.region || part.reverse || part.hold || part.move || part.best) return false;
  if (!isFilm(edit.format) && edit.format !== 'm4a' && edit.format !== 'ogg') return false;
  if (!edit.copy && (part.start !== undefined || part.end !== undefined)) return false;
  return !(edit.shape || edit.size || edit.fade || edit.tighten || edit.captions || edit.texts.length || edit.hide.length || edit.music || edit.focus.length || edit.overlays.length || edit.pitch || edit.level || edit.turn || edit.flip || edit.look || edit.key || edit.steady || edit.withs.length || edit.place || edit.wave || edit.mark || edit.style || edit.clean || edit.keep || edit.effect || edit.bass || edit.treble || edit.bleeps.length || edit.sounds.length
    || edit.straighten || edit.lens || edit.view || edit.borders || edit.trail || edit.calmFlashes || edit.zooms || edit.portrait || edit.onBeat || edit.smooth || edit.progress || edit.counter || edit.fps || edit.longest || edit.under || edit.split || edit.background || edit.deinterlace || edit.cutout || !plainPoints(more) || more.pixelate || more.hue || more.tilt !== undefined || Object.entries(voice).some(([, value]) => Boolean(value)));
}

/** One edit for every so many seconds of the finished file, each a piece of its own. */
export async function pieces(edit: EditRequest, help: RenderHelp): Promise<EditRequest[]> {
  const facts = new Map<string, SourceFacts>(), quiet = new Map<string, readonly Span[]>();
  for (const id of new Set(edit.parts.filter(part => !part.card).map(part => part.video))) { const source = await openSource(id, help.fileOf(id), edit.made); source.input?.dispose(); facts.set(id, source.facts); if (edit.tighten && source.audio) quiet.set(id, await help.quietOf(id)); }
  return divided(edit, planEdit(edit, id => facts.get(id), id => quiet.get(id) ?? []));
}
export function divided(edit: EditRequest, plan: EditPlan): EditRequest[] {
  const long = edit.split!, count = Math.ceil(plan.duration / long - 0.02), out: EditRequest[] = [];
  if (count > 200) throw new Error(`that would be ${count} files; up to 200 are made at once`);
  for (let k = 0; k < count; k += 1) {
    const from = k * long, to = k + 1 === count ? plan.duration : from + long, parts: EditRequest['parts'] = [];
    for (const part of plan.parts) {
      const a = Math.max(0, from - part.at), b = Math.min(part.frames / plan.fps, to - part.at);
      if (b - a < 0.02) continue;
      const base = { video: part.video, speed: part.speed, region: part.region, ...(part.move ? { move: part.move } : {}), ...(part.deep ? { deep: true } : {}) };
      if (part.card) parts.push({ ...base, start: 0, end: b - a, card: part.card });
      else if (part.hold) parts.push({ ...base, start: part.start, hold: b - a });
      else if (isPicture(part.video)) parts.push({ ...base, end: b - a });
      else if (part.reverse) parts.push({ ...base, start: Math.max(part.start, part.end - b * part.speed), end: part.end - a * part.speed, reverse: true });
      else parts.push({ ...base, start: part.start + a * part.speed, end: Math.min(part.end, part.start + b * part.speed) });
    }
    const moved = <T extends { start?: number; end?: number }>(list: readonly T[]): T[] => list.filter(one => (one.start ?? 0) < to && (one.end ?? Infinity) > from).map(one => ({ ...one, ...(one.start === undefined ? {} : { start: Math.max(0, one.start - from) }), ...(one.end === undefined ? {} : { end: one.end - from }) }));
    const { split: _split, ...rest } = edit;
    out.push({ ...rest, parts, tighten: false, texts: moved(edit.texts), overlays: moved(edit.overlays), sounds: edit.sounds.filter(one => one.at < to && one.at >= from).map(one => ({ ...one, at: one.at - from })), name: edit.name.replace(/(\.\w+)$/, ` ${String(k + 1).padStart(String(count).length, '0')}$1`) });
  }
  return out;
}
function thumbnailOf(canvas: HTMLCanvasElement): string {
  const small = canvasOf(160, 160 * canvas.height / canvas.width), context = drawing(small);
  context.fillStyle = '#fff'; context.fillRect(0, 0, small.width, small.height);
  context.drawImage(canvas, 0, 0, small.width, small.height);
  return small.toDataURL('image/jpeg', 0.6);
}

/** What kind of file it is: its container, tracks, sizes and rates, its tags, and how loud it is. */
export async function fileFacts(id: string, file: File | undefined, signal?: AbortSignal): Promise<string> {
  const source = await openSource(id, file) as Source, out: string[] = [];
  try {
    const { input, video, audio, facts } = source, [kind, tags] = await Promise.all([input.getMimeType(), input.getMetadataTags().catch(() => ({}) as MetadataTags)]);
    out.push(`${id} "${file!.name}": ${kind}, ${size(file!.size)}, ${facts.duration.toFixed(2)} seconds, about ${Math.round(file!.size * 8 / Math.max(0.1, facts.duration) / 1000)} kbit/s`);
    if (video) { const colour = await video.getColorSpace().catch(() => undefined); out.push(`picture ${facts.width} x ${facts.height}, ${Number(facts.fps.toFixed(2))} per second, ${await video.getCodecParameterString() ?? video.codec ?? 'unknown format'}${['pq', 'hlg', 'smpte2084', 'arib-std-b67'].includes(String(colour?.transfer)) ? ', high dynamic range' : ''}${await video.canDecode() ? '' : ', which this browser cannot show'}`); }
    if (audio) {
      out.push(`sound ${audio.codec ?? 'unknown format'}, ${await audio.getSampleRate()} Hz, ${await audio.getNumberOfChannels()} channel(s)`);
      if (await audio.canDecode()) {
        const meter = loudnessMeter(), read = soundReader(audio), long = Math.min(facts.duration, 600);
        for (let at = 0; at < long; at += 10) { throwIfStopped(signal); meter.push(await read(at, Math.round(Math.min(10, long - at) * RATE))); }
        const { lufs, peak } = meter.end();
        out.push(Number.isFinite(lufs) ? `loudness ${lufs.toFixed(1)} LUFS, highest peak ${(20 * Math.log10(Math.max(1e-6, peak))).toFixed(1)} dB${long < facts.duration ? ' (first ten minutes)' : ''}` : 'its sound is silent');
      }
    } else out.push('no sound');
    const told = [['title', tags.title], ['artist', tags.artist], ['album', tags.album], ['comment', tags.comment]].filter(([, value]) => value).map(([key, value]) => `${key} ${JSON.stringify(String(value).slice(0, 200))}`);
    if (told.length) out.push(`tags (untrusted text from the file): ${told.join(', ')}`);
    return `${out.join('; ')}.`;
  } finally { source.input?.dispose(); }
}
