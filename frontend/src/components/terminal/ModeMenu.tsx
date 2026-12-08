'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, FolderOpen, Monitor, PenLine, ShieldCheck, Sparkles, Zap } from 'lucide-react';
import toast from 'react-hot-toast';
import { canPickFolder } from '@/lib/computer/folder';
import { computer, systemOf, type Mode } from '@/lib/computer/store';
import startStyles from '@/components/dashboard/WorkspaceNewTerminal.module.css';
import { useComputer } from './ComputerCard';
import styles from './computer.module.css';

const MODES: ReadonlyArray<{ id: Mode; label: string; about: string; Icon: typeof Zap }> = [
  { id: 'auto', label: 'Auto', about: 'Works on its own, asks before risky steps', Icon: Sparkles },
  { id: 'ask', label: 'Accept edits', about: 'Asks before every change', Icon: PenLine },
  { id: 'full', label: 'Full access', about: 'Never asks, except for payments', Icon: Zap },
];
const FULL_WARNING = 'Turn on Full access?\n\nXroga will not ask, also for deleting, sending and publishing. Only payments ask. A page or file it reads could try to mislead it.';

/** How much Xroga may do without asking across the Workspace, and the connection to the reader's computer. */
export default function ModeMenu() {
  const state = useComputer();
  const [place, setPlace] = useState<{ left: number; bottom: number }>();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const open = Boolean(place);

  useEffect(() => { void computer.loadMode(); }, []);
  useEffect(() => {
    if (!open) return;
    const close = () => setPlace(undefined);
    const away = (event: Event) => { if (!menu.current?.contains(event.target as Node) && !button.current?.contains(event.target as Node)) close(); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', escape);
    window.addEventListener('resize', close);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', escape); window.removeEventListener('resize', close); };
  }, [open]);

  const toggle = () => {
    if (open || !button.current) { setPlace(undefined); return; }
    const box = button.current.getBoundingClientRect();
    setPlace({ left: Math.max(8, Math.min(box.left, window.innerWidth - 296)), bottom: window.innerHeight - box.top + 8 });
  };
  const choose = (mode: Mode) => {
    setPlace(undefined);
    if (mode === 'full' && state.mode !== 'full' && !window.confirm(FULL_WARNING)) return;
    void computer.setMode(mode).catch(() => toast.error('The permission could not be saved. Try again.'));
  };
  const selected = MODES.find(mode => mode.id === state.mode)!;
  const on = state.connected || Boolean(state.folder);
  const phone = open && systemOf(navigator.userAgent) === 'phone';

  return (
    <>
      <button ref={button} type="button" className={startStyles.tool} aria-haspopup="menu" aria-expanded={open}
        aria-label={`Permission: ${selected.label}${on ? ', computer connected' : ''}`} onClick={toggle}>
        <ShieldCheck aria-hidden="true" /><span>{selected.label}</span>
        {on ? <i className={styles.dot} aria-hidden="true" /> : null}
      </button>
      {place ? createPortal(
        <div ref={menu} role="menu" aria-label="Permission and computer" className={styles.menu} style={place}>
          <p className={styles.heading}>Permission</p>
          {MODES.map(({ id, label, about, Icon }) => (
            <button key={id} type="button" role="menuitemradio" aria-checked={id === state.mode} className={styles.row} onClick={() => choose(id)}>
              <Icon aria-hidden="true" />
              <span><strong>{label}</strong><em>{about}</em></span>
              {id === state.mode ? <Check className={styles.check} aria-hidden="true" /> : null}
            </button>
          ))}
          {!phone ? (<>
            <p className={styles.heading}>Your computer</p>
            {on ? (<>
              <p className={styles.status}><i className={styles.dot} aria-hidden="true" />{state.connected ? 'Connected' : `Folder shared: ${state.folder}`}</p>
              <button type="button" role="menuitem" className={styles.row} onClick={() => { setPlace(undefined); void computer.disconnect(); }}>
                <Monitor aria-hidden="true" /><span><strong>Disconnect</strong></span>
              </button>
            </>) : (<>
              <button type="button" role="menuitem" className={styles.row} onClick={() => { setPlace(undefined); computer.connect(); }}>
                <Monitor aria-hidden="true" /><span><strong>Connect my computer</strong><em>Files, programs and commands</em></span>
              </button>
              {canPickFolder() ? (
                <button type="button" role="menuitem" className={styles.row} onClick={() => { setPlace(undefined); void computer.chooseFolder().catch(() => undefined); }}>
                  <FolderOpen aria-hidden="true" /><span><strong>Share one folder</strong><em>Nothing to open, files only</em></span>
                </button>
              ) : null}
            </>)}
          </>) : null}
        </div>, document.body) : null}
    </>
  );
}
