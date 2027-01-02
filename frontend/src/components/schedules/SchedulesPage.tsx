'use client';

/**
 * Every scheduled task of the signed-in person in one place. A task is made by saying it in words, here or in the Workspace chat
 * (with or without /schedule): both go to the same server path and the same scheduler. This page shows and controls what is
 * saved there, and what each run brought back.
 */
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AlertTriangle, ArrowUp, Bell, CalendarDays, ChevronLeft, ChevronRight, Clock, Copy, Download, FileText, Globe, ListChecks, Loader2, MessageSquare, Newspaper, Pause, Pencil, Play, Plug, Plus, Search, SkipForward, Trash2, X, Zap } from 'lucide-react';
import { useWorkspaceIdentity } from '@/components/layout/WorkspaceIdentityContext';
import { apiFetch } from '@/lib/api';
import { byDay, changesFrom, clock, comingUp, dayKey, dayLabel, excerpt, formFor, matches, moment, monthGrid, needsAttention, reportsOf, timesAreValid, type Filter, type Report, type Run, type Task, type TimeForm } from './model';
import { ConnectedApps } from './ConnectedApps';
import { Guide } from './Guide';
import styles from './schedules.module.css';

const BASE = '/api/phase1/scheduled-tasks';
const EXAMPLES = [
  { label: 'Friday report', icon: FileText, text: 'Research the newest AI agent tools and give me a report on Friday at 9 AM' },
  { label: 'Daily news', icon: Newspaper, text: 'Every morning at 9, give me a short briefing on the news in my industry' },
  { label: 'Site check', icon: Globe, text: 'Every Monday at 9 AM, check that example.com opens and tell me how fast it is' },
  { label: 'Reminder', icon: Bell, text: 'Remind me on Friday at 5 pm to send the invoices' },
];
const WEEK = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const STATUS_WORDS: Record<Task['status'], string> = { active: 'On', running: 'Running', paused: 'Paused', finished: 'Done' };

const messageOf = (error: unknown, fallback: string) => error instanceof Error && error.message ? error.message : fallback;

/** One picture for what a schedule mostly does. */
function kindOf(task: Task) {
  if (task.does.length || task.kinds.includes('app')) return { Icon: Plug, tone: 'violet' };
  if (task.kinds.includes('search')) return { Icon: Search, tone: 'blue' };
  if (task.kinds.includes('page')) return { Icon: Globe, tone: 'green' };
  if (task.kinds.includes('remind')) return { Icon: Bell, tone: 'amber' };
  return { Icon: Clock, tone: 'blue' };
}

export function SchedulesPage() {
  const identity = useWorkspaceIdentity();
  const signedIn = identity.status === 'authenticated';
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [problem, setProblem] = useState('');
  const [view, setView] = useState<'list' | 'reports' | 'calendar'>('list');
  const [filter, setFilter] = useState<Filter>('all');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [said, setSaid] = useState<Array<{ me: string; reply: string }>>([]);
  const [openRun, setOpenRun] = useState('');
  const latest = useRef(0);
  const closeReport = useCallback(() => setOpenRun(''), []);

  const load = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const result = await apiFetch<{ tasks: Task[] }>(BASE);
      // A slower, older answer never replaces a newer one.
      if (mine === latest.current) { setTasks(result.tasks); setProblem(''); }
    } catch (error) {
      if (mine === latest.current) setProblem(messageOf(error, 'Your schedules could not be loaded.'));
    }
  }, []);

  // A notification links straight to its report.
  useEffect(() => {
    const report = new URLSearchParams(window.location.search).get('report');
    if (report) { setView('reports'); setOpenRun(report); }
  }, []);

  useEffect(() => {
    if (!signedIn) return;
    void load();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void load(); }, 20_000);
    return () => window.clearInterval(timer);
  }, [signedIn, load]);

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    const message = draft.trim().replace(/^\/schedule\b\s*/i, '');
    if (!message || sending) return;
    setSending(true);
    try {
      const result = await apiFetch<{ reply: string }>(`${BASE}/chat`, { method: 'POST', body: JSON.stringify({
        message, history: said.slice(-6).flatMap((turn) => [`Person: ${turn.me}`, `Xroga: ${turn.reply}`]),
        reader: { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone } }) });
      setSaid((turns) => [...turns, { me: message, reply: result.reply }]);
      setDraft('');
      setView('list');
      await load();
    } catch (error) {
      setSaid((turns) => [...turns, { me: message, reply: messageOf(error, 'That did not go through. Check the list below before sending it again.') }]);
    } finally { setSending(false); }
  };

  const all = tasks ?? [];
  const shown = all.filter((task) => matches(task, filter));
  const count = (which: Filter) => all.filter((task) => matches(task, which)).length;
  const reports = reportsOf(all);
  const opened = reports.find((one) => one.run.id === openRun);
  const last = said.at(-1);

  return (
    <main className={styles.page}>
      <header className={styles.hero}>
        <h1>Schedules</h1>
        <p>Say it once. It happens on time.</p>
        <Link href="/workspace" className={styles.link}><MessageSquare size={14} aria-hidden />Workspace chat</Link>
      </header>

      <form className={styles.composer} onSubmit={submit}>
        <label htmlFor="schedule-prompt" className={styles.srOnly}>What should Xroga do, and when?</label>
        <textarea id="schedule-prompt" rows={1} value={draft} disabled={!signedIn} onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) void submit(event); }}
          placeholder="What should happen, and when?" />
        <button type="submit" className={styles.send} aria-label="Schedule it" title="Schedule it" disabled={!signedIn || sending || !draft.trim()}>
          {sending ? <Loader2 size={18} className={styles.spin} aria-hidden /> : <ArrowUp size={18} aria-hidden />}
        </button>
      </form>

      {signedIn && (
        <div className={styles.quick}>
          <div className={styles.chips}>
            {EXAMPLES.map(({ label, icon: Icon, text }) => <button type="button" key={label} title={text} onClick={() => setDraft(text)}><Icon size={13} aria-hidden />{label}</button>)}
          </div>
          <ConnectedApps />
        </div>
      )}

      {!signedIn && <p className={styles.notice}><Link href="/auth/login?next=%2Fschedules">Sign in</Link> to schedule things.</p>}
      <div aria-live="polite">
        {last && (
          <div className={styles.reply}>
            <button type="button" className={styles.close} aria-label="Hide answer" onClick={() => setSaid([])}><X size={14} /></button>
            <p className={styles.me}>{last.me}</p>
            <Markdown text={last.reply} />
          </div>
        )}
      </div>

      <Guide pick={(text) => { setDraft(text); document.getElementById('schedule-prompt')?.focus(); }} canPick={signedIn} />

      {signedIn && (
        <>
          <nav className={styles.tabs} aria-label="Views">
            {([['list', 'Tasks', ListChecks, all.length], ['reports', 'Reports', FileText, reports.length], ['calendar', 'Calendar', CalendarDays, 0]] as const).map(([id, label, Icon, number]) => (
              <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}><Icon size={15} aria-hidden />{label}{number > 0 && <small>{number}</small>}</button>
            ))}
          </nav>
          {problem && <p className={styles.error} role="alert">{problem} <button type="button" onClick={() => void load()}>Try again</button></p>}
          {!tasks && !problem && <p className={styles.muted}><Loader2 size={14} className={styles.spin} aria-hidden /> Loading…</p>}
          {tasks && !tasks.length && (
            <div className={styles.empty}><CalendarDays size={28} aria-hidden /><strong>Nothing scheduled yet</strong><span>Type above, or tap an example.</span></div>
          )}

          {!!tasks?.length && view === 'list' && (
            <>
              {(count('paused') > 0 || count('attention') > 0 || count('finished') > 0 || filter !== 'all') && (
                <div className={styles.filters}>
                  {([['all', 'All'], ['active', 'On'], ['paused', 'Paused'], ['attention', 'Failed'], ['finished', 'Done']] as const).map(([id, label]) => (
                    (id === 'all' || count(id) > 0 || filter === id) && <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label} {count(id)}</button>
                  ))}
                </div>
              )}
              <ul className={styles.cards}>{shown.map((task) => <TaskCard key={task.id} task={task} reload={load} open={(run) => setOpenRun(run)} />)}</ul>
              {!shown.length && <p className={styles.muted}>None here.</p>}
            </>
          )}
          {!!tasks?.length && view === 'reports' && <Reports tasks={tasks} reports={reports} open={setOpenRun} />}
          {!!tasks?.length && view === 'calendar' && <Calendar tasks={tasks} />}
        </>
      )}
      {opened && <ReportView report={opened} close={closeReport} />}
    </main>
  );
}

function Markdown({ text }: { text: string }) {
  return (
    <div className={styles.prose}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer">{children}</a> }}>{text}</ReactMarkdown>
    </div>
  );
}

function TaskCard({ task, reload, open }: { task: Task; reload: () => Promise<void>; open: (runId: string) => void }) {
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  const [panel, setPanel] = useState<'' | 'edit' | 'delete' | 'run'>('');
  const toggle = (which: 'edit' | 'delete' | 'run') => { setProblem(''); setPanel((now) => (now === which ? '' : which)); };

  const act = async (what: string, work: () => Promise<unknown>) => {
    setBusy(what); setProblem('');
    try { await work(); setPanel(''); }
    catch (error) { setProblem(messageOf(error, 'That did not go through.')); }
    finally { setBusy(''); await reload(); }
  };
  const path = `${BASE}/${task.id}`;
  const patch = (body: Record<string, unknown>) => apiFetch(path, { method: 'PATCH', body: JSON.stringify(body) });
  const runNow = () => act('run', () => apiFetch(`${path}/run`, { method: 'POST' }));
  const report = task.runs.find((run) => run.status !== 'running' && run.status !== 'quiet' && run.answer);
  const failed = needsAttention(task);
  const running = busy === 'run' || task.status === 'running';
  const { Icon, tone } = kindOf(task);

  return (
    <li className={styles.card} data-status={task.status}>
      <div className={styles.cardHead}>
        <span className={styles.tile} data-tone={tone}><Icon size={17} aria-hidden /></span>
        <h2 title={task.task}>{task.name}</h2>
        <span className={styles.pill} data-status={running ? 'running' : failed ? 'attention' : task.status}>{running ? 'Running' : failed ? 'Failed' : STATUS_WORDS[task.status]}</span>
      </div>
      <p className={styles.when} title={task.timezone}><Clock size={13} aria-hidden />{task.when}{task.instant && <><Zap size={12} aria-hidden />instant</>}</p>
      <p className={styles.next}>
        {task.nextRunAt && task.status !== 'paused' ? <>Next <b>{moment(task.nextRunAt)}</b></> : task.status === 'paused' ? 'Paused' : 'Finished'}
      </p>
      {task.condition && <p className={styles.muted}>Only when {task.condition}</p>}
      {task.does.map((one) => <p key={one} className={styles.does}><Plug size={12} aria-hidden />{one}</p>)}

      {report && (
        <button type="button" className={styles.report} onClick={() => open(report.id)}>
          {report.status === 'failed' ? <AlertTriangle size={14} aria-hidden /> : <FileText size={14} aria-hidden />}
          <span>{excerpt(report.answer!)}</span>
          <ChevronRight size={14} aria-hidden />
        </button>
      )}

      <div className={styles.actions}>
        <button type="button" className={styles.run} disabled={!!busy || running} onClick={() => (task.does.length ? toggle('run') : void runNow())}>
          {running ? <Loader2 size={13} className={styles.spin} aria-hidden /> : <Play size={13} aria-hidden />}Run now
        </button>
        <span className={styles.spacer} />
        {task.status !== 'finished' && (task.status === 'paused'
          ? <IconButton label="Resume" disabled={!!busy} onClick={() => void act('resume', () => patch({ paused: false }))}><Play size={15} /></IconButton>
          : <IconButton label="Pause" disabled={!!busy} onClick={() => void act('pause', () => patch({ paused: true }))}><Pause size={15} /></IconButton>)}
        {task.status !== 'finished' && task.status !== 'paused' && task.repeat.kind !== 'once' && (
          <IconButton label="Skip the next run" disabled={!!busy} onClick={() => void act('skip', () => patch({ skip: true }))}><SkipForward size={15} /></IconButton>
        )}
        <IconButton label="Change" disabled={!!busy} expanded={panel === 'edit'} onClick={() => toggle('edit')}><Pencil size={15} /></IconButton>
        <IconButton label="Delete" danger disabled={!!busy} expanded={panel === 'delete'} onClick={() => toggle('delete')}><Trash2 size={15} /></IconButton>
      </div>

      {problem && <p className={styles.error} role="alert">{problem}</p>}
      {panel === 'run' && (
        <div className={styles.confirm}>
          <span>This really does: {task.does.join('; ')}</span>
          <button type="button" className={styles.primary} disabled={!!busy} onClick={() => void runNow()}>Yes, run it</button>
          <button type="button" onClick={() => setPanel('')}>Not now</button>
        </div>
      )}
      {panel === 'delete' && (
        <div className={styles.confirm}>
          <span>Delete it and its reports for good?</span>
          <button type="button" className={styles.danger} disabled={!!busy} onClick={() => void act('delete', () => apiFetch(path, { method: 'DELETE' }))}>Delete for good</button>
          <button type="button" onClick={() => setPanel('')}>Keep it</button>
        </div>
      )}
      {panel === 'edit' && <EditForm task={task} busy={!!busy} save={(changes) => void act('save', () => patch(changes))} close={() => setPanel('')} />}
    </li>
  );
}

function IconButton({ label, danger, disabled, expanded, onClick, children }: { label: string; danger?: boolean; disabled?: boolean; expanded?: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" className={`${styles.icon} ${danger ? styles.danger : ''}`} aria-label={label} title={label} aria-expanded={expanded} disabled={disabled} onClick={onClick}>{children}</button>;
}

function EditForm({ task, busy, save, close }: { task: Task; busy: boolean; save: (changes: Record<string, unknown>) => void; close: () => void }) {
  const [form, setForm] = useState<TimeForm>(() => formFor(task));
  const set = (change: Partial<TimeForm>) => setForm((now) => ({ ...now, ...change }));
  const number = (value: string, least = 1) => Math.max(least, Math.floor(Number(value)) || least);
  const ready = form.name.trim().length >= 3 && (form.kind === 'once' ? !!form.local : form.kind === 'every' ? form.every >= 1 && (!form.from || !form.to || form.from < form.to) : !!form.time && timesAreValid(form.also));
  const days = (
    <fieldset><legend>Days (none means every day)</legend>
      {[1, 2, 3, 4, 5, 6, 0].map((day) => <button type="button" key={day} aria-pressed={form.days.includes(day)}
        onClick={() => set({ days: form.days.includes(day) ? form.days.filter((one) => one !== day) : [...form.days, day] })}>{WEEK[day]}</button>)}
    </fieldset>
  );
  return (
    <form className={styles.edit} onSubmit={(event) => {
      event.preventDefault();
      const changes = changesFrom(task, form);
      if (!Object.keys(changes).length) close();
      // The task keeps its own time zone: the times typed here are read in it.
      else save(changes);
    }}>
      <label>Name<input value={form.name} maxLength={80} onChange={(event) => set({ name: event.target.value })} /></label>
      <label>Runs<select value={form.kind} onChange={(event) => set({ kind: event.target.value as TimeForm['kind'] })}>
        <option value="daily">Daily or weekly</option><option value="monthly">Monthly or yearly</option><option value="every">Every so often</option><option value="once">Once</option>
      </select></label>
      {form.kind === 'monthly' && (
        <>
          <label>On<select value={form.date} onChange={(event) => set({ date: Number(event.target.value) })}>
            {Array.from({ length: 31 }, (_, index) => <option key={index + 1} value={index + 1}>Day {index + 1}</option>)}
            <option value={-1}>The last day</option><option value={0}>A weekday of the month</option>
          </select></label>
          {form.date === 0 && (
            <>
              <label>Which<select value={form.nth} onChange={(event) => set({ nth: Number(event.target.value) })}>
                <option value={1}>First</option><option value={2}>Second</option><option value={3}>Third</option><option value={4}>Fourth</option><option value={5}>Fifth</option><option value={-1}>Last</option>
              </select></label>
              <label>Weekday<select value={form.weekday} onChange={(event) => set({ weekday: Number(event.target.value) })}>
                {[1, 2, 3, 4, 5, 6, 0].map((day) => <option key={day} value={day}>{WEEK[day]}</option>)}
              </select></label>
            </>
          )}
          <label>Every … months (12 is yearly)<input type="number" min={1} max={120} value={form.everyMonths} onChange={(event) => set({ everyMonths: number(event.target.value) })} /></label>
        </>
      )}
      {(form.kind === 'daily' || form.kind === 'monthly') && (
        <>
          <label>At<input type="time" value={form.time} onChange={(event) => set({ time: event.target.value })} /></label>
          <label>Also at<input value={form.also} placeholder="13:00, 18:00" onChange={(event) => set({ also: event.target.value })} /></label>
        </>
      )}
      {form.kind === 'daily' && <>{days}<label>Every … weeks<input type="number" min={1} max={52} value={form.everyWeeks} onChange={(event) => set({ everyWeeks: number(event.target.value) })} /></label></>}
      {form.kind === 'every' && (
        <>
          <label>Every<input type="number" min={1} value={form.every} onChange={(event) => set({ every: number(event.target.value) })} /></label>
          <label>Unit<select value={form.unit} onChange={(event) => set({ unit: event.target.value as TimeForm['unit'] })}>
            <option value="minutes">minutes</option><option value="hours">hours</option><option value="days">days</option>
          </select></label>
          <label>Only from<input type="time" value={form.from} onChange={(event) => set({ from: event.target.value })} /></label>
          <label>Until<input type="time" value={form.to} onChange={(event) => set({ to: event.target.value })} /></label>
          {days}
        </>
      )}
      {form.kind === 'once' ? <label>On<input type="datetime-local" value={form.local} onChange={(event) => set({ local: event.target.value })} /></label> : (
        <>
          <label>Starts<input type="date" value={form.start} onChange={(event) => set({ start: event.target.value })} /></label>
          <label>Ends<input type="date" value={form.until} min={form.start || undefined} onChange={(event) => set({ until: event.target.value })} /></label>
          <label>Stop after (runs)<input type="number" min={1} value={form.left} placeholder="never" onChange={(event) => set({ left: event.target.value })} /></label>
        </>
      )}
      <p className={styles.muted}>Times are in {task.timezone}.</p>
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={busy || !ready}>Save</button>
        <button type="button" onClick={close}>Cancel</button>
      </div>
    </form>
  );
}

const resultWords = (status: Run['status']) => (status === 'failed' ? 'Failed' : 'Ready');

function Reports({ tasks, reports, open }: { tasks: Task[]; reports: Report[]; open: (runId: string) => void }) {
  const next = comingUp(tasks).slice(0, 4);
  return (
    <div className={styles.reports}>
      {!!next.length && (
        <section>
          <h3>Coming up</h3>
          <ul className={styles.coming}>{next.map((task) => <li key={task.id}><b>{moment(task.nextRunAt!)}</b><span>{task.name}</span></li>)}</ul>
        </section>
      )}
      <section>
        <h3>Ready</h3>
        {reports.length
          ? <ul className={styles.cards}>{reports.slice(0, 60).map(({ run, task }) => (
              <li key={run.id}>
                <button type="button" className={styles.reportCard} onClick={() => open(run.id)}>
                  <span className={styles.cardHead}><strong>{task.name}</strong><span className={styles.pill} data-status={run.status === 'failed' ? 'attention' : 'active'}>{resultWords(run.status)}</span></span>
                  <small>{moment(run.at)}</small>
                  <span className={styles.excerpt}>{excerpt(run.answer!)}</span>
                </button>
              </li>
            ))}</ul>
          : <div className={styles.empty}><FileText size={28} aria-hidden /><strong>No reports yet</strong><span>They appear here by themselves at their time.</span></div>}
      </section>
    </div>
  );
}

function ReportView({ report: { run, task }, close }: { report: Report; close: () => void }) {
  const [copied, setCopied] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    button.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);
  const download = () => {
    const url = URL.createObjectURL(new Blob([`# ${task.name}\n\n${moment(run.at)}\n\n${run.answer}\n`], { type: 'text/markdown' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${task.name.replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 60) || 'report'}-${dayKey(new Date(run.at))}.md`;
    link.click();
    URL.revokeObjectURL(url);
  };
  // Drawn on the body, above the sidebar and the phone header.
  return createPortal(
    <div className={styles.overlay} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
      <section className={styles.sheet} role="dialog" aria-modal="true" aria-label={task.name}>
        <header>
          <div><h2>{task.name}</h2><small className={styles.muted}>{moment(run.at)} · {resultWords(run.status)}</small></div>
          <IconButton label="Copy" onClick={() => { void navigator.clipboard?.writeText(run.answer ?? '').then(() => setCopied(true), () => setCopied(false)); }}><Copy size={15} /></IconButton>
          <IconButton label="Download" onClick={download}><Download size={15} /></IconButton>
          <button ref={button} type="button" className={styles.icon} aria-label="Close" title="Close" onClick={close}><X size={16} /></button>
        </header>
        {copied && <p className={styles.muted} role="status">Copied.</p>}
        <Markdown text={run.answer ?? ''} />
      </section>
    </div>,
    document.body,
  );
}

function Calendar({ tasks }: { tasks: Task[] }) {
  const today = new Date();
  const [offset, setOffset] = useState(0);
  const [picked, setPicked] = useState(dayKey(today));
  const first = new Date(today.getFullYear(), today.getMonth() + offset, 1);
  const days = byDay(tasks);
  const chosen = days.get(picked) ?? [];
  const chosenDate = new Date(`${picked}T12:00:00`);
  return (
    <section className={styles.calendar} aria-label="Coming runs">
      <div className={styles.calHead}>
        <button type="button" aria-label="Previous month" disabled={offset <= 0} onClick={() => setOffset(offset - 1)}><ChevronLeft size={16} /></button>
        <strong>{first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</strong>
        <button type="button" aria-label="Next month" disabled={offset >= 1} onClick={() => setOffset(offset + 1)}><ChevronRight size={16} /></button>
      </div>
      <div className={styles.grid}>
        {[1, 2, 3, 4, 5, 6, 0].map((day) => <span key={day} className={styles.weekday}>{WEEK[day]}</span>)}
        {monthGrid(first.getFullYear(), first.getMonth()).map((date) => {
          const key = dayKey(date), runs = days.get(key) ?? [];
          return (
            <button type="button" key={key} className={styles.day} aria-pressed={picked === key} data-outside={date.getMonth() !== first.getMonth()} data-today={key === dayKey(today)}
              aria-label={`${date.toDateString()}, ${runs.length} runs`} onClick={() => setPicked(key)}>
              <span>{date.getDate()}</span>
              {runs.slice(0, 2).map((one, index) => <em key={`${one.task.id}-${index}`}>{one.task.name}</em>)}
              {runs.length > 2 && <em>+{runs.length - 2} more</em>}
              {runs.length > 0 && <i aria-hidden />}
            </button>
          );
        })}
      </div>
      <h3>{dayLabel(chosenDate)}</h3>
      {chosen.length
        ? <ul className={styles.coming}>{chosen.map((one, index) => <li key={`${one.task.id}-${index}`}><b>{clock(one.at)}</b><span>{one.task.name}</span></li>)}</ul>
        : <p className={styles.muted}><Plus size={13} aria-hidden /> Nothing on this day.</p>}
    </section>
  );
}
