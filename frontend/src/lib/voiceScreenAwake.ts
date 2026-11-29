/** Keeps a phone or laptop screen on while someone is dictating. A screen that locks itself in the
 * middle of a long recording suspends the microphone, especially on iOS and Android. Where the browser
 * lacks the feature or refuses it (battery saver), recording simply continues without it. */
export interface ScreenLock { release(): Promise<unknown> }

export function createScreenAwake(options: {
  request?: () => Promise<ScreenLock>;
  visible?: () => boolean;
  onVisibility?: (listener: () => void) => () => void;
} = {}) {
  const request = options.request ?? (() => (navigator as unknown as {wakeLock: {request(type: 'screen'): Promise<ScreenLock>}}).wakeLock.request('screen'));
  const visible = options.visible ?? (() => !document.hidden);
  const onVisibility = options.onVisibility ?? ((listener: () => void) => {
    if (typeof document === 'undefined') return () => {};
    document.addEventListener('visibilitychange', listener);
    return () => document.removeEventListener('visibilitychange', listener);
  });
  let holding = false, generation = 0, lock: ScreenLock | undefined, stopWatching: (() => void) | undefined;
  const drop = () => { const held = lock; lock = undefined; if (held) void held.release().catch(() => {}); };
  const take = () => {
    const asked = ++generation;
    let pending: Promise<ScreenLock>;
    try { pending = request(); } catch { return; }
    pending.then(granted => {
      if (!holding || asked !== generation) { void granted.release().catch(() => {}); return; }
      drop(); lock = granted;
    }, () => { /* Optional: recording does not depend on it. */ });
  };
  return {
    hold() {
      if (holding) return;
      holding = true;
      // The system releases the lock when the page is hidden, so it is taken again on return.
      stopWatching = onVisibility(() => { if (holding && visible()) take(); });
      take();
    },
    release() {
      if (!holding) return;
      holding = false;
      stopWatching?.(); stopWatching = undefined;
      drop();
    },
  };
}
