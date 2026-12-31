/**
 * The task loop for the reader's computer (RFC-002). It holds no authority: the server says what to try next, the
 * local helper decides whether it may run, and only the reader's own click marks a call as approved.
 */
export type Outcome = 'complete' | 'partial' | 'blocked' | 'question';
export type Reply = { about?: string; tool?: string; args?: Record<string, unknown>; say?: string; as?: string; next?: Line[]; also?: Call[]; after?: Call[]; needs?: Need[]; check?: Check; plan?: string[]; step?: number; done?: string; /** The finished answer, written before the steps ran. Shown only when they prove it. */ then?: string; status?: Outcome; remaining?: string[]; workspace?: boolean };
export type ToolAnswer = { ok: boolean; result?: unknown; error?: string; needsApproval?: boolean; /** Why it is asked, as the computer measured it. */ why?: string | null; /** Nothing was done: this step needs the screen and the person is using it. */ needsScreen?: boolean };
import { Results, type Check, type Clock, type Need } from './finish';
import { advance, fill, fillCall, type Call, type Line } from './program';
import { looksSame } from './sketch';
import { changedPaths, whileHolding } from './fileLock';
import { stepEvidence, stepLabel, type Progress, type StepLabel } from './narration';
import { faultsIn, linesOf, placesOf } from './measure';
import { plainStep } from './history';
import { NOTHING_CHANGED, provenAhead, unchanged, unproven, unread, unsettled } from './proof';

interface Done { name: string; args: Record<string, unknown>; answer: ToolAnswer }
/** The step that follows in the same part, when parts run side by side. */
interface Part { next?: Call }
/** How many further pictures go to the model with the latest one. */
const MORE_PICTURES = 5;
/** How many earlier looks at other files are shown again with a new one. */
const EARLIER_LOOKS = 3;

export interface Turn { tool: string; args: Record<string, unknown>; result: string }

export interface AgentDeps {
  /** `others`: further pictures taken since the last question, when several parts each made one. */
  step(turns: Turn[], signal: AbortSignal, picture?: string, clock?: Clock, others?: string[], broken?: number): Promise<Reply>;
  tool(name: string, args: Record<string, unknown>, approved: boolean, signal: AbortSignal): Promise<ToolAnswer>;
  approve(name: string, args: Record<string, unknown>, signal: AbortSignal): Promise<boolean>;
  /** Starts Xroga's own measurement of a 3D, video or sound file a command has just saved. It only reads. */
  measure?(args: { id: number; folders: string[] }, signal: AbortSignal): Promise<ToolAnswer>;
  onStep(text: string): void;
  /** Short live narration for the thinking view: working out, doing, did. */
  onProgress?(event: Progress): void;
  /** Told about a finished task that went straight, so it can be remembered as a playbook. */
  learn?(turns: Turn[], took: { ms: number; asks: number }, said: boolean): void;
  /** The actions that carried out this same request before: run first, without asking the model for each one. */
  routine?: Array<{ tool: string; args: Record<string, unknown> }>;
  /** Told that a saved action no longer works, so it is not replayed again. */
  routineFailed?(): void;
  /** Told how the task ended, so the hand-over checkpoint says what is done and what remains. */
  finish?(reply: Reply): void;
  pause?(ms: number, signal: AbortSignal): Promise<void>;
  /** A picture as a few brightness values, to notice that a correction changed nothing that can be seen. */
  sketch?(image: string): Promise<number[] | undefined>;
  now?(): number;
  /** Steps already done, when a task cut off by a closed page is taken up again. */
  resume?: Turn[];
  /** Commands go to bash (Mac, Linux) and not to PowerShell. */
  posix?: boolean;
  /** Told where the time went, when the task ends in any way. */
  timed?(clock: Clock): void;
  /** Told each decision, step and wait as it ends, with when it began: the lasting record of the task. */
  trace?(name: string, what: string, state: 'done' | 'failed' | 'stopped', from: number): void;
  /** Told the steps after each one, so they outlive the page. */
  keep?(turns: Turn[]): void;
  /** Words the person sent while the task runs. */
  added?: Added;
}

export interface Added {
  take(): string[];
  waiting(): boolean;
  /** Told as each is given to the task. */
  told?(words: string): void;
}

/** A passing network or server problem must not end a half-done task: a step is asked for again, waiting up to the last pause each time, until it answers or the person presses Stop. */
const STEP_WAITS = [1_000, 3_000, 8_000, 15_000, 30_000];
/** Answers that will not change by asking again: a request refused as it is, signed out, no balance, not allowed, too large. */
const FINAL_STATUS = [400, 401, 402, 403, 404, 413, 422];
/** Written in the workspace's own badge form, so a result looks like the rest of Xroga's answers. */
const BADGES: Partial<Record<Outcome, string>> = { complete: '{=✓ Completed green}', partial: '{=Partly done orange}', blocked: '{=Blocked red}' };
/** Waiting for a long command or a window gives the same answer many times without being stuck. */
const MAY_REPEAT = ['output', 'wait'];
/** A loop is steps that teach nothing new, however differently each is worded. Productive work never adds to this, so a
 *  long task is not limited by it. */
const STUCK_WARN = 6, STUCK_REPORT = 10, STUCK_END = 16;  // only ever more firmly worded: no count ends a task
/** The server counts a step with these words as an attempt that failed (computerStep.ts). */
const baseName = (path: string) => path.split(/[\\/]/).pop() || path;
/** Tools that change a file, after which a command run before may give something new. */
const FILE_CHANGES = ['write', 'edit', 'move', 'copy', 'delete', 'undo', 'unzip'];
export const SAME_PICTURE = 'This picture looks the same as the last time';
const LOOKS = /^(info|list|read|search|largest|duplicates|processes|displays)$/;
/** How long a running command is waited on before the model is asked again: 1 minute, then twice as long, up to 10. */
const FIRST_WAIT_MS = 60_000;
const LONGEST_WAIT_MS = 600_000;
type Job = { exitCode?: number | null; id?: number; running?: boolean; output?: string; /** Uses the processor or moves data, whether it speaks or not. */ working?: boolean; /** It has started and waits to be used: a server or a window. It does not end by itself. */ stands?: string; /** Said by the computer while its memory is nearly full. */ tight?: string };
const QUICK_MS = 25_000;
/** Parts under way side by side: what needs none of them is decided this soon, while they work. */
const PARTS_MS = 8_000;
/** A server or window that is up and has been quiet this long is ready. */
const STANDS_MS = 2_000;
/** The computer connection answers one call at a time, so it is never asked to wait: it answers at once and the
 *  waiting is done here, which lets Stop and other conversations through. */
const unheld = (name: string, args: Record<string, unknown>) => name === 'run' ? { ...args, waitMs: 500 }
  : name === 'output' ? { ...args, waitMs: 0 } : name === 'wait' ? { ...args, seconds: 1 } : args;
/** A command that has stopped on a question is shown to the model at once. */
const ASKS = /(\?|\[[yYnNaA](\/[yYnNaA])+\]|(password|continue|choice|name)\s*:)\s*$/i;
/** The other workers (RFC-003). A job one of them finished is not given to it again, so nothing is built or sent twice. */
const SPECIALISTS = ['build', 'app', 'browser'];

const sleep = (ms: number, signal: AbortSignal) => new Promise<void>((resolve, reject) => {
  if (signal.aborted) return reject(signal.reason);
  const stop = () => { clearTimeout(timer); reject(signal.reason); };
  const timer = setTimeout(() => { signal.removeEventListener('abort', stop); resolve(); }, ms);
  signal.addEventListener('abort', stop, { once: true });
});

const UNUSABLE = 'Your last replies could not be read, so nothing in them was done. Send the next step alone, as one short JSON object: {"tool": ..., "args": ...}. A long text goes into a file in parts (write, then write with "append": true).';

/** A step that has not answered by now is given up on and asked again, so a stuck connection never stops a task. */
export const STEP_MS = 1_200_000;

export async function askStep(deps: AgentDeps, turns: Turn[], signal: AbortSignal, picture?: string, limit = STEP_MS, clock?: Clock, others?: string[]): Promise<Reply> {
  let unusable = 0, unfunded = 0, broken = 0;
  for (let attempt = 0; ; attempt += 1) {
    const own = new AbortController();
    const stop = () => own.abort(signal.reason);
    signal.addEventListener('abort', stop, { once: true });
    let late = false;
    const timer = setTimeout(() => { late = true; own.abort(); }, limit);
    try {
      return await deps.step(trimHistory(unusable >= 2 ? [...turns, { tool: 'info', args: {}, result: UNUSABLE }] : turns), own.signal, picture, clock, others, broken);
    } catch (caught) {
      signal.throwIfAborted();
      const error = late ? Object.assign(new Error('The step took too long to answer.'), { status: 504 }) : caught;
      const status = (error as { status?: number }).status ?? 0;
      // An answer being written beside this one holds part of the balance until it ends, and a refused step costs nothing:
      // it is asked twice more before the balance counts as used up.
      if (FINAL_STATUS.includes(status) && !(status === 402 && (unfunded += 1) <= 2)) throw error;
      // The same question that twice gave nothing usable is asked differently: half-done work is not given up for a badly written reply.
      // Each one is paid for by the person, so a model that cannot be read at all is not asked for ever: the steps are kept for "continue".
      if (/nothing usable/i.test(error instanceof Error ? error.message : '') && (unusable += 1) >= 8) throw error;
      // The service lost this answer or fell silent. Told how often, so that the next try can be a simpler one.
      if (status >= 500 && !/nothing usable/i.test(error instanceof Error ? error.message : '')) broken += 1;
      const wait = status === 402 ? unfunded * 5_000 : STEP_WAITS[Math.min(attempt, STEP_WAITS.length - 1)]!;
      deps.onProgress?.({ phase: 'waiting', what: 'connection' });
      await (deps.pause ?? sleep)(wait, signal);
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
    }
  }
}

/** A task has no step limit: the reader's Stop button and plan balance end it. Only what is sent along is bounded. */
const KEPT_TURNS = 300;
const RESULT_CHARS = 59_000;
/** The whole history travels with each step, so older results are shortened once it grows. */
const HISTORY_CHARS = 160_000;

export function describeCall(name: string, args: Record<string, unknown>): string {
  if (args.again === true) { const { again, ...rest } = args; return `${describeCall(name, rest)} (this was already done once in this task)`; }
  const path = String(args.path ?? '');
  if (name === 'computers') return args.action === 'remove' ? `Stop reaching "${String(args.name ?? '')}" over the internet` : `Let your Xroga account reach this computer over the internet as "${String(args.name ?? '')}"`;
  // Which computer it happens on is part of what is approved.
  if (typeof args.on === 'string' && args.on) { const { on, ...rest } = args; return `On ${on}: ${describeCall(name, rest)}`; }
  // What is approved must be everything that will run: a program's arguments are part of it.
  if (name === 'edit' && Number(args.changes) > 1) return `Edit ${path} (${Number(args.changes)} changes)`;
  if (name === 'open') return `Open: ${String(args.target ?? '')}${args.args ? ` with arguments: ${String(args.args)}` : ''}`;
  if (name === 'run') return `${args.admin === true ? 'Run as administrator' : 'Run'}: ${String(args.command ?? '')}${args.download ? ` (this downloads ${String(args.download)})` : ''}`;
  if (name === 'type') return `Type into ${String(args.window ?? '')}: ${String(args.text ?? '')}`;
  if (name === 'keys') return `Press ${String(args.keys ?? '')} in ${String(args.window ?? '')}`;
  if (name === 'click') {
    const where = args.window ? ` in ${String(args.window)}` : '';
    if (Array.isArray(args.names)) return `Click ${args.names.map(one => `"${String(one)}"`).join(', ')}${where}`;
    if (args.menu) return `Choose the menu ${String(args.menu)}${where}`;
    const state = args.state ? ` to ${String(args.state)}` : '';
    return args.id !== undefined ? `Click "${String(args.name ?? '')}" (control ${String(args.id)})${state}` : `${state ? 'Set' : 'Click'} "${String(args.name ?? '')}"${state}${where}`;
  }
  if (name === 'table') return args.row === undefined ? `Read the table in ${String(args.window ?? '')}` : `Set row ${String(args.row)}, column ${String(args.column ?? '')} to "${String(args.text ?? '')}" in ${String(args.window ?? '')}`;
  if (name === 'screen') return `Look at the window ${String(args.window ?? '')}`;
  if (name === 'windows') return 'Look at the open windows';
  if (name === 'mouse') return `Mouse ${String(args.action ?? 'click')} in ${String(args.window ?? '')} at ${args.id !== undefined ? `control ${String(args.id)}` : `${String(args.x ?? args.px)}, ${String(args.y ?? args.py)}`}${args.action === 'drag' ? Array.isArray(args.path) ? ` through ${args.path.length} places` : ` to ${args.toId !== undefined ? `control ${String(args.toId)}` : `${String(args.toX ?? args.toPx)}, ${String(args.toY ?? args.toPy)}`}` : ''}`;
  if (name === 'look') return `Read what the window ${String(args.window ?? '')} shows (fetches the Pointframe reader, 54 MB, the first time)`;
  if (name === 'input') return `Answer the running command: ${String(args.text ?? '')}`;
  if (name === 'record') return `Record the screen for ${String(args.seconds ?? '?')} seconds${args.path ? ` into ${String(args.path)}` : ' (saved in Videos)'}`;
  if (name === 'ocr') return args.window ? `Read the text in the window ${String(args.window)}` : 'Read the text on the screen';
  if (name === 'displays') return 'Look at the attached screens';
  if (name === 'selfcheck') return 'Check what this computer can do';
  if (name === 'browser') return `Hand to the browser: ${String(args.task ?? '').slice(0, 400)}${typeof args.url === 'string' ? ` (${args.url.slice(0, 200)})` : ''}`;
  if (name === 'skill' && args.ask) return `Look up ${[args.ask].flat().map(String).join('; ')}`;
  if (name === 'skill') return `Look up a published method${args.find ? `: ${String(args.find)}` : ''}`;
  if (name === 'media') { const files = Object.values(args.files && typeof args.files === 'object' ? args.files : {}).map(String).join(', '), jobs = Array.isArray(args.jobs) ? args.jobs.length : 0; return jobs ? `Make ${jobs === 1 ? 'a new file' : `${jobs} new files`}${files ? ` from ${files}` : ''}` : `Look at ${files || 'a video'}`; }
  if (name === 'model') return `${args.name || args.keep ? 'Make a new GLB from' : 'Measure the 3D model'} ${path}`;
  if (name === 'pdf') return `Make new files from ${Object.values(args.files && typeof args.files === 'object' ? args.files : {}).map(String).join(', ') || 'a PDF'}`;
  if (name === 'github') return `Prepare ${String(args.from ?? 'the project')} for your GitHub`;
  if (name === 'app') return `Use your apps: ${String(args.task ?? '').slice(0, 400)}`;
  if (name === 'build') return `Build: ${String(args.task ?? '').slice(0, 400)}`;
  if (name === 'save_build') return `Save the built project to ${String(args.to ?? 'a folder')}`;
  if (name === 'registry') return `Read the registry key ${String(args.path ?? '')}`;
  if (name === 'save_attached') return `Save the attached file ${String(args.name ?? '')} to ${String(args.to ?? 'Downloads')}`;
  if (name === 'see' && args.path) return `Look at the picture ${path}`;
  if (name === 'see') return args.window ? `Take a picture of the window ${String(args.window)}` : 'Take a picture of the screen';
  if (name === 'copy') return `Copy ${path} to ${String(args.to ?? '')}`;
  if (name === 'zip') return `Zip ${path} into ${String(args.to ?? '')}`;
  if (name === 'unzip') return `Unzip ${path} into ${String(args.to ?? '')}`;
  if (name === 'processes') return 'Look at the running programs';
  if (name === 'endprocess') return `Force "${String(args.name ?? '')}" to stop (unsaved work in it is lost)`;
  if (name === 'clipboard') return args.text === undefined ? 'Read the clipboard' : `Put on the clipboard: ${String(args.text)}`;
  if (name === 'undo') return args.list ? 'List the changes that can be undone' : `Undo the last ${Number(args.count) > 1 ? `${Number(args.count)} file changes` : 'file change'}`;
  if (name === 'cover') return args.off ? 'Remove the screen covers' : args.window ? `Cover the window ${String(args.window)}` : args.width ? 'Cover part of the screen' : 'Cover the whole screen';
  if (name === 'share') return args.off ? 'Stop sharing files on the network' : `Share ${String(args.path ?? '')} with other devices on your network`;
  if (name === 'transfer') return args.send !== undefined ? `Send ${String(args.send)} over the internet to your other computers` : args.get !== undefined ? `Get ${String(args.get)} sent from your other computer` : args.remove !== undefined ? `Remove the sent file ${String(args.remove)}` : 'List the files waiting to be fetched';
  if (name === 'layout') return args.save ? `Remember where the windows are as ${String(args.save)}` : args.apply ? `Put the windows back as in ${String(args.apply)}` : args.forget ? `Forget the window layout ${String(args.forget)}` : 'List the saved window layouts';
  if (name === 'window') return `${String(args.action ?? '')} the window ${String(args.window ?? '')}`;
  if (name === 'wait') return `Wait for ${args.usb ? 'the USB drive' : String(args.window ?? args.process ?? args.path ?? '')}`;
  if (name === 'move') return `Move ${path} to ${String(args.to ?? '')}`;
  const verbs: Record<string, string> = { info: 'Look at this computer', list: 'Open', read: 'Read', search: 'Search', largest: 'Measure', duplicates: 'Find duplicates in', write: 'Write', edit: 'Edit', mkdir: 'Create folder', document: 'Read', delete: 'Delete (to Recycle Bin)', output: 'Check the running command', kill: 'Stop the running command' };
  return `${verbs[name] ?? name} ${path}`.trim();
}

/** The short arguments that say where a step worked, so it can be looked up or done again (duckagent's recovery handles). */
const handles = (args: Record<string, unknown>) => Object.fromEntries(['path', 'to', 'command', 'window', 'name', 'id', 'target', 'url', 'find', 'from']
  .filter(key => args[key] !== undefined).map(key => [key, typeof args[key] === 'string' ? (args[key] as string).slice(0, 200) : args[key]]));

/** The first line of the note that stands in for steps left out of what is sent to the model. */
const LEDGER = 'Earlier steps, done and left out of this list to fit:';
const isLedger = (turn: Turn) => turn.tool === 'info' && turn.result.startsWith(LEDGER);
const LEDGER_LINES = 400;

/** Stands for a long result that is in view above already (computerStep.ts reads it). */
const SAME_AS_ABOVE = '[The same result as the last time this was done, above.]';
/** A step done again with the same result and nothing changed between keeps its place, but the text is sent once. */
function spareCopies(turns: Turn[]): Array<{ first: Turn; newest: Turn; result: string }> {
  const known = new Map<string, { first: Turn; newest: Turn; result: string }>();
  const found: Array<{ first: Turn; newest: Turn; result: string }> = [];
  for (const turn of turns) {
    if (FILE_CHANGES.includes(turn.tool)) { known.clear(); continue; }
    if (turn.result.length < 400 || turn.tool === 'see' || turn.tool === 'info' || SPECIALISTS.includes(turn.tool) || /^Failed:|"exit(?:Code)?":\s*-?[1-9]/.test(turn.result)) continue;
    const call = JSON.stringify([turn.tool, turn.args]), plain = turn.result.replace(/\n\[(?:This exact call|The same call|Many steps have|Xroga has pointed)[^\]]*\]/g, '');
    const before = known.get(call);
    if (!before || before.result !== plain) { const one = { first: turn, newest: turn, result: plain }; known.set(call, one); continue; }
    if (before.newest === before.first) found.push(before);
    before.newest = turn;
    turn.result = SAME_AS_ABOVE + turn.result.slice(plain.length);
  }
  return found;
}

export function trimHistory(turns: Turn[], limit = HISTORY_CHARS): Turn[] {
  // A task of any length keeps its early work in view: what falls out of the window becomes one line in a ledger, never silence.
  const earlier = turns.find(isLedger)?.result.split('\n').slice(1) ?? [];
  const body = turns.filter(turn => !isLedger(turn));
  const out = body.slice(0, Math.max(0, body.length - KEPT_TURNS));
  const noted = [...earlier, ...out.map(turn => `${turn.tool} ${JSON.stringify(handles(turn.args)).slice(0, 160)} ${/^Failed:/.test(turn.result) ? 'failed' : 'ok'}`)];
  const lines = noted.slice(-LEDGER_LINES);
  const kept = body.slice(-KEPT_TURNS).map(turn => ({ ...turn }));
  const whole = spareCopies(kept);
  const size = (turn: Turn) => turn.result.length + JSON.stringify(turn.args).length;
  const total = kept.reduce((sum, turn) => sum + size(turn), 0);
  // Cut in large steps, so that the same steps stay shortened for a while: with a little more cut each time, all that follows the cut
  // was new to the provider at every step and was read again, 35,000 of 130,000 tokens (live, 2026-12-25).
  const spare = Math.max(1, Math.round(limit * 0.3));
  let cut = total > limit ? Math.ceil((total - limit) / spare) * spare : 0;
  const shortened = new Set<Turn>();
  for (let i = 0; i < kept.length - 2 && cut > 0; i += 1) {
    const turn = kept[i]!;
    const before = size(turn), told = turn.result;
    // Both ends are kept: a command says what it did at the start and why it failed at the end.
    turn.result = turn.result.length <= 900 ? turn.result : `${turn.result.slice(0, 400)}\n[middle left out; run the tool again if you need it]\n${turn.result.slice(-400)}`;
    if (JSON.stringify(turn.args).length > 600) turn.args = { ...handles(turn.args), note: 'arguments shortened' };
    if (turn.result !== told) shortened.add(turn);
    cut -= before - size(turn);
  }
  // What was found is in full at its newest place when its first place had to be shortened.
  for (const { first, newest, result } of whole) if (shortened.has(first)) newest.result = result;
  if (!lines.length) return kept;
  const more = noted.length - lines.length;
  return [{ tool: 'info', args: {}, result: `${LEDGER}\n${more > 0 ? `(${more} still earlier steps not listed)\n` : ''}${lines.join('\n')}` }, ...kept];
}

/** The jobs the other workers already finished in the steps being resumed, keyed like a live job, so a build, app call or browser job that
 *  was done before the page closed is answered from its result and never made or sent a second time. */
const sameStep = (name: string, args: Record<string, unknown> = {}) => JSON.stringify([name, Object.keys(args).filter(key => key !== 'say').sort().map(key => [key, args[key]])]);

export function receiptsFrom(turns: Turn[]): Map<string, unknown> {
  const found = new Map<string, unknown>();
  for (const turn of turns) {
    if (!SPECIALISTS.includes(turn.tool) || turn.result.startsWith('Failed:')) continue;
    // A step whose arguments were shortened for storage no longer says which job it was.
    if ((turn.args as { note?: unknown }).note === 'arguments shortened') continue;
    let result: unknown = turn.result;
    try { result = JSON.parse(turn.result); } catch { /* kept as the text it was */ }
    found.set(JSON.stringify([turn.tool, turn.args]), result);
  }
  return found;
}

/** The steps say what the person will receive, so a task taken up again still knows it. */
const RECEIVES = 'What the person will receive: ';

/** Gives the finished answer, or null when the message is not about this computer. */
export async function runTask(deps: AgentDeps, signal: AbortSignal): Promise<string | null> {
  const turns: Turn[] = [...deps.resume ?? []];
  if (turns.length) turns.push({ tool: 'info', args: {}, result: 'The page was closed or reloaded here, or the connection was lost. The steps above are done and verified by their own results: do not repeat them. An action that was under way may or may not have happened, so look before doing it again, then carry on from the last finished step. Commands this task started keep running on the computer unless it was restarted: ask output with no id to list them, then follow the one you were waiting for instead of starting it again.' });
  const now = deps.now ?? Date.now;
  const began = now();
  const clock: Clock = { total: 0, model: 0, tools: 0, person: 0, steps: 0, asks: 0 };
  // In a task taken up again the files may have been made before the page closed.
  const results = new Results(deps.resume?.length ? 0 : began);
  const receives = turns.findLast(turn => turn.tool === 'info' && turn.result.startsWith(RECEIVES));
  if (receives) try { results.want(JSON.parse(receives.result.slice(RECEIVES.length)) as Need[]); } catch { /* shortened: the model names them again */ }
  /** Looks on the disk for what is still to come. A computer that cannot say (a shared folder, an older helper) leaves it open. */
  const lookFor = async () => {
    await Promise.all(results.missing().map(async path => {
      const answer = await deps.tool('wait', { path, seconds: 1, now: true }, false, signal).catch(() => undefined);
      if (answer?.ok) results.found(path, answer.result as { done?: boolean });
    }));
    signal.throwIfAborted();
    if (results.ready()) clock.ready ??= now() - began;
  };
  /** What earlier steps returned, by the name the model gave them. */
  const named: Record<string, unknown> = {};
  const seen = new Map<string, number>();
  /** What each specialist handed back, so an identical job is answered from it. A resumed task starts with what its finished steps already handed back. */
  const receipts = receiptsFrom(turns);
  /** Steps that sent, paid, published or deleted for good and may have happened. The same one again is the person's choice,
   *  whatever the permission mode: a lost answer or a forgetful step must not send or pay twice. */
  const finals = new Set(turns.filter(turn => turn.args?.final === true && !/refused/.test(turn.result)).map(turn => sameStep(turn.tool, turn.args)));
  /** The whole text each file was last given in this task, to say plainly when the same text is sent again. */
  const written = new Map<string, string>();
  let queue: Line[] = [...deps.routine ?? []];
  let replaying = queue.length > 0;
  if (replaying) deps.onStep('Repeating the steps that worked last time');
  let picture: string | undefined;
  /** Taken before it since the model was last asked, when several parts each made one. */
  let others: string[] = [];
  /** Pictures the model was shown and said nothing about. Nothing of them was left a step later, so the same screenshot was made and
   *  looked at five times over (live run 2026-12-25): they stay in front of it until it says what they show or looks at a new one. */
  let unsaid: string[] = [];
  /** The last look at each picture file. One look at a time, the model forgot the menu while it judged the race and looked at both
   *  again and again, with nothing changed between (live run 2026-12-24: seven rounds). */
  const album = new Map<string, { image: string; at: number }>();
  /** What each file or window looked like last time, and whether something was done since. */
  const looked = new Map<string, { sketch: number[]; at: number }>();
  let planAt = 0;
  let stepId = 0;
  let failures = 0;
  const failed = new Map<string, number>();
  const known = new Set<string>();
  let stale = 0;
  let challenged = false;
  /** A measurement that still names faults is brought back once before the answer. */
  let measured = false;
  /** The answer the model gave along with its steps, where those steps begin, and that answer once they have proved it. */
  let ahead: { text: string; from: number } | undefined, proven: Reply | undefined;
  // Calls may run side by side, but the person is asked about one thing at a time.
  let asking: Promise<unknown> = Promise.resolve();
  /** The changes to one file that a single reply holds are one question: the card says how many, and the answer is for exactly those. */
  let answered: { what: string; left: number; allowed: boolean } | undefined;
  const approve = (name: string, args: Record<string, unknown>) => {
    const answer = asking.then(async () => {
      const what = describeCall(name, args);
      if (name === 'edit' && answered?.what === what && answered.left > 0) { answered.left -= 1; return answered.allowed; }
      const more = name === 'edit' ? queue.filter(line => 'tool' in line && line.tool === 'edit' && describeCall('edit', line.args ?? {}) === what).length : 0;
      const from = now();
      try {
        const allowed = await deps.approve(name, more ? { ...args, changes: more + 1 } : args, signal);
        answered = { what, left: more, allowed };
        return allowed;
      } finally { clock.person += now() - from; deps.trace?.('approval.wait', plainStep(name, args), signal.aborted ? 'stopped' : 'done', from); }
    });
    asking = answer.catch(() => undefined);
    return answer;
  };
  let said = '';
  /** Commands still running on the computer: when each was first seen, last spoke, and how long to wait next. */
  const jobs = new Map<number, { since: number; spoke: number; worked: number; tail: string; wait: number; on?: unknown }>();
  /** The measurement under way for each command. It runs on the computer beside the command that made the file. */
  const measuring = new Map<number, number>();
  let cannotMeasure = !deps.measure;
  let unmeasured = 0;
  const measure = async (command: number, folders: string[]): Promise<string | undefined> => {
    if (cannotMeasure || !folders.length) return undefined;
    const got = await (!measuring.has(command) ? deps.measure!({ id: command, folders }, signal) : deps.tool('output', { id: measuring.get(command) }, true, signal)).catch(() => undefined);
    signal.throwIfAborted();
    const job = (got?.result ?? {}) as Job & { none?: boolean };
    if (got?.ok && job.running) measuring.set(command, Number(job.id)); else measuring.delete(command);
    // A check that could not be made is said, never taken for a pass. A connection from before this existed cannot do
    // it at all: after three failures it is not asked again in this task, and that is said too.
    if (!got?.ok) {
      unmeasured += 1;
      // A helper that does not know this tool never will.
      cannotMeasure = unmeasured >= 3 || /unknown tool/i.test(String(got?.error ?? ''));
      return `CHECK NOT RUN: the files this command saved could not be measured${cannotMeasure ? ', and measuring is off for the rest of this task' : ''}. This is not a pass: look at the result yourself before calling it right.`;
    }
    return got?.ok && !job.none && !job.running ? linesOf(String(job.output ?? '')) : undefined;
  };
  /** What a command says, with the measurement of what it saved. A picture hides a gap of 40 mm and a render of it takes
   *  minutes (live run 2026-12-23: three full renders of a chair that measured 11 faults in 0.2 s), so nobody has to ask for it. */
  /** The computer's memory is nearly full, as its last answer about a command said. */
  let tight = false;
  const follow = async (name: string, args: Record<string, unknown>, first: ToolAnswer, part?: Part): Promise<ToolAnswer> => {
    const told: string[] = [];
    const id = Number((first.result as Job | undefined)?.id ?? args.id);
    const theirs = !args.on && !args.sandbox && !args.find && (name === 'run' || name === 'output') && Number.isFinite(id);
    const folders = theirs ? placesOf([args.command ?? commands.get(id)?.command, args.cwd, ...results.paths(), ...turns.slice(-12).reverse().map(turn => turn.args.path)]) : [];
    const answer = await wait(name, args, first, folders, told, part);
    const job = (answer.result ?? {}) as Job;
    if (answer.ok && theirs && typeof job.output === 'string' && !job.running && !job.exitCode) {
      for (const until = now() + QUICK_MS; now() < until;) {
        const found = await measure(id, folders);
        if (found) told.push(found);
        else if (!measuring.has(id)) break;
        else await (deps.pause ?? sleep)(500, signal);
      }
    }
    if (!answer.ok || !told.length) return answer;
    const measured = told.join('\n');
    return { ok: true, result: { measured, ...job, ...(job.running && faultsIn(measured) ? { note: 'Xroga measured the file as soon as it was saved; the command still runs. What is open is in the file, so whatever the command goes on to make from it (a render, an export) shows it too. If it needs correcting, kill this command now, correct the cause and run it again.' } : {}) } };
  };
  const wait = async (name: string, args: Record<string, unknown>, first: ToolAnswer, folders: string[], told: string[], part?: Part): Promise<ToolAnswer> => {
    let answer = first;
    let job = (answer.result ?? {}) as Job;
    const id = Number(job.id ?? args.id);
    if (!answer.ok || !Number.isFinite(id) || (name !== 'run' && name !== 'output') || typeof job.output !== 'string') return answer;
    if (!job.running) { jobs.delete(id); tight = false; return answer; }
    const began = now();
    const seen = jobs.get(id) ?? { since: began, spoke: began, worked: began, tail: '', wait: FIRST_WAIT_MS };
    jobs.set(id, seen);
    const hear = () => { tight = Boolean(job.tight); const tail = String(job.output ?? '').slice(-600); if (tail !== seen.tail) { seen.tail = tail; seen.spoke = now(); } if (job.working) seen.worked = now(); };
    hear();
    if (args.find || name !== 'run' && name !== 'output') return answer;
    // A command on another computer is watched and stopped there.
    const there: { on?: unknown } = args.on ? { on: args.on } : {};
    if (args.on) jobs.set(id, Object.assign(seen, { on: args.on }));
    // A quick command is waited out before the model hears anything; a longer one is reported as still running.
    // The same command started again while it still runs is a wait like any other.
    const again = name === 'output' || seen.since < began;
    const window = again ? seen.wait : QUICK_MS;
    // Steps already sent to follow this command need it finished (render, then look at the picture): it is waited out for as
    // long as it keeps talking or working, or the look runs too early, fails, and the model is asked for all of it again. A server that
    // has started and gone quiet is not waited for.
    // Waiting for a database, an upload or another computer is as silent and idle as a server. The computer tells them apart.
    const following = part ? part.next : queue[0] && 'tool' in queue[0] ? queue[0] : undefined;
    const quiet = () => job.stands ? STANDS_MS : seen.tail && following?.tool !== 'see' ? FIRST_WAIT_MS : LONGEST_WAIT_MS;
    // A part that runs beside others is waited out in any case: the others and the model go on meanwhile.
    const needed = () => (Boolean(part) || queue.length > 0) && following?.tool !== 'output' && now() - Math.max(seen.spoke, seen.worked) < quiet();
    // Asked to go on waiting for a command that is busy, there is nothing to tell until it ends: each "still running" costs a reply.
    const busy = () => again && !job.stands && now() - began < LONGEST_WAIT_MS && now() - Math.max(seen.spoke, seen.worked) < STANDS_MS * 5;
    // A server or a window that is up is told at once: there is nothing more to wait for.
    const up = () => name === 'run' && !again && Boolean(job.stands) && now() - seen.spoke >= STANDS_MS;
    let lookAt = now() + 2_000;
    // Waiting is done here, with the computer alone: nothing is asked of the model while there is nothing to decide.
    for (let slice = 0; job.running && !ASKS.test(seen.tail) && (now() - began < window && slice < window / 150 && !up() || needed() || busy() || measuring.has(id) && now() - began < window + FIRST_WAIT_MS); slice += 1) {
      signal.throwIfAborted();
      // The connection answers one call at a time, so it is never held open here: other conversations and Stop get through.
      // Looked at often at first, so that a quick command costs no more than it takes.
      await (deps.pause ?? sleep)(Math.min(2_000, 150 + 50 * slice), signal);
      const next = await deps.tool('output', { id, ...there }, true, signal);
      if (!next.ok) return next;
      answer = next;
      job = (next.result ?? {}) as Job;
      hear();
      if (now() < lookAt) continue;
      const found = await measure(id, folders);
      lookAt = now() + (measuring.has(id) ? 1_000 : 4_000);
      if (found) told.push(found);
      // The rest of the command would be made from a faulty file: that is told now, and the model decides.
      if (found && faultsIn(found)) break;
    }
    if (!job.running) { jobs.delete(id); tight = false; return answer; }
    if (again) seen.wait = Math.min(seen.wait * 2, LONGEST_WAIT_MS);
    const minutes = (from: number) => Math.round((now() - from) / 60_000);
    const idle = !job.stands && !job.working && now() - Math.max(seen.spoke, seen.worked) >= LONGEST_WAIT_MS;
    return { ok: true, result: { ...job, runningForMinutes: minutes(seen.since), nothingNewForMinutes: minutes(seen.spoke), note: idle ? 'Idle: no output and no processor or data use for ten minutes or more. It is stuck or waiting for input, and waiting longer will not change that: stop it with kill and do the job another way.' : job.stands ? `Started: it ${job.stands} and keeps running until it is stopped. That is not unfinished work: go on and use it.` : job.working ? 'Still running and busy: it is using the processor or moving data, so silence is normal. Ask output again to go on waiting; do not start it a second time.' : 'Still running. Xroga waits for it without your help: ask output again only to go on waiting. If it has said nothing for far longer than this job should take, stop it with kill and do it another way, or tell the person.' } };
  };
  /** How long each thing was last waited for. */
  const waits = new Map<string, number>();
  /** A wait for a window, file or program, asked a second at a time. Asking for the same thing again doubles the wait,
   *  up to 10 minutes: every ask that only says "not yet" costs a model call. */
  const waitOut = async (args: Record<string, unknown>, first: ToolAnswer): Promise<ToolAnswer> => {
    const { seconds, ...what } = args;
    const thing = JSON.stringify(what);
    // A file or a program (a download, an installer) is rarely there within seconds.
    const least = what.path || what.process || what.usb ? FIRST_WAIT_MS : 0;
    const window = Math.min(LONGEST_WAIT_MS, Math.max((Number(seconds) || 20) * 1_000, least, (waits.get(thing) ?? 0) * 2));
    const began = now();
    let answer = first;
    const notYet = () => answer.ok && (answer.result as { done?: boolean } | undefined)?.done === false;
    for (let slice = 0; notYet() && now() - began < window && slice < window / 1_000; slice += 1) {
      await (deps.pause ?? sleep)(1_000, signal);
      answer = await deps.tool('wait', unheld('wait', args), true, signal);
    }
    if (notYet()) waits.set(thing, window); else waits.delete(thing);
    return answer;
  };
  /** Stop means stop: what this task left running on the computer is ended too. */
  const endJobs = () => { for (const [id, job] of jobs) void deps.tool('kill', { id, ...(job.on ? { on: job.on } : {}) }, true, new AbortController().signal).catch(() => undefined); };
  signal.addEventListener('abort', endJobs, { once: true });
  /** A long command keeps one row: every later look at it updates that row instead of adding another. */
  const commands = new Map<unknown, { id: number; label: StepLabel; command?: string }>();
  const perform = async (name: string, args: Record<string, unknown>, say?: string, part?: Part) => {
    const watched = name === 'output' ? commands.get(args.id) : undefined;
    const id = watched?.id ?? ++stepId;
    // The model's line is kept in the history once; the step under it then keeps its plain name.
    const line = say?.replace(/\s+/g, ' ').trim() ?? '';
    if (line && line !== said) { said = line; deps.onProgress?.({ phase: 'say', text: line.slice(0, 400) }); }
    const label = watched?.label ?? stepLabel(name, args);
    deps.onProgress?.({ phase: 'doing', id, ...label });
    deps.onStep(say ? `${say} — ${describeCall(name, args)}` : describeCall(name, args));
    const job = SPECIALISTS.includes(name) ? JSON.stringify([name, args]) : '';
    let answer: ToolAnswer;
    const since = now();
    const orStopped = () => { if (signal.aborted) deps.trace?.(`tool.${name}`, plainStep(name, args), 'stopped', since); signal.throwIfAborted(); };
    if (job && receipts.has(job)) {
      answer = { ok: true, result: { alreadyDone: 'This was already done earlier in this task and was not run again. Use its result.', result: receipts.get(job) } };
    } else {
      try {
        answer = await whileHolding(changedPaths(name, args), signal, () => deps.onProgress?.({ phase: 'say', text: 'Another conversation is changing this file. Waiting for it to finish first.' }), async () => {
          const sent = unheld(name, args);
          /** Sent again only when the computer says nothing was done, so nothing can happen twice. */
          const send = async (approved: boolean) => {
            for (let asked = false; ; asked = true) {
              const got = await deps.tool(name, sent, approved, signal);
              if (!got.needsScreen) return got;
              if (!asked) deps.onProgress?.({ phase: 'say', text: `I need your screen for a moment${args.window ? ` to work in ${String(args.window).replace(/\s*\(window \d+\)$/, '')}` : ''}. Please take your hands off the mouse and keyboard; I give it back straight after.` });
              const from = now();
              await (deps.pause ?? sleep)(2_000, signal);
              clock.person += now() - from;
            }
          };
          if (args.final === true) {
            const key = sameStep(name, args), again = finals.has(key);
            if (again && !await approve(name, { ...args, again: true })) return { ok: false, error: 'This was already done once in this task and the person did not want it done again. Check what it did.' };
            finals.add(key);
            const got = again ? await send(true) : await send(false);
            const last = got.needsApproval ? await approve(name, args) ? await send(true) : { ok: false, error: 'The person refused this action.' } : got;
            if (!last.ok && /refused/.test(last.error ?? '')) finals.delete(key);
            return last;
          }
          const first = await send(false);
          if (!first.needsApproval) return first;
          return await approve(name, { ...args, download: first.why ?? undefined }) ? send(true) : { ok: false, error: 'The person refused this action.' };
        });
        answer = await follow(name, args, answer, part);
        if (name === 'wait') answer = await waitOut(args, answer);
      } catch (error) {
        orStopped();
        // The action is never sent again by itself: it may have happened before the answer was lost.
        // Nothing is asked of the model while the computer is away: it is called again quietly until it answers.
        await waitForComputer(deps, signal);
        answer = { ok: false, error: `No answer from the computer (${error instanceof Error ? error.message : 'unknown reason'}). It may or may not have happened: check before doing it again.` };
      }
      if (job && answer.ok) receipts.set(job, answer.result);
    }
    orStopped();
    deps.trace?.(`tool.${name}`, plainStep(name, args), answer.ok && !(answer.result as Job | undefined)?.exitCode ? 'done' : 'failed', since);
    const seenNow = stepEvidence(name, args, answer.result, answer.ok ? undefined : answer.error ?? 'unknown reason');
    const evidence = seenNow && watched?.command ? { ...seenNow, command: watched.command } : seenNow;
    const started = (answer.result as { id?: unknown } | undefined)?.id;
    if (name === 'run' && started !== undefined) commands.set(started, { id, label, command: seenNow?.command });
    deps.onProgress?.({ phase: 'did', ok: answer.ok, id, ...label, ...(evidence ? { evidence } : {}) });
    return { name, args, answer };
  };
  /** The picture itself is gone after one step: what the model said of it stays. */
  const noteSeen = (say?: string) => {
    const look = (picture || unsaid.length) && say?.trim() ? turns.findLast(turn => turn.tool === 'see') : undefined;
    if (look) look.result += `\n[What you said on seeing it: ${say!.replace(/\s+/g, ' ').trim().slice(0, 600)}]`;
  };
  const stillShown = (): Turn[] => {
    const look = picture || !unsaid.length ? -1 : turns.findLastIndex(turn => turn.tool === 'see');
    return look < 0 ? turns : turns.map((turn, index) => index === look ? { ...turn, result: `${turn.result}\n[This is the picture attached below. You have not said yet what it shows: put that in "say", with what follows from it. It need not be taken again.]` } : turn);
  };
  /** Writes one finished call into the history, with what its result means for the steps after it. */
  const record = async (call: Call, { name, args, answer }: Done, replayed = false, beside = false) => {
    // A picture travels beside the history, with the next step only.
    const { image, ...rest } = (answer.result ?? {}) as { image?: unknown };
    if (typeof image === 'string') { unsaid = []; if (picture) others = [...others, picture].slice(-MORE_PICTURES); picture = image; }
    const { as, into, keep } = call;
    let same = false;
    if (answer.ok && FILE_CHANGES.includes(name)) {
      const path = String(args.path ?? ''), whole = name === 'write' && typeof args.text === 'string' && !args.append;
      same = whole && written.get(path) === args.text;
      if (whole) written.set(path, String(args.text)); else if (args.path !== undefined) written.delete(path);
      // After a change the same command is a new try: a render says "Saved" every time, whatever it shows.
      if (!same) seen.clear();
    }
    if (answer.ok && as) named[as] = typeof answer.result === 'string' ? answer.result : rest;
    if (answer.ok && into) (named[into] as unknown[]).push(typeof answer.result === 'string' ? answer.result : rest);
    let result = answer.ok ? JSON.stringify(typeof answer.result === 'string' ? answer.result : rest) : `Failed: ${answer.error ?? 'unknown reason'}`;
    if (result.length > RESULT_CHARS) result = `${result.slice(0, RESULT_CHARS)}\n[cut here, there is more: ask for a smaller part of it]`;
    if (same) result += '\n[This is letter for letter the text you gave this file last time: nothing you wrote changed, so whatever uses it will come out as before. Find what in it causes the fault, and send only that change as edits.]';
    if (name === 'see' && typeof image === 'string') {
      const what = JSON.stringify(args), before = looked.get(what);
      const sketch = await deps.sketch?.(image).catch(() => undefined);
      const acted = before && turns.slice(before.at).some(turn => turn.tool !== 'see' && !LOOKS.test(turn.tool));
      if (acted && sketch && looksSame(before.sketch, sketch)) result += `\n[${SAME_PICTURE}: what was changed since then had no visible effect. The cause is somewhere else. Name what is wrong in the picture, find the exact lines or settings that make it so, and change those.]`;
      if (sketch) looked.set(what, { sketch, at: turns.length + 1 });
      if (args.path && !args.region) {
        const path = String(args.path);
        album.delete(path);
        // slice(-0) is the whole list, and a step with too many pictures is refused whole.
        const room = Math.max(0, Math.min(EARLIER_LOOKS, MORE_PICTURES - others.length));
        const again = room ? [...album].filter(([, look]) => !others.includes(look.image)).slice(-room) : [];
        if (again.length) {
          others = [...again.map(([, look]) => look.image), ...others];
          const since = (at: number) => [...new Set(turns.slice(at).filter(turn => FILE_CHANGES.includes(turn.tool) && turn.args.path).map(turn => baseName(String(turn.args.path))))];
          result += `\n[Shown again with it, so you can judge them together: ${again.map(([file, look]) => { const later = since(look.at); return `${baseName(file)}${later.length ? ` (looked at before you changed ${later.join(', ')})` : ''}`; }).join(', ')}. Look again only at what you have changed.]`;
        }
        album.set(path, { image, at: turns.length + 1 });
      }
    }
    // What follows a failure, or needs a look at a picture first, is decided again.
    if (beside) { /* what another part showed does not end these steps */ }
    else if (typeof image === 'string' || faultsIn(String((answer.result as { measured?: unknown } | undefined)?.measured ?? ''))) queue = [];
    // One thing in a list that fails does not end the others: only the rest of its own round is left out.
    else if (!answer.ok || /"exit(?:Code)?":\s*-?[1-9]/.test(result)) queue = keep ? queue.filter(line => line.keep !== keep) : [];
    // Clock times and ids differ on every run; a result that differs only by them is the same result (loopstop, Pathlayer).
    // Reading that returns nothing is past the end or in the wrong place: the next line number along is the same
    // mistake, so numbers are not what tells two such tries apart.
    const empty = answer.ok && /"output":""/.test(result) && /\b(Get-Content|Select-String|findstr|grep|sed|cat|type)\b/i.test(JSON.stringify(args));
    if (empty) result += '\n[It returned nothing: there is nothing at that place. Do not read further along; read the whole file or search it for the words you need, or go back to the task.]';
    const key = JSON.stringify([name, empty ? JSON.stringify(args).replace(/\d+/g, '#') : args, result.replace(/\d{4}-\d\d-\d\d[T ]\d\d:\d\d(:\d\d(\.\d+)?)?Z?|\b\d\d:\d\d:\d\d(\.\d+)?\b|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '#')]);
    const times = MAY_REPEAT.includes(name) ? 1 : (seen.get(key) ?? 0) + 1;
    seen.set(key, times);
    // A failure is the same news whatever was typed to get it, and so is a look that shows what was already seen.
    // An action that worked counts as progress even when it prints nothing.
    const news = !answer.ok || /"exit(?:Code)?":\s*-?[1-9]/.test(result) ? result.replace(/\d+/g, '#')
      : empty ? 'nothing there' : LOOKS.test(name) ? result : key;
    if (!MAY_REPEAT.includes(name)) { stale = known.has(news) ? stale + 1 : 0; known.add(news); }
    failures = answer.ok ? 0 : failures + 1;
    const exact = JSON.stringify([name, args]);
    if (!answer.ok) failed.set(exact, (failed.get(exact) ?? 0) + 1);
    // Not a limit: going round in circles is pointed out more firmly each time, and the model decides what to do instead.
    // The reader's Stop button and the plan balance are what end a task that still will not move.
    if (times >= 5) result += '\n[This exact call has now given the same result many times and it will not change. Read the error or output closely, then use a completely different method: another tool, path, window, program or command.]';
    else if (times >= 3) result += '\n[The same call has given the same result several times. Do something different.]';
    else if (!answer.ok && failed.get(exact)! >= 3) result += `\n[This same action has failed ${failed.get(exact)} times. Do not send it again; use a different method.]`;
    else if (failures >= 3) result += `\n[${failures} steps in a row have failed. Stop trying variations of the same way: use a different method or another worker.]`;
    if (stale >= STUCK_END) result += '\n[Xroga has pointed this out many times and nothing new has come in. Do not take another step of the same kind. List the ways not tried yet (another program, its files, its command line, the web, a small script of your own) and take the most direct one. Only something the person alone can give is a reason to ask them.]';
    else if (stale >= STUCK_REPORT) result += '\n[Many steps have found nothing new. Change the way of working completely: another program, source or route, or look up how it is done.]';
    else if (stale >= STUCK_WARN) result += '\n[The same call has given nothing new for several steps. Step back: state the goal, then reach it a different way (another tool, program, source or order of work), not another variation of this one.]';
    if (replayed) {
      // A saved action that fails, or presses something and changes nothing, ends the replay: the model takes over.
      if (!answer.ok || /"exit(?:Code)?":\s*-?[1-9]|"verified":false|"changed":\[\]|"running":true/.test(result)) {
        queue = [];
        replaying = false;
        deps.routineFailed?.();
        result += '\n[This step was repeated from an earlier successful run and did not work this time. Look at how things are now and finish the task another way.]';
      } else if (!queue.length) {
        replaying = false;
        result += '\n[These steps were repeated from an earlier successful run of the same request. Check the result shows it worked before saying so.]';
      }
    }
    turns.push({ tool: name, args, result });
  };
  /** Independent parts of the work under way side by side, each a short chain of steps. The model is told as each ends and goes on
   *  meanwhile (live run 2026-12-24: a picture, a table, slides and a video that did not need each other took 19 minutes one by one). */
  const parts: Array<{ what: string; from: number; ended: boolean; done: Array<[Call, Done]>; left: Call[]; run: Promise<void> }> = [];
  let asks = 0;
  const underWay = () => parts.map(part => part.what);
  const save = (starting: string[] = []) => {
    const open = [...underWay(), ...starting];
    deps.keep?.(open.length ? [...turns, { tool: 'info', args: {}, result: `Started and never confirmed, so it may or may not have happened: ${open.join('; ')}` }] : turns);
  };
  const begin = (head: Call, say?: string) => {
    const before = parts.slice();
    const left = [head, ...head.after ?? []], own: Record<string, unknown> = {};
    const part = { what: describeCall(head.tool, head.args ?? {}).slice(0, 300), from: asks, ended: false, done: [] as Array<[Call, Done]>, left, run: Promise.resolve() };
    part.run = (async () => {
      while (left.length) {
        const call = left[0]!;
        // How many commands work at once follows the memory that is really free, on any computer: with it nearly full the next
        // one starts when those before it are done, instead of all of them working from the disk (idea: p-queue's changing concurrency).
        while (tight && (call.tool === 'run' || call.args?.command) && before.some(part => !part.ended)) await Promise.race(before.filter(part => !part.ended).map(part => part.run));
        signal.throwIfAborted();
        let outcome: Done;
        try {
          const args = call === head ? call.args ?? {} : fillCall(call.tool, call.args ?? {}, { ...named, ...own }, deps.posix);
          outcome = await perform(call.tool, args, call === head ? say : undefined, { next: left[1] });
        } catch (error) {
          signal.throwIfAborted();
          outcome = { name: call.tool, args: call.args ?? {}, answer: { ok: false, error: error instanceof Error ? error.message : 'unknown reason' } };
        }
        left.shift();
        part.done.push([call, outcome]);
        const result = (outcome.answer.result ?? {}) as Job & { measured?: unknown };
        if (call.as && outcome.answer.ok) own[call.as] = outcome.answer.result;
        if (!outcome.answer.ok || result.exitCode || faultsIn(String(result.measured ?? ''))) return;
        const shown = left.length ? undefined : await look(outcome);
        if (shown) part.done.push(shown);
      }
    })().catch(() => undefined).finally(() => { part.ended = true; });
    parts.push(part);
  };
  /** Waits for the parts: for all, for the next one to end, or this long. What has ended goes into the history, in the order it was begun. */
  const settle = async (until: 'all' | 'next' | number) => {
    const from = now();
    for (let slice = 0; parts.some(part => !part.ended); slice += 1) {
      if (until === 'next' && parts.some(part => part.ended)) break;
      const open = parts.filter(part => !part.ended).map(part => part.run);
      if (typeof until === 'number') {
        const left = until - (now() - from);
        if (left <= 0 || slice >= until / 1_000) break;
        await Promise.race([...open, (deps.pause ?? sleep)(Math.min(1_000, left), signal)]);
      } else await Promise.race(open);
      signal.throwIfAborted();
    }
    signal.throwIfAborted();
    for (const part of parts.filter(one => one.ended)) {
      parts.splice(parts.indexOf(part), 1);
      for (const [call, outcome] of part.done) await record(call, outcome, false, part.from !== asks);
      if (part.left.length) turns.at(-1)!.result += `\n[Because of this the rest of this part was not done: ${part.left.map(call => describeCall(call.tool, call.args ?? {}).slice(0, 200)).join('; ')}]`;
    }
  };
  /** A picture a command made is looked at next anyway: it goes along with the result, without a reply spent on asking for it. */
  const look = async (outcome: Done): Promise<[Call, Done] | undefined> => {
    // A film that was measured comes with nine of its moments on one picture.
    const film = /^CHECK LOOK (.+)$/m.exec(String((outcome.answer.result as { measured?: unknown } | undefined)?.measured ?? ''))?.[1]?.trim();
    const made = film ?? pictureMade(outcome, commands.get(outcome.args.id)?.command);
    if (!made) return undefined;
    const args = { path: made, ...(outcome.args.on ? { on: outcome.args.on } : {}) };
    const answer = await deps.tool('see', args, false, signal).catch(() => { signal.throwIfAborted(); return undefined; });
    return answer?.ok && typeof (answer.result as { image?: unknown } | undefined)?.image === 'string' ? [{ tool: 'see', args }, { name: 'see', args, answer }] : undefined;
  };
  /** How many of the turns are the person's added words: they alone do not make this a task of the computer. */
  let addedCount = 0;
  const work = async (): Promise<string | null> => { for (;;) {
    // What the person added is read before the next step: the task goes on from here, and planned actions are thought again.
    const more = deps.added?.take() ?? [];
    if (more.length) {
      queue = [];
      proven = undefined;
      ahead = undefined;
      for (const words of more) {
        deps.added?.told?.(words);
        addedCount += 1;
        turns.push({ tool: 'info', args: {}, result: `The person added this while you were working: "${words.slice(0, 4_000)}". Carry on with the task from where it is, including this. Do not start over or repeat finished steps. Drop earlier work only where their words say to.` });
      }
    }
    // Actions sent together run one after another; otherwise ask. Asking changes nothing, so it is safe to repeat.
    let queued: Call | undefined;
    if (queue.length) {
      try { ({ call: queued, rest: queue } = advance(queue, named, deps.posix)); } catch (error) {
        queue = [];
        turns.push({ tool: 'info', args: {}, result: `Failed: the next step could not be prepared, so it and those after it were not done: ${error instanceof Error ? error.message : 'unknown reason'}. The steps before it are done.` });
      }
    }
    const early = queued ? undefined : proven;
    proven = undefined;
    if (!queued && !early) deps.onProgress?.({ phase: 'thinking' });
    if (!queued && !early && parts.length) await settle(0);
    const asked = now();
    // A whole scene or document takes a minute or more to write: the person is told that it is being written.
    const writing = queued || early ? undefined : setTimeout(() => deps.onProgress?.({ phase: 'thinking', writing: true }), 15_000);
    const reply: Reply = queued ?? early ?? await askStep(deps, parts.length ? [...turns, { tool: 'info', args: {}, result: `Under way side by side, each reported to you by itself as it ends: ${underWay().join('; ')}. Do not start them again and do not ask for their output. Go on with anything that does not need them. When nothing is left to do until one ends, reply {"tool":"wait","args":{"parts":true}}.` }] : stillShown(), signal, picture ?? unsaid.at(-1), undefined, { ...clock, total: asked - began }, picture ? others : unsaid.slice(0, -1)).finally(() => clearTimeout(writing));
    if (!queued && !early) { deps.trace?.(asks ? 'agent.decision' : 'agent.first_decision', '', 'done', asked); clock.asks += 1; asks += 1; clock.model += now() - asked; noteSeen(reply.say); unsaid = reply.say?.trim() ? [] : picture ? [...others, picture] : unsaid; picture = undefined; others = []; }
    signal.throwIfAborted();
    if (reply.tool === 'wait' && reply.args?.parts && !queued) {
      if (parts.length) await settle('next'); else turns.push({ tool: 'info', args: {}, result: 'Nothing is under way: every part has ended and its result is above. Go on, or answer.' });
      continue;
    }
    if (reply.done && parts.length) {
      await settle('all');
      turns.push({ tool: 'info', args: {}, result: 'Parts of the work were still under way when you wrote your answer. They have ended now and their results are above: act on them, or answer.' });
      continue;
    }
    if (reply.workspace && turns.length === addedCount) return null;
    if (reply.needs?.length && !queued) {
      results.want(reply.needs);
      if (reply.tool) turns.push({ tool: 'info', args: {}, result: `${RECEIVES}${JSON.stringify(reply.needs)}` });
    }
    // An answer written before the person's latest words were read is not the end.
    if (reply.done && deps.added?.waiting()) continue;
    if (reply.done) {
      // Without a status it is checked like one that says it is finished.
      const ended = reply.status === 'complete' || (!reply.status && turns.length > 0);
      if (ended && results.missing().length) {
        await lookFor();
        const gone = results.notThere();
        if (gone.length && !challenged) {
          challenged = true;
          turns.push({ tool: 'info', args: {}, result: `Failed: you said the person receives ${gone.join(', ')}, and it is not on the computer. ${jobs.size ? `Command ${[...jobs.keys()].join(', ')} is still running and may be making it: ask output with that id and let it finish; do not start it again. If that is not what makes it, make it now, yourself.` : 'Make it now, yourself, in the place they expect it, then answer. If it was saved somewhere else, copy it there.'}` });
          continue;
        }
        if (gone.length) reply.status = 'partial';
      }
      const open = ended && !measured ? unsettled(turns) : [];
      if (open.length) {
        measured = true;
        turns.push({ tool: 'info', args: {}, result: `Failed: the last measurement still names places to put right in ${open.join(', ')}. Correct the cause of each CHECK line and measure again in the same command. One that is meant to be so (a lamp that hangs free) stays: say it in the answer.` });
        continue;
      }
      const claimed = reply.status === 'question' ? [] : unproven(reply.done, turns);
      if (ended && !challenged && unread(turns)) {
        challenged = true;
        turns.push({ tool: 'info', args: {}, result: 'Failed: Xroga’s record shows something was typed in and never read back. Read it again from the program (screen, table, look, or reopen the record), then answer.' });
        continue;
      }
      if (claimed.length && !challenged && turns.length) {
        challenged = true;
        turns.push({ tool: 'info', args: {}, result: `Failed: Xroga checked your answer and no successful step shows ${claimed.join(', ')}. Do that step now, or answer again without claiming it.` });
        continue;
      }
      // Still claimed after being asked: it is not shown as finished.
      if (claimed.length && ended) reply.status = 'partial';
      // No forced extra round trip: the model is told to put its check inside the same batch as the change,
      // and the answer is never shown as finished unless it says "complete".
      // Work that comes back without a status is shown without a label: neither finished nor "partly done", which nobody said
      // (live run 2026-12-23: a finished, correct job was labelled partly done).
      // What Xroga opened only to work in is closed again. A window shown to the person, or one they already had, stays.
      if (reply.status === 'complete' || reply.status === 'partial') {
        for (const turn of turns) {
          if (turn.tool !== 'open' || turn.args.show || turn.result.startsWith('Failed:')) continue;
          const [, number] = /"number":(\d+)/.exec(turn.result) ?? [];
          if (number && /"wasOpen":false/.test(turn.result)) await deps.tool('window', { window: `(window ${number})`, action: 'close', ...(turn.args.on ? { on: turn.args.on } : {}) }, false, signal).catch(() => undefined);
        }
      }
      deps.onProgress?.({ phase: 'planEnd', complete: reply.status === 'complete' });
      deps.finish?.(reply);
      // Most finished work comes back without a status. It taught as much when nothing in it was left open.
      if (reply.status === 'complete' || ended && !reply.status && !unsettled(turns).length) deps.learn?.(turns, { ms: now() - began - clock.person, asks: clock.asks }, reply.status === 'complete');
      const badge = reply.status && BADGES[reply.status];
      const record = reply.status !== 'question' && unchanged(turns.filter(turn => turn.tool !== 'info'), reply.done) ? `\n\n${NOTHING_CHANGED}` : '';
      return `${badge ? `${badge}\n\n` : ''}${reply.done}${record}`;
    }
    if (!reply.tool) throw new Error('Xroga did not say what to do next.');
    if (!queued) { queue = [...reply.next ?? []]; answered = undefined; ahead = reply.then && !replaying ? { text: reply.then, from: turns.length } : undefined; }
    if (reply.check && !queued) {
      if (reply.check.right && results.missing().length) await lookFor();
      const note = results.judge(reply.check, [reply, ...reply.also ?? [], ...queue].flatMap(function tools(line): string[] { return 'each' in line ? line.do.flatMap(tools) : [String((line as Call).tool)]; }));
      // A result that measures as wrong is not hurried to its end.
      if (note && (measured || !unsettled(turns).length)) turns.push({ tool: 'info', args: {}, result: note });
    }
    const replayed = replaying && Boolean(queued);
    if (reply.plan?.length) deps.onProgress?.({ phase: 'plan', items: reply.plan });
    if (reply.step && reply.step !== planAt) { planAt = reply.step; deps.onProgress?.({ phase: 'planStep', index: reply.step }); }
    // What is about to run is written down first: a page closed in the middle is then not silently repeated (idea:
    // DBOS and Temporal record a step before its result).
    const calls: Call[] = [{ tool: reply.tool, args: reply.args, as: reply.as, into: queued?.into, keep: queued?.keep, ...(reply.after?.length ? { after: reply.after } : {}) }, ...reply.also ?? []];
    try { if (!queued) for (const call of calls) call.args = fillCall(call.tool, call.args ?? {}, named, deps.posix); } catch (error) {
      queue = [];
      turns.push({ tool: 'info', args: {}, result: `Failed: nothing was done: ${error instanceof Error ? error.message : 'unknown reason'}.` });
      continue;
    }
    save(calls.map(call => describeCall(call.tool, call.args ?? {}).slice(0, 300)));
    const doing = now(), waited = clock.person;
    const outcomes: Done[] = [];
    clock.steps += calls.length;
    if (calls.length > 1 || calls[0]!.after) {
      calls.forEach((call, at) => begin(call, at ? undefined : reply.say));
      // The steps after them, and an answer written ahead, count on all of them. Otherwise the model goes on while the slow ones run.
      await settle(queue.length || ahead ? 'all' : PARTS_MS);
    } else {
      outcomes.push(await perform(reply.tool, calls[0]!.args ?? {}, reply.say));
      const shown = queue.length ? undefined : await look(outcomes[0]!);
      if (shown) { calls.push(shown[0]); outcomes.push(shown[1]); }
    }
    clock.tools += Math.max(0, now() - doing - (clock.person - waited));
    for (const [at, outcome] of outcomes.entries()) await record(calls[at]!, outcome, replayed);
    // Looked for only when the model is about to be asked: files are read by code, never believed.
    if (!queue.length) {
      if (results.missing().length) await lookFor();
      const note = picture ? results.ask() : results.arrived();
      if (note) turns.at(-1)!.result += note;
      if (ahead && !picture && !jobs.size && !results.missing().length) {
        try {
          const text = String(fill(ahead.text, named));
          if (provenAhead(text, turns.slice(ahead.from), results.ready()) && !unsettled(turns).length && !unread(turns) && !unproven(text, turns).length) proven = { done: text, status: 'complete' };
        } catch { /* it names something the steps did not give: the model answers */ }
      }
      ahead = undefined;
    }
    save();
  } };
  try { return await work(); } finally { deps.timed?.({ ...clock, total: now() - began }); }
}

/** The one picture file a command that has ended well names, by its full path. With several, the model says which it wants to see. */
export function pictureMade({ name, args, answer }: { name: string; args: Record<string, unknown>; answer: ToolAnswer }, started?: string): string | undefined {
  const result = (answer.result ?? {}) as { exitCode?: unknown; running?: unknown };
  if (!answer.ok || (name !== 'run' && name !== 'output') || result.exitCode !== 0 || result.running) return undefined;
  const command = String(name === 'run' ? args.command ?? '' : started ?? '');
  const named = [...command.matchAll(/(['"])([^'"\r\n]+?\.(?:png|jpe?g|webp|bmp))\1|([^\s'"]+\.(?:png|jpe?g|webp|bmp))(?=[\s;,)]|$)/gi)].map(match => match[2] ?? match[3]!);
  const path = named[0];
  if (!path || named.some(other => other !== path) || /[*?$%]/.test(path)) return undefined;
  const whole = /^(?:[a-z]:[\\/]|\/)/i;
  if (whole.test(path)) return path;
  // Named from the folder the command works in.
  const folder = command.match(/^\s*(?:cd|Set-Location)\s+(?:-LiteralPath\s+)?(?:'([^']+)'|"([^"$]+)"|([^\s;&'"$]+))\s*(?:;|&&)/i);
  const at = folder?.[1] ?? folder?.[2] ?? folder?.[3] ?? (name === 'run' && typeof args.cwd === 'string' ? args.cwd : '');
  return whole.test(at) ? `${at.replace(/[\\/]+$/, '')}${at.includes('\\') ? '\\' : '/'}${path.replace(/^\.[\\/]/, '')}` : undefined;
}

/** The computer stopped answering (asleep, restarting, the helper closed). Nothing is asked of the model meanwhile:
 *  the computer is called again quietly, waiting longer each time up to the last pause, until it answers or Stop is pressed. */
async function waitForComputer(deps: AgentDeps, signal: AbortSignal): Promise<void> {
  for (let attempt = 0; ; attempt += 1) {
    deps.onProgress?.({ phase: 'waiting', what: 'computer' });
    await (deps.pause ?? sleep)(STEP_WAITS[Math.min(attempt, STEP_WAITS.length - 1)]!, signal);
    signal.throwIfAborted();
    try {
      await deps.tool('info', {}, false, signal);
      return;
    } catch (error) {
      // Silence is waited out; an answer that will not change by waiting (another key, signed out) is not.
      if ((error as { final?: boolean }).final) throw error;
    }
  }
}
