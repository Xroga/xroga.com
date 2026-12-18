// A saved routine of session reads on a real site: Wikipedia's own API is read with one same-site GET from the open page, the answer is checked against the keys the routine expects, and a
// changed shape is reported instead of passed on.
import { expandVars, jsonOfFetchText, missingShape, sessionGetsOf, sessionRefusalFor } from '../../agent/macro-tool';
import { defineScenario, outcome } from './registry';

defineScenario({
  id: 'S8-session-get',
  set: 'C',
  title: 'a session_get routine reads a real site API from the page and notices a changed shape',
  covers: 'macro session_get: relative path kept, value encoded, same-site GET through diagnostics fetch, JSON read from the answer, expect keys checked',
  async run(ctx) {
    const origin = 'https://en.wikipedia.org';
    await ctx.open(`${origin}/wiki/Okapi`);
    await new Promise(r => setTimeout(r, 1200));
    const steps = [{ session_get: '/w/api.php?action=query&list=search&srsearch=${term}&srlimit=3&format=json&formatversion=2', expect: ['query.search', 'query.search.title'] }];
    const gets = sessionGetsOf(steps)!;
    const refusal = sessionRefusalFor(gets, origin);
    const expanded = expandVars(steps, { term: 'okapi forest giraffe' }, true);
    const run = async (expect: string[]) => {
      const g = sessionGetsOf(expanded.ok ? expanded.steps : [])![0]!;
      const r = await ctx.call('diagnostics', { kind: 'fetch', urlPattern: g.path });
      const json = jsonOfFetchText(r.text);
      return { ok: r.ok && /→ 200/.test(r.text), json, missing: json === undefined ? expect : missingShape(json, expect) };
    };
    const good = await run(gets[0]!.expect);
    const changed = await run(['query.search', 'query.results']);
    const checks: Record<string, boolean> = {
      kept: gets.length === 1 && refusal === null && expanded.ok,
      read: good.ok && good.json !== undefined,
      shapeOk: good.missing.length === 0,
      realResults: JSON.stringify(good.json).toLowerCase().includes('okapi'),
      changeNoticed: changed.missing.join() === 'query.results',
    };
    return outcome(
      'the routine reads Wikipedia search results with the page session, the expected keys are there, and a missing key is named',
      JSON.stringify({ failed: Object.entries(checks).filter(([, v]) => !v).map(([k]) => k), missing: changed.missing, sample: JSON.stringify(good.json).slice(0, 200) }),
      Object.values(checks).every(Boolean),
    );
  },
});
