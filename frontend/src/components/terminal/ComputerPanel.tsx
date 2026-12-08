'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Monitor, Square, X } from 'lucide-react';
import { computer, connectCommand, pairingKey, type Mode } from '@/lib/computer/store';

const MODES: ReadonlyArray<{ id: Mode; label: string; about: string }> = [
  { id: 'auto', label: 'Auto', about: 'Reads and edits on its own. Asks before deleting or running most commands.' },
  { id: 'ask', label: 'Accept edits', about: 'Reads on its own. Asks before every change or command.' },
  { id: 'full', label: 'Full access', about: 'Does everything your Windows account can with files, commands and programs, without asking. A file or page it reads could try to mislead it.' },
];

export function useComputer() {
  return useSyncExternalStore(computer.subscribe, computer.state, computer.state);
}

export default function ComputerPanel() {
  const state = useComputer();
  const [command, setCommand] = useState('');
  const [copied, setCopied] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!state.open) return;
    setCommand(connectCommand(pairingKey(), window.location.origin));
    void computer.check();
    const timer = setInterval(() => { if (!computer.state().busy) void computer.check(); }, 3_000);
    return () => clearInterval(timer);
  }, [state.open]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [state.lines.length, state.pending]);

  const toggle = (
    <button type="button" onClick={() => computer.open(!state.open)} aria-pressed={state.open}
      className="mb-1 inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--background)] px-2 py-1 text-xs text-[var(--foreground)]">
      <Monitor size={13} aria-hidden="true" />
      {state.open ? (state.connected ? 'My computer: on' : 'My computer: not connected') : 'Connect my computer'}
    </button>
  );
  if (!state.open) return toggle;

  return (
    <div>
      {toggle}
      <section aria-label="My computer" className="mb-2 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-sm text-[var(--foreground)]">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <div role="radiogroup" aria-label="Permission" className="inline-flex overflow-hidden rounded-lg border border-[var(--border)]">
            {MODES.map(mode => (
              <button key={mode.id} type="button" role="radio" aria-checked={state.mode === mode.id} onClick={() => void computer.setMode(mode.id)}
                className={`px-2.5 py-1 text-xs ${state.mode === mode.id ? 'bg-[var(--foreground)] text-[var(--background)]' : ''}`}>{mode.label}</button>
            ))}
          </div>
          {state.busy ? <button type="button" onClick={computer.stop} className="inline-flex items-center gap-1 text-xs"><Square size={12} aria-hidden="true" /> Stop</button> : null}
          <span className="flex-1" />
          {state.connected ? <button type="button" onClick={() => void computer.disconnect()} className="text-xs underline">Disconnect</button> : null}
          <button type="button" onClick={() => computer.open(false)} aria-label="Close computer mode"><X size={14} aria-hidden="true" /></button>
        </div>
        <p className="mb-2 text-xs text-[var(--muted)]">{MODES.find(mode => mode.id === state.mode)!.about}</p>

        {!state.connected ? (
          <div className="text-xs">
            <p className="mb-1">Windows: open PowerShell (press Start and type PowerShell), paste this line and press Enter. Keep that window open. If the browser asks to reach this device, choose Allow.</p>
            <code className="mb-1 block break-all rounded-lg border border-[var(--border)] p-2">{command}</code>
            <button type="button" className="underline" onClick={() => void navigator.clipboard.writeText(command).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy line'}</button>
            <p className="mt-1 text-[var(--muted)]">The line is your private key to this computer. Do not share it.</p>
          </div>
        ) : (
          <div className="max-h-64 overflow-y-auto" aria-live="polite">
            {!state.lines.length ? <p className="text-xs text-[var(--muted)]">Connected. Type your task in the message box below.</p> : null}
            {state.lines.map((line, i) => (
              <p key={i} className={`mb-1 whitespace-pre-wrap break-words ${line.from === 'step' ? 'text-xs text-[var(--muted)]' : line.from === 'problem' ? 'text-red-500' : line.from === 'you' ? 'font-semibold' : ''}`}>{line.text}</p>
            ))}
            {state.pending ? (
              <div className="mt-1 rounded-lg border border-amber-500 p-2">
                <p className="mb-1 whitespace-pre-wrap break-all text-xs">{state.pending.text}</p>
                <button type="button" className="mr-3 text-xs font-semibold underline" onClick={() => state.pending?.answer(true)}>Allow</button>
                <button type="button" className="text-xs underline" onClick={() => state.pending?.answer(false)}>Don&apos;t allow</button>
              </div>
            ) : state.busy ? <p className="text-xs text-[var(--muted)]">Working…</p> : null}
            <div ref={end} />
          </div>
        )}
      </section>
    </div>
  );
}
