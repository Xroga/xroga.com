/**
 * A question or a build asked for just before its chat was left still gets done.
 *
 * Until the first call has said who does the job, nothing runs that could go on by itself: leaving the chat then used to
 * end the turn, and the saved message said the reply "could not continue after you left".
 */
import type { EarlyAnswer, Worker } from './writeWhilePlanning';

export type Carried = 'words' | 'answer' | 'build' | 'page';

export async function carryOnLeftTurn(turn: {
  /** The first call, already on its way. */
  call: Pick<EarlyAnswer, 'words' | 'worker'>;
  /** The whole answer asked for again, which the server finishes and stores. */
  answer: (worker: Worker | false) => Promise<void>;
  /** Starts the build; it goes on without a screen. */
  build: (worker: Extract<Worker, { kind: 'build' }>) => void;
}): Promise<Carried> {
  // The server stores words by itself.
  if (await turn.call.words) return 'words';
  const worker = await turn.call.worker;
  if (worker && worker.kind === 'build') { turn.build(worker); return 'build'; }
  // No decision (the call broke off) is answered too: an answer is better than silence.
  if (!worker || worker.kind === 'search' || worker.kind === 'report') { await turn.answer(worker); return 'answer'; }
  // The computer, the browser, an app or a schedule: the page has to be there to do it.
  return 'page';
}
