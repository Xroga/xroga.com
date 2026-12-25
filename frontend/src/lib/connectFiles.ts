/**
 * The files of a request that may stop to have an app connected first. The card that then goes on with the request knows
 * only its words, so the files wait here, in this page's memory alone, for that same request.
 */
import type { ChatAttachment } from './api';

const KEPT = 3;
const waiting = new Map<string, ChatAttachment[]>();
const key = (request: string) => request.trim();

export function keepFilesFor(request: string, files: readonly ChatAttachment[] | undefined): void {
  if (!files?.length) return;
  waiting.delete(key(request));
  waiting.set(key(request), [...files]);
  while (waiting.size > KEPT) waiting.delete(waiting.keys().next().value!);
}

export const filesFor = (request: string): ChatAttachment[] | undefined => waiting.get(key(request));
