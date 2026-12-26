/**
 * A message that sets up, lists or removes a scheduled task (a reminder, a repeated check, an alert). The planner decides
 * this (goalContract.scheduledTask); the server reads the message in the person's local time, carries it out and answers.
 * Nothing here reads the person's words.
 */
import type { Phase1ChatResult } from './api';

type Fetch = <T>(path: string, init?: RequestInit) => Promise<T>;

/** Never handed to the ordinary answer when it fails: that would promise a reminder nobody saved. */
export async function answerScheduledTask(message: string, history: readonly string[], fetcher: Fetch, signal?: AbortSignal): Promise<Phase1ChatResult> {
  const say = (response: string) => ({ response, intent: 'scheduled_task' }) as Phase1ChatResult;
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  try {
    const result = await fetcher<{ reply?: string }>('/api/phase1/scheduled-tasks/chat', {
      method: 'POST', signal, body: JSON.stringify({ message, history, reader: { timeZone } }),
    });
    if (result.reply?.trim()) return say(result.reply);
  } catch (error) {
    if (signal?.aborted) throw error;
    const status = (error as { status?: unknown } | null)?.status;
    if (status === 401) return say('Sign in first, so Xroga knows whom to tell. Nothing was scheduled.');
    if (status === 402) return say('Your plan has run out of actions, so nothing was scheduled.');
  }
  return say('I could not confirm that this went through. Ask me “what is scheduled?” to see what is saved, or send it again.');
}

export const PRIVATE_CHAT_CANNOT_SCHEDULE = 'This is a private chat, which saves nothing, so nothing was scheduled. Send it in a normal chat and I will set it up.';
