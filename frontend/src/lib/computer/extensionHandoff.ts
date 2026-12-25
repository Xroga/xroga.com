/**
 * The Workspace side of the computer agent's `browser` tool: it sends the web job to the paired extension over the port
 * the Workspace already holds, and answers with that run's real outcome. No loop of its own and no time or step limit:
 * the person's Stop (the signal) and the extension's own finish are the only ways out.
 */
import type { BrowserHandler } from './handoff';

type Port = { postMessage(message: unknown): void };
type Run = { status: string; result?: { text?: string } | null };
type Answer = Awaited<ReturnType<BrowserHandler>>;
type Message = { type?: unknown; runId?: unknown; files?: unknown };

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function createExtensionHandoff(deps: { port: () => Port | null; busy: () => boolean; loadRun: (runId: string) => Promise<Run> }) {
  let pending: { runId?: string; finish: (answer: Answer) => void } | null = null;
  let cancelNextRun = false;

  const handler: BrowserHandler = async (job, signal) => {
    signal.throwIfAborted();
    const port = deps.port();
    if (!port) return { ok: false, error: 'The Xroga browser extension is not connected.' };
    if (pending || deps.busy()) return { ok: false, error: 'The browser is still working on another task. Wait for it, then ask again.' };
    const goal = job.context
      ? `${job.task}\n\nAlready done and found (continue from this, do not start over):\n${job.context}`
      : job.task;
    cancelNextRun = false;
    return new Promise<Answer>(resolve => {
      const finish = (answer: Answer) => {
        if (pending?.finish !== finish) return;
        pending = null;
        signal.removeEventListener('abort', stop);
        resolve(answer);
      };
      const stop = () => {
        if (pending?.runId) port.postMessage({ type: 'cancel-task', runId: pending.runId });
        else cancelNextRun = true;
        finish({ ok: false, error: 'The person stopped the browser task.' });
      };
      pending = { finish };
      signal.addEventListener('abort', stop);
      try {
        port.postMessage({ type: 'start-task', goal: goal.slice(0, 16_000), startUrl: job.url ?? goal.match(/https:\/\/[^\s<>]+/i)?.[0], files: [] });
      } catch {
        finish({ ok: false, error: 'The Xroga browser extension is not connected.' });
      }
    });
  };

  /** Every message the Workspace receives from the extension passes through here. */
  function onMessage(message: Message) {
    const runId = typeof message.runId === 'string' && UUID.test(message.runId) ? message.runId : undefined;
    if (message.type === 'run' && runId && cancelNextRun) {
      cancelNextRun = false;
      deps.port()?.postMessage({ type: 'cancel-task', runId });
      return;
    }
    const current = pending;
    if (!current) return;
    if (message.type === 'disconnected') {
      current.finish({ ok: false, error: 'The extension disconnected before the browser task finished.' });
    } else if (message.type === 'run' && runId) {
      current.runId ??= runId;
    } else if (message.type === 'task-error' && (!runId || runId === current.runId)) {
      current.finish({ ok: false, error: 'The browser task stopped before it could report a result.' });
    } else if (message.type === 'finished' && runId && runId === current.runId) {
      const files = Array.isArray(message.files) ? message.files.filter((x): x is string => typeof x === 'string' && x.length > 0).slice(0, 50) : [];
      void deps.loadRun(runId).then(run => {
        const text = run.result?.text ?? '';
        current.finish(run.status === 'completed' ? { ok: true, text, files } : { ok: false, error: `The browser task ${run.status}.${text ? ` ${text}` : ''}`, files });
      }, () => current.finish({ ok: false, error: 'The browser task ended, but its result could not be loaded.', files }));
    }
  }

  return { handler, onMessage };
}
