import type { ChatMessage } from '@/context/TerminalChatContext';
import { replyStillRunning } from './chatRunControl';
import { CARRY_ON } from './computer/checkpoint';

/**
 * A message whose answer was cut off before anything was done for it: the page closed, or the line broke, while it was still
 * being decided who does the work. It is sent again by itself, so the person finds the answer and not a request to ask twice.
 */
export interface Unanswered { question: ChatMessage; /** The empty reply that waited for it. */ replyId?: string; /** The chat without both. */ rest: ChatMessage[] }

/** Older than this, the person has moved on, and work starting by itself would surprise them. */
const RECENT_MS = 24 * 3_600_000;

export function unanswered(messages: readonly ChatMessage[], now = Date.now()): Unanswered | undefined {
  const last = messages[messages.length - 1];
  const reply = last?.role === 'assistant' ? last : undefined;
  if (reply && (reply.content?.trim() || reply.featureOutput || reply.stopped || reply.stoppedRunId || reply.replyState === 'failed' || reply.capacityUnavailable
    || replyStillRunning(reply, now) || (reply as { buildNote?: unknown }).buildNote
    // Steps on the person's computer are carried on from where they ended, by the saved task itself.
    || reply.executionActivity?.some((step) => /computer-step|browser-step/.test(step.id)))) return undefined;
  const question = reply ? messages[messages.length - 2] : last;
  if (question?.role !== 'user' || !question.content?.trim() || question.content === CARRY_ON) return undefined;
  // Added to work that was running: that work answers it. Sent again, it would be done and paid for twice.
  if (question.joinedRun) return undefined;
  // Attached files are not kept with the message, so sending the words alone would answer something else.
  if (question.attachedFiles?.length || now - (question.createdAt ?? 0) > RECENT_MS) return undefined;
  return { question, ...(reply ? { replyId: reply.id } : {}), rest: messages.slice(0, reply ? -2 : -1) };
}

const LOCK = 'xroga-turn:';
/** Held for as long as this page works on a message, so that another tab with the same chat does not send it a second time. */
export function holdTurn(messageId: string): () => void {
  let release: () => void = () => undefined;
  const over = new Promise<void>((done) => { release = done; });
  void globalThis.navigator?.locks?.request(LOCK + messageId, () => over).catch(() => undefined);
  return release;
}
/**
 * Whether this page may send the message again: no other tab works on it, and it was not already sent again twice. One that
 * ends without an answer every time is then said to have failed, instead of being paid for without end.
 */
export async function claimTurn(chat: string, question: ChatMessage, store: Pick<Storage, 'getItem' | 'setItem'> = localStorage, locks: LockManager | undefined = globalThis.navigator?.locks): Promise<'yes' | 'busy' | 'spent'> {
  if (!locks) return 'spent';
  return locks.request(LOCK + question.id, { ifAvailable: true }, (lock) => {
    if (!lock) return 'busy' as const;
    const key = `xroga-carry-on:${chat}`;
    let past: { text?: string; tries?: number; id?: string } = {};
    try { past = JSON.parse(store.getItem(key) ?? '{}') as typeof past; } catch { /* an unreadable note counts as none */ }
    if (past.id === question.id) return 'busy' as const;
    const tries = past.text === question.content.slice(0, 500) ? past.tries ?? 1 : 0;
    if (tries >= 2) return 'spent' as const;
    try { store.setItem(key, JSON.stringify({ id: question.id, text: question.content.slice(0, 500), tries: tries + 1 })); } catch { return 'spent' as const; }
    return 'yes' as const;
  });
}
