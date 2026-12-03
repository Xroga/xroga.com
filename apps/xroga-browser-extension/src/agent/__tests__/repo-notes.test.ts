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

import { rankDocs, repoNote as repoNoteTree } from '../repo-notes';

describe('repo docs', () => {
  it('ranks shortcut and tool documents first, leaves scripting out and skips translations and admin files', () => {
    const paths = ['README.md', 'docs/behavior/scripting.md', 'docs/behavior/mcp.md', 'docs/help/de/reference/keyboard-shortcuts.md', 'docs/help/en/reference/keyboard-shortcuts.md', 'docs/behavior/layers.md', 'CHANGELOG.md', 'docs/CONTRIBUTING.md', 'src/main.rs'];
    const top = rankDocs(paths, 'draw a house', 3);
    expect(top).toContain('docs/help/en/reference/keyboard-shortcuts.md');
    expect(top).not.toContain('docs/behavior/scripting.md');
    expect(top).not.toContain('docs/help/de/reference/keyboard-shortcuts.md');
    expect(top).not.toContain('CHANGELOG.md');
    expect(top).not.toContain('src/main.rs');
  });
  it('reads the top documents into the note', async () => {
    const f = (async (url: string) => {
      const body = url.endsWith('/repos/o/r') ? JSON.stringify({ default_branch: 'main', description: 'an editor' })
        : url.includes('/git/trees/') ? JSON.stringify({ tree: [{ path: 'docs/help/en/keyboard-shortcuts.md', type: 'blob' }] })
        : url.endsWith('keyboard-shortcuts.md') ? '# Shortcuts F6 rectangle tool, F7 ellipse tool'
        : url.endsWith('README.md') ? '# R\n\nAn editor for drawing things in the browser.' : null;
      return body === null ? { ok: false, status: 404 } : { ok: true, status: 200, arrayBuffer: async () => new TextEncoder().encode(body).buffer, headers: { get: () => 'text/plain' } };
    }) as never;
    const note = await repoNoteTree('https://o.github.io/r/', 'draw a house', f);
    expect(note).toContain('F6 rectangle tool');
    expect(note).toContain('keyboard-shortcuts.md');
  });
});
