/**
 * Project plans: when each task can begin and must end, what holds the whole plan up, who is asked to do two things at
 * once, and boards whose order and rules hold. Studied in Batch 7 (OpenProject, Plane, Taiga); the code is Xroga's own.
 */
import { addDays, dayNumber, dayText, daysBetween, workCalendar, type WorkWeek } from './dates.js';

export type LinkKind = 'FS' | 'SS' | 'FF' | 'SF';
export interface Task {
  id: string; name?: string; days?: number;
  /** Ids this waits for, or { id, kind, lag }: FS after its end, SS with its start, FF ends with its end. lag is work days, below zero to overlap. */
  after?: ReadonlyArray<string | { id: string; kind?: LinkKind; lag?: number }>;
  parent?: string; person?: string; notBefore?: string; startsOn?: string; due?: string; done?: number;
}
export interface PlannedTask { id: string; name: string; parent?: string; person?: string; start: string; end: string; days: number; slack: number; critical: boolean; late: boolean; done: number; group: boolean }
export interface Plan { start: string; finish: string; workdays: number; tasks: PlannedTask[]; critical: string[]; problems: string[]; doubled: Array<{ person: string; from: string; to: string; tasks: string[] }> }

/** schedule(tasks, { start, workdays, holidays, oneAtATime }): dates for every task. oneAtATime moves a person's tasks apart. */
export function schedule(tasks: readonly Task[], options: { start: string; oneAtATime?: boolean; due?: string } & WorkWeek): Plan {
  const byId = new Map(tasks.map((task) => [task.id, task])), problems: string[] = [], calendar = workCalendar(options);
  if (byId.size !== tasks.length) throw new Error('Two tasks have the same id.');
  if (!tasks.length) throw new Error('There is no task to plan.');
  if (tasks.length > 5_000) throw new Error('At most 5,000 tasks can be planned at once.');
  const children = new Map<string, string[]>();
  for (const task of tasks) if (task.parent !== undefined) {
    if (!byId.has(task.parent)) throw new Error(`“${task.id}” is part of “${task.parent}”, which is not in the plan.`);
    children.set(task.parent, [...(children.get(task.parent) ?? []), task.id]);
  }
  for (const task of tasks) { const seen = new Set<string>(); for (let at: string | undefined = task.id; at !== undefined; at = byId.get(at)!.parent) { if (seen.has(at)) throw new Error(`“${at}” is part of itself.`); seen.add(at); } }
  const leaves = (id: string): string[] => (children.has(id) ? children.get(id)!.flatMap(leaves) : [id]);
  const line = [calendar.next(options.start)];
  /** The work day at a place in the plan, counted from its first day. */
  const dayAt = (place: number): string => { while (line.length <= place) line.push(calendar.add(line.at(-1)!, 1)); return line[place]!; };
  const placeOf = (day: string) => (day <= line[0]! ? 0 : calendar.count(line[0]!, day) - (calendar.isWorkday(day) ? 1 : 0));
  const links = new Map<string, Array<{ from: string; kind: LinkKind; lag: number }>>(), next = new Map<string, string[]>();
  const work = tasks.filter((task) => !children.has(task.id)).map((task) => task.id), length = new Map<string, number>();
  for (const id of work) { const days = byId.get(id)!.days ?? 1; if (!(days >= 0) || days > 5_000) throw new Error(`“${id}” needs a number of days from 0 to 5,000.`); length.set(id, Math.ceil(days)); }
  for (const task of tasks) for (const one of task.after ?? []) {
    const link = typeof one === 'string' ? { id: one } : one, kind = (link as { kind?: LinkKind }).kind ?? 'FS', lag = Math.trunc((link as { lag?: number }).lag ?? 0);
    if (!byId.has(link.id)) throw new Error(`“${task.id}” waits for “${link.id}”, which is not in the plan.`);
    for (const to of leaves(task.id)) for (const from of leaves(link.id)) {
      if (from === to) throw new Error(`“${task.id}” waits for itself.`);
      links.set(to, [...(links.get(to) ?? []), { from, kind, lag }]); next.set(from, [...(next.get(from) ?? []), to]);
    }
  }
  const waits = new Map(work.map((id) => [id, (links.get(id) ?? []).length])), order: string[] = [], ready = work.filter((id) => !waits.get(id));
  while (ready.length) { const id = ready.shift()!; order.push(id); for (const to of next.get(id) ?? []) { waits.set(to, waits.get(to)! - 1); if (!waits.get(to)) ready.push(to); } }
  if (order.length < work.length) {
    const left = new Set(work.filter((id) => !order.includes(id))), path: string[] = [];
    for (let at = [...left][0]!; !path.includes(at); at = links.get(at)!.find((link) => left.has(link.from))!.from) path.push(at);
    const back = links.get(path.at(-1)!)!.find((link) => left.has(link.from))!.from;
    throw new Error(`These tasks wait for each other, so none can begin: ${[...path.slice(path.indexOf(back)), back].reverse().join(' → ')}.`);
  }
  const start = new Map<string, number>(), end = (id: string) => start.get(id)! + length.get(id)!;
  const earliest = (id: string) => (links.get(id) ?? []).reduce((most, { from, kind, lag }) => Math.max(most, kind === 'FS' ? end(from) + lag : kind === 'SS' ? start.get(from)! + lag : kind === 'FF' ? end(from) + lag - length.get(id)! : start.get(from)! + lag - length.get(id)!), 0);
  const taken = new Map<string, Array<[number, number]>>();
  const put = (id: string) => {
    const task = byId.get(id)!, days = length.get(id)!, soonest = earliest(id);
    let at = Math.max(soonest, task.notBefore ? placeOf(task.notBefore) : 0);
    if (task.startsOn) { at = placeOf(task.startsOn); if (at < soonest) problems.push(`“${task.name ?? id}” is fixed on ${task.startsOn}, but what it waits for is ready only on ${dayAt(soonest)}.`); }
    else if (options.oneAtATime && task.person && days) {
      const busy = (taken.get(task.person) ?? []).sort((a, b) => a[0] - b[0]);
      for (const [from, to] of busy) if (at + days > from && at < to) at = to;
    }
    if (task.person && days) taken.set(task.person, [...(taken.get(task.person) ?? []), [at, at + days]]);
    start.set(id, at);
  };
  if (!options.oneAtATime) order.forEach(put);
  else {
    // The task with the longest road still ahead of it goes first, so the plan as a whole ends sooner.
    const road = new Map<string, number>();
    for (const id of [...order].reverse()) road.set(id, length.get(id)! + Math.max(0, ...(next.get(id) ?? []).map((to) => road.get(to)!)));
    for (const id of order) if (byId.get(id)!.startsOn && byId.get(id)!.person) { const at = placeOf(byId.get(id)!.startsOn!); taken.set(byId.get(id)!.person!, [...(taken.get(byId.get(id)!.person!) ?? []), [at, at + length.get(id)!]]); }
    const open = new Set(order);
    while (open.size) {
      const now = [...open].filter((id) => (links.get(id) ?? []).every((link) => !open.has(link.from)));
      const id = now.sort((a, b) => earliest(a) - earliest(b) || road.get(b)! - road.get(a)!)[0]!;
      put(id); open.delete(id);
    }
  }
  const finish = Math.max(...work.map(end)), latest = new Map<string, number>();
  for (const id of [...order].reverse()) {
    let most = finish - length.get(id)!;
    for (const to of next.get(id) ?? []) for (const { from, kind, lag } of links.get(to)!) if (from === id) most = Math.min(most, kind === 'FS' ? latest.get(to)! - lag - length.get(id)! : kind === 'SS' ? latest.get(to)! - lag : kind === 'FF' ? latest.get(to)! + length.get(to)! - lag - length.get(id)! : latest.get(to)! + length.get(to)! - lag);
    // Work of the same person that comes later also waits for this, once tasks are kept apart.
    if (options.oneAtATime && byId.get(id)!.person) for (const other of work) if (other !== id && byId.get(other)!.person === byId.get(id)!.person && start.get(other)! >= end(id) && latest.has(other)) most = Math.min(most, latest.get(other)! - length.get(id)!);
    latest.set(id, Math.max(most, start.get(id)!));
  }
  const shown = (from: number, to: number, days: number) => { const last = days ? to - 1 : Math.max(from - 1, 0); return { start: dayAt(days ? from : last), end: dayAt(last) }; };
  const planned = tasks.map((task): PlannedTask => {
    const own = leaves(task.id), from = Math.min(...own.map((id) => start.get(id)!)), to = Math.max(...own.map(end)), group = children.has(task.id), slack = Math.min(...own.map((id) => latest.get(id)! - start.get(id)!));
    const dates = shown(from, to, to - from), all = own.reduce((sum, id) => sum + (length.get(id)! || 0), 0);
    return { id: task.id, name: task.name ?? task.id, ...(task.parent ? { parent: task.parent } : {}), ...(task.person ? { person: task.person } : {}), ...dates, days: to - from, slack, critical: slack === 0, late: Boolean(task.due && dates.end > task.due), group,
      done: group ? Math.round(own.reduce((sum, id) => sum + (byId.get(id)!.done ?? 0) * length.get(id)!, 0) / (all || 1)) : Math.min(Math.max(task.done ?? 0, 0), 100) };
  });
  const doubled: Plan['doubled'] = [];
  for (const [person, spans] of taken) {
    if (options.oneAtATime && !tasks.some((task) => task.startsOn)) break;
    const ends = work.filter((id) => byId.get(id)!.person === person && length.get(id)).sort((a, b) => start.get(a)! - start.get(b)!);
    if (spans.length < 2) continue;
    ends.forEach((id, index) => { for (const other of ends.slice(index + 1)) if (start.get(other)! < end(id) && doubled.length < 50) doubled.push({ person, from: dayAt(start.get(other)!), to: dayAt(Math.min(end(id), end(other)) - 1), tasks: [id, other] }); });
  }
  const last = dayAt(Math.max(finish - 1, 0));
  if (options.due && last > options.due) problems.push(`The plan ends on ${last}, ${calendar.count(addDays(options.due, 1), last)} work days after ${options.due}. Shorten or overlap tasks on the critical path.`);
  for (const task of planned) if (task.late) problems.push(`“${task.name}” ends on ${task.end}, after its due date ${byId.get(task.id)!.due}.`);
  return { start: dayAt(Math.min(...work.map((id) => start.get(id)!))), finish: last, workdays: finish, tasks: planned, critical: planned.filter((task) => task.critical && !task.group).map((task) => task.id), problems, doubled };
}

const safe = (text: string) => text.replace(/[&<>"']/g, (letter) => `&#${letter.charCodeAt(0)};`).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
/** A timeline as an SVG picture. Colours come from the page through --plan-bar, --plan-critical and --plan-group. */
export function timelineSvg(plan: Plan, options: { width?: number; row?: number; today?: string; label?: string } = {}): string {
  const width = Math.max(options.width ?? 900, 240), row = options.row ?? 30, side = Math.min(220, width * 0.3), head = 34, days = Math.max(daysBetween(plan.start, plan.finish) + 1, 1), scale = (width - side - 8) / days, height = head + plan.tasks.length * row + 6;
  const x = (day: string) => side + daysBetween(plan.start, day) * scale, step = [1, 2, 7, 14, 30, 60, 90, 180, 365].find((size) => size * scale >= 64) ?? 365, most = Math.max(4, Math.floor(side / 7.2));
  const marks = Array.from({ length: Math.floor((days - 1) / step) + 1 }, (_, index) => dayText(dayNumber(plan.start) + index * step));
  return [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" role="img" aria-label="${safe(options.label ?? `Plan from ${plan.start} to ${plan.finish}`)}" font-family="inherit" font-size="12">`,
    ...marks.map((day) => `<line x1="${x(day).toFixed(1)}" y1="${head - 6}" x2="${x(day).toFixed(1)}" y2="${height}" stroke="currentColor" stroke-opacity=".14"/><text x="${(x(day) + 3).toFixed(1)}" y="${head - 12}" fill="currentColor" fill-opacity=".7" font-size="11">${day.slice(5)}</text>`),
    ...plan.tasks.flatMap((task, index) => {
      const y = head + index * row, left = x(task.start), wide = Math.max((daysBetween(task.start, task.end) + 1) * scale - 2, 3), name = [...task.name], shown = name.length > most ? `${name.slice(0, most - 1).join('')}…` : task.name;
      const fill = task.group ? 'var(--plan-group, #64748b)' : task.critical ? 'var(--plan-critical, #dc2626)' : 'var(--plan-bar, #2563eb)', tip = `<title>${safe(`${task.name}: ${task.start} – ${task.end}${task.critical ? ', holds up the end' : `, ${task.slack} days to spare`}`)}</title>`;
      return [`<text x="${task.parent ? 14 : 2}" y="${y + row / 2 + 4}" fill="currentColor"${task.group ? ' font-weight="600"' : ''}>${safe(shown)}</text>`,
        task.days ? `<g>${tip}<rect x="${left.toFixed(1)}" y="${y + row / 2 - (task.group ? 3 : 8)}" width="${wide.toFixed(1)}" height="${task.group ? 6 : 16}" rx="3" fill="${fill}" fill-opacity="${task.group ? 1 : 0.35}"/>${task.group || !task.done ? '' : `<rect x="${left.toFixed(1)}" y="${y + row / 2 - 8}" width="${(wide * task.done / 100).toFixed(1)}" height="16" rx="3" fill="${fill}"/>`}</g>`
          : `<g>${tip}<path d="M${(left + scale).toFixed(1)} ${y + row / 2 - 7}l7 7-7 7-7-7z" fill="${fill}"/></g>`];
    }), options.today && options.today >= plan.start && options.today <= plan.finish ? `<line x1="${x(options.today).toFixed(1)}" y1="${head - 6}" x2="${x(options.today).toFixed(1)}" y2="${height}" stroke="var(--plan-critical, #dc2626)" stroke-dasharray="4 3"/>` : '', '</svg>'].join('');
}

/** What was left at the end of each day, beside the straight line it should follow. Days still to come have no figure. */
export function burndown(items: ReadonlyArray<{ points?: number; doneOn?: string; addedOn?: string }>, from: string, to: string, today: string) {
  const days = daysBetween(from, to), at = (item: { points?: number }) => item.points ?? 1;
  if (days < 0 || days > 1_000) throw new Error('The end must come after the start, by at most 1,000 days.');
  const whole = items.filter((item) => !item.addedOn || item.addedOn <= from).reduce((sum, item) => sum + at(item), 0);
  return Array.from({ length: days + 1 }, (_, index) => {
    const day = addDays(from, index), scope = items.filter((item) => !item.addedOn || item.addedOn <= day).reduce((sum, item) => sum + at(item), 0);
    return { day, ideal: Number((whole * (1 - (days ? index / days : 1))).toFixed(2)), scope, left: day > today ? null : scope - items.filter((item) => item.doneOn && item.doneOn <= day).reduce((sum, item) => sum + at(item), 0) };
  });
}
/** When the rest will be done at the pace of earlier rounds: at a good, a usual and a slow pace. Fewer than three rounds say little, and `sure` says so. */
export function forecastFinish(left: number, past: readonly number[], from: string, daysInRound = 14) {
  const pace = [...past].filter((value) => value >= 0).sort((a, b) => a - b);
  if (!pace.length || !(pace.at(-1)! > 0)) return { sure: false, good: null, usual: null, slow: null };
  const at = (share: number) => { const place = (pace.length - 1) * share, low = Math.floor(place); return pace[low]! + (pace[Math.ceil(place)]! - pace[low]!) * (place - low); };
  const day = (value: number) => (value > 0 ? addDays(from, Math.ceil(left / value) * daysInRound) : null);
  return { sure: pace.length >= 3, good: day(at(0.8)), usual: day(at(0.5)), slow: day(at(0.2)) };
}

const LETTERS = '0123456789abcdefghijklmnopqrstuvwxyz';
/** A key that sorts between two others, so moving one card changes one record. Leave a side out for the first or last place. */
export function rankBetween(before = '', after = ''): string {
  if (after && before >= after) throw new Error('The first key must sort before the second.');
  let out = '', open = !after;
  for (let place = 0; ; place += 1) {
    const low = place < before.length ? LETTERS.indexOf(before[place]!) : 0, high = open || place >= after.length ? 36 : LETTERS.indexOf(after[place]!);
    if (low < 0 || high < 0) throw new Error('A key is made of 0-9 and a-z.');
    const middle = Math.floor((low + high) / 2);
    if (middle > low) return out + LETTERS[middle]!;
    out += LETTERS[low]!;
    if (low < high) open = true;
  }
}
/** Even keys for a list that has none yet, or whose keys grew long. */
export function ranks(count: number): string[] {
  const size = Math.max(2, Math.ceil(Math.log(count + 1) / Math.log(36)) + 1), all = 36 ** size;
  return Array.from({ length: count }, (_, index) => Math.floor((all / (count + 1)) * (index + 1)).toString(36).padStart(size, '0').replace(/0+$/, ''));
}

export interface Flow { steps: ReadonlyArray<{ id: string; next?: readonly string[]; most?: number; needs?: readonly string[]; who?: readonly string[]; done?: boolean }> }
/** Whether a card may go to another step, and in plain words why not: the way is not open, the step is full, a field is empty, or it is not theirs to do. */
export function mayMove(flow: Flow, card: Readonly<Record<string, unknown>> & { step: string }, to: string, all: ReadonlyArray<{ step: string }> = [], role?: string): { ok: boolean; why?: string } {
  const from = flow.steps.find((step) => step.id === card.step), goal = flow.steps.find((step) => step.id === to);
  if (!goal) return { ok: false, why: `There is no step “${to}”.` };
  if (card.step === to) return { ok: true };
  if (from?.next && !from.next.includes(to)) return { ok: false, why: `From “${card.step}” it can go to ${from.next.length ? from.next.map((id) => `“${id}”`).join(' or ') : 'no other step'}.` };
  if (goal.who && !goal.who.includes(role ?? '')) return { ok: false, why: `Only ${goal.who.join(' or ')} may move it to “${to}”.` };
  const empty = (goal.needs ?? []).filter((field) => card[field] === undefined || card[field] === null || String(card[field]).trim() === '');
  if (empty.length) return { ok: false, why: `Fill in ${empty.join(', ')} first.` };
  if (goal.most !== undefined && all.filter((one) => one.step === to).length >= goal.most) return { ok: false, why: `“${to}” is full: at most ${goal.most} at a time.` };
  return { ok: true };
}
