"use client";
/** "AI team" in the Workspace: give work, follow it, approve and use the results without leaving the Workspace. */
import { useState } from "react";
import Link from "next/link";
import { useAppStore } from "@/store/useAppStore";
import { WORKFORCE_ON } from "./api";
import { AskBox } from "./AskBox";
import { Onboarding } from "./Onboarding";
import { CatFace } from "./CatFace";
import { Dialog } from "./Dialog";
import { Invitations } from "./Invitations";
import { useWorkforce } from "./useWorkforce";
import { ApprovalsView, ProjectCard } from "./Work";
import styles from "./workforce.module.css";

export function WorkforcePanel() {
  const [open, setOpen] = useState(false);
  if (!WORKFORCE_ON) return null;
  return (
    <>
      <button type="button" className={styles.launch} onClick={() => setOpen(true)} title="AI team: give work to your AI employees" aria-label="AI team" aria-haspopup="dialog">
        <CatFace id="navy-director" label="" />
        <span>AI team</span>
      </button>
      {open && <Panel onClose={() => setOpen(false)} />}
    </>
  );
}

function Panel({ onClose }: { onClose: () => void }) {
  const { signedIn, data, market, error, call, choose } = useWorkforce(true);
  const [target, setTarget] = useState("");
  const setChatPrefill = useAppStore((s) => s.setChatPrefill);
  const company = data?.company ?? null;
  const approvals = data?.tasks?.some((t) => t.status === "waiting_approval");
  return (
    <Dialog label="AI team" onClose={onClose}>
      <h2>Your AI team</h2>
      <p><Link href="/employees">Open AI Employees</Link> to hire, invite people and set permissions.</p>
      {!signedIn ? <p><Link className={styles.primary} href="/auth/login?next=/workspace">Sign in to use your AI team</Link></p> : (
        <>
          {error && <p role="alert" className={styles.error}>{error}</p>}
          {!data ? (!error && <p className={styles.hint}>Loading…</p>) : (
            <>
              <Invitations data={data} call={call} choose={choose} />
              {!company && market ? (
                <Onboarding data={data} market={market} call={call} onDone={(id) => void choose(id)} />
              ) : !company || !data.employees.some((e) => e.status === "active") ? (
                <div className={styles.start}>
                  <CatFace id="cardigan-cream" label="A cat waiting to welcome your first hire" />
                  <div><p>You have no AI employees yet.</p><Link className={styles.primary} href="/employees">Hire your team</Link></div>
                </div>
              ) : (
                <>
                  <AskBox data={data} market={market} call={call} target={target} onTarget={setTarget} />
                  {approvals && <ApprovalsView data={data} call={call} />}
                  <h3>Recent work</h3>
                  {!data.projects.length && <p className={styles.hint}>Nothing yet. Send your first task above.</p>}
                  {data.projects.slice(0, 5).map((p) => (
                    <ProjectCard key={p.id} data={data} project={p} call={call}
                      onUse={(text) => { setChatPrefill(`Here is work from my AI team:\n\n${text}\n\n`); onClose(); }} />
                  ))}
                </>
              )}
            </>
          )}
        </>
      )}
    </Dialog>
  );
}
