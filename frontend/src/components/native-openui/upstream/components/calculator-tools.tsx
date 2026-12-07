"use client";

import { useState } from "react";
import { calculatorResults, type CalculatorInput, type CalculatorPlot, type CalculatorResult } from "@/lib/answerBlocks";
import { compileFormula } from "@/lib/answerFormula";
import { formatNumber } from "@/lib/calculatorFormat";

const POINTS = 160;

/** One result drawn while one input runs across its range, using the reader's other inputs. */
export function Curve({ plot, inputs, results, entered }: { plot: CalculatorPlot; inputs: CalculatorInput[]; results: CalculatorResult[]; entered: Record<string, number> }) {
  const points = Array.from({ length: POINTS + 1 }, (_, i) => {
    const x = plot.from + (plot.to - plot.from) * i / POINTS;
    const known = calculatorResults(inputs, results, { ...entered, [plot.input]: x });
    let y: number | undefined = known[plot.result];
    if (plot.formula) {
      try { y = compileFormula(plot.formula)?.({ ...known, [plot.input]: x }); } catch { y = undefined; }
      if (!Number.isFinite(y)) y = undefined;
    }
    return { x, y };
  });
  const ys = points.flatMap(point => point.y === undefined ? [] : [point.y]);
  if (!ys.length) return null;
  const low = Math.min(...ys), high = Math.max(...ys), span = high - low || 1;
  // A gap in the curve (no real value there) starts a new stroke instead of a false line across it.
  let pen = "M";
  const path = points.map(({ x, y }) => {
    if (y === undefined) { pen = "M"; return ""; }
    const step = pen + ((x - plot.from) / (plot.to - plot.from) * 300).toFixed(1) + " " + (110 - (y - low) / span * 100).toFixed(1);
    pen = "L";
    return step;
  }).join(" ");
  return (
    <figure className="xv-calc-plot">
      <figcaption>{plot.label}</figcaption>
      <svg viewBox="0 0 300 120" role="img" aria-label={plot.label} preserveAspectRatio="none">
        <path d={path} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      <p><span>{formatNumber(plot.from)} to {formatNumber(plot.to)}</span><span>{formatNumber(low)} to {formatNumber(high)}</span></p>
    </figure>
  );
}

const KEYS = ["sin(", "cos(", "tan(", "ln(", "log(", "sqrt(", "^", "(", ")", "!", "7", "8", "9", "/", "pi", "4", "5", "6", "*", "e", "1", "2", "3", "-", ",", "0", ".", "+"];

/** A free scientific calculator: type or tap any expression. */
export function Keypad() {
  const [typed, setTyped] = useState("");
  const [degrees, setDegrees] = useState(true);
  // In degree mode the angle functions convert what goes in, and the inverse ones what comes out.
  const source = !degrees ? typed : typed.replace(/\b(sin|cos|tan)\(/g, "$1(pi/180*").replace(/\b(asin|acos|atan)\(/g, "180/pi*$1(");
  let answer: number | undefined;
  try { answer = compileFormula(source + ")".repeat(Math.max(0, source.split("(").length - source.split(")").length)))?.({}); } catch { answer = undefined; }
  return (
    <div className="xv-keypad" dir="ltr">
      <input type="text" value={typed} aria-label="Expression" placeholder="Type an expression" onChange={event => setTyped(event.target.value)} />
      <output aria-live="polite">{!typed ? "0" : answer !== undefined && Number.isFinite(answer) ? "= " + formatNumber(answer) : "…"}</output>
      <div>
        <button type="button" onClick={() => setDegrees(!degrees)} aria-label="Angle unit">{degrees ? "DEG" : "RAD"}</button>
        <button type="button" onClick={() => setTyped("")}>C</button>
        <button type="button" onClick={() => setTyped(typed.slice(0, -1))} aria-label="Delete">⌫</button>
        {KEYS.map(key => <button type="button" key={key} onClick={() => setTyped(typed + key)}>{key.length > 1 && key.endsWith("(") ? key.slice(0, -1) : key}</button>)}
      </div>
    </div>
  );
}
