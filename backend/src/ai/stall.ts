/** A model call that sends nothing at all for this long has hung. */
export const QUIET_MS = 75_000;

/**
 * Gives up on a hung model call so the caller can ask again at once, instead of the person watching "thinking" for the
 * whole provider timeout. Private reasoning counts as activity, so a hard step that is working is never cut off.
 */
export function stallGuard(outer: AbortSignal, limit = QUIET_MS) {
  const own = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  let stalled = false;
  return {
    signal: AbortSignal.any([outer, own.signal]),
    /** Starts the quiet period again: call it when the request is sent and whenever anything arrives. */
    alive() { clearTimeout(timer); timer = setTimeout(() => { stalled = true; own.abort(); }, limit); },
    done() { clearTimeout(timer); },
    get stalled() { return stalled; },
  };
}
