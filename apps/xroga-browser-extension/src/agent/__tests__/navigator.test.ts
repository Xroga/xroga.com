import { describe, expect, it } from 'vitest';
import { kindOfHost, lookAhead, placesSeen } from '../navigator';
import { collects } from '../router';

describe('navigator', () => {
  it('knows kinds of places and what a run has used', () => {
    expect(kindOfHost('www.reddit.com')).toBe('communities');
    expect(kindOfHost('www.freelancer.com')).toBe('freelance marketplaces');
    expect(kindOfHost('shop.example.org')).toBe('other sites');
    const seen = placesSeen([{ toolName: 'navigate', input: { url: 'https://www.freelancer.com/projects/1' } }, { toolName: 'web_search', input: { query: 'site:reddit.com need a web designer' } }]);
    expect(seen.get('freelance marketplaces')).toBe(1);
    expect(seen.get('communities')).toBe(1);
  });
  it('names untried kinds only after enough calls, and is quiet when all are used', () => {
    const one = Array.from({ length: 5 }, (_, i) => ({ toolName: 'navigate', input: { url: `https://www.freelancer.com/p/${i}` } }));
    expect(lookAhead(one.slice(0, 2))).toBe('');
    expect(lookAhead(one)).toContain('communities');
    const all = ['reddit.com', 'linkedin.com', 'facebook.com', 'upwork.com', 'x.com', 'medium.com', 'clutch.co'].map(h => ({ toolName: 'navigate', input: { url: `https://${h}/a` } }));
    expect(lookAhead(all)).toBe('');
  });
  it('applies to requests that collect, not to others', () => {
    expect(collects('Find me 10 clients for my video service')).toBe(true);
    expect(collects('what is the capital of France')).toBe(false);
  });
});
