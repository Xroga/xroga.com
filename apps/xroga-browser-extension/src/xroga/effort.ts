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
/**
 * Ladder runs: turns of real progress in a row after which a raised level steps down one. Measured on 447 live product turns (2026-12-20 to 22): the
 * ladder kept a raised level for the rest of the task, so 55% of all turns ran at max; at the same request size (under 60 thousand tokens) a max turn
 * took a median 19.5 s against 11.5 s at none, writing about 700 reasoning tokens each. Thinking stays where the failure was, not for the whole task.
 */
const LADDER_CALM_TO_STEP_DOWN = 3;

/** What the turn just finished says about the next one. Only failure asks for thought: never the wording of a task, how
 * large it looks, or a read-back of finished work. */
export interface TurnSignal {
  /** The call failed. */
  error?: boolean;
  /** The call did not achieve what it was for: a save answered with a timeout or "not saved", a postcondition not met. */
  uncertain?: boolean;
}

/**
 * Where a task starts, from what the person asked (owner directive V15, 2026-12-19, which replaces the earlier rule that wording never changes effort).
 * Asking for full effort starts at max; asking for an advanced, professional or in-depth result, or a hard diagnosis, starts at high; anything else starts at none.
 * Plain politeness or speed words ("please", "quickly", "complete") change nothing, and "fast" never lowers a level asked for in words. No model call is made for this.
 */
export function startingEffort(request: string): { level: Effort; why: string } {
  const t = request.toLowerCase();
  const full = /\b(full|maximum|max|best|highest)\s+(potential|effort|power|quality|capability|capabilities)\b|\b(all|everything)\s+you\s+(have|got|can)\b|\bgo\s+all\s+out\b|\bdo\s+whatever\s+(it\s+takes|is\s+necessary)\b|\bmost\s+advanced\s+(result|version|solution)\b|\bpoori\s+koshish\b|\bfull\s+ताकत|फुल\s*(एफर्ट|पोटेंशियल)|पूरी\s+(ताकत|कोशिश)|मैक्स\s*(एफर्ट|मोड)?/i;
  if (full.test(t)) return { level: 'max', why: 'the person asked for full effort' };
  const advanced = /\b(advanced|professional[- ]level|expert[- ]level|in[- ]depth|deep(ly)?\s+(audit|analy[sz]e|dive|diagnos)|thorough(ly)?|root[- ]cause|diagnose\s+why|restructure|re-?architect|migration\s+plan|query\s+plan|why\s+(are|is)\s+my\s+(ads?|campaigns?)\s+not|not\s+(delivering|converting|profitable))\b|एडवांस|गहराई/i;
  if (advanced.test(t)) return { level: 'high', why: 'the request asks for an advanced or in-depth result' };
  return { level: 'none', why: 'default' };
}

export interface EffortSnapshot { level: Effort; failures: number }

export class EffortControl {
  #level: Effort;
  #calm = 0;
  #failures = 0;
  /** The level the task asked for (start or begin): the ladder never steps below it. */
  #floor: Effort;
  #changes: Array<{ turn: number; level: Effort; why: string }> = [];
  #turn = 0;

  readonly #adaptive: boolean;
  readonly #fixed: boolean;
  readonly #noMax: boolean;
  readonly #ladder: boolean;
  readonly #onChange?: (s: EffortSnapshot) => void;

  /** `adaptive`: think only after failures (see TurnSignal), and return to none once a turn works. */
  constructor(start: Effort = 'none', options: { adaptive?: boolean; fixed?: boolean; noMax?: boolean; ladder?: boolean; onChange?: (s: EffortSnapshot) => void } = {}) {
    // `ladder` (V15): none by default; two genuine failures in a row go to high, two more to max; a stall steps up one level; the level is kept for the rest of the task. One run is one task: the next task starts again from its own request.
    this.#ladder = options.ladder === true && options.fixed !== true;
    this.#onChange = options.onChange;
    // `noMax`: a stall asks for high (already the top of what this run uses), never max.
    this.#noMax = options.noMax === true;
    // `fixed`: the level never changes (the product runs at high on every turn, by the owner's decision).
    this.#fixed = options.fixed === true;
    this.#adaptive = (options.adaptive === true || this.#ladder) && !this.#fixed;
    this.#level = start;
    this.#floor = start;
  }

  get level(): Effort {
    return this.#level;
  }

  /** The turns at which the level changed and why: for the receipt and the evidence. */
  get changes(): ReadonlyArray<{ turn: number; level: Effort; why: string }> {
    return this.#changes;
  }

  snapshot(): EffortSnapshot { return { level: this.#level, failures: this.#failures }; }

  /** A resumed task keeps the level and failure count it had. */
  restore(s: EffortSnapshot): void { this.#level = s.level; this.#failures = s.failures; }

  /** The level the request itself asks for, applied once at the start: it only raises. */
  begin(level: Effort, why: string): void {
    const order: Effort[] = ['none', 'high', 'max'];
    if (order.indexOf(level) > order.indexOf(this.#floor)) this.#floor = level;
    if (order.indexOf(level) > order.indexOf(this.#level)) this.#set(level, why);
  }

  #up(why: string): void {
    this.#set(this.#level === 'none' ? 'high' : 'max', why);
  }

  #set(level: Effort, why: string): void {
    if (level === this.#level) return;
    this.#level = level;
    this.#changes.push({ turn: this.#turn, level, why });
    this.#onChange?.(this.snapshot());
  }

  /** One tool turn finished. `stalled` is the progress tracker's verdict for it. */
  noteTurn(stalled: boolean, signal: TurnSignal = {}): void {
    this.#turn++;
    if (this.#fixed) return;
    if (this.#ladder) {
      if (stalled) { this.#failures = 0; this.#calm = 0; this.#up('the run stopped making progress'); } else if (signal.error || signal.uncertain) {
        this.#calm = 0;
        this.#failures++;
        if (this.#failures >= 2) { this.#failures = 0; this.#up('two failed attempts in a row'); } else this.#onChange?.(this.snapshot());
      } else {
        if (this.#failures) { this.#failures = 0; this.#onChange?.(this.snapshot()); }
        // A raised level that has been working steps back down one, never below what the task asked for.
        if (this.#level !== this.#floor && ++this.#calm >= LADDER_CALM_TO_STEP_DOWN) {
          this.#calm = 0;
          this.#set(this.#level === 'max' ? 'high' : 'none', `${LADDER_CALM_TO_STEP_DOWN} turns of progress`);
        }
      }
      return;
    }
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
