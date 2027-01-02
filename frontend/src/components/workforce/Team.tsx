"use client";
/** The company: AI cats and real people, as faces, rooms or an organisation chart, and how to invite people. */
import { useState } from "react";
import { PREVIEW_URL, workforce, type Account, type Employee, type Overview, type Person } from "./api";
import { CatFace } from "./CatFace";
import { catState } from "./states";
import type { Call } from "./useWorkforce";
import styles from "./workforce.module.css";

interface Node { key: string; parent: string | null; person?: Person; employee?: Employee }

export function TeamView({ data, call, onOpen, onHire, reload }: { data: Overview; call: Call; onOpen: (id: string) => void; onHire: () => void; reload: () => void }) {
  const [view, setView] = useState<"rooms" | "chart">("rooms");
  const company = data.company!;
  const admin = company.role === "owner" || company.role === "admin";
  const staff = data.employees.filter((e) => e.status !== "retired");
  const ownerId = company.owner_id;
  const nodes: Node[] = [
    ...data.people.map((p): Node => ({ key: p.userId, person: p, parent: p.userId === ownerId ? null : p.manager_employee_id ?? p.manager_user_id ?? ownerId })),
    ...staff.map((e): Node => ({ key: e.id, employee: e, parent: e.manager_employee_id ?? e.manager_user_id ?? ownerId })),
  ];
  const keys = new Set(nodes.map((n) => n.key));
  // Anyone whose manager has left still shows, under the top.
  const children = (key: string | null) => nodes.filter((n) => (n.parent !== null && !keys.has(n.parent) ? null : n.parent) === key);
  const rooms = [...new Set(staff.map((e) => e.department))];

  const person = (p: Person) => (
    <div className={styles.node} data-kind="human">
      <span className={styles.initial}>{p.name.slice(0, 1).toUpperCase()}</span>
      <span><strong>{p.name}</strong> <span className={styles.human}>Human</span><br />{p.job_title || (p.role === "owner" ? "Company owner" : p.role)}{p.department ? ` · ${p.department}` : ""}</span>
    </div>
  );
  const cat = (e: Employee) => {
    const now = catState(e, data.tasks, data.projects);
    return (
      <button className={styles.node} data-kind="ai" onClick={() => onOpen(e.id)}>
        <CatFace id={e.character_id} label={`${e.name} the cat`} state={now.state} asleep={e.status === "paused"} />
        <span><strong>{e.name}</strong> <span className={styles.ai}>AI</span><br />{e.title} · {e.department}<br /><em data-state={now.state}>{now.label}</em></span>
      </button>
    );
  };
  const branch = (node: Node, depth: number): React.ReactNode => (
    <li key={node.key}>
      {node.person ? person(node.person) : cat(node.employee!)}
      {depth < 8 && children(node.key).length > 0 && <ul>{children(node.key).map((child) => branch(child, depth + 1))}</ul>}
    </li>
  );

  return (
    <section>
      <div className={styles.head}>
        <div><h2>{company.name}</h2><p className={styles.hint}>{data.people.length} human{data.people.length === 1 ? "" : "s"} · {staff.length} AI employee{staff.length === 1 ? "" : "s"}. Tap a cat to chat, set permissions or give it a task.</p></div>
        <div className={styles.chips}>
          <button aria-pressed={view === "rooms"} onClick={() => setView("rooms")}>Office rooms</button>
          <button aria-pressed={view === "chart"} onClick={() => setView("chart")}>Who reports to whom</button>
        </div>
      </div>

      {view === "chart" ? <ul className={styles.tree}>{children(null).map((n) => branch(n, 0))}</ul> : (
        <div className={styles.rooms}>
          {rooms.map((room) => (
            <section key={room} className={styles.room} aria-label={`${room} room`}>
              <h3>{room}</h3>
              {staff.filter((e) => e.department === room).map((e) => <div key={e.id}>{cat(e)}</div>)}
            </section>
          ))}
          {!rooms.length && <p className={styles.hint}>No AI employees yet. {admin && <button onClick={onHire}>Hire one</button>}</p>}
        </div>
      )}

      <People data={data} call={call} reload={reload} />

      {admin && (
        <details className={styles.item}>
          <summary>Make your own AI employee</summary>
          <form className={styles.form} onSubmit={async (e) => {
            e.preventDefault();
            const form = e.currentTarget, f = new FormData(form);
            await call(`/c/${company.id}/employees`, "POST", Object.fromEntries(f));
            form.reset();
          }}>
            <label>Name<input name="name" required maxLength={40} /></label>
            <label>Job title<input name="title" required maxLength={120} /></label>
            <label>Department<input name="department" required maxLength={60} /></label>
            <label>What should it do?<textarea name="instructions" required rows={4} /></label>
            <button className={styles.primary}>Create</button>
          </form>
        </details>
      )}
    </section>
  );
}

function People({ data, call, reload }: { data: Overview; call: Call; reload: () => void }) {
  const company = data.company!;
  const admin = company.role === "owner" || company.role === "admin";
  const staff = data.employees.filter((e) => e.status !== "retired");
  const ownerId = company.owner_id;
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<Account[] | null>(null);
  const [role, setRole] = useState<"member" | "viewer">("member");
  const [invited, setInvited] = useState<Set<string>>(new Set());
  const [link, setLink] = useState("");

  return (
    <section className={styles.item} aria-label="People">
      <h2>People</h2>
      <div className={styles.grid}>
        {data.people.map((p) => (
          <div key={p.userId} className={styles.node} data-kind="human">
            <span className={styles.initial}>{p.name.slice(0, 1).toUpperCase()}</span>
            <span><strong>{p.name}</strong><br />{p.job_title || p.role}</span>
          </div>
        ))}
      </div>

      {company.role === "owner" ? (
        <>
          <h3>Invite someone who uses Xroga</h3>
          <form className={styles.inline} onSubmit={async (e) => {
            e.preventDefault();
            setFound(null);
            try { setFound(await call<Account[]>(`/c/${company.id}/accounts?q=${encodeURIComponent(query.trim())}`, "GET", undefined, false)); } catch { /* shown by call */ }
          }}>
            <input aria-label="Their username or email" placeholder="Their username, or full email" value={query} onChange={(e) => { setQuery(e.target.value); setFound(null); }} required minLength={3} maxLength={120} />
            <select aria-label="What they can do" value={role} onChange={(e) => setRole(e.target.value as "member" | "viewer")}>
              <option value="member">Member: can give and do tasks</option>
              <option value="viewer">Viewer: can only look</option>
            </select>
            <button className={styles.primary}>Search</button>
          </form>
          {found && !found.length && <p className={styles.hint}>No Xroga account matches. Check the spelling, or send them the invite link below.</p>}
          {found?.map((account) => (
            <div key={account.id} className={styles.row}>
              <strong>{account.displayName || account.username}</strong>{account.username && <span className={styles.hint}>@{account.username}</span>}
              {account.alreadyMember ? <span className={styles.hint}>Already in your team</span>
                : invited.has(account.id) ? <span className={styles.good}>Invited. They accept it in Xroga.</span>
                  : <button className={styles.primary} onClick={async () => {
                    try { await call(`/c/${company.id}/accounts`, "POST", { userId: account.id, role }); setInvited(new Set(invited).add(account.id)); } catch { /* shown by call */ }
                  }}>Invite</button>}
            </div>
          ))}
          <h3>No account yet? Share a link</h3>
          <div className={styles.row}>
            <button onClick={async () => { const r = await call<{ path: string }>(`/c/${company.id}/invite`, "POST", { role }); setLink(window.location.origin + r.path); }}>Make a one-time link ({role})</button>
          </div>
          {link && (
            <p>Send this yourself (no email is sent; it works once, for 7 days): <code>{link}</code>{" "}
              <button onClick={() => void navigator.clipboard.writeText(link)}>Copy</button>
              {PREVIEW_URL && <> <button onClick={async () => { await workforce("/preview/join", "POST", { path: new URL(link).pathname }); setLink(""); reload(); }}>Preview only: accept it as Sara</button></>}
            </p>
          )}
        </>
      ) : <p className={styles.hint}>Only the company owner can invite people.</p>}

      {admin && data.people.length > 1 && (
        <details>
          <summary>Job titles and managers</summary>
          {data.people.filter((p) => p.userId !== ownerId).map((p) => (
            <form key={p.userId} className={styles.inline} onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget), boss = String(f.get("manager"));
              void call(`/c/${company.id}/people/${p.userId}`, "PATCH", { jobTitle: f.get("job"), department: f.get("department"), managerEmployeeId: boss.startsWith("e:") ? boss.slice(2) : null, managerUserId: boss.startsWith("u:") ? boss.slice(2) : null });
            }}>
              <strong>{p.name}</strong>
              <input name="job" aria-label={`${p.name} job title`} placeholder="Job title" defaultValue={p.job_title} />
              <input name="department" aria-label={`${p.name} department`} placeholder="Department" defaultValue={p.department} />
              <select name="manager" aria-label={`${p.name} manager`} defaultValue={p.manager_employee_id ? `e:${p.manager_employee_id}` : `u:${p.manager_user_id ?? ownerId}`}>
                {data.people.filter((x) => x.userId !== p.userId).map((x) => <option key={x.userId} value={`u:${x.userId}`}>{x.name} (human)</option>)}
                {staff.map((x) => <option key={x.id} value={`e:${x.id}`}>{x.name} (AI)</option>)}
              </select>
              <button>Save</button>
            </form>
          ))}
        </details>
      )}
    </section>
  );
}
