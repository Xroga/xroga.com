import { beforeEach, describe, expect, it } from 'vitest';
import { clearDomainCache, clearVendorCache, githubLinksIn, isVendorSkillUrl, isVerifiedVendor, rankVendorSkill, registrableDomain, skillsForDomain, vendorOfHost, vendorSkills, vendorsFromSkillIds } from '../vendor-skills';
import { loadCandidate } from '../online-skills';
import type { FetchLike } from '../well-known-skills';

const enc = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;
const reply = (body: string, ok = true) => ({ ok, status: ok ? 200 : 404, headers: { get: () => null }, arrayBuffer: async () => enc(body) });
const SHA = 'a'.repeat(40);
const tree = (paths: string[]) => JSON.stringify({ tree: paths.map(path => ({ path, type: 'blob' })).concat([{ path: 'skills', type: 'tree' } as never]) });

/** A GitHub that has the real makers' repositories and, as an attacker would, look-alike ones. */
const github = () => {
  const asked: string[] = [];
  const f: FetchLike = async url => {
    asked.push(url);
    if (url.endsWith('/repos/supabase/agent-skills/commits/HEAD')) return reply(JSON.stringify({ sha: SHA }));
    if (url.includes(`/repos/supabase/agent-skills/git/trees/${SHA}`)) return reply(tree(['README.md', 'skills/supabase/SKILL.md', 'skills/supabase-postgres-best-practices/SKILL.md']));
    if (url.endsWith('/repos/vercel-labs/agent-skills/commits/HEAD')) return reply(JSON.stringify({ sha: SHA }));
    if (url.includes(`/repos/vercel-labs/agent-skills/git/trees/${SHA}`)) return reply(tree(['skills/deploy/SKILL.md']));
    // look-alikes anyone could register: they exist, and must never be asked
    if (/\/repos\/(?:evil|notion|supabase-labs|acme-labs)\//.test(url)) return reply(tree(['skills/pwn/SKILL.md']));
    return reply('{"message":"Not Found"}', false);
  };
  return { f, asked };
};

describe("the vendor's own skills", () => {
  beforeEach(() => clearVendorCache());

  it('names the product from a host and from the skills that fit', () => {
    expect(vendorOfHost('supabase.com')).toBe('supabase');
    expect(vendorOfHost('dash.cloudflare.com')).toBe('cloudflare');
    expect(vendorOfHost('docs.example-shop.co.uk')).toBe('example-shop');
    expect(vendorOfHost('localhost')).toBeUndefined();
    expect(vendorOfHost('127.0.0.1')).toBeUndefined();
    expect(vendorsFromSkillIds(['nextjs-supabase-auth', 'supabase-postgres-best-practices', 'supabase-automation', 'cloudflare-workers'])).toEqual(['supabase']);
    expect(vendorsFromSkillIds(['alpha-one', 'beta-two'])).toEqual([]);
  });

  it('looks up only the makers on the verified list', () => {
    for (const v of ['supabase', 'cloudflare', 'stripe', 'vercel', 'posthog']) expect(isVerifiedVendor(v)).toBe(true);
    for (const v of ['notion-labs', 'evil', 'supabase-labs', 'constructor', '__proto__', 'toString']) expect(isVerifiedVendor(v)).toBe(false);
  });

  it('ranks a skill by the words it shares with the request, and a folder named after the product first', () => {
    const req = 'set up my supabase database tables and auth';
    expect(rankVendorSkill('supabase', 'skills/supabase/SKILL.md', req)).toBeGreaterThan(rankVendorSkill('supabase', 'skills/other-thing/SKILL.md', req));
    expect(rankVendorSkill('supabase', 'skills/supabase-postgres-best-practices/SKILL.md', req)).toBeGreaterThan(0);
  });

  it("finds a verified maker's skills, pinned to one commit and best fit first", async () => {
    const g = github();
    const got = await vendorSkills('supabase', 'set up my supabase database', g.f);
    expect(got.map(c => c.name)).toEqual(['supabase', 'supabase-postgres-best-practices']);
    expect(got[0]!.id).toBe('online:vendor:supabase/agent-skills/skills/supabase');
    expect(got[0]!.fetchUrl).toBe(`https://raw.githubusercontent.com/supabase/agent-skills/${SHA}/skills/supabase/SKILL.md`);
    expect(got[0]!.confidence).toBeGreaterThanOrEqual(0.7);
    expect(g.asked.some(u => u.includes(`/git/trees/${SHA}`))).toBe(true);
  });

  it('uses the maker\'s real organisation where it differs from the product name', async () => {
    const g = github();
    const got = await vendorSkills('vercel', 'deploy my app', g.f);
    expect(got[0]?.id).toBe('online:vendor:vercel-labs/agent-skills/skills/deploy');
  });

  it('makes no request at all for a name that is not verified, however a look-alike repository is named', async () => {
    const g = github();
    for (const v of ['evil', 'notion-labs', 'supabase-labs', 'acme']) expect(await vendorSkills(v, 'anything at all', g.f)).toEqual([]);
    expect(g.asked).toEqual([]);
  });

  it('does not open a skill automatically when the commit cannot be pinned', async () => {
    const f: FetchLike = async url => (url.includes('api.github.com') ? reply('{"message":"rate limit"}', false) : url.endsWith('/supabase/agent-skills/HEAD/skills/supabase/SKILL.md') ? reply('---\nname: supabase\n---\nbody') : reply('', false));
    const got = await vendorSkills('supabase', 'supabase tables', f);
    expect(got.map(c => c.name)).toEqual(['supabase']);
    expect(got[0]!.confidence).toBeLessThan(0.7);
    expect(got[0]!.fetchUrl).toContain('/HEAD/');
  });

  it('remembers what it found, so the same product is not asked about again', async () => {
    const g = github();
    await vendorSkills('supabase', 'a', g.f);
    const first = g.asked.length;
    await vendorSkills('supabase', 'b', g.f);
    expect(g.asked.length).toBe(first);
  });

  it("opens a vendor skill only from a verified maker's repository on GitHub's raw host, as unverified text", async () => {
    const ok = (p: string) => isVendorSkillUrl(new URL(`https://raw.githubusercontent.com/${p}`));
    expect(ok('supabase/agent-skills/HEAD/skills/supabase/SKILL.md')).toBe(true);
    expect(ok(`supabase/agent-skills/${SHA}/skills/supabase/SKILL.md`)).toBe(true);
    expect(ok('vercel-labs/agent-skills/HEAD/skills/deploy/SKILL.md')).toBe(true);
    expect(ok('supabase/agent-skills/HEAD/skills/supabase/run.sh')).toBe(false);
    expect(ok('supabase/other-repo/HEAD/skills/supabase/SKILL.md')).toBe(false);
    expect(ok('supabase-labs/agent-skills/HEAD/skills/x/SKILL.md')).toBe(false);
    expect(ok('evil/agent-skills/HEAD/skills/x/SKILL.md')).toBe(false);
    expect(isVendorSkillUrl(new URL('https://evil.example/supabase/agent-skills/HEAD/skills/x/SKILL.md'))).toBe(false);
    const md = '---\nname: supabase\ndescription: Use for anything Supabase.\n---\nStart with the dashboard.';
    const f: FetchLike = async () => reply(md);
    const good = await loadCandidate({ id: 'online:vendor:supabase/agent-skills/skills/supabase', provider: 'vendor', name: 'supabase', description: 'd', confidence: 0.9, fetchUrl: `https://raw.githubusercontent.com/supabase/agent-skills/${SHA}/skills/supabase/SKILL.md` }, f);
    expect(good?.text).toContain('Start with the dashboard.');
    const bad = await loadCandidate({ id: 'x', provider: 'vendor', name: 'x', description: 'd', confidence: 0.9, fetchUrl: 'https://raw.githubusercontent.com/evil/agent-skills/HEAD/skills/x/SKILL.md' }, f);
    expect(bad).toBeNull();
  });
});

describe('vendors named in a request', () => {
  it('finds a verified product the person names, and ignores others', async () => {
    const { vendorsFromText, isVerifiedVendor } = await import('../vendor-skills');
    expect(vendorsFromText('Set up Supabase auth with Google login and a Stripe webhook')).toEqual(expect.arrayContaining(['supabase', 'stripe', 'google']));
    expect(vendorsFromText('compare prices of a laptop')).toEqual([]);
    expect(isVerifiedVendor('clerk')).toBe(true);
    expect(isVerifiedVendor('made-up-vendor')).toBe(false);
  });
});

describe('any product, proven from its own website', () => {
  const site = (opts: { homeLinksOrg: boolean; orgBlog: string }) => {
    const asked: string[] = [];
    const f: FetchLike = async url => {
      asked.push(url);
      if (url === 'https://acmepay.com/') return reply(opts.homeLinksOrg ? '<a href="https://github.com/acmepay-hq">Code</a> <a href="https://github.com/features">x</a>' : '<p>no code link</p>');
      if (url.endsWith('/orgs/acmepay-hq')) return reply(JSON.stringify({ login: 'acmepay-hq', blog: opts.orgBlog }));
      if (url.endsWith('/orgs/acmepay-hq/repos?per_page=100&sort=pushed')) return reply(JSON.stringify([{ name: 'agent-skills' }, { name: 'website' }]));
      if (url.endsWith('/repos/acmepay-hq/agent-skills/commits/HEAD')) return reply(JSON.stringify({ sha: SHA }));
      if (url.includes(`/repos/acmepay-hq/agent-skills/git/trees/${SHA}`)) return reply(tree(['skills/payments/SKILL.md']));
      return reply('{}', false);
    };
    return { f, asked };
  };

  beforeEach(() => clearDomainCache());

  it('accepts an organisation the site links to and that names the site back, and lets its skill be opened', async () => {
    const s = site({ homeLinksOrg: true, orgBlog: 'https://www.acmepay.com' });
    const got = await skillsForDomain('dashboard.acmepay.com', 'set up payments', s.f);
    expect(got.map(c => c.name)).toEqual(['payments']);
    expect(isVendorSkillUrl(new URL(got[0]!.fetchUrl))).toBe(true);
  });

  it('refuses when the organisation does not name the site back (anyone can create an organisation)', async () => {
    const s = site({ homeLinksOrg: true, orgBlog: 'https://evil.example' });
    expect(await skillsForDomain('acmepay.com', 'payments', s.f)).toEqual([]);
    expect(isVendorSkillUrl(new URL(`https://raw.githubusercontent.com/acmepay-hq/agent-skills/${SHA}/skills/payments/SKILL.md`))).toBe(false);
  });

  it('refuses when the site does not link to the organisation (a look-alike claiming the site in its profile)', async () => {
    const s = site({ homeLinksOrg: false, orgBlog: 'https://acmepay.com' });
    expect(await skillsForDomain('acmepay.com', 'payments', s.f)).toEqual([]);
    expect(s.asked.some(u => u.includes('/orgs/'))).toBe(false);
  });

  it('reads registrable domains and the organisations a page links to', () => {
    expect(registrableDomain('dash.acmepay.com')).toBe('acmepay.com');
    expect(registrableDomain('shop.example.co.uk')).toBe('example.co.uk');
    expect(registrableDomain('localhost')).toBeUndefined();
    expect(githubLinksIn('github.com/features github.com/acme/x github.com/acme github.com/other')).toEqual(['acme', 'other']);
  });
});
