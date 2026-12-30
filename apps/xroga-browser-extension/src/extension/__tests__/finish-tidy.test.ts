import { describe, expect, it } from 'vitest';
import { tidyPlan, type TaskTab } from '../finish-tidy';

const tab = (id: number, url: string, origin: TaskTab['origin'] = 'agent', active = false): TaskTab => ({ id, url, origin, active, pinned: false });
const sheet = 'https://docs.google.com/spreadsheets/d/abc/edit';

describe('tabs after a finished task', () => {
  it('keeps the sheet with the result and the person’s own tabs, and closes the rest it opened', () => {
    const plan = tidyPlan([tab(1, 'https://mine.example/', 'start'), tab(2, 'https://search.example/?q=a', 'agent', true), tab(3, sheet), tab(4, 'https://shop.example/'), tab(5, 'https://shared.example/', 'user')], 'Saved 300 leads to the sheet.');
    expect(plan).toEqual({ close: [2, 4], activate: 3 });
  });

  it('without a document keeps what the person looks at and what the summary names', () => {
    const plan = tidyPlan([tab(1, 'https://a.example/x', 'agent', true), tab(2, 'https://www.b.example/report'), tab(3, 'https://c.example/')], 'The report is at b.example/report.');
    expect(plan).toEqual({ close: [3] });
  });
});
