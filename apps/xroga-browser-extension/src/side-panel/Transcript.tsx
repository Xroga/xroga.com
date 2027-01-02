// The transcript: the user's messages, answers as sanitised Markdown, notices. The replies of one run share one
// activity block. Under a user's message, on hover: its time, Copy, Edit and Restart from here. Under an answer,
// always: Copy and its time. Retry after an error. A new turn keeps the question in view; auto-scroll resumes only at
// the bottom, with a jump-to-latest arrow otherwise.
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { CircleAlert, CircleCheck, CirclePause, CircleStop } from 'lucide-react';
import type { RunStatus } from '@src/store/types';
import type { AttachmentRef, DisplayEntry, LiveReply, ToolRow } from '@src/ui/protocol';
import { runRows } from '@src/ui/protocol';
import { AttachmentChips } from './Composer';
import { t, useLanguage } from '@src/ui/i18n';
import type { MessageKey } from '@src/ui/i18n';
import en from '@src/ui/locales/en.json';
import { Markdown } from './Markdown';
import { Activity, elapsed, phaseOf } from './Activity';
import { PlanChecklist, latestPlan } from './PlanChecklist';
import { messageTime, messageTimeFull } from './message-time';
import { ArrowDownIcon, CheckIcon, CopyIcon, FileIcon, PencilIcon, RestartIcon } from '@src/ui/icons';
import { browserLeadStore, leadsCsv } from '@src/agent/leads';
import { useGrantedPermissions } from '@src/ui/optional-permissions';

export interface MessageActions {
  /** False while a run works: Edit, Restart and Retry wait for it. */
  idle: boolean;
  edit(entryId: string, text: string): void;
  /** Runs the conversation again from a user's message, as a new branch. */
  restart(entryId: string): void;
  retry(): void;
  /** Sends a message as the person, for a button that stands for one. */
  say?(text: string): void;
}

type AssistantEntry = Extract<DisplayEntry, { kind: 'assistant' }>;
type Opened = { messageId: string };
type RunItem = { kind: 'run'; id: string; replies: AssistantEntry[]; opened?: Opened; start: number; added?: Array<Extract<DisplayEntry, { kind: 'user' }>> };
type UserEntry = Extract<DisplayEntry, { kind: 'user' }>;
/** A request with no reply yet keeps what was added to it under itself. */
type Item = Exclude<DisplayEntry, AssistantEntry | UserEntry> | (UserEntry & { more?: UserEntry[] }) | RunItem;

/** A reply that is only invisible characters takes no room: each one left a blank line between the steps. */
const shows = (text: string) => text.replace(/[\s\u200B-\u200D\u2060\uFEFF]/g, '') !== '';

/** Something typed while the task ran, shown as part of it. */
function Added({ m }: { m: UserEntry }) {
  return (
    <p data-role="added" className="ml-auto mt-2 w-fit rounded-lg border border-nb-border px-3 py-1.5 text-xs">
      <span className="text-nb-muted">Added to this task: </span>
      {m.text || m.attachments?.map(a => a.name).join(', ')}
    </p>
  );
}

/** When the run that wrote a reply began; a reply stored without it, from when its model call began. */
function runStart(e: AssistantEntry): number {
  return e.runStartedAt ? Date.parse(e.runStartedAt) : Date.parse(e.at) - (e.durationMs ?? 0);
}

/**
 * Consecutive replies form one run: one activity block, then the answers. The page the loop read when the run began,
 * attached to the user's message before it, is the run's first step. A run's time starts when it began, or at the
 * message or reply above it when that came later (a message sent while it worked, a file saved between replies).
 * `floor` is the time of the last message or reply, where the next run's time starts at the latest.
 */
function group(entries: DisplayEntry[]): { items: Item[]; floor: number; opened?: Opened } {
  const items: Item[] = [];
  let opened: Opened | undefined;
  let floor = 0;
  for (const e of entries) {
    const last = items.at(-1);
    if (e.kind === 'assistant') {
      if (last?.kind === 'run') last.replies.push(e);
      else {
        items.push({
          kind: 'run',
          id: e.id,
          replies: [e],
          start: Math.max(floor, runStart(e)),
          ...(opened ? { opened } : {}),
        });
        opened = undefined;
      }
    } else {
      // Something typed while the task ran joins that task's block: one request, one plan, one timer.
      if (e.kind === 'user' && e.added) {
        const run = items.findLast(i => i.kind === 'run' || i.kind === 'user');
        if (run?.kind === 'run') {
          (run.added ??= []).push(e);
          // The replies after it belong to the same block, whatever notices came in between.
          items.splice(items.indexOf(run), 1);
          items.push(run);
          continue;
        }
        if (run?.kind === 'user') {
          items[items.indexOf(run)] = { ...run, more: [...(run.more ?? []), e] };
          continue;
        }
      }
      if (e.kind === 'user') opened = e.opened ? { messageId: e.id } : undefined;
      items.push(e);
    }
    if (e.kind === 'assistant' || e.kind === 'user') floor = Math.max(floor, Date.parse(e.at) || 0);
  }
  return { items, floor, opened };
}

/** In a long conversation the browser skips laying out and painting finished messages outside the view; they stay in the page, so find, copy and screen readers still reach them. */
const LONG_LIST = 40;
const OFFSCREEN = { contentVisibility: 'auto', containIntrinsicSize: 'auto 160px' } as const;

export type FinishKind = 'completed' | 'partial' | 'failed' | 'stopped' | 'paused';

const FINISH: Record<FinishKind, { label: MessageKey; icon: typeof CircleCheck; tone: string }> = {
  completed: { label: 'finish.completed', icon: CircleCheck, tone: 'text-emerald-700 dark:text-emerald-400' },
  partial: { label: 'finish.partial', icon: CircleCheck, tone: 'text-amber-700 dark:text-amber-300' },
  failed: { label: 'finish.failed', icon: CircleAlert, tone: 'text-red-700 dark:text-red-300' },
  stopped: { label: 'finish.stopped', icon: CircleStop, tone: 'text-nb-muted' },
  paused: { label: 'finish.paused', icon: CirclePause, tone: 'text-amber-700 dark:text-amber-300' },
};

/** How the run of a conversation stands once it no longer works. */
export function finishKind(status: RunStatus, outcome?: string): FinishKind | undefined {
  if (status === 'done') return outcome === 'partial' ? 'partial' : outcome === 'failed' ? 'failed' : 'completed';
  if (status === 'failed') return 'failed';
  if (status === 'stopped') return 'stopped';
  return status === 'interrupted' || status === 'capped' ? 'paused' : undefined;
}

/** How long the last request took, from the question to the last reply. */
function took(items: Item[]): string | undefined {
  const asked = items.findLast(i => i.kind === 'user');
  const run = items.findLast(i => i.kind === 'run');
  if (asked?.kind !== 'user' || run?.kind !== 'run') return undefined;
  const ms = Date.parse(run.replies.at(-1)!.at) - Date.parse(asked.at);
  return ms > 0 ? elapsed(ms) : undefined;
}

function FinishLine({ kind, time, at }: { kind: FinishKind; time?: string; at?: string }) {
  const { label, icon: Icon, tone } = FINISH[kind];
  return (
    <p className={`flex items-center gap-1.5 border-t border-nb-border pt-2 text-sm font-medium ${tone}`} data-role="finish" data-finish={kind}>
      <Icon size={16} aria-hidden="true" className="shrink-0" />
      <span>{t(label)}</span>
      {time ? <span className="text-xs font-normal tabular-nums text-nb-muted">{time}</span> : null}
      {at ? <Time at={at} /> : null}
    </p>
  );
}

export function Transcript({
  entries,
  streaming,
  live,
  finished,
  footer,
  actions,
}: {
  entries: DisplayEntry[];
  streaming: LiveReply | null;
  /** Set while the run works: when it began, and whether it waits for the user's answer. */
  live?: { startedAt?: string; waiting: boolean };
  /** Set once the run has stopped: how it ended, said in plain words under the answer. */
  finished?: FinishKind;
  footer?: ReactNode;
  actions?: MessageActions;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [atBottom, setAtBottom] = useState(true);
  const lastUser = [...entries].reverse().find(e => e.kind === 'user')?.id;

  // A new question scrolls to the bottom, so it is in view while the answer streams.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lastUser]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && atBottom) el.scrollTop = el.scrollHeight;
  });

  const { items, floor, opened } = group(entries);
  const lastItem = items.at(-1);
  const pending = streaming && !entries.some(e => e.id === streaming.id) ? streaming : null;
  // The working run's block is the last one; before its first reply, its status line stands alone.
  const working = !!live || !!pending;
  const liveRun = working && lastItem?.kind === 'run' ? lastItem : undefined;
  const startingRows = runRows([], opened);
  // Every block after the last user message belongs to the working run, also one a saved file split off: none of them
  // shows its answer's line until the run stops.
  const settledBefore = working ? items.findLastIndex(i => i.kind === 'user') + 1 : items.length;
  return (
    <div className="relative min-h-0 flex-1">
      <div
        ref={scroller}
        className="h-full overflow-y-auto p-4"
        onScroll={e => {
          const el = e.currentTarget;
          setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 40);
        }}>
        <ol className="flex flex-col gap-6" aria-label={t('panel.transcript')} data-role="transcript">
          {items.map((item, i) => (
            <li key={item.id} style={items.length > LONG_LIST && i < settledBefore ? OFFSCREEN : undefined}>
              <ItemView
                earlier={i < items.findLastIndex(x => x.kind === 'run')}
                item={item}
                streaming={streaming}
                live={item === liveRun ? { waiting: !!live?.waiting } : undefined}
                settled={i < settledBefore}
                actions={actions}
                retry={item === lastItem && item.kind === 'notice' && item.tone === 'error'}
              />
            </li>
          ))}
          {working && !liveRun ? (
            <li className="text-sm">
              <Activity
                rows={startingRows}
                phase={phaseOf(startingRows, !!live?.waiting, !!pending?.text.trim(), !!pending)}
                start={Math.max(floor, live?.startedAt ? Date.parse(live.startedAt) : 0) || Date.now()}
              />
            </li>
          ) : null}
          {finished && !working && lastItem && lastItem.kind !== 'user' ? (
            <li>
              <FinishLine kind={finished} time={took(items)} at={items.findLast(item => item.kind === 'run')?.replies.at(-1)?.at} />
            </li>
          ) : null}
          {pending && shows(pending.text) ? (
            <li>
              <div className="nb-answer">
                <Markdown text={pending.text} />
              </div>
            </li>
          ) : null}
        </ol>
        {footer}
      </div>
      {!atBottom ? (
        <button
          type="button"
          aria-label={t('panel.jumpToLatest')}
          title={t('panel.jumpToLatest')}
          className="absolute bottom-3 left-1/2 flex size-8 -translate-x-1/2 items-center justify-center rounded-full border border-nb-border bg-nb-bg text-nb-muted shadow-pop transition-colors hover:bg-nb-surface hover:text-nb-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-nb-accent"
          onClick={() => {
            const el = scroller.current;
            if (el) el.scrollTop = el.scrollHeight;
          }}>
          <ArrowDownIcon size={16} />
        </button>
      ) : null}
    </div>
  );
}

const action =
  'rounded-md px-1.5 py-0.5 text-[11px] text-nb-muted transition-colors hover:bg-nb-surface hover:text-nb-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-nb-accent';
const iconAction =
  'flex size-6 items-center justify-center rounded-md text-nb-muted transition-colors hover:bg-nb-surface hover:text-nb-fg focus-visible:outline focus-visible:outline-2 focus-visible:outline-nb-accent';

/** A date and time, with the time zone in the tooltip. */
function Time({ at }: { at: string }) {
  const language = useLanguage();
  const ms = Date.parse(at);
  if (!ms) return null;
  return (
    <time dateTime={at} title={messageTimeFull(ms, language)} className="px-1 text-xs text-nb-muted">
      {messageTime(ms, language)}
    </time>
  );
}

/** Copy as an icon, with a check for a moment once copied. */
function CopyButton({ text }: { text: string }) {
  // When it last copied, so a second copy shows the check for its own 1.5 s.
  const [copiedAt, setCopiedAt] = useState(0);
  const copied = copiedAt > 0;
  useEffect(() => {
    if (!copiedAt) return;
    const timer = setTimeout(() => setCopiedAt(0), 1500);
    return () => clearTimeout(timer);
  }, [copiedAt]);
  const label = copied ? t('msg.copied') : t('msg.copy');
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={iconAction}
      onClick={() =>
        void navigator.clipboard
          ?.writeText(text)
          .then(() => setCopiedAt(Date.now()))
          .catch(() => undefined)
      }>
      {copied ? <CheckIcon size={14} /> : <CopyIcon size={14} />}
    </button>
  );
}

function ItemView({
  earlier,
  item,
  streaming,
  live,
  settled,
  actions,
  retry,
}: {
  /** A later command has its own block. */
  earlier: boolean;
  item: Item;
  streaming: LiveReply | null;
  live?: { waiting: boolean };
  /** The run this block belongs to has stopped. */
  settled: boolean;
  actions?: MessageActions;
  retry: boolean;
}) {
  if (item.kind === 'user')
    return (
      <>
      <UserMessage
        id={item.id}
        text={item.text}
        attachments={item.attachments}
        quotes={item.quotes}
        at={item.at}
        actions={actions}
      />
      {item.more?.map(m => <Added key={m.id} m={m} />)}
      </>
    );
  if (item.kind === 'notice') {
    const tone =
      item.tone === 'error'
        ? 'text-red-700 dark:text-red-300'
        : item.tone === 'warn'
          ? 'text-amber-700 dark:text-amber-300'
          : 'text-nb-muted';
    return (
      <p className={`text-xs ${tone}`}>
        {noticeText(item.text)}
        {retry && actions?.idle ? (
          <button type="button" className={`${action} ml-2 underline`} onClick={() => actions.retry()}>
            {t('msg.retry')}
          </button>
        ) : null}
      </p>
    );
  }
  if (item.kind === 'download') return <SavedFile name={item.name} downloadId={item.downloadId} bytes={item.bytes} />;
  if (item.kind === 'lead-file') return <LeadFile name={item.name} ids={item.ids} actions={actions} />;
  return <RunView item={item} earlier={earlier} streaming={streaming} live={live} settled={settled} />;
}

/**
 * A notice is stored in English, as the worker wrote it; one that has a `notice.*` string in the catalogue is shown in
 * the panel's language.
 */
function noticeText(text: string): string {
  const key = NOTICE_KEYS.find(k => en[k] === text);
  return key ? t(key) : text;
}

const NOTICE_KEYS = (Object.keys(en) as MessageKey[]).filter(k => k.startsWith('notice.'));

/**
 * A file the agent saved: its name, Open and Show in folder. The two buttons need Chrome's downloads permissions; while
 * either is not allowed they are not shown, and they never ask for it.
 */
function SavedFile({ name, downloadId, bytes }: { name: string; downloadId: number; bytes: number }) {
  const granted = useGrantedPermissions();
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-nb-border bg-nb-bg px-2.5 py-1.5 text-xs shadow-sm">
      <FileIcon size={14} className="text-nb-link" />
      <span>{t('download.saved', { name })}</span>
      <span className="text-nb-muted">{bytes.toLocaleString()} B</span>
      {granted?.['downloads.open'] && granted.downloads ? (
        <>
          <button type="button" className={action} onClick={() => void chrome.downloads.open(downloadId)}>
            {t('download.open')}
          </button>
          <button type="button" className={action} onClick={() => chrome.downloads.show(downloadId)}>
            {t('download.show')}
          </button>
        </>
      ) : null}
    </div>
  );
}

/** The delivered lead list: open it as a new Google Sheet in the person's own account, or download it. Nothing is written or saved before they click. */
function LeadFile({ name, ids, actions }: { name: string; ids: string[]; actions?: MessageActions }) {
  const [asked, setAsked] = useState(false);
  const download = async () => {
    const book = await browserLeadStore.get();
    const rows = ids.flatMap(id => book.filter(l => l.id === id));
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\ufeff', leadsCsv(rows)], { type: 'text/csv' }));
    link.download = name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  };
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-nb-border bg-nb-bg px-2.5 py-1.5 text-xs shadow-sm">
      <FileIcon size={14} className="text-nb-link" />
      <span>{t('leadFile.title', { count: String(ids.length) })}</span>
      {actions?.say ? (
        <button
          type="button"
          className={action}
          disabled={!actions.idle || asked}
          onClick={() => {
            setAsked(true);
            actions.say!(t('leadFile.ask'));
          }}>
          {t('leadFile.sheet')}
        </button>
      ) : null}
      <button type="button" className={action} onClick={() => void download()}>
        {t('leadFile.download')}
      </button>
    </div>
  );
}

function UserMessage({
  id,
  text,
  attachments,
  quotes,
  at,
  actions,
}: {
  id: string;
  text: string;
  attachments?: AttachmentRef[];
  quotes?: Array<{ text: string; url: string; title: string }>;
  at: string;
  actions?: MessageActions;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(text);
  if (editing) {
    return (
      <form
        className="ml-8 flex flex-col gap-1"
        onSubmit={e => {
          e.preventDefault();
          setEditing(false);
          if (value.trim() && value !== text) actions?.edit(id, value);
        }}>
        <textarea
          aria-label={t('msg.edit')}
          value={value}
          onChange={e => setValue(e.target.value)}
          rows={3}
          className="rounded-2xl border border-nb-border bg-nb-bg px-3.5 py-2 text-[15px] focus:border-nb-accent focus:outline-none focus:ring-2 focus:ring-nb-accent/25"
        />
        <div className="flex justify-end gap-1">
          <button type="button" className={action} onClick={() => setEditing(false)}>
            {t('common.cancel')}
          </button>
          <button type="submit" className={`${action} font-medium`}>
            {t('composer.send')}
          </button>
        </div>
      </form>
    );
  }
  return (
    <div className="group relative ml-8 flex flex-col items-end">
      <div
        className="flex max-w-full flex-col gap-1 whitespace-pre-wrap break-words rounded-2xl bg-nb-surface px-3.5 py-2 text-[15px] leading-normal"
        data-role="user">
        {(quotes ?? []).map((q, i) => (
          <blockquote key={i} className="border-l-2 border-nb-sky pl-2 text-xs">
            <span className="line-clamp-3 italic">“{q.text}”</span>
            <span className="block truncate text-nb-muted">{q.title || q.url}</span>
          </blockquote>
        ))}
        {text}
        <AttachmentChips files={(attachments ?? []).map(ref => ({ ref }))} />
      </div>
      {/* When the command was given, always in view; in the gap below it, its buttons on hover or while one has focus,
          which stay in place for the keyboard. */}
      <div className="mt-0.5">
        <Time at={at} />
      </div>
      <div className="absolute right-0 top-full z-10 flex items-center gap-0.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
        <CopyButton text={text} />
        {actions?.idle ? (
          <>
            <button
              type="button"
              aria-label={t('msg.edit')}
              title={t('msg.edit')}
              className={iconAction}
              onClick={() => {
                setValue(text);
                setEditing(true);
              }}>
              <PencilIcon size={14} />
            </button>
            <button
              type="button"
              aria-label={t('msg.restart')}
              title={t('msg.restart')}
              className={iconAction}
              onClick={() => actions.restart(id)}>
              <RestartIcon size={14} />
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}

function RunView({
  earlier,
  item,
  streaming,
  live,
  settled,
}: {
  earlier: boolean;
  item: RunItem;
  streaming: LiveReply | null;
  live?: { waiting: boolean };
  settled: boolean;
}) {
  const { replies, opened, start } = item;
  const allTools = replies.flatMap(r => r.tools);
  const plan = latestPlan(allTools);
  const rows: ToolRow[] = runRows(
    allTools.filter(r => r.tool !== 'plan'),
    opened,
  );
  const last = replies.at(-1)!;
  const answer = replies
    .map(r => r.text)
    .filter(Boolean)
    .join('\n\n');
  const activeText = Boolean(streaming?.text.trim());
  const ended = last.ran ? finishKind(last.ran.status, last.ran.outcome) : undefined;
  return (
    <div className="flex flex-col gap-2 text-sm" data-role="assistant">
      <div className="-mb-1" data-role="started">
        <Time at={new Date(start).toISOString()} />
      </div>
      {/* As in the Workspace: one thinking line on top (held in view while working) that opens to every step, then the updates; the plan sits above them. */}
      {plan ? <PlanChecklist plan={plan} live={!!live} /> : null}
      {item.added?.map(m => <Added key={m.id} m={m} />)}
      <div className={live ? 'sticky -top-4 z-10 bg-nb-bg py-1' : undefined}>
        <Activity
          rows={rows}
          phase={live ? phaseOf(rows, live.waiting, activeText, !!streaming) : undefined}
          start={start}
          end={Date.parse(last.at)}
          thought={live ? streaming?.thought : undefined}
          next={live ? streaming?.next : undefined}
        />
      </div>
      {replies.map(r => {
        const text = streaming?.id === r.id ? streaming.text : r.text;
        return (
          <Fragment key={r.id}>
            {shows(text) ? (
              <div className="nb-answer">
                <Markdown text={text} />
              </div>
            ) : null}
          </Fragment>
        );
      })}
      {/* Model, tokens and cost stay in the conversation's record and are not shown for now. */}
      {settled && streaming?.id !== last.id ? (
        <div className="-ml-1 flex items-center gap-0.5">
          {answer ? <CopyButton text={answer} /> : null}
          <Time at={last.at} />
          {/* An older command says how it ended here; the latest one has its own line below. */}
          {earlier && ended ? <span className={`px-1 text-xs ${FINISH[ended].tone}`}>{t(FINISH[ended].label)}</span> : null}
        </div>
      ) : null}
    </div>
  );
}
