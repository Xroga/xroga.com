/**
 * The browser's half of a chat turn's timing. The server's half carries the same turn id, so the two read as one
 * trace: request sent, connected, first progress, first words, finished. Each is a standard User Timing measure, seen
 * in the browser's Performance panel and readable by a test. Nothing is sent anywhere, and a browser without the
 * API simply records nothing.
 */
export type TurnMoment = 'connected' | 'first_progress' | 'first_words' | 'server' | 'finished'
  /** A build's own moments: its plan is ready, a first file is named or written, the files are ready to run, the check has answered. */
  | 'planned' | 'first_file' | 'written' | 'checked';

const KEPT_TURNS = 20;
const names: string[][] = [];

export function turnTiming(turn: string, clock: Performance | undefined = globalThis.performance) {
  const start = clock?.now?.() ?? 0;
  const seen = new Set<TurnMoment>();
  const mine: string[] = [];
  names.push(mine);
  // Only recent turns are kept, so a chat that stays open all day does not grow the browser's timing list.
  while (names.length > KEPT_TURNS) for (const name of names.shift()!) try { clock?.clearMeasures?.(name); } catch { /* Timing only. */ }
  return (moment: TurnMoment, detail?: unknown): void => {
    if (seen.has(moment)) return;
    seen.add(moment);
    try {
      const name = `xroga:turn:${turn}:${moment}`;
      clock?.measure?.(name, { start, end: clock.now(), detail: { turn, ...(detail === undefined ? {} : { spans: detail }) } });
      mine.push(name);
    } catch { /* Timing never affects the answer. */ }
  };
}