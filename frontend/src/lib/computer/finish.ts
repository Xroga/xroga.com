/**
 * When a task is finished. The model names what the person will receive ("needs") and, after looking at a result, whether
 * it is right ("check"). Xroga keeps both: files are read from the disk by code, never believed, and a result that is
 * there and right ends the work. On 2026-12-22 a room was good after 85 seconds and was still being polished 16 minutes later.
 * Nothing here ends a task on a count, a clock or a guess of its own.
 */
export interface Need { what: string; path?: string }
export interface Check { right: boolean; wrong?: string[] }

/** Tools that only show, carry or put away a finished result: allowed after everything is right. */
const DELIVERS = ['open', 'window', 'see', 'read', 'list', 'copy', 'move', 'zip', 'save_build', 'save_attached', 'transfer', 'share', 'clipboard', 'app', 'browser', 'output', 'kill', 'info'];
const words = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []);
const alike = (a: string, b: string) => {
  const x = words(a), y = words(b);
  if (!x.size || !y.size) return a.trim() === b.trim();
  let both = 0;
  for (const word of x) if (y.has(word)) both += 1;
  return both / Math.min(x.size, y.size) >= 0.8;
};

export class Results {
  private needs: Need[] = [];
  /** Files seen on the disk, made or changed since the task began. */
  private there = new Map<string, number>();
  private wrong: string[] = [];
  private rounds = 0;
  private held = false;
  private told = false;
  private absent = new Set<string>();

  constructor(private readonly began: number) {}

  want(needs: Need[] | undefined) {
    // The same list sent again changes nothing: it must not reopen a result already said to be right.
    if (!needs?.length || JSON.stringify(needs) === JSON.stringify(this.needs)) return;
    this.needs = needs;
    this.held = this.told = false;
  }

  /** Every file the person will receive. */
  paths(): string[] { return this.needs.flatMap(need => need.path ?? []); }

  /** Files still to be looked for on the disk. */
  missing(): string[] {
    return this.needs.flatMap(need => need.path && !this.there.has(need.path) ? [need.path] : []);
  }

  /** What the computer said about a file. One from before this task proves nothing about it. */
  found(path: string, file: { done?: boolean; size?: number; changed?: number } | undefined) {
    if (file?.done && file.size !== undefined && file.size !== 0 && (file.changed ?? 0) >= this.began - 2_000) this.there.set(path, file.changed ?? 0);
    if (file?.done) this.absent.delete(path); else this.absent.add(path);
  }

  /** Files that are not on the disk at all. An older file with that name is not one of them: the task may only have been to find it. */
  notThere(): string[] {
    return this.missing().filter(path => this.absent.has(path));
  }

  /** Said once, when the last of the files appears and there is no picture to judge. */
  arrived(): string {
    if (this.told || !this.ready()) return '';
    this.told = true;
    return `\n[Everything the person receives is now on the computer: ${this.names()}. If nothing they asked for is missing, finish in your next reply.]`;
  }

  private names() { return this.needs.map(need => need.path ?? need.what).join(', '); }

  /** Every file the person will receive is on the disk. Without a named file nothing can be said by code. */
  ready(): boolean {
    return this.needs.some(need => need.path) && !this.missing().length;
  }

  /** What is shown with a picture once everything exists, so that the next reply decides instead of drifting on. */
  ask(): string {
    if (!this.ready()) return '';
    this.told = true;
    const named = this.wrong.length ? ` Last time you named as wrong: ${this.wrong.map(item => `"${item}"`).join('; ')}. Say whether each is gone.` : '';
    const late = this.rounds >= 2 ? ' It has been corrected several times already: only something the person asked for and does not have is wrong now; everything else is an offer in the answer.' : '';
    return `\n[Everything the person receives is on the computer: ${this.names()}.${named} Begin your reply with "check": {"right": true} when what they asked for is there and in order, and finish in that same reply; or {"right": false, "wrong": ["..."]} with only what differs from what they asked.${late}]`;
  }

  /** Takes in the model's judgement. Gives what to tell it when its next action does not follow from that judgement. */
  judge(check: Check | undefined, tools: string[]): string | undefined {
    if (!check) return undefined;
    if (!check.right) {
      const again = (check.wrong ?? []).filter(item => this.wrong.some(old => alike(old, item)));
      this.wrong = check.wrong ?? [];
      this.rounds += 1;
      this.held = false;
      return again.length && this.rounds > 1 ? `Still wrong after a correction: ${again.join('; ')}. The last way did not reach it. Measure or print the exact values behind it first, then change those.` : undefined;
    }
    this.wrong = [];
    if (!this.ready() || this.held || tools.every(tool => DELIVERS.includes(tool))) return undefined;
    // Said once: a reason the model still has to go on is its own to act on.
    this.held = true;
    return `Not done, and nothing was changed: you said the result is right, and ${this.names()} ${this.needs.length > 1 ? 'are' : 'is'} on the computer. Finish now: open it for the person if they want to see it, and give the answer. If something they asked for is still missing, name it in "check" and go on.`;
  }
}

/** Where the time of a task went, in milliseconds. `ready` is when everything the person receives was first there. */
export interface Clock { total: number; model: number; tools: number; person: number; steps: number; asks: number; ready?: number }
