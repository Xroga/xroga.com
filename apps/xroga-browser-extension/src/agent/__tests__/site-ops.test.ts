import { afterEach, describe, expect, it } from 'vitest';
import { renderSiteOps, setSiteOpsIndex, siteOpsFor } from '../site-ops';

const index = {
  repo: 'x/y',
  sha: 'a'.repeat(40),
  count: 3,
  apps: {
    wikipedia: { h: ['wikipedia.org'], b: ['/w/api.php'], o: [['search_articles', 'Search articles by text', 'read', 'query*', ''], ['edit_page', 'Edit a page', 'write', 'title*; text*', '']] },
    github: { h: ['github.com'], o: [['issues.list', 'List issues', 'read', 'query', '']] },
    npm: { h: ['www.npmjs.com'], o: [['get_package', 'Get a package', 'read', 'name*', '/package/{x}']] },
  },
} as never;

afterEach(() => setSiteOpsIndex(undefined));

describe('site operations roadmap', () => {
  it('finds an app by its host or a subdomain, ignoring www', async () => {
    setSiteOpsIndex(index);
    expect((await siteOpsFor('https://en.wikipedia.org/wiki/Cat'))?.app).toBe('wikipedia');
    expect((await siteOpsFor('https://npmjs.com/package/x'))?.app).toBe('npm');
    expect((await siteOpsFor('https://gist.github.com/x'))?.app).toBe('github');
    expect(await siteOpsFor('https://example.org/')).toBeUndefined();
    expect(await siteOpsFor('not a url')).toBeUndefined();
  });
  it('lists reads with inputs and hints, and only names the changes', async () => {
    setSiteOpsIndex(index);
    const ops = (await siteOpsFor('https://en.wikipedia.org/'))!;
    const text = renderSiteOps(ops, 'en.wikipedia.org');
    expect(text).toContain('search_articles(query*): Search articles by text');
    expect(text).toContain('/w/api.php');
    expect(text).toContain('Changes (1');
    expect(text).toContain('edit_page');
    expect(text).not.toContain('edit_page(');
    expect(text).toMatch(/unverified/i);
  });
  it('the bundled roadmap has the big apps', async () => {
    const real = await siteOpsFor('https://stackoverflow.com/questions');
    expect(real?.reads.length).toBeGreaterThan(5);
  });
});

describe('the OpenCLI roadmap', () => {
  it('knows the commands and the public address of a site the first roadmap may not carry', async () => {
    setSiteOpsIndex(undefined);
    const ops = await siteOpsFor('https://news.ycombinator.com/news');
    expect(ops?.reads.map(o => o[0])).toEqual(expect.arrayContaining(['top']));
    expect(JSON.stringify(ops?.reads)).toContain('hacker-news.firebaseio.com');
    expect(await siteOpsFor('https://tracedraw.github.io/tracedraw/')).toBeUndefined();
  });
});
