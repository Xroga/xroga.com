// `job_alerts`: turns Upwork job-alert e-mails the user already received into structured jobs: title, budget, skills, what the client
// has paid and where the client is, and the job link. The agent reads the e-mails in the user's own signed-in mail page; nothing is
// fetched from Upwork, so no Upwork page is scraped. The parsing follows zaz345/job-radar (MIT, adapters/upwork_mail.py): its two
// layouts, the single-job alert (`Title: link`, budget line, snippet, skills, client line) and the daily digest of saved searches
// (`Posted ...` blocks without links); written fresh in TypeScript. Which job is worth a reply is the model's judgement.
import type { AgentTool } from './tools';

export interface AlertJob {
  id: string;
  title: string;
  url: string;
  budgetType?: 'fixed' | 'hourly';
  budgetMin?: number;
  budgetMax?: number;
  description: string;
  skills: string[];
  paymentVerified?: boolean;
  clientRating?: number;
  clientSpent?: number;
  clientHires?: number;
  clientCountry?: string;
  posted?: string;
  /** A digest carries no job link: the address is an Upwork search for the title. */
  linkIsSearch?: boolean;
}

const JOB_ID = /https:\/\/www\.upwork\.com\/jobs\/(~[A-Za-z0-9]+)/;
const TITLE_LINE = /^(.+?):\s*https:\/\/www\.upwork\.com\/jobs\/(~[A-Za-z0-9]+)/;
const MORE_URL = /\s*more:\s*https?:\/\/\S+\s*$/i;
const TRAILING_DOTS = /(\.{3}|…)+\s*$/;
const SPENT = /\$([\d,.]+)\s*([KMB])?\s*spent/i;
const RATING = /([\d.]+)\s*stars?/i;
const BARE_RATING = /(?<![\d.])([0-5]\.\d{1,2})(?![\d.])/;
const HIRES = /([\d,]+)\s*hire/i;
const POSTED = /^Posted\s+(?:(\d+)\s*(minute|hour|day)s?\s+ago|just now|yesterday)\b/i;
const DIGEST_BUDGET = /^(fixed[- ]price|hourly)\b/i;
const DIGEST_CLIENT = /^payment\s+(not\s+)?verified/i;
const DIGEST_MORE = /(?:\.{3}|…)\s*more\s*$/i;
const FOOTER = /^(view all alerts|mobile app|follow us|privacy policy|©|as a freelancer plus|this alert was sent)/i;

const num = (s: string): number => Number(s.replace(/,/g, ''));
const clean = (s: string): string => s.trim().replace(TRAILING_DOTS, '').trim();

/** Mail read from a page shows links as [text](address); the layouts below expect `text: address`. */
function flatten(text: string): string {
  return text
    .replace(/\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1: $2')
    .replace(/[\u034f\u00ad\u200b]/g, '')
    .replace(/\u00a0/g, ' ');
}

function budget(line: string): Pick<AlertJob, 'budgetType' | 'budgetMin' | 'budgetMax'> {
  let m = /fixed[- ]price\b[^$]{0,12}\$([\d,]+(?:\.\d+)?)/i.exec(line);
  if (m) return { budgetType: 'fixed', budgetMin: num(m[1]), budgetMax: num(m[1]) };
  m = /hourly\b[^$]{0,12}\$([\d,]+(?:\.\d+)?)\s*(?:-\s*\$?([\d,]+(?:\.\d+)?))?/i.exec(line);
  if (m) return { budgetType: 'hourly', budgetMin: num(m[1]), budgetMax: m[2] ? num(m[2]) : num(m[1]) };
  return {};
}

function client(line: string): Pick<AlertJob, 'paymentVerified' | 'clientRating' | 'clientSpent' | 'clientHires' | 'clientCountry'> {
  const out: ReturnType<typeof client> = {};
  if (/payment\s+verified/i.test(line)) out.paymentVerified = true;
  else if (/payment\s+(not\s+verified|unverified)/i.test(line)) out.paymentVerified = false;
  const rating = RATING.exec(line) ?? BARE_RATING.exec(line);
  if (rating) out.clientRating = Number(rating[1]);
  const spent = SPENT.exec(line);
  if (spent) out.clientSpent = num(spent[1]) * ({ K: 1e3, M: 1e6, B: 1e9 }[(spent[2] ?? '').toUpperCase() as 'K'] ?? 1);
  const hires = HIRES.exec(line);
  if (hires) out.clientHires = num(hires[1]);
  let rest = line.replace(SPENT, '').replace(RATING, '').replace(HIRES, '').replace(/payment\s+(verified|not\s+verified|unverified)/i, '');
  if (out.clientRating !== undefined) rest = rest.replace(BARE_RATING, '');
  for (const part of rest.split(/[·|•]/).map(p => p.trim().replace(/^[ ·•|,]+|[ ·•|,]+$/g, ''))) {
    if (part && !/^[\d.,$%KMkm ]+$/.test(part) && part.length < 40) out.clientCountry = part;
  }
  return out;
}

const skillName = (line: string): string => line.split(':')[0].trim();

/** The single-job alert, and several of them in one mail. */
function parseAlert(text: string, posted?: string): AlertJob[] {
  const lines = text.split('\n');
  const starts = lines.flatMap((raw, i) => {
    const line = raw.trim();
    const m = TITLE_LINE.exec(line);
    if (!m) return [];
    const title = clean(m[1]);
    if (/^view job details/i.test(title) || MORE_URL.test(line) || title.length < 3 || title.length > 120) return [];
    return [{ i, title, id: m[2] }];
  });
  return starts.map((s, n) => {
    const block = lines.slice(s.i + 1, n + 1 < starts.length ? starts[n + 1].i : lines.length);
    const job: AlertJob = { id: s.id, title: s.title, url: `https://www.upwork.com/jobs/${s.id}`, description: '', skills: [], ...(posted ? { posted } : {}) };
    let inSkills = false;
    for (const raw of block) {
      const line = raw.trim();
      if (!line) { inSkills = false; continue; }
      const low = line.toLowerCase();
      if (/^(view job details|you received this email|-{5,})/.test(low)) continue;
      if (/^(hourly|fixed[- ]price):/i.test(line)) { Object.assign(job, budget(line)); continue; }
      if (/payment\s+(verified|not\s+verified|unverified)/i.test(line) || SPENT.test(line)) { Object.assign(job, client(line)); inSkills = false; continue; }
      if (low.startsWith('skills:')) {
        inSkills = true;
        const rest = line.split(':').slice(1).join(':').trim();
        if (rest) job.skills.push(skillName(rest));
        continue;
      }
      if (inSkills) {
        if (line.startsWith('+') || low === 'more') inSkills = false;
        else { const name = skillName(line); if (name) job.skills.push(name); continue; }
      }
      if (!job.description) job.description = clean(line.replace(MORE_URL, '').replace(/\s*more\s*$/i, ''));
    }
    return job;
  });
}

function skillsStart(body: string[], from: number, to: number): number {
  for (let i = from; i < to; i++) if (DIGEST_MORE.test(body[i])) return i + 1;
  const skillish = (s: string) => s.length <= 45 && !/[.?!]$/.test(s);
  for (let i = from; i < to; i++) {
    const rest = body.slice(i, to);
    if (rest.length && rest.every(skillish)) return i;
  }
  return to;
}

/** The daily digest of a saved search: several postings, no job links. */
function parseDigest(text: string, mailDay?: string, now = new Date()): AlertJob[] {
  const lines = text.split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(l => l && l !== '•');
  const starts = lines.flatMap((l, i) => (POSTED.test(l) ? [i] : []));
  const jobs: AlertJob[] = [];
  starts.forEach((at, n) => {
    const body = lines.slice(at + 1, n + 1 < starts.length ? starts[n + 1] : lines.length);
    if (!body.length) return;
    const title = clean(body[0]);
    const iBudget = body.findIndex(l => DIGEST_BUDGET.test(l));
    const iClient = body.findIndex(l => DIGEST_CLIENT.test(l));
    const clientAt = iClient < 0 ? body.length : iClient;
    const from = iBudget < 0 ? 1 : iBudget + 1;
    const end = skillsStart(body, from, clientAt);
    const description = body.slice(from, end).join(' ').replace(/\s*(?:\.{3}|…)\s*more\s*$/i, '').replace(/\s+/g, ' ').trim();
    const skills = body.slice(end, clientAt).filter(l => !/^\+\d+$/.test(l) && l.length <= 45).map(skillName).filter(s => s && !/^skills:?$/i.test(s));
    const tail: string[] = [];
    for (const l of body.slice(clientAt)) { if (FOOTER.test(l)) break; tail.push(l); }
    const job: AlertJob = {
      id: `digest-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}`,
      title,
      url: `https://www.upwork.com/nx/search/jobs/?q=${encodeURIComponent(title)}`,
      linkIsSearch: true,
      description,
      skills,
      ...(iBudget >= 0 ? budget(body[iBudget]) : {}),
      ...(tail.length ? client(tail.join(' ')) : {}),
    };
    const ago = POSTED.exec(lines[at]);
    const hours = ago?.[1] ? Number(ago[1]) * { minute: 1 / 60, hour: 1, day: 24 }[ago[2].toLowerCase() as 'hour'] : /yesterday/i.test(lines[at]) ? 24 : 0;
    const base = mailDay ? new Date(mailDay) : now;
    // The mail gives a day, not a time: hours and minutes ago are that day, "yesterday" and days ago go back whole days.
    if (!Number.isNaN(base.getTime())) job.posted = new Date(base.getTime() - Math.floor(hours / 24) * 86_400_000).toISOString().slice(0, 10);
    jobs.push(job);
  });
  return jobs;
}

/** The jobs in one alert mail. `subject` and `day` (an ISO date) are read from the mail when known. */
export function parseAlertMail(text: string, subject = '', day?: string): AlertJob[] {
  const flat = flatten(text);
  const digest = /saved search/i.test(subject) || (!JOB_ID.test(flat) && POSTED.test(flat.split('\n').map(l => l.trim()).find(l => POSTED.test(l)) ?? ''));
  return digest ? parseDigest(flat, day) : parseAlert(flat, day);
}

export const JOB_ALERTS_TOOL: AgentTool = {
  name: 'job_alerts',
  source: 'agent',
  group: 'working',
  description:
    "Turn the text of Upwork job-alert e-mails the user already received into structured jobs: title, budget, skills, client payment verified / rating / total spent / country, and the job link. " +
    "Read the e-mails in the user's own signed-in mail page first (read each one), then pass each e-mail's text here. Nothing is fetched from Upwork. " +
    "An alert holds a snippet, not the whole posting: proposal counts and Connects are only on the job page. Several e-mails can be passed at once; the same job in two e-mails is listed once.",
  parameters: {
    type: 'object',
    properties: {
      emails: {
        type: 'array',
        minItems: 1,
        items: {
          type: 'object',
          properties: {
            text: { type: 'string', minLength: 1, description: "The e-mail's text as read from the page" },
            subject: { type: 'string', description: 'Its subject line, when known' },
            date: { type: 'string', description: 'The day it arrived, as YYYY-MM-DD, when known' },
          },
          required: ['text'],
          additionalProperties: false,
        },
      },
    },
    required: ['emails'],
    additionalProperties: false,
  },
};

const money = (n: number): string => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${+(n / 1e3).toFixed(1)}K` : `${n}`);

export function describeJobs(jobs: AlertJob[]): string {
  return jobs
    .map((j, i) => {
      const pay = j.budgetType ? `${j.budgetType === 'hourly' ? 'hourly' : 'fixed'} $${j.budgetMin}${j.budgetMax !== undefined && j.budgetMax !== j.budgetMin ? `–$${j.budgetMax}` : ''}` : 'budget not in the mail';
      const who = [
        j.paymentVerified === true ? 'payment verified' : j.paymentVerified === false ? 'payment not verified' : '',
        j.clientRating !== undefined ? `${j.clientRating} stars` : '',
        j.clientSpent !== undefined ? `$${money(j.clientSpent)} spent` : '',
        j.clientHires !== undefined ? `${j.clientHires} hires` : '',
        j.clientCountry ?? '',
      ].filter(Boolean).join(' · ');
      return [
        `${i + 1}. ${j.title} (${pay}${j.posted ? ` · ${j.posted}` : ''})`,
        `   ${j.linkIsSearch ? 'search for it: ' : ''}${j.url}`,
        ...(who ? [`   client: ${who}`] : []),
        ...(j.skills.length ? [`   skills: ${j.skills.join(', ')}`] : []),
        ...(j.description ? [`   ${j.description.slice(0, 400)}`] : []),
      ].join('\n');
    })
    .join('\n');
}

export function jobAlerts(input: unknown): { text: string; isError: boolean } {
  const emails = (input as { emails?: unknown } | null)?.emails;
  if (!Array.isArray(emails) || !emails.length) return { text: 'error INVALID_ARGUMENT: give at least one e-mail with its text', isError: true };
  const seen = new Set<string>();
  const jobs: AlertJob[] = [];
  let mails = 0;
  let empty = 0;
  for (const raw of emails) {
    const e = (raw ?? {}) as { text?: unknown; subject?: unknown; date?: unknown };
    if (typeof e.text !== 'string' || !e.text.trim()) { empty++; continue; }
    mails++;
    for (const job of parseAlertMail(e.text, typeof e.subject === 'string' ? e.subject : '', typeof e.date === 'string' ? e.date : undefined)) {
      if (seen.has(job.id)) continue;
      seen.add(job.id);
      jobs.push(job);
    }
  }
  const head = `job_alerts · ${jobs.length} job${jobs.length === 1 ? '' : 's'} from ${mails} e-mail${mails === 1 ? '' : 's'}${empty ? ` (${empty} without text)` : ''}`;
  if (!jobs.length) return { text: `${head}\nNo job was found in the text. An alert lists a job as "Title: <upwork.com/jobs/~id link>" with its budget line; a saved-search digest as "Posted ... ago" blocks. Check that the e-mail body was read, not only its header.`, isError: false };
  return { text: `${head}\n${describeJobs(jobs)}\nAn alert carries a snippet only: open the job page for the full posting, proposal count and Connects. Qualifying and ranking these is your judgement; nothing was sent to Upwork.`, isError: false };
}
