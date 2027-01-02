import { describe, expect, it } from 'vitest';
import { OWN_TOOLS } from '@src/extension/product-tools';
import { addressOf, checkAddresses, verifyEmails } from '../verify-emails';

/** A DNS that knows these domains. */
function dns(domains: Record<string, 'mx' | 'null-mx' | 'a-only' | 'missing' | 'down'>) {
  const asked: string[] = [];
  const fetcher = async (url: string) => {
    const query = new URL(url).searchParams;
    const name = query.get('name')!;
    const type = query.get('type')!;
    asked.push(`${type} ${name}`);
    const kind = domains[name] ?? 'missing';
    if (kind === 'down') throw new Error('offline');
    const answer =
      kind === 'missing' ? { Status: 3 }
      : type === 'A' ? { Status: 0, Answer: [{ type: 1, data: '1.2.3.4' }] }
      : kind === 'mx' ? { Status: 0, Answer: [{ type: 15, data: '10 mx.example.' }] }
      : kind === 'null-mx' ? { Status: 0, Answer: [{ type: 15, data: '0 .' }] }
      : { Status: 0 };
    return new Response(JSON.stringify(answer));
  };
  return { fetcher, asked };
}

const run = async (emails: string[], domains: Parameters<typeof dns>[0]) =>
  Object.fromEntries((await checkAddresses(emails, dns(domains))).results.map(r => [r.email, r.verdict]));

describe('verify_emails', () => {
  it('reads the address out of what was written', () => {
    expect(addressOf('Ann Lee <Ann@Acme.com>')).toBe('Ann@Acme.com');
    expect(addressOf('mailto:ann@acme.com?subject=hi')).toBe('ann@acme.com');
    expect(addressOf('ann@acme.com.')).toBe('ann@acme.com');
  });

  it('sorts addresses by what their form and domain say', async () => {
    expect(
      await run(
        ['ann@acme.com', 'info@acme.com', 'noreply@acme.com', 'bo@nomail.com', 'cy@gone.com', 'di@web-only.com', 'ed@slow.com', 'fay@mailinator.com', 'not-an-address', 'a..b@acme.com'],
        { 'acme.com': 'mx', 'nomail.com': 'null-mx', 'web-only.com': 'a-only', 'slow.com': 'down' },
      ),
    ).toEqual({
      'ann@acme.com': 'ok', 'info@acme.com': 'check', 'noreply@acme.com': 'bad', 'bo@nomail.com': 'bad', 'cy@gone.com': 'bad', 'di@web-only.com': 'check', 'ed@slow.com': 'check',
      'fay@mailinator.com': 'bad', 'not-an-address': 'bad', 'a..b@acme.com': 'bad',
    });
  });

  it('asks each domain once and leaves duplicates out', async () => {
    const net = dns({ 'acme.com': 'mx' });
    const out = await checkAddresses(['ann@acme.com', 'ANN@acme.com', 'bo@acme.com'], net);
    expect(out.duplicates).toBe(1);
    expect(out.results).toHaveLength(2);
    expect(net.asked).toEqual(['MX acme.com']);
  });

  it('suggests the provider a mistyped domain meant', async () => {
    const out = await verifyEmails({ emails: ['ann@gmial.com'] }, dns({ 'gmial.com': 'mx' }));
    expect(out.text).toContain('ann@gmail.com?');
    expect(out.text).toContain('does not prove that the mailbox exists');
  });

  it('says so when it was given nothing', async () => {
    expect((await verifyEmails({})).isError).toBe(true);
  });

  it('is a tool the agent has', () => {
    expect(OWN_TOOLS.map(t => t.name)).toContain('verify_emails');
  });
});
