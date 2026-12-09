/**
 * Hand-over from the computer agent to the browser extension. The computer agent works on the PC; websites in the person's
 * own signed-in browser are the extension's job. The extension (or the Workspace page that talks to it) registers one
 * handler; the computer agent's `browser` tool calls it and gets the real result back. One model, one task loop, no
 * second orchestrator: this is only a door between two workers.
 */
import type { ToolAnswer } from './agent';

export type BrowserTask = { task: string; url?: string };
export type BrowserHandler = (task: BrowserTask, signal: AbortSignal) => Promise<{ ok: boolean; text?: string; error?: string; files?: string[] }>;

let handler: BrowserHandler | null = null;
/** Called by whatever holds the connection to the extension; pass null when it disconnects. */
export function registerBrowserOperator(next: BrowserHandler | null): void { handler = next; }
export const browserOperatorReady = (): boolean => handler !== null;

export async function runBrowserTask(args: Record<string, unknown>, signal: AbortSignal, use: BrowserHandler | null = handler): Promise<ToolAnswer> {
  const task = String(args.task ?? '').trim();
  if (!task) return { ok: false, error: 'Say what to do in the browser: browser needs {task}.' };
  if (!use) return { ok: false, error: 'The Xroga browser extension is not connected to this Workspace. Tell the person to open the extension and connect it, then ask again. Do not try to log in to websites from this computer.' };
  const url = typeof args.url === 'string' && /^https?:\/\//i.test(args.url) ? args.url : undefined;
  try {
    const done = await use({ task: task.slice(0, 4_000), url }, signal);
    return done.ok ? { ok: true, result: { text: done.text ?? '', files: done.files ?? [] } } : { ok: false, error: done.error ?? 'The browser task did not finish.' };
  } catch (error) {
    signal.throwIfAborted();
    return { ok: false, error: `The browser extension stopped answering (${error instanceof Error ? error.message : 'unknown reason'}).` };
  }
}
