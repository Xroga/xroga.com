'use client';

import { useState } from 'react';
import Link from 'next/link';
import { api, type Notification } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';

const isTeamMessage = (n: Notification) => !n.read && (n.metadata as { kind?: unknown } | null | undefined)?.kind === 'team_message';

/** A message from the Xroga team, shown in full to the person it was sent to until they close it. */
export function TeamMessage() {
  const message = useAppStore((s) => s.notifications.find(isTeamMessage));
  const [busy, setBusy] = useState(false);
  if (!message) return null;
  const link = typeof message.link === 'string' && /^\/(?![/\\])/.test(message.link) ? message.link : null;

  async function close() {
    if (busy || !message) return;
    setBusy(true);
    try { await api.notifications.markRead(message.id); } catch { /* it comes back with the next check */ }
    useAppStore.setState((state) => ({
      notifications: state.notifications.map((n) => (n.id === message.id ? { ...n, read: true } : n)),
      unreadCount: Math.max(0, state.unreadCount - 1),
    }));
    setBusy(false);
  }

  return (
    <section role="dialog" aria-label="Message from the Xroga team" className="fixed left-1/2 top-4 z-[260] w-[min(28rem,calc(100vw-2rem))] -translate-x-1/2 rounded-2xl border border-[var(--card-border)] bg-[var(--card)] p-4 text-[var(--foreground)] shadow-xl">
      <p className="text-[11px] uppercase tracking-wide text-[var(--muted)]">From the Xroga team</p>
      <h2 className="mt-1 text-sm font-semibold">{message.title}</h2>
      <p className="mt-2 max-h-[40dvh] overflow-y-auto whitespace-pre-wrap break-words text-sm leading-relaxed">{message.message}</p>
      <div className="mt-3 flex justify-end gap-2 text-sm">
        {link ? <Link href={link} onClick={() => void close()} className="rounded-lg border border-[var(--card-border)] px-3 py-1.5">Open</Link> : null}
        <button type="button" onClick={() => void close()} disabled={busy} className="rounded-lg border border-[var(--card-border)] px-3 py-1.5 font-medium">Got it</button>
      </div>
    </section>
  );
}
