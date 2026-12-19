/**
 * What happens to an answer that is still being written when the person leaves its chat.
 *
 * Leaving (switching chat, opening a new one, closing the tab) only lets go of this browser's connection: the server run
 * is not tied to that connection any more, finishes the answer and stores it on the saved message. Stopping is different
 * and explicit: it tells the server to cancel that run before the connection is closed.
 */

/** Minutes a saved "running" reply is still believed to be running. */
export const RUNNING_REPLY_MINUTES = 10;

/** Let go of the connection only. The server keeps working and stores the reply; nothing is cancelled. */
export function leaveRun(controller: AbortController | null | undefined): void {
  controller?.abort();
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

export type SavedReply = { role: string; content?: string; replyState?: 'running' | 'failed'; replyError?: string; createdAt?: number };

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
