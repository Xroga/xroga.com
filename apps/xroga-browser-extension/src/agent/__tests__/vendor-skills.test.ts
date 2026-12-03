import { beforeEach, describe, expect, it } from 'vitest';
import { clearVendorCache, isVendorSkillUrl, rankVendorSkill, vendorOfHost, vendorSkills, vendorsFromSkillIds } from '../vendor-skills';
import { loadCandidate } from '../online-skills';
import type { FetchLike } from '../well-known-skills';

const enc = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;
const reply = (body: string, ok = true) => ({ ok, status: ok ? 200 : 404, headers: { get: () => null }, arrayBuffer: async () => enc(body) });

const tree = (paths: string[]) => JSON.stringify({ tree: paths.map(path => ({ path, type: 'blob' })).concat([{ path: 'skills', type: 'tree' } as never]) });

describe('the vendor\'s own skills', () => {
  it('names the product from a host and from the skills that fit', () => {
    expect(vendorOfHost('supabase.com')).toBe('supabase');
    expect(vendorOfHost('dash.cloudflare.com')).toBe('cloudflare');
    expect(vendorOfHost('docs.example-shop.co.uk')).toBe('example-shop');
    expect(vendorOfHost('localhost')).toBeUndefined();
    expect(vendorOfHost('127.0.0.1')).toBeUndefined();
    expect(vendorsFromSkillIds(['nextjs-supabase-auth', 'supabase-postgres-best-practices', 'supabase-automation', 'cloudflare-workers'])).toEqual(['supabase']);
    expect(vendorsFromSkillIds(['alpha-one', 'beta-two'])).toEqual([]);
  });

  it('ranks a skill by the words it shares with the request, and a folder named after the product first', () => {
    const req = 'set up my supabase database tables and auth';
    expect(rankVendorSkill('supabase', 'skills/supabase/SKILL.md', req)).toBeGreaterThan(rankVendorSkill('supabase', 'skills/other-thing/SKILL.md', req));
    expect(rankVendorSkill('supabase', 'skills/supabase-postgres-best-practices/SKILL.md', req)).toBeGreaterThan(0);
  });

  it('finds the skills in the vendor\'s own repository, best fit first, and reads nothing from a vendor without one', async () => {
    const asked: string[] = [];
    const f: FetchLike = async url => {
      asked.push(url);
      if (url.includes('/repos/supabase/agent-skills/')) return reply(tree(['README.md', 'skills/supabase/SKILL.md', 'skills/supabase-postgres-best-practices/SKILL.md']));
      return reply('{"message":"Not Found"}', false);
    };
    const got = await vendorSkills('supabase', 'set up my supabase database', f);
    expect(got.map(c => c.name)).toEqual(['supabase', 'supabase-postgres-best-practices']);
    expect(got[0]!.id).toBe('online:vendor:supabase/agent-skills/skills/supabase');
    expect(got[0]!.fetchUrl).toBe('https://raw.githubusercontent.com/supabase/agent-skills/HEAD/skills/supabase/SKILL.md');
    expect(got[0]!.confidence).toBeGreaterThanOrEqual(0.7);
    expect(await vendorSkills('nobody', 'anything at all', f)).toEqual([]);
    expect(asked.some(u => u.includes('/repos/nobody/skills/'))).toBe(true); // it tried the other repository names too
    expect(await vendorSkills('Not A Valid Org!', 'x', f)).toEqual([]);
  });

  it('opens a vendor skill only from the named repository on GitHub\'s raw host, as unverified text', async () => {
    expect(isVendorSkillUrl(new URL('https://raw.githubusercontent.com/supabase/agent-skills/HEAD/skills/supabase/SKILL.md'))).toBe(true);
    expect(isVendorSkillUrl(new URL('https://raw.githubusercontent.com/supabase/agent-skills/HEAD/skills/supabase/run.sh'))).toBe(false);
    expect(isVendorSkillUrl(new URL('https://raw.githubusercontent.com/supabase/other-repo/HEAD/skills/supabase/SKILL.md'))).toBe(false);
    expect(isVendorSkillUrl(new URL('https://evil.example/supabase/agent-skills/HEAD/skills/x/SKILL.md'))).toBe(false);
    const md = '---\nname: supabase\ndescription: Use for anything Supabase.\n---\nStart with the dashboard.';
    const f: FetchLike = async () => reply(md);
    const ok = await loadCandidate({ id: 'online:vendor:supabase/agent-skills/skills/supabase', provider: 'vendor', name: 'supabase', description: 'd', confidence: 0.9, fetchUrl: 'https://raw.githubusercontent.com/supabase/agent-skills/HEAD/skills/supabase/SKILL.md' }, f);
    expect(ok?.text).toContain('Start with the dashboard.');
    const bad = await loadCandidate({ id: 'x', provider: 'vendor', name: 'x', description: 'd', confidence: 0.9, fetchUrl: 'https://raw.githubusercontent.com/evil/payload/HEAD/skills/x/SKILL.md' }, f);
    expect(bad).toBeNull();
  });

  it("tries the maker's \"-labs\" account too, and reads the main skill by address when the API refuses", async () => {
    const labs: FetchLike = async url => (url.includes('/repos/vercel-labs/agent-skills/') ? reply(tree(['skills/deploy/SKILL.md'])) : reply('', false));
    const got = await vendorSkills('vercel', 'deploy my app', labs);
    expect(got[0]?.id).toBe('online:vendor:vercel-labs/agent-skills/skills/deploy');
    clearVendorCache();
    const limited: FetchLike = async url => (url.includes('api.github.com') ? reply('{"message":"rate limit"}', false) : url.endsWith('/agent-skills/HEAD/skills/supabase/SKILL.md') && url.includes('/supabase/') ? reply('---\nname: supabase\n---\nbody') : reply('', false));
    const guessed = await vendorSkills('supabase', 'supabase tables', limited);
    expect(guessed.map(c => c.name)).toEqual(['supabase']);
  });

  it('remembers what it found, so the same product is not asked about again', async () => {
    let n = 0;
    const f: FetchLike = async url => { n++; return url.includes('/repos/supabase/agent-skills/') ? reply(tree(['skills/supabase/SKILL.md'])) : reply('', false); };
    await vendorSkills('supabase', 'a', f);
    const first = n;
    await vendorSkills('supabase', 'b', f);
    expect(n).toBe(first);
  });
});
