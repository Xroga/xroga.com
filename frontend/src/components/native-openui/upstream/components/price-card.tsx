"use client";

import { useEffect, useState } from "react";
import { rateHistory, type LiveRate, type RatePoint } from "@/lib/liveRates";
import { formatNumber } from "@/lib/calculatorFormat";

const METALS: Record<string, string> = { XAU: "Gold", XAG: "Silver", XPT: "Platinum", XPD: "Palladium" };

/** The current price of what the calculator is about, with how it moved over the last 30 days. */
export function PriceCard({ from, to, per = 1, weight, now, waiting }: { from: string; to: string; per?: number; weight?: string; now: LiveRate | null | undefined; waiting?: boolean }) {
  const [days, setDays] = useState(30);
  const [at, setAt] = useState<number>();
  const [history, setHistory] = useState<RatePoint[]>([]);
  useEffect(() => {
    let shown = true;
    void rateHistory(from, to).then(points => { if (shown) setHistory(points.map(point => ({ ...point, rate: point.rate * per }))); });
    return () => { shown = false; };
  }, [from, to, per]);
  // When the price is all there is to show, say what is happening instead of leaving a gap.
  if (!now) return waiting ? <p className="xv-price-wait">{now === null ? "The live price could not be read just now. Reload to try again." : "Reading the live price…"}</p> : null;
  const since = new Date(Date.parse(now.updated) - days * 86_400_000).toISOString().slice(0, 10);
  const points = [...history.filter(point => point.date < now.updated && point.date >= since), { date: now.updated, rate: now.rate }];
  const values = points.map(point => point.rate);
  const low = Math.min(...values), high = Math.max(...values), span = high - low || 1;
  const start = Date.parse(points[0]!.date), range = Date.parse(now.updated) - start || 1;
  const path = points.map((point, i) => (i ? "L" : "M") + ((Date.parse(point.date) - start) / range * 300).toFixed(1) + " " + (105 - (point.rate - low) / span * 100).toFixed(1)).join(" ");
  const change = (now.rate / values[0]! - 1) * 100;
  const charted = points.length > 2;
  const picked = at === undefined ? undefined : points[Math.min(at, points.length - 1)];
  const x = (date: string) => (Date.parse(date) - start) / range * 300;
  const pick = (event: { clientX: number; currentTarget: Element }) => {
    const box = event.currentTarget.getBoundingClientRect();
    const moment = start + (event.clientX - box.left) / box.width * range;
    setAt(points.reduce((best, point, i) => Math.abs(Date.parse(point.date) - moment) < Math.abs(Date.parse(points[best]!.date) - moment) ? i : best, 0));
  };
  return (
    <figure className="xv-price" dir="ltr">
      <figcaption>
        <small>{METALS[from] ? METALS[from] + ", " + (weight ?? "1 troy ounce") : "1 " + from}</small>
        <b>{to} {formatNumber((picked ?? now).rate, to)}</b>
        {picked ? <em>{picked.date}</em> : charted ? <em data-sign={change < 0 ? "negative" : "positive"}>{change < 0 ? "▼" : "▲"} {Math.abs(change).toFixed(2)}% in {days} days</em> : null}
        {charted ? <span className="xv-price-range">{[7, 30].map(option => <button key={option} type="button" aria-pressed={days === option} onClick={() => { setDays(option); setAt(undefined); }}>{option}D</button>)}</span> : null}
      </figcaption>
      {charted ? <>
        <svg viewBox="0 0 300 110" preserveAspectRatio="none" role="img" aria-label={from + " price in " + to + " over " + days + " days"} onPointerMove={pick} onPointerDown={pick} onPointerLeave={() => setAt(undefined)}>
          <path d={path + " L300 110 L0 110 Z"} fill="currentColor" opacity="0.12" />
          <path d={path} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
          {picked ? <line x1={x(picked.date)} x2={x(picked.date)} y1="0" y2="110" stroke="currentColor" strokeWidth="1" vectorEffect="non-scaling-stroke" /> : null}
        </svg>
        <p><span>{points[0]!.date}</span><span>Low {formatNumber(low, to)} · High {formatNumber(high, to)}</span><span>{now.updated}</span></p>
      </> : null}
    </figure>
  );
}
