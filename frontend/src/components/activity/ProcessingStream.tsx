'use client';

import { useState, type ReactNode } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Brain, ChevronDown, CircleAlert, CircleCheck, CircleDashed, Database, ExternalLink, FilePen, FileSearch, Globe, Hand, ListChecks, LoaderCircle, Plug,
  Rocket, Search, ShieldCheck, SquareTerminal, Wrench, type LucideIcon,
} from 'lucide-react';
import { formatElapsed, type TimelineFamily } from '@/lib/terminal/activityTimeline';
import { groupStream, type PlanStatus, type StreamEntry, type StreamEvidence, type StreamStep } from '@/lib/terminal/processingStream';
import { StepGlyph } from './StepGlyph';
import { stepIcon } from './stepIcon';
import DiffView from '@/components/code/DiffView';
import { SourceLogo } from '@/components/terminal/SourceLogo';
import { stepLogos } from '@/lib/terminal/stepLogos';
import { shortStep } from '@/lib/terminal/shortStep';
import { stepMs, type StepTimes } from '@/lib/terminal/stepTimes';
import styles from './processing.module.css';

const ICON: Record<TimelineFamily, LucideIcon> = {
  command: SquareTerminal, verify: ShieldCheck, read: FileSearch, research: Search, write: FilePen, browser: Globe,
  data: Database, connected: Plug, automation: ListChecks, transfer: Wrench, deploy: Rocket, attention: Hand,
  issue: CircleAlert, other: Brain,
};

const host = (url: string): string => {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
};

/** What a step really reported: the command and its output, written notes, or the pages it used. */
function Evidence({ evidence }: { evidence: StreamEvidence }) {
  const duration = evidence.durationMs ? formatElapsed(evidence.durationMs) : '';
  const shell = evidence.command || evidence.output;
  return (
    <div className={styles.evidence}>
      {shell ? (
        <div className={styles.shell}>
          <div className={styles.shellBar}>
            <span>Shell</span>
            <span>{[evidence.exitCode !== undefined ? `exit ${evidence.exitCode}` : '', duration].filter(Boolean).join(' · ')}</span>
          </div>
          <pre tabIndex={0} aria-label="Command and output">
            <code>
              {evidence.command ? <><span className={styles.prompt}>$ </span>{evidence.command}{evidence.output ? '\n\n' : ''}</> : null}
              {evidence.output}
            </code>
          </pre>
        </div>
      ) : null}
      {evidence.diff ? <DiffView lines={evidence.diff} /> : null}
      {evidence.notes ? <pre className={styles.noteBlock} tabIndex={0} aria-label="Details"><code>{evidence.notes}</code></pre> : null}
      {evidence.sources ? (
        <ul className={styles.sources} aria-label="Sources">
          {evidence.sources.map(source => (
            <li key={source.url}>
              <a href={source.url} target="_blank" rel="noopener noreferrer nofollow" title={source.url}>
                <SourceLogo domain={host(source.url)} size={16} className={styles.logo} fallback={<Globe aria-hidden="true" />} />
                <span className={styles.sourceTitle}>{source.title}</span>
                <span className={styles.sourceHost}>{host(source.url)}</span>
                <ExternalLink aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** Which rows the reader opened. Held above the stream so finishing a run never closes them. */
export interface OpenRows { ids: ReadonlySet<string>; toggle: (id: string) => void }

// Kept outside the component, so a chat that is drawn again keeps what the reader had open.
const OPENED = new Map<string, ReadonlySet<string>>();

export function useOpenRows(key?: string): OpenRows {
  const [ids, setIds] = useState<ReadonlySet<string>>(() => (key ? OPENED.get(key) : undefined) ?? new Set());
  return {
    ids,
    toggle: id => setIds(previous => {
      const next = new Set(previous);
      if (!next.delete(id)) next.add(id);
      if (key) OPENED.set(key, next);
      return next;
    }),
  };
}

interface Clock { times?: StepTimes; now: number }

function Took({ ids, clock }: { ids: readonly string[]; clock: Clock }) {
  const text = formatElapsed(ids.reduce((sum, id) => sum + (stepMs(clock.times, id, clock.now) ?? 0), 0));
  return text ? <span className={styles.took}>{text}</span> : null;
}

function StepLine({ step, rows, clock }: { step: StreamStep; rows: OpenRows; clock: Clock }) {
  const open = rows.ids.has(step.id);
  const logos = [...(step.evidence?.sources ?? []).map(source => host(source.url)),
    ...stepLogos({ text: step.text, command: step.evidence?.command, inApp: ['automation', 'connected', 'browser', 'deploy'].includes(step.family) })]
    .filter((value, at, all) => value && all.indexOf(value) === at).slice(0, 4);
  const body = (
    <>
      <StepGlyph step={step} fallback={ICON[step.family]} className={styles.lineIcon} aria-hidden="true" />
      {/* A command keeps to one small line; the whole of it opens below. */}
      <span className={styles.lineText} dir="auto" data-command={step.family === 'command' || step.evidence?.command ? 'true' : undefined}>
        {shortStep(step.text)}{step.detail ? <span className={styles.lineDetail}> {step.detail}</span> : null}
      </span>
      {logos.length ? <span className={styles.logoStack} aria-hidden="true">{logos.map(domain => <SourceLogo key={domain} domain={domain} size={16} className={styles.logo} />)}</span> : null}
      {step.state === 'failed' ? <span className={styles.sr}>failed</span> : null}
      <Took ids={[step.id]} clock={clock} />
    </>
  );
  return (
    <div className={styles.line} data-state={step.state}>
      {step.evidence ? (
        <button type="button" className={styles.lineButton} aria-expanded={open} onClick={() => rows.toggle(step.id)}>
          {body}<ChevronDown className={styles.lineChevron} aria-hidden="true" />
        </button>
      ) : <div className={styles.lineButton} data-static="true">{body}</div>}
      {open && step.evidence ? <Evidence evidence={step.evidence} /> : null}
    </div>
  );
}

/** Up to three different pictures for what the folded steps did. */
function groupIcons(steps: readonly StreamStep[], families: readonly TimelineFamily[]) {
  const own = [...new Set(steps.map(step => stepIcon(step, ICON[step.family])))];
  return (own.length ? own : families.map(family => ICON[family])).slice(0, 3);
}

function Group({ id, title, families, steps, rows, added, removed, clock }: { id: string; title: string; families: TimelineFamily[]; steps: StreamStep[]; rows: OpenRows; added?: number; removed?: number; clock: Clock }) {
  const open = rows.ids.has(id);
  return (
    <div className={styles.group}>
      <button type="button" className={`${styles.lineButton} ${styles.groupButton}`} aria-expanded={open} onClick={() => rows.toggle(id)}>
        <span className={styles.groupIcons} aria-hidden="true">
          {groupIcons(steps, families).map((Icon, at) => <Icon key={at} className={styles.lineIcon} />)}
        </span>
        <span className={styles.lineText}>{title}{added === undefined ? null
          : <> <span className={styles.added}>+{added}</span> <span className={styles.removed}>−{removed}</span></>}</span>
        <Took ids={steps.map(step => step.id)} clock={clock} />
        <ChevronDown className={styles.lineChevron} aria-hidden="true" />
      </button>
      {open ? <ol className={styles.groupSteps}>{steps.map(step => <li key={step.id}><StepLine step={step} rows={rows} clock={clock} /></li>)}</ol> : null}
    </div>
  );
}

const PLAN_WORD: Record<PlanStatus, string> = { pending: 'pending', active: 'in progress', done: 'done', failed: 'failed' };

function PlanMark({ number, status, leading }: { number?: number; status?: PlanStatus; leading?: boolean }) {
  if (!status) return <span className={styles.planNumber} aria-hidden="true">{number}</span>;
  const Icon = status === 'done' ? CircleCheck : status === 'active' && leading ? LoaderCircle : status === 'failed' ? CircleAlert : CircleDashed;
  // Keyed by state so a newly finished step pops its tick in.
  return <Icon key={status} className={styles.planMark} data-leading={status === 'active' && leading ? 'true' : undefined} aria-hidden="true" />;
}

/**
 * Inline work stream: written updates, the running step (shimmering), and finished steps folded under one
 * summary that opens to each operation and, below that, to its command output or sources.
 */
export function ProcessingStream({ entries, rows, times, now = 0, flat = false }: { entries: readonly StreamEntry[]; rows: OpenRows; times?: StepTimes; now?: number;
  /** While work runs every step stays on its own line, so the list is seen to grow downwards. */
  flat?: boolean }) {
  const clock: Clock = { times, now };
  const reduced = useReducedMotion() ?? false;
  if (!entries.length) return null;
  return (
    <ol className={styles.stream} data-testid="processing-stream" aria-label="Work so far">
      {groupStream(flat ? entries.map(entry => (entry.type === 'step' ? { ...entry, loose: true } : entry)) : entries).map(entry => {
        let content: ReactNode;
        if (entry.type === 'plan') {
          // Written by the model for this request. A step is marked only from events the run reported; a plan
          // without that information stays numbered.
          const tracked = entry.steps.every(step => step.planStatus);
          const done = entry.steps.filter(step => step.planStatus === 'done').length;
          // One spinner per plan. Other steps of the same running stage breathe, so a long plan stays calm.
          const leading = entry.steps.find(step => step.planStatus === 'active')?.id;
          content = (
            <div className={styles.planCard}>
              <p className={styles.planTitle}>
                <span>{entry.text}</span>
                {tracked ? <span className={styles.planCount}>{done} of {entry.steps.length} done</span> : null}
              </p>
              <ol className={styles.planList}>
                {entry.steps.map((step, index) => (
                  <motion.li key={step.id} className={styles.planStep} data-status={step.planStatus}
                    initial={reduced ? false : { opacity: 0, x: -4 }} animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: reduced ? 0 : 0.22, delay: reduced ? 0 : Math.min(index, 6) * 0.05 }}>
                    <PlanMark number={step.planNumber} status={step.planStatus} leading={step.id === leading} />
                    <span className={styles.planText} dir="auto">{step.text}</span>
                    {step.planStatus ? <span className={styles.sr}>{PLAN_WORD[step.planStatus]}</span> : null}
                  </motion.li>
                ))}
              </ol>
            </div>
          );
        } else if (entry.type === 'note') content = <p className={styles.note} dir="auto">{entry.text}</p>;
        else if (entry.type === 'group') content = <Group id={entry.id} title={entry.text} families={entry.families} steps={entry.steps} rows={rows} added={entry.added} removed={entry.removed} clock={clock} />;
        else content = <StepLine step={entry} rows={rows} clock={clock} />;
        return (
          <motion.li
            key={entry.id}
            initial={reduced ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduced ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            {content}
          </motion.li>
        );
      })}
    </ol>
  );
}
