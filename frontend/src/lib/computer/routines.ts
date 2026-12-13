/**
 * Replay: a task that went straight is kept as its exact actions, and the same request runs them again without
 * asking the model for each one (idea: OpenAdapt's "record once, replay without a model"; written for Xroga).
 * A replayed action goes through the same permission checks as the first time, the first one that fails or changes
 * nothing hands the task back to the model, and the model always checks the result before it is called done.
 * Kept only on this browser, and wiped when the signed-in user changes.
 */
import type { Turn } from './agent';

export const ROUTINES_KEY = 'xroga-computer-routines';
const LAST_KEY = `${ROUTINES_KEY}-last`;
const MAX = 30;
const MAX_CHARS = 20_000;
export interface Step { tool: string; args: Record<string, unknown> }
/** said: the words as written; slots: the values in them that the steps use, so the same job runs with new ones. */
interface Slot { value: string; kind: 'quoted' | 'file' | 'number' }
interface Entry { request: string; steps: Step[]; said?: string; slots?: Slot[]; name?: string }
type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Only looking: left out of a replay, because the model checks the end result itself. */
const LOOKING = ['info', 'list', 'read', 'search', 'largest', 'duplicates', 'document', 'processes', 'windows', 'screen', 'see', 'look', 'ocr', 'displays', 'selfcheck', 'registry', 'output'];
/** Safe to do the same way twice. Anything else (deleting, stopping programs, picture clicks, other workers) is decided afresh. */
const ACTIONS = ['table', 'mkdir', 'write', 'edit', 'move', 'copy', 'zip', 'unzip', 'open', 'window', 'wait', 'keys', 'type', 'click', 'run', 'clipboard'];
/** What these showed was that day's data; writing or typing something made from it cannot be repeated. */
const CONTENT = ['read', 'document', 'clipboard', 'output', 'table'];
/** What these showed are names of things found that day. */
const FINDING = ['list', 'search', 'largest', 'duplicates', 'processes', 'run', 'read', 'document'];

const key = (request: string) => request.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 2_000);
const parsed = (result: string): Record<string, unknown> => { try { const value = JSON.parse(result); return value && typeof value === 'object' ? value : {}; } catch { return {}; } };
const read = (store: Pick<Storage, 'getItem'>): Entry[] => {
  try { const value = JSON.parse(store.getItem(ROUTINES_KEY) ?? '[]'); return Array.isArray(value) ? value : []; } catch { return []; }
};
const write = (entries: Entry[], store: Store) => { try { store.setItem(ROUTINES_KEY, JSON.stringify(entries.slice(0, MAX))); return true; } catch { return false; } };

/** File and folder names a look turned up, however the tool wrote them. */
function found(result: string): string[] {
  const names: string[] = [];
  for (const match of result.matchAll(/"(?:name|path)":"((?:[^"\\]|\\.)*)"/g)) names.push(match[1]!.split(/\\\\|\//).pop()!);
  for (const match of result.matchAll(/[^\s"\\/:*?<>|]+\.[A-Za-z0-9]{2,5}\b/g)) names.push(match[0]);
  return names.filter(name => name.length >= 3).map(name => name.toLowerCase());
}

/** The actions of a run in a form that can be repeated, or nothing when it cannot be done safely. */
function repeatable(request: string, turns: Turn[]): Step[] | undefined {
  const asked = key(request);
  const steps: Step[] = [];
  const discovered = new Set<string>();
  const controls = new Map<number, string>();
  let window = '';
  let sawContent = false;
  let printed = false;
  for (const turn of turns) {
    if (/^Failed:|"exit(?:Code)?":\s*-?[1-9]|"running":true|"verified":false/.test(turn.result)) return undefined;
    const looking = LOOKING.includes(turn.tool) || (turn.tool === 'clipboard' && turn.args.text === undefined) || (turn.tool === 'table' && turn.args.row === undefined);
    if (turn.tool === 'screen') {
      window = String(turn.args.window ?? '');
      controls.clear();
      const listed = parsed(turn.result).controls;
      for (const control of Array.isArray(listed) ? listed as Array<{ id?: number; name?: string }> : []) if (typeof control.id === 'number' && control.name) controls.set(control.id, control.name);
    }
    if (CONTENT.includes(turn.tool) && looking) sawContent = true;
    if (looking) {
      if (FINDING.includes(turn.tool)) for (const name of found(turn.result)) discovered.add(name);
      continue;
    }
    if (!ACTIONS.includes(turn.tool)) return undefined;
    if (sawContent && ['write', 'edit', 'type', 'clipboard', 'run'].includes(turn.tool)) return undefined;
    // What a command printed is also that day's data: text written after it may have been made from it.
    if (printed && ['write', 'edit', 'type', 'clipboard'].includes(turn.tool)) return undefined;
    let args = { ...turn.args };
    if ((turn.tool === 'click' || turn.tool === 'type') && typeof args.id === 'number') {
      const name = turn.tool === 'click' ? String(args.name ?? '') : controls.get(args.id);
      if (!name || !window) return undefined;
      delete args.id;
      args = { window, ...args, name };
    }
    // A name seen in a look, not said by the person, would be a different one next time.
    const text = JSON.stringify(args).toLowerCase();
    for (const name of discovered) if (text.includes(name) && !asked.includes(name)) return undefined;
    steps.push({ tool: turn.tool, args });
    // A command can print names that later steps use.
    if (turn.tool === 'run') {
      for (const name of found(turn.result)) discovered.add(name);
      printed ||= Boolean(String(parsed(turn.result).output ?? '').trim());
    }
  }
  return steps.length && JSON.stringify(steps).length <= MAX_CHARS ? steps : undefined;
}

const said = (request: string) => request.trim().replace(/\s+/g, ' ').slice(0, 2_000);
const PATTERN: Record<Slot['kind'], string> = { quoted: '([^"“”]{1,200}?)', file: '([^\\s"“”\\\\/]{1,120}\\.[A-Za-z0-9]{2,5})', number: '(\\d{1,12})' };
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** A number only as a whole number: "12" is not part of "2012". */
const whole = (slot: Slot) => slot.kind === 'number' ? new RegExp(`(?<!\\d)${slot.value}(?!\\d)`, 'g') : new RegExp(literal(slot.value), 'g');

/** Quoted text, file names and numbers in the request that the saved steps actually use (OpenAdapt's parameters). */
function slotsOf(request: string, steps: Step[]): Slot[] {
  const used = JSON.stringify(steps.map(step => step.args));
  const found: Slot[] = [];
  for (const match of request.matchAll(/["“]([^"“”]{2,200})["”]|([^\s"“”\\/]+\.[A-Za-z0-9]{2,5})\b|(?<![\w.])(\d{1,12})(?![\w.])/g)) {
    const value = match[1] ?? match[2] ?? match[3]!;
    const kind = match[1] ? 'quoted' : match[2] ? 'file' : 'number';
    if (!found.some(slot => slot.value === value) && whole({ value, kind }).test(used)) found.push({ value, kind });
  }
  return found.slice(0, 6);
}

/** The saved steps with this request's values in place, when it is the same sentence apart from those values. */
function filled(entry: Entry, request: string): Step[] | undefined {
  if (!entry.said || !entry.slots?.length) return undefined;
  const order: number[] = [];
  const parts = entry.said.split(new RegExp(`(${entry.slots.map(slot => whole(slot).source).join('|')})`));
  const pattern = parts.map((part, at) => {
    if (at % 2 === 0) return literal(part);
    const index = entry.slots!.findIndex(slot => slot.value === part);
    order.push(index);
    return PATTERN[entry.slots![index]!.kind];
  }).join('');
  // With little left that must match, a different job would look like the same one.
  if (parts.filter((_, at) => at % 2 === 0).join('').replace(/\W/g, '').length < 10) return undefined;
  const match = new RegExp(`^${pattern}$`, 'i').exec(said(request));
  if (!match) return undefined;
  const now = new Map<number, string>();
  for (const [at, index] of order.entries()) {
    const value = match[at + 1]!;
    if (now.has(index) && now.get(index) !== value) return undefined;
    now.set(index, value);
  }
  const swap = (value: unknown): unknown => typeof value === 'string'
    // Through a marker, so one new value is never taken for another old one.
    ? [...now.keys()].reduce((text, index) => text.split(`\u0000${index}\u0000`).join(now.get(index)!), [...now.keys()].reduce((text, index) => text.replace(whole(entry.slots![index]!), `\u0000${index}\u0000`), value))
    : typeof value === 'number' ? ([...now.keys()].find(index => entry.slots![index]!.value === String(value)) === undefined ? value : Number(now.get([...now.keys()].find(index => entry.slots![index]!.value === String(value))!)))
      : Array.isArray(value) ? value.map(swap)
        : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([name, inner]) => [name, swap(inner)])) : value;
  return entry.steps.map(step => ({ tool: step.tool, args: swap(step.args) as Record<string, unknown> }));
}

export function saveRoutine(request: string, turns: Turn[], store: Store = localStorage): boolean {
  // Two or three words ("do it", "again please") mean different things at different times.
  const steps = key(request).split(' ').length >= 3 ? repeatable(request, turns) : undefined;
  if (!steps) { forgetRoutine(request, store); try { store.setItem(LAST_KEY, ''); } catch { /* storage may be unavailable */ } return false; }
  const entries = read(store);
  const before = entries.find(entry => entry.request === key(request));
  try { store.setItem(LAST_KEY, key(request)); } catch { /* storage may be unavailable */ }
  return write(kept([{ request: key(request), steps, said: said(request), slots: slotsOf(said(request), steps), name: before?.name }, ...entries.filter(entry => entry.request !== key(request))]), store);
}

/** Jobs the person named are never pushed out by newer ones. */
const kept = (entries: Entry[]) => [...entries.filter(entry => entry.name), ...entries.filter(entry => !entry.name)];

const SAVE_AS = /^(?:please )?(?:save|remember|keep) (?:this|that|it|the last (?:one|task|job)) as ["“']?(.{2,60}?)["”']?(?: routine)?[.!]?$/i;
const RUN_NAMED = /^(?:please )?(?:run|do|start|repeat|play) (?:my |the )?["“']?(.{2,60}?)["”']?(?: routine)?(?: again)?[.!]?$/i;

/**
 * "Save this as morning setup" names the job that last went through. The answer to say, or nothing when the
 * message is not that.
 */
export function nameRoutine(request: string, store: Store = localStorage): string | undefined {
  const name = SAVE_AS.exec(said(request))?.[1]?.trim();
  if (!name) return undefined;
  const entries = read(store);
  const [last] = entries.filter(entry => entry.request === store.getItem(LAST_KEY));
  if (!last) return 'There is no finished job to save yet. Jobs that only looked, deleted something or could not be repeated safely are not saved.';
  last.name = key(name);
  write(kept([last, ...entries.filter(entry => entry !== last && entry.name !== last.name)]), store);
  return `Saved. Say "run ${name}" to do it again.`;
}

export function routineFor(request: string, store: Pick<Storage, 'getItem'> = localStorage): Step[] | undefined {
  const entries = read(store);
  const asked = RUN_NAMED.exec(said(request))?.[1];
  const named = asked && entries.find(entry => entry.name === key(asked));
  if (named) return named.steps;
  const exact = entries.find(entry => entry.request === key(request));
  if (exact) return exact.steps;
  for (const entry of entries) { const steps = filled(entry, request); if (steps) return steps; }
  return undefined;
}

export function forgetRoutine(request: string, store: Store = localStorage): void {
  const entries = read(store);
  const rest = entries.filter(entry => entry.request !== key(request));
  if (rest.length !== entries.length) write(rest, store);
}
