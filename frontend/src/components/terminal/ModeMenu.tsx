'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Folder, Globe, Laptop, Power, LockOpen, ShieldCheck, SquareTerminal, UserCheck } from 'lucide-react';
import toast from 'react-hot-toast';
import { computer, systemOf, type Mode } from '@/lib/computer/store';
import { AnchoredPortalPopover } from '@/components/ui/AnchoredPortalPopover';
import { useTerminalPopoverPalette } from '@/components/ui/useTerminalPopoverPalette';
import startStyles from '@/components/dashboard/WorkspaceNewTerminal.module.css';
import { useComputer } from './ComputerCard';
import styles from './computer.module.css';

const MODES: ReadonlyArray<{ id: Mode; label: string; about: string; Icon: typeof LockOpen }> = [
  { id: 'ask', label: 'Ask for approval', about: 'You say yes before Xroga changes or runs anything', Icon: UserCheck },
  { id: 'auto', label: 'Approve for me', about: 'Xroga keeps working and stops only for steps that could cause harm', Icon: ShieldCheck },
  { id: 'full', label: 'Full access', about: 'Xroga moves freely across your files, the web and your apps', Icon: LockOpen },
];

const FULL_INCLUDES = [
  { Icon: Folder, title: 'Your files', text: 'Open, create, change and delete them on the connected computer' },
  { Icon: SquareTerminal, title: 'Programs and terminal', text: 'Run commands, install apps and change how your computer is set up' },
  { Icon: Globe, title: 'The web and your apps', text: 'Visit sites, send information and act in the apps you connected' },
] as const;

/** How much Xroga may do without asking across the Workspace, and the connection to the reader's computer. */
export default function ModeMenu() {
  const state = useComputer();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const palette = useTerminalPopoverPalette(confirming, button);

  useEffect(() => { void computer.loadMode(); }, []);
  useEffect(() => {
    if (!confirming) return;
    cancel.current?.focus();
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') setConfirming(false); };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [confirming]);

  const apply = (mode: Mode) => void computer.setMode(mode).catch(() => toast.error('The permission could not be saved. Try again.'));
  const choose = (mode: Mode) => {
    setOpen(false);
    if (mode === 'full' && state.mode !== 'full') setConfirming(true);
    else apply(mode);
  };
  const selected = MODES.find(mode => mode.id === state.mode)!;

  return (
    <>
      <button ref={button} type="button" className={`${startStyles.tool} ${state.mode === 'full' ? styles.warnTool : ''}`}
        aria-haspopup="menu" aria-expanded={open} aria-label={state.modeKnown ? `Permission: ${selected.label}` : 'Permission: reading your choice'}
        onClick={() => setOpen(value => !value)}>
        <selected.Icon aria-hidden="true" /><span>{state.modeKnown ? selected.label : 'Permission'}</span>
      </button>

      <AnchoredPortalPopover open={open} onClose={() => setOpen(false)} anchorRef={button} placement="top-start" width={330}
        className={styles.menu} ariaLabel="Permission and computer">
        <div className={styles.panel}>
          <p className={styles.question}>How should Xroga’s actions be approved?</p>
          {MODES.map(({ id, label, about, Icon }) => (
            <button key={id} type="button" role="menuitemradio" aria-checked={state.modeKnown && id === state.mode}
              className={`${styles.row} ${id === 'full' ? styles.warn : ''}`} onClick={() => choose(id)}>
              <Icon aria-hidden="true" />
              <span><strong>{label}</strong><small>{about}</small></span>
              {state.modeKnown && id === state.mode ? <Check className={styles.check} aria-hidden="true" /> : null}
            </button>
          ))}
        </div>
      </AnchoredPortalPopover>

      {confirming ? createPortal(
        <div className={styles.backdrop} style={palette} onPointerDown={event => { if (event.target === event.currentTarget) setConfirming(false); }}>
          <div className={styles.dialog} role="alertdialog" aria-modal="true" aria-labelledby="xroga-full-title" aria-describedby="xroga-full-about">
            <h2 id="xroga-full-title"><LockOpen aria-hidden="true" />Let Xroga work without stopping?</h2>
            <p id="xroga-full-about">With full access, Xroga finishes the whole task by itself and does not check with you along the way. That covers:</p>
            <ul>
              {FULL_INCLUDES.map(({ Icon, title, text }) => (
                <li key={title}><span className={styles.tile}><Icon aria-hidden="true" /></span><span><strong>{title}</strong><small>{text}</small></span></li>
              ))}
            </ul>
            <p>A mistake could delete or expose your data, and a website or file could try to trick Xroga into doing something you never asked for. Payments in your connected apps still need your yes. You can switch this off whenever you like.</p>
            <div className={styles.actions}>
              <button ref={cancel} type="button" className={styles.secondary} onClick={() => setConfirming(false)}>Not now</button>
              <button type="button" className={styles.danger} onClick={() => { setConfirming(false); apply('full'); }}>Allow full access</button>
            </div>
          </div>
        </div>, document.body) : null}
    </>
  );
}

/** The link to the reader's own computer: its own button by the chat bar, not an item in the permission menu. */
export function ComputerButton() {
  const state = useComputer();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const [phone, setPhone] = useState(true);
  useEffect(() => { setPhone(systemOf(navigator.userAgent) === 'phone'); }, []);
  if (phone) return null;
  return (
    <div className={styles.computerSlot}>
      <button ref={button} type="button" className={styles.computerTool} data-connected={state.connected ? 'true' : undefined}
        aria-label={state.connected ? 'Your computer is connected' : 'Connect my computer'} aria-haspopup={state.connected ? 'menu' : undefined} aria-expanded={state.connected ? open : undefined}
        onClick={() => { if (state.connected) setOpen(value => !value); else computer.connect(); }}>
        <Laptop aria-hidden="true" /><span className={styles.computerLabel}>{state.connected ? 'Computer connected' : 'Connect computer'}</span>
        {state.connected ? <i className={styles.dot} aria-hidden="true" /> : null}
      </button>
      <AnchoredPortalPopover open={open && state.connected} onClose={() => setOpen(false)} anchorRef={button} placement="top-start" width={240} className={styles.menu} ariaLabel="Your computer">
        <div className={styles.panel}>
          <p className={styles.status}><i className={styles.dot} aria-hidden="true" />Your computer is connected</p>
          <button type="button" role="menuitem" className={styles.row} onClick={() => { setOpen(false); void computer.disconnect(); }}>
            <Power aria-hidden="true" /><span><strong>Disconnect</strong><small>Stops Xroga from reaching your computer</small></span>
          </button>
        </div>
      </AnchoredPortalPopover>
    </div>
  );
}
