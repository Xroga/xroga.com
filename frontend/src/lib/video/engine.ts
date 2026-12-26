/** Reading a video: the first overview, and each closer look an answer asks for. */
import { distinctFrames, evenSample, formatTime, motionSpans, scanBudget, sceneStarts, selectKeyframes, shotPacing, spreadTimes, type FrameSample, type MotionSpan, type Pacing } from './analysis';
import { canvasOf, comparison, contactSheet, drawing, jpegFile, openVideo, throwIfStopped, type VideoReader } from './decoder';
import { videoLimits } from './limits';
import type { VideoRequest } from './requests';

export interface VideoIndex {
  duration: number; width: number; height: number;
  scanned: number;
  shots: number[];
  pacing: Pacing;
  motion: MotionSpan[];
  keyframes: number[];
  /** Pictures of the chosen moments, kept small for reuse in contact sheets. */
  stills: Array<{ time: number; canvas: HTMLCanvasElement }>;
  /** A tiny preview for the message list. */
  thumbnail: string;
}

export async function indexVideo(file: File, options: { signal?: AbortSignal; batch?: boolean; onProgress?: (part: number) => void } = {}): Promise<VideoIndex> {
  const reader = await openVideo(file, options.signal);
  const readers = [reader];
  try {
    const times = spreadTimes(0, reader.duration, scanBudget(reader.duration, options.batch ? videoLimits.batchScanSamples : videoLimits.scanSamples));
    // Short and middle-length videos are played through once; only what that misses is jumped to.
    const samples: FrameSample[] = [], pictures = new Map<number, HTMLCanvasElement>();
    let passed = 0;
    if (reader.duration <= videoLimits.playThroughSeconds) {
      passed = await reader.playThrough(times, (time, rgb, picture) => {
        samples.push({ time, rgb });
        pictures.set(time, picture(480));
        options.onProgress?.(0.95 * Math.min(1, time / reader.duration));
      });
    }
    const missed = times.slice(passed);
    // Jumping is the slow part, so a few readers of the same file each take their own stretch of it at once.
    if (!options.batch && missed.length >= 24) {
      const extra = await Promise.all(Array.from({ length: videoLimits.readersPerVideo - 1 }, () => openVideo(file, options.signal).catch(() => undefined)));
      for (const item of extra) if (item) readers.push(item);
    }
    let sampled = 0;
    samples.push(...await inStretches(readers, missed, async (using, time) => {
      const sample = { time, rgb: await using.signature(time) };
      options.onProgress?.((passed + 0.8 * (++sampled)) / times.length);
      return sample;
    }));
    const shots = sceneStarts(samples);
    const keyframes = selectKeyframes(samples, shots, options.batch ? 12 : videoLimits.keyframes).map(sample => sample.time);
    const stills: VideoIndex['stills'] = await inStretches(readers, keyframes, async (using, time) =>
      ({ time, canvas: pictures.get(time) ?? await using.frame(time, { longest: 480 }) }));
    const small = canvasOf(160, Math.max(1, Math.round(160 * reader.height / reader.width)));
    const middle = stills[Math.floor(stills.length / 3)] ?? stills[0];
    if (middle) drawing(small).drawImage(middle.canvas, 0, 0, small.width, small.height);
    return {
      duration: reader.duration, width: reader.width, height: reader.height, scanned: samples.length, shots,
      pacing: shotPacing(shots, reader.duration), motion: motionSpans(samples), keyframes, stills,
      thumbnail: small.toDataURL('image/jpeg', 0.6),
    };
  } finally {
    for (const item of readers) item.close();
  }
}

/** Splits the moments into one run per reader, reads the runs side by side and returns results in time order. */
async function inStretches<T>(readers: readonly VideoReader[], times: readonly number[], read: (reader: VideoReader, time: number) => Promise<T>): Promise<T[]> {
  const size = Math.max(1, Math.ceil(times.length / readers.length));
  const runs = await Promise.all(readers.map(async (reader, run) => {
    const results: T[] = [];
    for (const time of times.slice(run * size, (run + 1) * size)) results.push(await read(reader, time));
    return results;
  }));
  return runs.flat();
}

/** Contact sheets of the overview, in time order. */
export async function overviewSheets(id: string, index: VideoIndex, sheets: number): Promise<File[]> {
  if (sheets < 1 || !index.stills.length) return [];
  const per = index.height > index.width ? 10 : 9;
  const chosen = evenSample(index.stills, sheets * per);
  const files: File[] = [];
  for (let at = 0; at < chosen.length; at += per) {
    const tiles = chosen.slice(at, at + per).map(still => ({ canvas: still.canvas, label: `${id} ${formatTime(still.time)}` }));
    files.push(await jpegFile(contactSheet(tiles), `${id} overview ${files.length + 1}.jpg`, 0.78));
  }
  return files;
}

/** One picture shared by several videos when there are more videos than picture slots. */
export async function sharedSheets(videos: ReadonlyArray<{ id: string; index: VideoIndex }>, sheets: number): Promise<File[]> {
  const per = Math.ceil(videos.length / Math.max(1, sheets)), files: File[] = [];
  for (let at = 0; at < videos.length; at += per) {
    const tiles = videos.slice(at, at + per).flatMap(video => {
      const picks = evenSample(video.index.stills, 4);
      return Array.from({ length: 4 }, (_unused, i) => {
        const still = picks[Math.min(i, picks.length - 1)]!;
        return { canvas: still.canvas, label: `${video.id} ${formatTime(still.time)}` };
      });
    });
    files.push(await jpegFile(contactSheet(tiles, 4), `videos overview ${files.length + 1}.jpg`, 0.75));
  }
  return files;
}

export interface Inspection { files: File[]; notes: string[] }

/** One closer look: exact frames, a dense time range, an enlarged region or a comparison. */
export async function inspect(
  request: Exclude<VideoRequest, { tool: 'transcript' | 'watch' | 'find' | 'footage' }>,
  fileOf: (video: string) => File | undefined,
  signal?: AbortSignal,
): Promise<Inspection> {
  const result: Inspection = { files: [], notes: [] };
  const open = async (video: string): Promise<VideoReader> => {
    const file = fileOf(video);
    if (!file) throw new Error(`${video} is not available in this conversation.`);
    return openVideo(file, signal);
  };
  if (request.tool === 'compare') {
    const one = async (side: { video: string; at: number }) => {
      const reader = await open(side.video);
      try {
        const at = Math.min(side.at, reader.duration);
        return { canvas: await reader.frame(at, { longest: 640 }), label: `${side.video} ${formatTime(at)}` };
      } finally { reader.close(); }
    };
    const a = await one(request.a), b = await one(request.b);
    const { sheet, changedPercent } = comparison(a, b);
    result.files.push(await jpegFile(sheet, `compare ${a.label} and ${b.label}.jpg`.replace(/:/g, '.'), 0.85));
    result.notes.push(`Compared ${a.label} with ${b.label}: ${changedPercent}% of pixels differ.`);
    return result;
  }
  const reader = await open(request.video);
  try {
    if (request.tool === 'frames') {
      for (const at of request.at) {
        const time = Math.min(at, reader.duration);
        result.files.push(await jpegFile(await reader.frame(time), `${request.video} frame ${formatTime(time)}.jpg`.replace(/:/g, '.'), 0.86));
        result.notes.push(`${request.video} full frame at ${formatTime(time)}.`);
      }
    } else if (request.tool === 'zoom') {
      const time = Math.min(request.at, reader.duration);
      const canvas = await reader.frame(time, { region: request.region, enlarge: true });
      result.files.push(await jpegFile(canvas, `${request.video} zoom ${formatTime(time)}.jpg`.replace(/:/g, '.'), 0.92));
      result.notes.push(`${request.video} at ${formatTime(time)}, region [${request.region.join(', ')}] enlarged from the original ${reader.width}x${reader.height} frame. Enlarging adds no detail that the recording does not hold.`);
    } else if (request.tool === 'window') {
      const start = Math.min(request.start, reader.duration), end = Math.min(request.end, reader.duration);
      const length = Math.max(0.05, end - start);
      const fps = Math.min(request.fps ?? (length <= 2 ? 30 : length <= 6 ? 15 : 6), videoLimits.windowSamples / length);
      const count = Math.max(2, Math.ceil(length * fps));
      const times = Array.from({ length: count }, (_unused, i) => start + length * i / (count - 1));
      const samples: FrameSample[] = [];
      for (const time of times) { throwIfStopped(signal); samples.push({ time, rgb: await reader.signature(time) }); }
      const spans = motionSpans(samples);
      // Show the moments that differ, always keeping the first and last of the range.
      const distinct = distinctFrames(samples, 2, 1);
      const pool = distinct.length >= 4 ? [...new Set([samples[0]!, ...distinct, samples.at(-1)!])].sort((a, b) => a.time - b.time) : samples;
      const tiles = [];
      for (const sample of evenSample(pool, videoLimits.windowTiles)) {
        tiles.push({ canvas: await reader.frame(sample.time, { longest: 400, ...(request.region ? { region: request.region, enlarge: true } : {}) }), label: formatTime(sample.time) + (Math.abs(sample.time % 1) > 0 ? ` (${sample.time.toFixed(3)}s)` : '') });
      }
      result.files.push(await jpegFile(contactSheet(tiles, tiles[0]!.canvas.height > tiles[0]!.canvas.width ? 5 : 4), `${request.video} range ${formatTime(start)}-${formatTime(end)}.jpg`.replace(/:/g, '.'), 0.82));
      result.notes.push(`${request.video} from ${formatTime(start)} to ${formatTime(end)}: ${count} samples (${fps.toFixed(1)} per second), ${tiles.length} shown.`,
        ...(spans.length ? spans.map(span => `Change from ${span.start.toFixed(3)}s to ${span.end.toFixed(3)}s, about ${Math.round(span.duration * 1000)} ms (±${Math.round(1000 / fps)} ms); estimated motion: ${span.profile}; changed region [${span.region.join(', ')}].`) : ['No change large enough to measure in this range; small or thin things may still move, so trust the frames.']));
    }
    return result;
  } finally {
    reader.close();
  }
}
