/** Makes the media a build asks for with the Workspace's own engine, on the person's device. Loaded only when an app uses it. */
import { videoSession, makeFiles } from '@/lib/video/workspace';
import { madeFile } from '@/lib/video/made';
import { keptPicture } from '@/lib/video/pictures';
import { readVideoRequests } from '@/lib/video/requests';
import { MOST_PIECES, PIECE, type AssetWish, type MadeAsset } from './assets';

/** A picture small enough to be one file of the app, as sharp as that allows. */
const PICTURE_BYTES = Math.floor(PIECE / 4) * 3;
async function pictureFor(file: File): Promise<MadeAsset> {
  if (file.type === 'image/svg+xml' && file.size <= PICTURE_BYTES) return { bytes: new Uint8Array(await file.arrayBuffer()), type: file.type, name: file.name };
  const bitmap = await createImageBitmap(file);
  try {
    for (const side of [1920, 1600, 1280, 1024, 800]) {
      const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height)), canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d')!;
      context.imageSmoothingQuality = 'high';
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      // A large picture pressed harder stays sharper than a smaller one shown at the same size.
      for (const quality of side === 1920 ? [0.86, 0.76, 0.66] : [0.86, 0.76]) {
        const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', quality));
        // A browser that writes no WebP gives a PNG, which keeps see-through parts but is larger.
        if (blob && blob.size <= PICTURE_BYTES) return { bytes: new Uint8Array(await blob.arrayBuffer()), type: blob.type, name: file.name, width: canvas.width, height: canvas.height };
      }
    }
  } finally { bitmap.close(); }
  throw new Error('it could not be made small enough for the app');
}

/** A PNG or WebP that moves says so in the piece right after its size; drawn again it would stand still. */
export const moves = async (file: File) => file.type === 'image/gif' || (file.type === 'image/webp' && await file.slice(30, 34).text() === 'ANIM') || (file.type === 'image/png' && await file.slice(37, 41).text() === 'acTL');

export async function makeAssets(wishes: AssetWish[], signal?: AbortSignal, onMaking?: (name: string) => void): Promise<Map<string, MadeAsset | string>> {
  const out = new Map<string, MadeAsset | string>(), room = PIECE * MOST_PIECES / 4 * 3;
  const fit = async (file: File, facts: { width?: number; height?: number; seconds?: number }): Promise<MadeAsset> => {
    if (file.type === 'application/zip') throw new Error('an app takes one file per entry, so ask for each picture as its own entry');
    if (file.type.startsWith('image/') && !await moves(file)) return pictureFor(file);
    if (file.size > room) throw new Error(`it is ${(file.size / 1e6).toFixed(1)} MB and an app takes up to ${(room / 1e6).toFixed(1)} MB for one file; make it smaller or shorter`);
    return { bytes: new Uint8Array(await file.arrayBuffer()), type: file.type || 'application/octet-stream', name: file.name, ...facts };
  };
  const requests: Record<string, unknown>[] = [], waiting: AssetWish[] = [];
  for (const wish of wishes) {
    // A file taken as it is needs no tool.
    let request = wish.request;
    if (request.tool === undefined) {
      const id = String(request.from ?? request.video ?? request.picture ?? '').toUpperCase(), file = videoSession.find(id)?.file ?? keptPicture(id);
      if (!file) { out.set(wish.key, id ? `${id} is no longer open in this page, so it has to be attached again` : 'the entry names no "tool" and no file with "from"'); continue; }
      if (file.type.startsWith('image/') || file.size <= room) {
        try { out.set(wish.key, await fit(file, {})); } catch (error) { out.set(wish.key, error instanceof Error ? error.message : 'the file could not be read'); }
        continue;
      }
      request = file.type.startsWith('audio/') ? { tool: 'edit', name: wish.name, format: 'm4a', parts: [{ video: id }] } : { tool: 'edit', name: wish.name, parts: [{ video: id }], size: (videoSession.find(id)?.index?.width ?? 16) >= (videoSession.find(id)?.index?.height ?? 9) ? [854, 480] : [480, 854] };
    }
    requests.push({ ...request, name: wish.name }); waiting.push(wish);
  }
  for (const [i, request] of requests.entries()) {
    const { edits, refused } = readVideoRequests('```xroga-video\n' + JSON.stringify({ requests: [request] }) + '\n```');
    const live = edits[0]?.tool === 'camera';
    if (!edits.length || live) { out.set(waiting[i]!.key, live ? 'watching a camera makes no file for an app; ask for it in the chat, or write it into the app with getUserMedia' : refused[0] ?? 'the entry is not a request that makes a file'); requests[i] = {}; }
  }
  const edits = requests.map((request) => request.tool === undefined ? [] : readVideoRequests('```xroga-video\n' + JSON.stringify({ requests: [request] }) + '\n```').edits.slice(0, 1));
  if (!edits.some((one) => one.length)) return out;
  // Together, so that a later one can use a file made before it.
  const { files, failed } = await makeFiles(edits.flat(), (text) => onMaking?.(text), signal, room);
  for (const [i, wish] of waiting.entries()) {
    const edit = edits[i]![0];
    if (!edit) continue;
    const name = (edit.name || wish.name).toLowerCase(), stem = name.replace(/\.\w+$/, '');
    const card = files.find((one) => one.name.toLowerCase() === name) ?? files.find((one) => one.name.toLowerCase().replace(/\.\w+$/, '') === stem), file = card && madeFile(card.id);
    if (!file) { out.set(wish.key, failed.find((one) => one.toLowerCase().startsWith(name))?.slice(name.length + 2) ?? failed[0] ?? 'nothing came back'); continue; }
    try { out.set(wish.key, await fit(file, { width: card.width, height: card.height, seconds: card.seconds })); } catch (error) { out.set(wish.key, error instanceof Error ? error.message : 'the file could not be read'); }
  }
  return out;
}
