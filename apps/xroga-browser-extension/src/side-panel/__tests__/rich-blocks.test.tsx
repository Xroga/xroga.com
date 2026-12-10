import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Markdown } from '../Markdown';

const draw = (language: string, body: string) => renderToStaticMarkup(<Markdown text={`\`\`\`${language}\n${body}\n\`\`\``} />);

// The panel draws the same blocks a chat answer does; none of them is left as raw code.
describe('answer blocks in the panel', () => {
  it.each([
    ['chart', 'bar | Visits\nMon: 12\nTue: 18'],
    ['stats', 'Revenue: $40 | this week\nOrders: 9 | this week'],
    ['flow', 'Sign in: open the account page first\nPay: choose a plan and confirm it'],
    ['timeline', 'Day 1: Plan | write the outline\nDay 2: Build | make the page'],
    ['checklist', 'Passport | original and one copy\nPhoto | white background'],
  ])('draws %s', (language, body) => {
    const html = draw(language, body);
    expect(html).not.toContain('Copy code');
    expect(html.length).toBeGreaterThan(100);
  });
});
