/**
 * A written answer whose work divides into independent parts: separate agents do the parts at the same time, each
 * searching the web when its part needs current facts, and one combined answer comes back. The planner decides this
 * (goalContract.parallelParts); nothing here reads the person's words.
 */
import type { Phase1ChatResult } from './api';

export interface PartsRun {
  status: string;
  answer?: string;
  tasks: Array<{ id: string; title: string; state: string; parentId?: string }>;
}

type Fetch = <T>(path: string, init?: RequestInit) => Promise<T>;

const STATE: Record<string, string> = { pending: 'waiting', running: 'working', succeeded: 'done', failed: 'retrying', blocked: 'could not finish', skipped: 'stopped' };

/** What the message shows while the parts work: each part and where it is, no internal ids. */
export function partsProgress(run: PartsRun | undefined): string {
  const parts = (run?.tasks ?? []).filter((task) => task.id !== 'root' && task.id !== 'join');
  if (!parts.length) return 'Splitting this into parts that can be worked on at the same time…';
  const done = parts.filter((task) => task.state === 'succeeded').length;
  const joining = run?.tasks.find((task) => task.id === 'join')?.state === 'running';
  return [`Working on ${parts.length} parts at the same time (${done} done)${joining ? ', now combining them' : ''}:`, '',
    ...parts.map((task) => `- ${task.title}: ${STATE[task.state] ?? task.state}`)].join('\n');
}

export async function answerWithParts(goal: string, fetcher: Fetch, options: { signal?: AbortSignal; onPartial?: (text: string) => void; everyMs?: number } = {}): Promise<Phase1ChatResult> {
  const runId = crypto.randomUUID();
  options.onPartial?.(partsProgress(undefined));
  let finished = false;
  const started = fetcher<PartsRun>('/api/swarm/subagents', { method: 'POST', body: JSON.stringify({ goal, runId }), signal: options.signal })
    .finally(() => { finished = true; });
  const cancel = () => { void fetcher(`/api/swarm/subagents/${runId}/cancel`, { method: 'POST' }).catch(() => undefined); };
  options.signal?.addEventListener('abort', cancel, { once: true });
  // The run is followed while the starting request stays open; its own answer is the final word.
  const follow = (async () => {
    while (!finished && !options.signal?.aborted) {
      await new Promise((resolve) => setTimeout(resolve, options.everyMs ?? 1_500));
      if (finished) break;
      const now = await fetcher<PartsRun>(`/api/swarm/subagents/${runId}`).catch(() => undefined);
      if (now && !finished) options.onPartial?.(partsProgress(now));
    }
  })();
  try {
    const run = await started;
    await follow;
    if (!run.answer?.trim()) throw new Error('The parts did not produce an answer.');
    return { response: run.answer, intent: 'parallel_parts' } as Phase1ChatResult;
  } finally {
    options.signal?.removeEventListener('abort', cancel);
  }
}
