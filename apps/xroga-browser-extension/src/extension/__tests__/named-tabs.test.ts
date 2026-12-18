import { describe, expect, it } from 'vitest';
import { namedTabs } from '../named-tabs';

const tabs = [
  { id: 1, url: 'https://excel.cloud.microsoft/', lastAccessed: 5 },
  { id: 2, url: 'https://excel.cloud.microsoft/x', lastAccessed: 9 },
  { id: 3, url: 'https://www.notion.so/page', lastAccessed: 1 },
  { id: 4, url: 'chrome://extensions' },
];

describe('namedTabs', () => {
  it('takes the last used tab of a site the message points at', () => {
    expect(namedTabs('Put it in a new workbook (the Excel tab is open and signed in)', tabs)).toEqual([2]);
    expect(namedTabs('audit my page, notion is already open', tabs)).toEqual([3]);
  });
  it('takes nothing when no open tab is pointed at', () => {
    expect(namedTabs('make an excel file of prices', tabs)).toEqual([]);
    expect(namedTabs('the open tab: check my cloud bill', tabs)).toEqual([]);
  });
});
