"use client";
import { useState } from "react";
import { WandSparkles } from "lucide-react";
import type { Employee, Marketplace, Template } from "./api";
import { CatFace } from "./CatFace";
import { lookOf } from "./characters";
import { Dialog } from "./Dialog";
import styles from "./workforce.module.css";

export function MarketplaceView({ market, employees, canHire, busy, onHire, onBuild }: {
  market: Marketplace; employees: Employee[]; canHire: boolean; busy: boolean; onHire: (templateIds: string[]) => void; onBuild?: () => void;
}) {
  const [query, setQuery] = useState("");
  const [department, setDepartment] = useState("All");
  const [open, setOpen] = useState<Template | null>(null);
  const hired = new Set(employees.filter((e) => e.status !== "retired").map((e) => e.template_id));
  const wanted = query.trim().toLowerCase();
  const shown = market.templates.filter((t) => (department === "All" || t.department === department)
    && (!wanted || `${t.name} ${t.title} ${t.summary} ${t.skills.join(" ")} ${t.apps.join(" ")}`.toLowerCase().includes(wanted)));
  const byId = new Map(market.templates.map((t) => [t.id, t]));
  return (
    <section>
      <div className={styles.toolbar}>
        <input aria-label="Search employees" placeholder="Search any job, industry, skill or app…" value={query} onChange={(e) => setQuery(e.target.value)} />
        {canHire && onBuild && <button type="button" className={styles.primary} onClick={onBuild}><WandSparkles size={14} aria-hidden="true" /> Build your own</button>}
      </div>
      <div className={styles.chipsRow} aria-label="Department">
        {["All", ...market.departments].map((d) => <button key={d} aria-pressed={department === d} onClick={() => setDepartment(d)}>{d}</button>)}
      </div>
      {!wanted && department === "All" && (
        <>
          <h2>Ready-made crews</h2>
          <div className={styles.packRow}>
            {market.packs.map((p) => {
              const missing = p.templates.filter((id) => !hired.has(id));
              return (
                <button key={p.id} className={styles.crew} disabled={!canHire || busy || !missing.length} onClick={() => onHire(p.templates)} title={p.templates.map((id) => byId.get(id)?.title).join(" · ")}>
                  <span>{p.templates.slice(0, 4).map((id) => <CatFace key={id} id={byId.get(id)?.character ?? id} label="" />)}</span>
                  <strong>{p.name}</strong>
                  <em>{missing.length ? `Hire ${missing.length}` : "Hired"}</em>
                </button>
              );
            })}
          </div>
        </>
      )}
      <h2>{shown.length} employees</h2>
      {!shown.length && <p className={styles.hint}>No match. Build your own instead.</p>}
      <div className={styles.grid}>
        {shown.map((t) => (
          <article key={t.id} className={styles.card}>
            <button type="button" className={styles.faceButton} onClick={() => setOpen(t)} aria-label={`Details of ${t.title}`}><CatFace id={t.character} label="" /></button>
            <h3>{t.title}</h3>
            <p className={styles.hint}>{t.name} · {lookOf(t.character).vibe}</p>
            <div className={styles.row}>
              <button onClick={() => setOpen(t)}>Details</button>
              <button className={styles.primary} disabled={!canHire || busy} onClick={() => onHire([t.id])}>{hired.has(t.id) ? "Hire again" : "Hire"}</button>
            </div>
          </article>
        ))}
      </div>
      {open && (
        <Dialog label={`${open.name}, ${open.title}`} onClose={() => setOpen(null)}>
            <CatFace id={open.character} label={`${open.name} the cat`} />
            <h2>{open.name} — {open.title}</h2>
            <p>{open.personality}</p>
            <h3>Ready-made jobs</h3>
            <ul>{open.jobs.map((j) => <li key={j.ask}>{j.ask}{j.daily ? ` (daily ${j.daily})` : ""}</li>)}</ul>
            <h3>What {open.name} does</h3>
            <ul>{open.responsibilities.map((r) => <li key={r}>{r}</li>)}</ul>
            <dl className={styles.facts}>
              <dt>Skills</dt><dd>{open.skills.join(", ")}</dd>
              <dt>Apps it can use</dt><dd>{open.apps.join(", ") || "None needed"}</dd>
              <dt>Needs from you</dt><dd>{open.inputs}</dd>
              <dt>Gives you</dt><dd>{open.output}</dd>
              <dt>Permission</dt><dd>Starts as “prepare drafts”: you approve every app change.</dd>
              <dt>Usage</dt><dd>Each task and chat reply counts against your Xroga plan. Default limit: 200 a month.</dd>
            </dl>
            <button className={styles.primary} disabled={!canHire || busy} onClick={() => { onHire([open.id]); setOpen(null); }}>Hire {open.name}</button>
        </Dialog>
      )}
    </section>
  );
}
