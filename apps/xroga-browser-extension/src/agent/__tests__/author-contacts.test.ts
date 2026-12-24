import { describe, expect, it } from 'vitest';
import { authorContact, authorContacts, emailsIn, sitesIn } from '../author-contacts';

describe('author profiles', () => {
  it('takes the addresses an author wrote, also spelled out against spam bots, and never builds one', () => {
    expect(emailsIn('mail me: jane [at] acme [dot] com or bob(at)shop.co.uk')).toEqual(expect.arrayContaining(['jane@acme.com', 'bob@shop.co.uk']));
    expect(emailsIn('I run acme.com, ask me anything')).toEqual([]);
    expect(emailsIn('logo@2x.png')).toEqual([]);
  });

  it('keeps the author\'s own sites, own root first, and leaves out the platform\'s own pages', () => {
    const sites = sitesIn('see https://keybase.io/jane and https://news.ycombinator.com/item?id=1 and janedoe.dev', ['ycombinator.com']);
    expect(sites[0]).toBe('https://janedoe.dev');
    expect(sites).toContain('https://keybase.io/jane');
    expect(sites.some(s => s.includes('ycombinator'))).toBe(false);
  });

  it('reads a Hacker News profile, a GitHub profile and a Bluesky domain handle', async () => {
    const get = async (url: string) => {
      if (url.includes('hacker-news')) return { about: 'Freelance-hungry founder. Email: jane&#x40;acme.io<p><a href="https:&#x2F;&#x2F;acme.io">acme.io</a>' };
      if (url.includes('api.github.com')) return { html_url: 'https://github.com/bob', email: 'Bob@Bob.dev', blog: 'bob.dev', bio: '' };
      if (url.includes('bsky')) return { description: 'no address here' };
      throw new Error('unexpected ' + url);
    };
    const hn = await authorContact({ source: 'hn_hiring', author: 'jane', url: 'https://news.ycombinator.com/item?id=1' }, get);
    expect(hn).toMatchObject({ profile: 'https://news.ycombinator.com/user?id=jane', emails: ['jane@acme.io'] });
    expect(hn!.sites).toContain('https://acme.io');
    const gh = await authorContact({ source: 'github', author: 'bob', url: 'x' }, get);
    expect(gh!.emails).toEqual(['bob@bob.dev']);
    expect(gh!.sites).toEqual(['https://bob.dev']);
    const bs = await authorContact({ source: 'bluesky', author: 'studio.example.com', url: 'x' }, get);
    expect(bs!.sites).toEqual(['https://studio.example.com']);
    expect(await authorContact({ source: 'feed x', author: 'a', url: 'x' }, get)).toBeUndefined();
    expect(await authorContact({ source: 'reddit', author: '[deleted]', url: 'x' }, get)).toBeUndefined();
  });

  it('reads each author once, many at a time, and leaves out failures', async () => {
    let calls = 0;
    const get = async (url: string) => { calls++; if (url.includes('bad')) throw new Error('504'); return { about: 'me@site.org' }; };
    const found = await authorContacts([
      { source: 'hackernews', author: 'a', url: '1' }, { source: 'hackernews', author: 'A', url: '2' }, { source: 'hackernews', author: 'bad', url: '3' },
    ], get);
    expect(calls).toBe(2);
    expect([...found.keys()]).toEqual(['hackernews:a']);
  });

  it('reads a Discourse forum member card: the bio e-mail and the website they gave', async () => {
    const get = async (url: string) => {
      expect(url).toBe('https://forum.example.org/u/sam.json');
      return { user: { bio_raw: 'Bakery owner. Write to sam [at] crumbs [dot] co', website: 'https://crumbs.co' } };
    };
    const c = await authorContact({ source: 'forum forum.example.org', author: 'sam', url: 'https://forum.example.org/t/7/1' }, get);
    expect(c).toMatchObject({ profile: 'https://forum.example.org/u/sam', emails: ['sam@crumbs.co'] });
    expect(c?.sites[0]).toMatch(/^https:\/\/crumbs\.co/);
  });
});
