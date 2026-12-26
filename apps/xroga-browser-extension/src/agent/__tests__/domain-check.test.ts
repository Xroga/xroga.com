import { describe, expect, it } from 'vitest';
import { checkDomain } from '../domain-check';

const records: Record<string, Array<{ type: number; data: string }>> = {
  'shop.pk NS': [{ type: 2, data: 'ns1.dns-parking.com.' }],
  'shop.pk A': [{ type: 1, data: '1.2.3.4' }],
  'shop.pk MX': [{ type: 15, data: '5 mx1.hostinger.com.' }],
  'shop.pk TXT': [{ type: 16, data: '"v=spf1 include:_spf.mail.hostinger.com ~all"' }, { type: 16, data: '"v=spf1 include:_spf.google.com ~all"' }],
  'hostingermail-a._domainkey.shop.pk CNAME': [{ type: 5, data: 'hostingermail-a.dkim.mail.hostinger.com.' }],
};
const fetcher = async (url: string) => {
  if (url.startsWith('https://rdap.org/')) return new Response(JSON.stringify({ events: [{ eventAction: 'expiration', eventDate: '2027-03-01T00:00:00Z' }] }));
  const u = new URL(url);
  const key = `${u.searchParams.get('name')} ${u.searchParams.get('type')}`;
  return new Response(JSON.stringify({ Status: 0, Answer: records[key] ?? [] }));
};

describe('domain_check', () => {
  it('names the mail host, the expiry and what is wrong', async () => {
    const out = await checkDomain({ domain: 'https://www.shop.pk/contact' }, { fetcher });
    expect(out.isError).toBe(false);
    for (const part of ['shop.pk (public', 'Hostinger email', 'expires 2027-03-01', 'more than one SPF record', 'no DMARC record', 'hostingermail-a (CNAME']) expect(out.text).toContain(part);
  });
  it('does not call an unreadable record a missing one', async () => {
    const out = await checkDomain({ domain: 'shop.pk' }, { fetcher: async () => new Response('', { status: 500 }) });
    expect(out.text).toContain('could not be read');
    expect(out.text).not.toContain('no SPF record');
  });
  it('refuses what is not a domain', async () => {
    expect((await checkDomain({ domain: 'my shop' }, { fetcher })).isError).toBe(true);
  });
});
