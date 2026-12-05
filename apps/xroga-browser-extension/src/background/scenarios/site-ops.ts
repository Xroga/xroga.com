// The site operations roadmap on a real site: Wikipedia is known with its API base; the roadmap lists its reads, and the call it points to works as one same-site fetch.
import { renderSiteOps, siteOpsFor } from '../../agent/site-ops';
import { defineScenario, outcome } from './registry';

defineScenario({
  id: 'S7-site-ops',
  set: 'C',
  title: 'the roadmap of a known site leads to a working same-site read',
  covers: 'site-ops roadmap for wikipedia.org (reads, base path), then diagnostics fetch of the path it names, on the live site',
  async run(ctx) {
    await ctx.open('https://en.wikipedia.org/wiki/Elephant');
    await new Promise(r => setTimeout(r, 1500));
    const ops = await siteOpsFor('https://en.wikipedia.org/wiki/Elephant');
    const text = ops ? renderSiteOps(ops, 'en.wikipedia.org') : '';
    const base = ops?.bases[0] ?? '';
    const got = await ctx.call('diagnostics', { kind: 'fetch', urlPattern: `${base}?action=query&list=search&srsearch=elephant+tusk&srlimit=3&format=json&formatversion=2` });
    const checks: Record<string, boolean> = {
      known: !!ops && ops.reads.length >= 5,
      base: base === '/w/api.php',
      renders: /search_articles|opensearch|get_article/.test(text),
      fetched: got.ok && /→ 200/.test(got.text) && /"search"/.test(got.text) && /elephant/i.test(got.text),
    };
    return outcome(
      'wikipedia is known with at least 5 reads and its API base, and the fetch of the path it names returns real search results',
      JSON.stringify({ failed: Object.entries(checks).filter(([, v]) => !v).map(([k]) => k), app: ops?.app, reads: ops?.reads.length, base, head: got.text.slice(0, 300) }),
      Object.values(checks).every(Boolean),
    );
  },
});
