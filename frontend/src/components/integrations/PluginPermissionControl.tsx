'use client';

import { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Flame,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import toast from 'react-hot-toast';

import {
  xrogaConnect,
  type XrogaPluginPermissionMode,
} from '@/lib/xrogaConnect';

const PERMISSION_OPTIONS: Array<{
  id: XrogaPluginPermissionMode;
  label: string;
  description: string;
  highTrust?: boolean;
}> = [
  {
    id: 'always_ask',
    label: 'Always ask',
    description:
      'Ask before every change, and before reading your data.',
  },
  {
    id: 'read_only',
    label: 'Allow read-only tools',
    description:
      'Read requests can run directly. External changes are blocked for this app.',
  },
  {
    id: 'low_risk',
    label: 'Allow low-risk tools',
    description:
      'Routine reads can run directly. Every consequential change still needs exact approval.',
  },
  {
    id: 'full_access',
    label: 'Approve for me',
    description:
      'Reads, creating and editing run without asking. Deleting, paying, sending or publishing to others and access changes still need exact Xroga approval. Provider and platform safeguards still apply.',
    highTrust: true,
  },
  {
    id: 'no_ask',
    label: 'Full access',
    description:
      'Everything runs without asking, including deleting, sending and publishing. Payments still ask.',
    highTrust: true,
  },
];

export function PluginPermissionControl({
  compact = false,
  buttonOnly = false,
  toolkit,
  pluginName,
}: {
  compact?: boolean;
  buttonOnly?: boolean;
  toolkit?: string;
  pluginName?: string;
}) {
  const [permissionMode, setPermissionMode] =
    useState<XrogaPluginPermissionMode>('full_access');
  const [permissionLoading, setPermissionLoading] = useState(true);
  const [permissionSaving, setPermissionSaving] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    let active = true;

    void xrogaConnect.permissionPolicy
      .get(toolkit)
      .then((result) => {
        if (active) setPermissionMode(result.mode);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setPermissionLoading(false);
      });

    return () => {
      active = false;
    };
  }, [toolkit]);

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (!menuRef.current?.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    }

    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  async function updatePermission(next: XrogaPluginPermissionMode) {
    if (permissionSaving || next === permissionMode) {
      setMenuOpen(false);
      return;
    }

    const previous = permissionMode;
    setPermissionMode(next);
    setPermissionSaving(true);
    setMenuOpen(false);

    try {
      const result = await xrogaConnect.permissionPolicy.update(next, toolkit);
      setPermissionMode(result.mode);
      toast.success(
        toolkit
          ? `${pluginName || 'Plugin'} permission updated`
          : 'Default Plugin permission updated',
      );
    } catch (error) {
      setPermissionMode(previous);
      toast.error(
        error instanceof Error
          ? error.message
          : 'Could not update Plugin permission',
      );
    } finally {
      setPermissionSaving(false);
    }
  }

  // Until the saved policy arrives, show no mode: a default "Full access" badge misread the real setting (seen live).
  const selected = permissionLoading
    ? { id: permissionMode, label: 'Loading…', description: 'Loading this app\u2019s permission setting.', highTrust: false }
    : PERMISSION_OPTIONS.find((option) => option.id === permissionMode) ??
      PERMISSION_OPTIONS[2]!;

  const menu = menuOpen ? (
    <span
      role="menu"
      aria-label={toolkit ? `${pluginName || 'Plugin'} permission` : 'Default Plugin permission'}
      className="xv-plugin-permission-menu absolute right-0 z-[80] mt-2 w-[min(300px,calc(100vw-24px))] overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-1 shadow-[0_16px_38px_rgba(0,0,0,0.18)]"
    >
      {PERMISSION_OPTIONS.map((option) => (
        <button
          key={option.id}
          type="button"
          role="menuitemradio"
          aria-checked={permissionMode === option.id}
          onClick={() => void updatePermission(option.id)}
          className={
            option.highTrust
              ? 'flex w-full items-start gap-2 rounded-lg border border-orange-500/15 bg-orange-500/5 px-2.5 py-2 text-left transition hover:bg-orange-500/10'
              : permissionMode === option.id
                ? 'flex w-full items-start gap-2 rounded-lg bg-[var(--surface-inset)] px-2.5 py-2 text-left transition'
                : 'flex w-full items-start gap-2 rounded-lg px-2.5 py-2 text-left transition hover:bg-[var(--surface-inset)]'
          }
        >
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-center gap-2">
              <strong className="block text-xs font-semibold text-[var(--text-primary)]">
                {option.label}
              </strong>
              {option.highTrust ? (
                <span className="rounded-full border border-orange-500/25 bg-orange-500/12 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-orange-600">
                  High trust
                </span>
              ) : null}
            </span>
            <span className="mt-0.5 block text-[10px] leading-4 text-[var(--text-secondary)]">
              {option.description}
            </span>
          </span>
          {permissionMode === option.id ? (
            <Check
              className={
                option.highTrust
                  ? 'mt-0.5 h-4 w-4 shrink-0 text-orange-600'
                  : 'mt-0.5 h-4 w-4 shrink-0 text-[var(--text-primary)]'
              }
              aria-hidden="true"
            />
          ) : null}
        </button>
      ))}
    </span>
  ) : null;

  if (buttonOnly) {
    return (
      <span className="relative inline-flex" ref={(element) => { menuRef.current = element; }}>
        <button
          type="button"
          disabled={permissionLoading || permissionSaving}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
          className={
            selected.highTrust
              ? 'inline-flex min-h-9 items-center gap-1.5 rounded-full border border-orange-500/40 bg-orange-500/10 px-3 text-[11px] font-semibold text-orange-600 transition hover:bg-orange-500/15 disabled:opacity-55'
              : 'inline-flex min-h-9 items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-3 text-[11px] font-semibold text-[var(--text-primary)] transition hover:border-[var(--border-strong)] hover:bg-[var(--surface-raised)] disabled:opacity-55'
          }
        >
          {permissionLoading || permissionSaving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : selected.highTrust ? (
            <Flame className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
          )}
          <span>Permissions</span>
          <span
            className={
              selected.highTrust
                ? 'rounded-full border border-orange-500/25 bg-orange-500/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-orange-600'
                : 'rounded-full border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-1.5 py-0.5 text-[9px] font-semibold text-[var(--text-secondary)]'
            }
          >
            {selected.label}
          </span>
          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        {menu}
      </span>
    );
  }

  return (
    <div className="relative" ref={(element) => { menuRef.current = element; }}>
      <div
        className={
          compact
            ? 'flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] px-4 py-3 sm:flex-row sm:items-center sm:justify-between'
            : 'flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--surface-raised)] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between'
        }
      >
        <div className="flex min-w-0 items-start gap-3">
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]"
            aria-hidden="true"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                {toolkit ? 'Permission' : 'Default permission'}
              </p>
              {selected.highTrust ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-orange-500/35 bg-orange-500/10 px-2 py-0.5 text-[10px] font-semibold text-orange-600">
                  <Flame className="h-3 w-3" aria-hidden="true" />
                  High trust
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 max-w-3xl text-[11px] leading-4 text-[var(--text-secondary)]">
              {selected.description}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={permissionLoading || permissionSaving}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
          className={
            selected.highTrust
              ? 'inline-flex min-h-9 shrink-0 items-center justify-between gap-2 rounded-full border border-orange-500/40 bg-orange-500/10 px-3 text-xs font-semibold text-orange-600 transition hover:bg-orange-500/15 disabled:opacity-55'
              : 'inline-flex min-h-9 shrink-0 items-center justify-between gap-2 rounded-full border border-[var(--border-subtle)] bg-[var(--surface-inset)] px-3 text-xs font-semibold text-[var(--text-primary)] transition hover:border-[var(--border-strong)] disabled:opacity-55'
          }
        >
          {permissionLoading || permissionSaving ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
          ) : null}
          <span>{selected.label}</span>
          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {menu}

      {!compact ? (
        <p className="mt-2 text-[10px] leading-4 text-[var(--text-muted)]">
          {toolkit
            ? `This setting applies to ${pluginName || 'this Plugin'}. Full access never grants unlimited or unscoped changes. Provider authorization and platform safeguards still apply.`
            : 'Full access never grants unlimited or unscoped changes. Provider OAuth scopes, account permissions and platform safeguards still apply.'}
        </p>
      ) : null}
    </div>
  );
}
