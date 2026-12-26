import type { ChatMessage } from '@/context/TerminalChatContext';
import { unanswered } from './carryOnUnanswered';
import { replyStillRunning } from './chatRunControl';

export const CUT_OFF = 'the page was closed before it was done. Send the message again to get it.';

/**
 * A chat opened again whose last message has no answer. Where Xroga can go on by itself it does, and nothing is written into the
 * chat. Otherwise the reply is marked as not finished: a mark and never words, since words saved here counted as the answer
 * and kept the real one out.
 */
export function closeUnanswered(messages: ChatMessage[]): ChatMessage[] {
  const last = messages[messages.length - 1];
  if (!last || unanswered(messages)) return messages;
  if (last.role === 'user') {
    return [...messages, { id: `${last.id}-stopped`, role: 'assistant', content: '', createdAt: last.createdAt, replyState: 'failed', replyError: CUT_OFF }];
  }
  // The server goes on with a reply after its chat was left: the page waits for it instead of calling it stopped.
  if (replyStillRunning(last) || last.replyState === 'failed') return messages;
  if (last.content?.trim() || last.featureOutput || last.executionActivity?.some((step) => /computer-step|browser-step/.test(step.id)) || (last as { buildNote?: unknown }).buildNote) return messages;
  return [...messages.slice(0, -1), { ...last, replyState: 'failed', replyError: CUT_OFF }];
}
