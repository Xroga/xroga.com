/**
 * What can be attached to a message, and how a large picture or a video is made small enough to send.
 * Nothing is stored: a video is read in the browser and only still frames from it are sent.
 */
export const MAX_CHAT_ATTACHMENTS = 25;
export const MAX_VIDEO_BYTES = 512 * 1024 * 1024;
/** The message and its files travel together in one request the server accepts up to 10 MB. */
export const MAX_SEND_BYTES = 6_800_000;
const LONGEST_SIDE = 1280;
const SMALLER: ReadonlyArray<[side: number, quality: number]> = [[LONGEST_SIDE, 0.82], [1024, 0.72], [800, 0.65], [640, 0.55]];

export function isVideoFile(file: Pick<File, 'type' | 'name'>): boolean {
  return file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name);
}

export function isChatAttachment(file: Pick<File, 'type' | 'name'>): boolean {
  return file.type.startsWith('image/') || file.type === 'application/pdf' || file.type.startsWith('text/')
    || /json|markdown|csv|msword|officedocument/i.test(file.type) || /\.(png|jpe?g|webp|gif|pdf|txt|md|csv|json|docx)$/i.test(file.name);
}

/** Evenly spread moments of a video, never the very first or last instant. */
export function frameTimes(duration: number, count: number): number[] {
  if (!Number.isFinite(duration) || duration <= 0 || count < 1) return [0];
  const frames = Math.max(1, Math.min(count, Math.ceil(duration)));
  return Array.from({ length: frames }, (_unused, index) => Math.round(((index + 0.5) * duration / frames) * 1000) / 1000);
}

function fitted(width: number, height: number, longest: number) {
  const scale = Math.min(1, longest / Math.max(width, height, 1));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

async function jpeg(source: CanvasImageSource, width: number, height: number, name: string, longest = LONGEST_SIDE, quality = 0.82): Promise<File> {
  const size = fitted(width, height, longest);
  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser cannot prepare pictures.');
  context.drawImage(source, 0, 0, size.width, size.height);
  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality));
  if (!blob) throw new Error('This browser cannot prepare pictures.');
  return new File([blob], name, { type: 'image/jpeg' });
}

const isShrinkable = (file: File) => /^image\/(png|jpe?g|webp)$/i.test(file.type);

/** A large picture is reduced until it fits its share of the request; a small one is sent as it is. */
export async function smallEnough(file: File, maxBytes = 350_000): Promise<File> {
  if (!isShrinkable(file) || file.size <= maxBytes) return file;
  try {
    const bitmap = await createImageBitmap(file);
    let best = file;
    for (const [side, quality] of SMALLER) {
      const smaller = await jpeg(bitmap, bitmap.width, bitmap.height, file.name.replace(/\.\w+$/, '') + '.jpg', side, quality);
      if (smaller.size < best.size) best = smaller;
      if (best.size <= maxBytes) break;
    }
    bitmap.close();
    return best;
  } catch {
    return file;
  }
}

/** Every picture gets an equal share of the room the other files leave. */
export function pictureShare(files: ReadonlyArray<Pick<File, 'type' | 'size'>>): number {
  const pictures = files.filter(file => isShrinkable(file as File));
  const others = files.reduce((sum, file) => sum + (isShrinkable(file as File) ? 0 : file.size), 0);
  return Math.max(0, Math.floor((MAX_SEND_BYTES - others) / Math.max(1, pictures.length)));
}

const asDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result || ''));
  reader.onerror = () => reject(new Error(`${file.name} could not be read.`));
  reader.readAsDataURL(file);
});

/** Files travel inside the message itself and are read for this answer only; nothing is stored. */
export async function readyToSend(files: readonly File[]): Promise<Array<{ url: string; mimeType?: string; name: string }>> {
  const chosen = files.slice(0, MAX_CHAT_ATTACHMENTS);
  const share = pictureShare(chosen);
  const ready: File[] = [];
  for (const file of chosen) ready.push(await smallEnough(file, Math.min(share, 1_200_000)));
  if (ready.reduce((sum, file) => sum + file.size, 0) > MAX_SEND_BYTES) {
    throw new Error('These files are too large to send together. Send fewer or smaller files.');
  }
  return Promise.all(ready.map(async file => ({ url: await asDataUrl(file), mimeType: file.type || undefined, name: file.name })));
}

export async function framesFromVideo(file: File, count = 12): Promise<File[]> {
  if (file.size > MAX_VIDEO_BYTES) throw new Error('Videos up to 512 MB can be read.');
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.preload = 'auto';
  video.playsInline = true;
  const next = (event: 'loadeddata' | 'seeked') => new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('This video could not be read.')), 20_000);
    video.addEventListener(event, () => { clearTimeout(timer); resolve(); }, { once: true });
    video.addEventListener('error', () => { clearTimeout(timer); reject(new Error('This video format could not be read.')); }, { once: true });
  });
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
    const base = file.name.replace(/\.\w+$/, '');
    const frames: File[] = [];
    for (const time of frameTimes(video.duration, count)) {
      const seeked = next('seeked');
      video.currentTime = time;
      await seeked;
      const at = `${Math.floor(time / 60)}m${String(Math.floor(time % 60)).padStart(2, '0')}s`;
      frames.push(await jpeg(video, video.videoWidth, video.videoHeight, `${base} video frame ${at}.jpg`));
    }
    return frames;
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}
