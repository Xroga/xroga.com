import { beforeEach, describe, expect, it, vi } from 'vitest';
import { boardNames, findBusinesses, findHiring, forgetBusinessLists, mapQuery, MAP_SERVERS, type ProspectDeps } from '../prospects';

const deps = (answer: (url: string) => unknown): ProspectDeps => ({
  signal: new AbortController().signal,
  wrap: t => t,
  fetch: (async (url: string) => {
    const body = answer(url);
    return body === undefined ? new Response('no', { status: 404 }) : new Response(JSON.stringify(body));
  }) as typeof fetch,
});
const place = [{ boundingbox: ['1', '2', '3', '4'], display_name: 'Town' }];

describe('find_businesses', () => {
  beforeEach(() => forgetBusinessLists());

  it('builds a query from tags and plain words without letting quotes break out', () => {
    const query = mapQuery(['amenity=dentist', 'shop', 'Smith "&" (Co)'], ['1', '2', '3', '4']);
    expect(query).toContain('nwr["amenity"="dentist"]["name"](1,3,2,4);');
    expect(query).toContain('nwr["name"~"shop",i]');
    expect(query).toContain('Smith \\"&\\" \\\\(Co\\\\)');
  });

  it('moves to the next map server when one is full, and lists reachable businesses first', async () => {
    const result = await findBusinesses(
      { place: 'Town', kinds: ['shop=bakery'] },
      deps(url => {
        if (url.includes('nominatim')) return place;
        if (url === MAP_SERVERS[0]) return undefined;
        return { elements: [{ tags: { name: 'Quiet' } }, { tags: { name: 'Loud', 'contact:email': 'a@loud.example' } }, { tags: {} }] };
      }),
    );
    expect(result.isError).toBe(false);
    expect(result.text.indexOf('Loud')).toBeLessThan(result.text.indexOf('Quiet'));
    expect(result.text).toContain('2 in Town');
  });

  it('keeps only those without a website when asked', async () => {
    const result = await findBusinesses(
      { place: 'Town', kinds: ['shop=bakery'], without_website: true },
      deps(url => (url.includes('nominatim') ? place : { elements: [{ tags: { name: 'Web', website: 'https://web.example' } }, { tags: { name: 'None' } }] })),
    );
    expect(result.text).toContain('- None');
    expect(result.text).not.toContain('web.example');
  });

  it('falls back to the map search when no query server answers', async () => {
    const result = await findBusinesses(
      { place: 'Town', kinds: ['amenity=dentist'] },
      deps(url => (url.includes('q=Town') ? place : url.includes('dentist%20in%20Town') ? [{ name: 'Smile', extratags: { phone: '0113 000 000' } }] : undefined)),
    );
    expect(result.text).toContain('Smile · 0113 000 000');
    expect(result.text).toContain('a partial list');
  });

  it('says the map is unavailable instead of an empty list', async () => {
    const result = await findBusinesses({ place: 'Town', kinds: ['shop=x'] }, deps(url => (url.includes('nominatim') ? place : undefined)));
    expect(result.text).toContain('MAP_UNAVAILABLE');
  });

  it('does not fetch the same list twice, however the question is spelled, and shares one fetch between parallel asks', async () => {
    const answer = vi.fn((url: string) => (url.includes('nominatim') ? place : { elements: [{ tags: { name: 'Quiet' } }] }));
    const d = { ...deps(answer), kept: new Map() };
    const [one, two] = await Promise.all([findBusinesses({ place: 'Town', kinds: ['shop=bakery', 'shop=cafe'] }, d), findBusinesses({ place: ' town ', kinds: ['shop=cafe', 'shop=bakery'] }, d)]);
    expect(one.text).toBe(two.text);
    const calls = answer.mock.calls.length;
    const again = await findBusinesses({ place: 'Town', kinds: ['shop=bakery', 'shop=cafe'] }, d);
    expect(answer.mock.calls.length).toBe(calls);
    expect(again.text).toContain('Same list as asked a moment ago');
    expect(again.text).toContain('Quiet');
  });

  it('a new run fetches a fresh list: nothing is kept between runs', async () => {
    const answer = vi.fn((url: string) => (url.includes('nominatim') ? place : { elements: [{ tags: { name: 'Quiet' } }] }));
    await findBusinesses({ place: 'Town', kinds: ['shop=bakery'] }, { ...deps(answer), kept: new Map() });
    const calls = answer.mock.calls.length;
    const next = await findBusinesses({ place: 'Town', kinds: ['shop=bakery'] }, { ...deps(answer), kept: new Map() });
    expect(answer.mock.calls.length).toBeGreaterThan(calls);
    expect(next.text).not.toContain('Same list as asked a moment ago');
  });

  it('does not keep an error', async () => {
    const answer = vi.fn((url: string) => (url.includes('nominatim') ? place : undefined));
    const d = deps(answer);
    await findBusinesses({ place: 'Town', kinds: ['shop=x'] }, d);
    const calls = answer.mock.calls.length;
    await findBusinesses({ place: 'Town', kinds: ['shop=x'] }, d);
    expect(answer.mock.calls.length).toBeGreaterThan(calls);
  });
});

describe('find_hiring', () => {
  it('tries the names a board may go by', () => {
    expect(boardNames('Acme Labs, Inc.')).toEqual(['acmelabs', 'acme-labs']);
    expect(boardNames('https://www.gitlab.com/about')).toEqual(['gitlab']);
  });

  it('reads whichever board answers and filters by role', async () => {
    const result = await findHiring(
      { companies: ['Acme', 'Nobody'], role: 'designer' },
      deps(url =>
        url === 'https://api.lever.co/v0/postings/acme?mode=json'
          ? [{ text: 'Product Designer', categories: { location: 'Remote' }, hostedUrl: 'https://jobs.lever.co/acme/1' }, { text: 'Accountant' }]
          : undefined,
      ),
    );
    expect(result.text).toContain('Acme: 2 open on Lever (acme), 1 matching "designer"');
    expect(result.text).toContain('Product Designer · Remote · https://jobs.lever.co/acme/1');
    expect(result.text).not.toContain('Accountant');
    expect(result.text).toContain('Nobody: no public job board found');
  });
});
