/** The connection to the reader's computer and the task running on it. Only this browser holds the pairing key. */
import { apiFetch } from '@/lib/api';
import { runTask, describeCall, type Reply, type ToolAnswer } from './agent';

export const HELPER = 'http://127.0.0.1:47820';
export const KEY_NAME = 'xroga-computer-key';
export type Mode = 'auto' | 'ask' | 'full';
export interface Line { from: 'you' | 'step' | 'xroga' | 'problem'; text: string }
export interface ComputerState {
  open: boolean;
  connected: boolean;
  mode: Mode;
  busy: boolean;
  lines: Line[];
  pending?: { text: string; answer: (allowed: boolean) => void };
  computer: string;
}

let state: ComputerState = { open: false, connected: false, mode: 'auto', busy: false, lines: [], computer: '' };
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

export const connectCommand = (key: string, site: string) => `$env:XROGA_KEY='${key}'; irm ${site}/connect/windows.ps1 | iex`;

async function helper(path: '/tool' | '/mode' | '/disconnect', body: unknown, signal?: AbortSignal): Promise<ToolAnswer> {
  const response = await fetch(`${HELPER}${path}`, {
    method: 'POST', signal, cache: 'no-store', credentials: 'omit',
    headers: { authorization: `Bearer ${pairingKey()}`, 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (response.status === 401) throw new Error('This computer was connected with another key. Close the PowerShell window and paste the new line.');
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
      change({ connected: true, computer: JSON.stringify(answer.result).slice(0, 3_000) });
      return true;
    } catch {
      if (state.connected) change({ connected: false });
      return false;
    }
  },
  async setMode(mode: Mode) {
    change({ mode });
    if (state.connected) await helper('/mode', { mode }).catch(() => change({ connected: false }));
  },
  stop() { running?.abort(); state.pending?.answer(false); change({ busy: false, pending: undefined }); },
  async disconnect() {
    computer.stop();
    await helper('/disconnect', {}).catch(() => undefined);
    localStorage.removeItem(KEY_NAME);
    change({ connected: false, lines: [] });
  },
  async send(request: string) {
    if (state.busy) return;
    const earlier = state.lines.filter(line => line.from === 'you' || line.from === 'xroga').slice(-6).map(line => `${line.from === 'you' ? 'Person' : 'You'}: ${line.text.slice(0, 1_500)}`);
    const controller = new AbortController();
    running = controller;
    say({ from: 'you', text: request });
    change({ busy: true });
    try {
      const answer = await runTask({
        step: (turns, signal) => apiFetch<Reply>('/api/computer/step', { method: 'POST', signal, body: JSON.stringify({ attempt: crypto.randomUUID(), request: request.slice(0, 8_000), computer: state.computer, earlier, turns }) }),
        tool: (name, args, approved, signal) => helper('/tool', { tool: name, args, approved }, signal),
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
