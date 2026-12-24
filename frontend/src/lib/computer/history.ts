/**
 * What the computer agent did and how long each part took, kept in the person's account so it outlives the page. Only plain
 * names are sent ("Wrote report.xlsx"): a command, typed text or a result can hold a password and never goes along.
 */
import { stepLabel } from './narration';

export interface Operation { seq: number; name: string; what: string; state: 'done' | 'failed' | 'stopped'; at: number; ms: number }
export interface HistoryRun { run: string; at: number; ms: number; operations: Operation[] }

/** The name of a step without anything that was typed or run. */
export function plainStep(tool: string, args: Record<string, unknown>): string {
  if (tool === 'run') return 'Ran a command';
  if (tool === 'endprocess') return 'Stopped a program';
  if (tool === 'open' && /^[a-z][\w+.-]*:\/\//i.test(String(args.target ?? ''))) return 'Opened a web page';
  return stepLabel(tool, args).did.replace(/\s+/g, ' ').slice(0, 200);
}

const TOGETHER_MS = 4_000, ROOM = 400;
type Send = (body: { run: string; operations: Operation[] }) => Promise<unknown>;

/** Collects the steps of one task and sends them a few at a time. A failed send is tried with the next ones and never holds the task up. */
export function journal(run: string, send: Send, now: () => number = Date.now, first = 0) {
  let seq = first, waiting: Operation[] = [], timer: ReturnType<typeof setTimeout> | undefined, sending = Promise.resolve();
  const flush = () => {
    clearTimeout(timer); timer = undefined;
    sending = sending.then(async () => {
      while (waiting.length) {
        const some = waiting.slice(0, ROOM);
        try { await send({ run, operations: some }); } catch { return; }
        waiting = waiting.slice(some.length);
      }
    });
    return sending;
  };
  return {
    add(name: string, what: string, state: Operation['state'], at: number, ms = now() - at): void {
      waiting.push({ seq: seq++, name: name.toLowerCase().replace(/[^a-z_.]/g, '_').slice(0, 60), what: what.slice(0, 200), state, at: Math.round(at), ms: Math.max(0, Math.round(ms)) });
      timer ??= setTimeout(flush, TOGETHER_MS);
    },
    flush,
    count: () => seq,
  };
}
