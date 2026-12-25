/**
 * What happens to an answer that is still being written when the person leaves its chat.
 *
 * Leaving (switching chat, opening a new one, closing the tab) only lets go of this browser's connection: the server run
 * is not tied to that connection any more, finishes the answer and stores it on the saved message. Stopping is different
 * and explicit: it tells the server to cancel that run before the connection is closed.
 */

/** Minutes a saved "running" reply is still believed to be running. */
export const RUNNING_REPLY_MINUTES = 10;

/** Why the connection was let go: the chat was left, nothing was stopped. */
export const LEFT = new DOMException('The chat was left.', 'AbortError');

/** Let go of the connection only. The server keeps working and stores the reply; nothing is cancelled. */
export function leaveRun(controller: AbortController | null | undefined): void {
  controller?.abort(LEFT);
}

/** The person pressed Stop (or replaced the question): cancel the server run, then close the connection. */
export function stopRun(
  controller: AbortController | null | undefined,
  assistantMessageId: string | undefined,
  cancel: (assistantMessageId: string) => Promise<unknown>,
): void {
  if (assistantMessageId) void Promise.resolve().then(() => cancel(assistantMessageId)).catch(() => undefined);
  controller?.abort();
}

/** The connection ended before the reply did. A refusal by the server, or a Stop, is not a lost connection. */
export function connectionLost(error: unknown): boolean {
  if (error instanceof DOMException && error.name === 'AbortError') return false;
  if (error instanceof TypeError) return true;
  const { status, data } = (error ?? {}) as { status?: unknown; data?: { code?: unknown } };
  // A 502 with a code is the server saying what went wrong, not a cut line.
  return status === 0 || ((status === 502 || status === 504) && !data?.code);
}

/** The line itself broke, so the same work can be tried again later. A fault in the page is a TypeError too and would only come back. */
export function lineBroke(error: unknown): boolean {
  if (globalThis.navigator?.onLine === false) return true;
  if (error instanceof TypeError) return /fetch|network|load failed|connection|terminated|input stream/i.test(error.message);
  return connectionLost(error);
}

/**
 * After a lost connection: is the server still writing this reply? Asked again for a few seconds while the network comes
 * back. Null when the server could not be reached at all.
 */
export async function serverStillWriting(ask: () => Promise<{ running: boolean }>, signal: AbortSignal, waits = [0, 700, 1500, 3000]): Promise<boolean | null> {
  for (const wait of waits) {
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    if (signal.aborted) return null;
    const said = await ask().catch(() => null);
    if (said) return said.running === true;
  }
  return null;
}

/** Thrown in place of a lost connection when the server goes on with the reply: the page waits for it instead of asking twice. */
export class ReplyStillComing extends Error {}

export type SavedReply = { role: string; content?: string; replyState?: 'running' | 'failed'; replyError?: string; createdAt?: number };

/**
 * For every save: words that are still being written are not saved as the reply. Once saved they counted as the finished
 * answer, and the server then did not store the whole one.
 */
export function withoutDrafts<T extends { draft?: boolean; content?: string }>(messages: T[]): T[] {
  return messages.some((message) => message.draft)
    ? messages.map((message) => (message.draft ? { ...message, content: '', draft: undefined } : message)) : messages;
}

/** True when a saved assistant message is a reply the server may still be writing. */
export function replyStillRunning(message: SavedReply, now = Date.now()): boolean {
  return message.role === 'assistant' && message.replyState === 'running' && !message.content?.trim()
    && now - (message.createdAt ?? 0) < RUNNING_REPLY_MINUTES * 60_000;
}

/**
 * What an assistant message with no words says about itself, from what is actually known: still running, or failed with
 * the real reason. Null when nothing is known, so the caller shows its own wording.
 */
export function unfinishedReplyText(message: SavedReply, now = Date.now()): string | null {
  if (message.role !== 'assistant' || message.content?.trim()) return null;
  if (message.replyState === 'failed') {
    const reason = message.replyError?.trim();
    return reason ? `This reply could not be finished: ${reason}` : 'This reply could not be finished. Send the question again.';
  }
  if (message.replyState !== 'running') return null;
  return replyStillRunning(message, now)
    ? 'Still working on this reply. It will appear here when it is ready.'
    : 'This reply did not finish. Send the question again.';
}

type Row = Record<string, unknown>;
const row = (value: unknown): Row | null => value && typeof value === 'object' && !Array.isArray(value) ? value as Row : null;
const hasWords = (message: Row | null) => typeof message?.content === 'string' && message.content.trim().length > 0;

/** True when a saved conversation still holds an assistant message without words (so a stored copy may be newer). */
export function hasUnfinishedAssistant(messages: unknown[]): boolean {
  return messages.some((item) => { const message = row(item); return message?.role === 'assistant' && !hasWords(message); });
}

/**
 * The browser's own autosave may carry an empty copy of a reply the server has since finished. Matching by message id,
 * the stored finished copy wins over an empty one; everything else stays as the browser has it.
 */
export function keepFinishedReplies<T>(incoming: T[], stored: unknown): T[] {
  if (!Array.isArray(stored)) return incoming;
  const finished = new Map<string, T>();
  for (const item of stored) {
    const message = row(item);
    if (message && message.role === 'assistant' && typeof message.id === 'string' && hasWords(message)) finished.set(message.id, item as T);
  }
  if (!finished.size) return incoming;
  return incoming.map((item) => {
    const message = row(item);
    if (!message || message.role !== 'assistant' || typeof message.id !== 'string' || hasWords(message)) return item;
    return finished.get(message.id) ?? item;
  });
}
