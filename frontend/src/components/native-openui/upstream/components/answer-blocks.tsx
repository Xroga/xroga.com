"use client";

import type { AnswerBlock } from "@/lib/answerBlocks";
import type { FlowBox, FlowStep } from "@/lib/flowSteps";
import { withBrandMarks } from "@/lib/brandMarks";
import React from "react";

const named = (text: string) => withBrandMarks(text) ?? text;

/** The one place every drawn answer block is laid out, for written and visual answers alike. */
export function AnswerBlockView({ block }: { block: AnswerBlock }) {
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
