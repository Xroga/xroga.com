/**
 * The hand-over checkpoint, like an AGENTS.md for one piece of work: whichever part of Xroga reads it next (Builder, the
 * computer agent, the browser extension, a resumed run) learns at once what the goal is, what is done, what remains, where
 * the results are and what to do next. It is structured, not trimmed: nothing is cut to a length, items are only added,
 * ticked off or removed, so the next worker never repeats work and never has to be sent the whole conversation.
 */
export interface Checkpoint { goal: string; done: string[]; remaining: string[]; artifacts: string[]; blocked: string[] }
const empty = (): Checkpoint => ({ goal: '', done: [], remaining: [], artifacts: [], blocked: [] });

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
/** The notes of one chat. Work that goes on after its chat was left keeps writing in its own, not in the chat now open. */
export interface Notes { state: Checkpoint; kept?: { key: string; store: Store } }
let open: Notes = { state: empty() };
const held = new Map<string, { notes: Notes; by: number }>();
/** The notes of the chat now open, held for a piece of work until it ends. */
export function holdNotes(): { notes: Notes; release(): void } {
  const notes = open, key = notes.kept?.key;
  if (!key) return { notes, release: () => undefined };
  const entry = held.get(key) ?? { notes, by: 0 };
  entry.by += 1;
  held.set(key, entry);
  return { notes, release: () => { entry.by -= 1; if (!entry.by && held.get(key) === entry) held.delete(key); } };
}

/** Kept per account in this browser, so a reload or a crash does not lose where a long task had got to. */
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);
const keep = (at: Notes) => { try { if (at.kept) at.kept.store.setItem(at.kept.key, JSON.stringify(at.state)); } catch { /* storage may be full or closed */ } };

export function setCheckpointOwner(owner: string, store: Store = localStorage): void {
  const key = owner ? `xroga_checkpoint_v1:${owner}` : '';
  if (key === (open.kept?.key ?? '')) return;
  const working = held.get(key);
  if (working) { open = working.notes; return; }
  // What one account was doing is never shown to the next one.
  open = { state: empty(), kept: key ? { key, store } : undefined };
  try {
    const saved = JSON.parse(open.kept?.store.getItem(key) ?? 'null') as Partial<Checkpoint> | null;
    if (saved) open.state = { goal: typeof saved.goal === 'string' ? saved.goal : '', done: strings(saved.done), remaining: strings(saved.remaining), artifacts: strings(saved.artifacts), blocked: strings(saved.blocked) };
  } catch { /* an unreadable note is left behind */ }
}

const add = (list: string[], item: string) => { const clean = item.replace(/\s+/g, ' ').trim(); return clean && !list.includes(clean) ? [...list, clean] : list; };

/** A new request starts a new checkpoint once the last piece of work is finished. While something is still left or
 *  blocked, a follow-up such as "continue" keeps it. Artifacts survive, since files stay where they are. */
export function beginGoal(goal: string, at: Notes = open): void {
  const clean = goal.replace(/\s+/g, ' ').trim();
  if (!clean || clean === at.state.goal || at.state.remaining.length || at.state.blocked.length) return;
  at.state = { ...empty(), goal: clean, artifacts: at.state.artifacts };
  keep(at);
}
/** Something finished: it moves off the remaining list. */
export function markDone(item: string, artifact?: string, at: Notes = open): void {
  const clean = item.replace(/\s+/g, ' ').trim();
  if (!clean) return;
  at.state = { ...at.state, done: add(at.state.done, clean), artifacts: artifact ? add(at.state.artifacts, artifact) : at.state.artifacts, blocked: [] };
  keep(at);
}
export function setRemaining(items: string[], at: Notes = open): void { at.state = { ...at.state, remaining: items.reduce(add, [] as string[]) }; keep(at); }
export function markBlocked(reason: string, at: Notes = open): void { at.state = { ...at.state, blocked: add([], reason) }; keep(at); }
export function addArtifact(item: string, at: Notes = open): void { at.state = { ...at.state, artifacts: add(at.state.artifacts, item) }; keep(at); }
export const checkpoint = (at: Notes = open): Readonly<Checkpoint> => at.state;
export function clearCheckpoint(at: Notes = open): void { at.state = empty(); dropTask(undefined, at); try { if (at.kept) at.kept.store.removeItem(at.kept.key); } catch { /* nothing to remove */ } }

/** The block the next worker reads first. Empty until there is something to say. A goal alone is the request the worker is
 *  given anyway: sent as a hand-over with "nothing is left", it made the model begin a new task by believing it was done. */
export function renderCheckpoint(at: Notes = open): string[] {
  const started = at.state.done.length || at.state.remaining.length || at.state.blocked.length;
  if (!started && !at.state.artifacts.length) return [];
  const list = (title: string, items: string[]) => items.length ? `${title}\n${items.map(item => `- ${item}`).join('\n')}` : '';
  const next = at.state.blocked.length ? `Resolve what is blocked, or tell the person exactly what they must do: ${at.state.blocked[0]}`
    : at.state.remaining.length ? at.state.remaining[0]! : !started ? 'Nothing has been done for this goal yet. The results listed are from other work.' : 'Nothing is left unless the new request asks for more.';
  return [[
    'HAND-OVER CHECKPOINT (written by the part of Xroga that worked before you; read it first. If this request continues that work, go on from Next and never redo Done; if it is about something else, leave it alone)',
    at.state.goal ? `Goal: ${at.state.goal}` : '',
    list('Done:', at.state.done), list('Remaining:', at.state.remaining), list('Results and where they are:', at.state.artifacts), list('Blocked:', at.state.blocked),
    `Next: ${next}`,
  ].filter(Boolean).join('\n')];
}

/** The steps of the task in hand, kept so a closed or reloaded page does not start it again from nothing. */
/** `live` is when a step was last saved while the task was still running; 0 once it ended with a message. */
/** `runId` names the task for as long as it lives: a resume after a closed page, a reload or a lost connection keeps it, so it is one task and not a new one. */
export interface SavedTask { request: string; runId?: string; /** Steps noted in the lasting record so far. */ logged?: number; turns: Array<{ tool: string; args: Record<string, unknown>; result: string }>; live?: number;
  /** The computer holds a copy to go on with if the page closes, so there is something to collect even before a first step. */
  away?: boolean }
const taskKey = (at: Notes) => (at.kept ? `${at.kept.key}:task` : '');
export function keepTask(task: SavedTask, at: Notes = open): void { try { if (at.kept) at.kept.store.setItem(taskKey(at), JSON.stringify({ live: Date.now(), ...task })); } catch { /* storage may be full or unavailable */ } }
const readTask = (at: Notes): SavedTask | null => { try { return JSON.parse((at.kept && at.kept.store.getItem(taskKey(at))) || 'null') as SavedTask | null; } catch { return null; } };
/** The task ended and said why: its steps stay for "continue", but it does not start again by itself. */
export function pauseTask(at: Notes = open): void { const task = readTask(at); if (task) keepTask({ ...task, live: 0 }, at); }
/** A task cut off while running (page closed or reloaded, power or connection lost). */
export function interruptedTask(at: Notes = open): string | undefined {
  const task = readTask(at);
  return task?.live && (task.turns?.length || task.away) ? task.request : undefined;
}
/** What Xroga itself sends to go on with a task that was cut off. Shown as a short line, not as words of the person. */
export const CARRY_ON = 'Continue where you stopped';
/**
 * Whether this page may carry on the cut-off task now. Asked by every open tab, so the first one takes it. A task that was cut off
 * again after getting further is taken up at once; one that got no further is tried again later each time, up to five minutes apart.
 */
export function claimCarryOn(now = Date.now(), at: Notes = open): boolean {
  const task = readTask(at);
  if (!at.kept || !task?.live) return false;
  const key = `${at.kept.key}:carry`, mark = `${task.runId ?? ''}:${task.live}`;
  let last: { mark?: string; tries?: number; at?: number } = {};
  try { last = JSON.parse(at.kept.store.getItem(key) ?? '{}') as typeof last; } catch { /* an unreadable note counts as none */ }
  const tries = last.mark === mark ? last.tries ?? 1 : 0;
  if (tries && now - (last.at ?? 0) < Math.min(15_000 * 2 ** (tries - 1), 300_000)) return false;
  try { at.kept.store.setItem(key, JSON.stringify({ mark, tries: tries + 1, at: now })); } catch { return false; }
  return true;
}
/** Given a request, only that task's steps are removed: another conversation's unfinished one stays. */
export function dropTask(request?: string, at: Notes = open): void {
  try {
    if (!at.kept) return;
    if (request && (JSON.parse(at.kept.store.getItem(taskKey(at)) || 'null') as SavedTask | null)?.request !== request) return;
    at.kept.store.removeItem(taskKey(at));
  } catch { /* nothing to remove */ }
}
/** The steps to carry on from: for the same request again, or when the person says to continue. */
export function savedTask(request: string, at: Notes = open): SavedTask | undefined {
  try {
    const task = JSON.parse((at.kept && at.kept.store.getItem(taskKey(at))) || 'null') as SavedTask | null;
    const same = (text: string) => text.trim().toLowerCase();
    return (task?.turns?.length || task?.away) && (same(task.request) === same(request) || /^(continue|resume|carry on|go on)\b.{0,20}$/i.test(request.trim())) ? task : undefined;
  } catch { return undefined; }
}

/** What a task of this conversation that was stopped had already done, for the message that follows it: without it, the next
 *  worker looks again for the same programs and files (live run, 2026-12-23). Its own steps only, each once, the latest kept. */
export function stoppedTask(request: string, earlier: string[], describe: (tool: string, args: Record<string, unknown>) => string, at: Notes = open): string[] {
  const task = readTask(at);
  if (!task?.turns?.length || task.request === request || !earlier.some(line => line.includes(`Person: ${task.request.trim()}`))) return [];
  const steps = new Map<string, string>();
  for (const turn of task.turns) {
    if (turn.tool === 'info' && !Object.keys(turn.args).length) continue;
    const what = describe(turn.tool, turn.args).replace(/\s+/g, ' ').slice(0, 400);
    steps.delete(what);
    steps.set(what, turn.result.startsWith('Failed:') ? 'failed' : 'worked');
  }
  if (!steps.size) return [];
  return [`Fact: an earlier task of this chat was stopped before it ended: "${task.request.slice(0, 4_000)}". Its files are still there. What it did, so that nothing is looked for or made again (each once, latest last):\n${[...steps].slice(-20).map(([what, how]) => `- ${what} (${how})`).join('\n')}`];
}
