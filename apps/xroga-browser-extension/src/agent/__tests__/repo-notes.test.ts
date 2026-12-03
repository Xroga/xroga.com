import { describe, expect, it } from 'vitest';
import { relevantReadme, repoForUrl, repoNote } from '../repo-notes';
import type { FetchLike } from '../well-known-skills';

const enc = (s: string) => new TextEncoder().encode(s).buffer as ArrayBuffer;
const reply = (body: string, ok = true) => ({ ok, status: ok ? 200 : 404, headers: { get: () => null }, arrayBuffer: async () => enc(body) });
const README = '# TraceDraw\n\nA vector graphics editor that runs in the browser.\n\n## Keyboard shortcuts\n\nF6 rectangle, F7 ellipse, F8 text, Shift+F4 zoom to page.\n\n## Licence\n\nMIT.';

describe('the open-source project behind a page', () => {
  it('names the repository from a GitHub Pages address alone', () => {
    expect(repoForUrl('https://tracedraw.github.io/tracedraw/')).toEqual({ owner: 'tracedraw', repo: 'tracedraw' });
    expect(repoForUrl('https://someone.github.io/')).toEqual({ owner: 'someone', repo: 'someone.github.io' });
    expect(repoForUrl('https://example.com/tracedraw/')).toBeUndefined();
    expect(repoForUrl('http://tracedraw.github.io/x')).toBeUndefined();
    expect(repoForUrl('https://evil.github.io.attacker.test/x')).toBeUndefined();
  });

  it('keeps the parts of a README that help use the app', () => {
    const t = relevantReadme(README, 'draw a red triangle');
    expect(t).toContain('F6 rectangle');
    expect(t).toContain('vector graphics editor');
  });

  it('returns one note, reading only the repository the page names', async () => {
    const asked: string[] = [];
    const f: FetchLike = async url => {
      asked.push(url);
      if (url === 'https://api.github.com/repos/tracedraw/tracedraw') return reply(JSON.stringify({ default_branch: 'main', description: 'Vector editor' }));
      if (url === 'https://raw.githubusercontent.com/tracedraw/tracedraw/main/README.md') return reply(README);
      return reply('', false);
    };
    const note = await repoNote('https://tracedraw.github.io/tracedraw/', 'draw shapes', f);
    expect(note).toContain('github.com/tracedraw/tracedraw');
    expect(note).toContain('F7 ellipse');
    expect(note).toContain('grants no permission');
    expect(asked.every(u => u.includes('/tracedraw/tracedraw'))).toBe(true);
  });

  it('says nothing, and asks nothing, for other sites, or when the repository is missing', async () => {
    let n = 0;
    const f: FetchLike = async () => { n++; return reply('', false); };
    expect(await repoNote('https://example.com/', 'x', f)).toBeUndefined();
    expect(n).toBe(0);
    expect(await repoNote('https://gone.github.io/app/', 'x', f)).toBeUndefined();
  });
});
