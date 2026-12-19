import { describe, expect, it } from 'vitest';
import { searchExtra, EXTRA_POOL_REPOS } from '../extra-pool';

// The three MIT Google Ads repositories (checked 12-19) are part of the extra pool: operator skills for audits, triage, search terms, bidding, PMax, ad copy, tracking.
const CASES: Array<[string, RegExp]> = [
  ['audit my google ads account and find wasted spend', /wasted-spend|account-audit|audit|triage/],
  ['review the search terms report and add negative keywords', /search-term|negative/],
  ['write responsive search ad headlines and descriptions', /rsa|ad-copy/],
  ['why did my cost per acquisition spike in google ads', /cpa|spike|anomal/],
  ['check performance max campaign asset groups', /pmax/],
  ['check google ads conversion tracking is set up right', /conversion/],
];
describe('google ads skills in the extra pool', () => {
  it('lists the three repositories', () => {
    for (const r of ['fourteenwm/ppc-ai-skills', 'mardab96/google-ads-skills', 'eliasmalmsandberg/google-ads-skills']) expect(EXTRA_POOL_REPOS).toContain(r);
  });
  for (const [request, expected] of CASES) {
    it(request, async () => {
      const hits = await searchExtra(request, 5);
      expect(hits.some(h => expected.test(h.id))).toBe(true);
    });
  }
});
