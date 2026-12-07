"use client";

import { useEffect, useState } from "react";
import katex from "katex";
import { loadAlgebra, solveAlgebra, type AlgebraAnswer, type AlgebraEngine } from "@/lib/answerAlgebra";

/** Maths set as it would be written on paper; plain text only if it cannot be set. */
function Typeset({ tex, text }: { tex?: string; text: string }) {
  if (!tex) return <span>{text}</span>;
  const html = katex.renderToString(tex, { throwOnError: false, maxExpand: 100, maxSize: 12, trust: false, strict: "ignore", displayMode: true, output: "htmlAndMathml" });
  return <span className="xv-math-set" dangerouslySetInnerHTML={{ __html: html }} />;
}

/** One expression the reader can change; the engine works it out in their browser. */
export function MathLine({ label, expression }: { label: string; expression: string }) {
  const [typed, setTyped] = useState(expression);
  const [editing, setEditing] = useState(false);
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
      <p className="xv-math-label" dir="auto">{label}</p>
      {answer?.asked ? <div className="xv-math-asked"><Typeset tex={answer.asked} text={typed} /></div> : null}
      <output aria-live="polite">
        {answer === undefined ? "Working…"
          : answer === null ? <span className="xv-math-none">This has no finite value the calculator can find. Check the expression or the range.</span>
          : <>{answer.approximate ? <span aria-label="approximately">≈</span> : null}<Typeset tex={answer.tex} text={answer.exact} />{answer.decimal ? <small>≈ {answer.decimal}</small> : null}</>}
      </output>
      {editing
        ? <input type="text" value={typed} spellCheck={false} autoFocus aria-label={label} onChange={event => setTyped(event.target.value)} />
        : <button type="button" className="xv-math-edit" onClick={() => setEditing(true)}>Try your own numbers</button>}
    </div>
  );
}
