import { describe, expect, it } from 'vitest';
import { isStartOrResults } from '../web-search';
describe('which tab a search may use', () => {
  it('uses blank, new-tab, engine front pages and earlier results; never a real page', () => {
    for (const u of ['', 'about:blank', 'chrome://newtab/', 'https://www.google.com/', 'https://www.google.com/search?q=x', 'https://duckduckgo.com/', 'https://www.bing.com/search?q=y']) expect(isStartOrResults(u)).toBe(true);
    for (const u of ['https://www.google.com/maps', 'https://docs.google.com/spreadsheets/d/1', 'https://mail.google.com/', 'https://example.com/']) expect(isStartOrResults(u)).toBe(false);
  });
});
