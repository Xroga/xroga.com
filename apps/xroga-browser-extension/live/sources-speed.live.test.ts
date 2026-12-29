// How long each finding source takes, fetched from this computer as the extension would. No model.
import { it, expect } from 'vitest';
import { findOpportunities, resetOpportunityCache, SOURCES } from '@src/agent/opportunities';

it('time per source', async () => {
  const out: Record<string, string> = {};
  await Promise.all(Object.keys(SOURCES).map(async id => {
    resetOpportunityCache();
    const t0 = Date.now();
    const r = await findOpportunities({ queries: ['website', 'need a web developer', 'seo help'], sources: [id], perSource: 100 }, { signal: AbortSignal.timeout(120_000), wrap: t => t, fetch: (u, i) => fetch(u, i) }).catch(e => ({ text: String(e), isError: true }));
    out[id] = `${Date.now() - t0} ms · ${r.text.split('\n')[0]!.slice(0, 80)}`;
  }));
  for (const [k, v] of Object.entries(out).sort()) console.log('SRC', k.padEnd(14), v);
  const t0 = Date.now();
  resetOpportunityCache();
  const all = await findOpportunities({ queries: ['website', 'need a web developer', 'seo help'], perSource: 100 }, { signal: AbortSignal.timeout(180_000), wrap: t => t, fetch: (u, i) => fetch(u, i) });
  console.log('SRC ALL', Date.now() - t0, 'ms', all.text.split('\n')[0]);
  expect(Object.keys(out).length).toBeGreaterThan(3);
}, 400_000);
