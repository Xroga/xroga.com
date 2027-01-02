"use client";
/**
 * One employee's own page: talk and give work on the left, watch its computer on the right. Every message, result,
 * schedule and setting shown is read from the server; nothing is scripted.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUp, BookOpen, CalendarClock, Monitor, Play, Plug, Settings, Sparkles } from "lucide-react";
import type { Employee, Level, Marketplace, Note, Overview } from "./api";
import { CatFace } from "./CatFace";
import { lookOf } from "./characters";
import { catState } from "./states";
import { giveWork } from "./send";
import { SchedulePanel } from "./Schedules";
import { describeSchedule } from "./scheduleText";
import { CHANGED, type Call } from "./useWorkforce";
import styles from "./workforce.module.css";

const TABS = [["Now", Monitor], ["Jobs", Sparkles], ["Apps", Plug], ["Schedule", CalendarClock], ["Knowledge", BookOpen], ["Settings", Settings]] as const;
export const LEVEL_LABEL: Record<Level, string> = { read: "Can only read", draft: "Prepares changes, you approve each", act: "Does everyday edits itself, asks for the rest" };
const COMMON_APPS = ["gmail", "googlecalendar", "googledrive", "googledocs", "googlesheets", "slack", "notion", "github", "hubspot", "linkedin", "shopify"];

export function Profile({ data, employee, market, call, previewUser, onBack, onOpen }: {
  data: Overview; employee: Employee; market: Marketplace; call: Call; previewUser: string; onBack: () => void; onOpen: (id: string) => void;
}) {
  const [tab, setTab] = useState<(typeof TABS)[number][0]>("Now");
  const [notes, setNotes] = useState<Note[]>([]);
  const [text, setText] = useState("");
  const [justChat, setJustChat] = useState(false);
  const [sending, setSending] = useState(false);
  const thread = useRef<HTMLDivElement>(null);
  const company = data.company!;
  const admin = company.role === "owner" || company.role === "admin";
  const canAsk = company.role !== "viewer" && employee.status === "active";
  const base = `/c/${company.id}/employees/${employee.id}`;
  const load = useCallback(() => { call<{ notes: Note[] }>(base, "GET", undefined, false).then((r) => setNotes(r.notes)).catch(() => undefined); }, [base, call]);
  useEffect(load, [load]);

  const now = catState(employee, data.tasks, data.projects);
  const template = market.templates.find((t) => t.id === employee.template_id);
  const tasks = data.tasks.filter((t) => t.assignee_employee_id === employee.id).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const duties = data.duties.filter((d) => d.employee_id === employee.id);
  const current = now.task ?? tasks.at(-1);
  const patch = (body: Record<string, unknown>) => call(base, "PATCH", body);

  // Chat messages and assignments in the order they happened.
  const lines = [
    ...notes.filter((n) => n.kind.startsWith("chat")).map((n) => ({ key: n.id, at: n.created_at, mine: n.kind === "chat_person", text: n.text, status: "" })),
    ...tasks.flatMap((t) => [
      { key: `${t.id}q`, at: t.created_at, mine: true, text: t.title, status: "" },
      { key: `${t.id}a`, at: `${t.created_at}~`, mine: false, text: t.result ?? t.note ?? "", status: t.status },
    ]),
  ].sort((a, b) => a.at.localeCompare(b.at));

  useEffect(() => { thread.current?.scrollTo({ top: thread.current.scrollHeight }); }, [lines.length, sending, current?.status]);

  async function send(said: string, chat: boolean) {
    if (!said.trim() || sending || !canAsk) return;
    setSending(true);
    try {
      if (chat) { await call(`${base}/chat`, "POST", { message: said.trim() }); load(); }
      else { await giveWork(company.id, employee.id, said.trim(), previewUser); window.dispatchEvent(new CustomEvent(CHANGED)); }
      setText("");
    } catch { /* shown by call */ }
    setSending(false);
  }
  const schedule = (title: string, instructions: string, time: string) =>
    call(`/c/${company.id}/duties`, "POST", { employeeId: employee.id, title: title.slice(0, 120), instructions, repeat: { kind: "daily", time }, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone });

  return (
    <section>
      <div className={styles.crewbar}>
        <button onClick={onBack} aria-label="Back"><ArrowLeft size={16} aria-hidden="true" /></button>
        {data.employees.filter((e) => e.status !== "retired").map((e) => (
          <button key={e.id} aria-current={e.id === employee.id ? "page" : undefined} onClick={() => onOpen(e.id)}>
            <CatFace id={e.character_id} label="" />
            <span><strong>{e.title}</strong><em data-state={catState(e, data.tasks, data.projects).state}>{catState(e, data.tasks, data.projects).label}</em></span>
          </button>
        ))}
      </div>

      <div className={styles.desk}>
        <div className={styles.pane}>
          <header className={styles.paneHead}>
            <CatFace id={employee.character_id} state={sending ? "talking" : now.state} asleep={employee.status === "paused"} label={`${employee.name} the cat, ${now.label}`} />
            <div><h2>{employee.name} <span className={styles.ai}>AI</span></h2><p className={styles.hint}>{employee.title} · {lookOf(employee.character_id).vibe}</p></div>
            <em data-state={now.state} className={styles.badge}>{now.label}</em>
          </header>
          <div className={styles.thread} ref={thread} aria-live="polite">
            {!lines.length && <p className={styles.hint}>Say what you need. {employee.name} does it and answers here.</p>}
            {lines.map((line) => (
              <div key={line.key} data-mine={line.mine || undefined} className={styles.bubble}>
                {line.status && line.status !== "done" && <span data-status={line.status}>{line.status.replace("_", " ")}</span>}
                {line.text && <p>{line.text}</p>}
              </div>
            ))}
            {duties.map((d) => (
              <div key={d.id} className={styles.duty}>
                <strong>Responsibility assigned</strong>
                <dl className={styles.facts}><dt>What</dt><dd>{d.title}</dd><dt>When</dt><dd>{describeSchedule(d.repeat)}{d.enabled ? "" : " (paused)"}</dd><dt>Asks before</dt><dd>Changing or sending anything</dd></dl>
              </div>
            ))}
            {sending && <div className={styles.bubble}><p className={styles.dots}>•••</p></div>}
          </div>
          {canAsk ? (
            <form className={styles.bar} onSubmit={(e) => { e.preventDefault(); void send(text, justChat); }}>
              <textarea aria-label={`Message ${employee.name}`} rows={2} value={text} maxLength={8000} onChange={(e) => setText(e.target.value)}
                placeholder={justChat ? `Ask ${employee.name} something…` : template?.jobs[0]?.ask ?? `Tell ${employee.name} what to do…`}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(text, justChat); } }} />
              <div className={styles.barRow}>
                <div className={styles.switch} role="radiogroup" aria-label="Send as">
                  <button type="button" role="radio" aria-checked={!justChat} onClick={() => setJustChat(false)}>Do it</button>
                  <button type="button" role="radio" aria-checked={justChat} onClick={() => setJustChat(true)}>Just chat</button>
                </div>
                <button className={styles.send} disabled={sending || !text.trim()} aria-label="Send"><ArrowUp size={18} aria-hidden="true" /></button>
              </div>
            </form>
          ) : <p className={styles.hint}>{employee.status === "active" ? "You can watch the work here." : `${employee.name} is ${employee.status}.`}</p>}
        </div>

        <div className={styles.pane}>
          <div className={styles.dotsBar}><i /><i /><i /><strong>{employee.name}&apos;s computer</strong></div>
          <div className={styles.paneTabs} role="tablist">
            {TABS.map(([name, Icon]) => <button key={name} role="tab" aria-selected={tab === name} onClick={() => setTab(name)}><Icon size={14} aria-hidden="true" />{name}</button>)}
          </div>
          <div className={styles.screen}>
            {tab === "Now" && (current ? (
              <>
                <p><span data-status={current.status}>{current.status.replace("_", " ")}</span> <strong>{current.title}</strong></p>
                <pre>{current.result ?? current.note ?? "Working on it…"}</pre>
                {current.status === "waiting_approval" && current.proposal && (admin ? (
                  <div className={styles.duty}>
                    <strong>Needs your OK · {current.proposal.app}</strong>
                    <p>{current.proposal.summary}</p>
                    <div className={styles.row}>
                      <button className={styles.primary} onClick={() => call(`/c/${company.id}/tasks/${current.id}/decide`, "POST", { approve: true })}>Approve</button>
                      <button onClick={() => call(`/c/${company.id}/tasks/${current.id}/decide`, "POST", { approve: false })}>Reject</button>
                    </div>
                  </div>
                ) : <p className={styles.hint}>Waiting for the owner or an admin.</p>)}
                <div className={styles.row}>
                  {current.result && <button onClick={() => void navigator.clipboard.writeText(current.result!)}>Copy result</button>}
                  {current.result && <Link href="/workspace">Open Workspace</Link>}
                </div>
              </>
            ) : (
              <div className={styles.idle}><CatFace id={employee.character_id} label="" /><strong>No work yet</strong><span>Give a job and it shows up here as it happens.</span></div>
            ))}

            {tab === "Jobs" && (
              <div className={styles.jobs}>
                {template?.jobs.map((j) => (
                  <article key={j.ask}>
                    <p>{j.ask}</p>
                    <div className={styles.row}>
                      <button className={styles.primary} disabled={!canAsk || sending} onClick={() => { setTab("Now"); void send(j.ask, false); }}><Play size={13} aria-hidden="true" /> Run</button>
                      {admin && <button onClick={() => schedule(j.title, j.ask, j.daily ?? "09:00")}><CalendarClock size={13} aria-hidden="true" /> Daily {j.daily ?? "09:00"}</button>}
                    </div>
                  </article>
                ))}
                {!template && <p className={styles.hint}>A custom employee has no ready-made jobs. Type one in the chat, or add a schedule.</p>}
              </div>
            )}

            {tab === "Apps" && (
              <form className={styles.form} key={`${employee.apps.join()}${employee.level}`} onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                void patch({ level: f.get("level"), apps: [...f.getAll("app"), ...String(f.get("more")).split(",")].map((a) => String(a).trim()).filter(Boolean) });
              }}>
                <fieldset disabled={!admin}>
                  <legend>Apps {employee.name} may use</legend>
                  <div className={styles.appGrid}>
                    {[...new Set([...employee.apps, ...(template?.apps ?? []), ...COMMON_APPS])].map((app) => <label key={app}><input type="checkbox" name="app" value={app} defaultChecked={employee.apps.includes(app)} />{app}</label>)}
                  </div>
                  <label>Any other Composio app (comma separated)<input name="more" placeholder="trello, zoom" /></label>
                </fieldset>
                <fieldset disabled={!admin}>
                  <legend>What it may do</legend>
                  {(Object.keys(LEVEL_LABEL) as Level[]).map((level) => <label key={level} className={styles.choice}><input type="radio" name="level" value={level} defaultChecked={employee.level === level} />{LEVEL_LABEL[level]}</label>)}
                </fieldset>
                {admin && <button className={styles.primary}>Save</button>}
                <p className={styles.hint}>An app also has to be connected: <Link href="/dashboard/integrations">connect apps</Link>. Money is never moved.</p>
              </form>
            )}

            {tab === "Schedule" && <SchedulePanel data={data} call={call} employee={employee} />}

            {tab === "Knowledge" && (
              <>
                {notes.filter((n) => n.kind === "knowledge" || n.kind === "memory").map((n) => (
                  <p key={n.id} className={styles.item}><strong>{n.kind === "knowledge" ? "Knows" : "Remembers"}:</strong> {n.text}{" "}
                    {admin && <button onClick={async () => { await call(`/c/${company.id}/notes/${n.id}`, "DELETE"); load(); }}>Forget</button>}
                  </p>
                ))}
                {admin && (
                  <form className={styles.form} onSubmit={async (e) => {
                    e.preventDefault();
                    const form = e.currentTarget, f = new FormData(form);
                    await call(`${base}/notes`, "POST", { kind: f.get("kind"), text: f.get("text") });
                    form.reset(); load();
                  }}>
                    <label>Train {employee.name}<textarea name="text" rows={4} required maxLength={8000} placeholder="Prices, policies, tone of voice, how you like things done…" /></label>
                    <label>Type<select name="kind"><option value="knowledge">Company knowledge</option><option value="memory">Something to remember</option></select></label>
                    <button className={styles.primary}>Add</button>
                  </form>
                )}
              </>
            )}

            {tab === "Settings" && (admin ? (
              <>
                <form className={styles.form} key={employee.id} onSubmit={(e) => {
                  e.preventDefault();
                  const f = new FormData(e.currentTarget);
                  const boss = String(f.get("manager"));
                  void patch({ name: f.get("name"), instructions: f.get("instructions"), monthlyTaskLimit: Number(f.get("limit")), ...(boss.startsWith("e:") ? { managerEmployeeId: boss.slice(2) } : { managerUserId: boss.slice(2) }) });
                }}>
                  <label>Name<input name="name" defaultValue={employee.name} maxLength={40} required /></label>
                  <label>How it should work<textarea name="instructions" defaultValue={employee.instructions} rows={5} required /></label>
                  <label>Reports to
                    <select name="manager" defaultValue={employee.manager_employee_id ? `e:${employee.manager_employee_id}` : `u:${employee.manager_user_id ?? data.people[0]?.userId}`}>
                      {data.people.map((p) => <option key={p.userId} value={`u:${p.userId}`}>{p.name} (human)</option>)}
                      {data.employees.filter((e) => e.id !== employee.id && e.status !== "retired").map((e) => <option key={e.id} value={`e:${e.id}`}>{e.name} (AI)</option>)}
                    </select>
                  </label>
                  <label>Tasks a month ({data.used[employee.id] ?? 0} used)<input name="limit" type="number" min={0} max={1000} defaultValue={employee.monthly_task_limit} /></label>
                  <button className={styles.primary}>Save</button>
                </form>
                <div className={styles.row}>
                  {employee.status === "active" ? <button onClick={() => patch({ status: "paused" })}>Pause</button> : <button onClick={() => patch({ status: "active" })}>Activate</button>}
                  <button onClick={() => call(`${base}/clone`, "POST", {})}>Clone</button>
                  {employee.status !== "retired" && <button onClick={() => { if (window.confirm(`Retire ${employee.name}? It stops working; its history stays.`)) void patch({ status: "retired" }).then(onBack); }}>Retire</button>}
                </div>
              </>
            ) : <p className={styles.hint}>Only the owner or an admin changes settings.</p>)}
          </div>
        </div>
      </div>
    </section>
  );
}
