import { describe, expect, it } from 'vitest';
import { poolSuggestions } from '../aas-skills';

describe('the skill suggestions', () => {
  it('say nothing for a request the pool does not really fit, instead of handing the model an unrelated skill as its best method', async () => {
    expect(await poolSuggestions('draw a blue rectangle with the text and an arrow to a second rectangle', 3)).toEqual([]);
  });
  it('still find the skills for a real domain', async () => {
    const meta = await poolSuggestions('create a meta ads campaign for my store and check its delivery and spend', 3);
    expect(meta.length).toBeGreaterThan(0);
    expect(meta[0]!.id).toMatch(/meta-ads|facebook-ads/);
    const sheets = await poolSuggestions('google sheets add rows and format the header of the spreadsheet for the sales team', 3);
    expect(sheets[0]!.id).toMatch(/sheets/);
  });
});
