/**
 * The task-level record of pointer actions on a painted page. Every action gets an id, a state (EXECUTING until its result is judged, then VERIFIED when the picture changed
 * or NO_EFFECT when it did not), and a signature of what it did. A drawing or move that was VERIFIED must not be sent again unchanged: the editor would hold two of the same
 * shape and the model would believe it had made progress. A repeat is allowed after something that can take the work back (undo, delete) or after a failed (NO_EFFECT) try.
 */
export type ActionState = 'EXECUTING' | 'VERIFIED' | 'NO_EFFECT';
export interface LedgerEntry { id: number; signature: string; state: ActionState }

const UNDOING = new Set(['Control+Z', 'Ctrl+Z', 'Delete', 'Backspace', 'Control+Shift+Z']);

export class PointerLedger {
  #entries: LedgerEntry[] = [];
  #next = 1;

  get entries(): readonly LedgerEntry[] {
    return this.#entries;
  }

  /** The signature of a shape-making or moving canvas action, or undefined for anything that is not one (clicks, keys, typing). */
  static signature(args: Record<string, unknown>): string | undefined {
    const action = String(args.action ?? '');
    if (action !== 'drag' && action !== 'move') return undefined;
    const pt = (v: unknown): string | undefined => (Array.isArray(v) && v.length === 2 ? v.map(n => Number(n).toFixed(2)).join(',') : undefined);
    const from = pt(args.at) ?? pt(args.from) ?? pt(args.px);
    const to = pt(args.to) ?? pt(args.toPx);
    if (!from || !to) return undefined;
    return [action, String(args.tool ?? ''), from, to, String(args.fill ?? '')].join('|');
  }

  /** The reason a drag or move is refused as a repeat of one that already worked, or undefined when it may go. */
  duplicate(signature: string): string | undefined {
    const done = this.#entries.find(e => e.signature === signature && e.state === 'VERIFIED');
    if (!done) return undefined;
    return 'Refused, nothing was sent: this exact drag (same tool, start, end and colour) already worked as action ' + done.id + ' and nothing has taken it back since, so sending it again would only stack a second copy. If it must be redrawn, undo it first (Control+Z) or draw elsewhere.';
  }

  begin(signature: string): number {
    const id = this.#next++;
    this.#entries.push({ id, signature, state: 'EXECUTING' });
    if (this.#entries.length > 200) this.#entries.shift();
    return id;
  }

  judge(id: number, changed: boolean): void {
    const e = this.#entries.find(x => x.id === id);
    if (e) e.state = changed ? 'VERIFIED' : 'NO_EFFECT';
  }

  /** A key that can take work back lets verified actions be repeated. */
  noteKey(chord: string): void {
    if (UNDOING.has(chord)) for (const e of this.#entries) if (e.state === 'VERIFIED') e.state = 'NO_EFFECT';
  }
}
