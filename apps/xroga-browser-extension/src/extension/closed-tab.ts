// A tab can close while the extension is still letting go of it (a person closing the tab the agent worked in). Chrome
// then rejects the late call, and a rejection nobody waits for is listed on chrome://extensions as an extension error.
// Only that kind of rejection is silenced here; every other one is reported as before.
const GONE = /no tab with (given )?id|debugger is not attached to the tab|no window with id/i;

export function isClosedTabError(reason: unknown): boolean {
  const message = reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : '';
  return GONE.test(message);
}

globalThis.addEventListener?.('unhandledrejection', event => {
  const rejection = event as PromiseRejectionEvent;
  if (!isClosedTabError(rejection.reason)) return;
  rejection.preventDefault();
  console.debug('[tabs] a tab closed before the extension let go of it', rejection.reason);
});
