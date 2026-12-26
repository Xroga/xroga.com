// `domain_check`: what a domain's public records say right now, for mail, hosting and domain work. Setting up or moving a mailbox or a site is done in the person's own
// panels; this is how the agent sees what is there before it changes anything, and proves afterwards that the change took. Public DNS (DNS over HTTPS) and the public
// registry record (RDAP) only: nothing is changed, no password or account is involved.
import type { AgentTool } from './tools';

export const DOMAIN_CHECK_TOOL: AgentTool = {
  name: 'domain_check',
  source: 'agent',
  group: 'working',
  description:
    'Read a domain’s live public records in one call, for e-mail, webmail, SMTP, DNS, hosting and domain work: registrar, expiry and nameservers (where DNS is edited); ' +
    'website addresses; mail servers (which mail host it is); SPF, DMARC and DKIM; mail, webmail, ftp, autodiscover and SRV names; and what is missing or wrong. ' +
    'Use it before changing mail, DNS or hosting and again after, to prove the change. Give dkim_selectors from the mail host’s admin page when it names one.',
  parameters: {
    type: 'object',
    properties: {
      domain: { type: 'string', description: 'example.com' },
      dkim_selectors: { type: 'array', items: { type: 'string' }, maxItems: 10 },
    },
    required: ['domain'],
    additionalProperties: false,
  },
};

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;
const TYPES: Record<string, number> = { A: 1, NS: 2, CNAME: 5, MX: 15, TXT: 16, AAAA: 28, SRV: 33 };
/** Selectors the common mail hosts publish DKIM under. A key found nowhere here may still sit under another name. */
const SELECTORS = ['google', 'selector1', 'selector2', 'default', 'zoho', 'zmail', 'hostingermail-a', 'k1', 's1', 's2', 'mail', 'dkim', 'smtp', 'protonmail', 'titan1', 'spacemail', 'mxvault'];
const MAIL_HOSTS: Array<[RegExp, string]> = [
  [/google(mail)?\.com\.?$/i, 'Google Workspace'], [/outlook\.com\.?$/i, 'Microsoft 365'], [/zoho\./i, 'Zoho Mail'], [/hostinger\./i, 'Hostinger email'], [/titan\.email/i, 'Titan'],
  [/spacemail\.com/i, 'Spacemail'], [/privateemail\.com/i, 'Namecheap Private Email'], [/secureserver\.net/i, 'GoDaddy email'], [/protonmail\.ch/i, 'Proton Mail'],
  [/mx\.cloudflare\.net/i, 'Cloudflare Email Routing (forwarding only)'], [/yandex/i, 'Yandex'], [/mimecast/i, 'Mimecast'], [/pphosted/i, 'Proofpoint'],
];

async function resolve(fetcher: Fetch, name: string, type: keyof typeof TYPES, signal?: AbortSignal): Promise<string[] | null> {
  try {
    const res = await fetcher(`https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}`, { signal });
    if (!res.ok) return null;
    const body = (await res.json()) as { Status?: number; Answer?: Array<{ type: number; data: string }> };
    // 0 is an answer and 3 is "no such name": both are facts. Anything else (a server failure) is not "no record".
    if (body.Status !== 0 && body.Status !== 3) return null;
    return (body.Answer ?? []).filter(a => a.type === TYPES[type]).map(a => (type === 'TXT' ? a.data.replace(/" "/g, '').replace(/^"|"$/g, '') : a.data));
  } catch {
    return null;
  }
}

async function registry(fetcher: Fetch, domain: string, signal?: AbortSignal): Promise<string> {
  try {
    const res = await fetcher(`https://rdap.org/domain/${encodeURIComponent(domain)}`, { signal });
    if (res.status === 404) return 'registry: no registration record found (unregistered, or this ending has no public RDAP).';
    if (!res.ok) return 'registry: could not be read now.';
    const body = (await res.json()) as {
      events?: Array<{ eventAction: string; eventDate: string }>;
      status?: string[];
      entities?: Array<{ roles?: string[]; vcardArray?: [string, Array<[string, unknown, string, string]>] }>;
    };
    const registrar = body.entities?.find(e => e.roles?.includes('registrar'))?.vcardArray?.[1]?.find(v => v[0] === 'fn')?.[3] ?? 'not named';
    const date = (action: string) => body.events?.find(e => e.eventAction === action)?.eventDate.slice(0, 10) ?? 'not given';
    return `registry: registrar ${registrar}; registered ${date('registration')}; expires ${date('expiration')}; status ${(body.status ?? []).join(', ') || 'not given'}.`;
  } catch {
    return 'registry: could not be read now.';
  }
}

export async function checkDomain(input: unknown, deps: { fetcher?: Fetch; signal?: AbortSignal } = {}): Promise<{ text: string; isError: boolean }> {
  const args = (input ?? {}) as { domain?: unknown; dkim_selectors?: unknown };
  // An address or a link is taken for its domain.
  const domain = String(args.domain ?? '').trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/^.*@/, '').replace(/[/?#:].*$/, '').replace(/^www\./, '').replace(/\.$/, '');
  if (!/^([a-z0-9-]+\.)+[a-z]{2,}$|^([a-z0-9-]+\.)+xn--[a-z0-9-]+$/.test(domain)) return { text: 'error: give a domain name such as example.com.', isError: true };
  const fetcher: Fetch = deps.fetcher ?? ((url, init) => fetch(url, init));
  const q = (name: string, type: keyof typeof TYPES) => resolve(fetcher, name, type, deps.signal);
  const named = Array.isArray(args.dkim_selectors) ? args.dkim_selectors.map(String).filter(s => /^[a-z0-9._-]{1,63}$/i.test(s)).slice(0, 10) : [];
  const subs = ['www', 'mail', 'webmail', 'smtp', 'imap', 'ftp', 'cpanel', 'autodiscover'];
  const [reg, ns, a, aaaa, mx, txt, dmarc, srv, sub, dkim] = await Promise.all([
    registry(fetcher, domain, deps.signal),
    q(domain, 'NS'), q(domain, 'A'), q(domain, 'AAAA'), q(domain, 'MX'), q(domain, 'TXT'), q(`_dmarc.${domain}`, 'TXT'), q(`_autodiscover._tcp.${domain}`, 'SRV'),
    Promise.all(subs.map(async s => {
      const cname = await q(`${s}.${domain}`, 'CNAME');
      return { s, to: cname?.length ? cname : await q(`${s}.${domain}`, 'A') };
    })),
    Promise.all([...new Set([...named, ...SELECTORS])].map(async s => {
      const name = `${s}._domainkey.${domain}`;
      const [t, c] = await Promise.all([q(name, 'TXT'), q(name, 'CNAME')]);
      const key = c?.length ? `CNAME ${c[0]}` : t?.find(v => /p=|DKIM1/i.test(v)) ? 'TXT key' : '';
      return key ? `${s} (${key})` : '';
    })),
  ]);
  const show = (v: string[] | null) => (v === null ? 'could not be read' : v.length ? v.join(', ') : 'none');
  const spf = (txt ?? []).filter(v => /^v=spf1/i.test(v));
  const policy = (dmarc ?? []).filter(v => /^v=DMARC1/i.test(v));
  const host = MAIL_HOSTS.find(([re]) => (mx ?? []).some(r => re.test(r)))?.[1];
  const keys = dkim.filter(Boolean);
  const problems: string[] = [];
  if (ns?.length === 0) problems.push('no nameservers: the domain does not resolve (unregistered, expired or not delegated).');
  if (mx?.length === 0) problems.push('no MX record: mail to this domain has nowhere to go.');
  if (txt !== null && !spf.length) problems.push('no SPF record.');
  if (spf.length > 1) problems.push('more than one SPF record: receivers treat SPF as broken; merge them into one.');
  if (spf.some(v => /\+all/i.test(v))) problems.push('SPF ends in +all: it lets anyone send as this domain.');
  if (dmarc !== null && !policy.length) problems.push('no DMARC record at _dmarc.');
  if (!keys.length) problems.push('no DKIM key under the usual selectors: if signing is on at the mail host, give its selector in dkim_selectors.');
  return {
    text: [
      `domain_check · ${domain} (public records, read now)`,
      reg,
      `nameservers (DNS is edited there): ${show(ns)}`,
      `website: A ${show(a)}; AAAA ${show(aaaa)}`,
      `mail: MX ${show(mx)}${host ? ` → ${host}` : ''}`,
      `SPF: ${txt === null ? 'could not be read' : spf.join(' | ') || 'none'}`,
      `DMARC: ${dmarc === null ? 'could not be read' : policy.join(' | ') || 'none'}`,
      `DKIM: ${keys.join(', ') || 'none found'}`,
      `other TXT: ${(txt ?? []).filter(v => !/^v=spf1/i.test(v)).map(v => v.slice(0, 120)).join(' | ') || 'none'}`,
      `names: ${sub.filter(x => x.to?.length).map(x => `${x.s} → ${x.to![0]}`).join('; ') || 'none of www, mail, webmail, smtp, imap, ftp, cpanel, autodiscover'}; autodiscover SRV ${show(srv)}`,
      problems.length ? `to fix:\n- ${problems.join('\n- ')}` : 'nothing missing in these records.',
    ].join('\n'),
    isError: false,
  };
}
