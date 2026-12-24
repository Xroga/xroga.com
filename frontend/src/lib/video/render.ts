/**
 * Makes a file from the attached videos on the person's own device. Pictures and sound are read, drawn and written as
 * a stream, so length costs time and not memory, and nothing is uploaded. A finished file is opened again and read at
 * its start, middle and end before anyone is told it exists.
 */
import { ALL_FORMATS, AudioBufferSink, AudioBufferSource, BlobSource, BufferTarget, canEncodeAudio, CanvasSink, CanvasSource, getFirstEncodableVideoCodec, Input, Mp4OutputFormat, Output, WavOutputFormat, type InputAudioTrack, type InputVideoTrack } from 'mediabunny';
import { projectCues, toSrt, toVtt, wrapped, type Cue } from './cues';
import { canvasOf, drawing, throwIfStopped } from './decoder';
import { cleanEdges, cutOut, outlineOf } from './cutout';
import { isPicture, isStill, landed, planEdit, type EditPlan, type EditRequest, type SourceFacts, type Span } from './edits';
import { createGif, paletteOf } from './gif';
import type { Region } from './requests';
import { soften, Tempo } from './sound';
import { createTracker, greyOf, lostSpans, placeAt, type Sighting } from './track';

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

/** The sound of the whole timeline, block by block. Every part is exactly as long as its pictures. */
async function* soundOf(edit: EditRequest, plan: EditPlan, sources: ReadonlyMap<string, Source | Still>, signal?: AbortSignal, gain = 1): AsyncGenerator<Float32Array[]> {
  const readers = new Map([...sources].flatMap(([id, source]) => source.audio ? [[id, soundReader(source.audio)] as const] : []));
  const music = edit.music && readers.get(edit.music.video), song = edit.music && sources.get(edit.music.video)?.facts.duration;
  const total = Math.round(plan.duration * RATE), edge = Math.round(0.004 * RATE), block = 10 * RATE;
  let done = 0;
  const finish = async (samples: Float32Array[]) => {
    if (music && song) {
      for (let at = 0; at < samples[0]!.length;) {
        const from = ((done + at) / RATE) % song, count = Math.min(samples[0]!.length - at, Math.max(1, Math.round((song - from) * RATE)));
        const under = await music(from, count);
        // Music fades away over the last second and a half instead of stopping dead.
        for (let c = 0; c < 2; c += 1) for (let i = 0; i < count; i += 1) samples[c]![at + i]! += under[c]![i]! * edit.music!.volume * Math.min(1, (total - done - at - i) / (1.5 * RATE));
        at += count;
      }
    }
    if (edit.fade) for (let c = 0; c < 2; c += 1) for (let i = 0; i < samples[0]!.length; i += 1) samples[c]![i]! *= Math.min(1, (done + i) / (edit.fade * RATE), (total - done - i) / (edit.fade * RATE));
    if (gain !== 1) for (const channel of samples) for (let i = 0; i < channel.length; i += 1) channel[i]! *= gain;
    samples.forEach(soften);
    done += samples[0]!.length;
    return samples;
  };
  for (const [index, part] of plan.parts.entries()) {
    const begin = Math.round(part.at * RATE), length = (index + 1 < plan.parts.length ? Math.round(plan.parts[index + 1]!.at * RATE) : total) - begin;
    const read = edit.mute ? undefined : readers.get(part.video), ratio = 2 ** (edit.pitch / 12);
    // Played faster the sound is also higher; the pace is then put back without touching the pitch.
    const tempo = Math.abs(part.speed / ratio - 1) < 1e-6 ? undefined : new Tempo(part.speed / ratio, RATE);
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
      if (!read) { yield await finish(cut([0, 1].map(() => new Float32Array(Math.min(block, length - made))))); continue; }
      if (!tempo) { yield await finish(cut(await read(part.start + made / RATE * ratio, Math.min(block, length - made), ratio))); continue; }
      const left = Math.max(0, Math.round((part.end - part.start) / ratio * RATE) - taken), count = Math.min(block, left);
      const faster = left ? tempo.push(await read(part.start + taken / RATE * ratio, count, ratio), left <= block) : [0, 1].map(() => new Float32Array(length - made));
      taken += count;
      if (faster[0]!.length) yield await finish(cut(faster));
    }
  }
}

function writeText(context: CanvasRenderingContext2D, plan: EditPlan, text: string, place: 'top' | 'middle' | 'bottom') {
  const size = Math.round(Math.max(14, Math.min(plan.width / 18, plan.height / 14))), line = size * 1.28;
  context.font = `600 ${size}px system-ui, "Segoe UI", "Noto Sans", sans-serif`;
  context.textAlign = 'center'; context.textBaseline = 'middle';
  context.direction = /^[^\p{L}]*[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(text) ? 'rtl' : 'ltr';
  const lines = wrapped(text, plan.width * 0.86, value => context.measureText(value).width).slice(0, Math.max(1, Math.floor(plan.height * 0.6 / line)));
  const tall = lines.length * line, top = place === 'top' ? plan.height * 0.06 : place === 'middle' ? (plan.height - tall) / 2 : plan.height * 0.92 - tall;
  context.lineJoin = 'round'; context.lineWidth = size * 0.22; context.strokeStyle = 'rgba(0,0,0,.85)'; context.fillStyle = '#fff';
  lines.forEach((words, i) => { const y = top + (i + 0.5) * line; context.strokeText(words, plan.width / 2, y); context.fillText(words, plan.width / 2, y); });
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
    const source = sources.get(one.video), used = plan.parts.filter(part => part.video === one.video);
    if (source?.picture) { paths.push([{ time: 0, region: one.region, found: true }]); continue; }
    if (!source?.video || !used.length) { if (purpose === 'cover') notes.push(`Nothing was covered in ${one.video}: it is not part of this file.`); paths.push([]); continue; }
    if (!one.follow) { paths.push([{ time: one.at, region: one.region, found: true }]); continue; }
    const from = Math.max(one.start ?? 0, Math.min(...used.map(part => part.start))), to = Math.min(one.end ?? Infinity, Math.max(...used.map(part => part.end)));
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

function cover(context: CanvasRenderingContext2D, plan: EditPlan, spot: { x: number; y: number; width: number; height: number }, style: 'blur' | 'box', small: HTMLCanvasElement) {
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
  try {
    for (const id of new Set([...edit.parts.map(part => part.video), ...(edit.music ? [edit.music.video] : []), ...edit.overlays.map(one => one.picture), ...(edit.background && isPicture(edit.background) ? [edit.background] : [])])) { throwIfStopped(signal); sources.set(id, await openSource(id, help.fileOf(id))); }
    const quiet = new Map<string, readonly Span[]>();
    if (edit.tighten) for (const id of new Set(edit.parts.map(part => part.video))) if (sources.get(id)!.audio) quiet.set(id, await help.quietOf(id));
    const plan = planEdit(edit, id => sources.get(id)?.facts, id => quiet.get(id) ?? []);
    if (edit.tighten) notes.push(plan.removed > 0.05 ? `${plan.removed.toFixed(1)} seconds of pauses were taken out.` : 'No long pauses were found, so none were taken out.');
    const finished = (file: File, more: Partial<MadeFile> = {}): MadeFile => ({ file, notes, ...more });

    const cues: Cue[] = [];
    let unread: string | undefined;
    if (edit.captions) {
      for (const id of new Set(edit.parts.map(part => part.video))) {
        const heard = edit.lines ? { cues: edit.lines } : await help.cuesOf(id);
        cues.push(...projectCues(heard.cues, plan.parts, id));
        if ('note' in heard && heard.note) { notes.push(heard.note); unread ??= heard.note; }
      }
      cues.sort((a, b) => a.start - b.start);
      if (!cues.length) throw new Error(unread ? `The speech could not be read for captions: ${unread}` : 'No speech was heard in this part, so there is nothing to write as captions.');
    }
    if (edit.format === 'srt' || edit.format === 'vtt') return finished(new File([edit.format === 'srt' ? toSrt(cues) : toVtt(cues)], edit.name, { type: edit.format === 'srt' ? 'application/x-subrip' : 'text/vtt' }), { seconds: plan.duration });

    const pictures = edit.format === 'mp4' || edit.format === 'gif' || isStill(edit.format);
    if (pictures && !plan.width) throw new Error('This is a sound recording with no picture. Ask for m4a or wav, or add a video.');
    if (pictures) for (const [id, source] of sources) if (source.video && !(await source.video.canDecode())) throw new Error(`This browser cannot show the pictures of ${id}. Another browser, such as Chrome or Edge, may.`);
    const audible = [...sources.entries()].some(([id, source]) => source.audio && (id === edit.music?.video || (!edit.mute && edit.parts.some(part => part.video === id))));
    const sound = audible && edit.format !== 'gif' && !isStill(edit.format);
    if (!pictures && !sound) throw new Error('There is no sound to save.');
    if (sound) for (const [id, source] of sources) if (source.audio && !(await source.audio.canDecode())) throw new Error(`This browser cannot play the sound of ${id}.`);

    const canvas = canvasOf(plan.width || 2, plan.height || 2), context = drawing(canvas, edit.format === 'gif'), small = canvasOf(8, 8);
    const hidden = pictures ? await followed(edit.hide, plan, sources, signal) : { paths: [], notes: [] };
    // Following a subject only means something when part of the picture is cut away.
    const kept = pictures && edit.focus.length ? await followed(edit.focus.map(one => ({ ...one, follow: true, style: 'box' as const })), plan, sources, signal, 'crop') : { paths: [], notes: [] };
    notes.push(...kept.notes);
    const seeThrough = (edit.format === 'png' || edit.format === 'webp') && (edit.background === 'transparent' || (!edit.background && (Boolean(edit.cutout) || edit.parts.every(part => isPicture(part.video)))));
    const ground = () => {
      context.clearRect(0, 0, plan.width, plan.height);
      if (seeThrough) return;
      const behind = edit.background && isPicture(edit.background) ? sources.get(edit.background)!.picture! : undefined;
      context.fillStyle = edit.background?.startsWith('#') ? edit.background : edit.cutout ? '#fff' : '#000';
      context.fillRect(0, 0, plan.width, plan.height);
      if (behind) fitted(context, behind, [0, 0, 1, 1], plan, 'crop');
    };
    notes.push(...hidden.notes);
    const drawAll = async (each: (frame: number) => Promise<void> | void) => {
      let frame = 0;
      for (const part of plan.parts) {
        const source = sources.get(part.video)!, [x, y, w, h] = part.region;
        const following = edit.focus.findIndex(one => one.video === part.video), path = kept.paths[following];
        const windowAt = (time: number): Region => {
          if (!path?.length) return part.region;
          const { width: W, height: H } = source.facts, wide = Math.min(W * w, H * h * plan.width / plan.height) / W, tall = wide * W * plan.height / plan.width / H, [cx, cy] = glide(path, time);
          return [Math.max(x, Math.min(x + w - wide, cx - wide / 2)), Math.max(y, Math.min(y + h - tall, cy - tall / 2)), wide, tall];
        };
        const paint = (time: number) => {
          edit.hide.forEach((one, i) => {
            if (one.video !== part.video || time < (one.start ?? 0) || time > (one.end ?? Infinity)) return;
            const place: Region | undefined = placeAt(hidden.paths[i]!, time);
            if (place) cover(context, plan, landed(place, windowAt(time), source.facts, plan, path?.length ? 'crop' : edit.fit), one.style, small);
          });
          const now = frame / plan.fps, cue = edit.captions ? cues.find(line => line.start <= now && line.end > now) : undefined;
          for (const one of edit.overlays) if (now >= (one.start ?? 0) && now < (one.end ?? Infinity)) {
            const logo = sources.get(one.picture)!.picture!, room = { width: one.region[2] * plan.width, height: one.region[3] * plan.height }, scale = Math.min(room.width / logo.width, room.height / logo.height);
            context.globalAlpha = one.opacity;
            context.drawImage(logo, one.region[0] * plan.width + (room.width - logo.width * scale) / 2, one.region[1] * plan.height + (room.height - logo.height * scale) / 2, logo.width * scale, logo.height * scale);
            context.globalAlpha = 1;
          }
          for (const text of edit.texts) if (now >= (text.start ?? 0) && now < (text.end ?? Infinity)) writeText(context, plan, text.text, text.place);
          if (cue) writeText(context, plan, cue.text, 'bottom');
          if (edit.fade) {
            const dark = 1 - Math.min(1, (now + 0.5 / plan.fps) / edit.fade, (plan.duration - now - 0.5 / plan.fps) / edit.fade);
            if (dark > 0) { context.fillStyle = `rgba(0,0,0,${dark})`; context.fillRect(0, 0, plan.width, plan.height); }
          }
        };
        const times = Array.from({ length: part.frames }, (_unused, i) => Math.min(part.end - 0.0005, part.start + i * part.speed / plan.fps));
        const step = async (time: number, picture?: CanvasImageSource) => {
          throwIfStopped(signal);
          ground();
          if (picture) { if (path?.length || source.picture) fitted(context, picture as HTMLCanvasElement, windowAt(time), plan, path?.length ? 'crop' : edit.fit); else context.drawImage(picture, 0, 0); }
          paint(time);
          await each(frame);
          frame += 1;
          if (frame % 10 === 0) onProgress?.(frame / plan.frames);
        };
        if (!source.video) {
          for (const time of times) await step(time, source.picture);
          continue;
        }
        const { width: W, height: H } = source.facts, whole = w > 0.999 && h > 0.999;
        const sink = new CanvasSink(source.video, path?.length ? { width: W, height: H, fit: 'fill', poolSize: 2 } : { width: plan.width, height: plan.height, fit: edit.fit === 'pad' ? 'contain' : 'cover', poolSize: 2,
          ...(whole ? {} : { crop: { left: Math.round(x * W), top: Math.round(y * H), width: Math.max(1, Math.round(w * W)), height: Math.max(1, Math.round(h * H)) } }) });
        const opening = await source.video.getFirstTimestamp();
        let i = 0, last: HTMLCanvasElement | undefined;
        for await (const shot of sink.canvasesAtTimestamps(times.map(time => Math.max(time, opening)))) {
          if (!shot && !last) throw new Error(`${part.video} has no picture at ${clock(times[i]!)}.`);
          // Where a recording has a hole, its last picture stays, as a player would show it.
          await step(times[i]!, (shot?.canvas as HTMLCanvasElement | undefined) ?? last);
          // The reader keeps two pictures, so this one stays whole until after the next.
          if (shot) last = shot.canvas as HTMLCanvasElement;
          i += 1;
        }
      }
    };

    if (isStill(edit.format)) {
      if (edit.cutout) await takeBackground(edit, sources, notes, help);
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

    const wav = edit.format === 'wav', target = new BufferTarget();
    const output = new Output({ format: wav ? new WavOutputFormat() : new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
    const stop = () => { void output.cancel().catch(() => {}); };
    signal?.addEventListener('abort', stop, { once: true });
    try {
      const gain = sound && edit.level ? await gainFor(soundOf(edit, plan, sources, signal)) : 1;
      let film: CanvasSource | undefined, voice: AudioBufferSource | undefined;
      if (edit.format === 'mp4') {
        const bitrate = Math.round(Math.max(1_000_000, Math.min(24_000_000, plan.width * plan.height * plan.fps * 0.11)));
        const codec = await getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width: plan.width, height: plan.height, bitrate });
        if (!codec) throw new Error(`This browser cannot write a ${plan.width}x${plan.height} video. Try a smaller size, or Chrome or Edge.`);
        if (codec !== 'avc') notes.push('This browser wrote the pictures in a newer format, which some older players cannot show.');
        film = new CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 2 });
        output.addVideoTrack(film, { frameRate: plan.fps });
      }
      if (sound) {
        const codec = wav ? 'pcm-s16' as const : await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: RATE, bitrate: 160_000 }) ? 'aac' as const : await canEncodeAudio('opus') ? 'opus' as const : undefined;
        if (!codec) throw new Error('This browser cannot write sound. Use a current Chrome, Edge or Safari, or ask for the video without sound.');
        voice = new AudioBufferSource(codec === 'pcm-s16' ? { codec } : { codec, bitrate: 160_000 });
        output.addAudioTrack(voice);
      }
      await output.start();
      await Promise.all([
        film && drawAll(frame => film!.add(frame / plan.fps, 1 / plan.fps)).then(() => film!.close()),
        voice && (async () => {
          let heard = 0;
          for await (const samples of soundOf(edit, plan, sources, signal, gain)) {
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
    const type = wav ? 'audio/wav' : film(edit) ? 'video/mp4' : 'audio/mp4', file = new File([target.buffer!], edit.name, { type });
    const thumbnail = await checked(file, plan, { picture: film(edit), sound });
    if (film(edit) && !sound && !edit.mute && !audible) notes.push('The source has no sound, so this file has none.');
    return finished(file, { seconds: plan.duration, ...(film(edit) ? { width: plan.width, height: plan.height } : {}), ...(thumbnail ? { thumbnail } : {}) });
  } finally { for (const source of sources.values()) source.input?.dispose(); }
}
const film = (edit: EditRequest) => edit.format === 'mp4';
function thumbnailOf(canvas: HTMLCanvasElement): string {
  const small = canvasOf(160, 160 * canvas.height / canvas.width), context = drawing(small);
  context.fillStyle = '#fff'; context.fillRect(0, 0, small.width, small.height);
  context.drawImage(canvas, 0, 0, small.width, small.height);
  return small.toDataURL('image/jpeg', 0.6);
}

/** One area of a picture, filling the frame or wholly inside it. */
function fitted(context: CanvasRenderingContext2D, picture: HTMLCanvasElement, [x, y, w, h]: Region, plan: { width: number; height: number }, fit: 'crop' | 'pad') {
  const sw = w * picture.width, sh = h * picture.height, scale = fit === 'crop' ? Math.max(plan.width / sw, plan.height / sh) : Math.min(plan.width / sw, plan.height / sh);
  const width = Math.min(sw, plan.width / scale), height = Math.min(sh, plan.height / scale);
  context.drawImage(picture, x * picture.width + (sw - width) / 2, y * picture.height + (sh - height) / 2, width, height, (plan.width - width * scale) / 2, (plan.height - height * scale) / 2, width * scale, height * scale);
}

/** Replaces the source by its subject alone. A result that is not trustworthy is refused rather than handed over. */
async function takeBackground(edit: EditRequest, sources: Map<string, Source | Still>, notes: string[], help: RenderHelp) {
  const { video: id, start = 0 } = edit.parts[0]!, source = sources.get(id)!, { width, height } = source.facts;
  let full = source.picture;
  if (source.video) { const shot = await new CanvasSink(source.video, { width, height, fit: 'fill' }).getCanvas(start); full = shot?.canvas as HTMLCanvasElement | undefined; }
  if (!full) throw new Error(`${id} has no picture there.`);
  throwIfStopped(help.signal);
  const scale = Math.min(1, 512 / Math.max(width, height)), small = canvasOf(width * scale, height * scale), tiny = drawing(small, true), picture = canvasOf(width, height), context = drawing(picture, true);
  tiny.drawImage(full, 0, 0, small.width, small.height);
  context.drawImage(full, 0, 0, width, height);
  const image = context.getImageData(0, 0, picture.width, picture.height), { alpha, sure, share } = cutOut(image, tiny.getImageData(0, 0, small.width, small.height), edit.cutout!.region);
  if (!share || sure < 0.35) throw new Error('the subject and its background are too alike in colour to be separated cleanly here. A photo with a plainer background works.');
  if (sure < 0.7) notes.push('Parts of the edge were hard to tell from the background. Look at the outline before using it.');
  cleanEdges(image, alpha);
  for (let i = 0; i < alpha.length; i += 1) image.data[i * 4 + 3] = alpha[i]!;
  context.putImageData(image, 0, 0);
  source.input?.dispose();
  sources.set(id, { video: null, audio: null, picture, facts: source.facts });
}
