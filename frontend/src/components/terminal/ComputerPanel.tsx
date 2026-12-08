'use client';

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Monitor, Square, X } from 'lucide-react';
import { canPickFolder } from '@/lib/computer/folder';
import { computer, systemOf } from '@/lib/computer/store';

export function useComputer() {
  return useSyncExternalStore(computer.subscribe, computer.state, computer.state);
}

export default function ComputerPanel() {
  const state = useComputer();
  const [step, setStep] = useState<'opening' | 'downloaded' | ''>('');
  const [command, setCommand] = useState('');
  const [copied, setCopied] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!state.open) return;
    void computer.check();
    const timer = setInterval(() => { if (!computer.state().busy) void computer.check(); }, 3_000);
    return () => clearInterval(timer);
  }, [state.open]);
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }); }, [state.lines.length, state.pending]);

  if (!state.open) return null;

  const ready = state.connected || Boolean(state.folder);
  const system = systemOf(navigator.userAgent);
  return (
    <div>
      <section aria-label="My computer" className="mb-2 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3 text-sm text-[var(--foreground)]">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <strong className="inline-flex items-center gap-1.5 text-xs"><Monitor size={13} aria-hidden="true" />
            {state.connected ? 'My computer: full access' : state.folder ? `Folder: ${state.folder}` : 'My computer'}</strong>
          {state.busy ? <button type="button" onClick={computer.stop} className="inline-flex items-center gap-1 text-xs"><Square size={12} aria-hidden="true" /> Stop</button> : null}
          <span className="flex-1" />
          {ready ? <button type="button" onClick={() => void computer.disconnect()} className="text-xs underline">Disconnect</button> : null}
          <button type="button" onClick={() => computer.open(false)} aria-label="Close computer mode"><X size={14} aria-hidden="true" /></button>
        </div>

        {!ready ? (
          <div className="text-xs">
            {system === 'windows' ? (<>
              <button type="button" onClick={() => setStep(computer.connect())} className="rounded-lg bg-[var(--foreground)] px-3 py-1.5 font-semibold text-[var(--background)]">Connect my computer</button>
              <p className="mt-1">{step === 'downloaded' ? 'Open the downloaded file “Connect Xroga” and choose Run (your browser may ask you to keep it first). Keep the window that opens.'
                : step === 'opening' ? 'Press Open when your browser asks. Keep the window that opens.'
                : 'Windows. Xroga can then work with files, programs and settings on this computer.'}</p>
              {step ? <button type="button" className="underline" onClick={() => setStep(computer.connect(true))}>Download the file again</button> : null}
            </>) : system === 'unix' ? (<>
              <button type="button" onClick={() => { setCommand(computer.command()); setCopied(false); }} className="rounded-lg bg-[var(--foreground)] px-3 py-1.5 font-semibold text-[var(--background)]">Connect my computer</button>
              {command ? (<>
                <p className="mt-1">Open Terminal, paste this line, press Enter and keep that window open. Use Chrome or Edge.</p>
                <code className="mt-1 block break-all rounded border border-[var(--border)] p-2">{command}</code>
                <button type="button" className="underline" onClick={() => void navigator.clipboard.writeText(command).then(() => setCopied(true))}>{copied ? 'Copied' : 'Copy'}</button>
              </>) : <p className="mt-1">Mac and Linux: files and commands. Controlling windows and the mouse works on Windows only.</p>}
            </>) : <p>Connect from a Windows, Mac or Linux computer.</p>}
            {canPickFolder() ? <p className="mt-2"><button type="button" className="underline" onClick={() => void computer.chooseFolder().catch(() => undefined)}>Or share just one folder</button> (nothing to open; files only)</p> : null}
          </div>
        ) : (
          <div className="max-h-64 overflow-y-auto" aria-live="polite">
            {!state.lines.length ? <p className="text-xs text-[var(--muted)]">Ready. Type your task in the message box below.</p> : null}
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
