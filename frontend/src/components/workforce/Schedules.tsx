"use client";
/** Recurring work: the list, one form for a new or changed schedule, and a guide with ready examples. */
import { useState } from "react";
import { CalendarClock, HelpCircle, Pause, Pencil, Play, Plus, Trash2, X } from "lucide-react";
import type { Duty, Employee, Overview } from "./api";
import { blank, DAYS, describeSchedule, EXAMPLES, MONTHS, toDraft, toRepeat, WEEKS, type Draft } from "./scheduleText";
import { CHANGED, type Call } from "./useWorkforce";
import styles from "./workforce.module.css";

const here = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const zones = () => (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.("timeZone") ?? [here()];
interface Words { title: string; what: string; condition: string; employeeId: string; timezone: string }

export function SchedulePanel({ data, call, employee }: { data: Overview; call: Call; employee?: Employee }) {
  const company = data.company!;
  const admin = company.role === "owner" || company.role === "admin";
  const active = data.employees.filter((e) => e.status === "active");
  const duties = employee ? data.duties.filter((d) => d.employee_id === employee.id) : data.duties;
  // "new", a duty's id while it is being changed, or nothing.
  const [editing, setEditing] = useState("");
  const [example, setExample] = useState<number | null>(null);
  const [started, setStarted] = useState("");
  const path = (id: string) => `/c/${company.id}/duties/${id}`;
  const canAdd = admin && (employee ? employee.status === "active" : active.length > 0);

  return (
    <section>
      {!duties.length && <p className={styles.hint}>No recurring work yet.</p>}
      {duties.map((d) => editing === d.id ? (
        <ScheduleForm key={d.id} data={data} call={call} employee={employee} duty={d} onClose={() => setEditing("")} />
      ) : (
        <article key={d.id} className={styles.item}>
          <strong>{d.title}</strong>
          <p>{employee ? "" : `${data.employees.find((e) => e.id === d.employee_id)?.name} · `}{describeSchedule(d.repeat)}</p>
          <p className={styles.hint}>{d.enabled && d.next_run_at ? `Next: ${new Date(d.next_run_at).toLocaleString()}` : "Paused"}{d.last_run_at ? ` · Last: ${new Date(d.last_run_at).toLocaleString()}` : ""} · {d.timezone}</p>
          {started === d.id && <p role="status">Started. Follow it in the chat of {data.employees.find((e) => e.id === d.employee_id)?.name} or in Work.</p>}
          {admin && (
            <div className={styles.row}>
              <button onClick={() => void call(`${path(d.id)}/run`, "POST").then(() => { setStarted(d.id); window.dispatchEvent(new CustomEvent(CHANGED)); }).catch(() => undefined)}><Play size={13} aria-hidden="true" /> Run now</button>
              <button onClick={() => { setEditing(d.id); setExample(null); }}><Pencil size={13} aria-hidden="true" /> Change</button>
              <button onClick={() => call(path(d.id), "PATCH", { enabled: !d.enabled })}>{d.enabled ? <Pause size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />} {d.enabled ? "Pause" : "Resume"}</button>
              <button onClick={() => call(path(d.id), "DELETE")}><Trash2 size={13} aria-hidden="true" /> Delete</button>
            </div>
          )}
        </article>
      ))}

      {canAdd && (editing === "new"
        ? <ScheduleForm key={`new${example}`} data={data} call={call} employee={employee} example={example} onClose={() => setEditing("")} />
        : (
          <>
            <button className={styles.primary} onClick={() => { setExample(null); setEditing("new"); }}><Plus size={14} aria-hidden="true" /> New schedule</button>
            <h3><CalendarClock size={14} aria-hidden="true" /> Start from an example</h3>
            <div className={styles.row}>
              {EXAMPLES.map((e, i) => <button key={e.label} onClick={() => { setExample(i); setEditing("new"); }}>{e.label}</button>)}
            </div>
          </>
        ))}

      <details className={styles.item}>
        <summary><HelpCircle size={14} aria-hidden="true" /> How schedules work</summary>
        <ul>
          <li><strong>Any rhythm:</strong> every 15 minutes or more, several times a day, chosen weekdays, a date or weekday each month, some months only, once a year, or one single time.</li>
          <li><strong>Any job:</strong> write what the employee should do in your own words. Add “Only report if” to hear about it only when that is true.</li>
          <li><strong>Change anything:</strong> press Change to edit the words, the employee, the times, the time zone or the end date. Pause, resume, delete or run it now at any time.</li>
          <li><strong>While you are away:</strong> it runs on the server. After an outage it runs once, not once for each missed time.</li>
          <li><strong>Your approval:</strong> anything an employee may not do by itself still waits for you, and money is never moved.</li>
        </ul>
      </details>
    </section>
  );
}

function ScheduleForm({ data, call, employee, duty, example = null, onClose }: {
  data: Overview; call: Call; employee?: Employee; duty?: Duty; example?: number | null; onClose: () => void;
}) {
  const company = data.company!;
  const active = data.employees.filter((e) => e.status === "active");
  const from = example === null ? null : EXAMPLES[example]!;
  const [draft, setDraft] = useState<Draft>(() => duty ? toDraft(duty.repeat) : { ...blank, ...from?.draft });
  const [words, setWords] = useState<Words>(() => ({
    title: duty?.title ?? from?.title ?? "", what: duty?.instructions ?? from?.what ?? "", condition: duty?.condition ?? from?.condition ?? "",
    employeeId: duty?.employee_id ?? employee?.id ?? active[0]!.id, timezone: duty?.timezone ?? here(),
  }));
  const [busy, setBusy] = useState(false);
  const set = (change: Partial<Draft>) => setDraft((d) => ({ ...d, ...change }));
  const say = (change: Partial<Words>) => setWords((w) => ({ ...w, ...change }));
  const toggle = (key: "days" | "months", n: number) => set({ [key]: draft[key].includes(n) ? draft[key].filter((x) => x !== n) : [...draft[key], n].sort((a, b) => a - b) });

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    const body = {
      employeeId: words.employeeId, title: (words.title.trim() || words.what.trim()).slice(0, 120), instructions: words.what.trim(),
      condition: words.condition.trim(), repeat: toRepeat(draft), timezone: words.timezone,
    };
    try {
      await call(duty ? `/c/${company.id}/duties/${duty.id}` : `/c/${company.id}/duties`, duty ? "PATCH" : "POST", duty ? body : { ...body, condition: body.condition || undefined });
      onClose();
    } catch { setBusy(false); /* shown by call */ }
  }

  return (
    <form className={styles.form} onSubmit={save}>
      <h3>{duty ? "Change schedule" : "New schedule"}</h3>
      {!employee && <label>Who<select value={words.employeeId} onChange={(e) => say({ employeeId: e.target.value })}>{active.map((x) => <option key={x.id} value={x.id}>{x.name} — {x.title}</option>)}</select></label>}
      <label>What to do<textarea value={words.what} onChange={(e) => say({ what: e.target.value })} required rows={3} maxLength={8000} placeholder="Write the weekly business report." /></label>
      <label>Name (optional)<input value={words.title} onChange={(e) => say({ title: e.target.value })} maxLength={120} /></label>
      <label>How often
        <select value={draft.how} onChange={(e) => set({ how: e.target.value as Draft["how"] })}>
          <option value="daily">Days of the week</option>
          <option value="monthly">Monthly, quarterly or yearly</option>
          <option value="every">Every so often</option>
          <option value="once">Just once</option>
        </select>
      </label>

      {draft.how === "daily" && (
        <>
          <fieldset>
            <legend>Days (none ticked means every day)</legend>
            <div className={styles.row}>{DAYS.map((name, i) => <label key={name} className={styles.choice}><input type="checkbox" checked={draft.days.includes(i)} onChange={() => toggle("days", i)} />{name.slice(0, 3)}</label>)}</div>
          </fieldset>
          <fieldset>
            <legend>Times</legend>
            <div className={styles.row}>
              {draft.times.map((time, i) => (
                <span key={i} className={styles.row}>
                  <input type="time" aria-label={`Time ${i + 1}`} value={time} required onChange={(e) => set({ times: draft.times.map((t, n) => n === i ? e.target.value : t) })} />
                  {draft.times.length > 1 && <button type="button" aria-label={`Remove time ${i + 1}`} onClick={() => set({ times: draft.times.filter((_, n) => n !== i) })}><X size={13} aria-hidden="true" /></button>}
                </span>
              ))}
              {draft.times.length < 12 && <button type="button" onClick={() => set({ times: [...draft.times, ["12:00", "17:00", "09:00", "14:00", "19:00", "07:00"].find((t) => !draft.times.includes(t)) ?? "00:00"] })}><Plus size={13} aria-hidden="true" /> Add a time</button>}
            </div>
          </fieldset>
        </>
      )}

      {draft.how === "monthly" && (
        <>
          <label>On<select value={draft.monthBy} onChange={(e) => set({ monthBy: e.target.value as Draft["monthBy"] })}><option value="date">a date</option><option value="weekday">a weekday</option></select></label>
          {draft.monthBy === "date" ? (
            <label>Date<select value={draft.day} onChange={(e) => set({ day: Number(e.target.value) })}>{Array.from({ length: 31 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}<option value={-1}>Last day</option></select></label>
          ) : (
            <div className={styles.row}>
              <label>Which<select value={draft.week} onChange={(e) => set({ week: Number(e.target.value) })}>{["1", "2", "3", "4", "-1"].map((w) => <option key={w} value={w}>{WEEKS[w]}</option>)}</select></label>
              <label>Day<select value={draft.weekday} onChange={(e) => set({ weekday: Number(e.target.value) })}>{DAYS.map((name, i) => <option key={name} value={i}>{name}</option>)}</select></label>
            </div>
          )}
          <fieldset>
            <legend>Months (none ticked means every month; tick one for yearly)</legend>
            <div className={styles.row}>{MONTHS.map((name, i) => <label key={name} className={styles.choice}><input type="checkbox" checked={draft.months.includes(i + 1)} onChange={() => toggle("months", i + 1)} />{name}</label>)}</div>
          </fieldset>
          <label>Time<input type="time" value={draft.times[0]} required onChange={(e) => set({ times: [e.target.value] })} /></label>
        </>
      )}

      {draft.how === "every" && (
        <div className={styles.row}>
          <label>Every<input type="number" min={draft.unit === "minutes" ? 15 : 1} value={draft.amount} required onChange={(e) => set({ amount: Number(e.target.value) })} /></label>
          <label>Unit<select value={draft.unit} onChange={(e) => set({ unit: e.target.value as Draft["unit"] })}>{["minutes", "hours", "days", "weeks"].map((u) => <option key={u} value={u}>{u}</option>)}</select></label>
        </div>
      )}
      {draft.how === "once" && <label>When (your time)<input type="datetime-local" value={draft.at} required onChange={(e) => set({ at: e.target.value })} /></label>}

      <label>Only report if (optional)<input value={words.condition} onChange={(e) => say({ condition: e.target.value })} maxLength={500} placeholder="sales fell compared with last week" /></label>
      {draft.how !== "once" && <label>Stop after (optional)<input type="date" value={draft.until} onChange={(e) => set({ until: e.target.value })} /></label>}
      {draft.how !== "once" && <label>Time zone<select value={words.timezone} onChange={(e) => say({ timezone: e.target.value })}>{[...new Set([words.timezone, "UTC", ...zones()])].map((z) => <option key={z} value={z}>{z}</option>)}</select></label>}
      <div className={styles.row}>
        <button className={styles.primary} disabled={busy}>{duty ? "Save changes" : "Schedule"}</button>
        <button type="button" onClick={onClose}>Cancel</button>
      </div>
    </form>
  );
}
