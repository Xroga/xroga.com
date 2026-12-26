import { describe, expect, it, vi } from 'vitest';
import { authorContact } from '../author-contacts';
import { huntLeads, type HuntDeps } from '../hunt-job';
import { numbered, postsOn } from '../hunt-pages';
import { dateInUrl, postedOn } from '../hunt-web';
import { hardwareCeiling, tabsAtOnce } from '../../extension/capacity';
import { exactTime } from '../../browser-control/core/perception/enrich';
import type { ONode } from '../../browser-control/core/perception/outline';
import { renderContent } from '../../browser-control/core/perception/read';

describe('when a post was written', () => {
  it('is read from the id in its address', () => {
    // Taken from live pages on 2026-12-25; the first page showed "Thursday, March 6, 2025" for this very post.
    expect(dateInUrl('https://www.threads.com/@ricaperalejo/post/DG2DnUiS2rf')).toBe('2025-03-06');
    expect(dateInUrl('https://www.threads.com/@thebrokencompasspod/post/Dg1du5sFuVs')).toBe('2026-12-12');
    expect(dateInUrl('https://bsky.app/profile/dollaki.com/post/3n57j7v63bc2m')).toMatch(/^2026-12-2/);
    expect(dateInUrl('https://blog.example/2026/12/03/need-an-editor')).toBe('2026-12-03');
    expect(dateInUrl('https://www.threads.com/@jane')).toBeUndefined();
    expect(dateInUrl('https://shop.example/p/AAAAAAAAAAA')).toBeUndefined();
  });

  it('is read from the time in the page behind a short label', () => {
    expect(exactTime({ datetime: '2025-03-06T04:33:38.000Z' }, '03/06/25')).toBe('2025-03-06 04:33');
    expect(exactTime({ 'data-utime': '1766200000' }, '3d')).toBe('2025-12-20 03:06');
    expect(exactTime({ title: '2026-12-17T10:00:00 1797501600' }, '8 days ago')).toMatch(/^2026-12-17 /);
    expect(exactTime({ title: 'Best of 2026' }, 'A long article title that is no time at all')).toBeUndefined();
    expect(exactTime({ datetime: 'PT5M' }, '5 min')).toBeUndefined();
    const link = { kind: 'element', role: 'link', name: '3d', url: 'https://t.example/p/1', when: '2026-12-22 04:33', states: [], children: [] } as unknown as ONode;
    expect(renderContent([link], 'markdown')).toBe('[3d (2026-12-22 04:33)](https://t.example/p/1)');
  });

  it('gives a post its own date and address, also when the model named neither', () => {
    const { text, links } = numbered('[jane](https://t.example/@jane)\n[3d (2026-12-22 04:33)](https://t.example/@jane/post/a1)\nLooking for a video editor for my channel\n[bob](https://t.example/@bob)\n[2y (2024-11-02 10:00)](https://t.example/@bob/post/b2)\nNeed someone to cut my podcast');
    const [a, b] = postsOn('https://t.example/search', text, links, [{ start: 'Looking for a video editor' }, { start: 'Need someone to cut' }]);
    expect(a).toMatchObject({ url: 'https://t.example/@jane/post/a1', posted: '2026-12-22', author: 'jane' });
    expect(b).toMatchObject({ url: 'https://t.example/@bob/post/b2', posted: '2024-11-02' });
  });

  it('is read from the post itself when its address and listing show none', async () => {
    const html = vi.fn(async () => '<time datetime="2026-12-20T08:00:00Z">');
    expect(await postedOn('https://forum.example/t/99', html)).toBe('2026-12-20');
    expect(await postedOn('https://forum.example/search#:~:text=Need', html)).toBeUndefined();
    expect(html).toHaveBeenCalledTimes(1);
  });
});

describe('a buyer whose post shows no date', () => {
  it('is still looked up, so the address is not lost with the date', async () => {
    const saved: Array<Record<string, unknown>> = [];
    const post = { source: 't.example', title: 'Need an editor', text: 'Need a video editor', url: 'https://t.example/@jane/post/1', author: 'jane', judged: { intent: 90, kind: 'asks_for_service' } };
    const authors = vi.fn(async () => new Map([['t.example:jane', { profile: 'https://t.example/@jane', emails: ['jane@mail.example'], sites: [] }]]));
    const deps = { signal: new AbortController().signal, businesses: async () => ({ area: '', list: [] }), towns: async () => [], contacts: async () => [], known: async () => new Set<string>(), save: async (l: Array<Record<string, unknown>>) => { saved.push(...l); return l.length; }, posts: async () => [post], authors } as unknown as HuntDeps;
    await huntLeads({ target: 5, offer: 'video editing', queries: ['need a video editor'], sinceDays: 14, needEmail: true }, deps);
    expect(authors).toHaveBeenCalled();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ email: 'jane@mail.example', email_source: 'https://t.example/@jane' });
  });

  it("has a profile that is found from the post's address alone", async () => {
    const page = vi.fn(async () => 'jane\nVideo diaries\njane.d@mail.example\n');
    const c = await authorContact({ source: 't.example', author: 'jane', url: 'https://t.example/@jane/post/1' }, async () => ({}), undefined, page);
    expect(page).toHaveBeenCalledWith('https://t.example/@jane');
    expect(c?.emails).toEqual(['jane.d@mail.example']);
  });
});

describe('pages open side by side', () => {
  it('follows the PC', () => {
    expect(tabsAtOnce({ cores: 2, memoryGb: 4 })).toBe(4);
    expect(tabsAtOnce({ cores: 4, memoryGb: 4 })).toBe(8);
    expect(tabsAtOnce({ cores: 12, memoryGb: 8 })).toBe(12);
    expect(hardwareCeiling({ cores: 12, memoryGb: 8 })).toBeGreaterThan(12);
  });
});
