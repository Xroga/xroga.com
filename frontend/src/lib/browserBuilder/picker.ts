/**
 * Saves the preview as a PDF or a picture. The script runs inside the sealed preview and only reports to the page that opened it.
 */
import { PICTURE_JS } from './pointer';
import { DOWNLOAD_BRIDGE } from './previewDownload';

/** Lets the panel ask the preview for a PDF (the browser's print) or a picture of the whole page. */
export const SAVER = '<script>(function(){function send(m){m.xrogaSaved=1;parent.postMessage(m,"*")}' + PICTURE_JS.replace(/\n/g, ' ') + 'addEventListener("message",function(e){if(e.source!==parent||!e.data)return;if(e.data.xrogaImage===1)picture();if(e.data.xrogaPrint===1)print()})})();' + DOWNLOAD_BRIDGE + '</scr' + 'ipt>';

/** A page with the save script added; it does nothing until the panel asks for a PDF or a picture. */
export function withSaver(document: string): string {
  const end = document.lastIndexOf('</body>');
  return end < 0 ? document + SAVER : document.slice(0, end) + SAVER + document.slice(end);
}

/** A picture of the page, from a message the preview sent after the panel asked for one. */
export function savedPicture(data: unknown): { image?: string; failed?: true } | undefined {
  const message = data as { xrogaSaved?: unknown; image?: unknown; imageFailed?: unknown } | null;
  if (!message || message.xrogaSaved !== 1) return;
  if (typeof message.image === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(message.image)) return { image: message.image };
  return message.imageFailed ? { failed: true } : undefined;
}
