// `leads`: the person's lead book, kept in this browser. Leads are saved, moved through stages, noted, scheduled for a
// follow-up, marked do-not-contact and exported, across tasks and days. Nothing is sent anywhere: writing to a lead is
// done by other tools under the person's approval.
// What a lead book has to hold (stages, notes, reminders, an opt-out that a later import cannot undo) is what open CRMs
// agree on; the code is Xroga's own.
import { LeadTable } from '../local/lead-table';
import { withinOne, words, wordScore } from '../store/conversation-search';
import { authorKey, type AuthorContact, type AuthorPost } from './author-contacts';
import type { FoundAddress, Seeker } from './email-finder';
import type { AgentTool } from './tools';

export const LEADS_KEY = 'xroga-leads';

export interface Lead {
  id: string;
  name?: string;
  company?: string;
  email?: string;
  phone?: string;
  url?: string;
  website?: string;
  source?: string;
  stage: string;
  fit?: string;
  value?: string;
  tags?: string[];
  nextFollowUp?: string;
  lastContacted?: string;
  notes: { at: string; text: string }[];
  /** Messages the person sent, newest last. */
  touches?: Touch[];
  /** The follow-up cadence: days to wait after each message, and how many messages went out. */
  sequence?: { gaps: number[]; sent: number };
  /** What they answered, newest last, and how many of the person's messages had gone out by then. */
  replies?: { at: string; kind: string; afterStep: number }[];
  /** Provenance, so a lead can be checked: what was seen, how strong the signal is, when it was posted and when Xroga looked, and how the contact was found. */
  evidence?: string;
  intent?: 'explicit' | 'strong_inferred' | 'weak_inferred';
  publishedAt?: string;
  observedAt?: string;
  emailVerification?: EmailVerification;
  emailSource?: string;
  contactPage?: string;
  /** Who the buyer is: a person, a small business, a company, an agency, a public body. A client is anyone with the need; this only describes them. */
  buyer?: 'individual' | 'small_business' | 'company' | 'agency' | 'public_body' | 'unknown';
  /** Observed facts that explain the fit, each with what was seen ("asked for a video editor on r/x", "no online booking"). Append-only in spirit: new sightings are added, old ones stay. */
  signals?: string[];
  /** A budget only when the source states it, in its words. Never estimated. */
  budget?: string;
  /** The best way to reach them, from what is actually available: e-mail, contact form, a comment or message on the platform where they asked. */
  route?: string;
  /** The address bounced or was refused: never use it again. */
  emailBad?: boolean;
  /** The last merge into this lead, so it can be undone: this lead as it was, and the leads folded in. */
  merged?: { before: Lead; dropped: Lead[]; notes: number; touches: number; replies: number };
  createdAt: string;
  updatedAt: string;
}

/** How far an address is established. Syntax and mail-server checks never prove a mailbox exists, so they are labelled as what they are. */
export type EmailVerification = 'published_on_official_site' | 'published_in_author_profile' | 'published_on_matched_page' | 'listed_in_authoritative_directory' | 'syntax_valid' | 'domain_mx_present' | 'unverified';
const VERIFICATIONS: readonly string[] = ['published_on_official_site', 'published_in_author_profile', 'published_on_matched_page', 'listed_in_authoritative_directory', 'syntax_valid', 'domain_mx_present', 'unverified'];
const INTENTS = ['explicit', 'strong_inferred', 'weak_inferred'] as const;

export interface Touch {
  at: string;
  channel: string;
  subject?: string;
  text: string;
  step: number;
}

export interface LeadStore {
  get(): Promise<Lead[]>;
  set(leads: Lead[]): Promise<void>;
  /** What the person sells and to whom (see SalesProfile). Kept on this device with the book. */
  profile?: { get(): Promise<SalesProfile>; set(p: SalesProfile): Promise<void> };
}

/** What the person sells and who buys it, learned once (from their site, files or chat) and used for every hunt, so they are not asked again. Every field is the person's own words or read from their own pages. */
export interface SalesProfile {
  offer?: string; buyers?: string; regions?: string; budget?: string; proof?: string; avoid?: string; tone?: string; website?: string; updatedAt?: string;
  /** The person's OWN services, in their words, each with how it is reached (a tab already signed in, an address, an API): where leads are kept, which mailbox sends, SMS, social accounts. Xroga works through these; it never asks the person to change provider. */
  storage?: string; email?: string; sms?: string; social?: string;
  /** What Xroga may do on its own for outreach and posting: draft_only, ask_each, or an authorized scope in the person's words (for example "send the approved first e-mail to these 20 leads, nothing else"). */
  permission?: string;
}
export const PROFILE_KEY = 'xroga-sales-profile';
const PROFILE_FIELDS = ['offer', 'buyers', 'regions', 'budget', 'proof', 'avoid', 'tone', 'website', 'storage', 'email', 'sms', 'social', 'permission'] as const;

const leadTable = new LeadTable<Lead>({
  get: async () => (await chrome.storage.local.get(LEADS_KEY))[LEADS_KEY] as Lead[] | undefined,
  remove: () => chrome.storage.local.remove(LEADS_KEY),
});

/** Deletes the book and the sales profile ("Delete everything"). */
export async function clearLeadBook(): Promise<void> {
  await leadTable.clear();
  await chrome.storage.local.remove(PROFILE_KEY);
}

export const browserLeadStore: LeadStore = {
  get: () => leadTable.get(),
  set: leads => leadTable.set(leads),
  profile: {
    get: async () => ((await chrome.storage.local.get(PROFILE_KEY))[PROFILE_KEY] as SalesProfile | undefined) ?? {},
    set: p => chrome.storage.local.set({ [PROFILE_KEY]: p }),
  },
};

const STOP = 'do_not_contact';
/** A real buyer a hunt set aside because it does not meet the request yet (no published e-mail); lifted as soon as an address is found. */
const PENDING = 'pending';
const TEXT_FIELDS = ['name', 'company', 'email', 'phone', 'url', 'website', 'source', 'fit', 'value'] as const;
const OUTPUT_CHARS = 24_000;

export const LEADS_TOOL: AgentTool = {
  name: 'leads',
  source: 'agent',
  group: 'working',
  description:
    "The person's lead book (their CRM), kept in this browser and still there in later tasks. " +
    'save: add or update many leads in one call; a lead with the same e-mail, link, or name and company is updated, never doubled. ' +
    'update: change stage, follow-up date or add a note to leads picked by id, e-mail or link. ' +
    'enrich: give every saved lead without an e-mail the address its own website (or the company its post names) publishes, all at once. ' +
    'board: the pipeline at a glance (leads and value per stage, follow-ups overdue, leads gone quiet). list: look up leads by words, stage, or follow-ups that are due. remove: delete by id. csv: save the matching leads as a spreadsheet file in Downloads. ' +
    'Use it whenever the person finds, collects, contacts or follows up clients, prospects, candidates or contacts, and check it before writing to someone. ' +
    `Stages are usually new, contacted, replied, meeting, proposal, won, lost; "${STOP}" means never write to them again. Save only what a source really showed.`,
  parameters: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['save', 'update', 'list', 'remove', 'csv', 'board', 'rank', 'duplicates', 'merge', 'unmerge', 'profile', 'funnel', 'enrich'] },
      profile: { type: 'object', description: 'For profile: fields to set (offer, buyers, regions, budget, proof, avoid, tone, website, plus the own storage, email, sms, social and permission). Without it, profile shows what is stored', properties: { offer: { type: 'string' }, buyers: { type: 'string' }, regions: { type: 'string' }, budget: { type: 'string' }, proof: { type: 'string' }, avoid: { type: 'string' }, tone: { type: 'string' }, website: { type: 'string' }, storage: { type: 'string', description: 'Where the person keeps leads (their sheet, CRM, database) and how it is opened' }, email: { type: 'string', description: 'The mailbox outreach goes through (any provider) and how it is reached' }, sms: { type: 'string' }, social: { type: 'string' }, permission: { type: 'string', description: 'draft_only, ask_each, or the scope the person authorized, in their words' } }, additionalProperties: false },
      leads: {
        type: 'array',
        description: 'For save: the leads. For update: each needs id, email or url, plus what changes.',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            name: { type: 'string' },
            company: { type: 'string' },
            email: { type: 'string' },
            phone: { type: 'string' },
            url: { type: 'string', description: 'Where the lead was found or can be replied to' },
            website: { type: 'string' },
            source: { type: 'string' },
            stage: { type: 'string' },
            fit: { type: 'string', description: 'Why this lead suits the person, from what was read' },
            value: { type: 'string' },
            tags: { type: 'array', items: { type: 'string' } },
            next_follow_up: { type: 'string', description: 'YYYY-MM-DD, or empty to clear' },
            note: { type: 'string' },
            evidence: { type: 'string', description: 'What the source showed, in its words, that makes this a lead' },
            intent: { type: 'string', enum: ['explicit', 'strong_inferred', 'weak_inferred'], description: 'explicit: they asked for the service themselves; strong_inferred: something they said or did shows the need now (a hiring post, a complaint, a launch, a project under way); weak_inferred: only fits (on a map or list, no website, a free mailbox, a trade that could use it)' },
            published_at: { type: 'string', description: 'YYYY-MM-DD the source was posted, if it shows it' },
            email_source: { type: 'string', description: 'The page where the e-mail was read. Without it the address is stored as unverified' },
            email_verification: { type: 'string', enum: ['published_on_official_site', 'listed_in_authoritative_directory', 'syntax_valid', 'domain_mx_present', 'unverified'] },
            contact_page: { type: 'string', description: 'The official contact page, when no e-mail is published' },
            buyer: { type: 'string', enum: ['individual', 'small_business', 'company', 'agency', 'public_body', 'unknown'], description: 'Who they are. Solo people count as clients' },
            signals: { type: 'array', items: { type: 'string' }, description: 'Facts seen that explain the fit, each short and sourced' },
            budget: { type: 'string', description: 'Only if the source states one, in its words' },
            route: { type: 'string', description: 'How to reach them: email, contact form, reply on the post, message on the platform, with the link' },
          },
          additionalProperties: false,
        },
      },
      ids: { type: 'array', items: { type: 'string' }, description: 'For remove. For merge: the lead to keep first, then the ones folded into it. For unmerge: the lead that was kept' },
      query: { type: 'string', description: 'For list and csv: words to look for, best matches first; beginnings of words and one-letter typos count' },
      intent: { type: 'string', enum: ['explicit', 'strong_inferred', 'weak_inferred'], description: 'For list, rank and csv: only this level of demand' },
      buyer: { type: 'string', description: 'For list, rank and csv: only this kind of buyer' },
      has_email: { type: 'boolean', description: 'For list, rank and csv: only leads with (true) or without (false) an e-mail' },
      stage: { type: 'string', description: 'For list and csv' },
      due: { type: 'boolean', description: 'For list and csv: only follow-ups due today or earlier' },
    },
    required: ['action'],
    additionalProperties: false,
  },
};

type Row = Record<string, unknown>;

const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const low = (v?: string) => (v ?? '').trim().toLowerCase();
const link = (v?: string) => low(v).replace(/^https?:\/\/(www\.)?/, '').replace(/[/#]+$/, '');

/** The site's host without www, or '' when the value is not a web address. */
export function hostOf(v?: string): string {
  if (!v?.trim()) return '';
  try { return new URL(/^https?:\/\//i.test(v ?? '') ? v! : `https://${v}`).hostname.replace(/^www\./, '').toLowerCase(); } catch { return ''; }
}

/** The same lead: its e-mail, else its link, else its name at its company. Two people with different e-mails at one company stay two. */
export function sameLead(lead: Lead, row: Row): boolean {
  if (text(row.id)) return lead.id === text(row.id);
  const email = low(text(row.email));
  // The same company site is the same lead whichever source it was found on; a source link (a Reddit post, a directory page) never merges two leads.
  const site = hostOf(text(row.website));
  if (site && hostOf(lead.website) === site && (!email || !lead.email || low(lead.email) === email)) return true;
  if (email && lead.email) return low(lead.email) === email;
  const url = link(text(row.url));
  if (url && lead.url) return link(lead.url) === url;
  const who = [low(text(row.name)), low(text(row.company))];
  if (who.some(Boolean)) return who[0] === low(lead.name) && who[1] === low(lead.company);
  return !!email && low(lead.email) === email;
}

/**
 * The book by each thing sameLead compares, so a save looks only at leads that share one of them. Comparing every row with every lead parsed each lead's
 * address again for each row, which grew with the square of the book.
 */
function leadIndex(all: Lead[]): { find: (row: Row) => Lead | undefined; add: (lead: Lead) => void } {
  const by = new Map<string, Set<Lead>>();
  const order = new Map<Lead, number>();
  const keysOf = (v: { id?: unknown; website?: unknown; email?: unknown; url?: unknown; name?: unknown; company?: unknown }) => {
    const site = hostOf(text(v.website));
    return [text(v.id) && `i:${text(v.id)}`, site && `s:${site}`, low(text(v.email)) && `e:${low(text(v.email))}`, link(text(v.url)) && `u:${link(text(v.url))}`, `n:${low(text(v.name))}|${low(text(v.company))}`].filter(Boolean) as string[];
  };
  const add = (lead: Lead) => {
    if (!order.has(lead)) order.set(lead, order.size);
    for (const k of keysOf(lead)) by.set(k, (by.get(k) ?? new Set()).add(lead));
  };
  all.forEach(add);
  return {
    add,
    find: row => [...new Set(keysOf(row).flatMap(k => [...(by.get(k) ?? [])]))].sort((a, b) => order.get(a)! - order.get(b)!).find(l => sameLead(l, row)),
  };
}

/** Writes what the row carries onto the lead. A do-not-contact mark stays: finding the person again does not lift it. */
function apply(lead: Lead, row: Row, now: string, today: string): void {
  for (const field of TEXT_FIELDS) if (text(row[field])) lead[field] = text(row[field]);
  const stage = low(text(row.stage)).replace(/[\s-]+/g, '_');
  if (stage && lead.stage !== STOP) {
    lead.stage = stage;
    if (stage === 'contacted') lead.lastContacted = today;
  }
  if (Array.isArray(row.tags)) lead.tags = [...new Set([...(lead.tags ?? []), ...row.tags.map(text).filter(Boolean)])];
  if (typeof row.next_follow_up === 'string') lead.nextFollowUp = row.next_follow_up.trim() || undefined;
  if (lead.stage === STOP) lead.nextFollowUp = undefined;
  if (text(row.evidence)) lead.evidence = text(row.evidence);
  if (INTENTS.includes(text(row.intent) as never)) lead.intent = text(row.intent) as Lead['intent'];
  if (text(row.published_at)) lead.publishedAt = text(row.published_at);
  if (text(row.contact_page)) lead.contactPage = text(row.contact_page);
  if (['individual', 'small_business', 'company', 'agency', 'public_body', 'unknown'].includes(text(row.buyer))) lead.buyer = text(row.buyer) as Lead['buyer'];
  if (Array.isArray(row.signals)) lead.signals = [...new Set([...(lead.signals ?? []), ...row.signals.map(text).filter(Boolean)])];
  if (text(row.budget)) lead.budget = text(row.budget);
  if (text(row.route)) lead.route = text(row.route);
  if (text(row.email)) {
    // An address counts as found only with the page it was read on; anything else is kept, but labelled as not verified.
    const source = text(row.email_source);
    const claimed = text(row.email_verification);
    lead.emailSource = source || lead.emailSource;
    lead.emailVerification = (VERIFICATIONS.includes(claimed) && source ? claimed : source ? 'syntax_valid' : 'unverified') as EmailVerification;
  }
  if (lead.email && lead.tags?.includes(PENDING)) lead.tags = lead.tags.filter(t => t !== PENDING);
  if (!lead.observedAt || text(row.evidence) || text(row.url)) lead.observedAt = today;
  if (text(row.note)) lead.notes.push({ at: today, text: text(row.note) });
  lead.updatedAt = now;
}

function showProfile(p: SalesProfile): string {
  return PROFILE_FIELDS.filter(f => p[f]).map(f => `${f}: ${p[f]}`).join('\n');
}

/** What the hunt produced and what became of it: counts by stage, source, buyer, demand and contact quality, and replies by source. Counts only; a rate over a handful of leads is not a trend. */
export function funnel(all: Lead[]): string {
  if (!all.length) return 'leads · funnel: the book is empty.';
  const tally = (key: (l: Lead) => string) => { const m = new Map<string, number>(); for (const l of all) m.set(key(l), (m.get(key(l)) ?? 0) + 1); return [...m].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(', '); };
  const src = (l: Lead) => hostOf(l.url || l.website) || low(l.source) || 'unknown';
  const contacted = all.filter(l => (l.touches?.length ?? 0) > 0);
  const replied = all.filter(l => (l.replies?.length ?? 0) > 0);
  const bySource = new Map<string, { n: number; c: number; r: number }>();
  for (const l of all) { const e = bySource.get(src(l)) ?? { n: 0, c: 0, r: 0 }; e.n++; if (l.touches?.length) e.c++; if (l.replies?.length) e.r++; bySource.set(src(l), e); }
  return [
    `leads · funnel for ${all.length} leads`,
    `stages: ${tally(l => l.stage)}`,
    `demand: ${tally(l => l.intent ?? 'not recorded')}`,
    `buyers: ${tally(l => l.buyer ?? 'unknown')}`,
    `contact: ${tally(l => contactType(l))}`,
    `written to: ${contacted.length}, answered: ${replied.length}${contacted.length ? ` (${Math.round((replied.length / contacted.length) * 100)}% of those written to; few messages make this a rough guide only)` : ''}`,
    `by source (leads / written to / answered): ${[...bySource].sort((a, b) => b[1].n - a[1].n).slice(0, 12).map(([k, v]) => `${k} ${v.n}/${v.c}/${v.r}`).join(', ')}`,
  ].join('\n');
}

/** One place giving most of a run's leads: the host and its share, when there are enough leads to judge and fewer than three places. */
export function concentration(all: Lead[]): { host: string; n: number; total: number; hosts: number } | undefined {
  if (all.length < 6) return undefined;
  const hosts = new Map<string, number>();
  for (const l of all) { const h = hostOf(l.url || l.website) || low(l.source) || 'unknown'; hosts.set(h, (hosts.get(h) ?? 0) + 1); }
  const [host, n] = [...hosts].sort((a, b) => b[1] - a[1])[0]!;
  return n / all.length > 0.6 && hosts.size < 3 ? { host, n, total: all.length, hosts: hosts.size } : undefined;
}

/** Where the book's leads came from. One site giving most of them, or one kind of buyer, is said plainly so the search moves to other places. */
export function spread(all: Lead[]): string {
  if (all.length < 4) return '';
  const hosts = new Map<string, number>();
  for (const l of all) { const h = hostOf(l.url || l.website) || low(l.source) || 'unknown'; hosts.set(h, (hosts.get(h) ?? 0) + 1); }
  const [top, n] = [...hosts].sort((a, b) => b[1] - a[1])[0]!;
  const kinds = new Map<string, number>();
  for (const l of all) kinds.set(l.buyer ?? 'unknown', (kinds.get(l.buyer ?? 'unknown') ?? 0) + 1);
  const mix = [...kinds].map(([k, c]) => `${k} ${c}`).join(', ');
  const warn = n / all.length > 0.5 ? ` WARNING: ${n} of ${all.length} leads come from ${top}. Search other kinds of places before saving more from it.` : '';
  return ` · from ${hosts.size} site${hosts.size === 1 ? '' : 's'} · buyers: ${mix}${warn}`;
}

function matching(all: Lead[], args: Row, today: string): Lead[] {
  const asked = words(text(args.query));
  const scores = new Map<Lead, number>();
  const stage = low(text(args.stage)).replace(/[\s-]+/g, '_');
  const found = all.filter(lead => {
    if (stage && lead.stage !== stage) return false;
    if (args.due && !(lead.nextFollowUp && lead.nextFollowUp <= today)) return false;
    // Only a real intent value filters: a sentence put in the field ("show ranked leads") is not a filter, and must not empty the list.
    if (['explicit', 'strong_inferred', 'weak_inferred'].includes(text(args.intent)) && lead.intent !== text(args.intent)) return false;
    if (text(args.buyer) && lead.buyer !== text(args.buyer)) return false;
    if (typeof args.has_email === 'boolean' && !!lead.email !== args.has_email) return false;
    if (!asked.length) return true;
    // Who they are counts more than what was written about them; every word must be found somewhere.
    const who = words([lead.name, lead.company, lead.email, lead.website].filter(Boolean).join(' '));
    const rest = words([...TEXT_FIELDS.map(f => lead[f]), lead.stage, lead.evidence, lead.budget, ...(lead.tags ?? []), ...(lead.signals ?? []), ...lead.notes.map(n => n.text)].filter(Boolean).join(' '));
    let score = 0;
    for (const w of asked) {
      const s = Math.max(wordScore(w, who) * 4, wordScore(w, rest));
      if (!s) return false;
      score += s;
    }
    scores.set(lead, score);
    return true;
  });
  return asked.length ? found.sort((a, b) => scores.get(b)! - scores.get(a)!) : found;
}

const line = (lead: Lead) =>
  [
    `${lead.id} [${lead.stage}]`,
    [lead.name, lead.company].filter(Boolean).join(', '),
    lead.email && `${lead.email} (${contactType(lead)}; ${(lead.emailVerification ?? 'unverified').replace(/_/g, ' ')})`,
    !lead.email && lead.contactPage && `no e-mail verified; contact page ${lead.contactPage}`,
    lead.buyer && lead.buyer !== 'unknown' && lead.buyer.replace('_', ' '),
    lead.budget && `budget: ${lead.budget}`,
    !lead.email && lead.route && `reach via: ${lead.route}`,
    lead.phone,
    lead.url ?? lead.website,
    lead.value,
    lead.nextFollowUp && `follow up ${lead.nextFollowUp}`,
    lead.lastContacted && `last contacted ${lead.lastContacted}`,
    lead.fit,
    lead.notes.length ? `note ${lead.notes[lead.notes.length - 1].at}: ${lead.notes[lead.notes.length - 1].text}` : '',
  ]
    .filter(Boolean)
    .join(' · ');

/** A cell that starts like a formula is written as text, so opening the file in a spreadsheet runs nothing that came from a web page. */
function cell(v: unknown): string {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s) && !/^\+[\d\s().-]+$/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** The file to save for a `csv` call that produced rows, or null for any other call or result: the book is saved from the worker, never retyped by the model. */
export function csvSave(input: unknown, result: { text: string; isError: boolean }): { filename: string; content: string; mimeType: string } | null {
  if ((input as { action?: string } | null)?.action !== 'csv' || result.isError || result.text.startsWith('leads ')) return null;
  return { filename: 'leads.csv', content: result.text, mimeType: 'text/csv' };
}

/** A shared business mailbox (info@, hello@) the person can write to as the company. */
const SHARED_MAILBOX = /^(info|contact|hello|hi|enquiries|enquiry|inquiries|inquiry|office|admin|sales|support|reception|mail|team|bookings?|appointments?|service|customerservice|accounts?|general|hola|contacto|kontakt|post)$/i;

/** Leads whose address the person wrote themselves: that is where it comes from, so it is not reported as an address nobody read anywhere. */
export function addressesFromPerson(input: unknown, said: string): unknown {
  const args = input as { action?: unknown; leads?: unknown } | null;
  if (args?.action !== 'save' || !Array.isArray(args.leads)) return input;
  const given = new Set((said.toLowerCase().match(/[^\s@,;:<>()"']+@[^\s@,;:<>()"']+\.[a-z0-9-]{2,}/g) ?? []));
  if (!given.size) return input;
  return { ...args, leads: args.leads.map(l => (typeof l?.email === 'string' && !l.email_source && given.has(l.email.trim().toLowerCase()) ? { ...l, email_source: 'given by the person' } : l)) };
}

/**
 * How the lead is reached, kept apart because each is used differently: a company's shared mailbox, a person's own address (published in their profile or
 * named on their site), the site's contact form, or a reply or message where they posted.
 */
export function contactType(lead: Pick<Lead, 'email' | 'emailVerification' | 'contactPage' | 'route' | 'url'>): string {
  if (lead.email && !('emailBad' in lead && (lead as Lead).emailBad)) {
    if (lead.emailVerification === 'published_in_author_profile') return "the person's own e-mail (their profile)";
    return SHARED_MAILBOX.test(lead.email.split('@')[0] ?? '') ? 'company mailbox' : "a named person's e-mail";
  }
  if (lead.contactPage) return 'contact form';
  if (lead.route || lead.url) return 'reply or message where they posted';
  return 'none found';
}

export function leadsCsv(leads: Lead[]): string {
  const head = [...TEXT_FIELDS, 'contact_type', 'stage', 'tags', 'next_follow_up', 'last_contacted', 'messages_sent', 'notes', 'created'];
  const rows = leads.map(l => [
    ...TEXT_FIELDS.map(f => l[f]),
    contactType(l),
    l.stage,
    l.tags?.join('; '),
    l.nextFollowUp,
    l.lastContacted,
    l.touches?.length ?? 0,
    l.notes.map(n => `${n.at}: ${n.text}`).join(' | '),
    l.createdAt.slice(0, 10),
  ]);
  return [head, ...rows].map(r => r.map(cell).join(',')).join('\n');
}

function fit(lines: string[]): string {
  let out = '';
  for (const [i, l] of lines.entries()) {
    if (out.length + l.length > OUTPUT_CHARS) return `${out}\n${lines.length - i} more not shown; narrow with query or stage, or use csv.`;
    out += `\n${l}`;
  }
  return out;
}

const ORDER = ['new', 'queued', 'contacted', 'replied', 'meeting', 'proposal', 'nurture', 'won', 'lost', 'not_interested', 'wrong_person', 'bounced', STOP];
const QUIET_DAYS = 14;
const SHOWN_PER_STAGE = 5;

/** The first number in a value such as "1500-12500 INR" or "$2k"; the money is not added across currencies. */
function amount(value?: string): { n: number; unit: string } | null {
  const m = /(\d[\d,.]*)\s*(k)?/i.exec(value ?? '');
  if (!m) return null;
  const n = parseFloat(m[1].replace(/,/g, '')) * (m[2] ? 1000 : 1);
  const unit = (value ?? '').replace(m[0], '').replace(/[\d\s,.\-–]+/g, ' ').trim().slice(0, 6).toUpperCase();
  return Number.isFinite(n) ? { n, unit } : null;
}

export function board(all: Lead[], today: string): string {
  if (!all.length) return 'leads · the book is empty.';
  const stages = new Map<string, Lead[]>();
  for (const l of all) stages.set(l.stage, [...(stages.get(l.stage) ?? []), l]);
  const names = [...stages.keys()].sort((a, b) => (ORDER.indexOf(a) + 1 || 99) - (ORDER.indexOf(b) + 1 || 99) || a.localeCompare(b));
  const day = (d: string) => Math.round((Date.parse(`${today}T12:00:00`) - Date.parse(`${d}T12:00:00`)) / 86_400_000);
  const open = (l: Lead) => !['won', 'lost', 'not_interested', 'wrong_person', 'bounced', STOP].includes(l.stage);
  const lines = [`leads · pipeline, ${all.length} leads · today ${today}`];
  for (const name of names) {
    const group = stages.get(name)!;
    const money = new Map<string, number>();
    for (const l of group) {
      const a = amount(l.value);
      if (a) money.set(a.unit, (money.get(a.unit) ?? 0) + a.n);
    }
    lines.push(`${name} · ${group.length}${money.size ? ` · ${[...money].map(([u, n]) => `${Math.round(n)}${u ? ` ${u}` : ''}`).join(' + ')}` : ''}`);
    for (const l of group.slice(0, SHOWN_PER_STAGE)) lines.push(`  ${l.id} ${[l.name, l.company].filter(Boolean).join(', ') || l.email || l.url || ''}${l.nextFollowUp ? ` · follow up ${l.nextFollowUp}` : ''}`);
    if (group.length > SHOWN_PER_STAGE) lines.push(`  and ${group.length - SHOWN_PER_STAGE} more`);
  }
  const overdue = all.filter(l => open(l) && l.nextFollowUp && l.nextFollowUp < today);
  const quiet = all.filter(l => l.stage === 'contacted' && l.lastContacted && day(l.lastContacted) >= QUIET_DAYS && !(l.nextFollowUp && l.nextFollowUp >= today));
  const unreachable = all.filter(l => open(l) && !l.email && !l.url && !l.phone && !l.website);
  if (overdue.length) lines.push(`overdue follow-ups: ${overdue.map(l => `${l.id} (${day(l.nextFollowUp!)} days)`).join(', ')}`);
  if (quiet.length) lines.push(`gone quiet (contacted ${QUIET_DAYS}+ days ago, nothing scheduled): ${quiet.map(l => l.id).join(', ')}`);
  if (unreachable.length) lines.push(`no way to reach them saved: ${unreachable.map(l => l.id).join(', ')}`);
  return lines.join('\n');
}

const LEGAL = new Set(['ltd', 'limited', 'llc', 'llp', 'inc', 'incorporated', 'corp', 'corporation', 'co', 'company', 'gmbh', 'ag', 'sa', 'sarl', 'bv', 'pty', 'pvt', 'plc', 'fz', 'fze', 'fzco', 'fzllc', 'dmcc', 'the', 'and', '&']);
const nameTokens = (v?: string) => low(v).replace(/[^\p{L}\p{N}\s&]/gu, ' ').split(/\s+/).filter(t => t && !LEGAL.has(t));
const digits = (v?: string) => (v ?? '').replace(/\D/g, '');

interface Marks { site: string; email: string; phone: string; name: string[]; joined: string }
const marksOf = (l: Lead): Marks => {
  const name = nameTokens(l.company ?? l.name);
  const phone = digits(l.phone);
  return { site: hostOf(l.website), email: low(l.email), phone: phone.length >= 7 ? phone.slice(-9) : '', name, joined: name.join('') };
};

/** Why two leads may be one company, or '' when nothing says so. Names are compared without legal endings; similar names alone are a candidate, never a merge. */
export function whySame(a: Lead, b: Lead): string {
  return whyMarks(marksOf(a), marksOf(b));
}

function whyMarks(a: Marks, b: Marks): string {
  if (a.site && a.site === b.site) return 'same website';
  if (a.email && a.email === b.email) return 'same e-mail';
  if (a.phone && a.phone === b.phone) return 'same phone';
  const x = a.name, y = b.name;
  if (x.length && y.length) {
    const common = x.filter(t => y.includes(t)).length;
    const sim = common / (new Set([...x, ...y]).size);
    if (sim >= 0.8) return `names match after removing legal endings (${Math.round(sim * 100)}%)`;
    if (common >= 2 && common === Math.min(x.length, y.length)) return 'one name contains the other';
    // "Brightpth Studio" for "Brightpath Studio", "North wind" for "Northwind": one letter or a space apart. Short names differ by one letter too easily to say anything.
    // A different number is a different place (Studio 12, Studio 13).
    if (Math.min(a.joined.length, b.joined.length) >= 7 && digits(a.joined) === digits(b.joined) && withinOne(a.joined, b.joined)) return 'names one letter or space apart';
  }
  return '';
}

export function duplicateCandidates(all: Lead[]): string {
  // Only leads that share something telling are compared: every pair of a 10,000-lead book is 50 million comparisons, and half of it may be called "... Digital Agency".
  const marks = all.map(marksOf);
  const shelves = new Map<string, number[]>();
  const put = (k: string, i: number) => { const shelf = shelves.get(k); if (shelf) shelf.push(i); else shelves.set(k, [i]); };
  const found = new Map<number, string>();
  const compare = (a: number, b: number) => {
    if (a === b) return;
    const [i, j] = a < b ? [a, b] : [b, a];
    const pair = i * all.length + j;
    if (found.has(pair)) return;
    const why = whyMarks(marks[i]!, marks[j]!);
    if (why) found.set(pair, `${all[i]!.id} + ${all[j]!.id}: ${why}`);
  };
  marks.forEach((m, i) => {
    if (m.site) put(`s:${m.site}`, i);
    if (m.email) put(`e:${m.email}`, i);
    if (m.phone) put(`p:${m.phone}`, i);
    // Names within one letter share a form with one letter left out.
    if (m.joined.length >= 7) for (const form of new Set([m.joined, ...[...m.joined].map((_, at) => m.joined.slice(0, at) + m.joined.slice(at + 1))])) put(`t:${form}`, i);
  });
  for (const shelf of shelves.values()) for (let x = 0; x < shelf.length; x++) for (let y = x + 1; y < shelf.length; y++) compare(shelf[x]!, shelf[y]!);
  // Names that share most of their words share one of the rarest words of either: a word in thousands of names is only looked at when nothing rarer is left.
  const named = new Map<string, number[]>();
  marks.forEach((m, i) => { for (const t of new Set(m.name)) { const at = named.get(t); if (at) at.push(i); else named.set(t, [i]); } });
  marks.forEach((m, i) => {
    const rare = [...new Set(m.name)].sort((a, b) => named.get(a)!.length - named.get(b)!.length);
    for (const t of rare.slice(0, Math.floor(rare.length * 0.2) + 1)) for (const other of named.get(t)!) compare(i, other);
  });
  const out = [...found].sort((a, b) => a[0] - b[0]).map(([, line]) => line);
  return out.length ? `leads · ${out.length} pairs that may be one company (check, then merge with ids [keep, drop]; nothing is merged for you)${fit(out)}` : 'leads · no likely duplicates.';
}

function foldInto(keep: Lead, d: Lead): void {
  for (const f of [...TEXT_FIELDS, 'evidence', 'intent', 'publishedAt', 'emailVerification', 'emailSource', 'contactPage', 'nextFollowUp', 'lastContacted'] as const) if (!keep[f] && d[f]) (keep as unknown as Record<string, unknown>)[f] = d[f];
  keep.notes = [...keep.notes, ...d.notes, { at: d.createdAt.slice(0, 10), text: `merged from ${d.id}${d.url ? ` (${d.url})` : ''}` }];
  keep.touches = [...(keep.touches ?? []), ...(d.touches ?? [])];
  keep.replies = [...(keep.replies ?? []), ...(d.replies ?? [])];
  keep.tags = [...new Set([...(keep.tags ?? []), ...(d.tags ?? [])])];
  // A do-not-contact mark and a bounced address are never lost by a merge.
  if (d.stage === STOP) keep.stage = STOP;
  if (d.emailBad) keep.emailBad = true;
}

const INTENT_POINTS = { explicit: 40, strong_inferred: 25, weak_inferred: 10 } as const;
const VERIFIED_POINTS: Record<string, number> = { published_on_official_site: 20, published_in_author_profile: 20, published_on_matched_page: 15, listed_in_authoritative_directory: 15, domain_mx_present: 5, syntax_valid: 3, unverified: 0 };

/** Each lead's score with the reasons it was given. It is a way to order work, not a chance of winning the client. */
export function scoreLead(l: Lead, today: string): { score: number; label: string; reasons: string[]; missing: string[] } {
  const reasons: string[] = [];
  const missing: string[] = [];
  let score = 0;
  if (l.intent) { score += INTENT_POINTS[l.intent]; reasons.push(`${l.intent.replace('_', ' ')} signal (+${INTENT_POINTS[l.intent]})`); } else missing.push('no demand signal recorded');
  if (l.evidence) { score += 15; reasons.push('evidence quoted (+15)'); } else missing.push('no evidence excerpt');
  if (l.url || l.website) { score += 5; reasons.push('source link (+5)'); } else missing.push('no source link');
  const posted = l.publishedAt ?? l.observedAt;
  if (posted) {
    const age = Math.max(0, Math.round((Date.parse(`${today}T12:00:00`) - Date.parse(`${posted.slice(0, 10)}T12:00:00`)) / 86_400_000));
    const f = age <= 14 ? 20 : age <= 60 ? 12 : age <= 180 ? 5 : 0;
    score += f; reasons.push(`${l.publishedAt ? 'posted' : 'first seen'} ${age} days ago (+${f})`);
    if (age > 180) missing.push('old: check it is still current');
  } else missing.push('no date');
  if (l.email) {
    const p = VERIFIED_POINTS[l.emailVerification ?? 'unverified'];
    score += p; reasons.push(`e-mail ${(l.emailVerification ?? 'unverified').replace(/_/g, ' ')} (+${p})`);
    if (!p || p < 15) missing.push('e-mail not read from a published page');
  } else if (l.contactPage) { score += 5; reasons.push('official contact page (+5)'); missing.push('no e-mail verified'); } else missing.push('no way to reach them found');
  if (l.stage === STOP) return { score: 0, label: 'suppressed: do not contact', reasons: ['asked not to be contacted'], missing: [] };
  const label = l.intent === 'explicit' && l.evidence ? 'strong explicit intent' : !l.intent || !l.evidence ? 'insufficient evidence' : l.intent === 'weak_inferred' ? 'possible fit, no direct intent' : 'strong company fit';
  return { score, label, reasons, missing };
}

export function rankLeads(all: Lead[], today: string): string {
  if (!all.length) return 'leads · nothing to rank.';
  const rows = all.map(l => ({ l, ...scoreLead(l, today) })).sort((a, b) => b.score - a.score);
  return `leads · ranked ${rows.length} (evidence points, not a chance of winning)${fit(rows.map(r => `${r.score} · ${r.label} · ${r.l.id} ${[r.l.name, r.l.company].filter(Boolean).join(', ')} · ${r.reasons.join('; ')}${r.missing.length ? ` · missing: ${r.missing.join('; ')}` : ''}`))}`;
}

let queue: Promise<unknown> = Promise.resolve();

/** One piece of work on the book at a time, whichever tool does it: each reads the book, changes it and writes it back. */
export function inBook<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work);
  queue = run.catch(() => undefined);
  return run;
}

/** The person's own calendar day, as YYYY-MM-DD; a follow-up date means this day to them. */
export function dayOf(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function addDays(day: string, days: number): string {
  const d = new Date(`${day}T12:00:00`);
  d.setDate(d.getDate() + days);
  return dayOf(d);
}

export const STOP_STAGE = STOP;

/** One call at a time: parallel calls would each write the book they read and lose the others' leads. */
export function manageLeads(input: unknown, store: LeadStore = browserLeadStore, clock: () => Date = () => new Date()): Promise<{ text: string; isError: boolean }> {
  return inBook(() => handle((input ?? {}) as Row, store, clock()));
}

async function handle(args: Row, store: LeadStore, date: Date): Promise<{ text: string; isError: boolean }> {
  const action = text(args.action);
  const now = date.toISOString();
  // The person's own calendar day, which is what a follow-up date means to them.
  const today = dayOf(date);
  const all = await store.get();
  const rows = Array.isArray(args.leads) ? (args.leads as Row[]) : [];
  const ok = (t: string) => ({ text: t, isError: false });
  const bad = (t: string) => ({ text: `error INVALID_ARGUMENT\n${t}`, isError: true });

  if (action === 'list') {
    const found = matching(all, args, today);
    const counts = new Map<string, number>();
    for (const l of all) counts.set(l.stage, (counts.get(l.stage) ?? 0) + 1);
    return ok(`leads · ${found.length} of ${all.length} (${[...counts].map(([s, n]) => `${s} ${n}`).join(', ') || 'none saved yet'}) · today ${today}${spread(all)}${fit(found.map(line))}`);
  }
  if (action === 'board') return ok(board(all, today));
  if (action === 'funnel') return ok(funnel(all));
  if (action === 'profile') {
    const ps = store.profile;
    if (!ps) return bad('this lead book keeps no profile.');
    const current = await ps.get();
    const given = (args.profile ?? undefined) as Row | undefined;
    if (given && typeof given === 'object') {
      const next: SalesProfile = { ...current };
      for (const f of PROFILE_FIELDS) if (text(given[f])) next[f] = text(given[f]).slice(0, 1000);
      next.updatedAt = today;
      await ps.set(next);
      return ok(`leads · profile saved on this device.\n${showProfile(next)}`);
    }
    return ok(Object.keys(current).length ? `leads · profile\n${showProfile(current)}` : 'leads · no profile saved yet. Learn it from what the person said or their website, save it with action profile, and ask only for what is missing and would change who to look for.');
  }
  if (action === 'duplicates') return ok(duplicateCandidates(all));
  if (action === 'merge') {
    const ids = (Array.isArray(args.ids) ? args.ids : []).map(text);
    const [keepId, ...dropIds] = ids;
    const keep = all.find(l => l.id === keepId);
    const drop = all.filter(l => dropIds.includes(l.id) && l !== keep);
    if (!keep || !drop.length) return bad('merge needs ids: the lead to keep, then at least one other existing lead.');
    const { merged: _earlier, ...before } = structuredClone(keep);
    for (const d of drop) foldInto(keep, d);
    keep.merged = { before, dropped: structuredClone(drop), notes: keep.notes.length, touches: keep.touches?.length ?? 0, replies: keep.replies?.length ?? 0 };
    keep.updatedAt = now;
    await store.set(all.filter(l => !drop.includes(l)));
    return ok(`leads · merged ${drop.map(d => d.id).join(', ')} into ${keep.id}; nothing was lost: empty fields were filled, notes and messages kept. If that was wrong, unmerge with ids ["${keep.id}"] puts them apart again.${fit([line(keep)])}`);
  }
  if (action === 'unmerge') {
    const kept = all.find(l => l.id === (Array.isArray(args.ids) ? text(args.ids[0]) : ''));
    if (!kept?.merged) return bad('unmerge needs ids: a lead that others were merged into.');
    const { before, dropped, notes, touches, replies } = kept.merged;
    // What was written, sent or answered since the merge stays with the kept lead; a do-not-contact mark is never lifted.
    const back: Lead = { ...before, stage: kept.stage === STOP ? STOP : before.stage, notes: [...before.notes, ...kept.notes.slice(notes)], updatedAt: now };
    if (kept.touches && kept.touches.length > touches) back.touches = [...(before.touches ?? []), ...kept.touches.slice(touches)];
    if (kept.replies && kept.replies.length > replies) back.replies = [...(before.replies ?? []), ...kept.replies.slice(replies)];
    await store.set([...all.map(l => (l === kept ? back : l)), ...dropped.filter(d => !all.some(l => l.id === d.id))]);
    return ok(`leads · put apart again: ${[back, ...dropped].map(l => l.id).join(', ')}.${fit([back, ...dropped].map(line))}`);
  }
  if (action === 'rank') {
    const avoid = low((await store.profile?.get().catch(() => ({} as SalesProfile)))?.avoid).split(/[,;\n]+/).map(w => w.trim()).filter(w => w.length > 2);
    const found = matching(all, args, today);
    const hit = (l: Lead) => avoid.find(w => low([l.name, l.company, l.fit, l.evidence, l.source, l.buyer, ...(l.tags ?? [])].join(' ')).includes(w));
    const flagged = found.filter(hit);
    if (!found.length && all.length) return ok(`leads · none of the ${all.length} saved leads match that filter; call rank with no filter to rank them all.`);
    return ok(rankLeads(found.filter(l => !hit(l)), today) + (flagged.length ? `\nleft out because the profile says to avoid them: ${flagged.map(l => `${l.id} (${hit(l)})`).join(', ')}` : ''));
  }
  if (action === 'csv') {
    const found = matching(all, args, today);
    return ok(found.length ? leadsCsv(found) : all.length
      ? `leads · none of the ${all.length} saved leads match, so there is nothing to export. No file was created.`
      : 'leads · the book is empty (no leads saved yet; the pipeline is empty too), so there is nothing to export. No file was created.');
  }
  if (action === 'remove') {
    const ids = new Set((Array.isArray(args.ids) ? args.ids : []).map(text));
    const kept = all.filter(l => !ids.has(l.id));
    await store.set(kept);
    return ok(`leads · removed ${all.length - kept.length}; ${kept.length} kept.`);
  }
  if (action !== 'save' && action !== 'update') return bad('action must be save, update, list, remove, csv, board, rank, duplicates, merge or unmerge.');
  if (!rows.length) return bad(`${action} needs leads.`);

  const added: Lead[] = [];
  const changed: Lead[] = [];
  const stopped: string[] = [];
  let missed = 0;
  const index = leadIndex(all);
  for (const row of rows) {
    const found = index.find(row);
    if (found) {
      if (found.stage === STOP) stopped.push(found.id);
      apply(found, row, now, today);
      index.add(found);
      if (!added.includes(found)) changed.push(found);
    } else if (action === 'save' && ['name', 'company', 'email', 'phone', 'url', 'website'].some(f => text(row[f]))) {
      const lead: Lead = { id: `L${all.length + 1}-${date.getTime().toString(36).slice(-4)}`, stage: 'new', notes: [], createdAt: now, updatedAt: now };
      apply(lead, row, now, today);
      all.push(lead);
      index.add(lead);
      added.push(lead);
    } else missed++;
  }
  await store.set(all);
  return ok(
    `leads · ${added.length} added, ${changed.length} updated; ${all.length} in the book` +
      // By kind of need, so a hunt for people who asked can count its explicit asks apart from inferred prospects.
      // The evidence gate: an explicit ask counts as complete only with its words, its date and a way to reach them (an e-mail with where it was published).
      `${((asks = all.filter(l => l.intent === 'explicit' && l.stage !== STOP)) => ` (${asks.length} explicit asks, ${asks.filter(l => l.evidence && l.publishedAt && l.email && !l.emailBad).length} of them complete with their words, date and a published e-mail; ${all.length - asks.length} prospects or unmarked)`)()}.` +
      (missed ? ` ${missed} not ${action === 'update' ? 'found: list them first and pass the id' : 'saved: each needs a name, company, e-mail, phone or link'}.` : '') +
      (stopped.length ? ` ${stopped.join(', ')} asked not to be contacted: do not write to them.` : '') +
      (rows.length <= 20 ? fit([...added, ...changed].map(line)) : ''),
  );
}

/** What the enrich step needs from the contact finder: contacts for many entries at once (see contactsFor). */
export type FindContactsFor = (entries: string[]) => Promise<Array<{ entry: string; site?: string; via?: string; emails: string[]; phones: string[]; read: string[]; problem?: string }>>;

/**
 * enrich: every saved lead without an e-mail (or those the query picks) gets the address its own website publishes, all at once, on this device: the lead's
 * website, or the organization its post or job ad names. Each address keeps the page it was read on and is marked published_on_official_site. A lead whose
 * post names no website of its own keeps its link as the way to reach them, and the result says why for each. Nothing is guessed.
 */
const ENRICH_BATCH = 20;
/** Well inside the time a silent call is given: what is left is taken up by the next call. */
const ENRICH_BUDGET_MS = 5 * 60_000;

export async function enrichLeads(
  input: unknown,
  find: FindContactsFor,
  store: LeadStore = browserLeadStore,
  clock: () => Date = () => new Date(),
  authors?: (posts: AuthorPost[]) => Promise<Map<string, AuthorContact>>,
  lookUp?: (seekers: Seeker[]) => Promise<Map<string, FoundAddress>>,
  run: { progress?: (line: string) => void; budgetMs?: number; stopped?: () => boolean } = {},
): Promise<{ text: string; isError: boolean }> {
  const args = (input ?? {}) as Row;
  const today = dayOf(clock());
  const only = Array.isArray(args.only) ? new Set((args.only as unknown[]).map(String)) : null;
  let picked = matching(await store.get(), { ...args, has_email: false }, today).filter(l => !l.emailBad && l.stage !== STOP && (l.website || l.url) && (!only || only.has((l.website || l.url)!)));
  if (!picked.length) return { text: 'leads enrich · no saved lead without an e-mail has a website or link to look at.', isError: false };
  const now = clock().toISOString();
  // The budget covers every wait, not only the gaps between batches: one site or profile that never answers must not hold the call (seen: ten minutes).
  const started = Date.now();
  const budget = run.budgetMs ?? ENRICH_BUDGET_MS;
  let late = false;
  const within = async <T>(work: Promise<T>, empty: T, atMost = budget): Promise<T> => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const over = new Promise<T>(resolve => (timer = setTimeout(() => { late = true; resolve(empty); }, Math.min(atMost, Math.max(budget / 20, budget - (Date.now() - started))))));
    try {
      return await Promise.race([work.catch(() => empty), over]);
    } finally {
      clearTimeout(timer);
    }
  };
  // A saved ask is first reached through its author: the e-mail in their public profile, else the website that profile links (author-contacts.ts).
  // A lead that already got a website keeps it; the post page is read only for those the profile did not settle.
  const post = (l: Lead): AuthorPost | null => (l.url && l.source && l.name && !l.website ? { source: l.source, author: l.name, url: l.url } : null);
  const profiles = authors ? await within(authors(picked.map(post).filter((p): p is AuthorPost => !!p)), new Map<string, AuthorContact>(), budget / 3) : new Map<string, AuthorContact>();
  late = false;
  const profileOf = (l: Lead) => { const p = post(l); return p ? profiles.get(authorKey(p)) : undefined; };
  let fromProfile = 0;
  await inBook(async () => {
    const all = await store.get();
    for (const lead of picked) {
      const c = profileOf(lead);
      const current = all.find(l => l.id === lead.id);
      if (!c || !current || current.email) continue;
      if (c.emails[0]) {
        current.email = c.emails[0];
        current.emailSource = c.emailFrom ?? c.profile;
        current.emailVerification = 'published_in_author_profile';
        current.tags = current.tags?.filter(t => t !== PENDING);
        current.notes.push({ at: now, text: `e-mail the author published in their profile ${c.emailFrom ?? c.profile}${c.emailFrom ? ` (linked from ${c.profile})` : ''}` });
        lead.email = current.email;
        fromProfile++;
      } else if (c.sites[0] && !current.website) {
        current.website = c.sites[0];
        lead.website = c.sites[0];
        current.notes.push({ at: now, text: `website linked from the author's profile ${c.profile}` });
      }
      current.updatedAt = now;
    }
    await store.set(all);
  });
  // The ones not tried yet come first (a tried lead was stamped), so calling again goes on rather than round.
  picked = picked.filter(l => !l.email).sort((a, b) => String(a.updatedAt ?? '').localeCompare(String(b.updatedAt ?? '')));
  const reasons = new Map<string, number>();
  let emailed = 0;
  let sited = 0;
  // Read in small batches, each saved as soon as it is read: a long book never holds its results until the last site, and never runs past the time a call may take.
  const inTime = () => !run.stopped?.() && Date.now() - started < budget;
  let looked = 0;
  while (looked < picked.length && !run.stopped?.() && (looked === 0 || inTime())) {
  const batch = picked.slice(looked, looked + ENRICH_BATCH);
  const found = await within(find([...new Set(batch.map(l => (l.website || l.url)!))]), null);
  if (!found) {
    // Out of time or the reader failed: these stay untried, and everything found so far is saved.
    if (late) break;
    throw new Error('the sites of these leads could not be read');
  }
  const byEntry = new Map(found.map(f => [f.entry, f]));
  await inBook(async () => {
    const all = await store.get();
    for (const lead of batch) {
      const f = byEntry.get((lead.website || lead.url)!);
      const current = all.find(l => l.id === lead.id);
      if (!f || !current || current.email) continue;
      if (f.site && !current.website) { current.website = f.site; sited++; }
      if (f.emails.length) {
        current.email = f.emails[0];
        current.emailSource = f.read[0] ?? f.site;
        current.emailVerification = 'published_on_official_site';
        current.tags = current.tags?.filter(t => t !== PENDING);
        if (!current.phone && f.phones[0]) current.phone = f.phones[0];
        current.notes.push({ at: now, text: `e-mail read on ${current.emailSource}${f.via ? ` (site named by ${f.via})` : ''}${f.emails.length > 1 ? `; also ${f.emails.slice(1, 4).join(', ')}` : ''}` });
        current.updatedAt = now;
        emailed++;
      } else {
        const why = f.problem ?? 'the site publishes no e-mail on its home, contact or about pages';
        reasons.set(why, (reasons.get(why) ?? 0) + 1);
        if (f.site && !current.contactPage) current.contactPage = f.read.find(p => /contact/i.test(p)) ?? f.site;
        current.updatedAt = now;
      }
    }
    await store.set(all);
  });
  looked += batch.length;
  run.progress?.(`${looked} of ${picked.length} leads looked at, ${emailed} e-mails found and saved`);
  }
  const notLooked = picked.length - looked;
  picked = picked.slice(0, looked);
  // Whoever is still without an address is looked up by who they are (email-finder.ts).
  let lookedUp = 0;
  const unreached = lookUp ? (await store.get()).filter(l => !l.email && picked.some(p => p.id === l.id)) : [];
  for (let from = 0; lookUp && from < unreached.length && inTime(); from += ENRICH_BATCH) {
    const addresses = await within(lookUp(unreached.slice(from, from + ENRICH_BATCH).map(l => ({ key: l.id, title: l.fit ?? '', text: l.evidence ?? '', url: (l.url || l.website)!, ...(l.name ? { name: l.name } : {}), ...(l.company ? { company: l.company } : {}) }))), new Map<string, FoundAddress>());
    await inBook(async () => {
      const all = await store.get();
      for (const [id, f] of addresses) {
        const current = all.find(l => l.id === id);
        if (!current || current.email) continue;
        if (f.site && !current.website) current.website = f.site;
        if (f.form && !current.contactPage) current.contactPage = f.form;
        if (f.email) {
          current.email = f.email;
          current.emailSource = f.from;
          current.emailVerification = 'published_on_matched_page';
          current.tags = current.tags?.filter(t => t !== PENDING);
          current.notes.push({ at: now, text: `address found by looking up the buyer: ${f.from}` });
          lookedUp++;
        }
        current.updatedAt = now;
      }
      await store.set(all);
    });
  }
  emailed += lookedUp;
  const left = picked.length - emailed;
  return {
    text: [
      `leads enrich · ${picked.length + fromProfile} leads looked at · ${emailed + fromProfile} now have a published e-mail${fromProfile ? ` (${fromProfile} from the author's own profile)` : ''}${lookedUp ? ` (${lookedUp} by looking up who they are)` : ''} · ${sited} got their own website · ${left} still without`,
      ...[...reasons].map(([why, n]) => `- ${n}: ${why}`),
      left ? 'Those keep their link (or contact page) as the way to reach them.' : '',
      notLooked ? `${notLooked} more were not looked at yet: everything found so far is saved, call leads enrich again for the rest.` : '',
    ].filter(Boolean).join('\n'),
    isError: false,
  };
}
