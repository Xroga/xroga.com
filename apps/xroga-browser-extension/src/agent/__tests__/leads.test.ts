import { describe, expect, it } from 'vitest';
import { csvSave, manageLeads, type Lead, type LeadStore, addressesFromPerson } from '../leads';
import { checkSave } from '../save-file';

function memory(): LeadStore & { data: Lead[] } {
  const store = {
    data: [] as Lead[],
    get: async () => structuredClone(store.data),
    set: async (leads: Lead[]) => {
      store.data = structuredClone(leads);
    },
  };
  return store;
}
const day = (d: string) => () => new Date(`${d}T12:00:00`);
const run = (store: LeadStore, input: unknown, d = '2026-03-01') => manageLeads(input, store, day(d));

describe('leads', () => {
  it('updates the same person instead of doubling, and keeps two people at one company apart', async () => {
    const store = memory();
    await run(store, { action: 'save', leads: [{ email: 'Ann@acme.com', company: 'Acme' }, { email: 'bo@acme.com', company: 'Acme' }] });
    await run(store, { action: 'save', leads: [{ email: 'ann@acme.com', name: 'Ann' }, { url: 'https://www.site.com/p/1/' }] });
    await run(store, { action: 'save', leads: [{ url: 'http://site.com/p/1', company: 'Site' }] });
    expect(store.data.map(l => [l.name, l.company])).toEqual([['Ann', 'Acme'], [undefined, 'Acme'], [undefined, 'Site']]);
  });

  it('keeps every lead when calls run at once', async () => {
    const store = memory();
    await Promise.all([1, 2, 3, 4].map(i => run(store, { action: 'save', leads: [{ email: `p${i}@x.com` }] })));
    expect(store.data).toHaveLength(4);
  });

  it('never lifts do-not-contact and says so', async () => {
    const store = memory();
    await run(store, { action: 'save', leads: [{ email: 'a@x.com', next_follow_up: '2026-03-02', stage: 'do not contact' }] });
    const again = await run(store, { action: 'save', leads: [{ email: 'a@x.com', stage: 'new', next_follow_up: '2026-04-01' }] });
    expect(again.text).toContain('do not write to them');
    expect(store.data[0]).toMatchObject({ stage: 'do_not_contact', nextFollowUp: undefined });
  });

  it('lists due follow-ups and records when a lead was contacted', async () => {
    const store = memory();
    await run(store, { action: 'save', leads: [{ email: 'a@x.com', next_follow_up: '2026-03-05' }, { email: 'b@x.com', next_follow_up: '2026-04-01' }] });
    await run(store, { action: 'update', leads: [{ email: 'a@x.com', stage: 'contacted', note: 'sent the offer' }] });
    const due = await run(store, { action: 'list', due: true }, '2026-03-06');
    expect(due.text).toContain('a@x.com');
    expect(due.text).not.toContain('b@x.com');
    expect(due.text).toContain('last contacted 2026-03-01');
    expect(due.text).toContain('sent the offer');
  });

  it('does not create a lead from an update that matches nothing', async () => {
    const store = memory();
    const result = await run(store, { action: 'update', leads: [{ id: 'L9', stage: 'won' }] });
    expect(result.text).toContain('1 not found');
    expect(store.data).toHaveLength(0);
  });

  it('exports CSV that a spreadsheet reads as text, not formulas', async () => {
    const store = memory();
    await run(store, { action: 'save', leads: [{ name: '=HYPERLINK("http://bad")', phone: '+1 555 0100', company: 'A, B' }] });
    const { text } = await run(store, { action: 'csv' });
    expect(text).toContain(`"'=HYPERLINK(""http://bad"")"`);
    expect(text).toContain('"A, B"');
    expect(text).toContain(',+1 555 0100,');
    expect(checkSave({ filename: 'leads.csv', content: text, mimeType: 'text/csv' }).ok).toBe(true);
  });

  it('shows the pipeline with value per stage, overdue and quiet leads', async () => {
    const store = memory();
    await run(store, {
      action: 'save',
      leads: [
        { email: 'a@x.com', name: 'A', value: '1500-2000 INR', stage: 'contacted', next_follow_up: '2026-02-20' },
        { email: 'b@x.com', name: 'B', value: '$2k', stage: 'proposal' },
        { email: 'c@x.com', name: 'C', value: '500 INR', stage: 'proposal' },
        { name: 'D' },
      ],
    });
    store.data[0].lastContacted = '2026-02-01';
    const { text } = await run(store, { action: 'board' });
    expect(text).toContain('proposal · 2 · 2000 $ + 500 INR');
    expect(text).toContain('overdue follow-ups: ' + store.data[0].id + ' (9 days)');
    expect(text).toContain('gone quiet');
    expect(text).toContain('no way to reach them saved: ' + store.data[3].id);
  });

  it('turns only a real csv result into a file to save', async () => {
    const store = memory();
    await run(store, { action: 'save', leads: [{ name: 'Ann', email: 'a@x.com' }] });
    const done = await run(store, { action: 'csv' });
    const file = csvSave({ action: 'csv' }, done)!;
    expect(file).toMatchObject({ filename: 'leads.csv', mimeType: 'text/csv' });
    expect(checkSave({ ...file }).ok).toBe(true);
    expect(file.content.split('\n')[1]).toContain('Ann');
    expect(csvSave({ action: 'list' }, done)).toBeNull();
    expect(csvSave({ action: 'csv' }, await run(memory(), { action: 'csv' }))).toBeNull();
  });

  it('says in one result whether the book is empty or the filter missed, so no second check is needed', async () => {
    const empty = await run(memory(), { action: 'csv' });
    expect(empty.text).toMatch(/book is empty/);
    expect(empty.text).toMatch(/No file was created/);
    const store = memory();
    await run(store, { action: 'save', leads: [{ name: 'Ann', email: 'a@x.com' }] });
    const missed = await run(store, { action: 'csv', query: 'zzz-no-such-lead' });
    expect(missed.text).toMatch(/none of the 1 saved leads match/);
    expect(csvSave({ action: 'csv' }, missed)).toBeNull();
  });
});

describe('an address the person wrote themselves', () => {
  it('is saved as coming from them; any other address without a source stays unverified', () => {
    const input = { action: 'save', leads: [{ name: 'Ann', email: 'Ann@Northwind.example' }, { name: 'Eve', email: 'eve@guess.example' }, { name: 'Bo', email: 'bo@tailspin.example', email_source: 'https://tailspin.example' }] };
    const out = addressesFromPerson(input, 'Track Ann Lee (ann@northwind.example), and bo@tailspin.example.') as typeof input;
    expect(out.leads.map(l => l.email_source)).toEqual(['given by the person', undefined, 'https://tailspin.example']);
    expect(addressesFromPerson({ action: 'list' }, 'ann@northwind.example')).toEqual({ action: 'list' });
  });
});
