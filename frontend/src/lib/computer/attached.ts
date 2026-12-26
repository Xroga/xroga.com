/**
 * What the person attached to the message, for the computer agent: pictures it looks at, text it reads, and the files
 * themselves, which it can put on the computer so that a program there can use them.
 */
import type { ChatAttachment } from '../api';
import type { ToolAnswer } from './agent';
import { CHUNK_BYTES, toBase64 } from './saveBuild';

export interface AttachedFile { name: string; picture?: string; text?: string }
/** The attachments of the chat and, for a video, the file it was read from: only its frames travel with the message. */
export interface Attached { files: readonly ChatAttachment[]; originals?: readonly File[] }

/** All pictures of one step together, as text: they travel with every step, so they stay well inside one request. */
const PICTURES_CHARS = 3_000_000;
const TEXT_CHARS = 200_000;

/** The site's security policy lets the page fetch neither data: nor blob: addresses, so an attachment (always a data: address) is decoded here. */
const toBlob = async (file: ChatAttachment): Promise<Blob> => {
  const parts = /^data:([^,]*?)(;base64)?,([\s\S]*)$/i.exec(file.url);
  if (!parts) return (await fetch(file.url)).blob();
  const [, type, base64, body] = parts;
  return new Blob([base64 ? Uint8Array.from(atob(body!), letter => letter.charCodeAt(0)) : decodeURIComponent(body!)], { type });
};
const isText = (type: string) => /^text\/|json|csv|xml|svg/i.test(type);
const nameOf = (file: ChatAttachment, at: number) => (file.name?.trim() || `attachment-${at + 1}.${(file.mimeType ?? '').split('/')[1]?.replace(/\W.*$/, '') || 'bin'}`).slice(0, 200);
const typeOf = (file: ChatAttachment) => file.mimeType || /^data:([^;,]+)/.exec(file.url)?.[1] || '';

type Shrink = (file: File, maxBytes: number) => Promise<File>;
const inBrowser: Shrink = async (file, maxBytes) => (await import('../chatUploads')).smallEnough(file, maxBytes);

/** What travels to the model with each step. A file that is neither a picture nor text is only named: it is read on the computer. */
export async function describeAttached(attached: Attached | undefined, shrink: Shrink = inBrowser): Promise<AttachedFile[] | undefined> {
  if (!attached?.files.length) return undefined;
  const pictures = attached.files.filter(file => /^image\/(?!svg)/i.test(typeOf(file))).length;
  const share = Math.floor(PICTURES_CHARS / Math.max(1, pictures));
  let letters = TEXT_CHARS;
  const described: AttachedFile[] = [];
  for (const [at, file] of attached.files.entries()) {
    const name = nameOf(file, at), type = typeOf(file);
    // One file that cannot be opened never hides the others.
    try {
      if (/^image\/(?!svg)/i.test(type)) {
        const blob = await toBlob(file);
        const small = await shrink(new File([blob], name, { type }), Math.min(350_000, Math.floor(share * 0.74))).catch(() => undefined);
        const url = small && `data:${small.type};base64,${await toBase64(small)}`;
        described.push(url && url.length <= share ? { name, picture: url } : { name });
      } else if (isText(type) && letters > 0) {
        const text = (await (await toBlob(file)).text()).slice(0, letters);
        letters -= text.length;
        described.push({ name, ...(text ? { text } : {}) });
      } else described.push({ name });
    } catch (error) {
      console.warn('[attached] could not be read', type, error instanceof Error ? error.message : '');
      described.push({ name });
    }
  }
  for (const file of attached.originals ?? []) described.push({ name: file.name.slice(0, 200) });
  return described.slice(0, 25);
}

/** Puts one attached file on the computer. Without a place it goes to a folder of its own, so nothing there is replaced. */
export async function saveAttached(attached: Attached | undefined, args: Record<string, unknown>, approved: boolean, call: (tool: string, args: Record<string, unknown>, approved: boolean) => Promise<ToolAnswer>): Promise<ToolAnswer> {
  const all = [...(attached?.files ?? []).map((file, at) => ({ name: nameOf(file, at), blob: () => toBlob(file) })),
    ...(attached?.originals ?? []).map(file => ({ name: file.name, blob: async () => file as Blob }))];
  if (!all.length) return { ok: false, error: 'Nothing is attached in this chat.' };
  const wanted = String(args.name ?? '').trim();
  const found = all.find(file => file.name === wanted) ?? all.find(file => file.name.toLowerCase() === wanted.toLowerCase()) ?? (all.length === 1 ? all[0] : undefined);
  if (!found) return { ok: false, error: `No attached file is called "${wanted}". Attached: ${all.map(file => file.name).join(', ')}` };
  const safeName = found.name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-');
  const to = String(args.to ?? '').trim();
  const path = !to ? `~/Downloads/Xroga/${safeName}` : /[\\/]$/.test(to) || !/\.[^\\/.]+$/.test(to) ? `${to.replace(/[\\/]+$/, '')}/${safeName}` : to;
  const blob = await found.blob();
  let wrote: ToolAnswer = { ok: false, error: 'The file is empty.' };
  for (let at = 0; at < blob.size; at += CHUNK_BYTES) {
    wrote = await call('write', { path, base64: await toBase64(blob.slice(at, at + CHUNK_BYTES)), ...(at ? { append: true } : {}) }, approved);
    if (!wrote.ok) return wrote;
  }
  return wrote;
}
