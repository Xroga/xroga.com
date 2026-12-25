import { describe, expect, it } from 'vitest';
import { pickStrong, searchPool } from '../aas-skills';

// The pool holds about 2,800 skills. These requests, from different kinds of users, must each reach a fitting skill, and a clear leader must be opened for the model.
const CASES: Array<[string, RegExp]> = [
  ['Prepare a Google Ads campaign to bring qualified customers for my plumbing business', /google-ads|paid-ads/],
  ['Analyze my Postgres database find slow queries and duplicates', /postgres/],
  ['Run Meta Ads for my clothing brand and find the best audiences', /meta-ads|facebook-ads/],
  ['Find potential clients for website development and write cold emails', /cold-email/],
  ['Audit my website SEO and fix ranking problems', /seo/],
];
describe('the skill pool reaches the right skills', () => {
  for (const [request, expected] of CASES) {
    it(request.slice(0, 50), async () => {
      const hits = await searchPool(request, 5);
      expect(hits.some(h => expected.test(h.id))).toBe(true);
    });
  }
  it('opens a clear leader and not a toss-up', () => {
    expect(pickStrong([{ score: 37 }, { score: 36 }])).toEqual({ score: 37 });
    expect(pickStrong([{ score: 24 }, { score: 20 }])).toEqual({ score: 24 });
    expect(pickStrong([{ score: 24 }, { score: 23 }])).toBeUndefined();
    expect(pickStrong([{ score: 16 }])).toBeUndefined();
  });
});
