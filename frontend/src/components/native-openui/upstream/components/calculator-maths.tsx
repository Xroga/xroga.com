"use client";

import { useEffect, useState } from "react";
import { loadAlgebra, solveAlgebra, type AlgebraAnswer, type AlgebraEngine } from "@/lib/answerAlgebra";

/** "matrix([1, 2], [3, 4])" is shown as the rows people read. */
function Shown({ text }: { text: string }) {
  const rows = /^matrix\((.*)\)$/.exec(text)?.[1]?.match(/\[[^\]]*\]/g);
  if (!rows) return <>{text}</>;
  return <table className="xv-matrix"><tbody>{rows.map((row, i) => <tr key={i}>{row.slice(1, -1).split(",").map((cell, j) => <td key={j}>{cell.trim()}</td>)}</tr>)}</tbody></table>;
}

/** One expression the reader can change; the engine works it out exactly. */
export function MathLine({ label, expression }: { label: string; expression: string }) {
  const [typed, setTyped] = useState(expression);
  const [engine, setEngine] = useState<AlgebraEngine>();
  const [answer, setAnswer] = useState<AlgebraAnswer | null>();
  useEffect(() => {
    let live = true;
    loadAlgebra().then(loaded => { if (live) setEngine(() => loaded); }).catch(() => { if (live) setAnswer(null); });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    if (!engine) return;
    // Working out waits until typing pauses, so a half-written expression is not computed on every key.
    const wait = setTimeout(() => setAnswer(solveAlgebra(engine, typed) ?? null), 300);
    return () => clearTimeout(wait);
  }, [engine, typed]);
  return (
    <div className="xv-math" dir="ltr">
      <label><span>{label}</span><input type="text" value={typed} spellCheck={false} onChange={event => setTyped(event.target.value)} /></label>
      <output aria-live="polite">
        {answer === undefined ? "Working…" : answer === null ? "No exact answer found for this expression" : <><Shown text={answer.exact} />{answer.decimal ? <small>≈ {answer.decimal}</small> : null}</>}
      </output>
    </div>
  );
}
