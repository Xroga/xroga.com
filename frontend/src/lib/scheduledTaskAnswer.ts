/**
 * A message that sets up, lists or removes a scheduled task (a reminder, a repeated check, an alert). The planner decides
 * this (goalContract.scheduledTask); the server reads the message in the person's local time, carries it out and answers.
 * Nothing here reads the person's words.
 */
import type { Phase1ChatResult } from './api';

type Fetch = <T>(path: string, init?: RequestInit) => Promise<T>;

export async function answerScheduledTask(message: string, history: readonly string[], fetcher: Fetch, signal?: AbortSignal): Promise<Phase1ChatResult> {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const result = await fetcher<{ reply?: string }>('/api/phase1/scheduled-tasks/chat', {
    method: 'POST', signal, body: JSON.stringify({ message, history, reader: { timeZone } }),
  });
  if (!result.reply?.trim()) throw new Error('The scheduled task had no reply.');
  return { response: result.reply, intent: 'scheduled_task' } as Phase1ChatResult;
}
