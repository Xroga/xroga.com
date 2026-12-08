/** The connection to the reader's computer and the task running on it. Only this browser holds the pairing key. */
import { apiFetch } from '@/lib/api';
import { xrogaConnect, type XrogaPluginPermissionMode } from '@/lib/xrogaConnect';
import { runTask, describeCall, type Reply, type ToolAnswer } from './agent';
import { describeFolder, folderTool, pickFolder, type FolderHandle, type Mode } from './folder';

export const HELPER = 'http://127.0.0.1:47820';
export const KEY_NAME = 'xroga-computer-key';
export type { Mode };
/** The one choice in the chat bar, as connected apps know it. */
const APP_MODE: Record<Mode, XrogaPluginPermissionMode> = { auto: 'full_access', ask: 'low_risk', full: 'no_ask' };
export const modeOfApps = (mode: XrogaPluginPermissionMode): Mode => mode === 'no_ask' ? 'full' : mode === 'full_access' ? 'auto' : 'ask';
export interface Line { from: 'you' | 'step' | 'xroga' | 'problem'; text: string }
export interface ComputerState {
  open: boolean;
  connected: boolean;
  mode: Mode;
  busy: boolean;
  lines: Line[];
  pending?: { text: string; answer: (allowed: boolean) => void };
  computer: string;
  /** The name of the folder picked in the browser, which needs nothing installed. */
  folder: string;
}

let state: ComputerState = { open: false, connected: false, mode: 'auto', busy: false, lines: [], computer: '', folder: '' };
let folder: FolderHandle | undefined;
const listeners = new Set<() => void>();
const change = (patch: Partial<ComputerState>) => { state = { ...state, ...patch }; listeners.forEach(listener => listener()); };
const say = (line: Line) => change({ lines: [...state.lines.slice(-200), line] });
let running: AbortController | undefined;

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
  `set "XROGA_KEY=${key}"`, 'set "XROGA_REMEMBER=1"',
  `powershell.exe -NoProfile -Command "irm ${site}/connect/windows.ps1 | iex"`, '',
].join('\r\n');
/** Mac and Linux do not run a downloaded script on a double click, so there it is one line for Terminal. */
export const connectCommand = (key: string, site: string) => `curl -fsSL ${site}/connect/unix.py | XROGA_KEY=${key} python3`;
export const systemOf = (agent: string): 'windows' | 'unix' | 'phone' =>
  /Android|iPhone|iPad|iPod/i.test(agent) ? 'phone' : /Mac OS X|Macintosh|Linux|X11/.test(agent) ? 'unix' : 'windows';
const READY_NAME = 'xroga-computer-ready';

async function helper(path: '/tool' | '/mode' | '/disconnect', body: unknown, signal?: AbortSignal): Promise<ToolAnswer> {
  const response = await fetch(`${HELPER}${path}`, {
    method: 'POST', signal, cache: 'no-store', credentials: 'omit',
    headers: { authorization: `Bearer ${pairingKey()}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (response.status === 401) throw new Error('This computer was connected with another key. Close the Xroga window on this computer, then connect again.');
  return response.json() as Promise<ToolAnswer>;
}

export const computer = {
  state: () => state,
  subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  open(open: boolean) { change({ open }); },
  /** Asks the helper whether it is there; quiet when it is not. */
  async check(): Promise<boolean> {
    try {
      const answer = await helper('/tool', { tool: 'info', args: {} });
      if (!answer.ok) throw new Error(answer.error);
      if (!state.connected) await helper('/mode', { mode: state.mode });
      if (systemOf(navigator.userAgent) === 'windows') localStorage.setItem(READY_NAME, '1');
      change({ connected: true, computer: JSON.stringify(answer.result).slice(0, 3_000) });
      return true;
    } catch {
      if (state.connected) change({ connected: false });
      return false;
    }
  },
  /**
   * A website cannot start anything on a computer by itself. The first time, the reader opens the downloaded file;
   * after that Windows can start it from this button, and the browser asks first. Returns what happened.
   */
  connect(again = false): 'opening' | 'downloaded' {
    if (!again && localStorage.getItem(READY_NAME)) {
      window.location.href = 'xroga-computer://start';
      return 'opening';
    }
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([connectFile(pairingKey(), window.location.origin)], { type: 'application/octet-stream' }));
    link.download = 'Connect Xroga.cmd';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    return 'downloaded';
  },
  command: () => connectCommand(pairingKey(), window.location.origin),
  /** Reads the saved choice, so it is the same on every visit. */
  async loadMode() {
    const saved = await xrogaConnect.permissionPolicy.get().catch(() => undefined);
    if (!saved) return;
    change({ mode: modeOfApps(saved.mode) });
    if (state.connected) await helper('/mode', { mode: state.mode }).catch(() => change({ connected: false }));
  },
  async chooseFolder() {
    folder = await pickFolder();
    change({ folder: folder.name, open: true, lines: [] });
  },
  async setMode(mode: Mode) {
    const before = state.mode;
    change({ mode });
    try {
      await xrogaConnect.permissionPolicy.update(APP_MODE[mode]);
    } catch (error) {
      change({ mode: before });
      throw error;
    }
    if (state.connected) await helper('/mode', { mode }).catch(() => change({ connected: false }));
  },
  stop() { running?.abort(); state.pending?.answer(false); change({ busy: false, pending: undefined }); },
  async disconnect() {
    computer.stop();
    await helper('/disconnect', {}).catch(() => undefined);
    localStorage.removeItem(KEY_NAME);
    localStorage.removeItem(READY_NAME);
    folder = undefined;
    change({ connected: false, folder: '', lines: [] });
  },
  async send(request: string) {
    if (state.busy) return;
    const earlier = state.lines.filter(line => line.from === 'you' || line.from === 'xroga').slice(-6).map(line => `${line.from === 'you' ? 'Person' : 'You'}: ${line.text.slice(0, 1_500)}`);
    // The full connection, when there is one, can do everything the folder can.
    const inFolder = state.connected ? undefined : folder;
    const controller = new AbortController();
    running = controller;
    say({ from: 'you', text: request });
    change({ busy: true });
    try {
      const answer = await runTask({
        step: (turns, signal, picture) => apiFetch<Reply>('/api/computer/step', { method: 'POST', signal, body: JSON.stringify({ attempt: crypto.randomUUID(), request: request.slice(0, 8_000), computer: inFolder ? describeFolder(inFolder.name) : state.computer, earlier, turns, picture }) }),
        tool: (name, args, approved, signal) => inFolder
          ? folderTool(inFolder, state.mode, name, args, approved, signal)
          : helper('/tool', { tool: name, args, approved }, signal),
        approve: (name, args, signal) => new Promise<boolean>(resolve => {
          const answer = (allowed: boolean) => { change({ pending: undefined }); resolve(allowed); };
          signal.addEventListener('abort', () => answer(false), { once: true });
          change({ pending: { text: describeCall(name, args), answer } });
        }),
        onStep: text => say({ from: 'step', text }),
      }, controller.signal);
      say({ from: 'xroga', text: answer });
    } catch (error) {
      if (!controller.signal.aborted) say({ from: 'problem', text: error instanceof Error ? error.message : 'The task stopped.' });
      else say({ from: 'problem', text: 'Stopped.' });
    } finally {
      if (running === controller) change({ busy: false, pending: undefined });
    }
  },
};
