"use client";

import React, { useEffect, useState } from "react";
import { Check } from "lucide-react";

type Item = { label: string; note: string };
const saved = (key: string): number[] => {
  try { const value: unknown = JSON.parse(globalThis.localStorage?.getItem(key) ?? "[]"); return Array.isArray(value) ? value.filter((n): n is number => typeof n === "number") : []; }
  catch { return []; }
};

/** A list the reader ticks off. The ticks stay on this device. */
export function AnswerChecklist({ items }: { items: Item[] }) {
  let hash = 0;
  for (const letter of items.map(item => item.label).join("|")) hash = (hash * 31 + letter.codePointAt(0)!) | 0;
  const key = "xroga_checklist_" + hash;
  const [done, setDone] = useState<number[]>([]);
  useEffect(() => { setDone(saved(key)); }, [key]);
  const toggle = (index: number) => setDone(current => {
    const next = current.includes(index) ? current.filter(n => n !== index) : [...current, index];
    try { globalThis.localStorage?.setItem(key, JSON.stringify(next)); } catch { /* The ticks last for this visit. */ }
    return next;
  });
  return (
    <div className="xv-checklist">
      <span className="xv-checklist-count" aria-live="polite">{done.length} / {items.length}</span>
      <ul>
        {items.map((item, i) => <li key={i} dir="auto" data-done={done.includes(i) ? true : undefined}>
          <button type="button" role="checkbox" aria-checked={done.includes(i)} onClick={() => toggle(i)}>
            <i aria-hidden="true">{done.includes(i) ? <Check size={13} /> : null}</i>
            <span><strong>{item.label}</strong>{item.note ? <small>{item.note}</small> : null}</span>
          </button>
        </li>)}
      </ul>
    </div>
  );
}
