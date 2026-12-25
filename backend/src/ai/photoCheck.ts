/**
 * A chosen picture is read once before it is shown, and nothing is stored. Only junk is removed: a file that is not a
 * picture, or a thumbnail so small (shop swatches and badges are 60 to 80 pixels) that enlarging it shows a broken
 * blob. Every other picture of any kind or shape is shown, and one that cannot be checked in time is left as it was.
 */
import type { PageFetch } from './answerPictures.js';

const SMALLEST_SIDE = 100, EMPTY_BYTES = 1_500, CHECK_MS = 1_500, CHECKED = 40;

/** Width and height from the file's own header, for the common formats; undefined when they are not written there. */
export function pictureSize(bytes: Buffer): { width: number; height: number } | undefined {
  if (bytes.length > 24 && bytes.readUInt32BE(0) === 0x89504e47) return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
  if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    for (let at = 2; at + 9 < bytes.length && bytes[at] === 0xff;) {
      const marker = bytes[at + 1]!;
      // Start-of-frame markers carry the size; the others are skipped by their length.
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { width: bytes.readUInt16BE(at + 7), height: bytes.readUInt16BE(at + 5) };
      at += 2 + bytes.readUInt16BE(at + 2);
    }
  }
  return;
}

/** False only for junk. */
export function worthShowing(bytes: Buffer, contentType: string): boolean {
  if (!/^image\//i.test(contentType)) return false;
  const size = pictureSize(bytes);
  return size ? Math.min(size.width, size.height) >= SMALLEST_SIDE : bytes.length >= EMPTY_BYTES;
}

export async function realPhotos<T extends { url: string }>(pictures: readonly T[], read: PageFetch, signal?: AbortSignal): Promise<T[]> {
  const limit = AbortSignal.any([AbortSignal.timeout(CHECK_MS), ...(signal ? [signal] : [])]);
  const late = new Promise<undefined>(resolve => { if (limit.aborted) resolve(undefined); else limit.addEventListener('abort', () => resolve(undefined), { once: true }); });
  const kept = await Promise.all(pictures.map(async (picture, index) => {
    if (index >= CHECKED) return true;
    try {
      const file = await Promise.race([read(picture.url, limit), late]);
      return !file || worthShowing(file.bytes, file.contentType);
    } catch { return true; }
  }));
  return pictures.filter((_, index) => kept[index]);
}
