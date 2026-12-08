'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Monitor, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { computer, type Mode } from '@/lib/computer/store';
import { useComputer } from './ComputerPanel';

const MODES: ReadonlyArray<{ id: Mode; label: string; about: string }> = [
  { id: 'auto', label: 'Auto', about: 'Does everyday work itself. Asks before risky steps.' },
  { id: 'ask', label: 'Accept edits', about: 'Asks before every change.' },
  { id: 'full', label: 'Full access', about: 'Does not ask, also for deleting, sending and publishing. Only payments ask. A page or file it reads could try to mislead it.' },
];

/** How much Xroga may do without asking, across the Workspace: connected apps and the reader's computer. */
export default function ModeMenu() {
  const state = useComputer();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => { void computer.loadMode(); }, []);
  useEffect(() => {
    if (!open) return;
    const away = (event: Event) => { if (!box.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', escape);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', escape); };
  }, [open]);

  const selected = MODES.find(mode => mode.id === state.mode)!;
  return (
    <div ref={box} className="relative shrink-0">
      <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label={`Permission: ${selected.label}`} onClick={() => setOpen(value => !value)}
        className="inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-xs text-[var(--foreground)]">
        <ShieldCheck size={14} aria-hidden="true" />{selected.label}<ChevronDown size={12} aria-hidden="true" />
      </button>
      {open ? (
        <div role="menu" className="absolute bottom-full left-0 z-50 mb-2 w-64 max-w-[80vw] rounded-xl border border-[var(--border)] bg-[var(--background)] p-1 text-left text-[var(--foreground)] shadow-lg">
          {MODES.map(mode => (
            <button key={mode.id} type="button" role="menuitemradio" aria-checked={mode.id === state.mode}
              onClick={() => { setOpen(false); if (mode.id === 'full' && state.mode !== 'full' && !window.confirm(`Turn on Full access?

${mode.about}`)) return; void computer.setMode(mode.id).catch(() => toast.error('The permission could not be saved. Try again.')); }}
              className="flex w-full items-start gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-black/5 dark:hover:bg-white/10">
              <span className="flex-1 text-left"><strong className="block">{mode.label}</strong><span className="text-[var(--muted)]">{mode.about}</span></span>
              {mode.id === state.mode ? <Check size={14} aria-hidden="true" /> : null}
            </button>
          ))}
          <button type="button" role="menuitem" onClick={() => { setOpen(false); computer.open(true); }}
            className="mt-1 flex w-full items-center gap-2 border-t border-[var(--border)] px-2 py-2 text-xs">
            <Monitor size={14} aria-hidden="true" />{state.connected ? 'My computer: on' : 'Connect my computer'}
          </button>
        </div>
      ) : null}
    </div>
  );
}
