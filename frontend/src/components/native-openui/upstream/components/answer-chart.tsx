"use client";

import type { ChartPoint, ChartType } from "@/lib/answerBlocks";
import React, { useState } from "react";

const colours = ["#3d9bff", "#2ee884", "#ffd93d", "#ff8a3d", "#b08cff", "#22e3cb", "#ff74bd", "#ff6270"];

/** Bar, line and share charts drawn from the written figures, which stay readable as text beside the drawing. */
export function AnswerChart({ type, title, points }: { type: ChartType; title: string; points: ChartPoint[] }) {
  const largest = Math.max(...points.map(point => point.amount));
  const total = points.reduce((sum, point) => sum + point.amount, 0);
  // Each point sits above the middle of its own label.
  const x = (i: number) => ((i + 0.5) / points.length) * 600;
  const y = (amount: number) => 170 - (amount / largest) * 150;
  let turned = 0;
  const percent = (amount: number) => Number(((amount / total) * 100).toFixed(1)) + "%";
  // The point under the pointer, or the one chosen by a click, tap or key press.
  const [chosen, setChosen] = useState<number>();
  const [pointed, setPointed] = useState<number>();
  const on = pointed ?? chosen;
  const choose = (i: number) => ({
    onClick: () => setChosen(current => (current === i ? undefined : i)),
    onPointerEnter: () => setPointed(i),
    onPointerLeave: () => setPointed(undefined),
  });
  return (
    <div className="xv-chart" data-type={type} data-picked={on === undefined ? undefined : true}>
      {title ? <strong dir="auto">{title}</strong> : null}
      {type === "line" ? (
        <svg viewBox="0 0 600 190" role="img" aria-label={title || "Line chart"} preserveAspectRatio="none">
          {[20, 70, 120, 170].map(at => <line key={at} x1="0" x2="600" y1={at} y2={at} className="xv-grid" />)}
          <polygon points={`${x(0)},170 ${points.map((point, i) => `${x(i)},${y(point.amount)}`).join(" ")} ${x(points.length - 1)},170`} className="xv-area" />
          <polyline points={points.map((point, i) => `${x(i)},${y(point.amount)}`).join(" ")} className="xv-line" />
          {points.map((point, i) => <g key={i} {...choose(i)}>
            <rect x={x(i) - 300 / points.length} y="0" width={600 / points.length} height="190" className="xv-hit" />
            <circle cx={x(i)} cy={y(point.amount)} r="4" className="xv-dot" data-on={on === i ? true : undefined}><title>{point.label + ": " + point.value}</title></circle>
          </g>)}
        </svg>
      ) : type === "donut" ? (
        <svg viewBox="0 0 42 42" role="img" aria-label={title || "Share chart"} className="xv-donut">
          {points.map((point, i) => {
            const share = (point.amount / total) * 100;
            const part = <circle key={i} {...choose(i)} data-on={on === i ? true : undefined} cx="21" cy="21" r="15.915" fill="none" strokeWidth="6" stroke={colours[i % colours.length]}
              strokeDasharray={`${share} ${100 - share}`} strokeDashoffset={25 - turned}><title>{point.label + ": " + point.value}</title></circle>;
            turned += share;
            return part;
          })}
          {/* The share under the pointer, or the whole, is written in the middle. */}
          <text x="21" y="21" textAnchor="middle" dominantBaseline="central" className="xv-donut-share">{on === undefined ? "100%" : percent(points[on]!.amount)}</text>
        </svg>
      ) : null}
      <ul data-legend={type}>
        {points.map((point, i) => <li key={i} dir="auto">
          <button type="button" aria-pressed={chosen === i} {...choose(i)} onFocus={() => setPointed(i)} onBlur={() => setPointed(undefined)}>
            {type === "donut" ? <i style={{ background: colours[i % colours.length] }} aria-hidden="true" /> : null}
            {type === "bar" ? <span className="xv-column" aria-hidden="true"><span data-on={on === i ? true : undefined} style={{ height: Math.max(2, (point.amount / largest) * 100).toFixed(1) + "%" }} /></span> : null}
            <span>{point.label}</span><b>{point.value}</b>{type === "donut" ? <em>{percent(point.amount)}</em> : null}
          </button>
        </li>)}
      </ul>
      <output className="xv-readout" aria-live="polite" dir="auto">
        {on === undefined ? "" : points[on]!.label + ": " + points[on]!.value + (type === "donut" ? " (" + ((points[on]!.amount / total) * 100).toFixed(1) + "% of the total shown)" : "")}
      </output>
    </div>
  );
}
