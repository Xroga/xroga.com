// `leads`: the person's lead book, kept in this browser. Leads are saved, moved through stages, noted, scheduled for a
// follow-up, marked do-not-contact and exported, across tasks and days. Nothing is sent anywhere: writing to a lead is
// done by other tools under the person's approval.
// What a lead book has to hold (stages, notes, reminders, an opt-out that a later import cannot undo) is what open CRMs
// agree on; the code is Xroga's own.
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
  /** The address bounced or was refused: never use it again. */
  emailBad?: boolean;
  createdAt: string;
  updatedAt: string;
}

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
}

export const browserLeadStore: LeadStore = {
  get: async () => ((await chrome.storage.local.get(LEADS_KEY))[LEADS_KEY] as Lead[] | undefined) ?? [],
  set: leads => chrome.storage.local.set({ [LEADS_KEY]: leads }),
};

const STOP = 'do_not_contact';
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
    'board: the pipeline at a glance (leads and value per stage, follow-ups overdue, leads gone quiet). list: look up leads by words, stage, or follow-ups that are due. remove: delete by id. csv: save the matching leads as a spreadsheet file in Downloads. ' +
    'Use it whenever the person finds, collects, contacts or follows up clients, prospects, candidates or contacts, and check it before writing to someone. ' +
    `Stages are usually new, contacted, replied, meeting, proposal, won, lost; "${STOP}" means never write to them again. Save only what a source really showed.`,
  parameters: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['save', 'update', 'list', 'remove', 'csv', 'board'] },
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
          },
          additionalProperties: false,
        },
      },
      ids: { type: 'array', items: { type: 'string' }, description: 'For remove' },
      query: { type: 'string', description: 'For list and csv: words to look for' },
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

/** The same lead: its e-mail, else its link, else its name at its company. Two people with different e-mails at one company stay two. */
export function sameLead(lead: Lead, row: Row): boolean {
  if (text(row.id)) return lead.id === text(row.id);
  const email = low(text(row.email));
  if (email && lead.email) return low(lead.email) === email;
  const url = link(text(row.url));
  if (url && lead.url) return link(lead.url) === url;
  const who = [low(text(row.name)), low(text(row.company))];
  if (who.some(Boolean)) return who[0] === low(lead.name) && who[1] === low(lead.company);
  return !!email && low(lead.email) === email;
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
  if (text(row.note)) lead.notes.push({ at: today, text: text(row.note) });
  lead.updatedAt = now;
}

function matching(all: Lead[], args: Row, today: string): Lead[] {
  const words = low(text(args.query)).split(/\s+/).filter(Boolean);
  const stage = low(text(args.stage)).replace(/[\s-]+/g, '_');
  return all.filter(lead => {
    if (stage && lead.stage !== stage) return false;
    if (args.due && !(lead.nextFollowUp && lead.nextFollowUp <= today)) return false;
    if (!words.length) return true;
    const hay = low([...TEXT_FIELDS.map(f => lead[f]), lead.stage, ...(lead.tags ?? []), ...lead.notes.map(n => n.text)].join(' '));
    return words.every(w => hay.includes(w));
  });
}

const line = (lead: Lead) =>
  [
    `${lead.id} [${lead.stage}]`,
    [lead.name, lead.company].filter(Boolean).join(', '),
    lead.email,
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

export function leadsCsv(leads: Lead[]): string {
  const head = [...TEXT_FIELDS, 'stage', 'tags', 'next_follow_up', 'last_contacted', 'messages_sent', 'notes', 'created'];
  const rows = leads.map(l => [
    ...TEXT_FIELDS.map(f => l[f]),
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
    return ok(`leads · ${found.length} of ${all.length} (${[...counts].map(([s, n]) => `${s} ${n}`).join(', ') || 'none saved yet'}) · today ${today}${fit(found.map(line))}`);
  }
  if (action === 'board') return ok(board(all, today));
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
  if (action !== 'save' && action !== 'update') return bad('action must be save, update, list, remove or csv.');
  if (!rows.length) return bad(`${action} needs leads.`);

  const added: Lead[] = [];
  const changed: Lead[] = [];
  const stopped: string[] = [];
  let missed = 0;
  for (const row of rows) {
    const found = all.find(l => sameLead(l, row));
    if (found) {
      if (found.stage === STOP) stopped.push(found.id);
      apply(found, row, now, today);
      if (!added.includes(found)) changed.push(found);
    } else if (action === 'save' && ['name', 'company', 'email', 'phone', 'url', 'website'].some(f => text(row[f]))) {
      const lead: Lead = { id: `L${all.length + 1}-${date.getTime().toString(36).slice(-4)}`, stage: 'new', notes: [], createdAt: now, updatedAt: now };
      apply(lead, row, now, today);
      all.push(lead);
      added.push(lead);
    } else missed++;
  }
  await store.set(all);
  return ok(
    `leads · ${added.length} added, ${changed.length} updated; ${all.length} in the book.` +
      (missed ? ` ${missed} not ${action === 'update' ? 'found: list them first and pass the id' : 'saved: each needs a name, company, e-mail, phone or link'}.` : '') +
      (stopped.length ? ` ${stopped.join(', ')} asked not to be contacted: do not write to them.` : '') +
      (rows.length <= 20 ? fit([...added, ...changed].map(line)) : ''),
  );
}
