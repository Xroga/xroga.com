"use client";

import { calculatorResults, type CalculatorPlot, type AnswerBlock, type CalculatorInput, type CalculatorResult } from "@/lib/answerBlocks";
import { withBrandMarks } from "@/lib/brandMarks";
import React, { useEffect, useState } from "react";
import { AnswerIcon } from "./answer-icon";
import { ItemCards } from "./item-cards";
import { AnswerChecklist } from "./answer-checklist";
import { AnswerChart } from "./answer-chart";
import { AnswerVideos } from "./answer-videos";
import { SourceLogo } from "@/components/terminal/SourceLogo";
import { Globe, MapPin, Navigation, RotateCcw, Star, X } from "lucide-react";
import { shownResult } from "@/lib/calculatorFormat";
import { Curve, Keypad } from "./calculator-tools";
import { MathLine } from "./calculator-maths";
import { liveRate, type LiveRate } from "@/lib/liveRates";
import { PriceCard } from "./price-card";
import { ConnectApps } from "./connect-apps";
import { AnswerChoices } from "./answer-choices";
import { BrowserBuild } from "@/components/workspace/BrowserBuilder";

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
  if (block.kind === "connect") return <ConnectApps apps={block.apps} />;
  if (block.kind === "choices") return <AnswerChoices items={block.items} />;
  if (block.kind === "xroga-build") return <BrowserBuild id={block.id} />;
  if (block.kind === "places") return <PlacesMap items={block.items} />;
  if (block.kind === "videos") return <AnswerVideos items={block.items} />;
  if (block.kind === "calculator") return <>
    {(block.inputs.length && block.results.length) || block.inputs.some(input => input.live) || block.plots ? <Calculator inputs={block.inputs} results={block.results} plots={block.plots} /> : null}
    {block.keypad ? <Keypad /> : null}
    {block.maths?.map((item, i) => <MathLine key={i} label={item.label} expression={item.expression} />)}
  </>;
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
  if (block.kind === "progress") return (
    <ul className="xv-progress">
      {block.items.map((item, i) => <li key={i} dir="auto" data-tone={item.tone}>
        <span className="xv-progress-head"><strong><AnswerIcon icon={item.icon} tone={item.tone} size={15} />{named(item.label)}</strong><b data-tone={item.tone}>{item.value}</b></span>
        <span className="xv-progress-track" role="progressbar" aria-label={item.label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(item.share * 100)} aria-valuetext={item.value}><span style={{ width: (item.share * 100).toFixed(1) + "%" }} /></span>
        {item.note ? <small>{item.note}</small> : null}
      </li>)}
    </ul>
  );
  if (block.kind === "checklist") return <AnswerChecklist items={block.items} />;
  if (block.kind === "cards") return <ItemCards cards={block.cards} />;
  return (
    <ol className="xv-timeline">
      {block.items.map((item, i) => <li key={i} dir="auto" data-tone={item.tone}>
        <span className="xv-when">{item.when}</span>
        <div><strong><AnswerIcon icon={item.icon} tone={item.tone} size={15} />{item.title}</strong>{item.detail ? <small>{item.detail}</small> : null}</div>
      </li>)}
    </ol>
  );
}

export { FlowRows } from "./flow-canvas";

type PlaceRow = Extract<AnswerBlock, { kind: "places" }>["items"][number];

/** Published scores, each with the name of who gave it. */
function Ratings({ place }: { place: PlaceRow }) {
  if (!place.ratings) return null;
  return <span className="xv-ratings">{place.ratings.map((rating, i) => <span key={i} className="xv-rating">
    <Star size={13} aria-hidden="true" /><b>{rating.score}</b><span>{rating.source}</span>
  </span>)}</span>;
}

/** The host of a place's own website, so its real logo can stand for it. */
function siteHost(site?: string): string | undefined {
  try { return site ? new URL(site).hostname : undefined; } catch { return undefined; }
}

/** A map of the chosen place with its details beside it, then every place with its photo. Choosing a place moves the
 * map and opens its details. The map loads only when it scrolls into view. */
function PlacesMap({ items }: { items: PlaceRow[] }) {
  const [chosen, setChosen] = useState(0);
  // One place opens with its profile showing; a list opens a profile when a place is chosen.
  const [opened, setOpened] = useState(items.length === 1);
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
            <strong>{siteHost(place.website) ? <SourceLogo domain={siteHost(place.website)!} size={18} className="xv-place-logo" /> : null}{place.name}</strong>
            <Ratings place={place} />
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
      {/* One place already shows everything in its profile, so it is not listed a second time. */}
      {items.length === 1 && opened ? null : <ul className="xv-places">
        {items.map((item, i) => <li key={item.name + i} dir="auto" data-chosen={i === at ? true : undefined}>
          <button type="button" className="xv-place-pick" aria-pressed={i === at} onClick={event => {
            setChosen(i); setOpened(true);
            event.currentTarget.closest(".xv-places-map")?.querySelector(".xv-map-stage")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
          }}>
            {item.picture ? <img className="xv-place-photo" src={item.picture} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={hide} />
              : siteHost(item.website) ? <SourceLogo domain={siteHost(item.website)!} size={44} className="xv-row-logo" />
              : <AnswerIcon icon={item.icon} tone={item.tone} fallback={<span className="xv-icon" data-tone={item.tone} aria-hidden="true"><MapPin size={18} /></span>} />}
            <span>
              <strong>{item.name}</strong>
              <Ratings place={item} />
              {item.note ? <small>{item.note}</small> : null}
              {item.address ? <small className="xv-place-address"><MapPin size={13} aria-hidden="true" />{item.address}</small> : null}
            </span>
          </button>
        </li>)}
      </ul>}
    </div>
  );
}

/** A result that is a difference (income minus costs) is a gain or a loss: green when positive, red when negative. Any negative figure is red. */
const isDifference = (formula: string) => /[\w)]\s*-\s*[\w(]/.test(formula);
export function resultSign(formula: string, value: number | undefined): "positive" | "negative" | undefined {
  if (value === undefined || !Number.isFinite(value) || value === 0) return undefined;
  return value < 0 ? "negative" : isDifference(formula) ? "positive" : undefined;
}

/** The date of a live price; the reader can always type their own. */
function RateNote({ found }: { found: LiveRate | null | undefined }) {
  if (found === undefined) return <small>Getting the latest price…</small>;
  return <small>{found ? (found.live ? "Live price · " : "Price on ") + found.updated : "No price right now. Type one."}</small>;
}

/** A working calculator: the reader changes any input and every result updates at once. */
function Calculator({ inputs, results, plots }: { inputs: CalculatorInput[]; results: CalculatorResult[]; plots?: CalculatorPlot[] }) {
  const start = () => Object.fromEntries(inputs.map(input => [input.name, input.live ? "" : input.date ? shownResult(input.value, "date") : String(input.value)]));
  const [entered, setEntered] = useState<Record<string, string>>(start);
  const numbers = Object.fromEntries(inputs.map(input => [input.name, input.date ? Date.parse(entered[input.name] + "T00:00:00Z") / 86_400_000 : Number(entered[input.name])]));
  const ready = inputs.every(input => entered[input.name]?.trim() !== "" && Number.isFinite(numbers[input.name]));
  const values = ready ? calculatorResults(inputs, results, numbers) : undefined;
  const [dated, setDated] = useState<Record<string, LiveRate | null>>({});
  useEffect(() => {
    let shown = true;
    for (const input of inputs) {
      if (!input.live) continue;
      const per = input.live.per ?? 1;
      void liveRate(input.live.from, input.live.to).then(published => {
        const found = published && { ...published, rate: published.rate * per };
        if (!shown) return;
        setDated(current => ({ ...current, [input.name]: found ?? null }));
        if (found) setEntered(current => current[input.name] ? current : { ...current, [input.name]: String(Number(found.rate.toPrecision(8))) });
      });
    }
    return () => { shown = false; };
  }, [inputs]);
  const market = inputs.find(input => input.live);
  // A block with only a live line is a price question: the price and its chart, with nothing to fill in.
  if (market?.live && !results.length && inputs.length === 1) return <div className="xv-calculator"><PriceCard {...market.live} now={dated[market.name]} waiting /></div>;
  const set = (name: string, value: string) => setEntered(current => ({ ...current, [name]: value }));
  return (
    <div className="xv-calculator">
      {market?.live ? <PriceCard {...market.live} now={dated[market.name]} /> : null}
      <div className="xv-calc-inputs">
        {inputs.map(input => <label key={input.name} dir="auto">
          <span>{input.label}{input.unit ? <small>{input.unit}</small> : null}</span>
          {input.options ? <select value={entered[input.name] ?? ""} onChange={event => set(input.name, event.target.value)}>
              {input.options.map(option => <option key={option.label} value={String(option.value)}>{option.label}</option>)}
            </select>
            : <input type={input.date ? "date" : "number"} inputMode={input.date ? undefined : "decimal"} step={input.date ? undefined : "any"}
              value={entered[input.name] ?? ""} onChange={event => set(input.name, event.target.value)} />}
          {input.live ? <RateNote found={dated[input.name]} /> : null}
        </label>)}
      </div>
      <dl className="xv-calc-results" aria-live="polite">
        {results.map((result, i) => <div key={result.name} data-main={i === 0 ? true : undefined}>
          <dt>{result.label}</dt>
          <dd data-sign={resultSign(result.formula, values?.[result.name])}>{!values ? (inputs.some(input => input.live && !entered[input.name]) ? "Waiting for the rate" : "Check the inputs") : values[result.name] === undefined ? "No real value" : result.words?.find(word => word.value === values[result.name])?.label ?? shownResult(values[result.name]!, result.unit)}</dd>
        </div>)}
      </dl>
      {ready ? plots?.map(plot => <Curve key={plot.label + plot.result} plot={plot} inputs={inputs} results={results} entered={numbers} />) : null}
      <button type="button" className="xv-calc-reset" onClick={() => setEntered(start())}><RotateCcw size={13} aria-hidden="true" />Reset</button>
    </div>
  );
}
