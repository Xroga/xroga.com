"use client";
/** The front of AI Employees: one chat bar, your crew around it, and only what needs you. */
import Link from "next/link";
import { Bell, PenLine, Plus } from "lucide-react";
import type { Marketplace, Overview } from "./api";
import { AskBox } from "./AskBox";
import { CatFace } from "./CatFace";
import { catState } from "./states";
import { ProjectCard } from "./Work";
import type { Call } from "./useWorkforce";
import styles from "./workforce.module.css";

const ORBIT = ["nerd-grey", "blazer-ginger", "navy-director", "labcoat-white", "apron-green"];

export function HomeView({ data, market, call, target, onTarget, onOpen, onHire, go, previewUser }: {
  data: Overview; market: Marketplace; call: Call; target: string; onTarget: (id: string) => void; onOpen: (id: string) => void;
  onHire?: (templateIds: string[]) => void; go: (where: "Team" | "Hire" | "Projects" | "Approvals") => void; previewUser: string;
}) {
  const company = data.company;
  const admin = company?.role === "owner" || company?.role === "admin";
  const staff = data.employees?.filter((e) => e.status !== "retired") ?? [];
  const approvals = data.tasks?.filter((t) => t.status === "waiting_approval").length ?? 0;
  const mine = data.tasks?.filter((t) => t.status === "waiting_person" && t.assignee_user_id === data.me).length ?? 0;
  const recent = data.projects?.slice(0, 3) ?? [];
  return (
    <section>
      <div className={styles.hero}>
        <div className={styles.orbit} aria-hidden="true">
          {(staff.length ? staff.slice(0, 5).map((e) => e.character_id) : ORBIT).map((id, i) => <span key={`${id}${i}`}><CatFace id={id} label="" /></span>)}
        </div>
        <h2>{staff.length ? "What should your crew do?" : "Your AI crew, ready when you are"}</h2>
        <AskBox data={data} market={market} call={call} target={target} onTarget={onTarget} onHire={admin ? onHire : undefined} previewUser={previewUser} />
        {!staff.length && admin && <button className={styles.primary} onClick={() => go("Hire")}>Choose your crew</button>}
      </div>

      {(approvals > 0 || mine > 0) && (
        <div className={styles.row}>
          {approvals > 0 && <button className={styles.alert} onClick={() => go("Approvals")}><Bell size={14} aria-hidden="true" /> {approvals} waiting for {admin ? "your" : "an"} OK</button>}
          {mine > 0 && <button className={styles.alert} onClick={() => go("Projects")}><PenLine size={14} aria-hidden="true" /> {mine} task{mine === 1 ? "" : "s"} for you</button>}
        </div>
      )}

      {staff.length > 0 && (
        <>
          <h2>Your crew</h2>
          <div className={styles.faces}>
            {staff.map((e) => {
              const now = catState(e, data.tasks, data.projects);
              return (
                <button key={e.id} onClick={() => onOpen(e.id)}>
                  <CatFace id={e.character_id} label={`${e.name} the cat, ${now.label}`} state={now.state} asleep={e.status === "paused"} />
                  <strong>{e.name}</strong><span>{e.title}</span><em data-state={now.state}>{now.label}</em>
                </button>
              );
            })}
            {admin && <button onClick={() => go("Hire")} className={styles.add}><Plus size={28} aria-hidden="true" />Hire more</button>}
          </div>
        </>
      )}

      {recent.length > 0 && (
        <>
          <div className={styles.head}><h2>Latest work</h2><button onClick={() => go("Projects")}>All work</button></div>
          {recent.map((p) => <ProjectCard key={p.id} data={data} project={p} call={call} />)}
        </>
      )}

      {staff.length > 0 && (
        <p className={styles.tip}>
          In the <Link href="/workspace">Workspace</Link>, type <code>@{staff[0]!.name}</code> or <code>@team</code> and the answer appears right there.
        </p>
      )}
    </section>
  );
}
