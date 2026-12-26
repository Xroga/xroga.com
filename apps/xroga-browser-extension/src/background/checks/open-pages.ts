// Opens real addresses under the product's site policy and reports where each tab ended, so a tab left on about:blank is caught in a real browser
// (the founder's report, 2026-12-25: his own Workspace became a blank page).
import type { TabsData } from '@src/browser-control';
import { Permissions } from '@src/extension/permissions';
import { layer } from '../layer';
import { assert } from './helpers';
import { defineCheck } from './registry';

const OPENS = [
  'https://xroga.com/yourSpace', 'https://xroga.com/workspace', 'https://xroga.com/dashboard', 'https://xroga.com/admin', 'xroga.com', 'http://neverssl.com/', 'http://localhost:8787/c-effects.html',
  'https://www.freelancer.com/dashboard', 'https://www.linkedin.com/in/williamhgates/', 'https://www.linkedin.com/feed/', 'https://vercel.com/dashboard', 'https://github.com/settings/profile',
  'https://community.hubspot.com/', 'https://community.n8n.io/', 'https://dev.to/', 'https://medium.com/', 'https://www.facebook.com/groups/', 'https://mail.google.com/',
];
const FAILS = ['https://no-such-host-for-this-check.example/'];

defineCheck({
  name: 'open-pages',
  title: 'Pages open where they were asked to',
  description: "Needs the internet. Opens the person's Workspace and other pages in new tabs and in the same tab, and pages that cannot open; no tab may be left blank.",
  async run() {
    const { session } = await layer();
    const blanks = async () => (await chrome.tabs.query({})).filter(t => (t.url || t.pendingUrl) === 'about:blank').length;
    const before = await blanks();
    const out: Record<string, string> = {};
    const problems: string[] = [];
    try {
      await session.setUrlPolicy(new Permissions().navigationPolicy());
      await Promise.all([...OPENS, ...FAILS].map(async url => {
        const at = performance.now();
        const opened = await session.call('tabs', { action: 'open', url });
        const id = (opened.data as (TabsData & { opened?: number }) | undefined)?.opened;
        const shown = id === undefined ? '' : ((await chrome.tabs.get(id)).url ?? '');
        out[url] = `${opened.ok ? shown : opened.error?.code} (${Math.round(performance.now() - at)} ms)`;
        if (OPENS.includes(url) !== /^https?:/.test(shown)) problems.push(`${url}: ${out[url]} ${opened.text.slice(0, 200)}`);
        if (url === OPENS[0] && id !== undefined) {
          const again = await session.call('navigate', { tabId: id, url: OPENS[1] });
          out['same tab'] = `${again.ok ? 'ok' : again.error?.code} ${(await chrome.tabs.get(id)).url}`;
          if (!again.ok) problems.push(`same tab: ${again.text.slice(0, 200)}`);
        }
        if (id !== undefined) await session.call('tabs', { action: 'close', tabId: id });
      }));
      out['blank tabs left'] = String((await blanks()) - before);
      assert((await blanks()) <= before, `blank tabs left: ${JSON.stringify(out)}`);
      assert(!problems.length, `${problems.join(' | ')} :: ${JSON.stringify(out)}`);
      return out;
    } finally {
      await session.setUrlPolicy({ allow: [], deny: [] });
    }
  },
});
