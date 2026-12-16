import { describe, expect, it, vi } from 'vitest';
import type { LayerPort } from '../ports';
import { withServerSearch } from '../server-search';
import { runSubagents } from '../subagents';

const hits = [
  { title: 'Smile Dental', url: 'https://smile.example/contact', snippet: 'Email info@smile.example' },
  { title: 'Bright Dental', url: 'https://bright.example/', snippet: 'Leeds clinic' },
];

function fakeLayer() {
  const calls: Array<{ tool: string; args: Record<string, unknown> }> = [];
  const layer: LayerPort = {
    call: vi.fn(async (tool: string, args: Record<string, unknown>) => {
      calls.push({ tool, args });
      if (tool === 'tabs' && args.action === 'open') return { ok: true, text: 'opened', data: { opened: calls.length } };
      return { ok: true, text: 'page text of the site' };
    }),
    tabs: async () => ({ tabs: [], activeTabId: null }),
    tabInfo: () => null,
    wrap: text => `<<<page-content\n${text}\n<<<end-page-content`,
  };
  return { layer, calls };
}

describe('server search', () => {
  it('answers web_search without opening a page', async () => {
    const { layer, calls } = fakeLayer();
    const result = await withServerSearch(layer, async () => hits).call('web_search', { query: 'dentists leeds', limit: 1 });
    expect(result.ok).toBe(true);
    expect(result.text).toContain('https://smile.example/contact');
    expect(result.text).not.toContain('bright.example');
    expect(result.text).toContain('<<<page-content');
    expect(calls).toEqual([]);
  });

  it('searches in the browser when the service has no answer, and leaves other tools alone', async () => {
    const { layer, calls } = fakeLayer();
    const wrapped = withServerSearch(layer, async () => undefined);
    await wrapped.call('web_search', { query: 'dentists' });
    await wrapped.call('click', { ref: 'e1' });
    expect(calls.map(c => c.tool)).toEqual(['web_search', 'click']);
  });

  it('delegate reads the result pages, not a search engine, and keeps the snippets', async () => {
    const { layer, calls } = fakeLayer();
    const asked: string[] = [];
    const out = await runSubagents(
      { layer, signal: new AbortController().signal, search: async q => (asked.push(q), hits) },
      [{ query: 'dentists leeds', follow: 2, region: 'gb' }],
    );
    expect(asked).toEqual(['dentists leeds United Kingdom']);
    const opened = calls.filter(c => c.args.action === 'open').map(c => c.args.url);
    expect(opened).toEqual(['https://smile.example/contact', 'https://bright.example/']);
    expect(out.text).toContain('info@smile.example');
  });
});

describe('delegate', () => {
  it("names a site the browser could not reach instead of returning the browser's error page", async () => {
    const { layer } = fakeLayer();
    const call = layer.call;
    layer.call = async (tool, args, signal) =>
      tool === 'read'
        ? { ok: true, text: '<<<page-content abc site=chromewebdata>>>\n# This site can’t be reached\n<<<end-page-content abc>>>' }
        : call(tool, args, signal);
    const out = await runSubagents({ layer, signal: new AbortController().signal }, [{ url: 'https://gone.example/' }]);
    expect(out.text).toContain('could not reach the site');
    expect(out.text).not.toContain('can’t be reached');
  });
});
