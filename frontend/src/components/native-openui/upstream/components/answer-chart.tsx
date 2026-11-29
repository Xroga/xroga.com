"use client";

import type { ChartPoint, ChartType } from "@/lib/answerBlocks";
import React from "react";

const colours = ["#5b8def", "#5fb38a", "#d19a62", "#a493d6", "#62aab0", "#c98ba6", "#bfa65c", "#8a93a6"];

/** Bar, line and share charts drawn from the written figures, which stay readable as text beside the drawing. */
export function AnswerChart({ type, title, points }: { type: ChartType; title: string; points: ChartPoint[] }) {
  const largest = Math.max(...points.map(point => point.amount));
  const total = points.reduce((sum, point) => sum + point.amount, 0);
  const x = (i: number) => (points.length > 1 ? (i / (points.length - 1)) * 580 : 290) + 10;
  const y = (amount: number) => 170 - (amount / largest) * 150;
  let turned = 0;
  return (
    <div className="xv-chart" data-type={type}>
      {title ? <strong dir="auto">{title}</strong> : null}
      {type === "line" ? (
        <svg viewBox="0 0 600 190" role="img" aria-label={title || "Line chart"} preserveAspectRatio="none">
          {[20, 70, 120, 170].map(at => <line key={at} x1="0" x2="600" y1={at} y2={at} className="xv-grid" />)}
          <polygon points={`${x(0)},170 ${points.map((point, i) => `${x(i)},${y(point.amount)}`).join(" ")} ${x(points.length - 1)},170`} className="xv-area" />
          <polyline points={points.map((point, i) => `${x(i)},${y(point.amount)}`).join(" ")} className="xv-line" />
          {points.map((point, i) => <circle key={i} cx={x(i)} cy={y(point.amount)} r="4" className="xv-dot"><title>{point.label + ": " + point.value}</title></circle>)}
        </svg>
      ) : type === "donut" ? (
        <svg viewBox="0 0 42 42" role="img" aria-label={title || "Share chart"} className="xv-donut">
          {points.map((point, i) => {
            const share = (point.amount / total) * 100;
            const part = <circle key={i} cx="21" cy="21" r="15.915" fill="none" strokeWidth="6" stroke={colours[i % colours.length]}
              strokeDasharray={`${share} ${100 - share}`} strokeDashoffset={25 - turned}><title>{point.label + ": " + point.value}</title></circle>;
            turned += share;
            return part;
          })}
        </svg>
      ) : null}
      <ul data-legend={type}>
        {points.map((point, i) => <li key={i} dir="auto">
          {type === "donut" ? <i style={{ background: colours[i % colours.length] }} aria-hidden="true" /> : null}
          {type === "bar" ? <span className="xv-column" aria-hidden="true"><span style={{ height: Math.max(2, (point.amount / largest) * 100).toFixed(1) + "%" }} /></span> : null}
          <span>{point.label}</span><b>{point.value}</b>
        </li>)}
      </ul>
    </div>
  );
}
