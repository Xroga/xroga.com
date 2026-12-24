'use client';

import { useEffect, useMemo, useState } from 'react';
import { Ban, CheckCircle2, ChevronDown, Hand, Loader2, Search, ShieldCheck } from 'lucide-react';
import toast from 'react-hot-toast';

import { prettyToolName } from '@/lib/pluginCatalog';
import { xrogaConnect, type XrogaConnectTool, type XrogaToolPermission } from '@/lib/xrogaConnect';

type Choice = XrogaToolPermission | 'default';

const CHOICES: Array<{ id: Choice; label: string; icon: typeof CheckCircle2 }> = [
  { id: 'default', label: 'Follow app setting', icon: ShieldCheck },
  { id: 'allow', label: 'Always allow', icon: CheckCircle2 },
  { id: 'ask', label: 'Needs approval', icon: Hand },
  { id: 'block', label: 'Blocked', icon: Ban },
];

const GROUPS: Array<{ id: string; title: string; note: string; match: (tool: XrogaConnectTool) => boolean }> = [
  { id: 'read', title: 'Read-only tools', note: 'Look things up. They change nothing.', match: tool => tool.risk === 'read' },
  { id: 'write', title: 'Create and edit tools', note: 'Add or change things in this app.', match: tool => tool.risk === 'write' },
  {
    id: 'sensitive',
    title: 'Delete, send and other sensitive tools',
    note: '"Always allow" lets Xroga do these without asking you. Payments always ask.',
    match: tool => tool.risk !== 'read' && tool.risk !== 'write',
  },
];

const SHOWN = 8;
const BATCH = 500;

function ChoiceMenu({
  value,
  onChange,
  busy,
  label,
  mixed = false,
}: {
  value: Choice;
  onChange: (choice: Choice) => void;
  busy: boolean;
  label: string;
  mixed?: boolean;
}) {
  const current = CHOICES.find(choice => choice.id === value) ?? CHOICES[0]!;
  const Icon = current.icon;
  return (
    <label className="relative inline-flex shrink-0 items-center">
      <span className="sr-only">{label}</span>
      <span className="pointer-events-none absolute left-2.5 flex items-center text-[var(--text-secondary)]">
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
      </span>
      <select
        value={mixed ? '' : value}
        disabled={busy}
        onChange={event => onChange(event.target.value as Choice)}
        className="min-h-8 appearance-none rounded-token-sm border border-[var(--border-subtle)] bg-[var(--surface-raised)] py-1 pl-8 pr-7 text-xs font-medium text-[var(--text-primary)] outline-none focus:border-[var(--accent)] disabled:opacity-60"
      >
        {mixed ? <option value="" disabled>Mixed</option> : null}
        {CHOICES.map(choice => (
          <option key={choice.id} value={choice.id}>{choice.label}</option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-2 h-3.5 w-3.5 text-[var(--text-muted)]" aria-hidden="true" />
    </label>
  );
}

/**
 * The app's Permissions tab: one setting for each tool, on top of the app's own setting. The server keeps and enforces it; this
 * screen only shows and changes it.
 */
export function ToolPermissionsPanel({
  toolkit,
  appName,
  tools,
}: {
  toolkit: string;
  appName: string;
  tools: XrogaConnectTool[];
}) {
  const [settings, setSettings] = useState<Record<string, XrogaToolPermission>>({});
  const [loading, setLoading] = useState(true);
  const [unavailable, setUnavailable] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setUnavailable(false);
    xrogaConnect.toolPermissions
      .get(toolkit)
      .then(result => { if (!cancelled) setSettings(result.tools ?? {}); })
      .catch(() => { if (!cancelled) setUnavailable(true); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [toolkit]);

  const groups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const visible = needle
      ? tools.filter(tool => [tool.name, tool.slug, tool.description].some(text => text?.toLowerCase().includes(needle)))
      : tools;
    return GROUPS.map(group => ({ ...group, tools: visible.filter(group.match) })).filter(group => group.tools.length);
  }, [tools, query]);

  const choiceFor = (slug: string): Choice => settings[slug.toUpperCase()] ?? 'default';

  async function save(key: string, slugs: string[], choice: Choice) {
    if (!slugs.length) return;
    setBusy(key);
    try {
      let next = settings;
      for (let start = 0; start < slugs.length; start += BATCH) {
        const result = await xrogaConnect.toolPermissions.update(toolkit, slugs.slice(start, start + BATCH), choice === 'default' ? null : choice);
        next = result.tools ?? {};
      }
      setSettings(next);
      toast.success(slugs.length === 1 ? 'Tool permission saved' : `${slugs.length} tool permissions saved`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save tool permissions.');
    } finally {
      setBusy(null);
    }
  }

  if (!tools.length) return null;

  return (
    <section className="rounded-token-lg border border-[var(--border-subtle)] bg-[var(--surface-raised)] p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-[var(--text-primary)]">Tool permissions</h2>
          <p className="mt-1 max-w-2xl text-xs leading-5 text-[var(--text-secondary)]">
            Choose what Xroga may do with each {appName} tool. A tool set to “Follow app setting” uses the setting above.
            “Always allow” runs without asking, “Needs approval” always asks first, and “Blocked” never runs.
          </p>
        </div>
        {tools.length > SHOWN ? (
          <div className="relative w-full sm:w-64">
            <label htmlFor="tool-permission-search" className="sr-only">Search {appName} tools</label>
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" aria-hidden="true" />
            <input
              id="tool-permission-search"
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="Search tools…"
              className="w-full rounded-token-sm border border-[var(--border-subtle)] bg-[var(--surface-inset)] py-2 pl-9 pr-3 text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent)]"
            />
          </div>
        ) : null}
      </div>

      {loading ? (
        <div className="mt-4 space-y-2" aria-label="Loading tool permissions">
          {[0, 1, 2].map(item => <div key={item} className="h-10 animate-pulse rounded-token-md bg-[var(--surface-inset)]" />)}
        </div>
      ) : unavailable ? (
        <p className="mt-4 text-xs text-[var(--text-secondary)]">
          Tool permissions could not be loaded right now. Until they load, Xroga asks before using any tool that has its own setting.
        </p>
      ) : (
        <div className="mt-4 space-y-4">
          {groups.map(group => {
            const slugs = group.tools.map(tool => tool.slug);
            const choices = new Set(slugs.map(choiceFor));
            const groupChoice = choices.size === 1 ? [...choices][0]! : 'default';
            const open = expanded.has(group.id) || Boolean(query.trim());
            const shown = open ? group.tools : group.tools.slice(0, SHOWN);
            return (
              <div key={group.id} className="rounded-token-md border border-[var(--border-subtle)]">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      {group.title} <span className="font-normal text-[var(--text-muted)]">({group.tools.length})</span>
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">{group.note}</p>
                  </div>
                  <ChoiceMenu
                    label={`Set every tool in ${group.title}`}
                    value={groupChoice}
                    mixed={choices.size > 1}
                    busy={busy === group.id}
                    onChange={choice => void save(group.id, slugs, choice)}
                  />
                </div>
                <ul>
                  {shown.map(tool => (
                    <li key={tool.slug} className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-3 py-2 last:border-b-0">
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-[var(--text-primary)]">{prettyToolName(tool)}</p>
                        {tool.description ? (
                          <p className="truncate text-[11px] text-[var(--text-secondary)]">{tool.description}</p>
                        ) : null}
                      </div>
                      <ChoiceMenu
                        label={`Permission for ${prettyToolName(tool)}`}
                        value={choiceFor(tool.slug)}
                        busy={busy === tool.slug || busy === group.id}
                        onChange={choice => void save(tool.slug, [tool.slug], choice)}
                      />
                    </li>
                  ))}
                </ul>
                {group.tools.length > SHOWN && !query.trim() ? (
                  <button
                    type="button"
                    onClick={() => setExpanded(current => {
                      const next = new Set(current);
                      if (next.has(group.id)) next.delete(group.id); else next.add(group.id);
                      return next;
                    })}
                    className="w-full px-3 py-2 text-left text-xs font-semibold text-[var(--accent)] hover:underline"
                  >
                    {open ? 'Show fewer' : `Show all ${group.tools.length.toLocaleString()}`}
                  </button>
                ) : null}
              </div>
            );
          })}
          {!groups.length ? <p className="text-xs text-[var(--text-secondary)]">No tools match this search.</p> : null}
        </div>
      )}
    </section>
  );
}
