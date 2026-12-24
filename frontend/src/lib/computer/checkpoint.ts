/**
 * The hand-over checkpoint, like an AGENTS.md for one piece of work: whichever part of Xroga reads it next (Builder, the
 * computer agent, the browser extension, a resumed run) learns at once what the goal is, what is done, what remains, where
 * the results are and what to do next. It is structured, not trimmed: nothing is cut to a length, items are only added,
 * ticked off or removed, so the next worker never repeats work and never has to be sent the whole conversation.
 */
export interface Checkpoint { goal: string; done: string[]; remaining: string[]; artifacts: string[]; blocked: string[] }
const empty = (): Checkpoint => ({ goal: '', done: [], remaining: [], artifacts: [], blocked: [] });
let state: Checkpoint = empty();

/** Kept per account in this browser, so a reload or a crash does not lose where a long task had got to. */
let kept: { key: string; store: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> } | undefined;
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);
const keep = () => { try { if (kept) kept.store.setItem(kept.key, JSON.stringify(state)); } catch { /* storage may be full or closed */ } };

export function setCheckpointOwner(owner: string, store: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = localStorage): void {
  const key = owner ? `xroga_checkpoint_v1:${owner}` : '';
  if (key === (kept?.key ?? '')) return;
  // What one account was doing is never shown to the next one.
  state = empty();
  kept = key ? { key, store } : undefined;
  try {
    const saved = JSON.parse(kept?.store.getItem(key) ?? 'null') as Partial<Checkpoint> | null;
    if (saved) state = { goal: typeof saved.goal === 'string' ? saved.goal : '', done: strings(saved.done), remaining: strings(saved.remaining), artifacts: strings(saved.artifacts), blocked: strings(saved.blocked) };
  } catch { /* an unreadable note is left behind */ }
}

const add = (list: string[], item: string) => { const clean = item.replace(/\s+/g, ' ').trim(); return clean && !list.includes(clean) ? [...list, clean] : list; };

/** A new request starts a new checkpoint once the last piece of work is finished. While something is still left or
 *  blocked, a follow-up such as "continue" keeps it. Artifacts survive, since files stay where they are. */
export function beginGoal(goal: string): void {
  const clean = goal.replace(/\s+/g, ' ').trim();
  if (!clean || clean === state.goal || state.remaining.length || state.blocked.length) return;
  state = { ...empty(), goal: clean, artifacts: state.artifacts };
  keep();
}
/** Something finished: it moves off the remaining list. */
export function markDone(item: string, artifact?: string): void {
  const clean = item.replace(/\s+/g, ' ').trim();
  if (!clean) return;
  state = { ...state, done: add(state.done, clean), artifacts: artifact ? add(state.artifacts, artifact) : state.artifacts, blocked: [] };
  keep();
}
export function setRemaining(items: string[]): void { state = { ...state, remaining: items.reduce(add, [] as string[]) }; keep(); }
export function markBlocked(reason: string): void { state = { ...state, blocked: add([], reason) }; keep(); }
export function addArtifact(item: string): void { state = { ...state, artifacts: add(state.artifacts, item) }; keep(); }
export const checkpoint = (): Readonly<Checkpoint> => state;
export function clearCheckpoint(): void { state = empty(); dropTask(); try { if (kept) kept.store.removeItem(kept.key); } catch { /* nothing to remove */ } }

/** The block the next worker reads first. Empty until there is something to say. A goal alone is the request the worker is
 *  given anyway: sent as a hand-over with "nothing is left", it made the model begin a new task by believing it was done. */
export function renderCheckpoint(): string[] {
  const started = state.done.length || state.remaining.length || state.blocked.length;
  if (!started && !state.artifacts.length) return [];
  const list = (title: string, items: string[]) => items.length ? `${title}\n${items.map(item => `- ${item}`).join('\n')}` : '';
  const next = state.blocked.length ? `Resolve what is blocked, or tell the person exactly what they must do: ${state.blocked[0]}`
    : state.remaining.length ? state.remaining[0]! : !started ? 'Nothing has been done for this goal yet. The results listed are from other work.' : 'Nothing is left unless the new request asks for more.';
  return [[
    'HAND-OVER CHECKPOINT (written by the part of Xroga that worked before you; read it first. If this request continues that work, go on from Next and never redo Done; if it is about something else, leave it alone)',
    state.goal ? `Goal: ${state.goal}` : '',
    list('Done:', state.done), list('Remaining:', state.remaining), list('Results and where they are:', state.artifacts), list('Blocked:', state.blocked),
    `Next: ${next}`,
  ].filter(Boolean).join('\n')];
}

/** The steps of the task in hand, kept so a closed or reloaded page does not start it again from nothing. */
/** `live` is when a step was last saved while the task was still running; 0 once it ended with a message. */
/** `runId` names the task for as long as it lives: a resume after a closed page, a reload or a lost connection keeps it, so it is one task and not a new one. */
export interface SavedTask { request: string; runId?: string; /** Steps noted in the lasting record so far. */ logged?: number; turns: Array<{ tool: string; args: Record<string, unknown>; result: string }>; live?: number }
const taskKey = () => (kept ? `${kept.key}:task` : '');
export function keepTask(task: SavedTask): void { try { if (kept) kept.store.setItem(taskKey(), JSON.stringify({ live: Date.now(), ...task })); } catch { /* storage may be full or unavailable */ } }
const readTask = (): SavedTask | null => { try { return JSON.parse((kept && kept.store.getItem(taskKey())) || 'null') as SavedTask | null; } catch { return null; } };
/** The task ended and said why: its steps stay for "continue", but it does not start again by itself. */
export function pauseTask(): void { const task = readTask(); if (task) keepTask({ ...task, live: 0 }); }
/** A task cut off while running (page closed or reloaded, power or connection lost). */
export function interruptedTask(): string | undefined {
  const task = readTask();
  return task?.live && task.turns?.length ? task.request : undefined;
}
/** Given a request, only that task's steps are removed: another conversation's unfinished one stays. */
export function dropTask(request?: string): void {
  try {
    if (!kept) return;
    if (request && (JSON.parse(kept.store.getItem(taskKey()) || 'null') as SavedTask | null)?.request !== request) return;
    kept.store.removeItem(taskKey());
  } catch { /* nothing to remove */ }
}
/** The steps to carry on from: for the same request again, or when the person says to continue. */
export function savedTask(request: string): SavedTask | undefined {
  try {
    const task = JSON.parse((kept && kept.store.getItem(taskKey())) || 'null') as SavedTask | null;
    const same = (text: string) => text.trim().toLowerCase();
    return task?.turns?.length && (same(task.request) === same(request) || /^(continue|resume|carry on|go on)\b.{0,20}$/i.test(request.trim())) ? task : undefined;
  } catch { return undefined; }
}

/** What a task of this conversation that was stopped had already done, for the message that follows it: without it, the next
 *  worker looks again for the same programs and files (live run, 2026-12-23). Its own steps only, each once, the latest kept. */
export function stoppedTask(request: string, earlier: string[], describe: (tool: string, args: Record<string, unknown>) => string): string[] {
  const task = readTask();
  if (!task?.turns?.length || task.request === request || !earlier.some(line => line.includes(`Person: ${task.request.trim()}`))) return [];
  const steps = new Map<string, string>();
  for (const turn of task.turns) {
    if (turn.tool === 'info' && !Object.keys(turn.args).length) continue;
    const what = describe(turn.tool, turn.args).replace(/\s+/g, ' ').slice(0, 400);
    steps.delete(what);
    steps.set(what, turn.result.startsWith('Failed:') ? 'failed' : 'worked');
  }
  if (!steps.size) return [];
  return [`Fact: an earlier task of this chat was stopped before it ended: "${task.request.slice(0, 500)}". Its files are still there. What it did, so that nothing is looked for or made again (each once, latest last):\n${[...steps].slice(-20).map(([what, how]) => `- ${what} (${how})`).join('\n')}`];
}
