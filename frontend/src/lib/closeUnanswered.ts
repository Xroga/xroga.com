import type { ChatMessage } from '@/context/TerminalChatContext';
import { replyStillRunning } from './chatRunControl';

export const STOPPED_NOTE = 'This answer stopped when you left the chat. Send the message again to get it.';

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
