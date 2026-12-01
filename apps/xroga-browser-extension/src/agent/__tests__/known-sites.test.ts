import { beforeEach, describe, expect, it, vi } from 'vitest';
import { checkAddress, rankSites, resolveOpen, runKnownSites, type KnownSite } from '../known-sites';

const store: Record<string, unknown> = {};
beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  vi.stubGlobal('chrome', {
    storage: { local: { get: async (k: string) => ({ [k]: store[k] }), set: async (o: Record<string, unknown>) => void Object.assign(store, o), remove: async (k: string) => void delete store[k] } },
  });
});

const wiki: KnownSite = { name: 'Wikipedia', url: 'https://en.wikipedia.org/', description: 'Encyclopedia articles on people, places and science.', searchUrl: 'https://en.wikipedia.org/w/index.php?search={query}', addedAt: 1 };
const jira: KnownSite = { name: 'Team Jira', url: 'https://jira.example.com/', description: 'Engineering tickets, sprint boards and bug reports. Ticket ids look like PLAT-1234.', addedAt: 1 };

describe('addresses', () => {
  it('keeps https and local http, and a search address needs {query}', () => {
    expect(checkAddress('https://a.com/x').ok).toBe(true);
    expect(checkAddress('http://localhost:3000').ok).toBe(true);
    for (const bad of ['http://a.com', 'javascript:alert(1)', 'https://u:p@a.com', 'nope']) expect(checkAddress(bad).ok, bad).toBe(false);
    expect(checkAddress('https://a.com/s?q={query}', true).ok).toBe(true);
    expect(checkAddress('https://a.com/s?q=x', true)).toMatchObject({ ok: false });
  });
});

describe('ranking and opening', () => {
  it('ranks by name then description and address', () => {
    expect(rankSites([jira, wiki], 'any open bug tickets in the sprint')[0]!.name).toBe('Team Jira');
    expect(rankSites([jira, wiki], 'encyclopedia article on science')[0]!.name).toBe('Wikipedia');
    expect(rankSites([jira, wiki], 'weather in paris')).toEqual([]);
  });
  it('goes to the results when the site has a search address, with the words encoded', () => {
    expect(resolveOpen(wiki, 'blue whale & calves')).toBe('https://en.wikipedia.org/w/index.php?search=blue%20whale%20%26%20calves');
    expect(resolveOpen(jira, 'PLAT-1')).toBe('https://jira.example.com/');
    expect(resolveOpen(wiki, '  ')).toBe('https://en.wikipedia.org/');
  });
});

describe('tool', () => {
  it('adds, searches, opens, lists, replaces by name and removes', async () => {
    expect((await runKnownSites({ action: 'add', name: 'Wikipedia', url: wiki.url, description: wiki.description, searchUrl: wiki.searchUrl })).isError).toBe(false);
    await runKnownSites({ action: 'add', name: 'Team Jira', url: jira.url, description: jira.description });
    expect((await runKnownSites({ action: 'search', query: 'sprint bugs' })).text).toContain('Team Jira');
    expect((await runKnownSites({ action: 'open', name: 'wikipedia', query: 'okapi' })).text).toContain('https://en.wikipedia.org/w/index.php?search=okapi');
    expect((await runKnownSites({ action: 'list' })).text).toContain('2 of the person');
    await runKnownSites({ action: 'add', name: 'wikipedia', url: 'https://en.wikipedia.org/', description: 'The English encyclopedia of articles.' });
    expect((await runKnownSites({ action: 'list' })).text).toContain('2 of the person');
    expect((await runKnownSites({ action: 'remove', name: 'team jira' })).isError).toBe(false);
    expect((await runKnownSites({ action: 'list' })).text).toContain('1 of the person');
  });
  it('also knows the careers pages of well-known employers, behind the own entries of the person', async () => {
    expect((await runKnownSites({ action: 'search', query: 'jobs at nvidia' })).text).toContain('NVIDIA');
    expect((await runKnownSites({ action: 'open', name: 'OpenAI' })).text).toMatch(/Go to https:\/\//);
    expect((await runKnownSites({ action: 'list' })).text).toMatch(/\d+ built-in careers pages/);
    await runKnownSites({ action: 'add', name: 'NVIDIA', url: 'https://mine.example.com/', description: 'My own entry about the company.' });
    expect((await runKnownSites({ action: 'open', name: 'nvidia' })).text).toContain('https://mine.example.com/');
  });
  it('refuses plainly', async () => {
    expect((await runKnownSites({ action: 'add', name: 'x', url: 'http://a.com', description: 'long enough text' })).text).toContain('only https');
    expect((await runKnownSites({ action: 'add', name: 'x', url: 'https://a.com', description: 'short' })).text).toContain('description');
    expect((await runKnownSites({ action: 'add', name: 'x', url: 'https://a.com', description: 'long enough text', searchUrl: 'https://a.com/s' })).text).toContain('{query}');
    expect((await runKnownSites({ action: 'open', name: 'nope' })).isError).toBe(true);
    expect((await runKnownSites({ action: 'zzz' })).isError).toBe(true);
  });
});
