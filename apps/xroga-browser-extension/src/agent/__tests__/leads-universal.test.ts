import { describe, expect, it } from 'vitest';
import { manageLeads, spread, type Lead, type LeadStore } from '../leads';
import { platformProblems } from '../outreach';

const mem = (): LeadStore => { let d: Lead[] = []; return { get: async () => d, set: async x => { d = x; } }; };
const clock = () => new Date('2026-12-19T10:00:00Z');
const save = (store: LeadStore, leads: unknown[]) => manageLeads({ action: 'save', leads }, store, clock);

describe('leads for any kind of buyer', () => {
  it('keeps buyer, signals, budget and route, and filters on them', async () => {
    const s = mem();
    await save(s, [
      { name: 'Sam', url: 'https://reddit.com/r/a/1', buyer: 'individual', intent: 'explicit', evidence: 'looking for a video editor', signals: ['asked on r/videoediting'], budget: '$300 per video', route: 'reply on the post' },
      { company: 'Acme', website: 'https://acme.example', buyer: 'company', intent: 'weak_inferred', email: 'hi@acme.example', email_source: 'https://acme.example/contact' },
    ]);
    const solo = await manageLeads({ action: 'list', buyer: 'individual' }, s, clock);
    expect(solo.text).toContain('1 of 2');
    expect(solo.text).toContain('budget: $300 per video');
    expect(solo.text).toContain('reach via: reply on the post');
    expect((await manageLeads({ action: 'list', has_email: true }, s, clock)).text).toContain('1 of 2');
    expect((await manageLeads({ action: 'list', intent: 'explicit' }, s, clock)).text).toContain('1 of 2');
  });
  it('warns when most leads come from one site', () => {
    const lead = (url: string): Lead => ({ id: url, url, stage: 'new', notes: [], createdAt: '', updatedAt: '' });
    expect(spread([lead('https://a.gov/1'), lead('https://a.gov/2'), lead('https://a.gov/3'), lead('https://b.com/1')])).toContain('WARNING: 3 of 4 leads come from a.gov');
    expect(spread([lead('https://a.com/1'), lead('https://b.com/2'), lead('https://c.com/3'), lead('https://d.com/1')])).not.toContain('WARNING');
  });
});

describe('platform etiquette check', () => {
  it('flags links and pitches on reddit, long notes on linkedin, and passes a helpful reply', () => {
    expect(platformProblems('Check out my portfolio at https://me.com, we offer editing. DM me!', 'reddit').length).toBeGreaterThanOrEqual(2);
    expect(platformProblems('x'.repeat(320), 'linkedin')).toHaveLength(1);
    expect(platformProblems('For a talking-head video like yours, cut the pauses and add captions in the first pass; it usually saves a day of rework. Happy to explain the order I would use if that helps, and the pace depends mostly on how much raw footage you have.', 'reddit')).toEqual([]);
    expect(platformProblems('anything', 'email')).toEqual([]);
  });
});
