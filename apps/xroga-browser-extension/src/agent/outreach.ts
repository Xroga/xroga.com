// `outreach`: the follow-up side of the lead book. It keeps what was sent to each lead and when, schedules the next
// follow-up on a cadence, applies what a reply means (stop, wait, answer), warns when a message repeats an earlier one
// or would reach a second person at one company the same week, and reports what is working.
// The tool itself only records and checks. The messages are sent by the agent with the page tools, from the person's own mailbox or account in
// their tab, when they ask for it; the send click passes the same approval gate as any other, at the level the person set.
import type { AgentTool } from './tools';
import { addDays, browserLeadStore, dayOf, inBook, sameLead, STOP_STAGE, type Lead, type LeadStore } from './leads';

const DEFAULT_GAPS = [3, 7, 14];
const OUTPUT_CHARS = 24_000;
const SAME_COMPANY_DAYS = 3;
const MAIL_BODY_CHARS = 1_800;
/** Mailboxes people own, not companies: two addresses at one of these are two unrelated people. */
const PERSONAL_MAIL = /^(gmail|googlemail|outlook|hotmail|live|msn|yahoo|ymail|icloud|me|aol|proton|protonmail|gmx|mail|zoho|qq|163|yandex)\./i;
const ENDED = new Set([STOP_STAGE, 'won', 'lost', 'not_interested', 'wrong_person', 'bounced']);
const KINDS = ['interested', 'question', 'meeting', 'not_now', 'not_interested', 'unsubscribe', 'out_of_office', 'bounced', 'wrong_person', 'not_eligible'] as const;

export const OUTREACH_TOOL: AgentTool = {
  name: 'outreach',
  source: 'agent',
  group: 'working',
  description:
    'Mail and follow-ups for the leads in the lead book. YOU send them from the person\'s mail tab, with no new search and no asking: each their own full pitch (their need, why this person, next step), many with submit_each, then log. ' +
    'due: who to write to now, with the step they are on, what was sent last, how to reach them and what is known about them (set first: true for leads not yet written to). ' +
    'check: before sending, tests a draft for placeholders left in and for being too close to a message already sent to someone else. ' +
    'log: record messages sent; it schedules the next follow-up (gaps in days, default 3, 7, 14) and ends the sequence after the last. ' +
    'reply: record what a lead answered (interested, question, meeting, not_now, not_interested, unsubscribe, out_of_office, bounced, wrong_person); it stops or delays the follow-ups as that answer means. ' +
    'mailto: compose links, filled in. stats: what has been sent and answered, by source and by step. ' +
    'Write each message from that lead\'s own facts, never one text for all.',
  parameters: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: ['due', 'check', 'log', 'reply', 'mailto', 'stats'] },
      first: { type: 'boolean', description: 'For due: leads that have not been written to yet' },
      entries: {
        type: 'array',
        description: 'For log and reply: the lead is picked by id, e-mail or link',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            email: { type: 'string' },
            url: { type: 'string' },
            channel: { type: 'string', description: 'log: email, site form, direct message, phone...' },
            subject: { type: 'string' },
            text: { type: 'string', description: 'log: the message as sent. reply: the reply as received (an opt-out or threat in it is caught by code)' },
            gaps: { type: 'array', items: { type: 'number' }, description: 'log: days to wait after each message' },
            kind: { type: 'string', enum: [...KINDS], description: 'reply' },
            note: { type: 'string' },
            // The reply as received, so an opt-out or a threat in it is caught by code.
            days: { type: 'number', description: 'reply: days until the next contact, for not_now and out_of_office' },
          },
          additionalProperties: false,
        },
      },
      text: { type: 'string', description: 'For check: the draft' },
      channel: { type: 'string', description: 'For check: where it will be posted or sent (email, reddit, linkedin, other). A platform has its own rules, and breaking them can get the person\'s account banned' },
      to: { type: 'string', description: 'For mailto and check (the address the draft goes to: it is tested against the lead book)' },
      subject: { type: 'string', description: 'For mailto' },
      body: { type: 'string', description: 'For mailto' },
    },
    required: ['action'],
    additionalProperties: false,
  },
};

/** What a platform's own etiquette would reject. A ban on the person's account costs far more than a lost lead, so these are said before anything is posted. */
export function platformProblems(draft: string, channel: string): string[] {
  const c = channel.toLowerCase();
  const out: string[] = [];
  if (c === 'reddit') {
    if (/https?:\/\/|www\.|\b[a-z0-9-]+\.(com|io|co|net|org|dev|app)\b/i.test(draft)) out.push('reddit: a link in a comment reads as promotion and is often removed; most communities ban it');
    if (/\b(we offer|our (services?|agency|team|company)|i offer|hire (me|us)|dm me|message me|check out my|book a call|my portfolio)\b/i.test(draft)) out.push('reddit: this advertises a service. Answer the person\'s actual problem first, give real help, and leave the pitch out; offer to talk only if they ask');
    if (draft.length < 120) out.push('reddit: very short replies look like spam; say something specific to their post');
  } else if (c === 'linkedin') {
    if (draft.length > 300) out.push('linkedin: a connection note is limited to about 300 characters');
    if (/\b(dear sir|i hope this (message|email) finds you|touch base|synergy)\b/i.test(draft)) out.push('linkedin: this reads like a template; mention something specific from their post or profile');
  }
  return out;
}

type Row = Record<string, unknown>;
type Result = { text: string; isError: boolean };
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const ok = (t: string): Result => ({ text: t, isError: false });
const bad = (t: string): Result => ({ text: `error INVALID_ARGUMENT\n${t}`, isError: true });
const who = (l: Lead) => [l.name, l.company].filter(Boolean).join(', ') || l.email || l.url || l.id;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00`) - Date.parse(`${from}T12:00:00`)) / 86_400_000);

/** Three-word runs of a message, for comparing two messages. */
function shingles(message: string): Set<string> {
  const words = message.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  return new Set(words.slice(0, Math.max(0, words.length - 2)).map((_, i) => words.slice(i, i + 3).join(' ')));
}

export function similarity(a: string, b: string): number {
  const x = shingles(a);
  const y = shingles(b);
  if (x.size < 6 || y.size < 6) return 0;
  let both = 0;
  for (const s of x) if (y.has(s)) both++;
  return both / (x.size + y.size - both);
}

/** Opt-outs and threats are recognised by code, before and above any judgement of the model: a reply that says stop is a stop whatever kind it was filed under. */
const OPT_OUT = /\b(unsubscribe|opt[- ]?out|remove me|take me off|stop (emailing|writing|contacting|messaging|sending)|do not (contact|email|message|write)|don'?t (contact|email|message|write)|no more (emails?|messages?)|leave me alone|not interested,? (please )?(stop|remove))\b/i;
const THREAT = /\b(lawyer|attorney|legal action|sue (you|us)|report (you|this)|spam (complaint|report)|gdpr|data protection|harass|police|scam)\b/i;
export function hardKind(reply: string): 'unsubscribe' | 'escalate' | undefined {
  if (THREAT.test(reply)) return 'escalate';
  if (OPT_OUT.test(reply)) return 'unsubscribe';
  return undefined;
}

/** Words that mark a draft as spam or as leaked instructions: said before sending, never decided by the model alone. */
const SPAMMY = /\b(act now|limited time|100% (free|guaranteed)|guaranteed (results|income|roi)|no obligation|click here|risk[- ]free|once in a lifetime|urgent(ly)?!|make money fast)\b/i;
const LEAKED = /\b(as an ai|language model|nanobrowser note|system prompt|tool call|lead book)\b/i;

const PLACEHOLDER = /\[[^\]\n]{1,40}\]|\{\{[^}\n]*\}\}|\{[A-Za-z_ ]{2,30}\}|<(?:name|company|first ?name|your [a-z ]+)>|\bXXX+\b/i;

function closest(all: Lead[], draft: string, except?: Lead): { lead: Lead; at: string; score: number }[] {
  return all
    .flatMap(l => (l === except ? [] : (l.touches ?? []).map(t => ({ lead: l, at: t.at, score: similarity(draft, t.text) }))))
    .filter(m => m.score >= 0.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, 3);
}

function companyDomain(l: Lead): string {
  const host = (l.email?.split('@')[1] ?? '').toLowerCase();
  return host && !PERSONAL_MAIL.test(host) ? host : '';
}

/** Another person at the same company who was written to a day or two ago. */
function recentColleague(all: Lead[], lead: Lead, today: string): Lead | undefined {
  const domain = companyDomain(lead);
  return domain ? all.find(o => o !== lead && companyDomain(o) === domain && o.lastContacted && daysBetween(o.lastContacted, today) <= SAME_COMPANY_DAYS) : undefined;
}

const reach = (l: Lead) =>
  [l.email && !l.emailBad ? `e-mail ${l.email}` : l.emailBad ? 'e-mail bounced' : '', l.url ? `reply at ${l.url}` : '', l.phone ? `phone ${l.phone}` : '', l.website ? `site ${l.website}` : ''].filter(Boolean).join(' · ') || 'no way to reach them saved';

function fit(lines: string[]): string {
  let out = '';
  for (const [i, line] of lines.entries()) {
    if (out.length + line.length > OUTPUT_CHARS) return `${out}\n${lines.length - i} more not shown.`;
    out += `${out ? '\n' : ''}${line}`;
  }
  return out;
}

export function manageOutreach(input: unknown, store: LeadStore = browserLeadStore, clock: () => Date = () => new Date()): Promise<Result> {
  return inBook(() => handle((input ?? {}) as Row, store, clock()));
}

async function handle(args: Row, store: LeadStore, date: Date): Promise<Result> {
  const action = text(args.action);
  const today = dayOf(date);
  const all = await store.get();
  const entries = Array.isArray(args.entries) ? (args.entries as Row[]) : [];

  if (action === 'check') {
    const draft = text(args.text);
    if (!draft) return bad('check needs text.');
    const problems: string[] = [];
    const left = draft.match(PLACEHOLDER);
    if (left) problems.push(`a placeholder is still in it: ${left[0]}`);
    for (const m of closest(all, draft)) problems.push(`${Math.round(m.score * 100)}% the same as the message sent to ${who(m.lead)} on ${m.at}: write this one from this lead's own facts`);
    problems.push(...platformProblems(draft, text(args.channel)));
    if (SPAMMY.test(draft)) problems.push(`it uses spam wording ("${draft.match(SPAMMY)![0]}"): say the plain fact instead`);
    if (LEAKED.test(draft)) problems.push(`it contains text that looks copied from instructions or tools ("${draft.match(LEAKED)![0]}")`);
    const to = text(args.to);
    if (to) {
      if (!/^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(to)) problems.push(`the address "${to}" is not a valid e-mail address`);
      const known = all.find(l => l.email?.toLowerCase() === to.toLowerCase());
      if (!known) problems.push(`${to} is not on any lead in the lead book: save the lead with where the address was read first`);
      else if (known.stage === STOP_STAGE || known.emailBad) problems.push(`${who(known)} ${known.stage === STOP_STAGE ? 'asked not to be contacted' : 'has an address that bounced'}: do not write`);
      else if (known.emailVerification === 'unverified' || !known.emailVerification) problems.push(`the address of ${who(known)} was not read from a page: it is unverified`);
    }
    return ok(problems.length ? `outreach · do not send yet:\n- ${problems.join('\n- ')}` : 'outreach · nothing wrong found: no placeholder left in, and not close to any earlier message.');
  }

  if (action === 'mailto') {
    const to = text(args.to);
    if (!/^[^@\s,;]+@[^@\s,;]+\.[^@\s,;]+$/.test(to)) return bad('mailto needs one e-mail address in to.');
    const lead = all.find(l => l.email?.toLowerCase() === to.toLowerCase());
    if (lead && (lead.stage === STOP_STAGE || lead.emailBad)) return { text: `error DO_NOT_CONTACT\n${who(lead)} ${lead.stage === STOP_STAGE ? 'asked not to be contacted' : 'has an address that bounced'}: do not write.`, isError: true };
    const body = text(args.body);
    const cut = body.length > MAIL_BODY_CHARS;
    const link = `mailto:${encodeURIComponent(to).replace(/%40/g, '@')}?subject=${encodeURIComponent(text(args.subject))}&body=${encodeURIComponent(cut ? body.slice(0, MAIL_BODY_CHARS) : body)}`;
    const gmail = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(to)}&su=${encodeURIComponent(text(args.subject))}&body=${encodeURIComponent(cut ? body.slice(0, MAIL_BODY_CHARS) : body)}`;
    return ok(
      `outreach · send it yourself. Gmail or Google Workspace: open ${gmail} in the person's tab, then press Send there.\nAny other webmail (Spacemail, Outlook, cPanel…): open their mailbox, compose, fill the same To, Subject and message, press Send.\nWith no webmail open to you: ${link} opens their mail program.\nAttach files before sending; after it shows as sent, record it with action log.${cut ? ' A link holds only part of this message: type the whole message into the compose box.' : ''}`,
    );
  }

  if (action === 'due') {
    const first = !!args.first;
    const due = all
      .filter(l => !ENDED.has(l.stage) && (first ? !(l.touches?.length) && !l.nextFollowUp : !!l.nextFollowUp && l.nextFollowUp <= today))
      .sort((a, b) => (a.nextFollowUp ?? '').localeCompare(b.nextFollowUp ?? ''));
    const lines = due.map(l => {
      const sent = l.touches?.length ?? 0;
      const last = l.touches?.[sent - 1];
      const total = l.sequence ? l.sequence.gaps.length + 1 : DEFAULT_GAPS.length + 1;
      return [
        `${l.id} · ${who(l)}`,
        first ? 'not written to yet' : `message ${sent + 1} of ${total}, due ${l.nextFollowUp}${l.nextFollowUp! < today ? ` (${daysBetween(l.nextFollowUp!, today)} days late)` : ''}`,
        last ? `last sent ${last.at} by ${last.channel}${last.subject ? `, "${last.subject}"` : ''}: ${last.text.slice(0, 220)}` : '',
        reach(l),
        l.fit && `why they fit: ${l.fit}`,
        l.notes.length && `note: ${l.notes[l.notes.length - 1].text}`,
        recentColleague(all, l, today) && `hold: ${who(recentColleague(all, l, today)!)} at the same company was written to in the last ${SAME_COMPANY_DAYS} days`,
      ]
        .filter(Boolean)
        .join('\n  ');
    });
    const head = `outreach · ${due.length} ${first ? 'not yet written to' : 'due'} · today ${today}`;
    return ok(due.length ? `${head}\n${fit(lines)}` : `${head}. Nothing waiting${first ? '' : ': saved leads with a follow-up date appear here when it comes'}.`);
  }

  if (action === 'stats') {
    const written = all.filter(l => l.touches?.length);
    const answered = written.filter(l => l.replies?.some(r => r.kind !== 'out_of_office' && r.kind !== 'bounced'));
    const by = new Map<string, [number, number]>();
    for (const l of written) {
      const c = by.get(l.source || 'unknown') ?? [0, 0];
      c[0]++;
      if (answered.includes(l)) c[1]++;
      by.set(l.source || 'unknown', c);
    }
    const step = new Map<number, number>();
    for (const l of answered) for (const r of l.replies!.slice(0, 1)) step.set(r.afterStep, (step.get(r.afterStep) ?? 0) + 1);
    const kinds = new Map<string, number>();
    for (const l of all) for (const r of l.replies ?? []) kinds.set(r.kind, (kinds.get(r.kind) ?? 0) + 1);
    const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '–');
    return ok(
      [
        `outreach · ${written.length} leads written to (${written.reduce((n, l) => n + l.touches!.length, 0)} messages), ${answered.length} answered (${pct(answered.length, written.length)}); ${all.filter(l => l.nextFollowUp && l.nextFollowUp <= today && !ENDED.has(l.stage)).length} follow-ups due`,
        by.size ? `by source: ${[...by].map(([k, [n, r]]) => `${k} ${r}/${n}`).join(', ')}` : '',
        step.size ? `first answer came after message: ${[...step].sort((a, b) => a[0] - b[0]).map(([k, n]) => `${k} (${n})`).join(', ')}` : '',
        kinds.size ? `answers: ${[...kinds].map(([k, n]) => `${k} ${n}`).join(', ')}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    );
  }

  if (action !== 'log' && action !== 'reply') return bad('action must be due, check, log, reply, mailto or stats.');
  if (!entries.length) return bad(`${action} needs entries.`);
  const lines: string[] = [];
  const warnings: string[] = [];
  for (const entry of entries) {
    const lead = all.find(l => sameLead(l, entry));
    if (!lead) {
      lines.push(`not found: ${text(entry.id) || text(entry.email) || text(entry.url) || 'an entry'}: save the lead first with leads save`);
      continue;
    }
    if (action === 'log') {
      const message = text(entry.text);
      if (!message) {
        lines.push(`${lead.id}: not logged, the message text is needed`);
        continue;
      }
      if (lead.stage === STOP_STAGE) warnings.push(`${who(lead)} asked not to be contacted`);
      const near = closest(all, message, lead)[0];
      if (near) warnings.push(`the message to ${who(lead)} is ${Math.round(near.score * 100)}% the same as the one to ${who(near.lead)}`);
      const colleague = recentColleague(all, lead, today);
      if (colleague) warnings.push(`${who(lead)} and ${who(colleague)} are at the same company and both were written to within ${SAME_COMPANY_DAYS} days`);
      const gaps = Array.isArray(entry.gaps) ? entry.gaps.filter((n): n is number => typeof n === 'number' && n > 0) : (lead.sequence?.gaps ?? DEFAULT_GAPS);
      const touches = lead.touches ?? (lead.touches = []);
      touches.push({ at: today, channel: text(entry.channel) || 'unspecified', subject: text(entry.subject) || undefined, text: message.slice(0, 2_000), step: touches.length + 1 });
      lead.sequence = { gaps, sent: touches.length };
      lead.lastContacted = today;
      if (['new', 'queued'].includes(lead.stage)) lead.stage = 'contacted';
      const wait = gaps[touches.length - 1];
      lead.nextFollowUp = lead.stage === STOP_STAGE || wait === undefined ? undefined : addDays(today, wait);
      lead.updatedAt = date.toISOString();
      lines.push(`${lead.id}: message ${touches.length} logged; ${lead.nextFollowUp ? `next follow-up ${lead.nextFollowUp}` : 'that was the last message of the sequence'}`);
    } else {
      let kind = text(entry.kind);
      const replyText = text(entry.text);
      const hard = replyText ? hardKind(replyText) : undefined;
      let escalated = false;
      if (hard && kind !== 'unsubscribe') { escalated = hard === 'escalate'; lines.push(`${lead.id}: the reply says stop${escalated ? ' and threatens' : ''}: recorded as unsubscribe, whatever kind was given`); kind = 'unsubscribe'; }
      if (!(KINDS as readonly string[]).includes(kind)) {
        lines.push(`${lead.id}: not recorded, kind must be one of ${KINDS.join(', ')}`);
        continue;
      }
      const sent = lead.touches?.length ?? 0;
      (lead.replies ??= []).push({ at: today, kind, afterStep: sent });
      const days = typeof entry.days === 'number' && entry.days > 0 ? Math.round(entry.days) : undefined;
      const stopSequence = () => lead.sequence && (lead.sequence.gaps = lead.sequence.gaps.slice(0, Math.max(0, sent - 1)));
      let outcome: string;
      if (lead.stage === STOP_STAGE) outcome = 'stays do not contact';
      else if (kind === 'unsubscribe') {
        lead.stage = STOP_STAGE;
        lead.nextFollowUp = undefined;
        outcome = 'marked do not contact: never write to them again';
      } else if (kind === 'not_interested' || kind === 'wrong_person' || kind === 'not_eligible') {
        lead.stage = kind;
        lead.nextFollowUp = undefined;
        outcome = kind === 'wrong_person' ? 'closed; ask them who is the right person' : kind === 'not_eligible' ? 'closed: they only work with a kind of supplier (a country, size or licence) this person is not; never contact them again' : 'closed, no more follow-ups';
      } else if (kind === 'bounced') {
        lead.emailBad = true;
        const other = !!(lead.url || lead.phone || lead.website);
        if (!other) lead.nextFollowUp = undefined;
        outcome = other ? 'e-mail marked bad; reach them another way' : 'e-mail marked bad and nothing else to reach them by: no follow-up';
      } else if (kind === 'out_of_office') {
        lead.nextFollowUp = addDays(today, days ?? 7);
        outcome = `waiting; follow up ${lead.nextFollowUp}`;
      } else if (kind === 'not_now') {
        lead.stage = 'nurture';
        lead.nextFollowUp = addDays(today, days ?? 30);
        stopSequence();
        outcome = `parked; come back ${lead.nextFollowUp}`;
      } else {
        lead.stage = kind === 'meeting' ? 'meeting' : 'replied';
        lead.nextFollowUp = addDays(today, 2);
        stopSequence();
        outcome = `they answered: reply to them by ${lead.nextFollowUp}; the automatic follow-ups stopped`;
      }
      if (!['out_of_office', 'wrong_person', 'bounced'].includes(kind) /* not_eligible closes the company too */ && kind !== 'interested' && kind !== 'question' && kind !== 'meeting') {
        // A closed conversation closes the company's other sequences too, so nobody there is written to the next day.
        const dom = companyDomain(lead);
        for (const o of all) if (dom && o !== lead && companyDomain(o) === dom && o.stage !== STOP_STAGE && o.nextFollowUp) { o.nextFollowUp = undefined; o.notes.push({ at: today, text: `follow-ups stopped: ${who(lead)} at the same company answered ${kind}` }); }
      }
      if (escalated) lead.notes.push({ at: today, text: 'ESCALATE: the reply threatens or complains; the person must read it before anything else happens' });
      if (text(entry.note)) lead.notes.push({ at: today, text: `${kind}: ${text(entry.note)}` });
      else lead.notes.push({ at: today, text: kind });
      lead.updatedAt = date.toISOString();
      lines.push(`${lead.id}: ${kind}, ${outcome}`);
    }
  }
  await store.set(all);
  return ok(`outreach · ${action}\n${fit(lines)}${warnings.length ? `\nwarnings:\n- ${warnings.join('\n- ')}` : ''}`);
}
