// The activity block shows the current operation or response state, then folds into one history disclosure with
// a row per tool call in plain language, its status, the
// effect when the page did not react, how a write was allowed, and on expanding, the arguments (typed values masked),
// the receipt and the error hint. Page strings are text nodes only.
import { useEffect, useRef, useState } from 'react';
import {
  Camera, CircleAlert, CircleCheck, Clock, FileSearch, Globe, Keyboard, ListChecks, Minus, MousePointerClick,
  ScanText, ShieldCheck, type LucideIcon,
} from 'lucide-react';
import type { ToolRow } from '@src/ui/protocol';
import { t } from '@src/ui/i18n';
import type { MessageKey } from '@src/ui/i18n';
import { activityLine, groupLabel, liveToolLabel, maskArgs, familyOfTool } from './activity-label';
import { ChevronIcon, HistoryIcon } from '@src/ui/icons';
import { BlackHoleIndicator } from '@src/ui/BlackHoleIndicator';

export type Phase = 'starting' | 'between' | 'writing' | 'working' | 'waiting';

const PHASES: Record<Phase, MessageKey> = {
  starting: 'activity.starting',
  between: 'activity.between',
  writing: 'activity.writing',
  working: 'activity.working',
  waiting: 'activity.waiting',
};

const TOOL_ICONS: Record<string, LucideIcon> = {
  navigate: Globe, tabs: Globe, plugin_search: Globe, web_search: Globe, http_get: Globe, snapshot: ScanText, read: FileSearch, find: FileSearch,
  read_attachment: FileSearch, screenshot: Camera, click: MousePointerClick, hover: MousePointerClick,
  type: Keyboard, set: Keyboard, press: Keyboard, fill_form: Keyboard, wait: Clock, done: CircleCheck,
};
const TONES: Record<ToolRow['status'], string> = {
  running: 'text-nb-link',
  done: 'text-green-600 dark:text-green-400',
  failed: 'text-red-600 dark:text-red-400',
  skipped: 'text-nb-muted',
  waiting: 'text-amber-600 dark:text-amber-400',
};
const STATUS: Partial<Record<ToolRow['status'], Parameters<typeof t>[0]>> = {
  running: 'act.running',
  waiting: 'act.waiting',
  skipped: 'act.skipped',
  failed: 'act.failed',
};

/** Only a tool start, a prompt or visible response text can identify a specific live phase. */
export function phaseOf(rows: ToolRow[], waiting: boolean, writing = false, responseStarted = writing): Phase {
  if (waiting || rows.some(r => r.status === 'waiting')) return 'waiting';
  if (rows.some(r => r.status === 'running')) return 'working';
  if (writing) return 'writing';
  return rows.length || responseStarted ? 'between' : 'starting';
}

/** "4s", "2m 5s", "1h 3m". */
export function elapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h) return t('activity.hours', { h, m });
  if (m) return t('activity.minutes', { m, s });
  return t('activity.seconds', { s });
}

/** How many different pages a run looked at (by address, without the part after #), as the Workspace counts its sources. */
export function distinctPages(rows: ToolRow[]): number {
  const seen = new Set<string>();
  for (const row of rows) {
    const url = (row.result as { page?: { url?: unknown } } | undefined)?.page?.url;
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) continue;
    seen.add(url.split('#')[0]!);
  }
  return seen.size;
}

/** The newest part of the thinking: a few sentences, starting at a whole one, so the panel does not jump about. */
export function lastLines(thought: string): string {
  const text = thought.replace(/[*#`]+/g, '').replace(/\n\s*\n+/g, '\n').trim();
  if (text.length <= 320) return text;
  const tail = text.slice(-320);
  const at = tail.search(/(?<=[.!?\n])\s*\S/);
  return `…${tail.slice(at >= 0 && at < 200 ? at : tail.indexOf(' ') + 1).trim()}`;
}

/** A step this long is explained; one this much longer is given a way out. */
export const SLOW_MS = 20_000;
export const VERY_SLOW_MS = 180_000;
const working_ = (phase: Phase | undefined) => Boolean(phase && phase !== 'waiting');

/** The current time, every second while `live`. */
function useNow(live: boolean): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!live) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [live]);
  return now;
}

/**
 * `phase` is set while the run works and `start` is when it began, in ms; `end`, when its last reply came, gives
 * "Thought for" once it has stopped.
 */
export function Activity({ rows, phase, start, end, group, bare, thought, next }: {
  rows: ToolRow[]; phase?: Phase; start: number; end?: number;
  /** While the model writes: the latest of its thinking, and the tool it has started to call. */
  thought?: string; next?: string;
  /** The steps under one update: named by what they did, not by how long the run took. */
  group?: boolean;
  /** The running line only; its steps are already listed above it. */
  bare?: boolean;
}) {
  const [liveOpen, setLiveOpen] = useState(true);
  const [historyOpen, setHistoryOpen] = useState(false);
  const open = phase ? liveOpen : historyOpen;
  const now = useNow(!!phase);
  const time = elapsed((phase ? now : (end ?? start)) - start);
  const running = phase === 'working' ? rows.findLast(row => row.status === 'running') : undefined;
  // How long the step on screen has been running, so a slow one is seen to be alive (and seen to be slow).
  const step = useRef<{ id?: string; at: number }>({ at: 0 });
  if (step.current.id !== running?.toolCallId) step.current = { id: running?.toolCallId, at: Date.now() };
  const stepMs = running ? now - step.current.at : 0;
  // How long the model has had the last results: after a while the wait is said for what it is.
  const asked = useRef<{ key: string; at: number }>({ key: '', at: 0 });
  const askedKey = phase === 'between' || phase === 'starting' ? `${phase}:${rows.length}` : '';
  if (asked.current.key !== askedKey) asked.current = { key: askedKey, at: Date.now() };
  const waitMs = askedKey ? now - asked.current.at : 0;
  const quiet = !thought && !next && waitMs >= 10_000;
  // A long step is said for what it is, large enough to be seen: the person is not left thinking it has hung.
  const slowMs = working_(phase) ? Math.max(stepMs, thought || next ? 0 : waitMs) : 0;
  const latest = rows.findLast(row => row.status !== 'running' && row.status !== 'waiting');
  const pages = distinctPages(rows);
  const first = group ? rows[0] : undefined;
  const still = first ? rows.find(row => row.status === 'running' || row.status === 'waiting') : undefined;
  const label = first ? (still ? liveToolLabel(still) : rows.length > 1 ? groupLabel(rows) : activityLine(first).label) : running ? liveToolLabel(running) : phase ? t(PHASES[phase]) : pages > 1 ? t('activity.workedPages', { time, n: pages }) : t('activity.worked', { time });
  const working = Boolean(phase && phase !== 'waiting');
  const status = (
    <>
      {working ? (
        <BlackHoleIndicator compact family={familyOfTool(running?.tool)} />
      ) : (
        <HistoryIcon size={14} className={phase ? 'shrink-0 text-amber-600 dark:text-amber-400' : 'shrink-0'} />
      )}
      <span className="min-w-0 flex-1 break-words">
        <span className="flex flex-wrap items-baseline gap-x-1.5">
          <span className={phase ? 'font-semibold text-nb-fg' : ''}>{working ? t('activity.blackHoleWorking') : label}</span>
          {phase ? <span aria-hidden="true" className="text-xs font-semibold tabular-nums text-cyan-600 dark:text-cyan-300">{time}</span> : null}
        </span>
        {working ? <span className={`block text-xs ${running ? 'nb-shimmer' : ''}`}>{label}{stepMs >= 3_000 ? <span className="font-semibold tabular-nums text-cyan-600 dark:text-cyan-300">{` · ${elapsed(stepMs)}`}</span> : ''}</span> : null}
      </span>
    </>
  );
  return (
    <div className="flex min-w-0 flex-col gap-1" data-role="activity" data-phase={phase}>
      {phase ? <span className="sr-only" role="status">{label}</span> : null}
      {rows.length && !bare ? (
        <button
          type="button"
          aria-expanded={open}
          className="flex max-w-full items-center gap-2 self-start rounded-lg p-1 text-left text-nb-muted transition-colors hover:bg-nb-surface hover:text-nb-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-nb-accent"
          onClick={() => (phase ? setLiveOpen : setHistoryOpen)(o => !o)}>
          {status}
          <ChevronIcon size={14} className={`shrink-0 motion-safe:transition-transform ${open ? 'rotate-90' : ''}`} />
        </button>
      ) : (
        <div className="flex max-w-full items-center gap-2 self-start p-1 text-nb-muted">{status}</div>
      )}
      {phase && !bare && !open && latest ? (
        <p className="ml-2.5 break-words border-l border-nb-border pl-3 text-xs text-nb-muted">
          {latest.status === 'done' ? activityLine(latest).label : t('activity.stepOutcome', {
            action: liveToolLabel(latest), outcome: t(latest.status === 'failed' ? 'act.failed' : 'act.skipped'),
          })}
        </p>
      ) : null}
      {open && rows.length && !bare ? (
        <ul className="flex flex-col gap-0.5 rounded-xl border border-nb-border bg-nb-bg px-2.5 py-1.5 text-xs shadow-sm">
          {rows.map(row => (
            <Row key={row.toolCallId} row={row} live={Boolean(phase)} />
          ))}
        </ul>
      ) : null}
      {!bare && slowMs >= SLOW_MS ? (
        <p className="rounded-lg border border-cyan-600/50 bg-cyan-500/10 px-2.5 py-1.5 text-sm font-semibold text-nb-fg" data-role="slow-step">
          {t(slowMs >= VERY_SLOW_MS ? 'activity.verySlow' : 'activity.slow', { time: elapsed(slowMs) })}
        </p>
      ) : null}
      {phase && !bare && !running && (thought || next || quiet) ? (
        <div className="ml-2.5 flex flex-col gap-0.5 border-l border-nb-border pl-3 text-xs text-nb-muted" data-role="thinking-live">
          {quiet ? <p>{t('activity.stillWaiting', { time: elapsed(waitMs) })}</p> : null}
          {thought ? <p className="whitespace-pre-line break-words italic">{lastLines(thought)}</p> : null}
          {next ? <p className="nb-shimmer">{t('activity.next', { action: liveToolLabel({ toolCallId: 'next', tool: next, status: 'running' } as ToolRow) })}</p> : null}
        </div>
      ) : null}
      <Shots rows={rows} />
    </div>
  );
}

/** The pictures the agent looked at, small and always in view: a click opens one large, with zoom; Close, Escape or a click beside it closes it. */
function Shots({ rows }: { rows: ToolRow[] }) {
  const [large, setLarge] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const zoomBy = (step: number) => setZoom(z => Math.min(5, Math.max(1, z + step)));
  const control = 'min-w-9 rounded-md border border-white/40 px-3 py-1 text-sm font-medium text-white hover:bg-white/15 disabled:opacity-40';
  const shots = rows.filter(r => r.thumbnail);
  if (!shots.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5" data-role="shots">
      {shots.map(r => (
        <button key={r.toolCallId} type="button" aria-label={t('act.thumbnail')} className="cursor-zoom-in" onClick={() => { setZoom(1); setLarge(r.thumbnail!); }}>
          <img src={r.thumbnail} alt={t('act.thumbnail')} className="h-12 w-auto max-w-24 rounded border border-nb-border object-cover" />
        </button>
      ))}
      {large ? (
        <div role="dialog" aria-label={t('act.thumbnail')} data-role="shot-large" className="fixed inset-0 z-50 flex flex-col bg-black/90"
          onKeyDown={e => { if (e.key === 'Escape') setLarge(null); else if (e.key === '+' || e.key === '=') zoomBy(0.5); else if (e.key === '-') zoomBy(-0.5); }}>
          <div className="flex items-center justify-end gap-2 p-2">
            <button type="button" className={control} aria-label={t('act.zoomOut')} disabled={zoom <= 1} onClick={() => zoomBy(-0.5)}>−</button>
            <span className="min-w-12 text-center text-sm text-white">{Math.round(zoom * 100)}%</span>
            <button type="button" className={control} aria-label={t('act.zoomIn')} disabled={zoom >= 5} onClick={() => zoomBy(0.5)}>+</button>
            <button type="button" autoFocus className={control} onClick={() => setLarge(null)}>{t('act.zoomClose')}</button>
          </div>
          <div className="min-h-0 flex-1 overflow-auto p-2" onClick={e => { if (e.target === e.currentTarget) setLarge(null); }}>
            <img src={large} alt={t('act.thumbnail')} className={`mx-auto rounded-md ${zoom < 5 ? 'cursor-zoom-in' : 'cursor-zoom-out'}`}
              style={{ width: `${zoom * 100}%`, maxWidth: 'none' }} onClick={() => (zoom < 5 ? zoomBy(1) : setZoom(1))} />
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Row({ row, live }: { row: ToolRow; live: boolean }) {
  const [open, setOpen] = useState(false);
  const line = activityLine(row);
  const unconfirmed = !live && (row.status === 'running' || row.status === 'waiting');
  const status = unconfirmed ? 'activity.unconfirmed' : STATUS[row.status];
  const result = row.result as { receipt?: unknown; error?: { hint?: string } } | undefined;
  const Icon = unconfirmed || row.status === 'skipped' ? Minus
    : row.status === 'failed' ? CircleAlert
    : row.status === 'waiting' ? ShieldCheck
    : Object.hasOwn(TOOL_ICONS, row.tool) ? TOOL_ICONS[row.tool] : ListChecks;
  return (
    <li className="flex flex-col">
      <button
        type="button"
        aria-expanded={open}
        className="flex items-start gap-1.5 rounded-md px-1 py-0.5 text-left hover:bg-nb-surface"
        onClick={() => setOpen(o => !o)}>
        <Icon size={13} aria-hidden="true" className={`shrink-0 ${unconfirmed ? 'text-nb-muted' : TONES[row.status]}`} />
        <span className={`min-w-0 flex-1 break-words ${row.status === 'failed' ? 'text-red-600 dark:text-red-400' : ''}`}>
          {row.status === 'done' ? line.label : liveToolLabel(row)}
          {[...(status ? [t(status)] : []), ...line.tags].map(tag => (
            <span key={tag} className="ml-1 rounded-full bg-nb-surface px-1.5 text-[10px] text-nb-muted">
              {tag}
            </span>
          ))}
        </span>
      </button>
      {line.details.map(d => (
        <span key={d} className="ml-5 text-[11px] text-nb-muted">
          {d}
        </span>
      ))}
      {open ? (
        <div className="ml-5 flex flex-col gap-1 py-1">
          {row.args !== undefined && !row.tool.startsWith('plugin_') ? <Detail title={t('act.arguments')} value={maskArgs(row.args)} /> : null}
          {result?.receipt ? <Detail title={t('act.result')} value={result.receipt} /> : null}
          {result?.error?.hint ? <Detail title={t('act.hint')} value={result.error.hint} /> : null}
        </div>
      ) : null}
    </li>
  );
}

function Detail({ title, value }: { title: string; value: unknown }) {
  return (
    <div>
      <span className="text-nb-muted">{title}</span>
      <pre className="whitespace-pre-wrap break-words rounded-md bg-nb-surface p-1.5 font-mono text-[11px]">
        {typeof value === 'string' ? value : JSON.stringify(value, null, 1)}
      </pre>
    </div>
  );
}
