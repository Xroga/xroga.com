/**
 * The task loop for the reader's computer (RFC-002). It holds no authority: the server says what to try next, the
 * local helper decides whether it may run, and only the reader's own click marks a call as approved.
 */
export type Reply = { tool?: string; args?: Record<string, unknown>; say?: string; done?: string };
export type ToolAnswer = { ok: boolean; result?: unknown; error?: string; needsApproval?: boolean };
export interface Turn { tool: string; args: Record<string, unknown>; result: string }

export interface AgentDeps {
  step(turns: Turn[], signal: AbortSignal): Promise<Reply>;
  tool(name: string, args: Record<string, unknown>, approved: boolean, signal: AbortSignal): Promise<ToolAnswer>;
  approve(name: string, args: Record<string, unknown>, signal: AbortSignal): Promise<boolean>;
  onStep(text: string): void;
}

export const MAX_STEPS = 60;
const RESULT_CHARS = 20_000;
/** The whole history travels with each step, so older results are shortened once it grows. */
const HISTORY_CHARS = 160_000;

export function describeCall(name: string, args: Record<string, unknown>): string {
  const path = String(args.path ?? '');
  if (name === 'run') return `Run: ${String(args.command ?? '')}`;
  if (name === 'move') return `Move ${path} to ${String(args.to ?? '')}`;
  const verbs: Record<string, string> = { info: 'Look at this computer', list: 'Open', read: 'Read', search: 'Search', largest: 'Measure', duplicates: 'Find duplicates in', write: 'Write', edit: 'Edit', mkdir: 'Create folder', delete: 'Delete (to Recycle Bin)', output: 'Check the running command', kill: 'Stop the running command' };
  return `${verbs[name] ?? name} ${path}`.trim();
}

export function trimHistory(turns: Turn[], limit = HISTORY_CHARS): Turn[] {
  const kept = turns.map(turn => ({ ...turn }));
  let total = kept.reduce((sum, turn) => sum + turn.result.length + JSON.stringify(turn.args).length, 0);
  for (let i = 0; i < kept.length - 2 && total > limit; i += 1) {
    const turn = kept[i]!;
    const before = turn.result.length + JSON.stringify(turn.args).length;
    turn.result = `${turn.result.slice(0, 400)}\n[shortened; run the tool again if you need it]`;
    if (JSON.stringify(turn.args).length > 600) turn.args = { path: turn.args.path, note: 'arguments shortened' };
    total -= before - turn.result.length - JSON.stringify(turn.args).length;
  }
  return kept;
}

export async function runTask(deps: AgentDeps, signal: AbortSignal): Promise<string> {
  const turns: Turn[] = [];
  for (let count = 0; count < MAX_STEPS; count += 1) {
    // Asking for a step changes nothing on the computer, so one unusable answer is asked for again.
    const reply = await deps.step(trimHistory(turns), signal).catch(() => {
      signal.throwIfAborted();
      return deps.step(trimHistory(turns), signal);
    });
    signal.throwIfAborted();
    if (reply.done) return reply.done;
    if (!reply.tool) throw new Error('Xroga did not say what to do next.');
    const name = reply.tool, args = reply.args ?? {};
    deps.onStep(reply.say ? `${reply.say} — ${describeCall(name, args)}` : describeCall(name, args));
    let answer = await deps.tool(name, args, false, signal);
    if (answer.needsApproval) {
      if (await deps.approve(name, args, signal)) answer = await deps.tool(name, args, true, signal);
      else answer = { ok: false, error: 'The person refused this action.' };
    }
    signal.throwIfAborted();
    const result = answer.ok ? JSON.stringify(answer.result ?? {}) : `Failed: ${answer.error ?? 'unknown reason'}`;
    turns.push({ tool: name, args, result: result.length > RESULT_CHARS ? `${result.slice(0, RESULT_CHARS)}\n[cut]` : result });
  }
  return `I stopped after ${MAX_STEPS} steps. Ask me to continue and say what is still missing.`;
}
