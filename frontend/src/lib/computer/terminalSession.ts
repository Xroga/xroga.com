import { computer, systemOf } from './store';
import type { ToolAnswer } from './agent';

export interface TerminalEntry { id: number; command: string; cwd: string; output: string; exitCode?: number | null }
export interface TerminalState { entries: readonly TerminalEntry[]; cwd: string; running: boolean }
type Run = (tool: 'run' | 'output' | 'input' | 'kill', args: Record<string, unknown>) => Promise<ToolAnswer>;
interface Job { id?: number; running?: boolean; exitCode?: number | null; output?: string }

/** The reader's own terminal: it stays as it was while they move between tabs. */
export function createTerminalSession(run: Run, windows: () => boolean) {
  let state: TerminalState = { entries: [], cwd: '', running: false };
  let job: number | undefined;
  let next = 0;
  const listeners = new Set<() => void>();
  const change = (patch: Partial<TerminalState>) => { state = { ...state, ...patch }; listeners.forEach((listen) => listen()); };
  const update = (id: number, patch: Partial<TerminalEntry>) => change({ entries: state.entries.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)) });
  const plain = (text: string) => text.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, '').replace(/\r/g, '').trimEnd();

  async function ask(tool: Parameters<Run>[0], args: Record<string, unknown>): Promise<Job> {
    const answer = await run(tool, args);
    if (!answer.ok) throw new Error(answer.error || 'The computer did not run it.');
    return (answer.result ?? {}) as Job;
  }

  return {
    state: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    async enter(line: string): Promise<void> {
      if (state.running) {
        if (job !== undefined) await ask('input', { id: job, text: line }).catch(() => undefined);
        return;
      }
      const command = line.trim();
      if (command === 'clear' || command === 'cls') { change({ entries: [] }); return; }
      const id = ++next;
      // Each command starts a fresh shell, so a change of folder is remembered here.
      const move = /^cd\s+(.+)$/i.exec(command);
      const sent = !move ? command : windows() ? `Set-Location ${move[1]} -ErrorAction Stop; (Get-Location).Path` : `cd ${move[1]} && pwd`;
      change({ running: true, entries: [...state.entries, { id, command, cwd: state.cwd, output: '' }] });
      try {
        let got = await ask('run', { command: sent, ...(state.cwd ? { cwd: state.cwd } : {}) });
        job = got.id;
        while (got.running) {
          update(id, { output: plain(got.output ?? '') });
          got = await ask('output', { id: job, waitMs: 2_000 });
        }
        const output = plain(got.output ?? '');
        if (move && !got.exitCode) change({ cwd: output.split('\n').pop()!.trim() });
        update(id, { output: move && !got.exitCode ? '' : output, exitCode: got.exitCode });
      } catch (error) {
        update(id, { output: error instanceof Error ? error.message : 'The computer could not be reached.', exitCode: 1 });
      } finally {
        job = undefined;
        change({ running: false });
      }
    },
    async kill(): Promise<void> { if (job !== undefined) await ask('kill', { id: job }).catch(() => undefined); },
  };
}

export const terminalSession = createTerminalSession((tool, args) => computer.command(tool, args), () => typeof navigator !== 'undefined' && systemOf(navigator.userAgent) === 'windows');
