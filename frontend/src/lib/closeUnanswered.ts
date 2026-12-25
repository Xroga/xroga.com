import type { ChatMessage } from '@/context/TerminalChatContext';
import { replyStillRunning } from './chatRunControl';

export const STOPPED_NOTE = 'This answer stopped when you left the chat. Send the message again to get it.';

/** Said when the server no longer writes a reply and none was kept. */
export const LOST_REPLY = 'the connection to it ended. Send the message again to get it.';

/** The question whose reply was lost, when it can simply be asked again: nothing was done for it yet, and no file went with it. */
export function lostQuestion(messages: readonly ChatMessage[], now = Date.now()): { prompt: string; before: number } | undefined {
  const reply = messages[messages.length - 1], asked = messages[messages.length - 2];
  if (!reply || reply.role !== 'assistant' || asked?.role !== 'user' || !asked.content?.trim()) return;
  if (reply.content !== STOPPED_NOTE && reply.replyError !== LOST_REPLY) return;
  if (asked.attachedFiles?.length || reply.executionActivity?.some((step) => step.status === 'complete' && !step.note)) return;
  // A question of this minute may still be on its way in another tab or device, and one of last week is no longer waited for.
  const age = now - (asked.createdAt ?? 0);
  return age > 60_000 && age < 86_400_000 ? { prompt: asked.content, before: messages.length - 2 } : undefined;
}

/** Leaving a chat stops the reply being written in it. On return it says so, where there was only an empty space. */
export function closeUnanswered(messages: ChatMessage[]): ChatMessage[] {
  const last = messages[messages.length - 1];
  if (!last) return messages;
  if (last.role === 'user') {
    return [...messages, { id: `${last.id}-stopped`, role: 'assistant', content: STOPPED_NOTE, createdAt: last.createdAt }];
  }
  // The server goes on with a reply after its chat was left: the page waits for it instead of calling it stopped.
  if (replyStillRunning(last)) return messages;
  if (last.content?.trim() || last.featureOutput || (last as { buildNote?: unknown }).buildNote) return messages;
  return [...messages.slice(0, -1), { ...last, content: STOPPED_NOTE }];
}
