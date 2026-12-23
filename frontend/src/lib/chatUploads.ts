/**
 * What can be attached to a message, and how a large picture or a video is made small enough to send.
 * Nothing is stored. Videos are read in the browser by lib/video.
 */
import { documentKind, packedTable, readDocument } from './documents';

export const MAX_CHAT_ATTACHMENTS = 25;
export const MAX_VIDEO_BYTES = 512 * 1024 * 1024;
/** Any one file. Everything large is read or reduced on the reader's computer. */
export const MAX_FILE_BYTES = MAX_VIDEO_BYTES;
/** A document above this size is read in the browser and only its content is sent. */
const DOCUMENT_BYTES = 1_500_000;
/** What one answer can read from all documents together. */
const DOCUMENT_CHARS = 3_000_000;
/** The message and its files travel together in one request; as text they grow by a third. */
export const MAX_SEND_BYTES = 15_000_000;
const LONGEST_SIDE = 1280;
/** Wide enough to read small print; a larger picture only makes the answer slower. */
const PICTURE_SIDE = 2048;
const SMALLER: ReadonlyArray<[side: number, quality: number]> = [[PICTURE_SIDE, 0.85], [1600, 0.8], [1280, 0.75], [1024, 0.7], [800, 0.65]];

export function isVideoFile(file: Pick<File, 'type' | 'name'>): boolean {
  return file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|ogv)$/i.test(file.name);
}

export function isChatAttachment(file: Pick<File, 'type' | 'name'>): boolean {
  return file.type.startsWith('image/') || file.type === 'application/pdf' || file.type.startsWith('text/')
    || /json|markdown|csv|msword|officedocument/i.test(file.type) || /\.(png|jpe?g|webp|gif|pdf|txt|md|csv|tsv|json|jsonl|ndjson|docx|xlsx|pptx)$/i.test(file.name);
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

const isShrinkable = (file: File) => /^image\/(png|jpe?g|webp|gif|bmp|avif)$/i.test(file.type);
/** The picture formats the assistant reads; any other is turned into one of them first. */
const isReadPicture = (file: File) => /^image\/(png|jpe?g|webp|gif)$/i.test(file.type);

/** A large picture, in pixels or bytes, is reduced until it is readable and fits its share; a small one is sent as it is. */
export async function smallEnough(file: File, maxBytes = 350_000): Promise<File> {
  // A drawing in SVG is text, and is read as text.
  if (!file.type.startsWith('image/') && !/\.(heic|heif)$/i.test(file.name) || file.type === 'image/svg+xml') return file;
  if (!isShrinkable(file)) throw new Error(`${file.name} is a picture format this browser cannot open. Save it as JPG or PNG and attach it again.`);
  try {
    const bitmap = await createImageBitmap(file);
    const oversized = Math.max(bitmap.width, bitmap.height) > PICTURE_SIDE;
    const asItIs = !oversized && isReadPicture(file);
    if (asItIs && file.size <= maxBytes) { bitmap.close(); return file; }
    let best: File | undefined = asItIs ? file : undefined;
    for (const [side, quality] of SMALLER) {
      const smaller = await jpeg(bitmap, bitmap.width, bitmap.height, file.name.replace(/\.\w+$/, '') + '.jpg', side, quality);
      if (!best || smaller.size < best.size) best = smaller;
      if (best.size <= maxBytes) break;
    }
    bitmap.close();
    return best ?? file;
  } catch {
    if (isReadPicture(file) && file.size <= maxBytes) return file;
    throw new Error(`${file.name} could not be opened as a picture. Save it as JPG or PNG and attach it again.`);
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
  const attached = files.slice(0, MAX_CHAT_ATTACHMENTS);
  const tooLarge = attached.find(file => file.size > MAX_FILE_BYTES);
  if (tooLarge) throw new Error(`${tooLarge.name} is larger than 512 MB.`);
  // Many middling documents together are read here too, so that they never crowd each other out of the message.
  const documents = attached.filter(documentKind);
  const own = Math.min(DOCUMENT_BYTES, Math.floor(6_000_000 / Math.max(1, documents.length)));
  const large = documents.filter(file => file.size > own);
  const chosen: File[] = [];
  let pageSlots = MAX_CHAT_ATTACHMENTS - attached.length;
  // One document at a time: each may be hundreds of megabytes while it is being read.
  for (const file of attached) {
    if (!large.includes(file)) { chosen.push(file); continue; }
    const table = await packedTable(file, Math.floor(MAX_SEND_BYTES * 0.8 / large.length));
    if (table) { chosen.push(table); continue; }
    const read = await readDocument(file, documentKind(file)!, Math.floor(DOCUMENT_CHARS / large.length), 1 + Math.floor(pageSlots / large.length));
    pageSlots -= read.length - 1;
    chosen.push(...read);
  }
  const share = pictureShare(chosen);
  const ready: File[] = [];
  // Prepared a few at a time: faster than one by one, without holding 25 large photos in memory at once.
  for (let index = 0; index < chosen.length; index += 4) ready.push(...await Promise.all(chosen.slice(index, index + 4).map(file => smallEnough(file, Math.min(share, 700_000)))));
  if (ready.reduce((sum, file) => sum + file.size, 0) > MAX_SEND_BYTES) {
    throw new Error('These files are too large to send together. Send fewer or smaller files.');
  }
  return Promise.all(ready.map(async file => ({ url: await asDataUrl(file), mimeType: file.type || undefined, name: file.name })));
}
