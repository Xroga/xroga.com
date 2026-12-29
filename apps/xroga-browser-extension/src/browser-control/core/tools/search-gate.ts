// Keeps web_search polite, the way a person using the browser is: the same question is not asked twice, the same engine is not hit in a burst, and an engine that has just
// asked for a human check is left alone for a while while another one is used. Fewer requests means fewer checks. Nothing here hides the automation or answers a check.
export const CACHE_MS = 15 * 60_000;
export const COOLDOWN_MS = 30 * 60_000;
export const SPACING_MS = 2_500;
const CACHE_MAX = 200;

export type Hits<T> = { hits: T[]; blocked?: string };

export class SearchGate<T> {
  #cache = new Map<string, { at: number; value: Hits<T> }>();
  #cool = new Map<string, number>();
  #last = new Map<string, number>();
  /** Empty answers in a row, by engine: one that keeps answering nothing is asked after the others (a live hunt asked DuckDuckGo first on every search
   * and it answered nothing every time, 2026-12-24). An answer with results clears it. */
  #empty = new Map<string, number>();

  constructor(private readonly now: () => number = Date.now) {}

  /** Forgets every answer and rest (the scenarios start each from nothing). */
  reset(): void {
    this.#cache.clear();
    this.#cool.clear();
    this.#last.clear();
    this.#empty.clear();
  }

  /** A good answer to the same question from the same engine, if one was read lately. */
  cached(engine: string, query: string): Hits<T> | undefined {
    const key = `${engine} ${query.toLowerCase()}`;
    const hit = this.#cache.get(key);
    // Asked again, it goes to the back of the line: the answer nobody has used for longest is the one dropped.
    if (hit) { this.#cache.delete(key); this.#cache.set(key, hit); }
    return hit && this.now() - hit.at < CACHE_MS ? hit.value : undefined;
  }

  /** Remembers a read: results are kept, a check puts the engine to rest. */
  record(engine: string, query: string, value: Hits<T>): void {
    if (value.blocked) {
      this.#cool.set(engine, this.now());
      return;
    }
    if (!value.hits.length) {
      this.#empty.set(engine, (this.#empty.get(engine) ?? 0) + 1);
      return;
    }
    this.#empty.delete(engine);
    if (this.#cache.size >= CACHE_MAX) this.#cache.delete(this.#cache.keys().next().value as string);
    this.#cache.set(`${engine} ${query.toLowerCase()}`, { at: this.now(), value });
  }

  resting(engine: string): boolean {
    const at = this.#cool.get(engine);
    return at !== undefined && this.now() - at < COOLDOWN_MS;
  }

  /** The engine to use: the one asked for unless it is resting, then the next one that is not; null when all are resting. */
  pick(asked: string, all: readonly string[]): string | null {
    const streak = (e: string) => this.#empty.get(e) ?? 0;
    if (!this.resting(asked) && streak(asked) < 2) return asked;
    const open = all.filter(e => !this.resting(e));
    if (!open.length) return null;
    // The engine that has answered best lately: fewest empty answers in a row, the one asked for first among equals.
    return [...open].sort((a, b) => streak(a) - streak(b) || Number(b === asked) - Number(a === asked))[0]!;
  }

  /** Milliseconds to wait before this engine is asked again, and the moment is reserved. */
  wait(engine: string): number {
    const t = this.now();
    const next = Math.max(t, (this.#last.get(engine) ?? 0) + SPACING_MS);
    this.#last.set(engine, next);
    return next - t;
  }
}
