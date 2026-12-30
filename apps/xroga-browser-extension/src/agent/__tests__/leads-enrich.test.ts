import { describe, expect, it } from 'vitest';
import { enrichLeads, type Lead, type LeadStore } from '../leads';

function memory(leads: Lead[]): LeadStore & { leads: Lead[] } {
  const box = { leads };
  return { get: async () => box.leads.map(l => ({ ...l, notes: [...l.notes] })), set: async (next: Lead[]) => { box.leads = next; }, get leads() { return box.leads; } } as never;
}
const lead = (id: string, extra: Partial<Lead>): Lead => ({ id, stage: 'new', notes: [], createdAt: 'x', updatedAt: 'x', ...extra });

describe('leads enrich', () => {
  it('gives each lead the address its own site publishes, with where it was read, and says why the rest have none', async () => {
    const store = memory([
      lead('a', { company: 'Acme', url: 'https://www.arbeitnow.com/jobs/acme-dev' }),
      lead('b', { company: 'Shop', website: 'https://shop.example' }),
      lead('c', { name: 'Ann', url: 'https://www.freelancer.com/projects/x' }),
      lead('d', { company: 'Has', email: 'hi@has.example', website: 'https://has.example' }),
    ]);
    const asked: string[] = [];
    const out = await enrichLeads({ action: 'enrich' }, async entries => {
      asked.push(...entries);
      return entries.map(entry =>
        entry.includes('arbeitnow') ? { entry, site: 'https://acme.example/', via: entry, emails: ['jobs@acme.example'], phones: [], read: ['https://acme.example/contact'] }
        : entry.includes('shop') ? { entry, site: 'https://shop.example/', emails: [], phones: [], read: ['https://shop.example/', 'https://shop.example/contact'] }
        : { entry, emails: [], phones: [], read: [], problem: 'the page names no website of its own (a post or listing on a platform): reach them through the page' });
    }, store);
    expect(asked).toHaveLength(3);
    expect(out.text).toContain('3 leads looked at · 1 now have a published e-mail');
    const a = store.leads.find(l => l.id === 'a')!;
    expect(a.email).toBe('jobs@acme.example');
    expect(a.emailVerification).toBe('published_on_official_site');
    expect(a.emailSource).toBe('https://acme.example/contact');
    expect(a.website).toBe('https://acme.example/');
    expect(store.leads.find(l => l.id === 'b')!.contactPage).toBe('https://shop.example/contact');
    expect(store.leads.find(l => l.id === 'c')!.email).toBeUndefined();
    expect(out.text).toContain('names no website of its own');
  });
});

describe('leads rank filter', () => {
  it('ignores a sentence put in the intent filter instead of ranking nothing', async () => {
    const { manageLeads } = await import('../leads');
    let book: Lead[] = [];
    const store = { get: async () => book, set: async (next: Lead[]) => { book = next; } };
    await manageLeads({ action: 'save', leads: [{ company: 'Acme', website: 'https://acme.example' }] }, store as never);
    const out = await manageLeads({ action: 'rank', intent: 'Show ranked leads with reasons' }, store as never);
    expect(out.text).not.toContain('nothing to rank');
    expect(out.text).toContain('Acme');
  });
});

describe('a long lead book', () => {
  it('saves each batch as it is read, reports it, stops at its time and goes on where it left off', async () => {
    let saved: Lead[] = Array.from({ length: 45 }, (_, i) => ({ id: `l${i}`, company: `C${i}`, website: `https://c${i}.example`, notes: [], createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' }) as unknown as Lead);
    const store = { get: async () => structuredClone(saved), set: async (all: Lead[]) => { saved = structuredClone(all); } };
    const asked: string[] = [];
    const find = async (entries: string[]) => entries.map(entry => { asked.push(entry); return { entry, emails: [], phones: [], read: [] }; });
    const lines: string[] = [];
    const first = await enrichLeads({ action: 'enrich' }, find, store, () => new Date('2026-02-01T00:00:00Z'), undefined, undefined, { progress: l => lines.push(l), budgetMs: 0 });
    expect(asked).toHaveLength(20);
    expect(lines).toEqual(['20 of 45 leads looked at, 0 e-mails found and saved']);
    expect(first.text).toContain('25 more were not looked at yet');
    await enrichLeads({ action: 'enrich' }, find, store, () => new Date('2026-02-02T00:00:00Z'), undefined, undefined, { budgetMs: 0 });
    expect(new Set(asked).size).toBe(40);
  });
});
