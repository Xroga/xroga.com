import type { XrogaActivityPresentation } from '../terminal/activityPresentation';

type Said = { role: string; content?: string | null; executionActivity?: ReadonlyArray<Pick<XrogaActivityPresentation, 'id' | 'kind' | 'change'>> | null };

/** The files changed and the commands run on the person's computer for one reply. Nothing, when it only used a website or words. */
function workIn(message: Said): { files: string[] } | undefined {
  const steps = (message.executionActivity ?? []).filter(row => row.id.includes('computer-step') && (row.change || row.kind === 'command'));
  return steps.length ? { files: [...new Set(steps.flatMap(row => row.change?.file ?? []))] } : undefined;
}

/** What an empty reply stands for in the conversation, so that the request it answered is not forgotten with it. */
export function stoppedWork(message: Said): string {
  return !message.content?.trim() && workIn(message) ? 'This work on their computer was stopped before it was finished.' : '';
}

/**
 * Tells whoever reads the next message first what was made on the person's own computer in this chat. A reply that was stopped
 * says nothing of it, and "fix this game" then went to the website builder, which had no game (live run 2026-12-24).
 */
export function computerWorkNote(messages: readonly Said[]): string | undefined {
  const lines: string[] = [];
  let request = '';
  for (const message of messages) {
    if (message.role === 'user') { request = message.content?.replace(/\s+/g, ' ').trim().slice(0, 200) ?? ''; continue; }
    const work = workIn(message);
    if (work) lines.push(`- "${request}"${work.files.length ? `: ${work.files.slice(-6).join(', ')}` : ''}`);
  }
  return lines.length ? `Work done on the person's own computer in this chat, oldest first. What it made is there, not in this chat, so changing, repairing, checking or carrying it on is done on the computer:\n${lines.slice(-8).join('\n')}` : undefined;
}
