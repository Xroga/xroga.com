import { beforeEach, describe, expect, it } from 'vitest';
import { BROWSE_SH, SKILLS_SH, loadRegistryCandidate, resetRegistryCooldowns, resolveRegistries, searchTerms } from '../skill-registries';
import { loadCandidate, loadSkillFile } from '../online-skills';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function fakeFetch(routes: Record<string, (url: URL) => Response>) {
  const calls: string[] = [];
  const f = (async (input: RequestInfo | URL) => {
    const u = new URL(String(input));
    calls.push(u.href);
    const key = Object.keys(routes).find(k => u.href.startsWith(k));
    return key ? routes[key]!(u) : new Response('no', { status: 404 });
  }) as unknown as typeof fetch;
  return { f, calls };
}

beforeEach(() => resetRegistryCooldowns());

describe('skills.sh provider', () => {
  it('ranks by installs and keeps only safe ids', async () => {
    const { f } = fakeFetch({
      'https://skills.sh/api/search': () =>
        json({
          skills: [
            { id: 'a/b/small', source: 'a/b', name: 'small', installs: 10 },
            { id: 'c/d/big', source: 'c/d', name: 'big', installs: 100000 },
            { id: '../x/evil', source: 'x', name: 'evil', installs: 999999999 },
            { id: 'only/two', source: 'x', name: 'bad', installs: 5 },
          ],
        }),
    });
    const got = await SKILLS_SH.resolve('seo audit', 5, f);
    expect(got.map(c => c.id)).toEqual(['online:skillssh:c/d/big', 'online:skillssh:a/b/small']);
    expect(got[1]!.fetchUrl).toBe('https://skills.sh/api/download/a/b/small');
  });

  it('puts a niche skill whose name carries the task words before a popular unrelated one', async () => {
    const { f } = fakeFetch({
      'https://skills.sh/api/search': () =>
        json({
          skills: [
            { id: 'big/pack/react-tips', source: 'big/pack', name: 'react-tips', installs: 90000 },
            { id: 'amzn/selling-partner-agentic-toolkit/fba-inbound-management', source: 'amzn/selling-partner-agentic-toolkit', name: 'fba-inbound-management', installs: 80 },
          ],
        }),
    });
    const got = await SKILLS_SH.resolve('fba inbound shipment', 3, f);
    expect(got[0]!.id).toBe('online:skillssh:amzn/selling-partner-agentic-toolkit/fba-inbound-management');
  });
  it('falls back to each word when the whole phrase finds little', async () => {
    const { f, calls } = fakeFetch({
      'https://skills.sh/api/search': u =>
        u.searchParams.get('q') === 'bundle' ? json({ skills: [{ id: 'v/s/bundle-opt', source: 'v/s', name: 'bundle-opt', installs: 500 }] }) : json({ skills: [] }),
    });
    const got = await SKILLS_SH.resolve('next bundle analyzer', 3, f);
    expect(got.map(c => c.name)).toEqual(['bundle-opt']);
    expect(calls.length).toBeGreaterThan(1);
  });

  it('stops asking after a refusal', async () => {
    const { f, calls } = fakeFetch({ 'https://skills.sh/api/search': () => new Response('x', { status: 429 }) });
    expect(await SKILLS_SH.resolve('seo', 3, f)).toEqual([]);
    const n = calls.length;
    expect(await SKILLS_SH.resolve('seo', 3, f)).toEqual([]);
    expect(calls.length).toBe(n);
  });

  it('loads the SKILL.md and lists the files beside it, then one of them', async () => {
    const { f } = fakeFetch({
      'https://skills.sh/api/download/c/d/big': () =>
        json({
          hash: 'h',
          files: [
            { path: 'SKILL.md', contents: '---\nname: big\ndescription: A big one for tests of the loader.\n---\nDo the thing.' },
            { path: 'references/a.md', contents: 'REF A' },
            { path: 'evals/evals.json', contents: '{}' },
          ],
        }),
    });
    const search = fakeFetch({ 'https://skills.sh/api/search': () => json({ skills: [{ id: 'c/d/big', source: 'c/d', name: 'big', installs: 1 }] }) });
    const [c] = await SKILLS_SH.resolve('x big', 1, search.f);
    const loaded = await loadCandidate(c!, f);
    expect(loaded!.text).toContain('Do the thing.');
    expect(loaded!.text).toContain('references/a.md');
    expect(loaded!.text).not.toContain('evals/evals.json');
    expect(await loadSkillFile(c!, 'references/a.md', f)).toBe('REF A');
    expect(await loadSkillFile(c!, '../../etc/passwd', f)).toBeNull();
  });

  it('refuses a download address that is not the registry', async () => {
    const { f, calls } = fakeFetch({});
    expect(
      await loadRegistryCandidate({ id: 'online:skillssh:a/b/c', provider: 'skillssh', name: 'c', description: '', confidence: 1, fetchUrl: 'https://evil.example/api/download/a/b/c' }, f),
    ).toBeNull();
    expect(calls).toEqual([]);
  });
});

describe('browse.sh provider', () => {
  const row = (hostname: string, task: string, extra: object = {}) => ({
    hostname,
    task,
    slug: `${hostname}/${task}`,
    name: task,
    title: `${hostname} ${task}`,
    description: 'desc',
    recommendedMethod: 'fetch',
    installCount: 10,
    verified: true,
    ...extra,
  });

  it('merges the words and prefers a skill found by several', async () => {
    const { f } = fakeFetch({
      'https://browse.sh/api/skills?q=': u => {
        const q = u.searchParams.get('q');
        return json({ skills: q === 'flight' ? [row('flightaware.com', 'track-flight-72knwj'), row('kayak.com', 'search-ab12')] : q === 'tracking' ? [row('flightaware.com', 'track-flight-72knwj')] : [] });
      },
    });
    const got = await BROWSE_SH.resolve('flight tracking', 3, f);
    expect(got[0]!.id).toBe('online:browsesh:flightaware.com/track-flight-72knwj');
    expect(got[0]!.description).toContain('method: fetch, verified');
    expect(got.length).toBe(2);
  });

  it('loads skillMd from the detail answer', async () => {
    const { f } = fakeFetch({
      'https://browse.sh/api/skills/flightaware.com/track-flight-72knwj': () =>
        json({ skillMd: '---\nname: track-flight\ndescription: Look up flights on a site that serves them.\n---\nGET the page and read the JSON blob.' }),
    });
    const loaded = await loadCandidate(
      { id: 'online:browsesh:flightaware.com/track-flight-72knwj', provider: 'browsesh', name: 'x', description: '', confidence: 1, fetchUrl: 'https://browse.sh/api/skills/flightaware.com/track-flight-72knwj' },
      f,
    );
    expect(loaded!.text).toContain('read the JSON blob');
  });

  it('rejects unsafe host or task names', async () => {
    const { f } = fakeFetch({ 'https://browse.sh/api/skills?q=': () => json({ skills: [row('evil.com/../x', 'a'), row('ok.com', 'Bad Task')] }) });
    expect(await BROWSE_SH.resolve('anything here', 3, f)).toEqual([]);
  });
});

describe('resolveRegistries', () => {
  it('interleaves registries and drops repeats', async () => {
    const { f } = fakeFetch({
      'https://skills.sh/api/search': () =>
        json({
          skills: [
            { id: 'a/b/one', source: 'a/b', name: 'one', installs: 9 },
            { id: 'a/b/two', source: 'a/b', name: 'two', installs: 8 },
          ],
        }),
      'https://browse.sh/api/skills?q=': () => json({ skills: [{ hostname: 'x.com', task: 't', title: 'T', description: 'd', installCount: 1 }] }),
    });
    const out = await resolveRegistries('some task words', 2, f, [SKILLS_SH, BROWSE_SH]);
    expect(out.map(c => c.provider)).toEqual(['skillssh', 'browsesh', 'skillssh']);
  });

  it('search terms are the longest distinct words', () => {
    expect(searchTerms('seo seo audit website traffic report extra')).toEqual(['website', 'traffic', 'report', 'audit', 'extra']);
  });
});
