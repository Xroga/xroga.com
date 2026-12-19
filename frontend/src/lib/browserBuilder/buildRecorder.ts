import type { BuildSession } from './loop';

/**
 * Tells the server what this build is doing: status, effort and a timeline of what changed (file names and sizes, never
 * contents). It never waits on the network and never fails the build: a lost send is just a gap in the record. Sends are
 * grouped (one soon after a change, one straight away at the end) so a busy build is not a flood of requests.
 */
export interface BuildEvent { at: number; status: BuildSession['status']; repairs: number; files: Array<{ path: string; size: number }>; note?: string }
export interface BuildRecord { buildId: string; traceId: string; status: BuildSession['status']; effort?: string; request: string; events: BuildEvent[] }

export function createBuildRecorder(
  traceId: string,
  send: (record: BuildRecord) => Promise<unknown>,
  options: { now?: () => number; delayMs?: number; maxEvents?: number } = {},
) {
  const now = options.now ?? Date.now;
  const delayMs = options.delayMs ?? 2_000;
  const maxEvents = options.maxEvents ?? 2_000;
  const events: BuildEvent[] = [];
  let last = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: BuildRecord | undefined;
  const flush = () => {
    if (timer) { clearTimeout(timer); timer = undefined; }
    const record = pending; pending = undefined;
    if (record) void Promise.resolve().then(() => send(record)).catch(() => { /* a missed record is a gap, not a failure */ });
  };
  return {
    /** Called on every change of the session; `final` is the end of the build. */
    record(session: BuildSession, final = false): void {
      const files = Object.entries(session.files ?? {}).map(([path, body]) => ({ path, size: typeof body === 'string' ? body.length : 0 }));
      const signature = JSON.stringify([session.status, session.repairs, files]);
      if (signature !== last) {
        last = signature;
        events.push({ at: now(), status: session.status, repairs: session.repairs, files });
        if (events.length > maxEvents) events.splice(0, events.length - maxEvents);
      }
      pending = { buildId: session.id, traceId, status: session.status, ...(session.reasoning?.effort ? { effort: session.reasoning.effort } : {}), request: session.request, events: [...events] };
      if (final) flush();
      else if (!timer) timer = setTimeout(flush, delayMs);
    },
  };
}
