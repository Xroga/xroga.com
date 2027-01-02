// Why the service worker is starting with a run still unfinished. A worker Chrome stopped and woke keeps session storage,
// and the run goes on by itself. Session storage is empty after a browser start, an update, a reload or a switch off and
// on: the person was not watching the task then, so nothing starts until they say so (owner's rule, 2026-12-31).
const KEY = 'xroga_alive';
export const SWITCHED_OFF_REASON =
  'This task was not finished when Xroga restarted. Press Resume to continue it, or send your next task.';

/** Read and set at once, so a later wake-up of the same session sees the mark. */
const aliveBefore: Promise<boolean> = (async () => {
  const session = globalThis.chrome?.storage?.session;
  if (!session) return true;
  const had = !!(await session.get(KEY))?.[KEY];
  await session.set({ [KEY]: true });
  return had;
})().catch(() => true);

/** Whether the run must wait for the person: this is a new browser session or a new copy of the extension. */
export async function switchedOff(): Promise<boolean> {
  return !(await aliveBefore);
}
