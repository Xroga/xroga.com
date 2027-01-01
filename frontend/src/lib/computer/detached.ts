/**
 * Runs the same Computer Agent loop (agent.ts) without the Workspace page, so that a task need not end with the tab.
 * It adds no second loop: it only gives that loop a store that outlives the process, and stops cleanly at whatever
 * needs the page or the person. Nothing is approved here.
 */
import { runTask, type AgentDeps, type Turn } from './agent';

export type DetachedState = 'running' | 'waiting' | 'done' | 'needs_approval' | 'needs_workspace' | 'signed_out' | 'stopped' | 'failed';
export interface DetachedJob { runId: string; request: string; turns: Turn[]; state: DetachedState; answer?: string; waitingFor?: string }

export interface DetachedDeps extends Pick<AgentDeps, 'step' | 'tool' | 'posix'> {
  store: { load(): DetachedJob; save(job: DetachedJob): void };
}

/** Carried out by the page itself (the browser extension, connected apps, the builder, its file libraries), not by the computer connection. */
const NEEDS_PAGE = new Set(['browser', 'app', 'build', 'computers', 'save_attached', 'save_build', 'skill', 'pdf', 'media', 'model', 'github', 'transfer']);

export async function runDetached(deps: DetachedDeps, signal: AbortSignal): Promise<DetachedJob> {
  const job: DetachedJob = { ...deps.store.load(), state: 'running', answer: undefined, waitingFor: undefined };
  deps.store.save(job);
  const halt = new AbortController();
  const both = AbortSignal.any([signal, halt.signal]);
  let paused: DetachedState | undefined;
  const pause = (state: DetachedState, waitingFor: string): never => {
    paused = state; job.waitingFor = waitingFor; halt.abort();
    throw halt.signal.reason;
  };
  try {
    const answer = await runTask({
      resume: job.turns,
      posix: deps.posix,
      step: deps.step,
      tool: async (name, args, approved, toolSignal) => {
        toolSignal.throwIfAborted();
        return NEEDS_PAGE.has(name) ? pause('needs_workspace', name) : deps.tool(name, args, approved, toolSignal);
      },
      approve: async name => pause('needs_approval', name),
      onStep: () => undefined,
      keep: turns => { job.turns = turns; deps.store.save(job); },
    }, both);
    job.state = paused ?? 'done';
    if (!paused) job.answer = answer ?? '';
  } catch (error) {
    const status = (error as { status?: number }).status;
    // No connection, or the server busy for a moment: not an ending. The host waits and runs it again.
    const passing = error instanceof TypeError ? /fetch|network|connection|terminated/i.test(error.message) : status === 429 || (status ?? 0) >= 500;
    job.state = paused ?? (signal.aborted ? 'stopped' : status === 401 ? 'signed_out' : passing ? 'waiting' : 'failed');
  }
  deps.store.save(job);
  return job;
}
