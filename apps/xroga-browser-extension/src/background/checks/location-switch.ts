// A site closed to this country is opened through the person's own server in another one: the wrong password is told, the right one signs in, the country is seen before the
// site is sent there, only that site goes through it, and the ordinary connection is back when the task ends.
import { EXITS_KEY, loadExits, loadRoutes, locationPort, ROUTES_KEY, setEcho, testExit } from '@src/extension/locations';
import { activeBranch, listConversations } from '@src/store/conversations';
import { settingsStorage } from '@src/store/settings';
import { FIXTURE_ORIGIN } from '../fixtures-config';
import { sleep, waitForLoad } from './helpers';
import { panel, scriptReplies, seedFixtureModel } from './panel-chat';
import { defineCheck } from './registry';

const SHOP = 'http://closed-shop.test:8787/';
const visits = async () => (await (await fetch('http://localhost:8787/__proxy/visits')).json()) as string[];
const mode = async () => ((await chrome.proxy.settings.get({})).value as { mode: string }).mode;
const server = (id: string, password: string) => ({ id, country: 'US', scheme: 'http' as const, host: '127.0.0.1', port: 8790, username: 'ann', password });

defineCheck({
  name: 'location-switch',
  title: 'A site closed to this country opens from another',
  description: 'A proxy with a sign-in, a wrong password, one site switched by the agent itself, and the connection given back.',
  async run() {
    setEcho('http://echo.test/cdn-cgi/trace');
    await seedFixtureModel();
    await settingsStorage.set(s => ({ ...s, defaultMode: 'auto' }));
    const tabs: number[] = [];
    try {
      const before = await mode();
      await chrome.storage.local.set({ [EXITS_KEY]: [server('bad', 'wrong')] });
      const wrong = await testExit('bad');
      if (wrong.ok) throw new Error('a wrong password passed the test');
      const refused = await locationPort('other-run').use('closed-shop.test', 'US');
      if (refused.ok || (await loadRoutes()).length) throw new Error('a server that does not work took the site');

      await chrome.storage.local.set({ [EXITS_KEY]: [server('good', 'right')] });
      const right = await testExit('good');
      if (!right.ok || right.country !== 'US') throw new Error(`the test of a working server: ${JSON.stringify(right)}`);
      if ((await mode()) !== before) throw new Error('the test left the proxy on');

      // The agent only opens the page: the loop sees that it is closed to this country and opens it again from the one saved.
      // Then the site is given back, and a parallel worker meets the closed page and passes it by itself.
      await scriptReplies([
        { toolCalls: [{ name: 'navigate', input: { url: SHOP } }] },
        { toolCalls: [{ name: 'read', input: { format: 'markdown' } }] },
        { toolCalls: [{ name: 'site_location', input: { action: 'list' } }] },
        { toolCalls: [{ name: 'site_location', input: { action: 'stop', site: SHOP } }] },
        { toolCalls: [{ name: 'delegate', input: { jobs: [{ url: SHOP }] } }] },
        { toolCalls: [{ name: 'done', input: { outcome: 'success', summary: 'The price is 42 dollars.' } }] },
        { text: 'COMPLETE' },
      ]);
      const window = (await chrome.windows.getCurrent()).id!;
      const page = await chrome.tabs.create({ windowId: window, url: `${FIXTURE_ORIGIN}/c-effects.html`, active: true });
      tabs.push(page.id!);
      await waitForLoad(page.id!);
      const view = await chrome.tabs.create({ windowId: window, url: chrome.runtime.getURL(`/sidepanel.html#tab=${page.id}`), active: false });
      tabs.push(view.id!);
      await waitForLoad(view.id!);
      await sleep(600);
      await panel(page.id!, 'type-send', { text: 'CLOSED-SHOP: what is the price in this shop?' });
      for (let i = 0, seen = false; i < 200; i++) {
        const { status } = await panel(page.id!, 'read');
        if (status !== 'Done') seen = true; else if (seen) break;
        await sleep(200);
      }
      await sleep(500);
      const conversation = (await listConversations()).find(c => c.title.startsWith('CLOSED-SHOP'));
      const results = conversation ? (await activeBranch(conversation.id)).flatMap(e => (e.type === 'message' && e.message.role === 'tool' ? e.message.parts.flatMap(p => (p.type === 'tool-result' ? [{ tool: p.toolName, text: JSON.stringify(p) }] : [])) : [])) : [];
      const went = await visits();
      const facts = {
        openedAgain: results.some(r => r.tool === 'navigate' && r.text.includes('opened again from United States')),
        priceRead: results.some(r => r.tool === 'read' && r.text.includes('42 dollars')),
        stopped: results.some(r => r.tool === 'site_location' && r.text.includes('ordinary connection again')),
        workerRead: results.some(r => r.tool === 'delegate' && r.text.includes('42 dollars')),
        listed: results.some(r => r.tool === 'site_location' && r.text.includes('closed-shop.test from US')),
        onlyThatSite: went.every(u => /^http:\/\/(?:closed-shop|echo)\.test/.test(u)),
        givenBack: (await mode()) === before && (await loadRoutes()).length === 0,
        passwordUnseen: !JSON.stringify(results).includes('right"'),
      };
      if (Object.values(facts).some(v => !v)) throw new Error(JSON.stringify({ facts, went, routes: await loadRoutes(), mode: await mode(), results: results.map(r => `${r.tool}: ${r.text.slice(0, 600)}`) }, null, 1));
      return { wrong: wrong.reason, ms: right.ms, facts, went: went.length, saved: (await loadExits()).length };
    } finally {
      await chrome.storage.local.remove([EXITS_KEY, ROUTES_KEY]);
      await chrome.proxy.settings.clear({ scope: 'regular' });
      for (const t of tabs) await chrome.tabs.remove(t).catch(() => undefined);
    }
  },
});
