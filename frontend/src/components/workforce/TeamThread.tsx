"use client";
/**
 * What was asked with "@name" in the Workspace composer, and the answer, right in the conversation. Only the ids of what
 * was asked are kept in this tab; the words, status and results are read from the server.
 */
import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { CatFace } from "./CatFace";
import type { Asked } from "./send";
import { catState } from "./states";
import { restoreTeamThread, useTeamThread } from "./threadStore";
import { useWorkforce } from "./useWorkforce";
import styles from "./workforce.module.css";

export function TeamThread() {
  const asked = useTeamThread((state) => state.asked);
  const drop = useTeamThread((state) => state.drop);
  useEffect(restoreTeamThread, []);
  return asked.length ? <Thread asked={asked} drop={drop} /> : null;
}

function Thread({ asked, drop }: { asked: Asked[]; drop: (projectId: string) => void }) {
  const { data, call, reload } = useWorkforce(true, asked.at(-1)!.previewUser);
  const setChatPrefill = useAppStore((s) => s.setChatPrefill);
  const end = useRef<HTMLDivElement>(null);
  const last = asked.at(-1)!.projectId;
  useEffect(() => { void reload(); }, [last, reload]);
  const answered = data?.projects?.find((p) => p.id === last)?.status;
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [last, answered]);
  const admin = data?.company?.role === "owner" || data?.company?.role === "admin";

  return (
    <div className={`${styles.root} ${styles.inline2}`} aria-live="polite">
      {asked.map((one) => {
        const project = data?.projects?.find((p) => p.id === one.projectId);
        const tasks = data?.tasks?.filter((t) => t.project_id === one.projectId) ?? [];
        const who = data?.employees?.find((e) => e.id === one.employeeId)
          ?? data?.employees?.find((e) => e.id === project?.manager_employee_id);
        const result = project?.deliverable ?? (tasks.length === 1 ? tasks[0]!.result ?? tasks[0]!.note : project?.note) ?? "";
        const status = project?.status ?? "planning";
        const waiting = tasks.find((t) => t.status === "waiting_approval" && t.proposal);
        return (
          <div key={one.projectId} className={styles.exchange}>
            <div className={styles.bubble} data-mine="true"><p>{one.text}</p></div>
            <div className={styles.reply}>
              <CatFace id={who?.character_id ?? "navy-director"} label="" state={who && data ? catState(who, data.tasks, data.projects).state : "idle"} />
              <div className={styles.bubble}>
                <p><strong>{who?.name ?? "Your team"}</strong> <span data-status={status}>{status.replace("_", " ")}</span>
                  <button type="button" className={styles.drop} aria-label="Remove from this view" onClick={() => drop(one.projectId)}><X size={13} aria-hidden="true" /></button></p>
                {tasks.length > 1 && status !== "done" && <ul>{tasks.map((t) => <li key={t.id}><span data-status={t.status}>{t.status.replace("_", " ")}</span> {t.title}</li>)}</ul>}
                {result ? <p>{result}</p> : <p className={styles.dots}>•••</p>}
                {waiting && admin && data?.company && (
                  <div className={styles.row}>
                    <span>Approve: {waiting.proposal!.summary}</span>
                    <button className={styles.primary} onClick={() => call(`/c/${data.company!.id}/tasks/${waiting.id}/decide`, "POST", { approve: true })}>Approve</button>
                    <button onClick={() => call(`/c/${data.company!.id}/tasks/${waiting.id}/decide`, "POST", { approve: false })}>Reject</button>
                  </div>
                )}
                {status === "done" && result && (
                  <div className={styles.row}>
                    <button onClick={() => setChatPrefill(`Here is work from ${who?.name ?? "my AI team"}:\n\n${result}\n\n`)}>Use in chat</button>
                    <button onClick={() => void navigator.clipboard.writeText(result)}>Copy</button>
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })}
      <div ref={end} />
    </div>
  );
}
