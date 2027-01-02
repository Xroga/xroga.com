"use client";
/** Your own employee: describe the idea, let Xroga draft it, then choose the face, apps and training. */
import { useState } from "react";
import { WandSparkles } from "lucide-react";
import type { Marketplace } from "./api";
import { CatFace } from "./CatFace";
import { lookOf, PICKABLE } from "./characters";
import { Dialog } from "./Dialog";
import type { Call } from "./useWorkforce";
import styles from "./workforce.module.css";

const IDEAS = ["Someone who turns my voice notes into client emails", "A coach that quizzes my team on our products", "An analyst who watches competitors' prices"];
const blank = { name: "", title: "", department: "Operations", instructions: "", apps: "" };

export function Builder({ companyId, market, call, onClose, onMade }: { companyId: string; market: Marketplace; call: Call; onClose: () => void; onMade: (employeeId: string) => void }) {
  const [idea, setIdea] = useState("");
  const [knowledge, setKnowledge] = useState("");
  const [fields, setFields] = useState(blank);
  const [face, setFace] = useState("beret-teal");
  const [busy, setBusy] = useState("");
  const set = (key: keyof typeof blank) => (e: { target: { value: string } }) => setFields((f) => ({ ...f, [key]: e.target.value }));
  const faces = PICKABLE(market.templates.map((t) => t.character));

  async function draft() {
    setBusy("draft");
    try {
      const made = await call<typeof blank & { apps: string[] }>("/draft-employee", "POST", { idea }, false);
      setFields({ ...made, apps: made.apps.join(", ") });
    } catch { /* shown by call */ }
    setBusy("");
  }

  return (
    <Dialog label="Build your own employee" onClose={onClose}>
      <h2>Build your own</h2>
      <div className={styles.bar}>
        <textarea aria-label="Your idea" rows={3} value={idea} maxLength={2000} onChange={(e) => setIdea(e.target.value)} placeholder="Describe who you need, in your own words…" />
        <div className={styles.barRow}>
          <button type="button" className={styles.primary} disabled={idea.trim().length < 5 || Boolean(busy)} onClick={() => void draft()}><WandSparkles size={14} aria-hidden="true" /> {busy === "draft" ? "Drafting…" : "Draft it for me"}</button>
        </div>
      </div>
      {!idea && <div className={styles.prompts}>{IDEAS.map((i) => <button type="button" key={i} onClick={() => setIdea(i)}>{i}</button>)}</div>}
      <form className={styles.form} onSubmit={async (e) => {
        e.preventDefault();
        setBusy("make");
        try {
          const made = await call<{ id: string }>(`/c/${companyId}/employees`, "POST", {
            name: fields.name, title: fields.title, department: fields.department, instructions: fields.instructions,
            apps: fields.apps.split(",").map((a) => a.trim()).filter(Boolean), characterId: face, ...(knowledge.trim() ? { knowledge } : {}),
          });
          onMade(made.id);
        } catch { setBusy(""); }
      }}>
        <div className={styles.row}>
          <CatFace id={face} label="The face you picked" />
          <span className={styles.vibe}>{lookOf(face).vibe}</span>
        </div>
        <div className={styles.facePick} role="radiogroup" aria-label="Choose a face">
          {faces.map((id) => <button type="button" key={id} role="radio" aria-checked={face === id} title={lookOf(id).vibe} onClick={() => setFace(id)}><CatFace id={id} label={lookOf(id).vibe} /></button>)}
        </div>
        <label>Name<input value={fields.name} onChange={set("name")} required maxLength={40} /></label>
        <label>Job title<input value={fields.title} onChange={set("title")} required maxLength={120} /></label>
        <label>Department<select value={fields.department} onChange={set("department")}>{market.departments.map((d) => <option key={d}>{d}</option>)}</select></label>
        <label>How it should work<textarea value={fields.instructions} onChange={set("instructions")} required rows={5} maxLength={8000} /></label>
        <label>Apps (Composio names, comma separated)<input value={fields.apps} onChange={set("apps")} placeholder="gmail, notion" /></label>
        <label>Training: what it should know<textarea value={knowledge} onChange={(e) => setKnowledge(e.target.value)} rows={4} maxLength={8000} placeholder="Paste prices, policies, examples of good work…" /></label>
        <button className={styles.primary} disabled={Boolean(busy)}>{busy === "make" ? "Creating…" : "Create employee"}</button>
      </form>
    </Dialog>
  );
}
