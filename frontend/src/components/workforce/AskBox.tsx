"use client";
/** The chat bar: say what you need. It goes to one employee or the whole team, or gets a quick answer first. */
import { useEffect, useState } from "react";
import { ArrowUp, Users, Zap } from "lucide-react";
import type { Marketplace, Overview } from "./api";
import { CatFace } from "./CatFace";
import { catState } from "./states";
import { giveWork, readMention } from "./send";
import { CHANGED, type Call } from "./useWorkforce";
import styles from "./workforce.module.css";

const STARTERS = ["Plan our product launch and split the work", "Write a week of social posts for my business", "Find ten companies worth contacting and why", "Every morning, tell me the three things that matter"];

export function AskBox({ data, target, onTarget, previewUser = "owner", market, call, onHire }: {
  data: Overview; target: string; onTarget: (id: string) => void; previewUser?: string;
  market?: Marketplace | null; call?: Call; onHire?: (templateIds: string[]) => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<"" | "send" | "ask">("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [answer, setAnswer] = useState<{ answer: string; templates: string[] } | null>(null);
  const [turn, setTurn] = useState(0);
  const company = data.company;
  const viewer = company?.role === "viewer";
  const active = data.employees?.filter((e) => e.status === "active") ?? [];
  const chosen = active.find((e) => e.id === target);
  const byId = new Map(market?.templates.map((t) => [t.id, t]) ?? []);
  // Real jobs from the chosen employee's role; otherwise things a whole team does.
  const prompts = chosen?.template_id ? byId.get(chosen.template_id)?.jobs.map((j) => j.ask) ?? STARTERS : STARTERS;

  useEffect(() => {
    if (text) return;
    const timer = setInterval(() => setTurn((n) => n + 1), 3500);
    return () => clearInterval(timer);
  }, [text]);

  async function send() {
    const said = text.trim();
    if (!said || busy) return;
    if (!company || !active.length || viewer) return void ask();
    const mention = readMention(said, active);
    const employee = mention ? mention.employee : chosen ?? null;
    setBusy("send"); setError(""); setNote(""); setAnswer(null);
    try {
      await giveWork(company.id, employee?.id ?? null, mention?.text ?? said, previewUser);
      setText("");
      setNote(employee ? `${employee.name} is on it.` : "Your team is on it. The lead is sharing out the work.");
      window.dispatchEvent(new CustomEvent(CHANGED));
    } catch (cause) { setError((cause as Error).message); }
    setBusy("");
  }
  async function ask() {
    if (!text.trim() || busy || !call) return;
    setBusy("ask"); setError(""); setNote("");
    try { setAnswer(await call<{ answer: string; templates: string[] }>("/ask", "POST", { text: text.trim() }, false)); }
    catch (cause) { setError((cause as Error).message); }
    setBusy("");
  }

  return (
    <div className={styles.composer}>
      {active.length > 0 && !viewer && (
        <div className={styles.who} role="radiogroup" aria-label="Who should do it">
          <button type="button" role="radio" aria-checked={!chosen} onClick={() => onTarget("")}><Users size={15} aria-hidden="true" />Whole team</button>
          {active.map((e) => (
            <button type="button" role="radio" aria-checked={chosen?.id === e.id} key={e.id} onClick={() => onTarget(e.id)} title={e.title}>
              <CatFace id={e.character_id} label="" state={catState(e, data.tasks, data.projects).state} />{e.name}
            </button>
          ))}
        </div>
      )}
      <form className={styles.bar} onSubmit={(event) => { event.preventDefault(); void send(); }}>
        <textarea aria-label="What do you need done?" rows={2} value={text} maxLength={8000} onChange={(e) => setText(e.target.value)}
          placeholder={prompts[turn % prompts.length]}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void send(); } }} />
        <div className={styles.barRow}>
          {call && <button type="button" onClick={() => void ask()} disabled={!text.trim() || Boolean(busy)} title="A short answer first. Nothing is started."><Zap size={14} aria-hidden="true" />{busy === "ask" ? "Thinking…" : "Quick answer"}</button>}
          {company && active.length > 0 && !viewer && (
            <button className={styles.send} disabled={Boolean(busy) || !text.trim()} aria-label={chosen ? `Give it to ${chosen.name}` : "Start the work"} title={chosen ? `Give it to ${chosen.name}` : "Start the work"}><ArrowUp size={18} aria-hidden="true" /></button>
          )}
        </div>
      </form>
      {!text && (
        <div className={styles.prompts}>
          {prompts.slice(0, 3).map((p) => <button type="button" key={p} onClick={() => setText(p)}>{p}</button>)}
        </div>
      )}
      {note && <p role="status" className={styles.good}>{note}</p>}
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {answer && (
        <div className={styles.answer} aria-live="polite">
          <p>{answer.answer}</p>
          {market && (
            <div className={styles.suggest}>
              {answer.templates.map((id) => byId.get(id)).filter((t) => t !== undefined).map((t) => (
                <button type="button" key={t.id} disabled={!onHire} onClick={() => onHire?.([t.id])} title={t.summary}>
                  <CatFace id={t.character} label="" />
                  <span><strong>{t.title}</strong>{onHire && <em>Hire</em>}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
