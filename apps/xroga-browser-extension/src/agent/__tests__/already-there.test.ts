import { describe, expect, it } from 'vitest';
import { alreadyThere, opensOnly } from '../direct-url';

describe('opensOnly', () => {
  it('accepts a short request that only opens something', () => {
    expect(opensOnly('open meta ads library')).toBe(true);
    expect(opensOnly('go to xroga.com')).toBe(true);
  });
  it('refuses a request with a second step or a question', () => {
    expect(opensOnly('open xroga.com and click login')).toBe(false);
    expect(opensOnly('open the pricing page, then tell me the cheapest plan')).toBe(false);
    expect(opensOnly('what is on xroga.com')).toBe(false);
  });
});

describe('alreadyThere', () => {
  it('matches the same page, ignoring www and a trailing slash', () => {
    expect(alreadyThere('https://example.com/a', 'https://www.example.com/a/')).toBe(true);
  });
  it('does not accept the same site on another path', () => {
    expect(alreadyThere('https://example.com/pricing', 'https://example.com/')).toBe(false);
    expect(alreadyThere('https://example.com/', 'https://example.com/dashboard')).toBe(false);
  });
  it('needs every asked query value', () => {
    expect(alreadyThere('https://e.com/s?q=a', 'https://e.com/s?q=a&x=1')).toBe(true);
    expect(alreadyThere('https://e.com/s?q=a', 'https://e.com/s?q=b')).toBe(false);
  });
});
