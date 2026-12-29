import { describeCommand } from './describeCommand';
import type { XrogaActivityKind, XrogaActivityPresentation } from './activityPresentation';
import type { StepIconKey } from './stepIcons';
import { publicActivityText } from './activityPresentation';
import { familyOf, type TimelineFamily } from './activityTimeline';
import { redactTerminalText } from './terminalRedaction';
import { CLIENT_READ, CLIENT_THOUGHT, isClientStep } from './clientSteps';

/**
 * The inline work stream: written updates and one line per real step, in the order they happened.
 *
 * Only reported rows appear. A line reads in the past tense only when its row actually completed; the
 * newest running line is the single "live" one. An older line that never reported an end stays exactly
 * as reported, with no tick and no spinner.
 */

export type StreamLineState = 'live' | 'done' | 'failed' | 'reported' | 'waiting';

export interface StreamEvidence {
  /** A file's change, shown line by line in colour. */
  diff?: Array<{ mark: '+' | '-' | ' '; text: string }>;
  command?: string;
  output?: string;
  exitCode?: number;
  durationMs?: number;
  notes?: string;
  sources?: Array<{ title: string; url: string }>;
}

export interface StreamStep {
  /** Listed on its own line, never folded into a summary of several steps. */
  loose?: boolean;
  type: 'step'; id: string; text: string; state: StreamLineState; family: TimelineFamily; kind?: XrogaActivityKind; icon?: StepIconKey; detail?: string;
  /** A step on the person's computer, so a group of them is named for what was done. */
  sort?: keyof typeof SORT;
  /** What a command step did, for counting it in a folded group. */
  story?: { one: string; many: string };
  /** A file this step changed, for the grouped count. */
  change?: { file: string; added: number; removed: number };
  /** Present only when the row really carries something to open. */
  evidence?: StreamEvidence;
}

export type PlanStatus = 'pending' | 'active' | 'done' | 'failed';
export type StreamEntry = { type: 'note'; id: string; text: string; plan?: boolean; planNumber?: number; planStatus?: PlanStatus } | StreamStep;

/** Consecutive finished steps folded under one summary line. */
export interface StreamGroup { type: 'group'; id: string; text: string; families: TimelineFamily[]; steps: StreamStep[]; added?: number; removed?: number }

/** The steps written for this request, shown together as one plan. */
export interface StreamPlan { type: 'plan'; id: string; text: string; steps: Array<Extract<StreamEntry, { type: 'note' }>> }

/**
 * The running step is drawn once, on the working line under the stream. A step with something to open stays
 * in the stream so its output or sources remain reachable.
 */
export function splitLiveStep(entries: readonly StreamEntry[], keepLive = false): { entries: readonly StreamEntry[]; live?: StreamStep } {
  const live = entries.findLast((e): e is StreamStep => e.type === 'step' && e.state === 'live');
  return { entries: live && !live.evidence && !keepLive ? entries.filter(e => e !== live) : entries, live };
}

const PHRASE: Readonly<Record<TimelineFamily, [one: string, many: string]>> = {
  command: ['ran a command', 'ran commands'], verify: ['ran a check', 'ran checks'], read: ['read a file', 'read files'],
  research: ['searched the web', 'searched the web'], write: ['edited a file', 'edited files'],
  browser: ['used the browser', 'used the browser'], data: ['worked with data', 'worked with data'],
  connected: ['used a connected app', 'used connected apps'], automation: ['ran a workflow', 'ran workflows'],
  transfer: ['moved a file', 'moved files'], deploy: ['deployed', 'deployed'],
  attention: ['asked for attention', 'asked for attention'], issue: ['hit a problem', 'hit problems'],
  other: ['completed a step', 'completed steps'],
};

/** The family gives the icon, the words name the group: one and several. */
const SORT: Readonly<Record<string, [TimelineFamily, string, string]>> = {
  read: ['read', 'read an item', 'read items'], check: ['verify', 'checked the computer', 'checked the computer'],
  command: ['command', 'ran a command', 'ran commands'], look: ['read', 'looked at the screen', 'looked at the screen'],
  change: ['write', 'changed an item', 'changed items'], drive: ['automation', 'worked in a window', 'worked in windows'],
  browser: ['browser', 'used the browser', 'used the browser'], app: ['connected', 'used your apps', 'used your apps'],
  make: ['write', 'built the project', 'built the project'], build: ['transfer', 'saved the project', 'saved the project'],
};

export function groupTitle(steps: readonly StreamStep[]): string {
  const counts = new Map<string, number>();
  const told = new Map<string, [string, string]>();
  for (const step of steps) {
    if (step.change) continue;
    // A named app is counted under its own name: "used Supabase 3 times".
    const app = step.sort === 'app' ? /^Used (?!your apps)(.{1,40})$/.exec(step.text)?.[1] : undefined;
    const key = app ? `app:${app}` : step.story ? `did:${step.story.one}` : step.sort ?? step.family;
    if (step.story) told.set(key, [step.story.one, step.story.many]);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  // Changed files are counted by file, however many times each was touched.
  const files = new Set(steps.flatMap(step => (step.change ? [step.change.file] : []))).size;
  const say = ([key, count]: [string, number]) => {
    if (key.startsWith('app:')) return `used ${key.slice(4)}${count > 1 ? ` ${count} times` : ''}`;
    const own = told.get(key);
    if (own) return count === 1 ? own[0] : `${own[1]} ${count} times`;
    const [one, many] = SORT[key] ? [SORT[key]![1], SORT[key]![2]] : PHRASE[key as TimelineFamily];
    return count === 1 ? one : many.replace(/^(ran|read|changed) /, `$1 ${count} `);
  };
  // A long run is named by what it mostly did; the rest is a count, and every step is still inside.
  const ordered = told.size ? [...counts].sort((a, b) => b[1] - a[1]) : [...counts];
  const shown = ordered.slice(0, 4);
  const rest = ordered.slice(4).reduce((sum, [, count]) => sum + count, 0);
  const text = [...(files ? [`edited ${files} ${files === 1 ? 'file' : 'files'}`] : []), ...shown.map(say),
    ...(rest ? [`${rest} more ${rest === 1 ? 'step' : 'steps'}`] : [])].join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Folds runs of two or more finished steps between written updates. The live, failed and waiting lines are
 * never hidden inside a closed group: they stay on their own line.
 */
export function groupStream(entries: readonly StreamEntry[]): Array<StreamEntry | StreamGroup | StreamPlan> {
  const out: Array<StreamEntry | StreamGroup | StreamPlan> = [];
  let run: StreamStep[] = [];
  const flush = () => {
    if (run.length > 1) {
      const changed = run.flatMap(s => (s.change ? [s.change] : []));
      out.push({ type: 'group', id: `group-${run[0]!.id}`, text: groupTitle(run), families: [...new Set(run.map(s => s.family))], steps: run,
        ...(changed.length ? { added: changed.reduce((sum, c) => sum + c.added, 0), removed: changed.reduce((sum, c) => sum + c.removed, 0) } : {}) });
    } else out.push(...run);
    run = [];
  };
  for (const entry of entries) {
    // The Thinking line stays on its own; only the work under it folds.
    const standalone = entry.type === 'step' && isClientStep(entry.id);
    if (entry.type === 'step' && !standalone && (entry.state === 'done' || entry.state === 'reported') && !entry.loose) { run.push(entry); continue; }
    flush();
    if (entry.type === 'note' && entry.plan) {
      const open = out.at(-1);
      if (open?.type === 'plan') open.steps.push(entry);
      else out.push({ type: 'plan', id: `plan-${entry.id}`, text: 'Plan', steps: [entry] });
      continue;
    }
    out.push(entry);
  }
  flush();
  return out;
}

const evidenceBlock = (value: string | undefined, max: number): string | undefined => {
  if (!value) return undefined;
  const text = redactTerminalText(value).trim();
  return text ? text.slice(-max) : undefined;
};

function evidenceFor(row: XrogaActivityPresentation): StreamEvidence | undefined {
  const isCommand = row.kind === 'command' || row.kind === 'test';
  const evidence: StreamEvidence = {
    command: isCommand ? evidenceBlock(row.detail, 1000) : undefined,
    output: isCommand ? evidenceBlock(row.body, 6000) : undefined,
    notes: isCommand ? undefined : evidenceBlock(row.body, 4000),
    exitCode: row.exitCode,
    durationMs: row.durationMs,
    diff: row.diff?.split('\n').map(line => ({ mark: (line[0] === '-' ? '-' : line[0] === '+' ? '+' : ' ') as '+' | '-' | ' ', text: line.slice(1) })),
    sources: row.sources?.length ? row.sources : undefined,
  };
  return evidence.command || evidence.output || evidence.diff || evidence.notes || evidence.sources || evidence.exitCode !== undefined
    ? evidence : undefined;
}

const PAST: Readonly<Record<string, string>> = {
  analyzing: 'Analyzed', analysing: 'Analysed', building: 'Built', checking: 'Checked', comparing: 'Compared',
  creating: 'Created', deploying: 'Deployed', editing: 'Edited', generating: 'Generated', implementing: 'Implemented',
  inspecting: 'Inspected', loading: 'Loaded', mapping: 'Mapped', opening: 'Opened', planning: 'Planned',
  preparing: 'Prepared', reading: 'Read', reviewing: 'Reviewed', routing: 'Routed', running: 'Ran', saving: 'Saved',
  searching: 'Searched', summarising: 'Summarised', summarizing: 'Summarized', testing: 'Tested',
  understanding: 'Understood', updating: 'Updated', uploading: 'Uploaded', validating: 'Validated',
  verifying: 'Verified', writing: 'Wrote',
};

export function pastTense(label: string): string {
  return label.replace(/^[A-Za-z]+/, word => PAST[word.toLowerCase()] ?? word);
}

const clean = (value: string | undefined, max: number): string => {
  if (!value) return '';
  const text = publicActivityText(redactTerminalText(value)).replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
};

// The whole story of a long task stays readable; this only guards a runaway stream.
const MAX_ENTRIES = 400;

/**
 * The backend's step that spans the whole chat answer only matters when there is nothing better to show.
 */
function tidy(entries: StreamEntry[]): StreamEntry[] {
  const thought = entries.some(e => e.type === 'step' && e.id.endsWith(CLIENT_THOUGHT));
  const otherSteps = entries.some(e => e.type === 'step' && !e.id.endsWith(WRAPPER_STEP));
  // Once a later line is the one working, a still-open Thinking line only says the same thing twice.
  const working = entries.some(e => e.type === 'step' && e.state === 'live');
  return entries.filter(e => !(e.type === 'step' && isClientStep(e.id) && (e.state === 'done' ? e.id.endsWith(CLIENT_READ) : e.state === 'reported' && working))).filter(e => e.type === 'step'
    // The backend's whole-answer line gives way to real work and to the Thinking line.
    ? !(e.id.endsWith(WRAPPER_STEP) && e.state !== 'failed' && (otherSteps || thought))
    : true);
}

const WRAPPER_STEP = 'preparing-answer';

/**
 * A plan step moves only on events the run really reported: search steps on a finished web search, every other
 * step on the delivered answer. Several steps can be in progress together, and none is finished early.
 */
function planStatuses(rows: readonly XrogaActivityPresentation[], running: boolean): Record<'search' | 'answer', PlanStatus> {
  const searches = rows.filter(row => !row.note && row.kind === 'search');
  const searching = searches.some(row => row.status === 'active');
  const searched = !searching && searches.some(row => row.status === 'complete');
  const delivered = rows.some(row => row.id.endsWith(WRAPPER_STEP) && row.status === 'complete');
  return {
    search: searched ? 'done' : searching ? (running ? 'active' : 'pending') : searches.some(row => row.status === 'error') ? 'failed' : 'pending',
    answer: delivered ? 'done' : running && !searching ? 'active' : 'pending',
  };
}

export function buildProcessingStream(rows: readonly XrogaActivityPresentation[], running: boolean): StreamEntry[] {
  const liveId = running ? rows.findLast(row => !row.note && row.status === 'active')?.id : undefined;
  const entries: StreamEntry[] = [];
  const seenNotes = new Set<string>();
  let planned = 0;
  const statuses = planStatuses(rows, running);
  for (const row of rows) {
    if (row.note) {
      const text = clean(row.label, 700);
      if (text && !seenNotes.has(text)) {
        seenNotes.add(text);
        entries.push({ type: 'note', id: row.id, text, plan: row.planStep, planNumber: row.planStep ? ++planned : undefined,
          planStatus: row.planStep ? (row.planStatus ?? (row.planStage ? statuses[row.planStage] : undefined)) : undefined });
      }
      continue;
    }
    if (row.kind === 'respond') continue;
    const label = clean(row.label, 140);
    // "Ready" announces the connection, not a piece of work.
    if (!label || /^ready$/i.test(label)) continue;
    const state: StreamLineState =
      row.status === 'complete' ? 'done'
        : row.status === 'error' ? 'failed'
          : row.status === 'waiting' || row.status === 'warning' ? 'waiting'
            : row.id === liveId ? 'live' : 'reported';
    // A command line reads as the command itself, which says more than "Command finished".
    const command = row.kind === 'command' && row.detail?.trim() ? row.detail.slice(0, 1_000) : '';
    const told = command ? describeCommand(redactTerminalText(command)) : undefined;
    const text = told ? (state === 'done' ? told.did : state === 'failed' ? told.failed : told.doing)
      : state === 'done' && !isClientStep(row.id) ? pastTense(label) : label;
    const previous = entries.at(-1);
    // The same line reported twice in a row adds nothing.
    // A step on the person's computer is a real action, so doing it twice is shown and counted twice.
    if (!row.step && previous?.type === 'step' && previous.text === text && previous.state === state) continue;
    // The request summary is long; it opens under its line instead of trailing it.
    const detail = row.kind === 'command' || row.kind === 'test' ? '' : clean(row.detail, 120);
    entries.push({
      type: 'step', id: row.id, text, state, kind: row.kind, icon: told?.icon ?? row.icon,
      story: told ? { one: told.one, many: told.many } : undefined,
      // Web pages being read belong with the search that found them, not with project files.
      family: row.step && SORT[row.step] ? SORT[row.step]![0]
        : row.kind === 'read-source' || row.kind === 'open-source' ? 'research' : familyOf(row.kind),
      sort: row.step && SORT[row.step] ? row.step : undefined,
      detail: row.change ? `+${row.change.added} −${row.change.removed}`
        : row.exitCode ? `exit ${row.exitCode}`
          : detail && !text.toLowerCase().includes(detail.toLowerCase()) ? detail : undefined,
      change: row.change,
      evidence: evidenceFor(row),
    });
  }
  return tidy(entries).slice(-MAX_ENTRIES);
}
