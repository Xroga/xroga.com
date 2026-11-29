"use client";

import type { AnswerBlock } from "@/lib/answerBlocks";
import type { FlowBox, FlowStep } from "@/lib/flowSteps";
import { withBrandMarks } from "@/lib/brandMarks";
import React, { useState } from "react";
import { AnswerIcon } from "./answer-icon";
import { AnswerChart } from "./answer-chart";
import { Globe, MapPin } from "lucide-react";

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
  if (block.kind === "places") return <PlacesMap items={block.items} />;
  if (block.kind === "chart") return <AnswerChart type={block.type} title={block.title} points={block.points} />;
  if (block.kind === "stats") return (
    <dl className="xv-stats">
      {block.items.map((item, i) => <div key={i} dir="auto" data-tone={item.tone}>
        <AnswerIcon icon={item.icon} tone={item.tone} />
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
      {block.cards.map((card, i) => <section key={i} dir="auto" data-tone={card.tone} className="xv-row">
        {card.picture ? <img className="xv-row-media" src={card.picture} alt={card.title} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={event => { event.currentTarget.hidden = true; }} />
          : <AnswerIcon icon={card.icon} tone={card.tone} size={20} />}
        <div className="xv-row-body">
          <div className="xv-row-head"><strong className="xv-card-title">{named(card.title)}</strong>{card.tag ? <span className="xv-tag">{card.tag}</span> : null}</div>
          {card.figure ? <span className="xv-card-figure">{card.figure}</span> : null}
          {card.text.map((line, j) => <p key={j}>{line}</p>)}
          {card.points.length ? <ul>{card.points.map((point, j) => <li key={j}>{point}</li>)}</ul> : null}
        </div>
      </section>)}
    </div>
  );
  return (
    <ol className="xv-timeline">
      {block.items.map((item, i) => <li key={i} dir="auto" data-tone={item.tone}>
        <span className="xv-when">{item.when}</span>
        <div><strong><AnswerIcon icon={item.icon} tone={item.tone} size={15} />{item.title}</strong>{item.detail ? <small>{item.detail}</small> : null}</div>
      </li>)}
    </ol>
  );
}

function FlowBoxView({ step, icon }: { step: FlowBox; icon?: boolean }) {
  return (
    <div dir="auto" data-tone={step.tone}>
      {icon ? <AnswerIcon icon={step.icon} tone={step.tone} size={16} /> : null}
      <p>{step.parts.map((part, j) => <span key={j}>{j ? <i aria-label="then">→</i> : null}<strong>{part}</strong></span>)}</p>
      {step.detail ? <small>{step.detail}</small> : null}
    </div>
  );
}

export function FlowRows({ steps }: { steps: FlowStep[] }) {
  return (
    <ol>
      {steps.map((step, i) => <li key={i} data-branches={step.also ? step.also.length + 1 : undefined} data-tone={step.also ? undefined : step.tone}>
        <AnswerIcon icon={step.also ? undefined : step.icon} tone={step.tone} fallback={<span className="xv-flow-number" aria-hidden="true">{i + 1}</span>} />
        {step.also
          ? <span className="xv-flow-branches">{[step, ...step.also].map((branch, j) => <FlowBoxView key={j} step={branch} icon />)}</span>
          : <FlowBoxView step={step} />}
      </li>)}
    </ol>
  );
}

type PlaceRow = Extract<AnswerBlock, { kind: "places" }>["items"][number];

/** A map of the chosen place above the list; choosing another place moves the map. The map loads only when it scrolls into view. */
function PlacesMap({ items }: { items: PlaceRow[] }) {
  const [chosen, setChosen] = useState(0);
  const place = items[Math.min(chosen, items.length - 1)]!;
  const query = place.address ? place.name + ", " + place.address : place.name;
  return (
    <div className="xv-places-map">
      <iframe key={query} title={"Map of " + place.name} src={"https://maps.google.com/maps?q=" + encodeURIComponent(query) + "&z=15&output=embed"}
        loading="lazy" referrerPolicy="no-referrer" allowFullScreen={false} />
      <ul className="xv-places">
        {items.map((item, i) => <li key={item.name + i} dir="auto" data-chosen={i === chosen ? true : undefined}>
          <button type="button" className="xv-place-pick" aria-pressed={i === chosen} onClick={() => setChosen(i)}>
            <AnswerIcon icon={item.icon} tone={item.tone} fallback={<span className="xv-icon" data-tone={item.tone} aria-hidden="true"><MapPin size={18} /></span>} />
            <span>
              <strong>{item.name}</strong>
              {item.address ? <small className="xv-place-address"><MapPin size={13} aria-hidden="true" />{item.address}</small> : null}
              {item.note ? <small>{item.note}</small> : null}
            </span>
          </button>
          <span className="xv-place-links">
            {item.website ? <a href={item.website} target="_blank" rel="noopener noreferrer"><Globe size={14} aria-hidden="true" />Website</a> : null}
            <a href={item.map} target="_blank" rel="noopener noreferrer"><MapPin size={14} aria-hidden="true" />Map</a>
          </span>
        </li>)}
      </ul>
    </div>
  );
}
