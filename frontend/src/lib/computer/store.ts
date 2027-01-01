/** The connection to the reader's computer. Tasks on it run inside the ordinary Workspace chat. Only this browser holds the pairing key. */
import { lineBroke } from '../chatRunControl';
import { apiFetch, API_URL } from '@/lib/api';
import { computersTool, describeDevices, devices, overInternet, runOn, type DeviceDeps } from './devices';
import { announce } from '../work/leases';
import { xrogaConnect, type XrogaPluginPermissionMode } from '@/lib/xrogaConnect';
import { runTask, trimHistory, describeCall, type Reply, type ToolAnswer, type Added } from './agent';
import { learnedHints, rememberRun } from './learned';
import { forgetRoutine, nameRoutine, routineFor, saveRoutine } from './routines';
import { stayAwake } from './awake';
import { journal } from './history';
import { handover } from './handover';
import { beginGoal, claimCarryOn, dropTask, holdNotes, interruptedTask, stoppedTask, keepTask, pauseTask, savedTask, markBlocked, markDone, renderCheckpoint, setRemaining, type Notes } from './checkpoint';
import { inParts, saveBuild } from './saveBuild';
import { sketchPicture } from './sketch';
import { describeAttached, saveAttached, type Attached } from './attached';
import { describePrograms, namedPrograms, programsIn, type Program } from './programs';
import { describeFiles, rememberTurns, steadily } from './files';
import { githubTool } from './github';
import { mediaTool } from './media';
import { modelTool } from './modelTool';
import { pdfTool } from './pdf';
import { buildArchive, builtNote, runBuildTool, type BuildLink } from './buildWorker';
import { builds } from '@/lib/browserBuilder/runner';
import { runAppTool, type AppLink, type Apps } from './appWorker';
import { api, phase1ChatWithProgress } from '../api';
import { noComputer, runBrowserTask } from './handoff';
import { runTransfer } from './transfer';
import type { Progress } from './narration';
import { describeFolder, folderTool, pickFolder, type FolderHandle, type Mode } from './folder';

export const HELPER = 'http://127.0.0.1:47820';
export const KEY_NAME = 'xroga-computer-key';
export type { Mode };
/** The one choice in the chat bar, as connected apps know it. */
const APP_MODE: Record<Mode, XrogaPluginPermissionMode> = { auto: 'full_access', ask: 'low_risk', full: 'no_ask' };
export const modeOfApps = (mode: XrogaPluginPermissionMode): Mode => mode === 'no_ask' ? 'full' : mode === 'full_access' ? 'auto' : 'ask';
export interface ComputerState {
  connected: boolean;
  /** "ask" until the saved choice is known: nothing runs with more access than the person is known to have given. */
  mode: Mode;
  /** Whether `mode` is the person's own choice. Until then it is neither shown as theirs nor sent to the computer. */
  modeKnown: boolean;
  /** An action that waits for the reader's Allow. `always` allows it and everything else this task asks. */
  pending?: { text: string; answer: (allowed: boolean) => void; always?: () => void };
  /** Set from the click on "Connect my computer" until the computer answers. */
  waiting?: { how: 'file' | 'open' | 'terminal'; command?: string; blocked?: boolean };
  computer: string;
  /** Why a computer that should be there is not answering, in words for the reader. */
  problem?: string;
  /** The name of the folder picked in the browser, which needs nothing installed. */
  folder: string;
}

let state: ComputerState = { connected: false, mode: 'ask', modeKnown: false, computer: '', folder: '' };
/** What the person chose in this browser. A later read of the saved choice (every new composer reads it) never overrides it with an older or fallback answer. */
let chosenMode: Mode | undefined;
let readingMode: Promise<void> | undefined;
/** What Xroga itself notes comes first, as one item, so that it never pushes a part of the conversation out of the six the server takes. */
export const shapeEarlier = (notes: string[], chat: string[]): string[] => [...(notes.length ? [notes.join('\n\n')] : []), ...chat.slice(-5)];
let folder: FolderHandle | undefined;
const listeners = new Set<() => void>();
const change = (patch: Partial<ComputerState>) => { state = { ...state, ...patch }; listeners.forEach(listener => listener()); };
/**
 * One helper serves every open tab and holds one mode. A tab that still held the older choice pushed it back, so a
 * person on Full access was asked again by a task in another tab (2026-12-30): the choice is told to all of them.
 */
const tabs = typeof window !== 'undefined' && typeof BroadcastChannel === 'function' ? new BroadcastChannel('xroga-computer-mode') : undefined;
// Where a test runs this file, an open channel must not keep its process alive.
(tabs as { unref?: () => void } | undefined)?.unref?.();
if (tabs) tabs.onmessage = (event: MessageEvent) => {
  const mode = event.data as Mode;
  if (mode !== 'ask' && mode !== 'auto' && mode !== 'full') return;
  chosenMode = mode;
  change({ mode, modeKnown: true });
  if (mode === 'full') state.pending?.answer(true);
};

export function pairingKey(): string {
  let key = localStorage.getItem(KEY_NAME);
  if (!key) {
    key = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(KEY_NAME, key);
  }
  return key;
}

/** The small file the reader opens once. It is plain text and does only what it says. */
export const connectFile = (key: string, site: string) => [
  '@echo off', 'title Xroga computer connection',
  `set "XROGA_KEY=${key}"`, `set "XROGA_ORIGIN=${site}"`,
  // The helper is saved as a visible file and started from there. Nothing is piped into a shell.
  'if not exist "%LOCALAPPDATA%\\Xroga" mkdir "%LOCALAPPDATA%\\Xroga"',
  `curl.exe -fsS -o "%LOCALAPPDATA%\\Xroga\\connect.ps1" "${site}/connect/windows.ps1"`,
  'if errorlevel 1 (echo Xroga could not be reached. Check the internet connection and open this file again.& pause& exit /b 1)',
  'powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File "%LOCALAPPDATA%\\Xroga\\connect.ps1"', '',
].join('\r\n');
/** Mac and Linux do not run a downloaded script on a double click, so there it is one line for Terminal. */
export const connectCommand = (key: string, site: string) => `curl -fsSL ${site}/connect/unix.py | XROGA_KEY=${key} XROGA_REMEMBER=1 XROGA_ORIGIN=${site} python3`;
export const systemOf = (agent: string): 'windows' | 'unix' | 'phone' =>
  /Android|iPhone|iPad|iPod/i.test(agent) ? 'phone' : /Mac OS X|Macintosh|Linux|X11/.test(agent) ? 'unix' : 'windows';
const READY_NAME = 'xroga-computer-ready';
const TASK_LOCK = 'xroga-computer-task';

/** Chrome and Edge ask before a website may reach this device. A refusal looks like a silent helper, so it is read here. */
export async function browserBlocks(): Promise<boolean> {
  for (const name of ['loopback-network', 'local-network-access']) {
    try { return (await navigator.permissions.query({ name: name as PermissionName })).state === 'denied'; } catch { /* this browser has no such permission */ }
  }
  return false;
}

/** The task the computer holds a copy of: a page it has taken over from may no longer act on the computer for it. */
let heldTask: string | undefined;
const TASK_KEY_ID = 'xroga-computer-task-key';
const TASK_KEY_NAME = 'xroga-computer-task-name';
/** A key that can only ask for the next step of a task, for the computer to keep. The person removes it with the computer. */
async function makeTaskKey(): Promise<string | null> {
  const system = /"system":"Windows"/.test(state.computer) ? 'Windows' : /"system":"mac/i.test(state.computer) ? 'Mac' : 'Linux';
  let name = localStorage.getItem(TASK_KEY_NAME);
  if (!name) localStorage.setItem(TASK_KEY_NAME, name = `${system} ${globalThis.crypto.randomUUID().slice(0, 4)}`);
  try {
    const made = await apiFetch<{ id: string; token: string }>('/api/computer/devices/task-key', { method: 'POST', body: JSON.stringify({ name, system }) });
    localStorage.setItem(TASK_KEY_ID, made.id);
    return made.token;
  } catch { return null; }   // the task then runs here only, as it did before
}

async function helper(path: '/tool' | '/mode' | '/disconnect' | '/update', body: unknown, signal?: AbortSignal, again = false): Promise<ToolAnswer> {
  const response = await fetch(`${HELPER}${path}`, {
    method: 'POST', signal, cache: 'no-store', credentials: 'omit',
    headers: { authorization: `Bearer ${pairingKey()}`, 'content-type': 'application/json' },
    body: JSON.stringify(path === '/tool' && heldTask ? { ...(body as object), task: heldTask } : body),
  });
  if (response.status === 401) throw Object.assign(new Error('This browser is not paired with the computer that is connected. Choose "Connect my computer" here and open the file it gives once: the connection that is open stays, and both browsers can use it.'), { final: true });
  const answer = await response.json() as ToolAnswer;
  // A helper that asks although the person allows more may have restarted or been set by another tab. It is told the
  // choice again and the step, of which nothing was done, is sent once more. What it still asks about is shown.
  if (again || path !== '/tool' || !answer.needsApproval || (body as { approved?: boolean }).approved || !state.modeKnown || state.mode === 'ask') return answer;
  await helper('/mode', { mode: state.mode }, signal);
  return helper(path, body, signal, true);
}

/** What is installed, asked once and again after each task. The computer takes a few seconds the first time, so it is asked early. */
let installed: Promise<Program[]> | undefined;
const installedPrograms = (): Promise<Program[]> => installed ??= helper('/tool', { tool: 'map', args: {} })
  .then(answer => programsIn(answer.ok ? answer.result : undefined)).catch(() => { installed = undefined; return []; });

/** A connect window from before `see` could open a file would send a picture of the screen instead: that is never shown as the file. */
const ofThatFile = (name: string, args: Record<string, unknown>, answer: ToolAnswer): ToolAnswer =>
  name === 'see' && args.path && answer.ok && !(answer.result as { path?: unknown } | undefined)?.path
    ? { ok: false, error: 'This connection cannot open a picture file yet. It updates itself after this task; until then open the picture on the computer and use see on its window.' }
    : answer;

/** What reaching the person's other computers over the internet needs. */
const reach = (signal: AbortSignal, local: boolean, onProgress?: (event: Progress) => void): DeviceDeps => ({
  onPaused: () => onProgress?.({ phase: 'waiting', what: 'computer' }),
  api: apiFetch,
  local: local ? (tool, args, approved) => helper('/tool', { tool, args, approved }, signal) : undefined,
  pairingKey,
  site: window.location.origin,
  server: API_URL,
  here: state.computer,
});

/** The same planner and chat route an ordinary message uses, so apps keep their own approvals and billing. */
const apps: Apps = {
  plan: (message, history, signal) => api.phase1.plan(message, history, undefined, undefined, undefined, signal),
  chat: (body, signal) => phase1ChatWithProgress(body, { signal }),
};

/** What the builder made in this chat is zipped here and written to the computer by its helper. */
async function saveBuiltFiles(buildId: string | undefined, args: Record<string, unknown>, approved: boolean, signal: AbortSignal, notes?: Notes): Promise<ToolAnswer> {
  const built = await buildArchive(buildId, builds);
  return saveBuild(built ? buildId! : null, args, approved, (tool, toolArgs, ok) => helper('/tool', { tool, args: toolArgs, approved: ok }, signal), { download: async () => built! }, notes);
}

/**
 * The helper switches to the newest version inside the same connection, so nobody has to close a window or connect
 * again. It is asked in the background, when the page first meets the computer and after a task, so a task never waits
 * for the question; it only waits if a switch is under way. An older helper that cannot do this is used as it is.
 */
let switching: Promise<void> | undefined;
function updateHelper(): void {
  switching ??= (async () => {
    // Another tab's task holds this lock: the helper is left alone until it is over.
    const held = await globalThis.navigator?.locks?.query().then(all => all.held?.some(lock => lock.name === TASK_LOCK)).catch(() => false);
    if (held) return;
    const answer = await helper('/update', {});
    if (!(answer.ok && (answer.result as { updating?: boolean } | undefined)?.updating)) return;
    for (let attempt = 0; attempt < 40; attempt += 1) {
      await new Promise(resolve => setTimeout(resolve, 500));
      try { if ((await helper('/tool', { tool: 'info', args: {} })).ok) return; } catch { /* still starting */ }
    }
  })().catch(() => { /* the helper that is there goes on working */ }).finally(() => { switching = undefined; });
}

export const computer = {
  state: () => state,
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  /**
   * Opens something made for the person on their computer. Their click is the yes. A folder is opened only after the helper has
   * listed it: the same words without a folder behind them could start a program.
   */
  async open(target: string, folder = false): Promise<string | undefined> {
    try {
      if (folder && !(await helper('/tool', { tool: 'list', args: { path: target }, approved: true })).ok) return 'That folder is not there any more.';
      const answer = await helper('/tool', { tool: 'open', args: { target: folder ? target.replace(/[\\/]*$/, target.includes('\\') ? '\\' : '/') : target, show: true }, approved: true });
      return answer.ok ? undefined : answer.error ?? 'It could not be opened.';
    } catch { return 'Your computer is not connected. Choose "Connect my computer" and try again.'; }
  },
  /** Asks the helper whether it is there; quiet when it is not. */
  async check(): Promise<boolean> {
    try {
      const answer = await helper('/tool', { tool: 'info', args: {} });
      if (!answer.ok) throw new Error(answer.error);
      const first = !state.connected;
      // A helper that started again (an update, a crash, a restart of the computer) begins in "ask". Whatever the person chose is pushed
      // again whenever the helper reports a different mode, not only on the first connection, so a long task never falls back to asking.
      const reported = (answer.result as { mode?: unknown } | undefined)?.mode;
      if (state.modeKnown && (first || (typeof reported === 'string' && reported !== state.mode))) await helper('/mode', { mode: state.mode });
      localStorage.setItem(READY_NAME, '1');
      change({ connected: true, waiting: undefined, problem: undefined, computer: JSON.stringify(answer.result).slice(0, 3_000) });
      if (first) { updateHelper(); void switching?.then(installedPrograms); }
      return true;
    } catch (error) {
      if (state.connected) change({ connected: false });
      // A helper that answers with a refusal, or a browser that will not let the page reach it, looks from here like
      // no computer at all. Either is said, or the person sees their helper running and nothing happening.
      const problem = (error as { final?: boolean }).final ? (error as Error).message
        : localStorage.getItem(READY_NAME) && await browserBlocks() ? 'Your browser is blocking Xroga from reaching your computer. Click the icon left of the web address, allow access to this device, then reload.'
        : undefined;
      if (state.problem !== problem) change({ problem });
      if (state.waiting) {
        const blocked = await browserBlocks();
        if (state.waiting && state.waiting.blocked !== blocked) change({ waiting: { ...state.waiting, blocked } });
      }
      return false;
    }
  },
  /**
   * A website cannot start anything on a computer by itself. The first time, the reader opens the downloaded file
   * (or pastes one line on a Mac or Linux); after that this button can start it, and the browser asks first.
   */
  connect(again = false) {
    if (systemOf(navigator.userAgent) !== 'windows') {
      // Connected here before: the helper left something that answers this link, as on Windows.
      if (!again && state.waiting?.how !== 'open' && localStorage.getItem(READY_NAME)) {
        window.location.href = 'xroga-computer://start';
        change({ waiting: { how: 'open' } });
        return;
      }
      const command = connectCommand(pairingKey(), window.location.origin);
      void navigator.clipboard?.writeText(command).catch(() => undefined);
      change({ waiting: { how: 'terminal', command } });
      return;
    }
    // A file that is already waiting is not downloaded a second time.
    if (!again && state.waiting?.how === 'file') return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([connectFile(pairingKey(), window.location.origin)], { type: 'application/octet-stream' }));
    link.download = 'Connect Xroga.cmd';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    change({ waiting: { how: 'file' } });
  },
  /** A command the reader typed into the Terminal: their pressing Enter is the Allow. */
  command: (tool: 'run' | 'output' | 'input' | 'kill', args: Record<string, unknown>) => helper('/tool', { tool, args, approved: true }),
  cancelConnect() { change({ waiting: undefined }); },
  /** Whether this browser has paired before, so asking the helper is expected. */
  paired: () => Boolean(localStorage.getItem(KEY_NAME)),
  /** Whether a message can be tried on the computer or the shared folder right now. */
  async ready(): Promise<boolean> {
    // A computer added for internet access can be worked on from here, with nothing connected to this browser.
    return Boolean(state.folder) || (computer.paired() && await computer.check()) || (await devices(apiFetch)).some(device => device.online);
  },
  /** Reads the saved choice, so it is the same on every visit. It is asked for until it is known: never guessed, never replaced by "ask". */
  loadMode(): Promise<void> {
    return readingMode ??= computer.readMode().finally(() => { readingMode = undefined; });
  },
  async readMode() {
    let saved: Awaited<ReturnType<typeof xrogaConnect.permissionPolicy.get>> | undefined;
    for (const wait of [0, 1_000, 3_000, 8_000, 20_000]) {
      if (wait) await new Promise(resolve => setTimeout(resolve, wait));
      if (chosenMode) return;
      saved = await xrogaConnect.permissionPolicy.get().catch(() => undefined);
      if (saved) break;
    }
    if (!saved) return;
    if (!chosenMode) change({ mode: modeOfApps(saved.mode), modeKnown: true });
    if (state.connected) await helper('/mode', { mode: state.mode }).catch(() => change({ connected: false }));
  },
  async chooseFolder() {
    folder = await pickFolder();
    change({ folder: folder.name, waiting: undefined });
  },
  async setMode(mode: Mode) {
    const { mode: before, modeKnown } = state;
    chosenMode = mode;
    change({ mode, modeKnown: true });
    try {
      await xrogaConnect.permissionPolicy.update(APP_MODE[mode]);
      tabs?.postMessage(mode);
    } catch (error) {
      chosenMode = before === mode ? chosenMode : undefined;
      change({ mode: before, modeKnown });
      throw error;
    }
    if (state.connected) await helper('/mode', { mode }).catch(() => change({ connected: false }));
    // Choosing Full access while a step waits for Allow is that Allow.
    if (mode === 'full') state.pending?.answer(true);
  },
  async disconnect() {
    state.pending?.answer(false);
    await helper('/disconnect', {}).catch(() => undefined);
    const held = localStorage.getItem(TASK_KEY_ID);
    if (held) {
      localStorage.removeItem(TASK_KEY_ID);
      void apiFetch(`/api/computer/devices/${held}`, { method: 'DELETE' }).catch(() => undefined);
    }
    // Disconnect removes what the link started, so the next "Connect computer" sets it up again.
    localStorage.removeItem(READY_NAME);
    folder = undefined;
    change({ connected: false, folder: '', waiting: undefined });
  },
  /** A request that was cut off and is running nowhere now, so it can be carried on. Another open tab holds the lock. */
  async interrupted(): Promise<string | undefined> {
    const request = interruptedTask();
    if (!request || !navigator.locks) return undefined;
    return navigator.locks.request(TASK_LOCK, { ifAvailable: true }, async lock => (lock && claimCarryOn() ? request : undefined));
  },
  /**
   * Carries out one message on the computer, reporting each step. Gives null when the ordinary Workspace should answer
   * instead: the message is not about the computer, or nothing could be started.
   */
  async run(request: string, earlier: string[], signal: AbortSignal, onStep: (text: string) => void, goal = request, onProgress?: (event: Progress) => void, link: BuildLink & AppLink & { attached?: Attached; added?: Added } = {}): Promise<string | null> {
    // The full connection, when there is one, can do everything the folder can.
    const inFolder = state.connected ? undefined : folder;
    // A task sent right after the page opened waits a moment for the saved permission, instead of asking for things already allowed.
    if (!state.modeKnown) await Promise.race([computer.loadMode(), new Promise(resolve => setTimeout(resolve, 5_000))]);
    const steps: string[] = [];
    // The person may open another chat while this goes on: its notes stay those of the chat it was asked in.
    const { notes, release: letGo } = holdNotes();
    link.notes = notes;
    const saved = savedTask(request, notes);
    const stopped = saved ? [] : stoppedTask(request, earlier, describeCall, notes);
    const runId = saved?.runId ?? globalThis.crypto.randomUUID();
    // A task carried on goes on in the same record, after what may have been written and not yet noted here.
    const received = Date.now(), log = journal(runId, body => apiFetch('/api/computer/history', { method: 'POST', body: JSON.stringify(body) }), Date.now, saved ? (saved.logged ?? 0) + 100 : 0);
    beginGoal(saved?.request ?? goal, notes);
    link.asked ??= goal;
    // Made ready once, while the first step is being prepared, and sent the same way with each step.
    const attached = describeAttached(link.attached).catch(() => link.attached?.files.map((file, at) => ({ name: file.name || `attachment-${at + 1}` })));
    let about = '';
    const others = describeDevices(await devices(apiFetch));
    // A step costs far more than this short wait, which is only needed when the computer was connected a moment ago.
    const programs = state.connected && !inFolder
      ? describePrograms(namedPrograms(await Promise.race([installedPrograms(), new Promise<Program[]>(resolve => setTimeout(() => resolve([]), 4_000))]), [request, ...earlier.filter(line => line.startsWith('Person:')).slice(-2)].join('\n')))
      : '';
    const steady = steadily();
    const describeHere = () => steady(`${state.connected}|${state.mode}|${inFolder?.name ?? ''}|${state.computer}`, () => {
      const here = inFolder ? describeFolder(inFolder.name) : state.connected ? state.computer : others ? 'No computer is connected to this browser.' : noComputer();
      const files = state.connected ? describeFiles() : '';
      const room = 12_000 - (others?.length ?? 0) - files.length - programs.length - 3;
      return [here.slice(0, Math.max(room, 600)), programs, files, others].filter(Boolean).join('\n').slice(0, 12_000);
    });
    const named = state.connected ? nameRoutine(request) : undefined;
    if (named) { letGo(); return named; }
    // With the full connection, the task can go on after this page is closed.
    const hand = state.connected && !inFolder && typeof window !== 'undefined' && typeof location !== 'undefined' ? handover({
      url: HELPER, key: pairingKey, runId, page: window, taskKey: makeTaskKey,
      job: { request: saved?.request ?? request, api: API_URL || location.origin, origin: location.origin, port: Number(new URL(HELPER).port), posix: !/"system":"Windows"/.test(state.computer) },
    }) : undefined;
    const away = saved ? await hand?.take() : undefined;
    if (away?.state === 'done' && away.answer) { dropTask(saved!.request, notes); letGo(); return away.answer; }
    const resume = away && away.turns.length > (saved?.turns.length ?? 0) ? away.turns : saved?.turns;
    let lastBody: Record<string, unknown> = {}, lastTurns = resume ?? [];
    const over = announce(`computer-${runId}`, goal);
    if (state.connected && !inFolder) await switching;
    let release = () => {};
    void globalThis.navigator?.locks?.request(TASK_LOCK, { mode: 'shared' }, () => new Promise<void>(done => { release = done; }));
    const awake = stayAwake();
    // Read once, so the text sent with every step of this task stays the same and is not paid for again.
    let learned: string[] = [];
    // The person's "Always allow" lasts until this task ends.
    let allowAll = false;
    try { learned = learnedHints(saved?.request ?? request); } catch { /* storage may be unavailable */ }
    // While a task runs, the helper is asked every 10 seconds which mode it holds, and told again if it restarted and fell back to "ask".
    const keepMode = state.connected ? setInterval(() => { void computer.check(); void hand?.alive(); }, 10_000) : undefined;
    heldTask = hand ? runId : undefined;
    let taken = false;
    log.add('user.request_received', (saved?.request ?? request).replace(/\s+/g, ' ').slice(0, 200), 'done', received);
    let ended = false;
    try {
      const answer = await runTask({
        resume,
        added: link.added,
        sketch: sketchPicture,
        keep: turns => { rememberTurns(turns.slice(-30)); lastTurns = turns; void hand?.keep(trimHistory(turns), lastBody); keepTask({ request: saved?.request ?? request, runId, logged: log.count(), turns: trimHistory(turns) }, notes); },
        trace: (name, what, stateOf, from) => log.add(name, what, stateOf, from),
        step: async (turns, stepSignal, picture, clock, others, broken) => { const given = await attached; lastBody = { request: (saved?.request ?? request).slice(0, 400_000), parts: true, computer: describeHere(), earlier: shapeEarlier([...renderCheckpoint(notes), ...stopped, ...builtNote(link.buildId, builds)], earlier), ...(given ? { attached: given } : {}), ...(about ? { about } : {}), ...(learned.length ? { learned } : {}) };
          // The page was silent long enough for the computer to take the task: it stays there, and this page collects it.
          if (await hand?.alive()) { taken = true; throw new TypeError('network connection: the computer is carrying this task on'); }
          void hand?.keep(turns.length ? turns : lastTurns, lastBody).then(held => {
            // Closed before the first step is back, the computer still goes on: the page must know to ask it.
            if (held && !lastTurns.length && !ended) keepTask({ request: saved?.request ?? request, runId, turns: [], away: true }, notes);
          });
          const reply = await apiFetch<Reply>('/api/computer/step', { method: 'POST', signal: stepSignal, body: JSON.stringify({ attempt: crypto.randomUUID(), ...lastBody, turns, picture, ...(others?.length ? { others } : {}), ...(clock ? { clock } : {}), ...(broken ? { broken } : {}) }) }); if (reply.about) about = reply.about; return reply; },
        tool: async (name, args, approved, toolSignal) => name === 'browser'
          ? runBrowserTask(args, toolSignal, undefined, { mode: state.mode, approved }, notes)
          : name === 'app'
          ? runAppTool(args, link, toolSignal, apps)
          : name === 'build'
          ? runBuildTool(args, Object.assign(link, { read: async (path: string) => {
            // Read in the pieces the helper gives, as a folder sent to GitHub is.
            let text = '', at = 0, more = true;
            while (more && text.length <= 1_200_000) {
              const from = { path, from: at };
              const read = await (inFolder ? folderTool(inFolder, state.mode, 'read', from, approved, toolSignal) : helper('/tool', { tool: 'read', args: from, approved }, toolSignal));
              if (!read.ok) return undefined;
              const piece = read.result as { text?: string; more?: boolean; next?: number; characters?: number };
              text += piece.text ?? '';
              at = piece.next ?? at + (piece.text ?? '').length;
              more = Boolean(piece.text) && (piece.more ?? at < (piece.characters ?? 0));
            }
            return text;
          } }), toolSignal, builds)
          : name === 'computers'
          ? computersTool(args, approved, toolSignal, reach(toolSignal, state.connected, onProgress))
          : name === 'save_attached' && (inFolder || !(state.connected || overInternet(args)))
          ? { ok: false, error: 'Putting an attached file on the computer needs the full computer connection.' }
          : name === 'save_attached'
          ? saveAttached(link.attached, args, approved, (tool, toolArgs, ok) => overInternet(args)
            ? runOn({ ...toolArgs, on: args.on }, tool, ok, toolSignal, reach(toolSignal, state.connected, onProgress))
            : helper('/tool', { tool, args: toolArgs, approved: ok }, toolSignal))
          : overInternet(args)
          ? runOn(args, name, approved, toolSignal, reach(toolSignal, state.connected, onProgress))
          : !state.connected && !inFolder
          ? { ok: false, error: 'No computer is connected, so this cannot be done here.' }
          : name === 'save_build'
          ? (inFolder
            ? { ok: false, error: 'Saving a build needs the full computer connection, not a shared folder. Use Download ZIP in the build.' }
            : saveBuiltFiles(link.buildId, args, approved, toolSignal, notes))
          : name === 'skill'
          ? apiFetch<Record<string, unknown>>('/api/computer/skill', { method: 'POST', signal: toolSignal, body: JSON.stringify({ find: args.find, open: args.open, ask: args.ask }) })
            .then(result => ({ ok: true, result }), error => ({ ok: false, error: error instanceof Error ? error.message : 'The skill library could not be reached.' }))
          : name === 'pdf' || name === 'media' || name === 'model'
          ? (inFolder
            ? { ok: false, error: 'This needs the full computer connection, not a shared folder.' }
            : (name === 'pdf' ? pdfTool : name === 'model' ? modelTool : (given: typeof args, call: Parameters<typeof mediaTool>[1]) => mediaTool(given, call, toolSignal))(args, (tool, toolArgs) => helper('/tool', { tool, args: toolArgs, approved }, toolSignal)))
          : name === 'github'
          ? githubTool(args, {
            call: (tool, toolArgs) => inFolder ? folderTool(inFolder, state.mode, tool, toolArgs, approved, toolSignal) : helper('/tool', { tool, args: toolArgs, approved }, toolSignal),
            send: body => apiFetch('/api/computer/github', { method: 'POST', signal: toolSignal, body: JSON.stringify(body) }),
            onCard: link.onCard,
          })
          : name === 'transfer'
          ? (inFolder
            ? { ok: false, error: 'Sending files between computers needs the full computer connection, not a shared folder.' }
            : runTransfer(args, approved, {
              api: body => apiFetch<Record<string, unknown>>('/api/computer/transfer', { method: 'POST', signal: toolSignal, body: JSON.stringify(body) }),
              run: (command, ok) => helper('/tool', { tool: 'run', args: { command }, approved: ok }, toolSignal),
              windows: /"system":"Windows"/.test(state.computer),
            }))
          : inFolder
          ? folderTool(inFolder, state.mode, name, args, approved, toolSignal)
          : inParts(name, name === 'read' ? { ...args, base64: undefined } : args, sent => helper('/tool', { tool: name, args: sent, approved }, toolSignal)).then(answer => ofThatFile(name, args, answer)),
        approve: (name, args, approveSignal) => new Promise<boolean>(resolve => {
          // A step already done once that would send or pay a second time is still the person's own choice.
          if (allowAll && args.again !== true) return resolve(true);
          const answer = (allowed: boolean) => { change({ pending: undefined }); resolve(allowed); };
          approveSignal.addEventListener('abort', () => answer(false), { once: true });
          // In "Approve for me" one yes covers the ordinary work in that window; what it covers is said where it is given.
          const covers = state.mode === 'auto' && args.window && args.final !== true && ['click', 'type', 'keys', 'mouse'].includes(name);
          change({ pending: { text: `${describeCall(name, args)}${args.final === true ? ' (this sends, pays, publishes or deletes for good)' : covers ? ' (and go on working in this window)' : ''}`, answer, ...(args.again === true ? {} : { always: () => { allowAll = true; answer(true); } }) } });
        }),
        measure: state.connected && !inFolder ? (args, measureSignal) => helper('/tool', { tool: 'measure', args, approved: false }, measureSignal) : undefined,
        posix: state.connected && !/"system":"Windows"/.test(state.computer),
        timed: clock => console.info('[computer-run]', JSON.stringify(clock)),
        onStep: text => { steps.push(text); onStep(text); },
        onProgress,
        routine: state.connected ? routineFor(request) : undefined,
        routineFailed: () => forgetRoutine(request),
        finish: reply => {
          const line = (reply.done ?? '').replace(/^\{=[^}]*\}\s*/, '').split(/\n\s*\n/)[0]!.trim();
          if (reply.status === 'complete') { markDone(line, undefined, notes); setRemaining([], notes); }
          else if (reply.status === 'partial' || reply.status === 'blocked') { forgetRoutine(request); setRemaining(reply.remaining ?? [], notes); markBlocked(line, notes); }
        },
        learn: (turns, took, said) => { try { rememberRun(saved?.request ?? request, turns, took); if (said && state.connected) saveRoutine(request, turns); } catch { /* storage may be unavailable */ } },
      }, signal);
      ended = true;
      dropTask(saved?.request ?? request, notes);
      log.add('workspace.response_delivered', '', 'done', received);
      return answer;
    } catch (error) {
      ended = true;
      log.add('workspace.response_delivered', '', signal.aborted ? 'stopped' : 'failed', received);
      // Stop only stops: the steps are kept for "continue", and it does not start again by itself.
      if (signal.aborted) { pauseTask(notes); throw error; }
      // A lost connection is not an ending: the task carries on by itself once it is back.
      const broke = lineBroke(error);
      if (!broke) pauseTask(notes);
      if (!steps.length) return null;
      const done = steps.slice(-8).map(step => `- ${step}`).join('\n');
      if (taken) return '{=Carried on by your computer yellow}\n\nYour computer went on with this task while the page was away. Xroga collects it in a moment.';
      if (broke) return `{=Waiting for the connection yellow}\n\nThe connection was lost. The task goes on by itself as soon as it is back.\n\nLast steps tried:\n${done}`;
      return `{=Stopped before finishing red}\n\n${error instanceof Error ? error.message : 'Unknown reason.'}\n\nLast steps tried:\n${done}`;
    } finally {
      if (keepMode) clearInterval(keepMode);
      heldTask = undefined;
      void hand?.end();
      void log.flush();
      release();
      letGo();
      void awake.then(rest => rest());
      installed = undefined;   // a task may have installed something
      if (state.connected && !inFolder) setTimeout(updateHelper, 1_000);
      over();
      if (state.pending) change({ pending: undefined });
    }
  },
};
