"use client";

import type { CardAction, CardItem } from "@/lib/answerBlocks";
import { AnswerSourcesContext, plainExcerpt, sourcesAbout } from "@/lib/answerSources";
import { brandColor, withBrandMarks } from "@/lib/brandMarks";
import { appLogo } from "@/lib/appLogos";
import { SourceLogo } from "@/components/terminal/SourceLogo";
import React, { lazy, Suspense, useContext, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowUpRight, Check, Copy, MessageCircle, Search, ShoppingBag, X } from "lucide-react";
import { AnswerIcon } from "./answer-icon";

const host = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } };
const defaultWords: Record<CardAction["kind"], string> = { official: "Official website", page: "View details", search: "Search the web" };
const siteOf = (card: CardItem) => card.website ?? (card.action?.kind === "official" ? card.action.url : undefined);
const outside = { target: "_blank", rel: "noopener noreferrer" } as const;

/** A seller is recognised by its own logo, and its name opens its page when the server offered one. */
function SellerName({ name, url }: { name: string; url?: string }) {
  const page = url && !url.startsWith("https://www.google.com/search?") ? url : undefined;
  const domain = page ? host(page) : /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(name.trim()) ? name.trim().toLowerCase() : "";
  const inner = <>{domain ? <SourceLogo domain={domain} size={16} /> : null}{name}</>;
  return page ? <a className="xv-seller-name" href={page} {...outside}>{inner}</a> : <span className="xv-seller-name">{inner}</span>;
}

/** The button says what it does, and below it where it goes. It only opens a page. */
function ActionButton({ action }: { action: CardAction }) {
  return <span className="xv-action">
    <a href={action.url} {...outside} className="xv-action-button" data-kind={action.kind}>
      {action.kind === "search" ? <Search size={14} aria-hidden="true" /> : <ShoppingBag size={14} aria-hidden="true" />}
      {action.label || defaultWords[action.kind]}
    </a>
    <small>{action.kind === "official" ? "Official site · " : ""}{host(action.url)}<ArrowUpRight size={11} aria-hidden="true" /></small>
  </span>;
}

/** The thing's own website, its logo, and a button that copies the address. Shown only when the card names a site. */
function SiteRow({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => { void navigator.clipboard?.writeText(url).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1500); }, () => undefined); };
  return <span className="xv-site-row">
    <a href={url} {...outside}><SourceLogo domain={host(url)} size={16} />Website: {host(url)}<ArrowUpRight size={11} aria-hidden="true" /></a>
    <button type="button" onClick={copy} aria-label={"Copy " + host(url)}>{copied ? <Check size={12} aria-hidden="true" /> : <Copy size={12} aria-hidden="true" />}{copied ? "Copied" : "Copy"}</button>
  </span>;
}

const ItemReviews = lazy(() => import("./item-reviews"));

/** The photo's place is kept even without a photo, so every row lines up. */
function Photo({ card, className }: { card: CardItem; className: string }) {
  const [failed, setFailed] = useState(false);
  // A company, tool or service is known by its own logo, never by a stock photo that happens to match its name.
  const company = Boolean(card.website && !card.action);
  if (card.picture && !failed && !company) return <img className={className} src={card.picture} alt={card.title} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setFailed(true)} />;
  const site = siteOf(card) ?? (card.action && card.action.kind !== "search" ? card.action.url : undefined);
  // A well-known product is drawn from the logo Xroga carries, so it never depends on its website answering.
  const local = site ? appLogo(host(site)) : undefined;
  return <span className={className + " xv-row-blank"} aria-hidden="true">
    {local ? <span className="xv-brand-tile"><svg viewBox="0 0 24 24" width={52} height={52} fill={brandColor(local.hex) ?? "#16181d"}><path d={local.path} /></svg></span>
      : site ? <SourceLogo domain={host(site)} size={company ? 48 : 32} /> : <AnswerIcon icon={card.icon} tone={card.tone} size={28} fallback={<ShoppingBag size={28} />} />}
  </span>;
}

function Details({ card, close }: { card: CardItem; close: () => void }) {
  const sources = sourcesAbout(card.title, useContext(AnswerSourcesContext), 10);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);
  const ask = () => {
    window.dispatchEvent(new CustomEvent("xroga:companion-ask", { detail: { text: `About ${card.title}: ` } }));
    close();
  };
  return createPortal(
    <div className="xv-item-layer" onClick={close}>
      <aside className="xv-item-panel" role="dialog" aria-modal="true" aria-label={card.title} dir="auto" onClick={event => event.stopPropagation()}>
        <header><strong>{card.title}</strong><button type="button" onClick={close} aria-label="Close details"><X size={17} aria-hidden="true" /></button></header>
        <Photo card={card} className="xv-item-photo" />
        {card.figure ? <p className="xv-item-figure">{card.figure}</p> : null}
        {card.tag ? <p>{card.tag}</p> : null}
        {card.text.map((line, i) => <p key={i}>{line}</p>)}
        {card.points.length ? <ul>{card.points.map((point, i) => <li key={i}>{point}</li>)}</ul> : null}
        {siteOf(card) ? <SiteRow url={siteOf(card)!} /> : null}
        {card.action ? <ActionButton action={card.action} /> : null}
        {/* What to know and what people are saying are read here, without leaving the details. */}
        <Suspense fallback={<p className="xv-item-wait">Reading reviews…</p>}><ItemReviews title={card.title} /></Suspense>
        {sources.length ? <section>
          <strong>From the searched pages</strong>
          {sources.map(source => <a key={source.url} href={source.url} {...outside} className="xv-item-source">
            <span><SourceLogo domain={host(source.url)} size={16} />{host(source.url)}</span>
            <b>{source.title}</b>
            {source.snippet ? <small>{plainExcerpt(source.snippet).slice(0, 220)}</small> : null}
          </a>)}
        </section> : null}
        <button type="button" className="xv-item-more" onClick={ask}><MessageCircle size={14} aria-hidden="true" />Ask Xroga about this</button>
      </aside>
    </div>, document.body);
}

/** Items to compare or choose from. The photo or name opens the details; the button opens the seller's page. */
export function ItemCards({ cards }: { cards: CardItem[] }) {
  const [open, setOpen] = useState<number>();
  const named = (title: string) => withBrandMarks(title) ?? title;
  return (
    <div className="xv-cards" data-count={cards.length}>
      {cards.map((card, i) => {
        // A card with a photo or a link is a real thing; plain choices such as plans keep their quiet row.
        const thing = Boolean(card.picture || card.action || siteOf(card));
        const title = card.website || card.picture ? card.title : named(card.title);
        return <section key={i} dir="auto" data-tone={card.tone} className="xv-row">
          {thing ? <button type="button" className="xv-row-open" onClick={() => setOpen(i)} aria-label={"Details about " + card.title}><Photo card={card} className="xv-row-media" /></button>
            : withBrandMarks(card.title) ? null : <AnswerIcon icon={card.icon} tone={card.tone} size={20} />}
          <div className="xv-row-body">
            <div className="xv-row-head">
              <strong className="xv-card-title">{thing ? <button type="button" onClick={() => setOpen(i)}>{title}</button> : title}</strong>
              {card.tag ? <span className="xv-tag">{card.tag}</span> : null}
            </div>
            {card.figure ? <span className="xv-card-figure">{card.figure}</span> : null}
            {card.text.map((line, j) => <p key={j}>{line}</p>)}
            {card.points.length ? <ul>{card.points.map((point, j) => <li key={j}>{point}</li>)}</ul> : null}
            {card.sellers?.length ? <ul className="xv-sellers" aria-label={"Sellers of " + card.title}>
              {card.sellers.map((seller, j) => <li key={j}>
                <SellerName name={seller.name} url={seller.url} /><b>{seller.price}</b>
                {seller.url && !(card.action?.label && card.action.url === seller.url) ? <a href={seller.url} {...outside} aria-label={"Open " + card.title + " at " + seller.name}><ArrowUpRight size={13} aria-hidden="true" />{seller.url.startsWith("https://www.google.com/search?") ? "Find" : "Buy"}</a> : null}
              </li>)}
            </ul> : null}
            {card.action?.label ? <ActionButton action={card.action} /> : siteOf(card) ? <SiteRow url={siteOf(card)!} /> : null}
          </div>
        </section>;
      })}
      {open !== undefined && cards[open] ? <Details card={cards[open]!} close={() => setOpen(undefined)} /> : null}
    </div>
  );
}
