/** Schedules in plain words, the form's state, and ready examples. No React, so it is tested as plain code. */
import type { Repeat } from "./api";

export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const WEEKS: Record<string, string> = { "1": "first", "2": "second", "3": "third", "4": "fourth", "-1": "last" };

export interface Draft {
  how: "daily" | "monthly" | "every" | "once";
  times: string[]; days: number[];
  monthBy: "date" | "weekday"; day: number; week: number; weekday: number; months: number[];
  amount: number; unit: "minutes" | "hours" | "days" | "weeks";
  at: string; until: string;
}
export const blank: Draft = { how: "daily", times: ["09:00"], days: [], monthBy: "date", day: 1, week: 1, weekday: 1, months: [], amount: 2, unit: "hours", at: "", until: "" };
const MINUTES = { minutes: 1, hours: 60, days: 1440, weeks: 10_080 } as const;

export function toRepeat(d: Draft): Repeat {
  const until = d.until ? { until: d.until } : {};
  if (d.how === "once") return { kind: "once", at: new Date(d.at).toISOString() };
  if (d.how === "every") return { kind: "every", minutes: d.amount * MINUTES[d.unit], ...until };
  if (d.how === "daily") return { kind: "daily", times: d.times.filter(Boolean), ...(d.days.length ? { days: d.days } : {}), ...until };
  return { kind: "monthly", time: d.times[0]!, ...(d.monthBy === "date" ? { day: d.day } : { week: d.week, weekday: d.weekday }), ...(d.months.length ? { months: d.months } : {}), ...until };
}

/** A stored schedule back into the form, for changing it. */
export function toDraft(r: Repeat): Draft {
  if (r.kind === "once") { const at = new Date(r.at); return { ...blank, how: "once", at: new Date(at.getTime() - at.getTimezoneOffset() * 60_000).toISOString().slice(0, 16) }; }
  const until = r.until ?? "";
  if (r.kind === "every") {
    const unit = (["weeks", "days", "hours"] as const).find((u) => r.minutes % MINUTES[u] === 0) ?? "minutes";
    return { ...blank, how: "every", unit, amount: r.minutes / MINUTES[unit], until };
  }
  if (r.kind === "daily") return { ...blank, how: "daily", times: r.times ?? [r.time!], days: r.days ?? [], until };
  return { ...blank, how: "monthly", times: [r.time], months: r.months ?? [], until, ...(r.week === undefined ? { monthBy: "date", day: r.day ?? 1 } : { monthBy: "weekday", week: r.week, weekday: r.weekday ?? 1 }) };
}

const list = (items: string[]) => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`);

export function describeSchedule(r: Repeat): string {
  if (r.kind === "once") return `Once, ${new Date(r.at).toLocaleString()}`;
  const until = r.until ? `, until ${r.until}` : "";
  if (r.kind === "every") { const d = toDraft(r); return `Every ${d.amount === 1 ? d.unit.slice(0, -1) : `${d.amount} ${d.unit}`}${until}`; }
  if (r.kind === "daily") {
    const days = !r.days?.length ? "Every day" : r.days.join() === "1,2,3,4,5" ? "Every weekday" : `Every ${list(r.days.map((i) => DAYS[i]!))}`;
    return `${days} at ${list(r.times ?? [r.time!])}${until}`;
  }
  const on = r.week === undefined ? (r.day === -1 ? "the last day" : `day ${r.day}`) : `the ${WEEKS[String(r.week)]} ${DAYS[r.weekday!]}`;
  return `On ${on} of ${r.months?.length ? list(r.months.map((m) => MONTHS[m - 1]!)) : "every month"} at ${r.time}${until}`;
}

export interface Example { label: string; title: string; what: string; condition?: string; draft: Partial<Draft> }
export const EXAMPLES: Example[] = [
  { label: "Morning briefing", title: "Morning briefing", what: "Summarise what needs my attention today.", draft: { how: "daily", times: ["08:00"] } },
  { label: "Weekday follow-ups", title: "Sales follow-ups", what: "List who needs a follow-up and draft each message.", draft: { how: "daily", times: ["09:00"], days: [1, 2, 3, 4, 5] } },
  { label: "3 posts a day", title: "Social posts", what: "Draft a short social post for our business.", draft: { how: "daily", times: ["10:00", "14:00", "18:00"] } },
  { label: "Every 2 hours", title: "Inbox check", what: "Check new customer messages and draft replies.", draft: { how: "every", amount: 2, unit: "hours" } },
  { label: "Monday report", title: "Weekly report", what: "Write the weekly report: what was done, what is next, what is at risk.", draft: { how: "daily", times: ["09:00"], days: [1] } },
  { label: "Month end", title: "Month-end summary", what: "Summarise this month's income, costs and open invoices.", draft: { how: "monthly", monthBy: "date", day: -1, times: ["17:00"] } },
  { label: "First Monday", title: "Monthly plan", what: "Plan this month's goals and tasks.", draft: { how: "monthly", monthBy: "weekday", week: 1, weekday: 1, times: ["09:00"] } },
  { label: "Every quarter", title: "Quarterly review", what: "Review the last quarter and propose changes.", draft: { how: "monthly", monthBy: "date", day: 1, months: [1, 4, 7, 10], times: ["09:00"] } },
  { label: "Once a year", title: "Yearly renewals", what: "List the licences, domains and contracts to renew this year.", draft: { how: "monthly", monthBy: "date", day: 2, months: [1], times: ["09:00"] } },
  { label: "Only if something happens", title: "Sales watch", what: "Compare this week's sales with last week's.", condition: "sales fell", draft: { how: "daily", times: ["18:00"] } },
];
