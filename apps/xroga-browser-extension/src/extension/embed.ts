// The extension side of text embeddings: the work is done in the offscreen document (src/extension/embed-render.ts).
import { ensureOffscreen, offscreenBusy } from './downloads';

export async function embedOnDevice(texts: string[]): Promise<string[]> {
  if (!texts.length) return [];
  offscreenBusy(1);
  try {
    await ensureOffscreen();
    const answer = (await chrome.runtime.sendMessage({ target: 'offscreen', type: 'embed', texts })) as ({ ok: true; vectors: string[] } | { ok: false; error: string }) | undefined;
    if (!answer) throw new Error('the meaning model did not answer');
    if (!answer.ok) throw new Error(answer.error);
    return answer.vectors;
  } finally {
    offscreenBusy(-1);
  }
}
