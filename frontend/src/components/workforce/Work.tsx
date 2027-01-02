"use client";
import type { Overview, Project, Task } from "./api";
import { SchedulePanel } from "./Schedules";
import type { Call } from "./useWorkforce";
import styles from "./workforce.module.css";

const who = (data: Overview, task: Task) => data.employees.find((e) => e.id === task.assignee_employee_id)?.name
  ?? data.people.find((p) => p.userId === task.assignee_user_id)?.name ?? "Unassigned";
const words = (status: string) => status.replace("_", " ");

export function ProjectsView({ data, call }: { data: Overview; call: Call }) {
  const company = data.company!;
  const admin = company.role === "owner" || company.role === "admin";
  const active = data.employees.filter((e) => e.status === "active");
  const canWork = company.role !== "viewer";
  return (
    <section>
      {canWork && (
        <details className={styles.item}>
          <summary>Assign with app steps, or to a person</summary>
          <form className={styles.form} onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget, f = new FormData(form), [kind, id] = String(f.get("who")).split(":");
            await call(`/c/${company.id}/tasks`, "POST", {
              title: f.get("title"), instructions: f.get("instructions"), ...(kind === "e" ? { employeeId: id } : { userId: id }),
              ...(f.get("read") ? { read: f.get("read") } : {}), ...(f.get("action") ? { action: f.get("action") } : {}),
            });
            form.reset();
          }}>
            <label>Who
              <select name="who" required>
                {active.map((x) => <option key={x.id} value={`e:${x.id}`}>{x.name} — {x.title} (AI)</option>)}
                {data.people.filter((p) => p.role !== "viewer").map((p) => <option key={p.userId} value={`u:${p.userId}`}>{p.name} (human)</option>)}
              </select>
            </label>
            <label>Title<input name="title" required maxLength={120} /></label>
            <label>What to do<textarea name="instructions" required rows={3} /></label>
            {admin && <label>Read from an app first (optional)<input name="read" placeholder="Get the newest 10 leads from HubSpot" /></label>}
            {admin && <label>Then do in an app (optional)<input name="action" placeholder="Add a row to the sheet <link> with the summary" /></label>}
            <button className={styles.primary}>Assign</button>
          </form>
        </details>
      )}

      {!data.projects.length && <p className={styles.hint}>Nothing yet. Give your first task from Home.</p>}
      {data.projects.map((p) => <ProjectCard key={p.id} data={data} project={p} call={call} />)}
    </section>
  );
}

export function ProjectCard({ data, project, call, onUse }: { data: Overview; project: Project; call: Call; onUse?: (text: string) => void }) {
  const company = data.company!;
  const admin = company.role === "owner" || company.role === "admin";
  const tasks = data.tasks.filter((t) => t.project_id === project.id);
  const open = !["done", "failed", "cancelled"].includes(project.status);
  return (
    <article className={styles.item}>
      <h3><span data-status={project.status}>{words(project.status)}</span> {project.objective}</h3>
      {project.note && <p className={styles.hint}>{project.note}</p>}
      <ol className={styles.steps}>
        {tasks.map((t) => (
          <li key={t.id}>
            <span data-status={t.status}>{words(t.status)}</span> <strong>{who(data, t)}</strong> — {t.title}
            {t.feedback && <p className={styles.hint}>Sent back by the reviewer: {t.feedback}</p>}
            {(t.result || t.note) && <details><summary>See work</summary><pre>{t.result}{t.note && !t.result?.includes(t.note) ? `\n\n${t.note}` : ""}</pre></details>}
            {t.status === "waiting_person" && (t.assignee_user_id === data.me || admin) && (
              <form className={styles.form} onSubmit={(e) => { e.preventDefault(); void call(`/c/${company.id}/tasks/${t.id}/submit`, "POST", { result: new FormData(e.currentTarget).get("result") }); }}>
                <label>Instructions: {t.instructions}<textarea name="result" rows={3} required placeholder="Your result" /></label>
                <button className={styles.primary}>Hand in</button>
              </form>
            )}
          </li>
        ))}
        {!tasks.length && <li className={styles.hint}>The lead is planning the assignments…</li>}
      </ol>
      {project.deliverable && <div className={styles.deliverable}><h4>Delivery</h4><pre>{project.deliverable}</pre></div>}
      <div className={styles.row}>
        {open && (admin || project.created_by === data.me) && <button onClick={() => call(`/c/${company.id}/projects/${project.id}/cancel`, "POST", {})}>Cancel</button>}
        {project.status === "failed" && admin && <button onClick={() => call(`/c/${company.id}/projects/${project.id}/retry`, "POST", {})}>Retry</button>}
        {project.deliverable && <button onClick={() => navigator.clipboard.writeText(project.deliverable!)}>Copy delivery</button>}
        {project.deliverable && onUse && <button className={styles.primary} onClick={() => onUse(project.deliverable!)}>Use in chat</button>}
      </div>
    </article>
  );
}

export function ApprovalsView({ data, call }: { data: Overview; call: Call }) {
  const company = data.company!;
  const admin = company.role === "owner" || company.role === "admin";
  const waiting = data.tasks.filter((t) => t.status === "waiting_approval" && t.proposal);
  return (
    <section>
      <h2>Approvals</h2>
      {!waiting.length && <p className={styles.hint}>Nothing is waiting for you.</p>}
      {waiting.map((t) => (
        <article key={t.id} className={styles.item}>
          <h3>{who(data, t)} asks to: {t.proposal!.summary}</h3>
          <p>App: {t.proposal!.app} · Task: {t.title}</p>
          <details open><summary>Exactly what will be sent</summary><pre>{JSON.stringify(t.proposal!.arguments, null, 2)}</pre></details>
          {admin ? (
            <div className={styles.row}>
              <button className={styles.primary} onClick={() => call(`/c/${company.id}/tasks/${t.id}/decide`, "POST", { approve: true })}>Approve and do it</button>
              <button onClick={() => call(`/c/${company.id}/tasks/${t.id}/decide`, "POST", { approve: false })}>Reject</button>
            </div>
          ) : <p className={styles.hint}>Only the owner or an admin can decide.</p>}
        </article>
      ))}
    </section>
  );
}

export function SchedulesView({ data, call }: { data: Overview; call: Call }) {
  return (
    <section>
      <h2>Schedules</h2>
      <SchedulePanel data={data} call={call} />
    </section>
  );
}

export function ActivityView({ data }: { data: Overview }) {
  const active = data.employees.filter((e) => e.status !== "retired");
  return (
    <section>
      <h2>Performance this month</h2>
      <div className={styles.tableWrap}>
        <table>
          <thead><tr><th>Employee</th><th>Tasks used</th><th>Limit</th><th>Finished</th><th>Failed</th></tr></thead>
          <tbody>
            {active.map((e) => {
              const mine = data.tasks.filter((t) => t.assignee_employee_id === e.id);
              return <tr key={e.id}><td>{e.name} · {e.title}</td><td>{data.used[e.id] ?? 0}</td><td>{e.monthly_task_limit}</td><td>{mine.filter((t) => t.status === "done").length}</td><td>{mine.filter((t) => t.status === "failed").length}</td></tr>;
            })}
          </tbody>
        </table>
      </div>
      <p className={styles.hint}>Finished and failed cover the 50 most recent projects. Money spent is on your Xroga billing page; it is not split by employee yet.</p>
      <h2>Activity</h2>
      <ul>{data.events.filter((e) => e.kind !== "task_run").map((e) => <li key={e.id}><time>{new Date(e.created_at).toLocaleString()}</time> — {e.detail}</li>)}</ul>
    </section>
  );
}
