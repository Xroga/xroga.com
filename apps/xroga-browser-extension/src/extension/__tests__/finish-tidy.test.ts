import { describe, expect, it } from 'vitest';
import { editsPage, tidyPlan, type TaskTab } from '../finish-tidy';

const tab = (id: number, url: string, origin: TaskTab['origin'] = 'agent', active = false): TaskTab => ({ id, url, origin, active, pinned: false });
const sheet = 'https://docs.google.com/spreadsheets/d/abc/edit';

describe('tabs after a task ends', () => {
  it('closes the tabs it opened, keeps the result, goes back to where it was asked from, and gives the documents back', () => {
    const plan = tidyPlan([tab(1, 'https://mine.example/', 'start'), tab(2, 'https://search.example/?q=a', 'agent', true), tab(3, sheet), tab(4, 'https://shop.example/'), tab(5, 'https://shared.example/', 'user')]);
    expect(plan).toEqual({ close: [2, 4], activate: 1, documents: [sheet] });
  });

  it('keeps a page where something was sent or uploaded, but not a search results page', () => {
    const plan = tidyPlan([{ ...tab(1, 'https://shop.example/product/9'), kept: true }, { ...tab(2, 'https://www.google.com/search?q=a'), kept: true }]);
    expect(plan).toEqual({ close: [2], documents: [] });
  });

  it('counts typing and filling as an edit, a look or a click as none', () => {
    expect(editsPage('fill_form', {})).toBe(true);
    expect(editsPage('batch', { steps: [{ tool: 'click' }, { tool: 'type' }] })).toBe(true);
    expect(editsPage('batch', { steps: [{ tool: 'click' }] })).toBe(false);
    expect(editsPage('click', {})).toBe(false);
    expect(editsPage('snapshot', {})).toBe(false);
  });

  it('closes a tab where only a search was typed', () => {
    expect(tidyPlan([{ ...tab(1, 'https://shop.example/find?q=shoes'), kept: true }])).toEqual({ close: [1], documents: [] });
  });

  it('keeps a tab the person pinned and one with typed text that was not sent', () => {
    const plan = tidyPlan([{ ...tab(1, 'https://a.example/'), pinned: true }, { ...tab(2, 'https://form.example/'), draft: true }, tab(3, 'https://c.example/')]);
    expect(plan).toEqual({ close: [3], documents: [] });
  });
});
