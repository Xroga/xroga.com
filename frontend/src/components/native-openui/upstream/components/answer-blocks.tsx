"use client";

import type { AnswerBlock } from "@/lib/answerBlocks";
import type { FlowBox, FlowStep } from "@/lib/flowSteps";
import { withBrandMarks } from "@/lib/brandMarks";
import React from "react";
import { MapPin } from "lucide-react";

const named = (text: string) => withBrandMarks(text) ?? text;

/** The one place every drawn answer block is laid out, for written and visual answers alike. */
export function AnswerBlockView({ block }: { block: AnswerBlock }) {
  if (block.kind === "pictures") return (
    <div className="xv-pictures" data-count={Math.min(block.items.length, 3)}>
      {block.items.map(item => <a key={item.url} href={item.page} target="_blank" rel="noopener noreferrer">
        {/* The reader's browser loads the picture from its own site, without saying where the reader is. A picture that fails to load is removed. */}
        <img src={item.url} alt={item.caption} loading="lazy" decoding="async" referrerPolicy="no-referrer"
          onError={event => { event.currentTarget.parentElement?.setAttribute("hidden", ""); }} />
        <span dir="auto">{item.caption}<small>{item.site}</small></span>
      </a>)}
    </div>
  );
  if (block.kind === "places") return (
    <ul className="xv-places">
      {block.items.map(item => <li key={item.name} dir="auto">
        <MapPin size={18} aria-hidden="true" />
        <div><strong>{item.name}</strong>{item.note ? <small>{item.note}</small> : null}</div>
        <a href={item.map} target="_blank" rel="noopener noreferrer">Map</a>
      </li>)}
    </ul>
  );
  if (block.kind === "stats") return (
    <dl className="xv-stats">
      {block.items.map((item, i) => <div key={i} dir="auto">
        <dt>{item.label}</dt>
        <dd>{item.value}</dd>
        {item.note ? <dd className="xv-note">{item.note}</dd> : null}
      </div>)}
    </dl>
  );
  if (block.kind === "bars") return (
    <ul className="xv-bars">
      {block.items.map((item, i) => <li key={i} dir="auto">
        <span className="xv-bar-head"><strong>{named(item.label)}</strong><b>{item.value}</b></span>
        {item.note ? <small>{item.note}</small> : null}
        <span className="xv-bar-track" aria-hidden="true"><span style={{ width: (item.share * 100).toFixed(1) + "%" }} /></span>
      </li>)}
    </ul>
  );
  if (block.kind === "cards") return (
    <div className="xv-cards" data-count={block.cards.length}>
      {block.cards.map((card, i) => <section key={i} dir="auto">
        {card.tag ? <span className="xv-tag">{card.tag}</span> : null}
        <strong className="xv-card-title">{named(card.title)}</strong>
        {card.figure ? <span className="xv-card-figure">{card.figure}</span> : null}
        {card.text.map((line, j) => <p key={j}>{line}</p>)}
        {card.points.length ? <ul>{card.points.map((point, j) => <li key={j}>{point}</li>)}</ul> : null}
      </section>)}
    </div>
  );
  return (
    <ol className="xv-timeline">
      {block.items.map((item, i) => <li key={i} dir="auto">
        <span className="xv-when">{item.when}</span>
        <div><strong>{item.title}</strong>{item.detail ? <small>{item.detail}</small> : null}</div>
      </li>)}
    </ol>
  );
}

function FlowBoxView({ step }: { step: FlowBox }) {
  return (
    <div dir="auto">
      <p>{step.parts.map((part, j) => <span key={j}>{j ? <i aria-label="then">→</i> : null}<strong>{part}</strong></span>)}</p>
      {step.detail ? <small>{step.detail}</small> : null}
    </div>
  );
}

export function FlowRows({ steps }: { steps: FlowStep[] }) {
  return (
    <ol>
      {steps.map((step, i) => <li key={i} data-branches={step.also ? step.also.length + 1 : undefined}>
        <span className="xv-flow-number" aria-hidden="true">{i + 1}</span>
        {step.also
          ? <span className="xv-flow-branches">{[step, ...step.also].map((branch, j) => <FlowBoxView key={j} step={branch} />)}</span>
          : <FlowBoxView step={step} />}
      </li>)}
    </ol>
  );
}
