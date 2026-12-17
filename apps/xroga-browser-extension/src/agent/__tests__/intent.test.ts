import { describe, expect, it } from 'vitest';
import { buyingSignals, signalLine } from '../intent';

const ids = (text: string, posted?: string) => buyingSignals(text, posted, new Date('2026-12-17')).map(s => s.id);

describe('buyingSignals', () => {
  it('labels price anger and leaving a vendor', () => {
    expect(ids('Our renewal quote jumped 30% and we are switching from Acme')).toEqual(expect.arrayContaining(['price-anger', 'leaving']));
  });
  it('labels build-or-buy, comparing and asking for alternatives', () => {
    expect(ids('Build vs buy for our booking tool?')).toContain('build-or-buy');
    expect(ids('We sent an RFP and are comparing vendors')).toContain('comparing');
    expect(ids('Any good alternatives to Mailchimp?')).toContain('asking-alternatives');
  });
  it('marks an old thread only when it asks for something and is old', () => {
    expect(ids('Looking for a web developer', '2026-02-01')).toContain('old-thread');
    expect(ids('Looking for a web developer', '2026-12-10')).not.toContain('old-thread');
    expect(ids('I wrote a tutorial', '2025-01-01')).toEqual([]);
  });
  it('says nothing for plain text and builds one line otherwise', () => {
    expect(signalLine(buyingSignals('Nice weather today'))).toBe('');
    expect(signalLine(buyingSignals('looking for a designer'))).toBe('buying signal: asking-alternatives');
  });
});
