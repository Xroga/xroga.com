import { describe, expect, it } from 'vitest';
import { extraCandidate, extraFileUrl, extraFiles, searchExtra } from '../extra-pool';
import { loadCandidate, loadSkillFile } from '../online-skills';

const ok = (text: string) => ({ ok: true, status: 200, headers: { get: () => null }, arrayBuffer: async () => new TextEncoder().encode(text).buffer as ArrayBuffer });

describe('extra pool ranking', () => {
  it('finds the skill that fits each kind of request', async () => {
    expect((await searchExtra('my amazon listing is suppressed because of an attribute issue'))[0]?.id).toMatch(/^amzn-listing-/);
    expect((await searchExtra('we need an upgrade screen and paywall for free users'))[0]?.id).toBe('mkt-paywalls');
    expect((await searchExtra('open the remotion studio to preview my composition')).map(h => h.id)).toContain('rmt-remotion-studio');
    expect((await searchExtra('prevent stockouts and plan fba inbound shipments')).map(h => h.id).join()).toMatch(/amzn-(stockout-prevention|fba-inbound-management)/);
  });
  it('says nothing for a request that fits none', async () => {
    expect(await searchExtra('what is the capital of france')).toEqual([]);
    expect(await searchExtra('')).toEqual([]);
  });
  it('offers each skill once: nothing the AAS pool already has', async () => {
    const hits = await searchExtra('cold email outreach sequence');
    expect(hits.some(h => h.id === 'mkt-cold-email')).toBe(false);
  });
});

describe('candidates and files', () => {
  it('a candidate points at the pinned commit of its repository', async () => {
    const c = (await extraCandidate('amzn-listing-issues'))!;
    expect(c.fetchUrl).toMatch(/^https:\/\/raw\.githubusercontent\.com\/amzn\/selling-partner-agentic-toolkit\/[a-f0-9]{40}\/skills\/listing-issues\/SKILL\.md$/);
    expect(await extraCandidate('not-in-the-index')).toBeUndefined();
    expect(await extraCandidate('../../etc')).toBeUndefined();
  });
  it('lists and allows only the files the index names for that skill', async () => {
    const c = (await extraCandidate('amzn-listing-issues'))!;
    const files = await extraFiles('amzn-listing-issues');
    expect(files.length).toBeGreaterThan(0);
    expect(await extraFileUrl(c, files[0]!)).toContain(`/skills/listing-issues/${files[0]}`);
    expect(await extraFileUrl(c, 'references/not-listed.md')).toBeNull();
    expect(await extraFileUrl(c, '../../README.md')).toBeNull();
  });
  it('loads a skill body and a listed file through the same checks as the other pools', async () => {
    const c = (await extraCandidate('amzn-listing-issues'))!;
    const f = (async (url: string) => (url.endsWith('SKILL.md') ? ok('---\nname: listing-issues\ndescription: Fixes listing problems that surface as reported issues on a listing.\n---\nRead the issues first.') : ok('FIX PLAYBOOK'))) as never;
    expect((await loadCandidate(c, f))?.text).toContain('Read the issues first.');
    const files = await extraFiles('amzn-listing-issues');
    expect(await loadSkillFile(c, files[0]!, f)).toBe('FIX PLAYBOOK');
    // an address outside the three pinned repositories is refused
    expect(await loadCandidate({ ...c, fetchUrl: 'https://raw.githubusercontent.com/evil/repo/' + 'a'.repeat(40) + '/skills/x/SKILL.md' }, f)).toBeNull();
    expect(await loadCandidate({ ...c, fetchUrl: 'https://evil.example/amzn/selling-partner-agentic-toolkit/' + 'a'.repeat(40) + '/skills/x/SKILL.md' }, f)).toBeNull();
  });
});

describe('adaptation skills from OpenCLI, BrowserAct and Browserbase', () => {
  it('finds the method for building or repairing a site adapter, and the site extraction skills', async () => {
    expect((await searchExtra('a site command stopped working and needs repair, find what changed and fix the adapter')).map(h => h.id)).toContain('opc-opencli-autofix');
    expect((await searchExtra('extract airbnb search results with price and rating')).map(h => h.id)).toContain('bact-airbnb-search-listing');
    expect((await searchExtra('turn what we learned exploring this website into a reusable skill')).map(h => h.id).join()).toMatch(/bact-browser-act-skill-forge|bbs-autobrowse/);
  });
  it('points a nested skill at its own folder in the pinned commit, and lists its extraction script', async () => {
    const c = (await extraCandidate('bact-airbnb-search-listing'))!;
    expect(c.fetchUrl).toMatch(/^https:\/\/raw\.githubusercontent\.com\/browser-act\/skills\/[a-f0-9]{40}\/solutions\/ecommerce\/airbnb-search-listing\/SKILL\.md$/);
    const files = await extraFiles('bact-airbnb-search-listing');
    expect(files).toContain('scripts/search-listing.py');
    expect(await extraFileUrl(c, 'scripts/search-listing.py')).toContain('/solutions/ecommerce/airbnb-search-listing/scripts/search-listing.py');
    expect(await extraFileUrl(c, '../../etc/passwd')).toBeNull();
  });
});
