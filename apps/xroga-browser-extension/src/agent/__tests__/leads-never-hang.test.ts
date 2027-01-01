import { describe, expect, it } from 'vitest';
import { enrichLeads, type Lead, type LeadStore } from '../leads';

describe('lead enrichment', () => {
  it('ends inside its budget when the profile reader and the site reader never answer', async () => {
    let book = [{ id: '1', website: 'https://a.test', url: 'https://a.test/post', source: 'hn', name: 'a', notes: [] }] as unknown as Lead[];
    const store = { get: async () => book, set: async (next: Lead[]) => { book = next; } } as LeadStore;
    const never = () => new Promise<never>(() => {});
    const started = Date.now();
    const done = await enrichLeads({ action: 'enrich' }, never, store, undefined, never, never, { budgetMs: 300 });
    expect(Date.now() - started).toBeLessThan(2000);
    expect(done.isError).toBe(false);
    expect(done.text).toContain('1 more were not looked at yet');
  });
});
