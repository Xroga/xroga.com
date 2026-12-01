// Text recognition on the device: a picture goes to the offscreen document, where the vendored Tesseract engine reads it (public/ocr, Apache-2.0). Nothing leaves the browser.
import { ensureOffscreen, offscreenBusy } from './downloads';
import { bestRead, readIsUsable } from '@src/agent/ocr-quality';
import type { OcrResult } from '@src/agent/ocr-format';

/**
 * Reads a picture. A read that is empty, or whose lines are all too unsure to use (a worker that is worn out or has only just started returns junk with low confidence), is tried again:
 * once as it is, then on a new worker with the picture drawn two and a half times as large (boxes come back in the original pixels). The best of the reads is returned, so a picture
 * with no text at all costs the extra reads and is still empty.
 */
export async function recognizeImage(base64: string, mimeType: string, lang = 'eng'): Promise<OcrResult> {
  const first = await recognizeOnce(base64, mimeType, lang);
  if (readIsUsable(first)) return first;
  await new Promise(resolve => setTimeout(resolve, 400));
  const second = await recognizeOnce(base64, mimeType, lang, first.lines.length ? { fresh: true } : {});
  if (readIsUsable(second)) return bestRead([first, second]);
  const third = await recognizeOnce(base64, mimeType, lang, { fresh: true, scale: 2.5 });
  return bestRead([first, second, third]);
}

async function recognizeOnce(base64: string, mimeType: string, lang: string, options: { fresh?: boolean; scale?: number } = {}): Promise<OcrResult> {
  offscreenBusy(1);
  try {
    await ensureOffscreen();
    const answer = (await chrome.runtime.sendMessage({ target: 'offscreen', type: 'ocr', base64, mimeType, lang, ...options })) as ({ ok: true } & OcrResult) | { ok: false; error: string } | undefined;
    if (!answer) throw new Error('the text recognition engine did not answer');
    if (!answer.ok) throw new Error(answer.error);
    return { text: answer.text, lines: answer.lines };
  } finally {
    offscreenBusy(-1);
  }
}
