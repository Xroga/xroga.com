/**
 * A small copy of each picture and video frame sent with a message, so the chat can show which file went with which
 * words. Only the small copy is kept; the file itself is read for the answer and not stored.
 */
import { cardsFor, showCards, type AttachmentCard } from './video/cards';

const SIDE = 360;
/** More than this in one message would crowd the saved chat; the rest are listed by name. */
const MOST = 8;

/** A picture that was made smaller to send is renamed to .jpg, so names are matched without their ending. */
const stem = (name: string) => name.replace(/\.\w+$/, '').toLowerCase();

async function drawn(source: CanvasImageSource, width: number, height: number): Promise<string | undefined> {
  const scale = Math.min(1, SIDE / Math.max(width, height, 1));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) return undefined;
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.7);
}

export async function smallCopy(file: File): Promise<string | undefined> {
  try {
    if (file.type.startsWith('image/')) {
      const bitmap = await createImageBitmap(file);
      try { return await drawn(bitmap, bitmap.width, bitmap.height); } finally { bitmap.close(); }
    }
    if (!file.type.startsWith('video/')) return undefined;
    const url = URL.createObjectURL(file);
    try {
      const video = document.createElement('video');
      video.muted = true;
      video.preload = 'auto';
      await new Promise<void>((resolve, reject) => {
        const late = setTimeout(() => reject(new Error('no frame')), 4000);
        video.onloadeddata = () => { clearTimeout(late); resolve(); };
        video.onerror = () => { clearTimeout(late); reject(new Error('no frame')); };
        video.src = url;
      });
      return await drawn(video, video.videoWidth, video.videoHeight);
    } finally { URL.revokeObjectURL(url); }
  } catch {
    // A format this browser cannot draw keeps its name and icon.
    return undefined;
  }
}

/** Puts the small copies on the cards of the message that carries these attachments. */
export async function showSentPreviews(
  attachments: ReadonlyArray<{ name?: string; mimeType?: string }>,
  files: ReadonlyArray<File>,
  copy: (file: File) => Promise<string | undefined> = smallCopy,
): Promise<void> {
  const seen = files.filter(file => /^(image|video)\//.test(file.type)).slice(0, MOST);
  if (!seen.length) return;
  const copies = new Map<string, string>();
  for (const file of seen) {
    const made = await copy(file);
    if (made) copies.set(stem(file.name), made);
  }
  for (const attachment of attachments) {
    const cards: AttachmentCard[] = cardsFor(attachment) ?? [{ name: attachment.name || 'Attachment', type: attachment.mimeType || '' }];
    showCards(attachment, cards.map(card => {
      const thumbnail = card.thumbnail ?? copies.get(stem(card.name));
      return thumbnail ? { ...card, thumbnail } : card;
    }));
  }
}
