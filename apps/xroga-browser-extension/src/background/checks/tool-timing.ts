// What a person waits for on a real page: the extension's own tools, timed one after another. Arguments: {"urls": [...]}.
import { FIXTURE_ORIGIN } from '../fixtures-config';
import { layer } from '../layer';
import { attach } from '../spike-session';
import { DEFAULT_SITES } from './capture-timing';
import { defineCheck } from './registry';
import { withTab } from './helpers';

defineCheck({
  name: 'tool-timing',
  title: 'Tool timing on real sites',
  description: 'For each site: navigate, snapshot, snapshot again, read and screenshot through the tool layer, in milliseconds with the size of each result.',
  async run(args) {
    const urls = (args.urls as string[] | undefined) ?? DEFAULT_SITES;
    const { session } = await layer();
    const sites: unknown[] = [];
    for (const url of urls) {
      try {
        await withTab(`${FIXTURE_ORIGIN}/network.html`, async tab => {
          await attach(tab.tabId);
          const row: Record<string, unknown> = { url };
          const steps: Array<[string, string, Record<string, unknown>]> = [
            ['navigate', 'navigate', { url }],
            ['snapshot', 'snapshot', {}],
            ['snapshotAgain', 'snapshot', {}],
            ['read', 'read', { format: 'markdown' }],
            ['screenshot', 'screenshot', {}],
          ];
          for (const [label, tool, input] of steps) {
            const started = performance.now();
            const result = await session.call(tool as never, { ...input, tabId: tab.tabId } as never);
            row[`${label}Ms`] = Math.round(performance.now() - started);
            row[`${label}KB`] = Math.round(((result as { text?: string }).text?.length ?? 0) / 1024);
            if (!result.ok) row[`${label}Error`] = result.error?.code;
          }
          sites.push(row);
        });
      } catch (error) {
        sites.push({ url, error: error instanceof Error ? error.message : String(error) });
      }
    }
    return { sites };
  },
});
