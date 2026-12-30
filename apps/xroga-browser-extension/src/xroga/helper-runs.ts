// The server takes one model request of a run at a time, so a hunt's many small questions (is this post a buyer, what is on this page, who is this) waited
// for each other: of one 20-minute hunt, 19 minutes were that line (2026-12-30). Side questions, which carry no conversation and no tools, may instead go
// out on helper runs of the same account, several at once. Each helper is an ordinary run with its own turns and accounting; the run's own line stays free
// for the conversation.
import { workspaceRequest } from './bridge';

/** One run as a line of requests: the server takes them one after the other, numbered in order. */
export interface Lane {
  runId: string;
  turn: number;
  maxTurns: number;
  /** What the next request waits for. */
  before: Promise<unknown>;
  /** Requests waiting or out. */
  waiting: number;
  /** A dropped request may or may not have been counted by the server. */
  unsure: boolean;
  /** Stored large texts, which belong to this run. */
  content: Map<string, string>;
  closed?: boolean;
}

export const newLane = (runId: string, turn: number, maxTurns: number): Lane =>
  ({ runId, turn, maxTurns, before: Promise.resolve(), waiting: 0, unsure: false, content: new Map() });

/** Helper runs at one time in the whole extension: with a run's own line, four requests at once. */
export const HELPER_RUNS = 3;
/** A helper with nothing to do this long is finished. */
export const HELPER_IDLE_MS = 90_000;
/** The server admits a run for 90 minutes: an older helper is replaced. */
const HELPER_AGE_MS = 60 * 60_000;
const ADMIT_TRIES = 3;

type Helper = Lane & { opened: number; idle?: ReturnType<typeof setTimeout> };

let inUse = 0;
// The server admits one run of an account at a time.
let admitting: Promise<unknown> = Promise.resolve();

async function admit(goal: string, startUrl: string, signal: AbortSignal): Promise<{ runId: string; turns?: number; maxTurns?: number }> {
  const next = admitting.then(async () => {
    for (let attempt = 1; ; attempt++) {
      try {
        return (await workspaceRequest('start', { goal, startUrl, attachmentCount: 0 }, signal)) as { runId: string; turns?: number; maxTurns?: number };
      } catch (error) {
        if ((error as { code?: unknown } | null)?.code !== 'BROWSER_ADMISSION_BUSY' || attempt >= ADMIT_TRIES || signal.aborted) throw error;
        await new Promise(resolve => setTimeout(resolve, 1_000 * attempt));
      }
    }
  });
  admitting = next.catch(() => undefined);
  const run = await next;
  if (typeof run?.runId !== 'string') throw new Error('Xroga did not admit a helper run.');
  return run;
}

const finish = (runId: string): void => {
  void workspaceRequest('finish', { runId, body: { status: 'cancelled', actions: [] } }).catch(() => undefined);
};

export function helperRuns({ goal, startUrl, signal, most }: { goal: string; startUrl: string; signal: AbortSignal; most: number }) {
  const mine: Helper[] = [];
  let pausedUntil = 0;

  const drop = (lane: Lane): void => {
    const at = mine.indexOf(lane as Helper);
    if (at < 0) return;
    mine.splice(at, 1);
    inUse--;
    lane.closed = true;
    clearTimeout((lane as Helper).idle);
    // Once what is out on it has ended; a run still being admitted is finished when it is.
    void lane.before.then(() => { if (lane.runId) finish(lane.runId); }, () => undefined);
  };

  const open = (): Helper => {
    const lane: Helper = { ...newLane('', 0, 0), opened: Date.now() };
    mine.push(lane);
    inUse++;
    // Its first request waits for the run to be admitted. A refusal closes it, and what waited goes on the run's own line.
    lane.before = admit(goal, startUrl, signal).then(
      run => {
        lane.runId = run.runId;
        lane.turn = run.turns ?? 0;
        lane.maxTurns = run.maxTurns ?? 12;
      },
      () => {
        pausedUntil = Date.now() + 30_000;
        drop(lane);
      },
    );
    return lane;
  };

  signal.addEventListener('abort', () => [...mine].forEach(drop), { once: true });

  return {
    /** The helper to ask a side question on; none when the run's own line is the right place. */
    pick(own: Lane): Lane | undefined {
      if (signal.aborted || most < 1) return undefined;
      for (const lane of [...mine]) if (!lane.waiting && Date.now() - lane.opened > HELPER_AGE_MS) drop(lane);
      const free = mine.find(lane => !lane.waiting);
      if (free) return free;
      // One question at a time needs no second run.
      if (!mine.length && !own.waiting) return undefined;
      if (inUse < HELPER_RUNS && mine.length < most && Date.now() >= pausedUntil) return open();
      const least = [...mine].sort((a, b) => a.waiting - b.waiting)[0];
      return least && least.waiting < own.waiting ? least : undefined;
    },
    /** A request joins this helper. */
    hold(lane: Lane): void {
      clearTimeout((lane as Helper).idle);
    },
    /** A request has left this helper. */
    release(lane: Lane): void {
      const helper = lane as Helper;
      if (!helper.waiting && !helper.closed) helper.idle = setTimeout(() => drop(helper), HELPER_IDLE_MS);
    },
    drop,
    /** No new helpers for a while: the model is busy, or one was refused. */
    pause(ms: number): void {
      pausedUntil = Math.max(pausedUntil, Date.now() + ms);
    },
  };
}
