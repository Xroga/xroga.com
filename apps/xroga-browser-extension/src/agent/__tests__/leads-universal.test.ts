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

import { routeFor } from '../router';
describe('client hunting always offers workers', () => {
  it('routes a hunt to the multi-agent path, and leaves a plain question alone', () => {
    expect(routeFor('Find me 10 clients for my video editing service').offerWorkers).toBe(true);
    expect(routeFor('bring me potential customers for web design').route).toBe('multi');
    expect(routeFor('what is the capital of France').offerWorkers).toBe(false);
  });
});

describe('sales profile and funnel', () => {
  const withProfile = (): LeadStore => { let d: Lead[] = []; let p = {}; return { get: async () => d, set: async x => { d = x; }, profile: { get: async () => p, set: async x => { p = x; } } }; };
  it('keeps what the person sells and shows it back', async () => {
    const s = withProfile();
    expect((await manageLeads({ action: 'profile' }, s, clock)).text).toContain('no profile saved yet');
    await manageLeads({ action: 'profile', profile: { offer: 'video editing for creators', avoid: 'agencies, public tenders' } }, s, clock);
    const shown = (await manageLeads({ action: 'profile' }, s, clock)).text;
    expect(shown).toContain('offer: video editing for creators');
    expect(shown).toContain('avoid: agencies, public tenders');
  });
  it('reports the funnel by source, demand and contact quality', async () => {
    const s = withProfile();
    await save(s, [{ name: 'A', url: 'https://reddit.com/r/x/1', intent: 'explicit', buyer: 'individual' }, { name: 'B', url: 'https://x.com/b', email: 'b@b.example', email_source: 'https://b.example/contact' }]);
    const f = (await manageLeads({ action: 'funnel' }, s, clock)).text;
    expect(f).toContain('funnel for 2 leads');
    expect(f).toContain('explicit 1');
    expect(f).toContain('none found 1');
  });
});

import { hardKind, manageOutreach } from '../outreach';
describe('outreach hard rules', () => {
  it('catches opt-outs and threats in code, whatever kind the model filed', async () => {
    expect(hardKind('Please remove me from your list')).toBe('unsubscribe');
    expect(hardKind('Stop or I will contact my lawyer')).toBe('escalate');
    expect(hardKind('Sounds good, tell me more')).toBeUndefined();
    const s = mem();
    await save(s, [{ name: 'A', company: 'Acme', email: 'a@acme.example', email_source: 'https://acme.example/c' }, { name: 'B', company: 'Acme', email: 'b@acme.example', email_source: 'https://acme.example/c' }]);
    const all = await s.get();
    await manageOutreach({ action: 'log', entries: [{ id: all[0]!.id, channel: 'email', text: 'Hello A, saw your post about editing.' }, { id: all[1]!.id, channel: 'email', text: 'Hello B, a note about your site.' }] }, s, clock);
    await manageOutreach({ action: 'reply', entries: [{ id: all[0]!.id, kind: 'interested', text: 'Please stop emailing me, unsubscribe' }] }, s, clock);
    const after = await s.get();
    expect(after[0]!.stage).toBe('do_not_contact');
    expect(after[1]!.nextFollowUp).toBeUndefined();
  });
  it('check tests the address and the wording', async () => {
    const s = mem();
    await save(s, [{ name: 'A', email: 'a@acme.example' }]);
    const r = await manageOutreach({ action: 'check', to: 'a@acme.example', text: 'Act now for guaranteed results, click here' }, s, clock);
    expect(r.text).toContain('spam wording');
    expect(r.text).toContain('unverified');
    expect((await manageOutreach({ action: 'check', to: 'nobody@x.example', text: 'Hello there, a specific note.' }, s, clock)).text).toContain('not on any lead');
  });
});

describe('the person\'s own accounts in the profile', () => {
  it('keeps where leads live, which mailbox sends, and the permission level', async () => {
    let p = {}; let d: Lead[] = [];
    const s: LeadStore = { get: async () => d, set: async x => { d = x; }, profile: { get: async () => p, set: async x => { p = x; } } };
    await manageLeads({ action: 'profile', profile: { storage: 'Google Sheet "Leads 2026", open in a tab', email: 'Spacemail, signed in at its webmail tab', permission: 'ask_each' } }, s, clock);
    const shown = (await manageLeads({ action: 'profile' }, s, clock)).text;
    expect(shown).toContain('storage: Google Sheet');
    expect(shown).toContain('email: Spacemail');
    expect(shown).toContain('permission: ask_each');
  });
});

describe('clients that exclude the person', () => {
  it('not_eligible closes the lead and the company', async () => {
    const s = mem();
    await save(s, [{ name: 'A', company: 'Acme', email: 'a@acme.example', email_source: 'https://acme.example/c' }, { name: 'B', company: 'Acme', email: 'b@acme.example', email_source: 'https://acme.example/c' }]);
    const all = await s.get();
    await manageOutreach({ action: 'log', entries: [{ id: all[0]!.id, channel: 'email', text: 'Hello A, saw your post.' }, { id: all[1]!.id, channel: 'email', text: 'Hello B, saw your site.' }] }, s, clock);
    await manageOutreach({ action: 'reply', entries: [{ id: all[0]!.id, kind: 'not_eligible', note: 'only US agencies' }] }, s, clock);
    const after = await s.get();
    expect(after[0]!.stage).toBe('not_eligible');
    expect(after[0]!.nextFollowUp).toBeUndefined();
    expect(after[1]!.nextFollowUp).toBeUndefined();
  });
});

describe('router sends wide requests to workers', () => {
  it.each([
    'Find 20 website clients and 20 automation clients and 20 meta ads clients for my agency',
    'Analyze my database, find performance problems and clean up the data',
    'Audit my google ads account and research competitors',
  ])('%s', text => { expect(routeFor(text).offerWorkers).toBe(true); });
  it('leaves a small task alone', () => { expect(routeFor('open example.com and tell me the title').offerWorkers).toBe(false); });
});

import { concentration } from '../leads';
describe('one-source runs', () => {
  const mk = (url: string): Lead => ({ id: url, name: 'x', stage: 'new', notes: [], createdAt: '2026-12-19', updatedAt: '2026-12-19', url } as unknown as Lead);
  it('flags most leads from one host, not a mixed run or a small one', () => {
    const one = Array.from({ length: 8 }, (_, i) => mk(`https://www.freelancer.com/projects/${i}`));
    expect(concentration(one)?.host).toContain('freelancer');
    expect(concentration(one.slice(0, 4))).toBeUndefined();
    const mixed = [...one.slice(0, 3), mk('https://reddit.com/r/a/1'), mk('https://linkedin.com/posts/b'), mk('https://forum.example.org/t/2')];
    expect(concentration(mixed)).toBeUndefined();
  });
});
