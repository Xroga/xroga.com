"use client";
/** /employees: a company of human members and AI cat employees. Everything shown is read from the server. */
import { useEffect, useState } from "react";
import { Builder } from "./Builder";
import Link from "next/link";
import { Home, ListChecks, MonitorUp, UserPlus, Users } from "lucide-react";
import { PREVIEW_URL } from "./api";
import { CatFace } from "./CatFace";
import { HomeView } from "./Home";
import { Invitations } from "./Invitations";
import { MarketplaceView } from "./Marketplace";
import { Onboarding } from "./Onboarding";
import { Profile } from "./Profile";
import { TeamView } from "./Team";
import { useWorkforce } from "./useWorkforce";
import { ActivityView, ApprovalsView, ProjectsView, SchedulesView } from "./Work";
import styles from "./workforce.module.css";

const NAV = [["Home", Home], ["Team", Users], ["Hire", UserPlus], ["Work", ListChecks]] as const;
const WORK = ["Projects", "Approvals", "Schedules", "History"] as const;
type Page = (typeof NAV)[number][0];

export function EmployeesApp() {
  const [previewUser, setPreviewUser] = useState("owner");
  const { signedIn, market, data, error, setError, call, reload, choose } = useWorkforce(true, previewUser);
  const [page, setPage] = useState<Page>("Home");
  const [work, setWork] = useState<(typeof WORK)[number]>("Projects");
  const [open, setOpen] = useState<string | null>(null);
  const [target, setTarget] = useState("");
  const [onboarding, setOnboarding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [building, setBuilding] = useState(false);
  useEffect(() => { setOpen(new URLSearchParams(window.location.search).get("e")); }, []);

  useEffect(() => { setOnboarding(false); }, [previewUser]);
  // Someone with no company and no invitation to answer is taken through setup.
  useEffect(() => { if (data && !data.company && !data.invitations.length) setOnboarding(true); }, [data]);

  if (!signedIn) {
    return (
      <main className={`${styles.root} ${styles.space}`}>
        <div className={styles.start}>
          <CatFace id="navy-director" label="An AI employee cat" />
          <div>
            <h1>Meet your AI company</h1>
            <p>Hire AI employees, each with its own cat, and run them alongside your human team.</p>
            <p><Link className={styles.primary} href="/auth/login?next=/employees">Sign in to start</Link></p>
          </div>
        </div>
      </main>
    );
  }

  const company = data?.company ?? null;
  const canHire = company?.role === "owner" || company?.role === "admin";
  const approvals = data?.tasks?.filter((t) => t.status === "waiting_approval").length ?? 0;
  const employee = data?.employees?.find((e) => e.id === open);
  const hire = company && canHire ? async (ids: string[]) => {
    setBusy(true);
    await call(`/c/${company.id}/hire`, "POST", { templateIds: ids }).then(() => setPage("Home")).catch(() => undefined);
    setBusy(false);
  } : undefined;
  const openEmployee = (id: string | null) => {
    setOpen(id);
    window.history.replaceState(null, "", `${window.location.pathname}${id ? `?e=${id}` : ""}${window.location.hash}`);
    window.scrollTo({ top: 0 });
  };
  const go = (where: "Team" | "Hire" | "Projects" | "Approvals") => {
    if (where === "Team" || where === "Hire") setPage(where); else { setWork(where); setPage("Work"); }
  };

  return (
    <main className={`${styles.root} ${styles.space}`}>
      <header className={styles.head}>
        <div>
          <h1>AI Employees</h1>
        </div>
        <div className={styles.row}>
          {data && data.companies.length > 1 && (
            <select aria-label="Company" value={company?.id} onChange={(e) => void choose(e.target.value)}>
              {data.companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          )}
          {company && !onboarding && <button onClick={() => setOnboarding(true)}>New company</button>}
          <Link href="/workspace" className={styles.primary}><MonitorUp size={14} aria-hidden="true" /> Workspace</Link>
        </div>
      </header>
      {PREVIEW_URL && (
        <p className={styles.banner}>
          Local preview on this computer. Sign-in, accounts and apps are stand-ins, and writing is simulated unless you connected a model.{" "}
          <label>Viewing as <select value={previewUser} onChange={(e) => setPreviewUser(e.target.value)}><option value="owner">Owner</option><option value="member">Sara (another account)</option></select></label>
        </p>
      )}
      {error && <p role="alert" className={styles.error}>{error} <button onClick={() => { setError(""); void reload(); }}>Try again</button></p>}
      {data && <Invitations data={data} call={call} choose={choose} />}
      {!data || !market ? (!error && <p className={styles.hint}>Loading your company…</p>) : onboarding ? (
        <>
          <Onboarding data={company ? { ...data, teams: [] } : data} market={market} call={call} onDone={(id) => { setOnboarding(false); setPage("Home"); void choose(id); }} />
          {(company || data.invitations.length > 0) && <button onClick={() => setOnboarding(false)}>Cancel</button>}
        </>
      ) : !company ? <button onClick={() => setOnboarding(true)}>Set up my own company instead</button> : (
        <>
          {!employee && (
            <nav className={styles.nav} aria-label="AI Employees">
              {NAV.map(([name, Icon]) => (
                <button key={name} aria-current={page === name ? "page" : undefined} onClick={() => setPage(name)}>
                  <Icon size={16} aria-hidden="true" />{name}{name === "Work" && approvals > 0 && <b>{approvals}</b>}
                </button>
              ))}
            </nav>
          )}
          {employee ? <Profile key={employee.id} data={data} employee={employee} market={market} call={call} previewUser={previewUser} onBack={() => openEmployee(null)} onOpen={openEmployee} /> : <>
          {page === "Home" && <HomeView data={data} market={market} call={call} target={target} onTarget={setTarget} onOpen={openEmployee} onHire={hire} go={go} previewUser={previewUser} />}
          {page === "Team" && <TeamView data={data} call={call} onOpen={openEmployee} onHire={() => setPage("Hire")} reload={() => void reload()} />}
          {page === "Hire" && <MarketplaceView market={market} employees={data.employees} canHire={canHire} busy={busy} onHire={(ids) => void hire?.(ids)} onBuild={() => setBuilding(true)} />}
          {building && <Builder companyId={company.id} market={market} call={call} onClose={() => setBuilding(false)} onMade={(id) => { setBuilding(false); openEmployee(id); }} />}
          {page === "Work" && (
            <>
              <div className={styles.tabs} role="tablist" aria-label="Work">
                {WORK.map((name) => <button key={name} role="tab" aria-selected={work === name} onClick={() => setWork(name)}>{name}{name === "Approvals" && approvals > 0 ? ` (${approvals})` : ""}</button>)}
              </div>
              {work === "Projects" && <ProjectsView data={data} call={call} />}
              {work === "Approvals" && <ApprovalsView data={data} call={call} />}
              {work === "Schedules" && <SchedulesView data={data} call={call} />}
              {work === "History" && <ActivityView data={data} />}
            </>
          )}
          </>}
        </>
      )}
    </main>
  );
}
