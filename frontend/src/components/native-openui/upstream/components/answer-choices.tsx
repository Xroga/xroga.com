"use client";

import { useState } from "react";
import { Check } from "lucide-react";

/** The answers a question offers. Pressing one sends it as the reader's own reply; anything else can still be typed. */
export function AnswerChoices({ items }: { items: Array<{ label: string; note?: string }> }) {
  const [sent, setSent] = useState<string>();
  return <ul className="xv-choices">{items.map(item => <li key={item.label} dir="auto">
    <button type="button" aria-pressed={sent === item.label} disabled={sent !== undefined} onClick={() => {
      setSent(item.label);
      window.dispatchEvent(new CustomEvent("xroga:companion-ask", { detail: { text: item.label, send: true } }));
    }}>
      <span><b>{item.label}</b>{item.note ? <small>{item.note}</small> : null}</span>
      {sent === item.label ? <Check size={15} aria-hidden="true" /> : null}
    </button>
  </li>)}</ul>;
}
