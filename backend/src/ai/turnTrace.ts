import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';

/**
 * Where one chat turn's, plan's or Builder step's time goes, from the request reaching the server to its reply. The trace id is the turn id
 * the browser already sends, so the browser's own marks and these belong together. Times come from the monotonic
 * clock, in whole milliseconds since the request arrived. Only names and numbers are kept: never text, a model's
 * name or an owner. A mark is one array push, awaits nothing and cannot fail the work it describes.
 */
export type TraceMark = 'handler' | 'model_queued' | 'model_sent' | 'model_headers' | 'model_first_text' | 'first_shown' | 'result';
export interface TraceSpan { name: TraceMark; at: number }

const MAX_MARKS = 60;
const channel = new AsyncLocalStorage<(name: TraceMark) => void>();

/** `plan` is the id of the plan this turn answers, so the two lines in the log read as one wait. */
export function createTurnTrace(id: string | undefined, now: () => number = () => performance.now(), plan?: string) {
  const started = now();
  const spans: TraceSpan[] = [];
  const mark = (name: TraceMark) => { if (spans.length < MAX_MARKS || name === 'result') spans.push({ name, at: Math.round(now() - started) }); };
  return {
    id,
    mark,
    /** Marks made anywhere under `run` belong to this turn, and to no other turn running at the same time. */
    run: <T>(work: () => T): T => channel.run(mark, work),
    /** For the server's log: the turn id opens the shared answer (`turnStore.ts`), so only a short hash of it is written. */
    logged: () => ({ ...(id ? { turn: hashed(id) } : {}), ...(plan ? { plan: hashed(plan) } : {}), spans: [...spans] }),
    /** For the browser that made the turn, which already holds its id. */
    receipt: () => ({ ...(id ? { id } : {}), spans: [...spans] }),
  };
}

/** The short form of an id that a log may hold. */
const hashed = (id: string) => createHash('sha256').update(`xroga-turn-log\u0000${id}`).digest('hex').slice(0, 12);

/** Ends a trace and gives what is logged for it: `ms` is the whole time. */
export function finishedTrace(trace: ReturnType<typeof createTurnTrace>) {
  trace.mark('result');
  const logged = trace.logged();
  return { ms: logged.spans.at(-1)!.at, ...logged };
}

/** Outside a traced turn this does nothing. */
export function traceMark(name: TraceMark): void {
  channel.getStore()?.(name);
}
