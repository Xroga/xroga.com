import { describe, expect, it } from 'vitest';
import { tidyPlan, type TaskTab } from '../finish-tidy';

const tab = (id: number, url: string, origin: TaskTab['origin'] = 'agent', active = false): TaskTab => ({ id, url, origin, active, pinned: false });
const sheet = 'https://docs.google.com/spreadsheets/d/abc/edit';

describe('tabs after a task ends', () => {
  it('closes every tab it opened, goes back to where it was asked from, and gives the documents back', () => {
    const plan = tidyPlan([tab(1, 'https://mine.example/', 'start'), tab(2, 'https://search.example/?q=a', 'agent', true), tab(3, sheet), tab(4, 'https://shop.example/'), tab(5, 'https://shared.example/', 'user')]);
    expect(plan).toEqual({ close: [2, 3, 4], activate: 1, documents: [sheet] });
  });

  it('keeps a tab the person pinned and one with typed text that was not sent', () => {
    const plan = tidyPlan([{ ...tab(1, 'https://a.example/'), pinned: true }, { ...tab(2, 'https://form.example/'), draft: true }, tab(3, 'https://c.example/')]);
    expect(plan).toEqual({ close: [3], documents: [] });
  });
});
