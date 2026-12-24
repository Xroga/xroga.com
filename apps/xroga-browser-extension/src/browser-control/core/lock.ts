// The per-tab lock: one action or capture at a time per tab. Overlapping operations on one tab
// are the mechanism behind the old layer's double click.

export class TabLocks {
  #tails = new Map<number, Promise<void>>();

  /** Runs fn when every earlier operation on the tab has finished. Operations on different tabs do not wait. */
  async run<T>(tabId: number, fn: () => Promise<T>): Promise<T> {
    const previous = this.#tails.get(tabId) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>(resolve => (release = resolve));
    const tail = previous.then(() => current);
    this.#tails.set(tabId, tail);
    await previous;
    try {
      return await fn();
    } finally {
      release();
      if (this.#tails.get(tabId) === tail) this.#tails.delete(tabId);
    }
  }

  isBusy(tabId: number): boolean {
    return this.#tails.has(tabId);
  }
}

/**
 * A write that timed out may still have happened (the command was sent; only the answer is missing). Until the person or the agent has looked at the tab again, the next
 * change on that tab is refused, so a click that did land is never sent a second time. Reading is always allowed, and a fresh observation clears the fence.
 */
export class WriteFence {
  #open = new Set<number>();
  /** A write on the tab ended in a timeout: its effect is unknown. */
  unknown(tabId: number): void {
    this.#open.add(tabId);
  }
  /** The tab was observed again, so what happened is now known to whoever reads it. */
  observed(tabId: number): void {
    this.#open.delete(tabId);
  }
  forget(tabId: number): void {
    this.#open.delete(tabId);
  }
  blocked(tabId: number): boolean {
    return this.#open.has(tabId);
  }
}
