/**
 * A small copy of each picture and video frame sent with a message, so the chat can show which file went with which
 * words. Only the small copy is kept; the file itself is read for the answer and not stored.
 */
import { cardsFor, showCards, type AttachmentCard } from './video/cards';

const SIDE = 360;
/** Every picture gets one. Many in one message are drawn smaller, so the saved chat does not grow with their number. */
const FEW = 8, SMALL_SIDE = 180;

/** A picture that was made smaller to send is renamed to .jpg, so names are matched without their ending. */
const stem = (name: string) => name.replace(/\.\w+$/, '').toLowerCase();

async function drawn(source: CanvasImageSource, width: number, height: number, side: number): Promise<string | undefined> {
  const scale = Math.min(1, side / Math.max(width, height, 1));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * scale));
  canvas.height = Math.max(1, Math.round(height * scale));
  const context = canvas.getContext('2d');
  if (!context) return undefined;
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.7);
}

export async function smallCopy(file: File, side = SIDE): Promise<string | undefined> {
  try {
    if (file.type.startsWith('image/')) {
      const bitmap = await createImageBitmap(file);
      try { return await drawn(bitmap, bitmap.width, bitmap.height, side); } finally { bitmap.close(); }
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
      return await drawn(video, video.videoWidth, video.videoHeight, side);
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
  copy: (file: File, side?: number) => Promise<string | undefined> = smallCopy,
): Promise<void> {
  const seen = files.filter(file => /^(image|video)\//.test(file.type));
  if (!seen.length) return;
  const copies = new Map<string, string>();
  const side = seen.length > FEW ? SMALL_SIDE : SIDE;
  // A few at a time: one slow video no longer holds back the pictures after it, and many large ones are not all open at once.
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(4, seen.length) }, async () => {
    while (next < seen.length) { const file = seen[next++]!, made = await copy(file, side); if (made) copies.set(stem(file.name), made); }
  }));
  for (const attachment of attachments) {
    const cards: AttachmentCard[] = cardsFor(attachment) ?? [{ name: attachment.name || 'Attachment', type: attachment.mimeType || '' }];
    showCards(attachment, cards.map(card => {
      const thumbnail = card.thumbnail ?? copies.get(stem(card.name));
      return thumbnail ? { ...card, thumbnail } : card;
    }));
  }
}
