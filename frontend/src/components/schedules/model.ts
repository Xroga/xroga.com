/** What the Schedules page shows and the small calculations behind it. The server decides every time a task runs. */

interface Limits { start?: string; until?: string; left?: number }
export type Repeat =
  | ({ kind: 'every'; minutes: number; days?: number[]; from?: string; to?: string } & Limits)
  | ({ kind: 'daily'; time: string; also?: string[]; days?: number[]; everyWeeks?: number } & Limits)
  | ({ kind: 'monthly'; time: string; also?: string[]; date?: number; weekday?: number; nth?: number; everyMonths?: number } & Limits)
  | { kind: 'once'; at: string };

export interface Run { id: string; at: string; status: 'running' | 'told' | 'quiet' | 'failed'; answer: string | null }

export interface Task {
  id: string;
  name: string;
  task: string;
  repeat: Repeat;
  when: string;
  timezone: string;
  condition: string | null;
  status: 'active' | 'running' | 'paused' | 'finished';
  nextRunAt: string | null;
  lastRunAt: string | null;
  instant?: boolean;
  does: string[];
  reads: string[];
  /** What a run uses: remind, app, page, search or do. */
  kinds: string[];
  upcoming: string[];
  runs: Run[];
}

export type Filter = 'all' | 'active' | 'paused' | 'attention' | 'finished';

export const needsAttention = (task: Task): boolean => task.runs.find((run) => run.status !== 'running')?.status === 'failed';

export function matches(task: Task, filter: Filter): boolean {
  if (filter === 'all') return true;
  if (filter === 'attention') return needsAttention(task);
  if (filter === 'active') return task.status === 'active' || task.status === 'running';
  return task.status === filter;
}

export const dayKey = (date: Date): string => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

export interface Report { run: Run; task: Task }

/** What came back, newest first. A check that found nothing new is not a report. */
export function reportsOf(tasks: readonly Task[]): Report[] {
  return tasks.flatMap((task) => task.runs.filter((run) => (run.status === 'told' || run.status === 'failed') && run.answer).map((run) => ({ run, task })))
    .sort((a, b) => b.run.at.localeCompare(a.run.at));
}

/** The next result of each running schedule, soonest first. */
export function comingUp(tasks: readonly Task[]): Task[] {
  return tasks.filter((task) => task.nextRunAt && (task.status === 'active' || task.status === 'running'))
    .sort((a, b) => a.nextRunAt!.localeCompare(b.nextRunAt!));
}

/** The first lines of a report without its formatting marks. */
export const excerpt = (text: string): string => text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[#*_`>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 180);

export interface Occurrence { at: Date; task: Task }

/** The coming runs of all tasks by the reader's own day, earliest first. */
export function byDay(tasks: readonly Task[]): Map<string, Occurrence[]> {
  const all = tasks.flatMap((task) => task.upcoming.map((iso) => ({ at: new Date(iso), task })));
  all.sort((a, b) => a.at.getTime() - b.at.getTime());
  const days = new Map<string, Occurrence[]>();
  for (const one of all) {
    const key = dayKey(one.at);
    days.set(key, [...(days.get(key) ?? []), one]);
  }
  return days;
}

/** The weeks of a month, Monday first, with the days around it that complete them. */
export function monthGrid(year: number, month: number): Date[] {
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const cells = Math.ceil((lead + new Date(year, month + 1, 0).getDate()) / 7) * 7;
  return Array.from({ length: cells }, (_, index) => new Date(year, month, 1 - lead + index));
}

export function dayLabel(date: Date, now = new Date()): string {
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  if (dayKey(date) === dayKey(now)) return 'Today';
  if (dayKey(date) === dayKey(tomorrow)) return 'Tomorrow';
  return date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
}

export const clock = (date: Date): string => date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
export const moment = (iso: string, now = new Date()): string => `${dayLabel(new Date(iso), now)}, ${clock(new Date(iso))}`;

export interface TimeForm {
  name: string;
  kind: 'daily' | 'monthly' | 'every' | 'once';
  time: string;
  /** More times on the same day, as typed: "13:00, 18:00". */
  also: string;
  days: number[];
  every: number;
  unit: 'minutes' | 'hours' | 'days';
  from: string;
  to: string;
  everyWeeks: number;
  everyMonths: number;
  /** A date of the month (-1 is the last day), or 0 to pick a weekday of the month instead. */
  date: number;
  weekday: number;
  nth: number;
  start: string;
  until: string;
  /** Stop after this many more runs; empty means never. */
  left: string;
  /** Wall-clock time in the task's own time zone, as a date-time input holds it. */
  local: string;
}

export function wallTime(iso: string, timeZone: string): string {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(iso)).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}T${String(Number(parts.hour) % 24).padStart(2, '0')}:${parts.minute}`;
}

export function formFor(task: Task): TimeForm {
  const form: TimeForm = { name: task.name, kind: task.repeat.kind, time: '09:00', also: '', days: [], every: 1, unit: 'hours', from: '', to: '', everyWeeks: 1, everyMonths: 1,
    date: 1, weekday: 1, nth: 1, start: '', until: '', left: '', local: '' };
  const repeat = task.repeat;
  if (repeat.kind === 'once') return { ...form, local: wallTime(repeat.at, task.timezone) };
  Object.assign(form, { start: repeat.start ?? '', until: repeat.until ?? '', left: repeat.left === undefined ? '' : String(repeat.left) });
  if (repeat.kind === 'every') {
    form.unit = repeat.minutes % 1440 === 0 ? 'days' : repeat.minutes % 60 === 0 ? 'hours' : 'minutes';
    form.every = repeat.minutes / (form.unit === 'days' ? 1440 : form.unit === 'hours' ? 60 : 1);
    return { ...form, days: repeat.days ?? [], from: repeat.from ?? '', to: repeat.to ?? '' };
  }
  Object.assign(form, { time: repeat.time, also: (repeat.also ?? []).join(', ') });
  if (repeat.kind === 'daily') return { ...form, days: repeat.days ?? [], everyWeeks: repeat.everyWeeks ?? 1 };
  return { ...form, everyMonths: repeat.everyMonths ?? 1, date: repeat.date ?? 0, weekday: repeat.weekday ?? 1, nth: repeat.nth ?? 1 };
}

const timesTyped = (text: string) => text.split(/[,;\s]+/).filter(Boolean);
/** Each extra time has to read as one, such as 13:00. */
export const timesAreValid = (text: string) => timesTyped(text).every((one) => /^([01]?\d|2[0-3]):[0-5]\d$/.test(one));

export function repeatFrom(form: TimeForm): Record<string, unknown> {
  if (form.kind === 'once') return { kind: 'once', local: form.local };
  const days = [...form.days].sort();
  const limits = { ...(form.start ? { start: form.start } : {}), ...(form.until ? { until: form.until } : {}), ...(form.left.trim() ? { left: Number(form.left) } : {}) };
  if (form.kind === 'every') return { kind: 'every', minutes: form.every * (form.unit === 'days' ? 1440 : form.unit === 'hours' ? 60 : 1),
    ...(days.length ? { days } : {}), ...(form.from ? { from: form.from } : {}), ...(form.to ? { to: form.to } : {}), ...limits };
  const also = timesTyped(form.also);
  const at = { time: form.time, ...(also.length ? { also } : {}) };
  if (form.kind === 'daily') return { kind: 'daily', ...at, days, ...(form.everyWeeks > 1 ? { everyWeeks: form.everyWeeks } : {}), ...limits };
  return { kind: 'monthly', ...at, ...(form.date ? { date: form.date } : { weekday: form.weekday, nth: form.nth }), ...(form.everyMonths > 1 ? { everyMonths: form.everyMonths } : {}), ...limits };
}

/** Only what the person changed is sent, so renaming a task never moves its next run. */
export function changesFrom(task: Task, form: TimeForm): { name?: string; repeat?: Record<string, unknown> } {
  const before = formFor(task);
  return {
    ...(form.name.trim() !== before.name ? { name: form.name.trim() } : {}),
    ...(JSON.stringify(repeatFrom(form)) !== JSON.stringify(repeatFrom(before)) ? { repeat: repeatFrom(form) } : {}),
  };
}
