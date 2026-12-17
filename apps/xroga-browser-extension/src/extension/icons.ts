// Icon detection on the device: a picture goes to the offscreen document, where OmniParser's small detector finds controls that carry no text (see src/agent/icon-detect.ts).
import { ensureOffscreen, offscreenBusy } from './downloads';
import type { IconHit } from '@src/agent/icon-detect';

/** The icons and small controls of a picture, as fractions of it. The first call downloads the 3 MB model (kept by the browser afterwards). */
export async function detectIcons(base64: string, mimeType: string): Promise<IconHit[]> {
  offscreenBusy(1);
  try {
    await ensureOffscreen();
    const answer = (await chrome.runtime.sendMessage({ target: 'offscreen', type: 'icons', base64, mimeType })) as { ok: true; icons: IconHit[] } | { ok: false; error: string } | undefined;
    if (!answer) throw new Error('the icon detector did not answer');
    if (!answer.ok) throw new Error(answer.error);
    return answer.icons;
  } finally {
    offscreenBusy(-1);
  }
}
