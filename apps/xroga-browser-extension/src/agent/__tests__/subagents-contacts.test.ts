import { describe, expect, it } from 'vitest';
import { resultLinks, shorten } from '../subagents';

const wrap = (body: string) => `read · tab 1\n<<<page-content site="a.test">\n${body}\n<<<end-page-content>>>`;

describe('a page cut to its share', () => {
  it('keeps the emails from the foot of a long page, inside the untrusted markers', () => {
    const out = shorten(wrap(`${'x'.repeat(5_000)}\nWrite to hello@agency.co.uk`), 1_000);
    expect(out).toContain('Emails on this page: hello@agency.co.uk');
    expect(out.indexOf('<<<page-content')).toBeLessThan(out.indexOf('Emails on this page'));
    expect(out).toContain('<<<end-page-content');
    expect(out.length).toBeLessThan(1_300);
  });
  it('leaves a short page without emails as it was', () => {
    expect(shorten(wrap('logo@2x.png only'), 1_000)).toBe(wrap('logo@2x.png only'));
  });
});

describe('links taken from a search page', () => {
  it('skips the engine\'s own footer links and follows its redirects', () => {
    const page = `[Privacy statement](https://go.microsoft.com/fwlink/?LinkId=521839) [Privacy](https://privacy.microsoft.com/privacystatement) [Acme Dental](https://duckduckgo.com/l/?uddg=${encodeURIComponent('https://acme.test/contact')})`;
    expect(resultLinks(page, 5)).toEqual([{ url: 'https://acme.test/contact', title: 'Acme Dental' }]);
  });
});
