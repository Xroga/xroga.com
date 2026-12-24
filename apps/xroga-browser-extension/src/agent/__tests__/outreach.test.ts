import { describe, expect, it } from 'vitest';
import { manageLeads, type Lead, type LeadStore } from '../leads';
import { manageOutreach, similarity } from '../outreach';

function memory(): LeadStore & { data: Lead[] } {
  const store = { data: [] as Lead[], get: async () => structuredClone(store.data), set: async (l: Lead[]) => void (store.data = structuredClone(l)) };
  return store;
}
const at = (d: string) => () => new Date(`${d}T12:00:00`);
const out = (s: LeadStore, i: unknown, d = '2026-03-01') => manageOutreach(i, s, at(d));
const seed = async (s: LeadStore, leads: unknown[]) => manageLeads({ action: 'save', leads }, s, at('2026-03-01'));
const MSG = 'Hi Ann, I saw you need a new site for Northwind. I build fast sites for small shops and can send two examples this week. Would a quick call help?';

describe('outreach', () => {
  it('schedules follow-ups on the gaps and ends after the last message', async () => {
    const s = memory();
    await seed(s, [{ email: 'ann@northwind.example', name: 'Ann' }]);
    const first = await out(s, { action: 'log', entries: [{ email: 'ann@northwind.example', channel: 'email', subject: 'Your site', text: MSG, gaps: [2, 5] }] });
    expect(first.text).toContain('next follow-up 2026-03-03');
    expect(s.data[0].stage).toBe('contacted');
    expect((await out(s, { action: 'due' }, '2026-03-02')).text).toContain('Nothing waiting');
    const due = await out(s, { action: 'due' }, '2026-03-04');
    expect(due.text).toContain('message 2 of 3');
    expect(due.text).toContain('1 days late');
    expect(due.text).toContain('Hi Ann');
    await out(s, { action: 'log', entries: [{ id: s.data[0].id, text: 'Following up on my note about your site.' }] }, '2026-03-04');
    const last = await out(s, { action: 'log', entries: [{ id: s.data[0].id, text: 'Last note from me about the site.' }] }, '2026-03-09');
    expect(last.text).toContain('last message of the sequence');
    expect(s.data[0].nextFollowUp).toBeUndefined();
  });

  it('applies what a reply means', async () => {
    const s = memory();
    await seed(s, [{ email: 'a@x.example' }, { email: 'b@y.example', url: 'https://y.example/c' }, { email: 'c@z.example' }, { email: 'd@w.example' }]);
    for (const l of s.data) await out(s, { action: 'log', entries: [{ id: l.id, text: `${MSG} ${l.id}` }] });
    await out(s, {
      action: 'reply',
      entries: [
        { email: 'a@x.example', kind: 'unsubscribe' },
        { email: 'b@y.example', kind: 'bounced' },
        { email: 'c@z.example', kind: 'not_now', days: 10 },
        { email: 'd@w.example', kind: 'interested', note: 'wants prices' },
      ],
    });
    const by = (e: string) => s.data.find(l => l.email === e)!;
    expect(by('a@x.example')).toMatchObject({ stage: 'do_not_contact', nextFollowUp: undefined });
    expect(by('b@y.example')).toMatchObject({ emailBad: true });
    expect(by('b@y.example').nextFollowUp).toBeDefined();
    expect(by('c@z.example')).toMatchObject({ stage: 'nurture', nextFollowUp: '2026-03-11' });
    expect(by('d@w.example')).toMatchObject({ stage: 'replied', nextFollowUp: '2026-03-03' });
    expect(by('d@w.example').notes.at(-1)?.text).toContain('wants prices');
    expect((await out(s, { action: 'stats' })).text).toContain('3 answered');
  });

  it('flags a message that repeats one sent to someone else, and a placeholder left in', async () => {
    const s = memory();
    await seed(s, [{ email: 'ann@a.example', name: 'Ann' }, { email: 'bo@b.example', name: 'Bo' }]);
    await out(s, { action: 'log', entries: [{ email: 'ann@a.example', text: MSG }] });
    const same = await out(s, { action: 'check', text: `${MSG} Thanks.` });
    expect(same.text).toContain('do not send yet');
    expect(same.text).toContain('Ann');
    const left = await out(s, { action: 'check', text: 'Hi [Name], a quite different note about something else entirely, with new words in it.' });
    expect(left.text).toContain('placeholder');
    const log = await out(s, { action: 'log', entries: [{ email: 'bo@b.example', text: MSG }] });
    expect(log.text).toContain('warnings');
    expect(similarity('short', 'short')).toBe(0);
  });

  it('warns about two people at one company in one week but not at a free mailbox', async () => {
    const s = memory();
    await seed(s, [{ email: 'a@acme.example' }, { email: 'b@acme.example' }, { email: 'c@gmail.com' }, { email: 'd@gmail.com' }]);
    const log = (e: string, t: string) => out(s, { action: 'log', entries: [{ email: e, text: t }] });
    await log('a@acme.example', 'First note about your shop window and the new display idea we discussed at length.');
    expect((await log('b@acme.example', 'Quite another message regarding invoices, shipping and the autumn catalogue for your team.')).text).toContain('same company');
    await log('c@gmail.com', 'A third note about something unrelated: the weather and a bicycle repair for next month.');
    expect((await log('d@gmail.com', 'Fourth message mentioning gardens, ladders and a long story about tomatoes this year.')).text).not.toContain('same company');
  });

  it('refuses a mail link to someone who asked not to be contacted, and builds a safe one otherwise', async () => {
    const s = memory();
    await seed(s, [{ email: 'no@x.example', stage: 'do_not_contact' }]);
    expect((await out(s, { action: 'mailto', to: 'no@x.example', subject: 's', body: 'b' })).isError).toBe(true);
    const link = await out(s, { action: 'mailto', to: 'new@x.example', subject: 'Hi & hello', body: 'Line one\nLine two' });
    expect(link.text).toContain('mailto:new@x.example?subject=Hi%20%26%20hello&body=Line%20one%0ALine%20two');
  });

  it('does not log to a lead that is not saved', async () => {
    const s = memory();
    expect((await out(s, { action: 'log', entries: [{ email: 'x@y.example', text: 'hello' }] })).text).toContain('save the lead first');
  });

  it('keeps every write when calls run at once', async () => {
    const s = memory();
    await seed(s, [{ email: 'a@a.example' }, { email: 'b@b.example' }, { email: 'c@c.example' }]);
    await Promise.all(s.data.map((l, i) => out(s, { action: 'log', entries: [{ id: l.id, text: `Distinct message number ${i} with its own words about topic ${i * 7}` }] })));
    expect(s.data.every(l => l.touches?.length === 1)).toBe(true);
  });
});
