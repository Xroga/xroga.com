/**
 * Scheduled AI tasks: a person asks in chat for something to run later, again and again, or to be told when something
 * holds ("every morning check my site", "tell me when sales pass 100", "remind me on Friday at 5"). They are a kind of
 * business automation (run_kind 'prompt') on the same table and the same Cloud Scheduler tick, so there is still one
 * scheduler. Each run is a durable sub-agent run for the owner, reserved and settled like any chat answer, and the
 * answer reaches the person as a notification (in the Workspace and as a browser push when they allowed it).
 * Removing a task deletes it and its history at once.
 */
import { randomUUID } from 'node:crypto';
import { getSupabaseAdmin } from '../../config/supabase.js';
import { createTenantContext, requireTenantContext, type TenantContext } from '../../security/tenantContext.js';
import { ask, createSubAgentRun, summarize } from '../../ai/subAgentService.js';
import { pushNotification } from '../notificationService.js';

export type Repeat =
  | { kind: 'every'; minutes: number }
  | { kind: 'daily'; time: string; days?: number[] }
  | { kind: 'once'; at: string };

export interface ScheduledTask {
  id: string;
  name: string;
  task: string;
  repeat: Repeat;
  condition: string | null;
  timezone: string;
  enabled: boolean;
  nextRunAt: string | null;
  lastRunAt: string | null;
  createdAt: string;
  lastAnswer?: { at: string; outcome: string | null; answer: string | null };
}

const QUIET = 'NOTHING_TO_REPORT';
/** The Cloud Scheduler tick runs every five minutes, so nothing can repeat faster than that. */
const SHORTEST_MINUTES = 5;

function validTimezone(tz: unknown): string {
  if (typeof tz !== 'string' || !tz.trim()) return 'UTC';
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return tz; } catch { return 'UTC'; }
}

function partsIn(tz: string, ms: number) {
  const out: Record<string, number> = {};
  for (const part of new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(ms))) {
    if (part.type !== 'literal') out[part.type] = Number(part.value);
  }
  return { year: out.year!, month: out.month!, day: out.day!, hour: out.hour! % 24, minute: out.minute!, second: out.second! };
}

/** The instant at a wall-clock time in a time zone (daylight saving included). */
export function zonedToUtc(year: number, month: number, day: number, hour: number, minute: number, tz: string): number {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const offset = (ms: number) => { const p = partsIn(tz, ms); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000; };
  const first = guess - offset(guess);
  return guess - offset(first);
}

export function parseRepeat(value: unknown): Repeat {
  const r = value as Record<string, unknown> | null;
  if (!r || typeof r !== 'object') throw new Error('Say when it should run.');
  if (r.kind === 'every') {
    const minutes = Math.round(Number(r.minutes));
    if (!Number.isFinite(minutes) || minutes < 1) throw new Error('Say how often it should run.');
    return { kind: 'every', minutes: Math.min(Math.max(minutes, SHORTEST_MINUTES), 43_200) };
  }
  if (r.kind === 'daily') {
    const time = typeof r.time === 'string' && /^([01]?\d|2[0-3]):[0-5]\d$/.test(r.time.trim()) ? r.time.trim().padStart(5, '0') : null;
    if (!time) throw new Error('Say what time of day it should run.');
    const days = Array.isArray(r.days) ? [...new Set(r.days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [];
    return days.length && days.length < 7 ? { kind: 'daily', time, days } : { kind: 'daily', time };
  }
  if (r.kind === 'once') {
    const at = typeof r.at === 'string' ? Date.parse(r.at) : NaN;
    if (!Number.isFinite(at)) throw new Error('Say when it should run.');
    return { kind: 'once', at: new Date(at).toISOString() };
  }
  throw new Error('Say when it should run.');
}

/** The next time after `after`, or null when a one-time task has run. */
export function nextRunAfter(repeat: Repeat, tz: string, after: number): number | null {
  if (repeat.kind === 'every') return after + repeat.minutes * 60_000;
  if (repeat.kind === 'once') { const at = Date.parse(repeat.at); return at > after ? at : null; }
  const [hour, minute] = repeat.time.split(':').map(Number) as [number, number];
  const today = partsIn(tz, after);
  for (let i = 0; i <= 8; i++) {
    const day = new Date(Date.UTC(today.year, today.month - 1, today.day + i));
    if (repeat.days?.length && !repeat.days.includes(day.getUTCDay())) continue;
    const at = zonedToUtc(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate(), hour, minute, tz);
    if (at > after) return at;
  }
  return null;
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export function describeRepeat(repeat: Repeat, tz: string): string {
  if (repeat.kind === 'every') return repeat.minutes % 1440 === 0 ? `every ${repeat.minutes / 1440 === 1 ? 'day' : `${repeat.minutes / 1440} days`}`
    : repeat.minutes % 60 === 0 ? `every ${repeat.minutes / 60 === 1 ? 'hour' : `${repeat.minutes / 60} hours`}` : `every ${repeat.minutes} minutes`;
  if (repeat.kind === 'once') return `once, on ${new Intl.DateTimeFormat('en-GB', { timeZone: tz, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(repeat.at))}`;
  const when = repeat.days?.length ? `every ${repeat.days.map((d) => DAY_NAMES[d]).join(', ')}` : 'every day';
  return `${when} at ${repeat.time}`;
}

interface Row {
  id: string; user_id: string; name: string; request: string; repeat: unknown; condition: string | null; timezone: string | null;
  enabled: boolean; next_run_at: string | null; last_run_at: string | null; created_at: string;
}

function toTask(row: Row): ScheduledTask {
  const timezone = validTimezone(row.timezone);
  return { id: row.id, name: row.name, task: row.request, repeat: parseRepeat(row.repeat), condition: row.condition, timezone,
    enabled: row.enabled, nextRunAt: row.next_run_at, lastRunAt: row.last_run_at, createdAt: row.created_at };
}

export async function createScheduledTask(context: TenantContext, input: { task: string; name?: string; repeat: unknown; condition?: string; timezone?: string }): Promise<ScheduledTask> {
  const { userId } = requireTenantContext(context);
  const task = String(input.task ?? '').trim().slice(0, 4_000);
  if (task.length < 3) throw new Error('Say what the task should do.');
  const repeat = parseRepeat(input.repeat);
  const timezone = validTimezone(input.timezone);
  const next = nextRunAfter(repeat, timezone, Date.now());
  if (next === null) throw new Error('That time has already passed.');
  const name = (String(input.name ?? '').trim() || task).replace(/\s+/g, ' ').slice(0, 80);
  const condition = String(input.condition ?? '').trim().slice(0, 1_000) || null;
  const { data, error } = await getSupabaseAdmin().from('business_automation_rules').insert({
    user_id: userId, name: name.length >= 3 ? name : `${name} task`, request: task, steps: [], schedule_kind: 'interval',
    interval_seconds: repeat.kind === 'every' ? repeat.minutes * 60 : null, run_kind: 'prompt', repeat, condition, timezone,
    enabled: true, next_run_at: new Date(next).toISOString(),
  }).select('*').single();
  if (error || !data || data.user_id !== userId) throw new Error('The task could not be saved.');
  return toTask(data as Row);
}

export async function listScheduledTasks(context: TenantContext): Promise<ScheduledTask[]> {
  const { userId } = requireTenantContext(context);
  const admin = getSupabaseAdmin();
  const { data, error } = await admin.from('business_automation_rules').select('*').eq('user_id', userId).eq('run_kind', 'prompt')
    .order('created_at', { ascending: true }).limit(200);
  if (error) throw new Error('Your scheduled tasks could not be loaded.');
  const tasks = (data ?? []).map((row) => toTask(row as Row));
  if (!tasks.length) return tasks;
  const { data: events } = await admin.from('business_automation_events').select('rule_id,finished_at,outcome,answer')
    .eq('user_id', userId).in('rule_id', tasks.map((t) => t.id)).not('finished_at', 'is', null).order('finished_at', { ascending: false }).limit(400);
  for (const event of events ?? []) {
    const task = tasks.find((t) => t.id === event.rule_id);
    if (task && !task.lastAnswer) task.lastAnswer = { at: event.finished_at, outcome: event.outcome, answer: typeof event.answer === 'string' ? event.answer.slice(0, 2_000) : null };
  }
  return tasks;
}

/** Deletes the tasks and their history now; a run already working finds its task gone and tells nobody. */
export async function removeScheduledTasks(context: TenantContext, ids: readonly string[]): Promise<number> {
  const { userId } = requireTenantContext(context);
  if (!ids.length) return 0;
  const { data, error } = await getSupabaseAdmin().from('business_automation_rules').delete()
    .eq('user_id', userId).eq('run_kind', 'prompt').in('id', [...ids]).select('id');
  if (error) throw new Error('The task could not be removed.');
  return data?.length ?? 0;
}

/** Which of the person's tasks their words point at: all of them, the only one, or the best match by shared words. */
export function pickTasks(tasks: readonly ScheduledTask[], target: string | undefined, all: boolean): ScheduledTask[] | 'unclear' {
  if (all) return [...tasks];
  if (tasks.length <= 1) return [...tasks];
  const words = (text: string) => new Set(text.toLowerCase().normalize('NFKC').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 1));
  const wanted = words(target ?? '');
  if (!wanted.size) return 'unclear';
  const scored = tasks.map((task) => {
    const own = words(`${task.name} ${task.task} ${task.condition ?? ''}`);
    let shared = 0;
    for (const w of wanted) if (own.has(w)) shared++;
    return { task, score: shared / wanted.size };
  }).sort((a, b) => b.score - a.score);
  if (!scored[0]!.score || (scored[1] && scored[1].score === scored[0]!.score)) return 'unclear';
  return [scored[0]!.task];
}

function goalFor(rule: Row, repeat: Repeat, timezone: string): string {
  const now = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, dateStyle: 'full', timeStyle: 'short' }).format(new Date());
  return [
    rule.request,
    rule.condition
      ? `Tell the person only if this holds now: ${rule.condition}. Check it with current information. If it does not hold, reply with exactly ${QUIET} and nothing else.`
      : '',
    `This is a task the person scheduled (${describeRepeat(repeat, timezone)}, ${timezone}); it is now ${now} there. Write the result for them to read when they come back, short and to the point.`,
  ].filter(Boolean).join('\n\n');
}

async function runTask(rule: Row): Promise<void> {
  const admin = getSupabaseAdmin();
  const repeat = parseRepeat(rule.repeat), timezone = validTimezone(rule.timezone);
  const { data: event, error } = await admin.from('business_automation_events')
    .insert({ rule_id: rule.id, user_id: rule.user_id, event_key: `prompt:${rule.next_run_at}` }).select('id').maybeSingle();
  if (error?.code === '23505' || !event?.id) return;
  const context = createTenantContext({ userId: rule.user_id, via: 'persisted_owner' });
  const runId = randomUUID();
  await admin.from('business_automation_events').update({ status: 'started', subagent_run_id: runId }).eq('id', event.id).eq('user_id', rule.user_id);
  let answer: string | undefined, outcome: 'told' | 'quiet' | 'failed' = 'failed', reason = 'It could not be finished this time.';
  try {
    const run = createSubAgentRun(runId, context, { context, userId: rule.user_id }, goalFor(rule, repeat, timezone));
    await run.run();
    const summary = summarize(run.snapshot);
    answer = summary.answer?.trim();
    if (summary.status === 'succeeded' && answer) outcome = answer === QUIET || answer.endsWith(QUIET) && answer.length < QUIET.length + 40 ? 'quiet' : 'told';
  } catch (caught) {
    if ((caught as { code?: string })?.code === 'OUT_OF_TOKENS') reason = 'Your plan has run out of actions, so it could not run.';
  }
  await admin.from('business_automation_events').update({ status: 'finished', outcome, answer: outcome === 'told' ? answer!.slice(0, 20_000) : null, finished_at: new Date().toISOString() })
    .eq('id', event.id).eq('user_id', rule.user_id);
  // A task removed while it ran tells nobody.
  const { data: still } = await admin.from('business_automation_rules').select('id').eq('id', rule.id).eq('user_id', rule.user_id).maybeSingle();
  if (!still || outcome === 'quiet') return;
  await pushNotification(context, outcome === 'told'
    ? { title: rule.name, message: answer!.replace(/\s+/g, ' ').slice(0, 500), type: 'info', link: '/dashboard',
      metadata: { kind: 'scheduled_task', ruleId: rule.id, eventId: event.id, runId, answer: answer!.slice(0, 20_000) } }
    : { title: rule.name, message: reason, type: 'warning', link: '/dashboard', metadata: { kind: 'scheduled_task', ruleId: rule.id, eventId: event.id } });
}

let working = false;
/** Runs every due task at the same time. Each is claimed by moving its next time first, so two ticks never run one twice. */
export async function processDueScheduledTasks(): Promise<void> {
  if (working) return;
  working = true;
  try {
    const admin = getSupabaseAdmin();
    const now = Date.now();
    const { data, error } = await admin.from('business_automation_rules').select('*').eq('enabled', true).eq('run_kind', 'prompt')
      .lte('next_run_at', new Date(now).toISOString()).order('next_run_at', { ascending: true }).limit(50);
    if (error) throw new Error('Scheduled tasks could not be loaded.');
    const claimed: Row[] = [];
    for (const row of (data ?? []) as Row[]) {
      let next: number | null;
      try { next = nextRunAfter(parseRepeat(row.repeat), validTimezone(row.timezone), now); } catch { next = null; }
      const { data: won } = await admin.from('business_automation_rules')
        .update({ next_run_at: next === null ? null : new Date(next).toISOString(), enabled: next !== null, last_run_at: new Date(now).toISOString(), updated_at: new Date(now).toISOString() })
        .eq('id', row.id).eq('user_id', row.user_id).eq('enabled', true).eq('next_run_at', row.next_run_at!).select('id').maybeSingle();
      if (won) claimed.push(row);
    }
    await Promise.allSettled(claimed.map((row) => runTask(row).catch((e) => console.warn('[scheduledTasks] run failed', e instanceof Error ? e.message : 'unknown'))));
  } finally {
    working = false;
  }
}

const MANAGE_SYSTEM = [
  'You manage the scheduled tasks of one person in an AI workspace. A scheduled task runs a request later, once or again and again, and the result reaches the person as a notification. It can also watch something and tell them only when a condition holds.',
  'Read the latest message with the recent conversation, in any language and any wording, and reply with JSON only:',
  '{"action":"create|list|remove|none","task":"the complete instruction to run each time, written so it makes sense on its own later, in the language of the person","name":"a short title","repeat":{"kind":"every","minutes":60} or {"kind":"daily","time":"HH:MM","days":[0-6, Sunday is 0, leave out for every day]} or {"kind":"once","local":"YYYY-MM-DDTHH:MM"},"condition":"only for alerts: what must be true for the person to be told","ids":["ids of the tasks to remove"],"all":false,"reply":"one or two short sentences to the person, in their language"}',
  'create: they want something done later or repeatedly, a reminder, or an alert. A reminder is a task whose instruction is to remind them of the thing. Times are in their local time, given below; resolve words like tomorrow, tonight, Friday or in two hours against it. If no time of day is said for a daily task, choose a sensible one and say it in the reply.',
  'list: they ask what is scheduled. remove: they want one, several or all of their tasks stopped, turned off, cancelled or deleted; pick the ids from the list below, all=true only when they mean every task. If the message is about a scheduled task but what to do is missing, use none and ask one short question in reply.',
].join('\n');

interface ManageDecision { action?: string; task?: string; name?: string; repeat?: Record<string, unknown>; condition?: string; ids?: unknown; all?: boolean; reply?: string }

function localNow(tz: string): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
}

function resolveRepeat(raw: Record<string, unknown> | undefined, tz: string): unknown {
  if (raw?.kind === 'once' && typeof raw.local === 'string') {
    const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})/.exec(raw.local.trim());
    if (m) return { kind: 'once', at: new Date(zonedToUtc(+m[1]!, +m[2]!, +m[3]!, +m[4]!, +m[5]!, tz)).toISOString() };
  }
  return raw;
}

function describeTask(task: ScheduledTask): string {
  const when = describeRepeat(task.repeat, task.timezone);
  const next = task.nextRunAt ? new Intl.DateTimeFormat('en-GB', { timeZone: task.timezone, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(task.nextRunAt)) : null;
  return `**${task.name}**: ${when}${task.condition ? `, tells you only when ${task.condition}` : ''}${next ? ` (next: ${next})` : ''}`;
}

export interface ScheduleChatResult { reply: string; tasks: ScheduledTask[]; changed: 'created' | 'removed' | null }

/** One chat message about scheduled tasks: understood by the model, carried out by the server, answered in a short reply. */
export async function handleScheduleMessage(context: TenantContext, input: { message: string; history?: readonly string[]; timeZone?: string }): Promise<ScheduleChatResult> {
  const { userId } = requireTenantContext(context);
  const timezone = validTimezone(input.timeZone);
  const existing = await listScheduledTasks(context);
  const listed = existing.map((t) => `${t.id}: ${t.name} | ${describeRepeat(t.repeat, t.timezone)} | ${t.task.slice(0, 200)}${t.condition ? ` | alert when ${t.condition}` : ''}`).join('\n') || 'none';
  const user = [
    `Local time of the person: ${localNow(timezone)} (${timezone}).`,
    `Their scheduled tasks:\n${listed}`,
    input.history?.length ? `Recent conversation:\n${input.history.slice(-6).map((h) => String(h).slice(0, 1_500)).join('\n')}` : '',
    `Latest message:\n${input.message.slice(0, 6_000)}`,
  ].filter(Boolean).join('\n\n');
  let decision: ManageDecision;
  try { decision = JSON.parse(await ask({ context, userId }, MANAGE_SYSTEM, user, true)) as ManageDecision; } catch (caught) {
    if ((caught as { code?: string })?.code === 'OUT_OF_TOKENS') throw caught;
    return { reply: 'I could not read that as a scheduled task. Say what should happen and when.', tasks: existing, changed: null };
  }
  const reply = typeof decision.reply === 'string' ? decision.reply.trim() : '';
  if (decision.action === 'create') {
    try {
      const created = await createScheduledTask(context, { task: String(decision.task ?? input.message), name: decision.name, repeat: resolveRepeat(decision.repeat, timezone), condition: decision.condition, timezone });
      const tasks = [...existing, created];
      return { reply: `${reply || 'Done, it is scheduled.'}\n\n${describeTask(created)}\n\nThe result will reach you as a notification. Say "remove it" any time to stop it.`, tasks, changed: 'created' };
    } catch (caught) {
      return { reply: caught instanceof Error ? caught.message : 'The task could not be saved.', tasks: existing, changed: null };
    }
  }
  if (decision.action === 'remove') {
    const ids = Array.isArray(decision.ids) ? decision.ids.filter((id): id is string => typeof id === 'string') : [];
    const chosen = decision.all ? existing : existing.filter((t) => ids.includes(t.id));
    if (!chosen.length) return { reply: existing.length ? `Which one should I remove?\n\n${existing.map(describeTask).join('\n')}` : 'You have no scheduled tasks.', tasks: existing, changed: null };
    await removeScheduledTasks(context, chosen.map((t) => t.id));
    const left = existing.filter((t) => !chosen.includes(t));
    return { reply: `Removed for good: ${chosen.map((t) => `**${t.name}**`).join(', ')}.${left.length ? `\n\nStill scheduled:\n${left.map(describeTask).join('\n')}` : ' Nothing else is scheduled.'}`, tasks: left, changed: 'removed' };
  }
  if (decision.action === 'list') {
    return { reply: existing.length ? `Your scheduled tasks:\n\n${existing.map((t) => `${describeTask(t)}${t.lastAnswer?.answer ? `\nLast result: ${t.lastAnswer.answer.slice(0, 300)}` : ''}`).join('\n\n')}` : 'You have no scheduled tasks yet. Tell me what to do and when, in your own words.', tasks: existing, changed: null };
  }
  return { reply: reply || 'What should happen, and when?', tasks: existing, changed: null };
}
