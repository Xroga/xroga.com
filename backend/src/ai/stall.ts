/** A model call that sends nothing at all for this long has hung. */
export const QUIET_MS = 75_000;

/**
 * Gives up on a hung model call so the caller can ask again at once, instead of the person watching "thinking" for the
 * whole provider timeout. Private reasoning counts as activity, so a hard step that is working is never cut off.
 */
export function stallGuard(outer: AbortSignal, limit = QUIET_MS, firstLimit = limit) {
  const own = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  let stalled = false;
  let sent = 0, first = 0, last = 0, replies = 0;
  return {
    signal: AbortSignal.any([outer, own.signal]),
    /** Starts the quiet period again: call it when the request is sent and whenever anything arrives. */
    alive() {
      const now = Date.now();
      if (!sent) sent = now; else { replies += 1; first ||= now; }
      last = now;
      // Before the first piece arrives the provider may still be connecting (its answer headers alone often take 20 s or
      // more), so that wait is judged by its own limit. Once the reply is flowing, a gap longer than `limit` is a hang.
      clearTimeout(timer); timer = setTimeout(() => { stalled = true; own.abort(); }, replies ? limit : firstLimit);
    },
    /** A request was just sent, or all that has come back is not yet a reply: the first-reply limit applies, also when this
     * step is asked a second time. Judged by the short gap, a second ask was given up before its first word (2026-12-31). */
    waiting() {
      const now = Date.now();
      sent ||= now;
      last = now;
      clearTimeout(timer); timer = setTimeout(() => { stalled = true; own.abort(); }, firstLimit);
    },
    /** Times and counts only, never content, so a silent call can be told apart from one that stopped half way. */
    receipt() {
      const now = Date.now();
      return { replies, firstReplyMs: first ? first - sent : null, quietMs: sent ? now - last : null, totalMs: sent ? now - sent : null };
    },
    done() { clearTimeout(timer); },
    get stalled() { return stalled; },
  };
}
