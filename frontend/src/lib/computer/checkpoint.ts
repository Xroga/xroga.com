/**
 * The hand-over checkpoint, like an AGENTS.md for one piece of work: whichever part of Xroga reads it next (Builder, the
 * computer agent, the browser extension, a resumed run) learns at once what the goal is, what is done, what remains, where
 * the results are and what to do next. It is structured, not trimmed: nothing is cut to a length, items are only added,
 * ticked off or removed, so the next worker never repeats work and never has to be sent the whole conversation.
 */
export interface Checkpoint { goal: string; done: string[]; remaining: string[]; artifacts: string[]; blocked: string[] }
const empty = (): Checkpoint => ({ goal: '', done: [], remaining: [], artifacts: [], blocked: [] });
let state: Checkpoint = empty();

const add = (list: string[], item: string) => { const clean = item.replace(/\s+/g, ' ').trim(); return clean && !list.includes(clean) ? [...list, clean] : list; };

/** A new request starts a new checkpoint; the same request carries on. Artifacts survive, since files stay where they are. */
export function beginGoal(goal: string): void {
  const clean = goal.replace(/\s+/g, ' ').trim();
  if (!clean || clean === state.goal) return;
  state = { ...empty(), goal: clean, artifacts: state.artifacts };
}
/** Something finished: it moves off the remaining list. */
export function markDone(item: string, artifact?: string): void {
  const clean = item.replace(/\s+/g, ' ').trim();
  if (!clean) return;
  state = { ...state, done: add(state.done, clean), artifacts: artifact ? add(state.artifacts, artifact) : state.artifacts, blocked: [] };
}
export function setRemaining(items: string[]): void { state = { ...state, remaining: items.reduce(add, [] as string[]) }; }
export function markBlocked(reason: string): void { state = { ...state, blocked: add([], reason) }; }
export function addArtifact(item: string): void { state = { ...state, artifacts: add(state.artifacts, item) }; }
export const checkpoint = (): Readonly<Checkpoint> => state;
export function clearCheckpoint(): void { state = empty(); }

/** The block the next worker reads first. Empty until there is something to say. */
export function renderCheckpoint(): string[] {
  if (!state.goal && !state.done.length && !state.remaining.length && !state.blocked.length) return [];
  const list = (title: string, items: string[]) => items.length ? `${title}\n${items.map(item => `- ${item}`).join('\n')}` : '';
  const next = state.blocked.length ? `Resolve what is blocked, or tell the person exactly what they must do: ${state.blocked[0]}`
    : state.remaining.length ? state.remaining[0]! : 'Nothing is left unless the new request asks for more.';
  return [[
    'HAND-OVER CHECKPOINT (written by the part of Xroga that worked before you; read it first, continue from Next, never redo Done)',
    state.goal ? `Goal: ${state.goal}` : '',
    list('Done:', state.done), list('Remaining:', state.remaining), list('Results and where they are:', state.artifacts), list('Blocked:', state.blocked),
    `Next: ${next}`,
  ].filter(Boolean).join('\n')];
}
