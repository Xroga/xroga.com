/** The date and time shown with a command and with how its work ended, in the reader’s own language and clock. */
export const when = (at: number): string => new Date(at).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });

export interface Stamped { role: string; createdAt?: number; finishedAt?: number; stopped?: boolean; buildStopped?: boolean; replyState?: 'running' | 'failed' }

/** What is written under a message. Chats saved before times were kept show nothing rather than a guess. */
export function messageStamp(message: Stamped, working = false): string | undefined {
  if (message.role === 'user') return message.createdAt ? `Sent ${when(message.createdAt)}` : undefined;
  if (working || message.replyState === 'running') return message.createdAt ? `Started ${when(message.createdAt)}, still working` : undefined;
  if (message.stopped || message.buildStopped || message.replyState === 'failed') return message.createdAt ? `Not completed (started ${when(message.createdAt)})` : undefined;
  return message.finishedAt ? `Completed ${when(message.finishedAt)}` : undefined;
}

export function buildStamp(session: { status: string; finishedAt?: number; check?: { failures?: unknown[] } }): string | undefined {
  if (!session.finishedAt) return undefined;
  const at = when(session.finishedAt);
  if (session.status === 'done') return session.check?.failures?.length ? `Finished with problems left ${at}` : `Completed ${at}`;
  if (session.status === 'cancelled') return `Not completed: stopped ${at}`;
  if (session.status === 'needs_reader') return `Not completed: waiting for your answer since ${at}`;
  return undefined;
}
