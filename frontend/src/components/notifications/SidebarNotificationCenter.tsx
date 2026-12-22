'use client';

import { useCallback, useEffect, useState } from 'react';
import { enableBrowserPush } from '@/lib/browserPush';
import { BROWSER_NOTIFY_PROJECT_READY_KEY } from '@/lib/buildBrowserNotify';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Bell, CheckCheck, Settings2, X } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { api, type Notification as XrogaNotification } from '@/lib/api';
import { useAppStore } from '@/store/useAppStore';
import { notificationStatus, notificationTone, scheduledResult } from '@/lib/notificationExperience';

const toneClass = { success: 'bg-emerald-400', warning: 'bg-amber-400', error: 'bg-rose-500', info: 'bg-sky-400' };

interface Props { open: boolean; onToggle: () => void; onClose: () => void; compact?: boolean; }

export function SidebarNotificationButton({ open, onToggle, compact = false }: Pick<Props, 'open' | 'onToggle' | 'compact'>) {
  const unread = useAppStore((s) => s.unreadCount);
  return <button type="button" onClick={onToggle} aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`} aria-expanded={open} className={compact ? 'relative grid h-9 w-9 place-items-center rounded-lg text-[var(--foreground)] hover:bg-[var(--foreground)]/[.08]' : 'xv-sidebar-head-icon relative'}>
    <Bell className="h-4 w-4" aria-hidden="true" />
    {unread > 0 && <span className="absolute right-0 top-0 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-[var(--card)]" aria-hidden="true" />}
  </button>;
}

export function SidebarNotificationCenter({ open, onClose }: Pick<Props, 'open' | 'onClose'>) {
  const router = useRouter();
  const notifications = useAppStore((s) => s.notifications);
  const unread = useAppStore((s) => s.unreadCount);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [browserStatus, setBrowserStatus] = useState('');
  const [readingId, setReadingId] = useState<string | null>(null);
  useEffect(() => {
    if (!open) return;
    let active = true;
    setError('');
    void Promise.all([api.notifications.list(), api.notifications.unreadCount()]).then(([list, count]) => {
      if (active) useAppStore.setState({ notifications: list, unreadCount: count.count });
    }).catch(() => { if (active) setError('Could not refresh notifications. Please reopen to retry.'); });
    return () => { active = false; };
  }, [open]);

  const openNotification = useCallback(async (n: XrogaNotification) => {
    if (!n.read) {
      try {
        await api.notifications.markRead(n.id);
        useAppStore.setState((state) => ({ notifications: state.notifications.map((item) => item.id === n.id ? { ...item, read: true } : item), unreadCount: Math.max(0, state.unreadCount - 1) }));
      } catch { /* Navigate without pretending the update was saved. */ }
    }
    if (scheduledResult(n)) { setReadingId((current) => current === n.id ? null : n.id); return; }
    onClose();
    const link = typeof n.link === 'string' && n.link.startsWith('/') && !n.link.startsWith('//') ? n.link : '/workspace';
    router.push(link === '/dashboard' ? '/workspace' : link);
  }, [onClose, router]);

  async function markAllRead() {
    if (busy || unread === 0) return;
    setBusy(true);
    try {
      await api.notifications.markAllRead();
      useAppStore.setState((state) => ({ notifications: state.notifications.map((n) => ({ ...n, read: true })), unreadCount: 0 }));
    } catch { setError('Could not mark notifications read. Please try again.'); } finally { setBusy(false); }
  }

  if (!open) return null;
  return <section className="flex min-h-0 flex-1 flex-col text-[var(--foreground)]" aria-label="Notifications">
    <div className="flex items-center gap-2 border-b border-[var(--card-border)] px-3 py-3">
      <Bell className="h-4 w-4 text-sky-400" aria-hidden="true" />
      <h2 className="flex-1 text-sm font-semibold">Notifications</h2>
      {unread > 0 && <span className="rounded-full bg-rose-500/15 px-1.5 text-[10px] font-semibold text-rose-400">{unread}</span>}
      <button type="button" onClick={onClose} aria-label="Close notifications" className="rounded-md p-1 text-[var(--muted)] hover:bg-[var(--foreground)]/[.08]"><X className="h-4 w-4" /></button>
    </div>
    <div className="flex items-center justify-between border-b border-[var(--card-border)] px-3 py-2">
      <span className="text-[10px] uppercase tracking-[.12em] text-[var(--muted)]">Recent activity</span>
      <button type="button" onClick={() => void markAllRead()} disabled={busy || unread === 0} className="inline-flex items-center gap-1 text-[10px] text-sky-400 hover:underline disabled:opacity-40"><CheckCheck className="h-3 w-3" /> Mark all read</button>
    </div>
    <div className="xv-notification-scroll min-h-0 flex-1 overflow-y-auto p-2">
      <button type="button" className="mb-2 w-full rounded-lg border border-[var(--card-border)] p-2 text-xs" onClick={async () => { try { const allowed = await enableBrowserPush(); if (allowed) localStorage.setItem(BROWSER_NOTIFY_PROJECT_READY_KEY, '1'); setBrowserStatus(allowed ? 'Browser push is enabled, including after Xroga closes.' : 'Notifications are unavailable or blocked. Check this site’s browser permissions.'); } catch { setBrowserStatus('Could not enable browser push. Please try again in settings.'); } }}>Enable browser notifications</button>
      {browserStatus ? <p role="status" className="mb-2 text-xs text-[var(--muted)]">{browserStatus}</p> : null}
      {error ? <p role="alert" className="mb-2 text-xs">{error}</p> : null}
      {notifications.length === 0 ? <div className="px-3 py-10 text-center text-xs text-[var(--muted)]">No notifications yet. Real task updates will appear here.</div> : notifications.map((n) => <button key={n.id} type="button" onClick={() => void openNotification(n)} className={`mb-1 flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2.5 text-left transition hover:bg-[var(--foreground)]/[.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${n.read ? '' : 'bg-[var(--foreground)]/[.045]'}`}>
        <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${toneClass[notificationTone(n)]}`} aria-hidden="true" />
        <span className="min-w-0 flex-1"><span className="block text-xs font-semibold leading-snug">{n.title}</span><span className={`mt-1 block text-[11px] leading-relaxed text-[var(--muted)] ${readingId === n.id ? 'whitespace-pre-wrap break-words' : 'line-clamp-3'}`}>{(readingId === n.id && scheduledResult(n)) || n.message}</span><span className="mt-1.5 flex gap-2 text-[10px] text-[var(--muted)]"><span>{notificationStatus(n)}</span><span>·</span><span>{formatDistanceToNow(new Date(n.created_at), { addSuffix: true })}</span></span></span>
      </button>)}
    </div>
    <Link href="/settings?tab=notifications" onClick={onClose} className="flex items-center gap-2 border-t border-[var(--card-border)] px-3 py-3 text-xs text-[var(--muted)] hover:bg-[var(--foreground)]/[.05]"><Settings2 className="h-3.5 w-3.5" /> Notification settings</Link>
  </section>;
}
