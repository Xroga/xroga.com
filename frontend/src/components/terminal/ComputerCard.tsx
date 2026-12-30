'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { Monitor, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { computer } from '@/lib/computer/store';
import styles from './computer.module.css';

export function useComputer() {
  return useSyncExternalStore(computer.subscribe, computer.state, computer.state);
}

const HOW = {
  file: 'Open the downloaded file “Connect Xroga” and keep its window open. This card says Connected only after the helper on your computer answers; the browser extension is separate. If Windows Security blocks the file, leave protection on and tell us what its Protection history shows.',
  open: 'Press Open when your browser asks, and keep that window open.',
  terminal: 'The line is copied. Paste it into PowerShell or Terminal, press Enter and keep that window open.',
} as const;

/** Appears above the message box only when there is something to do: finish connecting, or allow an action. */
export default function ComputerCard() {
  const { waiting, pending, connected, problem } = useComputer();
  const [asked, setAsked] = useState(false);

  useEffect(() => { if (computer.paired()) void computer.check(); }, []);
  // After sleep, a closed lid or a browser restart the helper is usually still running: find it again by itself.
  useEffect(() => {
    if (!computer.paired()) return;
    const again = () => { if (document.visibilityState === 'visible' && computer.paired() && !computer.state().connected) void computer.check(); };
    const timer = setInterval(again, 20_000);
    document.addEventListener('visibilitychange', again);
    window.addEventListener('focus', again);
    window.addEventListener('online', again);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', again); window.removeEventListener('focus', again); window.removeEventListener('online', again); };
  }, []);
  useEffect(() => {
    if (!waiting) return;
    setAsked(true);
    const timer = setInterval(() => void computer.check(), 2_000);
    return () => clearInterval(timer);
  }, [waiting]);
  useEffect(() => {
    if (!asked || !connected) return;
    setAsked(false);
    toast.success('Your computer is connected. Just type what you need.');
  }, [asked, connected]);

  if (pending) {
    return (
      <section className={styles.card} aria-label="Permission needed" aria-live="assertive">
        <p className={styles.title}><Monitor aria-hidden="true" />{pending.text.startsWith('Hand to the browser') ? 'Allow this in your browser?' : 'Allow this on your computer?'}</p>
        <p className={styles.action}>{pending.text}</p>
        <div className={styles.buttons}>
          <button type="button" className={styles.primary} onClick={() => pending.answer(true)}>Allow</button>
          {pending.always ? <button type="button" className={styles.secondary} onClick={pending.always} title="Allow this and do not ask again until this task is finished">Always allow</button> : null}
          <button type="button" className={styles.secondary} onClick={() => pending.answer(false)}>Don&apos;t allow</button>
        </div>
      </section>
    );
  }
  if (!waiting) return problem && !connected ? (
    <section className={styles.card} aria-label="Computer not connected" role="alert">
      <p className={styles.title}><Monitor aria-hidden="true" />Your computer is not connected</p>
      <p className={styles.help}>{problem}</p>
    </section>
  ) : null;
  return (
    <section className={styles.card} aria-label="Connecting your computer" aria-live="polite">
      <p className={styles.title}><span className={styles.pulse} aria-hidden="true" />Waiting for your computer
        <button type="button" className={styles.close} aria-label="Cancel" onClick={computer.cancelConnect}><X aria-hidden="true" /></button></p>
      <p className={styles.help}>{HOW[waiting.how]}</p>
      <p className={styles.help} role={waiting.blocked ? 'alert' : undefined}>{waiting.blocked
        ? 'Your browser is blocking the connection. Click the icon left of the web address, allow access to this device, then try again.'
        : 'If your browser asks to reach this device, press Allow.'}</p>
      {waiting.command ? <code className={styles.action}>{waiting.command}</code> : null}
      {waiting.how === 'open' ? <button type="button" className={styles.link} onClick={() => computer.connect(true)}>{/Mac|Linux|X11/.test(navigator.userAgent) ? 'Copy the line instead' : 'Download the file instead'}</button> : null}
    </section>
  );
}
