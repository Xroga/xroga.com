// The Workspace's answer marks in the side panel: icons before headings, accent colours, badges, source pills. Marks are small elements made on the
// device; nothing from them is ever fetched or turned into markup.
import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { brandMarkFor, Markdown } from '../Markdown';
import { splitInline, takeAccent, takeMark, withoutMarks } from '../answer-marks';

const render = (text: string) => renderToStaticMarkup(<Markdown text={text} />);

describe('answer marks', () => {
  it('reads a leading icon and colour, a colour alone, badges and icons written after words', () => {
    expect(takeMark('{rocket green} Launch')).toEqual({ text: 'Launch', icon: 'rocket', tone: 'green' });
    expect(takeMark('{rocket}')).toEqual({ text: '{rocket}' });
    expect(takeAccent('{blue} Book early')).toEqual({ text: 'Book early', accent: 'blue' });
    expect(splitInline('Level {=Beginner} and {=High risk red}')).toEqual(['Level ', { kind: 'badge', text: 'Beginner' }, ' and ', { kind: 'badge', text: 'High risk', tone: 'red' }]);
    expect(splitInline('Better {check green} value')).toEqual(['Better ', { kind: 'icon', icon: 'check', tone: 'green' }, ' value']);
    // a placeholder without a colour is just text
    expect(splitInline('Hello {user}')).toEqual(['Hello {user}']);
    expect(withoutMarks('{tag blue} Price {=new} today')).toBe('Price new today');
  });

  it('shows an icon before a heading and an accent on a bold lead, with the words kept', () => {
    const html = render('## {tag blue} Price today\n\n**{blue} The iPhone 17 wins on price.** It starts at $799.');
    expect(html).toContain('Price today');
    expect(html).toContain('class="nb-mark"');
    expect(html).toContain('data-accent="blue"');
    expect(html).toContain('The iPhone 17 wins on price.');
    expect(html).not.toContain('{tag');
    expect(html).not.toContain('{blue}');
  });

  it('shows a badge, and an unknown icon name as a plain dot rather than its markup', () => {
    const html = render('Level {=Beginner green}\n\n### {not-a-real-icon-name teal} Steps');
    expect(html).toContain('class="nb-badge"');
    expect(html).toContain('Beginner');
    expect(html).toContain('Steps');
    expect(html).not.toContain('not-a-real-icon-name');
  });

  it('turns a short link into a source pill that still shows the real host, and leaves a long link text as a plain link', () => {
    const pill = render('See [PCMag UK](https://www.pcmag.co.uk/review).');
    expect(pill).toContain('class="nb-pill"');
    expect(pill).toContain('PCMag UK');
    expect(pill).toContain('(www.pcmag.co.uk)');
    const own = render('See [pcmag.co.uk](https://www.pcmag.co.uk/review).');
    expect(own).toContain('class="nb-pill"');
    expect(own).not.toContain('nb-pill-host');
    const plain = render('[A very long piece of link text that reads like a sentence](https://example.com/page)');
    expect(plain).not.toContain('nb-pill');
    expect(plain).toContain('(example.com)');
  });

  it('gives a known site its brand mark (also on a subdomain) and an unknown one a letter, all drawn on the device', () => {
    expect(brandMarkFor('github.com')?.[0]).toMatch(/^[0-9A-F]{6}$/i);
    expect(brandMarkFor('www.github.com')).toBeDefined();
    expect(brandMarkFor('docs.github.com')).toBeDefined();
    expect(brandMarkFor('notgithub.com')).toBeUndefined();
    expect(brandMarkFor('evil.example')).toBeUndefined();
    const known = render('See [GitHub](https://github.com/x/y).');
    expect(known).toContain('nb-site-brand');
    expect(known).toContain('<svg');
    const unknown = render('See [Evil](https://evil.example/x).');
    expect(unknown).not.toContain('nb-site-brand');
    expect(unknown).toContain('nb-site-mark');
    expect(known + unknown).not.toMatch(/<img|src="https?:/i);
  });

  it('makes marks and pills without any remote load, script or inline handler', () => {
    const html = render('## {tag blue} T\n\n[Name](https://evil.example/a?d=SECRET) {=x} {check green}');
    expect(html).not.toMatch(/<img|<script|onerror|onclick|<iframe/i);
    expect(html).not.toMatch(/src="https?:/i);
  });

  it('does not read marks inside code', () => {
    const html = render('Use `{rocket green}` and\n\n```\n{=raw} {check green}\n```');
    expect(html).toContain('{rocket green}');
    expect(html).toContain('{=raw}');
  });
});
