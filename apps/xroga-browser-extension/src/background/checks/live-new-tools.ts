// The tools added from the donor repositories, run on REAL sites through the controller (no model): stack detection, the per-page trace, the tracking report, network mocking and the
// stale-view refusal. Args: { url } a real page (default allbirds.com, a Shopify store with analytics pixels).
import { layer } from '../layer';
import { attach } from '../spike-session';
import { defineCheck } from './registry';
import { assert, evaluate, sleep, waitForLoad, withTab } from './helpers';

defineCheck({
  name: 'live-new-tools',
  title: 'New tools on a real site',
  description: 'diagnostics stack/trace/tracking, emulate mock, and the stale-view refusal of canvas on a real website.',
  async run(args) {
    const url = String(args.url ?? 'https://www.allbirds.com/');
    const { session } = await layer();
    const out: Record<string, unknown> = {};
    await withTab('about:blank', async tab => {
      await attach(tab.tabId);
      // record first, then load: the recording starts with the first diagnostics call
      const first = await session.call('diagnostics', { kind: 'stack' });
      out.stackBeforeLoad = first.text.slice(0, 200);
      await session.call('navigate', { url });
      await waitForLoad(tab.tabId, 20_000);
      await sleep(5000);
      const stack = await session.call('diagnostics', { kind: 'stack' });
      out.stack = stack.text.slice(0, 900);
      assert(stack.ok, `stack: ${stack.text}`);
      const trace = await session.call('diagnostics', { kind: 'trace' });
      out.trace = trace.text.slice(0, 1200);
      assert(trace.ok, `trace: ${trace.text}`);
      const tracking = await session.call('diagnostics', { kind: 'tracking' });
      out.tracking = tracking.text.slice(0, 1200);
      assert(tracking.ok, `tracking: ${tracking.text}`);

      // network mock: the page address itself is answered with a canned body
      const probe = new URL('/__xr_probe', url).toString();
      const set = await session.call('emulate', { mock: [{ url: `${probe}*`, status: 418, body: 'canned-by-xroga', contentType: 'text/plain' }] });
      out.mockSet = set.text.slice(0, 300);
      assert(set.ok, `mock set: ${set.text}`);
      const status = await evaluate<string>(tab.tabId, undefined, `fetch(${JSON.stringify(probe)}).then(async r => r.status + ' ' + (await r.text()))`);
      out.mockFetch = status;
      assert(status === '418 canned-by-xroga', `mock answer was "${status}"`);
      await session.call('emulate', { reset: true });
      const after = await evaluate<string>(tab.tabId, undefined, `fetch(${JSON.stringify(probe)}).then(r => String(r.status))`);
      out.afterReset = after;
      assert(after !== '418', 'mock was not removed by reset');

      // stale view: a screenshot, then the page scrolls, then a canvas click must be refused
      const shot = await session.call('screenshot', {});
      assert(shot.ok, `screenshot: ${shot.text}`);
      await evaluate(tab.tabId, undefined, 'window.scrollBy(0, 500)');
      await sleep(600);
      const stale = await session.call('canvas', { action: 'click', at: [0.5, 0.5], intent: 'stale view probe' });
      out.stale = stale.text.slice(0, 300);
      assert(!stale.ok && /STALE_VIEW|scroll|changed/i.test(stale.text), `expected a stale-view refusal, got: ${stale.text}`);
      const fresh = await session.call('screenshot', {});
      assert(fresh.ok, 'fresh screenshot');
      const ok = await session.call('canvas', { action: 'move', at: [0.5, 0.5], intent: 'after fresh view' });
      out.afterFresh = ok.ok ? 'accepted' : ok.text.slice(0, 200);
      assert(ok.ok || !/STALE_VIEW/.test(ok.text), `a move after a fresh screenshot was refused as stale: ${ok.text}`);
    });
    return out;
  },
});
