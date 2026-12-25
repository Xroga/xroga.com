/**
 * The picture addresses the server itself offered for this reader's answers. They arrive in a separate field of the
 * reply, never inside answer text, so nothing the model writes (or a web page tells it to write) can make the browser
 * load an address. An address that is not on this list is not shown.
 */
import type { AnswerBlock } from './answerBlocks';

const KEY = 'xroga_offered_pictures';
const KEPT = 1200;
let offered: Set<string> | undefined;

function list(): Set<string> {
  if (!offered) {
    offered = new Set();
    try {
      const saved: unknown = JSON.parse(globalThis.localStorage?.getItem(KEY) ?? '[]');
      if (Array.isArray(saved)) for (const url of saved) if (typeof url === 'string') offered.add(url);
    } catch { /* Without saved storage, pictures show for this visit only. */ }
  }
  return offered;
}

/** Call only with the reply's own picture field. */
export function rememberPictures(urls: unknown): void {
  if (!Array.isArray(urls)) return;
  const known = list();
  let added = false;
  for (const url of urls.slice(0, 120)) if (typeof url === 'string' && url.startsWith('https://')) { if (!known.delete(url)) added = true; known.add(url); }
  // Only something new is saved. Every save wakes the other open tabs; two answers drawn in turn used to save the same
  // addresses in two orders, and two open tabs answered each other's saves without end until both froze (2026-12-25).
  if (!added) return;
  offered = new Set([...known].slice(-KEPT));
  try { globalThis.localStorage?.setItem(KEY, JSON.stringify([...offered])); } catch { /* Storage may be full or blocked. */ }
}

/** The addresses of a saved or fresh answer, kept with that message so a reload or another browser shows them again. */
export const savedPictures = (urls: unknown): string[] | undefined => {
  const kept = Array.isArray(urls) ? urls.filter((url): url is string => typeof url === 'string' && url.startsWith('https://') && url.length <= 2_000).slice(0, 120) : [];
  return kept.length ? kept : undefined;
};

const allowedLists = new WeakSet<readonly string[]>();

/** Every way a chat comes back (reload, switching chats, another device) draws it here first; each list is read once. */
export function allowSaved(urls: readonly string[] | undefined): void {
  if (!urls || allowedLists.has(urls)) return;
  allowedLists.add(urls);
  rememberPictures(urls);
}

/** A link written inside an answer opens only when the server offered that exact address. */
export const offeredLink = (url: string): string | null => url.startsWith('https://') && list().has(url) ? url : null;

export function offeredOnly(block: AnswerBlock | undefined): AnswerBlock | undefined {
  if (block?.kind === 'pictures') {
    const items = block.items.filter(item => list().has(item.url));
    return items.length ? { ...block, items } : undefined;
  }
  if (block?.kind === 'cards') return { ...block, cards: block.cards.map(card => ({ ...card,
    picture: card.picture && list().has(card.picture) ? card.picture : undefined,
    // A link is followed only when the server offered it, so answer text alone cannot send the reader anywhere.
    action: card.action && list().has(card.action.url) ? card.action : undefined })) };
  if (block?.kind === 'places') return { ...block, items: block.items.map(item => item.picture && !list().has(item.picture) ? { ...item, picture: undefined } : item) };
  return block;
}
