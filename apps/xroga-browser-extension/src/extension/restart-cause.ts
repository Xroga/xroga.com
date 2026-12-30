// Why the service worker is starting with a run still unfinished. A worker Chrome stopped and woke keeps session storage,
// and the run goes on by itself. Session storage is empty after the browser started again (power cut, crash, restart),
// which fires onStartup, and after an update or reload, which fires onInstalled: the run goes on by itself then too.
// Empty with neither event means the person switched the extension off and on again: they are asked before it continues.
const KEY = 'xroga_alive';
export const SWITCHED_OFF_REASON =
  'Xroga was switched off while working on this. Press Resume to continue it, or send your next task.';

let browserStarted = false;
let installed = false;
globalThis.chrome?.runtime?.onStartup?.addListener(() => {
  browserStarted = true;
});
globalThis.chrome?.runtime?.onInstalled?.addListener(() => {
  installed = true;
});

/** Read and set at once, so a later wake-up of the same session sees the mark. */
const aliveBefore: Promise<boolean> = (async () => {
  const session = globalThis.chrome?.storage?.session;
  if (!session) return true;
  const had = !!(await session.get(KEY))?.[KEY];
  await session.set({ [KEY]: true });
  return had;
})().catch(() => true);

/** Whether the person switched the extension off and on. Waits a moment for the browser's own start events. */
export async function switchedOff(waitMs = 2_000): Promise<boolean> {
  if (await aliveBefore) return false;
  await new Promise(resolve => setTimeout(resolve, waitMs));
  return !browserStarted && !installed;
}
