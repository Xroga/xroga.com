'use client';

import { useState } from 'react';
import {
  AlertTriangle, CheckCircle2, ChevronDown, CircleX, CirclePause, Database, FilePen, FileSearch, FileText,
  Clock, Globe, Hand, ListTodo, Plug, Rocket, Search, ShieldCheck, SquareTerminal, type LucideIcon,
} from 'lucide-react';
import type { XrogaActivityPresentation } from '@/lib/terminal/activityPresentation';
import {
  familyOf, formatElapsed, liveLabel,
  type ActivityTimelineModel, type TimelineFamily, type TimelineItem, type TimelineTone,
} from '@/lib/terminal/activityTimeline';
import { observeSteps, savedTimes, saveTimes, type StepTimes } from '@/lib/terminal/stepTimes';
import styles from './activity.module.css';
import { BlackHoleIndicator } from './BlackHoleIndicator';
import { ProcessingSurface } from './ProcessingSurface';
import type { ProcessingView } from '@/lib/terminal/processingView';
import { ProcessingStream, useOpenRows } from './ProcessingStream';
import { shortStep } from '@/lib/terminal/shortStep';
import { splitLiveStep, type StreamEntry } from '@/lib/terminal/processingStream';

const FAMILY_ICON: Record<TimelineFamily, LucideIcon> = {
  command: SquareTerminal, verify: ShieldCheck, read: FileSearch, research: Search, write: FilePen,
  browser: Globe, data: Database, connected: Plug, automation: ListTodo, transfer: FileText,
  deploy: Rocket, attention: Hand, issue: AlertTriangle, other: CheckCircle2,
};

function iconFor(family: TimelineFamily, tone: TimelineTone): LucideIcon {
  if (tone === 'failed') return CircleX;
  if (tone === 'stopped') return CirclePause;
  return FAMILY_ICON[family];
}

const HISTORY_PAGE_SIZE = 25;

function RowDetails({ rows, showLabel = true }: { rows: readonly XrogaActivityPresentation[]; showLabel?: boolean }) {
  const [visibleCount, setVisibleCount] = useState(HISTORY_PAGE_SIZE);
  return (
    <div className={styles.details}>
      {rows.slice(0, visibleCount).map(row => {
        const isCommand = row.kind === 'command';
        const duration = row.durationMs ? formatElapsed(row.durationMs) : '';
        const hasLine = showLabel || Boolean(duration) || row.exitCode !== undefined;
        return (
          <div key={row.id}>
            {hasLine ? <div className={styles.detailRow}>
              {showLabel ? <span title={row.label}>{row.label}</span> : <span />}
              {row.exitCode !== undefined ? <span className={styles.meta}>Exit {row.exitCode}</span> : null}
              {duration ? <span className={styles.meta}>{duration}</span> : null}
            </div> : null}
            {!isCommand && row.detail ? <p className={styles.context}>{row.detail}</p> : null}
            {!isCommand && row.body ? <p className={styles.context}>{row.body}</p> : null}
            {isCommand && (row.detail || row.body) ? (
              <pre className={styles.terminal} tabIndex={0} aria-label={`Output of ${row.label}`}>
                <code>
                  {row.detail ? <><span className={styles.prompt}>$ </span>{row.detail}{row.body ? '\n' : ''}</> : null}
                  {row.body}
                </code>
              </pre>
            ) : null}
          </div>
        );
      })}
      {rows.length > visibleCount ? (
        <button type="button" className={styles.earlier} onClick={() => setVisibleCount(count => count + HISTORY_PAGE_SIZE)}>Show more details</button>
      ) : null}
    </div>
  );
}

function SettledItem({ item }: { item: TimelineItem }) {
  const [open, setOpen] = useState(false);
  const Icon = iconFor(item.family, item.tone);
  const duration = item.durationMs ? formatElapsed(item.durationMs) : '';
  const expandable = item.rows.some(row => row.detail || row.body || row.exitCode !== undefined) || item.count > 1;
  return (
    <li className={styles.item} data-tone={item.tone}>
      <button
        type="button" className={styles.row} aria-expanded={expandable ? open : undefined} data-static={expandable ? undefined : 'true'}
        onClick={expandable ? () => setOpen(value => !value) : undefined} tabIndex={expandable ? 0 : -1}
      >
        <Icon className={styles.icon} aria-hidden="true" />
        <span className={styles.text} title={item.label}>{item.label}</span>
        {duration ? <span className={styles.meta}>{duration}</span> : null}
        {expandable ? <ChevronDown className={styles.chevron} aria-hidden="true" /> : null}
      </button>
      {open && expandable ? <RowDetails rows={item.rows} showLabel={item.count > 1} /> : null}
    </li>
  );
}

const EARLIER_VISIBLE = 2;
const OPEN_RUNS = new Map<string, boolean>();

export interface ActivityTimelineProps {
  model: ActivityTimelineModel;
  /** Epoch ms from one shared clock, so every elapsed label on screen agrees. */
  now: number;
  /** Client clock reading from when the request was sent. Used only to measure the wait before the first event. */
  runStartedAt?: number | null;
  /** Wording for the live line before any activity row exists. */
  pendingLabel?: string;
  /** A measured, truthful note such as how long nothing new has arrived. */
  note?: string;
  /** Heading, paragraph and optional checklist derived from the same real rows. */
  processing?: ProcessingView;
  /** Inline work stream built from the same real rows. */
  stream?: readonly StreamEntry[];
  /** Whether the running steps start shown. They are folded under the thinking line until it is pressed. */
  startOpen?: boolean;
  /** Names this run, so what was opened stays open if the chat is drawn again. */
  memoryKey?: string;
  /** How long the whole run took, named on the finished line. */
  workedMs?: number;
}

const STEP_TIMES = new Map<string, StepTimes>();

export function ActivityTimeline({ model, now, runStartedAt = null, pendingLabel = 'Starting request', note, processing, stream = [], startOpen = false, memoryKey, workedMs }: ActivityTimelineProps) {
  const key = memoryKey ?? (runStartedAt ? `run:${runStartedAt}` : undefined);
  const [chosenOpen, setChosen] = useState<boolean | null>(() => (key ? OPEN_RUNS.get(key) ?? null : null));
  const setOpen = (value: boolean) => { if (key) OPEN_RUNS.set(key, value); setChosen(value); };
  // A plain reply folds to one line, so the answer is what is read. Work that ran or changed something stays in view.
  const acted = stream.some(entry => entry.type === 'step' && Boolean(entry.evidence?.command || entry.evidence?.diff));
  const narrated = acted || stream.some(entry => entry.type === 'note' && entry.id.includes('computer-say'));
  const open = chosenOpen ?? acted;
  // Every file the work changed, gathered once at the end, each still opening on its own.
  const changedFiles = stream.flatMap(entry => (entry.type === 'step' && entry.change && entry.state === 'done' ? [{ ...entry, loose: false, id: 'total:' + entry.id }] : []));
  // The plan is its own card while the work goes on: folding the thinking never takes it away. It is gone once the run ends.
  const plan = stream.filter(entry => entry.type === 'note' && entry.plan);
  const history = plan.length ? stream.filter(entry => !plan.includes(entry)) : stream;
  const openRows = useOpenRows(key);
  const [showAll, setShowAll] = useState(false);
  // The plan of a build can arrive after the line is first drawn, so the default follows it until the reader chooses.
  const liveKey = key ? `${key}:live` : undefined;
  const [liveChoice, setLive] = useState<boolean | null>(() => (liveKey ? OPEN_RUNS.get(liveKey) ?? null : null));
  const setLiveOpen = (value: boolean) => { if (liveKey) OPEN_RUNS.set(liveKey, value); setLive(value); };
  const liveOpen = liveChoice ?? (startOpen || narrated);
  const [historyCount, setHistoryCount] = useState(HISTORY_PAGE_SIZE);
  const { state, active, settled, otherActive } = model;
  const running = state === 'working' || state === 'waiting';
  // Each step's own clock, kept by the run so it survives the line being drawn again.
  const before = key ? STEP_TIMES.get(key) ?? savedTimes(key) : undefined;
  const times = key ? observeSteps(before, stream, running ? now : Date.now(), running) : undefined;
  if (key && times) {
    STEP_TIMES.set(key, times);
    // The clock draws every second; storage is written only when a step starts or ends.
    if (JSON.stringify([before?.steps, before?.closed]) !== JSON.stringify([times.steps, times.closed])) saveTimes(key, times);
  }

  // A finished run folds into one quiet header so the answer under it stays the focus.
  if (!running) {
    if (!settled.length && state !== 'failed' && state !== 'stopped') return null;
    const steps = model.total;
    const summary = [
      model.completed > 0 ? `${model.completed} completed` : '',
      model.failed > 0 ? `${model.failed} failed` : '',
    ].filter(Boolean).join(' · ');
    // The header names what this particular run did: how long it thought, when that is known.
    const thought = stream.find(entry => entry.type === 'step' && entry.id.endsWith(':client-thought') && entry.state === 'done');
    const label = state === 'failed' ? 'Run failed' : state === 'stopped' ? 'Run stopped' : workedMs ? `Worked for ${formatElapsed(workedMs)}` : thought?.text ?? 'Work history';
    // The line the header already shows is not repeated below it, unless only that line holds the sources.
    const repeatsHeader = state !== 'failed' && state !== 'stopped' && thought?.type === 'step' &&
      (!thought.evidence?.sources || stream.some(entry => entry !== thought && entry.type === 'step' && Boolean(entry.evidence?.sources)));
    const HeaderIcon = state === 'failed' ? CircleX : state === 'stopped' ? CirclePause : CheckCircle2;
    return (
      <section className={styles.timeline} aria-label="Activity" data-state={state} data-testid="activity-timeline">
        <button type="button" className={`${styles.row} ${styles.header}`} aria-expanded={steps ? open : undefined}
          disabled={!steps} onClick={() => setOpen(!open)}>
          <HeaderIcon className={styles.icon} aria-hidden="true" style={state === 'failed' ? { color: 'var(--act-danger)' } : undefined} />
          <span className={styles.text}>{label}</span>
          {steps ? <><span className={styles.meta}>{summary || (thought ? '' : `${steps} ${steps === 1 ? 'step' : 'steps'}`)}</span><ChevronDown className={styles.chevron} aria-hidden="true" /></> : null}
        </button>
        {open && history.length ? <ProcessingStream entries={repeatsHeader ? history.filter(entry => entry !== thought) : history} rows={openRows} times={times} now={now} /> : null}
        {!(open && history.length) && new Set(changedFiles.map(step => step.change!.file)).size > 1 ? <ProcessingStream entries={changedFiles} rows={openRows} /> : null}
        {open && !stream.length ? <>
          <ol className={styles.list}>{settled.slice(0, historyCount).map(item => <SettledItem key={item.id} item={item} />)}</ol>
          {settled.length > historyCount ? (
            <button type="button" className={styles.earlier} onClick={() => setHistoryCount(count => count + HISTORY_PAGE_SIZE)}>Show more steps</button>
          ) : null}
        </> : null}
      </section>
    );
  }

  const hidden = Math.max(0, settled.length - (showAll ? historyCount : EARLIER_VISIBLE));
  const shown = hidden ? settled.slice(hidden) : settled;
  const earlierSteps = settled.slice(0, hidden).reduce((count, item) => count + item.count, 0);
  const text = active ? liveLabel(active, otherActive) : pendingLabel;
  const startedAt = runStartedAt ?? active?.startedAt ?? null;
  const elapsed = startedAt ? formatElapsed(now - startedAt) : '';
  const current = times?.last && startedAt && times.last - startedAt >= 1000 ? now - times.last : 0;
  const since = current >= 1000 ? formatElapsed(current) : '';
  const waiting = state === 'waiting';
  const WaitingIcon = active?.kind === 'approval' || active?.kind === 'connection' ? Hand : Clock;
  const hasStream = stream.length > 0;
  const hasDetails = Boolean(active || settled.length || hasStream);
  const LiveIcon = active ? FAMILY_ICON[familyOf(active.kind)] : null;

  const work = splitLiveStep(history, narrated);
  // A written note is already on screen above, so the working line never repeats it.
  // A running step that stays in the stream (it has output to open) is not named a second time here.
  const lineText = waiting ? text : (work.live?.evidence ? text : work.live?.text) ?? (stream.at(-1)?.type === 'note' ? 'Thinking' : text);
  const family = work.live?.family ?? (active ? familyOf(active.kind) : 'other');

  return (
    <section className={styles.timeline} aria-label="Activity" data-state={state} data-testid="activity-timeline">
      <span className={styles.sr} role="status" aria-live="polite">{shortStep(lineText)}</span>
      {/* What is being done now sits under the work already done, where the reader is, as the newest thing. */}
      {liveOpen && work.entries.length ? <ProcessingStream entries={work.entries} rows={openRows} times={times} now={now} flat={narrated} /> : null}
      {/* The plan stays under the newest work while the run goes on, and leaves once every step is done. */}
      {plan.some(entry => entry.type === 'note' && entry.planStatus !== 'done') ? <ProcessingStream entries={plan} rows={openRows} /> : null}
      <div className={styles.working} data-waiting={waiting ? 'true' : undefined}>
        {/* One thinking line. Pressing it shows the steps beneath it. */}
        <button type="button" className={`${styles.row} ${styles.liveLine}`} data-testid="live-line"
          aria-expanded={hasDetails ? liveOpen : undefined} data-static={hasDetails ? undefined : 'true'}
          onClick={hasDetails ? () => setLiveOpen(!liveOpen) : undefined} tabIndex={hasDetails ? 0 : -1}>
          {waiting ? <WaitingIcon className={styles.icon} aria-hidden="true" /> : <BlackHoleIndicator family={family} />}
          {waiting ? null : <span className={styles.sr}>Working</span>}
          <span className={styles.liveText} dir="auto" title={lineText}>{shortStep(lineText)}</span>
          {/* What is going on now counts its own seconds from where the last step ended, beside the whole run's time. */}
          {elapsed ? <span className={styles.meta} aria-hidden="true">{[plan.length > 1 ? `${plan.filter(entry => entry.type === 'note' && entry.planStatus === 'done').length} of ${plan.length} tasks` : '', since, elapsed].filter(Boolean).join(' · ')}</span> : null}
          {hasDetails ? <ChevronDown className={styles.chevron} aria-hidden="true" /> : null}
        </button>
        {processing?.checklist && (!hasStream || processing.checklistSource === 'plan') ? <ProcessingSurface view={processing} listOnly /> : null}
        {!hasStream && liveOpen && hasDetails ? <div className={styles.workingDetails}>
          {hidden > 0 ? <button type="button" className={styles.earlier} onClick={() => {
            if (showAll) setHistoryCount(count => count + HISTORY_PAGE_SIZE);
            else setShowAll(true);
          }}>
            {`Show earlier steps (${earlierSteps})`}
          </button> : null}
          {shown.length || active ? <ol className={styles.list}>
            {shown.map(item => <SettledItem key={item.id} item={item} />)}
            {active && LiveIcon ? <li className={styles.item}>
              <div className={`${styles.row} ${styles.currentStep}`} data-static="true">
                <LiveIcon className={styles.icon} aria-hidden="true" />
                <span>{active.label}</span>
              </div>
              {active.detail || active.body ? <RowDetails key={active.id} rows={[active]} showLabel={false} /> : null}
            </li> : null}
          </ol> : null}
        </div> : null}
        {note ? <p className={styles.note}>{note}</p> : null}
      </div>
    </section>
  );
}
