// A tab the agent works in can ignore the person's mouse, keyboard and wheel, so a stray click or scroll cannot move the page under it.
// Chrome's switch also drops the agent's own input, so it is lifted for the instant of each input the agent sends. Detaching the debugger
// lifts it too: a page is never left locked behind.
const wanted = new Set<number>();
const busy = new Map<number, number>();

function ignore(tabId: number, value: boolean): void {
  void chrome.debugger.sendCommand({ tabId }, 'Input.setIgnoreInputEvents', { ignore: value }).catch(() => undefined);
}

export function lockPage(tabId: number): void {
  wanted.add(tabId);
  if (!busy.get(tabId)) ignore(tabId, true);
}

export function unlockPage(tabId: number): void {
  if (wanted.delete(tabId)) ignore(tabId, false);
}

export function isLocked(tabId: number): boolean {
  return wanted.has(tabId);
}

/** Lets the agent's input through; the returned call closes the page again once no other input of the agent's is on its way. */
export function openForAgent(tabId: number): () => void {
  const before = busy.get(tabId) ?? 0;
  busy.set(tabId, before + 1);
  if (!before && wanted.has(tabId)) ignore(tabId, false);
  return () => {
    const left = (busy.get(tabId) ?? 1) - 1;
    if (left > 0) return void busy.set(tabId, left);
    busy.delete(tabId);
    if (wanted.has(tabId)) ignore(tabId, true);
  };
}
