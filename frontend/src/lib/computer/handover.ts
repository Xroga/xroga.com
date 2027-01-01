/**
 * Hands a running computer task to the computer itself when the Workspace page is closed, and takes it back on return.
 * While the task runs here the computer is given a fresh copy after each step (nothing secret in it); closing the page
 * sends the sign-in once and asks it to go on. A connection that cannot do this is left as it was.
 */
import type { Turn } from './agent';
import type { DetachedJob } from './detached';

export interface Handover {
  /** Gives the computer the task as it stands now. True once it has it. */
  keep(turns: Turn[], body: Record<string, unknown>): Promise<boolean>;
  /** The task ended or was stopped here: nothing is left on the computer. */
  end(): Promise<void>;
  /** What the computer did while the page was away. */
  take(): Promise<DetachedJob | undefined>;
}

export function handover(deps: {
  url: string; key(): string; runId: string; token(): Promise<string | null>;
  job: { request: string; api: string; origin: string; port: number; posix?: boolean };
  page: EventTarget; fetch?: typeof fetch;
}): Handover {
  const send = async (body: Record<string, unknown>, keepalive?: boolean): Promise<Record<string, unknown> | undefined> => {
    try {
      const response = await (deps.fetch ?? fetch)(`${deps.url}/task`, {
        method: 'POST', cache: 'no-store', credentials: 'omit', keepalive,
        headers: { authorization: `Bearer ${deps.key()}`, 'content-type': 'application/json' }, body: JSON.stringify(body),
      });
      const answer = await response.json() as { ok?: boolean; result?: Record<string, unknown> };
      return answer.ok ? answer.result : undefined;
    } catch { return undefined; }   // an older connection, or none: the task runs here as it always did
  };
  let ready: Promise<boolean> | undefined;
  /** Read beforehand: a page that is closing has no time to ask for it. */
  let token: string | null = null;
  let kept = false, left = false;
  /** Copies go one after the other, so that an older one never lands on a newer one. */
  let last: Promise<void> = Promise.resolve();
  const leave = () => { if (kept && token) { left = true; void send({ op: 'start', runId: deps.runId, token }, true); } };
  // A page brought back from the browser's memory goes on itself.
  const back = () => { if (left) { left = false; kept = false; void send({ op: 'take', runId: deps.runId }); } };
  return {
    keep(turns, body) {
      const job = JSON.stringify({ ...deps.job, runId: deps.runId, turns, body, state: 'running' });
      const given = last.then(async () => {
        ready ??= send({ op: 'prepare' }).then(answer => answer?.ready === true);
        if (left || !await ready) return false;
        token = await deps.token();
        if (left || !await send({ op: 'put', runId: deps.runId, job })) return false;
        if (!kept) { deps.page.addEventListener('pagehide', leave); deps.page.addEventListener('pageshow', back); }
        kept = true;
        return true;
      }).catch(() => false);
      last = given.then(() => undefined);
      return given;
    },
    async end() {
      await last;
      // Requests fail as a page closes, and the task then "ends" here. It was handed over and stays handed over.
      if (left) return;
      deps.page.removeEventListener('pagehide', leave);
      deps.page.removeEventListener('pageshow', back);
      if (kept) await send({ op: 'take', runId: deps.runId });
      kept = false;
    },
    async take() {
      const answer = await send({ op: 'take', runId: deps.runId });
      try { return typeof answer?.job === 'string' ? JSON.parse(answer.job) as DetachedJob : undefined; } catch { return undefined; }
    },
  };
}
