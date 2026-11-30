"use client";

import { calculatorValues, type AnswerBlock, type CalculatorInput, type CalculatorResult } from "@/lib/answerBlocks";
import type { FlowBox, FlowStep } from "@/lib/flowSteps";
import { withBrandMarks } from "@/lib/brandMarks";
import React, { useState } from "react";
import { AnswerIcon } from "./answer-icon";
import { AnswerChart } from "./answer-chart";
import { SourceLogo } from "@/components/terminal/SourceLogo";
import { Globe, MapPin, Navigation, RotateCcw, X } from "lucide-react";

const named = (text: string) => withBrandMarks(text) ?? text;

/** The one place every drawn answer block is laid out, for written and visual answers alike. */
export function AnswerBlockView({ block }: { block: AnswerBlock }) {
  if (block.kind === "pictures") return (
    <div className="xv-pictures" data-count={Math.min(block.items.length, 4)}>
      {block.items.map(item => <a key={item.url} href={item.page} target="_blank" rel="noopener noreferrer">
        {/* The reader's browser loads the picture from its own site, without saying where the reader is. A picture that fails to load is removed. */}
        <img src={item.url} alt={item.caption} loading="lazy" decoding="async" referrerPolicy="no-referrer"
          onError={event => { event.currentTarget.parentElement?.setAttribute("hidden", ""); }} />
        <span dir="auto">{item.caption}<small>{item.site}</small></span>
      </a>)}
    </div>
  );
  if (block.kind === "places") return <PlacesMap items={block.items} />;
  if (block.kind === "calculator") return <Calculator inputs={block.inputs} results={block.results} />;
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
          : card.website ? <SourceLogo domain={new URL(card.website).hostname} size={32} className="xv-row-logo" />
          // One mark per item: a known brand's own mark beside its name replaces the generic icon.
          : withBrandMarks(card.title) ? null : <AnswerIcon icon={card.icon} tone={card.tone} size={20} />}
        <div className="xv-row-body">
          <div className="xv-row-head"><strong className="xv-card-title">{card.website || card.picture ? card.title : named(card.title)}</strong>{card.tag ? <span className="xv-tag">{card.tag}</span> : null}</div>
          {card.figure ? <span className="xv-card-figure">{card.figure}</span> : null}
          {card.text.map((line, j) => <p key={j}>{line}</p>)}
          {card.points.length ? <ul>{card.points.map((point, j) => <li key={j}>{point}</li>)}</ul> : null}
          {card.website ? <a className="xv-row-site" href={card.website} target="_blank" rel="noopener noreferrer"><Globe size={13} aria-hidden="true" />Official website</a> : null}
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
      <p>{step.parts.map((part, j) => <span key={j}>{j ? <i aria-label="then">→</i> : null}<strong>{named(part)}</strong></span>)}</p>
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

/** A map of the chosen place with its details beside it, then every place with its photo. Choosing a place moves the
 * map and opens its details. The map loads only when it scrolls into view. */
function PlacesMap({ items }: { items: PlaceRow[] }) {
  const [chosen, setChosen] = useState(0);
  const [opened, setOpened] = useState(false);
  const at = Math.min(chosen, items.length - 1);
  const place = items[at]!;
  const query = place.address ? place.name + ", " + place.address : place.name;
  const hide = (event: React.SyntheticEvent<HTMLImageElement>) => { event.currentTarget.hidden = true; };
  return (
    <div className="xv-places-map">
      <div className="xv-map-stage" data-open={opened ? true : undefined}>
        <div className="xv-map-frame" data-label={"Loading map of " + place.name}>
          <iframe key={query} title={"Map of " + place.name} src={"https://maps.google.com/maps?q=" + encodeURIComponent(query) + "&z=15&output=embed"}
            loading="lazy" referrerPolicy="no-referrer" allowFullScreen={false} />
        </div>
        {opened ? <aside className="xv-place-card" dir="auto" aria-live="polite">
          <button type="button" className="xv-place-close" aria-label="Close place details" onClick={() => setOpened(false)}><X size={15} aria-hidden="true" /></button>
          {place.picture ? <img key={place.picture} src={place.picture} alt={place.name} decoding="async" referrerPolicy="no-referrer" onError={hide} /> : null}
          <div>
            <strong>{place.name}</strong>
            {place.address ? <small className="xv-place-address"><MapPin size={13} aria-hidden="true" />{place.address}</small> : null}
            {place.note ? <p>{place.note}</p> : null}
            <span className="xv-place-links">
              <a href={place.directions} target="_blank" rel="noopener noreferrer"><Navigation size={14} aria-hidden="true" />Directions</a>
              <a href={place.map} target="_blank" rel="noopener noreferrer"><MapPin size={14} aria-hidden="true" />Reviews and hours</a>
              {place.website ? <a href={place.website} target="_blank" rel="noopener noreferrer"><Globe size={14} aria-hidden="true" />Website</a> : null}
            </span>
          </div>
        </aside> : null}
      </div>
      <ul className="xv-places">
        {items.map((item, i) => <li key={item.name + i} dir="auto" data-chosen={i === at ? true : undefined}>
          <button type="button" className="xv-place-pick" aria-pressed={i === at} onClick={event => {
            setChosen(i); setOpened(true);
            event.currentTarget.closest(".xv-places-map")?.querySelector(".xv-map-stage")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
          }}>
            {item.picture ? <img className="xv-place-photo" src={item.picture} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={hide} />
              : item.website ? <SourceLogo domain={new URL(item.website).hostname} size={28} className="xv-row-logo" />
              : <AnswerIcon icon={item.icon} tone={item.tone} fallback={<span className="xv-icon" data-tone={item.tone} aria-hidden="true"><MapPin size={18} /></span>} />}
            <span>
              <strong>{item.name}</strong>
              {item.note ? <small>{item.note}</small> : null}
              {item.address ? <small className="xv-place-address"><MapPin size={13} aria-hidden="true" />{item.address}</small> : null}
            </span>
          </button>
        </li>)}
      </ul>
    </div>
  );
}

const prefixUnit = /^(?:rs\.?|pkr|inr|usd|aed|sar|eur|gbp|\$|€|£|₹)$/i;
function shown(value: number, unit: string) {
  const text = new Intl.NumberFormat(undefined, { maximumFractionDigits: Math.abs(value) >= 100 ? 0 : 2 }).format(value);
  if (!unit) return text;
  return prefixUnit.test(unit) ? unit + (/^[$€£₹]$/.test(unit) ? "" : " ") + text : text + (unit === "%" ? "%" : " " + unit);
}

/** A working calculator: the reader changes any input and every result updates at once. */
function Calculator({ inputs, results }: { inputs: CalculatorInput[]; results: CalculatorResult[] }) {
  const start = () => Object.fromEntries(inputs.map(input => [input.name, String(input.value)]));
  const [entered, setEntered] = useState<Record<string, string>>(start);
  const numbers = Object.fromEntries(inputs.map(input => [input.name, Number(entered[input.name])]));
  const ready = inputs.every(input => entered[input.name]?.trim() !== "" && Number.isFinite(numbers[input.name]));
  const values = ready ? calculatorValues(inputs, results, numbers) : undefined;
  return (
    <div className="xv-calculator">
      <div className="xv-calc-inputs">
        {inputs.map(input => <label key={input.name} dir="auto">
          <span>{input.label}{input.unit ? <small>{input.unit}</small> : null}</span>
          <input type="number" inputMode="decimal" step="any" value={entered[input.name] ?? ""}
            onChange={event => setEntered(current => ({ ...current, [input.name]: event.target.value }))} />
        </label>)}
      </div>
      <dl className="xv-calc-results" aria-live="polite">
        {results.map((result, i) => <div key={result.name} data-main={i === 0 ? true : undefined}>
          <dt>{result.label}</dt>
          <dd>{values ? shown(values[result.name]!, result.unit) : "Check the inputs"}</dd>
        </div>)}
      </dl>
      <button type="button" className="xv-calc-reset" onClick={() => setEntered(start())}><RotateCcw size={13} aria-hidden="true" />Reset</button>
    </div>
  );
}
