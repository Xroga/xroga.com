// Real public sites read the way a person goes in: the site's own page opens in a tab, then its data is read from inside it. Needs the network; run by hand.
import { createAgentSession, layerPort } from '@src/extension/agent-session';
import { layer as layer_ } from '../layer';
import { planAddress, readAddress, readDataInSite } from '@src/agent/site-read';
import { defineCheck } from './registry';

defineCheck({
  name: 'site-first',
  title: 'Site page first, then its data',
  description: 'Reads public forums and pages through tabs of this browser and reports what each gave and how long it took.',
  async run(args?: unknown) {
    const windowId = (await chrome.windows.getCurrent()).id!;
    const page = await chrome.tabs.create({ windowId, url: 'about:blank', active: true });
    const { controller } = await layer_();
    const session = createAgentSession(controller, { urlPolicy: { allow: [], deny: [], blocked: [] }, decideWrite: () => ({ decision: 'run', by: 'auto', canRemember: true }) });
    void page;
    const signal = AbortSignal.timeout(100_000);
    const opened: string[] = [];
    const seen = (_id: number, info: { url?: string }) => { if (info.url && /^https/.test(info.url)) opened.push(info.url); };
    chrome.tabs.onUpdated.addListener(seen);
    const urls = (args as { urls?: string[] } | undefined)?.urls ?? [
      'https://www.reddit.com/r/forhire/search.json?q=website&restrict_sr=1&sort=new',
      'https://meta.discourse.org/latest.json',
      'https://en.wikipedia.org/wiki/Paris',
      'https://news.ycombinator.com/',
    ];
    const stages: string[] = [];
    const t0 = Date.now();
    const plain = layerPort(session);
    const layer = { ...plain, wrap: plain.wrap.bind(plain), call: async (tool: string, a: Record<string, unknown>, s?: AbortSignal) => { const at = Date.now(); const r = await plain.call(tool, a, s); stages.push(`${at - t0}+${Date.now() - at} ${tool} ${String(a.action ?? a.kind ?? '')} ${String(a.url ?? a.tabId ?? '').slice(0, 50)}`); return r; } } as typeof plain;
    const rows = await Promise.all(urls.map(async url => {
      const from = Date.now();
      const plan = planAddress(url);
      if (plan.kind === 'site-data') {
        const got = await readDataInSite(layer, url, signal);
        let json = false;
        try { json = !!got && !!JSON.parse(got.body); } catch { /* cut or not JSON */ }
        if (got) return { url, ms: Date.now() - from, chars: got.body.length, json };
      }
      const got = await readAddress({ url }, { layer, signal, server: async () => ({ text: 'SERVER', isError: true }), allowed: () => true, shape: b => b });
      return { url, ms: Date.now() - from, page: true, chars: got.text.length, isError: got.isError, start: got.text.replace(/[\s\S]*?<<<page-content[^\n]*\n/, '').slice(0, 300) };
    }));
    chrome.tabs.onUpdated.removeListener(seen);
    return { rows, stages, opened: [...new Set(opened)].slice(0, 20), left: (await chrome.tabs.query({ windowId })).length };
  },
});
