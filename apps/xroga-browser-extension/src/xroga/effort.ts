/**
 * How hard the model is asked to think on each turn of one run.
 *
 * The server decides what is allowed (`none`, `high`, `max`; it is the authority and sets output room and spend per effort); this says what the run
 * ASKS for. A run starts at `high`. It goes to `max` when the evidence says the last approach is not working: the progress tracker called a stall,
 * which means repeated or unproductive actions, i.e. prior reasoning was wrong or the page is ambiguous. After a few turns of real progress it
 * returns to `high`, so deeper (slower, dearer) reasoning is spent where it pays, not on every turn.
 * One control belongs to one run: workers have their own.
 */
export type Effort = 'none' | 'high' | 'max';

const PROGRESS_TURNS_TO_RELAX = 4;
/** Adaptive runs: a `high` turn that works goes straight back to `none`. */
const CALM_TO_NONE = 1;
/** Adaptive runs: failures in a row before the next turn thinks (owner rule: high only when stuck). The first two are retried another way at `none`. */
const FAILURES_TO_HIGH = 3;

/** What the turn just finished says about the next one. Only failure asks for thought: never the wording of a task, how
 * large it looks, or a read-back of finished work. */
export interface TurnSignal {
  /** The call failed. */
  error?: boolean;
  /** The call did not achieve what it was for: a save answered with a timeout or "not saved", a postcondition not met. */
  uncertain?: boolean;
}

export class EffortControl {
  #level: Effort;
  #calm = 0;
  #failures = 0;
  #changes: Array<{ turn: number; level: Effort; why: string }> = [];
  #turn = 0;

  readonly #adaptive: boolean;
  readonly #fixed: boolean;
  readonly #noMax: boolean;

  /** `adaptive`: think only after failures (see TurnSignal), and return to none once a turn works. */
  constructor(start: Effort = 'none', options: { adaptive?: boolean; fixed?: boolean; noMax?: boolean } = {}) {
    // `noMax`: a stall asks for high (already the top of what this run uses), never max.
    this.#noMax = options.noMax === true;
    // `fixed`: the level never changes (the product runs at high on every turn, by the owner's decision).
    this.#fixed = options.fixed === true;
    this.#adaptive = options.adaptive === true && !this.#fixed;
    this.#level = start;
  }

  get level(): Effort {
    return this.#level;
  }

  /** The turns at which the level changed and why: for the receipt and the evidence. */
  get changes(): ReadonlyArray<{ turn: number; level: Effort; why: string }> {
    return this.#changes;
  }

  #set(level: Effort, why: string): void {
    if (level === this.#level) return;
    this.#level = level;
    this.#changes.push({ turn: this.#turn, level, why });
  }

  /** One tool turn finished. `stalled` is the progress tracker's verdict for it. */
  noteTurn(stalled: boolean, signal: TurnSignal = {}): void {
    this.#turn++;
    if (this.#fixed) return;
    if (stalled) {
      this.#calm = 0;
      this.#set(this.#noMax ? 'high' : 'max', 'the run stopped making progress');
      return;
    }
    if (this.#adaptive && (signal.error || signal.uncertain)) {
      this.#calm = 0;
      this.#failures++;
      if (this.#failures >= FAILURES_TO_HIGH && this.#level === 'none') this.#set('high', `${this.#failures} failures in a row`);
      return;
    }
    this.#failures = 0;
    this.#calm++;
    if (this.#level === 'max' && this.#calm >= PROGRESS_TURNS_TO_RELAX) this.#set('high', `${PROGRESS_TURNS_TO_RELAX} turns of progress`);
    else if (this.#adaptive && this.#level === 'high' && this.#calm >= CALM_TO_NONE) this.#set('none', 'the step worked');
  }
}

/** The output room a request asks for: reasoning tokens count against it, so a thinking turn needs far more than a plain one. 1214 can write 384K tokens; the server sets the real ceiling per effort and never delivers less than is asked up to it. */
export function outputRoom(effort: Effort): number {
  return effort === 'max' ? 256_000 : effort === 'high' ? 128_000 : 32_000;
}
