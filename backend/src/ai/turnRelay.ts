/**
 * One chat turn's stream, kept so a dropped connection can rejoin it (Batch 2 #27; the resumable-stream idea in
 * Vercel's Chatbot, whose own resume route is an empty 204). A reconnect that names the same turn sees the current
 * draft, the progress so far and then the rest live, or the finished reply at once. The model is not asked again,
 * so one turn gives one answer and one charge.
 *
 * Scope: keyed by the verified signed-in user and a turn id the browser picks, so one person can never reach
 * another's turn. This is one server's memory, not durable storage (INV-09). `turnStore.ts` shares a running turn
 * with the other servers; a turn neither knows any more simply runs again.
 */
export interface TurnEvent { event: string; data: unknown }
type Listener = (event: TurnEvent) => void;

interface Turn {
  progress: Map<string, TurnEvent>;
  partial?: TurnEvent;
  result?: TurnEvent;
  listeners: Set<Listener>;
  forget?: ReturnType<typeof setTimeout>;
  /** The person's Stop. A dropped connection does not trigger it: that turn keeps going so it can be rejoined. */
  stop: AbortController;
}

/** A finished reply is kept this long for a reconnect. */
export const KEEP_FINISHED_MS = 10 * 60_000;
/**
 * A turn that has heard nothing from its handler for this long is given up: its model call ends, so sending the turn
 * again cannot start a second one beside it, and anyone waiting is told. Not while its own connection is still open.
 */
export const GIVE_UP_SILENT_MS = 5 * 60_000;
/** Someone who rejoined is waited with for this many silent spells: longer than any model call may run, but not for ever. */
export const REJOINED_SPELLS = 13;
const TURN_ID = /^[A-Za-z0-9_-]{8,80}$/;

export const turnId = (value: unknown): string | undefined => typeof value === 'string' && TURN_ID.test(value) ? value : undefined;

export function createTurnRelay(timing: { later?: (run: () => void, ms: number) => ReturnType<typeof setTimeout> } = {}) {
  const turns = new Map<string, Turn>();
  const later = timing.later ?? ((run, ms) => { const timer = setTimeout(run, ms); timer.unref?.(); return timer; });
  const key = (owner: string, id: string) => `${owner}\u0000${id}`;
  const forgetIn = (name: string, turn: Turn, ms: number, onForget?: () => void, keep?: () => boolean) => {
    if (turn.forget) clearTimeout(turn.forget);
    turn.forget = later(() => {
      if (keep?.()) return forgetIn(name, turn, ms, onForget, keep);
      if (turns.get(name) === turn) turns.delete(name);
      onForget?.();
    }, ms);
  };
  const lost: TurnEvent = { event: 'result', data: { status: 504, body: { error: 'The answer stopped before it finished. Please send it again.', code: 'TURN_LOST' } } };

  return {
    get size() { return turns.size; },

    /** An existing turn to rejoin: what to show now, and a way to hear the rest. */
    rejoin(owner: string, id: string): { snapshot: TurnEvent[]; finished: boolean; listen(listener: Listener): () => void } | undefined {
      const turn = turns.get(key(owner, id));
      if (!turn) return undefined;
      const snapshot = [...turn.progress.values(), ...(turn.partial ? [turn.partial] : []), ...(turn.result ? [turn.result] : [])];
      return {
        snapshot,
        finished: Boolean(turn.result),
        listen: (listener) => { turn.listeners.add(listener); return () => { turn.listeners.delete(listener); }; },
      };
    },

    /**
     * The person pressed Stop on their own turn: its model work ends now. True when a running turn was stopped.
     * Only the turn's owner can reach it, by the same key as everything else here.
     */
    stop(owner: string, id: string): boolean {
      const turn = turns.get(key(owner, id));
      if (!turn || turn.result || turn.stop.signal.aborted) return false;
      turn.stop.abort();
      return true;
    },

    /** A new turn: everything the handler sends goes through `send`, and the reply through `finish`. */
    start(owner: string, id: string, watched: () => boolean = () => false) {
      const name = key(owner, id);
      const turn: Turn = { progress: new Map(), listeners: new Set(), stop: new AbortController() };
      turns.set(name, turn);
      const giveUp = () => {
        let spells = 0;
        forgetIn(name, turn, GIVE_UP_SILENT_MS, () => {
          if (turn.result) return;
          turn.stop.abort();
          for (const listener of [...turn.listeners]) listener(lost);
        }, () => { spells += 1; return watched() || (turn.listeners.size > 0 && spells < REJOINED_SPELLS); });
      };
      giveUp();
      return {
        signal: turn.stop.signal,
        /** Stop pressed on another server. */
        stop() { if (!turn.result) turn.stop.abort(); },
        /** What a person joining now should see; nothing once the turn was given up. */
        state: (): TurnEvent[] | undefined => turn.result || turns.get(name) === turn
          ? [...turn.progress.values(), ...(turn.partial ? [turn.partial] : []), ...(turn.result ? [turn.result] : [])] : undefined,
        send(event: TurnEvent, fromHandler = true) {
          if (turn.result) return;
          if (event.event === 'partial') turn.partial = event;
          else if (event.event === 'progress') {
            const activity = (event.data as { activityId?: unknown } | null)?.activityId;
            turn.progress.set(typeof activity === 'string' ? activity : `step-${turn.progress.size}`, event);
          }
          for (const listener of [...turn.listeners]) listener(event);
          if (fromHandler) giveUp();
        },
        finish(event: TurnEvent, keepMs = KEEP_FINISHED_MS) {
          if (turn.result) return;
          turn.result = event;
          for (const listener of [...turn.listeners]) listener(event);
          turn.listeners.clear();
          // A server failure is not kept: asking again should run again, not repeat the failure.
          const status = Number((event.data as { status?: unknown } | null)?.status ?? 200);
          if (status >= 500) { if (turn.forget) clearTimeout(turn.forget); turns.delete(name); }
          else forgetIn(name, turn, keepMs);
        },
      };
    },
  };
}

export const chatTurns = createTurnRelay();
