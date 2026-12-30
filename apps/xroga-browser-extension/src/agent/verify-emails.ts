// `verify_emails`: a list of addresses is checked before anything is written to them, so a campaign does not bounce. Each address is read for its form, a
// mistyped mail provider, a throwaway service and a shared mailbox, and its domain's public mail records are asked once over DNS over HTTPS (only the domain
// name is sent). The checks follow what open-source e-mail verifiers do (reacher's check-if-email-exists, email-validator); the code is our own.
// A browser cannot open a mail-server connection, so no result here says that a mailbox exists.
import type { AgentTool } from './tools';

export const VERIFY_EMAILS_TOOL: AgentTool = {
  name: 'verify_emails',
  source: 'agent',
  group: 'working',
  description:
    'Check e-mail addresses before sending to them (a lead list, a recipient column, a campaign): bad form, a domain that takes no mail or does not exist, a mistyped ' +
    'provider (gmial.com), a throwaway address, a shared mailbox (info@, sales@) and duplicates. Give every address in one call. It cannot prove that a mailbox exists.',
  parameters: {
    type: 'object',
    properties: {
      emails: { type: 'array', items: { type: 'string' }, description: 'The addresses, as written ("Ann <ann@acme.com>" is read too).' },
    },
    required: ['emails'],
    additionalProperties: false,
  },
};

export type Verdict = 'bad' | 'check' | 'ok';
export interface Checked {
  email: string;
  verdict: Verdict;
  why: string[];
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
/** `mx`: has a mail server. `fallback`: no mail record but an address, which mail may still reach. */
type DomainAnswer = 'mx' | 'fallback' | 'none' | 'missing' | 'unknown';

const TYPOS: Record<string, string> = {
  'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gmal.com': 'gmail.com', 'gamil.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmail.co': 'gmail.com', 'gmail.con': 'gmail.com',
  'hotmial.com': 'hotmail.com', 'hotmai.com': 'hotmail.com', 'hotmail.con': 'hotmail.com', 'outlok.com': 'outlook.com', 'outloo.com': 'outlook.com', 'outlook.con': 'outlook.com',
  'yaho.com': 'yahoo.com', 'yahooo.com': 'yahoo.com', 'yahoo.con': 'yahoo.com', 'iclod.com': 'icloud.com', 'icloud.con': 'icloud.com',
};
/** The common throwaway services. An address elsewhere is not thereby proven permanent. */
const DISPOSABLE = new Set([
  '10minutemail.com', '20minutemail.com', 'discard.email', 'dispostable.com', 'emailondeck.com', 'fakeinbox.com', 'getairmail.com', 'getnada.com', 'guerrillamail.com',
  'guerrillamail.net', 'maildrop.cc', 'mailinator.com', 'mailnesia.com', 'mintemail.com', 'moakt.com', 'mohmal.com', 'sharklasers.com', 'spamgourmet.com', 'temp-mail.org',
  'tempail.com', 'tempmail.com', 'tempmailo.com', 'throwawaymail.com', 'trashmail.com', 'yopmail.com',
]);
const SHARED = new Set([
  'admin', 'billing', 'careers', 'contact', 'enquiries', 'enquiry', 'hello', 'help', 'hr', 'info', 'inquiries', 'jobs', 'mail', 'marketing', 'office', 'press', 'sales', 'support', 'team', 'webmaster',
]);
const NEVER_READ = new Set(['noreply', 'no-reply', 'donotreply', 'do-not-reply', 'postmaster', 'abuse', 'mailer-daemon']);
const FORM = /^[A-Za-z0-9!#$%&'*+/=?^_`{|}~.-]{1,64}@(?:[\p{L}\p{N}](?:[\p{L}\p{N}-]{0,61}[\p{L}\p{N}])?\.)+[\p{L}\p{N}-]{2,}$/u;
/** Domains asked at the same time. */
const AT_ONCE = 8;

/** The address inside what was written: "Ann <ann@acme.com>", "mailto:ann@acme.com?subject=x" or the address itself. */
export function addressOf(written: string): string {
  const angled = /<([^<>]*)>/.exec(written)?.[1] ?? written;
  return angled.trim().replace(/^mailto:/i, '').split('?')[0]!.replace(/[.,;:]+$/, '').trim();
}

async function askDomain(fetcher: Fetch, domain: string, signal?: AbortSignal): Promise<DomainAnswer> {
  const ask = async (type: 'MX' | 'A') => {
    const limit = AbortSignal.timeout(8_000);
    const res = await fetcher(`https://dns.google/resolve?name=${encodeURIComponent(domain)}&type=${type}`, { credentials: 'omit', signal: signal ? AbortSignal.any([signal, limit]) : limit });
    if (!res.ok) throw new Error(`dns ${res.status}`);
    return (await res.json()) as { Status?: number; Answer?: Array<{ type?: number; data?: string }> };
  };
  try {
    const mx = await ask('MX');
    if (mx.Status === 3) return 'missing';
    if (mx.Status !== 0) return 'unknown';
    const records = (mx.Answer ?? []).filter(a => a.type === 15);
    // A null MX ("0 .") says the domain takes no mail.
    if (records.length) return records.some(a => !/^\d+ \.$/.test(a.data ?? '')) ? 'mx' : 'none';
    const a = await ask('A');
    return a.Status === 0 && a.Answer?.some(r => r.type === 1) ? 'fallback' : 'none';
  } catch {
    signal?.throwIfAborted();
    return 'unknown';
  }
}

export async function checkAddresses(written: string[], deps: { fetcher?: Fetch; signal?: AbortSignal } = {}): Promise<{ results: Checked[]; duplicates: number }> {
  const fetcher: Fetch = deps.fetcher ?? ((url, init) => fetch(url, init));
  const unique = new Map<string, string>();
  let duplicates = 0;
  for (const item of written) {
    const email = addressOf(item);
    if (!email) continue;
    if (unique.has(email.toLowerCase())) duplicates++;
    else unique.set(email.toLowerCase(), email);
  }
  const parts = [...unique.values()].map(email => {
    const at = email.lastIndexOf('@');
    const local = email.slice(0, at).toLowerCase();
    const good = at > 0 && FORM.test(email) && !local.startsWith('.') && !local.endsWith('.') && !local.includes('..');
    return { email, local, domain: good ? email.slice(at + 1).toLowerCase() : '' };
  });
  const domains = [...new Set(parts.map(p => p.domain).filter(d => d && !DISPOSABLE.has(d)))];
  const answers = new Map<string, DomainAnswer>();
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(AT_ONCE, domains.length) }, async () => {
      while (next < domains.length) {
        const domain = domains[next++]!;
        answers.set(domain, await askDomain(fetcher, domain, deps.signal));
      }
    }),
  );
  const results = parts.map(({ email, local, domain }): Checked => {
    if (!domain) return { email, verdict: 'bad', why: ['not the form of an e-mail address'] };
    const bad: string[] = [];
    const doubt: string[] = [];
    const answer = answers.get(domain);
    if (DISPOSABLE.has(domain)) bad.push('a throwaway address service');
    if (NEVER_READ.has(local)) bad.push('a mailbox nobody reads or a system mailbox');
    if (answer === 'missing') bad.push('the domain does not exist');
    if (answer === 'none') bad.push('the domain takes no mail');
    if (TYPOS[domain]) doubt.push(`looks mistyped: ${local}@${TYPOS[domain]}?`);
    if (answer === 'fallback') doubt.push('the domain has no mail record, only a web address');
    if (answer === 'unknown') doubt.push('the domain could not be looked up');
    if (SHARED.has(local)) doubt.push('a shared mailbox, not one person');
    return { email, verdict: bad.length ? 'bad' : doubt.length ? 'check' : 'ok', why: [...bad, ...doubt] };
  });
  return { results, duplicates };
}

export async function verifyEmails(input: unknown, deps: { fetcher?: Fetch; signal?: AbortSignal } = {}): Promise<{ text: string; isError: boolean }> {
  const emails = (input as { emails?: unknown } | null)?.emails;
  const written = Array.isArray(emails) ? emails.filter((e): e is string => typeof e === 'string' && !!e.trim()) : [];
  if (!written.length) return { text: 'verify_emails needs "emails": a list of addresses. Nothing was checked.', isError: true };
  const { results, duplicates } = await checkAddresses(written, deps);
  const of = (verdict: Verdict) => results.filter(r => r.verdict === verdict);
  const lines = (verdict: Verdict) => of(verdict).map(r => `- ${r.email}: ${r.why.join('; ')}`);
  return {
    text: [
      `${results.length} address${results.length === 1 ? '' : 'es'} checked: ${of('ok').length} passed, ${of('check').length} to look at, ${of('bad').length} not to send to${duplicates ? `, ${duplicates} duplicate${duplicates === 1 ? '' : 's'} left out` : ''}.`,
      ...(of('bad').length ? ['Do not send to:', ...lines('bad')] : []),
      ...(of('check').length ? ['Look at first:', ...lines('check')] : []),
      ...(of('ok').length ? [`Passed: ${of('ok').map(r => r.email).join(', ')}`] : []),
      'Passed means the form and the domain are right; it does not prove that the mailbox exists.',
    ].join('\n'),
    isError: false,
  };
}
