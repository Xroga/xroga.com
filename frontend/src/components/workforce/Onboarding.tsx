"use client";
/** Two steps: say what you need, then hire the suggested team. Everything else can be set later. */
import { useRef, useState } from "react";
import { Sparkles } from "lucide-react";
import type { Marketplace, Overview } from "./api";
import { CatFace } from "./CatFace";
import type { Call } from "./useWorkforce";
import styles from "./workforce.module.css";

const EXAMPLES = ["I run an online shop", "I own a restaurant", "I am a creator and need content", "I need sales and customer support"];
export const companyName = (need: string) => { const line = need.trim().split(/[\n.!?]/)[0]!.trim(); return (line.length > 40 ? `${line.slice(0, 39)}…` : line) || "My company"; };

export function Onboarding({ data, market, call, onDone }: { data: Overview; market: Marketplace; call: Call; onDone: (companyId: string) => void }) {
  // Kept so that trying the hiring again never sets up a second company.
  const made = useRef("");
  const [need, setNeed] = useState("");
  const [name, setName] = useState("");
  const [teamId, setTeamId] = useState("");
  const [suggested, setSuggested] = useState<string[] | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  async function suggest() {
    setBusy(true);
    try {
      const r = await call<{ templates: string[] }>("/recommend", "POST", { text: need }, false);
      setSuggested(r.templates);
      setChosen(new Set(r.templates));
    } catch { /* shown by call */ }
    setBusy(false);
  }
  async function hire() {
    setBusy(true);
    try {
      if (!made.current) made.current = (await call<{ id: string }>("/companies", "POST", { name: name.trim().length > 1 ? name.trim() : companyName(need), business: need, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone, teamId: teamId || null }, false)).id;
      if (chosen.size) await call(`/c/${made.current}/hire`, "POST", { templateIds: [...chosen] }, false);
      onDone(made.current);
    } catch { setBusy(false); /* the reason is shown by call */ }
  }

  if (!suggested) return (
    <section className={styles.onboarding}>
      <form className={styles.form} onSubmit={(e) => { e.preventDefault(); void suggest(); }}>
        <h2>What do you need help with?</h2>
        <textarea aria-label="What do you need help with?" value={need} onChange={(e) => setNeed(e.target.value)} rows={3} placeholder="We sell clothing online and need marketing and support." required minLength={3} maxLength={2000} />
        <div className={styles.row}>{EXAMPLES.map((text) => <button key={text} type="button" onClick={() => setNeed(text)}>{text}</button>)}</div>
        <button className={styles.primary} disabled={busy}><Sparkles size={14} aria-hidden="true" /> Build my team</button>
      </form>
    </section>
  );
  return (
    <section className={styles.onboarding}>
      <h2>Your team</h2>
      <p className={styles.hint}>Untick anyone you do not want. Nothing is sent or changed in your apps without your approval.</p>
      <div className={styles.grid}>
        {market.templates.filter((t) => suggested.includes(t.id)).map((t) => (
          <label key={t.id} className={styles.card}>
            <CatFace id={t.character} label={`${t.name} the cat`} />
            <span><input type="checkbox" checked={chosen.has(t.id)} onChange={(e) => { const next = new Set(chosen); if (e.target.checked) next.add(t.id); else next.delete(t.id); setChosen(next); }} /> <strong>{t.name}</strong> — {t.title}</span>
          </label>
        ))}
      </div>
      <div className={styles.form}>
        <label>Company name (optional)<input value={name} onChange={(e) => setName(e.target.value)} placeholder={companyName(need)} maxLength={60} /></label>
        {data.teams.length > 0 && <label>Bring an existing Xroga team (optional)<select value={teamId} onChange={(e) => setTeamId(e.target.value)}><option value="">No</option>{data.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></label>}
      </div>
      <div className={styles.row}><button onClick={() => setSuggested(null)}>Back</button><button className={styles.primary} disabled={busy} onClick={hire}>{chosen.size ? `Hire ${chosen.size} and start` : "Continue without hiring"}</button></div>
    </section>
  );
}
