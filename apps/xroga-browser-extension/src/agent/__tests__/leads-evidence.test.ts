import { describe, expect, it } from 'vitest';
import { manageLeads, rankLeads, scoreLead, type Lead, type LeadStore } from '../leads';

const mem = (): LeadStore & { all: Lead[] } => { const s = { all: [] as Lead[], get: async () => s.all, set: async (l: Lead[]) => { s.all = l; } }; return s; };
const clock = () => new Date('2026-12-19T10:00:00');

describe('lead evidence', () => {
  it('labels an address by how it was found and never as verified without a page', async () => {
    const s = mem();
    await manageLeads({ action: 'save', leads: [
      { company: 'A', email: 'sales@a.com', email_source: 'https://a.com/contact', email_verification: 'published_on_official_site' },
      { company: 'B', email: 'ceo@b.com' },
      { company: 'C', email: 'x@c.com', email_verification: 'published_on_official_site' }] }, s, clock);
    expect(s.all.map(l => l.emailVerification)).toEqual(['published_on_official_site', 'unverified', 'unverified']);
  });
  it('merges the same company seen on two sources, but never merges two source links', async () => {
    const s = mem();
    await manageLeads({ action: 'save', leads: [
      { company: 'Acme', website: 'https://www.acme.com', url: 'https://reddit.com/r/x/1', intent: 'explicit', evidence: 'need a new site' },
      { company: 'Acme Ltd', website: 'http://acme.com/', url: 'https://directory.example/acme' },
      { company: 'Other', url: 'https://reddit.com/r/x/2' }] }, s, clock);
    expect(s.all).toHaveLength(2);
    expect(s.all[0].intent).toBe('explicit');
  });
  it('ranks with reasons and says what is missing; a do-not-contact lead scores zero', () => {
    const base = { id: '1', stage: 'new', notes: [], createdAt: '', updatedAt: '' } as Lead;
    const strong = scoreLead({ ...base, intent: 'explicit', evidence: 'x', url: 'https://r', publishedAt: '2026-12-10', email: 'a@b.co', emailVerification: 'published_on_official_site' }, '2026-12-19');
    const weak = scoreLead({ ...base, intent: 'weak_inferred', website: 'https://w.com' }, '2026-12-19');
    expect(strong.label).toBe('strong explicit intent'); expect(strong.score).toBeGreaterThan(weak.score);
    expect(weak.label).toBe('insufficient evidence'); expect(weak.missing).toContain('no evidence excerpt');
    expect(scoreLead({ ...base, stage: 'do_not_contact' }, '2026-12-19').score).toBe(0);
    expect(rankLeads([], '2026-12-19')).toContain('nothing to rank');
  });
});

describe('duplicates and merge', () => {
  it('lists likely duplicates for review and merges only on request, keeping everything', async () => {
    const s = mem();
    await manageLeads({ action: 'save', leads: [
      { company: 'Palm Dental Clinic LLC', phone: '+971 4 123 4567' },
      { company: 'Palm Dental Clinic', phone: '04-123-4567', note: 'asked about SEO' },
      { company: 'Palm Hotel' }] }, s, clock);
    expect(s.all).toHaveLength(3);
    const dup = await manageLeads({ action: 'duplicates' }, s, clock);
    expect(dup.text).toContain(`${s.all[0].id} + ${s.all[1].id}`);
    expect(dup.text).not.toContain(s.all[2].id);
    await manageLeads({ action: 'update', leads: [{ id: s.all[1].id, stage: 'do_not_contact' }] }, s, clock);
    const r = await manageLeads({ action: 'merge', ids: [s.all[0].id, s.all[1].id] }, s, clock);
    expect(r.isError).toBe(false);
    expect(s.all).toHaveLength(2);
    expect(s.all[0].stage).toBe('do_not_contact');
    expect(s.all[0].notes.map(n => n.text).join('|')).toContain('asked about SEO');
  });
});
