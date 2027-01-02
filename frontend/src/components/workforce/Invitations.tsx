"use client";
import type { Overview } from "./api";
import type { Call } from "./useWorkforce";
import styles from "./workforce.module.css";

/** Invitations waiting for the signed-in account. Accepting joins that Xroga team and shows its company. */
export function Invitations({ data, call, choose }: { data: Overview; call: Call; choose: (companyId: string) => Promise<void> }) {
  // Someone who already has a company is taken to the one they just joined.
  async function accept(id: string) {
    try {
      const before = new Set(data.companies.map((company) => company.id));
      await call(`/invitations/${id}`, "POST", { accept: true }, false);
      const joined = (await call<Overview>("/", "GET", undefined, false)).companies.find((company) => !before.has(company.id));
      await choose(joined?.id ?? data.company?.id ?? "");
    } catch { /* shown by call */ }
  }
  return (
    <>
      {data.invitations.map((invite) => (
        <div key={invite.id} className={styles.banner} role="status">
          <strong>{invite.invitedBy}</strong> invited you to <strong>{invite.teamName}</strong> as {invite.role}.
          <div className={styles.row}>
            <button className={styles.primary} onClick={() => void accept(invite.id)}>Accept</button>
            <button onClick={() => call(`/invitations/${invite.id}`, "POST", { accept: false })}>Decline</button>
          </div>
        </div>
      ))}
    </>
  );
}
