import type { ReactNode } from 'react';
import { siAirtable, siAsana, siClickup, siCloudflare, siDiscord, siDocker, siFigma, siFirebase, siGithub, siGitlab, siGmail, siGooglecalendar, siGoogledrive, siGooglesheets, siHubspot, siJira, siMake, siMeta, siMongodb, siMysql, siN8n, siNextdotjs, siNodedotjs, siNotion, siPaypal, siPostgresql, siPython, siReact, siRedis, siShopify, siStripe, siSupabase, siTelegram, siTrello, siTypescript, siVercel, siWhatsapp, siWordpress, siYoutube, siZapier, siZoom, type SimpleIcon } from 'simple-icons';

// Local CC0 Simple Icons artwork. Marks belong to their owners.
const marks: Record<string, SimpleIcon> = {
  airtable: siAirtable, asana: siAsana, clickup: siClickup, cloudflare: siCloudflare, discord: siDiscord, docker: siDocker,
  figma: siFigma, firebase: siFirebase, github: siGithub, gitlab: siGitlab, gmail: siGmail, 'google calendar': siGooglecalendar,
  'google drive': siGoogledrive, 'google sheets': siGooglesheets, hubspot: siHubspot, jira: siJira, make: siMake, meta: siMeta,
  mongodb: siMongodb, mysql: siMysql, n8n: siN8n, 'next.js': siNextdotjs, 'node.js': siNodedotjs, notion: siNotion, paypal: siPaypal,
  postgresql: siPostgresql, postgres: siPostgresql, python: siPython, react: siReact, redis: siRedis, shopify: siShopify,
  stripe: siStripe, supabase: siSupabase, telegram: siTelegram, trello: siTrello, typescript: siTypescript, vercel: siVercel,
  whatsapp: siWhatsapp, wordpress: siWordpress, youtube: siYoutube, zapier: siZapier, zoom: siZoom,
};

/** "Make" and "Meta" are also ordinary words, so they are marked only when written as names inside a list of tools. */
const ordinary = new Set(['make', 'meta', 'zoom', 'react', 'notion', 'stripe']);
const separator = /(\s*(?:,|\/|\+|&|\bor\b|\band\b)\s*)/u;

export function brandParts(text: string): Array<{ text: string; brand?: string }> | undefined {
  if (!text || text.length > 120) return;
  const parts = text.split(separator).map(part => {
    const key = part.trim().toLowerCase();
    const named = Object.hasOwn(marks, key) && (!ordinary.has(key) || /^\p{Lu}/u.test(part.trim()));
    return named ? { text: part, brand: key } : { text: part };
  });
  return parts.some(part => part.brand) ? parts : undefined;
}

/** The brand's own colour when it stays visible on light and dark pages, otherwise the text colour. */
export function brandColor(hex: string): string | undefined {
  const channel = (at: number) => parseInt(hex.slice(at, at + 2), 16) / 255;
  const brightness = 0.2126 * channel(0) + 0.7152 * channel(2) + 0.0722 * channel(4);
  return brightness > 0.18 && brightness < 0.8 ? `#${hex}` : undefined;
}

/** A cell or bold phrase that names recognised products shows each mark beside its name. */
export function withBrandMarks(text: string): ReactNode | undefined {
  return brandParts(text)?.map((part, i) => part.brand
    ? <span className="xv-brand" key={i}><svg viewBox="0 0 24 24" fill={brandColor(marks[part.brand]!.hex) ?? 'currentColor'} aria-hidden="true"><path d={marks[part.brand]!.path} /></svg>{part.text}</span>
    : part.text);
}
