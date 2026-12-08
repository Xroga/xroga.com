/** Reading frames of a local video in the browser. The file never leaves the device. */
import { SIGNATURE_SIDE } from './analysis';
import { videoLimits } from './limits';
import type { Region } from './requests';

export interface VideoReader {
  duration: number; width: number; height: number;
  /** The picture at a moment, optionally one region of it, drawn no larger than `longest` pixels. */
  frame(time: number, options?: { region?: Region; longest?: number; enlarge?: boolean }): Promise<HTMLCanvasElement>;
  /** A small colour signature of the picture at a moment. */
  signature(time: number): Promise<Uint8Array>;
  /**
   * Plays the video once, fast and muted, and hands over the picture as each wanted moment passes.
   * Jumping to a moment costs the browser far more than playing past it. Resolves with the number of
   * wanted moments passed; when playing is refused or stalls, the caller reads the rest by jumping.
   */
  playThrough(times: readonly number[], take: (time: number, signature: Uint8Array, picture: (longest: number) => HTMLCanvasElement) => void): Promise<number>;
  close(): void;
}

export function canvasOf(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

export function drawing(canvas: HTMLCanvasElement, readBack = false): CanvasRenderingContext2D {
  const context = canvas.getContext('2d', readBack ? { willReadFrequently: true } : undefined);
  if (!context) throw new Error('This browser cannot read video frames.');
  context.imageSmoothingQuality = 'high';
  return context;
}

export function throwIfStopped(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException('Video reading was stopped.', 'AbortError');
}

export async function openVideo(file: File, signal?: AbortSignal): Promise<VideoReader> {
  if (file.size > videoLimits.bytes) throw new Error('Videos up to 512 MB can be read.');
  throwIfStopped(signal);
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.preload = 'auto';
  video.playsInline = true;
  const close = () => { video.removeAttribute('src'); video.load(); URL.revokeObjectURL(url); };
  const next = (event: 'loadeddata' | 'seeked') => new Promise<void>((resolve, reject) => {
    const settle = (error?: Error) => {
      clearTimeout(timer);
      video.removeEventListener(event, done);
      video.removeEventListener('error', failed);
      signal?.removeEventListener('abort', stopped);
      if (error) reject(error); else resolve();
    };
    const done = () => settle(), failed = () => settle(new Error('This video format could not be read. MP4 (H.264) and WebM work.'));
    const stopped = () => settle(new DOMException('Video reading was stopped.', 'AbortError'));
    const timer = setTimeout(() => settle(new Error('This video took too long to read.')), videoLimits.frameWaitMs);
    video.addEventListener(event, done);
    video.addEventListener('error', failed);
    signal?.addEventListener('abort', stopped);
  });
  const seek = async (time: number) => {
    throwIfStopped(signal);
    const target = Math.max(0, Math.min(time, Math.max(0, video.duration - 0.04)));
    if (Math.abs(video.currentTime - target) < 0.001 && video.readyState >= 2) return;
    const sought = next('seeked');
    video.currentTime = target;
    await sought;
  };
  try {
    const loaded = next('loadeddata');
    video.src = url;
    await loaded;
    // Some recordings carry no length until the browser has looked for their end.
    if (!Number.isFinite(video.duration)) {
      const sought = next('seeked');
      video.currentTime = 1e101;
      await sought;
    }
    if (!video.videoWidth || !Number.isFinite(video.duration) || video.duration <= 0) throw new Error('This file has no readable picture.');
    if (video.duration > videoLimits.seconds) throw new Error('Videos up to three hours can be read.');
  } catch (error) {
    close();
    throw error;
  }
  const small = canvasOf(SIGNATURE_SIDE, SIGNATURE_SIDE), smallContext = drawing(small, true);
  const drawn = (options: { region?: Region; longest?: number; enlarge?: boolean }) => {
      const [x, y, w, h] = options.region ?? [0, 0, 1, 1];
      const source = { x: x * video.videoWidth, y: y * video.videoHeight, width: Math.max(1, w * video.videoWidth), height: Math.max(1, h * video.videoHeight) };
      const longest = options.longest ?? 1280;
      const fit = longest / Math.max(source.width, source.height);
      const scale = options.enlarge ? Math.min(fit, 6) : Math.min(1, fit);
      const canvas = canvasOf(source.width * scale, source.height * scale);
      drawing(canvas).drawImage(video, source.x, source.y, source.width, source.height, 0, 0, canvas.width, canvas.height);
      return canvas;
  };
  const colours = () => {
    smallContext.drawImage(video, 0, 0, SIGNATURE_SIDE, SIGNATURE_SIDE);
    const data = smallContext.getImageData(0, 0, SIGNATURE_SIDE, SIGNATURE_SIDE).data;
    const rgb = new Uint8Array(SIGNATURE_SIDE * SIGNATURE_SIDE * 3);
    for (let i = 0, j = 0; i < data.length; i += 4, j += 3) { rgb[j] = data[i]!; rgb[j + 1] = data[i + 1]!; rgb[j + 2] = data[i + 2]!; }
    return rgb;
  };
  const playThrough: VideoReader['playThrough'] = async (times, take) => {
    if (times.length < 2 || !('requestVideoFrameCallback' in video) || document.hidden) return 0;
    await seek(0);
    // About thirty pictures a second reach the page, so play no faster than the wanted spacing allows.
    video.playbackRate = Math.max(1, Math.min(16, (video.duration / times.length) * 30));
    let passed = 0;
    await new Promise<void>(resolve => {
      let stall = 0, finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(stall);
        video.removeEventListener('ended', finish);
        signal?.removeEventListener('abort', finish);
        video.pause();
        resolve();
      };
      const watch = () => { clearTimeout(stall); stall = window.setTimeout(finish, 1_500); };
      const seen = (_now: number, shown: { mediaTime: number }) => {
        if (finished) return;
        watch();
        if (shown.mediaTime + 0.001 >= times[passed]!) {
          take(shown.mediaTime, colours(), longest => drawn({ longest }));
          while (passed < times.length && times[passed]! <= shown.mediaTime + 0.001) passed += 1;
        }
        if (passed >= times.length) finish();
        else video.requestVideoFrameCallback(seen);
      };
      video.addEventListener('ended', finish);
      signal?.addEventListener('abort', finish);
      watch();
      video.requestVideoFrameCallback(seen);
      video.play().catch(finish);
    });
    throwIfStopped(signal);
    // The very last wanted moment can fall after the last picture a finished video hands over.
    return video.ended ? times.length : passed;
  };
  return {
    duration: video.duration, width: video.videoWidth, height: video.videoHeight, close, playThrough,
    async frame(time, options = {}) {
      await seek(time);
      return drawn(options);
    },
    async signature(time) {
      await seek(time);
      return colours();
    },
  };
}

export async function jpegFile(canvas: HTMLCanvasElement, name: string, quality = 0.82): Promise<File> {
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) throw new Error('This browser cannot prepare pictures.');
  return new File([blob], name, { type: 'image/jpeg' });
}

/** Several pictures in one image, each labelled, read left to right and top to bottom. */
export function contactSheet(tiles: ReadonlyArray<{ canvas: HTMLCanvasElement; label: string }>, columns?: number, width = 1280): HTMLCanvasElement {
  const first = tiles[0]!.canvas, portrait = first.height > first.width;
  const cols = Math.min(columns ?? (portrait ? 5 : 3), tiles.length);
  const cell = Math.floor(width / Math.max(cols, portrait ? 4 : 2)), label = 22;
  const picture = Math.round(cell * Math.max(...tiles.map(tile => tile.canvas.height / tile.canvas.width)));
  const rows = Math.ceil(tiles.length / cols);
  const sheet = canvasOf(cell * cols, rows * (picture + label)), context = drawing(sheet);
  context.fillStyle = '#000';
  context.fillRect(0, 0, sheet.width, sheet.height);
  context.font = '600 14px sans-serif';
  context.textBaseline = 'middle';
  tiles.forEach((tile, i) => {
    const x = (i % cols) * cell, y = Math.floor(i / cols) * (picture + label);
    const scale = Math.min(cell / tile.canvas.width, picture / tile.canvas.height);
    context.drawImage(tile.canvas, x + (cell - tile.canvas.width * scale) / 2, y + label, tile.canvas.width * scale, tile.canvas.height * scale);
    context.fillStyle = '#fff';
    context.fillText(tile.label, x + 6, y + label / 2, cell - 12);
    context.strokeStyle = '#444';
    context.strokeRect(x + 0.5, y + 0.5, cell - 1, picture + label - 1);
    context.fillStyle = '#000';
  });
  return sheet;
}

/** Two pictures side by side with a third that marks what differs between them. */
export function comparison(a: { canvas: HTMLCanvasElement; label: string }, b: { canvas: HTMLCanvasElement; label: string }): { sheet: HTMLCanvasElement; changedPercent: number } {
  const width = Math.min(640, a.canvas.width), height = Math.max(1, Math.round(a.canvas.height * width / a.canvas.width));
  const pixels = (source: HTMLCanvasElement) => {
    const canvas = canvasOf(width, height), context = drawing(canvas, true);
    context.drawImage(source, 0, 0, width, height);
    return context.getImageData(0, 0, width, height);
  };
  const left = pixels(a.canvas), right = pixels(b.canvas), marked = pixels(a.canvas);
  let changed = 0;
  for (let i = 0; i < left.data.length; i += 4) {
    const differs = Math.max(Math.abs(left.data[i]! - right.data[i]!), Math.abs(left.data[i + 1]! - right.data[i + 1]!), Math.abs(left.data[i + 2]! - right.data[i + 2]!)) > 28;
    if (differs) { changed += 1; marked.data[i] = 255; marked.data[i + 1] = 40; marked.data[i + 2] = 140; }
    else for (let c = 0; c < 3; c += 1) marked.data[i + c] = marked.data[i + c]! * 0.35;
  }
  const difference = canvasOf(width, height);
  drawing(difference).putImageData(marked, 0, 0);
  return {
    sheet: contactSheet([a, b, { canvas: difference, label: 'Differences (pink)' }], height > width ? 3 : 1, height > width ? 1280 : 640),
    changedPercent: Math.round(1000 * changed / (width * height)) / 10,
  };
}
