import type { BuildSession } from './loop';

/**
 * Tells the server what this build is doing: status, effort and a timeline of what changed (file names and sizes, never
 * contents). It never waits on the network and never fails the build: a lost send is just a gap in the record. Sends are
 * grouped (one soon after a change, one straight away at the end) so a busy build is not a flood of requests.
 */
/** One step the builder took: a model call, a look-up or a check, how long it took, whether it worked, and counts only. */
export interface BuildStep { name: string; ms: number; ok: boolean; detail?: string }
export interface BuildEvent { at: number; status: BuildSession['status']; repairs: number; files: Array<{ path: string; size: number }>; note?: string; step?: BuildStep }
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
  let latest: BuildSession | undefined;
  const flush = () => {
    if (timer) { clearTimeout(timer); timer = undefined; }
    const record = pending; pending = undefined;
    if (record) void Promise.resolve().then(() => send(record)).catch(() => { /* a missed record is a gap, not a failure */ });
  };
  return {
    /** Called on every change of the session; `final` is the end of the build. */
    /** One step finished. Recorded against the session it belongs to, with the same grouping of sends. */
    step(step: BuildStep): void {
      if (!latest) return;
      const files = Object.entries(latest.files ?? {}).map(([path, body]) => ({ path, size: typeof body === 'string' ? body.length : 0 }));
      events.push({ at: now(), status: latest.status, repairs: latest.repairs, files, step: { ...step, name: step.name.slice(0, 40), ms: Math.max(0, Math.round(step.ms)), ...(step.detail ? { detail: step.detail.slice(0, 200) } : {}) } });
      if (events.length > maxEvents) events.splice(0, events.length - maxEvents);
      pending = { buildId: latest.id, traceId, status: latest.status, ...(latest.reasoning?.effort ? { effort: latest.reasoning.effort } : {}), request: latest.request, events: [...events] };
      if (!timer) timer = setTimeout(flush, delayMs);
    },
    record(session: BuildSession, final = false): void {
      latest = session;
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

/** What a step returned, as counts only: files written or found, checks passed and failed. Never contents. */
export function stepDetail(result: unknown): string | undefined {
  if (!result || typeof result !== 'object') return undefined;
  const value = result as { files?: unknown; failures?: unknown; checked?: unknown; need?: unknown; question?: unknown };
  const parts: string[] = [];
  if (Array.isArray(value.failures) && Array.isArray(value.checked)) parts.push(`${value.checked.length} passed, ${value.failures.length} failed`);
  if (value.files && typeof value.files === 'object') parts.push(`${Object.keys(value.files).length} files`);
  if (value.need) parts.push('asked to look something up');
  if (value.question) parts.push('asked the reader');
  return parts.join(', ') || undefined;
}

/** The same dependencies, each call recorded as a step with its time and outcome. */
export function timedSteps<T extends object>(deps: T, step: (step: BuildStep) => void, now: () => number = () => performance.now()): T {
  const out = { ...deps } as Record<string, unknown>;
  for (const [name, value] of Object.entries(deps)) {
    if (typeof value !== 'function' || name === 'report' || name === 'save' || name === 'onChange') continue;
    out[name] = async (...args: unknown[]) => {
      const started = now();
      try {
        const result = await (value as (...a: unknown[]) => unknown).apply(deps, args);
        step({ name, ms: now() - started, ok: true, detail: stepDetail(result) });
        return result;
      } catch (error) {
        step({ name, ms: now() - started, ok: false, detail: error instanceof Error ? error.message.slice(0, 200) : 'failed' });
        throw error;
      }
    };
  }
  return out as T;
}
