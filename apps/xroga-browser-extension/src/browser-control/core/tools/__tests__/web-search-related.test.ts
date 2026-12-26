import { describe, expect, it } from 'vitest';
import { givesFiller, queryWords, relatedHits } from '../web-search';

describe('relatedHits', () => {
  const hit = (title: string, url: string, snippet = '') => ({ title, url, snippet });

  it('drops pages that share no word with the question, such as a degraded engine page', () => {
    const hits = [
      hit('Free Online Games at Poki - Play Now!', 'https://poki.com/'),
      hit('Contact us | Free Software Foundation', 'https://www.fsf.org/about/contact'),
      hit('Weather today', 'https://weather.example/'),
    ];
    expect(relatedHits('Free Software Foundation contact email', hits).map(h => h.url)).toEqual(['https://www.fsf.org/about/contact']);
    expect(relatedHits('Software Foundation contact email', hits).map(h => h.url)).toEqual(['https://www.fsf.org/about/contact']);
  });

  it('reads past operators and site: values, matches word stems, and keeps everything when the query has no words', () => {
    expect(queryWords('site:reddit.com "hiring" OR "web designer"')).toEqual(['hiring', 'web', 'designer']);
    expect(relatedHits('bookkeepers Manchester', [hit('Bookkeeping services in Manchester', 'https://a.example/')])).toHaveLength(1);
    expect(relatedHits('site:reddit.com need help Google Ads', [hit('Google Ads help', 'https://support.google.com/ads'), hit('Need help with Google Ads', 'https://www.reddit.com/r/ppc/1')]).map(h => h.url)).toEqual(['https://www.reddit.com/r/ppc/1']);
    expect(relatedHits('"5 4"', [hit('x', 'https://x.example/')])).toHaveLength(1);
  });

  it('knows an engine that answers a site: search with other sites is giving filler', () => {
    const games = ['a', 'b', 'c'].map(n => hit('Free games', `https://${n}.poki.com/`));
    expect(givesFiller('site:reddit.com ads help', games)).toBe(true);
    expect(givesFiller('site:reddit.com ads help', [...games, hit('x', 'https://old.reddit.com/r/ppc')])).toBe(false);
    expect(givesFiller('ads help', games)).toBe(false);
  });
});
