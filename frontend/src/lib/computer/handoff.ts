/**
 * Hand-over from the computer agent to the browser extension. The computer agent works on the PC; websites in the person's
 * own signed-in browser are the extension's job. The extension (or the Workspace page that talks to it) registers one
 * handler; the computer agent's `browser` tool calls it and gets the real result back. One model, one task loop, no
 * second orchestrator: this is only a door between two workers.
 */
import type { ToolAnswer } from './agent';
import { addArtifact, markDone, type Notes } from './checkpoint';

/** `mode` is the person's permission choice, so the extension can enforce the same rule on its own actions. */
export type BrowserTask = { task: string; url?: string; /** What is already done and found, written by the computer agent, so the browser continues instead of starting over. */ context?: string; mode?: 'ask' | 'auto' | 'full' };
export type BrowserHandler = (task: BrowserTask, signal: AbortSignal) => Promise<{ ok: boolean; text?: string; error?: string; files?: string[] }>;

let handler: BrowserHandler | null = null;
/** Called by whatever holds the connection to the extension; pass null when it disconnects. */
export function registerBrowserOperator(next: BrowserHandler | null): void { handler = next; }
export const browserOperatorReady = (): boolean => handler !== null;

export async function runBrowserTask(args: Record<string, unknown>, signal: AbortSignal, operator: BrowserHandler | null = handler, permission: { mode: 'ask' | 'auto' | 'full'; approved: boolean } = { mode: 'ask', approved: false }, notes?: Notes): Promise<ToolAnswer> {
  const task = String(args.task ?? '').trim();
  if (!task) return { ok: false, error: 'Say what to do in the browser: browser needs {task}.' };
  // A web task acts for the person on their accounts, so "ask" mode needs their own Allow, shown with the full task.
  if (permission.mode === 'ask' && !permission.approved) return { ok: false, needsApproval: true };
  if (!operator) return { ok: false, error: 'The Xroga browser extension is not connected to this Workspace. Tell the person to open the extension and connect it, then ask again. Do not try to log in to websites from this computer.' };
  const url = typeof args.url === 'string' && /^https?:\/\//i.test(args.url) ? args.url : undefined;
  try {
    const done = await operator({ task: task.slice(0, 12_000), url, ...(typeof args.context === 'string' && args.context.trim() ? { context: args.context.trim().slice(0, 3_800) } : {}), mode: permission.mode }, signal);
    if (done.ok) { markDone(`Browser extension did: ${task}${done.text ? `; result: ${done.text}` : ''}`, undefined, notes); for (const file of done.files ?? []) addArtifact(file, notes); }
    return done.ok ? { ok: true, result: { text: done.text ?? '', files: done.files ?? [] } } : { ok: false, error: done.error ?? 'The browser task did not finish.' };
  } catch (error) {
    signal.throwIfAborted();
    return { ok: false, error: `The browser extension stopped answering (${error instanceof Error ? error.message : 'unknown reason'}).` };
  }
}

/** Sent in place of a computer description when none is connected; the server knows the same first sentence. */
export const NO_COMPUTER = 'No computer is connected.';
export const noComputer = (): string => (browserOperatorReady() ? `${NO_COMPUTER} The Xroga browser extension is connected.` : NO_COMPUTER);
