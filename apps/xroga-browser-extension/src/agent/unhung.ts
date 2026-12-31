// No tool call waits for ever. A call that shows no sign of life for a long time is ended, the agent is told, and the run goes on another way. The limits are
// far beyond what real work takes, and time spent waiting for the person never counts.
export const HANG_MS = 10 * 60_000;
export const LONG_HANG_MS = 30 * 60_000;
/** A step on the page that says nothing for a minute is stuck: a tab close and a page read sat for up to ten minutes (2026-12-30). */
export const QUICK_HANG_MS = 60_000;
const QUICK = new Set(['tabs', 'snapshot', 'find', 'read', 'screenshot', 'click', 'press', 'hover', 'scroll']);
const CHECK_MS = 5_000;
/** What a call is given to hand back what it has after Stop (or being cut short); past it the run goes on without the call. */
export const STOP_GRACE_MS = 2_000;
/** Work that can run long without a word: large media, many pages, helpers. */
const LONG = new Set(['hunt_leads', 'delegate', 'start_parallel_tasks', 'parallel_task_status', 'take_items', 'transcribe', 'media', 'compose_video', 'convert_media', 'convert_image', 'record', 'screen_record', 'make_document', 'run_repository', 'change_repository', 'python_repl', 'run_code', 'site_scan', 'lighthouse', 'audit_page', 'verify_emails', 'submit_each']);
const WAITS_FOR_PERSON = new Set(['ask_user']);

export const hangLimit = (tool: string): number => (LONG.has(tool) ? LONG_HANG_MS : QUICK.has(tool) ? QUICK_HANG_MS : HANG_MS);

export function unhung<T>(
  tool: string,
  outer: AbortSignal,
  waiting: (() => boolean) | undefined,
  work: (signal: AbortSignal, alive: () => void) => Promise<T>,
  onHang: (minutes: number) => T,
): Promise<T> {
  if (WAITS_FOR_PERSON.has(tool)) return work(outer, () => undefined);
  const limit = hangLimit(tool);
  const ctl = new AbortController();
  const follow = () => ctl.abort(outer.reason);
  if (outer.aborted) follow();
  else outer.addEventListener('abort', follow, { once: true });
  let last = Date.now();
  let timer: ReturnType<typeof setInterval> | undefined;
  const hung = new Promise<T>(resolve => {
    timer = setInterval(() => {
      if (waiting?.()) { last = Date.now(); return; }
      if (Date.now() - last < limit) return;
      clearInterval(timer);
      // Answered first, then cancelled: the call's own failure on being cancelled must not be what the agent reads.
      resolve(onHang(Math.round(limit / 60_000)));
      ctl.abort(new Error(`${tool} gave no sign of life`));
    }, CHECK_MS);
  });
  // Work that does not listen to the signal must not keep a stopped run going.
  let grace: ReturnType<typeof setTimeout> | undefined;
  let left: (() => void) | undefined;
  const stopped = new Promise<T>((_, reject) => {
    left = () => { grace = setTimeout(() => reject(outer.reason ?? new Error('Stopped')), STOP_GRACE_MS); };
    if (outer.aborted) left();
    else outer.addEventListener('abort', left, { once: true });
  });
  return Promise.race([work(ctl.signal, () => { last = Date.now(); }), hung, stopped]).finally(() => {
    clearInterval(timer);
    clearTimeout(grace);
    if (left) outer.removeEventListener('abort', left);
    outer.removeEventListener('abort', follow);
  });
}
