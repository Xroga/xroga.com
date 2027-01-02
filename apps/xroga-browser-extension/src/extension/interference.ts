// The person touching a page a run is working on. The page overlay sends the trusted input it saw; an event no input of the agent's explains
// is the person's. The page then shows a red warning, a beep sounds, the run keeps going, and its next step looks at the page again.
import { recentAgentInput } from '@src/browser-control/host/cdp-session';
import { unexplained, type SeenInput } from '@src/browser-control/core/human-guard';
import { ensureOffscreen } from './downloads';

export const PERSON_INPUT = 'xroga-person-input';
/** One warning in this long: a person scrolling is not beeped at for every notch. */
export const WARN_EVERY_MS = 4_000;
const disturbed = new Set<number>();
let warnedAt = 0;

let listener: ((tabId: number) => void) | undefined;
/** Told of every batch of the person's own input on a page a run works in. */
export function onPersonInput(call: (tabId: number) => void): void {
  listener = call;
}

/** True once after the person used this tab or took it elsewhere: the run looks at it again before going on. */
export function takeDisturbed(tabId: number): boolean {
  return disturbed.delete(tabId);
}

export function markDisturbed(tabId: number): void {
  disturbed.add(tabId);
}

/** Whether the events are the person's; then the tab is marked and, not too often, a beep sounds. */
export function personInput(tabId: number, events: SeenInput[], topFrame = true, now = Date.now()): { warn: boolean } {
  if (!unexplained(events, recentAgentInput(tabId, 10_000), topFrame).length) return { warn: false };
  markDisturbed(tabId);
  listener?.(tabId);
  if (now - warnedAt < WARN_EVERY_MS) return { warn: false };
  warnedAt = now;
  void ensureOffscreen()
    .then(() => chrome.runtime.sendMessage({ target: 'offscreen', type: 'beep' }))
    .catch(() => undefined);
  return { warn: true };
}
