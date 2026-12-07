"use client";

import { useEffect, useState } from "react";
import { rateHistory, type LiveRate, type RatePoint } from "@/lib/liveRates";
import { formatNumber } from "@/lib/calculatorFormat";

const METALS: Record<string, string> = { XAU: "Gold", XAG: "Silver", XPT: "Platinum", XPD: "Palladium" };

/** The current price of what the calculator is about, with how it moved over the last 30 days. */
export function PriceCard({ from, to, per = 1, weight, now }: { from: string; to: string; per?: number; weight?: string; now: LiveRate | null | undefined }) {
  const [history, setHistory] = useState<RatePoint[]>([]);
  useEffect(() => {
    let shown = true;
    void rateHistory(from, to).then(points => { if (shown) setHistory(points.map(point => ({ ...point, rate: point.rate * per }))); });
    return () => { shown = false; };
  }, [from, to, per]);
  if (!now) return null;
  const points = [...history.filter(point => point.date < now.updated), { date: now.updated, rate: now.rate }];
  const values = points.map(point => point.rate);
  const low = Math.min(...values), high = Math.max(...values), span = high - low || 1;
  const start = Date.parse(points[0]!.date), range = Date.parse(now.updated) - start || 1;
  const path = points.map((point, i) => (i ? "L" : "M") + ((Date.parse(point.date) - start) / range * 300).toFixed(1) + " " + (105 - (point.rate - low) / span * 100).toFixed(1)).join(" ");
  const change = (now.rate / values[0]! - 1) * 100;
  const charted = points.length > 4;
  return (
    <figure className="xv-price" dir="ltr">
      <figcaption>
        <small>{METALS[from] ? METALS[from] + ", " + (weight ?? "1 troy ounce") : "1 " + from}</small>
        <b>{to} {formatNumber(now.rate, to)}</b>
        {charted ? <em data-sign={change < 0 ? "negative" : "positive"}>{change < 0 ? "▼" : "▲"} {Math.abs(change).toFixed(2)}% in 30 days</em> : null}
      </figcaption>
      {charted ? <>
        <svg viewBox="0 0 300 110" preserveAspectRatio="none" role="img" aria-label={from + " price in " + to + " over 30 days"}>
          <path d={path + " L300 110 L0 110 Z"} fill="currentColor" opacity="0.12" />
          <path d={path} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
        </svg>
        <p><span>{points[0]!.date}</span><span>Low {formatNumber(low, to)} · High {formatNumber(high, to)}</span><span>{now.updated}</span></p>
      </> : null}
    </figure>
  );
}
