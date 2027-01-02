// Which pages are locked for which task, and what the person does about it. A page is locked while its task works there; it opens while
// the task waits for the person, and when the person presses Unlock. Unlocking and then using the page the task is working in is warned
// about twice; the third time the task stops.
import { lockPage, unlockPage } from '@src/browser-control/host/page-lock';
import { XROGA_PRODUCT } from '@src/xroga/product';

/** After the person stops touching an unlocked page, it locks again this much later. */
export const RELOCK_QUIET_MS = 8_000;
let forced = false;
/** Locking is the product's; a check switches it on for itself. */
export const forcePageLocks = (on: boolean): void => void (forced = on);
export const pageLocksOn = (): boolean => XROGA_PRODUCT || forced;

export const HOLD_KEY = 'xroga.pageHold';
export type HoldState = 'locked' | 'open';

interface Hold { tabs: Set<number>; waiting: boolean; opened: boolean; touched: boolean; strikes: number; told: boolean; timer?: ReturnType<typeof setTimeout> }

export interface HoldPorts {
  say(conversationId: string, text: string, tone: 'info' | 'warn'): void;
  stop(conversationId: string): void;
}

export const LOCKED_NOTE = 'I locked the page I am working on, so a stray click or scroll cannot disturb it. Press “Unlock page” if you need to do something there.';
export const WARNINGS = [
  'You are using the page I am working on. I will lock it again as soon as you stop.',
  'This is the second time the page was used while I work on it. If it happens once more, I will stop the task.',
  'The page kept being used while I was working on it, so I stopped the task here. Send a message when you want me to carry on.',
] as const;

export class PageHolds {
  #holds = new Map<string, Hold>();
  constructor(private ports: HoldPorts, private enabled: () => boolean) {}

  #hold(id: string): Hold {
    let hold = this.#holds.get(id);
    if (!hold) this.#holds.set(id, (hold = { tabs: new Set(), waiting: false, opened: false, touched: false, strikes: 0, told: false }));
    return hold;
  }

  #apply(id: string, hold: Hold): void {
    const locked = !hold.waiting && !hold.opened;
    for (const tabId of hold.tabs) (locked ? lockPage : unlockPage)(tabId);
    this.#publish(id, hold.waiting || !hold.tabs.size ? null : locked ? 'locked' : 'open');
  }

  #states: Record<string, HoldState> = {};
  #publish(id: string, state: HoldState | null): void {
    if ((this.#states[id] ?? null) === state) return;
    if (state) this.#states[id] = state;
    else delete this.#states[id];
    void chrome.storage.session.set({ [HOLD_KEY]: { ...this.#states } }).catch(() => undefined);
  }

  /** The task works in this tab. */
  work(id: string, tabId: number): void {
    if (!this.enabled()) return;
    const hold = this.#hold(id);
    hold.tabs.add(tabId);
    this.#apply(id, hold);
    if (!hold.told && !hold.waiting && !hold.opened) {
      hold.told = true;
      this.ports.say(id, LOCKED_NOTE, 'info');
    }
  }

  /** The task waits for the person (a question, a hand-over): the pages are theirs. */
  wait(id: string): void {
    const hold = this.#holds.get(id);
    if (!hold) return;
    hold.waiting = true;
    this.#apply(id, hold);
  }

  resume(id: string): void {
    const hold = this.#holds.get(id);
    if (!hold) return;
    hold.waiting = false;
    this.#apply(id, hold);
  }

  release(id: string): void {
    const hold = this.#holds.get(id);
    if (!hold) return;
    clearTimeout(hold.timer);
    for (const tabId of hold.tabs) unlockPage(tabId);
    this.#holds.delete(id);
    this.#publish(id, null);
  }

  /** The Unlock and Lock buttons. */
  set(id: string, locked: boolean): void {
    const hold = this.#holds.get(id);
    if (!hold) return;
    clearTimeout(hold.timer);
    hold.opened = !locked;
    hold.touched = false;
    this.#apply(id, hold);
  }

  /** The person's input reached a page the task works in. */
  person(id: string, tabId: number): void {
    const hold = this.#holds.get(id);
    if (!hold || !hold.opened) return this.work(id, tabId);
    if (hold.waiting) return;
    hold.tabs.add(tabId);
    if (!hold.touched) {
      hold.touched = true;
      hold.strikes++;
      this.ports.say(id, WARNINGS[Math.min(hold.strikes, WARNINGS.length) - 1]!, 'warn');
      if (hold.strikes >= WARNINGS.length) {
        this.release(id);
        this.ports.stop(id);
        return;
      }
    }
    clearTimeout(hold.timer);
    hold.timer = setTimeout(() => this.set(id, true), RELOCK_QUIET_MS);
  }
}
