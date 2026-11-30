"use client";

import type { CardAction, CardItem } from "@/lib/answerBlocks";
import { AnswerSourcesContext, plainExcerpt, sourcesAbout } from "@/lib/answerSources";
import { withBrandMarks } from "@/lib/brandMarks";
import { SourceLogo } from "@/components/terminal/SourceLogo";
import React, { useContext, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowUpRight, Info, MessageCircle, MessagesSquare, Search, X } from "lucide-react";
import { AnswerIcon } from "./answer-icon";

const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };
const defaultWords: Record<CardAction["kind"], string> = { official: "Official website", page: "View details", search: "Search the web" };
const outside = { target: "_blank", rel: "noopener noreferrer" } as const;

/** The button says what it does, and below it where it goes. It only opens a page. */
function ActionButton({ action }: { action: CardAction }) {
  return <span className="xv-action">
    <a href={action.url} {...outside} className="xv-action-button" data-kind={action.kind}>
      {action.kind === "search" ? <Search size={15} aria-hidden="true" /> : <ArrowUpRight size={15} aria-hidden="true" />}
      {action.label || defaultWords[action.kind]}
    </a>
    <small>{action.kind === "official" ? "Official site · " : ""}{host(action.url)}</small>
  </span>;
}

function Details({ card, close }: { card: CardItem; close: () => void }) {
  const sources = sourcesAbout(card.title, useContext(AnswerSourcesContext));
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);
  const ask = (text: string, send: boolean) => {
    window.dispatchEvent(new CustomEvent("xroga:companion-ask", { detail: { text, send } }));
    close();
  };
  return createPortal(
    <div className="xv-item-layer" onClick={close}>
      <aside className="xv-item-panel" role="dialog" aria-modal="true" aria-label={card.title} dir="auto" onClick={event => event.stopPropagation()}>
        <header><strong>{card.title}</strong><button type="button" onClick={close} aria-label="Close details"><X size={17} aria-hidden="true" /></button></header>
        {card.picture ? <img src={card.picture} alt={card.title} referrerPolicy="no-referrer" onError={event => { event.currentTarget.hidden = true; }} /> : null}
        {card.figure ? <p className="xv-item-figure">{card.figure}</p> : null}
        {card.tag ? <p>{card.tag}</p> : null}
        {card.text.map((line, i) => <p key={i}>{line}</p>)}
        {card.points.length ? <ul>{card.points.map((point, i) => <li key={i}>{point}</li>)}</ul> : null}
        {card.action ? <ActionButton action={card.action} /> : null}
        <button type="button" className="xv-item-more" onClick={() => ask(`What are people saying about ${card.title}? Search recent reviews and show each source with whether it is positive, mixed or negative.`, true)}><MessagesSquare size={14} aria-hidden="true" />What people are saying</button>
        <a className="xv-item-more" href={"https://www.google.com/search?q=" + encodeURIComponent(card.title + " reviews")} {...outside}><Search size={14} aria-hidden="true" />Search reviews</a>
        <button type="button" className="xv-item-more" onClick={() => ask(`About ${card.title}: `, false)}><MessageCircle size={14} aria-hidden="true" />Ask Xroga about this</button>
        {sources.length ? <section>
          <strong>From the searched pages</strong>
          {sources.map(source => <a key={source.url} href={source.url} {...outside} className="xv-item-source">
            <span><SourceLogo domain={host(source.url)} size={16} />{host(source.url)}</span>
            <b>{source.title}</b>
            {source.snippet ? <small>{plainExcerpt(source.snippet).slice(0, 220)}</small> : null}
          </a>)}
        </section> : null}
      </aside>
    </div>, document.body);
}

/** Items to compare or choose from, each with its photo, a clickable name, details and the server's link. */
export function ItemCards({ cards }: { cards: CardItem[] }) {
  const [open, setOpen] = useState<number>();
  const named = (title: string) => withBrandMarks(title) ?? title;
  return (
    <div className="xv-cards" data-count={cards.length}>
      {cards.map((card, i) => {
        const link = card.action?.kind === "search" ? undefined : card.action?.url ?? card.website;
        const title = card.website || card.picture ? card.title : named(card.title);
        return <section key={i} dir="auto" data-tone={card.tone} className="xv-row">
          {card.picture ? <img className="xv-row-media" src={card.picture} alt={card.title} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={event => { event.currentTarget.hidden = true; }} />
            : card.website ? <SourceLogo domain={new URL(card.website).hostname} size={32} className="xv-row-logo" />
            // One mark per item: a known brand's own mark beside its name replaces the generic icon.
            : withBrandMarks(card.title) ? null : <AnswerIcon icon={card.icon} tone={card.tone} size={20} />}
          <div className="xv-row-body">
            <div className="xv-row-head">
              <strong className="xv-card-title">{link ? <a href={link} {...outside}>{title}</a> : title}</strong>
              {card.tag ? <span className="xv-tag">{card.tag}</span> : null}
              {card.action || card.picture ? <button type="button" className="xv-item-open" onClick={() => setOpen(i)} aria-label={"Details about " + card.title}><Info size={14} aria-hidden="true" />Details</button> : null}
            </div>
            {card.figure ? <span className="xv-card-figure">{card.figure}</span> : null}
            {card.text.map((line, j) => <p key={j}>{line}</p>)}
            {card.points.length ? <ul>{card.points.map((point, j) => <li key={j}>{point}</li>)}</ul> : null}
            {card.action?.label ? <ActionButton action={card.action} /> : null}
          </div>
        </section>;
      })}
      {open !== undefined && cards[open] ? <Details card={cards[open]!} close={() => setOpen(undefined)} /> : null}
    </div>
  );
}
